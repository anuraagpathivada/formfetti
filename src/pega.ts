/**
 * Pega DX API v2 transport for the studio: OAuth sign-in, authenticated requests (`request` / `requestRaw`)
 * and the original case-type/case helpers. The typed endpoint surface lives in `dx-api.ts` (`DxApi`).
 * Tokens are kept in memory only; secrets are never persisted or logged.
 */
import { presentationOn } from './presentation.ts';
import { withLocalizations } from './pega-localizations.ts';
import type { PublishRecipe } from './publish-recipe.ts';
import { fromPegaExpression, isGroup, parseRules } from './rules.ts';
import type { FieldRules } from './rules.ts';
import { activeSpace } from './scope.ts';
import { carryConditionals } from './pega-proxy.ts';
import { logActivity, pathOnly } from './activity-log.ts';
import { createNode } from './studio.ts';
import type { Kind, StudioNode } from './studio.ts';

export type GrantType = 'password' | 'client_credentials' | 'token';
/** Pega Infinity versions the runner and publishing support; each has its own runner (React SDK, Cosmos, DXCB). */
export const pegaVersions = ['25.1', '26.1'] as const;
export type PegaVersion = typeof pegaVersions[number];
export const isPegaVersion = (value: unknown): value is PegaVersion => pegaVersions.includes(value as PegaVersion);
/**
 * Every Infinity patch the studio publishes for, oldest first, per release line. Components published into Pega are
 * built with the Cosmos Pega tagged for the exact patch (scripts/publish-packages.mjs `pegaPatches`; a test keeps
 * both lists equal). The release line picks the runner and preview; the patch only the component builder's Cosmos.
 */
export const pegaPatches: Record<PegaVersion, readonly string[]> = {
  '25.1': ['25.1.0', '25.1.1', '25.1.2', '25.1.3', '25.1.4', '25.1.5'],
  '26.1': ['26.1.0', '26.1.1', '26.1.2', '26.1.3'],
};
/** The patch used when none is chosen: the one each line was first verified live with (and older settings used). */
export const defaultPatch: Record<PegaVersion, string> = { '25.1': '25.1.3', '26.1': '26.1.1' };
/** The release line of a patch like '26.1.0', or null for an unknown patch. */
export const lineOfPatch = (patch: unknown): PegaVersion | null => pegaVersions.find(line => pegaPatches[line].includes(patch as string)) ?? null;
/** The exact patch of a connection: its own choice when it belongs to its release line, else that line's default. */
export const patchOf = (config: Pick<PegaConfig, 'pegaVersion' | 'pegaPatch'>): string =>
  config.pegaPatch && lineOfPatch(config.pegaPatch) === config.pegaVersion ? config.pegaPatch : defaultPatch[config.pegaVersion] ?? defaultPatch['25.1'];
const runnerEnv = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};
/**
 * The runner for a Pega version. Local studio: 25.1 on localhost:3502, 26.1 on localhost:3503 (both started by npm
 * start). Online studio: the online runners set at build time (VITE_RUNNER_25_ORIGIN / VITE_RUNNER_26_ORIGIN).
 */
export const runnerOrigin = (version: PegaVersion | undefined) => version === '26.1'
  ? runnerEnv.VITE_RUNNER_26_ORIGIN || 'http://localhost:3503'
  : runnerEnv.VITE_RUNNER_25_ORIGIN || 'http://localhost:3502';
/**
 * The runner page for Run in Pega / recording as the signed-in user, with the connection settings in `?cfg=`
 * (server, app alias, public SDK client ID; never a secret), and the window name both features share. Returns an
 * error text instead when the settings cannot open a runner.
 */
export function runnerLaunch(config: Pick<PegaConfig, 'server' | 'appPath' | 'appAlias' | 'sdkClientId' | 'caseType' | 'pegaVersion'>): { url: string; origin: string; name: string } | { error: string } {
  if (!config.server.trim() || !config.sdkClientId.trim()) return { error: 'Add the Pega server URL and SDK client ID first.' };
  if (!/^https:\/\//i.test(config.server.trim())) return { error: 'Run in Pega needs an https:// Pega server URL (the sign-in would otherwise travel unencrypted).' };
  const json = JSON.stringify({ server: `${config.server.trim().replace(/\/+$/, '')}${config.appPath.replace(/\/+$/, '')}`, appAlias: config.appAlias, clientId: config.sdkClientId, caseType: config.caseType, ...(presentationOn() ? { presentation: true } : {}) });
  const cfg = btoa(unescape(encodeURIComponent(json)));
  const origin = runnerOrigin(config.pegaVersion);
  return { url: `${origin}/studio?cfg=${encodeURIComponent(cfg)}`, origin, name: `constellation-studio-runner-${config.pegaVersion}` };
}
export interface PegaConfig {
  /** Pega Infinity release line of this server: picks the runner, preview and component builder. */
  pegaVersion: PegaVersion;
  /** The server's exact patch (e.g. '26.1.0', one of `pegaPatches`): published components use its Cosmos. Missing =
   * the line's `defaultPatch` (settings saved before patches were offered). */
  pegaPatch?: string;
  /** Pega server origin, e.g. https://pega.example.com. */
  server: string;
  /** Route calls through the studio dev server's /pega proxy (avoids CORS). Off = call the server directly. */
  useProxy: boolean;
  /** Path to prweb, normally '/prweb'. */
  appPath: string;
  rememberSecret?: boolean;
  grant: GrantType;
  clientId: string;
  clientSecret: string;
  username: string;
  password: string;
  /** Used directly when grant is 'token'. */
  accessToken: string;
  /** React SDK runner settings (sent to the runner by "Run in Pega"). */
  appAlias: string;
  /** Public OAuth client (authorization code + PKCE) for the runner; redirect http://localhost:3502/studio (25.1) or :3503/studio (26.1). */
  sdkClientId: string;
  caseType: string;
}
export const defaultPegaConfig = (): PegaConfig => ({ pegaVersion: '25.1', server: '', useProxy: true, appPath: '/prweb', grant: 'password', clientId: '', clientSecret: '', username: '', password: '', accessToken: '', appAlias: '', sdkClientId: '', caseType: '' });
export interface CaseType { id: string; name: string }
export interface PegaField { property: string; label: string; kind: Kind; required: boolean; options: string[]; /** Pega property type (Text, Integer, Decimal, True-False, Date…) when known. */ type?: string; /** Shown read-only in the view: never sent back (Pega ignores or rejects it). */ readOnly?: boolean; /** Calculated by Pega (a declare expression target): read-only, a typed value would be lost. */ calculated?: boolean; /** Component options read from the view (a reference's data page, display, label and key). */ nodeOptions?: Record<string, string>; /** Pega's own visibility / required / read-only conditions, when simple enough to read (src/rules.ts). */ rules?: FieldRules; /** The field's helper text in the view (config.helperText, the prop Pega's field components draw under the field), when plain text. */ helper?: string }

/** One entry of a DX error response's `errorDetails`, normalised. */
export interface DxErrorDetail {
  /** Localized, human-readable text (falls back to the message key). */
  message: string;
  /** Message key, e.g. `Error_Validation_Fail`. */
  key: string;
  /** Property the error is about (`erroneousInputOutputIdentifier`), without the leading dot. */
  field: string;
  /** Page context of the property (`erroneousInputOutputFieldInPage`), without the leading dot. */
  fieldInPage: string;
  parameters: string[];
}

/** DX API v2 on Infinity 24/25 has no `GET casetypes/{ID}` create view (a v1 endpoint): the create form is the first assignment. */
export const NO_CREATE_VIEW = 'This Pega version does not serve a case type\'s create screen on its own (GET casetypes/{ID} is a DX API v1 endpoint). In Constellation the create form is the first assignment after the case is created: use Case flows → Record from Pega, or create a case in the DX API workbench and open its first assignment.';
export const isNotFound = (error: unknown) => error instanceof PegaError && error.status === 404;
/** fetch with a time limit (codebase review 2026-12-23: a sleeping trial server accepts the connection and never
 *  answers, so Connect, Record or Publish stayed busy for minutes). Sign-in and API calls get 60 s, a publish 10 min
 *  (Pega's builder runs that long); a call with its own signal keeps it. The timeout reads as a plain sentence. */
export const timedFetch: typeof fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  // Publishing and file uploads (a form body, e.g. attachments/upload, up to the proxy's 100 MB) may take minutes.
  const limit = /\/publish-(template|library)/.test(url) || init?.body instanceof FormData || /\/attachments\/upload/.test(url) ? 10 * 60_000 : 60_000;
  try {
    const response = await fetch(input, init?.signal ? init : { ...init, signal: AbortSignal.timeout(limit) });
    if (init?.signal) return response;
    // The body is read here, inside the limit, so a server that stops half-way reads as the same sentence.
    const empty = [101, 204, 205, 304].includes(response.status) || init?.method === 'HEAD';
    const body = empty ? null : await response.arrayBuffer();
    return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
  }
  catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError') throw new PegaError(`Pega did not answer within ${limit > 60_000 ? `${limit / 60_000} minutes` : `${limit / 1000} seconds`}. Check that the server is awake (a trial goes to sleep) and try again.`);
    throw error;
  }
};

