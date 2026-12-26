import { describe, expect, it } from 'vitest';
import type { PromptInput } from '../insights/prompt';
import { DEFAULT_RESUME_SETTINGS } from '../insights/prompt';
import { buildAnswerPrompt, factAnswer } from './answer';

const FACTS = [
  'Notice period / earliest start: 1 month',
  'Salary expectation: 65,000 €',
  'Work permit: EU citizen',
];

describe('factAnswer', () => {
  it('answers fixed questions from your profile, in English and German', () => {
    expect(factAnswer('What is your notice period?', FACTS)).toBe('1 month');
    expect(factAnswer('Ihre Gehaltsvorstellung?', FACTS)).toBe('65,000 €');
    expect(factAnswer('Do you need visa sponsorship?', FACTS)).toBe('EU citizen');
  });

  it('has no answer for a job question, or a fact you left empty', () => {
    expect(factAnswer('Why do you want to work here?', FACTS)).toBeNull();
    expect(factAnswer('Are you willing to relocate?', FACTS)).toBeNull();
  });
});

describe('buildAnswerPrompt', () => {
  const input = {
    title: 'Frontend Engineer',
    company: 'Example GmbH',
    resumeLanguage: 'de',
    resume: 'Jane Doe, React developer',
    description: 'Wir bauen React Apps.',
    facts: FACTS,
    savedAnswers: '- Why us?\n  Your product is great.',
    settings: DEFAULT_RESUME_SETTINGS,
  } as PromptInput;

  it('asks for the answer only, from your facts, in the job language', () => {
    const prompt = buildAnswerPrompt(input, 'Warum wir?');
    expect(prompt).toContain('The question: Warum wir?');
    expect(prompt).toContain('Write in German');
    expect(prompt).toContain('Salary expectation: 65,000 €');
    expect(prompt).toContain('Your product is great.');
    expect(prompt).toContain('Jane Doe, React developer');
  });

  it('works without facts, saved answers or an ad', () => {
    const prompt = buildAnswerPrompt(
      { ...input, resumeLanguage: 'en', facts: [], savedAnswers: '', description: null },
      'Why us?',
    );
    expect(prompt).toContain('Write in English');
    expect(prompt).toContain('(no ad text)');
    expect(prompt).not.toContain('My application facts');
  });
});
