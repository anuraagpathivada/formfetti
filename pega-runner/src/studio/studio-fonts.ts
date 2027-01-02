// The studio's interface fonts (Geist, Geist Mono, DM Sans, Manrope) served by the runner itself, for the studio CSS it
// draws in snapshot frames (Run in Pega, Preview → Constellation). The studio sends its CSS without its own @font-face
// rules (src/constellation-preview.ts withoutFontFaces): their /assets/… addresses exist only on the studio. Same files
// and ranges as src/fonts.css (checked by src/studio-fonts.test.ts); "studio-fonts" is a webpack alias for the studio's
// node_modules/@fontsource-variable (SIL Open Font License 1.1; see NOTICE). Nothing is fetched from Google.
import geistLatinExt from 'studio-fonts/geist/files/geist-latin-ext-wght-normal.woff2';
import geistLatin from 'studio-fonts/geist/files/geist-latin-wght-normal.woff2';
import geistMonoLatinExt from 'studio-fonts/geist-mono/files/geist-mono-latin-ext-wght-normal.woff2';
import geistMonoLatin from 'studio-fonts/geist-mono/files/geist-mono-latin-wght-normal.woff2';
import dmSansLatinExt from 'studio-fonts/dm-sans/files/dm-sans-latin-ext-wght-normal.woff2';
import dmSansLatin from 'studio-fonts/dm-sans/files/dm-sans-latin-wght-normal.woff2';
import manropeLatinExt from 'studio-fonts/manrope/files/manrope-latin-ext-wght-normal.woff2';
import manropeLatin from 'studio-fonts/manrope/files/manrope-latin-wght-normal.woff2';

/** [family, weight range, file address (emitted by webpack), unicode-range] */
const FACES: [string, string, string, string][] = [
  ['Geist', '100 900', geistLatinExt, 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF'],
  ['Geist', '100 900', geistLatin, 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'],
  ['Geist Mono', '100 900', geistMonoLatinExt, 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF'],
  ['Geist Mono', '100 900', geistMonoLatin, 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'],
  ['DM Sans', '100 1000', dmSansLatinExt, 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF'],
  ['DM Sans', '100 1000', dmSansLatin, 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'],
  ['Manrope', '200 800', manropeLatinExt, 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF'],
  ['Manrope', '200 800', manropeLatin, 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'],
];

/** @font-face rules for the studio fonts, with absolute addresses on the runner (a srcdoc frame resolves them as well). */
export function studioFontsCss(base: string = typeof document === 'undefined' ? '' : document.baseURI): string {
  const address = (file: string) => { try { return new URL(file, base).href; } catch { return file; } };
  return FACES.map(([family, weight, file, range]) => `@font-face{font-family:'${family}';font-style:normal;font-display:swap;font-weight:${weight};src:url('${address(file)}') format('woff2');unicode-range:${range}}`).join('\n');
}
