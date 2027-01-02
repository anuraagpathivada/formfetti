// Static (picture) parts of components published into Pega, drawn in the page instead of sandboxed frames (product
// direction step 2: Pega's strict content security policy allows no srcdoc frames, no style attributes, no raw HTML).
//   - The generator keeps each part as markup plus CSS scoped to that part (staticPart); style="" attributes become
//     data-sb hashes with matching rules, so the markup carries no inline style.
//   - The template ships the parts as data (static-markup.ts) and draws them with static-render.tsx: the markup becomes
//     React elements (never innerHTML), text and labels go through Pega's localization, links and pictures keep only
//     safe addresses, and controls stay inert (a disabled fieldset, default values only). Scripts, styles and event
//     handlers are dropped.
//   - CSS reaches the page through styled-components (createGlobalStyle), which uses Pega's nonce. The bundler adds the
//     compiled Tailwind utilities, scoped to .studio-static (pega-runner/scripts/bundle-template.mjs).
import { scopeCss } from '../pega-runner/scripts/static-css.mjs';

export interface StaticPart { html: string; css: string }

/** Every static part's element carries this class; the compiled utilities are scoped to it. */
export const STATIC_SCOPE = '.studio-static';
/** One part's own rules (its theme colours, fonts, layout) are scoped to it alone. */
export const partScope = (id: string) => `${STATIC_SCOPE}[data-static="${id.replace(/[^A-Za-z0-9_-]/g, '')}"]`;

const hash = (text: string) => {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) { value ^= text.charCodeAt(index); value = Math.imul(value, 0x01000193); }
  return (value >>> 0).toString(36);
};
const unescape = (text: string) => text.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** The markup without style attributes (each becomes data-sb="<hash>"), and the rules that replace them. */
export function withoutStyleAttributes(html: string): { html: string; css: string } {
  const rules = new Map<string, string>();
  const out = html.replace(/\sstyle=(?:"([^"]*)"|'([^']*)')/g, (_match, double?: string, single?: string) => {
    const declarations = unescape(double ?? single ?? '').trim();
    if (!declarations) return '';
    const name = hash(declarations);
    rules.set(name, declarations);
    return ` data-sb="${name}"`;
  });
  return { html: out, css: [...rules].map(([name, declarations]) => `[data-sb="${name}"]{${declarations}}`).join('') };
}

/** A static part: the markup's own <style> blocks join `css` (which may use :root/body for the part itself), style
 * attributes become rules, and every rule is scoped to this part. */
export function staticPart(id: string, markup: string, css: string): StaticPart {
  const styles: string[] = [];
  const withoutStyles = markup.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (_match, rules: string) => { styles.push(rules); return ''; });
  const plain = withoutStyleAttributes(withoutStyles.replace(/<script\b[\s\S]*?<\/script>/gi, '').trim());
  return { html: plain.html, css: scopeCss(`${css}${styles.join('')}${plain.css}`, partScope(id)) };
}

/** static-markup.ts: the parts, and the compiled utilities (empty until the bundler fills them in). */
export function staticMarkupFile(parts: Record<string, StaticPart>, utilities = ''): string {
  return `// Static parts drawn by static-render.tsx (Formfetti). The bundler fills in STATIC_UTILITIES.
export interface StaticMarkupPart { html: string; css: string }
const parts: Record<string, StaticMarkupPart> = ${JSON.stringify(parts).replace(/</g, '\\u003c')};
export const STATIC_UTILITIES = ${JSON.stringify(utilities).replace(/</g, '\\u003c')};
export default parts;
`;
}

