// Review F9: the hosted relays (Pega proxy, runner, publisher) forward only to a server that answers like Pega. Any
// signed-in person can register any public https host for their account; before this check the relay would carry its
// Pega-shaped paths to any such host. Now the relay first asks the host the one question every Pega server answers the
// same way without credentials: GET <app path>/api/application/v2/casetypes → 401 (or 403) JSON with an `errors` list
// (seen live on 26.1.1: {"errors":[{"ID":"invalid_authorization_header","message":"Invalid Authentication Data."}]}).
// A pass is kept for an hour, a fail for a minute (per instance). A host that mimics the answer on purpose still passes:
// this stops the relay being used as a general proxy to ordinary sites, it does not prove who runs the server.
import { pinnedRequest } from './pinned-request.ts';
import type { PinnedAnswer, PinnedOptions } from './pinned-request.ts';

/** The app path a relayed Pega path starts with ("/prweb" of "/prweb/app/x/api/application/v2/…"), or null. */
export function appRootOf(path: string): string | null {
  const match = /^(\/[A-Za-z0-9_-]+)(?:\/app\/[A-Za-z0-9_-]+)?\/(?:api\/application\/v2|api\/v1|PRRestService)\//.exec(path);
  return match ? match[1] : null;
}

/** Whether an answer to the unauthenticated case types request is Pega's: 401/403, JSON, an `errors` list of IDs or messages. */
export function pegaShaped(status: number, contentType: string | null, body: string): boolean {
  if (status !== 401 && status !== 403) return false;
  if (!/\bjson\b/i.test(contentType ?? '')) return false;
  let parsed: unknown;
  try { parsed = JSON.parse(body); } catch { return false; }
  const errors = (parsed as { errors?: unknown } | null)?.errors;
  return Array.isArray(errors) && errors.length > 0 && errors.every(item => !!item && typeof item === 'object' && (typeof (item as { ID?: unknown }).ID === 'string' || typeof (item as { message?: unknown }).message === 'string'));
}

type Request = (url: string, options: PinnedOptions) => Promise<PinnedAnswer>;
const answers = new Map<string, { ok: boolean; until: number }>();
export const PROBE_PASS_MS = 60 * 60_000;
export const PROBE_FAIL_MS = 60_000;

/** Hosts the local test copy treats as Pega without asking (PEGA_PROBE_TRUSTED, comma-separated; never set online). */
const trusted = () => (process.env.PEGA_PROBE_TRUSTED ?? '').split(',').map(host => host.trim().toLowerCase()).filter(Boolean);

/** Whether `origin` (https://host) answers like a Pega server under `root` (the app path, e.g. /prweb). */
export async function isPegaServer(origin: string, root: string, request: Request = pinnedRequest, now: () => number = Date.now): Promise<boolean> {
  let host: string;
  try { host = new URL(origin).hostname.toLowerCase(); } catch { return false; }
  if (trusted().includes(host)) return true;
  if (!/^\/[A-Za-z0-9_-]+$/.test(root)) return false;
  const key = `${origin}${root}`;
  const known = answers.get(key);
  if (known && known.until > now()) return known.ok;
  let ok = false;
  try {
    const answer = await request(`${origin}${root}/api/application/v2/casetypes`, { method: 'GET', headers: { accept: 'application/json' }, timeoutMs: 8_000, maxBytes: 65_536 });
    ok = pegaShaped(answer.status, answer.headers.get('content-type'), answer.body.toString('utf8'));
  } catch { ok = false; }
  if (answers.size > 2000) answers.clear();
  answers.set(key, { ok, until: now() + (ok ? PROBE_PASS_MS : PROBE_FAIL_MS) });
  return ok;
}

/** The words a relay answers with when the registered host is not a Pega server. */
export const NOT_PEGA = (host: string) => `${host} does not answer like a Pega server, so the studio does not relay to it. Check the server URL in Connect to Pega.`;
