// Script policy of the runner pages (review F10), shared by the local runners (webpack.config.js devServer headers) and
// the online runners (scripts/build-runner-hosted.mjs). ENFORCED on the online 26.1 runner (ENFORCED_VERSIONS, since
// 2026-12-05); REPORT-ONLY elsewhere: the browser lists in the console what it would block, and blocks nothing.
//
// Why not enforced yet: where Pega's Constellation scripts come from is decided by each Pega server at sign-in, not by
// this code. Pega's bootstrap answer names `serviceConfig.staticContentServer` (live 26.1.1: Pega's CDN,
// https://release.constellation.pega.com/…; the runner's SDK mode serves constellation-core itself) and
// `appStaticContentServer` (25.1 App Static for components; 26.1 keeps components in the Pega server), and the person's
// own Pega server differs per person (registered at runtime). Vercel's route headers are fixed at build time, so an
// enforced list would have to be written per runner ticket by the runner function. Until Run in Pega has been walked
// with this narrowed list on 25.1 and 26.1 and the console shows no report for a load Pega needs, enforcing it could
// stop Pega's own pages; the report-only policy collects exactly that evidence.
//
// The policy to enforce once proven (per ticket, from the runner function):
//   script-src 'self' 'unsafe-eval' <inline hashes> <Pega's static content origin> [<the registered Pega origin>]
//              [<appStaticContentServer origin, 25.1>]; object-src blob:; base-uri 'self'
// ('unsafe-eval' stays: Pega's loader evaluates the components it fetches.)

/** Runner versions whose online pages ENFORCE the script policy (review F10): 26.1, proven by a live Run in Pega on
 * 26.1.1 on 2026-12-05 with no report (scripts only from the runner itself). 25.1 stays report-only until a 25.1 server
 * is walked the same way; the local runners stay report-only (dev builds allow inline scripts). */
const ENFORCED_VERSIONS = Object.freeze([26]);

/** Pega's own script hosts known from live servers (src/pega-detect.ts: live 26.1.1 staticContentServer). */
const PEGA_SCRIPT_HOSTS = Object.freeze(['https://release.constellation.pega.com']);

/** object-src blob:: a PDF attached to the case shows from an address the page itself made, nothing from elsewhere.
 * The runner pages' script policy: own files, Pega's CDN, eval, and the built pages' inline scripts by hash (a dev
 * build's inline scripts change on every build, so the local runner allows inline scripts instead). `extra`: the local
 * runner's web embed script origin (webEmbedSources). */
function runnerScriptPolicy(inlineHashes = [], { dev = false, extra = [] } = {}) {
  const inline = dev ? ["'unsafe-inline'"] : [...new Set(inlineHashes)];
  const hosts = [...new Set([...PEGA_SCRIPT_HOSTS, ...extra])];
  return ["script-src 'self'", ...hosts, "'unsafe-eval'", ...inline].join(' ') + "; object-src blob:; base-uri 'self'";
}

/** What the LOCAL runner page may frame (the online runner: runnerFramePolicy in scripts/build-runner-hosted.mjs): your
 * React components run in the studio's sandbox page; a component that navigates its frame elsewhere is refused. */
const LOCAL_FRAME_SOURCES = Object.freeze(["'self'", 'blob:', 'data:', 'http://127.0.0.1:5173', 'http://localhost:5173', 'https://www.openstreetmap.org']);

const originOf = value => {
  try {
    const url = new URL(String(value || ''));
    const local = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
    // Never a wildcard host ("https://*" would let any frame in) or user info (Fable review 2026-12-21).
    if (url.hostname.includes('*') || url.username || url.password) return '';
    return url.protocol === 'https:' || local ? url.origin : '';
  } catch {
    return '';
  }
};

/**
 * The sources the "Pega look" (Web Embed) mode adds to the LOCAL runner page, and only those Pega's documentation names
 * (Troubleshooting web embeds: "For the main page CSP, include the origin of the static content CDN and all the origins
 * of any of the pages traversed during the authorization code redirects in the frame-src section"):
 *  - script: the origin of pega-embed.js (the snippet's <script src>, on the Constellation service; Creating web embed,
 *    Custom code in the web embed snippet). Report-only on the local runner, as every script source there.
 *  - frame: that same origin (the static content CDN), the Pega server's origin (its OAuth 2.0 authorize endpoint,
 *    pegaServerUrl + /PRRestService/oauth2/v1/authorize, is the first page of the redirects; Attributes in web embed,
 *    authorizeUri) and, for an external identity provider, the origins its redirects pass through (frameOrigins).
 * Nothing is added while webEmbedConfig.scriptUrl is empty or not an address of pega-embed.js (the mode is not set up).
 * Values that are not https (or http on this machine) are dropped.
 */
function webEmbedSources({ scriptUrl, server, frameOrigins } = {}) {
  const script = originOf(scriptUrl);
  if (!script || !/\/pega-embed\.js$/.test(new URL(scriptUrl).pathname)) return { script: [], frame: [] };
  const frame = [script, originOf(server), ...(Array.isArray(frameOrigins) ? frameOrigins.map(originOf) : [])].filter(Boolean);
  return { script: [script], frame: [...new Set(frame)] };
}

/** The local runner page's frame-src, with the web embed's frame sources when it is set up. */
function localFramePolicy(embed = { frame: [] }) {
  return `frame-src ${[...new Set([...LOCAL_FRAME_SOURCES, ...embed.frame])].join(' ')}`;
}

module.exports = { ENFORCED_VERSIONS, PEGA_SCRIPT_HOSTS, LOCAL_FRAME_SOURCES, runnerScriptPolicy, webEmbedSources, localFramePolicy };
