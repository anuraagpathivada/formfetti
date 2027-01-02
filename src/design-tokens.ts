// Design-token export (backlog "Decisions 2026-12-07" item 8): the design's look as W3C Design Tokens JSON (the
// Design Tokens Community Group format, https://www.designtokens.org/tr/2025.10/format/: `$value` / `$type`,
// groups, `{group.token}` aliases) and as CSS custom properties. Pure: nothing leaves the browser.
//
// What it holds is what the design model holds: the theme's 20 colours (preset + this screen's overrides, resolved
// as the canvas draws them), the corner radius, the gradient when the style uses one, fonts and the type scale,
// the spacing grid, and the component sizes and colours set under Look → Components. Settings left at the theme's
// default are not written (no invented values).
import { resolveTheme, themeTokens, themes } from './themes.ts';
import type { ThemeSettings } from './themes.ts';
import { colourTokens, fontStacks, gradientStops, headingSize, isNeutral, normalizeStyle, spaceSteps, styleLabels } from './style.ts';
import type { ComponentStyles, FontId } from './style.ts';
import type { DesignKitRef } from './design-kits.ts';

/** The format version followed (the DTCG's first stable release). */
export const TOKENS_FORMAT = 'https://www.designtokens.org/tr/2025.10/format/';
const HEX = /^#[0-9a-f]{6}$/i;

export interface Token { $type?: string; $value: unknown; $description?: string }
export interface TokenGroup { $type?: string; $description?: string; $extensions?: Record<string, unknown>; [name: string]: unknown }

/** A colour token value in the 2025.10 format: sRGB components 0–1 plus the hex the studio uses. */
export function colorValue(hex: string, alpha = 1): { colorSpace: 'srgb'; components: [number, number, number]; alpha?: number; hex: string } {
  const channel = (index: number) => Math.round(parseInt(hex.slice(index, index + 2), 16) / 255 * 10000) / 10000;
  return { colorSpace: 'srgb', components: [channel(1), channel(3), channel(5)], ...(alpha < 1 ? { alpha } : {}), hex: hex.toLowerCase() };
}
/** A colour value as CSS: its hex, or rgb() with the alpha when it has one. */
function cssColor(value: { hex: string; alpha?: number }): string {
  if (value.alpha === undefined) return value.hex;
  const [r, g, b] = [1, 3, 5].map(index => parseInt(value.hex.slice(index, index + 2), 16));
  return `rgb(${r} ${g} ${b} / ${value.alpha})`;
}
/** Card shadows as style.ts draws them (two layers of slate #0f172a). */
const SHADOWS = {
  soft: [[1, 2, 0, 0.06], [8, 24, -12, 0.25]],
  strong: [[2, 4, 0, 0.08], [18, 40, -14, 0.45]],
} as const;
const shadowValue = (kind: keyof typeof SHADOWS) => SHADOWS[kind].map(([y, blur, spread, alpha]) => ({ color: colorValue('#0f172a', alpha), offsetX: px(0), offsetY: px(y), blur: px(blur), spread: px(spread) }));
const px = (value: number) => ({ value, unit: 'px' });
const dimension = (value: number, $description?: string): Token => ({ $type: 'dimension', $value: px(value), ...($description ? { $description } : {}) });
/** A colour setting of the Look: a theme token becomes an alias, a fixed colour its own value. */
const colourRef = (ref: string | undefined): Token | undefined => !ref ? undefined
  : (colourTokens as readonly string[]).includes(ref) ? { $type: 'color', $value: `{color.${ref}}` }
  : HEX.test(ref) ? { $type: 'color', $value: colorValue(ref) } : undefined;

/** Font family list from the studio's CSS stack ('system' = the platform's own font). */
function fontFamily(font: FontId): string[] {
  const stack = fontStacks[font] || 'system-ui, sans-serif';
  return stack.split(',').map(part => part.trim().replace(/^'(.*)'$/, '$1')).filter(Boolean);
}

