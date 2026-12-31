import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, arrangeDay, blankStop, buildStop, buildTrip, changeDay, changePosition, currentDay, currentRoute, dayDirections, departureDates, departureFields, departureNow, departurePreview, departureStop, etaAdvice, guideMessages,
  localIdea, mapsURL, navigationURL, nearbyEditor, nearbyOrder, nearbyPlace, parseGuideResult, placementOptions,
  PlanMonitor, planPreview, progressCount, progressForDay, readJournal, reliableFix, routeSummary,
  sampleTrip, SAMPLES, schedule, START_OF_DAY, stopActions, stopDraft, stopFields, stopPosition, suggestedPosition, today,
  TravelSession, tripContext, tripDayIndex, visitLabel, visitMarker, watchLocalDay,
  type Day, type GuideRequest, type LocationFix, type MapServices, type Place, type RouteLeg, type Stop,
} from './travel';

const instant = new Date(2028, 1, 29, 11, 45);
const date = today(instant);
const point = { latitude: 35, longitude: 135.85 };
const fix: LocationFix = { point, accuracy: 8, timestamp: +instant };
const leg: RouteLeg = { seconds: 601, meters: 850, line: [] };
const make = (name: string, longitude: number, options?: Partial<Stop>) =>
  buildStop({ ...blankStop(), name, coordinate: { ...point, longitude }, ...options });
const example = (): Day => ({ start: '09:00', mode: 'walking', stops: [
  make('Garden', 135.8), make('Museum', 135.82, { via: 'transit', transfer: 21 }),
  make('Shop', 135.851, { transfer: 12, scene: 'shopping' }), make('Lunch', 135.87, { at: '13:45' }),
] });
const setup = async (maps: Partial<MapServices> = {}) => {
  let data: string | null = null;
  const travel = new TravelSession({ canLocate: false, modes: [], async locate() { throw new Error('Denied'); }, ...maps },
    { async read() { return data; }, async write(value) { data = value; }, async remove() { data = null; } });
  const trip = buildTrip({ firstDate: date, destination: 'Kyoto', language: 'ja', dayCount: 3 });
  trip.days[0] = example();
  await travel.load();
  travel.addTrip(trip);
  return { travel, trip, raw: () => currentDay(travel.snapshot().journal)!, active: () => currentRoute(travel.snapshot().journal)!,
    saved: async () => { await travel.flush(); return data; } };
};

test('local wall-clock visits survive reload, position changes, ordinary edits and cross-day moves', async () => {
  const { travel, trip, active, saved } = await setup();
  const [first, museum, shop, lunch] = active().stops;
  travel.markStop(museum.id, 'visited', instant);
  assert.equal(active().stops[1].visitedAt, '2028-02-29T11:45');
  assert.equal(visitLabel(active().stops[1], date), 'Visited 11:45');
  assert.equal(visitMarker(active().stops[1], 1).glyph, '✓');
  assert.deepEqual(stopActions(1, active().stops).filter(x => x.id === 'next' || x.id === 'skip'), []);
  travel.makeNext(shop.id);
  assert.deepEqual(active().stops.map(s => s.id), [shop.id, museum.id, first.id, lunch.id]);
  assert.equal(active().stops[3].at, '13:45');
  assert.equal(active().stops[1].transfer, undefined);
  const draft = stopDraft({ ...stopFields(active().stops[1], 0), note: 'Ticket' });
  travel.saveStop(draft, museum.id, 0, false, START_OF_DAY);
  travel.saveStop(draft, museum.id, 1);
  assert.match(visitLabel(active().stops[0], addDays(date, 1))!, /Feb 29, 2028.*11:45/);
  const journal = readJournal(await saved());
  assert.equal(currentDay(journal)!.stops[0].visitedAt, '2028-02-29T11:45');
  assert.equal(currentDay(journal)!.stops[0].note, 'Ticket');
  assert.equal(tripDayIndex(trip, instant), 0);
  assert.equal(tripDayIndex(trip, new Date(2028, 2, 1)), 1);
  assert.equal(tripDayIndex(trip, new Date(2028, 2, 3)), -1);
  travel.markStop(museum.id, 'pending');
  assert.equal(currentDay(readJournal(await saved()))!.stops[0].visitedAt, undefined);
  travel.deleteTrip(trip.id);
  assert.doesNotMatch((await saved()) ?? '', /Museum|11:45/);
});

