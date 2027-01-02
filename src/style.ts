// Design style ("Delight"): motion, surfaces, gradients, density, typography and control shapes on top of the colour
// theme. Stored on the design (theme.style) and turned into plain CSS per target, so the canvas, the Constellation
// preview, the runner, published Pega templates and the React exports share one definition. Each target passes the
// selectors of its own markup (`StyleHooks`); unknown or missing values fall back to the neutral look of older designs.
import { readableOn } from './themes.ts';

export const motions = ['off', 'subtle', 'expressive'] as const;
export const surfaces = ['flat', 'soft', 'glass'] as const;
export const backdrops = ['plain', 'gradient', 'mesh'] as const;
export const gradients = ['brand', 'aurora', 'sunset', 'ocean', 'forest', 'custom'] as const;
export const densities = ['compact', 'comfortable', 'spacious'] as const;
/** System font stacks (nothing downloaded), then open-licence web fonts (Google Fonts; bundled in React exports). */
export const systemFonts = ['system', 'humanist', 'geometric', 'serif', 'mono'] as const;
export const webFontIds = ['roboto-flex', 'inter', 'roboto', 'open-sans', 'lato', 'source-sans-3', 'nunito', 'poppins', 'montserrat', 'dm-sans', 'manrope', 'work-sans', 'ibm-plex-sans', 'merriweather', 'lora', 'playfair-display', 'jetbrains-mono', 'geist'] as const;
export const fonts = [...systemFonts, ...webFontIds] as const;
export type FontId = typeof fonts[number];
/** Web fonts: family name, weights loaded, category fallback and the @fontsource package (its id is the font id). */
export const webFonts: Record<typeof webFontIds[number], { family: string; fallback: string; note?: string; weights?: readonly number[]; variable?: boolean }> = {
  'roboto-flex': { family: 'Roboto Flex', fallback: 'system-ui, sans-serif', note: 'the font of Pega’s Constellation Figma kit', variable: true },
  inter: { family: 'Inter', fallback: 'system-ui, sans-serif' },
  roboto: { family: 'Roboto', fallback: 'system-ui, sans-serif' },
  'open-sans': { family: 'Open Sans', fallback: 'system-ui, sans-serif' },
  lato: { family: 'Lato', fallback: 'system-ui, sans-serif', weights: [400, 700] },
  'source-sans-3': { family: 'Source Sans 3', fallback: 'system-ui, sans-serif' },
  nunito: { family: 'Nunito', fallback: 'system-ui, sans-serif' },
  poppins: { family: 'Poppins', fallback: 'system-ui, sans-serif' },
  montserrat: { family: 'Montserrat', fallback: 'system-ui, sans-serif' },
  'dm-sans': { family: 'DM Sans', fallback: 'system-ui, sans-serif' },
  manrope: { family: 'Manrope', fallback: 'system-ui, sans-serif' },
  'work-sans': { family: 'Work Sans', fallback: 'system-ui, sans-serif' },
  'ibm-plex-sans': { family: 'IBM Plex Sans', fallback: 'system-ui, sans-serif' },
  merriweather: { family: 'Merriweather', fallback: 'Georgia, serif' },
  lora: { family: 'Lora', fallback: 'Georgia, serif' },
  'playfair-display': { family: 'Playfair Display', fallback: 'Georgia, serif' },
  'jetbrains-mono': { family: 'JetBrains Mono', fallback: 'ui-monospace, monospace' },
  geist: { family: 'Geist', fallback: 'system-ui, sans-serif', variable: true },
};
/** Weights a web font loads (regular, medium, semibold, bold; fewer where the font has fewer). */
export const FONT_WEIGHTS = [400, 500, 600, 700] as const;
export const fontWeights = (id: typeof webFontIds[number]) => webFonts[id].weights ?? FONT_WEIGHTS;
/** @fontsource package of a web font (bundled by React exports): variable fonts come from @fontsource-variable. */
export const fontPackage = (id: typeof webFontIds[number]) => webFonts[id].variable ? `@fontsource-variable/${id}` : `@fontsource/${id}`;
/** CSS files a React export imports for a web font. */
export const fontImports = (id: typeof webFontIds[number]) => webFonts[id].variable ? [fontPackage(id)] : fontWeights(id).map(weight => `${fontPackage(id)}/${weight}.css`);
export const isWebFont = (font: string): font is typeof webFontIds[number] => (webFontIds as readonly string[]).includes(font);
export const inputStyles = ['outlined', 'filled', 'underline'] as const;
export const buttonShapes = ['theme', 'pill', 'square'] as const;

