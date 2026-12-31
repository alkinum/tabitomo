import { z } from 'zod';
import type { Coordinate, Place, RouteLeg, Transport, WalkEstimate } from '../packages/tabitomo-core/src/travel/itinerary';
import { walkingEstimate } from '../packages/tabitomo-core/src/travel/walking';
import type { PlaceCategory } from '../packages/tabitomo-core/src/travel/nearby';

const categories = {
  cafe: 'catering.cafe', restaurant: 'catering.restaurant', park: 'leisure.park',
  museum: 'entertainment.museum', market: 'commercial.supermarket', hotel: 'accommodation.hotel',
  pharmacy: 'healthcare.pharmacy', sights: 'tourism.attraction', station: 'public_transport',
  convenience: 'commercial.convenience', bakery: 'commercial.food_and_drink.bakery', atm: 'service.financial.atm',
} satisfies Record<PlaceCategory, string>;
const modes = { walking: 'walk', cycling: 'bicycle', driving: 'drive', transit: 'transit' } as const satisfies Record<Transport, string>;
const coord = z.strictObject({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) });
const requestSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('search'), query: z.string().trim().min(1).max(400), center: coord.optional() }),
  z.strictObject({ action: z.literal('area'), point: coord }),
  z.strictObject({ action: z.literal('route'), from: coord, to: coord, mode: z.enum(Object.keys(modes) as Transport[]) }),
  z.strictObject({ action: z.literal('nearby'), source: z.enum(['manual', 'guide']), area: z.string().trim().max(250),
    category: z.enum(Object.keys(categories) as PlaceCategory[]), center: coord.optional() }),
  z.strictObject({ action: z.literal('walking'), from: coord, candidates: z.array(coord).min(1).max(5), onward: coord.optional() }),
]);
export type GeoQuery = z.infer<typeof requestSchema>;
type Json = Record<string, unknown>;
const record = (value: unknown): Json => value && typeof value === 'object' && !Array.isArray(value) ? value as Json : {};
const text = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const location = (p: Coordinate) => ({ lat: p.latitude, lon: p.longitude });
const lonLat = (p: Coordinate) => p.longitude + ',' + p.latitude;

class GeoError extends Error {
  constructor(readonly status: number) { super('Map service unavailable'); }
}
function rows(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new GeoError(502);
  return value;
}
function places(items: unknown, namedOnly = false): Place[] {
  return rows(items).slice(0, 8).flatMap(item => {
    const p = record(item);
    const point = coord.safeParse({ latitude: p.lat, longitude: p.lon });
    const name = text(p.name, 120) || (!namedOnly && (text(p.address_line1, 120) || text(p.formatted, 120)));
    if (!name || !point.success) return [];
    const address = text(p.address_line2, 250) || text(p.formatted, 250);
    return [{ name, address: address && address !== name ? address : undefined, coordinate: point.data }];
  });
}

function routeLeg(feature: unknown, mode: string): RouteLeg {
  const item = record(feature);
  const p = record(item.properties);
  if (!finite(p.distance) || !finite(p.time) || (p.mode && p.mode !== mode)
    || (p.distance_units && text(p.distance_units, 20).toLowerCase() !== 'meters')
    || (p.time_units && text(p.time_units, 20).toLowerCase() !== 'seconds'))
    throw new GeoError(502);
  const geom = record(item.geometry);
  const lines = geom.type === 'MultiLineString' ? rows(geom.coordinates) :
    geom.type === 'LineString' ? [geom.coordinates] : [];
  const parts = lines.map(line => rows(line).map(value => {
    const [longitude, latitude] = rows(value);
    const point = coord.safeParse({ latitude, longitude });
    if (!point.success) throw new GeoError(502);
    return point.data;
  })).filter(line => line.length >= 2);
  const steps = Array.isArray(p.legs) ? p.legs.flatMap(leg => {
    const list = record(leg).steps;
    return Array.isArray(list) ? list.map(step => text(record(record(step).instruction).text, 350)).filter(Boolean) : [];
  }).slice(0, 250) : [];
  return {
    meters: p.distance, seconds: p.time, line: parts[0] || [], parts: parts.length > 1 ? parts : undefined,
    steps, etaOnly: !parts.length || undefined,
    transitEstimate: mode === 'transit' ? 'schedule' : mode === 'approximated_transit' ? 'approximate' : undefined,
  };
}

/** Fixed endpoints and named tools only. The browser cannot forward an arbitrary
 * MCP request or read provider headers, credentials, URLs or raw error bodies. */
