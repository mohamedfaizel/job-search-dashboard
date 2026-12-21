import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiKeysService } from '../src/api-keys/api-keys.service';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const THREAD_FIELDS = `id contactId jobId purpose channel status language followUpAt followUpCount
  sentAt steps { step revisions latest { id revision origin body subject sourceLine sentAt } }
  events { type status } allowedStatuses allowedActions`;
const START = `mutation ($input: StartOutreachInput!) { startOutreach(input: $input) {
  existing thread { ${THREAD_FIELDS} } } }`;
const SAVE = `mutation ($input: SaveOutreachRevisionInput!) { saveOutreachRevision(input: $input) {
  id step revision origin body } }`;
const REGENERATE = `mutation ($id: Int!, $step: Int!) { regenerateOutreachDraft(threadId: $id, step: $step) {
  revision origin } }`;
const STATUS = `mutation ($input: SetOutreachStatusInput!) { setOutreachStatus(input: $input) {
  ${THREAD_FIELDS} } }`;
const FOLLOW_UP = `mutation ($input: SetOutreachFollowUpInput!) { setOutreachFollowUp(input: $input) {
  status followUpAt } }`;
const START_FOLLOW_UP = `mutation ($id: Int!) { startFollowUpDraft(threadId: $id) { step revision subject } }`;
const UNDO = `mutation ($id: Int!) { undoOutreachStatus(threadId: $id) { ${THREAD_FIELDS} } }`;
const DELETE = `mutation ($id: Int!) { deleteOutreachThread(threadId: $id) }`;
const THREAD = `query ($id: Int!) { outreachThread(id: $id) { ${THREAD_FIELDS} } }`;
const REVISIONS = `query ($id: Int!) { outreachRevisions(threadId: $id, step: 0) { revision origin } }`;
const FOLLOW_UPS = `query ($before: DateTime) { outreachFollowUps(dueBefore: $before) {
  threadId contactName jobTitle status } }`;
const MARK_SENT = `mutation ($input: OutreachDraftInput!, $sent: Boolean!) {
  markOutreachSent(input: $input, sent: $sent) }`;
const PEOPLE = `query ($jobId: ID!) { jobPeople(jobId: $jobId) { contacts {
  id roleKind roleKindByUser roleRelevance reasons { code } threads { id purpose status } } } }`;
const SET_ROLE = `mutation ($input: SetContactRoleInput!) { setContactRole(input: $input) {
  roleKindByUser roleDetail reasons { code } } }`;
const IMPROVE = `mutation ($input: ImproveOutreachInput!) { improveOutreachRevision(input: $input) {
  removed aiLeftToday revision { revision origin subject body sourceLine } } }`;
const SETTINGS = `mutation ($input: UpdateAppSettingsInput!) { updateAppSettings(input: $input) {
  peopleRollout outreachRollout } }`;

type Code = { errors?: { extensions?: Record<string, unknown> }[] };
const codeOf = (res: Code) => res.errors?.[0]?.extensions?.['apiCode'];
const DAY = 24 * 60 * 60 * 1000;

interface Thread {
  id: number;
  status: string;
  followUpAt: string | null;
  followUpCount: number;
  sentAt: string | null;
  steps: {
    step: number;
    revisions: number;
    latest: { id: number; revision: number; origin: string; body: string; sentAt: string | null };
  }[];
  events: { type: string; status: string | null }[];
  allowedStatuses: string[];
  allowedActions: string[];
}