export interface StyleSettings {
  /** Entrance and screen-to-screen transitions, hover lift. Always off for people who ask for reduced motion. */
  motion: typeof motions[number];
  /** Cards and panels: border only, soft shadow, or frosted glass. */
  surface: typeof surfaces[number];
  /** Page background: theme colour, a soft gradient wash, or a mesh of two colour glows. */
  backdrop: typeof backdrops[number];
  gradient: typeof gradients[number];
  /** Custom gradient colours (hex), used when gradient is "custom". */
  gradientFrom: string;
  gradientTo: string;
  /** Primary buttons filled with the gradient. */
  gradientButtons: boolean;
  /** Accent bar in the gradient along the top of cards. */
  gradientAccent: boolean;
  density: typeof densities[number];
  font: FontId;
  /** Headings: 'body' uses the body font. */
  headingFont: 'body' | FontId;
  inputStyle: typeof inputStyles[number];
  buttonShape: typeof buttonShapes[number];
  /** Component styles: per-type sizes and colours for the whole design (empty = theme defaults). */
  components: ComponentStyles;
}

/** A colour setting: a theme token (follows the theme, light and dark) or a fixed hex colour. */
export type ColourRef = string;
export const colourTokens = ['primary', 'primary-foreground', 'secondary', 'secondary-foreground', 'accent', 'accent-foreground', 'background', 'foreground', 'card', 'muted', 'muted-foreground', 'border', 'ring', 'success', 'warning', 'destructive'] as const;
export interface ComponentStyles {
  button?: { height?: number; minWidth?: number; paddingX?: number; weight?: number; radius?: number; primary?: ColourRef; primaryText?: ColourRef; uppercase?: boolean };
  input?: { height?: number; radius?: number; borderWidth?: number; border?: ColourRef; background?: ColourRef; focus?: ColourRef };
  slider?: { track?: number; trackColour?: ColourRef; fill?: ColourRef; thumb?: number; thumbColour?: ColourRef };
  card?: { padding?: number; radius?: number; border?: ColourRef; background?: ColourRef; shadow?: 'none' | 'soft' | 'strong' };
  heading?: { weight?: number; colour?: ColourRef; scale?: number };
  badge?: { radius?: number; weight?: number; uppercase?: boolean };
  /** Type scale: body size (px), ratio between heading levels (%, 125 = 1.25) and line height (%). */
  type?: { base?: number; ratio?: number; lineHeight?: number };
  /** Spacing grid (px): padding, gaps and spacing snap to multiples of it (src/design-kits.ts snapSpacing). */
  space?: { unit?: number };
}
/** Number settings and their limits (the editor and the parser use the same table). */
export const componentLimits = {
  button: { height: [24, 72], minWidth: [0, 400], paddingX: [0, 64], weight: [300, 800], radius: [0, 40] },
  input: { height: [24, 72], radius: [0, 40], borderWidth: [0, 4] },
  slider: { track: [2, 16], thumb: [10, 40] },
  card: { padding: [0, 64], radius: [0, 40] },
  heading: { weight: [300, 900], scale: [70, 160] },
  badge: { radius: [0, 40], weight: [300, 800] },
  type: { base: [12, 20], ratio: [100, 160], lineHeight: [110, 190] },
  space: { unit: [2, 16] },
} as const;
const colourKeys: Record<keyof ComponentStyles, string[]> = {
  button: ['primary', 'primaryText'], input: ['border', 'background', 'focus'], slider: ['trackColour', 'fill', 'thumbColour'],
  card: ['border', 'background'], heading: ['colour'], badge: [], type: [], space: [],
};
const validColour = (value: unknown): value is string => typeof value === 'string' && ((colourTokens as readonly string[]).includes(value) || HEX.test(value));

/** Component styles from anything: unknown keys, out-of-range numbers and invalid colours are dropped. */
export function normalizeComponents(value: unknown): ComponentStyles {
  const raw = value && typeof value === 'object' ? value as Record<string, Record<string, unknown>> : {};
  const result: Record<string, Record<string, unknown>> = {};
  for (const part of Object.keys(componentLimits) as (keyof ComponentStyles)[]) {
    const source = raw[part];
    if (!source || typeof source !== 'object') continue;
    const out: Record<string, unknown> = {};
    for (const [key, [min, max]] of Object.entries(componentLimits[part]) as [string, readonly [number, number]][]) if (typeof source[key] === 'number' && Number.isFinite(source[key]) && source[key] as number >= min && source[key] as number <= max) out[key] = source[key];
    for (const key of colourKeys[part]) if (validColour(source[key])) out[key] = source[key];
    if ((part === 'button' || part === 'badge') && source.uppercase === true) out.uppercase = true;
    if (part === 'card' && ['none', 'soft', 'strong'].includes(source.shadow as string)) out.shadow = source.shadow;
    if (Object.keys(out).length) result[part] = out;
  }
  return result as ComponentStyles;
}

