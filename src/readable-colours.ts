// Readable by default, point 2: a component published
// with "Keep the design's own colours" (look 'design') gets its colours corrected for Pega's light AND dark mode.
// A design colour used for text, field edges or (Pega fields inside the design's card) the card itself that fails WCAG
// 2.1 AA against Pega's surfaces is published as the nearest passing shade of the same hue (colour-math.ts
// nearestReadable). One shade when one works in both modes; otherwise the shade switches with the portal's mode
// (CSS variables set by studio-mode.ts, which reads the mode the way "Follow the app's Pega theme" does: the
// portal's "<portal>-theme-mode" choice, else the computer's colour scheme; THEME_MODE_SOURCE below, shared with app-theme.ts).
// Pega's surfaces are the documented Cosmos 8.5.0 values in pega-surfaces.ts (never guessed).
//
// Two places a published part can sit:
//  - 'card': a form template (and everything drawn inside it) paints the design's card. Its text and field edges
//    sit on that card. With Pega's own fields inside (Publishing mode "Pega fields") the card must also carry Pega's
//    text colour of each mode (seen live 2026-12-07, 26.1.1 dark: "Recipe capture date" white on the white card, 1:1).
//  - 'page': a field component or a data widget placed straight in a Pega view paints no background: its text and
//    field edges sit on Pega's page and card (seen live: the design's rgb(24, 24, 27) on the dark page, 1.4:1).
// The person can keep a colour as designed ("Use my colour anyway", Design.keepColours); Checks then report it
// (rule 'pega-dark-mode').
// Since 2026-12-08 (user: "a warning to ask to check pega's dark and light themes before so that it is still legible..
// rather than following one") nothing is adjusted unless the design asks for it ("Make it readable for me",
// Design.readableColours): by default every failing colour is kept as designed and reported, with the advice to check
// the step in Pega's light and dark mode (keptColoursOf).
import { contrastOf, mixOver, nearestReadable, normalHex, worstContrast } from './colour-math.ts';
import { PEGA_SURFACES } from './pega-surfaces.ts';

export type ReadableContext = 'card' | 'page';
export type ReadableMode = 'light' | 'dark';
/** The design colours the correction may change (themes.ts tokens). */
export const READABLE_TOKENS = ['card', 'card-foreground', 'foreground', 'muted-foreground', 'input'] as const;
export type ReadableToken = typeof READABLE_TOKENS[number];
/** The colours a publish keeps as designed: all of them unless the design asks the studio to make them readable
 *  ("Make it readable for me", Design.readableColours), then only those kept one by one ("Use my colour anyway"). */
export function keptColoursOf(design: { readableColours?: boolean; keepColours?: readonly string[] }): readonly string[] {
  return design.readableColours === true ? design.keepColours ?? [] : READABLE_TOKENS;
}
export const isReadableToken = (value: unknown): value is ReadableToken => (READABLE_TOKENS as readonly unknown[]).includes(value);

export interface ColourFix {
  token: ReadableToken;
  /** 'text' 4.5:1 (1.4.3), 'edge' 3:1 (1.4.11 field edges), 'surface': the card under Pega's own field text (4.5:1). */
  role: 'text' | 'edge' | 'surface';
  need: number;
  /** The design's colour. */
  from: string;
  /** What is published in each mode (equal = one shade for both; equal to `from` in a mode it already passes). */
  light: string;
  dark: string;
  /** The person chose "Use my colour anyway": published as `from` (Checks report it). */
  kept?: boolean;
  /** Worst contrast of the design's colour and of the published one, per mode, against what it sits on there. */
  before: Record<ReadableMode, number>;
  after: Record<ReadableMode, number>;
}
export interface ReadablePlan { context: ReadableContext; pegaFields: boolean; fixes: ColourFix[] }

const MODES: readonly ReadableMode[] = ['light', 'dark'];
const surfaceOf = (mode: ReadableMode) => PEGA_SURFACES.find(item => item.mode === mode)!;
const round = (value: number) => Number.isFinite(value) ? Math.round(value * 100) / 100 : value;

/**
 * Which design colours fail on Pega's light or dark surfaces, and the shade each is published in.
 * colors: the design's resolved theme (token → hex). pegaFields: Pega's own fields are drawn inside the design's card.
 * keep: tokens the person keeps as designed.
 */
