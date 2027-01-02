// The Themes panel ("Look"): one hierarchy for how a screen looks.
//   Kit          the design kit the screen follows (src/design-kits.ts), what this screen changed, apply to a case type
//   Colours      base theme, primary colour, every token (grouped)
//   Type         body and heading fonts
//   Style        spacing, shape (radius, inputs, buttons), surfaces, background and gradient, motion, component styles
// Changes in Colours, Type and Style are this screen's overrides on top of its kit; per-component colours (Properties →
// Style) override the screen.
import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronRight, Copy, Download, Palette, RotateCcw, Sparkles, Trash2, Undo2, Upload, Plus } from 'lucide-react';
import { pegaFontProblems, pegaTheme, pegaThemeFileName } from './pega-theme';
import { branchOf, branchPreference, changedSince, earlierThemeFor, earlierThemeKey, findThemeRules, planPush, pushProblem, pushTarget, readThemeRule, saveThemeRule, targetText, themeNameOf, themeSummary } from './pega-theme-push';
import type { PushTarget } from './pega-theme-push';
import type { ThemeRule } from './pega-theme-push';
import { loadConfig, pegaSession } from './PegaConnect';
import { fontFaceCss, fontFiles, fontSteps, packageFonts, setUploaded, uploadedFonts } from './pega-font-package';
import { strToU8, zipSync } from 'fflate';
import type { Design, StudioNode } from './studio';
import { flatten } from './studio';
import { resolveTheme, themes, tokenGroups } from './themes';
import type { ThemeSettings, ThemeToken } from './themes';
import { readableFixesOf } from './guidelines';
import type { ColourFix } from './readable-colours';
import { EffectsEditor, ComponentsEditor, TypeShapeEditor } from './StyleEditor';
import { Group } from './SectionHead';
import { fontStacks, normalizeStyle, styleLabels } from './style';
import {
  applyKit, approveKit, availableKits, checkKit, detachKit, kitFromDesign, kitRole, kitStatus, listKits, offGrid, overrideLabel, parseKitTheme, rejectKit,
  removeKit, resetToKit, saveKitDraft, screenOverrides, snapSpacing, submitKit, updateToKit,
} from './design-kits';
import type { DesignKit, KitEntry } from './design-kits';
import { loadFlows } from './flow';
import type { CaseFlow } from './flow';
import { loadStoredDesign, saveDesign } from './store';
import { activeSpace } from './scope';
import { approveInSpace, rejectInSpace } from './library-cloud';
import { subscribePulled } from './sync';
import { Badge, Button } from './ui';
import { readStored, readStoredJson, removeStored, writeStored, writeStoredJson } from './storage';

const HEX = /^#[0-9a-f]{6}$/i;
const TAB_KEY = 'constellation-studio.look-tab';
const tabs = [['kit', 'Kit'], ['colours', 'Colours'], ['type', 'Type'], ['style', 'Style']] as const;
type Tab = typeof tabs[number][0];

function ColorField({ label, value, placeholder, onChange, fix, onKeep }: { label: string; value: string; placeholder: string; onChange: (value: string) => void; fix?: ColourFix; onKeep?: (keep: boolean) => void }) {
  return <><label className="field-label">{label}{!value && <span className="inherit-tag">Theme</span>}<div className={`color-field ${value ? '' : 'inherited'}`}>
    <input type="color" value={value || (HEX.test(placeholder) ? placeholder : '#000000')} onChange={event => onChange(event.target.value)} aria-label={`${label} colour`} />
    <input key={value} defaultValue={value} placeholder={placeholder} maxLength={7} onChange={event => { const next = event.target.value.trim(); if (!next || HEX.test(next)) onChange(next); }} aria-label={`${label} hex`} />
    {value && <button type="button" title="Use the theme colour" aria-label={`Reset ${label}`} onClick={() => onChange('')}><RotateCcw size={14} /></button>}
  </div></label>
    {fix && <ReadableMark fix={fix} onKeep={onKeep} />}
  </>;
}

/** Readable by default (point 2): what Pega gets instead of this colour, and the way to keep it as designed. */
function ReadableMark({ fix, onKeep }: { fix: ColourFix; onKeep?: (keep: boolean) => void }) {
  const swatch = (color: string, mode: string) => <span className="readable-swatch" title={`${mode}: ${color}`}><i style={{ background: color }} />{color}</span>;
  if (fix.kept) return <p className="readable-mark kept"><b>{onKeep ? 'Kept as designed' : 'May be hard to read'}</b>{onKeep ? ' though it does not read' : ''} in Pega's {fix.before.light < fix.need ? 'light' : 'dark'} mode ({Math.min(fix.before.light, fix.before.dark)}:1, needs {fix.need}:1). {onKeep && <button type="button" className="link-button" onClick={() => onKeep(false)}>Adjust for readability</button>}</p>;
  return <p className="readable-mark"><b>Adjusted for readability</b> in Pega: {fix.light === fix.dark ? swatch(fix.light, 'light and dark mode') : <>{fix.light === fix.from ? 'as designed' : swatch(fix.light, 'light mode')} in light mode, {swatch(fix.dark, 'dark mode')} in dark mode</>}. {onKeep && <button type="button" className="link-button" onClick={() => onKeep(true)}>Use my colour anyway</button>}</p>;
}

/** A small specimen of the kit: its font, text and page colour, and a button in its colour and corners. */
function Specimen({ theme }: { theme: ThemeSettings }) {
  const colors = resolveTheme(theme), style = normalizeStyle(theme.style);
  const font = fontStacks[style.headingFont === 'body' ? style.font : style.headingFont];
  return <span className="kit-specimen" aria-hidden="true" style={{ background: colors.background, borderColor: colors.border, color: colors.foreground, fontFamily: font || undefined }}>
    Aa<i style={{ background: colors.primary, borderRadius: Math.min(theme.radius, 8) }} />
  </span>;
}

