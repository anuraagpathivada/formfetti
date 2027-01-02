// A design kit (or any design theme) as a Pega Constellation theme: the "theme overrides" JSON that Pega's theme rule
// stores and Constellation hands to Cosmos (PCore's getTheme/setTheme; validated against Cosmos'
// themeOverrides.schema.json, the same file Pega serves as `<static>/themeOverrides.schema.json`). With it Pega's own
// screens (portal, case page, worklist, native forms) take the kit's colours, fonts, type scale, spacing and shapes,
// not only the screens designed in the studio.
//
// Only keys from the schema are written, values as Pega's own themes write them (rem lengths, hex colours, number
// radius 9999 for pills). Values Cosmos derives itself (hover shades, "auto" foregrounds) are left to Cosmos, so
// contrast stays Cosmos' job wherever the kit does not set a colour.
import { fontStacks, isWebFont, normalizeStyle, webFonts } from './style.ts';
import type { StyleSettings } from './style.ts';
import { HEX, resolveTheme, themes } from './themes.ts';
import type { ThemeSettings } from './themes.ts';

export interface PegaTheme {
  base: Record<string, unknown>;
  components: Record<string, unknown>;
}
export interface PegaThemeResult {
  /** The JSON Pega stores (theme overrides). */
  theme: PegaTheme;
  /** Light or dark: Pega keeps a separate dark theme. */
  mode: 'light' | 'dark';
  /** What the person still has to know (fonts Pega must load, settings Pega has no key for). */
  notes: string[];
}

/** `color` mixed into `over` (0..1 of color), as #rrggbb. */
const tint = (color: string, amount: number, over: string) => {
  const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const [a, b] = [rgb(color), rgb(over)];
  return `#${a.map((value, i) => Math.round(value * amount + b[i] * (1 - amount)).toString(16).padStart(2, '0')).join('')}`;
};
/** Font families Pega 26.1's portal ships and loads on demand (seen live 2026-11-19 in the Work Portal's font list):
 *  a theme naming one of these needs nothing else. */
export const PEGA_FONTS = ['Inter', 'Inter Tight', 'Lora', 'Monda', 'Montserrat', 'Nunito Sans', 'Open Sans', 'Playfair', 'Poppins', 'Roboto Flex', 'Roboto Mono', 'Roboto Slab', 'Tinos', 'Work Sans'];
/** The nearest studio font Pega 26.1 ships, for each studio font it does not (so the studio, published components and
 *  Pega's own screens can use the same font). */
export const PEGA_FONT_FOR: Record<string, string> = {
  roboto: 'roboto-flex', lato: 'open-sans', 'source-sans-3': 'open-sans', nunito: 'poppins', 'dm-sans': 'inter', manrope: 'inter',
  'ibm-plex-sans': 'inter', geist: 'inter', 'jetbrains-mono': 'roboto-flex', merriweather: 'lora', 'playfair-display': 'lora',
};
/** Fonts of a look that Pega cannot show (body and headings), with the font to use instead. Empty = ready for Pega.
 *  `uploaded`: families the person put into Pega with the font package (src/pega-font-package.ts). */
export function pegaFontProblems(style: StyleSettings, uploaded: readonly string[] = []): { part: 'font' | 'headingFont'; family: string; use: string; useFamily: string }[] {
  const check = (part: 'font' | 'headingFont', id: string) => {
    if (!isWebFont(id as never) || PEGA_FONTS.includes(webFonts[id as keyof typeof webFonts].family) || uploaded.includes(webFonts[id as keyof typeof webFonts].family)) return [];
    const use = PEGA_FONT_FOR[id] ?? 'inter';
    return [{ part, family: webFonts[id as keyof typeof webFonts].family, use, useFamily: webFonts[use as keyof typeof webFonts].family }];
  };
  return [...check('font', style.font), ...(style.headingFont !== 'body' ? check('headingFont', style.headingFont) : [])];
}
/** What to know about a web font in a Pega theme: a theme only names fonts, it cannot bring the font files. */
export const fontNote = (family: string, fallback: string, what: string) => PEGA_FONTS.includes(family)
  ? `${what} use ${family}, which Pega 26.1 ships: nothing to add.`
  : `${what} use ${family}, which Pega does not ship: upload its font files to the application and declare them in the application's pyC11nCustomFonts style sheet, otherwise Pega shows ${fallback}.`;
