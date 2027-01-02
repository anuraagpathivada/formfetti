// The Case cockpit: the exported app's case page (Case flows → App pages → Case page, layout Cockpit). What a case is,
// where it stands and how it ended, from the data the case page already reads through the DX API:
// - GET cases/{key}?viewType=none: caseInfo (businessID, caseTypeName, status, stageID, stages[] with entryTime and
//   visited_status, assignments, createTime, lastUpdateTime, createdBy) and content = the case summary view's
//   properties (live 26.1.1, 2026-12-22, RU-5002).
// - D_pyWorkHistory rows: pxTimeCreated, pyPerformer, pyMessageKey, pyMemo (same probe).
// Nothing here is invented: stage dates and durations come only from Pega's entryTime values; a history sentence is
// reworded only when it matches one of the patterns Pega wrote in that probe, anything else is shown as Pega wrote it.
//
// No imports: exporters ship this file as src/cockpit.ts (src/runtime/studio-cockpit-source.ts, scripts/sync-runtime.mjs).

/** One header field: a label and the case property it shows (".Property" or "Page.Property"). */
export interface CockpitField { label: string; property: string }

/** The cockpit's settings, as App pages keeps them. Missing = Pega's summary decides. */
export interface CockpitSettings { title?: string; fields?: string }

const PROPERTY = /^\.?[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/;
/** Properties Pega keeps on every case: never offered as header fields when Pega's summary decides. */
const SYSTEM = /^(px|py|pz)(?=[A-Z])|^(classID|ID)$/;
/** Names that reach an object's prototype, never case properties. */
const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);
export const MAX_FIELDS = 5;

/** "RecipeCollection" → "Recipe collection"; "Recipe.RecipeName" → "Recipe name"; ".pyStatusWork" → "Status work". */
export function humanise(property: string): string {
  const last = property.replace(/^\./, '').split('.').pop() ?? '';
  const words = last.replace(/^(px|py|pz)(?=[A-Z])/, '').replace(/_/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').trim();
  if (!words) return last;
  const lower = words.split(' ').map((word, index) => (index && !/^[A-Z0-9]{2,}$/.test(word) ? word.toLowerCase() : word)).join(' ');
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/** The property name without its leading dot, or '' when it is not a property name. */
export function propertyName(text: string): string {
  const name = text.trim();
  if (!PROPERTY.test(name)) return '';
  const bare = name.replace(/^\./, '');
  return bare.split('.').some(part => UNSAFE.has(part)) ? '' : bare;
}

/** Header field lines: "Label | .Property" or ".Property" (label from the name). Unknown lines are dropped; at most 5. */
export function parseFields(text: string | undefined): CockpitField[] {
  const fields: CockpitField[] = [];
  for (const line of String(text ?? '').split('\n')) {
    const parts = line.split('|').map(part => part.trim());
    const property = propertyName(parts.length > 1 ? parts[1] : parts[0]);
    if (!property || fields.some(field => field.property === property)) continue;
    fields.push({ label: (parts.length > 1 && parts[0]) || humanise(property), property });
    if (fields.length === MAX_FIELDS) break;
  }
  return fields;
}

/** Problems with the settings, in the studio's words ([] when fine). */
export function settingsProblems(settings: CockpitSettings | undefined): string[] {
  const problems: string[] = [];
  if (settings?.title?.trim() && !propertyName(settings.title)) problems.push(`Title: "${settings.title.trim()}" is not a property name (e.g. .ClaimTitle).`);
  const lines = String(settings?.fields ?? '').split('\n').map(line => line.trim()).filter(Boolean);
  const bad = lines.filter(line => { const parts = line.split('|').map(part => part.trim()); return !propertyName(parts.length > 1 ? parts[1] : parts[0]); });
  if (bad.length) problems.push(`Header fields: ${bad.map(line => `"${line}"`).join(', ')} ${bad.length === 1 ? 'is' : 'are'} not "Label | .Property" or ".Property".`);
  if (lines.length - bad.length > MAX_FIELDS) problems.push(`Header fields: only the first ${MAX_FIELDS} are shown.`);
  return problems;
}

/** A value inside the case's content by a dotted property name; undefined when a page on the way is missing. */
export function valueAt(content: unknown, property: string): unknown {
  let value: unknown = content;
  for (const part of property.replace(/^\./, '').split('.')) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    if (!Object.prototype.hasOwnProperty.call(value, part)) return undefined;
    value = (value as Record<string, unknown>)[part];
  }
  return value;
}

const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A record (a data reference's page) as one line: its pyLabel, else its first property named …Name, …Title or …Label;
 *  '' otherwise (another text of the record would be an arbitrary pick). */
function recordText(record: Record<string, unknown>): string {
  if (typeof record.pyLabel === 'string' && record.pyLabel.trim()) return record.pyLabel.trim();
  const named = Object.entries(record).find(([key, value]) => !SYSTEM.test(key) && /(Name|Title|Label)$/.test(key) && typeof value === 'string' && value.trim());
  return named ? String(named[1]).trim() : '';
}

/** A case value as text: '' when empty; Yes/No; a date-time through formatWhen; a record by its name; a list by count. */
export function valueText(value: unknown, formatWhen: (iso: string) => string = iso => iso): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'string') {
    const text = value.trim();
    if (ISO_DATE_TIME.test(text)) return formatWhen(text);
    if (ISO_DATE.test(text)) { const [year, month, day] = text.split('-').map(Number); return new Date(year, month - 1, day).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); }
    return text === 'true' ? 'Yes' : text === 'false' ? 'No' : text;
  }
  if (Array.isArray(value)) {
    const items = value.map(item => (item && typeof item === 'object' ? recordText(item as Record<string, unknown>) : valueText(item, formatWhen))).filter(Boolean);
    if (!value.length) return '';
    return items.length === value.length && items.length <= 3 ? items.join(', ') : `${value.length} ${value.length === 1 ? 'item' : 'items'}`;
  }
  if (typeof value === 'object') return recordText(value as Record<string, unknown>);
  return '';
}