/** The look of designs made before styles existed: nothing changes. */
export const neutralStyle: StyleSettings = {
  motion: 'off', surface: 'flat', backdrop: 'plain', gradient: 'brand', gradientFrom: '', gradientTo: '',
  gradientButtons: false, gradientAccent: false, density: 'comfortable', font: 'system', headingFont: 'body', inputStyle: 'outlined', buttonShape: 'theme', components: {},
};
/** New designs start with gentle motion and soft surfaces. */
export const defaultStyle = (): StyleSettings => ({ ...neutralStyle, motion: 'subtle', surface: 'soft' });

const HEX = /^#[0-9a-f]{6}$/i;
const pick = <T extends readonly string[]>(list: T, value: unknown, fallback: T[number]): T[number] => list.includes(value as string) ? value as T[number] : fallback;

/** A complete, valid style from anything (stored designs, AI output, imports). */
export function normalizeStyle(value: unknown): StyleSettings {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return {
    motion: pick(motions, raw.motion, neutralStyle.motion),
    surface: pick(surfaces, raw.surface, neutralStyle.surface),
    backdrop: pick(backdrops, raw.backdrop, neutralStyle.backdrop),
    gradient: pick(gradients, raw.gradient, neutralStyle.gradient),
    gradientFrom: typeof raw.gradientFrom === 'string' && HEX.test(raw.gradientFrom) ? raw.gradientFrom : '',
    gradientTo: typeof raw.gradientTo === 'string' && HEX.test(raw.gradientTo) ? raw.gradientTo : '',
    gradientButtons: raw.gradientButtons === true,
    gradientAccent: raw.gradientAccent === true,
    density: pick(densities, raw.density, neutralStyle.density),
    font: pick(fonts, raw.font, neutralStyle.font),
    headingFont: raw.headingFont === 'body' ? 'body' : pick(fonts, raw.headingFont, 'body' as FontId) as StyleSettings['headingFont'],
    inputStyle: pick(inputStyles, raw.inputStyle, neutralStyle.inputStyle),
    buttonShape: pick(buttonShapes, raw.buttonShape, neutralStyle.buttonShape),
    components: normalizeComponents(raw.components),
  };
}

export const isNeutral = (style: StyleSettings) => (Object.keys(neutralStyle) as (keyof StyleSettings)[]).every(key => key === 'components' ? !Object.keys(style.components ?? {}).length : style[key] === neutralStyle[key]);

/** Labels for the editor. */
export const styleLabels = {
  motion: { off: 'Off', subtle: 'Subtle', expressive: 'Expressive' },
  surface: { flat: 'Flat', soft: 'Soft shadow', glass: 'Glass' },
  backdrop: { plain: 'Plain', gradient: 'Gradient wash', mesh: 'Mesh glow' },
  gradient: { brand: 'Brand', aurora: 'Aurora', sunset: 'Sunset', ocean: 'Ocean', forest: 'Forest', custom: 'Custom' },
  density: { compact: 'Compact', comfortable: 'Comfortable', spacious: 'Spacious' },
  font: { system: 'System', humanist: 'Humanist (system)', geometric: 'Geometric (system)', serif: 'Serif (system)', mono: 'Mono (system)', ...Object.fromEntries(Object.entries(webFonts).map(([id, font]) => [id, font.family])) } as Record<FontId, string>,
  inputStyle: { outlined: 'Outlined', filled: 'Filled', underline: 'Underline' },
  buttonShape: { theme: 'Theme radius', pill: 'Pill', square: 'Square' },
} as const;

/** System font stacks only: nothing is downloaded, so it works behind proxies and Pega's content security policy. */
export const fontStacks: Record<FontId, string> = {
  // Variable @fontsource packages name the family "<Name> Variable" (React exports); Google Fonts uses the plain name.
  ...Object.fromEntries(Object.entries(webFonts).map(([id, font]) => [id, `'${font.family}', ${font.variable ? `'${font.family} Variable', ` : ''}${font.fallback}`])) as Record<typeof webFontIds[number], string>,
  system: '',
  humanist: "'Segoe UI', 'Avenir Next', Avenir, Frutiger, 'Helvetica Neue', system-ui, sans-serif",
  geometric: "'Futura', 'Century Gothic', 'Avenir Next', 'Trebuchet MS', system-ui, sans-serif",
  serif: "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, 'Times New Roman', serif",
  mono: "ui-monospace, 'SF Mono', 'Cascadia Code', Menlo, Consolas, monospace",
};

const presets: Record<Exclude<StyleSettings['gradient'], 'brand' | 'custom'>, [string, string]> = {
  // Deep enough that white text passes WCAG AA (4.5:1) on both ends.
  aurora: ['#6d28d9', '#0e7490'], sunset: ['#c2410c', '#be185d'], ocean: ['#0369a1', '#4338ca'], forest: ['#15803d', '#0f766e'],
};

