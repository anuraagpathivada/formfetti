// Case flows → Redesign → "Lay out every screen with your own AI tool", for one case type or for all of them together
// (src/RedesignApplication.tsx): no API key in the studio. The studio writes a
// brief, the person's tool (Claude Code, Copilot, Cursor…) writes a plan beside it, and this panel shows before and after
// and uses the ticked screens. What the plan may say and how it is checked: src/redesign-brief.ts. The screens it makes
// carry the same mark as the built-in AI layout, so they go into Pega only through Publish and set up (guarded run).
import { useEffect, useMemo, useState } from 'react';
import { Check, Loader2, RefreshCw, Share2 } from 'lucide-react';
import { Wireframe, recordingGate } from './AiLayout';
import { redesignScreen, screenPartsOf } from './case-redesign';
import type { LayoutPattern, ScreenEntry } from './case-redesign';
import { applyKit } from './design-kits';
import type { DesignKit } from './design-kits';
import { MAX_VERSIONS, addRedesign, changesSeen, flowSteps, stepVersions } from './flow';
import type { CaseFlow } from './flow';
import { ConnectTool, CopyText, stopSharing, useOwnTool } from './OwnToolConnect';
import { noRoomFor } from './limits';
import { buildBrief, readPlan } from './redesign-brief';
import type { Brief, ScreenPlan } from './redesign-brief';
import type { PlanAnswer } from './redesign-folder-server';
import { pegaSession } from './PegaConnect';
import { buildFromPlan, checkPlan, hardCheck, matchesPlan, resolvePlan, sectionHeadings } from './redesign-moves';
import type { ChangeFlows } from './redesign-change';
import { loadStoredDesign } from './store';
import type { Design } from './studio';

interface Props {
  /** One case type, or several for one brief. */
  items: readonly { flow: CaseFlow; entries: ScreenEntry[] }[];
  /** The folder its brief and plan are in. */
  folder: { id: string; name: string };
  /** All case types of the application: every screen says which one it belongs to. */
  whole?: boolean;
  changeFlows: ChangeFlows; /** These case types now use the plan, drawn with this kit. */ onUsed: (flowIds: string[], kitId: string) => void;
  kits: readonly DesignKit[]; kit: DesignKit; pattern: LayoutPattern; inPega: 'theme' | 'design';
}
const HEADERS = { 'Content-Type': 'application/json', 'x-studio-redesign': '1' };
const loadDesign = (id: string): Design | null => { try { return id ? loadStoredDesign(id) : null; } catch { return null; } };
const many = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
async function ask<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { headers: HEADERS, ...init });
  const body = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(body.error ?? `The studio's server answered ${response.status}.`);
  return body;
}

/** A part whose own section name could never be used (a brace in it): said before a tool works on the screen. */
const unnamed = (design: Design) => checkPlan(design, { sections: screenPartsOf(design).parts.map(part => ({ partIds: [part.id], columns: 1 as const })) }, false).map(problem => problem.text).join(' ');

/** Two case types can hold a step with the same id (a copied one). */
const keyOf = (flow: CaseFlow, entry: ScreenEntry) => `${flow.id} ${entry.step.id}`;
const titleOf = (flow: CaseFlow, entry: ScreenEntry, whole?: boolean) => [whole && flow.name, entry.stage, entry.step.name].filter(Boolean).join(' › ');
/** The brief as the recordings are now, and the screens it leaves out, each with the reason. */
function briefOf({ items, folder, whole, kits }: Pick<Props, 'items' | 'folder' | 'whole' | 'kits'>) {
  const left: { step: string; why: string; /** There is a recording, from Pega. */ recorded: boolean }[] = [], designs = new Map<string, Design>();
  const sources = items.flatMap(({ flow, entries }) => entries.flatMap(entry => {
    const design = loadDesign(entry.sourceId), why = design ? recordingGate(entry.sourceId, design) || unnamed(design) : 'Not recorded yet.';
    if (!design || why) { left.push({ step: titleOf(flow, entry, whole), why, recorded: !!design && !design.sample }); return []; }
    designs.set(keyOf(flow, entry), design);
    return [{ stepId: keyOf(flow, entry), ...(whole ? { caseType: flow.name } : {}), stage: entry.stage, step: entry.step.name, kind: entry.step.kind, design }];
  }));
  return { ...buildBrief(folder.name, sources, kits.map(kit => ({ id: kit.id, name: kit.name, about: kit.description }))), designs, left };
}

