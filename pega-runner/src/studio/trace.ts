// Live timeline: tells the studio window that opened this runner which Pega calls the running case makes, so its
// Activity log can show them as they happen (src/runner-trace.ts in the studio). Sent: method, path WITHOUT its query,
// status, time and, for a refused call, Pega's own message. Never sent: request or answer bodies, headers, tokens.
// Nothing leaves before a studio on an allowed origin, and only the window that opened this one, asked for it.
import { STUDIO_ORIGINS } from './origins';

export interface TraceEntry { at: number; kind: 'call' | 'error'; method?: string; path?: string; status?: number; ms?: number; message?: string }
const HELD_MAX = 200;
const V2 = /^.*\/api\/application\/v2\//;

/** `cases/X/views/Y` for a DX v2 call, `sign-in` for the token exchange; null for anything else (scripts, styles, messaging). */
export function tracePath(url: string, origin: string): string | null {
  let pathname: string;
  try { const parsed = new URL(url, origin); if (parsed.origin !== origin) return null; pathname = parsed.pathname; } catch { return null; }
  if (pathname === '/pega-token') return 'sign-in';
  return pathname.startsWith('/pega/') && V2.test(pathname) ? pathname.replace(V2, '').slice(0, 400) : null;
}

/** Holds entries until the studio asks, then sends each one to that window at that origin. */
export function createTrace(opener: () => { postMessage(message: unknown, origin: string): void } | null, allowed: string[]) {
  let studio = '';
  let held: TraceEntry[] = [];
  const own = new Map<string, object[]>();
  // Pega's client may encode a path again: compared decoded.
  const keyOf = (method: string, path: string) => { try { return `${method} ${decodeURIComponent(path)}`; } catch { return `${method} ${path}`; } };
  const send = (entries: TraceEntry[]) => { try { opener()?.postMessage({ type: 'studio-trace', entries }, studio); } catch { /* opener gone */ } };
  return {
    add(entry: TraceEntry) {
      if (studio) send([entry]);
      else if (opener()) held = [...held.slice(-(HELD_MAX - 1)), entry];
    },
    /** A call the studio asked this window to make (dx-bridge.ts): the studio logs it itself. Returns the undo for a call
     *  that never went out, so it cannot hide a later call of the app's own; after the call was seen it does nothing. */
    skipNext(method: string, path: string): () => void {
      const key = keyOf(method, path); const token = {};
      own.set(key, [...(own.get(key) ?? []), token]);
      return () => { const left = (own.get(key) ?? []).filter(item => item !== token); if (left.length) own.set(key, left); else own.delete(key); };
    },
    skipped(method: string, path: string): boolean {
      const key = keyOf(method, path); const [first, ...left] = own.get(key) ?? [];
      if (!first) return false;
      if (left.length) own.set(key, left); else own.delete(key);
      return true;
    },
    onMessage(event: { origin: string; source: unknown; data: any }) {
      if (event.data?.type !== 'studio-trace-on' || !allowed.includes(event.origin) || !opener() || event.source !== opener()) return;
      studio = event.origin;
      if (held.length) { send(held); held = []; }
    },
  };
}

/** Names of people never leave: an email in a path, and the operator after `followers`. */
const withoutPeople = (path: string) => path.split('/').map((part, index, all) => /@|%40/i.test(part) || all[index - 1] === 'followers' ? '(person)' : part).join('/');

/**
 * A page error in words that hold no data: only an Error's own message, never one from reading an answer (a JSON error
 * quotes the answer), without addresses, long numbers or quoted text that is not a plain name in code. Null = not worth
 * a line (the browser's harmless resize note).
 */
export function errorText(error: unknown, shown = ''): string | null {
  if (/^ResizeObserver loop/.test(shown)) return null;
  if (!(error instanceof Error)) return 'The page reported an error without a message.';
  if (error.name === 'SyntaxError') return 'SyntaxError: an answer or a script could not be read.';
  const message = error.message
    .replace(/https?:\/\/\S+/g, '(address)').replace(/\S+@\S+/g, '(person)').replace(/\d{4,}/g, '…')
    .replace(/(["'`])((?:(?!\1).)*)\1/g, (all, _quote, inside) => /^[A-Za-z_$][\w$.]*$/.test(inside) ? all : '“…”');
  return `${error.name}: ${message}`.slice(0, 300);
}

export const trace = createTrace(() => window.opener, STUDIO_ORIGINS);
window.addEventListener('message', event => trace.onMessage(event));
const pageError = (error: unknown, shown?: string) => { const message = errorText(error, shown); if (message) trace.add({ at: Date.now(), kind: 'error', message }); };
window.addEventListener('error', event => pageError(event.error, String(event.message ?? '')));
window.addEventListener('unhandledrejection', event => pageError(event.reason));

/** Reports one finished call; never throws, so it cannot disturb the call itself. */
export function traceCall(method: string, url: string, started: number, status: number, message?: string) {
  try {
    const path = tracePath(url, window.location.origin);
    const verb = method.toUpperCase();
    if (!path || trace.skipped(verb, path)) return;
    trace.add({ at: started, kind: 'call', method: verb, path: withoutPeople(path), status, ms: Date.now() - started, ...(message ? { message: message.slice(0, 1000) } : {}) });
  } catch { /* the timeline is never worth a failed call */ }
}

/** Pega's scripts also use XMLHttpRequest: the same report for those calls. */
export function traceXhr(describe: (status: number, body: string) => string | undefined, Xhr: typeof XMLHttpRequest = XMLHttpRequest) {
  const calls = new WeakMap<XMLHttpRequest, { method: string; url: string }>();
  const open = Xhr.prototype.open;
  Xhr.prototype.open = function tracedOpen(this: XMLHttpRequest, method: string, url: string | URL, ...rest: any[]) {
    calls.set(this, { method, url: String(url) });
    return (open as any).call(this, method, url, ...rest);
  } as typeof Xhr.prototype.open;
  const send = Xhr.prototype.send;
  Xhr.prototype.send = function tracedSend(this: XMLHttpRequest, body?: any) {
    const call = calls.get(this);
    if (call && tracePath(call.url, window.location.origin)) {
      const started = Date.now();
      let cancelled = false; // Pega drops an older search as the person types on: not a problem to show
      this.addEventListener('abort', () => { cancelled = true; }, { once: true });
      this.addEventListener('loadend', () => {
        if (cancelled) return;
        const text = this.status >= 400 && (this.responseType === '' || this.responseType === 'text') ? this.responseText : '';
        traceCall(call.method, call.url, started, this.status, text ? describe(this.status, text) : undefined);
      }, { once: true });
    }
    return send.call(this, body);
  };
}
