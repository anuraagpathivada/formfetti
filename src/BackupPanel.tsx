// Designs → Backups: snapshots of the studio saved on this computer (.studio-backups/), with restore.
import { useEffect, useState } from 'react';
import { History, Save } from 'lucide-react';
import { backupNow, listBackups, restoreBackup } from './backup';
import type { BackupInfo } from './backup';
import { refocus } from './Tips';

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function BackupPanel({ notify }: { notify: (text: string, error?: boolean) => void }) {
  const [backups, setBackups] = useState<BackupInfo[] | null>(null);
  const [confirm, setConfirm] = useState('');
  const refresh = () => listBackups().then(setBackups).catch(() => setBackups([]));
  useEffect(() => { refresh(); }, []);
  async function save() {
    try { const file = await backupNow(true); notify(file ? 'Backed up all designs, flows and settings to this computer.' : 'Nothing to back up yet.'); refresh(); }
    catch (error) { notify(error instanceof Error ? error.message : String(error), true); }
  }
  async function restore(file: string) {
    setConfirm('');
    try {
      await backupNow(true).catch(error => { throw new Error(`Nothing was restored: what is here now could not be backed up first. ${error instanceof Error ? error.message : String(error)}`); });
      const count = await restoreBackup(file);
      notify(`Restored ${count} items. Reloading…`);
      setTimeout(() => window.location.reload(), 600);
    } catch (error) { notify(error instanceof Error ? error.message : String(error), true); }
  }
  return <section className="backup-panel" aria-label="Backups">
    <div className="layers-heading"><span>Backups</span><button className="reset-size" title="Saves a copy of everything on this computer now" onClick={save}><Save size={13} />Back up now</button></div>
    <p className="field-help">Designs live in this browser. The studio also copies them (with flows and settings, never secrets) to <code>.studio-backups</code> in the project every few minutes, so clearing browser data does not lose your work.</p>
    {backups === null ? <p className="field-help">Loading…</p> : !backups.length ? <p className="field-help">No backups yet.</p> :
      <ul className="backup-list">{backups.slice(0, 8).map(backup => <li key={backup.file}>
        <History size={14} /><span>{when(backup.at)}<small>{backup.designs} design{backup.designs === 1 ? '' : 's'}</small></span>
        {/* Cancel has the focus and the place of Restore: a double click or a held Enter never replaces anything. */}
        {confirm === backup.file
          ? <span className="backup-confirm" role="group" aria-label="Go back to this backup?"><button type="button" className="reset-size danger" title="Puts this backup's designs, case types and settings back over the ones here. Newer designs stay. What is here now is backed up first." onClick={event => { if (event.detail < 2) void restore(backup.file); }}>Go back to it</button><button type="button" className="reset-size" autoFocus onClick={() => { setConfirm(''); refocus(`[data-restore="${CSS.escape(backup.file)}"]`); }}>Cancel</button></span>
          : <button type="button" className="reset-size" data-restore={backup.file} title="Goes back to this backup. Asks first." onClick={() => setConfirm(backup.file)}>Restore</button>}
      </li>)}</ul>}
  </section>;
}
