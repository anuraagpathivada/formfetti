// Colour maths for readability (Readable by default, 2026-12-07): WCAG 2.x contrast between hex colours and the
// nearest shade of the same hue that reaches a contrast ratio. No imports, so the publish code (studio-export,
// pega-dx, pega-data) and pega-surfaces can use it without import cycles.
//
// Shades move along OKLCH lightness (Björn Ottosson's Oklab, https://bottosson.github.io/posts/oklab/): hue stays,
// chroma is kept where sRGB allows it and reduced only as far as needed to stay in gamut.

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** #rrggbb in lower case, or null when the text is not a 3- or 6-digit hex colour. */
export function normalHex(text: string | undefined | null): string | null {
  const match = HEX.exec((text ?? '').trim());
  if (!match) return null;
  const full = match[1].length === 3 ? match[1].split('').map(c => c + c).join('') : match[1];
  return `#${full.toLowerCase()}`;
}
const channels = (hex: string) => [0, 2, 4].map(i => parseInt(hex.slice(1 + i, 3 + i), 16) / 255);

/** WCAG 2.x relative luminance (the same formula as editing.ts contrastRatio). */
export function luminanceOf(text: string): number | null {
  const hex = normalHex(text);
  if (!hex) return null;
  const [r, g, b] = channels(hex).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG 2.x contrast ratio of two hex colours, or null when either is not one. */
export function contrastOf(a: string, b: string): number | null {
  const la = luminanceOf(a), lb = luminanceOf(b);
  if (la === null || lb === null) return null;
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}
/** The lowest contrast of a colour against every background (Infinity when there is none). */
export function worstContrast(color: string, backgrounds: readonly string[]): number {
  return Math.min(...backgrounds.map(bg => contrastOf(color, bg) ?? 0));
}

const toLinear = (c: number) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
const toGamma = (c: number) => c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;

/** OKLCH of a hex colour: lightness 0–1, chroma, hue in radians. */
export function oklchOf(hex: string): [number, number, number] {
  const [r, g, b] = channels(normalHex(hex) ?? '#000000').map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  return [L, Math.hypot(A, B), Math.atan2(B, A)];
}
function linearOf(L: number, C: number, h: number): [number, number, number] {
  const A = C * Math.cos(h), B = C * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
}
const inGamut = (rgb: number[]) => rgb.every(c => c >= -1e-6 && c <= 1 + 1e-6);
/** The hex colour at an OKLCH lightness, with the hue kept and the chroma reduced only as far as sRGB needs. */
export function hexAtLightness(L: number, C: number, h: number): string {
  const lightness = Math.max(0, Math.min(1, L));
  let chroma = C;
  if (!inGamut(linearOf(lightness, chroma, h))) {
    let low = 0, high = C;
    for (let i = 0; i < 24; i++) { const mid = (low + high) / 2; if (inGamut(linearOf(lightness, mid, h))) low = mid; else high = mid; }
    chroma = low;
  }
  const rgb = linearOf(lightness, chroma, h).map(c => Math.round(Math.max(0, Math.min(1, toGamma(Math.max(0, c)))) * 255));
  return `#${rgb.map(c => c.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * The nearest shade of the same hue (OKLCH lightness, smallest change first) that reaches `need`:1 against every
 * background; the colour itself when it already does; null when no shade of it does (then neither black nor white
 * reaches it on all of them).
 */
export function nearestReadable(color: string, backgrounds: readonly string[], need: number): string | null {
  const hex = normalHex(color);
  if (!hex) return null;
  const passes = (candidate: string) => worstContrast(candidate, backgrounds) >= need;
  if (!backgrounds.length || passes(hex)) return hex;
  const [L, C, h] = oklchOf(hex);
  for (let step = 1; step <= 400; step++) {
    const found = [L - step / 400, L + step / 400]
      .filter(value => value >= 0 && value <= 1)
      .map(value => hexAtLightness(value, C, h))
      .filter(passes)
      // Both directions reach it at the same distance: the one with more contrast to spare.
      .sort((a, b) => worstContrast(b, backgrounds) - worstContrast(a, backgrounds));
    if (found.length) return found[0];
  }
  for (const end of ['#000000', '#ffffff']) if (passes(end)) return end;
  return null;
}

/** The colour seen when `top` is drawn at `alpha` (0–1) over the opaque `bottom` (CSS color-mix in sRGB with transparent). */
export function mixOver(top: string, alpha: number, bottom: string): string {
  const a = channels(normalHex(top) ?? '#000000'), b = channels(normalHex(bottom) ?? '#ffffff');
  return `#${a.map((c, i) => Math.round((c * alpha + b[i] * (1 - alpha)) * 255).toString(16).padStart(2, '0')).join('')}`;
}
