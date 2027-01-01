import { requireNativeView, requireOptionalNativeModule } from 'expo';
import { File, Paths } from 'expo-file-system';
import { Platform, type ViewProps } from 'react-native';
import { t,
  JOURNAL_KEY, TravelSession, reviseJournal, withAppleGuide, newId, visitMarker, setDeviceTextRuntime, type Coordinate,
  type JournalStore, type MapServices, type Place, type RouteLeg, type Transport,
} from '@tabitomo/core';

interface NativeTravel {
  locate(id: string): Promise<{ point: Coordinate; area?: string }>;
  progressLocation(id: string): Promise<{ point: Coordinate; accuracy: number; timestamp: number }>;
  area(id: string, point: number[]): Promise<string>;
  search(id: string, query: string, center: number[]): Promise<Place[]>;
  route(id: string, from: number[], to: number[], mode: Transport): Promise<RouteLeg>;
  cancel(id: string): Promise<void>;
  modelAvailable(): Promise<boolean>;
  generate(id: string, system: string, prompt: string): Promise<string>;
  readJournal(): Promise<string | null>;
  writeJournal(data: string): Promise<void>;
  removeJournal(): Promise<void>;
}
const native = Platform.OS === 'ios' ? requireOptionalNativeModule<NativeTravel>('TabitomoTravel') : null;
const MapView = native ? requireNativeView<ViewProps & {
  itinerary: string;
  onStop?(event: { nativeEvent: { index: number } }): void;
  onCenter?(event: { nativeEvent: Partial<Coordinate> & { ready: boolean } }): void;
}>('TabitomoTravel') : null;

export function TripMap({ places, legs, onStop }: {
  places: Place[]; legs?: (RouteLeg | undefined)[]; onStop: (index: number) => void;
}) {
  if (!MapView) return null;
  const pins = places.flatMap((place, index) => {
    const { label, visited } = visitMarker(place, index);
    return place.coordinate ? [{ name: place.name, label, coordinate: place.coordinate, index, visited }] : [];
  });
  const lines = (legs ?? []).flatMap(leg => leg?.line.length ? [leg.line] : []);
  return <MapView style={{ height: 264, width: '100%' }} itinerary={JSON.stringify({ pins, lines })}
    onStop={event => onStop(event.nativeEvent.index)} />;
}

export function PinMap({ center, onChange }: { center?: Coordinate; onChange(point?: Coordinate): void }) {
  if (!MapView) return null;
  return <MapView style={{ height: 294, width: '100%' }} itinerary={JSON.stringify({ pins: [], lines: [], center, overview: !center })}
    onCenter={({ nativeEvent: { ready, latitude, longitude } }) =>
      onChange(ready && latitude !== undefined && longitude !== undefined ? { latitude, longitude } : undefined)} />;
}

async function request<T>(signal: AbortSignal | undefined, start: (module: NativeTravel, id: string) => Promise<T>) {
  if (!native) throw new Error(t('This feature needs the iOS app.'));
  const id = newId();
  const cancel = () => { void native.cancel(id).catch(() => undefined); };
  if (signal?.aborted) throw new Error(t('Cancelled.'));
  signal?.addEventListener('abort', cancel, { once: true });
  try { return await start(native, id); }
  finally { signal?.removeEventListener('abort', cancel); }
}
const pair = (point?: Coordinate) => point ? [point.latitude, point.longitude] : [];
const maps: MapServices = {
  renderer: native ? 'mapkit' : undefined, provider: native ? 'Apple Maps' : undefined,
  canLocate: !!native, modes: native ? ['walking', 'driving', 'transit', 'cycling'] : [],
  locate: (signal, purpose) => request(signal, (mod, id) =>
    purpose === 'progress' ? mod.progressLocation(id) : mod.locate(id)),
  area: (point, signal) => request(signal, (mod, id) => mod.area(id, pair(point))),
  search: native ? (query, center, signal) => request(signal, (mod, id) => mod.search(id, query, pair(center))) : undefined,
  route: native ? (from, to, mode, signal) => request(signal, (mod, id) => mod.route(id, pair(from), pair(to), mode)) : undefined,
};

export function installNativeTextModel() {
  if (native) setDeviceTextRuntime({
    async status() { return await native.modelAvailable() ? 'ready' : 'unavailable'; },
    generate: (system, prompt, signal) => request(signal, (mod, id) => mod.generate(id, system, prompt)),
  });
}

export const travelStorage: JournalStore = {
  prepare: Platform.OS === 'ios' ? reviseJournal : undefined,
  async read() {
    if (native) return native.readJournal();
    if (Platform.OS === 'web') return globalThis.localStorage.getItem(JOURNAL_KEY);
    const file = new File(Paths.document, JOURNAL_KEY);
    return file.exists ? file.text() : null;
  },
  async write(data) {
    if (native) return native.writeJournal(data);
    if (Platform.OS === 'web') return globalThis.localStorage.setItem(JOURNAL_KEY, data);
    const file = new File(Paths.document, JOURNAL_KEY);
    file.create({ overwrite: true });
    file.write(data);
  },
  async remove() {
    if (native) return native.removeJournal();
    if (Platform.OS === 'web') return globalThis.localStorage.removeItem(JOURNAL_KEY);
    const file = new File(Paths.document, JOURNAL_KEY);
    if (file.exists) file.delete();
  },
};

export const mobileTravel = new TravelSession(withAppleGuide(maps), travelStorage);
