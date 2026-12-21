import { execFileSync } from 'node:child_process';

/**
 * The browser tests' own database, next to the API tests' one (jobsearch_test ->
 * jobsearch_test_browser): the API tests add rows with fixed ids, which would clash here.
 */
export function browserDatabaseUrl(): string {
  const testDatabaseUrl = process.env['TEST_DATABASE_URL'];
  if (!testDatabaseUrl) {
    throw new Error(
      'Set TEST_DATABASE_URL (see .env.example): the browser tests use a copy of it.',
    );
  }
  const url = new URL(testDatabaseUrl);
  url.pathname = `${url.pathname}_browser`;
  return url.toString();
}

/** Runs SQL on the browser tests' database, for test data the UI cannot make. */
export function runSql(sql: string): void {
  execFileSync(
    'pnpm',
    ['--filter', '@jobsearch/api', 'exec', 'prisma', 'db', 'execute', '--stdin'],
    {
      input: sql,
      env: { ...process.env, DATABASE_URL: browserDatabaseUrl() },
      stdio: ['pipe', 'ignore', 'inherit'],
    },
  );
}

/**
 * Marks a new account's set-up as done, for tests about other pages: the set-up's three steps
 * need a resume, which those tests don't care about.
 */
export function finishSetup(email: string): void {
  runSql(`UPDATE "User" SET "onboardedAt" = now() WHERE email = '${email}';`);
}

/**
 * The first account on an empty database becomes an admin, and admins skip the set-up. Tests run
 * in any order, so make sure some account exists before one signs up.
 */
export function ensureFirstAccount(): void {
  runSql(`
    INSERT INTO "User" (email, name, "passwordHash", "updatedAt")
    SELECT 'first-admin@example.com', 'First admin', 'not-a-real-hash', now()
    WHERE NOT EXISTS (SELECT 1 FROM "User");
  `);
}