/** The header fields: the configured ones, else Pega's summary (the case's own content minus Pega's system properties,
 *  the title and empty values: an unset summary property is not worth a header slot). */
export function headerFields(content: Record<string, unknown> | undefined, settings: CockpitSettings | undefined): CockpitField[] {
  const configured = parseFields(settings?.fields);
  if (configured.length) return configured;
  const title = propertyName(settings?.title ?? '') || titleProperty(content, undefined);
  return Object.keys(content ?? {})
    .filter(key => !SYSTEM.test(key) && key !== title && valueText((content as Record<string, unknown>)[key]))
    .filter(key => { const value = (content as Record<string, unknown>)[key]; return !(Array.isArray(value) && value.some(item => item && typeof item === 'object')); })
    .slice(0, MAX_FIELDS)
    .map(property => ({ label: humanise(property), property }));
}

/** The property that names the case when no title is set: the summary's first non-empty one whose name ends in Title. */
export function titleProperty(content: Record<string, unknown> | undefined, settings: CockpitSettings | undefined): string {
  const set = propertyName(settings?.title ?? '');
  if (set) return set;
  return Object.keys(content ?? {}).find(key => !SYSTEM.test(key) && /Title$/.test(key) && valueText((content as Record<string, unknown>)[key])) ?? '';
}

/** The case's title: the title property's value, else a summary "…Title" value, else its ID. */
export function caseTitle(info: { businessID?: unknown; ID?: unknown; content?: Record<string, unknown> } & Record<string, unknown>, settings: CockpitSettings | undefined): string {
  const property = titleProperty(info.content, settings);
  const text = property ? valueText(valueAt(info.content, property)) : '';
  return text || String(info.businessID ?? info.ID ?? '');
}

export type Tone = 'new' | 'open' | 'pending' | 'done' | 'stopped';
/** Pega's work status as a tone and words: "Resolved-Completed" → done "Completed", "Resolved-Rejected" → stopped
 *  "Rejected", "Pending-Approval" → pending "Pending approval", "New" → new, anything else → open as Pega wrote it. */
