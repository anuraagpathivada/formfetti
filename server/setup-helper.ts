// Setup helper: lets the ONLINE studio's "Set up in Pega" step use Pega's Infinity Authoring tool on this computer.
// The online studio cannot run Pega's tool (Java), so the person runs this helper next to their browser:
//   node setup-helper.mjs   (needs Node 22+ only; Java 17+ and Pega's tool are fetched and checked on first use when missing)
// It is the local studio's authoring server (src/authoring-server.ts: the same tool allow-list and argument checks, and
// the same server-side write guard, writeGuard: an existing unlocked branch, an existing branch ruleset, the
// application's own classes, a write budget, an audit log — checked here, whatever the page sends) behind a stricter door:
//  - listens on 127.0.0.1 only, and only answers requests whose Host is 127.0.0.1/localhost on its port (no DNS rebinding);
//  - only the online studio's address may call it (Origin), and the browser asks the person before a site reaches it;
//  - every call needs a token that the studio gets once, by sending the one-time pairing code shown in this terminal
//    (5 wrong codes and the helper stops pairing until it is restarted); the token lapses after 12 hours without use,
//    and the helper then shows a new pairing code.
// Pega's tool signs in with the person's own Pega account in their browser and keeps its token; nothing here sees it.
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { authoringMiddleware } from '../src/authoring-server.ts';
import type { ToolLaunch } from '../src/authoring-server.ts';
import { PEGA_TOOL, pinnedLaunch } from './pega-tool-runtime.ts';

export const HELPER_PORT = 5199;
export const HELPER_TOKEN_HEADER = 'x-helper-token';
export const DEFAULT_STUDIO = process.env.SETUP_HELPER_STUDIO || 'https://formfetti.vercel.app';
const MAX_ATTEMPTS = 5;
/** A paired token unused this long lapses; the studio then needs a new pairing code. */
export const TOKEN_IDLE_MS = 12 * 60 * 60 * 1000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface HelperState { studio: string; port: number; code: string; token: string; attempts: number; usedAt?: number }

