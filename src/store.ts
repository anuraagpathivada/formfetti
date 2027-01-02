// Local multi-design workspace: a design index, one entry per design, and committed versions per design.
import { flatten, parseDesign } from './studio.ts';
import { isShellDesign } from './shell-templates.ts';
import type { Design } from './studio.ts';
import { localChanged, scopedKey, storageScope } from './scope.ts';
import { MAX_ALSO_DESIGNS, parseAlsoPublish, parsePublishModes, parsePublishRecord, parsePublishRecords, templateIds } from './publish-kinds.ts';
import type { PublishMode, PublishRecord, PublishTargetId } from './publish-kinds.ts';
import { currentBuild } from './component-health.ts';
import { currentServer, serverNotes, serverOrigin } from './publish-servers.ts';

/** origin: set when the design is a redesign (held from Pega outside the guarded run); older index entries lack it. */
export interface DesignMeta { id: string; name: string; updatedAt: number; components: number; origin?: 'ai-layout' | 'redesign' }
export interface Version { id: string; message: string; at: number; design: Design }

// Keys belong to the open space (src/scope.ts): this device only keeps the original keys.
const indexKey = () => scopedKey('designs.v1');
const currentKey = () => scopedKey('current');
const LEGACY_KEY = 'constellation-studio.design.v1';
export const designKey = (id: string, space?: string | null) => scopedKey(`design.${id}`, space === undefined ? storageScope() : space);
const versionsKey = (id: string) => scopedKey(`versions.${id}`);
export const MAX_VERSIONS = 50;

const count = (design: Design) => { let total = 0; const walk = (node: Design['root']) => { total++; node.children.forEach(walk); }; walk(design.root); return total - 1; };
const read = <T,>(key: string, fallback: T): T => { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; } };

export function listDesigns(): DesignMeta[] {
  const index = read<DesignMeta[]>(indexKey(), []);
  return Array.isArray(index) ? [...index].sort((a, b) => b.updatedAt - a.updatedAt) : [];
}
function writeIndex(index: DesignMeta[]) { localStorage.setItem(indexKey(), JSON.stringify(index)); }

const PUBLISHED_KEY = 'constellation-studio.published';
/** Everything published from this browser, by component key (src/publish-kinds.ts). Old key → design id entries read as legacy form records. */
export function publishRecords(): Record<string, PublishRecord> {
  return parsePublishRecords(read<unknown>(PUBLISHED_KEY, {}));
}
/** Whole-design FORM templates published to Pega: component key → design id. Run in Pega sends these designs so the runner can draw them.
 *  DX exports of a selection never appear here (the runner must not draw a whole design for them). */
export function publishedTemplates(): Record<string, string> {
  return templateIds(publishRecords());
}
/** Records a publish under its component key, stamped now (time and build packages). savedVersionId defaults to the design's latest saved version
 *  at publish time (not necessarily what was published); it is left out when there is none (e.g. the hosted studio). */
/** `server`: the one the publish went to (the signed-in session's; the address saved under Connect may have changed since). */
export function recordPublish(key: string, record: Omit<PublishRecord, 'at'>, server?: string): PublishRecord | null {
  try {
    const savedVersionId = record.savedVersionId ?? listVersions(record.designId)[0]?.id;
    // The packages it was built with (the connection's patch, scripts/publish-packages.mjs): the upgrade check in
    // Insert → Yours compares them with today's (src/component-health.ts).
    const build = record.build ?? currentBuild();
    const clean = parsePublishRecord({ ...record, ...(savedVersionId ? { savedVersionId } : {}), ...(build ? { build } : {}), legacy: undefined, at: Date.now() });
    if (!clean) return null;
    // The servers it went to, this one added: a publish to a second server never hides the first (guardrail report).
    const known = publishRecords();
    delete clean.servers; delete clean.earlier;
    Object.assign(clean, serverNotes(known[key], server === undefined ? currentServer() : serverOrigin(server), clean));
    const records = parsePublishRecords({ ...known, [key]: clean });
    if (!records[key]) return null;
    localStorage.setItem(PUBLISHED_KEY, JSON.stringify(records));
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('formfetti-journey-changed'));
    return clean;
  } catch { return null; /* storage full: the runner falls back to the open design */ }
}
/** Older callers: a whole design published as a FORM template. */
export function recordPublished(key: string, designId: string) {
  recordPublish(key, { designId, kind: 'form', whole: true, selection: [], designName: '', bindings: [] });
}