/** Hue-shifted partner of a colour, for the brand gradient. */
function shiftHue(hex: string, degrees: number): string {
  const [r, g, b] = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), light = (max + min) / 2;
  let hue = 0, sat = 0;
  if (max !== min) {
    const delta = max - min;
    sat = light > 0.5 ? delta / (2 - max - min) : delta / (max + min);
    hue = max === r ? (g - b) / delta + (g < b ? 6 : 0) : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
    hue *= 60;
  }
  hue = (hue + degrees + 360) % 360;
  const k = (n: number) => (n + hue / 30) % 12;
  const a = sat * Math.min(light, 1 - light);
  const channel = (n: number) => Math.round((light - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))) * 255).toString(16).padStart(2, '0');
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/** The two gradient colours for a style and colour theme. */
export function gradientStops(style: StyleSettings, colors: Record<string, string>): [string, string] {
  const primary = HEX.test(colors.primary ?? '') ? colors.primary : '#7c5cc4';
  if (style.gradient === 'custom') return [style.gradientFrom || primary, style.gradientTo || shiftHue(primary, -40)];
  if (style.gradient === 'brand') return [primary, shiftHue(primary, -40)];
  return presets[style.gradient];
}

/** Selectors of one target's markup. `scope` limits every rule; empty entries are skipped. */
export interface StyleHooks {
  scope: string;
  /** Element that carries the page background (may equal scope). */
  page: string;
  card: string;
  button: string;
  primaryButton: string;
  input: string;
  /** Items that enter with motion (direct children of the page content). */
  enter: string;
  /** Element whose re-mount means "a new screen" (screen transition). */
  screen?: string;
  /** Motion entrance fill mode: 'backwards' everywhere (T0-16 and batch B: a part's own hover/entrance effects are
   *  not masked after the design's entrance ends). */
  enterFill?: 'both' | 'backwards';
  /** Component styles: slider parts and badges ('' where the target has none). */
  slider?: { track: string; fill: string; thumb: string };
  badge?: string;
}

/** Prefixes each selector with the scope; a leading "&" means the scope element itself. */
const within = (scope: string, selector: string) => selector.split(',').map(part => part.trim()).filter(Boolean).map(part => part.startsWith('&') ? `${scope}${part.slice(1)}` : `${scope} ${part}`).join(', ');

/**
 * CSS for a style on one target. Uses fixed colours (no CSS variables) so it works wherever it is pasted: the studio,
 * a Pega shadow root, an exported app. Empty for the neutral style.
 */
