import { describe, expect, it } from 'vitest';
import { isNewerVersion } from './phoneApp';

describe('isNewerVersion', () => {
  it('compares each number, not the text', () => {
    expect(isNewerVersion('0.10.0', '0.9.2')).toBe(true);
    expect(isNewerVersion('0.3', '0.3.0')).toBe(false);
    expect(isNewerVersion('0.3.1', '0.3')).toBe(true);
    expect(isNewerVersion('0.2.0', '0.3.0')).toBe(false);
  });

  it('is never newer when a version is missing or not numbers', () => {
    expect(isNewerVersion(null, '0.1.0')).toBe(false);
    expect(isNewerVersion('0.3.0', null)).toBe(false);
    expect(isNewerVersion('beta', '0.1.0')).toBe(false);
  });
});
