import { describe, expect, it } from 'vitest';
import { errorCode } from './queues.service';

describe('errorCode', () => {
  it('takes the first upper-case code from an error, never the free text', () => {
    expect(errorCode('Hunter said TOO_MANY_PAGES for a.secret@x.de')).toBe('TOO_MANY_PAGES');
    expect(errorCode('AI_KEY_INVALID: check your key')).toBe('AI_KEY_INVALID');
  });

  it('says ERROR when the text has no code', () => {
    expect(errorCode('boom')).toBe('ERROR');
    expect(errorCode('HTTP 500')).toBe('ERROR');
    expect(errorCode(null)).toBe('ERROR');
  });
});
