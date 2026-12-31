import { createServer, request, type ServerResponse } from 'node:http';
import { once } from 'node:events';
import { test, expect, type Page } from '@playwright/test';

import { journal } from './journal';

test.use({ serviceWorkers: 'block' });
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const tab = (page: Page, name: string) => page.getByRole('link', { name, exact: true });
const stopAction = async (page: Page, stop: string, name: string) => {
  await button(page, 'More for ' + stop).click();
  await page.getByRole('menuitem', { name, exact: true }).click();
};
const addStop = async (page: Page, name: string, pin: string) => {
  await button(page, 'Add stop').click();
  await field(page, 'Place name').fill(name);
  await field(page, 'Map pin').fill(pin);
  await button(page, 'Add to day').click();
};
const fit = (page: Page) => expect.poll(() => page.evaluate(() =>
  Math.max(document.documentElement.scrollWidth - innerWidth, ...Array.from(document.querySelectorAll('.tt-scroll'))
    .map(element => element.scrollWidth - element.clientWidth)))).toBeLessThanOrEqual(1);

for (const width of [320, 390, 1360]) {
  test('manual days, transport, conflicts and persistence at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 720 : 844 });
    await page.emulateMedia({ colorScheme: width === 320 ? 'dark' : 'light', reducedMotion: 'reduce' });
    const requests: string[] = [];
    page.on('request', req => {
      if (['fetch', 'xhr'].includes(req.resourceType()) && !req.url().includes('127.0.0.1:')) requests.push(req.url());
    });
    await page.goto('/app');
    await button(page, 'New trip').click();
    await field(page, 'Destination').fill('Kyoto');
    await field(page, 'Days').fill('2');
    await field(page, 'First day').fill('2028-02-29');
    await page.getByRole('combobox', { name: 'Local language', exact: true }).selectOption('ja');
    await fit(page);
    await button(page, 'Create trip').click();
    await expect(button(page, /^Day 1 .*Feb 29 · 0 stops$/)).toHaveAttribute('aria-pressed', 'true');
    await addStop(page, 'Hotel', '35, 135.762');
    await stopAction(page, 'Hotel', 'Directions');
    const transit = await page.getByRole('link', { name: 'Transit from here' }).getAttribute('href');
    const url = new URL(transit!);
    expect(url.pathname).toBe('/directions');
    expect(url.searchParams.has('source')).toBeFalsy();
    expect(url.searchParams.get('mode')).toBe('transit');
    expect(url.searchParams.get('destination')).toMatch(/^35(?:\.0+)?,\s*135\.7620*$/);
    await expect(page.getByRole('link', { name: / from here$/ })).toHaveCount(4);
    await expect(button(page, 'Enter travel time')).toHaveCount(0);
    await fit(page);
    await button(page, 'Close').click();
    await addStop(page, 'Market', '35.00503, 135.76614');
    await button(page, /^Travel options to Market, /).click();
    const dialog = page.getByRole('dialog');
    const links = dialog.getByRole('link', { name: 'Maps' });
    await expect(links).toHaveCount(4);
    const options = (await links.evaluateAll(elements => elements.map(l => (l as HTMLAnchorElement).href))).map(href => new URL(href));
    expect(options.map(url => url.searchParams.get('mode'))).toEqual(['walking', 'driving', 'transit', 'cycling']);
    expect(options.every(url => url.host === 'maps.apple.com' && url.pathname === '/directions')).toBeTruthy();
    await fit(page);
    await button(page, 'Enter travel time').click();
    await page.getByRole('combobox', { name: 'Travel mode', exact: true }).selectOption('transit');
    await field(page, 'Travel (min)').fill('23');
    await button(page, 'Save travel time').click();
    await expect(page.getByText(/23 min manual/)).toBeVisible();
    await button(page, 'Edit Market').click();
    await field(page, 'Fixed time').fill('10:15');
    await button(page, 'Save stop').click();
    await expect(page.getByText('8 min late for 10:15')).toBeVisible();
    await page.reload();
    await expect(page.getByText('8 min late for 10:15')).toBeVisible();
    await expect(button(page, /^Travel options to Market, /)).toContainText('Transit');
    await button(page, 'Edit Market').click();
    await page.getByRole('combobox', { name: 'Day', exact: true }).selectOption('1');
    await button(page, 'Save stop').click();
    await expect(button(page, 'Edit Market')).toBeVisible();
    await expect(button(page, 'Edit Hotel')).toHaveCount(0);
    await button(page, /^Edit trip, /).click();
    await field(page, 'Days').fill('1');
    await button(page, 'Save trip').click();
    await expect(page.getByRole('alert').first()).toContainText('Move or remove stops');
    await button(page, 'Close').click();
    expect((await journal(page)).trips[0].days.map((day: { stops: unknown[] }) => day.stops.length)).toEqual([1, 1]);
    await fit(page);
    expect(requests).toEqual([]);
  });
}

