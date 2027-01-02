// Test evidence kept in this browser: the latest result per design (this visit), and the report saved with each release
// (IndexedDB: a report holds four drawn pictures, too big for localStorage).
import type { Evidence } from './evidence';

const latest = new Map<string, Evidence>();
export const latestEvidence = (designId: string) => latest.get(designId);
const listeners = new Set<() => void>();
export const subscribeEvidence = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const keepLatest = (designId: string, evidence: Evidence) => { latest.set(designId, evidence); listeners.forEach(listener => listener()); };

export const KEEP_REPORTS = 60;
const DB = 'constellation-studio-evidence', STORE = 'reports';
interface Saved { id: string; at: number; evidence: Evidence }
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => { request.result.createObjectStore(STORE, { keyPath: 'id' }).createIndex('at', 'at'); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
/** A release's report is found by its component name and when the test ran (a republish keeps the name). */
const idOf = (key: string, at: number) => `${key}@${at}`;

/** Saves the report of a release; the oldest beyond KEEP_REPORTS go. */
export async function saveReport(key: string, evidence: Evidence): Promise<void> {
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readwrite'), store = transaction.objectStore(STORE);
      transaction.oncomplete = () => resolve();
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
      store.put({ id: idOf(key, evidence.at), at: evidence.at, evidence } satisfies Saved);
      const all = store.index('at').getAllKeys();
      all.onsuccess = () => all.result.slice(0, Math.max(0, all.result.length - KEEP_REPORTS)).forEach(old => store.delete(old));
    });
  } finally { db.close(); }
}
export async function loadReport(key: string, at: number): Promise<Evidence | undefined> {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE).objectStore(STORE).get(idOf(key, at));
      request.onsuccess = () => resolve((request.result as Saved | undefined)?.evidence);
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}
