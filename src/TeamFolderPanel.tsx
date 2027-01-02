// My work → Team folder: share designs, case types and components through the team's own Git repository. The studio
// writes and reads files in one folder; Git itself (pull, commit, push) stays with the person. src/team-folder.ts.
import { useEffect, useState } from 'react';
import { Download, RefreshCw, Upload } from 'lucide-react';
import { DOCS_URL } from './HostedGate';
import { canGet, canSave, getFromTeamFolder, lookAtTeamFolder, saveToTeamFolder, startsTicked, stopListing, withScreens } from './team-folder';
import type { Direction, TeamAnswer, TeamChange, TeamRow } from './team-folder';
import type { TeamKind } from './team-folder-server';

const KIND: Record<TeamKind, string> = { design: 'Design', flow: 'Case type', component: 'Saved component', library: 'Component', kit: 'Kit' };
const SAYS: Record<TeamChange, string> = { same: 'The same', 'new-here': 'New here', 'changed-here': 'Changed here', 'gone-there': 'No longer in the folder', 'new-there': 'New from your team', 'changed-there': 'Changed by your team', 'gone-here': 'You deleted it here', both: 'Changed on both sides' };
const many = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
const AFTER = 'constellation-studio.team-folder.after';
/** What to say after the page loaded again (getting items reloads it). */
export function afterTeamFolder(): { text: string; error: boolean } | null {
  try { const said = sessionStorage.getItem(AFTER); sessionStorage.removeItem(AFTER); return said ? JSON.parse(said) as { text: string; error: boolean } : null; } catch { return null; }
}

