// Design kits: one named look (palette, heading/body fonts, type scale, spacing, control sizes, radius, component
// styles) applied to a screen or to every screen of a case type. A kit is a ThemeSettings snapshot plus the
// principles that explain it; applying one writes its theme into the design (so every export and Pega target keeps
// reading design.theme as before) and remembers the kit's theme as `design.kit.base`. What the screen changes after
// that is its own override (kit → screen), and per-component colours stay component overrides (screen → component).
// Updating to a newer kit version keeps the screen's overrides.
//
// Starting kits follow the principles of DESIGN.md files from VoltAgent/awesome-claude-design (getdesign.md, MIT):
// the values are those files' tokens mapped onto the studio's theme, with open-licence fonts in place of brand fonts.
// The names describe the look; the source is credited on each kit.
//
// Kit library: same rules as your own components. Anyone adds a draft and can use it
// at once; it is submitted once its checks pass; the space's owner approves it for the team; an approved version
// stays in use while a newer one is reviewed. Signed in, drafts sync as items of kind 'kit' and decisions come from
// the database (component_approvals, written only by the owner).
import { activeSpace, localChanged, scopedKey, uniqueName } from './scope.ts';
import { normalizeStyle, neutralStyle, spaceSteps } from './style.ts';
import type { StyleSettings } from './style.ts';
import { resolveTheme, themeIds, themeTokens } from './themes.ts';
import type { ThemeSettings, ThemeToken } from './themes.ts';

export interface KitSource { name: string; url: string; licence: string }
export interface DesignKit {
  id: string;
  name: string;
  /** One line on the look. */
  description: string;
  /** Do / don't rules a designer (and AI assist) follows with this kit. */
  principles: string[];
  theme: ThemeSettings;
  version: number;
  status: 'draft' | 'submitted' | 'approved';
  /** Where the principles come from (starting kits). */
  source?: KitSource;
  builtIn?: boolean;
}
/** What a design remembers about its kit. */
export interface DesignKitRef { id: string; name: string; version: number; base: ThemeSettings }