test('insertions and edits can use the first slot, a named predecessor or the end without changing IDs', async () => {
  const { travel, active } = await setup();
  const [first, museum, shop, lunch] = active().stops;
  assert.equal(stopPosition(active(), first.id), START_OF_DAY);
  assert.equal(stopPosition(active(), museum.id), first.id);
  assert.equal(stopPosition(active(), lunch.id), '');
  assert.equal(placementOptions(active(), museum.id)[museum.id], undefined);
  travel.saveStop(lunch, lunch.id, 0, false, START_OF_DAY);
  assert.deepEqual(active().stops.map(s => s.id), [lunch.id, first.id, museum.id, shop.id]);
  assert.equal(active().stops[2].transfer, 21);
  travel.saveStop(lunch, lunch.id, 0, false, '');
  assert.equal(active().stops[3].id, lunch.id);
  travel.saveStop(shop, shop.id, 0, true, first.id);
  assert.equal(active().stops[1].transfer, 12);
  assert.equal(active().stops[2].transfer, undefined);
  assert.throws(() => travel.saveStop(shop, shop.id, 0, false, shop.id), /preceding stop/);
  travel.saveStop({ ...blankStop(), name: 'Station', transfer: 11 }, undefined, 0, true, START_OF_DAY);
  assert.equal(active().stops[0].transfer, undefined);
  assert.equal(active().stops[0].name, 'Station');
});

test('skipping bypasses a stop everywhere and preserves its original manual times for restore', async () => {
  const routes: number[][] = [];
  const { travel, active, raw, saved } = await setup({ modes: ['walking', 'transit'],
    async route(from, to) { routes.push([from.longitude, to.longitude]); return leg; } });
  const [, museum, shop] = active().stops;
  await travel.routeDay();
  routes.length = 0;
  travel.markStop(museum.id, 'skipped');
  assert.equal(travel.snapshot().legs[0], undefined);
  assert.deepEqual(travel.snapshot().legs[1], leg);
  assert.deepEqual(active().stops.map(s => s.name), ['Garden', 'Shop', 'Lunch']);
  assert.equal(raw().stops[1].skipped, true);
  assert.equal(schedule(raw())[1].transfer, undefined);
  assert.equal(routeSummary(raw(), []).visits[1].arrival, 600);
  assert.equal(tripContext(travel.snapshot()).stops![1].travelMinutes, undefined);
  assert.equal(placementOptions(raw())[museum.id], undefined);
  await travel.routeDay();
  assert.deepEqual(routes, [[135.8, 135.851], [135.851, 135.87]]);
  await travel.compare(0);
  assert.deepEqual(routes[2], [135.8, 135.851]);
  travel.saveStop({ ...active().stops[1], note: 'Pick up parcel' }, shop.id);
  assert.equal(currentRoute(readJournal(await saved()))!.stops[1].transfer, undefined);
  travel.markStop(museum.id, 'pending');
  assert.equal(active().stops[1].transfer, 21);
  assert.equal(active().stops[2].transfer, 12);
  assert.equal(active().stops[2].note, 'Pick up parcel');
  travel.markStop(museum.id, 'skipped');
  travel.manualConnection(0, 'cycling', '8');
  assert.equal(active().stops[1].transfer, 8);
  travel.markStop(museum.id, 'pending');
  assert.equal(active().stops[2].transfer, undefined);
  assert.equal(currentRoute(readJournal(await saved()))!.stops[2].transfer, undefined);
  travel.markStop(museum.id, 'skipped');
  assert.equal(active().stops[1].transfer, 8);
  travel.markStop(active().stops[0].id, 'skipped');
  assert.equal(active().stops[0].via, undefined);
  assert.equal(active().stops[0].transfer, undefined);
  for (const stop of active().stops) travel.markStop(stop.id, 'skipped');
  assert.equal(active().stops.length, 0);
  assert.equal(progressCount(raw()).skipped, 4);
  for (const stop of raw().stops) travel.markStop(stop.id, 'pending');
  assert.deepEqual(active().stops.map(s => s.name), ['Garden', 'Museum', 'Shop', 'Lunch']);
});

