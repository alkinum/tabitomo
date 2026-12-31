import { expect, test, type Page } from '@playwright/test';
import { journal } from './journal';

test.use({ serviceWorkers: 'block', timezoneId: 'Asia/Tokyo' });

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const dialog = (page: Page) => page.getByRole('dialog');
const field = (page: Page, name: string) => name.endsWith('note') || name.endsWith('notes')
  ? dialog(page).getByRole('textbox', { name, exact: true }) : dialog(page).getByLabel(name, { exact: true });
const choose = (page: Page, name: string, value: string) => dialog(page).getByRole('combobox', { name, exact: true }).selectOption(value);
const history = (page: Page) => button(page, 'Travel history').click();

async function start(page: Page, width = 390) {
  await page.clock.install({ time: new Date('2028-04-09T11:40:00+09:00') });
  await page.setViewportSize({ width, height: width < 365 ? 720 : 844 });
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: width === 320 ? 'dark' : 'light' });
  await page.route('**/api/geo', route => route.fulfill({ json: { geoapify: false } }));
  await page.goto('/app');
  await expect(button(page, 'New trip')).toBeVisible();
}

test('a completed New Year trip appears in both months, opens the matching day and keeps a backdated visit', async ({ page }) => {
  await start(page, 320);
  await history(page);
  await button(page, 'Record trip').click();
  await field(page, 'Destination').fill('Kyoto');
  await field(page, 'First day').fill('2027-12-31');
  await field(page, 'Days').fill('3');
  await field(page, 'Trip notes').fill('Lantern festival');
  await button(page, 'Save trip').click();
  await expect(page.locator('.tt-trip-dates')).toContainText('Completed');
  await expect(page.locator('.tt-memory')).toContainText('Lantern festival');
  await history(page);
  await choose(page, 'Year', '2027');
  await choose(page, 'Month', '12');
  await expect(dialog(page)).toContainText('December 2027');
  await choose(page, 'Year', '2028');
  await expect(dialog(page)).toContainText('No matches');
  await choose(page, 'Month', '01');
  await expect(dialog(page)).toContainText('January 2028');
  await field(page, 'Search history').fill('lantern');
  await dialog(page).getByRole('button', { name: /Kyoto/ }).click();
  await expect(button(page, /^Day 2/)).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Add stop').click();
  await field(page, 'Place name').fill('Shrine');
  await button(page, 'Add to day').click();
  await button(page, 'Mark visited, Shrine').click();
  await expect(field(page, 'Visit date')).toHaveValue('2028-01-01');
  await field(page, 'Visit time').fill('09:30');
  await field(page, 'Visit note').fill('Morning bell');
  await button(page, 'Save visit').click();
  await expect(button(page, 'Edit visit, Shrine')).toBeVisible();
  await expect(page.locator('.tt-memory')).toContainText('Completed · 1 visited');
  await expect(page.locator('.tt-memory')).not.toContainText('left');
  await button(page, 'Edit visit, Shrine').click();
  await expect(field(page, 'Visit note')).toHaveValue('Morning bell');
  await button(page, 'Close').click();
  await expect(button(page, 'Use location')).toHaveCount(0);
  await page.reload();
  await history(page);
  await button(page, 'Footprints').click();
  await expect(dialog(page)).toContainText('1 footprint');
  await expect(dialog(page)).toContainText('Morning bell');
  await choose(page, 'Year', '2028');
  await choose(page, 'Month', '01');
  await dialog(page).getByRole('button', { name: /Shrine/ }).click();
  await field(page, 'Visit date').fill('2028-02-29');
  await button(page, 'Save visit').click();
  await expect(dialog(page)).toContainText('No matches');
  await choose(page, 'Month', '02');
  await expect(dialog(page)).toContainText('February 2028');
  await dialog(page).getByRole('button', { name: /Shrine/ }).click();
  await button(page, 'Open trip day').click();
  await expect(button(page, /^Day 2/)).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Edit Shrine')).toHaveAccessibleDescription(/Visited Feb 29, 2028.*09:30/);
  await button(page, 'More for Shrine').click();
  await page.getByRole('menuitem', { name: 'Edit visit' }).click();
  await button(page, 'Delete visit').click();
  await button(page, 'Yes, delete').click();
  await expect(button(page, 'Mark visited, Shrine')).toBeVisible();
  await history(page);
  await button(page, 'Footprints').click();
  await expect(dialog(page)).toContainText('0 footprints');
  await expect(dialog(page)).not.toContainText('Morning bell');
});

