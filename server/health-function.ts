// Health check for uptime monitoring (docs/monitoring.md): GET /api/health answers 200 when the studio's functions run
// and the database answers, 503 otherwise. Public on purpose: it reads nothing private (a signed-out read that row-level
// security answers with nothing) and returns no addresses, versions of dependencies or secrets.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { logEvent, withRequestLog } from './log.ts';

export async function databaseAnswers(url = process.env.SUPABASE_URL, key = process.env.SUPABASE_PUBLISHABLE_KEY, fetcher: typeof fetch = fetch): Promise<boolean> {
  if (!url || !key) return false;
  const answer = await fetcher(`${url.replace(/\/$/, '')}/rest/v1/teams?select=id&limit=1`, { headers: { apikey: key }, signal: AbortSignal.timeout(8_000) }).catch(() => null);
  return !!answer && answer.status < 500;
}

async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('content-type', 'application/json');
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.statusCode = 405; return res.end(JSON.stringify({ error: 'GET only' })); }
  const database = await databaseAnswers();
  if (!database) logEvent('error', 'health_database_down');
  res.statusCode = database ? 200 : 503;
  res.end(JSON.stringify({ ok: database, checks: { functions: 'ok', database: database ? 'ok' : 'down' }, version: process.env.STUDIO_VERSION ?? '' }));
}

export default withRequestLog('health', handler);
