import { loadConfig } from './PegaConnect';
import { publishBlock, unapprovedCodeQuestion, ownCodeItem } from './component-library';
import { isStepRedesign } from './flow';
import { savedForPublish } from './publish-save';
import type { PublishRecipe } from './publish-recipe';
import { useMemo, useState } from 'react';
import { Download, Loader2, Upload } from 'lucide-react';
import { strToU8, zipSync } from 'fflate';
import { checkPublishTarget, checkPublished } from './publish-target';
import { pegaSession } from './PegaConnect';
import { PublishProgress, usePublishRun } from './PublishProgress';
import { ChecksGate, gateBlocks } from './ChecksPanel';
import type { Issue } from './guidelines';
import { dxKey, dxSelection, dxStandardFiles, exportDxComponent, ownFieldOf } from './pega-dx';
import { PlaceField } from './PlaceField';
import {
  WIDGET_REGION_NOTE, alsoPublishOptions, bindingsOf, buildRun, kindLabel, propertiesOf, publishAs, publishPlan, resultText, runConfirmKey, runSequential,
  dxSelectionFor, suggestName, targetLabel, targetShape, usedForMismatch, startLook, lookRecord, lookSwitchNote } from './publish-kinds';
import type { PublishRecord, PublishTargetId, RunItem, UsedForInfo } from './publish-kinds';
import { listDesigns, publishRecords, recordPublish } from './store';
import { recordsByServer } from './publish-servers';
import { PublishLevels } from './PartLevel';
import { PublishNotes, PublishesAs, RunConfirm, RunResultView, useConfirm } from './PublishNotes';
import type { RunOutcome } from './PublishNotes';
import { AlsoPublish, useAlsoPublish } from './AlsoPublish';
import type { DxOptions, DxPackage } from './pega-dx';
import type { Design } from './studio';
import { writeStoredJson } from './storage';

// Shared with PublishTemplate: the same ruleset receives templates and DX components.
const STORAGE = 'constellation-studio.publish';
interface PublishSettings { rulesetName: string; rulesetVersion: string; devBuild: boolean }
function loadSettings(): PublishSettings {
  try { return { rulesetName: '', rulesetVersion: '01-01-01', devBuild: false, ...JSON.parse(localStorage.getItem(STORAGE) ?? '{}') }; }
  catch { return { rulesetName: '', rulesetVersion: '01-01-01', devBuild: false }; }
}

