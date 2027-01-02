// The activity log panel (left rail → log button): everything the studio did with Pega, Set up, publishing and the AI,
// with Pega's own answers, newest first. Non-modal, so it can stay open while you work. Data: src/activity-log.ts.
import { useMemo, useState, useSyncExternalStore } from 'react';
import { CircleAlert, CircleCheck, Copy, Download, Info, TriangleAlert, X } from 'lucide-react';
import { AREA_LABELS, activityEntries, activityJsonLines, activityText, subscribeActivity } from './activity-log';
import { KEEP_DAYS } from './activity-store';
import type { ActivityArea, ActivityEntry, ActivityStatus } from './activity-log';

const STATUS_ICON: Record<ActivityStatus, typeof Info> = { ok: CircleCheck, info: Info, warning: TriangleAlert, error: CircleAlert };
const STATUS_LABEL: Record<ActivityStatus, string> = { ok: 'Done', info: 'Note', warning: 'Warning', error: 'Error' };
type Filter = 'all' | 'problems' | ActivityArea;

export const useActivity = () => useSyncExternalStore(subscribeActivity, activityEntries);

const time = (at: number) => {
  const date = new Date(at);
  const clock = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return date.toDateString() === new Date().toDateString() ? clock : `${date.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${clock}`;
};

/** `docked`: inside the new layout's dock, which has its own title and close button. */
export function ActivityLog({ close, notify, docked = false }: { close: () => void; notify: (text: string, error?: boolean) => void; docked?: boolean }) {
  const entries = useActivity();
  const [filter, setFilter] = useState<Filter>('all');
  const shown = useMemo(() => entries.filter(entry => filter === 'all' || (filter === 'problems' ? entry.status === 'warning' || entry.status === 'error' : entry.area === filter)).slice().reverse(), [entries, filter]);
  const problems = entries.filter(entry => entry.status === 'warning' || entry.status === 'error').length;
  const download = () => {
    // JSON lines: what log tools (Splunk, Elastic, Datadog…) read as they are; everything kept, not only the filter.
    const url = URL.createObjectURL(new Blob([activityJsonLines(entries)], { type: 'application/x-ndjson' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `constellation-studio-activity-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.jsonl`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const filters: [Filter, string][] = [['all', `All (${entries.length})`], ['problems', `Problems (${problems})`], ...(Object.keys(AREA_LABELS) as ActivityArea[]).map((area): [Filter, string] => [area, AREA_LABELS[area]])];
  const copy = async () => {
    try { await navigator.clipboard.writeText(activityText(shown.slice().reverse())); notify(`Copied ${shown.length} log entries.`); }
    catch { notify('This browser did not allow copying.', true); }
  };
  return (
    <aside className={`activity-panel${docked ? ' docked' : ''}`} aria-label="Activity log">
      {!docked && <header>
        <div><strong>Activity log</strong><small>What the studio did and what Pega and the AI answered. Kept on this device for {KEEP_DAYS} days; tokens, keys and server addresses are never kept.</small></div>
        <button className="icon-button" aria-label="Close the activity log" onClick={close}><X size={16} /></button>
      </header>}
      <div className="activity-filters" role="group" aria-label="Show">
        {filters.map(([id, label]) => <button key={id} className={filter === id ? 'active' : ''} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>)}
      </div>
      <ol className="activity-list">
        {shown.length ? shown.map(entry => <Row key={entry.id} entry={entry} />) : <li className="activity-empty">{filter === 'run' ? 'Nothing yet. Run in Pega, and each step of the running case shows up here as it happens.' : entries.length ? 'Nothing here for this filter.' : 'Nothing yet. Connect to Pega, publish, run Set up or ask the AI, and every step shows up here.'}</li>}
      </ol>
      <footer>
        <button className="button ghost small" onClick={copy} disabled={!shown.length}><Copy size={13} />Copy</button>
        <button className="button ghost small" onClick={download} disabled={!entries.length} title="Everything kept on this device, as JSON lines for a log tool"><Download size={13} />Download</button>
      </footer>
    </aside>
  );
}

function Row({ entry }: { entry: ActivityEntry }) {
  const Icon = STATUS_ICON[entry.status];
  const head = <><Icon size={14} className={`activity-status ${entry.status}`} aria-label={STATUS_LABEL[entry.status]} /><time>{time(entry.at)}</time><span className="activity-area">{AREA_LABELS[entry.area]}</span><span className="activity-title">{entry.title}</span>{entry.ms !== undefined && <small>{entry.ms < 1000 ? `${entry.ms} ms` : `${(entry.ms / 1000).toFixed(1)} s`}</small>}</>;
  return <li className={`activity-row ${entry.status}`}>{entry.detail ? <details open={entry.status === 'error'}><summary>{head}</summary><pre>{entry.detail}</pre></details> : <div className="activity-head">{head}</div>}</li>;
}
