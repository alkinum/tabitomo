import { expect, test, type Page } from '@playwright/test';
import { handleGeo } from '../server/geoapify';

import { journal } from './journal';

test.use({ serviceWorkers: 'block' });
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
async function expand(page: Page) {
  if (await button(page, 'Route & maps').isVisible()) await button(page, 'Route & maps').click();
}

async function styles(page: Page, failOnce = false) {
  const styles: string[] = [];
  await page.route('https://tiles.openfreemap.org/**', async route => {
    styles.push(new URL(route.request().url()).pathname);
    if (failOnce && styles.length === 1) return route.abort();
    return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
      version: 8, sources: { roads: { type: 'geojson', data: { type: 'FeatureCollection', features: [] },
        attribution: 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap' } },
      layers: [{ id: 'background', type: 'background' }, { id: 'paths', type: 'line', source: 'roads' }],
    } });
  });
  return styles;
}

async function available(page: Page) {
  return page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'));
}

test('keyless day map loads on demand, recovers from a failed style and saves a repositioned pin', async ({ page }) => {
  const stylesSeen = await styles(page, true);
  await page.route('**/api/geo', route => route.fulfill({ json: { geoapify: false } }));
  await page.goto('/app');
  const webgl = await available(page);
  await page.locator('.tt-sample').first().click();
  await expand(page);
  expect(stylesSeen).toHaveLength(0);
  await expect(button(page, 'Check route')).toHaveCount(0);
  await button(page, 'Show map').click();
  await expect(page.getByText(/Map unavailable/)).toBeVisible();
  if (!webgl) {
    await button(page, 'Hide map').click();
    await button(page, 'Edit Yasaka Shrine').click();
    await expect(field(page, 'Map pin')).toBeEditable();
    return;
  }
  await button(page, 'Try again').click();
  await expect(page.locator('.tt-map .maplibregl-ctrl-attrib')).toContainText('OpenStreetMap');
  await expect(page.locator('.tt-number-pin')).toHaveCount(3);
  await button(page, 'Mark visited, Yasaka Shrine').click();
  await expect(button(page, 'Map pin Yasaka Shrine · Visited')).toHaveText('✓');
  await button(page, 'Mark not visited, Yasaka Shrine').click();
  await expect(button(page, 'Map pin Yasaka Shrine')).toHaveText('2');
  await button(page, 'Map pin Yasaka Shrine').click();
  await expect(field(page, 'Place name')).toHaveValue('Yasaka Shrine');
  await expect(button(page, 'Find pin')).toHaveCount(0);
  await button(page, 'Pick on map').click();
  await expect(button(page, 'Use this pin')).toBeEnabled();
  const choose = page.getByRole('region', { name: 'Choose map pin' });
  await choose.locator('canvas').click({ position: { x: 73, y: 110 } });
  await button(page, 'Use this pin').click();
  const pin = await field(page, 'Map pin').inputValue();
  expect(pin).not.toBe('35.00361, 135.77861');
  await button(page, 'Save stop').click();
  await page.reload();
  await button(page, 'Edit Yasaka Shrine').click();
  await expect(field(page, 'Map pin')).toHaveValue(pin);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test('a missing basemap never leaves editable pins on an empty canvas', async ({ page }) => {
  await page.route('**/api/geo', route => route.fulfill({ json: { geoapify: false } }));
  await page.route('https://tiles.openfreemap.org/**', route => {
    if (!route.request().url().includes('/styles/')) return route.abort();
    return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
      version: 8, sources: { atlas: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
      layers: [{ id: 'roads', type: 'line', source: 'atlas', 'source-layer': 'transportation' }],
    } });
  });
  await page.goto('/app');
  await page.locator('.tt-sample').first().click();
  await button(page, 'Edit Yasaka Shrine').click();
  await button(page, 'Pick on map').click();
  await expect(page.getByText(/Map unavailable/)).toBeVisible();
  await expect(button(page, 'Use this pin')).toBeDisabled();
  await button(page, 'Back to stop').click();
  await expect(field(page, 'Map pin')).toBeEditable();
  await expect(field(page, 'Map pin')).toHaveValue('35.00361, 135.77861');
});