test('leg and stop names match the schedule and long notes stay readable in the editor', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/app');
  await button(page, /^Try Kyoto .*3 stops/).click();
  await expect(button(page, 'Your trips, Kyoto')).toBeVisible();
  await expect(button(page, /^Edit trip, .+ · Japanese$/)).toBeVisible();
  await expect(button(page, 'Day settings, Walk')).toBeVisible();
  await expect(button(page, /^Travel options to Yasaka Shrine, Walk .* direct$/)).toBeVisible();
  const stop = button(page, 'Edit Kiyomizu-dera');
  const note = 'Bring the tickets. '.repeat(30).trim();
  const address = 'StreetName'.repeat(20);
  const notes = page.getByRole('textbox', { name: 'Notes', exact: true });
  await stop.click();
  await field(page, 'Address').fill(address);
  await notes.fill(note);
  await button(page, 'Save stop').click();
  await expect(stop).toHaveAccessibleDescription(/09:00.*Until 10:30/);
  await fit(page);
  const box = (await stop.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeLessThan(300);
  await stop.click({ position: { x: box.width - 20, y: box.height - 20 } });
  await expect(notes).toHaveValue(note);
  await expect(field(page, 'Address')).toHaveValue(address);
  await button(page, 'Close').click();
  await page.setViewportSize({ width: 320, height: 520 });
  await button(page, 'More for Nishiki Market').click();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(button(page, 'Your trips, Kyoto')).toBeInViewport();
});

test('setting switches and data links have tap targets with usable keyboard labels', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/app/translate');
  await expect(page.getByRole('heading', { name: 'Translate', level: 1 })).toBeAttached();
  await button(page, 'Settings').click();
  await page.getByRole('tab', { name: 'Speech' }).click();
  const control = page.getByRole('switch', { name: 'Enable Realtime Transcription' });
  const box = (await control.boundingBox())!;
  expect(Math.min(box.height, box.width)).toBeGreaterThanOrEqual(44);
  const initial = await control.getAttribute('aria-checked');
  await control.press('Space');
  await expect(control).toHaveAttribute('aria-checked', initial === 'true' ? 'false' : 'true');
  await page.getByRole('tab', { name: 'Data' }).click();
  for (const name of ['Open-source licenses', 'Support']) {
    const link = page.getByRole('link', { name, exact: true });
    await expect(link).toBeVisible();
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await button(page, 'Cancel').click();
});

