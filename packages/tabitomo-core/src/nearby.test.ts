import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { setDeviceTextRuntime } from './device';
import { normalizeSettings } from './settings';
import {
  answerPlaces, currentDay, guidePlaces, legDetail, MapServiceUnavailable, mapPoint, nearbyIntent, placeCategory,
  readJournal, routeLabel, sampleTrip, schedule, SAMPLES, TravelSession, walkLabel, walkingLimits, withAppleGuide,
  type MapServices, type Place, type RouteLeg,
} from './travel';

const start = { latitude: 34.995, longitude: 135.785 };
const candidate = { latitude: 35.0022, longitude: 135.7808 };
const end = { latitude: 35.00361, longitude: 135.77861 };
const place = { name: 'River Café', coordinate: candidate, address: 'Street 32' };
const maps: MapServices = {
  renderer: 'maplibre', canLocate: false, modes: [],
  async locate() { throw new Error('Location should not be requested'); },
};
const device = normalizeSettings({ inference: { ...normalizeSettings().inference, mode: 'device' } });
afterEach(() => setDeviceTextRuntime());
async function session(options: Partial<MapServices> = {}) {
  let stored = '';
  const travel = new TravelSession({ ...maps, ...options }, {
    async read() { return null; }, async write(data) { stored = data; }, async remove() { stored = ''; },
  });
  await travel.load();
  travel.addTrip(sampleTrip(SAMPLES[0]));
  const state = travel.snapshot();
  travel.setFocus({ kind: 'stop', id: currentDay(state.journal)!.stops[0].id });
  return { travel, saved: () => stored };
}

test('keyless placement uses previous stops or an explicit overview, with separate search and route discovery', async () => {
  const { travel } = await session();
  await travel.pickOnMap('', 0);
  assert.deepEqual(travel.snapshot().pinCenter, currentDay(travel.snapshot().journal)!.stops[2].coordinate);
  travel.saveTrip({ destination: 'Boston', firstDate: '2027-01-01', dayCount: 2, language: 'en' }, false);
  await travel.pickOnMap('', 0);
  assert.equal(travel.snapshot().pinOverview, true);
  assert.equal(travel.snapshot().pinCenter, undefined);
  travel.clearPlaces();
  await travel.pickOnMap('1, 2', 0);
  assert.equal(travel.snapshot().pinOverview, false);
  assert.deepEqual(travel.snapshot().pinCenter, { latitude: 1, longitude: 2 });
  travel.clearPlaces();
  travel.enableMapServices({ ...maps, renderer: 'mapkit', provider: 'Apple Maps' });
  assert.equal(travel.maps.provider, undefined);
  travel.enableMapServices({ ...maps, provider: 'Geoapify', async search() { throw new Error('offline'); } });
  await travel.pickOnMap('', 1);
  assert.equal(travel.snapshot().pinOverview, true);
  await travel.compare(0);
  assert.equal(travel.snapshot().comparison, undefined);
  assert.equal(travel.snapshot().error, undefined);
});

test('category detection distinguishes named and general queries, translation and local intent', () => {
  assert.equal(placeCategory('Cafés', true), 'cafe');
  assert.equal(placeCategory('咖啡馆', true), 'cafe');
  assert.equal(nearbyIntent('Où trouver un café ?'), 'cafe');
  assert.equal(nearbyIntent('Find a café'), 'cafe');
  assert.equal(placeCategory('stations', true), 'station');
  assert.equal(nearbyIntent('附近的便利店'), 'convenience');
  assert.equal(nearbyIntent('Where is the nearest ATM?'), 'atm');
  assert.equal(placeCategory('Hotel Paris', true), undefined);
  assert.equal(nearbyIntent('去下一站顺路的咖啡馆有哪些？'), 'cafe');
  assert.equal(nearbyIntent('近くの美術館は？'), 'museum');
  assert.equal(nearbyIntent('Find a park around here'), 'park');
  assert.equal(nearbyIntent('How do I say coffee in French?'), undefined);
  assert.equal(nearbyIntent('How can I ask where the nearest station is in Spanish?'), undefined);
  assert.equal(nearbyIntent('怎么用日语问附近有没有咖啡馆？'), undefined);
  assert.equal(nearbyIntent('用英文詢問附近的餐廳在哪裡'), undefined);
  assert.equal(nearbyIntent('用中文推荐附近的咖啡厅'), 'cafe');
  assert.equal(nearbyIntent('Can I take photos in a museum?'), undefined);
});

