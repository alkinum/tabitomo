import { t } from '../i18n';
import { readJournal, type Journal } from './journal';
import { type Replica, validJournalId, versioned } from './versions';

export type TravelDocument = { version: 1 } & Replica;
export type DeletedTravel = { version: 1; deleted: true; epoch: string };

const order = (a: { id: string }, b: { id: string }) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

/** Rebuild from the journal schema on both sides of the network boundary.
 * Dialogue cards, the selected day, guide questions, GPS fixes and settings
 * never enter the document, even if supplied as extra properties. */
export function cloudJournal(data: Replica, epoch: string): TravelDocument {
  const journal = readJournal(JSON.stringify({
    version: 1, trips: data.trips, footprints: data.footprints, day: 0, saved: [],
    sync: { ...data.sync, epoch },
  }));
  journal.trips.sort(order);
  journal.footprints.sort(order);
  return { version: 1, ...versioned(journal) };
}

export function readCloudJournal(payload: string): TravelDocument | DeletedTravel {
  const value = JSON.parse(payload);
  if (!value || value.version !== 1) throw new Error(t('Unsupported travel document.'));
  if (value.deleted === true && validJournalId(value.epoch) && Object.keys(value).length === 3)
    return { version: 1, deleted: true, epoch: value.epoch };
  if (!Array.isArray(value.trips) || !Array.isArray(value.footprints) || !validJournalId(value.sync?.epoch))
    throw new Error(t('Invalid travel document.'));
  const result = cloudJournal(value, value.sync.epoch);
  // Don't silently drop future fields or repair damaged data on upload.
  if (JSON.stringify(result) !== JSON.stringify(value)) throw new Error(t('Unexpected travel document fields.'));
  return result;
}

/** Keep device-specific order and selection. Newly discovered trips and
 * footprints come first. Merely looking at another date isn't a cloud edit. */
export function restoreTravel(local: Journal, remote: TravelDocument): Journal {
  function arrange<T extends { id: string }>(old: T[], fresh: T[]) {
    const entries = new Map(fresh.map(item => [item.id, item]));
    const existing: T[] = [];
    for (const item of old) {
      const value = entries.get(item.id);
      if (value) existing.push(value);
      entries.delete(item.id);
    }
    return [...Array.from(entries.values()).reverse(), ...existing];
  }
  return readJournal(JSON.stringify({
    ...local,
    trips: arrange(local.trips, remote.trips),
    footprints: arrange(local.footprints, remote.footprints),
    sync: remote.sync,
    day: remote.trips.some(t => t.id === local.selected) ? local.day : 0,
  }));
}
