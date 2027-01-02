// Pega widgets with live data in an exported app on a Pega backend. A page designed in Formfetti (the app's
// home page or case page) contains case summary, life-cycle stages, to-do, Pulse and attachments components; here they
// show the open case (or, on the home page, the signed-in user's work) with exactly the studio's markup (rich.ts), so the
// app looks like the design. Outside the app (no live data) each widget shows the design sample it was exported with.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { editFieldFor, fieldLine, fitColumns, fromInput, richMarkup, toInput } from './rich';
import type { EditField } from './rich';
export type { EditField } from './rich';
import type { StudioNode } from './studio';

/** What the app knows about the page it shows: the open case and/or the user's work. */
export interface LiveCase {
  /** caseInfo of the open case (DX API v2). */
  info?: Record<string, any>;
  /** Who opened the case, by name (the case history's "Item created" row); '' or missing: not known. */
  createdByName?: string;
  /** Pulse messages of the open case. */
  pulse?: Record<string, any>[];
  /** Attachments of the open case. */
  attachments?: Record<string, any>[];
  /** The signed-in user's worklist (home page). */
  worklist?: Record<string, any>[];
  /** Opens an assignment of the case or the worklist. */
  openAssignment?: (assignmentId: string, caseId: string) => void;
  /** Opens a case. */
  openCase?: (caseId: string) => void;
  /** One DX API v2 call as the signed-in user, never throwing for an HTTP error (data tables bound to a data page load
   * their rows and run bulk actions on selected cases with it). */
  call?: (method: string, path: string, body?: object, eTag?: string) => Promise<{ status: number; data: any; eTag: string }>;
  /** Posts a Pulse message on the open case. */
  post?: (message: string) => Promise<void>;
  /** The signed-in operator's name (D_OperatorID pyUserName): the Pulse box shows its initials. */
  meName?: string;
  /** Attaches files to the open case. */
  upload?: (files: File[]) => Promise<void>;
  /** Downloads one of the open case's attachments. */
  download?: (attachment: Record<string, any>) => Promise<void>;
  /** Reads one of the open case's attachments, to show it in the app. */
  file?: (attachment: Record<string, any>) => Promise<Blob>;
  /** Likes (true) or takes back a like (false) on a Pulse message or reply. */
  like?: (messageID: string, like: boolean) => Promise<void>;
  /** Replies to a Pulse message. */
  reply?: (parentID: string, message: string) => Promise<void>;
  /** The signed-in user's operator ID (D_OperatorID): their own messages can be edited and deleted, and a task is "yours"
   *  only when it is on their own worklist. */
  me?: string;
  /** Changes the text of one of the user's own Pulse messages or replies. */
  edit?: (messageID: string, message: string) => Promise<void>;
  /** Deletes one of the user's own Pulse messages or replies (Pega refuses anyone else's). */
  remove?: (messageID: string) => Promise<void>;
  /** People to @mention, matching what was typed after "@". */
  mentions?: (search: string) => Promise<{ id: string; name: string }[]>;
  /** Whether the signed-in user follows the open case, and how to change it. */
  following?: boolean;
  follow?: (on: boolean) => Promise<void>;
  /** The open case's tags (name and the key Pega removes it by), and how to change them. */
  tags?: { name: string; key: string }[];
  addTag?: (name: string) => Promise<void>;
  removeTag?: (tag: { name: string; key: string }) => Promise<void>;
  /** Cases related to the open case, and how to relate another (by case ID, e.g. "RC-12" or its full key). */
  related?: { id: string; key: string; name: string; status: string; type?: string }[];
  relate?: (caseId: string) => Promise<void>;
  /** Removes the relation to a related case (the case itself stays). */
  unrelate?: (key: string) => Promise<void>;
  /** Pega's Edit details action of the open case (pyUpdateCaseDetails): the fields its view offers with their current
   * values, and saving changed values through it. Pega decides which fields can change (the case type's Edit view). */
  editDetails?: () => Promise<EditField[]>;
  saveDetails?: (values: Record<string, unknown>) => Promise<void>;
  /** caseInfo of another case by its full key (a case preview bound to a case ID property). */
  lookup?: (caseKey: string) => Promise<Record<string, any>>;
  /** Runs a target a part names (a button, link, menu item, quick link or "When clicked": "https://…", "case:<ID>",
   * "action:<ID>") in the app: it opens that case or that case action's form. Returns what to tell the person ('' = ran). */
  act?: (target: string, label: string) => string;
}

/** A part's markup with "{.Property}" in its text and lines replaced by the case's values (read: the view's values, then
 *  the open case); an unknown property shows nothing, as in Pega. */
export function filledMarkup(node: StudioNode, read: (property: string) => unknown): string {
  const fill = (text: string) => String(text ?? '').replace(/\{(?:@P\s+)?\.([A-Za-z_][\w.]*)\}/g, (_found, property: string) => {
    const value = read(property);
    return value === undefined || value === null || typeof value === 'object' ? '' : String(value).replace(/[|\n]/g, ' ');
  });
  // A classification marking bound to a property: the case's value, else the designed marking.
  const marking = node.kind === 'classification' && node.property ? read(String(node.property).replace(/^\./, '')) : undefined;
  const text = (typeof marking === 'string' || typeof marking === 'number') && String(marking).trim() ? String(marking) : fill(node.text);
  // A chart's line is split before filling, so a filled label can never add a value ("{.Name}, 5" with Name "Parts, 9"):
  // the label loses its commas and the value is read as it is (review 2026-12-21).
  const fillLine = (line: string) => {
    if (node.kind !== 'chart' || !line.includes(',')) return fill(line);
    const [label, ...rest] = line.split(',');
    return `${fill(label).replace(/,/g, ' ')},${fill(rest.join(','))}`;
  };
  return richMarkup({ ...node, text, detail: String(node.detail ?? '').split('\n').map(fillLine).join('\n') });
}

/** The case a preview shows: the ID in its property, a full case key or a business ID of the open case's type. */
export function previewCaseKey(value: unknown, openCase: string): string {
  const text = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
  if (!text) return '';
  if (text.includes(' ')) return text;
  const type = openCase.includes(' ') ? openCase.split(' ')[0] : '';
  return type ? `${type} ${text.toUpperCase()}` : text;
}

