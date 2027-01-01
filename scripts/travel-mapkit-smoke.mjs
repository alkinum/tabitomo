/** Test Apple's actual script loader and the UI with an isolated, in-memory SDK fixture. */
import { expect, chromium } from '@playwright/test';
import { createServer } from 'vite';

const fixture = String.raw`
const audit = window.mapsAudit = { loads: [], routes: [], searches: [], destroyed: 0, lookups: [] };
const coord = (latitude, longitude) => ({ latitude, longitude });
window.mapkit = {
  async load(libraries) { audit.loads.push(libraries); return this; },
  FeatureVisibility: { Adaptive: 1 }, ColorScheme: { Dark: 1, Light: 0 },
  TransportType: { Walking: 'walking', Cycling: 'cycling', Automobile: 'driving' },
  Coordinate: class { constructor(lat, lng) { Object.assign(this, coord(lat, lng)) } },
  MarkerAnnotation: class {
    constructor(point, options) { this.options = options; }
    addEventListener(event, listener) { this.select = listener; }
  },
  Style: class {}, PolylineOverlay: class {},
  CoordinateSpan: class { constructor(latitudeDelta, longitudeDelta) { Object.assign(this, { latitudeDelta, longitudeDelta }); } },
  CoordinateRegion: class { constructor(center, span) { Object.assign(this, { center, span }); } },
  Map: class {
    constructor(root, options) {
      this.root = root;
      if (options.region) {
        this.region = options.region;
        this.center = options.region.center;
        this.listeners = {};
        const move = document.createElement('button');
        move.innerText = 'Move pin';
        move.onclick = () => {
          this.listeners['region-change-start']();
          this.center = coord(35.0123415, 135.7456);
          this.region.span = { latitudeDelta: .01, longitudeDelta: .01 };
          this.listeners['region-change-end']();
        };
        root.appendChild(move);
      }
    }
    addEventListener(name, listener) { this.listeners[name] = listener; }
    removeEventListener(name) { delete this.listeners[name]; }
    showItems(items) {
      for (const item of items) {
        if (item.options) {
          const node = document.createElement('button');
          node.innerText = 'Map pin ' + item.options.title;
          node.setAttribute('aria-label', 'Map pin ' + item.options.accessibilityLabel);
          node.dataset.glyph = item.options.glyphText;
          node.onclick = item.select;
          this.root.appendChild(node);
        } else this.root.appendChild(document.createElement('hr'));
      }
    }
    destroy() { audit.destroyed++; this.root.replaceChildren(); }
  },
  Search: class {
    async search(query, { coordinate, signal }) {
      signal.throwIfAborted();
      audit.searches.push({ query, coordinate });
      return { places: [{ name: 'Tea room', formattedAddress: 'Fixture street', coordinate: coord(35.011, 135.747) }] };
    }
  },
  Geocoder: class {
    async reverseLookup(point, { signal }) {
      signal.throwIfAborted();
      audit.lookups.push(point);
      return { results: [{ locality: 'Kyoto', country: 'Japan' }] };
    }
  },
  Directions: class {
    async route({origin, destination, transportType, signal}) {
      signal.throwIfAborted();
      audit.routes.push({ origin, destination, transportType });
      if (transportType === 'cycling') return { routes: [] };
      return { routes: [{
        distance: 1400, name: 'Test street', transportType,
        expectedTravelTime: transportType === 'walking' ? 1500 : 420,
        steps: [{path:[origin, destination], instructions: 'Cross the bridge.'}],
      }] };
    }
  },
};
`;