const HEX = /^#[0-9a-f]{6}$/i;
const luminance = (hex: string) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** WCAG 2.x contrast ratio of two #rrggbb colours (0 when one is not a colour). */
const contrastRatio = (a: string, b: string) => { if (!HEX.test(a) || !HEX.test(b)) return 0; const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const clean = (text: unknown, max: number) => typeof text === 'string' ? text.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '';

/** A valid theme from anything (kit files, the database, older studios). */
export function parseKitTheme(value: unknown): ThemeSettings {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  if (!themeIds.includes(String(raw.theme))) throw new Error('The kit’s base theme is unknown.');
  const radius = typeof raw.radius === 'number' && Number.isInteger(raw.radius) && raw.radius >= 0 && raw.radius <= 24 ? raw.radius : 8;
  const overrides: Partial<Record<ThemeToken, string>> = {};
  if (raw.overrides && typeof raw.overrides === 'object') for (const [token, hex] of Object.entries(raw.overrides)) if (themeTokens.includes(token as ThemeToken) && typeof hex === 'string' && HEX.test(hex)) overrides[token as ThemeToken] = hex.toLowerCase();
  return { theme: String(raw.theme), radius, primary: typeof raw.primary === 'string' && HEX.test(raw.primary) ? raw.primary : '', overrides, style: normalizeStyle(raw.style) };
}

export function parseKit(value: unknown): DesignKit {
  if (!value || typeof value !== 'object') throw new Error('This is not a design kit.');
  const raw = value as Record<string, unknown>;
  const id = clean(raw.id, 80);
  const name = clean(raw.name, 80);
  if (!id || !name) throw new Error('A design kit needs an id and a name.');
  const principles = Array.isArray(raw.principles) ? raw.principles.map(item => clean(item, 200)).filter(Boolean).slice(0, 12) : [];
  const status = raw.status === 'approved' || raw.status === 'submitted' ? raw.status : 'draft';
  const source = raw.source && typeof raw.source === 'object' ? raw.source as Record<string, unknown> : null;
  const url = source && typeof source.url === 'string' && /^https:\/\/[^\s"'<>]+$/.test(source.url) ? source.url.slice(0, 300) : '';
  return {
    id, name, description: clean(raw.description, 300), principles, theme: parseKitTheme(raw.theme),
    version: typeof raw.version === 'number' && Number.isInteger(raw.version) && raw.version > 0 ? raw.version : 1, status,
    ...(source && url ? { source: { name: clean(source.name, 80), url, licence: clean(source.licence, 40) || 'MIT' } } : {}),
  };
}

export function parseKitRef(value: unknown): DesignKitRef | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const raw = value as Record<string, unknown>;
  const id = clean(raw.id, 80), name = clean(raw.name, 80);
  if (!id || !name) return undefined;
  try { return { id, name, version: typeof raw.version === 'number' && Number.isInteger(raw.version) && raw.version > 0 ? raw.version : 1, base: parseKitTheme(raw.base) }; }
  catch { return undefined; }
}

// ---- Starting kits ------------------------------------------------------------------------------------------------
const GETDESIGN = 'awesome-claude-design (getdesign.md)';
const src = (name: string, path: string): KitSource => ({ name: `${name} DESIGN.md, ${GETDESIGN}`, url: `https://getdesign.md/${path}/design-md`, licence: 'MIT' });
/** Light palette from a DESIGN.md: page, card, text, muted text, border, primary (+ text on it), accent and status. */
function palette(c: { bg: string; card: string; text: string; muted: string; border: string; primary: string; onPrimary: string; accent?: string; success?: string; warning?: string; danger?: string; soft?: string; input?: string }): Partial<Record<ThemeToken, string>> {
  return {
    background: c.bg, foreground: c.text, card: c.card, 'card-foreground': c.text,
    primary: c.primary, 'primary-foreground': c.onPrimary, secondary: c.soft ?? c.card, 'secondary-foreground': c.text,
    accent: c.soft ?? c.card, 'accent-foreground': c.text, muted: c.soft ?? c.card, 'muted-foreground': c.muted,
    border: c.border, input: c.input ?? c.border, ring: c.accent ?? c.primary,
    ...(c.success ? { success: c.success } : {}), ...(c.warning ? { warning: c.warning } : {}), ...(c.danger ? { destructive: c.danger } : {}),
  };
}
const style = (patch: Partial<StyleSettings>): StyleSettings => normalizeStyle({ ...neutralStyle, motion: 'subtle', ...patch });
const kit = (id: string, name: string, description: string, theme: ThemeSettings, principles: string[], source?: KitSource): DesignKit =>
  ({ id: `kit-${id}`, name, description, theme, principles, version: 1, status: 'approved', builtIn: true, ...(source ? { source } : {}) });

export const builtInKits: DesignKit[] = [
  kit('pega-cosmos', 'Pega Cosmos', 'Pega’s own Constellation look: Cosmos blue, Roboto Flex, 4px corners.',
    { theme: 'cosmos', radius: 4, primary: '', overrides: {}, style: style({ font: 'roboto-flex', surface: 'flat', components: { type: { base: 14, ratio: 120, lineHeight: 150 }, space: { unit: 8 },  button: { height: 40, weight: 600 }, input: { height: 40 } } }) },
    ['Closest to what Pega draws: use it when screens must sit next to standard Constellation views.', 'One primary button per screen; secondary actions as outlined or text buttons.', 'Labels above fields in sentence case; helper text under the field, not in the placeholder.', 'Status colours only for status, never for decoration.']),
  kit('hairline', 'Hairline', 'Near-white page, one ink tone, hairlines before shadows, Geist type.',
    { theme: 'neutral', radius: 6, primary: '', overrides: palette({ bg: '#fafafa', card: '#ffffff', text: '#171717', muted: '#666666', border: '#ebebeb', input: '#8f8f8f', primary: '#171717', onPrimary: '#ffffff', accent: '#0070f3', soft: '#f2f2f2', warning: '#f5a623', danger: '#e00000', success: '#1a7f37' }),
      style: style({ font: 'geist', surface: 'flat', density: 'compact', buttonShape: 'square', components: { type: { base: 14, ratio: 125, lineHeight: 150 }, space: { unit: 4 },  button: { height: 36, weight: 500 }, input: { height: 36 }, heading: { weight: 600 }, card: { radius: 12, shadow: 'none' } } }) },
    ['Keep the page near-white and let one ink tone carry headings, buttons and borders.', 'Use the blue only for links and focus; no accent fills on chrome.', 'Separate with 1px hairlines before reaching for shadows.', 'Headings at 600 with tight tracking; body at 400 or 500.', '6px square controls for app screens.'], src('Vercel', 'vercel')),
  kit('midnight-lavender', 'Midnight lavender', 'Near-black, minimal, one lavender accent, compact.',
    { theme: 'midnight', radius: 8, primary: '', overrides: { ...palette({ bg: '#08090a', card: '#0f1011', text: '#f7f8f8', muted: '#8a8f98', border: '#23252a', primary: '#5e6ad2', onPrimary: '#ffffff', soft: '#1b1c1e', success: '#27a644', warning: '#f2994a', danger: '#eb5757' }), input: '#3e4047' },
      style: style({ font: 'inter', surface: 'flat', density: 'compact', inputStyle: 'filled', components: { type: { base: 15, ratio: 125, lineHeight: 150 }, space: { unit: 4 },  button: { height: 36, weight: 500 }, input: { height: 36 }, heading: { weight: 600 }, card: { radius: 12, shadow: 'none' } } }) },
    ['Lavender only for the primary action, focus rings and selection.', 'Build hierarchy with surface steps, not borders and shadows.', 'Tight negative tracking on large headings; body near neutral.', 'No pills and no decorative gradients.'], src('Linear', 'linear.app')),
  kit('fintech-indigo', 'Fintech indigo', 'Deep navy ink, indigo actions, light headings, tabular numbers.',
    { theme: 'indigo', radius: 6, primary: '', overrides: palette({ bg: '#ffffff', card: '#ffffff', text: '#0d253d', muted: '#5b6b80', border: '#e3e8ee', input: '#8792a2', primary: '#533afd', onPrimary: '#ffffff', soft: '#f6f9fc', danger: '#df1b41', success: '#228403', warning: '#a86500' }),
      style: style({ font: 'inter', surface: 'soft', density: 'comfortable', buttonShape: 'pill', components: { type: { base: 15, ratio: 125, lineHeight: 160 }, space: { unit: 8 },  heading: { weight: 400 }, input: { height: 40 }, button: { height: 40, weight: 500 }, card: { radius: 12, shadow: 'soft' } } }) },
    ['Light-weight headings with negative tracking; never bold display type.', 'One filled indigo button per band; indigo for actions and links only.', 'Tabular numbers in every amount and numeric cell.', 'Keep buttons as pills.'], src('Stripe', 'stripe')),
  kit('enterprise-square', 'Enterprise square', 'Flat, square, white and charcoal with one blue; dense forms.',
    { theme: 'slate', radius: 0, primary: '', overrides: palette({ bg: '#ffffff', card: '#f4f4f4', text: '#161616', muted: '#525252', border: '#e0e0e0', input: '#8d8d8d', primary: '#0f62fe', onPrimary: '#ffffff', soft: '#f4f4f4', success: '#24a148', warning: '#8e6a00', danger: '#da1e28' }),
      style: style({ font: 'ibm-plex-sans', surface: 'flat', density: 'compact', inputStyle: 'underline', buttonShape: 'square', components: { type: { base: 14, ratio: 120, lineHeight: 145 }, space: { unit: 4 },  button: { height: 48, weight: 400 }, input: { height: 40 }, heading: { weight: 400 }, card: { radius: 0, shadow: 'none' } } }) },
    ['0px corners on buttons, cards and inputs.', 'Light (300–400) headings; avoid bold headlines.', 'Blue only for links, the primary action and focus.', 'Hierarchy from surface changes and hairlines; no drop shadows.', 'Sentence case everywhere, no all-caps labels.'], src('IBM', 'ibm')),
  kit('gallery', 'Gallery', 'Quiet chrome, generous space, one action blue, rounded.',
    { theme: 'ocean', radius: 12, primary: '', overrides: palette({ bg: '#ffffff', card: '#f5f5f7', text: '#1d1d1f', muted: '#6e6e73', border: '#e0e0e0', input: '#86868b', primary: '#0066cc', onPrimary: '#ffffff', soft: '#f5f5f7' }),
      style: style({ font: 'inter', surface: 'flat', density: 'spacious', buttonShape: 'pill', components: { type: { base: 17, ratio: 120, lineHeight: 150 }, space: { unit: 8 },  button: { height: 44, weight: 500 }, input: { height: 44 }, heading: { weight: 600 }, card: { radius: 18, shadow: 'none' } } }) },
    ['Keep chrome minimal so content carries the page.', 'One blue for every interactive element; no second accent.', 'Large, generous spacing; let sections breathe.', 'No decorative gradients or card shadows.'], src('Apple', 'apple')),
  kit('paper', 'Paper', 'Warm off-white page, white cards, heavy headings, one blue.',
    { theme: 'neutral', radius: 4, primary: '', overrides: palette({ bg: '#f6f5f4', card: '#ffffff', text: '#191918', muted: '#615d59', border: '#e6e6e6', input: '#a39e98', primary: '#0075de', onPrimary: '#ffffff', soft: '#efedeb' }),
      style: style({ font: 'inter', surface: 'soft', density: 'comfortable', components: { type: { base: 16, ratio: 125, lineHeight: 160 }, space: { unit: 8 },  heading: { weight: 700 }, button: { radius: 8, weight: 500, height: 36 }, input: { height: 36 }, card: { radius: 12, shadow: 'soft' } } }) },
    ['Pages on the warm off-white; white for cards.', 'Blue only for the primary action and links.', 'Heavy 700 headings with tight tracking; body at 400.', 'Colour in icons and category dots only.'], src('Notion', 'notion')),
  kit('marketplace-coral', 'Marketplace coral', 'White, friendly, one coral accent, 8px controls, soft hover.',
    { theme: 'rose', radius: 8, primary: '', overrides: palette({ bg: '#ffffff', card: '#ffffff', text: '#222222', muted: '#6a6a6a', border: '#dddddd', input: '#b0b0b0', primary: '#d70466', onPrimary: '#ffffff', soft: '#f7f7f7', danger: '#c13515' }),
      style: style({ font: 'nunito', surface: 'soft', density: 'comfortable', components: { type: { base: 16, ratio: 120, lineHeight: 150 }, space: { unit: 4 },  button: { height: 48, weight: 600, radius: 8 }, input: { height: 48, radius: 8 }, heading: { weight: 700 }, card: { radius: 14, shadow: 'soft' } } }) },
    ['Coral only for the primary action and saved or selected states.', 'Modest heading weights; let pictures carry the weight.', '8px buttons, no hard corners.', 'One subtle shadow tier, for hover and menus only.'], src('Airbnb', 'airbnb')),
  kit('night-studio', 'Night studio', 'Near-black content-first, green actions, pills and circles.',
    { theme: 'emerald-night', radius: 8, primary: '', overrides: { ...palette({ bg: '#121212', card: '#181818', text: '#ffffff', muted: '#b3b3b3', border: '#3e3e3e', input: '#727272', primary: '#1ed760', onPrimary: '#000000', soft: '#242424', warning: '#ffa42b', danger: '#f3727f', success: '#1ed760' }) },
      style: style({ font: 'montserrat', surface: 'flat', density: 'compact', buttonShape: 'pill', inputStyle: 'filled', components: { type: { base: 16, ratio: 120, lineHeight: 150 }, space: { unit: 8 },  button: { uppercase: true, weight: 700, height: 44 }, badge: { uppercase: true }, heading: { weight: 700 }, card: { radius: 8, shadow: 'none' } } }) },
    ['Base near-black; depth from stepped surface shades.', 'Green only for the main action and active states.', 'Buttons as pills or circles, labels uppercase with wide tracking.', 'Keep the interface achromatic so content supplies the colour.'], src('Spotify', 'spotify')),
  kit('editorial-cream', 'Editorial cream', 'Warm cream canvas, serif headings, coral actions.',
    { theme: 'sunset', radius: 8, primary: '', overrides: palette({ bg: '#faf9f5', card: '#ffffff', text: '#141413', muted: '#5e5d59', border: '#e6dfd8', input: '#a8a29a', primary: '#b85c3e', onPrimary: '#ffffff', accent: '#2f7d6d', soft: '#efe9de', success: '#2f7d4a', warning: '#946c00', danger: '#c64545' }),
      style: style({ font: 'dm-sans', headingFont: 'lora', surface: 'flat', density: 'spacious', components: { type: { base: 16, ratio: 133, lineHeight: 165 }, space: { unit: 4 },  heading: { weight: 400 }, button: { height: 40, weight: 500 }, input: { height: 40 }, card: { radius: 12, shadow: 'none' } } }) },
    ['Warm cream canvas; avoid pure white pages and cool greys.', 'Serif headings at regular weight with slight negative tracking.', 'Coral for primary actions only.', 'Show real screens, not illustrations of them.'], src('Claude', 'claude')),
  kit('infrastructure', 'Infrastructure', 'Black, technical and confident; charcoal surfaces, one blue.',
    { theme: 'carbon-dark', radius: 8, primary: '', overrides: palette({ bg: '#000000', card: '#15181e', text: '#ffffff', muted: '#b2b6bd', border: '#3b3d45', input: '#656a76', primary: '#ffffff', onPrimary: '#000000', accent: '#2b89ff', soft: '#1f2229', success: '#00ca8e', warning: '#ffcf25', danger: '#ff6a5c' }),
      style: style({ font: 'inter', surface: 'flat', density: 'comfortable', components: { type: { base: 16, ratio: 125, lineHeight: 160 }, space: { unit: 8 },  heading: { weight: 700 }, button: { weight: 600, height: 40 }, input: { height: 40 }, card: { radius: 12, shadow: 'none' } } }) },
    ['Black canvas; charcoal surface steps for hierarchy.', 'One accent colour per product area; never several in one view.', 'Tight heading line height, relaxed body line height.', 'A small label above every section heading.'], src('HashiCorp', 'hashicorp')),
];

// ---- Checks -------------------------------------------------------------------------------------------------------
export interface KitCheck { ok: boolean; message: string }
/** Text contrast the kit must pass (WCAG AA 4.5:1) before it can go to the team. */
export function checkKit(theme: ThemeSettings): KitCheck[] {
  const colors = resolveTheme(theme);
  const pairs: [ThemeToken, ThemeToken, string][] = [
    ['foreground', 'background', 'Text on the page'], ['card-foreground', 'card', 'Text on cards'], ['muted-foreground', 'background', 'Secondary text on the page'],
    ['primary-foreground', 'primary', 'Text on primary buttons'], ['secondary-foreground', 'secondary', 'Text on secondary buttons'],
  ];
  return pairs.map(([text, surface, label]) => {
    const ratio = contrastRatio(colors[text], colors[surface]);
    return { ok: ratio >= 4.5, message: `${label}: ${ratio.toFixed(1)}:1${ratio >= 4.5 ? '' : ' (needs 4.5:1)'}` };
  });
}
export const kitPasses = (theme: ThemeSettings) => checkKit(theme).every(check => check.ok);

// ---- Applying, overrides, updates ---------------------------------------------------------------------------------
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
type Flat = Record<string, string | number | boolean>;
/** A theme as flat paths, so kit and screen can be compared field by field. */
export function flattenTheme(theme: ThemeSettings): Flat {
  const out: Flat = { theme: theme.theme, radius: theme.radius };
  const colors = resolveTheme(theme);
  for (const token of themeTokens) out[`colour.${token}`] = colors[token];
  const look = normalizeStyle(theme.style);
  for (const [key, value] of Object.entries(look)) if (key !== 'components') out[`style.${key}`] = value as string | boolean;
  for (const [part, values] of Object.entries(look.components ?? {})) for (const [key, value] of Object.entries(values ?? {})) out[`component.${part}.${key}`] = value as string | number | boolean;
  return out;
}
/** What the screen changed on top of its kit. */
export function screenOverrides(design: { theme: ThemeSettings; kit?: DesignKitRef }): string[] {
  if (!design.kit) return [];
  const base = flattenTheme(design.kit.base), now = flattenTheme(design.theme);
  return [...new Set([...Object.keys(base), ...Object.keys(now)])].filter(key => key !== 'theme' && base[key] !== now[key]).sort();
}
/** Readable label for an override path. */
export function overrideLabel(path: string): string {
  const [group, a, b] = path.split('.');
  if (group === 'radius') return 'Corner radius';
  if (group === 'colour') return `Colour: ${a}`;
  if (group === 'style') return ({ font: 'Body font', headingFont: 'Heading font', density: 'Spacing (density)', inputStyle: 'Input style', buttonShape: 'Button shape', surface: 'Surfaces', motion: 'Motion', backdrop: 'Background', gradient: 'Gradient' } as Record<string, string>)[a] ?? `Style: ${a}`;
  if (group === 'component') return `${a[0].toUpperCase()}${a.slice(1)} ${b.replace(/([A-Z])/g, ' $1').toLowerCase()}`;
  return path;
}

/** Writes a kit's look into a design, keeping nothing of the old look. */
export function applyKit<T extends { theme: ThemeSettings; kit?: DesignKitRef }>(design: T, kit: DesignKit): T {
  const next = { ...design, theme: copy(kit.theme), kit: { id: kit.id, name: kit.name, version: kit.version, base: copy(kit.theme) } };
  const unit = normalizeStyle(kit.theme.style).components.space?.unit;
  return unit ? snapSpacing(next as T & { root?: unknown }, unit) : next;
}

/** Spacing node fields that follow the kit's grid. Free-canvas positions and sizes are left alone. */
const SPACING_FIELDS = ['padding', 'gap', 'marginTop', 'marginBottom'] as const;
type Spaced = { children?: Spaced[] } & Partial<Record<typeof SPACING_FIELDS[number], number>>;
/** The nearest step of the grid (0, 1, 2, 3, 4, 6, 8, 12, 16 × unit); values beyond the scale round to the unit. */
export function snapValue(value: number, unit: number): number {
  if (!(unit > 0) || !Number.isFinite(value) || value <= 0) return Math.max(0, value || 0);
  const steps = spaceSteps(unit);
  if (value > steps[steps.length - 1]) return Math.round(value / unit) * unit;
  return steps.reduce((best, step) => Math.abs(step - value) < Math.abs(best - value) ? step : best, 0);
}
/** Snaps every padding, gap and spacing of a design to a grid (undoable like any edit). */
export function snapSpacing<T extends object>(design: T, unit: number): T {
  const walk = (node: Spaced): Spaced => {
    const next: Spaced = { ...node };
    for (const field of SPACING_FIELDS) if (typeof node[field] === 'number') next[field] = snapValue(node[field]!, unit);
    if (Array.isArray(node.children)) next.children = node.children.map(walk);
    return next;
  };
  const root = (design as { root?: unknown }).root;
  return root && typeof root === 'object' ? { ...design, root: walk(root as Spaced) } : design;
}
/** How many spacing values of a design are off the grid. */
export function offGrid(root: unknown, unit: number): number {
  let count = 0;
  const walk = (node: Spaced) => { for (const field of SPACING_FIELDS) if (typeof node[field] === 'number' && node[field] !== snapValue(node[field]!, unit)) count++; node.children?.forEach(walk); };
  if (root && typeof root === 'object' && unit > 0) walk(root as Spaced);
  return count;
}
/** The kit's look again, dropping the screen's overrides. */
export function resetToKit<T extends { theme: ThemeSettings; kit?: DesignKitRef }>(design: T): T {
  return design.kit ? { ...design, theme: copy(design.kit.base) } : design;
}
/** Leaves the kit: the design keeps its current look as its own. */
export function detachKit<T extends { theme: ThemeSettings; kit?: DesignKitRef }>(design: T): T {
  const next = { ...design }; delete next.kit; return next;
}

/** Sets one flat path on a theme (used to re-apply screen overrides on a newer kit). */
function setPath(theme: ThemeSettings, path: string, value: string | number | boolean, current: Flat) {
  const [group, a, b] = path.split('.');
  if (group === 'radius' && typeof value === 'number') theme.radius = value;
  else if (group === 'colour' && typeof value === 'string' && current[path] !== value) theme.overrides = { ...theme.overrides, [a]: value };
  else if (group === 'style') theme.style = normalizeStyle({ ...normalizeStyle(theme.style), [a]: value });
  else if (group === 'component') {
    const look = normalizeStyle(theme.style);
    const part = { ...((look.components as Record<string, Record<string, unknown>>)[a] ?? {}), [b]: value };
    theme.style = normalizeStyle({ ...look, components: { ...look.components, [a]: part } });
  }
}
/** Moves a design to a newer version of its kit and keeps what the screen changed on top of the old one. */
export function updateToKit<T extends { theme: ThemeSettings; kit?: DesignKitRef }>(design: T, kit: DesignKit): T {
  const kept = screenOverrides(design);
  const now = flattenTheme(design.theme);
  const next = applyKit(design, kit);
  const theme = copy(next.theme);
  const fresh = flattenTheme(theme);
  for (const path of kept) if (path in now) setPath(theme, path, now[path], fresh);
  return { ...next, theme };
}

/** A new draft kit from a design's current look. */
export function kitFromDesign(design: { name: string; theme: ThemeSettings }, name: string, principles: string[] = []): DesignKit {
  return { id: crypto.randomUUID(), name: clean(name, 80) || `${design.name} kit`, description: '', principles, theme: parseKitTheme(copy(design.theme)), version: 1, status: 'draft' };
}

// ---- Library (personal or team; approval like your own components) ------------------------------------------------
export interface KitDecision { status: 'approved' | 'rejected'; revision: number; note?: string }
export interface KitEntry { id: string; draft: DesignKit; approved?: DesignKit; decision?: KitDecision; updatedAt: number; author?: string }
const key = () => scopedKey('kits.v1');
export type KitRole = 'owner' | 'developer' | 'viewer';
export const kitRole = (): KitRole => activeSpace()?.role ?? 'owner';

function parseEntry(value: unknown): KitEntry | null {
  try {
    const raw = value as KitEntry;
    const draft = parseKit(raw.draft);
    const approved = raw.approved ? { ...parseKit(raw.approved), status: 'approved' as const } : undefined;
    const decision = raw.decision && ['approved', 'rejected'].includes(raw.decision.status) && Number.isInteger(raw.decision.revision) ? { status: raw.decision.status, revision: raw.decision.revision, ...(typeof raw.decision.note === 'string' ? { note: raw.decision.note.slice(0, 1000) } : {}) } : undefined;
    return { id: draft.id, draft: { ...draft, status: draft.status === 'submitted' ? 'submitted' : 'draft' }, ...(approved ? { approved } : {}), ...(decision ? { decision } : {}), updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(), ...(typeof raw.author === 'string' ? { author: raw.author } : {}) };
  } catch { return null; }
}
export function listKits(): KitEntry[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key()) ?? '[]');
    return Array.isArray(value) ? value.map(parseEntry).filter((entry): entry is KitEntry => !!entry) : [];
  } catch { return []; }
}
function write(entries: KitEntry[], quiet = false) {
  try { localStorage.setItem(key(), JSON.stringify(entries)); }
  catch (error) { throw new Error('Browser storage is full: the kit could not be saved.', { cause: error }); }
  if (!quiet) localChanged();
}
function update(id: string, change: (entry: KitEntry) => KitEntry): KitEntry {
  const entries = listKits();
  const entry = entries.find(item => item.id === id);
  if (!entry) throw new Error('That kit is not in this library any more.');
  const next = { ...change(entry), updatedAt: Date.now() };
  write(entries.map(item => item.id === id ? next : item));
  return next;
}
const sameLook = (a: DesignKit, b: DesignKit) => JSON.stringify([a.name, a.description, a.principles, a.theme]) === JSON.stringify([b.name, b.description, b.principles, b.theme]);
/** What the panel shows: approved while the draft is the approved version, else the owner's latest word or the draft's own status. */
export function kitStatus(entry: KitEntry): DesignKit['status'] | 'rejected' {
  if (entry.approved && entry.decision?.status !== 'rejected' && sameLook(entry.approved, entry.draft)) return 'approved';
  if (entry.decision?.status === 'rejected') return 'rejected';
  return entry.draft.status;
}
export function saveKitDraft(next: DesignKit): KitEntry {
  if (kitRole() === 'viewer') throw new Error('Viewers cannot add kits.');
  const entries = listKits();
  const existing = entries.find(entry => entry.id === next.id);
  const names = [...builtInKits.map(item => item.name), ...entries.filter(entry => entry.id !== next.id).map(entry => entry.draft.name)];
  const draft: DesignKit = { ...parseKit(next), name: uniqueName(next.name, names), status: 'draft', version: existing?.approved ? existing.approved.version + 1 : next.version };
  const entry: KitEntry = { id: draft.id, draft, ...(existing?.approved ? { approved: existing.approved } : {}), updatedAt: Date.now(), author: existing?.author ?? activeSpace()?.user };
  write([entry, ...entries.filter(other => other.id !== draft.id)]);
  return entry;
}
export function submitKit(id: string): KitEntry {
  return update(id, entry => {
    const failed = checkKit(entry.draft.theme).filter(check => !check.ok);
    if (failed.length) throw new Error(`Fix the contrast first: ${failed.map(check => check.message).join('; ')}.`);
    return { ...entry, draft: { ...entry.draft, status: 'submitted' }, decision: undefined };
  });
}
export function approveKit(id: string, note = ''): KitEntry {
  if (kitRole() !== 'owner') throw new Error('Only the team owner can approve kits.');
  return update(id, entry => {
    if (!kitPasses(entry.draft.theme)) throw new Error('Its contrast checks do not pass; ask for changes instead.');
    const approved: DesignKit = { ...entry.draft, status: 'approved' };
    return { ...entry, draft: { ...entry.draft, status: 'draft' }, approved, decision: { status: 'approved', revision: 0, ...(note ? { note } : {}) } };
  });
}
export function rejectKit(id: string, note: string): KitEntry {
  if (kitRole() !== 'owner') throw new Error('Only the team owner can ask for changes.');
  if (!note.trim()) throw new Error('Say what needs to change.');
  return update(id, entry => ({ ...entry, draft: { ...entry.draft, status: 'draft' }, decision: { status: 'rejected', revision: 0, note: note.trim().slice(0, 1000) } }));
}
export function removeKit(id: string) {
  const entry = listKits().find(item => item.id === id);
  if (!entry) return;
  if (kitRole() !== 'owner' && entry.author && entry.author !== activeSpace()?.user) throw new Error('Only its author or the owner can delete a kit.');
  write(listKits().filter(item => item.id !== id));
}
/** The version a designer may apply: the approved one, else (for its author only) the draft. */
export function usableKit(entry: KitEntry): { kit: DesignKit; draft: boolean } | null {
  if (entry.approved) return { kit: entry.approved, draft: false };
  const mine = !entry.author || entry.author === activeSpace()?.user || !activeSpace();
  return mine ? { kit: entry.draft, draft: true } : null;
}
/** Every kit this person can apply: starting kits, then the library's. */
export function availableKits(): { kit: DesignKit; draft: boolean; entry?: KitEntry }[] {
  return [...builtInKits.map(item => ({ kit: item, draft: false })), ...listKits().flatMap(entry => { const use = usableKit(entry); return use ? [{ ...use, entry }] : []; })];
}
export const findKit = (id: string) => availableKits().find(item => item.kit.id === id)?.kit;

