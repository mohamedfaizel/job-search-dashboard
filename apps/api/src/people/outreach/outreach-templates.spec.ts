import { describe, expect, it } from 'vitest';
import type { DraftTarget, MyFacts } from '../outreach-draft';
import { MAX_LINKEDIN_NOTE, tooLong } from './outreach-rules';
import type { TemplateInput } from './outreach-templates';
import { purposeDraft, shortSourceLine } from './outreach-templates';

const me: MyFacts = {
  name: 'Mo Abdullah',
  headline: 'Frontend Developer',
  yearsExperience: 5,
  skills: ['React', 'TypeScript'],
  example: 'Cut page load time by 40%',
};
const target: DraftTarget = {
  jobTitle: 'Senior Frontend Engineer (m/w/d)',
  company: 'Acme Mobility GmbH',
  contactName: 'Jana Weber',
  source: 'TEAM_PAGE',
  sourceUrl: 'https://acme.example/team',
  readAt: new Date('2026-12-01T10:00:00Z'),
  hasEmail: true,
};
const base: TemplateInput = {
  purpose: 'HIRING_MANAGER_INTRO',
  channel: 'EMAIL',
  step: 0,
  relationNote: null,
  firstSubject: '',
};
const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
const PURPOSES = [
  'HIRING_MANAGER_INTRO',
  'RECRUITER_INTRO',
  'LINKEDIN_MESSAGE',
  'REFERRAL_REQUEST',
  'APPLICATION_FOLLOW_UP',
  'INTERVIEW_THANK_YOU',
] as const;

describe('purposeDraft', () => {
  it.each(PURPOSES)('writes %s in English and German, from your facts only', (purpose) => {
    const input = { ...base, purpose, relationNote: 'We studied together at TU Berlin' };
    for (const language of ['en', 'de'] as const) {
      const draft = purposeDraft(input, me, target, language);
      expect(draft.body).toContain('Jana Weber');
      expect(draft.body).toContain('Mo Abdullah');
      // No gender tag from the ad, and nothing we did not get from you or the job.
      expect(draft.body).not.toContain('(m/w/d)');
      expect(words(draft.body)).toBeLessThanOrEqual(150);
      expect(draft.sourceLine.length).toBeGreaterThan(0);
    }
  });

  it('uses your own relation line in a referral (D8)', () => {
    const draft = purposeDraft(
      { ...base, purpose: 'REFERRAL_REQUEST', relationNote: 'we studied together at TU Berlin' },
      me,
      target,
      'en',
    );
    expect(draft.body).toContain('we studied together at TU Berlin.');
  });

  it('has no subject on LinkedIn', () => {
    const draft = purposeDraft({ ...base, channel: 'LINKEDIN' }, me, target, 'en');
    expect(draft.subject).toBe('');
  });

  it('fits a LinkedIn note with its short source line into 200 characters (D10)', () => {
    for (const language of ['en', 'de'] as const) {
      const draft = purposeDraft(
        { ...base, purpose: 'LINKEDIN_CONNECT', channel: 'LINKEDIN' },
        me,
        target,
        language,
      );
      expect(draft.sourceLine).toBe(shortSourceLine(target, language));
      expect(draft.body.length + draft.sourceLine.length + 1).toBeLessThanOrEqual(
        MAX_LINKEDIN_NOTE,
      );
      expect(tooLong('LINKEDIN_CONNECT', draft)).toBeNull();
    }
  });

  it('writes follow-ups as "Re:" of the first subject, the second one saying it is the last', () => {
    const first = purposeDraft({ ...base, step: 1, firstSubject: 'Hello' }, me, target, 'en');
    expect(first.subject).toBe('Re: Hello');
    expect(words(first.body)).toBeLessThanOrEqual(80);
    const last = purposeDraft({ ...base, step: 2, firstSubject: 'Hallo' }, me, target, 'de');
    expect(last.subject).toBe('AW: Hallo');
    expect(last.body).toContain('letzte');
  });
});