/** A case preview bound to a case ID property: that case's name, ID, status, stage and the designed facts, with Open. */
function PreviewLive({ node, live }: { node: StudioNode; live: LiveCase }) {
  const info = live.info ?? {};
  const path = String(node.property ?? '').replace(/^\./, '');
  const key = previewCaseKey(path.split('.').reduce<any>((at, part) => at?.[part], info.content ?? {}), String(info.ID ?? ''));
  const [found, setFound] = useState<{ key: string; info?: Record<string, any>; problem?: string } | null>(null);
  useEffect(() => {
    if (!key || !live.lookup) return undefined;
    let active = true;
    live.lookup(key).then(other => { if (active) setFound({ key, info: other }); }, error => { if (active) setFound({ key, problem: error instanceof Error ? error.message : String(error) }); });
    return () => { active = false; };
  }, [key, live]);
  if (!key) return <p className="m-0 text-sm text-muted-foreground">{`No case to preview yet: .${path} is empty.`}</p>;
  if (!found || found.key !== key) return <p className="m-0 text-sm text-muted-foreground" role="status">Loading the case…</p>;
  if (!found.info) return <p className="m-0 text-sm text-destructive" role="alert">{found.problem}</p>;
  const other = found.info;
  const shown: StudioNode = { ...node, text: `${clean(other.name)} | ${clean(other.businessID ?? other.ID)} | ${clean(other.status)}`, detail: [...(other.stageLabel ? [`Stage | ${clean(other.stageLabel)}`] : []), ...caseFields(node, other, true)].join('\n'), options: { ...node.options, actions: false } };
  return <div className="studio-case-widget">
    <div dangerouslySetInnerHTML={{ __html: richMarkup(shown) }} />
    {node.options?.actions !== false && live.openCase && <div className="mt-2 flex justify-end"><button type="button" className="rounded-md border px-3 py-1 text-xs font-medium" onClick={() => live.openCase!(String(other.ID ?? key))}>Open</button></div>}
  </div>;
}


