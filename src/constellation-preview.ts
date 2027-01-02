// Constellation preview: the design rendered with Pega's own Constellation (Cosmos React) components.
// The runner page http://localhost:3502/preview.html (React 18 + @pega/cosmos-react-core) receives this
// payload by postMessage from the studio's Preview mode; see pega-runner/src/studio/ConstellationPreview.tsx.
import { chatSpec } from './chat.ts';
import { previewValues, renderCustom, runnerReact, themeStyle } from './custom-components.ts';
import type { CustomPackage, RunnerReact } from './custom-components.ts';
import { dynamicKinds, widgetColors, widgetSpec } from './widgets.ts';
import { fontHref, fontStacks, gradientValue, normalizeStyle, previewHooks, styleCss } from './style.ts';
import { embeddedForms } from './embedded-forms.ts';
import type { EmbeddedForms } from './embedded-forms.ts';
import { FOLD_CSS, foldOf } from './closed-sections.ts';
import { INTERACTION_CSS, fxClasses, fxTooltip, usesInteraction, forPega } from './interaction.ts';
import { clickKinds, clickTargetOf, columnTemplate, fieldKinds, flatten, freeHeight, freeName, freeStackCss, isLivePreview, isRich, parseDesign, propertyName } from './studio.ts';
import { dataSpec, isBindable } from './data-source.ts';
import { forbiddenInRecords, isRecordLayout, recordScopes, recordSpecOf } from './record-source.ts';
import type { RecordSpec } from './record-source.ts';
import { isBoundDisplay, photoPropertyOf } from './pega-bound-display.ts';
import type { Design, StudioNode } from './studio.ts';
import { cellToneRules, richMarkup, withoutLook } from './rich.ts';
import { classicDesign } from './studio-export.ts';
import type { OptionValue } from './rich.ts';
import { cosmosColors, cosmosTheme, themeCss } from './themes.ts';

const previewEnv = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};
export const PREVIEW_ORIGIN = previewEnv.VITE_RUNNER_25_ORIGIN || 'http://localhost:3502';
export const PREVIEW_URL = `${PREVIEW_ORIGIN}/preview.html`;
/** 26.1 servers preview with the 26.1 runner (Cosmos 9): localhost:3503, or the online 26.1 runner. */
export const previewOrigin = (version: string | undefined) => version === '26.1' ? previewEnv.VITE_RUNNER_26_ORIGIN || 'http://localhost:3503' : PREVIEW_ORIGIN;
export const PREVIEW_VERSION = 1;

/** The studio's CSS rules as text without its @font-face rules (src/fonts.css): their url() points at the studio's own
 *  /assets/…woff2, which pages on another origin (the runners, a shared prototype) cannot load. The runners declare the
 *  same fonts from their own files (pega-runner/src/studio/studio-fonts.ts); a font-face block has no nested braces. */
export const withoutFontFaces = (css: string) => css.replace(/@font-face\s*\{[^}]*\}/gi, '');
/** Same-origin studio CSS (Tailwind utilities + theme mapping) for the runners' snapshots of rich components and for
 *  shared prototypes, without the studio's font files (withoutFontFaces). */
export function studioCss(): string {
  return withoutFontFaces([...document.styleSheets].flatMap(sheet => { try { return [...sheet.cssRules].map(rule => rule.cssText); } catch { return []; } }).join('\n'));
}

/** A design node trimmed to what the preview renders, with layout values computed by the studio's own rules. */
/** A React component for the runner: its code, plain settings, the case property each Pega property setting reads, and
 *  sample values for when the case has none. Drawn by the runner in the studio's sandbox page (component-sandbox.html). */