test('reordering puts the instruction last and limits the short response switch to local classic Qwen3', () => {
  const request: GuideRequest = { kind: 'arrange', prompt: '  Visit the market first.  ', context: { area: 'Kyoto' },
    language: 'en', phraseLanguage: 'ja', scene: 'shopping', search: false };
  for (const model of ['qwen3:4b', 'Qwen/Qwen3-4B-Q8_0.gguf', 'qwen3:30b-a3b', 'qwen3']) {
    const [system, user] = guideMessages(request, [], model);
    assert.match(String(system.content), /\n\/no_think$/);
    const payload = JSON.parse(String(user.content));
    assert.equal(Object.keys(payload).pop(), 'question');
    assert.equal(payload.question, 'Visit the market first.');
    assert.doesNotMatch(String(user.content), /no_think|qwen3/i);
  }
  for (const model of [undefined, 'llama3', 'qwen3.5:4b', 'Qwen3-4B-Instruct-2507', 'qwen3:4b-thinking', 'qwen3-vl:4b']) {
    assert.doesNotMatch(String(guideMessages(request, [], model)[0].content), /no_think/);
  }
  for (const kind of ['ask', 'plan', 'phrases'] as const) {
    assert.doesNotMatch(String(guideMessages({ ...request, kind }, [], 'qwen3:4b')[0].content), /no_think/);
  }
});

test('AI and offline ordering cannot move visited stops, target skipped places, or receive visit timestamps', async () => {
  const { travel, raw, active } = await setup();
  const [, museum, shop] = active().stops;
  travel.markStop(museum.id, 'visited', instant);
  travel.markStop(shop.id, 'skipped');
  const context = tripContext(travel.snapshot());
  const request: GuideRequest = { kind: 'arrange', prompt: 'Group my stops', context,
    language: 'en', phraseLanguage: 'ja', scene: 'shopping', search: false };
  const prompt = JSON.stringify(guideMessages(request, []));
  assert.match(prompt, /visited/i);
  assert.doesNotMatch(prompt, /11:45|visitedAt|Shop|135\.82/);
  assert.throws(() => parseGuideResult('{"order":[2,1,3]}', request, []), /visited/);
  assert.throws(() => arrangeDay(raw(), [2, 1, 3]));
  assert.throws(() => travel.applyOrder([1, 2, 3, 4]));
  assert.equal(nearbyOrder(active().stops)[1].id, museum.id);
  assert.equal(planPreview(travel.snapshot(), [], true)!.rows.length, 3);
  travel.applyOrder([1, 2, 3]);
  assert.equal(raw().stops[2].id, shop.id);
  assert.equal(raw().stops[2].skipped, true);
  assert.equal(active().stops[1].visitedAt, '2028-02-29T11:45');
});

test('v1 journals without progress still load, incompatible marks fail closed, and place drafts cannot forge visits', () => {
  const trip = sampleTrip(SAMPLES[0]);
  const read = () => readJournal(JSON.stringify({ version: 1, trips: [trip], saved: [] }));
  assert.equal(progressCount(currentDay(read())!).left, 3);
  const stop = trip.days[0].stops[0];
  for (const extra of [{ visitedAt: 10 }, { visitedAt: '2027-02-29T10:10' }, { skipped: 'false' },
    { visitedAt: '2028-02-29T24:00' }, { skipped: true, visitedAt: '2028-02-29T11:45' }, { transferFrom: 'a' }, { departAt: 720 }, { visitedAt: '2028-02-29T11:45', departAt: -1 }]) {
    Object.assign(trip.days[0].stops, { 0: { ...stop, ...extra } });
    assert.throws(read);
  }
  const untrusted = { ...stop, visitedAt: '2028-02-29T11:45', skipped: true as const };
  assert.equal(buildStop(untrusted).visitedAt, undefined);
  assert.equal(buildStop(untrusted).skipped, undefined);
});