// Older dates read like the case page's own ("11 Dec 2026"), never a bare 11/12/2026 that reads two ways.
const when = (value: unknown) => {
  const date = new Date(String(value ?? ''));
  if (Number.isNaN(date.getTime())) return String(value ?? '');
  const minutes = Math.round((Date.now() - date.getTime()) / 60000);
  return minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min ago` : minutes < 1440 ? `${Math.round(minutes / 60)} h ago` : minutes < 2880 ? 'yesterday' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};
const clean = (value: unknown) => String(value ?? '').replace(/[|\n]/g, ' ').trim();
const compact = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
const performable = (item: any) => item?.canPerform !== false && item?.canPerform !== 'false';

/** The design's field lines with the open case's values: "Label | Sample | .Property" reads that property; without
 * a property the label picks one by name (e.g. "Recipe title" reads .RecipeTitle). Unknown fields are left out, or
 * shown as "—" when `keep` (details lists exactly the designed fields). */
function caseFields(node: StudioNode, info: Record<string, any>, keep = false): string[] {
  const content = info.content ?? {};
  return String(node.detail).split('\n').filter(line => line.trim()).flatMap(line => {
    const field = fieldLine(line);
    const path = field.property.replace(/^\./, '');
    const value = path ? path.split('.').reduce<any>((at, key) => at?.[key], content) : content[Object.keys(content).find(name => compact(name) === compact(field.label)) ?? ''];
    const shown = value !== undefined && value !== null && value !== '' && typeof value !== 'object' ? clean(/^\d{4}-\d{2}-\d{2}T/.test(String(value)) ? new Date(String(value)).toLocaleString() : value) : '';
    return shown || keep ? [`${field.label} | ${shown || '—'}`] : [];
  });
}

/** The widget's design with the live data written in the same lines the studio uses for its sample. */
export function liveNode(node: StudioNode, live: LiveCase): { node: StudioNode; targets: { assignment?: string; case?: string; attachment?: Record<string, any> }[] } | null {
  const info = live.info;
  switch (node.kind) {
    case 'casesummary': {
      if (!info) return null;
      const facts: Record<string, string> = { stage: `Stage | ${clean(info.stageLabel)}`, created: `Created | ${when(info.createTime)}`, 'created by': `Created by | ${clean(live.createdByName) || '—'}`, updated: `Updated | ${when(info.lastUpdateTime)}` };
      // A design whose lines without a property are all case facts ("Stage", "Created", "Created by", "Updated") shows
      // exactly those, in its order, after its property fields (live 2026-12-20: a customer app could not leave out
      // "Created by", the operator's ID). Any other line without a property is a sample (the default "Customer | Alex
      // Morgan", "Created | 12 May 2026"): then the facts fill up to six fields in all, as before.
      const plain = String(node.detail).split('\n').filter(line => line.trim()).map(line => fieldLine(line)).filter(field => !field.property);
      const factOf = (label: string) => facts[label.trim().toLowerCase()];
      const chosen = plain.length > 0 && plain.every(field => factOf(field.label));
      // Every line names a property: the design chose its lines, so no case facts are added (known issue 2026-12-20);
      // an empty value shows "—" so the summary never falls back to its sample lines (review a253ffb).
      const onlyProperties = plain.length === 0 && String(node.detail).split('\n').some(line => line.trim());
      const lines = chosen ? caseFields({ ...node, detail: String(node.detail).split('\n').filter(line => fieldLine(line).property).join('\n') }, info) : caseFields(node, info, onlyProperties);
      const shown = chosen ? [...lines, ...[...new Set(plain.map(field => factOf(field.label)))]] : onlyProperties ? lines : [...lines, ...Object.values(facts).slice(0, Math.max(0, 6 - lines.length))];
      return { node: { ...node, text: `${clean(info.name)} | ${clean(info.businessID ?? info.ID)} | ${clean(info.status)} | ${clean(info.urgency)}`, detail: shown.join('\n') }, targets: [] };
    }
    case 'details': {
      if (!info) return null;
      return { node: { ...node, detail: caseFields(node, info, true).join('\n') }, targets: [] };
    }
    case 'fileupload': {
      if (!info || !live.upload) return null;
      return { node, targets: [] };
    }
    // A stepper bound to the case (Options → Steps and position): its stages with the current one, as the stages widget
    // does, or the designed steps at the position a number property of the case holds.
    case 'stepper': {
      const from = String(node.options?.from ?? '');
      if (from === 'property') {
        const property = String(node.options?.positionProperty ?? '').replace(/^\./, '');
        const value = property.split('.').reduce<any>((at, key) => at?.[key], info?.content ?? {});
        return info && property ? { node: { ...node, value: Math.round(Number(value) || 0) }, targets: [] } : null;
      }
      if (from !== 'stages' || !info?.stages?.length) return null;
      const stages = (info.stages as any[]).filter(stage => stage.type !== 'Alternate' || stage.ID === info.stageID);
      const current = Math.max(1, stages.findIndex(stage => stage.ID === info.stageID) + 1);
      return { node: { ...node, detail: stages.map(stage => clean(stage.name)).join('\n'), value: current }, targets: [] };
    }
    case 'stages': {
      if (!info?.stages?.length) return null;
      const stages = (info.stages as any[]).filter(stage => stage.type !== 'Alternate' || stage.ID === info.stageID);
      const current = Math.max(1, stages.findIndex(stage => stage.ID === info.stageID) + 1);
      return { node: { ...node, detail: stages.map(stage => clean(stage.name)).join('\n'), value: current }, targets: [] };
    }
    // A progress bar or ring with "Stage progress of the case": completed primary stages out of all (as the published
    // template, runtime/StudioCaseLive.tsx stagePercent); a resolved case is at 100.
    case 'progress': case 'progressring': {
      if (node.options?.stageProgress !== true || !info) return null;
      const stages = ((info.stages ?? []) as any[]).filter(stage => stage.type !== 'Alternate');
      if (!/^resolved/i.test(String(info.status ?? '')) && !stages.length) return null;
      const value = /^resolved/i.test(String(info.status ?? '')) ? 100 : Math.round((100 * stages.filter(stage => stage.visited_status === 'completed').length) / stages.length);
      return { node: { ...node, value }, targets: [] };
    }
    case 'todo': {
      // On a case page: what is waiting on this case; on the home page: the user's worklist.
      if (info) {
        const items = (info.assignments ?? []) as any[];
        // Yours: one you may do that is on your own worklist (a manager may open another person's task: it still says
        // whose it is, live M-17007). No operator or no assignee sent: as before.
        const holder = (item: any) => item?.assigneeInfo ?? {};
        const yours = (item: any) => performable(item) && (!live.me || !holder(item).ID || (holder(item).type !== 'workbasket' && String(holder(item).ID).toLowerCase() === live.me.toLowerCase()));
        return { node: { ...node, detail: items.map(item => `${clean(item.name)} | ${clean(yours(item) ? 'Assigned to you' : 'With ' + (holder(item).name ?? holder(item).ID ?? 'someone else'))} | ${clean(item.urgency ? 'Urgency ' + item.urgency : '')}`).join('\n') }, targets: items.map(item => performable(item) ? { assignment: String(item.ID), case: String(info.ID) } : {}) };
      }
      if (!live.worklist) return null;
      // Most urgent first, then the newest (live 2026-12-20: equal urgencies kept Pega's order, so a claim just made sat
      // among older ones).
      const rows = [...live.worklist].sort((a, b) => (Number(b.pxUrgencyAssign) || 0) - (Number(a.pxUrgencyAssign) || 0) || String(b.pxCreateDateTime ?? '').localeCompare(String(a.pxCreateDateTime ?? '')));
      return { node: { ...node, detail: rows.map(row => `${clean(row.pxTaskLabel || row.pyLabel || 'Task')} | ${clean(row.pxRefObjectInsName ?? row.pxRefObjectKey)} | ${when(row.pxCreateDateTime)}`).join('\n') }, targets: rows.map(row => ({ assignment: String(row.pzInsKey), case: String(row.pxRefObjectKey ?? '') })) };
    }
    case 'pulse': {
      if (!live.pulse) return null;
      // Likes and replies are not connected to Pega here: they are left out rather than shown and doing nothing.
      return { node: { ...node, options: { ...node.options, composer: false, likes: false }, detail: live.pulse.map(item => `${clean(item.postedByUser?.name ?? item.pxCreateOpName)} | ${clean(item.message)} | ${when(item.postedTime ?? item.pxCreateDateTime)}`).join('\n') }, targets: [] };
    }
    case 'attachments': {
      if (!live.attachments) return null;
      return { node: { ...node, options: { ...node.options, add: false }, detail: live.attachments.map(item => `${clean(item.name ?? item.fileName ?? item.ID)} | ${clean(item.category)} | ${clean(item.createdByName ?? '')}`).join('\n') }, targets: live.download ? live.attachments.map(item => ({ attachment: item })) : [] };
    }
    default: return null;
  }
}

const initials = (name: string) => name.split(/\s+/).slice(0, 2).map(word => word[0] ?? '').join('').toUpperCase();
const yes = (value: unknown) => value === true || value === 'true';

/** A message's text with its @mentions shown by name (Pega writes "@<operator ID>" and lists the people it found). */
function MessageText({ item }: { item: Record<string, any> }) {
  const mentions = (Array.isArray(item.mentions) ? item.mentions : []) as { mentionsID?: string; name?: string }[];
  const text = String(item.message ?? '');
  if (!mentions.length) return <p className="m-0 text-sm whitespace-pre-wrap">{text}</p>;
  const names = new Map(mentions.filter(m => m.mentionsID).map(m => [String(m.mentionsID).toLowerCase(), m.name || m.mentionsID]));
  const parts = text.split(/(@[\w.-]+)/g);
  return <p className="m-0 text-sm whitespace-pre-wrap">{parts.map((part, index) => {
    const name = part.startsWith('@') ? names.get(part.slice(1).toLowerCase()) : undefined;
    return name ? <span key={index} className="rounded bg-primary/10 px-1 font-medium text-primary">@{name}</span> : part;
  })}</p>;
}

/** A text box that suggests people after "@" (Pega's mentions search) and writes "@<operator ID>", as Pega expects. */
function MentionInput({ value, onChange, live, label, placeholder, autoFocus }: { value: string; onChange: (value: string) => void; live: LiveCase; label: string; placeholder: string; autoFocus?: boolean }) {
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const timer = useRef<number | undefined>(undefined);
  const typed = /(?:^|\s)@([\w.-]{1,40})$/.exec(value)?.[1] ?? '';
  useEffect(() => {
    window.clearTimeout(timer.current);
    if (!typed || !live.mentions) { setPeople([]); return undefined; }
    let alive = true;
    timer.current = window.setTimeout(() => { live.mentions!(typed).then(list => { if (alive) setPeople(list.slice(0, 5)); }).catch(() => { if (alive) setPeople([]); }); }, 250);
    return () => { alive = false; window.clearTimeout(timer.current); };
  }, [typed, live]);
  return <div className="relative flex-1">
    <input className="w-full bg-transparent text-sm outline-none" aria-label={label} placeholder={placeholder} value={value} autoFocus={autoFocus} onChange={event => onChange(event.target.value)} />
    {people.length > 0 && <ul className="absolute left-0 top-full z-10 m-0 mt-2 grid min-w-56 list-none gap-0.5 rounded-lg border bg-popover p-1 shadow-md" role="listbox" aria-label="People to mention">
      {people.map(person => <li key={person.id}><button type="button" role="option" aria-selected="false" className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
        onClick={() => { onChange(value.replace(/@[\w.-]{1,40}$/, '@' + person.id + ' ')); setPeople([]); }}>
        <span className="flex size-6 items-center justify-center rounded-full bg-muted text-[10px] font-semibold">{initials(person.name)}</span>{person.name}</button></li>)}
    </ul>}
  </div>;
}

const Heart = ({ filled }: { filled: boolean }) => <svg viewBox="0 0 24 24" width="12" height="12" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" /></svg>;
const ReplyIcon = () => <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 17-5-5 5-5" /><path d="M20 18v-2a4 4 0 0 0-4-4H4" /></svg>;

/** Who posted a Pulse message (operator ID), in the shapes Pega answers with. */
export const posterOf = (item: Record<string, any>) => String(item.postedByUser?.ID ?? item.postedByUser?.id ?? item.postedBy?.ID ?? item.pxCreateOperator ?? '');

/** Pulse of the open case, with the studio's Pulse look (rich.ts): post, reply, like and @mention, all through Pega. */
function PulseLive({ node, live }: { node: StudioNode; live: LiveCase }) {
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState('');
  const [replyText, setReplyText] = useState('');
  const [editing, setEditing] = useState('');
  const [editText, setEditText] = useState('');
  const [deleting, setDeleting] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await action(); return true; } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); return false; } finally { setBusy(false); }
  };
  const actions = node.options?.likes !== false;
  const messages = live.pulse ?? [];
  const entry = (item: Record<string, any>, reply: boolean) => {
    const author = clean(item.postedByUser?.name ?? item.pxCreateOpName);
    const liked = yes(item.likedByMe);
    const likes = Number(item.likeCount) || 0;
    const own = !!live.me && posterOf(item).toLowerCase() === live.me.toLowerCase();
    // The author may delete (Pega answers 403 to anyone else); pyIsDeleteEnabled can widen that (it was false even for
    // the author's own message on 26.1, so it never narrows it).
    const deletable = own || item.pyIsDeleteEnabled === true;
    const id = String(item.ID);
    return <li key={String(item.ID)} className="flex gap-3">
      <span className={`flex ${reply ? 'size-7' : 'size-8'} shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold`}>{initials(author)}</span>
      <div className="grid flex-1 gap-1">
        <p className="m-0 text-sm"><span className="font-medium">{author}</span> <span className="text-xs text-muted-foreground">{when(item.postedTime ?? item.pxCreateDateTime)}{yes(item.isEdited) ? ' · edited' : ''}</span></p>
        {editing === id ? <form className="flex items-center gap-2 rounded-lg border px-3 py-1.5" onSubmit={async event => {
          event.preventDefault();
          if (editText.trim() && await run(() => live.edit!(id, editText.trim()))) setEditing('');
        }}>
          <MentionInput value={editText} onChange={setEditText} live={live} label="Edit message" placeholder="Message" autoFocus />
          <button className="rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground disabled:opacity-50" disabled={busy || !editText.trim()} type="submit">Save</button>
          <button className="text-xs text-muted-foreground" type="button" onClick={() => setEditing('')}>Cancel</button>
        </form> : <MessageText item={item} />}
        {(own || deletable) && editing !== id && (live.edit || live.remove) && <p className="m-0 flex gap-3 text-xs text-muted-foreground">
          {own && live.edit && <button type="button" disabled={busy} onClick={() => { setEditing(id); setEditText(String(item.message ?? '')); }}>Edit</button>}
          {deletable && live.remove && (deleting === id
            ? <span className="inline-flex gap-2" role="group" aria-label="Confirm delete">Delete for everyone?<button type="button" disabled={busy} className="font-medium text-destructive" onClick={() => void run(() => live.remove!(id)).then(() => setDeleting(''))}>Delete</button><button type="button" onClick={() => setDeleting('')}>Keep</button></span>
            : <button type="button" disabled={busy} className="hover:text-destructive" onClick={() => setDeleting(id)}>Delete</button>)}
        </p>}
        {actions && (live.like || live.reply) && <p className="m-0 flex gap-3 text-xs text-muted-foreground">
          {live.like && <button type="button" disabled={busy} aria-pressed={liked} className={`inline-flex items-center gap-1 ${liked ? 'font-medium text-primary' : ''}`} onClick={() => void run(() => live.like!(String(item.ID), !liked))}><Heart filled={liked} />{liked ? 'Liked' : 'Like'}{likes ? ` · ${likes}` : ''}</button>}
          {live.reply && !reply && <button type="button" className="inline-flex items-center gap-1" onClick={() => { setReplyTo(replyTo === item.ID ? '' : String(item.ID)); setReplyText(''); }}><ReplyIcon />Reply</button>}
        </p>}
        {!reply && Array.isArray(item.replies) && item.replies.length > 0 && <ul className="m-0 mt-2 grid list-none gap-3 p-0">{item.replies.map((child: Record<string, any>) => entry(child, true))}</ul>}
        {!reply && replyTo === item.ID && live.reply && <form className="mt-2 flex items-center gap-2 rounded-lg border px-3 py-1.5" onSubmit={async event => {
          event.preventDefault();
          if (replyText.trim() && await run(() => live.reply!(String(item.ID), replyText.trim()))) { setReplyTo(''); setReplyText(''); }
        }}>
          <MentionInput value={replyText} onChange={setReplyText} live={live} label={`Reply to ${author}`} placeholder="Write a reply… use @ to mention" autoFocus />
          <button className="rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground disabled:opacity-50" disabled={busy || !replyText.trim()} type="submit">Reply</button>
        </form>}
      </div>
    </li>;
  };
  return <section className="studio-case-widget grid gap-3">
    {node.text && <p className="m-0 text-sm font-medium">{node.text}</p>}
    {node.options?.composer !== false && live.post && <form className="flex items-center gap-2 rounded-lg border px-3 py-2" onSubmit={async event => {
      event.preventDefault();
      if (text.trim() && await run(() => live.post!(text.trim()))) setText('');
    }}>
      <span className="flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground" aria-hidden="true">{live?.meName ? initials(live.meName) || 'ME' : 'ME'}</span>
      <MentionInput value={text} onChange={setText} live={live} label="Message" placeholder="Message, @ to mention" />
      <button className="rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground disabled:opacity-50" disabled={busy || !text.trim()} type="submit">Post</button>
    </form>}
    {error && <p className="m-0 text-sm text-destructive" role="alert">{error}</p>}
    {messages.length
      ? <ul className="m-0 grid list-none gap-3 p-0">{messages.map(item => entry(item, false))}</ul>
      : <p className="m-0 rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">No messages yet.</p>}
  </section>;
}

/** The open case's tags, with the studio's Tags look: remove with ×, add by typing and Enter. Pega refuses a tag with
 *  a space ("Couldn't add tag."), so spaces become hyphens as they are typed, like hashtags. */
function TagsLive({ node, live }: { node: StudioNode; live: LiveCase }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (action: () => Promise<void>) => { setBusy(true); setError(''); try { await action(); return true; } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); return false; } finally { setBusy(false); } };
  const removable = node.options?.removable !== false && !!live.removeTag;
  return <div className="studio-case-widget grid gap-2">
    {node.text && <p className="m-0 text-sm font-medium">{node.text}</p>}
    <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border px-2 py-1.5">
      {(live.tags ?? []).map(tag => <span key={tag.key || tag.name} className="inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">{tag.name}
        {removable && <button type="button" aria-label={`Remove ${tag.name}`} disabled={busy} className="opacity-60 hover:opacity-100" onClick={() => void run(() => live.removeTag!(tag))}>×</button>}</span>)}
      {live.addTag && <form className="flex-1" onSubmit={async event => { event.preventDefault(); const name = text.trim().replace(/\s+/g, '-'); if (name && await run(() => live.addTag!(name))) setText(''); }}>
        <input className="w-full min-w-20 border-0 bg-transparent text-sm outline-none" aria-label={`Add to ${node.text || 'tags'}`} placeholder="Add a tag and press Enter (spaces become -)" value={text} disabled={busy} onChange={event => setText(event.target.value.replace(/\s/g, '-'))} />
      </form>}
    </div>
    {error && <p className="m-0 text-sm text-destructive" role="alert">{error}</p>}
  </div>;
}

/** Cases related to the open case (the studio's Related cases look): each opens its case; relate another by ID. */
function RelatedLive({ node, live }: { node: StudioNode; live: LiveCase }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Removing a relation asks first (forum t/14513: Pega's own widget removes one at once); the design can switch removing off.
  const [asking, setAsking] = useState('');
  // After Keep, focus goes back to the row's ×; after Remove, to the part itself (the row is gone).
  const [refocus, setRefocus] = useState('');
  const box = useRef<HTMLElement>(null);
  const canRemove = !!live.unrelate && node.options?.remove !== false;
  const related = live.related ?? [];
  return <section ref={box} tabIndex={-1} className="studio-case-widget grid gap-3 outline-none">
    {node.text && <p className="m-0 text-sm font-semibold">{node.text}</p>}
    {related.length
      ? <ul className="m-0 grid list-none gap-2 p-0">{related.map(item => <li key={item.key || item.id} className="flex items-center gap-2">
          <button type="button" className="flex flex-1 items-center gap-3 rounded-lg border px-3 py-2 text-left hover:bg-muted/50" onClick={() => live.openCase?.(item.key || item.id)}>
            <span className="grid flex-1 gap-0.5"><span className="text-sm font-medium">{item.name || item.id}</span><span className="text-xs text-muted-foreground">{[item.id, item.type && item.type !== item.name ? item.type : ''].filter(Boolean).join(' · ')}</span></span>
            {node.options?.status !== false && item.status && <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold">{item.status}</span>}
          </button>
          {canRemove && asking !== (item.key || item.id) && <button type="button" aria-label={`Remove the relation to ${item.id}`} title="Remove the relation (the case stays)" disabled={busy} autoFocus={refocus === (item.key || item.id)} className="rounded-md px-2 py-1 text-muted-foreground hover:text-destructive"
            onClick={() => { setError(''); setAsking(item.key || item.id); }}>×</button>}
          {canRemove && asking === (item.key || item.id) && <span className="flex items-center gap-1" role="group" aria-label={`Remove the relation to ${item.id}?`} onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); setRefocus(item.key || item.id); setAsking(''); } }}>
            <span className="text-xs text-muted-foreground">Remove the relation?</span>
            <button type="button" autoFocus disabled={busy} className="rounded-md border px-2 py-1 text-xs" onClick={() => { setRefocus(item.key || item.id); setAsking(''); }}>Keep</button>
            <button type="button" disabled={busy} className="rounded-md border border-destructive px-2 py-1 text-xs font-medium text-destructive disabled:opacity-50"
              onClick={async () => { setBusy(true); setError(''); try { await live.unrelate!(item.key || item.id); setAsking(''); setRefocus(''); box.current?.focus(); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); } finally { setBusy(false); } }}>Remove</button>
          </span>}
        </li>)}</ul>
      : <p className="m-0 rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">No related cases.</p>}
    {node.options?.add !== false && live.relate && <form className="flex items-center gap-2 rounded-lg border px-3 py-1.5" onSubmit={async event => {
      event.preventDefault();
      const id = text.trim(); if (!id) return;
      setBusy(true); setError('');
      try { await live.relate!(id); setText(''); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); } finally { setBusy(false); }
    }}>
      <input className="flex-1 bg-transparent text-sm outline-none" aria-label="Case to relate" placeholder="Relate a case by its ID, e.g. RC-12" value={text} disabled={busy} onChange={event => setText(event.target.value)} />
      <button className="rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground disabled:opacity-50" disabled={busy || !text.trim()} type="submit">Relate</button>
    </form>}
    {error && <p className="m-0 text-sm text-destructive" role="alert">{error}</p>}
  </section>;
}

function FieldControl({ field, value, set, disabled }: { field: EditField; value: unknown; set: (value: unknown) => void; disabled: boolean }) {
  const id = 'studio-edit-' + field.property;
  const box = 'w-full rounded-md border bg-background px-2.5 py-1.5 text-sm';
  const shown = toInput(field, value);
  if (field.type === 'Checkbox' || field.type === 'TrueFalse') return <input id={id} type="checkbox" className="size-4" disabled={disabled} aria-required={field.required || undefined} checked={shown === true || shown === 'true'} onChange={event => set(event.target.checked)} />;
  if (field.options.length) return <select id={id} className={box} disabled={disabled} required={field.required} value={String(shown)} onChange={event => set(event.target.value)}><option value="">Select…</option>{field.options.map(option => <option key={option.key} value={option.key}>{option.value}</option>)}</select>;
  if (field.type === 'TextArea' || field.type === 'RichText') return <textarea id={id} className={box} rows={3} disabled={disabled} required={field.required} value={String(shown)} onChange={event => set(event.target.value)} />;
  const type = field.type === 'Date' ? 'date' : field.type === 'DateTime' ? 'datetime-local' : ['Integer', 'Decimal', 'Currency', 'Percentage'].includes(field.type) ? 'number' : field.type === 'Email' ? 'email' : field.type === 'Phone' ? 'tel' : 'text';
  return <input id={id} type={type} step={field.type === 'Integer' ? 1 : 'any'} className={box} disabled={disabled} required={field.required} value={String(shown)} onChange={event => set(event.target.value)}
    onBlur={event => { const tidy = event.target.value.replace(/^[\d\s().xX-]+$/, typed => typed.replace(/[\s().]/g, '')); if (type === 'tel' && tidy !== event.target.value) set(tidy); }} />;
}

/** Details of the open case with an Edit button: the designed fields Pega's Edit details view offers become controls,
 * saved through that action (the case's eTag guards against someone else's change); the others stay read-only. */
function DetailsLive({ node, live, html }: { node: StudioNode; live: LiveCase; html: string }) {
  const [fields, setFields] = useState<EditField[] | null>(null);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lines = String(node.detail).split('\n').filter(line => line.trim());
  const shownLines = live.info ? caseFields(node, live.info, true) : lines;
  // Pega's Edit details form can take seconds: loading starts when the pointer or focus reaches Edit.
  const pending = useRef<Promise<EditField[]> | null>(null);
  const prefetch = () => { if (!pending.current) { pending.current = live.editDetails!(); pending.current.catch(() => { pending.current = null; }); } return pending.current; };
  const open = async () => {
    setBusy(true); setError('');
    try {
      const loaded = await prefetch();
      pending.current = null;
      setFields(loaded); setValues({});
      if (!lines.some(line => { const field = editFieldFor(line, loaded); return field && !field.readOnly; })) setError("None of these fields is in the case type's Edit details view. Add them to that view in App Studio to edit them here.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  };
  const save = async () => {
    if (!fields) return;
    const changed = Object.fromEntries(Object.entries(values).flatMap(([property, value]) => { const field = fields.find(item => item.property === property)!; return String(toInput(field, field.value)) === String(value) ? [] : [[property, fromInput(field, value)]]; }));
    if (!Object.keys(changed).length) { setFields(null); return; }
    setBusy(true); setError('');
    try { await live.saveDetails!(changed); setFields(null); }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  };
  const button = 'rounded-md border px-3 py-1 text-xs font-medium disabled:opacity-50';
  if (!fields) return <div className="studio-case-widget relative">
    <div dangerouslySetInnerHTML={{ __html: html }} />
    <div className={node.text ? 'absolute right-0 top-0' : 'mt-2 flex justify-end'}><button type="button" className={button} disabled={busy} onPointerEnter={() => void prefetch()} onFocus={() => void prefetch()} onClick={() => void open()}>{busy ? 'Opening…' : 'Edit'}</button></div>
    {error && <p className="m-0 mt-2 text-sm text-destructive" role="alert">{error}</p>}
  </div>;
  return <form className="studio-case-widget grid gap-3" aria-busy={busy} onSubmit={event => { event.preventDefault(); void save(); }}>
    {node.text && <p className="m-0 text-sm font-semibold">{node.text}</p>}
    {/* The design's columns, like the Details it replaces. */}
    <div className="grid gap-x-8 gap-y-3" style={{ gridTemplateColumns: fitColumns(Number(node.options?.columns) || 2, 140, 2) }}>
      {lines.map((line, index) => {
        const field = editFieldFor(line, fields);
        const label = fieldLine(line).label;
        if (!field || field.readOnly) return <div key={index} className="grid gap-0.5"><span className="text-xs text-muted-foreground">{label}</span><span className="text-sm">{fieldLine(shownLines[index] ?? '').value || '—'}</span></div>;
        return <div key={index} className="grid gap-1"><label htmlFor={'studio-edit-' + field.property} className="text-xs text-muted-foreground">{label}{field.required ? <span aria-hidden="true"> *</span> : null}</label>
          <FieldControl field={field} disabled={busy} value={field.property in values ? values[field.property] : toInput(field, field.value)} set={value => setValues(current => ({ ...current, [field.property]: value }))} /></div>;
      })}
    </div>
    {error && <p className="m-0 text-sm text-destructive" role="alert">{error}</p>}
    <div className="flex justify-end gap-2">
      <button type="button" className={button} disabled={busy} onClick={() => { setFields(null); setError(''); }}>Cancel</button>
      <button type="submit" className="rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground disabled:opacity-50" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
    </div>
  </form>;
}

/** A Pega widget of the design: live when the page has live data, else the design sample (children). */
export function CaseWidget({ node, live, children }: { node: StudioNode; live?: LiveCase; children: ReactNode }) {
  const [message, setMessage] = useState('');
  const [posting, setPosting] = useState(false);
  const [note, setNote] = useState('');
  if (node.kind === 'pulse' && live?.pulse) return <PulseLive node={node} live={live} />;
  if (node.kind === 'tags' && !node.property && live?.tags) return <TagsLive node={node} live={live} />;
  if (node.kind === 'relatedcases' && live?.related) return <RelatedLive node={node} live={live} />;
  if (node.kind === 'casepreview' && node.property && live?.info && live.lookup) return <PreviewLive node={node} live={live} />;
  if (node.kind === 'breadcrumb' && live) return <CrumbsLive node={node} live={live} />;
  if (node.kind === 'lightbox' && live?.attachments) return <FilesLive node={node} live={live} />;
  if (node.kind === 'stakeholders' && live?.info && live.call) return <PeopleLive node={node} live={live} />;
  if (node.kind === 'casehierarchy' && live?.info && live.call) return <HierarchyLive node={node} live={live} />;
  const shown = live ? liveNode(node, live) : null;
  if (!shown) return <>{children}</>;
  const html = richMarkup(shown.node);
  if (node.kind === 'details' && node.options?.edit !== false && live?.editDetails && live.saveDetails) return <DetailsLive node={node} live={live} html={html} />;
  const empty = !String(shown.node.detail).trim() && ['todo', 'pulse', 'attachments'].includes(node.kind);
  const composer = node.kind === 'pulse' && node.options?.composer !== false && live?.post;
  if (node.kind === 'fileupload' && live?.upload) {
    // The designed upload area, as a real file picker for the open case.
    return <label className="studio-case-widget block cursor-pointer" aria-busy={posting}>
      <input type="file" multiple className="sr-only" disabled={posting} onChange={async event => {
        const files = Array.from(event.target.files ?? []);
        event.target.value = '';
        if (!files.length || !live.upload) return;
        setPosting(true); setMessage('');
        try { await live.upload(files); setMessage(`Added ${files.length === 1 ? files[0].name : files.length + ' files'}.`); }
        catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
        finally { setPosting(false); }
      }} />
      <div dangerouslySetInnerHTML={{ __html: html }} />
      {(posting || message) && <p className="m-0 mt-2 text-sm text-muted-foreground" role="status">{posting ? 'Uploading…' : message}</p>}
    </label>;
  }
  // Following the case: a button under the case summary (Pega notifies followers of changes).
  const followBar = node.kind === 'casesummary' && live?.follow && <div className="mt-2 flex justify-end">
    <button type="button" disabled={posting} aria-pressed={!!live.following} className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1 text-xs font-medium ${live.following ? 'bg-primary/10 text-primary' : 'text-muted-foreground'}`}
      onClick={async () => { setPosting(true); setNote(''); try { await live.follow!(!live.following); } catch (error) { setNote(error instanceof Error ? error.message : String(error)); } finally { setPosting(false); } }}>
      {live.following ? '✓ Following' : '+ Follow this case'}</button>
  </div>;
  return <div className="studio-case-widget">
    {composer && <form className="mb-3 flex items-center gap-2 rounded-lg border px-3 py-2" onSubmit={async event => {
      event.preventDefault();
      if (!message.trim() || !live?.post) return;
      setPosting(true);
      try { await live.post(message.trim()); setMessage(''); } finally { setPosting(false); }
    }}>
      <span className="flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground" aria-hidden="true">{live?.meName ? initials(live.meName) || 'ME' : 'ME'}</span>
      <input className="flex-1 bg-transparent text-sm outline-none" aria-label="Message" placeholder="Start a conversation…" value={message} onChange={event => setMessage(event.target.value)} />
      <button className="rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground disabled:opacity-50" disabled={posting || !message.trim()} type="submit">Post</button>
    </form>}
    {empty
      ? <p className="m-0 rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">{node.kind === 'todo' ? 'Nothing waiting.' : node.kind === 'pulse' ? 'No messages yet.' : 'No attachments yet.'}</p>
      : <div
          // Rows of a to-do open their assignment (the markup is the studio's; clicks are delegated by row).
          onClick={event => {
            if (!shown.targets.length) return;
            const row = (event.target as HTMLElement).closest('li');
            const index = row?.parentElement ? Array.from(row.parentElement.children).indexOf(row) : -1;
            const target = shown.targets[index];
            if (target?.attachment && live?.download) { setNote(''); void live.download(target.attachment).catch(error => setNote(error instanceof Error ? error.message : String(error))); }
            else if (target?.assignment && live?.openAssignment) live.openAssignment(target.assignment, target.case ?? '');
            else if (target?.case && live?.openCase) live.openCase(target.case);
          }}
          style={shown.targets.length ? { cursor: 'pointer' } : undefined}
          dangerouslySetInnerHTML={{ __html: html }} />}
    {/* Adding files, as Pega's own Attachments widget does (upload, then attach to the open case): wherever the open case
        can take files (live M-17007: an App shell pane held the case's only attachments list, with no way to add one). */}
    {node.kind === 'attachments' && live?.upload && <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1 text-xs font-medium text-muted-foreground focus-within:ring-2 focus-within:ring-ring" aria-busy={posting}>
      <input type="file" multiple className="sr-only" aria-label="Add files to this case" aria-disabled={posting} onChange={async event => {
        const files = Array.from(event.target.files ?? []);
        event.target.value = '';
        // Kept focusable while a batch uploads (a disabled input drops keyboard focus); a second pick waits.
        if (posting || !files.length || !live.upload) return;
        setPosting(true); setNote(''); setMessage('');
        try { await live.upload(files); setMessage(`Added ${files.length === 1 ? files[0].name : files.length + ' files'}.`); }
        catch (error) { setNote(error instanceof Error ? error.message : String(error)); }
        finally { setPosting(false); }
      }} />{posting ? 'Uploading…' : '+ Add files'}</label>}
    {node.kind === 'attachments' && message && !posting && <p className="m-0 mt-2 text-sm text-muted-foreground" role="status">{message}</p>}
    {followBar}
    {note && <p className="m-0 mt-2 text-sm text-destructive" role="alert">{note}</p>}
  </div>;
}

