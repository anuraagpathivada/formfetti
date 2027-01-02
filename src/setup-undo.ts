/**
 * Put back for Set up of one screen. Before Set up changes a rule for the first time, the rule is read in full and saved
 * on this device; a failed save stops the write. Putting back is the guarded redesign's own (src/redesign-guard.ts
 * putBack): each rule is read again first, one that someone else changed since is left alone, the others get their old
 * values and are read back. Rules Set up created stay (Pega's authoring tool cannot delete rules); they are listed.
 *
 * Unlike the guarded redesign this never decides what Set up may write: it only records.
 */
import { PEGA_COMPUTED, branchOfRuleSet, parseRuleRows } from './pega-authoring.ts';
import type { RuleRow } from './pega-authoring.ts';
import { readFields, readsAsSent, ruleDifferences, saveRun, viewRow } from './redesign-guard.ts';
import type { GuardRun, GuardStore, GuardView, GuardWrite } from './redesign-guard.ts';
import { runWrite } from './pega-setup.ts';
import type { AuthoringCall } from './pega-setup.ts';
import { readStoredJson, writeStoredJson } from './storage.ts';
import { isEditableKey } from './view-restore.ts';

const STORE_KEY = 'constellation-studio.setup-runs.v1';
/** Newest runs kept: each holds full copies of the rules it changed. */
const KEEP = 12;
/** This device's Set up runs that can still be put back. Past KEEP, or when storage is full, the oldest are given up and
 *  `dropped` says how many; never the newest (the one being written). */
export const setupUndoStore = (dropped: (count: number) => void = () => undefined, write = (runs: GuardRun[]) => writeStoredJson(STORE_KEY, runs), read = () => readStoredJson<GuardRun[]>(STORE_KEY, [])): GuardStore => ({
  load: read,
  save: runs => {
    const useful = runs.filter(run => run.open && run.views.some(view => view.writes.length));
    if (!useful.length) return write([]);
    for (let kept = useful.slice(-KEEP); kept.length; kept = kept.slice(1)) if (write(kept)) {
      if (kept.length < useful.length) dropped(useful.length - kept.length);
      return true;
    }
    return false;
  },
});

const changed = (view: GuardView) => view.status === 'written' || view.status === 'skipped';
/** The run Put back offers for a design: the newest one still open on this server and application. Once it is put back,
 *  the one before it is offered, so several Set ups are taken back one at a time, newest first. */
export function undoableRun(store: GuardStore, where: { server: string; app: string; designId: string }): GuardRun | undefined {
  return store.load().filter(run => run.open && run.views.some(changed) && run.designId === where.designId && run.server === where.server && run.app.toLowerCase() === where.app.toLowerCase())
    .sort((a, b) => a.at < b.at ? 1 : -1)[0];
}

export function newSetupRun(where: { server: string; app: string; branch: string; designId: string }, now = new Date()): GuardRun {
  const at = now.toISOString();
  return { id: `setup-${at}-${Math.random().toString(36).slice(2, 8)}`, ...where, at, views: [], created: [], open: true };
}