/** Every design id a case type's app draws: step screens, redesigns and app pages. */
function flowDesignIds(flow: CaseFlow): string[] {
  const ids = flow.stages.flatMap(stage => stage.steps.flatMap(step => [step.designId, step.redesignId ?? ''])).concat(Object.values(flow.pages ?? {}));
  return [...new Set(ids.filter(Boolean))];
}

const isDark = (theme: ThemeSettings) => !!themes.find(item => item.id === theme.theme)?.dark;
const fontLabel = (kit: DesignKit) => { const style = normalizeStyle(kit.theme.style); const type = style.components.type; return `${(styleLabels.font as Record<string, string>)[style.headingFont === 'body' ? style.font : style.headingFont]}${type?.base ? ` ${type.base}px` : ''}`; };

export function LookPanel({ design, designId, colors, readOnly, onTheme, onDesign, notify, appShell, openShell, pegaLook, pegaFields }: {
  design: Design; designId: string; colors: Record<ThemeToken, string>; readOnly: boolean;
  /** How the design's template is in Pega (its last publish): with the design's own colours, Colours marks the ones
   *  adjusted for readability (readable-colours.ts). pegaFields: published with Pega's own fields in its card. */
  pegaLook?: 'theme' | 'design'; pegaFields?: boolean;
  onTheme: (patch: Partial<ThemeSettings>) => void; onDesign: (next: Design) => void; notify: (text: string, error?: boolean) => void;
  appShell: { flow: CaseFlow; shellName: string } | null; openShell: () => void;
}) {
  const [tab, setTabState] = useState<Tab>(() => { try { const saved = localStorage.getItem(TAB_KEY); return tabs.some(([id]) => id === saved) ? saved as Tab : 'kit'; } catch { return 'kit'; } });
  const setTab = (next: Tab) => { setTabState(next); writeStored(TAB_KEY, next); };
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision(value => value + 1);
  // Kits a teammate saved, submitted or the owner decided on arrive through sync: show them at once.
  useEffect(() => subscribePulled(() => setRevision(value => value + 1)), []);
  const kits = useMemo(() => availableKits(), [revision]); // eslint-disable-line react-hooks/exhaustive-deps
  const entries = useMemo(() => listKits(), [revision]); // eslint-disable-line react-hooks/exhaustive-deps
  const [open, setOpen] = useState('');
  const [scope, setScope] = useState<'screen' | 'flow'>('screen');
  const [naming, setNaming] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ id: string; note: string } | null>(null);
  const [editing, setEditing] = useState<{ id: string; name: string; description: string; principles: string; useLook: boolean } | null>(null);
  const [themeFilter, setThemeFilter] = useState<'light' | 'dark'>(isDark(design.theme) ? 'dark' : 'light');

  const flow = useMemo(() => loadFlows().find(item => flowDesignIds(item).includes(designId)) ?? null, [designId]);
  // Colours a publish with the design's own colours corrects (or keeps, on request) for Pega's light and dark mode.
  const readable = useMemo(() => pegaLook === 'design' ? readableFixesOf(design, colors, pegaFields !== false) : [], [pegaLook, pegaFields, design, colors]);
  const fixOf = (token: string) => readable.find(fix => fix.token === token);
  const keepColour = (token: string, keep: boolean) => {
    if (readOnly) return;
    const kept = new Set(design.keepColours ?? []);
    if (keep) kept.add(token); else kept.delete(token);
    const next = { ...design, keepColours: [...kept] };
    if (!next.keepColours.length) delete (next as Partial<Design>).keepColours;
    onDesign(next);
    notify(keep ? `${token} is published as designed (${fixOf(token)?.from}); Checks list it.` : `${token} is adjusted for readability again when published.`);
  };
  // "Make it readable for me" (Design.readableColours; 2026-12-08): off = every colour as designed, with a warning.
  const setReadable = (on: boolean) => {
    if (readOnly) return;
    const next = { ...design };
    if (on) next.readableColours = true; else delete next.readableColours;
    onDesign(next);
    notify(on ? 'Colours that would not read in Pega’s light or dark mode are published as the nearest readable shade.' : 'Colours are published as designed; check the step in Pega’s light and dark mode.');
  };
  const overrides = screenOverrides(design);
  const current = design.kit ? kits.find(item => item.kit.id === design.kit!.id)?.kit : undefined;
  const newer = current && design.kit && current.version > design.kit.version ? current : undefined;
  const componentOverrides = flatten(design.root).filter((node: StudioNode) => node.color || node.background || node.borderColor || node.gradient).length;
  const role = kitRole();
  const team = !!activeSpace() && !activeSpace()!.personal;

  function apply(kit: DesignKit) {
    if (readOnly) return;
    if (scope === 'flow' && flow) {
      let done = 0, failed = 0;
      for (const id of flowDesignIds(flow)) {
        if (id === designId) continue;
        try { saveDesign(id, applyKit(loadStoredDesign(id), kit)); done++; } catch { failed++; }
      }
      onDesign(applyKit(design, kit));
      notify(`Applied “${kit.name}” to ${done + 1} screens of ${flow.name}${failed ? ` (${failed} could not be opened)` : ''}.${flow.pages?.shell ? ' The app shell’s look is what the exported app uses.' : ''}`);
    } else {
      onDesign(applyKit(design, kit));
      notify(`This screen now follows “${kit.name}”. Changes you make here are kept as this screen’s own.`);
    }
  }
  const run = async (action: () => unknown, done: string) => { try { await action(); refresh(); notify(done); } catch (error) { notify(error instanceof Error ? error.message : String(error), true); } };

  const groups: [string, { kit: DesignKit; draft: boolean; entry?: KitEntry }[]][] = [
    ['Pega', kits.filter(item => item.kit.id === 'kit-pega-cosmos')],
    ['Light kits', kits.filter(item => item.kit.builtIn && item.kit.id !== 'kit-pega-cosmos' && !isDark(item.kit.theme))],
    ['Dark kits', kits.filter(item => item.kit.builtIn && isDark(item.kit.theme))],
  ];

  // Plain render helpers (not components defined inside this one): rows keep their DOM, and focus, across re-renders.
  function kitRow(item: { kit: DesignKit; draft: boolean; entry?: KitEntry; locked?: boolean }) {
    const { kit } = item;
    const active = design.kit?.id === kit.id;
    const expanded = open === kit.id;
    const checks = checkKit(kit.theme);
    return <li key={kit.id} className={`kit-row ${active ? 'active' : ''} ${expanded ? 'expanded' : ''}`}>
      <button className="kit-head" aria-expanded={expanded} onClick={() => setOpen(expanded ? '' : kit.id)}>
        <Specimen theme={kit.theme} />
        <span className="kit-name"><b>{kit.name}</b><small>{fontLabel(kit)}</small></span>
        {active && <Check size={14} className="kit-current" aria-label="This screen’s kit" />}
        <ChevronRight size={12} className="section-chevron" aria-hidden="true" />
      </button>
      {expanded && <div className="kit-detail">
        {kit.description && <p>{kit.description}</p>}
        {kit.principles.length > 0 && <ul className="kit-principles">{kit.principles.map(rule => <li key={rule}>{rule}</li>)}</ul>}
        {kit.source && <p className="field-help">Principles from the <a href={kit.source.url} target="_blank" rel="noopener noreferrer">{kit.source.name}</a> ({kit.source.licence}). Brand fonts replaced with open-licence ones.</p>}
        {checks.some(check => !check.ok) && <p className="field-help kit-warn">{checks.filter(check => !check.ok).map(check => check.message).join(' · ')}</p>}
        <div className="kit-actions">
          {item.locked ? <span className="field-help">Usable once the owner approves it.</span> : <button className="button primary small" disabled={readOnly} onClick={() => apply(kit)}>{scope === 'flow' && flow ? `Apply to ${flowDesignIds(flow).length} screens` : active ? 'Apply again' : 'Apply to this screen'}</button>}
          {item.entry && libraryActions(item.entry)}
        </div>
      </div>}
    </li>;
  }

  function libraryActions(entry: KitEntry) {
    const status = kitStatus(entry);
    const mine = !entry.author || entry.author === activeSpace()?.user || !activeSpace();
    return <>
      <span className={`kit-status status-${status}`}>{({ draft: 'Draft', submitted: 'Waiting for the owner', approved: team ? 'Approved for the team' : 'Approved', rejected: 'Changes asked' } as const)[status]}{entry.decision?.note ? `: “${entry.decision.note}”` : ''}</span>
      {role !== 'viewer' && status === 'draft' && team && <button className="button ghost small" onClick={() => void run(() => submitKit(entry.id), `Submitted “${entry.draft.name}” for approval.`)}>Submit</button>}
      {role === 'owner' && (status === 'submitted' || (!team && status !== 'approved')) && <button className="button ghost small" onClick={() => void run(() => activeSpace() ? approveInSpace(entry.id) : approveKit(entry.id), `Approved “${entry.draft.name}”.`)}><Check size={13} />Approve</button>}
      {role === 'owner' && team && status === 'submitted' && <button className="button ghost small" onClick={() => setAsking({ id: entry.id, note: '' })}><Undo2 size={13} />Ask for changes</button>}
      {role !== 'viewer' && (mine || role === 'owner') && <button className="button ghost small" onClick={() => setEditing({ id: entry.id, name: entry.draft.name, description: entry.draft.description, principles: entry.draft.principles.join('\n'), useLook: false })}>Edit</button>}
      {role !== 'viewer' && (mine || role === 'owner') && <button className="button ghost small" aria-label={`Delete ${entry.draft.name}`} onClick={() => void run(() => removeKit(entry.id), `Deleted “${entry.draft.name}”. Screens that use it keep their look.`)}><Trash2 size={13} /></button>}
      {editing?.id === entry.id && <form className="kit-edit" onSubmit={event => { event.preventDefault(); const change = editing; void run(() => saveKitDraft({ ...entry.draft, name: change.name, description: change.description, principles: change.principles.split('\n').map(line => line.trim()).filter(Boolean), ...(change.useLook ? { theme: parseKitTheme(JSON.parse(JSON.stringify(design.theme))) } : {}) }), `Saved “${change.name}” as a new draft${entry.approved ? `; version ${entry.approved.version} stays in use until it is approved` : ''}.`); setEditing(null); }}>
        <label className="field-label">Name<input value={editing.name} maxLength={80} onChange={event => setEditing({ ...editing, name: event.target.value })} /></label>
        <label className="field-label">Description<input value={editing.description} maxLength={300} placeholder="One line on the look" onChange={event => setEditing({ ...editing, description: event.target.value })} /></label>
        <label className="field-label">Principles<textarea rows={5} value={editing.principles} placeholder={'One rule per line, e.g.\nOne primary button per screen.'} onChange={event => setEditing({ ...editing, principles: event.target.value })} /></label>
        <label className="check-label"><input type="checkbox" checked={editing.useLook} onChange={event => setEditing({ ...editing, useLook: event.target.checked })} />Take the look from this screen</label>
        <span className="kit-actions"><button className="button primary small" type="submit" disabled={!editing.name.trim()}>Save as new version</button><button className="button ghost small" type="button" onClick={() => setEditing(null)}>Cancel</button></span>
      </form>}
      {asking?.id === entry.id && <form className="library-ask" onSubmit={event => { event.preventDefault(); void run(() => activeSpace() ? rejectInSpace(entry.id, asking.note) : rejectKit(entry.id, asking.note), `Sent “${entry.draft.name}” back for changes.`); setAsking(null); }}>
        <input autoFocus value={asking.note} placeholder="What needs to change?" aria-label="What needs to change" onChange={event => setAsking({ ...asking, note: event.target.value })} />
        <button className="button secondary small" type="submit">Send</button>
      </form>}
    </>;
  }

  if (appShell) return <div className="look-panel">
    <div className="look-note"><Palette size={14} /><p>This screen is part of the app <b>{appShell.flow.name}</b>, which takes its look from its App shell, <b>{appShell.shellName}</b>. The canvas shows that look. Change it in the shell.</p></div>
    <button className="button secondary small" onClick={openShell}><Palette size={14} />Open {appShell.shellName}</button>
  </div>;

  return <div className="look-panel">
    <div className="panel-tabs" role="tablist" aria-label="Look">
      {tabs.map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>)}
    </div>

    {tab === 'kit' && <div className="look-body">
      {design.kit ? <div className="kit-current-card">
        <div className="kit-current-head"><Specimen theme={design.kit.base} /><span><b>{design.kit.name}</b><small>Version {design.kit.version}{current ? '' : ' · no longer in your library'}</small></span></div>
        <ol className="look-layers" aria-label="Where this screen’s look comes from">
          <li><span>Kit</span><b>{design.kit.name}</b></li>
          <li><span>This screen</span><b>{overrides.length ? `${overrides.length} change${overrides.length === 1 ? '' : 's'}` : 'No changes'}</b></li>
          <li><span>Components</span><b>{componentOverrides ? `${componentOverrides} with own colours` : 'None'}</b></li>
        </ol>
        {newer && <div className="kit-update"><Sparkles size={13} /><span>Version {newer.version} is available.</span><button className="button secondary small" disabled={readOnly} onClick={() => { onDesign(updateToKit(design, newer)); notify(`Updated to “${newer.name}” version ${newer.version}; this screen’s changes are kept.`); }}>Update</button></div>}
        {overrides.length > 0 && <Group id="kit-overrides" title="Changed on this screen" summary={`${overrides.length}`}>
          <ul className="override-list">{overrides.map(path => <li key={path}>{overrideLabel(path)}</li>)}</ul>
        </Group>}
        <div className="kit-actions">
          {overrides.length > 0 && <button className="button secondary small" disabled={readOnly} onClick={() => { onDesign(resetToKit(design)); notify(`Back to “${design.kit!.name}”: this screen’s changes are gone (Undo brings them back).`); }}><RotateCcw size={13} />Reset to kit</button>}
          <button className="button ghost small" disabled={readOnly} onClick={() => { onDesign(detachKit(design)); notify('This screen keeps its look but no longer follows a kit.'); }}>Leave kit</button>
        </div>
      </div> : <p className="look-intro">A kit sets the whole look. Change anything after.</p>}

      {flow && <div className="kit-scope" role="radiogroup" aria-label="Apply kits to">
        <span>Apply to</span>
        <div className="segmented-control">
          <button role="radio" aria-checked={scope === 'screen'} className={scope === 'screen' ? 'active' : ''} onClick={() => setScope('screen')}>This screen</button>
          <button role="radio" aria-checked={scope === 'flow'} className={scope === 'flow' ? 'active' : ''} onClick={() => setScope('flow')} title={`Every screen and page of ${flow.name}`}>Case type ({flowDesignIds(flow).length})</button>
        </div>
      </div>}

      {groups.map(([title, items]) => items.length > 0 && <section key={title} className="kit-group" aria-label={title}>
        <h4>{title}<span className="group-count">{items.length}</span></h4>
        <ul className="kit-list">{items.map(item => kitRow(item))}</ul>
      </section>)}

      <section className="kit-group" aria-label="Your kits">
        <h4>{team ? `${activeSpace()!.name} kits` : 'Your kits'}<span className="group-count">{entries.length}</span></h4>
        {entries.length > 0 && <ul className="kit-list">{entries.map(entry => { const usable = kits.find(item => item.entry?.id === entry.id); return kitRow(usable ?? { kit: entry.draft, draft: true, entry, locked: true }); })}</ul>}
        {role !== 'viewer' && (naming === null
          ? <button className="button secondary small" disabled={readOnly} onClick={() => setNaming(`${design.name} look`)}><Plus size={13} />Save this look as a kit</button>
          : <form className="kit-name-form" onSubmit={event => { event.preventDefault(); void run(() => { const entry = saveKitDraft(kitFromDesign(design, naming, current?.principles ?? [])); onDesign(applyKit(design, entry.draft)); }, `Saved “${naming}” as a kit draft. ${team ? 'Submit it when its checks pass; the owner approves it for the team.' : 'Approve it to use it as a finished kit.'}`); setNaming(null); }}>
            <input autoFocus value={naming} maxLength={80} aria-label="Kit name" onChange={event => setNaming(event.target.value)} />
            <button className="button primary small" type="submit"><Upload size={13} />Save</button>
            <button className="button ghost small" type="button" onClick={() => setNaming(null)}>Cancel</button>
          </form>)}
        <p className="field-help">{team ? 'Anyone in the team adds a kit; the owner approves it, then everyone can use it. A new version goes through the same approval, the approved one stays in use meanwhile.' : 'Kits you save here are yours; signed in to a team space, they are shared with the team after the owner approves them.'}</p>
      </section>
      <PegaThemeGroup design={design} notify={notify} onTheme={readOnly ? undefined : onTheme} />
    </div>}

    {tab === 'colours' && <div className="look-body">
      {readable.length > 0 && !design.readableColours && <div className="pt-legibility readable-summary" role="note">
        <p><b>Check Pega's light and dark mode.</b> This design is published with its own colours; {readable.length === 1 ? 'one colour' : `${readable.length} colours`} may be hard to read there: {readable.map(fix => fix.token).join(', ')}. After publishing, open the step in the portal in both modes (theme menu in Pega's header).</p>
        {!readOnly && <button type="button" className="button secondary" onClick={() => setReadable(true)}>Make it readable for me</button>}
      </div>}
      {readable.length > 0 && design.readableColours && <p className="field-help readable-summary">{readable.filter(fix => !fix.kept).length > 0 && <>{readable.filter(fix => !fix.kept).length === 1 ? 'One colour is' : `${readable.filter(fix => !fix.kept).length} colours are`} adjusted for readability in Pega's light and dark mode (this design is published with its own colours): {readable.filter(fix => !fix.kept).map(fix => fix.token).join(', ')}. </>}{readable.some(fix => fix.kept) && <>Kept as designed: {readable.filter(fix => fix.kept).map(fix => fix.token).join(', ')}. </>}{!readOnly && <button type="button" className="link-button" onClick={() => setReadable(false)}>Publish as designed</button>}</p>}
      <div className="look-groups">
        <Group id="look-base" title="Base theme" summary={themes.find(item => item.id === design.theme.theme)?.label} closedByDefault={false}>
          <div className="segmented-control theme-filter" role="radiogroup" aria-label="Light or dark themes">{(['light', 'dark'] as const).map(value => <button key={value} role="radio" aria-checked={themeFilter === value} className={themeFilter === value ? 'active' : ''} onClick={() => setThemeFilter(value)}>{value === 'light' ? 'Light' : 'Dark'}</button>)}</div>
          <div className="theme-grid">{themes.filter(theme => theme.dark === (themeFilter === 'dark')).map(theme => <button key={theme.id} className={`theme-card ${design.theme.theme === theme.id ? 'active' : ''}`} aria-pressed={design.theme.theme === theme.id} disabled={readOnly} onClick={() => onTheme({ theme: theme.id, primary: '' })}>
            <span className="theme-preview" style={{ background: theme.colors.background, borderColor: theme.colors.border }}><i style={{ background: theme.colors.primary }} /><i style={{ background: theme.colors.muted }} /><i style={{ background: theme.colors.accent }} /></span>
            <span>{theme.label}</span>{design.theme.theme === theme.id && <Check size={14} />}
          </button>)}</div>
        </Group>
        <Group id="look-primary" title="Primary colour" summary={colors.primary} closedByDefault={false}>
          <ColorField label="Primary" value={design.theme.overrides?.primary ?? design.theme.primary ?? ''} placeholder={colors.primary} onChange={value => { const nextOverrides = { ...design.theme.overrides }; delete nextOverrides.primary; onTheme({ primary: value, overrides: nextOverrides }); }} />
        </Group>
        {tokenGroups.map(([group, tokens]) => {
          const set = tokens.filter(token => design.theme.overrides?.[token]).length;
          const marked = tokens.filter(token => fixOf(token) && !fixOf(token)!.kept).length;
          return <Group key={group} id={`look-tokens-${group}`} title={group} summary={`${set ? `${set} changed` : 'Theme'}${marked ? ' · adjusted for readability' : ''}`}>
            {tokens.map(token => <ColorField key={token} label={token} value={design.theme.overrides?.[token] ?? ''} placeholder={colors[token]} fix={fixOf(token)} onKeep={readOnly || !design.readableColours ? undefined : keep => keepColour(token, keep)} onChange={value => { const nextOverrides = { ...design.theme.overrides }; if (value) nextOverrides[token] = value; else delete nextOverrides[token]; onTheme({ overrides: nextOverrides }); }} />)}
          </Group>;
        })}
        {!!Object.keys(design.theme.overrides ?? {}).length && <button className="reset-size" onClick={() => onTheme({ overrides: {} })}><RotateCcw size={13} />Reset all colours to the base theme</button>}
      </div>
    </div>}

    {tab === 'type' && <div className="look-body"><TypeShapeEditor part="type" value={design.theme.style} radius={design.theme.radius} onRadius={radius => onTheme({ radius })} onChange={style => onTheme({ style })} /></div>}
    {tab === 'style' && <div className="look-body">
      <TypeShapeEditor part="shape" value={design.theme.style} radius={design.theme.radius} onRadius={radius => onTheme({ radius })} onChange={style => onTheme({ style })}
        offGrid={offGrid(design.root, normalizeStyle(design.theme.style).components.space?.unit ?? 0)}
        onSnap={unit => { if (readOnly) return; const count = offGrid(design.root, unit); onDesign(snapSpacing(design, unit)); notify(`Snapped ${count} spacing value${count === 1 ? '' : 's'} to the ${unit}px grid (Undo brings them back).`); }} />
      <EffectsEditor value={design.theme.style} colors={colors} onChange={style => onTheme({ style })} />
      <ComponentsEditor value={design.theme.style} colors={colors} onChange={style => onTheme({ style })} />
      <p className="field-help">Effects show in Preview, Run in Pega, published Pega forms and the React exports; motion is skipped for people who turn on reduced motion.</p>
    </div>}

    <div className="theme-sample sc-scope" style={{ background: colors.background }} aria-label="Sample"><Button size="sm">Primary</Button><Button size="sm" variant="secondary">Secondary</Button><Button size="sm" variant="outline">Outline</Button><Badge variant="success">Active</Badge></div>
  </div>;
}


