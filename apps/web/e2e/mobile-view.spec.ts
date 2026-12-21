import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { ensureFirstAccount, runSql } from './db';

/**
 * Mobile view: no page may scroll sideways at phone (390 px) or tablet (768 px) width, also with
 * a list of real jobs, every tooltip shown one after another, and the pop-ups open.
 */

const PAGES = ['/jobs', '/jobs/add', '/tracker', '/resume', '/profile', '/settings', '/admin'];

/** How far the page reaches past the screen's right edge (0 when nothing sticks out). */
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

async function accountWithJobs(page: Page): Promise<void> {
  const tag = String(Date.now());
  const email = `mobile-${tag}@example.com`;
  ensureFirstAccount();
  await page.goto('/signup');
  await page.getByLabel('Name').fill('Alex Example');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('a long password');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/setup$/, { timeout: 15_000 });
  // Test data the UI cannot make: a finished set-up and a page of long-titled jobs.
  runSql(`
    UPDATE "User" SET "onboardedAt" = now() WHERE email = '${email}';
    INSERT INTO "Company" (name, "updatedAt") VALUES ('Zalando Payments GmbH ${tag}', now());
    INSERT INTO "Job" (id, source, title, "companyId", url, "postedAt", city, language, workplace,
                       "salaryMinUsd", "salaryMaxUsd", description, "updatedAt")
      SELECT 'e2e-mobile-${tag}-' || g, 'MANUAL',
             'Staff Software Engineer, Developer Experience & Internal Tooling ' || g, c.id,
             'https://jobs.example.com/' || g, now(), 'Berlin', 'de', 'HYBRID', 60000, 90000,
             'Wir suchen dich.', now()
      FROM "Company" c, generate_series(1, 12) g WHERE c.name = 'Zalando Payments GmbH ${tag}';
    INSERT INTO "UserJob" ("userId", "jobId")
      SELECT u.id, j.id FROM "User" u, "Job" j
      WHERE u.email = '${email}' AND j.id LIKE 'e2e-mobile-${tag}-%';
  `);
}

test.describe('mobile view', () => {
  test.skip(({ isMobile }) => isMobile, 'Sets its own screen sizes');

  test('no page scrolls sideways at 390 and 768 px, with tooltips and pop-ups open', async ({
    page,
  }) => {
    await accountWithJobs(page);
    for (const width of [390, 768]) {
      await page.setViewportSize({ width, height: 844 });
      for (const path of PAGES) {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        expect(await sideways(page), `${path} at ${String(width)} px`).toBeLessThanOrEqual(1);
        // Every tooltip, shown one after another, stays inside the screen.
        const owners = await page.locator('[aria-describedby]').all();
        for (const owner of owners.slice(0, 40)) {
          if (!(await owner.isVisible())) continue;
          await owner.hover();
          expect(
            await sideways(page),
            `a tooltip on ${path} at ${String(width)} px`,
          ).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  test('the page settings pop-up closes on a click outside it', async ({ page }) => {
    await accountWithJobs(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/jobs/add');
    await page.getByRole('tab', { name: 'Import jobs' }).click();
    const fold = page.locator('details', { hasText: 'Page settings' });
    await fold.locator('summary').click();
    await expect(page.getByLabel('No. of days')).toBeVisible();
    expect(await sideways(page)).toBeLessThanOrEqual(1);
    await page.getByRole('heading', { level: 1 }).first().click();
    await expect(page.getByLabel('No. of days')).toBeHidden();
  });
});
