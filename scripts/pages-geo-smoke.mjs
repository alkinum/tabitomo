// Run the actual Pages bundle in workerd. All network calls are intercepted here.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Miniflare, Response } from 'miniflare';

const origin = 'https://trips.test';
const fixtureKey = 'geo-fixture';
const sample = { latitude: 35, longitude: 135.7 };
const search = { action: 'search', query: '京都' };
const path = mkdtempSync(join(tmpdir(), 'tabitomo-geo-'));

async function verify(script, configured) {
  const calls = [];
  const worker = new Miniflare({
    modules: true, script, compatibilityDate: '2024-01-01',
    bindings: configured ? { GEOAPIFY_API_KEY: fixtureKey } : {},
    serviceBindings: { ASSETS: () => new Response('local asset') },
    async outboundService(request) {
      const url = new URL(request.url);
      calls.push(url.pathname);
      assert.equal(url.origin, 'https://api.geoapify.com');
      if (url.pathname === '/v1/geocode/search') {
        assert.equal(url.searchParams.get('apiKey'), fixtureKey);
        if (url.searchParams.get('text') === 'redirect') return Response.redirect('https://elsewhere.test/', 307);
        assert.equal(url.searchParams.get('text'), search.query);
        return Response.json({ results: [{ lat: 35, lon: 135.7, name: 'Kyoto' }] });
      }
      assert.equal(url.pathname, '/v1/mcp');
      assert.equal(request.headers.get('x-api-key'), fixtureKey);
      const { params, id } = await request.json();
      assert.equal(params.name, 'search_places');
      const results = [{ name: 'Local coffee', lat: 35, lon: 135.75 }];
      return Response.json({ jsonrpc: '2.0', id, result: { structuredContent: { results } } });
    },
  });
  try {
    const send = (body, site = origin) => worker.dispatchFetch(origin + '/api/geo', body && {
      method: 'POST', headers: { origin: site, 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    const discovery = await send();
    assert.deepEqual(await discovery.json(), { geoapify: configured });
    assert.equal(await (await worker.dispatchFetch(origin + '/app')).text(), 'local asset');
    assert.equal((await send(search, 'https://other.test')).status, 403);
    const lookup = await send(search);
    if (!configured) {
      assert.equal(lookup.status, 503);
      assert.deepEqual(calls, []);
      return;
    }
    assert.equal(lookup.status, 200);
    assert.deepEqual(await lookup.json(), [{ name: 'Kyoto', coordinate: sample }]);
    const places = await send({ action: 'nearby', source: 'guide', category: 'cafe', area: '', center: sample });
    assert.equal(places.status, 200);
    assert.equal((await places.json())[0].name, 'Local coffee');
    assert.equal((await send({ ...search, note: 'blocked' })).status, 400);
    assert.equal((await send({ ...search, query: 'x'.repeat(5000) })).status, 400);
    assert.equal((await send({ ...search, query: 'redirect' })).status, 502);
    assert.deepEqual(calls, ['/v1/geocode/search', '/v1/mcp', '/v1/geocode/search']);
  } finally { await worker.dispose(); }
}

try {
  execFileSync('wrangler', ['pages', 'functions', 'build', '--outdir', path], {
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  });
  const script = readFileSync(join(path, 'index.js'), 'utf8');
  await verify(script, false);
  await verify(script, true);
  console.log('Local Pages geo checks passed with simulated REST and MCP responses.');
} finally { rmSync(path, { recursive: true, force: true }); }
