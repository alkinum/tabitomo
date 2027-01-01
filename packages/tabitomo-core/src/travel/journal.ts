import { msg, t } from '../i18n';
import { SUPPORTED_LANGUAGES } from '../languages';
import { readVersions, validJournalId, type JournalVersions } from './versions';
import { buildFootprint, type Footprint } from './history';
import { SCENES, textField, buildStop, buildTrip, routedDay, validateDay, validDate, validTime, type Stop, type Trip } from './itinerary';
import { cleanText, parseDialogue, type SavedDialogue } from './phrases';

export interface Journal {
  version: 1;
  trips: Trip[];
  selected?: string;
  day: number;
  saved: SavedDialogue[];
  footprints: Footprint[];
  sync?: JournalVersions;
}
export interface JournalStore {
  prepare?(before: Journal, next: Journal): Journal;
  read(): Promise<string | null>;
  write(data: string): Promise<void>;
  remove(): Promise<void>;
}
/** A second writer changed the stored snapshot while this session was editing. */
export class JournalConflict extends Error {}
export const JOURNAL_KEY = 'tabitomo.journeys.v1';
export const emptyJournal = (): Journal => ({ version: 1, trips: [], day: 0, saved: [], footprints: [] });
export const currentTrip = (journal: Journal) => journal.trips.find(t => t.id === journal.selected);
export const currentDay = (journal: Journal) => currentTrip(journal)?.days[journal.day];
export function currentRoute(journal: Journal) {
  const day = currentDay(journal);
  return day && routedDay(day);
}
const identifier = (id: unknown): string => {
  if (!validJournalId(id)) throw new Error(t('Invalid identifier.'));
  return id;
};

/** Restore visit marks only from the journal, never from a model or place draft. */
function readStop(value: Stop, id: string) {
  const stop = buildStop(value, id);
  const { visitedAt, skipped, transferFrom } = value;
  if (visitedAt !== undefined) {
    if (typeof visitedAt !== 'string' || visitedAt.length !== 16 || visitedAt[10] !== 'T'
      || !validDate(visitedAt.slice(0, 10)) || !validTime(visitedAt.slice(11))) throw new Error(t('Invalid visit time.'));
    stop.visitedAt = visitedAt;
  }
  if (value.visitNote !== undefined) {
    if (!visitedAt) throw new Error(t('Visit note without a visit.'));
    stop.visitNote = textField(value.visitNote, 1000, msg('visit note')) || undefined;
  }
  if (value.departAt !== undefined) {
    if (!visitedAt || !Number.isInteger(value.departAt) || value.departAt < 0 || value.departAt >= 2880)
      throw new Error(t('Invalid departure time.'));
    stop.departAt = value.departAt;
  }
  if (skipped !== undefined) {
    if (skipped !== true || visitedAt) throw new Error(t('Invalid stop status.'));
    stop.skipped = true;
  }
  if (transferFrom !== undefined) {
    if (stop.transfer === undefined || transferFrom === id) throw new Error(t('Invalid travel time origin.'));
    stop.transferFrom = identifier(transferFrom);
  }
  return stop;
}

/** Decode only the journal schema. Reject damaged data rather than implicitly overwriting it. */
export function readJournal(data: string | null): Journal {
  if (data === null) return emptyJournal();
  const value = JSON.parse(data) as Journal;
  if (value?.version !== 1 || !Array.isArray(value.trips) || !Array.isArray(value.saved)) throw new Error(t('Unsupported travel data.'));
  const ids = new Set<string>();
  const checkId = (id: string) => {
    if (ids.has(id)) throw new Error(t('Duplicate identifier.'));
    ids.add(identifier(id));
    return id;
  };
  const trips = value.trips.map(item => {
    if (!Array.isArray(item?.days)) throw new Error(t('Invalid itinerary.'));
    const trip = buildTrip({ ...item, dayCount: item.days.length });
    trip.id = checkId(item.id);
    trip.days = item.days.map(day => {
      const stops = day.stops.map(s => readStop(s, checkId(s.id)));
      if (stops.some((s, i) => s.transferFrom && !stops.slice(0, i).some(from => from.id === s.transferFrom)))
        throw new Error(t('Invalid travel time origin.'));
      return validateDay({ start: day.start, mode: day.mode, stops });
    });
    return trip;
  });
  const selected = trips.find(t => t.id === value.selected) || trips[0];
  const day = selected && Number.isInteger(value.day) && selected.days[value.day] ? value.day : 0;
  const saved = value.saved.map(item => {
    const dialogue = parseDialogue(item);
    if (!dialogue || typeof item.language !== 'string' || typeof item.scene !== 'string'
      || !Object.prototype.hasOwnProperty.call(SUPPORTED_LANGUAGES, item.language)
      || !Object.prototype.hasOwnProperty.call(SCENES, item.scene)) throw new Error(t('Invalid conversation.'));
    return { ...dialogue, id: checkId(item.id), language: item.language, scene: item.scene, place: cleanText(item.place, 250) };
  });
  if (value.footprints !== undefined && !Array.isArray(value.footprints)) throw new Error(t('Invalid footprints.'));
  const footprints = (value.footprints ?? []).map(item => buildFootprint(item, checkId(item.id)));
  const journal: Journal = { version: 1, trips, selected: selected?.id, day, saved, footprints };
  if (value.sync !== undefined) journal.sync = readVersions(value.sync, journal);
  return journal;
}

export function putTrip(journal: Journal, trip: Trip, day: number): Journal {
  const trips = journal.trips.some(t => t.id === trip.id)
    ? journal.trips.map(t => t.id === trip.id ? trip : t)
    : [trip, ...journal.trips];
  return { ...journal, trips, selected: trip.id, day: trip.days[day] ? day : 0 };
}
export function removeTrip(journal: Journal, id: string): Journal {
  const trips = journal.trips.filter(t => t.id !== id);
  return { ...journal, trips, ...(journal.selected === id ? { selected: trips[0]?.id, day: 0 } : {}) };
}