test('a nearby unvisited shop can be suggested without moving stops, and reservations take priority', () => {
  const day = example();
  const view = () => progressForDay(day, date, [], instant, fix);
  const before = JSON.stringify(day);
  assert.equal(view().next?.stop.name, 'Garden');
  assert.equal(view().nearby?.stop.name, 'Shop');
  assert.equal(view().nearby?.location?.close, true);
  assert.equal(JSON.stringify(day), before);
  day.stops[3].at = '12:05';
  const booking = view().next!;
  assert.equal(booking.stop.name, 'Lunch');
  assert.equal(booking.timing, 'Fixed 12:05 · in 20 min');
  assert.equal(view().nearby, undefined);
  assert.equal(view().idea, undefined);
  assert.match(etaAdvice(booking, leg), /11 min est.*Leave by 11:54/);
  assert.match(etaAdvice(booking, { seconds: 21 * 60 }), /1 min late/);
  assert.match(etaAdvice(booking, { seconds: 19 * 60, transitEstimate: 'approximate' }), /approx.*Leave now/);
  day.stops[3].visitedAt = date + 'T11:44';
  day.stops[0].skipped = true;
  assert.equal(view().next?.stop.name, 'Museum');
  assert.equal(view().next?.mode, 'walking'); // the first place no longer has an incoming transit leg
  day.stops[2].visitedAt = date + 'T11:41';
  assert.equal(view().nearby, undefined);
  assert.equal(view().idea?.category, 'restaurant');
  day.stops[1].skipped = true;
  assert.equal(view().next, undefined);
  assert.equal(view().label, '2 visited · 0 left · 2 skipped');
});

test('today and overnight reminders respect leap-day wall time and never infer visits from poor fixes', () => {
  const day = example();
  const view = (when: Date) => progressForDay(day, date, [], when, fix);
  assert.equal(view(new Date(2028, 1, 28, 11, 45)).next, undefined);
  assert.equal(view(new Date(2028, 2, 1, 11, 45)).next, undefined);
  assert.equal(view(new Date(2028, 1, 29, 13, 45)).next?.timing, 'Fixed 13:45 · now');
  assert.equal(view(new Date(2028, 1, 29, 13, 51)).next?.timing, 'Fixed 13:45 · 6 min ago');
  assert.equal(view(new Date(2028, 1, 29, 18, 0)).next?.stop.name, 'Garden');
  for (const change of [{ accuracy: 400 }, { accuracy: -1 }, { timestamp: +instant - 61000 },
    { timestamp: +instant + 9000 }, { point: { latitude: 100, longitude: 0 } }]) {
    const unreliable = { ...fix, ...change };
    assert.equal(reliableFix(unreliable, +instant), false);
    assert.equal(progressForDay(day, date, [], instant, unreliable).nearby, undefined);
  }
  const overnight: Day = { start: '23:30', mode: 'walking', stops: [
    { ...day.stops[0], visitedAt: date + 'T23:31' }, { ...day.stops[2], transfer: 0 },
  ] };
  const midnight = new Date(2028, 2, 1, 0, 5);
  assert.equal(progressForDay(overnight, date, [], midnight).next?.timing, 'Planned 00:30 +1 · in 25 min');
  assert.equal(progressForDay(overnight, date, [], new Date(2028, 2, 1, 2)).live, false);
  assert.equal(progressCount(day).visited, 0);
});

test('quick navigation passes an exact destination and travel mode without sharing the origin or auto-starting an ambiguous match', () => {
  const destination = { name: 'Shops & food', coordinate: point };
  for (const mode of ['walking', 'cycling', 'driving', 'transit'] as const) {
    const url = new URL(navigationURL(destination, 'Kyoto', mode));
    assert.equal(url.origin + url.pathname, 'https://maps.apple.com/directions');
    assert.equal(url.searchParams.get('mode'), mode);
    assert.equal(url.searchParams.get('destination'), '35, 135.85');
    assert.equal(url.searchParams.has('source'), false);
    assert.equal(url.searchParams.has('start'), mode !== 'transit');
  }
  const text = new URL(navigationURL({ name: 'Lunch', address: '1 A & B?mode=transit' }, '', 'walking'));
  assert.equal(text.searchParams.get('destination'), '1 A & B?mode=transit');
  assert.equal(text.searchParams.has('start'), false);
  assert.deepEqual(text.searchParams.getAll('mode'), ['walking']);
});

