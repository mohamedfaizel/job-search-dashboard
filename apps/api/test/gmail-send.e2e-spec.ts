import request from 'supertest';
import type { MockInstance } from 'vitest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccessRevokedError, GmailClient, SendError } from '../src/gmail/gmail.client';
import { makeState } from '../src/gmail/oauth-state';
import { encryptToken, keyFrom } from '../src/gmail/token-crypto';
import { JobRunnerService } from '../src/outbox/job-runner.service';
import { BlockKeys } from '../src/people/block-keys.service';
import {
  GMAIL_SEND_JOB,
  GmailSendService,
  startOfUtcDay,
} from '../src/people/outreach/gmail-send.service';
import { QueueRegistry } from '../src/queue/queue-registry.service';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers, grant } from './helpers';

const KEY = 'test-gmail-key';
const ATTEMPT = `id threadId messageId accountId toAddress status errorCode tries approvedAt sentAt`;
const APPROVE = `mutation ($input: ApproveSendInput!) { approveOutreachSend(input: $input) { ${ATTEMPT} } }`;
const RESOLVE = `mutation ($input: ResolveSendInput!) { resolveOutreachSend(input: $input) { ${ATTEMPT} } }`;
const ATTEMPTS = `query ($id: Int!) { outreachSendAttempts(threadId: $id) { ${ATTEMPT} } }`;
const SENDING = `query { gmailSending { enabled leftToday dailyLimit } }`;
const SETTINGS = `mutation ($input: UpdateAppSettingsInput!) { updateAppSettings(input: $input) {
  gmailSendRollout } }`;
const STATUS = `query { gmailStatus { accounts { id email sendGrantedAt } } }`;
const STOP = `mutation ($id: Int!) { stopGmailSending(id: $id) }`;
const START = `mutation ($input: StartOutreachInput!) { startOutreach(input: $input) {
  thread { id steps { step latest { id } } } } }`;
const THREAD = `query ($id: Int!) { outreachThread(id: $id) { status sentAt followUpCount
  steps { step latest { id sentAt } } } }`;
const SAVE = `mutation ($input: SaveOutreachRevisionInput!) { saveOutreachRevision(input: $input) { id } }`;
const FOLLOW_UP = `mutation ($id: Int!) { startFollowUpDraft(threadId: $id) { id step } }`;
const MY_DATA = `query { myData }`;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

interface Attempt {
  id: number;
  threadId: number;
  messageId: number;
  status: string;
  errorCode: string | null;
  tries: number;
  toAddress: string;
}
type Code = { errors?: { extensions?: Record<string, unknown> }[] };
const codeOf = (res: Code) => res.errors?.[0]?.extensions?.['apiCode'];

