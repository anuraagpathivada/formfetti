import { republishNote } from './pega-registration';
import CockpitSetup from './CockpitSetup';
import ShellSetup from './ShellSetup';
import StepButtons from './StepButtons';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { guardrailLine } from './pega-support';
import type { ReactNode } from 'react';
import { publishBlock, ownCodeItem } from './component-library';
import { HOSTED } from './HostedGate';
import { issueRunnerTicket } from './cloud';
import { pegaRoot } from './preview-pass';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, CircleDot, Download, ExternalLink, FileCode2, Loader2, Play, Plug, Plus, Send, Square, Trash2, Upload } from 'lucide-react';
import { strToU8, zipSync } from 'fflate';
import { bindRecording, originOf, recordingStatus, shouldRecordAgain } from './recording-origin';
import { changesSeen, recordStepAgain } from './flow';
import { changesFor, changesLine, compareRecordings, structuralOnly } from './pega-changes';
import type { PegaChange } from './pega-changes';
import type { PegaWhere, RecordingStatus } from './recording-origin';
import { noRoomFor, roomLeft } from './limits';
import { approvalDecisionsOf, automaticEvents, recordedStepFor, recordedStepKind, referenceChoices, parallelSteps, stopReason, caseTypeLabel, isFlowProblem, orderLikeDesign, placeRecordedStep, syncStages, viewTemplateOf } from './flow';
import { getCatalog } from './pega-catalog';
import { parseFlow, createFlow, startOver, designFromFields, flowManifest, addRedesign, cockpitChosen, flowSteps, isStepRedesign, linkedRedesignIds, stepVersions, MAX_VERSIONS, loadFlows, redesignCount, saveFlows, screenOf, stepTemplateOptions, updateStep, withScreens } from './flow';
import type { CaseFlow, FlowStep, StepKind } from './flow';
import { DxApi, caseInfoOf, uiFieldsOf } from './dx-api';
import type { CaseSummary } from './dx-api';
import { checkPublishTarget, checkPublished } from './publish-target';
import { formRecipeOf, publishSettingsProblem } from './publish-recipe';
import { savedForPublish } from './publish-save';
import { pegaSession, loadConfig, liveProject } from './PegaConnect';
import { RedesignApplication } from './RedesignApplication';
import type { CasePlace } from './case-journey';
import { JOURNEY_CHANGED, JOURNEY_STEPS, journeyStatus, menuLookName, stepLabel } from './case-journey';
import type { JourneyStep, StepState } from './case-journey';
import { batchPlan, publishedRedesigns, redesignChecksOptions, redesignTemplateOptions, screenOverview, storedInPega } from './case-redesign';
import { browserGuardStore, openRuns } from './redesign-guard';
import { shownServer } from './presentation';
import { PublishProgress, usePublishRun } from './PublishProgress';
import { dateTimeInput, isNotFound, isNumericType, runnerLaunch, toContent, valueAt } from './pega';
import { caseValuesFor, contentWithView, rememberCaseValues } from './case-values';
import { connectRunner, RunnerTransport } from './runner-bridge';
import type { PegaField } from './pega';
import { listDesigns, loadStoredDesign, publishRecords, publishedTemplates, recordPublish } from './store';
import { LOOK_SWITCHED_NOTE, bindingsOf, lookRecord, lookSwitchNote, publishPlan, runConfirmKey, startLook, appPageKinds } from './publish-kinds';
import { ChangeList, useConfirm } from './PublishNotes';
import { subscribePulled, syncNow } from './sync';
import { changeAll } from './redesign-change';
import type { ChangeFlows } from './redesign-change';
import { activeSpace, canEditSpace, uniqueName } from './scope';
import { claimItems, holdLock, lockMessage, lockSnapshot, retryLock, subscribeLocks } from './locks';
import { CloudHistory } from './CloudHistory';
import { FlowStages } from './FlowStages';
import { RedesignCaseType } from './RedesignCaseType';
import type { DesignMeta } from './store';
import { createDesign as createBlankDesign, exportFormTemplate, parseDesign, templateKey } from './studio';
import { buildSample, SAMPLE_NAME, SAMPLE_STEPS } from './sample-case';
import { appPageStarter } from './sections';
import { parseFields } from './cockpit';
import { shellTemplates } from './shell-templates';
import type { Design, TemplateOptions } from './studio';
import { displayAsComponents } from './publish-display-as';
import { exportBoundComponents } from './pega-components';
import { withStandardFiles } from './pega-dx';
import { checkDesign, summarize } from './guidelines';
import { resolveTheme } from './themes';

const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const viewIdOf = (data: any): string => String(data?.uiResources?.root?.config?.name ?? '');
const PUBLISH_KEY = 'constellation-studio.publish';

interface Props {
  /** A small drawing of a stored screen in its own look (the sample case type shows its screens). */
  picture?: (id: string) => ReactNode;
  designs: DesignMeta[];
  /** Saves a new design and returns its id. */
  createDesign: (design: Design) => string;
  /** Takes designs away again that were made for a change that did not go through. */
  dropDesign: (id: string) => void;
  openDesign: (id: string) => void;
  preview: (flow: CaseFlow) => void;
  exportApp: (flow: CaseFlow) => void;
  openConnect: () => void;
  /** Renames a design (a version's name is its design's name). */
  /** Called after each change with every design linked as a redesign, so the studio marks them (src/store.ts markRedesigns). */
  onLinked?: (ids: string[]) => void;
  renameDesign?: (id: string, name: string) => void;
  /** Where to open: the remembered case type and step, or a ⌘K command's step (a new `n` asks again). */
  request?: { flowId?: string; step?: CasePlace; caseType?: { id: string; name: string }; sample?: boolean; n: number };
  /** Told on every change of case type or step, so the studio comes back to the same place. */
  onPlace?: (flowId: string, step: JourneyStep) => void;
  /** The last download of each case type's app (Export app), from the studio's memory. */
  exported?: Record<string, { at: number; screens: number }>;
  /** Bumped by the studio when the connection or a download changed, so the status lines are read again. */
  refresh?: number | string;
}

const hostOf = (server: string) => { try { return new URL(server).host; } catch { return server; } };
const loadOne = (id: string): Design | null => { if (!id) return null; try { return loadStoredDesign(id); } catch { return null; } };

/** The case type workspace: a case type's journey from Connect to Export app, one step at a time, with a status per step
 * . Every step reuses the screens that did the work before. */