export function statusOf(status: unknown): { tone: Tone; words: string; finished: boolean } {
  const text = String(status ?? '').trim();
  const resolved = /^Resolved-(.+)$/i.exec(text);
  // Completed reads as done; Rejected, Withdrawn, Cancelled as stopped; any other ending (Pega's Resolved-Unspecified, seen
  // live on Motor Claims M-12004) says only that it is resolved.
  if (resolved) {
    if (/^complete/i.test(resolved[1])) return { tone: 'done', words: 'Completed', finished: true };
    if (/^(reject|withdraw|cancel)/i.test(resolved[1])) return { tone: 'stopped', words: resolved[1].replace(/-/g, ' '), finished: true };
    return { tone: 'done', words: 'Resolved', finished: true };
  }
  const pending = /^Pending-(.+)$/i.exec(text);
  if (pending) return { tone: 'pending', words: `Pending ${pending[1].replace(/-/g, ' ').toLowerCase()}`, finished: false };
  if (/^new$/i.test(text)) return { tone: 'new', words: 'New', finished: false };
  return { tone: 'open', words: text || 'Open', finished: false };
}

export interface TrackStage {
  id: string; name: string; state: 'done' | 'current' | 'later' | 'skipped'; entered?: string; took?: number; alternate: boolean;
  /** The stage a finished case ended in: the tone of its final status (a case can complete in an alternate stage). */
  ended?: Tone;
}

/** The stage track: Pega's primary stages in order, plus an alternate stage only when the case is in it. A stage is
 *  done when Pega says visited_status "completed", current when it is the case's stageID, later otherwise. entered is
 *  Pega's entryTime; took (ms) runs to the next stage Pega entered after it, so it exists only for finished stages, and
 *  only for a stage the history shows entered once (Pega keeps one entryTime per stage: after a rework loop it could
 *  belong to another visit, so no duration is shown then). */
export function stageTrack(info: Record<string, unknown>, history: readonly Record<string, unknown>[] = []): TrackStage[] {
  const stages = Array.isArray(info.stages) ? info.stages as Record<string, unknown>[] : [];
  const status = statusOf(info.status);
  const finished = status.finished;
  const names = stages.map(stage => String(stage.name ?? '')).filter(Boolean);
  const entered = new Map<string, number>();
  for (const row of history) { const entry = historyEntry(row, names); if (entry.kind === 'stage' && entry.stage) entered.set(entry.stage, (entered.get(entry.stage) ?? 0) + 1); }
  const entries = stages
    .map(stage => ({ id: String(stage.ID ?? ''), time: Date.parse(String(stage.entryTime ?? '')) }))
    .filter(entry => Number.isFinite(entry.time))
    .sort((a, b) => a.time - b.time);
  return stages
    .filter(stage => stage.type !== 'Alternate' || stage.ID === info.stageID)
    .map(stage => {
      const id = String(stage.ID ?? '');
      const current = id === String(info.stageID ?? '');
      const visited = String(stage.visited_status ?? '') === 'completed';
      const since = typeof stage.entryTime === 'string' && Number.isFinite(Date.parse(stage.entryTime)) ? stage.entryTime : undefined;
      const at = entries.findIndex(entry => entry.id === id);
      const next = at >= 0 ? entries[at + 1] : undefined;
      // A stage a finished case never entered was skipped, not "not yet".
      const state: TrackStage['state'] = current && !finished ? 'current' : visited || (current && finished) ? 'done' : finished && !since ? 'skipped' : 'later';
      const once = (entered.get(String(stage.name ?? '')) ?? 0) <= 1;
      const took = state === 'done' && since && next && once ? next.time - Date.parse(since) : undefined;
      return { id, name: String(stage.name ?? id), state, entered: since, took: took !== undefined && took >= 0 ? took : undefined, alternate: stage.type === 'Alternate', ...(current && finished ? { ended: status.tone } : {}) };
    });
}

