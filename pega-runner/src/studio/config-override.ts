// Lets Formfetti configure this runner from its UI instead of editing sdk-config.json.
// The studio opens /studio?cfg=<base64 JSON> with non-secret settings; they are kept in localStorage
// and merged over sdk-config.json whenever the SDK fetches it.
export interface RunnerConfig {
  server?: string;
  appAlias?: string;
  clientId?: string;
  caseType?: string;
  /** Presentation mode in the studio: the runner hides the Pega server's address. */
  presentation?: boolean;
}

import { HOSTED_RUNNER, STUDIO_ORIGINS } from './origins';
import { traceCall, traceXhr } from './trace';

const KEY = 'constellation-studio.runner-config';
type Store = Pick<Storage, 'length' | 'key' | 'removeItem' | 'getItem' | 'setItem'>;
/** Opened by the studio just now (Run in Pega adds ?cfg=, removed below): the runner then waits for its ticket. */
const openedWithCfg = new URLSearchParams(window.location.search).has('cfg');
const text = (value: unknown, max = 300) => (typeof value === 'string' && value.length <= max ? value.trim() : undefined);

function sanitise(data: any): RunnerConfig {
  const server = text(data?.server);
  return {
    server: server && /^https?:\/\/[^\s]+$/i.test(server) ? server.replace(/\/+$/, '') : undefined,
    appAlias: text(data?.appAlias, 120),
    clientId: text(data?.clientId, 120),
    caseType: text(data?.caseType, 200),
    ...(data?.presentation === true ? { presentation: true } : {}),
  };
}

// Pega's OAuth client accepts only the registered redirect (http://localhost:<port>/studio); opened as 127.0.0.1 the
// sign-in would fail with a redirect mismatch, so switch to localhost first (same port, path and settings).
if (window.location.hostname === '127.0.0.1') window.location.replace(window.location.href.replace('//127.0.0.1', '//localhost'));

/** Which settings that decide where the Pega sign-in goes (server, OAuth client, application) a link would change. */
export function signInChanges(incoming: RunnerConfig, stored: RunnerConfig): ('server' | 'clientId' | 'appAlias')[] {
  return (['server', 'clientId', 'appAlias'] as const).filter(key => (incoming[key] ?? '') !== (stored[key] ?? ''));
}

/** Forgets @pega/auth's saved sign-in (token, session and config info under rsTI_/rsSI_/rsCI_<client>, rsState). */
export function clearSignIn(storages: Store[] = [sessionStorage, localStorage]): string[] {
  return storages.flatMap(storage => {
    const found = Array.from({ length: storage.length }, (_, index) => storage.key(index) ?? '').filter(key => /^rs(TI|SI|CI)_|^rsState$/.test(key));
    found.forEach(key => storage.removeItem(key));
    return found;
  });
}

/**
 * Applies a ?cfg= link (base64 JSON from the studio). A link that changes the Pega server, the OAuth client or the
 * application is always confirmed first: a link (or a redirect, which keeps the studio as referrer) from anywhere else
 * could otherwise send the Pega sign-in to another host. A new server or client also forgets the saved Pega sign-in.
 * Returns whether the settings were stored.
 */
export function applyConfigLink(encoded: string, confirm: (text: string) => boolean = text => window.confirm(text), storages: Store[] = [sessionStorage, localStorage]): boolean {
  const incoming = sanitise(JSON.parse(decodeURIComponent(escape(atob(encoded)))));
  const stored = runnerConfig();
  const changes = signInChanges(incoming, stored);
  if (changes.length && !confirm(`Formfetti wants this runner to sign in to:\n\nPega server: ${incoming.server ?? '(none)'}${stored.server && changes.includes('server') ? ` (instead of ${stored.server})` : ''}\nOAuth client: ${incoming.clientId ?? '(none)'}\nApplication: ${incoming.appAlias || '(default)'}\n\nOnly continue if you just used Run in Pega in Formfetti.`)) return false;
  if (changes.includes('server') || changes.includes('clientId')) clearSignIn(storages);
  localStorage.setItem(KEY, JSON.stringify(incoming));
  return true;
}

