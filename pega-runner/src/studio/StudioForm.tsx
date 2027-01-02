// Run in Pega with the design's layout. Pega draws an assignment with its form template (DefaultForm): the fields in a
// column, while the design's other components (headings, KPIs, tables, alerts…) used to appear below the form in
// "Design components". When the design sent with Run in Pega fits the view, the view is drawn as that design instead
// (StudioTemplate: the Cosmos renderer of the studio's Constellation preview), so every component sits where it is on
// the canvas and the design's fields are bound to the case. The view's other fields (a case reference, a field the
// design leaves out, a read-only field) are drawn by Pega inside the design's Pega region. Any other view keeps Pega's
// own form.
import { createElement, useContext, useMemo, useSyncExternalStore } from 'react';
import DefaultForm from '@pega/react-sdk-components/lib/components/template/DefaultForm';
import createPConnectComponent from '@pega/react-sdk-components/lib/bridge/react_pconnect';
import connectToState from '@pega/react-sdk-components/lib/components/helpers/state-utils';
import { getKeyForMappedField, mapStateToProps } from '@pega/react-sdk-components/lib/components/template/DefaultForm/utils';
import { validPreview } from './ConstellationPreview';
import type { PegaFieldState, PreviewNode, PreviewPayload } from './ConstellationPreview';
import { DesignDrawn, getDesign, subscribe } from './design';
import StudioTemplate from './StudioTemplate';
import { DESIGN_FIELD_KINDS, explainField } from './explain-field';
import { HiddenFields, pegaFieldInput, useExplainOn } from './ExplainField';

type Kid = { getPConnect?: () => { getRawMetadata?: () => { type?: string; config?: Record<string, unknown> } } };
type FormProps = { getPConnect: () => any; [key: string]: unknown };

/** A field of the view: its property when it is an editable field ("@P .RecipeTitle" → RecipeTitle), else ''. */
export function editableProperty(kid: Kid): string {
  const config = kid.getPConnect?.().getRawMetadata?.()?.config ?? {};
  if (config.readOnly === true || config.readOnly === 'true' || /DISPLAY_ONLY|LABELS_LEFT/.test(String(config.displayMode ?? ''))) return '';
  const value = config.value;
  return (typeof value === 'string' ? /^@(?:P|PROPERTY)\s+\.([A-Za-z_][\w.]*)$/.exec(value.trim())?.[1] : '') ?? '';
}

const all = (node: PreviewNode): PreviewNode[] => [node, ...node.children.flatMap(all)];
const decorative = new Set(['spacer', 'divider', 'region']);
/** The studio's field kinds (src/studio.ts fieldKinds): only these take a value from the step. Display parts bound to a
 *  property (hero, alert, avatar, gauge…) read the case and need not be fields of the view. */
export const FIELD_KINDS: ReadonlySet<string> = DESIGN_FIELD_KINDS;

/** How the run design draws this form, or null for Pega's own form:
 *  - every field of the design is an editable field of the view (nothing typed into the design is lost);
 *  - the view's other children go into the design's Pega region; without one, every view field must be in the design;
 *  - the design has components besides its fields (otherwise Pega's form already shows everything). */
export function designFor(design: unknown, kids: Kid[]): { preview: PreviewPayload; bound: string[]; rest: number[] } | null {
  const preview = (design as { preview?: unknown } | null)?.preview;
  if (!kids.length || !validPreview(preview)) return null;
  const nodes = all(preview.root);
  const fields = new Set(nodes.filter(node => node.property && FIELD_KINDS.has(node.kind)).map(node => node.property));
  const extras = nodes.some(node => !(node.property && FIELD_KINDS.has(node.kind)) && !node.children.length && !decorative.has(node.kind) && node !== preview.root);
  const region = nodes.some(node => node.kind === 'region');
  const properties = kids.map(editableProperty);
  if (!extras || ![...fields].every(property => properties.includes(property))) return null;
  const rest = properties.flatMap((property, index) => property && fields.has(property) ? [] : [index]);
  if (rest.length && !region) return null;
  return { preview, bound: [...fields], rest };
}

/** Pega's own answer for each view field the design draws (R5): visible (pConn.isVisible(), Pega's documented call),
 *  required and read-only / disabled (getConfigProps resolves their conditions). Never translated:
 *  Pega evaluates its own @E / @W conditions. A JSON string, so a store snapshot compares by value. */
