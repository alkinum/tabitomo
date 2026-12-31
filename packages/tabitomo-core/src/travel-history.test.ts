import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  blankStop, buildFootprint, buildStop, buildTrip, currentDay, currentTrip, emptyJournal, historyList, historyView,
  dayDirections, progressCount, readJournal, travelHistory, TravelSession, tripContext, visitFields, type MapServices,
} from './travel';

const date = new Date('2025-04-22T19:00:00');
const draft = { destination: 'Kyoto', language: 'ja' as const, firstDate: '2024-12-31', dayCount: 3 };
const manual = { name: 'Tea room', area: 'Kyoto', note: 'Spring rain', date: '2024-02-29' };
function historyTrip() {
  const trip = buildTrip(draft);
  trip.days[1].stops.push(buildStop({ ...blankStop(), name: 'Gallery' }));
  return trip;
}
async function createTravel(locate: MapServices['locate'] = async () => { throw new Error('Unexpected GPS request'); }) {
  let disk: string | null = null;
  const travel = new TravelSession({
    renderer: 'mapkit', provider: 'Apple Maps', modes: ['walking'], canLocate: true, locate,
    async search() { throw new Error('No search'); }, async route() { throw new Error('No routes'); },
  }, {
    async read() { return disk; }, async write(value) { disk = value; }, async remove() { disk = null; },
  });
  await travel.load();
  return { travel, read: () => readJournal(disk), journal: () => travel.snapshot().journal };
}

test('older journals gain an empty log and past plans never imply a visit', () => {
  const trip = historyTrip();
  const old = readJournal(JSON.stringify({ version: 1, trips: [trip], day: 1, saved: [] }));
  assert.deepEqual(old.footprints, []);
  assert.equal(travelHistory(old, historyView(), '2024-12-30').trips.length, 0);
  const history = travelHistory(old, historyView(), '2025-02-01');
  assert.deepEqual(history.years, ['2025', '2024']);
  assert.equal(history.trips[0].status, 'Past plan');
  assert.equal(history.footprints.length, 0);
  assert.equal(travelHistory(old, { ...historyView(), year: '2025', month: '01', query: 'galLERy' }, '2025-02-01').trips[0].day, 1);
  assert.equal(travelHistory(old, { ...historyView(), year: '2024', month: '12' }, '2025-02-01').trips[0].day, 0);
  assert.equal(travelHistory(old, { ...historyView(), year: '2024', month: '01' }, '2025-02-01').trips.length, 0);
});

test('visits follow actual dates across months, a day move and a pin correction without duplicates', async () => {
  const { travel, read, journal } = await createTravel();
  const trip = historyTrip();
  const stop = trip.days[1].stops[0];
  travel.addTrip(trip);
  travel.selectDay(1);
  const form = visitFields(trip, 1, stop, date);
  assert.deepEqual(form, { date: '2025-01-01', time: '09:00', note: '' });
  travel.recordVisit(trip.id, stop.id, { ...form, date: '2025-03-14', note: 'Quiet room upstairs' }, date);
  travel.saveStop({ ...stop, name: 'New Gallery', coordinate: { latitude: 1, longitude: 2 } }, stop.id, 2);
  const view = { ...historyView('footprints'), year: '2025', month: '03' };
  const log = travelHistory(journal(), view, '2025-04-22');
  assert.equal(log.trips[0].day, 2);
  assert.equal(log.footprints.length, 1);
  assert.equal(log.footprints[0].name, 'New Gallery');
  assert.equal(log.footprints[0].note, 'Quiet room upstairs');
  assert.equal(log.footprints[0].day, 2);
  assert.equal(historyList(journal(), { ...view, query: 'upstairs' }, 'mapkit').pins.length, 1);
  travel.saveTrip({ ...draft, destination: 'Other' }, false);
  const selected = journal().selected;
  travel.recordVisit(trip.id, stop.id);
  assert.equal(journal().selected, selected);
  await travel.flush();
  assert.equal(travelHistory(read(), historyView()).footprints.length, 0);
  assert.doesNotMatch(JSON.stringify(read()), /upstairs/);
  travel.selectTrip(trip.id, 2);
  travel.markStop(stop.id, 'skipped');
  assert.throws(() => travel.recordVisit(trip.id, stop.id, form, date));
  assert.equal(travelHistory(journal(), historyView()).footprints.length, 0);
});

test('manual trips, notes and footprints persist, can be corrected, and stay outside model context', async () => {
  const { travel, read, journal } = await createTravel();
  const trip = historyTrip();
  travel.addTrip(trip);
  travel.saveTrip({ ...draft, completed: true, memory: 'Private trip note' }, true);
  travel.selectDay(1);
  travel.recordVisit(trip.id, trip.days[1].stops[0].id, { date: '2025-01-02', time: '13:03', note: 'Private check-in' }, date);
  travel.saveFootprint(manual, undefined, date);
  await travel.flush();
  assert.equal(currentTrip(read())?.memory, 'Private trip note');
  assert.equal(currentTrip(read())?.completed, true);
  assert.equal(currentDay(read())?.stops[0].visitNote, 'Private check-in');
  assert.equal(read().footprints[0].date, '2024-02-29');
  assert.doesNotMatch(JSON.stringify(tripContext(travel.snapshot(), true)), /Private|Spring rain|Tea room/);
  const id = journal().footprints[0].id;
  travel.saveFootprint({ ...manual, name: 'Coffee shop', time: '16:00' }, id, date);
  assert.equal(journal().footprints.length, 1);
  assert.equal(journal().footprints[0].name, 'Coffee shop');
  travel.deleteTrip(trip.id);
  assert.equal(travelHistory(journal(), historyView()).footprints.length, 1);
  travel.removeFootprint(id);
  assert.throws(() => travel.saveFootprint(manual, id, date));
  await travel.flush();
  assert.equal(read().footprints.length, 0);
  assert.equal(read().trips.length, 0);
});

