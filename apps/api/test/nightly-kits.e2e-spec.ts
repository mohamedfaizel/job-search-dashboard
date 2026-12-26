import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KitJob } from '../src/nightly-kits/nightly-kits.service';
import { NightlyKitsService } from '../src/nightly-kits/nightly-kits.service';
import { JobRunnerService } from '../src/outbox/job-runner.service';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, saveAiKey, seedTestUsers } from './helpers';

const REPLY = `=== RESUME ===
Data Engineer
Python, SQL, Airflow. German: A2.
=== COVER LETTER ===
Dear team, I would like to join you.
=== FORM ANSWERS ===
Notice period: 1 month
=== CHECK ===
- Changes: none`;

/** 1,000 tokens in and 3,000 out on Sonnet 5.5: $0.002 + $0.03. */
const USAGE = { input_tokens: 1000, output_tokens: 3000 };

const BELL = /* GraphQL */ `
  query {
    notifications {
      items {
        kind
        count
        failed
        reason
        jobs {
          id
        }
      }
    }
  }
`;

interface Bell {
  notifications: {
    items: {
      kind: string;
      count: number;
      failed: number;
      reason: string | null;
      jobs: { id: string }[];
    }[];
  };
}

describe('apply kits', () => {
  let t: TestApp;
  let kits: NightlyKitsService;
  let status = 200;
  /** Status codes the fake AI answers with, one per call, before `status`. */
  const statuses: number[] = [];
  const asked: string[] = [];
  /** Calls that reached Amazon Nova, the backup AI. */
  const novaAsked: string[] = [];
  /** Replies the fake AI gives, in order; REPLY when it runs out. */
  const replies: string[] = [];
  /** Token counts it reports, in order; USAGE when it runs out. */
  const usage: Record<string, number>[] = [];
  const real = globalThis.fetch;

  beforeAll(async () => {
    t = await createTestApp();
    kits = t.app.get(NightlyKitsService);
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    status = 200;
    statuses.length = 0;
    asked.length = 0;
    novaAsked.length = 0;
    replies.length = 0;
    usage.length = 0;
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes('api.nova.amazon.com')) {
        novaAsked.push(typeof init?.body === 'string' ? init.body : '');
        return Promise.resolve(Response.json({ choices: [{ message: { content: REPLY } }] }));
      }
      if (!url.includes('api.anthropic.com')) return real(input, init);
      if (url.includes('/v1/models')) {
        return Promise.resolve(Response.json({ data: [{ id: 'claude-sonnet-5-5' }] }));
      }
      asked.push(typeof init?.body === 'string' ? init.body : '');
      const code = statuses.shift() ?? status;
      return Promise.resolve(
        code === 200
          ? Response.json({
              content: [{ type: 'text', text: replies.shift() ?? REPLY }],
              usage: usage.shift() ?? USAGE,
            })
          : new Response(null, { status: code }),
      );
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** Two queued jobs for user 1, and a resume to tailor. */
  async function setUp(resume = 'Data Engineer. Python, SQL. German: A2.') {
    await t.prisma.profile.create({ data: { userId: 1, resumeText: resume } });
    const company = await t.prisma.company.create({ data: { name: 'Acme' } });
    for (const [i, id] of ['a', 'b'].entries()) {
      await t.prisma.job.create({
        data: {
          id,
          source: 'MANUAL',
          title: `Data Engineer ${id}`,
          companyId: company.id,
          postedAt: new Date(),
          description: 'We need Python, SQL and Airflow.',
          listedFor: { create: { userId: 1 } },
          applyQueue: { create: { userId: 1, position: i + 1 } },
        },
      });
    }
  }

  /** The two jobs as Autopilot hands them over, with the search's target score. */
  const jobs = (target = 70): KitJob[] =>
    ['a', 'b'].map((id) => ({ jobId: id, title: `Data Engineer ${id}`, company: 'Acme', target }));
  const one = (target = 70) => jobs(target).slice(0, 1);

  it('writes the kits of the jobs it is given, with your key', async () => {
    await setUp();
    await saveAiKey(t.gql);

    expect(await kits.writeFor(1, one())).toEqual({ written: 1, failed: 0, belowTarget: 0 });
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('max_tokens');
    const kit = await t.prisma.jobResume.findUniqueOrThrow({
      where: { userId_jobId: { userId: 1, jobId: 'a' } },
    });
    expect(kit.coverLetter).toContain('Dear team');
    expect(kit.formAnswers).toContain('Notice period');

    const bell = await t.gql<Bell>(BELL);
    expect(bell.data!.notifications.items[0]).toMatchObject({
      kind: 'KITS_READY',
      count: 1,
      failed: 0,
      jobs: [{ id: 'a' }],
    });

    // Job a has its kit now: the next run writes b only.
    expect(await kits.writeFor(1, jobs())).toEqual({ written: 1, failed: 0, belowTarget: 0 });
    expect(asked).toHaveLength(2);
    expect(await kits.writeFor(1, jobs())).toBeNull();
    expect(asked).toHaveLength(2);
  });

  it('lets Amazon Nova write the rest of the batch after your AI hits its daily limit', async () => {
    await setUp();
    await saveAiKey(t.gql);
    await t.gql(`mutation { saveApiKey(input: { kind: NOVA, value: "nova-key" }) { kind } }`);
    await t.gql(`mutation { setAiBackup(provider: NOVA) { aiBackup } }`);
    statuses.push(429);

    expect(await kits.writeFor(1, jobs())).toEqual({ written: 2, failed: 0, belowTarget: 0 });
    // Claude was asked once (429); Nova wrote both kits, so job b never hit Claude's limit again.
    expect(asked).toHaveLength(1);
    expect(novaAsked).toHaveLength(2);
    const { data } = await t.gql<{
      notifications: {
        items: {
          backupUsed: number;
          backupReason: string | null;
          mainAi: string | null;
          backupAi: string | null;
        }[];
      };
    }>(`query { notifications { items { backupUsed backupReason mainAi backupAi } } }`);
    expect(data!.notifications.items[0]).toEqual({
      backupUsed: 2,
      backupReason: 'DAILY_LIMIT',
      mainAi: 'ANTHROPIC',
      backupAi: 'NOVA',
    });
  });

  it('adds jobs handed over during a run to that run', async () => {
    await setUp();
    await saveAiKey(t.gql);

    const first = kits.writeFor(1, one());
    // A second search finished meanwhile: its job joins the run going now.
    expect(await kits.writeFor(1, jobs().slice(1))).toBeNull();
    expect(await first).toEqual({ written: 2, failed: 0, belowTarget: 0 });
    expect(asked).toHaveLength(2);
  });

  describe('cost saving', () => {
    const bodyOf = (i: number) =>
      JSON.parse(asked[i] ?? '{}') as {
        messages: { content: { text: string; cache_control?: unknown }[] }[];
      };

    it('caches the part that is the same for every job when two or more kits run together', async () => {
      await setUp();
      await saveAiKey(t.gql);
      usage.push(
        { input_tokens: 1000, output_tokens: 3000, cache_creation_input_tokens: 6000 },
        { input_tokens: 1000, output_tokens: 3000, cache_read_input_tokens: 6000 },
      );

      await kits.writeFor(1, jobs());
      expect(asked).toHaveLength(2);
      const [first, second] = [bodyOf(0), bodyOf(1)];
      const fixed = first.messages[0]!.content[0]!;
      expect(fixed.cache_control).toEqual({ type: 'ephemeral' });
      expect(second.messages[0]!.content[0]!.text).toBe(fixed.text);
      expect(first.messages[0]!.content[1]!.text).toContain('=== THE JOB ===');

      // $0.0796 in all, $0.0084 saved: about 7 cents in euros, 10% saved.
      const { data } = await t.gql<{
        notifications: {
          items: { costCents: number | null; savedPercent: number; currency: string | null }[];
        };
      }>(`query { notifications { items { costCents savedPercent currency } } }`);
      expect(data!.notifications.items[0]).toEqual({
        costCents: 7,
        savedPercent: 10,
        currency: 'EUR',
      });
      const kit = await t.prisma.jobResume.findUniqueOrThrow({
        where: { userId_jobId: { userId: 1, jobId: 'b' } },
      });
      expect(kit.costMicroUsd).toBe(32_600);
    });

    it('shows the cost of its latest run on the saved search', async () => {
      await setUp();
      await saveAiKey(t.gql);
      const search = await t.prisma.savedSearch.create({
        data: {
          userId: 1,
          name: 'Data',
          titles: ['Data Engineer'],
          skills: [],
          countryCodes: [],
          locations: [],
        },
      });
      await kits.writeFor(
        1,
        jobs().map((job) => ({ ...job, searchId: search.id })),
      );
      const { data } = await t.gql<{
        savedSearches: {
          lastKitRun: { kits: number; costCents: number | null; currency: string } | null;
        }[];
      }>(`query { savedSearches { lastKitRun { kits costCents currency } } }`);
      // Two kits of $0.032 each, about 6 cents in euros.
      expect(data!.savedSearches[0]!.lastKitRun).toEqual({
        kits: 2,
        costCents: 6,
        currency: 'EUR',
      });
    });

    it('does not cache a kit that runs alone', async () => {
      await setUp();
      await saveAiKey(t.gql);
      await kits.writeFor(1, one());
      expect(bodyOf(0).messages[0]!.content[0]!.cache_control).toBeUndefined();
    });

    it('keeps your master resume when it already fits, and writes only the other parts', async () => {
      const master = 'Data Engineer. Python, SQL, Airflow. German: A2.';
      await setUp(master);
      await saveAiKey(t.gql);
      replies.push(
        '=== COVER LETTER ===\nDear team.\n=== FORM ANSWERS ===\nQ: A\n=== CHECK ===\nnone',
      );

      const result = await kits.writeFor(1, [{ ...one()[0]!, masterMin: 50, target: 95 }]);
      expect(result).toMatchObject({ written: 1, belowTarget: 0 });
      // No improve round: the master resume is used as it is.
      expect(asked).toHaveLength(1);
      expect(bodyOf(0).messages[0]!.content[0]!.text).not.toContain('=== RESUME ===');
      const kit = await t.prisma.jobResume.findUniqueOrThrow({
        where: { userId_jobId: { userId: 1, jobId: 'a' } },
      });
      expect(kit.usedMaster).toBe(true);
      expect(kit.text).toContain('Python, SQL, Airflow');
      expect(kit.coverLetter).toBe('Dear team.');
      const { data } = await t.gql<{ notifications: { items: { usedMaster: number }[] } }>(
        `query { notifications { items { usedMaster } } }`,
      );
      expect(data!.notifications.items[0]!.usedMaster).toBe(1);
    });

    it('writes the resume when the master resume scores below the search’s level', async () => {
      await setUp('Data Engineer. Java.');
      await saveAiKey(t.gql);
      await kits.writeFor(1, [{ ...one()[0]!, masterMin: 95 }]);
      expect(bodyOf(0).messages[0]!.content[0]!.text).toContain('=== RESUME ===');
      const kit = await t.prisma.jobResume.findUniqueOrThrow({
        where: { userId_jobId: { userId: 1, jobId: 'a' } },
      });
      expect(kit.usedMaster).toBe(false);
    });
  });

  describe('target score', () => {
    const FIRST = REPLY.replace('Python, SQL, Airflow. German: A2.', 'Python, SQL. German: A2.');
    const BETTER = '=== RESUME ===\nData Engineer\nPython, SQL and Airflow pipelines. German: A2.';

    async function goal(master: string) {
      await setUp(master);
      await saveAiKey(t.gql);
    }
    const kitOf = (jobId: string) =>
      t.prisma.jobResume.findUniqueOrThrow({ where: { userId_jobId: { userId: 1, jobId } } });

    it('improves a kit below your target with terms you really have, keeping the cover letter', async () => {
      await goal('Data Engineer. Python, SQL, Airflow. German: A2.');
      replies.push(FIRST, BETTER);

      expect(await kits.writeFor(1, one(85))).toMatchObject({ written: 1, belowTarget: 0 });
      expect(asked).toHaveLength(2);
      expect(asked[1]).toContain('- airflow');
      expect(asked[1]).toContain('Never raise a level');
      const kit = await kitOf('a');
      expect(kit.text).toContain('Airflow');
      expect(kit.coverLetter).toContain('Dear team');
      expect(kit.score).toBeGreaterThanOrEqual(85);
    });

    it('never adds what you do not have: it stops at the best honest score and says so', async () => {
      await goal('Data Engineer. Python, SQL. German: A2.');
      replies.push(FIRST);

      expect(await kits.writeFor(1, one(90))).toMatchObject({ written: 1, belowTarget: 1 });
      expect(asked).toHaveLength(1);
      const { data } = await t.gql<{
        notifications: { items: { kind: string; belowTarget: number; target: number | null }[] };
      }>(`query { notifications { items { kind belowTarget target } } }`);
      expect(data!.notifications.items[0]).toEqual({
        kind: 'KITS_READY',
        belowTarget: 1,
        target: 90,
      });
    });

    it('keeps the earlier resume when a round scores lower', async () => {
      await goal('Data Engineer. Python, SQL, Airflow. German: A2.');
      replies.push(FIRST, '=== RESUME ===\nData Engineer\nAirflow.', '=== RESUME ===\nNothing.');

      await kits.writeFor(1, one(85));
      const kit = await kitOf('a');
      expect(kit.text).toContain('Python, SQL');
      expect(asked).toHaveLength(2);
    });
  });

  describe('rewrite my resume', () => {
    const MASTER = 'Data Engineer\nPython, SQL.\nGerman: A2.';
    const OTHERS =
      '=== COVER LETTER ===\nDear team.\n=== FORM ANSWERS ===\nQ: A\n=== CHECK ===\nnone';
    const CHANGES = JSON.stringify({
      changes: [
        {
          line: 2,
          do: 'reword',
          text: 'Python and SQL data pipelines.',
          why: 'The ad asks for it',
        },
        // A number your resume doesn't have: the fact check blocks it.
        { line: 1, do: 'reword', text: 'Data Engineer with 7 years', why: 'Ad word' },
      ],
    });
    const kitOf = () =>
      t.prisma.jobResume.findUniqueOrThrow({ where: { userId_jobId: { userId: 1, jobId: 'a' } } });
    const firstPrompt = () =>
      (
        JSON.parse(asked[0] ?? '{}') as { messages: { content: { text: string }[] }[] }
      ).messages[0]!.content.map((c) => c.text).join('');

    it('writes the other parts, then rewrites your master resume with the checked changes', async () => {
      await setUp(MASTER);
      await saveAiKey(t.gql);
      replies.push(OTHERS, CHANGES);
      const result = await kits.writeFor(1, [{ ...one(95)[0]!, rewrite: true }]);
      expect(result).toMatchObject({ written: 1 });
      // One call for the letter and answers, one for the line changes: no keyword rounds.
      expect(asked).toHaveLength(2);
      expect(firstPrompt()).not.toContain('=== RESUME ===');
      const kit = await kitOf();
      expect(kit.text).toContain('Python and SQL data pipelines.');
      expect(kit.text).not.toContain('7 years');
      expect(kit.coverLetter).toBe('Dear team.');
      expect(kit.usedMaster).toBe(false);
      const { data } = await t.gql<{
        notifications: { items: { rewritten: number; blocked: number; avgScore: number | null }[] };
      }>(`query { notifications { items { rewritten blocked avgScore } } }`);
      expect(data!.notifications.items[0]).toMatchObject({ rewritten: 1, blocked: 1 });
      expect(data!.notifications.items[0]!.avgScore).toEqual(expect.any(Number));
      const queue = await t.gql<{
        myApplyQueue: { jobId: string; rewriteChanges: number | null }[];
      }>(`query { myApplyQueue { jobId rewriteChanges kitScore } }`);
      expect(queue.errors).toBeUndefined();
      expect(queue.data!.myApplyQueue.find((q) => q.jobId === 'a')?.rewriteChanges).toBe(1);
      expect(queue.data!.myApplyQueue.find((q) => q.jobId === 'b')?.rewriteChanges).toBeNull();
    });

    it('keeps your master resume when the rewrite reply is unreadable', async () => {
      await setUp(MASTER);
      await saveAiKey(t.gql);
      replies.push(OTHERS, 'Sorry, I can not.');
      await kits.writeFor(1, [{ ...one()[0]!, rewrite: true }]);
      const kit = await kitOf();
      expect(kit.text).toContain('Python, SQL.');
      expect(kit.usedMaster).toBe(true);
    });

    it('writes a new resume when the ad is in another language than your resume', async () => {
      await setUp(MASTER);
      await t.prisma.job.update({
        where: { id: 'a' },
        data: {
          description:
            'Wir suchen eine Dateningenieurin mit Python und SQL. Du arbeitest mit unserem Team in Berlin und baust Datenstrecken.',
        },
      });
      await saveAiKey(t.gql);
      await kits.writeFor(1, [{ ...one()[0]!, rewrite: true }]);
      expect(firstPrompt()).toContain('=== RESUME ===');
    });
  });

  it('tells you when there is no key, or the key is refused', async () => {
    await setUp();
    expect(await kits.writeFor(1, jobs())).toBeNull();
    let bell = await t.gql<Bell>(BELL);
    expect(bell.data!.notifications.items[0]).toMatchObject({
      kind: 'KITS_FAILED',
      reason: 'NO_KEY',
    });

    await saveAiKey(t.gql);
    status = 401;
    expect(await kits.writeFor(1, jobs())).toEqual({ written: 0, failed: 0, belowTarget: 0 });
    expect(asked).toHaveLength(1);
    bell = await t.gql<Bell>(BELL);
    expect(bell.data!.notifications.items[0]).toMatchObject({
      kind: 'KITS_FAILED',
      reason: 'KEY_REFUSED',
    });
  });

  it('counts a job whose reply failed and goes on with the next', async () => {
    await setUp();
    await saveAiKey(t.gql);
    status = 500;
    expect(await kits.writeFor(1, jobs())).toEqual({ written: 0, failed: 2, belowTarget: 0 });
    const bell = await t.gql<Bell>(BELL);
    expect(bell.data!.notifications.items[0]).toMatchObject({
      kind: 'KITS_FAILED',
      failed: 2,
      reason: 'NONE_WRITTEN',
    });
  });

  it('stops when there is no resume to tailor', async () => {
    await setUp('');
    await saveAiKey(t.gql);
    expect(await kits.writeFor(1, jobs())).toEqual({ written: 0, failed: 0, belowTarget: 0 });
    expect(asked).toHaveLength(0);
    const bell = await t.gql<Bell>(BELL);
    expect(bell.data!.notifications.items[0]).toMatchObject({ reason: 'NO_RESUME' });
  });

  const KIT_RUN = `query { kitRun { running total done written failed reason } }`;
  type Run = { kitRun: Record<string, unknown> | null };

  it('shows the progress of a run, then its result', async () => {
    await setUp();
    await saveAiKey(t.gql);

    const run = kits.writeFor(1, jobs());
    expect((await t.gql<Run>(KIT_RUN)).data!.kitRun).toMatchObject({ running: true, total: 2 });

    await vi.waitFor(async () => {
      expect((await t.gql<Run>(KIT_RUN)).data!.kitRun).toEqual({
        running: false,
        total: 2,
        done: 2,
        written: 2,
        failed: 0,
        reason: null,
      });
    });
    expect(await run).toEqual({ written: 2, failed: 0, belowTarget: 0 });
  });

  it('saves kits as a background job, and shows its result from the database', async () => {
    await setUp();
    await saveAiKey(t.gql);

    await kits.queue(1, jobs());
    await t.app.get(JobRunnerService).drain();

    const job = await t.prisma.backgroundJob.findFirstOrThrow({ where: { kind: 'apply-kits' } });
    expect(job).toMatchObject({ status: 'DONE', userId: 1, attempts: 1 });
    expect(job.progress).toMatchObject({ running: false, written: 2, done: 2 });
    // Another process (or this one after a restart) has nothing in memory: it reads the job.
    (kits as unknown as { runs: Map<number, unknown> }).runs.clear();
    expect((await t.gql<Run>(KIT_RUN)).data!.kitRun).toEqual({
      running: false,
      total: 2,
      done: 2,
      written: 2,
      failed: 0,
      reason: null,
    });
  });

  it('writes no kit for a job whose ad is gone, and takes it out of the Apply queue', async () => {
    await setUp();
    await saveAiKey(t.gql);
    await t.prisma.job.update({ where: { id: 'b' }, data: { postingStatus: 'expired' } });

    await kits.queue(1, jobs());
    await t.app.get(JobRunnerService).drain();

    const written = await t.prisma.jobResume.findMany({ where: { userId: 1 } });
    expect(written.map((kit) => kit.jobId)).toEqual(['a']);
    expect(await t.prisma.applyQueueItem.findMany({ select: { jobId: true } })).toEqual([
      { jobId: 'a' },
    ]);
    expect(await t.prisma.notification.count({ where: { kind: 'QUEUE_CLOSED' } })).toBe(1);
  });

  it('shows kits that wait for their turn as running, before they start', async () => {
    await t.prisma.backgroundJob.create({
      data: {
        kind: 'apply-kits',
        userId: 1,
        payload: { jobs: jobs() } as never,
        runAt: new Date(Date.now() + 3_600_000),
      },
    });
    expect((await t.gql<Run>(KIT_RUN)).data!.kitRun).toMatchObject({
      running: true,
      total: 2,
      done: 0,
    });
  });

  it('shows kits as running right after a process claimed them, before their first progress', async () => {
    await t.prisma.backgroundJob.create({
      data: {
        kind: 'apply-kits',
        userId: 1,
        payload: { jobs: jobs() } as never,
        status: 'RUNNING',
        attempts: 1,
        lockedBy: 'another-process',
        lockedUntil: new Date(Date.now() + 60_000),
        runAt: new Date(Date.now() + 3_600_000),
      },
    });
    // An earlier finished run in this process must not hide it.
    (kits as unknown as { runs: Map<number, unknown> }).runs.set(1, {
      running: false,
      total: 2,
      done: 2,
    });
    expect((await t.gql<Run>(KIT_RUN)).data!.kitRun).toMatchObject({
      running: true,
      total: 2,
      done: 0,
    });
  });

  it('says in the bell when the process writing the kits stopped on its last try', async () => {
    await t.prisma.backgroundJob.create({
      data: {
        kind: 'apply-kits',
        userId: 1,
        payload: { jobs: jobs() } as never,
        status: 'RUNNING',
        attempts: 2,
        maxAttempts: 2,
        lockedBy: 'a-process-that-died',
        lockedUntil: new Date(Date.now() - 1_000),
      },
    });

    // This sweep, or the app's own (it runs every few seconds), gives it up.
    await t.app.get(JobRunnerService).sweep();

    expect(await t.prisma.backgroundJob.findFirst()).toMatchObject({ status: 'DEAD' });
    const bell = await t.gql<Bell>(BELL);
    expect(bell.data!.notifications.items[0]).toMatchObject({
      kind: 'KITS_FAILED',
      reason: 'NONE_WRITTEN',
    });
  });

  it('says why a run wrote nothing, and never fails silently', async () => {
    await setUp();
    await saveAiKey(t.gql);
    status = 401;
    await kits.writeFor(1, jobs());
    expect((await t.gql<Run>(KIT_RUN)).data!.kitRun).toMatchObject({
      running: false,
      written: 0,
      reason: 'KEY_REFUSED',
    });

    status = 200;
    vi.spyOn(t.prisma.jobResume, 'findMany').mockRejectedValueOnce(new Error('db down'));
    expect(await kits.writeFor(1, jobs())).toBeNull();
    expect((await t.gql<Run>(KIT_RUN)).data!.kitRun).toMatchObject({
      running: false,
      reason: 'NONE_WRITTEN',
    });
    const bell = await t.gql<Bell>(BELL);
    expect(bell.data!.notifications.items[0]).toMatchObject({
      kind: 'KITS_FAILED',
      reason: 'NONE_WRITTEN',
    });
  });

  describe('Write with my key, in the Apply queue', () => {
    const WRITE = `mutation($input: QueueKitsInput!) {
      writeApplyQueueKits(input: $input) { running total }
    }`;
    const RUN = `query { kitRun { running total done written failed reason jobId costCents currency usedMaster } }`;
    const all = { resume: true, cover: true, answers: true };

    it('writes the kits of the queued jobs with no reply, with the cost, and they turn ready', async () => {
      await setUp();
      await saveAiKey(t.gql);
      // A tailored resume alone is not a reply: job b is written again, with a cover letter.
      await t.prisma.jobResume.create({
        data: { userId: 1, jobId: 'b', text: 'Old resume', coverLetter: '', formAnswers: '' },
      });

      const started = await t.gql<{ writeApplyQueueKits: { running: boolean; total: number } }>(
        WRITE,
        { input: all },
      );
      expect(started.data!.writeApplyQueueKits).toEqual({ running: true, total: 2 });

      await vi.waitFor(async () => {
        expect((await t.gql<Run>(RUN)).data!.kitRun).toMatchObject({
          running: false,
          done: 2,
          written: 2,
          failed: 0,
          reason: null,
          jobId: null,
          currency: 'EUR',
          usedMaster: 0,
        });
      });
      const run = (await t.gql<Run>(RUN)).data!.kitRun!;
      expect(run.costCents).toBeGreaterThan(0);
      expect(asked).toHaveLength(2);
      const queue = await t.gql<{ myApplyQueue: { ready: boolean }[] }>(
        `query { myApplyQueue { ready } }`,
      );
      expect(queue.data!.myApplyQueue).toEqual([{ ready: true }, { ready: true }]);

      // Nothing left to write: no run, no AI call.
      await t.gql(WRITE, { input: all });
      expect(asked).toHaveLength(2);
    });

    it('starts nothing when no queued job needs a kit', async () => {
      const { data } = await t.gql<{ writeApplyQueueKits: { running: boolean; total: number } }>(
        WRITE,
        { input: { resume: false, cover: false, answers: false, masterMin: 90 } },
      );
      expect(data!.writeApplyQueueKits.running).toBe(false);
      expect(asked).toHaveLength(0);
    });

    it('says there is no key, and asks the AI nothing', async () => {
      await setUp();
      await t.gql(WRITE, { input: all });
      await vi.waitFor(async () => {
        expect((await t.gql<Run>(RUN)).data!.kitRun).toMatchObject({
          running: false,
          reason: 'NO_KEY',
        });
      });
      expect(asked).toHaveLength(0);
    });
  });

  describe('cover letter on click', () => {
    const WRITE_CL = `mutation($jobId: ID!) { writeCoverLetter(jobId: $jobId) }`;
    const QUEUE = `query { myApplyQueue { jobId ready hasCover } }`;
    type Queue = { myApplyQueue: { jobId: string; ready: boolean; hasCover: boolean }[] };

    it('writes only the letter, keeps the resume, and the queue shows it has one', async () => {
      await setUp();
      await saveAiKey(t.gql);
      await t.prisma.jobResume.create({
        data: {
          userId: 1,
          jobId: 'a',
          text: 'My tailored resume',
          coverLetter: '',
          formAnswers: 'Notice period: 1 month',
        },
      });
      // A kit without a letter: the CL button writes it when you click it.
      expect((await t.gql<Queue>(QUEUE)).data!.myApplyQueue[0]).toEqual({
        jobId: 'a',
        ready: true,
        hasCover: false,
      });
      replies.push(
        '=== COVER LETTER ===\nDear hiring team, I would like to join.\n=== CHECK ===\nok',
      );

      const res = await t.gql<{ writeCoverLetter: boolean }>(WRITE_CL, { jobId: 'a' });
      expect(res.data!.writeCoverLetter).toBe(true);
      expect(asked).toHaveLength(1);
      // The prompt asks for the letter only, not a new resume.
      expect(asked[0]).toContain('COVER LETTER');
      const kit = await t.prisma.jobResume.findUniqueOrThrow({
        where: { userId_jobId: { userId: 1, jobId: 'a' } },
      });
      expect(kit).toMatchObject({
        text: 'My tailored resume',
        coverLetter: 'Dear hiring team, I would like to join.',
      });
      expect((await t.gql<Queue>(QUEUE)).data!.myApplyQueue[0]!.hasCover).toBe(true);
    });

    it('uses your master resume as the CV when the job had no kit yet', async () => {
      await setUp();
      await saveAiKey(t.gql);
      replies.push('=== COVER LETTER ===\nDear team.\n=== CHECK ===\nok');
      await t.gql(WRITE_CL, { jobId: 'b' });
      const kit = await t.prisma.jobResume.findUniqueOrThrow({
        where: { userId_jobId: { userId: 1, jobId: 'b' } },
      });
      expect(kit.text).toContain('Data Engineer. Python, SQL. German: A2.');
      expect(kit.coverLetter).toBe('Dear team.');
    });

    it('says there is no key, and asks the AI nothing', async () => {
      await setUp();
      const res = await t.gql(WRITE_CL, { jobId: 'a' });
      expect(res.errors?.[0]?.extensions?.['apiCode']).toBe('AI_KEY_MISSING');
      expect(asked).toHaveLength(0);
    });
  });

  describe('after a crash', () => {
    type Mark = (userId: number, job: KitJob, written: boolean) => Promise<boolean>;
    const runner = () => t.app.get(JobRunnerService);
    const bgJob = () => t.prisma.backgroundJob.findFirstOrThrow({ where: { kind: 'apply-kits' } });
    /** "Write all": both jobs already have a kit, and are written again. */
    const writeAll = async () => {
      await setUp();
      await saveAiKey(t.gql);
      for (const jobId of ['a', 'b']) {
        await t.prisma.jobResume.create({
          data: { userId: 1, jobId, text: 'Old resume', updatedAt: new Date(Date.now() - 60_000) },
        });
      }
      return jobs().map((job) => ({ ...job, overwrite: true }));
    };
    /**
     * Stops "the process" the n-th time the run records a kit as started (`written` false) or
     * written: the error ends the attempt like a crash would, and the runner tries again.
     */
    function crashAt(n: number, written: boolean) {
      const target = kits as unknown as { mark: Mark };
      const real = target.mark.bind(kits);
      let seen = 0;
      return vi.spyOn(target, 'mark').mockImplementation(async (userId, job, done) => {
        if (done === written) seen += 1;
        if (seen === n && done === written) {
          seen += 1;
          // Crashing after the record was saved: the retry sees it.
          if (!written) await real(userId, job, done);
          throw new Error('the process stopped');
        }
        return real(userId, job, done);
      });
    }
    /** The retry waits a little (backoff): run it now. */
    const retryNow = async () => {
      const row = await bgJob();
      expect(row).toMatchObject({ status: 'QUEUED', attempts: 1 });
      await t.prisma.backgroundJob.update({ where: { id: row.id }, data: { runAt: new Date() } });
      await runner().drain();
      return bgJob();
    };
    const kitText = async (jobId: string) =>
      (
        await t.prisma.jobResume.findUniqueOrThrow({
          where: { userId_jobId: { userId: 1, jobId } },
        })
      ).text;

    it('does not write a kit again that was written before the crash', async () => {
      const wanted = await writeAll();
      crashAt(2, false); // before the second kit starts
      await kits.queue(1, wanted);
      await runner().drain();
      expect(asked).toHaveLength(1);

      expect(await retryNow()).toMatchObject({ status: 'DONE', attempts: 2 });
      // One AI call per kit, over both attempts.
      expect(asked).toHaveLength(2);
      expect(await kitText('a')).toContain('Data Engineer');
      expect(await kitText('b')).toContain('Data Engineer');
    });

    it('does not write it again when the crash came after saving it, before marking it done', async () => {
      const wanted = await writeAll();
      crashAt(1, true); // the first kit is saved, its "done" mark is not
      await kits.queue(1, wanted);
      await runner().drain();
      expect(asked).toHaveLength(1);

      expect(await retryNow()).toMatchObject({ status: 'DONE', attempts: 2 });
      expect(asked).toHaveLength(2);
    });

    it('writes a kit again when the crash came before it was saved', async () => {
      const wanted = await writeAll();
      crashAt(1, false); // marked as started, then the process stopped before the AI answered
      await kits.queue(1, wanted);
      await runner().drain();
      expect(asked).toHaveLength(0);
      expect((await bgJob()).checkpoint).toMatchObject({
        done: [],
        current: { id: expect.any(String) },
      });

      expect(await retryNow()).toMatchObject({ status: 'DONE', attempts: 2 });
      expect(asked).toHaveLength(2);
      expect(await kitText('a')).not.toBe('Old resume');
    });

    it('still writes again what you ask for again', async () => {
      const wanted = await writeAll();
      const crash = crashAt(2, false);
      await kits.queue(1, wanted);
      await runner().drain();
      expect(asked).toHaveLength(1);
      // You press "Write all" again while the retry waits: kit a is written again too.
      await kits.queue(1, wanted.slice(0, 1));
      expect(await retryNow()).toMatchObject({ status: 'DONE', attempts: 2 });
      expect(asked).toHaveLength(3);

      // And once more, after it finished: a new job writes both again.
      crash.mockRestore();
      await kits.queue(1, wanted);
      await runner().drain();
      expect(asked).toHaveLength(5);
    });
  });

  describe('how a background run ends', () => {
    const runner = () => t.app.get(JobRunnerService);
    const bgJob = () => t.prisma.backgroundJob.findFirstOrThrow({ where: { kind: 'apply-kits' } });
    const failedNotes = async () =>
      (await t.gql<Bell>(BELL)).data!.notifications.items.filter((n) => n.kind === 'KITS_FAILED');

    it('ends at once, without retries, when your key is refused', async () => {
      await setUp();
      await saveAiKey(t.gql);
      status = 401;
      await kits.queue(1, jobs());
      await runner().drain();

      expect(await bgJob()).toMatchObject({
        status: 'DEAD',
        attempts: 1,
        lastError: 'No apply kit written: KEY_REFUSED',
      });
      expect(asked).toHaveLength(1);
      expect(await failedNotes()).toHaveLength(1);
    });

    it('keeps why the AI failed, as a safe code, when no kit was written', async () => {
      await setUp();
      await saveAiKey(t.gql);
      status = 503;
      await kits.queue(1, jobs());
      await runner().drain();

      const job = await bgJob();
      expect(job.status).toBe('DEAD');
      expect(job.lastError).toMatch(/^[A-Z]+_BUSY_503: no apply kit written \(NONE_WRITTEN\)$/);
    });

    it('ends DONE with a note when some kits failed', async () => {
      await setUp();
      await saveAiKey(t.gql);
      statuses.push(200, 500);
      await kits.queue(1, jobs());
      await runner().drain();

      expect(await bgJob()).toMatchObject({
        status: 'DONE',
        attempts: 1,
        lastError: '1 of 2 apply kits written',
      });
    });

    it('says once in the bell that kits failed, even when onDead runs twice', async () => {
      const row = await t.prisma.backgroundJob.create({
        data: { kind: 'apply-kits', userId: 1, status: 'DEAD', attempts: 2, maxAttempts: 2 },
      });
      const handlers = (
        runner() as unknown as { handlers: Map<string, { onDead: (j: unknown) => Promise<void> }> }
      ).handlers;
      await handlers.get('apply-kits')!.onDead(row);
      await handlers.get('apply-kits')!.onDead(row);
      expect(await failedNotes()).toHaveLength(1);
    });
  });
});