/** The track's one-line summary: "Stage 2 of 5 · since <when>" while open; "3 of 5 stages done (2 skipped) · 2 days from
 *  start to finish" once finished (start = Pega's createTime, end = the closing row's time, else lastUpdateTime). */
export function progressText(info: Record<string, unknown>, track: readonly TrackStage[], closedAt: string | undefined, when: (iso: string) => string): string {
  if (!track.length) return '';
  if (statusOf(info.status).finished) {
    const done = track.filter(stage => stage.state === 'done').length;
    const skipped = track.filter(stage => stage.state === 'skipped').length;
    const start = Date.parse(String(info.createTime ?? ''));
    const end = Date.parse(String(closedAt ?? info.lastUpdateTime ?? ''));
    const span = Number.isFinite(start) && Number.isFinite(end) && end >= start ? ` · ${durationText(end - start)} from start to finish` : '';
    return `${done} of ${track.length} stages done${skipped ? ` (${skipped} skipped)` : ''}${span}`;
  }
  const at = track.findIndex(stage => stage.state === 'current');
  if (at < 0) return '';
  const entered = track[at].entered;
  return `Stage ${at + 1} of ${track.length}${entered ? ` · since ${when(entered)}` : ''}`;
}

/** A duration in words: "under a minute", "12 min", "3 h 5 min", "2 days". */
export function durationText(ms: number): string {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return 'under a minute';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  return `${Math.floor(hours / 24)} days`;
}

export type HistoryKind = 'created' | 'done' | 'stage' | 'status' | 'routing' | 'system' | 'other';
export interface HistoryEntry { time: string; who: string; text: string; kind: HistoryKind; folded: boolean; original: string; stage?: string }

/** Pega's history sentences the cockpit rewords (written by Pega 26.1.1, live 2026-12-22, RU-5002; 2026-12-23, M-16005). Routing and the
 *  system's own clean-up are folded behind "Show everything"; every other line is shown, unknown ones as written. */
const PATTERNS: { test: RegExp; kind: HistoryKind; text: (match: RegExpExecArray) => string }[] = [
  { test: /^Item created\.?$/i, kind: 'created', text: () => 'Case created' },
  // An approval step: "… performing a "Approval" with the outcome: "Approved"." (Motor Claims, live 2026-12-23).
  { test: /^Assignment to "(.+)" completed by performing an? "([^"]+)" with the outcome: "([^"]+)"\.?$/i, kind: 'done', text: match => `${match[2]}: ${match[3]}` },
  { test: /^Assignment to "(.+)" completed by performing an? "([^"]+)"\.?$/i, kind: 'done', text: match => `Completed ${match[2]}` },
  { test: /^Assigned to (.+?) to "(.+)"\s*\.?$/i, kind: 'routing', text: match => `Waiting on ${match[1]}` },
  // Pega's routing when the assignee is away; the sentence names operator IDs, which may be email addresses (live
  // 2026-12-23), so neither is shown.
  { test: /^This assignment has been reassigned to Operator .+, as .+ is unavailable\.?$/i, kind: 'routing', text: () => 'Passed to someone else (the assignee was away)' },
  { test: /^Status changed to (.+?)\.?$/i, kind: 'status', text: match => `Status: ${statusOf(match[1]).words}` },
  { test: /^Unfinished assignments were cleaned up by the system\b/i, kind: 'system', text: () => 'Open tasks closed by Pega' },
];
const FOLDED: HistoryKind[] = ['routing', 'system'];

const MOVED = /^Case moved from (.+?)( via automatic stage transition)?\.?$/i;

/** The stage a "Case moved from A to B" sentence names as B: the one stage name the sentence ends with. A stage name
 *  may itself hold " to " ("Return to sender"), so without the case's stage names only a sentence with one " to " is
 *  read; anything else is shown as Pega wrote it. */
function movedTo(body: string, stageNames: readonly string[]): string {
  if (stageNames.length) {
    const ends = stageNames.filter(name => body.endsWith(` to ${name}`));
    return ends.length === 1 ? ends[0] : ends.length > 1 ? ends.reduce((a, b) => (b.length > a.length ? b : a)) : '';
  }
  const parts = body.split(' to ');
  return parts.length === 2 ? parts[1] : '';
}

