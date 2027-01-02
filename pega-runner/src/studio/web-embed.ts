// "Pega look": the runner can show the case with Pega's own Constellation UI through Pega Web Embed (the <pega-embed>
// custom element), next to "Your design" (the React SDK run). Pega recommends Web Embed with an App Studio theme
// (themeID) when the native Constellation look is wanted outside the portal, and the SDK for your own design system
// ("Best practices for branding web embeds").
//
// Every attribute name and value below is taken from Pega's documentation (Pega Platform '26):
//   Attributes   https://docs.pega.com/bundle/platform/page/platform/user-experience/attributes-web-embed.html
//   Snippet      https://docs.pega.com/bundle/platform/page/platform/user-experience/custom-code-web-embed-snippet.html
//   Creating     https://docs.pega.com/bundle/platform/page/platform/user-experience/creating-an-embedded.html
//   Auth         https://docs.pega.com/bundle/platform/page/platform/user-experience/authentication-web-embed.html
//   Troubleshoot https://docs.pega.com/bundle/platform/page/platform/user-experience/troubleshooting-web-embeds-1.html
// Not used on purpose: customCSS ("not guardrail compliant") and the theme JSON attribute (discouraged; themeID is
// "the preferred way of branding web embeds"); clientSecret, userIdentifier/password (not for browser/production use).
import type { RunnerConfig } from './config-override';

export type RunnerLook = 'sdk' | 'webEmbed';

/** The web embed settings, read from pega-runner/sdk-config.json → webEmbedConfig (a file the Pega owner edits). */
export interface WebEmbedConfig {
  /** Which look the runner opens with when the person has not picked one. */
  defaultLook: RunnerLook;
  /** The src of the <script> tag in the snippet App Studio generates (Channels → Web embed → Generate web embed code).
   *  Pega: "The definition of the <pega-embed> web component is in the pega-embed.js file that is located on the
   *  Constellation service." */
  scriptUrl: string;
  /** clientId: "Client ID from the OAuth 2.0 client registration record." */
  clientId: string;
  /** authService: "Authentication Service Alias for invoking the authorize endpoint" (Pega's default: pega). */
  authService: string;
  /** themeID: "The name of the Pega Infinity Studio theme that you want to use in the embed" (Pega's default when the
   *  attribute is left out: pzCosmosDefault). */
  themeID: string;
  /** casePage: full | assignment | assignmentWithStages | simplifiedAssignment, or a Case View ID (default assignment). */
  casePage: string;
  /** assignmentHeader: "Specifies if the assignment header is displayed" (default true). Empty = leave Pega's default. */
  assignmentHeader?: boolean;
  /** pegaServerUrl as the generated snippet writes it. Empty = the server the studio connected the runner to. */
  pegaServerUrl: string;
  /** Origins of pages an external identity provider passes through during the sign-in redirects (frame-src, see
   *  runner-policy.cjs). Empty for authService pega. */
  frameOrigins: string[];
}

export const CASE_PAGES = Object.freeze(['full', 'assignment', 'assignmentWithStages', 'simplifiedAssignment']);
/** The grant type the runner supports: authCode (Pega's default; a public client, no secret in the browser). The other
 *  documented values need a client secret (clientCreds, passwordCreds), a custom activity (customBearer) or a header
 *  obtained elsewhere (none), which a local runner page cannot hold safely. */
export const SUPPORTED_GRANT = 'authCode';

const str = (value: unknown, max = 300) => (typeof value === 'string' && value.trim().length <= max ? value.trim() : '');
/** https, or http on this machine only; never a wildcard host ("https://*" in frame-src would allow any frame) and never
 *  user info in the address (review 2026-12-21). The embed talks to Pega directly, so the SDK run's https guard
 *  on /pega-token does not cover it: an http Pega server would send the sign-in code and tokens unencrypted. */
const secureUrl = (url: URL) => (url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) && !url.hostname.includes('*') && !url.username && !url.password;
/** A Pega server address the embed may use ('' when not one): see secureUrl. */
export function safeServer(value: unknown): string {
  const text = str(value, 300);
  if (!text) return '';
  try {
    return secureUrl(new URL(text)) ? text.replace(/\/+$/, '') : '';
  } catch {
    return '';
  }
}
const isOrigin = (value: string) => {
  try {
    const url = new URL(value);
    return secureUrl(url) && url.origin === value.replace(/\/+$/, '');
  } catch {
    return false;
  }
};

/** Where the embed script may come from: https (or http on this machine), a path ending in /pega-embed.js, no query
 *  tricks (user info) in the address. Returns '' when the value is not such an address. */
