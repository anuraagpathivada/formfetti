// Case type workspace → All case types together: the step forms of every recorded case type of the application, laid out
// with one kit and one pattern, or by the person's own AI tool from one brief. Each screen becomes a new version on its
// step; nothing reaches Pega here. Every case type is then published by its own guarded run (src/redesign-guard.ts), so
// each one is previewed, and can be put back, by itself.
import { useId, useMemo, useState } from 'react';
import { ArrowRight, Loader2, Plus, Wand2 } from 'lucide-react';
import { layoutPatterns, patternLabel, REDESIGN_CHOICE_KEY, redesignScreen, screenOverview } from './case-redesign';
import type { LayoutPattern } from './case-redesign';
import { availableKits, builtInKits } from './design-kits';
import { MAX_VERSIONS, addRedesign, changesSeen, flowSteps, stepVersions } from './flow';
import type { CaseFlow } from './flow';
import { noRoomFor } from './limits';
import { canEditSpace } from './scope';
import { OwnToolRedesign } from './OwnToolRedesign';
import { liveProject } from './PegaConnect';
import type { ChangeFlows } from './redesign-change';
import type { Choice } from './RedesignCaseType';
import { readStoredJson, writeStoredJson } from './storage';
import { loadStoredDesign } from './store';
import type { Design } from './studio';

const CHOICE = 'constellation-studio.redesign.application';
const load = (id: string): Design | null => { try { return id ? loadStoredDesign(id) : null; } catch { return null; } };
const many = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
const LOOKS = { theme: 'Follow the app’s Pega theme', design: 'Keep the kit’s own colours' } as const;
const lookOf = (flowId: string) => readStoredJson<Partial<Choice>>(REDESIGN_CHOICE_KEY(flowId), {}).inPega === 'design' ? 'design' as const : 'theme' as const;
/** The count of checks is not shown here. */
const unchecked = () => ({ error: 0, warning: 0, info: 0 });

interface Props {
  /** Recorded case types, the made-up sample left out. */
  flows: readonly CaseFlow[];
  /** Case types of the connected application without a recording, and all of them ([] when not connected). */
  missing: readonly { id: string; name: string }[];
  known: readonly { id: string; name: string }[];
  /** Why a case type cannot be changed now ('' when it can): a teammate is editing it, or this person only looks. */
  blocked: (flowId: string) => string;
  changeFlows: ChangeFlows;
  go: (flowId: string, step: 'record' | 'redesign' | 'publish' | 'export') => void;
  record: (caseType: { id: string; name: string }) => void;
  /** Makes an empty case type and opens it at Record. */
  start: () => void;
}

