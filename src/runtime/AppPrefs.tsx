// Formfetti exported app: each person's own settings. Light or dark, an accent colour, text size and a collapsed menu, kept on this device for
// the signed-in Pega operator (D_OperatorID). The app's designed look stays the default ("As designed").
// Source of truth: src/runtime/AppPrefs.tsx. `npm run sync:runtime` embeds it in the exporter. React only.
import { useEffect, useId, useRef, useState } from 'react';

export type Mode = 'designed' | 'light' | 'dark' | 'device';
export type Size = 'default' | 'large' | 'larger';
export interface Prefs { mode: Mode; accent: string; size: Size; collapsed: boolean }
export const DEFAULT_PREFS: Prefs = { mode: 'designed', accent: '', size: 'default', collapsed: false };

/** Accents: [light mode colour, its text colour, dark mode colour, its text colour]; every pair reads at 4.5:1 or more
 *  (WCAG 1.4.3), also as link text on every look's page, card and muted colours (app-prefs.test.ts). */
export const ACCENTS: Record<string, { label: string; light: [string, string]; dark: [string, string] }> = {
  blue: { label: 'Blue', light: ['#1d4ed8', '#ffffff'], dark: ['#93c5fd', '#0b1530'] },
  teal: { label: 'Teal', light: ['#0f6b64', '#ffffff'], dark: ['#5eead4', '#042f2c'] },
  green: { label: 'Green', light: ['#166534', '#ffffff'], dark: ['#86efac', '#052e16'] },
  violet: { label: 'Violet', light: ['#6d28d9', '#ffffff'], dark: ['#c4b5fd', '#1e1240'] },
  rose: { label: 'Rose', light: ['#be123c', '#ffffff'], dark: ['#fda4af', '#3f0a17'] },
  amber: { label: 'Amber', light: ['#92400e', '#ffffff'], dark: ['#fcd34d', '#2a1a03'] },
};
const MODES: [Mode, string][] = [['designed', 'As designed'], ['light', 'Light'], ['dark', 'Dark'], ['device', 'Match my device']];
const SIZES: [Size, string][] = [['default', 'Default'], ['large', 'Large'], ['larger', 'Larger']];

/** A stored value read back safely: anything unknown falls back to the default, never breaks the page. */
export function readPrefs(text: string | null): Prefs {
  try {
    const value = JSON.parse(text ?? '') as Partial<Prefs>;
    return {
      mode: MODES.some(([mode]) => mode === value.mode) ? value.mode as Mode : 'designed',
      accent: typeof value.accent === 'string' && Object.hasOwn(ACCENTS, value.accent) ? value.accent : '',
      size: SIZES.some(([size]) => size === value.size) ? value.size as Size : 'default',
      collapsed: value.collapsed === true,
    };
  } catch { return { ...DEFAULT_PREFS }; }
}
const storeKey = (app: string, who: string) => `formfetti.prefs.v1:${app}:${who}`;
const store = () => { try { return window.localStorage; } catch { return null; } };

/** Dark or not: the person's choice, else the app's designed look (designedDark). */
export function isDark(prefs: Prefs, designedDark: boolean, deviceDark: boolean): boolean {
  if (prefs.mode === 'light') return false;
  if (prefs.mode === 'dark') return true;
  if (prefs.mode === 'device') return deviceDark;
  return designedDark;
}
const deviceDark = () => { try { return window.matchMedia('(prefers-color-scheme: dark)').matches; } catch { return false; } };

/** Puts the settings on the page: classes on <html> (the CSS reads them) and the accent's colours. */
export function applyPrefs(prefs: Prefs, designedDark: boolean, root: HTMLElement = document.documentElement) {
  const dark = isDark(prefs, designedDark, deviceDark());
  root.classList.toggle('dark', dark);
  // The person's own palette only when it differs from the design: a light page on a dark look, a dark one on a light look.
  root.classList.toggle('ff-dark', dark && !designedDark);
  root.classList.toggle('ff-light', !dark && designedDark);
  root.classList.toggle('ff-size-large', prefs.size === 'large');
  root.classList.toggle('ff-size-larger', prefs.size === 'larger');
  root.classList.toggle('ff-collapsed', prefs.collapsed);
  const accent = prefs.accent ? ACCENTS[prefs.accent] : undefined;
  const [primary, text] = accent ? (dark ? accent.dark : accent.light) : ['', ''];
  for (const [name, value] of [['--primary', primary], ['--primary-foreground', text], ['--ring', primary]] as const) {
    if (value) root.style.setProperty(name, value); else root.style.removeProperty(name);
  }
}