export function pegaStates(kids: Kid[], bound: ReadonlySet<string>): string {
  const out: Record<string, PegaFieldState> = {};
  for (const kid of kids) {
    const property = editableProperty(kid);
    if (!property || !bound.has(property)) continue;
    try {
      const pConnect = (kid as any).getPConnect();
      const config = pConnect.getConfigProps?.() ?? {};
      const yes = (value: unknown) => value === true || value === 'true';
      // Visibility: Pega's documented isVisible() (catalog pconnect-reference-context-component.md:209-227) resolves the
      // field's visibility expression or When condition; it replaces the uncatalogued getComputedVisibility. For a field
      // (no child views) that one only checked the resolved getConfigProps().visibility === false (constellation-core),
      // so a literal false there still hides the field and nothing else changes.
      const visible = pConnect.isVisible?.() !== false && config.visibility !== false;
      out[property] = { visible, required: yes(config.required), readOnly: yes(config.readOnly) || yes(config.disabled) };
    } catch { /* a field Pega cannot resolve keeps the design's own state */ }
  }
  return JSON.stringify(out);
}
const noStore = () => () => undefined;

/** The view metadata config of each field the design draws (by property), as written: the reasons Pega's view gives
 *  for showing, requiring or locking it ("Explain fields"). */
export function pegaConfigs(kids: Kid[], bound: ReadonlySet<string>): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const kid of kids) {
    const property = editableProperty(kid);
    if (!property || !bound.has(property)) continue;
    try { out[property] = kid.getPConnect?.().getRawMetadata?.()?.config ?? {}; } catch { /* not readable: no reasons from Pega's view */ }
  }
  return out;
}

/** Pega's own fields of the view that are hidden now (Pega draws nothing for them), except those the design draws
 *  itself (they are marked in the design instead). Visible = Pega's documented isVisible(), as pegaStates. */
export function hiddenPegaFields(kids: Kid[], drawnByDesign: ReadonlySet<string>): { key: string; explain: () => ReturnType<typeof explainField> }[] {
  return kids.flatMap((kid, index) => {
    try {
      const pConnect = (kid as any).getPConnect();
      const config = pConnect.getRawMetadata?.()?.config ?? {};
      const value = typeof config.value === 'string' ? config.value : '';
      const property = /^@(?:P|PROPERTY)\s+\.([A-Za-z_][\w.]*)$/.exec(value.trim())?.[1] ?? '';
      if (!property || drawnByDesign.has(property)) return [];
      const shown = pConnect.isVisible?.() !== false && config.visibility !== false && config.visibility !== 'false';
      if (shown) return [];
      return [{ key: `${property}-${index}`, explain: () => explainField(pegaFieldInput(pConnect)) }];
    } catch { return []; }
  });
}

// The view's own children drawn by the SDK (as DefaultForm draws them), for the design's Pega region.
const Child = connectToState(mapStateToProps)((props: any) => {
  const { key, visibility, ...rest } = props;
  return createElement(createPConnectComponent(), { ...rest, key, visibility });
});

export default function StudioForm(props: FormProps) {
  const design = useSyncExternalStore(subscribe, getDesign);
  // A form nested in one the design already draws keeps Pega's own form (DesignDrawn, design.ts).
  const inside = useContext(DesignDrawn);
  const pConnect = props.getPConnect();
  let kids: Kid[] = [];
  try { kids = pConnect.getChildren?.()?.[0]?.getPConnect?.().getChildren?.() ?? []; } catch { kids = []; }
  const key = kids.map(kid => editableProperty(kid) || '-').join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const drawn = useMemo(() => (inside ? null : designFor(design, kids)), [design, key, inside]);
  const bound = useMemo(() => new Set(drawn?.bound ?? []), [drawn]);
  // Re-read on every store change: a Pega condition can flip while the user types.
  const store = (window as any).PCore?.getStore?.();
  const pegaText = useSyncExternalStore(store ? (listener: () => void) => store.subscribe(listener) : noStore, () => (drawn ? pegaStates(kids, bound) : '{}'));
  const pega = useMemo(() => JSON.parse(pegaText) as Record<string, PegaFieldState>, [pegaText]);
  const pegaConfig = useMemo(() => (drawn ? pegaConfigs(kids, bound) : undefined), [drawn, bound, key]);
  // "Explain fields": Pega's hidden fields listed after the form (read on every render, so a condition that flips shows).
  const explaining = useExplainOn();
  const hidden = explaining ? <HiddenFields items={hiddenPegaFields(kids, bound)} /> : null;
  // A fragment in both states: switching Explain on or off never redraws the form itself.
  if (!drawn) return <><DefaultForm {...(props as any)} />{hidden}</>;
  return <><div className='sr-studio-form' data-studio-form='design'>
    <StudioTemplate getPConnect={props.getPConnect} bound={bound} preview={drawn.preview} pega={pega} pegaConfig={pegaConfig}>
      {drawn.rest.map(index => <Child key={getKeyForMappedField(kids[index])} {...(kids[index] as object)} />)}
    </StudioTemplate>
  </div>{hidden}</>;
}
