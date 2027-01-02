// Your component library: packages (src/custom-components.ts) kept in the open space, with the team rules agreed with
// the user: any developer adds a draft and may use it in their own designs; it can be
// submitted once its checks pass; only the space's owner approves it for the team; an approved version stays in use
// while a newer one is reviewed. On this device only, you are the owner and decisions stay in this browser.
// Signed in, drafts sync as items of kind 'library' and decisions come from the database (public.component_approvals,
// written only by the owner through approve_component / reject_component): the draft itself never says "approved".
import { checkCustom, parseCustom, sanitizeMarkup } from './custom-components.ts';
import type { CustomPackage } from './custom-components.ts';
import { activeSpace, localChanged, scopedKey, uniqueName } from './scope.ts';
import { SAMPLE_BLOCK, guardHold } from './redesign-guard.ts';

/** The owner's decision on a revision of the draft. */
export interface Decision { status: 'approved' | 'rejected'; revision: number; note?: string }
/** A library entry: the draft being worked on, the approved version in use (if any), the latest decision. */
export interface LibraryEntry { id: string; draft: CustomPackage; approved?: CustomPackage; decision?: Decision; updatedAt: number; author?: string }
const key = () => scopedKey('library.v1');

export type Role = 'owner' | 'developer' | 'viewer';
export const myRole = (): Role => activeSpace()?.role ?? 'owner';
/** Signed in to a space: decisions go through the database. */
export const cloudLibrary = () => !!activeSpace();

function parseEntry(value: unknown): LibraryEntry | null {
  try {
    const raw = value as LibraryEntry;
    const draft = parseCustom(raw.draft);
    const approved = raw.approved ? { ...parseCustom(raw.approved), status: 'approved' as const } : undefined;
    const decision = raw.decision && ['approved', 'rejected'].includes(raw.decision.status) && Number.isInteger(raw.decision.revision) ? { status: raw.decision.status, revision: raw.decision.revision, ...(typeof raw.decision.note === 'string' ? { note: raw.decision.note.slice(0, 1000) } : {}) } : undefined;
    return { id: draft.id, draft: { ...draft, status: draft.status === 'submitted' ? 'submitted' : 'draft' }, ...(approved ? { approved } : {}), ...(decision ? { decision } : {}), updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(), ...(typeof raw.author === 'string' ? { author: raw.author } : {}) };
  } catch { return null; }
}

export function listLibrary(): LibraryEntry[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key()) ?? '[]');
    return Array.isArray(value) ? value.map(parseEntry).filter((entry): entry is LibraryEntry => !!entry) : [];
  } catch { return []; }
}
/** Every list on screen follows a change made in another one (approved on My work, then added from the side panel). */
const listeners = new Set<() => void>();
export const subscribeLibrary = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
function write(entries: LibraryEntry[], quiet = false) {
  try { localStorage.setItem(key(), JSON.stringify(entries)); }
  catch (error) { throw new Error('Browser storage is full: the component could not be saved.', { cause: error }); }
  if (!quiet) localChanged();
  listeners.forEach(listener => listener());
}

/** What the panel shows: the decision on the current draft wins over the author's own status. */
export function statusOf(entry: LibraryEntry, revision?: number): CustomPackage['status'] {
  if (entry.decision && (revision === undefined || entry.decision.revision === revision)) return entry.decision.status;
  return entry.draft.status;
}

/** Saves a draft (new or changed). A changed draft goes back to "draft"; the approved version stays in use. */
export function saveDraft(pkg: CustomPackage, colors: Record<string, string>): LibraryEntry {
  if (myRole() === 'viewer') throw new Error('Viewers cannot add components.');
  const entries = listLibrary();
  const existing = entries.find(entry => entry.id === pkg.id);
  const names = entries.filter(entry => entry.id !== pkg.id).map(entry => entry.draft.name);
  const { badge } = checkCustom(pkg, colors);
  const draft: CustomPackage = { ...pkg, name: uniqueName(pkg.name, names), badge, status: 'draft', version: existing?.approved ? existing.approved.version + 1 : pkg.version };
  const entry: LibraryEntry = { id: pkg.id, draft, ...(existing?.approved ? { approved: existing.approved } : {}), updatedAt: Date.now(), author: existing?.author ?? activeSpace()?.user };
  write([entry, ...entries.filter(other => other.id !== pkg.id)]);
  return entry;
}

/** Submit for the owner: only when the studio checks pass (badge "Pega + apps"). */
export function submit(id: string, colors: Record<string, string>): LibraryEntry {
  return update(id, entry => {
    const { badge, checks } = checkCustom(entry.draft, colors);
    if (badge !== 'pega') throw new Error(`Fix the checks first: ${checks.filter(check => !check.ok && check.severity === 'error').map(check => check.message).join(' ')}`);
    return { ...entry, draft: { ...entry.draft, badge, status: 'submitted' }, decision: undefined };
  });
}

