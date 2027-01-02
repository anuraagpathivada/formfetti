// One colour in, a whole app theme out (App pages → App shell → "One colour"; owner's shells brainstorm 2026-12-22).
// A hue and a mood (calm or vivid) give every theme token for light AND dark: page, cards, muted areas, lines, text,
// muted text, the accent and the text on it. OKLCH lightness steps look even across hues (Björn Ottosson's Oklab), but
// OKLCH alone does not promise contrast, so each pair is MEASURED (WCAG 2.x) and its lightness nudged until it passes:
// body and muted text 4.5:1 on every surface they sit on, text on the accent 4.5:1, the accent and lines of controls
// 3:1 against the page. Status colours (red, green, amber) are fixed, so "finished" always looks finished.
import { contrastOf, hexAtLightness, oklchOf } from './colour-math.ts';
import { themeTokens } from './themes.ts';
import type { ThemeToken } from './themes.ts';

export type HueMood = 'calm' | 'vivid';
export interface HueChoice { hue: number; mood: HueMood }
export type HueTokens = Record<ThemeToken, string>;

/** A stored choice, or undefined when it is not one (hue 0–359, a known mood). */
export function hueChoiceOf(value: unknown): HueChoice | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { hue, mood } = value as Record<string, unknown>;
  if (typeof hue !== 'number' || !Number.isFinite(hue) || hue < 0 || hue >= 360) return undefined;
  // Rounded first, then on the circle: 359.6 is 0, never 360.
  return { hue: Math.round(hue) % 360, mood: mood === 'vivid' ? 'vivid' : 'calm' };
}
/** The hue of a colour (#rrggbb), for a brand colour; a grey gives the default blue. */
/** Whether a colour has a hue at all: black, white and greys do not, so no look can be made from them. */
export const hasHue = (hex: string) => oklchOf(hex)[1] >= 0.02;
export function hueOfColour(hex: string): number {
  const [, C, h] = oklchOf(hex); // h in radians
  return C < 0.02 || !Number.isFinite(h) ? 250 : Math.round(((h * 180 / Math.PI) % 360 + 360) % 360) % 360;
}

const ratio = (a: string, b: string) => contrastOf(a, b) ?? 0;
/** The colour at lightness L, moved by step until it reaches `need` against every background (at most 60 steps). */
function readable(L: number, C: number, h: number, backgrounds: readonly string[], need: number, step: number): string {
  let colour = hexAtLightness(L, C, h);
  for (let i = 0; i < 60 && backgrounds.some(bg => ratio(colour, bg) < need); i++) {
    L = Math.min(1, Math.max(0, L + step));
    colour = hexAtLightness(L, C, h);
  }
  return colour;
}

/** Status colours: red, green and amber whatever the hue, so a status reads the same in every app. Their lightness is
 *  still measured against this palette's surfaces (4.5:1, they are used for text such as error messages) and nudged. */
const STATUS = {
  light: { destructive: '#dc2626', success: '#15803d', warning: '#b45309' },
  dark: { destructive: '#f87171', success: '#4ade80', warning: '#fbbf24' },
};
function readableStatus(hex: string, surfaces: readonly string[], dark: boolean): string {
  const [L, C, h] = oklchOf(hex);
  return readable(L, C, h, surfaces, 4.5, dark ? 0.01 : -0.01);
}

