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
