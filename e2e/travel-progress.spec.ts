import { expect, test, type Page } from '@playwright/test';
import { journal } from './journal';

test.use({ serviceWorkers: 'block', timezoneId: 'Asia/Tokyo' });

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const navigate = (page: Page, destination: string) => page.getByRole('link', { name: 'Navigate to ' + destination, exact: true });
const progress = (page: Page) => page.getByRole('region', { name: 'Day progress' });
const stopAction = async (page: Page, name: string, action: string) => {
  await button(page, 'More for ' + name).click();
  await page.getByRole('menuitem', { name: action, exact: true }).click();
};

// A repeatable public origin distinct from all three sample pins.
const market = { latitude: 35.00488, longitude: 135.76604, accuracy: 8 };
const garden = { latitude: 34.99518, longitude: 135.7851, accuracy: 12 };
declare global {
  interface Window {
    testLocation: { point: typeof market; deny?: boolean; reads: number; active: number[] };
  }
}
async function setup(page: Page, width: number, geo = false) {
  const queries: Record<string, unknown>[] = [];
  await page.clock.install({ time: new Date('2028-02-29T11:40:00+09:00') });
  await page.setViewportSize({ width, height: width === 320 ? 720 : 844 });
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: width === 320 ? 'dark' : 'light' });
  await page.route('**/api/geo', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { geoapify: geo } });
    const query = route.request().postDataJSON();
    queries.push(query);
    if (query.action === 'route') return route.fulfill({ json: { meters: 700, seconds: 11 * 60, line: [] } });
    if (query.action === 'nearby') return route.fulfill({ json: [
      { name: 'Kiyomizu-dera', coordinate: garden },
      { name: 'Nearby Soba', coordinate: { latitude: 34.996, longitude: 135.7851 }, address: 'Temple lane' },
    ] });
    return route.abort();
  });
  await page.addInitScript(({ point }) => {
    const state = window.testLocation = { point, deny: false, reads: 0, active: [] as number[] };
    Object.defineProperty(navigator, 'geolocation', { value: {
      watchPosition(success: (data: unknown) => void, fail: () => void) {
        const id = ++state.reads;
        state.active.push(id);
        setTimeout(() => {
          if (!state.active.includes(id)) return;
          if (state.deny) fail();
          else success({ coords: state.point, timestamp: Date.now() });
        }, 5);
        return id;
      },
      clearWatch(id: number) { state.active = state.active.filter(v => v !== id); },
    } });
  }, { point: market });
  await page.goto('/app');
  await page.getByRole('button', { name: /^Try Kyoto / }).click();
  await expect(navigate(page, 'Kiyomizu-dera')).toBeVisible();
  return queries;
}