test('stop menu follows keyboard navigation and returns focus without changing the itinerary on Escape', async ({ page }) => {
  await page.goto('/app');
  // A click leaves the pointer over the future menu. WebKit can then move focus to the hovered item.
  await button(page, /^Try Kyoto /).press('Enter');
  const more = button(page, 'More for Kiyomizu-dera');
  await more.focus();
  await page.keyboard.press('Enter');
  const item = (name: string) => page.getByRole('menuitem', { name, exact: true });
  await expect(item('Directions')).toBeFocused();
  await expect(item('Move up')).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(item('Ask guide')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await expect(page.locator('.tt-stop').first()).toContainText('Kiyomizu-dera');
  await page.keyboard.press('Enter');
  await expect(item('Directions')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(item('Ask guide')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(button(page, 'Choose area: Kiyomizu-dera, Kyoto')).toBeVisible();
});

test('tabs return to the same stop while reselecting a tab returns to the top', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.goto('/app');
  await button(page, /^Try Kyoto /).click();
  await button(page, 'Route & maps').click();
  await expect(button(page, 'Hide route')).toHaveAttribute('aria-expanded', 'true');
  const offset = () => page.evaluate(() => window.scrollY);
  await page.evaluate(() => window.scrollTo(0, 220));
  await expect.poll(offset).toBe(220);
  await tab(page, 'Guide').click();
  await expect.poll(offset).toBe(0);
  await tab(page, 'Plan').click();
  await expect(button(page, 'Hide route')).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(offset).toBe(220);
  await tab(page, 'Plan').click();
  await expect.poll(offset).toBe(0);
  await expect(button(page, 'Edit Kiyomizu-dera')).toHaveAccessibleDescription(/09:00.*Until 10:30/);
});

test('switching tabs preserves private drafts and an explicit stop opens practice from saved phrases', async ({ page }) => {
  await page.goto('/app');
  await button(page, /^Try Kyoto /).click();
  await tab(page, 'Guide').click();
  await field(page, 'Ask your guide').fill('My unfinished question');
  await field(page, 'Search for places').fill('Station');
  await tab(page, 'Phrases').click();
  await button(page, 'Customize').click();
  await page.getByRole('textbox', { name: 'Your situation', exact: true }).fill('My unfinished conversation');
  await tab(page, 'Guide').click();
  await expect(field(page, 'Ask your guide')).toHaveValue('My unfinished question');
  await expect(field(page, 'Search for places')).toHaveValue('Station');
  await tab(page, 'Phrases').click();
  await expect(page.getByRole('textbox', { name: 'Your situation', exact: true })).toHaveValue('My unfinished conversation');
  await button(page, 'Saved (0)').click();
  await tab(page, 'Plan').click();
  await stopAction(page, 'Nishiki Market', 'Phrases');
  await expect(button(page, 'Choose area: Nishiki Market, Kyoto')).toBeVisible();
  await expect(button(page, 'Save Ordering a meal')).toBeVisible();
  expect(JSON.stringify(await journal(page))).not.toContain('unfinished');
  await page.reload();
  await tab(page, 'Guide').click();
  await expect(field(page, 'Ask your guide')).toHaveValue('');
});

test('offline grouping previews travel changes without requiring a model or a map', async ({ page }) => {
  await page.goto('/app');
  await page.locator('.tt-sample').first().click();
  await stopAction(page, 'Nishiki Market', 'Move up');
  if (await button(page, 'Route & maps').isVisible()) await button(page, 'Route & maps').click();
  await button(page, 'Group nearby stops').click();
  await expect(page.getByRole('dialog')).toContainText('Straight-line distance');
  await expect(button(page, 'Suggest stops')).toHaveCount(0);
  await fit(page);
  await button(page, 'Keep current order').click();
  await expect(page.locator('.tt-stop').nth(1)).toContainText('Nishiki Market');
  await button(page, 'Group nearby stops').click();
  await button(page, 'Apply order').click();
  await expect(page.locator('.tt-stop').nth(1)).toContainText('Yasaka Shrine');
  await page.reload();
  await expect(page.locator('.tt-stop').nth(1)).toContainText('Yasaka Shrine');
});

test('stop context follows the guide and phrasebook offline, bookmarks survive reload and trip deletion', async ({ page }) => {
  await page.goto('/app');
  await page.locator('.tt-sample').first().click();
  await stopAction(page, 'Nishiki Market', 'Move up');
  await expect(page.locator('.tt-stop').nth(1)).toContainText('Nishiki Market');
  await stopAction(page, 'Nishiki Market', 'Phrases');
  await expect(button(page, 'Choose area: Nishiki Market, Kyoto')).toBeVisible();
  await button(page, 'Save Ordering a meal').click();
  await tab(page, 'Guide').click();
  await button(page, 'Choose area: Nishiki Market, Kyoto').click();
  await field(page, 'City or neighborhood').fill('Gion');
  await button(page, 'Use area').click();
  await expect(button(page, 'Choose area: Gion')).toBeVisible();
  await tab(page, 'Plan').click();
  await button(page, /^Edit trip, /).click();
  await button(page, 'Delete trip').click();
  await button(page, 'Yes, delete').click();
  await expect(button(page, 'New trip')).toBeVisible();
  await page.goto('/app/phrases');
  await button(page, 'Saved (1)').click();
  await expect(page.locator('.tt-conversation')).toContainText('Ordering a meal');
  await button(page, 'Remove saved Ordering a meal').click();
  await expect(page.getByText('No saved conversations')).toBeVisible();
  expect((await journal(page)).saved).toHaveLength(0);
});

test('a local chat server can use separate DeepSeek search, review a route and save generated dialogue', async ({ page }) => {
  const requests: { url: string; key?: string; body: Record<string, unknown> }[] = [];
  let confirmations = 0;
  page.on('dialog', async d => { confirmations++; await d.dismiss(); });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
      getCurrentPosition(success: (data: unknown) => void) {
        success({ coords: { latitude: 35.1234567, longitude: 135.5432167 } });
      },
    } });
  });
  const replies = [
    '{"order":[3,2,1]}',
    JSON.stringify({ stops: [
      { name: 'Tea garden', scene: 'food', via: 'transit', minutes: 30, coordinate: { latitude: 3, longitude: 4 } },
      { name: 'Bookshop', scene: 'shopping', via: 'walking', minutes: 25 },
    ] }),
    'Try the riverside path [1].\nPLACES: ["River walk"]',
    JSON.stringify({ dialogues: ['お茶はありますか。', 'お水をください。', 'お会計をお願いします。'].map((text, i) => ({
      title: 'Practice ' + (i + 1), lines: [{ text, speaker: 'you', meaning: 'A request' }, { text: 'はい。', speaker: 'local', meaning: 'Yes.' }],
    })) }),
  ];
  for (const pattern of ['https://api.deepseek.com/**', 'http://127.0.0.1:11434/**']) {
    await page.route(pattern, async route => {
      const req = route.request();
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization, Content-Type' };
      if (req.method() === 'OPTIONS') return route.fulfill({ headers, status: 204 });
      requests.push({ url: req.url(), key: req.headers().authorization, body: req.postDataJSON() });
      return route.fulfill({ headers, json: req.url().includes('deepseek') ? {
        results: [{ title: 'Walks', url: 'https://guide.example/walks', summary: 'The riverside path' },
          { url: 'javascript:alert(1)', summary: 'Avoid this source' }],
      } : { choices: [{ message: { content: replies.shift() } }] } });
    });
  }
  await page.goto('/app');
  await button(page, 'Settings').click();
  await button(page, 'Local server').click();
  await page.locator('#generalEndpoint').fill('http://127.0.0.1:11434/v1');
  await page.locator('#generalModel').fill('qwen3:4b');
  await page.locator('#tt-search-key').fill('search-test-key');
  await button(page, 'Save Settings').click();
  await page.locator('.tt-sample').first().click();
  await button(page, 'Plan with AI').click();
  await button(page, 'My stops').click();
  await button(page, 'Arrange my stops').click();
  await expect(page.getByRole('dialog')).toContainText('Nishiki Market → Yasaka Shrine → Kiyomizu-dera');
  expect((await journal(page)).trips[0].days[0].stops[0].name).toBe('Kiyomizu-dera');
  await button(page, 'Apply order').click();
  await expect(page.locator('.tt-stop').first()).toContainText('Nishiki Market');
  await button(page, 'Plan with AI').click();
  await button(page, 'Suggest stops').click();
  await page.getByRole('checkbox', { name: /Bookshop/ }).uncheck();
  await button(page, 'Add selected (1)').click();
  await expect(page.locator('.tt-stop')).toHaveCount(4);
  const last = (await journal(page)).trips[0].days[0].stops[3];
  expect(last.name).toBe('Tea garden');
  expect(last.coordinate).toBeUndefined();
  expect(last.via).toBe('transit');
  await tab(page, 'Guide').click();
  await button(page, 'Choose area: Kyoto').click();
  await button(page, 'Use current location').click();
  await expect(button(page, 'Choose area: near 35.12, 135.54')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Web Search' }).check();
  await field(page, 'Ask your guide').fill('Where to take a walk?');
  await button(page, 'Ask guide').click();
  await expect(page.locator('.tt-reply')).toContainText('Try the riverside path');
  await expect(page.locator('.tt-sources a')).toHaveCount(1);
  await expect(page.locator('.tt-sources a')).toHaveAttribute('href', 'https://guide.example/walks');
  await expect(page.locator('.tt-place-row')).toContainText('River walk');
  await tab(page, 'Phrases').click();
  await expect(button(page, 'Saved (0)')).toBeVisible();
  if (await button(page, 'Customize').isVisible()) await button(page, 'Customize').click();
  await button(page, 'Generate conversations').click();
  await expect(page.locator('.tt-conversation')).toHaveCount(3);
  await button(page, 'Save Practice 2').click();
  await page.reload();
  await button(page, 'Saved (1)').click();
  await expect(page.locator('.tt-conversation')).toContainText('お水をください。');
  expect(confirmations).toBe(0);
  expect(requests).toHaveLength(6);
  expect(JSON.stringify(requests)).not.toContain('35.1234567');
  expect(JSON.stringify(await journal(page))).not.toContain('135.54');
  for (const call of requests) {
    if (call.url.startsWith('https://api.deepseek.com/')) {
      expect(call.key).toBe('Bearer search-test-key');
      expect(call.body.query).toContain('near 35.12, 135.54');
    } else {
      expect(call.url).toBe('http://127.0.0.1:11434/v1/chat/completions');
      expect(call.key).toBeUndefined();
      expect(call.body.model).toBe('qwen3:4b');
    }
  }
});

