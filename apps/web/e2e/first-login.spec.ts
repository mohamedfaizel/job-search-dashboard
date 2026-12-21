import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { ensureFirstAccount } from './db';

/** What a brand-new account sees, from sign-up to the first screens, in a real browser. */

const RESUME = new URL('./fixtures/resume.docx', import.meta.url).pathname;
let count = 0;
const newEmail = () => `new-${String(Date.now())}-${String((count += 1))}@example.com`;

/** Fills every gold box of the details step, so Next can go on. */
async function fillGoldBoxes(page: Page) {
  // A filled box stops being gold, so always take the first one left.
  const gold = page.locator('input[aria-invalid="true"]');
  while ((await gold.count()) > 0) {
    await gold.first().fill('English C1');
  }
}

async function signUp(
  page: Page,
  labels: { name: string; email: string; password: string; submit: string },
) {
  await page.getByLabel(labels.name).fill('Alex');
  await page.getByLabel(labels.email).fill(newEmail());
  await page.getByLabel(labels.password).fill('a long password');
  await page.getByRole('button', { name: labels.submit }).click();
  await expect(page).toHaveURL(/\/setup$/, { timeout: 15_000 });
}

const EN = { name: 'Name', email: 'Email', password: 'Password', submit: 'Create account' };
const TABS = 'Tabs';
const DE = { name: 'Name', email: 'E-Mail', password: 'Passwort', submit: 'Konto erstellen' };

test.describe('desktop', () => {
  test.skip(({ isMobile }) => isMobile, 'Desktop only');

  test('a new account uploads its resume, checks its details, skips AI and finds jobs', async ({
    page,
  }) => {
    ensureFirstAccount();
    await page.goto('/signup');
    await signUp(page, EN);

    // Step 1: the resume, with no way past it until a file is read.
    await expect(page.getByRole('heading', { name: 'Upload your resume' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next ›' })).toBeDisabled();
    await page.locator('input[type=file]').setInputFiles(RESUME);
    await expect(page.getByText(/Read ·/)).toBeVisible();
    await page.getByRole('button', { name: 'Next ›' }).click();

    // Step 2: the details read from it; whatever is still empty is gold and must be filled.
    await expect(page.getByRole('heading', { name: 'Check my details' })).toBeVisible();
    await fillGoldBoxes(page);
    await page.getByRole('button', { name: 'Next ›' }).click();

    // Step 3: the AI key, Gemini first, skipped here.
    await expect(page.getByRole('heading', { name: 'Add your AI key' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'AI' })).toHaveValue('GEMINI');
    await page.getByRole('button', { name: 'Skip for now' }).click();
    await expect(page).toHaveURL(/\/jobs$/);

    // My Jobs has the search line; with no board key, Advanced glows to show where to add one.
    await expect(page.getByRole('button', { name: 'Find jobs' })).toBeVisible();
    await page.getByRole('button', { name: 'Advanced' }).click();
    await page.getByRole('tab', { name: 'Extend job search' }).click();
    await expect(page.getByRole('button', { name: 'Add key' }).first()).toBeVisible();

    // The resume is in My profile.
    await page.goto('/profile');
    await expect(page.getByLabel('Headline', { exact: true }).first()).toHaveValue(
      'Senior Software Engineer',
    );
  });

  test('a German sign-up stays German through the set-up', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'de-DE' });
    const page = await context.newPage();
    ensureFirstAccount();
    await page.goto('/signup');
    await expect(page.getByRole('heading', { name: 'Konto erstellen' })).toBeVisible();
    await signUp(page, DE);

    // Before an old fix the app switched to English here.
    await expect(page.getByRole('heading', { name: 'Lebenslauf hochladen' })).toBeVisible();
    await context.close();
  });
});

test.describe('phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'Phone only');

  test('the first-login steps and every page fit a phone screen', async ({ page }) => {
    ensureFirstAccount();
    await page.goto('/signup');
    await signUp(page, EN);
    await expect(page.getByRole('heading', { name: 'Upload your resume' })).toBeVisible();
    await page.locator('input[type=file]').setInputFiles(RESUME);
    await page.getByRole('button', { name: 'Next ›' }).click();
    await fillGoldBoxes(page);
    await page.getByRole('button', { name: 'Next ›' }).click();
    await page.getByRole('button', { name: 'Skip for now' }).click();
    await expect(page).toHaveURL(/\/jobs$/);

    for (const path of [
      '/jobs',
      '/jobs/add',
      '/tracker',
      '/resume',
      '/profile',
      '/settings',
      '/admin',
    ]) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const wide = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(wide, `${path} scrolls sideways`).toBeLessThanOrEqual(1);
    }
    await expect(page.getByRole('navigation', { name: TABS })).toBeVisible();
  });
});