test('time and foreground proximity follow the trip, never writing GPS or reordering without a tap', async ({ page }) => {
  const queries = await setup(page, 320);
  const readings = () => page.evaluate(() => window.testLocation.reads);
  const add = (await button(page, 'Add stop').boundingBox())!;
  expect(Math.min(add.width, add.height)).toBeGreaterThanOrEqual(44);
  const header = (await page.locator('.tt-trip-head').boundingBox())!;
  expect(add.x + add.width).toBeLessThanOrEqual(header.x + header.width + 0.5);
  expect(await readings()).toBe(0);
  await button(page, 'Use location').click();
  await expect(progress(page)).toContainText('20 m direct');
  const url = new URL((await navigate(page, 'Nishiki Market').getAttribute('href'))!);
  expect(url.searchParams.get('mode')).toBe('walking');
  expect(url.searchParams.get('destination')).toBe('35.00503, 135.76614');
  expect(url.searchParams.has('source')).toBe(false);
  expect(url.searchParams.get('start')).toBe('3');
  await expect(page.locator('.tt-stop').first()).toContainText('Kiyomizu-dera');
  expect(await page.evaluate(() => window.testLocation.active)).toEqual([]);
  await button(page, 'Make next stop').click();
  await expect(page.locator('.tt-stop').first()).toContainText('Nishiki Market');
  await expect(progress(page)).toContainText('Almost there');
  await button(page, 'Mark visited, Nishiki Market').click();
  await expect(progress(page)).toContainText('1 visited · 2 left');
  await expect(navigate(page, 'Nishiki Market')).toHaveCount(0);
  await page.evaluate(point => { window.testLocation.point = point; }, garden);
  await page.clock.fastForward(26000);
  await expect(progress(page)).toContainText('Almost there');
  await expect(navigate(page, 'Kiyomizu-dera')).toBeVisible();
  await button(page, 'Edit Yasaka Shrine').click();
  const covered = await readings();
  await page.clock.fastForward(60000);
  expect(await readings()).toBe(covered);
  await page.getByLabel('Fixed time', { exact: true }).fill('12:00');
  await page.getByRole('combobox', { name: 'Arrive by', exact: true }).selectOption('transit');
  await button(page, 'Save stop').click();
  await expect(progress(page)).toContainText('Fixed 12:00 · in 19 min');
  await expect(navigate(page, 'Yasaka Shrine')).toHaveAttribute('href', /mode=transit$/);
  await expect(navigate(page, 'Kiyomizu-dera')).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  const paused = await readings();
  await page.clock.fastForward(61000);
  expect(await readings()).toBe(paused);
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await expect(progress(page)).toContainText('in 18 min');
  await expect.poll(readings).toBeGreaterThan(paused);
  await button(page, 'Stop using location').click();
  const stopped = await readings();
  await page.clock.fastForward(65000);
  expect(await readings()).toBe(stopped);
  expect(queries).toEqual([]);
  expect(JSON.stringify(await journal(page))).not.toMatch(/35\.00488|135\.7851|34\.99518|accuracy|tracking/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.reload();
  await expect(button(page, 'Use location')).toBeVisible();
  await expect(button(page, 'Mark not visited, Nishiki Market')).toBeVisible();
  expect(await readings()).toBe(0);
});

test('only requested ETA and nearby queries use the temporary origin and a proposed lunch requires explicit insertion', async ({ page }) => {
  const queries = await setup(page, 390, true);
  await page.evaluate(point => { window.testLocation.point = point; }, garden);
  await button(page, 'Use location').click();
  await expect(progress(page)).toContainText('Almost there');
  expect(queries).toEqual([]);
  await button(page, 'Check ETA').click();
  await expect(progress(page)).toContainText('11 min est.');
  await button(page, 'Restaurants nearby').click();
  await expect(navigate(page, 'Nearby Soba')).toBeVisible();
  expect(queries).toEqual([
    { action: 'route', from: { latitude: garden.latitude, longitude: garden.longitude }, to: { latitude: 34.995, longitude: 135.785 }, mode: 'walking' },
    { action: 'nearby', category: 'restaurant', area: '', center: { latitude: garden.latitude, longitude: garden.longitude }, source: 'manual' },
  ]);
  await expect(progress(page)).toContainText('Geoapify');
  expect(JSON.stringify(await journal(page))).not.toContain('Nearby Soba');
  await progress(page).getByRole('button', { name: 'Add to day' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Place name')).toHaveValue('Nearby Soba');
  await expect(dialog.getByRole('combobox', { name: 'Add after', exact: true })).toHaveValue('#first');
  await expect(dialog.getByLabel('Stay (min)')).toHaveValue('45');
  await dialog.getByRole('button', { name: 'Add to day' }).click();
  await expect(navigate(page, 'Nearby Soba')).toBeVisible();
  await expect(page.locator('.tt-stop').first()).toContainText('Nearby Soba');
  await expect(progress(page)).not.toContainText('11 min est.');
  await page.getByRole('link', { name: 'Guide', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Guide', exact: true })).toBeVisible();
  const count = await page.evaluate(() => window.testLocation.reads);
  await page.clock.fastForward(90000);
  expect(await page.evaluate(() => window.testLocation.reads)).toBe(count);
  await page.getByRole('link', { name: 'Plan', exact: true }).click();
  await expect(button(page, 'Use location')).toBeVisible();
  expect(JSON.stringify(await journal(page))).not.toContain('34.99518');
});

test('visited and skipped history is reversible across edits, days, reload and an empty route', async ({ page }) => {
  await setup(page, 390);
  await button(page, 'Mark visited, Kiyomizu-dera').click();
  await stopAction(page, 'Yasaka Shrine', 'Skip stop');
  await expect(navigate(page, 'Nishiki Market')).toBeVisible();
  await expect(button(page, 'Edit Yasaka Shrine')).toHaveCount(0);
  await expect(progress(page)).toContainText('1 visited · 1 left · 1 skipped');
  await button(page, 'Route & maps').click();
  const url = new URL((await page.getByRole('link', { name: 'Remaining stops in Maps' }).getAttribute('href'))!);
  expect(url.searchParams.get('destination')).toBe('35.00503, 135.76614');
  expect(url.searchParams.has('source')).toBe(false);
  expect(url.searchParams.has('waypoint')).toBe(false);
  await page.reload();
  await expect(button(page, 'Restore Yasaka Shrine')).toBeVisible();
  await expect(button(page, 'Edit Kiyomizu-dera')).toHaveAccessibleDescription(/Visited 11:40/);
  await button(page, 'Mark visited, Nishiki Market').click();
  await expect(progress(page)).toContainText('2 visited · 0 left · 1 skipped');
  await expect(progress(page).getByRole('link')).toHaveCount(0);
  await button(page, 'Restore Yasaka Shrine').click();
  await expect(navigate(page, 'Yasaka Shrine')).toBeVisible();
  await button(page, 'Edit Yasaka Shrine').click();
  await page.getByRole('combobox', { name: 'Move after', exact: true }).selectOption('#first');
  await button(page, 'Save stop').click();
  await expect(page.locator('.tt-stop').first()).toContainText('Yasaka Shrine');
  await page.getByRole('button', { name: /^Edit trip,/ }).click();
  await page.getByLabel('Days', { exact: true }).fill('2');
  await button(page, 'Save trip').click();
  await button(page, 'Edit Nishiki Market').click();
  await page.getByRole('combobox', { name: 'Day', exact: true }).selectOption('1');
  await page.getByLabel('Place name', { exact: true }).fill('Nishiki stalls');
  await button(page, 'Save stop').click();
  await expect(button(page, 'Mark not visited, Nishiki stalls')).toBeVisible();
  await expect(button(page, 'Edit Nishiki stalls')).toHaveAccessibleDescription(/Visited Feb 29, 2028.*11:40/);
  await button(page, 'Mark not visited, Nishiki stalls').click();
  await expect(button(page, 'Mark visited, Nishiki stalls')).toBeVisible();
  await expect(button(page, 'Use location')).toHaveCount(0);
  await stopAction(page, 'Nishiki stalls', 'Skip stop');
  await expect(progress(page)).toContainText('0 left · 1 skipped');
  await expect(page.locator('.tt-stop')).toHaveCount(0);
  await button(page, 'Restore Nishiki stalls').click();
  await button(page, 'Today').click();
  await expect(navigate(page, 'Yasaka Shrine')).toBeVisible();
  await expect(button(page, 'Mark not visited, Kiyomizu-dera')).toBeVisible();
});

test('a denied or coarse position never prompts repeatedly, suggests a false arrival or blocks a manual trip', async ({ page }) => {
  const queries = await setup(page, 390, true);
  await page.evaluate(() => { window.testLocation.deny = true; });
  await button(page, 'Use location').click();
  await expect(progress(page)).toContainText('Location unavailable');
  await page.clock.fastForward(70000);
  expect(await page.evaluate(() => window.testLocation.reads)).toBe(1);
  await page.evaluate(() => {
    window.testLocation.deny = false;
    window.testLocation.point.accuracy = 2000;
  });
  await button(page, 'Use location').click();
  await expect(progress(page)).toContainText('Location is too approximate');
  await expect(navigate(page, 'Nishiki Market')).toHaveCount(0);
  await expect(navigate(page, 'Kiyomizu-dera')).toBeVisible();
  await button(page, 'Mark visited, Kiyomizu-dera').click();
  await expect(navigate(page, 'Yasaka Shrine')).toBeVisible();
  expect(queries).toEqual([]);
});

test('a later departure previews arrival conflicts before applying, with a reversible local checkpoint', async ({ page }) => {
  await setup(page, 320);
  await button(page, 'Edit Nishiki Market').click();
  await page.getByLabel('Fixed time', { exact: true }).fill('12:30');
  await button(page, 'Save stop').click();
  await button(page, 'Mark visited, Kiyomizu-dera').click();
  await button(page, 'Adjust times').click();
  const dialog = page.getByRole('dialog');
  const time = dialog.getByLabel('Depart at', { exact: true });
  await expect(time).toHaveValue('11:40');
  await time.fill('12:15');
  await expect(dialog).toContainText('10:30 → 12:15');
  await expect(dialog).toContainText('30 min late for 12:30');
  await expect(dialog).toContainText('Earliest arrivals exclude missing travel times.');
  expect((await journal(page)).trips[0].days[0].stops[0].departAt).toBeUndefined();
  await button(page, 'Update times').click();
  await expect(page.locator('.tt-facts')).toContainText('Depart12:15');
  await expect(button(page, 'Edit Yasaka Shrine')).toHaveAccessibleDescription(/12:15.*Until 13:00/);
  await expect(button(page, 'Edit Nishiki Market')).toHaveAccessibleDescription(/30 min late for 12:30/);
  await page.reload();
  await expect(button(page, 'Edit Kiyomizu-dera')).toHaveAccessibleDescription(/Visited 11:40.*Depart 12:15/);
  await button(page, 'Adjust times').click();
  await expect(time).toHaveValue('12:15');
  await button(page, 'Restore planned departure').click();
  await expect(dialog).toContainText('12:15 → 10:30');
  await button(page, 'Update times').click();
  await expect(page.locator('.tt-facts')).toContainText('Start09:00');
  await expect(button(page, 'Edit Yasaka Shrine')).toHaveAccessibleDescription(/10:30.*Until 11:15/);
  await expect(button(page, 'Edit Kiyomizu-dera')).toHaveAccessibleDescription(/Visited 11:40$/);
});

test('manual departures follow the chosen date and Now samples the new day after midnight', async ({ page }) => {
  await setup(page, 320);
  await page.clock.setSystemTime(new Date('2028-02-29T23:55:00+09:00'));
  await button(page, 'Mark visited, Kiyomizu-dera').click();
  await button(page, 'Adjust times').click();
  const dialog = page.getByRole('dialog');
  const time = dialog.getByLabel('Depart at', { exact: true });
  const date = dialog.getByRole('combobox', { name: 'Departure date', exact: true });
  await expect(time).toHaveValue('23:55');
  await expect(date).toHaveValue('0');
  await expect(date).toContainText('Feb 29');
  await expect(date).toContainText('Mar 1');
  await time.fill('00:12');
  await date.selectOption('1');
  await expect(dialog).toContainText('10:30 → 00:12 +1');
  await date.selectOption('0');
  await page.clock.setSystemTime(new Date('2028-03-01T00:07:00+09:00'));
  await button(page, 'Now').click();
  await expect(time).toHaveValue('00:07');
  await expect(date).toHaveValue('1');
  await expect(dialog).toContainText('10:30 → 00:07 +1');
  await button(page, 'Update times').click();
  await expect(button(page, 'Edit Yasaka Shrine')).toHaveAccessibleDescription(/00:07 \+1/);
  await expect(navigate(page, 'Yasaka Shrine')).toBeVisible();
  await page.reload();
  await expect(button(page, 'Edit Kiyomizu-dera')).toHaveAccessibleDescription(/Visited 23:55.*Depart 00:07 \+1/);
  expect((await journal(page)).trips[0].days[0].stops[0].departAt).toBe(1447);
  await button(page, 'Adjust times').click();
  await expect(date).toHaveValue('1');
  await button(page, 'Restore planned departure').click();
  await button(page, 'Update times').click();
  await expect(navigate(page, 'Yasaka Shrine')).toHaveCount(0);
  await expect(button(page, 'Use location')).toHaveCount(0);
  await button(page, 'Adjust times').click();
  await expect(date).toHaveValue('1');
  await expect(time).toHaveValue('00:07');
});

test('a browser location fix activates proximity without overriding the Geolocation API', async ({ page, context, browserName }) => {
  // Playwright's Firefox driver postdates the injected fix by 24 hours.
  // Align the test's wall clock without accepting future locations in the app.
  if (browserName === 'firefox') await page.clock.install({ time: new Date(Date.now() + 86400000) });
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation(market);
  await page.route('**/api/geo', route => route.fulfill({ json: { geoapify: false } }));
  await page.goto('/app');
  await page.getByRole('button', { name: /^Try Kyoto / }).click();
  await button(page, 'Use location').click();
  await expect(navigate(page, 'Nishiki Market')).toBeVisible();
  await expect(progress(page)).toContainText('20 m direct');
  await button(page, 'Stop using location').click();
  await expect(navigate(page, 'Nishiki Market')).toHaveCount(0);
  await expect(navigate(page, 'Kiyomizu-dera')).toBeVisible();
});

test('changing the local clock updates Today without moving the selected day or waking location', async ({ page }) => {
  await setup(page, 390);
  await page.getByRole('button', { name: /^Edit trip,/ }).click();
  await page.getByLabel('Days', { exact: true }).fill('2');
  await button(page, 'Save trip').click();
  const first = page.getByRole('button', { name: /^Day 1/ });
  const second = page.getByRole('button', { name: /^Day 2/ });
  await expect(first).toContainText('Today');
  await page.clock.fastForward(120000);
  await page.clock.setSystemTime(new Date('2028-03-01T00:10:00+09:00'));
  await page.clock.fastForward(65000);
  await expect(second).toContainText('Today');
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Today')).toBeVisible();
  await expect(navigate(page, 'Kiyomizu-dera')).toHaveCount(0);
  await page.clock.setSystemTime(new Date('2028-02-29T16:55:00+09:00'));
  await page.clock.fastForward(65000);
  await expect(first).toContainText('Today');
  await expect(button(page, 'Today')).toHaveCount(0);
  await expect(navigate(page, 'Kiyomizu-dera')).toBeVisible();
  expect(await page.evaluate(() => window.testLocation.reads)).toBe(0);
});