export class PegaError extends Error {
  status: number;
  /** Normalised DX `errorDetails` (validation errors etc.); empty for transport/auth errors. */
  details: DxErrorDetail[];
  /** Parsed response body, when there was one. */
  data: unknown;
  constructor(message: string, status = 0, details: DxErrorDetail[] = [], data: unknown = undefined) {
    super(message); this.status = status; this.details = details; this.data = data;
  }
}

/** Raw result of an authenticated DX call; never thrown for HTTP errors (see `PegaClient.requestRaw`). */
export interface DxResponse<T = any> {
  status: number;
  ok: boolean;
  /** Parsed JSON, the raw text for non-JSON bodies, or null for an empty body. */
  data: T;
  /** `etag` response header ('' when absent). Send it back as If-Match on PATCH/stage/delete calls. */
  eTag: string;
  /** Response headers, lower-cased names. */
  headers: Record<string, string>;
  durationMs: number;
}
export type QueryValue = string | number | boolean | null | undefined;
export type Query = Record<string, QueryValue | QueryValue[]>;
/** `RequestInit` plus a query object; a non-string `json` value is JSON-encoded as the body. */
export interface DxRequestInit extends RequestInit {
  query?: Query;
  json?: unknown;
}

/** Appends query parameters (skipping null/undefined/''; arrays repeat the key). */
export function withQuery(path: string, query?: Query): string {
  if (!query) return path;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    for (const item of Array.isArray(value) ? value : [value]) if (item !== undefined && item !== null && item !== '') search.append(key, String(item));
  }
  const text = search.toString().replace(/\+/g, '%20');
  return text ? `${path}${path.includes('?') ? '&' : '?'}${text}` : path;
}

const isRawBody = (body: unknown) => (typeof FormData !== 'undefined' && body instanceof FormData) || (typeof Blob !== 'undefined' && body instanceof Blob)
  || body instanceof URLSearchParams || body instanceof ArrayBuffer || ArrayBuffer.isView(body) || (typeof ReadableStream !== 'undefined' && body instanceof ReadableStream);
const plainHeaders = (headers: HeadersInit | undefined): Record<string, string> => {
  if (!headers) return {};
  if (headers instanceof Headers) return Object.fromEntries(headers.entries());
  if (Array.isArray(headers)) return Object.fromEntries(headers);
  return { ...headers };
};
const now = () => globalThis.performance?.now?.() ?? Date.now();

const root = (config: PegaConfig) => `${config.useProxy ? '/pega' : config.server.trim().replace(/\/+$/, '')}${config.appPath.replace(/\/+$/, '')}`;
let proxyAuth: () => string | null | undefined = () => null;
/** The hosted studio's /pega proxy only serves signed-in people: the studio passes its session token (src/hosted-proxy.ts). */
export function setProxyAuth(read: () => string | null | undefined) { proxyAuth = read; }
const proxyHeaders = (config: PegaConfig): Record<string, string> => {
  if (!config.useProxy || !config.server.trim()) return {};
  const session = proxyAuth();
  return { 'x-pega-server': config.server.trim(), ...(session ? { 'x-studio-session': session } : {}) };
};
export const tokenUrl = (config: PegaConfig) => `${root(config)}/PRRestService/oauth2/v1/token`;
/** DX calls go to the connection's application: `<prweb>/app/<alias>/api/…`, as Pega's own SDK addresses them
 *  (@pega/auth sdk-auth-manager/authManager.js: appAliasSeg = `app/${appAlias}/`). Without the alias Pega answers for the
 *  operator's default application (pilot P-3, 2026-12-11: the DIY connection read Motor Claims). The token stays on
 *  PRRestService, as the SDK's. */
/** '' or why an application alias cannot go into the DX address: the online relay passes `/app/<alias>/` with letters,
 *  digits, '-' and '_' only (server/pega-function.ts allowedPath), so anything else would fail every call (review). */
export function appAliasProblem(alias: string): string {
  const value = alias.trim();
  return !value || /^[A-Za-z0-9_-]{1,64}$/.test(value) ? '' : `The application alias "${value}" is not a URL alias: use the alias from the application's URL (…/prweb/app/<alias>/), letters, digits, - and _ only, for example diy-recipe-tracker.`;
}
const appSegment = (config: Pick<PegaConfig, 'appAlias'>) => config.appAlias?.trim() ? `/app/${encodeURIComponent(config.appAlias.trim())}` : '';
export const apiUrl = (config: PegaConfig, path: string) => `${root(config)}${appSegment(config)}/api/application/v2/${path.replace(/^\/+/, '')}`;

export class PegaClient {
  #token = '';
  private config: PegaConfig;
  private fetcher: typeof fetch;
  /** Reads the current settings again (secret included) to get a new client-credentials token when Pega answers 401. */
  #renew?: () => PegaConfig;
  #renewing?: Promise<void>;
  constructor(config: PegaConfig, fetcher: typeof fetch = timedFetch, renew?: () => PegaConfig) { this.config = config; this.fetcher = fetcher; this.#renew = renew; }
  get connected() { return !!this.#token; }
  /** The Pega server this client talks to (not the saved setting, which the Connect dialog changes as it is typed). */
  get server() { return this.config.server; }
  /** The application alias this client talks to (same reason as `server`). */
  get appAlias() { return this.config.appAlias; }
  /** The prweb path this client talks to (two instances can share a host). */
  get appPath() { return this.config.appPath; }

  async authenticate(): Promise<void> {
    const { grant, clientId, clientSecret, username, password, accessToken } = this.config;
    if (grant === 'token') {
      if (!accessToken.trim()) throw new PegaError('Paste an access token.');
      this.#token = accessToken.trim();
      this.forgetSecrets();
      return;
    }
    if (!clientId) throw new PegaError('Enter the OAuth client ID from your Pega OAuth 2.0 client registration.');
    const body = new URLSearchParams({ grant_type: grant, client_id: clientId });
    if (clientSecret) body.set('client_secret', clientSecret);
    if (grant === 'password') { body.set('username', username); body.set('password', password); }
    const response = await this.fetcher(tokenUrl(this.config), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...proxyHeaders(this.config) }, body });
    const data = await read(response);
    if (response.status === 404 && this.config.useProxy && !this.config.server.trim()) throw new PegaError('Enter the Pega server URL.', 404);
    if (!response.ok || typeof data?.access_token !== 'string') {
      // Pega names a wrong client ID or secret invalid_client: nothing has expired, so the 401 hint would mislead (live 26.1.2).
      const message = /\binvalid_client\b/.test(JSON.stringify(data ?? '')) ? `Authentication failed (${response.status}): Pega does not accept this client ID and secret. Check both; a new secret made in Pega replaces the old one.` : describe(data, response.status, 'Authentication failed');
      logActivity({ area: 'pega', status: 'error', title: `Sign in to Pega (${grant})`, detail: `${response.status}: ${message}` });
      throw new PegaError(message, response.status);
    }
    logActivity({ area: 'pega', status: 'ok', title: `Signed in to Pega (${grant})` });
    this.#token = data.access_token;
    this.forgetSecrets();
  }

