import { test, expect } from '@playwright/test';

test('first visit shows the landing; entering the app remembers future visits', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'A day in Kyoto' })).toBeVisible();
  await page.getByRole('button', { name: 'Paris', exact: true }).click();
  await expect(page.locator('.landing-demo')).toContainText('Jardin des Tuileries');
  await page.getByRole('button', { name: 'Phrases', exact: true }).click();
  await expect(page.locator('.landing-demo')).toContainText('Où se trouve');
  await page.getByRole('link', { name: 'Plan a trip' }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole('button', { name: 'New trip' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Set up models' })).toHaveCount(0);
  await page.goto('/');
  await expect(page).toHaveURL(/\/app$/);
  await page.goto('/privacy.html');
  await expect(page.getByRole('heading', { name: 'Privacy policy', exact: true })).toBeVisible();
  await page.goto('/welcome');
  await expect(page.getByRole('heading', { name: 'A day in Kyoto' })).toBeVisible();
  await page.goto('/support.html');
  await expect(page.getByRole('heading', { name: 'Support / 使用帮助' })).toBeVisible();
});

test('skip link moves focus into the trip preview and hides again', async ({ page, browserName }) => {
  await page.goto('/welcome');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).not.toHaveCSS('clip-path', 'none');
  await skip.focus();
  await expect(skip).toHaveCSS('clip-path', 'none');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await expect(skip).not.toHaveCSS('clip-path', 'none');
  // WebKit uses Option-Tab for full keyboard access by default.
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(page.getByRole('button', { name: 'Kyoto', exact: true })).toBeFocused();
});

test('changing a day preview is read-only and adding it opens that exact trip once', async ({ page }) => {
  await page.goto('/welcome');
  await page.getByRole('button', { name: 'Singapore' }).click();
  await expect(page.getByRole('heading', { name: 'A day in Singapore' })).toBeVisible();
  const journal = () => page.evaluate(() => localStorage.getItem('tabitomo.journeys.v1'));
  expect(await journal()).toBeNull();
  await page.getByRole('button', { name: 'Add to trips' }).click();
  await expect(page.getByRole('button', { name: 'Edit Gardens by the Bay' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Edit Merlion Park' })).toBeVisible();
  const { trips } = JSON.parse((await journal())!);
  expect(trips).toHaveLength(1);
  expect(trips[0].destination).toBe('Singapore');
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
  await expect(page.getByRole('button', { name: 'New trip' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Set up models' })).toHaveCount(0);
});

for (const width of [1440, 390, 320]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`landing layout ${width} ${colorScheme}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: width === 320 ? 720 : width === 390 ? 844 : 900 });
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto('/');
      await expect(page.getByRole('link', { name: 'Plan a trip' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.getByText('What do I need to get started?', { exact: true }).click();
      await expect(page.getByText(/You can build a trip manually/)).toBeVisible();
      expect(errors).toEqual([]);
      if (info.project.name === 'chromium') {
        await page.screenshot({ path: `${process.env.TABITOMO_REVIEW_DIR || 'output'}/store-review/landing-${width}-${colorScheme}.png`, fullPage: true });
      }
    });
  }
}
