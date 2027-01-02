// The local studio's key for its endpoints (/ai, /figma, /backup, /team-folder, /redesign-folder, /screen-folder, /pega, /pega-authoring, /publish-template, /publish-library and the
// /runner-payload POST), on top of each endpoint's own Host/Origin checks (review F6, 2026-12-04).
//
// The key is never put into a page: an unauthenticated GET / would hand it to any program on this computer. Instead it
// lives in .studio-local/studio-key (folder 0700, file 0600: only this computer account can read it), the dev server
// prints a link with it when it starts (`npm run studio-link` prints it again), and opening that link once gives the
// browser an HttpOnly, SameSite=Strict cookie (page scripts cannot read it, other sites' requests do not carry it).
// The studio page's own fetches carry the cookie by themselves. Delete the file to issue a new key.
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

export const STUDIO_KEY_COOKIE = 'constellation-studio-key';
/** The path of the link that hands the browser its cookie. */
export const STUDIO_LINK_PATH = '/link-browser';
const KEY = /^[0-9a-f]{64}$/;

/** The studio's local endpoints that need the key (the runner's GET of /runner-payload is origin-checked instead). */
export function needsStudioToken(method: string | undefined, path: string): boolean {
  const bare = path.split('?')[0];
  if (/^\/runner-payload(\/|$)/.test(bare)) return (method ?? 'GET').toUpperCase() !== 'GET';
  return /^\/(ai|figma|backup|team-folder|redesign-folder|screen-folder|own-tool|pega|pega-authoring|publish-template|publish-library)(\/|$)/.test(bare);
}

export const newStudioToken = () => randomBytes(32).toString('hex');

/** The key file under the studio's folder (.studio-local is out of git, Docker images and Vite's file serving). */
export const studioKeyFile = (root: string) => path.join(root, '.studio-local', 'studio-key');

/** This install's key: read from its file, or made and written there (0600) on the first start. */
export function loadStudioKey(root: string): string {
  const file = studioKeyFile(root);
  try {
    const existing = readFileSync(file, 'utf8').trim();
    if (KEY.test(existing)) { chmodSync(file, 0o600); return existing; }
  } catch { /* first start */ }
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const key = newStudioToken();
  writeFileSync(file, `${key}\n`, { mode: 0o600 });
  chmodSync(file, 0o600);
  return key;
}

/** The link that gives a browser the key's cookie. */
export const studioLink = (token: string, base = 'http://127.0.0.1:5173') => `${base}${STUDIO_LINK_PATH}?key=${token}`;

/** Is `sent` this server's key? (timing-safe) */
export function tokenMatches(sent: unknown, token: string): boolean {
  if (typeof sent !== 'string' || !token) return false;
  const left = Buffer.from(sent), right = Buffer.from(token);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** One cookie's value from a Cookie header. */
export function cookieValue(header: string | string[] | undefined, name: string): string | undefined {
  for (const part of (Array.isArray(header) ? header.join('; ') : header ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return undefined;
}

/** The cookie the link sets: HttpOnly (no page script reads it), SameSite=Strict (no other site's request carries it). */
export const studioKeyCookie = (token: string) => `${STUDIO_KEY_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=34560000`;

type Req = Pick<IncomingMessage, 'method' | 'url' | 'headers'>;
type Res = Pick<ServerResponse, 'statusCode' | 'setHeader' | 'end'>;

/** Connect middleware: the link (sets the cookie, then goes to the studio) and the gate (guarded paths without the
 * right cookie get 403). Mounted before the endpoints. */
export function studioTokenGate(token: string) {
  return (req: Req, res: Res, next: () => void) => {
    const url = req.url ?? '/';
    if (url.split('?')[0] === STUDIO_LINK_PATH) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Referrer-Policy', 'no-referrer');
      const key = new URLSearchParams(url.split('?')[1] ?? '').get('key');
      if (req.method === 'GET' && tokenMatches(key, token)) {
        res.setHeader('Set-Cookie', studioKeyCookie(token));
        // The key leaves the address bar and the history at once.
        res.statusCode = 303;
        res.setHeader('Location', '/');
        res.end();
        return;
      }
      res.statusCode = 403;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('This link is not (or no longer) the studio\'s. Open the link the studio printed when it started, or run: npm run studio-link');
      return;
    }
    if (!needsStudioToken(req.method, url)) return next();
    if (tokenMatches(cookieValue(req.headers.cookie, STUDIO_KEY_COOKIE), token)) return next();
    res.statusCode = 403;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ error: 'This browser is not linked to the local studio yet: open the link the studio printed when it started (npm start), or run "npm run studio-link" to see it again. Once per browser.' }));
  };
}
