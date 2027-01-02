// The built-in app shell's looks (App pages → App shell, when no design is picked). One markup, a look per class: each
// look sets the app's theme variables (shadcn names, the ones every exported screen and the Case cockpit read) on
// :root[data-shell=…] and dresses the rail. Classic is the menu exported apps had before looks existed: a flow
// saved without a look keeps it, so nothing changes for existing apps. No imports: this file ships into the exported app.

export type ShellLook = 'classic' | 'daylight' | 'dusk' | 'aurora' | 'tactile' | 'bloom';

export interface ShellInfo {
  id: ShellLook; name: string; about: string;
  /** Thumbnail colours for the studio's picker: page, rail, card, accent, text. */
  swatch: [string, string, string, string, string];
  dark?: boolean;
}

export const SHELLS: readonly ShellInfo[] = [
  { id: 'classic', name: 'Original', about: 'The plain menu exported apps have had so far; keeps your screens\' own theme.', swatch: ['#ffffff', '#f4f4f5', '#ffffff', '#18181b', '#18181b'] },
  { id: 'daylight', name: 'Daylight', about: 'Crisp white pages, a sky-blue accent and a light rail with icons.', swatch: ['#f7f9fc', '#ffffff', '#ffffff', '#0b6bcb', '#0f1b2d'] },
  { id: 'dusk', name: 'Dusk', about: 'A calm dark app: deep navy, warm amber accent, easy on the eyes.', swatch: ['#0e1524', '#0a101c', '#151e30', '#f2a93b', '#e7ecf5'], dark: true },
  { id: 'aurora', name: 'Aurora Glass', about: 'Soft colour light behind frosted cards; violet accent.', swatch: ['#eef0ff', '#ffffffb3', '#ffffffcc', '#6d4aff', '#1b1640'] },
  { id: 'tactile', name: 'Soft Tactile', about: 'Warm grey surfaces with gentle raised cards and rounded corners.', swatch: ['#eceae6', '#e4e1dc', '#f5f3ef', '#2f6f5e', '#26231f'] },
  { id: 'bloom', name: 'Bloom', about: 'Warm cream pages with a rose accent and round, friendly shapes.', swatch: ['#fff8f3', '#fff1ea', '#ffffff', '#b42a54', '#3a1f2a'] },
];

/** The look a flow's built-in shell uses: its setting when known, else Classic (flows saved before looks existed). */
export function shellLookOf(value: unknown): ShellLook {
  return SHELLS.some(shell => shell.id === value) ? value as ShellLook : 'classic';
}

const vars = (page: string, card: string, muted: string, mutedText: string, text: string, border: string, primary: string, onPrimary: string, radius: string, states = '') =>
  `${states}--background: ${page}; --foreground: ${text}; --card: ${card}; --card-foreground: ${text}; --popover: ${card}; --popover-foreground: ${text};
  --primary: ${primary}; --primary-foreground: ${onPrimary}; --secondary: ${muted}; --secondary-foreground: ${text}; --muted: ${muted};
  --muted-foreground: ${mutedText}; --accent: ${muted}; --accent-foreground: ${text}; --border: ${border}; --input: ${border}; --ring: ${primary}; --radius: ${radius};`;

/** Each look's theme values: page, card, muted, muted text, text, border, primary, on primary, radius (+ states). */
const LOOK_ARGS = {
  daylight: ['#f7f9fc', '#ffffff', '#eef3f9', '#52627a', '#0f1b2d', '#dfe6ef', '#0b6bcb', '#ffffff', '0.5rem'],
  dusk: ['#0e1524', '#151e30', '#1c2740', '#9aa8c0', '#e7ecf5', '#26324c', '#f2a93b', '#1a1204', '0.625rem', '--destructive: #f87171; --success: #4ade80; --warning: #fbbf24; '],
  aurora: ['#eef0ff', 'rgb(255 255 255 / .72)', 'rgb(255 255 255 / .55)', '#5b5680', '#1b1640', 'rgb(109 74 255 / .16)', '#6d4aff', '#ffffff', '0.875rem'],
  tactile: ['#eceae6', '#f5f3ef', '#e4e1dc', '#58524a', '#26231f', '#d9d5ce', '#2f6f5e', '#ffffff', '1rem'],
  bloom: ['#fff8f3', '#ffffff', '#fff1ea', '#7d5a66', '#3a1f2a', '#f3dcd3', '#b42a54', '#ffffff', '1.125rem'],
} as const satisfies Record<Exclude<ShellLook, 'classic'>, readonly string[]>;