  /** Secrets are only needed to obtain the token; drop them so they don't linger in memory. */
  private forgetSecrets() { this.config = { ...this.config, clientSecret: '', password: '', accessToken: '' }; }

  /**
   * Authenticated call to `<server><appPath>/api/application/v2/<path>`. Resolves for every HTTP status
   * (check `ok`); rejects only when not connected or on network failure. JSON Content-Type is added unless the
   * body is FormData/Blob/binary (the browser then sets the multipart boundary itself).
   */
  async requestRaw<T = any>(path: string, init: DxRequestInit = {}): Promise<DxResponse<T>> {
    const response = await this.send<T>(path, init);
    // Client-credentials tokens expire (often after an hour): sign in again once and repeat the call.
    if (response.status !== 401 || !this.#renew || this.config.grant !== 'client_credentials') return response;
    try {
      this.#renewing ??= (async () => {
        const fresh = this.#renew!();
        if (!fresh.clientSecret || fresh.server !== this.config.server || fresh.clientId !== this.config.clientId) throw new Error('settings changed');
        this.config = { ...this.config, clientSecret: fresh.clientSecret };
        await this.authenticate();
      })().finally(() => { this.#renewing = undefined; });
      await this.#renewing;
    } catch { return response; }
    return this.send<T>(path, init);
  }

  private async send<T = any>(path: string, init: DxRequestInit): Promise<DxResponse<T>> {
    if (!this.#token) throw new PegaError('Not connected to Pega.');
    const { query, json, ...rest } = init;
    const body = json !== undefined ? JSON.stringify(json) : rest.body;
    const contentType: Record<string, string> = body === undefined || body === null || !isRawBody(body) ? { 'Content-Type': 'application/json' } : {};
    const started = now();
    const response = await this.fetcher(apiUrl(this.config, withQuery(path, query)), {
      // Through a proxy, Pega's eTag travels as x-pega-if-match (src/pega-proxy.ts: hosting edges would answer If-Match themselves).
      ...rest, body, headers: { ...proxyHeaders(this.config), Accept: 'application/json', ...contentType, Authorization: `Bearer ${this.#token}`, ...(this.config.useProxy ? carryConditionals(plainHeaders(rest.headers)) : plainHeaders(rest.headers)) },
    });
    const text = await response.text();
    let data: any = null;
    if (text) try { data = JSON.parse(text); } catch { data = text; }
    const headers: Record<string, string> = {};
    response.headers.forEach((value, key) => { headers[key.toLowerCase()] = value; });
    // x-pega-etag: Pega's own eTag from the proxies (a compressing edge may have weakened the ETag header).
    const durationMs = Math.round(now() - started);
    // The activity log: method, path, status and, when Pega refused, its own messages (never the bodies).
    const messages = response.ok ? [] : dxErrorDetails(data).map(item => item.message).filter(Boolean);
    const reason = response.ok ? '' : messages.length ? messages.join('\n') : String((data && typeof data === 'object' ? data.errorMessage ?? data.localizedValue ?? data.message : data) ?? '');
    logActivity({ area: 'pega', status: response.ok ? 'ok' : response.status >= 500 ? 'error' : 'warning', title: `${String(rest.method ?? 'GET').toUpperCase()} ${pathOnly(path)}`, detail: `${response.status}${reason ? `: ${reason}` : ''}`, ms: durationMs });
    return { status: response.status, ok: response.ok, data, eTag: headers['x-pega-etag'] ?? headers.etag ?? '', headers, durationMs };
  }

  /** Like `requestRaw` but returns only the data and throws a `PegaError` (with DX error details) on HTTP errors. */
  async request(path: string, init: DxRequestInit = {}): Promise<any> {
    const response = await this.requestRaw(path, init);
    if (!response.ok) throw toPegaError(response);
    return response.data;
  }

  async listCaseTypes(): Promise<CaseType[]> {
    return parseCaseTypes(await this.request('casetypes'));
  }

  /** Fields of the case type's create view, in view order. */
  async caseTypeFields(caseTypeId: string): Promise<PegaField[]> {
    const id = encodeURIComponent(caseTypeId);
    // Infinity 24+/26.1 answer 404 for GET casetypes/{ID}; the create action returns the same create view (read-only).
    const response = await this.requestRaw(`casetypes/${id}`);
    if (response.ok) return parseFields(response.data);
    if (response.status !== 404) throw toPegaError(response);
    return parseFields(await this.request(`casetypes/${id}/actions/Create`));
  }

  async createCase(caseTypeId: string, content: Record<string, unknown>): Promise<{ id: string; status: string; assignment?: string; raw: any }> {
    const data = await this.request('cases?viewType=none', { method: 'POST', body: JSON.stringify({ caseTypeID: caseTypeId, content }) });
    const info = data?.data?.caseInfo ?? data?.caseInfo ?? {};
    return { id: info.ID ?? info.id ?? data?.ID ?? '', status: info.status ?? '', assignment: info.assignments?.[0]?.ID ?? data?.nextAssignmentInfo?.ID, raw: data };
  }

  /** Submits an assignment action (requires the case's eTag). */
  async submitAssignment(assignmentId: string, actionId: string, content: Record<string, unknown>, eTag: string): Promise<any> {
    return this.request(`assignments/${encodeURIComponent(assignmentId)}/actions/${encodeURIComponent(actionId)}?viewType=none`, { method: 'PATCH', headers: { 'If-Match': eTag }, body: JSON.stringify({ content }) });
  }

  /** Bundles and publishes a generated Constellation component through the studio dev server (/publish-template). */
  async publishComponent(body: { componentKey: string; files: Record<string, string>; rulesetName: string; rulesetVersion: string; devBuild?: boolean; itemId?: string; recipe?: PublishRecipe }): Promise<{ status: number; response: string; log: string }> {
    if (!this.#token) throw new PegaError('Connect to Pega first (Connect to Pega → Sign in).');
    const title = `Publish ${body.componentKey} to ${body.rulesetName}:${body.rulesetVersion}`;
    const started = now();
    try {
      // Pega's localizations.json (src/pega-localizations.ts): the words the component translates, packaged with it.
      const result = await this.#publish({ ...body, files: withLocalizations(body.files) });
      logActivity({ area: 'publish', status: 'ok', title, detail: [`Pega accepted it (${result.status}).`, result.log.trim().split('\n').slice(-20).join('\n')].filter(Boolean).join('\n'), ms: now() - started });
      return result;
    } catch (error) {
      logActivity({ area: 'publish', status: 'error', title, detail: error instanceof Error ? error.message : String(error), ms: now() - started });
      throw error;
    }
  }

  /** The component libraries Pega has for the signed-in application, with the components each holds (read only;
   *  /publish-library list mode, DXCB 26.1.12 list-pub's call). */
  async listLibraries(scope: { rulesetName: string; rulesetVersion: string }): Promise<{ application: string; libraries: Array<{ label: string; ruleset: string; rulesetVersion: string; components: string[]; readable: boolean }> }> {
    if (!this.#token) throw new PegaError('Connect to Pega first (Connect to Pega → Sign in).');
    const response = await this.fetcher('/publish-library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.#token}`, 'x-publish-mode': 'list', 'x-pega-root': `${this.config.server.trim().replace(/\/+$/, '')}${this.config.appPath.replace(/\/+$/, '')}` },
      body: JSON.stringify(scope),
    });
    const data = await read(response);
    if (!response.ok || !data?.ok || !Array.isArray(data.libraries)) throw new PegaError(`Cannot read Pega's component libraries (${response.status}): ${String(data?.error ?? describe(data, response.status, 'no list')).slice(0, 400)}`, response.status);
    return { application: String(data.application ?? ''), libraries: data.libraries };
  }

  /** Library mode: builds every component of a library together and publishes the library version (/publish-library,
   * local studio). Pega replaces the whole version, so `components` is the whole library. */
  async publishLibrary(body: { libraryName: string; version: string; components: Array<{ componentKey: string; files: Record<string, string> }>; rulesetName: string; rulesetVersion: string }): Promise<{ status: number; response: string; log: string; readBack: unknown; gone: string[] }> {
    if (!this.#token) throw new PegaError('Connect to Pega first (Connect to Pega → Sign in).');
    const title = `Publish library ${body.libraryName} ${body.version} (${body.components.length} components) to ${body.rulesetName}:${body.rulesetVersion}`;
    const started = now();
    try {
      const response = await this.fetcher('/publish-library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.#token}`, 'x-pega-root': `${this.config.server.trim().replace(/\/+$/, '')}${this.config.appPath.replace(/\/+$/, '')}` },
        body: JSON.stringify({ ...body, pegaVersion: this.config.pegaVersion ?? '25.1', pegaPatch: patchOf({ pegaVersion: this.config.pegaVersion ?? '25.1', pegaPatch: this.config.pegaPatch }) }),
      });
      const data = await read(response);
      if (!response.ok) {
        const reason = data?.error ?? data?.response ?? describe(data, response.status, 'Publish failed');
        const report = typeof data?.lint === 'string' && data.lint ? `\n\n${data.lint.slice(0, LINT_REPORT_MAX)}` : '';
        throw new PegaError(`Library publish failed (${response.status}): ${String(reason).slice(0, 400)}${report || (data?.log ? `\n${data.log}` : '')}`, response.status);
      }
      const problem = publishProblem(data.response ?? '');
      if (problem) throw new PegaError(`Library publish failed: ${problem}${data?.log ? `\n${data.log}` : ''}`, data.status);
      const result = { status: data.status, response: data.response ?? '', log: data.log ?? '', readBack: data.readBack ?? null, gone: Array.isArray(data.gone) ? data.gone.map(String) : [] };
      logActivity({ area: 'publish', status: 'ok', title, detail: [`Pega accepted it (${result.status}).`, result.response.slice(0, 500), `Read back: ${JSON.stringify(result.readBack).slice(0, 800)}`].filter(Boolean).join('\n'), ms: now() - started });
      return result;
    } catch (error) {
      logActivity({ area: 'publish', status: 'error', title, detail: error instanceof Error ? error.message : String(error), ms: now() - started });
      throw error;
    }
  }

  async #publish(body: { componentKey: string; files: Record<string, string>; rulesetName: string; rulesetVersion: string; devBuild?: boolean; itemId?: string; recipe?: PublishRecipe }): Promise<{ status: number; response: string; log: string }> {
    // The version in the path picks the online studio's publisher for that Pega version (the local server ignores it).
    const response = await this.fetcher(`/publish-template/${this.config.pegaVersion ?? '25.1'}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.#token}`, ...(proxyAuth() ? { 'x-studio-session': proxyAuth()! } : {}), 'x-pega-root': `${this.config.server.trim().replace(/\/+$/, '')}${this.config.appPath.replace(/\/+$/, '')}` },
      // The dev server bundles with the DX Component Builder of this server's Pega version.
      // teamId: the space the design's own components belong to (the online publisher checks their approval there);
      // itemId (designs with their own components): the publisher reads the design's space itself and ignores a different teamId.
      // pegaPatch: the exact patch, so the component is built with the Cosmos Pega ships in it.
      body: JSON.stringify({ ...body, pegaVersion: this.config.pegaVersion ?? '25.1', pegaPatch: patchOf({ pegaVersion: this.config.pegaVersion ?? '25.1', pegaPatch: this.config.pegaPatch }), teamId: activeSpace()?.space }),
    });
    const data = await read(response);
    if (!response.ok) {
      const reason = data?.error ?? data?.response ?? describe(data, response.status, 'Publish failed');
      const hint = response.status === 401 || response.status === 403 ? ' The operator needs DX component publish rights (e.g. a developer/admin access group) and the OAuth client must allow it.' : '';
      // Pega's publish lint stopped it: its report (ESLint's stylish format) follows after a blank line, instead of the log.
      const report = typeof data?.lint === 'string' && data.lint ? `\n\n${data.lint.slice(0, LINT_REPORT_MAX)}` : '';
      throw new PegaError(`Publish failed (${response.status}): ${String(reason).slice(0, 400)}${hint}${report || (data?.log ? `\n${data.log}` : '')}`, response.status);
    }
    // Pega can answer 200 and still not create the rule (locked ruleset, not in the application stack).
    const problem = publishProblem(data.response ?? '');
    if (problem) throw new PegaError(`Publish failed: ${problem}${data?.log ? `\n${data.log}` : ''}`, data.status);
    return { status: data.status, response: data.response ?? '', log: data.log ?? '' };
  }
}

