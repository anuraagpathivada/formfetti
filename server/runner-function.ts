// Server of the online Pega runner (Vercel Node function, built by scripts/build-runner-hosted.mjs). Routes:
//   POST /runner-session   {ticket}  checks the runner ticket and keeps it in an HttpOnly cookie
//                          {ticket, files: true, root}  gives the pass for the runner's own files (Pega's components)
//   GET  /runner-payload             the design Run in Pega handed over (for this ticket's person only)
//   POST /pega-token                 the Pega OAuth token exchange (some Pega gateways refuse it from a browser)
//   *    /pega/<path>                the DX API and Constellation's own calls
// Like the studio relay (server/pega-function.ts, rules in src/hosted-proxy.ts) it is never an open proxy: only this
// runner page (same-origin fetch metadata), only with a live ticket, only to the Pega server registered for the
// ticket's person, https, public addresses only, Pega REST paths only, no redirects, a request budget per ticket.
// Configuration (Vercel environment variables): SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, RUNNER_ORIGIN.
// Nothing is logged: requests carry Pega tokens and case data.
import { NOT_PEGA, appRootOf, isPegaServer } from './pega-probe.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  allowedPath, filesCookie, fromHostedStudio, rateLimiter, registeredHost, runnerExtraRequestHeaders, runnerExtraResponseHeaders,
  runnerServerOf, runnerTarget, runnerTicketFrom, ticketCookie, tokenPath, upstreamUrl, validTicket,
} from '../src/hosted-proxy.ts';
import { PROXY_CACHE_CONTROL, methodHasBody, proxyRequestHeaders, relayResponseHeaders } from '../src/pega-proxy.ts';
import { UpstreamError, pinnedRequest } from './pinned-request.ts';
import { withRequestLog } from './log.ts';

/** Written in at build time (scripts/build-runner-hosted.mjs): what the pass for the runner's files says. */
declare const __RUNNER_FILES_SECRET__: string;

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
};
const fail = (res: ServerResponse, status: number, message: string) => send(res, status, { errorDetails: [{ localizedValue: message }], error_description: message });

