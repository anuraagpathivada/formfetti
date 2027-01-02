// AI assist in the online studio (Vercel Node function, built by scripts/build-hosted.mjs), routed from /ai/<path>.
// The same endpoints as the local studio (src/ai-server.ts), with these differences:
//  - only signed-in studio users, only from the studio page (same-origin fetch metadata + the x-studio-ai header);
//  - each person's own API key comes with each request from their browser (src/ai-key-browser.ts), is used for that
//    request only, and is never stored or logged here;
//  - a request budget per person, a 4.5 MB request limit (Vercel's), and an Anthropic timeout below the function's.
// Configuration: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, STUDIO_ORIGIN. Nothing is logged.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { aiMiddleware } from '../src/ai-server.ts';
import { AI_HEADER } from '../src/ai-server.ts';
import { AI_KEY_HEADER } from '../src/ai-key-browser.ts';
import { fromHostedStudio, rateLimiter, sessionToken } from '../src/hosted-proxy.ts';
import { API_KEY } from '../src/secret-store.ts';
import type { SecretStore } from '../src/secret-store.ts';
import { sessionUser } from './session.ts';
import { durableBudget } from './rate-limit.ts';
import { withRequestLog } from './log.ts';

const json = (res: ServerResponse, status: number, error: string) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ error }));
};

/** The key the browser sent with this request. Saving and removing happen in the browser. */
function browserStore(sent: string | string[] | undefined): SecretStore {
  const key = typeof sent === 'string' && API_KEY.test(sent) ? sent : null;
  return { backend: 'browser', location: 'this browser', async get() { return key; }, async set() {}, async remove() {} };
}

// A cheap guard per instance, then the durable budget in the database (all instances): 60 AI calls an hour. Reading the
// key's status (GET) does not count.
const budget = rateLimiter(40, 10 * 60_000);
const hourly = durableBudget('ai', 60, 3600, 'Too many AI requests this hour. Wait a while and try again.');

async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (!fromHostedStudio(req.headers, process.env.STUDIO_ORIGIN) || req.headers[AI_HEADER] !== '1') return json(res, 403, 'AI requests are only accepted from the studio page.');
  if (req.method !== 'GET' && req.headers.origin === undefined) return json(res, 403, 'AI requests are only accepted from the studio page.');
  const token = sessionToken(req.headers);
  const user = token ? await sessionUser(token) : null;
  if (!user || !token) return json(res, 401, 'Sign in to the studio to use AI assist.');
  if (!budget(user)) return json(res, 429, 'Too many AI requests. Wait a few minutes and try again.');
  if (req.method !== 'GET') {
    const durable = await hourly(user, token);
    if (!durable.ok) return json(res, durable.status, durable.message);
  }
  const path = `/${new URL(req.url ?? '/', 'http://local').searchParams.get('__path') ?? ''}`;
  req.url = path;
  return aiMiddleware({ store: browserStore(req.headers[AI_KEY_HEADER]), trust: () => true, timeoutMs: 280_000, bodyMax: 4_400_000 })(req, res);
}

export default withRequestLog('ai', handler);