test('an empty trip can start from the world without a geocoder or device fix', async ({ page }) => {
  await styles(page);
  await page.route('**/api/geo', route => route.fulfill({ contentType: 'text/html', body: '<html></html>' }));
  await page.goto('/app');
  const webgl = await available(page);
  await button(page, 'New trip').click();
  await field(page, 'Destination').fill('Oslo');
  await button(page, 'Create trip').click();
  await button(page, 'Add stop').click();
  await field(page, 'Place name').fill('Meeting point');
  await button(page, 'Pick on map').click();
  await expect(button(page, 'Use this pin')).toBeDisabled();
  if (webgl) {
    const canvas = page.locator('.tt-pinmap canvas');
    await canvas.click({ position: { x: 65, y: 96 } });
    await expect(button(page, 'Use this pin')).toBeDisabled();
    await canvas.click({ position: { x: 88, y: 105 } });
    await canvas.click({ position: { x: 75, y: 98 } });
    await expect(button(page, 'Use this pin')).toBeEnabled();
  }
  await button(page, 'Back to stop').click();
  await expect(field(page, 'Place name')).toHaveValue('Meeting point');
  await expect(field(page, 'Map pin')).toHaveValue('');
  await button(page, 'Add to day').click();
  await expect(button(page, 'Edit Meeting point')).toBeVisible();
});

const cafe = { name: 'Kamo Café', formatted: 'East street', lat: 35.0022, lon: 135.7808 };
const longDetour = { name: 'Gion Roasters', formatted: 'North street', lat: 35.0037, lon: 135.7842 };
const shrine = { name: 'Yasaka Shrine', formatted: 'Gion', lat: 35.00361, lon: 135.77861 };

async function service(page: Page) {
  const actions: string[] = [], tools: string[] = [];
  const send: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname === '/v1/mcp') {
      const { params, id } = JSON.parse(String(init!.body));
      tools.push(params.name);
      const structuredContent = params.name === 'search_places' ? { results: [longDetour, cafe] }
        : { sources_to_targets: params.arguments.targets.length === 3
          ? [[{ time: 360 }, { time: 540 }, { time: 960 }]] : [[{ time: 1140 }], [{ time: 600 }]] };
      return Response.json({ jsonrpc: '2.0', id, result: { structuredContent } });
    }
    if (url.pathname === '/v1/geocode/search') return Response.json({ results: [shrine] });
    if (url.pathname === '/v2/places') return Response.json({ features: [{ properties: cafe }, { properties: shrine }] });
    if (url.pathname === '/v1/routing') {
      const mode = url.searchParams.get('mode')!;
      if (mode === 'transit') return Response.json({ features: [] });
      const line = url.searchParams.get('waypoints')!.split('|').map(pair => pair.split(',').map(Number).reverse());
      const time = { drive: 360, bicycle: 540, walk: 1200, approximated_transit: 960 }[mode];
      return Response.json({ features: [{ geometry: { type: 'MultiLineString', coordinates: [line] },
        properties: { mode, time, distance: 1200, legs: [{ steps: [{ instruction: { text: 'Cross the footbridge' } }] }] } }] });
    }
    throw new Error('Unexpected provider path');
  };
  await page.route('**/api/geo', async route => {
    const req = route.request();
    const body = req.postData();
    if (body) actions.push(JSON.parse(body).action);
    expect(req.url()).not.toContain('fixture-key');
    expect(body || '').not.toMatch(/fixture-key|temple terrace|my private|34\.995.*note/);
    const call = new Request(req.url(), { method: req.method(), headers: await req.allHeaders(), body });
    const response = await handleGeo(call, 'fixture-key', send);
    const content = await response.text();
    expect(content).not.toContain('fixture-key');
    await route.fulfill({ contentType: 'application/json', status: response.status, body: content });
  });
  return { actions, tools };
}

