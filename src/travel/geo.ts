import { t } from '../../packages/tabitomo-core/src/i18n';
import type { GeoQuery } from '../../server/geoapify';
import { MapServiceUnavailable, type MapServices, type Place, type RouteLeg, type WalkEstimate } from '../../packages/tabitomo-core/src/travel';

const endpoint = '/api/geo';
const options = {
  credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'same-origin',
} as const;

export async function geoAvailable(signal: AbortSignal) {
  try {
    const response = await fetch(endpoint, { ...options, signal });
    // A static host may send index.html for every unknown path.
    return response.ok && !!response.headers.get('content-type')?.startsWith('application/json')
      && (await response.json())?.geoapify === true;
  } catch { return false; }
}

async function query<T>(input: GeoQuery, signal: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(endpoint, {
      ...options, method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input), signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new MapServiceUnavailable(t('Map service unreachable. Check your connection or enter the details manually.'));
  }
  if (response.status === 429) throw new MapServiceUnavailable(t('Map service limit reached. Try again later or enter the details manually.'));
  if ([401, 403, 408, 503].includes(response.status) || !response.headers.get('content-type')?.startsWith('application/json'))
    throw new MapServiceUnavailable(t('Map service unavailable. Try again later or enter the details manually.'));
  if (response.status === 404) throw new Error(t('No matching route. Try a different mode.'));
  if (!response.ok)
    throw new Error(t('Map lookup unavailable. Try again or enter the details manually.'));
  return response.json();
}

export function withGeoapify(base: MapServices): MapServices {
  return {
    ...base, provider: 'Geoapify', modes: ['walking', 'driving', 'transit', 'cycling'],
    search: (queryText, center, signal) => query<Place[]>({ action: 'search', query: queryText, center }, signal),
    area: (point, signal) => query<string>({ action: 'area', point }, signal),
    route: (from, to, mode, signal) => query<RouteLeg>({ action: 'route', from, to, mode }, signal),
    nearby: (category, area, center, signal, source) =>
      query<Place[]>({ action: 'nearby', category, center, area: center ? '' : area, source }, signal),
    walking: (from, candidates, onward, signal) =>
      query<WalkEstimate[]>({ action: 'walking', from, candidates, onward }, signal),
  };
}
