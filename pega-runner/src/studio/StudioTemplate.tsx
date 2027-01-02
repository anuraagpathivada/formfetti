// Renders view templates published from Formfetti inside the React SDK runner.
// Pega's own portal loads published DX components from the server; the React SDK only renders components compiled into
// it, so a view that uses a studio template (e.g. "Studio_Forms_RecipeCaptureForm") would render empty. This component
// draws the studio design itself (the same Cosmos renderer as the studio's Preview → Constellation) and wires every
// bound field to the live case through PConnect: values come from getValue, edits go to updateFieldValue, so Pega's
// assignment buttons (Next/Submit) send them like any other field. Region content configured in App Studio (e.g. list
// editors) renders after the design.
import { Children, createElement, isValidElement, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ComponentType, ReactElement, ReactNode } from 'react';
import { inlineEditProperties } from './Cosmos26';
import ConstellationPreview, { parameterReads, validPreview } from './ConstellationPreview';
import type { EmbeddedForms, PegaFieldState, PickRequest, PreviewNode, PreviewPayload } from './ConstellationPreview';
import { caseLookup, loadAllPages } from './LiveParts';
import { announceAttachments } from './StudioCaseLive';
import { fillAttachmentField } from './StudioChat';
import type { ChatField } from './StudioChat';
import { resolveParameters } from './StudioData';
import type { PickRow } from './StudioWidgets';
import { DesignDrawn, getDesign, getTemplate, isStudioTemplateName, subscribe } from './design';
import { ruleProperties, ruleState, sentWhens, valueProblem, whenRuleName } from './rules';
import { useExplainOn } from './ExplainField';
import type { WhenResult } from './rules';

export { isStudioTemplateName };

interface PConnect {
  getValue: (path: string) => unknown;
  getContextName?: () => string;
  getPageReference?: () => string;
  getStateProps?: () => Record<string, unknown>;
  getConfigProps?: () => Record<string, unknown>;
  getActionsApi: () => { updateFieldValue: (path: string, value: unknown) => void; triggerFieldChange?: (path: string, value: unknown) => void };
}

// A gauge carries its property only to read the case's value: it is never a field (no writes, no pre-filled values).
/** Parts that only show their property's value (a gauge's reading, a classification marking): not fields, so Pega's own
 *  field for the same property stays (the marking hid Pega's dropdown: live 2026-11-30, RC-17005). */
const READS_ONLY = new Set(['gauge', 'classification']);
const fieldsOf = (node: PreviewNode): PreviewNode[] => [...(node.property && !READS_ONLY.has(node.kind) ? [node] : []), ...node.children.flatMap(fieldsOf)];
const allNodes = (node: PreviewNode): PreviewNode[] => [node, ...node.children.flatMap(allNodes)];
/** A Field published from one of your own components (2026-12-09): its design holds that one component, and Pega binds
 *  the Field to whichever property the view places it on (getStateProps().value). The component reads and writes that
 *  property, not the one its design was drawn with. */
export function ownFieldTarget<T extends { root: PreviewNode } | null>(preview: T, bound: ReadonlySet<string>, label = ''): T {
  if (!preview || bound.size !== 1) return preview;
  const own = allNodes(preview.root).filter(node => node.react);
  if (own.length !== 1 || allNodes(preview.root).some(node => node !== own[0] && node.property)) return preview;
  const spec = own[0].react!;
  const first = Object.keys(spec.properties)[0];
  const target = [...bound][0];
  // Pega's field label fills the component's own label setting (a key ending in "label"), as the published Field does.
  const labelKey = Object.keys(spec.settings).find(key => /label$/i.test(key) && !/^aria/i.test(key) && typeof spec.settings[key] === 'string');
  const relabel = !!label && !!labelKey && spec.settings[labelKey!] !== label;
  if (!first || (spec.properties[first] === target && !relabel)) return preview;
  const settings = relabel ? { ...spec.settings, [labelKey!]: label } : spec.settings;
  const swap = (node: PreviewNode): PreviewNode => node === own[0] ? { ...node, react: { ...spec, settings, properties: { ...spec.properties, [first]: target } } } : { ...node, children: node.children.map(swap) };
  return { ...preview, root: swap(preview.root) };
}

/** An own-component Field (see ownFieldTarget) whose component draws no label of its own: the runner draws Pega's field
 *  label around it, as the published Field does with Cosmos' FormField (2026-12-11: the damage map had no label). */
export function ownFieldNeedsLabel(preview: { root: PreviewNode } | null, bound: ReadonlySet<string>): boolean {
  if (!preview || bound.size !== 1) return false;
  const own = allNodes(preview.root).filter(node => node.react);
  if (own.length !== 1 || allNodes(preview.root).some(node => node !== own[0] && node.property)) return false;
  return !Object.keys(own[0].react!.settings).some(key => /label$/i.test(key) && !/^aria/i.test(key) && typeof own[0].react!.settings[key] === 'string');
}

/** The region a published template gives a designed component (templateRegions in the studio's studio.ts). */
export const slotName = (id: string) => `Slot${id.replace(/[^A-Za-z0-9]/g, char => `_${char.charCodeAt(0).toString(16)}_`)}`;
/** "@P .RecipeTitle" → RecipeTitle; anything else ''. */
const propertyOf = (value: unknown): string => (typeof value === 'string' ? /^@(?:P|PROPERTY)\s+\.([A-Za-z_][\w.]*)$/.exec(value.trim())?.[1] : '') ?? '';

type Metadata = { type?: string; name?: string; config?: { value?: unknown; visibility?: unknown }; children?: { config?: { value?: unknown } }[] };
type Connected = { getPConnect?: () => { getRawMetadata?: () => Metadata; getChildren?: () => Connected[] } };
const metadataOf = (item: Connected): Metadata | undefined => { try { return item.getPConnect?.().getRawMetadata?.(); } catch { return undefined; } };
/** A field the view always hides (visibility false in its metadata, e.g. Set up's hidden field for a value the design
 *  only reads). The SDK hides a field by its visibility prop only when it has a condition (react_pconnect: withVisibility
 *  when isConditionExist(); its config props carry the condition's result), so a field hidden outright would show. Read
 *  from the metadata: it never changes, so a region never switches between Pega's element and ours. */
const alwaysHidden = (item: Connected): boolean => { const shown = metadataOf(item)?.config?.visibility; return shown === false || shown === 'false'; };
const isRegion = (metadata: Metadata | undefined) => !!metadata && (metadata.type === 'Region' || (typeof metadata.name === 'string' && Array.isArray(metadata.children)));

/** Pega's content of a view drawn with a studio design, without repeats (like the published template in Pega's portal):
 *  - a designed component's own Slot region (Pega fields mode: Pega's field, configured with its gear) is drawn AT the
 *    designed place instead of the design's control (`placed`, by node id); an empty one leaves the design's control;
 *  - a field in the view's other regions (its Fields list…) that the design already shows is left out; when the design's
 *    control cannot write it (the template does not bind that property), Pega's field moves to the designed place;
 *  - everything else stays, in order (`rest`: drawn at the design's region node, else after the design).
 *  `canWrite`: whether the design's own control for a property writes to the case. */
