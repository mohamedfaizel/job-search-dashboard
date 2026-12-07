// Load the repo-root .env (if any) so TEST_DATABASE_URL set there is respected.
try {
  process.loadEnvFile('../../.env');
} catch {
  // No .env file (for example in CI, where variables come from the environment).
}

export const TEST_DATABASE_URL =
  process.env['TEST_DATABASE_URL'] ??
  'postgresql://jobsearch:jobsearch@localhost:5432/jobsearch_test';

/** Redis database 1, so tests never touch the counters of the app on your PC (database 0). */
export const TEST_REDIS_URL =
  process.env['TEST_REDIS_URL'] ?? 'redis://:jobsearch@localhost:6379/1';
