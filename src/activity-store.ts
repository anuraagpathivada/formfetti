// The activity log on this device (IndexedDB): every entry is kept for KEEP_DAYS days, at most KEEP_MAX entries, so
// the log survives a reload and Download covers the last days. Oldest entries roll off on their own; there is no clear.
// Same cleaning as the in-memory log (src/activity-log.ts): no tokens, keys, secrets or server addresses.
import { activityEntries, restoreActivity, subscribeActivity } from './activity-log';
import type { ActivityEntry } from './activity-log';

export const KEEP_DAYS = 7;
export const KEEP_MAX = 5000;
const DB = 'constellation-studio-activity';
const STORE = 'entries';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => { const store = request.result.createObjectStore(STORE, { keyPath: 'key', autoIncrement: true }); store.createIndex('at', 'at'); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
const done = (transaction: IDBTransaction) => new Promise<void>((resolve, reject) => { transaction.oncomplete = () => resolve(); transaction.onerror = () => reject(transaction.error); transaction.onabort = () => reject(transaction.error); });

let started = false;
/** Loads earlier entries into the log, then keeps every new one (once per page). Fails quietly without IndexedDB. */
export async function keepActivity(now = Date.now()): Promise<void> {
  if (started || typeof indexedDB === 'undefined') return;
  started = true;
  let db: IDBDatabase;
  try { db = await open(); } catch { return; }
  // Roll over: drop what is older than KEEP_DAYS, then the oldest beyond KEEP_MAX.
  const all = await new Promise<(Omit<ActivityEntry, 'id'> & { key: number })[]>(resolve => {
    const request = db.transaction(STORE).objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result as (Omit<ActivityEntry, 'id'> & { key: number })[]);
    request.onerror = () => resolve([]);
  });
  const cutoff = now - KEEP_DAYS * 86_400_000;
  const old = all.filter(entry => entry.at < cutoff);
  const kept = all.filter(entry => entry.at >= cutoff);
  const over = kept.length > KEEP_MAX ? kept.slice(0, kept.length - KEEP_MAX) : [];
  if (old.length || over.length) {
    const transaction = db.transaction(STORE, 'readwrite');
    for (const entry of [...old, ...over]) transaction.objectStore(STORE).delete(entry.key);
    await done(transaction).catch(() => undefined);
  }
  const earlier = kept.slice(over.length).map(({ key: _key, earlier: _earlier, ...entry }) => entry);
  const before = activityEntries().filter(entry => !entry.earlier);
  restoreActivity(earlier);
  // Keep this visit's entries: those logged before the store opened, then every new one.
  let last = 0;
  const save = (list: readonly ActivityEntry[]) => {
    if (!list.length) return;
    const transaction = db.transaction(STORE, 'readwrite');
    for (const { id: _id, earlier: _earlier, ...entry } of list) transaction.objectStore(STORE).add(entry);
    void done(transaction).catch(() => undefined);
  };
  save(before);
  last = Math.max(0, ...activityEntries().map(entry => entry.id));
  subscribeActivity(() => {
    const fresh = activityEntries().filter(entry => !entry.earlier && entry.id > last);
    if (!fresh.length) return;
    last = fresh[fresh.length - 1].id;
    save(fresh);
  });
}
