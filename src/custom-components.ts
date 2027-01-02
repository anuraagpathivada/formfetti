// Your own components: a template package (HTML/SVG with {{setting}} placeholders and
// declared settings), checked and, in a team, approved by the owner before the team uses it or it goes into Pega.
// Pure and DOM-free: the studio, the runtime that draws placed components, the server and the tests share it.
//
// Safety: markup is never passed through. It is tokenised and written again from an allow-list of elements,
// attributes and CSS properties, so scripts, event handlers and anything unknown cannot survive, whatever the input
// looks like. Images are data: images only (no outside address that is fetched when the part is drawn); links may
// point outside (https, opened on a click) but never take a {{setting}}, so a bound case value cannot travel to another
// site in an address (review F5). Ids are namespaced (tpl-…) and the data-* names the studio and runtimes read are
// refused (DOM clobbering, review Info).

export const CUSTOM_FORMAT = 'constellation-studio/custom@1';
export type SettingType = 'text' | 'number' | 'boolean' | 'colour' | 'select' | 'property';
/** The Pega type of a property a component writes: Set up creates a missing property only when it is known. */
/** How long a component's description may be (2026-12-09: 500 cut the chilli's description mid-word, unseen; Pega's
 *  DX agent noticed, the studio did not). */
export const DESCRIPTION_MAX = 2000;
/** Text kept within `max` without cutting a word or a sentence silently: at the last full sentence, else the last whole
 *  word, marked with "…" so the cut shows. */
export function fitText(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const head = clean.slice(0, max - 1);
  const sentence = head.search(/[.!?](?=[^.!?]*$)/);
  if (sentence > max * 0.6) return `${head.slice(0, sentence + 1)} …`.slice(0, max);
  const word = head.lastIndexOf(' ');
  return `${(word > 0 ? head.slice(0, word) : head).trimEnd()}…`;
}
export type PegaPropertyType = 'Text' | 'Integer' | 'Decimal' | 'TrueFalse' | 'Date';
export const PEGA_PROPERTY_TYPES: readonly { id: PegaPropertyType; label: string }[] = [
  { id: 'Text', label: 'Text' }, { id: 'Integer', label: 'Whole number (Integer)' }, { id: 'Decimal', label: 'Decimal' },
  { id: 'TrueFalse', label: 'Yes/No (TrueFalse)' }, { id: 'Date', label: 'Date' },
];
export interface CustomSetting {
  key: string;
  label: string;
  type: SettingType;
  /** For a Pega property setting: the property's Pega type, so Set up can create it when Pega does not have it yet. */
  pegaType?: PegaPropertyType;
  /** Default: text/number/boolean, a theme token or hex for colours, the first choice for selects, a property path. */
  default: string | number | boolean;
  choices?: string[];
}
/** Settings after a change (AI or import) with the Pega type of each property setting kept from before when the change
 *  leaves it out: the type is the designer's choice, which Set up uses to create a missing property. */
export function keepPegaTypes(next: CustomSetting[], before: CustomSetting[]): CustomSetting[] {
  return next.map(setting => {
    if (setting.type !== 'property' || setting.pegaType) return setting;
    const pegaType = before.find(item => item.key === setting.key && item.type === 'property')?.pegaType;
    return pegaType ? { ...setting, pegaType } : setting;
  });
}
export type Badge = 'pega' | 'apps' | 'needs-changes';
export interface CustomCheck { id: string; ok: boolean; severity: 'error' | 'warning'; message: string; fix?: { label: string; from: string; to: string } }
export interface CustomPackage {
  format: typeof CUSTOM_FORMAT;
  id: string;
  name: string;
  description: string;
  /** template: HTML/SVG with placeholders; react: TSX code (runs sandboxed in the studio, compiled by Pega's builder). */
  kind: 'template' | 'react';
  /** Allow-listed HTML/SVG with {{key}} placeholders (text and attribute values); '' for React components. */
  markup: string;
  /** React components: TSX with `export default function Component({ settings, value, set, theme })`. */
  code?: string;
  settings: CustomSetting[];
  /** Values that make it preview without Pega (keyed by setting). */
  sample: Record<string, string | number | boolean>;
  version: number;
  author?: string;
  /** Who built it: a person (import or editor) or the AI. */
  source: 'import' | 'editor' | 'ai';
  /** Results of the last checks; recomputed whenever the package changes. */
  badge?: Badge;
  review?: string;
  /** The approved plan (Pega's AI kit: the contract agreed before building) and the states it covers. */
  plan?: CustomPlan;
  /** The last independent review's findings (Pega's review-component checklist ids and severities). */
  findings?: CustomFinding[];
  status: 'draft' | 'submitted' | 'approved' | 'rejected';
  note?: string;
}
/** One planned state: the setting values that show it in the preview (readOnly: the bound value cannot be written). */
export interface PlanState { name: string; shows: string; values: Record<string, string | number | boolean>; readOnly?: boolean }
/** The saved brief: the approved plan plus every later change in full (a change request is up to 4,000 characters). */
export const BRIEF_MAX = 40000;
export interface CustomPlan { brief: string; states: PlanState[] }
export interface CustomFinding { severity: 'blocker' | 'major' | 'minor'; id: string; where: string; what: string; fix: string }

const KEY = /^[a-z][a-zA-Z0-9]{0,39}$/;
const HEX = /^#[0-9a-f]{6}$/i;
export const THEME_TOKENS = ['primary', 'primary-foreground', 'secondary', 'secondary-foreground', 'accent', 'accent-foreground', 'background', 'foreground', 'card', 'card-foreground', 'muted', 'muted-foreground', 'border', 'ring', 'success', 'warning', 'destructive'] as const;
export const MAX_MARKUP = 60_000;

