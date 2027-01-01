import { t } from '../../packages/tabitomo-core/src/i18n';
import { browserJournal } from './browserJournal';
import { geoAvailable, withGeoapify } from './geo';
import type { MapKit } from '@apple/mapkit-loader';
import { setDeviceTextRuntime } from '../../packages/tabitomo-core/src/device';
import {
  TravelSession, withAppleGuide, type Coordinate, type MapServices,
} from '../../packages/tabitomo-core/src/travel';

// A domain-restricted public Maps token, never an Apple signing key.
const token = import.meta.env.VITE_MAPKIT_TOKEN?.trim();
// Keep existing token-based deployments intact. Apple map data stays on Apple maps.
const apple = !!token && import.meta.env.VITE_MAP_PROVIDER !== 'maplibre';
let loading: Promise<MapKit> | undefined;
export function mapkit() {
  if (!token) throw new Error(t('Open this route in Apple Maps.'));
  if (loading) return loading;
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_, reject) => { timer = setTimeout(reject, 15000); });
  loading = Promise.race([
    import('@apple/mapkit-loader').then(m => m.load({
      token, libraries: ['full-map', 'services'], data: { tabitomo: 'maps' },
    })),
    limit,
  ]).catch(() => {
    loading = undefined;
    // The loader reuses an existing script. After a failed fetch it cannot
    // receive another load event, so remove only our failed tag before retry.
    if (!('mapkit' in window)) document.querySelector('script[data-tabitomo="maps"]')?.remove();
    throw new Error(t('Apple Maps could not load. Check the connection or enter a place manually.'));
  }).finally(() => clearTimeout(timer));
  return loading;
}
const coordinate = ({ latitude, longitude }: Coordinate) => ({ latitude, longitude });

const base: MapServices = {
  renderer: apple ? 'mapkit' : 'maplibre',
  canLocate: !!navigator.geolocation && window.isSecureContext,
  modes: [],
  locate(signal, purpose) {
    return new Promise((resolve, reject) => {
      let watch: number | undefined;
      let finished = false;
      function finish() {
        finished = true;
        if (watch !== undefined) navigator.geolocation.clearWatch(watch);
        signal.removeEventListener('abort', cancel);
      }
      function cancel() { finish(); reject(new Error(t('Cancelled.'))); }
      if (signal.aborted) return cancel();
      signal.addEventListener('abort', cancel, { once: true });
      const success = (position: GeolocationPosition) => {
        finish();
        // Browser timestamps are epoch milliseconds. Some WebKit location
        // sources report microseconds. Normalize before applying the age limit.
        const timestamp = position.timestamp >= 1e15 ? position.timestamp / 1000 : position.timestamp;
        resolve({ point: coordinate(position.coords), accuracy: position.coords.accuracy, timestamp });
      };
      const error = () => {
        finish();
        reject(new Error(t('Location is unavailable. Enter a city or neighborhood instead.')));
      };
      const live = purpose === 'progress';
      const options = { enableHighAccuracy: live, maximumAge: live ? 10000 : 60000, timeout: 14000 };
      // A watch can be cancelled immediately when the Plan is hidden. Use a single
      // reading per refresh instead of keeping a high-accuracy sensor running.
      if (live && navigator.geolocation.watchPosition) {
        watch = navigator.geolocation.watchPosition(success, error, options);
        if (finished) navigator.geolocation.clearWatch(watch);
      } else navigator.geolocation.getCurrentPosition(success, error, options);
    });
  },
};

const maps: MapServices = !apple ? base : {
  ...base, provider: 'Apple Maps', modes: ['walking', 'driving', 'cycling'],
  async area(point, signal) {
    if (!token) return;
    const kit = await mapkit();
    signal.throwIfAborted();
    const { results } = await new kit.Geocoder().reverseLookup(point, { signal });
    const place = results[0];
    if (place) return [place.subLocality, place.locality, place.country].filter(Boolean).join(', ');
  },
  async search(query, center, signal) {
    const kit = await mapkit();
    signal.throwIfAborted();
    try {
      const response = await new kit.Search().search(query, { coordinate: center, signal });
      return response.places.flatMap(place => place.name && place.coordinate ? [{
        name: place.name, address: place.formattedAddress ?? undefined, coordinate: coordinate(place.coordinate),
      }] : []);
    } catch { throw new Error(t('Could not find this place. Try another name or enter it manually.')); }
  },
  async route(from, to, mode, signal) {
    if (mode === 'transit') throw new Error(t('Open Apple Maps to check transit.'));
    const kit = await mapkit();
    signal.throwIfAborted();
    const transportType = mode === 'walking' ? kit.TransportType.Walking
      : mode === 'cycling' ? kit.TransportType.Cycling : kit.TransportType.Automobile;
    const { routes } = await new kit.Directions().route({ origin: from, destination: to, transportType, signal });
    const route = routes[0];
    if (!route || route.transportType !== transportType) throw new Error(t('No matching route available.'));
    return {
      meters: route.distance, seconds: route.expectedTravelTime, name: route.name,
      line: route.steps.flatMap(step => step.path.map(coordinate)),
      steps: route.steps.map(step => step.instructions).filter(Boolean),
    };
  },
};

interface PromptModel {
  availability(): Promise<'available' | 'downloadable' | 'downloading' | 'unavailable'>;
  create(options?: { initialPrompts: { role: 'system'; content: string }[]; signal?: AbortSignal }):
    Promise<{ prompt(text: string, options: { signal?: AbortSignal }): Promise<string>; destroy(): void }>;
}
const device = (window as Window & { LanguageModel?: PromptModel }).LanguageModel;
if (device) setDeviceTextRuntime({
  async status() {
    const status = await device.availability();
    return status === 'available' ? 'ready' : status === 'unavailable' ? 'unavailable' : 'download';
  },
  async prepare() { (await device.create()).destroy(); },
  async generate(system, prompt, signal) {
    const session = await device.create({ initialPrompts: system ? [{ role: 'system', content: system }] : [], signal });
    try { return await session.prompt(prompt, { signal }); } finally { session.destroy(); }
  },
});

/** Service discovery carries no user data. Pure static hosts keep the keyless map. */
export async function discoverMaps(signal: AbortSignal) {
  if (apple || webTravel.maps.provider) return;
  if (await geoAvailable(signal) && !signal.aborted) webTravel.enableMapServices(withGeoapify(base));
}

export const webTravel = new TravelSession(withAppleGuide(maps), browserJournal);
