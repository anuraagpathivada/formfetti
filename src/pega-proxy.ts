/**
 * Header rules for the dev-server `/pega` proxy (vite.config.ts). Pure functions so they can be unit-tested.
 * Only an allow-list crosses the proxy: browser cookies, Host, Origin and the x-pega-server routing header are never
 * forwarded upstream, and hop-by-hop/encoding headers are never copied back (Node's fetch already decoded the body).
 */

/** Request headers forwarded to Pega. */
export const forwardedRequestHeaders = ['accept', 'accept-language', 'content-type', 'authorization', 'if-match', 'if-none-match', 'x-origin-channel'] as const;
/**
 * Response headers copied back to the browser (same origin, so the client can read them, e.g. `etag`). Never
 * WWW-Authenticate: a relayed Basic challenge would make the browser show a sign-in dialog for the studio's own address.
 */
export const forwardedResponseHeaders = ['content-type', 'content-disposition', 'etag', 'location', 'cache-control', 'last-modified', 'retry-after'] as const;

export function proxyRequestHeaders(incoming: Record<string, string | string[] | undefined>): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const key of forwardedRequestHeaders) {
    const value = incoming[key];
    if (typeof value === 'string' && value) headers[key] = value;
    else if (Array.isArray(value) && value.length) headers[key] = value.join(', ');
  }
  // Pega's eTags travel to the proxies as x-pega-if-match / x-pega-if-none-match and become the real headers here.
  // Hosting edges (Vercel) evaluate If-Match themselves against the proxy's answer and reply 412: Pega's eTags are
  // weak (W/"…"), which never pass that strict comparison, and a successful update answers with a new eTag anyway.
  for (const [carried, real] of carriedConditionals) {
    const value = incoming[carried];
    const text = Array.isArray(value) ? value.join(', ') : value;
    if (text) headers[real] = text;
  }
  return headers;
}

/** Conditional headers carried under their own names between the page and the proxy (see proxyRequestHeaders). */
export const carriedConditionals = [['x-pega-if-match', 'if-match'], ['x-pega-if-none-match', 'if-none-match']] as const;
/** Moves If-Match / If-None-Match to the carried names, for requests that go through a studio or runner proxy. */
export function carryConditionals(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    const carried = carriedConditionals.find(([, real]) => real === key.toLowerCase());
    out[carried ? carried[0] : key] = value;
  }
  return out;
}

export function proxyResponseHeaders(upstream: Pick<Headers, 'get'>): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const key of forwardedResponseHeaders) {
    const value = upstream.get(key);
    if (value) headers[key] = value;
  }
  // Pega's eTag exactly as Pega sent it: hosting edges that compress answers turn ETag into a weak W/"…" one, which
  // Pega then refuses as If-Match. Pages read x-pega-etag first (src/pega.ts, the runner's config-override.ts).
  if (headers.etag) headers['x-pega-etag'] = headers.etag;
  return headers;
}
/**
 * Headers of answers relayed by the online functions (studio /pega, runner /pega): the allow-list above, a Location
 * only when it stays on the relay (a path, never another site), and a sandbox CSP, so an HTML answer opened from the
 * studio's or runner's own address can run no script and has no origin (it is data from Pega, never a page of ours).
 */
export function relayResponseHeaders(upstream: Pick<Headers, 'get'>): Record<string, string> {
  const headers = proxyResponseHeaders(upstream);
  if (headers.location && !/^\/(?![/\\])/.test(headers.location)) delete headers.location;
  headers['content-security-policy'] = 'sandbox';
  headers['x-content-type-options'] = 'nosniff';
  return headers;
}
/** Cache-Control for proxied Pega answers: never stored, never transformed (compressing would weaken the ETag). */
export const PROXY_CACHE_CONTROL = 'no-store, no-transform';

/** Methods that carry a body; the raw bytes are forwarded unchanged (JSON, form-encoded or multipart). */
export const methodHasBody = (method: string | undefined) => !!method && !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase());

/** Hosts the studio dev server answers to (the address bar), see also ai-server.ts STUDIO_HOSTS. */
export const studioHosts = ['127.0.0.1:5173', 'localhost:5173'];
type Incoming = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;

/**
 * Whether a request to a studio endpoint (/pega, /publish-template) comes from the studio page itself. Rejects other
 * Host names (a DNS-rebinding page has its own name in Host), other origins and cross-site fetches, so neither another
 * website nor another local dev server can use the proxy to reach internal hosts or run the bundler.
 */
export function fromStudio(headers: Incoming, hosts: readonly string[] = studioHosts): boolean {
  if (!hosts.includes(String(one(headers.host) ?? ''))) return false;
  const origin = one(headers.origin);
  if (origin !== undefined && !hosts.some(host => origin === `http://${host}`)) return false;
  const site = one(headers['sec-fetch-site']);
  return site === undefined || site === 'same-origin' || site === 'none';
}
