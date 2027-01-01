import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const LANGUAGES = [
  { tag: 'zh-CN', html: 'zh-CN', plan: '行程', settings: '设置', translate: '翻译' },
  { tag: 'zh-TW', html: 'zh-TW', plan: '行程', settings: '設定', translate: '翻譯' },
  { tag: 'ja-JP', html: 'ja-JP', plan: 'プラン', settings: '設定', translate: '翻訳' },
  { tag: 'ko-KR', html: 'ko-KR', plan: '일정', settings: '설정', translate: '번역' },
  { tag: 'fr-FR', html: 'fr-FR', plan: 'Programme', settings: 'Réglages', translate: 'Traduire' },
  { tag: 'es-MX', html: 'es-ES', plan: 'Plan', settings: 'Ajustes', translate: 'Traducir' },
];

/** A word split across lines still fits the page, so look for it separately. */
const brokenWords = (page: Page) => page.evaluate(() => {
  const found: string[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const element = node.parentElement;
    if (!element?.getClientRects().length || element.closest('.sr-only, select, textarea')) continue;
    for (const match of node.data.matchAll(/\p{Script=Latin}{4,}/gu)) {
      const range = document.createRange();
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      const lines = new Set([...range.getClientRects()].filter(box => box.width > 0).map(box => Math.round(box.top)));
      if (lines.size > 1) found.push(match[0]);
    }
  }
  return found;
});
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

for (const { tag, html, plan, settings, translate } of LANGUAGES) {
  test.describe(tag, () => {
    test.use({ locale: tag });
    for (const [width, height] of [[390, 844], [320, 720]]) {
      test(`follows the browser language and fits at ${width}px`, async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.setViewportSize({ width, height });
        // Linux and some phones use much wider letters than macOS. Check the
        // narrowest layout with a wide font, so every machine finds the same problems.
        if (width === 320) await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
          const style = document.createElement('style');
          style.textContent = '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }';
          document.head.append(style);
        }));
        await page.goto('/app');
        await expect(page.locator('html')).toHaveAttribute('lang', html);
        await expect(page.getByRole('link', { name: plan, exact: true }).first()).toBeVisible();
        expect(await fits(page)).toBe(true);
        expect(await brokenWords(page)).toEqual([]);
        for (const path of ['guide', 'phrases', 'translate']) {
          await page.goto('/app/' + path);
          await expect(page.getByRole('button', { name: settings, exact: true })).toBeVisible();
          expect(await fits(page), path).toBe(true);
          expect(await brokenWords(page), path).toEqual([]);
          if (process.env.TABITOMO_REVIEW_DIR) await page.screenshot({ path: `${process.env.TABITOMO_REVIEW_DIR}/${tag}-${width}-${path}.png`, animations: 'disabled' });
        }
        await expect(page.getByRole('button', { name: translate, exact: true }).first()).toBeVisible();
        await page.getByRole('button', { name: settings, exact: true }).click();
        const sections = page.getByRole('dialog').getByRole('tab');
        await expect(sections).toHaveCount(5);
        for (const section of await sections.all()) {
          await section.click();
          await expect(section).toHaveAttribute('aria-selected', 'true');
          expect(await fits(page)).toBe(true);
          expect(await brokenWords(page)).toEqual([]);
        }
        await page.goto('/app');
        await page.locator('.tt-sample').first().click();
        await expect(page.locator('.tt-trip-head')).toBeVisible();
        expect(await fits(page)).toBe(true);
        expect(await brokenWords(page)).toEqual([]);
        if (process.env.TABITOMO_REVIEW_DIR) await page.screenshot({ path: `${process.env.TABITOMO_REVIEW_DIR}/${tag}-${width}-trip.png`, animations: 'disabled' });
        await page.locator('.tt-visit-edit').first().click();
        await expect(page.getByRole('dialog')).toBeVisible();
        expect(await brokenWords(page)).toEqual([]);
        if (process.env.TABITOMO_REVIEW_DIR) await page.screenshot({ path: `${process.env.TABITOMO_REVIEW_DIR}/${tag}-${width}-stop.png`, animations: 'disabled' });
        expect(errors).toEqual([]);
      });
    }
  });
}

test('the language picker applies at once, survives a reload and returns to the system language', async ({ page }) => {
  await page.goto('/app/translate');
  await page.getByRole('textbox', { name: 'Source text' }).fill('Keep this draft');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('combobox', { name: 'App language' }).selectOption('ja');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja-JP');
  await expect(page.getByRole('dialog', { name: '設定' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('textbox').first()).toHaveValue('Keep this draft');

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja-JP');
  await page.getByRole('button', { name: '設定', exact: true }).click();
  await page.locator('.language-picker select').first().selectOption('system');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  // The preference belongs to this device. It is not part of the AI settings.
  expect(await page.evaluate(() => localStorage.getItem('tabitomo_ai_settings') ?? '')).not.toContain('locale');
});

test('a missing catalog keeps the current language and explains why', async ({ page }) => {
  await page.route(/\/assets\/fr-[\w-]+\.js$/, route => route.abort());
  await page.goto('/app/translate');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('combobox', { name: 'App language' }).selectOption('fr');
  await expect(page.getByRole('alert')).toContainText('Could not load this language.');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
  await expect(page.getByRole('combobox', { name: 'App language' })).toHaveValue('system');
});

test('swapping languages before a result keeps the typed text', async ({ page }) => {
  await page.goto('/app/translate');
  const source = page.getByRole('textbox', { name: 'Source text' });
  await source.fill('Where is the station?');
  const from = page.getByRole('combobox', { name: 'Source language' });
  const before = await from.textContent();
  await page.getByRole('button', { name: 'Swap languages' }).click();
  await expect(from).not.toHaveText(before!);
  await expect(source).toHaveValue('Where is the station?');
});