/** The longest lint report a publish failure shows (the full report is ESLint's; this keeps the dialog usable). */
export const LINT_REPORT_MAX = 20000;
/** A publish failure split into its message and the lint report after the first blank line (none: ''). */
export function splitLintReport(message: string): { text: string; report: string } {
  const at = message.indexOf('\n\n');
  return at < 0 ? { text: message, report: '' } : { text: message.slice(0, at), report: message.slice(at + 2) };
}

/** Reads a publish_component answer that came back 2xx: returns the problem text when Pega reports a failure in the body. */
export function publishProblem(text: string): string {
  if (!text) return '';
  let data: any = null;
  try { data = JSON.parse(text); } catch { /* plain text */ }
  const details = dxErrorDetails(data).map(item => item.message).filter(Boolean);
  const flag = String(data?.status ?? data?.Status ?? data?.result ?? '').toLowerCase();
  const message = String(data?.message ?? data?.error ?? data?.errorMessage ?? (data && typeof data === 'object' ? '' : text));
  const locked = /locked/i.test(text) ? ' The ruleset version is locked: unlock it or publish to an unlocked version in the application stack.' : '';
  const stack = /not (in|part of) the application|application stack/i.test(text) ? ' The ruleset must be in the application stack.' : '';
  if (details.length) return details.join('; ') + locked + stack;
  if (/fail|error/.test(flag) || data?.error || /exception|\bfailed\b/i.test(message)) return (message || flag).slice(0, 300) + locked + stack;
  return locked || stack ? (locked + stack).trim() : '';
}

