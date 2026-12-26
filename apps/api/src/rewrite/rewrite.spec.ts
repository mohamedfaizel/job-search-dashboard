import { describe, expect, it } from 'vitest';
import type { PromptInput } from '../insights/prompt';
import { DEFAULT_RESUME_SETTINGS } from '../insights/prompt';
import type { RewriteChange } from './rewrite';
import {
  applyChanges,
  blockReason,
  buildRewritePrompt,
  checkChanges,
  editLine,
  headingOf,
  MAX_CHANGES,
  numbered,
  parseChanges,
  previewLines,
  resumeLines,
} from './rewrite';

const RESUME = [
  '# Jane Doe',
  '## Experience',
  '### Lead Developer | Company A | 2019 – 2024',
  '- Maintained the internal admin tool.',
  '- Wrote unit tests for the app.',
  '- Cut page load time by 40% with code splitting.',
  '',
  '## Languages',
  'German A2',
].join('\n');
const LINES = resumeLines(RESUME);

const change = (over: Partial<RewriteChange>): RewriteChange => ({
  line: 5,
  action: 'REWORD',
  old: LINES[4]!,
  text: '- Wrote unit tests with Jest for the checkout flow.',
  before: null,
  why: '',
  keep: true,
  blocked: null,
  ...over,
});

const INPUT: PromptInput = {
  title: 'Frontend Engineer',
  company: 'Example GmbH',
  city: null,
  resumeLanguage: 'en',
  germanLevel: null,
  languages: ['German A2'],
  missingSkills: ['React'],
  missingKeywords: ['code splitting'],
  resumeIn: 'en',
  mustAdd: ['Jest'],
  otherSkills: ['Jest', 'TypeScript'],
  resume: RESUME,
  description: 'We build React apps.',
  facts: [],
  savedAnswers: '',
  achievements: ['Led a team of 4'],
  stories: [],
  settings: DEFAULT_RESUME_SETTINGS,
};

describe('rewrite prompt', () => {
  it('numbers every line and asks for changes only, as JSON', () => {
    const prompt = buildRewritePrompt(INPUT);
    expect(prompt).toContain('Do NOT write a new resume');
    expect(prompt).toContain('3| ### Lead Developer | Company A | 2019 – 2024');
    expect(prompt).toContain('"do":"reword"');
    expect(prompt).toContain('German A2');
    expect(prompt).toContain('- Jest');
    expect(prompt).toContain('Led a team of 4');
    expect(prompt).toContain('We build React apps.');
    expect(prompt).toContain('2 pages');
  });

  it('says one page, and works with no ad, words or skills', () => {
    const prompt = buildRewritePrompt({
      ...INPUT,
      description: null,
      languages: [],
      missingSkills: [],
      missingKeywords: [],
      mustAdd: [],
      otherSkills: [],
      achievements: [],
      settings: { maxPages: 1, keepSections: false },
    });
    expect(prompt).toContain('1 page.');
    expect(prompt).toContain('(no ad text)');
    expect(prompt).not.toContain('My skills (true');
  });

  it('numbers lines from 1', () => {
    expect(numbered(['a', 'b'])).toBe('1| a\n2| b');
  });
});

describe('parseChanges', () => {
  it('reads a reply in a code block, and keeps only valid changes', () => {
    const reply = `Here you go:
\`\`\`json
{"changes":[
  {"line":5,"do":"reword","text":"- Wrote unit tests with Jest.","why":"Jest is on My skills"},
  {"line":6,"do":"move","before":4,"why":"most relevant first"},
  {"line":4,"do":"CUT","why":"not relevant"},
  {"line":5,"do":"cut","why":"second change to the same line"},
  {"line":7,"do":"cut","why":"an empty line"},
  {"line":99,"do":"cut"},
  {"line":2,"do":"reword","text":"## Experience"},
  {"line":3,"do":"move","before":3},
  {"line":9,"do":"shout"}
]}
\`\`\``;
    const changes = parseChanges(reply, LINES)!;
    expect(changes.map((c) => [c.line, c.action])).toEqual([
      [5, 'REWORD'],
      [6, 'MOVE'],
      [4, 'CUT'],
    ]);
    expect(changes[0]).toMatchObject({ old: LINES[4], keep: true, blocked: null });
    expect(changes[1]!.before).toBe(4);
  });

  it('reads plain JSON, or JSON inside other text', () => {
    expect(parseChanges('{"changes":[]}', LINES)).toEqual([]);
    expect(parseChanges('Sure! {"changes":[{"line":4,"do":"cut"}]} Done.', LINES)).toHaveLength(1);
  });

  it('has no changes list in a reply without one', () => {
    expect(parseChanges('I rewrote your resume: …', LINES)).toBeNull();
    expect(parseChanges('{"resume":"x"}', LINES)).toBeNull();
    expect(parseChanges('{"changes":"none"}', LINES)).toBeNull();
  });

  it(`keeps at most ${String(MAX_CHANGES)} changes`, () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ line: i + 1, do: 'cut' }));
    const lines = Array.from({ length: 30 }, (_, i) => `line ${String(i)}`);
    expect(parseChanges(JSON.stringify({ changes: many }), lines)).toHaveLength(MAX_CHANGES);
  });
});

