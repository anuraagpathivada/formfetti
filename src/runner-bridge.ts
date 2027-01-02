// Records "as the signed-in user": DX API v2 calls go to the runner window (signed in to Pega as the real operator
// with the public OAuth client), which performs them and answers by postMessage (pega-runner/src/studio/dx-bridge.ts).
// The studio never sees that operator's token. `RunnerTransport` has the same `requestRaw` as `PegaClient`, so
// `DxApi` works on top of it unchanged.
import { dxErrorDetails, withQuery } from './pega.ts';
import type { DxRequestInit, DxResponse } from './pega.ts';
import { logActivity, pathOnly } from './activity-log.ts';

interface BridgeWindow { postMessage(message: unknown, targetOrigin: string): void; closed?: boolean }
interface MessageSource { addEventListener(type: 'message', listener: (event: MessageEvent) => void): void; removeEventListener(type: 'message', listener: (event: MessageEvent) => void): void }

const plainHeaders = (headers: HeadersInit | undefined): Record<string, string> => {
  if (!headers) return {};
  if (typeof Headers !== 'undefined' && headers instanceof Headers) return Object.fromEntries(headers.entries());
  return Array.isArray(headers) ? Object.fromEntries(headers) : { ...headers as Record<string, string> };
};

export class RunnerTransport {
  private target: BridgeWindow;
  private origin: string;
  private events: MessageSource;
  private timeoutMs: number;
  private counter = 0;
  /** Operator name the runner reported (shown in the recorder). */
  operator: string;
  constructor(target: BridgeWindow, origin: string, operator = '', events: MessageSource = window, timeoutMs = 60000) {
    this.target = target; this.origin = origin; this.operator = operator; this.events = events; this.timeoutMs = timeoutMs;
  }
  get open() { return !this.target.closed; }

  /** Like PegaClient's: every call goes to the activity log (as the runner's signed-in operator: Record from Pega). */
  async requestRaw<T = any>(path: string, init: DxRequestInit = {}): Promise<DxResponse<T>> {
    const title = `${String(init.method ?? 'GET').toUpperCase()} ${pathOnly(path)} (as the runner's operator)`;
    const started = Date.now();
    try {
      const response = await this.send<T>(path, init);
      const messages = response.ok ? [] : dxErrorDetails(response.data).map(item => item.message).filter(Boolean);
      logActivity({ area: 'pega', status: response.ok ? 'ok' : response.status >= 500 ? 'error' : 'warning', title, detail: `${response.status}${messages.length ? `: ${messages.join('\n')}` : ''}`, ms: Date.now() - started });
      return response;
    } catch (error) {
      logActivity({ area: 'pega', status: 'error', title, detail: error instanceof Error ? error.message : String(error), ms: Date.now() - started });
      throw error;
    }
  }

  private send<T = any>(path: string, init: DxRequestInit = {}): Promise<DxResponse<T>> {
    if (this.target.closed) return Promise.reject(new Error('The runner window was closed. Reopen it to record as the signed-in user, then start a new recording: Pega keeps this case locked for the closed session until its lock times out (often 30 minutes).'));
    if (init.body !== undefined && init.body !== null) return Promise.reject(new Error('File uploads are not sent through the runner.'));
    const headers = plainHeaders(init.headers);
    const ifMatch = headers['If-Match'] ?? headers['if-match'];
    const id = `dx-${Date.now().toString(36)}-${++this.counter}`;
    const started = Date.now();
    return new Promise((resolve, reject) => {
      const done = () => { clearTimeout(timer); this.events.removeEventListener('message', listener); };
      const timer = setTimeout(() => { done(); reject(new Error('The runner did not answer. Is it still open and signed in to Pega?')); }, this.timeoutMs);
      const listener = (event: MessageEvent) => {
        if (event.origin !== this.origin || event.data?.type !== 'studio-dx-response' || event.data.id !== id) return;
        done();
        const { status, data, eTag, error } = event.data as { status: number; data: T; eTag: string; error?: string };
        if (!status) { reject(new Error(error || 'The runner could not reach Pega.')); return; }
        resolve({ status, ok: status >= 200 && status < 300, data, eTag: eTag ?? '', headers: eTag ? { etag: eTag } : {}, durationMs: Date.now() - started });
      };
      this.events.addEventListener('message', listener);
      this.target.postMessage({ type: 'studio-dx-request', id, method: (init.method ?? 'GET').toUpperCase(), path: withQuery(path, init.query), body: init.json, ...(ifMatch ? { ifMatch } : {}) }, this.origin);
    });
  }
}

