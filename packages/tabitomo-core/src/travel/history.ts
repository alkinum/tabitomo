import { formatDate, msg, plural, t } from '../i18n';
import {
  addDays, clockLabel, coordinateLabel, dayLabel, mapPoint, newId, parseCoordinate, schedule,
  textField, today, validCoordinate, validDate, validTime, type MapServices, type Place, type Stop, type Trip,
} from './itinerary';
import type { Journal } from './journal';
import { tripDates } from './presentation';

/** Unplanned visits have their own IDs. Planned visits are projections of the
 * original stops, so undo, renaming, pin corrections and deletion stay in sync. */
export interface Footprint extends Place {
  id: string;
  area: string;
  date: string;
  time?: string;
  note: string;
}
export type FootprintDraft = Omit<Footprint, 'id'>;
export interface VisitRecord extends Footprint {
  tripId?: string;
  day?: number;
}
export type HistoryTab = 'trips' | 'footprints';
export interface HistoryView {
  tab: HistoryTab;
  year: string;
  month: string;
  query: string;
  map: boolean;
  limit?: number;
}
export const historyView = (tab: HistoryTab = 'trips'): HistoryView =>
  ({ tab, year: '', month: '', query: '', map: false });

export const monthKeys = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
/** Month names in the interface language. Keys keep calendar order with a leading zero. */
export const historyMonths = (): Record<string, string> =>
  Object.fromEntries(monthKeys.map(month => [month, formatDate('2001-' + month + '-01', { month: 'long' })]));

export function buildFootprint(input: FootprintDraft, id = newId()): Footprint {
  if (!validDate(input.date) || !/^(19|20|21)/.test(input.date)) throw new Error(t('Choose a valid visit date.'));
  if (input.time !== undefined && input.time !== '' && !validTime(input.time)) throw new Error(t('Enter a 24-hour time (HH:MM).'));
  const { coordinate, source } = input;
  if (coordinate !== undefined && !validCoordinate(coordinate)) throw new Error(t('Check the pin coordinates.'));
  if (source !== undefined && source !== 'apple' && source !== 'geoapify') throw new Error(t('Invalid map source.'));
  return {
    id, name: textField(input.name, 120, msg('place name'), true), area: textField(input.area, 100, msg('city or area')),
    address: textField(input.address, 250, msg('address')), source, date: input.date, time: input.time || undefined,
    note: textField(input.note, 1000, msg('visit note')),
    coordinate: coordinate && { latitude: coordinate.latitude, longitude: coordinate.longitude },
  };
}

export function footprintFields(record?: Footprint, now = new Date()) {
  return { name: record?.name ?? '', area: record?.area ?? '', address: record?.address ?? '',
    date: record?.date ?? today(now), time: record ? record.time ?? '' : clockLabel(now.getHours() * 60 + now.getMinutes()),
    note: record?.note ?? '', pin: coordinateLabel(record?.coordinate), source: record?.source };
}
export function footprintDraft(form: ReturnType<typeof footprintFields>): FootprintDraft {
  return { ...form, coordinate: parseCoordinate(form.pin) };
}

export function findStop(journal: Journal, tripId: string, id: string) {
  const trip = journal.trips.find(item => item.id === tripId);
  const day = trip?.days.findIndex(d => d.stops.some(s => s.id === id)) ?? -1;
  const stop = trip?.days[day]?.stops.find(s => s.id === id);
  if (!trip || !stop || stop.skipped) throw new Error(t('This stop is no longer available.'));
  return { trip, day, stop };
}

export function visitFields(trip: Trip, day: number, stop: Stop, now = new Date()) {
  const plannedDate = addDays(trip.firstDate, day);
  const current = today(now);
  const planned = schedule(trip.days[day]).find(v => v.stop.id === stop.id)?.arrival ?? 0;
  const usePlan = addDays(plannedDate, Math.floor(planned / 1440)) < current;
  return {
    date: stop.visitedAt?.slice(0, 10) ?? (usePlan ? addDays(plannedDate, Math.floor(planned / 1440)) : current),
    time: stop.visitedAt?.slice(11) ?? (usePlan ? clockLabel(planned % 1440) : clockLabel(now.getHours() * 60 + now.getMinutes())),
    note: stop.visitNote ?? '',
  };
}

export function visitWhen(record: Footprint) {
  return dayLabel(record.date) + (record.time ? ' · ' + record.time : '');
}

export function historyPeriod(key: string) {
  return formatDate(key.slice(0, 7) + '-01', { month: 'long', year: 'numeric' });
}

const includes = (value: string, filter: HistoryView) => (!filter.year || value.slice(0, 4) === filter.year)
  && (!filter.month || value.slice(5, 7) === filter.month);
const descending = (a: string, b: string) => a < b ? 1 : a > b ? -1 : 0;
const textMatch = (query: string, values: (string | undefined)[]) =>
  !query || values.some(value => value?.toLowerCase().includes(query));

