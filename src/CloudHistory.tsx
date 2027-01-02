// Version history of an item in a space (supabase/migrations/…_versions.sql): every change is recorded by the
// database (one automatic version per person per 10 minutes of work) plus named versions. Restoring opens the
// version as a normal, undoable edit (onRestore), so the restore itself becomes the newest version.
import { useCallback, useEffect, useState } from 'react';
import { GitCommitHorizontal, Loader2, RotateCcw, Trash2 } from 'lucide-react';
import { cloud, currentSession, friendlyError } from './cloud';
import { canEditSpace } from './scope';
import { syncNow } from './sync';

export interface CloudVersion { id: string; revision: number; name: string; message: string | null; named: boolean; createdAt: string; updatedAt: string; by: string; mine: boolean }

export async function listItemVersions(item: string): Promise<CloudVersion[]> {
  const supabase = cloud();
  if (!supabase) return [];
  const { data, error } = await supabase.from('item_versions').select('id, revision, name, message, named, created_at, updated_at, created_by, profiles(email, display_name)').eq('item_id', item).order('updated_at', { ascending: false }).limit(200);
  if (error) throw new Error(friendlyError(error));
  const me = currentSession()?.user.id;
  return (data as unknown as { id: string; revision: number; name: string; message: string | null; named: boolean; created_at: string; updated_at: string; created_by: string | null; profiles: { email: string; display_name: string | null } | null }[])
    .map(row => ({ id: row.id, revision: row.revision, name: row.name, message: row.message, named: row.named, createdAt: row.created_at, updatedAt: row.updated_at, by: row.profiles?.display_name || row.profiles?.email || 'Someone', mine: row.created_by === me }));
}
export async function versionData(version: string): Promise<unknown> {
  const supabase = cloud();
  if (!supabase) throw new Error('Not signed in.');
  const { data, error } = await supabase.from('item_versions').select('data').eq('id', version).single();
  if (error) throw new Error(friendlyError(error));
  return (data as { data: unknown }).data;
}

const when = (at: string) => new Date(at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

/** History list for one item. `what` is the kind in words ("design", "case flow"). */
export function CloudHistory({ item, what, onRestore, notify }: { item: string; what: string; onRestore: (data: unknown, label: string) => boolean; notify: (text: string, error?: boolean) => void }) {
  const [versions, setVersions] = useState<CloudVersion[] | null>(null);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const canEdit = canEditSpace();
  const latest = Math.max(0, ...(versions ?? []).map(version => version.revision));
  const refresh = useCallback(async () => {
    try { await syncNow(); setVersions(await listItemVersions(item)); setError(''); }
    catch (failure) { setError(friendlyError(failure)); setVersions([]); }
  }, [item]);
  useEffect(() => { void refresh(); }, [refresh]);

  async function saveNamed() {
    setBusy('name');
    try {
      await syncNow();
      const { error: rpcError } = await cloud()!.rpc('name_version', { item, label });
      if (rpcError) throw rpcError;
      setLabel(''); notify('Version saved.'); await refresh();
    } catch (failure) { notify(/not found/i.test(friendlyError(failure)) ? `This ${what} has not reached the space yet. Try again in a moment.` : friendlyError(failure), true); }
    finally { setBusy(''); }
  }
  async function restore(version: CloudVersion) {
    setBusy(version.id);
    try {
      const data = await versionData(version.id);
      const label = version.named ? `"${version.message}"` : `the version of ${when(version.updatedAt)}`;
      if (onRestore(data, label)) notify(`Restored ${label}. Use Undo to go back; the restore is kept in the history too.`);
    } catch (failure) { notify(friendlyError(failure), true); }
    finally { setBusy(''); }
  }
  async function remove(version: CloudVersion) {
    setBusy(version.id);
    try { const { error: rpcError } = await cloud()!.rpc('delete_version', { version: version.id }); if (rpcError) throw rpcError; await refresh(); }
    catch (failure) { notify(friendlyError(failure), true); }
    finally { setBusy(''); }
  }

  return <div className="versions">
    {canEdit && <form className="version-commit" onSubmit={event => { event.preventDefault(); if (label.trim()) void saveNamed(); }}>
      <input value={label} maxLength={200} placeholder="Name this version, e.g. Before review" aria-label="Version name" onChange={event => setLabel(event.target.value)} />
      <button className="button primary" type="submit" disabled={!label.trim() || busy === 'name'}>{busy === 'name' ? <Loader2 size={16} className="spin" /> : <GitCommitHorizontal size={16} />}Save version</button>
    </form>}
    <p className="field-help">Every change is kept: the space records one version per person for each 10 minutes of work, plus the versions you name. Restoring opens a version as a normal edit, so you can undo it.</p>
    {error && <p className="account-error" role="alert">{error}</p>}
    {!versions ? <p className="field-help"><Loader2 size={14} className="spin" /> Loading history…</p>
      : !versions.length ? <p className="field-help">No versions yet: this {what} has not reached the space.</p>
      : <ol className="version-list">{versions.map(version => { const current = !version.named && version.revision === latest; return <li key={version.id} className={version.named ? 'named' : ''}>
        <span className="version-dot" />
        <div><strong>{version.named ? version.message : current ? 'Current version' : 'Automatic version'}</strong>
          <small>{when(version.updatedAt)} · {version.mine ? 'you' : version.by} · revision {version.revision}{version.named ? ' · named' : ''}</small></div>
        <span className="version-actions">
          {canEdit && !current && <button className="button secondary" disabled={!!busy} onClick={() => void restore(version)}>{busy === version.id ? <Loader2 size={14} className="spin" /> : <RotateCcw size={14} />}Restore</button>}
          {version.named && canEdit && <button className="icon-button" title="Delete this named version" aria-label={`Delete version ${version.message}`} disabled={!!busy} onClick={() => void remove(version)}><Trash2 size={14} /></button>}
        </span>
      </li>; })}</ol>}
  </div>;
}
