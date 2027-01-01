import { msg, plural, t } from '../i18n';
import {
  addDays, clockLabel, dayLabel, directionsFromHere, distanceLabel, durationLabel, greatCircle,
  mapPoint, minuteOfDay, MODES, routedDay, schedule, START_OF_DAY, today, validCoordinate, validTime, type Coordinate, type Day, type MapServices,
  type Place, type RouteLeg, type Scene, type Stop, type Transport, type Trip, type Visit,
} from './itinerary';
import { currentDay, currentTrip } from './journal';
import type { TravelState } from './session';
import { cleanPlaces, optionalMapLookup, PLACE_TOPICS, type PlaceCategory } from './nearby';

export function tripDayIndex(trip: Trip, now = new Date()) {
  const index = (Date.parse(today(now) + 'T12:00:00Z') - Date.parse(trip.firstDate + 'T12:00:00Z')) / 86400000;
  return index >= 0 && index < trip.days.length ? index : -1;
}

/** Travel can change the device's time zone while a trip stays open. A timer
 * for midnight in the previous zone could leave Today on the wrong date for hours. */
export function watchLocalDay(change: () => void) {
  let day = today();
  let timer: ReturnType<typeof setTimeout>;
  function check() {
    timer = setTimeout(check, 60000 - Date.now() % 60000);
    const local = today();
    if (day !== local) {
      day = local;
      change();
    }
  }
  check();
  return () => clearTimeout(timer);
}

export function visitMarker(place: Place, index: number) {
  const visited = 'visitedAt' in place && !!place.visitedAt;
  return { visited, glyph: visited ? '✓' : String(index + 1), label: place.name + (visited ? ' · ' + t('Visited') : '') };
}

export function visitLabel(stop: Stop, date: string, actualDeparture?: number) {
  if (!stop.visitedAt) return;
  const [day, time] = stop.visitedAt.split('T');
  return t('Visited {when}', { when: (day === date ? '' : dayLabel(day, true) + ' · ') + time })
    + (actualDeparture !== undefined ? ' · ' + t('Depart {time}', { time: clockLabel(actualDeparture) }) : '');
}

/** A completed prefix gives us a known departure point. An out-of-order
 * check-in never moves the rest of the schedule by itself. */
export function departureStop(day: Day) {
  const stops = routedDay(day).stops;
  const pending = stops.findIndex(s => !s.visitedAt);
  return pending > 0 ? stops[pending - 1] : undefined;
}
export function departureDates(date: string): Record<string, string> {
  return { 0: dayLabel(date), 1: dayLabel(addDays(date, 1)) };
}

/** The sheet can stay open across midnight. Read both fields from a single clock sample. */
export function departureNow(date: string, now = new Date()) {
  const current = today(now);
  const dayOffset = current === date ? 0 : current === addDays(date, 1) ? 1 : undefined;
  if (dayOffset !== undefined) return { time: clockLabel(now.getHours() * 60 + now.getMinutes()), dayOffset };
}

export function departureFields(day: Day, date: string) {
  const saved = departureStop(day)?.departAt;
  return saved !== undefined ? { time: clockLabel(saved % 1440), dayOffset: Math.floor(saved / 1440) }
    : departureNow(date) ?? { time: '', dayOffset: 0 };
}

export function withDeparture(day: Day, id: string, time: string, dayOffset: number): Day {
  if (departureStop(day)?.id !== id) throw new Error(t('The next stop changed. Reopen the day to adjust times.'));
  if (dayOffset !== 0 && dayOffset !== 1) throw new Error(t('Check the departure date.'));
  const departAt = time ? minuteOfDay(time) + dayOffset * 1440 : undefined;
  return { ...day, stops: day.stops.map(s => s.id === id ? { ...s, departAt } : s) };
}

