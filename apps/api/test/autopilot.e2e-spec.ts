import type { MockInstance } from 'vitest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FitService } from '../src/insights/fit.service';
import { NightlyKitsService } from '../src/nightly-kits/nightly-kits.service';
import { JobRunnerService } from '../src/outbox/job-runner.service';
import { AutopilotService } from '../src/saved-searches/autopilot.service';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const SET_AUTOPILOT = /* GraphQL */ `
  mutation ($id: Int!, $input: AutopilotInput!) {
    setSavedSearchAutopilot(id: $id, input: $input) {
      autopilot
      autoQueueFitMin
      autoQueueNeedsVisa
      autoHideFitBelow
      autoQueueMaxPerDay
      autoKits
      kitScoreTarget
      kitUseMaster
      kitMasterMin
      kitWriteResume
      kitWriteCover
      kitWriteAnswers
      kitRewrite
      lastKitRun {
        kits
      }
    }
  }
`;

const NOTIFICATIONS = /* GraphQL */ `
  query {
    notifications {
      items {
        id
        kind
        searchName
        count
        hidden
        kept
        undone
        jobs {
          id
          fit
        }
      }
    }
  }
`;

const UNDO = /* GraphQL */ `
  mutation ($id: Int!) {
    undoAutopilot(notificationId: $id)
  }
`;

interface Bell {
  notifications: {
    items: {
      id: number;
      kind: string;
      searchName: string;
      count: number;
      hidden: number;
      kept: number;
      undone: boolean;
      jobs: { id: string; fit: number }[];
    }[];
  };
}

