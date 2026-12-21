import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { ensureFirstAccount, finishSetup, runSql } from './db';

/**
 * People Intelligence in a real browser (M7): find people for a job, keep one, write a saved
 * message (Outreach), copy it and note that you sent it. The company website is a fake one in
 * e2e/fixtures/sites/nordlicht.test, which the API reads from files in this test run, so no real
 * site is ever opened.
 */

let count = 0;

/** A new account that is an admin (People is Admins-only for now), with one job on its list. */
async function accountWithJob(page: Page): Promise<{ jobId: string; email: string; tag: string }> {
  const tag = `${String(Date.now())}-${String((count += 1))}`;
  const email = `people-${tag}@example.com`;
  const jobId = `e2e-people-${tag}`;
  ensureFirstAccount();
  await page.goto('/signup');
  await page.getByLabel('Name').fill('Alex');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('a long password');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/setup$/, { timeout: 15_000 });
  finishSetup(email);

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
  return { jobId, email, tag };
}

/**
 * A second job at the same company, where Anna is kept too: test data the UI cannot make (people
 * are found per job, and this fake site has one job ad).
 */
function secondJobWithAnna(email: string, tag: string): string {
  const jobId = `e2e-people-2-${tag}`;
  runSql(`
    INSERT INTO "Job" (id, source, title, "companyId", "postedAt", "updatedAt")
      SELECT '${jobId}', 'MANUAL', 'Data Engineer (Platform)', id, now(), now()
      FROM "Company" WHERE name = 'Nordlicht Software ${tag}';
    INSERT INTO "UserJob" ("userId", "jobId") SELECT id, '${jobId}' FROM "User" WHERE email = '${email}';
    INSERT INTO "ContactJob" ("contactId", "jobId", "userId", "roleKind", state, "updatedAt")
      SELECT c.id, '${jobId}', c."userId", 'HIRING_LEAD', 'KEPT', now()
      FROM "Contact" c JOIN "User" u ON u.id = c."userId"
      WHERE u.email = '${email}' AND c.name = 'Anna Weber';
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

  const { jobId, email, tag } = await accountWithJob(page);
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

  // Copy: the message lands on the clipboard; nothing is sent. The People tab also has the
  // template drafts with their own Copy buttons, so use the one next to this message.
  await page
    .getByRole('heading', { name: 'Message to Anna Weber', exact: true })
    .locator('xpath=ancestor::*[.//button[normalize-space()="Copy"]][1]')
    .getByRole('button', { name: 'Copy', exact: true })
    .click();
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

  // The same person on another job: one view across all jobs, and a soft warning before
  // writing to her again so soon (W2, W6).
  const otherJob = secondJobWithAnna(email, tag);
  await page.goto(`/jobs?job=${otherJob}&tab=people`);
  const again = page.getByRole('article', { name: 'Anna Weber' });
  await again.getByRole('button', { name: /^1 proof/ }).click();
  await again.getByRole('button', { name: 'All jobs (2)' }).click();
  const popup = page.getByRole('dialog', { name: 'Data Engineer (Platform)' });
  const firstJob = popup.getByRole('row').filter({ hasText: 'Senior Frontend Developer' });
  await expect(firstJob).toContainText('Sent');
  await expect(popup.locator('tr[aria-current="true"]')).toContainText('This job');
  await page.getByRole('button', { name: /Back to people/ }).click();
  await again.getByRole('button', { name: /Write a message/ }).click();
  await expect(page.getByText(/You wrote to Anna Weber about another job today/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Write anyway' }).click();
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeEnabled();

  // It fits the screen: nothing scrolls sideways.
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(wide).toBeLessThanOrEqual(1);
  expect(outside).toEqual([]);
}

test.describe('desktop', () => {
  test.skip(({ isMobile }) => isMobile, 'Desktop only');

  test('People: discover, keep, write, copy, note it sent, then the same person on another job', async ({
    page,
  }) => {
    await discoverKeepWriteCopy(page);
  });
});

test.describe('phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'Phone only');
  test.use({ viewport: { width: 390, height: 844 } });

  test('People: the same flow at 390 px', async ({ page }) => {
    await discoverKeepWriteCopy(page);
  });
});
