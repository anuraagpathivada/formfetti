// How much one person can keep in the online studio (public.studio_limits; no numbers = no limit). The database decides; this
// says it before the work is made, so nobody records eight screens that then cannot be saved.
import { cloud } from './cloud.ts';
import { activeSpace } from './scope.ts';
import { localItems, readState } from './sync.ts';

export interface Limits { designs: number; flows: number; maxDesigns: number | null; maxFlows: number | null }
let limits: Limits | null = null;
const listeners = new Set<() => void>();
export const currentLimits = () => limits;
export function subscribeLimits(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }

export async function refreshLimits() {
  const supabase = cloud();
  if (!supabase || !activeSpace()) return;
  const { data, error } = await supabase.rpc('my_limits');
  if (error || !data) return; // an older database has no limits
  if (JSON.stringify(data) === JSON.stringify(limits)) return;
  limits = data as Limits;
  listeners.forEach(listener => listener());
}

/** Why `count` more do not fit, or null. `waiting` = made here and not in the space yet. */
export function roomProblem(kind: 'design' | 'flow', count: number, now: Limits | null, waiting: number): string | null {
  const most = kind === 'design' ? now?.maxDesigns : now?.maxFlows;
  if (!now || most == null) return null;
  const left = Math.max(0, most - (kind === 'design' ? now.designs : now.flows) - waiting);
  if (count <= left) return null;
  const what = kind === 'design' ? 'designs' : most === 1 ? 'case type' : 'case types';
  return `The online studio keeps ${most} ${what} per person${count > 1 ? `; this needs ${count} and you have room for ${left}` : ''}. ${kind === 'design' ? 'Delete some first' : 'Delete it or start it over first (Manage case types)'}, or run Formfetti yourself: there is no limit there.`;
}
const waiting = (kind: 'design' | 'flow') => { const known = readState(); return localItems().filter(item => item.kind === kind && !known[item.id]).length; };
/** How many more fit; null = no limit. */
export function roomLeft(kind: 'design' | 'flow'): number | null {
  const most = kind === 'design' ? limits?.maxDesigns : limits?.maxFlows;
  if (!activeSpace() || !limits || most == null) return null;
  return Math.max(0, most - (kind === 'design' ? limits.designs : limits.flows) - waiting(kind));
}
export function noRoomFor(kind: 'design' | 'flow', count = 1): string | null {
  if (!activeSpace() || !limits) return null;
  return roomProblem(kind, count, limits, waiting(kind));
}
