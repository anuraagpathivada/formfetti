// Per-component interaction and responsiveness: hover effect, entrance animation, visibility per screen size, sticky
// positioning and a tooltip. Stored on the node (`interaction`), rendered everywhere as `fx-*` classes plus one shared
// stylesheet (INTERACTION_CSS). Hover and motion respect devices without hover and people who ask for reduced motion.

export const hoverEffects = ['', 'lift', 'glow', 'grow', 'dim', 'tilt', 'press'] as const;
export const entrances = ['', 'none', 'fade', 'rise', 'zoom', 'slide', 'blur', 'pop'] as const;
/** The part's surface ("morphism" looks). Exported app and studio only: Pega keeps its own look, so publishing to Pega
 *  drops it (forPega). */
export const surfaces = ['', 'glass', 'soft', 'clay', 'raised', 'outline'] as const;
/** A short call for attention after the part appears: three beats at most (under five seconds, WCAG 2.2.2). */
export const attentions = ['', 'pulse', 'breathe'] as const;
export const screens = ['mobile', 'tablet', 'desktop'] as const;
export type Screen = typeof screens[number];

export interface Interaction {
  /** '' = none. */
  hover: typeof hoverEffects[number];
  /** '' = follow the design's motion setting, 'none' = never animate this component. */
  enter: typeof entrances[number];
  /** Screen sizes this component is hidden on (mobile < 640px ≤ tablet < 1024px ≤ desktop). */
  hide: Screen[];
  /** Stays at the top while the page scrolls (headers, summaries, action bars). */
  sticky: boolean;
  /** Help shown on hover and keyboard focus: a styled tooltip (data-tip, shared CSS) and the element's description for
   * screen readers (aria-description). */
  tooltip: string;
  /** Where the tooltip opens: above (default) or below. */
  tipPlacement?: 'top' | 'bottom';
  /** '' = the part as it is. */
  surface?: typeof surfaces[number];
  /** '' = none. */
  attention?: typeof attentions[number];
}
export const noInteraction: Interaction = { hover: '', enter: '', hide: [], sticky: false, tooltip: '' };
export const MAX_TOOLTIP = 300;

export const interactionLabels = {
  hover: { '': 'None', lift: 'Lift', glow: 'Glow', grow: 'Grow', dim: 'Dim', tilt: 'Tilt', press: 'Press' },
  enter: { '': 'Design default', none: 'No animation', fade: 'Fade in', rise: 'Rise', zoom: 'Zoom', slide: 'Slide in', blur: 'Blur in', pop: 'Pop' },
  surface: { '': 'As it is', glass: 'Glass', soft: 'Soft (neumorphic)', clay: 'Clay', raised: 'Raised', outline: 'Outline' },
  attention: { '': 'None', pulse: 'Pulse', breathe: 'Breathe' },
  screen: { mobile: 'Mobile', tablet: 'Tablet', desktop: 'Desktop' },
} as const;

/** A complete, valid interaction from anything; undefined when nothing is set (keeps designs small). */
export function normalizeInteraction(value: unknown): Interaction | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const raw = value as Record<string, unknown>;
  const result: Interaction = {
    hover: hoverEffects.includes(raw.hover as never) ? raw.hover as Interaction['hover'] : '',
    enter: entrances.includes(raw.enter as never) ? raw.enter as Interaction['enter'] : '',
    hide: Array.isArray(raw.hide) ? screens.filter(screen => (raw.hide as unknown[]).includes(screen)) : [],
    sticky: raw.sticky === true,
    tooltip: typeof raw.tooltip === 'string' ? raw.tooltip.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, MAX_TOOLTIP) : '',
    ...(raw.tipPlacement === 'bottom' ? { tipPlacement: 'bottom' as const } : {}),
    ...(surfaces.includes(raw.surface as never) && raw.surface ? { surface: raw.surface as Interaction['surface'] } : {}),
    ...(attentions.includes(raw.attention as never) && raw.attention ? { attention: raw.attention as Interaction['attention'] } : {}),
  };
  return isEmpty(result) ? undefined : result;
}
export const isEmpty = (value: Interaction) => !value.hover && !value.enter && !value.hide.length && !value.sticky && !value.tooltip && !value.surface && !value.attention;

