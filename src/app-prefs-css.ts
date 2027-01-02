// The exported app's personal settings (src/runtime/AppPrefs.tsx): the menu at the top right, the person's own
// palettes, text size and the folded menu. Appended last to the app's index.css, so it wins over the look's colours.
export const APP_PREFS_CSS = `
.ff-bar { display: flex; align-items: center; gap: 12px; }
.ff-bar > .ff-bar-main { flex: 1; min-width: 0; }
.ff-bar-slim { padding-top: 10px; padding-bottom: 10px; }
.ff-iconbtn { display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; flex-shrink: 0; border: 1px solid var(--border); border-radius: var(--radius); background: var(--card, var(--background)); color: var(--foreground); cursor: pointer; }
.ff-iconbtn svg, .ff-you-btn svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.ff-iconbtn:hover, .ff-you-btn:hover { background: var(--muted); }
.ff-iconbtn:focus-visible, .ff-you-btn:focus-visible, .ff-link:focus-visible, .ff-seg label:has(input:focus-visible), .ff-swatches label:has(input:focus-visible) { outline: 2px solid var(--ring); outline-offset: 2px; }
.ff-you { position: relative; flex-shrink: 0; margin-left: auto; }
.ff-you-btn { display: inline-flex; align-items: center; gap: 8px; height: 36px; padding: 0 8px 0 4px; border: 1px solid var(--border); border-radius: 999px; background: var(--card, var(--background)); color: var(--foreground); font: inherit; font-size: 14px; cursor: pointer; }
.ff-you-av { width: 28px; height: 28px; font-size: 12px; display: inline-flex; align-items: center; justify-content: center; border-radius: 999px; background: var(--primary); color: var(--primary-foreground); font-weight: 600; }
.ff-you-name { max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ff-prefs { position: absolute; right: 0; top: calc(100% + 8px); z-index: 30; width: 320px; display: grid; gap: 16px; padding: 16px; border: 1px solid var(--border); border-radius: calc(var(--radius) + 4px); background: var(--popover, var(--background)); color: var(--popover-foreground, var(--foreground)); box-shadow: 0 12px 32px rgb(0 0 0 / .16); }
.ff-prefs-who { display: grid; gap: 2px; margin: 0; padding-bottom: 12px; border-bottom: 1px solid var(--border); font-size: 14px; }
.ff-prefs-who span { color: var(--muted-foreground); font-size: 12px; }
.ff-prefs-group { margin: 0; padding: 0; border: 0; display: grid; gap: 8px; min-width: 0; }
.ff-prefs-group legend { padding: 0; margin-bottom: 8px; font-size: 12px; font-weight: 600; color: var(--muted-foreground); }
.ff-seg { display: flex; flex-wrap: wrap; gap: 6px; }
.ff-seg label { position: relative; display: inline-flex; align-items: center; min-height: 32px; padding: 0 12px; border: 1px solid var(--border); border-radius: var(--radius); font-size: 13px; cursor: pointer; }
.ff-seg label.on { border-color: var(--primary); background: color-mix(in srgb, var(--primary) 12%, transparent); font-weight: 600; }
.ff-seg input, .ff-swatches input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.ff-swatches { display: flex; flex-wrap: wrap; gap: 8px; }
.ff-swatches label { position: relative; display: inline-flex; padding: 3px; border: 2px solid transparent; border-radius: 999px; cursor: pointer; }
.ff-swatches label.on { border-color: var(--foreground); }
.ff-swatch { display: block; width: 24px; height: 24px; border-radius: 999px; }
.ff-swatch-own { background: conic-gradient(from 90deg, var(--primary) 0 50%, var(--muted) 50% 100%); box-shadow: inset 0 0 0 1px var(--border); }
.ff-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.ff-prefs-foot { display: flex; justify-content: space-between; gap: 12px; padding-top: 12px; border-top: 1px solid var(--border); }
.ff-link { border: 0; background: none; padding: 0; color: var(--primary); font: inherit; font-size: 13px; cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
/* The person's own palettes: a dark page on a light look, a light one on a dark look. One colour
   has its own measured light and dark palettes, so these stay off it. */
:root.ff-dark.dark:not([data-shell="hue"]) { color-scheme: dark; --background: #0f141c; --foreground: #e6eaf0; --card: #161c26; --card-foreground: #e6eaf0; --popover: #161c26; --popover-foreground: #e6eaf0; --primary: #8ab4f8; --primary-foreground: #0b1530; --secondary: #1d2532; --secondary-foreground: #e6eaf0; --muted: #1d2532; --muted-foreground: #9aa6b8; --accent: #1d2532; --accent-foreground: #e6eaf0; --border: #2a3444; --input: #2a3444; --ring: #8ab4f8; --destructive: #f87171; --success: #4ade80; --warning: #fbbf24; }
:root.ff-light.ff-light:not([data-shell="hue"]) { color-scheme: light; --background: #f7f9fc; --foreground: #0f1b2d; --card: #ffffff; --card-foreground: #0f1b2d; --popover: #ffffff; --popover-foreground: #0f1b2d; --primary: #1d4ed8; --primary-foreground: #ffffff; --secondary: #eef2f7; --secondary-foreground: #0f1b2d; --muted: #eef2f7; --muted-foreground: #475569; --accent: #eef2f7; --accent-foreground: #0f1b2d; --border: #dbe2ea; --input: #dbe2ea; --ring: #1d4ed8; --destructive: #b91c1c; --success: #15803d; --warning: #b45309; }
:root.ff-dark body, :root.ff-light body { background: var(--background); color: var(--foreground); }
/* Text size: the work area and the case utilities grow, the menu keeps its place. */
:root.ff-size-large .studio-app-main, :root.ff-size-large .studio-app-rail { zoom: 1.125; }
:root.ff-size-larger .studio-app-main, :root.ff-size-larger .studio-app-rail { zoom: 1.25; }
/* Zoom also scales the rail's place and 100vh: divide them back, so it starts below the bar and its end stays on screen and it scrolls (live 2026-12-23). */
@media (min-width: 1101px) {
:root.ff-size-large .studio-app-rail { top: calc(var(--ff-bar, 0px) / 1.125); max-height: calc((100vh - var(--ff-bar, 0px)) / 1.125); }
:root.ff-size-larger .studio-app-rail { top: calc(var(--ff-bar, 0px) / 1.25); max-height: calc((100vh - var(--ff-bar, 0px)) / 1.25); }
}
/* Folded menu: its icons only (names stay for screen readers and as tooltips); a menu without icons folds away.
   Wide screens only: on a phone the menu is already a bar across the top, and the fold button is hidden. */
@media (min-width: 761px) {
:root.ff-collapsed .studio-app-side { grid-template-columns: 72px 1fr; }
:root.ff-collapsed .studio-app-side > .studio-app-menu nav > p { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
:root.ff-collapsed .studio-app-side > .studio-app-menu [data-studio-nav] { justify-content: center; gap: 0; padding-left: 0; padding-right: 0; font-size: 0; }
:root.ff-collapsed .studio-app-side > .studio-app-menu [data-studio-nav] svg { width: 18px; height: 18px; }
:root.ff-collapsed .studio-app-side:has(> .studio-app-menu:not(:has(svg))) { grid-template-columns: minmax(0, 1fr); }
:root.ff-collapsed .studio-app-side > .studio-app-menu:not(:has(svg)) { display: none; }
:root.ff-collapsed .studio-app:not(.studio-app-side):not(.studio-app-top) { grid-template-columns: minmax(0, 1fr); }
:root.ff-collapsed .studio-app:not(.studio-app-side):not(.studio-app-top) > .studio-app-nav { display: none; }
}
@media (max-width: 760px) { .ff-fold { display: none; } }
@media (max-width: 760px) { .ff-you-name { display: none; } .ff-prefs { width: min(320px, calc(100vw - 24px)); } }
`;
