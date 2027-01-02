// The studio's activity log: what the studio did and what Pega or the AI answered, newest last, so nothing happens out
// of sight (the log button in the left rail opens it). Kept in memory in this tab only, at most MAX entries; nothing is
// sent anywhere. Every text is cleaned like a bug report's errors (src/feedback.ts cleanError): no tokens, keys,
// secrets or server addresses, and never a request or answer body, only what happened and the outcome.

export type ActivityArea = 'pega' | 'run' | 'setup' | 'publish' | 'ai' | 'studio';
export type ActivityStatus = 'ok' | 'warning' | 'error' | 'info';
export interface ActivityEntry {
  id: number;
  at: number;
  area: ActivityArea;
  status: ActivityStatus;
  /** One line: what happened ("GET cases/RC-1001", "Set up: update-rule ApproveRecipe"). */
  title: string;
  /** What came back: status, Pega's own message, the lint report… (cleaned, at most DETAIL_MAX characters). */
  detail?: string;
  ms?: number;
  /** Kept from an earlier visit (this device's rolling store, src/activity-store.ts): shown and downloaded, never sent again. */
  earlier?: boolean;
}
export const ACTIVITY_MAX = 2000;
export const DETAIL_MAX = 4000;
export const AREA_LABELS: Record<ActivityArea, string> = { pega: 'Pega API', run: 'Running app', setup: 'Set up', publish: 'Publish', ai: 'AI', studio: 'Studio' };

/** Text without addresses, tokens, keys or secrets (the same rules as a bug report's errors, without its length cap). */
export function cleanActivity(text: string, max = DETAIL_MAX): string {
  return String(text)
    .replace(/https?:\/\/[^\s"'<>]+/g, '<address>')
    .replace(/\b(Bearer|access_token|refresh_token|client_secret|token|key|secret|password)\b(["']?\s*[:= ]\s*["']?)[^\s"',}]+/gi, '$1$2<hidden>')
    .replace(/(eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\S*|sk-ant-[A-Za-z0-9_-]+)/g, '<hidden>')
    // A long run that looks like a token (many digits); Pega class names and paths (MyOrg-DIYRecipe-Work-…) stay readable.
    .replace(/[A-Za-z0-9+_=-]{40,}/g, run => (run.match(/\d/g)?.length ?? 0) >= 6 ? '<hidden>' : run)
    .slice(0, max);
}

let entries: ActivityEntry[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

/** Adds an entry (cleaned) and tells the panel. */
export function logActivity(entry: Omit<ActivityEntry, 'id' | 'at'> & { at?: number }): void {
  const clean: ActivityEntry = { id: nextId++, at: entry.at ?? Date.now(), area: entry.area, status: entry.status, title: cleanActivity(entry.title, 300) };
  if (entry.detail) clean.detail = cleanActivity(entry.detail);
  if (typeof entry.ms === 'number' && Number.isFinite(entry.ms)) clean.ms = Math.max(0, Math.round(entry.ms));
  // Full: the oldest step of a running case goes first, so a long case never pushes out what was published or set up.
  if (entries.length >= ACTIVITY_MAX) { const step = entries.findIndex(item => item.area === 'run'); entries = entries.filter((_, index) => index !== Math.max(0, step)); }
  entries = [...entries, clean];
  for (const listener of listeners) listener();
}
export const activityEntries = (): readonly ActivityEntry[] => entries;
export function subscribeActivity(listener: () => void): () => void { listeners.add(listener); return () => { listeners.delete(listener); }; }
/** Tests only: the log is an audit trail, so the studio offers no way to clear it (it rolls over on its own). */
export function clearActivity(): void { entries = []; for (const listener of listeners) listener(); }
/** Entries from earlier visits, put before this visit's (oldest first). */
export function restoreActivity(earlier: readonly Omit<ActivityEntry, 'id'>[]): void {
  const restored = earlier.map(entry => ({ ...entry, id: nextId++, earlier: true }));
  entries = [...restored, ...entries].slice(-ACTIVITY_MAX);
  for (const listener of listeners) listener();
}
/** This browser tab, in the log and in what is sent to the server. */
export const TAB_ID = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
/** The log as JSON lines (Download): the fields a log tool reads, one entry per line, oldest first. */
export function activityJsonLines(list: readonly ActivityEntry[]): string {
  return list.map(entry => JSON.stringify({ ts: new Date(entry.at).toISOString(), source: 'constellation-studio', kind: 'activity', area: entry.area, status: entry.status, title: entry.title, ...(entry.detail ? { detail: entry.detail } : {}), ...(entry.ms !== undefined ? { ms: entry.ms } : {}), ...(entry.earlier ? { earlier: true } : { tab: TAB_ID }) })).join('\n') + (list.length ? '\n' : '');
}

/** Times a call and logs its outcome; the call's own result or error passes through unchanged. */
export async function tracked<T>(area: ActivityArea, title: string, run: () => Promise<T>, outcome?: (result: T) => { status?: ActivityStatus; detail?: string }): Promise<T> {
  const started = Date.now();
  try {
    const result = await run();
    const extra = outcome?.(result) ?? {};
    logActivity({ area, status: extra.status ?? 'ok', title, detail: extra.detail, ms: Date.now() - started });
    return result;
  } catch (error) {
    if ((error as Error)?.name !== 'AbortError') logActivity({ area, status: 'error', title, detail: error instanceof Error ? error.message : String(error), ms: Date.now() - started });
    else logActivity({ area, status: 'info', title, detail: 'Stopped.', ms: Date.now() - started });
    throw error;
  }
}

/** A Pega API path as logged: the path only (query values left out: they can hold search text). */
export const pathOnly = (path: string) => path.replace(/^\/+/, '').split('?')[0];

/** The log as plain text (Copy), oldest first. */
export function activityText(list: readonly ActivityEntry[]): string {
  return list.map(entry => `${new Date(entry.at).toISOString()} ${entry.status.toUpperCase().padEnd(7)} [${AREA_LABELS[entry.area]}] ${entry.title}${entry.ms !== undefined ? ` (${entry.ms} ms)` : ''}${entry.detail ? `\n    ${entry.detail.replace(/\n/g, '\n    ')}` : ''}`).join('\n');
}
