import { test, expect } from '@playwright/test';
test.use({ serviceWorkers: 'block' });

test('a configured provider works without a separate confirmation or ambient credentials', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('tabitomo_ai_settings', JSON.stringify({
    generalAI: { endpoint: 'https://consent.example/v1', apiKey: 'synthetic-key', modelName: 'fixture' },
    translation: { outputMode: 'plain' },
  })));
  let requests = 0;
  let dialogs = 0;
  page.on('dialog', async d => { dialogs++; await d.dismiss(); });
  await page.route('https://consent.example/**', route => {
    requests++;
    expect(route.request().headers().cookie).toBeUndefined();
    return route.fulfill({ headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      json: { choices: [{ message: { content: 'A translation' } }] } });
  });
  await page.goto('/app/translate');
  await page.getByLabel('Source text').fill('Test phrase');
  await expect(page.getByRole('region', { name: 'Translation', exact: true })).toContainText('A translation');
  expect(requests).toBe(1);
  expect(dialogs).toBe(0);
});