test('walk caps stay distinct from detour limits, dwell times and transport durations', () => {
  const extra = { maxExtraWalkMinutes: 5 };
  const walk = { maxWalkMinutes: 10 };
  for (const request of ['找家咖啡馆，绕行不能超过 5 分钟。', '最多多走五分钟', '繞路５分鐘以內',
    'a café with a detour of up to 5 minutes', 'no more than 5 extra minutes', '寄り道は5分以内'])
    assert.deepEqual(walkingLimits(request), extra, request);
  for (const request of ['within a 10-minute walk', 'at most 10 minutes on foot', '徒步游，步行十分钟内有博物馆吗', '徒歩10分以内のカフェ',
    '步行不超过10分钟', '도보 10분 이내'])
    assert.deepEqual(walkingLimits(request), walk, request);
  assert.deepEqual(walkingLimits('walk at most 10 min, under 6 minutes extra'), { ...walk, ...extra });
  assert.deepEqual(walkingLimits('绕行少于五分钟'), { maxExtraWalkMinutes: 4 });
  assert.equal(walkingLimits('Meet for coffee in 20 minutes and walk to the station.'), undefined);
  assert.equal(walkingLimits('10 分钟后坐车去咖啡馆，停留不超过 30 分钟。'), undefined);
  assert.equal(walkingLimits('A train journey of under 5 minutes'), undefined);
});

test('an explicit detour cap is enforced before inference and unknown walking times never qualify', async () => {
  const far = { name: 'Long detour', coordinate: end };
  const other = { name: 'Unknown detour', coordinate: start };
  const services: MapServices = { ...maps, provider: 'Geoapify', async nearby() { return [far, place, other]; },
    async walking() { return [{ walkMinutes: 6, extraWalkMinutes: 9 }, { walkMinutes: 9, extraWalkMinutes: 3 }, { walkMinutes: 4 }]; },
  };
  const question = '去下一站的路上找一家咖啡馆，绕行不能超过 5 分钟。';
  const { travel } = await session(services);
  let body = '';
  setDeviceTextRuntime({ async status() { return 'ready'; }, async generate(_, prompt) {
    body = prompt;
    return 'Try this.\nPLACES: ["Long detour", "River Café", "Unknown detour"]';
  } });
  await travel.generate('ask', question, device);
  assert.deepEqual(JSON.parse(body).walkingLimits, { maxExtraWalkMinutes: 5 });
  assert.doesNotMatch(body, /Long detour|Unknown detour/);
  assert.deepEqual(travel.snapshot().answers[0].places, [place.name]);
  const controller = new AbortController();
  const ask = (prompt: string, origin = start as typeof start | undefined, next = far as Place | undefined) =>
    guidePlaces(services, prompt, [], 'Kyoto', origin, next, controller.signal);
  const short = await ask('Find cafés within a 7-minute walk');
  assert.deepEqual(short.places.map(p => p.name), [far.name, other.name]);
  const none = await ask('Find cafés with a detour of at most 2 minutes');
  assert.equal(none.lookup, 'no-fit');
  assert.deepEqual(none.places, []);
  assert.equal((await ask(question, start, { name: 'No pin' })).lookup, 'need-onward');
  assert.equal((await guidePlaces(services, question, [], 'Kyoto', undefined, far, controller.signal)).lookup, 'need-origin');
});

test('Guide uses verified places and rounded walking costs and never sends raw pins or addresses to the model', async () => {
  const { travel, saved } = await session({
    provider: 'Geoapify',
    async nearby(category, area, anchor, _signal, source) {
      assert.equal(category, 'cafe');
      assert.equal(source, 'guide');
      assert.equal(area, 'Kiyomizu-dera, Kyoto');
      assert.deepEqual(anchor, start);
      return [place, { name: 'Bad', coordinate: { latitude: 200, longitude: 2 } }];
    },
    async walking(from, targets, next) {
      assert.deepEqual(from, start);
      assert.deepEqual(targets, [candidate]);
      assert.deepEqual(next, end);
      return [{ walkMinutes: 11, extraWalkMinutes: 4 }];
    },
  });
  let body = '';
  setDeviceTextRuntime({ async status() { return 'ready'; }, async generate(_, prompt) {
    body = prompt;
    return 'Try the café.\nPLACES: ["River Café","Fake"]';
  } });
  await travel.generate('ask', 'Where to find a coffee on the way?', device);
  assert.doesNotMatch(body, /Street 32|135\.78|35\.002|34\.995|temple terrace/);
  const data = JSON.parse(body);
  assert.equal(data.onward, 'Yasaka Shrine');
  assert.equal(data.candidates[0].walkMinutes, 11);
  assert.equal(data.candidates[0].extraWalkMinutes, 4);
  const answer = travel.snapshot().answers[0];
  assert.deepEqual(answer.places, [place.name]);
  const picked = answerPlaces(answer)[0];
  assert.deepEqual(picked.coordinate, candidate);
  assert.equal(walkLabel(picked, answer.onward), '11 min walk · +4 min via this stop to Yasaka Shrine');
  await travel.flush();
  assert.doesNotMatch(saved(), /River Café|walkMinutes|35\.002/);
  travel.saveStop({ ...picked, scene: 'food', minutes: 25, note: '' });
  await travel.flush();
  assert.equal(currentDay(readJournal(saved()))?.stops[3].source, 'geoapify');
  assert.doesNotMatch(saved(), /walkMinutes|extraWalkMinutes/);
});

