// The team folder (My work → Team folder): designs, case types and components as files in the team's own Git repository.
// The dev server reads and writes the files (src/team-folder-server.ts); this file decides, for every item, which side
// changed since the two last agreed, and brings files in through the same doors as a team space's sync (src/sync.ts
// writePulled): code from a file is never "approved", and a redesign mark never comes off.
import { backupNow } from './backup.ts';
import { parseCustom } from './custom-components.ts';
import { distrustCustom } from './component-library.ts';
import { parseKit } from './design-kits.ts';
import { parseFlow } from './flow.ts';
import type { CaseFlow } from './flow.ts';
import { parseSaved } from './saved-components.ts';
import { hashText } from './shared-text.ts';
import { readStoredJson, writeStoredJson } from './storage.ts';
import { commitVersion, loadStoredDesign } from './store.ts';
import { parseDesign } from './studio.ts';
import { localItems, writePulled } from './sync.ts';
import type { LocalItem } from './sync.ts';
import type { TeamFile, TeamKind, TeamProblem } from './team-folder-server.ts';

const HEADERS = { 'Content-Type': 'application/json', 'x-studio-team-folder': '1' };
const STATE_KEY = 'constellation-studio.team-folder.v1';
/** What both sides held when they last agreed, per item: the content's hash. "x:" before it = "Stop listing":
 *  the content of the one side that still had it. That is no agreement: once both sides have the item again, a person decides. */
export type TeamState = Record<string, string>;

/** What happened to an item since the two sides last agreed. */
export type TeamChange = 'same' | 'new-here' | 'changed-here' | 'gone-there' | 'new-there' | 'changed-there' | 'gone-here' | 'both';
export interface TeamRow { id: string; kind: TeamKind; name: string; change: TeamChange; file?: string; was: string; /** The content here and in the file when the two were compared ('' = not there). */ here: string; there: string; /** Deleted on one side, and the person asked not to hear of it. */ quiet?: true; /** Designs a case type uses; they travel with it. */ needs: string[] }
export interface TeamView { folder: string; rows: TeamRow[]; problems: TeamProblem[] }
export type TeamAnswer = { state: 'off' } | { state: 'problem'; problem: string } | ({ state: 'on' } & TeamView);

const sorted = (value: unknown): unknown => Array.isArray(value) ? value.map(sorted)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => [key, sorted(item)])) : value;
/** An item as it goes into a file: read as the studio reads it, without what belongs to one person or one moment (times,
 *  and whether code was approved: approving is each person's own decision). Throws when the studio cannot read it. */
export function shared(kind: TeamKind, value: unknown): Record<string, unknown> {
  const copy = structuredClone(value);
  if (kind === 'design') {
    const design = parseDesign(copy);
    return { ...design, ...(design.custom ? { custom: Object.fromEntries(Object.entries(design.custom).map(([id, pkg]) => [id, { ...pkg, status: 'draft' }])) } : {}) } as unknown as Record<string, unknown>;
  }
  const item: Record<string, unknown> = { ...(kind === 'flow' ? parseFlow(copy) : kind === 'component' ? parseSaved(copy) : kind === 'kit' ? parseKit(copy) : parseCustom(copy)) };
  delete item.updatedAt;
  if (kind === 'library' || kind === 'kit') item.status = 'draft';
  return item;
}
export const contentHash = (kind: TeamKind, data: Record<string, unknown>) => hashText(JSON.stringify(sorted({ kind, data })));

/** The designs a case type points at: its screens, redesigns, every version, and its own pages. */
export function designsOf(flow: CaseFlow): string[] {
  const ids = flow.stages.flatMap(stage => stage.steps.flatMap(step => [step.designId, step.redesignId, step.changedFrom, ...(step.versions ?? [])]));
  return [...new Set([...ids, ...Object.values(flow.pages ?? {})].filter((id): id is string => !!id))];
}

