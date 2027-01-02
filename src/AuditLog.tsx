// Account → Audit log: a team owner reads the space's entries, everyone reads their own account entries; both export
// as CSV or JSON. The database decides who may read what (audit_log in 20261121100000_audit_log.sql).
import { useCallback, useEffect, useState } from 'react';
import { Download, History, Loader2 } from 'lucide-react';
import { cloud, friendlyError } from './cloud';
import type { Space } from './cloud';
import { actionText, auditCsv, detailText } from './audit-log';
import type { AuditEntry } from './audit-log';

const PAGE = 100;

async function page(team: string | null, before: string | null): Promise<AuditEntry[]> {
  const supabase = cloud();
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('audit_log', { team, before, max_rows: PAGE });
  if (error) throw error;
  return (data ?? []) as AuditEntry[];
}

function save(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AuditLog({ space }: { space: Space | undefined }) {
  const owner = space?.role === 'owner';
  const [scope, setScope] = useState<'space' | 'me'>(owner ? 'space' : 'me');
  useEffect(() => { if (!owner) setScope('me'); }, [owner]);
  const team = scope === 'space' && owner && space ? space.id : null;
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);

  const load = useCallback(async (append: boolean) => {
    setBusy(append ? 'more' : 'load'); setError('');
    try {
      const next = await page(team, append && entries.length ? entries[entries.length - 1].at : null);
      setEntries(current => (append ? [...current, ...next] : next));
      setMore(next.length === PAGE);
    } catch (problem) { setError(friendlyError(problem)); }
    finally { setBusy(''); }
  }, [team, entries]);
  useEffect(() => { if (open) load(false); }, [open, team]); // eslint-disable-line react-hooks/exhaustive-deps

  async function exportAll(format: 'csv' | 'json') {
    setBusy(format); setError('');
    try {
      const all: AuditEntry[] = [];
      for (let before: string | null = null; all.length < 10_000;) {
        const next = await page(team, before);
        all.push(...next);
        if (next.length < PAGE) break;
        before = next[next.length - 1].at;
      }
      const name = `audit-log-${team ? (space?.name ?? 'space').replace(/[^\w-]+/g, '-').toLowerCase() : 'my-account'}-${new Date().toISOString().slice(0, 10)}`;
      if (format === 'csv') save(`${name}.csv`, 'text/csv;charset=utf-8', auditCsv(all));
      else save(`${name}.json`, 'application/json', JSON.stringify(all, null, 2));
    } catch (problem) { setError(friendlyError(problem)); }
    finally { setBusy(''); }
  }

  return <section className="account-audit">
    <h3><History size={15} aria-hidden="true" /> Audit log</h3>
    <p className="account-note">Who did what, recorded by the database: edits, publishes to Pega, team and role changes, approvals and sign-ins.
      Nobody can change or remove an entry. {owner ? 'As the owner you see everything in this space.' : 'You see your own account; the owner of a space sees its log.'}</p>
    {!open ? <button type="button" className="button secondary" onClick={() => setOpen(true)}>Show the audit log</button> : <>
      <div className="audit-tools">
        {owner && <div className="audit-scope" role="radiogroup" aria-label="Which log">
          <label><input type="radio" name="audit-scope" checked={scope === 'space'} onChange={() => setScope('space')} /> {space?.personal ? 'Personal space' : space?.name}</label>
          <label><input type="radio" name="audit-scope" checked={scope === 'me'} onChange={() => setScope('me')} /> My account</label>
        </div>}
        <button type="button" className="button secondary" disabled={!!busy} onClick={() => exportAll('csv')}>{busy === 'csv' ? <Loader2 size={14} className="spin" /> : <Download size={14} />}CSV</button>
        <button type="button" className="button secondary" disabled={!!busy} onClick={() => exportAll('json')}>{busy === 'json' ? <Loader2 size={14} className="spin" /> : <Download size={14} />}JSON</button>
      </div>
      {error && <p className="account-note pega-error" role="alert">{error}</p>}
      {busy === 'load' ? <p className="account-note"><Loader2 size={14} className="spin" /> Loading…</p>
        : !entries.length ? <p className="account-note">Nothing recorded yet.</p>
        : <div className="audit-table-wrap" tabIndex={0} aria-label="Audit log entries"><table className="audit-table">
          <thead><tr><th scope="col">When</th><th scope="col">Who</th><th scope="col">What</th><th scope="col">Details</th></tr></thead>
          <tbody>{entries.map(entry => <tr key={entry.id}>
            <td><time dateTime={entry.at}>{new Date(entry.at).toLocaleString()}</time></td>
            <td>{entry.actor_email ?? <small>Administrator or erased account</small>}</td>
            <td>{actionText(entry.action)} {entry.target_name && <b>{entry.target_name}</b>}</td>
            <td>{detailText(entry)}</td>
          </tr>)}</tbody>
        </table></div>}
      {more && <button type="button" className="button secondary" disabled={!!busy} onClick={() => load(true)}>{busy === 'more' ? <Loader2 size={14} className="spin" /> : null}Older entries</button>}
    </>}
  </section>;
}