// ---- Allow-list ----------------------------------------------------------------------------------------------------
const ELEMENTS = new Set([
  'div', 'span', 'p', 'h2', 'h3', 'h4', 'strong', 'em', 'small', 'b', 'i', 'u', 'br', 'hr', 'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  'section', 'header', 'footer', 'figure', 'figcaption', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'img', 'a', 'label', 'meter', 'progress', 'time', 'abbr', 'mark', 'code', 'pre', 'blockquote',
  'svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'text', 'tspan', 'title', 'desc', 'defs', 'lineargradient', 'radialgradient', 'stop', 'clippath', 'mask', 'use', 'symbol',
]);
const VOID = new Set(['br', 'hr', 'img', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'stop', 'use']);
const ATTRIBUTES = new Set([
  'class', 'style', 'title', 'role', 'id', 'lang', 'dir', 'tabindex', 'width', 'height', 'colspan', 'rowspan', 'scope', 'alt', 'src', 'href', 'datetime', 'value', 'min', 'max', 'low', 'high', 'optimum',
  'viewbox', 'xmlns', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'stroke-dashoffset', 'opacity', 'fill-opacity', 'stroke-opacity', 'transform',
  'd', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'points', 'offset', 'stop-color', 'stop-opacity', 'gradientunits', 'gradienttransform', 'text-anchor', 'dominant-baseline',
  'font-size', 'font-weight', 'preserveaspectratio', 'clip-path', 'mask', 'focusable', 'pathlength',
]);
const CSS_PROPERTIES = new Set([
  'color', 'background', 'background-color', 'border', 'border-color', 'border-width', 'border-style', 'border-radius', 'border-top', 'border-bottom', 'border-left', 'border-right',
  'padding', 'padding-top', 'padding-bottom', 'padding-left', 'padding-right', 'padding-inline', 'padding-block', 'margin', 'margin-top', 'margin-bottom', 'margin-left', 'margin-right', 'margin-inline', 'margin-block',
  'display', 'flex', 'flex-direction', 'flex-wrap', 'flex-grow', 'flex-shrink', 'flex-basis', 'align-items', 'align-self', 'justify-content', 'justify-items', 'gap', 'row-gap', 'column-gap',
  'grid-template-columns', 'grid-template-rows', 'grid-column', 'grid-row', 'width', 'min-width', 'max-width', 'height', 'min-height', 'max-height', 'aspect-ratio', 'box-sizing', 'overflow', 'overflow-wrap',
  'font-size', 'font-weight', 'font-style', 'font-variant-numeric', 'line-height', 'letter-spacing', 'text-align', 'text-transform', 'text-decoration', 'white-space', 'word-break', 'vertical-align',
  'opacity', 'box-shadow', 'transform', 'transform-origin', 'position', 'top', 'right', 'bottom', 'left', 'inset', 'z-index', 'fill', 'stroke', 'stroke-width', 'stop-color', 'list-style', 'cursor', 'object-fit',
  'transition', 'border-collapse', 'outline', 'outline-offset', 'font-family',
]);
const escapeText = (text: string) => text.replace(/&(?!(?:[a-z]+|#\d+|#x[0-9a-f]+);)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const decode = (text: string) => text.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
// url( and every other CSS function that fetches or paints from elsewhere: image-set (also -webkit-), cross-fade,
// element, image, src, paint. A template only draws with its own markup and colours.
const DANGEROUS_VALUE = /javascript:|vbscript:|data:(?!image\/(?:png|jpeg|gif|webp);base64,)|expression\s*\(|url\s*\(|(?:-[a-z]+-)?image-set\s*\(|cross-fade\s*\(|\belement\s*\(|\bimage\s*\(|\bsrc\s*\(|\bpaint\s*\(|@import|behavior\s*:/i;
/** Values a template may give some properties: never fixed or sticky (that escapes the component's box over the
 * page), and only a small stacking order inside the component. */
const LIMITED_VALUES: Record<string, (value: string) => boolean> = {
  position: value => /^(static|relative|absolute)$/i.test(value),
  'z-index': value => /^(auto|[0-9]|10)$/.test(value),
};
/** Inline style of the box every template is drawn in (canvas, previews, exports, published templates): positioned
 * content stays inside it, cannot paint outside it and cannot stack above the page around it. */
export const CUSTOM_FRAME_STYLE = 'position: relative; overflow: hidden; contain: paint; isolation: isolate';

/** One CSS declaration list, re-written from allowed properties with safe values (removed ones are reported). */
export function cleanStyle(style: string, removed: string[] = []): string {
  return style.split(';').map(part => part.trim()).filter(Boolean).flatMap(part => {
    const colon = part.indexOf(':');
    const property = colon < 1 ? part : part.slice(0, colon).trim().toLowerCase();
    const value = colon < 1 ? '' : part.slice(colon + 1).trim();
    // {{key}} placeholders are allowed in a template; the filled-in markup is sanitised again when drawn.
    const probe = value.replace(/\{\{\s*[a-zA-Z][a-zA-Z0-9]*\s*\}\}/g, 'x');
    if (colon < 1 || !(CSS_PROPERTIES.has(property) || /^--studio-[a-z-]+$/.test(property)) || !probe || DANGEROUS_VALUE.test(probe) || /[<>{}\\]/.test(probe) || (LIMITED_VALUES[property] && !LIMITED_VALUES[property](value.replace(/\s*!important$/i, '').trim()))) { removed.push(`style ${property}`); return []; }
    return [`${property}: ${value}`];
  }).join('; ');
}

const ATTR_RE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

/** Elements whose content is dropped entirely. */
const DROPPED = new Set(['script', 'style', 'iframe', 'object', 'embed', 'template', 'noscript', 'foreignobject', 'textarea', 'select', 'option', 'math']);

/** data-* names the studio, the runner and the exported apps read themselves (canvas selection, test IDs, flags): a
 * template may not set them, so it cannot pass itself off as another part or flip a runtime switch. */
const RESERVED_DATA = /^data-(node-|studio|testid|test-id|click|free|active|theme|ui-size)/;
/** Ids a template gives its elements are namespaced, so they never clobber a global (window[id]) or an element the
 * runtimes look up by id (studio-style…). Idempotent: the markup is sanitised again after the values are filled in. */
const TEMPLATE_ID = 'tpl-';
const ID_VALUE = /^[A-Za-z][\w-]{0,63}$/;
const namespacedId = (id: string) => id.startsWith(TEMPLATE_ID) ? id : `${TEMPLATE_ID}${id}`;
/** aria attributes that refer to other elements by id (one or more, space-separated). */
const ID_REFERENCES = new Set(['aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns', 'aria-activedescendant', 'aria-details', 'aria-errormessage', 'aria-flowto']);
/** A {{setting}} placeholder anywhere in a value. */
const HAS_PLACEHOLDER = /\{\{/;

/** One attribute of an element as written again ('' when it is dropped; what was dropped is added to `removed`). */
function cleanAttribute(element: string, match: RegExpMatchArray, removed: string[]): string {
  const attr = match[1].toLowerCase();
  const value = decode(match[2] ?? match[3] ?? match[4] ?? '');
  // rel / target on a link: written by the sanitiser itself (openingTag), so a cleaned template passes again unchanged.
  if (element === 'a' && (attr === 'rel' || attr === 'target')) return '';
  const allowed = ATTRIBUTES.has(attr) || /^aria-[a-z]+$/.test(attr) || (/^data-[a-z0-9-]+$/.test(attr) && !RESERVED_DATA.test(attr));
  if (!allowed || attr.startsWith('on')) { removed.push(`${attr}=`); return ''; }
  if (attr === 'style') { const css = cleanStyle(value, removed); return css ? `style="${escapeAttr(css)}"` : ''; }
  if (attr === 'href' || attr === 'src') {
    // Images: data: images only (an outside address is fetched as soon as the part is drawn). Links: https on <a> (opened
    // on a click) or an in-page anchor. Never a {{setting}} inside: a bound value would travel in the address (F5).
    const anchor = /^#[A-Za-z][\w-]{0,63}$/.test(value);
    const safe = !HAS_PLACEHOLDER.test(value) && (attr === 'href'
      ? anchor || (element === 'a' && /^https:\/\/[^\s"'<>]+$/i.test(value))
      : element === 'img' && /^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=]+$/i.test(value));
    if (safe) return `${attr}="${escapeAttr(anchor ? `#${namespacedId(value.slice(1))}` : value)}"`;
    removed.push(`${attr}=${value.slice(0, 30)}`);
    return '';
  }
  if (attr === 'id') {
    if (ID_VALUE.test(value)) return `id="${namespacedId(value)}"`;
    removed.push(`id=${value.slice(0, 30)}`);
    return '';
  }
  if (ID_REFERENCES.has(attr)) {
    const ids = value.split(/\s+/).filter(Boolean);
    if (ids.length && ids.every(id => ID_VALUE.test(id))) return `${attr}="${ids.map(namespacedId).join(' ')}"`;
    removed.push(`${attr}=`);
    return '';
  }
  if (DANGEROUS_VALUE.test(value)) { removed.push(`${attr}=`); return ''; }
  return match[2] === undefined && match[3] === undefined && match[4] === undefined ? attr : `${attr}="${escapeAttr(value)}"`;
}
/** An opening tag written again from the allow-list. */
function openingTag(name: string, rawAttrs: string, selfClosing: string, removed: string[]): string {
  const attrs = [...rawAttrs.matchAll(ATTR_RE)].map(match => cleanAttribute(name, match, removed)).filter(Boolean);
  // An outside link opens in a new tab without access to the page; an in-page anchor stays in the page.
  if (name === 'a' && attrs.some(attr => attr.startsWith('href="https:'))) attrs.push('rel="noopener noreferrer"', 'target="_blank"');
  return `<${name}${attrs.length ? ` ${attrs.join(' ')}` : ''}${VOID.has(name) || selfClosing ? ' /' : ''}>`;
}

/** The safe markup and what was removed to get it (elements, attributes, style declarations). */
export function sanitizeReport(input: string): { html: string; removed: string[] } {
  const removed: string[] = [];
  if (/<!--|<!\[CDATA\[/.test(String(input))) removed.push('comments');
  const source = String(input).slice(0, MAX_MARKUP * 2).replace(/<!--[\s\S]*?(-->|$)/g, '').replace(/<!\[CDATA\[[\s\S]*?(\]\]>|$)/g, '');
  const out: string[] = [];
  const open: string[] = [];
  let skipping: string | null = null; // content of <script>, <style>, … is dropped entirely
  const tokens = source.split(/(<\/?[a-zA-Z][^<>]*>)/);
  for (const token of tokens) {
    if (!token) continue;
    const tag = /^<(\/?)([a-zA-Z][a-zA-Z0-9-]*)([^<>]*?)(\/?)>$/.exec(token);
    if (!tag) { if (!skipping) out.push(escapeText(token)); continue; }
    const [, closing, rawName, rawAttrs, selfClosing] = tag;
    const name = rawName.toLowerCase();
    if (skipping) { if (closing && name === skipping) skipping = null; continue; }
    if (DROPPED.has(name)) { if (!closing) removed.push(`<${name}>`); if (!closing && !selfClosing) skipping = name; continue; }
    if (!ELEMENTS.has(name)) { if (!closing) removed.push(`<${name}>`); continue; }
    if (closing) {
      const at = open.lastIndexOf(name);
      if (at === -1) continue;
      while (open.length > at) out.push(`</${open.pop()}>`);
      continue;
    }
    out.push(openingTag(name, rawAttrs, selfClosing, removed));
    if (!VOID.has(name) && !selfClosing) open.push(name);
  }
  while (open.length) out.push(`</${open.pop()}>`);
  return { html: out.join(''), removed };
}
/** HTML/SVG written again from the allow-list (anything else is dropped; text is escaped). */
export const sanitizeMarkup = (input: string) => sanitizeReport(input).html;

/** A value a sandboxed React component sends back (studio-component-set): a text (at most 2000 characters), a finite
 * number or a yes/no; anything else (objects, arrays, functions, NaN…) is ignored (undefined). */
export function sandboxValue(value: unknown): string | number | boolean | undefined {
  if (typeof value === 'string') return value.slice(0, 2000);
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'boolean') return value;
  return undefined;
}

// ---- Settings and rendering ----------------------------------------------------------------------------------------
export const placeholders = (markup: string) => [...new Set([...markup.matchAll(/\{\{\s*([a-zA-Z][a-zA-Z0-9]*)\s*\}\}/g)].map(match => match[1]))];

/** A setting's value as text for the markup: colours resolve theme tokens through the CSS variables every target sets. */
export function settingText(setting: CustomSetting | undefined, value: unknown): string {
  if (value === undefined || value === null) return '';
  if (setting?.type === 'colour') {
    const text = String(value);
    if ((THEME_TOKENS as readonly string[]).includes(text)) return `var(--studio-${text})`;
    return HEX.test(text) ? text : '';
  }
  if (setting?.type === 'boolean') return value === true || value === 'true' ? 'true' : 'false';
  return String(value);
}

/** The package's markup with values in place (escaped), sanitised again so a value can never add markup, inside a
 * box that keeps it contained (CUSTOM_FRAME_STYLE): every target draws templates through this function. */
export function renderCustom(pkg: Pick<CustomPackage, 'markup' | 'settings'>, values: Record<string, unknown>): string {
  const byKey = new Map(pkg.settings.map(setting => [setting.key, setting]));
  // Sanitised before the values go in as well: a placeholder inside src/href is dropped while it can still be seen
  // (once filled, a case value inside an address looks like any other address).
  const filled = sanitizeMarkup(pkg.markup).replace(/\{\{\s*([a-zA-Z][a-zA-Z0-9]*)\s*\}\}/g, (_, key: string) => escapeAttr(settingText(byKey.get(key), values[key] ?? byKey.get(key)?.default)));
  return `<div class="studio-custom-frame" style="${CUSTOM_FRAME_STYLE}">${sanitizeMarkup(filled)}</div>`;
}

/** CSS variables for the theme tokens a template refers to (--studio-primary …), from the design's colours. */
export const themeStyle = (colors: Record<string, string>): Record<string, string> => Object.fromEntries(THEME_TOKENS.filter(token => HEX.test(colors[token] ?? '')).map(token => [`--studio-${token}`, colors[token]]));
export const themeVariables = (colors: Record<string, string>) => THEME_TOKENS.filter(token => HEX.test(colors[token] ?? '')).map(token => `--studio-${token}: ${colors[token]};`).join(' ');

/** A saved plan: its brief and states (values only for the package's settings, as text, number or yes/no). */
export function parsePlan(value: unknown, settings: readonly Pick<CustomSetting, 'key'>[]): { plan?: CustomPlan } {
  const raw = value as { brief?: unknown; states?: unknown } | undefined;
  if (!raw || typeof raw !== 'object' || typeof raw.brief !== 'string' || !raw.brief.trim()) return {};
  const keys = new Set(settings.map(setting => setting.key));
  const states = (Array.isArray(raw.states) ? raw.states : []).slice(0, 8 /* PLAN_STATES_MAX: every approved state is kept */).flatMap(state => {
    const item = state as { name?: unknown; shows?: unknown; values?: unknown; readOnly?: unknown } | null;
    if (!item || typeof item.name !== 'string' || !item.name.trim()) return [];
    const values = Object.fromEntries(Object.entries(item.values && typeof item.values === 'object' ? item.values as Record<string, unknown> : {})
      .filter((entry): entry is [string, string | number | boolean] => keys.has(entry[0]) && (typeof entry[1] === 'string' || typeof entry[1] === 'boolean' || (typeof entry[1] === 'number' && Number.isFinite(entry[1]))))
      .map(([key, entry]) => [key, typeof entry === 'string' ? entry.slice(0, 2000) : entry]));
    return [{ name: item.name.trim().slice(0, 60), shows: typeof item.shows === 'string' ? item.shows.slice(0, 300) : '', values, ...(item.readOnly === true ? { readOnly: true } : {}) }];
  });
  return { plan: { brief: raw.brief.slice(0, BRIEF_MAX), states } };
}

function parseFindings(value: unknown): { findings?: CustomFinding[] } {
  if (!Array.isArray(value)) return {};
  const text = (entry: unknown, max: number) => typeof entry === 'string' ? entry.slice(0, max) : '';
  const findings = value.slice(0, 20).flatMap(finding => {
    const item = finding as Record<string, unknown> | null;
    if (!item || !['blocker', 'major', 'minor'].includes(item.severity as string) || typeof item.what !== 'string') return [];
    return [{ severity: item.severity as CustomFinding['severity'], id: text(item.id, 8), where: text(item.where, 200), what: text(item.what, 500), fix: text(item.fix, 500) }];
  });
  return { findings };
}

// ---- Parsing ------------------------------------------------------------------------------------------------------
const SETTING_TYPES = ['text', 'number', 'boolean', 'colour', 'select', 'property'];
/** A setting's default when the package gives none of the right kind. */
function fallbackFor(type: SettingType, choices: string[] | undefined): string | number | boolean {
  switch (type) {
    case 'number': return 0;
    case 'boolean': return false;
    case 'colour': return 'primary';
    case 'select': return choices?.[0] ?? '';
    default: return '';
  }
}
function parseSetting(entry: unknown): CustomSetting {
  const setting = entry as Record<string, unknown>;
  if (!setting || typeof setting.key !== 'string' || !KEY.test(setting.key)) throw new Error('A setting key must be a short camelCase word.');
  const type = SETTING_TYPES.includes(setting.type as string) ? setting.type as SettingType : 'text';
  const choices = type === 'select' && Array.isArray(setting.choices) ? setting.choices.filter((choice): choice is string => typeof choice === 'string').map(choice => choice.slice(0, 80)).slice(0, 30) : undefined;
  let def: string | number | boolean = ['string', 'number', 'boolean'].includes(typeof setting.default) ? setting.default as string | number | boolean : fallbackFor(type, choices);
  if (type === 'colour' && !((THEME_TOKENS as readonly string[]).includes(String(def)) || HEX.test(String(def)))) def = 'primary';
  if (type === 'property' && !/^[A-Za-z_][\w.]{0,120}$/.test(String(def).replace(/^\./, ''))) def = '';
  const label = typeof setting.label === 'string' && setting.label.trim() ? setting.label.trim().slice(0, 80) : setting.key;
  const pegaType = type === 'property' && PEGA_PROPERTY_TYPES.some(item => item.id === setting.pegaType) ? setting.pegaType as PegaPropertyType : undefined;
  return { key: setting.key, label, type, default: type === 'property' ? String(def).replace(/^\./, '') : def, ...(choices ? { choices } : {}), ...(pegaType ? { pegaType } : {}) } as CustomSetting;
}
/** Sample values: short camelCase keys with text, number or yes/no values. */
function parseSample(sample: unknown): Record<string, string | number | boolean> {
  if (!sample || typeof sample !== 'object') return {};
  return Object.fromEntries(Object.entries(sample as Record<string, unknown>)
    .filter(([key, entry]) => KEY.test(key) && ['string', 'number', 'boolean'].includes(typeof entry))
    .map(([key, entry]) => [key, typeof entry === 'string' ? entry.slice(0, 500) : entry as number | boolean]));
}
/** The package's own markup or code, checked for presence and size. */
function checkSource(raw: Record<string, unknown>, react: boolean): void {
  const source = react ? raw.code : raw.markup;
  const what = react ? 'code' : 'markup';
  if (typeof source !== 'string' || !source.trim()) throw new Error(react ? 'The React component has no code.' : 'The component has no markup.');
  if (source.length > MAX_MARKUP) throw new Error(`The ${what} is too large (over ${MAX_MARKUP / 1000} KB).`);
}
export function parseCustom(value: unknown): CustomPackage {
  const raw = value as Record<string, unknown>;
  if (!raw || typeof raw !== 'object' || raw.format !== CUSTOM_FORMAT) throw new Error('This is not a Formfetti component package.');
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 80) : '';
  if (!name) throw new Error('The component needs a name.');
  const react = raw.kind === 'react';
  checkSource(raw, react);
  const settings = (Array.isArray(raw.settings) ? raw.settings : []).slice(0, 40).map(parseSetting);
  if (new Set(settings.map(setting => setting.key)).size !== settings.length) throw new Error('Two settings share a key.');
  const sample = parseSample(raw.sample);
  return {
    format: CUSTOM_FORMAT, id: typeof raw.id === 'string' && /^[\w-]{8,64}$/.test(raw.id) ? raw.id : crypto.randomUUID(),
    name, description: typeof raw.description === 'string' ? fitText(raw.description, DESCRIPTION_MAX) : '', kind: react ? 'react' : 'template',
    markup: react ? '' : raw.markup as string, ...(react ? { code: raw.code as string } : {}), settings, sample,
    version: Number.isInteger(raw.version) && (raw.version as number) > 0 ? raw.version as number : 1,
    ...(typeof raw.author === 'string' ? { author: raw.author.slice(0, 120) } : {}),
    source: ['import', 'editor', 'ai'].includes(raw.source as string) ? raw.source as CustomPackage['source'] : 'import',
    ...(['pega', 'apps', 'needs-changes'].includes(raw.badge as string) ? { badge: raw.badge as Badge } : {}),
    ...(typeof raw.review === 'string' ? { review: raw.review.slice(0, 6000) } : {}),
    ...parsePlan(raw.plan, settings),
    ...parseFindings(raw.findings),
    status: ['draft', 'submitted', 'approved', 'rejected'].includes(raw.status as string) ? raw.status as CustomPackage['status'] : 'draft',
    ...(typeof raw.note === 'string' ? { note: raw.note.slice(0, 1000) } : {}),
  };
}

/** A plain HTML or SVG file becomes a draft package (settings are added in the editor or by the conversion). */
export function packageFromFile(name: string, text: string): CustomPackage {
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) return { ...parseCustom(JSON.parse(trimmed)), status: 'draft' };
  return parseCustom({ format: CUSTOM_FORMAT, name: name.replace(/\.(html?|svg)$/i, '') || 'Imported component', markup: trimmed, settings: [], source: 'import' });
}

// ---- Checks ------------------------------------------------------------------------------------------------------
const NAMED = /\b(red|blue|green|yellow|orange|purple|pink|black|white|gray|grey|navy|teal|maroon|olive|lime|aqua|fuchsia|silver|gold|crimson|coral|salmon|indigo|violet|tomato|orchid)\b/i;
const COLOUR_LITERAL = /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)/gi;
const hexOf = (literal: string): string | null => {
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(literal);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toLowerCase();
  if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(literal)) return literal.slice(0, 7).toLowerCase();
  const rgb = /^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/i.exec(literal);
  return rgb ? `#${[rgb[1], rgb[2], rgb[3]].map(part => Math.min(255, Number(part)).toString(16).padStart(2, '0')).join('')}` : null;
};
const distance = (a: string, b: string) => { const p = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16)); const [x, y] = [p(a), p(b)]; return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
/** The theme token nearest to a fixed colour (the suggestion of the conversion step). */
export function nearestToken(hex: string, colors: Record<string, string>): string {
  return THEME_TOKENS.filter(token => HEX.test(colors[token] ?? '')).sort((a, b) => distance(hex, colors[a]) - distance(hex, colors[b]))[0] ?? 'primary';
}

/** The import line of the props type every React component may use (shipped next to it). */
export const REACT_CONTRACT = `export interface StudioComponentProps {
  /** The values designers set in Properties (by setting key). */
  settings: Record<string, string | number | boolean>;
  /** The bound Pega property's value (the first "Pega property" setting), if any. */
  value?: unknown;
  /** Writes the bound property (published templates: updateFieldValue). */
  set?: (next: unknown) => void;
  /** Every "Pega property" setting's value from the case, by setting key (read-only; value and set are the first one's). */
  values?: Record<string, unknown>;
  /** The design's theme colours (hex), also available as CSS variables var(--studio-primary) …. */
  theme: Record<string, string>;
}
`;
/** What React component code may not use: network, storage, other windows, raw HTML, code generation.
 * This is LINT, not a security control: a regex list cannot stop code that wants to hide (globalThis['fe'+'tch'],
 * string building, aliases). What keeps React code in check is the sandboxed iframe in the studio (no network, own
 * origin), the owner's review before approval, and the approval being looked up in the library by exact code
 * (component-library.ts libraryApproved), never taken from a design file. */
const FORBIDDEN: [RegExp, string][] = [
  [/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/, 'network access (fetch, XMLHttpRequest, WebSocket…)'],
  [/\beval\s*\(|new\s+Function|\bFunction\s*\(|setTimeout\s*\(\s*['"`]|setInterval\s*\(\s*['"`]/, 'code generation (eval, new Function, string timers)'],
  [/document\.cookie|localStorage|sessionStorage|indexedDB|caches\./, 'browser storage or cookies'],
  [/window\.open|\blocation\s*[.=]|\bopener\b|\bparent\.|\btop\.|postMessage|importScripts/, 'other windows or navigation'],
  [/dangerously\w*InnerHTML|innerHTML|outerHTML|insertAdjacentHTML|document\.write/, 'raw HTML (React\'s dangerously…InnerHTML, innerHTML…)'],
  [/\bimport\s*\(|\brequire\s*\(/, 'dynamic imports or require'],
  // A component gets its values through its props; Pega's own page objects reach every data page and the whole case.
  [/\bPCore\b|\bgetPConnect\b|\bpConn(ect)?\b/, "Pega's page objects (PCore, getPConnect): use value, values and set"],
  // Pega's pega-dx-component-builder skill (constellation-ui-gallery): no direct DOM work; React state and refs instead.
  [/document\.(querySelector|getElementBy|getElementsBy|createElement|body\b|documentElement)/, 'direct DOM access (document.querySelector, createElement…): use React state and refs'],
];

/** Pega's AI component kit refuses secrets and environment addresses in component code (check-component.mjs,
 * @pega/custom-dx-components 26.1.12); the same patterns, so a component never carries a server or a credential. */
const SECRETS: [RegExp, string][] = [
  [/client[_-]?secret\s*[:=]\s*['"][^'"]+['"]/i, 'a client secret'],
  [/(password|passwd)\s*[:=]\s*['"][^'"]+['"]/i, 'a password'],
  [/bearer\s+[a-z0-9._-]{16,}/i, 'a bearer token'],
  [/(api[_-]?key|access[_-]?token)\s*[:=]\s*['"][^'"]{8,}['"]/i, 'an API key or token'],
  [/https?:\/\/[^\s'"]*\.(pegalabs|pega|pegace)\.[a-z.]+\/prweb/i, 'a Pega server address'],
];
export function secretCheck(text: string): CustomCheck {
  const found = SECRETS.filter(([pattern]) => pattern.test(text)).map(([, label]) => label);
  return { id: 'secrets', ok: !found.length, severity: 'error', message: found.length ? `Contains ${found.join(', ')}: components must not carry credentials or a server address (Pega's component kit refuses them).` : 'No credentials or server addresses.' };
}

/** Static checks of a React component (the sandbox run and Pega's builder come on top). */
function checkReact(pkg: CustomPackage, colors: Record<string, string>): CustomCheck[] {
  const checks: CustomCheck[] = [];
  const source = pkg.code ?? '';
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  // import … from, bare import, and re-exports (export … from) all load a module.
  const imports = [...code.matchAll(/^\s*import\s+(?:type\s+)?[^'"]*?from\s+['"]([^'"]+)['"]|^\s*import\s+['"]([^'"]+)['"]|\bexport\s+(?:type\s+)?[^'";]*?\bfrom\s+['"]([^'"]+)['"]/gm)].map(match => match[1] ?? match[2] ?? match[3]);
  // Webpack loader syntax ("raw-loader!./x", "!!…") and anything but react itself are refused; the props type comes
  // from './studio-component' and may only be imported, never re-exported.
  const reexports = [...code.matchAll(/\bexport\s+(?:type\s+)?[^'";]*?\bfrom\s+['"]([^'"]+)['"]/g)].map(match => match[1]);
  const outside = [...imports.filter(name => name.includes('!') || (name !== 'react' && name !== 'styled-components' && name !== './studio-component')), ...reexports.filter(name => name !== 'react')];
  checks.push({ id: 'imports', ok: !outside.length, severity: 'error', message: outside.length ? `Only 'react' and 'styled-components' may be imported (Pega builds with React 18); found ${[...new Set(outside)].join(', ')}.` : 'Imports only react and styled-components.' });
  const found = FORBIDDEN.filter(([pattern]) => pattern.test(code)).map(([, label]) => label);
  // Pega's component rules (and its strict content security policy) allow no inline styles: style with styled-components.
  const inline = /\bstyle=\{\{/.test(code);
  checks.push({ id: 'inline-styles', ok: !inline, severity: 'error', message: inline ? "Inline styles (a style object on an element): Pega's component rules refuse them. Style with styled-components (import styled from 'styled-components')." : 'No inline styles.' });
  checks.push({ id: 'apis', ok: !found.length, severity: 'error', message: found.length ? `Not allowed in components: ${found.join('; ')}.` : 'No network, storage, other windows, raw HTML, code generation or direct DOM access.' });
  const hasDefault = /export\s+default\s+(function|\(|[A-Za-z_$])/.test(code);
  checks.push({ id: 'default', ok: hasDefault, severity: 'error', message: hasDefault ? 'Exports a default component.' : 'Export the component as `export default function Component(props)`.' });
  checks.push({ id: 'size', ok: source.length <= MAX_MARKUP, severity: 'error', message: source.length <= MAX_MARKUP ? `Size ${Math.round(source.length / 100) / 10} KB.` : 'Too large.' });
  checks.push(secretCheck(`${source}\n${JSON.stringify(pkg.sample ?? {})}`));
  const literals = [...new Set(code.match(COLOUR_LITERAL) ?? [])].filter(literal => hexOf(literal));
  for (const literal of literals) {
    const token = nearestToken(hexOf(literal)!, colors);
    checks.push({ id: `colour-${literal}`, ok: false, severity: 'error', message: `Fixed colour ${literal}: use the theme (var(--studio-${token}) or theme['${token}']).`, fix: { label: `Use the theme's ${token}`, from: literal, to: `var(--studio-${token})` } });
  }
  if (/fontFamily|font-family/.test(code)) checks.push({ id: 'font', ok: false, severity: 'error', message: 'A fixed font: components take the design\'s font. Remove fontFamily.' });
  if (!literals.length && !/fontFamily|font-family/.test(code)) checks.push({ id: 'theme', ok: true, severity: 'error', message: 'Follows the theme: no fixed colours or fonts.' });
  if (/<img\b(?![^>]*\balt=)/.test(code)) checks.push({ id: 'alt', ok: false, severity: 'error', message: 'An image without alternative text (alt).' });
  if (/onClick=/.test(code) && /<(div|span)\b[^>]*onClick=/.test(code) && !/role=|<button/.test(code)) checks.push({ id: 'keyboard', ok: false, severity: 'warning', message: 'A clickable div or span: use a <button> so keyboards and screen readers can use it.' });
  // The first Pega property setting reaches the code as value / set, so it counts as read when the code uses those; the
  // others are read as values.<key> (matched by the key below).
  const bound = pkg.settings.find(setting => setting.type === 'property');
  const usesValue = /\b(value|set)\b/.test(code);
  const missing = pkg.settings.filter(setting => !(setting === bound && usesValue)).filter(setting => !new RegExp(`settings\\.${setting.key}\\b|settings\\[['"]${setting.key}['"]\\]|\\b${setting.key}\\b`).test(code)).map(setting => setting.key);
  checks.push({ id: 'settings', ok: !missing.length, severity: 'warning', message: missing.length ? `Settings the code does not read: ${missing.join(', ')}.` : `${pkg.settings.length} setting${pkg.settings.length === 1 ? '' : 's'}, all used.` });
  return checks;
}

/** Studio checks of a package: they decide the badge (the AI review only explains). */
export function checkCustom(pkg: CustomPackage, colors: Record<string, string>): { checks: CustomCheck[]; badge: Badge } {
  if (pkg.kind === 'react') {
    const checks = checkReact(pkg, colors);
    return { checks, badge: checks.some(check => !check.ok && check.severity === 'error') ? 'needs-changes' : 'pega' };
  }
  const checks: CustomCheck[] = [];
  const add = (check: CustomCheck) => checks.push(check);
  const { html: clean, removed } = sanitizeReport(pkg.markup);
  // 1. Safety: nothing in the markup may need removing (scripts, handlers, frames, unsafe styles or addresses…).
  add({ id: 'safe', ok: !removed.length, severity: 'error', message: removed.length ? `Not allowed, removed when drawn: ${[...new Set(removed)].slice(0, 6).join(', ')}.` : 'Safe markup: only allowed elements, attributes and styles.', ...(removed.length ? { fix: { label: 'Keep only the safe markup', from: pkg.markup, to: clean } } : {}) });
  // Outside addresses (F5): an image from another site is fetched whenever the part is drawn, and a {{setting}} in an
  // address would send the bound case value along; both are removed when drawn, said here in plain words.
  const addresses = removed.filter(item => /^(src|href)=/.test(item));
  if (addresses.length) add({ id: 'addresses', ok: false, severity: 'error', message: `Outside or filled-in addresses are not allowed: images must be data: images (embedded), links https or #anchor on <a> only, and never a {{setting}} inside src/href (it would send case values to another site). Found: ${[...new Set(addresses)].slice(0, 4).join(', ')}.` });
  add({ id: 'size', ok: pkg.markup.length <= MAX_MARKUP, severity: 'error', message: pkg.markup.length <= MAX_MARKUP ? `Size ${Math.round(pkg.markup.length / 100) / 10} KB.` : 'Too large.' });
  add(secretCheck(`${pkg.markup}\n${JSON.stringify(pkg.sample ?? {})}`));
  // 2. Placeholders and settings agree.
  const used = placeholders(pkg.markup);
  const declared = new Set(pkg.settings.map(setting => setting.key));
  const missing = used.filter(key => !declared.has(key));
  add({ id: 'settings', ok: !missing.length, severity: 'error', message: missing.length ? `Placeholders without a setting: ${missing.map(key => `{{${key}}}`).join(', ')}.` : `${pkg.settings.length} setting${pkg.settings.length === 1 ? '' : 's'}, all placeholders declared.` });
  // 3. Theme rule: no fixed colours or fonts in the markup (they become settings or theme tokens).
  const literals = [...new Set(pkg.markup.match(COLOUR_LITERAL) ?? [])].filter(literal => hexOf(literal));
  for (const literal of literals) {
    const token = nearestToken(hexOf(literal)!, colors);
    add({ id: `colour-${literal}`, ok: false, severity: 'error', message: `Fixed colour ${literal}: the component would not follow the design's theme. Suggested theme colour: ${token}.`, fix: { label: `Use the theme's ${token}`, from: literal, to: `var(--studio-${token})` } });
  }
  // Only where a colour can stand: "Gold members" in a title or a label is a word.
  const named = NAMED.exec(pkg.markup.replace(/\{\{[^}]*\}\}/g, '').replace(/>[^<]*</g, '><').replace(/([\w:-]+)\s*=\s*("[^"]*"|'[^']*')/g, (all, name: string) => /^(style|fill|stroke|color|bgcolor|stop-color|flood-color|lighting-color)$/i.test(name) ? all : ''));
  if (named) add({ id: 'colour-named', ok: false, severity: 'error', message: `Colour name "${named[1]}" in the markup: use a theme colour (var(--studio-primary) …) or a colour setting.` });
  if (/font-family\s*:/i.test(pkg.markup)) add({ id: 'font', ok: false, severity: 'error', message: 'A fixed font: components take the design\'s font. Remove font-family.', fix: { label: 'Remove the fixed font', from: (/font-family\s*:[^;"']*;?/i.exec(pkg.markup) ?? [''])[0], to: '' } });
  if (!literals.length && !named && !/font-family\s*:/i.test(pkg.markup)) add({ id: 'theme', ok: true, severity: 'error', message: 'Follows the theme: no fixed colours or fonts.' });
  // 4. Accessibility basics.
  const images = clean.match(/<img\b[^>]*>/g) ?? [];
  const noAlt = images.filter(image => !/\balt="/.test(image)).length;
  if (images.length) add({ id: 'alt', ok: !noAlt, severity: 'error', message: noAlt ? `${noAlt} image${noAlt === 1 ? '' : 's'} without alternative text (alt).` : 'Images have alternative text.' });
  const svgs = clean.match(/<svg\b[^>]*>/g) ?? [];
  const unlabelled = svgs.filter(svg => !/aria-label="|aria-hidden="true"|role="presentation"/.test(svg) && !/<title>/.test(clean)).length;
  if (svgs.length) add({ id: 'svg-label', ok: !unlabelled, severity: 'warning', message: unlabelled ? 'A drawing (svg) has no label: add aria-label, a <title>, or aria-hidden="true" if it is decoration.' : 'Drawings are labelled or marked as decoration.' });
  if (!/[a-z]{2,}/i.test(clean.replace(/<[^>]+>/g, ' ')) && !/aria-label="/.test(clean)) add({ id: 'text', ok: false, severity: 'warning', message: 'No readable text or label: screen readers announce nothing.' });
  // 5. Renders its sample.
  let renders = true;
  try { renderCustom(pkg, pkg.sample); } catch { renders = false; }
  add({ id: 'render', ok: renders, severity: 'error', message: renders ? 'Renders with its sample values.' : 'Does not render with its sample values.' });
  const failed = checks.some(check => !check.ok && check.severity === 'error');
  // Templates draw the same safe markup in every target, Pega included, once every check passes.
  return { checks, badge: failed ? 'needs-changes' : 'pega' };
}

/** Applies a conversion fix (a fixed colour to its theme token, or the safe markup). */
export function applyFix(pkg: CustomPackage, fix: NonNullable<CustomCheck['fix']>): CustomPackage {
  if (pkg.kind === 'react') return { ...pkg, code: (pkg.code ?? '').split(fix.from).join(fix.to) };
  return { ...pkg, markup: fix.from === pkg.markup ? fix.to : pkg.markup.split(fix.from).join(fix.to) };
}

/** Values of a placed component: its own values over the package defaults. */
export const valuesOf = (pkg: CustomPackage, own: Record<string, unknown> | undefined) => Object.fromEntries(pkg.settings.map(setting => [setting.key, own?.[setting.key] ?? setting.default]));
/** A React component as the runner draws it in the studio's sandbox frame (pega-runner SandboxComponent): its code, plain
 *  settings, the case property each Pega property setting reads, sample values and the theme's hex colours. */
export interface RunnerReact { name: string; code: string; settings: Record<string, string | number | boolean>; properties: Record<string, string>; sample: Record<string, string | number | boolean>; theme: Record<string, string> }
export function runnerReact(pkg: CustomPackage, own: Record<string, unknown> | undefined, colors: Record<string, string>): RunnerReact {
  const values = valuesOf(pkg, own);
  const properties = Object.fromEntries(pkg.settings.filter(setting => setting.type === 'property' && values[setting.key]).map(setting => [setting.key, String(values[setting.key]).replace(/^\./, '')]));
  const settings = Object.fromEntries(Object.entries(values).filter((entry): entry is [string, string | number | boolean] => !(entry[0] in properties) && ['string', 'number', 'boolean'].includes(typeof entry[1])));
  return { name: pkg.name, code: pkg.code ?? '', settings, properties, sample: pkg.sample, theme: Object.fromEntries(Object.entries(colors).filter(([, value]) => HEX.test(value))) };
}
/** Values for a preview without a case: a Pega property setting shows its sample (else its default), not the path. */
export const previewValues = (pkg: CustomPackage, own: Record<string, unknown> | undefined) => Object.fromEntries(pkg.settings.map(setting => [setting.key, setting.type === 'property' ? pkg.sample[setting.key] ?? setting.default : own?.[setting.key] ?? setting.default]));