export function embedScriptUrl(value: unknown): string {
  const text = str(value, 500);
  if (!text) return '';
  try {
    const url = new URL(text);
    if (!secureUrl(url) || !/\/pega-embed\.js$/.test(url.pathname)) return '';
    return url.href;
  } catch {
    return '';
  }
}

/** Reads webEmbedConfig from sdk-config.json. Unknown or unsafe values are dropped (and reported by webEmbedProblems). */
export function parseWebEmbedConfig(raw: unknown): WebEmbedConfig {
  const data: any = raw && typeof raw === 'object' ? raw : {};
  const casePage = str(data.casePage, 120);
  return {
    defaultLook: data.defaultLook === 'webEmbed' ? 'webEmbed' : 'sdk',
    scriptUrl: embedScriptUrl(data.scriptUrl),
    clientId: /^[\w.-]{1,120}$/.test(str(data.clientId)) ? str(data.clientId) : '',
    authService: /^[\w.-]{1,120}$/.test(str(data.authService)) ? str(data.authService) : '',
    themeID: /^[A-Za-z][\w-]{0,119}$/.test(str(data.themeID)) ? str(data.themeID) : '',
    casePage: /^[A-Za-z][\w-]{0,119}$/.test(casePage) ? casePage : '',
    ...(typeof data.assignmentHeader === 'boolean' ? { assignmentHeader: data.assignmentHeader } : {}),
    pegaServerUrl: safeServer(data.pegaServerUrl),
    frameOrigins: Array.isArray(data.frameOrigins) ? data.frameOrigins.map((item: unknown) => str(item)).filter(isOrigin).map((item: string) => item.replace(/\/+$/, '')) : [],
  };
}

/** What the embed does, as Pega's action attribute names it. The runner offers the two the SDK run has. */
export type EmbedAction = { action: 'createCase'; caseTypeID: string } | { action: 'openAssignment'; assignmentID: string };

export interface EmbedProblem {
  /** The setting that is missing or wrong. */
  setting: string;
  /** Where the Pega owner gets the value. */
  fix: string;
}

/**
 * Everything that stops the web embed, in plain words, instead of a blank page. Empty = ready to embed.
 * `raw` is webEmbedConfig as written (to tell "missing" from "not accepted"; grantType: only authCode, SUPPORTED_GRANT).
 * The application alias is not required (Pega: without appAlias the REST endpoints leave out app/<alias> and
 * non-primary access groups of the operator are not supported); the runner passes the studio's alias when it has one.
 */
export function webEmbedProblems(config: WebEmbedConfig, runner: RunnerConfig, raw: any = {}, hosted = false): EmbedProblem[] {
  const problems: EmbedProblem[] = [];
  if (hosted) {
    problems.push({ setting: 'Local runner only', fix: 'The Pega look (Web Embed) runs in the local runner (npm start, http://localhost:3503/studio) for now: the online runner\'s page policy allows scripts from the runner and Pega\'s CDN only.' });
    return problems;
  }
  if (!config.scriptUrl) {
    problems.push({ setting: 'webEmbedConfig.scriptUrl', fix: raw?.scriptUrl ? 'Not an https address ending in /pega-embed.js. Copy the src of the <script> tag from the snippet App Studio generates (Channels → your Web embed → Generate web embed code).' : 'Copy the src of the <script> tag from the snippet App Studio generates (Channels → your Web embed → Generate web embed code).' });
  }
  if (!config.clientId) problems.push({ setting: 'webEmbedConfig.clientId', fix: 'The Client ID of the OAuth 2.0 client registration the web embed uses (the snippet\'s clientId).' });
  if (raw?.pegaServerUrl && !config.pegaServerUrl) problems.push({ setting: 'webEmbedConfig.pegaServerUrl', fix: 'Not accepted: use the https address of the Pega server (http only on this machine). The web embed signs in to Pega directly, so over http the sign-in would travel unencrypted.' });
  else if (!config.pegaServerUrl && runner.server && !safeServer(runner.server)) problems.push({ setting: 'Pega server', fix: 'The studio\'s Pega server is not an https address, and the web embed signs in to Pega directly: set webEmbedConfig.pegaServerUrl to the https address.' });
  else if (!(config.pegaServerUrl || runner.server)) problems.push({ setting: 'Pega server', fix: 'Connect the studio to Pega (Connect to Pega → Run in Pega), or set webEmbedConfig.pegaServerUrl to the snippet\'s pegaServerUrl.' });
  const grant = str(raw?.grantType);
  if (grant && grant !== SUPPORTED_GRANT) problems.push({ setting: 'webEmbedConfig.grantType', fix: `"${grant}" is not supported by the runner: it needs a client secret or a header obtained elsewhere. Use an authorization code (authCode) client registration.` });
  if (raw?.casePage && !config.casePage) problems.push({ setting: 'webEmbedConfig.casePage', fix: `Use ${CASE_PAGES.join(', ')} or a Case View ID.` });
  if (raw?.themeID && !config.themeID) problems.push({ setting: 'webEmbedConfig.themeID', fix: 'The theme name as Pega lists it (for example pzBootes), or empty for Pega\'s default.' });
  return problems;
}

