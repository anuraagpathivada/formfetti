// Readability audit of a live screen. It measures what the page really draws, in whatever mode it is in (Pega's portal:
// light or dark), including
// what a studio template draws inside its shadow root:
//  - text below WCAG 2.1 1.4.3 (4.5:1; 3:1 for large text: 24px, or 18.66px bold), against the background composited
//    through every ancestor (crossing shadow hosts) over white;
//  - form fields (input, select, textarea; not checkbox, radio or hidden) whose fill and border both stay below 3:1
//    against what surrounds them (WCAG 2.1 1.4.11 non-text contrast): the field cannot be told apart from the page.
// Seen live on 26.1.1 in dark mode (2026-12-07, Work Portal, Recipe Capture): a value in rgb(24, 24, 27) on the dark
// page at 1.4:1 and four fields on Upload Recipe Photos with no border and a fill equal to the page (1:1). axe-core
// (a11y.ts) checks text contrast too, but not field edges (1.4.11) and not through a template's shadow root.
//
// This file has no imports: the runner (pega-runner/src/studio/readability-audit.ts, an identical copy) and the
// studio use it as is.

export interface Rgba { r: number; g: number; b: number; a: number }
export interface ReadabilityItem {
  /** 'text': text below 1.4.3; 'field': a field that cannot be told apart from its surroundings (1.4.11). */
  kind: 'text' | 'field';
  /** The text, or the field's label (aria-label, label, placeholder, name or id). */
  text: string;
  ratio: number;
  required: number;
  /** Text colour, or the field's border colour, as the page computed it. */
  color: string;
  /** The background it was measured against (composited, rgb()). */
  background: string;
  /** Drawn inside a shadow root (a studio template or custom component) rather than in Pega's own markup. */
  inTemplate: boolean;
  /** A field whose edge is Pega's own theme border (pega-surfaces.ts: #cfcfcf light, #939393 Aries 2023 Dark). Below
   *  3:1 in Pega's light mode on Pega's own screens too (1.56:1 on white), so it is Pega's look, not the template's:
   *  reported apart, not counted as hard to see (seen live 2026-12-08, RC-27001). */
  pegaStyle?: boolean;
  /** Distance from the top of the page, px (to find it again). */
  top: number;
}
export interface ReadabilityReport {
  /** The mode measured, from the page's own background (dark when its luminance is below 0.2). */
  mode: 'light' | 'dark';
  checked: { text: number; fields: number };
  items: ReadabilityItem[];
  /** Texts of the studio's own Set up hints shown on the screen (\`studio-slot-help\`): a region drawn without Pega's
   *  field. Seen live 2026-12-08: the view held the fields, but the portal had loaded an older copy of the template. */
  gaps: string[];
}