/** The owner's approval on this device (signed in, the database records it: see library-cloud.ts). */
export function approve(id: string, colors: Record<string, string>, note = ''): LibraryEntry {
  if (myRole() !== 'owner') throw new Error('Only the team owner can approve components.');
  return update(id, entry => {
    const { badge } = checkCustom(entry.draft, colors);
    if (badge !== 'pega') throw new Error('Its checks do not pass any more; ask for changes instead.');
    const approved: CustomPackage = { ...entry.draft, status: 'approved', badge, note };
    return { ...entry, approved, decision: { status: 'approved', revision: 0, ...(note ? { note } : {}) } };
  });
}

/** The owner sends it back with a note on this device; the approved version (if any) stays in use. */
export function reject(id: string, note: string): LibraryEntry {
  if (myRole() !== 'owner') throw new Error('Only the team owner can ask for changes.');
  if (!note.trim()) throw new Error('Say what needs to change.');
  return update(id, entry => ({ ...entry, decision: { status: 'rejected', revision: 0, note: note.trim().slice(0, 1000) } }));
}

export function removeEntry(id: string) {
  const entry = listLibrary().find(item => item.id === id);
  if (!entry) return;
  if (myRole() !== 'owner' && entry.author && entry.author !== activeSpace()?.user) throw new Error('Only its author or the owner can delete a component.');
  write(listLibrary().filter(item => item.id !== id));
}

function update(id: string, change: (entry: LibraryEntry) => LibraryEntry): LibraryEntry {
  const entries = listLibrary();
  const entry = entries.find(item => item.id === id);
  if (!entry) throw new Error('That component is not in this library any more.');
  const next = { ...change(entry), updatedAt: Date.now() };
  write(entries.map(item => item.id === id ? next : item));
  return next;
}

/** What a designer may place: the approved version, else (for its author only) the draft, marked as a draft. */
export function placeable(entry: LibraryEntry): { pkg: CustomPackage; draft: boolean } | null {
  if (entry.approved) return { pkg: entry.approved, draft: false };
  const mine = !entry.author || entry.author === activeSpace()?.user || !activeSpace();
  return mine ? { pkg: entry.draft, draft: true } : null;
}

// ---- Sync (src/sync.ts): only the draft travels as the item; decisions come from component_approvals -------------
export const libraryItems = () => listLibrary().map(entry => ({ id: entry.id, kind: 'library' as const, name: entry.draft.name, raw: JSON.stringify(entry.draft), summary: { badge: entry.draft.badge ?? '', status: entry.draft.status } }));
/** Drafts pulled from the space (teammates' work), keeping what this browser knows about their approvals. */
export function writePulledLibrary(rows: { id: string; data: unknown; created_by?: string | null }[]) {
  const entries = listLibrary();
  for (const row of rows) {
    try {
      const draft = { ...parseCustom(row.data), id: row.id };
      const at = entries.findIndex(entry => entry.id === row.id);
      // Outside a team space (the team folder) a decision belonged to the draft it replaces. In a space the database holds it.
      if (at >= 0) entries[at] = { ...entries[at], draft, updatedAt: Date.now(), ...(activeSpace() || JSON.stringify({ ...entries[at].draft, status: '' }) === JSON.stringify({ ...draft, status: '' }) ? {} : { decision: undefined }) };
      else entries.unshift({ id: row.id, draft, updatedAt: Date.now(), ...(row.created_by ? { author: row.created_by } : {}) });
    } catch { /* a package this studio version cannot read stays in the space untouched */ }
  }
  write(entries, true);
}
export const forgetLibrary = (id: string) => write(listLibrary().filter(entry => entry.id !== id), true);
export function renameLibrary(id: string, name: string) { write(listLibrary().map(entry => entry.id === id ? { ...entry, draft: { ...entry.draft, name } } : entry), true); }
export function copyLibrary(raw: string, id: string, name: string) { const draft = { ...parseCustom(JSON.parse(raw)), id, name, status: 'draft' as const }; write([{ id, draft, updatedAt: Date.now(), author: activeSpace()?.user }, ...listLibrary()], true); }

/** The database's decisions for this space (component_approvals rows), merged into the entries. */
export function mergeApprovals(rows: { item_id: string; approved_data: unknown; decision: string; decision_revision: number; note: string | null }[]) {
  const byId = new Map(rows.map(row => [row.item_id, row]));
  write(listLibrary().map(entry => {
    const row = byId.get(entry.id);
    if (!row) return { ...entry, approved: undefined, decision: undefined };
    let approved: CustomPackage | undefined;
    try { approved = row.approved_data ? { ...parseCustom(row.approved_data), id: entry.id, status: 'approved' } : undefined; } catch { approved = undefined; }
    return { ...entry, approved, decision: { status: row.decision === 'approved' ? 'approved' : 'rejected', revision: row.decision_revision, ...(row.note ? { note: row.note } : {}) } };
  }), true);
}

