// Background sync between the local copy of a space (src/scope.ts keys) and Supabase (public.items).
// The editor keeps working on the local copy (fast, offline-safe); this engine pushes local edits and pulls changes
// made by teammates. `plan` decides what to do from three facts per item: the local copy, the space's copy and the
// last synced state (revision + hash of the local text), so it is pure and unit-tested (src/sync.test.ts).
// Conflicts never lose work: if both sides changed, the local version is kept as a copy next to the space's one.
import { hashText } from './shared-text.ts';
import { cloud, friendlyError } from './cloud.ts';
import { activeSpace, canEditSpace, onLocalChange, quietly, scopedKey, uniqueName } from './scope.ts';
import { componentCount, forgetDesign, listDesigns, rawDesign, saveDesign, writeSyncedDesign } from './store.ts';
import { isEmptyFlow, loadFlows, parseFlow, withLocalHolds, writeSyncedFlows } from './flow.ts';
import type { CaseFlow } from './flow.ts';
import { listComponents, parseSaved, writeSyncedComponents } from './saved-components.ts';
import type { SavedComponent } from './saved-components.ts';
import { copyLibrary, distrustCustom, forgetLibrary, libraryItems, mergeApprovals, renameLibrary, writePulledLibrary } from './component-library.ts';
import { parseCustom } from './custom-components.ts';
import { copyKit, forgetKit, kitItems, mergeKitApprovals, parseKit, renameKit, writePulledKits } from './design-kits.ts';
import { parseDesign } from './studio.ts';

export type ItemKind = 'design' | 'flow' | 'component' | 'library' | 'kit';
export interface LocalItem { id: string; kind: ItemKind; name: string; raw: string; summary: Record<string, unknown> }
export interface RemoteItem { id: string; kind: ItemKind; name: string; revision: number; deleted: boolean; updatedAt: string; updatedBy: string | null; summary: Record<string, unknown> }
export interface SyncedState { kind: ItemKind; rev: number; hash: string }
export type SyncState = Record<string, SyncedState>;
export type Action =
  | { type: 'insert' | 'update'; item: LocalItem; base?: number; quiet?: boolean }
  | { type: 'pull'; id: string; kind: ItemKind }
  | { type: 'trash'; id: string; kind: ItemKind }
  | { type: 'forget'; id: string; kind: ItemKind }
  | { type: 'copy'; item: LocalItem }
  | { type: 'drop'; id: string };

export { hashText };

/** Items whose refusal was already said this session (said once, not every round). */
const announced = new Set<string>();
/** Items the space refused in the last round: the status line says so instead of a plain "Saved". */
let refused = 0;
/** A design's text without its redesign mark, as the space had it before this device kept the mark. */
export function withoutMark(raw: string): string {
  try { const { origin: _mark, sample: _sample, ...rest } = JSON.parse(raw) as Record<string, unknown>; return JSON.stringify(rest); } catch { return raw; }
}
/** What to do for every item, given the local copy, the space's copy and the last synced state. */
export function plan(local: readonly LocalItem[], remote: readonly RemoteItem[], state: SyncState, canEdit: boolean, readOnlyIds: ReadonlySet<string> = new Set()): Action[] {
  const actions: Action[] = [];
  const locals = new Map(local.map(item => [item.id, item]));
  const remotes = new Map(remote.map(item => [item.id, item]));
  const ids = new Set([...locals.keys(), ...remotes.keys(), ...Object.keys(state)]);
  for (const id of ids) {
    const mine = locals.get(id), theirs = remotes.get(id), synced = state[id];
    const live = theirs && !theirs.deleted ? theirs : undefined;
    const editable = canEdit && !readOnlyIds.has(id);
    const dirty = mine ? !synced || synced.hash !== hashText(mine.raw) : false;
    // Only this device's redesign mark differs from the space (review c7da33c B1/B2): push it when we may and the
    // space has not moved on; take a newer space copy (the mark is kept again) without a "(my copy)"; else wait.
    if (mine && live && dirty && synced && mine.kind === 'design' && synced.hash === hashText(withoutMark(mine.raw))) {
      if (live.revision !== synced.rev) actions.push({ type: 'pull', id, kind: live.kind });
      // Quiet: a refusal (a teammate has it open) is tried again next round without a notice each time.
      else if (editable) actions.push({ type: 'update', item: mine, base: synced.rev, quiet: true });
      continue;
    }
    if (mine && live) {
      if (!dirty) { if (synced && live.revision !== synced.rev) actions.push({ type: 'pull', id, kind: live.kind }); }
      else if (!editable) actions.push({ type: 'pull', id, kind: live.kind });
      else if (synced && live.revision === synced.rev) actions.push({ type: 'update', item: mine, base: synced.rev });
      else { actions.push({ type: 'copy', item: mine }, { type: 'pull', id, kind: live.kind }); }
    } else if (mine) {
      if (synced) {
        if (dirty && editable) actions.push({ type: 'copy', item: mine });
        actions.push({ type: 'forget', id, kind: mine.kind });
      } else if (theirs) {
        if (editable) actions.push({ type: 'copy', item: mine });
        actions.push({ type: 'forget', id, kind: mine.kind });
      } else if (editable) actions.push({ type: 'insert', item: mine });
    } else if (live) {
      if (synced && editable && live.revision === synced.rev) actions.push({ type: 'trash', id, kind: live.kind });
      else actions.push({ type: 'pull', id, kind: live.kind });
    } else if (synced) actions.push({ type: 'drop', id });
  }
  return actions;
}

