import type { PeopleRollout, Role } from '../generated/prisma/client';

/**
 * Can this account use People Intelligence under the current rollout? It starts with admins only
 * (the approved plan), then an allowlist, then everyone, each step switched by an admin.
 */
export function canUsePeople(rollout: PeopleRollout, role: Role, peopleAllowed: boolean): boolean {
  switch (rollout) {
    case 'OFF':
      return false;
    case 'ADMINS':
      return role === 'ADMIN';
    case 'ALLOWLIST':
      return role === 'ADMIN' || peopleAllowed;
    case 'EVERYONE':
      return true;
  }
}

/**
 * Locked steps until the owner unlocks them in .env: People for everyone, and Outreach for
 * anyone beyond admins. Admin can't choose them, and a value saved earlier counts as the
 * highest step still open, so the lock holds even for old settings.
 */
export function isLockedRollout(kind: 'people' | 'outreach', rollout: PeopleRollout): boolean {
  if (kind === 'people') return rollout === 'EVERYONE';
  return rollout === 'ALLOWLIST' || rollout === 'EVERYONE';
}

export function effectiveRollout(
  kind: 'people' | 'outreach',
  rollout: PeopleRollout,
  unlocked: boolean,
): PeopleRollout {
  if (unlocked || !isLockedRollout(kind, rollout)) return rollout;
  return kind === 'people' ? 'ALLOWLIST' : 'ADMINS';
}

/** At most this many accounts on the People allowlist at once. */
export const ALLOWLIST_MAX = 10;