/** The screen's look (kit + this screen's changes) as a Pega theme, so Pega's own screens match the studio's. */
/** Replace the Theme Json of an existing theme rule in Pega (never creates one; never Pega's own themes). With branch
 * development on it saves into the operator's branch (merged later in Pega); skipping the branch is an opt-in. */
function PushThemeRule({ json, look, onPushed, notify }: { json: string; look: string; onPushed: () => void; notify: (text: string, error?: boolean) => void }) {
  const lastKey = `constellation-studio.pega-theme-rule.${look}`;
  const [name, setName] = useState(() => { try { return localStorage.getItem(lastKey) ?? ''; } catch { return ''; } });
  const [keys, setKeys] = useState<string[] | null>(null);
  const [rule, setRule] = useState<ThemeRule | null>(null);
  const [plan, setPlan] = useState<{ target?: PushTarget; problem?: string; preference?: { on: boolean; branch: string } } | null>(null);
  const [bypass, setBypass] = useState(false);
  const [previous, setPrevious] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  // The server of the live session the calls go through (not the saved setting: Connect changes that as it is typed).
  const [ruleServer, setRuleServer] = useState('');
  const connection = () => {
    const client = pegaSession();
    if (!client?.connected) throw new Error('Connect to Pega first (status bar → Connect to Pega).');
    return { server: client.server, dx: (path: string, init?: { method?: string; body?: string }) => client.requestRaw(path, init ?? {}) };
  };
  const dx = () => connection().dx;
  const run = async (what: string, work: () => Promise<void>) => {
    setBusy(what); setProblem('');
    try { await work(); } catch (error) { setProblem(error instanceof Error ? error.message : String(error)); } finally { setBusy(''); }
  };
  const open = async (key: string) => {
    setPrevious(null); setBypass(false); setPlan(null);
    const { server, dx: call } = connection();
    const found = await readThemeRule(call, key);
    setRule(found); setRuleServer(server);
    const earlier = earlierThemeFor(readStoredJson<unknown>(earlierThemeKey(server, found), null), server, found);
    const said = (error: unknown) => error instanceof Error ? error.message : String(error);
    const preference = await branchPreference(call).catch((error: unknown) => { setPlan({ problem: said(error) }); return null; });
    if (!preference) return;
    try {
      const target = await planPush(call, found);
      setPlan({ target, preference });
      // Offered only when a save would land in the ruleset the rule was read from (not a branch copy; review).
      setPrevious(target.ruleSet === found.ruleSet ? earlier : null);
    } catch (error) { setPlan({ problem: said(error), preference }); }
  };
  const find = () => run('find', async () => {
    setRule(null); setPrevious(null); setPlan(null); setBypass(false);
    const found = await findThemeRules(dx(), name);
    setKeys(found);
    if (found.length === 1) await open(found[0]);
  });
  const pick = (key: string) => run('read', () => open(key));
  const save = (definition: string, undo: boolean) => run(undo ? 'undo' : 'push', async () => {
    if (!rule) return;
    // Same server as when the rule was read: a reconnect elsewhere since is refused (review).
    const { server, dx: call } = connection();
    const shown = target;
    if (!shown) throw new Error('Checking where Pega would save it… try again in a moment.');
    if (server !== ruleServer) { setRule(null); setPrevious(null); throw new Error('The studio is connected to another Pega server since this theme rule was read, so nothing was saved. Find it again.'); }
    // Re-read first: a change made in Pega since the studio read the rule is never overwritten (review a253ffb).
    const now = await readThemeRule(call, rule.key);
    const changed = changedSince(rule, now);
    if (changed) { setRule(now); setPrevious(null); throw new Error(changed); }
    // A push stores the earlier Theme Json before the save (a save that went through can still throw). It stays only
    // while it can be right: the save landed in the ruleset it was read from, or failed after Pega saved it. Otherwise
    // the record from before comes back (a record is only ever offered while the rule holds exactly what was pushed).
    const key = earlierThemeKey(server, now);
    const before = readStored(key);
    const putBack = () => { if (before === null) removeStored(key); else writeStored(key, before); };
    if (!undo) writeStoredJson(key, { server, ruleSet: now.ruleSet, key: now.key, pushed: definition, earlier: now.definition });
    let went;
    try { went = await saveThemeRule(call, now, definition, undo ? `Formfetti: put back the Theme Json from before the push of ${look}` : `Formfetti: Theme Json from ${look}`, bypass, undo ? now.ruleSet : '', shown); } catch (error) {
      if (!undo) {
        const after = await readThemeRule(call, now.key).catch(() => null);
        // Kept only when the rule now holds the pushed theme (Pega saved it); unreadable or not saved: the one from before.
        if (!after || after.definition.trim() !== definition.trim()) putBack();
      }
      throw error;
    }
    const kept = !undo && went.ruleSet === now.ruleSet;
    if (undo) removeStored(key); else if (!kept) putBack();
    // A push into a branch makes a copy the studio cannot re-read by this key: no put back (undo the branch work in Pega).
    setPrevious(kept ? now.definition : null);
    setRule({ ...now, definition });
    writeStored(lastKey, rule.name);
    if (!undo) onPushed();
    const where = went.mode === 'branch' ? ` in branch ${went.branch} (${went.ruleSet}). Merge the branch in Pega to put it into the ruleset` : ` in ${went.ruleSet}`;
    notify(undo ? `Put back the earlier Theme Json of ${rule.label}${where}.` : `Saved this look into ${rule.label}${where}. Reload the portal to see it (only portals that use ${rule.label} change).`);
  });
  // Skipping the branch is offered only for a rule in a base ruleset while branch development is on.
  const canBypass = !!rule && !!plan?.preference?.on && !!plan.preference.branch && !branchOf(rule.ruleSet);
  const bypassTarget = rule && canBypass && bypass && plan?.preference ? pushTarget(rule, plan.preference, true) : null;
  const target = bypassTarget && !('problem' in bypassTarget) ? bypassTarget : plan?.target;
  const blocked = rule ? pushProblem(rule) || (target ? '' : plan?.problem ?? (plan ? '' : 'Checking where Pega would save it…')) : '';
  const same = rule?.definition.trim() === json.trim();
  return <div className="pega-theme-push">
    <p className="field-help"><b>Push to a theme rule</b>: replace the Theme Json of a theme rule your application already has, without copying and pasting. The studio never creates theme rules and never changes Pega's own themes.</p>
    <form className="pega-theme-push-find" onSubmit={event => { event.preventDefault(); void find(); }}>
      <label htmlFor="pega-theme-rule-name">Theme rule</label>
      <input id="pega-theme-rule-name" value={name} onChange={event => setName(event.target.value)} autoComplete="off" spellCheck={false} />
      <button className="button secondary small" type="submit" disabled={!!busy || !name.trim()}>{busy === 'find' ? 'Finding…' : 'Find'}</button>
    </form>
    {keys && keys.length === 0 && <p className="field-help" role="status">No theme rule named like “{name.trim()}”. Create it in Pega first (Settings → Themes → Add Theme, or ⋮ → Save as on the theme you use).</p>}
    {keys && keys.length > 1 && <ul className="pega-theme-push-list" aria-label="Theme rules found">{keys.map(key => <li key={key}><button className="button ghost small" type="button" disabled={!!busy} onClick={() => void pick(key)} aria-pressed={rule?.key === key}>{themeNameOf(key)} · {key.split(' #')[1] ?? ''}</button></li>)}</ul>}
    {rule && <div className="pega-theme-push-rule" role="status">
      <p><b>{rule.label}</b> in {rule.ruleSet} {rule.version}. Its Theme Json now: {themeSummary(rule.definition)}{same ? ' (the same as this look)' : ''}.</p>
      {blocked && <p className={plan ? 'pega-error' : 'field-help'} role={plan ? 'alert' : 'status'}>{blocked}</p>}
      {canBypass && <label className={`pega-theme-bypass${bypass ? ' on' : ''}`}><input type="checkbox" checked={bypass} disabled={!!busy} onChange={event => setBypass(event.target.checked)} /> Skip branch {plan?.preference?.branch} and save straight into {rule.ruleSet} (not recommended: the change bypasses your branch review and merge)</label>}
      {!blocked && target && <>
        <p className={target.mode === 'bypass' ? 'pega-error' : 'field-help'}>{targetText(rule, target)}{target.mode === 'branch' ? '' : ` Every portal that uses ${rule.label} changes.`}</p>
        <div className="kit-actions">
          <button className="button primary small" type="button" disabled={!!busy || same} onClick={() => void save(json, false)}>{busy === 'push' ? 'Pushing…' : 'Replace its Theme Json'}</button>
          {previous !== null && <button className="button ghost small" type="button" disabled={!!busy} onClick={() => void save(previous, true)}><Undo2 size={13} />{busy === 'undo' ? 'Putting back…' : 'Put back the earlier one'}</button>}
        </div>
      </>}
    </div>}
    {problem && <p className="pega-error" role="alert">{problem}</p>}
  </div>;
}

