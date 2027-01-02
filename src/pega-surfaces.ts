// Pega's own page, card, text and border colours in the portal's light and dark mode, and the readability findings for
// a design that keeps its own colours in Pega ("Keep the design's own colours", look 'design').
//
// Source (documented values, not guesses): @pega/cosmos-react-core 8.5.0, lib/theme/themeDefinition.json
// (base.palette: app-background #e9eef3, primary-background #ffffff, foreground-color via palette.dark #000000,
// border-line #cfcfcf) and lib/theme/themes/aries2023DarkTheme.json (app-background #222222, primary-background
// #333333, foreground-color "white", border-line #939393). Aries 2023 Dark is the theme the DIY Recipe Tracker portal
// used when the problem was seen live (26.1.1, 2026-12-07). Other dark themes (e.g. Bootes 2025 Dark, app-background
// #212535) differ; only Aries is checked here.
//
// Seen live 2026-12-07 (26.1.1, portal in dark mode): a template published with the design's own colours drew the
// Recipe title value in rgb(24, 24, 27) on Pega's dark page (1.4:1); the 4 fields of Upload Recipe Photos had no
// border and a fill equal to the page (1:1); Enter Recipe Details drew the design's light card with Pega's own fields
// inside, which switched to the dark mode's white text.
import { contrastOf as contrastRatio } from './colour-math.ts';

export interface PegaSurface { mode: 'light' | 'dark'; theme: string; page: string; card: string; text: string; border: string }

export const PEGA_SURFACES: readonly PegaSurface[] = [
  { mode: 'light', theme: 'Cosmos base (light)', page: '#e9eef3', card: '#ffffff', text: '#000000', border: '#cfcfcf' },
  { mode: 'dark', theme: 'Aries 2023 Dark', page: '#222222', card: '#333333', text: '#ffffff', border: '#939393' },
];

export interface SurfaceFinding {
  /** 'text': the design's text on Pega's page or card; 'field': a field's border/fill against Pega's surface;
   *  'pega-fields': Pega's own fields (their mode's text colour) on the design's card. */
  kind: 'text' | 'field' | 'pega-fields';
  mode: 'light' | 'dark';
  theme: string;
  ratio: number;
  need: number;
  /** The two colours compared (foreground first). */
  colors: [string, string];
}

const worst = (fg: string, backgrounds: string[]) => backgrounds
  .map(bg => ({ bg, ratio: contrastRatio(fg, bg) }))
  .filter((item): item is { bg: string; ratio: number } => item.ratio !== null)
  .sort((a, b) => a.ratio - b.ratio)[0];

/**
 * What stops reading well in Pega's light or dark mode when the design keeps its own colours.
 * colors: the design's resolved theme (token → hex). pegaFields: the form publishes with Pega's own fields inside the
 * design's layout (Publishing mode "Pega fields"), so those fields take Pega's colours for the portal's mode.
 */
export function surfaceFindings(colors: Record<string, string>, options: { pegaFields?: boolean } = {}): SurfaceFinding[] {
  const found: SurfaceFinding[] = [];
  // The design's colours were made for its own background: a light design is checked against Pega's dark mode, a dark
  // design against the light one (its own mode is the canvas's contrast checks' job, rules 'contrast'/'theme-contrast').
  const background = colors.background ?? colors.card ?? '#ffffff';
  const designIsLight = (contrastRatio('#000000', background) ?? 21) >= (contrastRatio('#ffffff', background) ?? 1);
  for (const surface of PEGA_SURFACES.filter(item => item.mode === (designIsLight ? 'dark' : 'light'))) {
    // Text the design draws where it paints no background of its own sits on Pega's page or card.
    const text = colors.foreground ? worst(colors.foreground, [surface.page, surface.card]) : undefined;
    if (text && text.ratio < 4.5) found.push({ kind: 'text', mode: surface.mode, theme: surface.theme, ratio: text.ratio, need: 4.5, colors: [colors.foreground, text.bg] });
    // A field must be told apart from what is around it (WCAG 1.4.11, 3:1): by its border or by its fill.
    const edges = [colors.border, colors.input].filter(Boolean);
    const field = edges.map(edge => worst(edge, [surface.page, surface.card])).filter(Boolean).sort((a, b) => b!.ratio - a!.ratio)[0];
    if (field && field.ratio < 3) found.push({ kind: 'field', mode: surface.mode, theme: surface.theme, ratio: field.ratio, need: 3, colors: [edges[0], field.bg] });
    // Pega's own fields draw their mode's text colour; inside the design's own card that colour must still read.
    if (options.pegaFields && colors.card) {
      const ratio = contrastRatio(surface.text, colors.card);
      if (ratio !== null && ratio < 4.5) found.push({ kind: 'pega-fields', mode: surface.mode, theme: surface.theme, ratio, need: 4.5, colors: [surface.text, colors.card] });
    }
  }
  return found;
}
