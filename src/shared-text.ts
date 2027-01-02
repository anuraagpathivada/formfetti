// Text that goes into a file people share (Set up proof, guardrail report). Four cold review rounds (2026-12-27/28)
// showed that guessing hosts from their shape either misses some (self-hosted Pega on any domain ending) or hides
// names people need (Java classes, property paths, file names, "Error code:400"). So:
// - what is KNOWN is hidden exactly: the connected Pega server's host (`known`, from hostsOf), wherever it appears
//   (also percent-encoded); public Pega documentation and forum addresses are kept;
// - what has an unambiguous shape is hidden: any scheme://address, any email, IPv4/IPv6, www. names, named credentials
//   (snake_case, camelCase or kebab-case, in JSON, escaped JSON, headers or query strings) and JWT/Anthropic keys;
// - nothing that is only a guess is hidden, and the file says to read it before sharing it further.
// Every pattern is bounded, so a long run without spaces cannot freeze the page (round 4: quadratic time).
// Markdown: nothing a name or message holds can become a link, autolink, image, raw HTML, heading or table break.

/** The forms a server's host can take in a message ("https://Lab.Example.com./prweb" → ["lab.example.com"];
 *  a server named with accents gives its punycode and its typed form): lower case, without a trailing dot, the punycode and the typed form. [] when there is none. */