export type PreviewReact = RunnerReact;
export interface PreviewNode {
  /** A section that starts closed: what its button is called. */
  fold?: string;
  /** Fields: helper text and more information (ⓘ). */
  helper?: string;
  /** Shown/required/read-only when, value checks (src/rules.ts); the runner evaluates them with the form's values. */
  rules?: import('./rules.ts').FieldRules;
  /** Containers and cards: background image source (https or uploaded) and darkening 0–80. */
  backgroundImage?: string;
  backgroundShade?: number;
  info?: string;
  id: string;
  kind: string;
  name: string;
  text: string;
  detail: string;
  tone: string;
  gap: number;
  padding: number;
  width: number;
  height: number;
  marginTop: number;
  marginBottom: number;
  x: number;
  y: number;
  w: number;
  align: string;
  value: number;
  required: boolean;
  variant: string;
  color: string;
  background: string;
  borderColor: string;
  /** Background gradient as CSS (linear-gradient(…)); '' = none. */
  gradient?: string;
  /** Interaction classes (fx-hover-lift …) and tooltip. */
  fx?: string;
  tooltip?: string;
  /** Pega property the field binds to (without the dot); '' for non-fields. */
  property: string;
  /** Component options (table features, chart type, …) from the Properties panel. */
  options: Record<string, OptionValue>;
  /** Columns rows: the CSS grid template (same responsive rule as the canvas and every export). */
  grid?: string;
  /** Free canvases: minimum height and the CSS that stacks their items when the page is too narrow. */
  minHeight?: number;
  /** Free canvases: the scope name their stacking CSS targets (\`[data-free="<scope>"]\`). */
  scope?: string;
  css?: string;
  /** Rich components: static markup, used where Cosmos has no equivalent (sandboxed frame styled with the studio CSS). */
  html?: string;
  /** Your React component: run in the studio's sandbox frame (the runner frames it; the code never runs in the runner's own page). */
  react?: PreviewReact;
  /** Conversation: its questions and theme for the shared chat runtime (src/chat.ts chatSpec). */
  chat?: ReturnType<typeof chatSpec>;
  /** Dynamic component (timer, countdown, signature, ranking): settings for the shared runtime. */
  widget?: { spec: ReturnType<typeof widgetSpec>; colors: ReturnType<typeof widgetColors>; radius: number };
  /** A data part bound to a list data page: what the published template loads (StudioData spec, data page, parameters
   *  with "@P .Property" values). The runner loads it live through Pega (R10); the studio's preview keeps its rows. */
  data?: { spec: ReturnType<typeof dataSpec>; dataPage: string; parameters: string };
  /** A case preview bound to a case property: the property holding the other case's ID (the runner shows it live). */
  caseProperty?: string;
  /** A record layout (src/record-source.ts): its data page, mode, parameters, rows and sample record. The runner loads
   *  it through Pega; the studio's preview draws the sample (twice for a repeat). */
  record?: RecordSpec;
  /** A display bound to a property inside a record layout: the record's property it shows. */
  recordProperty?: string;
  /** A bound display outside a record layout: the case property whose value it shows. */
  boundProperty?: string;
  /** An avatar inside a record layout: the record's property holding its photo's https address. */
  recordPhoto?: string;
  children: PreviewNode[];
}

export interface PreviewPayload {
  /** How Pega's own form of each embedded page is drawn (embedded-forms.ts). */
  forms?: EmbeddedForms;
  type: 'studio-preview';
  version: typeof PREVIEW_VERSION;
  name: string;
  dark: boolean;
  /** Cosmos `Configuration` theme, identical to the one published FORM templates use. */
  theme: ReturnType<typeof cosmosTheme>;
  /** Page colours around the components. */
  page: { background: string; foreground: string; muted: string; border: string; primary: string };
  /** `--sc-*` theme variables and studio CSS for the rich-component snapshots ('' when not collected). */
  themeCss: string;
  css: string;
  /** Design style (motion, surfaces, gradients…) as CSS for the Cosmos markup ('' for the plain look). */
  styleCss?: string;
  /** Google Fonts stylesheet for the design's web fonts ('' for system fonts). */
  fontHref?: string;
  root: PreviewNode;
  /** Preview values already entered in the studio, keyed by property (added by ConstellationFrame when sending). */
  values?: Record<string, unknown>;
}