// ---- Local copy of the open space ------------------------------------------------------------------------------
const stateKey = () => scopedKey('sync');
export function readState(): SyncState {
  try { const value: unknown = JSON.parse(localStorage.getItem(stateKey()) ?? '{}'); return value && typeof value === 'object' && !Array.isArray(value) ? value as SyncState : {}; }
  catch { return {}; }
}
const writeState = (state: SyncState) => localStorage.setItem(stateKey(), JSON.stringify(state));

export function localItems(): LocalItem[] {
  const designs = listDesigns().flatMap(entry => { const raw = rawDesign(entry.id); return raw ? [{ id: entry.id, kind: 'design' as const, name: entry.name, raw, summary: { components: entry.components } }] : []; });
  const flows = loadFlows().map(flow => ({ id: flow.id, kind: 'flow' as const, name: flow.name, raw: JSON.stringify(flow), summary: { steps: flow.stages.reduce((total, stage) => total + stage.steps.length, 0) } }));
  const components = listComponents().map(item => ({ id: item.id, kind: 'component' as const, name: item.name, raw: JSON.stringify(item), summary: { kind: item.node.kind } }));
  return [...designs, ...flows, ...components, ...libraryItems(), ...kitItems()];
}
/** The space's revision of an item as this browser last synced it (0 when never synced). */
export const syncedRevision = (id: string) => readState()[id]?.rev ?? 0;
/** True when this browser has changes to an item the space does not have yet (unsynced; unsyncedCount before signing
 *  out). A viewer cannot push this device's redesign mark: a difference in the mark alone is not work to lose (review 9cbca80). */
const differs = (item: LocalItem, hash: string | undefined) => hash !== hashText(item.raw) && !(item.kind === 'design' && !canEditSpace() && hash === hashText(withoutMark(item.raw)));
export const unsynced = (id: string) => { const item = localItems().find(entry => entry.id === id); return !!item && differs(item, readState()[id]?.hash); };
export const unsyncedIds = () => { const state = readState(); return new Set(localItems().filter(item => differs(item, state[item.id]?.hash)).map(item => item.id)); };
export const unsyncedCount = () => { const state = readState(); return localItems().filter(item => differs(item, state[item.id]?.hash)).length; };

