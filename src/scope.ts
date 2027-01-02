// Which space the studio's local storage belongs to. Designs, flows and saved components are kept per space in
// this browser: "this device only" (null, the original keys, never synced) or a Supabase space (personal space or
// team) whose local copy is synced in the background (src/sync.ts). Everything that stores studio work builds its
// keys with scopedKey, so the editor works the same in every space, offline included.

const ACTIVE_KEY = 'constellation-studio.active-space';
const SPACE_PREFIX = 'constellation-studio.space.';
export type ActiveSpace = { user: string; space: string; name: string; role: 'owner' | 'developer' | 'viewer'; personal: boolean; /** The owner made this member a Publisher (may publish designs with your own components). */ publisher?: boolean };

const valid = (value: unknown): value is ActiveSpace => {
  const item = value as ActiveSpace | null;
  return !!item && typeof item.user === 'string' && typeof item.space === 'string' && /^[0-9a-f-]{36}$/i.test(item.space)
    && typeof item.name === 'string' && ['owner', 'developer', 'viewer'].includes(item.role) && typeof item.personal === 'boolean';
};
function readActive(): ActiveSpace | null {
  try { const value: unknown = JSON.parse(localStorage.getItem(ACTIVE_KEY) ?? 'null'); return valid(value) ? value : null; }
  catch { return null; }
}

/** The signed-in user id from Supabase's stored session (read synchronously so the right space opens on start). */
export function storedUserId(): string | null {
  try {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index) ?? '';
      if (!/^sb-[a-z0-9]+-auth-token$/.test(key)) continue;
      const value = JSON.parse(localStorage.getItem(key) ?? 'null') as { user?: { id?: unknown } } | null;
      if (typeof value?.user?.id === 'string') return value.user.id;
    }
  } catch { /* no session */ }
  return null;
}

let active: ActiveSpace | null = (() => { const stored = typeof localStorage === 'undefined' ? null : readActive(); return stored && stored.user === storedUserId() ? stored : null; })();

export const activeSpace = () => active;
export const storageScope = () => active?.space ?? null;
/** Can the current person change work in the open space (viewers cannot; this device only always can). */
export const canEditSpace = () => !active || active.role !== 'viewer';

export function setActiveSpace(next: ActiveSpace | null) {
  active = next;
  if (next) localStorage.setItem(ACTIVE_KEY, JSON.stringify(next)); else localStorage.removeItem(ACTIVE_KEY);
}

/** A storage key in the open space: `constellation-studio.<name>` on this device, `constellation-studio.space.<id>.<name>` in a space. */
export const scopedKey = (name: string, space: string | null = storageScope()) => space ? `${SPACE_PREFIX}${space}.${name}` : `constellation-studio.${name}`;

/** Removes the local copy of a space (after sign-out). */
export function dropSpaceCache(space: string) {
  const prefix = `${SPACE_PREFIX}${space}.`;
  const keys: string[] = [];
  for (let index = 0; index < localStorage.length; index++) { const key = localStorage.key(index); if (key?.startsWith(prefix)) keys.push(key); }
  keys.forEach(key => localStorage.removeItem(key));
}
/** Space ids that have a local copy in this browser. */
export function cachedSpaces(): string[] {
  const spaces = new Set<string>();
  for (let index = 0; index < localStorage.length; index++) {
    const match = /^constellation-studio\.space\.([0-9a-f-]{36})\./i.exec(localStorage.key(index) ?? '');
    if (match) spaces.add(match[1]);
  }
  return [...spaces];
}

// Local change notifications: stores call localChanged() after writing; the sync engine listens.
const listeners = new Set<() => void>();
export function onLocalChange(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
let muted = 0;
/** Writes done by the sync engine itself (pulling remote changes) must not look like local edits. */
export function quietly<T>(work: () => T): T { muted++; try { return work(); } finally { muted--; } }
export function localChanged() { if (!muted) listeners.forEach(listener => listener()); }

/** A name not used by any of `taken` (case-insensitive): "Claims", "Claims 2", "Claims 3"… */
export function uniqueName(name: string, taken: Iterable<string>, max = 120): string {
  const base = name.trim().slice(0, max) || 'Untitled';
  const used = new Set([...taken].map(item => item.trim().toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  const stem = base.replace(/ \d+$/, '');
  for (let n = 2; ; n++) {
    const candidate = `${stem.slice(0, max - String(n).length - 1)} ${n}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}