test('time-based map options filter distant matches, duplicates and visited places, then open a review before insertion', () => {
  const day = example();
  const [first, second] = day.stops;
  first.visitedAt = date + 'T09:45';
  assert.deepEqual([7, 10, 12, 15, 19, 22].map(h => localIdea(h).category),
    ['bakery', 'sights', 'restaurant', 'cafe', 'restaurant', 'convenience']);
  const suggested = { name: 'Bistro', coordinate: { ...point, latitude: 35.002 } };
  const matches: Place[] = [{ ...first, coordinate: point }, { name: 'A market', coordinate: day.stops[2].coordinate },
    { name: 'Too far', coordinate: { ...point, latitude: 35.01 } }, { name: 'Cafe', coordinate: { ...point, latitude: 35.003 } }, suggested];
  const match = nearbyPlace(matches, day, fix)!;
  assert.equal(match.place.name, 'Bistro');
  const editor = nearbyEditor(day, match.place, localIdea(12));
  assert.equal(editor.stop.scene, 'food');
  assert.equal(editor.afterId, first.id);
  assert.equal(day.stops[1], second);
  delete first.visitedAt;
  assert.equal(nearbyEditor(day, match.place, localIdea(12)).afterId, START_OF_DAY);
});

const settle = () => new Promise<void>(resolve => setImmediate(resolve));

test('the foreground monitor samples only after a tap, stops on hide and discards a late answer from a previous request', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: +instant });
  const waiting: { resolve(value: LocationFix): void; signal: AbortSignal }[] = [];
  const source = { maps: { canLocate: true, modes: [], locate(signal, purpose) {
    assert.equal(purpose, 'progress');
    return new Promise<LocationFix>(resolve => waiting.push({ signal, resolve }));
  } } satisfies MapServices };
  const monitor = new PlanMonitor(source);
  monitor.setVisible(true);
  t.mock.timers.tick(61000);
  assert.equal(waiting.length, 0);
  monitor.setTracking(true);
  assert.equal(waiting.length, 1);
  monitor.setVisible(false);
  assert.ok(waiting[0].signal.aborted);
  t.mock.timers.tick(180000);
  assert.equal(waiting.length, 1);
  monitor.setVisible(true);
  waiting[1].resolve({ ...fix, timestamp: Date.now() });
  await settle();
  assert.equal(monitor.view(example(), date, []).nearby?.stop.name, 'Shop');
  waiting[0].resolve({ ...fix, point: { latitude: 1, longitude: 1 }, timestamp: Date.now() });
  await settle();
  assert.equal(monitor.snapshot().fix?.point, point);
  t.mock.timers.tick(25000);
  waiting[2].resolve({ ...fix, point: example().stops[0].coordinate!, timestamp: Date.now() });
  await settle();
  assert.equal(monitor.view(example(), date, []).title, 'Almost there');
  monitor.setTracking(false);
  assert.equal(monitor.snapshot().fix, undefined);
  t.mock.timers.tick(180000);
  assert.equal(waiting.length, 3);
  monitor.setTracking(true);
  t.mock.timers.tick(20001);
  await settle();
  assert.equal(monitor.snapshot().tracking, false);
  assert.ok(waiting[3].signal.aborted);
  assert.match(monitor.snapshot().issue!, /unavailable/);
  monitor.setVisible(false);
});

test('local reminders never call map tools or change Guide. Explicit ETA and places expire on target or position changes', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: +instant });
  const day = example();
  day.stops[3].at = '18:00';
  const origin = { ...point, latitude: 35.000389, longitude: 135.80051 };
  let here = origin;
  const requests: unknown[] = [];
  const { travel, saved } = await setup({
    canLocate: true, modes: ['walking'], renderer: 'maplibre', provider: 'Geoapify',
    async locate() { return { point: here, accuracy: 10, timestamp: Date.now() }; },
    async route(from, to, mode) { requests.push({ from, to, mode }); return leg; },
    async nearby(category, area, center, _signal, source) {
      requests.push({ category, area, center, source });
      return [{ name: 'Soba', coordinate: { ...origin, latitude: 35.001 } }];
    },
  });
  travel.setFocus({ kind: 'area', name: 'Gion' });
  const monitor = new PlanMonitor(travel);
  monitor.setVisible(true);
  monitor.setTracking(true);
  await settle();
  const view = () => monitor.view(day, date, []);
  assert.deepEqual(requests, []);
  assert.equal(view().title, 'Almost there');
  assert.equal(view().canCheck, true);
  await monitor.checkEta(view().next!);
  await monitor.findNearby(view().idea!.category);
  assert.deepEqual(requests, [{ from: origin, to: day.stops[0].coordinate, mode: 'walking' },
    { category: 'restaurant', area: '', center: origin, source: 'manual' }]);
  assert.equal(view().match?.place.name, 'Soba');
  assert.equal(view().match?.place.source, 'geoapify');
  assert.equal(view().credited, true);
  assert.match(view().etaLabel!, /11 min/);
  day.stops[0].visitedAt = date + 'T11:44';
  assert.equal(view().etaLabel, undefined);
  delete day.stops[0].visitedAt;
  here = { ...origin, latitude: 35.002 };
  t.mock.timers.tick(25000);
  await settle();
  assert.equal(view().etaLabel, undefined);
  assert.equal(view().match, undefined);
  assert.equal(requests.length, 2);
  assert.deepEqual(travel.snapshot().focus, { kind: 'area', name: 'Gion' });
  assert.doesNotMatch((await saved())!, /35\.000389|135\.80051|Soba/);
  day.stops[0].source = 'apple';
  assert.equal(view().canCheck, false);
  monitor.setVisible(false);
  assert.equal(monitor.snapshot().fix, undefined);
  assert.equal(monitor.snapshot().places, undefined);
});