/** The interaction as Pega gets it: without the surface, which is exported app only (Pega keeps its own look). */
export function forPega(value: Interaction | undefined): Interaction | undefined {
  const fx = normalizeInteraction(value);
  if (!fx?.surface) return fx;
  const { surface: _surface, ...rest } = fx;
  return normalizeInteraction(rest);
}

/** The fx-* classes for a component ('' when none). */
export function fxClasses(value: Interaction | undefined): string {
  const fx = normalizeInteraction(value);
  if (!fx) return '';
  return [fx.hover && `fx-hover-${fx.hover}`, fx.enter && `fx-enter-${fx.enter}`, ...fx.hide.map(screen => `fx-hide-${screen}`), fx.sticky && 'fx-sticky', fx.surface && `fx-surface-${fx.surface}`, fx.attention && `fx-attention-${fx.attention}`, fx.tooltip && 'fx-tip', fx.tooltip && fx.tipPlacement === 'bottom' && 'fx-tip-bottom'].filter(Boolean).join(' ');
}
export const fxTooltip = (value: Interaction | undefined) => normalizeInteraction(value)?.tooltip ?? '';

/** True when any component in the tree uses interaction settings (targets add the stylesheet only then). */
export function usesInteraction(node: { interaction?: Interaction; children: unknown[] }): boolean {
  return !!fxClasses(node.interaction) || (node.children as typeof node[]).some(usesInteraction);
}

