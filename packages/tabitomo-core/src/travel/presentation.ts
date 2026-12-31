import type { LanguageCode } from '../languages';
import { activeModel, hasGeneralAISettings, hasProviderConnection, type AISettings } from '../settings';
import {
  START_OF_DAY, routedDay, addDays, arrangeDay, buildStop, directLength, matchingLegs, minuteOfDay, nearbyOrder, reconcileTransfers, schedule, blankStop, clockLabel, coordinateLabel, dayLabel, distanceLabel, durationLabel, MODES,
  parseCoordinate, today, type Day, type Place, type RouteLeg, type Scene, type Stop, type StopDraft, type Trip,
  type Transport, type TripDraft, type Visit,
} from './itinerary';
import { currentRoute, currentTrip } from './journal';
import { SAMPLES } from './samples';
import type { HistoryEditor, HistoryView } from './history';
import type { TravelState } from './session';

export const JOB_LABELS = {
  locating: 'Finding your location…', routing: 'Checking routes…', comparing: 'Comparing travel times…',
  finding: 'Looking up places…', search: 'Searching with DeepSeek…', generate: 'Writing a reply…',
};
export const MODEL_MODES = { provider: 'Remote', local: 'Local server', device: 'On device' } as const;
export const MODE_LIST = Object.keys(MODES) as Transport[];

export function modelLabel(settings: AISettings) {
  if (!hasGeneralAISettings(settings)) return 'Set up models';
  const name = activeModel(settings).modelName;
  return name.split('/').pop() || MODEL_MODES[settings.inference.mode];
}

export type TranslationService = 'translation' | 'general' | 'image';

/** The toolbar follows the actual task. A dedicated translator cannot answer guide questions. */
export function translationControl(settings: AISettings, task: TranslationService) {
  if (task === 'image') return { target: 'image', title: 'Photo settings' } as const;
  if (task === 'translation' && hasProviderConnection(settings))
    return { target: 'translation', title: settings.modelName.split('/').pop() || 'Translation' } as const;
  return { target: hasGeneralAISettings(settings) ? 'general' : 'setup', title: modelLabel(settings) } as const;
}

export type TravelEditor = HistoryEditor | { kind: 'trip'; editing: boolean; first?: Place; area?: string; from?: HistoryView } | { kind: 'day' } | { kind: 'departure'; id: string; date: string } | { kind: 'stop'; stop: StopDraft; id?: string; afterId?: string }
  | { kind: 'leg'; index: number; fromHere?: boolean } | { kind: 'draft'; nearby?: boolean } | { kind: 'context' } | { kind: 'trips' };

/** Forms with a single commit action can keep it in the sheet toolbar as the form scrolls. */
export function editorAction(editor: TravelEditor) {
  switch (editor.kind) {
    case 'trip': return editor.editing || editor.from ? 'Save trip' : 'Create trip';
    case 'footprint': return 'Save footprint';
    case 'visit': return 'Save visit';
    case 'day': return 'Save day';
    case 'departure': return 'Update times';
    case 'stop': return editor.id ? 'Save stop' : 'Add to day';
    default: return undefined;
  }
}

export function travelTitle(editor: TravelEditor) {
  switch (editor.kind) {
    case 'trip': return editor.editing ? 'Edit trip' : editor.from ? 'Record trip' : 'New trip';
    case 'history': return 'Travel history';
    case 'footprint': return editor.id ? 'Edit footprint' : 'Add footprint';
    case 'visit': return 'Visit details';
    case 'stop': return editor.id ? 'Edit stop' : 'Add stop';
    case 'trips': return 'Your trips';
    case 'day': return 'Day settings';
    case 'departure': return 'Adjust times';
    case 'context': return 'Choose an area';
    case 'leg': return editor.fromHere ? 'From my location' : 'Travel options';
    case 'draft': return editor.nearby ? 'Group nearby stops' : 'Plan with AI';
  }
}

export type StopAction = 'directions' | 'guide' | 'phrases' | 'edit' | 'up' | 'down' | 'next' | 'skip' | 'visit';