async function read(response: Response): Promise<any> {
  const text = await response.text();
  try { return text ? JSON.parse(text) : null; } catch { return { message: text.slice(0, 300) }; }
}
const dot = (value: unknown) => typeof value === 'string' ? value.replace(/^\./, '') : '';
/** Normalises DX `errorDetails` (validation messages with `erroneousInputOutputIdentifier` / `...FieldInPage`). */
export function dxErrorDetails(data: any): DxErrorDetail[] {
  const list = Array.isArray(data?.errorDetails) ? data.errorDetails : [];
  return list.filter((item: any) => item && typeof item === 'object').map((item: any) => ({
    message: String(item.localizedValue ?? item.message ?? ''),
    key: String(item.message ?? ''),
    field: dot(item.erroneousInputOutputIdentifier),
    fieldInPage: dot(item.erroneousInputOutputFieldInPage),
    parameters: Array.isArray(item.messageParameters) ? item.messageParameters.map(String) : [],
  }));
}
const statusHints: Record<number, string> = {
  401: 'The access token is missing or expired; reconnect to Pega.',
  403: 'The operator or OAuth client is not allowed to do this. For data views: the data page must be enabled for API access and the access group needs the PegaRULES:PegaAPI role.',
  404: 'Not found: check the ID, the server URL and the application path.',
  409: 'The case changed since it was loaded (eTag conflict); reload it and retry with the new eTag.',
  412: 'The If-Match eTag is stale; reload the case or assignment and retry.',
  413: 'Too large to send. The server in between has a limit: about 4 MB per request in the online studio, 50 MB in an exported app\'s own container. Use a smaller file, or attach it in Pega itself.',
  423: 'The case is locked: it is open in another session (or its parent case is). Wait for the lock to time out (often 30 minutes) or work on a new case.',
  428: 'This call needs an If-Match header with the latest eTag.',
  502: 'Pega is not answering: the server may be stopped, asleep or restarting. Start or wake it, wait a few minutes and try again.',
  503: 'Pega is not answering: the server may be stopped, asleep or restarting. Start or wake it, wait a few minutes and try again.',
  504: 'Pega took too long to answer: the server may be starting or busy. Wait a few minutes and try again.',
};
/** An HTML error page (a gateway's 502/503) as text: the page title, or its words without the markup. */
const plainText = (text: string) => (/<title>([^<]*)<\/title>/i.exec(text)?.[1] ?? text).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
/** Pega message IDs that mean "your eTag is missing or stale", even when the status is 403 or 400. */
const eTagMessages = /Pega_API_02[01]|ifMatchHeader|If-Match/i;
function describe(data: any, status: number, fallback: string): string {
  // A gateway's error page says nothing a person can act on: say what it means instead.
  if (status >= 502 && status <= 504) return `${fallback} (${status}): ${statusHints[status]}`;
  if (status === 423 || /Pega_API_031/.test(JSON.stringify(data ?? ''))) return `${fallback} (${status}): ${statusHints[423]}`;
  if ((status === 403 || status === 400) && eTagMessages.test(JSON.stringify(data ?? ''))) return `${fallback} (${status}): ${statusHints[412]}`;
  if (data?.applicationIsConstellationCompatible === false) return `${fallback} (${status}): the operator's application is not a Constellation application. In Pega, give this operator (and the OAuth client) a default access group whose application uses Constellation UI, then reconnect.`;
  const details = dxErrorDetails(data).map(item => {
    const where = item.field || item.fieldInPage;
    return item.message ? (where && !item.message.includes(where) ? `${where}: ${item.message}` : item.message) : '';
  }).filter(Boolean);
  const detail = [...new Set(details)].join('; ')
    || data?.error_description || data?.localizedValue || data?.errorClassification || data?.message || data?.error
    || (typeof data === 'string' ? data : '')
    || statusHints[status];
  return `${fallback} (${status || 'network'})${detail ? `: ${/<\/?[a-z][^>]*>/i.test(detail) ? plainText(detail) : detail}` : ''}`;
}
/** Friendly one-line description of a failed DX response (validation errors are listed per field). */
export const describeDxError = (response: Pick<DxResponse, 'status' | 'data'>, fallback = 'Request failed') => describe(response.data, response.status, fallback);
/** Builds the `PegaError` thrown for a failed DX response. */
export const toPegaError = (response: Pick<DxResponse, 'status' | 'data'>, fallback = 'Request failed') =>
  new PegaError(describeDxError(response, fallback), response.status, dxErrorDetails(response.data), response.data);

/** Accepts the v2 shape ({applicationCaseTypes}) and the older ({caseTypes}) shape. */
export function parseCaseTypes(data: any): CaseType[] {
  const list = [...(data?.applicationCaseTypes ?? []), ...(data?.caseTypes ?? [])];
  const seen = new Set<string>();
  return list.map((item: any) => ({ id: String(item.ID ?? item.id ?? ''), name: String(item.name ?? item.ID ?? '') }))
    .filter(item => item.id && !seen.has(item.id) && seen.add(item.id));
}

const componentKinds: Record<string, Kind> = {
  TextInput: 'input', Email: 'input', Phone: 'input', URL: 'input', Integer: 'input', Decimal: 'input', Currency: 'input', Percentage: 'input',
  TextArea: 'textarea', RichText: 'richtext', Dropdown: 'select', AutoComplete: 'select', RadioButtons: 'radio', UserReference: 'userref', Location: 'location',
  Checkbox: 'checkbox', Date: 'date', DateTime: 'date', Time: 'date',
};
/** The view component says more than the property type (a Decimal shown as Currency, Text as Email): the field keeps it. */
const componentTypes: Record<string, string> = { Currency: 'Currency', Percentage: 'Percentage', Email: 'Email', Phone: 'Phone', URL: 'URL', DateTime: 'Date Time', Time: 'TimeOfDay' };
/** Field metadata's displayAs (px control names), for a view component the studio does not know (a custom Display as). */
const displayAsKinds: Record<string, Kind> = {
  textinput: 'input', integer: 'input', number: 'input', decimal: 'input', currency: 'input', percentage: 'input', email: 'input', phone: 'input', url: 'input',
  textarea: 'textarea', richtexteditor: 'richtext', richtext: 'richtext', dropdown: 'select', autocomplete: 'select', picklist: 'select',
  radiobuttons: 'radio', radiobutton: 'radio', checkbox: 'checkbox', datetime: 'date', date: 'date', dateonly: 'date', timeofday: 'date', userreference: 'userref', location: 'location',
};
const displayAsTypes: Record<string, string> = { currency: 'Currency', percentage: 'Percentage', email: 'Email', phone: 'Phone', url: 'URL', datetime: 'Date Time', timeofday: 'TimeOfDay' };
const displayAsKey = (meta: any) => typeof meta?.displayAs === 'string' ? meta.displayAs.replace(/^p[xyz]/i, '').replace(/[^a-z]/gi, '').toLowerCase() : '';
/** Numbers go to Pega as JSON numbers. */
export const isNumericType = (type: string | undefined) => type === 'Integer' || type === 'Decimal' || type === 'Currency' || type === 'Percentage';
/** List views whose property is a page list: Pega's own list editor, recorded as a region the layout keeps for it. */
const listComponents = new Set(['EmbeddedDataMulti', 'SimpleTable', 'SimpleTableManual', 'FieldGroupList']);
const fieldTypeKinds: Record<string, Kind> = {
  Text: 'input', Identifier: 'input', Integer: 'input', Decimal: 'input', 'Text (single line)': 'input',
  'Text (paragraph)': 'textarea', TextArea: 'textarea', Picklist: 'select', Date: 'date', 'Date Time': 'date', DateTime: 'date', TimeOfDay: 'date', 'Time of Day': 'date', 'True-False': 'checkbox', Boolean: 'checkbox',
};
/** The studio part for a Pega property type (Text, Integer, Date, Picklist…) or view component (TextInput, Dropdown…);
 *  'input' when unknown. Used where only the catalogue's type is known (Pega-aware Blocks). */