/** Match any day of a trip across months and years. Don't turn a past plan
 * into a visit. Only an explicit check-in contributes a footprint. */
export function travelHistory(journal: Journal, view: HistoryView, current = today()) {
  const years = new Set<string>();
  const query = view.query.trim().toLowerCase();
  const visits: VisitRecord[] = [...journal.footprints];
  const trips = journal.trips.flatMap(trip => {
    const days = trip.days.map((_, index) => addDays(trip.firstDate, index));
    const dates = [...days];
    const visited = new Map<string, number>();
    const places: string[] = [];
    let count = 0;
    trip.days.forEach(({ stops }, day) => stops.forEach(stop => {
      places.push(stop.name, stop.address ?? '');
      if (!stop.visitedAt) return;
      count++;
      const [date, time] = stop.visitedAt.split('T');
      dates.push(date);
      if (!visited.has(date)) visited.set(date, day);
      visits.push({ id: stop.id, tripId: trip.id, day, area: trip.destination, name: stop.name, source: stop.source,
        address: stop.address, coordinate: stop.coordinate, date, time, note: stop.visitNote ?? '' });
    }));
    const past = days[days.length - 1] < current;
    if (!past && !trip.completed && !count) return [];
    const relevant = dates.filter(d => d <= current || trip.completed || visited.has(d));
    relevant.forEach(d => years.add(d.slice(0, 4)));
    const date = relevant.filter(d => includes(d, view)).sort(descending)[0];
    if (!date || !textMatch(query, [trip.destination, trip.memory, ...places])) return [];
    const day = days.findIndex(d => includes(d, view));
    const status = trip.completed ? t('Completed') : past ? count ? t('Past trip') : t('Past plan') : t('In progress');
    return [{ trip, date, day: day < 0 ? visited.get(date) ?? 0 : day, count, status }];
  }).sort((a, b) => descending(a.date, b.date) || descending(a.trip.firstDate, b.trip.firstDate));
  visits.forEach(v => years.add(v.date.slice(0, 4)));
  const footprints = visits.filter(v => includes(v.date, view) && textMatch(query, [v.name, v.address, v.area, v.note]))
    .sort((a, b) => descending(a.date, b.date) || descending(a.time ?? '', b.time ?? ''));
  return { years: [...years].sort(descending), trips, footprints };
}

export interface HistoryItem {
  id: string;
  title: string;
  detail: string;
  note?: string;
  period: string;
  tripId?: string;
  day?: number;
  record?: VisitRecord;
}

export function historyList(journal: Journal, view: HistoryView, renderer: MapServices['renderer'], current = today()) {
  const { years, trips, footprints } = travelHistory(journal, view, current);
  const isTrips = view.tab === 'trips';
  const total = (isTrips ? trips : footprints).length;
  const limit = view.limit ?? 40;
  const rows: HistoryItem[] = isTrips ? trips.slice(0, limit).map(({ trip, date, status, count, day }) => ({
    id: trip.id, tripId: trip.id, day, title: trip.destination, period: historyPeriod(date), note: trip.memory,
    detail: [tripDates(trip), status, count ? plural(count, '{n} visited', '{n} visited') : ''].filter(Boolean).join(' · '),
  })) : footprints.slice(0, limit).map(record => ({
    id: record.id, record, title: record.name, period: historyPeriod(record.date), note: record.note,
    detail: [visitWhen(record), record.area].filter(Boolean).join(' · '),
  }));
  const groups: { title: string; items: HistoryItem[] }[] = [];
  for (const row of rows) {
    if (groups[groups.length - 1]?.title !== row.period) groups.push({ title: row.period, items: [] });
    groups[groups.length - 1].items.push(row);
  }
  const pins = renderer && !isTrips ? footprints.slice(0, limit).filter(entry => mapPoint(entry, renderer)) : [];
  const filtered = !!(view.year || view.month || view.query.trim());
  const empty = filtered ? t('No matches. Try another date or search.') : isTrips
    ? t('Past plans and trips with visits appear here. You can also record an earlier trip.')
    : t('Mark a stop visited or add a place you remember.');
  const yearOptions = [...years];
  if (view.year && !yearOptions.includes(view.year)) yearOptions.push(view.year);
  return { groups, total, limit, more: total > limit, empty, filtered, isTrips, pins, years: yearOptions,
    count: isTrips ? plural(total, '{n} trip', '{n} trips') : plural(total, '{n} footprint', '{n} footprints'),
    action: isTrips ? t('Record trip') : t('Add footprint') };
}

export type HistoryEditor = { kind: 'history'; view?: HistoryView }
  | { kind: 'footprint'; id?: string; from: HistoryView }
  | { kind: 'visit'; id: string; tripId: string; from?: HistoryView };

export function footprintEditor(from: HistoryView, entry?: VisitRecord): HistoryEditor {
  return entry?.tripId ? { kind: 'visit', tripId: entry.tripId, id: entry.id, from }
    : { kind: 'footprint', id: entry?.id, from };
}
