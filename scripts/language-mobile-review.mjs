import { expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const LANGUAGES = [
  { tag: 'zh-CN', html: 'zh', tabs: ['行程', '向导', '会话', '翻译'], settings: '设置' },
  { tag: 'zh-TW', html: 'zh-Hant', tabs: ['行程', '嚮導', '會話', '翻譯'], settings: '設定' },
  { tag: 'ja-JP', html: 'ja', tabs: ['プラン', 'ガイド', 'フレーズ', '翻訳'], settings: '設定' },
  { tag: 'ko-KR', html: 'ko', tabs: ['일정', '가이드', '회화', '번역'], settings: '설정' },
  { tag: 'fr-FR', html: 'fr', tabs: ['Programme', 'Guide', 'Phrases', 'Traduire'], settings: 'Réglages' },
  { tag: 'es-ES', html: 'es', tabs: ['Plan', 'Guía', 'Frases', 'Traducir'], settings: 'Ajustes' },
];

/** Opens the Expo app with each system language, then changes it inside the app.
 * @param {import('@playwright/test').Browser} browser
 * @param {string} url
 * @param {string} screenshots */
export async function reviewMobileLanguages(browser, url, screenshots) {
  await mkdir(screenshots, { recursive: true });
  for (const { tag, html, tabs, settings } of LANGUAGES) {
    const context = await browser.newContext({ locale: tag, viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url, { waitUntil: 'networkidle' });
    await expect(page.locator('html')).toHaveAttribute('lang', html);
    for (const [width, height] of [[390, 844], [320, 720]]) {
      await page.setViewportSize({ width, height });
      for (const [index, name] of tabs.entries()) {
        const tab = page.getByRole('tab', { name, exact: true });
        await tab.click();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${tag} ${name} at ${width}`).toBe(true);
        await page.screenshot({ path: path.join(screenshots, `${tag}-${width}-${index}.png`), animations: 'disabled' });
      }
      await page.getByRole('button', { name: settings, exact: true }).click();
      await page.getByRole('tablist').last().waitFor({ state: 'visible' });
      // The sheet slides in. Wait until it covers the workspace.
      await expect(page.locator('[aria-expanded]').filter({ hasText: /システム|系统|系統|시스템|syst|sistema/i }).first()).toBeInViewport({ ratio: 1 });
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(screenshots, `${tag}-${width}-settings.png`), animations: 'disabled' });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (width === 390) {
        await page.reload({ waitUntil: 'networkidle' });
        continue;
      }
      // Choosing a language applies behind the open sheet and is kept for this device.
      await page.locator('[aria-expanded]').filter({ hasText: /システム|系统|系統|시스템|syst|sistema/i }).first().click();
      await page.getByRole('button', { name: 'English', exact: true }).click();
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.getByRole('button', { name: 'App language', exact: true })).toBeVisible();
      await page.reload({ waitUntil: 'networkidle' });
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.getByRole('tab', { name: 'Plan', exact: true })).toBeVisible();
    }
    expect(errors).toEqual([]);
    await context.close();
  }
}