const rem = (px: number) => `${Math.round((px / 16) * 10000) / 10000}rem`;
/** Cosmos font scales (named ratios used by Pega's themes), nearest to the kit's heading ratio. */
const SCALES: [number, string][] = [[1, 'linear'], [1.125, 'majorSecond'], [1.2, 'minorThird'], [1.25, 'majorThird']];
export const fontScaleFor = (ratio: number) => SCALES.reduce((best, item) => Math.abs(item[0] - ratio) < Math.abs(best[0] - ratio) ? item : best)[1];

/** The kit's look as Pega theme overrides. */
export function pegaTheme(settings: ThemeSettings): PegaThemeResult {
  const colors = resolveTheme(settings);
  const style: StyleSettings = normalizeStyle(settings.style);
  const preset = themes.find(theme => theme.id === settings.theme) ?? themes[0];
  const comp = style.components ?? {};
  const notes: string[] = [];
  const colour = (ref: string | undefined, fallback = '') => !ref ? fallback : HEX.test(ref) ? ref.toLowerCase() : HEX.test(colors[ref as keyof typeof colors] ?? '') ? colors[ref as keyof typeof colors] : fallback;
  const c = (token: keyof typeof colors) => colors[token];
  // Button and form-control radii are multiples of base.border-radius in Cosmos (calc(n * base)), not lengths.
  const baseRadius = Math.max(0, Math.min(24, settings.radius));
  const times = (px: number) => baseRadius ? Math.round((px / baseRadius) * 100) / 100 : 0;
  if (!baseRadius && ((comp.button?.radius ?? 0) > 0 || (comp.input?.radius ?? 0) > 0)) notes.push('The kit’s corner radius is 0, so Pega draws buttons and fields square (Pega sizes their corners from the base radius).');

  const base: Record<string, unknown> = {};
  const font = fontStacks[style.font];
  if (font) {
    base['font-family'] = font;
    if (isWebFont(style.font)) notes.push(fontNote(webFonts[style.font].family, webFonts[style.font].fallback, 'The text'));
  }
  const type = comp.type ?? {};
  if (type.base) base['font-size'] = rem(type.base);
  if (type.ratio) base['font-scale'] = fontScaleFor(type.ratio / 100);
  if (type.lineHeight) base['line-height'] = String(type.lineHeight / 100);
  base['border-radius'] = rem(baseRadius);
  // Cosmos' base spacing is 0.5rem (two steps of a 4px grid): the kit's grid unit × 2.
  if (comp.space?.unit) base.spacing = rem(comp.space.unit * 2);
  base.palette = {
    'brand-primary': c('primary'), interactive: c('primary'),
    'app-background': c('background'), 'primary-background': c('card'), 'secondary-background': c('secondary'),
    'foreground-color': c('card-foreground'), 'border-line': c('border'),
    urgent: c('destructive'), warn: c('warning'), success: c('success'), info: c('muted-foreground'),
    // Pega's dark themes set "dark" (the text tone Cosmos derives from) to the light foreground.
    ...(preset.dark ? { dark: c('foreground') } : {}),
  };
  // Focus rings in the brand colour, the way Pega's own themes set them (a gap in the page colour, then the brand).
  const brand = c('primary');
  const gap = c('background');
  base.shadow = {
    focus: `0 0 0 0.11rem ${gap}, 0 0 0 0.18rem ${brand}, 0 0 0 0.3rem ${brand}1a`,
    'focus-inset': `inset 0 0 0 0.11rem ${gap}, inset 0 0 0 0.18rem ${brand}, inset 0 0 0 0.3rem ${brand}1a`,
    'focus-group': `0 0 0 0.125rem ${brand}66`,
    'focus-group-inset': `inset 0 0 0 0.125rem ${brand}66`,
    'focus-solid': `0 0 0 0.0625rem ${brand}`,
  };

  const components: Record<string, unknown> = {};
  const button: Record<string, unknown> = {};
  const buttonRadius = comp.button?.radius ?? (style.buttonShape === 'pill' ? 9999 : style.buttonShape === 'square' ? 0 : settings.radius);
  button['border-radius'] = buttonRadius >= 9999 ? 9999 : times(buttonRadius);
  if (comp.button?.height) button.height = rem(comp.button.height);
  if (comp.button?.paddingX !== undefined) button.padding = `0 ${rem(comp.button.paddingX)}`;
  if (colour(comp.button?.primary)) button.color = colour(comp.button?.primary);
  button['foreground-color'] = colour(comp.button?.primaryText) || c('primary-foreground');
  components.button = button;

  const control: Record<string, unknown> = {
    'border-color': colour(comp.input?.border, c('input')),
    'border-radius': times(comp.input?.radius ?? (style.inputStyle === 'underline' ? 0 : settings.radius)),
  };
  if (comp.input?.borderWidth !== undefined) control['border-width'] = rem(comp.input.borderWidth);
  const fieldBackground = colour(comp.input?.background) || (style.inputStyle === 'filled' ? c('muted') : '');
  if (fieldBackground) control['background-color'] = fieldBackground;
  components['form-control'] = control;
  if (comp.input?.height) components.input = { height: rem(comp.input.height) };

  const card: Record<string, unknown> = {};
  if (comp.card?.radius !== undefined) card['border-radius'] = rem(comp.card.radius);
  if (comp.card?.padding !== undefined) card.padding = rem(comp.card.padding);
  if (colour(comp.card?.background)) card.background = colour(comp.card?.background);
  if (Object.keys(card).length) components.card = card;

  const headingFont = style.headingFont !== 'body' ? fontStacks[style.headingFont] : '';
  const headingWeight = comp.heading?.weight;
  if (headingFont || headingWeight) {
    const heading = { ...(headingFont ? { 'font-family': headingFont } : {}), ...(headingWeight ? { 'font-weight': headingWeight } : {}) };
    components.text = Object.fromEntries(['h1', 'h2', 'h3', 'h4'].map(level => [level, heading]));
    if (style.headingFont !== 'body' && isWebFont(style.headingFont)) notes.push(fontNote(webFonts[style.headingFont].family, webFonts[style.headingFont].fallback, 'Headings'));
  }
  if (comp.badge?.radius !== undefined) components.badges = { 'border-radius': rem(comp.badge.radius) };

  // The app shell: header on the card colour, navigation on the secondary surface, text in the design's ink.
  components['app-shell'] = {
    header: { 'background-color': c('card'), 'foreground-color': c('card-foreground'), 'border-color': c('border') },
    nav: { background: c('secondary'), 'foreground-color': c('foreground'), 'border-color': c('border') },
  };
  // The case page as Pega's own themes do it: a brand header, the current stage in the brand colour, finished stages
  // in a soft success tone; field labels in the design's ink.
  components['case-view'] = {
    header: { background: brand, 'foreground-color': c('primary-foreground') },
    stages: { status: {
      current: { background: brand, 'foreground-color': c('primary-foreground') },
      completed: { background: tint(c('success'), preset.dark ? 0.25 : 0.15, c('card')), 'foreground-color': preset.dark ? c('foreground') : c('success') },
    } },
  };
  components.label = { 'foreground-color': c('card-foreground') };

  if (style.motion === 'off') notes.push('Motion is off in the kit; Pega keeps its own short transitions.');
  if (style.backdrop !== 'plain' || style.surface === 'glass' || style.gradientButtons) notes.push('Gradients, glass surfaces and gradient buttons stay in studio screens: Pega themes take plain colours.');
  if (comp.slider) notes.push('Slider styles stay in studio screens: Pega themes have no slider settings.');
  return { theme: { base, components }, mode: preset.dark ? 'dark' : 'light', notes };
}