/** Pure: what happened to each item, from this browser's items, the folder's files and what both held last. */
export function compare(local: readonly Pick<LocalItem, 'id' | 'kind' | 'name' | 'raw'>[], files: readonly TeamFile[], state: TeamState, blocked: ReadonlySet<string> = new Set()): { rows: TeamRow[]; problems: TeamProblem[] } {
  const problems: TeamProblem[] = [], samples = new Set<string>();
  const keptOf = (id: string) => Object.hasOwn(state, id) ? state[id] : undefined;
  const mine = new Map<string, { kind: TeamKind; name: string; hash: string; needs: string[] }>();
  for (const item of local) {
    try {
      const data = shared(item.kind, JSON.parse(item.raw));
      if ((item.kind === 'design' || item.kind === 'flow') && data.sample === true) { samples.add(item.id); continue; } // the made-up sample is everyone's own
      mine.set(item.id, { kind: item.kind, name: item.name, hash: contentHash(item.kind, data), needs: item.kind === 'flow' ? designsOf(data as unknown as CaseFlow) : [] });
    } catch { /* not readable here either: nothing to share */ }
  }
  const rows: TeamRow[] = [];
  const seen = new Set<string>();
  for (const file of files) {
    seen.add(file.id);
    if (samples.has(file.id)) { problems.push({ file: file.file, reason: 'You have this as a made-up sample. Delete the sample to get your team’s.' }); continue; }
    const here = mine.get(file.id);
    let hash: string, needs: string[] = [];
    try {
      const data = shared(file.kind, file.data);
      hash = contentHash(file.kind, data);
      if (file.kind === 'flow') needs = designsOf(data as unknown as CaseFlow);
    } catch { problems.push({ file: file.file, reason: 'This studio cannot read what is in this file. Is your studio older than your teammate’s?' }); continue; }
    if (here && here.kind !== file.kind) { problems.push({ file: file.file, reason: 'Another item here already has this ID.' }); continue; }
    const kept = keptOf(file.id), last = kept?.startsWith('x:') ? undefined : kept;
    const change: TeamChange = !here ? (kept ? 'gone-here' : 'new-there')
      : here.hash === hash ? 'same'
        : last === hash ? 'changed-here' : last === here.hash ? 'changed-there' : 'both';
    rows.push({ id: file.id, kind: file.kind, name: here?.name ?? file.name, change, file: file.file, was: file.sha, here: here?.hash ?? '', there: hash, ...(change === 'gone-here' && kept === `x:${hash}` ? { quiet: true as const } : {}), needs: [...new Set([...(here?.needs ?? []), ...needs])] });
  }
  for (const [id, item] of mine) if (!seen.has(id) && !blocked.has(id)) rows.push({ id, kind: item.kind, name: item.name, change: keptOf(id) ? 'gone-there' : 'new-here', was: '', here: item.hash, there: '', ...(keptOf(id) === `x:${item.hash}` ? { quiet: true as const } : {}), needs: item.needs });
  return { rows, problems };
}

export type Direction = 'save' | 'get';
/** Which way an item can go by itself. 'both' goes either way, once a person has chosen. */
export const canSave = (row: TeamRow) => row.change === 'new-here' || row.change === 'changed-here' || row.change === 'gone-there';
export const canGet = (row: TeamRow) => row.change === 'new-there' || row.change === 'changed-there' || row.change === 'gone-here';
/** Ticked from the start: plain changes. Something one side deleted is only offered. */
export const startsTicked = (row: TeamRow) => row.change !== 'gone-there' && row.change !== 'gone-here';

/** The ticked items with the designs their case types need. `waiting`: needed designs that changed on both sides and have
 *  no choice yet, so the case type would arrive without them or with the wrong ones. */
