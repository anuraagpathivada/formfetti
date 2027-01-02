/**
 * Batch safety for redesigned step screens (docs/ai-redesign-plan.md "Batch safety (3a)", 2026-12-22: rules 1-8,
 * 10 and 12; 9 (run notes in Pega's branch context) and 11 (acceptance per person) are known issues).
 *
 * A redesigned screen (Redesign case type's rule layout, or the AI's) carries `origin` and goes into Pega only through
 * Redesign case type's guarded run:
 *  - before the run's first write, every target view is read in full and the run (with those snapshots) is saved on this
 *    device; a failed save writes nothing (rule 4);
 *  - while the run lasts, the authoring call layer is an allowlist (rule 12): reads, Set up's branch-preference switch,
 *    and update-rule only on the run's own views, only for view content keys, only with the same fields and conditions
 *    the view already has (rule 3); each write re-reads the view first and refuses when it changed since the snapshot or
 *    since the studio's own last write (rule 5); the arguments are saved before the write, the read-back after it, and
 *    the key the write landed on (a base view's branch copy has a new key, rule 8);
 *  - put-back (rules 6, 7) re-reads each changed view: one someone else changed since is skipped and listed, never
 *    overwritten; the others get the snapshot's own values back (content derived only from the snapshot) and are read
 *    back; the run stays open until every changed view reads back equal to its snapshot, or the person keeps the change;
 *  - one open run at a time on this device, so a view with an open run cannot be snapshotted again (rule 10).
 */
import { branchOfRuleSet } from './authoring-rules.ts';
import { PEGA_COMPUTED, contains, embeddedFormPages, formPageOf, parseRuleRows, samePart } from './pega-authoring.ts';
import type { AuthoringCall } from './pega-setup.ts';
import { readStoredJson, writeStoredJson } from './storage.ts';
import { checkRegistration } from './pega-registration.ts';
import { decodeToon } from './toon.ts';
import { acceptPegaSaveRegeneration, isEditableKey, restoreFields, stableJson } from './view-restore.ts';

export type GuardOrigin = 'ai-layout' | 'redesign';
/** Why a screen of the sample case type never goes into Pega: by its own mark, so a copy or a deleted case type changes nothing. */
export const SAMPLE_BLOCK = 'This screen comes from the sample case type, which is not in your Pega application. Record a case type of your own to publish its screens.';
export interface GuardWrite { key: string; updates: Record<string, unknown>; at: string; kind: 'setup' | 'put-back'; done?: boolean;
  /** A put-back: the values its keys had just before it (so a retry recognises what Pega left unapplied). */
  from?: Record<string, unknown> }
export interface GuardView {
  className: string; viewName: string;
  /** Set up of one screen also changes flow actions, flows and checks (src/setup-undo.ts); a view when left out. */
  ruleType?: string;
  /** Someone else saved it between two of the studio's writes: put-back leaves it. */
  foreign?: boolean;
  /** The rule the snapshot was read from (the branch's copy when there was one, else the base rule). */
  key: string; ruleSet: string;
  /** The rule the studio's write landed on (a base view's first update makes a branch copy with a new key). */
  landedKey?: string;
  snapshot: Record<string, unknown>;
  /** Every write's arguments, saved before it is sent. */
  writes: GuardWrite[];
  /** The view as read back after the studio's last write. */
  wrote?: Record<string, unknown>;
  status: 'untouched' | 'written' | 'restored' | 'skipped';
  note?: string;
}
export interface GuardRun { id: string; server: string; app: string; branch: string; at: string; views: GuardView[]; open: boolean; closed?: { at: string; how: 'put back' | 'kept' };
  /** The person's branch preference before the run (put back with the run, also after a crash). */
  preference?: { on: boolean; branch: string };
  /** Set up of one screen: the design it was for, and the rules it created (Pega's tool cannot delete them). */
  designId?: string; created?: string[];
  /** Room kept in this device's storage for the read-back that follows a write. */
  reserve?: unknown }
export interface GuardStore { load(): GuardRun[]; save(runs: GuardRun[]): boolean }

const STORE_KEY = 'constellation-studio.redesign-runs.v1';
/** The runs on this device (the studio's own storage, not React state: a reload, crash or expired sign-in keeps them). */
export const browserGuardStore = (): GuardStore => ({
  load: () => readStoredJson<GuardRun[]>(STORE_KEY, []),
  save: runs => { const ok = writeStoredJson(STORE_KEY, runs); if (typeof window !== 'undefined') window.dispatchEvent(new Event('formfetti-journey-changed')); return ok; },
});
export const memoryGuardStore = (runs: GuardRun[] = []): GuardStore & { runs: GuardRun[] } => {
  const box = { runs, load: () => structuredClone(box.runs), save: (next: GuardRun[]) => { box.runs = structuredClone(next); return true; } };
  return box;
};

/** Saves the run in place; false when the device's storage refused it. */
export function saveRun(store: GuardStore, run: GuardRun): boolean {
  // Closed runs hold full copies of views: only the last five are kept (review C4); open runs are never dropped.
  const others = store.load().filter(item => item.id !== run.id);
  const closed = others.filter(item => !item.open).slice(-5);
  return store.save([...others.filter(item => item.open), ...closed, run]);
}
export const openRuns = (store: GuardStore, server = ''): GuardRun[] => store.load().filter(run => run.open && (!server || run.server === server));

// ---- Which designs are guarded (rules 1, 2) ----------------------------------------------------------------------------

/** Why a design may not go to Pega outside a guarded Redesign run ('' when it may): any redesign, the AI's or the
 *  rule layout's, or a design a flow step uses as its redesign (the step link keeps older, unmarked redesigns guarded). */