export function readablePlan(colors: Record<string, string>, options: { context: ReadableContext; pegaFields?: boolean; keep?: readonly string[] }): ReadablePlan {
  const { context } = options;
  const pegaFields = context === 'card' && options.pegaFields === true;
  const keep = new Set(options.keep ?? []);
  const fixes: ColourFix[] = [];
  const published = (token: ReadableToken, mode: ReadableMode) => {
    const fix = fixes.find(item => item.token === token);
    return fix ? fix[mode] : normalHex(colors[token]) ?? '';
  };
  const fixToken = (token: ReadableToken, role: ColourFix['role'], need: number, against: (mode: ReadableMode) => string[] | null) => {
    const from = normalHex(colors[token]);
    if (!from) return;
    const backgrounds = { light: against('light'), dark: against('dark') };
    const worst = (color: string, mode: ReadableMode) => backgrounds[mode] ? worstContrast(color, backgrounds[mode]!) : Infinity;
    const passes = (color: string, mode: ReadableMode) => worst(color, mode) >= need;
    if (MODES.every(mode => passes(from, mode))) return;
    const before = { light: round(worst(from, 'light')), dark: round(worst(from, 'dark')) };
    if (keep.has(token)) { fixes.push({ token, role, need, from, light: from, dark: from, kept: true, before, after: before }); return; }
    const nearest = (mode: ReadableMode) => passes(from, mode) ? from : nearestReadable(from, backgrounds[mode]!, need) ?? from;
    let light = nearest('light'), dark = nearest('dark');
    // Failing in both modes: one shade for both when one exists (no switch needed); a colour that already reads in one
    // mode stays as designed there.
    if (light !== dark && !passes(from, 'light') && !passes(from, 'dark')) {
      const single = nearestReadable(from, [...backgrounds.light ?? [], ...backgrounds.dark ?? []], need);
      if (single) light = dark = single;
    }
    fixes.push({ token, role, need, from, light, dark, before, after: { light: round(worst(light, 'light')), dark: round(worst(dark, 'dark')) } });
  };
  const pegaSurfaces = (mode: ReadableMode) => [surfaceOf(mode).page, surfaceOf(mode).card];
  if (context === 'card') {
    if (pegaFields) fixToken('card', 'surface', 4.5, mode => [surfaceOf(mode).text]);
    const card = (mode: ReadableMode) => published('card', mode);
    const designCard = normalHex(colors.card) ?? '';
    // Text on the card is the design's own concern (Checks 'contrast') until the card itself changes for a mode.
    for (const token of ['card-foreground', 'foreground', 'muted-foreground'] as const) fixToken(token, 'text', 4.5, mode => card(mode) && card(mode) !== designCard ? [card(mode)] : null);
    // Field edges reach 3:1 against the card in both modes (point 3).
    fixToken('input', 'edge', 3, mode => card(mode) ? [card(mode)] : null);
  } else {
    for (const token of ['foreground', 'muted-foreground'] as const) fixToken(token, 'text', 4.5, pegaSurfaces);
    fixToken('input', 'edge', 3, pegaSurfaces);
  }
  return { context, pegaFields, fixes };
}

/** True when the plan publishes a colour that differs between Pega's light and dark mode (needs the mode switch). */
export const needsModeSwitch = (plan: ReadablePlan) => plan.fixes.some(fix => !fix.kept && fix.light !== fix.dark);
/** The fixes that change what is published (kept colours excluded). */
export const adjusted = (plan: ReadablePlan) => plan.fixes.filter(fix => !fix.kept && (fix.light !== fix.from || fix.dark !== fix.from));

// Stand-in colours for a mode-switching token while the generators run (they only accept hex): replaced afterwards
// by a CSS variable in stylesheets and by the light shade elsewhere. Chosen so no design is likely to use them; a
// design that does is detected and the next one is used.
const SENTINELS = Array.from({ length: 16 }, (_, index) => `#fe01${(0xa0 + index).toString(16)}`);
const variableOf = (token: ReadableToken) => `--studio-readable-${token}`;

/** Reads the portal's light or dark mode (generated code: "Follow the app's Pega theme", app-theme.ts, and the generated studio-mode.ts below). */
export const THEME_MODE_SOURCE = `type PegaEnvironment = { getTheme?: (options?: { type: 'light' | 'dark' }) => unknown; getPortalName?: () => string | undefined };
const pegaEnvironment = (): PegaEnvironment | undefined => (window as unknown as { PCore?: { getEnvironmentInfo?: () => PegaEnvironment } }).PCore?.getEnvironmentInfo?.();
/** The portal's light or dark mode ('26 Light / Dark / System switch). An explicit choice is kept by Pega in the browser
 *  under "<portal name>-theme-mode" (not in Pega's documented API; accepted 2026-12-05, Constellation 101 C14); without
 *  one the portal follows the computer (System). */
const themeMode = (): 'light' | 'dark' => {
  try {
    const portal = pegaEnvironment()?.getPortalName?.();
    const chosen = portal ? window.localStorage.getItem(\`\${portal}-theme-mode\`) : null;
    if (chosen === 'light' || chosen === 'dark') return chosen;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
};
/** Draws again when the mode changes: the computer's setting (its change event), a choice made in another tab (storage
 *  event), and the portal's own switch in this tab, which Pega announces nowhere (live 26.1.1: no event, the template kept
 *  its colours), so the choice is read again every second; an unchanged mode does not draw again. */
const useThemeMode = (): 'light' | 'dark' => {
  const [mode, setMode] = useState(themeMode);
  useEffect(() => {
    const update = () => setMode(themeMode());
    const query = window.matchMedia?.('(prefers-color-scheme: dark)');
    query?.addEventListener?.('change', update);
    window.addEventListener('storage', update);
    const timer = window.setInterval(update, 1000);
    return () => { query?.removeEventListener?.('change', update); window.removeEventListener('storage', update); window.clearInterval(timer); };
  }, []);
  return mode;
};
`;

