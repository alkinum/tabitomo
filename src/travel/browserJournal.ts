import { t } from '../../packages/tabitomo-core/src/i18n';
import { withRevision } from './journalRevision';
import { JOURNAL_KEY, JournalConflict, type JournalStore, type TravelSession } from '../../packages/tabitomo-core/src/travel';

// Keep the exact snapshot that produced this session, including for older
// journals which normalize on read.
let version: string | null | undefined;
let revision: number | undefined;
const saved = () => localStorage.getItem(JOURNAL_KEY);
async function commit(change: () => void, erase = false) {
  // A navigation may tear down the realm before an asynchronous lock is
  // granted. Flush synchronously on pagehide, still checking the version.
  // Returning from the back/forward cache must not repeat that write.
  let done = false;
  const once = (current?: number) => {
    if (done) return;
    if (!erase && current !== undefined && revision !== undefined && current !== revision) throw new JournalConflict();
    change();
    done = true;
    revision = current === undefined ? undefined : current + 1;
    return revision;
  };
  const leaving = () => {
    try { once(); } catch { /* The queued write can report a conflict if the page resumes. */ }
  };
  window.addEventListener('pagehide', leaving);
  const write = () => withRevision(once);
  try { await (navigator.locks ? navigator.locks.request(JOURNAL_KEY, write) : write()); }
  finally { window.removeEventListener('pagehide', leaving); }
}
export const browserJournal: JournalStore = {
  async read() {
    await withRevision(current => {
      revision = current;
      version = saved();
      return undefined;
    });
    return version ?? null;
  },
  write(data) {
    return commit(() => {
      if (saved() !== version) throw new JournalConflict();
      localStorage.setItem(JOURNAL_KEY, data);
      version = data;
    });
  },
  remove() {
    // An explicit "Delete travel data" also works on unreadable journals.
    return commit(() => {
      localStorage.removeItem(JOURNAL_KEY);
      version = null;
    }, true);
  },
};

export async function syncTrips(travel: TravelSession, editor?: { active(): boolean; editing: boolean; close(): void }) {
  await travel.load();
  await travel.flush();
  if (version === undefined || (editor && !editor.active())) return false;
  if (saved() === version) return false;
  let stale = false;
  const flushed = travel.flush();
  await withRevision(current => {
    if ((editor && !editor.active()) || travel.flush() !== flushed) return;
    const data = saved();
    if (data === version) return;
    // An open editor may point at a removed stop. Keep its values available
    // for copying until the user closes it, except on explicit data erasure.
    if (data !== null && editor?.editing) { stale = true; return; }
    if (data === null) editor?.close();
    travel.replaceStoredJournal(data);
    version = data;
    revision = current;
  });
  return stale;
}

export function watchTrips(travel: TravelSession, editing: boolean, close: () => void, warn: (stale: boolean) => void) {
  let active = true;
  const check = () => {
    void syncTrips(travel, { active: () => active, editing, close })
      .then(stale => { if (active) warn(stale); })
      .catch(() => { if (active) travel.report(new Error(t('Cannot refresh saved trips. Reload to try again.'))); });
  };
  const changed = (event: StorageEvent) => {
    if ((event.key === JOURNAL_KEY || event.key === null) && event.storageArea === localStorage) check();
  };
  check();
  window.addEventListener('storage', changed);
  window.addEventListener('pageshow', check);
  return () => {
    active = false;
    window.removeEventListener('storage', changed);
    window.removeEventListener('pageshow', check);
  };
}