/** A breadcrumb in the app: its lines ("Label | target", run by the app: links, cases, case actions), or the open
 *  case's hierarchy (DX cases/{ID}/ancestors, each parent opening its case, then the case itself). */
function CrumbsLive({ node, live }: { node: StudioNode; live: LiveCase }) {
  const hierarchy = node.options?.from === 'hierarchy';
  const caseKey = hierarchy ? String(live.info?.ID ?? '') : '';
  const [parents, setParents] = useState<{ label: string; target: string }[] | null>(null);
  const [note, setNote] = useState('');
  // The app passes a new live object on every render: read its call through a ref, so ancestors load once per case.
  const call = useRef(live.call);
  call.current = live.call;
  useEffect(() => {
    if (!caseKey || !call.current) return undefined;
    let alive = true;
    call.current('GET', 'cases/' + encodeURIComponent(caseKey) + '/ancestors').then(answer => {
      const data = answer.status >= 200 && answer.status < 300 ? answer.data : null;
      const list = Array.isArray(data) ? data : (Object.values(data ?? {}).find(value => Array.isArray(value)) as any[] | undefined) ?? [];
      if (alive) setParents(list.map((item: any) => ({ label: clean(item.name ?? item.ID), target: 'case:' + String(item.ID ?? '') })).filter(crumb => crumb.label));
    }, () => { if (alive) setParents([]); });
    return () => { alive = false; };
  }, [caseKey]);
  const fixed = String(node.detail).split('\n').map(line => line.trim()).filter(Boolean).map(line => { const [label = '', target = ''] = line.split('|').map(part => part.trim()); return { label, target }; });
  const crumbs = hierarchy && live.info ? [...(parents ?? []), { label: clean(live.info.name ?? live.info.businessID), target: '' }] : fixed;
  const run = (crumb: { label: string; target: string }) => {
    if (/^https:\/\/\S+$/i.test(crumb.target)) { window.open(crumb.target, '_blank', 'noopener,noreferrer'); return; }
    if (crumb.target.startsWith('case:') && live.openCase && !live.act) { live.openCase(crumb.target.slice(5)); return; }
    setNote(live.act ? live.act(crumb.target, crumb.label) : 'Cases and case actions open in an app on a Pega backend.');
  };
  return <nav aria-label={node.text || 'Breadcrumb'}>
    <ol className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0 text-sm text-muted-foreground">{crumbs.map((crumb, index) => index === crumbs.length - 1
      ? <li key={index} className="font-medium text-foreground" aria-current="page">{crumb.label}</li>
      : <li key={index} className="flex items-center gap-1.5">{crumb.target ? <button type="button" className="cursor-pointer border-0 bg-transparent p-0 text-sm text-primary underline-offset-2 hover:underline" onClick={() => run(crumb)}>{crumb.label}</button> : <span>{crumb.label}</span>}<span aria-hidden="true">/</span></li>)}</ol>
    {note && <p className="m-0 mt-1 text-xs text-muted-foreground" role="status">{note}</p>}
  </nav>;
}