export function stopActions(index: number, stops: readonly Stop[]): { id: StopAction; title: string; disabled?: boolean }[] {
  return [
    { id: 'directions', title: 'Directions' },
    { id: 'guide', title: 'Ask guide' },
    { id: 'phrases', title: 'Phrases' },
    { id: 'edit', title: 'Edit stop' },
    { id: 'visit', title: stops[index]?.visitedAt ? 'Edit visit' : 'Log visit' },
    ...(!stops[index]?.visitedAt && stops.slice(0, index).some(s => !s.visitedAt)
      ? [{ id: 'next' as const, title: 'Make next stop' }] : []),
    { id: 'up', title: 'Move up', disabled: index === 0 },
    { id: 'down', title: 'Move down', disabled: index === stops.length - 1 },
    ...(!stops[index]?.visitedAt ? [{ id: 'skip' as const, title: 'Skip stop' }] : []),
  ];
}

export function tripFields(trip?: Trip, area?: string, recording = false) {
  return { destination: trip?.destination ?? area?.slice(0, 100) ?? '', language: trip?.language ?? 'en' as LanguageCode,
    firstDate: trip?.firstDate ?? today(), dayCount: String(trip?.days.length ?? 1),
    completed: !!trip?.completed || recording, memory: trip?.memory ?? '' };
}
export function tripDraft(fields: ReturnType<typeof tripFields>): TripDraft {
  return { ...fields, dayCount: Number(fields.dayCount) };
}
export function stopFields(stop: StopDraft, day: number, afterId = '') {
  const original = { day, afterId, transfer: stop.transfer?.toString() ?? '', via: stop.via ?? '' as Transport | '', enteredTime: false };
  return { name: stop.name, source: stop.source, address: stop.address ?? '', pin: coordinateLabel(stop.coordinate), at: stop.at || '',
    minutes: String(stop.minutes), scene: stop.scene, note: stop.note, ...original, original };
}

/** Try a different day or position without losing the original connection
 * if the traveler changes their mind before saving. */
function moveFields(fields: ReturnType<typeof stopFields>, day: number, afterId: string) {
  if (fields.day === day && fields.afterId === afterId) return fields;
  const { original, via, transfer, enteredTime } = fields;
  if (original.day === day && original.afterId === afterId) return { ...fields, ...original };
  const leavingOriginal = fields.day === original.day && fields.afterId === original.afterId;
  return { ...fields, day, afterId, via: '' as const, transfer: '', enteredTime: false,
    original: leavingOriginal ? { ...original, via, transfer, enteredTime } : original };
}
export function changeDay(fields: ReturnType<typeof stopFields>, day: number) {
  if (fields.day === day) return fields;
  return moveFields(fields, day, day === fields.original.day ? fields.original.afterId : '');
}
export function changePosition(fields: ReturnType<typeof stopFields>, afterId: string) {
  return moveFields(fields, fields.day, afterId);
}
export function placementOptions(day: Day, id?: string): Record<string, string> {
  const stops = routedDay(day).stops.filter(stop => stop.id !== id);
  return Object.fromEntries([[START_OF_DAY, 'Start of day'],
    ...stops.map((stop, i) => [i === stops.length - 1 ? '' : stop.id, (i + 1) + '. ' + stop.name] as const)]);
}
/** A verified detour belongs between the endpoints used for the estimate.
 * The editor still lets the traveler choose a different position or day. */
export function suggestedPosition(state: TravelState, onward?: string) {
  const { focus } = state;
  if (!onward || focus.kind !== 'stop') return;
  const stops = currentRoute(state.journal)?.stops ?? [];
  const i = stops.findIndex(stop => stop.id === focus.id);
  if (i < 0) return;
  const next = stops.findIndex((stop, index) => index > i && !stop.visitedAt);
  if (next > i && stops[next].name === onward) return stops[next - 1].id;
}
export function stopDraft(fields: ReturnType<typeof stopFields>): StopDraft {
  return { name: fields.name, source: fields.source, address: fields.address, coordinate: parseCoordinate(fields.pin),
    minutes: Number(fields.minutes), transfer: fields.transfer.trim() ? Number(fields.transfer) : undefined,
    via: fields.via || undefined, note: fields.note, scene: fields.scene, at: fields.at.trim() };
}
export function placeDraft(place: Place, scene: Scene = 'sightseeing'): StopDraft {
  return { ...blankStop(scene), ...place };
}