/** Field kinds the runner draws without writing their value (see canWrite in StudioTemplate). */
export const RUNNER_UNWRITABLE: ReadonlySet<string> = new Set(['fileupload']);
export function arrangeRegions(children: ReactNode, root: PreviewNode, canWrite: (property: string) => boolean, readOnly = false, looks: EmbeddedForms['looks'] = {}): { placed: Record<string, ReactNode>; rest: ReactNode[]; forms: Map<string, string>; pega: Set<string> } {
  const nodes = allNodes(root);
  // A conversation draws its questions itself: their regions are never drawn (as in the published template).
  const drawnNodes = (node: PreviewNode): PreviewNode[] => [node, ...(node.kind === 'conversation' ? [] : node.children.flatMap(drawnNodes))];
  const bySlot = new Map(drawnNodes(root).map(node => [slotName(node.id), node]));
  const placed: Record<string, ReactNode> = {};
  const pega = new Set<string>(); // properties drawn by Pega's own controls at a designed place
  const kids = Children.toArray(children);
  kids.forEach(child => {
    if (!isValidElement<Connected>(child)) return;
    const metadata = metadataOf(child.props);
    const node = metadata?.name ? bySlot.get(metadata.name) : undefined;
    if (!node || !isRegion(metadata) || !metadata?.children?.length) return;
    placed[node.id] = child;
    // Fields directly in the region, or inside Pega's own Group there (a layout published as one Pega group).
    const collect = (item: any) => { const property = propertyOf(item?.config?.value); if (property) pega.add(property); (item?.children ?? []).forEach(collect); };
    metadata.children.forEach(collect);
  });
  // Properties the design draws itself: fields, conversation questions, bound dynamic components.
  const designed = new Map<string, PreviewNode>();
  for (const node of nodes) {
    if (placed[node.id] !== undefined) continue;
    for (const property of [READS_ONLY.has(node.kind) ? '' : node.property, node.widget?.spec.property ?? '', ...(node.chat?.fields.map(field => field.property) ?? [])]) {
      if (property && !designed.has(property)) designed.set(property, node);
    }
    // A reference binds its record's key (.Recipe.pyGUID); Pega's own field for it is the page (.Recipe).
    if (node.kind === 'reference' && node.property.includes('.')) {
      const page = node.property.slice(0, node.property.lastIndexOf('.'));
      if (!designed.has(page)) designed.set(page, node);
    }
  }
  // Regions the design keeps for one of Pega's lists or embedded forms ("Documentation (.Documentation)"): Set up leaves
  // the list in the view's Fields and the published template moves it (fieldsToMove in the studio's studio-export.ts),
  // so the runner does too; without this both lists sat in the first card and the second stayed empty (live M-1005).
  const kept = new Map<string, PreviewNode>();
  for (const node of nodes) {
    const property = node.kind === 'region' && placed[node.id] === undefined ? /\(\.([A-Za-z_][\w.]*)\)$/.exec((node.name ?? '').trim())?.[1] : undefined;
    if (property && !kept.has(property)) kept.set(property, node);
  }
  const keptFor = (item: Connected): PreviewNode | undefined => {
    const meta = metadataOf(item) as { type?: string; config?: Record<string, unknown> } | undefined;
    const config = meta?.config ?? {};
    const shown = [config.value, config.pagelistValue, config.referenceList, meta?.type === 'reference' ? config.context : undefined]
      .filter((value): value is string => typeof value === 'string').map(value => value.trim().replace(/^@(?:P|PROPERTY)\s+/, ''));
    for (const [property, node] of kept) if (placed[node.id] === undefined && shown.some(value => value === `.${property}` || value.startsWith(`.${property}.`))) return node;
    return undefined;
  };
  // Pega's embedded form of a page (Incident details) whose fields the design's own controls cannot save: the form is
  // drawn whole at the page's first designed place, as the published template does (studio-export.ts fieldsToMove), and
  // the page's other places go. The design's fields stood there instead and nothing typed in them was saved (live
  // 2027-01-02, M-9014: location, description, vehicle and driver were lost).
  const formOf = (item: Connected): string => {
    const meta = metadataOf(item) as { type?: string; config?: { context?: unknown } } | undefined;
    const context = /^(?:@P )?\.([A-Za-z_][\w.]*)$/.exec(String(meta?.config?.context ?? ''))?.[1];
    return meta?.type === 'reference' && context ? context : '';
  };
  const childrenOf = (item: Connected): Connected[] => { try { return item.getPConnect?.().getChildren?.() ?? []; } catch { return []; } };
  const formsIn = (items: Connected[]): Connected[] => items.flatMap(item => formOf(item) ? [item] : (metadataOf(item) as { type?: string } | undefined)?.type === 'Group' ? formsIn(childrenOf(item)) : []);
  const formPages = new Set<string>(), named = new Map<string, string>();
  const placeForms = (items: Connected[], draw: (item: Connected, index: number) => ReactNode) => formsIn(items).forEach((item, index) => {
    const page = formOf(item);
    const fields = [...designed].filter(([property, node]) => property.slice(0, Math.max(0, property.lastIndexOf('.'))) === page && node.property === property && !node.chat && !node.widget);
    if (readOnly || formPages.has(page) || !fields.length || fields.some(([property]) => canWrite(property) || pega.has(property))) return;
    formPages.add(page);
    const own = alwaysHidden(item) ? null : designedForm(item, looks[page]);
    if (own) named.set(page, formName(item));
    // cp-form-whole: the section holds this form only, so it goes when Pega hides the form (ConstellationPreview styles).
    const whole = looks[page]?.headed && (own || alwaysHidden(item)) ? 'cp-form cp-form-whole' : 'cp-form';
    fields.forEach(([property, node], at) => { placed[node.id] = at ? null : <div className={whole}>{own ?? draw(item, 1000 + index)}</div>; pega.add(property); });
  });
  // A field of a region: drawn by the design (left out), moved to the designed place, or kept.
  const decide = (property: string): 'drop' | 'place' | 'keep' => {
    if (!property) return 'keep';
    if (pega.has(property)) return 'drop';
    const node = designed.get(property);
    if (!node) return 'keep';
    if (canWrite(property) || (node.property !== property && canWrite(node.property))) return 'drop';
    const same = node.property === property || (node.kind === 'reference' && node.property.startsWith(`${property}.`));
    // A reference is drawn as a dynamic component (its picker) but is a field: Pega's own picker takes its place.
    return same && placed[node.id] === undefined && !node.chat && (!node.widget || node.kind === 'reference') ? 'place' : 'keep';
  };
  const rest: ReactNode[] = [];
  kids.forEach(child => {
    if (!isValidElement<Connected>(child)) { rest.push(child); return; }
    const metadata = metadataOf(child.props);
    if (metadata?.name && bySlot.has(metadata.name) && isRegion(metadata)) return; // a Slot region: placed above, or empty
    if (!isRegion(metadata)) {
      // One field (StudioForm hands over the view's fields themselves).
      const property = propertyOf(metadata?.config?.value);
      placeForms([child.props], item => item === child.props ? child : createElement((child as ReactElement).type as ComponentType<Connected>, item));
      if (formsIn([child.props]).length && formsIn([child.props]).every(item => formPages.has(formOf(item)))) return;
      const own = keptFor(child.props);
      if (own) { placed[own.id] = alwaysHidden(child.props) ? <></> : child; return; }
      const choice = decide(property);
      if (choice === 'keep') { if (!alwaysHidden(child.props)) rest.push(child); }
      else if (choice === 'place') { const node = designed.get(property)!; placed[node.id] = child; pega.add(property); }
      return;
    }
    let items: Connected[] = [];
    try { items = child.props.getPConnect?.().getChildren?.() ?? []; } catch { items = []; }
    // Pega's reference to an embedded page's view (its "Cooking details" sub-form) whose fields the screen already shows
    // one by one: left out, or they show twice (as in the published template; live 26.1.1, 2026-12-08).
    const covered = (item: Connected): boolean => {
      if ((metadataOf(item) as { type?: string } | undefined)?.type === 'Group') { const inside = childrenOf(item); return inside.length > 0 && inside.every(covered); }
      const context = formOf(item);
      if (!context) return false;
      return [...pega, ...designed.keys()].some(property => property.startsWith(`${context}.`));
    };
    // Draw the region's fields the way the SDK draws a region's children (same component as the region), leaving out a
    // field the view always hides (alwaysHidden): drawn, it showed, editable (live 26.1.1, RC-13020).
    const type = (child as ReactElement).type as ComponentType<Connected & { key?: string }>;
    const draw = (item: Connected, index: number) => alwaysHidden(item) ? null : createElement(type, { ...item, key: `${metadata?.name ?? 'region'}-${String(metadataOf(item)?.config?.value ?? '')}-${index}` });
    placeForms(items, draw);
    const moved = new Set<number>();
    items.forEach((item, index) => {
      const own = keptFor(item);
      if (own) { placed[own.id] = draw(item, index) ?? <></>; moved.add(index); }
    });
    const choices = items.map((item, index) => moved.has(index) || covered(item) ? 'drop' as const : decide(propertyOf(metadataOf(item)?.config?.value)));
    // A region the design does not touch stays exactly as Pega draws it, unless the view hides a field in it outright.
    if (choices.every(choice => choice === 'keep')) {
      rest.push(items.some(alwaysHidden) ? <div key={`${metadata?.name ?? 'region'}-all`} className='sr-region-rest' data-region={metadata?.name}>{items.map(draw)}</div> : child);
      return;
    }
    items.forEach((item, index) => {
      if (choices[index] !== 'place') return;
      const property = propertyOf(metadataOf(item)?.config?.value);
      const node = designed.get(property)!;
      // Hidden by Pega: its place stays empty (the design's own control is not drawn instead).
      placed[node.id] = draw(item, index) ?? <></>;
      pega.add(property);
    });
    const keep = items.flatMap((item, index) => choices[index] === 'keep' ? [draw(item, index)] : []);
    if (keep.length) rest.push(<div key={`${metadata?.name ?? 'region'}-kept`} className='sr-region-rest'>{keep}</div>);
  });
  // A section left with nothing but words, because its fields are in a form drawn elsewhere, goes with them.
  const emptied = (node: PreviewNode): boolean => {
    if (placed[node.id] !== undefined) return placed[node.id] === null;
    const gone = node.children.filter(child => !['heading', 'text', 'divider', 'spacer'].includes(child.kind)).map(child => emptied(child));
    if (!['card', 'row', 'column'].includes(node.kind) || !gone.length || gone.includes(false)) return false;
    placed[node.id] = null;
    return true;
  };
  if (formPages.size) emptied(root);
  return { placed, rest, pega, forms: named };
}