export function styleCss(input: StyleSettings | undefined, colors: Record<string, string>, hooks: StyleHooks): string {
  const style = normalizeStyle(input);
  if (isNeutral(style)) return '';
  const [from, to] = gradientStops(style, colors);
  const background = HEX.test(colors.background ?? '') ? colors.background : '#ffffff';
  const card = HEX.test(colors.card ?? '') ? colors.card : '#ffffff';
  const muted = HEX.test(colors.muted ?? '') ? colors.muted : '#f4f4f5';
  const dark = readableOn(background) === '#ffffff';
  const gradient = `linear-gradient(135deg, ${from}, ${to})`;
  const at = (selector: string) => within(hooks.scope, selector);
  const rules: string[] = [];
  const add = (selector: string, body: string) => { if (selector.trim()) rules.push(`${at(selector)} { ${body} }`); };

  if (style.font !== 'system') add(hooks.page, `font-family: ${fontStacks[style.font]};`);
  if (style.headingFont !== 'body' && style.headingFont !== style.font) add(hooks.page.split(',').flatMap(part => ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map(heading => `${part.trim()} ${heading}`)).join(', '), `font-family: ${fontStacks[style.headingFont] || 'system-ui, sans-serif'};`);
  if (style.backdrop === 'gradient') add(hooks.page, `background: linear-gradient(160deg, ${from}${dark ? '33' : '1f'}, ${background} 45%, ${to}${dark ? '2e' : '1a'}) ${background};`);
  if (style.backdrop === 'mesh') add(hooks.page, `background: radial-gradient(60% 50% at 0% 0%, ${from}${dark ? '40' : '29'}, transparent 70%), radial-gradient(55% 45% at 100% 10%, ${to}${dark ? '38' : '24'}, transparent 70%), radial-gradient(50% 50% at 50% 100%, ${from}${dark ? '24' : '14'}, transparent 70%), ${background};`);

  if (style.surface === 'soft') add(hooks.card, `box-shadow: 0 1px 2px rgba(15, 23, 42, ${dark ? 0.3 : 0.05}), 0 12px 32px -14px rgba(15, 23, 42, ${dark ? 0.6 : 0.22});`);
  if (style.surface === 'glass') add(hooks.card, `background-color: ${card}${dark ? 'b8' : 'c2'} !important; backdrop-filter: blur(16px) saturate(1.5); -webkit-backdrop-filter: blur(16px) saturate(1.5); border-color: ${dark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.6)'} !important; box-shadow: 0 10px 30px -12px rgba(15, 23, 42, ${dark ? 0.55 : 0.25});`);
  // A 4px gradient strip along the top, drawn as a background layer so rounded corners stay intact.
  if (style.gradientAccent) add(hooks.card, `background-image: linear-gradient(90deg, ${from}, ${to}) !important; background-size: 100% 4px !important; background-repeat: no-repeat !important; background-position: top !important;`);

  if (style.gradientButtons) add(hooks.primaryButton, `background: ${gradient} !important; color: ${readableOn(from)} !important; border-color: transparent !important; box-shadow: 0 6px 18px -8px ${from};`);
  if (style.buttonShape !== 'theme') add(hooks.button, `border-radius: ${style.buttonShape === 'pill' ? '999px' : '0'} !important;`);

  if (style.inputStyle === 'filled') add(hooks.input, `background: ${muted} !important; border-color: transparent !important; box-shadow: none !important;`);
  if (style.inputStyle === 'underline') add(hooks.input, 'background: transparent !important; border-width: 0 0 1.5px !important; border-radius: 0 !important; box-shadow: none !important; padding-left: 2px !important;');

  if (style.density !== 'comfortable') {
    const compact = style.density === 'compact';
    add(hooks.input, `min-height: ${compact ? '2rem' : '2.75rem'}; font-size: ${compact ? '0.8125rem' : '0.9375rem'};`);
    add(hooks.button, `min-height: ${compact ? '2rem' : '2.75rem'}; padding-inline: ${compact ? '0.75rem' : '1.25rem'};`);
  }

  if (style.motion !== 'off') {
    const expressive = style.motion === 'expressive';
    const ms = expressive ? 520 : 320, distance = expressive ? 14 : 6;
    const motionRules: string[] = [
      `@keyframes cs-enter { from { opacity: 0; transform: translateY(${distance}px)${expressive ? ' scale(0.985)' : ''}; } to { opacity: 1; transform: none; } }`,
    ];
    // `backwards` (not `both`): the entrance plays as before but does not pin transform/opacity after it ends, so a
    // part's own hover and entrance effects show (T0-16 on the canvas, batch B in every shipped target).
    const fill = hooks.enterFill ?? 'both';
    if (hooks.enter) {
      motionRules.push(`${at(hooks.enter)} { animation: cs-enter ${ms}ms cubic-bezier(0.2, 0.7, 0.2, 1) ${fill}; }`);
      for (let index = 2; index <= 8; index++) motionRules.push(`${at(hooks.enter.split(',').map(part => `${part.trim()}:nth-child(${index})`).join(', '))} { animation-delay: ${(index - 1) * (expressive ? 60 : 35)}ms; }`);
    }
    if (hooks.screen) motionRules.push(`${at(hooks.screen)} { animation: cs-enter ${ms}ms cubic-bezier(0.2, 0.7, 0.2, 1) ${fill}; }`);
    if (expressive) {
      if (hooks.card) motionRules.push(`${at(hooks.card)} { transition: transform 200ms ease, box-shadow 200ms ease; }`, `${at(hooks.card.split(',').map(part => `${part.trim()}:hover`).join(', '))} { transform: translateY(-2px); }`);
      if (hooks.button) motionRules.push(`${at(hooks.button)} { transition: transform 120ms ease, filter 160ms ease; }`, `${at(hooks.button.split(',').map(part => `${part.trim()}:active`).join(', '))} { transform: scale(0.97); }`);
    }
    rules.push(`@media (prefers-reduced-motion: no-preference) {\n${motionRules.join('\n')}\n}`);
  }
  rules.push(...componentRules(style.components, colors, hooks));
  return rules.filter(Boolean).join('\n');
}

/** Heading size `steps` ratio steps above the base (px, whole numbers). h4 = 1 step … h1 = 4 steps. */
export const headingSize = (base: number, ratio: number, steps: number) => Math.round(base * ratio ** steps);
/** Spacing steps of a grid unit: 0, 1, 2, 3, 4, 6, 8, 12, 16 × unit. */
export const spaceSteps = (unit: number) => [0, 1, 2, 3, 4, 6, 8, 12, 16].map(step => step * unit);