/** One DX read for the open case through the app's caller, once per case (the app passes a new live object on every
 *  render). `null` while loading, [] when Pega answered with none or the read failed (`failed` says which). */
function useCaseList(live: LiveCase, paths: string[], pick: (data: any) => any[]): { rows: any[] | null; failed: boolean } {
  const caseKey = String(live.info?.ID ?? '');
  const [state, setState] = useState<{ rows: any[] | null; failed: boolean }>({ rows: null, failed: false });
  const call = useRef(live.call);
  call.current = live.call;
  const key = paths.join('|');
  useEffect(() => {
    if (!caseKey || !call.current) return undefined;
    let alive = true;
    setState({ rows: null, failed: false });
    Promise.all(paths.map(path => call.current!('GET', 'cases/' + encodeURIComponent(caseKey) + '/' + path))).then(answers => {
      const failed = answers.some(answer => answer.status < 200 || answer.status >= 300);
      if (alive) setState({ rows: answers.flatMap(answer => answer.status >= 200 && answer.status < 300 ? pick(answer.data) : []), failed });
    }, () => { if (alive) setState({ rows: [], failed: true }); });
    return () => { alive = false; };
  }, [caseKey, key]); // paths and pick are read once per case (key)
  return state;
}
const firstListOf = (data: any): any[] => Array.isArray(data) ? data : (Object.values(data ?? {}).find(value => Array.isArray(value)) as any[] | undefined) ?? [];
/** The open case's participants in the app (DX cases/{ID}/participants, Pega's answer data.content.pyParticipants on
 *  26.1, as the published template reads it), never the design's sample people (live RC-15003 it showed "Priya Shah"). */
