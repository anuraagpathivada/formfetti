// Case flows → Redesign: a whole case type's step forms redesigned with one look and one layout pattern, then
// published and set up in Pega in one run with one combined preview, then checked against what Pega serves
// (pure parts in src/case-redesign.ts). Everything that reaches Pega goes
// through the same code as one screen does: Publish (client.publishComponent per component, as FlowEditor's
// "Publish to Pega" tab) and Set up (setupInPega, as the Publish sheet's step 3), one screen after another.
import { noRoomFor } from './limits';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, CircleSlash, ClipboardList, ExternalLink, Eye, Loader2, ScanSearch, Wand2 } from 'lucide-react';
import { leftOut, batchPlan, compareStructure, REDESIGN_CHOICE_KEY, expectedFieldsOf, freshRelease, layoutPatterns, releasedName, patternLabel, redesignChecksOptions, redesignScreen, redesignTemplateOptions, runBatch, screenOverview } from './case-redesign';
import type { LayoutPattern, ScreenPlan, StructureDifference } from './case-redesign';
import { MAX_VERSIONS, addRedesign, changesSeen, flowSteps, stepTemplateOptions, stepVersions, updateStep } from './flow';
import type { CaseFlow } from './flow';
import { availableKits, builtInKits } from './design-kits';
import { loadStoredDesign, publishRecords, recordPublish } from './store';
import { checkDesign, summarize } from './guidelines';
import { resolveTheme } from './themes';
import { exportFormTemplate, templateKey } from './studio';
import type { Design } from './studio';
import { exportBoundComponents } from './pega-components';
import { withStandardFiles } from './pega-dx';
import { displayAsClash, displayAsComponents, displayAsSettings } from './publish-display-as';
import { bindingsOf, lookRecord } from './publish-kinds';
import { ownCodeItem, publishBlock } from './component-library';
import { checkPublishTarget } from './publish-target';
import { loadConfig, pegaSession } from './PegaConnect';
import { PublishProgress, usePublishRun } from './PublishProgress';
import { guardrailLine } from './pega-support';
import { checkRegistration, existedBefore, republishNote } from './pega-registration';
import { recordsByServer } from './publish-servers';
import { authoringStatus, designReadProperties, localAuthoring, preferenceOf, putBackBranchPreference, setupInPega, withoutOperatorRules } from './pega-setup';
import type { SetupArea, SetupStep } from './pega-setup';
import { branchProblem } from './pega-authoring';
import { helperAuthoring, waitForSignIn } from './setup-helper-client';
import { HelperPairing, useSetupHelper } from './HelperPairing';
import { HOSTED } from './HostedGate';
import { DxApi, uiFieldsOf } from './dx-api';
import { viewTemplateOf } from './flow';
import { writeStoredJson } from './storage';
import { AiLayout } from './AiLayout';
import { OwnToolRedesign } from './OwnToolRedesign';
import type { ChangeFlows } from './redesign-change';
import { SAMPLE_KIT } from './sample-case';
import { browserGuardStore, closeIfUntouched, fieldsNotInView, keepRun, openRuns, putBack, startRun } from './redesign-guard';
import type { GuardRun } from './redesign-guard';

const PUBLISH_KEY = 'constellation-studio.publish';
const CHOICE_KEY = REDESIGN_CHOICE_KEY;
const SETUP_KEY = 'constellation-studio.redesign.setup';
const COSMOS = 'kit-pega-cosmos';
export interface Choice { pattern: LayoutPattern; kitId: string; inPega: 'theme' | 'design' }
interface SetupChoices { branch: string }
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const readJson = <T,>(key: string, fallback: T): T => { try { return { ...fallback, ...JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<T> }; } catch { return fallback; } };
const loadDesign = (id: string): Design | null => { if (!id) return null; try { return loadStoredDesign(id); } catch { return null; } };
export const checksOf = (inPega: 'theme' | 'design') => (design: Design) => summarize(checkDesign(design, { colors: resolveTheme(design.theme), ...redesignChecksOptions(inPega) }));
const ChecksBadge = ({ counts }: { counts: { error: number; warning: number } | null }) => counts
  ? <span className={`flow-checks ${counts.error ? 'bad' : counts.warning ? 'warn' : 'ok'}`}>{counts.error ? `${counts.error} error${counts.error > 1 ? 's' : ''}` : counts.warning ? `${counts.warning} warning${counts.warning > 1 ? 's' : ''}` : 'Checks pass'}</span>
  : null;

interface Props { flow: CaseFlow; commit: (flow: CaseFlow) => void; changeFlows: ChangeFlows; createDesign: (design: Design) => string; openDesign: (id: string) => void; openConnect: () => void;
  /** The case type workspace shows the halves as its own steps: Redesign (screens, look and layout) and Publish to Pega
   *  (publish and set up, then the check). Without it, the four inner steps as before. */
  part?: 'design' | 'publish';
  /** Every step of the case type and what a run does with it (the workspace's Publish step lists them). */
  routes?: ScreenRoute[] }
export interface ScreenRoute { id: string; step: string; screen: string; outcome: string; state: 'goes' | 'held' | 'stays' }

