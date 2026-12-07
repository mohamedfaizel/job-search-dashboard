/** The password in docker-compose.yml and .env.example: fine on your PC, never on a server. */
const DEFAULT_DB_PASSWORD = /:\/\/[^:/@]+:jobsearch@/;

/** Same for Redis: `redis://:jobsearch@...`. Without REDIS_URL that default is used too. */
const DEFAULT_REDIS_PASSWORD = /^rediss?:\/\/[^:/@]*:jobsearch@/;

/** Stops a production start that still uses an example password. */
export function checkProductionSecrets(env: NodeJS.ProcessEnv = process.env): void {
  if (env['NODE_ENV'] !== 'production') return;
  if (DEFAULT_DB_PASSWORD.test(env['DATABASE_URL'] ?? '')) {
    throw new Error('DATABASE_URL uses the default password "jobsearch": set a strong one first');
  }
  const redis = env['REDIS_URL']?.trim() ?? '';
  if (!redis || DEFAULT_REDIS_PASSWORD.test(redis)) {
    throw new Error(
      'REDIS_URL is missing or uses the default password "jobsearch": set a strong one first',
    );
  }
}