test('no matches or failed service cannot generate a verified pin, and explicit results override automatic lookup', async () => {
  for (const failure of [true, false]) {
    const { travel } = await session({ provider: 'Geoapify', nearby: async () => {
      if (failure) throw new Error('No service');
      return [];
    } });
    setDeviceTextRuntime({ async status() { return 'ready'; }, async generate() { return 'Advice.\nPLACES: ["Ghost"]'; } });
    await travel.generate('ask', 'Where can I find a café?', device);
    assert.deepEqual(travel.snapshot().answers[0].places, []);
    assert.equal(travel.snapshot().answers[0].lookup, failure ? 'unavailable' : 'no-matches');
  }
  let calls = 0;
  const result = await guidePlaces({ ...maps, async nearby() { calls++; return []; },
    async walking() { throw new Error('No directions'); } }, 'Where to eat?', [place], 'Kyoto', start, undefined, new AbortController().signal);
  assert.deepEqual(result.places, [place]);
  assert.equal(result.lookup, 'no-walking');
  assert.equal(calls, 0);
});

test('Guide validates model and web search settings before requesting any place context', async () => {
  let calls = 0;
  const { travel } = await session({ async nearby() { calls++; return []; } });
  await travel.generate('ask', 'Find a café', normalizeSettings());
  assert.match(travel.snapshot().error || '', /model/i);
  travel.setSearch(true);
  await travel.generate('ask', 'Find a café', device);
  assert.match(travel.snapshot().error || '', /DeepSeek key/i);
  assert.equal(calls, 0);
});

test('stalled optional location and walk requests are cancelled without blocking Guide', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let child!: AbortSignal;
  const noReply: MapServices = { ...maps,
    nearby: (_c, _a, _p, signal) => { child = signal; return new Promise(() => {}); },
    walking: (_f, _p, _n, signal) => { child = signal; return new Promise(() => {}); },
  };
  const parent = new AbortController();
  const pending = guidePlaces(noReply, 'Find a café', [], 'Kyoto', start, undefined, parent.signal);
  t.mock.timers.tick(6000);
  assert.equal((await pending).lookup, 'unavailable');
  assert.equal(child.aborted, true);
  const walking = guidePlaces(noReply, 'Which is closer?', [place], 'Kyoto', start, undefined, parent.signal);
  t.mock.timers.tick(8000);
  assert.deepEqual(await walking, { places: [place], lookup: 'no-walking' });
  assert.equal(child.aborted, true);
  assert.equal(parent.signal.aborted, false);
});

test('a provider outage stops route batches without dropping successful legs or manual times', async () => {
  let calls = 0;
  const { travel } = await session({ provider: 'Geoapify', modes: ['walking', 'driving', 'transit', 'cycling'],
    async route() {
      calls++;
      if (calls !== 2) throw new MapServiceUnavailable('Map service limit reached.');
      return { seconds: 250, meters: 300, line: [] };
    },
  });
  travel.manualConnection(0, 'walking', '14');
  await travel.routeDay();
  assert.equal(calls, 1);
  assert.match(travel.snapshot().notice!, /limit/);
  assert.equal(currentDay(travel.snapshot().journal)?.stops[1].transfer, 14);
  await travel.compare(0);
  assert.equal(calls, 3);
  assert.match(travel.snapshot().notice!, /limit/);
  assert.equal(travel.snapshot().comparison?.routes.walking?.seconds, 250);
});

test('superseding the guide cancels lookup before inference', async () => {
  let release!: (value: Place[]) => void;
  const { travel } = await session({ nearby: () => new Promise(resolve => { release = resolve; }) });
  let modelCalls = 0;
  setDeviceTextRuntime({ async status() { return 'ready'; }, async generate() { modelCalls++; return 'late'; } });
  const pending = travel.generate('ask', 'Find a café', device);
  assert.equal(travel.snapshot().job, 'finding');
  travel.setFocus({ kind: 'area', name: 'Another city' });
  release([place]);
  await pending;
  assert.equal(modelCalls, 0);
  assert.deepEqual(travel.snapshot().answers, []);
});