/** Pega's own form of an embedded page in the design's columns, without Pega's title where the section has a heading: the same
 *  as the published template (src/studio-export.ts designedForm). Null: drawn as Pega has it. */
function designedForm(item: Connected, look?: { columns: number; headed: boolean }): ReactNode {
  try {
    const reference = item.getPConnect?.() as any, view = reference.getReferencedView()?.config ?? {};
    if (!look || view.template !== 'DefaultForm') return null;
    const metadata = reference.getRawMetadata(), { config } = metadata;
    const inherited = ((config.inheritedProps ?? []) as { prop: string; value: unknown }[]).filter(entry => !look.headed || entry.prop !== 'showLabel');
    return reference.createComponent({ ...metadata, config: {
      ...config, NumCols: String(Math.max(look.columns, Number(view.NumCols) || 1)),
      inheritedProps: look.headed ? [...inherited, { prop: 'showLabel', value: false }] : inherited,
    } });
  } catch { return null; }
}
/** What Pega calls the page: the label on its form in the view. */
function formName(item: Connected): string {
  const label = ((metadataOf(item)?.config?.inheritedProps ?? []) as { prop: string; value: unknown }[]).find(entry => entry.prop === 'label')?.value;
  const words = typeof label === 'string' ? label.replace(/^@L /, '') : '';
  return words.startsWith('@') ? '' : words;
}
/** The design with the page's name above each form that brings several of its sections together (Pega's name, else the
 *  property's). Only for a form drawn without Pega's own title. */
export function withFormTitles(root: PreviewNode, forms: EmbeddedForms | undefined, shown: ReadonlyMap<string, string>): PreviewNode {
  const swaps = Object.entries(forms?.titles ?? {}).filter(([, swap]) => shown.has(swap.page));
  if (!swaps.length) return root;
  const titles = new Map(swaps.map(([id, swap]) => [id, shown.get(swap.page) || swap.title]));
  const visit = (node: PreviewNode): PreviewNode => {
    const own = titles.get(node.children[0]?.id ?? '');
    return { ...node, ...(titles.has(node.id) ? { text: titles.get(node.id)! } : {}), ...(own && node.fold ? { fold: own } : {}), children: node.children.map(visit) };
  };
  return visit(root);
}

/** Pega's list actions on one list property (page instructions sent with the step's Submit). */
interface ListActions { insert: (payload: object, index: number) => void; deleteEntry: (index: number) => void; initDefaultPageInstructions?: (property: string, propertyNames: string[]) => void }
/** Kinds whose value is a list of record keys: Pega's Data Reference "List of records" (multi-select / checkbox group). */
const LIST_KINDS = new Set(['multiselect', 'checkboxgroup']);
/** Properties the design binds to a list of references (several-choice widgets), without the leading dot. */
export const listProperties = (root: PreviewNode): Set<string> => new Set([...allNodes(root).filter(node => node.widget && LIST_KINDS.has(String(node.widget.spec.kind)) && node.widget.spec.property).map(node => String(node.widget!.spec.property)), ...selectedLists(root).map(([property]) => property)]);
/** Selected items bound to a list of references (their × takes a record out of it): [property, record key property]. */
export const selectedLists = (root: PreviewNode): [string, string][] => allNodes(root).flatMap(node => {
  const list = (node.data?.spec as { list?: { property?: unknown; keyField?: unknown } } | undefined)?.list;
  return node.kind === 'selecteditems' && list && typeof list.property === 'string' && list.property ? [[list.property, typeof list.keyField === 'string' && list.keyField ? list.keyField : 'pyGUID'] as [string, string]] : [];
});

/** The record key of one entry of a list of references ({ pyGUID } page or a plain key). */
const entryKey = (entry: unknown, keyProperty: string): string => entry && typeof entry === 'object' ? String((entry as Record<string, unknown>)[keyProperty] ?? '') : typeof entry === 'string' ? entry : '';
/**
 * Writes the chosen keys to a list of references the way Pega's own Checkbox group and Multiselect do (React SDK
 * instructions-utils: setReferenceList, initDefaultPageInstructions, then insert / deleteEntry on the list's actions), so
 * the step's Submit sends them as page instructions: a removed key → DELETE of its entry (last first), an added key →
 * INSERT of { pyGUID: key } at the end. A list put in content with updateFieldValue is not submitted (seen live
 * 2026-11-26, RC-12009). The list's own PConnect comes from PCore.createPConnect on the view's context, page and view
 * name, and is registered in the form's context tree the way the React bridge registers a rendered field.
 * Returns false when Pega's list actions are not available (the caller then falls back to updateFieldValue), and
 * 'not-in-view' when the step's view does not contain the list: Pega's DX API refuses page instructions for a list the
 * view does not reference (400 "Invalid request data" for the whole Submit, seen live 2026-11-26 on RC-12014/12015), and
 * the step's case data then has no value for it at all (a list in the view comes as [] at least).
 */
