// The online studio's side of the setup helper (server/setup-helper.ts): finds it on this computer, pairs with the
// one-time code it shows, and sends Set up in Pega's tool calls to it. The token stays on this device only.
import type { AuthoringCall } from './pega-setup';
import { loggedAuthoring } from './pega-setup.ts';
import { authoringBody, rememberApplication } from './authoring-app.ts';

export const HELPER_URL = 'http://127.0.0.1:5199';
export const HELPER_FILE = '/setup-helper.mjs';
const TOKEN_KEY = 'constellation-studio.setup-helper';

/** Pega's tool needs the person to sign in first: `signInUrl` is its sign-in page (on the connected Pega server). */
export class SignInNeeded extends Error {
  signInUrl: string;
  constructor(signInUrl: string) { super('Sign in to Pega for its authoring tool first.'); this.signInUrl = signInUrl; }
}

/** The tool's sign-in link from its "auth-required" answer, only when it points at the connected Pega server. */
export function signInUrlOf(text: string, server: string): string {
  const match = /authorize-url:\s*(\S+)/.exec(text);
  if (!match) return '';
  try {
    const url = new URL(match[1]);
    return url.protocol === 'https:' && url.origin === new URL(server).origin ? url.href : '';
  } catch { return ''; }
}

export interface HelperHello { helper: string; version: number; paired: boolean; pairing: boolean }

const savedToken = () => { try { return localStorage.getItem(TOKEN_KEY) ?? ''; } catch { return ''; } };
/** Paired with a helper on this computer (it may still be stopped: calls then fail). */
export const helperPaired = () => !!savedToken();
export const forgetHelper = () => { try { localStorage.removeItem(TOKEN_KEY); } catch { /* storage blocked */ } };

/** Is the helper running here? null when it cannot be reached (not started, blocked by the browser). */
export async function helperHello(base = HELPER_URL): Promise<HelperHello | null> {
  try {
    const response = await fetch(`${base}/hello`, { signal: AbortSignal.timeout(2500) });
    const body = await response.json() as HelperHello;
    return response.ok && body.helper === 'constellation-studio-setup' ? body : null;
  } catch { return null; }
}

/** With a token the running helper still accepts: the Java version it found (Pega's tool needs 17+); else null. */
export async function helperStatus(base = HELPER_URL): Promise<{ java: number } | null> {
  const token = savedToken();
  if (!token) return null;
  try {
    const response = await fetch(`${base}/status`, { headers: { 'x-helper-token': token }, signal: AbortSignal.timeout(2500) });
    if (response.status === 403) forgetHelper();
    return response.ok ? await response.json() as { java: number } : null;
  } catch { return null; }
}

/** Sends the code the helper shows; keeps the token it answers with. */
export async function pairHelper(code: string, base = HELPER_URL): Promise<void> {
  const response = await fetch(`${base}/pair`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
  const body = await response.json().catch(() => ({})) as { token?: string; error?: string };
  if (!response.ok || !body.token) throw new Error(body.error ?? `The helper answered ${response.status}.`);
  try { localStorage.setItem(TOKEN_KEY, body.token); } catch { throw new Error('This browser blocks storage, so the pairing cannot be kept.'); }
}

/** Set up in Pega's tool calls, sent to the helper (same answers as the local studio's /pega-authoring/call). */
// `application`: the connection's application alias; the helper switches Pega's tool to it before every call.
export function helperAuthoring(server: string, application = '', base = HELPER_URL): AuthoringCall {
  return loggedAuthoring(async (name, args) => {
    const response = await fetch(`${base}/call`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-helper-token': savedToken() }, body: authoringBody(server, name, args, application) });
    const body = await response.json().catch(() => ({})) as { text?: string; error?: string | boolean };
    rememberApplication(body);
    if (response.status === 403) { forgetHelper(); throw new Error('The setup helper no longer accepts this studio (it was restarted). Pair again with its new code.'); }
    if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : `The setup helper answered ${response.status}.`);
    if (body.error) {
      const signIn = signInUrlOf(body.text ?? '', server);
      if (signIn) throw new SignInNeeded(signIn);
      throw new Error((body.text ?? '').replace(/^Error[^:]*:\s*/i, '').slice(0, 600) || 'Pega refused the change.');
    }
    return body.text ?? '';
  });
}

/** Online: makes sure Pega's tool is signed in before a run. While it is not, `onSignIn` gets its sign-in page (shown
 *  as a button) and the check repeats every `every` ms, `tries` times (3 minutes by default); '' once signed in. */
export async function waitForSignIn(call: AuthoringCall, onSignIn: (url: string) => void, options: { tries?: number; every?: number } = {}): Promise<boolean> {
  const tries = options.tries ?? 60, every = options.every ?? 3000;
  for (let attempt = 0; attempt < tries; attempt++) {
    try { await call('get-application', {}); onSignIn(''); return true; }
    catch (failure) {
      if (!(failure instanceof SignInNeeded)) throw failure;
      onSignIn(failure.signInUrl);
      await new Promise(resolve => setTimeout(resolve, every));
    }
  }
  return false;
}