/** Component styles as CSS rules for one target (selectors from its hooks). */
function componentRules(components: ComponentStyles, colors: Record<string, string>, hooks: StyleHooks): string[] {
  const rules: string[] = [];
  const at = (selector: string) => within(hooks.scope, selector);
  const add = (selector: string | undefined, body: string[]) => { const text = body.filter(Boolean).join(' '); if (selector?.trim() && text) rules.push(`${at(selector)} { ${text} }`); };
  const colour = (ref: string | undefined) => !ref ? '' : HEX.test(ref) ? ref : HEX.test(colors[ref] ?? '') ? colors[ref] : '';
  const px = (value: number | undefined) => value === undefined ? '' : `${value}px`;
  const { button, input, slider, card, heading, badge, type } = components;
  if (button) {
    add(hooks.button, [button.height ? `min-height: ${px(button.height)} !important;` : '', button.minWidth ? `min-width: ${px(button.minWidth)} !important;` : '', button.paddingX !== undefined ? `padding-inline: ${px(button.paddingX)} !important;` : '', button.weight ? `font-weight: ${button.weight} !important;` : '', button.radius !== undefined ? `border-radius: ${px(button.radius)} !important;` : '', button.uppercase ? 'text-transform: uppercase; letter-spacing: 0.04em;' : '']);
    add(hooks.primaryButton, [colour(button.primary) ? `background: ${colour(button.primary)} !important; border-color: ${colour(button.primary)} !important;` : '', colour(button.primaryText) ? `color: ${colour(button.primaryText)} !important;` : '']);
  }
  if (input) {
    add(hooks.input, [input.height ? `min-height: ${px(input.height)} !important;` : '', input.radius !== undefined ? `border-radius: ${px(input.radius)} !important;` : '', input.borderWidth !== undefined ? `border-width: ${px(input.borderWidth)} !important;` : '', colour(input.border) ? `border-color: ${colour(input.border)} !important;` : '', colour(input.background) ? `background: ${colour(input.background)} !important;` : '']);
    if (colour(input.focus)) add(hooks.input.split(',').map(part => `${part.trim()}:focus-within, ${part.trim()}:focus`).join(', '), [`border-color: ${colour(input.focus)} !important; box-shadow: 0 0 0 3px ${colour(input.focus)}40 !important;`]);
  }
  if (slider && hooks.slider) {
    add(hooks.slider.track, [slider.track ? `height: ${px(slider.track)} !important;` : '', colour(slider.trackColour) ? `background: ${colour(slider.trackColour)} !important;` : '']);
    add(hooks.slider.fill, [colour(slider.fill) ? `background: ${colour(slider.fill)} !important;` : '']);
    add(hooks.slider.thumb, [slider.thumb ? `width: ${px(slider.thumb)} !important; height: ${px(slider.thumb)} !important;` : '', colour(slider.thumbColour) ? `background: ${colour(slider.thumbColour)} !important; border-color: ${colour(slider.thumbColour)} !important;` : '']);
    // Native range inputs (published templates, plain HTML): the accent colour.
    if (colour(slider.fill)) add("input[type='range']", [`accent-color: ${colour(slider.fill)};`]);
  }
  if (card) add(hooks.card, [card.padding !== undefined ? `padding: ${px(card.padding)} !important;` : '', card.radius !== undefined ? `border-radius: ${px(card.radius)} !important;` : '', colour(card.border) ? `border-color: ${colour(card.border)} !important;` : '', colour(card.background) ? `background-color: ${colour(card.background)} !important;` : '', card.shadow ? `box-shadow: ${{ none: 'none', soft: '0 1px 2px rgba(15,23,42,.06), 0 8px 24px -12px rgba(15,23,42,.25)', strong: '0 2px 4px rgba(15,23,42,.08), 0 18px 40px -14px rgba(15,23,42,.45)' }[card.shadow]} !important;` : '']);
  // One surface per layer: a card inside another card draws no shadow of its own; the outer card keeps the kit's depth.
  if (hooks.card) { const parts = hooks.card.split(',').map(part => part.trim()).filter(Boolean); add(parts.flatMap(outer => parts.map(inner => `${outer} ${inner}`)).join(', '), ['box-shadow: none !important;']); }
  if (heading) add(hooks.page.split(',').flatMap(part => ['h1', 'h2', 'h3', 'h4'].map(level => `${part.trim()} ${level}`)).join(', '), [heading.weight ? `font-weight: ${heading.weight} !important;` : '', colour(heading.colour) ? `color: ${colour(heading.colour)} !important;` : '', heading.scale && heading.scale !== 100 ? `zoom: ${heading.scale / 100};` : '']);
  // Type scale: body text at the base size, headings h4…h1 one to four ratio steps above it (rounded to whole px).
  if (type && (type.base || type.ratio || type.lineHeight)) {
    const base = type.base ?? 16, ratio = (type.ratio ?? 125) / 100;
    const pagePart = (tags: string[]) => hooks.page.split(',').flatMap(part => tags.map(tag => `${part.trim()} ${tag}`)).join(', ');
    if (type.base || type.lineHeight) add(hooks.page, [type.base ? `font-size: ${base}px;` : '', type.lineHeight ? `line-height: ${type.lineHeight / 100};` : '']);
    if (type.base) add(pagePart(['p', 'li', 'label', "fieldset span[id$='-label']", 'td', 'th', 'input', 'textarea', 'select']), [`font-size: ${base}px !important;`]);
    if (type.base || type.ratio) (['h4', 'h3', 'h2', 'h1'] as const).forEach((tag, step) => add(pagePart([tag]), [`font-size: ${headingSize(base, ratio, step + 1)}px !important; line-height: 1.25 !important;`]));
  }
  if (badge) add(hooks.badge, [badge.radius !== undefined ? `border-radius: ${px(badge.radius)} !important;` : '', badge.weight ? `font-weight: ${badge.weight} !important;` : '', badge.uppercase ? 'text-transform: uppercase; letter-spacing: 0.04em;' : '']);
  return rules;
}

