// Sends the activity log to the studio's server in small batches, so it can be kept and streamed to a log tool
// (local or Docker studio: rolling files, stdout or a collector, src/activity-server.ts; online studio: the function log
// and its log drain, server/activity-function.ts). Only this visit's entries are sent; earlier ones were sent then.
// Online only when signed in (the server records the account as the actor). A server without the endpoint (an older
// studio) answers 404 and sending stops for this visit.
import { TAB_ID, activityEntries, subscribeActivity } from './activity-log.ts';
import type { ActivityEntry } from './activity-log.ts';

export const SHIP_EVERY_MS = 5000;
export const SHIP_BATCH = 100;
export const QUEUE_MAX = 1000;

export interface ShipOptions {
  /** Online: the studio session token (no token, nothing is sent); local: undefined. */
  session?: () => string | undefined;
  hosted: boolean;
  fetcher?: typeof fetch;
}

/** A running case's steps stay on this device: Pega's refusals can quote what someone typed, and case data is not logged. */
const sent = (entry: ActivityEntry) => entry.area !== 'run';
const body = (list: readonly ActivityEntry[]) => JSON.stringify({ tab: TAB_ID, entries: list.map(({ at, area, status, title, detail, ms }) => ({ at, area, status, title, detail, ms })) });

/** Starts sending; returns a function that stops it. */
export function shipActivity(options: ShipOptions): () => void {
  const fetcher = options.fetcher ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  let queue: ActivityEntry[] = activityEntries().filter(entry => !entry.earlier && sent(entry));
  let last = Math.max(0, ...activityEntries().map(entry => entry.id));
  let stopped = false;
  let sending = false;
  const stopListening = subscribeActivity(() => {
    const fresh = activityEntries().filter(entry => !entry.earlier && entry.id > last);
    if (!fresh.length) return;
    last = fresh[fresh.length - 1].id;
    queue = [...queue, ...fresh.filter(sent)].slice(-QUEUE_MAX);
    if (queue.length >= SHIP_BATCH) void flush();
  });
  const headers = (): Record<string, string> | null => {
    const token = options.session?.();
    if (options.hosted && !token) return null;
    return { 'content-type': 'application/json', 'x-studio-activity': '1', ...(token ? { 'x-studio-session': token } : {}) };
  };
  async function flush(keepalive = false): Promise<void> {
    if (stopped || sending || !queue.length) return;
    const head = headers();
    if (!head) return;
    const batch = queue.slice(0, SHIP_BATCH);
    sending = true;
    try {
      const answer = await fetcher('/activity-log', { method: 'POST', headers: head, body: body(batch), keepalive });
      if (answer.ok || answer.status === 400) queue = queue.slice(batch.length);
      else if (answer.status === 404 || answer.status === 405 || answer.status === 501) stop();
      // 401/403/429/5xx: kept, tried again on the next tick.
    } catch { /* offline: kept */ }
    finally { sending = false; }
  }
  const timer = setInterval(() => { void flush(); }, SHIP_EVERY_MS);
  const leave = () => { void flush(true); };
  if (typeof window !== 'undefined') window.addEventListener('pagehide', leave);
  function stop() {
    stopped = true;
    clearInterval(timer);
    stopListening();
    if (typeof window !== 'undefined') window.removeEventListener('pagehide', leave);
  }
  return stop;
}