/** Breakpoints match the studio artboards: mobile 390, tablet 768, desktop 1024. */
const hideRules = (prefix = '') => [
  `@media (max-width: 639.98px) { ${prefix}.fx-hide-mobile { display: none !important; } }`,
  `@media (min-width: 640px) and (max-width: 1023.98px) { ${prefix}.fx-hide-tablet { display: none !important; } }`,
  `@media (min-width: 1024px) { ${prefix}.fx-hide-desktop { display: none !important; } }`,
];
/** Shared stylesheet for exports, published templates and the runner (plain CSS, no variables or URLs). */
export const INTERACTION_CSS = [
  '@media (hover: hover) and (prefers-reduced-motion: no-preference) {',
  '.fx-hover-lift, .fx-hover-grow, .fx-hover-glow { transition: transform 200ms ease, filter 200ms ease; }',
  '.fx-hover-lift:hover { transform: translateY(-4px); filter: drop-shadow(0 12px 16px rgba(15, 23, 42, 0.18)); }',
  '.fx-hover-grow:hover { transform: scale(1.025); }',
  '.fx-hover-glow:hover { filter: drop-shadow(0 0 14px rgba(99, 102, 241, 0.5)); }',
  '.fx-hover-tilt { transition: transform 240ms ease; transform-origin: center; }',
  '.fx-hover-tilt:hover { transform: perspective(900px) rotateX(3deg) rotateY(-4deg) translateY(-2px); }',
  '.fx-hover-press { transition: transform 140ms ease; }',
  '.fx-hover-press:hover { transform: translateY(-1px); }',
  '.fx-hover-press:active { transform: scale(0.97); }',
  '}',
  '@media (hover: hover) { .fx-hover-dim { transition: opacity 160ms ease; } .fx-hover-dim:hover { opacity: 0.8; } }',
  '@media (prefers-reduced-motion: no-preference) {',
  '@keyframes fx-fade { from { opacity: 0; } to { opacity: 1; } }',
  '@keyframes fx-rise { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: none; } }',
  '@keyframes fx-zoom { from { opacity: 0; transform: scale(0.94); } to { opacity: 1; transform: none; } }',
  '.fx-enter-fade { animation: fx-fade 500ms ease backwards; }',
  '.fx-enter-rise { animation: fx-rise 560ms cubic-bezier(0.2, 0.7, 0.2, 1) backwards; }',
  '.fx-enter-zoom { animation: fx-zoom 460ms cubic-bezier(0.2, 0.7, 0.2, 1) backwards; }',
  '@keyframes fx-slide { from { opacity: 0; transform: translateX(-24px); } to { opacity: 1; transform: none; } }',
  '@keyframes fx-blur { from { opacity: 0; filter: blur(10px); } to { opacity: 1; filter: none; } }',
  '@keyframes fx-pop { 0% { opacity: 0; transform: scale(0.85); } 70% { opacity: 1; transform: scale(1.03); } 100% { transform: none; } }',
  '.fx-enter-slide { animation: fx-slide 520ms cubic-bezier(0.2, 0.7, 0.2, 1) backwards; }',
  '.fx-enter-blur { animation: fx-blur 600ms ease backwards; }',
  '.fx-enter-pop { animation: fx-pop 480ms cubic-bezier(0.2, 0.7, 0.2, 1) backwards; }',
  // Attention: three beats after the entrance, then still (under five seconds: WCAG 2.2.2 needs no pause control).
  '@keyframes fx-pulse { 0% { box-shadow: 0 0 0 0 rgba(99, 102, 241, 0.45); } 100% { box-shadow: 0 0 0 14px rgba(99, 102, 241, 0); } }',
  '@keyframes fx-breathe { 0%, 100% { transform: none; } 50% { transform: scale(1.02); } }',
  '.fx-attention-pulse { animation: fx-pulse 1.4s ease-out 600ms 3; }',
  '.fx-attention-breathe { animation: fx-breathe 1.5s ease-in-out 600ms 3; }',
  // Both on one part: one animation list, so the entrance still plays before the beats.
  '.fx-enter-fade.fx-attention-pulse { animation: fx-fade 500ms ease backwards, fx-pulse 1.4s ease-out 600ms 3; }',
  '.fx-enter-fade.fx-attention-breathe { animation: fx-fade 500ms ease backwards, fx-breathe 1.5s ease-in-out 600ms 3; }',
  '.fx-enter-rise.fx-attention-pulse { animation: fx-rise 560ms cubic-bezier(0.2, 0.7, 0.2, 1) backwards, fx-pulse 1.4s ease-out 600ms 3; }',
  '.fx-enter-rise.fx-attention-breathe { animation: fx-rise 560ms cubic-bezier(0.2, 0.7, 0.2, 1) backwards, fx-breathe 1.5s ease-in-out 600ms 3; }',
  '.fx-enter-zoom.fx-attention-pulse { animation: fx-zoom 460ms cubic-bezier(0.2, 0.7, 0.2, 1) backwards, fx-pulse 1.4s ease-out 600ms 3; }',
  '.fx-enter-zoom.fx-attention-breathe { animation: fx-zoom 460ms cubic-bezier(0.2, 0.7, 0.2, 1) backwards, fx-breathe 1.5s ease-in-out 600ms 3; }',
  '.fx-enter-slide.fx-attention-pulse { animation: fx-slide 520ms cubic-bezier(0.2, 0.7, 0.2, 1) backwards, fx-pulse 1.4s ease-out 600ms 3; }',
  '.fx-enter-slide.fx-attention-breathe { animation: fx-slide 520ms cubic-bezier(0.2, 0.7, 0.2, 1) backwards, fx-breathe 1.5s ease-in-out 600ms 3; }',
  '.fx-enter-blur.fx-attention-pulse { animation: fx-blur 600ms ease backwards, fx-pulse 1.4s ease-out 600ms 3; }',
  '.fx-enter-blur.fx-attention-breathe { animation: fx-blur 600ms ease backwards, fx-breathe 1.5s ease-in-out 600ms 3; }',
  '.fx-enter-pop.fx-attention-pulse { animation: fx-pop 480ms cubic-bezier(0.2, 0.7, 0.2, 1) backwards, fx-pulse 1.4s ease-out 600ms 3; }',
  '.fx-enter-pop.fx-attention-breathe { animation: fx-pop 480ms cubic-bezier(0.2, 0.7, 0.2, 1) backwards, fx-breathe 1.5s ease-in-out 600ms 3; }',
  '}',
  // No entrance, but an attention effect still plays its beats (review 2026-12-23).
  '.fx-enter-none:not(.fx-attention-pulse):not(.fx-attention-breathe) { animation: none !important; }',
  // Surfaces ("morphisms"): exported app and studio only (forPega drops them). Plain colours, light and dark. Each
  // brings its own inner space, so the part's content never touches the panel's edge.
  // The surface is the card: a part that draws its own card (a stat, a chart) drops it inside one, so there is never a
  // card inside a card (unslop pass 2026-12-24). Only the part's own outer card (the export wraps it as surface > fit
  // box > card): a container with a surface keeps its children's cards, and cards inside a part keep theirs.
  ':is(.fx-surface-glass, .fx-surface-soft, .fx-surface-clay, .fx-surface-raised, .fx-surface-outline) > div > :is(.bg-card.border, .bg-card.ring-1) { border-color: transparent !important; background: transparent !important; box-shadow: none !important; padding: 0 !important; }',
  '.fx-surface-glass { padding: 16px 20px; background: rgba(255, 255, 255, 0.58); -webkit-backdrop-filter: blur(14px) saturate(160%); backdrop-filter: blur(14px) saturate(160%); border: 1px solid rgba(255, 255, 255, 0.65); border-radius: 16px; box-shadow: 0 8px 32px rgba(15, 23, 42, 0.12); }',
  '.dark .fx-surface-glass { background: rgba(24, 24, 27, 0.55); border-color: rgba(255, 255, 255, 0.12); box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4); }',
  '.fx-surface-soft { padding: 16px 20px; background: #eef1f6; border: 0; border-radius: 18px; box-shadow: 8px 8px 18px rgba(163, 177, 198, 0.55), -8px -8px 18px rgba(255, 255, 255, 0.9); }',
  '.dark .fx-surface-soft { background: #23262d; box-shadow: 8px 8px 18px rgba(0, 0, 0, 0.5), -8px -8px 18px rgba(255, 255, 255, 0.04); }',
  '.fx-surface-clay { padding: 16px 20px; background: #fbfaff; border: 0; border-radius: 24px; box-shadow: 0 14px 28px rgba(76, 61, 140, 0.18), inset 0 -6px 12px rgba(76, 61, 140, 0.1), inset 0 6px 12px rgba(255, 255, 255, 0.85); }',
  '.dark .fx-surface-clay { background: #2a2738; box-shadow: 0 14px 28px rgba(0, 0, 0, 0.45), inset 0 -6px 12px rgba(0, 0, 0, 0.3), inset 0 6px 12px rgba(255, 255, 255, 0.06); }',
  '.fx-surface-raised { padding: 16px 20px; background: #ffffff; border-radius: 14px; box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06), 0 10px 24px rgba(15, 23, 42, 0.1); }',
  '.dark .fx-surface-raised { background: #1f2026; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.4), 0 10px 24px rgba(0, 0, 0, 0.45); }',
  '.fx-surface-outline { padding: 16px 20px; background: transparent; border: 1.5px solid rgba(15, 23, 42, 0.16); border-radius: 14px; box-shadow: none; }',
  '.dark .fx-surface-outline { border-color: rgba(255, 255, 255, 0.2); }',
  '.fx-sticky { position: sticky; top: 0; z-index: 5; }',
  // Tooltips: shown on hover and keyboard focus; positioned from the component, never covering the pointer.
  // Class strength, not :where(): host styles (Pega's static content wrappers) set position and would win, and the tooltip
  // would then be placed against a far-away ancestor. Sticky components keep sticky (it also positions the tooltip).
  '.fx-tip:not(.fx-sticky) { position: relative; }',
  '.fx-tip:is(:hover, :focus-within)::after { content: attr(data-tip); position: absolute; left: 50%; bottom: calc(100% + 8px); transform: translateX(-50%); width: max-content; max-width: min(280px, 90vw); padding: 6px 10px; border-radius: 8px; background: #18181b; color: #fafafa; font: 500 12px/1.45 system-ui, sans-serif; text-align: left; white-space: normal; overflow-wrap: anywhere; box-shadow: 0 6px 18px rgba(15, 23, 42, 0.25); z-index: 60; pointer-events: none; }',
  '.fx-tip:is(:hover, :focus-within)::before { content: ""; position: absolute; left: 50%; bottom: calc(100% + 3px); transform: translateX(-50%) rotate(45deg); width: 10px; height: 10px; background: #18181b; z-index: 60; pointer-events: none; }',
  '.fx-tip-bottom:is(:hover, :focus-within)::after { bottom: auto; top: calc(100% + 8px); }',
  '.fx-tip-bottom:is(:hover, :focus-within)::before { bottom: auto; top: calc(100% + 3px); }',
  '@media (prefers-reduced-motion: no-preference) { @keyframes fx-tip-in { from { opacity: 0; } to { opacity: 1; } } .fx-tip:is(:hover, :focus-within)::after, .fx-tip:is(:hover, :focus-within)::before { animation: fx-tip-in 120ms ease 150ms both; } }',
  ...hideRules(),
].join('\n');