type Pulled = { id: string; kind: ItemKind; name: string; data: unknown; revision: number; updated_at: string; summary: Record<string, unknown>; created_by?: string | null };
export function writePulled(rows: Pulled[]): Set<string> {
  const markKept = new Set<string>();
  quietly(() => {
    let flows: CaseFlow[] | null = null, components: SavedComponent[] | null = null;
    writePulledLibrary(rows.filter(row => row.kind === 'library'));
    writePulledKits(rows.filter(row => row.kind === 'kit'));
    for (const row of rows.filter(entry => entry.kind !== 'library' && entry.kind !== 'kit')) {
      try {
        if (row.kind === 'design') {
          // A teammate's design: its embedded packages say nothing about approval (see distrustCustom).
          const design = distrustCustom(parseDesign(row.data));
          if (writeSyncedDesign(row.id, JSON.stringify(design), design.name, Date.parse(row.updated_at) || Date.now(), componentCount(design))) markKept.add(row.id);
        } else if (row.kind === 'flow') {
          const flow = parseFlow(row.data); flow.id = row.id;
          flows ??= loadFlows();
          const at = flows.findIndex(item => item.id === row.id);
          if (at >= 0) flows[at] = withLocalHolds(flow, flows[at]); else flows.push(flow);
        } else {
          const item = parseSaved(row.data); item.id = row.id;
          components ??= listComponents();
          const at = components.findIndex(entry => entry.id === row.id);
          if (at >= 0) components[at] = item; else components.unshift(item);
        }
      } catch { /* an item this studio version cannot read stays in the space untouched */ }
    }
    if (flows) writeSyncedFlows(flows);
    if (components) writeSyncedComponents(components);
  });
  return markKept;
}
function forgetLocal(id: string, kind: ItemKind) {
  quietly(() => {
    if (kind === 'design') forgetDesign(id);
    else if (kind === 'flow') writeSyncedFlows(loadFlows().filter(flow => flow.id !== id));
    else if (kind === 'library') forgetLibrary(id);
    else if (kind === 'kit') forgetKit(id);
    else writeSyncedComponents(listComponents().filter(item => item.id !== id));
  });
}
/** Keeps a local version that conflicts with the space's as a new item ("… (my copy)"). */
function copyLocal(item: LocalItem, takenNames: string[]) {
  const name = uniqueName(`${item.name} (my copy)`, takenNames);
  const id = crypto.randomUUID();
  if (item.kind === 'design') saveDesign(id, { ...parseDesign(JSON.parse(item.raw)), name });
  else if (item.kind === 'flow') writeSyncedFlows([...loadFlows(), { ...parseFlow(JSON.parse(item.raw)), id, name }]);
  else if (item.kind === 'library') copyLibrary(item.raw, id, name);
  else if (item.kind === 'kit') copyKit(item.raw, id, name);
  else writeSyncedComponents([{ ...parseSaved(JSON.parse(item.raw)), id, name }, ...listComponents()]);
  return name;
}
function renameLocal(item: LocalItem, name: string) {
  quietly(() => {
    if (item.kind === 'design') writeSyncedDesign(item.id, JSON.stringify({ ...JSON.parse(item.raw), name }), name, Date.now(), Number(item.summary.components) || 0);
    else if (item.kind === 'flow') writeSyncedFlows(loadFlows().map(flow => flow.id === item.id ? { ...flow, name } : flow));
    else if (item.kind === 'library') renameLibrary(item.id, name);
    else if (item.kind === 'kit') renameKit(item.id, name);
    else writeSyncedComponents(listComponents().map(entry => entry.id === item.id ? { ...entry, name } : entry));
  });
}

// ---- Status (external store for React) --------------------------------------------------------------------------
export type SyncStatus = { state: 'off' | 'syncing' | 'synced' | 'offline' | 'error'; message: string; at: number };
let status: SyncStatus = { state: 'off', message: '', at: 0 };
const statusListeners = new Set<() => void>();
const setStatus = (next: Omit<SyncStatus, 'at'>) => { status = { ...next, at: Date.now() }; statusListeners.forEach(listener => listener()); };
export const syncStatus = () => status;
export function subscribeSync(listener: () => void) { statusListeners.add(listener); return () => { statusListeners.delete(listener); }; }

// ---- Engine -------------------------------------------------------------------------------------------------------
export interface SyncEvents {
  /** Items written from the space (teammates' changes, reverted read-only edits). */
  pulled?: (ids: string[]) => void;
  /** Something the person should know (a conflict copy, a rename for a unique name). */
  notice?: (text: string) => void;
}
const pulledListeners = new Set<(ids: string[]) => void>();
/** Panels holding their own copy of local work (flows dialog, saved components) re-read it after a pull. */
export function subscribePulled(listener: (ids: string[]) => void) { pulledListeners.add(listener); return () => { pulledListeners.delete(listener); }; }
let running: Promise<void> | null = null;
let again = false;
let events: SyncEvents = {};
let readOnly = new Set<string>();
/** Items this tab must not push (e.g. a design someone else is editing): local edits are reverted instead. */
export function setReadOnlyItems(ids: Iterable<string>) { readOnly = new Set(ids); }