export function withScreens(rows: readonly TeamRow[], ticked: ReadonlySet<string>, way: Direction, choice: Readonly<Record<string, Direction>>, unusable: ReadonlySet<string> = new Set()): { ids: string[]; added: number; waiting: string[]; /** Screens that are on neither side. */ missing: number } {
  const byId = new Map(rows.map(row => [row.id, row]));
  const goes = (row: TeamRow) => (way === 'save' ? canSave(row) : canGet(row)) || (row.change === 'both' && choice[row.id] === way);
  const ids = new Set(rows.filter(row => ticked.has(row.id) && goes(row)).map(row => row.id));
  const before = ids.size, waiting: string[] = [], missing = new Set<string>();
  for (const id of [...ids]) for (const need of byId.get(id)!.needs) {
    const row = byId.get(need);
    if (!row) { if (!unusable.has(need)) missing.add(need); continue; }
    if (goes(row)) ids.add(need); else if (row.change === 'both' && !choice[need]) waiting.push(row.name);
  }
  return { ids: [...ids], added: ids.size - before, waiting: [...new Set(waiting)], missing: missing.size };
}

interface Kept { folder: string; items: TeamState }
const keptState = (folder: string): TeamState => { const kept = readStoredJson<Kept | null>(STATE_KEY, null); return kept && kept.folder === folder && kept.items && typeof kept.items === 'object' ? kept.items : {}; };
/** Not remembered (storage full) is safe: a later difference is then "changed on both sides", which a person decides. */
const keep = (folder: string, items: TeamState) => { try { writeStoredJson(STATE_KEY, { folder, items } satisfies Kept); } catch { /* see above */ } };
/** "Stop listing" something deleted on one side, until it changes again. */
export const stopListing = (folder: string, row: TeamRow) => keep(folder, { ...keptState(folder), [row.id]: `x:${row.change === 'gone-here' ? row.there : row.here}` });

type Read = { state: 'off' } | { state: 'problem'; problem: string } | { state: 'on'; folder: string; items: TeamFile[]; problems: TeamProblem[] };
async function read(): Promise<Read> {
  const response = await fetch('/team-folder', { headers: HEADERS });
  const body = await response.json().catch(() => ({})) as Read & { error?: string };
  if (!response.ok) throw new Error(body.error ?? `The team folder could not be read (${response.status}).`);
  return body;
}
/** The folder next to what is here. Items that agree are remembered as agreed. */
export async function lookAtTeamFolder(): Promise<TeamAnswer> {
  const answer = await read();
  if (answer.state !== 'on') return answer;
  const state = keptState(answer.folder);
  const { rows, problems } = compare(localItems(), answer.items, state, new Set(answer.problems.flatMap(problem => problem.blocks ?? [])));
  const agreed = Object.fromEntries(rows.filter(row => row.change === 'same').map(row => [row.id, row.there]));
  if (Object.entries(agreed).some(([id, hash]) => state[id] !== hash)) keep(answer.folder, { ...state, ...agreed });
  return { state: 'on', folder: answer.folder, rows, problems: [...answer.problems, ...problems] };
}

/** Writes the items into the folder. Nothing is written over that changed after `view` was read. */
export async function saveToTeamFolder(view: TeamView, ids: readonly string[]): Promise<{ saved: number; refused: { name: string; reason: string }[] }> {
  const wanted = new Set(ids), rows = new Map(view.rows.map(row => [row.id, row]));
  const items = localItems().filter(item => wanted.has(item.id)).map(item => ({ id: item.id, kind: item.kind, name: item.name.slice(0, 200), data: shared(item.kind, JSON.parse(item.raw)), was: rows.get(item.id)?.was ?? '' }));
  const response = await fetch('/team-folder', { method: 'POST', headers: HEADERS, body: JSON.stringify({ items }) });
  const body = await response.json().catch(() => ({})) as { saved?: string[]; refused?: { name: string; reason: string }[]; error?: string };
  if (!response.ok || !body.saved) throw new Error(body.error ?? `Nothing was saved (${response.status}).`);
  const done = new Set(body.saved);
  keep(view.folder, { ...keptState(view.folder), ...Object.fromEntries(items.filter(item => done.has(item.id)).map(item => [item.id, contentHash(item.kind, item.data)])) });
  return { saved: body.saved.length, refused: body.refused ?? [] };
}