export function guardHold(design: { name?: string; origin?: GuardOrigin; sample?: true } | null | undefined, linkedToStep = false): string {
  if (design?.sample) return SAMPLE_BLOCK;
  if (!design || (!design.origin && !linkedToStep)) return '';
  const what = design.origin === 'ai-layout' ? 'was laid out by the AI' : 'is a redesigned step screen';
  return `"${design.name ?? 'This design'}" ${what}. It goes into Pega from its case type: Case type → Publish to Pega, which saves each view before the first change and can put it back.`;
}

// ---- Reading Pega ----------------------------------------------------------------------------------------------------

/** The case class's own view: the run's branch copy first, else the base rule (as Set up's findRule). */
async function ownRows(call: AuthoringCall, className: string, viewName: string, ruleType = 'Rule-UI-View') {
  const rows = parseRuleRows(await call('list-rules', { ruleType, className, ruleName: viewName, pageSize: 100 }));
  return rows.filter(row => row.ruleName.toLowerCase() === viewName.toLowerCase() && row.className.toLowerCase() === className.toLowerCase());
}
export async function viewRow(call: AuthoringCall, className: string, viewName: string, branch: string, ruleType = 'Rule-UI-View') {
  const own = await ownRows(call, className, viewName, ruleType);
  return own.find(row => branchOfRuleSet(row.ruleSet).toLowerCase() === branch.toLowerCase()) ?? own.find(row => !/_Branch_/i.test(row.ruleSet)) ?? own[0];
}
export const readFields = async (call: AuthoringCall, key: string) => decodeToon(await call('get-rule', { key, detail: 'full' })) as Record<string, unknown>;

/** The top-level keys in which `current` differs from `expected` (save stamps and identity ignored, Pega's save
 *  regeneration accepted as the release harness does; a branch copy keeps its own ruleset names). */
export function ruleDifferences(expected: Record<string, unknown>, current: Record<string, unknown>, branchCopy = false, ruleType = 'Rule-UI-View'): string[] {
  const want = restoreFields(expected), got = restoreFields(current);
  acceptPegaSaveRegeneration(want, got, [], ruleType);
  if (branchCopy) for (const key of ['pyRuleSet', 'pyRuleSetVersion', 'pyRuleSetName']) { if (key in got) want[key] = got[key]; else delete want[key]; }
  // An update cannot remove a property: a key the snapshot did not have is put back as empty, which reads the same.
  // Pega keeps a view's cleared pyJsonConfig as "{}" (no settings): the same as none (live 26.1.1, 2026-12-23, six
  // Motor Claim views whose snapshot had no pyJsonConfig read back "{}" after the put-back sent "").
  const empty = (value: unknown, key: string) => value === undefined || value === '' || (Array.isArray(value) && !value.length) || (key === 'pyJsonConfig' && value === '{}');
  return [...new Set([...Object.keys(want), ...Object.keys(got)])].filter(key => !(empty(want[key], key) && empty(got[key], key)) && stableJson(want[key]) !== stableJson(got[key])).sort();
}

// ---- Starting a run (rules 4, 10) ------------------------------------------------------------------------------------

export interface GuardTarget { className: string; viewName: string }
/** Snapshots every target view and saves the run before anything is written; refuses when a run is still open. */
export async function startRun(call: AuthoringCall, store: GuardStore, input: { server: string; app: string; branch: string; views: GuardTarget[]; preference?: { on: boolean; branch: string }; id?: string; now?: () => Date }): Promise<GuardRun> {
  const open = openRuns(store);
  if (open.length) throw new Error(`A redesign run from ${open[0].at.slice(0, 16).replace('T', ' ')} is still open (${open[0].views.filter(view => view.status === 'written').length} view(s) changed in branch ${open[0].branch}): put it back or keep it first (Publish and set up → Open run).`);
  const at = (input.now?.() ?? new Date()).toISOString();
  const views: GuardView[] = [];
  const seen = new Set<string>();
  for (const target of input.views) {
    const id = `${target.className}|${target.viewName}`.toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    const row = await viewRow(call, target.className, target.viewName, input.branch);
    if (!row?.insKey) throw new Error(`View ${target.viewName} of ${target.className} was not found, so no snapshot could be taken. Nothing was written.`);
    const snapshot = await readFields(call, row.insKey);
    if (!Object.keys(snapshot).length) throw new Error(`View ${target.viewName} could not be read in full, so no snapshot could be taken. Nothing was written.`);
    views.push({ className: target.className, viewName: target.viewName, key: row.insKey, ruleSet: row.ruleSet, snapshot, writes: [], status: 'untouched' });
  }
  const run: GuardRun = { id: input.id ?? `run-${at}`, server: input.server, app: input.app, branch: input.branch, at, views, open: true, ...(input.preference ? { preference: input.preference } : {}) };
  if (!saveRun(store, run)) throw new Error('The snapshots could not be saved on this device (storage full or blocked), so nothing was written.');
  return run;
}

// ---- The call layer during a run (rules 3, 5, 8, 12) -----------------------------------------------------------------

const READS = new Set(['get-application', 'get-rule', 'list-rules', 'search', 'get-skill']);
/** Read-only data pages Set up uses, and the branch-preference switch it puts back itself. */
const DATA_PAGES = new Set(['D_pxBranchContext', 'D_pxRuleReview', 'D_pxSetBranchDevelopmentPreferences']);
/** The view keys a redesign's Set up writes: template placement and the fields in its regions. */
const VIEW_KEYS = new Set(['pyContent', 'pxViewMetadata', 'pyJsonConfig', 'pyTemplateName', 'pxContextMetadata', 'pxDependencies']);
const viewKeyAllowed = (key: string) => VIEW_KEYS.has(key) || /^pyContent/.test(key);