describe('Autopilot', () => {
  let t: TestApp;
  let autopilot: AutopilotService;
  let writeFor: MockInstance<NightlyKitsService['writeFor']>;

  beforeAll(async () => {
    t = await createTestApp();
    autopilot = t.app.get(AutopilotService);
    // The test sets the Fit scores itself.
    vi.spyOn(t.app.get(FitService), 'ensureFresh').mockResolvedValue();
    // The kits themselves are tested in nightly-kits.e2e-spec.ts.
    writeFor = vi.spyOn(t.app.get(NightlyKitsService), 'writeFor').mockResolvedValue(null);
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    writeFor.mockClear();
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
  });

  async function search(autopilotOn = true) {
    return t.prisma.savedSearch.create({
      data: { userId: 1, name: 'Data', titles: ['data'], autopilot: autopilotOn },
    });
  }

  /** A job on user 1's list, added at `addedAt`, with this Fit %. */
  async function job(
    id: string,
    fit: number | null,
    extra: { title?: string; visa?: 'OFFERS' | 'NO' | 'NOT_STATED'; status?: string } = {},
    addedAt = new Date(),
  ) {
    const company = await t.prisma.company.upsert({
      where: { name: 'Acme' },
      create: { name: 'Acme' },
      update: {},
    });
    await t.prisma.job.create({
      data: {
        id,
        source: 'MANUAL',
        title: extra.title ?? `Job ${id}`,
        companyId: company.id,
        postedAt: new Date(),
        visa: extra.visa ?? 'NOT_STATED',
        postingStatus: extra.status ?? 'active',
        listedFor: { create: { userId: 1, addedAt } },
        ...(fit === null ? {} : { fits: { create: { userId: 1, score: fit } } }),
      },
    });
  }

  it('saves the rules and refuses a hide limit above the queue limit', async () => {
    const s = await search(false);
    const input = {
      autopilot: true,
      autoQueueFitMin: 80,
      autoQueueNeedsVisa: false,
      autoHideFitBelow: 30,
      autoQueueMaxPerDay: 5,
      autoKits: true,
      kitScoreTarget: 85,
      kitUseMaster: false,
      kitMasterMin: 95,
      kitWriteResume: true,
      kitWriteCover: false,
      kitWriteAnswers: true,
      kitRewrite: false,
    };
    const ok = await t.gql(SET_AUTOPILOT, { id: s.id, input });
    expect(ok.data).toEqual({ setSavedSearchAutopilot: { ...input, lastKitRun: null } });

    const none = await t.gql(SET_AUTOPILOT, {
      id: s.id,
      input: { ...input, kitWriteResume: false, kitWriteAnswers: false },
    });
    expect(none.errors?.[0]?.extensions).toMatchObject({ apiCode: 'KIT_PARTS_EMPTY' });
    const lowMaster = await t.gql(SET_AUTOPILOT, {
      id: s.id,
      input: { ...input, kitMasterMin: 70 },
    });
    expect(lowMaster.errors?.[0]?.message).toMatch(/80 to 100/);

    const bad = await t.gql(SET_AUTOPILOT, { id: s.id, input: { ...input, autoHideFitBelow: 80 } });
    expect(bad.errors?.[0]?.extensions).toMatchObject({ apiCode: 'AUTOPILOT_LIMITS' });
    const badTarget = await t.gql(SET_AUTOPILOT, {
      id: s.id,
      input: { ...input, kitScoreTarget: 99 },
    });
    expect(badTarget.errors?.[0]?.message).toMatch(/70 to 95/);
  });

  it('queues good fits, hides poor, closed and duplicate jobs, and undoes it', async () => {
    const s = await search();
    const before = new Date(Date.now() - 60_000);
    await job('old', null, { title: 'Data Engineer (m/w/d)' }, new Date(Date.now() - 86_400_000));
    await job('good', 90);
    await job('ok', 76);
    await job('noVisa', 95, { visa: 'NO' });
    await job('middle', 55);
    await job('poor', 20);
    await job('closed', 88, { status: 'expired' });
    await job('dup', 92, { title: 'data engineer' });
    await job('tracked', 10);
    await t.prisma.application.create({ data: { userId: 1, jobId: 'tracked', status: 'SAVED' } });

    const outcome = await autopilot.afterRun(1, s.id, before);
    expect(outcome).toEqual({ queued: 2, hidden: 3, kept: 3, kits: 0 });
    expect(writeFor).not.toHaveBeenCalled();

    const queue = await t.prisma.applyQueueItem.findMany({ orderBy: { position: 'asc' } });
    expect(queue.map((q) => [q.jobId, q.auto])).toEqual([
      ['good', true],
      ['ok', true],
    ]);
    const hidden = await t.prisma.hiddenJob.findMany({ orderBy: { jobId: 'asc' } });
    expect(hidden.map((h) => h.jobId)).toEqual(['closed', 'dup', 'poor']);

    const bell = await t.gql<Bell>(NOTIFICATIONS);
    const note = bell.data!.notifications.items[0]!;
    expect(note).toMatchObject({
      kind: 'AUTOPILOT',
      searchName: 'Data',
      count: 2,
      hidden: 3,
      kept: 3,
      undone: false,
      jobs: [
        { id: 'good', fit: 90 },
        { id: 'ok', fit: 76 },
      ],
    });

    const undo = await t.gql(UNDO, { id: note.id });
    expect(undo.data).toEqual({ undoAutopilot: true });
    expect(await t.prisma.applyQueueItem.count()).toBe(0);
    expect(await t.prisma.hiddenJob.count()).toBe(0);
    const after = await t.gql<Bell>(NOTIFICATIONS);
    expect(after.data!.notifications.items[0]!.undone).toBe(true);
  });

  it('keeps to the daily limit across runs', async () => {
    const s = await search();
    await t.prisma.savedSearch.update({ where: { id: s.id }, data: { autoQueueMaxPerDay: 2 } });
    const first = new Date(Date.now() - 60_000);
    await job('a', 90);
    await job('b', 85);
    await job('c', 80);
    expect(await autopilot.afterRun(1, s.id, first)).toMatchObject({ queued: 2, kept: 1 });

    const second = new Date();
    await job('d', 99);
    expect(await autopilot.afterRun(1, s.id, second)).toBeNull();
    expect(await t.prisma.applyQueueItem.count()).toBe(2);
  });

  it('does nothing when Autopilot is off, or for another user', async () => {
    const s = await search(false);
    await job('good', 90);
    expect(await autopilot.afterRun(1, s.id, new Date(Date.now() - 60_000))).toBeNull();
    expect(await autopilot.afterRun(2, s.id, new Date(Date.now() - 60_000))).toBeNull();
    expect(await t.prisma.applyQueueItem.count()).toBe(0);

    const other = await t.gql(UNDO, { id: 12345 });
    expect(other.errors?.[0]?.extensions).toMatchObject({ apiCode: 'NOTIFICATION_NOT_FOUND' });
  });

  it('hands the queued jobs to the kit writer when "Write apply kits" is on', async () => {
    const s = await search();
    await t.prisma.savedSearch.update({
      where: { id: s.id },
      data: { autoKits: true, kitScoreTarget: 85, kitMasterMin: 92, kitWriteCover: false },
    });
    const before = new Date(Date.now() - 60_000);
    await job('good', 90);
    await job('poor', 20);

    expect(await autopilot.afterRun(1, s.id, before)).toMatchObject({ queued: 1, kits: 1 });
    // Saved as a background job first, so a restart can't lose it; the runner writes them.
    expect(await t.prisma.backgroundJob.findFirst()).toMatchObject({
      kind: 'apply-kits',
      userId: 1,
      lane: 'apply-kits:1',
    });
    await t.app.get(JobRunnerService).drain();
    expect(writeFor).toHaveBeenCalledWith(
      1,
      [
        {
          jobId: 'good',
          title: 'Job good',
          company: 'Acme',
          target: 85,
          searchId: s.id,
          parts: { resume: true, cover: false, answers: true },
          masterMin: 92,
          rewrite: true,
          requestId: expect.any(String),
        },
      ],
      true,
    );
  });

  it('switches cover letters and form answers for all your searches at once (Settings › Apply kits)', async () => {
    const a = await search();
    const b = await t.prisma.savedSearch.create({
      data: { userId: 1, name: 'Web', titles: ['web'] },
    });
    // A search that writes only cover letters would write nothing: it keeps its resume part.
    await t.prisma.savedSearch.update({
      where: { id: b.id },
      data: { kitWriteResume: false, kitWriteCover: true, kitWriteAnswers: false },
    });
    const SET = `mutation ($cover: Boolean, $answers: Boolean) {
      setKitWrites(cover: $cover, answers: $answers) { id kitWriteResume kitWriteCover kitWriteAnswers kitRewrite }
    }`;
    const res = await t.gql<{
      setKitWrites: {
        id: number;
        kitWriteResume: boolean;
        kitWriteCover: boolean;
        kitWriteAnswers: boolean;
        kitRewrite: boolean;
      }[];
    }>(SET, { cover: false, answers: false });
    expect(res.errors).toBeUndefined();
    const byId = new Map(res.data!.setKitWrites.map((s) => [s.id, s]));
    expect(byId.get(a.id)).toMatchObject({
      kitWriteCover: false,
      kitWriteAnswers: false,
      kitRewrite: true,
    });
    expect(byId.get(b.id)).toMatchObject({ kitWriteResume: true, kitWriteCover: false });
    const on = await t.gql<{
      setKitWrites: { kitWriteCover: boolean; kitWriteAnswers: boolean }[];
    }>(SET, { cover: true });
    expect(on.data!.setKitWrites.every((s) => s.kitWriteCover && !s.kitWriteAnswers)).toBe(true);
  });
});