/** File name for the downloaded theme. */
export const pegaThemeFileName = (name: string) => `${(name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'studio')}-pega-theme.json`;

/** Every key path in a theme ("base.palette.interactive"), for checking it against Pega's schema. */
export function themePaths(value: unknown, prefix = ''): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [prefix];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, inner]) => themePaths(inner, prefix ? `${prefix}.${key}` : key));
}

/** Paths in `theme` that Pega's schema does not allow (empty = valid). `schema` is themeOverrides.schema.json. */
export function schemaProblems(theme: unknown, schema: Record<string, unknown>): string[] {
  const problems: string[] = [];
  const walk = (value: unknown, node: Record<string, unknown> | undefined, path: string) => {
    if (!node) { problems.push(`${path}: not in Pega's theme schema`); return; }
    const types = ([] as unknown[]).concat(node.type ?? node.anyOf ? (node.type ?? (node.anyOf as { type: string }[]).map(item => item.type)) : []);
    const kind = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value === 'number' ? (Number.isInteger(value) ? 'integer' : 'number') : typeof value;
    if (types.length && !types.includes(kind) && !(kind === 'integer' && types.includes('number'))) problems.push(`${path}: ${kind}, Pega expects ${types.join(' or ')}`);
    if (kind !== 'object') return;
    const properties = (node.properties ?? {}) as Record<string, Record<string, unknown>>;
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) walk(inner, properties[key] ?? (node.additionalProperties && typeof node.additionalProperties === 'object' ? node.additionalProperties as Record<string, unknown> : undefined), path ? `${path}.${key}` : key);
  };
  walk(theme, schema, '');
  return problems;
}