export function writeReferenceList(pConnect: PConnect, property: string, keys: string[], pcore: any = (window as any).PCore, started?: Set<string>, keyProperty = 'pyGUID'): boolean | 'not-in-view' {
  const list = `.${property}`;
  if (pConnect.getValue(list) === undefined) return 'not-in-view';
  let actions: ListActions | undefined;
  try {
    const view = pConnect as any;
    const viewName = view.viewName || view.getConfigProps?.()?.name || view.getCurrentView?.();
    const created = pcore?.createPConnect?.({ meta: { type: 'Multiselect', config: { selectionMode: 'multi', selectionList: `@P ${list}`, referenceList: `@P ${list}`, selectionKey: `.${keyProperty}` } }, options: { context: pConnect.getContextName?.(), pageReference: pConnect.getPageReference?.(), referenceList: list, viewName } });
    const listConnect = created?.getPConnect ? created.getPConnect() : created;
    // Pega's Submit only sends instructions for lists registered in the form's context tree (core
    // buildPageInstructionsByContext); the React bridge registers a field there through getConfigProps +
    // populateAdditionalProps on render (updateContextTree → addPageListNode under the view's name). Without it the
    // Submit body was `pageInstructions: []` (live 2026-11-26, RC-12011/12012).
    const props = {};
    listConnect?.getConfigProps?.(props);
    listConnect?.populateAdditionalProps?.(props);
    listConnect?.setReferenceList?.(list);
    actions = listConnect?.getListActions?.();
  } catch { actions = undefined; }
  if (!actions || typeof actions.insert !== 'function' || typeof actions.deleteEntry !== 'function') return false;
  if (!started?.has(property)) { actions.initDefaultPageInstructions?.(list, []); started?.add(property); }
  const before = pConnect.getValue(list);
  const current = (Array.isArray(before) ? before : []).map(entry => entryKey(entry, keyProperty));
  const wanted = [...new Set(keys.map(String).filter(Boolean))];
  const removed = current.map((key, index) => ({ key, index })).filter(entry => !wanted.includes(entry.key)).map(entry => entry.index).sort((a, b) => b - a);
  removed.forEach(index => actions!.deleteEntry(index));
  let at = current.length - removed.length;
  wanted.filter(key => !current.includes(key)).forEach(key => actions!.insert({ [keyProperty]: key }, at++));
  return true;
}

/** The studio's per-node setting prefix in a published template (pega-components.ts nodeHash: FNV-1a 64-bit of the
 *  node id), e.g. field<hash>DataPageParameters for a choice field's App Studio settings (pega-fields.ts). */
export function nodeHash(id: string): string {
  let hash = BigInt('14695981039346656037');
  for (let index = 0; index < id.length; index++) hash = BigInt.asUintN(64, (hash ^ BigInt(id.charCodeAt(index))) * BigInt('1099511628211'));
  return hash.toString(16).padStart(16, '0');
}
const DATA_PAGE = /^D_[A-Za-z0-9_]{1,100}$/;
const PATH = /^[A-Za-z_][\w.]{0,120}$/;
/**
 * Records of a data page for a picker or a choice field in the runner, through Pega's own data page API as the
 * signed-in user (R16): in the view's context; with the field's settings as the published template has them (App
 * Studio's data page, parameters, key and label for a choice field replace the design's, as the template's field reads
 * them from its props), else the design's; "@P .Property" parameters read the case (StudioData resolveParameters) and
 * wait for a value; every page up to 500 records, paged by Pega's totalCount (probe 13).
 */
export async function pickRows(source: PickRequest, getPConnect?: () => any): Promise<PickRow[]> {
  let config: Record<string, unknown> = {};
  try { config = (source.nodeId && getPConnect?.().getConfigProps?.()) || {}; } catch { config = {}; }
  const prefix = source.nodeId ? `field${nodeHash(source.nodeId)}` : '';
  const setting = (name: string, valid: RegExp) => { const value = prefix ? String(config[`${prefix}${name}`] ?? '').trim() : ''; return valid.test(value) ? value : ''; };
  const dataPage = setting('DataPageName', DATA_PAGE) || source.dataPage;
  const keyProperty = setting('KeyProperty', PATH) || source.keyProperty;
  const labelProperty = setting('LabelProperty', PATH) || source.labelProperty;
  const parameters = prefix && typeof config[`${prefix}DataPageParameters`] === 'string' ? String(config[`${prefix}DataPageParameters`]) : source.parameters ?? '';
  const { params, missing } = resolveParameters(parameters, getPConnect ? caseLookup(getPConnect) : () => undefined);
  if (missing.length) throw new Error(`Waiting for ${missing.map(path => '.' + path).join(', ')} on the case.`);
  let context = 'app/primary';
  try { context = String(getPConnect?.().getContextName?.() || context); } catch { /* the primary container */ }
  const rows = await loadAllPages(dataPage, context, params, 500);
  const read = (row: unknown, path: string) => path.split('.').reduce((value: any, key) => value?.[key], row);
  const text = (value: unknown) => value === undefined || value === null || typeof value === 'object' ? '' : String(value);
  return rows.map(row => ({
    label: text(read(row, labelProperty)) || text(read(row, keyProperty)),
    value: text(read(row, keyProperty)),
    extra: source.columns.map(column => text(read(row, column))),
  })).filter(row => row.value);
}

/** Case properties the published template binds (its PROPERTY settings), without the leading dot. */
export function boundProperties(state: Record<string, unknown>): Set<string> {
  return new Set(Object.values(state).filter((value): value is string => typeof value === 'string' && /^\.[A-Za-z_][\w.]*$/.test(value)).map(value => value.slice(1)));
}

/** Every case property a design draws or binds: fields, gauges, dynamic components, conversation questions, a range's
 *  upper end. */
function designedProperties(root: PreviewNode): Set<string> {
  const found = new Set<string>();
  for (const node of allNodes(root)) {
    [node.property, String(node.widget?.spec.property ?? ''), ...(node.chat?.fields.map(field => field.property) ?? [])].forEach(property => { if (property) found.add(property); });
    const upper = typeof node.options?.upperProperty === 'string' ? node.options.upperProperty.trim().replace(/^@P\s+/, '').replace(/^\./, '') : '';
    if (upper) found.add(upper);
  }
  return found;
}
/** The component name a design gets when published with the studio's defaults (studio.ts templateDefaults + pascal:
 *  "Recipe capture form" → RecipeCaptureForm, the last part of <Org>_<Library>_<Name>). */
const defaultTemplateName = (designName: string) => designName.replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map(word => word[0].toUpperCase() + word.slice(1)).join('').replace(/^[^A-Za-z]+/, '') || 'Form';

/**
 * The design to draw for a template whose own design has not reached this runner (published from another browser):
 * the studio design sent with "Run in Pega", only when it is this template's design (R14). That is when its default
 * component name is the template's name, or when every case property the template binds (its PROPERTY settings) is one
 * the design draws. A template that binds nothing (Pega fields mode) or binds a property the design lacks is another
 * design: drawing the open one there showed the wrong screen and wrote its fields to the wrong step.
 */
