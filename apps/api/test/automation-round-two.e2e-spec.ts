import request from 'supertest';
import type { MockInstance } from 'vitest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FOLLOW_UP_DRAFTS,
  FollowUpDraftsService,
} from '../src/follow-up-drafts/follow-up-drafts.service';
import { AccessRevokedError, GmailClient } from '../src/gmail/gmail.client';
import { makeState } from '../src/gmail/oauth-state';
import { encryptToken, keyFrom } from '../src/gmail/token-crypto';
import { NO_REPLY_AUTO, NoReplyService } from '../src/no-reply/no-reply.service';
import { OFFER_NOTES, OFFER_NOTES_JOB } from '../src/offer-notes/offer-job';
import { OfferNotesService } from '../src/offer-notes/offer-notes.service';
import { JobRunnerService } from '../src/outbox/job-runner.service';
import { SchedulesService } from '../src/queue/schedules.service';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, saveAiKey, seedTestUsers, grant } from './helpers';

const KEY = 'test-gmail-key';
const USER = 2;
const DAY = 24 * 60 * 60 * 1000;
const SET = `mutation ($id: ID!, $status: ApplicationStatus!) { updateJobStatus(id: $id, status: $status) { id } }`;
const MINE = `query { myApplications { status job { id } } }`;
const AUTO = `mutation ($on: Boolean!) { setAutoNoReply(on: $on) }`;
const UNDO = `mutation ($id: Int!) { undoNoReply(notificationId: $id) }`;
const PROFILE = `query { myProfile { autoNoReply } }`;
const TIPS = `query { searchTips { kind value hidden total } }`;
const ANSWER = `mutation ($input: SearchTipAnswerInput!) { answerSearchTip(input: $input) }`;
const NOTE_FIELDS = `jobId notes aiWritten offerAmount place writtenAt`;
const NOTE = `query ($jobId: ID!) { offerNote(jobId: $jobId) { ${NOTE_FIELDS} } }`;
const AMOUNT = `mutation ($jobId: ID!, $amount: Int) { setOfferAmount(jobId: $jobId, amount: $amount) { ${NOTE_FIELDS} } }`;
const REWRITE = `mutation ($jobId: ID!) { rewriteOfferNotes(jobId: $jobId) { ${NOTE_FIELDS} } }`;
const STATUS = `query { gmailStatus { accounts { id email draftGrantedAt } } }`;
const STOP_DRAFTS = `mutation ($id: Int!) { stopGmailDrafts(id: $id) }`;
const APP_URL = `query { googleConnectUrl(calendar: false, drafts: true) }`;
const FINISH = `mutation ($code: String!, $state: String!) { finishGoogleConnect(code: $code, state: $state) }`;
const MY_DATA = `query { myData }`;
const AI_TEXT =
  'Dear Hiring Team,\nI am still very interested in the Frontend role and would love to hear about the next steps. Kind regards';

type Code = { errors?: { extensions?: Record<string, unknown> }[] };
const codeOf = (res: Code) => res.errors?.[0]?.extensions?.['apiCode'];