test('a denied location allows manual context and erasing local plans does not clear provider settings', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
      getCurrentPosition(_: unknown, error: (data: unknown) => void) { error({ code: 1 }); },
    } });
  });
  await page.goto('/app');
  await page.locator('.tt-sample').first().click();
  await tab(page, 'Guide').click();
  await button(page, 'Choose area: Kyoto').click();
  await button(page, 'Use current location').click();
  await expect(page.getByRole('dialog')).toContainText('Enter a city or neighborhood');
  await field(page, 'City or neighborhood').fill('Arashiyama');
  await button(page, 'Use area').click();
  await expect(button(page, 'Choose area: Arashiyama')).toBeVisible();
  await button(page, 'Settings').click();
  await page.locator('#generalModel').fill('guide-model');
  await button(page, 'Save Settings').click();
  await button(page, 'Settings').click();
  await page.getByRole('tab', { name: 'Data', exact: true }).click();
  page.once('dialog', dialog => dialog.dismiss());
  await button(page, 'Delete travel data').click();
  expect((await journal(page)).trips).toHaveLength(1);
  page.once('dialog', dialog => dialog.accept());
  await button(page, 'Delete travel data').click();
  await expect(page.getByText('Trips, footprints and saved conversations deleted.')).toBeVisible();
  await page.reload();
  await expect(button(page, 'Choose area: No location')).toBeVisible();
  await tab(page, 'Plan').click();
  await expect(button(page, 'New trip')).toBeVisible();
  await button(page, 'Settings').click();
  await expect(page.locator('#generalModel')).toHaveValue('guide-model');
});