export function RedesignCaseType({ flow, commit, changeFlows, createDesign, openDesign, openConnect, part, routes }: Props) {
  const STEPS = ['Screens', 'Look and layout', 'Publish and set up', 'Check against Pega'] as const;
  const [step, setStep] = useState(1);
  const [choice, setChoiceState] = useState<Choice>(() => readJson(CHOICE_KEY(flow.id), { pattern: 'two-columns' as LayoutPattern, kitId: flow.sample ? SAMPLE_KIT : COSMOS, inPega: 'theme' as const }));
  const setChoice = (patch: Partial<Choice>) => setChoiceState(current => { const next = { ...current, ...patch }; writeStoredJson(CHOICE_KEY(flow.id), next); return next; });
  const kits = useMemo(() => availableKits(), []);
  const kitList = useMemo(() => kits.map(item => item.kit), [kits]);
  const kit = kits.find(item => item.kit.id === choice.kitId)?.kit ?? builtInKits[0];
  // Designs change when screens are redesigned or edited: read them again on every change of the flow.
  const entries = useMemo(() => screenOverview(flow, loadDesign, checksOf(choice.inPega)), [flow, choice.inPega]);
  const plans = useMemo(() => batchPlan(flow, entries, loadDesign, choice.inPega), [flow, entries, choice.inPega]);
  const redesignable = entries.filter(entry => loadDesign(entry.sourceId));
  const own = useMemo(() => [{ flow, entries: entries.filter(entry => loadDesign(entry.sourceId)) }], [flow, entries]);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);

  /** One redesign per step form, from its recorded screen; earlier redesigns stay in My designs. */
  const redesigning = useRef(false);
  async function redesignAll() {
    if (redesigning.current) return; // the locks of a space take a moment
    redesigning.current = true;
    try { await makeAll(); } finally { redesigning.current = false; }
  }
  async function makeAll() {
    const fits = redesignable.filter(entry => stepVersions(entry.step).length < MAX_VERSIONS), not = redesignable.filter(entry => !fits.includes(entry)).map(entry => entry.step.name);
    const full = noRoomFor('design', fits.length);
    if (full) { setNote({ text: full, error: true }); return; }
    let made = 0;
    const { saved, problems } = await changeFlows([flow.id], (latest, keep) => {
      let next = latest;
      for (const entry of fits) {
        // As it is now: a teammate's last changes may have come in with the lock.
        const now = flowSteps(next).find(item => item.step.id === entry.step.id)?.step, source = loadDesign(now?.designId ?? '');
        if (!now || !source || stepVersions(now).length >= MAX_VERSIONS) continue;
        next = changesSeen(addRedesign(next, entry.step.id, keep(redesignScreen(source, { pattern: choice.pattern, look: { kit, inPega: choice.inPega } }))), entry.step.id); // made from the recording as it is now
        made++;
      }
      return made ? { ...next, screens: 'redesigned' } : latest;
    });
    const also = not.length ? ` Not redesigned, because they already have ${MAX_VERSIONS} versions: ${not.join(', ')}.` : '';
    if (!saved.size) { setNote({ text: `${problems.join(' ') || 'No screen was redesigned.'}${also}`, error: true }); return; }
    setNote({ text: `Redesigned ${made} screen${made === 1 ? '' : 's'} with ${kit.name}, ${patternLabel(choice.pattern).toLowerCase()}. Earlier redesigns are kept in My designs. Open any screen to change it; it stays a normal design.${also}` });
  }

  // The dev server writes the brief; the online studio has no folder for the person's tool to work in.
  const ownTool = (import.meta as { env?: { DEV?: boolean } }).env?.DEV && redesignable.length > 0 && <OwnToolRedesign items={own} folder={{ id: flow.id, name: flow.name }} changeFlows={changeFlows} kits={kitList} kit={kit} onUsed={(_, kitId) => setChoice({ kitId })} pattern={choice.pattern} inPega={choice.inPega} />;

  const stepBar = <ol className="sheet-steps" aria-label="Redesign steps">{STEPS.map((label, index) => <li key={label} className={index + 1 === step ? 'current' : index + 1 < step ? 'done' : ''} aria-current={index + 1 === step ? 'step' : undefined}><span>{index + 1}</span>{label}</li>)}</ol>;
  const nav = (next?: { label: string; disabled?: boolean; title?: string }) => <div className="sheet-nav">
    {step > 1 && <button type="button" className="button secondary" onClick={() => setStep(step - 1)}>Back</button>}
    {next && <button type="button" className="button primary" disabled={next.disabled} title={next.title} onClick={() => setStep(step + 1)}>{next.label}</button>}
  </div>;

  if (part === 'publish') return <div className="flow-publish redesign-case publish-sheet">
    <PublishAndSetUp flow={flow} commit={commit} plans={plans} inPega={choice.inPega} openConnect={openConnect} routes={routes} />
    <details className="journey-more"><summary>Check against Pega</summary><StructureCheck flow={flow} plans={plans} /></details>
  </div>;
  // The sample (src/sample-case.ts): only the choices that show without Pega.
  if (part === 'design' && flow.sample) return <div className="flow-publish redesign-case publish-sheet">
    {note?.error && <p className="field-error" role="alert">{note.text}</p>}
    <section className="sample-look">
      <label className="field-label">Design kit<select value={kit.id} onChange={event => setChoice({ kitId: event.target.value })}>{kits.map(item => <option key={item.kit.id} value={item.kit.id}>{item.kit.name}{item.draft ? ' (draft)' : ''}</option>)}</select></label>
      <label className="field-label">Layout<select value={choice.pattern} onChange={event => setChoice({ pattern: event.target.value as LayoutPattern })}>{layoutPatterns.map(pattern => <option key={pattern.id} value={pattern.id}>{pattern.label}</option>)}</select></label>
      <button type="button" className="button primary" disabled={!redesignable.length} onClick={redesignAll}><Wand2 size={14} />Redesign {redesignable.length} {redesignable.length === 1 ? 'screen' : 'screens'}</button>
      <span className="field-help" role="status">{note && !note.error ? note.text : ''}</span>
    </section>
    {ownTool}
  </div>;
  if (part === 'design') return <div className="flow-publish redesign-case publish-sheet">
    {note && <p className={note.error ? 'field-error' : 'field-help'} role={note.error ? 'alert' : 'status'}>{note.text}</p>}
    <section className="pega-group"><div className="pega-group-head"><b><Wand2 size={13} /></b><h3>Same look for all screens</h3><span>One kit and one layout pattern; Pega’s fields, labels and required marks kept</span></div>
      <div className="field-row">
        <label className="field-label">Design kit<select value={kit.id} onChange={event => setChoice({ kitId: event.target.value })}>{kits.map(item => <option key={item.kit.id} value={item.kit.id}>{item.kit.name}{item.draft ? ' (draft)' : ''}</option>)}</select><span className="field-help">{kit.description}</span></label>
        <label className="field-label">Look in Pega<select value={choice.inPega} onChange={event => setChoice({ inPega: event.target.value === 'design' ? 'design' : 'theme' })}><option value="theme">Follow the app’s Pega theme (recommended)</option><option value="design">Keep the kit’s own colours</option></select>
          <span className="field-help">{choice.inPega === 'theme' ? 'In Pega the screens take the application’s theme, like Pega’s own; the kit shapes them in the studio.' : 'The screens carry the kit’s colours and font in any app; they do not follow the app’s theme.'}</span></label>
      </div>
      <fieldset className="redesign-patterns"><legend className="field-label">Layout pattern</legend>
        {layoutPatterns.map(pattern => <label key={pattern.id} className="check-label"><input type="radio" name="redesign-pattern" checked={choice.pattern === pattern.id} onChange={() => setChoice({ pattern: pattern.id })} /> <b>{pattern.label}</b> <span className="field-help">{pattern.about}</span></label>)}
      </fieldset>
      <p className="field-help">Each screen is built from its recorded screen; earlier redesigns stay in My designs. Nothing is published yet.</p>
      <div className="dx-actions"><button type="button" className="button primary small" disabled={!redesignable.length} title="Makes a new design for each recorded screen. Changes nothing in Pega." onClick={redesignAll}><Wand2 size={14} />Redesign {redesignable.length} screen{redesignable.length === 1 ? '' : 's'}</button></div>
      {redesignable.length > 0 && <AiLayout flow={flow} commit={commit} createDesign={createDesign} openDesign={openDesign} entries={redesignable} kit={kit} pattern={choice.pattern} inPega={choice.inPega} />}
      {ownTool}
    </section>
  </div>;

  return <div className="flow-publish redesign-case publish-sheet">
    <p className="field-help">Redesigns every step form of {flow.caseTypeID || 'this case type'} the same way: one look and one layout pattern, Pega’s fields, labels, required marks and helper text kept. Then publishes and sets up all of them in one existing branch, and checks what Pega serves. Case pages, create screens opened from a menu and modal actions come later.</p>
    {stepBar}
    {note && <p className={note.error ? 'field-error' : 'field-help'} role={note.error ? 'alert' : 'status'}>{note.text}</p>}

    {step === 1 && <section className="pega-group"><div className="pega-group-head"><h3>Screens</h3><span>{entries.length} step form{entries.length === 1 ? '' : 's'}</span></div>
      <ul className="flow-publish-list">{entries.map(entry => <li key={entry.step.id}>
        <span><b>{entry.stage} › {entry.step.name}</b><small>{entry.problem || `${entry.fields} field${entry.fields === 1 ? '' : 's'} · view ${entry.step.viewId}${entry.usedId && entry.usedId !== entry.sourceId ? ' · redesigned' : ' · as recorded'}`}</small></span>
        <ChecksBadge counts={entry.checks} />
        {entry.usedId && <button type="button" className="fs-link" onClick={() => openDesign(entry.usedId)}><ExternalLink size={13} />Open</button>}
      </li>)}</ul>
      {(() => { const empty = entries.filter(entry => !entry.problem && !entry.recordedFields); return empty.length > 0 && <p className="field-help" role="note">{empty.length === 1 ? `${empty[0].step.name}: Pega’s view for this step had no fields when it was recorded, so its redesign only shows the step’s title.` : `${empty.length} steps (${empty.map(entry => entry.step.name).join(', ')}): Pega’s views for them had no fields when they were recorded, so their redesigns only show the step titles.`} Views made from a Blueprint can leave out fields: add them in App Studio, then record the case type again.</p>; })()}
      {!entries.length && <p className="field-help">No step forms yet. Record the case type first: Record from Pega walks a real case and saves one screen per step.</p>}
      {nav({ label: 'Continue', disabled: !redesignable.length, title: redesignable.length ? undefined : 'Record the case type first' })}
    </section>}

    {step === 2 && <section className="pega-group"><div className="pega-group-head"><h3>Look and layout</h3><span>The same for every screen</span></div>
      <div className="field-row">
        <label className="field-label">Design kit<select value={kit.id} onChange={event => setChoice({ kitId: event.target.value })}>{kits.map(item => <option key={item.kit.id} value={item.kit.id}>{item.kit.name}{item.draft ? ' (draft)' : ''}</option>)}</select><span className="field-help">{kit.description}</span></label>
        <label className="field-label">Look in Pega<select value={choice.inPega} onChange={event => setChoice({ inPega: event.target.value === 'design' ? 'design' : 'theme' })}><option value="theme">Follow the app’s Pega theme (recommended)</option><option value="design">Keep the kit’s own colours</option></select>
          <span className="field-help">{choice.inPega === 'theme' ? 'In Pega the screens take the application’s theme, like Pega’s own; the kit shapes them in the studio.' : 'The screens carry the kit’s colours and font in any app; they do not follow the app’s theme.'}</span></label>
      </div>
      <fieldset className="redesign-patterns"><legend className="field-label">Layout pattern</legend>
        {layoutPatterns.map(pattern => <label key={pattern.id} className="check-label"><input type="radio" name="redesign-pattern" checked={choice.pattern === pattern.id} onChange={() => setChoice({ pattern: pattern.id })} /> <b>{pattern.label}</b> <span className="field-help">{pattern.about}</span></label>)}
      </fieldset>
      <p className="field-help">Each screen is built from its recorded screen, so running this again with another choice gives the same result for the same input. Nothing is published yet.</p>
      <div className="dx-actions"><button type="button" className="button primary small" disabled={!redesignable.length} title="Makes a new design for each recorded screen. Changes nothing in Pega." onClick={redesignAll}><Wand2 size={14} />Redesign {redesignable.length} screen{redesignable.length === 1 ? '' : 's'}</button></div>
      {redesignable.length > 0 && <AiLayout flow={flow} commit={commit} createDesign={createDesign} openDesign={openDesign} entries={redesignable} kit={kit} pattern={choice.pattern} inPega={choice.inPega} />}
      {ownTool}
      {nav({ label: 'Continue', disabled: !plans.some(plan => !plan.blockers.length), title: 'Redesign the screens first' })}
    </section>}

    {step === 3 && <PublishAndSetUp flow={flow} commit={commit} plans={plans} inPega={choice.inPega} openConnect={openConnect} />}
    {step === 3 && nav({ label: 'Continue' })}

    {step === 4 && <StructureCheck flow={flow} plans={plans} />}
    {step === 4 && nav()}
  </div>;
}