try {
  // On 127.0.0.1 the page is about to reload as localhost (above): the link is applied there, asked once.
  const encoded = window.location.hostname === '127.0.0.1' ? null : new URLSearchParams(window.location.search).get('cfg');
  if (encoded) {
    applyConfigLink(encoded);
    const url = new URL(window.location.href);
    url.searchParams.delete('cfg');
    window.history.replaceState(null, '', url);
  }
} catch {
  // Ignore malformed configuration links.
}

const savedServer = runnerConfig().server;
// Online, the runner's relay reads the server from a cookie for Pega's own XHR calls. Locally the dev server keeps the
// confirmed server in memory instead (set below through /runner-server): a cookie could be set by any page on localhost.
if (savedServer && HOSTED_RUNNER) document.cookie = `pega-server-${window.location.port || 'hosted'}=${encodeURIComponent(savedServer)}; path=/; SameSite=Strict${window.location.protocol === 'https:' ? '; Secure' : ''}`;

/**
 * Online runner: the studio opens this page with #ticket=<runner ticket>. The runner's server turns it into an
 * HttpOnly cookie (scripts cannot read it again) that its Pega relay checks: calls reach only the Pega server
 * registered for that studio account. The ticket is removed from the address before anything else runs.
 */
/** A runner ticket sent by the studio window that opened this page (only from the studio's origin, only the opener). */
function ticketFromOpener(waitMs: number): Promise<string | null> {
  if (!window.opener) return Promise.resolve(null);
  return new Promise(resolve => {
    const done = (value: string | null) => { window.removeEventListener('message', listen); window.clearInterval(ask); window.clearTimeout(timer); resolve(value); };
    const listen = (event: MessageEvent) => {
      if (!STUDIO_ORIGINS.includes(event.origin) || event.source !== window.opener) return;
      if (event.data?.type === 'studio-runner-ticket' && typeof event.data.ticket === 'string' && /^[0-9a-f]{64}$/.test(event.data.ticket)) done(event.data.ticket);
    };
    window.addEventListener('message', listen);
    const request = () => { for (const origin of STUDIO_ORIGINS) { try { window.opener?.postMessage({ type: 'studio-runner-ticket-request' }, origin); } catch { /* opener gone */ } } };
    request();
    const ask = window.setInterval(request, 700);
    const timer = window.setTimeout(() => done(null), waitMs);
  });
}

/**
 * Which ticket to use when the page opened. A ticket from the studio window that opened this page (postMessage from a
 * studio origin) is used as it is. A ticket in the address alone could come from any link (another site could open
 * the runner with its own ticket and so its own Pega server): it is used only for a window that has an opener and only
 * after the person confirms.
 */
export async function chooseTicket(fromHash: string | undefined, fresh: boolean, fromOpener: (waitMs: number) => Promise<string | null>, hasOpener: boolean, confirm: (text: string) => boolean): Promise<string | null> {
  if (!fresh) return null;
  const sent = await fromOpener(fromHash ? 3000 : 8000);
  if (sent) return sent;
  if (!fromHash || !hasOpener) return null;
  return confirm('Formfetti opened this runner to record a case as you.\n\nOnly continue if you just started this from Formfetti.') ? fromHash : null;
}

export const runnerReady: Promise<void> = (async () => {
  if (!HOSTED_RUNNER) {
    // Local runner: the dev server forwards Pega calls (and Pega's sign-in token exchange) only to the server this page
    // confirmed (pega-runner/webpack.config.js /runner-server).
    const server = runnerConfig().server;
    if (server) {
      try { await window.fetch('/runner-server', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ server }) }); } catch { /* the proxy explains it on the first call */ }
    }
    return;
  }
  // The ticket arrives by message from the studio (Run in Pega), or in the address (#ticket=…) for a window the
  // studio opened for recording.
  const fromHash = /(?:^#|&)ticket=([0-9a-f]{64})(?:&|$)/.exec(window.location.hash)?.[1];
  if (fromHash) window.history.replaceState(null, '', window.location.pathname + window.location.search);
  const ticket = await chooseTicket(fromHash, openedWithCfg || !!fromHash, ticketFromOpener, !!window.opener, text => window.confirm(text));
  if (!ticket) return;
  try {
    await window.fetch('/runner-session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ticket }), credentials: 'same-origin' });
  } catch { /* the relay explains a missing session on the first Pega call */ }
})();