test('Geoapify routes compare transit, keep manual durations and support confirmed geocoding', async ({ page }) => {
  const { actions } = await service(page);
  await styles(page);
  await page.goto('/app');
  await page.locator('.tt-sample').first().click();
  await expand(page);
  await button(page, 'Check route').click();
  const leg = button(page, /^Travel options to Yasaka Shrine,/);
  await expect(leg).toContainText('20 min est.');
  await expect(page.getByRole('link', { name: 'Geoapify' })).toBeVisible();
  await leg.click();
  await button(page, 'Compare travel times').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Drive · Fastest');
  await expect(dialog).toContainText('Approximate transit');
  await dialog.locator('summary').first().click();
  await expect(dialog.getByText('Cross the footbridge').first()).toBeVisible();
  await button(page, 'Enter travel time').click();
  await field(page, 'Travel (min)').fill('19');
  await button(page, 'Save travel time').click();
  await button(page, 'Check route').click();
  await expect(leg).toContainText('19 min manual');
  await expect(leg).toContainText('1.2 km');
  await button(page, 'Add stop').click();
  await field(page, 'Place name').fill('Yasaka');
  await button(page, 'Find pin').click();
  await dialog.getByRole('button', { name: /Yasaka Shrine/ }).click();
  await expect(field(page, 'Map pin')).toHaveValue('35.00361, 135.77861');
  await button(page, 'Add to day').click();
  const stored = await journal(page);
  expect(stored.trips[0].days[0].stops[3].source).toBe('geoapify');
  expect(JSON.stringify(stored)).not.toMatch(/instructions|Cross the footbridge|MultiLineString|fixture-key/);
  expect(actions.filter(a => a === 'route')).toHaveLength(8);
});

test('Guide selects a stop, computes walk and detour via MCP, then adds only the confirmed result', async ({ page }) => {
  const { actions, tools } = await service(page);
  await styles(page);
  const prompts: string[] = [];
  await page.route('http://127.0.0.1:11434/**', route => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization, Content-Type' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers, status: 204 });
    prompts.push(route.request().postData()!);
    return route.fulfill({ headers, json: { choices: [{ message: { content: 'A short walk.\nPLACES: ["Kamo Café", "Gion Roasters", "Fake"]' } }] } });
  });
  await page.goto('/app');
  await button(page, 'Settings').click();
  await button(page, 'Local server').click();
  await page.locator('#generalEndpoint').fill('http://127.0.0.1:11434/v1');
  await page.locator('#generalModel').fill('qwen3:4b');
  await button(page, 'Save Settings').click();
  await page.locator('.tt-sample').first().click();
  await button(page, 'More for Kiyomizu-dera').click();
  await page.getByRole('menuitem', { name: 'Ask guide', exact: true }).click();
  await field(page, 'Ask your guide').fill('Find a café on my way to the next stop, at most 5 extra minutes');
  await button(page, 'Ask guide').click();
  const answer = page.locator('.tt-reply');
  await expect(answer).toContainText('Kamo Café');
  await expect(answer).toContainText('9 min walk · +3 min');
  await expect(answer).not.toContainText('Fake');
  await expect(answer).not.toContainText('Gion Roasters');
  expect(prompts[0]).not.toContain('Gion Roasters');
  expect(prompts[0]).toContain('maxExtraWalkMinutes');
  expect(prompts[0]).toContain('extraWalkMinutes');
  expect(prompts[0]).not.toMatch(/34\.995|135\.78|temple terrace|East street/);
  expect(actions).toEqual(['nearby', 'walking']);
  expect(tools).toEqual(['search_places', 'calculate_route_matrix', 'calculate_route_matrix']);
  expect((await journal(page)).trips[0].days[0].stops).toHaveLength(3);
  if (await available(page)) {
    await answer.getByRole('button', { name: 'Show on map' }).click();
    await expect(button(page, 'Map pin Kamo Café')).toBeVisible();
    await answer.getByRole('button', { name: 'Show list' }).click();
  }
  await answer.getByRole('button', { name: 'Day 1' }).click();
  await expect(field(page, 'Map pin')).toHaveValue('35.0022, 135.7808');
  await expect(page.getByRole('combobox', { name: 'Add after', exact: true }).locator('option:checked')).toHaveText('1. Kiyomizu-dera');
  await button(page, 'Add to day').click();
  await expect.poll(async () => (await journal(page)).trips[0].days[0].stops.map((s: { name: string }) => s.name))
    .toEqual(['Kiyomizu-dera', 'Kamo Café', 'Yasaka Shrine', 'Nishiki Market']);
  await field(page, 'Search for places').fill('cafés');
  await button(page, 'Find places').click();
  await expect(page.locator('.tt-find')).toContainText('Yasaka Shrine');
  expect(tools).toHaveLength(3);
  if (await available(page)) {
    await page.locator('.tt-find').getByRole('button', { name: 'Show on map' }).click();
    await button(page, 'Map pin Yasaka Shrine').click();
    await expect(page.locator('.tt-find')).toContainText('2. Yasaka Shrine');
  }
});