/** One screen's package: the form template with its companions, exactly as the Publish sheet builds it in Pega-fields mode. */
interface ScreenPackage { plan: ScreenPlan; design: Design; key: string; config: string; components: { componentKey: string; files: Record<string, string> }[]; options: ReturnType<typeof redesignTemplateOptions>; bindings: ReturnType<typeof bindingsOf>; error?: string }
function packagesOf(flow: CaseFlow, plans: readonly ScreenPlan[], inPega: 'theme' | 'design'): ScreenPackage[] {
  return plans.filter(plan => !plan.blockers.length).flatMap(plan => {
    const design = loadDesign(plan.designId);
    const step = flow.stages.flatMap(stage => stage.steps).find(item => item.id === plan.stepId);
    if (!design || !step) return [];
    const options = redesignTemplateOptions(flow, step, inPega);
    const colors = resolveTheme(design.theme);
    try {
      const files = exportFormTemplate(design, colors, options);
      const components = [...exportBoundComponents(design, colors, options), ...displayAsComponents(design, colors, plan.componentKey, options.label, options.look), { componentKey: plan.componentKey, files }].map(withStandardFiles);
      return [{ plan, design, key: plan.componentKey, config: files['config.json'], components, options, bindings: bindingsOf(files, design) }];
    } catch (error) { return [{ plan, design, key: plan.componentKey, config: '', components: [], options, bindings: [], error: message(error) }]; }
  });
}

