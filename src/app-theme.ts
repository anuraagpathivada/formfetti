// "Follow the app's Pega theme" for published components (Pega's guidance: style through the application theme, not
// per component). A template generated with the design's own look is turned into one that takes its colours, radius and
// font from the Cosmos theme of the Pega application it runs in:
// - the template's own <Configuration theme={…}> gets the application's theme (PCore's getEnvironmentInfo().getTheme(),
//   the theme rule's overrides the portal itself draws with) instead of a fixed palette from the design: the published
//   component bundles its own Cosmos, which otherwise draws with Cosmos's default theme, not the portal's;
// - the studio's styling (card, header, design style) reads CSS variables set from the Cosmos theme that Configuration
//   resolves, handed to it as a prop (`$appTheme`): Cosmos 9 nests its own styled-components, so the template's
//   styled-components never sees Cosmos's theme context (live 26.1, 2026-11-22: every colour fell back to the design's).
//   The design's colours are only a fallback when a theme value is missing;
// - the design's web font is not loaded (the theme's font applies; a custom font goes into Pega as a font package).
// What a Pega theme has no setting for keeps the design's values; `themeGaps` lists it for the publish dialog.
import { cosmosColors } from './themes.ts';
import { THEME_MODE_SOURCE } from './readable-colours.ts';
import { followThemeField } from './pega-fields.ts';
import { fontStacks, normalizeStyle } from './style.ts';
import { flatten } from './studio.ts';
import type { Design } from './studio.ts';

export type TemplateLook = 'theme' | 'design';

type Token = keyof ReturnType<typeof cosmosColors>;
/** Studio colour token → CSS variable and the Cosmos palette entry it follows (in priority order for equal colours). */
const TOKENS: { token: Token; name: string; palette?: string; mix?: string }[] = [
  { token: 'primary', name: '--studio-primary', palette: 'brand-primary' },
  { token: 'ring', name: '--studio-ring', palette: 'interactive' },
  { token: 'cardFg', name: '--studio-fg', palette: 'foreground-color' },
  { token: 'foreground', name: '--studio-fg-page', palette: 'foreground-color' },
  { token: 'card', name: '--studio-surface', palette: 'primary-background' },
  { token: 'background', name: '--studio-page', palette: 'app-background' },
  { token: 'secondary', name: '--studio-subtle', palette: 'secondary-background' },
  { token: 'border', name: '--studio-border', palette: 'border-line' },
  { token: 'input', name: '--studio-input', palette: 'border-line' },
  { token: 'destructive', name: '--studio-urgent', palette: 'urgent' },
  { token: 'success', name: '--studio-success', palette: 'success' },
  { token: 'warning', name: '--studio-warn', palette: 'warn' },
  // Pega's theme has no muted-text colour: a blend of its text and surface colours.
  { token: 'muted', name: '--studio-muted', mix: 'color-mix(in srgb, var(--studio-fg) 68%, var(--studio-surface))' },
];
const ROOT = 'export default styled.div(() => css`';
/** Reads the application's theme and hands the Cosmos theme Configuration resolves from it to the studio styling. */
const APP_THEME = `${THEME_MODE_SOURCE}/** The Pega application's theme for the mode: the overrides of its theme rule (getTheme({ type }), Pega's PCore
 *  catalog), which the portal draws with; the light theme when the application has no dark one (none outside Pega). */
const appTheme = (mode: 'light' | 'dark' = 'light'): ComponentProps<typeof Configuration>['theme'] => {
  try {
    const environment = pegaEnvironment();
    const dark = mode === 'dark' ? environment?.getTheme?.({ type: 'dark' }) : undefined;
    return (dark ?? environment?.getTheme?.() ?? undefined) as ComponentProps<typeof Configuration>['theme'];
  } catch {
    return undefined;
  }
};

/** The studio styling with the theme Cosmos resolved (Cosmos may nest its own styled-components: its theme context is not ours). */
function ThemedWrapper({ children }: { children: ReactNode }) {
  const resolved = useTheme();
  return <StyledWrapper $appTheme={resolved}>{children}</StyledWrapper>;
}
`;
const THEME_HELPER = `/** A value of the Pega application's Cosmos theme (the portal's theme), or the design's value when it has none. */
const fromTheme = (theme: unknown, path: string[], fallback: string): string => {
  let value: unknown = theme;
  for (const key of path) value = value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined;
  return typeof value === 'string' && value ? value : fallback;
};
/** A component's corner in the theme: Cosmos keeps button and form-control corners as a multiple of the base radius. */
const themeCorner = (theme: unknown, component: string, fallback: string): string => {
  const base = fromTheme(theme, ['base', 'border-radius'], '');
  let scale: unknown = theme;
  for (const key of ['components', component, 'border-radius']) scale = scale && typeof scale === 'object' ? (scale as Record<string, unknown>)[key] : undefined;
  return base && typeof scale === 'number' ? \`calc(\${base} * \${scale})\` : fallback;
};
`;

