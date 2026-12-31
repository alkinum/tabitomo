import { MAX_STOPS, samePlace, type Day, type Stop, type Trip } from './itinerary';
import type { Footprint } from './history';
import type { Journal } from './journal';

/** Metadata lives in the same protected file as the journal. Each change and
 * its revision reach disk together. Reading or selecting a day is not an edit. */
export interface JournalVersions {
  version: 1;
  epoch?: string;
  stamps: Stamp[];
  removed: string[];
}
interface Stamp {
  id: string;
  edit: number;
  // Trip layout or stop visit progress is independent of names, pins and notes.
  detail: number;
}
type Data = Pick<Journal, 'trips' | 'footprints'>;
export type Replica = Data & { sync: JournalVersions };
type Entity = Trip | Stop | Footprint;
const idOrder = (a: { id: string }, b: { id: string }) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const byId = <T extends { id: string }>(items: T[]) => new Map(items.map(item => [item.id, item]));
const allStops = (trip: Trip) => trip.days.flatMap(day => day.stops);
const items = (data: Data): Entity[] => [...data.trips, ...data.trips.flatMap(allStops), ...data.footprints];
const at = (n: number) => Number.isSafeInteger(n) && n > 0 && n < 253402300799999;
export const validJournalId = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9-]{1,80}$/i.test(id);

export function readVersions(book: JournalVersions, data: Data): JournalVersions {
  const bad = () => new Error('Invalid travel sync metadata.');
  if (!book || book.version !== 1 || !Array.isArray(book.stamps) || !Array.isArray(book.removed)
    || (book.epoch !== undefined && !validJournalId(book.epoch))) throw bad();
  const live = items(data);
  const ids = new Set(live.map(entry => entry.id));
  if (ids.size !== live.length) throw bad();
  const stamps = book.stamps.map(stamp => {
    if (!stamp || !ids.delete(stamp.id) || !at(stamp.edit) || !at(stamp.detail)) throw bad();
    return { id: stamp.id, edit: stamp.edit, detail: stamp.detail };
  });
  if (ids.size) throw bad();
  const removed = new Set(book.removed);
  if (removed.size !== book.removed.length || book.removed.some(id => !validJournalId(id))
    || live.some(item => removed.has(item.id))) throw bad();
  return { version: 1, epoch: book.epoch, stamps: stamps.sort(idOrder), removed: [...removed].sort() };
}

function content(item: Entity) {
  if ('days' in item) return JSON.stringify([item.destination, item.firstDate, item.language, item.completed, item.memory]);
  const place = [item.name, item.address, item.source, item.coordinate?.latitude, item.coordinate?.longitude, item.note];
  return JSON.stringify('date' in item ? [...place, item.date, item.time, item.area]
    : [...place, item.scene, item.minutes, item.at, item.via, item.transfer, item.transferFrom]);
}
function detail(item: Entity) {
  if ('days' in item) return JSON.stringify(item.days.map(d => [d.start, d.mode, d.stops.map(s => s.id)]));
  if ('date' in item) return '';
  return JSON.stringify([item.visitedAt, item.visitNote, item.departAt, item.skipped]);
}

export function versioned(journal: Journal): Replica {
  return { trips: journal.trips, footprints: journal.footprints,
    sync: journal.sync ?? { version: 1, stamps: items(journal).map(({ id }) => ({ id, edit: 1, detail: 1 })).sort(idOrder), removed: [] } };
}

/** Use monotonic local times even if a device's clock moved backwards.
 * Deletions keep only random IDs. A disconnected client can't restore their contents. */
export function reviseJournal(before: Journal, next: Journal, now = Date.now()): Journal {
  if (before.footprints === next.footprints && before.trips === next.trips) return next;
  const book = versioned(before).sync;
  const old = byId(items(before));
  const prior = byId(book.stamps);
  const time = book.stamps.reduce((n, stamp) => Math.max(n, stamp.edit + 1, stamp.detail + 1), Math.max(1, now));
  const removed = new Set(book.removed);
  let changed = false;
  const stamps = items(next).map(item => {
    const previous = old.get(item.id);
    const stamp = prior.get(item.id);
    old.delete(item.id);
    if (removed.has(item.id)) throw new Error('A removed item cannot be reused.');
    if (stamp && previous === item) return stamp;
    const edit = stamp && previous && content(previous) === content(item) ? stamp.edit : time;
    const extra = stamp && previous && detail(previous) === detail(item) ? stamp.detail : time;
    if (edit !== stamp?.edit || extra !== stamp.detail) changed = true;
    return { id: item.id, edit, detail: extra };
  });
  if (!changed && !old.size) return next;
  old.forEach((_, id) => removed.add(id));
  return { ...next, sync: { version: 1, epoch: book.epoch, stamps: stamps.sort(idOrder), removed: [...removed].sort() } };
}

export class TravelCapacityConflict extends Error {}

function parents(data: Data) {
  const result = new Map<string, string>();
  for (const trip of data.trips) {
    result.set(trip.id, 'trip');
    for (const stop of allStops(trip)) result.set(stop.id, 'stop-' + trip.id);
  }
  for (const point of data.footprints) result.set(point.id, 'footprint');
  return result;
}