/** A one-time pairing code like "K7QD-9WXM" (no 0/O/1/I). */
export function newCode(): string {
  const pick = () => Array.from({ length: 4 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
  return `${pick()}-${pick()}`;
}

const same = (a: string, b: string) => {
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};
const normal = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Only requests addressed to this helper on the loopback address (guards against DNS rebinding). */
export const hostOk = (host: unknown, port: number) => host === `127.0.0.1:${port}` || host === `localhost:${port}`;

/** Pairs once: the right code gives the token (and is used up); wrong codes count, 5 of them stop pairing. */
export function pair(state: HelperState, code: unknown, now = Date.now()): { token?: string; error?: string } {
  if (!state.code) return { error: state.token ? 'This helper is already paired. Restart it to pair again.' : 'Too many wrong codes. Restart the helper for a new code.' };
  if (typeof code !== 'string' || !same(normal(code), normal(state.code))) {
    state.attempts += 1;
    if (state.attempts >= MAX_ATTEMPTS) state.code = '';
    return { error: state.code ? 'That is not the code the helper shows.' : 'Too many wrong codes. Restart the helper for a new code.' };
  }
  state.code = '';
  state.token = randomBytes(32).toString('hex');
  state.usedAt = now;
  return { token: state.token };
}

/** Forgets a token unused for TOKEN_IDLE_MS and starts pairing again with a new code. True when it lapsed just now. */
export function expireIdle(state: HelperState, now = Date.now()): boolean {
  if (!state.token || now - (state.usedAt ?? 0) <= TOKEN_IDLE_MS) return false;
  state.token = '';
  state.code = newCode();
  state.attempts = 0;
  return true;
}

/** May this request use Pega's tool? Right host, the studio's origin, the paired token. */
export function authorised(state: HelperState, req: Pick<IncomingMessage, 'headers'>, now = Date.now()): boolean {
  expireIdle(state, now);
  const token = req.headers[HELPER_TOKEN_HEADER];
  const ok = hostOk(req.headers.host, state.port) && req.headers.origin === state.studio
    && !!state.token && typeof token === 'string' && same(token, state.token);
  if (ok) state.usedAt = now;
  return ok;
}

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
};

async function readSmallJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let text = '';
  for await (const chunk of req) { text += chunk; if (text.length > 2000) throw new Error('Request too large.'); }
  const value = JSON.parse(text || '{}');
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** Starts Pega's tool without npx: Java and Pega's tool fetched and checked into the helper's folder on first use. */
// cwd = the helper's folder: Pega's tool writes its logs there, not into the folder the person ran the helper from.
// PEGA_OAUTH_OPEN_BROWSER=false: the tool answers "auth-required" with its sign-in link at once (it would otherwise open
// a tab the person may not see and wait 2 minutes); the studio shows the link as a Sign in to Pega button.
export const helperLaunch = (home: string, say: (text: string) => void = text => console.log(`  ${text}`)): ToolLaunch => pinnedLaunch(home, say, { PEGA_OAUTH_OPEN_BROWSER: 'false' });

/** The helper's request handler (exported for tests). `launch` defaults to the helper's own runtime. */
export function helperHandler(state: HelperState, folder: string, launch: ToolLaunch = helperLaunch(folder)) {
  // The helper brings its own Java when the computer has none, so the studio never sees "needs Java 17".
  const authoring = authoringMiddleware(folder, req => authorised(state, req), { launch, java: () => PEGA_TOOL.javaMajor });
  return async (req: IncomingMessage, res: ServerResponse) => {
    if (!hostOk(req.headers.host, state.port)) return send(res, 403, { error: 'Wrong address.' });
    if (req.headers.origin !== state.studio) return send(res, 403, { error: `Only ${state.studio} may use this helper.` });
    if (expireIdle(state)) console.log(`\n  The studio's pairing lapsed after 12 hours without use. New pairing code:  ${state.code}\n`);
    res.setHeader('Access-Control-Allow-Origin', state.studio);
    res.setHeader('Vary', 'Origin');
    const path = (req.url ?? '').split('?')[0];
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
      res.setHeader('Access-Control-Allow-Headers', `content-type, ${HELPER_TOKEN_HEADER}, x-studio-authoring`);
      if (req.headers['access-control-request-private-network'] === 'true') res.setHeader('Access-Control-Allow-Private-Network', 'true');
      res.setHeader('Access-Control-Max-Age', '600');
      res.statusCode = 204; return res.end();
    }
    if (path === '/hello' && req.method === 'GET') return send(res, 200, { helper: 'constellation-studio-setup', version: 1, paired: !!state.token, pairing: !!state.code });
    if (path === '/pair' && req.method === 'POST') {
      try {
        const result = pair(state, (await readSmallJson(req)).code);
        if (result.token) console.log('\n  Paired with the studio. Keep this window open while you use Set up in Pega.\n');
        return send(res, result.token ? 200 : 403, result);
      } catch { return send(res, 400, { error: 'Send {"code": "…"}.' }); }
    }
    if (path === '/status' || path === '/call') return authoring(req, res, () => send(res, 404, { error: 'Not found.' }));
    return send(res, 404, { error: 'Not found.' });
  };
}

export function main() {
  const args = process.argv.slice(2);
  const value = (name: string) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : undefined; };
  const studio = (value('--studio') ?? DEFAULT_STUDIO).replace(/\/+$/, '');
  const port = Number(value('--port') ?? HELPER_PORT);
  if (!/^https:\/\/[^/]+$|^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(studio)) { console.error(`--studio must be the studio's address, e.g. ${DEFAULT_STUDIO}`); process.exit(1); }
  const state: HelperState = { studio, port, code: newCode(), token: '', attempts: 0 };
  const server = createServer(helperHandler(state, join(homedir(), '.constellation-studio-setup')));
  server.on('error', error => { console.error(`Could not start the helper on 127.0.0.1:${port}: ${error.message}`); process.exit(1); });
  server.listen(port, '127.0.0.1', () => {
    console.log(`\n  Formfetti – Set up in Pega helper\n  For: ${studio}\n\n  Pairing code:  ${state.code}\n\n  In the studio: Publish → Set up in Pega → enter this code.\n  Your browser may ask whether the studio may reach apps on this device: allow it.\n  The first time, the helper downloads Pega's authoring tool (and Java if needed), and Pega asks you to sign in in your browser.\n  Stop with Ctrl+C.\n`);
  });
}

