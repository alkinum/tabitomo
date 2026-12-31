import { test, expect } from '@playwright/test';
test.use({ serviceWorkers: 'block' });

test('automatic translation cannot send data before explicit permission, and refusal is respected', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('tabitomo_ai_settings', JSON.stringify({ generalAI: { endpoint: 'https://consent.example/v1', apiKey: 'synthetic-key', modelName: 'fixture' }, translation: { outputMode: 'plain' } })));
  let requests = 0;
  await page.route('https://consent.example/**', route => { requests++; return route.fulfill({ headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, json: { choices: [{ message: { content: 'Approved translation' } }] } }); });
  await page.goto('/app');
  const prompt = page.waitForEvent('dialog');
  await page.getByLabel('Source text').fill('Private phrase');
  const dialog = await prompt;
  expect(dialog.message()).toContain('https://consent.example');
  expect(dialog.message()).not.toContain('synthetic-key');
  expect(requests).toBe(0);
  await dialog.dismiss();
  await expect(page.getByText(/Data sharing was declined/)).toBeVisible();
  expect(requests).toBe(0);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Data', exact: true }).click();
  await page.getByRole('button', { name: 'Reset sharing permissions' }).click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  const approvedPrompt = page.waitForEvent('dialog');
  await page.getByLabel('Source text').fill('New private phrase');
  await (await approvedPrompt).accept();
  await expect(page.getByRole('region', { name: 'Translation', exact: true })).toContainText('Approved translation');
  expect(requests).toBe(1);
});
