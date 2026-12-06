import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { JobRunnerService } from '../src/outbox/job-runner.service';
import { FOLLOW_UP_JOB, FollowUpService } from '../src/people/outreach/follow-up.service';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const START = `mutation ($input: StartOutreachInput!) { startOutreach(input: $input) { thread { id } } }`;
const STATUS = `mutation ($input: SetOutreachStatusInput!) { setOutreachStatus(input: $input) {
  status followUpAt } }`;
const FOLLOW_UP = `mutation ($input: SetOutreachFollowUpInput!) { setOutreachFollowUp(input: $input) {
  status followUpAt } }`;
const THREAD = `query ($id: Int!) { outreachThread(id: $id) {
  status noResponseHint replyHint { receivedAt subject } } }`;
const MARK_SENT = `mutation ($input: OutreachDraftInput!, $sent: Boolean!) {
  markOutreachSent(input: $input, sent: $sent) }`;
const SETTINGS = `mutation ($input: UpdateAppSettingsInput!) { updateAppSettings(input: $input) {
  outreachRollout } }`;

const DAY = 24 * 60 * 60 * 1000;

describe('Outreach › follow-up reminders and hints (Phase 2.3)', () => {
  let t: TestApp;
  let followUps: FollowUpService;
  let jobId: string;
  let contactId: number;

  beforeAll(async () => {
    t = await createTestApp();
    followUps = t.app.get(FollowUpService);
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    const company = await t.prisma.company.create({ data: { name: 'Acme Mobility GmbH' } });
    const job = await t.prisma.job.create({
      data: {
        source: 'MANUAL',
        title: 'Senior Frontend Engineer',
        companyId: company.id,
        postedAt: new Date(),
        language: 'en',
      },
    });
    jobId = job.id;
    await t.prisma.userJob.create({ data: { userId: 1, jobId } });
    const contact = await t.prisma.contact.create({
      data: {
        userId: 1,
        companyId: company.id,
        name: 'Jana Weber',
        nameKey: 'jana weber',
        title: 'Engineering Manager',
        email: 'jana.weber@acme.example',
      },
    });
    contactId = contact.id;
    await t.prisma.contactJob.create({
      data: { contactId, userId: 1, jobId, roleKind: 'HIRING_LEAD' },
    });
    await t.prisma.contactEvidence.create({
      data: {
        contactId,
        source: 'TEAM_PAGE',
        url: 'https://acme.example/team',
        quote: 'Jana Weber – Engineering Manager',
        quoteHash: 'h1',
      },
    });
  });

  /** A thread marked sent `daysAgo` days ago; its reminder is 7 days after that. */
  const sentThread = async (daysAgo: number) => {
    const res = await t.gql<{ startOutreach: { thread: { id: number } } }>(START, {
      input: { contactId, jobId, purpose: 'HIRING_MANAGER_INTRO', channel: 'EMAIL' },
    });
    expect(res.errors).toBeUndefined();
    const id = res.data!.startOutreach.thread.id;
    // The thread must look old enough for a sent date that far back.
    await t.prisma.outreachThread.update({
      where: { id },
      data: { createdAt: new Date(Date.now() - (daysAgo + 1) * DAY) },
    });
    const sent = await t.gql(STATUS, {
      input: {
        threadId: id,
        status: 'SENT',
        at: new Date(Date.now() - daysAgo * DAY).toISOString(),
      },
    });
    expect(sent.errors).toBeUndefined();
    return id;
  };

  const jobs = () =>
    t.prisma.backgroundJob.findMany({ where: { kind: FOLLOW_UP_JOB }, orderBy: { id: 'asc' } });
  const thread = async (id: number) =>
    (
      await t.gql<{
        outreachThread: {
          status: string;
          noResponseHint: boolean;
          replyHint: { subject: string } | null;
        };
      }>(THREAD, { id })
    ).data!.outreachThread;

  it('queues one reminder for the date, and running it twice makes the thread due once', async () => {
    const id = await sentThread(8);
    const [job, ...rest] = await jobs();
    expect(rest).toHaveLength(0);
    const row = await t.prisma.outreachThread.findUniqueOrThrow({ where: { id } });
    expect(job?.runAt.toISOString()).toBe(row.followUpAt?.toISOString());
    expect(job?.payload).toEqual({ threadId: id, followUpAt: row.followUpAt?.toISOString() });

    await followUps.run(job!);
    await followUps.run(job!);
    expect((await thread(id)).status).toBe('FOLLOW_UP_DUE');
    expect(
      await t.prisma.outreachEvent.count({ where: { threadId: id, type: 'FOLLOW_UP_DUE' } }),
    ).toBe(1);
    const notes = await t.prisma.notification.findMany({ where: { userId: 1 } });
    expect(notes).toHaveLength(1);
    expect(notes[0]?.kind).toBe('OUTREACH_FOLLOW_UP');
    // The bell holds the thread's id only, never the person's name.
    expect(JSON.stringify(notes[0]?.data)).not.toContain('Jana');
    expect(notes[0]?.data).toMatchObject({ refId: id });
  });

  it('a changed date is a new job; the old one changes nothing', async () => {
    const id = await sentThread(1);
    const until = new Date(Date.now() + 10 * DAY);
    const moved = await t.gql(FOLLOW_UP, {
      input: { threadId: id, followUpAt: until.toISOString() },
    });
    expect(moved.errors).toBeUndefined();
    const [old, next] = await jobs();
    expect(next?.runAt.toISOString()).toBe(until.toISOString());

    await followUps.run(old!);
    expect((await thread(id)).status).toBe('SENT');
    expect(await t.prisma.notification.count()).toBe(0);
  });

  it('a thread that finished or was deleted before the date is simply done', async () => {
    const id = await sentThread(8);
    const [job] = await jobs();
    await t.gql(STATUS, { input: { threadId: id, status: 'REPLIED' } });
    await followUps.run(job!);
    expect((await thread(id)).status).toBe('REPLIED');
    await t.prisma.outreachThread.delete({ where: { id } });
    await expect(followUps.run(job!)).resolves.toBeUndefined();
    expect(await t.prisma.notification.count()).toBe(0);
  });

  it('with Outreach off the status still moves, but no bell note is shown', async () => {
    const id = await sentThread(8);
    const [job] = await jobs();
    await t.gql(SETTINGS, { input: { outreachRollout: 'OFF' } });
    await followUps.run(job!);
    const row = await t.prisma.outreachThread.findUniqueOrThrow({ where: { id } });
    expect(row.status).toBe('FOLLOW_UP_DUE');
    expect(await t.prisma.notification.count()).toBe(0);
  });

  it('the old "I sent it" tick queues the reminder too', async () => {
    const res = await t.gql(MARK_SENT, { input: { contactId, jobId }, sent: true });
    expect(res.errors).toBeUndefined();
    const [job] = await jobs();
    expect(job?.kind).toBe(FOLLOW_UP_JOB);
  });

  it('the daily sweep queues a missed reminder again, and hints "No response" once', async () => {
    const id = await sentThread(15);
    // The job was lost (e.g. a restore): the sweep puts it back.
    await t.prisma.backgroundJob.deleteMany();
    const first = await followUps.sweep(new Date());
    expect(first).toEqual({ queued: 1, hints: 1 });
    expect(await jobs()).toHaveLength(1);
    await t.app.get(JobRunnerService).drain();
    const shown = await thread(id);
    expect(shown.noResponseHint).toBe(true);
    // The missed reminder made it due; "No response" is never set by itself (D3).
    expect(shown.status).toBe('FOLLOW_UP_DUE');

    const again = await followUps.sweep(new Date());
    expect(again).toEqual({ queued: 0, hints: 0 });
    expect(
      await t.prisma.outreachEvent.count({ where: { threadId: id, type: 'NO_RESPONSE_HINT' } }),
    ).toBe(1);
    expect(await t.prisma.notification.count({ where: { kind: 'OUTREACH_NO_RESPONSE' } })).toBe(1);

    // After a follow-up the hint is gone until 14 days after that one.
    await t.gql(STATUS, { input: { threadId: id, status: 'FOLLOW_UP_SENT' } });
    expect((await thread(id)).noResponseHint).toBe(false);
  });

  it('gives no "No response" hint before 14 days', async () => {
    await sentThread(10);
    await t.prisma.backgroundJob.deleteMany();
    expect((await followUps.sweep(new Date())).hints).toBe(0);
  });

  it('shows a reply hint when their email is in your Gmail after you wrote (D5)', async () => {
    const id = await sentThread(3);
    expect((await thread(id)).replyHint).toBeNull();
    const account = await t.prisma.gmailAccount.create({
      data: { userId: 1, email: 'me@example.com', refreshToken: 'x' },
    });
    const mail = (receivedAt: Date, subject: string, messageId: string) =>
      t.prisma.mailSuggestion.create({
        data: {
          userId: 1,
          accountId: account.id,
          jobId,
          messageId,
          fromAddress: 'Jana Weber <Jana.Weber@acme.example>',
          subject,
          snippet: '',
          receivedAt,
          status: 'INTERVIEWING',
        },
      });
    // An email from before you wrote is not an answer.
    await mail(new Date(Date.now() - 5 * DAY), 'Old', 'm1');
    expect((await thread(id)).replyHint).toBeNull();
    await mail(new Date(Date.now() - DAY), 'Re: Senior Frontend Engineer', 'm2');
    const shown = await thread(id);
    expect(shown.replyHint?.subject).toBe('Re: Senior Frontend Engineer');
    // Only a hint: you mark Replied yourself.
    expect(shown.status).toBe('SENT');
  });
});
