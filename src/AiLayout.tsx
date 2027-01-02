// Case flows → Redesign case type → "Lay out one screen with AI" (the redesign plan row 2, studio part). The rule
// layout stays the default; the AI only regroups, orders and (ticked, off by default) names the sections of ONE
// recorded screen. Before the call the person sees what is sent and the most it can cost; after it, the rule layout
// and the AI layout side by side, each drawn from its own design. The AI layout is built by the studio from the plan
// (buildFromPlan), checked (hardCheck, matchesPlan) before it is shown, and saved only when the person picks it. It is
// published and set up in Pega only through this sheet's guarded run (src/redesign-guard.ts, plan 3a).
import { noRoomFor } from './limits';
import { useMemo, useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import type { ScreenEntry, LayoutPattern } from './case-redesign';
import { redesignScreen } from './case-redesign';
import { addRedesign } from './flow';
import type { CaseFlow } from './flow';
import { applyKit } from './design-kits';
import type { DesignKit } from './design-kits';
import { buildFromPlan, hardCheck, matchesPlan, movesPayload, planAdvice, screenProblems, sectionHeadings } from './redesign-moves';
import type { SectionPlan } from './redesign-moves';
import { movesCostEstimate } from './ai-moves';
import { AI_MODELS } from './ai-design';
import { aiSectionPlan, chosenModel } from './ai-client';
import { recordingProblem, recordingStatus } from './recording-origin';
import { loadStoredDesign } from './store';
import { pegaSession } from './PegaConnect';
import type { Design, StudioNode } from './studio';
import { fieldKinds } from './studio';

interface Props {
  flow: CaseFlow; commit: (flow: CaseFlow) => void; createDesign: (design: Design) => string; openDesign: (id: string) => void;
  entries: ScreenEntry[]; kit: DesignKit; pattern: LayoutPattern; inPega: 'theme' | 'design';
}
interface Answer { stepId: string; source: string; plan: SectionPlan; namesOk: boolean; tries: number; model: string; usage: { input: number; output: number } }

const loadDesign = (id: string): Design | null => { try { return id ? loadStoredDesign(id) : null; } catch { return null; } };
const money = (usd: number) => usd < 0.01 ? 'under $0.01' : `$${usd.toFixed(2)}`;

/** Why the AI may not lay out this recorded screen ('' when it may). Checked when drawn and again on every click. */
function screenGate(flow: CaseFlow, entry: ScreenEntry | undefined, source: Design | null): string {
  if (flow.screens === 'recorded' || !entry?.usedId || entry.usedId === entry.sourceId) return 'Redesign this screen first (above): the AI layout then replaces its rule layout.';
  if (!entry || !source) return 'Pick a recorded screen.';
  return recordingGate(entry.sourceId, source);
}
/** Why this recording may not be laid out from a plan ('' when it may). The sample never goes into Pega, so it needs no connection. */
export function recordingGate(sourceId: string, source: Design): string {
  if (source.sample) return screenProblems(source).join(' ');
  const client = pegaSession();
  if (!client?.connected) return 'Connect to Pega first: the studio checks that this recording belongs to the server and application you are connected to.';
  const problem = recordingProblem(recordingStatus(sourceId, source, { server: client.server, appPath: client.appPath, appAlias: client.appAlias }));
  if (problem) return problem;
  return screenProblems(source).join(' ');
}

/** A small drawing of a step screen: its sections with their headings, and each row's parts in its columns. */
export function Wireframe({ design, title }: { design: Design; title: string }) {
  const label = (node: StudioNode) => (fieldKinds.has(node.kind) ? node.text : node.kind === 'region' ? node.name.replace(/\s*\(\.[^)]*\)\s*$/, '') : node.text || node.name) || node.kind;
  // A card holds rows of parts and, rarely, a part of its own (a note): each drawn as a one-column row.
  const rows = (node: StudioNode): StudioNode[] => node.kind === 'row' ? [node] : node.kind === 'heading' ? [] : node.kind === 'card' || node.kind === 'column' ? node.children.flatMap(rows) : [{ ...node, kind: 'row', columns: 1, children: [node] }];
  return <figure className="ai-layout-frame">
    <figcaption>{title}</figcaption>
    {design.root.children.map(card => {
      const heading = card.children.find(child => child.kind === 'heading');
      return <section key={card.id} className="ai-layout-card" aria-label={heading?.text || card.name}>
        {heading && <b>{heading.text}</b>}
        {rows(card).map(row => <div key={row.id} className="ai-layout-row" style={{ gridTemplateColumns: `repeat(${Math.max(1, Number(row.columns) || 1)}, minmax(0, 1fr))` }}>
          {row.children.map(part => <span key={part.id} className={part.kind === 'region' ? 'list' : ''} title={label(part)}>{label(part)}</span>)}
        </div>)}
      </section>;
    })}
  </figure>;
}