const parse = (value: unknown): unknown => { if (typeof value !== 'string') return value; try { return JSON.parse(value) as unknown; } catch { return value; } };
const textOf = (value: unknown) => typeof value === 'string' ? value : JSON.stringify(value ?? '');
const all = (pattern: RegExp, text: string) => new Set([...text.matchAll(pattern)].map(match => match[1].toLowerCase()));
/** The fields a view shows and the When rules its conditions name, from its metadata and content. */
export function viewRefs(fields: Record<string, unknown>): { properties: Set<string>; whens: Set<string>; contentFields: Set<string> } {
  const meta = textOf(fields.pxViewMetadata);
  const properties = new Set([...all(/"@P \.([A-Za-z_][\w.]*)"/g, meta), ...all(/"context"\s*:\s*"\.([A-Za-z_][\w.]*)"/g, meta)]);
  const whens = all(/@W ([A-Za-z_][\w]*)/g, meta);
  const contentFields = all(/"pyFieldReference"\s*:\s*"\.?([A-Za-z_][\w.]*)"/g, textOf(fields.pyContent));
  return { properties, whens, contentFields };
}
const extra = (next: Set<string>, now: Set<string>) => [...next].filter(item => !now.has(item));
const CONDITION_KEYS = ['visibility', 'required', 'readOnly', 'disabled'];
/** A field's conditions as Pega keeps them in the content list (pyContent), which Pega rebuilds the field from on save
 *  (pega-authoring.ts fieldWarningShape and the note above whenFor): visibility, required, read-only, disabled, warning. */
const CONTENT_CONDITION = /^py(Visib|Required|ReadOnly|Disabled|ShowFieldInputWarning|FieldWarning)/;
/** Conditions of the view's other nodes (view, groups, regions): by type and name, those that carry any. */
export function nodeConditions(metadata: unknown): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (node: unknown) => {
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (!node || typeof node !== 'object') return;
    const item = node as { type?: unknown; name?: unknown; config?: Record<string, unknown> };
    const config = item.config;
    if (config && !(typeof config.value === 'string' && /^@P /.test(config.value))) {
      const set = CONDITION_KEYS.filter(key => config[key] !== undefined && config[key] !== false && config[key] !== '');
      if (set.length) out.set(`${String(item.type ?? '')}:${String(item.name ?? config.name ?? '')}`.toLowerCase(), stableJson(Object.fromEntries(set.map(key => [key, config[key]]))));
    }
    Object.values(node).forEach(walk);
  };
  walk(parse(metadata));
  return out;
}
/** Each field's conditions in the content list (pyContent entries with a field reference). */
export function contentConditions(content: unknown): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (node: unknown) => {
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (!node || typeof node !== 'object') return;
    const entry = node as Record<string, unknown>;
    if (typeof entry.pyFieldReference === 'string') {
      const keys = Object.keys(entry).filter(key => CONTENT_CONDITION.test(key)).sort();
      out.set(entry.pyFieldReference.replace(/^\./, '').toLowerCase(), stableJson(Object.fromEntries(keys.map(key => [key, entry[key]]))));
    }
    Object.values(entry).forEach(walk);
  };
  walk(parse(content));
  return out;
}
/** Each field's own conditions in a view's metadata (property → its shown/required/read-only/disabled settings). */
export function fieldConditions(metadata: unknown): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (node: unknown) => {
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (!node || typeof node !== 'object') return;
    const config = (node as { config?: Record<string, unknown> }).config;
    const value = typeof config?.value === 'string' ? /^@P \.(.+)$/.exec(config.value)?.[1] : undefined;
    if (value && config) out.set(value.toLowerCase(), stableJson(Object.fromEntries(CONDITION_KEYS.map(key => [key, config[key] ?? null]))));
    Object.values(node).forEach(walk);
  };
  walk(parse(metadata));
  return out;
}

/** Why this update may not go to Pega in a guarded run ('' when it may): content keys only, the same fields, no new
 *  conditions. */
/** Per region and property, the component a field is shown with; and the view's template. */
function regionTypes(metadata: unknown): { template: string; types: Map<string, string> } {
  const types = new Map<string, string>();
  let view: { config?: { template?: unknown }; children?: { name?: string; type?: string; children?: unknown[] }[] } = {};
  try { view = JSON.parse(String(metadata ?? '{}')) as typeof view; } catch { /* the checks around this one refuse it */ }
  const walk = (node: { type?: string; config?: { value?: unknown }; children?: unknown[] }, region: string) => {
    const value = node.config?.value;
    if (typeof value === 'string' && value.startsWith('@P .')) types.set(`${region}|${value.slice(4)}`, String(node.type ?? ''));
    for (const child of node.children ?? []) walk(child as typeof node, region);
  };
  for (const region of view.children ?? []) walk(region, region.name ?? '');
  return { template: String(view.config?.template ?? ''), types };
}
export function updateProblem(updates: Record<string, unknown>, current: Record<string, unknown>): string {
  const keys = Object.keys(updates).filter(key => !viewKeyAllowed(key));
  if (keys.length) return `it would change ${keys.join(', ')}, which a redesign never changes`;
  const now = viewRefs(current), next = viewRefs(updates);
  if ('pxViewMetadata' in updates) {
    const added = extra(next.properties, now.properties), dropped = extra(now.properties, next.properties);
    if (added.length) return `it would add ${added.map(item => `.${item}`).join(', ')} to the view (a redesign only moves the view's own fields)`;
    if (dropped.length) return `it would drop ${dropped.map(item => `.${item}`).join(', ')} from the view`;
    const whens = extra(next.whens, now.whens);
    if (whens.length) return `it would add the condition${whens.length === 1 ? '' : 's'} ${whens.join(', ')} (a redesign keeps the fields' own conditions)`;
    // Each field keeps its own conditions: none added, dropped or replaced (expressions included).
    const before = fieldConditions(current.pxViewMetadata), after = fieldConditions(updates.pxViewMetadata);
    const changed = [...after].filter(([property, conditions]) => before.has(property) && before.get(property) !== conditions).map(([property]) => `.${property}`);
    if (changed.length) return `it would change the conditions of ${changed.join(', ')} (a redesign keeps each field's own conditions)`;
    // A field that stays in its region keeps its Display as; only another release of the design's own part may change.
    const shownBefore = regionTypes(current.pxViewMetadata), shownNext = regionTypes(updates.pxViewMetadata);
    const reshown = [...shownNext.types].filter(([at, type]) => shownBefore.types.has(at) && shownBefore.types.get(at) !== type && !samePart(shownBefore.types.get(at)!, type, shownNext.template)).map(([at]) => `.${at.split('|')[1]}`);
    if (reshown.length) return `it would change how ${reshown.join(', ')} is shown (a redesign keeps the Display as chosen in Pega)`;
    // The view's other nodes (view, groups, regions): a condition is neither added nor changed (review r3 4).
    const nodesBefore = nodeConditions(current.pxViewMetadata);
    const nodes = [...nodeConditions(updates.pxViewMetadata)].filter(([node, conditions]) => nodesBefore.get(node) !== conditions).map(([node]) => node);
    if (nodes.length) return `it would add or change a condition on ${nodes.join(', ')} (a redesign adds no conditions)`;
  }
  if ('pyContent' in updates) {
    // Pega rebuilds each field from its content entry: there too, each field keeps its own conditions (review r3 4).
    const before = contentConditions(current.pyContent);
    const changed = [...contentConditions(updates.pyContent)].filter(([property, conditions]) => (before.get(property) ?? '{}') !== conditions).map(([property]) => `.${property}`);
    if (changed.length) return `it would change the conditions of ${changed.join(', ')} in the view's content (a redesign keeps each field's own conditions)`;
  }
  const content = extra(next.contentFields, now.contentFields);
  if (content.length) return `it would add ${content.map(item => `.${item}`).join(', ')} to the view's content`;
  return '';
}