describe('Outreach › saved messages, versions and status (Phase 2.2 and 2.3)', () => {
  let t: TestApp;
  let jobId: string;
  let contactId: number;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.app.close();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    // These tests fake Claude's answers; new accounts start on Gemini.
    await t.prisma.user.updateMany({ data: { aiProvider: 'ANTHROPIC' } });
    const company = await t.prisma.company.create({ data: { name: 'Acme Mobility GmbH' } });
    const job = await t.prisma.job.create({
      data: {
        source: 'MANUAL',
        title: 'Senior Frontend Engineer (m/w/d)',
        companyId: company.id,
        postedAt: new Date(),
        language: 'en',
      },
    });
    jobId = job.id;
    await t.prisma.userJob.create({ data: { userId: 1, jobId } });
    contactId = await person(1, 'Jana Weber', 'jana.weber@acme.example');
  });

  const person = async (userId: number, name: string, email: string | null) => {
    const row = await t.prisma.contact.create({
      data: {
        userId,
        companyId: (await t.prisma.company.findFirstOrThrow()).id,
        name,
        nameKey: name.toLowerCase(),
        title: 'Engineering Manager Web',
        email,
      },
    });
    await t.prisma.contactJob.create({
      data: { contactId: row.id, userId, jobId, roleKind: 'HIRING_LEAD' },
    });
    await t.prisma.contactEvidence.create({
      data: {
        contactId: row.id,
        source: 'TEAM_PAGE',
        url: 'https://acme.example/team',
        quote: `${name} – Engineering Manager Web`,
        quoteHash: `h${row.id}`,
      },
    });
    return row.id;
  };

  const start = async (over: Record<string, unknown> = {}) => {
    const res = await t.gql<{ startOutreach: { existing: boolean; thread: Thread } }>(START, {
      input: { contactId, jobId, purpose: 'HIRING_MANAGER_INTRO', channel: 'EMAIL', ...over },
    });
    expect(res.errors).toBeUndefined();
    return res.data!.startOutreach;
  };

  const status = async (threadId: number, to: string, extra: Record<string, unknown> = {}) =>
    t.gql<{ setOutreachStatus: Thread }>(STATUS, { input: { threadId, status: to, ...extra } });

  it('starts one message per person, job and kind, with a template first version', async () => {
    const first = await start();
    expect(first.existing).toBe(false);
    expect(first.thread).toMatchObject({ status: 'DRAFTED', language: 'en', followUpCount: 0 });
    expect(first.thread.steps).toHaveLength(1);
    expect(first.thread.steps[0]?.latest).toMatchObject({ revision: 1, origin: 'TEMPLATE' });
    expect(first.thread.steps[0]?.latest.body).toContain('Hello Jana Weber');
    expect(first.thread.allowedStatuses).toEqual(['READY', 'SENT', 'CANCELLED']);

    // Starting the same again opens it: no second thread.
    const again = await start();
    expect(again).toMatchObject({ existing: true, thread: { id: first.thread.id } });
    expect(await t.prisma.outreachThread.count()).toBe(1);

    // Another kind to the same person is its own thread.
    const linked = await start({ purpose: 'LINKEDIN_CONNECT', channel: 'LINKEDIN' });
    expect(linked.existing).toBe(false);
  });

  it('refuses kinds and channels that do not fit', async () => {
    const referral = await t.gql(START, {
      input: { contactId, jobId, purpose: 'REFERRAL_REQUEST', channel: 'EMAIL' },
    });
    expect(codeOf(referral)).toBe('OUTREACH_PURPOSE_NOT_ALLOWED');
    const thanks = await t.gql(START, {
      input: { contactId, jobId, purpose: 'INTERVIEW_THANK_YOU', channel: 'EMAIL' },
    });
    expect(codeOf(thanks)).toBe('OUTREACH_PURPOSE_NOT_ALLOWED');
    const noEmail = await person(1, 'Max Lang', null);
    const email = await t.gql(START, {
      input: { contactId: noEmail, jobId, purpose: 'HIRING_MANAGER_INTRO', channel: 'EMAIL' },
    });
    expect(codeOf(email)).toBe('OUTREACH_CHANNEL_NOT_ALLOWED');
    const ok = await start({ purpose: 'REFERRAL_REQUEST', relationNote: 'We met at JSConf EU' });
    expect(ok.existing).toBe(false);
  });

  it('keeps every version, and editing a Ready message makes it Drafted again', async () => {
    const { thread } = await start();
    expect((await status(thread.id, 'READY')).data?.setOutreachStatus.status).toBe('READY');
    const saved = await t.gql<{ saveOutreachRevision: { revision: number; body: string } }>(SAVE, {
      input: { threadId: thread.id, step: 0, subject: 'Hi', body: '  My own words\u0007  ' },
    });
    expect(saved.errors).toBeUndefined();
    expect(saved.data?.saveOutreachRevision).toMatchObject({ revision: 2, body: 'My own words' });
    const regen = await t.gql<{ regenerateOutreachDraft: { revision: number; origin: string } }>(
      REGENERATE,
      { id: thread.id, step: 0 },
    );
    expect(regen.data?.regenerateOutreachDraft).toEqual({ revision: 3, origin: 'TEMPLATE' });

    const got = await t.gql<{ outreachThread: Thread }>(THREAD, { id: thread.id });
    expect(got.data?.outreachThread.status).toBe('DRAFTED');
    expect(got.data?.outreachThread.steps[0]?.revisions).toBe(3);
    const list = await t.gql<{ outreachRevisions: { revision: number; origin: string }[] }>(
      REVISIONS,
      { id: thread.id },
    );
    expect(list.data?.outreachRevisions.map((r) => r.origin)).toEqual([
      'TEMPLATE',
      'USER',
      'TEMPLATE',
    ]);

    const empty = await t.gql(SAVE, { input: { threadId: thread.id, step: 0, body: '  ' } });
    expect(codeOf(empty)).toBe('OUTREACH_EMPTY');
  });

  it('keeps at most 20 versions per step', async () => {
    const { thread } = await start();
    for (let i = 0; i < 21; i++) {
      await t.gql(SAVE, { input: { threadId: thread.id, step: 0, body: `Version ${i}` } });
    }
    const rows = await t.prisma.outreachMessage.findMany({ orderBy: { revision: 'asc' } });
    expect(rows).toHaveLength(20);
    expect(rows[0]?.revision).toBe(3);
    expect(rows.at(-1)?.revision).toBe(22);
  });

  it('marks it sent with a reminder 7 days later, then follow-ups up to two', async () => {
    const { thread } = await start();
    const sentAt = new Date(Date.now() - 2 * DAY);
    const sent = await status(thread.id, 'SENT', { at: sentAt.toISOString() });
    expect(sent.errors).toBeUndefined();
    const after = sent.data!.setOutreachStatus;
    expect(after.status).toBe('SENT');
    expect(new Date(after.followUpAt!).getTime()).toBe(sentAt.getTime() + 7 * DAY);
    expect(after.steps[0]?.latest.sentAt).toBe(sentAt.toISOString());
    expect(after.allowedActions).toEqual(['SET_FOLLOW_UP', 'START_FOLLOW_UP', 'UNDO']);
    // The old "I sent it" date on the link follows, for older apps.
    const link = await t.prisma.contactJob.findFirstOrThrow();
    expect(link.sentAt?.toISOString()).toBe(sentAt.toISOString());
    expect(link.state).toBe('KEPT');

    // Text of a sent message cannot change any more.
    const late = await t.gql(SAVE, { input: { threadId: thread.id, step: 0, body: 'x' } });
    expect(codeOf(late)).toBe('OUTREACH_BAD_STATUS_CHANGE');

    const fu = await t.gql<{ startFollowUpDraft: { step: number; subject: string } }>(
      START_FOLLOW_UP,
      { id: thread.id },
    );
    expect(fu.data?.startFollowUpDraft.step).toBe(1);
    expect(fu.data?.startFollowUpDraft.subject).toMatch(/^Re: /);
    // Opening it again gives the same draft, not a new version.
    await t.gql(START_FOLLOW_UP, { id: thread.id });
    expect(await t.prisma.outreachMessage.count({ where: { step: 1 } })).toBe(1);

    await status(thread.id, 'FOLLOW_UP_SENT');
    const two = await status(thread.id, 'FOLLOW_UP_SENT');
    expect(two.data?.setOutreachStatus).toMatchObject({ followUpCount: 2, followUpAt: null });
    expect(codeOf(await status(thread.id, 'FOLLOW_UP_SENT'))).toBe('OUTREACH_BAD_STATUS_CHANGE');
    expect(codeOf(await t.gql(START_FOLLOW_UP, { id: thread.id }))).toBe('FOLLOW_UP_LIMIT');

    const future = await status(thread.id, 'REPLIED', {
      at: new Date(Date.now() + DAY).toISOString(),
    });
    expect(codeOf(future)).toBe('OUTREACH_DATE_INVALID');
    const replied = await status(thread.id, 'REPLIED');
    expect(replied.data?.setOutreachStatus.status).toBe('REPLIED');
  });

  it('moves the reminder, lists due ones, and undoes your last change once', async () => {
    const { thread } = await start();
    await status(thread.id, 'SENT');
    const bad = await t.gql(FOLLOW_UP, {
      input: { threadId: thread.id, followUpAt: new Date(Date.now() + 90 * DAY).toISOString() },
    });
    expect(codeOf(bad)).toBe('FOLLOW_UP_DATE_INVALID');
    const when = new Date(Date.now() + 3 * DAY);
    const moved = await t.gql<{ setOutreachFollowUp: { followUpAt: string } }>(FOLLOW_UP, {
      input: { threadId: thread.id, followUpAt: when.toISOString() },
    });
    expect(moved.data?.setOutreachFollowUp.followUpAt).toBe(when.toISOString());

    const due = await t.gql<{ outreachFollowUps: { threadId: number; contactName: string }[] }>(
      FOLLOW_UPS,
      {},
    );
    expect(due.data?.outreachFollowUps).toEqual([
      expect.objectContaining({ threadId: thread.id, contactName: 'Jana Weber' }),
    ]);

    // Undo the reminder change, then the "sent".
    const one = await t.gql<{ undoOutreachStatus: Thread }>(UNDO, { id: thread.id });
    expect(one.data?.undoOutreachStatus.status).toBe('SENT');
    expect(codeOf(await t.gql(UNDO, { id: thread.id }))).toBe('OUTREACH_NOTHING_TO_UNDO');
  });

  it('undoing "sent" puts back the draft, the version and the link date', async () => {
    const { thread } = await start();
    await status(thread.id, 'SENT');
    const undone = await t.gql<{ undoOutreachStatus: Thread }>(UNDO, { id: thread.id });
    expect(undone.data?.undoOutreachStatus).toMatchObject({
      status: 'DRAFTED',
      sentAt: null,
      followUpAt: null,
    });
    expect(undone.data?.undoOutreachStatus.steps[0]?.latest.sentAt).toBeNull();
    expect((await t.prisma.contactJob.findFirstOrThrow()).sentAt).toBeNull();
  });

  it('the old "I sent it" tick keeps the first thread in step', async () => {
    const input = { contactId, jobId };
    expect((await t.gql(MARK_SENT, { input, sent: true })).errors).toBeUndefined();
    const made = await t.prisma.outreachThread.findFirstOrThrow();
    expect(made).toMatchObject({
      purpose: 'HIRING_MANAGER_INTRO',
      status: 'SENT',
      channel: 'EMAIL',
    });
    expect(made.followUpAt).not.toBeNull();
    // Ticking again does not make a second one; unticking removes the one it made.
    await t.gql(MARK_SENT, { input, sent: true });
    expect(await t.prisma.outreachThread.count()).toBe(1);
    await t.gql(MARK_SENT, { input, sent: false });
    expect(await t.prisma.outreachThread.count()).toBe(0);

    // A thread you wrote is marked sent by the tick, and back to Drafted by unticking.
    const { thread } = await start();
    await t.gql(MARK_SENT, { input, sent: true });
    expect(
      (await t.prisma.outreachThread.findUniqueOrThrow({ where: { id: thread.id } })).status,
    ).toBe('SENT');
    await t.gql(MARK_SENT, { input, sent: false });
    expect(
      (await t.prisma.outreachThread.findUniqueOrThrow({ where: { id: thread.id } })).status,
    ).toBe('DRAFTED');
  });

  it('your role correction changes relevance for this job, and threads show on the card', async () => {
    const { thread } = await start();
    const before = await t.gql<{ jobPeople: { contacts: { roleRelevance: string }[] } }>(PEOPLE, {
      jobId,
    });
    expect(before.data?.jobPeople.contacts[0]?.roleRelevance).toBe('HIGH');
    const set = await t.gql<{
      setContactRole: { roleKindByUser: string; roleDetail: string; reasons: { code: string }[] };
    }>(SET_ROLE, { input: { contactId, jobId, roleKind: 'RECRUITER' } });
    expect(set.errors).toBeUndefined();
    expect(set.data?.setContactRole).toMatchObject({
      roleKindByUser: 'RECRUITER',
      roleDetail: 'RECRUITER',
    });
    expect(set.data?.setContactRole.reasons[0]?.code).toBe('YOU_SAID');
    const legal = await t.gql(SET_ROLE, { input: { contactId, jobId, roleKind: 'LEGAL' } });
    expect(legal.errors).toBeDefined();

    const after = await t.gql<{
      jobPeople: { contacts: { roleKind: string; threads: { id: number; status: string }[] }[] };
    }>(PEOPLE, { jobId });
    // The proof's role is unchanged.
    expect(after.data?.jobPeople.contacts[0]?.roleKind).toBe('HIRING_LEAD');
    expect(after.data?.jobPeople.contacts[0]?.threads).toEqual([
      expect.objectContaining({ id: thread.id, status: 'DRAFTED' }),
    ]);
    const reset = await t.gql<{ setContactRole: { roleKindByUser: string | null } }>(SET_ROLE, {
      input: { contactId, jobId, roleKind: null },
    });
    expect(reset.data?.setContactRole.roleKindByUser).toBeNull();
  });

  it('warns softly when you wrote to them about another job in the last 14 days', async () => {
    const other = await t.prisma.job.create({
      data: {
        source: 'MANUAL',
        title: 'Data Engineer (Platform)',
        companyId: (await t.prisma.company.findFirstOrThrow()).id,
        postedAt: new Date(),
      },
    });
    await t.prisma.userJob.create({ data: { userId: 1, jobId: other.id } });
    await t.prisma.contactJob.create({
      data: { contactId, userId: 1, jobId: other.id, roleKind: 'HIRING_LEAD' },
    });
    const RECENT = `query ($jobId: ID!) { jobPeople(jobId: $jobId) { contacts {
      id wroteRecently { jobId jobTitle sentAt } threads { id sentAt } } } }`;
    type Recent = {
      jobPeople: {
        contacts: {
          wroteRecently: { jobId: string; jobTitle: string; sentAt: string } | null;
          threads: { id: number; sentAt: string | null }[];
        }[];
      };
    };
    const { thread } = await start({ jobId: other.id });
    const before = await t.gql<Recent>(RECENT, { jobId });
    expect(before.data?.jobPeople.contacts[0]?.wroteRecently).toBeNull();

    const sixDaysAgo = new Date(Date.now() - 6 * DAY);
    expect(
      (await status(thread.id, 'SENT', { at: sixDaysAgo.toISOString() })).errors,
    ).toBeUndefined();
    const after = await t.gql<Recent>(RECENT, { jobId });
    expect(after.data?.jobPeople.contacts[0]?.wroteRecently).toEqual({
      jobId: other.id,
      jobTitle: 'Data Engineer (Platform)',
      sentAt: sixDaysAgo.toISOString(),
    });
    // Not for the job you wrote about: there the thread itself shows it.
    const same = await t.gql<Recent>(RECENT, { jobId: other.id });
    expect(same.data?.jobPeople.contacts[0]?.wroteRecently).toBeNull();
    expect(same.data?.jobPeople.contacts[0]?.threads[0]?.sentAt).toBe(sixDaysAgo.toISOString());

    // Older than 14 days: no warning.
    await t.prisma.outreachThread.update({
      where: { id: thread.id },
      data: { sentAt: new Date(Date.now() - 15 * DAY) },
    });
    const old = await t.gql<Recent>(RECENT, { jobId });
    expect(old.data?.jobPeople.contacts[0]?.wroteRecently).toBeNull();
  });

  it("never shows another user's thread, and needs Outreach switched on", async () => {
    const { thread } = await start();
    // User 2 is not an admin: Outreach stays off for them even with People on for everyone.
    expect(
      (await t.gql(SETTINGS, { input: { peopleRollout: 'EVERYONE' } })).errors,
    ).toBeUndefined();
    expect(codeOf(await t.asUser(THREAD, { id: thread.id }))).toBe('OUTREACH_DISABLED');
    const enabled = `query { outreachEnabled }`;
    expect((await t.asUser<{ outreachEnabled: boolean }>(enabled)).data?.outreachEnabled).toBe(
      false,
    );
    expect((await t.gql<{ outreachEnabled: boolean }>(enabled)).data?.outreachEnabled).toBe(true);
    const on = await t.gql<{ updateAppSettings: { outreachRollout: string } }>(SETTINGS, {
      input: { outreachRollout: 'EVERYONE' },
    });
    expect(on.data?.updateAppSettings.outreachRollout).toBe('EVERYONE');
    expect(codeOf(await t.asUser(THREAD, { id: thread.id }))).toBe('OUTREACH_NOT_FOUND');
    expect(codeOf(await t.asUser(DELETE, { id: thread.id }))).toBe('OUTREACH_NOT_FOUND');
    expect(codeOf(await t.asUser(UNDO, { id: thread.id }))).toBe('OUTREACH_NOT_FOUND');

    // Off again: you can still delete your own thread.
    await t.gql(SETTINGS, { input: { outreachRollout: 'OFF' } });
    expect(codeOf(await t.gql(THREAD, { id: thread.id }))).toBe('OUTREACH_DISABLED');
    expect((await t.gql(DELETE, { id: thread.id })).data).toEqual({ deleteOutreachThread: true });
    expect(await t.prisma.outreachThread.count()).toBe(0);
  });

  it('goes with the person: deleting or blocking them deletes their threads', async () => {
    const { thread } = await start();
    await t.gql(SAVE, { input: { threadId: thread.id, step: 0, body: 'Mine' } });
    await t.gql(`mutation ($id: Int!) { blockContact(contactId: $id) }`, { id: contactId });
    expect(await t.prisma.outreachThread.count()).toBe(0);
    expect(await t.prisma.outreachMessage.count()).toBe(0);
    expect(await t.prisma.outreachEvent.count()).toBe(0);
  });

  it('merging two people moves their threads; on a clash the newer one stays', async () => {
    const { thread: older } = await start();
    const twin = await person(1, 'Jana Weber', null);
    const newer = await t.gql<{ startOutreach: { thread: Thread } }>(START, {
      input: { contactId: twin, jobId, purpose: 'HIRING_MANAGER_INTRO', channel: 'OTHER' },
    });
    const linked = await t.gql<{ startOutreach: { thread: Thread } }>(START, {
      input: { contactId: twin, jobId, purpose: 'LINKEDIN_CONNECT', channel: 'LINKEDIN' },
    });
    const merged = await t.gql(
      `mutation ($k: Int!, $m: Int!) { mergeContacts(keepId: $k, mergeId: $m) }`,
      {
        k: contactId,
        m: twin,
      },
    );
    expect(merged.errors).toBeUndefined();
    const left = await t.prisma.outreachThread.findMany({ orderBy: { id: 'asc' } });
    expect(left.map((r) => r.id)).toEqual([
      newer.data!.startOutreach.thread.id,
      linked.data!.startOutreach.thread.id,
    ]);
    expect(left.every((r) => r.contactId === contactId)).toBe(true);
    expect(left.map((r) => r.id)).not.toContain(older.id);
  });

  /** A fake Claude that answers with this text, and keeps every prompt it was sent. */
  const fakeAi = (answer: string) => {
    vi.spyOn(t.app.get(ApiKeysService), 'aiKey').mockResolvedValue({ key: 'sk-test', model: null });
    const realFetch = globalThis.fetch;
    const prompts: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
      const address = url instanceof Request ? url.url : url.toString();
      if (!address.includes('api.anthropic.com')) return realFetch(url, init);
      prompts.push(typeof init?.body === 'string' ? init.body : '');
      return Promise.resolve(Response.json({ content: [{ type: 'text', text: answer }] }));
    });
    return prompts;
  };

  it('writes each kind from its own template, and a short LinkedIn note', async () => {
    const recruiter = await start({ purpose: 'RECRUITER_INTRO' });
    expect(recruiter.thread.steps[0]?.latest.body).toContain('hiring process');
    const note = await start({ purpose: 'LINKEDIN_CONNECT', channel: 'LINKEDIN' });
    const latest = note.thread.steps[0]!.latest as unknown as {
      body: string;
      sourceLine: string;
      subject: string;
    };
    expect(latest.subject).toBe('');
    expect(latest.body.length + latest.sourceLine.length + 1).toBeLessThanOrEqual(200);
    const long = await t.gql(SAVE, {
      input: { threadId: note.thread.id, step: 0, body: 'x'.repeat(200) },
    });
    expect(codeOf(long)).toBe('OUTREACH_TOO_LONG');
  });

  it('improves a saved step with your AI key: the name never goes out, unsupported sentences go', async () => {
    const { thread } = await start();
    const prompts = fakeAi(
      JSON.stringify({
        subject: 'Frontend role at Acme',
        greeting: 'Hello {{NAME}},',
        sentences: [
          { text: 'I saw the Senior Frontend Engineer role at Acme Mobility GmbH.', uses: [] },
          { text: 'I have 12 years of experience with React.', uses: ['F1'] },
          { text: 'As we discussed, I am a great fit.', uses: [] },
          { text: 'Would you have 15 minutes for a short call?', uses: [] },
        ],
        closing: 'Best regards,',
      }),
    );
    const res = await t.gql<{
      improveOutreachRevision: {
        removed: string[];
        aiLeftToday: number;
        revision: { revision: number; origin: string; body: string; sourceLine: string };
      };
    }>(IMPROVE, { input: { threadId: thread.id, step: 0, tone: 'SHORTER' } });
    expect(res.errors).toBeUndefined();
    const got = res.data!.improveOutreachRevision;
    expect(prompts[0]).not.toContain('Jana Weber');
    expect(prompts[0]).not.toContain('Weber');
    expect(prompts[0]).toContain('{{NAME}}');
    expect(prompts[0]).toContain('noticeably shorter');
    expect(got.revision).toMatchObject({ revision: 2, origin: 'AI' });
    expect(got.revision.body).toContain('Hello Jana Weber,');
    expect(got.revision.body).toContain('15 minutes');
    expect(got.revision.sourceLine).toContain('acme.example/team');
    expect(got.removed).toEqual([
      'I have 12 years of experience with React.',
      'As we discussed, I am a great fit.',
    ]);
    expect(got.aiLeftToday).toBe(19);
    const row = await t.prisma.outreachMessage.findFirstOrThrow({ where: { revision: 2 } });
    expect(row).toMatchObject({ origin: 'AI', aiProvider: 'ANTHROPIC' });
    expect(row.removed).toEqual(got.removed);
  });

  it('keeps your draft when the AI answer is not JSON, and does not retry', async () => {
    const { thread } = await start();
    const prompts = fakeAi('Subject: Hi\n\nHello there');
    const res = await t.gql(IMPROVE, { input: { threadId: thread.id, step: 0 } });
    expect(codeOf(res)).toBe('AI_ANSWER_INVALID');
    expect(prompts).toHaveLength(1);
    expect(await t.prisma.outreachMessage.count()).toBe(1);
  });
});