export interface PreviewOptions {
  dark: boolean;
  /** Theme colours and radius for conversations (set by previewPayload). */
  colors?: Record<string, string>;
  /** Your own components of the design (set by previewPayload). */
  custom?: Record<string, CustomPackage>;
  radius?: number;
  /** Studio CSS (Tailwind utilities + theme mapping) for rich-component snapshots. */
  css?: string;
  /** What a component shows: the studio passes bound components through its live rows when Live data is on. */
  live?: (item: StudioNode) => StudioNode;
  /** Nodes inside a record layout (set by previewPayload). */
  inRecord?: ReadonlySet<string>;
  /** Parts a record layout cannot hold (forbiddenInRecords): left out, as every runtime leaves them out. */
  forbidden?: ReadonlySet<string>;
  /** The screen's root: its only card is the whole form and never starts closed. */
  root?: StudioNode;
}

function toPreview(source: StudioNode, options: PreviewOptions): PreviewNode {
  const item = options.live ? options.live(source) : source;
  const node: PreviewNode = {
    id: item.id, kind: item.kind, name: item.name, text: item.text, detail: item.detail, tone: item.tone,
    gap: item.gap, padding: item.padding, width: item.width, height: item.height,
    marginTop: item.marginTop, marginBottom: item.marginBottom, x: item.x, y: item.y, w: item.w,
    align: item.align, value: item.value, required: item.required, variant: item.variant,
    color: item.color, background: item.background, borderColor: item.borderColor, gradient: gradientValue(item.gradient), fx: fxClasses(forPega(item.interaction)), tooltip: fxTooltip(item.interaction),
    // A gauge's and a classification marking's property too: the runner shows the case's value instead of the sample
    // (the marking's was dropped here, so Run in Pega showed the designed marking: live 2026-11-30, RC-17004).
    // An attachment area without a property attaches files to the case (no made-up property from its label).
    property: (fieldKinds.has(item.kind) && !(item.kind === 'fileupload' && !item.property)) || ((item.kind === 'gauge' || item.kind === 'classification') && item.property) ? propertyName(item) : '',
    ...(fieldKinds.has(item.kind) && item.helper ? { helper: item.helper } : {}),
    ...(item.level ? { level: item.level } : {}),
    ...(item.rules ? { rules: item.rules } : {}),
    ...(item.backgroundImage ? { backgroundImage: item.backgroundImage, backgroundShade: item.backgroundShade ?? 0 } : {}),
    ...(fieldKinds.has(item.kind) && item.info ? { info: item.info } : {}),
    // bound: the preview hides sample-only extras (a KPI's made-up trend) next to real data, like the canvas.
    // Tables: the cell colours parsed here (rich.ts cellToneRules; a JSON string, as the runner takes plain option values
    // only), so the runner's Cosmos table only matches them.
    options: { ...item.options, ...(item.source ? { bound: true } : {}), ...(item.kind === 'datatable' && cellToneRules(item.options.cellTones).length ? { cellToneRules: JSON.stringify(cellToneRules(item.options.cellTones)) } : {}) },
    children: source.children.filter(child => !options.forbidden?.has(child.id)).map(child => toPreview(child, options)),
  };
  // "When clicked" goes to the runner only where it applies (a card holding fields or controls is not one control).
  if (clickKinds.has(item.kind) && 'target' in node.options && !clickTargetOf(item)) delete node.options.target;
  const fold = foldOf(item, options.root);
  if (fold) node.fold = fold.title;
  if (item.kind === 'row') node.grid = columnTemplate(item.columns, item.gap);
  if (item.kind === 'free') {
    node.scope = freeName(item);
    const selector = `[data-free="${node.scope}"]`;
    node.minHeight = freeHeight(item);
    node.css = freeStackCss(item, selector, `${selector} > .cp-free-inner`);
  }
  if (isRich(item.kind)) node.html = richMarkup(withoutLook(item));
  // Your own component: its safe markup with the theme's variables (drawn like other rich content).
  const pkg = item.kind === 'custom' && item.custom ? options.custom?.[item.custom.id] : undefined;
  // React code runs in the studio's sandbox frame (opaque origin, no network), never in the runner's own page, which holds
  // Pega sessions; the note stays as the fallback for runners that do not draw it yet.
  if (pkg?.kind === 'react') node.react = runnerReact(pkg, item.custom?.values, options.colors ?? {});
  if (pkg?.kind === 'react') node.html = `<div style="padding: 12px; border: 1px dashed currentColor; border-radius: 8px; font: 13px system-ui; opacity: .75">${pkg.name.replace(/[<>&"]/g, '')}: a React component. It runs in the studio's Preview, exported apps and published Pega templates.</div>`;
  else if (pkg) node.html = `<div style="${Object.entries(themeStyle(options.colors ?? {})).map(([name, value]) => `${name}: ${value}`).join('; ')}">${renderCustom(pkg, runnerTemplateValues(pkg, item.custom?.values))}</div>`;
  if (item.kind === 'conversation' && options.colors) node.chat = chatSpec(item, options.colors, options.radius ?? 10);
  // The preview draws a picker's sample records: it never loads a data page itself, so the source stays in the studio.
  if (dynamicKinds.has(item.kind) && options.colors) { const spec = widgetSpec(item); if ('source' in spec) delete (spec as { source?: unknown }).source; node.widget = { spec, colors: widgetColors(options.colors), radius: options.radius ?? 10 }; }
  // What the published template loads live (studio.ts exportEmbeddedData / CaseLive): the runner does the same with
  // Pega's own PConnect; the studio's own preview never loads it.
  if (isBindable(source.kind) && source.source?.dataPage) node.data = { spec: dataSpec(source), dataPage: source.source.dataPage, parameters: source.source.parameters };
  if (isLivePreview(source)) node.caseProperty = source.property.replace(/^\./, '');
  if (isRecordLayout(source)) node.record = recordSpecOf(source);
  if (options.inRecord?.has(source.id) && isBoundDisplay(source) && source.property) node.recordProperty = propertyName(source);
  // Outside a record layout a bound display shows the open case's value (the runner reads it as the template does).
  else if (isBoundDisplay(source) && source.property) node.boundProperty = propertyName(source);
  if (options.inRecord?.has(source.id) && isBoundDisplay(source) && photoPropertyOf(source)) node.recordPhoto = photoPropertyOf(source);
  return node;
}