/** The authoring call during a guarded run: everything else is refused before it reaches Pega. */
export function guardedCall(raw: AuthoringCall, run: GuardRun, store: GuardStore): AuthoringCall {
  const refuse = (what: string) => { throw new Error(`Refused in a guarded redesign run: ${what}.`); };
  let switched = false, restored = false;
  return async (name, args) => {
    if (READS.has(name)) return raw(name, args);
    if (name === 'run-data-page') {
      const page = String(args.dataPage ?? '');
      if (!DATA_PAGES.has(page)) refuse(`data page ${page || '(none)'}`);
      // The branch preference: only to the run's branch, then once back to what it was (review M3).
      if (page === 'D_pxSetBranchDevelopmentPreferences') {
        let payload: Record<string, unknown> = {};
        try { payload = JSON.parse(String(args.payload ?? '{}')) as Record<string, unknown>; } catch { refuse('a branch preference that cannot be read'); }
        const keys = Object.keys(payload).filter(key => key !== 'BranchDevelopment' && key !== 'Branch');
        const toRun = payload.BranchDevelopment === 'true' && String(payload.Branch ?? '').toLowerCase() === run.branch.toLowerCase();
        if (keys.length || (!toRun && (!switched || restored))) refuse(`a branch preference other than branch ${run.branch} (and putting yours back once)`);
        if (toRun && !switched) switched = true; else restored = true;
      }
      return raw(name, args);
    }
    if (name !== 'update-rule') return refuse(`${name} (a redesign run only reads and updates its own views)`);
    const key = String(args.key ?? '').trim();
    if (String(args.branchID ?? '').toLowerCase() !== run.branch.toLowerCase()) refuse(`an update outside branch ${run.branch}`);
    const view = run.views.find(item => item.key === key || item.landedKey === key);
    if (!view) return refuse(`an update of ${key || 'a rule'} that is not one of this run's views`);
    let updates: Record<string, unknown>;
    try { updates = JSON.parse(String(args.updates ?? '')) as Record<string, unknown>; } catch { return refuse('an update whose content cannot be read'); }
    // Only the list modes Set up sends: a patch, and the inner replace that removes earlier copies of placed fields
    // (review r3 6: a replace elsewhere could drop entries the checks below judge as kept).
    const extras = Object.keys(args).filter(arg => !['key', 'branchID', 'updates', 'listUpdateMode', 'listUpdateModeOverrides', 'changeDescription'].includes(arg));
    if (extras.length) refuse(`an update with ${extras.join(', ')}`);
    if ((args.listUpdateMode ?? 'patch') !== 'patch') refuse('an update that replaces whole lists');
    if (args.listUpdateModeOverrides !== undefined) {
      let overrides: unknown;
      try { overrides = JSON.parse(String(args.listUpdateModeOverrides)); } catch { overrides = undefined; }
      if (stableJson(overrides) !== stableJson({ 'pyContent.pyContent': 'replace' })) refuse('an update with other list modes');
      // Removing earlier copies keeps every field the view shows (each placed field stays in another region): the view's
      // content after the write (each region replaced where the update gives its list, else as it is) has the same fields.
      const regions = (value: unknown) => Array.isArray(parse(value)) ? parse(value) as Record<string, unknown>[] : [];
      const now = regions((await readFields(raw, key)).pyContent), next = regions(updates.pyContent);
      const merged = now.map((region, at) => next[at] && 'pyContent' in next[at] ? next[at] : region);
      const fields = (value: unknown) => stableJson([...viewRefs({ pyContent: value }).contentFields].sort());
      if (next.length > now.length || fields(merged) !== fields(now)) refuse(`view ${view.viewName}: an update that would drop fields from the view's content`);
    }
    // A base view whose branch copy appeared after the snapshot (someone else's change in this branch) is not written:
    // Pega's update of the base key would go over that copy.
    if (key === view.key && !view.landedKey && branchOfRuleSet(view.ruleSet).toLowerCase() !== run.branch.toLowerCase()) {
      const row = await viewRow(raw, view.className, view.viewName, run.branch);
      if (row && row.insKey !== view.key) refuse(`view ${view.viewName} got a copy in branch ${run.branch} after the snapshot (someone else's change); nothing was written to it`);
    }
    // Rule 5: the view as it is now, against the snapshot or the studio's own last write.
    const current = await readFields(raw, key);
    const expected = view.wrote ?? view.snapshot;
    const changed = ruleDifferences(expected, current, key !== view.key && !view.wrote);
    if (changed.length) refuse(`view ${view.viewName} changed since ${view.wrote ? 'the studio last wrote it' : 'the snapshot'} (${changed.slice(0, 6).join(', ')}); nothing was written to it`);
    const problem = updateProblem(updates, current);
    if (problem) refuse(`view ${view.viewName}: ${problem}`);
    // Saved before it is sent (a crash after the write still knows what was sent).
    // Saved before it is sent, with the view already counted as changed: a crash or a failed save after the write still
    // leaves the view to put back (review S1).
    const write: GuardWrite = { key, updates, at: new Date().toISOString(), kind: 'setup' };
    const was = view.status, before = view.wrote;
    view.writes.push(write);
    view.status = 'written';
    // The last read-back no longer describes the view once this write is sent (a crash after it must judge the view by
    // the snapshot and every sent write, review r2 C1).
    view.wrote = undefined;
    if (!saveRun(store, run)) { view.writes.pop(); view.status = was; view.wrote = before; refuse('the arguments could not be saved on this device first'); }
    const answer = await raw(name, args);
    write.done = true;
    // Rule 8: the key the write landed on, and the view as it now reads. A base view's write lands on its branch copy:
    // when the copy cannot be found now, the key stays unset and put-back looks it up again (review S2), never the base.
    const inBranch = (ruleSet: string) => branchOfRuleSet(ruleSet).toLowerCase() === run.branch.toLowerCase();
    const row = await viewRow(raw, view.className, view.viewName, run.branch).catch(() => undefined);
    view.landedKey = row && inBranch(row.ruleSet) ? row.insKey : inBranch(view.ruleSet) ? key : undefined;
    // The read-back becomes the studio's own state only when it is what this write should give (someone else saving in
    // between would otherwise be adopted and later overwritten, review r2 S1); else the crash path decides at put-back.
    const after = view.landedKey ? await readFields(raw, view.landedKey).catch(() => undefined) : undefined;
    view.wrote = after && isStudioState({ ...view, wrote: undefined }, after, view.landedKey !== view.key) ? after : undefined;
    if (!saveRun(store, run)) throw new Error(`View ${view.viewName} was written, but its read-back could not be saved on this device. Put the run back from this tab now (Publish and set up → Open run), or download the snapshot.`);
    return answer;
  };
}

