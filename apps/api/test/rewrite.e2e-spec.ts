import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, saveAiKey, seedTestUsers } from './helpers';

const RESUME = [
  '# Jane Doe',
  '## Experience',
  '### Lead Developer | Company A | 2019 – 2024',
  '- Maintained the internal admin tool.',
  '- Wrote unit tests for the app.',
  '- Cut page load time by 40% with code splitting.',
  '## Skills',
  'Python, SQL',
].join('\n');

const CHANGES = JSON.stringify({
  changes: [
    { line: 5, do: 'reword', text: '- Wrote unit tests with SQL checks.', why: 'ad words' },
    { line: 6, do: 'move', before: 4, why: 'most relevant first' },
    { line: 8, do: 'reword', text: 'Python, SQL, Kubernetes', why: 'the ad asks for it' },
  ],
});

const FIELDS = `changes { line action old text before why keep blocked } scoreBefore scoreAfter unchanged text`;

interface Change {
  line: number;
  action: string;
  keep: boolean;
  blocked: string | null;
}
interface Rewrite {
  changes: Change[];
  scoreBefore: number;
  scoreAfter: number;
  unchanged: number;
  text: string;
}

describe('Rewrite my resume', () => {
  let t: TestApp;
  const asked: string[] = [];
  const replies: string[] = [];
  const real = globalThis.fetch;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    asked.length = 0;
    replies.length = 0;
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (!url.includes('api.anthropic.com')) return real(input, init);
      if (url.includes('/v1/models')) {
        return Promise.resolve(Response.json({ data: [{ id: 'claude-sonnet-5-5' }] }));
      }
      asked.push(typeof init?.body === 'string' ? init.body : '');
      return Promise.resolve(
        Response.json({
          content: [{ type: 'text', text: replies.shift() ?? CHANGES }],
          usage: { input_tokens: 10, output_tokens: 10 },
        }),
      );
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function setUp(resume = RESUME) {
    await t.prisma.profile.create({
      data: { userId: 1, resumeText: resume, noticePeriod: '1 month' },
    });
    const company = await t.prisma.company.create({ data: { name: 'Acme' } });
    await t.prisma.job.create({
      data: {
        id: 'a',
        source: 'MANUAL',
        title: 'Data Engineer',
        companyId: company.id,
        postedAt: new Date(),
        description: 'We need Python, SQL and Kubernetes.',
        listedFor: { create: { userId: 1 } },
      },
    });
  }

  const rewrite = () =>
    t.gql<{ rewriteResume: Rewrite }>(`mutation { rewriteResume(jobId: "a") { ${FIELDS} } }`);

  it('changes only some lines, stops an invented skill, and saves the result for the job', async () => {
    await setUp();
    await saveAiKey(t.gql);
    const res = await rewrite();
    expect(res.errors).toBeUndefined();
    const result = res.data!.rewriteResume;
    expect(asked[0]).toContain('Do NOT write a new resume');
    expect(asked[0]).toContain('5| - Wrote unit tests for the app.');
    expect(result.changes.map((c) => [c.line, c.action, c.keep])).toEqual([
      [5, 'REWORD', true],
      [6, 'MOVE', true],
      [8, 'REWORD', false],
    ]);
    expect(result.changes[2]!.blocked).toContain('Kubernetes');
    expect(result.unchanged).toBe(5);
    expect(result.text).toContain('- Wrote unit tests with SQL checks.');
    expect(result.text).not.toContain('Kubernetes');
    expect(result.text.indexOf('Cut page load')).toBeLessThan(result.text.indexOf('Maintained'));

    const kit = await t.prisma.jobResume.findUniqueOrThrow({
      where: { userId_jobId: { userId: 1, jobId: 'a' } },
    });
    expect(kit.text).toBe(result.text);

    // Undo one change: the resume goes back for that line only.
    const undo = await t.gql<{ chooseRewrite: Rewrite }>(
      `mutation { chooseRewrite(jobId: "a", line: 5, keep: false) { ${FIELDS} } }`,
    );
    expect(undo.data!.chooseRewrite.text).toContain('- Wrote unit tests for the app.');
    expect(undo.data!.chooseRewrite.changes[0]!.keep).toBe(false);

    // Keep all: a blocked change stays out.
    const all = await t.gql<{ chooseRewrite: Rewrite }>(
      `mutation { chooseRewrite(jobId: "a", keep: true) { ${FIELDS} } }`,
    );
    expect(all.data!.chooseRewrite.changes.map((c) => c.keep)).toEqual([true, true, false]);

    const read = await t.gql<{ jobRewrite: Rewrite | null }>(
      `query { jobRewrite(jobId: "a") { ${FIELDS} } }`,
    );
    expect(read.data!.jobRewrite!.text).toBe(all.data!.chooseRewrite.text);
    expect(read.data!.jobRewrite!.scoreAfter).toBeGreaterThanOrEqual(0);
  });

  it('keeps your own wording for a line, shows it in the preview, and checks the line', async () => {
    await setUp();
    await saveAiKey(t.gql);
    await rewrite();
    const EDIT = `mutation($line: Int!, $text: String!) { editRewriteLine(jobId: "a", line: $line, text: $text) { changes { line keep mine why } preview { line text changed mine } text } }`;
    type Edit = {
      editRewriteLine: {
        changes: { line: number; keep: boolean; mine: boolean; why: string }[];
        preview: { line: number; text: string; changed: boolean; mine: boolean }[];
        text: string;
      };
    };
    // A blocked AI line, written by you: kept, as your own words.
    const mine = await t.gql<Edit>(EDIT, { line: 8, text: 'Python, SQL, dbt' });
    expect(mine.errors).toBeUndefined();
    const edited = mine.data!.editRewriteLine;
    expect(edited.changes.find((c) => c.line === 8)).toMatchObject({ keep: true, mine: true });
    expect(edited.text).toContain('Python, SQL, dbt');
    expect(edited.preview.find((l) => l.line === 8)).toMatchObject({ changed: true, mine: true });
    expect(edited.preview.find((l) => l.line === 6)).toMatchObject({ changed: true, mine: false });
    expect(edited.preview.find((l) => l.line === 1)).toMatchObject({ changed: false });
    // A line no change touched yet.
    const fresh = await t.gql<Edit>(EDIT, { line: 4, text: '- Ran the internal admin tool.' });
    expect(fresh.data!.editRewriteLine.text).toContain('- Ran the internal admin tool.');
    // Writing the master line again takes your change away.
    const back = await t.gql<Edit>(EDIT, {
      line: 4,
      text: '- Maintained the internal admin tool.',
    });
    expect(back.data!.editRewriteLine.changes.some((c) => c.line === 4)).toBe(false);

    const empty = await t.gql(EDIT, { line: 4, text: ' ' });
    expect(empty.errors?.[0]?.extensions?.['apiCode']).toBe('LINE_LENGTH');
    const blankLine = await t.gql(EDIT, { line: 99, text: 'x' });
    expect(blankLine.errors?.[0]?.extensions?.['apiCode']).toBe('LINE_MISSING');
  });

  it('needs a rewrite before a line can be edited', async () => {
    await setUp();
    const res = await t.gql(
      `mutation { editRewriteLine(jobId: "a", line: 1, text: "x") { text } }`,
    );
    expect(res.errors?.[0]?.extensions?.['apiCode']).toBe('REWRITE_MISSING');
  });

  it('saves an edited cover letter without touching the resume or its rewrite', async () => {
    await setUp();
    await saveAiKey(t.gql);
    const before = (await rewrite()).data!.rewriteResume.text;
    const SAVE = `mutation($c: String!) { saveCoverLetter(jobId: "a", coverLetter: $c) { jobResume { coverLetter text } } }`;
    type Saved = { saveCoverLetter: { jobResume: { coverLetter: string; text: string } } };
    const saved = await t.gql<Saved>(SAVE, { c: '  Dear team,\n\nI would like to join.  ' });
    expect(saved.errors).toBeUndefined();
    expect(saved.data!.saveCoverLetter.jobResume).toEqual({
      coverLetter: 'Dear team,\n\nI would like to join.',
      text: before,
    });
    const read = await t.gql<{ jobRewrite: Rewrite | null }>(
      `query { jobRewrite(jobId: "a") { text } }`,
    );
    expect(read.data!.jobRewrite).not.toBeNull();
    const empty = await t.gql(SAVE, { c: ' ' });
    expect(empty.errors?.[0]?.extensions?.['apiCode']).toBe('REPLY_PART_TOO_LONG');
  });

  it('needs a saved kit before a cover letter can be edited', async () => {
    await setUp();
    const res = await t.gql(
      `mutation { saveCoverLetter(jobId: "a", coverLetter: "Hi") { jobId } }`,
    );
    expect(res.errors?.[0]?.extensions?.['apiCode']).toBe('JOB_RESUME_MISSING');
  });

  it('forgets the changes once the job resume is saved another way', async () => {
    await setUp();
    await saveAiKey(t.gql);
    await rewrite();
    await t.gql(`mutation { saveJobResumeText(jobId: "a", text: "A pasted resume") { jobId } }`);
    const read = await t.gql<{ jobRewrite: Rewrite | null }>(
      `query { jobRewrite(jobId: "a") { scoreAfter } }`,
    );
    expect(read.data!.jobRewrite).toBeNull();
    const choose = await t.gql(`mutation { chooseRewrite(jobId: "a", keep: true) { unchanged } }`);
    expect(choose.errors?.[0]?.extensions?.['apiCode']).toBe('REWRITE_MISSING');
  });

  it('gives the prompt and reads a pasted chat reply without a key', async () => {
    await setUp();
    const prompt = await t.gql<{ rewritePrompt: string }>(`query { rewritePrompt(jobId: "a") }`);
    expect(prompt.data!.rewritePrompt).toContain('8| Python, SQL');
    const saved = await t.gql<{ saveRewriteReply: Rewrite }>(
      `mutation($text: String!) { saveRewriteReply(jobId: "a", text: $text) { ${FIELDS} } }`,
      { text: `Here are the changes:\n\`\`\`json\n${CHANGES}\n\`\`\`` },
    );
    expect(saved.data!.saveRewriteReply.changes).toHaveLength(3);
    expect(asked).toHaveLength(0);

    const bad = await t.gql(
      `mutation { saveRewriteReply(jobId: "a", text: "I rewrote it for you.") { unchanged } }`,
    );
    expect(bad.errors?.[0]?.extensions?.['apiCode']).toBe('REWRITE_REPLY_UNREADABLE');
    const long = await t.gql(
      `mutation($text: String!) { saveRewriteReply(jobId: "a", text: $text) { unchanged } }`,
      { text: 'x'.repeat(70_000) },
    );
    expect(long.errors?.[0]?.extensions?.['apiCode']).toBe('REWRITE_REPLY_UNREADABLE');
  });

  it('needs a key and a master resume, and says when the AI failed', async () => {
    await setUp('');
    let res = await rewrite();
    expect(res.errors?.[0]?.extensions?.['apiCode']).toBe('AI_KEY_MISSING');
    await saveAiKey(t.gql);
    res = await rewrite();
    expect(res.errors?.[0]?.extensions?.['apiCode']).toBe('MASTER_RESUME_FIRST');
  });

  it('keeps another user out of your job', async () => {
    await setUp();
    const res = await t.asUser(`query { rewritePrompt(jobId: "a") }`);
    expect(res.errors).toBeDefined();
  });

  describe('Answer a question', () => {
    const ASK = `mutation($q: String!) { answerFormQuestion(jobId: "a", question: $q) { question answer source } }`;
    type Answer = { answerFormQuestion: { answer: string; source: string } };

    it('answers from your profile for free, then asks the AI and saves its answer', async () => {
      await setUp();
      const notice = await t.gql<Answer>(ASK, { q: 'What is your notice period?' });
      expect(notice.data!.answerFormQuestion).toEqual({
        question: 'What is your notice period?',
        answer: '1 month',
        source: 'PROFILE',
      });
      // A job question with no key: the AI is needed.
      const noKey = await t.gql(ASK, { q: 'Why Acme?' });
      expect(noKey.errors?.[0]?.extensions?.['apiCode']).toBe('AI_KEY_MISSING');

      await saveAiKey(t.gql);
      replies.push('"I like how Acme builds data tools."');
      const why = await t.gql<Answer>(ASK, { q: 'Why Acme?' });
      expect(why.data!.answerFormQuestion).toMatchObject({
        answer: 'I like how Acme builds data tools.',
        source: 'AI',
      });
      expect(asked[0]).toContain('The question: Why Acme?');
      // Asked again: the saved answer, no AI call.
      const again = await t.gql<Answer>(ASK, { q: 'why acme' });
      expect(again.data!.answerFormQuestion.source).toBe('SAVED');
      expect(asked).toHaveLength(1);
    });

    it('refuses an empty or too long question, and an empty AI answer', async () => {
      await setUp();
      await saveAiKey(t.gql);
      const empty = await t.gql(ASK, { q: '  ' });
      expect(empty.errors?.[0]?.extensions?.['apiCode']).toBe('QUESTION_LENGTH');
      replies.push('""');
      const blank = await t.gql(ASK, { q: 'Why us?' });
      expect(blank.errors?.[0]?.extensions?.['apiCode']).toBe('ANSWER_EMPTY');
    });
  });
});