/** Exports the current selection as a Pega-standard DX component (download or publish to Pega). */
export function DxExport({ design, designId, usedFor, colors, ids, openConnect, issues, onReview, onFixAll, notify = () => undefined }: { design: Design; designId: string; usedFor: UsedForInfo; colors: Record<string, string>; ids: string[]; openConnect: () => void; issues: Issue[]; onReview: () => void; notify?: (text: string, error?: boolean) => void; onFixAll: () => void }) {
  const [override, setOverride] = useState(false);
  // Your own components: drafts never go into Pega, and only the owner or a Publisher publishes them (not overridable).
  const libraryBlock = publishBlock(design, { linkedToStep: isStepRedesign(designId) });
  const blocked = gateBlocks(issues, override) || !!libraryBlock;
  const nodes = useMemo(() => dxSelection(design, ids), [design, ids]);
  const decision = useMemo(() => nodes.length ? publishAs(nodes, { design }) : null, [nodes, design]);
  const ownField = useMemo(() => ownFieldOf(design, nodes), [design, nodes]);
  // The Pega type a Field was published for: placed later only while it still has it.
  const fieldPrint = ownField ? `type:${ownField.setting.pegaType}` : '';
  const [records, setRecords] = useState(publishRecords);
  // New publishes get the kind in the name (Studio_Fields_…, Studio_Widgets_…); a selection published before keeps its last name.
  const [options, setOptions] = useState<DxOptions>(() => {
    const named = suggestName(decision?.kind ?? 'widget', design, designId, ids, records);
    // Templates: a new one follows the app's Pega theme; one published before keeps its look (src/app-theme.ts).
    return { ...named, look: startLook(records[dxKey(named)], design) };
  });
  const [settings, setSettings] = useState(loadSettings);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RunOutcome | null>(null);
  const [edited, setEdited] = useState(false);
  const progress = usePublishRun(loadConfig().pegaVersion ?? '25.1');
  const built = useMemo((): { pkg?: DxPackage; error?: string } => {
    try { return { pkg: exportDxComponent(design, colors, ids, options) }; }
    catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
  }, [design, colors, ids, options]);
  const key = dxKey(options);
  const whole = ids.length === 1 && ids[0] === design.root.id;
  const designNames = useMemo(() => Object.fromEntries(listDesigns().map(entry => [entry.id, entry.name])), [records]);
  const bindings = useMemo(() => built.pkg ? bindingsOf(built.pkg.files, design) : [], [built, design]);
  const record = records[key];
  const plan = useMemo(() => publishPlan(record, { key, designId, kind: decision?.kind ?? 'widget', selection: ids, whole, bindings, designNames }), [record, key, designId, decision, ids, whole, bindings, designNames]);
  // Exporting part of a design as another kind is normal: the mismatch line only informs, except for an App page.
  const mismatch = decision ? usedForMismatch(usedFor.usedFor, decision.kind) : null;
  const appPage = usedFor.usedFor === 'page';
  // Also publish as…: the spec's sets for this selection; nothing for a live data widget or an App page.
  const mainTarget: PublishTargetId = decision?.kind ?? 'widget';
  const offered = useMemo(() => decision && !decision.live && !appPage ? alsoPublishOptions(nodes, decision.kind) : [], [decision, appPage, nodes]);
  const also = useAlsoPublish({ design, designId, colors, offered, from: { ids }, records, designNames, look: options.look });
  const properties = useMemo(() => propertiesOf(design), [design]);
  const multi = also.extras.length > 0;
  const run = buildRun({ target: mainTarget, key, shape: targetShape(mainTarget, design, { ids }) }, also.extras.map(extra => ({ target: extra.target, key: extra.key, shape: extra.shape })));
  const extraError = also.extras.find(extra => extra.error);
  const planned = [{ key, plan, target: mainTarget }, ...also.extras.map(extra => ({ key: extra.key, plan: extra.plan, target: extra.target }))];
  // Not blocked here (a part of an App page may be exported), so an App page asks for the tick.
  const confirm = useConfirm(runConfirmKey(planned, appPage ? 'used-for:page' : ''));
  const runProblem = run.duplicate.length ? `Two components in this publish have the same name (${run.duplicate.join(', ')}): give each its own component name.` : extraError ? `${targetLabel(extraError.target)} cannot be generated: ${extraError.error}` : '';
  const lookNote = built.pkg?.type === 'Template' ? lookSwitchNote(record, options.look ?? 'theme') : '';
  const notes = [...(decision?.kind === 'widget' ? [WIDGET_REGION_NOTE] : []), ...(lookNote ? [lookNote] : [])];
  const connected = !!pegaSession()?.connected;
  const set = (patch: Partial<DxOptions>) => { setOptions(current => ({ ...current, ...patch })); setEdited(true); };
  const setPublish = (patch: Partial<PublishSettings>) => setSettings(current => { const next = { ...current, ...patch }; writeStoredJson(STORAGE, next); return next; });

  function download() {
    if (!built.pkg) return;
    const question = unapprovedCodeQuestion([design]);
    if (question && !window.confirm(question)) return;
    const files = Object.fromEntries(Object.entries(built.pkg.files).map(([name, text]) => [name, strToU8(text)]));
    // custom-dx-components keeps each component in src/components/<componentKey>/.
    // With extras ticked, one folder per component key.
    const zip = zipSync({ [key]: files, ...Object.fromEntries(also.extras.filter(extra => extra.pkg).map(extra => [extra.key, Object.fromEntries(Object.entries(extra.pkg!.files).map(([name, text]) => [name, strToU8(text)]))])) });
    const url = URL.createObjectURL(new Blob([new Uint8Array(zip)], { type: 'application/zip' }));
    Object.assign(document.createElement('a'), { href: url, download: `${key}.zip` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function publish() {
    const client = pegaSession();
    if (!client?.connected) { openConnect(); return; }
    if (!built.pkg || runProblem) return;
    setBusy(true);
    setResult(null);
    const pkg = built.pkg;
    // Checked once for the whole run: every component goes into the same ruleset version.
    const target = await checkPublishTarget(settings.rulesetName, settings.rulesetVersion);
    if (target) { setResult({ ok: [], failed: [target], published: [] }); setBusy(false); return; }
    const designName = designNames[designId] ?? design.name;
    const where = { ruleset: settings.rulesetName, rulesetVersion: settings.rulesetVersion };
    const entries: (RunItem & { files: Record<string, string>; record: Omit<PublishRecord, 'at'> | null })[] = run.items.map((item, index) => {
      if (index === 0) return { ...item, files: pkg.files, record: decision ? { designId, kind: decision.kind, designName, whole, selection: whole ? [] : ids, options: { organization: options.organization, library: options.library, name: options.name, label: options.label }, ...where, bindings, ...(built.pkg?.type === 'Template' ? lookRecord(options.look) : {}) } : null };
      const extra = also.extras.find(entry => entry.target === item.target)!;
      return { ...item, files: extra.pkg!.files, record: { designId, kind: extra.shape.kind, ...(extra.shape.variant ? { variant: extra.shape.variant } : {}), designName, whole: extra.shape.whole, selection: extra.shape.selection, options: { ...extra.options }, ...where, bindings: extra.bindings } };
    });
    try {
      const span = { before: [] as string[], total: entries.length };
      { const held = publishBlock(design, { linkedToStep: isStepRedesign(designId) }); if (held) { setResult({ ok: [], failed: [held], published: [] }); return; } }
      await savedForPublish(design, designId);
      // The recipe each component was built with (review F7: the online publisher rebuilds it from the saved design).
      const recipeOf = (entry: (typeof entries)[number], index: number): PublishRecipe | undefined => {
        if (index === 0) return { kind: 'dx', ids: [...ids], options };
        const extra = also.extras.find(item => item.target === entry.target);
        return extra ? { kind: 'target', target: extra.target, ids: dxSelectionFor(extra.shape, design), options: { ...extra.options, look: options.look } } : undefined;
      };
      const outcome = await runSequential(entries, async entry => {
        await progress.start([{ componentKey: entry.key }], () => client.publishComponent({ componentKey: entry.key, files: entry.files, ...settings, itemId: ownCodeItem(design, designId), recipe: recipeOf(entry, entries.indexOf(entry)) }), span);
        span.before.push(entry.key);
      },
        // Recorded as each one completes, so a failing extra never loses the main component's record.
        entry => { if (entry.record) recordPublish(entry.key, entry.key === key && fieldPrint ? { ...entry.record, settings: fieldPrint } : entry.record, client.server); });
      setRecords(publishRecords());
      const ok = outcome.published.map((entry, index) => index === 0 && entry.key === key ? mainText(pkg) : resultText(entry.target, entry.key));
      if (ok.length) ok.unshift(`Published to ${settings.rulesetName} ${settings.rulesetVersion}:`);
      const failed = outcome.failed ? [
        `Failed ${outcome.failed.key} (${targetLabel(outcome.failed.target)}): ${outcome.failed.message}`,
        ...(outcome.notTried.length ? [`Not tried: ${outcome.notTried.map(entry => `${entry.key} (${targetLabel(entry.target)})`).join(', ')}. Publish again to complete the rest.`] : []),
      ] : [];
      setResult({ ok, failed, published: outcome.published.map(entry => entry.key) });
      // "Component Not Found" check, as after Publish to Pega (F6): can the application see what was just published?
      const found = await checkPublished(outcome.published.map(entry => entry.key), settings);
      if (found && (found.ok.length || found.problems.length)) setResult(current => current && { ...current, ok: [...current.ok, ...found.ok], failed: [...current.failed, ...found.problems] });
    } finally { setBusy(false); }
  }
  function mainText(pkg: DxPackage): string {
    return `${key} (${pkg.type}): ${pkg.type === 'Field' ? 'in App Studio, open a view, select a matching property and choose this component under Display as.' : pkg.type === 'Template' && pkg.subtype === 'DETAILS' ? 'in App Studio, choose it as the template of a Details view (read-only case data, for example on the case page).' : pkg.type === 'Template' ? 'in App Studio, choose it as a view template and pick the case property for each field.' : "in App Studio, add it to a page region (Portal navigation → a landing page or Home → Region A → Add → Widgets), or on the case page to a tab or Utilities."}`;
  }

  const { here, unknown } = recordsByServer(publishRecords(), loadConfig().server);
  const placed = here[key] ?? unknown[key];
  const mayPlace = !!placed && placed.designId === designId && (!placed.settings || placed.settings === fieldPrint);
  return <div className="pega-connect publish-template">
    <section className="pega-group"><div className="pega-group-head"><h3>Component</h3><span>{nodes.length === 1 ? (nodes[0].id === design.root.id ? 'Whole page' : nodes[0].name) : `${nodes.length} selected items`}</span></div>
      {decision && <PublishesAs kind={`${kindLabel(decision.kind)}${built.pkg ? ` (${Array.isArray(built.pkg.subtype) ? built.pkg.subtype.join(' / ') : built.pkg.subtype})` : ''}`} reason={decision.reason} />}
      <div className="field-row">
        <label className="field-label">Organisation<input disabled={busy} value={options.organization} onChange={event => set({ organization: event.target.value })} /></label>
        <label className="field-label">Library<input disabled={busy} value={options.library} onChange={event => set({ library: event.target.value })} /></label>
        <label className="field-label">Component name<input disabled={busy} value={options.name} onChange={event => set({ name: event.target.value })} /></label>
        <label className="field-label">Label in App Studio<input disabled={busy} value={options.label} onChange={event => set({ label: event.target.value })} /></label>
        <label className="field-label">Component key<input value={key} readOnly /></label>
        {built.pkg?.type === 'Template' && <label className="field-label">Look in Pega<select disabled={busy} value={options.look ?? 'theme'} onChange={event => setOptions(current => ({ ...current, look: event.target.value === 'theme' ? 'theme' : 'design' }))}><option value="theme">Follow the app's Pega theme (recommended)</option><option value="design">Keep the design's own colours</option></select></label>}
      </div>
      {built.error ? <p className="field-help" role="alert" style={{ color: 'var(--destructive)' }}>{built.error}</p> : built.pkg && <details className="pt-details"><summary>{`Files: ${Object.keys(built.pkg.files).length}`}</summary>
        <div className="field-help"><p>Pega's standard files for React SDK {loadConfig().pegaVersion ?? '25.1'}: {dxStandardFiles.join(', ')}. The other {Object.keys(built.pkg.files).filter(name => !(dxStandardFiles as readonly string[]).includes(name)).length} are imported by them.</p></div>
      </details>}
      {built.pkg && <p className="field-help">Properties, data pages and views are not created in Pega.</p>}
      {built.pkg && <PublishLevels design={{ ...design, root: { ...design.root, children: nodes } }} context={{ fieldsMode: built.pkg.type === 'Template' ? options.fieldsMode ?? 'editable' : 'editable' }} components={1 + also.extras.length} />}
      {decision && <PublishNotes componentKey={key} record={record} plan={plan} designNames={designNames} mismatch={mismatch} notes={notes} confirm={multi ? undefined : confirm} disabled={busy} edited={edited} properties={properties} />}
      <AlsoPublish state={also} designNames={designNames} properties={properties} disabled={busy} />
      {multi && <RunConfirm items={planned} confirm={confirm} disabled={busy} />}
      {runProblem && <p className="field-help publish-block" role="alert">{runProblem}</p>}
    </section>
    <ChecksGate issues={issues} override={override} setOverride={setOverride} onReview={onReview} onFixAll={onFixAll} />
    {libraryBlock && <p className="field-help publish-block" role="alert">{libraryBlock}</p>}
    <section className="pega-group"><div className="pega-group-head"><h3>Publish</h3><span>Ruleset that receives the component</span></div>
      <p className="field-help">Uses your <b>Connect to Pega</b> sign-in and the same ruleset as Publish to Pega. Or download the source ZIP and unzip it into <code>src/components/</code> of a custom-dx-components project.</p>
      <div className="field-row">
        <label className="field-label">Ruleset<input value={settings.rulesetName} placeholder="e.g. DisputesUI" onChange={event => setPublish({ rulesetName: event.target.value.trim() })} /></label>
        <label className="field-label">Ruleset version<input value={settings.rulesetVersion} placeholder="01-01-01" onChange={event => setPublish({ rulesetVersion: event.target.value.trim() })} /></label>
      </div>
      <label className="check-label"><input type="checkbox" checked={settings.devBuild} onChange={event => setPublish({ devBuild: event.target.checked })} /> Development build (unminified, easier to debug)</label>
      {progress.run && <PublishProgress run={progress.run} />}
      {result && <RunResultView result={result} busy={busy} />}
      <div className="modal-footer">
        <button className="button secondary" disabled={busy || !built.pkg} onClick={download}><Download size={15} />Download DX source</button>
        <button className="button primary" title={blocked ? 'Fix the guideline errors first, or tick Publish anyway' : runProblem || (!confirm.ok ? 'Read the warning above and tick to confirm' : undefined)} disabled={blocked || busy || !built.pkg || !!runProblem || !confirm.ok || (connected && (!settings.rulesetName || !settings.rulesetVersion))} onClick={() => void publish()}>{busy ? <Loader2 size={15} className="spin" /> : <Upload size={15} />}{connected ? 'Publish to Pega' : 'Connect to Pega first'}</button>
      </div>
    </section>
    {ownField && placed && !mayPlace && <p className="field-help">To show this field on a step, publish it again first: it was published from another design or with another Pega type.</p>}
    {ownField && mayPlace && <PlaceField componentKey={key} publishedTo={{ ruleset: placed.ruleset, rulesetVersion: placed.rulesetVersion }} property={String(ownField.node.custom?.values?.[ownField.setting.key] ?? ownField.setting.default ?? '')} pegaType={ownField.setting.pegaType!} notify={notify} />}
  </div>;
}