/** The design's bound properties that the view does not show itself:
 *  a redesign only moves the view's own fields, so such a field would be refused at apply (rule 3). Read-only. */
export async function fieldsNotInView(call: AuthoringCall, target: GuardTarget & { branch: string }, properties: string[]): Promise<string[]> {
  const row = await viewRow(call, target.className, target.viewName, target.branch);
  if (!row?.insKey) return [];
  const fields = await readFields(call, row.insKey);
  const refs = viewRefs(fields).properties;
  // An embedded page's field counts when the view shows it itself, or shows its page as Pega's embedded form
  // ("context": ".IncidentDetails"): Set up keeps such a field in that form, which the template draws whole (pega-setup
  // "kept in Pega's embedded form"). Any other .Page.Leaf would be placed as a new field, which the guard refuses
  // (review r3 3: preview and apply agree).
  const forms = embeddedFormPages(textOf(fields.pxViewMetadata));
  const has = (property: string) => refs.has(property.replace(/^\./, '').toLowerCase()) || !!formPageOf(property, forms);
  return [...new Set(properties.filter(Boolean))].filter(property => !has(property));
}

// ---- Put-back (rules 6, 7) ---------------------------------------------------------------------------------------------

/** An emptied value. A view's settings are emptied as "{}", as Pega itself keeps them: 26.1.2 ignores '' and left the
 *  replaced template's settings on the view (live 2026-12-28, ReportMotorIncident). */
const clearByType = (key: string, value: unknown) => key === 'pyJsonConfig' ? '{}' : Array.isArray(value) ? [] : '';
/** A validate rule's rows as Pega takes them: get-rule reads pyColumnExpanded out as text, and update-rule refuses text
 *  there ("string found, boolean expected", live 26.1.2, 2026-12-29). It is the only such value of the rules Set up
 *  changes: a view's group flags are taken as text (same day, same server). */
const asPegaTakes = (key: string, value: unknown) => key === 'pyValidationValues' && Array.isArray(value)
  ? value.map((row: unknown) => row && typeof row === 'object' && /^(true|false)$/.test(String((row as Record<string, unknown>).pyColumnExpanded)) ? { ...row, pyColumnExpanded: String((row as Record<string, unknown>).pyColumnExpanded) === 'true' } : row)
  : value;
/** The snapshot's own value for a key; settings that were empty text go as "{}" too (Pega ignores '' there). */
const putBackValue = (view: GuardView, key: string, current: unknown) => key in view.snapshot && !(key === 'pyJsonConfig' && view.snapshot[key] === '') ? asPegaTakes(key, view.snapshot[key]) : clearByType(key, current);
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
/** The parts of a flow's shapes and connectors that differ from the snapshot, with the snapshot's own values. A flow cannot
 *  be sent back whole: get-rule reads its empty objects out as text, which update-rule refuses ("string found, object
 *  expected", live 26.1.2, 2026-12-29); Pega merges what is sent into the flow, as Set up's own write relies on. What
 *  the snapshot does not have (an added screen) cannot be taken out this way: screensLeft says so. */
