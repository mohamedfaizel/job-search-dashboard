import { describe, expect, it } from 'vitest';
import { buildResumePrompt, type PromptInput } from '../insights/prompt';
import {
  draftTitle,
  freeDraft,
  lineKey,
  MAX_DRAFTS,
  readAiDraft,
  resumeFactLines,
  storyDraftPrompt,
  storyDrafts,
  toldBy,
} from './story-drafts';
import type { StoryForPrompt } from './story-prompt';
import { jobStories, letterStoriesPart, rankStories } from './story-prompt';

const story = (title: string, more: Partial<StoryForPrompt> = {}): StoryForPrompt => ({
  title,
  situation: '',
  task: '',
  action: '',
  result: '',
  reflection: '',
  tags: [],
  ...more,
});

describe('resumeFactLines', () => {
  it('keeps lines with a number and a few words, not dates, contacts or long lines', () => {
    const text = [
      '- Cut costs by 20% in one year',
      'Jan 2020 - 2023 Acme',
      'Phone +49 123 456',
      'Built 3 apps',
      `Did ${'a lot '.repeat(50)} 5 times`,
      'No number in this line at all',
    ].join('\n');
    expect(resumeFactLines(text)).toEqual(['Cut costs by 20% in one year']);
  });
});

describe('toldBy and lineKey', () => {
  it('finds a line in a story part, ignoring case and marks', () => {
    expect(lineKey(' Cut costs, by 20%! ')).toBe('cut costs by 20');
    expect(toldBy('Cut costs by 20%', [story('x', { result: 'We CUT costs by 20 %.' })])).toBe(
      true,
    );
    expect(toldBy('Cut costs by 20%', [story('Other')])).toBe(false);
    // A line with no letters or digits counts as told, so it is never suggested.
    expect(toldBy('—', [])).toBe(true);
  });
});

describe('draftTitle', () => {
  it('keeps short lines and cuts long ones at a word', () => {
    expect(draftTitle('Cut costs by 20%.')).toBe('Cut costs by 20%');
    const long = `Moved every one of the twelve monthly sales reports from Excel into Power BI dashboards for 40 people`;
    const title = draftTitle(long);
    expect(title.endsWith('…')).toBe(true);
    expect(title.length).toBeLessThanOrEqual(81);
    expect(draftTitle('x'.repeat(100))).toBe(`${'x'.repeat(80)}…`);
  });
});

describe('storyDrafts', () => {
  it('stops at the most it shows and skips doubles', () => {
    const achievements = Array.from({ length: 12 }, (_, i) => `Shipped release ${String(i)}`);
    const drafts = storyDrafts({
      achievements: [...achievements, achievements[0]].join('\n'),
      resumeText: '',
      skills: [],
      stories: [],
    });
    expect(drafts).toHaveLength(MAX_DRAFTS);
    expect(freeDraft('Led 4 people', ['SQL']).tags).toEqual([]);
  });
});

describe('storyDraftPrompt', () => {
  it('holds the line and says when the resume and achievements are empty', () => {
    const prompt = storyDraftPrompt('Cut costs by 20%', ' ', '');
    expect(prompt).toContain('Cut costs by 20%');
    expect(prompt.match(/\(empty\)/g)).toHaveLength(2);
  });
});

describe('readAiDraft', () => {
  const sources = ['Cut costs by 20% at Acme'];
  it('returns null for an answer without JSON', () => {
    expect(readAiDraft('no json here', 'x', sources, [])).toBeNull();
    expect(readAiDraft('{not json}', 'x', sources, [])).toBeNull();
    expect(readAiDraft('}{', 'x', sources, [])).toBeNull();
  });

  it('keeps supported parts, uses the line when the result or title is made up', () => {
    const draft = readAiDraft(
      '```json\n{"title":"Saved 90% of costs","situation":"Costs were high","task":5,"result":""}\n```',
      'Cut costs by 20% at Acme',
      sources,
      ['Acme'],
    );
    expect(draft).toMatchObject({
      title: 'Cut costs by 20% at Acme',
      situation: 'Costs were high',
      task: '',
      result: 'Cut costs by 20% at Acme',
      missing: ['task', 'action'],
      tags: ['Acme'],
      ai: true,
    });
  });
});

describe('stories for a job', () => {
  const load = story('Faster load', { tags: ['Airflow'] });
  const team = story('Team of 4', { tags: ['leadership'] });
  it('ranks by matched terms and keeps only stories that match, at most 3', () => {
    expect(rankStories([team, load], ['airflow']).map((r) => r.story.title)).toEqual([
      'Faster load',
      'Team of 4',
    ]);
    expect(jobStories([team, load, load, load, load], ['airflow', 'leadership'])).toHaveLength(3);
    expect(jobStories([team], ['airflow'])).toEqual([]);
  });

  it('adds the letter part only when there are stories', () => {
    expect(letterStoriesPart([])).toBe('');
    expect(letterStoriesPart(['- Faster load'])).toContain('- Faster load');
  });

  it('puts the stories in the cover letter prompt, also when the resume stays as it is', () => {
    const input: PromptInput = {
      title: 'Data Engineer',
      company: 'Acme',
      city: null,
      resumeLanguage: 'en',
      germanLevel: null,
      languages: [],
      missingSkills: [],
      missingKeywords: [],
      resumeIn: 'en',
      mustAdd: [],
      otherSkills: [],
      resume: 'My resume',
      description: 'Airflow',
      facts: [],
      savedAnswers: '',
      achievements: [],
      stories: [],
      letterStories: ['- Faster load'],
      settings: { maxPages: 2, keepSections: false },
    };
    expect(buildResumePrompt(input)).toContain('My true stories that fit this job');
    expect(buildResumePrompt({ ...input, letterStories: [] })).not.toContain('My true stories');
  });
});
