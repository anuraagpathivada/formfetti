// Rules of the hosted /pega proxy (server/pega-function.ts, deployed on Vercel). The local dev proxy trusts the
// person at the keyboard; a hosted one is on the internet, so it must never become an open proxy:
//  1. only signed-in studio users (a valid Supabase session, checked with Supabase on every new token),
//  2. only calls made by the studio page itself (same-origin fetch metadata, matching Origin),
//  3. only the Pega server registered for that person (public.pega_servers), over https, never private/internal
//     addresses, never redirects,
//  4. only Pega's REST paths (/prweb/... or the configured app path), no path tricks,
//  5. a per-person request budget.
// Pure functions here (unit-tested in src/hosted-proxy.test.ts); the function wires them to Node's http types.

export type Headers = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;

/** PEGA_ALLOWED_HOSTS: comma-separated host names, optionally "*.example.com" for subdomains (never "*" alone). */
export function parseAllowList(value: string | undefined): string[] {
  return (value ?? '').split(/[\s,]+/).map(item => item.trim().toLowerCase()).filter(item => /^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(item));
}

/** The host of a registered server origin ("https://host"), or null if it is not exactly that shape. */
export function registeredHost(origin: string | null | undefined): string | null {
  const match = /^https:\/\/([a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+)$/.exec(origin ?? '');
  return match ? match[1] : null;
}

/** The Pega server the request names (x-pega-server), if it is https, has no credentials or path tricks and is allowed. */
export function allowedTarget(server: string | undefined, allow: readonly string[]): URL | null {
  if (!server) return null;
  let url: URL;
  try { url = new URL(server.trim()); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
  if (url.pathname !== '/' && url.pathname !== '') return null; // the server only; paths come from the request
  if (url.port && url.port !== '443') return null;
  const host = url.hostname.toLowerCase();
  const ok = allow.some(rule => rule.startsWith('*.') ? host.endsWith(rule.slice(1)) && host.length > rule.length - 1 : host === rule);
  return ok ? url : null;
}

/** Pega REST paths only: /<app path>/api/..., /<app path>/PRRestService/..., the OAuth token endpoint. */
export function allowedPath(path: string): boolean {
  if (!path.startsWith('/') || path.startsWith('//')) return false;
  let decoded: string;
  try { decoded = decodeURIComponent(path.split('?')[0]); } catch { return false; }
  if (/(^|\/)\.\.?(\/|$)|\\|[\u0000-\u001f]/.test(decoded)) return false;
  return /^\/[A-Za-z0-9_-]+(\/app\/[A-Za-z0-9_-]+)?\/(api\/application\/v2|api\/v1|PRRestService)\//.test(decoded);
}

/** Non-public IPv4: this network, private, carrier NAT, loopback, link-local, IETF/test/benchmark ranges, 6to4 relay, multicast, reserved. */
function privateV4(a: number, b: number, c: number): boolean {
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 192 && b === 88 && c === 99) || (a === 192 && b === 168)
    || (a === 198 && (b === 18 || b === 19)) || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113) || a >= 224;
}

/** The eight 16-bit groups of an IPv6 address (with an embedded dotted IPv4 tail), or null if it is not one. */
function v6Groups(ip: string): number[] | null {
  let text = ip;
  const tail = /^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(text);
  if (tail) {
    const parts = tail.slice(2).map(Number);
    if (parts.some(part => part > 255)) return null;
    text = `${tail[1]}${((parts[0] << 8) | parts[1]).toString(16)}:${((parts[2] << 8) | parts[3]).toString(16)}`;
  }
  if (!/^[0-9a-f:]+$/.test(text) || (text.match(/::/g) ?? []).length > 1) return null;
  const [head, rest] = text.includes('::') ? text.split('::') : [text, null];
  const left = head ? head.split(':') : [];
  const right = rest ? rest.split(':') : [];
  const missing = 8 - left.length - right.length;
  if (rest === null ? left.length !== 8 : missing < 1) return null;
  const groups = [...left, ...Array(rest === null ? 0 : missing).fill('0'), ...right];
  if (groups.some(group => !/^[0-9a-f]{1,4}$/.test(group))) return null;
  return groups.map(group => parseInt(group, 16));
}

/**
 * Private, loopback, link-local and other non-public addresses (IPv4 and IPv6). Fails closed: anything that is not a
 * plain public address (unparsable text, IPv4 with odd octets) counts as private. IPv6 is public only inside global
 * unicast 2000::/3, minus Teredo, 6to4, documentation, benchmarking, ORCHID and NAT64; IPv4-mapped and -compatible
 * addresses are judged by their IPv4 part.
 */
export function isPrivateAddress(address: string): boolean {
  const ip = address.trim().toLowerCase().replace(/%.*$/, '');
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (v4) {
    const parts = v4.slice(1).map(Number);
    return parts.some(part => part > 255) || privateV4(parts[0], parts[1], parts[2]);
  }
  const groups = v6Groups(ip);
  if (!groups) return true;
  const [g0, g1, g2, g3, g4, g5, g6, g7] = groups;
  const embedded = () => privateV4(g6 >> 8, g6 & 0xff, g7 >> 8);
  // ::ffff:a.b.c.d (mapped) and ::a.b.c.d (compatible, deprecated): the IPv4 address decides; :: and ::1 are not public.
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && (g5 === 0xffff || g5 === 0)) return g5 === 0 && g6 === 0 ? true : embedded();
  if (g0 < 0x2000 || g0 > 0x3fff) return true; // ULA fc00::/7, link/site-local fe80::/9 + fec0::/10, multicast, 64:ff9b::/96, 100::/64…
  if (g0 === 0x2002) return true; // 6to4
  if (g0 === 0x2001 && (g1 === 0 || g1 === 0xdb8 || (g1 >= 0x10 && g1 <= 0x2f) || (g1 === 2 && g2 === 0))) return true; // Teredo, docs, ORCHID, benchmarking
  if (g0 === 0x3fff && g1 <= 0x0fff) return true; // documentation 3fff::/20
  return false;
}