/**
 * Opens (or reuses) the runner window and waits until it is signed in to Pega (the user may have to sign in there
 * first). Resolves with a transport for that window; rejects after `waitMs` or when the window is closed.
 */
export function connectRunner(launch: { url: string; origin: string; name: string; root?: string }, waitMs = 300000, ticket?: () => Promise<string>): Promise<RunnerTransport> {
  // An open runner (from Run in Pega) is used as it is, without reloading it; a new window, or one that does not
  // answer within a few seconds (still on an older page), loads the runner page.
  const target = window.open('', launch.name);
  if (!target) return Promise.reject(new Error('Allow pop-ups to open the Pega runner.'));
  let blank = false;
  try { blank = target.location.href === 'about:blank'; } catch { /* another origin: an existing runner or the Pega sign-in */ }
  // The online runner asks this window (its opener) for a runner ticket by message; it is never put in the address,
  // where any link could plant one (config-override.ts chooseTicket). Asked for once, given only to the runner's origin.
  let issued: Promise<string> | null = null;
  const onAsk = (event: MessageEvent) => {
    if (!ticket || event.origin !== launch.origin || event.source !== target || event.data?.type !== 'studio-runner-ticket-request') return;
    (issued ??= ticket()).then(value => { try { target.postMessage({ type: 'studio-runner-ticket', ticket: value, root: launch.root }, launch.origin); } catch { /* closed */ } }, () => { issued = null; });
  };
  if (ticket) window.addEventListener('message', onAsk);
  const load = () => Promise.resolve().then(() => { target.location.href = launch.url; });
  return new Promise((resolve, reject) => {
    if (blank) load().catch(error => { finish(); reject(error); });
    const reload = blank ? undefined : setTimeout(() => { load().catch(() => { /* closed, or no ticket: the timeout reports it */ }); }, 4000);
    const finish = () => { window.removeEventListener('message', onAsk); clearInterval(ping); clearTimeout(timer); clearTimeout(reload); window.removeEventListener('message', listener); window.removeEventListener('focus', pingNow); document.removeEventListener('visibilitychange', pingNow); };
    const listener = (event: MessageEvent) => {
      if (event.origin !== launch.origin || event.data?.type !== 'studio-dx-ready') return;
      finish();
      resolve(new RunnerTransport(target, launch.origin, typeof event.data.operator === 'string' ? event.data.operator : ''));
    };
    window.addEventListener('message', listener);
    // The runner announces itself once signed in; pinging also finds a runner that was already signed in.
    // Chrome slows timers in a background tab (the runner is in front while the user signs in), so coming back to
    // the studio pings at once.
    const pingNow = () => {
      if (target.closed) { finish(); reject(new Error('The runner window was closed before it signed in.')); return; }
      try { target.postMessage({ type: 'studio-dx-ping' }, launch.origin); } catch { /* still on the Pega sign-in page */ }
    };
    const ping = setInterval(pingNow, 1000);
    window.addEventListener('focus', pingNow);
    document.addEventListener('visibilitychange', pingNow);
    const timer = setTimeout(() => { finish(); reject(new Error('The runner did not sign in to Pega in time. Sign in there and try again.')); }, waitMs);
  });
}
