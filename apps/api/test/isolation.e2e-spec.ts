import { readFileSync } from 'node:fs';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JobRunnerService } from '../src/outbox/job-runner.service';
import { OutboxService } from '../src/outbox/outbox.service';
import { FOLLOW_UP_JOB } from '../src/people/outreach/follow-up.service';
import { TAILOR_JOB } from '../src/resume-matcher/tailor.service';
import type { GqlResult, TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

/**
 * Multi-user isolation (approved design v4, PR 1). User A (id 2) owns one row in every table that
 * has a userId. User B (id 3) then tries to read, change, delete and enqueue work on A's rows by
 * id, through the real GraphQL API. Afterwards:
 *  - no answer B got contains anything of A's (every answer asks for every plain field),
 *  - every attempt on A's ids was refused (an error, or nothing: null, false, 0, []),
 *  - A's rows are exactly as before, in every table.
 * The list of tables is read from schema.prisma, so a new table with a userId fails this test
 * until it is seeded and covered here.
 */

const A = 2;
const B = 3;
/** Strings only A's rows hold. None may appear in anything B gets back. */
const SECRETS = ['a-secret', 'a.secret', 'z9q8'];

// --- The tables that belong to a user, from the schema itself. ---

const SCHEMA = readFileSync('prisma/schema.prisma', 'utf8');

interface ModelInfo {
  name: string;
  body: string;
}

function userModels(): ModelInfo[] {
  const models = [...SCHEMA.matchAll(/^model (\w+) \{\n([\s\S]*?)^\}/gm)].map((m) => ({
    name: m[1]!,
    body: m[2]!,
  }));
  return models.filter((m) => /^\s+userId\s+Int/m.test(m.body));
}

/**
 * How each user table is covered. `cases`: the GraphQL calls below that aim at its rows.
 * `serverOnly`: never addressed by id from the API (the reason says why); the snapshot still
 * proves B's calls never changed it, and myData proves B never sees it.
 */
type Coverage = { cases: string[] } | { serverOnly: string };

const COVERAGE: Record<string, Coverage> = {
  ApiKey: { cases: ['myApiKeys', 'myData'] },
  Application: { cases: ['myApplications', 'updateJobStatus a-only', 'markFollowedUp a-only'] },
  ApplicationEvent: { cases: ['myApplications', 'updateJobStatus a-only'] },
  ApplyQueueItem: { cases: ['myApplyQueue', 'addToApplyQueue a-only', 'removeFromApplyQueue'] },
  BackgroundJob: {
    cases: ['kitRun', 'tailor job for B with A-only job', 'follow-up for A thread'],
  },
  CompanyWebsite: { cases: ['setCompanyWebsite a-only', 'jobPeople shared'] },
  Contact: { cases: ['contactDetail', 'deleteContact', 'blockContact', 'mergeContacts'] },
  ContactJob: { cases: ['setContactState', 'setContactRole', 'jobPeople shared'] },
  ContactSeparate: { cases: ['keepContactsSeparate', 'deleteAllContacts'] },
  ContactSuppression: { cases: ['clearBlockedContacts', 'unblockEmail'] },
  CoverLetterTemplate: { cases: ['coverLetterTemplate'] },
  DocumentStyle: { cases: ['documentStyle', 'deleteMyDesign'] },
  GmailAccount: { cases: ['gmailStatus', 'disconnectGmail'] },
  GoogleCalendar: { cases: ['googleCalendar', 'disconnectGoogleCalendar'] },
  HiddenJob: { cases: ['hideJob a-only', 'unhideJob shared', 'hiddenJobCount'] },
  InterviewPrep: { cases: ['saveInterviewPrep a-only', 'deleteInterviewPrep shared'] },
  JobFit: { cases: ['jobInsights shared', 'jobsPage'] },
  JobLanguages: { cases: ['setJobLanguages a-only', 'setJobLanguages shared'] },
  JobTranslation: { cases: ['jobTranslation shared', 'translateJob a-only'] },
  JobMatch: { cases: ['jobMatch a-only', 'jobMatch shared', 'matchJob a-only'] },
  JobResume: { cases: ['jobInsights shared', 'deleteJobResume shared', 'editJobResume a-only'] },
  KeyRequest: { cases: ['myPoolKey', 'cancelPoolKeyRequest'] },
  LoginCode: {
    serverOnly: 'the emailed log-in code; only its hash, reached through a signed ticket',
  },
  LanguageResume: { cases: ['myProfile', 'deleteLanguageResume'] },
  MailSuggestion: { cases: ['mailSuggestions', 'approveMailSuggestion', 'dismissMailSuggestion'] },
  MatcherResume: { cases: ['myMatcherResume'] },
  Message: { cases: ['myMessages', 'markMyMessagesRead'] },
  MessageTemplate: { cases: ['messageTemplates', 'saveMessageTemplate'] },
  Notification: { cases: ['notifications', 'undoAutopilot', 'undoMailAuto', 'undoNoReply'] },
  OfferNote: { cases: ['offerNote shared', 'setOfferAmount shared', 'rewriteOfferNotes shared'] },
  OutreachEvent: { cases: ['outreachThread', 'undoOutreachStatus'] },
  OutreachMessage: { cases: ['outreachRevisions', 'regenerateOutreachDraft'] },
  OutreachSendAttempt: {
    cases: ['outreachSendAttempts', 'approveOutreachSend', 'resolveOutreachSend'],
  },
  OutreachThread: { cases: ['outreachThread', 'setOutreachStatus', 'deleteOutreachThread'] },
  PeopleSearch: { cases: ['jobPeople a-only', 'findPeople a-only'] },
  PeopleUsage: { serverOnly: 'a usage counter; only the server reads it to apply limits' },
  PoolKey: { cases: ['myPoolKey', 'givePoolKeyBack'] },
  Profile: { cases: ['myProfile', 'myData'] },
  PushToken: { cases: ['unregisterPushToken'] },
  RemovedJob: { cases: ['deleteJobs a-only', 'myData'] },
  RemovedTerm: { cases: ['restoreInsightTerm shared'] },
  ResumeBuild: { cases: ['resumeBuild'] },
  SavedAnswer: { cases: ['savedAnswers', 'deleteSavedAnswer'] },
  SavedSearch: { cases: ['savedSearches', 'updateSavedSearch', 'deleteSavedSearch'] },
  SearchTipAnswer: { cases: ['searchTips', 'answerSearchTip'] },
  Session: { serverOnly: 'sign-in sessions; looked up only by the signed cookie of their owner' },
  Story: { cases: ['stories', 'deleteStory', 'saveStory'] },
  SyncRun: { cases: ['syncRuns', 'continueImport'] },
  TableSettings: { cases: ['myTableSettings'] },
  TailoredResume: { cases: ['tailoredResume a-only', 'tailorResume a-only'] },
  UserJob: { cases: ['job a-only', 'jobsPage', 'undoAddJob a-only'] },
};

// --- GraphQL helpers: every answer asks for every plain field, so a leak can't hide. ---

interface TypeRef {
  kind: string;
  name: string | null;
  ofType: TypeRef | null;
}
interface IntrospectionType {
  name: string;
  kind: string;
  fields: { name: string; args: unknown[]; type: TypeRef }[] | null;
}

function named(ref: TypeRef): TypeRef {
  return ref.ofType ? named(ref.ofType) : ref;
}

describe('multi-user isolation', () => {
  let t: TestApp;
  let types: Map<string, IntrospectionType>;
  let asB: <T = Record<string, unknown>>(
    query: string,
    variables?: Record<string, unknown>,
  ) => Promise<GqlResult<T>>;
  const ids: Record<string, number> = {};
  let before: string;
  /** Everything B got back, for the leak check. */
  const seen: { name: string; body: string }[] = [];
  /** Calls on A's ids that B was not refused. */
  const allowed: string[] = [];
  /** Calls whose arguments the schema rejected: a mistake in this test, never a pass. */
  const invalid: string[] = [];
  const ran = new Set<string>();

  /** The selection that asks for every plain field of a type, two levels deep. */
  function select(typeName: string, depth = 2): string {
    const type = types.get(typeName);
    if (!type?.fields) return '';
    const parts: string[] = ['__typename'];
    for (const field of type.fields) {
      if (field.args.length > 0) continue;
      const inner = named(field.type);
      if (inner.kind === 'SCALAR' || inner.kind === 'ENUM') parts.push(field.name);
      else if (depth > 0 && inner.kind === 'OBJECT') {
        const sub = select(inner.name!, depth - 1);
        if (sub) parts.push(`${field.name} ${sub}`);
      }
    }
    return `{ ${parts.join(' ')} }`;
  }

  /** `root(args)` with the full selection of its return type. */
  function op(kind: 'query' | 'mutation', root: string, args = '', vars = ''): string {
    const rootType = types.get(kind === 'query' ? 'Query' : 'Mutation')!;
    const field = rootType.fields!.find((f) => f.name === root);
    if (!field) throw new Error(`No ${kind} ${root} in the schema`);
    const inner = named(field.type);
    const selection = inner.kind === 'OBJECT' ? select(inner.name!) : '';
    return `${kind}${vars ? ` (${vars})` : ''} { ${root}${args ? `(${args})` : ''} ${selection} }`;
  }

  function refused(res: GqlResult<Record<string, unknown>>): boolean {
    if (res.errors?.length) return true;
    const value = Object.values(res.data ?? {})[0];
    return (
      value === null ||
      value === false ||
      value === 0 ||
      (Array.isArray(value) && value.length === 0)
    );
  }

  /**
   * Runs one call as B. `onA`: it names A's rows, so it must be refused. Otherwise it acts on
   * B's own data (a job both have, B's own list), and only the leak check and snapshot apply.
   */
  async function asUserB(
    name: string,
    query: string,
    variables: Record<string, unknown> = {},
    onA = true,
  ): Promise<GqlResult<Record<string, unknown>>> {
    ran.add(name);
    const res = await asB(query, variables);
    seen.push({ name, body: JSON.stringify(res).toLowerCase() });
    const codes = (res.errors ?? []).map((e) => {
      const code = e.extensions?.['code'];
      return typeof code === 'string' ? code : '';
    });
    if (codes.some((c) => c === 'GRAPHQL_VALIDATION_FAILED' || c === 'BAD_USER_INPUT')) {
      invalid.push(`${name}: ${res.errors?.[0]?.message ?? ''}`);
    }
    if (onA && !refused(res)) allowed.push(name);
    return res;
  }

  /** All of A's rows in every user table, in a stable order. */
  async function snapshotOfA(): Promise<string> {
    const out: Record<string, unknown[]> = {};
    const db = t.prisma as unknown as Record<
      string,
      { findMany: (args: unknown) => Promise<unknown[]> }
    >;
    for (const model of userModels()) {
      const delegate = db[model.name[0]!.toLowerCase() + model.name.slice(1)]!;
      const rows = await delegate.findMany({ where: { userId: A } });
      out[model.name] = rows.map((r) => JSON.stringify(r)).sort();
    }
    return JSON.stringify(out);
  }

  beforeAll(async () => {
    t = await createTestApp({ OUTBOX_RUNNER_ENABLED: 'false' });
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    await t.prisma.user.create({
      data: { id: B, email: 'b@example.com', name: 'B', passwordHash: 'x', peopleAllowed: true },
    });
    await t.prisma.user.update({ where: { id: A }, data: { peopleAllowed: true } });
    // People and Outreach on for allowlisted accounts, so B reaches the people calls at all.
    await t.prisma.appSetting.upsert({
      where: { id: 1 },
      create: {
        id: 1,
        peopleRollout: 'ALLOWLIST',
        outreachRollout: 'ALLOWLIST',
        gmailSendRollout: 'ALLOWLIST',
      },
      update: {
        peopleRollout: 'ALLOWLIST',
        outreachRollout: 'ALLOWLIST',
        gmailSendRollout: 'ALLOWLIST',
      },
    });
    const cookie = `session=${t.app.get(JwtService).sign({ sub: B, role: 'USER' })}`;
    asB = async <T>(query: string, variables?: Record<string, unknown>) => {
      const res = await request(t.server)
        .post('/graphql')
        .set('Cookie', cookie)
        .send({ query, variables });
      return res.body as GqlResult<T>;
    };

    const intro = await t.gql<{ __schema: { types: IntrospectionType[] } }>(`
      query { __schema { types { name kind fields { name args { name }
        type { kind name ofType { kind name ofType { kind name ofType { kind name } } } } } } } }`);
    types = new Map(intro.data!.__schema.types.map((x) => [x.name, x]));

    await seedA();
    before = await snapshotOfA();
  });
  afterAll(async () => {
    await t.app.close();
  });

  /** One row of A's in every user table (and a second contact, for merge and keep-apart). */
  async function seedA(): Promise<void> {
    const p = t.prisma;
    const now = new Date();
    const company = await p.company.create({ data: { name: 'Acme' } });
    ids['company'] = company.id;
    for (const [id, users] of [
      ['a-only', [A]],
      ['shared', [A, B]],
    ] as const) {
      await p.job.create({
        data: {
          id,
          source: 'MANUAL',
          title: `Engineer ${id}`,
          companyId: company.id,
          postedAt: now,
          description: 'Python and SQL.',
          listedFor: { create: users.map((userId) => ({ userId })) },
        },
      });
    }
    await p.profile.create({ data: { userId: A, resumeText: 'A-SECRET profile resume' } });
    await p.apiKey.create({ data: { userId: A, kind: 'ANTHROPIC', secret: 'x', last4: 'Z9Q8' } });
    await p.application.create({ data: { userId: A, jobId: 'shared', status: 'APPLIED' } });
    await p.applicationEvent.create({ data: { userId: A, jobId: 'shared', status: 'APPLIED' } });
    await p.applyQueueItem.create({ data: { userId: A, jobId: 'shared' } });
    ids['bgJob'] = (
      await p.backgroundJob.create({
        data: { kind: 'isolation-check', userId: A, payload: { note: 'A-SECRET job' } },
      })
    ).id;
    await p.companyWebsite.create({
      data: { userId: A, companyId: company.id, url: 'https://a-secret.example' },
    });
    const c1 = await p.contact.create({
      data: {
        userId: A,
        name: 'A-SECRET Person',
        nameKey: 'a-secret person',
        email: 'a.secret@x.de',
      },
    });
    const c2 = await p.contact.create({
      data: { userId: A, name: 'A-SECRET Other', nameKey: 'a-secret other' },
    });
    ids['contact'] = c1.id;
    ids['contact2'] = c2.id;
    await p.contactJob.create({
      data: { contactId: c1.id, jobId: 'shared', userId: A, roleKind: 'HIRING_LEAD' },
    });
    await p.contactSeparate.create({ data: { userId: A, contactId: c1.id, otherId: c2.id } });
    await p.contactSuppression.create({
      data: { userId: A, keyHash: 'a-secret-hash', reason: 'USER' },
    });
    await p.coverLetterTemplate.create({ data: { userId: A, language: 'en' } });
    await p.documentStyle.create({ data: { userId: A } });
    const gmail = await p.gmailAccount.create({
      data: { userId: A, email: 'a.secret.mail@x.de', refreshToken: 'x' },
    });
    ids['gmail'] = gmail.id;
    await p.googleCalendar.create({
      data: { userId: A, email: 'a.secret.cal@x.de', refreshToken: 'x' },
    });
    await p.loginCode.create({
      data: { userId: A, codeHash: 'a-secret-code-hash', expiresAt: new Date(Date.now() + 60_000) },
    });
    await p.hiddenJob.create({ data: { userId: A, jobId: 'shared' } });
    await p.interviewPrep.create({ data: { userId: A, jobId: 'shared', text: 'A-SECRET prep' } });
    await p.jobFit.create({ data: { userId: A, jobId: 'shared', score: 77 } });
    await p.jobLanguages.create({ data: { userId: A, jobId: 'shared', text: 'A-SECRET langs' } });
    await p.jobTranslation.create({
      data: { userId: A, jobId: 'shared', language: 'de', text: 'A-SECRET translation' },
    });
    await p.jobMatch.create({
      data: { userId: A, jobId: 'shared', status: 'READY', startedAt: now },
    });
    await p.jobMatch.create({
      data: { userId: A, jobId: 'a-only', status: 'READY', startedAt: now },
    });
    await p.jobResume.create({ data: { userId: A, jobId: 'shared', text: 'A-SECRET kit' } });
    await p.keyRequest.create({ data: { userId: A } });
    await p.languageResume.create({
      data: { userId: A, language: 'de', text: 'A-SECRET german resume' },
    });
    ids['mail'] = (
      await p.mailSuggestion.create({
        data: {
          userId: A,
          accountId: gmail.id,
          jobId: 'shared',
          messageId: 'm-1',
          fromAddress: 'a.secret.hr@x.de',
          subject: 'A-SECRET subject',
          snippet: 'A-SECRET snippet',
          receivedAt: now,
          status: 'REJECTED',
        },
      })
    ).id;
    await p.matcherResume.create({
      data: { userId: A, status: 'READY', fileName: 'a-secret.pdf', syncedAt: now },
    });
    await p.message.create({ data: { userId: A, body: 'A-SECRET message' } });
    ids['notification'] = (
      await p.notification.create({ data: { userId: A, kind: 'AUTOPILOT' } })
    ).id;
    const thread = await p.outreachThread.create({
      data: {
        userId: A,
        contactId: c1.id,
        jobId: 'shared',
        purpose: 'RECRUITER_INTRO',
        channel: 'EMAIL',
        language: 'en',
        status: 'SENT',
        followUpAt: now,
      },
    });
    ids['thread'] = thread.id;
    const message = await p.outreachMessage.create({
      data: {
        threadId: thread.id,
        userId: A,
        step: 0,
        revision: 1,
        body: 'A-SECRET outreach',
        sourceLine: 'A-SECRET source',
        origin: 'USER',
      },
    });
    await p.outreachEvent.create({
      data: { threadId: thread.id, userId: A, type: 'CREATED', at: now },
    });
    ids['message'] = message.id;
    ids['sendAttempt'] = (
      await p.outreachSendAttempt.create({
        data: {
          userId: A,
          threadId: thread.id,
          messageId: message.id,
          accountId: gmail.id,
          toAddress: 'a.secret.to@x.de',
          textHash: 'a-secret-hash',
          mailId: '<a.secret.mail@x.de>',
          status: 'UNKNOWN',
          approvedAt: now,
        },
      })
    ).id;
    // B may send from their own address: the refusal must come from A's ids, not a missing grant.
    ids['bGmail'] = (
      await p.gmailAccount.create({
        data: { userId: B, email: 'b@x.de', refreshToken: 'x', sendToken: 'x', sendGrantedAt: now },
      })
    ).id;
    await p.peopleSearch.create({ data: { userId: A, jobId: 'shared' } });
    await p.peopleUsage.create({ data: { userId: A, kind: 'search', window: now } });
    await p.poolKey.create({
      data: { secret: 'x', fingerprint: 'a-secret-fp', userId: A, assignedAt: now },
    });
    await p.pushToken.create({ data: { userId: A, token: 'a-secret-push' } });
    await p.removedJob.create({ data: { userId: A, externalId: 'a-secret-removed' } });
    await p.removedTerm.create({ data: { userId: A, term: 'a-secret-term' } });
    await p.resumeBuild.create({
      data: { userId: A, language: 'en', doc: {}, syncedText: 'A-SECRET build' },
    });
    ids['answer'] = (
      await p.savedAnswer.create({
        data: { userId: A, key: 'k', question: 'A-SECRET q', answer: 'A-SECRET a' },
      })
    ).id;
    ids['search'] = (
      await p.savedSearch.create({ data: { userId: A, name: 'A-SECRET search' } })
    ).id;
    await p.session.create({
      data: { id: 'a-secret-session', userId: A, expiresAt: new Date(Date.now() + 86_400_000) },
    });
    ids['story'] = (await p.story.create({ data: { userId: A, title: 'A-SECRET story' } })).id;
    await p.messageTemplate.create({
      data: { userId: A, kind: 'connect', language: 'en', body: 'A-SECRET template' },
    });
    ids['run'] = (
      await p.syncRun.create({
        data: {
          userId: A,
          savedSearchId: ids['search'],
          searchKey: 'a-secret-key',
          input: {},
          startedAt: now,
          complete: false,
          fetched: 0,
          created: 0,
          updated: 0,
        },
      })
    ).id;
    await p.tableSettings.create({ data: { userId: A, settings: 'A-SECRET table' } });
    await p.offerNote.create({
      data: { userId: A, jobId: 'shared', notes: 'A-SECRET offer notes', offerAmount: 99_000 },
    });
    await p.searchTipAnswer.create({
      data: { userId: A, kind: 'TITLE_WORD', value: 'asecretword', accepted: false },
    });
    await p.tailoredResume.create({
      data: { userId: A, jobId: 'a-only', status: 'READY', startedAt: now },
    });
  }

  it('covers every table that has a userId, and seeds a row of A in each', () => {
    const names = userModels().map((m) => m.name);
    expect(Object.keys(COVERAGE).sort()).toEqual([...names].sort());
    const snapshot = JSON.parse(before) as Record<string, unknown[]>;
    const empty = names.filter((n) => (snapshot[n]?.length ?? 0) === 0);
    expect(empty).toEqual([]);
  });

  it('deletes every user row with its user (onDelete: Cascade), except the two unlinked ones', () => {
    // These two are unlinked (SetNull), not deleted, on purpose:
    // PoolKey goes back to the admin's pool; SyncRun keeps the credit totals of the paid token.
    const unlinked = ['PoolKey', 'SyncRun'];
    const missing = userModels()
      .filter((m) => !unlinked.includes(m.name))
      .filter((m) => {
        const lines = m.body.split('\n').filter((l) => /@relation\(/.test(l));
        return !lines.some((l) => /fields: \[[^\]]*userId[^\]]*\]/.test(l) && /Cascade/.test(l));
      })
      .map((m) => m.name);
    expect(missing).toEqual([]);
    for (const name of unlinked) {
      expect(SCHEMA).toMatch(
        new RegExp(`model ${name} \\{[^}]*?userId\\], references: \\[id\\], onDelete: SetNull`),
      );
    }
  });

  it("refuses every call B makes on A's rows, leaks nothing, and changes nothing of A's", async () => {
    const q = (root: string, args = '', vars = '') => op('query', root, args, vars);
    const m = (root: string, args = '', vars = '') => op('mutation', root, args, vars);

    // Reads of B's own lists: none may hold anything of A's.
    for (const root of [
      'myApiKeys',
      'myApplications',
      'myApplyQueue',
      'mailSuggestions',
      'savedSearches',
      'savedAnswers',
      'stories',
      'messageTemplates',
    ]) {
      await asUserB(root, q(root));
    }
    for (const root of [
      'myProfile',
      'myMatcherResume',
      'myMessages',
      'myPoolKey',
      'notifications',
      'documentStyle',
      'gmailStatus',
      'googleCalendar',
      'hiddenJobCount',
      'myTableSettings',
      'kitRun',
      'myData',
    ]) {
      await asUserB(root, q(root), {}, false);
    }
    await asUserB('coverLetterTemplate', q('coverLetterTemplate', 'language: "en"'), {}, false);
    await asUserB('resumeBuild', q('resumeBuild', 'language: "en"'), {}, false);
    await asUserB('jobsPage', q('jobsPage'), {}, false);
    await asUserB('syncRuns', q('syncRuns', `savedSearchId: ${ids['search']!}`));

    // A's job (only on A's list): B can't see it or do anything with it.
    const aOnly = { jobId: 'a-only' };
    const jobVar = '$jobId: ID!';
    await asUserB('job a-only', q('job', 'id: $jobId', jobVar), aOnly);
    await asUserB('jobInsights a-only', q('jobInsights', 'jobId: $jobId', jobVar), aOnly);
    await asUserB('jobMatch a-only', q('jobMatch', 'jobId: $jobId', jobVar), aOnly);
    await asUserB('tailoredResume a-only', q('tailoredResume', 'jobId: $jobId', jobVar), aOnly);
    await asUserB('jobTrust a-only', q('jobTrust', 'id: $jobId', jobVar), aOnly);
    await asUserB('salaryResearch a-only', q('salaryResearch', 'jobId: $jobId', jobVar), aOnly);
    await asUserB('resumePdfCheck a-only', q('resumePdfCheck', 'jobId: $jobId', jobVar), aOnly);
    await asUserB('jobPeople a-only', q('jobPeople', 'jobId: $jobId', jobVar), aOnly);
    await asUserB('hideJob a-only', m('hideJob', 'id: $jobId', jobVar), aOnly);
    await asUserB(
      'updateJobStatus a-only',
      m('updateJobStatus', 'id: $jobId, status: APPLIED', jobVar),
      aOnly,
    );
    await asUserB('markFollowedUp a-only', m('markFollowedUp', 'jobId: $jobId', jobVar), aOnly);
    await asUserB('checkJobStillOpen a-only', m('checkJobStillOpen', 'id: $jobId', jobVar), aOnly);
    await asUserB('undoAddJob a-only', m('undoAddJob', 'id: $jobId', jobVar), aOnly);
    await asUserB('deleteJobs a-only', m('deleteJobs', 'ids: [$jobId]', jobVar), aOnly);
    await asUserB(
      'addToApplyQueue a-only',
      m('addToApplyQueue', 'jobIds: [$jobId]', jobVar),
      aOnly,
    );
    await asUserB(
      'saveInterviewPrep a-only',
      m('saveInterviewPrep', 'jobId: $jobId, text: "b"', jobVar),
      aOnly,
    );
    await asUserB(
      'setJobLanguages a-only',
      m('setJobLanguages', 'jobId: $jobId, languages: "b"', jobVar),
      aOnly,
    );
    await asUserB(
      'editJobResume a-only',
      m('editJobResume', 'jobId: $jobId, resume: "b", coverLetter: "b", formAnswers: "b"', jobVar),
      aOnly,
    );
    await asUserB(
      'translateJob a-only',
      m('translateJob', 'jobId: $jobId, language: "de"', jobVar),
      aOnly,
    );
    await asUserB('tailorResume a-only', m('tailorResume', 'jobId: $jobId', jobVar), aOnly);
    await asUserB('matchJob a-only', m('matchJob', 'jobId: $jobId', jobVar), aOnly);
    await asUserB('findPeople a-only', m('findPeople', 'jobId: $jobId', jobVar), aOnly);
    await asUserB(
      'setCompanyWebsite a-only',
      m('setCompanyWebsite', 'jobId: $jobId, website: "https://b.example"', jobVar),
      aOnly,
    );

    // A job both have: B works on B's own rows only (the snapshot checks A's stay).
    const shared = { jobId: 'shared' };
    await asUserB('jobInsights shared', q('jobInsights', 'jobId: $jobId', jobVar), shared, false);
    await asUserB('jobMatch shared', q('jobMatch', 'jobId: $jobId', jobVar), shared);
    await asUserB(
      'jobTranslation shared',
      q('jobTranslation', 'jobId: $jobId, language: "de"', jobVar),
      shared,
      false,
    );
    await asUserB('jobPeople shared', q('jobPeople', 'jobId: $jobId', jobVar), shared, false);
    await asUserB(
      'deleteJobResume shared',
      m('deleteJobResume', 'jobId: $jobId', jobVar),
      shared,
      false,
    );
    await asUserB(
      'deleteInterviewPrep shared',
      m('deleteInterviewPrep', 'jobId: $jobId', jobVar),
      shared,
      false,
    );
    await asUserB(
      'setJobLanguages shared',
      m('setJobLanguages', 'jobId: $jobId, languages: null', jobVar),
      shared,
      false,
    );
    await asUserB('unhideJob shared', m('unhideJob', 'id: $jobId', jobVar), shared, false);
    await asUserB(
      'removeFromApplyQueue',
      m('removeFromApplyQueue', 'jobIds: [$jobId]', jobVar),
      shared,
      false,
    );
    await asUserB(
      'restoreInsightTerm shared',
      m('restoreInsightTerm', 'jobId: $jobId, term: "a-secret-term"', jobVar),
      shared,
      false,
    );

    // A's rows by their own ids.
    const id = (name: string) => ids[name]!;
    await asUserB(
      'updateSavedSearch',
      m('updateSavedSearch', `id: ${id('search')}, input: { name: "b", titles: ["b"] }`),
    );
    await asUserB('deleteSavedSearch', m('deleteSavedSearch', `id: ${id('search')}`));
    await asUserB(
      'setSavedSearchSchedule',
      m('setSavedSearchSchedule', `id: ${id('search')}, input: { schedule: OFF }`),
    );
    await asUserB('runSavedSearch', m('runSavedSearch', `id: ${id('search')}`));
    await asUserB('alertSetup', q('alertSetup', `searchId: ${id('search')}`));
    await asUserB('continueImport', m('continueImport', `runId: ${id('run')}`));
    await asUserB('deleteSavedAnswer', m('deleteSavedAnswer', `id: ${id('answer')}`));
    await asUserB('deleteStory', m('deleteStory', `id: ${id('story')}`));
    await asUserB(
      'saveStory',
      m(
        'saveStory',
        `input: { id: ${id('story')}, title: "b", situation: "", task: "", action: "", result: "", reflection: "", tags: [] }`,
      ),
    );
    // Templates are keyed by your own account: B's save makes B's row and leaves A's alone.
    await asUserB(
      'saveMessageTemplate',
      m('saveMessageTemplate', 'input: { kind: "connect", language: "en", body: "b" }'),
      {},
      false,
    );
    await asUserB('approveMailSuggestion', m('approveMailSuggestion', `id: ${id('mail')}`));
    await asUserB('dismissMailSuggestion', m('dismissMailSuggestion', `id: ${id('mail')}`));
    await asUserB('disconnectGmail', m('disconnectGmail', `id: ${id('gmail')}`));
    await asUserB('undoAutopilot', m('undoAutopilot', `notificationId: ${id('notification')}`));
    await asUserB('undoMailAuto', m('undoMailAuto', `notificationId: ${id('notification')}`));
    await asUserB('undoNoReply', m('undoNoReply', `notificationId: ${id('notification')}`));
    await asUserB('stopGmailDrafts', m('stopGmailDrafts', `id: ${id('gmail')}`));
    // A has offer notes for the shared job; B has none and must not see or change A's.
    await asUserB('offerNote shared', q('offerNote', 'jobId: $jobId', '$jobId: ID!'), shared);
    await asUserB(
      'setOfferAmount shared',
      m('setOfferAmount', 'jobId: $jobId, amount: 1', '$jobId: ID!'),
      shared,
    );
    await asUserB(
      'rewriteOfferNotes shared',
      m('rewriteOfferNotes', 'jobId: $jobId', '$jobId: ID!'),
      shared,
    );
    await asUserB('searchTips', q('searchTips'), {}, false);
    await asUserB(
      'answerSearchTip',
      m('answerSearchTip', 'input: { kind: "TITLE_WORD", value: "asecretword", accept: true }'),
      {},
      false,
    );
    await asUserB('contactDetail', q('contactDetail', `contactId: ${id('contact')}`));
    await asUserB('deleteContact', m('deleteContact', `contactId: ${id('contact')}`));
    await asUserB('blockContact', m('blockContact', `contactId: ${id('contact')}`));
    await asUserB('keepContactsSeparate', m('keepContactsSeparate', `contactId: ${id('contact')}`));
    await asUserB(
      'mergeContacts',
      m('mergeContacts', `keepId: ${id('contact')}, mergeId: ${id('contact2')}`),
    );
    await asUserB(
      'setContactState',
      m('setContactState', `input: { contactId: ${id('contact')}, jobId: "shared", state: KEPT }`),
    );
    await asUserB(
      'setContactRole',
      m('setContactRole', `input: { contactId: ${id('contact')}, jobId: "shared", roleKind: HR }`),
    );
    await asUserB('outreachThread', q('outreachThread', `id: ${id('thread')}`));
    await asUserB(
      'outreachRevisions',
      q('outreachRevisions', `threadId: ${id('thread')}, step: 0`),
    );
    await asUserB(
      'setOutreachStatus',
      m('setOutreachStatus', `input: { threadId: ${id('thread')}, status: CANCELLED }`),
    );
    await asUserB('undoOutreachStatus', m('undoOutreachStatus', `threadId: ${id('thread')}`));
    await asUserB(
      'regenerateOutreachDraft',
      m('regenerateOutreachDraft', `threadId: ${id('thread')}, step: 0`),
    );
    await asUserB('startFollowUpDraft', m('startFollowUpDraft', `threadId: ${id('thread')}`));
    await asUserB('outreachSendAttempts', q('outreachSendAttempts', `threadId: ${id('thread')}`));
    await asUserB(
      'approveOutreachSend',
      m(
        'approveOutreachSend',
        `input: { messageId: ${id('message')}, accountId: ${id('bGmail')} }`,
      ),
    );
    await asUserB(
      'resolveOutreachSend',
      m('resolveOutreachSend', `input: { attemptId: ${id('sendAttempt')}, action: "WAS_SENT" }`),
    );
    await asUserB('stopGmailSending', m('stopGmailSending', `id: ${id('gmail')}`));
    await asUserB('deleteOutreachThread', m('deleteOutreachThread', `threadId: ${id('thread')}`));
    await asUserB(
      'startOutreach',
      m(
        'startOutreach',
        `input: { contactId: ${id('contact')}, jobId: "shared", purpose: RECRUITER_INTRO, channel: EMAIL }`,
      ),
    );

    // B's own "everything" actions: they must stop at B's rows.
    for (const root of [
      'deleteAllContacts',
      'clearBlockedContacts',
      'deleteMyDesign',
      'disconnectGoogleCalendar',
      'markMyMessagesRead',
      'cancelPoolKeyRequest',
      'givePoolKeyBack',
    ]) {
      await asUserB(root, m(root), {}, false);
    }
    await asUserB('unblockEmail', m('unblockEmail', 'email: "a.secret@x.de"'), {}, false);
    await asUserB('deleteLanguageResume', m('deleteLanguageResume', 'language: "de"'), {}, false);
    await asUserB(
      'unregisterPushToken',
      m('unregisterPushToken', 'token: "a-secret-push"'),
      {},
      false,
    );

    expect(invalid).toEqual([]);
    expect(allowed).toEqual([]);
    const leaks = seen
      .filter((s) => SECRETS.some((secret) => s.body.includes(secret)))
      .map((s) => s.name);
    expect(leaks).toEqual([]);
    expect(await snapshotOfA()).toBe(before);
  });

  it('a worker never acts for one user on another user’s job or thread', async () => {
    const outbox = t.app.get(OutboxService);
    // The app's own runner with the real handlers. Each job is claimed and run as a BullMQ
    // worker would (claimById, then runClaimed), without waiting for Redis.
    const runner = t.app.get(JobRunnerService);
    const snapshot = await snapshotOfA();
    // B's jobs that name A's rows (a payload holds ids only, so it can't be trusted alone).
    await outbox.enqueue({ kind: TAILOR_JOB, userId: B, payload: { jobId: 'a-only' } });
    await outbox.enqueue({
      kind: FOLLOW_UP_JOB,
      userId: B,
      payload: { threadId: ids['thread']!, followUpAt: new Date(0).toISOString() },
    });
    for (const row of await t.prisma.backgroundJob.findMany({ where: { userId: B } })) {
      const claim = await runner.claimById(row.id, 100);
      if (claim && 'job' in claim) await runner.runClaimed(claim.job);
    }
    expect(ran.size).toBeGreaterThan(0);
    expect(await snapshotOfA()).toBe(snapshot);
    const tailor = await t.prisma.backgroundJob.findFirstOrThrow({ where: { kind: TAILOR_JOB } });
    expect(tailor.status).toBe('DEAD');
    // The handler loads B's key and the job at once: B has no key, so either refusal can come
    // first. Both stop before anything of A's is read or written.
    expect(tailor.lastError).toMatch(/not found|API key/i);
  });

  it('every case named in the coverage list ran', () => {
    const named = Object.values(COVERAGE).flatMap((c) => ('cases' in c ? c.cases : []));
    const extra = ['tailor job for B with A-only job', 'follow-up for A thread'];
    expect(named.filter((n) => !ran.has(n) && !extra.includes(n))).toEqual([]);
  });
});
