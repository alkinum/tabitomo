// LocalStorage views in two processes can briefly disagree even when script
// execution is serialized by Web Locks. A readwrite IndexedDB transaction
// checks a single revision counter. No travel data is copied into this DB.
const name = 'tabitomo.journal-revision';
let opening: Promise<IDBDatabase | undefined> | undefined;

function open() {
  return opening ??= new Promise<IDBDatabase | undefined>(resolve => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('revisions');
    request.onerror = request.onblocked = () => resolve(undefined);
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = db.onversionchange = () => { db.close(); opening = undefined; };
      resolve(db);
    };
  }).catch(() => undefined);
}

/** The callback is synchronous. Only a completed mutation advances the
 * revision. Private browsing may provide local storage without IndexedDB. */
export async function withRevision(change: (current?: number) => number | undefined) {
  const db = await open();
  if (!db) { change(); return; }
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('revisions', 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    const store = tx.objectStore('revisions');
    const read = store.get('journal');
    read.onsuccess = () => {
      try {
        const next = change(read.result ?? 0);
        if (next !== undefined) store.put(next, 'journal');
      } catch (error) {
        reject(error);
        tx.abort();
      }
    };
  });
}