// ---- Sync (src/sync.ts): drafts travel as items of kind 'kit'; decisions come from component_approvals ------------
export const kitItems = () => listKits().map(entry => ({ id: entry.id, kind: 'kit' as const, name: entry.draft.name, raw: JSON.stringify(entry.draft), summary: { status: entry.draft.status } }));
export function writePulledKits(rows: { id: string; data: unknown; created_by?: string | null }[]) {
  const entries = listKits();
  for (const row of rows) {
    try {
      const draft = { ...parseKit(row.data), id: row.id };
      const at = entries.findIndex(entry => entry.id === row.id);
      // Outside a team space (the team folder) a decision belonged to the draft it replaces. In a space the database holds it.
      if (at >= 0) entries[at] = { ...entries[at], draft, updatedAt: Date.now(), ...(activeSpace() || JSON.stringify({ ...entries[at].draft, status: '' }) === JSON.stringify({ ...draft, status: '' }) ? {} : { decision: undefined }) };
      else entries.unshift({ id: row.id, draft, updatedAt: Date.now(), ...(row.created_by ? { author: row.created_by } : {}) });
    } catch { /* a kit this studio version cannot read stays in the space untouched */ }
  }
  write(entries, true);
}
export const forgetKit = (id: string) => write(listKits().filter(entry => entry.id !== id), true);
export function renameKit(id: string, name: string) { write(listKits().map(entry => entry.id === id ? { ...entry, draft: { ...entry.draft, name } } : entry), true); }
export function copyKit(raw: string, id: string, name: string) { const draft = { ...parseKit(JSON.parse(raw)), id, name, status: 'draft' as const }; write([{ id, draft, updatedAt: Date.now(), author: activeSpace()?.user }, ...listKits()], true); }
export function mergeKitApprovals(rows: { item_id: string; approved_data: unknown; decision: string; decision_revision: number; note: string | null }[]) {
  const byId = new Map(rows.map(row => [row.item_id, row]));
  write(listKits().map(entry => {
    const row = byId.get(entry.id);
    if (!row) return { ...entry, approved: undefined, decision: undefined };
    let approved: DesignKit | undefined;
    try { approved = row.approved_data ? { ...parseKit(row.approved_data), id: entry.id, status: 'approved' } : undefined; } catch { approved = undefined; }
    return { ...entry, approved, decision: { status: row.decision === 'approved' ? 'approved' : 'rejected', revision: row.decision_revision, ...(row.note ? { note: row.note } : {}) } };
  }), true);
}

/** Text for AI assist: the kit's principles, so generated screens follow them. */
export const kitPrompt = (kit: Pick<DesignKit, 'name' | 'principles'> | undefined) => kit && kit.principles.length ? `This screen uses the design kit "${kit.name}". Follow its principles:\n${kit.principles.map(rule => `- ${rule}`).join('\n')}` : '';
