// Publish dialog, step 4 "Set up" (local studio, Pega 26.1+): the Pega changes a developer would otherwise make
// by hand in App Studio, made through Pega's Infinity Authoring tool in branches (src/pega-setup.ts).
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, CircleSlash, ClipboardList, Copy, Download, Eye, Loader2, RotateCcw, Wand2 } from 'lucide-react';
import { Fold } from './Fold';
import { HelpTip } from './HelpTip';
import { HOSTED } from './HostedGate';
import { loadConfig, pegaSession } from './PegaConnect';
import { hostsOf } from './shared-text';
import { checkChoiceSources, choiceCheckLine } from './choice-check';
import { branchProblem, DATA_PAGE_NAME, designDataPages } from './pega-authoring';
import { caseTypeOfDesign, isStepRedesign, loadFlows } from './flow';
import { guardHold, keepRun, putBack } from './redesign-guard';
import type { GuardRun } from './redesign-guard';
import { newSetupRun, recordingCall, setupUndoStore, undoableRun, undoSummary } from './setup-undo';
import { setupApplicationLine } from './authoring-app';
import { authoringStatus, canApply, caseWideActions, designBanner, designCaseWidgets, designInsightParts, localAuthoring, setupChoicesAfter, setupFingerprint, setupInPega, setupTargetOf } from './pega-setup';
import { helperAuthoring, waitForSignIn } from './setup-helper-client';
import { HelperPairing, useSetupHelper } from './HelperPairing';
import type { SetupArea, SetupStep } from './pega-setup';
import type { Design } from './studio';
import { flatten, pegaGroupHeading } from './studio';
import { screensOf } from './form-sections';
import { designFormRefreshes } from './behaviour';
import { writeStoredJson } from './storage';
import { hasProof, setupProof } from './setup-proof';
import type { Issue } from './guidelines';

interface Choices { className: string; viewName: string; flowActionName: string; branch: string; properties: boolean; dataPages: boolean; tests: boolean; testRuleSet: string; template: boolean; conditions: boolean; resetSettings: boolean; validation: boolean; banner: boolean; bannerRule: string; autoSave: boolean; caseWidgets: boolean; submitFields: boolean; sections: boolean; screens: boolean; formRefresh: boolean; insights: boolean; announce: boolean; announcePages: string }
const KEY = (designId: string) => `constellation-studio.pega-setup.${designId}`;
function load(designId: string): Choices {
  // A screen of a case flow belongs to the flow's case type; a remembered class only counts for designs without a flow.
  const flowCaseType = (() => { try { return caseTypeOfDesign(loadFlows(), designId); } catch { return ''; } })();
  const fallback: Choices = { className: flowCaseType || loadConfig().caseType || '', viewName: '', flowActionName: '', branch: '', properties: true, dataPages: true, tests: true, testRuleSet: '', template: true, conditions: true, resetSettings: false, validation: true, banner: false, bannerRule: '', autoSave: false, caseWidgets: false, submitFields: false, sections: false, screens: false, formRefresh: true, insights: false, announce: false, announcePages: '' };
  try {
    // The reset of settings is never remembered: it is chosen for one run only.
    const saved = { ...fallback, ...JSON.parse(localStorage.getItem(KEY(designId)) ?? '{}') as Partial<Choices>, resetSettings: false };
    return flowCaseType ? { ...saved, className: flowCaseType } : saved;
  } catch { return fallback; }
}

/** A tick box with a short label and its longer explanation behind ⓘ. */
function Option({ id, checked, onChange, label, help, className = '' }: { id: string; checked: boolean; onChange: (value: boolean) => void; label: ReactNode; help: string; className?: string }) {
  return <label className={`check-label ${className}`}><input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} /> {label}<HelpTip id={`setup-${id}`} label="More about this" width={300} height={160}>{help}</HelpTip></label>;
}