export function tripDates(trip: Trip) {
  const last = dayLabel(addDays(trip.firstDate, trip.days.length - 1), true);
  if (trip.days.length === 1) return last;
  const first = dayLabel(trip.firstDate, true);
  return first.split(',')[1] === last.split(',')[1] ? first.split(',')[0] + ' – ' + last : first + ' – ' + last;
}
export function coverFor(destination: string) {
  const name = destination.trim().toLowerCase();
  const match = SAMPLES.find(s => name.includes(s.city.toLowerCase()));
  if (match) return match.city.toLowerCase();
  if (/京都/.test(name)) return 'kyoto';
  if (/巴黎/.test(name)) return 'paris';
  if (/新加坡|新嘉坡/.test(name)) return 'singapore';
  return undefined;
}

export function tripLabel(state: TravelState) {
  const trip = currentTrip(state.journal);
  return trip ? trip.destination + ' · Day ' + (state.journal.day + 1) : 'No location';
}
export function visitDetail(visit: Visit) {
  const { stop, conflict, departure, spare } = visit;
  if (conflict) return durationLabel(conflict) + ' late for ' + stop.at;
  if (spare) return durationLabel(spare) + ' free before ' + stop.at;
  return (stop.at ? 'Fixed · ' : '') + 'Until ' + clockLabel(departure);
}
function routeQualifier(leg: RouteLeg) {
  const transit = leg.transitEstimate === 'approximate' ? ' · Approximate transit'
    : leg.transitEstimate === 'schedule' ? ' · Scheduled estimate' : '';
  return transit + (leg.etaOnly ? ' · ETA only' : '');
}
export function legDetail(visit: Visit) {
  const { stop, transfer, leg, straightMeters } = visit;
  const parts: string[] = [];
  if (transfer !== undefined) parts.push(durationLabel(transfer) + (stop.transfer !== undefined ? ' manual' : ' est.'));
  if (leg) parts.push(distanceLabel(leg.meters) + routeQualifier(leg));
  else if (straightMeters !== undefined) parts.push(distanceLabel(straightMeters) + ' direct');
  return parts.join(' · ') || 'Travel time missing';
}
export function dayOptions(trip: Trip) {
  return trip.days.map((_, i) => ({ value: i, name: 'Day ' + (i + 1) + ' · ' + dayLabel(addDays(trip.firstDate, i)) }));
}
export function routeLabel(option: RouteLeg | null | undefined, manual?: number, fromHere = false) {
  if (option) return durationLabel(Math.ceil(option.seconds / 60)) + ' · ' + distanceLabel(option.meters)
    + routeQualifier(option);
  if (option === null) return 'Unavailable';
  if (fromHere) return 'Open in Apple Maps';
  return manual !== undefined ? durationLabel(manual) + ' manual' : undefined;
}

/** Show the effect of choosing a live estimate without replacing a manual duration. */
export function connectionTiming(day: Day, legs: TravelState['legs'], index: number, candidate: RouteLeg) {
  const before = schedule(day, legs).slice(0, index + 1);
  const origin = before[index];
  const next = day.stops[index + 1];
  if (!origin || !next) return;
  let missing = false;
  before.forEach((v, i) => {
    if (v.actualDeparture !== undefined) missing = false;
    else if (i && v.transfer === undefined) missing = true;
  });
  const arrival = (origin.actualDeparture ?? origin.departure) + Math.ceil(candidate.seconds / 60);
  const delay = next.at ? arrival - minuteOfDay(next.at) : 0;
  const detail = (missing ? 'Earliest arrival ' : 'Arrival in plan · ') + clockLabel(arrival);
  const booking = delay > 0 ? durationLabel(delay) + ' late' : delay < 0 ? durationLabel(-delay) + ' early' : 'on time';
  return { late: delay > 0, text: next.at && (!missing || delay > 0) ? detail + ' · ' + booking : detail };
}

/** Recommend a mode only if a comparison actually returned at least two viable choices. */
export function fastestMode(options?: Partial<Record<Transport, RouteLeg | null>>) {
  const viable = MODE_LIST.flatMap(mode => {
    const route = options?.[mode];
    return route ? [{ mode, minutes: Math.ceil(route.seconds / 60) }] : [];
  }).sort((a, b) => a.minutes - b.minutes);
  return viable.length > 1 && viable[0].minutes < viable[1].minutes ? viable[0].mode : undefined;
}