function changedParts(was: Record<string, unknown>, now: Record<string, unknown>): Record<string, unknown> {
  const parts: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(was)) {
    if (stableJson(value) === stableJson(now[key])) continue;
    if (!isRecord(value) || !isRecord(now[key])) { parts[key] = value; continue; }
    const inner = changedParts(value, now[key]);
    if (Object.keys(inner).length) parts[key] = inner;
  }
  return parts;
}
/** Every value in `part` is the snapshot's own, at the same place. */
const partOfSnapshot = (part: unknown, was: unknown): boolean => isRecord(part) && isRecord(was)
  ? Object.keys(part).length > 0 && Object.entries(part).every(([key, value]) => Object.hasOwn(was, key) && partOfSnapshot(value, was[key]))
  : stableJson(part) === stableJson(was);
const flowModel = (view: GuardView, key: string) => view.ruleType === 'Rule-Obj-Flow' && key === 'pyModelProcess' && isRecord(view.snapshot[key]);
/** What a put-back sends: the view's editable keys (and every key the run wrote) that differ, each with the snapshot's own value
 *  (a key the snapshot did not have is cleared). Derived only from the snapshot. */
export function putBackPayload(view: GuardView, current: Record<string, unknown>): Record<string, unknown> {
  const wrote = new Set(view.writes.filter(write => write.kind === 'setup').flatMap(write => Object.keys(write.updates)));
  // Every editable key that differs (Pega may change one the run did not send, review C5); values only from the snapshot.
  const keys = new Set([...Object.keys(view.snapshot), ...Object.keys(current)].filter(key => viewKeyAllowed(key) || wrote.has(key) || isEditableKey(view.ruleType ?? 'Rule-UI-View', key)));
  const payload: Record<string, unknown> = {};
  for (const key of keys) {
    if (stableJson(view.snapshot[key]) === stableJson(current[key])) continue;
    if (!flowModel(view, key) || !isRecord(current[key])) { payload[key] = putBackValue(view, key, current[key]); continue; }
    const parts = changedParts(view.snapshot[key] as Record<string, unknown>, current[key]);
    if (Object.keys(parts).length) payload[key] = parts;
  }
  return payload;
}

/** True when `current` is what the studio left: its last read-back, or (a crash between write and read-back) the
 *  snapshot with the sent values in place. */
export function isStudioState(view: GuardView, current: Record<string, unknown>, branchCopy: boolean): boolean {
  if (view.wrote) return !ruleDifferences(view.wrote, current, false, view.ruleType).length;
  const sent = view.writes.filter(write => write.kind === 'setup');
  if (!sent.length) return !ruleDifferences(view.snapshot, current, branchCopy, view.ruleType).length;
  const last = new Map<string, unknown>();
  for (const write of sent) for (const [key, value] of Object.entries(write.updates)) last.set(key, value);
  const touched = new Set([...last.keys(), 'pxContextMetadata', 'pxDependencies']);
  const others = ruleDifferences(view.snapshot, current, branchCopy, view.ruleType).filter(key => !touched.has(key));
  // A key sent as a whole value (template name, view metadata) must read as sent; a key sent as a list patch (pyContent
  // with placeholders, merged by Pega) cannot be compared, so the whole values decide (review S1).
  // Pega rebuilds pxContextMetadata and pxDependencies on save (PEGA_COMPUTED, review r3 1): never compared as sent.
  const whole = [...last].filter(([key, value]) => typeof value === 'string' && !PEGA_COMPUTED.has(key));
  // A list patch cannot be compared, but its fields can: a redesign keeps the view's own fields (review r2 M3).
  const sameFields = stableJson([...viewRefs(view.snapshot).contentFields].sort()) === stableJson([...viewRefs(current).contentFields].sort());
  // A JSON value (view metadata) reads back as sent when everything sent is there, as readBack judges a write.
  const asSent = (key: string, value: unknown) => { const sent = parse(value); return typeof sent === 'object' && sent !== null ? contains(parse(current[key]), sent) : String(current[key] ?? '') === String(value ?? ''); };
  return !others.length && sameFields && whole.length > 0 && whole.every(([key, value]) => asSent(key, value));
}

