import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleGeo } from './geoapify';

const url = 'https://trips.test/api/geo';
const origin = new URL(url).origin;
const a = { latitude: 34.995, longitude: 135.785 };
const b = { latitude: 35.00361, longitude: 135.77861 };
const c = { latitude: 35.00503, longitude: 135.76614 };
const make = (body: unknown, headers = { origin, 'content-type': 'application/json' }, signal?: AbortSignal) =>
  new Request(url, { method: 'POST', headers, signal, body: JSON.stringify(body) });
const response = (json: unknown) => Response.json(json);
const rpc = (structuredContent: object) => response({ jsonrpc: '2.0', id: 1, result: { structuredContent, isError: false } });
const address = { lat: a.latitude, lon: a.longitude, name: 'Temple', formatted: 'Temple, East street', city: 'Kyoto', country: 'Japan' };
const pin = { name: 'Temple', address: address.formatted, coordinate: a };

function service(...fixtures: Response[]) {
  const requests: { url: URL; headers: Headers; body?: ReturnType<typeof JSON.parse> }[] = [];
  const send: typeof fetch = async (input, init) => {
    assert.equal(init?.redirect, 'manual');
    requests.push({ url: new URL(String(input)), headers: new Headers(init?.headers),
      body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const next = fixtures.shift();
    if (!next) throw new Error('Unexpected upstream request');
    return next;
  };
  return { requests, call: (input: unknown) => handleGeo(make(input), 'fixture-key', send) };
}

test('discovery reveals only availability, rejects untrusted callers and never relays arbitrary tools', async () => {
  const get = await handleGeo(new Request(url), 'fixture-key');
  assert.deepEqual(await get.json(), { geoapify: true });
  assert.match(get.headers.get('cache-control')!, /no-store/);
  assert.deepEqual(await (await handleGeo(new Request(url))).json(), { geoapify: false });
  const search = { action: 'search', query: 'coffee' };
  assert.equal((await handleGeo(make(search))).status, 503);
  assert.equal((await handleGeo(make(search, { origin: 'https://elsewhere.test', 'content-type': 'application/json' }), 'test')).status, 403);
  assert.equal((await handleGeo(make(search, { origin, 'content-type': 'text/plain' }), 'test')).status, 415);
  const { call, requests } = service();
  for (const body of [{ ...search, url: 'https://example.org' }, { name: 'tools/list' },
    { action: 'nearby', source: 'guide', category: '__proto__', area: 'Paris' },
    { action: 'walking', from: a, candidates: Array(6).fill(a) },
    { action: 'route', from: b, to: { latitude: 96, longitude: 12 }, mode: 'walking' },
    { action: 'search', query: 'a'.repeat(5000) }, { action: 'area', point: { ...a, note: 'private' } }]) {
    assert.equal((await call(body)).status, 400);
  }
  assert.equal(requests.length, 0);
});

test('REST search preserves Unicode, longitude-first bias and coarse reverse lookup without exposing metadata', async () => {
  const { call, requests } = service(response({ results: [address, { ...address, lat: 102 }, {}], apiKey: 'hidden' }),
    response({ results: [address] }), response({ results: [] }));
  const found = await call({ action: 'search', query: '神社 & temple', center: b });
  assert.deepEqual(await found.json(), [pin]);
  assert.equal(requests[0].url.origin, 'https://api.geoapify.com');
  assert.equal(requests[0].url.pathname, '/v1/geocode/search');
  assert.equal(requests[0].url.searchParams.get('text'), '神社 & temple');
  assert.equal(requests[0].url.searchParams.get('bias'), 'proximity:135.77861,35.00361');
  const area = await call({ action: 'area', point: b });
  assert.equal(await area.json(), 'Kyoto, Japan');
  assert.equal(requests[1].url.searchParams.get('lon'), '135.78');
  assert.equal(requests[1].url.searchParams.get('lat'), '35.00');
  const empty = await call({ action: 'search', query: 'Kyoto' });
  assert.deepEqual(await empty.json(), []);
  assert.equal(requests[2].url.searchParams.get('bias'), 'countrycode:none');
});

test('manual categories use Places, a typed area resolves once and Guide uses only the allowlisted MCP tool', async () => {
  const { call, requests } = service(response({ features: [{ properties: address }] }), response({ results: [address] }),
    rpc({ results: [address, { ...address, name: '' }] }));
  const manual = await call({ action: 'nearby', category: 'cafe', area: '', center: b, source: 'manual' });
  assert.deepEqual(await manual.json(), [pin]);
  assert.equal(requests[0].url.pathname, '/v2/places');
  assert.equal(requests[0].url.searchParams.get('categories'), 'catering.cafe');
  assert.equal(requests[0].url.searchParams.get('filter'), 'circle:135.77861,35.00361,2500');
  const guide = await call({ action: 'nearby', category: 'museum', area: 'Kyoto', source: 'guide' });
  assert.deepEqual(await guide.json(), [pin]);
  assert.equal(requests[1].url.searchParams.get('text'), 'Kyoto');
  assert.equal(requests[2].url.href, 'https://api.geoapify.com/v1/mcp');
  assert.equal(requests[2].headers.get('x-api-key'), 'fixture-key');
  assert.deepEqual(requests[2].body, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: {
    name: 'search_places', arguments: { category: 'entertainment.museum', lat: a.latitude, lon: a.longitude,
      limit: 5, radius_meters: 6000 },
  } });
});

test('walking uses two directional skinny matrices, omits missing cells and subtracts the direct leg before rounding', async () => {
  const { call, requests } = service(rpc({ sources_to_targets: [[{ time: 481 }, null, { time: 900 }]], time_units: 'seconds' }),
    rpc({ sources_to_targets: [[{ time: 539 }], [{ time: 452 }]] }));
  const result = await call({ action: 'walking', from: a, candidates: [b, c], onward: c });
  assert.deepEqual(await result.json(), [{ walkMinutes: 9, extraWalkMinutes: 2 }, {}]);
  const [first, last] = requests.map(r => r.body.params);
  assert.equal(first.name, 'calculate_route_matrix');
  assert.equal(first.arguments.mode, 'walk');
  assert.deepEqual(first.arguments.sources, [{ lat: a.latitude, lon: a.longitude }]);
  assert.equal(first.arguments.targets.length, 3);
  assert.equal(last.arguments.sources.length, 2);
  assert.deepEqual(last.arguments.targets, [{ lat: c.latitude, lon: c.longitude }]);
  const partial = service(rpc({ sources_to_targets: [[{ time: 62 }, { time: 120 }]] }), response({ error: 'broken' }));
  const only = await partial.call({ action: 'walking', from: a, candidates: [b], onward: c });
  assert.deepEqual(await only.json(), [{ walkMinutes: 2 }]);
});

test('REST route handles disconnected geometry, transport modes, instructions, estimates and transit fallback', async () => {
  const pair = [a, b].map(p => [p.longitude, p.latitude]);
  const result = () => response({ features: [{ properties: { distance: 501, distance_units: 'meters', time: 401,
    legs: [{ steps: [{ instruction: { text: 'Cross the bridge.' } }] }] },
  geometry: { type: 'MultiLineString', coordinates: [pair, [[10, 2], [10, 3]]] } }] });
  for (const [mode, code] of [['walking', 'walk'], ['cycling', 'bicycle'], ['driving', 'drive'], ['transit', 'transit']]) {
    const { call, requests } = service(result());
    const leg = await (await call({ action: 'route', from: a, to: b, mode })).json();
    assert.equal(leg.meters, 501);
    assert.equal(leg.seconds, 401);
    assert.deepEqual(leg.line, [a, b]);
    assert.equal(leg.parts.length, 2);
    assert.deepEqual(leg.steps, ['Cross the bridge.']);
    assert.equal(leg.transitEstimate, mode === 'transit' ? 'schedule' : undefined);
    assert.equal(requests[0].url.searchParams.get('waypoints'), '34.995,135.785|35.00361,135.77861');
    assert.equal(requests[0].url.searchParams.get('mode'), code);
  }
  const { call, requests } = service(response({ features: [] }), result());
  const leg = await (await call({ action: 'route', from: a, to: b, mode: 'transit' })).json();
  assert.equal(leg.transitEstimate, 'approximate');
  assert.equal(requests[1].url.searchParams.get('mode'), 'approximated_transit');
});

test('provider errors, malformed geometry and aborts do not leak or trigger retries', async () => {
  for (const status of [301, 307, 401, 403, 429, 500]) {
    const { call, requests } = service(new Response('private upstream diagnostic', { status }));
    const result = await call({ action: 'route', mode: 'transit', from: a, to: b });
    assert.equal(result.ok, false);
    assert.equal(requests.length, 1);
    assert.doesNotMatch(await result.text(), /private|fixture-key/);
  }
  for (const [distance_units, time_units, status] of [['Meters', 'Seconds', 200], ['miles', 'seconds', 502], ['meters', 'minutes', 502]]) {
    const fixture = service(response({ features: [{ properties: { distance: 53, time: 5, distance_units, time_units } }] }));
    assert.equal((await fixture.call({ action: 'route', mode: 'walking', from: a, to: b })).status, status);
  }
  const invalid = service(response({ features: [{ properties: { distance: 53, time: 5 },
    geometry: { type: 'LineString', coordinates: [[1, 2], [18, 401]] } }] }));
  assert.equal((await invalid.call({ action: 'route', mode: 'walking', from: a, to: b })).status, 502);
  const controller = new AbortController();
  const result = handleGeo(make({ action: 'search', query: 'Kyoto' }, undefined, controller.signal), 'test',
    async (_url, init) => {
      controller.abort();
      assert.equal(init?.signal?.aborted, true);
      throw new Error('sensitive');
    });
  assert.equal((await result).status, 408);
});
