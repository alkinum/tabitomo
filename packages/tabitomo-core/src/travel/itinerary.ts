import { decimal, formatDate, msg, t } from '../i18n';
import { SUPPORTED_LANGUAGES, type LanguageCode } from '../languages';

export interface Coordinate { latitude: number; longitude: number }
export interface Place {
  name: string;
  source?: 'geoapify' | 'apple';
  address?: string;
  coordinate?: Coordinate;
}
export const SCENES = {
  sightseeing: msg('Sightseeing'), food: msg('Food & drinks'), hotel: msg('Hotel'), transit: msg('Transit'),
  shopping: msg('Shopping'), airport: msg('Airport'), help: msg('Getting help'), other: msg('Other'),
} as const;
export type Scene = keyof typeof SCENES;
export const MODES = { walking: msg('Walk'), driving: msg('Drive'), transit: msg('Transit'), cycling: msg('Cycle') } as const;
export type Transport = keyof typeof MODES;
export interface Stop extends Place {
  id: string;
  /** Local wall time when the traveler marked a visit. No device position is recorded. */
  visitedAt?: string;
  /** Kept separate from the planning note and model context. */
  visitNote?: string;
  /** Explicit departure for recalculating the remaining visits, in local minutes from midnight. */
  departAt?: number;
  /** Keep skipped stops in their original slots so they can be restored. */
  skipped?: true;
  /** A manual time entered across a skipped stop belongs to this specific origin. */
  transferFrom?: string;
  scene: Scene;
  minutes: number;
  /** A reservation or other fixed local time. Flexible stops follow the previous stop. */
  at?: string;
  note: string;
  /** Travel from the preceding stop. A manual duration overrides a live estimate. */
  via?: Transport;
  transfer?: number;
}
export interface Day {
  start: string;
  mode: Transport;
  stops: Stop[];
}
export interface Trip {
  id: string;
  destination: string;
  language: LanguageCode;
  firstDate: string;
  days: Day[];
  completed?: true;
  memory?: string;
}
export type TripDraft = Pick<Trip, 'destination' | 'language' | 'firstDate'> & { dayCount: number; completed?: boolean; memory?: string };
export type StopDraft = Omit<Stop, 'id' | 'visitedAt' | 'visitNote' | 'departAt' | 'skipped' | 'transferFrom'>;
export interface RouteLeg {
  meters: number;
  seconds: number;
  line: Coordinate[];
  name?: string;
  steps?: string[];
  etaOnly?: boolean;
  /** Parts with a break must never be connected across a gap by the renderer. */
  parts?: Coordinate[][];
  transitEstimate?: 'schedule' | 'approximate';
}
export interface Visit {
  stop: Stop;
  arrival: number;
  departure: number;
  /** A traveler can leave earlier or later than planned. Keep the original visit interval intact. */
  actualDeparture?: number;
  conflict: number;
  spare: number;
  transfer?: number;
  /** Only present for a successful route request. */
  leg?: RouteLeg;
  straightMeters?: number;
}
export const MAX_DAYS = 60;
export const MAX_STOPS = 16;
export function newId() {
  // Local UI identifiers only. No dependency on a native entropy provider at startup.
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
}
export const emptyDay = (): Day => ({ start: '09:00', mode: 'walking', stops: [] });
export const blankStop = (scene: Scene = 'sightseeing'): StopDraft =>
  ({ name: '', scene, minutes: 60, note: '' });