async function syncOnce() {
  refused = 0;
  const supabase = cloud(), space = activeSpace();
  if (!supabase || !space) return;
  const { data, error } = await supabase.from('items').select('id, kind, name, revision, deleted_at, updated_at, updated_by, summary').eq('team_id', space.space);
  if (error) throw error;
  const remote: RemoteItem[] = (data ?? []).map(row => ({ id: row.id, kind: row.kind, name: row.name, revision: row.revision, deleted: !!row.deleted_at, updatedAt: row.updated_at, updatedBy: row.updated_by, summary: row.summary ?? {} }));
  const state = readState();
  const actions = plan(localItems(), remote, state, canEditSpace(), readOnly);
  // The owner's decisions on library components (only the owner writes them, through the database's functions).
  if (remote.some(item => item.kind === 'library' || item.kind === 'kit')) {
    const { data: approvals, error: approvalsError } = await supabase.from('component_approvals').select('item_id, approved_data, decision, decision_revision, note').eq('team_id', space.space);
    if (!approvalsError) { quietly(() => { mergeApprovals(approvals ?? []); mergeKitApprovals(approvals ?? []); }); pulledListeners.forEach(listener => listener([])); }
  }
  if (!actions.length) return;
  const pulled: string[] = [];
  const markKept = new Set<string>();
  const toPull = actions.filter((action): action is Extract<Action, { type: 'pull' }> => action.type === 'pull').map(action => action.id);
  // Copies first (they read the local version before a pull overwrites it).
  for (const action of actions) if (action.type === 'copy') {
    const name = copyLocal(action.item, [...remote.map(item => item.name), ...localItems().map(item => item.name)]);
    events.notice?.(`"${action.item.name}" was changed here and in the space at the same time. Your version is kept as "${name}".`);
    again = true;
  }
  for (let start = 0; start < toPull.length; start += 20) {
    const { data: rows, error: pullError } = await supabase.from('items').select('id, kind, name, data, revision, updated_at, summary, created_by').in('id', toPull.slice(start, start + 20));
    if (pullError) throw pullError;
    writePulled((rows ?? []) as Pulled[]).forEach(id => markKept.add(id));
    // Hashed now, from what was just written: another tab's change after this point must not count as synced (review 67b3a81).
    const written = new Map(localItems().map(item => [item.id, item]));
    for (const row of rows ?? []) {
      pulled.push(row.id);
      const item = written.get(row.id);
      state[row.id] = { kind: row.kind, rev: row.revision, hash: item ? hashText(markKept.has(row.id) ? withoutMark(item.raw) : item.raw) : '' };
    }
  }
  for (const action of actions) {
    if (action.type === 'forget') { forgetLocal(action.id, action.kind); delete state[action.id]; pulled.push(action.id); }
    else if (action.type === 'drop') delete state[action.id];
    else if (action.type === 'trash') {
      const { error: trashError } = await supabase.rpc('trash_item', { item: action.id });
      // Refused (someone is editing it, not allowed, or a case type that holds redesigns): it comes back on the next round.
      if (trashError && ['55P03', '42501', 'P0001'].includes(trashError.code ?? '')) { events.notice?.(`${friendlyError(trashError).replace(/ Your change was not saved\.$/, '')} It was not deleted and is back in your list.`); again = true; }
      else if (trashError) throw trashError;
      delete state[action.id];
    } else if (action.type === 'insert' || action.type === 'update') {
      const { item } = action;
      const body = { name: item.name, data: JSON.parse(item.raw) as unknown, summary: item.summary };
      const result = action.type === 'insert'
        ? await supabase.from('items').insert({ id: item.id, team_id: space.space, kind: item.kind, ...body }).select('revision').maybeSingle()
        : await supabase.from('items').update(body).eq('id', item.id).eq('revision', action.base ?? 0).select('revision').maybeSingle();
      if (result.error) {
        if (result.error.code === '23505' && /name|exists/i.test(result.error.message)) {
          // Someone in the space already uses this name: rename here, push on the next round.
          const name = uniqueName(item.name, [...remote.filter(other => other.id !== item.id && !other.deleted).map(other => other.name), ...localItems().filter(other => other.id !== item.id).map(other => other.name)]);
          renameLocal(item, name); pulled.push(item.id);
          events.notice?.(`"${item.name}" already exists in ${space.name}; this one is now called "${name}".`);
          again = true;
          continue;
        }
        // Locked by someone else (55P03) or not allowed: tell the person, keep the local copy, do not stop the round.
        if (['P0001', '42501', '55P03'].includes(result.error.code ?? '')) {
          // The database's own words go to the console so a refusal can be traced (a trigger once failed this way).
          console.warn('Sync refused', item.kind, item.id, result.error.code, result.error.message);
          // Quiet covers only the lock (it clears when the teammate closes it); any other refusal is said.
          // A lock is said each time (it clears); other refusals once per session.
          const sayIt = !readOnly.has(item.id) && !(action.type === 'update' && action.quiet && result.error.code === '55P03') && (result.error.code === '55P03' || !announced.has(item.id));
          if (sayIt) { announced.add(item.id); events.notice?.(result.error.code === '55P03' ? friendlyError(result.error) : `"${item.name}" was not saved to the space: ${friendlyError(result.error)} It is kept on this device.`); }
          continue;
        }
        // Any refusal of this one item that is not about the session or the connection (expired sign-in PGRST3xx / 28xxx,
        // no code at all = network): said once, kept here, and the round goes on for the rest, so one item never keeps
        // later ones (case types with new holds among them) from the space (reviews 67b3a81, ab4d4fd).
        if (result.error.code && !/^(PGRST3|28)/.test(result.error.code)) {
          console.warn('Sync refused', item.kind, item.id, result.error.code, result.error.message);
          refused++;
          if (!announced.has(item.id)) { announced.add(item.id); events.notice?.(`"${item.name}" was not saved to the space: ${friendlyError(result.error)} It is kept on this device.`); }
          continue;
        }
        throw result.error;
      }
      if (result.data) state[item.id] = { kind: item.kind, rev: result.data.revision as number, hash: hashText(item.raw) };
      else again = true; // revision moved on (someone else saved): the next round pulls it
    }
  }
  // Hashes of what was just written locally, so pulled items count as in sync.
  const now = new Map(localItems().map(item => [item.id, item]));
  for (const id of Object.keys(state)) if (!state[id].hash) { const item = now.get(id); if (item) state[id].hash = hashText(item.raw); else delete state[id]; }
  writeState(state);
  if (pulled.length) { events.pulled?.(pulled); pulledListeners.forEach(listener => listener(pulled)); }
}