test('the built-in browser model handles a guide request, then fails locally without contacting a provider', async ({ page }) => {
  await page.addInitScript(() => {
    let attempts = 0;
    Object.defineProperty(window, 'LanguageModel', { configurable: true, value: {
      availability: async () => 'available',
      create: async () => ({
        async prompt(text: string) {
          if (!text.includes('Kyoto') || attempts++) throw new Error('unsupported');
          return 'Walk along the river.';
        },
        destroy() { document.body.dataset.stopped = String(attempts); },
      }),
    } });
  });
  const sent: string[] = [];
  await page.route('https://**/*', route => {
    sent.push(route.request().url());
    return route.abort();
  });
  await page.goto('/app');
  await button(page, 'Settings').click();
  await page.locator('#generalEndpoint').fill('https://remote.example/v1');
  await page.locator('#generalApiKey').fill('remote-test-key');
  await page.locator('#generalModel').fill('unused-model');
  await button(page, 'On device').click();
  await button(page, 'Save Settings').click();
  await page.locator('.tt-sample').first().click();
  await tab(page, 'Guide').click();
  await field(page, 'Ask your guide').fill('Where to walk?');
  await button(page, 'Ask guide').click();
  await expect(page.locator('.tt-reply')).toContainText('Walk along the river.');
  await field(page, 'Ask your guide').fill('Another walk?');
  await button(page, 'Ask guide').click();
  await expect(page.getByRole('alert').first()).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-stopped', '2');
  expect(sent).toEqual([]);
});