export function AiLayout({ flow, commit, createDesign, openDesign, entries, kit, pattern, inPega }: Props) {
  const [stepId, setStepId] = useState(entries[0]?.step.id ?? '');
  const entry = entries.find(item => item.step.id === stepId);
  const source = entry ? loadDesign(entry.sourceId) : null;
  const sourceText = source ? JSON.stringify(source) : '';
  const gate = screenGate(flow, entry, source);
  const model = chosenModel();
  const payload = useMemo(() => (source && !gate ? movesPayload(source) : null), [sourceText, gate]); // eslint-disable-line react-hooks/exhaustive-deps
  const cost = payload ? movesCostEstimate(payload, model) : null;
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [useNames, setUseNames] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const current = answer && answer.stepId === stepId ? answer : null;

  // Both sides are real designs: the rule layout as Redesign builds it, the AI layout as it would be saved.
  const rule = useMemo(() => (source ? redesignScreen(source, { pattern, look: { kit, inPega } }) : null), [sourceText, pattern, kit, inPega]); // eslint-disable-line react-hooks/exhaustive-deps
  const usingAi = !!entry?.usedId && entry.usedId !== entry.sourceId && loadDesign(entry.usedId)?.origin === 'ai-layout';
  const built = useMemo(() => {
    if (!current || !source) return null;
    const names = useNames && current.namesOk;
    try {
      const design = applyKit(buildFromPlan(source, current.plan, names), kit);
      const problems = hardCheck(source, design, kit);
      if (problems.length || !matchesPlan(source, current.plan, names, design, kit)) return { problem: `The AI layout failed the studio's checks, so it is not shown: ${problems.join(' ') || 'it does not match the plan.'}` };
      return { design };
    } catch (err) { return { problem: (err as Error).message }; }
  }, [current, sourceText, useNames, kit]); // eslint-disable-line react-hooks/exhaustive-deps
  // What each section shows now and with the AI's names ('' = no heading), as buildFromPlan draws it.
  const renamed = current && source && current.namesOk ? (() => {
    const now = sectionHeadings(source, current.plan), ai = sectionHeadings(source, current.plan, true);
    return now.flatMap((from, index) => (ai[index] !== from ? [{ from: from || '(no heading)', to: ai[index] || '(no heading)' }] : []));
  })() : [];

  async function ask() {
    // Checked again now: the connection or the recording may have changed since the panel was drawn.
    const fresh = entry ? loadDesign(entry.sourceId) : null;
    const now = screenGate(flow, entry, fresh);
    if (!fresh || now) { setError(now || 'Pick a recorded screen.'); return; }
    const asked = stepId;
    setBusy(true); setError(''); setNote(''); setUseNames(false);
    try { const result = await aiSectionPlan(fresh); setAnswer({ stepId: asked, source: JSON.stringify(fresh), ...result }); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  function useIt() {
    if (!built || !('design' in built) || !built.design || !entry || !current) return;
    // The recording must be the one the AI laid out, and still usable here.
    const fresh = loadDesign(entry.sourceId);
    const now = screenGate(flow, entry, fresh);
    if (now) { setError(now); return; }
    if (JSON.stringify(fresh) !== current.source) { setError('The recorded screen changed after the AI laid it out: ask again.'); setAnswer(null); return; }
    const full = noRoomFor('design');
    if (full) { setError(full); return; }
    const id = createDesign(built.design);
    commit(addRedesign(flow, entry.step.id, id));
    setNote(`${entry.step.name} now uses the AI layout (a new design; the rule layout stays in My designs). It goes into Pega with the other screens in Publish and set up (snapshot first, put-back after). "Use a fresh rule layout for this step" puts a rule layout back.`);
    setAnswer(null);
  }

  /** This step on a fresh rule layout, as Redesign builds it (not an earlier, edited one: that stays in My designs, as
   *  does the AI layout). */
  function ruleBack() {
    if (!entry || !rule) return;
    const full = noRoomFor('design');
    if (full) { setError(full); return; }
    const id = createDesign(rule);
    commit(addRedesign(flow, entry.step.id, id));
    setNote(`${entry.step.name} uses a fresh rule layout. The AI layout and any earlier redesign of this step stay in My designs.`);
  }

  const modelLabel = AI_MODELS.find(item => item.id === model)?.label ?? model;
  return <div className="ai-layout">
    <h4><Sparkles size={14} /> Lay out one screen with AI <span className="field-help">optional</span></h4>
    <p className="field-help">The rule layout above stays the default. The AI only groups, orders and splits the screen's own parts into sections of one or two columns; it cannot add, drop, rename or rebind a field. The studio builds the screen from its answer and checks it before showing it.</p>
    <label className="field-label">Screen<select value={entry ? stepId : ''} onChange={event => { setStepId(event.target.value); setError(''); setNote(''); }}>
      {!entry && <option value="">Pick a screen</option>}
      {entries.map(item => <option key={item.step.id} value={item.step.id}>{item.stage} › {item.step.name}</option>)}
    </select></label>
    {gate ? <p className="field-help" role="status">{gate}</p> : payload && cost && <p className="field-help">
      Sends {payload.parts.length} part{payload.parts.length === 1 ? '' : 's'}: each field's and list's label, property name and required mark; for any other part only its kind. No case values, choices, samples, design name, server or case class. With {modelLabel}: at most about {money(cost.maxUsd)} (two tries at the answer's limit; usually far less; if Anthropic serves a declined request on its fallback model, that model's price applies).
    </p>}
    <div className="dx-actions">
      <button type="button" className="button secondary small" disabled={!!gate || busy} onClick={ask}>{busy ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}Ask the AI for a layout</button>
      {usingAi && <button type="button" className="button secondary small" disabled={busy} onClick={ruleBack}>Use a fresh rule layout for this step</button>}
    </div>
    {error && <p className="field-error" role="alert">{error}</p>}
    {note && <p className="field-help" role="status">{note}</p>}
    {current && built && <div className="ai-layout-result">
      {'problem' in built && built.problem ? <p className="field-error" role="alert">{built.problem}</p> : <>
        <p className="field-help" role="status">{AI_MODELS.find(item => item.id === current.model)?.label ?? current.model}: {current.usage.input + current.usage.output} tokens{current.tries > 1 ? ' (second try; a refused first try is not counted)' : ''}.</p>
        <div className="ai-layout-compare">
          {rule && <Wireframe design={rule} title="Rule layout" />}
          {'design' in built && built.design && <Wireframe design={built.design} title="AI layout" />}
        </div>
        {planAdvice(current.plan).map(line => <p key={line} className="field-help">{line}</p>)}
        <p className="field-help">Saved as a new design marked as laid out by the AI: the mark stays with the design, its copies and its edits, and it goes into Pega only through Publish and set up here, which snapshots each view first and can put it back. Parts copied out of it into another design make an ordinary design, published as you would any other.</p>
        {renamed.length > 0 && <label className="check-label"><input type="checkbox" checked={useNames} onChange={event => setUseNames(event.target.checked)} /> Use the AI's section names: {renamed.map(item => `${item.from} → ${item.to}`).join('; ')}</label>}
        <div className="dx-actions">
          <button type="button" className="button primary small" onClick={useIt}>Use the AI layout for this step</button>
          <button type="button" className="button secondary small" onClick={() => setAnswer(null)}>Keep the rule layout</button>
          {entry?.usedId && entry.usedId !== entry.sourceId && <button type="button" className="fs-link" onClick={() => openDesign(entry.usedId)}>Open the current screen</button>}
        </div>
      </>}
    </div>}
  </div>;
}