test('denial, imprecise location and aborted providers leave manual directions available without retry loops', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: +instant });
  let calls = 0;
  const signals: AbortSignal[] = [];
  const maps: MapServices = {
    canLocate: true, modes: ['walking'],
    async locate() {
      if (++calls === 1) throw new Error('Denied');
      return { ...fix, accuracy: calls === 2 ? 5000 : 8, timestamp: Date.now() };
    },
    route(_a, _b, _c, signal) { signals.push(signal); return new Promise(() => {}); },
    nearby(_a, _b, _c, signal) { signals.push(signal); return new Promise(() => {}); },
  };
  const day = example();
  const monitor = new PlanMonitor({ maps });
  monitor.setVisible(true);
  monitor.setTracking(true);
  await settle();
  assert.equal(monitor.snapshot().tracking, false);
  assert.ok(monitor.view(day, date, []).next);
  assert.equal(monitor.view(day, date, []).canCheck, false);
  t.mock.timers.tick(90000);
  assert.equal(calls, 1);
  monitor.setVisible(false);
  monitor.setVisible(true);
  assert.match(monitor.snapshot().issue!, /unavailable/);
  monitor.setTracking(true);
  assert.equal(monitor.snapshot().issue, undefined);
  await settle();
  assert.match(monitor.snapshot().issue!, /too approximate/);
  assert.equal(monitor.snapshot().fix, undefined);
  monitor.setTracking(true);
  await settle();
  const a = monitor.checkEta(monitor.view(day, date, []).next!);
  const b = monitor.findNearby('restaurant');
  monitor.setVisible(false);
  await Promise.all([a, b]);
  assert.equal(signals.length, 2);
  assert.ok(signals.every(signal => signal.aborted));
  assert.equal(monitor.snapshot().fix, undefined);
  assert.equal(monitor.snapshot().places, undefined);
  assert.equal(monitor.snapshot().eta, undefined);
});

test('a departure follows the date on the clock even when a sheet spans midnight', () => {
  assert.deepEqual(departureNow(date, new Date(2028, 1, 29, 23, 58)), { dayOffset: 0, time: '23:58' });
  assert.deepEqual(departureNow(date, new Date(2028, 2, 1, 0, 2)), { dayOffset: 1, time: '00:02' });
  assert.deepEqual(departureNow('2027-12-31', new Date(2028, 0, 1)), { dayOffset: 1, time: '00:00' });
  assert.equal(departureNow(date, new Date(2028, 2, 2, 0, 2)), undefined);
  assert.equal(departureNow(date, new Date(2028, 1, 28)), undefined);
  assert.match(departureDates(date)[0], /Feb 29/);
  assert.match(departureDates(date)[1], /Mar 1/);
  const day = example();
  day.stops[0].visitedAt = date + 'T23:58';
  day.stops[0].departAt = 1442;
  assert.deepEqual(departureFields(day, date), { dayOffset: 1, time: '00:02' });
});