// ---- Hooks per target ------------------------------------------------------------------------------------------
/** Studio canvas (shadcn components and rich HTML). Motion only plays in Preview mode (see App). */
export const canvasHooks = (scope: string): StyleHooks => ({
  scope, page: '&',
  card: "[data-slot='card'], .rich-node .rounded-lg.border, .rich-node .rounded-xl.border",
  button: "[data-slot='button']", primaryButton: "[data-slot='button'][data-variant='default']",
  input: "[data-slot='input'], [data-slot='textarea'], [data-slot='select-trigger']",
  // A part with its own entrance class runs that effect instead of the design's motion (T0-16).
  enter: '.root-node > .node-content > .canvas-node:not([class*="fx-enter-"])', screen: '.canvas-document',
  enterFill: 'backwards',
  slider: { track: "[data-slot='slider-track']", fill: "[data-slot='slider-range']", thumb: "[data-slot='slider-thumb']" }, badge: "[data-slot='badge']",
});
/** Constellation preview / runner studio templates (Cosmos components inside .cp-* wrappers). */
export const previewHooks: StyleHooks = {
  scope: '.cp-page', page: '&', card: '.cp-card', button: '.cp-button button', primaryButton: '.cp-button button[data-variant=primary], .cp-button button:not([data-variant])',
  // Plain text, select and search controls only (date inputs are several small inputs inside one box), and Pega's own
  // fields in the design's regions, as the published template styles them (templateHooks).
  input: '.cp-input input, .cp-textarea textarea, .cp-select select, .cp-search input, .sc-lib-shadcn .sc-input',
  enter: '& > .cp-node > .cp-stack > *:not([class*="fx-enter-"]), & > .cp-node > * > .cp-stack > *:not([class*="fx-enter-"])', enterFill: 'backwards',
  slider: { track: '.cp-slider input[type=range]', fill: '', thumb: '' }, badge: '.cp-badge > span',
};
/** Runner around Pega's own views (React SDK / Material UI). */
export const runnerHooks: StyleHooks = {
  scope: '.sr', page: '&', card: '.sr-card', button: '.MuiButton-root',
  primaryButton: '.MuiButton-containedPrimary', input: '.MuiOutlinedInput-root', enter: '', screen: '.sr-screen', enterFill: 'backwards',
  slider: { track: '.MuiSlider-rail', fill: '.MuiSlider-track', thumb: '.MuiSlider-thumb' }, badge: '.MuiChip-root',
};
/** Published FORM templates: rules nest inside the template's styled-components wrapper ("&"), so they work in Pega's shadow DOM and under its content security policy. */
export const templateHooks: StyleHooks = {
  // Cards: the design's own cards only. Never the wrapper ("&"): Pega's assignment card is the frame (W1), and never a
  // card drawn frameless (.studio-native-frame): the kit's card padding, radius and shadow are !important and beat the
  // frameless rule, leaving a shadowed box with its edge on the fields (live 26.1.1, 2026-12-11, M-8004).
  scope: '&', page: '&', card: '.studio-native-card:not(.studio-native-frame)', button: 'button', primaryButton: "button[type='submit'], .studio-primary",
  input: "input:not([type=checkbox]):not([type=radio]):not([type=range]), select, textarea", enter: '.studio-native-field:not([class*="fx-enter-"]), .studio-native-content:not([class*="fx-enter-"]) > *:not([class*="fx-enter-"])', enterFill: 'backwards',
  slider: { track: '.studio-range-track', fill: '', thumb: '' }, badge: '.studio-native-badge',
};
/** Exported React apps: shadcn/ui (data-slot) and the class names of the other seven libraries. */
export const reactHooks: StyleHooks = {
  scope: 'body', page: '&',
  card: "[data-slot='card'], .MuiCard-root, .ant-card, .fui-Card, .mantine-Card-root, .cds--tile, .card",
  button: "[data-slot='button'], .MuiButton-root, .ant-btn, .fui-Button, .mantine-Button-root, .cds--btn, .btn",
  primaryButton: "[data-slot='button'].bg-primary, .MuiButton-containedPrimary, .ant-btn-primary, .mantine-Button-root[data-variant='filled'], .cds--btn--primary, .btn-primary",
  input: "[data-slot='input'], [data-slot='textarea'], [data-slot='select-trigger'], .MuiOutlinedInput-root, .ant-input, .ant-select-selector, .fui-Input, .mantine-Input-input, .cds--text-input, .form-control, .form-select",
  enter: '.studio-view > * > *:not([class*="fx-enter-"])', screen: '.studio-view', enterFill: 'backwards',
  slider: { track: "[data-slot='slider-track'], .MuiSlider-rail, .ant-slider-rail, .mantine-Slider-track", fill: "[data-slot='slider-range'], .MuiSlider-track, .ant-slider-track, .mantine-Slider-bar", thumb: "[data-slot='slider-thumb'], .MuiSlider-thumb, .ant-slider-handle, .mantine-Slider-thumb" },
  badge: "[data-slot='badge'], .MuiChip-root, .ant-tag, .fui-Badge, .mantine-Badge-root, .cds--tag, .badge",
};

