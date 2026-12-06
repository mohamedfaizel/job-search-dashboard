import { describe, expect, it } from 'vitest';
import { factCheck } from '../../insights/fact-check';
import type { CheckInput, PromptInput } from './outreach-ai';
import {
  assembleBody,
  checkAnswer,
  factIds,
  jobSnippets,
  NAME,
  readStructured,
  structuredPrompt,
  withName,
  withoutName,
} from './outreach-ai';

const facts = {
  F: ['Name: Mo Abdullah', 'Years of experience: 5', 'Skills: React, TypeScript'],
  U: [],
  J: ['We build the booking app used by 2 million riders.'],
};
const prompt: PromptInput = {
  purpose: 'HIRING_MANAGER_INTRO',
  channel: 'EMAIL',
  language: 'en',
  step: 0,
  tone: 'SHORTER',
  jobTitle: 'Senior Frontend Engineer',
  company: 'Acme',
  roleWords: 'Engineering Manager Web',
  facts,
  earlier: [],
  current: { subject: 'Hi', body: `Hello ${NAME},\nI saw the role.` },
};

function check(sentences: { text: string; uses: string[] }[], over: Partial<CheckInput> = {}) {
  return checkAnswer({
    answer: {
      subject: 'Frontend role at Acme',
      greeting: `Hello ${NAME},`,
      sentences,
      closing: 'Best regards,',
    },
    ids: factIds(facts),
    company: 'Acme',
    jobSkills: ['React', 'TypeScript', 'Kubernetes'],
    relationAllowed: false,
    factCheck: (text, sources) =>
      factCheck({
        resume: text,
        coverLetter: '',
        sources,
        jobSkills: ['React', 'TypeScript', 'Kubernetes'],
      }),
    common: ['Senior Frontend Engineer', 'Acme'],
    ...over,
  });
}

describe('names never reach the AI (D6)', () => {
  it('replaces the full name and the last name alone', () => {
    expect(withoutName('Hello Jana Weber, Frau Weber said hi', 'Jana Weber')).toBe(
      `Hello ${NAME}, Frau ${NAME} said hi`,
    );
    expect(withName(`Hello ${NAME},`, 'Jana Weber')).toBe('Hello Jana Weber,');
  });

  it('keeps the name out of the prompt and fences the data with a code', () => {
    const text = structuredPrompt(prompt, 'abc123');
    expect(text).toContain(`Recipient: ${NAME}`);
    expect(text).toContain('<<<FACTS abc123>>>');
    expect(text).toContain('F2: Years of experience: 5');
    expect(text).toContain('J1: We build the booking app');
    expect(text).toContain('noticeably shorter');
  });

  it('takes job ad sentences without the name, at most 12', () => {
    const ad = Array.from(
      { length: 20 },
      (_, i) => `Sentence number ${i} about the team here.`,
    ).join(' ');
    expect(jobSnippets(ad, 'Jana Weber')).toHaveLength(12);
    expect(jobSnippets('Contact Jana Weber for questions about this role.', 'Jana Weber')[0]).toBe(
      `Contact ${NAME} for questions about this role.`,
    );
  });
});

describe('readStructured', () => {
  it('reads the JSON answer, also inside a code fence', () => {
    const json = JSON.stringify({
      subject: 'S',
      greeting: 'Hi',
      sentences: [{ text: 'A.', uses: [] }],
      closing: 'Bye',
    });
    expect(readStructured(json)?.sentences).toEqual([{ text: 'A.', uses: [] }]);
    expect(readStructured('```json\n' + json + '\n```')?.subject).toBe('S');
  });

  it('refuses anything else', () => {
    expect(readStructured('Subject: hi\n\nbody')).toBeNull();
    expect(
      readStructured('{"subject":"S","greeting":"G","closing":"C","sentences":[]}'),
    ).toBeNull();
    expect(
      readStructured(
        '{"subject":"S","greeting":"G","closing":"C","sentences":[{"text":1,"uses":[]}]}',
      ),
    ).toBeNull();
  });
});

describe('checkAnswer', () => {
  it('keeps sentences backed by the facts they cite', () => {
    const got = check([
      { text: 'I have 5 years of experience with React.', uses: ['F2', 'F3'] },
      { text: 'Acme builds the booking app used by 2 million riders.', uses: ['J1'] },
    ]);
    expect(got.kept).toHaveLength(2);
    expect(got.removed).toEqual([]);
  });

  it('drops a claim about you without an F id, an unknown id, a made-up number and a skill you lack', () => {
    const got = check([
      { text: 'I have 5 years of experience.', uses: [] },
      { text: 'I worked at Google.', uses: ['F9'] },
      { text: 'I have 8 years of experience.', uses: ['F2'] },
      { text: 'I run Kubernetes clusters every day.', uses: ['F3'] },
    ]);
    expect(got.kept).toEqual([]);
    expect(got.removed).toHaveLength(4);
  });

  it('drops a company sentence without a J id', () => {
    const got = check([{ text: 'Acme is the market leader in Europe.', uses: [] }]);
    expect(got.removed).toEqual(['Acme is the market leader in Europe.']);
  });

  it('drops relationship claims unless allowed, and new links always', () => {
    const lines = [
      { text: 'As we discussed, the role fits me.', uses: [] },
      { text: 'Wie besprochen schicke ich meine Unterlagen.', uses: [] },
      { text: 'See https://evil.example for my work.', uses: [] },
    ];
    expect(check(lines).kept).toEqual([]);
    expect(check(lines, { relationAllowed: true }).kept).toEqual([
      'As we discussed, the role fits me.',
      'Wie besprochen schicke ich meine Unterlagen.',
    ]);
  });

  it('cuts whole sentences from the end to fit the length, and shows them as removed', () => {
    const got = check([
      { text: 'One two three four five.', uses: [] },
      { text: 'Six seven eight nine ten.', uses: [] },
    ]);
    const built = assembleBody(got, 12, 'Mo Abdullah');
    expect(built.body).toBe(
      `Hello ${NAME},\n\nOne two three four five.\n\nBest regards,\nMo Abdullah`,
    );
    expect(built.removed).toEqual(['Six seven eight nine ten.']);
    const note = assembleBody(got, 100, '', 40);
    expect(note.body.length).toBeLessThanOrEqual(40);
  });
});