export function kindForPegaType(type: string): Kind {
  const key = type.trim();
  return fieldTypeKinds[key] ?? componentKinds[key] ?? displayAsKinds[key.replace(/[^a-z]/gi, '').toLowerCase()] ?? 'input';
}
/** View components that hold lists, data references or pages rather than one value. */
const complexComponents = new Set(['ObjectReference', 'EmbeddedDataMulti', 'EmbeddedData', 'DataReference', 'SimpleTable', 'SimpleTableSelect', 'ListView', 'FieldGroupList', 'Attachment', 'SemanticLink']);
const strip = (value: unknown) => typeof value === 'string' ? value.replace(/^@[A-Z]+\s*\.?/, '').trim() : '';
const humanize = (property: string) => property.split('.').pop()!.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^px|^py/, '').trim();

/** Reads fields from DX API uiResources: walks the create view in order, then falls back to the fields map. */
/** Pega's conditions on a field ("visibility": "@E .Decision == 'Rejected'", "required"/"readOnly" as expressions) as
 * studio rules; when rules ("@W …") and complex expressions stay Pega's (undefined). Paths get the embedded page prefix. */
export function conditionsOf(config: any, prefix = ''): FieldRules | undefined {
  const read = (value: unknown) => {
    const condition = typeof value === 'string' && value.startsWith('@E') ? fromPegaExpression(value) : undefined;
    return condition ? { ...condition, when: condition.when.map(item => isGroup(item) ? { ...item, when: item.when.map(clause => ({ ...clause, property: prefix + clause.property })) } : { ...item, property: prefix + item.property }) } : undefined;
  };
  // A condition the studio cannot read (When rule, function, NOT_CONTAINS…) is kept as Pega wrote it, never dropped.
  const own = (value: unknown) => typeof value === 'string' && /^@[EW]\s/.test(value) && !read(value) ? value : undefined;
  // Pega '25+ field warning ("Show field input warning", live 26.1.1 2026-12-07): showFieldMessage with messageConfig
  // { content: "@L <text>", visibility: "@E …" | "@W Name" }. Warn only: never blocks Submit. Unticked in App Studio
  // (live read-back 26.1.1, 2026-12-08) Pega keeps messageConfig with showFieldMessage false: no warning then. The
  // studio reads the warning from this config only, never from the content entry (pyFieldWarningMessage /
  // pyFieldWarningMessageCondition, which App Studio may store with "@L " / "@W " annotations).
  const message = config?.showFieldMessage === true || config?.showFieldMessage === 'true' ? config?.messageConfig : undefined;
  const warnText = typeof message?.content === 'string' ? message.content.replace(/^@L\s*/, '').trim() : '';
  const rules = parseRules({ visible: read(config?.visibility), required: read(config?.required), readOnly: read(config?.readOnly),
    ...(warnText ? { warn: read(message?.visibility), warnMessage: warnText } : {}),
    pega: { visible: own(config?.visibility), required: own(config?.required), readOnly: own(config?.readOnly), ...(warnText ? { warn: own(message?.visibility) } : {}) } });
  return rules;
}

/** A guard against a runaway view, far above any real form (Pega's own guidance keeps a step to a handful of fields). */
export const MAX_RECORDED_FIELDS = 400;
export function parseFields(data: any): PegaField[] { return parseFormFields(data).fields; }
/** parseFields, and whether the fields come from a view that was read (false: the field catalogue fallback, which also
 *  holds embedded and list properties that are not on the form). */