describe('Gmail sending (design v4, G1-G3)', () => {
  let t: TestApp;
  let client: GmailClient;
  let service: GmailSendService;
  let sendMail: MockInstance<GmailClient['sendMail']>;
  let findSent: MockInstance<GmailClient['findSent']>;
  let accessToken: MockInstance<GmailClient['accessToken']>;
  let jobId: string;
  let contactId: number;
  let accountId: number;

  beforeAll(async () => {
    t = await createTestApp({
      GOOGLE_CLIENT_ID: 'client-id',
      GOOGLE_CLIENT_SECRET: 'client-secret',
      GMAIL_TOKEN_KEY: KEY,
      WEB_URL: 'http://web.test',
    });
    client = t.app.get(GmailClient);
    service = t.app.get(GmailSendService);
  });
  afterAll(async () => {
    await t.app.close();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    t.app.get(QueueRegistry).resume();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    accessToken = vi.spyOn(client, 'accessToken').mockResolvedValue('access');
    sendMail = vi.spyOn(client, 'sendMail').mockResolvedValue('gmail-1');
    findSent = vi.spyOn(client, 'findSent').mockResolvedValue(null);
    const company = await t.prisma.company.create({ data: { name: 'Acme GmbH' } });
    const job = await t.prisma.job.create({
      data: {
        source: 'MANUAL',
        title: 'Frontend Developer',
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
        quote: 'Jana Weber',
        quoteHash: 'h1',
      },
    });
    const key = keyFrom(KEY);
    const account = await t.prisma.gmailAccount.create({
      data: {
        userId: 1,
        email: 'me@gmail.com',
        refreshToken: encryptToken('read-token', key),
        sendToken: encryptToken('send-token', key),
        sendGrantedAt: new Date(),
      },
    });
    accountId = account.id;
  });

  const switchOn = () => t.gql(SETTINGS, { input: { gmailSendRollout: 'ADMINS' } });

  /** A thread with its first message; returns the thread id and the message id. */
  const thread = async () => {
    const res = await t.gql<{
      startOutreach: { thread: { id: number; steps: { latest: { id: number } }[] } };
    }>(START, { input: { contactId, jobId, purpose: 'HIRING_MANAGER_INTRO', channel: 'EMAIL' } });
    expect(res.errors).toBeUndefined();
    const started = res.data!.startOutreach.thread;
    return { threadId: started.id, messageId: started.steps[0]!.latest.id };
  };

  const approve = (messageId: number, account = accountId) =>
    t.gql<{ approveOutreachSend: Attempt }>(APPROVE, { input: { messageId, accountId: account } });

  /**
   * Runs waiting jobs, then waits until no send is mid-way: the app's own runner may have taken
   * the job a moment earlier, and drain() doesn't wait for that one.
   */
  const drain = async () => {
    await t.app.get(JobRunnerService).drain(10_000);
    await vi.waitFor(async () => {
      expect(await t.prisma.outreachSendAttempt.count({ where: { status: 'SENDING' } })).toBe(0);
    });
  };

  /**
   * Holds the queue: a mail sent a moment ago on another thread makes the next job wait 2
   * minutes, so a test can change things before the send job runs. release() lets it run now.
   */
  const hold = async () => {
    const key = { userId: 1, contactId, jobId, purpose: 'RECRUITER_INTRO' as const };
    const other = await t.prisma.outreachThread.upsert({
      where: { userId_contactId_jobId_purpose: key },
      create: { ...key, channel: 'EMAIL', language: 'en' },
      update: {},
    });
    const revision =
      1000 + (await t.prisma.outreachMessage.count({ where: { threadId: other.id } }));
    const message = await t.prisma.outreachMessage.create({
      data: {
        threadId: other.id,
        userId: 1,
        step: 0,
        revision,
        body: 'x',
        sourceLine: '',
        origin: 'USER',
      },
    });
    const holder = await t.prisma.outreachSendAttempt.create({
      data: {
        userId: 1,
        threadId: other.id,
        messageId: message.id,
        accountId,
        toAddress: 'a@b.de',
        textHash: 'h',
        mailId: `<hold.${String(message.id)}@x>`,
        status: 'SENT',
        approvedAt: new Date(),
        sendingAt: new Date(),
      },
    });
    return async () => {
      await t.prisma.outreachSendAttempt.update({
        where: { id: holder.id },
        data: { sendingAt: new Date(Date.now() - 3 * MINUTE) },
      });
      await t.prisma.backgroundJob.updateMany({
        where: { kind: GMAIL_SEND_JOB, status: 'QUEUED' },
        data: { runAt: new Date() },
      });
    };
  };

  const attempt = (id: number) => t.prisma.outreachSendAttempt.findUniqueOrThrow({ where: { id } });

  it('is off by default: nothing can be approved, and Everyone stays locked', async () => {
    const sending = await t.gql<{ gmailSending: { enabled: boolean; leftToday: number } }>(SENDING);
    expect(sending.data?.gmailSending).toMatchObject({ enabled: false, leftToday: 20 });
    const { messageId } = await thread();
    expect(codeOf(await approve(messageId))).toBe('GMAIL_SEND_OFF');
    expect(await t.prisma.outreachSendAttempt.count()).toBe(0);

    process.env['PEOPLE_EVERYONE_UNLOCKED'] = 'false';
    try {
      expect(codeOf(await t.gql(SETTINGS, { input: { gmailSendRollout: 'EVERYONE' } }))).toBe(
        'ROLLOUT_LOCKED',
      );
    } finally {
      process.env['PEOPLE_EVERYONE_UNLOCKED'] = 'true';
    }
    // A regular user is not an admin: Admins only keeps them out.
    await switchOn();
    expect(
      (await t.asUser<{ gmailSending: { enabled: boolean } }>(SENDING)).data?.gmailSending.enabled,
    ).toBe(false);
  });

  it('sends an approved version once, marks it sent, and never sends it twice', async () => {
    await switchOn();
    const { threadId, messageId } = await thread();
    const approved = await approve(messageId);
    expect(approved.errors).toBeUndefined();
    expect(approved.data?.approveOutreachSend).toMatchObject({
      status: 'QUEUED',
      toAddress: 'jana.weber@acme.example',
      tries: 1,
    });
    const job = await t.prisma.backgroundJob.findFirstOrThrow({ where: { kind: GMAIL_SEND_JOB } });
    // Ids only in the payload, never the text or the address.
    expect(job.payload).toEqual({ attemptId: approved.data!.approveOutreachSend.id });

    await drain();
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(accessToken).toHaveBeenCalledWith('send-token');
    const raw = sendMail.mock.calls[0]![1];
    expect(raw).toContain('To: jana.weber@acme.example');
    expect(raw).toContain('From: me@gmail.com');
    const saved = await attempt(approved.data!.approveOutreachSend.id);
    expect(saved).toMatchObject({ status: 'SENT', gmailId: 'gmail-1' });
    expect(raw).toContain(`Message-ID: ${saved.mailId}`);

    const after = await t.gql<{
      outreachThread: { status: string; steps: { latest: { sentAt: string | null } }[] };
    }>(THREAD, { id: threadId });
    expect(after.data?.outreachThread.status).toBe('SENT');
    expect(after.data?.outreachThread.steps[0]?.latest.sentAt).not.toBeNull();

    // Approving again gives the same attempt; running the job again sends nothing more.
    const again = await approve(messageId);
    expect(again.data?.approveOutreachSend).toMatchObject({ id: saved.id, status: 'SENT' });
    await service.run(job);
    expect(sendMail).toHaveBeenCalledTimes(1);

    const list = await t.gql<{ outreachSendAttempts: Attempt[] }>(ATTEMPTS, { id: threadId });
    expect(list.data?.outreachSendAttempts.map((a) => a.status)).toEqual(['SENT']);
    const left = await t.gql<{ gmailSending: { enabled: boolean; leftToday: number } }>(SENDING);
    expect(left.data?.gmailSending).toMatchObject({ enabled: true, leftToday: 19 });
  });

  it('a crash after the Gmail call never sends again: Unknown, then Sent is searched', async () => {
    await switchOn();
    const { messageId } = await thread();
    const id = (await approve(messageId)).data!.approveOutreachSend.id;
    await drain();
    expect(sendMail).toHaveBeenCalledTimes(1);
    // As if the worker called Gmail and died before saving the answer: the job runs again.
    await t.prisma.outreachSendAttempt.update({ where: { id }, data: { status: 'SENDING' } });
    const job = await t.prisma.backgroundJob.findFirstOrThrow({ where: { kind: GMAIL_SEND_JOB } });
    accessToken.mockClear();
    await service.run(job);
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(accessToken).toHaveBeenCalledWith('read-token');
    const saved = await attempt(id);
    expect(saved.status).toBe('UNKNOWN');
    expect(findSent).toHaveBeenCalledWith('access', saved.mailId);

    // You say it went out.
    const done = await t.gql<{ resolveOutreachSend: Attempt }>(RESOLVE, {
      input: { attemptId: id, action: 'WAS_SENT' },
    });
    expect(done.data?.resolveOutreachSend.status).toBe('SENT');
    expect(codeOf(await t.gql(RESOLVE, { input: { attemptId: id, action: 'WAS_SENT' } }))).toBe(
      'SEND_NOT_UNKNOWN',
    );
  });

  it('finds an unknown mail in Sent by its Message-ID', async () => {
    await switchOn();
    const { messageId } = await thread();
    sendMail.mockRejectedValueOnce(new SendError('Gmail answered 503', false));
    findSent.mockResolvedValueOnce('gmail-found');
    const id = (await approve(messageId)).data!.approveOutreachSend.id;
    await drain();
    expect(await attempt(id)).toMatchObject({ status: 'SENT', gmailId: 'gmail-found' });
  });

  it('Send again after Unknown sends with a new Message-ID', async () => {
    await switchOn();
    const { messageId } = await thread();
    sendMail.mockRejectedValueOnce(new Error('socket hang up'));
    const id = (await approve(messageId)).data!.approveOutreachSend.id;
    await drain();
    const unknown = await attempt(id);
    expect(unknown.status).toBe('UNKNOWN');

    // The 2-minute gap counts from the first try.
    await t.prisma.outreachSendAttempt.update({
      where: { id },
      data: { sendingAt: new Date(Date.now() - 3 * MINUTE) },
    });
    const again = await t.gql<{ resolveOutreachSend: Attempt }>(RESOLVE, {
      input: { attemptId: id, action: 'SEND_AGAIN' },
    });
    expect(again.data?.resolveOutreachSend).toMatchObject({ status: 'QUEUED', tries: 2 });
    await drain();
    const sent = await attempt(id);
    expect(sent).toMatchObject({ status: 'SENT', gmailId: 'gmail-1' });
    expect(sent.mailId).not.toBe(unknown.mailId);
    expect(sendMail).toHaveBeenCalledTimes(2);
  });

  it('a mail Gmail refused failed for sure, and can be approved again', async () => {
    await switchOn();
    const { messageId } = await thread();
    sendMail.mockRejectedValueOnce(new SendError('Gmail answered 400', true));
    const id = (await approve(messageId)).data!.approveOutreachSend.id;
    await drain();
    expect(await attempt(id)).toMatchObject({ status: 'FAILED', errorCode: 'GMAIL_REFUSED' });
    expect(findSent).not.toHaveBeenCalled();
    const again = await approve(messageId);
    expect(again.data?.approveOutreachSend).toMatchObject({ id, status: 'QUEUED', tries: 2 });
  });

  it('checks again just before sending: address, age, block list, switch and permission', async () => {
    await switchOn();
    const cases: [string, () => Promise<unknown>][] = [
      [
        'SEND_ADDRESS_CHANGED',
        () =>
          t.prisma.contact.update({
            where: { id: contactId },
            data: { email: 'new@acme.example' },
          }),
      ],
      [
        'SEND_APPROVAL_OLD',
        () =>
          t.prisma.outreachSendAttempt.updateMany({
            data: { approvedAt: new Date(Date.now() - DAY - MINUTE) },
          }),
      ],
      [
        'CONTACT_BLOCKED',
        () =>
          t.prisma.contactSuppression.create({
            data: {
              userId: 1,
              reason: 'USER_BLOCKED',
              keyHash: t.app
                .get(BlockKeys)
                .forLookup({ email: 'jana.weber@acme.example', nameKey: 'jana weber' }, ['*'])[0]!,
            },
          }),
      ],
      ['GMAIL_SEND_OFF', () => t.gql(SETTINGS, { input: { gmailSendRollout: 'OFF' } })],
      ['GMAIL_SEND_NOT_ALLOWED', () => t.gql(STOP, { id: accountId })],
    ];
    for (const [code, change] of cases) {
      await t.prisma.outreachSendAttempt.deleteMany();
      await t.prisma.contactSuppression.deleteMany();
      await t.prisma.contact.update({
        where: { id: contactId },
        data: { email: 'jana.weber@acme.example' },
      });
      await t.prisma.gmailAccount.update({
        where: { id: accountId },
        data: { sendToken: encryptToken('send-token', keyFrom(KEY)), sendGrantedAt: new Date() },
      });
      await switchOn();
      await t.prisma.outreachThread.deleteMany();
      const { messageId } = await thread();
      const release = await hold();
      const id = (await approve(messageId)).data!.approveOutreachSend.id;
      await change();
      await release();
      await drain();
      expect({ code, row: await attempt(id) }).toMatchObject({
        code,
        row: { status: 'FAILED', errorCode: code },
      });
    }
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('a send token Google took back fails the mail and switches sending off', async () => {
    await switchOn();
    const { messageId } = await thread();
    accessToken.mockRejectedValueOnce(new AccessRevokedError('revoked'));
    const id = (await approve(messageId)).data!.approveOutreachSend.id;
    await drain();
    expect(await attempt(id)).toMatchObject({ status: 'FAILED', errorCode: 'GMAIL_SEND_REVOKED' });
    const account = await t.prisma.gmailAccount.findUniqueOrThrow({ where: { id: accountId } });
    expect(account).toMatchObject({ sendToken: null, sendGrantedAt: null });
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('refuses at approval: old version, blocked, no permission, not email', async () => {
    await switchOn();
    const { threadId, messageId } = await thread();
    await t.gql(SAVE, { input: { threadId, step: 0, subject: 'Hi', body: 'New words' } });
    expect(codeOf(await approve(messageId))).toBe('SEND_OLD_VERSION');

    const other = await t.prisma.gmailAccount.create({
      data: { userId: 1, email: 'second@gmail.com', refreshToken: 'x' },
    });
    const newest = (
      await t.prisma.outreachMessage.findFirstOrThrow({
        where: { threadId },
        orderBy: { revision: 'desc' },
      })
    ).id;
    expect(codeOf(await approve(newest, other.id))).toBe('GMAIL_SEND_NOT_ALLOWED');

    const linked = await t.gql<{
      startOutreach: { thread: { steps: { latest: { id: number } }[] } };
    }>(START, {
      input: { contactId, jobId, purpose: 'LINKEDIN_CONNECT', channel: 'LINKEDIN' },
    });
    expect(codeOf(await approve(linked.data!.startOutreach.thread.steps[0]!.latest.id))).toBe(
      'SEND_NOT_EMAIL',
    );

    await t.prisma.contact.update({
      where: { id: contactId },
      data: { email: 'two@acme.example, three@acme.example' },
    });
    expect(codeOf(await approve(newest))).toBe('CONTACT_NO_EMAIL');
    await t.prisma.contact.update({
      where: { id: contactId },
      data: { email: 'jana.weber@acme.example' },
    });

    await t.prisma.contactSuppression.create({
      data: {
        userId: 1,
        reason: 'USER_BLOCKED',
        keyHash: t.app
          .get(BlockKeys)
          .forLookup({ email: 'jana.weber@acme.example', nameKey: 'jana weber' }, ['*'])[0]!,
      },
    });
    expect(codeOf(await approve(newest))).toBe('CONTACT_BLOCKED');
    expect(await t.prisma.outreachSendAttempt.count()).toBe(0);
  });

  it('20 a day, 2 minutes apart, and a follow-up only after 7 days', async () => {
    await switchOn();
    const { threadId, messageId } = await thread();
    // 20 mails already started today (other threads), the last one just now.
    const otherThread = await t.prisma.outreachThread.create({
      data: {
        userId: 1,
        contactId,
        jobId,
        purpose: 'RECRUITER_INTRO',
        channel: 'EMAIL',
        language: 'en',
      },
    });
    for (let i = 0; i < 20; i++) {
      const message = await t.prisma.outreachMessage.create({
        data: {
          threadId: otherThread.id,
          userId: 1,
          step: 0,
          revision: i + 1,
          body: 'x',
          sourceLine: '',
          origin: 'USER',
        },
      });
      await t.prisma.outreachSendAttempt.create({
        data: {
          userId: 1,
          threadId: otherThread.id,
          messageId: message.id,
          accountId,
          toAddress: 'a@b.de',
          textHash: 'h',
          mailId: `<m${i}@x>`,
          status: 'SENT',
          approvedAt: new Date(),
          // Seconds apart, not minutes: the limit counts the UTC day, so just after midnight
          // minutes would put some of them on yesterday.
          sendingAt: new Date(Date.now() - i * 1000),
        },
      });
    }
    expect(codeOf(await approve(messageId))).toBe('SEND_DAILY_LIMIT');

    // Yesterday's mails don't count; the newest was 30 s ago, so the job waits 2 minutes.
    await t.prisma.outreachSendAttempt.updateMany({
      data: { sendingAt: new Date(Date.now() - DAY - MINUTE) },
    });
    const last = await t.prisma.outreachSendAttempt.findFirstOrThrow();
    await t.prisma.outreachSendAttempt.update({
      where: { id: last.id },
      data: { sendingAt: new Date(Date.now() - 30_000) },
    });
    const id = (await approve(messageId)).data!.approveOutreachSend.id;
    const job = await t.prisma.backgroundJob.findFirstOrThrow({ where: { kind: GMAIL_SEND_JOB } });
    expect(job.runAt.getTime()).toBeGreaterThan(Date.now() + 80_000);
    // Run early anyway (a retry): still too soon, so it stays queued and nothing is sent.
    await expect(service.run(job)).rejects.toThrow('SEND_TOO_SOON');
    expect((await attempt(id)).status).toBe('QUEUED');
    expect(sendMail).not.toHaveBeenCalled();

    // After the gap it goes out; a follow-up has to wait 7 days.
    await t.prisma.outreachSendAttempt.update({
      where: { id: last.id },
      data: { sendingAt: new Date(Date.now() - 3 * MINUTE) },
    });
    await t.prisma.backgroundJob.update({ where: { id: job.id }, data: { runAt: new Date() } });
    await drain();
    expect((await attempt(id)).status).toBe('SENT');
    const followUp = await t.gql<{ startFollowUpDraft: { id: number; step: number } }>(FOLLOW_UP, {
      id: threadId,
    });
    expect(followUp.data?.startFollowUpDraft.step).toBe(1);
    expect(codeOf(await approve(followUp.data!.startFollowUpDraft.id))).toBe('SEND_TOO_EARLY');
    await t.prisma.outreachThread.update({
      where: { id: threadId },
      data: { sentAt: new Date(Date.now() - 8 * DAY) },
    });
    await t.prisma.outreachMessage.updateMany({
      where: { threadId, step: 0 },
      data: { sentAt: new Date(Date.now() - 8 * DAY) },
    });
    await t.prisma.outreachSendAttempt.updateMany({
      data: { sendingAt: new Date(Date.now() - 8 * DAY) },
    });
    expect((await approve(followUp.data!.startFollowUpDraft.id)).errors).toBeUndefined();
    await drain();
    const thread2 = await t.gql<{ outreachThread: { status: string; followUpCount: number } }>(
      THREAD,
      { id: threadId },
    );
    expect(thread2.data?.outreachThread).toMatchObject({
      status: 'FOLLOW_UP_SENT',
      followUpCount: 1,
    });
  });

  it('allow sending is its own Google sign-in, only for a connected address', async () => {
    const off = await request(t.server)
      .get('/gmail/send/connect')
      .set('Cookie', t.cookieFor('ADMIN'))
      .expect(302);
    expect(off.headers['location']).toBe('http://web.test/settings?gmailSend=off');

    await switchOn();
    const res = await request(t.server)
      .get('/gmail/send/connect')
      .set('Cookie', t.cookieFor('ADMIN'))
      .expect(302);
    const url = new URL(res.headers['location'] as string);
    expect(url.searchParams.get('scope')).toContain('gmail.compose');
    expect(url.searchParams.get('scope')).not.toContain('gmail.readonly');
    const state = url.searchParams.get('state')!;
    expect(state.startsWith('send.')).toBe(true);

    await t.prisma.gmailAccount.update({
      where: { id: accountId },
      data: { sendToken: null, sendGrantedAt: null },
    });
    vi.spyOn(client, 'exchangeCode').mockResolvedValueOnce(
      grant({
        email: 'me@gmail.com',
        refreshToken: 'new-send',
      }),
    );
    const back = await request(t.server)
      .get('/gmail/callback')
      .set('Cookie', t.cookieFor('ADMIN'))
      .query({ code: 'abc', state: `send.${makeState(1, KEY)}` });
    expect(back.headers['location']).toBe('http://web.test/settings?gmailSend=connected');
    const status = await t.gql<{ gmailStatus: { accounts: { sendGrantedAt: string | null }[] } }>(
      STATUS,
    );
    expect(status.data?.gmailStatus.accounts[0]?.sendGrantedAt).not.toBeNull();
    const row = await t.prisma.gmailAccount.findUniqueOrThrow({ where: { id: accountId } });
    expect(row.sendToken).not.toContain('new-send');

    vi.spyOn(client, 'exchangeCode').mockResolvedValueOnce(
      grant({
        email: 'other@gmail.com',
        refreshToken: 'x',
      }),
    );
    const other = await request(t.server)
      .get('/gmail/callback')
      .set('Cookie', t.cookieFor('ADMIN'))
      .query({ code: 'abc', state: `send.${makeState(1, KEY)}` });
    expect(other.headers['location']).toBe('http://web.test/settings?gmailSend=not-connected');

    // Turning sending off keeps reading.
    expect(
      (await t.gql<{ stopGmailSending: boolean }>(STOP, { id: accountId })).data?.stopGmailSending,
    ).toBe(true);
    const after = await t.prisma.gmailAccount.findUniqueOrThrow({ where: { id: accountId } });
    expect(after).toMatchObject({ sendToken: null, sendGrantedAt: null });
    expect(after.refreshToken).not.toBe('');
    expect(codeOf(await t.asUser(STOP, { id: accountId }))).toBe('GMAIL_ACCOUNT_NOT_FOUND');
  });

  it('send attempts are in your export and go with the thread or the account', async () => {
    await switchOn();
    const { threadId, messageId } = await thread();
    await approve(messageId);
    await drain();
    const data = await t.gql<{ myData: string }>(MY_DATA);
    const exported = JSON.parse(data.data!.myData) as { sendAttempts: { status: string }[] };
    expect(exported.sendAttempts).toMatchObject([{ status: 'SENT' }]);
    expect(data.data!.myData).not.toContain('send-token');

    await t.prisma.outreachThread.delete({ where: { id: threadId } });
    expect(await t.prisma.outreachSendAttempt.count()).toBe(0);
  });

  it('the job is safe to repeat in every state, and stops on every late change', async () => {
    // This test runs the job by hand, step by step: the app's own BullMQ workers stay paused,
    // so they can't send the queued copy in between.
    await t.app.get(QueueRegistry).pause();
    await switchOn();
    const { threadId, messageId } = await thread();
    let release = await hold();
    const id = (await approve(messageId)).data!.approveOutreachSend.id;
    const job = await t.prisma.backgroundJob.findFirstOrThrow({ where: { kind: GMAIL_SEND_JOB } });

    // A Google hiccup while getting the send token: thrown, so the job tries again; still QUEUED.
    await release();
    accessToken.mockRejectedValueOnce(new Error('Google answered 500'));
    await expect(service.run(job)).rejects.toThrow('Google answered 500');
    expect((await attempt(id)).status).toBe('QUEUED');

    // The 20th mail of the day went out from another tab meanwhile: this one is refused.
    const message = await t.prisma.outreachMessage.findUniqueOrThrow({ where: { id: messageId } });
    const others = await t.prisma.outreachSendAttempt.findMany({ where: { id: { not: id } } });
    const other = others[0]!;
    for (let i = 0; i < 19; i++) {
      const extra = await t.prisma.outreachMessage.create({
        data: {
          threadId: other.threadId,
          userId: 1,
          step: 0,
          revision: i + 2,
          body: 'x',
          sourceLine: '',
          origin: 'USER',
        },
      });
      await t.prisma.outreachSendAttempt.create({
        data: {
          userId: 1,
          threadId: other.threadId,
          messageId: extra.id,
          accountId,
          toAddress: 'a@b.de',
          textHash: 'h',
          mailId: `<d${String(i)}@x>`,
          status: 'SENT',
          approvedAt: new Date(),
          // Over 2 minutes ago (so the gap allows a send), but never before today's UTC midnight.
          sendingAt: new Date(
            Math.max(Date.now() - 3 * MINUTE, startOfUtcDay(new Date()).getTime()),
          ),
        },
      });
    }
    await service.run(job);
    expect(await attempt(id)).toMatchObject({ status: 'FAILED', errorCode: 'SEND_DAILY_LIMIT' });
    // A failed attempt's job does nothing more.
    await service.run(job);
    expect(sendMail).not.toHaveBeenCalled();
    // From here on the workers run the jobs again.
    t.app.get(QueueRegistry).resume();

    // Changed text: the approved version was edited in the database.
    await t.prisma.outreachSendAttempt.deleteMany({ where: { id: { not: id } } });
    release = await hold();
    expect((await approve(messageId)).data?.approveOutreachSend.status).toBe('QUEUED');
    await t.prisma.outreachMessage.update({
      where: { id: messageId },
      data: { body: `${message.body}!` },
    });
    await release();
    await drain();
    expect(await attempt(id)).toMatchObject({ status: 'FAILED', errorCode: 'SEND_TEXT_CHANGED' });

    // Sent, but the app stopped before marking the thread: the next run only does the bookkeeping.
    await t.prisma.outreachMessage.update({
      where: { id: messageId },
      data: { body: message.body },
    });
    await t.prisma.outreachSendAttempt.update({
      where: { id },
      data: { status: 'SENT', sentAt: new Date() },
    });
    await service.run(job);
    const after = await t.gql<{ outreachThread: { status: string } }>(THREAD, { id: threadId });
    expect(after.data?.outreachThread.status).toBe('SENT');
    expect(sendMail).not.toHaveBeenCalled();

    // Given up after too many tries: a waiting attempt is marked failed, a sent one stays.
    await service.gaveUp(job);
    expect((await attempt(id)).status).toBe('SENT');
    await t.prisma.outreachSendAttempt.update({ where: { id }, data: { status: 'QUEUED' } });
    await service.gaveUp(job);
    expect(await attempt(id)).toMatchObject({ status: 'FAILED', errorCode: 'SEND_GAVE_UP' });

    // Deleted with the thread: the job finds nothing and ends.
    await t.prisma.outreachThread.delete({ where: { id: threadId } });
    await expect(service.run(job)).resolves.toBeUndefined();
  });

  it('keeps Unknown when Sent cannot be read, and refuses a closed thread', async () => {
    await switchOn();
    const { threadId, messageId } = await thread();
    sendMail.mockRejectedValueOnce(new SendError('Gmail answered 502', false));
    findSent.mockRejectedValueOnce(new Error('Gmail answered 403'));
    const id = (await approve(messageId)).data!.approveOutreachSend.id;
    await drain();
    expect((await attempt(id)).status).toBe('UNKNOWN');

    await t.prisma.outreachSendAttempt.deleteMany();
    await t.prisma.outreachThread.update({
      where: { id: threadId },
      data: { status: 'CANCELLED' },
    });
    expect(codeOf(await approve(messageId))).toBe('SEND_NOT_ALLOWED');

    // A person with no company is checked against your list by email and name anywhere.
    await t.prisma.outreachThread.update({ where: { id: threadId }, data: { status: 'DRAFTED' } });
    await t.prisma.contact.update({ where: { id: contactId }, data: { companyId: null } });
    expect((await approve(messageId)).errors).toBeUndefined();
  });

  it('shows admins counts only, and refuses non-admins', async () => {
    const COUNTS = `query { adminGmailSending { usersAllowed sentToday unknown } }`;
    await switchOn();
    const { messageId } = await thread();
    await approve(messageId);
    await drain();
    // A second send whose result is unknown (made directly: the order of jobs doesn't matter).
    await hold();
    await t.prisma.outreachSendAttempt.updateMany({
      where: { mailId: { startsWith: '<hold.' } },
      data: { status: 'UNKNOWN' },
    });
    // An account with only reading on does not count as allowed.
    await t.prisma.gmailAccount.create({
      data: { userId: 2, email: 'other@gmail.com', refreshToken: 'x' },
    });
    const res = await t.gql<{ adminGmailSending: Record<string, number> }>(COUNTS);
    expect(res.data!.adminGmailSending).toEqual({ usersAllowed: 1, sentToday: 1, unknown: 1 });
    expect(codeOf(await t.asUser(COUNTS))).toBe('ADMIN_ONLY');
  });
});
