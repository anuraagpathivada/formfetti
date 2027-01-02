export const themeTokens = [
  'background', 'foreground', 'card', 'card-foreground', 'popover', 'popover-foreground',
  'primary', 'primary-foreground', 'secondary', 'secondary-foreground', 'muted', 'muted-foreground',
  'accent', 'accent-foreground', 'destructive', 'success', 'warning', 'border', 'input', 'ring',
] as const;
export type ThemeToken = typeof themeTokens[number];
export interface Theme { id: string; label: string; dark: boolean; colors: Record<ThemeToken, string> }

const light = (primary: string, primaryForeground = '#ffffff', accent = '#f4f4f5'): Record<ThemeToken, string> => ({
  background: '#ffffff', foreground: '#18181b', card: '#ffffff', 'card-foreground': '#18181b',
  popover: '#ffffff', 'popover-foreground': '#18181b', primary, 'primary-foreground': primaryForeground,
  // Text-safe: 4.5:1 on white and on their own 10–15 % tints (badges, trends), muted text 4.5:1 on muted (audited
  // with axe-core, npm run audit:a11y).
  secondary: '#f4f4f5', 'secondary-foreground': '#18181b', muted: '#f4f4f5', 'muted-foreground': '#67676f',
  accent, 'accent-foreground': '#18181b', destructive: '#b91c1c', success: '#166534', warning: '#a14a07',
  border: '#e4e4e7', input: '#e4e4e7', ring: primary,
});

const dark = (primary: string, primaryForeground: string, background: string, card: string, muted: string, foreground: string, mutedForeground: string): Record<ThemeToken, string> => ({
  background, foreground, card, 'card-foreground': foreground, popover: card, 'popover-foreground': foreground,
  primary, 'primary-foreground': primaryForeground, secondary: muted, 'secondary-foreground': foreground,
  muted, 'muted-foreground': mutedForeground, accent: muted, 'accent-foreground': foreground,
  destructive: '#f87171', success: '#4ade80', warning: '#fbbf24', border: muted, input: muted, ring: primary,
});

export const themes: Theme[] = [
  { id: 'constellation', label: 'Constellation', dark: false, colors: light('#7c5cc4', '#ffffff', '#f3effb') },
  // The button black is not the text black: "Follow the app's Pega theme" (src/app-theme.ts) tells them apart by value,
  // and equal ones drew every text in the Pega application's brand colour (found 2026-12-29).
  { id: 'neutral', label: 'Neutral', dark: false, colors: light('#27272a', '#fafafa') },
  { id: 'ocean', label: 'Ocean', dark: false, colors: light('#2563eb', '#ffffff', '#eff6ff') },
  { id: 'forest', label: 'Forest', dark: false, colors: light('#15803d', '#ffffff', '#f0fdf4') },
  { id: 'rose', label: 'Rose', dark: false, colors: light('#e11d48', '#ffffff', '#fff1f2') },
  { id: 'cosmos', label: 'Pega Cosmos', dark: false, colors: { ...light('#076bc9', '#ffffff', '#e8f1fb'), foreground: '#1f2933', 'card-foreground': '#1f2933', border: '#cfd6de', input: '#9aa5b1', 'muted-foreground': '#52606d' } },
  { id: 'indigo', label: 'Indigo', dark: false, colors: light('#4f46e5', '#ffffff', '#eef2ff') },
  { id: 'teal', label: 'Teal', dark: false, colors: light('#0f766e', '#ffffff', '#f0fdfa') },
  { id: 'sunset', label: 'Sunset', dark: false, colors: light('#c2410c', '#ffffff', '#fff7ed') },
  { id: 'amber', label: 'Amber', dark: false, colors: light('#b45309', '#ffffff', '#fffbeb') },
  { id: 'grape', label: 'Grape', dark: false, colors: light('#9333ea', '#ffffff', '#faf5ff') },
  { id: 'slate', label: 'Slate', dark: false, colors: { ...light('#334155', '#ffffff', '#f1f5f9'), background: '#f8fafc', muted: '#f1f5f9', secondary: '#e2e8f0', border: '#e2e8f0', input: '#cbd5e1', 'muted-foreground': '#64748b' } },
  { id: 'banking', label: 'Banking', dark: false, colors: { ...light('#0b3d91', '#ffffff', '#eef3fb'), success: '#166534', warning: '#a14a07', 'muted-foreground': '#5b6472' } },
  { id: 'healthcare', label: 'Healthcare', dark: false, colors: { ...light('#0e7490', '#ffffff', '#ecfeff'), background: '#fbfdfe' } },
  { id: 'contrast', label: 'High contrast', dark: false, colors: {
    background: '#ffffff', foreground: '#000000', card: '#ffffff', 'card-foreground': '#000000',
    popover: '#ffffff', 'popover-foreground': '#000000', primary: '#0040a8', 'primary-foreground': '#ffffff',
    secondary: '#e6e6e6', 'secondary-foreground': '#000000', muted: '#f0f0f0', 'muted-foreground': '#333333',
    accent: '#e6eefb', 'accent-foreground': '#000000', destructive: '#b00020', success: '#006b2c', warning: '#8a4b00',
    border: '#000000', input: '#000000', ring: '#0040a8',
  } },
  { id: 'midnight', label: 'Midnight', dark: true, colors: {
    background: '#09090b', foreground: '#fafafa', card: '#111114', 'card-foreground': '#fafafa',
    popover: '#111114', 'popover-foreground': '#fafafa', primary: '#a78bfa', 'primary-foreground': '#18181b',
    secondary: '#27272a', 'secondary-foreground': '#fafafa', muted: '#27272a', 'muted-foreground': '#a1a1aa',
    accent: '#27272a', 'accent-foreground': '#fafafa', destructive: '#f87171', success: '#4ade80', warning: '#fbbf24',
    border: '#27272a', input: '#3f3f46', ring: '#a78bfa',
  } },
  { id: 'nord', label: 'Nord', dark: true, colors: dark('#88c0d0', '#2e3440', '#2e3440', '#3b4252', '#434c5e', '#eceff4', '#d8dee9') },
  { id: 'dusk', label: 'Dusk', dark: true, colors: dark('#f472b6', '#1a1625', '#16131f', '#221d30', '#2e2840', '#f5f3ff', '#b8b0cc') },
  { id: 'carbon-dark', label: 'Graphite', dark: true, colors: dark('#4589ff', '#ffffff', '#161616', '#262626', '#393939', '#f4f4f4', '#c6c6c6') },
  { id: 'emerald-night', label: 'Emerald night', dark: true, colors: dark('#34d399', '#052e1c', '#06110d', '#0c1f17', '#173226', '#ecfdf5', '#a7c4b5') },
];
export const themeIds = themes.map(theme => theme.id);
export const HEX = /^#[0-9a-f]{6}$/i;
/** The theme colours Constellation (Cosmos) components need, with safe fallbacks for missing or invalid tokens. */
export function cosmosColors(colors: Record<string, string>) {
  const color = (token: string, fallback: string) => HEX.test(colors[token] ?? '') ? colors[token] : fallback;
  return {
    primary: color('primary', '#4f46e5'), primaryFg: color('primary-foreground', '#ffffff'), background: color('background', '#ffffff'),
    card: color('card', '#ffffff'), cardFg: color('card-foreground', '#18181b'), foreground: color('foreground', '#18181b'),
    muted: color('muted-foreground', '#71717a'), border: color('border', '#e4e4e7'), input: color('input', '#e4e4e7'),
    ring: color('ring', '#4f46e5'), destructive: color('destructive', '#dc2626'), success: color('success', '#16a34a'),
    warning: color('warning', '#d97706'), secondary: color('secondary', '#f4f4f5'),
  };
}
/** Cosmos `Configuration` theme from the studio theme: used by published FORM templates and the Constellation preview. */
export function cosmosTheme(colors: Record<string, string>, radius: number, fontFamily = '') {
  const c = cosmosColors(colors);
  return {
    base: {
      ...(fontFamily ? { 'font-family': fontFamily } : {}),
      palette: {
        'brand-primary': c.primary, interactive: c.primary, 'primary-background': c.card, 'secondary-background': c.secondary,
        'foreground-color': c.cardFg, 'border-line': c.input, urgent: c.destructive, success: c.success, warn: c.warning,
      },
      'border-radius': `${Math.max(0, Math.min(24, radius)) / 16}rem`,
    },
  };
}