interface ScreenPreview { steps: SetupStep[]; ticked: Set<SetupArea> }
interface Moved { title: string; from: string; to: string }
function PublishAndSetUp({ flow, commit, plans, inPega, openConnect, routes }: { routes?: ScreenRoute[]; flow: CaseFlow; commit: (flow: CaseFlow) => void; plans: ScreenPlan[]; inPega: 'theme' | 'design'; openConnect: () => void }) {
  const [settings, setSettings] = useState(() => readJson(PUBLISH_KEY, { rulesetName: '', rulesetVersion: '01-01-01', devBuild: false }));
  const setPublish = (patch: Partial<typeof settings>) => setSettings(current => { const next = { ...current, ...patch }; writeStoredJson(PUBLISH_KEY, next); return next; });
  const [setup, setSetupState] = useState<SetupChoices>(() => readJson(SETUP_KEY, { branch: '' }));
  const set = (patch: Partial<SetupChoices>) => setSetupState(current => { const next = { ...current, ...patch }; writeStoredJson(SETUP_KEY, next); return next; });
  const packages = useMemo(() => packagesOf(flow, plans, inPega), [flow, plans, inPega]);
  const left = plans.filter(plan => plan.blockers.length);
  const broken = packages.filter(item => item.error);
  // The preview belongs to exactly these screens and choices; any change clears it (nothing applies from an old one).
  const pega = loadConfig();
  const fingerprint = useMemo(() => JSON.stringify([setup, settings.rulesetName, settings.rulesetVersion, pega.server, pega.appAlias, packages.map(item => [item.key, item.config, item.design])]), [setup, settings.rulesetName, settings.rulesetVersion, pega.server, pega.appAlias, packages]);
  const [previews, setPreviews] = useState<Map<string, ScreenPreview> | null>(null);
  const [previewKey, setPreviewKey] = useState('');
  useEffect(() => { if (previewKey && previewKey !== fingerprint) { setPreviews(null); setPreviewKey(''); } }, [fingerprint]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState('');
  const [reading, setReading] = useState(0);
  const [report, setReport] = useState<{ /** The outcome in one line; the lines are its details. */ summary?: string; lines: string[]; failed: string[]; /** Nothing was written: the review stays, to try again. */ retry?: boolean; /** From a publish: its progress stays beside it. */ publish?: boolean } | null>(null);
  const [signIn, setSignIn] = useState('');
  const progress = usePublishRun(loadConfig().pegaVersion ?? '25.1');
  const { helper, java, setJava, findHelper } = useSetupHelper(HOSTED);
  useEffect(() => { if (!HOSTED) void authoringStatus().then(status => setJava(status?.java ?? 0)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const call = () => HOSTED ? helperAuthoring(pega.server, pega.appAlias) : localAuthoring(pega.server, pega.appAlias);
  const problem = !pega.server ? 'Connect to Pega first.'
    : pega.pegaVersion !== '26.1' ? 'Set up needs Pega Infinity 26.1 or newer (Pega’s authoring tool). Pick the version under Connect to Pega.'
    : java !== null && java < 17 ? 'Set up needs Java 17 or newer on this computer for Pega’s authoring tool.'
    : !/^[A-Za-z][\w-]*(-[\w]+)+$/.test(flow.caseTypeID) ? 'The case type needs its Pega class (Case type → Record → Pega case type).'
    : !settings.rulesetName || !settings.rulesetVersion ? 'Name the ruleset and its version.'
    : branchProblem(setup.branch) || (!packages.length ? 'No screen is ready: redesign the screens first.' : broken.length ? `${broken[0].plan.title} cannot be generated: ${broken[0].error}` : '');
  const errors = packages.reduce((sum, item) => sum + checksOf(inPega)(item.design).error, 0);

  // Every run here is guarded (the redesign plan 3a): the preview reads only; an apply goes through its run.
  const optionsFor = (item: ScreenPackage, dryRun: boolean, only?: Set<string>, tasks?: string[], guard?: { run: GuardRun; store: ReturnType<typeof browserGuardStore> }) => ({
    design: item.design, className: flow.caseTypeID, viewName: item.plan.viewName, flowActionName: item.plan.flowActionName, branch: setup.branch.trim(),
    template: { componentKey: item.key, properties: (JSON.parse(item.config) as { properties?: { name: string; format?: string; defaultValue?: unknown }[] }).properties ?? [], ruleset: settings.rulesetName, rulesetVersion: settings.rulesetVersion, beside: displayAsSettings(item.design, item.key, item.components) },
    // Never in a guarded run (setupInPega switches them off too): the view's fields keep their own conditions and settings.
    conditions: false, validation: false, resetSettings: false, properties: true, dataPages: false, tests: false, dryRun, only, tasks,
    guard: dryRun ? 'preview' as const : guard,
  });
  // Open guarded runs on this server (snapshots on this device): put back or keep before the next run.
  const store = useMemo(() => browserGuardStore(), []);
  // Every open run on this device, any server: only one may be open at a time (review M2).
  const [runs, setRuns] = useState<GuardRun[]>(() => openRuns(store));
  const refreshRuns = () => setRuns(openRuns(store));
  /** Puts every view the run changed back as it was (src/redesign-guard.ts putBack: re-read first, never over someone
   *  else's change, read back after). */
  /** One redesign run or put-back at a time across this browser's tabs (Web Locks; the open-run check alone is not
   *  atomic between tabs, review M1). */
  const oneAtATime = (work: () => Promise<void>) => typeof navigator !== 'undefined' && navigator.locks
    ? navigator.locks.request('constellation-studio.redesign-run', { ifAvailable: true }, async lock => {
      if (!lock) { setReport({ lines: [], failed: ['Another tab is running a redesign run or a put-back. Wait for it to finish, then try again.'], retry: true }); return; }
      await work();
    })
    : work();
  const putBackRun = (run: GuardRun) => oneAtATime(() => putBackRunNow(run));
  async function putBackRunNow(run: GuardRun) {
    setBusy('Putting back'); setReport(null);
    try {
      if (HOSTED && !await waitForSignIn(helperAuthoring(pega.server, pega.appAlias), setSignIn)) throw new Error('Pega’s authoring tool is still waiting for the sign-in. Nothing was put back yet.');
      // The run as this device holds it now (another tab may have changed it), on its own server and application.
      const current = store.load().find(item => item.id === run.id && item.open);
      if (!current) throw new Error('This run is no longer open (another tab closed it).');
      const result = await putBack(call(), store, current, { server: pega.server, app: pega.appAlias });
      if (current.preference) await putBackBranchPreference(call(), current.preference).catch(() => undefined);
      run = current;
      const back = result.filter(line => line.status === 'restored').length;
      setReport({
        summary: run.open ? `${views(back)} put back. The run stays open.` : back ? `${views(back)} put back and read again: as before the run.` : 'Nothing to put back: the views are as before the run.',
        lines: [...result.filter(line => line.status === 'restored' || line.status === 'not changed').map(line => `${line.view}: ${line.detail}.`), ...(run.open ? [] : ['Every changed view reads back as in its snapshot: the run is closed.'])],
        failed: result.filter(line => line.status === 'skipped' || line.status === 'failed').map(line => `${line.view}: ${line.detail}.`),
      });
    } catch (error) { setReport({ lines: [], failed: [message(error)] }); }
    finally { setBusy(''); refreshRuns(); }
  }
  function downloadRun(run: GuardRun) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(run, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url; link.download = `redesign-run-${run.at.replace(/[:.]/g, '-')}.json`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const [keepAsk, setKeepAsk] = useState('');

  // Templates already in Pega move to their next release before the preview (src/case-redesign.ts freshRelease); the
  // preview then runs again on the new names, once the flow has them.
  const [moved, setMoved] = useState<Moved[]>([]);
  const [again, setAgain] = useState(false);
  useEffect(() => { if (again) { setAgain(false); void preview(); } }, [packages]); // eslint-disable-line react-hooks/exhaustive-deps

  /** For each screen whose template is already in Pega: the release this run publishes instead (asks Pega, read only). */
  async function releasesToMove(): Promise<{ stepId: string; release: number; move?: Moved }[]> {
    const exists = async (key: string) => { const found = await checkRegistration(call(), key); return found.state === 'missing' ? 'no' as const : found.state === 'unknown' ? 'unknown' as const : 'yes' as const; };
    const out: { stepId: string; release: number; move?: Moved }[] = [];
    for (const item of packages) {
      const step = flow.stages.flatMap(stage => stage.steps).find(entry => entry.id === item.plan.stepId);
      if (!step) continue;
      // A redesign never takes release 1: that key is what the flow's own Publish tab gives the recorded screen, so the two
      // could overwrite each other's component (plan 3a rule 2). Redesigns start at V2.
      if ((step.templateRelease ?? 1) < 2) { out.push({ stepId: step.id, release: 2 }); continue; }
      const current = step.templateRelease ?? 1;
      const keyOf = (name: string) => templateKey({ ...item.options, name });
      const fresh = await freshRelease(stepTemplateOptions(flow, step).name, current, keyOf, exists);
      if (!fresh) throw new Error(`${item.plan.title}: Pega's authoring tool could not say whether ${item.key} or its next releases are free, so nothing was published over them. Try again in a moment.`);
      if (fresh.release !== current) out.push({ stepId: step.id, release: fresh.release, move: { title: item.plan.title, from: fresh.replaces ?? item.key, to: keyOf(releasedName(stepTemplateOptions(flow, step).name, fresh.release)) } });
    }
    return out;
  }

  /** Step one of the run: every screen's Set up preview, one after another (reads only; nothing is written). */
  async function preview() {
    const key = fingerprint;
    setBusy('Previewing'); setReading(0); setReport(null); setPreviews(null);
    try {
      if (HOSTED && !await waitForSignIn(helperAuthoring(pega.server, pega.appAlias), setSignIn)) throw new Error('Pega’s authoring tool is still waiting for the sign-in.');
      const moves = await releasesToMove();
      if (moves.length) {
        const shown = moves.flatMap(move => move.move ? [move.move] : []);
        setMoved(current => [...current.filter(item => !shown.some(move => move.title === item.title)), ...shown]);
        commit(moves.reduce((next, move) => updateStep(next, move.stepId, { templateRelease: move.release }), flow));
        setAgain(true);
        return;
      }
      const outcome = await runBatch(packages, item => { setReading(packages.indexOf(item) + 1); return setupInPega(call(), optionsFor(item, true)); }, steps => steps.find(item => item.status === 'failed')?.detail ?? '');
      // Only the view is set up in a redesign run (plan 3a rule 3): other planned changes are shown, never ticked. A
      // redesign that reads a field its view does not have is refused here, before anything is published (review C2).
      const entries: [string, ScreenPreview][] = [];
      for (const { item, result } of outcome.done) {
        // Its fields and what it only reads (rules, {.Property} text, data page parameters): Set up would add the latter
        // as hidden fields, which a redesign may not (review r2 C6).
        const properties: string[] = designReadProperties(withoutOperatorRules(item.design)).map(read => read.property);
        const walk = (node: { property?: string; children?: unknown[] }) => { if (node.property) properties.push(node.property); (node.children as typeof node[] | undefined)?.forEach(walk); };
        walk(item.design.root);
        const extra = await fieldsNotInView(call(), { className: flow.caseTypeID, viewName: item.plan.viewName, branch: setup.branch.trim() }, properties);
        const steps = extra.length ? [...result, { label: 'Fields', status: 'failed' as const, detail: `This redesign reads ${extra.map(name => `.${name}`).join(', ')}, which view ${item.plan.viewName} does not have. A redesign only moves the view's own fields: remove ${extra.length === 1 ? 'it' : 'them'} from the design, or add ${extra.length === 1 ? 'it' : 'them'} to the view in App Studio first.` }] : result;
        entries.push([item.plan.stepId, { steps, ticked: extra.length ? new Set() : new Set(result.filter(entry => entry.status === 'planned' && entry.area === 'view').map(entry => entry.area!)) }]);
      }
      const map = new Map<string, ScreenPreview>(entries);
      if (outcome.failed) { setReport({ lines: [], failed: [`Preview of ${outcome.failed.item.plan.title} failed: ${outcome.failed.message}`, ...(outcome.notTried.length ? [`Not previewed: ${outcome.notTried.map(item => item.plan.title).join(', ')}.`] : [])] }); return; }
      setPreviews(map); setPreviewKey(key);
    } catch (error) { setReport({ lines: [], failed: [message(error)] }); }
    finally { setBusy(''); }
  }
  const tick = (stepId: string, area: SetupArea, on: boolean) => setPreviews(current => {
    if (!current || (on && area !== 'view')) return current;
    const screen = current.get(stepId)!;
    const next = new Set(screen.ticked);
    // Pega's property-first order, as one screen's Set up: unticking a change unticks what needs it, and back.
    const pending: SetupArea[] = [area];
    while (pending.length) {
      const item = pending.pop()!;
      if (on === next.has(item)) continue;
      if (on) { next.add(item); pending.push(...((screen.steps.find(entry => entry.area === item)?.needs ?? []) as SetupArea[])); }
      else { next.delete(item); for (const other of screen.steps) if (other.area && other.needs?.includes(item)) pending.push(other.area); }
    }
    return new Map(current).set(stepId, { ...screen, ticked: next });
  });
  const ready = !!previews && previewKey === fingerprint;
  const [override, setOverride] = useState(false);

  /** Step two: publish every screen's components, then apply each screen's ticked changes; stops at the first failure. */
  const publishAndApply = () => oneAtATime(publishAndApplyNow);
  async function publishAndApplyNow() {
    const client = pegaSession();
    if (!client?.connected) { openConnect(); return; }
    if (!ready || !previews) return;
    const going = packages.filter(item => !leftOut(previews.get(item.plan.stepId)));
    const library = going.map(item => publishBlock(item.design, { inRedesignRun: true }) || displayAsClash(item.design)).find(Boolean);
    if (library) { setReport({ lines: [], failed: [library], retry: true }); return; }
    setBusy('Publishing'); setReport(null);
    const lines: string[] = [];
    let stopRun = () => {};
    try {
      const target = await checkPublishTarget(settings.rulesetName, settings.rulesetVersion);
      if (target) { setReport({ lines, failed: [target], retry: true }); return; }
      if (HOSTED && !await waitForSignIn(helperAuthoring(pega.server, pega.appAlias), setSignIn)) throw new Error('Pega’s authoring tool is still waiting for the sign-in. Nothing was published or set up yet.');
      // Plan 3a rule 4: every view this run sets up is read in full and saved on this device before anything is written,
      // the publish included; a run still open, a view not found or a failed save stops here.
      const todoFirst = packages.filter(item => (previews.get(item.plan.stepId)?.ticked.size ?? 0) > 0);
      let run: GuardRun | null = null;
      if (todoFirst.length) {
        setBusy('Taking snapshots');
        // The branch preference before the run, so a put-back after a crash can put it back too (review r2 C7).
        const preference = preferenceOf(await call()('get-application', {}));
        try { run = await startRun(call(), store, { server: pega.server, app: pega.appAlias, branch: setup.branch.trim(), preference: { on: preference.on, branch: preference.branch }, views: todoFirst.map(item => ({ className: flow.caseTypeID, viewName: item.plan.viewName })) }); }
        catch (error) { setReport({ lines, failed: [message(error)], retry: true }); refreshRuns(); return; }
        const opened = run;
        stopRun = () => { closeIfUntouched(store, opened); refreshRuns(); };
        lines.push(`Snapshot of ${run.views.length} view${run.views.length === 1 ? '' : 's'} saved on this device before any change.`);
        setBusy('Publishing');
      }
      // Which components this server already had: its own records, and Pega's word for the rest. Records of another
      // server say nothing about this one (live 2026-12-29).
      const known = recordsByServer(publishRecords(), pega.server ?? '');
      const knownBefore = new Set((await Promise.all(going.flatMap(item => item.components).map(async ({ componentKey: key }) => known.here[key] || await existedBefore(call(), key, !!known.unknown[key]) ? key : ''))).filter(Boolean));
      const itemOf = new Map(going.flatMap(item => item.components.map(component => [component.componentKey, ownCodeItem(item.design, item.plan.designId)] as const)));
      const all = going.flatMap(item => item.components);
      let published: string[] = [];
      try { published = await progress.start(all, component => client.publishComponent({ ...component, ...settings, itemId: itemOf.get(component.componentKey) })); }
      catch (error) {
        const done = (error as { published?: string[] }).published ?? [];
        setReport({ lines: done.length ? [`Published before the failure: ${done.join(', ')}. Publishing again replaces them.`] : [], failed: [`Publishing ${all[done.length]?.componentKey ?? ''} failed: ${message(error)}`, 'Set up did not run: no view was changed.'], publish: true });
        return;
      }
      for (const item of going) recordPublish(item.key, {
        designId: item.plan.designId, kind: 'form', designName: item.design.name, whole: true, selection: [],
        options: { organization: item.options.organization, library: item.options.library, name: item.options.name, label: item.options.label },
        ruleset: settings.rulesetName, rulesetVersion: settings.rulesetVersion, bindings: item.bindings, fieldsMode: 'pega',
        ...lookRecord(item.options.look),
      }, client.server);
      lines.push(`Published ${published.length} component${published.length === 1 ? '' : 's'} to ${settings.rulesetName} ${settings.rulesetVersion}.`);
      const again = republishNote(published.filter(key => knownBefore.has(key)));
      if (again) lines.push(again);
      for (const item of moved.filter(entry => going.some(one => one.plan.title === entry.title))) lines.push(`${item.title}: published as ${item.to}. ${item.from} stays in the ruleset, unused once the view points to ${item.to}.`);
      setBusy('Setting up');
      const todo = todoFirst;
      const out = packages.filter(item => !going.includes(item));
      if (out.length) lines.push(`Left out, nothing published or changed: ${out.map(item => item.plan.title).join(', ')}.`);
      const skipped = going.filter(item => !todo.includes(item));
      if (skipped.length) lines.push(`Published only, no view change to make: ${skipped.map(item => item.plan.title).join(', ')}.`);
      let at = 0;
      const outcome = await runBatch(todo, item => {
        setBusy(`Setting up screen ${++at} of ${todo.length}: ${item.plan.title}`);
        const screen = previews.get(item.plan.stepId)!;
        const tasks = screen.steps.filter(entry => entry.status === 'planned' && entry.area && screen.ticked.has(entry.area)).map(entry => entry.label);
        return setupInPega(call(), optionsFor(item, false, new Set<string>(screen.ticked), tasks, run ? { run, store } : undefined));
      }, steps => steps.find(entry => entry.status === 'failed')?.detail ?? '');
      for (const { item, result } of outcome.done) lines.push(`${item.plan.title}: set up on view ${item.plan.viewName} (${result.filter(entry => entry.status === 'done').length} change${result.filter(entry => entry.status === 'done').length === 1 ? '' : 's'} made${result.some(entry => entry.status === 'todo') ? '; see the checklist in the preview for what is left to a developer' : ''}).`);
      const failed = outcome.failed ? [
        `${outcome.failed.item.plan.title}: Set up stopped: ${outcome.failed.message}${outcome.failed.result?.some(entry => entry.label === 'Created in this run') ? ' What it already made is listed with its clean-up steps (Created in this run).' : ''}`,
        ...(outcome.notTried.length ? [`Not set up (the run stopped first): ${outcome.notTried.map(item => item.plan.title).join(', ')}. Their components are published. To finish: put this run back or keep it, then preview again.`] : []),
      ] : [];
      if (run && run.views.some(view => view.status === 'written')) lines.push('The run stays open above until you put the views back or keep the changes.');
      setReport({ summary: `${outcome.done.length} of ${screens(todo.length)} set up${setup.branch ? ` in branch ${setup.branch}` : ''}.`, lines, failed, publish: true });
      refreshRuns();
      if (outcome.failed?.result) setPreviews(current => current && new Map(current).set(outcome.failed!.item.plan.stepId, { steps: outcome.failed!.result!, ticked: new Set() }));
    } catch (error) { setReport({ lines, failed: [message(error)], retry: !lines.length, publish: !!lines.length }); }
    // A run that wrote nothing (the publish failed, or a refusal before the first write) closes by itself.
    finally { stopRun(); setBusy(''); }
  }

  // One part at a time: choose, review, publishing; an open run comes first until it is put back or kept.
  const writing = !!busy && busy !== 'Previewing' && busy !== 'Putting back';
  const openRunHere = runs.some(run => run.views.some(view => view.status === 'written' || view.status === 'skipped'));
  const reviewing = !!previews && ready && (!report || !!report.retry) && !openRunHere && !writing && busy !== 'Putting back';
  const part = writing ? 'writing' : reviewing ? 'review' : report ? 'report' : openRunHere ? 'run' : 'choose';
  // The button that was pressed goes with its part: the next part's heading takes the focus, which also reads it out.
  // Never taken from something the person is on.
  const area = useRef<HTMLDivElement>(null);
  const before = useRef(part);
  useEffect(() => {
    if (before.current === part) return;
    before.current = part;
    const on = document.activeElement;
    // A part's own heading is not something the person chose: the progress heading stays on the page after the run.
    if (!on || on === document.body || (on instanceof HTMLElement && on.dataset.part && area.current?.contains(on))) area.current?.querySelector<HTMLElement>(`[data-part="${part}"]`)?.focus();
  }, [part]);

  if (HOSTED && helper !== 'paired') return <section className="pega-group"><div className="pega-group-head"><h3>Publish and set up</h3><span>Through the setup helper on your computer</span></div>
    <p className="field-help">Set up uses Pega’s own Infinity Authoring tool, signed in as you, on your computer. Pair the setup helper once.</p>
    <HelperPairing helper={helper} findHelper={findHelper} />
  </section>;

  const screens = (count: number) => `${count} screen${count === 1 ? '' : 's'}`, views = (count: number) => `${count} view${count === 1 ? '' : 's'}`;
  const tickedViews = previews ? packages.filter(item => previews.get(item.plan.stepId)?.ticked.size).length : 0;
  // A screen left out in the review: its component is not published either.
  const chosen = packages.filter(item => !leftOut(previews?.get(item.plan.stepId)));
  const componentCount = chosen.reduce((sum, item) => sum + item.components.length, 0);
  const clearReview = () => { setPreviews(null); setPreviewKey(''); setReport(null); };
  /** What the run leaves to a person: said on the closed row too. */
  const byHand = (item: ScreenPackage, steps: SetupStep[]) => (item.plan.rules.length ? 1 : 0) + steps.filter(entry => entry.status === 'todo').length;
  const details = previews && <div className="redesign-preview">{packages.map((item, position) => {
      const screen = previews.get(item.plan.stepId);
      // A note that is the same for every screen (one branch for the whole run: "Branch notes … could not be read") is
      // said on the first screen only; eight copies of it crowded the preview (live, Motor Claims, 2026-12-23).
      const said = new Set(packages.slice(0, position).flatMap(other => (previews.get(other.plan.stepId)?.steps ?? []).filter(entry => entry.label === 'Branch notes' || entry.label === 'Branch context').map(entry => `${entry.label}|${entry.detail}`)));
      const steps = screen?.steps.filter(entry => !said.has(`${entry.label}|${entry.detail}`)) ?? [];
      return <details key={item.plan.stepId} className="run-screen" open={steps.some(entry => entry.status === 'failed')}>
        <summary><b>{item.plan.title}</b><span>{item.plan.fields.length} field{item.plan.fields.length === 1 ? '' : 's'} · view {item.plan.viewName}</span>{steps.some(entry => entry.status === 'failed') ? <em className="flow-checks warn">Cannot be set up</em> : screen && !report && leftOut(screen) ? <em className="flow-checks">Left out</em> : null}{byHand(item, steps) > 0 && <em className="flow-checks warn">{byHand(item, steps)} to do in App Studio</em>}</summary>
        <p className="field-help">{item.key}. Fields placed: {item.plan.fields.map(field => field.label).join(', ') || 'none'}.{item.plan.rules.length ? ` Rules on ${item.plan.rules.join(', ')} are not written to Pega: add them in App Studio.` : ''}</p>
        {screen && <ul className="setup-steps">{steps.map((entry, index) => <li key={index} className={`setup-${entry.status}`}>
          {entry.status === 'planned' && entry.area ? <input type="checkbox" aria-label={`Apply on ${item.plan.title}: ${entry.label}`} disabled={entry.area !== 'view'} title={entry.area !== 'view' ? 'A redesign run changes only the step’s view: make this change in App Studio or with Set up on its own' : undefined} checked={screen.ticked.has(entry.area)} onChange={event => tick(item.plan.stepId, entry.area!, event.target.checked)} />
            : entry.status === 'done' ? <CheckCircle2 size={14} /> : entry.status === 'failed' ? <AlertTriangle size={14} /> : entry.status === 'todo' ? <ClipboardList size={14} /> : <CircleSlash size={14} />}
          <span><b>{entry.label}</b> {entry.detail.includes('\n') ? <pre className="setup-checklist">{entry.detail}</pre> : entry.detail}</span></li>)}</ul>}
      </details>;
    })}</div>;

  return <div className="run-parts" ref={area}>
    {runs.map(run => {
      const changed = run.views.filter(view => view.status === 'written' || view.status === 'skipped');
      return <section key={run.id} className="run-card">
        <header><h3 tabIndex={-1} data-part="run">{changed.length ? 'Put back or keep?' : 'Open run'}</h3><p>{changed.length} of {views(run.views.length)} changed in branch {run.branch} · {run.app} · {run.at.slice(0, 16).replace('T', ' ')}</p></header>
        <ul className="run-list">{run.views.map(view => <li key={view.key}><span><b>{view.viewName}</b>{view.note ? <small>{view.note}</small> : null}</span><em className={`flow-checks${view.status === 'written' ? ' ok' : view.status === 'skipped' ? ' warn' : ''}`}>{view.status === 'untouched' ? 'Not changed' : view.status === 'written' ? 'Changed by this run' : view.status === 'restored' ? 'Put back' : 'Left as it is'}</em></li>)}</ul>
        <p className="field-help">Put back uses the snapshot saved on this device. The next run can start once this one is put back or kept.</p>
        <div className="run-foot">
          {!changed.length && <button type="button" className="button ghost small" disabled={!!busy} onClick={() => void oneAtATime(async () => { const current = store.load().find(item => item.id === run.id); if (current) closeIfUntouched(store, current); refreshRuns(); })}>Close (nothing was changed)</button>}
          <button type="button" className="button secondary small" disabled={!!busy || !changed.length} title="Restores these views in Pega to how they were before this run" onClick={() => void putBackRun(run)}>{busy === 'Putting back' ? <Loader2 size={14} className="spin" /> : null}Put back {changed.length} view{changed.length === 1 ? '' : 's'}</button>
          <button type="button" className="button ghost small" title="Saves a copy of the views as they were before this run" onClick={() => downloadRun(run)}>Download snapshot</button>
          {keepAsk === run.id
            ? <><button type="button" className="button ghost small" onClick={() => void oneAtATime(async () => { const current = store.load().find(item => item.id === run.id && item.open); if (current) { keepRun(store, current); if (current.preference) await putBackBranchPreference(call(), current.preference).catch(() => undefined); } setKeepAsk(''); setPreviews(null); setPreviewKey(''); setReport({ lines: ['The changes stay in Pega. The run is closed.'], failed: [] }); refreshRuns(); })}>Yes, keep the changes</button><button type="button" className="button ghost small" onClick={() => setKeepAsk('')}>Cancel</button></>
            : <button type="button" className="button ghost small" disabled={!!busy} title="Ends this run and leaves the changes in Pega. Put back is then no longer offered." onClick={() => setKeepAsk(run.id)}>Keep the changes</button>}
        </div>
      </section>;
    })}
    {report && <div className="run-card" role={report.failed.length ? 'alert' : 'status'}><header><h3 tabIndex={-1} data-part="report">{report.failed.length ? 'Stopped' : 'Done'}</h3></header>{report.failed.map(line => <p key={line} className="field-error">{line}</p>)}{report.summary && <p>{report.summary}</p>}{report.lines.length > 0 && (report.summary ? <details className="journey-more"><summary>Details</summary>{report.lines.map(line => <p key={line} className="field-help">{line}</p>)}</details> : report.lines.map(line => <p key={line} className="field-help">{line}</p>))}</div>}
    {(writing || (progress.run && report?.publish)) && <section className="run-card"><header><h3 tabIndex={-1} data-part="writing">{writing ? 'Publishing to Pega' : progress.run?.finished === 'ok' ? 'Published' : 'Not everything was published'}</h3>{writing && <p role="status">{busy}…</p>}</header>{progress.run && <PublishProgress run={progress.run} />}</section>}
    {signIn && <p className="field-help" role="status">Pega’s authoring tool needs you to sign in once. <a className="button secondary small" href={signIn} target="_blank" rel="noopener noreferrer">Sign in to Pega</a></p>}

    {reviewing && <section className="run-card">
      <header><h3 tabIndex={-1} data-part="review">Review</h3><p>Nothing has been written yet. This is everything the run will do. Open a screen to see its changes, or untick it to leave it out.</p></header>
      <ol className="run-plan">
        <li><b>On this device</b><span>A snapshot of {views(tickedViews)}, saved before any change.</span></li>
        <li><b>Ruleset {settings.rulesetName || '(none)'} {settings.rulesetVersion}</b><span>{componentCount} component{componentCount === 1 ? '' : 's'} published.</span></li>
        <li><b>Branch {setup.branch}</b><span>{views(tickedViews)} changed. Fields keep the rules and checks they have in Pega.</span></li>
      </ol>
      {moved.length > 0 && <details className="journey-more"><summary>{moved.length === 1 ? '1 screen gets' : `${moved.length} screens get`} a new component name</summary>
        <p className="field-help">Pega already has these. Under a new name every portal shows the new version at once. The earlier component stays in the ruleset, unused; delete it in Dev Studio when nothing uses it.</p>
        <ul>{moved.map(item => <li key={item.title}><b>{item.title}</b>: {item.to} (was {item.from})</li>)}</ul></details>}
      {details}
      <p className="field-help">{guardrailLine(componentCount)}</p>
      {errors > 0 && <label className="check-label gate-override"><input type="checkbox" checked={override} onChange={event => setOverride(event.target.checked)} /> Publish anyway with {errors} Checks error{errors > 1 ? 's' : ''} (not recommended)</label>}
      <div className="run-foot">
        <span className="field-help">{problem || (!chosen.length && 'Every screen is left out.') || 'After the run you choose: put the views back, or keep them.'}</span>
        <button type="button" className="button ghost" disabled={!!busy} onClick={clearReview}>Back</button>
        <button type="button" className="button primary" disabled={!!busy || !!problem || !chosen.length || (errors > 0 && !override)} title="Publishes the components to the ruleset, then changes the ticked views in your branch in Pega" onClick={() => void publishAndApply()}><Wand2 size={15} />Publish to Pega</button>
      </div>
    </section>}
    {report && previews && !writing && !reviewing && <details className="journey-more"><summary>What was done on each screen</summary>{details}</details>}

    {!reviewing && !writing && !openRunHere && <div className="run-grid">
      <section className="run-card"><header><h3 tabIndex={-1} data-part="choose">Screens</h3><p>{screens(packages.length)} in this run. Only their views change.</p></header>
        {routes ? <ul className="run-list">{routes.map(route => <li key={route.id}><span><b>{route.step}</b><small>{route.state === 'held' ? route.outcome : route.state === 'stays' ? `${route.screen}. ${route.outcome}` : route.screen}</small></span><em className={`flow-checks${route.state === 'goes' ? ' ok' : route.state === 'held' ? ' warn' : ''}`} title={route.outcome}>{route.state === 'goes' ? 'Publish' : route.state === 'held' ? 'Held back' : 'Stays Pega’s'}</em></li>)}</ul>
          : <>{left.length > 0 && <div className="field-help publish-block"><p>Left out of this run:</p><ul>{left.map(plan => <li key={plan.stepId}><b>{plan.title}</b>: {plan.blockers.join(' ')}</li>)}</ul></div>}</>}
      </section>
      <section className="run-card"><header><h3>Where it is written</h3><p>{pega.appAlias || 'Your Pega application'}</p></header>
        <div className="field-row">
          <label className="field-label">Ruleset<input value={settings.rulesetName} placeholder="MyAppUI" onChange={event => setPublish({ rulesetName: event.target.value.trim() })} /></label>
          <label className="field-label">Ruleset version<input value={settings.rulesetVersion} onChange={event => setPublish({ rulesetVersion: event.target.value.trim() })} /></label>
        </div>
        <label className="field-label">Branch<input value={setup.branch} placeholder="An existing branch of the app" onChange={event => set({ branch: event.target.value.trim() })} /><span className="field-help">The studio never creates a branch or a ruleset.</span></label>
        {packages.length > 0 && <details className="run-more"><summary>Good to know</summary>
          <p className="field-help">{guardrailLine(componentCount)}</p>
          <p className="field-help">A redesign only rearranges the fields a step’s view already shows. If it reads another field, the preview names it and nothing is written: add the field to the view in App Studio first.</p>
        </details>}
        <div className="run-foot">
          <span className="field-help"><span role="status">{problem || (busy === 'Previewing' && reading ? `Reading screen ${reading} of ${packages.length}. Nothing is written.` : 'Reads Pega. Nothing is written.')}</span></span>
          <button type="button" className="button primary" title="Reads Pega and lists what would change. Writes nothing." disabled={!!busy || !!problem} onClick={() => void preview()}>{busy === 'Previewing' ? <Loader2 size={15} className="spin" /> : <Eye size={15} />}{busy === 'Previewing' ? 'Reading Pega' : 'Preview changes'}</button>
        </div>
      </section>
    </div>}
  </div>;
}

/** Step 4: what Pega now serves for each step's view, read through the DX API on an open case, against the redesign. */
function StructureCheck({ flow, plans }: { flow: CaseFlow; plans: ScreenPlan[] }) {
  const [caseId, setCaseId] = useState('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<{ title: string; differences: StructureDifference[]; error?: string }[]>([]);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []); // set on mount too: React's strict mode mounts twice in development
  const ready = plans.filter(plan => !plan.blockers.length);
  async function compare() {
    const client = pegaSession();
    if (!client?.connected) { setResults([{ title: 'Connect to Pega', differences: [], error: 'Connect to Pega first (the check reads views through the DX API).' }]); return; }
    const api = new DxApi(client);
    setBusy(true); setResults([]);
    const out: { title: string; differences: StructureDifference[]; error?: string }[] = [];
    for (const plan of ready) {
      const design = loadDesign(plan.designId);
      if (!design) continue;
      try {
        const response = await api.getCaseView(caseId.trim(), plan.viewName);
        out.push({ title: plan.title, differences: compareStructure(expectedFieldsOf(design), uiFieldsOf(response.data), { expected: plan.componentKey, served: viewTemplateOf(response.data) }) });
      } catch (error) { out.push({ title: plan.title, differences: [], error: message(error) }); }
      if (live.current) setResults([...out]);
    }
    if (live.current) setBusy(false);
  }
  return <section className="pega-group"><div className="pega-group-head"><h3>Check against Pega</h3><span>The views Pega serves</span></div>
    <p className="field-help">Enter the case’s full key as the DX API names it (class and ID, as in the case’s URL in the Work Portal).</p>
    <p className="field-help">Reads each step’s view as Pega serves it on an open case of {flow.caseTypeID || 'this case type'} (reads only: nothing is submitted) and compares it with the redesign: missing or extra fields, required marks, labels, helper text and the view’s template.</p>
    <p className="field-help"><b>This reads the views, not the screens.</b> It cannot see what a browser draws: a browser can keep an older copy of a republished template (Pega keeps a component at its old address for up to 7 days), which is why this run publishes every change under a new name. To see each screen as people do, open the case in the Work Portal: a region that still shows the studio’s “Add the field … or run Set up in Pega” note did not get its field.</p>
    <p className="field-help"><b>Readable in light and dark:</b> this comparison reads what Pega serves, not what it draws, so it cannot see colours. Open each screen in the 26.1 runner (Run in Pega) and press <b>Check readability</b> on the step: it measures text and field edges in the mode the page is in. Then switch to the other mode and run it again. Screens published with the design's own colours are also flagged in Checks ("Unreadable in the portal's other mode").</p>
    <div className="field-row"><label className="field-label">Open case ID<input value={caseId} placeholder="MYORG-APP-WORK RC-24001" spellCheck={false} onChange={event => setCaseId(event.target.value)} /></label></div>
    <div className="dx-actions"><button type="button" className="button primary small" disabled={busy || !caseId.trim() || !ready.length} onClick={() => void compare()}>{busy ? <Loader2 size={14} className="spin" /> : <ScanSearch size={14} />}Compare {ready.length} screen{ready.length === 1 ? '' : 's'}</button></div>
    {results.length > 0 && <ul className="flow-publish-list">{results.map(result => <li key={result.title}>
      <span><b>{result.title}</b>{result.error ? <small className="field-error">Could not read the view: {result.error}</small>
        : result.differences.length ? <ul>{result.differences.map((difference, index) => <li key={index}><small>{difference.text}</small></li>)}</ul>
        : <small>The view matches the redesign.</small>}</span>
      {!result.error && <span className={`flow-checks ${result.differences.length ? 'warn' : 'ok'}`}>{result.differences.length ? `${result.differences.length} difference${result.differences.length === 1 ? '' : 's'}` : 'View matches'}</span>}
    </li>)}</ul>}
  </section>;
}