type Origin = { day: Day; index: number };
function origins(trip: Trip) {
  const result = new Map<string, Origin>();
  trip.days.forEach(day => day.stops.forEach((stop, index) => result.set(stop.id, { day, index })));
  return result;
}

function validTransfer(stop: Stop, day: Day, index: number, source: Origin) {
  if (!index) return stop.transfer === undefined && !stop.via;
  if (stop.transfer === undefined) return true;
  const from = stop.transferFrom;
  const preceding = (origin: Origin) => from
    ? origin.day.stops.slice(0, origin.index).find(item => item.id === from) : origin.day.stops[origin.index - 1];
  const current = preceding({ day, index });
  return current && samePlace(preceding(source), current) && (stop.via ?? day.mode) === (stop.via ?? source.day.mode);
}

/** Merge an independently edited journal from another device. Data fields,
 * stop ordering and check-ins each have a deterministic tie-breaker. The
 * existing order wins for moved stops, with independent additions preserved. */
export function mergeReplicas(local: Replica, remote: Replica): Replica {
  if (local.sync.epoch && remote.sync.epoch && local.sync.epoch !== remote.sync.epoch)
    throw new Error('Different travel sync generations.');
  const owners = parents(local);
  for (const [id, owner] of parents(remote)) {
    if (owners.has(id) && owners.get(id) !== owner) throw new Error('Mismatched travel identifiers.');
  }
  const left = byId(local.sync.stamps);
  const right = byId(remote.sync.stamps);
  const removed = new Set([...local.sync.removed, ...remote.sync.removed]);
  const changes = new Map<string, Stamp>();
  function select<T extends Entity>(a: T | undefined, b: T | undefined, field: 'edit' | 'detail'): T {
    if (!a || !b) return (a ?? b)!;
    const l = left.get(a.id)![field];
    const r = right.get(b.id)![field];
    const value = field === 'edit' ? content : detail;
    return l === r ? value(a) >= value(b) ? a : b : l > r ? a : b;
  }
  const union = <T extends Entity>(a: T[], b: T[], combine: (l: T, r: T) => T): T[] => {
    const one = byId(a);
    const two = byId(b);
    const merged: T[] = [];
    for (const id of new Set([...one.keys(), ...two.keys()])) {
      if (removed.has(id)) continue;
      const l = one.get(id);
      const r = two.get(id);
      merged.push(l && r ? combine(l, r) : (l ?? r)!);
    }
    return merged.sort(idOrder);
  };
  // Deleting a trip also removes new stops added by an offline copy of that trip.
  for (const trip of [...local.trips, ...remote.trips]) {
    if (removed.has(trip.id)) allStops(trip).forEach(s => removed.add(s.id));
  }
  const trips = union(local.trips, remote.trips, (a, b) => {
    const header = select(a, b, 'edit');
    const layout = select(a, b, 'detail');
    const other = layout === a ? b : a;
    const originsA = origins(a);
    const originsB = origins(b);
    const used = new Set<string>();
    const days: Day[] = layout.days.map(day => ({ ...day, stops: day.stops.filter(s => {
      if (removed.has(s.id)) return false;
      used.add(s.id);
      return true;
    }) }));
    other.days.forEach((day, index) => {
      const added = day.stops.filter(s => !used.has(s.id) && !removed.has(s.id));
      if (!added.length) return;
      while (days.length <= index) days.push({ ...other.days[days.length], stops: [] });
      if (days[index].stops.length + added.length > MAX_STOPS) throw new TravelCapacityConflict();
      days[index].stops.push(...added);
    });
    for (const day of days) {
      const sources: Origin[] = [];
      day.stops = day.stops.map(({ id }) => {
        const first = originsA.get(id);
        const second = originsB.get(id);
        const x = first?.day.stops[first.index];
        const y = second?.day.stops[second.index];
        const stop = select(x, y, 'edit');
        const visit = select(x, y, 'detail');
        sources.push(stop === x ? first! : second!);
        return { ...stop, visitedAt: visit.visitedAt, skipped: visit.skipped, departAt: visit.departAt, visitNote: visit.visitNote };
      });
      day.stops = day.stops.map((stop, i) => {
        if (validTransfer(stop, day, i, sources[i])) return stop;
        const l = left.get(stop.id);
        const r = right.get(stop.id);
        changes.set(stop.id, { id: stop.id, edit: Math.max(l?.edit ?? 0, r?.edit ?? 0) + 1,
          detail: Math.max(l?.detail ?? 0, r?.detail ?? 0) });
        return { ...stop, transfer: undefined, transferFrom: undefined, via: i ? stop.via : undefined };
      });
    }
    return { ...header, days };
  });
  const footprints = union(local.footprints, remote.footprints, (a, b) => select(a, b, 'edit'));
  const stamps = items({ trips, footprints }).map(({ id }) => {
    const l = left.get(id);
    const r = right.get(id);
    return changes.get(id) ?? { id, edit: Math.max(l?.edit ?? 0, r?.edit ?? 0), detail: Math.max(l?.detail ?? 0, r?.detail ?? 0) };
  }).sort(idOrder);
  return { trips, footprints, sync: { version: 1, epoch: remote.sync.epoch ?? local.sync.epoch, stamps, removed: [...removed].sort() } };
}
