// "Your library" in the Components panel: your own components (template packages), their checks badge and review
// status, and the owner's approve / ask-for-changes actions (src/component-library.ts).
import { useEffect, useState } from 'react';
import { Check, Pencil, Plus, Puzzle, Trash2, Undo2 } from 'lucide-react';
import { approve, cloudLibrary, listLibrary, myRole, placeable, reject, removeEntry, statusOf, submit, subscribeLibrary } from './component-library';
import { approveInSpace, rejectInSpace } from './library-cloud';
import { syncedRevision } from './sync';
import type { LibraryEntry } from './component-library';
import type { CustomPackage } from './custom-components';
import { activeSpace } from './scope';
import { subscribePulled } from './sync';
import { refocus } from './Tips';

const badgeLabel = { pega: 'Pega + apps', apps: 'Apps only', 'needs-changes': 'Needs changes' } as const;
const statusLabel = { draft: 'Draft', submitted: 'Waiting for approval', approved: 'Approved', rejected: 'Changes requested' } as const;

interface Props {
  query: string;
  /** The side panel of the new layout: only the latest few, with Add; the rest is on My work. */
  limit?: number;
  colors: Record<string, string>;
  /** Bumped by the dialog after a save, so the list re-reads storage. */
  revision: number;
  onNew: () => void;
  onEdit: (pkg: CustomPackage) => void;
  onInsert: (pkg: CustomPackage, draft: boolean) => void;
  notify: (text: string, error?: boolean) => void;
}

export function LibraryPanel({ query, limit, colors, revision, onNew, onEdit, onInsert, notify }: Props) {
  const [entries, setEntries] = useState<LibraryEntry[]>(listLibrary);
  const [deleting, setDeleting] = useState('');
  const [asking, setAsking] = useState<{ id: string; note: string } | null>(null);
  useEffect(() => setEntries(listLibrary()), [revision]);
  useEffect(() => subscribePulled(() => setEntries(listLibrary())), []);
  useEffect(() => subscribeLibrary(() => setEntries(listLibrary())), []);
  const role = myRole();
  const space = activeSpace();
  const team = !!space && !space.personal;
  const matching = entries.filter(entry => !query.trim() || `${entry.draft.name} ${entry.draft.description}`.toLowerCase().includes(query.trim().toLowerCase()));
  const shown = limit ? [...matching].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit) : matching;
  const run = (action: () => void | Promise<void>, done: string) => {
    Promise.resolve().then(action).then(() => { setEntries(listLibrary()); notify(done); }, error => notify(error instanceof Error ? error.message : String(error), true));
  };
  // Signed in, the owner's decisions are made by the database (and the approved copy frozen there).
  const doApprove = (id: string) => cloudLibrary() ? approveInSpace(id) : void approve(id, colors);
  const doReject = (id: string, note: string) => cloudLibrary() ? rejectInSpace(id, note) : void reject(id, note);

  return <section className="catalogue-group your-library">
    <div className="section-eyebrow">Your library<span>{entries.length}</span></div>
    <p className="field-help">{team ? `Components for the ${space!.name} team: anyone can add one; the owner approves it once its checks pass.` : 'Your own components. Approve one once its checks pass to use it everywhere, including Pega.'}</p>
    {role !== 'viewer' && <button className="button secondary small library-new" onClick={onNew}><Plus size={14} />New component</button>}
    <ul className={`library-list${limit ? ' is-short' : ''}`}>
      {shown.map(entry => {
        const usable = placeable(entry);
        const draft = entry.draft;
        const status = statusOf(entry, cloudLibrary() ? syncedRevision(entry.id) : undefined);
        return <li key={entry.id} className="library-item">
          <div className="library-item-head">
            <Puzzle size={15} aria-hidden="true" />
            <strong>{draft.name}</strong>
            {draft.badge && <span className={`library-badge badge-${draft.badge}`}>{badgeLabel[draft.badge]}</span>}
          </div>
          {!limit && <small className="field-help">{statusLabel[status]}{entry.approved && status !== 'approved' ? ` · version ${entry.approved.version} in use` : ''}{draft.source === 'ai' ? ' · built with AI' : ''}</small>}
          {status === 'rejected' && entry.decision?.note && <small className="field-help library-note">“{entry.decision.note}”</small>}
          <div className="library-actions">
            {usable && <button className="button ghost small" onClick={() => onInsert(usable.pkg, usable.draft)} title={usable.draft ? 'Add the draft to this design (only you can, until it is approved)' : 'Add to this design'}><Plus size={13} />Add</button>}
            {role !== 'viewer' && (!limit || !usable) && <button className="button ghost small" onClick={() => onEdit(draft)}><Pencil size={13} />Edit</button>}
            {!limit && role !== 'viewer' && status === 'draft' && team && <button className="button ghost small" onClick={() => run(() => { submit(entry.id, colors); }, `Submitted “${draft.name}” for approval.`)}>Submit</button>}
            {!limit && role === 'owner' && (status === 'submitted' || (!team && status !== 'approved')) && <button className="button ghost small" onClick={() => run(() => doApprove(entry.id), `Approved “${draft.name}”. ${team ? 'The team can use it now.' : 'You can use it everywhere now.'}`)}><Check size={13} />Approve</button>}
            {!limit && role === 'owner' && team && status === 'submitted' && <button className="button ghost small" onClick={() => setAsking({ id: entry.id, note: '' })}><Undo2 size={13} />Ask for changes</button>}
            {!limit && role !== 'viewer' && (deleting === entry.id
              ? <span className="library-confirm" role="group" aria-label={`Delete ${draft.name}?`}><button type="button" className="button secondary small" autoFocus onClick={() => { setDeleting(''); refocus(`[data-bin="${CSS.escape(entry.id)}"]`); }}>Keep</button><button type="button" className="button danger small" title="Removes it from the library. Designs that use it keep their copy." onClick={event => { if (event.detail > 1) return; setDeleting(''); run(() => { removeEntry(entry.id); }, `Deleted “${draft.name}” from the library (designs keep their copy).`); }}>Delete</button></span>
              : <button type="button" className="button ghost small" title="Delete" data-bin={entry.id} aria-label={`Delete ${draft.name}`} onClick={() => setDeleting(entry.id)}><Trash2 size={13} /></button>)}
          </div>
          {asking?.id === entry.id && <form className="library-ask" onSubmit={event => { event.preventDefault(); run(() => doReject(entry.id, asking.note), `Sent “${draft.name}” back for changes.`); setAsking(null); }}>
            <input value={asking.note} onChange={event => setAsking({ ...asking, note: event.target.value })} placeholder="What needs to change?" aria-label="What needs to change" autoFocus />
            <button className="button secondary small" type="submit">Send</button>
          </form>}
        </li>;
      })}
    </ul>
    {!entries.length && <p className="field-help">No components yet: build one with AI, import an HTML or SVG file, or write it.</p>}
    {limit && query.trim() && matching.length > shown.length ? <p className="field-help">{shown.length} of {matching.length} shown.</p> : null}
  </section>;
}