/** Not connected. One list, so what is worked out from it is not worked out again on every render. */
const NO_TYPES: { id: string; name: string }[] = [];
export function FlowEditor({ picture, designs, createDesign, dropDesign, openDesign, preview, exportApp, openConnect, renameDesign, onLinked, request, onPlace, exported = {}, refresh = 0 }: Props) {
  const [flows, setFlows] = useState<CaseFlow[]>(loadFlows);
  const [selectedId, setSelectedId] = useState(() => flows.some(item => item.id === request?.flowId) ? request!.flowId! : flows[0]?.id ?? '');
  const [step, setStep] = useState<CasePlace | 'history'>(request?.step ?? 'record');
  // A ⌘K command while the workspace is open moves it to that step (and case type).
  useEffect(() => {
    if (!request?.n) return;
    // A Pega case type from Projects home: its case type here, made now when it has none (saved with this list).
    if (request.caseType) {
      const known = latestFlows.current.find(item => item.caseTypeID === request.caseType!.id);
      if (known) { setSelectedId(known.id); setStep(request.step ?? 'record'); }
      else newFlow(request.caseType.name, request.caseType.id);
      return;
    }
    if (request.sample) { openSample(); return; }
    if (request.step) setStep(request.step);
    if (request.flowId && latestFlows.current.some(item => item.id === request.flowId)) setSelectedId(request.flowId);
  }, [request?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (selectedId && step !== 'history' && step !== 'application') onPlace?.(selectedId, step); }, [selectedId, step]); // eslint-disable-line react-hooks/exhaustive-deps
  const [historyNote, setHistoryNote] = useState<{ text: string; error?: boolean } | null>(null);
  const flow = flows.find(item => item.id === selectedId) ?? null;
  const designName = (id: string) => designs.find(entry => entry.id === id)?.name;
  // Which designs each App pages row offers: a menu is a
  // design with an App navigation part; Home and Case page offer page designs (Used for: Page, set or worked out).
  const pageChoices = useMemo(() => {
    const kinds = appPageKinds(designs.flatMap(entry => { try { return [{ id: entry.id, design: loadStoredDesign(entry.id) }]; } catch { return []; } }), flows);
    const isPage = (id: string, page: 'home' | 'casePage') => kinds.get(id) === 'page' || kinds.get(id) === page;
    return { shell: designs.filter(entry => kinds.get(entry.id) === 'shell'), home: designs.filter(entry => isPage(entry.id, 'home')), casePage: designs.filter(entry => isPage(entry.id, 'casePage')) };
  }, [designs, flows]);
  // Saved after every change; a full browser storage shows a message instead of breaking the page.
  const [saveError, setSaveError] = useState('');
  const loaded = useRef(flows);
  const latestFlows = useRef(flows);
  latestFlows.current = flows;
  useEffect(() => {
    // A newer list was saved between this render and now (the sample, on the first start): never write the older one over it.
    if (flows === loaded.current || flows !== latestFlows.current) return;
    try { saveFlows(flows); setSaveError(''); } catch (error) { setSaveError(error instanceof Error ? error.message : String(error)); }
  }, [flows]);
  // A teammate's change synced into this space: show it (and do not write the older copy back).
  useEffect(() => subscribePulled(() => { const next = loadFlows(); loaded.current = next; latestFlows.current = next; setFlows(next); }), []);
  // Edit lock on the selected flow (in a space): someone else editing it makes it read-only here.
  const locks = useSyncExternalStore(subscribeLocks, lockSnapshot);
  useEffect(() => selectedId && activeSpace() ? holdLock(selectedId) : undefined, [selectedId]);
  const blocked = !canEditSpace() ? 'You are a viewer in this space: you can look at case types, not change them.' : lockMessage(locks[selectedId], 'case flow');
  const blockedRef = useRef(blocked);
  blockedRef.current = blocked;
  const [blockNote, setBlockNote] = useState('');
  /** Why something new was not made: the account is full (src/limits.ts). */
  const [full, setFull] = useState('');
  useEffect(() => { setBlockNote(''); setFull(''); }, [selectedId, blocked]);
  const keepList = (list: CaseFlow[]) => {
    latestFlows.current = list;
    try { saveFlows(list); loaded.current = list; setSaveError(''); } catch (error) { setSaveError(error instanceof Error ? error.message : String(error)); }
    setFlows(list);
  };
  /** Why a case type cannot be changed now: a teammate has it open, or this person only looks. */
  const blockedFlow = useCallback((id: string) => !canEditSpace() ? 'You are a viewer in this space: you can look at case types, not change them.' : lockMessage(lockSnapshot()[id], 'case type'), [locks]); // eslint-disable-line react-hooks/exhaustive-deps
  /** One change to several screens of one or more case types (src/redesign-change.ts). In a space each is claimed first. */
  const changeFlows: ChangeFlows = async (ids, build) => {
    const release = await claimItems(ids);
    try {
      const free: CaseFlow[] = [], problems: string[] = [];
      for (const id of ids) {
        const found = latestFlows.current.find(item => item.id === id), why = blockedFlow(id);
        if (!found) problems.push('A case type is no longer here.'); else if (why) problems.push(`${found.name}: ${why}`); else free.push(found);
      }
      const done = changeAll(free, build, { create: createDesign, remove: dropDesign }, changed => {
        const next = new Map(changed.map(item => [item.id, item])), list = latestFlows.current.map(item => next.get(item.id) ?? item);
        saveFlows(list);
        latestFlows.current = list; loaded.current = list;
        setFlows(list); setSaveError('');
        onLinked?.(linkedRedesignIds());
      });
      return { saved: done.saved, problems: [...problems, ...done.problems] };
    } finally { if (activeSpace()) void syncNow().finally(release); else release(); }
  };
  const commit = (next: CaseFlow) => {
    if (blockedRef.current && next.id === selectedId) { setBlockNote(blockedRef.current); return; }
    // Saved right away, not after the next render: "Design"/"Redesign"/"Open" leave this page in the same click,
    // and a change waiting for a render was lost with it.
    keepList(latestFlows.current.map(item => item.id === next.id ? next : item));
    // Every design linked as a redesign is marked as one at once, not at the next start (review fb890da, SAFETY 2).
    onLinked?.(linkedRedesignIds());
  };
  function newFlow(name?: string, caseTypeID?: string) {
    const full = noRoomFor('flow');
    if (full) { setFull(flows.some(item => item.sample) ? `${full} The sample claim counts as one: delete it under Manage case types.` : full); return; }
    setFull('');
    const created = createFlow(uniqueName(name ?? 'New case type', flows.map(item => item.name)), caseTypeID);
    keepList([created, ...latestFlows.current]);
    setSelectedId(created.id);
    setStep('record');
  }
  /** Opens the sample case type at Redesign, made on first use (src/sample-case.ts). Saved at once: its screens are too. */
  function openSample() {
    const known = latestFlows.current.find(item => item.sample);
    if (!known) {
      const problem = !canEditSpace() ? 'You are a viewer in this space: you can look at case types, not change them.' : noRoomFor('flow') ?? noRoomFor('design', SAMPLE_STEPS.length);
      if (problem) { setFull(problem); return; }
      const ids: string[] = [];
      try {
        const made = buildSample(uniqueName(SAMPLE_NAME, latestFlows.current.map(item => item.name)), design => { const id = createDesign(design); ids.push(id); return id; });
        const list = [made, ...latestFlows.current];
        saveFlows(list);
        latestFlows.current = list; loaded.current = list;
        setFlows(list); setSelectedId(made.id);
      } catch (error) { ids.forEach(dropDesign); setSaveError(message(error)); return; } // all of it or none
    } else setSelectedId(known.id);
    setFull(''); setStep('redesign');
  }
  // Deleting asks first, like designs (Delete / Keep in the row).
  const [confirmDelete, setConfirmDelete] = useState('');
  /** In a space a case type that has, or had, redesigned screens is emptied, not deleted: it is what holds them back from
   *  Pega on every device (a design's own mark can be missing there: a teammate's copy, Trash; reviews 9cbca80–67b3a81). */
  const startsOver = (item: CaseFlow) => !!activeSpace() && startOver(item, '').heldRedesigns !== undefined;
  function deleteFlow(id: string) {
    setConfirmDelete('');
    if (!canEditSpace() || locks[id]?.state === 'theirs') { setBlockNote(!canEditSpace() ? 'Viewers cannot delete case types.' : lockMessage(locks[id], 'case flow')); return; }
    const doomed = flows.find(item => item.id === id);
    if (doomed && startsOver(doomed)) {
      const next = startOver(doomed, uniqueName('New case type', flows.map(item => item.name)));
      commit(next);
      setSelectedId(id); setStep('record'); setFull('');
      return;
    }
    keepList(latestFlows.current.filter(item => item.id !== id));
    if (selectedId === id) setSelectedId(flows.find(item => item.id !== id)?.id ?? '');
  }
  function designStep(target: FlowStep) {
    if (!flow) return;
    const full = noRoomFor('design');
    if (full) { setFull(full); return; }
    const id = createDesign(designFromFields(target.name, [], flow.name));
    commit(updateStep(flow, target.id, { designId: id }));
  }
  /** Starts the app's home or case page as a new design made of studio sections, then opens it to change. */
  function designPage(page: 'home' | 'casePage' | 'shell') {
    if (!flow) return;
    const full = noRoomFor('design');
    if (full) { setFull(full); return; }
    const design = createBlankDesign('blank');
    design.name = `${flow.name} – ${page === 'home' ? 'Home' : page === 'shell' ? 'App shell' : 'Case page'}`;
    if (page !== 'shell') { design.usedFor = 'page'; design.appPage = page; }
    // The page is the design's root column (full width on every artboard), not an item on a free canvas.
    // The case type's own properties from the Pega catalogue (Connect to Pega), when the studio has read them.
    // Started from the cockpit (Case page → Make it editable): the cockpit's own header fields come first.
    const cockpitFields = page === 'casePage' ? parseFields(flow.casePage?.fields) : [];
    const fields = cockpitFields.length ? cockpitFields : (getCatalog()?.properties ?? []).filter(item => !item.system && item.caseTypes.some(name => name === flow.name || name === caseTypeLabel(flow.caseTypeID)))
      // A title or name first: it is what people recognise a case by.
      .sort((a, b) => Number(/title|name/i.test(b.id)) - Number(/title|name/i.test(a.id))).slice(0, 6).map(item => ({ label: item.label || item.id, property: item.id }));
    // The App shell starts as the Work Portal frame (menu with this case type's New item, header search, work area,
    // right pane beside an open case), as Insert → App shells does.
    if (page === 'shell') design.root = { ...shellTemplates[0].build(flow.name, flow.caseTypeID ? [{ name: flow.name, id: flow.caseTypeID }] : []), padding: 0 };
    else design.root = { ...appPageStarter(page, flow.name, fields, { stages: flow.stages.filter(stage => !stage.alternate).map(stage => stage.name), steps: flowSteps(flow).map(({ step: entry }) => entry.name) }), padding: 32 };
    const id = createDesign(design);
    commit({ ...flow, pages: { ...flow.pages, [page]: id } });
    openDesign(id);
  }
  /** Copies the screen as recorded into a new design to change freely; the recorded one stays as it is, and an earlier
   *  redesign of the step stays as a version. */
  function redesignStep(target: FlowStep) {
    if (!flow || !target.designId) return;
    // At the limit no copy is made (it could not be linked; review cb78c9d 7).
    if (stepVersions(target).length >= MAX_VERSIONS) return;
    const full = noRoomFor('design');
    if (full) { setFull(full); return; }
    let source: Design;
    try { source = loadStoredDesign(target.designId); } catch { return; }
    // Marked as a redesign from the start, so the guard holds it even if it is unlinked later (review fb890da, SAFETY 2).
    const id = createDesign({ ...source, name: `${source.name} (redesign)`, origin: 'redesign' });
    // Made from the recording as it is now: nothing in Pega has changed since.
    commit(changesSeen(addRedesign(flow, target.id, id), target.id));
    openDesign(id);
  }
  /** Another version of a step's screen: a copy of the version in use (or of the recorded screen), which becomes the one in use. */
  function newVersion(target: FlowStep) {
    if (!flow) return;
    const from = target.redesignId || target.designId;
    if (!from) return;
    let source: Design;
    try { source = loadStoredDesign(from); } catch { return; }
    const count = stepVersions(target).length + 1;
    if (stepVersions(target).length >= MAX_VERSIONS) return;
    const full = noRoomFor('design');
    if (full) { setFull(full); return; }
    const id = createDesign({ ...source, name: `${target.name} – version ${count}`, origin: source.origin ?? 'redesign' });
    commit(addRedesign(flow, target.id, id));
  }
  /** Pega's changes in a redesign (src/PegaChanges.tsx): kept as a new version, which becomes the one in use. Returns why
   *  not when it could not be made. `design` null: the redesign stays as it is and the changes are not offered again. */
  function takeChanges(target: FlowStep, design: Design | null): string {
    if (!flow) return '';
    if (!design) { commit(changesSeen(flow, target.id)); return ''; }
    if (stepVersions(target).length >= MAX_VERSIONS) return `A step keeps at most ${MAX_VERSIONS} versions: remove one first.`;
    const full = noRoomFor('design');
    if (full) return full;
    const id = createDesign({ ...design, name: `${target.name} – version ${stepVersions(target).length + 1}`.slice(0, 120), origin: design.origin ?? 'redesign' });
    commit(changesSeen(addRedesign(flow, target.id, id), target.id));
    return '';
  }
  const redesigns = flow ? redesignCount(flow) : 0;
  /** What preview, publish and export use: redesigned screens where a step has one, or the screens as recorded. */
  const used = flow ? withScreens(flow) : null;
  const steps = flow ? flowSteps(flow) : [];
  const designed = steps.filter(({ step: entry }) => entry.designId && designName(entry.designId)).length;

  // ---- Status lines (src/case-journey.ts): only what the studio knows, read again on every change. ----
  // Read again when a publish record or a guarded run changes, when the tab comes back, and on the studio's refresh.
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick(value => value + 1);
    window.addEventListener(JOURNEY_CHANGED, bump); window.addEventListener('focus', bump);
    return () => { window.removeEventListener(JOURNEY_CHANGED, bump); window.removeEventListener('focus', bump); };
  }, []);
  // The screens as the guarded run sees them, with the case type's chosen look in Pega (review fb890da 9, 10).
  const inPega = flow ? storedInPega(flow.id) : 'theme';
  const screens = useMemo(() => {
    if (!flow) return { entries: [], plans: [] };
    const entries = screenOverview(flow, loadOne, design => summarize(checkDesign(design, { colors: resolveTheme(design.theme), ...redesignChecksOptions(inPega) })));
    return { entries, plans: batchPlan(flow, entries, loadOne, inPega) };
  }, [flow, designs, inPega, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const status = useMemo(() => {
    const client = pegaSession();
    const config = loadConfig();
    const host = config.server ? shownServer(hostOf(config.server)) : '';
    const connection = client?.connected ? { state: 'connected' as const, host, version: config.pegaVersion, caseTypes: liveProject()?.caseTypes.length }
      : config.server ? { state: 'signed-out' as const, host } : { state: 'none' as const };
    if (!flow) return journeyStatus({ flow: null, connection });
    const records = publishRecords();
    // A redesigned step counts as published when this browser published the design it uses now, under its current
    // release, and the design has not changed since (review fb890da 8).
    const changed = (id: string) => designs.find(entry => entry.id === id)?.updatedAt ?? 0;
    // Counted among the screens the run would take now, so "N of M" compares like with like (review cb78c9d 2).
    const readyIds = new Set(screens.plans.filter(plan => !plan.blockers.length).map(plan => plan.stepId));
    const publishedOnes = publishedRedesigns({ ...flow, stages: flow.stages.map(stage => ({ ...stage, steps: stage.steps.filter(item => readyIds.has(item.id)) })) }, records, changed, inPega);
    const toFix = flow.screens === 'recorded' ? 0 : screens.entries.filter(entry => entry.usedId && entry.usedId !== entry.sourceId).reduce((sum, entry) => sum + (entry.checks?.error ?? 0), 0);
    // What Publish and set up would take now: redesigned plans with no blocker.
    const redesignedPlans = screens.plans.filter(plan => plan.designId && screens.entries.find(entry => entry.step.id === plan.stepId)?.sourceId !== plan.designId);
    const ready = redesignedPlans.filter(plan => !plan.blockers.length).length;
    const ids = new Set([...flowSteps(flow).map(({ step: entry }) => screenOf(flow, entry)), flow.pages?.home, flow.pages?.casePage, flow.pages?.shell].filter(Boolean));
    const changedAt = Math.max(flow.updatedAt, ...designs.filter(entry => ids.has(entry.id)).map(entry => entry.updatedAt));
    // Only a run on this server that touched this case type's views.
    let openRun = false;
    try { openRun = openRuns(browserGuardStore(), config.server ?? '').some(run => run.views.some(view => view.className.toLowerCase() === flow.caseTypeID.toLowerCase())); } catch { /* unreadable storage: no run shown */ }
    return journeyStatus({ flow, connection, published: { count: publishedOnes.length, ruleset: publishedOnes[0]?.ruleset, version: publishedOnes[0]?.rulesetVersion }, ready, held: redesignedPlans.length - ready, openRun, toFix, exported: exported[flow.id], changedAt });
  }, [flow, designs, exported, refresh, tick, screens, inPega]); // eslint-disable-line react-hooks/exhaustive-deps

  // Focus moves to the step's heading when the workspace opens or the step changes, so a screen reader hears where it is.
  const headRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { headRef.current?.focus({ preventScroll: true }); }, [step, selectedId]);
  const at = JOURNEY_STEPS.findIndex(item => item.id === step);
  const recordedCount = steps.filter(({ step: entry }) => entry.designId).length;
  const go = (target: JourneyStep) => setStep(target);
  const footer = (next?: JourneyStep, extra?: ReactNode) => <footer className="journey-foot">
    {at > 0 && <button className="button secondary small" onClick={() => go(JOURNEY_STEPS[at - 1].id)}><ArrowLeft size={14} />Back</button>}
    {extra}
    {next && <button className="button primary small" disabled={next === 'redesign' && !recordedCount} title={next === 'redesign' && !recordedCount ? 'Record at least one screen first' : undefined} onClick={() => go(next)}>Next: {stepLabel(next)}<ArrowRight size={14} /></button>}
  </footer>;
  const empty = (what: string) => <div className="journey-empty"><p>Nothing to {what} yet. Record the case type first: the studio walks one real case and saves a screen per step.</p><button className="button secondary small" onClick={() => go('record')}>Go to Record</button></div>;
  const lookPanel = flow && <RedesignCaseType key={flow.id} part="design" flow={flow} commit={commit} changeFlows={changeFlows} createDesign={createDesign} openDesign={openDesign} openConnect={openConnect} />;
  const caseTypes = liveProject()?.caseTypes ?? NO_TYPES;
  const [startType, setStartType] = useState('');
  const ownFlows = useMemo(() => flows.filter(item => !item.sample), [flows]);
  const unrecorded = caseTypes.filter(type => !ownFlows.some(item => item.caseTypeID === type.id));
  const several = ownFlows.length > 0 && ownFlows.length + unrecorded.length > 1;
  const icon = (state: StepState, index: number) => state === 'done' ? <Check size={12} /> : <span>{index + 1}</span>;

  return <div className={`flow-editor journey${flow || flows.length ? '' : ' no-flow'}`}>
    {(flow || flows.length > 0) && <aside className="flow-list journey-steps" aria-label="Case type steps">
      {flows.length > 0 && <div className="journey-pick">
        <label className="field-label">Case type<select value={flow ? selectedId : ''} onChange={event => { setSelectedId(event.target.value); if (step === 'application') setStep('redesign'); }}>{!flow && <option value="" disabled>Choose a case type</option>}{flows.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        {flow?.caseTypeID && !flow.sample && <small title={flow.caseTypeID}>{flow.caseTypeID}</small>}
      </div>}
      {flow && <ol className="journey-list">{JOURNEY_STEPS.map((item, index) => {
        const line = status[item.id];
        return <li key={item.id}>
          {item.id === 'publish' && <div className="journey-finish">Finish: one or both</div>}
          <button type="button" className={`journey-step state-${line.state}${step === item.id ? ' current' : ''}`} aria-current={step === item.id ? 'step' : undefined} onClick={() => go(item.id)}>
            <span className="journey-icon" aria-hidden="true">{icon(line.state, index)}</span>
            <span className="journey-text"><b>{line.state === 'done' ? `${index + 1} ` : <span className="sr-only">{`${index + 1} `}</span>}{item.label}{item.optional && <span className="journey-optional">optional</span>}</b><small>{line.text}</small></span>
          </button>
        </li>;
      })}</ol>}
      {flow && several && <button type="button" className={`fs-link journey-history${step === 'application' ? ' current' : ''}`} aria-current={step === 'application' ? 'page' : undefined} onClick={() => setStep('application')}>All case types together</button>}
      {flow && activeSpace() && <button type="button" className={`fs-link journey-history${step === 'history' ? ' current' : ''}`} onClick={() => setStep('history')}>Version history</button>}
      <details className="journey-manage">
        <summary>Manage case types</summary>
        <button className="button secondary small" onClick={() => newFlow()}><Plus size={14} />New case type</button>
        {!flows.some(item => item.sample) && <button className="button ghost small" onClick={openSample}>Try the sample claim</button>}
        {flows.map(item => <div key={item.id} className={`flow-row ${item.id === selectedId ? 'current' : ''}`}>
          <button onClick={() => { setSelectedId(item.id); if (step === 'application') setStep('redesign'); }}><strong>{item.name}</strong><small>{item.sample ? 'Sample' : item.caseTypeID || 'No Pega case type'} · {flowSteps(item).length} steps</small></button>
          {confirmDelete === item.id
            ? <span className="design-confirm"><button className="danger" title={startsOver(item) ? 'Empties this case type so you can record another. Its designs stay in My work; Version history keeps the steps.' : undefined} onClick={() => deleteFlow(item.id)}>{startsOver(item) ? 'Start over' : 'Delete'}</button><button onClick={() => setConfirmDelete('')}>Keep</button></span>
            : <button className="icon-only" title={startsOver(item) ? 'Start this case type over (its designs are kept)' : 'Delete this case type (its designs are kept)'} aria-label={`${startsOver(item) ? 'Start over' : 'Delete'} ${item.name}`} onClick={() => setConfirmDelete(item.id)}><Trash2 size={14} /></button>}
        </div>)}
      </details>
    </aside>}

    {!flow ? <section className="flow-main journey-start"><div>
      <h1 ref={headRef} tabIndex={-1}>Start with a case type</h1>
      <p>Record one real case in Pega, then redesign its screens.</p>
      <ol>{JOURNEY_STEPS.map((item, index) => {
        const done = item.id === 'connect' && status.connect.state === 'done', now = item.id === (status.connect.state === 'done' ? 'record' : 'connect');
        const about: Partial<Record<JourneyStep, string>> = { connect: status.connect.text, record: 'Walks one case, saves each screen', redesign: 'New layout and look', publish: 'Into App Studio', export: 'A React app of its own' };
        return <li key={item.id} className={`journey-step state-${done ? 'done' : 'todo'}${now ? ' current' : ''}`}>
          <span className="journey-icon" aria-hidden="true">{icon(done ? 'done' : 'todo', index)}</span><b>{item.label}</b><small>{item.optional ? 'Optional' : about[item.id] ?? ''}</small></li>;
      })}</ol>
      {caseTypes.length > 0
        ? <div className="journey-start-row"><select aria-label="Pega case type" value={startType || caseTypes[0].id} onChange={event => setStartType(event.target.value)}>{caseTypes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
          <button className="button primary" onClick={() => { const chosen = caseTypes.find(item => item.id === (startType || caseTypes[0].id)); if (chosen) newFlow(chosen.name, chosen.id); }}>Start</button></div>
        : <div className="journey-start-row"><button className="button primary" onClick={openConnect}>Connect to Pega</button><button className="button secondary" onClick={openSample}>Try the sample claim</button></div>}
      <button className="fs-link" onClick={() => newFlow()}>Build one by hand</button>{saveError && <p className="field-error" role="alert">{saveError}</p>}{full && <p className="field-help" role="status">{full}</p>}</div>
    </section> : step === 'application' ? <section className="flow-main journey-main">
      {(saveError || full) && <div className="deployment-disclaimer pega-error" role="alert">{saveError || full}</div>}
      <header className="journey-head"><h2 ref={headRef} tabIndex={-1}>All case types together</h2></header>
      <div className="journey-body"><RedesignApplication flows={ownFlows} missing={unrecorded} known={caseTypes} blocked={blockedFlow} changeFlows={changeFlows} start={() => newFlow()}
        go={(id, target) => { setSelectedId(id); setStep(target); }} record={type => newFlow(type.name, type.id)} /></div>
    </section> : <section className="flow-main journey-main">
      {saveError && <div className="deployment-disclaimer pega-error" role="alert">{saveError}</div>}
      {(blocked || blockNote || full) && <div className="lock-banner flow-lock" role="status"><span>{blocked || blockNote || full}</span>{locks[selectedId]?.state === 'theirs' && <button className="button secondary small" onClick={() => { void retryLock(selectedId).then(() => setBlockNote('')); }}>Try again</button>}</div>}
      {step !== 'history' && <header className="journey-head"><h2 ref={headRef} tabIndex={-1}>{at + 1}  {stepLabel(step)}</h2><span>{status[step].text}</span></header>}
      <div className="journey-body">
        {flow.sample && step !== 'history' && step !== 'record' && step !== 'publish' && <div className="sample-note" role="note">
          <p><b>A made-up claim, to try without Pega.</b> {!redesigns ? 'Pick a kit and a layout, redesign the screens, then click through them.' : 'Open a screen to change it, or preview the whole claim.'}</p>
          <button className="button secondary small" onClick={() => newFlow()}>Use my own case type</button></div>}
        {step === 'connect' && <div className="journey-connect">
          <p><b>{status.connect.text}</b></p>
          <p className="field-help">Formfetti lists the case types, records a real case and publishes through this connection. Nothing is written to Pega in this step.</p>
          <button className="button primary small" onClick={openConnect}><Plug size={14} />{status.connect.state === 'done' ? 'Change connection' : 'Connect to Pega'}</button>
        </div>}

        {step === 'record' && flow.sample && <>
          <div className="journey-connect"><p><b>These screens came with Formfetti</b></p>
            <p className="field-help">With your own case type, Formfetti walks one real case in Pega here and saves each screen it meets, with its fields, labels and rules.</p>
            <button className="button primary small" onClick={() => newFlow()}>Use my own case type</button></div>
        </>}
        {step === 'record' && !flow.sample && <>
          <div className="journey-names">
            <label className="field-label">Name<input value={flow.name} onChange={event => commit({ ...flow, name: event.target.value })} /></label>
            <label className="field-label">Pega case type<input value={flow.caseTypeID} placeholder="ORG-App-Work-Loan" spellCheck={false} onChange={event => commit({ ...flow, caseTypeID: event.target.value.trim() })} /></label>
          </div>
          <FlowRecorder flow={flow} commit={commit} createDesign={createDesign} openConnect={openConnect} />
          <h3 className="journey-sub" id="journey-stages">What was recorded</h3>
          <p className="field-help">The stages and steps, with the screen for each. You can also build them by hand here: add a stage or a step, then Design it.</p>
          <FlowStages flow={flow} designs={designs} commit={commit} openDesign={openDesign} designStep={designStep} redesignStep={redesignStep} newVersion={newVersion} takeChanges={takeChanges} renameDesign={renameDesign} />
        </>}

        {step === 'redesign' && (!recordedCount ? empty('redesign') : <>
          {flow.sample && lookPanel}
          <div className="journey-row">
            <label className="field-label flow-screens">Screens to use
              <select aria-label="Screens to use" value={flow.screens ?? 'redesigned'} onChange={event => commit({ ...flow, screens: event.target.value as 'redesigned' | 'recorded' })}>
                <option value="redesigned">Redesigned where available{redesigns ? ` (${redesigns})` : ''}</option>
                <option value="recorded">As recorded</option>
              </select>
            </label>
            <button className="button secondary small" disabled={!designed} onClick={() => preview(used!)}><Play size={14} />Preview flow</button>
            {!flow.sample && <span className="field-help">Preview flow, Publish to Pega and Export app use these screens.</span>}
          </div>
          {flow.sample && picture && <ul className="sample-screens" aria-label="Screens">{steps.map(({ step: entry }) => { const id = screenOf(flow, entry); return designName(id) && <li key={entry.id}>
            <button type="button" onClick={() => openDesign(id)} aria-label={`Open ${entry.name}`} /><div className="sample-picture" aria-hidden="true" inert>{picture(id)}</div><b aria-hidden="true">{entry.name}</b></li>; })}</ul>}
          <FlowStages flow={flow} designs={designs} commit={commit} openDesign={openDesign} designStep={designStep} redesignStep={redesignStep} newVersion={newVersion} takeChanges={takeChanges} renameDesign={renameDesign} />
          {!flow.sample && lookPanel}
        </>)}

        {step === 'pages' && <AppPagesStep flow={flow} commit={commit} designs={designs} pageChoices={pageChoices} openDesign={openDesign} designPage={designPage} />}

        {step === 'publish' && flow.sample && <div className="journey-connect"><p><b>The sample can't go into Pega</b></p>
          <p className="field-help">Your Pega application has no such case type. Record one of your own, and this step publishes its redesigned screens and puts them on their steps in a branch. Every change is shown before it is made, and can be put back.</p>
          <button className="button primary small" onClick={() => newFlow()}>Use my own case type</button></div>}
        {step === 'publish' && !flow.sample && (!recordedCount ? empty('publish') : <>
          <RedesignCaseType key={flow.id} part="publish" routes={steps.map(({ stage, step: entry }) => {
            const redesigned = !!entry.redesignId && flow.screens !== 'recorded';
            const versions = stepVersions(entry).length;
            // What the run does comes from its own plan (review fb890da 10): held screens say why.
            const plan = redesigned ? screens.plans.find(item => item.stepId === entry.id) : undefined;
            return { id: entry.id, step: `${stage.name} › ${entry.name}`,
              screen: redesigned ? `${designName(entry.redesignId!) ?? 'Redesign'}${versions > 1 ? ` (in use, ${versions} versions)` : ''}` : entry.designId ? 'As recorded' : 'No screen',
              state: !plan ? 'stays' as const : plan.blockers.length ? 'held' as const : 'goes' as const,
              outcome: !redesigned ? 'Not changed: Pega keeps its own screen' : !plan ? 'Not changed: this kind of step is not redesigned in Pega' : plan.blockers.join(' ') || 'Published, then placed on the step’s view (saved first; can be put back)' };
          })} flow={flow} commit={commit} changeFlows={changeFlows} createDesign={createDesign} openDesign={openDesign} openConnect={openConnect} />
          <details className="journey-more"><summary>More: publish the other screens as templates too, or download them all</summary>
            <FlowPublisher flow={flow} openConnect={openConnect} />
          </details>
        </>)}

        {step === 'export' && (!recordedCount ? empty('export') : <section className="run-card journey-app"><header><h3>The app</h3><p>{flow.sample ? 'A React app on Pega’s DX API. Download the sample to read its code: it runs real cases only with a case type of your own.' : 'A React app on Pega’s DX API. It does not need a publish to Pega.'}</p></header>
          <table className="journey-table"><tbody>
            <tr><th>Screens</th><td>{designed} ({used ? flowSteps(used).filter(({ step: entry }) => entry.redesignId && flow.screens !== 'recorded').length : 0} redesigned)</td></tr>
            <tr><th>Menu</th><td>{[flow.pages?.shell ? designName(flow.pages.shell) ?? 'My design' : 'Ready-made', menuLookName(flow)].filter(Boolean).join(' · ')}</td></tr>
            <tr><th>Home page</th><td>{flow.pages?.home ? designName(flow.pages.home) ?? 'My design' : 'Ready-made · My work'}</td></tr>
            <tr><th>Case page</th><td>{flow.pages?.casePage ? designName(flow.pages.casePage) ?? 'My design' : `Ready-made · ${cockpitChosen(flow) ? 'Case cockpit' : 'Simple lists'}`}</td></tr>
          </tbody></table>
          <div className="run-foot">
            <button className="button secondary" disabled={!designed} onClick={() => preview(used!)}><Play size={15} />Preview flow</button>
            <button className="button primary" disabled={!designed} onClick={() => exportApp(used!)}><FileCode2 size={15} />Export the app</button>
          </div>
        </section>)}

        {step === 'history' && <div className="flow-history">
          {historyNote && <p className={historyNote.error ? 'account-error' : 'account-ok'} role={historyNote.error ? 'alert' : 'status'}>{historyNote.text}</p>}
          <CloudHistory key={flow.id} item={flow.id} what="case flow" notify={(text, error) => setHistoryNote({ text, error })} onRestore={data => {
            try { const restored = parseFlow(data); if (blockedRef.current) { setHistoryNote({ text: blockedRef.current, error: true }); return false; } commit({ ...restored, id: flow.id, name: flow.name, updatedAt: Date.now() }); return true; }
            catch (error) { setHistoryNote({ text: `This version could not be opened: ${error instanceof Error ? error.message : String(error)}`, error: true }); return false; }
          }} />
        </div>}
      </div>
      {step === 'connect' && footer('record')}
      {step === 'record' && footer('redesign')}
      {step === 'redesign' && footer('pages', !flow.sample && <button className="button secondary small" onClick={() => go('publish')}>Skip to Publish</button>)}
      {step === 'pages' && (flow.sample ? footer('export') : footer(undefined, <><button className="button secondary small" onClick={() => go('export')}>Export app<ArrowRight size={14} /></button><button className="button primary small" onClick={() => go('publish')}>Publish to Pega<ArrowRight size={14} /></button></>))}
      {step === 'publish' && footer(undefined, !flow.sample && <button className="button secondary small" onClick={() => go('export')}>Export app too<ArrowRight size={14} /></button>)}
      {step === 'export' && footer()}
    </section>}
  </div>;
}

/** App pages: the exported app's menu, home page and case page, each ready-made or a design of yours. */
function AppPagesStep({ flow, commit, designs, pageChoices, openDesign, designPage }: { flow: CaseFlow; commit: (flow: CaseFlow) => void; designs: DesignMeta[]; pageChoices: { shell: DesignMeta[]; home: DesignMeta[]; casePage: DesignMeta[] }; openDesign: (id: string) => void; designPage: (page: 'home' | 'casePage' | 'shell') => void }) {
  const designName = (id: string) => designs.find(entry => entry.id === id)?.name;
  const [picking, setPicking] = useState('');
  return <div className="flow-pages">
    <p className="field-help">These pages surround the case screens in the exported app. Each one is either ready-made or a design of yours.</p>
    <details className="journey-more"><summary>How do designed pages get live data?</summary><p className="field-help">Design them like any screen: case summary, details, stages, to-do, Pulse, attachments and an upload area show the open case live (fields read the property named in each line, e.g. Recipe title | — | .RecipeTitle), a timeline bound to D_pyWorkHistory with "@P .pzInsKey" shows its history, and the home page's to-do lists the signed-in user's work (rows open the task). The menu design's App navigation is the menu, and its theme and style (motion, page transitions) style the whole app.</p></details>
    {([['shell', 'App shell', 'The frame around every page: the menu, the header with case search, and the pane beside an open case. My design lists your App shells.'], ['home', 'Home page', 'What people see after signing in: their work and shortcuts.'], ['casePage', 'Case page', 'One case: header, life-cycle stages, open tasks, history, Pulse and documents.']] as const).map(([page, label, about]) => {
      const id = flow.pages?.[page];
      const linked = id ? designName(id) : undefined;
      const choices = pageChoices[page];
      const offered = choices.concat(linked && !choices.some(entry => entry.id === id) ? designs.filter(entry => entry.id === id) : []);
      const readyMade = { home: 'My work: the tasks Pega has for the person who signed in, and a button to start a case.', casePage: 'The Case cockpit or Simple lists, chosen below.', shell: 'Pega\'s Work Portal layout: a menu with My work, My cases, New and Sign out, in the look chosen below.' }[page];
      const use = (designId: string | undefined) => commit({ ...flow, pages: { ...flow.pages, [page]: designId } });
      const noun = page === 'shell' ? 'App shell' : 'page design';
      return <div key={page} className="flow-page flow-page-v2">
        <div className="flow-page-head"><b>{label}</b><small>{about}</small></div>
        <div className="flow-page-source" role="radiogroup" aria-label={`${label}: ready-made or my design`}>
          <label className={linked ? '' : 'on'}><input type="radio" name={`source-${page}`} checked={!linked} onChange={() => use(undefined)} />
            <span><b>Ready-made</b><small>{readyMade}</small></span></label>
          {/* 2026-12-22: with several designs nothing is picked silently; one is chosen in the list below. */}
          <label className={linked ? 'on' : ''}><input type="radio" name={`source-${page}`} checked={!!linked} disabled={!offered.length} onChange={() => { if (offered.length === 1) use(offered[0].id); else setPicking(page); }} />
            <span><b>My design</b><small>{offered.length ? `${offered.length} ${noun}${offered.length === 1 ? '' : 's'} to choose from.` : `No ${page === 'shell' ? 'App shell' : 'page design'} yet: press Design a new one.`}</small></span></label>
        </div>
        <div className="flow-page-design">
          {(linked || picking === page) && offered.length > 0 && <select aria-label={`${label} design`} value={linked ? id : ''} onChange={event => { if (event.target.value) { use(event.target.value); setPicking(''); } }}>
            {!linked && <option value="">Choose a design…</option>}
            {offered.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>}
          {linked && <button className="button ghost small" onClick={() => openDesign(id!)} title="Open this page in the editor"><ExternalLink size={14} />Open</button>}
          <button className="button ghost small" onClick={() => designPage(page)} title="Start a new design for this page from studio sections and open it"><Plus size={14} />Design a new one</button>
        </div>
        {page === 'casePage' && !linked && <CockpitSetup flow={flow} commit={commit} makeEditable={() => designPage('casePage')} />}
        {page === 'shell' && <ShellSetup flow={flow} commit={commit} designed={!!linked} />}
      </div>;
    })}
    <StepButtons flow={flow} commit={commit} />
  </div>;
}

/** Field input for recording (values are sent to Pega when a step is submitted). */
function StepField({ field, value, onChange, api }: { field: PegaField; value: unknown; onChange: (value: unknown) => void; api: DxApi | null }) {
  const label = <span>{field.label}{field.required && <span className="required-star"> *</span>}</span>;
  if (field.kind === 'region') return <div className="field-label">{label}<span className="field-help">A list: Pega's own list editor fills it. The recorded screen keeps a region for it; nothing is sent while recording.</span></div>;
  if (field.kind === 'reference' && field.nodeOptions?.dataPage && !field.readOnly) return <ReferenceField field={field} label={label} value={value} onChange={onChange} api={api} />;
  if (field.kind === 'checkbox' || field.kind === 'switch') return <label className="check-label"><input type="checkbox" checked={value === true} disabled={field.readOnly} onChange={event => onChange(event.target.checked)} />{label}</label>;
  if (field.readOnly) return <label className="field-label">{label}<input readOnly disabled value={value === undefined || value === null || typeof value === 'object' ? '' : String(value)} title={field.calculated ? 'Calculated by Pega: shown, not sent' : 'Read-only in Pega: shown, not sent'} />{field.calculated && <span className="field-help">Calculated by Pega.</span>}</label>;
  if (field.options.length) return <label className="field-label">{label}<select value={String(value ?? '')} onChange={event => onChange(event.target.value)}><option value="">Choose…</option>{field.options.map(option => <option key={option}>{option}</option>)}</select></label>;
  if (field.type === 'Date Time' || field.type === 'DateTime') {
    const shown = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? value : dateTimeInput(value);
    return <label className="field-label">{label}<input type="datetime-local" value={shown} onChange={event => onChange(event.target.value)} /></label>;
  }
  const time = field.kind === 'date' && /^time/i.test(field.type ?? '');
  return <label className="field-label">{label}<input type={time ? 'time' : field.kind === 'date' ? 'date' : isNumericType(field.type) ? 'number' : field.type === 'Email' ? 'email' : field.type === 'URL' ? 'url' : field.type === 'Phone' ? 'tel' : 'text'} step={isNumericType(field.type) && field.type !== 'Integer' ? 'any' : undefined} value={String(value ?? '')} onChange={event => onChange(event.target.value)} /></label>;
}

/** A Data Reference while recording: a list of its data page's records (label shown, key sent), else a key box. */
function ReferenceField({ field, label, value, onChange, api }: { field: PegaField; label: ReactNode; value: unknown; onChange: (value: unknown) => void; api: DxApi | null }) {
  const dataPage = field.nodeOptions?.dataPage ?? '';
  const keyProperty = field.nodeOptions?.keyProperty || field.property.split('.').pop() || 'pyGUID';
  const labelProperty = field.nodeOptions?.labelProperty ?? '';
  const [choices, setChoices] = useState<{ label: string; value: string }[] | null>(null);
  const [failed, setFailed] = useState('');
  useEffect(() => {
    if (!api || !dataPage) return;
    let live = true;
    api.table(dataPage, { paging: { pageNumber: 1, pageSize: 200 } })
      .then(table => { if (live) setChoices(referenceChoices(table.rows, labelProperty, keyProperty)); })
      .catch((error: unknown) => { if (live) setFailed(message(error)); });
    return () => { live = false; };
  }, [api, dataPage, labelProperty, keyProperty]);
  const current = value === undefined || value === null ? '' : String(value);
  if (!choices || !choices.length) return <label className="field-label">{label}<input value={current} placeholder={keyProperty} onChange={event => onChange(event.target.value)} />
    <span className="field-help">{failed ? `Could not load ${dataPage} (${failed}): type the record's ${keyProperty}.` : choices ? `${dataPage} has no records: type the record's ${keyProperty}.` : `Loading records from ${dataPage}…`}</span></label>;
  return <label className="field-label">{label}<select value={current} onChange={event => onChange(event.target.value)}><option value="">Choose…</option>
    {current && !choices.some(choice => choice.value === current) && <option value={current}>{current}</option>}
    {choices.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}</select></label>;
}

/**
 * Records a flow from a real case: create it, then for each assignment load its screen (fields), save a design
 * and a step, let the user fill sample values, submit, and continue until no assignment is left.
 */
function FlowRecorder({ flow, commit, createDesign, openConnect }: { flow: CaseFlow; commit: (flow: CaseFlow) => void; createDesign: (design: Design) => string; openConnect: () => void }) {
  const client = pegaSession();
  // Record as the studio's own operator (Connect to Pega) or as the user signed in in the runner window.
  const [who, setWho] = useState<'studio' | 'runner'>('studio');
  const [runner, setRunner] = useState<RunnerTransport | null>(null);
  const [joining, setJoining] = useState('');
  const api = useMemo(() => who === 'runner' ? (runner ? new DxApi(runner) : null) : client?.connected ? new DxApi(client) : null, [who, runner, client]);
  async function openRunner() {
    const launch = runnerLaunch(loadConfig());
    if ('error' in launch) { setJoining(''); note(launch.error, true); return; }
    setJoining('Waiting for the runner to sign in to Pega (sign in there if it asks)');
    try {
      const transport = await connectRunner({ ...launch, root: pegaRoot() }, undefined, HOSTED ? issueRunnerTicket : undefined);
      setRunner(transport);
      note(`Recording as ${transport.operator || 'the user'}, signed in to Pega in the runner (${launch.origin}).`);
    } catch (error) { note(message(error), true); } finally { setJoining(''); }
  }
  const [caseTypes, setCaseTypes] = useState<{ id: string; name: string }[]>([]);
  const [caseType, setCaseType] = useState(flow.caseTypeID || loadConfig().caseType);
  const [busy, setBusy] = useState('');
  const [log, setLog] = useState<{ text: string; error?: boolean; auto?: boolean }[]>([]);
  // Set when the recording stopped on a case that is still open: the stage picker stays so it can go on elsewhere.
  const [stopped, setStopped] = useState('');
  // Parallel steps open on the case (several performable assignments): the user picks which to record next.
  const [parallel, setParallel] = useState<{ id: string; name: string }[]>([]);
  const seenHistory = useRef(new Set<string>());
  const [current, setCurrent] = useState<CaseSummary | null>(null);
  const [work, setWork] = useState<{ phase: 'create' | 'assignment'; assignmentId: string; actionId: string; actions?: { id: string; name: string }[]; decisions?: { label: string; value: string }[]; decision?: string; name: string; fields: PegaField[]; values: Record<string, unknown>; eTag: string; viewId: string } | null>(null);
  const [, setDraft] = useState(flow);
  // The recording runs across awaits: `draft` in those closures is the flow as it was when the button was pressed, so
  // every step builds on `latest` (otherwise each step undid the previous ones, e.g. the case type set at the start).
  const latest = useRef(flow);
  useEffect(() => { setDraft(flow); latest.current = flow; }, [flow]);
  const note = (text: string, error = false, auto = false) => setLog(current => [...current, { text, error, auto }]);
  const apply = (next: CaseFlow) => { latest.current = next; setDraft(next); commit(next); return next; };

  async function step<T>(label: string, task: () => Promise<T>): Promise<T | null> {
    setBusy(label);
    try { return await task(); } catch (error) { note(`${label}: ${message(error)}`, true); return null; } finally { setBusy(''); }
  }
  async function listTypes() {
    if (!api) return;
    const response = await step('Listing case types', () => api.getCaseTypes());
    if (!response) return;
    const list = [...(response.data?.applicationCaseTypes ?? []), ...(response.data?.caseTypes ?? [])].map((item: any) => ({ id: String(item.ID), name: String(item.name ?? item.ID) }));
    setCaseTypes(list);
    if (!caseType && list[0]) setCaseType(list[0].id);
  }
  /** Notes where a just-saved recording came from (device-only, src/recording-origin.ts): only when recording as the
   *  studio's own connection; the runner window does not say which server or application it is on. */
  const here = (): PegaWhere | null => who === 'studio' && client?.connected ? { server: client.server, appPath: client.appPath, appAlias: client.appAlias } : null;
  const unboundIds = new Set<string>();
  function bound(designId: string): string {
    // Bound on the design AS STORED (loading adds defaults, so the in-memory copy would read as changed). A full browser
    // storage must not break the recording: the design stays, unbound, and the person is told.
    const where = here();
    if (where) {
      try { bindRecording(designId, loadStoredDesign(designId), where); }
      catch { unboundIds.add(designId); note('Could not note where this screen was recorded (browser storage is full): the AI redesign will ask to record it again.', true); }
    }
    return designId;
  }
  /** Saves a design for a screen and adds (or links) its step in the right stage. */
  function record(stageName: string, name: string, kind: StepKind, fields: PegaField[], actionId: string, viewId: string, base: CaseFlow, content: Record<string, unknown> = {}, caseId = '', caseKey = '', ours = false): CaseFlow {
    const recorded = designFromFields(name, fields, base.name);
    // The account is full: the case goes on in Pega (it must not be left half way), this screen is left out and said.
    const full = noRoomFor('design');
    if (full && !placeRecordedStep(base, stageName, { name, kind, actionId, viewId }, () => '').already) { note(`"${name}" was not saved. ${full}`, true); return apply(base); }
    let placed = placeRecordedStep(base, stageName, { name, kind, actionId, viewId }, () => bound(createDesign(recorded)));
    // Already recorded, but that recording cannot be the redesign's baseline here (another server or application, changed
    // since, never bound, or gone): this recording becomes the step's screen. Nothing is lost: designs are never deleted,
    // and when the step has no redesign yet, its old screen (perhaps edited in place) becomes the redesign, so what
    // preview, publish and export showed is what they still show.
    const existing = placed.already ? recordedStepFor(base, stageName, actionId, name) : undefined;
    const where = here();
    let again = false;
    let kept = '';
    if (existing?.designId) {
      let status: RecordingStatus = 'unbound', oldLoads = true, oldName = '';
      let changes: PegaChange[] = [];
      try {
        const old = loadStoredDesign(existing.designId);
        oldName = old.name; status = recordingStatus(existing.designId, old, where ?? { server: '', appPath: '', appAlias: '' });
        // Compared as stored (loading adds defaults). A view that already shows a screen published from the studio sends
        // the redesign's own labels and required marks back: only its fields and their types say something about Pega.
        changes = compareRecordings(old, parseDesign(structuredClone(recorded)));
        // Fields the redesign itself left out, added or drew with another control are not Pega's changes either.
        if (ours) changes = existing.redesignId ? structuralOnly(changesFor(loadStoredDesign(existing.redesignId), old, parseDesign(structuredClone(recorded)))) : [];
      } catch { oldLoads = false; status = 'changed'; }
      if (!full && where && (shouldRecordAgain(status, where) || (changes.length > 0 && !!originOf(where)))) {
        const fresh = bound(createDesign(recorded));
        // Never swap in a fresh recording that could not be bound: it would be no better than the one it replaces.
        if (unboundIds.has(fresh)) return apply(base);
        placed = { ...placed, already: false, flow: recordStepAgain(base, existing, fresh, actionId, viewId, oldLoads, { untouched: status === 'ok', changed: changes.length > 0 }) };
        again = true;
        // The earlier recording stays in My designs; say so when the step no longer points at it.
        if (oldLoads && (existing.redesignId || status === 'ok')) kept = ` The earlier recording is kept in My designs as "${oldName}".`;
      }
      if (changes.length) kept = ` ${changesLine(changes, status === 'ok')}${!again ? full ? ` Not taken: ${full}` : ' Not taken: record as the studio’s operator, with the application alias set in Connect to Pega, to take them.'
        : flowSteps(placed.flow).some(entry => entry.step.id === existing.id && entry.step.changedFrom && entry.step.redesignId) ? ' Your redesign is as it was: choose what to take under What was recorded.' : ''}${kept}`;
    }
    note(`${again ? 'Recorded again' : placed.already ? 'Already recorded' : 'Recorded'} "${name}" (${fields.length} field${fields.length === 1 ? '' : 's'}) in stage ${stageName || 'Create'}.${kept}`);
    const next = apply(placed.flow);
    // The case's own values for the screen just recorded (and its redesign): for this tab's canvas only.
    if (caseId || caseKey) rememberScreen(caseId, caseKey, content, actionId, name, stageName, placed.already ? undefined : recorded);
    return next;
  }
  /** Keeps a case's values for a step's screen and its redesign (src/case-values.ts: this tab only, never the design).
   *  The step is matched the way placeRecordedStep finds it (flow action, then name), so a renamed or moved stage still
   *  gets its values; the stage only breaks a tie when two steps share a flow action (review: wrong step). */
  function rememberScreen(caseId: string, caseKey: string, content: Record<string, unknown>, actionId: string, name: string, stageName: string, fresh?: Design) {
    const step = recordedStepFor(latest.current, stageName, actionId, name);
    if (!step) return;
    for (const id of [step.designId, step.redesignId].filter((item): item is string => !!item)) {
      let screen = id === step.designId ? fresh : undefined;
      if (!screen) { try { screen = loadStoredDesign(id); } catch { /* not saved yet: the screen as recorded is all there is */ } }
      if (screen) rememberCaseValues([id], caseId, caseValuesFor(screen, content), caseKey);
    }
  }
  /** Whether Pega's view already shows a screen published from the studio (this browser's record, or the studio's own names). */
  const fromStudio = (data: unknown) => { const template = viewTemplateOf(data); return !!template && (!!publishedTemplates()[template] || /^Studio_(Flows|Forms)_/.test(template)); };
  /** Fields of a screen; a form published from this studio keeps its designed order (its settings carry none). */
  function screenFields(data: unknown): PegaField[] {
    const fields = uiFieldsOf(data);
    const template = viewTemplateOf(data);
    const designId = template ? publishedTemplates()[template] : '';
    if (!designId) return fields;
    try { return orderLikeDesign(fields, loadStoredDesign(designId)); } catch { return fields; }
  }
  async function start() {
    if (!api || !caseType) return;
    setLog([]); setCurrent(null); setStopped(''); seenHistory.current = new Set();
    // Said before a case is made in Pega.
    const noRoom = noRoomFor('design');
    if (noRoom) { note(noRoom, true); return; }
    const left = roomLeft('design');
    if (left !== null && left < 15) note(`You have room for ${left} more design${left === 1 ? '' : 's'}; each new screen takes one.`);
    const now = latest.current;
    let base = apply({ ...now, caseTypeID: caseType, name: /^New case type( \d+)?$/.test(now.name) || now.name === 'Recorded flow' || now.name === 'New case flow' ? caseTypes.find(item => item.id === caseType)?.name ?? caseTypeLabel(caseType) : now.name });
    // DX API v1 served the create screen on its own; Infinity 24/25 (v2) returns 404 and shows it as the first
    // assignment after the case is created. Try the old endpoint, then fall back to creating the case.
    let response: Awaited<ReturnType<DxApi['getCaseType']>> | null = null;
    setBusy('Loading the create screen');
    try { response = await api.getCaseType(caseType); }
    catch (error) {
      if (!isNotFound(error)) { note(`Loading the create screen: ${message(error)}`, true); setBusy(''); return; }
    } finally { setBusy(''); }
    if (!response) {
      note('No separate create screen on this Pega version (DX API v2): creating the case now and recording its create form as the first step.');
      await createAndContinue({});
      return;
    }
    const fields = uiFieldsOf(response.data);
    const createStepEntry = flowSteps(base).find(entry => entry.step.kind === 'create');
    const createScreen = designFromFields(`Create ${base.name}`, fields, base.name);
    if (createStepEntry && !createStepEntry.step.designId) base = apply(updateStep(base, createStepEntry.step.id, { designId: bound(createDesign(createScreen)), viewId: viewIdOf(response.data) }));
    else base = record('Create', createStepEntry?.step.name ?? `Create ${base.name}`, 'create', fields, '', viewIdOf(response.data), base);
    note(`Create screen: ${fields.length} field${fields.length === 1 ? '' : 's'}.`);
    setWork({ phase: 'create', assignmentId: '', actionId: '', name: 'Create screen', fields, values: {}, eTag: '', viewId: viewIdOf(response.data) });
  }
  /** POST cases, then record the first assignment (the create form when there was no separate create screen). */
  async function createAndContinue(values: Record<string, unknown>, fields: readonly PegaField[] = []) {
    if (!api) return;
    const response = await step('Creating the case', () => api.createCase({ caseTypeID: caseType, content: toContent(values, fields), viewType: 'none' }));
    if (!response) return;
    const created = caseInfoOf(response.data, response.eTag);
    note(`Created ${created.businessId || created.id}. This is a real case in Pega.`);
    const info = await openCase(created.id, response.eTag);
    if (info) await nextAssignment(info, true);
  }
  async function openCase(id: string, eTag = '', ownMoveTo = ''): Promise<CaseSummary | null> {
    if (!api) return null;
    const response = await step('Reading the case', () => api.getCase(id, { viewType: 'none' }));
    if (!response) return null;
    const info = caseInfoOf(response.data, response.eTag || eTag);
    setCurrent(info);
    await pegaDid(id, ownMoveTo);
    // The flow mirrors the case type's whole life cycle: every stage Pega lists, alternates included.
    if (info.stages.length) apply(syncStages(latest.current, info.stages));
    return info;
  }
  /** Logs what Pega did on its own since the last look (case history): steps without a screen are not recorded. */
  async function pegaDid(caseId: string, ownMoveTo = '') {
    if (!api) return;
    try {
      const response = await api.getCaseHistory(caseId);
      const rows = Array.isArray((response.data as { data?: unknown })?.data) ? (response.data as { data: Record<string, unknown>[] }).data : [];
      for (const event of automaticEvents(rows, seenHistory.current, ownMoveTo)) note(`Pega did on its own: ${event}`, false, true);
    } catch { /* history is extra information; the recording goes on without it */ }
  }
  async function nextAssignment(info: CaseSummary, first = false, chosen = '') {
    if (!api) return;
    // Pega routes a case whose own flow failed (an automation or a missing required value) to a "Problem Flow
    // Assignment" in a work queue: that is an error in Pega, not a screen of the case type, so it is not recorded.
    const problem = info.assignments.find(isFlowProblem);
    const { open, note: parallelNote } = parallelSteps(info.assignments);
    const assignment = problem ?? open.find(item => item.id === chosen) ?? open[0];
    setParallel(open.length > 1 ? open.map(item => ({ id: item.id, name: item.name })) : []);
    if (parallelNote && !chosen) note(parallelNote);
    const action = assignment?.actions[0];
    if (!assignment || !action) {
      const reason = stopReason(info, who === 'runner');
      note(reason.text, reason.waiting && info.assignments.length > 0);
      setWork(null); setStopped(reason.waiting ? reason.text : '');
      return;
    }
    setStopped('');
    if (problem) {
      note(`Pega stopped ${info.businessId || info.id} with a flow problem in stage ${info.stage.label || info.stage.id}: its own flow failed (often a step that needs values this recording left empty). Recording stopped here; fill more values on the earlier screens, or fix the flow in App Studio, and record again.`, true);
      setWork(null);
      return;
    }
    const response = await step(`Opening ${assignment.name}`, () => api.getAssignmentAction(assignment.id, action.id, { viewType: 'form' }));
    if (!response) return;
    const fields = screenFields(response.data);
    const content = caseInfoOf(response.data).content;
    const createForm = first && !flowSteps(latest.current).some(entry => entry.step.kind === 'create' && entry.step.designId) && (/create|new|intake|start/i.test(`${info.stage.label} ${info.stage.id} ${assignment.name} ${action.id}`) || info.stage.id === 'PRIM0');
    // An approval only when Pega's screen has approve/reject buttons (a name such as "Review recipe" says nothing).
    const kind: StepKind = recordedStepKind(createForm, response.data);
    record(info.stage.label || info.stage.id, assignment.name || action.name, kind, fields, action.id, viewIdOf(response.data), latest.current, content, info.businessId || info.id, info.id, fromStudio(response.data));
    const decisions = approvalDecisionsOf(response.data);
    setWork({ phase: 'assignment', assignmentId: assignment.id, actionId: action.id, actions: assignment.actions.map(item => ({ id: item.id, name: item.name })), decisions, decision: decisions[0]?.value, name: assignment.name || action.name, fields, values: Object.fromEntries(fields.map(field => [field.property, valueAt(content, field.property)]).filter(([, value]) => value !== undefined)), eTag: response.eTag || info.eTag, viewId: viewIdOf(response.data) });
  }
  /** Another action of the same step (e.g. Reject instead of Approve) to explore that path; its form replaces the fields. */
  async function chooseAction(actionId: string) {
    if (!api || !work || actionId === work.actionId) return;
    const response = await step('Opening that action', () => api.getAssignmentAction(work.assignmentId, actionId, { viewType: 'form' }));
    if (!response) return;
    const fields = screenFields(response.data);
    const content = caseInfoOf(response.data).content;
    setWork(currentWork => currentWork && ({ ...currentWork, actionId, fields, values: Object.fromEntries(fields.map(field => [field.property, valueAt(content, field.property)]).filter(([, value]) => value !== undefined)), eTag: response.eTag || currentWork.eTag, viewId: viewIdOf(response.data) || currentWork.viewId }));
  }
  /** Moves the case to another stage (alternate stages reached by "Change stage" in Pega) and records its screens. */
  async function moveToStage(stageId: string) {
    if (!api || !current || !stageId) return;
    const target = current.stages.find(stage => stage.id === stageId);
    const response = await step(`Moving ${current.businessId || current.id} to ${target?.name ?? stageId}`, () => api.jumpToStage(current.id, stageId, current.eTag));
    if (!response) return;
    note(`Moved ${current.businessId || current.id} to stage ${target?.name ?? stageId} (Pega "Change stage").`);
    const info = await openCase(current.id, response.eTag, target?.name ?? '');
    if (info) await nextAssignment(info);
  }
  async function submit() {
    if (!api || !work) return;
    if (work.phase === 'create') { await createAndContinue(work.values, work.fields); return; }
    if (!current) return;
    const response = await step(`Submitting ${work.name}`, () => api.performAssignmentAction(work.assignmentId, work.actionId, { content: { ...toContent(work.values, work.fields), ...(work.decision ? { pyApprovalResult: work.decision } : {}) } }, work.eTag, { viewType: 'none' }));
    if (!response) return;
    const info = await openCase(current.id, response.eTag);
    if (!info) return;
    // GET cases/{key}?viewType=none carries only the case's top-level values, not its embedded pages. The view the step
    // was recorded from returns those too (views/InjuryAndDamageAssessment → DamageAssessment.DamagedVehicleAreas, live
    // 2026-12-14), so its values are merged over the case read for this screen. A failed view read changes nothing.
    const stageName = current.stage.label || current.stage.id;
    // The step that will receive these values (the same lookup rememberScreen uses), so the view is the step's own.
    const targetStep = recordedStepFor(latest.current, stageName, work.actionId, work.name);
    const viewId = targetStep?.viewId || work.viewId;
    let content = info.content;
    if (viewId) {
      setBusy('Reading this screen\'s values');
      try {
        content = await contentWithView(content, async () => {
          const view = await api.getCaseView(info.id, viewId);
          return caseInfoOf(view.data, view.eTag).content;
        }, error => note(`Reading this screen's values from its view (${viewId}): ${message(error)}`, false, true));
      } finally { setBusy(''); }
    }
    // The case now holds this screen's submitted values: show them on the screen that was just recorded too.
    rememberScreen(info.businessId || info.id, info.id, content, work.actionId, work.name, stageName);
    await nextAssignment(info);
  }

  const stagePicker = current && current.stages.length > 1 && <label className="field-label">Or move the case to a stage<select value="" disabled={!!busy} onChange={event => void moveToStage(event.target.value)}><option value="">Choose a stage…</option>{current.stages.filter(stage => stage.id !== current.stage.id).map(stage => <option key={stage.id} value={stage.id}>{stage.name}{/alternate/i.test(stage.type) ? ' (alternate)' : ''}</option>)}</select><span className="field-help">For alternate stages Pega only enters through "Change stage" (rework, rejection): records their screens into this flow.</span></label>;
  const whoPicker = <div className="flow-record-who">
    <label className="field-label">Record as<select value={who} disabled={!!busy || !!work} onChange={event => setWho(event.target.value as 'studio' | 'runner')}><option value="studio">Studio operator (Connect to Pega)</option><option value="runner">Signed-in user (runner window)</option></select>
      <span className="field-help">{who === 'runner' ? 'Calls go through the runner window as the user signed in there (the public OAuth client), so the recording can do what that user can do in the portal: their work queues and routing.' : 'Calls use the studio\'s own Connect to Pega operator (often a client-credentials API user): it must be able to perform every step, e.g. be in the work queues the case routes to.'}</span></label>
    {who === 'runner' && (runner?.open ? <span className="flow-record-runner"><CheckCircle2 size={13} /> {runner.operator || 'Signed in'} · runner</span>
      : <button className="button secondary small" disabled={!!joining} onClick={() => void openRunner()}>{joining ? <Loader2 size={14} className="spin" /> : <ExternalLink size={14} />}{runner ? 'Reopen the runner' : 'Open the runner and sign in'}</button>)}
    {joining && <p className="field-help"><Loader2 size={13} className="spin" /> {joining}…</p>}
  </div>;
  if (!api) return <div className="flow-record">{whoPicker}{who === 'studio' && <><p className="field-help">Recording walks a real case through Pega with the DX API. Connect to Pega first (a development environment is best: recording creates a real case).</p><button className="button primary small" onClick={openConnect}>Connect to Pega</button></>}
    {!!log.length && <ol className="flow-log">{log.map((entry, index) => <li key={index} className={entry.error ? 'error' : ''}>{entry.text}</li>)}</ol>}</div>;
  return <div className="flow-record">
    {whoPicker}
    <div className="flow-record-setup">
      <label className="field-label">Case type{caseTypes.length ? <select value={caseType} onChange={event => setCaseType(event.target.value)}>{caseTypes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select> : <input value={caseType} placeholder="ORG-App-Work-Loan" onChange={event => setCaseType(event.target.value.trim())} />}</label>
      <button className="button secondary small" disabled={!!busy} onClick={() => void listTypes()}>List case types</button>
      <button className="button primary small" disabled={!!busy || !caseType} onClick={() => void start()}><CircleDot size={14} />Start recording</button>
      {work && <button className="button ghost small" onClick={() => { setWork(null); note('Recording stopped.'); }}><Square size={14} />Stop</button>}
    </div>
    <p className="field-help">Recording creates a <b>real case</b>. For each screen the studio saves a design with the screen's fields and adds the step to this flow; fill sample values and submit to reach the next screen. Use a development environment.</p>
    {work && <section className="pega-group flow-work">
      <div className="pega-group-head"><b><CheckCircle2 size={13} /></b><h3>{work.name}</h3><span>{current ? `${current.businessId || current.id} · ${current.stage.label || 'stage'}` : 'New case'}</span></div>
      {work.fields.length ? <div className="dx-form">{work.fields.map(field => <StepField key={field.property} field={field} api={api} value={work.values[field.property]} onChange={value => setWork(currentWork => currentWork && ({ ...currentWork, values: { ...currentWork.values, [field.property]: value } }))} />)}</div> : <p className="field-help">No editable fields on this screen.</p>}
      {(work.decisions?.length ?? 0) > 1 && <label className="field-label">Decision<select value={work.decision} disabled={!!busy} onChange={event => { const decision = event.target.value; setWork(currentWork => currentWork && ({ ...currentWork, decision })); }}>{work.decisions!.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select><span className="field-help">Approve follows the main path; Reject records the rejection path into this flow.</span></label>}
      {work.phase === 'assignment' && parallel.length > 1 && <label className="field-label">Parallel steps open<select value={work.assignmentId} disabled={!!busy} onChange={event => { const info = current; if (info) void nextAssignment(info, false, event.target.value); }}>{parallel.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select><span className="field-help">Pega opened these steps at the same time. Each is recorded into this stage; submit this one or switch to another first.</span></label>}
      {work.phase === 'assignment' && stagePicker}
      {(work.actions?.length ?? 0) > 1 && <label className="field-label">Action to take<select value={work.actionId} disabled={!!busy} onChange={event => void chooseAction(event.target.value)}>{work.actions!.map(item => <option key={item.id} value={item.id}>{item.name || item.id}</option>)}</select><span className="field-help">Record other paths (reject, send back…) by running again with another action; steps already recorded are reused.</span></label>}
      <div className="dx-actions"><button className="button primary small" disabled={!!busy} onClick={() => void submit()}>{busy ? <Loader2 size={14} className="spin" /> : <Send size={14} />}{work.phase === 'create' ? 'Create case and continue' : 'Submit and continue'}</button></div>
    </section>}
    {!work && stopped && current && <section className="pega-group flow-work">
      <div className="pega-group-head"><b><CircleDot size={13} /></b><h3>Waiting</h3><span>{`${current.businessId || current.id} · ${current.stage.label || 'stage'}`}</span></div>
      <p className="field-help">{stopped}</p>
      {stagePicker || <p className="field-help">The case type has no other stage to move to.</p>}
    </section>}
    {busy && <p className="field-help"><Loader2 size={13} className="spin" /> {busy}…</p>}
    {!!log.length && <ol className="flow-log">{log.map((entry, index) => <li key={index} className={entry.error ? 'error' : entry.auto ? 'auto' : ''}>{entry.text}</li>)}</ol>}
  </div>;
}

/** Publishes every designed step's FORM template (and its live data widgets), or downloads them, with a setup guide. */
function FlowPublisher({ flow, openConnect }: { flow: CaseFlow; openConnect: () => void }) {
  const [settings, setSettings] = useState(() => { try { return { rulesetName: '', rulesetVersion: '01-01-01', devBuild: false, ...JSON.parse(localStorage.getItem(PUBLISH_KEY) ?? '{}') }; } catch { return { rulesetName: '', rulesetVersion: '01-01-01', devBuild: false }; } });
  const [override, setOverride] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ text: string; error?: boolean } | null>(null);
  const progress = usePublishRun(loadConfig().pegaVersion ?? '25.1');
  const designs = useMemo(() => Object.fromEntries(listDesigns().map(entry => [entry.id, entry])), []);
  const designNames = useMemo(() => Object.fromEntries(Object.values(designs).map(entry => [entry.id, entry.name])), [designs]);
  const [records, setRecords] = useState(publishRecords);
  // Redesigned screens in use: in the download, built as Publish to Pega builds them (Pega's fields,
  // the theme look, the step's current release); never published from here: they go through the guarded run only.
  const held = useMemo(() => flow.screens === 'recorded' ? [] : flowSteps(flow).flatMap(({ stage, step }) => {
    if (!step.redesignId || !designs[step.redesignId]) return [];
    try {
      const design = loadStoredDesign(step.redesignId);
      const options = redesignTemplateOptions(flow, step, storedInPega(flow.id));
      const colors = resolveTheme(design.theme);
      const key = templateKey(options);
      return [{ stage, step, key, components: [...exportBoundComponents(design, colors, options), ...displayAsComponents(design, colors, key, options.label, options.look), { componentKey: key, files: exportFormTemplate(design, colors, options) }].map(withStandardFiles) }];
    } catch { return []; }
  }), [flow, designs]);
  const heldIds = new Set(held.map(entry => entry.step.id));
  const entries = useMemo(() => flowSteps(flow).filter(({ step }) => step.designId && designs[step.designId] && !heldIds.has(step.id)).map(({ stage, step }) => {
    try {
      // A step with a redesign is published from Redesign case type only: its view may draw this step's release-1 key
      // (redesigns set up before releases started at V2), and a preview there moves the release before any write.
      if (isStepRedesign(step.designId) || designs[step.designId]?.origin) throw new Error(`${step.name}: its screen as recorded is a redesign. A redesign goes into Pega only through Case type → Publish to Pega.`);
      if (step.redesignId) throw new Error(`${step.name} uses a redesign (Redesign case type): publish it there. Publishing the recorded screen here could replace the component its Pega view draws (review r2 C4).`);
      const design = loadStoredDesign(step.designId);
      const colors = resolveTheme(design.theme);
      const base = stepTemplateOptions(flow, step);
      // A screen published before keeps its look; a new one follows the app's Pega theme, or its kit (src/publish-kinds.ts).
      // A screen published with Pega fields (Redesign case type) stays so: a republish from here keeps its mode.
      const options: TemplateOptions = { ...base, look: startLook(records[templateKey(base)], design), ...(records[templateKey(base)]?.fieldsMode === 'pega' ? { mode: 'pega' as const } : {}) };
      // Every screen of a case flow is a step form, whatever its own Used for setting says.
      const counts = summarize(checkDesign(design, { colors, usedFor: 'step', atPublish: true, stepNames: [step.name] }));
      const key = templateKey(options);
      const files = exportFormTemplate(design, colors, options);
      const bindings = bindingsOf(files, design);
      const plan = publishPlan(records[key], { key, designId: step.designId, kind: 'form', selection: [design.root.id], whole: true, bindings, designNames });
      return { stage, step, design, options, counts, key, bindings, plan, components: [...exportBoundComponents(design, colors, options), ...(options.mode === 'pega' ? displayAsComponents(design, colors, key, options.label, options.look) : []), { componentKey: key, files }].map(withStandardFiles) };
    } catch (error) { return { stage, step, error: message(error) }; }
  }), [flow, designs, designNames, records, held]); // eslint-disable-line react-hooks/exhaustive-deps
  const planned = entries.flatMap(entry => 'plan' in entry && entry.plan ? [{ key: entry.key, plan: entry.plan, entry }] : []);
  const conflicting = planned.filter(item => item.plan.needsConfirm);
  // Readable by default: screens last published with their own colours (before that was a remembered choice) switch to the theme.
  const switchedLook = planned.filter(({ key, entry }) => lookSwitchNote(records[key], entry.options.look ?? 'theme') === LOOK_SWITCHED_NOTE).length;
  const confirm = useConfirm(runConfirmKey(planned));
  const manifest = useMemo(() => flowManifest(flow, designs), [flow, designs]);
  const errors = entries.reduce((sum, entry) => sum + ('counts' in entry && entry.counts ? entry.counts.error : 0), 0);
  const broken = entries.filter(entry => 'error' in entry);
  const blocked = (errors > 0 && !override) || broken.length > 0;
  const setPublish = (patch: Partial<typeof settings>) => setSettings((current: typeof settings) => { const next = { ...current, ...patch }; localStorage.setItem(PUBLISH_KEY, JSON.stringify(next)); return next; });
  const components = entries.flatMap(entry => 'components' in entry && entry.components ? entry.components : []);

  async function publish() {
    const client = pegaSession();
    if (!client?.connected) { openConnect(); return; }
    // Your own components: drafts never go into Pega; only the owner or a Publisher publishes them.
    const blocked = entries.map(entry => 'design' in entry && entry.design ? publishBlock(entry.design, { linkedToStep: isStepRedesign(entry.step.designId) }) : '').find(Boolean);
    if (blocked) { setResult({ text: blocked, error: true }); return; }
    // As Publish to Pega and Export as DX component: a ruleset and its version (F5, docs/qa/test-matrix.md).
    const missing = publishSettingsProblem(settings);
    if (missing) { setResult({ text: missing, error: true }); return; }
    setBusy(true);
    setResult(null);
    // Republish or first publish: this browser's records (the flow publish sends many components; no Pega pre-check).
    const knownBefore = new Set(Object.keys(publishRecords()));
    const target = await checkPublishTarget(settings.rulesetName, settings.rulesetVersion);
    if (target) { setResult({ text: target, error: true }); setBusy(false); return; }
    let published: string[] = [];
    try {
      // Each screen's own design id goes with its components when it carries its own components (see ownCodeItem).
      const itemOf = new Map(entries.flatMap(entry => 'components' in entry && entry.components && 'design' in entry && entry.design ? entry.components.map(component => [component.componentKey, ownCodeItem(entry.design!, entry.step.designId)] as const) : []));
      // The recipe each screen's form template was built with, as Publish to Pega sends it (review F7: the online
      // publisher rebuilds a component with your own components from the saved design and publishes only an identical one).
      const recipeOf = new Map(planned.flatMap(({ key, entry }) => entry.components.map(component => [component.componentKey, formRecipeOf(component.componentKey, { key, options: entry.options })] as const)));
      // Designs with your own components are saved first (online), so the publisher reads the design the files came from.
      for (const entry of entries) if ('design' in entry && entry.design) await savedForPublish(entry.design, entry.step.designId);
      published = await progress.start(components, component => client.publishComponent({ ...component, ...settings, itemId: itemOf.get(component.componentKey), recipe: recipeOf.get(component.componentKey) }));
      for (const { key, entry } of planned) recordPublish(key, {
        designId: entry.step.designId, kind: 'form', designName: designNames[entry.step.designId] ?? entry.design.name, whole: true, selection: [],
        options: { organization: entry.options.organization, library: entry.options.library, name: entry.options.name, label: entry.options.label },
        ruleset: settings.rulesetName, rulesetVersion: settings.rulesetVersion, bindings: entry.bindings,
        ...lookRecord(entry.options.look),
        ...(entry.options.mode === 'pega' ? { fieldsMode: 'pega' as const } : {}),
      }, client.server);
      setRecords(publishRecords());
      setResult({ text: [`Published ${published.length} components to ${settings.rulesetName} ${settings.rulesetVersion}. Now follow the setup guide below in App Studio.`, republishNote(published.filter(key => knownBefore.has(key)))].filter(Boolean).join(' ') });
    } catch (error) {
      published = (error as { published?: string[] }).published ?? [];
      setResult({ text: `Failed ${components[published.length]?.componentKey}: ${message(error)}${published.length ? `\nAlready published: ${published.join(', ')}. Publishing again replaces them.` : ''}`, error: true });
    } finally { setBusy(false); }
    // "Component Not Found" check, as after Publish to Pega (F6): can the application see what was just published?
    const found = await checkPublished(published, settings).catch(() => null);
    if (found && (found.ok.length || found.problems.length)) setResult(current => current && { text: [current.text, ...found.ok, ...found.problems].join('\n'), error: current.error || found.problems.length > 0 });
  }
  function download() {
    const tree: Record<string, Record<string, Uint8Array> | Uint8Array> = Object.fromEntries([...components, ...held.flatMap(entry => entry.components)].map(component => [component.componentKey, Object.fromEntries(Object.entries(component.files).map(([name, text]) => [name, strToU8(text)]))]));
    tree['FLOW.json'] = strToU8(JSON.stringify(manifest, null, 2));
    // Redesigned steps use their redesign's template, not the one the guide above names for the recorded screen.
    tree['SETUP.txt'] = strToU8(manifest.setup + (held.length ? `\n\nRedesigned screens (these replace the template named above for their step; Formfetti's Publish to Pega places them for you and can put the view back):\n${held.map(entry => `- ${entry.stage.name} › ${entry.step.name}: ${entry.key}`).join('\n')}\n` : ''));
    const url = URL.createObjectURL(new Blob([new Uint8Array(zipSync(tree))], { type: 'application/zip' }));
    Object.assign(document.createElement('a'), { href: url, download: `${flow.name.replace(/[^A-Za-z0-9-]+/g, '-') || 'case-flow'}-templates.zip` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <div className="flow-publish">
    <section className="pega-group"><div className="pega-group-head"><h3>Screens</h3><span>{entries.length} designed of {flowSteps(flow).length} steps</span></div>
      <ul className="flow-publish-list">{entries.map(entry => <li key={entry.step.id}>
        <span><b>{entry.stage.name} › {entry.step.name}</b><small>{'key' in entry && entry.key ? `Form template · ${entry.key}` : entry.error}</small>{'plan' in entry && entry.plan?.changes && <ChangeList plan={entry.plan} />}</span>
        {'counts' in entry && entry.counts && <span className={`flow-checks ${entry.counts.error ? 'bad' : entry.counts.warning ? 'warn' : 'ok'}`}>{entry.counts.error ? `${entry.counts.error} error${entry.counts.error > 1 ? 's' : ''}` : entry.counts.warning ? `${entry.counts.warning} warning${entry.counts.warning > 1 ? 's' : ''}` : 'Checks pass'}</span>}
      </li>)}</ul>
      {held.length > 0 && <p className="field-help">{held.length === 1 ? `${held[0].step.name} uses a redesigned screen` : `${held.length} steps use redesigned screens`}: those go into Pega through Publish to Pega above, which saves each view first and can put it back. The download below includes them.</p>}
      {!entries.length && !held.length && <p className="field-help">Link a design to at least one step first.</p>}
      {conflicting.length > 0 && <div className="field-help publish-block" role="alert">
        <p>{conflicting.length === 1 ? 'This screen replaces a component published from somewhere else:' : `These ${conflicting.length} screens replace components published from somewhere else:`}</p>
        <ul>{conflicting.map(item => <li key={item.key}><b>{item.key}</b>: {item.plan.conflicts.map(conflict => conflict.message).join('. ')}.</li>)}</ul>
      </div>}
      {confirm.token && <label className="check-label gate-override"><input type="checkbox" disabled={busy} checked={confirm.checked} onChange={event => confirm.set(event.target.checked)} /> Replace {conflicting.length === 1 ? 'it' : 'them'} anyway</label>}
      {errors > 0 && <label className="check-label gate-override"><input type="checkbox" checked={override} onChange={event => setOverride(event.target.checked)} /> Publish anyway with {errors} error{errors > 1 ? 's' : ''} (open each screen to fix them first; not recommended)</label>}
    </section>
    <section className="pega-group"><div className="pega-group-head"><h3>Publish</h3><span>{components.length} components</span></div>
      {components.length > 0 && <p className="field-help">{guardrailLine(components.length)}</p>}
      {/* Readable by default: screens last published with their own colours (before that was a remembered choice) now follow the theme. */}
      {switchedLook > 0 && <p className="field-help">{switchedLook === 1 ? 'One screen: ' : `${switchedLook} screens: `}{LOOK_SWITCHED_NOTE}</p>}
      <div className="field-row">
        <label className="field-label">Ruleset<input value={settings.rulesetName} placeholder="MyAppUI" onChange={event => setPublish({ rulesetName: event.target.value.trim() })} /></label>
        <label className="field-label">Ruleset version<input value={settings.rulesetVersion} placeholder="01-01-01" onChange={event => setPublish({ rulesetVersion: event.target.value.trim() })} /></label>
      </div>
      <div className="dx-actions">
        <button className="button primary small" disabled={busy || blocked || !confirm.ok || !components.length || !!publishSettingsProblem(settings)} onClick={() => void publish()} title={blocked ? 'Fix errors or tick Publish anyway' : !confirm.ok ? 'Read the warning above and tick to confirm' : publishSettingsProblem(settings)}>{busy ? <Loader2 size={14} className="spin" /> : <Upload size={14} />}Publish all screens</button>
        <button className="button secondary small" disabled={!components.length && !held.length} onClick={download}><Download size={14} />Download templates + setup guide{held.length ? ` (with ${held.length} redesigned)` : ''}</button>
      </div>
      {progress.run && <PublishProgress run={progress.run} />}
      {result && <p className={result.error ? 'field-error' : 'field-help'} role={result.error ? 'alert' : 'status'} style={{ whiteSpace: 'pre-wrap' }}>{result.text}</p>}
    </section>
    <section className="pega-group"><div className="pega-group-head"><h3>Set up in App Studio</h3><span>Which template goes on which view</span></div>
      <pre className="flow-setup">{manifest.setup}</pre>
    </section>
  </div>;
}