/** Drops undefined members and empty groups. */
function compact(group: Record<string, unknown>): Record<string, unknown> | undefined {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(group)) if (value !== undefined && !(typeof value === 'object' && value !== null && !Array.isArray(value) && !Object.keys(value).length)) out[key] = value;
  return Object.keys(out).some(key => !key.startsWith('$')) ? out : undefined;
}

function componentTokens(components: ComponentStyles): Record<string, unknown> | undefined {
  const num = (value: number | undefined, make: (value: number) => Token) => value === undefined ? undefined : make(value);
  const weight = (value: number | undefined) => num(value, v => ({ $type: 'fontWeight', $value: v }));
  const { button, input, slider, card, heading, badge } = components;
  return compact({
    button: button && compact({
      height: num(button.height, dimension), 'min-width': num(button.minWidth, dimension), 'padding-x': num(button.paddingX, dimension),
      radius: num(button.radius, dimension), 'font-weight': weight(button.weight), background: colourRef(button.primary), text: colourRef(button.primaryText),
    }),
    input: input && compact({
      height: num(input.height, dimension), radius: num(input.radius, dimension), 'border-width': num(input.borderWidth, dimension),
      border: colourRef(input.border), background: colourRef(input.background), focus: colourRef(input.focus),
    }),
    slider: slider && compact({ track: num(slider.track, dimension), 'track-color': colourRef(slider.trackColour), fill: colourRef(slider.fill), thumb: num(slider.thumb, dimension), 'thumb-color': colourRef(slider.thumbColour) }),
    card: card && compact({
      padding: num(card.padding, dimension), radius: num(card.radius, dimension), border: colourRef(card.border), background: colourRef(card.background),
      shadow: card.shadow && card.shadow !== 'none' ? { $type: 'shadow', $value: shadowValue(card.shadow) } : undefined,
    }),
    heading: heading && compact({ 'font-weight': weight(heading.weight), color: colourRef(heading.colour) }),
    badge: badge && compact({ radius: num(badge.radius, dimension), 'font-weight': weight(badge.weight) }),
  });
}

/** The design's look as a W3C Design Tokens document. */
export function designTokens(design: { name: string; theme: ThemeSettings; kit?: DesignKitRef }): TokenGroup {
  const colors = resolveTheme(design.theme);
  const style = normalizeStyle(design.theme.style);
  const preset = themes.find(theme => theme.id === design.theme.theme) ?? themes[0];
  const components = style.components ?? {};
  const color: Record<string, unknown> = { $type: 'color', ...Object.fromEntries(themeTokens.map(token => [token, { $value: colorValue(colors[token]) }])) };
  const usesGradient = !isNeutral(style) && (style.backdrop !== 'plain' || style.gradientButtons || style.gradientAccent);
  if (usesGradient) {
    const [from, to] = gradientStops(style, colors);
    color.gradient = { start: { $value: colorValue(from) }, end: { $value: colorValue(to) } };
  }
  const type = components.type;
  const base = type?.base, ratio = type?.ratio;
  const font = compact({
    family: compact({
      body: style.font !== 'system' ? { $type: 'fontFamily', $value: fontFamily(style.font) } : undefined,
      heading: style.headingFont !== 'body' && style.headingFont !== style.font ? { $type: 'fontFamily', $value: fontFamily(style.headingFont) } : undefined,
    }),
    size: base || ratio ? compact({
      body: dimension(base ?? 16),
      ...Object.fromEntries((['h4', 'h3', 'h2', 'h1'] as const).map((tag, step) => [tag, dimension(headingSize(base ?? 16, (ratio ?? 125) / 100, step + 1))])),
    }) : undefined,
    'line-height': type?.lineHeight ? { $type: 'number', $value: type.lineHeight / 100, $description: 'Body line height (unitless).' } : undefined,
  });
  const unit = components.space?.unit;
  const tokens: TokenGroup = {
    $description: `Design tokens of "${design.name}" from Formfetti (${TOKENS_FORMAT}).`,
    $extensions: { 'studio.constellation': {
      theme: preset.id, dark: preset.dark,
      ...(design.kit ? { kit: { id: design.kit.id, name: design.kit.name, version: design.kit.version } } : {}),
      ...(isNeutral(style) ? {} : { surface: styleLabels.surface[style.surface], density: styleLabels.density[style.density], inputStyle: styleLabels.inputStyle[style.inputStyle], buttonShape: styleLabels.buttonShape[style.buttonShape] }),
    } },
    color,
    radius: { base: dimension(design.theme.radius, 'Corner radius of the theme (cards, inputs, buttons).') },
  };
  if (font) tokens.font = font;
  if (unit) tokens.space = { $type: 'dimension', $description: `Spacing grid: multiples of ${unit}px.`, ...Object.fromEntries([0, 1, 2, 3, 4, 6, 8, 12, 16].map((step, index) => [String(step), { $value: px(spaceSteps(unit)[index]) }])) };
  const parts = componentTokens(components);
  if (parts) tokens.component = parts;
  return tokens;
}

