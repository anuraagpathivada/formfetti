/**
 * Structured logs for the hosted server functions (studio, publishers, runners).
 *
 * One JSON line per event on stdout/stderr, which Vercel keeps as runtime logs and a log drain forwards to a log
 * service. Every request gets an ID (Vercel's own `x-vercel-id` when present), returned as `x-request-id` so a person
 * can quote it and we can find the request.
 *
 * Never logged: request or response bodies, query strings, headers, tokens, keys, passwords, Pega data. Fields are
 * filtered by name and by value (`redact`), so a careless caller cannot leak a secret through a log line.
 */
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export type LogLevel = 'info' | 'warn' | 'error';
type Fields = Record<string, unknown>;

const SECRET_NAME = /token|secret|password|passwd|authorization|cookie|api.?key|private|ticket|credential|session/i;
const SECRET_VALUE = /(bearer\s+\S+|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}|sk-ant-[A-Za-z0-9_-]+|[A-Za-z0-9+/_-]{40,})/gi;

/** Copy of `fields` safe to log: secret-looking names dropped, secret-looking values masked, strings shortened. */
export function redact(fields: Fields, depth = 0): Fields {
  const out: Fields = {};
  for (const [key, value] of Object.entries(fields)) {
    if (SECRET_NAME.test(key)) continue;
    if (typeof value === 'string') out[key] = value.replace(SECRET_VALUE, '<hidden>').slice(0, 500);
    else if (typeof value === 'number' || typeof value === 'boolean' || value === null) out[key] = value;
    else if (value instanceof Error) out[key] = value.message.replace(SECRET_VALUE, '<hidden>').slice(0, 500);
    else if (value && typeof value === 'object' && !Array.isArray(value) && depth < 2) out[key] = redact(value as Fields, depth + 1);
  }
  return out;
}

let service = process.env.STUDIO_SERVICE || 'studio';
/** Names the function in every line (e.g. "publish-26"). */
export const setService = (name: string) => { service = name; };

/** One log line. `write` is replaceable for tests. */
export function logEvent(level: LogLevel, event: string, fields: Fields = {}, write: (line: string) => void = line => (level === 'info' ? process.stdout : process.stderr).write(`${line}\n`)) {
  write(JSON.stringify({ ts: new Date().toISOString(), level, service, event, ...redact(fields) }));
}

/** The request's ID: Vercel's own when present (it also shows in the Vercel dashboard), else a new one. */
export function requestIdOf(req: IncomingMessage): string {
  const vercel = req.headers['x-vercel-id'];
  const id = Array.isArray(vercel) ? vercel[0] : vercel;
  return id && /^[A-Za-z0-9:_-]{1,120}$/.test(id) ? id : randomUUID();
}

/** The path without its query string (queries can carry case IDs or data page parameters). */
export const pathOf = (url: string | undefined) => (url ?? '').split('?')[0].slice(0, 200);

type Handler = (req: IncomingMessage, res: ServerResponse) => unknown;

/** Wraps a function handler: request ID header, one "request" line with status and duration, errors logged. */
export function withRequestLog(name: string, handler: Handler): Handler {
  setService(name);
  return async (req, res) => {
    const started = Date.now();
    const requestId = requestIdOf(req);
    try { res.setHeader('x-request-id', requestId); } catch { /* headers already sent */ }
    (req as IncomingMessage & { requestId?: string }).requestId = requestId;
    try {
      await handler(req, res);
    } catch (error) {
      logEvent('error', 'unhandled', { requestId, path: pathOf(req.url), error: error instanceof Error ? error : String(error) });
      if (!res.headersSent) { res.statusCode = 500; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ error: 'Something went wrong on our side.', requestId })); }
    } finally {
      const status = res.statusCode;
      logEvent(status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info', 'request', { requestId, method: req.method ?? '', path: pathOf(req.url), status, ms: Date.now() - started });
    }
  };
}