export function itineraryMode(day: Day, fromHere = false) {
  const modes = new Set(routedDay(day).stops.slice(fromHere ? 0 : 1).map(stop => stop.via || day.mode));
  return modes.size > 1 ? undefined : modes.values().next().value ?? day.mode;
}

/** Keep the full day on the overview map. Directions during a trip should
 * start here and never route back through a completed stop. */
export function dayDirections(day: Day, completed = false) {
  const stops = routedDay(day).stops;
  const pending = completed ? [] : stops.filter(stop => !stop.visitedAt);
  const fromHere = pending.length > 0 && pending.length < stops.length;
  const places = fromHere ? pending : stops;
  const common = itineraryMode({ ...day, stops: places }, fromHere);
  const mode = common || day.mode;
  const title = fromHere ? (common ? 'Remaining stops in Maps' : MODES[mode] + ' remaining stops in Maps')
    : !pending.length ? 'Review day in Maps' : common ? 'Open in Apple Maps' : MODES[mode] + ' in Maps';
  return { places, mode, title, fromHere, mixed: !common };
}
export function removeStopDescription(stop: StopDraft) {
  return 'Remove ' + stop.name + ' from your day?' + ('visitedAt' in stop && stop.visitedAt
    ? ' This also removes the linked footprint and visit note.' : '');
}
export function stopEditor(stop: Stop): TravelEditor { return { kind: 'stop', id: stop.id, stop }; }

export function planPreview(state: TravelState, excluded: readonly number[], nearby = false) {
  const { plan, legs } = state;
  const day = currentRoute(state.journal);
  if (!day || (!plan && !nearby)) return;
  if (nearby && day.stops.some(s => !s.coordinate)) return;
  const order = nearby ? nearbyOrder(day.stops).map(stop => day.stops.indexOf(stop) + 1) : plan?.order;
  const suggestions = nearby ? [] : plan?.suggestions ?? [];
  const selected = suggestions.filter((_, i) => !excluded.includes(i));
  const preview = order ? arrangeDay(day, order) : {
    ...day, stops: [...day.stops, ...suggestions.flatMap((stop, i) =>
      excluded.includes(i) ? [] : [buildStop(stop, 'proposed-' + i)])],
  };
  const revised = reconcileTransfers(day, preview);
  const visits = schedule(revised.day, matchingLegs(day, revised.day, legs));
  const missing = visits.some((v, i) => i && v.transfer === undefined);
  const rows = (order ? revised.day.stops : suggestions).map((stop, i) => {
    const index = order ? i : revised.day.stops.findIndex(s => s.id === 'proposed-' + i);
    const visit = visits[index];
    const detail = [
      'visitedAt' in stop && stop.visitedAt && 'Visited',
      visit && clockLabel(visit.arrival) + '–' + clockLabel(visit.departure),
      durationLabel(stop.minutes), index > 0 && MODES[stop.via || day.mode],
      visit?.straightMeters !== undefined && distanceLabel(visit.straightMeters) + ' direct',
      visit?.conflict ? durationLabel(visit.conflict) + ' late for ' + stop.at : stop.at && 'Fixed at ' + stop.at,
    ].filter(Boolean).join(' · ');
    return { stop, detail, selected: !!visit, conflict: !!visit?.conflict };
  });
  const before = order && directLength(day.stops);
  const after = order && directLength(revised.day.stops);
  const distanceChange = before !== undefined && after !== undefined
    ? 'Straight-line distance · ' + distanceLabel(before) + ' → ' + distanceLabel(after).replace(' ', '\u00a0') : undefined;
  const hint = [
    nearby && 'Calculated on this device. The first stop, visits and fixed times stay in place.',
    order ? !nearby && 'Your visits and bookings stay in place.' : 'Selected stops go after your existing plan. Check locations and opening times.',
    !order && 'Modes are suggestions. Check actual routes in Maps.',
    missing && 'Times exclude connections with no duration.',
    revised.cleared && 'Manual times for changed connections will be cleared.',
  ].filter(Boolean).join(' ');
  return { rows, selected, hint, distanceChange, order, unchanged: order?.every((n, i) => n === i + 1) };
}