export function parseFormFields(data: any): { fields: PegaField[]; fromView: boolean } {
  const resources = data?.uiResources?.resources ?? data?.resources ?? {};
  const fieldsMap: Record<string, any[]> = resources.fields ?? {};
  const content = data?.data?.caseInfo?.content ?? data?.caseInfo?.content ?? {};
  const out = new Map<string, PegaField>();
  /** Field metadata for a property of a class; the same name can exist in several classes (e.g. a case and its embedded data). */
  const metaOf = (property: string, cls: string) => {
    const entries = fieldsMap[property.split('.').pop()!] ?? [];
    return entries.find(entry => entry?.classID === cls) ?? entries[0];
  };
  const add = (property: string, label: string, kind: Kind, required: boolean, options: string[], meta: any, extra: { type?: string; readOnly?: boolean; nodeOptions?: Record<string, string>; rules?: FieldRules; helper?: string } = {}) => {
    const leaf = property.split('.').pop()!;
    // Pega's own properties are skipped, except a reference's key under its page (".RecipeCollection.pyGUID").
    if (!property || out.has(property) || ((leaf.startsWith('px') || leaf.startsWith('py')) && kind !== 'reference')) return;
    // The view's own type (Currency, Email, DateTime…) is more specific than the property type (Decimal, Text).
    const type = extra.type ?? (typeof meta?.type === 'string' ? meta.type : undefined);
    // A declare expression target (isDeclarativeTarget): Pega calculates it, so a typed value would be lost.
    const calculated = meta?.isDeclarativeTarget === true;
    const readOnly = extra.readOnly || calculated;
    out.set(property, { property, label: label || humanize(property), kind, required: required && !readOnly, options, ...(type ? { type } : {}), ...(readOnly ? { readOnly: true } : {}), ...(calculated ? { calculated: true } : {}), ...(extra.rules ? { rules: extra.rules } : {}), ...(extra.nodeOptions ? { nodeOptions: extra.nodeOptions } : {}), ...(extra.helper ? { helper: extra.helper } : {}) });
  };
  const optionsFor = (meta: any, config: any) => {
    const list = config?.datasource?.source ?? meta?.datasource?.records ?? [];
    return Array.isArray(list) ? list.map((entry: any) => String(entry.value ?? entry.key ?? entry)).filter(Boolean).slice(0, 50) : [];
  };
  // A view name can come from a property, e.g. pzCreateDetails → "@P .pyViewName" (Infinity 25/26 blueprint apps).
  const viewName = (name: string) => name.startsWith('@P') ? String(strip(name).split('.').reduce((value: any, key) => value?.[key], content) ?? '') : name;
  // Shared views (pyPrimaryFields, pyEdit) exist once per class: pick the variant of the class being shown.
  // Inside an embedded page only the variant of its class (or the only one) fits; elsewhere a view inherited from a
  // parent class can carry that class's name, so the first variant is used.
  const viewFor = (name: string, cls: string, embedded: boolean) => {
    const variants = resources.views?.[name];
    const list = Array.isArray(variants) ? variants : variants ? [variants] : [];
    return list.find((view: any) => view?.classID === cls) ?? (!embedded || list.length === 1 ? list[0] : undefined);
  };
  // The columns of a list Pega draws with its own list editor, as Pega's table heads them: an embedded list
  // (EmbeddedDataMulti) names a view of its records' class in config.columns (Update Ingredients on 26.1.1:
  // [{ type: 'reference', config: { name: 'pyPrimaryFields' } }] with targetObjectClass, read 2026-12-20); a table
  // lists its fields as children. Labels as the step shows them (the field's own label, else Pega's property label).
  const listColumns = (node: any, list: string, cls: string): string[] => {
    // The records' class: the view's targetObjectClass, else the list property's page class (resources.fields).
    const target = [node.config?.targetObjectClass, metaOf(list, cls)?.pageClass].find(item => typeof item === 'string' && item) ?? cls;
    const labels: string[] = [];
    const visit = (item: any, depth: number) => {
      if (!item || typeof item !== 'object' || depth > 8 || labels.length >= 12) return;
      if (Array.isArray(item)) { item.forEach(entry => visit(entry, depth + 1)); return; }
      if (item.type === 'reference' && typeof item.config?.name === 'string') {
        const view = viewFor(viewName(item.config.name), target, true);
        if (view) visit(view.children, depth + 1);
        return;
      }
      const value = item.config?.value;
      if (typeof value === 'string' && /^@P\s*\./.test(value) && item.type !== 'Region') {
        // A column the view hides is not in Pega's table either.
        if (item.config.visibility === false) return;
        const property = strip(value);
        const own = typeof item.config.label === 'string' && !item.config.label.startsWith('@FL') ? strip(item.config.label) : '';
        // One line per label, never the "|" the region's detail line separates columns with.
        labels.push(String(own || metaOf(property, target)?.label || humanize(property)).replace(/\s+/g, ' ').replace(/\|/g, '/').trim());
        return;
      }
      visit(item.children, depth + 1);
    };
    visit(node.config?.columns ?? node.children, 0);
    return [...new Set(labels.filter(Boolean))];
  };
  const seen = new Set<string>();
  let viewsRead = 0;
  // prefix: property path of an embedded page ("CookingDetails."), cls: the class whose fields are being read.
  const walk = (node: any, prefix: string, cls: string) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(item => walk(item, prefix, cls)); return; }
    // A list Data Reference in Multi-select mode (Combobox / Checkbox group): one several-choice field on its list.
    if (node.type === 'ObjectReference' && node.config?.mode === 'multi' && typeof node.config.pagelistValue === 'string' && /^(Combobox|CheckboxGroup|Checkbox group)$/i.test(String(node.config.componentType ?? ''))) {
      const local = strip(node.config.pagelistValue);
      const label = typeof node.config.label === 'string' && node.config.label.startsWith('@FL') ? metaOf(local, cls)?.label : strip(node.config.label);
      add(prefix + local, label || humanize(local), /check/i.test(String(node.config.componentType)) ? 'checkboxgroup' : 'multiselect', node.config.required === true, [], metaOf(local, cls), { type: 'Page List' });
      return;
    }
    // A list shown with Pega's own list editor (a Data Reference list as a table, an embedded list): not a value the
    // recorder can send, but the layout keeps a region for it, which Pega's list fills (templates and Run in Pega).
    const listValue = [node.config?.pagelistValue, node.config?.referenceList, node.config?.value].find(item => typeof item === 'string' && /^@P\s*\./.test(item));
    if (listValue && ((node.type === 'ObjectReference' && node.config?.mode === 'multi') || listComponents.has(node.type))) {
      const local = strip(listValue);
      const meta = metaOf(local, cls);
      const label = typeof node.config.label === 'string' && node.config.label.startsWith('@FL') ? metaOf(strip(node.config.label), cls)?.label : strip(node.config.label);
      const columns = listColumns(node, local, cls);
      add(prefix + local, label || meta?.label || humanize(local), 'region', false, [], meta, { type: 'Page List', readOnly: true, nodeOptions: { pegaList: columns.join('\n') } });
      return;
    }
    // A single Data Reference (one record or case): value "@P .RecipeCollection.pyGUID", the list data page in
    // referenceList, the shown property in displayField (checked live on 26.1, Recipe Capture's Recipe collection).
    if (node.type === 'ObjectReference' && node.config?.mode === 'single' && typeof node.config.value === 'string' && /^@P\s*\./.test(node.config.value)) {
      const local = strip(node.config.value);
      const page = strip(node.config.contextPage) || local.split('.').slice(0, -1).join('.');
      const label = typeof node.config.label === 'string' && node.config.label.startsWith('@FL') ? metaOf(strip(node.config.label), cls)?.label : strip(node.config.label);
      const shown = strip(node.config.displayField);
      const component = String(node.config.componentType ?? '');
      add(prefix + local, label || humanize(page || local), 'reference', node.config.required === true, [], metaOf(local, cls), {
        nodeOptions: {
          display: /table/i.test(component) ? 'table' : /dropdown/i.test(component) ? 'dropdown' : 'combobox',
          ...(/^D_\w+$/.test(String(node.config.referenceList ?? '')) ? { dataPage: String(node.config.referenceList) } : {}),
          ...(shown && page && shown.startsWith(page + '.') ? { labelProperty: shown.slice(page.length + 1) } : {}),
          keyProperty: local.split('.').pop()!,
        },
      });
      return;
    }
    const value = node.config?.value;
    if (typeof node.type === 'string' && node.type !== 'reference' && typeof value === 'string' && value.startsWith('@P')) {
      const local = strip(value);
      const meta = metaOf(local, cls);
      // Lists, data references and embedded pages are not single values a form field can send (Pega rejects text there).
      if (complexComponents.has(node.type) || meta?.type === 'Page' || meta?.type === 'Page List') { walk(node.children, prefix, cls); return; }
      // A component the studio does not know (a custom Display as, e.g. Studio_Fields_…Difficulty): the field metadata's
      // displayAs decides, then its choices (a picklist), then the property type.
      const options = optionsFor(meta, node.config);
      const known = componentKinds[node.type];
      const kind = known ?? displayAsKinds[displayAsKey(meta)] ?? (options.length ? 'select' : undefined) ?? fieldTypeKinds[meta?.type] ?? 'input';
      const type = componentTypes[node.type] ?? (known ? undefined : displayAsTypes[displayAsKey(meta)]);
      // "@FL .Prop" means "the field label of .Prop": use the label from the field catalogue.
      const label = typeof node.config.label === 'string' && node.config.label.startsWith('@FL') ? meta?.label : strip(node.config.label);
      // Read-only fields (config.readOnly, display-only mode) show a value but must not be submitted.
      const readOnly = node.config.readOnly === true || node.config.displayMode === 'DISPLAY_ONLY' || node.config.displayMode === 'LABELS_LEFT';
      // Helper text only when it is plain text: "@L …" / "@P …" references are resolved by Pega at run time, not here.
      const helper = typeof node.config.helperText === 'string' && node.config.helperText.trim() && !node.config.helperText.startsWith('@') ? node.config.helperText.trim().slice(0, 500) : '';
      add(prefix + local, label || meta?.label, kind, node.config.required === true && !readOnly, options, meta, { type, readOnly, rules: conditionsOf(node.config, prefix), ...(helper ? { helper } : {}) });
    }
    // Custom view templates (e.g. a form published from the studio) bind their fields through settings
    // ("fieldABCValue": "@P .RecipeTitle", "fieldABCLabel": "Recipe title") instead of field children.
    if (node.type === 'View' && node.config && typeof node.config === 'object') {
      for (const [key, setting] of Object.entries(node.config as Record<string, unknown>)) {
        if (!/Value$/.test(key) || typeof setting !== 'string' || !/^@P\s*\./.test(setting)) continue;
        const local = strip(setting);
        const meta = metaOf(local, cls);
        if (meta?.type === 'Page' || meta?.type === 'Page List') continue;
        const labelSetting = (node.config as Record<string, unknown>)[key.replace(/Value$/, 'Label')];
        const kind = (Array.isArray(meta?.datasource?.records) && meta.datasource.records.length ? 'select' : undefined) ?? fieldTypeKinds[meta?.type] ?? 'input';
        add(prefix + local, typeof labelSetting === 'string' && labelSetting && !labelSetting.startsWith('@') ? labelSetting : meta?.label, kind, (node.config as Record<string, unknown>)[key.replace(/Value$/, 'Required')] === true, optionsFor(meta, {}), meta);
      }
    }
    if (node.type === 'reference' && typeof node.config?.name === 'string') {
      const context = typeof node.config.context === 'string' && node.config.context.startsWith('.') ? node.config.context.slice(1).trim() : '';
      const pageClass = context ? metaOf(context, cls)?.pageClass : undefined;
      const nextPrefix = context ? `${prefix}${context}.` : prefix;
      const nextCls = context ? String(pageClass ?? '') : cls;
      const name = viewName(node.config.name);
      const key = `${name}|${nextCls}|${nextPrefix}`;
      if (name && !seen.has(key)) {
        seen.add(key);
        const view = viewFor(name, nextCls, !!context);
        if (view) { viewsRead++; walk(view, nextPrefix, nextCls || view.classID || cls); }
      }
    }
    walk(node.children, prefix, cls);
  };
  const rootView = data?.uiResources?.root ?? resources.views?.[Object.keys(resources.views ?? {})[0]];
  const rootClass = String(data?.data?.caseInfo?.caseTypeID ?? data?.caseInfo?.caseTypeID ?? data?.data?.caseInfo?.content?.classID ?? '');
  if (rootView?.type === 'View' || (Array.isArray(rootView) && rootView.length)) viewsRead++;
  walk(rootView, '', rootClass);
  // Only when no view could be read at all: list the field catalogue instead. It also holds properties of embedded pages
  // and lists that are not on this form, and submitting those makes Pega reject the request ("Invalid request data").
  // A view that was read but has no single-value fields (e.g. only a data reference list) yields no fields.
  // Every field of a read view is kept (2026-12-11: a cap of 60 cut Motor Claims' Report Motor Incident, 64 fields, so
  // its documentation list, contact fields and estimated loss were missing from the recording and its redesign).
  if (out.size || viewsRead) return { fields: [...out.values()].slice(0, MAX_RECORDED_FIELDS), fromView: true };
  for (const [property, entries] of Object.entries(fieldsMap)) {
    const meta = entries?.[0];
    if (meta?.isClassKeys || meta?.type === 'Page' || meta?.type === 'Page List') continue;
    add(property, meta?.label, fieldTypeKinds[meta?.type] ?? 'input', false, optionsFor(meta, undefined), meta);
  }
  return { fields: [...out.values()].slice(0, MAX_RECORDED_FIELDS), fromView: false };
}