export const STUDIO_MODE_FILE = 'studio-mode.ts';

/**
 * Runs `generate` with the plan's colours and makes the files switch shades with the portal's mode where the plan
 * needs it. Returns null when it cannot (no generated wrapper to carry the mode: the caller falls back to the theme
 * look).
 */
export function generateReadable(colors: Record<string, string>, plan: ReadablePlan, generate: (colors: Record<string, string>) => Record<string, string>): Record<string, string> | null {
  const next = { ...colors };
  const split = new Map<string, ColourFix>();
  const taken = new Set(Object.values(colors).map(value => (normalHex(value) ?? value).toLowerCase()));
  const free = SENTINELS.filter(value => !taken.has(value));
  for (const fix of plan.fixes) {
    if (fix.kept) continue;
    if (fix.light === fix.dark) { next[fix.token] = fix.light; continue; }
    const sentinel = free.shift();
    if (!sentinel) return null;
    next[fix.token] = sentinel;
    split.set(sentinel, fix);
  }
  const files = generate(next);
  if (!split.size) return files;
  const alphaPattern = new RegExp(`(${[...split.keys()].join('|')})([0-9a-f]{2})?\\b`, 'gi');
  const isStylesheet = (name: string, text: string) => name.endsWith('.ts') && text.includes("from 'styled-components'");
  let carriers = 0;
  const out: Record<string, string> = {};
  for (const [name, text] of Object.entries(files)) {
    if (isStylesheet(name, text)) {
      const replaced = text.replace(alphaPattern, (_match, sentinel: string, alpha?: string) => {
        const fix = split.get(sentinel.toLowerCase())!;
        return alpha ? `color-mix(in srgb, var(${variableOf(fix.token)}, ${fix.light}) ${Math.round(parseInt(alpha, 16) / 2.55)}%, transparent)` : `var(${variableOf(fix.token)}, ${fix.light})`;
      });
      // The dark shades, on the wrapper that carries the portal's mode (data-studio-mode, studio-mode.ts).
      const dark = [...split.values()].map(fix => `${variableOf(fix.token)}: ${fix.dark};`).join(' ');
      out[name] = replaced.replace(/(export default styled(?:\.div|\([A-Za-z]+\))(?:\(\(\) => css)?`)/, `$1\n  /* Readable in Pega's dark mode (Formfetti: design colours adjusted for readability). */\n  &[data-studio-mode='dark'] { ${dark} }`);
      continue;
    }
    let replaced = text.replace(alphaPattern, (_match, sentinel: string, alpha?: string) => `${split.get(sentinel.toLowerCase())!.light}${alpha ?? ''}`);
    if (name.endsWith('.tsx') && /^import StyledWrapper from (['"][^'"]+['"]);$/m.test(replaced)) {
      carriers += 1;
      replaced = replaced.replace(/^import StyledWrapper from (['"][^'"]+['"]);$/m, "import StudioStyledWrapper from $1;\nimport { withStudioMode } from './studio-mode';");
      // After the last import: the wrapper that carries the portal's mode, under the name the component uses.
      const imports = [...replaced.matchAll(/^import\b[\s\S]*?;[ \t]*$/gm)];
      const end = imports.length ? imports[imports.length - 1].index! + imports[imports.length - 1][0].length : 0;
      replaced = `${replaced.slice(0, end)}\n\n/** Carries the portal's light or dark mode, so the design's colours switch to their readable shade. */\nconst StyledWrapper = withStudioMode(StudioStyledWrapper);${replaced.slice(end)}`;
    }
    out[name] = replaced;
  }
  if (!carriers) return null;
  return { ...out, [STUDIO_MODE_FILE]: studioModeFile() };
}

/** The generated helper: the portal's mode on a styled wrapper (data-studio-mode="light" | "dark"). */
export function studioModeFile(): string {
  return `// Generated by Formfetti: the portal's light or dark mode on the template's wrapper, so colours the studio
// adjusted for readability switch with it (CSS: &[data-studio-mode='dark']).
import { createElement, useEffect, useState } from 'react';
import type { ComponentType } from 'react';

${THEME_MODE_SOURCE}
/** The wrapper with the portal's mode as data-studio-mode. */
export function withStudioMode<T>(Wrapper: T): T {
  function StudioMode(props: Record<string, unknown>) {
    return createElement(Wrapper as unknown as ComponentType<Record<string, unknown>>, { ...props, 'data-studio-mode': useThemeMode() });
  }
  return StudioMode as unknown as T;
}
`;
}

/** What may not read, in plain words, for the warning before a publish with the design's own colours. */
export function describeRisk(fix: ColourFix): string {
  const modes = (['light', 'dark'] as const).filter(mode => fix.before[mode] < fix.need);
  const ratio = Math.min(...modes.map(mode => fix.before[mode]));
  // The template gives Pega's labels and inherited text the design's text colour (seen live 2026-12-08, RC-27002: dark
  // mode, labels rgb(24, 24, 27) on the white card, Pega's fields keep their dark fill); only Pega text with a colour of
  // its own keeps the mode's colour on the card (seen 2026-12-07: a date label white on white).
  if (fix.role === 'surface') return `In Pega's ${modes.join(' and ')} mode: the card ${fix.from} (${fix.token}). Labels take the design's text colour, but Pega text with a colour of its own stays ${modes.includes('dark') ? 'white' : 'black'} there (${ratio}:1; needs ${fix.need}:1).`;
  const what = fix.role === 'edge' ? 'field edges' : 'text';
  return `In Pega's ${modes.join(' and ')} mode: ${what} ${fix.from} (${fix.token}) at ${ratio}:1; needs ${fix.need}:1.`;
}

/** A plain line per adjusted colour, for the publish sheet and the Look panel. */
export function describeFix(fix: ColourFix): string {
  const what = fix.role === 'edge' ? 'field edges' : fix.role === 'surface' ? 'behind Pega’s own field text' : 'text';
  if (fix.kept) return `${fix.token} (${what}) kept as ${fix.from}: ${fix.before.light < fix.need ? `${fix.before.light}:1 in light mode` : `${fix.before.dark}:1 in dark mode`}, needs ${fix.need}:1.`;
  const shades = fix.light === fix.dark ? fix.light : `${fix.light === fix.from ? 'as designed' : fix.light} in light mode, ${fix.dark === fix.from ? 'as designed' : fix.dark} in dark mode`;
  return `${fix.token} (${what}) ${fix.from} → ${shades} (now ${Math.min(fix.after.light, fix.after.dark)}:1 or more; needs ${fix.need}:1).`;
}

/** True for the stand-in colours generateReadable uses while generating (they are replaced afterwards). */
export const isStandIn = (color: string | undefined) => !!color && SENTINELS.includes(color.toLowerCase());

/**
 * How strongly a field edge drawn as `color-mix(in srgb, currentColor N%, transparent)` must take the text colour to
 * reach 3:1 (WCAG 2.1 1.4.11) on Pega's page and card in both modes, with Pega's text colour of that mode as
 * currentColor ("Follow the app's Pega theme"). Computed from pega-surfaces.ts, in steps of 5.
 */
export function themeEdgeMix(): number {
  for (let percent = 5; percent <= 100; percent += 5) {
    const ok = PEGA_SURFACES.every(surface => [surface.page, surface.card].every(bg => (contrastOf(mixOver(surface.text, percent / 100, bg), bg) ?? 0) >= 3));
    if (ok) return percent;
  }
  return 100;
}
export const THEME_EDGE_MIX = themeEdgeMix();
/** The CSS of a theme-following field edge. */
export const THEME_EDGE = `color-mix(in srgb, currentColor ${THEME_EDGE_MIX}%, transparent)`;

/**
 * A field edge in the design's colours that reaches 3:1 against what the field sits on (point 3): the design's input
 * colour, or the nearest shade of it that passes. A stand-in colour (mode-switching, generateReadable) is left alone:
 * the plan already made it pass in each mode.
 */
export function readableEdge(input: string | undefined, backgrounds: readonly (string | undefined)[]): string {
  const edge = normalHex(input) ?? '#e4e4e7';
  if (isStandIn(edge) || backgrounds.some(isStandIn)) return edge;
  const usable = backgrounds.map(normalHex).filter((bg): bg is string => !!bg);
  return nearestReadable(edge, usable, 3) ?? edge;
}
/** Pega's page and card in both modes (where a part that paints no background of its own sits). */
export const PEGA_BACKGROUNDS: readonly string[] = PEGA_SURFACES.flatMap(surface => [surface.page, surface.card]);

/** Contrast of a published colour against Pega's surface of a mode (tests and the Look panel). */
export const contrastOnPega = (color: string, mode: ReadableMode, surface: 'page' | 'card' | 'text' = 'card') => contrastOf(color, surfaceOf(mode)[surface]) ?? 0;
