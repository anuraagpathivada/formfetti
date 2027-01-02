// The online studio's activity log endpoint (POST /api/activity): the signed-in person's studio sends its activity
// entries (src/activity-ship.ts); each is written as one JSON line to the function's log, which Vercel keeps as runtime
// logs and a log drain streams to a log service (Splunk, Datadog, Better Stack…). The actor is the
// studio account's ID, taken from the verified session, never from the browser. A collector configured with
// STUDIO_ACTIVITY_HTTP_URL also gets every batch. No files online (functions have no lasting disk).
import type { IncomingMessage, ServerResponse } from 'node:http';
import { fromHostedStudio, rateLimiter, sessionToken } from '../src/hosted-proxy.ts';
import { sessionUser } from './session.ts';
import { withRequestLog } from './log.ts';
import { deliver, readBatch, readJson, sinkSettings } from './activity-sink.ts';

export const ACTIVITY_HEADER = 'x-studio-activity';
const json = (res: ServerResponse, status: number, body: unknown) => { res.statusCode = status; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(body)); };
// Batches come every few seconds at most; 120 per 10 minutes per person is plenty and stops a runaway page.
const budget = rateLimiter(120, 10 * 60_000);

async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
  if (!fromHostedStudio(req.headers, process.env.STUDIO_ORIGIN) || req.headers[ACTIVITY_HEADER] !== '1' || req.headers.origin === undefined) return json(res, 403, { error: 'Only the studio page sends its activity.' });
  const token = sessionToken(req.headers);
  const user = token ? await sessionUser(token) : null;
  if (!user) return json(res, 401, { error: 'Sign in to the studio.' });
  if (!budget(user)) return json(res, 429, { error: 'Too many activity batches.' });
  let records;
  try { records = readBatch(await readJson(req), { actor: user, instance: process.env.STUDIO_INSTANCE || 'online-studio', version: process.env.STUDIO_VERSION }); }
  catch (error) { return json(res, 400, { error: (error as Error).message }); }
  await deliver(records, sinkSettings(process.env, { dir: '', stdout: true }));
  return json(res, 200, { stored: records.length });
}

export default withRequestLog('activity', handler);