test('resuming after a delay previews only pending arrivals, honors bookings and never changes a visit or exports an actual departure', async () => {
  const { travel, raw, active, saved } = await setup();
  const [garden, museum, shop, lunch] = raw().stops;
  travel.markStop(museum.id, 'visited', instant);
  assert.equal(departureStop(raw()), undefined);
  assert.throws(() => travel.adjustDeparture(museum.id, '12:10', 0));
  travel.markStop(garden.id, 'visited', instant);
  assert.equal(departureStop(raw())?.id, museum.id);
  const before = schedule(raw());
  const preview = departurePreview(raw(), [], museum.id, '13:10', 0)!;
  assert.equal(preview.changes.length, 2);
  assert.match(preview.changes[0].detail, /11:33 → 13:22/);
  assert.match(preview.changes[1].detail, /Earliest 13:45 → 14:22 · 37 min late for 13:45/);
  assert.equal(preview.incomplete, true);
  assert.deepEqual(schedule(raw()), before);
  assert.throws(() => travel.adjustDeparture(museum.id, '25:55', 0));
  assert.throws(() => travel.adjustDeparture(museum.id, '13:10', 2));
  travel.adjustDeparture(museum.id, '13:10', 0);
  const revised = schedule(raw());
  assert.equal(revised[1].arrival, before[1].arrival);
  assert.equal(revised[1].departure, before[1].departure);
  assert.equal(revised[1].actualDeparture, 790);
  assert.equal(revised[1].stop.visitedAt, date + 'T11:45');
  assert.equal(revised[3].stop.at, lunch.at);
  assert.equal(revised[2].stop.transfer, shop.transfer);
  assert.equal(revised[2].arrival, 802);
  assert.equal(revised[3].conflict, 37);
  assert.doesNotMatch(JSON.stringify(tripContext(travel.snapshot())), /13:10|11:45|departAt/);
  const restored = currentDay(readJournal(await saved()))!;
  assert.deepEqual(departureFields(restored, date), { time: '13:10', dayOffset: 0 });
  assert.equal(schedule(restored)[2].arrival, 802);
  travel.saveStop({ ...active().stops[1], note: 'Tickets' }, museum.id);
  assert.equal(schedule(raw())[1].actualDeparture, 790);
  travel.adjustDeparture(museum.id, '', 0);
  assert.equal(schedule(raw())[2].arrival, before[2].arrival);
  travel.adjustDeparture(museum.id, '00:18', 1);
  assert.equal(schedule(raw())[2].arrival, 1470);
  travel.markStop(garden.id, 'pending');
  assert.equal(schedule(raw())[1].actualDeparture, undefined);
  travel.markStop(museum.id, 'pending');
  assert.equal(raw().stops[1].departAt, undefined);
});

test('mid-trip directions use only unvisited waypoints in the new order and omit the device origin', () => {
  const day = example();
  assert.equal(dayDirections(day).fromHere, false);
  day.stops[0].visitedAt = date + 'T10:45';
  day.stops[2].skipped = true;
  const { places, mode, fromHere, mixed } = dayDirections(day);
  assert.equal(fromHere, true);
  assert.equal(mixed, true);
  const url = new URL(mapsURL(places, 'Kyoto', mode, fromHere));
  assert.equal(url.searchParams.has('source'), false);
  assert.deepEqual(url.searchParams.getAll('waypoint'), ['35, 135.82']);
  assert.equal(url.searchParams.get('destination'), '35, 135.87');
  day.stops[3].visitedAt = date + 'T11:45';
  assert.equal(dayDirections(day).mode, 'transit');
  day.stops[1].visitedAt = date + 'T11:46';
  assert.equal(dayDirections(day).fromHere, false);
  assert.equal(dayDirections(day).title, 'Review day in Maps');
});

test('a clock change while traveling refreshes Today without notifying on ordinary minutes', t => {
  const start = new Date(2028, 1, 29, 16, 40);
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: +start });
  const updates: string[] = [];
  const unsubscribe = watchLocalDay(() => updates.push(today()));
  t.mock.timers.tick(120000);
  assert.deepEqual(updates, []);
  t.mock.timers.setTime(+new Date(2028, 2, 1, 0, 10));
  t.mock.timers.tick(61000);
  assert.deepEqual(updates, ['2028-03-01']);
  unsubscribe();
});