export function TeamFolderPanel({ notify }: { notify: (text: string, error?: boolean) => void }) {
  const [answer, setAnswer] = useState<TeamAnswer | null>(null);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [choice, setChoice] = useState<Record<string, Direction>>({});
  const [busy, setBusy] = useState(false);
  const fail = (error: unknown) => notify(error instanceof Error ? error.message : String(error), true);
  /** `again`: after saving, what was ticked and decided about the other rows still holds. */
  async function look(again = false) {
    setBusy(true);
    try {
      const next = await lookAtTeamFolder();
      setAnswer(next);
      const earlier = new Map(again && answer?.state === 'on' ? answer.rows.map(row => [row.id, row.change]) : []);
      const list = next.state === 'on' ? next.rows : [], decided = Object.fromEntries(list.filter(row => again && row.change === 'both' && choice[row.id]).map(row => [row.id, choice[row.id]]));
      setChoice(decided);
      setTicked(new Set(list.filter(row => row.change === 'both' ? decided[row.id] : earlier.get(row.id) === row.change ? ticked.has(row.id) : startsTicked(row)).map(row => row.id)));
    } catch (error) { setAnswer({ state: 'problem', problem: error instanceof Error ? error.message : String(error) }); } finally { setBusy(false); }
  }
  useEffect(() => { void look(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const all = answer?.state === 'on' ? answer.rows : [], rows = all.filter(row => !row.quiet);
  const unusable = new Set(answer?.state === 'on' ? answer.problems.flatMap(problem => problem.blocks ?? []) : []);
  const out = withScreens(all, ticked, 'save', choice, unusable), back = withScreens(all, ticked, 'get', choice, unusable), missing = Math.max(out.missing, back.missing);
  async function save() {
    if (answer?.state !== 'on') return;
    setBusy(true);
    try {
      const { saved, refused } = await saveToTeamFolder(answer, out.ids);
      notify(refused.length ? `Saved ${saved}. Not saved: ${refused.map(item => `${item.name} (${item.reason})`).join(' ')}` : `Saved ${many(saved, 'item')} to the folder. Commit and push them with Git so your team gets them.`, refused.length > 0);
      await look(true);
    } catch (error) { fail(error); setBusy(false); }
  }
  async function get() {
    if (answer?.state !== 'on') return;
    setBusy(true);
    try {
      const { got, load, failed } = await getFromTeamFolder(answer, back.ids);
      const text = failed.length ? `Brought in ${got}. Not brought in: ${failed.map(item => `${item.name} (${item.reason})`).join(' ')}` : `Brought in ${many(got, 'item')} from your team.`;
      if (!load) { notify(text, failed.length > 0); await look(); return; }
      try { sessionStorage.setItem(AFTER, JSON.stringify({ text, error: failed.length > 0 })); } catch { /* the lists show it */ }
      window.location.reload();
    } catch (error) { fail(error); setBusy(false); }
  }
  const tick = (id: string, on: boolean) => setTicked(current => { const next = new Set(current); if (on) next.add(id); else next.delete(id); return next; });
  const list = (title: string, items: TeamRow[]) => items.length > 0 && <div className="team-list" role="group" aria-label={title}>
    <h4>{title}</h4>
    <ul>{items.map(row => <li key={row.id}>
      {row.change === 'both'
        ? <div className="team-both"><span>{row.name}<small>{KIND[row.kind]} · {SAYS.both}</small></span>
          <select aria-label={`${row.name}: which one to keep`} value={choice[row.id] ?? ''} disabled={busy} onChange={event => { const way = event.target.value as Direction | ''; setChoice(current => { const next = { ...current }; if (way) next[row.id] = way; else delete next[row.id]; return next; }); tick(row.id, !!way); }}>
            <option value="">Decide later</option><option value="save">Keep mine</option><option value="get">Take the team's</option>
          </select></div>
        : <label className="check-label"><input type="checkbox" disabled={busy} checked={ticked.has(row.id)} onChange={event => tick(row.id, event.target.checked)} /><span>{row.name}<small>{KIND[row.kind]} · {SAYS[row.change]}</small></span></label>}
      {(row.change === 'gone-here' || row.change === 'gone-there') && <button type="button" className="reset-size" disabled={busy} aria-label={`Stop listing ${row.name}`} title="Leaves both sides as they are. It is listed again when it changes." onClick={() => { if (answer?.state === 'on') { stopListing(answer.folder, row); void look(true); } }}>Stop listing</button>}
    </li>)}</ul>
  </div>;
  const waiting = [...new Set([...out.waiting, ...back.waiting])];
  const same = rows.filter(row => row.change === 'same').length, moving = rows.length - same;
  return <section className="backup-panel team-folder" aria-label="Team folder">
    <div className="layers-heading"><span>Team folder</span>{answer && answer.state !== 'off' && <button type="button" className="reset-size" disabled={busy} title="Reads the folder again, for example after a Git pull" onClick={() => void look()}><RefreshCw size={13} />Look again</button>}</div>
    {!answer && <p className="field-help">Loading…</p>}
    {answer?.state === 'off' && <p className="field-help">Share designs, case types and components through your team's Git repository. <a href={`${DOCS_URL}/sharing.html`} target="_blank" rel="noopener noreferrer">How to set it up</a></p>}
    {answer?.state === 'problem' && <p className="field-help" role="alert">{answer.problem}</p>}
    {answer?.state === 'on' && <>
      <p className="field-help"><code>{answer.folder}</code></p>
      {!moving && <p className="field-help" role="status">{same ? `Everything is the same on both sides (${many(same, 'item')}).` : 'Nothing to share yet.'}</p>}
      {list('To save for your team', rows.filter(canSave))}
      {list('To get from your team', rows.filter(canGet))}
      {list('To decide', rows.filter(row => row.change === 'both'))}
      {answer.problems.length > 0 && <div className="team-list" role="group" aria-label="Files that cannot be used"><h4>Files that cannot be used</h4><ul>{answer.problems.map(problem => <li key={problem.file}><span><code>{problem.file}</code><small>{problem.reason}</small></span></li>)}</ul></div>}
      {(out.added > 0 || back.added > 0) && <p className="field-help">A case type always travels with its screens: {many(out.added + back.added, 'more item')}.</p>}
      {missing > 0 && <p className="field-help">{missing === 1 ? 'One screen of a ticked case type is' : `${missing} screens of a ticked case type are`} neither here nor in the folder.</p>}
      {waiting.length > 0 && <p className="field-help" role="alert">Decide first about {waiting.join(', ')}: a ticked case type uses {waiting.length === 1 ? 'it' : 'them'}.</p>}
      {moving > 0 && <div className="work-file-actions">
        {rows.some(row => canSave(row) || row.change === 'both') && <button type="button" className="button secondary small" disabled={busy || !out.ids.length || out.waiting.length > 0} title="Writes the ticked items as files. Commit them with Git yourself." onClick={() => void save()}><Upload size={14} />Save {out.ids.length || ''} to the folder</button>}
        {rows.some(row => canGet(row) || row.change === 'both') && <button type="button" className="button secondary small" disabled={busy || !back.ids.length || back.waiting.length > 0} title="Backs up first. A design you had changed stays in its History. The studio loads again." onClick={() => void get()}><Download size={14} />Get {back.ids.length || ''} from the folder</button>}
      </div>}
    </>}
  </section>;
}
