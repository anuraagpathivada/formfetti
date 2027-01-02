// DX bridge: lets Formfetti (the window that opened this runner) call the Pega DX API v2 as the operator
// signed in here, so "Record from Pega" can walk a case as the real user instead of the studio's client-credentials
// operator. Only the studio origins may ask, only relative DX v2 paths are accepted, and the token never leaves the
// runner: the studio sends a request description and gets status, data and eTag back.

import { STUDIO_ORIGINS } from './origins';
import { trace } from './trace';

const allowed = STUDIO_ORIGINS;
const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

export interface BridgeRequest { type: 'studio-dx-request'; id: string; method: string; path: string; body?: unknown; ifMatch?: string }

/** The path part with percent-escapes undone (up to three times, for double encoding); null when malformed. */
function decodedPath(path: string): string | null {
  let value = path.split('?')[0];
  for (let round = 0; round < 3; round++) {
    let next: string;
    try { next = decodeURIComponent(value); } catch { return null; }
    if (next === value) return value;
    value = next;
  }
  return /%[0-9a-f]{2}/i.test(value) ? null : value;
}

/** Decoded, the path still has no `..`, backslash, fragment, empty segment or leading slash. */
const safeDecoded = (decoded: string | null) => decoded !== null && !decoded.includes('..') && !/[\\#]/.test(decoded) && !decoded.includes('//') && !decoded.startsWith('/');

/** A relative DX v2 path (`cases/X?viewType=none`), no scheme, no leading slash, no `..` (also not encoded), no fragment. */
export function validRequest(data: unknown): data is BridgeRequest {
  const request = data as Partial<BridgeRequest> | null;
  return !!request && request.type === 'studio-dx-request'
    && typeof request.id === 'string' && request.id.length > 0 && request.id.length <= 64
    && typeof request.method === 'string' && methods.includes(request.method)
    && typeof request.path === 'string' && request.path.length < 2000 && /^[A-Za-z_][^#\\]*$/.test(request.path)
    && !request.path.includes('..') && !/^[a-z]+:/i.test(request.path)
    && safeDecoded(decodedPath(request.path))
    && (request.ifMatch === undefined || (typeof request.ifMatch === 'string' && request.ifMatch.length < 200))
    && (request.body === undefined || request.body === null || (typeof request.body === 'object' && !Array.isArray(request.body)));
}

/**
 * The only calls the studio may make through this bridge: the ones "Record from Pega" needs (case types, create and read
 * a case, read and submit its assignments, move it to a stage, read case data pages such as D_pyWorkHistory). Anything
 * else is refused, so a fault in the studio could never use this window to change rules, delete data or call Pega's
 * internal data pages (D_px…/D_pz…) as the signed-in person. Add a call here on purpose when a feature needs it.
 */
const segment = '[^/?#]+';
const dataPage = 'D_(?![pP][xXzZ])[A-Za-z0-9_]+';
const ALLOWED_CALLS: [string, RegExp][] = [
  ['GET', new RegExp(`^casetypes(/${segment}(/actions/${segment})?)?(\\?|$)`)],
  ['POST', /^cases(\?|$)/],
  ['GET', new RegExp(`^cases/${segment}(/(views|actions)/${segment})?(\\?|$)`)],
  ['GET', new RegExp(`^assignments/${segment}(/actions/${segment})?(\\?|$)`)],
  ['PATCH', new RegExp(`^assignments/${segment}/actions/${segment}(\\?|$)`)],
  ['PUT', new RegExp(`^cases/${segment}/stages/${segment}(\\?|$)`)],
  ['GET', new RegExp(`^data_views/${dataPage}(/metadata)?(\\?|$)`)],
  ['POST', new RegExp(`^data_views/${dataPage}(/count)?(\\?|$)`)],
];

/** Is this call on the bridge's allow list? */
export function allowedCall(method: string, path: string): boolean {
  return ALLOWED_CALLS.some(([verb, pattern]) => verb === method && pattern.test(path));
}

let ready = false;
const operator = () => {
  try {
    const info: any = PCore.getEnvironmentInfo();
    return String(info?.getOperatorName?.() ?? info?.getOperatorIdentifier?.() ?? '');
  } catch { return ''; }
};
const tell = (target: MessageEventSource | Window | null, origin: string) => {
  (target as Window | null)?.postMessage({ type: 'studio-dx-ready', operator: operator() }, origin);
};

/** Called once PCore is ready (signed in): the bridge answers from now on and tells the studio it can record. */
export function startDxBridge() {
  if (ready) return;
  ready = true;
  if (window.opener) allowed.forEach(origin => tell(window.opener, origin));
}

async function perform(request: BridgeRequest) {
  const path = request.path.split('?')[0];
  const undoSkip = trace.skipNext(request.method, path);
  try {
    const response: any = await PCore.getRestClient().invokeCustomRestApi(`/api/application/v2/${request.path}`, {
      // withoutDefaultHeaders: false = Pega's own headers too (the default); newer typedefs require the field.
      method: request.method, body: request.body ?? undefined, headers: request.ifMatch ? { 'If-Match': request.ifMatch } : {}, withoutDefaultHeaders: false,
    }, '');
    return { status: Number(response?.status ?? 200), data: response?.data ?? null, eTag: String(response?.headers?.etag ?? '') };
  } catch (error: any) {
    const status = Number(error?.response?.status ?? 0);
    return { status, data: error?.response?.data ?? null, eTag: '', error: status ? '' : String(error?.message ?? error) };
  } finally { undoSkip(); }
}

window.addEventListener('message', async event => {
  if (!allowed.includes(event.origin)) return;
  if (event.data?.type === 'studio-dx-ping') { if (ready) tell(event.source, event.origin); return; }
  if (!ready || !validRequest(event.data)) return;
  const result = allowedCall(event.data.method, event.data.path)
    ? await perform(event.data)
    : { status: 403, data: { errorDetails: [{ localizedValue: `The runner does not make this call for the studio: ${event.data.method} ${event.data.path.split('?')[0]}` }] }, eTag: '', error: '' };
  (event.source as Window | null)?.postMessage({ type: 'studio-dx-response', id: event.data.id, ...result }, event.origin);
});
