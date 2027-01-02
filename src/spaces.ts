// Choosing the space the studio works in, and leaving it on sign-out. Switching reloads the page so every panel
// reads the new space's local copy (src/scope.ts); the sync engine (src/sync.ts) first saves pending edits.
import { forgetAiKeys } from './ai-key-browser.ts';
import { listSpaces, signOut } from './cloud.ts';
import type { Space } from './cloud.ts';
import { activeSpace, cachedSpaces, dropSpaceCache, setActiveSpace } from './scope.ts';
import { stopSync, syncNow, unsyncedCount } from './sync.ts';

const DEVICE_MODE_KEY = 'constellation-studio.device-mode';
/** The signed-in person chose "This device only" (work outside any space). */
const deviceMode = (user: string) => localStorage.getItem(DEVICE_MODE_KEY) === user;

/** The space this page was loaded with: panels and the sync engine started in it. */
const loadedWith = activeSpace()?.space ?? null;
const toActive = (user: string, space: Space) => ({ user, space: space.id, name: space.name, role: space.role, personal: space.personal, publisher: space.publisher === true });

/** After sign-in (or on start): opens the person's space. Returns true when the page must reload to show it. */
export async function settleSpace(user: string): Promise<{ reload: boolean; spaces: Space[] }> {
  const spaces = await listSpaces(user);
  const current = activeSpace();
  if (current && current.user === user) {
    const still = spaces.find(space => space.id === current.space);
    // Role or name may have changed. When an earlier call chose the space and its reload was dropped (the Account window
    // opened in that moment, or React's double start in development), nothing syncs yet: this call reloads instead.
    if (still) { setActiveSpace(toActive(user, still)); return { reload: still.id !== loadedWith, spaces }; }
  } else if (!current && deviceMode(user)) return { reload: false, spaces };
  const personal = spaces.find(space => space.personal) ?? spaces[0];
  if (!personal) return { reload: false, spaces };
  setActiveSpace(toActive(user, personal));
  return { reload: true, spaces };
}

/** Opens another space (or this device only, `space` null): saves pending edits first, then reloads. */
export async function switchSpace(user: string, space: Space | null) {
  await syncNow();
  stopSync();
  if (space) { localStorage.removeItem(DEVICE_MODE_KEY); setActiveSpace(toActive(user, space)); }
  else { localStorage.setItem(DEVICE_MODE_KEY, user); setActiveSpace(null); }
  window.location.reload();
}

/** Signed out (here or in another tab): this browser no longer shows any space's work. */
export function leaveSpaces() {
  forgetAiKeys();
  stopSync();
  cachedSpaces().forEach(dropSpaceCache);
  setActiveSpace(null);
  localStorage.removeItem(DEVICE_MODE_KEY);
}

/** Sign out: saves pending edits, refuses (unless forced) when some could not be saved, then forgets the local copies. */
export async function signOutAndLeave(force = false): Promise<{ unsaved: number }> {
  if (activeSpace()) {
    await syncNow();
    const unsaved = unsyncedCount();
    if (unsaved && !force) return { unsaved };
  }
  // Forget the copies first, so the signed-out state (seen by every listener) never shows a space.
  leaveSpaces();
  await signOut();
  window.location.reload();
  return { unsaved: 0 };
}