function tokens(choice: HueChoice, dark: boolean): HueTokens {
  const h = choice.hue * Math.PI / 180; // colour-math works in radians
  const vivid = choice.mood === 'vivid';
  const tint = vivid ? 2 : 1;
  const page = hexAtLightness(dark ? 0.17 : 0.985, (dark ? 0.014 : 0.006) * tint, h);
  const card = hexAtLightness(dark ? 0.21 : 1, dark ? 0.016 * tint : 0, h);
  const muted = hexAtLightness(dark ? 0.26 : 0.955, (dark ? 0.02 : 0.014) * tint, h);
  const surfaces = [page, card, muted];
  // Text darkens (light) or lightens (dark) until it reads on every surface.
  const text = readable(dark ? 0.95 : 0.22, 0.012 * tint, h, surfaces, 7, dark ? 0.01 : -0.01);
  const mutedText = readable(dark ? 0.74 : 0.5, 0.025 * tint, h, surfaces, 4.5, dark ? 0.01 : -0.01);
  // Lines of controls: 3:1 against the page and cards (WCAG 1.4.11).
  const border = readable(dark ? 0.42 : 0.72, 0.03 * tint, h, [page, card], 3, dark ? 0.01 : -0.01);
  const divider = hexAtLightness(dark ? 0.3 : 0.9, 0.02 * tint, h);
  // The accent: its own text (white on light themes, the page colour on dark) at 4.5:1, and 3:1 against the page.
  const chroma = vivid ? 0.19 : 0.12;
  const onAccent = dark ? page : '#ffffff';
  // Moving away from the page (darker on light, lighter on dark) raises both ratios, so the second step keeps the first's.
  let primary = readable(dark ? 0.74 : 0.55, chroma, h, [onAccent], 4.5, dark ? 0.01 : -0.01);
  if (ratio(primary, page) < 3) primary = readable(oklchOf(primary)[0], chroma, h, [page], 3, dark ? 0.01 : -0.01);
  const accentFill = hexAtLightness(dark ? 0.3 : 0.94, (dark ? 0.04 : 0.03) * tint, h);
  const accentText = readable(dark ? 0.9 : 0.3, 0.05 * tint, h, [accentFill], 4.5, dark ? 0.01 : -0.01);
  const status = Object.fromEntries(Object.entries(dark ? STATUS.dark : STATUS.light).map(([token, hex]) => [token, readableStatus(hex, surfaces, dark)]));
  const out: Partial<HueTokens> = {
    background: page, foreground: text, card, 'card-foreground': text, popover: card, 'popover-foreground': text,
    primary, 'primary-foreground': onAccent, secondary: muted, 'secondary-foreground': text, muted, 'muted-foreground': mutedText,
    accent: accentFill, 'accent-foreground': accentText, border: divider, input: border, ring: primary, ...status,
  };
  return Object.fromEntries(themeTokens.map(token => [token, out[token]!])) as HueTokens;
}

/** The palette of a choice, light and dark. */
export function huePalette(choice: HueChoice): { light: HueTokens; dark: HueTokens } {
  return { light: tokens(choice, false), dark: tokens(choice, true) };
}

/** Every pair the palette promises, with its measured contrast and the ratio it must reach (for the studio and tests). */
export function hueChecks(palette: HueTokens): { pair: string; ratio: number; need: number }[] {
  const pairs: [string, ThemeToken, ThemeToken, number][] = [
    ['Text on the page', 'foreground', 'background', 4.5], ['Text on cards', 'card-foreground', 'card', 4.5],
    ['Text on muted areas', 'foreground', 'muted', 4.5], ['Muted text on the page', 'muted-foreground', 'background', 4.5],
    ['Muted text on cards', 'muted-foreground', 'card', 4.5], ['Muted text on muted areas', 'muted-foreground', 'muted', 4.5],
    ['Text on the accent', 'primary-foreground', 'primary', 4.5], ['Accent on the page', 'primary', 'background', 3],
    ['Field edges on the page', 'input', 'background', 3], ['Hover text', 'accent-foreground', 'accent', 4.5],
    ...(['destructive', 'success', 'warning'] as const).flatMap(token => (['background', 'card', 'muted'] as const).map(surface => [`${token === 'destructive' ? 'Red' : token === 'success' ? 'Green' : 'Amber'} on ${surface === 'background' ? 'the page' : surface === 'card' ? 'cards' : 'muted areas'}`, token, surface, 4.5] as [string, ThemeToken, ThemeToken, number])),
  ];
  return pairs.map(([pair, a, b, need]) => ({ pair, ratio: Math.round(ratio(palette[a], palette[b]) * 100) / 100, need }));
}

const block = (selector: string, palette: HueTokens, prefix: string, extra = '') =>
  `${selector} { ${extra}${themeTokens.map(token => `${prefix}${token}: ${palette[token]};`).join(' ')} ${prefix}radius: 0.625rem; }`;

/** The exported app's CSS for the look: light colours, and dark ones when the app or the person picks dark. */
export function hueCss(choice: HueChoice): string {
  const { light, dark } = huePalette(choice);
  return `\n/* The app's look: one colour (hue ${choice.hue}, ${choice.mood}; App pages → App shell). */
${block(':root[data-shell="hue"]:not(.dark)', light, '--')}
${block(':root[data-shell="hue"].dark', dark, '--', 'color-scheme: dark; ')}
:root[data-shell="hue"] body { background: var(--background); color: var(--foreground); }
`;
}
/** The studio's App preview: the same colours as --sc- variables on the canvas sheet. */
export function huePreviewCss(choice: HueChoice, dark: boolean): string {
  const { light, dark: night } = huePalette(choice);
  return block('.canvas-sheet.sc-scope.app-look', dark ? night : light, '--sc-');
}
