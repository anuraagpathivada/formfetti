// Edit locks (one editor at a time, enforced by the database: supabase/migrations/…_locks_and_names.sql).
// The studio claims the open design and the selected case flow, renews the claim every 45 s (it lasts 2 min),
// and gives it back when it moves on or the page closes. An item someone else holds is read-only here: the sync
// engine does not push it (src/sync.ts setReadOnlyItems) and the editor refuses changes until the lock is free.
import { cloud, currentSession, restConfig } from './cloud.ts';
import { activeSpace, canEditSpace } from './scope.ts';
import { setReadOnlyItems, syncNow } from './sync.ts';

export type LockInfo = { id: string; state: 'mine' | 'theirs' | 'viewer' | 'off'; holder?: string; until?: string; pending?: boolean };
type Claim = { ok: boolean; holder?: string; until?: string; viewer?: boolean; missing?: boolean };

const RENEW_MS = 45_000;
const held = new Map<string, LockInfo>();
const listeners = new Set<() => void>();
let snapshot: Record<string, LockInfo> = {};
function emit() {
  snapshot = Object.fromEntries(held);
  setReadOnlyItems([...held.values()].filter(info => info.state === 'theirs').map(info => info.id));
  listeners.forEach(listener => listener());
}
export const lockSnapshot = () => snapshot;
export function subscribeLocks(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }

/** The message shown when an item is locked by someone else. */
export const lockMessage = (info: LockInfo | undefined, what = 'item') => info?.state === 'theirs'
  ? `${info.holder ?? 'Someone'} is editing this ${what}. You can look at it; changes are not saved until they close it${info.until ? ` (at the latest ${new Date(info.until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})` : ''}.`
  : '';

async function claim(id: string): Promise<LockInfo> {
  const supabase = cloud();
  if (!supabase || !activeSpace()) return { id, state: 'off' };
  if (!canEditSpace()) return { id, state: 'viewer' };
  const { data, error } = await supabase.rpc('claim_item', { item: id });
  if (error) return held.get(id) ?? { id, state: 'mine' }; // offline: keep working locally; the database still guards
  const result = data as Claim;
  if (result.viewer) return { id, state: 'viewer' };
  // Not in the space yet (a new design before its first sync): nobody else can have it; claim again shortly.
  if (result.missing) return { id, state: 'mine', pending: true };
  return result.ok ? { id, state: 'mine', until: result.until } : { id, state: 'theirs', holder: result.holder, until: result.until };
}

/** Releases with keepalive so it also works while the page unloads. */
function releaseNow(id: string) {
  const rest = restConfig(), session = currentSession();
  if (!rest || !session || !activeSpace()) return;
  const { url, key } = rest;
  void fetch(`${url}/rpc/release_item`, {
    method: 'POST', keepalive: true,
    headers: { 'content-type': 'application/json', apikey: key, authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ item: id }),
  }).catch(() => undefined);
}

const timers = new Map<string, number>();
/** Holds a lock on `id` while `owner` wants it (several owners may share one id). Returns a release function. */
export function holdLock(id: string): () => void {
  if (!activeSpace() || !cloud()) return () => undefined;
  let stopped = false;
  const refresh = async () => {
    const before = held.get(id);
    const info = await claim(id);
    if (stopped) return;
    held.set(id, info); emit();
    // The lock just became ours after someone else had it: fetch their last changes before editing.
    if (before?.state === 'theirs' && info.state === 'mine') void syncNow();
  };
  let quick = 0;
  void refresh();
  // A new item reaches the space with the first sync (about 1.5 s after an edit): claim it as soon as it is there.
  const soon = window.setInterval(() => { if (held.get(id)?.pending && quick++ < 40) void refresh(); }, 3000);
  const timer = window.setInterval(() => { void refresh(); }, RENEW_MS);
  timers.set(id, timer);
  return () => {
    stopped = true;
    window.clearInterval(timer);
    window.clearInterval(soon);
    timers.delete(id);
    if (held.get(id)?.state === 'mine') releaseNow(id);
    held.delete(id); emit();
  };
}
/** For one change to several items: claims those nobody here holds yet and fetches the others' last changes. `lockSnapshot()`
 *  then says who holds what. Returns what gives the claims back. */
export async function claimItems(ids: readonly string[]): Promise<() => void> {
  if (!activeSpace() || !cloud()) return () => undefined;
  const mine = new Set<string>();
  // An item that was just opened has no answer yet, and one that is closed meanwhile loses its own: both are asked for here.
  const ask = async () => { await Promise.all(ids.filter(id => !held.has(id)).map(async id => { mine.add(id); held.set(id, await claim(id)); })); emit(); };
  await ask();
  await syncNow();
  while (ids.some(id => !held.has(id))) await ask();
  return () => {
    for (const id of mine) if (!timers.has(id)) { if (held.get(id)?.state === 'mine') releaseNow(id); held.delete(id); }
    emit();
  };
}
/** Asks again now (the "Try again" button). */
export async function retryLock(id: string) { const info = await claim(id); held.set(id, info); emit(); if (info.state === 'mine') await syncNow(); return info; }

if (typeof window !== 'undefined') window.addEventListener('pagehide', () => { for (const info of held.values()) if (info.state === 'mine') releaseNow(info.id); });