export function runnerConfig(): RunnerConfig {
  try {
    return sanitise(JSON.parse(localStorage.getItem(KEY) ?? '{}'));
  } catch {
    return {};
  }
}

// The Mashup API often rejects with no reason; keep the last failed Pega response so the runner can explain it.
let lastPegaError = '';
export const takeLastPegaError = () => {
  const value = lastPegaError;
  lastPegaError = '';
  return value;
};
/** Pega's own words in an error answer ('' when it has none of Pega's error fields). */
const pegaWords = (body: string): string => {
  const data = JSON.parse(body);
  const details = (data.errorDetails ?? data.errors ?? []).map((item: any) => item.localizedValue ?? item.message ?? item.ID).filter(Boolean);
  return String(details.join('; ') || data.localizedValue || data.message || data.errorClassification || '');
};
/** For the studio's timeline: Pega's own words only, never a piece of the answer itself. */
export const describeForStudio = (status: number, body: string): string | undefined => {
  try { const words = pegaWords(body); return words ? `${status}: ${words}` : undefined; } catch { return undefined; }
};
const describe = (status: number, body: string) => {
  try {
    return `${status}: ${pegaWords(body) || body.slice(0, 300)}`;
  } catch {
    return `${status}: ${body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300)}`;
  }
};

const originalFetch = window.fetch.bind(window);
if (typeof XMLHttpRequest !== 'undefined') traceXhr(describeForStudio);

/**
 * Online, Pega's eTag headers travel to the runner's relay as x-pega-if-match / x-pega-if-none-match (the relay turns
 * them back, src/pega-proxy.ts): Vercel's edge would otherwise evaluate If-Match itself and answer 412, because Pega's
 * eTags are weak. Pega's own scripts send them with fetch and with XMLHttpRequest, so both are covered.
 */
export function carryConditionalHeaders(headers: Headers) {
  for (const [real, carried] of [['if-match', 'x-pega-if-match'], ['if-none-match', 'x-pega-if-none-match']]) {
    const value = headers.get(real);
    if (value !== null) { headers.delete(real); headers.set(carried, value); }
  }
}
if (HOSTED_RUNNER && typeof XMLHttpRequest !== 'undefined') {
  const relayUrls = new WeakMap<XMLHttpRequest, boolean>();
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function patchedOpen(this: XMLHttpRequest, method: string, url: string | URL, ...rest: any[]) {
    const href = new URL(String(url), window.location.href).href;
    relayUrls.set(this, href.startsWith(`${window.location.origin}/pega/`) || href.startsWith(`${window.location.origin}/pega-token`));
    return (open as any).call(this, method, url, ...rest);
  } as typeof XMLHttpRequest.prototype.open;
  const getHeader = XMLHttpRequest.prototype.getResponseHeader;
  XMLHttpRequest.prototype.getResponseHeader = function patchedGetResponseHeader(this: XMLHttpRequest, name: string) {
    if (relayUrls.get(this) && name.toLowerCase() === 'etag') return getHeader.call(this, 'x-pega-etag') ?? getHeader.call(this, name);
    return getHeader.call(this, name);
  };
  const getAll = XMLHttpRequest.prototype.getAllResponseHeaders;
  XMLHttpRequest.prototype.getAllResponseHeaders = function patchedGetAllResponseHeaders(this: XMLHttpRequest) {
    const all = getAll.call(this);
    const exact = relayUrls.get(this) ? getHeader.call(this, 'x-pega-etag') : null;
    return exact ? all.replace(/^etag:.*$/gim, `etag: ${exact}`) : all;
  };
  const setHeader = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.setRequestHeader = function patchedSetRequestHeader(this: XMLHttpRequest, name: string, value: string) {
    const lower = name.toLowerCase();
    const carried = relayUrls.get(this) && (lower === 'if-match' || lower === 'if-none-match') ? `x-pega-${lower}` : name;
    return setHeader.call(this, carried, value);
  };
}
/**
 * Pega rejected the saved token (expired, or revoked when the operator signed in again): forget it and start a new
 * sign-in instead of leaving the runner on "Signing in…". At most once a minute, so a server that keeps refusing
 * shows its error rather than looping.
 */