/** Problems with the action itself (asked when the person clicks Create case / Open assignment). */
export function actionProblem(action: EmbedAction): string {
  if (action.action === 'createCase') return /^[A-Za-z0-9][\w-]{0,199}$/.test(action.caseTypeID) ? '' : 'Enter the case type class (for example MyOrg-Claims-Work-Claim).';
  return action.assignmentID.trim() && action.assignmentID.length <= 300 ? '' : 'Enter the assignment ID (Pega: pyAssignmentKey, for example ASSIGN-WORKLIST ORG-APP-WORK C-1!STEP).';
}

/**
 * The attributes of the <pega-embed> element, in Pega's names. Attributes at Pega's documented default are left out
 * (Attributes in web embed). `origin` is the runner's own origin: the sign-in comes back to its /auth.html, Pega's own
 * redirect page for web embeds (@pega/auth authDone.html: "a standard redirect target for pega-embed popup window or
 * iframe authorize invocation"). autoReauth stays off (Pega's default): an ended session fires embedreauth and the
 * page shows a Sign in link that calls login() on the person's click.
 */
export function embedAttributes(config: WebEmbedConfig, runner: RunnerConfig, action: EmbedAction, origin: string, id = 'studioEmbed'): Record<string, string> {
  const attributes: Record<string, string> = {
    id,
    action: action.action,
    ...(action.action === 'createCase' ? { caseTypeID: action.caseTypeID } : { assignmentID: action.assignmentID }),
    appAlias: runner.appAlias ?? '',
    pegaServerUrl: config.pegaServerUrl || safeServer(runner.server),
    clientId: config.clientId,
    redirectUri: `${origin}/auth.html`,
    // Each Create case is a new case: a reload of the runner page must not reopen the previous one (Pega's default
    // true remaps createCase to openAssignment on reload).
    ...(action.action === 'createCase' ? { resumeOnReload: 'false' } : {}),
    // The page shows the step it loaded; the element is loaded once its attributes are set (deferLoad + load()).
    deferLoad: 'true',
  };
  if (config.authService) attributes.authService = config.authService;
  if (config.themeID) attributes.themeID = config.themeID;
  if (config.casePage) attributes.casePage = config.casePage;
  if (config.assignmentHeader !== undefined) attributes.assignmentHeader = String(config.assignmentHeader);
  if (!attributes.appAlias) delete attributes.appAlias;
  return attributes;
}

/** Which look the runner opens with: ?look=sdk|webEmbed in the address, else the person's last pick, else the config. */
export function chooseLook(search: string, saved: string | null, config: Pick<WebEmbedConfig, 'defaultLook'>): RunnerLook {
  const asked = new URLSearchParams(search).get('look');
  if (asked === 'sdk' || asked === 'webEmbed') return asked;
  if (saved === 'sdk' || saved === 'webEmbed') return saved;
  return config.defaultLook;
}

export const LOOK_KEY = 'constellation-studio.runner-look';

/** The person's pick, kept per browser (a convenience; the page works without it). */
export function savedLook(): string | null {
  try {
    return localStorage.getItem(LOOK_KEY);
  } catch {
    return null;
  }
}

export function saveLook(look: RunnerLook) {
  try {
    localStorage.setItem(LOOK_KEY, look);
  } catch {
    /* private window: the pick lasts for this page only */
  }
}

/** Pega's documented embedauthfail reasons (Events in web embed), in plain words. */
export const AUTH_FAILURES: Record<string, string> = {
  popup_blocked: 'The browser blocked Pega\'s sign-in window. Allow pop-ups for this page and try again.',
  popup_disallowed: 'Pega\'s sign-in window is switched off (noPopups).',
  login_cancelled: 'The Pega sign-in window was closed before signing in.',
  server_error: 'Pega answered the sign-in with an error. Check the OAuth 2.0 client registration (client ID, redirect URI) and the authentication service.',
  timeout_exceeded: 'The silent sign-in took too long.',
};
