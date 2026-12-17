import { describe, expect, it } from 'vitest';
import { GUIDES, guideForError, KEY_SIGNUP } from './guides';

describe('guides', () => {
  it('sends an error to the place that fixes it, and nowhere for others', () => {
    expect(guideForError('AI_KEY_MISSING')).toBe('aiKey');
    expect(guideForError('HUNTER_KEY_MISSING')).toBe('hunterKey');
    expect(guideForError('SOMETHING_ELSE')).toBeNull();
    expect(guideForError(null)).toBeNull();
  });

  it('has a sign-up link for every key a guide names', () => {
    for (const guide of Object.values(GUIDES)) {
      if ('key' in guide) expect(KEY_SIGNUP[guide.key]).toMatch(/^https:\/\//);
    }
  });
});