const pad = (n: number) => String(n).padStart(2, '0');
export function today(date = new Date()) {
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}
export function validDate(date: string) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const stamp = Date.parse(date + 'T12:00:00Z');
  return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === date;
}
export function addDays(date: string, offset: number) {
  if (!validDate(date)) throw new Error(t('Choose a valid date (YYYY-MM-DD).'));
  return new Date(Date.parse(date + 'T12:00:00Z') + offset * 86400000).toISOString().slice(0, 10);
}
export function dayLabel(date: string, year = false) {
  return formatDate(date, { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : { weekday: 'short' }) });
}
export const validTime = (value: string) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
export function minuteOfDay(value: string) {
  if (!validTime(value)) throw new Error(t('Enter a 24-hour time (HH:MM).'));
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
}
export function clockLabel(minutes: number) {
  const days = Math.floor(minutes / 1440);
  return pad(Math.floor(minutes / 60) % 24) + ':' + pad(minutes % 60) + (days ? ' +' + days : '');
}
export function durationLabel(minutes: number) {
  const hours = Math.floor(minutes / 60);
  if (!hours) return t('{n} min', { n: minutes });
  return minutes % 60 ? t('{hours} hr {n} min', { hours, n: minutes % 60 }) : t('{hours} hr', { hours });
}
export const distanceLabel = (meters: number) => Math.round(meters) < 1000 ? Math.round(meters) + ' m' : decimal(meters / 1000) + ' km';
export function validCoordinate(point: unknown): point is Coordinate {
  if (!point || typeof point !== 'object') return false;
  const { latitude, longitude } = point as Coordinate;
  return Number.isFinite(latitude) && Math.abs(latitude) <= 90 && Number.isFinite(longitude) && Math.abs(longitude) <= 180;
}
export function parseCoordinate(value: string): Coordinate | undefined {
  if (!value.trim()) return undefined;
  const parts = value.split(',').map(part => part.trim());
  const point = { latitude: Number(parts[0]), longitude: Number(parts[1]) };
  if (parts.length !== 2 || !parts.every(part => /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(part)) || !validCoordinate(point))
    throw new Error(t('Enter latitude, longitude, for example 35.01, 135.76.'));
  return point;
}
function decimalCoordinate(value: number) {
  // Very small values near the equator or prime meridian stringify as 1e-7.
  // Keep the exact decimal in both edit fields and map URLs.
  const [mantissa, exponent] = Math.abs(value).toString().split('e-');
  if (!exponent) return String(value);
  return (value < 0 ? '-' : '') + '0.' + '0'.repeat(Number(exponent) - 1) + mantissa.replace('.', '');
}
export function coordinateLabel(point?: Coordinate) {
  return point ? decimalCoordinate(point.latitude) + ', ' + decimalCoordinate(point.longitude) : '';
}
export function pickedPin(point: Coordinate) {
  return coordinateLabel({ latitude: Number(point.latitude.toFixed(6)), longitude: Number(point.longitude.toFixed(6)) });
}
export function greatCircle(a: Coordinate, b: Coordinate): number {
  const rad = Math.PI / 180;
  const h = Math.sin((b.latitude - a.latitude) * rad / 2) ** 2
    + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin((b.longitude - a.longitude) * rad / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function textField(value: unknown, length: number, label: string, required = false) {
  if (value !== undefined && typeof value !== 'string') throw new Error(t('Invalid {label}.', { label: t(label) }));
  const text = value?.trim() ?? '';
  if (required && !text) throw new Error(t('Enter a {label}.', { label: t(label) }));
  if (text.length > length) throw new Error(t('Keep {label} under {n} characters.', { label: t(label), n: length + 1 }));
  return text;
}
export function buildTrip(input: TripDraft, previous?: Trip): Trip {
  const destination = textField(input.destination, 100, msg('destination'), true);
  if (typeof input.language !== 'string' || !Object.prototype.hasOwnProperty.call(SUPPORTED_LANGUAGES, input.language)) throw new Error(t('Choose a local language.'));
  if (!validDate(input.firstDate) || !/^(19|20|21)/.test(input.firstDate)) throw new Error(t('Choose a valid start date (YYYY-MM-DD).'));
  if (!Number.isInteger(input.dayCount) || input.dayCount < 1 || input.dayCount > MAX_DAYS)
    throw new Error(t('Choose 1–{n} days.', { n: MAX_DAYS }));
  if (previous?.days.slice(input.dayCount).some(day => day.stops.length))
    throw new Error(t('Move or remove stops on later days before shortening this trip.'));
  if (input.completed !== undefined && typeof input.completed !== 'boolean') throw new Error(t('Check the trip status.'));
  const memory = textField(input.memory ?? previous?.memory, 1600, msg('trip notes'));
  return { id: previous?.id ?? newId(), destination, language: input.language, firstDate: input.firstDate,
    ...((input.completed ?? previous?.completed) ? { completed: true } : {}), ...(memory ? { memory } : {}),
    days: Array.from({ length: input.dayCount }, (_, i) => previous?.days[i] ?? emptyDay()) };
}
export function buildStop(input: StopDraft, id = newId()): Stop {
  const name = textField(input.name, 120, msg('place name'), true);
  const address = textField(input.address, 250, msg('address'));
  const note = textField(input.note, 600, msg('note'));
  if (typeof input.scene !== 'string' || !Object.prototype.hasOwnProperty.call(SCENES, input.scene)) throw new Error(t('Choose a type of stop.'));
  if (!Number.isInteger(input.minutes) || input.minutes < 1 || input.minutes > 1440)
    throw new Error(t('Stay length must be 1–1440 minutes.'));
  if (input.at !== undefined && input.at !== '') minuteOfDay(input.at);
  if (input.via !== undefined && (typeof input.via !== 'string' || !Object.prototype.hasOwnProperty.call(MODES, input.via))) throw new Error(t('Choose a travel mode.'));
  if (input.transfer !== undefined && (!Number.isInteger(input.transfer) || input.transfer < 0 || input.transfer > 1440))
    throw new Error(t('Travel time must be 0–1440 minutes.'));
  if (input.coordinate !== undefined && !validCoordinate(input.coordinate)) throw new Error(t('Check the pin coordinates.'));
  return { id, name, address, note, source: input.source === 'geoapify' || input.source === 'apple' ? input.source : undefined,
    scene: input.scene, minutes: input.minutes, at: input.at || undefined,
    via: input.via || undefined, transfer: input.transfer,
    coordinate: input.coordinate && { latitude: input.coordinate.latitude, longitude: input.coordinate.longitude } };
}
export function validateDay(day: Day) {
  minuteOfDay(day.start);
  if (typeof day.mode !== 'string' || !Object.prototype.hasOwnProperty.call(MODES, day.mode)) throw new Error(t('Choose a travel mode.'));
  if (day.stops.length > MAX_STOPS) throw new Error(t('A day can have up to {n} stops.', { n: MAX_STOPS }));
  return day;
}

/** The journal preserves every stop. All leg indices, route requests, model
 * orders and map markers refer to the same compact sequence. A bypass must
 * never reuse the transfer to or from the skipped place. */
export function routedDay(day: Day): Day {
  if (!day.stops.some(stop => stop.skipped || stop.transferFrom)) return day;
  const stops: Stop[] = [];
  day.stops.forEach((stop, index) => {
    if (stop.skipped) return;
    const from = stops[stops.length - 1];
    const origin = stop.transferFrom ?? day.stops[index - 1]?.id;
    if (!from && (stop.via || stop.transfer !== undefined))
      stops.push({ ...stop, transfer: undefined, transferFrom: undefined, via: undefined });
    else if (stop.transfer !== undefined && from?.id !== origin)
      stops.push({ ...stop, transfer: undefined, transferFrom: undefined });
    else stops.push(stop);
  });
  return { ...day, stops };
}

/** Change only active slots. Skipped stops keep their position for undo. */
export function replaceRoute(day: Day, order: readonly Stop[]) {
  let index = 0;
  return { ...day, stops: day.stops.map(stop => stop.skipped ? stop : order[index++]) };
}

export function schedule(day: Day, legs: readonly (RouteLeg | undefined)[] = []): Visit[] {
  day = routedDay(day);
  let cursor = minuteOfDay(day.start);
  let visitedPrefix = true;
  return day.stops.map((stop, index) => {
    const previous = day.stops[index - 1];
    const leg = index ? legs[index - 1] : undefined;
    const straightMeters = previous?.coordinate && stop.coordinate ? greatCircle(previous.coordinate, stop.coordinate) : undefined;
    // A missing route never masquerades as a journey estimate. The UI flags omitted travel time.
    const transfer = previous ? stop.transfer ?? (leg ? Math.ceil(leg.seconds / 60) : undefined) : undefined;
    const ready = cursor + (transfer ?? 0);
    const reserved = stop.at ? minuteOfDay(stop.at) : ready;
    const arrival = Math.max(ready, reserved);
    const departure = arrival + stop.minutes;
    visitedPrefix &&= !!stop.visitedAt;
    const actualDeparture = visitedPrefix ? stop.departAt : undefined;
    cursor = actualDeparture ?? departure;
    return { stop, arrival, transfer, departure, actualDeparture, conflict: Math.max(0, ready - reserved),
      spare: Math.max(0, reserved - ready), leg, straightMeters };
  });
}
/** Empty string means append. This sentinel cannot collide with journal IDs. */
export const START_OF_DAY = '#first';

export function stopPosition(day: Day, id?: string) {
  const active = routedDay(day).stops;
  const index = active.findIndex(s => s.id === id);
  return index < 0 || index === active.length - 1 ? '' : index ? active[index - 1].id : START_OF_DAY;
}

export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const result = [...items];
  if (from >= 0 && to >= 0 && from < items.length && to < items.length) {
    result.splice(to, 0, ...result.splice(from, 1));
  }
  return result;
}

/** Bounded context for small models. Use one-based stop numbers and rounded lengths only. */
export function nearbyDistances(stops: readonly Stop[]) {
  const pairs: [number, number, number][] = [];
  stops.forEach(({ coordinate: a }, i) => {
    if (!a) return;
    stops.slice(i + 1).forEach(({ coordinate: b }, offset) => {
      if (b) pairs.push([i + 1, i + 2 + offset, Math.round(greatCircle(a, b) / 100) / 10]);
    });
  });
  // For longer days keep each stop’s three closest neighbors (at most 48 tuples).
  const counts = new Map<number, number>();
  return pairs.sort((a, b) => a[2] - b[2]).filter(([a, b]) => {
    const left = counts.get(a) ?? 0;
    const right = counts.get(b) ?? 0;
    counts.set(a, left + 1);
    counts.set(b, right + 1);
    return left < 3 || right < 3;
  });
}

export function directLength(stops: readonly Stop[]) {
  if (stops.length < 2 || stops.some(stop => !stop.coordinate)) return;
  return stops.slice(1).reduce((total, stop, i) => total + greatCircle(stops[i].coordinate!, stop.coordinate!), 0);
}

/** Shorten the path using 2-opt on the flexible stops between pinned reservations.
 * Never swap the first stop or move a stop over a fixed time. This is a geometric heuristic.
 */
export function nearbyOrder(stops: readonly Stop[]) {
  const sorted = [...stops];
  if (stops.some(stop => !stop.coordinate)) throw new Error(t('Add pins to each place to group nearby stops.'));
  const distance = (a: Stop, b?: Stop) => b ? greatCircle(a.coordinate!, b.coordinate!) : 0;
  for (let pass = 0; pass < stops.length; pass++) {
    let changed = false;
    for (let i = 1; i < sorted.length - 1; i++) {
      if (sorted[i].at || sorted[i].visitedAt) continue;
      for (let j = i + 1; j < sorted.length && !sorted[j].at && !sorted[j].visitedAt; j++) {
        const before = distance(sorted[i - 1], sorted[i]) + distance(sorted[j], sorted[j + 1]);
        const after = distance(sorted[i - 1], sorted[j]) + distance(sorted[i], sorted[j + 1]);
        if (after + 1 < before) {
          sorted.splice(i, j - i + 1, ...sorted.slice(i, j + 1).reverse());
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
  return sorted;
}

export function mapQuery(place: Place, destination: string) {
  return coordinateLabel(place.coordinate) || place.address || [place.name, destination].filter(Boolean).join(', ');
}
export function mapsURL(places: readonly Place[], destination: string, mode: Transport = 'walking', fromHere = false) {
  const points = places.map(p => encodeURIComponent(mapQuery(p, destination)));
  if (!points.length || (!fromHere && points.length === 1))
    return 'https://maps.apple.com/search?query=' + (points[0] || encodeURIComponent(destination));
  const source = fromHere ? '' : 'source=' + points[0] + '&';
  const via = points.slice(fromHere ? 0 : 1, -1).map(p => '&waypoint=' + p).join('');
  return 'https://maps.apple.com/directions?' + source + 'destination=' + points[points.length - 1] + via + '&mode=' + mode;
}

// Omitting source lets Apple Maps use its own location permission, even without a MapKit token.
export function directionsFromHere(place: Place, destination: string, mode: Transport) {
  return mapsURL([place], destination, mode, true);
}

export interface WalkEstimate {
  walkMinutes?: number;
  extraWalkMinutes?: number;
}

/** The whole map service is unavailable. Do not keep querying individual legs or modes. */
export class MapServiceUnavailable extends Error {}

export interface MapServices {
  /** Map rendering never implies availability of a search or routing service. */
  renderer?: 'mapkit' | 'maplibre';
  provider?: 'Apple Maps' | 'Geoapify';
  canLocate: boolean;
  modes: readonly Transport[];
  locate(signal: AbortSignal, purpose?: 'progress'): Promise<{ point: Coordinate; area?: string; accuracy?: number; timestamp?: number }>;
  area?(point: Coordinate, signal: AbortSignal): Promise<string | undefined>;
  search?(query: string, center: Coordinate | undefined, signal: AbortSignal): Promise<Place[]>;
  /** A typed, bounded place lookup for Guide. Never accepts the raw conversation. */
  nearby?(category: import('./nearby').PlaceCategory, area: string, center: Coordinate | undefined, signal: AbortSignal, source: 'manual' | 'guide'): Promise<Place[]>;
  walking?(from: Coordinate, candidates: Coordinate[], onward: Coordinate | undefined, signal: AbortSignal): Promise<WalkEstimate[]>;
  route?(from: Coordinate, to: Coordinate, mode: Transport, signal: AbortSignal): Promise<RouteLeg>;
}

/** A Web deployment can change renderers without changing the visitor's journal.
 * Apple service pins must not be overlaid on a third-party map. */
export function mapPoint(place: Place | undefined, renderer: MapServices['renderer']) {
  return place?.source === 'apple' && renderer === 'maplibre' ? undefined : place?.coordinate;
}

export function routeSummary(day: Day, legs: readonly (RouteLeg | undefined)[]) {
  const visits = schedule(day, legs);
  // Once a departure is confirmed, an unknown time on an earlier leg
  // can't make the remaining route incomplete or move its finish.
  let start = 0;
  visits.forEach((visit, index) => { if (visit.actualDeparture !== undefined) start = index; });
  const departAt = visits[start]?.actualDeparture;
  const segments = visits.slice(start + 1);
  const missing = segments.filter(v => v.transfer === undefined).length;
  const complete = segments.length > 0 && !missing;
  const travelMinutes = segments.reduce((sum, v) => sum + (v.transfer ?? 0), 0);
  const meters = segments.reduce((sum, v) => sum + (v.leg?.meters ?? 0), 0);
  const conflicts = visits.filter(v => !v.stop.visitedAt && v.conflict).length;
  const last = visits[visits.length - 1];
  return { visits, departAt, legCount: segments.length, missing, complete, travelMinutes, meters, conflicts,
    end: last?.actualDeparture ?? last?.departure };
}

/** A pin takes precedence over the address. Adding a pin to the same named
 * place does not invalidate a time the traveler already supplied. */
export function samePlace(before: Stop | undefined, after: Stop) {
  if (before?.id !== after.id) return false;
  if (before.coordinate && after.coordinate) return before.coordinate.latitude === after.coordinate.latitude
    && before.coordinate.longitude === after.coordinate.longitude;
  if (before.address && after.address) return before.address === after.address;
  return before.name === after.name;
}

/** Manual times are specific to a pair and mode. Respect an explicitly
 * re-entered duration even when its value happens to be the same. */
export function reconcileTransfers(previous: Day, next: Day, enteredFor?: string) {
  let cleared = 0;
  const stops = next.stops.map((stop, i) => {
    if (!i) {
      if (stop.transfer === undefined && !stop.via) return stop;
      if (stop.transfer !== undefined) cleared++;
      return { ...stop, transfer: undefined, transferFrom: undefined, via: undefined };
    }
    if (stop.transfer === undefined || enteredFor === stop.id) return stop;
    const old = previous.stops.findIndex(s => s.id === stop.id);
    if (old < 0) return stop;
    const original = previous.stops[old];
    const origin = stop.transferFrom;
    const from = origin ? previous.stops.find(s => s.id === origin) : previous.stops[old - 1];
    const nextFrom = origin ? next.stops.slice(0, i).find(s => s.id === origin) : next.stops[i - 1];
    if (nextFrom && samePlace(from, nextFrom) && samePlace(original, stop)
      && (original.via ?? previous.mode) === (stop.via ?? next.mode)) return stop;
    cleared++;
    return { ...stop, transfer: undefined, transferFrom: undefined };
  });
  return { day: cleared || stops[0] !== next.stops[0] ? { ...next, stops } : next, cleared };
}

export function arrangeDay(day: Day, order: readonly number[]) {
  const active = day.stops.filter(s => !s.skipped);
  if (order.length !== active.length || new Set(order).size !== order.length ||
    order.some((n, i) => !Number.isInteger(n) || !active[n - 1] || ((active[i].at || active[i].visitedAt) && n !== i + 1)))
    throw new Error(t('This order no longer matches your day. Request a new plan.'));
  return replaceRoute(day, order.map(n => active[n - 1]));
}

/** Reuse live estimates only for the same points approached by the same mode. */
export function matchingLegs(before: Day, after: Day, legs: readonly (RouteLeg | undefined)[]) {
  before = routedDay(before);
  after = routedDay(after);
  const samePoint = (a: Stop, b: Stop) => !!a.coordinate &&
    a.coordinate.latitude === b.coordinate?.latitude && a.coordinate.longitude === b.coordinate.longitude;
  return after.stops.slice(1).map((to, i) => {
    const from = after.stops[i];
    const prevIndex = before.stops.findIndex(s => s.id === from.id);
    if (prevIndex < 0) return;
    const prevTo = before.stops[prevIndex + 1];
    if (prevTo?.id === to.id && (prevTo.via ?? before.mode) === (to.via ?? after.mode)
      && samePoint(before.stops[prevIndex], from) && samePoint(prevTo, to)) return legs[prevIndex];
  });
}
