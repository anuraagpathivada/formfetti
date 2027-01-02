// New / edit component: write or paste a template, import an HTML, SVG or package file, or build it with AI; settings,
// a live preview in the design's theme, the studio checks with one-click conversions (fixed colours → theme colours,
// unsafe markup → safe markup), the AI review, and save as a draft (src/custom-components.ts, src/component-library.ts).
import { useMemo, useRef, useState } from 'react';
import { Plus, Sparkles, Trash2, Upload, Wand2 } from 'lucide-react';
import { CUSTOM_FORMAT, DESCRIPTION_MAX, PEGA_PROPERTY_TYPES, THEME_TOKENS, applyFix, checkCustom, keepPegaTypes, packageFromFile, parseCustom, placeholders, renderCustom, themeStyle } from './custom-components';
import { changedBrief, fixRequest, planBrief, planBuildPrompt, verdictOf } from './ai-component';
import type { ComponentPlan, ComponentReview } from './ai-component';
import type { CustomPackage, CustomSetting, SettingType } from './custom-components';
import { DOCS_URL } from './Account';
import { HOSTED } from './HostedGate';
import { OwnToolComponents } from './OwnToolComponents';
import { saveDraft } from './component-library';
import { ReactSandbox } from './ReactSandbox';
import { lintMessages } from './pega-lint';
import { REACT_STARTER } from './react-starter';
import type { LintOutcome } from './pega-lint';

const blank = (): CustomPackage => parseCustom({ format: CUSTOM_FORMAT, name: 'New component', markup: '<div style="padding: 16px; border-radius: 12px; background: var(--studio-muted); color: var(--studio-foreground)">\n  <p style="margin: 0; font-weight: 600">{{title}}</p>\n</div>', settings: [{ key: 'title', label: 'Title', type: 'text', default: 'Hello' }], sample: {}, source: 'editor' });
const settingTypes: SettingType[] = ['text', 'number', 'boolean', 'colour', 'select', 'property'];
const typeLabel: Record<SettingType, string> = { text: 'Text', number: 'Number', boolean: 'Yes/No', colour: 'Colour', select: 'Choice', property: 'Pega property (shows its value)' };

interface Props {
  initial?: CustomPackage;
  colors: Record<string, string>;
  /** Builds a package from a description with the AI (null when AI is not set up). */
  generate: ((prompt: string, current: CustomPackage | undefined, kind: 'template' | 'react') => Promise<CustomPackage>) | null;
  /** Pega's AI kit: proposes the contract (kind, settings, states, reuse) to approve before building (null: no AI). */
  plan?: ((prompt: string, options: { kind?: 'template' | 'react'; library?: string[]; current?: ComponentPlan }) => Promise<ComponentPlan>) | null;
  /** The team's components (names), for the plan's reuse check. */
  library?: string[];
  /** The independent review against Pega's review checklist (null when AI is not set up). */
  review: ((pkg: CustomPackage, checks: string[]) => Promise<ComponentReview>) | null;
  /** React components: Pega's lint (ESLint with the starter project's rules) through the publisher (null: not available). */
  lint?: ((pkg: CustomPackage) => Promise<LintOutcome>) | null;
  onSaved: (pkg: CustomPackage) => void;
  notify: (text: string, error?: boolean) => void;
}

const sourceOf = (pkg: CustomPackage) => pkg.kind === 'react' ? pkg.code ?? '' : pkg.markup;
const VERDICT: Record<ComponentReview['verdict'], string> = { ready: 'Ready', minor: 'Ready after minor fixes', 'not-ready': 'Not ready' };

