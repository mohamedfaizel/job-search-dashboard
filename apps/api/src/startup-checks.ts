/** The password in docker-compose.yml and .env.example: fine on your PC, never on a server. */
const DEFAULT_DB_PASSWORD = /:\/\/[^:/@]+:jobsearch@/;

/** Stops a production start that still uses the example database password. */
export function checkProductionSecrets(env: NodeJS.ProcessEnv = process.env): void {
  if (env['NODE_ENV'] === 'production' && DEFAULT_DB_PASSWORD.test(env['DATABASE_URL'] ?? '')) {
    throw new Error('DATABASE_URL uses the default password "jobsearch": set a strong one first');
  }
}