test.describe('installed app', () => {
  test.use({ serviceWorkers: 'allow' });
  async function isolate(page: Page, baseURL: string, respond?: (path: string, reply: ServerResponse) => boolean) {
    const server = createServer((req, res) => {
      if (respond?.(req.url!, res)) return;
      const upstream = request(baseURL + req.url, { headers: req.headers }, reply => {
        res.writeHead(reply.statusCode!, reply.headers);
        reply.pipe(res);
      });
      upstream.on('error', () => res.destroy());
      req.pipe(upstream);
    });
    const disconnect = () => {
      if (!server.listening) return;
      server.close();
      server.closeAllConnections();
    };
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
    page.once('close', disconnect);
    return { origin, disconnect };
  }

  test('updating an open app reloads only the requesting tab and keeps the other draft', async ({ page, baseURL, context }) => {
    const worker = await (await page.request.get(baseURL + '/sw.js')).text();
    let published = false;
    const { origin } = await isolate(page, baseURL!, (url, res) => {
      if (url !== '/sw.js') return false;
      res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-cache' });
      res.end(published ? worker + '\n// next travel build\n' : worker);
      return true;
    });
    await page.setViewportSize({ width: 320, height: 720 });
    // Keep the installing tab open so registration starts without a controller.
    await page.goto(origin + '/app');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await expect(button(page, 'Reload')).toHaveCount(0);
    await page.locator('.tt-sample').first().click();
    await expect(button(page, 'Edit Yasaka Shrine')).toBeVisible();
    const other = await context.newPage();
    await other.goto(origin + '/app/translate');
    await field(other, 'Source text').fill('Keep this draft');
    published = true;
    await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
    const reload = button(page, 'Reload');
    await expect(reload).toBeVisible({ timeout: 12000 });
    await fit(page);
    const notice = await page.locator('.tt-update').boundingBox();
    const tabs = await page.locator('.tt-tabs').boundingBox();
    expect(notice!.y + notice!.height).toBeLessThanOrEqual(tabs!.y);
    const before = await page.evaluate(() => performance.timeOrigin);
    await reload.click();
    await page.waitForFunction(previous => performance.timeOrigin !== previous, before);
    await expect(button(page, 'Edit Yasaka Shrine')).toBeVisible();
    await expect(button(page, 'Reload')).toHaveCount(0);
    await expect(button(other, 'Reload')).toBeVisible();
    await button(other, 'Dismiss update').click();
    await expect(field(other, 'Source text')).toHaveValue('Keep this draft');
    await other.close();
  });

  test('a retired entry recovers an empty shell once and leaves rendered pages alone', async ({ page, baseURL }) => {
    const { origin } = await isolate(page, baseURL!, (url, res) => {
      if (url !== '/assets/index-retired.js' && url !== '/assets/index-expired.js') return false;
      res.writeHead(url.includes('expired') ? 404 : 200, { 'Content-Type': 'text/html' });
      res.end('<html>Missing script</html>');
      return true;
    });
    await page.goto(origin + '/app');
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
    await page.reload();
    await expect(button(page, 'New trip')).toBeVisible();
    // Recreate a previous release's HTML under the active /app controller.
    const loadOldShell = () => page.evaluate(() => {
      const epoch = performance.timeOrigin;
      document.open();
      document.write('<!doctype html><div id="root"></div><script type="module" src="/assets/index-retired.js"></script>');
      document.close();
      return epoch;
    });
    const before = await loadOldShell();
    await page.waitForFunction(previous => performance.timeOrigin !== previous, before);
    await expect(button(page, 'New trip')).toBeVisible();
    const after = await page.evaluate(() => performance.timeOrigin);
    await page.addScriptTag({ type: 'module', url: origin + '/assets/index-expired.js' });
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(after);
    await loadOldShell();
    await expect(button(page, 'Reload tabitomo')).toBeVisible();
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(after);
    await button(page, 'Reload tabitomo').click();
    await expect(button(page, 'New trip')).toBeVisible();
  });

  test('lazy assets recover from a 200 HTML fallback without caching private responses', async ({ page, baseURL }) => {
    const files = ['/assets/openMap-lazy.js', '/assets/localPpocrWorker-lazy.js',
      '/assets/ort-wasm-simd-threaded-lazy.wasm', '/kuromoji/dict/lazy.dat.gz',
      '/assets/sherpa-onnx-wasm-lazy.wasm', '/assets/openMap-private.css', '/private/export.wasm'];
    const ready = '/assets/openMap-ready.js';
    let healthy = false;
    const { origin } = await isolate(page, baseURL!, (url, res) => {
      if (url !== ready && !files.includes(url)) return false;
      const fallback = url !== ready && !healthy && !url.includes('private');
      res.setHeader('Content-Type', fallback ? 'text/html; charset=utf-8' : 'application/octet-stream');
      if (url.endsWith('.css')) res.setHeader('Cache-Control', 'no-store');
      res.end(fallback ? '<html>Index</html>' : healthy || url === ready ? 'ok' : 'private');
      return true;
    });
    await page.goto(origin + '/app');
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const fetchAll = (urls: string[]) => page.evaluate(paths => Promise.all(paths.map(async path =>
      (await fetch(path, { cache: 'no-store' })).text())), urls);
    await fetchAll([...files, ready]);
    await expect.poll(() => page.evaluate(async path => !!await caches.match(path), ready)).toBe(true);
    healthy = true;
    expect(await fetchAll(files)).toEqual(files.map(() => 'ok'));
    const retained = await page.evaluate(async paths => Promise.all(paths.map(async path => !!await caches.match(path))), files.slice(-2));
    expect(retained).toEqual([false, false]);
  });

  test('the cached app opens a saved trip and edits it with the connection offline', async ({ page, context, browserName, baseURL }) => {
    // Playwright's WebKit offline switch also blocks service-worker navigations.
    // Instead serve the real preview on a disposable origin and shut that down.
    const { origin, disconnect } = browserName === 'webkit'
      ? await isolate(page, baseURL!) : { origin: baseURL!, disconnect: () => {} };
    await page.goto(origin + '/app');
    await page.locator('.tt-sample').first().click();
    await expect(button(page, 'Edit Nishiki Market')).toBeVisible();
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const cached = await page.evaluate(async () => {
      const list = await caches.keys();
      return (await Promise.all(list.map(async name => (await (await caches.open(name)).keys()).map(request => request.url)))).flat();
    });
    expect(cached.some(url => /openMap-|openfreemap\.org|\/api\/geo|sherpa-onnx-|localPpocrWorker-/.test(url))).toBe(false);
    if (browserName === 'webkit') disconnect();
    else await context.setOffline(true);
    await page.goto(origin + '/app/translate?source=trip');
    await expect(button(page, 'Start recording')).toBeEnabled();
    await button(page, 'Settings').click();
    await expect(page.getByRole('tab', { name: 'Speech', exact: true })).toBeVisible();
    await page.goto(origin + '/app/phrases');
    await expect(page.locator('.tt-conversation').first()).toBeVisible();
    await tab(page, 'Plan').click();
    await button(page, 'Edit Yasaka Shrine').click();
    await button(page, 'Pick on map').click();
    await expect(page.getByText(/Map unavailable/)).toBeVisible();
    await button(page, 'Back to stop').click();
    await expect(page.getByLabel('Map pin', { exact: true })).toBeEditable();
    await button(page, 'Save stop').click();
    await addStop(page, 'Guesthouse', '35.01, 135.74');
    await page.reload();
    await expect(button(page, 'Edit Guesthouse')).toBeVisible();
  });
});