const ALSO_PUBLISH_KEY = 'constellation-studio.also-publish';
/** The "Also publish as…" targets last ticked for a design (pre-ticked on the next publish). Never throws. */
export function alsoPublishChoices(designId: string): PublishTargetId[] {
  try { return parseAlsoPublish(read<unknown>(ALSO_PUBLISH_KEY, {}))[designId] ?? []; } catch { return []; }
}
/** Remembers the ticked targets for a design; the newest design is kept when the map is full. Never throws. */
export function rememberAlsoPublish(designId: string, targets: readonly PublishTargetId[]) {
  try {
    const { [designId]: _old, ...rest } = parseAlsoPublish(read<unknown>(ALSO_PUBLISH_KEY, {}));
    const entries = [[designId, [...targets]], ...Object.entries(rest)].slice(0, MAX_ALSO_DESIGNS);
    const clean = parseAlsoPublish(Object.fromEntries(entries));
    localStorage.setItem(ALSO_PUBLISH_KEY, JSON.stringify(clean));
  } catch { /* storage full or blocked: the choice stays for this dialog only */ }
}

const PUBLISH_MODE_KEY = 'constellation-studio.publish-mode';
/** The Publishing mode last picked for a design in Publish to Pega, or undefined. Never throws. */
export function publishModeChoice(designId: string): PublishMode | undefined {
  try { return parsePublishModes(read<unknown>(PUBLISH_MODE_KEY, {}))[designId]; } catch { return undefined; }
}
/** Remembers the picked Publishing mode for a design; the newest design is kept when the map is full. Never throws. */
export function rememberPublishMode(designId: string, mode: PublishMode) {
  try {
    const { [designId]: _old, ...rest } = parsePublishModes(read<unknown>(PUBLISH_MODE_KEY, {}));
    const clean = parsePublishModes(Object.fromEntries([[designId, mode], ...Object.entries(rest)].slice(0, MAX_ALSO_DESIGNS)));
    localStorage.setItem(PUBLISH_MODE_KEY, JSON.stringify(clean));
  } catch { /* storage full or blocked: the choice stays for this dialog only */ }
}

/** Saves a design, adding or updating its index entry. Throws if storage is full. */
/** The redesign mark of a stored design ('' when none). */
export function storedOrigin(id: string): '' | 'ai-layout' | 'redesign' {
  try { const origin = (JSON.parse(localStorage.getItem(designKey(id)) ?? '{}') as { origin?: unknown }).origin; return origin === 'ai-layout' || origin === 'redesign' ? origin : ''; } catch { return ''; }
}
/** Whether a stored design is a screen of the sample case type (never goes into Pega). */
export function storedSample(id: string): boolean {
  try { return (JSON.parse(localStorage.getItem(designKey(id)) ?? '{}') as { sample?: unknown }).sample === true; } catch { return false; }
}
/** Writes a design and its index entry. A redesign mark never comes off: a save without one keeps the stored one, so
 *  undo, an older version or a stale copy in memory cannot let a redesign out of the guard (review cb78c9d SAFETY 1). */
function writeDesign(id: string, design: Design, keepTime = false): boolean {
  const marked = design.origin ? design : (() => { const origin = storedOrigin(id); return origin ? { ...design, origin } : design; })();
  const kept: Design = !marked.sample && storedSample(id) ? { ...marked, sample: true } : marked;
  const raw = JSON.stringify(kept);
  const changed = localStorage.getItem(designKey(id)) !== raw;
  localStorage.setItem(designKey(id), raw);
  const index = listDesigns();
  const before = index.find(entry => entry.id === id);
  if (changed || !before || before.name !== kept.name || before.origin !== kept.origin) writeIndex([{ id, name: kept.name, updatedAt: (changed && !keepTime) || !before ? Date.now() : before.updatedAt, components: count(kept), ...(kept.origin ? { origin: kept.origin } : {}) }, ...index.filter(entry => entry.id !== id)]);
  return changed || !before;
}
export function saveDesign(id: string, design: Design) {
  const changed = writeDesign(id, design);
  localStorage.setItem(currentKey(), id);
  if (changed) localChanged();
}
/** Marks designs a flow step uses as its redesign with origin 'redesign' when an older studio saved them without it
 *  (review r3 7: the guard then holds them even after the step link is gone). Leaves the open design and the list as
 *  they are; returns how many were marked. Never throws. */
