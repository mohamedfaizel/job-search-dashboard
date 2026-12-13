import { describe, expect, it } from 'vitest';
import { profileToInput } from './profile';
import type { Profile } from './types';

describe('profileToInput', () => {
  it('keeps what My profile saves and drops what is saved elsewhere', () => {
    const profile = {
      firstName: 'Ada',
      skills: ['SQL'],
      resumeFileName: 'cv.pdf',
      resumeText: 'text',
      otherResumes: [],
      updatedAt: null,
      resumeSuggestions: [],
      resumeReviewPrompt: '',
      notifyNewMatches: true,
      matchFitMin: 60,
      briefingOn: false,
      briefingAt: '08:00',
      weeklyReport: true,
      mailAutoStatus: false,
    } as unknown as Profile;
    expect(profileToInput(profile)).toEqual({ firstName: 'Ada', skills: ['SQL'] });
  });
});
