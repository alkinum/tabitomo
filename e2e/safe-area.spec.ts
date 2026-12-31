import { test, expect } from '@playwright/test';


test.use({ serviceWorkers: 'block' });

for (const width of [320, 390]) {
  test(`canvas and fixed settings respect all safe edges at ${width}px`, async ({ page }) => {
    const height = width === 320 ? 720 : 844;
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => localStorage.setItem('tabitomo_ai_settings', JSON.stringify({ generalAI: { endpoint: 'https://example.test/v1', apiKey: 'test-key', modelName: 'test-model' } })));
    await page.goto('/app/translate');
    // Browser engines in CI report zero hardware insets; emulate the CSS inputs.
    await page.evaluate(() => {
      for (const [edge, value] of Object.entries({ top: 59, bottom: 34, left: 22, right: 22 })) document.documentElement.style.setProperty(`--tt-safe-${edge}`, `${value}px`);
    });
    const brand = await page.getByRole('link', { name: 'tabitomo', exact: true }).boundingBox();
    expect(brand!.y).toBeGreaterThanOrEqual(59);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });
    await expect(dialog).toBeVisible();
    const box = await dialog.locator('.settings-dialog').boundingBox();
    expect(box!.y).toBeGreaterThanOrEqual(59);
    expect(box!.y + box!.height).toBeLessThanOrEqual(height - 34 + 1);
    expect(box!.x).toBeGreaterThanOrEqual(22);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width - 22 + 1);
    const save = await page.getByRole('button', { name: 'Save Settings', exact: true }).boundingBox();
    expect(save!.y + save!.height).toBeLessThanOrEqual(height - 34);
    await page.screenshot({ path: `${process.env.TABITOMO_REVIEW_DIR || "output"}/safe-area-review/web-${test.info().project.name}-${width}.png`, animations: 'disabled' });
  });
}

for (const width of [320, 390]) {
  test(`travel forms and settings stay usable above a simulated software keyboard at ${width}px`, async ({ page }) => {
    const height = width === 320 ? 720 : 844;
    await page.setViewportSize({ width, height });
    await page.goto('/app');
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    // Standalone WebKit and Chromium tests have no real software keyboard.
    // Change only the visual viewport. A pinch zoom must remain user controlled.
    const viewport = (size: number, top = 0, scale = 1) => page.evaluate(({ size, top, scale }) => {
      const view = window.visualViewport!;
      Object.defineProperties(view, {
        height: { configurable: true, value: size }, offsetTop: { configurable: true, value: top },
        scale: { configurable: true, value: scale },
      });
      view.dispatchEvent(new Event('resize'));
    }, { size, top, scale });
    const check = async (selector: string, input: string) => {
      await viewport(356, 23);
      await expect(page.locator('html')).toHaveAttribute('data-keyboard', 'open');
      await expect.poll(async () => {
        const dialog = (await page.locator(selector).boundingBox())!;
        return Math.max(23 - dialog.y, dialog.y + dialog.height - 379);
      }).toBeLessThanOrEqual(1);
      await expect.poll(() => page.locator(input).evaluate(el => {
        const frame = el.closest('.settings-dialog-content, .tt-scroll')!.getBoundingClientRect();
        const field = el.getBoundingClientRect();
        return Math.max(frame.top - field.top, field.bottom - frame.bottom);
      })).toBeLessThanOrEqual(1);
    };
    await page.getByRole('button', { name: /^Try Kyoto / }).click();
    await button('Edit Nishiki Market').click();
    await page.locator('.tt-scroll textarea').fill('A quiet seat');
    await check('.tt-sheet', '.tt-scroll textarea');
    await expect(button('Save stop')).toBeInViewport({ ratio: 1 });
    await button('Save stop').click();
    await viewport(height);
    await expect(page.locator('.tt-tabs')).toBeVisible();
    await expect(page.getByText('A quiet seat')).toBeVisible();
    await button('Settings').click();
    await page.locator('#generalModel').fill('unfinished');
    await check('.settings-dialog', '#generalModel');
    await expect(button('Save Settings')).toBeInViewport({ ratio: 1 });
    await viewport(356, 0, 2);
    await expect(page.locator('html')).not.toHaveAttribute('data-keyboard', 'open');
    await expect(page.locator('#generalModel')).toHaveValue('unfinished');
    await viewport(height);
    await button('Cancel').click();
    await expect(page.locator('.tt-tabs')).toBeVisible();
  });
}