async function rpc(name: string, args: Record<string, unknown>): Promise<unknown> {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  const response = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/${name}`, {
    method: 'POST', headers: { apikey: key, 'content-type': 'application/json' }, body: JSON.stringify(args),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!response?.ok) return null;
  return response.json().catch(() => null);
}

const servers = new Map<string, { host: string | null; until: number }>();
/** The registered Pega host for a ticket (cached 60 s; asked again when it does not match). */
async function ticketHost(ticket: string, fresh = false): Promise<string | null> {
  const cached = servers.get(ticket);
  if (!fresh && cached && cached.until > Date.now()) return cached.host;
  const origin = await rpc('runner_ticket_server', { ticket });
  const host = registeredHost(typeof origin === 'string' ? origin : null);
  if (servers.size > 5000) servers.clear();
  servers.set(ticket, { host, until: Date.now() + 60_000 });
  return host;
}

async function body(req: IncomingMessage, limit: number): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) { size += (chunk as Buffer).length; if (size > limit) return null; chunks.push(chunk as Buffer); }
  return Buffer.concat(chunks);
}

const budget = rateLimiter(600, 60_000);

async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Cache-Control', 'no-store');
  const query = new URL(req.url ?? '/', 'http://local').searchParams;
  const route = query.get('__route');
  // Uptime monitoring (docs/monitoring.md): public, reads nothing.
  if (route === 'health' && req.method === 'GET') return send(res, 200, { ok: true });
  if (!fromHostedStudio(req.headers, process.env.RUNNER_ORIGIN)) return fail(res, 403, 'Only the runner page can use this.');

  if (route === 'session') {
    if (req.method !== 'POST') return fail(res, 405, 'POST only.');
    const raw = await body(req, 4096);
    let asked: { ticket?: unknown; files?: unknown; root?: unknown } = {};
    try { asked = JSON.parse(String(raw ?? '')) ?? {}; } catch { /* no ticket: refused below */ }
    if (asked.files === true) {
      // The page before the runner (server/runner-gate.ts): its ticket, or the one this browser already keeps.
      const holder = validTicket(asked.ticket) ? asked.ticket : runnerTicketFrom(req.headers);
      const host = holder ? await ticketHost(holder, true) : null;
      if (!holder || !host) return fail(res, 401, 'Connect to your Pega server in Formfetti first, then open this again.');
      if (!budget(holder)) return fail(res, 429, 'Too many requests. Wait a minute and try again.');
      // Any address can be registered: the files are for people whose server answers like Pega.
      const root = typeof asked.root === 'string' && /^\/[A-Za-z0-9_-]{1,60}$/.test(asked.root) ? asked.root : '/prweb';
      if (!(await isPegaServer(`https://${host}`, root))) return fail(res, 403, `${host} does not answer like a Pega server. Wake it up or check the address in Connect to Pega, then try again.`);
      res.setHeader('Set-Cookie', filesCookie(__RUNNER_FILES_SECRET__));
      return send(res, 200, { ok: true });
    }
    const ticket = asked.ticket;
    if (!validTicket(ticket) || !(await ticketHost(ticket, true))) return fail(res, 401, 'This runner link has expired. Press Run in Pega in the studio again.');
    res.setHeader('Set-Cookie', ticketCookie(ticket));
    return send(res, 200, { ok: true });
  }

  const ticket = runnerTicketFrom(req.headers);
  if (!ticket) return fail(res, 401, 'Open the runner from the studio: press Run in Pega there.');
  if (!budget(ticket)) return fail(res, 429, 'Too many Pega requests. Wait a minute and try again.');

  if (route === 'payload') {
    if (req.method !== 'GET') return fail(res, 405, 'GET only.');
    const found = await rpc('runner_payload', { ticket }) as { at?: unknown; payload?: unknown } | null;
    if (!found || typeof found.at !== 'number') { res.statusCode = 204; return res.end(); }
    return send(res, 200, found);
  }

  const server = runnerServerOf(req.headers);
  let mine = await ticketHost(ticket);
  if (!mine || !runnerTarget(server, mine)) mine = await ticketHost(ticket, true);
  if (!mine) return fail(res, 401, 'This runner session has expired, or your account has no Pega server. Press Run in Pega in the studio again.');
  const target = runnerTarget(server, mine);
  if (!target) return fail(res, 403, `Your account allows https://${mine}. Connect to that server in the studio, or connect to the new one first.`);
  const path = route === 'token' ? tokenPath(server!) : `/${query.get('__path') ?? ''}`;
  if (!allowedPath(path)) return fail(res, 400, 'Only Pega REST paths can be called through the runner.');
  // Review F9: only to a host that answers like Pega (server/pega-probe.ts).
  if (!(await isPegaServer(target.origin, appRootOf(path) ?? ''))) return fail(res, 403, NOT_PEGA(target.hostname));
  if (route === 'token' && req.method !== 'POST') return fail(res, 405, 'POST only.');
  const payload = await body(req, 4_000_000);
  if (!payload) return fail(res, 413, 'The request is too large.');
  const headers = proxyRequestHeaders(req.headers);
  for (const name of runnerExtraRequestHeaders) { const value = req.headers[name]; if (typeof value === 'string' && value) headers[name] = value; }
  if (route === 'token') { delete headers.authorization; headers.accept = 'application/json'; }
  const rest = new URLSearchParams(query);
  rest.delete('__route');
  try {
    // Resolved once, public addresses only, connected to that address; the answer is read up to 6 MB.
    const upstream = await pinnedRequest(upstreamUrl(target, path, rest), {
      method: req.method,
      headers,
      body: methodHasBody(req.method) && payload.length ? payload : undefined,
      timeoutMs: 25_000,
    });
    res.statusCode = upstream.status;
    for (const [key, value] of Object.entries(relayResponseHeaders(upstream.headers))) res.setHeader(key, value);
    for (const name of runnerExtraResponseHeaders) { const value = upstream.headers.get(name); if (value) res.setHeader(name, value); }
    res.setHeader('Cache-Control', PROXY_CACHE_CONTROL);
    res.end(upstream.body);
  } catch (error) {
    if (error instanceof UpstreamError && error.status !== 502) return fail(res, error.status, error.message);
    fail(res, 502, error instanceof UpstreamError && /too large/.test(error.message) ? error.message : `Cannot reach ${target.hostname}. Check the server URL.`);
  }
}

export default withRequestLog('runner', handler);