/** The region kept for a list Pega draws with its own list editor: named after the list, its detail line naming the
 *  list's columns (as Pega's table heads them) so the canvas can preview Pega's table instead of an empty box. */
export function pegaListRegion(field: PegaField): StudioNode {
  const node = createNode('region');
  node.name = `${field.label} (.${field.property.replace(/^\./, '')})`;
  const columns = (field.nodeOptions?.pegaList ?? '').split('\n').map(item => item.trim()).filter(Boolean);
  node.detail = `Pega draws ${field.label} here with its own list editor.${columns.length ? ` Columns: ${columns.join(' | ')}` : ''}`;
  return node;
}

/**
 * A region kept for a list Pega draws with its own list editor (recorded or redesigned steps; pegaListRegion): its
 * detail line ends with "with its own list editor." and, when the recording read them, "Columns: a | b | c". Null for
 * any other region (the person's own content slots).
 */
export function pegaListOf(node: StudioNode): { label: string; columns: string[] } | null {
  if (node.kind !== 'region') return null;
  const match = /with its own list editor\.(?:\s+Columns:\s*(.+))?$/s.exec(node.detail ?? '');
  if (!match) return null;
  const columns = [...new Set((match[1] ?? '').split('|').map(item => item.trim()).filter(Boolean))];
  return { label: (node.name || '').replace(/\s*\(\.[\w.]+\)\s*$/, '') || 'List', columns };
}

/** Builds a card of studio form fields bound to the Pega properties. */
export function fieldsToCard(caseType: CaseType, fields: PegaField[]): StudioNode {
  const card = createNode('card');
  card.name = `${caseType.name} form`;
  const heading = createNode('heading');
  heading.text = caseType.name;
  const grid = createNode('row');
  grid.name = 'Fields';
  grid.children = fields.map(field => {
    // A list: a region Pega's own list editor fills.
    if (field.kind === 'region') return pegaListRegion(field);
    const item = createNode(field.kind);
    item.name = field.label;
    item.text = field.label;
    item.required = field.required;
    item.property = field.property.replace(/^\./, '');
    if (field.kind === 'select' || field.kind === 'radio') item.detail = field.options.join('\n') || item.detail;
    if (field.kind === 'input' || field.kind === 'textarea' || field.kind === 'richtext' || field.kind === 'location') item.detail = '';
    if (field.nodeOptions) item.options = { ...item.options, ...field.nodeOptions };
    return item;
  });
  const submit = createNode('button');
  submit.name = 'Submit';
  submit.text = 'Create case';
  submit.variant = 'default';
  card.children = [heading, grid, submit];
  return card;
}

const isDateTime = (type: string | undefined) => type === 'Date Time' || type === 'DateTime';
/** A date-time input value ("2026-11-13T09:30", local time) as the UTC ISO string Pega stores; other text passes through. */
export function dateTimeValue(raw: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(raw)) return raw;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? raw : date.toISOString();
}
/** A Pega date-time ("2026-11-13T09:30:00.000Z" or "20261113T093000.000 GMT") for a local datetime-local input. */
export function dateTimeInput(value: unknown): string {
  if (typeof value !== 'string' || !value) return '';
  const pega = value.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/);
  const date = new Date(pega ? `${pega[1]}-${pega[2]}-${pega[3]}T${pega[4]}:${pega[5]}:${pega[6]}Z` : value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
/** Serialises nested property names ("Customer.FirstName") into DX API content. */
/** Value at a property path in case content ("CookingDetails.CookingTime" → content.CookingDetails.CookingTime). */
export const valueAt = (content: unknown, path: string): unknown => path.replace(/^\./, '').split('.').reduce((value: any, key) => value == null ? undefined : value[key], content);
export function toContent(values: Record<string, unknown>, fields: readonly PegaField[] = []): Record<string, unknown> {
  const content: Record<string, any> = {};
  const types = new Map(fields.map(field => [field.property, field.type]));
  const readOnly = new Set(fields.filter(field => field.readOnly).map(field => field.property));
  for (const [path, raw] of Object.entries(values)) {
    if (raw === '' || raw === undefined || readOnly.has(path)) continue;
    // Numbers and true/false go to Pega with their own JSON type (form inputs give text).
    const type = types.get(path);
    const value = isNumericType(type) && typeof raw === 'string' && raw.trim() !== '' && Number.isFinite(Number(raw)) ? Number(raw)
      : type === 'True-False' && (raw === 'true' || raw === 'false') ? raw === 'true'
      : isDateTime(type) && typeof raw === 'string' ? dateTimeValue(raw) : raw;
    const parts = path.replace(/^\./, '').split('.');
    let target = content;
    parts.slice(0, -1).forEach(part => { target = target[part] ??= {}; });
    target[parts.at(-1)!] = value;
  }
  return content;
}
