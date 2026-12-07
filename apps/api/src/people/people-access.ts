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

/** The three rollout switches: People, Outreach, and Gmail sending (G1). */
export type RolloutKind = 'people' | 'outreach' | 'gmail';

/**
 * Locked steps until the owner unlocks them in .env: People and Gmail sending for everyone, and
 * Outreach for anyone beyond admins. Admin can't choose them, and a value saved earlier counts
 * as the highest step still open, so the lock holds even for old settings.
 */
export function isLockedRollout(kind: RolloutKind, rollout: PeopleRollout): boolean {
  if (kind === 'outreach') return rollout === 'ALLOWLIST' || rollout === 'EVERYONE';
  return rollout === 'EVERYONE';
}

export function effectiveRollout(
  kind: RolloutKind,
  rollout: PeopleRollout,
  unlocked: boolean,
): PeopleRollout {
  if (unlocked || !isLockedRollout(kind, rollout)) return rollout;
  return kind === 'outreach' ? 'ADMINS' : 'ALLOWLIST';
}

/** At most this many accounts on the People allowlist at once. */
export const ALLOWLIST_MAX = 10;
