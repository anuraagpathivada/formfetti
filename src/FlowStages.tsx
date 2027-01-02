import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronDown, CircleCheck, ClipboardList, Copy, ExternalLink, FilePlus2, Plus, ThumbsUp, Trash2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { addRedesign, addStage, addStep, createStage, createStep, dropVersion, moveStep, removeStage, removeStep, stepKinds, stepVersions, updateStage, updateStep, useRecorded, useVersion, MAX_VERSIONS, linkedRedesignIds, loadFlows } from './flow';
import { PegaChanges } from './PegaChanges';
import { JOURNEY_CHANGED, versionLabels } from './case-journey';
import { redesignChecksOptions, redesignTemplateOptions, storedInPega } from './case-redesign';
import { checkDesign, summarize } from './guidelines';
import { resolveTheme } from './themes';
import { isStoredShell, loadStoredDesign, publishRecords } from './store';
import { templateKey } from './studio';
import type { CaseFlow, FlowStage, FlowStep, StepKind } from './flow';
import type { DesignMeta } from './store';
import type { Design } from './studio';

const kinds: Record<StepKind, { label: string; icon: LucideIcon; about: string }> = {
  create: { label: 'Create screen', icon: FilePlus2, about: 'The screen that starts a new case.' },
  assignment: { label: 'Assignment', icon: ClipboardList, about: 'Someone fills in a screen.' },
  approval: { label: 'Approval', icon: ThumbsUp, about: 'Someone approves or rejects.' },
  confirmation: { label: 'Confirmation', icon: CircleCheck, about: 'A closing screen with a message.' },
};

interface Props {
  flow: CaseFlow;
  designs: DesignMeta[];
  commit: (flow: CaseFlow) => void;
  openDesign: (id: string) => void;
  /** Starts an empty design for a step that has none. */
  designStep: (step: FlowStep) => void;
  /** Copies the recorded screen into a new design to change. */
  redesignStep: (step: FlowStep) => void;
  /** Another version of a step's screen: a copy of the version in use (the copy becomes the one in use). */
  newVersion?: (step: FlowStep) => void;
  /** Pega's changes taken into the redesign (a new version), or left (null); returns why it could not. */
  takeChanges: (step: FlowStep, design: Design | null) => string;
  /** Renames a design (a version's name is its design's name). */
  renameDesign?: (id: string, name: string) => void;
}

/**
 * Stages & steps, laid out like Pega's case designer: stages left to right, the steps people do in each stage below
 * it. A step card says which screen it shows; everything else (type, other designs, Pega IDs) is under Details.
 */
