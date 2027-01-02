// Daily keep-alive (Vercel cron, scripts/build-hosted.mjs): Supabase pauses free projects after about a week without
// requests, which would take the online studio offline for everyone. This makes one small read-only request as a
// signed-out visitor (it reads nothing private: row-level security returns nothing). No input, no output, nothing logged.
// Only Vercel's cron may call it: CRON_SECRET must be set (else every call is refused) and match in constant time.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { withRequestLog } from './log.ts';

/** Whether the Authorization header carries the cron secret; false when no secret is configured. */
export function cronAllowed(authorization: string | string[] | undefined, secret: string | undefined): boolean {
  if (!secret || typeof authorization !== 'string') return false;
  // Equal-length digests: the comparison takes the same time whatever the input's length or content.
  const digest = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`));
}

async function handler(req: IncomingMessage, res: ServerResponse) {
  if (!cronAllowed(req.headers.authorization, process.env.CRON_SECRET)) { res.statusCode = 401; res.setHeader('Cache-Control', 'no-store'); return res.end(); }
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_PUBLISHABLE_KEY;
  let ok = false;
  if (url && key) {
    const answer = await fetch(`${url.replace(/\/$/, '')}/rest/v1/teams?select=id&limit=1`, { headers: { apikey: key }, signal: AbortSignal.timeout(10_000) }).catch(() => null);
    ok = !!answer && answer.status < 500;
  }
  res.statusCode = ok ? 204 : 502;
  res.setHeader('Cache-Control', 'no-store');
  res.end();
}

export default withRequestLog('keepalive', handler);