describe('automation round two: No reply, follow-up drafts, search tuner, offer helper', () => {
  let t: TestApp;
  let runner: JobRunnerService;
  let schedules: SchedulesService;
  let jobId: string;
  /** What the fake Claude answers; an Error makes it fail. */
  let aiReply: string | Error;
  const real = globalThis.fetch;

  beforeAll(async () => {
    t = await createTestApp({
      GOOGLE_CLIENT_ID: 'client-id',
      GOOGLE_CLIENT_SECRET: 'client-secret',
      GMAIL_TOKEN_KEY: KEY,
      WEB_URL: 'http://web.test',
    });
    runner = t.app.get(JobRunnerService);
    schedules = t.app.get(SchedulesService);
  });
  afterAll(async () => {
    await t.app.close();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  beforeEach(async () => {
    aiReply = AI_TEXT;
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    jobId = await addJob('Frontend Developer');
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (!url.includes('api.anthropic.com')) return real(input, init);
      if (url.includes('/v1/models')) {
        return Promise.resolve(Response.json({ data: [{ id: 'claude-sonnet-5-5' }] }));
      }
      if (aiReply instanceof Error) return Promise.resolve(new Response(null, { status: 500 }));
      return Promise.resolve(
        Response.json({
          content: [{ type: 'text', text: aiReply }],
          usage: { input_tokens: 10, output_tokens: 10 },
        }),
      );
    });
  });

  async function addJob(title: string, description = '', userId = USER): Promise<string> {
    const job = await t.prisma.job.create({
      data: {
        title,
        description,
        source: 'MANUAL',
        language: 'en',
        postedAt: new Date(),
        company: {
          connectOrCreate: { where: { name: 'Acme' }, create: { name: 'Acme' } },
        },
        listedFor: { create: { userId } },
      },
    });
    return job.id;
  }

  /** Puts the job at a status, as if it moved there `daysAgo` days ago. */
  async function at(id: string, status: string, daysAgo = 0): Promise<void> {
    const res = await t.asUser(SET, { id, status });
    expect(res.errors).toBeUndefined();
    await t.prisma.application.update({
      where: { userId_jobId: { userId: USER, jobId: id } },
      data: { statusChangedAt: new Date(Date.now() - daysAgo * DAY) },
    });
  }

  const statusOf = async (id: string) =>
    (
      await t.prisma.application.findUniqueOrThrow({
        where: { userId_jobId: { userId: USER, jobId: id } },
      })
    ).status;
  const bell = (kind: string) =>
    t.prisma.notification.findMany({ where: { userId: USER, kind }, orderBy: { id: 'asc' } });

  describe('No reply after 30 days', () => {
    let noReply: NoReplyService;
    beforeAll(() => {
      noReply = t.app.get(NoReplyService);
    });

    it('moves a quiet Applied job, says so in the bell, and is safe to run twice', async () => {
      const fresh = await addJob('Backend Developer');
      await at(jobId, 'APPLIED', 31);
      await at(fresh, 'APPLIED', 3);

      expect(await noReply.sweep(new Date())).toBe(1);
      expect(await noReply.sweep(new Date())).toBe(0);

      expect(await statusOf(jobId)).toBe('NO_REPLY');
      expect(await statusOf(fresh)).toBe('APPLIED');
      const notes = await bell(NO_REPLY_AUTO);
      expect(notes).toHaveLength(1);
      expect(notes[0]?.data).toMatchObject({ count: 1, jobs: [{ id: jobId, status: 'NO_REPLY' }] });
      const mine = await t.asUser<{ myApplications: { status: string }[] }>(MINE);
      expect(mine.data!.myApplications.map((a) => a.status).sort()).toEqual([
        'APPLIED',
        'NO_REPLY',
      ]);
    });

    it('Undo puts the jobs back in Applied, once', async () => {
      await at(jobId, 'APPLIED', 31);
      await noReply.sweep(new Date());
      const id = (await bell(NO_REPLY_AUTO))[0]!.id;

      const res = await t.asUser<{ undoNoReply: boolean }>(UNDO, { id });
      expect(res.data?.undoNoReply).toBe(true);
      expect(await statusOf(jobId)).toBe('APPLIED');
      expect((await bell(NO_REPLY_AUTO))[0]?.data).toMatchObject({ undone: true });
      // A fresh date: it waits another 30 days.
      expect(await noReply.sweep(new Date())).toBe(0);
      expect((await t.asUser<{ undoNoReply: boolean }>(UNDO, { id })).data?.undoNoReply).toBe(true);
      expect(await t.prisma.applicationEvent.count({ where: { status: 'APPLIED' } })).toBe(2);

      // Someone else's note is not found.
      expect(codeOf(await t.gql(UNDO, { id }))).toBe('NOTIFICATION_NOT_FOUND');
    });

    it('can be turned off in Settings', async () => {
      await at(jobId, 'APPLIED', 31);
      const off = await t.asUser<{ setAutoNoReply: boolean }>(AUTO, { on: false });
      expect(off.data?.setAutoNoReply).toBe(false);
      expect(
        (await t.asUser<{ myProfile: { autoNoReply: boolean } }>(PROFILE)).data?.myProfile,
      ).toEqual({ autoNoReply: false });
      expect(await noReply.dueUsers(new Date())).toEqual([]);
      expect(await noReply.moveUser(USER, new Date())).toBe(0);

      await t.asUser(AUTO, { on: true });
      expect(await noReply.dueUsers(new Date())).toEqual([USER]);
    });

    it('runs from the daily timer and as one job per user', async () => {
      await at(jobId, 'APPLIED', 31);
      await schedules.fire('NoReplyService.daily', Date.now());
      await runner.drain(10_000);
      expect(await statusOf(jobId)).toBe('NO_REPLY');

      const other = await addJob('QA Engineer');
      await at(other, 'APPLIED', 40);
      const before = process.env['SCHEDULER_ENABLED'];
      process.env['SCHEDULER_ENABLED'] = 'true';
      try {
        await noReply.daily();
      } finally {
        process.env['SCHEDULER_ENABLED'] = before;
      }
      expect(await statusOf(other)).toBe('NO_REPLY');
      await noReply.daily(); // switched off again: does nothing
    });

    it('a failing user does not stop the others', async () => {
      await at(jobId, 'APPLIED', 31);
      vi.spyOn(noReply, 'moveUser').mockRejectedValueOnce(new Error('boom'));
      expect(await noReply.sweep(new Date())).toBe(0);
    });
  });

  describe('follow-up drafts', () => {
    let drafts: FollowUpDraftsService;
    let client: GmailClient;
    let createDraft: MockInstance<GmailClient['createDraft']>;
    let accountId: number;

    beforeAll(() => {
      drafts = t.app.get(FollowUpDraftsService);
      client = t.app.get(GmailClient);
    });
    beforeEach(async () => {
      vi.spyOn(client, 'accessToken').mockResolvedValue('access');
      createDraft = vi.spyOn(client, 'createDraft').mockResolvedValue('draft-1');
      const key = keyFrom(KEY);
      const account = await t.prisma.gmailAccount.create({
        data: {
          userId: USER,
          email: 'me@gmail.com',
          refreshToken: encryptToken('read-token', key),
          draftToken: encryptToken('draft-token', key),
          draftGrantedAt: new Date(),
        },
      });
      accountId = account.id;
      await t.prisma.profile.create({
        data: { userId: USER, firstName: 'Sam', lastName: 'Lee' },
      });
    });

    const rawOf = (call = 0) => {
      const raw = createDraft.mock.calls[call]![1];
      const body = Buffer.from(raw.split('\r\n\r\n')[1]!.replace(/\r\n/g, ''), 'base64');
      return { raw, body: body.toString('utf8') };
    };

    it('saves one draft per job in Gmail, never with an address, once', async () => {
      await at(jobId, 'APPLIED', 8);
      expect(await drafts.users()).toEqual([USER]);

      expect(await drafts.draftUser(USER, new Date())).toBe(1);
      expect(await drafts.draftUser(USER, new Date())).toBe(0);

      expect(createDraft).toHaveBeenCalledTimes(1);
      const { raw, body } = rawOf();
      expect(raw).not.toContain('To:');
      expect(raw).toContain('Subject: Following up on my application: Frontend Developer');
      expect(body).toContain('Kind regards\r\nSam Lee');
      const app = await t.prisma.application.findFirstOrThrow({ where: { jobId } });
      expect(app.followUpDraftId).toBe('draft-1');
      const notes = await bell(FOLLOW_UP_DRAFTS);
      expect(notes).toHaveLength(1);
      expect(notes[0]?.data).toMatchObject({ searchName: 'me@gmail.com', count: 1 });
    });

    it('writes with your AI key, and falls back to the fixed text', async () => {
      await saveAiKey(t.asUser);
      await at(jobId, 'APPLIED', 8);
      const second = await addJob('Vue Developer');
      await at(second, 'APPLIED', 9);
      aiReply = AI_TEXT;
      // Oldest first: the Vue job gets the AI text, then the AI fails for the next one.
      createDraft.mockImplementationOnce(() => {
        aiReply = new Error('down');
        return Promise.resolve('draft-a');
      });
      expect(await drafts.draftUser(USER, new Date())).toBe(2);
      expect(rawOf(0).body).toBe(AI_TEXT.replace(/\n/g, '\r\n'));
      expect(rawOf(1).body).toContain('I applied for the Frontend Developer position');
    });

    it('uses the fixed text when the AI leaves a placeholder', async () => {
      await saveAiKey(t.asUser);
      await at(jobId, 'APPLIED', 8);
      aiReply = 'Dear [Name], I am still interested in the role and would like an update.';
      expect(await drafts.draftUser(USER, new Date())).toBe(1);
      expect(rawOf().body).toContain('Dear Hiring Team');
    });

    it('gives the job back when Gmail fails, so the next run writes it', async () => {
      await at(jobId, 'APPLIED', 8);
      createDraft.mockRejectedValueOnce(new Error('Gmail answered 500'));
      await expect(drafts.draftUser(USER, new Date())).rejects.toThrow('500');
      const app = await t.prisma.application.findFirstOrThrow({ where: { jobId } });
      expect(app.followUpDraftAt).toBeNull();
      expect(await drafts.draftUser(USER, new Date())).toBe(1);
    });

    it('forgets the drafts access you took back at Google', async () => {
      await at(jobId, 'APPLIED', 8);
      vi.spyOn(client, 'accessToken').mockRejectedValueOnce(new AccessRevokedError());
      expect(await drafts.draftUser(USER, new Date())).toBe(0);
      const row = await t.prisma.gmailAccount.findUniqueOrThrow({ where: { id: accountId } });
      expect(row).toMatchObject({ draftToken: null, draftGrantedAt: null });
      expect(await drafts.users()).toEqual([]);
      expect(await drafts.draftUser(USER, new Date())).toBe(0);
    });

    it('other Google failures are thrown, so the run tries again', async () => {
      await at(jobId, 'APPLIED', 8);
      vi.spyOn(client, 'accessToken').mockRejectedValueOnce(new Error('timeout'));
      await expect(drafts.draftUser(USER, new Date())).rejects.toThrow('timeout');
    });

    it('waits for "Follow up?" (7 days) and skips other statuses', async () => {
      await at(jobId, 'APPLIED', 3);
      expect(await drafts.draftUser(USER, new Date())).toBe(0);
      await at(jobId, 'INTERVIEWING', 30);
      expect(await drafts.draftUser(USER, new Date())).toBe(0);
    });

    it('runs from the daily timer and as one job per user', async () => {
      await at(jobId, 'APPLIED', 8);
      await schedules.fire('FollowUpDraftsService.daily', Date.now());
      await runner.drain(10_000);
      expect(createDraft).toHaveBeenCalledTimes(1);

      const other = await addJob('QA Engineer');
      await at(other, 'APPLIED', 10);
      const draftUser = vi
        .spyOn(drafts, 'draftUser')
        .mockRejectedValueOnce(new Error('boom'))
        .mockResolvedValueOnce(1);
      const before = process.env['SCHEDULER_ENABLED'];
      process.env['SCHEDULER_ENABLED'] = 'true';
      try {
        await drafts.daily();
        await drafts.daily();
      } finally {
        process.env['SCHEDULER_ENABLED'] = before;
      }
      await drafts.daily(); // switched off: does nothing
      expect(draftUser).toHaveBeenCalledTimes(2);
    });

    it('"Allow drafts" is its own Google sign-in, only for a connected address', async () => {
      const res = await request(t.server)
        .get('/gmail/drafts/connect')
        .set('Cookie', t.cookieFor('USER'))
        .expect(302);
      const url = new URL(res.headers['location'] as string);
      expect(url.searchParams.get('scope')).toContain('gmail.compose');
      expect(url.searchParams.get('scope')).not.toContain('gmail.send');
      expect(url.searchParams.get('state')!.startsWith('draft.')).toBe(true);

      await t.prisma.gmailAccount.update({
        where: { id: accountId },
        data: { draftToken: null, draftGrantedAt: null },
      });
      vi.spyOn(client, 'exchangeCode').mockResolvedValueOnce(
        grant({
          email: 'me@gmail.com',
          refreshToken: 'new-draft',
        }),
      );
      const back = await request(t.server)
        .get('/gmail/callback')
        .set('Cookie', t.cookieFor('USER'))
        .query({ code: 'abc', state: `draft.${makeState(USER, KEY)}` });
      expect(back.headers['location']).toBe('http://web.test/settings?gmailDrafts=connected');
      const row = await t.prisma.gmailAccount.findUniqueOrThrow({ where: { id: accountId } });
      expect(row.draftToken).not.toBeNull();
      expect(row.draftToken).not.toContain('new-draft');
      const status = await t.asUser<{ gmailStatus: { accounts: { draftGrantedAt: string }[] } }>(
        STATUS,
      );
      expect(status.data?.gmailStatus.accounts[0]?.draftGrantedAt).not.toBeNull();

      // Google may leave out a new token when you allowed it before: the old one stays.
      vi.spyOn(client, 'exchangeCode').mockResolvedValueOnce(
        grant({
          email: 'me@gmail.com',
          refreshToken: null,
        }),
      );
      await request(t.server)
        .get('/gmail/callback')
        .set('Cookie', t.cookieFor('USER'))
        .query({ code: 'abc', state: `draft.${makeState(USER, KEY)}` });
      const kept = await t.prisma.gmailAccount.findUniqueOrThrow({ where: { id: accountId } });
      expect(kept.draftToken).toBe(row.draftToken);

      vi.spyOn(client, 'exchangeCode').mockResolvedValueOnce(
        grant({
          email: 'other@gmail.com',
          refreshToken: 'x',
        }),
      );
      const other = await request(t.server)
        .get('/gmail/callback')
        .set('Cookie', t.cookieFor('USER'))
        .query({ code: 'abc', state: `draft.${makeState(USER, KEY)}` });
      expect(other.headers['location']).toBe('http://web.test/settings?gmailDrafts=not-connected');

      // Stop drafts keeps reading.
      const stop = await t.asUser<{ stopGmailDrafts: boolean }>(STOP_DRAFTS, { id: accountId });
      expect(stop.data?.stopGmailDrafts).toBe(true);
      const after = await t.prisma.gmailAccount.findUniqueOrThrow({ where: { id: accountId } });
      expect(after).toMatchObject({ draftToken: null, draftGrantedAt: null });
      expect(codeOf(await t.gql(STOP_DRAFTS, { id: accountId }))).toBe('GMAIL_ACCOUNT_NOT_FOUND');
    });

    it('the phone app gets its own drafts sign-in and finishes it', async () => {
      const res = await t.asUser<{ googleConnectUrl: string }>(APP_URL);
      const url = new URL(res.data!.googleConnectUrl);
      expect(url.searchParams.get('scope')).toContain('gmail.compose');
      expect(url.searchParams.get('state')).toMatch(/^app\.draft\.2\./);

      vi.spyOn(client, 'exchangeCode').mockResolvedValueOnce(
        grant({
          email: 'me@gmail.com',
          refreshToken: 'phone-draft',
        }),
      );
      const done = await t.asUser<{ finishGoogleConnect: string }>(FINISH, {
        code: 'abc',
        state: `app.draft.${makeState(USER, KEY)}`,
      });
      expect(done.data?.finishGoogleConnect).toBe('connected');
    });
  });

  describe('search tuner', () => {
    async function hide(id: string, reason: string | null = null): Promise<void> {
      await t.prisma.hiddenJob.create({ data: { userId: USER, jobId: id, reason } });
    }

    it('suggests a title word you keep hiding; yes adds it everywhere', async () => {
      for (let i = 0; i < 5; i++) await hide(await addJob(`Senior Java Engineer ${i}`));
      // Hidden by a rule: says nothing about you.
      await hide(await addJob('Senior Rust Engineer'), 'EXCLUDED_TITLE');
      const search = await t.prisma.savedSearch.create({
        data: { userId: USER, name: 'Java', titles: ['Java Engineer'] },
      });

      const tips = await t.asUser<{ searchTips: { kind: string; value: string }[] }>(TIPS);
      expect(tips.data?.searchTips).toEqual([
        { kind: 'TITLE_WORD', value: 'senior', hidden: 5, total: 5 },
      ]);

      const yes = await t.asUser<{ answerSearchTip: boolean }>(ANSWER, {
        input: { kind: 'TITLE_WORD', value: ' Senior ', accept: true },
      });
      expect(yes.data?.answerSearchTip).toBe(true);
      const profile = await t.prisma.profile.findUniqueOrThrow({ where: { userId: USER } });
      expect(profile.neverTitles).toEqual(['senior']);
      const saved = await t.prisma.savedSearch.findUniqueOrThrow({ where: { id: search.id } });
      expect(saved.excludeTitles).toEqual(['senior']);
      expect((await t.asUser<{ searchTips: unknown[] }>(TIPS)).data?.searchTips).toEqual([]);

      // A second yes changes nothing more.
      await t.asUser(ANSWER, { input: { kind: 'TITLE_WORD', value: 'senior', accept: true } });
      expect(
        (await t.prisma.profile.findUniqueOrThrow({ where: { userId: USER } })).neverTitles,
      ).toEqual(['senior']);
    });

    it('a no is remembered and not asked again', async () => {
      for (let i = 0; i < 5; i++) await hide(await addJob(`Werkstudent Sales ${i}`));
      await t.asUser(ANSWER, {
        input: { kind: 'TITLE_WORD', value: 'werkstudent', accept: false },
      });
      const tips = await t.asUser<{ searchTips: { value: string }[] }>(TIPS);
      expect(tips.data?.searchTips.map((tip) => tip.value)).toEqual(['sales']);
      expect(await t.prisma.profile.findUnique({ where: { userId: USER } })).toBeNull();
    });

    it('suggests skipping fluent German, and yes turns it on', async () => {
      await t.prisma.profile.create({
        data: { userId: USER, languages: ['German (A2)'], skipGerman: false },
      });
      const search = await t.prisma.savedSearch.create({
        data: { userId: USER, name: 'All', source: 'JOBHUNTER', skipFluentGerman: false },
      });
      for (let i = 0; i < 5; i++) {
        await hide(await addJob(`Role ${i}`, 'Fluent German (C1) is required.'));
      }
      const tips = await t.asUser<{ searchTips: { kind: string }[] }>(TIPS);
      expect(tips.data?.searchTips[0]).toMatchObject({ kind: 'FLUENT_GERMAN', hidden: 5 });

      await t.asUser(ANSWER, { input: { kind: 'FLUENT_GERMAN', value: '', accept: true } });
      expect(
        (await t.prisma.profile.findUniqueOrThrow({ where: { userId: USER } })).skipGerman,
      ).toBe(true);
      expect(
        (await t.prisma.savedSearch.findUniqueOrThrow({ where: { id: search.id } }))
          .skipFluentGerman,
      ).toBe(true);
      const after = await t.asUser<{ searchTips: { kind: string }[] }>(TIPS);
      expect(after.data?.searchTips.some((tip) => tip.kind === 'FLUENT_GERMAN')).toBe(false);
    });

    it('FLUENT_GERMAN yes also works with no profile yet', async () => {
      await t.asUser(ANSWER, { input: { kind: 'FLUENT_GERMAN', value: '', accept: true } });
      expect(
        (await t.prisma.profile.findUniqueOrThrow({ where: { userId: USER } })).skipGerman,
      ).toBe(true);
    });
  });

  describe('offer helper', () => {
    let offers: OfferNotesService;
    beforeAll(() => {
      offers = t.app.get(OfferNotesService);
    });

    type Note = { offerNote: { notes: string; aiWritten: boolean; place: string | null } | null };

    it('writes fixed notes when a job moves to Offer, once, and says so in the bell', async () => {
      await at(jobId, 'OFFER');
      expect(await t.prisma.backgroundJob.count({ where: { kind: OFFER_NOTES_JOB } })).toBe(1);
      // No "still empty" check here: with BullMQ a worker may already have written it.
      await runner.drain(10_000);

      const note = await t.asUser<Note>(NOTE, { jobId });
      expect(note.data?.offerNote).toMatchObject({ aiWritten: false, place: null });
      expect(note.data?.offerNote?.notes).toContain('## What to say');
      expect(await bell(OFFER_NOTES)).toHaveLength(1);

      // Run again (a retry): nothing new.
      const job = await t.prisma.backgroundJob.findFirstOrThrow({
        where: { kind: OFFER_NOTES_JOB },
      });
      await offers.run(job);
      await offers.run({ ...job, payload: {} });
      expect(await bell(OFFER_NOTES)).toHaveLength(1);
      // Someone else sees nothing.
      expect((await t.gql<Note>(NOTE, { jobId })).data?.offerNote).toBeNull();
    });

    it('writes German notes for a German user', async () => {
      await t.prisma.user.update({ where: { id: USER }, data: { locale: 'de' } });
      await at(jobId, 'OFFER');
      await runner.drain(10_000);
      expect((await t.asUser<Note>(NOTE, { jobId })).data?.offerNote?.notes).toContain(
        '## Was du sagen kannst',
      );
    });

    it('does nothing when the job left Offer before the notes were written', async () => {
      await at(jobId, 'OFFER');
      await runner.drain(10_000);
      await t.prisma.offerNote.deleteMany();
      await at(jobId, 'APPLIED');
      const job = await t.prisma.backgroundJob.findFirstOrThrow({
        where: { kind: OFFER_NOTES_JOB },
      });
      await offers.run(job);
      expect(await t.prisma.offerNote.count()).toBe(0);
      expect(codeOf(await t.asUser(REWRITE, { jobId }))).toBe('NOT_AN_OFFER');
    });

    it('their offer: saves a yearly amount, refuses nonsense, and clears', async () => {
      await at(jobId, 'OFFER');
      await runner.drain(10_000);
      const set = await t.asUser<{ setOfferAmount: { offerAmount: number } }>(AMOUNT, {
        jobId,
        amount: 55_000,
      });
      expect(set.data?.setOfferAmount).toMatchObject({ offerAmount: 55_000 });
      for (const amount of [0, -5, 20_000_000]) {
        expect(codeOf(await t.asUser(AMOUNT, { jobId, amount }))).toBe('OFFER_AMOUNT_INVALID');
      }
      const cleared = await t.asUser<{ setOfferAmount: { offerAmount: number | null } }>(AMOUNT, {
        jobId,
        amount: null,
      });
      expect(cleared.data?.setOfferAmount.offerAmount).toBeNull();
      expect(codeOf(await t.gql(AMOUNT, { jobId, amount: 1000 }))).toBe('OFFER_NOTE_NOT_FOUND');
    });

    it('"Write again" uses your AI key, and the fixed notes when the AI fails', async () => {
      await at(jobId, 'OFFER');
      await runner.drain(10_000);
      await saveAiKey(t.asUser);
      aiReply = `## Your numbers\n${'Ask for 65,000 EUR and explain why. '.repeat(4)}`;
      const ai = await t.asUser<{ rewriteOfferNotes: { aiWritten: boolean; notes: string } }>(
        REWRITE,
        { jobId },
      );
      expect(ai.data?.rewriteOfferNotes.aiWritten).toBe(true);

      aiReply = 'too short';
      const short = await t.asUser<{ rewriteOfferNotes: { aiWritten: boolean } }>(REWRITE, {
        jobId,
      });
      expect(short.data?.rewriteOfferNotes.aiWritten).toBe(false);

      aiReply = new Error('down');
      const failed = await t.asUser<{ rewriteOfferNotes: { aiWritten: boolean } }>(REWRITE, {
        jobId,
      });
      expect(failed.data?.rewriteOfferNotes.aiWritten).toBe(false);
      expect(await bell(OFFER_NOTES)).toHaveLength(1);
    });

    it('notes and tip answers are in your export', async () => {
      await at(jobId, 'OFFER');
      await runner.drain(10_000);
      await t.asUser(ANSWER, { input: { kind: 'TITLE_WORD', value: 'intern', accept: false } });
      const data = await t.asUser<{ myData: string }>(MY_DATA);
      const exported = JSON.parse(data.data!.myData) as Record<string, unknown[]>;
      expect(exported['offerNotes']).toHaveLength(1);
      expect(exported['searchTipAnswers']).toMatchObject([{ value: 'intern', accepted: false }]);
    });
  });
});