/** One history row as the cockpit shows it. The original sentence stays with it (shown with "Show everything"). */
export function historyEntry(row: Record<string, unknown>, stageNames: readonly string[] = []): HistoryEntry {
  const pick = (value: unknown) => (typeof value === 'string' && value.trim() && value !== 'null' ? value.trim() : '');
  const original = pick(row.pyMessageKey) || pick(row.pyMemo);
  const moved = MOVED.exec(original);
  if (moved) {
    const stage = movedTo(moved[1], stageNames);
    if (stage) return { time: String(row.pxTimeCreated ?? ''), who: pick(row.pyPerformer), text: `Moved to ${stage}`, kind: 'stage', folded: false, original, stage };
  }
  for (const pattern of PATTERNS) {
    const match = pattern.test.exec(original);
    if (match) return { time: String(row.pxTimeCreated ?? ''), who: pick(row.pyPerformer), text: pattern.text(match), kind: pattern.kind, folded: FOLDED.includes(pattern.kind), original };
  }
  return { time: String(row.pxTimeCreated ?? ''), who: pick(row.pyPerformer), text: original || '(no text)', kind: 'other', folded: false, original };
}

/** The heading of history rows whose time Pega did not record in a readable form (listed last). */
export const NO_TIME = 'Time not recorded';
const timeOf = (entry: HistoryEntry) => { const time = Date.parse(entry.time); return Number.isFinite(time) ? time : -Infinity; };

/** History newest first, grouped by day (the day key comes from dayOf, so the reader's time zone decides). */
export function historyDays(rows: readonly Record<string, unknown>[], dayOf: (iso: string) => string, all = false, stageNames: readonly string[] = []): { day: string; entries: HistoryEntry[] }[] {
  const entries = rows.map(row => historyEntry(row, stageNames)).filter(entry => all || !entry.folded).sort((a, b) => timeOf(b) - timeOf(a) || 0);
  const days: { day: string; entries: HistoryEntry[] }[] = [];
  for (const entry of entries) {
    const day = Number.isFinite(Date.parse(entry.time)) ? dayOf(entry.time) || NO_TIME : NO_TIME;
    const last = days[days.length - 1];
    if (last && last.day === day) last.entries.push(entry); else days.push({ day, entries: [entry] });
  }
  return days;
}

/** Who opened the case and who closed it, by name, from Pega's history (caseInfo's createdBy/lastUpdatedBy are operator
 *  IDs, which may be email addresses: seen live on Motor Claims M-12004). Opened: the performer of its "Item created"
 *  row only (no such row in the rows read: no name). Closed: the time and performer of its newest "Status changed to
 *  Resolved-…" row (none: nothing, the page then says when it was last updated). */
export function peopleOf(rows: readonly Record<string, unknown>[]): { opened: string; closed?: { who: string; time: string } } {
  const entries = rows.map(row => historyEntry(row)).filter(entry => Number.isFinite(Date.parse(entry.time))).sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
  const created = entries.find(entry => entry.kind === 'created');
  const closing = entries.filter(entry => entry.kind === 'status' && /^Status changed to Resolved-/i.test(entry.original)).pop();
  return { opened: created?.who ?? '', ...(closing ? { closed: { who: closing.who, time: closing.time } } : {}) };
}

/** How many history rows "Show everything" adds. */
export const foldedCount = (rows: readonly Record<string, unknown>[]) => rows.map(row => historyEntry(row)).filter(entry => entry.folded).length;