// ---- Per-component gradients ------------------------------------------------------------------------------------
/** A component background gradient, stored as "from,to,angle" (two hex colours, degrees). '' = none. */
export interface NodeGradient { from: string; to: string; angle: number }
export const GRADIENT_ANGLES = [90, 135, 180, 225] as const;
const NODE_GRADIENT = /^(#[0-9a-f]{6}),(#[0-9a-f]{6}),(\d{1,3})$/i;
export function parseGradient(text: string | undefined): NodeGradient | null {
  const match = (text ?? '').trim().match(NODE_GRADIENT);
  if (!match) return null;
  const angle = Number(match[3]);
  return angle <= 360 ? { from: match[1].toLowerCase(), to: match[2].toLowerCase(), angle } : null;
}
export const formatGradient = (gradient: NodeGradient) => `${gradient.from},${gradient.to},${Math.round(gradient.angle) % 361}`;
/** CSS background-image for a component gradient ('' for none or invalid). */
export function gradientValue(text: string | undefined): string {
  const gradient = parseGradient(text);
  return gradient ? `linear-gradient(${gradient.angle}deg, ${gradient.from}, ${gradient.to})` : '';
}
/** Exactly what gradientValue produces: targets that receive CSS from outside (runner) accept nothing else. */
export const GRADIENT_CSS = /^linear-gradient\(\d{1,3}deg, #[0-9a-f]{6}, #[0-9a-f]{6}\)$/i;

/** Gradient boxes on plain components (text, metric, alert, rich content) get breathing room and rounded corners. */
export function gradientBox(item: { kind: string; gradient?: string; backgroundImage?: string; backgroundShade?: number }, containers: ReadonlySet<string>): Record<string, string> {
  const gradient = gradientValue(item.gradient);
  const picture = backgroundImageValue(item);
  const image = [gradient, picture].filter(Boolean).join(', ');
  if (!image) return {};
  const cover: Record<string, string> = picture ? { backgroundSize: 'cover', backgroundPosition: 'center' } : {};
  return ['button', 'badge', 'card', ...containers].includes(item.kind) ? { backgroundImage: image, ...cover } : { backgroundImage: image, ...cover, padding: '16px', borderRadius: '12px' };
}
/** A container's or card's background image as CSS layers: a darkening layer (shade %) over the picture. The source is
 * checked by the caller's validation (parseDesign → imageUrl: https or an uploaded png/jpeg/webp/gif, no quotes). */
export function backgroundImageValue(item: { kind: string; backgroundImage?: string; backgroundShade?: number }): string {
  const source = item.backgroundImage;
  if (!source || /["'()\\\s]/.test(source.replace(/^data:image\/[a-z]+;base64,/, ''))) return '';
  const shade = Math.max(0, Math.min(80, Number(item.backgroundShade) || 0)) / 100;
  return `${shade ? `linear-gradient(rgba(0,0,0,${shade}), rgba(0,0,0,${shade})), ` : ''}url("${source}")`;
}
/** Black or near-white text, whichever stays readable on both ends of a gradient. */
export function readableOnGradient(gradient: NodeGradient, contrast: (a: string, b: string) => number | null): string {
  const worst = (text: string) => Math.min(contrast(text, gradient.from) ?? 0, contrast(text, gradient.to) ?? 0);
  return worst('#ffffff') >= worst('#18181b') ? '#ffffff' : '#18181b';
}

/** Web fonts a style uses (body and headings). */
export const styleWebFonts = (style: StyleSettings) => [...new Set([style.font, style.headingFont])].filter(isWebFont);
/** Google Fonts stylesheet for the style's web fonts ('' when it uses none). */
export function fontHref(style: StyleSettings): string {
  const used = styleWebFonts(style);
  return used.length ? `https://fonts.googleapis.com/css2?${used.map(id => `family=${webFonts[id].family.replace(/ /g, '+')}:wght@${fontWeights(id).join(';')}`).join('&')}&display=swap` : '';
}
/** A font stylesheet address that is safe to load (Google Fonts css2 only). */
export const safeFontHref = (href: unknown): href is string => typeof href === 'string' && href.length < 1000 && /^https:\/\/fonts\.googleapis\.com\/css2\?[A-Za-z0-9+:;@=&_.-]+$/.test(href);
