// Clickable prototypes: a screen or a whole case flow as static screens someone clicks through (Back / Next, stages),
// without Pega and without the studio. Two ways to share:
//  * a self-contained HTML file (prototypeFile): works offline, anywhere;
//  * a private link from the online studio (src/prototype-share.ts): the same screens stored in the database, opened
//    at /prototype.html#<token> by anyone with the link, who can leave comments per screen.
// Each screen is the design's static blueprint markup (blueprintFiles) in a frame that cannot run scripts. The markup is
// cleaned again (cleanScreenHtml) before it is stored and before it is drawn, whoever produced it.
import { blueprintFiles } from './studio.ts';
import type { Design } from './studio.ts';
import { fontHref, fontStacks, normalizeStyle } from './style.ts';
import { resolveTheme, themeCss } from './themes.ts';
import { MAX_SCREENS, PROTOTYPE_CSS, PROTOTYPE_VERSION, SCREEN_CSP, cleanCss, cleanScreenHtml, mountPrototype } from './prototype-viewer.ts';
import type { PrototypeData } from './prototype-viewer.ts';
export * from './prototype-viewer.ts';

/** One screen to include: the design and where it sits in the flow. */
export interface ScreenInput { id: string; title: string; stage?: string; design: Design }

/** The whole prototype as JSON (the database refuses more). */
export const MAX_PROTOTYPE_BYTES = 4_000_000;
const clean = (text: unknown, max: number) => typeof text === 'string' ? text.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '';

/** A design as one stand-alone static page (theme colours, fonts, the blueprint layout). */
export function screenDocument(design: Design): string {
  const style = normalizeStyle(design.theme.style);
  const href = fontHref(style);
  const font = style.font === 'system' ? 'system-ui, sans-serif' : fontStacks[style.font];
  const colors = resolveTheme(design.theme);
  const body = blueprintFiles(design, false)['template.html'];
  return cleanScreenHtml(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${href ? `<link rel="stylesheet" href="${href.replace(/"/g, '&quot;')}">` : ''}
<style>${themeCss(design.theme, ':root', '--sc-')}html,body{margin:0;background:${colors.background};color:${colors.foreground}}body{font-family:${font};padding:24px}</style>
</head><body>${body}</body></html>`).replace('<head>', '<head><meta charset="utf-8">');
}

/** The prototype's data: screens in order, each a static page. */
/** css: the studio's stylesheet (in the browser: every same-origin rule), so rich components keep their look. */
export function buildPrototype(name: string, screens: ScreenInput[], now = new Date(), css = ''): PrototypeData {
  if (!screens.length) throw new Error('Nothing to share: add a screen first.');
  if (screens.length > MAX_SCREENS) throw new Error(`A prototype holds at most ${MAX_SCREENS} screens.`);
  const data: PrototypeData = {
    version: PROTOTYPE_VERSION, name: clean(name, 120) || 'Prototype', created: now.toISOString(),
    ...(css ? { css: cleanCss(css) } : {}),
    screens: screens.map(screen => ({ id: clean(screen.id, 80), title: clean(screen.title, 120) || clean(screen.design.name, 120) || 'Screen', stage: clean(screen.stage, 120), html: screenDocument(screen.design) })),
  };
  if (new TextEncoder().encode(JSON.stringify(data)).length > MAX_PROTOTYPE_BYTES) throw new Error('This prototype is too large to share (pictures make screens large): share fewer screens or use smaller pictures.');
  return data;
}

const scriptJson = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

/** A downloaded prototype: one HTML file with the screens and the viewer, nothing loaded from elsewhere but fonts. */
export function prototypeFile(data: PrototypeData): string {
  const title = data.name.replace(/[<>&"]/g, character => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[character]!);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · prototype</title>
<style>${PROTOTYPE_CSS}</style>
</head><body><div id="prototype"></div>
<script>
// Clickable prototype made with Formfetti. Screens are static: nothing is sent anywhere.
const data = ${scriptJson(data)};
const mountPrototype = ${mountPrototype.toString()};
const cleanScreenHtml = ${cleanScreenHtml.toString()};
mountPrototype(document.getElementById('prototype'), data, undefined, cleanScreenHtml, ${scriptJson(SCREEN_CSP)});
</script>
</body></html>
`;
}

export const prototypeFileName = (name: string) => `${(name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'prototype')}-prototype.html`;