/** One screen as the plan lays it out, or why it is not shown. Checked against the recording, never against the files. */
function layOut(source: Design, plan: ScreenPlan, names: boolean, kit: DesignKit): { design: Design } | { problem: string } {
  try {
    const sections = resolvePlan(source, plan);
    const design = applyKit(buildFromPlan(source, sections, names), kit);
    const problems = hardCheck(source, design, kit);
    return problems.length || !matchesPlan(source, sections, names, design, kit) ? { problem: problems.join(' ') || 'It does not match the plan.' } : { design };
  } catch (error) { return { problem: (error as Error).message }; }
}

/** The kits named in brief.json on disk (the tool may have damaged that file: only whole entries count). */
const kitsIn = (brief: unknown): Brief['kits'] => { const list = (brief as Partial<Brief> | null | undefined)?.kits; return Array.isArray(list) ? list.filter(kit => typeof kit?.id === 'string' && typeof kit.name === 'string') : []; };

/** How a screen is laid out: its sections, their headings, rows and parts, and its colours and font. */
const layoutOf = (design: Design) => JSON.stringify([design.theme, design.root.children.map(card => [card.name, card.children.map(item => [item.kind, item.columns, item.text, item.children.map(part => part.id)])])]);

export function OwnToolRedesign({ items, folder, whole, changeFlows, onUsed, kits, kit, pattern, inPega }: Props) {
  const [answer, setAnswer] = useState<PlanAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [names, setNames] = useState(false);
  const [takeKit, setTakeKit] = useState(false);
  // The recordings are read again on every click here, and when the connection changes (only its own recordings count).
  const [read, setRead] = useState(0);
  const session = pegaSession(), here = session?.connected ? `${session.server} ${session.appPath} ${session.appAlias}` : '';
  const now = useMemo(() => briefOf({ items, folder, whole, kits }), [items, folder.name, whole, kits, here, read]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Recorded screens cannot be checked without the connection: then nothing here says "changed". */
  const away = !here && now.left.some(item => item.recorded);
  // A kit taken away since the brief was written is not the tool's mistake: it is just not offered.
  const stale = !away && !!answer?.folder && (answer.brief as { stamp?: unknown } | undefined)?.stamp !== now.brief.stamp;
  // A plan that fits its own brief is not wrong: the screens are others now.
  const older = stale && !!answer?.plan && (answer.plan as { stamp?: unknown }).stamp === (answer.brief as { stamp?: unknown } | undefined)?.stamp;
  const reading = useMemo(() => (answer?.plan === undefined || away || older ? null : readPlan({ ...now.brief, kits: [...now.brief.kits, ...kitsIn(answer.brief)] }, answer.plan)), [answer, now, away, older]);
  const planKit = reading?.kit ? kits.find(item => item.id === reading.kit) : undefined;
  const used = planKit && takeKit ? planKit : kit;
  const screens = useMemo(() => (reading?.screens ?? []).flatMap(plan => {
    const key = now.steps.get(plan.id), source = key ? now.designs.get(key) : undefined;
    const own = items.flatMap(({ flow, entries }) => entries.map(entry => ({ flow, entry }))).find(item => keyOf(item.flow, item.entry) === key);
    if (!own || !source) return [];
    const { flow, entry } = own, title = titleOf(flow, entry, whole);
    const before = loadDesign(entry.usedId) ?? source;
    return [{ plan, flow, title, entry, source, before: entry.usedId === entry.sourceId ? redesignScreen(source, { pattern, look: { kit, inPega } }) : before, redesigned: entry.usedId !== entry.sourceId, built: layOut(source, plan, names, used) }];
  }), [reading, now, items, whole, names, used, kit, pattern, inPega]);
  const inUse = screens.filter(({ built, before, redesigned }) => redesigned && 'design' in built && layoutOf(built.design) === layoutOf(before));
  const open = screens.filter(screen => !inUse.includes(screen));
  const named = screens.some(({ source, plan }) => { const sections = resolvePlan(source, plan), own = sectionHeadings(source, sections); return sectionHeadings(source, sections, true).some((name, index) => name !== own[index]); });
  /** These show what was recorded, whatever is designed for them. */
  const asRecorded = open.some(screen => screen.flow.screens === 'recorded');
  const ready = open.filter(screen => screen.flow.screens !== 'recorded' && 'design' in screen.built && !skipped.has(screen.plan.id));

  async function run(work: () => Promise<void>) { setBusy(true); setError(''); setNote(''); try { await work(); } catch (problem) { setError((problem as Error).message); } finally { setBusy(false); } }
  const look = async () => {
    const found = await ask<PlanAnswer>(`/redesign-folder?id=${encodeURIComponent(folder.id)}`);
    setRead(count => count + 1);
    // Another plan: what was ticked for the last one does not count for it.
    if (JSON.stringify(found.plan) !== JSON.stringify(answer?.plan)) { setNames(false); setTakeKit(false); setSkipped(new Set()); }
    setAnswer(found);
  };
  // What is already there when the panel opens; a studio without the folder (online) says nothing.
  useEffect(() => { void look().catch(() => setAnswer(null)); }, [folder.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const write = () => run(async () => {
    await ask('/redesign-folder', { method: 'POST', body: JSON.stringify({ ...folder, brief: briefOf({ items, folder, whole, kits }).brief }) });
    await look();
  });
  const own = useOwnTool(), shared = answer?.folder.split('/').pop() ?? '';
  const request = shared ? `Use Formfetti. Lay out the forms of the shared ${whole ? 'application' : 'case type'} ${shared}.` : '';

  const useThem = () => run(async () => {
    const full = noRoomFor('design', ready.length);
    if (full) throw new Error(full);
    // The recordings as they are now: one may have changed in another tab since the panel was drawn. The whole recording
    // counts, not only what the brief says of it (its choices and rules go into the new version too).
    const fresh = briefOf({ items, folder, whole, kits });
    if (fresh.brief.stamp !== now.brief.stamp || ready.some(({ flow, entry, source }) => JSON.stringify(fresh.designs.get(keyOf(flow, entry))) !== JSON.stringify(source))) {
      setRead(count => count + 1);
      throw new Error('A recorded screen changed. Look at the plan again before you use it.');
    }
    const made = new Map<string, number>(), not: string[] = [];
    const { saved, problems } = await changeFlows([...new Set(ready.map(screen => screen.flow.id))], (latest, keep) => {
      let next = latest;
      for (const { title, entry, plan, source } of ready.filter(screen => screen.flow.id === latest.id)) {
        const built = layOut(source, plan, names, used), step = flowSteps(next).find(item => item.step.id === entry.step.id)?.step;
        // A teammate's last changes came in just now: the recording counts as it is at this moment.
        if (!step || 'problem' in built || JSON.stringify(loadDesign(step.designId)) !== JSON.stringify(source)) { not.push(`${title}: it no longer fits its recording.`); continue; }
        if (stepVersions(step).length >= MAX_VERSIONS) { not.push(`${title}: it already has ${MAX_VERSIONS} versions. Take one off first.`); continue; }
        next = changesSeen(addRedesign(next, entry.step.id, keep(built.design)), entry.step.id);
        made.set(latest.id, (made.get(latest.id) ?? 0) + 1);
      }
      return next;
    });
    const count = [...saved].reduce((sum, id) => sum + (made.get(id) ?? 0), 0);
    if (count) onUsed([...saved], used.id);
    setNote(count ? `${many(count, 'screen')} now ${count === 1 ? 'uses' : 'use'} the plan, ${count === 1 ? 'as a new version' : 'each as a new version'}. The earlier versions are kept on each step.` : '');
    if (not.length || problems.length) throw new Error([...problems, not.length ? `Not used: ${not.join(' ')}` : ''].filter(Boolean).join(' '));
  });

  return <details className="journey-more own-tool">
    <summary>{whole ? 'Or lay out every case type with your own AI tool' : 'Lay out every screen with your own AI tool'}</summary>
    <div className="own-tool-body">
      <p className="field-help">Use Claude Code, Copilot or Cursor. No API key needed here. The tool groups, orders and names; it cannot add, drop or rename a field.</p>
      {own.state && <ConnectTool script={own.state.script} />}
      <ol className="own-tool-steps">
        <li><b>Share the brief</b>
          <p className="field-help">{away ? 'It holds' : `${many(now.brief.screens.length, 'screen')}:`} labels, property names and marks, the names of steps and stages, and your design kits. No case values and no server.</p>
          <div className="dx-actions"><button type="button" className="button secondary small" disabled={busy || away || !now.brief.screens.length} onClick={write}>{busy ? <Loader2 size={14} className="spin" /> : <Share2 size={14} />}{answer?.folder ? 'Share the brief again' : 'Share the brief'}</button>
            {answer?.folder && <button type="button" className="button secondary small" disabled={busy} title="Takes the brief and its plan away" onClick={() => run(async () => { await stopSharing('brief', shared); await look(); })}>Stop sharing</button>}</div>
          {away && <p className="field-help" role="status">Connect to Pega first. The studio checks that these recordings belong to the application you are connected to.</p>}
          {stale && <p className="field-help" role="status">{whole ? 'The screens, or the ticked case types, changed since the last brief.' : 'The screens changed since the last brief.'}</p>}
          {!away && now.left.length > 0 && <details className="own-tool-left"><summary>{many(now.left.length, 'screen')} left out</summary><ul>{now.left.map((item, index) => <li key={index}><b>{item.step}</b>: {item.why}</li>)}</ul></details>}
        </li>
        {answer?.folder && <li><b>Ask your tool</b>
          <p className="field-help">Paste this in it. Add what you want, such as “put the money fields together”.</p>
          <CopyText text={request} label="the request" />
        </li>}
        {answer?.folder && <li><b>Look at its plan</b>
          <div className="dx-actions"><button type="button" className="button secondary small" disabled={busy} onClick={() => run(look)}><RefreshCw size={14} />Look for the plan</button></div>
          {answer.problem ? <p className="field-error" role="alert">{answer.problem}</p> : answer.plan === undefined && <p className="field-help" role="status">No plan yet.</p>}
          {older && <p className="field-help" role="status">This plan is for the earlier brief. {whole ? 'Tick the same case types as then, or share' : 'Share'} the brief again and ask your tool once more.</p>}
          {reading && reading.fix.length > 0 && <div className="field-error" role="alert"><p>{many(reading.fix.length, 'thing')} to fix. Ask your tool to fix this.</p><ul>{reading.fix.slice(0, 6).map(line => <li key={line}>{line}</li>)}</ul></div>}
          {screens.length > 0 && <>
            {reading?.about && <p className="own-tool-about">{reading.about}</p>}
            {named && <label className="check-label"><input type="checkbox" checked={names} onChange={event => setNames(event.target.checked)} /> Use its section names</label>}
            {planKit && planKit.id !== kit.id && <label className="check-label"><input type="checkbox" checked={takeKit} onChange={event => setTakeKit(event.target.checked)} /> Use its design kit, {planKit.name}, for {whole ? 'these case types' : 'this case type'} instead of {kit.name}</label>}
            {inUse.length > 0 && <p className="field-help" role="status"><Check size={14} /> In use as planned: {inUse.map(screen => screen.title).join(', ')}.</p>}
            {open.map(({ plan, title, before, redesigned, built }) => <section key={plan.id} className="own-tool-screen">
              <label className="check-label"><input type="checkbox" disabled={'problem' in built} checked={'design' in built && !skipped.has(plan.id)} onChange={event => setSkipped(current => { const next = new Set(current); if (event.target.checked) next.delete(plan.id); else next.add(plan.id); return next; })} /> <b>{title}</b></label>
              {plan.why && <p className="field-help">{plan.why}</p>}
              {'problem' in built ? <p className="field-error" role="alert">Not shown, because it failed the studio’s checks: {built.problem}</p>
                : <div className="ai-layout-compare"><Wireframe design={before} title={redesigned ? 'Now' : 'Ready-made layout'} /><Wireframe design={built.design} title="The plan" /></div>}
            </section>)}
            {asRecorded && <p className="field-help" role="status">This case type is set to use its recorded screens. Set “Screens to use” to the redesigned ones first.</p>}
            {open.length > 0 && <div className="dx-actions"><button type="button" className="button secondary small" disabled={busy || !ready.length} title={ready.length ? undefined : 'Tick a screen first'} onClick={useThem}>Use {many(ready.length, 'screen')}</button></div>}
          </>}
        </li>}
      </ol>
      {error && <p className="field-error" role="alert">{error}</p>}
      {note && <p className="field-help" role="status">{note}</p>}
    </div>
  </details>;
}
