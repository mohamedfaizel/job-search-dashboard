import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { runSql } from './db';

/**
 * People Intelligence in a real browser (M7): find people for a job, keep one, write a saved
 * message (Outreach), copy it and note that you sent it. The company website is a fake one in
 * e2e/fixtures/sites/nordlicht.test, which the API reads from files in this test run, so no real
 * site is ever opened.
 */

let count = 0;

/** A new account that is an admin (People is Admins-only for now), with one job on its list. */
async function accountWithJob(page: Page): Promise<string> {
  const tag = `${String(Date.now())}-${String((count += 1))}`;
  const email = `people-${tag}@example.com`;
  const jobId = `e2e-people-${tag}`;
  await page.goto('/signup');
  await page.getByLabel('Name').fill('Alex');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('a long password');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/welcome$/);
  await page.getByRole('button', { name: 'Skip setup' }).click();
  await expect(page).toHaveURL(/\/jobs$/);

  // Test data the UI cannot make: the admin role (the rollout setting itself is not changed)
  // and a job at a company whose website is the fake one.
  runSql(`
    UPDATE "User" SET role = 'ADMIN' WHERE email = '${email}';
    INSERT INTO "Company" (name, domain, "updatedAt") VALUES ('Nordlicht Software ${tag}', 'nordlicht.test', now());
    INSERT INTO "Job" (id, source, title, "companyId", url, "postedAt", description, "updatedAt")
      SELECT '${jobId}', 'MANUAL', 'Senior Frontend Developer', id, 'https://nordlicht.test/jobs/frontend',
             now(), 'Wir suchen eine Senior Frontend Developer (m/w/d) in Hamburg.', now()
      FROM "Company" WHERE name = 'Nordlicht Software ${tag}';
    INSERT INTO "UserJob" ("userId", "jobId") SELECT id, '${jobId}' FROM "User" WHERE email = '${email}';
  `);
  return jobId;
}

async function discoverKeepWriteCopy(page: Page) {
  // Only the app itself may be asked for anything: never the fake company site.
  const outside: string[] = [];
  page.on('request', (request) => {
    const host = new URL(request.url()).hostname;
    if (host !== 'localhost' && host !== '127.0.0.1') outside.push(request.url());
  });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);

  const jobId = await accountWithJob(page);
  await page.goto(`/jobs?job=${jobId}`);
  await page.getByRole('tab', { name: /^People/ }).click();

  // Discover: the search reads the fake site's Impressum, team and career pages.
  await expect(page.getByText('No people looked up for this job yet')).toBeVisible();
  await page.getByRole('button', { name: 'Find people' }).click();
  const anna = page.getByRole('article', { name: 'Anna Weber' });
  await expect(anna).toBeVisible({ timeout: 30_000 });
  await expect(anna.getByText('Head of Frontend')).toBeVisible();
  await expect(page.getByRole('article', { name: 'Jonas Klein' })).toBeVisible();
  await expect(
    page.getByText('The app never sends anything.', { exact: false }).first(),
  ).toBeVisible();

  // Keep.
  await anna.getByRole('button', { name: 'Keep: add to my contacts for this job' }).click();
  await expect(anna.getByText('Kept', { exact: true })).toBeVisible();

  // Write: Outreach is on for admins. A saved message starts from the template, built only from
  // the account's own facts, with where the details came from.
  await anna.getByRole('button', { name: /Write a message/ }).click();
  await expect(page.getByRole('heading', { name: 'New message to Anna Weber' })).toBeVisible();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Message to Anna Weber', exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/Where I found your details/).first()).toBeVisible();

  // Copy: the message lands on the clipboard; nothing is sent.
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('Anna Weber');
  expect(copied).toContain('Where I found your details');
  expect(copied).toContain('https://nordlicht.test/team');
  expect(copied).not.toContain('()');

  // "I sent it" is only your note: the reminder for follow-up 1 is set, nothing is sent.
  await page.getByRole('button', { name: /I sent it/ }).click();
  await expect(page.getByRole('button', { name: /Write follow-up 1 of 2/ })).toBeVisible();
  await expect(page.getByLabel('Next follow-up')).not.toHaveValue('');

  // It fits the screen: nothing scrolls sideways.
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(wide).toBeLessThanOrEqual(1);
  expect(outside).toEqual([]);
}

test.describe('desktop', () => {
  test.skip(({ isMobile }) => isMobile, 'Desktop only');

  test('People: discover, keep, write, copy and note it sent', async ({ page }) => {
    await discoverKeepWriteCopy(page);
  });
});

test.describe('phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'Phone only');
  test.use({ viewport: { width: 390, height: 844 } });

  test('People: discover, keep, write, copy and note it sent at 390 px', async ({ page }) => {
    await discoverKeepWriteCopy(page);
  });
});
