// "Also publish as…": the same content published as other kinds of Pega component in the same run (a form template
// plus an editable widget and a read-only display, a widget plus a static step screen, a field plus a form template…).
// Shared by Publish to Pega and Export as DX component. The choices are remembered per design and pre-ticked next time,
// so the copies stay in step. All decisions come from src/publish-kinds.ts; this file only keeps the dialog state.
import { Fold } from './Fold';
import { useMemo, useState } from 'react';
import { dxKey, dxSelection, exportDxTarget } from './pega-dx';
import type { DxOptions, DxPackage } from './pega-dx';
import type { Design } from './studio';
import { alsoPublishChoices, rememberAlsoPublish } from './store';
import {
  WIDGET_REGION_NOTE, bindingsOf, dxSelectionFor, mergeAlsoPublish, publishPlan, suggestTargetName, targetLabel, targetNotes, targetShape,
} from './publish-kinds';
import type { PublishBinding, PublishPlan, PublishRecord, PublishSource, PublishTargetId, RecordShape } from './publish-kinds';
import { PublishNotes } from './PublishNotes';

/** One ticked extra target with its name, package, record and plan. */
export interface ExtraTarget {
  target: PublishTargetId;
  options: DxOptions;
  key: string;
  edited: boolean;
  shape: RecordShape;
  pkg?: DxPackage;
  error?: string;
  bindings: PublishBinding[];
  record?: PublishRecord;
  plan: PublishPlan;
  notes: string[];
}

/** The dialog state of Also publish as…: offered targets, ticked ones (remembered per design) and their names. */
export function useAlsoPublish({ design, designId, colors, offered, from, records, designNames, look }: {
  design: Design; designId: string; colors: Record<string, string>; offered: readonly PublishTargetId[];
  from: PublishSource; records: Record<string, PublishRecord>; designNames: Record<string, string>;
  /** The main component's look; extra templates (read-only display, step screens) take the same one. */
  look?: 'theme' | 'design';
}) {
  const [chosen, setChosen] = useState<PublishTargetId[]>(() => alsoPublishChoices(designId));
  const [names, setNames] = useState<Partial<Record<PublishTargetId, DxOptions>>>({});
  const offeredKey = offered.join(',');
  const fromKey = JSON.stringify(from);
  // In the order the tick boxes show them, which is also the order they are published in.
  const extras = useMemo((): ExtraTarget[] => offered.filter(target => chosen.includes(target)).map(target => {
    const shape = targetShape(target, design, from);
    const options = names[target] ?? suggestTargetName(target, design, designId, records, from);
    const key = dxKey(options);
    let pkg: DxPackage | undefined, error: string | undefined;
    const ids = dxSelectionFor(shape, design);
    try { pkg = exportDxTarget(target, design, colors, ids, { ...options, look }); }
    catch (problem) { error = problem instanceof Error ? problem.message : String(problem); }
    const bindings = pkg ? bindingsOf(pkg.files, design) : [];
    const record = records[key];
    const plan = publishPlan(record, { key, designId, kind: shape.kind, variant: shape.variant, selection: shape.selection, whole: shape.whole, bindings, designNames });
    const notes = [...targetNotes(target, dxSelection(design, ids)), ...(shape.kind === 'widget' ? [WIDGET_REGION_NOTE] : [])];
    return { target, options, key, edited: !!names[target], shape, pkg, error, bindings, record, plan, notes };
    // offered and from are compared by value (offeredKey, fromKey): the dialogs build them on every render.
  }), [offeredKey, fromKey, chosen, names, design, designId, colors, records, designNames, look]);

  function toggle(target: PublishTargetId, on: boolean) {
    const next = on ? [...new Set([...chosen, target])] : chosen.filter(item => item !== target);
    setChosen(next);
    rememberAlsoPublish(designId, mergeAlsoPublish(alsoPublishChoices(designId), offered, next));
  }
  function rename(target: PublishTargetId, patch: Partial<DxOptions>) {
    setNames(current => ({ ...current, [target]: { ...(current[target] ?? suggestTargetName(target, design, designId, records, from)), ...patch } }));
  }
  return { offered, chosen, extras, toggle, rename };
}
export type AlsoPublishState = ReturnType<typeof useAlsoPublish>;

/** The tick boxes, and per ticked target its name, key and what publishing it changes in Pega. */
export function AlsoPublish({ state, designNames, properties, disabled }: {
  state: AlsoPublishState; designNames: Record<string, string>; properties?: Record<string, string>; disabled?: boolean;
}) {
  if (!state.offered.length) return null;
  return <Fold openWhen={state.extras.length > 0} summary="Also publish as…"><fieldset className="also-publish" aria-label="Also publish as">
    <p className="field-help">The same content as another kind of Pega component, under its own name.</p>
    {state.offered.map(target => {
      const extra = state.extras.find(item => item.target === target);
      const [, name, tag] = targetLabel(target).match(/^(.*?)(?: \((experimental[^)]*)\))?$/) ?? [];
      return <div key={target} className="also-publish-target">
        <label className="check-label"><input type="checkbox" disabled={disabled} checked={!!extra} onChange={event => state.toggle(target, event.target.checked)} /> {name}{tag && <span className="tag experimental">{tag}</span>}</label>
        {extra && <div className="also-publish-body">
          <div className="field-row">
            <label className="field-label">Organisation<input disabled={disabled} value={extra.options.organization} onChange={event => state.rename(target, { organization: event.target.value })} /></label>
            <label className="field-label">Library<input disabled={disabled} value={extra.options.library} onChange={event => state.rename(target, { library: event.target.value })} /></label>
            <label className="field-label">Component name<input disabled={disabled} value={extra.options.name} onChange={event => state.rename(target, { name: event.target.value })} /></label>
            <label className="field-label">Label in App Studio<input disabled={disabled} value={extra.options.label} onChange={event => state.rename(target, { label: event.target.value })} /></label>
          </div>
          <p className="field-help">Component key: <code>{extra.key}</code></p>
          {extra.error && <p className="field-help" role="alert" style={{ color: 'var(--destructive)' }}>{extra.error}</p>}
          <PublishNotes componentKey={extra.key} record={extra.record} plan={extra.plan} designNames={designNames} notes={extra.notes} edited={extra.edited} properties={properties} disabled={disabled} />
        </div>}
      </div>;
    })}
  </fieldset></Fold>;
}