/** The tokens as a JSON file (2-space indented, newline at the end). */
export const tokensJson = (design: Parameters<typeof designTokens>[0]) => JSON.stringify(designTokens(design), null, 2) + '\n';

/** Each token with its path and resolved type, in document order. */
export function flattenTokens(group: TokenGroup, path: string[] = [], inherited?: string): { path: string[]; type: string; value: unknown }[] {
  const type = typeof group.$type === 'string' ? group.$type : inherited;
  const out: { path: string[]; type: string; value: unknown }[] = [];
  for (const [key, value] of Object.entries(group)) {
    if (key.startsWith('$') || !value || typeof value !== 'object') continue;
    const item = value as TokenGroup;
    if ('$value' in item) out.push({ path: [...path, key], type: (typeof item.$type === 'string' ? item.$type : type) ?? '', value: item.$value });
    else out.push(...flattenTokens(item, [...path, key], type));
  }
  return out;
}

const cssName = (path: string[]) => `--${path.join('-')}`;
const fontName = (name: string) => /^[a-z-]+$/i.test(name) ? name : `'${name.replace(/'/g, '')}'`;
/** One token value as CSS (aliases become var() of the token they name). */
function cssValue(type: string, value: unknown): string {
  if (typeof value === 'string' && /^\{[\w.-]+\}$/.test(value)) return `var(${cssName(value.slice(1, -1).split('.'))})`;
  if (type === 'color') return cssColor(value as { hex: string; alpha?: number });
  if (type === 'dimension') { const { value: amount, unit } = value as { value: number; unit: string }; return `${amount}${amount === 0 ? '' : unit}`; }
  if (type === 'fontFamily') return (Array.isArray(value) ? value : [value]).map(name => fontName(String(name))).join(', ');
  if (type === 'shadow') return (value as { color: { hex: string; alpha?: number }; offsetX: { value: number }; offsetY: { value: number }; blur: { value: number }; spread: { value: number } }[])
    .map(layer => `${layer.offsetX.value}px ${layer.offsetY.value}px ${layer.blur.value}px ${layer.spread.value}px ${cssColor(layer.color)}`).join(', ');
  return String(value);
}

/** The tokens as CSS custom properties on one selector (`--color-primary`, `--radius-base`, `--font-size-h1`…). */
export function tokensCss(design: Parameters<typeof designTokens>[0], selector = ':root'): string {
  const lines = flattenTokens(designTokens(design)).map(token => `  ${cssName(token.path)}: ${cssValue(token.type, token.value)};`);
  return `/* Design tokens of "${design.name.replace(/\*\//g, '')}" from Formfetti. */\n${selector} {\n${lines.join('\n')}\n}\n`;
}