test('the local calendar changes at midnight, and a tight scheduled stop suppresses optional detours', t => {
  const start = new Date(2028, 1, 29, 23, 59, 59);
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: +start });
  const dates: string[] = [];
  const unsubscribe = watchLocalDay(() => dates.push(today()));
  t.mock.timers.tick(1500);
  assert.deepEqual(dates, ['2028-03-01']);
  unsubscribe();
  t.mock.timers.tick(86400000);
  assert.equal(dates.length, 1);
  const day = example();
  const close = { ...fix, point: day.stops[0].coordinate! };
  assert.equal(progressForDay(day, date, [], instant, close).idea, undefined);
  day.stops[0].minutes = 90;
  day.stops[3].at = '13:00';
  const report = progressForDay(day, date, [], instant, fix);
  assert.equal(report.next?.stop.name, 'Lunch');
  assert.equal(report.nearby, undefined);
  assert.equal(report.idea, undefined);
});

test('a mode chosen after a day change is kept even without a new manual duration', async () => {
  const { travel, active } = await setup();
  const [, museum] = active().stops;
  travel.saveStop({ ...blankStop(), name: 'Hotel' }, undefined, 1);
  travel.selectDay(0);
  travel.saveStop({ ...museum, transfer: undefined, via: 'cycling' }, museum.id, 1);
  assert.equal(active().stops[1].via, 'cycling');
  assert.equal(active().stops[1].transfer, undefined);
});

test('previewing a different day or slot can return to the original connection without losing edits', async () => {
  const { raw, travel } = await setup();
  const [first, second, third] = raw().stops;
  const initial = stopFields(second, 0, first.id);
  const edited = { ...initial, transfer: '17', enteredTime: true };
  const changed = changeDay(edited, 1);
  assert.equal(changed.afterId, '');
  assert.equal(changed.transfer, '');
  const back = changePosition(changeDay(changed, 0), third.id);
  assert.equal(back.via, '');
  const restored = changePosition(back, first.id);
  assert.equal(restored.transfer, '17');
  assert.equal(restored.via, 'transit');
  travel.saveStop(stopDraft(restored), second.id, restored.day, restored.enteredTime, restored.afterId);
  assert.equal(raw().stops[1].transfer, 17);
  assert.equal(raw().stops[1].id, second.id);
});

test('only connections following a confirmed departure affect the remaining time summary', () => {
  const day = example();
  day.stops[0].visitedAt = date + 'T07:20';
  day.stops[1].visitedAt = date + 'T08:20';
  day.stops[1].departAt = 8 * 60 + 30;
  delete day.stops[1].transfer;
  day.stops[3].transfer = 10;
  const report = routeSummary(day, []);
  assert.equal(report.departAt, 510);
  assert.equal(report.missing, 0);
  assert.equal(report.complete, true);
  assert.equal(report.travelMinutes, 22);
  assert.equal(report.legCount, 2);
  assert.equal(report.end, 14 * 60 + 45);
  delete day.stops[1].departAt;
  assert.equal(routeSummary(day, []).missing, 1);
});

test('resuming a finished day after midnight never wakes the location sensor', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: +instant });
  let requests = 0;
  const { travel } = await setup({ canLocate: true, async locate() {
    requests++;
    return { ...fix, timestamp: Date.now() };
  } });
  const monitor = PlanMonitor.forDay(travel, date);
  monitor.setVisible(true);
  monitor.setTracking(true);
  await settle();
  assert.equal(requests, 1);
  monitor.setVisible(false);
  t.mock.timers.tick(86400000);
  monitor.setVisible(true);
  assert.equal(monitor.snapshot().tracking, false);
  assert.equal(requests, 1);
  monitor.setVisible(false);
});

test('detour suggestions respect out-of-order visits and the time budget before a fixed stop', async () => {
  const { travel, raw } = await setup();
  const [first, second, shop] = raw().stops;
  travel.setFocus({ kind: 'stop', id: first.id });
  travel.markStop(second.id, 'visited', instant);
  assert.equal(suggestedPosition(travel.snapshot(), second.name), undefined);
  assert.equal(suggestedPosition(travel.snapshot(), shop.name), second.id);
  const day = example();
  day.stops[1].at = '13:00';
  day.stops[1].transfer = 5;
  assert.equal(progressForDay(day, date, [], instant, fix).nearby, undefined);
  const invalid = JSON.parse(JSON.stringify(travel.snapshot().journal));
  invalid.trips[0].days[0].stops[1].transferFrom = shop.id;
  assert.throws(() => readJournal(JSON.stringify(invalid)), /origin/);
});