/** static-render.tsx: lint-clean for Pega's publish lint (generated code must pass as it is). */
export const STATIC_RENDER_TSX = `import { createElement, Fragment, useMemo } from 'react';
import type { ReactNode } from 'react';
import { createGlobalStyle } from 'styled-components';
import parts, { STATIC_UTILITIES } from './static-markup';

// Static parts of this component (Formfetti): markup drawn as React elements, never as raw HTML, with CSS
// injected through styled-components (Pega's nonce), so they work under Pega's strict content security policy.
const StaticStyles = createGlobalStyle<{ $css: string }>\`
  \${({ $css }) => $css}
\`;

const NAMES: Record<string, string> = {
  class: 'className', for: 'htmlFor', tabindex: 'tabIndex', readonly: 'readOnly', colspan: 'colSpan', rowspan: 'rowSpan',
  maxlength: 'maxLength', minlength: 'minLength', autocomplete: 'autoComplete', srcset: 'srcSet', datetime: 'dateTime',
  inputmode: 'inputMode', 'xlink:href': 'xlinkHref', 'xml:space': 'xmlSpace', crossorigin: 'crossOrigin'
};
const BOOLEAN = new Set(['disabled', 'hidden', 'readonly', 'required', 'multiple', 'open', 'checked', 'selected', 'novalidate']);
const TRANSLATED = new Set(['aria-label', 'title', 'alt', 'placeholder']);
const ADDRESSES = new Set(['href', 'src', 'xlink:href', 'poster']);
const TABLE_PARTS = new Set(['table', 'thead', 'tbody', 'tfoot', 'tr', 'colgroup', 'select', 'ul', 'ol', 'dl']);

const propName = (name: string): string => {
  if (NAMES[name]) return NAMES[name];
  if (name.startsWith('data-') || name.startsWith('aria-')) return name;
  return name.replace(/[-:]([a-z])/g, (_match: string, letter: string) => letter.toUpperCase());
};
/** Links and pictures keep only addresses that cannot run anything. */
const safeAddress = (value: string): boolean => /^(https:|mailto:|tel:|#|data:image\\/(png|jpeg|webp|gif);)/i.test(value.trim());
const words = (text: string): boolean => /[A-Za-z]/.test(text);

/** A style attribute as a style object, applied through the DOM's style API (allowed by a strict policy). */
function styleObject(text: string): Record<string, string> {
  const style: Record<string, string> = {};
  text.split(';').forEach(declaration => {
    const at = declaration.indexOf(':');
    if (at < 1) return;
    const name = declaration.slice(0, at).trim();
    const value = declaration.slice(at + 1).trim();
    if (!name || !value || /url\\(|expression\\(/i.test(value)) return;
    style[name.startsWith('--') ? name : name.replace(/-([a-z])/g, (_match: string, letter: string) => letter.toUpperCase())] = value;
  });
  return style;
}

function propsOf(element: Element, t: (text: string) => string, inlineStyles: boolean): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  Array.from(element.attributes).forEach(({ name, value }) => {
    if (name === 'style' || name === 'data-studio-style') { if (inlineStyles) props.style = styleObject(value); return; }
    if (name === 'xmlns' || name.startsWith('on')) return;
    if (ADDRESSES.has(name) && !safeAddress(value)) return;
    if (BOOLEAN.has(name)) { props[propName(name)] = true; return; }
    props[propName(name)] = TRANSLATED.has(name) && words(value) ? t(value) : value;
  });
  // Controls in a picture show their sample state without React controlling them.
  if ('checked' in props) { props.defaultChecked = props.checked; delete props.checked; }
  if ('selected' in props) delete props.selected;
  if ('value' in props && element.localName !== 'option' && element.localName !== 'button') { props.defaultValue = props.value; delete props.value; }
  // An outside link opens in a new tab without access to the page; an in-page anchor (#tpl-…) stays in the page.
  if (element.localName === 'a' && typeof props.href === 'string' && !props.href.startsWith('#')) { props.target = '_blank'; props.rel = 'noreferrer noopener'; }
  return props;
}

function toNode(node: ChildNode, parent: string, t: (text: string) => string, inlineStyles: boolean): ReactNode {
  if (node.nodeType === 3) {
    const text = node.nodeValue ?? '';
    const word = text.trim();
    if (!word) return TABLE_PARTS.has(parent) ? null : text;
    return words(word) ? text.replace(word, t(word)) : text;
  }
  if (node.nodeType !== 1) return null;
  const element = node as Element;
  const tag = element.localName;
  if (tag === 'script' || tag === 'style' || tag === 'iframe' || tag === 'object' || tag === 'embed') return null;
  const children = Array.from(element.childNodes).map(child => toNode(child, tag, t, inlineStyles)).filter(child => child !== null);
  return createElement(tag, propsOf(element, t, inlineStyles), ...children);
}

/** The markup as React elements (never innerHTML). Static parts carry no style attributes (the generator turned them
 * into rules); markup made at run time (your own template components, the gauge) keeps them as style objects, which the
 * DOM's style API applies (a strict policy blocks style attributes, not that API). */
export function markupElements(html: string, t: (text: string) => string, inlineStyles = false): ReactNode {
  if (typeof DOMParser === 'undefined') return null;
  // Style attributes are renamed before parsing: a strict policy reports them even in a document that is never shown.
  const doc = new DOMParser().parseFromString(html.replace(/(<[^>]*?\\s)style=/gi, '$1data-studio-style='), 'text/html');
  const nodes = Array.from(doc.body.childNodes).map(node => toNode(node, 'body', t, inlineStyles)).filter(node => node !== null);
  return createElement(Fragment, null, ...nodes);
}

/** One static part of the design, drawn as designed. \`fill\` draws part of it again at run time (a chart whose values
 * come from the case: chart-renderer.ts); what it adds may carry style attributes, applied through the DOM's style API. */
export function StaticPart({ id, label, t, fill }: { id: string; label: string; t: (text: string) => string; fill?: (html: string) => string }) {
  const part = parts[id];
  let html = part ? part.html : '';
  // A run-time drawing that fails keeps the designed picture: one part must never break Pega's step (review 2026-12-21).
  if (html && fill) { try { html = fill(html); } catch { /* keep the picture */ } }
  const drawn = useMemo(() => (html ? markupElements(html, t, Boolean(fill)) : null), [html, t, fill]);
  if (!part) return null;
  return (
    <div className='studio-static' data-static={id} role='group' aria-label={t(label)}>
      <StaticStyles $css={part.css} />
      {drawn}
    </div>
  );
}

/** The compiled utilities every static part uses: once per component. */
export function StaticUtilities() {
  return STATIC_UTILITIES ? <StaticStyles $css={STATIC_UTILITIES} /> : null;
}
`;