/** Runs one sync now (or after the one in progress). Resolves when the space and this browser agree. */
export function syncNow(): Promise<void> {
  if (!activeSpace() || !cloud()) return Promise.resolve();
  if (running) { again = true; return running; }
  setStatus({ state: 'syncing', message: 'Syncing…' });
  running = (async () => {
    try {
      let rounds = 0;
      do { again = false; await syncOnce(); } while (again && ++rounds < 3);
      setStatus({ state: 'synced', message: `Saved to ${activeSpace()?.name ?? 'the space'}${refused ? `, except ${refused} item${refused === 1 ? '' : 's'} kept on this device only` : ''}` });
    } catch (error) {
      const offline = typeof navigator !== 'undefined' && !navigator.onLine;
      setStatus(offline ? { state: 'offline', message: 'Offline: changes are kept on this device and sync when you are back online' } : { state: 'error', message: `Not synced: ${friendlyError(error)}` });
    } finally { running = null; }
  })();
  return running;
}

let stop: (() => void) | null = null;
/** Starts syncing the open space: on local edits (after 1.5 s), every 30 s, when the tab gets focus or comes online. */
export function startSync(handlers: SyncEvents) {
  events = handlers;
  if (stop || !activeSpace() || !cloud()) return;
  let timer = 0;
  const soon = () => { window.clearTimeout(timer); timer = window.setTimeout(() => { void syncNow(); }, 1500); };
  const off = onLocalChange(soon);
  const interval = window.setInterval(() => { void syncNow(); }, 30_000);
  const wake = () => { void syncNow(); };
  window.addEventListener('focus', wake);
  window.addEventListener('online', wake);
  stop = () => { off(); window.clearInterval(interval); window.clearTimeout(timer); window.removeEventListener('focus', wake); window.removeEventListener('online', wake); stop = null; };
  void syncNow();
}
export function stopSync() { stop?.(); setStatus({ state: 'off', message: '' }); }