export function departurePreview(day: Day, legs: readonly (RouteLeg | undefined)[], id: string, time: string, dayOffset: number) {
  if ((time && !validTime(time)) || departureStop(day)?.id !== id) return;
  const before = schedule(day, legs);
  const adjusted = withDeparture(day, id, time, dayOffset);
  let unknown = false;
  const changes = schedule(adjusted, legs).flatMap((v, i) => {
    if (v.actualDeparture !== undefined) unknown = false;
    else if (v.transfer === undefined && i > 0) unknown = true;
    if (v.stop.visitedAt) return [];
    const was = before[i].arrival;
    const changed = was !== v.arrival;
    const arrival = (changed ? clockLabel(was) + ' → ' : '') + clockLabel(v.arrival);
    const timing = unknown ? t('Earliest {time}', { time: arrival }) : arrival;
    const booking = v.conflict ? t('{duration} late for {time}', { duration: durationLabel(v.conflict), time: v.stop.at! })
      : v.stop.at && t('Fixed {time}', { time: v.stop.at });
    return [{ id: v.stop.id, name: v.stop.name, detail: [timing, booking].filter(Boolean).join(' · '),
      late: !!v.conflict, missing: unknown }];
  });
  return { changes, incomplete: changes.some(c => c.missing) };
}

export function progressCount(day: Day, completed = false) {
  const visited = day.stops.filter(s => s.visitedAt).length;
  const skipped = day.stops.filter(s => s.skipped).length;
  const left = day.stops.length - visited - skipped;
  const outstanding = completed ? left && plural(left, '{n} unmarked', '{n} unmarked') : plural(left, '{n} left', '{n} left');
  const label = [plural(visited, '{n} visited', '{n} visited'), outstanding,
    skipped && plural(skipped, '{n} skipped', '{n} skipped')].filter(Boolean).join(' · ');
  return { visited, skipped, left, label };
}

/** Never auto-start for an ambiguous text match or a transit itinerary that
 * needs a departure choice. The map client supplies its own current location. */
export function navigationURL(place: Place, destination: string, mode: Transport) {
  return directionsFromHere(place, destination, mode) + (validCoordinate(place.coordinate) && mode !== 'transit' ? '&start=3' : '');
}

export interface LocationFix {
  point: Coordinate;
  accuracy: number;
  timestamp: number;
}

export function reliableFix(fix: LocationFix, now: number) {
  return validCoordinate(fix.point) && Number.isFinite(fix.accuracy) && fix.accuracy >= 0 && fix.accuracy <= 150
    && fix.timestamp <= now + 5000 && now - fix.timestamp <= 60000;
}

function proximity(place: Place, fix?: LocationFix) {
  if (!fix || !place.coordinate) return;
  const meters = greatCircle(fix.point, place.coordinate);
  // Be conservative around the edges of a location fix. Never infer a visit.
  const range = meters + fix.accuracy;
  const distance = meters < Math.max(15, fix.accuracy)
    ? t('Within about {distance}', { distance: distanceLabel(Math.max(20, Math.ceil(range / 10) * 10)) })
    : t('{distance} direct', { distance: distanceLabel(Math.round(meters / 10) * 10) });
  return { meters, distance, near: range <= 400, close: range <= 120 };
}

function stopAdvice(visit: Visit, day: Day, minute: number, fix?: LocationFix) {
  const { stop, arrival } = visit;
  const time = stop.at ? minuteOfDay(stop.at) : arrival;
  const until = time - minute;
  const location = proximity(stop, fix);
  const timeText = stop.at ? t('Fixed {time}', { time: clockLabel(time) }) : t('Planned {time}', { time: clockLabel(time) });
  const countdown = until === 0 ? t('now') : until > 0 && until <= 60 ? t('in {duration}', { duration: durationLabel(until) })
    : stop.at && until < 0 ? t('{duration} ago', { duration: durationLabel(-until) }) : undefined;
  const mode = stop.via || day.mode;
  const timing = [timeText, countdown].filter(Boolean).join(' · ');
  const route = [t(MODES[mode]), location?.distance].filter(Boolean).join(' · ');
  return { stop, mode, timing, route, location, until, time, transfer: visit.transfer };
}

export type StopAdvice = ReturnType<typeof stopAdvice>;

/** Work in calendar days and wall-clock minutes. Never compare a date-only
 * reservation with a UTC timestamp, including the part of a day past midnight. */