export function restartSignIn(storages: Store[] = [sessionStorage, localStorage], reload = () => window.location.reload(), now = Date.now()) {
  const guard = 'constellation-studio.reauth';
  if (now - Number(storages[0].getItem(guard) ?? 0) < 60_000) return false;
  const keys = clearSignIn(storages);
  storages[0].setItem(guard, String(now));
  sendLog(`401 invalid token: cleared ${keys.length} saved sign-in item(s), signing in again`);
  reload();
  return true;
}
// Dev-only: forward console errors and unhandled rejections to runner-debug.log via the dev server.
const sendLog = (text: string) => HOSTED_RUNNER ? Promise.resolve() : originalFetch('/runner-log', { method: 'POST', body: text.slice(0, 4000) }).catch(() => undefined);
const asText = (value: any) => { try { return value instanceof Error ? `${value.message}\n${value.stack}` : typeof value === 'string' ? value : JSON.stringify(value); } catch { return String(value); } };
const originalError = console.error.bind(console);
console.error = (...args: any[]) => { sendLog(`console.error ${args.map(asText).join(' ')}`); originalError(...args); };
window.addEventListener('unhandledrejection', event => sendLog(`unhandledrejection ${asText(event.reason)}`));
window.addEventListener('error', event => sendLog(`error ${event.message} ${event.filename}:${event.lineno}`));
window.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith(`${window.location.origin}/pega-token`) || url.startsWith(`${window.location.origin}/pega/`)) {
    const headers = new Headers(input instanceof Request ? input.headers : undefined);
    new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
    headers.set('x-pega-server', runnerConfig().server ?? '');
    if (HOSTED_RUNNER) carryConditionalHeaders(headers);
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    const started = Date.now();
    let response: Response;
    try { response = await originalFetch(input, { ...init, headers }); }
    catch (error) { if ((error as Error)?.name !== 'AbortError') traceCall(method, url, started, 0); throw error; }
    // Online, Pega's own eTag comes as x-pega-etag (the edge may weaken ETag); Pega's scripts read ETag.
    const exact = HOSTED_RUNNER ? response.headers.get('x-pega-etag') : null;
    if (exact && response.headers.get('etag') !== exact) {
      const fixed = new Headers(response.headers);
      fixed.set('etag', exact);
      response = new Response(response.body, { status: response.status, statusText: response.statusText, headers: fixed });
    }
    if (!response.ok) {
      const path = new URL(url).pathname.replace(/^.*\/api\/application\/v2\//, '');
      const body = await response.clone().text();
      lastPegaError = `${init?.method ?? 'GET'} ${path} ? ${describe(response.status, body)}`;
      traceCall(method, url, started, response.status, describeForStudio(response.status, body));
      if (response.status === 401 && /invalid_token|expired/i.test(body)) restartSignIn();
    } else traceCall(method, url, started, response.status);
    return response;
  }
  if (!/(^|\/)sdk-config\.json(\?|$)/.test(url)) return originalFetch(input, init);
  const response = await originalFetch(input, init);
  const override = runnerConfig();
  if (!response.ok || !Object.values(override).some(Boolean)) return response;
  const config = await response.json();
  config.theme = 'light';
  // One fixed redirect URI to register in Pega, whichever runner path started the login.
  config.authConfig.redirectUri = `${window.location.origin}/studio`;
  // Token exchange goes through the dev server (see webpack.config.js) so gateways that block browser token calls still work.
  if (override.server) {
    config.authConfig.token = `${window.location.origin}/pega-token`;
    // Login still happens on Pega itself; API calls go through the dev-server /pega proxy.
    config.authConfig.authorize = `${override.server}/PRRestService/oauth2/v1/authorize`;
    config.authConfig.revoke = `${window.location.origin}/pega${new URL(override.server).pathname}/PRRestService/oauth2/v1/revoke`;
  }
  if (override.server) config.serverConfig.infinityRestServerUrl = `${window.location.origin}/pega${new URL(override.server).pathname}`;
  if (override.appAlias !== undefined) config.serverConfig.appAlias = override.appAlias;
  if (override.caseType) config.serverConfig.appMashupCaseType = override.caseType;
  if (override.clientId) {
    config.authConfig.mashupClientId = override.clientId;
    config.authConfig.portalClientId = override.clientId;
    config.authConfig.mashupGrantType = 'authCode';
  }
  return new Response(JSON.stringify(config), { status: 200, headers: { 'Content-Type': 'application/json' } });
};