export function PegaSetup({ design, designId, componentKey, config, published, publishedTo, stillUsable, footer, sectionsOnly = false, issues = [] }: { design: Design; designId: string; componentKey: string; config: string; published: boolean; /** Where the release went. */ publishedTo?: { ruleset?: string; rulesetVersion?: string; beside?: Record<string, unknown> }; /** Read fresh right before a run: the release is still this design's. */ stillUsable?: () => boolean; issues?: readonly Issue[]; /** The sheet's footer, with this step's buttons; `working` holds Back while Pega is asked. */ footer: (actions: ReactNode, working: boolean) => ReactNode; /** Opened from "Go to Set up in Pega": only the sections, on Pega's own form (no template). */ sectionsOnly?: boolean }) {
  const [choices, setChoices] = useState(() => load(designId));
  // The design's Alert, offered as Pega's own step banner (optional; Set up only points the view at the rule).
  const banner = designBanner(design);
  // Pega's own case page widgets and existing Insights: offered only when the design has such parts (optional ticks).
  const caseWidgets = designCaseWidgets(design);
  const hasCaseWidgets = caseWidgets.widgets.length + caseWidgets.others.length > 0;
  const insightParts = designInsightParts(design);
  // Fields with "When this field changes, refresh the form" (Behaviour): offered as the flow action's form refresh.
  const formRefreshes = designFormRefreshes(design);
  // The design's sections ("Make it a Pega group" layouts, e.g. from "Group into sections"): offered as Pega's own groups.
  const sectionNames = flatten(design.root).filter(node => node.id !== design.root.id && node.options?.pegaGroup === true).map(pegaGroupHeading);
  // Screens after the first ("Split into steps"): offered as Pega's multi-step form.
  const screenTitles = screensOf(design).slice(1).map(screen => screen.title);
  // "Announce list changes": the data pages named (default: the lists this design shows), one per comma.
  const designPages = useMemo(() => designDataPages(design).map(plan => plan.dataPage), [design]);
  const announcePages = (choices.announcePages.trim() ? choices.announcePages : designPages.join(', ')).split(',').map(page => page.trim()).filter(Boolean);
  const announceProblem = choices.announce && (!announcePages.length ? 'Name at least one data page to announce, e.g. D_pyMyWorkList.' : announcePages.filter(page => !DATA_PAGE_NAME.test(page)).length ? `Not a data page name: ${announcePages.filter(page => !DATA_PAGE_NAME.test(page)).join(', ')} (Pega's data pages start with D_).` : '');
  const [busy, setBusy] = useState(false);
  const [puttingBack, setPuttingBack] = useState(false);
  const [steps, setSteps] = useState<SetupStep[]>([]);
  // A preview (nothing written): its planned changes, each with a tick; Apply makes only the ticked ones, and only while
  // the fields and the design are what the preview was made from (previewKey).
  const [preview, setPreview] = useState(false);
  const [ticked, setTicked] = useState<Set<SetupArea>>(new Set());
  const [previewKey, setPreviewKey] = useState('');
  // What an Apply ran with (class, view, branch, the design's checks then): the proof states these, not fields typed
  // after the run (review d7924df 2).
  const [applied, setApplied] = useState<null | { designName: string; componentKey: string; appAlias: string; known: string[]; className: string; viewName: string; flowActionName: string; branch: string; issues: readonly Issue[] }>(null);
  const pega = loadConfig();
  const fingerprint = useMemo(() => setupFingerprint({ ...choices }, design, componentKey, config, `${pega.server} ${pega.appAlias ?? ''}`), [choices, design, componentKey, config, pega.server, pega.appAlias]);
  const current = useRef(fingerprint);
  // Any change to a field, a tick, the design or the published template: the preview no longer applies.
  useEffect(() => {
    current.current = fingerprint;
    if (previewKey && previewKey !== fingerprint) { setPreview(false); setSteps([]); setTicked(new Set()); setPreviewKey(''); }
  }, [fingerprint]); // eslint-disable-line react-hooks/exhaustive-deps
  // Pega's property-first order: unticking a change unticks what needs it; ticking one ticks what it needs.
  const tick = (step: SetupStep, on: boolean) => setTicked(current => {
    const next = new Set(current);
    const pending: SetupArea[] = [step.area!];
    while (pending.length) {
      const area = pending.pop()!;
      if (on === next.has(area)) continue;
      if (on) { next.add(area); pending.push(...((steps.find(item => item.area === area)?.needs ?? []) as SetupArea[])); }
      else { next.delete(area); for (const other of steps) if (other.area && other.needs?.includes(area)) pending.push(other.area); }
    }
    return next;
  });
  const [error, setError] = useState('');
  // Put back: every rule Apply changes is saved on this device first (src/setup-undo.ts).
  const undoStore = useMemo(() => setupUndoStore(count => setUndoLines(lines => [...lines, { ok: false, text: `This browser keeps a limited number of set ups: the oldest ${count === 1 ? 'one' : count} can no longer be put back from here.` }])), []);
  const where = { server: pega.server, app: pega.appAlias ?? '', designId };
  const [undo, setUndo] = useState<GuardRun | undefined>(() => undoableRun(undoStore, where));
  const refreshUndo = () => setUndo(undoableRun(undoStore, where));
  useEffect(refreshUndo, [pega.server, pega.appAlias, designId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [undoAsk, setUndoAsk] = useState<'' | 'back' | 'keep'>('');
  // The rules a put-back could not return, as they were.
  const [undoBefore, setUndoBefore] = useState<Record<string, unknown>[] | null>(null);
  const [undoLines, setUndoLines] = useState<{ ok: boolean; text: string }[]>([]);
  /** One write to Pega at a time across this browser's tabs, shared with a case type's publish. */
  const oneAtATime = async (work: () => Promise<void>) => {
    if (typeof navigator === 'undefined' || !navigator.locks) return work();
    await navigator.locks.request('constellation-studio.redesign-run', { ifAvailable: true }, async lock => {
      if (!lock) throw new Error('Another tab is changing Pega. Wait for it to finish, then try again.');
      await work();
    });
  };
  async function putBackNow() {
    if (!undo) return;
    setUndoAsk(''); setBusy(true); setPuttingBack(true); setError(''); setUndoLines([]); setUndoBefore(null);
    // The preview read Pega as it was before this.
    setPreview(false); setSteps([]); setTicked(new Set()); setPreviewKey('');
    try {
      await oneAtATime(async () => {
        const call = HOSTED ? helperAuthoring(pega.server, pega.appAlias) : localAuthoring(pega.server, pega.appAlias);
        if (HOSTED && !await waitForSignIn(helperAuthoring(pega.server, pega.appAlias), setSignIn)) throw new Error('Pega’s authoring tool is still waiting for the sign-in. Nothing was put back.');
        const run = undoStore.load().find(item => item.id === undo.id && item.open);
        if (!run) throw new Error('This was already put back or kept in another tab.');
        const lines = await putBack(call, undoStore, run, { server: pega.server, app: pega.appAlias ?? '' });
        if (lines.some(line => line.status === 'skipped' || line.status === 'failed')) setUndoBefore(run.views.filter(view => view.status !== 'restored' || view.ruleType === 'Rule-Obj-Flow').map(view => ({ rule: `${view.ruleType} ${view.className} ${view.viewName}`, key: view.landedKey ?? view.key, before: view.snapshot })));
        setUndoLines(earlier => [...earlier,
          ...lines.map(line => ({ ok: line.status === 'restored' || line.status === 'not changed', text: `${line.view}: ${line.detail}.` })),
          ...(run.created?.length ? [{ ok: false, text: `Created by Set up and still in branch ${run.branch}. Pega's tool cannot delete rules: delete them in Dev Studio if you do not want them. ${run.created.join('; ')}.` }] : []),
        ]);
      });
    } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    finally { setBusy(false); setPuttingBack(false); refreshUndo(); }
  }
  // Online, Pega's tool runs in the setup helper on this computer (server/setup-helper.ts), paired once with a code.
  const { helper, java, setJava, findHelper } = useSetupHelper(HOSTED);
  // Pega's tool asked for a sign-in (online): its sign-in page, shown as a button; Set up continues once signed in.
  const [signIn, setSignIn] = useState('');
  useEffect(() => { if (!HOSTED) void authoringStatus().then(status => setJava(status?.java ?? 0)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // A design that opens in a modal goes on a case-wide action's view, not a step's (Design.opensIn; setupTargetOf).
  const target = setupTargetOf(design, choices);
  const modal = target.kind === 'caseAction';
  // The case type's case-wide actions, read on request (get-rule of the case type; nothing is written).
  const [caseActions, setCaseActions] = useState<{ name: string; label: string }[] | null>(null);
  const [actionsNote, setActionsNote] = useState('');
  async function findCaseActions() {
    setActionsNote('Reading the case type…');
    try {
      if (HOSTED && !await waitForSignIn(helperAuthoring(pega.server, pega.appAlias), setSignIn)) throw new Error('Pega’s authoring tool is still waiting for the sign-in.');
      const found = await caseWideActions(HOSTED ? helperAuthoring(pega.server, pega.appAlias) : localAuthoring(pega.server, pega.appAlias), choices.className.trim());
      setCaseActions(found);
      setActionsNote(found.length ? `${found.length} case-wide action${found.length === 1 ? '' : 's'}: pick one in the box.` : `No case-wide actions found on ${choices.className.trim()}'s own case type.`);
    } catch (failure) { setCaseActions(null); setActionsNote(`Could not read the case type: ${failure instanceof Error ? failure.message : String(failure)}`); }
  }
  // "Go to Set up in Pega" from the sheet's first step: the sections on Pega's own form, no template.
  useEffect(() => { if (sectionsOnly) set({ sections: true, screens: screensOf(design).length > 1, template: false }); }, [sectionsOnly]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (patch: Partial<Choices>) => setChoices(current => { const next = setupChoicesAfter(current, patch); writeStoredJson(KEY(designId), { ...next, resetSettings: false }); return next; });

  if (HOSTED && helper !== 'paired') {
    return <><section className="pega-group pega-setup"><div className="pega-group-head"><h3>Set up in Pega</h3><span>Optional · through a helper on your computer</span></div>
      <p className="field-help">Placing the form on a step, adding Pega conditions and server checks is done by Pega's own Infinity Authoring tool, signed in as you. It runs on your computer, so the online studio uses a small helper there. Recommended, as Pega recommends: the changes go into a branch; check them, then merge the branch into your application's ruleset.</p>
      <HelperPairing helper={helper} findHelper={findHelper} />
    </section>{footer(null, false)}</>;
  }

  const problem = !pega.server ? 'Connect to Pega first.'
    : pega.pegaVersion !== '26.1' ? 'Needs Pega Infinity 26.1 or newer (Pega’s authoring tool). Pick the version under Connect to Pega.'
    : java !== null && java < 17 ? 'Needs Java 17 or newer on this computer for Pega’s authoring tool.'
    : !/^[A-Za-z][\w-]*(-[\w]+)+$/.test(choices.className.trim()) ? 'Enter the case type class, for example MyOrg-App-Work-Claim.'
    : target.problem || branchProblem(choices.branch) || announceProblem || '';
  const nothing = !choices.properties && !choices.dataPages && !choices.template && !(choices.sections && sectionNames.length) && !(choices.screens && screenTitles.length) && !choices.conditions && !choices.validation && !(choices.banner && choices.bannerRule.trim()) && !choices.autoSave && !choices.submitFields && !(choices.formRefresh && formRefreshes.length) && !(choices.caseWidgets && hasCaseWidgets) && !(choices.insights && insightParts.length) && !(choices.announce && announcePages.length);

  /** Tests were asked for: they need a test ruleset, so its box must not stay hidden. */
  const ruleTests = (choices.dataPages || choices.conditions) && choices.tests;
  // Ticked options inside the fold are counted on it, so nothing runs unseen.
  const moreOn = [ruleTests, choices.template && choices.resetSettings, !!banner && choices.banner, choices.autoSave, choices.submitFields, choices.announce, hasCaseWidgets && choices.caseWidgets, insightParts.length > 0 && choices.insights].filter(Boolean).length;

  const applyReady = canApply(preview ? { key: previewKey, steps, ticked } : null, fingerprint);
  async function run(dryRun: boolean) {
    // Applying needs a preview of exactly these fields; it writes only what is ticked there (setupInPega's `only`).
    if (!dryRun && !applyReady) return;
    // A redesigned step screen goes to Pega only through Redesign case type's guarded run (plan 3a).
    const held = guardHold(design, isStepRedesign(designId));
    if (held) { setError(held); return; }
    if (choices.template && stillUsable && !stillUsable()) { setError(!published ? 'Publish this design first, or untick “Use the template”. Nothing was written.' : `${componentKey} was published again with other settings, or the Pega connection changed. Publish it once more, then preview again. Nothing was written.`); return; }
    const key = fingerprint;
    const only = dryRun ? undefined : new Set<string>(ticked);
    const tasks = only ? steps.filter(step => step.status === 'planned' && step.area && only.has(step.area)).map(step => step.label) : undefined;
    setBusy(true); setSteps([]); setError(''); setUndoLines([]); setUndoBefore(null); setUndoAsk(''); setPreview(dryRun); setPreviewKey(dryRun ? key : '');
    setApplied(dryRun ? null : { designName: design.name, componentKey, appAlias: pega.appAlias ?? '', known: hostsOf(pega.server), className: choices.className.trim(), viewName: target.viewName, flowActionName: target.flowActionName ?? '', branch: choices.branch.trim(), issues: [...issues] });
    // Progress from a run whose fields have changed since it started is dropped.
    let last: SetupStep[] = [];
    const show = (result: SetupStep[]) => { if (current.current !== key) return; last = result; setSteps(result); if (dryRun) setTicked(new Set(result.filter(step => step.status === 'planned' && step.area).map(step => step.area!))); };
    try {
      if (HOSTED && !await waitForSignIn(helperAuthoring(pega.server, pega.appAlias), setSignIn)) throw new Error('Pega’s authoring tool is still waiting for the sign-in. Sign in, then click Set up in Pega again.');
      const parsed = JSON.parse(config) as { properties?: { name: string; format?: string; defaultValue?: unknown }[] };
      // Every change, new rules and existing ones alike, is written only when ticked in the preview (`only`); the ticked
      // changes also go onto the branch's task list (Pega's branch context).
      const direct = HOSTED ? helperAuthoring(pega.server, pega.appAlias) : localAuthoring(pega.server, pega.appAlias);
      const work = async () => { await setupInPega(dryRun ? direct : recordingCall(direct, newSetupRun({ ...where, branch: choices.branch.trim() }), undoStore), {
        design, designId, className: choices.className.trim(), viewName: target.viewName, flowActionName: target.flowActionName, caseAction: modal, branch: choices.branch.trim(),
        template: choices.template ? { componentKey, properties: parsed.properties ?? [], ruleset: publishedTo?.ruleset, rulesetVersion: publishedTo?.rulesetVersion, beside: publishedTo?.beside } : undefined, conditions: choices.conditions, resetSettings: choices.resetSettings, banner: choices.banner && choices.bannerRule.trim() ? choices.bannerRule.trim() : undefined, validation: choices.validation, properties: choices.properties, dataPages: choices.dataPages, tests: (choices.dataPages || choices.conditions) && choices.tests, testRuleSet: choices.testRuleSet.trim() || undefined, dryRun,
        only, tasks,
        autoSave: choices.autoSave, caseWidgets: choices.caseWidgets && hasCaseWidgets, submitFields: choices.submitFields, sections: choices.sections && sectionNames.length > 0 && !choices.template, screens: choices.screens && screenTitles.length > 0 && !choices.template, formRefresh: choices.formRefresh && formRefreshes.length > 0, insights: choices.insights && insightParts.length > 0, announce: choices.announce ? announcePages : undefined,
      }, show); };
      await (dryRun ? work() : oneAtATime(work));
      // Choices from a data page: read each list once through the DX API and say whether its value field is unique
      // (src/choice-check.ts). Only in the preview, only with a DX connection; a read never writes anything.
      const client = pegaSession();
      if (dryRun && client?.connected) {
        const checks = await checkChoiceSources(design, async (dataPage, fields) => {
          const answer = await client.request(`data_views/${encodeURIComponent(dataPage)}`, { method: 'POST', json: { dataViewParameters: {}, query: { select: fields.map(field => ({ field })) }, paging: { pageNumber: 1, pageSize: 500 } } });
          return Array.isArray(answer?.data) ? answer.data : [];
        });
        if (checks.length && current.current === key) setSteps(before => [...before, ...checks.map(choiceCheckLine)]);
      }
    } catch (failure) {
      // Review A5: what a stopped run already made is listed with its clean-up steps; the error points there.
      const leftover = last.some(step => step.label === 'Created in this run') ? ' What it already made in the branch is listed under "Created in this run"; Put back below returns the changed rules.' : '';
      setError(`${failure instanceof Error ? failure.message : String(failure)}${leftover}`);
    }
    finally { setBusy(false); if (!dryRun) refreshUndo(); }
  }

  return <><section className="pega-group pega-setup"><div className="pega-group-head"><h3>Set up in Pega</h3><span>Optional · puts the form on a step for you</span><HelpTip id="setup-branch" label="What does Set up do?" width={340} height={240}>Makes the App Studio changes with Pega's own authoring tool{HOSTED ? ' (through the setup helper)' : ''}, signed in as you. You see every change before it is written. New rules go into the branch you name; a rule already in a branch changes there. Check them, then merge the branch into your application's ruleset (App Studio → Branches → Merge). The studio never creates branches or rulesets. The first time, Pega asks you to sign in in your browser.</HelpTip></div>
    <p className="field-help setup-app" role="note">{setupApplicationLine(pega.appAlias ?? '')}</p>
    <div className="field-row">
      <label className="field-label">Case type class<input value={choices.className} placeholder="MyOrg-App-Work-Claim" onChange={event => set({ className: event.target.value })} /></label>
      {modal ? <>
        <label className="field-label">Case action<input list="setup-case-actions" value={choices.flowActionName} placeholder="pyUpdateCaseDetails" onChange={event => set({ flowActionName: event.target.value })} /></label>
        <datalist id="setup-case-actions">{(caseActions ?? []).map(action => <option key={action.name} value={action.name}>{action.label}</option>)}</datalist>
        <label className="field-label">Its view<input value={choices.viewName} placeholder="Same as the case action" onChange={event => set({ viewName: event.target.value })} /></label>
      </> : <>
        <label className="field-label">Step view<input value={choices.viewName} placeholder="UploadRecipePhotos" onChange={event => set({ viewName: event.target.value })} /></label>
        <label className="field-label">Flow action<input value={choices.flowActionName} placeholder="Same as the view" onChange={event => set({ flowActionName: event.target.value })} /></label>
      </>}
      <label className="field-label">Branch for new rules<input value={choices.branch} placeholder="An existing branch of the app" onChange={event => set({ branch: event.target.value })} /></label>
    </div>
    {modal && <p className="field-help">This design opens in a modal, so Set up places it on a case-wide action (such as Edit details, pyUpdateCaseDetails) instead of a step. <button type="button" className="button ghost small" title="Reads the case type's actions from Pega. Changes nothing." disabled={!pega.server || !/^[A-Za-z][\w-]*(-[\w]+)+$/.test(choices.className.trim())} onClick={() => void findCaseActions()}>Find case actions</button>{actionsNote && <span role="status"> {actionsNote}</span>} The studio never creates flow actions.</p>}
    <div className="setup-options">
      <Option id="template" checked={choices.template} onChange={value => set(value ? { template: true, sections: false } : { template: false })} label={<>Use the template on the {modal ? 'case action' : 'step'}'s view {!published && <small>(publish it first)</small>}</>} help={`Selects ${componentKey} as the template of the view above, like picking it in App Studio.`} />
      {sectionNames.length > 0 && <Option id="sections" checked={choices.sections && !choices.template} onChange={value => set(value ? { sections: true, template: false } : { sections: false })} label={<>Group the step's own fields into sections <small>({sectionNames.join(', ')})</small></>} help={`Keeps Pega's own form and puts the step's own fields into Pega's own collapsible groups, one per section of the design (${sectionNames.join(', ')}), in Pega's order: an embedded form goes in its group whole, with the group's heading. Nothing custom is placed, so the groups can be changed later in App Studio. Not with a template (a template places its own groups).`} />}
      {screenTitles.length > 0 && <Option id="screens" checked={choices.screens && !choices.template} onChange={value => set(value ? { screens: true, sections: true, template: false } : { screens: false })} label={<>Split the step into screens <small>({screenTitles.length + 1} screens)</small></>} help={`Pega's multi-step form: the step gets ${screenTitles.length} more screen${screenTitles.length === 1 ? '' : 's'} (${screenTitles.join('; ')}) with Next and Previous. Set up creates a view and a flow action per screen and adds the screens to the step's screen flow right after the step; the step's own view keeps the rest. Only a step in a screen flow (a create form or a multi-step form) can take screens.`} />}
      <Option id="properties" checked={choices.properties} onChange={value => set({ properties: value })} label="Fields Pega does not have yet" help="Looks up every property the design binds, as Pega's view guide does. Each missing one is a change of its own in the preview (type, class, branch and the Pega example it follows); Apply creates the ticked ones first, one at a time, each read back and reviewed by Pega. The rest go on the developer checklist." />
      <Option id="data-pages" checked={choices.dataPages} onChange={value => set({ dataPages: value })} label="Data pages Pega does not have yet" help="Looks up every list data page the design reads. A missing one (no parameters, columns of the case type) is a report definition and a list data page in the preview; Apply creates the ticked ones, then a test that the page returns rows, and runs the branch's tests before the next change. Others go on the developer checklist." />
      <Option id="conditions" checked={choices.conditions} onChange={value => set({ conditions: value })} label="Add field conditions" help="The design's shown / required / read-only rules become Pega conditions on the view's own fields. A When rule the design names that Pega does not have yet is created from the design's condition when you tick it in the preview (never for read-only)." />
      <Option id="validation" checked={choices.validation} onChange={value => set({ validation: value })} label="Add server checks" help="A validate rule with the design's field checks on the flow action, so Pega's server refuses wrong values too." />
      {formRefreshes.length > 0 && <Option id="form-refresh" checked={choices.formRefresh} onChange={value => set({ formRefresh: value })} label="Refresh the form when a field changes (from the fields' Behaviour)" help={`Adds the fields' "When this field changes, refresh the form" to the flow action as Pega's form refresh conditions: ${formRefreshes.map(item => `.${item.property} runs ${item.transform}`).join(', ')}. Each data transform must already be in Pega (Set up checks; it does not create them). Conditions already on the flow action stay as they are; one that runs another data transform for the same field is not replaced (the checklist says where to change it).`} />}
      <Fold className="setup-more" openWhen={!!announceProblem || (!!ruleTests && !choices.testRuleSet.trim())} summary={`More options${moreOn ? ` · ${moreOn} on` : ''}`}>
      {(choices.dataPages || choices.conditions) && <Option id="tests" className="sub-check" checked={choices.tests} onChange={value => set({ tests: value })} label={choices.dataPages ? 'With PegaUnit tests' : 'With PegaUnit tests (When rules)'} help="A PegaUnit test per data page (it must return rows) and one per When rule of the screen, new or already in Pega, that checks the rule answers as the design's condition says (conditions made of “is” / “is not” on text fields). Each test runs in the branch right after it is added, as Pega's method asks. Tests go into the existing test ruleset you name." />}
      {(choices.dataPages || choices.conditions) && choices.tests && <label className="field-label sub-check">Test ruleset<input value={choices.testRuleSet} placeholder="An existing test ruleset of the app, e.g. DIYRecipeTests" onChange={event => set({ testRuleSet: event.target.value })} /></label>}
      {choices.template && <Option id="resetSettings" checked={choices.resetSettings} onChange={value => set({ resetSettings: value })} label="Reset the template's settings to the design" help="After a republish, the step keeps the settings it has in Pega (labels, Required, choices), because a developer may have changed them in App Studio. Tick to put the design's values back instead (for this run only; the preview lists what changes)." />}
      {banner && <Option id="banner" checked={choices.banner} onChange={value => set({ banner: value })} label="Show the step's alert as Pega's banner" help={`Pega 26.1 can show "${banner.title}" itself, as a ${banner.type} banner on the step (a Dynamic Text rule shown as its instructions), instead of the template drawing it. Pega's authoring tool cannot create that rule: create it as the checklist says, enter its name here and Set up points the step at it. Leave this off to do it all yourself in App Studio, or to keep the Alert.`} />}
      {banner && choices.banner && <label className="field-label sub-check">Dynamic Text rule<input value={choices.bannerRule} placeholder={`e.g. ${choices.viewName.trim() || 'Step'}Banner`} onChange={event => set({ bannerRule: event.target.value })} /></label>}
      <Option id="auto-save" checked={choices.autoSave} onChange={value => set({ autoSave: value })} label="Check Pega's auto-save for this case type" help={`Reads whether Pega's own form auto-save is on for the case type. Pega's authoring tool cannot change case types, so when it is off the checklist says where to turn it on in App Studio. It applies to every step of every form of this case type, not only this design; Pega saves a form only on steps whose assignment offers a save action.`} />
      <Option id="submit-fields" checked={choices.submitFields} onChange={value => set({ submitFields: value })} label="Submit values set by form refresh" help={"Reads the step's form refresh conditions in Pega. Values they set in properties the step does not show as editable are not submitted (Pega submits only editable fields), so it creates a data transform listing them and sets it as the flow action's \"Properties to submit\", as Pega '26.1 describes. Never a field the step shows as editable, and never someone else's transform replaced."} />
      <Option id="announce" checked={choices.announce} onChange={value => set({ announce: value })} label="Announce list changes after this step" help={"After the step is submitted, tells screens open elsewhere that these lists changed, so tables, lists and record layouts showing them read them again (and Pega's own lists of the same data page). Set up creates an activity in your branch that calls Pega's own pxC11NPublishDatapageUpdate for each data page and runs it after the step (the flow action's post-processing). Pega shows no such change to others by itself. Every activity carries a Pega guardrail warning (maintainability). A flow action that already runs another post-processing activity is not changed: the checklist says what to add to it."} />
      {choices.announce && <label className="field-label sub-check">Data pages to announce<input value={choices.announcePages} placeholder={designPages.join(', ') || 'e.g. D_pyMyWorkList'} onChange={event => set({ announcePages: event.target.value })} /></label>}
      {hasCaseWidgets && <Option id="case-widgets" checked={choices.caseWidgets} onChange={value => set({ caseWidgets: value })} label="Add Pega's own widgets to the case page" help={`Adds Pega's own ${caseWidgets.widgets.map(widget => widget.label).join(', ').replace(/, ([^,]*)$/, ' and $1') || 'utilities'} to the case page's Utilities (Work Portal), as App Studio does under Full Page View, instead of only the template drawing them. Only missing ones are added; nothing is removed or moved.${caseWidgets.widgets.some(widget => widget.type === 'CaseHierarchy') ? ' Pega does not show Case hierarchy on mobile.' : ''} Pulse, stakeholders and history go on the checklist (with App Studio steps).`} />}
      {insightParts.length > 0 && <Option id="insights" checked={choices.insights} onChange={value => set({ insights: value })} label="Suggest existing Insights for the charts and KPIs" help="Reads the case type's Insights in Pega and, for each chart and KPI card, names the closest one by its title, with the App Studio steps to place it on a landing page. When none fits, it lists Pega's Explore Data steps to create one. Writes nothing: the studio never creates Insights." />}
      </Fold>
    </div>
    {steps.length > 0 && <ul className="setup-steps" aria-live="polite">{steps.map((step, index) => <li key={index} className={`setup-${step.status}`}>
      {step.status === 'planned' && step.area
        ? <input type="checkbox" aria-label={`Apply: ${step.label}`} checked={ticked.has(step.area)} onChange={event => tick(step, event.target.checked)} />
        : step.status === 'done' ? <CheckCircle2 size={14} /> : step.status === 'failed' ? <AlertTriangle size={14} /> : step.status === 'todo' ? <ClipboardList size={14} /> : <CircleSlash size={14} />}
      <span><b>{step.label}</b> {step.label === 'Developer checklist' || (step.status === 'todo' && step.detail.includes('\n')) ? <><pre className="setup-checklist">{step.detail}</pre><button type="button" className="button ghost small" onClick={() => void navigator.clipboard?.writeText(step.detail)}><Copy size={13} />Copy checklist</button></> : step.detail}</span></li>)}</ul>}
    {/* Community research R4: what this Apply changed, what Pega read back and the design's checks, as one file. */}
    {hasProof(steps, preview) && !busy && applied && <p className="field-help setup-proof"><button type="button" className="button ghost small" title="A Markdown file with every change of this run, what Pega read back for each, and the studio's checks on the design. Built from this run's results: nothing is read again." onClick={() => {
      const text = setupProof({ ...applied, steps });
      const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
      Object.assign(document.createElement('a'), { href: url, download: `${(applied.viewName || applied.designName).replace(/[^A-Za-z0-9-]+/g, '-') || 'setup'}-setup-proof.md` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }}><Download size={13} />Download proof</button> What changed, what Pega read back, and the design's checks, for a story or a review.</p>}
    {undoLines.length > 0 && <ul className="setup-steps setup-undo-lines" role="status">{undoLines.map((line, index) => <li key={index} className={line.ok ? 'setup-done' : 'setup-todo'}>{line.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}<span>{line.text}</span></li>)}</ul>}
    {undoBefore && <p className="field-help"><button type="button" className="button ghost small" title="A file with each rule as it was before Set up, to put the rest back by hand" onClick={() => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(undoBefore, null, 2)], { type: 'application/json' }));
      Object.assign(document.createElement('a'), { href: url, download: 'rules-before-set-up.json' }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }}><Download size={13} />Download how they were</button></p>}
    {puttingBack && <p className="field-help" role="status">Putting the rules back…</p>}
    {undo && !busy && <div className="setup-undo" role="group" aria-label="Last set up">
      {undoAsk ? <>
        <span>{undoAsk === 'back' ? `Return the changed rules in branch ${undo.branch} to how they were?${undo.views.some(view => view.ruleType === 'Rule-Obj-Flow') ? ' Added screens stay in the flow, not connected.' : ''}${undo.created?.length ? ' Created rules stay.' : ''}` : 'Keep the changes? They can no longer be put back from here.'}</span>
        <button type="button" className="button secondary small" onClick={event => { if (event.detail > 1) return; if (undoAsk === 'back') { void putBackNow(); return; } const run = undoStore.load().find(item => item.id === undo.id); if (run) keepRun(undoStore, run); setUndoAsk(''); setUndoLines([]); refreshUndo(); }}>{undoAsk === 'back' ? 'Put back' : 'Keep changes'}</button>
        {/* Last, so a second click on Put back lands here. */}
        <button type="button" className="button ghost small" autoFocus onClick={() => setUndoAsk('')}>Cancel</button>
      </> : <>
        <span><b>Last set up</b> {new Date(undo.at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {undoSummary(undo)}</span>
        <button type="button" className="button ghost small" title="Stop offering to put these changes back. Nothing changes in Pega." onClick={() => setUndoAsk('keep')}>Keep</button>
        <button type="button" className="button secondary small" title="Returns the rules this Set up changed to how they were. A rule someone else changed since is left alone." onClick={() => setUndoAsk('back')}><RotateCcw size={13} />Put back</button>
      </>}
    </div>}
    {preview && !busy && steps.length > 0 && <p className="field-help">Preview only: nothing was written. Untick what you do not want, then Apply. Changing a field above clears the preview.</p>}
    {signIn && <p className="field-help" role="status">Pega's authoring tool needs you to sign in once per helper session. <a className="button secondary small" href={signIn} target="_blank" rel="noopener noreferrer">Sign in to Pega</a> With single sign-on it goes straight through; Set up continues by itself.</p>}
    {error && <p className="field-help" role="alert" style={{ color: 'var(--destructive)' }}>{error}</p>}
  </section>
    {footer(<>
      {(problem || nothing || (!busy && !applyReady)) && <span className="field-help sheet-why" role="status">{problem || (nothing ? 'Pick at least one change.' : 'Preview first, then apply.')}</span>}
      <button type="button" className={`button ${applyReady ? 'secondary' : 'primary'}`} title="Reads Pega and lists what would change. Writes nothing." disabled={busy || !!problem || nothing} onClick={() => void run(true)}>{busy && preview ? <Loader2 size={15} className="spin" /> : <Eye size={15} />}Preview changes</button>
      <button type="button" className={`button ${applyReady || !preview && busy && !puttingBack ? 'primary' : 'secondary'}`} title={applyReady ? 'Writes the ticked changes into the branch you named in Pega' : 'Preview the changes first; only what you tick there is written.'} disabled={busy || !!problem || nothing || (choices.template && !published) || !applyReady} onClick={() => void run(false)}>{busy && !preview && !puttingBack ? <Loader2 size={15} className="spin" /> : <Wand2 size={15} />}Apply ticked changes</button>
    </>, busy)}</>;
}