// ---- Trust: a design's own copy of a package never vouches for itself ------------------------------------------------
// A design file carries copies of the packages it uses (design.custom), including a status field. Anyone can write
// "approved" into a file, so that field is never believed: a package counts as approved only when this person's (or
// their team's) library holds an approved version with the same id, kind and exactly the same markup or code.
const sameSource = (a: CustomPackage, b: CustomPackage) => a.kind === b.kind && (a.kind === 'react' ? (a.code ?? '') === (b.code ?? '') : a.markup === b.markup || sanitizeMarkup(a.markup) === b.markup);
/** True when the library has an approved version of this package with exactly this markup or code. */
export function libraryApproved(pkg: CustomPackage | undefined): boolean {
  if (!pkg) return false;
  const approved = listLibrary().find(entry => entry.id === pkg.id)?.approved;
  return !!approved && sameSource(approved, pkg);
}
/** A design that comes from outside this person's own state (import, a teammate's sync, AI, saved components): every
 * embedded package starts as a draft, and is approved again only when the library vouches for exactly that source. */
export function distrustCustom<T extends { custom?: Record<string, CustomPackage> }>(design: T): T {
  if (!design.custom) return design;
  return { ...design, custom: Object.fromEntries(Object.entries(design.custom).map(([id, pkg]) => [id, { ...pkg, status: libraryApproved(pkg) ? 'approved' as const : 'draft' as const }])) };
}
/** Names of the React components in these designs whose code nobody approved in this library (export confirmation). */
export function unapprovedCode(designs: { custom?: Record<string, CustomPackage> }[]): string[] {
  return [...new Set(designs.flatMap(design => Object.values(design.custom ?? {})).filter(pkg => pkg.kind === 'react' && !libraryApproved(pkg)).map(pkg => pkg.name))];
}
/** The question asked before exporting designs that carry unapproved React code ('' when there is nothing to ask). */
export function unapprovedCodeQuestion(designs: { custom?: Record<string, CustomPackage> }[]): string {
  const names = unapprovedCode(designs);
  return names.length ? `This export contains code from this design file that nobody approved in your library: ${names.join(', ')}. The code goes into the export as it is. Export anyway?` : '';
}

export const SHELL_BLOCK = 'This design holds the app menu (App navigation), so it is an App shell: the exported app draws it, and Pega\'s portal has its own menu. To publish this design into Pega, remove the App navigation part (Layers).';
/** Why a design may not go into Pega because of your own components ('' when it may). Drafts never go into Pega;
 * in a team only the owner or a member the owner made Publisher publishes designs that contain your own components. */
export function publishBlock(design: { name?: string; origin?: 'ai-layout' | 'redesign'; sample?: true; root: { kind: string; custom?: { id: string }; children: unknown[] }; custom?: Record<string, CustomPackage> }, guard: { inRedesignRun?: boolean; linkedToStep?: boolean } = {}): string {
  // A redesigned step screen goes to Pega only through Redesign case type's guarded run, which always publishes it under
  // a fresh release (the redesign plan 3a rule 2; src/redesign-guard.ts).
  if (design.sample) return SAMPLE_BLOCK;
  if (!guard.inRedesignRun) { const hold = guardHold(design, guard.linkedToStep); if (hold) return hold; }
  const nodes: { kind: string; custom?: { id: string } }[] = [];
  const walk = (node: { kind: string; custom?: { id: string }; children: unknown[] }) => { nodes.push(node); (node.children as typeof node[]).forEach(walk); };
  walk(design.root);
  // An App shell is the exported app's frame; every route into Pega stops here (review 47f119c: an explicit Used for,
  // a shell picked as a step screen, batch publish, the redesign run and Export DX all call this).
  if (nodes.some(node => node.kind === 'appnav')) return SHELL_BLOCK;
  const used = nodes.filter(node => node.kind === 'custom');
  if (!used.length) return '';
  const drafts = [...new Set(used.map(node => node.custom ? design.custom?.[node.custom.id] : undefined).filter(pkg => !libraryApproved(pkg)).map(pkg => pkg?.name ?? 'a missing component'))];
  if (drafts.length) return `Not approved yet, so it cannot go into Pega: ${drafts.join(', ')}. Ask the owner to approve it, then update it in this design.`;
  const space = activeSpace();
  if (space && !space.personal && space.role !== 'owner' && !space.publisher) return 'Only the team owner, or a member the owner made Publisher, can publish designs that contain your own components.';
  return '';
}

/** The design's id for the online publisher when it carries its own components (it then reads the design's space itself). */
export function ownCodeItem(design: { custom?: Record<string, unknown> }, designId: string): string | undefined {
  return design.custom && Object.keys(design.custom).length ? designId : undefined;
}