test('standalone footprints allow an unknown time, map pins, notes and safe refusal of future visits', async ({ page }) => {
  await start(page);
  await history(page);
  await button(page, 'Footprints').click();
  await button(page, 'Add footprint').click();
  await field(page, 'Place name').fill('Nishiki Market');
  await field(page, 'City or area').fill('Kyoto');
  await field(page, 'Visit date').fill('2029-01-01');
  await button(page, 'Save footprint').click();
  await expect(dialog(page)).toBeVisible();
  await field(page, 'Visit date').fill('2025-06-09');
  await field(page, 'Visit time').fill('');
  await field(page, 'Visit note').fill('Try the pickles');
  await field(page, 'Map pin').fill('35.00503, 135.76614');
  await button(page, 'Save footprint').click();
  await expect(dialog(page)).toContainText('June 2025');
  await expect(dialog(page)).toContainText('1 footprint');
  expect((await journal(page)).footprints[0].time).toBeUndefined();
  await page.reload();
  await history(page);
  await button(page, 'Footprints').click();
  await field(page, 'Search history').fill('pIcKleS');
  await expect(dialog(page)).toContainText('Nishiki Market');
  await field(page, 'Search history').fill('Osaka');
  await expect(dialog(page)).toContainText('0 footprints');
  await button(page, 'Reset').click();
  await expect(button(page, /^Show map/)).toBeVisible();
  await dialog(page).getByRole('button', { name: /Nishiki Market/ }).click();
  await expect(field(page, 'City or area')).toHaveValue('Kyoto');
  await expect(field(page, 'Map pin')).toHaveValue('35.00503, 135.76614');
  await field(page, 'Visit note').fill('Not saved');
  await button(page, 'Back').click();
  await expect(dialog(page)).toContainText('Try the pickles');
  await dialog(page).getByRole('button', { name: /Nishiki Market/ }).click();
  await button(page, 'Delete footprint').click();
  await button(page, 'Keep').click();
  await button(page, 'Delete footprint').click();
  await button(page, 'Yes, delete').click();
  await expect(dialog(page)).toContainText('0 footprints');
  expect((await journal(page)).footprints).toEqual([]);
  await button(page, 'Close').click();
  await expect(button(page, 'New trip')).toBeVisible();
});

test('footprints come only from actual visits and the footprint map opens the visited stop', async ({ page }) => {
  await start(page, 900);
  await page.route('https://tiles.openfreemap.org/**', route => route.fulfill({ headers: { 'access-control-allow-origin': '*' },
    json: { version: 8, sources: {}, layers: [{ type: 'background', id: 'background' }] } }));
  await button(page, /^Try Kyoto/).click();
  await history(page);
  await button(page, 'Footprints').click();
  await expect(dialog(page)).toContainText('0 footprints');
  await button(page, 'Close').click();
  await button(page, 'Mark visited, Kiyomizu-dera').click();
  await history(page);
  await button(page, 'Footprints').click();
  await expect(dialog(page)).toContainText('1 footprint');
  await button(page, /^Show map/).click();
  const map = page.getByRole('region', { name: 'Footprint map' });
  await expect(map).toBeVisible();
  if (await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))) {
    await map.getByRole('button', { name: 'Map pin Kiyomizu-dera' }).click();
    await expect(field(page, 'Visit date')).toHaveValue('2028-04-09');
    await button(page, 'Back').click();
  }
  await button(page, 'Close').click();
  await button(page, 'Mark not visited, Kiyomizu-dera').click();
  await history(page);
  await button(page, 'Footprints').click();
  await expect(dialog(page)).toContainText('0 footprints');
});

test('footprint pins never overwrite a manual correction or persist without an explicit save', async ({ page }) => {
  await page.addInitScript(() => {
    let deliver: ((value: unknown) => void) | undefined;
    Object.defineProperty(navigator, 'geolocation', { value: {
      watchPosition(accept: (value: unknown) => void) { deliver = accept; return 5; },
      clearWatch() { document.body.dataset.released = 'yes'; },
    } });
    window.addEventListener('mock-fix', () => deliver?.({
      coords: { latitude: 35.0023456, longitude: 135.7, accuracy: 10 }, timestamp: Date.now(),
    }));
  });
  await start(page);
  await history(page);
  await button(page, 'Footprints').click();
  await button(page, 'Add footprint').click();
  await field(page, 'Place name').fill('Cafe');
  await button(page, 'Use my location').click();
  await expect(button(page, 'Save footprint')).toBeDisabled();
  await field(page, 'Map pin').fill('1, 2');
  await expect(page.locator('body')).toHaveAttribute('data-released', 'yes');
  await page.evaluate(() => window.dispatchEvent(new Event('mock-fix')));
  await expect(field(page, 'Map pin')).toHaveValue('1, 2');
  await expect(button(page, 'Save footprint')).toBeEnabled();
  await button(page, 'Use my location').click();
  await page.evaluate(() => window.dispatchEvent(new Event('mock-fix')));
  await expect(field(page, 'Map pin')).toHaveValue('35.002346, 135.7');
  await button(page, 'Back').click();
  await expect(dialog(page)).toContainText('0 footprints');
  expect(JSON.stringify(await journal(page))).not.toContain('135.7');
});