/** Set up's calls, with every changed rule saved as it was before its first change. Nothing is stored until then. */
export function recordingCall(raw: AuthoringCall, run: GuardRun, store: GuardStore): AuthoringCall {
  // Every rule Set up updates was found with list-rules first: that is where its type, class and name come from.
  const seen = new Map<string, RuleRow & { type: string }>();
  const idOf = (type: string, className: string, name: string) => `${type}|${className}|${name}`.toLowerCase();
  const created = new Set<string>();
  const inBranch = (ruleSet: string) => branchOfRuleSet(ruleSet).toLowerCase() === run.branch.toLowerCase();
  const stop = (why: string): never => { throw new Error(`Stopped before changing a rule: ${why}, so it could not be put back later.`); };
  return async (name, args) => {
    if (name === 'create-rule') {
      const answer = await raw(name, args);
      const made = runWrite('create-rule', args).rule;
      created.add(made.replace(/ /g, '|').toLowerCase());
      run.created = [...(run.created ?? []), made];
      saveRun(store, run);
      return answer;
    }
    if (name !== 'update-rule') {
      const answer = await raw(name, args);
      if (name === 'list-rules') for (const row of parseRuleRows(answer)) seen.set(row.insKey, { ...row, type: String(args.ruleType ?? row.ruleType) });
      return answer;
    }
    const key = String(args.key ?? '').trim();
    const row = seen.get(key) ?? stop(`the rule ${key || '(no key)'} was not identified`);
    // A rule this run created has no earlier state.
    if (created.has(`${row.type}|${row.className}|${row.ruleName}`.toLowerCase())) return raw(name, args);
    if (String(args.branchID ?? '').toLowerCase() !== run.branch.toLowerCase()) stop(`${row.ruleName} would be saved outside branch ${run.branch}`);
    let updates: Record<string, unknown> = {};
    try { updates = JSON.parse(String(args.updates ?? '')) as Record<string, unknown>; } catch { stop(`the change to ${row.ruleName} could not be read`); }

    const before = await readFields(raw, key);
    if (!before.pxObjClass && !before.pyClassName) stop(`${row.ruleName} could not be read`);
    let view = run.views.find(item => idOf(item.ruleType!, item.className, item.viewName) === idOf(row.type, row.className, row.ruleName));
    const first = !view;
    if (!view) {
      view = { ruleType: row.type, className: row.className, viewName: row.ruleName, key, ruleSet: row.ruleSet, snapshot: before, writes: [], status: 'untouched' };
      run.views.unshift(view); // put back in the opposite order
    } else if (!view.wrote || ruleDifferences(view.wrote, before, false, view.ruleType).length) view.foreign = true;
    const was = { status: view.status, wrote: view.wrote };
    const write: GuardWrite = { key, updates, at: new Date().toISOString(), kind: 'setup' };
    view.writes.push(write);
    view.status = 'written';
    view.wrote = undefined;
    const forget = () => {
      view!.writes.pop(); view!.status = was.status; view!.wrote = was.wrote;
      if (first) run.views.splice(run.views.indexOf(view!), 1);
    };
    if (!saveRun(store, { ...run, reserve: before })) { forget(); stop('this device could not save how it was (storage full or blocked)'); }

    /** The rule as it is after the write: the branch's copy, once there is one. */
    const readAfter = async () => {
      const now = await viewRow(raw, row.className, row.ruleName, run.branch, row.type);
      const landed = now && inBranch(now.ruleSet) ? now.insKey : inBranch(row.ruleSet) ? key : '';
      return { landed, fields: landed ? await readFields(raw, landed) : undefined };
    };
    /** Keeps the read-back as the studio's own only when nobody else's save shows in it. */
    const adopt = ({ landed, fields }: { landed: string; fields?: Record<string, unknown> }) => {
      if (landed) view!.landedKey = landed;
      if (!fields) return;
      const others = ruleDifferences(before, fields, landed !== key, view!.ruleType)
        .filter(field => !(field in updates) && !PEGA_COMPUTED.has(field) && isEditableKey(row.type, field));
      if (others.length || !readsAsSent(updates, fields)) view!.foreign = true;
      view!.wrote = fields;
    };
    let answer: string;
    try { answer = await raw(name, args); }
    catch (error) {
      // Refused, or the answer was lost: only when Pega still has it as it was is the write forgotten.
      try {
        const now = await readAfter();
        const current = now.fields ?? await readFields(raw, key);
        if (!ruleDifferences(before, current, !!now.landed && now.landed !== key, view.ruleType).length) forget();
        else {
          adopt(now);
          // Refused or lost? Lists cannot be compared as sent, so a list alone does not prove it was our write.
          if (!Object.entries(updates).some(([field, value]) => !Array.isArray(value) && !PEGA_COMPUTED.has(field))) view.foreign = true;
        }
        saveRun(store, run);
      } catch { /* not known: it stays recorded, and Put back leaves it alone unless it reads as before */ }
      throw error;
    }
    write.done = true;
    adopt(await readAfter().catch(() => ({ landed: '', fields: undefined })));
    if (!saveRun(store, run)) throw new Error(`${row.ruleName} was changed, but this device could not save how it reads now (storage full), so Put back will leave it alone.`);
    return answer;
  };
}

/** What Put back would do, in one line. */
export function undoSummary(run: GuardRun): string {
  const made = run.created?.length ?? 0;
  const count = (value: number, what: string) => value ? `${value} rule${value === 1 ? '' : 's'} ${what}` : '';
  return [count(run.views.filter(changed).length, 'changed'), count(made, 'created')].filter(Boolean).join(', ');
}