const server = await createServer({
  mode: 'test',
  logLevel: 'error',
  define: { 'import.meta.env.VITE_MAPKIT_TOKEN': JSON.stringify('mapkit-test-token') },
  server: { host: '127.0.0.1', port: 0, hmr: false, open: false },
});
let browser;
try {
  await server.listen();
  const base = server.resolvedUrls.local[0];
  browser = await chromium.launch();
  const page = await browser.newPage({
    serviceWorkers: 'block', permissions: ['geolocation'],
    geolocation: { latitude: 35.123456, longitude: 135.545678 },
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  let scripts = 0;
  await page.route('https://**/*', route => {
    if (!route.request().url().startsWith('https://cdn.apple-mapkit.com/mk/')) return route.abort();
    // An initial broken network connection must be recoverable without a refresh.
    if (++scripts === 1) return route.abort();
    return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'application/javascript', body: fixture });
  });
  const button = name => page.getByRole('button', { name, exact: true });
  const dialog = page.getByRole('dialog');
  await page.goto(base + 'app');
  await page.locator('.tt-sample').first().click();
  expect(scripts).toBe(0);
  await button('Show map').click();
  await expect(page.getByText(/Map unavailable/)).toBeVisible();
  await button('Hide map').click();
  await button('Show map').click();
  await button('Mark visited, Nishiki Market').click();
  const visited = button('Map pin Nishiki Market · Visited');
  await expect(visited).toHaveText('Map pin Nishiki Market');
  await expect(visited).toHaveAttribute('data-glyph', '✓');
  await button('Mark not visited, Nishiki Market').click();
  await expect(button('Map pin Nishiki Market')).toHaveAttribute('data-glyph', '3');
  await button('Use location').click();
  await button('Check ETA').click();
  await expect(page.getByRole('region', { name: 'Day progress' })).toContainText('25 min est.');
  await button('Stop using location').click();
  await button('Map pin Nishiki Market').click();
  await expect(page.getByLabel('Place name')).toHaveValue('Nishiki Market');
  await button('Close').click();
  await button('Check route').click();
  await expect(page.locator('.tt-map hr')).toHaveCount(2);
  await expect(page.getByRole('button', { name: /^Travel options to Yasaka Shrine, / })).toContainText('25 min est.');
  await page.getByRole('button', { name: /^Travel options to Yasaka Shrine, / }).click();
  await button('Compare travel times').click();
  await expect(dialog).toContainText('Unavailable');
  await expect(dialog).toContainText('7 min');
  await expect(dialog).toContainText('Drive · Fastest');
  await expect(dialog).toContainText('Arrival in plan · 10:37');
  await dialog.locator('summary').first().click();
  await expect(dialog.getByText('Cross the bridge.', { exact: true }).first()).toBeVisible();
  await dialog.getByRole('button', { name: /Drive/ }).click();
  await expect(page.getByRole('button', { name: /^Travel options to Yasaka Shrine, / })).toContainText('7 min est.');
  await button('More for Kiyomizu-dera').click();
  await page.getByRole('menuitem', { name: 'Directions' }).click();
  await button('Compare travel times').click();
  await expect(dialog.getByRole('link', { name: 'Drive from here' })).toContainText('7 min');
  await expect(dialog).not.toContainText('Arrival in plan');
  await button('Close').click();
  await page.getByRole('link', { name: 'Guide', exact: true }).click();
  await button('Choose area: Kyoto').click();
  await button('Use current location').click();
  await expect(page.getByRole('button', { name: /Choose area: Kyoto, Japan/ })).toBeVisible();
  await page.getByLabel('Search for places').fill('tea');
  await button('Find places').click();
  await page.locator('.tt-place-row').getByRole('button', { name: 'Day 1' }).click();
  await expect(page.getByLabel('Map pin')).toHaveValue('35.011, 135.747');
  await button('Pick on map').click();
  await button('Move pin').click();
  await button('Back to stop').click();
  await expect(page.getByLabel('Map pin')).toHaveValue('35.011, 135.747');
  await button('Pick on map').click();
  await button('Move pin').click();
  await button('Use this pin').click();
  await expect(page.getByLabel('Map pin')).toHaveValue(/^35\.01234[12], 135\.7456$/);
  await button('Add to day').click();
  await page.getByRole('link', { name: 'Plan', exact: true }).click();
  await expect(button('Edit Tea room')).toBeVisible();
  await button('Travel history').click();
  await button('Footprints').click();
  await button('Add footprint').click();
  await dialog.getByLabel('Place name').fill('Waterfront');
  await button('Pick on map').click();
  await expect(button('Use this pin')).toBeDisabled();
  await button('Move pin').click();
  await button('Use this pin').click();
  await expect(dialog.getByLabel('Map pin')).toHaveValue(/^35\.01234[12], 135\.7456$/);
  await button('Save footprint').click();
  await button('Show map · 1 pin').click();
  await button('Map pin Waterfront').click();
  await expect(dialog.getByLabel('Place name')).toHaveValue('Waterfront');
  await button('Back').click();
  await button('Close').click();
  const audit = await page.evaluate(() => window.mapsAudit);
  expect(audit.loads).toEqual([['full-map', 'services']]);
  expect(audit.lookups).toEqual([{ latitude: 35.12, longitude: 135.55 }]);
  expect(audit.routes.every(r => r.transportType !== 'transit')).toBe(true);
  expect(audit.routes.some(r => r.origin.latitude === 35.123456)).toBe(true);
  expect(audit.searches[0].coordinate.latitude).toBe(35.123456);
  expect(audit.destroyed).toBeGreaterThan(0);
  expect(errors).toEqual([]);
  console.log('Web MapKit adapter passed with a simulated SDK. No live token used.');
} finally {
  await browser?.close();
  await server.close();
}