export function previewFor(design: unknown, bound: Set<string>, name?: string): PreviewPayload | null {
  const preview = (design as { preview?: unknown } | null)?.preview;
  if (!validPreview(preview)) return null;
  if (name && name.split('_')[2] === defaultTemplateName(preview.name)) return preview;
  const drawn = designedProperties(preview.root);
  return bound.size > 0 && [...bound].every(property => drawn.has(property)) ? preview : null;
}

type TemplateProps = { getPConnect: () => PConnect; children?: ReactNode; readOnly?: unknown; displayMode?: unknown };

/** True when the view must only show case data: a Read-only display template (library part "Details", e.g.
 *  Studio_Details_RecipeSummary) or a view Pega draws read-only (readOnly or a displayMode such as DISPLAY_ONLY /
 *  LABELS_LEFT). Such a view is never drawn as an editable form: no inputs, no pre-filled values registered, no writes. */
export function isReadOnlyView(name: string | undefined, props: { readOnly?: unknown; displayMode?: unknown }, config: Record<string, unknown> = {}): boolean {
  if (name && name.split('_')[1] === 'Details') return true;
  const on = (value: unknown) => value === true || value === 'true';
  const mode = (value: unknown) => typeof value === 'string' && value.trim() !== '';
  return on(props.readOnly) || mode(props.displayMode) || on(config.readOnly) || mode(config.displayMode);
}

const byName = new Map<string, (props: TemplateProps) => ReactNode>();
/** The component the SDK renders for a studio template name: StudioTemplate, told which template it draws. */
export function templateComponent(name: string) {
  let component = byName.get(name);
  if (!component) {
    component = (props: TemplateProps) => <StudioTemplate {...props} name={name} />;
    Object.defineProperty(component, 'name', { value: name });
    byName.set(name, component);
  }
  return component;
}

/** Whether Pega's own control for the property is in the form's tree (Pega then runs its checks). */
function isHeld(pConnect: { getContextName?: () => string; getPageReference?: () => string }, property: string): boolean {
  try { return Boolean((window as any).PCore?.getContextTreeManager?.()?.isFieldExists?.(pConnect.getContextName?.(), `${pConnect.getPageReference?.() ?? ''}.${property}`)); } catch { return false; }
}
/** Properties of drawn fields that are hidden now: by their own "shown when", a component's around them, or Pega's own
 *  visibility for the property (R5). */
export function hiddenFields(root: PreviewNode, get: (property: string) => unknown, pega?: Record<string, PegaFieldState>, when?: WhenResult): string[] {
  const found = new Set<string>();
  const shownSomewhere = new Set<string>();
  const walk = (node: PreviewNode, shown: boolean) => {
    const here = shown && ruleState(node.rules, false, get, when).visible && (node.property ? pega?.[node.property]?.visible !== false : true);
    if (node.property && !READS_ONLY.has(node.kind)) (here ? shownSomewhere : found).add(node.property);
    node.children.forEach(child => walk(child, here));
  };
  walk(root, true);
  // A property another, visible part still shows is not hidden (two parts bound to one property).
  return [...found].filter(property => !shownSomewhere.has(property));
}
let submitChecks = 0;
/** Puts a drawn field into Pega's context tree with its own validator, so Pega's Submit (isFormValid) runs the design's
 *  checks, exactly as the published template does (studioSubmitCheck in the studio's studio.ts; blocked Submit live on
 *  26.1, 2026-11-24). A field Pega already holds (its own control for the property) is left to Pega. These are private
 *  PCore APIs: without them the checks only show. Returns the clean-up. */