export function progressForDay(day: Day, date: string, legs: readonly (RouteLeg | undefined)[], now: Date, location?: LocationFix) {
  const counts = progressCount(day);
  const visits = schedule(day, legs);
  const localDate = today(now);
  const minutes = now.getHours() * 60 + now.getMinutes();
  const overnight = addDays(date, 1) === localDate && (visits[visits.length - 1]?.departure ?? 0) > 1440 + minutes;
  const live = date === localDate || overnight;
  const minute = minutes + (overnight ? 1440 : 0);
  const fix = live && location && reliableFix(location, +now) ? location : undefined;
  const pending = visits.filter(v => !v.stop.visitedAt).map(v => stopAdvice(v, day, minute, fix));
  const summary = { ...counts, live, minute, hasPins: pending.some(s => !!s.stop.coordinate) };
  if (!live || !pending.length) return { ...summary, next: undefined, nearby: undefined, title: undefined, idea: undefined };

  // A near-term booking takes priority over a tempting detour. Keep an old
  // missed booking in the list, without letting it mask the day's next booking.
  const bookings = pending.filter(s => s.stop.at && s.until >= -15).sort((a, b) => a.time - b.time);
  const booking = bookings.find(s => s.until >= 0) ?? bookings[bookings.length - 1];
  // Avoid recommending a side trip when the existing plan already fills the
  // available time. Unknown transfers never contribute a made-up estimate.
  const first = pending[0];
  const bookingIndex = booking ? pending.indexOf(booking) : -1;
  const planned = pending.slice(0, Math.max(0, bookingIndex))
    .reduce((sum, item, i) => sum + item.stop.minutes + (pending[i + 1].transfer ?? 0), 0);
  const urgent = booking && (booking.until <= 45 || (booking.until <= 90 && bookingIndex > 0
    && first.stop.minutes + (bookingIndex === 1 ? booking.transfer ?? 0 : 0) > booking.until));
  const next = urgent ? booking : first;
  const nearby = !urgent && !next.location?.near ? pending
    .filter((s, i) => s !== next && !s.stop.at && s.location?.near
      && (!booking || (s.stop.minutes < booking.until && (i < bookingIndex || planned + s.stop.minutes < booking.until))))
    .sort((a, b) => a.location!.meters - b.location!.meters)[0] : undefined;
  const title = next.location?.close ? t('Almost there') : next.stop.at && next.until < 0 ? t('Check time')
    : urgent ? t('Coming up') : next.location?.near ? t('Nearby') : t('Up next');
  const suggestion = localIdea(now.getHours());
  const room = !booking || (booking.until > 60 && booking.until - planned > suggestion.minutes);
  const idea = fix && !nearby && !urgent && room ? suggestion : undefined;
  return { ...summary, next, nearby, title, idea };
}

/** The time of day suggests a search, never an opening-hours claim. */
export function localIdea(hour: number): { category: PlaceCategory; scene: Scene; minutes: number } {
  if (hour >= 6 && hour < 9) return { category: 'bakery', scene: 'food', minutes: 20 };
  if ((hour >= 11 && hour < 14) || (hour >= 18 && hour < 21))
    return { category: 'restaurant', scene: 'food', minutes: 45 };
  if (hour >= 14 && hour < 17) return { category: 'cafe', scene: 'food', minutes: 25 };
  if (hour >= 9 && hour < 18) return { category: 'sights', scene: 'sightseeing', minutes: 30 };
  return { category: 'convenience', scene: 'shopping', minutes: 10 };
}
export const ideaLabel = (category: PlaceCategory) => t('{places} nearby', { places: t(PLACE_TOPICS[category][0]) });

export function nearbyPlace(places: Place[], day: Day, fix: LocationFix) {
  return places.flatMap(place => {
    const location = proximity(place, fix);
    if (!location || location.meters + fix.accuracy > 750 || day.stops.some(stop =>
      stop.name.trim().toLowerCase() === place.name.toLowerCase()
      || (stop.coordinate && place.coordinate && greatCircle(stop.coordinate, place.coordinate) < 20))) return [];
    return [{ place, ...location }];
  }).sort((a, b) => a.meters - b.meters)[0];
}

/** A reviewed suggestion opens the regular stop editor, inserted before the next unvisited place. */
export function nearbyEditor(day: Day, place: Place, idea: ReturnType<typeof localIdea>) {
  const stops = routedDay(day).stops;
  const first = stops.findIndex(s => !s.visitedAt);
  return { kind: 'stop' as const, stop: { ...place, scene: idea.scene, minutes: idea.minutes, note: '' },
    afterId: first === 0 ? START_OF_DAY : stops[first - 1]?.id };
}