/** The settings of whoever used this app last on this device, before Pega says who is signed in (no flash). */
export function applyStoredPrefs(app: string, designedDark: boolean) {
  applyPrefs(readPrefs(store()?.getItem(storeKey(app, 'last')) ?? null), designedDark);
}

/** When Pega names a different operator: that person's own settings (the app's look for someone new); else unchanged. */
export function ownerChange(state: { owner: string; prefs: Prefs }, who: string, read: (who: string) => string | null) {
  return who && state.owner !== who ? { owner: who, prefs: readPrefs(read(who)) } : state;
}
/** Settings are saved only under the person they belong to, and only once Pega has named them. */
export const savesFor = (owner: string, who: string) => !!owner && owner === who;

/** Each person's settings: read once Pega names the operator, saved on every change. The settings carry whose they
 *  are, so one person's are never saved under another's name (a shared device: the last person's settings show until
 *  Pega names who signed in, then that person's own, or the app's look for someone new). */
export function usePrefs(app: string, who: string, designedDark: boolean) {
  const [state, setState] = useState<{ owner: string; prefs: Prefs }>(() => ({ owner: '', prefs: readPrefs(store()?.getItem(storeKey(app, 'last')) ?? null) }));
  const next = ownerChange(state, who, name => store()?.getItem(storeKey(app, name)) ?? null);
  if (next !== state) setState(next);
  const { owner, prefs } = state;
  useEffect(() => {
    applyPrefs(prefs, designedDark);
    if (savesFor(owner, who)) {
      const text = JSON.stringify(prefs);
      try { store()?.setItem(storeKey(app, who), text); store()?.setItem(storeKey(app, 'last'), text); } catch { /* not kept: the page still shows them */ }
    }
    if (prefs.mode !== 'device') return undefined;
    let query: MediaQueryList | undefined;
    try { query = window.matchMedia('(prefers-color-scheme: dark)'); } catch { return undefined; }
    const follow = () => applyPrefs(prefs, designedDark);
    query.addEventListener('change', follow);
    return () => query?.removeEventListener('change', follow);
  }, [prefs, owner, app, who, designedDark]);
  return [prefs, (change: Partial<Prefs>) => setState(current => ({ ...current, prefs: { ...current.prefs, ...change } }))] as const;
}

