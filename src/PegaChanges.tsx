import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { applyChanges, changesFor, firstTicks, offeredChanges } from './pega-changes';
import type { PegaChange } from './pega-changes';
import { recordingUntouched } from './recording-origin';
import { loadStoredDesign } from './store';
import type { FlowStep } from './flow';
import type { Design } from './studio';

/** Pega changed a step after its redesign was made: what changed, which of it to take, and the redesign kept as it is. */
export function PegaChanges({ step, updated, take }: { step: FlowStep; updated: number; take: (design: Design | null) => string }) {
  const read = useMemo(() => {
    try {
      const before = loadStoredDesign(step.changedFrom!), after = loadStoredDesign(step.designId), redesign = loadStoredDesign(step.redesignId!);
      return { before, after, redesign, changes: changesFor(redesign, before, after), edited: step.changedFrom === step.redesignId || !recordingUntouched(step.changedFrom!, before) };
    } catch { return null; }
  }, [step.changedFrom, step.designId, step.redesignId, updated]);
  // An earlier recording that was, or may have been, edited by hand cannot tell those edits from Pega's changes: nothing
  // is ticked for you.
  const [ticked, setTicked] = useState<Set<string>>(() => read && !read.edited ? firstTicks(read.changes) : new Set());
  const [problem, setProblem] = useState('');
  const toggle = (change: PegaChange) => setTicked(current => {
    const next = new Set(current);
    if (next.has(change.id)) next.delete(change.id);
    else { next.add(change.id); change.instead?.forEach(item => next.delete(item.id)); }
    return next;
  });
  const shell = (body: ReactNode) => <fieldset className="fs-versions fs-changes"><legend>{step.changedFrom === step.redesignId ? 'Differs from Pega' : 'Changed in Pega'}</legend>{body}</fieldset>;
  if (!read) return shell(<><small>The earlier recording or the redesign cannot be read, so they cannot be compared. Check against Pega (Publish to Pega) still can.</small>
    <div className="fs-version-actions"><button type="button" className="button ghost small" onClick={() => take(null)}>OK</button></div></>);
  const { before, after, redesign, changes, edited } = read;
  if (!changes.some(change => change.kind !== 'order')) return shell(<><small>Your redesign needs nothing: {changes.length ? 'only the order of the fields changed in Pega, and yours is kept' : 'it already matches'}.</small>
    <div className="fs-version-actions"><button type="button" className="button ghost small" onClick={() => take(null)}>OK</button></div></>);
  const offered = offeredChanges(changes, ticked);
  const halves = new Set(changes.flatMap(change => change.instead ?? []).map(change => change.id));
  const result = applyChanges(redesign, before, after, ticked);
  return shell(<>
    <small>{edited ? 'The earlier recording may have been edited by hand, so some of these can be your own edits.' : 'Since the recording your redesign was made from.'}</small>
    <ul>{offered.map(change => <li key={change.id} className={halves.has(change.id) ? 'half' : ''}>
      {change.manual ? <span className="fs-change-note">{change.text}<small>{change.manual}</small></span>
        : <label className="check-label"><input type="checkbox" checked={ticked.has(change.id)} onChange={() => toggle(change)} /><span>{change.text}{change.own && <small>Your redesign has its own here.</small>}</span></label>}
    </li>)}</ul>
    {result.notes.map(note => <small key={note} role="status">{note}</small>)}
    <div className="fs-version-actions">
      <button type="button" className="button primary small" disabled={!result.done.length} onClick={() => setProblem(take(result.design))}>Take {result.done.length || ''} into a new version</button>
      <button type="button" className="button ghost small" title="The changes are not offered again" onClick={() => take(null)}>Leave my redesign as it is</button>
    </div>
    {problem && <small role="alert">{problem}</small>}
  </>);
}