// ---- Import from "this device only" into the open space ------------------------------------------------------------
const deviceKey = (name: string) => scopedKey(name, null);
const importedKey = () => scopedKey('imported');
function importedIds(): Set<string> {
  try { const value: unknown = JSON.parse(localStorage.getItem(importedKey()) ?? '[]'); return new Set(Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []); }
  catch { return new Set(); }
}
function deviceWork() {
  const read = (key: string): unknown => { try { return JSON.parse(localStorage.getItem(deviceKey(key)) ?? 'null'); } catch { return null; } };
  const index = read('designs.v1');
  const designs = (Array.isArray(index) ? index as { id: string }[] : []).flatMap(entry => {
    try { const raw = localStorage.getItem(deviceKey(`design.${entry.id}`)); return raw ? [{ id: entry.id, design: parseDesign(JSON.parse(raw)) }] : []; } catch { return []; }
  });
  const flowValue = read('flows.v1');
  const flows = (Array.isArray(flowValue) ? flowValue : []).flatMap(item => { try { return [parseFlow(item)]; } catch { return []; } });
  const componentValue = read('components.v1');
  const components = (Array.isArray(componentValue) ? componentValue : []).flatMap(item => { try { return [parseSaved(item)]; } catch { return []; } });
  return { designs, flows, components };
}
/** Work on this device (outside any space) not yet imported into the open space. */
export function pendingImport() {
  if (!activeSpace()) return { designs: 0, flows: 0, components: 0 };
  const done = importedIds(), work = deviceWork();
  return { designs: work.designs.filter(item => !done.has(item.id)).length, flows: work.flows.filter(item => !done.has(item.id)).length, components: work.components.filter(item => !done.has(item.id)).length };
}
type Work = ReturnType<typeof deviceWork>;
/** Adds copies of the work with new ids and free names; `done` = ids to leave out (added to as it goes). */
function addWork(work: Work, done: Set<string>, intoEmpty = false) {
  const ids = new Map<string, string>();
  const names = localItems().map(item => item.name);
  let designs = 0, flows = 0, components = 0;
  for (const { id, design } of work.designs) {
    if (done.has(id)) continue;
    const copy = crypto.randomUUID(); ids.set(id, copy);
    const name = uniqueName(design.name, names); names.push(name);
    saveDesign(copy, { ...design, name }); done.add(id); designs++;
  }
  const current = loadFlows();
  for (const flow of work.flows) {
    if (done.has(flow.id)) continue;
    // An empty case type here takes the restored one (its holds stay): where one is all a person has, there is no other room.
    const empty = intoEmpty ? current.findIndex(isEmptyFlow) : -1;
    const [spot] = empty >= 0 ? current.splice(empty, 1) : [];
    const name = uniqueName(flow.name, spot ? names.filter(taken => taken !== spot.name) : names); names.push(name);
    current.push({ ...flow, id: spot?.id ?? crypto.randomUUID(), name, stages: flow.stages.map(stage => ({ ...stage, steps: stage.steps.map(step => ({ ...step, designId: ids.get(step.designId) ?? step.designId, ...(step.redesignId ? { redesignId: ids.get(step.redesignId) ?? step.redesignId } : {}), ...(step.versions ? { versions: step.versions.map(id => ids.get(id) ?? id) } : {}), ...(step.changedFrom ? { changedFrom: ids.get(step.changedFrom) ?? step.changedFrom } : {}) })) })), ...(flow.heldRedesigns || spot?.heldRedesigns ? { heldRedesigns: [...new Set([...(spot?.heldRedesigns ?? []), ...(flow.heldRedesigns ?? []).map(id => ids.get(id) ?? id)])] } : {}) });
    done.add(flow.id); flows++;
  }
  if (flows) writeSyncedFlows(current);
  const saved = listComponents();
  for (const item of work.components) {
    if (done.has(item.id)) continue;
    const name = uniqueName(item.name, names); names.push(name);
    saved.unshift({ ...item, id: crypto.randomUUID(), name }); done.add(item.id); components++;
  }
  if (components) writeSyncedComponents(saved);
  return { designs, flows, components };
}
/** Copies this device's designs, flows and components into the open space (new ids, unique names, flow steps
 * re-pointed at the copied designs). The originals stay on this device. */