export function etaAdvice(next: StopAdvice, leg: Pick<RouteLeg, 'seconds' | 'transitEstimate'>) {
  const minutes = Math.ceil(leg.seconds / 60);
  const margin = next.until - minutes;
  const leave = !next.stop.at || next.until < 0 ? undefined : margin < 0
    ? t('About {duration} late', { duration: durationLabel(-margin) }) : margin <= 5 ? t('Leave now')
      : t('Leave by {time}', { time: clockLabel(next.time - minutes) });
  const duration = durationLabel(minutes);
  const label = leg.transitEstimate === 'approximate' ? t('{duration} approx. transit', { duration })
    : leg.transitEstimate === 'schedule' ? t('{duration} scheduled', { duration }) : t('{duration} est.', { duration });
  return [label, leave].filter(Boolean).join(' · ');
}

interface Result<T> {
  origin: Coordinate;
  at: number;
  key: string;
  pending?: boolean;
  value?: T;
}
interface LiveState {
  now: Date;
  tracking: boolean;
  issue?: string;
  fix?: LocationFix;
  eta?: Result<Pick<RouteLeg, 'seconds' | 'transitEstimate'>>;
  places?: Result<Place[]>;
}
const etaKey = (next: StopAdvice) => JSON.stringify([next.stop.id, next.stop.coordinate, next.mode]);
function fresh<T>(result: Result<T> | undefined, fix: LocationFix, now: Date, key: string) {
  if (result?.key === key && +now - result.at < 120000 && greatCircle(result.origin, fix.point) < 100) return result;
}

/** One short-lived instance per visible trip day. Never put a location fix,
 * timer, nearby search or current-origin estimate in the journal or Guide. */
export class PlanMonitor {
  private state: LiveState = { now: new Date(), tracking: false };
  private visible = false;
  private timer?: ReturnType<typeof setTimeout>;
  private position?: AbortController;
  private eta?: AbortController;
  private places?: AbortController;
  private readonly listeners = new Set<() => void>();

  // The Web app may discover map services after the first render.
  constructor(private source: { maps: MapServices }, private eligible?: (now: Date) => boolean) {}

  static forDay(source: { maps: MapServices; snapshot(): TravelState }, date: string) {
    // AppState can resume before React has processed a date change. Don't
    // start even a single sensor read for yesterday's finished itinerary.
    return new PlanMonitor(source, now => {
      const { journal, legs } = source.snapshot();
      const day = currentDay(journal);
      const trip = currentTrip(journal);
      if (!day || !trip || trip.completed || addDays(trip.firstDate, journal.day) !== date || !source.maps.canLocate) return false;
      const report = progressForDay(day, date, legs, now);
      return !!report.next && (report.hasPins || !!source.maps.nearby);
    });
  }
  snapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private patch(values: Partial<LiveState>) {
    this.state = { ...this.state, ...values };
    this.listeners.forEach(l => l());
  }
  private clear() {
    this.position?.abort();
    this.eta?.abort();
    this.places?.abort();
    // A system permission alert can temporarily deactivate the app. Drop
    // every fix and result, but keep a denial visible until the next retry.
    this.patch({ now: new Date(), fix: undefined, eta: undefined, places: undefined });
  }
  setVisible(visible: boolean) {
    if (visible === this.visible) return;
    this.visible = visible;
    if (visible) this.tick();
    else {
      clearTimeout(this.timer);
      this.clear();
    }
  }
  setTracking(enabled: boolean) {
    if (this.state.tracking === enabled || (enabled && (!this.visible || !this.source.maps.canLocate))) return;
    this.clear();
    this.patch({ tracking: enabled, issue: undefined });
    if (enabled) this.tick();
  }
  private tick = () => {
    clearTimeout(this.timer);
    if (!this.visible) return;
    const now = new Date();
    this.patch({ now });
    if (this.state.tracking) {
      if (this.eligible && !this.eligible(now)) this.setTracking(false);
      else void this.refresh();
    }
    this.timer = setTimeout(this.tick, this.state.tracking ? 25000 : 60000 - Date.now() % 60000);
  };
  private async refresh() {
    this.position?.abort();
    const request = this.position = new AbortController();
    const result = await optionalMapLookup(request.signal, 20000, signal => this.source.maps.locate(signal, 'progress'));
    if (request.signal.aborted) return;
    const now = new Date();
    const fix = result && { point: result.point, accuracy: result.accuracy ?? Infinity, timestamp: result.timestamp ?? +now };
    if (!fix || !reliableFix(fix, +now)) {
      this.setTracking(false);
      this.patch({ issue: fix && fix.accuracy > 150
        ? msg('Location is too approximate for nearby stops. Try a more precise fix.')
        : msg('Location unavailable. Check location access or try again.') });
      return;
    }
    this.patch({ fix, now });
  }