function PeopleLive({ node, live }: { node: StudioNode; live: LiveCase }) {
  const { rows, failed } = useCaseList(live, ['participants'], data => firstListOf(data?.data?.content?.pyParticipants ?? data?.participants ?? []));
  return <section className="grid gap-2" aria-label={node.text || 'Stakeholders'} aria-busy={rows === null}>
    <p className="m-0 text-sm font-semibold">{node.text}</p>
    {rows === null ? <p className="m-0 text-sm text-muted-foreground">Loading…</p>
      : rows.length ? <ul className="m-0 grid list-none gap-1 p-0">{rows.map((item, index) => <li key={String(item.ID ?? index)} className="text-sm"><span className="font-medium">{clean(item.pyFullName ?? item.name)}</span> <span className="text-muted-foreground">{[clean(item.pyPartyLabel ?? item.pxPartyRole), clean(item.pyEmail1)].filter(Boolean).join(' · ')}</span></li>)}</ul>
      : <p className="m-0 text-sm text-muted-foreground">{failed ? 'Could not read the participants from Pega.' : 'No participants.'}</p>}
  </section>;
}
/** The open case's parents and children in the app (DX cases/{ID}/ancestors and /descendants, as the published
 *  template reads them); each opens its case. Never the design's sample cases (live RC-15003: RC-12, RC-13). */