const KINDS: Record<string, string> = { 'Rule-UI-View': 'View', 'Rule-Obj-FlowAction': 'Flow action', 'Rule-Obj-Flow': 'Flow', 'Rule-Obj-Validate': 'Validate rule' };
/** Set up's rules say what they are: a step's view and its flow action often share one name. */
const nameOf = (view: GuardView) => view.ruleType ? `${KINDS[view.ruleType] ?? view.ruleType} ${view.viewName}` : view.viewName;
/** Every whole value sent reads back as sent (a list patch cannot be compared; Pega may add to a value). */
export function readsAsSent(updates: Record<string, unknown>, current: Record<string, unknown>): boolean {
  return Object.entries(updates).every(([key, value]) => {
    if (Array.isArray(value) || PEGA_COMPUTED.has(key)) return true;
    const sent = parse(value);
    return typeof sent === 'object' && sent !== null ? contains(parse(current[key]), sent) : String(current[key] ?? '') === String(value ?? '');
  });
}
/** Set up's added screens after a put-back: Pega merges a flow's shapes, so they stay, unreached. '' for anything else. */
function screensLeft(view: GuardView, after: Record<string, unknown>, left: string[]): string {
  if (view.ruleType !== 'Rule-Obj-Flow' || !left.includes('pyModelProcess') || left.some(key => !['pyModelProcess', 'pyFromTasks', 'pyStructureType'].includes(key)) || !contains(after.pyModelProcess, view.snapshot.pyModelProcess)) return '';
  if (left.includes('pyStructureType') && !(view.snapshot.pyStructureType === 'Simple' && after.pyStructureType === 'Complex')) return '';
  const shapes = (fields: Record<string, unknown>) => ((fields.pyModelProcess ?? {}) as { pyShapes?: Record<string, { pyMOName?: string }> }).pyShapes ?? {};
  const was = shapes(view.snapshot);
  // Pega works these out from the shapes, the added screen included (live 26.1.2, 2026-12-29): pyStructureType (Simple or
  // Complex), and its list of steps (pyFromTasks): the old ones as before; only an added screen may have a row of its own.
  const steps = (fields: Record<string, unknown>) => (Array.isArray(fields.pyFromTasks) ? fields.pyFromTasks as Record<string, unknown>[] : []);
  const old = steps(after).filter(step => Object.hasOwn(was, String(step.pyFromTaskName ?? '')));
  if (stableJson(old) !== stableJson(steps(view.snapshot))) return '';
  const extra = Object.entries(shapes(after)).filter(([id]) => !Object.hasOwn(was, id)).map(([id, shape]) => shape?.pyMOName ? `${shape.pyMOName} (${id})` : id);
  return extra.length ? `the steps run in their old order again, but Pega keeps the added screen${extra.length === 1 ? '' : 's'} ${extra.join(', ')} in the flow, not connected to it: delete ${extra.length === 1 ? 'it' : 'them'} in Dev Studio` : '';
}
/** Published components (Org_Library_Name) a set of rule values points at. */
export function componentsIn(fields: Record<string, unknown>): Set<string> {
  const found = new Set<string>();
  const add = (value: unknown) => { if (typeof value === 'string' && /^[A-Za-z][A-Za-z0-9]*_[A-Za-z][A-Za-z0-9]*_[A-Za-z][A-Za-z0-9]*$/.test(value)) found.add(value); };
  const walk = (value: unknown, key = ''): void => {
    if (typeof value === 'string') { if (/^(pyTemplateName|pyComponentName|type|template)$/.test(key)) add(value); else if (/^\s*[[{]/.test(value)) walk(parse(value)); return; }
    if (Array.isArray(value)) value.forEach(item => walk(item));
    else if (value && typeof value === 'object') for (const [name, item] of Object.entries(value)) walk(item, name);
  };
  walk(fields);
  return found;
}
export interface PutBackLine { view: string; status: 'restored' | 'skipped' | 'failed' | 'not changed'; detail: string }
/** Puts back every view the run changed; the run closes when all of them read back equal to their snapshots. */
export async function putBack(raw: AuthoringCall, store: GuardStore, run: GuardRun, connection?: { server: string; app: string }): Promise<PutBackLine[]> {
  // A run is put back only on the server and application it ran on (review r2 C3).
  if (connection && (connection.server !== run.server || connection.app.toLowerCase() !== run.app.toLowerCase())) throw new Error(`This run was made on ${run.app} at another connection; connect to that server and application to put it back.`);
  const lines: PutBackLine[] = [];
  for (const view of run.views) {
    if (view.status === 'untouched' || view.status === 'restored') continue;
    try {
      const row = view.landedKey ? undefined : await viewRow(raw, view.className, view.viewName, run.branch, view.ruleType);
      // A base view the run wrote lands on its branch copy: when that copy is not found, the base view proves nothing
      // (it always equals the snapshot), so the put-back stops for this view (review r2 S2).
      const fromBase = branchOfRuleSet(view.ruleSet).toLowerCase() !== run.branch.toLowerCase();
      const copyFound = !!row && branchOfRuleSet(row.ruleSet).toLowerCase() === run.branch.toLowerCase();
      // Pega refused every write (none answered) and the branch has no copy: the base view is still the snapshot, so
      // there is nothing to put back (review r3 2: otherwise the run could never close).
      if (!view.landedKey && fromBase && row && !copyFound && view.writes.every(write => write.kind !== 'setup' || !write.done)) {
        const base = await readFields(raw, row.insKey);
        if (!ruleDifferences(view.snapshot, base, false, view.ruleType).length) { view.status = 'restored'; view.note = 'Pega did not save the change, so it is as it was before'; lines.push({ view: nameOf(view), status: 'not changed', detail: view.note }); saveRun(store, run); continue; }
      }
      if (!view.landedKey && fromBase && view.writes.some(write => write.kind === 'setup') && !copyFound) {
        throw new Error(`its copy in branch ${run.branch} was not found, so it could not be checked; try again`);
      }
      // The branch's copy was deleted by hand (the usual way in Dev Studio): the original applies again.
      // Only when that original is the one rule left: after a merge the base ruleset holds a second one (recheck N4).
      if (view.landedKey && fromBase) {
        const rows = await ownRows(raw, view.className, view.viewName, view.ruleType);
        if (!rows.some(item => branchOfRuleSet(item.ruleSet).toLowerCase() === run.branch.toLowerCase())) {
          if (rows.length !== 1 || rows[0].insKey !== view.key || ruleDifferences(view.snapshot, await readFields(raw, view.key), false, view.ruleType).length) {
            throw new Error(`its copy in branch ${run.branch} is gone and another version of it applies (merged or moved, perhaps); check it in Pega`);
          }
          view.status = 'restored'; view.note = `its copy in branch ${run.branch} is gone, so the original applies`;
          lines.push({ view: nameOf(view), status: 'not changed', detail: view.note }); saveRun(store, run); continue;
        }
      }
      const key = view.landedKey ?? row?.insKey ?? view.key;
      const branchCopy = key !== view.key;
      // After a crash before the read-back, the copy the write landed on is found again here and recorded.
      if (branchCopy && !view.landedKey && row && branchOfRuleSet(row.ruleSet).toLowerCase() === run.branch.toLowerCase()) view.landedKey = key;
      const current = await readFields(raw, key);
      if (!ruleDifferences(view.snapshot, current, branchCopy, view.ruleType).length) { view.status = 'restored'; view.note = 'already as in the snapshot'; lines.push({ view: nameOf(view), status: 'not changed', detail: view.note }); continue; }
      // What the studio left, or what Pega made of an earlier put-back: only keys that put-back sent differ (review r2 S1).
      const lastPutBack = [...view.writes].reverse().find(write => write.kind === 'put-back' && write.from);
      const afterPutBack = !!lastPutBack && ruleDifferences(view.snapshot, current, branchCopy, view.ruleType).every(field => field in lastPutBack.updates
        && (stableJson(current[field]) === stableJson(view.snapshot[field]) || stableJson(current[field]) === stableJson(lastPutBack.from![field])));
      // Set up records without the guard's checks, so there only its own read-back proves the state (review ab2bfa5 S2).
      if (!afterPutBack && (view.foreign || (view.ruleType && !view.wrote) || !isStudioState(view, current, branchCopy))) {
        view.status = 'skipped';
        view.note = view.ruleType ? 'left as it is: it was changed after this Set up, or it could not be confirmed that it was not' : 'changed by someone else since the studio wrote it, so it was left as it is; put it back by hand (the snapshot download holds the original)';
        lines.push({ view: nameOf(view), status: 'skipped', detail: view.note });
        continue;
      }
      const payload = putBackPayload(view, current);
      // The old values must not point at a component that is gone since (deleted, or out of the application's reach).
      if ((view.ruleType ?? 'Rule-UI-View') === 'Rule-UI-View') {
        const now = componentsIn(current);
        for (const component of componentsIn(payload)) if (!now.has(component)) {
          const found = await checkRegistration(raw, component);
          if (found.state !== 'visible') throw new Error(found.state === 'unknown' ? `Pega could not say whether it still has ${component}, which the old view uses, so it was left as it is; try again` : `the old view uses ${component}, which this application can no longer use, so it was left as it is; publish ${component} again first`);
        }
      }
      const write: GuardWrite = { key, updates: payload, at: new Date().toISOString(), kind: 'put-back', from: Object.fromEntries(Object.keys(payload).map(field => [field, current[field]])) };
      view.writes.push(write);
      if (!saveRun(store, run)) { view.writes.pop(); throw new Error('the put-back could not be saved on this device first, so it was not sent'); }
      // As the live-proven restore of the release harness does (scripts/qa-release-setup.ts restoreSnapshot): no branch
      // preference switch, one combined update, and field by field when Pega refuses the combined one (review r3 5).
      const send = (updates: Record<string, unknown>, what: string) => putBackCall(raw, run)('update-rule', { key, branchID: run.branch, listUpdateMode: 'replace', changeDescription: `Formfetti: put back ${what} of ${view.viewName} as before the run`.slice(0, 200), updates: JSON.stringify(updates) });
      let refusal = '';
      try { await send(payload, 'the view'); }
      catch (combined) {
        if (/Refused in a put-back/.test(String(combined))) throw combined;
        for (const [field, value] of Object.entries(payload)) await send({ [field]: value }, field).catch((error: unknown) => { refusal ||= (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').trim().slice(0, 300); });
      }
      write.done = true;
      const after = await readFields(raw, key);
      const left = ruleDifferences(view.snapshot, after, branchCopy, view.ruleType);
      const screens = screensLeft(view, after, left);
      if (screens) { view.status = 'restored'; view.note = screens; lines.push({ view: nameOf(view), status: 'skipped', detail: screens }); }
      else if (left.length) { view.note = `read back still differs in ${left.join(', ')}${refusal ? ` (Pega: “${refusal}”)` : ''}`; lines.push({ view: nameOf(view), status: 'failed', detail: view.note }); }
      else { view.status = 'restored'; view.note = branchCopy ? `put back (the branch copy ${key} stays in branch ${run.branch}, equal to the original)` : 'put back'; lines.push({ view: nameOf(view), status: 'restored', detail: view.note }); }
    } catch (error) {
      view.note = error instanceof Error ? error.message : String(error);
      lines.push({ view: nameOf(view), status: 'failed', detail: view.note });
    }
    saveRun(store, run);
  }
  if (run.views.every(view => view.status === 'untouched' || view.status === 'restored')) { run.open = false; run.closed = { at: new Date().toISOString(), how: 'put back' }; }
  saveRun(store, run);
  return lines;
}

/** The call layer of a put-back: only update-rule on the run's views, in its branch, with the snapshot's own values. */
export function putBackCall(raw: AuthoringCall, run: GuardRun): AuthoringCall {
  return async (name, args) => {
    if (name !== 'update-rule') throw new Error(`Refused in a put-back: ${name}.`);
    const key = String(args.key ?? '');
    const view = run.views.find(item => item.key === key || item.landedKey === key);
    if (!view || String(args.branchID ?? '').toLowerCase() !== run.branch.toLowerCase()) throw new Error('Refused in a put-back: not one of the run\'s views in its branch.');
    const updates = JSON.parse(String(args.updates ?? '{}')) as Record<string, unknown>;
    const foreign = Object.entries(updates).filter(([field, value]) => flowModel(view, field) ? !partOfSnapshot(value, view.snapshot[field]) : stableJson(value) !== stableJson(putBackValue(view, field, value)));
    if (foreign.length) throw new Error(`Refused in a put-back: ${foreign.map(([field]) => field).join(', ')} not the snapshot's own value.`);
    return raw(name, args);
  };
}

/** The person keeps the run's changes: the run closes (download the snapshot first to keep the originals). */
export function keepRun(store: GuardStore, run: GuardRun): void {
  run.open = false;
  run.closed = { at: new Date().toISOString(), how: 'kept' };
  saveRun(store, run);
}
/** A run that wrote nothing (the publish failed, or nothing was ticked) closes by itself (review C3). */
export function closeIfUntouched(store: GuardStore, run: GuardRun): boolean {
  if (!run.open || run.views.some(view => view.status !== 'untouched' || view.writes.length)) return false;
  run.open = false;
  run.closed = { at: new Date().toISOString(), how: 'put back' };
  return saveRun(store, run);
}