test('reject malformed dates, future records, duplicate IDs, bad pins and orphaned notes', async () => {
  const { travel, journal } = await createTravel();
  for (const change of [{ date: '2025-02-29' }, { time: '24:00' }, { name: '  ' }, { note: 'x'.repeat(1001) },
    { coordinate: { latitude: 0, longitude: 181 } }, { date: '2025-04-23' }])
    assert.throws(() => travel.saveFootprint({ ...manual, ...change }, undefined, date));
  const trip = historyTrip();
  travel.addTrip(trip);
  assert.throws(() => travel.recordVisit(trip.id, trip.days[1].stops[0].id, { ...manual, date: '2025-04-23', time: '01:00' }, date));
  assert.throws(() => readJournal(JSON.stringify({ ...journal(), footprints: [buildFootprint(manual, trip.id)] })));
  assert.throws(() => readJournal(JSON.stringify({ ...journal(), footprints: {} })));
  trip.days[1].stops[0].visitNote = 'orphan';
  assert.throws(() => readJournal(JSON.stringify(journal())));
});

test('location is requested once only for a pin draft, discards stale fixes and never infers a visit', async () => {
  let calls = 0;
  const { travel, read } = await createTravel(async (_signal, purpose) => {
    assert.equal(purpose, 'progress');
    calls++;
    return { point: { latitude: 1.23456789, longitude: 103 }, accuracy: calls === 2 ? 200 : 8,
      timestamp: Date.now() - (calls === 3 ? 70000 : 0) };
  });
  assert.equal(calls, 0);
  assert.equal(await travel.footprintLocation(), '1.234568, 103');
  assert.equal(await travel.footprintLocation(), undefined);
  assert.equal(await travel.footprintLocation(), undefined);
  assert.equal(calls, 3);
  await travel.flush();
  assert.deepEqual(read(), emptyJournal());
  assert.equal(travel.snapshot().focus.kind, 'trip');
});

test('paginated footprints preserve monthly order and do not plot Apple results on a third-party map', () => {
  const journal = emptyJournal();
  journal.footprints = Array.from({ length: 42 }, (_, i) => buildFootprint({ ...manual,
    date: i === 0 ? '2024-01-31' : manual.date, source: i === 3 ? 'apple' : undefined,
    coordinate: { latitude: i, longitude: i } }));
  const view = historyView('footprints');
  const page = historyList(journal, view, 'maplibre');
  assert.equal(page.more, true);
  assert.equal(page.groups[0].title, 'February 2024');
  assert.equal(page.pins.length, 39);
  const full = historyList(journal, { ...view, limit: 80 }, 'mapkit');
  assert.equal(full.groups[1].title, 'January 2024');
  assert.equal(full.more, false);
  assert.equal(full.pins.length, 42);
});

test('a completed day reviews the route as a whole and does not present unmarked stops as tasks', () => {
  const trip = historyTrip();
  const day = trip.days[1];
  day.stops[0].visitedAt = '2025-01-01T08:32';
  day.stops.push(buildStop({ ...blankStop(), name: 'Mall' }));
  assert.equal(dayDirections(day).fromHere, true);
  assert.equal(dayDirections(day, true).title, 'Review day in Maps');
  assert.equal(dayDirections(day, true).places.length, 2);
  assert.equal(progressCount(day, true).label, '1 visited · 1 unmarked');
});

test('a new footprint can start at the world view, never the open trip or an automatic location', async () => {
  const { travel } = await createTravel();
  const trip = historyTrip();
  trip.days[1].stops[0].coordinate = { latitude: 1, longitude: 2 };
  travel.addTrip(trip);
  travel.selectDay(1);
  assert.ok(await travel.pickOnMap(''));
  assert.equal(travel.snapshot().pinOverview, true);
  assert.equal(travel.snapshot().pinCenter, undefined);
  const queries: string[] = [];
  travel.maps.search = async name => {
    queries.push(name);
    return [{ name, coordinate: { latitude: 3, longitude: 4 } }];
  };
  assert.ok(await travel.pickOnMap('', undefined, 'Queens'));
  assert.deepEqual(travel.snapshot().pinCenter, { latitude: 3, longitude: 4 });
  assert.ok(await travel.pickOnMap('5, 6', undefined, 'Queens'));
  assert.deepEqual(travel.snapshot().pinCenter, { latitude: 5, longitude: 6 });
  assert.deepEqual(queries, ['Queens']);
  assert.equal(travel.snapshot().journal.footprints.length, 0);
});