/** The header button that folds the left menu to its icons (or away, when it has none) and back. */
export function MenuToggle({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  // One state only: a toggle named "Fold the menu", pressed while folded (not a label that flips as well).
  return <button type="button" className="ff-iconbtn ff-fold" aria-pressed={collapsed} aria-label="Fold the menu" title={collapsed ? 'Show the menu' : 'Fold the menu'} onClick={onToggle}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" />{collapsed ? <path d="m13 10 2 2-2 2" /> : <path d="m15 10-2 2 2 2" />}</svg>
  </button>;
}

const initials = (name: string) => name.split(/\s+/).map(word => word.charAt(0)).join('').slice(0, 2).toUpperCase();

/** The person's own menu at the top right: who is signed in, and their settings. */
export function YouMenu({ name, prefs, change, onSignOut, designedDark = false }: { name: string; prefs: Prefs; change: (next: Partial<Prefs>) => void; onSignOut?: () => void; designedDark?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  // The swatches show the colour the person will see: the dark-mode tone on a dark page.
  // From the choice itself, not the page's classes (those change one render later, after the effect).
  const dark = isDark(prefs, designedDark, deviceDark());
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  const group = (legend: string, options: [string, string][], value: string, pick: (value: string) => void) => <fieldset className="ff-prefs-group">
    <legend>{legend}</legend>
    <div className="ff-seg">{options.map(([key, label]) => <label key={key} className={value === key ? 'on' : undefined}><input type="radio" name={id + legend} value={key} checked={value === key} onChange={() => pick(key)} />{label}</label>)}</div>
  </fieldset>;
  // Tabbing out of the menu closes it, like a click outside. Only when focus moves to something else: a press on a choice's
  // label blurs with no new focus (relatedTarget null) and must keep the menu open.
  return <div className="ff-you" ref={box} onBlur={event => { const next = event.relatedTarget as Node | null; if (open && next && !box.current?.contains(next)) setOpen(false); }}>
    <button ref={button} type="button" className="ff-you-btn" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(value => !value)}>
      <span className="ff-you-av" aria-hidden="true">{initials(name) || '•'}</span><span className="ff-you-name">{name || 'You'}</span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </button>
    {open && <div id={id} className="ff-prefs" role="group" aria-label="Your settings">
      {name && <p className="ff-prefs-who"><b>{name}</b><span>Your settings stay on this device.</span></p>}
      {group('Appearance', MODES, prefs.mode, mode => change({ mode: mode as Mode }))}
      <fieldset className="ff-prefs-group">
        <legend>Accent colour</legend>
        <div className="ff-swatches">
          <label className={!prefs.accent ? 'on' : undefined} title="The app's own colour"><input type="radio" name={id + 'accent'} checked={!prefs.accent} onChange={() => change({ accent: '' })} /><span className="ff-swatch ff-swatch-own" aria-hidden="true" /><span className="ff-sr">The app's own colour</span></label>
          {Object.entries(ACCENTS).map(([key, accent]) => <label key={key} className={prefs.accent === key ? 'on' : undefined} title={accent.label}><input type="radio" name={id + 'accent'} checked={prefs.accent === key} onChange={() => change({ accent: key })} /><span className="ff-swatch" style={{ background: (dark ? accent.dark : accent.light)[0] }} aria-hidden="true" /><span className="ff-sr">{accent.label}</span></label>)}
        </div>
      </fieldset>
      {group('Text size', SIZES, prefs.size, size => change({ size: size as Size }))}
      <div className="ff-prefs-foot">
        <button type="button" className="ff-link" onClick={() => change({ ...DEFAULT_PREFS, collapsed: prefs.collapsed })}>Reset to the app's look</button>
        {onSignOut && <button type="button" className="ff-link" onClick={onSignOut}>Sign out</button>}
      </div>
    </div>}
  </div>;
}

/** A one-way name for the operator's settings (first 16 bytes of SHA-256, hex). Without Web Crypto (an insecure page)
 *  nothing is kept per person ('' = settings for this visit only). */
export async function hashed(text: string, salt = ''): Promise<string> {
  if (!text) return '';
  try {
    // Salted with the app and its address, so one person's key differs from app to app (review 2026-12-23).
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('formfetti.prefs:' + salt + ':' + text));
    return [...new Uint8Array(digest)].slice(0, 16).map(byte => byte.toString(16).padStart(2, '0')).join('');
  } catch { return ''; }
}
/** Who is signed in: D_OperatorID's pyUserName and pyUserIdentifier (read live on 26.1.1 2026-12-22). */
/** `again` changes when the person was read once more (the app's "Try again"): the name is read again too. */
export function useOperator(read: () => Promise<any>, ready: boolean, salt = '', again: unknown = 0) {
  const [who, setWho] = useState({ name: '', id: '' });
  useEffect(() => {
    if (!ready) return;
    let live = true;
    read().then(result => {
      const data = result?.data?.data ?? result?.data ?? {};
      const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
      // The operator ID (often an email address) is never stored: its SHA-256 names the person's settings.
      void hashed(text(data.pyUserIdentifier), salt).then(id => { if (live) setWho({ name: text(data.pyUserName), id }); });
    }).catch(() => { if (live) setWho({ name: '', id: '' }); });
    return () => { live = false; };
  }, [ready, again]);
  return who;
}
