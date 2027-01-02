// Hosted /pega proxy (Vercel Node function, built by scripts/build-hosted.mjs). Same job as the dev-server proxy in
// vite.config.ts, with the hosted rules of src/hosted-proxy.ts. Configuration (Vercel environment variables):
//   SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY  the studio's Supabase project (used to check sessions)
// Each person reaches only the Pega server registered for their account (public.pega_servers, registered when they
// connect from the hosted studio; removed after 30 days without use). There is no shared allow-list.
//   STUDIO_ORIGIN (optional)                the studio's public origin, e.g. https://studio.example.com
// Nothing is logged: requests carry Pega tokens, passwords (token endpoint) and case data.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { allowedPath, allowedTarget, fromHostedStudio, registeredHost, sessionToken, upstreamUrl } from '../src/hosted-proxy.ts';
import { PROXY_CACHE_CONTROL, methodHasBody, proxyRequestHeaders, relayResponseHeaders } from '../src/pega-proxy.ts';
import { UpstreamError, pinnedRequest } from './pinned-request.ts';
import { durableBlocks } from './rate-limit.ts';
import { NOT_PEGA, appRootOf, isPegaServer } from './pega-probe.ts';
import { sessionUser } from './session.ts';
import { withRequestLog } from './log.ts';

const json = (res: ServerResponse, status: number, message: string) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ errorDetails: [{ localizedValue: message }] }));
};

const registered = new Map<string, { origin: string | null; until: number }>();
/** The Pega server registered for this person (asked with their own session; cached for a minute), or null. */
async function registeredServer(user: string, token: string, fresh = false): Promise<string | null> {
  const cached = registered.get(user);
  if (!fresh && cached && cached.until > Date.now()) return cached.origin;
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  const response = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/pega_server_for_proxy`, {
    method: 'POST', headers: { apikey: key, authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: '{}',
  }).catch(() => null);
  if (!response?.ok) return null;
  const origin = await response.json().catch(() => null);
  const value = typeof origin === 'string' ? origin : null;
  if (registered.size > 5000) registered.clear();
  registered.set(user, { origin: value, until: Date.now() + 60_000 });
  return value;
}

// 300 calls a minute per person across every warm instance (the database counts blocks of 25; review F9).
const budget = durableBlocks('pega', 300, 60, 25, 'Too many Pega requests. Wait a minute and try again.');

async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (!fromHostedStudio(req.headers, process.env.STUDIO_ORIGIN)) return json(res, 403, 'Only the studio page can use this proxy.');
  const token = sessionToken(req.headers);
  const user = token ? await sessionUser(token) : null;
  if (!user) return json(res, 401, 'Sign in to the studio to connect to Pega.');
  const allowed = await budget(user, token!);
  if (!allowed.ok) return json(res, allowed.status, allowed.message);

  const server = Array.isArray(req.headers['x-pega-server']) ? req.headers['x-pega-server'][0] : req.headers['x-pega-server'];
  let mine = registeredHost(await registeredServer(user, token!));
  // Just switched servers? The cached answer may be a minute old: ask once more before refusing.
  if (!mine || !allowedTarget(server, [mine])) mine = registeredHost(await registeredServer(user, token!, true));
  if (!mine) return json(res, 403, 'Your account has no Pega server yet. Open Connect to Pega and connect: the studio allows that server for you.');
  const target = allowedTarget(server, [mine]);
  if (!target) return json(res, 403, `Your account allows https://${mine}. To use another Pega server, connect to it in Connect to Pega (it replaces the old one).`);
  const query = new URL(req.url ?? '/', 'http://local').searchParams;
  const path = `/${query.get('__path') ?? ''}`;
  if (!allowedPath(path)) return json(res, 400, 'Only Pega REST paths can be called through the studio.');
  // Review F9: only to a host that answers like Pega (server/pega-probe.ts).
  if (!(await isPegaServer(target.origin, appRootOf(path) ?? ''))) return json(res, 403, NOT_PEGA(target.hostname));
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) { size += (chunk as Buffer).length; if (size > 4_000_000) return json(res, 413, 'The request is too large.'); chunks.push(chunk as Buffer); }
  try {
    // Resolved once, public addresses only, connected to that address; the answer is read up to 6 MB.
    const upstream = await pinnedRequest(upstreamUrl(target, path, query), {
      method: req.method,
      headers: proxyRequestHeaders(req.headers),
      body: methodHasBody(req.method) && chunks.length ? Buffer.concat(chunks) : undefined,
      timeoutMs: 25_000,
    });
    res.statusCode = upstream.status;
    for (const [key, value] of Object.entries(relayResponseHeaders(upstream.headers))) res.setHeader(key, value);
    res.setHeader('Cache-Control', PROXY_CACHE_CONTROL);
    res.end(upstream.body);
  } catch (error) {
    if (error instanceof UpstreamError && error.status !== 502) return json(res, error.status, error.message);
    json(res, 502, error instanceof UpstreamError && /too large/.test(error.message) ? error.message : `Cannot reach ${target.hostname}. Check the server URL.`);
  }
}

export default withRequestLog('pega', handler);