/** The cockpit's styles: theme variables of the app (shadcn names) with plain fallbacks, motion only when allowed. */
export const COCKPIT_CSS = `
.ck { --ck-gap: 16px; display: grid; gap: var(--ck-gap); color: var(--foreground, #0f172a); }
.ck-card { background: var(--card, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: calc(var(--radius, 10px) + 4px); padding: 20px; }
.ck-head { display: grid; gap: 16px; position: relative; overflow: hidden; }
.ck-head::before { content: ''; position: absolute; inset: 0 0 auto 0; height: 4px; background: var(--primary, #4f46e5); }
.ck-kicker { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: 12px; color: var(--muted-foreground, #64748b); }
.ck-kicker b { font-weight: 600; color: var(--foreground, #0f172a); }
.ck-title-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
.ck-title { margin: 0; font-size: 26px; line-height: 1.2; font-weight: 600; letter-spacing: -.01em; flex: 1 1 280px; }
/* An app look may size every heading with !important (body h1/h2 of the shell's font kit): the cockpit keeps its own. */
body .ck h1.ck-title { font-size: 26px !important; line-height: 1.2 !important; font-weight: 600 !important; }
body .ck .ck-section-head h2 { font-size: 15px !important; line-height: 1.3 !important; font-weight: 600 !important; }
.ck-status { display: inline-flex; align-items: center; gap: 8px; padding: 4px 8px; border-radius: 999px; font-size: 13px; font-weight: 600; border: 1px solid transparent; }
.ck-status svg { width: 14px; height: 14px; }
.ck-tone-new { background: color-mix(in srgb, var(--primary, #4f46e5) 10%, transparent); color: var(--primary, #4f46e5); }
.ck-tone-open { background: #eff6ff; color: #1d4ed8; }
.ck-tone-pending { background: #fffbeb; color: #b45309; }
.ck-tone-done { background: #ecfdf5; color: #047857; }
.ck-tone-stopped { background: #fef2f2; color: #b91c1c; }
.ck-primary { height: 38px; padding: 0 16px; border-radius: var(--radius, 10px); border: 0; background: var(--primary, #4f46e5); color: var(--primary-foreground, #fff); font: inherit; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; }
.ck-primary:focus-visible, .ck-link:focus-visible, .ck-toggle:focus-visible { outline: 2px solid var(--ring, #4f46e5); outline-offset: 2px; }
.ck-keys { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px 20px; margin: 0; padding-top: 14px; border-top: 1px solid var(--border, #e2e8f0); }
.ck-keys div { min-width: 0; }
.ck-keys dt { font-size: 12px; color: var(--muted-foreground, #64748b); margin-bottom: 2px; }
.ck-keys dd { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
.ck-empty { color: var(--muted-foreground, #64748b); font-weight: 400; }
.ck-track-card { padding: 0; }
.ck-progress { margin: 0; padding: 12px 20px 0; font-size: 13px; color: var(--muted-foreground, #64748b); }
.ck-progress b { color: var(--foreground, #0f172a); font-weight: 600; margin-right: 8px; }
.ck-track { display: flex; gap: 0; margin: 0; padding: 10px 20px 14px; list-style: none; overflow-x: auto; }
.ck-track li { flex: 1 1 0; min-width: 96px; display: grid; gap: 2px; padding: 0 10px 0 0; position: relative; align-content: start; }
.ck-track .ck-dot { width: 16px; height: 16px; border-radius: 999px; display: grid; place-items: center; background: var(--muted, #f1f5f9); color: var(--muted-foreground, #64748b); border: 2px solid var(--border, #e2e8f0); position: relative; z-index: 1; }
.ck-track .ck-dot svg { width: 10px; height: 10px; }
.ck-track li::after { content: ''; position: absolute; left: 16px; right: 0; top: 7px; height: 2px; background: var(--border, #e2e8f0); }
.ck-track li:last-child::after { display: none; }
.ck-track li.done .ck-dot { background: var(--primary, #4f46e5); border-color: var(--primary, #4f46e5); color: var(--primary-foreground, #fff); }
.ck-track li.done::after { background: var(--primary, #4f46e5); }
.ck-track li.current .ck-dot { background: var(--card, #fff); border-color: var(--primary, #4f46e5); box-shadow: 0 0 0 4px color-mix(in srgb, var(--primary, #4f46e5) 18%, transparent); }
.ck-track li.later b, .ck-track li.skipped b { color: var(--muted-foreground, #64748b); font-weight: 500; }
.ck-track li.later .ck-dot, .ck-track li.skipped .ck-dot { opacity: .6; }
.ck-track li.skipped b { text-decoration: line-through; text-decoration-color: color-mix(in srgb, currentColor 40%, transparent); }
.ck-track li.ended-stopped .ck-dot { background: #b91c1c; border-color: #b91c1c; }
.ck-track b { font-size: 13px; font-weight: 500; }
.ck-track li.current b { font-weight: 600; }
.ck-track small { font-size: 12px; color: var(--muted-foreground, #64748b); }
.ck-here { color: var(--primary, #4f46e5); font-weight: 600; }
.ck-banner { display: flex; align-items: center; gap: 12px; padding: 16px; border-radius: calc(var(--radius, 10px) + 4px); border: 1px solid; }
.ck-banner svg { width: 22px; height: 22px; flex: none; }
.ck-banner p { margin: 0; }
.ck-banner small { display: block; opacity: .8; }
.ck-banner.done { background: #ecfdf5; border-color: #a7f3d0; color: #065f46; }
.ck-banner.stopped { background: #fef2f2; border-color: #fecaca; color: #991b1b; }
.ck-waiting ul { margin: 8px 0 0; padding: 0; list-style: none; display: grid; gap: 8px; }
.ck-waiting li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 12px; border-radius: var(--radius, 10px); background: var(--muted, #f8fafc); }
.ck-grid { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: var(--ck-gap); align-items: start; }
@media (max-width: 860px) { .ck-grid { grid-template-columns: minmax(0, 1fr); } body .ck h1.ck-title { font-size: 22px !important; } }
/* Phones: the stage track reads top to bottom (no sideways scrolling), the line runs down beside the dots. */
@media (max-width: 560px) {
  .ck-track { flex-direction: column; gap: 14px; overflow: visible; }
  .ck-track li { min-width: 0; grid-template-columns: 24px 1fr; column-gap: 8px; row-gap: 0; padding: 0; }
  .ck-track li .ck-dot { grid-row: span 2; }
  .ck-track li::after { left: 10px; right: auto; top: 24px; bottom: -14px; width: 2px; height: auto; }
}
.ck-side { display: grid; gap: var(--ck-gap); }
/* Attachments and Pulse in the App shell's right pane: the cockpit's own column is all there is. */
.ck-grid.ck-one { grid-template-columns: minmax(0, 1fr); }
.ck-section-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0 0 12px; }
.ck-section-head h2 { margin: 0; font-size: 15px; font-weight: 600; }
.ck-toggle { border: 1px solid var(--border, #e2e8f0); background: transparent; color: var(--muted-foreground, #64748b); border-radius: 999px; padding: 4px 8px; font: inherit; font-size: 12px; cursor: pointer; }
.ck-toggle[aria-pressed="true"] { background: var(--muted, #f1f5f9); color: var(--foreground, #0f172a); }
.ck-details { display: grid; grid-template-columns: minmax(120px, auto) 1fr; gap: 8px 16px; margin: 0; }
.ck-details dt { color: var(--muted-foreground, #64748b); }
.ck-details dd { margin: 0; overflow-wrap: anywhere; }
.ck-day { font-size: 12px; font-weight: 600; color: var(--muted-foreground, #64748b); margin: 16px 0 4px; }
.ck-day:first-of-type { margin-top: 0; }
.ck-history { list-style: none; margin: 0; padding: 0 0 0 16px; border-left: 2px solid var(--border, #e2e8f0); display: grid; gap: 12px; }
.ck-history li { position: relative; display: grid; gap: 1px; }
.ck-history li::before { content: ''; position: absolute; left: -20px; top: 6px; width: 10px; height: 10px; border-radius: 999px; background: var(--card, #fff); border: 2px solid var(--border, #cbd5e1); }
.ck-history li.done::before, .ck-history li.created::before { border-color: var(--primary, #4f46e5); background: var(--primary, #4f46e5); }
.ck-history li.stage::before { border-color: var(--primary, #4f46e5); }
.ck-history li.folded span { color: var(--muted-foreground, #64748b); }
.ck-history q { display: block; quotes: none; font-size: 12px; color: var(--muted-foreground, #64748b); font-style: italic; }
.ck-history small { color: var(--muted-foreground, #64748b); font-size: 12px; }
.ck-drop { display: grid; place-items: center; gap: 4px; padding: 16px; border: 1.5px dashed var(--border, #cbd5e1); border-radius: var(--radius, 10px); color: var(--muted-foreground, #64748b); text-align: center; cursor: pointer; }
.ck-drop:focus-within { outline: 2px solid var(--ring, #4f46e5); outline-offset: 2px; }
.ck-drop input { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
.ck-drop { position: relative; }
.ck-drop.over { border-color: var(--primary, #4f46e5); background: color-mix(in srgb, var(--primary, #4f46e5) 6%, transparent); color: var(--foreground, #0f172a); }
.ck-files { list-style: none; margin: 0 0 12px; padding: 0; display: grid; gap: 8px; }
.ck-files li { display: flex; gap: 8px; align-items: baseline; justify-content: space-between; }
.ck-files small { color: var(--muted-foreground, #64748b); font-size: 12px; }
.ck-chat { list-style: none; margin: 0 0 12px; padding: 0; display: grid; gap: 8px; max-height: 360px; overflow-y: auto; }
.ck-chat li { display: grid; grid-template-columns: 28px 1fr; gap: 8px; }
.ck-avatar { width: 28px; height: 28px; border-radius: 999px; display: grid; place-items: center; font-size: 12px; font-weight: 600; background: color-mix(in srgb, var(--primary, #4f46e5) 14%, transparent); color: var(--primary, #4f46e5); }
.ck-bubble { background: var(--muted, #f1f5f9); border-radius: 4px 12px 12px 12px; padding: 8px 12px; overflow-wrap: anywhere; }
.ck-bubble small { display: block; color: var(--muted-foreground, #64748b); font-size: 12px; margin-bottom: 2px; }
.ck-compose { display: flex; gap: 8px; }
.ck-compose input { flex: 1; min-width: 0; height: 36px; padding: 0 12px; border-radius: var(--radius, 10px); border: 1px solid var(--input, #e2e8f0); background: var(--background, #fff); color: inherit; font: inherit; }
.ck-compose button { height: 36px; padding: 0 16px; border-radius: var(--radius, 10px); border: 1px solid var(--border, #e2e8f0); background: var(--card, #fff); color: inherit; font: inherit; cursor: pointer; }
.ck-link { border: 0; background: none; padding: 0; color: var(--primary, #4f46e5); font: inherit; font-weight: 600; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
.ck-note { margin: 0; color: var(--muted-foreground, #64748b); }
.dark .ck-tone-open { background: #172554; color: #bfdbfe; }
.dark .ck-tone-pending { background: #451a03; color: #fde68a; }
.dark .ck-tone-done, .dark .ck-banner.done { background: #022c22; color: #a7f3d0; border-color: #065f46; }
.dark .ck-tone-stopped, .dark .ck-banner.stopped { background: #450a0a; color: #fecaca; border-color: #7f1d1d; }
@media (prefers-reduced-motion: no-preference) {
  .ck > * { animation: ck-rise .32s cubic-bezier(.2, .7, .2, 1) both; }
  .ck > *:nth-child(2) { animation-delay: .04s; } .ck > *:nth-child(3) { animation-delay: .08s; } .ck > *:nth-child(4) { animation-delay: .12s; }
  .ck-primary, .ck-toggle, .ck-drop { transition: background-color .15s, border-color .15s, transform .15s; }
  .ck-primary:hover { transform: translateY(-1px); }
  .ck-track li.current .ck-dot { animation: ck-pulse 2.4s ease-in-out infinite; }
}
@keyframes ck-rise { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
@keyframes ck-pulse { 50% { box-shadow: 0 0 0 7px color-mix(in srgb, var(--primary, #4f46e5) 8%, transparent); } }
`;