function HierarchyLive({ node, live }: { node: StudioNode; live: LiveCase }) {
  const parents = useCaseList(live, ['ancestors'], firstListOf);
  const children = useCaseList(live, ['descendants'], firstListOf);
  const rows = parents.rows && children.rows ? [...parents.rows.map(item => ({ item, role: 'Parent' })), ...children.rows.map(item => ({ item, role: 'Child' }))] : null;
  const open = (id: string) => { if (live.openCase) live.openCase(id); };
  return <section className="grid gap-2" aria-label={node.text || 'Case hierarchy'} aria-busy={rows === null}>
    <p className="m-0 text-sm font-semibold">{node.text}</p>
    {rows === null ? <p className="m-0 text-sm text-muted-foreground">Loading…</p>
      : rows.length ? <ul className="m-0 grid list-none gap-1 p-0">{rows.map(({ item, role }, index) => <li key={String(item.ID ?? index)} className="text-sm">
        {live.openCase && item.ID ? <button type="button" className="cursor-pointer border-0 bg-transparent p-0 text-sm text-primary underline-offset-2 hover:underline" onClick={() => open(String(item.ID))}>{clean(item.name ?? item.ID)}</button> : <span>{clean(item.name ?? item.ID)}</span>}
        <span className="text-muted-foreground"> {[role, clean(item.businessID ?? String(item.ID ?? '').split(' ').pop()), clean(item.status)].filter(Boolean).join(' · ')}</span></li>)}</ul>
      : <p className="m-0 text-sm text-muted-foreground">{parents.failed || children.failed ? 'Could not read the case hierarchy from Pega.' : 'No parent or child cases.'}</p>}
  </section>;
}