export function markRedesigns(ids: readonly string[]): number {
  let marked = 0;
  for (const id of ids) {
    try {
      const raw = localStorage.getItem(designKey(id));
      if (!raw) continue;
      const design = parseDesign(JSON.parse(raw));
      if (design.origin) continue;
      // The mark is not an edit: the design keeps its time (a publish of it still counts as current).
      writeDesign(id, { ...design, origin: 'redesign' }, true);
      marked++;
    } catch { /* unreadable or storage full: the step link still holds it */ }
  }
  if (marked) localChanged();
  return marked;
}
/** Fills the list's redesign mark from the stored designs (marked before the list kept it, or pulled). Returns how many. */
export function backfillOrigins(): number {
  const index = listDesigns();
  let filled = 0;
  const next = index.map(entry => { if (entry.origin) return entry; const origin = storedOrigin(entry.id); if (!origin) return entry; filled++; return { ...entry, origin }; });
  if (filled) writeIndex(next);
  return filled;
}
/** Number of components in a design (shown in lists and stored as the item's summary). */
export const componentCount = count;
/** The stored JSON of a design (as written), or null. Used by the sync engine without re-serialising. */
export const rawDesign = (id: string) => localStorage.getItem(designKey(id));
/** Writes a design that came from the space (sync), keeping its time and not marking it as a local edit. */
/** Returns true when the pulled copy lacked a redesign mark this device has, and the mark was kept: the item then
 *  differs from the space and is pushed with the mark (review db20419 S1a: a pull never lets a redesign out). */
export function writeSyncedDesign(id: string, raw: string, name: string, updatedAt: number, components: number): boolean {
  const kept = storedOrigin(id);
  const keptSample = storedSample(id);
  let origin: '' | 'ai-layout' | 'redesign' = '';
  let text = raw;
  try {
    const pulled = JSON.parse(raw) as { origin?: unknown; sample?: unknown };
    origin = pulled.origin === 'ai-layout' || pulled.origin === 'redesign' ? pulled.origin : '';
    const lost = { ...(!origin && kept ? { origin: kept } : {}), ...(keptSample && pulled.sample !== true ? { sample: true } : {}) };
    if (Object.keys(lost).length) text = JSON.stringify({ ...pulled, ...lost });
    if (!origin && kept) origin = kept;
  } catch { /* not JSON: written as pulled, as before */ }
  localStorage.setItem(designKey(id), text);
  writeIndex([{ id, name, updatedAt, components, ...(origin ? { origin } : {}) }, ...listDesigns().filter(entry => entry.id !== id)]);
  return text !== raw;
}
/** Removes a design deleted in the space from the local copy (no trash: the space keeps it). */
export function forgetDesign(id: string) {
  localStorage.removeItem(designKey(id));
  writeIndex(listDesigns().filter(entry => entry.id !== id));
  if (localStorage.getItem(currentKey()) === id) localStorage.removeItem(currentKey());
}
/** Whether a stored design's JSON names a part kind, without parsing it (Insert → App shells lists designs holding an
 *  App navigation part on every save). Tolerates spaces after the colon (text pulled from a team space). */
