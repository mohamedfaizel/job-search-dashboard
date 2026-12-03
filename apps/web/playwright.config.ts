import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';
import { browserDatabaseUrl } from './e2e/db';

/**
 * Browser tests: the real web app and the real API, in Chromium. They walk through what a new
 * account sees on its first login. Run `pnpm build` first, then `pnpm --filter @jobsearch/web
 * test:browser`. The API runs on its own test database.
 */
const testDatabase = browserDatabaseUrl();
// Fake company websites for the People test: the API reads these files, never the web.
const testSites = fileURLToPath(new URL('./e2e/fixtures/sites', import.meta.url));

export default defineConfig({
  testDir: './e2e',
  // One database, and the first account becomes the admin: run the tests one after another.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:3001',
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      // Creates the database and its tables if needed, then starts the built API.
      command:
        'pnpm --filter @jobsearch/api exec prisma migrate deploy && pnpm --filter @jobsearch/api start',
      url: 'http://localhost:3000/health',
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        DATABASE_URL: testDatabase,
        // Turns off the sign-up limit, which would stop the tests after 10 new accounts.
        NODE_ENV: 'test',
        API_PORT: '3000',
        JWT_SECRET: 'browser-tests-only',
        SCHEDULER_ENABLED: 'false',
        STILL_OPEN_CHECK_ENABLED: 'false',
        GMAIL_SYNC_ENABLED: 'false',
        RESUME_MATCHER_URL: '',
        PDF_RENDERER_URL: '',
        PEOPLE_TEST_SITES_DIR: testSites,
      },
    },
    {
      command: 'pnpm start',
      url: 'http://localhost:3001/login',
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
