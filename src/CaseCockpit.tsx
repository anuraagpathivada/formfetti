// The Case cockpit (Case flows → App pages → Case page, layout Cockpit): the exported app's case page, and its preview
// in the studio with sample data. Data and wording rules live in cockpit.ts (unit-tested); this file only draws them.
// Ships unchanged as src/CaseCockpit.tsx of an exported app (src/runtime/studio-cockpit-source.ts).
import { Fragment, useState } from 'react';
import type { DragEvent } from 'react';
import { caseTitle, foldedCount, headerFields, historyDays, humanise, peopleOf, progressText, propertyName, statusOf, stageTrack, titleProperty, valueAt, valueText } from './cockpit';
import type { CockpitSettings, Tone } from './cockpit';

type Row = Record<string, unknown>;
export interface CockpitData { info: Row & { content?: Row; assignments?: Row[] }; history: Row[]; pulse: Row[]; attachments: Row[] }
export interface CockpitProps extends CockpitData {
  settings?: CockpitSettings;
  /** A date-time as the reader sees it (the app: Pega's time zone). */
  when: (iso: string) => string;
  /** The time zone days are counted in (the app: the signed-in user's Pega time zone); missing = the browser's. */
  timeZone?: string;
  onOpen?: (assignmentID: string) => void;
  /** The signed-in operator's ID: Continue only for their own task; someone else's says who has it (D_OperatorID). */
  me?: string;
  onPost?: (message: string) => Promise<void>;
  onUpload?: (files: File[]) => Promise<void>;
  /** Shown beside the case already (the App shell's right pane has Attachments or Pulse): the cockpit leaves its own
   *  card out instead of showing the case's files or messages twice. */
  inPane?: { attachments?: boolean; pulse?: boolean };
}

const Icon = ({ tone }: { tone: Tone | 'check' }) => {
  const path = tone === 'done' || tone === 'check' ? 'M5 12.5l4.5 4.5L19 7.5' : tone === 'stopped' ? 'M7 7l10 10M17 7L7 17' : tone === 'pending' ? 'M12 7v5l3 2' : 'M12 8v4m0 4h.01';
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {tone === 'pending' || tone === 'open' || tone === 'new' ? <circle cx="12" cy="12" r="9" /> : null}<path d={path} /></svg>;
};