export function CustomComponentDialog({ initial, colors, generate, plan = null, library = [], review, lint = null, onSaved, notify }: Props) {
  const [pkg, setPkg] = useState<CustomPackage>(() => initial ? structuredClone(initial) : blank());
  const [prompt, setPrompt] = useState('');
  const [fromTool, setFromTool] = useState(false);
  const [busy, setBusy] = useState('');
  // Pega's AI kit: the contract proposed by the AI, waiting for approval (nothing is built before it is approved).
  const [draftPlan, setDraftPlan] = useState<ComponentPlan | null>(null);
  // Which planned state the preview shows (-1: the sample values).
  const [shown, setShown] = useState(-1);
  // The source the saved findings were made on: a later change makes them stale.
  const [reviewedSource, setReviewedSource] = useState(() => initial?.findings ? sourceOf(initial) : '');
  const [trace, setTrace] = useState<ComponentReview['trace']>([]);
  const [notVerified, setNotVerified] = useState<string[]>([]);
  // React components: did the code render in the sandbox (checked live as you type)?
  const [run, setRun] = useState<{ ok: boolean; error?: string } | null>(null);
  const react = pkg.kind === 'react';
  // Pega's lint for the code it ran on: Publish to Pega refuses any lint error, so it is checked here first.
  const [linted, setLinted] = useState<{ code: string; outcome?: LintOutcome; running?: boolean; error?: string } | null>(null);
  const lintFresh = !!linted && linted.code === (pkg.code ?? '');
  const lintFailed = react && lintFresh && linted.outcome?.ok === false ? lintMessages(linted.outcome) : [];
  const file = useRef<HTMLInputElement>(null);
  const result = useMemo(() => { try { return checkCustom(pkg, colors); } catch { return { checks: [], badge: 'needs-changes' as const }; } }, [pkg, colors]);
  // The studio's checks decide the badge; a failed lint run means Publish to Pega will refuse it, so it says so too.
  const passes = result.badge === 'pega' && lintFailed.length === 0;
  const baseValues = Object.fromEntries(pkg.settings.map(setting => [setting.key, pkg.sample[setting.key] ?? (setting.type === 'property' ? `(${setting.label})` : setting.default)]));
  const states = pkg.plan?.states ?? [];
  const state = shown >= 0 ? states[shown] : undefined;
  const sampleValues = state ? { ...baseValues, ...state.values } : baseValues;
  // As in Pega: a property arrives as value and values, never under settings.
  const plainSettings = Object.fromEntries(Object.entries(sampleValues).filter(([key]) => pkg.settings.find(setting => setting.key === key)?.type !== 'property'));
  const boundKey = pkg.settings.find(setting => setting.type === 'property')?.key;
  // The bound value as the component would get it from the case: the sample (or the state's) value, empty when none.
  const boundValue = boundKey ? (state?.values[boundKey] ?? pkg.sample[boundKey] ?? '') : undefined;
  // Every Pega property setting's value as the component would get it (StudioComponentProps.values).
  const propertyValues = Object.fromEntries(pkg.settings.filter(setting => setting.type === 'property').map(setting => [setting.key, state?.values[setting.key] ?? pkg.sample[setting.key] ?? '']));
  const emptyStates = states.filter(item => !Object.keys(item.values).length).map(item => item.name);
  const currentSource = useRef('');
  currentSource.current = sourceOf(pkg);
  const preview = useMemo(() => { try { return react ? '' : renderCustom(pkg, sampleValues); } catch { return ''; } }, [pkg, shown]); // eslint-disable-line react-hooks/exhaustive-deps
  const findings = pkg.findings ?? [];
  const reviewFresh = !!pkg.findings && reviewedSource === sourceOf(pkg);
  const mustFix = reviewFresh ? findings.filter(finding => finding.severity !== 'minor') : [];
  const set = (patch: Partial<CustomPackage>) => setPkg(current => ({ ...current, ...patch }));
  const setSetting = (index: number, patch: Partial<CustomSetting>) => set({ settings: pkg.settings.map((setting, at) => at === index ? { ...setting, ...patch } : setting) });
  const missing = react ? [] : placeholders(pkg.markup).filter(key => !pkg.settings.some(setting => setting.key === key));
  const switchKind = (kind: 'template' | 'react') => setPkg(current => kind === current.kind ? current : kind === 'react'
    // A review describes the old code, so it goes with it.
    // A plan, review and state previews describe the old kind, so they go with it.
    ? { ...current, kind: 'react', markup: '', code: REACT_STARTER, settings: [{ key: 'label', label: 'Label', type: 'text', default: 'Tasting votes' }], review: undefined, plan: undefined, findings: undefined }
    : { ...blank(), id: current.id, name: current.name, description: current.description });

  async function runLint(target: CustomPackage) {
    if (!lint || target.kind !== 'react') return;
    const code = target.code ?? '';
    setLinted({ code, running: true });
    try { setLinted({ code, outcome: await lint(target) }); }
    catch (error) { setLinted({ code, error: error instanceof Error ? error.message : String(error) }); }
  }
  /** After an AI change: the new code, its id and plan kept (a change request is added to the brief), then Pega's lint. */
  function aiChanged(next: CustomPackage, keep?: CustomPackage['plan']) {
    // The last review stays (shown as out of date until it runs again); the AI's own note never replaces it.
    // A property's Pega type is the designer's choice (Set up creates the property with it): an AI change that leaves it
    // out keeps it (2026-12-11: Fix with AI reset the damage map's Text to blank).
    const settings = keepPegaTypes(next.settings, pkg.settings);
    const changed = parseCustom({ ...next, settings, id: pkg.id, source: 'ai' as const, ...(keep ? { plan: keep } : {}), ...(pkg.findings ? { findings: pkg.findings, review: pkg.review } : {}) });
    setPkg(changed);
    void runLint(changed);
  }
  function take(name: string, text: string) {
    try { const imported = packageFromFile(name, text); setPkg({ ...imported, id: pkg.id }); setShown(-1); void runLint(imported); notify(`Imported ${name}. Fix what the checks list, then save.`); }
    catch (error) { notify(error instanceof Error ? error.message : String(error), true); }
  }
  async function act(label: string, action: () => Promise<void>) {
    setBusy(label);
    try { await action(); } catch (error) { notify(error instanceof Error ? error.message : String(error), true); }
    finally { setBusy(''); }
  }
  function save() {
    try {
      if (react && run && !run.ok) throw new Error(`The code does not run yet: ${run.error}`);
      // A review made on other code is not kept: reopening would show it as current.
      const entry = saveDraft(parseCustom(pkg.findings && !reviewFresh ? { ...pkg, findings: undefined, review: undefined } : pkg), colors);
      notify(`Saved “${entry.draft.name}” as a draft (${passes ? 'checks pass' : lintFailed.length && result.badge === 'pega' ? "Pega's lint will refuse it at publish" : 'checks need changes'}).`);
      onSaved(entry.draft);
    } catch (error) { notify(error instanceof Error ? error.message : String(error), true); }
  }

  return <div className="custom-dialog">
    <div className="custom-dialog-main">
      <section className="custom-source">
        <div className="field-row custom-identity">
          <label className="field-label">Name<input value={pkg.name} maxLength={80} onChange={event => set({ name: event.target.value })} /></label>
          <label className="field-label">Description<textarea rows={3} value={pkg.description} maxLength={DESCRIPTION_MAX} onChange={event => set({ description: event.target.value })} /><small className="field-help">{pkg.description.length} of {DESCRIPTION_MAX} characters</small></label>
        </div>
        {generate && <div className="custom-ai">
          <label className="field-label">Build or change it with AI
            <textarea rows={2} value={prompt} placeholder="e.g. A KPI tile with a label, a big number, a trend arrow and a small bar; colours from the theme" onChange={event => setPrompt(event.target.value)} />
          </label>
          <div className="field-row">
          {plan && !initial && !pkg.plan && <button className="button secondary small" disabled={!!busy || !prompt.trim()} title="Pega's AI component kit: agree what will be built (kind, settings, states to cover, what already exists) before any code." onClick={() => void act('Planning…', async () => { setDraftPlan(await plan(prompt, { kind: react ? 'react' : undefined, library, ...(draftPlan ? { current: draftPlan } : {}) })); })}><Sparkles size={14} />{busy === 'Planning…' ? busy : draftPlan ? 'Change the plan' : 'Plan it first'}</button>}
          <button className="button secondary small" disabled={!!busy || !prompt.trim()} onClick={() => void act('Building with AI…', async () => {
            const next = await generate(prompt, initial || pkg.markup !== blank().markup || react ? pkg : undefined, pkg.kind);
            const keep = pkg.plan ? { ...pkg.plan, brief: changedBrief(pkg.plan.brief, prompt) } : undefined;
            aiChanged(next, keep);
            notify('Built with AI. Check the preview and the checks, then save.');
          })}><Sparkles size={14} />{busy.startsWith('Building') ? busy : pkg.source === 'ai' || initial ? 'Change with AI' : 'Build now'}</button>
          </div>

        </div>}
        {draftPlan && <PlanPanel plan={draftPlan} busy={!!busy} onDiscard={() => setDraftPlan(null)} onApprove={() => generate && void act('Building with AI…', async () => {
          const approved = draftPlan;
          const next = await generate(planBuildPrompt(approved), undefined, approved.kind);
          aiChanged({ ...next, description: next.description || approved.description }, { brief: planBrief(approved), states: approved.states });
          setDraftPlan(null);
          setShown(-1);
          notify('Built from the approved plan. Check each state in the preview and the checks, then run the review.');
        })} />}
        {pkg.plan && <details className="custom-plan-brief"><summary>{pkg.source === 'import' ? 'What it does, and its states' : 'Approved plan'}</summary><pre>{pkg.plan.brief}</pre></details>}
        <div className="field-row custom-import">
          <button className="button ghost small" onClick={() => file.current?.click()}><Upload size={14} />Import HTML, SVG or package</button>
          <input ref={file} type="file" accept=".html,.htm,.svg,.json" hidden onChange={async event => {
            const chosen = event.target.files?.[0]; event.target.value = '';
            if (!chosen) return;
            take(chosen.name, await chosen.text());
          }} />
          {HOSTED ? <a className="custom-tool-link" href={`${DOCS_URL}/your-components.html#build-it-with-your-own-ai-tool`} target="_blank" rel="noopener noreferrer">Build it with Claude Code or another AI tool<span className="sr-only"> (opens in a new tab)</span></a>
            : <button type="button" className="button ghost small" aria-expanded={fromTool} onClick={() => setFromTool(!fromTool)}><Sparkles size={14} />From your AI tool</button>}
        </div>
        {fromTool && <OwnToolComponents onTake={made => { take(made.file, made.text); setFromTool(false); }} />}
        <div className="segmented-control custom-kind" role="radiogroup" aria-label="Kind">
          {(['template', 'react'] as const).map(kind => <button key={kind} role="radio" aria-checked={pkg.kind === kind} className={pkg.kind === kind ? 'active' : ''} disabled={!!initial && initial.kind !== kind} onClick={() => { switchKind(kind); setShown(-1); }}>{kind === 'template' ? 'Template (HTML/SVG)' : 'React code'}</button>)}
        </div>
        {react
          ? <label className="field-label">React (TSX): export a default component; only react and styled-components may be imported. It gets settings, value and set (the first Pega property), values (every Pega property, read-only) and the theme. It runs isolated in the studio and is built by Pega’s own builder (React 18) when published.
              <textarea className="custom-markup" rows={16} spellCheck={false} value={pkg.code ?? ''} onChange={event => set({ code: event.target.value })} />
            </label>
          : <label className="field-label">Template: HTML or SVG. {'{{key}}'} places a setting; colours as var(--studio-primary)…
              <textarea className="custom-markup" rows={12} spellCheck={false} value={pkg.markup} onChange={event => set({ markup: event.target.value })} />
            </label>}
        <div className="custom-settings">
          <span className="style-choice-label">Settings<small>What designers change in Settings. A “Pega property” setting shows that property’s value from the case.</small></span>
          {pkg.settings.map((setting, index) => <div key={index} className="custom-setting-row">
            <input aria-label="Key" value={setting.key} onChange={event => setSetting(index, { key: event.target.value.replace(/[^A-Za-z0-9]/g, '') })} />
            <input aria-label="Label" value={setting.label} onChange={event => setSetting(index, { label: event.target.value })} />
            <select aria-label="Type" value={setting.type} onChange={event => setSetting(index, { type: event.target.value as SettingType, default: event.target.value === 'colour' ? 'primary' : event.target.value === 'number' ? 0 : event.target.value === 'boolean' ? false : '' })}>{settingTypes.map(type => <option key={type} value={type}>{typeLabel[type]}</option>)}</select>
            {setting.type === 'colour'
              ? <select aria-label="Default colour" value={String(setting.default)} onChange={event => setSetting(index, { default: event.target.value })}>{THEME_TOKENS.map(token => <option key={token} value={token}>Theme: {token}</option>)}</select>
              : setting.type === 'boolean' ? <input aria-label="Default" type="checkbox" checked={setting.default === true} onChange={event => setSetting(index, { default: event.target.checked })} />
              : <input aria-label="Default" value={String(setting.default)} placeholder={setting.type === 'property' ? 'e.g. RecipeTitle' : setting.type === 'select' ? 'First choice' : ''} onChange={event => setSetting(index, { default: setting.type === 'number' ? Number(event.target.value) || 0 : event.target.value })} />}
            {setting.type === 'property' && <select aria-label="Pega type" title="The property's type in Pega: Set up creates the property with it when Pega does not have it yet." value={setting.pegaType ?? ''} onChange={event => setSetting(index, { pegaType: (event.target.value || undefined) as CustomSetting['pegaType'] })}><option value="">Pega type…</option>{PEGA_PROPERTY_TYPES.map(type => <option key={type.id} value={type.id}>{type.label}</option>)}</select>}
            {setting.type === 'select' && <input aria-label="Choices" value={(setting.choices ?? []).join(', ')} placeholder="Choices, comma separated" onChange={event => setSetting(index, { choices: event.target.value.split(',').map(choice => choice.trim()).filter(Boolean) })} />}
            {/* Every row has the same columns: an empty slot where the type has no extra control (Pega type, choices). */}
            {setting.type !== 'property' && setting.type !== 'select' && <span aria-hidden="true" />}
            <button className="button ghost small" aria-label={`Remove ${setting.key}`} onClick={() => set({ settings: pkg.settings.filter((_, at) => at !== index) })}><Trash2 size={13} /></button>
          </div>)}
          <div className="field-row">
            <button className="button ghost small" onClick={() => set({ settings: [...pkg.settings, { key: `setting${pkg.settings.length + 1}`, label: 'New setting', type: 'text', default: '' }] })}><Plus size={13} />Add setting</button>
            {missing.length > 0 && <button className="button ghost small" onClick={() => set({ settings: [...pkg.settings, ...missing.map(key => ({ key, label: key.replace(/([A-Z])/g, ' $1').replace(/^./, char => char.toUpperCase()), type: 'text' as const, default: '' }))] })}><Wand2 size={13} />Add settings for {missing.map(key => `{{${key}}}`).join(', ')}</button>}
          </div>
        </div>
      </section>
      <section className="custom-side">
        <span className="style-choice-label">Preview<small>{state ? `State “${state.name}”${state.shows ? `: ${state.shows}` : ''}` : 'In this design’s theme, with each setting’s sample value.'}</small></span>
        {states.length > 0 && <div className="segmented-control custom-states" role="radiogroup" aria-label="Preview state">
          {[{ name: 'Sample' }, ...states].map((item, index) => <button key={`${index}-${item.name}`} type="button" role="radio" aria-checked={shown === index - 1} className={shown === index - 1 ? 'active' : ''} title={item.name} onClick={() => setShown(index - 1)}>{item.name}</button>)}
        </div>}
        {react
          ? <div className="custom-preview" style={themeStyle(colors)}><ReactSandbox title={`${pkg.name} preview`} code={pkg.code ?? ''} settings={plainSettings} value={boundValue} values={propertyValues} readOnly={!!state?.readOnly} stateKey={String(shown)} theme={colors} onResult={setRun} /></div>
          : <div className="custom-preview" style={themeStyle(colors)} dangerouslySetInnerHTML={{ __html: preview }} />}
        <span className="style-choice-label">Checks<small>The studio decides: {passes ? 'everything passes (Pega + apps).' : 'fix the errors to use it in Pega.'}</small></span>
        <ul className="custom-checks">
          {react && <li className={run?.ok ? 'ok' : run ? 'error' : 'warning'}><span>{run?.ok ? `✓ Runs in the sandbox (${state ? `state “${state.name}”` : 'sample values'}).` : run ? `✕ Does not run${state ? ` in state “${state.name}”` : ''}: ${run.error}` : '! Running in the sandbox…'}</span></li>}
          {emptyStates.length > 0 && <li className="warning"><span>! {emptyStates.length === 1 ? 'State' : 'States'} {emptyStates.map(name => `“${name}”`).join(', ')} {emptyStates.length === 1 ? 'has' : 'have'} no values of this component's settings (a setting was renamed?): {emptyStates.length === 1 ? 'it previews' : 'they preview'} like Sample.</span></li>}
          {react && lint && <li className={!lintFresh || linted?.running || linted?.error ? 'warning' : lintFailed.length ? 'error' : 'ok'}>
            <span>{!linted ? "! Pega's lint (ESLint with the rules of Pega's starter project, which Publish to Pega enforces) has not run yet."
              : linted.running ? "! Running Pega's lint…"
              : !lintFresh ? "! The code changed since Pega's lint ran: run it again."
              : linted.error ? `! Pega's lint could not run: ${linted.error}`
              : lintFailed.length ? `✕ ${lintFailed.length === 1 ? 'Pega refuses it at publish' : `Pega refuses it at publish (${lintFailed.length} problems)`}:` : "✓ Passes Pega's lint (the starter project's rules, as at publish)."}</span>
            {lintFailed.length > 0 && <ul className="custom-lint">{lintFailed.map(message => <li key={message}>{message}</li>)}</ul>}
            {!linted?.running && (!lintFresh || !!linted?.error) && <button className="button ghost small" disabled={!!busy} onClick={() => void runLint(pkg)}><Wand2 size={13} />Run Pega's lint</button>}
          </li>}
          {result.checks.map(check => <li key={check.id} className={check.ok ? 'ok' : check.severity}>
            <span>{check.ok ? '✓' : check.severity === 'error' ? '✕' : '!'} {check.message}</span>
            {check.fix && <button className="button ghost small" onClick={() => setPkg(applyFix(pkg, check.fix!))}><Wand2 size={13} />{check.fix.label}</button>}
          </li>)}
        </ul>
        {generate && (result.checks.some(check => !check.ok && check.severity === 'error') || lintFailed.length > 0 || mustFix.length > 0) && <button className="button secondary small" disabled={!!busy} title="Sends the failed checks and the review's Blockers and Majors to the AI and asks it to fix only those (Pega's component kit: build, check, review, fix)." onClick={() => void act('Fixing with AI…', async () => { const next = await generate(fixRequest([...result.checks.filter(check => !check.ok && check.severity === 'error'), ...lintFailed.map(message => ({ message, severity: 'error' }))], mustFix), pkg, pkg.kind); aiChanged(next, pkg.plan); notify('The AI changed the component. The checks run again; run the review again before saving.'); })}><Sparkles size={13} />{busy === 'Fixing with AI…' ? busy : 'Fix with AI'}</button>}
        {review && <button className="button ghost small" disabled={!!busy} title="A fresh reviewer checks it against Pega's review checklist and the approved plan; it does not see the AI's own summary." onClick={() => void act('Reviewing…', async () => {
          const source = sourceOf(pkg);
          const outcome = await review(pkg, [...(react && run ? [`${run.ok ? 'PASS' : 'FAIL'}: runs in the sandbox`] : []), ...(lintFresh && linted?.outcome ? [lintFailed.length ? `FAIL: Pega's lint (${lintFailed.join('; ')})` : "PASS: Pega's lint"] : []), ...result.checks.map(check => `${check.ok ? 'PASS' : check.severity.toUpperCase()}: ${check.message}`)]);
          // Changed while the reviewer read it: the review belongs to code that is gone, so nothing of it is kept.
          if (currentSource.current !== source) { notify('The component changed during the review: run it again.', true); return; }
          setPkg(current => ({ ...current, review: `${VERDICT[outcome.verdict]}. ${outcome.summary}`.slice(0, 6000), findings: outcome.findings }));
          setReviewedSource(source); setTrace(outcome.trace); setNotVerified(outcome.notVerified);
        })}><Sparkles size={13} />{busy === 'Reviewing…' ? busy : pkg.findings ? 'Review again' : 'Independent review'}</button>}
        {pkg.findings && <ReviewPanel review={pkg.review ?? ''} findings={findings} fresh={reviewFresh} trace={trace} notVerified={notVerified} />}
        {!pkg.findings && pkg.review && <div className="custom-review"><strong>Notes</strong><p>{pkg.review}</p></div>}
      </section>
    </div>
    <footer className="dialog-actions">
      <span className={`library-badge badge-${passes ? 'pega' : 'needs-changes'}`}>{passes ? 'Pega + apps' : 'Needs changes'}</span>
      <button className="button primary" onClick={save}>Save draft</button>
    </footer>
  </div>;
}

/** Pega's approval layout: one bullet per item, then approve, change or discard. Nothing is built before approval. */
function PlanPanel({ plan, busy, onApprove, onDiscard }: { plan: ComponentPlan; busy: boolean; onApprove: () => void; onDiscard: () => void }) {
  return <section className="custom-plan" aria-label="Component plan">
    <strong>Approve this component plan?</strong>
    {plan.reuse && <p className="custom-plan-reuse"><span className="pill">Already there</span>{plan.reuse}</p>}
    {plan.grounding && <p className="field-help">{plan.grounding}</p>}
    <ul>{planBrief(plan).split('\n').map(line => {
      const match = /^- \*\*(.+?):\*\* (.*)$/.exec(line);
      return match ? <li key={match[1]}><strong>{match[1]}:</strong> {match[2]}</li> : null;
    })}</ul>
    {plan.questions.length > 0 && <div className="custom-plan-questions"><strong>Questions before building</strong><ul>{plan.questions.map(question => <li key={question}>{question}</li>)}</ul><small className="field-help">Answer them in the box above and choose Change the plan.</small></div>}
    <div className="field-row">
      <button className="button primary small" disabled={busy} onClick={onApprove}><Sparkles size={13} />Approve and build</button>
      <button className="button ghost small" disabled={busy} onClick={onDiscard}>Discard plan</button>
    </div>
  </section>;
}

/** The independent review: Pega's verdict, findings by severity with checklist ids, the brief's trace, what was not verified. */
function ReviewPanel({ review, findings, fresh, trace, notVerified }: { review: string; findings: CustomPackage['findings'] & object; fresh: boolean; trace: ComponentReview['trace']; notVerified: string[] }) {
  const verdict = verdictOf(findings);
  return <div className={`custom-review review-${verdict}`}>
    <strong>Independent review: {VERDICT[verdict]}</strong>
    {!fresh && <small className="field-help">The component changed since this review: run it again.</small>}
    <p>{review.replace(/^(Ready after minor fixes|Ready|Not ready)\.\s*/, '')}</p>
    {findings.length > 0 && <ul className="custom-findings">{findings.map((finding, index) => <li key={`${finding.id}-${index}`} className={finding.severity}>
      <span className="pill">{finding.severity === 'blocker' ? 'Blocker' : finding.severity === 'major' ? 'Major' : 'Minor'} {finding.id}</span> {finding.what}{finding.where ? <em> ({finding.where})</em> : null}{finding.fix ? <small> Fix: {finding.fix}</small> : null}
    </li>)}</ul>}
    {trace.length > 0 && <details><summary>Plan trace</summary><ul>{trace.map(entry => <li key={entry.requirement}>{entry.status === 'met' ? '✓' : entry.status === 'partly' ? '◐' : '✕'} {entry.requirement}{entry.where ? <em> ({entry.where})</em> : null}</li>)}</ul></details>}
    {notVerified.length > 0 && <small className="field-help">Not verified: {notVerified.join('; ')}</small>}
    <small className="field-help">Blockers and Majors go to Fix with AI; the studio's checks still decide whether it can be used.</small>
  </div>;
}
