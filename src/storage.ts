// Safe browser storage for the studio's own settings (panels, tabs, remembered choices). Storage can be blocked
// (private windows, site settings) or full; these helpers never throw: a read gives the fallback, a write reports
// false, and the setting then lasts for this tab only. Designs and other data that must not be lost do not use these
// helpers (store.ts and sync.ts report a failed save to the user).

/** The stored text, or null when there is none or storage is blocked. */
export function readStored(key: string, storage: () => Storage = () => localStorage): string | null {
  try { return storage().getItem(key); } catch { return null; }
}

/** The stored JSON value, or the fallback when there is none, it is not JSON, or storage is blocked. */
export function readStoredJson<T>(key: string, fallback: T, storage: () => Storage = () => localStorage): T {
  try {
    const raw = storage().getItem(key);
    return raw ? JSON.parse(raw) as T : fallback;
  } catch { return fallback; }
}

/** Stores the text; false when storage is full or blocked (the value then lasts for this tab only). */
export function writeStored(key: string, value: string, storage: () => Storage = () => localStorage): boolean {
  try { storage().setItem(key, value); return true; } catch { return false; }
}

/** Stores the value as JSON; false when storage is full or blocked. */
export function writeStoredJson(key: string, value: unknown, storage: () => Storage = () => localStorage): boolean {
  try { storage().setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

/** Removes the key; false when storage is blocked. */
export function removeStored(key: string, storage: () => Storage = () => localStorage): boolean {
  try { storage().removeItem(key); return true; } catch { return false; }
}