/** A look's theme variables under another prefix (the studio's canvas uses --sc-), for the App preview. */
export function lookVariables(look: ShellLook, prefix = '--'): string {
  return look === 'classic' ? '' : vars(...(LOOK_ARGS[look] as unknown as Parameters<typeof vars>)).replace(/(^|[\s;])--/g, `$1${prefix}`);
}

/** The looks' styles. The rail markup (.ff-rail) is the exported app's; light looks leave dark mode to the app's theme. */
export const SHELL_CSS = `
/* App shell looks (Formfetti). */
:root[data-shell="daylight"]:not(.dark) { ${vars(...(LOOK_ARGS.daylight as unknown as Parameters<typeof vars>))} }
:root[data-shell="dusk"] { color-scheme: dark; ${vars(...(LOOK_ARGS.dusk as unknown as Parameters<typeof vars>))} }
:root[data-shell="aurora"]:not(.dark) { ${vars(...(LOOK_ARGS.aurora as unknown as Parameters<typeof vars>))} }
:root[data-shell="tactile"]:not(.dark) { ${vars(...(LOOK_ARGS.tactile as unknown as Parameters<typeof vars>))} }
:root[data-shell="bloom"]:not(.dark) { ${vars(...(LOOK_ARGS.bloom as unknown as Parameters<typeof vars>))} }
:root[data-shell]:not([data-shell="classic"]) body { background: var(--background); color: var(--foreground); }

.ff-rail { gap: 4px; padding: 16px; background: var(--card); border-right: 1px solid var(--border); }
.ff-rail .ff-brand { display: flex; align-items: center; gap: 8px; font-weight: 600; font-size: 16px; padding: 4px 8px 16px; }
.ff-rail .ff-logo { background: transparent; overflow: hidden; }
.ff-rail .ff-logo img { width: 100%; height: 100%; object-fit: contain; }
.ff-rail .ff-mark { display: grid; place-items: center; width: 32px; height: 32px; border-radius: calc(var(--radius) + 2px); background: var(--primary); color: var(--primary-foreground); font-weight: 600; }
.ff-rail > button, .ff-rail .ff-nav { display: flex; align-items: center; gap: 8px; }
.ff-rail svg { width: 18px; height: 18px; flex: none; stroke: currentColor; fill: none; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.ff-rail .ff-nav[aria-current="true"] { background: color-mix(in srgb, var(--primary) 12%, transparent); color: var(--foreground); font-weight: 600; box-shadow: inset 3px 0 0 var(--primary); }
.ff-rail .ff-count { margin-left: auto; min-width: 24px; padding: 0 8px; line-height: 20px; border-radius: 999px; background: var(--muted); color: var(--muted-foreground); font-size: 12px; text-align: center; font-variant-numeric: tabular-nums; }
/* The sliding marker (useNavMarker): drawn like the current item, which then leaves its own background to it. */
/* Desktop: the rail is sticky (the marker's containing block); on phones it is static, so it is made relative there. */
@media (max-width: 720px) { .ff-rail { position: relative; } }
.ff-rail > .ff-marker { position: absolute; top: 0; left: 0; z-index: 0; opacity: 0; pointer-events: none; border-radius: var(--radius); background: color-mix(in srgb, var(--primary) 12%, transparent); box-shadow: inset 3px 0 0 var(--primary); }
.ff-rail .ff-nav { position: relative; z-index: 1; }
.ff-rail.ff-marked .ff-nav[aria-current="true"] { background: transparent; box-shadow: none; }
@media (prefers-reduced-motion: no-preference) { .ff-rail > .ff-marker { transition: transform .28s cubic-bezier(.2, .8, .2, 1), width .28s cubic-bezier(.2, .8, .2, 1), height .28s cubic-bezier(.2, .8, .2, 1); } }
.ff-rail .ff-nav[aria-current="true"] .ff-count { background: var(--primary); color: var(--primary-foreground); }
.ff-rail .ff-cap { margin: 16px 12px 4px; font-size: 12px; color: var(--muted-foreground); }
.ff-rail .studio-app-create { justify-content: center; text-align: center; margin-top: 0; }
.ff-rail .ff-me { margin-top: auto; display: flex; align-items: center; gap: 8px; padding: 12px 8px 4px; border-top: 1px solid var(--border); }
.ff-rail .ff-me b { display: block; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 130px; }
.ff-rail .ff-me .studio-app-signout { margin: 0; padding: 2px 0; min-height: 24px; font-size: 13px; color: var(--muted-foreground); background: none; }
.ff-av { display: grid; place-items: center; width: 32px; height: 32px; flex: none; border-radius: 50%; background: color-mix(in srgb, var(--primary) 16%, var(--card)); color: var(--foreground); font-weight: 600; font-size: 13px; }
.ff-crumbs { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--muted-foreground); }
.ff-crumbs button { border: 0; background: none; padding: 2px 0; min-height: 24px; color: inherit; font: inherit; cursor: pointer; }
.ff-crumbs button:hover { color: var(--foreground); text-decoration: underline; }
.ff-crumbs b { color: var(--foreground); font-weight: 600; }

:root[data-shell="aurora"]:not(.dark) body { background: radial-gradient(60rem 40rem at 85% -10%, rgb(255 140 200 / .35), transparent 60%), radial-gradient(50rem 40rem at -10% 20%, rgb(110 140 255 / .35), transparent 60%), #eef0ff fixed; }
:root[data-shell="aurora"]:not(.dark) .ff-rail, :root[data-shell="aurora"]:not(.dark) .ck-card { backdrop-filter: blur(18px) saturate(1.4); -webkit-backdrop-filter: blur(18px) saturate(1.4); box-shadow: 0 1px 0 rgb(255 255 255 / .8) inset, 0 12px 30px -18px rgb(40 20 120 / .35); }
:root[data-shell="tactile"]:not(.dark) .ff-rail { background: var(--muted); border-right: 0; }
:root[data-shell="tactile"]:not(.dark) .ck-card { border-color: transparent; box-shadow: 0 1px 0 #fff inset, 0 2px 4px rgb(60 50 40 / .06), 0 10px 24px -12px rgb(60 50 40 / .22); }
:root[data-shell="tactile"]:not(.dark) .ff-rail > .ff-marker, :root[data-shell="tactile"]:not(.dark) .ff-rail:not(.ff-marked) .ff-nav[aria-current="true"] { background: var(--card); color: var(--foreground); box-shadow: 0 1px 0 #fff inset, 0 4px 12px -6px rgb(60 50 40 / .3); }
:root[data-shell="bloom"]:not(.dark) .ff-rail { background: var(--muted); border-right: 0; }
:root[data-shell="bloom"]:not(.dark) .ck-card { border-color: transparent; box-shadow: 0 8px 28px -18px rgb(120 40 70 / .35); }
:root[data-shell="bloom"]:not(.dark) .ff-rail .ff-nav, :root[data-shell="bloom"]:not(.dark) .ff-rail .studio-app-create, :root[data-shell="bloom"]:not(.dark) .ff-rail > .ff-marker { border-radius: 999px; }
:root[data-shell="dusk"]:not(.ff-light) .ff-rail { background: #0a101c; }
:root[data-shell="daylight"]:not(.dark) .ck-card { box-shadow: 0 1px 2px rgb(15 27 45 / .05); }
/* Phone: the rail becomes a row above the page (PORTAL_CSS), without the side rail's lines and caption. */
@media (max-width: 720px) {
  .ff-rail { border-right: 0; border-bottom: 1px solid var(--border); align-items: center; }
  .ff-rail .ff-brand { width: 100%; padding-bottom: 8px; }
  .ff-rail .ff-cap { display: none; }
  .ff-rail .ff-me { margin: 0 0 0 auto; border-top: 0; padding: 0; }
}
/* Lists and the case page grow with a big screen; a task's form keeps a readable width (Classic apps keep 1100 px). */
.studio-app[class*="shell-"] .studio-app-main.studio-app-page-work, .studio-app[class*="shell-"] .studio-app-main.studio-app-page-cases, .studio-app[class*="shell-"] .studio-app-main.studio-app-page-queues, .studio-app[class*="shell-"] .studio-app-main.studio-app-page-case { max-width: 1600px; }
@media (prefers-reduced-motion: no-preference) {
  .ff-rail .ff-nav { transition: background-color .18s ease, color .18s ease; }
}
`;