const escapeAttr = (text: string) => text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
/**
 * Adds the fx classes (and tooltip) to the root element of generated markup: HTML (`class`) or JSX (`className`).
 * Works on the element itself rather than a wrapper, so grid cells, free-canvas positions and stacking stay intact.
 * Falls back to a wrapper only when the root's class is a JSX expression.
 */
export function withInteraction(markup: string, value: Interaction | undefined, jsx: boolean): string {
  const classes = fxClasses(value);
  const tooltip = fxTooltip(value);
  if (!classes && !tooltip) return markup;
  const match = markup.match(/^(\s*<[A-Za-z][\w.]*)((?:"[^"]*"|'[^']*'|\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}|[^>"'{])*?)(\/?>)/);
  const attribute = jsx ? 'className' : 'class';
  // Styled tooltip text (data-tip, drawn by INTERACTION_CSS) and the same text as a screen-reader description.
  // In JSX a plain string is written without braces: Pega's lint (react/jsx-curly-brace-presence, eslint-plugin-react
  // 7.37.5 in Pega's locked packages) refuses data-tip={"…"} unless the text needs them (live 2026-12-23, a Motor Claims
  // publish stopped). Braces only for a double quote, a backslash, a control character or an HTML entity (JSX would
  // decode "&amp;" in a plain attribute); ', {, }, <, > and a lone & are fine inside "…".
  const jsxValue = /["\\\u0000-\u001f]|&[A-Za-z\d#]+;/.test(tooltip) ? `{${JSON.stringify(tooltip)}}` : `"${tooltip}"`;
  const title = tooltip ? (jsx ? ` data-tip=${jsxValue} aria-description=${jsxValue}` : ` data-tip="${escapeAttr(tooltip)}" aria-description="${escapeAttr(tooltip)}"`) : '';
  // Library components (capitalised JSX tags) may not accept className/title (Ant Design Table, Fluent Field…): wrap them.
  if (!match || (jsx && (/\bclassName=\{/.test(match[2]) || /^\s*<[A-Z]/.test(match[1])))) {
    const indent = markup.match(/^\s*/)?.[0] ?? '';
    return `${indent}<div${classes ? ` ${attribute}="${classes}"` : ''}${title}>${markup.trim()}</div>`;
  }
  let attrs = match[2].replace(/\s+$/, '');
  // An existing class attribute ("…" or '…') is extended; a second one would be invalid JSX/HTML.
  const existing = new RegExp(`\\b${attribute}=(["'])([^"']*)\\1`);
  attrs = existing.test(attrs) ? attrs.replace(existing, (_, quote: string, current: string) => `${attribute}=${quote}${`${current} ${classes}`.trim()}${quote}`) : `${attrs}${classes ? ` ${attribute}="${classes}"` : ''}`;
  if (title && !/\bdata-tip=/.test(attrs)) attrs += title;
  return `${match[1]}${attrs}${match[3] === '/>' ? ' />' : '>'}${markup.slice(match[0].length)}`;
}
