// Scopes a stylesheet to one element, for the static (picture) parts of components published into Pega. They used to
// be documents in sandboxed frames (srcdoc), which Pega's strict content security policy does not allow; now they are
// drawn in the page, so their CSS (the studio's blueprint rules, the compiled Tailwind utilities) must touch nothing
// outside them, and must be flat enough for styled-components (createGlobalStyle) to inject with Pega's nonce:
//   - every selector gets the scope in front; :root, :host, html and body become the scope itself;
//   - @layer blocks are flattened (their order is kept), @layer/@import/@charset statements and @property rules are
//     dropped (Tailwind's fallbacks for them stay), @media/@supports/@container blocks are scoped inside;
//   - @keyframes and @font-face stay as they are; nested rules inside a rule (CSS nesting) stay relative to it.
// Used by the generator (src/studio.ts, for the blueprint rules) and by the bundler (bundle-template.mjs, for the
// Tailwind utilities); the online publisher ships it beside the bundler (scripts/build-hosted.mjs).

/** Splits on commas outside parentheses and brackets. */
function splitSelectors(text) {
  const out = [];
  let depth = 0, start = 0, quote = '';
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quote) { if (char === quote && text[index - 1] !== '\\') quote = ''; continue; }
    if (char === '"' || char === "'") quote = char;
    else if (char === '(' || char === '[') depth++;
    else if (char === ')' || char === ']') depth--;
    else if (char === ',' && depth === 0) { out.push(text.slice(start, index)); start = index + 1; }
  }
  out.push(text.slice(start));
  return out.map(part => part.trim()).filter(Boolean);
}

const ROOTS = /(^|[\s>+~(])(:root|:host|html|body)(?=$|[\s.:#[>+~,)])/g;
function scopeSelector(selector, scope) {
  if (ROOTS.test(selector)) {
    ROOTS.lastIndex = 0;
    // html body .x → scope .x (both roots collapse into the scope once)
    return selector.replace(ROOTS, `$1${scope}`).replace(new RegExp(`(${scope.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(\\s+\\1)+`, 'g'), '$1');
  }
  return `${scope} ${selector}`;
}

/** Reads the block that starts after `open` (the index of its "{"); returns its inside and the index after "}". */
function block(css, open) {
  let depth = 0, quote = '';
  for (let index = open; index < css.length; index++) {
    const char = css[index];
    if (quote) { if (char === quote && css[index - 1] !== '\\') quote = ''; continue; }
    if (char === '"' || char === "'") quote = char;
    else if (char === '{') depth++;
    else if (char === '}') { depth--; if (depth === 0) return { inner: css.slice(open + 1, index), end: index + 1 }; }
  }
  return { inner: css.slice(open + 1), end: css.length };
}

/** The stylesheet with every rule limited to `scope` (a selector such as `.studio-static`). */
export function scopeCss(css, scope) {
  const text = String(css ?? '').replace(/\/\*[\s\S]*?\*\//g, '');
  let out = '';
  let index = 0;
  while (index < text.length) {
    const next = text.slice(index).search(/[{;]/);
    if (next < 0) break;
    const at = index + next;
    const prelude = text.slice(index, at).trim();
    if (text[at] === ';') { index = at + 1; continue; } // @import, @charset, @layer a, b; and stray declarations
    const { inner, end } = block(text, at);
    index = end;
    if (!prelude) continue;
    const name = prelude.startsWith('@') ? prelude.slice(1).split(/[\s({]/)[0].toLowerCase() : '';
    if (name === 'layer') out += scopeCss(inner, scope);
    else if (name === 'property') continue;
    // styled-components 5 (Pega's portal) cannot write @container and drops the rule after it: @supports keeps that inside.
    else if (name === 'container') out += `@supports (container-type:inline-size){${prelude}{${scopeCss(inner, scope)}}}`;
    else if (name === 'media' || name === 'supports' || name === 'scope') out += `${prelude}{${scopeCss(inner, scope)}}`;
    else if (name) out += `${prelude}{${inner}}`; // @keyframes, @font-face, @page …: global by nature
    else out += `${splitSelectors(prelude).map(selector => scopeSelector(selector, scope)).join(',')}{${inner}}`;
  }
  return out;
}
