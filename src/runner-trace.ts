// Live timeline of a running case: the runner window (pega-runner/src/studio/trace.ts) reports each Pega call it makes,
// and it lands in the Activity log under "Running app" as a readable step. Paths, status and Pega's message only.
import { logActivity } from './activity-log.ts';
import type { ActivityEntry } from './activity-log.ts';

const text = (value: unknown, max: number) => typeof value === 'string' ? value.slice(0, max) : '';
const decoded = (value: string) => { try { return decodeURIComponent(value); } catch { return value; } };
/** `ASSIGN-WORKLIST MYORG-APP-WORK M-1001!FLOW` or `MYORG-APP-WORK M-1001` → `M-1001`. */
const caseOf = (key: string) => key.replace(/!.*$/, '').split(' ').at(-1) ?? key;

/** What a DX v2 call means for the person looking at the running case. */
export function traceTitle(method: string, path: string): string {
  if (path === 'sign-in') return 'Signed in to Pega';
  const [root, rawKey = '', kind = '', rawName = '', last = ''] = path.split('/').map(decoded);
  const on = rawKey ? ` · ${caseOf(rawKey)}` : '';
  if (root === 'cases' && !rawKey) return method === 'POST' ? 'Created a case' : 'Read cases';
  if (root === 'assignments' && rawKey === 'next') return 'Asked for the next piece of work';
  if ((root === 'assignments' || root === 'cases') && kind === 'actions' && rawName && (!last || last === 'refresh' || last === 'save')) {
    const what = root === 'cases' ? 'case action' : 'step';
    if (last === 'refresh') return `Refreshed the form of ${what} ${rawName}${on}`;
    if (last === 'save') return `Saved ${what} ${rawName} for later${on}`;
    return method === 'GET' ? `Opened ${what} ${rawName}${on}` : `Submitted ${what} ${rawName}${on}`;
  }
  if (root === 'assignments' && kind === 'navigation_steps') return `Moved to ${rawName || 'another step'}${on}`;
  if (root === 'cases' && kind === 'stages') return `Changed stage to ${rawName || 'the next one'}${on}`;
  if (root === 'cases' && kind === 'views' && last === 'refresh') return `Refreshed view ${rawName}${on}`;
  if (root === 'cases' && kind === 'views' && !last && method === 'GET') return `Read view ${rawName}${on}`;
  if (root === 'cases' && !kind && method === 'GET') return `Read the case${on}`;
  if (root === 'assignments' && !kind && method === 'GET') return `Read the assignment${on}`;
  if (root === 'data_views' || root === 'data') return `${method === 'DELETE' ? 'Deleted from' : method === 'PUT' || method === 'PATCH' ? 'Saved' : 'Data page'} ${rawKey}`;
  return `${method} ${decoded(path)}`;
}

/** One reported entry as a log entry; null when it is not one. */
export function traceEntry(raw: unknown, now = Date.now()): (Omit<ActivityEntry, 'id'>) | null {
  const entry = raw as Record<string, unknown> | null;
  if (!entry || typeof entry !== 'object') return null;
  // The runner's clock is this computer's; anything else is not believed.
  const at = typeof entry.at === 'number' && Math.abs(now - entry.at) < 86_400_000 ? entry.at : now;
  const message = text(entry.message, 1000);
  if (entry.kind === 'error') return { at, area: 'run', status: 'error', title: 'Error in the running app', detail: message || 'No message.' };
  const method = text(entry.method, 10); const path = text(entry.path, 400).split('?')[0];
  if (entry.kind !== 'call' || !/^[A-Z]+$/.test(method) || !path || typeof entry.status !== 'number') return null;
  const status = entry.status;
  const ok = status >= 200 && status < 400;
  const did = traceTitle(method, path);
  // When it finished: entries arrive then, so the log stays in order.
  const ended = typeof entry.ms === 'number' && entry.ms > 0 ? Math.min(now, at + entry.ms) : at;
  return {
    at: ended, area: 'run', status: ok ? 'ok' : status === 0 || status >= 500 ? 'error' : 'warning',
    title: ok ? did : `${did}: ${status === 0 ? 'no answer' : status >= 500 ? 'failed' : 'refused'}`,
    detail: `${path === 'sign-in' ? 'Token exchange' : `${method} ${decoded(path)}`}\n${message || (status ? String(status) : 'No answer from Pega.')}`,
    ...(typeof entry.ms === 'number' ? { ms: entry.ms } : {}),
  };
}

/** Listens for the runners' reports for as long as the studio is open; returns a function that stops it. */
export function listenToRunners(origins: string[], events: Pick<Window, 'addEventListener' | 'removeEventListener'> = window): () => void {
  const listen = (event: MessageEvent) => {
    if (!origins.includes(event.origin)) return;
    if (event.data?.type === 'studio-runner-ready' || event.data?.type === 'studio-runner-ticket-request') {
      try { (event.source as Window | null)?.postMessage({ type: 'studio-trace-on' }, event.origin); } catch { /* closed */ }
      return;
    }
    if (event.data?.type !== 'studio-trace' || !Array.isArray(event.data.entries)) return;
    for (const raw of event.data.entries.slice(0, 200)) { const entry = traceEntry(raw); if (entry) logActivity(entry); }
  };
  events.addEventListener('message', listen as EventListener);
  return () => events.removeEventListener('message', listen as EventListener);
}
