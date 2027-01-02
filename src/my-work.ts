// My work: the full page for everything that grows (designs, case types, app shells, own components,
// published components). The side panel shows only the few latest of each. Pure helpers, tested in my-work.test.ts.
import type { DesignMeta } from './store.ts';
import type { PublishRecord } from './publish-kinds.ts';

export const WORK_TABS = [['designs', 'Designs'], ['cases', 'Case types'], ['shells', 'App shells'], ['components', 'Components'], ['published', 'Published']] as const;
export type WorkTab = typeof WORK_TABS[number][0];
/** How many of each list the side panel shows, and how many rows a page of My work has. */
export const RECENT = 5;
export const PAGE = 25;

export const PINS_KEY = 'constellation-studio.pinned-designs';
export function parsePins(stored: string | null): string[] {
  try { const value: unknown = JSON.parse(stored ?? '[]'); return Array.isArray(value) ? [...new Set(value.filter((item): item is string => typeof item === 'string'))] : []; } catch { return []; }
}
export const togglePin = (pins: readonly string[], id: string) => pins.includes(id) ? pins.filter(item => item !== id) : [id, ...pins];

/** The side panel's designs: the pinned ones, then the latest changed others. */
export function recentDesigns(designs: readonly DesignMeta[], pins: readonly string[], limit = RECENT): { pinned: DesignMeta[]; recent: DesignMeta[] } {
  const latest = [...designs].sort((a, b) => b.updatedAt - a.updatedAt);
  return { pinned: latest.filter(item => pins.includes(item.id)).slice(0, limit), recent: latest.filter(item => !pins.includes(item.id)).slice(0, limit) };
}

export interface DesignQuery { text: string; project: string; show: 'all' | 'case' | 'free' | 'pinned'; sort: 'changed' | 'name' }
/** Designs on the page. `place` is where a design is used ("" = nowhere), `project` the key it is kept under. */
export function findDesigns(designs: readonly DesignMeta[], query: DesignQuery, about: { place: (id: string) => string; project: (id: string) => string; pins: readonly string[] }): DesignMeta[] {
  const words = query.text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return designs.filter(item => {
    const place = about.place(item.id);
    if (query.project !== 'all' && about.project(item.id) !== query.project) return false;
    if (query.show === 'case' && !place || query.show === 'free' && place || query.show === 'pinned' && !about.pins.includes(item.id)) return false;
    const text = `${item.name} ${place}`.toLowerCase();
    return words.every(word => text.includes(word));
  }).sort((a, b) => query.sort === 'name' ? a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) : b.updatedAt - a.updatedAt);
}

/** One page of a list; a page past the end (after a delete or a new search) becomes the last one. */
export function pageOf<T>(items: readonly T[], page: number, size = PAGE): { items: T[]; page: number; pages: number; from: number; to: number; total: number } {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const at = Math.min(Math.max(0, page), pages - 1);
  const slice = items.slice(at * size, (at + 1) * size);
  return { items: slice, page: at, pages, from: slice.length ? at * size + 1 : 0, to: at * size + slice.length, total: items.length };
}

/** Published names of one component: "…GetApproval", "…GetApprovalV2", "…GetApprovalV6" are releases when they came from
 *  the same design and went to the same ruleset. Highest release first inside a group; latest published group first. */
export function groupReleases(keys: readonly string[], records: Record<string, PublishRecord>): { name: string; keys: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const key of [...keys].sort((a, b) => records[b].at - records[a].at || a.localeCompare(b))) {
    const group = `${records[key].ruleset ?? ''}|${records[key].kind}|${records[key].designId}|${key.replace(/V\d+$/, '')}`;
    groups.set(group, [...(groups.get(group) ?? []), key]);
  }
  const release = (key: string) => Number(/V(\d+)$/.exec(key)?.[1] ?? 1);
  return [...groups.values()].map(list => { const keys = [...list].sort((a, b) => release(b) - release(a)); return { name: keys[0], keys }; });
}
