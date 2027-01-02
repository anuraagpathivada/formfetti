// The prototype viewer and its data format, without studio code: the viewer page (prototype.html) loads only this.
// See src/prototype.ts for how screens are built and shared.

export const PROTOTYPE_VERSION = 1;
export interface PrototypeScreen { id: string; title: string; stage: string; html: string }
/** css: the studio's own stylesheet (Tailwind utilities rich components use), shared by every screen. */
export interface PrototypeData { version: 1; name: string; created: string; screens: PrototypeScreen[]; css?: string }

export const MAX_SCREENS = 60;
const clean = (text: unknown, max: number) => typeof text === 'string' ? text.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '';

/**
 * Screen HTML written again from an allow-list (a sanitiser, not a filter): only known elements and attributes survive,
 * everything else is dropped. No scripts, event handlers, frames, forms, objects, <base>, <meta> (only charset and
 * viewport are written back), no <link> except a Google Fonts stylesheet, URLs only https:, in-page anchors or
 * data:image (png/jpeg/webp/gif), styles cleaned like cleanCss. Text is escaped. Self-contained on purpose (no
 * outside names): the downloaded prototype inlines it with Function.prototype.toString, like mountPrototype.
 */
export function cleanScreenHtml(html: string): string {
  const ELEMENTS = new Set(('html head body title style link meta main header footer nav aside section article div span p a h1 h2 h3 h4 h5 h6 strong b em i u s small mark '
    + 'code kbd pre blockquote q abbr time sub sup br hr ul ol li dl dt dd figure figcaption img picture video audio source track table caption thead tbody tfoot tr th td colgroup col '
    + 'label input textarea select option optgroup button fieldset legend progress meter output details summary dialog '
    + 'svg g path circle ellipse rect line polyline polygon text tspan defs lineargradient radialgradient stop clippath mask use symbol title desc pattern').split(' '));
  const VOID = new Set('br hr img input source track col meta link'.split(' '));
  const SVG = new Set('svg g path circle ellipse rect line polyline polygon text tspan defs lineargradient radialgradient stop clippath mask use symbol desc pattern'.split(' '));
  // Content of these is dropped together with the element.
  const DROP = new Set('script iframe frame frameset object embed applet portal template noscript noembed noframes xmp plaintext math foreignobject'.split(' '));
  // <form> itself is dropped (not in ELEMENTS) but its fields stay: screens are never submitted anywhere.
  const ATTRS = new Set(('class id style title role lang dir tabindex hidden alt src href type value placeholder name for checked disabled readonly selected multiple '
    + 'required rows cols min max low high optimum step maxlength minlength size width height colspan rowspan headers scope span open datetime cite label start reversed '
    + 'loading decoding controls muted loop playsinline poster preload kind srclang srcset sizes rel charset content target '
    + 'viewbox xmlns fill stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset stroke-opacity fill-opacity fill-rule clip-rule opacity transform '
    + 'd cx cy r rx ry x y x1 y1 x2 y2 dx dy points offset stop-color stop-opacity gradientunits gradienttransform patternunits text-anchor dominant-baseline font-size font-weight '
    + 'preserveaspectratio clip-path mask focusable pathlength').split(' '));
  const SAFE_URL = /^(?:https:\/\/[^\s"'<>]*|#[\w-]*|data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/=\s]+)$/i;
  const FONT_CSS = /^https:\/\/fonts\.googleapis\.com\/css2?\?[^\s"'<>]*$/;
  // Function names and at-rule names written with CSS escapes (`\75 rl(` is url(, `@\69mport` is @import) slip past the
  // patterns below (review Info): no real stylesheet escapes them, so they are made harmless first. Escapes elsewhere
  // (Tailwind's selectors, `.md\:flex`) are left alone.
  const ESC = String.raw`\\(?:[0-9a-f]{1,6}[ \t\n\r\f]?|[^\n\r\f0-9a-f])`;
  const escapedNames = (text: string) => text
    .replace(new RegExp(String.raw`(?:[\w-]|${ESC})*${ESC}(?:[\w-]|${ESC})*\(`, 'gi'), 'invalid(')
    .replace(new RegExp(String.raw`(?<!\\)@(?:[\w-]|${ESC})*${ESC}(?:[\w-]|${ESC})*`, 'gi'), '@invalid-rule');
  const css = (text: string) => escapedNames(text).replace(/<\/?\s*style/gi, '').replace(/<\s*\/?\s*script/gi, '').replace(/@import[^;]*;?/gi, '').replace(/expression\s*\(/gi, '(')
    .replace(/behavior\s*:/gi, 'x:')
    .replace(/url\(\s*(['"]?)(?!data:image\/(?:png|jpeg|webp|gif)[;,])[^)]*\)/gi, 'none')
    .replace(/(?:-[a-z]+-)?(?:image-set|cross-fade|element|image|paint)\s*\([^)]*\)?/gi, 'none');
  const escapeText = (text: string) => text.replace(/&(?!(?:[a-z][a-z0-9]*|#\d+|#x[0-9a-f]+);)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const escapeAttr = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const decode = (text: string) => text.replace(/&#x([0-9a-f]+);?/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16) || 32)).replace(/&#(\d+);?/g, (_, dec: string) => String.fromCodePoint(Number(dec) || 32))
    .replace(/&(?:colon|Tab|NewLine);/gi, (entity: string) => ({ '&colon;': ':', '&tab;': '\t', '&newline;': '\n' } as Record<string, string>)[entity.toLowerCase()] ?? '')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const attrsOf = (name: string, raw: string): string[] => {
    const found = [...raw.matchAll(/([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)].map(match => ({ key: match[1].toLowerCase(), bare: match[2] === undefined && match[3] === undefined && match[4] === undefined, value: decode(match[2] ?? match[3] ?? match[4] ?? '') }));
    if (name === 'meta') return found.filter(attr => attr.key === 'charset' || (attr.key === 'name' && attr.value === 'viewport') || (attr.key === 'content' && found.some(other => other.key === 'name' && other.value === 'viewport') && /^[\w\s=,.-]*$/.test(attr.value))).map(attr => `${attr.key}="${escapeAttr(attr.key === 'charset' ? 'utf-8' : attr.value)}"`);
    if (name === 'link') return found.some(attr => attr.key === 'rel' && attr.value.toLowerCase() === 'stylesheet') && found.some(attr => attr.key === 'href' && FONT_CSS.test(attr.value)) ? ['rel="stylesheet"', `href="${escapeAttr(found.find(attr => attr.key === 'href')!.value)}"`] : [];
    return found.flatMap(attr => {
      const { key, value } = attr;
      if (key.startsWith('on') || !(ATTRS.has(key) || /^aria-[a-z]+$/.test(key) || /^data-[a-z0-9-]+$/.test(key))) return [];
      if (key === 'content' || key === 'charset') return [];
      if (key === 'href' || key === 'src' || key === 'poster' || key === 'cite') return SAFE_URL.test(value.trim()) ? [`${key}="${escapeAttr(value.trim())}"`] : [];
      if (key === 'srcset') return value.split(',').every(part => /^\s*https:\/\/[^\s"'<>]+(\s+[\d.]+[wx])?\s*$/i.test(part)) ? [`srcset="${escapeAttr(value)}"`] : [];
      if (key === 'style') { const clean = css(value); return clean.trim() ? [`style="${escapeAttr(clean)}"`] : []; }
      if (key === 'target') return value === '_blank' ? ['target="_blank"', 'rel="noopener noreferrer"'] : [];
      if (key === 'rel') return [];
      if (/javascript:|vbscript:|data:/i.test(value.replace(/[\s\u0000-\u001f]+/g, ''))) return [];
      return [attr.bare ? key : `${key}="${escapeAttr(value)}"`];
    });
  };
  const out: string[] = [];
  const open: string[] = [];
  let skipping: string | null = null;
  let styleText: string[] | null = null;
  const source = String(html).replace(/<!--[\s\S]*?(-->|$)/g, '').replace(/<!\[CDATA\[[\s\S]*?(\]\]>|$)/g, '').replace(/<![^>]*>/g, match => /^<!doctype\s+html\s*>$/i.test(match) ? '\u0001' : '');
  for (const token of source.split(/(<\/?[a-zA-Z][^<>]*>)/)) {
    if (!token) continue;
    const tag = /^<(\/?)([a-zA-Z][a-zA-Z0-9-]*)([^<>]*?)(\/?)>$/.exec(token);
    if (styleText) { if (tag && tag[1] && tag[2].toLowerCase() === 'style') { out.push(`${css(styleText.join(''))}</style>`); styleText = null; } else styleText.push(token); continue; }
    if (!tag) { if (!skipping) out.push(token === '\u0001' ? '<!doctype html>' : escapeText(token.replace(/\u0001/g, ''))); continue; }
    const [, closing, rawName, rawAttrs, selfClosing] = tag;
    const name = rawName.toLowerCase();
    if (skipping) { if (closing && name === skipping) skipping = null; continue; }
    if (DROP.has(name)) { if (!closing && !selfClosing && !VOID.has(name)) skipping = name; continue; }
    if (!ELEMENTS.has(name)) continue;
    if (closing) {
      const at = open.lastIndexOf(name);
      if (at === -1) continue;
      while (open.length > at) out.push(`</${open.pop()}>`);
      continue;
    }
    if (name === 'link' && !attrsOf(name, rawAttrs).length) continue;
    if (name === 'meta' && !attrsOf(name, rawAttrs).length) continue;
    const attrs = attrsOf(name, rawAttrs);
    // SVG shapes may close themselves (<circle/>); in HTML a slash means nothing, so those stay open until closed.
    const closesItself = !!selfClosing && SVG.has(name);
    out.push(`<${name}${attrs.length ? ` ${[...new Set(attrs)].join(' ')}` : ''}${closesItself ? ' /' : ''}>`);
    if (name === 'style') { styleText = []; continue; }
    if (!VOID.has(name) && !closesItself) open.push(name);
  }
  if (styleText) out.push(`${css(styleText.join(''))}</style>`);
  while (open.length) out.push(`</${open.pop()}>`);
  return out.join('');
}

/** Function and at-rule names written with CSS escapes (`\75 rl(` is url(, `@\69mport` is @import) made harmless, as in
 * cleanScreenHtml (review Info); escapes in selectors (Tailwind's `.md\:flex`) are left alone. */
const CSS_ESCAPE = String.raw`\\(?:[0-9a-f]{1,6}[ \t\n\r\f]?|[^\n\r\f0-9a-f])`;
export const escapedCssNames = (text: string) => text
  .replace(new RegExp(String.raw`(?:[\w-]|${CSS_ESCAPE})*${CSS_ESCAPE}(?:[\w-]|${CSS_ESCAPE})*\(`, 'gi'), 'invalid(')
  .replace(new RegExp(String.raw`(?<!\\)@(?:[\w-]|${CSS_ESCAPE})*${CSS_ESCAPE}(?:[\w-]|${CSS_ESCAPE})*`, 'gi'), '@invalid-rule');
/** Shared screen CSS without anything that loads or runs: no @import, url() only for data:image, no image-set() and other
 * fetching functions, no behavior, no closing tags, no escaped function names. The screen frame's CSP and sandbox back it up. */
export const cleanCss = (css: string) => escapedCssNames(css).replace(/<\/?\s*style/gi, '').replace(/<\s*\/?\s*script/gi, '').replace(/@import[^;]*;?/gi, '').replace(/expression\s*\(/gi, '(')
  .replace(/behavior\s*:/gi, 'x:')
  .replace(/url\(\s*(['"]?)(?!data:image\/(?:png|jpeg|webp|gif|svg\+xml)[;,])[^)]*\)/gi, 'none')
  .replace(/(?:-[a-z]+-)?(?:image-set|cross-fade|element|image|paint)\s*\([^)]*\)?/gi, 'none');

/** The policy written into every screen's frame: nothing runs, nothing connects, pictures only https or data:. */
export const SCREEN_CSP = "default-src 'none'; img-src https: data:; media-src https:; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; base-uri 'none'; form-action 'none'";

/** A prototype from anything (the database, a file): valid and cleaned, or an error. */
export function parsePrototype(value: unknown): PrototypeData {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : null;
  if (!raw || raw.version !== PROTOTYPE_VERSION || !Array.isArray(raw.screens) || !raw.screens.length || raw.screens.length > MAX_SCREENS) throw new Error('This is not a prototype from Formfetti.');
  return {
    version: PROTOTYPE_VERSION, name: clean(raw.name, 120) || 'Prototype', created: clean(raw.created, 40),
    ...(typeof raw.css === 'string' && raw.css ? { css: cleanCss(raw.css.slice(0, 2_000_000)) } : {}),
    screens: raw.screens.map((item: unknown, index: number) => {
      const screen = item && typeof item === 'object' ? item as Record<string, unknown> : {};
      if (typeof screen.html !== 'string') throw new Error(`Screen ${index + 1} is missing.`);
      return { id: clean(screen.id, 80) || `s${index}`, title: clean(screen.title, 120) || `Screen ${index + 1}`, stage: clean(screen.stage, 120), html: cleanScreenHtml(screen.html) };
    }),
  };
}

/** Comments as the viewer shows them. */
export interface PrototypeComment { id: string; screen: string; author: string; body: string; created: string }
/** What the viewer can do with comments (online links); missing = no comments (a downloaded file). */
export interface CommentApi {
  list: () => Promise<PrototypeComment[]>;
  add: (screen: string, author: string, body: string) => Promise<void>;
}

/**
 * Draws a prototype into a page: header with the stages, the screen at the chosen width, Back / Next (and ← →), and
 * the comments of the screen when `comments` is given. Self-contained on purpose (no imports, no outside names): the
 * downloaded file inlines it with Function.prototype.toString. `clean` is cleanScreenHtml (passed in for the same
 * reason): every screen goes through it again right before it is drawn, and gets SCREEN_CSP (`policy`) in its head.
 */
export function mountPrototype(root: HTMLElement, data: PrototypeData, comments: CommentApi | undefined, clean: (html: string) => string, policy: string): () => void {
  const doc = root.ownerDocument;
  const el = (tag: string, attrs: Record<string, string> = {}, text = '') => { const node = doc.createElement(tag); for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value); if (text) node.textContent = text; return node; };
  const params = new URLSearchParams((doc.defaultView?.location.hash ?? '').replace(/^#[^?]*\??/, ''));
  let index = Math.max(0, Math.min(data.screens.length - 1, Number(params.get('screen') ?? 1) - 1 || 0));
  let width = 1024;
  let all: PrototypeComment[] = [];
  root.replaceChildren();
  root.className = 'proto';
  const head = el('header', { class: 'proto-head' });
  const title = el('h1', {}, data.name);
  const stages = el('ol', { class: 'proto-stages', 'aria-label': 'Stages' });
  const sizes = el('div', { class: 'proto-sizes', role: 'group', 'aria-label': 'Screen width' });
  for (const [label, px] of [['Desktop', 1024], ['Tablet', 768], ['Phone', 390]] as const) {
    const button = el('button', { type: 'button', 'aria-pressed': String(px === width) }, label);
    button.addEventListener('click', () => { width = px; sizes.querySelectorAll('button').forEach(item => item.setAttribute('aria-pressed', String(item === button))); frame.style.width = `${width}px`; });
    sizes.append(button);
  }
  head.append(title, stages, sizes);
  const main = el('main', { class: 'proto-main' });
  const stageBox = el('div', { class: 'proto-stage' });
  // Scripts are never allowed in the frame (tested). allow-same-origin only so the viewer can read the screen's height (fit); without scripts the
  // screen itself cannot use that origin for anything.
  const frame = el('iframe', { class: 'proto-frame', sandbox: 'allow-same-origin', title: 'Screen' }) as HTMLIFrameElement;
  frame.style.width = `${width}px`;
  stageBox.append(frame);
  const nav = el('nav', { class: 'proto-nav', 'aria-label': 'Screens' });
  const back = el('button', { type: 'button', class: 'proto-back' }, '← Back');
  const where = el('span', { class: 'proto-where', 'aria-live': 'polite' });
  const next = el('button', { type: 'button', class: 'proto-next' }, 'Next →');
  nav.append(back, where, next);
  main.append(stageBox, ...(data.screens.length > 1 ? [nav] : []));
  const side = el('aside', { class: 'proto-comments', 'aria-label': 'Comments' });
  root.append(head, main, ...(comments ? [side] : []));

  const fit = () => { const body = frame.contentDocument?.body; if (body) frame.style.height = `${Math.max(320, Math.ceil(body.scrollHeight) + 8)}px`; };
  frame.addEventListener('load', () => {
    fit();
    const body = frame.contentDocument?.body;
    const View = frame.contentWindow && (frame.contentWindow as unknown as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
    if (body && View) new View(fit).observe(body);
  });

  const renderComments = () => {
    if (!comments) return;
    const screen = data.screens[index];
    const mine = all.filter(item => item.screen === screen.id);
    side.replaceChildren(el('h2', {}, `Comments on “${screen.title}”`));
    const list = el('ol', { class: 'proto-comment-list' });
    if (!mine.length) list.append(el('li', { class: 'proto-empty' }, 'No comments on this screen yet.'));
    for (const item of mine) { const li = el('li'); li.append(el('b', {}, item.author || 'Someone'), el('time', { datetime: item.created }, new Date(item.created).toLocaleString()), el('p', {}, item.body)); list.append(li); }
    const form = el('form', { class: 'proto-comment-form' }) as HTMLFormElement;
    const author = el('input', { name: 'author', placeholder: 'Your name', maxlength: '60', 'aria-label': 'Your name', autocomplete: 'name' }) as HTMLInputElement;
    try { author.value = doc.defaultView?.localStorage.getItem('prototype.author') ?? ''; } catch { /* storage blocked */ }
    const body = el('textarea', { name: 'body', rows: '3', maxlength: '1000', required: '', 'aria-label': 'Comment' }) as HTMLTextAreaElement;
    const send = el('button', { type: 'submit' }, 'Comment');
    const status = el('p', { class: 'proto-status', role: 'status' });
    form.append(author, body, send, status);
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!body.value.trim()) return;
      send.setAttribute('disabled', '');
      try { doc.defaultView?.localStorage.setItem('prototype.author', author.value.trim()); } catch { /* storage blocked */ }
      comments.add(screen.id, author.value.trim(), body.value.trim())
        .then(() => comments.list()).then(found => { all = found; renderComments(); })
        .catch((error: unknown) => { status.textContent = error instanceof Error ? error.message : 'The comment was not saved.'; send.removeAttribute('disabled'); });
    });
    side.append(list, form);
  };

  const show = (at: number) => {
    index = Math.max(0, Math.min(data.screens.length - 1, at));
    const screen = data.screens[index];
    frame.setAttribute('title', `${screen.title} (prototype screen ${index + 1} of ${data.screens.length})`);
    // Cleaned again here, whatever the data's source; the policy goes first in <head> so it covers everything after it.
    const meta = `<meta http-equiv="Content-Security-Policy" content="${policy.replace(/"/g, '&quot;')}">`;
    const shared = data.css ? clean(`<style>${data.css.replace(/<\/?\s*style/gi, '')}</style>`) : '';
    const page = clean(screen.html);
    const withHead = /<head>/i.test(page) ? page.replace(/<head>/i, () => `<head>${meta}`) : `${meta}${page}`;
    frame.srcdoc = shared ? (/<\/head>/i.test(withHead) ? withHead.replace(/<\/head>/i, () => `${shared}</head>`) : `${shared}${withHead}`) : withHead;
    where.textContent = `${screen.stage ? `${screen.stage} · ` : ''}${screen.title} · ${index + 1} of ${data.screens.length}`;
    back.toggleAttribute('disabled', index === 0);
    next.toggleAttribute('disabled', index === data.screens.length - 1);
    const names = [...new Set(data.screens.map(item => item.stage).filter(Boolean))];
    stages.replaceChildren(...names.map(name => { const li = el('li', name === screen.stage ? { 'aria-current': 'step' } : {}); const go = el('button', { type: 'button' }, name); go.addEventListener('click', () => show(data.screens.findIndex(item => item.stage === name))); li.append(go); return li; }));
    try { doc.defaultView?.history.replaceState(null, '', `${doc.defaultView.location.pathname}${doc.defaultView.location.search}${(doc.defaultView.location.hash.match(/^#[^?]*/) ?? ['#'])[0]}?screen=${index + 1}`); } catch { /* file:// pages may refuse */ }
    renderComments();
  };
  back.addEventListener('click', () => show(index - 1));
  next.addEventListener('click', () => show(index + 1));
  const keys = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement | null;
    if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    if (event.key === 'ArrowRight') show(index + 1);
    if (event.key === 'ArrowLeft') show(index - 1);
  };
  doc.addEventListener('keydown', keys);
  show(index);
  if (comments) comments.list().then(found => { all = found; renderComments(); }).catch(() => undefined);
  return () => doc.removeEventListener('keydown', keys);
}

/** The viewer's look (light, neutral; the screens carry their own theme). */
export const PROTOTYPE_CSS = `
*{box-sizing:border-box}html,body{margin:0}body{font:14px/1.45 system-ui,-apple-system,'Segoe UI',sans-serif;color:#171717;background:#f2f2f2}
.proto{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-rows:auto 1fr;min-height:100vh}
.proto-head{grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;padding:10px 16px;background:#fff;border-bottom:1px solid #ebebeb;position:sticky;top:0;z-index:2}
.proto-head h1{margin:0;font-size:15px;font-weight:600}
.proto-stages{display:flex;flex-wrap:wrap;gap:4px;margin:0;padding:0;list-style:none;flex:1}
.proto-stages button{border:1px solid #ebebeb;background:#fafafa;border-radius:6px;padding:3px 10px;font:inherit;font-size:12px;cursor:pointer;color:#4d4d4d}
.proto-stages [aria-current] button{background:#171717;border-color:#171717;color:#fff}
.proto-sizes{display:flex;gap:2px}.proto-sizes button{border:1px solid #ebebeb;background:#fff;padding:3px 8px;font:inherit;font-size:12px;cursor:pointer;border-radius:6px}
.proto-sizes [aria-pressed=true]{background:#171717;color:#fff;border-color:#171717}
.proto-main{grid-column:1;display:flex;flex-direction:column;align-items:center;gap:12px;padding:24px 16px;min-width:0}
.proto-stage{max-width:100%;overflow-x:auto}
.proto-frame{display:block;max-width:none;border:0;border-radius:10px;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.06),0 8px 30px -12px rgba(0,0,0,.25);transition:width .18s ease}
.proto-nav{display:flex;align-items:center;gap:12px;position:sticky;bottom:12px;background:#fff;border:1px solid #ebebeb;border-radius:10px;padding:6px;box-shadow:0 4px 16px -8px rgba(0,0,0,.3)}
.proto-nav button{border:0;border-radius:6px;padding:6px 14px;font:inherit;cursor:pointer;background:#171717;color:#fff}
.proto-nav .proto-back{background:#f2f2f2;color:#171717}
.proto-nav button:disabled{opacity:.35;cursor:default}
.proto-where{font-size:12px;color:#4d4d4d;min-width:12ch;text-align:center}
.proto-comments{grid-column:2;grid-row:2;width:300px;border-left:1px solid #ebebeb;background:#fff;padding:16px;display:flex;flex-direction:column;gap:12px;max-height:calc(100vh - 49px);position:sticky;top:49px;overflow:auto}
.proto-comments h2{margin:0;font-size:13px;font-weight:600}
.proto-comment-list{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.proto-comment-list li{display:grid;gap:2px}.proto-comment-list b{font-size:12px}.proto-comment-list time{font-size:11px;color:#666}
.proto-comment-list p{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}.proto-empty{color:#666}
.proto-comment-form{display:grid;gap:6px}
.proto-comment-form input,.proto-comment-form textarea{font:inherit;border:1px solid #8f8f8f;border-radius:6px;padding:6px 8px}
.proto-comment-form button{justify-self:start;border:0;border-radius:6px;padding:6px 14px;font:inherit;background:#171717;color:#fff;cursor:pointer}
.proto-status{margin:0;font-size:12px;color:#b00020}
:focus-visible{outline:2px solid #0070f3;outline-offset:2px}
@media (max-width:900px){.proto{grid-template-columns:1fr}.proto-comments{grid-column:1;grid-row:auto;width:auto;border-left:0;border-top:1px solid #ebebeb;position:static;max-height:none}}
@media (prefers-reduced-motion:reduce){.proto-frame{transition:none}}
`;

