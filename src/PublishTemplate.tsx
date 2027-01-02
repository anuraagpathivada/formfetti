import { templateDraws } from './pega-requirements';
import type { ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { publishBlock, ownCodeItem, SHELL_BLOCK } from './component-library';
import { isStepRedesign } from './flow';
import { savedForPublish } from './publish-save';
import type { PublishRecipe } from './publish-recipe';
import { Download, Loader2, Upload } from 'lucide-react';
import { strToU8, zipSync } from 'fflate';
import { checkPublishTarget, checkPublished } from './publish-target';
import { loadConfig, pegaSession } from './PegaConnect';
import { PublishProgress, usePublishRun } from './PublishProgress';
import { ChecksGate, gateBlocks } from './ChecksPanel';
import { pegaFieldRulesNote, readableFixesOf } from './guidelines';
import { describeFix, describeRisk } from './readable-colours';
import type { Issue } from './guidelines';
import { dataSlotKinds, exportFormTemplate, flatten, templateDefaults, templateKey, templateRegions } from './studio';
import type { Design, TemplateOptions } from './studio';
import { exportBoundComponents } from './pega-components';
import { displayAsFieldKinds, embeddedFieldKinds, pegaFieldKinds } from './pega-fields';
import { withStandardFiles } from './pega-dx';
import { displayAsClash, displayAsComponents, displayAsSettings } from './publish-display-as';
import type { PublishMode } from './publish-kinds';
import { listDesigns, publishModeChoice, publishRecords, recordPublish, rememberPublishMode } from './store';
import {
  alsoPublishOptions, bindingsOf, buildRun, contentNodes, propertiesOf, publishAs, publishPlan, publishSheet, publishToPegaMismatch, resultText,
  dxSelectionFor, releaseCheckKey, runSequential, suggestName, targetLabel, targetShape,
  startMode, startLook, lookRecord, releaseForSetup, settingsPrint } from './publish-kinds';
import { themeGaps } from './app-theme';
import type { PublishRecord, PublishTargetId, RunItem, UsedForInfo } from './publish-kinds';
import { themes } from './themes';
import { EvidencePanel } from './EvidencePanel';
import { evidencePrint, evidenceProblems } from './evidence';
import { latestEvidence, saveReport } from './evidence-store';
import { currentServer, recordsByServer } from './publish-servers';
import { Fold } from './Fold';
import { HelpTip } from './HelpTip';
import { PublishLevels } from './PartLevel';
import { PublishNotes, RunConfirm, RunResultView, useConfirm } from './PublishNotes';
import type { RunOutcome } from './PublishNotes';
import { AlsoPublish, useAlsoPublish } from './AlsoPublish';
import { PegaSetup } from './PegaSetup';
import { TestLocators } from './TestLocators';
import { checkRegistration, existedBefore, republishNote } from './pega-registration';
import { freshRelease, releasedName } from './case-redesign';
import { localAuthoring } from './pega-setup';
import { helperAuthoring, helperPaired } from './setup-helper-client';
import { HOSTED } from './HostedGate';
import type { PublishComponent } from './pega-components';
import { writeStoredJson } from './storage';
import { DEFAULT_LIBRARY_VERSION, LIBRARY_NEXT_STEPS, libraryListNote, libraryOf, pegaStandaloneCheck, libraryRecords, libraryVersionProblem, planLibraries, rebuiltMemberRecords, saveLibraryRecord } from './library-publish';
import { loadStoredDesign } from './store';

const STORAGE = 'constellation-studio.publish';
/** packaging: 'library' = Pega's library mode (src/library-publish.ts); missing or 'standalone' = one rule per component. */
interface PublishSettings { rulesetName: string; rulesetVersion: string; devBuild: boolean; packaging?: 'standalone' | 'library'; libraryVersion?: string }
function loadSettings(): PublishSettings {
  try { return { rulesetName: '', rulesetVersion: '01-01-01', devBuild: false, ...JSON.parse(localStorage.getItem(STORAGE) ?? '{}') }; }
  catch { return { rulesetName: '', rulesetVersion: '01-01-01', devBuild: false }; }
}

/** One component of a run with the components it publishes (the form brings its companions) and the record it writes. */
type RunEntry = RunItem & { components: PublishComponent[]; record: Omit<PublishRecord, 'at'> | null };
/** Generates a themed Constellation FORM template from the design and publishes it to Pega (or downloads it). */
/** One line per publishing mode, shown above the mode picker. */
const MODE_SUMMARY: Record<string, string> = {
  pega: "the design's layout and look, with Pega's own fields in the designed places. You place and set them with Pega's gear in App Studio.",
  editable: 'the design with its fields drawn by the template. You bind each one to a case property in the template settings in App Studio.',
  snapshot: 'a picture of the canvas. Nothing in it can be edited or saved.',
};
const APP_PAGE_BLOCK = 'App pages are drawn by the exported app, not published into Pega. Use Case type → Export app.';

export function PublishTemplate({ design, designId, usedFor, colors, openConnect, issues, onReview, onFixAll, onRunInPega, onClose, onDesign, startWith, releaseCheckTimeoutMs = 10_000 }: { /** The mode to open with, this time only: remembered once the person goes on to connect or publish. */ startWith?: PublishMode; design: Design; designId: string; usedFor: UsedForInfo; colors: Record<string, string>; openConnect: () => void; issues: Issue[]; onReview: () => void; onFixAll: () => void; onClose?: () => void; onRunInPega?: () => void; /** Changes the design ("Make it readable for me"). */ onDesign?: (design: Design) => void; /** How long the release check waits for Pega's answer (10 s in the app; shorter in the render test). */ releaseCheckTimeoutMs?: number }) {
  // One guided sheet (UX round 2026-12-05, mockup 05): 1 Checks · 2 What goes in · 3 Review and publish · 4 Set up.
  const [step, setStep] = useState(1);
  const [override, setOverride] = useState(false);
  // Sections that are Pega's own groups ("Group into sections") change Pega's own form: Set up in Pega places them, no
  // template needed (2026-12-11: the sheet led only through publishing a template).
  const pegaSections = flatten(design.root).filter(node => node.id !== design.root.id && node.options?.pegaGroup === true).length;
  const [setupFirst, setSetupFirst] = useState(false);
  // Your own components: drafts never go into Pega, and only the owner or a Publisher publishes them (not overridable).
  const libraryBlock = publishBlock(design, { linkedToStep: isStepRedesign(designId) });
  // App pages are drawn by the exported app (Export → Case flow app); Pega has no place for them.
  const appPage = usedFor.usedFor === 'page';
  const blocked = gateBlocks(issues, override) || !!libraryBlock || appPage;
  const [records, setRecords] = useState(publishRecords);
  // Another tab may publish the same name while this sheet is open.
  useEffect(() => {
    const read = () => setRecords(publishRecords());
    window.addEventListener('storage', read);
    return () => window.removeEventListener('storage', read);
  }, []);
  // A design published before keeps the name the person used last time; new publishes get Studio_Forms_<Name>.
  const [options, setOptions] = useState<TemplateOptions>(() => {
    const named = { ...templateDefaults(design), ...suggestName('form', design, designId, [design.root.id], records, { publishToPega: true }) };
    // The mode picked last for this design wins (finding 9: it reset after connecting or a reload), then the published one.
    return { ...named, mode: startWith ?? startMode(records[templateKey(named)], publishModeChoice(designId)), look: startLook(records[templateKey(named)], design) };
  });
  const [settings, setSettings] = useState(loadSettings);
  const [busy, setBusy] = useState(false);
  // After publishing: asking Pega whether the application sees the component.
  const [looking, setLooking] = useState(false);
  const checkTurn = useRef(0);
  const [result, setResult] = useState<RunOutcome | null>(null);
  const [edited, setEdited] = useState(false);
  // The four name boxes stay folded into one line until the person wants to change them.
  const [names, setNames] = useState(false);
  const progress = usePublishRun(loadConfig().pegaVersion ?? '25.1');
  const key = templateKey(options);
  const record = records[key];
  // Latest key/options, so the release check does not rename a component the person typed a new name for while it ran.
  const keyRef = useRef(key);
  keyRef.current = key;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const files = useMemo(() => exportFormTemplate(design, colors, options), [design, colors, options]);
  const regions = useMemo(() => templateRegions(design), [design]);
  const gaps = useMemo(() => themeGaps(design), [design]);
  // Readable by default: what a publish with the design's own colours changes (or keeps, on request) for Pega's modes.
  const readableFixes = useMemo(() => options.look === 'design' && options.mode !== 'snapshot' ? readableFixesOf(design, colors, options.mode === 'pega') : [], [design, colors, options.look, options.mode]);
  // 2026-12-08: warn and ask to check Pega's light and dark mode; the studio changes colours only on request.
  const readableOn = design.readableColours === true;
  const readableLines = readableOn ? readableFixes.map(describeFix) : [];
  const riskLines = readableOn ? [] : readableFixes.map(describeRisk);
  const setReadable = (on: boolean) => { if (!onDesign) return; const next = { ...design }; if (on) next.readableColours = true; else delete next.readableColours; onDesign(next); };
  // Scan and voice fields use Cosmos controls Pega's own field does not draw: the template draws them in every mode.
  const templateDrawn = useMemo(() => new Set(flatten(design.root).filter(node => templateDraws(node)).map(node => node.id)), [design]);
  const timelines = useMemo(() => flatten(design.root).filter(node => node.kind === 'timeline'), [design]);
  const gauges = useMemo(() => flatten(design.root).filter(node => node.kind === 'gauge'), [design]);
  const fields = useMemo(() => flatten(design.root).filter(node => embeddedFieldKinds.has(node.kind)), [design]);
  const components = useMemo(() => [
    ...(options.mode === 'snapshot' ? [] : exportBoundComponents(design, colors, options)),
    // Pega fields: a Field component in the design's look for each field Pega has no control for (Display as).
    ...(options.mode === 'pega' ? displayAsComponents(design, colors, key, options.label, options.look) : []),
    { componentKey: key, files },
  ].map(withStandardFiles), [design, colors, options, key, files]);
  const decision = publishAs([design.root], { publishToPega: true });
  const designNames = useMemo(() => Object.fromEntries(listDesigns().map(entry => [entry.id, entry.name])), [records]);
  const editable = options.mode !== 'snapshot';
  // A form template already in Pega is republished under its next free release (…V2, …V3): Pega puts the application
  // rule's update time in a component's address and lets browsers keep it 7 days, so the same name kept showing the old
  // build (live 26.1.1, 2026-12-03/08/10). A new name is a new address every portal loads at once; Set up then switches
  // the step to it. Asked once, as soon as the Template step opens (or Publish if step 2 had no record), read only
  // (the same check Redesign case type uses).
  const [releaseNote, setReleaseNote] = useState('');
  // Per key: the release check could not answer (no answer in time, or the authoring tool failed). Publishing that key
  // waits until the person checks again or ticks Publish anyway (release check leftover, 2026-12-21: a publish-started
  // check that timed out showed its note while the publish went ahead in the same click).
  const [releaseProblems, setReleaseProblems] = useState<Record<string, string>>({});
  const setReleaseProblem = (componentKey: string, message: string) => setReleaseProblems(current => {
    if ((current[componentKey] ?? '') === message) return current;
    const next = { ...current };
    if (message) next[componentKey] = message; else delete next[componentKey];
    return next;
  });
  // The key the record lived under before the release bump (…V1 → …V2) and the key the bump produced: keep the
  // switch notes on the earlier record, let them say a new release leaves the earlier component alone, and map the
  // pending release key back to the earlier one in the confirm token.
  const [releaseFrom, setReleaseFrom] = useState('');
  const [releasedTo, setReleasedTo] = useState('');
  const [releaseFromName, setReleaseFromName] = useState('');
  // Keys this sheet published as standalone components.
  const standalonePublished = useRef(new Set<string>());
  // Per key, not once per sheet: keys already checked (or published in this sheet) and the key of a check in flight.
  // The keys just published count as settled, so the record the publish writes cannot trigger a bump.
  const [releaseCheckedKeys, setReleaseCheckedKeys] = useState<string[]>([]);
  const [releaseChecking, setReleaseChecking] = useState('');
  // Publish clicked while a fresh release check bumped the name: publish once the sheet has re-rendered with the new key.
  const [publishAfterCheck, setPublishAfterCheck] = useState(false);
  // The person is editing the component's name/keys on step 2: wait until they leave the step, so intermediate names
  // never start a check or use one up. A mode switch does not set this.
  const [keyEdited, setKeyEdited] = useState(false);
  /** What Pega's authoring tool answered for each name in this sheet. */
  const [seenInPega, setSeenInPega] = useState<Record<string, 'yes' | 'no' | 'stack' | 'unknown'>>({});
  const markReleaseChecked = (...keys: string[]) => setReleaseCheckedKeys(current => {
    const next = [...current];
    for (const item of keys) if (!next.includes(item)) next.push(item);
    return next.length === current.length ? current : next;
  });
  /** Asks Pega which release the key gets; resolves with the component key to publish under (the bumped name, or the
   * key as it was) and whether Pega could not be asked for the key still shown (then nothing may be published until the
   * person checks again or ticks Publish anyway). */
  const lookingNote = looking && <p className="field-help" role="status"><Loader2 size={13} className="spin" /> Asking Pega whether the application sees it. Pega's tool may open a sign-in page in your browser. You can go on meanwhile.</p>;
  async function runReleaseCheck(targetKey: string): Promise<{ key: string; unchecked: boolean }> {
    const server = loadConfig().server;
    if (!server) { markReleaseChecked(targetKey); return { key: targetKey, unchecked: false }; }
    setReleaseChecking(targetKey);
    setReleaseProblem(targetKey, '');
    const opts = optionsRef.current;
    const keyOf = (name: string) => templateKey({ ...opts, name });
    const from = keyOf(opts.name);
    const rawCall = HOSTED ? helperAuthoring(server, loadConfig().appAlias) : localAuthoring(server, loadConfig().appAlias);
    // AuthoringCall has no AbortSignal (localAuthoring/helperAuthoring send fetch without one, for every caller), so
    // a request already sent cannot be cancelled; after the deadline no further read is started.
    let stopped = false;
    const call: ReturnType<typeof localAuthoring> = (name, args) => stopped
      ? Promise.reject(Object.assign(new Error('Stopped.'), { name: 'AbortError' }))
      : rawCall(name, args);
    const exists = async (componentKey: string) => { const found = await checkRegistration(call, componentKey); setSeenInPega(seen => ({ ...seen, [componentKey]: found.state === 'missing' ? 'no' : found.state === 'not-in-stack' ? 'stack' : found.state === 'unknown' ? 'unknown' : 'yes' })); return found.state === 'missing' ? 'no' as const : found.state === 'unknown' ? 'unknown' as const : 'yes' as const; };
    const match = /^(.+?)V(\d+)$/.exec(opts.name);
    const base = match ? match[1] : opts.name;
    const current = match ? Number(match[2]) : 1;
    const overwriteNote = `Publishing uses the same name (${from}): if it is already in Pega, it is overwritten there.`;
    // Every way the check can fail to answer (no answer in time, no clear answer, a call that threw) goes through this
    // one place: for the key still shown it records the problem and reports the publish as unchecked, so the publish
    // stops and asks (review 2026-12-21: one shared path, so no branch can let a publish through in the same click).
    // A key the person has left is never settled here: typing it back asks Pega again.
    const couldNotCheck = (message: string) => {
      if (keyRef.current !== from) return { key: from, unchecked: false };
      setReleaseProblem(targetKey, `${message} ${overwriteNote}`);
      markReleaseChecked(targetKey);
      return { key: from, unchecked: true };
    };
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<null>(resolve => { timer = setTimeout(() => { timedOut = true; stopped = true; resolve(null); }, releaseCheckTimeoutMs); });
    try {
      const fresh = await Promise.race([freshRelease(base, current, keyOf, exists), limit]);
      // A key the person has left is never settled here: typing it back asks Pega again (a timeout or failure for that
      // key must not silently allow publishing over it unchecked).
      if (timedOut) return couldNotCheck(`Could not finish checking which release of ${from} Pega already has (no answer in time).`);
      if (!fresh) return couldNotCheck(`Could not check which release of ${from} Pega already has.`);
      if (fresh.release === current) {
        if (keyRef.current === from) markReleaseChecked(targetKey);
        return { key: from, unchecked: false };
      }
      if (keyRef.current !== from) return { key: keyRef.current, unchecked: false }; // renamed while the check ran: keep the person's name
      const name = releasedName(base, fresh.release);
      const to = keyOf(name);
      setReleaseFrom(from);
      setReleaseFromName(opts.name);
      setReleasedTo(to);
      setOptions(value => ({ ...value, name }));
      setReleaseNote(`${from} is already in Pega, so this publishes as ${to}: a new address every open portal loads at once (Pega lets browsers keep a component for 7 days at the same address). Set up in Pega then switches the step to it.`);
      markReleaseChecked(to);
      return { key: to, unchecked: false };
    } catch {
      return couldNotCheck(`Could not finish checking which release of ${from} Pega already has.`);
    } finally {
      if (timer) clearTimeout(timer);
      setReleaseChecking(currentKey => currentKey === targetKey ? '' : currentKey);
    }
  }
  // Library mode: local studio, Infinity 26.1 (the library build is Pega's 26.1 tool).
  const libraryOffered = !HOSTED && (loadConfig().pegaVersion ?? '25.1') === '26.1' && options.mode !== 'snapshot';
  const asLibrary = libraryOffered && settings.packaging === 'library';
  const serverSaved = !!loadConfig().server;
  const helperReady = !HOSTED || helperPaired();
  const releaseToCheck = releaseCheckKey({
    step, key, editable, serverSaved, helperReady, recorded: !!record, editingName: keyEdited, library: asLibrary,
    checked: releaseCheckedKeys, inFlight: releaseChecking,
  });
  // Editing the name on step 2: the typed key has not been checked yet, so same-key warnings, notes and the change
  // list wait for Continue (a new release may be assigned then).
  const nameEdited = step === 2 && keyEdited && editable && !!record;
  // Publish waits for the answer: clicked before it, the build took the old name (live 2026-12-11: the note said …V3,
  // the run republished …V2 under its cached address). The pending state is the in-flight check (or one about to
  // start), never a guess from a record: a snapshot with a record shows nothing until the mode is editable.
  const releasePending = editable && (releaseToCheck !== '' || releaseChecking !== '');
  // Library packaging chosen after the check gave a new release name: back to the name the library holds (a library is
  // replaced whole and keeps its members' names; live 2026-12-21).
  useEffect(() => {
    // Not a name already published standalone from this sheet, nor one the person typed (review 2026-12-21).
    if (!asLibrary || !releaseFrom || !releasedTo || key !== releasedTo || keyEdited || standalonePublished.current.has(releasedTo)) return;
    const name = releaseFromName;
    setReleaseFrom(''); setReleasedTo(''); setReleaseNote('');
    setOptions(value => ({ ...value, name }));
  }, [asLibrary, releaseFrom, releasedTo, key, keyEdited]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!releaseToCheck) return;
    void runReleaseCheck(releaseToCheck);
  }, [step, key, editable, serverSaved, helperReady, record, keyEdited, releaseCheckedKeys, releaseChecking, releaseCheckTimeoutMs, releaseToCheck]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!publishAfterCheck || releasePending || busy) return;
    setPublishAfterCheck(false);
    if (step !== 3) return; // the person left step 3: they publish again themselves
    void publish();
  }, [publishAfterCheck, releasePending, busy, key, step]); // eslint-disable-line react-hooks/exhaustive-deps
  const bindings = useMemo(() => editable ? bindingsOf(files, design) : [], [editable, files, design]);
  const plan = useMemo(() => {
    const next = publishPlan(record, { key, designId, kind: 'form', selection: [design.root.id], whole: true, bindings, designNames });
    // A display-only snapshot binds nothing: there is no field list to compare.
    return editable ? next : { ...next, changes: null, firstCompare: false };
  }, [record, key, designId, design.root.id, bindings, designNames, editable]);
  // A Used for the person set that disagrees asks for the tick; an inferred one (no fields → page content) only informs.
  const usedForLine = publishToPegaMismatch(usedFor);
  const mismatch = usedForLine?.text ?? null;
  // Also publish as…: only for an editable form that Pega can take (not a snapshot, an App page or a blocked library).
  const offered = useMemo(() => editable && !appPage ? alsoPublishOptions(contentNodes(design), 'form', { publishToPega: true }) : [], [editable, appPage, design]);
  const also = useAlsoPublish({ design, designId, colors, offered, from: { publishToPega: true }, records, designNames, look: options.look });
  const properties = useMemo(() => propertiesOf(design), [design]);
  const multi = also.extras.length > 0;
  const run = buildRun({ target: 'form', key, shape: targetShape('form', design, { publishToPega: true }) }, also.extras.map(extra => ({ target: extra.target, key: extra.key, shape: extra.shape })));
  const extraError = also.extras.find(extra => extra.error);
  const planned = [{ key, plan, target: 'form' as PublishTargetId }, ...also.extras.map(extra => ({ key: extra.key, plan: extra.plan, target: extra.target }))];
  const sheet = publishSheet({
    key, records, releaseFrom, releasedTo, plan,
    mode: options.mode, look: options.look ?? 'theme',
    extras: also.extras.map(extra => ({ key: extra.key, plan: extra.plan, target: extra.target })),
    extra: usedForLine?.confirm ? `used-for:${usedFor.usedFor}` : '',
    // An App page is blocked outright: no token, so no tick appears while it cannot be published anyway.
    blocked: appPage, releaseNote, editingName: nameEdited,
  });
  // After the release bump the new key has no record yet: show the change list and last published line against the
  // earlier release's record (worded "Changes since …"), without the earlier record's conflicts (a new release
  // replaces nothing, so it asks for no "replace anyway" tick).
  const pendingRelease = sheet.pendingRelease;
  const earlierPlan = useMemo(() => {
    const earlier = pendingRelease ? records[releaseFrom] : undefined;
    if (!earlier) return undefined;
    const next = publishPlan(earlier, { key: releaseFrom, designId, kind: 'form', selection: [design.root.id], whole: true, bindings, designNames });
    // Comparing another design's stored fields with this design's bindings is misleading: the last-published line
    // still names the other design.
    const changes = editable && earlier.designId === designId ? next.changes : null;
    return { conflicts: [], changes, needsConfirm: false, firstCompare: !!changes?.firstCompare };
  }, [pendingRelease, releaseFrom, records, designId, design.root.id, bindings, designNames, editable]);
  // Nothing about its regions changed since: Set up can use the version in Pega without publishing the next one.
  const inPega = pendingRelease ? releaseForSetup(records[releaseFrom], releaseFrom, designId, files['config.json'], design) : '';
  const notesRecord = pendingRelease ? records[releaseFrom] : record;
  const notesPlan = pendingRelease && earlierPlan ? earlierPlan : plan;
  const notesSince = pendingRelease ? releaseFrom : undefined;
  const confirm = useConfirm(sheet.token);
  // The release check could not answer for this key: the publish waits for Check again or an explicit Publish anyway
  // (the same tick as a confirm warning). Only where the release check applies (editable, standalone).
  const releaseProblem = editable && !asLibrary ? releaseProblems[key] ?? '' : '';
  const uncheckedConfirm = useConfirm(releaseProblem ? `release-unchecked:${key}` : '');
  // Check again only when a check can start for this key now (the problem line is cleared by the check itself as it
  // starts, so it never disappears without a check behind it); the tick is reset so a new failure asks again.
  const canRecheck = !!releaseProblem && !releaseChecking && releaseCheckKey({
    step, key, editable, serverSaved, helperReady: !HOSTED || helperPaired(), recorded: !!record, editingName: keyEdited, library: asLibrary,
    checked: releaseCheckedKeys.filter(item => item !== key), inFlight: '',
  }) === key;
  const retryReleaseCheck = () => {
    if (!canRecheck) return;
    uncheckedConfirm.set(false);
    setReleaseCheckedKeys(current => current.includes(key) ? current.filter(item => item !== key) : current);
  };
  const runProblem = run.duplicate.length ? `Two components in this publish have the same name (${run.duplicate.join(', ')}): give each its own component name.` : extraError ? `${targetLabel(extraError.target)} cannot be generated: ${extraError.error}` : '';
  // Until the release check answers, a record under this key may still become a new release: show no same-key switch
  // note that the bump would make untrue.
  const modeNote = releasePending ? '' : sheet.modeNote;
  const switchLookNote = releasePending ? '' : sheet.lookNote;
  const notes = [
    ...(modeNote ? [modeNote] : []),
    ...(switchLookNote ? [switchLookNote] : []),
    // Audit P7: Pega's own fields get the design's required-when / read-only-when / checks only through Set up.
    ...((options.mode || 'editable') === 'pega' && pegaFieldRulesNote(design) ? [pegaFieldRulesNote(design)] : []),
    ...(components.length > 1 ? ['Companion components (live data widgets, range/timeline fields) are published too; the warning and change list cover the main form only.'] : []),
  ];
  const connected = !!pegaSession()?.connected;
  const libraryVersion = settings.libraryVersion?.trim() || DEFAULT_LIBRARY_VERSION;
  const libraryProblem = !asLibrary ? '' : also.extras.length ? 'A library publish takes the form and its own components only: untick "Also publish as", or publish those as standalone components.'
    : /_branch/i.test(settings.rulesetName) ? 'A component library cannot go into a branch ruleset (Pega).' : libraryVersionProblem(libraryVersion);
  // releaseFrom/releasedTo are not cleared here: publishSheet uses them only while the key is still the bumped one, so a
  // manual name edit ignores them and typing the bumped key back restores them.
  const set = (patch: Partial<TemplateOptions>) => { setOptions(current => ({ ...current, ...patch })); if (patch.mode) rememberPublishMode(designId, patch.mode); if (!('mode' in patch) && !('columns' in patch) && !('look' in patch)) setEdited(true); };
  // Changing the name/organisation/library changes the key: hold the release check until the person leaves step 2.
  // The could-not-check line is kept per key: a rename shows the new key's own state (and typing the key back shows it again).
  const setKeyPart = (patch: Partial<TemplateOptions>) => { set(patch); setKeyEdited(true); };
  const setPublish = (patch: Partial<PublishSettings>) => setSettings(current => { const next = { ...current, ...patch }; writeStoredJson(STORAGE, next); return next; });

  async function publish() {
    const client = pegaSession();
    if (startWith) rememberPublishMode(designId, options.mode ?? startWith);
    if (!client?.connected) { openConnect(); return; }
    if (runProblem || releasePending || !uncheckedConfirm.ok) return;
    // Online the setup helper can be paired after this sheet was rendered: work out the check key afresh and run it
    // before anything is sent, so a paired helper never publishes over an existing release unchecked.
    const freshCheck = releaseCheckKey({
      step, key, editable, serverSaved, helperReady: !HOSTED || helperPaired(), recorded: !!record, editingName: keyEdited, library: asLibrary,
      checked: releaseCheckedKeys, inFlight: releaseChecking,
    });
    if (freshCheck) {
      // Busy while this check runs: Back, the name and the mode stay locked, so the publish it leads to is the one the
      // person clicked on step 3 (review r7: Back during this check published from step 2, unchecked or under the old key).
      setBusy(true);
      let checked = { key, unchecked: false };
      try { checked = await runReleaseCheck(freshCheck); } finally { setBusy(false); }
      // Pega could not be asked: stop here and ask (Check again, or tick Publish anyway), never publish in the same click.
      if (checked.unchecked) return;
      if (checked.key !== key) { setPublishAfterCheck(true); return; }
    }
    // This sheet is publishing the key: the record it writes must not trigger a release bump afterwards. A library publish
    // settles nothing for standalone (it never asks Pega which release a name has): switching to Standalone afterwards
    // must still run the release check (review 2026-12-21).
    // A snapshot is never release-checked either, so it settles nothing for an editable publish (review 2026-12-21).
    if (!asLibrary && editable) { markReleaseChecked(key); standalonePublished.current.add(key); }
    // A snapshot puts the name in Pega: a key checked as free before (a release bump's new name) is asked again before
    // an editable publish of it (release check leftover, 2026-12-21).
    if (!editable) setReleaseCheckedKeys(current => current.includes(key) ? current.filter(item => item !== key) : current);
    setBusy(true);
    setResult(null);
    // Checked once for the whole run: every component goes into the same ruleset version.
    const target = await checkPublishTarget(settings.rulesetName, settings.rulesetVersion);
    if (target) { setResult({ ok: [], failed: [target], published: [] }); setBusy(false); return; }
    const designName = designNames[designId] ?? design.name;
    if (asLibrary) { try { await publishLibraries(client, designName); } finally { setBusy(false); } return; }
    const where = { ruleset: settings.rulesetName, rulesetVersion: settings.rulesetVersion };
    const entries: RunEntry[] = run.items.map(item => {
      if (item.target === 'form') return {
        ...item, components,
        // A snapshot is recorded too (fieldsMode 'snapshot', no bindings), so a later editable publish of the same name
        // is release-checked (release check leftover, 2026-12-21); it still settles nothing (above).
        record: { designId, kind: 'form', designName, whole: true, selection: [], options: { organization: options.organization, library: options.library, name: options.name, label: options.label }, ...where, bindings: editable ? bindings : [], settings: settingsPrint(files['config.json'], options.mode === 'pega' ? design : undefined), ...(options.mode === 'pega' ? { fieldsMode: 'pega' as const } : options.mode === 'snapshot' ? { fieldsMode: 'snapshot' as const } : {}), ...lookRecord(options.look) },
      };
      const extra = also.extras.find(entry => entry.target === item.target)!;
      return {
        ...item, components: [{ componentKey: extra.key, files: extra.pkg!.files }],
        record: { designId, kind: extra.shape.kind, ...(extra.shape.variant ? { variant: extra.shape.variant } : {}), designName, whole: extra.shape.whole, selection: extra.shape.selection, options: { ...extra.options }, ...where, bindings: extra.bindings },
      };
    });
    // One progress panel for the whole run: it counts every component of every ticked kind.
    const span = { before: [] as string[], total: entries.reduce((sum, entry) => sum + entry.components.length, 0) };
    // Republish or first publish? Asked before anything is sent (read-only, at most 10 s; else this browser's record).
    const server0 = loadConfig().server;
    const askPega = server0 && (!HOSTED || helperPaired()) ? (HOSTED ? helperAuthoring(server0, loadConfig().appAlias) : localAuthoring(server0, loadConfig().appAlias)) : null;
    const known = publishRecords();
    const keysOfRun = entries.flatMap(entry => entry.components.map(component => component.componentKey));
    const within = <T,>(promise: Promise<T>, fallback: T) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const limit = new Promise<T>(resolve => { timer = setTimeout(() => resolve(fallback), 10_000); });
      return Promise.race([promise, limit]).finally(() => { if (timer) clearTimeout(timer); });
    };
    const before = await Promise.all(keysOfRun.map(async componentKey => [componentKey, await within(existedBefore(askPega, componentKey, !!known[componentKey]), !!known[componentKey])] as const));
    let check: { shown: RunOutcome; keys: string[] } | null = null;
    try {
      { const held = publishBlock(design, { linkedToStep: isStepRedesign(designId) }) || (options.mode === 'pega' ? displayAsClash(design) : ''); if (held) { setResult({ ok: [], failed: [held], published: [] }); return; } }
      await savedForPublish(design, designId);
      // The recipe each component was built with (review F7: the online publisher rebuilds it from the saved design).
      const recipeOf = (entry: RunEntry, componentKey: string): PublishRecipe | undefined => {
        if (entry.target === 'form') return componentKey === key ? { kind: 'form', options } : undefined;
        const extra = also.extras.find(item => item.target === entry.target);
        return extra ? { kind: 'target', target: extra.target, ids: dxSelectionFor(extra.shape, design), options: { ...extra.options, look: options.look } } : undefined;
      };
      const outcome = await runSequential(entries, async entry => {
        await publishEntry(entry, component => client.publishComponent({ ...component, ...settings, itemId: ownCodeItem(design, designId), recipe: recipeOf(entry, component.componentKey) }), span);
        span.before.push(...entry.components.map(component => component.componentKey));
      },
        // Recorded as each one completes, so a failing extra never loses the main form's record.
        entry => { if (entry.record) recordPublish(entry.key, entry.target === 'form' && options.mode !== 'snapshot' ? { ...entry.record, ...keepEvidence(entry.key) } : entry.record, client.server); });
      setRecords(publishRecords());
      // Pega just took these: an earlier "not there" no longer holds.
      setSeenInPega(seen => ({ ...seen, ...Object.fromEntries(outcome.published.filter(entry => seen[entry.key] === 'no').map(entry => [entry.key, 'yes' as const])) }));
      const ok = outcome.published.map(entry => entry.target === 'form'
        ? `${entry.key} (Form template): ${options.mode === 'snapshot' ? 'canvas is display-only.' : options.mode === 'pega' ? 'in App Studio, select the template, then add each field in its region (Add → Fields) and set it with the gear, or run Set up in Pega (step 4). Other components keep their template settings.' : 'in App Studio, select the template and configure its field property bindings and data-page settings. Supported controls render directly; no need to add them again. Properties and data pages are not created automatically.'}`
        : resultText(entry.target, entry.key));
      if (ok.length) ok.unshift(`Published to ${settings.rulesetName} ${settings.rulesetVersion}:`);
      // Proven live 2026-12-03 (26.1.1): Pega's loader puts the application rule's update time in a component's address
      // (constellation-core-web.js: pxApplication.pxUpdateDateTime as ?v=) and serves it with max-age 7 days; saving the
      // application rule changed the stamp and the portal loaded components under the new one.
      const republished = before.filter(([componentKey, existed]) => existed && outcome.published.some(entry => entry.components.some(component => component.componentKey === componentKey))).map(([componentKey]) => componentKey);
      const note = republishNote(republished);
      if (ok.length && note) ok.push(note);
      const failed = outcome.failed ? [
        `Failed ${outcome.failed.key} (${targetLabel(outcome.failed.target)}): ${outcome.failed.message}`,
        ...(outcome.notTried.length ? [`Not tried: ${outcome.notTried.map(entry => `${entry.key} (${targetLabel(entry.target)})`).join(', ')}. Publication is not transactional; publish again to complete the rest.`] : []),
      ] : [];
      const shown = { ok, failed, published: outcome.published.map(entry => entry.key) };
      setResult(shown);
      check = { shown, keys: outcome.published.map(entry => entry.key) };
    } finally { setBusy(false); }
    // Everything is published: this check may wait for a sign-in to Pega's tool, and must not hold Continue back. Another
    // publish can start meanwhile, so nothing below touches "busy", and only the latest check clears its note.
    if (check?.keys.length) {
      const { shown, keys } = check, turn = ++checkTurn.current;
      // "Component Not Found" check (src/pega-registration.ts): can the application see what was just published? Asked
      // through Pega's authoring tool (local studio; online when the setup helper is paired); skipped quietly otherwise.
      // The same check runs after Export as DX component and a flow's publish (src/publish-target.ts checkPublished).
      setLooking(true);
      const found = await checkPublished(keys, settings).finally(() => { if (turn === checkTurn.current) setLooking(false); });
      // Only on the answer it belongs to: another publish may have started meanwhile.
      if (found && (found.ok.length || found.problems.length)) setResult(current => current === shown ? { ...current, ok: [...current.ok, ...found.ok], failed: [...current.failed, ...found.problems] } : current);
    }
  }
  /** Library mode: every library this form's components go into, each with every component it already holds, built
   *  together and published as one version (src/library-publish.ts; Pega replaces the whole version). */
  async function publishLibraries(client: NonNullable<ReturnType<typeof pegaSession>>, designName: string) {
    if (libraryProblem) { setResult({ ok: [], failed: [libraryProblem], published: [] }); return; }
    const server = client.server;
    let inPega: Awaited<ReturnType<typeof client.listLibraries>>['libraries'];
    // Pega lists the libraries of the sign-in's application (the token's app_name, as DXCB 26.1.12 list-pub does), which is
    // the operator's default application and may not be the app the studio is connected to: the result names it.
    let listedFor = '';
    try { ({ libraries: inPega, application: listedFor } = await client.listLibraries({ rulesetName: settings.rulesetName, rulesetVersion: settings.rulesetVersion })); }
    catch (error) { setResult({ ok: [], failed: [`${error instanceof Error ? error.message : String(error)} Nothing was sent.`], published: [] }); return; }
    const records = publishRecords();
    // Any ruleset: a library overrides standalone components of the same name wherever they sit in the application stack.
    const standaloneKeys = Object.entries(records).filter(([, record]) => !record.library).map(([componentKey]) => componentKey);
    const { plans, problems } = planLibraries({
      server, ruleset: settings.rulesetName, rulesetVersion: settings.rulesetVersion, version: libraryVersion,
      designId, designName, options, key, components, records: libraryRecords(), standaloneKeys, loadDesign: loadStoredDesign, inPega,
    });
    if (problems.length) { setResult({ ok: [], failed: problems, published: [] }); return; }
    // Standalone components Pega holds under a library's name, from any browser (Pega's authoring tool, local studio).
    const notes: string[] = [];
    for (const plan of plans) {
      const checked = await pegaStandaloneCheck(localAuthoring(server, loadConfig().appAlias), plan.libraryName, inPega, loadConfig().appAlias);
      if (checked.problem) { setResult({ ok: [], failed: [checked.problem], published: [] }); return; }
      if (checked.note) notes.push(checked.note);
    }
    { const held = publishBlock(design, { linkedToStep: isStepRedesign(designId) }) || (options.mode === 'pega' ? displayAsClash(design) : ''); if (held) { setResult({ ok: [], failed: [held], published: [] }); return; } }
    await savedForPublish(design, designId);
    const ok: string[] = [];
    const failed: string[] = [];
    for (const plan of plans) {
      try {
        const published = await client.publishLibrary({ libraryName: plan.libraryName, version: plan.version, components: plan.components, rulesetName: settings.rulesetName, rulesetVersion: settings.rulesetVersion });
        const listed = Array.isArray(published.readBack) ? (published.readBack as Array<{ components?: string[] }>).flatMap(library => library.components ?? []) : [];
        const missing = plan.components.map(component => component.componentKey).filter(componentKey => !listed.includes(componentKey));
        saveLibraryRecord({ server, ruleset: settings.rulesetName, rulesetVersion: settings.rulesetVersion, libraryName: plan.libraryName, version: plan.version, members: plan.members, at: Date.now() });
        const others = Object.values(plan.members).filter(member => member.designId !== designId).map(member => `"${member.designName}"`);
        ok.push(`Library ${plan.libraryName} ${plan.version}: ${plan.components.map(component => component.componentKey).join(', ')}.${others.length ? ` Rebuilt from their saved designs on this device: ${others.join(', ')}.` : ''} ${missing.length ? `Pega's list does not show ${missing.join(', ')} yet: check the library in Infinity Studio.` : 'Read back from Pega: all listed.'}`);
        if (published.gone.length) { failed.push(`Pega no longer lists ${published.gone.join(', ')} after this publish: check Component Library in Infinity Studio. The studio stopped here.`); break; }
      } catch (error) {
        failed.push(`Library ${plan.libraryName}: ${error instanceof Error ? error.message : String(error)}`);
        break;
      }
    }
    if (!failed.length) {
      const where = { ruleset: settings.rulesetName, rulesetVersion: settings.rulesetVersion };
      recordPublish(key, { designId, kind: 'form', designName, whole: true, selection: [], options: { organization: options.organization, library: options.library, name: options.name, label: options.label }, ...where, bindings, settings: settingsPrint(files['config.json'], options.mode === 'pega' ? design : undefined), ...keepEvidence(key), ...(options.mode === 'pega' ? { fieldsMode: 'pega' as const } : {}), ...lookRecord(options.look), library: { name: libraryOf(key), version: libraryVersion } }, server);
      // Records read fresh (another tab may have published a member standalone meanwhile). Members rebuilt from their saved designs: refresh their marks (fresh
      // build stamp), or the next publish into this library would take them for standalone components and refuse.
      for (const [memberKey, record] of rebuiltMemberRecords(plans, publishRecords(), key)) recordPublish(memberKey, record, server);
      setRecords(publishRecords());
      ok.unshift(`Published to ${settings.rulesetName} ${settings.rulesetVersion} as a Pega component library:`);
      if (listedFor) ok.push(libraryListNote(listedFor));
      ok.push(...notes);
      ok.push(LIBRARY_NEXT_STEPS);
    }
    setResult({ ok, failed, published: failed.length ? [] : [key] });
  }
  /** Publishes one run item (the main form with its companions, or one extra) with the progress panel. A failing
   * companion is named in the message, with the companions already published. */
  async function publishEntry(entry: RunEntry, send: (component: PublishComponent) => Promise<unknown>, span?: { before: string[]; total: number }) {
    try { await progress.start(entry.components, send, span); }
    catch (error) {
      const done = (error as { published?: string[] }).published ?? [];
      const failedKey = entry.components[done.length]?.componentKey;
      const message = error instanceof Error ? error.message : String(error);
      if (failedKey && failedKey !== entry.key) throw new Error(`companion ${failedKey} failed: ${message}${done.length ? ` (already published: ${done.join(', ')})` : ''}`);
      throw new Error(`${message}${done.length ? ` (companions already published: ${done.join(', ')})` : ''}`);
    }
  }
  /** The test of exactly this design goes with the release; an older one does not. */
  function keepEvidence(released: string): { tested?: PublishRecord['tested'] } {
    const evidence = latestEvidence(designId);
    if (!evidence || evidence.print !== evidencePrint(design)) return {};
    void saveReport(released, evidence).catch(() => undefined);
    return { tested: { at: evidence.at, problems: evidenceProblems(evidence) } };
  }
  function download() {
    // One folder per component key: the form, its companions and every ticked extra.
    const all: PublishComponent[] = [...components, ...also.extras.filter(extra => extra.pkg).map(extra => ({ componentKey: extra.key, files: extra.pkg!.files }))];
    const zip = zipSync(Object.fromEntries(all.map(component => [
      component.componentKey, Object.fromEntries(Object.entries(component.files).map(([name, text]) => [name, strToU8(text)])),
    ])));
    const url = URL.createObjectURL(new Blob([new Uint8Array(zip)], { type: 'application/zip' }));
    Object.assign(document.createElement('a'), { href: url, download: `${key}.zip` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Set up is a step of its own; a display-only picture has nothing to set up.
  const withSetup = options.mode !== 'snapshot';
  const STEPS = ['Checks', 'What goes in', 'Review and publish', withSetup ? 'Set up' : 'Done'] as const;
  const releaseProblemBlock = releaseProblem ? <div className="publish-notes">
    <p className="field-help publish-block" role="alert">{releaseProblem} Check again, or tick Publish under this name without the check.</p>
    <p className="field-help"><button type="button" className="button secondary small" disabled={busy || releasePending || !canRecheck} title="Asks Pega again which release it has. Changes nothing." onClick={retryReleaseCheck}>Check again</button></p>
    <label className="check-label gate-override"><input type="checkbox" disabled={busy} checked={uncheckedConfirm.checked} onChange={event => uncheckedConfirm.set(event.target.checked)} /> Publish under this name without the check</label>
  </div> : null;
  const published = !!result?.published.includes(key);
  // The form Set up may place ('' = publish first): its record holds exactly today's regions and settings, it went to the
  // server connected now, and Pega did not just answer that it is missing. Published in this sheet is no exception:
  // the design or the mode may have changed since.
  // Whether Pega holds it and the application can use it is asked again by Set up itself, right before it writes.
  const here = recordsByServer(records, currentServer()).here;
  const usable = (name: string, from = here) => name && from[name] && (from[name].fieldsMode === 'pega') === (options.mode === 'pega') ? releaseForSetup(from[name], name, designId, files['config.json'], design) : '';
  const sameSettings = (inPega && usable(inPega)) || usable(key);
  const justPublished = !!sameSettings && !!result?.published.includes(sameSettings);
  const setupKey = !releasePending && (justPublished || seenInPega[sameSettings] !== 'no') ? sameSettings : '';
  const known = key in records ? key : releaseFrom in records ? releaseFrom : '';
  const setupNote = !setupKey
    ? releasePending ? '' : published ? 'The design, its settings or the Pega connection changed after this publish. Publish again before you set it up.'
      : seenInPega[sameSettings] === 'no' ? `${sameSettings} is no longer in this Pega. Publish it again before you set it up.`
        : known ? `${known} was published with other settings, to another server, or before the studio noted both. Publish once more before you set it up.` : ''
    : asLibrary ? 'Pega clears the ticks in the Component Library on every publish: tick this component there first (and its Fields library, if it has one).'
      : justPublished ? ''
        : seenInPega[setupKey] === 'yes' ? `Set up uses ${setupKey}, already in Pega. Changed something? Publish it first.`
          : seenInPega[setupKey] === 'stack' ? `${setupKey} is in Pega, but your application cannot use it yet: add its ruleset to the application first.`
            : seenInPega[setupKey] === 'unknown' ? `Set up uses ${setupKey}, published from this browser. Pega gave no clear answer whether it is still there; the preview asks again.`
              : `Set up uses ${setupKey}, published from this browser. The preview asks Pega whether it is still there.`;
  // The bump note stays true in every mode: a snapshot has no Set up, and once the bumped name received a snapshot
  // in this sheet, publishing again writes over that same name rather than a new address.
  const releaseText = !sheet.releaseNote ? '' : published
    ? `${releasedTo} was published in this sheet; publishing again writes over the same name (Pega lets browsers keep a component for 7 days at the same address).`
    : options.mode === 'snapshot'
      ? `${releaseFrom} is already in Pega, so this publishes as ${releasedTo}: a new address every open portal loads at once (Pega lets browsers keep a component for 7 days at the same address). A snapshot is display-only: choose the new name in App Studio.`
      : sheet.releaseNote;
  const stepBar = <ol className="sheet-steps" aria-label="Publish steps">{STEPS.map((label, index) => <li key={label} className={index + 1 === step ? 'current' : index + 1 < step && (index !== 2 || published) ? 'done' : ''} aria-current={index + 1 === step ? 'step' : undefined}><span>{index + 1}</span>{label}</li>)}</ol>;
  // One footer per step, pinned to the bottom of the dialog: Back on the left, the step's one main button on the right.
  const footer = (actions?: ReactNode, working = false) => <div className="sheet-nav">
    {step > 1 && <button type="button" className="button ghost sheet-back" disabled={busy || working} onClick={() => setStep(step - 1)}>Back</button>}
    {actions}
  </div>;
  const nav = (next?: { label: string; disabled?: boolean; title?: string }) => footer(next && <button type="button" className="button primary" disabled={next.disabled} title={next.title} onClick={() => { if (step === 2) setKeyEdited(false); setStep(step + 1); }}>{next.label}</button>);
  return <div className="pega-connect publish-template publish-sheet">
    {stepBar}
    {step === 1 && <>
      {pegaSections > 0 && !appPage && withSetup && <p className="field-help">This design has {pegaSections} section{pegaSections === 1 ? '' : 's'} set to be Pega's own group{pegaSections === 1 ? '' : 's'}. To keep Pega's own form and only group its fields, no template is needed: <button type="button" className="button secondary small" onClick={() => { setSetupFirst(true); setStep(4); }}>Go to Set up in Pega</button></p>}
      <ChecksGate issues={issues} override={override} setOverride={setOverride} onReview={onReview} onFixAll={onFixAll} all />
      {!appPage && <EvidencePanel design={design} designId={designId} colors={colors} dark={!!themes.find(theme => theme.id === design.theme.theme)?.dark} />}
      {libraryBlock && <p className="field-help publish-block" role="alert">{libraryBlock}</p>}
      {appPage && libraryBlock !== SHELL_BLOCK && <p className="field-help publish-block" role="alert">{APP_PAGE_BLOCK}{usedFor.inferred ? ` (${usedFor.reason}.)` : ''}</p>}
      {nav({ label: 'Continue', disabled: gateBlocks(issues, override) || !!libraryBlock || appPage, title: gateBlocks(issues, override) ? 'A must-fix holds this: fix it, or tick Publish anyway' : undefined })}
    </>}
    {step === 4 && published && <section className="pega-group sheet-done">
      <div className="sheet-done-head"><h3><span className={`done-star${result?.failed.length ? ' part' : ''}`} aria-hidden="true" />{!result?.failed.length ? 'Published to Pega' : result.failed.some(line => /^(Failed|Not tried)/.test(line)) ? 'Only part of this was published' : 'Published, with something to look at'}</h3>
        {onRunInPega && <button type="button" className="button secondary small" title="Opens the runner and starts a real case in Pega with this design" onClick={onRunInPega}>Run in Pega</button>}</div>
      <p className="field-help"><code>{key}</code>{result && result.published.length > 1 ? ` and ${result.published.length - 1} more` : ''}. Choose it in App Studio{withSetup ? ', or set it up on a step below' : ''}.</p>
      {/* Open by itself when it holds something to act on. */}
      {result && <Fold openWhen={result.failed.length > 0 || result.ok.some(line => /^Republished|application rule/.test(line))} summary={result.failed.length ? 'What happened' : 'What Pega accepted'}><RunResultView result={result} busy={busy} /></Fold>}
      {lookingNote}
    </section>}
    {step === 4 && releasePending && <p className="field-help" role="status"><Loader2 size={13} className="spin" /> Checking which release of this template Pega already has…</p>}
    {step === 4 && withSetup && setupNote && <p className="field-help" role="note">{setupNote}{releaseProblem && !published && <> <button type="button" className="button secondary small" disabled={busy || releasePending || !canRecheck} title="Asks Pega again which release it has. Changes nothing." onClick={retryReleaseCheck}>Check again</button></>}</p>}
    {step === 4 && !withSetup && !published && <p className="field-help">Nothing was published yet. Go back to Review and publish.</p>}
    {step === 4 && withSetup && <PegaSetup design={design} designId={designId} componentKey={setupKey || key} config={files['config.json']} published={!!setupKey} publishedTo={setupKey ? { ruleset: here[setupKey]?.ruleset, rulesetVersion: here[setupKey]?.rulesetVersion, beside: options.mode === 'pega' ? displayAsSettings(design, key, components) : undefined } : undefined} stillUsable={() => !!usable(setupKey, recordsByServer(publishRecords(), currentServer()).here)} sectionsOnly={setupFirst} issues={issues}
      footer={(actions, working) => footer(<>{actions}{onClose && published && <button type="button" className="button ghost sheet-close" disabled={working} onClick={onClose}>Close</button>}</>, working)} />}
    {step === 4 && !withSetup && footer(onClose && <button type="button" className="button primary" onClick={onClose}>Close</button>)}
    {step === 2 && <section className="pega-group"><div className="pega-group-head"><h3>Template</h3><span>How it appears in App Studio</span></div>
      <p className="field-help publishes-as" title={decision.reason}>Publishes as a <b>Form template</b>: {MODE_SUMMARY[options.mode || 'editable']}</p>
      <PublishLevels design={design} context={{ fieldsMode: options.mode || 'editable' }} components={components.length + also.extras.length} />
      <div className="field-row">
        <label className="field-label">Publishing mode<select disabled={busy} value={options.mode || 'editable'} onChange={event => set({ mode: event.target.value === 'snapshot' ? 'snapshot' : event.target.value === 'pega' ? 'pega' : 'editable' })}><option value="pega">Pega fields, set up with Pega's gear (recommended)</option><option value="editable">Fields drawn by the template (template settings)</option><option value="snapshot">Display-only canvas snapshot</option></select></label>
        <label className="field-label">Look in Pega<select disabled={busy} value={options.look ?? 'theme'} onChange={event => set({ look: event.target.value === 'theme' ? 'theme' : 'design' })}><option value="theme">Follow the app's Pega theme (recommended)</option><option value="design">Keep the design's own colours</option></select></label>
        {options.mode === 'snapshot' && <label className="field-label">Default columns<select value={options.columns} onChange={event => set({ columns: Number(event.target.value) })}>{[1, 2, 3].map(count => <option key={count} value={count}>{count}</option>)}</select></label>}
      </div>
      <p className="field-help pt-look">{options.look === 'theme'
        ? <>Uses the application's colours, corners and font. To bring yours: <b>Look → Kit → Use in Pega</b>.{gaps.length > 0 && <> Kept as designed (a Pega theme has no setting for them): {gaps.join(', ')}.</>}</>
        : <>Looks the same in any app; does not follow the app's theme.{readableLines.length > 0 && <> Adjusted for readability in Pega's light and dark mode (Look → Colours to keep one as designed):</>}</>}</p>
      {options.look === 'design' && readableLines.length > 0 && <ul className="field-help pt-readable">{readableLines.map(line => <li key={line}>{line}</li>)}</ul>}
      {options.look === 'design' && readableOn && readableLines.length > 0 && onDesign && <p className="field-help"><button type="button" className="link-button" disabled={busy} onClick={() => setReadable(false)}>Publish as designed instead</button></p>}
      {options.look === 'design' && riskLines.length > 0 && <div className="pt-legibility" role="note">
        <p><b>Check Pega's light and dark mode.</b> {riskLines.length === 1 ? 'One colour' : `${riskLines.length} colours`} may be hard to read there:</p>
        <ul>{riskLines.map(line => <li key={line}>{line}</li>)}</ul>
        <p>They are published as designed. After publishing, open the step in the portal in both modes (theme menu in Pega's header) and check it still reads, or let the studio pick the nearest readable shades.</p>
        {onDesign && <button type="button" className="button secondary" disabled={busy} title="Changes colours that are hard to read. You can go back to your own." onClick={() => setReadable(true)}>Make it readable for me</button>}
      </div>}
      <div className="pt-name">
        <span>Name in Pega <code>{key}</code>, shown in App Studio as <b>{options.label || key}</b></span>
        <button type="button" className="link-button" aria-expanded={names || run.duplicate.length > 0} onClick={() => setNames(open => !open)}>{names || run.duplicate.length > 0 ? 'Done' : 'Change'}</button>
      </div>
      {(names || run.duplicate.length > 0) && <div className="field-row">
        <label className="field-label">Organisation<input value={options.organization} onChange={event => setKeyPart({ organization: event.target.value })} /></label>
        <label className="field-label">Library<input value={options.library} onChange={event => setKeyPart({ library: event.target.value })} /></label>
        <label className="field-label">Component name<input value={options.name} onChange={event => setKeyPart({ name: event.target.value })} /></label>
        <label className="field-label">Label in App Studio<input value={options.label} onChange={event => set({ label: event.target.value })} /></label>
      </div>}
      {options.mode !== 'snapshot' && <details className="pt-details">
        <summary>{`What gets published: ${fields.length} field${fields.length === 1 ? '' : 's'}, ${components.length} component${components.length === 1 ? '' : 's'}`}</summary>
        <div className="field-help">
        <ul>{regions.map(region => <li key={region.name}>{region.label} <small>({options.mode === 'pega' && pegaFieldKinds.has(region.kind) && !templateDrawn.has(region.nodeId) ? "Pega's field: add it here and set it with the gear" : options.mode === 'pega' && displayAsFieldKinds.has(region.kind) && region.property ? `Pega's field shown with the ${region.kind} below: add it here and choose it under Display as in the gear` : embeddedFieldKinds.has(region.kind) ? `${region.kind}: drawn by the template; a Pega field in its region replaces it (optional)` : dataSlotKinds.has(region.kind) ? `${region.kind}: drawn as designed; Pega content in its region replaces it (optional)` : region.kind === 'fileupload' && !region.property ? `${region.kind}: uploads to the case; Pega content in its region replaces it (optional)` : region.kind === 'multiselect' || region.kind === 'checkboxgroup' ? `${region.kind}: place Pega's list Data Reference here (Mode Multi-select, Display as ${region.kind === 'multiselect' ? 'Combobox' : 'Checkbox group'})` : region.kind === 'richtext' ? 'rich text: place the property with Rich text editor here' : region.kind === 'userref' ? 'user reference: place the User reference property here' : region.kind === 'location' ? 'location: place the Location property here' : region.kind === 'reference' ? "reference: place the single Data reference here (Pega's own picker)" : `${region.kind}: native content required`})</small></li>)}</ul>
        {timelines.length > 0 && <p>Built-in timelines: {timelines.map(node => node.text || node.name).join(', ')}. Configure each list data page, JSON parameters and event property mappings in the Pega template settings.</p>}
        {gauges.length > 0 && <p>Built-in speedometers: {gauges.map(node => node.text || node.name).join(', ')}. Select each numeric case property in the template settings. Gauges are read-only; sample readings are never saved to Pega.</p>}
        {components.length > 1 && <p>Companion components: {components.slice(0, -1).map(component => component.componentKey).join(', ')}</p>}
        {options.mode === 'pega'
          ? <p>Each field has its own region, named after it (for example "Servings (.Servings)"). In App Studio add the field there (Add → Fields) and set it with its gear: label, required, visibility, Display as. The template draws it in the designed place, in the design's look. Components Pega has no field for keep their template settings. Fields already in the view stay in "Additional fields". Take a copy of the view before changing templates. Free layouts stack on narrow screens.</p>
          : <p>Existing fields in a named region take precedence as native overrides; empty override regions show the designed control. Additional fields are preserved. A field whose property does not exist in Pega makes Pega refuse the step once someone types in it; give every field a real property. Take a copy of the view before changing templates. Free layouts stack on narrow screens.</p>}
        <p>Case properties, data pages and views are not created here: add them in Pega, or tick them under Set up in Pega (step 4).</p>
        </div>
      </details>}
      {options.mode !== 'snapshot' && fields.length > 0 && <TestLocators design={design} mode={options.mode === 'pega' ? 'pega' : 'editable'} />}
      {releasePending && <p className="field-help" role="status"><Loader2 size={13} className="spin" /> Checking which release of this template Pega already has…</p>}
      {nameEdited && <p className="field-help" role="status">Name changed: checked with Pega when you continue.</p>}
      {releaseText && <p className="field-help" role="status">{releaseText}</p>}
      {releaseProblemBlock}
      <PublishNotes componentKey={key} record={notesRecord} plan={notesPlan} designNames={designNames} mismatch={mismatch} notes={notes} confirm={multi ? undefined : confirm} disabled={busy} edited={edited} properties={properties} since={notesSince} checking={releasePending} editing={nameEdited} />
      <AlsoPublish state={also} designNames={designNames} properties={properties} disabled={busy} />
      {multi && !releasePending && <RunConfirm items={planned} confirm={confirm} disabled={busy} />}
      {runProblem && <p className="field-help publish-block" role="alert">{runProblem}</p>}
      {options.mode === 'snapshot' && <p className="field-help">Snapshot controls are disabled sample content, not Pega-bound fields. Native fields added in App Studio render below the snapshot.</p>}
    </section>}
    {step === 2 && usedFor.usedFor === 'step' && editable && <p className="field-help">At publish, a field without a Pega property is an error for a step form: it blocks publishing unless you tick Publish anyway.</p>}
    {step === 2 && nav({ label: 'Continue' })}
    {step === 3 && <section className="pega-group"><div className="pega-group-head"><h3>Publish</h3><span>Ruleset that receives the component</span><HelpTip id="publish-ruleset" label="Which ruleset?" width={300} height={130}>The version must already exist, be unlocked and be in your application. It goes in with your Connect to Pega sign-in.</HelpTip></div>
      {releasePending && <p className="field-help" role="status"><Loader2 size={13} className="spin" /> Checking which release of this template Pega already has…</p>}
      {releaseText && <p className="field-help" role="status">{releaseText}</p>}
      {releaseProblemBlock}
      {modeNote && <p className="field-help">{modeNote}</p>}
      {switchLookNote && <p className="field-help">{switchLookNote}</p>}
      {/* The warnings, change list and confirm tick stay on step 3 too: after the release bump a tick may be due
          again (the token changed) and Publish cannot wait for a tick that is only on step 2. */}
      <PublishNotes componentKey={key} record={notesRecord} plan={notesPlan} designNames={designNames} mismatch={usedForLine?.confirm ? mismatch : null} notes={[]} confirm={multi ? undefined : confirm} disabled={busy} edited={edited} properties={properties} since={notesSince} checking={releasePending} />
      {multi && !releasePending && <RunConfirm items={planned} confirm={confirm} disabled={busy} />}
      <div className="field-row">
        <label className="field-label">Ruleset<input value={settings.rulesetName} disabled={busy} placeholder="e.g. DisputesUI" onChange={event => setPublish({ rulesetName: event.target.value.trim() })} /></label>
        <label className="field-label">Ruleset version<input value={settings.rulesetVersion} disabled={busy} placeholder="01-01-01" onChange={event => setPublish({ rulesetVersion: event.target.value.trim() })} /></label>
      </div>
      <Fold className="publish-more" openWhen={asLibrary || settings.devBuild} summary={`More options${asLibrary ? ': component library' : ''}${settings.devBuild && !asLibrary ? ': development build' : ''}`}>
      {libraryOffered && <fieldset className="field-group publish-packaging">
        <legend className="field-label">Package as</legend>
        <label className="check-label"><input type="radio" name="publish-packaging" checked={!asLibrary} disabled={busy} onChange={() => setPublish({ packaging: 'standalone' })} /> Standalone components (one rule each)</label>
        <label className="check-label"><input type="radio" name="publish-packaging" checked={asLibrary} disabled={busy} onChange={() => setPublish({ packaging: 'library' })} /> Pega component library (Pega's recommended way: shared code, one version)</label>
        {asLibrary && <>
          <label className="field-label">Library version<input value={settings.libraryVersion ?? DEFAULT_LIBRARY_VERSION} disabled={busy} placeholder={DEFAULT_LIBRARY_VERSION} onChange={event => setPublish({ libraryVersion: event.target.value.trim() })} /></label>
          <p className="field-help">Goes into {[...new Set(components.map(component => libraryOf(component.componentKey)))].join(' and ')}. Pega replaces the whole library version, so the studio first reads what Pega holds and sends it all again: other designs in it are rebuilt from their saved versions on this device, and a publish that would remove anything Pega lists is refused. Not into a branch ruleset. Then tick the components in Component Library (App → Records → User Interface) and save.</p>
          {libraryProblem && <p className="field-help publish-block" role="alert">{libraryProblem}</p>}
        </>}
      </fieldset>}
      <label className="check-label"><input type="checkbox" checked={settings.devBuild} disabled={busy || asLibrary} onChange={event => setPublish({ devBuild: event.target.checked })} /> Development build (unminified, easier to debug)</label>
      <p><button type="button" className="button ghost small" disabled={busy} title="Saves the component's code on this computer. Sends nothing to Pega." onClick={download}><Download size={13} />Download DX source</button></p>
      </Fold>
      {progress.run && <PublishProgress run={progress.run} />}
      {result && <RunResultView result={result} busy={busy} />}
      {lookingNote}
    </section>}
    {step === 3 && footer(<>
      {withSetup && !published && <button type="button" className="button secondary" disabled={busy || releasePending} title="Go to Set up without publishing" onClick={() => setStep(4)}>Skip to Set up</button>}
      <button className={`button ${published && !result?.failed.length ? 'secondary' : 'primary'}`} title={releasePending ? 'Checking which release Pega already has' : !uncheckedConfirm.ok ? 'Pega could not be asked which release it has: check again, or tick Publish under this name without the check' : appPage ? APP_PAGE_BLOCK : blocked ? 'Fix the guideline errors first, or tick Publish anyway' : runProblem || (!confirm.ok ? 'Read the warning above and tick to confirm' : undefined)} disabled={releasePending || blocked || busy || !!runProblem || !!libraryProblem || !confirm.ok || !uncheckedConfirm.ok || (connected && (!settings.rulesetName || !settings.rulesetVersion))} onClick={() => void publish()}>{busy ? <Loader2 size={15} className="spin" /> : <Upload size={15} />}{connected ? 'Publish to Pega' : 'Connect to Pega first'}</button>
      {published && <button type="button" className={`button ${result?.failed.length ? 'secondary' : 'primary'}`} disabled={busy} onClick={() => setStep(4)}>Continue</button>}
    </>)}
  </div>;
}
