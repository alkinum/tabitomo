import { File, Paths } from 'expo-file-system';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { MODE_LIST, deviceTextStatus, TravelSession, buildStop, buildTrip, today, sampleTrip, SAMPLES, historyView, type HistoryEditor, currentDay, progressForDay } from '@tabitomo/core';
import { travelStorage } from './platform';

async function journalRoundTrip(travel: TravelSession) {
  if (await travelStorage.read() !== null) return 'skipped-existing';
  const first = new TravelSession(travel.maps, travelStorage);
  await first.load();
  first.saveTrip({ destination: 'Test city', language: 'en', firstDate: today(), dayCount: 2 }, false);
  first.selectDay(1);
  first.saveStop({ name: '駅', minutes: 30, scene: 'sightseeing', note: '' });
  first.markStop(currentDay(first.snapshot().journal)!.stops[0].id, 'visited');
  first.saveStop({ name: 'Market', minutes: 15, scene: 'shopping', note: '' });
  first.markStop(currentDay(first.snapshot().journal)!.stops[1].id, 'skipped');
  first.saveFootprint({ name: 'Cafe', area: 'Kyoto', date: '2024-02-29', note: 'Window seat' });
  await first.flush();
  const next = new TravelSession(travel.maps, travelStorage);
  await next.load();
  const restoredStops = currentDay(next.snapshot().journal)?.stops;
  const restored = restoredStops?.[0]?.name === '駅' && !!restoredStops[0].visitedAt && !!restoredStops[1]?.skipped
    && next.snapshot().journal.footprints[0]?.note === 'Window seat' && !!next.snapshot().journal.sync;
  next.clearAll();
  await next.flush();
  return restored && (await travelStorage.read()) === null ? 'passed' : 'failed';
}

/** Explicit, simulator-only integration check using public landmarks and an in-memory trip. */
export async function checkTravelServices(travel: TravelSession, showBooking: boolean) {
  if (Platform.OS !== 'ios' || Device.isDevice !== false) return;
  const output = new File(Paths.document, 'tabitomo-travel-services.json');
  await travel.findPlaces('Yasaka Shrine', true);
  let places = travel.snapshot().results.length;
  travel.clearPlaces();
  await travel.routeDay();
  // MapKit coverage depends on the regional service. Exercise a second public route
  // on networks that cannot calculate directions for the Japanese sample.
  let region = 'Kyoto';
  if (!travel.snapshot().legs[0]?.line.length) {
    region = 'Beijing';
    const trip = buildTrip({ destination: region, firstDate: today(), language: 'zh', dayCount: 1 });
    trip.days[0].stops = [
      buildStop({ name: 'Tiananmen', scene: 'sightseeing', minutes: 30, note: '',
        coordinate: { latitude: 39.9087, longitude: 116.3975 } }),
      buildStop({ name: 'Donghuamen', scene: 'sightseeing', minutes: 30, note: '',
        coordinate: { latitude: 39.9149, longitude: 116.4049 } }),
    ];
    travel.addTrip(trip);
    await travel.findPlaces('王府井', true);
    places = travel.snapshot().results.length;
    travel.clearPlaces();
    await travel.routeDay();
  }
  const legs = travel.snapshot().legs.filter(Boolean).length;
  const pin = region === 'Beijing' ? { latitude: 39.91, longitude: 116.4 } : { latitude: 35, longitude: 135.78 };
  const area = await travel.maps.area?.(pin, new AbortController().signal).catch(() => undefined);
  const device = await deviceTextStatus();
  const journal = await journalRoundTrip(travel).catch(() => 'failed');
  // simctl sets a public origin on the disposable simulator before this scene is launched.
  await travel.compare(1, true);
  const fromHere = Object.values(travel.snapshot().comparison?.routes || {}).filter(Boolean).length;
  const location = await travel.maps.locate(new AbortController().signal).then(({ point }) =>
    Math.abs(point.latitude - 39.9087) < .01 && Math.abs(point.longitude - 116.3975) < .01).catch(() => false);
  const progress = await travel.maps.locate(new AbortController().signal, 'progress').then(fix => {
    const sample = buildStop({ name: 'Tiananmen', scene: 'sightseeing', minutes: 30, note: '',
      coordinate: { latitude: 39.9087, longitude: 116.3975 } });
    const day = { ...currentDay(travel.snapshot().journal)!, stops: [sample] };
    return progressForDay(day, today(), [], new Date(),
      { point: fix.point, accuracy: fix.accuracy!, timestamp: fix.timestamp! }).next?.location?.close === true;
  }).catch(() => false);
  if (showBooking) {
    const day = currentDay(travel.snapshot().journal)!;
    travel.saveStop({ ...day.stops[1], at: region === 'Beijing' ? '09:45' : '10:45' }, day.stops[1].id);
  }
  await travel.compare(0);
  const options = travel.snapshot().comparison?.routes;
  const modes = Object.fromEntries(MODE_LIST.map(mode => {
    const route = options?.[mode];
    return [mode, route ? { meters: Math.round(route.meters), seconds: Math.round(route.seconds),
      vertices: route.line.length, instructions: route.steps?.length || 0, etaOnly: !!route.etaOnly } : null];
  }));
  const signal = new AbortController().signal;
  const stops = currentDay(travel.snapshot().journal)!.stops;
  const nearby = await travel.maps.nearby?.('cafe', region, stops[0].coordinate, signal, 'guide').catch(() => []);
  const estimates = await travel.maps.walking?.(stops[0].coordinate!, [stops[1].coordinate!], undefined, signal)
    .catch(() => undefined);
  const guide = { places: nearby?.length ?? 0, walkMinutes: estimates?.[0]?.walkMinutes };
  output.create({ overwrite: true });
  output.write(JSON.stringify({ region, places, legs, modes, area, device, journal, fromHere, location, progress, guide, status: 'finished' }));
}

export function sampleHistory(scene: string, travel: TravelSession): HistoryEditor | undefined {
  if (!['travel-history', 'travel-footprints', 'travel-log', 'travel-atlas'].includes(scene)) return;
  const dates = ['2025-11-09', '2025-04-04', '2024-12-31'];
  const memories = ['Maples and a walk through Gion.', 'A long afternoon on the Left Bank.', 'New Year by the bay.'];
  SAMPLES.forEach((sample, i) => {
    const trip = sampleTrip(sample);
    trip.firstDate = dates[i];
    trip.completed = true;
    trip.memory = memories[i];
    travel.addTrip(trip);
    trip.days[0].stops.slice(0, 2).forEach((stop, j) => travel.recordVisit(trip.id, stop.id, {
      date: dates[i], time: j ? '11:30' : '09:15', note: '',
    }));
  });
  travel.saveFootprint({ name: 'Kamo River', date: dates[0], area: 'Kyoto', time: '16:40',
    coordinate: { latitude: 35.003, longitude: 135.771 }, note: 'Herons in the shallows at sunset.' });
  const view = historyView(scene === 'travel-history' ? 'trips' : 'footprints');
  if (scene === 'travel-atlas') { view.map = true; view.year = '2025'; view.month = '11'; }
  if (scene === 'travel-log') return { kind: 'footprint', id: travel.snapshot().journal.footprints[0].id, from: view };
  return { kind: 'history', view };
}