test('Apple area lookups and bounded walk comparisons stay on MapKit', async () => {
  const calls: string[] = [];
  const apple = withAppleGuide({
    ...maps, renderer: 'mapkit', provider: 'Apple Maps', modes: ['walking'],
    async search(query) { calls.push(query); return [place]; },
    async route(from, to, mode) {
      calls.push(mode);
      return { line: [from, to], seconds: from === start && to === end ? 900 : 540, meters: 1000 };
    },
  });
  const result = await guidePlaces(apple, 'Coffee?', [], 'Kyoto', start, { name: 'Shrine', coordinate: end },
    new AbortController().signal);
  assert.deepEqual(calls, ['Cafés', 'walking', 'walking', 'walking']);
  assert.equal(result.places[0].extraWalkMinutes, 3);
  assert.equal(mapPoint(result.places[0], 'maplibre'), undefined);
  assert.deepEqual(mapPoint(result.places[0], 'mapkit'), candidate);
});

test('transit estimates are explicit and manual journey times keep priority', () => {
  const trip = sampleTrip(SAMPLES[0]);
  trip.days[0].stops[1].transfer = 15;
  const transit: RouteLeg = { transitEstimate: 'approximate', line: [start, end], meters: 1700, seconds: 615 };
  assert.match(routeLabel(transit)!, /Approximate transit/);
  assert.match(routeLabel({ ...transit, etaOnly: true })!, /Approximate transit · ETA only/);
  const detail = legDetail(schedule(trip.days[0], [transit])[1]);
  assert.match(detail, /15 min manual/);
  assert.match(detail, /Approximate transit/);
  assert.match(routeLabel({ ...transit, transitEstimate: 'schedule' })!, /Scheduled estimate/);
});

test('a strict walking cap cannot fall through to an unsupported or invented recommendation', async () => {
  let calls = 0;
  setDeviceTextRuntime({ async status() { return 'ready'; }, async generate() { calls++; return 'Fake place'; } });
  const question = 'Find a café within a 5-minute walk';
  for (const provider of [
    {}, { async nearby() { return [place]; }, async walking() { return [{ walkMinutes: 8 }]; } },
    { async nearby(): Promise<Place[]> { throw new Error('offline'); }, async walking() { return []; } },
  ]) {
    const { travel } = await session(provider);
    travel.editDraft({ question });
    await travel.generate('ask', question, device);
    assert.deepEqual(travel.snapshot().answers, []);
    assert.match(travel.snapshot().error!, /unavailable|walking limit|lookup failed/);
    assert.equal(travel.snapshot().drafts.question, question);
    travel.setFocus({ kind: 'trip' });
    await travel.generate('ask', question, device);
    assert.match(travel.snapshot().error!, /pinned stop/);
  }
  assert.equal(calls, 0);
});

test('Apple nearby filters out regional search outliers before asking for walking time', async () => {
  const remote = { name: 'Other city', coordinate: { latitude: 35.7, longitude: 139.8 } };
  let calls = 0;
  const apple = withAppleGuide({ ...maps, provider: 'Apple Maps', async search() { return [remote, place]; },
    async route() { calls++; return { seconds: 60, meters: 80, line: [] }; },
  });
  const result = await guidePlaces(apple, 'Find a café nearby', [], 'Kyoto', start, undefined, new AbortController().signal);
  assert.deepEqual(result.places.map(p => p.name), [place.name]);
  assert.equal(calls, 1);
  assert.deepEqual(await apple.search!('Other city', start, new AbortController().signal), [remote, place]);
});

test('a time-limited place outside the known categories requires manual results, language help stays a text task', async () => {
  let generated = 0, lookups = 0;
  const { travel } = await session({
    async nearby() { lookups++; return []; },
    async walking() { lookups++; return [{ walkMinutes: 9 }]; },
    async search() { return [{ ...place, name: 'Book Shop' }]; },
  });
  setDeviceTextRuntime({ async status() { return 'ready'; }, async generate() { generated++; return 'Yes.\nPLACES: []'; } });
  for (const question of ['Find a bookstore within a 10-minute walk', '找一个步行十分钟内的书店']) {
    await travel.generate('ask', question, device);
    assert.match(travel.snapshot().error!, /Find nearby/);
    assert.equal(generated, 0);
    assert.equal(lookups, 0);
  }
  await travel.findPlaces('Book Shop');
  await travel.generate('ask', '翻译：步行十分钟以内能到咖啡店吗？', device);
  assert.equal(generated, 1);
  assert.equal(lookups, 0);
  await travel.generate('ask', '找一个步行十分钟内的书店', device);
  assert.equal(lookups, 1);
  assert.equal(generated, 2);
});