test('tabs protect edits, respect deletion and never resurrect an erased journal', async ({ page, context }) => {
  await page.goto('/app');
  await page.locator('.tt-sample').first().click();
  await expect.poll(async () => (await journal(page)).trips?.length).toBe(1);
  const other = await context.newPage();
  const errors: string[] = [];
  other.on('pageerror', error => errors.push(error.message));
  await other.goto('/app');
  await button(other, 'Add stop').click();
  await field(other, 'Place name').fill('Unsaved museum');
  await addStop(page, 'Saved station', '');
  await expect(other.getByRole('alert')).toContainText('Trips changed in another tab');
  await expect(field(other, 'Place name')).toHaveValue('Unsaved museum');
  await expect(button(other, 'Add to day')).toBeDisabled();
  await button(other, 'Close').click();
  await expect(button(other, 'Edit Saved station')).toBeVisible();
  await button(other, 'Edit Saved station').click();
  await button(page, 'Settings').click();
  await page.getByRole('tab', { name: 'Data', exact: true }).click();
  page.once('dialog', d => d.accept());
  await button(page, 'Delete travel data').click();
  await expect(page.getByText('Trips, footprints and saved conversations deleted.')).toBeVisible();
  await expect(other.getByRole('dialog')).toHaveCount(0);
  await expect(button(other, 'New trip')).toBeVisible();
  await other.reload();
  await expect(button(other, 'New trip')).toBeVisible();
  expect(await journal(page)).toEqual({});
  expect(errors).toEqual([]);
});