/** A template component's values for Run in Pega: each Pega property setting becomes "{.Property}", which the runner
 *  fills with the case's value (escaped), as Pega does with "@P .Property" in a published template; the other settings
 *  keep their values. (Before: the sample value, seen live on 26.1.1, 2026-12-05.) */
export function runnerTemplateValues(pkg: CustomPackage, own: Record<string, unknown> | undefined): Record<string, unknown> {
  const values: Record<string, unknown> = previewValues(pkg, own);
  for (const setting of pkg.settings) {
    if (setting.type !== 'property') continue;
    const path = String(own?.[setting.key] ?? setting.default ?? '').replace(/^@P\s+/, '').replace(/^\./, '').trim();
    if (/^[A-Za-z_][\w.]*$/.test(path)) values[setting.key] = `{.${path}}`;
  }
  return values;
}
export function previewPayload(design: Design, colors: Record<string, string>, options: PreviewOptions): PreviewPayload {
  parseDesign(design);
  // Run in Pega and the Constellation frame show what Pega gets: Classic parts, no conditions on the signed-in person
  // (those are the exported app's only; review 2026-12-23).
  design = classicDesign(design);
  const c = cosmosColors(colors);
  return {
    type: 'studio-preview', version: PREVIEW_VERSION, name: design.name, dark: options.dark,
    theme: cosmosTheme(colors, design.theme.radius, fontStacks[normalizeStyle(design.theme.style).font]),
    forms: embeddedForms(design.root),
    page: { background: c.background, foreground: c.foreground, muted: c.muted, border: c.border, primary: c.primary },
    themeCss: themeCss(design.theme, ':root', '--sc-'),
    css: options.css ?? '',
    styleCss: [styleCss(design.theme.style, colors, previewHooks), usesInteraction(design.root) ? INTERACTION_CSS : '', flatten(design.root).some(item => foldOf(item, design.root)) ? FOLD_CSS : ''].filter(Boolean).join('\n'),
    fontHref: fontHref(normalizeStyle(design.theme.style)),
    root: toPreview(design.root, { ...options, root: design.root, colors, radius: design.theme.radius, custom: design.custom, inRecord: new Set(recordScopes(design.root).keys()), forbidden: forbiddenInRecords(design.root) }),
  };
}
