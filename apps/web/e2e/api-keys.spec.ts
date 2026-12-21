import { expect, test } from '@playwright/test';
import { ensureFirstAccount, finishSetup } from './db';

/** Settings > API keys in a real browser: the short list, "Add a service" and a Manage panel. */

let count = 0;
const newEmail = () => `keys-${String(Date.now())}-${String((count += 1))}@example.com`;

test('adds a key from "Add a service", then manages it from the list', async ({
  page,
}, testInfo) => {
  ensureFirstAccount();
  await page.goto('/signup');
  await page.getByLabel('Name').fill('Alex');
  const email = newEmail();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('a long password');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/setup$/, { timeout: 15_000 });
  finishSetup(email);
  await page.goto('/settings');

  // A new account has no key: no job board is listed (the no-key boards always run, unlisted).
  const sources = page.getByRole('list', { name: 'Job sources', exact: true });
  await expect(sources.getByRole('listitem')).toHaveCount(0);
  await expect(page.getByText('Pick a service to add your first key')).toBeVisible();
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(wide, 'the page scrolls sideways').toBeLessThanOrEqual(1);
  await page.screenshot({ path: testInfo.outputPath('1-list.png'), fullPage: true });

  await page.getByRole('button', { name: 'Add a service' }).click();
  const add = page.getByRole('dialog', { name: 'Add a service' });
  await add.getByRole('searchbox').fill('jsearch');
  await page.screenshot({ path: testInfo.outputPath('2-add.png') });
  await add.getByRole('button', { name: 'Add your JSearch key' }).click();

  const panel = page.getByRole('dialog', { name: 'JSearch' });
  await panel.getByPlaceholder('Paste your JSearch key').fill('js_browser_test_key_1234');
  await panel.getByRole('button', { name: 'Save' }).click();
  await expect(panel.getByRole('button', { name: 'Replace' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('3-manage.png') });
  await panel.getByRole('button', { name: 'Close' }).click();

  // Saved: JSearch is on the list now, with its Manage button and this month's count.
  await expect(sources.getByText('JSearch')).toBeVisible();
  await expect(sources.getByText('Connected')).toBeVisible();
  await expect(sources.getByText('0 / 200 this month')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Manage JSearch' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('4-saved.png'), fullPage: true });
});