test('a delayed storage event cannot let a stale tab overwrite a newer trip', async ({ page }) => {
  await page.addInitScript(() => window.addEventListener('storage', e => e.stopImmediatePropagation(), true));
  await page.goto('/app');
  await page.locator('.tt-sample').first().click();
  await expect.poll(async () => (await journal(page)).trips?.length).toBe(1);
  await button(page, 'Add stop').click();
  await field(page, 'Place name').fill('Stale value');
  // Simulate a writer winning just before submit, with no notification yet.
  await page.evaluate(() => localStorage.removeItem('tabitomo.journeys.v1'));
  await button(page, 'Add to day').click();
  await expect(button(page, 'New trip')).toBeVisible();
  expect(await journal(page)).toEqual({});
});

test('simultaneous saves serialize, leaving the second writer a visible conflict', async ({ page, context }) => {
  await page.goto('/app');
  await page.locator('.tt-sample').first().click();
  const initial = await journal(page);
  expect(initial.trips[0].days[0].stops).toHaveLength(3);
  const other = await context.newPage();
  await other.goto('/app');
  await Promise.all([page, other].map(async (tab, i) => {
    await button(tab, 'Add stop').click();
    await field(tab, 'Place name').fill('Museum ' + i);
  }));
  // Hold the write lock until both tabs have submitted their original copy.
  await page.evaluate(() => new Promise<void>(acquired => {
    void navigator.locks.request('tabitomo.journeys.v1', () => new Promise<void>(release => {
      window.addEventListener('release-travel-test', () => release(), { once: true });
      acquired();
    }));
  }));
  const waiting = () => page.evaluate(async () => (await navigator.locks.query()).pending
    ?.filter(lock => lock.name === 'tabitomo.journeys.v1').length);
  await button(page, 'Add to day').click();
  await expect.poll(waiting).toBe(1);
  await button(other, 'Add to day').click();
  await expect.poll(waiting).toBe(2);
  await page.evaluate(() => window.dispatchEvent(new Event('release-travel-test')));
  await expect(other.getByRole('alert')).toContainText('Your edit was not saved');
  await expect(button(other, 'Edit Museum 0')).toBeVisible();
  const saved = (await journal(page)).trips[0].days[0].stops;
  expect(saved).toHaveLength(4);
  expect(saved[3].name).toBe('Museum 0');
});