const initials = (name: string) => name.split(/[\s.@_-]+/).filter(Boolean).slice(0, 2).map(part => part[0]!.toUpperCase()).join('') || '?';
/** The day heading of a date-time in that time zone: Today, Yesterday, else "Mon 21 Dec" (with the year when not this year). */
function dayHeading(iso: string, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const zone = (options: Intl.DateTimeFormatOptions) => { try { return { ...options, timeZone }; } catch { return options; } };
  const key = (value: Date) => { try { return value.toLocaleDateString('en-CA', zone({})); } catch { return value.toLocaleDateString('en-CA'); } };
  const now = new Date();
  if (key(date) === key(now)) return 'Today';
  if (key(date) === key(new Date(now.getTime() - 86_400_000))) return 'Yesterday';
  const sameYear = key(date).slice(0, 4) === key(now).slice(0, 4);
  try { return date.toLocaleDateString(undefined, zone({ weekday: 'short', day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric' })); }
  catch { return date.toLocaleDateString(); }
}

export default function CaseCockpit({ info, history, pulse, attachments, settings, when, timeZone, onOpen, me, onPost, onUpload, inPane }: CockpitProps) {
  const [everything, setEverything] = useState(false);
  const [note, setNote] = useState('');
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState('');
  const [postError, setPostError] = useState('');
  const content = (info.content ?? {}) as Row;
  const status = statusOf(info.status);
  const title = caseTitle(info, settings);
  const caseID = String(info.businessID ?? info.ID ?? '');
  const people = peopleOf(history);
  const fields = headerFields(content, settings);
  const stageNames = (Array.isArray(info.stages) ? info.stages as Row[] : []).map(stage => String(stage.name ?? '')).filter(Boolean);
  const track = stageTrack(info, history);
  const assignments = (info.assignments ?? []) as Row[];
  const performable = assignments.filter(item => item.canPerform !== false && item.canPerform !== 'false');
  // Whose a task is (Pega's assigneeInfo): a work queue's or another person's is not "Continue" (live M-17007: the
  // manager saw Continue on the adjuster's step). No operator or no assignee sent: as before.
  const assignee = (item: Row) => (item.assigneeInfo && typeof item.assigneeInfo === 'object' ? item.assigneeInfo : {}) as Row;
  const isMine = (item: Row) => !me || !assignee(item).ID || (assignee(item).type !== 'workbasket' && String(assignee(item).ID).toLowerCase() === me.toLowerCase());
  const mine = performable.filter(isMine);
  const days = historyDays(history, iso => dayHeading(iso, timeZone), everything, stageNames);
  const folded = foldedCount(history);
  const shown = new Set([...fields.map(field => field.property.split('.')[0]), (propertyName(settings?.title ?? '') || titleProperty(content, undefined)).split('.')[0]]);
  const details = Object.keys(content).filter(key => !/^(px|py|pz)|^(classID|ID)$/.test(key) && !shown.has(key)).map(key => ({ key, text: valueText(content[key], when) })).filter(item => item.text);
  const files = (list: FileList | null) => Array.from(list ?? []);
  async function upload(list: File[]) {
    if (!list.length || !onUpload) return;
    setBusy('Uploading…');
    try { await onUpload(list); setBusy(''); } catch (error) { setBusy(error instanceof Error ? error.message : String(error)); }
  }
  const drop = (event: DragEvent<HTMLElement>) => { event.preventDefault(); setOver(false); void upload(files(event.dataTransfer.files)); };

  return <div className="ck">
    <header className="ck-card ck-head">
      <div className="ck-kicker"><b>{String(info.caseTypeName ?? info.name ?? '')}</b>{title !== caseID && <span>{caseID}</span>}
        {typeof info.createTime === 'string' && <span>Opened {when(info.createTime)}{people.opened ? ` by ${people.opened}` : ''}</span>}</div>
      <div className="ck-title-row">
        <h1 className="ck-title">{title}</h1>
        <span className={`ck-status ck-tone-${status.tone}`}><Icon tone={status.tone} />{status.words}</span>
        {mine[0] && onOpen && <button className="ck-primary" onClick={() => onOpen(String(mine[0].ID))}>{`Continue: ${String(mine[0].name ?? 'task')}`}</button>}
      </div>
      {fields.length > 0 && <dl className="ck-keys">{fields.map(field => {
        const text = valueText(valueAt(content, field.property), when);
        return <div key={field.property}><dt>{field.label}</dt><dd>{text || <span className="ck-empty">—</span>}</dd></div>;
      })}</dl>}
    </header>

    {track.length > 0 && <section className="ck-card ck-track-card" aria-label="Progress">
    {progressText(info, track, people.closed?.time, when) && <p className="ck-progress"><b>Progress</b>{progressText(info, track, people.closed?.time, when)}</p>}
    <ol className="ck-track" aria-label="Stages">{track.map(stage => <li key={stage.id} className={`${stage.state}${stage.alternate ? ' alternate' : ''}${stage.ended === 'stopped' ? ' ended-stopped' : ''}`} aria-current={stage.state === 'current' ? 'step' : undefined}>
      <span className="ck-dot">{stage.state === 'done' && <Icon tone={stage.ended === 'stopped' ? 'stopped' : 'check'} />}</span>
      <b>{stage.name}</b>
      {/* One compact line: only where you are, and a
          skipped stage, are said in words; dates and durations are in History. */}
      {(stage.state === 'current' || stage.state === 'skipped') && <small>{stage.state === 'current' ? <span className="ck-here">You are here</span> : 'Skipped'}</small>}
    </li>)}</ol></section>}

    {status.finished
      ? <div className={`ck-banner ${status.tone === 'done' ? 'done' : 'stopped'}`} role="status"><Icon tone={status.tone} />
          <p><b>This case is finished: {status.words}.</b>{people.closed ? <small>Closed {when(people.closed.time)}{people.closed.who ? ` by ${people.closed.who}` : ''}</small>
            : typeof info.lastUpdateTime === 'string' && <small>Last updated {when(info.lastUpdateTime)}</small>}</p></div>
      // "Waiting on" only says more than the Continue button when someone else holds a task, or there are several.
      : assignments.length === 1 && mine[0] && onOpen && String(assignments[0].ID) === String(mine[0].ID) ? null
      : <section className="ck-card ck-waiting"><div className="ck-section-head"><h2>Waiting on</h2></div>
          {assignments.length ? <ul>{assignments.map(item => {
            const holder = assignee(item);
            const can = item.canPerform !== false && item.canPerform !== 'false';
            // Someone else's or a work queue's task says who holds it, even when this person may open it (a manager).
            return <li key={String(item.ID)}><span><b>{String(item.name ?? 'Task')}</b>{(!can || !isMine(item)) && <> with {String(holder.name ?? holder.ID ?? 'someone else')}{holder.type === 'workbasket' ? ' (work queue)' : ''}</>}</span>
              {can && onOpen && <button className="ck-link" onClick={() => onOpen(String(item.ID))}>Open</button>}</li>;
          })}</ul> : <p className="ck-note">No one: Pega is working on it.</p>}
        </section>}

    <div className={`ck-grid${inPane?.attachments && inPane.pulse ? ' ck-one' : ''}`}>
      <div className="ck-side">
        {details.length > 0 && <section className="ck-card"><div className="ck-section-head"><h2>Details</h2></div>
          <dl className="ck-details">{details.map(item => <Fragment key={item.key}><dt>{humanise(item.key)}</dt><dd>{item.text}</dd></Fragment>)}</dl></section>}
        <section className="ck-card"><div className="ck-section-head"><h2>History</h2>
          {folded > 0 && <button className="ck-toggle" aria-pressed={everything} onClick={() => setEverything(!everything)}>{everything ? 'Show less' : `Show everything (+${folded})`}</button>}</div>
          {days.length ? days.map(day => <div key={day.day}><p className="ck-day">{day.day}</p>
            <ul className="ck-history">{day.entries.map((entry, index) => <li key={index} className={`${entry.kind}${entry.folded ? ' folded' : ''}`} title={entry.original}>
              <span>{entry.text}</span>{everything && entry.original && entry.original !== entry.text && <q>Pega: {entry.original}</q>}<small>{entry.who ? `${entry.who} · ` : ''}{when(entry.time)}</small></li>)}</ul></div>)
            : <p className="ck-note">Nothing recorded yet.</p>}
        </section>
      </div>
      {!(inPane?.attachments && inPane.pulse) && <aside className="ck-side">
        {!inPane?.attachments && <section className="ck-card"><div className="ck-section-head"><h2>Attachments</h2></div>
          {attachments.length > 0 && <ul className="ck-files">{attachments.map((item, index) => <li key={String(item.ID ?? index)}><span>{String(item.name ?? item.fileName ?? item.ID ?? 'File')}</span>
            <small>{[item.createdByName, typeof item.createTime === 'string' ? when(item.createTime) : ''].filter(Boolean).map(String).join(' · ')}</small></li>)}</ul>}
          {onUpload ? <label className={`ck-drop${over ? ' over' : ''}`} onDragOver={event => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
            <span aria-live="polite">{busy || (attachments.length ? 'Drop more files here or choose' : 'No files yet. Drop files here or choose')}</span>
            <input type="file" multiple aria-label="Add files to this case" onChange={event => { void upload(files(event.target.files)); event.target.value = ''; }} /></label>
            : !attachments.length && <p className="ck-note">No files.</p>}
        </section>}
        {!inPane?.pulse && <section className="ck-card"><div className="ck-section-head"><h2>Pulse</h2></div>
          {pulse.length ? <ul className="ck-chat">{pulse.map((item, index) => {
            const author = String((item.postedByUser as Row | undefined)?.name ?? item.pxCreateOpName ?? '');
            const time = String(item.postedTime ?? item.pxCreateDateTime ?? '');
            return <li key={String(item.ID ?? item.pzInsKey ?? index)}><span className="ck-avatar" aria-hidden="true">{initials(author)}</span>
              <div className="ck-bubble"><small>{author}{time ? ` · ${when(time)}` : ''}</small>{String(item.message ?? '')}</div></li>;
          })}</ul> : <p className="ck-note">No messages yet.</p>}
          {onPost && <form className="ck-compose" onSubmit={async event => {
            event.preventDefault(); if (!note.trim()) return;
            try { await onPost(note.trim()); setNote(''); setPostError(''); } catch (error) { setPostError(error instanceof Error ? error.message : String(error)); }
          }}>
            <input aria-label="Message" value={note} onChange={event => setNote(event.target.value)} placeholder="Write a message" />
            <button type="submit">Post</button></form>}
          {postError && <p className="ck-note" role="alert">{postError}</p>}
        </section>}
      </aside>}
    </div>
  </div>;
}