/** The request comes from the studio page (same origin) and not from another site. */
export function fromHostedStudio(headers: Headers, studioOrigin?: string): boolean {
  const site = one(headers['sec-fetch-site']);
  if (site !== undefined && site !== 'same-origin') return false;
  const origin = one(headers.origin);
  const host = one(headers['x-forwarded-host']) ?? one(headers.host);
  if (origin === undefined) return true;
  if (studioOrigin) return origin === studioOrigin;
  try { const parsed = new URL(origin); return parsed.protocol === 'https:' && parsed.host === host; } catch { return false; }
}

/** Fixed-window request budget per key (person). Returns false when the key is over budget. */
export function rateLimiter(limit: number, windowMs: number, now: () => number = Date.now) {
  const windows = new Map<string, { start: number; count: number }>();
  return (key: string) => {
    const at = now();
    const current = windows.get(key);
    if (!current || at - current.start >= windowMs) { windows.set(key, { start: at, count: 1 }); if (windows.size > 10_000) windows.clear(); return true; }
    current.count++;
    return current.count <= limit;
  };
}

/** The session token sent by the studio (x-studio-session), if it looks like a JWT. */
export function sessionToken(headers: Headers): string | null {
  const value = one(headers['x-studio-session']);
  return value && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value) && value.length < 8192 ? value : null;
}

/** Upstream URL: the allowed server + the request path and its query (minus the routing parameter). */
export function upstreamUrl(target: URL, path: string, query: URLSearchParams): string {
  const rest = new URLSearchParams(query);
  rest.delete('__path');
  const search = rest.toString();
  return `${target.origin}${path}${search ? `?${search}` : ''}`;
}

// ---- Online runner (server/runner-function.ts) ----------------------------------------------------------------------
// The runner lives on its own address and has no studio session. The studio hands it a runner ticket (see the
// runner_tickets migration); the runner's server keeps it in an HttpOnly, Secure, SameSite=Strict, host-only cookie.

export const RUNNER_TICKET_COOKIE = '__Host-runner-ticket';
/** The runner ticket from the Cookie header (64 lower-case hex characters), or null. */
export function runnerTicketFrom(headers: Headers): string | null {
  const cookie = one(headers.cookie) ?? '';
  const match = new RegExp(`(?:^|;\\s*)${RUNNER_TICKET_COOKIE.replace(/[-]/g, '\\-')}=([0-9a-f]{64})(?:;|$)`).exec(cookie);
  return match ? match[1] : null;
}
/** A runner ticket sent in a request body (64 lower-case hex characters), or null. */
export const validTicket = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
/** Set-Cookie for the ticket: scripts cannot read it, it goes only to this host over https, never cross-site. */
export const ticketCookie = (ticket: string, maxAgeSeconds = 12 * 60 * 60) =>
  `${RUNNER_TICKET_COOKIE}=${ticket}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=Strict`;

// The pass for the runner's own files (Pega's components): the same secret for everyone, made new at every build, given only
// for a live ticket (server/runner-function.ts). The studio shows the runner's preview page in a frame on another site, so
// the browser must send it there too; Partitioned keeps it apart per site that shows the frame.
export const RUNNER_FILES_COOKIE = '__Host-runner-files';
export const filesCookie = (secret: string, maxAgeSeconds = 12 * 60 * 60) =>
  `${RUNNER_FILES_COOKIE}=${secret}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=None; Partitioned`;

/** The Pega server the runner names: the x-pega-server header (fetch) or its pega-server-* cookie (Pega's own XHR). */
export function runnerServerOf(headers: Headers): string | undefined {
  const header = one(headers['x-pega-server']);
  if (header) return header;
  const match = /(?:^|;\s*)pega-server-[a-z0-9]*=([^;]+)/.exec(one(headers.cookie) ?? '');
  if (!match) return undefined;
  try { return decodeURIComponent(match[1]); } catch { return undefined; }
}

/**
 * The runner's server setting is the server plus its application path (https://host/prweb). The target is only the
 * origin, and only if it is the registered host; the path the runner calls comes from the request and must be a Pega
 * REST path (allowedPath).
 */
export function runnerTarget(server: string | undefined, registered: string | null): URL | null {
  if (!server || !registered) return null;
  let url: URL;
  try { url = new URL(server.trim()); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
  if (!/^(\/[A-Za-z0-9_-]+)*\/?$/.test(url.pathname)) return null;
  return allowedTarget(url.origin, [registered]);
}
/** The token endpoint under the runner's server setting (https://host/prweb → /prweb/PRRestService/oauth2/v1/token). */
export function tokenPath(server: string): string {
  return `${new URL(server.trim()).pathname.replace(/\/+$/, '')}/PRRestService/oauth2/v1/token`;
}
/** Runner calls carry a few Pega SDK headers on top of the studio's (Constellation's object id, context, remote system). */
export const runnerExtraRequestHeaders = ['x-c11n-obj-id', 'context', 'remotesystemid', 'if-none-match'] as const;
export const runnerExtraResponseHeaders = ['x-c11n-obj-id', 'remotesystemid'] as const;