/** Brings files in. A backup first; a design the person had changed stays in its History. `load`: something was written, so
 *  the page must be loaded again, whatever else happened: an open design would write its older copy back. */
export async function getFromTeamFolder(view: TeamView, ids: readonly string[], backup: () => Promise<unknown> = () => backupNow(true)): Promise<{ got: number; load: boolean; failed: { name: string; reason: string }[] }> {
  const wanted = new Set(ids), rows = new Map(view.rows.map(row => [row.id, row]));
  const answer = await read();
  if (answer.state !== 'on' || answer.folder !== view.folder) throw new Error('The team folder changed. Look again.');
  await backup().catch(error => { throw new Error(`Nothing was brought in: what is here now could not be backed up first. ${error instanceof Error ? error.message : String(error)}`); });
  const before = new Map(localItems().map(item => [item.id, item]));
  const hashOf = (item: LocalItem | undefined) => { try { return item ? contentHash(item.kind, shared(item.kind, JSON.parse(item.raw))) : ''; } catch { return ''; } };
  const failed: { name: string; reason: string }[] = [], take: { file: TeamFile; data: Record<string, unknown> }[] = [];
  for (const id of wanted) {
    const file = answer.items.find(item => item.id === id), row = rows.get(id);
    if (!file || file.sha !== row?.was) { failed.push({ name: row?.name ?? id, reason: 'The file changed while this window was open. Look again, then decide.' }); continue; }
    if (hashOf(before.get(id)) !== row.here) { failed.push({ name: row.name, reason: 'It changed here while this window was open. Look again, then decide.' }); continue; }
    try { take.push({ file, data: shared(file.kind, file.data) }); } catch { failed.push({ name: file.name, reason: 'This studio cannot read this file.' }); }
  }
  const ready = take.filter(({ file }) => {
    // Not changed here since both sides agreed: the older content is in Git, and History has little room.
    if (file.kind !== 'design' || rows.get(file.id)?.change !== 'both') return true;
    try { commitVersion(file.id, loadStoredDesign(file.id), 'Before the version from the team folder'); return true; }
    catch (error) { failed.push({ name: file.name, reason: error instanceof Error ? error.message : 'Your own version could not be kept.' }); return false; }
  });
  if (!ready.length) return { got: 0, load: false, failed };
  const now = new Date().toISOString();
  // Full storage can stop this halfway: what did arrive is read back below.
  try { writePulled(ready.map(({ file, data }) => ({ id: file.id, kind: file.kind, name: file.name, data: file.kind === 'design' ? distrustCustom(data as never) : { ...data, id: file.id, updatedAt: Date.parse(now) }, revision: 0, updated_at: now })) as unknown as Parameters<typeof writePulled>[0]); } catch { /* said per item below */ }
  // Read back: what storage did not take is said, and is not remembered as agreed.
  const after = new Map(localItems().map(item => [item.id, item]));
  const agreed: TeamState = {};
  for (const { file, data } of ready) {
    const hash = contentHash(file.kind, data), got = hashOf(after.get(file.id));
    // Not there, or still the old content: remembered as agreed, the next save would put the old one over the team's.
    if (!got || (got !== hash && got === hashOf(before.get(file.id)))) failed.push({ name: file.name, reason: 'It could not be kept in this browser. Is its storage full?' });
    // A mark or a hold kept from this device makes the two differ: it is then shown as changed here.
    else agreed[file.id] = hash;
  }
  keep(view.folder, { ...keptState(view.folder), ...agreed });
  return { got: Object.keys(agreed).length, load: true, failed };
}