export function storedDesignMentions(id: string, kind: string): boolean {
  const raw = localStorage.getItem(designKey(id));
  return !!raw && new RegExp(`"kind"\\s*:\\s*"${kind.replace(/[^a-z0-9-]/gi, '')}"`).test(raw);
}
/** A stored design set to be a page (Used for: Page), not an App shell: what a menu item can open. Text test only. */
export function isStoredPage(id: string): boolean {
  const raw = localStorage.getItem(designKey(id));
  // Not an App page made for a case type's Home or Case page (appPage): those need an open case or the worklist.
  if (!raw || !/"usedFor"\s*:\s*"page"/.test(raw)) return false;
  try { const design = parseDesign(JSON.parse(raw)); return design.usedFor === 'page' && design.appPage !== 'home' && design.appPage !== 'casePage' && !flatten(design.root).some(node => node.kind === 'appnav'); } catch { return false; }
}
/** A stored design holding an App navigation part (an App shell), read only when its text names one. */
export function isStoredShell(id: string): boolean {
  try { return storedDesignMentions(id, 'appnav') && isShellDesign(loadStoredDesign(id)); } catch { return false; }
}
export function loadStoredDesign(id: string): Design {
  const raw = localStorage.getItem(designKey(id));
  if (!raw) throw new Error('This design no longer exists on this device.');
  return parseDesign(JSON.parse(raw));
}
export function deleteDesign(id: string) {
  localStorage.removeItem(designKey(id));
  localStorage.removeItem(versionsKey(id));
  // Editor-only state kept per design (layer flags, artboard/zoom).
  localStorage.removeItem(`constellation-studio.layers.${id}`);
  localStorage.removeItem(`constellation-studio.view.${id}`);
  writeIndex(listDesigns().filter(entry => entry.id !== id));
  if (localStorage.getItem(currentKey()) === id) localStorage.removeItem(currentKey());
  localChanged();
}
/** Renames a stored design without making it the one that opens next (review cb78c9d 6). */
export function renameDesign(id: string, name: string) {
  const design = loadStoredDesign(id);
  if (writeDesign(id, { ...design, name })) localChanged();
}

/** Returns the design to open on start, migrating the single-design storage used before the design library. */
export function openInitial(): { id: string; design: Design | null } {
  const legacy = storageScope() ? null : localStorage.getItem(LEGACY_KEY);
  if (legacy && !listDesigns().length) {
    try {
      const id = crypto.randomUUID();
      saveDesign(id, parseDesign(JSON.parse(legacy)));
      localStorage.removeItem(LEGACY_KEY);
    } catch { /* leave legacy data untouched if it cannot be parsed */ }
  }
  const current = localStorage.getItem(currentKey());
  const id = current && listDesigns().some(entry => entry.id === current) ? current : listDesigns()[0]?.id;
  if (!id) return { id: crypto.randomUUID(), design: null };
  return { id, design: loadStoredDesign(id) };
}

export function listVersions(id: string): Version[] {
  const versions = read<Version[]>(versionsKey(id), []);
  return Array.isArray(versions) ? versions : [];
}
/** Commits a named snapshot of the design. Newest first; capped at MAX_VERSIONS. */
export function commitVersion(id: string, design: Design, message: string): Version {
  const version: Version = { id: crypto.randomUUID(), message: message.trim() || 'Saved version', at: Date.now(), design: structuredClone(design) };
  let versions = [version, ...listVersions(id)].slice(0, MAX_VERSIONS);
  // Browser storage is ~5 MB per site: when it is full, drop the oldest versions of this design until the new one fits.
  for (;;) {
    try { localStorage.setItem(versionsKey(id), JSON.stringify(versions)); return version; }
    catch (error) {
      if (versions.length <= 1) throw new Error('Browser storage is full. Export designs you no longer need and delete them, or delete old versions.', { cause: error });
      versions = versions.slice(0, Math.max(1, Math.floor(versions.length / 2)));
    }
  }
}
export function deleteVersion(id: string, versionId: string) {
  localStorage.setItem(versionsKey(id), JSON.stringify(listVersions(id).filter(version => version.id !== versionId)));
}
export function copyVersions(from: string, to: string) {
  const versions = listVersions(from);
  if (versions.length) localStorage.setItem(versionsKey(to), JSON.stringify(versions));
}

/** Summary of what changed between two designs, e.g. "+2 components · theme". */
export function diffSummary(before: Design, after: Design): string {
  const ids = (design: Design) => { const map = new Map<string, string>(); const walk = (node: Design['root']) => { map.set(node.id, JSON.stringify({ ...node, children: node.children.map(child => child.id) })); node.children.forEach(walk); }; walk(design.root); return map; };
  const a = ids(before), b = ids(after);
  const added = [...b.keys()].filter(key => !a.has(key)).length;
  const removed = [...a.keys()].filter(key => !b.has(key)).length;
  const changed = [...b.keys()].filter(key => a.has(key) && a.get(key) !== b.get(key)).length;
  const parts = [added && `+${added} added`, removed && `−${removed} removed`, changed && `${changed} edited`,
    JSON.stringify(before.theme) !== JSON.stringify(after.theme) && 'theme', before.name !== after.name && 'renamed', before.library !== after.library && 'library'].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'No changes';
}
