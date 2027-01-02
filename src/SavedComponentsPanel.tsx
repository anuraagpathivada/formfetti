// "Your components" in the Components panel: components saved from a selection or uploaded as a file, kept in the
// open space (src/saved-components.ts). Personal space: only you see them; team: the team's members; this device
// only: this browser. The database enforces who can see and change them (public.items, kind 'component').
import { useEffect, useRef, useState } from 'react';
import { Download, Package, Plus, Trash2, Upload } from 'lucide-react';
import type { StudioNode } from './studio';
import { deleteComponent, componentFile, importComponentFile, instantiate, listComponents, saveComponent } from './saved-components';
import type { SavedComponent } from './saved-components';
import { activeSpace, canEditSpace } from './scope';
import { subscribePulled } from './sync';

interface Props {
  selection: StudioNode[];
  query: string;
  /** On My work there is no canvas selection to save: that stays in the side panel. */
  full?: boolean;
  /** The side panel of the new layout shows only the latest few. */
  limit?: number;
  onInsert: (node: StudioNode, name: string) => void;
  notify: (text: string, error?: boolean) => void;
}

export function SavedComponentsPanel({ selection, query, limit, full = false, onInsert, notify }: Props) {
  const [items, setItems] = useState<SavedComponent[]>(listComponents);
  const [name, setName] = useState('');
  const [confirm, setConfirm] = useState('');
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => subscribePulled(() => setItems(listComponents())), []);
  const space = activeSpace();
  const editable = canEditSpace();
  const who = !space ? 'Saved in this browser only.' : space.personal ? 'Only you can see these.' : `Shared with the ${space.name} team only.`;
  const matching = items.filter(item => !query.trim() || item.name.toLowerCase().includes(query.trim().toLowerCase()));
  const shown = limit ? [...matching].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit) : matching;
  const canSave = editable && selection.length > 0;

  function save() {
    try {
      const saved = saveComponent(name || (selection.length === 1 ? selection[0].name : 'Group'), selection);
      setItems(listComponents()); setName('');
      notify(`Saved "${saved.name}" to your components. ${who}`);
    } catch (error) { notify(error instanceof Error ? error.message : String(error), true); }
  }
  async function upload(chosen?: File) {
    if (!chosen) return;
    try {
      if (chosen.size > 1_000_000) throw new Error('Choose a component file smaller than 1 MB.');
      const saved = importComponentFile(await chosen.text(), chosen.name.replace(/\.json$/i, ''));
      setItems(listComponents());
      notify(`Uploaded "${saved.name}". ${who}`);
    } catch (error) { notify(`Upload failed: ${error instanceof Error ? error.message : String(error)}`, true); }
  }
  function download(item: SavedComponent) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([componentFile(item)], { type: 'application/json' }));
    link.download = `${item.name.replace(/[^a-zA-Z0-9-]+/g, '-').toLowerCase() || 'component'}.component.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  if (query.trim() && !shown.length) return null;
  return <section className="catalogue-group saved-components" aria-label="Your components">
    <div className="section-eyebrow">Your components<span>{items.length}</span></div>
    <p className="field-help saved-who">{who}</p>
    {editable && !query.trim() && <div className="saved-actions">
      {!full && <form onSubmit={event => { event.preventDefault(); if (canSave) save(); }}>
        <input value={name} maxLength={120} aria-label="Component name" placeholder={selection.length ? `Name for ${selection.length === 1 ? `"${selection[0].name}"` : `${selection.length} components`}` : 'Name'} onChange={event => setName(event.target.value)} disabled={!selection.length} />
        <button className="button secondary small" type="submit" disabled={!canSave} title="Save the selected component(s) for reuse" aria-label="Save selection as a component"><Plus size={14} />Save</button>
      </form>}
      <button className="button ghost small" onClick={() => file.current?.click()} title="Upload a .component.json file"><Upload size={14} />Upload</button>
      <input ref={file} hidden type="file" accept=".json,application/json" aria-label="Upload component file" onChange={event => { void upload(event.target.files?.[0]); event.target.value = ''; }} />
    </div>}
    {!items.length && <p className="field-help">{full ? 'Select something on the canvas and save it under Add → Yours' : 'Select something on the canvas and save it here'} to reuse it in any design{space && !space.personal ? ' of this team' : ''}.</p>}
    <ul className="saved-list">{shown.map(item => <li key={item.id}>
      <button className="saved-insert" title="Click to add to the selected layout" onClick={() => onInsert(instantiate(item), item.name)}><Package size={16} /><span><strong>{item.name}</strong><small>{item.node.kind}{item.node.children.length ? ` · ${item.node.children.length} inside` : ''}</small></span></button>
      {confirm === item.id
        ? <span className="design-confirm"><button className="danger" onClick={() => { deleteComponent(item.id); setItems(listComponents()); setConfirm(''); notify(`Deleted "${item.name}"${space ? ' (in the trash for 30 days)' : ''}.`); }}>Delete</button><button autoFocus onClick={() => setConfirm('')}>Keep</button></span>
        : <span className="design-actions">
          <button title="Download as a file" aria-label={`Download ${item.name}`} onClick={() => download(item)}><Download size={14} /></button>
          {editable && <button title="Delete" aria-label={`Delete component ${item.name}`} className="danger" onClick={() => setConfirm(item.id)}><Trash2 size={14} /></button>}
        </span>}
    </li>)}</ul>
    {limit && query.trim() && matching.length > shown.length ? <p className="field-help">{shown.length} of {matching.length} shown.</p> : null}
  </section>;
}
