import { test } from '@playwright/test';
import { reviewSetupLayout } from '../scripts/setup-layout-review.mjs';

test('setup expands after choosing a path and keeps navigation above the form', async ({ page }, testInfo) => {
  await page.goto('/app');
  await page.getByRole('link', { name: 'Translate', exact: true }).click();
  await page.getByRole('button', { name: 'Set up models', exact: true }).click();
  await reviewSetupLayout(page, { screenshots: `${process.env.TABITOMO_REVIEW_DIR || "output"}/landing-review/${testInfo.project.name}` });
});
