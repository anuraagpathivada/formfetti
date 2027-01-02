// My work → Your own copy (online studio): everything in the open space as one file, and back from such a file.
import { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { isEmptyFlow, loadFlows } from './flow';
import { noRoomFor } from './limits';
import { activeSpace, canEditSpace } from './scope';
import { addWorkFile, localItems, readWorkFile, workFile } from './sync';

const emptyCaseTypes = () => loadFlows().filter(isEmptyFlow).length;
const many = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
/** "5 designs and 1 case type": only what there is. */
const listed = (work: { designs: number; flows: number; components: number }) => {
  const parts = [work.designs && many(work.designs, 'design'), work.flows && many(work.flows, 'case type'), work.components && many(work.components, 'component')].filter(Boolean);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : String(parts[0] ?? 'nothing');
};

export function WorkFilePanel({ notify, onAdded }: { notify: (text: string, error?: boolean) => void; onAdded: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [found, setFound] = useState<ReturnType<typeof readWorkFile> | null>(null);
  const space = activeSpace()?.name ?? 'this space';
  function save() {
    if (!localItems().length) { notify(`There is nothing saved in ${space} yet.`); return; }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([workFile()], { type: 'application/json' }));
    link.download = `formfetti-${space.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    notify(`Downloaded everything in ${space}. Keep the file somewhere safe.`);
  }
  async function read(file: File | undefined) {
    if (!file) return;
    if (file.size > 60_000_000) { notify('This file is too large to be a copy of your work.', true); return; }
    try {
      const next = readWorkFile(await file.text());
      if (!next.designs && !next.flows && !next.components) { setFound(null); notify('Everything in this file is already here.'); return; }
      setFound(next);
    } catch (error) { notify(error instanceof Error ? error.message : String(error), true); }
  }
  function add() {
    if (!found) return;
    const problem = (found.designs ? noRoomFor('design', found.designs) : null) ?? (found.flows > emptyCaseTypes() ? noRoomFor('flow', found.flows - emptyCaseTypes()) : null);
    if (problem) { notify(problem, true); return; }
    // Cleared first: after a failure half way, a second click would add the same work again.
    setFound(null);
    try {
      const added = addWorkFile(found);
      onAdded();
      notify(`Added ${listed(added)}.`);
    } catch (error) { notify(error instanceof Error ? error.message : String(error), true); }
  }
  return <section className="backup-panel" aria-label="Your own copy">
    <div className="layers-heading"><span>Your own copy</span></div>
    <p className="field-help">Download everything in {space} as one file, now and then. The studio keeps no backup you can ask for.</p>
    <div className="work-file-actions">
      <button type="button" className="button secondary small" onClick={save}><Download size={14} />Download my work</button>
      {canEditSpace() && <button type="button" className="button ghost small" onClick={() => input.current?.click()}><Upload size={14} />Restore from a file</button>}
      <input ref={input} type="file" accept=".json,application/json" hidden aria-label="Choose a copy of your work" onChange={event => { void read(event.target.files?.[0]); event.target.value = ''; }} />
    </div>
    {found && <div className="work-file-found" role="group" aria-label="Restore from a file">
      <p className="field-help">Adds {listed(found)} as copies. Nothing here is replaced.{found.unreadable ? ` ${many(found.unreadable, 'item')} in the file cannot be read.` : ''}</p>
      <div className="work-file-actions"><button type="button" className="button primary small" onClick={add}>Add them</button><button type="button" className="button ghost small" onClick={() => setFound(null)}>Cancel</button></div>
    </div>}
  </section>;
}