export function hostsOf(address: string | undefined): string[] {
  if (!address?.trim()) return [];
  const typed = address.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^[^@/]*@/, '').split(/[/?#]/)[0].replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  let parsed = '';
  try { parsed = new URL(address.includes('://') ? address : `https://${address}`).hostname.replace(/^\[|\]$/g, ''); } catch { /* typed form only */ }
  return [...new Set([parsed, typed].map(host => host.trim().toLowerCase().replace(/\.+$/, '')).filter(Boolean))];
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A known host hidden. A dotted or IP host is hidden wherever it appears, in any case; a one-word host
 *  ("pega", "lab") wherever it stands as a word, in any case, except the product name written "Pega" and an npm
 *  scope, so "Pega", "@pega/cosmos-react-core" and "Pega/Constellation" stay. */
function hideHost(text: string, host: string): string {
  const name = escapeRegExp(host);
  if (/[.:]/.test(host)) return text.replace(new RegExp(`(?:(?<![A-Za-z0-9-])|(?<=\\\\[ntr]))${name}\\.?(?![A-Za-z0-9])`, 'giu'), '<address>');
  // A one-word server is hidden wherever it stands as a word (round 13: Java writes it as pegalab/10.0.0.5, <pegalab>,
  // 'pegalab'), except the product name written "Pega" and an npm scope (@pega/cosmos-react-core).
  const pattern = new RegExp(`(?:(?<![A-Za-z0-9.-])|(?<=\\\\[ntr]))${name}(?![A-Za-z0-9-])`, 'giu');
  return text.replace(pattern, (match, at: number, whole: string) => match === 'Pega' || (whole[at - 1] === '@' && whole[at + match.length] === '/' && !/^\/prweb\b/i.test(whole.slice(at + match.length))) ? match : '<address>');
}

// Credential names: a core word with any prefix (pyPassword, user_password, OAuthToken, x-api-key). Pega-RULES is a
// ruleset and PegaRULES a role prefix, so Pega's cookie is hidden only as Pega-RULES=value or PegaRULES=value.
// Bare "key" and "code" are not cores ("Primary key = pyGUID", "Error code:400"); "api_key"/"apikey" are.
const SECRET_NAME = String.raw`[A-Za-z0-9_-]{0,40}?(?:token|secret|password|passwd|pwd|passphrase|api[_-]?key|private[_-]?key|session[_-]?id|credentials?|jsessionid|verifier|assertion)[A-Za-z0-9_-]{0,20}`;
// Values that are not credentials: a property reference (.X, Param.X, D_X), a plain setting word, an OAuth error code.
const PROP_REF = String.raw`(?:\.|Param\.|Primary\.|D_|pyWorkPage|[A-Za-z]\w{0,40}\.p[xyz][A-Z])`;
const NOT_SECRET = String.raw`(?:${PROP_REF}|(?:required|optional|true|false|none|null|empty|missing|invalid|expired|granted|denied|yes|no|set|unset|invalid_[a-z_]{1,30}|unauthorized_client|unsupported_[a-z_]{1,30}|access_denied)(?![\w.-]))`;
// A quoted value (also inside escaped JSON) is hidden whole. An unquoted one is hidden right after = wherever it is
// (round 10: exempting data page parameters let "…, password=hunter2" through; when in doubt, hide), or after : or a
// spaced = when it looks random (16 or more characters: hex, or base64 signs, or a third digits); a property
// reference (.pyID) is never a credential. So
// "Password: required field", "Unexpected token: StudioRel1216TitleIsNo" and ".AccessToken = .pyID" stay messages.
const SECRET_QUOTED = new RegExp(String.raw`((?:\\?["'])?(?<![A-Za-z0-9.])${SECRET_NAME}(?:\\?["'])?\s{0,3}[:=]\s{0,3})(?!\\?["']${PROP_REF}|["']?${NOT_SECRET}["'])(?:"(?:[^"\\]|\\.){0,20000}(?:"|$)|\\"(?:[^"\\]|\\[^"]){0,400}\\"|'(?:[^'\\]|\\.){0,20000}(?:'|$))`, 'gi');
const SECRET_BARE = new RegExp(String.raw`((?<![A-Za-z0-9.])${SECRET_NAME}=)(?![.\s]|${NOT_SECRET})([^\s,;&}"'\\\])]{1,400})|((?<![A-Za-z0-9.])${SECRET_NAME}\s{0,3}[:=]\s{0,3})(?!${NOT_SECRET})([^\s,;&}"'\\]{16,400})`, 'gi');
// A credential value still percent-encoded (hidden before decoding).
const SECRET_ENCODED = new RegExp(String.raw`((?<![A-Za-z0-9.])${SECRET_NAME}=)(?=[^\s,;&}"'\\]{0,400}%[0-9a-fA-F]{2})[^\s,;&}"'\\]{1,400}`, 'gi');
const PEGA_COOKIE = /(Pega-?RULES=)[^\s;,]{1,400}/gi;
// Names that only ever hold a credential: a value after them is hidden, with or without a space, unless it is a plain
// word ("access_token: expired", "client_secret: missing") or a property reference (".AccessToken = .Property1").
const SECRET_STRONG = new RegExp(String.raw`((?<![A-Za-z0-9.])(?:(?:access|refresh|id)[_-]?token|client[_-]?secret|api[_-]?key|private[_-]?key|code[_-]?verifier|client[_-]?assertion)\s{0,3}[:=]\s{0,3})(?![A-Za-z]{1,20}(?![\w.-])|${NOT_SECRET})[^\s,;&}"'\\]{1,400}`, 'gi');
const SECRET_HEADER = /\b(X-[A-Za-z-]{0,40}(?:Token|Key|Secret|Auth[A-Za-z]{0,20}))(\s{0,3}:\s{0,3})[^\s,;]{1,400}/gi;
// A query parameter: hidden when the value looks like a token (8 or more, with a digit): "&state=Resolved-Completed"
// and "&code=A1" stay.
const SECRET_QUERY = /([?&](?:code|state|token|access_token|id_token|refresh_token|client_secret|api_key|apikey|key|password|sig|signature)=)(?=[^&\s"'<>]{0,400}\d)[^&\s"'<>]{8,400}/gi;
// Public Pega documentation and forum pages are kept: they name no server of yours.
const PUBLIC_HOSTS = /^(?:[a-z]+:\/\/)?(?:docs|forums|community|academy|support)\.pega\.com(?:[/?#]|$)/i;

/** An email's domain: its last part letters only, in one case, and not a file name ("icon@2x.png"); a Pega property
 *  ("Is@Risk.Flag") ends in a capitalised word, and npm's "core@7.0.0-build.14.0" in digits. */
function isEmailDomain(domain: string): boolean {
  if (domain === 'localhost') return true;
  const last = domain.split('.').pop() ?? '';
  if (!/^\p{L}{2,24}$/u.test(last) || /^(?:png|jpe?g|gif|svg|webp|ico|json|js|mjs|cjs|ts|tsx|jsx|css|html?|md|txt|xml|zip)$/i.test(last)) return false;
  // "Jane.Doe@AcmeCorp.com" is an email; "Is@Risk.Flag" (a capitalised last part) is a Pega property, unless that
  // part is a common domain ending in any case ("Jane.Doe@Acme.Com").
  if (/^(?:com|net|org|edu|gov|mil|int|io|co|uk|us|eu|de|fr|nl|in|au|ca|ch|se|no|dk|fi|es|it|jp|cn|br|info|biz|cloud|dev|app|ai)$/i.test(last)) return true;
  return last === last.toLowerCase() || last === last.toUpperCase();
}

/** A run that looks like a generated token, not a name: hex only, base64 signs, or at least a third digits
 *  ("9f86d081884c7d65", "a1b2+c3/d4==" yes; "StudioRel1216TitleIsNo" no). */
function looksRandom(run: string): boolean {
  if (/^[0-9a-f]{16,}$/i.test(run) && /\d/.test(run)) return true;
  if (/[+/=]/.test(run) && /\d/.test(run)) return true;
  return (run.match(/\d/g)?.length ?? 0) * 3 >= run.length;
}

/** An email in a match: the longest start of the domain that is an email domain, the rest kept
 *  ("jane@acme.com.The record" → "<email>.The record", "export-jane@acme.com.zip" → "<email>.zip"). */
function emailIn(all: string, domain: string): string {
  // A name ending in an operator is a Pega expression (.Qty-@Math.floor(.Total)), not an address.
  if (/[-+.]@/.test(all)) return all;
  const labels = domain.split('.');
  // A dotted name before @ is a person's address in any case ("Jane.Doe@Acme.Ie"); Pega properties have none.
  // Not a Pega expression (.Qty-@Math.floor) or a package (lodash.debounce@4.0.8).
  if (/^[\p{L}\p{N}][^@]*\.[^@]*[\p{L}\p{N}]@/u.test(all) && labels.length >= 2 && /\p{L}/u.test(labels[labels.length - 1])) return '<email>';
  for (let count = labels.length; count >= 2; count--) {
    if (isEmailDomain(labels.slice(0, count).join('.'))) return `<email>${count < labels.length ? `.${labels.slice(count).join('.')}` : ''}`;
  }
  // A common ending glued to what follows ("jane@acme.com-admin", "jane@acme.com2", "jane@acme.comThe record").
  const glued = /^(info|biz|cloud|com|net|org|edu|gov|mil|int|dev|app|io|co|uk|us|eu|de|fr|nl|in|au|ca|ch|se|no|dk|fi|es|it|jp|cn|br|ai)(.*)$/i.exec(labels[labels.length - 1]);
  if (labels.length >= 2 && glued && /^(?:[-\d]|[A-Z])/.test(glued[2])) return `<email>${glued[2]}`;
  return domain === 'localhost' ? '<email>' : all;
}

/** An IPv6 address: with :: (a shortened one) or all eight groups, and at least one hex digit ("a :: b" is not). */
const isIpv6 = (text: string) => /^[0-9a-f:.%]+$/i.test(text) && /[0-9a-f]/i.test(text) && (text.includes('::') || text.split(':').length === 8);

/** An IPv4 address, not a version: anything but four numbers after version, build, release or v (round 11: when in
 *  doubt, hide; a public IP in a fetch dump is an address too). An address with a port is never a version. */
function isIpv4Address(ip: string, before: string): boolean {
  if (ip.includes(':')) return true;
  const [a, b] = ip.split('.').map(Number);
  if (a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254)) return true;
  // A public-looking number after a product or version word is a version ("Pega Platform 8.23.1.123", "build 11.2.3.4"; a private range is always hidden).
  return !/(?:\b(?:version|build|release|platform|infinity|cosmos|chrome|firefox|safari)|(?<![A-Za-z])v)\s{0,3}[:=/]?\s{0,3}$/i.test(before);
}

/** Basic credentials: base64 that decodes to "user:password" without control characters (a password may have accented
 *  letters, so its UTF-8 bytes are allowed). */
function isBasicCredential(value: string): boolean {
  try { const decoded = atob(value); return decoded.includes(':') && !/[\x00-\x1f\x7f]/.test(decoded); } catch { return false; }
}

/** Addresses, emails and credentials hidden. `known` = exact hosts to hide (hostsOf the connected server). */
export function shareSafe(text: string, known: readonly string[] = []): string {
  // Percent-encoded runs decoded first (an SSO redirect names the server as https%3A%2F%2F…).
  // Decoded up to three times: a redirect quoted inside another one is encoded twice (round 7).
  let out = String(text);
  // A credential is hidden before decoding too, so a decoded space or & cannot cut it short (password=My%20Pass%26word1).
  out = out.replace(SECRET_ENCODED, '$1<hidden>');
  // Every percent code is decoded (round 15: %28, %2C), except a filter right after LIKE (LIKE %2026%, LIKE "%2026").
  for (let pass = 0; pass < 3 && /%[0-9a-f]{2}/i.test(out); pass++) out = out.replace(/(?:%[0-9a-f]{2}){1,600}/gi, (run, at: number, whole: string) => { if (/LIKE\s{0,3}["']?$/i.test(whole.slice(Math.max(0, at - 14), at))) return run; try { return decodeURIComponent(run); } catch { return run; } });
  // Every \\uXXXX escape (round 16: \\u0027 quotes, \\u003d) and \\/ read as themselves.
  // Twice-escaped JSON ({\\\"access_token\\\":…}) reads as once-escaped (round 18).
  out = out.replace(/(?<!\\)\\{2,}"/g, '\\"');
  out = out.replace(/\\\//g, '/').replace(/\\u([0-9a-f]{4})/gi, (_all, hex: string) => { const char = String.fromCharCode(parseInt(hex, 16)); return char === '"' || char === '\\' ? `\\${char}` : char; });
  // Whole addresses first, so a known host cannot keep the rest of its address (path, query) visible.
  out = out.replace(/(?:https?|ftps?|sftp|wss?|file|ldaps?|(?<![A-Za-z])[a-z][a-z0-9+.-]{0,30}):\/\/[^\s"'<>]{1,20000}/gi, address => PUBLIC_HOSTS.test(address) ? address : '<address>');
  // Emails before the known host, so jane@lab.example.com is one <email>.
  out = out.replace(/[\p{L}\p{N}._%+'-]{1,64}@((?:[\p{L}\p{N}-]{1,63}\.){1,10}[\p{L}\p{N}-]{1,63}|localhost\b)/gu, (all, domain: string) => emailIn(all, domain));
  // The known host and its domain: a certificate error names the parent
  // (DNS:*.pegacloud.example.io, round 18).
  for (const host of known) {
    if (!host) continue;
    const labels = host.split('.');
    if (labels.length >= 2 && !/^[\d.]+$/.test(host)) {
      // The domain itself and any other server in it (acme.com, *.acme.com, pega-prod.acme.com: round 20), before the
      // host, so sso.acme.com is one address. Under pega.com only the host's own parent (trial.pega.com), so Pega's
      // public docs and forums stay.
      let domain: string | undefined = labels.slice(-2).join('.');
      if (domain.toLowerCase() === 'pega.com') domain = labels.length >= 4 ? labels.slice(1).join('.') : undefined;
      if (domain) out = out.replace(new RegExp(`(?:(?<![A-Za-z0-9.\\\\-])|(?<=\\\\[ntr]))(?:\\*\\.)?(?:[A-Za-z0-9-]{1,63}\\.){0,10}${escapeRegExp(domain)}\\.?(?![A-Za-z0-9])`, 'gi'), '<address>');
    }
    out = hideHost(out, host);
  }
  return out
    // Tokens first, whole: a Pega access token (a JWT) can be thousands of characters (round 8: a cap left its tail).
    .replace(/(?<![A-Za-z0-9])eyJ[A-Za-z0-9_-]{8,1000}\.[A-Za-z0-9_-]{8,20000}(?:\.[A-Za-z0-9_-]{0,20000})?|sk-ant-[A-Za-z0-9_-]{1,2000}/g, '<hidden>')
    .replace(/(?<![A-Za-z])(?:mailto|xmpp|sip|tel):[^\s"'<>]{1,300}/g, '<address>')
    .replace(/(?<![A-Za-z0-9])www\.[^\s"'<>]{1,300}/gi, '<address>')
    // IPv4, unless it is a version (after version, build, release or v; after a slash, "Chrome/131.0.0.0"). A full stop
    // after it ends the sentence ("Could not reach 10.0.0.5.").
    .replace(/(?<![\d.])\d{1,3}(?:\.\d{1,3}){3}(?::\d{1,5})?(?!\d|\.\d)/g, (ip, offset: number, all: string) => isIpv4Address(ip, all.slice(Math.max(0, offset - 40), offset)) ? '<address>' : ip)
    // IPv6: with :: or all eight groups ("D_List[a:1:b:2:c:3]" and times stay), bracketed or not.
    .replace(/\[([0-9a-f:.%]{2,60})\](?::\d{1,5})?/gi, (all, inner: string) => isIpv6(inner) ? '<address>' : all)
    .replace(/(?<![\w:])[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7}(?![\w:])/gi, run => isIpv6(run) ? '<address>' : run)
    // Headers: a scheme word after Authorization; a name=token after Cookie ("Cookie: policy=accepted" is a message).
    .replace(/\b(Authorization|Proxy-Authorization)(\s{0,3}:\s{0,3})(?=(?:Bearer|Basic|Digest|Negotiate|NTLM|AWS4-HMAC-SHA256)\b)[^\r\n]{1,2000}/gi, '$1$2<hidden>')
    .replace(/\b(Set-Cookie|Cookie)(\s{0,3}:\s{0,3})(?=[^\s=;]{1,100}=(?=[^\s;]{0,400}\d)[^\s;]{8,})[^\r\n]{1,2000}/gi, '$1$2<hidden>')
    .replace(SECRET_HEADER, '$1$2<hidden>')
    .replace(SECRET_QUERY, '$1<hidden>')
    .replace(PEGA_COOKIE, '$1<hidden>')
    // Bearer: 16 or more, or 8 or more with a digit ("Bearer abc123def456"); "Bearer token" stays.
    // Any case ("bearer" in a lower-cased header dump).
    .replace(/\b(Bearer)\s+(?![a-z]{1,30}(?:_[a-z]{1,30}){1,5}(?=[\s"',;)}]|$))(?:[A-Za-z0-9+/=._~-]{16,20000}|(?=[A-Za-z0-9+/=._~-]{0,15}\d)[A-Za-z0-9+/=._~-]{8,15}\b)/gi, '$1 <hidden>')
    // A hex token named in a sentence ("The token 9f86d081884c7d659a2feaa0 has expired").
    .replace(/\b(token|secret|key|signature|hash)(\s{1,3})(?=[0-9a-f]{0,200}\d)[0-9a-f]{24,200}\b/gi, '$1$2<hidden>')
    .replace(/\b(Basic)\s+([A-Za-z0-9+/]{4,500}={0,2})/gi, (all, word: string, value: string) => isBasicCredential(value) ? `${word} <hidden>` : all)
    // An OAuth authorization code (code=…, "code":"…", auth_code, Authorization Code:): 16 or more characters with a
    // digit or without a hyphen, so Pega's short error codes and class names (MyOrg-DIYRecipe-Work-…) stay.
    .replace(/((?<![\w.])(?<!error\s{1,3})["']?(?:py)?(?:auth(?:orization)?[_ -]?)?code["']?(?:\s{0,3}[:=]|(?<=authori[sz]ation code)\s)\s{0,3}["']?)(?=[^\s"',;&]{0,2000}\d|[A-Za-z0-9._~+/=]{16})[A-Za-z0-9._~+/=-]{16,2000}/gi, (all, name: string) => /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+[./]*$/.test(all.slice(name.length)) || new RegExp(`^${PROP_REF}`).test(all.slice(name.length)) ? all : `${name}<hidden>`)
    .replace(SECRET_QUOTED, '$1<hidden>')
    .replace(SECRET_STRONG, '$1<hidden>')
        .replace(SECRET_BARE, (all, first?: string, _firstValue?: string, second?: string, value?: string) => first ? `${first}<hidden>` : looksRandom(value ?? '') ? `${second}<hidden>` : all);
}

/** The line every shared file starts with. */
export const SHARE_NOTE = 'Addresses, emails and credentials found in this file are hidden; read it before sharing it outside your team.';

/** One line of Markdown text: cleaned, on one line, the characters that make links, autolinks and images ([ ] @),
 *  raw HTML (< >), emphasis, code, headings, strikethrough and table cells escaped (underscores inside words stay:
 *  they are not emphasis there, and rule names use them). */
export const mdText = (text: string, known: readonly string[] = []) => shareSafe(text, known).replace(/[\r\n\u0085\u2028\u2029]+/g, ' ').trim()
  .replace(/([\\`*[\]<>#|~@])/g, '\\$1')
  // A kept public address (docs.pega.com) stays text: an escaped colon stops GFM's autolink.
  .replace(/:\/\//g, '\\://')
  // An underscore at a word's edge could start emphasis (_Draft_); inside a word it is a plain character.
  .replace(/(?<![A-Za-z0-9])_|_(?![A-Za-z0-9])/g, '\\_');

/** A block shown as code: cleaned, a fence inside cannot close the block. */
export const mdCode = (text: string, known: readonly string[] = []) => shareSafe(text, known).replace(/```/g, "'''");

/** A short, stable fingerprint of a text (two FNV-1a 32-bit passes). */
export function hashText(text: string): string {
  let a = 0x811c9dc5, b = 0x01000193 ^ text.length;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 0x01000193);
    b = Math.imul(b ^ code, 0x5bd1e995) ^ (b >>> 13);
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}
