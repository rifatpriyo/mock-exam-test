import { expect, test } from '@playwright/test';
import { fixturePassword } from '../local-fixtures.mjs';
import { portableFixture } from '../portable-fixture.mjs';
import { nextServer } from '../web-fixture.mjs';

test('public account deletion is discoverable and completes for a disposable learner', async ({ page }) => {
  const fixture = await portableFixture();
  let web;
  try {
    web = await nextServer(fixture);
    await page.goto(web.origin);
    await page.getByRole('link', { name: 'শিক্ষার্থী অ্যাকাউন্ট মুছে ফেলুন' }).click();
    await page.getByLabel('ইমেইল').fill(fixture.accounts.otherLearner.email);
    await page.getByLabel('পাসওয়ার্ড', { exact: true }).fill(fixturePassword);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'স্থায়ীভাবে মুছে ফেলুন' }).press('Enter');
    await expect(page.getByRole('status').filter({ hasText: 'অ্যাকাউন্ট মুছে ফেলা হয়েছে।' })).toBeVisible();
    await page.goto(`${web.origin}/auth/confirmed#error=access_denied`);
    await expect(page.getByText('লিংকটি আর কাজ করছে না।', { exact: false })).toBeVisible();
    await expect(page).toHaveURL(`${web.origin}/auth/confirmed`);
  } finally {
    web?.next.kill();
    await fixture.close();
  }
});