describe('fact check of each change', () => {
  const facts = { sources: [RESUME, 'Jest', 'TypeScript'], jobSkills: ['Kubernetes', 'Jest'] };

  it('lets a true rewording through', () => {
    expect(blockReason(change({}), facts)).toBeNull();
    expect(blockReason(change({ action: 'CUT', text: '' }), facts)).toBeNull();
  });

  it('stops a new number, a new language level or a skill you never named', () => {
    expect(
      blockReason(change({ old: LINES[5]!, text: '- Cut page load time by 60%.' }), facts),
    ).toBe('"60%" is not in this line of your resume');
    expect(blockReason(change({ old: 'German A2', text: 'German B2' }), facts)).toBe(
      'Language level "B2" is not in this line of your resume',
    );
    expect(
      blockReason(change({ text: '- Wrote unit tests and ran them on Kubernetes.' }), facts),
    ).toBe('"Kubernetes" is not in your resume or My skills');
  });

  it('checks a new item in the Skills section as a skill', () => {
    const lines = [...LINES, '## Skills', 'Python, SQL'];
    const skills = change({ line: 11, old: 'Python, SQL', text: 'Python, SQL, Terraform' });
    const [checked] = checkChanges([skills], { sources: [lines.join('\n')], jobSkills: [] }, lines);
    expect(checked!.blocked).toBe('"Terraform" is not in your resume or My skills');
    expect(headingOf(lines, 1)).toBe('');
  });

  it('marks blocked changes as not kept', () => {
    const [ok, blocked] = checkChanges(
      [change({}), change({ line: 6, old: LINES[5]!, text: '- Cut load time by 60%.' })],
      facts,
    );
    expect(ok).toMatchObject({ keep: true, blocked: null });
    expect(blocked).toMatchObject({ keep: false });
    expect(blocked!.blocked).toContain('60%');
  });
});

describe('applyChanges', () => {
  it('rewords, moves and cuts the kept lines only', () => {
    const text = applyChanges(RESUME, [
      change({}),
      change({ line: 6, action: 'MOVE', before: 4, text: '' }),
      change({ line: 4, action: 'CUT', text: '' }),
      change({ line: 9, old: 'German A2', text: 'German B2', keep: false }),
    ]);
    expect(resumeLines(text)).toEqual([
      '# Jane Doe',
      '## Experience',
      '### Lead Developer | Company A | 2019 – 2024',
      '- Cut page load time by 40% with code splitting.',
      '- Wrote unit tests with Jest for the checkout flow.',
      '',
      '## Languages',
      'German A2',
    ]);
  });

  it('never applies a blocked change, and keeps a line whose move target is gone', () => {
    const text = applyChanges(RESUME, [
      change({ blocked: 'no', keep: true }),
      change({ line: 6, action: 'MOVE', before: 4, text: '' }),
      change({ line: 4, action: 'MOVE', before: 2, text: '' }),
    ]);
    expect(text).toContain('- Wrote unit tests for the app.');
    // Line 6 was to go before line 4, which moved away: it stays where it was.
    expect(resumeLines(text).indexOf('- Cut page load time by 40% with code splitting.')).toBe(5);
    expect(resumeLines(text)[1]).toBe('- Maintained the internal admin tool.');
  });

  it('gives back the master resume when nothing is kept', () => {
    expect(applyChanges(RESUME, [change({ keep: false })])).toBe(RESUME);
  });
});

describe('previewLines and editLine', () => {
  const base = ['# Jane', '- one', '- two', '', 'Python'].join('\n');
  const change = (over: Partial<RewriteChange>): RewriteChange => ({
    line: 2,
    action: 'REWORD',
    old: '- one',
    text: '- ONE',
    before: null,
    why: 'ad words',
    keep: true,
    blocked: null,
    ...over,
  });

  it('marks reworded and moved lines, by their master line', () => {
    const lines = previewLines(base, [
      change({}),
      change({ line: 3, action: 'MOVE', old: '- two', text: '', before: 2 }),
    ]);
    expect(lines.map((l) => [l.line, l.text, l.changed])).toEqual([
      [1, '# Jane', false],
      [3, '- two', true],
      [2, '- ONE', true],
      [4, '', false],
      [5, 'Python', false],
    ]);
  });

  it('puts your wording in place of a change, as yours, and takes it away again', () => {
    const lines = resumeLines(base);
    const mine = editLine([change({ keep: false, blocked: 'no' })], lines, 2, ' - my one ');
    expect(mine).toEqual([change({ text: '- my one', mine: true })]);
    expect(previewLines(base, mine!)[1]).toMatchObject({ text: '- my one', mine: true });
    const added = editLine([], lines, 5, 'Python, SQL');
    expect(added?.[0]).toMatchObject({ line: 5, old: 'Python', why: '', mine: true });
    expect(editLine(mine!, lines, 2, '- one')).toEqual([]);
    expect(editLine([], lines, 4, 'x')).toBeNull();
    expect(editLine([], lines, 9, 'x')).toBeNull();
  });
});