/** The generated files of a template, changed to follow the Pega application's theme. Pure; unchanged when the shape is
 * not the one the studio generates (then the design's look stays, which is never wrong, only fixed). */
export function followAppTheme(files: Record<string, string>, colors: Record<string, string>, design: Design): Record<string, string> {
  const index = files['index.tsx'];
  const styles = files['styles.ts'];
  if (!index || !styles || !styles.includes(ROOT)) return files;
  const c = cosmosColors(colors);
  const radius = `${Math.max(0, Math.min(24, design.theme.radius))}px`;
  const stack = fontStacks[normalizeStyle(design.theme.style).font];

  if (!/^const theme = /m.test(index) || !index.includes('<StyledWrapper>') || !/import \{ Configuration\b/.test(index)) return files;
  const rewritten = index
    // The design's fixed palette: the application's theme applies instead.
    .replace(/<Configuration theme=\{theme\} disableDefaultFontLoading>/g, '<Configuration theme={appTheme(useThemeMode())} disableDefaultFontLoading>')
    .replace(/<StyledWrapper>/g, '<ThemedWrapper>')
    .replace(/<\/StyledWrapper>/g, '</ThemedWrapper>')
    // After the renames above: the helper itself draws StyledWrapper.
    // Exactly the theme object (one line in form templates, indented JSON in the snapshot), nothing after it.
    .replace(/^const theme = (?:\{.*\}|\{\n[\s\S]*?\n\});\n/m, APP_THEME)
    .replace(/import \{ Configuration\b/, 'import { Configuration, useTheme')
    // useThemeMode's hooks, added to the template's React import once.
    .replace(/^import \{ ([^}]*) \} from 'react';$/m, (_line, names: string) => {
      const list = names.split(',').map(name => name.trim()).filter(Boolean);
      for (const hook of ['useEffect', 'useState']) if (!list.includes(hook)) list.push(hook);
      return `import { ${list.join(', ')} } from 'react';`;
    })
    .replace(/^import type \{ ReactNode \} from 'react';\n/m, '')
    .replace(/^import \{ Configuration\b/m, "import type { ComponentProps, ReactNode } from 'react';\nimport { Configuration")
    // The design's web font: the theme's font applies.
    .replace(/\/\*\* Web fonts of the design style;[^\n]*\n(?:const FONT_HREF[^\n]*\n)if \(typeof document[\s\S]*?\n}\n/, '');
  // A template without a React value import (the snapshot) gets one for useThemeMode's hooks.
  const nextIndex = /^import \{[^}]*\buseState\b[^}]*\} from 'react';$/m.test(rewritten) ? rewritten
    : rewritten.replace(/^import type \{ ComponentProps, ReactNode \} from 'react';$/m, "import { useEffect, useState } from 'react';\nimport type { ComponentProps, ReactNode } from 'react';");

  const seen = new Map<string, string>();
  for (const { token, name } of TOKENS) if (!seen.has(c[token].toLowerCase())) seen.set(c[token].toLowerCase(), name);
  const head = styles.indexOf(ROOT) + ROOT.length;
  const body = styles.slice(head)
    // A part's own "--studio-border: #e4e4e7" would become "--studio-border: var(--studio-border)": a variable that
    // refers to itself is invalid, so the part lost the colour (seen live 2026-12-03: a custom component's border was
    // gone in the portal). Such a declaration is dropped; the part inherits the theme's value from the wrapper.
    .replace(/(--studio-[a-z-]+):\s*(#[0-9a-f]{6})\b;?\s?/gi, (declaration, property: string, hex: string) => seen.get(hex.toLowerCase()) === property ? '' : declaration)
    // A part's own token pointing at another theme name must not go through var(): the two vocabularies share names
    // (--studio-muted is muted TEXT in the template, a muted BACKGROUND for your own components), so
    // "--studio-muted: var(--studio-subtle); --studio-muted-foreground: var(--studio-muted)" made muted text the background
    // colour (D8, seen live 2026-12-09: "3 of 5" #f5f5f5 on white). Such a declaration gets the theme value itself.
    .replace(/(--studio-[a-z-]+):\s*(#[0-9a-f]{6})\b(;?)/gi, (declaration, property: string, hex: string, end: string) => {
      const name = seen.get(hex.toLowerCase());
      const entry = name ? TOKENS.find(item => item.name === name) : undefined;
      if (!entry) return declaration;
      return `${property}: ${entry.mix ?? `\${fromTheme($appTheme, ['base', 'palette', '${entry.palette}'], '${c[entry.token]}')}`}${end}`;
    })
    .replace(/#[0-9a-f]{6}\b/gi, hex => { const name = seen.get(hex.toLowerCase()); return name ? `var(${name})` : hex; })
    .replace(new RegExp(`border-radius: ${radius}`, 'g'), 'border-radius: var(--studio-radius)');
  // The design's font family gives way to the theme's (the system font has no stack of its own: nothing to replace).
  const themed = (stack ? body.split(stack).join('inherit') : body)
    // Form controls take the theme's form-control corner (Pega's own fields beside them do too).
    .replace(/(:is\(input, select, textarea\)[^{]*\{[^}]*?border-radius: )var\(--studio-radius\)/g, '$1var(--studio-control-radius)');
  const variables = [
    ...TOKENS.map(entry => entry.mix ? `  ${entry.name}: ${entry.mix};` : `  ${entry.name}: \${fromTheme($appTheme, ['base', 'palette', '${entry.palette}'], '${c[entry.token]}')};`),
    `  --studio-radius: \${fromTheme($appTheme, ['base', 'border-radius'], '${radius}')};`,
    `  --studio-control-radius: \${themeCorner($appTheme, 'form-control', '${radius}')};`,
    `  --studio-button-radius: \${themeCorner($appTheme, 'button', '.375rem')};`,
  ].join('\n');
  const nextStyles = `${styles.slice(0, styles.indexOf(ROOT))}${THEME_HELPER}export default styled.div<{ $appTheme?: unknown }>(({ $appTheme }) => css\`\n  /* Colours and radius follow the Pega application's theme (Formfetti: Follow the app's theme). */\n${variables}\n${themed}`;
  // Controls the template draws itself (embedded fields): the theme's corners instead of the studio's fixed one.
  const fields = Object.fromEntries(Object.entries(files)
    .filter(([name]) => /^EmbeddedField\w*Styles\.ts$/.test(name))
    // Text, help text and edges from the theme's text colour (Readable by default, point 3): edges reach 3:1 on
    // Pega's card in light and dark mode.
    .map(([name, source]) => [name, followThemeField(source)
      .replace(/(transparent\); border-radius: )\.375rem;/, '$1var(--studio-control-radius, .375rem);')
      .replace(/(\.studio-tags \{[^}]*?border-radius: )\.375rem;/, '$1var(--studio-control-radius, .375rem);')
      .replace(/(\n  button \{ border: 1px solid currentColor; border-radius: )\.375rem;/, '$1var(--studio-button-radius, .375rem);')]));
  return { ...files, ...fields, 'index.tsx': nextIndex, 'styles.ts': nextStyles };
}

/** What a Pega theme cannot carry for this design (kept as designed when the template follows the app's theme). */
export function themeGaps(design: Design): string[] {
  const style = normalizeStyle(design.theme.style);
  const nodes = flatten(design.root);
  const gaps: string[] = [];
  if (nodes.some(node => node.gradient) || style.backdrop !== 'plain' || style.gradientButtons || style.gradientAccent) gaps.push('gradients');
  if (Object.keys(style.components ?? {}).length) gaps.push('component styles (slider, badge, card and button details)');
  if (style.buttonShape !== 'theme' || style.inputStyle !== 'outlined') gaps.push('button and input shapes from the design style');
  if (nodes.some(node => node.color || node.background || node.borderColor)) gaps.push('colours set on single components');
  if (nodes.some(node => ['chart', 'gauge', 'kanban', 'calendar', 'map', 'carousel'].includes(node.kind))) gaps.push('the colours drawn inside charts, gauges and other pictures');
  return gaps;
}