async function run(query: GeoQuery, key: string, signal: AbortSignal, send: typeof fetch) {
  async function invoke(path: string, params: Record<string, string>, call?: { name: string; arguments: Json }) {
    const url = new URL(path, 'https://api.geoapify.com');
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    if (!call) url.searchParams.set('apiKey', key);
    const response = await send(url, {
      // Workers support manual or follow. Treat all 3xx as failures below
      // so neither the REST key nor the MCP header can follow a redirect.
      signal, redirect: 'manual', method: call ? 'POST' : 'GET',
      headers: call ? { 'Content-Type': 'application/json', 'x-api-key': key } : undefined,
      body: call ? JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: call }) : undefined,
    });
    if (!response.ok) throw new GeoError(response.status);
    const json = record(await response.json());
    if (!call) return json;
    const result = record(json.result);
    if (json.id !== 1 || json.jsonrpc !== '2.0' || json.error || result.isError || !result.structuredContent) throw new GeoError(502);
    return record(result.structuredContent);
  }
  async function search(queryText: string, center?: Coordinate) {
    const data = await invoke('/v1/geocode/search', { text: queryText, limit: '8', format: 'json',
      bias: center ? 'proximity:' + lonLat(center) : 'countrycode:none' });
    return places(data.results);
  }
  switch (query.action) {
    case 'search': return search(query.query, query.center);
    case 'area': {
      const data = await invoke('/v1/geocode/reverse', { lat: query.point.latitude.toFixed(2),
        lon: query.point.longitude.toFixed(2), limit: '1', format: 'json' });
      const p = record(rows(data.results)[0]);
      return [...new Set([p.district || p.suburb, p.city || p.town || p.county, p.country]
        .map(v => text(v, 70)).filter(Boolean))].join(', ').slice(0, 150);
    }
    case 'nearby': {
      const { category, source, area } = query;
      const point = query.center ?? (area ? (await search(area))[0]?.coordinate : undefined);
      if (!point) return [];
      const radius = query.center ? 2500 : 6000;
      if (source === 'guide') {
        const result = await invoke('/v1/mcp', {}, { name: 'search_places', arguments: {
          ...location(point), category: categories[category], radius_meters: radius, limit: 5,
        } });
        return places(result.results, true);
      }
      const result = await invoke('/v2/places', { categories: categories[category], limit: '8',
        filter: 'circle:' + lonLat(point) + ',' + radius, bias: 'proximity:' + lonLat(point) });
      return places(rows(result.features).map(f => record(f).properties), true);
    }
    case 'route': {
      const fetchRoute = async (mode: string) => {
        const result = await invoke('/v1/routing', {
          waypoints: [query.from, query.to].map(p => p.latitude + ',' + p.longitude).join('|'),
          mode, units: 'metric', format: 'geojson', lang: 'en',
        });
        const first = rows(result.features)[0];
        if (!first) throw new GeoError(404);
        return routeLeg(first, mode);
      };
      try { return await fetchRoute(modes[query.mode]); }
      catch (error) {
        // Never retry rejected credentials, quotas, cancellations or network errors.
        if (query.mode !== 'transit' || !(error instanceof GeoError) || ![400, 404, 422].includes(error.status)) throw error;
        return fetchRoute('approximated_transit');
      }
    }
    case 'walking': {
      const { from, candidates, onward } = query;
      const matrix = async (sources: Coordinate[], targets: Coordinate[]) => {
        const data = await invoke('/v1/mcp', {}, { name: 'calculate_route_matrix', arguments: {
          sources: sources.map(location), targets: targets.map(location), mode: 'walk', units: 'metric',
        } });
        if (data.time_units && text(data.time_units, 20).toLowerCase() !== 'seconds') throw new GeoError(502);
        const cells = rows(data.sources_to_targets);
        if (cells.length !== sources.length) throw new GeoError(502);
        return cells.map(row => {
          if (rows(row).length !== targets.length) throw new GeoError(502);
          return rows(row).map(cell => record(cell).time);
        });
      };
      // Two narrow matrices rather than an expensive all-pairs query.
      const [times] = await matrix([from], onward ? [...candidates, onward] : candidates);
      const baseline = times[candidates.length];
      let second: unknown[][] | undefined;
      if (onward && finite(baseline)) {
        try { second = await matrix(candidates, [onward]); }
        catch (error) { if (signal.aborted) throw error; } // The first walk remains useful.
      }
      return candidates.map((_, i): WalkEstimate => walkingEstimate(times[i], second?.[i]?.[0], baseline));
    }
  }
}

const reply = (value: unknown, status = 200) => Response.json(value, {
  status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
});
const failure = (status: number) => reply({ error: 'Map request failed' }, status);
const maxBytes = 4096;

async function readInput(request: Request) {
  if (Number(request.headers.get('content-length')) > maxBytes || !request.body) return;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let input = '';
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel(); return; }
      input += decoder.decode(value, { stream: true });
    }
    return requestSchema.safeParse(JSON.parse(input + decoder.decode())).data;
  } catch { return; }
}

export async function handleGeo(request: Request, key?: string, send: typeof fetch = fetch): Promise<Response> {
  const apiKey = key?.trim();
  if (request.method === 'GET') return reply({ geoapify: !!apiKey });
  if (request.method !== 'POST') return failure(405);
  if (request.headers.get('origin') !== new URL(request.url).origin) return failure(403);
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return failure(415);
  if (!apiKey) return failure(503);
  const query = await readInput(request);
  if (!query) return failure(400);

  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (request.signal.aborted) return failure(408);
  request.signal.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(cancel, 12000);
  try {
    const result = await run(query, apiKey, controller.signal, send);
    return controller.signal.aborted ? failure(408) : reply(result);
  } catch (error) {
    if (controller.signal.aborted) return failure(408);
    if (error instanceof GeoError) {
      if (error.status === 401 || error.status === 403) return failure(503);
      if (error.status === 429) return failure(429);
      if (error.status === 404) return failure(404);
    }
    return failure(502);
  } finally {
    clearTimeout(timer);
    request.signal.removeEventListener('abort', cancel);
  }
}
