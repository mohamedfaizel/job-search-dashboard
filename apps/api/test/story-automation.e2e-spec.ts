import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, saveAiKey, seedTestUsers } from './helpers';

const USER = 2;
const DRAFT_FIELDS = 'line title situation task action result reflection tags missing ai';
const DRAFTS = `query ($dismissed: [String!]) { storyDrafts(dismissed: $dismissed) { ${DRAFT_FIELDS} } }`;
const DRAFT = `mutation ($line: String!) { draftStory(line: $line) { ${DRAFT_FIELDS} } }`;
const INSIGHTS = `query ($jobId: ID!) { jobInsights(jobId: $jobId) { prompt storiesInLetter stories { id title matches } } }`;
const SET = `mutation ($jobId: ID!, $on: Boolean!) { setJobStories(jobId: $jobId, on: $on) { prompt storiesInLetter } }`;
const QUEUE_PROMPT = `query { applyQueuePrompt { prompt } }`;

interface Draft {
  line: string;
  title: string;
  situation: string;
  task: string;
  action: string;
  result: string;
  reflection: string;
  tags: string[];
  missing: string[];
  ai: boolean;
}

const LOAD = 'Cut the nightly data load from 4 h to 40 min with Airflow';

describe('story bank automation: drafts and stories on each job', () => {
  let t: TestApp;
  /** What the fake Claude answers; an Error makes it fail. */
  let aiReply: string | Error;
  const real = globalThis.fetch;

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
    aiReply = '';
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    await t.prisma.profile.create({
      data: {
        userId: USER,
        achievements: `${LOAD}\nLed a team of 4 developers`,
        resumeText:
          'Data Engineer at Acme\n2019 - 2023\n- Moved 12 reports to Power BI for the sales team\n- user@example.com',
        skills: ['Airflow', 'Power BI', 'SQL'],
      },
    });
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (!url.includes('api.anthropic.com')) return real(input, init);
      if (url.includes('/v1/models')) {
        return Promise.resolve(Response.json({ data: [{ id: 'claude-sonnet-5-5' }] }));
      }
      if (aiReply instanceof Error) return Promise.resolve(new Response(null, { status: 400 }));
      return Promise.resolve(
        Response.json({
          content: [{ type: 'text', text: aiReply }],
          usage: { input_tokens: 10, output_tokens: 10 },
        }),
      );
    });
  });

  async function addJob(description: string): Promise<string> {
    const job = await t.prisma.job.create({
      data: {
        title: 'Data Engineer',
        description,
        skills: ['airflow', 'sql'],
        source: 'MANUAL',
        language: 'en',
        postedAt: new Date(),
        company: { connectOrCreate: { where: { name: 'Acme' }, create: { name: 'Acme' } } },
        listedFor: { create: { userId: USER } },
      },
    });
    return job.id;
  }

  it('suggests stories from your achievements and resume lines, without the told and dismissed', async () => {
    const first = await t.asUser<{ storyDrafts: Draft[] }>(DRAFTS);
    expect(first.errors).toBeUndefined();
    expect(first.data!.storyDrafts.map((d) => d.line)).toEqual([
      LOAD,
      'Led a team of 4 developers',
      'Moved 12 reports to Power BI for the sales team',
    ]);
    expect(first.data!.storyDrafts[0]).toMatchObject({
      result: LOAD,
      tags: ['Airflow'],
      missing: ['situation', 'task', 'action'],
      ai: false,
    });

    // A story that tells the first line, and a dismissed one, leave the list.
    await t.prisma.story.create({ data: { userId: USER, title: 'Load', result: LOAD } });
    const next = await t.asUser<{ storyDrafts: Draft[] }>(DRAFTS, {
      dismissed: ['led a team of 4 developers'],
    });
    expect(next.data!.storyDrafts.map((d) => d.line)).toEqual([
      'Moved 12 reports to Power BI for the sales team',
    ]);
    // Another user has no profile, so no ideas.
    expect((await t.gql<{ storyDrafts: Draft[] }>(DRAFTS)).data!.storyDrafts).toEqual([]);
  });

  it('drafts a story for free without an AI key', async () => {
    const res = await t.asUser<{ draftStory: Draft }>(DRAFT, { line: `  ${LOAD}  ` });
    expect(res.data!.draftStory).toMatchObject({ line: LOAD, result: LOAD, ai: false });
    const empty = await t.asUser(DRAFT, { line: ' ' });
    expect(empty.errors?.[0]?.extensions).toMatchObject({ apiCode: 'STORY_INVALID' });
  });

  it('drafts with your AI, empties parts with made-up numbers, and falls back when it fails', async () => {
    await saveAiKey(t.asUser);
    aiReply = JSON.stringify({
      title: 'Faster nightly load',
      situation: 'The nightly load at Acme took 4 h.',
      task: 'Make it fit the night.',
      action: 'I moved it to Airflow and saved 25% of the cost.',
      result: 'It ran in 40 min.',
      reflection: '',
    });
    const res = await t.asUser<{ draftStory: Draft }>(DRAFT, { line: LOAD });
    expect(res.errors).toBeUndefined();
    expect(res.data!.draftStory).toMatchObject({
      title: 'Faster nightly load',
      situation: 'The nightly load at Acme took 4 h.',
      // "25%" is in none of your text: that part is emptied and asked for.
      action: '',
      result: 'It ran in 40 min.',
      missing: ['action'],
      ai: true,
    });

    aiReply = 'Sorry, no JSON';
    expect(
      (await t.asUser<{ draftStory: Draft }>(DRAFT, { line: LOAD })).data!.draftStory,
    ).toMatchObject({ ai: false, result: LOAD });
    aiReply = new Error('down');
    expect(
      (await t.asUser<{ draftStory: Draft }>(DRAFT, { line: LOAD })).data!.draftStory,
    ).toMatchObject({ ai: false, result: LOAD });
  });

  it('shows your best stories on a job and puts them in its cover letter until you turn it off', async () => {
    const jobId = await addJob('You build pipelines with Airflow and SQL.');
    await t.prisma.story.createMany({
      data: [
        {
          userId: USER,
          title: 'Faster nightly load',
          result: 'It ran in 40 min.',
          tags: ['Airflow'],
        },
        { userId: USER, title: 'Team lunch', result: 'Everyone came.', tags: [] },
      ],
    });
    const res = await t.asUser<{
      jobInsights: {
        prompt: string;
        storiesInLetter: boolean;
        stories: { title: string; matches: string[] }[];
      };
    }>(INSIGHTS, { jobId });
    expect(res.errors).toBeUndefined();
    const insights = res.data!.jobInsights;
    expect(insights.storiesInLetter).toBe(true);
    // Only stories that show one of the job's terms.
    expect(insights.stories).toEqual([
      expect.objectContaining({ title: 'Faster nightly load', matches: ['airflow'] }),
    ]);
    expect(insights.prompt).toContain('My true stories that fit this job');
    expect(insights.prompt).toContain('- Faster nightly load [Airflow]');

    await t.prisma.applyQueueItem.create({ data: { userId: USER, jobId, position: 1 } });
    const queue = await t.asUser<{ applyQueuePrompt: { prompt: string } }>(QUEUE_PROMPT);
    expect(queue.data!.applyQueuePrompt.prompt).toContain('- Faster nightly load [Airflow]');

    const off = await t.asUser<{ setJobStories: { prompt: string; storiesInLetter: boolean } }>(
      SET,
      { jobId, on: false },
    );
    expect(off.data!.setJobStories.storiesInLetter).toBe(false);
    expect(off.data!.setJobStories.prompt).not.toContain('My true stories');

    // Not your job: not found.
    const theirs = await t.gql(SET, { jobId, on: true });
    expect(theirs.errors?.[0]?.extensions).toMatchObject({ apiCode: 'JOB_NOT_FOUND' });
  });
});