  /** Extra requests require a tap. A poll never sends a moving trail to a map provider. */
  async checkEta(next: StopAdvice) {
    const { fix } = this.state;
    const { maps } = this.source;
    const to = mapPoint(next.stop, maps.renderer);
    if (!fix || !reliableFix(fix, Date.now()) || !to || !maps.route || !maps.modes.includes(next.mode)) return;
    this.eta?.abort();
    const request = this.eta = new AbortController();
    const result = { key: etaKey(next), origin: fix.point, at: Date.now() };
    this.patch({ eta: { ...result, pending: true } });
    const route = await optionalMapLookup(request.signal, 15000, signal => maps.route!(fix.point, to, next.mode, signal));
    if (request.signal.aborted) return;
    const value = route && Number.isFinite(route.seconds) && route.seconds >= 0
      ? { seconds: route.seconds, transitEstimate: route.transitEstimate } : undefined;
    this.patch({ eta: { ...result, value }, now: new Date() });
  }
  async findNearby(category: PlaceCategory) {
    const { fix } = this.state;
    const { maps } = this.source;
    if (!fix || !reliableFix(fix, Date.now()) || !maps.nearby) return;
    this.places?.abort();
    const request = this.places = new AbortController();
    const result = { key: category, origin: fix.point, at: Date.now() };
    this.patch({ places: { ...result, pending: true } });
    const found = await optionalMapLookup(request.signal, 10000, signal => maps.nearby!(category, '', fix.point, signal, 'manual'));
    if (request.signal.aborted) return;
    this.patch({ places: { ...result, value: Array.isArray(found) ? cleanPlaces(found, maps.provider) : undefined }, now: new Date() });
  }

  view(day: Day, date: string, legs: readonly (RouteLeg | undefined)[]) {
    const { maps } = this.source;
    const { now, fix, issue, tracking } = this.state;
    const summary = progressForDay(day, date, legs, now, fix);
    const { next } = summary;
    const located = next && fix && reliableFix(fix, +now) ? fix : undefined;
    const canLocate = !!next && maps.canLocate && (summary.hasPins || !!maps.nearby);
    const canCheck = !!(located && next && maps.route && maps.modes.includes(next.mode) && mapPoint(next.stop, maps.renderer));
    const eta = located && next && canCheck ? fresh(this.state.eta, located, now, etaKey(next)) : undefined;
    const etaLabel = eta && next && (eta.pending ? t('Checking travel time…')
      : eta.value ? etaAdvice(next, eta.value) : t('No estimate. Check Maps.'));
    const idea = maps.nearby && summary.idea;
    const results = located && idea && fresh(this.state.places, located, now, idea.category);
    const match = results?.value && located && nearbyPlace(results.value, day, located);
    const searchLabel = results && !match && (results.pending ? t('Looking nearby…') :
      results.value ? t('No new places within 750 m.') : t('Nearby search unavailable.'));
    const anchor = departureStop(day);
    const adjust = anchor && { kind: 'departure' as const, id: anchor.id, date };
    return { ...summary, adjust, canLocate, canCheck, etaLabel, idea, match, searchLabel, issue: issue && t(issue), tracking,
      locating: tracking && !fix, checking: !!eta?.pending, searching: !!results?.pending,
      credited: maps.provider === 'Geoapify' && !!(eta?.value || results?.value) };
  }
}
