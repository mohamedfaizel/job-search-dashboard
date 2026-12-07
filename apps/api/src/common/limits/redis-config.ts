/**
 * Where Redis is. The default matches `pnpm db:up` (docker-compose.yml), so a PC works without
 * editing .env. On a server, set REDIS_URL with a strong password (startup-checks.ts).
 */
export const DEFAULT_REDIS_URL = 'redis://:jobsearch@localhost:6379';

/**
 * Every key starts with this. The braces are a Redis Cluster "hash tag": all our keys land on one
 * node, so a later move to a managed cluster needs no renaming (design v4, C5).
 */
export const KEY_PREFIX = '{jsh}:';

export function redisUrl(env: NodeJS.ProcessEnv = process.env): string {
  const url = env['REDIS_URL']?.trim();
  return url ? url : DEFAULT_REDIS_URL;
}
