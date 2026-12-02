import { describe, expect, it } from 'vitest';
import { canUsePeople } from './people-access';

describe('canUsePeople', () => {
  it('is off for everyone when the rollout is OFF', () => {
    expect(canUsePeople('OFF', 'ADMIN', true)).toBe(false);
    expect(canUsePeople('OFF', 'USER', true)).toBe(false);
  });

  it('is for admins only at first', () => {
    expect(canUsePeople('ADMINS', 'ADMIN', false)).toBe(true);
    expect(canUsePeople('ADMINS', 'USER', true)).toBe(false);
  });

  it('adds users on the allowlist', () => {
    expect(canUsePeople('ALLOWLIST', 'ADMIN', false)).toBe(true);
    expect(canUsePeople('ALLOWLIST', 'USER', true)).toBe(true);
    expect(canUsePeople('ALLOWLIST', 'USER', false)).toBe(false);
  });

  it('is on for everyone at the end', () => {
    expect(canUsePeople('EVERYONE', 'USER', false)).toBe(true);
  });
});
