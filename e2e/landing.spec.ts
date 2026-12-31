import { test, expect } from '@playwright/test';

test('first visit shows the landing; entering the app remembers future visits', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Less lost. More hello.' })).toBeVisible();
  await page.getByRole('button', { name: 'Finding your way' }).click();
  await expect(page.locator('.landing-demo-result')).toContainText('すみません、駅はどちらですか？');
  await page.getByRole('button', { name: 'Explain', exact: true }).click();
  await expect(page.locator('.landing-demo-result')).toContainText('politely gets someone');
  await page.getByRole('link', { name: 'Start a conversation' }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole('button', { name: 'Connect AI' })).toBeVisible();
  await page.goto('/');
  await expect(page).toHaveURL(/\/app$/);
  await page.goto('/privacy.html');
  await expect(page.getByRole('heading', { name: 'Privacy policy', exact: true })).toBeVisible();
  await page.goto('/welcome');
  await expect(page.getByRole('heading', { name: 'Less lost. More hello.' })).toBeVisible();
  await page.goto('/support.html');
  await expect(page.getByRole('heading', { name: 'Support / 使用帮助' })).toBeVisible();
});

test('previous settings migrate and blocked storage does not prevent entry', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('tabitomo_ai_settings', '{}'));
  await page.goto('/');
  await expect(page).toHaveURL(/\/app$/);
  await page.context().clearCookies();
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => { throw new Error('Storage unavailable'); };
    Storage.prototype.setItem = () => { throw new Error('Storage unavailable'); };
  });
  await page.goto('/welcome');
  await page.getByRole('link', { name: 'Open app', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Connect AI' })).toBeVisible();
});

for (const width of [1440, 390, 320]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`landing layout ${width} ${colorScheme}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: width === 320 ? 720 : width === 390 ? 844 : 900 });
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto('/');
      await expect(page.getByRole('link', { name: 'Start a conversation' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.getByText('What do I need to get started?', { exact: true }).click();
      await expect(page.getByText(/An existing API key from/)).toBeVisible();
      expect(errors).toEqual([]);
      if (info.project.name === 'chromium') {
        await page.screenshot({ path: `output/store-review/landing-${width}-${colorScheme}.png`, fullPage: true });
      }
    });
  }
}