export function FlowStages({ flow, designs, commit, openDesign, designStep, redesignStep, newVersion, takeChanges, renameDesign }: Props) {
  const [open, setOpen] = useState('');
  const [linking, setLinking] = useState<{ stepId: string; designId: string } | null>(null);
  const nameOf = (id?: string) => id ? designs.find(entry => entry.id === id)?.name : undefined;
  const main = flow.stages.filter(stage => !stage.alternate);
  const alternate = flow.stages.filter(stage => stage.alternate);
  const number = (stage: FlowStage) => main.indexOf(stage) + 1;
  // Redesigns (any version, any case type) are never offered as a recorded screen: a recorded screen can be published
  // from the flow publisher, a redesign only through the guarded run (review fb890da, SAFETY 1).
  // App shells never become step screens: read once per list, not per step and render.
  const shellIds = useMemo(() => new Set(designs.filter(entry => isStoredShell(entry.id)).map(entry => entry.id)), [designs]);
  const linked = new Set([...linkedRedesignIds(), ...designs.filter(entry => entry.origin).map(entry => entry.id)]);
  for (const stage of flow.stages) for (const item of stage.steps) for (const id of [item.redesignId, ...(item.versions ?? [])]) if (id) linked.add(id);
  // Any case type's recorded screen (linking one as a version elsewhere would hold it there too; review cb78c9d 5).
  const recordedIds = new Set([flow, ...loadFlows().filter(item => item.id !== flow.id)].flatMap(item => item.stages.flatMap(stage => stage.steps.flatMap(entry => [entry.designId, entry.changedFrom ?? '']))).filter(Boolean));

  function stageColumn(stage: FlowStage) {
    return <section key={stage.id} className={`fs-stage ${stage.alternate ? 'alternate' : ''}`} aria-label={`Stage ${stage.name}`}>
      <header className="fs-stage-head">
        {stage.alternate ? <span className="fs-stage-mark alt" title="Alternate stage">ALT</span> : <span className="fs-stage-mark">{number(stage)}</span>}
        <input className="fs-inline" aria-label="Stage name" value={stage.name} onChange={event => commit(updateStage(flow, stage.id, { name: event.target.value }))} />
        <button className="icon-only fs-quiet" title="Delete this stage and its steps (their designs are kept)" aria-label={`Delete stage ${stage.name}`} onClick={() => commit(removeStage(flow, stage.id))}><Trash2 size={14} /></button>
      </header>
      <ol className="fs-steps">{stage.steps.map(step => stepCard(step))}</ol>
      {!stage.steps.length && <p className="fs-empty">{stage.automatic ? 'No screens: Pega runs this stage on its own.' : 'No steps yet.'}</p>}
      <button className="fs-add" onClick={() => { const step = createStep(); commit(addStep(flow, stage.id, step)); setOpen(step.id); }}><Plus size={14} />Step</button>
    </section>;
  }

  function stepCard(step: FlowStep) {
    const kind = kinds[step.kind] ?? kinds.assignment;
    const Icon = kind.icon;
    const recorded = nameOf(step.designId);
    const redesign = nameOf(step.redesignId);
    const usesRedesign = !!redesign && flow.screens !== 'recorded';
    const expanded = open === step.id;
    return <li key={step.id} className={`fs-step ${expanded ? 'open' : ''}`}>
      <div className="fs-step-top">
        <span className="fs-kind" title={kind.about}><Icon size={13} />{kind.label}</span>
        <button className={`icon-only fs-quiet fs-toggle`} aria-expanded={expanded} aria-label={`${expanded ? 'Hide' : 'Show'} details of ${step.name}`} title="Details" onClick={() => setOpen(expanded ? '' : step.id)}><ChevronDown size={15} /></button>
      </div>
      <input className="fs-inline fs-step-name" aria-label="Step name" value={step.name} placeholder="Step name" onChange={event => commit(updateStep(flow, step.id, { name: event.target.value }))} />
      <div className="fs-screen">
        {!recorded
          ? <><span className="fs-screen-text muted">Pega's own screen</span>
            <button className="fs-link" onClick={() => designStep(step)}><Plus size={13} />Design it</button></>
          : <><span className="fs-screen-text">
              {usesRedesign ? <span className="fs-badge">Redesigned</span> : <span className="fs-badge plain">As recorded</span>}
            </span>
            <button className="fs-link" onClick={() => openDesign(usesRedesign ? step.redesignId! : step.designId)} title={`Open ${usesRedesign ? redesign : recorded}`}><ExternalLink size={13} />Open</button>
            {!redesign && <button className="fs-link" onClick={() => redesignStep(step)} title="Copy the recorded screen into a new design to change; the recorded one is kept"><Plus size={13} />Redesign</button>}</>}
      </div>
      {stepVersions(step).length > 1 && <button type="button" className="fs-versions-chip" aria-expanded={expanded} onClick={() => setOpen(expanded ? '' : step.id)}>{stepVersions(step).length} versions{flow.screens !== 'recorded' && redesign ? ` · using “${redesign}”` : ''}</button>}
      {step.changedFrom && usesRedesign && !expanded && <button type="button" className="fs-versions-chip changed" aria-expanded={false} onClick={() => setOpen(step.id)}>{step.changedFrom === step.redesignId ? 'Differs from Pega' : 'Changed in Pega'}</button>}
      {expanded && <div className="fs-details">
        {step.changedFrom && usesRedesign && <PegaChanges key={`${step.designId}:${step.redesignId}`} step={step} updated={designs.find(entry => entry.id === step.redesignId)?.updatedAt ?? 0} take={design => takeChanges(step, design)} />}
        <label>Type of step
          <select value={step.kind} onChange={event => commit(updateStep(flow, step.id, { kind: event.target.value as StepKind }))}>{stepKinds.map(id => <option key={id} value={id}>{kinds[id].label}</option>)}</select>
        </label>
        <label>Screen as recorded
          <select value={recorded ? step.designId : ''} onChange={event => commit(updateStep(flow, step.id, { designId: event.target.value }))}>
            <option value="">None: Pega's own screen</option>{designs.filter(entry => entry.id === step.designId || (!linked.has(entry.id) && !shellIds.has(entry.id))).map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </label>
        {recorded && <Versions flow={flow} step={step} designs={designs} commit={commit} openDesign={openDesign} newVersion={newVersion} renameDesign={renameDesign} />}
        {recorded && stepVersions(step).length < MAX_VERSIONS && <label>Link a design as a version
          <select value={linking?.stepId === step.id ? linking.designId : ''} onChange={event => setLinking(event.target.value ? { stepId: step.id, designId: event.target.value } : null)}>
            <option value="">Choose a design…</option>{designs.filter(entry => entry.id !== step.designId && !linked.has(entry.id) && !recordedIds.has(entry.id) && !shellIds.has(entry.id)).map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </label>}
        {/* Linking is for good (review cb78c9d 3): said before it happens. */}
        {linking?.stepId === step.id && designs.some(entry => entry.id === linking.designId) && <div className="fs-confirm" role="alert">
          <p>“{nameOf(linking.designId)}” becomes a version of {step.name} and the one in use. From now on it is a redesign: it goes into Pega only through Case type → Publish to Pega, also if you remove it from this step later.</p>
          <div className="fs-version-tools"><button type="button" className="button primary small" onClick={() => { commit(addRedesign(flow, step.id, linking.designId)); setLinking(null); }}>Link it</button><button type="button" className="button ghost small" onClick={() => setLinking(null)}>Cancel</button></div>
        </div>}
        <fieldset>
          <legend>Link to Pega</legend>
          <small>Filled in by Record from Pega. Run in Pega and the exported app use them to show this screen for the right Pega step.</small>
          <label>Flow action<input value={step.actionId} spellCheck={false} placeholder="e.g. EnterRecipeDetails" onChange={event => commit(updateStep(flow, step.id, { actionId: event.target.value.trim() }))} /></label>
          <label>View<input value={step.viewId} spellCheck={false} placeholder="e.g. EnterRecipeDetails" onChange={event => commit(updateStep(flow, step.id, { viewId: event.target.value.trim() }))} /></label>
        </fieldset>
        <div className="fs-detail-tools">
          <button className="button ghost small" onClick={() => commit(moveStep(flow, step.id, -1))} title="Earlier (moves into the previous stage from the top)"><ArrowUp size={14} />Earlier</button>
          <button className="button ghost small" onClick={() => commit(moveStep(flow, step.id, 1))} title="Later (moves into the next stage from the bottom)"><ArrowDown size={14} />Later</button>
          <button className="button ghost small danger" onClick={() => commit(removeStep(flow, step.id))} title="Remove the step; its designs are kept"><Trash2 size={14} />Remove</button>
        </div>
      </div>}
    </li>;
  }

  return <div className="fs-board">
    <p className="fs-intro">A case moves through <b>stages</b> from left to right. In each stage people do <b>steps</b>; each step shows one screen. <b>Redesign</b> a step to change its screen; the recorded one is kept.</p>
    <div className="fs-lane">
      {main.map(stageColumn)}
      <button className="fs-add-stage" onClick={() => commit(addStage(flow, createStage(`Stage ${main.length + 1}`)))}><Plus size={15} />Stage</button>
    </div>
    {!!alternate.length && <>
      <h4 className="fs-lane-title">Alternate stages <small>reached by a decision or action, not on the main path</small></h4>
      <div className="fs-lane">{alternate.map(stageColumn)}</div>
    </>}
  </div>;
}

/** A step's versions: each is a design with a name you choose and labels worked out from it; exactly
 *  one is in use, and only that one is previewed, published and exported. */
function Versions({ flow, step, designs, commit, openDesign, newVersion, renameDesign }: { flow: CaseFlow; step: FlowStep; designs: DesignMeta[]; commit: (flow: CaseFlow) => void; openDesign: (id: string) => void; newVersion?: (step: FlowStep) => void; renameDesign?: (id: string, name: string) => void }) {
  const all = stepVersions(step);
  const ids = all.filter(id => designs.some(entry => entry.id === id));
  // Versions whose design was deleted still count towards the limit: listed so they can be removed (review cb78c9d 7).
  const missing = all.filter(id => !ids.includes(id));
  const [comparing, setComparing] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => { const bump = () => setTick(value => value + 1); window.addEventListener(JOURNEY_CHANGED, bump); return () => window.removeEventListener(JOURNEY_CHANGED, bump); }, []);
  const [names, setNames] = useState<Record<string, string>>({});
  const updated = designs.filter(entry => ids.includes(entry.id)).map(entry => entry.updatedAt).join();
  const labels = useMemo(() => {
    const inPega = storedInPega(flow.id);
    const record = publishRecords()[templateKey(redesignTemplateOptions(flow, step, inPega))];
    return Object.fromEntries(ids.map(id => {
      try {
        const design = loadStoredDesign(id);
        const counts = summarize(checkDesign(design, { colors: resolveTheme(design.theme), ...redesignChecksOptions(inPega) }));
        const changedAt = designs.find(entry => entry.id === id)?.updatedAt ?? 0;
        return [id, versionLabels(design, { errors: counts.error, warnings: counts.warning, published: record?.designId === id && (record.at ?? 0) >= changedAt })];
      } catch { return [id, ['cannot be read']]; }
    }));
  }, [flow, step, ids.join(), updated, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const nameOf = (id: string) => designs.find(entry => entry.id === id)?.name ?? 'Design';
  const inUse = flow.screens !== 'recorded' ? step.redesignId : undefined;
  if (!ids.length && !missing.length) return null;
  return <fieldset className="fs-versions">
    <legend>Versions of this screen</legend>
    {flow.screens === 'recorded' && <small>None is in use: the case type is set to use screens as recorded (Redesign → Screens to use).</small>}
    <ol>{ids.map((id, index) => <li key={id} className={id === inUse ? 'in-use' : ''}>
      <div className="fs-version-head">
        <span className="fs-version-number">{index + 1}</span>
        <input aria-label={`Name of version ${index + 1}`} value={names[id] ?? nameOf(id)} maxLength={120}
          onChange={event => setNames(current => ({ ...current, [id]: event.target.value }))}
          onBlur={() => { const name = (names[id] ?? '').trim(); if (renameDesign && name && name !== nameOf(id)) renameDesign(id, name); setNames(({ [id]: _, ...rest }) => rest); }}
          onKeyDown={event => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur(); }} readOnly={!renameDesign} />
      </div>
      <small className="fs-version-labels">{labels[id]?.join(' · ')}</small>
      <div className="fs-version-tools">
        {id === step.redesignId ? <><span className="fs-badge"><Check size={12} />In use</span><button type="button" className="fs-link" title="This step shows the screen as recorded again; the versions stay here" onClick={() => commit(useRecorded(flow, step.id))}>Use the recorded screen</button></>
          : <button type="button" className="fs-link" onClick={() => commit(useVersion(flow, step.id, id))}>Use this one</button>}
        <button type="button" className="fs-link" onClick={() => openDesign(id)}><ExternalLink size={13} />Open</button>
        {id !== step.redesignId && <button type="button" className="fs-link danger" title="Take it out of this step's versions. The design stays in My designs, still marked as a redesign: it goes into Pega only through Case type → Publish to Pega" onClick={() => commit(dropVersion(flow, step.id, id))}><Trash2 size={13} />Remove</button>}
      </div>
    </li>)}
    {missing.map(id => <li key={id} className="missing"><small>A version whose design was deleted.</small>{id === step.redesignId ? <div className="fs-version-tools"><small>It is the one in use.</small><button type="button" className="fs-link" onClick={() => commit(useRecorded(flow, step.id))}>Use the recorded screen</button></div> : <div className="fs-version-tools"><button type="button" className="fs-link danger" onClick={() => commit(dropVersion(flow, step.id, id))}><Trash2 size={13} />Remove</button></div>}</li>)}
    </ol>
    <div className="fs-version-actions">
      {newVersion && <button type="button" className="button ghost small" disabled={all.length >= MAX_VERSIONS} title={all.length >= MAX_VERSIONS ? `A step keeps at most ${MAX_VERSIONS} versions (deleted ones count until removed): remove one first` : 'A copy of the version in use, to change without losing it'} onClick={() => newVersion(step)}><Copy size={13} />Another version</button>}
      {ids.length > 1 && <button type="button" className="button ghost small" aria-expanded={comparing} onClick={() => setComparing(value => !value)}>Compare</button>}
    </div>
    {comparing && ids.length > 1 && <table className="journey-table fs-compare"><thead><tr><th />{ids.map((id, index) => <th key={id} scope="col">{index + 1}. {nameOf(id)}{id === step.redesignId ? ' (in use)' : ''}</th>)}</tr></thead>
      <tbody>{['Layout', 'Fields', 'Other parts', 'Motion', 'Look', 'Checks', 'Published'].map((row, at) => <tr key={row}><th scope="row">{row}</th>{ids.map(id => <td key={id}>{compareCell(labels[id] ?? [], at)}</td>)}</tr>)}</tbody></table>}
  </fieldset>;
}

/** One row of Compare from a version's labels (the order versionLabels gives them). */
function compareCell(labels: string[], row: number): string {
  const find = (test: (label: string) => boolean) => labels.find(test);
  switch (row) {
    case 0: return labels[0] ?? '';
    case 1: return labels[1] ?? '';
    case 2: return find(label => label.startsWith('+ '))?.slice(2) ?? 'none';
    case 3: return find(label => label === 'motion') ? 'yes' : 'no';
    case 4: return find(label => label.startsWith('look: '))?.replace(/^look: /, '') ?? '';
    case 5: return find(label => label.endsWith('to fix') || label.endsWith('warning') || label.endsWith('warnings') || label === 'checks pass') ?? '';
    default: return find(label => label === 'published') ? 'from this browser' : 'no';
  }
}
