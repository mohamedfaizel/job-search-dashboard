import { describe, expect, it } from 'vitest';
import { isPlainEmail } from './gmail-send.service';

describe('isPlainEmail', () => {
  it('takes one plain address', () => {
    expect(isPlainEmail('j.doe@example-company.de')).toBe(true);
    expect(isPlainEmail('a@b.co')).toBe(true);
    expect(isPlainEmail('a@mail.b.co')).toBe(true);
  });

  it('refuses names, lists, line breaks and broken addresses', () => {
    for (const bad of [
      'Jo <jo@x.de>',
      'a@x.de, b@x.de',
      'a@x.de;b@x.de',
      'a@x.de\nBcc: b@x.de',
      '"a"@x.de',
      'a@@x.de',
      'a@b@x.de',
      '@x.de',
      'a@x',
      'a@.de',
      'a@x.',
      'ax.de',
      '',
    ]) {
      expect(isPlainEmail(bad), bad).toBe(false);
    }
  });

  it('answers fast for a long odd address', () => {
    const start = Date.now();
    expect(isPlainEmail(`${'a'.repeat(50_000)}@${'b.'.repeat(25_000)}`)).toBe(false);
    expect(Date.now() - start).toBeLessThan(200);
  });
});