export interface ThemeSettings {
  theme: string;
  radius: number;
  /** Legacy single primary override; kept for older designs. */
  primary: string;
  /** Per-token colour overrides on top of the preset. */
  overrides?: Partial<Record<ThemeToken, string>>;
  /** Motion, surfaces, gradients, density, font, control shapes (src/style.ts). Missing = the neutral look. */
  style?: import('./style.ts').StyleSettings;
}
/** Token pairs shown in the theme editor. */
export const tokenGroups: [string, ThemeToken[]][] = [
  ['Primary button', ['primary', 'primary-foreground']],
  ['Secondary button', ['secondary', 'secondary-foreground']],
  ['Accent / hover', ['accent', 'accent-foreground']],
  ['Page', ['background', 'foreground']],
  ['Card', ['card', 'card-foreground']],
  ['Muted', ['muted', 'muted-foreground']],
  ['Borders & inputs', ['border', 'input', 'ring']],
  ['Status', ['destructive', 'success', 'warning']],
];

export function resolveTheme(settings: ThemeSettings): Record<ThemeToken, string> {
  const base = themes.find(theme => theme.id === settings.theme) ?? themes[0];
  const colors = { ...base.colors };
  if (HEX.test(settings.primary)) Object.assign(colors, { primary: settings.primary, ring: settings.primary, 'primary-foreground': readableOn(settings.primary) });
  for (const [token, value] of Object.entries(settings.overrides ?? {})) {
    if (themeTokens.includes(token as ThemeToken) && HEX.test(value)) colors[token as ThemeToken] = value;
  }
  return colors;
}

/** Picks black or white text for the best contrast on a background colour. */
export function readableOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255)
    .map(value => value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#18181b' : '#ffffff';
}

/** CSS custom properties for a theme. The studio prefixes them to avoid clashing with its own chrome. */
export function themeCss(settings: ThemeSettings, selector = ':root', prefix = '--'): string {
  const colors = resolveTheme(settings);
  const rules = themeTokens.map(token => `  ${prefix}${token}: ${colors[token]};`);
  rules.push(`  ${prefix}radius: ${settings.radius / 16}rem;`);
  return `${selector} {\n${rules.join('\n')}\n}`;
}