export function importDeviceWork(): { designs: number; flows: number; components: number } {
  if (!activeSpace()) throw new Error('Open a space first.');
  if (!canEditSpace()) throw new Error('Viewers cannot add work to this space.');
  const done = importedIds();
  const added = addWork(deviceWork(), done);
  localStorage.setItem(importedKey(), JSON.stringify([...done]));
  void syncNow();
  return added;
}

// ---- Your own copy: everything in the open space as one file, and back ---------------------------------------------
const WORK_FILE = 'formfetti-work';
/** Designs, case types, saved components, your library and kits. No keys, no sign-ins, no version history. */
export function workFile(now = new Date()): string {
  return JSON.stringify({ file: WORK_FILE, version: 1, savedAt: now.toISOString(), space: activeSpace()?.name ?? 'This device', items: localItems().map(({ id, kind, name, raw }) => ({ id, kind, name, data: JSON.parse(raw) as unknown })) }, null, 1);
}
/** What a file would add here: work that is still here unchanged is left out. Throws when it is not such a file. */
export function readWorkFile(text: string) {
  let file: { file?: unknown; version?: unknown; items?: unknown };
  try { file = JSON.parse(text) as typeof file; } catch { throw new Error('This file is not a copy of your work: it could not be read.'); }
  if (file?.file !== WORK_FILE || file.version !== 1 || !Array.isArray(file.items)) throw new Error('This file is not a copy made with "Download my work".');
  const here = new Map(localItems().map(item => [item.id, item.raw]));
  const same = new Set<string>();
  const work: Work = { designs: [], flows: [], components: [] };
  const library: { kind: 'library' | 'kit'; name: string; raw: string }[] = [];
  let unreadable = 0;
  for (const entry of file.items as { id?: unknown; kind?: unknown; name?: unknown; data?: unknown }[]) {
    try {
      const id = String(entry.id), raw = JSON.stringify(entry.data);
      if (here.get(id) === raw) same.add(id);
      // A file can come from anyone: code in a design counts as not approved, as for a teammate's design.
      if (entry.kind === 'design') work.designs.push({ id, design: distrustCustom(parseDesign(entry.data)) });
      else if (entry.kind === 'flow') work.flows.push(parseFlow(entry.data));
      else if (entry.kind === 'component') work.components.push(parseSaved(entry.data));
      else if (entry.kind === 'library' || entry.kind === 'kit') { if (entry.kind === 'library') parseCustom(entry.data); else parseKit(entry.data); if (!same.has(id)) library.push({ kind: entry.kind, name: String(entry.name ?? 'Copy'), raw }); }
      else unreadable++;
    } catch { unreadable++; }
  }
  const fresh = (list: { id: string }[]) => list.filter(item => !same.has(item.id)).length;
  return { work, library, same, unreadable, designs: fresh(work.designs), flows: fresh(work.flows), components: fresh(work.components) + library.length };
}
export function addWorkFile(read: ReturnType<typeof readWorkFile>) {
  if (!canEditSpace()) throw new Error('Viewers cannot add work to this space.');
  const added = addWork(read.work, new Set(read.same), true);
  const names = localItems().map(item => item.name);
  for (const item of read.library) {
    const name = uniqueName(item.name, names); names.push(name);
    if (item.kind === 'library') copyLibrary(item.raw, crypto.randomUUID(), name); else copyKit(item.raw, crypto.randomUUID(), name);
  }
  void syncNow();
  return { ...added, components: added.components + read.library.length };
}
