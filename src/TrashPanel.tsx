// The open space's trash (Designs panel): designs, case flows and components deleted in the last 30 days.
// Restore brings one back (a name taken meanwhile gets "(restored)"); owners can delete for good.
import { useEffect, useState } from 'react';
import { Loader2, RotateCcw, Trash2 } from 'lucide-react';
import { cloud, friendlyError } from './cloud';
import { activeSpace, canEditSpace } from './scope';
import { subscribePulled, syncNow } from './sync';

type Trashed = { id: string; kind: keyof typeof KIND; name: string; deletedAt: string };
// Every item kind the database has (supabase/migrations: item_kind with 'library' and 'kit' added later).
const KIND = { design: 'Design', flow: 'Case flow', component: 'Component', library: 'Your component', kit: 'Design kit' } as const;
const daysLeft = (at: string) => Math.max(0, 30 - Math.floor((Date.now() - Date.parse(at)) / 86_400_000));

export function TrashPanel({ notify }: { notify: (text: string, error?: boolean) => void }) {
  const space = activeSpace();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Trashed[] | null>(null);
  const [busy, setBusy] = useState('');
  const [confirm, setConfirm] = useState('');
  async function load() {
    const supabase = cloud();
    if (!supabase || !space) return;
    const { data, error } = await supabase.from('items').select('id, kind, name, deleted_at').eq('team_id', space.space).not('deleted_at', 'is', null).order('deleted_at', { ascending: false });
    if (error) { notify(friendlyError(error), true); setItems([]); return; }
    setItems((data ?? []).map(row => ({ id: row.id, kind: row.kind, name: row.name, deletedAt: row.deleted_at })));
  }
  useEffect(() => { if (open) void load(); }, [open]);
  useEffect(() => subscribePulled(() => { if (open) void load(); }), [open]);
  if (!space) return null;

  async function act(item: Trashed, rpc: 'restore_item' | 'delete_item_forever') {
    setBusy(item.id);
    try {
      const { data, error } = await cloud()!.rpc(rpc, { item: item.id });
      if (error) throw error;
      if (rpc === 'restore_item') { await syncNow(); notify(`${KIND[item.kind]} "${data as string}" is back.`); }
      else notify(`"${item.name}" was deleted for good.`);
      setConfirm(''); await load();
    } catch (error) { notify(friendlyError(error), true); }
    finally { setBusy(''); }
  }
  return <details className="trash-panel" open={open} onToggle={event => setOpen((event.target as HTMLDetailsElement).open)}>
    <summary><Trash2 size={14} />Trash{items?.length ? <span>{items.length}</span> : null}</summary>
    <p className="field-help">Deleted designs, case flows and components stay here for 30 days.</p>
    {!items ? <p className="field-help"><Loader2 size={14} className="spin" /> Loading…</p>
      : !items.length ? <p className="field-help">The trash is empty.</p>
      : <ul className="trash-list">{items.map(item => <li key={item.id}>
        <div><strong>{item.name}</strong><small>{KIND[item.kind] ?? 'Item'} · {daysLeft(item.deletedAt)} days left</small></div>
        {canEditSpace() && (confirm === item.id
          ? <span className="design-confirm"><button className="danger" disabled={!!busy} onClick={() => void act(item, 'delete_item_forever')}>Delete for good</button><button onClick={() => setConfirm('')}>Keep</button></span>
          : <span className="design-actions">
            <button title="Restore" aria-label={`Restore ${item.name}`} disabled={!!busy} onClick={() => void act(item, 'restore_item')}>{busy === item.id ? <Loader2 size={14} className="spin" /> : <RotateCcw size={14} />}</button>
            {space.role === 'owner' && <button title="Delete for good" aria-label={`Delete ${item.name} for good`} className="danger" disabled={!!busy} onClick={() => setConfirm(item.id)}><Trash2 size={14} /></button>}
          </span>)}
      </li>)}</ul>}
  </details>;
}
