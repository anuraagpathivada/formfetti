// Dev-server /runner-payload: the latest "Run in Pega" design, kept in memory, so every runner tab can pick it up,
// including one the studio has no window link to (opened by hand, reloaded, or not matched by window name).
// POST: the studio page only (Host, Origin, Sec-Fetch-Site and a custom header). GET: the runner pages only (their
// Origin, answered with CORS for that origin). The payload holds the design, CSS and published templates: no secrets.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { fromStudio } from './pega-proxy.ts';

export const RUN_HEADER = 'x-studio-run';
export const RUNNER_ORIGINS = ['http://localhost:3502', 'http://localhost:3503', 'http://127.0.0.1:3502', 'http://127.0.0.1:3503'];
const STUDIO_ORIGINS = ['http://127.0.0.1:5173', 'http://localhost:5173'];
const BODY_MAX = 16 * 1024 * 1024;

type Next = (error?: unknown) => void;
type Request = Pick<IncomingMessage, 'method' | 'headers'> & AsyncIterable<unknown>;
type Response = Pick<ServerResponse, 'statusCode' | 'setHeader' | 'end'>;

export function runnerPayloadMiddleware(now: () => number = Date.now) {
  let latest: { at: number; payload: unknown } | null = null;
  const send = (res: Response, status: number, body?: unknown, origin?: string) => {
    res.statusCode = status;
    if (origin) { res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin'); }
    res.setHeader('Cache-Control', 'no-store');
    if (body === undefined) { res.end(); return; }
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(body));
  };
  return async (req: Request, res: Response, next?: Next) => {
    const origin = String(req.headers.origin ?? '');
    if (req.method === 'GET') {
      // Studio Host only (no DNS rebinding); the reader must be a runner page.
      const host = String(req.headers.host ?? '');
      if (!['127.0.0.1:5173', 'localhost:5173'].includes(host) || !RUNNER_ORIGINS.includes(origin)) return send(res, 403);
      return latest ? send(res, 200, latest, origin) : send(res, 204, undefined, origin);
    }
    if (req.method === 'POST') {
      if (!fromStudio(req.headers) || !STUDIO_ORIGINS.includes(origin) || req.headers[RUN_HEADER] !== '1') return send(res, 403);
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        size += (chunk as Buffer).length;
        if (size > BODY_MAX) return send(res, 413, { error: 'The design is too large to hand over (16 MB maximum).' });
        chunks.push(chunk as Buffer);
      }
      let payload: unknown;
      try { payload = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return send(res, 400, { error: 'Invalid JSON.' }); }
      if (!payload || typeof payload !== 'object' || (payload as { type?: unknown }).type !== 'studio-design') return send(res, 400, { error: 'Not a studio design.' });
      latest = { at: now(), payload };
      return send(res, 200, { at: latest.at });
    }
    if (next) return next();
    return send(res, 405);
  };
}
