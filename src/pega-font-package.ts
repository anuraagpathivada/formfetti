// "Font package for Pega": everything Pega needs to show a design font it does not ship (Pega's docs: upload each WOFF2
// as a Binary File rule in directory webwb, one per weight, then declare them with @font-face in the application's
// pyC11nCustomFonts.css text file; Pega 8.4+ reads them at `webwb/<file>`). The studio builds the files, the CSS and the
// steps; the person uploads them in Pega and ticks "uploaded", after which Use in Pega exports the theme with that font.
// The font files come from Google Fonts (the same files the studio's preview loads), Latin subset, one per weight.
import { fontWeights, isWebFont, webFonts } from './style.ts';
import type { StyleSettings } from './style.ts';
import { PEGA_FONTS } from './pega-theme.ts';

export interface PackageFont {
  id: string;
  family: string;
  weights: number[];
  /** One file holds every weight (a variable font): one Binary File rule and one @font-face with a weight range. */
  variable?: boolean;
}

/** Design fonts (body, headings) that Pega does not ship, with the weights the studio uses. */
export function packageFonts(style: StyleSettings): PackageFont[] {
  const ids = [style.font, style.headingFont === 'body' ? '' : style.headingFont].filter((id, index, all) => !!id && all.indexOf(id) === index);
  return ids.flatMap(id => {
    if (!isWebFont(id) || PEGA_FONTS.includes(webFonts[id].family)) return [];
    return [{ id, family: webFonts[id].family, weights: [...fontWeights(id)], ...(webFonts[id].variable ? { variable: true } : {}) }];
  });
}

/** The file (and Binary File rule) name of one weight, or of the whole variable font: letters and digits only, as
 * Pega's rule names need. */
export const fontFileName = (family: string, weight?: number) => `${family.replace(/[^A-Za-z0-9]+/g, '')}${weight ?? ''}`;
/** The files of a font: one per weight, or one for a variable font. */
const filesOf = (font: PackageFont) => font.variable ? [{ name: fontFileName(font.family), weight: `${Math.min(...font.weights)} ${Math.max(...font.weights)}` }]
  : font.weights.map(weight => ({ name: fontFileName(font.family, weight), weight: String(weight) }));

/** The pyC11nCustomFonts.css text: one @font-face per weight, read from Pega's webwb directory. */
export function fontFaceCss(fonts: PackageFont[]): string {
  return fonts.flatMap(font => filesOf(font).map(file => `@font-face {
  font-family: '${font.family}';
  font-style: normal;
  font-weight: ${file.weight};
  font-display: swap;
  src: url(webwb/${file.name}.woff2) format('woff2');
}`)).join('\n\n') + '\n';
}

/** Step-by-step text for Pega (Dev Studio), checked against Pega's docs for custom fonts. */
export function fontSteps(fonts: PackageFont[], ruleSet = ''): string {
  const files = fonts.flatMap(font => filesOf(font).map(file => `${file.name}.woff2`));
  return [
    `Font package for Pega: ${fonts.map(font => font.family).join(' and ')}`,
    '',
    'Pega does not ship this font. To show it on Pega\'s own screens and in components that follow the app\'s theme:',
    '',
    `1. In Dev Studio: Create → Technical → Binary File, once for each file below (${files.length} in all).`,
    `   App Name (Directory): webwb · File type (extension): woff2 · Name: the file name without .woff2${ruleSet ? ` · Ruleset: ${ruleSet}` : ' · Ruleset: an unlocked ruleset of your application'}.`,
    '   Upload the file and save.',
    ...files.map(file => `   - ${file}`),
    '',
    '2. Open the text file rule pyC11nCustomFonts (App Name webwb, type css; every Constellation application has it).',
    '   Save it into the same ruleset if it is not yours yet (Save as), paste the contents of pyC11nCustomFonts.css and save.',
    '',
    '3. Back in Formfetti: Look → Kit → Use in Pega, tick "I uploaded the font to Pega", then take the theme to',
    '   Pega (Copy JSON, Download or Push to a theme rule). Reload the portal.',
    '',
    'The font\'s licence travels with it: the files come from Google Fonts (SIL Open Font License); keep the licence with',
    'them in Pega.',
    '',
  ].join('\n');
}

/** The Google Fonts stylesheet address for these weights (WOFF2 for current browsers). */
export const googleCss = (font: PackageFont) => `https://fonts.googleapis.com/css2?family=${encodeURIComponent(font.family).replace(/%20/g, '+')}:wght@${font.weights.join(';')}&display=swap`;

/** The Latin WOFF2 address per weight in a Google Fonts stylesheet (it lists one block per subset, Latin last). */
export function latinFiles(css: string): Map<number, string> {
  const found = new Map<number, string>();
  const blocks = css.split('/*').map(block => block.trim());
  for (const block of blocks) {
    if (!/^latin \*\//.test(block)) continue;
    const weight = Number(/font-weight:\s*(\d+)/.exec(block)?.[1]);
    const url = /src:\s*url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.woff2)\)/.exec(block)?.[1];
    if (weight && url) found.set(weight, url);
  }
  return found;
}

/** Fetches the WOFF2 file of every weight. Throws with plain words when one is missing. */
export async function fontFiles(fonts: PackageFont[], get: (url: string) => Promise<{ ok: boolean; status: number; text: () => Promise<string>; arrayBuffer: () => Promise<ArrayBuffer> }> = url => fetch(url)): Promise<Record<string, Uint8Array>> {
  const files: Record<string, Uint8Array> = {};
  for (const font of fonts) {
    const css = await get(googleCss(font));
    if (!css.ok) throw new Error(`Google Fonts did not answer for ${font.family} (${css.status}).`);
    const urls = latinFiles(await css.text());
    // A variable font: Google serves the same file for every weight, so it is fetched (and uploaded) once.
    for (const weight of font.variable ? font.weights.slice(0, 1) : font.weights) {
      const url = urls.get(weight);
      if (!url) throw new Error(`Google Fonts has no ${font.family} ${weight} file.`);
      const file = await get(url);
      if (!file.ok) throw new Error(`Could not download ${font.family} ${weight} (${file.status}).`);
      files[`${fontFileName(font.family, font.variable ? undefined : weight)}.woff2`] = new Uint8Array(await file.arrayBuffer());
    }
  }
  return files;
}

/** Fonts the person said are in Pega (this browser), per Pega server, so Use in Pega exports the theme with them. */
const uploadedKey = (server: string) => `constellation-studio.pega-fonts-uploaded.${server || 'none'}`;
export function uploadedFonts(server: string, storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): string[] {
  try { const list = JSON.parse(storage?.getItem(uploadedKey(server)) ?? '[]'); return Array.isArray(list) ? list.filter(item => typeof item === 'string') : []; } catch { return []; }
}
export function setUploaded(server: string, family: string, on: boolean, storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = globalThis.localStorage): string[] {
  const next = [...new Set([...uploadedFonts(server, storage).filter(item => item !== family), ...(on ? [family] : [])])];
  try { storage?.setItem(uploadedKey(server), JSON.stringify(next)); } catch { /* storage blocked: the tick lasts for this page only */ }
  return next;
}