function PegaThemeGroup({ design, notify, onTheme }: { design: Design; notify: (text: string, error?: boolean) => void; onTheme?: (patch: Partial<ThemeSettings>) => void }) {
  const result = useMemo(() => pegaTheme(design.theme), [design.theme]);
  // A Pega theme only names fonts: one Pega does not ship would show as a fallback in Pega while the studio and published
  // components show it, so the screens would not match. Export only after switching to a font Pega ships, or after the
  // person put the font into Pega with the font package (remembered per Pega server in this browser).
  const server = useMemo(() => { try { return loadConfig().server ?? ''; } catch { return ''; } }, []);
  const [uploaded, setUploadedList] = useState(() => uploadedFonts(server));
  const fontProblems = useMemo(() => pegaFontProblems(normalizeStyle(design.theme.style), uploaded), [design.theme.style, uploaded]);
  const custom = useMemo(() => packageFonts(normalizeStyle(design.theme.style)), [design.theme.style]);
  const [packing, setPacking] = useState(false);
  const fontPackage = async () => {
    setPacking(true);
    try {
      const files = await fontFiles(custom);
      const zip = zipSync({ ...files, 'pyC11nCustomFonts.css': strToU8(fontFaceCss(custom)), 'STEPS.txt': strToU8(fontSteps(custom)) });
      const url = URL.createObjectURL(new Blob([new Uint8Array(zip)], { type: 'application/zip' }));
      Object.assign(document.createElement('a'), { href: url, download: `${custom.map(font => font.family.replace(/[^A-Za-z0-9]+/g, '')).join('-')}-font-package.zip` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify(`Font package ready: ${Object.keys(files).length} font files, pyC11nCustomFonts.css and the steps for Pega.`);
    } catch (error) { notify(`Could not build the font package: ${error instanceof Error ? error.message : String(error)}`, true); }
    finally { setPacking(false); }
  };
  const tick = (family: string, on: boolean) => setUploadedList(setUploaded(server, family, on));
  const useFonts = () => { const style = normalizeStyle(design.theme.style); onTheme?.({ style: { ...style, ...Object.fromEntries(fontProblems.map(problem => [problem.part, problem.use])) } }); notify(`Now using ${[...new Set(fontProblems.map(problem => problem.useFamily))].join(' and ')}, which Pega ships: the studio, your published components and Pega's screens show the same font.`); };
  const json = useMemo(() => JSON.stringify(result.theme, null, 2), [result]);
  const name = design.kit?.name ?? design.name;
  const download = () => {
    const url = URL.createObjectURL(new Blob([json + '\n'], { type: 'application/json' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: pegaThemeFileName(name) });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    remember();
  };
  // The theme last taken to Pega (copied or downloaded) for this look, so a later change says "copy it again".
  const takenKey = `constellation-studio.pega-theme-taken.${name}`;
  const [taken, setTaken] = useState<{ json: string; at: number } | null>(() => { try { return JSON.parse(localStorage.getItem(takenKey) ?? 'null'); } catch { return null; } });
  const remember = () => { const next = { json, at: Date.now() }; setTaken(next); writeStoredJson(takenKey, next); };
  const copy = async () => { try { await navigator.clipboard.writeText(json); remember(); notify('Copied the Pega theme JSON. Paste it into the theme rule\'s Theme Json box in Pega.'); } catch { notify('The browser did not allow copying: use Download.', true); } };
  return <section className="kit-group pega-theme" aria-label="Use in Pega">
    <h4>Use in Pega</h4>
    <p className="field-help">Add this look to Pega as the application's theme ({result.mode}): colours, fonts, type scale, spacing and corner shapes. Pega's own screens and every component published with <b>Follow the app's Pega theme</b> then look like this design.</p>
    <p className="field-help">A theme restyles the whole application. Try it on a copy of your theme first (⋮ → Save as).</p>
    {taken && <p className={`field-help pega-theme-taken${taken.json === json ? ' same' : ''}`} role="status">{taken.json === json ? `Matches the theme you took to Pega on ${new Date(taken.at).toLocaleDateString()}.` : `Changed since you took it to Pega on ${new Date(taken.at).toLocaleDateString()}: copy it again and paste it into the same theme rule.`}</p>}
    {fontProblems.length > 0 && <div className="pega-theme-font" role="alert">
      <p>{fontProblems.map(problem => `${problem.part === 'font' ? 'The text' : 'Headings'} use${problem.part === 'font' ? 's' : ''} ${problem.family}, which Pega does not ship`).join('; ')}. Pega would show a different font, so the theme is not exported. Use a font Pega ships ({fontProblems.map(problem => problem.useFamily).filter((family, index, all) => all.indexOf(family) === index).join(', ')} is the closest) so every screen matches.</p>
      {onTheme && <button className="button primary small" onClick={useFonts}>Use {[...new Set(fontProblems.map(problem => problem.useFamily))].join(' and ')}</button>}
      <p>Or keep it: <b>Font package for Pega</b> gives you the font files, the pyC11nCustomFonts style sheet and the steps to add the font to your application. Once they are in Pega, tick it below and the theme exports with this font.</p>
      <button className="button secondary small" type="button" disabled={packing} onClick={() => void fontPackage()}><Download size={13} />{packing ? 'Building…' : 'Font package for Pega'}</button>
    </div>}
    {custom.length > 0 && <div className="pega-theme-uploaded">
      {custom.map(font => <label key={font.family}><input type="checkbox" checked={uploaded.includes(font.family)} onChange={event => tick(font.family, event.target.checked)} /> I uploaded the font to Pega: {font.family}{server ? '' : ' (connect to Pega to remember it per server)'}</label>)}
      {custom.some(font => uploaded.includes(font.family)) && <p className="field-help">The theme names {custom.filter(font => uploaded.includes(font.family)).map(font => font.family).join(' and ')}: Pega shows it only where the font files and pyC11nCustomFonts are in the application.</p>}
    </div>}
    <div className="kit-actions">
      <button className="button secondary small" disabled={fontProblems.length > 0} onClick={download}><Download size={13} />Download Pega theme</button>
      <button className="button ghost small" disabled={fontProblems.length > 0} onClick={() => void copy()}><Copy size={13} />Copy JSON</button>
    </div>
    {fontProblems.length === 0 && <PushThemeRule json={json} look={name} onPushed={remember} notify={notify} />}
    <Group id="pega-theme-how" title="How to apply it in Pega" summary="">
      <ol className="pega-theme-steps">
        <li>In Pega open the <b>Application</b> menu → <b>Settings → Themes</b>.</li>
        <li><b>Add Theme</b> (or ⋮ → <b>Save as</b> on the theme you use){result.mode === 'dark' ? ', as a dark theme,' : ''} into an unlocked ruleset of your application.</li>
        <li>⋮ → <b>Open</b> the new theme, paste this JSON into <b>Theme Json</b> and save.</li>
        <li>Open <b>Channels → Work Portal → Portal UX</b> and choose it under <b>Portal theming → {result.mode === 'dark' ? 'Dark theme' : 'Light theme'}</b>; save and reload the portal.</li>
      </ol>
      <p className="field-help">The file only holds keys from Pega’s own theme schema (themeOverrides.schema.json), checked for Pega 25.1 and 26.1.</p>
    </Group>
    {result.notes.length > 0 && <ul className="pega-theme-notes">{result.notes.map(note => <li key={note}>{note}</li>)}</ul>}
    <Group id="pega-theme-json" title="Theme JSON" summary={`${json.length.toLocaleString()} characters`}>
      <pre className="pega-theme-json" tabIndex={0}>{json}</pre>
    </Group>
  </section>;
}
