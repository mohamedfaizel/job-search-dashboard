import { describe, expect, it } from 'vitest';
import { canUsePeople, effectiveRollout, isLockedRollout } from './people-access';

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

describe('rollout lock', () => {
  it('locks People for everyone and Outreach past admins', () => {
    expect(isLockedRollout('people', 'EVERYONE')).toBe(true);
    expect(isLockedRollout('people', 'ALLOWLIST')).toBe(false);
    expect(isLockedRollout('outreach', 'ALLOWLIST')).toBe(true);
    expect(isLockedRollout('outreach', 'EVERYONE')).toBe(true);
    expect(isLockedRollout('outreach', 'ADMINS')).toBe(false);
    expect(isLockedRollout('gmail', 'EVERYONE')).toBe(true);
    expect(isLockedRollout('gmail', 'ALLOWLIST')).toBe(false);
  });

  it('steps a saved locked value down until unlocked', () => {
    expect(effectiveRollout('people', 'EVERYONE', false)).toBe('ALLOWLIST');
    expect(effectiveRollout('outreach', 'EVERYONE', false)).toBe('ADMINS');
    expect(effectiveRollout('outreach', 'OFF', false)).toBe('OFF');
    expect(effectiveRollout('people', 'EVERYONE', true)).toBe('EVERYONE');
    expect(effectiveRollout('gmail', 'EVERYONE', false)).toBe('ALLOWLIST');
  });
});