export function RedesignApplication({ flows, missing, known, blocked, changeFlows, go, record, start }: Props) {
  const [choice, setChoiceState] = useState<Choice>(() => {
    // The look in Pega starts as the redesigned case types have it, when they agree.
    const looks = new Set(flows.filter(flow => flowSteps(flow).some(({ step }) => step.redesignId)).map(flow => lookOf(flow.id)));
    return { pattern: 'two-columns', kitId: 'kit-pega-cosmos', ...readStoredJson<Partial<Choice>>(CHOICE, {}), inPega: looks.size === 1 ? [...looks][0] : readStoredJson<Partial<Choice>>(CHOICE, {}).inPega ?? 'theme' };
  });
  const setChoice = (patch: Partial<Choice>) => setChoiceState(now => { const next = { ...now, ...patch }; writeStoredJson(CHOICE, next); return next; });
  const [ticks, setTicks] = useState<Readonly<Record<string, boolean>>>({});
  const [again, setAgain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<{ done?: string; problem?: string }>({});
  const ids = useId(), canEdit = canEditSpace();
  const kits = useMemo(() => availableKits(), []), kitList = useMemo(() => kits.map(item => item.kit), [kits]);
  const kit = kitList.find(item => item.id === choice.kitId) ?? builtInKits[0];
  const rows = useMemo(() => flows.map(flow => {
    const entries = screenOverview(flow, load, unchecked).filter(entry => load(entry.sourceId));
    const why = blocked(flow.id) || (!entries.length ? 'Nothing recorded yet' : flow.screens === 'recorded' ? 'Uses its recorded screens. Open it to change that' : '');
    // Another application's case type is only taken along when someone ticks it.
    const stranger = known.length > 0 && !!flow.caseTypeID && !known.some(type => type.id === flow.caseTypeID);
    return { flow, entries, why, stranger, done: entries.filter(entry => stepVersions(entry.step).length).length };
  }), [flows, known, blocked]);
  const chosen = useMemo(() => rows.filter(row => !row.why && (ticks[row.flow.id] ?? !row.stranger)), [rows, ticks]);
  const full = useMemo(() => chosen.flatMap(row => row.entries.filter(entry => stepVersions(entry.step).length >= MAX_VERSIONS).map(entry => `${row.flow.name} › ${entry.step.name}`)), [chosen]);
  const fits = (entry: (typeof rows)[number]['entries'][number]) => { const versions = stepVersions(entry.step).length; return again ? versions < MAX_VERSIONS : !versions; };
  const todo = chosen.map(row => ({ ...row, entries: row.entries.filter(fits) })).filter(row => row.entries.length);
  const count = todo.reduce((sum, row) => sum + row.entries.length, 0), designed = chosen.reduce((sum, row) => sum + row.done, 0);
  const otherLook = chosen.filter(row => row.done && lookOf(row.flow.id) !== choice.inPega).map(row => row.flow.name);
  const folder = useMemo(() => { const key = known.length ? liveProject()?.key ?? '' : ''; return { id: `application ${key}`.trim(), name: 'Whole application' }; }, [known]);

  /** The look in Pega belongs to the case type: its Publish step reads it there. */
  const keepLook = (flowIds: Iterable<string>, kitId: string) => { for (const id of flowIds) writeStoredJson(REDESIGN_CHOICE_KEY(id), { ...choice, kitId }); };
  async function redesign() {
    const noRoom = noRoomFor('design', count);
    if (noRoom) { setNotes({ problem: noRoom }); return; }
    setBusy(true); setNotes({});
    try {
      const made = new Map<string, number>();
      const { saved, problems } = await changeFlows(todo.map(row => row.flow.id), (latest, keep) => {
        let next = latest;
        // Read again: a teammate's last changes may have come in just now.
        for (const entry of screenOverview(latest, load, unchecked).filter(fits)) {
          const source = load(entry.sourceId);
          if (!source) continue;
          next = changesSeen(addRedesign(next, entry.step.id, keep(redesignScreen(source, { pattern: choice.pattern, look: { kit, inPega: choice.inPega } }))), entry.step.id);
          made.set(latest.id, (made.get(latest.id) ?? 0) + 1);
        }
        return next === latest ? latest : { ...next, screens: 'redesigned' };
      });
      keepLook(saved, kit.id);
      const total = [...saved].reduce((sum, id) => sum + (made.get(id) ?? 0), 0);
      setNotes({ done: total ? `${many(total, 'screen')} of ${many(saved.size, 'case type')} redesigned with ${kit.name}, ${patternLabel(choice.pattern).toLowerCase()}. Earlier versions are kept on each step.` : undefined, problem: problems.join(' ') || (total ? undefined : 'No screen was redesigned: the recordings are no longer here.') });
    } catch (error) { setNotes({ problem: error instanceof Error ? error.message : String(error) }); } finally { setBusy(false); }
  }

  if (!rows.length) return <div className="application-redesign"><section>
    <p>Record a case type first. Then give it, and every one after it, one look here.</p>
    <div className="dx-actions">{missing.slice(0, 6).map(type => <button type="button" key={type.id} className="button secondary" onClick={() => record(type)}>Record {type.name}</button>)}
      {!missing.length && <button type="button" className="button primary" onClick={start}><Plus size={14} />New case type</button>}</div>
  </section></div>;

  return <div className="application-redesign">
    <section aria-labelledby={`${ids}-types`}>
      <h3 id={`${ids}-types`}>Case types</h3>
      <ul className="app-types">{rows.map(({ flow, entries, done, why, stranger }) => <li key={flow.id}>
        <label className="check-label"><input type="checkbox" disabled={!!why} title={why || undefined} aria-describedby={`${ids}-${flow.id}`} checked={chosen.some(row => row.flow.id === flow.id)} onChange={event => { const on = event.target.checked; setTicks(now => ({ ...now, [flow.id]: on })); }} /> <b>{flow.name}</b></label>
        <span className="field-help" id={`${ids}-${flow.id}`}>{why ? `${why.replace(/\.$/, '')}.` : `${many(entries.length, 'form')} · ${done ? `${done} redesigned` : 'as recorded'}${stranger ? ' · not in the connected application' : ''}`}</span>
        <button type="button" className="button ghost small" aria-label={`${entries.length ? 'Open' : 'Record'} ${flow.name}`} onClick={() => go(flow.id, entries.length ? 'redesign' : 'record')}>{entries.length ? 'Open' : 'Record'}</button></li>)}
        {missing.map(type => <li key={type.id}><b className="app-missing">{type.name}</b><span className="field-help">In Pega, not recorded yet</span>
          {canEdit ? <button type="button" className="button ghost small" aria-label={`Record ${type.name}`} onClick={() => record(type)}>Record</button> : <span />}</li>)}</ul>
    </section>

    <section aria-labelledby={`${ids}-look`}>
      <h3 id={`${ids}-look`}>One look for all of them</h3>
      <div className="app-look">
        <label className="field-label">Design kit<select value={kit.id} onChange={event => setChoice({ kitId: event.target.value })}>{kits.map(item => <option key={item.kit.id} value={item.kit.id}>{item.kit.name}{item.draft ? ' (draft)' : ''}</option>)}</select></label>
        <label className="field-label">Layout<select value={choice.pattern} onChange={event => setChoice({ pattern: event.target.value as LayoutPattern })}>{layoutPatterns.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
        <label className="field-label">Look in Pega<select value={choice.inPega} onChange={event => setChoice({ inPega: event.target.value === 'design' ? 'design' : 'theme' })}>{(['theme', 'design'] as const).map(look => <option key={look} value={look}>{LOOKS[look]}</option>)}</select></label>
      </div>
      {otherLook.length > 0 && <p className="field-help" role="status">{otherLook.join(', ')}: the look in Pega is “{LOOKS[choice.inPega === 'theme' ? 'design' : 'theme']}” now. A redesign here changes it for all screens of that case type.</p>}
      {designed > 0 && <label className="check-label"><input type="checkbox" checked={again} onChange={event => setAgain(event.target.checked)} /> Also make a new version of the {many(designed, 'screen')} already redesigned</label>}
      {again && full.length > 0 && <p className="field-help">Left out, because they already have {MAX_VERSIONS} versions: {full.join(', ')}.</p>}
      <div className="dx-actions"><button type="button" className="button primary" disabled={!count || busy} title={count ? undefined : chosen.length ? 'These screens are redesigned already' : 'Tick a case type first'} onClick={() => void redesign()}>{busy ? <Loader2 size={14} className="spin" /> : <Wand2 size={14} />}{count ? `Redesign ${many(count, 'screen')}` : 'Redesign'}</button></div>
      <p className="field-help">Fields, labels and required marks stay as Pega has them. Nothing changes in Pega yet.</p>
      {notes.done && <p className="field-help" role="status">{notes.done}</p>}
      {notes.problem && <p className="field-error" role="alert">{notes.problem}</p>}
      {(import.meta as { env?: { DEV?: boolean } }).env?.DEV && chosen.length > 0 && <OwnToolRedesign whole items={chosen} folder={folder} changeFlows={changeFlows} onUsed={(flowIds, kitId) => { keepLook(flowIds, kitId); setChoice({ kitId }); }} kits={kitList} kit={kit} pattern={choice.pattern} inPega={choice.inPega} />}
    </section>

    {rows.some(row => row.entries.some(entry => entry.step.redesignId)) && <section aria-labelledby={`${ids}-next`}>
      <h3 id={`${ids}-next`}>Then, one case type at a time</h3>
      <p className="field-help">Each is previewed first, and can be put back by itself.</p>
      <ul className="app-types">{rows.filter(row => row.entries.some(entry => entry.step.redesignId)).map(({ flow }) => <li key={flow.id}><b>{flow.name}</b><span />
        <span className="app-next"><button type="button" className="button secondary small" aria-label={`Publish ${flow.name} to Pega`} onClick={() => go(flow.id, 'publish')}>Publish to Pega<ArrowRight size={14} /></button>
          <button type="button" className="button ghost small" aria-label={`Export ${flow.name} as an app`} onClick={() => go(flow.id, 'export')}>Export app</button></span></li>)}</ul>
    </section>}
  </div>;
}
