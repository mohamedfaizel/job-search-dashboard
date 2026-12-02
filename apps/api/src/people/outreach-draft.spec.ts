import { describe, expect, it } from 'vitest';
import type { DraftTarget, MyFacts } from './outreach-draft';
import {
  dropUnknownClaims,
  factsText,
  improvePrompt,
  readImproved,
  sourceLine,
  templateDraft,
} from './outreach-draft';

const ME: MyFacts = {
  name: 'Ada Lovelace',
  headline: 'Analytics Engineer',
  yearsExperience: null,
  skills: [],
  example: '',
};
const TARGET: DraftTarget = {
  jobTitle: 'Analytics Engineer (m/w/d)',
  company: 'Acme GmbH',
  contactName: 'Anna Schmidt',
  source: 'JOB_AD',
  sourceUrl: 'https://acme.de/jobs/1',
  readAt: new Date('2026-12-01T09:00:00Z'),
  hasEmail: false,
};

describe('templateDraft', () => {
  it('leaves out a sentence when its fact is missing, never inventing one', () => {
    const d = templateDraft(ME, TARGET, 'en');
    expect(d.subject).toBe('Analytics Engineer at Acme GmbH: Ada Lovelace');
    expect(d.body).toContain('I am an Analytics Engineer.');
    expect(d.body).toContain('You are named in the job ad');
    expect(d.body).not.toContain('proud');
    expect(d.body).not.toContain('years');
  });

  it('writes German with "Sie" and no gendered greeting', () => {
    const d = templateDraft({ ...ME, skills: ['SQL', 'dbt'], yearsExperience: 3 }, TARGET, 'de');
    expect(d.body).toContain('Guten Tag Anna Schmidt,');
    expect(d.body).toContain(
      'Ich bin Analytics Engineer mit 3 Jahren Erfahrung und arbeite mit SQL und dbt.',
    );
    expect(d.body).toContain('Sie werden in der Stellenanzeige genannt');
  });
});

describe('sourceLine', () => {
  it('says what was found, where and when, and how to object', () => {
    expect(sourceLine(TARGET, 'en')).toBe(
      'Where I found your details: I found your name in the job ad (https://acme.de/jobs/1, read 2026-12-01). If you would rather not hear from me, just reply and I will not write again.',
    );
    expect(sourceLine({ ...TARGET, hasEmail: true, source: 'TEAM_PAGE' }, 'de')).toContain(
      'Ihren Namen und Ihre E-Mail-Adresse habe ich auf der Team-Seite gefunden',
    );
  });
});

describe('readImproved', () => {
  it('reads the subject and body', () => {
    expect(readImproved('Subject: Hi there\n\nHello Anna,\nThanks')).toEqual({
      subject: 'Hi there',
      body: 'Hello Anna,\nThanks',
    });
    expect(readImproved('Betreff: Hallo\n\nGuten Tag')).toEqual({
      subject: 'Hallo',
      body: 'Guten Tag',
    });
  });

  it('refuses an answer in another shape', () => {
    expect(readImproved('Here is your email: Hello')).toBeNull();
    expect(readImproved('Subject: only a subject')).toBeNull();
  });
});

describe('dropUnknownClaims', () => {
  it('drops each sentence with a flagged fact and says which', () => {
    const body = 'Hello Anna,\nI know SQL. I grew sales by 40%. Thanks!\n\nBest,\nAda';
    const out = dropUnknownClaims(body, [
      { kind: 'NUMBER', text: '40%', where: 'RESUME', context: '' },
    ]);
    expect(out.body).toBe('Hello Anna,\nI know SQL. Thanks!\n\nBest,\nAda');
    expect(out.removed).toEqual(['I grew sales by 40%.']);
  });

  it('keeps the body as it is when nothing is flagged', () => {
    expect(dropUnknownClaims('Hi', [])).toEqual({ body: 'Hi', removed: [] });
  });
});

describe('improvePrompt', () => {
  it('gives the AI only your facts and the current draft', () => {
    const facts = factsText(
      { ...ME, skills: ['SQL'] },
      ['Churn model: kept 5% more users'],
      ['Led 3 people'],
    );
    expect(facts).toEqual([
      'Name: Ada Lovelace',
      'Headline: Analytics Engineer',
      'Skills: SQL',
      'Achievement: Led 3 people',
      'Story: Churn model: kept 5% more users',
    ]);
    const prompt = improvePrompt(templateDraft(ME, TARGET, 'de'), facts, TARGET, 'de');
    expect(prompt).toContain('Use ONLY the facts listed below');
    expect(prompt).toContain('German (formal "Sie")');
    expect(prompt).toContain('- Story: Churn model: kept 5% more users');
    expect(prompt).not.toContain('Where I found your details');
  });
});