export function submitCheck(pConnect: { getContextName?: () => string; getPageReference?: () => string; getValue: (path: string) => unknown }, property: string, label: string, problem: () => string): (() => void) | undefined {
  const PCore = (window as any).PCore;
  const tree = PCore?.getContextTreeManager?.();
  const forms = PCore?.getFormUtils?.();
  if (!tree?.addFieldNode || !tree.removeFieldNode || !forms?.setCustomValidator) return undefined;
  try {
    const context = pConnect.getContextName?.();
    const page = pConnect.getPageReference?.() ?? '';
    const field = `.${property}`;
    if (!context || tree.isFieldExists?.(context, page + field)) return undefined;
    submitChecks += 1;
    const type = `studiocheck${submitChecks}${property.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
    forms.setCustomValidator(type, () => problem() || null);
    tree.addFieldNode(context, page, 'StudioChecks', field, pConnect.getValue(field) ?? '', { context, pageReference: page, propertyName: field, label, value: `@P ${field}`, componentName: type });
    return () => {
      try { forms.setCustomValidator(type, () => null); tree.removeFieldNode(context, page, 'StudioChecks', field); } catch { /* the form is gone */ }
    };
  } catch { return undefined; }
}

/** Pega's own lock on a property for this person (an access control policy masks its value): its field metadata says
 *  read-only. Pega's fields follow it by themselves; the design's fields read it here. */
export function pegaLocks(pConnect: any, property: string): boolean {
  try { return [pConnect.getFieldMetadata?.(property)].flat().some((entry: any) => entry?.isReadOnly === true); } catch { return false; }
}

/** `bound` and `preview` come from StudioForm (a Pega form view drawn with the run design); a template reads its own. */
const noStore = () => () => undefined;
type StudioTemplateProps = TemplateProps & { name?: string; bound?: Set<string>; preview?: PreviewPayload; pega?: Record<string, PegaFieldState>; pegaConfig?: Record<string, Record<string, unknown>> };
/** Where a design is drawn, everything inside it is marked DesignDrawn, so a Pega form nested in it keeps Pega's own
 *  form. A template that draws only Pega's regions (no design here yet, or a read-only view without one) marks nothing. */
export default function StudioTemplate(props: StudioTemplateProps) {
  const pConnect = props.getPConnect();
  const design = useSyncExternalStore(subscribe, getDesign);
  // "Explain fields" (ExplainField.tsx): the design's fields get a Why? button while it is on.
  const explainActive = useExplainOn();
  const explain = useMemo(() => (explainActive ? { pegaConfig: props.pegaConfig } : undefined), [explainActive, props.pegaConfig]);
  let config: Record<string, unknown> = {};
  try { config = pConnect.getConfigProps?.() ?? {}; } catch { config = {}; }
  const readOnly = isReadOnlyView(props.name, props, config);
  const state = pConnect.getStateProps?.() ?? {};
  const bound = props.bound ?? boundProperties(state);
  const boundKey = [...bound].sort().join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  // The design published under this template's name (sent with Run in Pega from any design), else the open design.
  const fieldLabel = typeof config.label === 'string' ? config.label : '';
  const preview = useMemo(() => ownFieldTarget(props.preview ?? (props.name ? getTemplate(props.name) : null) ?? previewFor(design, bound, props.name), bound, fieldLabel), [design, boundKey, props.name, props.preview, fieldLabel]);
  // Which published screen is drawn: the key, only when the design came from the runner's store under this template's
  // own name (not the open design's fallback). Release B08 live core attempt 5 (2026-12-19): the runner draws published
  // screens itself and never loads /components/<Key>.js, so this marker is the runner's evidence of the drawn key.
  const storedKey = useMemo(() => (!props.preview && props.name && getTemplate(props.name) ? props.name : ''), [props.name, props.preview, design]); // design: Run in Pega delivers the store with it (Fable h19 item 2)
  const keyMark = storedKey ? { 'data-studio-template-key': storedKey } : {};
  // The design's own controls write only properties the template binds (all, when it binds none).
  // Kinds the runner draws but cannot write yet (file upload is not wired; rating, tags and range write since R1):
  // their property stays with Pega's own field when the view has one, never replaced by a control that saves nothing.
  const unwritable = useMemo(() => new Set(preview ? allNodes(preview.root).filter(node => RUNNER_UNWRITABLE.has(node.kind) && node.property).map(node => node.property) : []), [preview]);
  // Pega's answer per field (StudioForm), plus the properties Pega locks for this person: shown, never asked for.
  const pega = { ...props.pega };
  if (preview) for (const item of fieldsOf(preview.root)) if (pegaLocks(pConnect, item.property)) pega[item.property] = { visible: pega[item.property]?.visible ?? true, required: false, readOnly: true };
  // Pega masks this property for this person (its field metadata says read-only): shown, never written. Pega accepts the
  // mask as a new value, so sending it back would destroy the real one (live 26.1.2, 2026-12-30).
  const canWrite = (property: string) => !readOnly && !pegaLocks(pConnect, property) && !unwritable.has(property) && (bound.size === 0 || bound.has(property));
  // Pega's regions without repeats: a field's own Slot region at the designed place, the rest once (see arrangeRegions).
  const arranged = preview ? arrangeRegions(props.children, preview.root, canWrite, readOnly, preview.forms?.looks) : { placed: {}, rest: Children.toArray(props.children), pega: new Set<string>(), forms: new Map<string, string>() };
  const titled = preview ? withFormTitles(preview.root, preview.forms, arranged.forms) : undefined;
  const regions = arranged.rest;
  // Edits are buffered and written on blur or after a short pause, like Pega's own SDK fields (which update on blur):
  // writing every keystroke re-renders the whole view and can drop typed characters.
  const pending = useRef(new Map<string, unknown>());
  const timer = useRef<number | undefined>(undefined);
  // Lists of references (checkbox group, multi-select): written at once through Pega's list actions (page instructions).
  const lists = useMemo(() => preview ? listProperties(preview.root) : new Set<string>(), [preview]);
  // Each list's record key property (the part's "Record key property"; pyGUID unless set).
  const listKeys = useMemo(() => new Map(preview ? allNodes(preview.root).filter(node => node.widget && LIST_KINDS.has(String(node.widget.spec.kind))).map(node => [String(node.widget!.spec.property), String((node.widget!.spec as { keyProperty?: string }).keyProperty || 'pyGUID')] as [string, string]).concat(selectedLists(preview.root)) : []), [preview]);
  const listsStarted = useRef(new Set<string>());
  // Properties the design's controls cannot save on this step (not in the view): told under the form, never sent.
  const [unsaved, setUnsaved] = useState<string[]>([]);
  const flush = () => {
    window.clearTimeout(timer.current);
    const actions = pConnect.getActionsApi();
    pending.current.forEach((value, property) => {
      actions.updateFieldValue(`.${property}`, value);
      actions.triggerFieldChange?.(`.${property}`, value);
    });
    pending.current.clear();
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  // Pickers and choice fields load their records in this view's context, with its settings (R16); stable per view.
  const connectRef = useRef(props.getPConnect);
  connectRef.current = props.getPConnect;
  const loadPicks = useMemo(() => (source: PickRequest) => pickRows(source, () => connectRef.current()), []);
  useEffect(() => () => flushRef.current(), []);
  // Pega's assignment buttons (Next, Submit, Save for later) send the step with the store as it is when their click
  // handler runs (React SDK Assignment.js: finishAssignment on the button's onClick). A value still buffered when focus
  // never left the design (a date chosen in a picker drawn outside it, a script's .click() — probe 11: no blur, value
  // not saved) is written first: a click anywhere, caught on the document before React's handlers run (R15).
  useEffect(() => {
    // …and a field the written values now hide drops its typed value before Pega sends the step (probe 8).
    // …and the design's value checks on fields Pega holds go to its message manager at once (not one render later), so
    // the Submit this click starts already sees them (review item 8).
    const before = () => { if (pending.current.size) { flushRef.current(); dropHidden.current(); syncHeld.current(); } };
    document.addEventListener('click', before, true);
    return () => document.removeEventListener('click', before, true);
  }, []);
  // A case drawn by studio-published screens replaces the "Design components" panel (the components of whichever design
  // was run) for the rest of that case, including steps Pega draws itself; StudioRunner clears it for the next case.
  useEffect(() => {
    if (preview) document.documentElement.dataset.studioTemplate = 'on';
  }, [preview]);
  // Values Pega pre-filled (e.g. a default "today" date) are shown; register them once so they are submitted like
  // values in Pega's own fields, not only the ones the user edits.
  const registered = useRef(false);
  useEffect(() => {
    if (!preview || readOnly || registered.current) return;
    registered.current = true;
    const actions = pConnect.getActionsApi();
    for (const item of fieldsOf(preview.root)) {
      if (bound.size > 0 && !bound.has(item.property)) continue;
      if (arranged.pega.has(item.property)) continue; // Pega's own control holds (and submits) this one
      if (pegaLocks(pConnect, item.property)) continue; // a masked value is never sent back
      if (lists.has(item.property)) continue; // a list Pega already holds is submitted as it is (no instructions needed)
      const value = pConnect.getValue(`.${item.property}`);
      if (value !== undefined && value !== null && value !== '') actions.updateFieldValue(`.${item.property}`, value);
    }
  });
  // Current case values for the bound fields (numbers, booleans and dates as Pega stores them).
  // Plus every property a rule reads ("show when .Decision is Rejected"), also ones that are not fields of this view.
  const ruleReads = preview ? rulePropertiesOf(preview.root) : [];
  // Gauges and bound displays (metric, badge, avatar…) show the case's value (read-only), not their sample.
  const gaugeReads = (node: PreviewNode): string[] => [...((node.kind === 'gauge' || node.kind === 'classification') && node.property ? [node.property] : []), ...(node.boundProperty ? [node.boundProperty] : []), ...inlineEditProperties(node), ...node.children.flatMap(gaugeReads)];
  // `{.Property}` in designed text shows the case value (as published templates do), so those properties are read too.
  // Also in a snapshot's markup and in text options (a "When clicked" target such as case:{.OtherCaseID}) (R12).
  const textReads = (node: PreviewNode): string[] => [...[...`${node.text ?? ''} ${node.detail ?? ''} ${node.html ?? ''} ${Object.values(node.options ?? {}).filter(value => typeof value === 'string').join(' ')}`.matchAll(/\{\.([A-Za-z_][\w.]*)\}/g)].map(match => match[1]), ...node.children.flatMap(textReads)];
  // A range's upper end is a second property (the part's "Upper value property").
  const upperReads = (node: PreviewNode): string[] => [...(node.kind === 'range' && typeof node.options?.upperProperty === 'string' && node.options.upperProperty.trim() ? [node.options.upperProperty.trim().replace(/^@P\s+/, '').replace(/^\./, '')] : []), ...node.children.flatMap(upperReads)];
  // Data page parameters of pickers and choice fields ("@P .Property") read the case too, so a change reloads them.
  const parameterReadsOf = (node: PreviewNode): string[] => [...(typeof node.options?.dataPageParameters === 'string' ? parameterReads(node.options.dataPageParameters) : []), ...node.children.flatMap(parameterReadsOf)];
  const reads = !preview ? [] : [...new Set([...parameterReadsOf(preview.root), ...upperReads(preview.root), ...fieldsOf(preview.root)
    .filter(item => readOnly || bound.size === 0 || bound.has(item.property) || lists.has(item.property))
    .map(item => item.property), ...ruleReads, ...gaugeReads(preview.root), ...textReads(preview.root)])];
  const readNow = () => JSON.stringify(Object.fromEntries(reads
    .map(property => [property, pConnect.getValue(`.${property}`)])
    .filter(([, value]) => value !== undefined && value !== null && value !== '')));
  const store = (window as any).PCore?.getStore?.();
  // Fresh on every store change (R6): a value Pega changes (its own field in a region, a refresh) reaches rules, gauges
  // and {.Property} text. Values typed in the design's own fields still win until written (ConstellationPreview).
  const valuesText = useSyncExternalStore(store ? (listener: () => void) => store.subscribe(listener) : noStore, readNow);
  const values = useMemo(() => JSON.parse(valuesText) as Record<string, unknown>, [valuesText]);
  // Pega's When rule results for this step (sent with it: the store's context_data summary_of_when_conditions__, live
  // 26.1.1); a When rule Pega did not send is not applied here (rules.ts sentWhens).
  const whensText = useSyncExternalStore(store ? (listener: () => void) => store.subscribe(listener) : noStore, () => {
    try { return JSON.stringify((window as any).PCore?.getStore?.()?.getState?.()?.data?.[pConnect.getContextName?.() ?? '']?.context_data?.caseInfo?.content?.summary_of_when_conditions__ ?? {}); } catch { return '{}'; }
  });
  const when = useMemo(() => sentWhens(JSON.parse(whensText)), [whensText]);
  // Like Pega's own fields (probe 8, live 26.1; user decision 2026-11-27): a drawn field its condition (or a component
  // around it) hides goes back to the value the step opened with, so a value typed before it was hidden is dropped and
  // not submitted.
  // The value each property had when it was first read with the design here (not before the design arrived).
  const opened = useRef(new Map<string, unknown>());
  if (preview) for (const property of reads) if (!opened.current.has(property)) opened.current.set(property, values[property]);
  const dropHidden = useRef(() => undefined as void);
  dropHidden.current = () => {
    if (!preview || readOnly) return;
    const get = (property: string) => (pending.current.has(property) ? pending.current.get(property) : pConnect.getValue(`.${property}`));
    const plain = (value: unknown) => (value === undefined || value === null ? '' : value);
    for (const property of hiddenFields(preview.root, get, pega, when)) {
      if (!canWrite(property) || arranged.pega.has(property) || lists.has(property) || !opened.current.has(property)) continue;
      pending.current.delete(property);
      // A hidden field is neither checked nor submitted: a message from an earlier Submit goes with it (live RC-14010:
      // "Oven required is required." stayed in the banner after Difficulty hid the field). Same call as the held checks.
      try { (window as any).PCore?.getMessageManager?.()?.clearMessages({ type: 'error', ...targetOf(property) }); } catch { /* older Pega */ }
      const before = opened.current.get(property);
      if (JSON.stringify(plain(pConnect.getValue(`.${property}`))) === JSON.stringify(plain(before))) continue;
      try { pConnect.getActionsApi().updateFieldValue(`.${property}`, before ?? ''); } catch { /* not editable here */ }
    }
  };
  useEffect(() => dropHidden.current(), [valuesText, whensText]);
  // Required and value checks of the drawn fields block Pega's Submit (R4), with the design's rules and Pega's own
  // conditions as they hold now; a value still being typed counts. After a refused Submit every field shows its problem.
  const [attempted, setAttempted] = useState(false);
  const checkNow = useRef<(item: PreviewNode) => string>(() => '');
  checkNow.current = item => {
    const get = (property: string) => (pending.current.has(property) ? pending.current.get(property) : pConnect.getValue(`.${property}`));
    const own = pega[item.property];
    const designed = ruleState(item.rules, item.required, get, when);
    // Hidden by a component around it too (a card's "shown when"): never checked.
    const visible = designed.visible && (own?.visible ?? true) && !(preview && hiddenFields(preview.root, get, pega, when).includes(item.property));
    const readOnlyNow = designed.readOnly || Boolean(own?.readOnly);
    return visible && !readOnlyNow ? valueProblem(get(item.property), item.rules?.check, designed.required || Boolean(own?.required), item.text) : '';
  };
  const checked = preview && !readOnly ? fieldsOf(preview.root).filter(item => canWrite(item.property) && !arranged.pega.has(item.property) && !lists.has(item.property) && (whenRuleName(item.rules?.pega?.required) || item.required || item.rules?.required || item.rules?.check || pega[item.property]?.required)) : [];
  const checkedKey = checked.map(item => item.id).join('|');
  // A field Pega already holds (its own control is in the form's tree) keeps Pega's checks; the design's value check
  // (length, pattern, range…) on a value that is there goes to Pega's message manager, which blocks Submit (probe 14,
  // live 26.1: RC-13004/13008) and shows under the drawn field. Required alone stays with Pega and Set up's validate rule.
  // Nodes this view added itself are in the tree too: they are not Pega's.
  const ownNodes = useRef(new Set<string>());
  const held = useMemo(() => new Set(checked.filter(item => !ownNodes.current.has(item.property) && isHeld(pConnect, item.property)).map(item => item.property)), [checkedKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const heldProblems = checked.filter(item => held.has(item.property) && item.rules?.check).map(item => {
    const value = pending.current.has(item.property) ? pending.current.get(item.property) : pConnect.getValue(`.${item.property}`);
    return [item.property, value === undefined || value === null || value === '' ? '' : checkNow.current(item)] as const;
  });
  const heldKey = JSON.stringify(heldProblems);
  const targetOf = (property: string) => ({ property: `.${property}`, pageReference: pConnect.getPageReference?.() ?? '', context: pConnect.getContextName?.() ?? '' });
  const putHeld = (problems: (readonly [string, string])[]) => {
    const manager = (window as any).PCore?.getMessageManager?.();
    if (!manager) return;
    problems.forEach(([property, problem]) => {
      const target = targetOf(property);
      try { manager.clearMessages({ type: 'error', ...target }); if (problem) manager.addMessages({ messages: [{ type: 'error', message: problem }], ...target }); } catch { /* older Pega: shown only */ }
    });
  };
  // The held checks with the values as they are now (called from the click capture right after the buffered values are
  // written, before Pega's own click handler runs).
  const syncHeld = useRef(() => undefined as void);
  syncHeld.current = () => putHeld(checked.filter(item => held.has(item.property) && item.rules?.check).map(item => {
    const value = pConnect.getValue(`.${item.property}`);
    return [item.property, value === undefined || value === null || value === '' ? '' : checkNow.current(item)] as const;
  }));
  useLayoutEffect(() => {
    putHeld(heldProblems);
    const manager = (window as any).PCore?.getMessageManager?.();
    return () => heldProblems.forEach(([property]) => { try { manager?.clearMessages({ type: 'error', ...targetOf(property) }); } catch { /* gone */ } });
  }, [heldKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const showNow = useMemo(() => new Set(heldProblems.filter(([, problem]) => problem).map(([property]) => property)), [heldKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const added: string[] = [];
    const cleanups = checked.filter(item => !held.has(item.property)).map(item => {
      const cleanup = submitCheck(pConnect as never, item.property, item.text || item.property, () => {
        const found = checkNow.current(item);
        if (found) setAttempted(true);
        return found;
      });
      if (cleanup) { added.push(item.property); ownNodes.current.add(item.property); }
      return cleanup;
    });
    return () => { cleanups.forEach(cleanup => cleanup?.()); added.forEach(property => ownNodes.current.delete(property)); };
  }, [checkedKey]); // eslint-disable-line react-hooks/exhaustive-deps
  if (readOnly) {
    // Read-only (a review step, R13): the whole design as in the published template's read-only display — headings,
    // case widgets, data, buttons — with every field as label + case value (no inputs), then Pega's other content
    // (each value once: a field the design shows is not repeated from Pega's regions). Nothing is written.
    // Pega's own content of a read-only view is read-only too, as the published DETAILS template makes it
    // (setInheritedProp on each region): never editable inputs on a review, with or without the design (found live
    // 2026-11-27, RC-13025).
    for (const child of Children.toArray(props.children)) {
      try { const region = (child as ReactElement<Connected>).props?.getPConnect?.() as { setInheritedProp?: (name: string, value: unknown) => void } | undefined; region?.setInheritedProp?.('readOnly', true); region?.setInheritedProp?.('displayMode', 'DISPLAY_ONLY'); } catch { /* older Pega */ }
    }
    if (!preview) return <div className='sr-studio-template' data-studio-readonly='on'>{regions}</div>;
    const shownHere = new Set(fieldsOf(preview.root).map(item => item.property));
    const others = arrangeRegions(props.children, preview.root, property => shownHere.has(property));
    return <DesignDrawn.Provider value><div className='sr-studio-template' data-studio-readonly='on' {...keyMark}>
      <ConstellationPreview payload={{ ...preview, values }} regions={others.rest} placed={others.placed} readOnly pegaConnect={props.getPConnect} notes={false} />
    </div></DesignDrawn.Provider>;
  }
  if (!preview) {
    return <div className='sr-studio-template'>
      <p className='sr-note' role='status'>This view uses a template published from Formfetti. Its design has not reached this runner yet: publish it from the studio on this computer, then open the case with <b>Run in Pega</b> (from any design) to show it here.</p>
      {regions}
    </div>;
  }

  // Attachment questions of a conversation: upload, then link to the case, as Pega's own attachments utility does.
  const upload = async (files: File[], field?: ChatField) => {
    // A question bound to Pega's attachment field of the step fills that field (Pega files it on Submit).
    if (field?.property && await fillAttachmentField(pConnect, field.property, files)) return;
    const utils = (window as any).PCore.getAttachmentUtils();
    const context = (pConnect as any).getContextName();
    const caseID = (pConnect as any).getValue((window as any).PCore.getConstants().CASE_INFO.CASE_INFO_ID, "");
    // Into a category the operator may create in ("File" when allowed, else the first; Pega '26, Constellation 101 t/13410).
    let category = '';
    try {
      const answer = await utils.getAttachmentCategories(caseID, 'File', context);
      const creatable = (answer?.attachment_categories ?? []).filter((item: any) => item.canCreate === true).map((item: any) => String(item.ID));
      category = creatable.includes('File') ? 'File' : creatable[0] ?? '';
    } catch { category = ''; }
    const uploaded = await Promise.all(files.map(file => utils.uploadAttachment(file, () => undefined, () => undefined, context, undefined, category || undefined)));
    await utils.linkAttachmentsToCase(caseID, category ? uploaded.map((item: any) => ({ ...item, category })) : uploaded, 'File', context);
    // The design's attachments widgets read the case again (Pega fires no event for a new attachment; finding 4b).
    announceAttachments(caseID);
  };
  const onValue = (property: string, value: unknown) => {
    // A list of references has no template setting (published templates leave a region for Pega's own control): while
    // that region is empty the design's control writes it, unless the view is read-only.
    if (pegaLocks(pConnect, property)) return; // masked for this person: never written
    if (lists.has(property) && Array.isArray(value) && !readOnly && !arranged.pega.has(property)) {
      const written = writeReferenceList(pConnect, property, value.map(String), (window as any).PCore, listsStarted.current, listKeys.get(property) ?? 'pyGUID');
      if (written === 'not-in-view') { setUnsaved(now => now.includes(property) ? now : [...now, property]); return; }
      if (written) return;
    }
    if (arranged.pega.has(property)) return; // Pega's own field in its region holds it
    // Only properties the template binds in App Studio are written. Another one (e.g. a part meant for Pega's own field
    // in an empty region) is never sent: say so instead of letting the typed value vanish at Submit (live RC-14010).
    if (!canWrite(property)) { if (!readOnly && !unwritable.has(property)) setUnsaved(now => now.includes(property) ? now : [...now, property]); return; }
    // A property the step's view does not reference (R17): Pega refuses the whole Submit for content it does not expect
    // (probe 0, live 26.1: 400 "Invalid request data"), and the step's data has no value for it at all, while every
    // property of the view is there, "" when empty (probe 9). A property the template binds is in the view.
    if (!bound.has(property) && pConnect.getValue(`.${property}`) === undefined) { setUnsaved(now => now.includes(property) ? now : [...now, property]); return; }
    pending.current.set(property, value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => flushRef.current(), 400);
  };
  const drawn = <ConstellationPreview explain={explain} payload={{ ...preview, root: titled ?? preview.root, values }} stepForm={!readOnly} onValue={onValue} regions={regions} placed={arranged.placed} pega={pega} when={when} attempted={attempted} showProblems={showNow} writable pegaConnect={props.getPConnect} notes={false} upload={upload} loadOptions={(window as any).PCore?.getDataPageUtils ? loadPicks : undefined} />;
  const fieldMessage = typeof (props as { validatemessage?: unknown }).validatemessage === 'string' ? (props as { validatemessage?: string }).validatemessage : '';
  return <DesignDrawn.Provider value><div className='sr-studio-template' {...keyMark} onBlur={() => flush()}>
    {ownFieldNeedsLabel(preview, bound) && fieldLabel && config.hideLabel !== true
      ? <fieldset className='sc-field sc-fieldset'><legend className='sc-label'>{fieldLabel}{(config.required === true || config.required === 'true') && <span className='sc-required'> *</span>}</legend>
        {drawn}
        {fieldMessage && <p className='sc-message' role='alert'>{fieldMessage}</p>}
      </fieldset>
      : drawn}
    {unsaved.length > 0 && <p className='sr-note' role='status'>{unsaved.map(property => `.${property}`).join(', ')}: not part of this step's view in Pega, so Pega would refuse the whole Submit with {unsaved.length > 1 ? 'them' : 'it'}. Not sent; the rest of the step saves. To save {unsaved.length > 1 ? 'them' : 'it'}, add Pega's own field to the step's view (its region in App Studio, or the studio's Set up in Pega checklist).</p>}
  </div></DesignDrawn.Provider>;
}

/** Properties the rules of a design read. */
function rulePropertiesOf(root: { rules?: Parameters<typeof ruleProperties>[0]; children: any[] }): string[] {
  const found = new Set<string>();
  const walk = (item: { rules?: Parameters<typeof ruleProperties>[0]; children: any[] }) => { ruleProperties(item.rules).forEach(property => found.add(property)); item.children.forEach(walk); };
  walk(root);
  return [...found];
}