/** rgb(), rgba() (comma or space syntax, "/ alpha") and #rgb / #rrggbb / #rrggbbaa; null for anything else. */
export function parseColor(text: string | null | undefined): Rgba | null {
  if (!text) return null;
  const value = text.trim();
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (hex) {
    const full = hex[1].length === 3 ? hex[1].split('').map(c => c + c).join('') : hex[1];
    const at = (i: number) => parseInt(full.slice(i, i + 2), 16);
    return { r: at(0), g: at(2), b: at(4), a: full.length === 8 ? at(6) / 255 : 1 };
  }
  if (value === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  const match = value.match(/^rgba?\(([^)]+)\)$/i);
  if (!match) return null;
  const parts = match[1].split(/[\s,/]+/).filter(Boolean).map(part => part.endsWith('%') ? Number(part.slice(0, -1)) / 100 : Number(part));
  if (parts.length < 3 || parts.slice(0, 3).some(Number.isNaN)) return null;
  const alpha = parts.length > 3 && !Number.isNaN(parts[3]) ? parts[3] : 1;
  return { r: parts[0], g: parts[1], b: parts[2], a: Math.max(0, Math.min(1, alpha)) };
}
/** WCAG 2.x relative luminance. */
export function luminance({ r, g, b }: Rgba): number {
  const channel = (value: number) => { const c = value / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}
/** The colour seen when `top` (with its alpha) is drawn over an opaque `bottom`. */
export function blend(top: Rgba, bottom: Rgba): Rgba {
  return { r: top.r * top.a + bottom.r * (1 - top.a), g: top.g * top.a + bottom.g * (1 - top.a), b: top.b * top.a + bottom.b * (1 - top.a), a: 1 };
}
/** WCAG 2.x contrast ratio of two opaque colours. */
export function contrast(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const css = ({ r, g, b }: Rgba) => `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 };

/** The parts of the DOM this audit reads (a browser's Element, or a test's stand-in). */
export interface AuditElement {
  tagName: string;
  childNodes: ArrayLike<{ nodeType: number; textContent: string | null }>;
  children: ArrayLike<AuditElement>;
  parentElement: AuditElement | null;
  shadowRoot?: { children: ArrayLike<AuditElement> } | null;
  getRootNode?: () => unknown;
  getBoundingClientRect: () => { width: number; height: number; top: number };
  getAttribute: (name: string) => string | null;
  type?: string;
  value?: string;
  placeholder?: string;
  name?: string;
  id?: string;
  selectedIndex?: number;
  options?: ArrayLike<{ text: string }>;
  labels?: ArrayLike<{ textContent: string | null }> | null;
  readOnly?: boolean;
  disabled?: boolean;
}
export interface AuditStyle { color: string; backgroundColor: string; fontSize: string; fontWeight: string; visibility: string; display: string; opacity: string; borderBottomWidth: string; borderBottomColor: string;
  /** A focus ring or outline drawn as `0 0 0 Npx colour` (shadcn, Cosmos on focus). Optional: older callers omit it. */
  boxShadow?: string;
  /** A picture (`url(…)`) behind text cannot be measured. Optional: older callers omit it. */
  backgroundImage?: string; backgroundSize?: string }
export type StyleOf = (element: AuditElement) => AuditStyle;

const FIELDS = new Set(['INPUT', 'SELECT', 'TEXTAREA']);
const SKIP_TYPES = new Set(['hidden', 'checkbox', 'radio', 'submit', 'button', 'reset', 'image', 'file', 'range', 'color']);

/** The parent, or the shadow host when the element is at the top of a shadow root. */
function parentOf(element: AuditElement): AuditElement | null {
  if (element.parentElement) return element.parentElement;
  const root = element.getRootNode?.() as { host?: AuditElement } | undefined;
  return root?.host ?? null;
}
/** The background drawn behind an element: its own and its ancestors' layers composited over white. */
export function backgroundOf(element: AuditElement, styleOf: StyleOf): Rgba {
  const layers: Rgba[] = [];
  for (let at: AuditElement | null = element; at; at = parentOf(at)) {
    const colour = parseColor(styleOf(at).backgroundColor);
    if (colour && colour.a > 0) { layers.push(colour); if (colour.a >= 1) break; }
  }
  return layers.reduceRight((below, layer) => blend(layer, below), WHITE);
}
/** Whether a picture lies right behind an element: nobody can tell its colours, so its text is not judged (the studio's
 *  Checks do that for the worst spot a picture can have). */
export function onPicture(element: AuditElement, styleOf: StyleOf): boolean {
  for (let at: AuditElement | null = element; at; at = parentOf(at)) {
    const style = styleOf(at);
    const plain = (parseColor(style.backgroundColor)?.a ?? 0) >= 1;
    // A small picture on a colour (the arrow of a dropdown, an icon) leaves the colour to read the words on.
    if (/url\(/.test(style.backgroundImage ?? '') && (!plain || /cover|contain|100%/.test(style.backgroundSize ?? ''))) return true;
    if (plain) return false;
  }
  return false;
}
const ownText = (element: AuditElement) => Array.from(element.childNodes).filter(node => node.nodeType === 3).map(node => node.textContent ?? '').join(' ').replace(/\s+/g, ' ').trim();
function fieldText(element: AuditElement): string {
  if (element.tagName === 'SELECT') return element.options?.[element.selectedIndex ?? -1]?.text?.trim() ?? '';
  return (element.value || element.placeholder || '').trim();
}
function fieldLabel(element: AuditElement): string {
  return (element.getAttribute('aria-label') || element.labels?.[0]?.textContent || element.placeholder || element.name || element.id || element.tagName.toLowerCase()).trim().slice(0, 60);
}
// Pega's own field border and surfaces (page, card) per mode (pega-surfaces.ts; kept here because this file has no
// imports): light #cfcfcf on #e9eef3 / #ffffff, Aries 2023 Dark #939393 on #222222 / #333333.
const PEGA_LOOK = [
  { border: { r: 207, g: 207, b: 207 }, surfaces: [{ r: 233, g: 238, b: 243 }, { r: 255, g: 255, b: 255 }] },
  { border: { r: 147, g: 147, b: 147 }, surfaces: [{ r: 34, g: 34, b: 34 }, { r: 51, g: 51, b: 51 }] },
];
const near = (a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) <= 6;
/** Pega's own border on Pega's own surface of the same mode: Pega's look. On a card the template painted it is not. */
const isPegaLook = (border: Rgba | null, around: Rgba) => !!border && border.a >= 1 && PEGA_LOOK.some(look => near(look.border, border) && look.surfaces.some(surface => near(surface, around)));

/** How well a box stands out from what is around it: its fill or its bottom border against its parent's background. */
function edgeOf(element: AuditElement, styleOf: StyleOf, page: Rgba): { ratio: number; border: Rgba | null; borderText: string; around: Rgba } {
  const style = styleOf(element);
  const parent = parentOf(element);
  const around = parent ? backgroundOf(parent, styleOf) : page;
  const own = backgroundOf(element, styleOf);
  const borderColour = parseColor(style.borderBottomColor);
  const hasBorder = (parseFloat(style.borderBottomWidth) || 0) > 0 && !!borderColour && borderColour.a > 0;
  const edge = hasBorder ? contrast(blend(borderColour!, own), around) : 0;
  // A ring drawn with box-shadow (no offset, no blur, a spread) outlines the box like a border; the one that stands
  // out most counts (seen live 2026-12-08: the runner's focused field has a transparent border and a blue ring).
  const ring = ringsOf(style.boxShadow).map(item => ({ ...item, ratio: contrast(blend(item.colour, own), around) })).sort((a, b) => b.ratio - a.ratio)[0];
  const ringEdge = ring ? ring.ratio : 0;
  const ratio = Math.max(contrast(own, around), edge, ringEdge);
  if (ring && ringEdge === ratio && ringEdge > edge) return { ratio, border: ring.colour, borderText: ring.text, around };
  return { ratio, border: hasBorder ? borderColour : null, borderText: style.borderBottomColor, around };
}
/** The rings of a box-shadow list: entries with zero offsets and blur and a spread above zero. */
function ringsOf(shadow: string | undefined): { colour: Rgba; text: string }[] {
  if (!shadow || shadow === 'none') return [];
  const entries = shadow.split(/,(?![^(]*\))/).map(entry => entry.trim());
  const found: { colour: Rgba; text: string }[] = [];
  for (const entry of entries) {
    const colourText = entry.match(/rgba?\([^)]*\)|#[0-9a-f]{3,8}\b/i)?.[0];
    const colour = parseColor(colourText);
    const lengths = entry.replace(colourText ?? '', '').trim().split(/\s+/).filter(part => /^-?[\d.]+(px)?$/.test(part)).map(part => parseFloat(part));
    if (!colour || colour.a === 0 || lengths.length < 4 || /inset/.test(entry)) continue;
    const [x, y, blur, spread] = lengths;
    if (x === 0 && y === 0 && blur === 0 && spread > 0) found.push({ colour, text: colourText! });
  }
  return found;
}

/** An outline overlay is decoration: an element that is, or holds, a form field is another field, not an outline. */
const holdsField = (element: AuditElement): boolean => FIELDS.has(element.tagName) || Array.from(element.children).some(holdsField);

const isShown = (style: AuditStyle, box: { width: number; height: number }) => style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) !== 0 && box.width >= 2 && box.height >= 2;

/**
 * Audits everything under `root` (an element or a document's body), crossing open shadow roots.
 * `inTemplate(element)` tells whether an element was drawn inside a shadow root.
 */
export function auditReadability(root: AuditElement, styleOf: StyleOf): ReadabilityReport {
  const items: ReadabilityItem[] = [];
  const gaps: string[] = [];
  const seen = new Set<string>();
  const checked = { text: 0, fields: 0 };
  const page = backgroundOf(root, styleOf);
  // above: every ancestor is drawn (not transparent, not a zero box); visibility needs no tracking: it is inherited, so
  // the element's own computed style already says it.
  const visit = (element: AuditElement, inTemplate: boolean, above = true) => {
    const style = styleOf(element);
    // A published template's Set up hint is in the page but hidden from people (pilot P-7: end users saw "Add … in this
    // region in App Studio"); it still says a region is drawn without Pega's field, so it counts as a gap when the part
    // around it is shown: not under display: none (not reached), visibility: hidden, opacity 0 or a zero box.
    const classes = (element.getAttribute('class') ?? '').split(/\s+/);
    if (classes.includes('studio-slot-help') && element.getAttribute('hidden') !== null) { const gap = ownText(element); if (gap && above && style.visibility !== 'hidden') gaps.push(gap); return; }
    if (style.display === 'none') return;
    const box = element.getBoundingClientRect();
    const hint = (element.getAttribute('class') ?? '').split(/\s+/).includes('studio-slot-help') ? ownText(element) : '';
    if (hint && isShown(style, box)) gaps.push(hint);
    const isField = FIELDS.has(element.tagName) && !SKIP_TYPES.has((element.type ?? '').toLowerCase());
    const text = isField ? fieldText(element) : ownText(element);
    if (text && isShown(style, box) && !onPicture(element, styleOf)) {
      const background = backgroundOf(element, styleOf);
      const fg = parseColor(style.color);
      if (fg) {
        checked.text += 1;
        const seenAs = blend(fg, background);
        const ratio = contrast(seenAs, background);
        const size = parseFloat(style.fontSize) || 16;
        const bold = Number(style.fontWeight) >= 700 || style.fontWeight === 'bold';
        const required = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
        const key = `text:${text}:${Math.round(box.top)}`;
        if (ratio < required && !seen.has(key)) { seen.add(key); items.push({ kind: 'text', text: text.slice(0, 60), ratio: round(ratio), required, color: style.color, background: css(background), inTemplate, top: Math.round(box.top) }); }
      }
    }
    // Read-only and disabled fields are not a place to type (WCAG 1.4.11 leaves inactive components out).
    if (isField && !element.readOnly && !element.disabled && isShown(style, box) && box.width >= 10 && box.height >= 10) {
      checked.fields += 1;
      // The edge may be drawn by a wrapper of about the field's height (Pega's combobox: a bordered box around a
      // borderless input, seen live 2026-12-08): the best of the field and up to three such wrappers counts.
      let best = edgeOf(element, styleOf, page);
      let at = parentOf(element);
      for (let level = 0; at && level < 3 && best.ratio < 3; level += 1, at = parentOf(at)) {
        const wrapperBox = at.getBoundingClientRect();
        if (wrapperBox.height > box.height + 16 || wrapperBox.width > box.width + 64) break;
        const wrapper = edgeOf(at, styleOf, page);
        if (wrapper.ratio > best.ratio) best = wrapper;
        // An outline drawn by a sibling laid over the wrapper (MUI's notched-outline fieldset, seen live 2026-12-08).
        for (const overlay of Array.from(at.children)) {
          if (overlay === element || holdsField(overlay)) continue;
          const overlayBox = overlay.getBoundingClientRect();
          if (Math.abs(overlayBox.width - wrapperBox.width) > 8 || Math.abs(overlayBox.height - wrapperBox.height) > 8 || Math.abs(overlayBox.top - wrapperBox.top) > 8) continue;
          const drawn = edgeOf(overlay, styleOf, page);
          if (drawn.ratio > best.ratio) best = drawn;
        }
      }
      const key = `field:${fieldLabel(element)}:${Math.round(box.top)}`;
      if (best.ratio < 3 && !seen.has(key)) {
        seen.add(key);
        items.push({ kind: 'field', text: fieldLabel(element), ratio: round(best.ratio), required: 3, color: best.borderText, background: css(best.around), inTemplate, top: Math.round(box.top), ...(isPegaLook(best.border, best.around) ? { pegaStyle: true } : {}) });
      }
    }
    // display: contents draws no box of its own (a published template's empty field section, which takes no room until
    // Pega's field is in it): only its children are drawn, so its zero box hides nothing.
    const drawn = above && Number(style.opacity) !== 0 && (style.display === 'contents' || (box.width >= 2 && box.height >= 2));
    if (element.shadowRoot) Array.from(element.shadowRoot.children).forEach(child => visit(child, true, drawn));
    Array.from(element.children).forEach(child => visit(child, inTemplate, drawn));
  };
  visit(root, false);
  return { mode: luminance(page) < 0.2 ? 'dark' : 'light', checked, items: items.sort((a, b) => a.ratio - b.ratio), gaps };
}
const round = (value: number) => Math.round(value * 100) / 100;

/** The audit on a browser page: `root` defaults to the document's body; styles come from getComputedStyle. */
export function auditPage(root?: Element | null): ReadabilityReport {
  const start = (root ?? document.body) as unknown as AuditElement;
  const view = ((root?.ownerDocument ?? document).defaultView ?? window) as Window;
  return auditReadability(start, element => view.getComputedStyle(element as unknown as Element) as unknown as AuditStyle);
}

/** The report in words a developer can act on: findings grouped by cause, each group says what people see, why, and
 *  where to fix it; a bare "1:1 (needs 3:1)" helps nobody. The ratios stay at the end of each
 *  line for those who want them. */
export function describe(report: ReadabilityReport, where: 'portal' | 'runner' = 'portal'): string[] {
  const gaps = gapLine(report);
  if (where === 'runner') return [...gaps, ...describeRunner(report)];
  const other = report.mode === 'dark' ? 'light' : 'dark';
  const names = (items: ReadabilityItem[]) => {
    const unique = [...new Set(items.map(item => item.text))];
    return unique.length > 6 ? `${unique.slice(0, 6).map(text => `"${text}"`).join(', ')} and ${unique.length - 6} more` : unique.map(text => `"${text}"`).join(', ');
  };
  const worst = (items: ReadabilityItem[]) => Math.min(...items.map(item => item.ratio));
  const pegaStyle = report.items.filter(item => item.pegaStyle);
  const hard = report.items.filter(item => !item.pegaStyle);
  const pegaFields = hard.filter(item => item.kind === 'field' && !item.inTemplate);
  const drawnFields = hard.filter(item => item.kind === 'field' && item.inTemplate);
  const pegaText = report.items.filter(item => item.kind === 'text' && !item.inTemplate);
  const drawnText = report.items.filter(item => item.kind === 'text' && item.inTemplate);
  const lines = [hard.length
    ? `Checked in ${report.mode} mode: ${report.checked.text} texts and ${report.checked.fields} fields; ${hard.length} are hard to see. Switch the portal to ${other} mode (theme menu in Pega's header) and check again.`
    : `Checked in ${report.mode} mode: ${report.checked.text} texts and ${report.checked.fields} fields, all readable. Switch the portal to ${other} mode (theme menu in Pega's header) and check again.`];
  if (pegaFields.length) lines.push(`Input boxes you cannot see: ${names(pegaFields)}. These are Pega's own fields; their fill is the same colour as the template's card behind them and they have no border that stands out from it, so people cannot see where to type. Fix: publish the template with "Follow the app's Pega theme" (Publish → What goes in → Look in Pega) so the card takes Pega's surface, or give the design's cards a colour that differs from Pega's field fill. (Edge contrast ${worst(pegaFields)}:1; WCAG asks 3:1.)`);
  if (drawnFields.length) lines.push(`Input boxes you cannot see: ${names(drawnFields)}. The template draws these fields; they have no border that stands out from the card. Fix in the design: Look → give fields a border colour that differs from the card (or a fill that differs from it). (Edge contrast ${worst(drawnFields)}:1; WCAG asks 3:1.)`);
  if (pegaText.length) lines.push(`Text that is too faint: ${names(pegaText)}. Pega draws this text in its ${report.mode}-mode colour on a background the template painted (e.g. light text on the design's light card). Fix: publish with "Follow the app's Pega theme" so Pega's text and the card match the portal's mode. (Contrast ${worst(pegaText)}:1; WCAG asks 4.5:1.)`);
  if (drawnText.length) lines.push(`Text that is too faint: ${names(drawnText)}. The template draws this text in the design's fixed colour, which does not suit the portal's ${report.mode} mode. Fix: publish with "Follow the app's Pega theme", or change the design's text colour in Look. (Contrast ${worst(drawnText)}:1; WCAG asks 4.5:1.)`);
  lines.unshift(...gaps);
  if (pegaStyle.length) lines.push(`${pegaStyle.length === 1 ? 'One field keeps' : `${pegaStyle.length} fields keep`} Pega's own border (${names(pegaStyle)}): that is the app's Pega theme, the same as on Pega's own screens, not something the template changed. (Edge contrast ${worst(pegaStyle)}:1; WCAG asks 3:1. To raise it, change the border colour in the app's theme in App Studio.)`);
  return lines;
}

/** The runner draws every field in the design's UI library with the design's colours (its look is the design's own,
 *  whatever the publish look), so its advice points at the design's colours, not at Pega's theme (seen live
 *  2026-12-08: the portal's advice "publish with Follow the app's Pega theme" made no sense in the runner). */
/** The studio's Set up hint on a live screen means people see an instruction instead of a field: always worth saying first. */
function gapLine(report: ReadabilityReport): string[] {
  const gaps = report.gaps ?? [];
  if (!gaps.length) return [];
  const first = gaps[0].length > 120 ? `${gaps[0].slice(0, 117)}…` : gaps[0];
  return [`Not set up: ${gaps.length === 1 ? 'one region of this screen is empty where' : `${gaps.length} regions of this screen are empty where`} Pega's field belongs (the studio's hidden Set up hint: "${first}"). Either the view does not hold that field yet (run Set up for this step), or this page loaded an older copy of the template: Pega keeps a republished component at its old address for up to 7 days, so publish changes under a new name (Redesign case type does this) or reload with the cache disabled.`];
}

function describeRunner(report: ReadabilityReport): string[] {
  const names = (items: ReadabilityItem[]) => [...new Set(items.map(item => `"${item.text}"`))].join(', ');
  const worst = (items: ReadabilityItem[]) => Math.min(...items.map(item => item.ratio));
  const fields = report.items.filter(item => item.kind === 'field');
  const text = report.items.filter(item => item.kind === 'text');
  const lines = [report.items.length
    ? `Checked the step as the runner draws it (the design's own colours, ${report.mode}): ${report.checked.text} texts and ${report.checked.fields} fields; ${report.items.length} are hard to see.`
    : `Checked the step as the runner draws it (the design's own colours, ${report.mode}): ${report.checked.text} texts and ${report.checked.fields} fields, all readable.`];
  if (fields.length) lines.push(`Input boxes that hardly stand out: ${names(fields)}. Their edge is the design's border colour (Look → Colours → Borders & inputs), too close to the card. Published with "Keep the design's own colours", the studio gives Pega a readable shade instead; to change it in the design as well, pick a darker border colour. (Edge contrast ${worst(fields)}:1; WCAG asks 3:1.)`);
  if (text.length) lines.push(`Text that is too faint: ${names(text)}. That is the design's text colour on its background; change it in Look → Colours. (Contrast ${worst(text)}:1; WCAG asks 4.5:1.)`);
  return lines;
}