/** The open case's pictures (and PDFs, when the design asks for them) in the app: each opens in a window, or shows in the
 *  page. A file is read as the signed-in user when it is shown, not before: a case may hold many. */
function FilesLive({ node, live }: { node: StudioNode; live: LiveCase }) {
  const pdfs = node.options?.files === 'pictures and PDFs';
  const inPage = node.options?.opens === 'in the page';
  const nameOf = (item: Record<string, any>) => String(item.fileName ?? item.name ?? '');
  const isPdf = (item: Record<string, any>) => /\.pdf$/i.test(nameOf(item));
  const files = (live.attachments ?? []).filter(item => item.type !== 'URL' && (/\.(png|jpe?g|gif|webp|bmp)$/i.test(nameOf(item)) || (pdfs && isPdf(item))));
  const [chosen, setChosen] = useState('');
  const [read, setRead] = useState<{ id: string; url: string; note: string }>({ id: '', url: '', note: '' });
  const box = useRef<HTMLDialogElement>(null);
  const shown = files.find(item => String(item.ID) === chosen) ?? (inPage ? files[0] : undefined);
  const shownId = shown ? String(shown.ID) : '';
  const readFile = live.file;
  useEffect(() => {
    if (!shown || !readFile) return undefined;
    let url = '', here = true;
    readFile(shown).then(blob => {
      if (!here) return;
      const ext = nameOf(shown).split('.').pop()!.toLowerCase();
      url = URL.createObjectURL(new Blob([blob], { type: isPdf(shown) ? 'application/pdf' : `image/${ext === 'jpg' ? 'jpeg' : ext}` }));
      setRead({ id: shownId, url, note: '' });
    }, error => { if (here) setRead({ id: shownId, url: '', note: error instanceof Error ? error.message : String(error) }); });
    // The address ends here: a file opened again must not start with it.
    return () => { here = false; if (url) URL.revokeObjectURL(url); setRead({ id: '', url: '', note: '' }); };
  }, [shownId]);
  useEffect(() => { const dialog = box.current; if (!inPage && dialog) { if (shown && !dialog.open) dialog.showModal?.(); else if (!shown && dialog.open) dialog.close(); } }, [shownId, inPage]);
  const caption = shown ? clean(shown.name ?? shown.fileName) : '';
  const ready = read.id === shownId;
  const save = () => { setRead(now => ({ ...now, note: '' })); void live.download?.(shown!).catch(error => setRead(now => ({ ...now, note: error instanceof Error ? error.message : String(error) }))); };
  const body = shown && <>
    {ready && read.url ? isPdf(shown) ? <iframe key={shownId} className="h-[70vh] w-full rounded-md border" src={read.url} title={caption} />
      : <img className="mx-auto block max-h-[70vh] max-w-full rounded-md" src={read.url} alt={caption} />
      : !(ready && read.note) && <p className="m-0 text-sm text-muted-foreground" role="status">Loading the file…</p>}
    {ready && read.note && <p className="m-0 text-sm text-destructive" role="alert">{read.note}</p>}
  </>;
  const plain = 'inline-flex min-h-9 cursor-pointer items-center rounded-md border bg-background px-3 text-sm';
  return <section className="grid gap-2" aria-label={node.text || 'Pictures'}>
    <p className="m-0 text-sm font-semibold">{node.text}</p>
    {files.length ? <ul className="m-0 flex list-none flex-wrap gap-2 p-0">{files.map(item => <li key={String(item.ID)}>
      <button type="button" className={`${plain} ${inPage && String(item.ID) === shownId ? 'font-semibold ring-2 ring-ring' : ''}`} aria-pressed={inPage ? String(item.ID) === shownId : undefined} disabled={!readFile}
        onClick={() => setChosen(String(item.ID))}>{clean(item.name ?? item.fileName)}</button>
    </li>)}</ul> : <p className="m-0 text-sm text-muted-foreground">{pdfs ? 'No pictures or PDFs attached to this case yet.' : 'No pictures attached to this case yet.'}</p>}
    {inPage ? shown && <>{body}<div><button type="button" className={plain} disabled={!live.download} onClick={save}>Download</button></div></>
      : <dialog ref={box} aria-label={caption} className="m-auto w-[min(60rem,92vw)] rounded-xl border bg-card p-4 text-card-foreground" onClose={() => setChosen('')}>
        <div className="grid gap-3"><p className="m-0 text-base font-semibold">{caption}</p>{body}
          <div className="flex justify-end gap-2"><button type="button" className={plain} disabled={!live.download} onClick={save}>Download</button><button type="button" className={plain} onClick={() => box.current?.close()}>Close</button></div></div>
      </dialog>}
  </section>;
}

/** The app's menu designed in the studio (App navigation): the current page highlighted, every item opens its page. */
export function AppNav({ node, active, go }: { node: StudioNode; active: string; go: (target: string) => Promise<void> | void }) {
  const [error, setError] = useState('');
  const targets = String(node.detail).split('\n').filter(line => line.trim()).map(line => { const [label = '', target = ''] = line.split('|').map(part => part.trim()); return (target || label).toLowerCase().startsWith('create:') ? target : (target || label).toLowerCase(); });
  const current = targets.indexOf(active) + 1;
  const run = async (target: string) => {
    setError('');
    try { await go(target); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  };
  return <div className={`studio-app-menu studio-app-menu-${node.options?.look === 'card' ? 'card' : 'panel'}`}
    onClick={event => { const item = (event.target as HTMLElement).closest('[data-studio-nav]'); if (item) void run(item.getAttribute('data-studio-nav') ?? ''); }}
    onKeyDown={event => { const item = (event.target as HTMLElement).closest('[data-studio-nav]'); if (item && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); void run(item.getAttribute('data-studio-nav') ?? ''); } }}>
    <div className="h-full" dangerouslySetInnerHTML={{ __html: richMarkup({ ...node, value: current || 0 }) }} />
    {error && <p className="studio-flow-error studio-app-menu-error" role="alert"><span>{error}</span><button type="button" aria-label="Dismiss" onClick={() => setError('')}>×</button></p>}
  </div>;
}
