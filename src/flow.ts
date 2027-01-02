// Case flows: a Pega case type's stages and steps, each step linked to one studio design (one screen).
// Built by hand or recorded from a real case through the DX API (FlowEditor.tsx). Pure module, tested in flow.test.ts.
import { createDesign, createNode, templateKey } from './studio.ts';
import type { Design, StudioNode, TemplateOptions } from './studio.ts';
import type { PegaField } from './pega.ts';
import { parseKitTheme } from './design-kits.ts';
import type { ThemeSettings } from './themes.ts';
import { hasHue, hueChoiceOf, hueOfColour } from './hue-palette.ts';
import type { HueChoice } from './hue-palette.ts';
import { pegaListRegion } from './pega.ts';
import type { RuleCondition } from './rules.ts';
import { activeSpace, localChanged, scopedKey } from './scope.ts';

export const stepKinds = ['create', 'assignment', 'approval', 'confirmation'] as const;
export type StepKind = typeof stepKinds[number];

export interface FlowStep {
  id: string;
  name: string;
  kind: StepKind;
  /** The studio design for this screen ('' = not designed yet); for a recorded step, the screen as recorded. */
  designId: string;
  /** Optional redesigned screen: used instead of designId when the flow uses redesigned screens. */
  redesignId?: string;
  /** Every redesign of this step, in the order they were made. The one
   *  in use is redesignId; the others are never published, previewed or exported until chosen (Use this one). Missing =
   *  the step has one redesign at most (redesignId). */
  versions?: string[];
  /** Pega changed this step since the redesign's recording: the earlier recording the redesign was made from. Set when
   *  the step is recorded again, until the changes are taken or left (src/pega-changes.ts). */
  changedFrom?: string;
  /** Which release of the step's published template is current (missing = 1). A changed template is published under a
   *  new name from release 2 on ("…V2"), because Pega's portal keeps a republished component at its old address. */
  templateRelease?: number;
  /** Pega flow action ID (e.g. pyApproval) and view ID, when known; used to match assignments at run time. */
  actionId: string;
  viewId: string;
  /** The exported app's button for this step (App pages → Step buttons): its own words instead of "Submit" (forum
   *  t/13426, t/13840: Pega's own Go and Submit are "prescribed elements of the design system", not configurable, so
   *  this is exported-app only). Missing = "Submit". A step Pega gives decisions (Approve / Reject) keeps Pega's labels. */
  submitLabel?: string;
  /** Hide the exported app's "Back to the case" button on this step (the menu and the case list still lead back). */
  hideBack?: boolean;
}
/** The longest button label a step takes (a button, not a sentence). */
export const MAX_SUBMIT_LABEL = 40;
/** A step's Submit label as stored: one line, no control characters, at most MAX_SUBMIT_LABEL characters; '' = Submit. */
/** At most MAX_SUBMIT_LABEL UTF-16 units (the input's maxLength), cut between whole characters (graphemes), never
 *  inside a surrogate pair or a joined emoji; lone surrogates removed. */
export function capLabel(text: string): string {
  const units = text.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '');
  let out = '';
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(units)) {
    if (out.length + segment.length > MAX_SUBMIT_LABEL) break;
    out += segment;
  }
  return out;
}
// Invisible characters and direction overrides (a label that is blank or reads backwards); the emoji joiner U+200D stays.
const INVISIBLE = /[\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;
export const cleanSubmitLabel = (value: unknown) => typeof value === 'string' ? capLabel(value.replace(INVISIBLE, '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim()).trim() : '';
/** The flow with one step's button settings changed (an empty label goes back to "Submit"). */
export function withStepButtons(flow: CaseFlow, stepId: string, change: { submitLabel?: string; hideBack?: boolean }): CaseFlow {
  const apply = (step: FlowStep): FlowStep => {
    if (step.id !== stepId) return step;
    const next: FlowStep = { ...step };
    // While typing, spaces are kept (a trailing one is the start of the next word); the export and the store's reader
    // trim it (cleanSubmitLabel). Control characters never stay.
    if ('submitLabel' in change) { const typed = typeof change.submitLabel === 'string' ? capLabel(change.submitLabel.replace(INVISIBLE, '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')) : ''; if (typed.trim()) next.submitLabel = typed; else delete next.submitLabel; }
    if ('hideBack' in change) { if (change.hideBack) next.hideBack = true; else delete next.hideBack; }
    return next;
  };
  return { ...flow, stages: flow.stages.map(stage => ({ ...stage, steps: stage.steps.map(apply) })), updatedAt: Date.now() };
}

export interface FlowStage {
  id: string; name: string; steps: FlowStep[];
  /** Alternate stage in Pega (rework, rejection…): reached by a decision or action, not in the main path. */
  alternate?: boolean;
  /** Pega reaches this stage without a screen for the operator (automatic steps only), as last recorded. */
  automatic?: boolean;
}
export interface CaseFlow {
  id: string;
  name: string;
  /** Pega case type class, e.g. ORG-App-Work-Loan. */
  caseTypeID: string;
  stages: FlowStage[];
  updatedAt: number;
  /** The made-up sample case type (src/sample-case.ts): no such class in Pega, so nothing of it is recorded, published or set up. */
  sample?: true;
  /** Which screen preview, publish and export use: a step's redesign where it has one (default), or as recorded. */
  screens?: 'redesigned' | 'recorded';
  /** The exported app's own pages, designed in the studio: Home (My work) and the Case page. Missing = built-in pages. */
  pages?: { home?: string; casePage?: string; shell?: string };
  /** Designs that were a redesign of a step here and no longer are (removed version, deleted step or stage). They stay
   *  held from Pega: the flow is its own item in a space, so the hold reaches other devices even when the design's own
   *  mark cannot be pushed (a teammate has the design open; review c7da33c S1). It only grows; a case type in a space is
   *  not deleted while one of these designs still waits to reach the space (FlowEditor deleteFlow). No cap: cutting the
   *  list would let a design out (ids are short; a flow holds a few hundred at most in practice). */
  heldRedesigns?: string[];
  /** The built-in app shell's look (App pages → App shell, no design picked; src/shells.ts). Missing = Classic, the
   *  menu exported apps had before looks existed; new flows start with Daylight. */
  shellLook?: string;
  /** The look over an App shell you designed (App pages → App shell, My design). Missing = Classic: the design's own
   *  colours, as designed shells had before. */
  shellDesignLook?: string;
  /** A kit chosen as the app's look (shellLook or shellDesignLook "kit"): a copy of its theme when it was picked, so
   *  the export does not depend on this browser's kit library. */
  lookKit?: { id: string; name: string; theme: ThemeSettings };
  /** The kit chosen over a designed App shell (shellDesignLook "kit"): its own copy, so the two settings never mix. */
  designLookKit?: { id: string; name: string; theme: ThemeSettings };
  /** The "One colour" look (shellLook or shellDesignLook "hue"): a hue and a mood; the export builds the light and dark
   *  palettes from it (src/hue-palette.ts). */
  shellHue?: HueChoice;
  /** The brand on the ready-made menu (App pages → App shell → Brand): a name instead of the case type's, a logo
   *  (a small PNG, JPEG, WebP or SVG image kept as a data: address) and the brand colour the One colour look starts from. */
  brand?: FlowBrand;
  /** The built-in case page of the exported app (App pages → Case page, no design picked): the Case cockpit or the
   *  classic list page; the cockpit's title property and header field lines (src/cockpit.ts). New flows are created with
   *  layout 'cockpit'; a flow without a layout (saved before the cockpit) exports the classic page as before. */
  casePage?: { layout?: 'cockpit' | 'classic'; title?: string; fields?: string };
}

/** The design a step shows: its redesign (when the flow uses redesigned screens and the step has one) or its own. */
export const screenOf = (flow: Pick<CaseFlow, 'screens'>, step: FlowStep) =>
  flow.screens !== 'recorded' && step.redesignId ? step.redesignId : step.designId;
/** The flow with every step pointing at the screen it uses (for preview, publish and export). */
export const withScreens = (flow: CaseFlow): CaseFlow => ({
  ...flow,
  stages: flow.stages.map(stage => ({ ...stage, steps: stage.steps.map(step => ({ ...step, designId: screenOf(flow, step) })) })),
});
/** The case type of the flow a design belongs to (as a step's screen or redesign, or an app page); '' when none. */
export function caseTypeOfDesign(flows: readonly CaseFlow[], designId: string): string {
  if (!designId) return '';
  const owns = (flow: CaseFlow) => flow.stages.some(stage => stage.steps.some(step => step.designId === designId || step.redesignId === designId))
    || Object.values(flow.pages ?? {}).includes(designId);
  return flows.find(flow => flow.caseTypeID && owns(flow))?.caseTypeID ?? '';
}
/** How many steps have a redesign. */
export const redesignCount = (flow: CaseFlow) => flow.stages.reduce((count, stage) => count + stage.steps.filter(step => step.redesignId).length, 0);

/** The Pega view a design was recorded for: the view ID of its step (as recorded or as its redesign) across all flows.
 *  Reading that view returns the case's embedded pages as well, which a plain case read does not (live 2026-12-14).
 *  One design can be a step in flows of different case types; when `caseTypeId` is given, a step from that case type's
 *  flow is used first, else the first matching step anywhere. 'pyCaseDetails' when the design is not a step of a flow or
 *  its step carries no view. */
export function viewIdForDesign(flows: readonly CaseFlow[], designId: string, caseTypeId = ''): string {
  if (!designId) return 'pyCaseDetails';
  const wanted = caseTypeId.trim().toLowerCase();
  const matches = (flow: CaseFlow) => flowSteps(flow).filter(entry => entry.step.designId === designId || entry.step.redesignId === designId).map(entry => entry.step);
  const inCaseType = wanted ? flows.filter(flow => flow.caseTypeID.trim().toLowerCase() === wanted).flatMap(matches) : [];
  const step = inCaseType[0] ?? flows.flatMap(matches)[0];
  return step?.viewId || 'pyCaseDetails';
}

const uid = () => crypto.randomUUID();
const text = (value: unknown, max: number) => typeof value === 'string' && value.length <= max;
const ID = /^[\w.@-]{0,200}$/;

/** Whether a flow's built-in case page is the Case cockpit: chosen in App pages, or (a flow saved between the cockpit's
 *  first release and the Classic default for older flows) a cockpit title or header fields set without a layout. */
export const cockpitChosen = (flow: Pick<CaseFlow, 'casePage'>): boolean =>
  flow.casePage?.layout === 'cockpit' || (flow.casePage?.layout === undefined && !!(flow.casePage?.title?.trim() || flow.casePage?.fields?.trim()));

/** The built-in shell looks (src/shells.ts SHELLS; kept here as names so flow.ts stays free of styles). */
const SHELL_IDS = ['classic', 'daylight', 'dusk', 'aurora', 'tactile', 'bloom'];

export interface FlowBrand { name?: string; logo?: string; color?: string }
/** Logos up to 150 KB as a data: address of an image type a browser draws without running anything (an SVG in <img>
 *  runs no script and loads nothing). */
export const MAX_LOGO_CHARS = 200_000;
const LOGO = /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/]+=*$/;
/** A stored brand, cleaned: a name of at most 60 characters without control or markup characters, a logo in the
 *  allowed shape and size, a #rrggbb colour; undefined when nothing is left. */
export function brandOf(value: unknown): FlowBrand | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { name, logo, color } = value as Record<string, unknown>;
  const out: FlowBrand = {};
  if (typeof name === 'string') { const clean = name.replace(/[\u0000-\u001f\u007f<>{}]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60); if (clean) out.name = clean; }
  if (typeof logo === 'string' && logo.length <= MAX_LOGO_CHARS && LOGO.test(logo)) out.logo = logo;
  if (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) out.color = color.toLowerCase();
  return Object.keys(out).length ? out : undefined;
}

/** The case type with this brand. A new brand colour moves the One colour look at once (the slider can still change it
 *  after). Only while that look is chosen here: another look, or a designed shell's own hue, is never changed unseen. A
 *  grey has no hue to follow. A new name or logo, or removing the colour, leaves the look alone. */
export function withBrand(flow: CaseFlow, brand: FlowBrand | undefined): CaseFlow {
  const { brand: before, ...rest } = flow;
  const next: CaseFlow = brand ? { ...rest, brand } : rest;
  if (brand?.color && brand.color !== before?.color && flow.shellLook === 'hue' && flow.shellHue && hasHue(brand.color)) next.shellHue = { ...flow.shellHue, hue: hueOfColour(brand.color) };
  return next;
}

export function createFlow(name = 'New case flow', caseTypeID = ''): CaseFlow {
  // New flows start with the Case cockpit; a flow saved before it existed (no casePage.layout) keeps the classic page.
  return { id: uid(), name, caseTypeID, updatedAt: Date.now(), stages: [{ id: uid(), name: 'Create', steps: [createStep('Create', 'create')] }], casePage: { layout: 'cockpit' }, shellLook: 'daylight' };
}
/** A case type nothing was made in yet. */
export const isEmptyFlow = (flow: CaseFlow) => !Object.values(flow.pages ?? {}).some(Boolean) && flow.stages.flatMap(stage => stage.steps).length <= 1 && flow.stages.every(stage => stage.steps.every(step => !step.designId && !step.redesignId && !step.versions?.length));
/** The same case type, empty again. In a space one with redesigns cannot be deleted (it holds them back from Pega,
 *  supabase 20261222100000), so it is started over instead: every hold stays on it. */
export function startOver(flow: CaseFlow, name: string): CaseFlow {
  const held = [...new Set([...(flow.heldRedesigns ?? []), ...redesignsIn(flow.stages)])];
  return { ...createFlow(name), id: flow.id, ...(held.length ? { heldRedesigns: held } : {}) };
}
export const createStep = (name = 'New step', kind: StepKind = 'assignment', designId = '', actionId = '', viewId = ''): FlowStep => ({ id: uid(), name, kind, designId, actionId, viewId });
export const createStage = (name = 'New stage'): FlowStage => ({ id: uid(), name, steps: [] });

/** Validates a stored or imported flow. Throws a readable error. */
export function parseFlow(value: unknown): CaseFlow {
  const flow = value as CaseFlow;
  if (!flow || typeof flow !== 'object' || !text(flow.id, 100) || !flow.id || !text(flow.name, 200) || !text(flow.caseTypeID, 200)) throw new Error('Invalid case flow.');
  // A Pega case type ID is one line (e.g. ORG-App-Work-Name): control characters are dropped, never kept.
  flow.caseTypeID = flow.caseTypeID.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, '').trim();
  if (!Array.isArray(flow.stages) || flow.stages.length > 50) throw new Error('A case flow has up to 50 stages.');
  const ids = new Set<string>();
  for (const stage of flow.stages) {
    if (!stage || !text(stage.id, 100) || !text(stage.name, 200) || !Array.isArray(stage.steps) || stage.steps.length > 100) throw new Error('Invalid stage.');
    if (stage.alternate !== undefined && typeof stage.alternate !== 'boolean') delete stage.alternate;
    if (stage.automatic !== undefined && typeof stage.automatic !== 'boolean') delete stage.automatic;
    for (const step of stage.steps) {
      if (!step || !text(step.id, 100) || !step.id || ids.has(step.id) || !text(step.name, 200) || !(stepKinds as readonly string[]).includes(step.kind)
        || !text(step.designId, 100) || !text(step.actionId, 200) || !ID.test(step.actionId) || !text(step.viewId, 200) || !ID.test(step.viewId)) throw new Error(`Invalid step in stage "${stage.name}".`);
      if (step.redesignId !== undefined && (!text(step.redesignId, 100) || !step.redesignId)) delete step.redesignId;
      if (step.changedFrom !== undefined && (!text(step.changedFrom, 100) || !step.changedFrom || step.changedFrom === step.designId)) delete step.changedFrom;
      if (step.submitLabel !== undefined) { const label = cleanSubmitLabel(step.submitLabel); if (label) step.submitLabel = label; else delete step.submitLabel; }
      if (step.hideBack !== undefined && step.hideBack !== true) delete step.hideBack;
      if (step.versions !== undefined) {
        // Stored lists are never trimmed to the studio's limit (a trimmed version would leave the guard, review cb78c9d 9);
        // only a list far beyond any the studio writes is cut, as bad data.
        const kept = Array.isArray(step.versions) ? [...new Set(step.versions.filter(id => typeof id === 'string' && id && id.length <= 100 && id !== step.designId))].slice(0, 200) : [];
        if (step.redesignId && !kept.includes(step.redesignId)) kept.unshift(step.redesignId);
        // One kept version without a redesign in use stays listed: the step link is what keeps it held from Pega.
        if (kept.length > 1 || (kept.length === 1 && !step.redesignId)) step.versions = kept; else delete step.versions;
      }
      ids.add(step.id);
    }
  }
  if (typeof flow.updatedAt !== 'number') flow.updatedAt = Date.now();
  if (flow.sample !== undefined && flow.sample !== true) delete flow.sample;
  if (flow.screens !== undefined && flow.screens !== 'redesigned' && flow.screens !== 'recorded') delete flow.screens;
  if (flow.pages !== undefined) {
    const pages = flow.pages as Record<string, unknown> | null;
    if (!pages || typeof pages !== 'object' || Array.isArray(pages)) delete flow.pages;
    else flow.pages = Object.fromEntries(['home', 'casePage', 'shell'].filter(key => typeof pages[key] === 'string' && (pages[key] as string).length <= 200).map(key => [key, pages[key] as string]));
  }
  if (flow.casePage !== undefined) {
    const page = flow.casePage as Record<string, unknown> | null;
    if (!page || typeof page !== 'object' || Array.isArray(page)) delete flow.casePage;
    else flow.casePage = {
      ...(page.layout === 'cockpit' || page.layout === 'classic' ? { layout: page.layout } : {}),
      ...(typeof page.title === 'string' && page.title.length <= 200 ? { title: page.title } : {}),
      ...(typeof page.fields === 'string' && page.fields.length <= 2000 ? { fields: page.fields } : {}),
    };
  }
  // A kit picked over a designed shell before the two copies were split kept only lookKit.
  if (flow.shellDesignLook === 'kit' && flow.designLookKit === undefined && flow.lookKit !== undefined) flow.designLookKit = flow.lookKit;
  for (const key of ['lookKit', 'designLookKit'] as const) {
    if (flow[key] === undefined) continue;
    const kit = flow[key] as unknown as Record<string, unknown> | null;
    // A kit that cannot be read (say, from a newer studio) drops only the kit, never the case type.
    let theme: ThemeSettings | undefined;
    try { theme = kit && typeof kit === 'object' ? parseKitTheme(kit.theme) : undefined; } catch { theme = undefined; }
    // The name is shown in the studio only; characters that could end a comment or a tag are dropped anyway.
    if (theme && kit && typeof kit.id === 'string' && kit.id.length <= 100 && typeof kit.name === 'string') flow[key] = { id: kit.id, name: kit.name.replace(/[\u0000-\u001f\u007f*/<>{}]+/g, ' ').trim().slice(0, 80) || 'Kit', theme };
    else delete flow[key];
  }
  if (flow.shellHue !== undefined) { const hue = hueChoiceOf(flow.shellHue); if (hue) flow.shellHue = hue; else delete flow.shellHue; }
  if (flow.brand !== undefined) { const brand = brandOf(flow.brand); if (brand) flow.brand = brand; else delete flow.brand; }
  const hueIds = flow.shellHue ? ['hue'] : [];
  if (flow.shellLook !== undefined && !(flow.lookKit ? [...SHELL_IDS, 'kit', ...hueIds] : [...SHELL_IDS, ...hueIds]).includes(flow.shellLook as string)) delete flow.shellLook;
  if (flow.shellDesignLook !== undefined && !(flow.designLookKit ? [...SHELL_IDS, 'kit', ...hueIds] : [...SHELL_IDS, ...hueIds]).includes(flow.shellDesignLook as string)) delete flow.shellDesignLook;
  if (flow.heldRedesigns !== undefined) { const held = Array.isArray(flow.heldRedesigns) ? [...new Set(flow.heldRedesigns.filter(id => typeof id === 'string' && id && id.length <= 100))] : []; if (held.length) flow.heldRedesigns = held; else delete flow.heldRedesigns; }
  return flow;
}

// ---- Storage (localStorage; flows reference designs by id) --------------------------------------------------
const flowsKey = () => scopedKey('flows.v1');
/** True when a flow step uses this design as its redesign, or keeps it as a version (docs/ai-redesign-plan.md 3a: the guard also follows the step link). */
export function isStepRedesign(designId: string): boolean {
  try { return !!designId && loadFlows().some(flow => (flow.heldRedesigns ?? []).includes(designId) || flow.stages.some(stage => stage.steps.some(step => step.redesignId === designId || (step.versions ?? []).includes(designId)))); } catch { return false; }
}
/** Every design some flow step uses as its redesign or keeps as a version. */
export function linkedRedesignIds(): string[] {
  try { return [...new Set(loadFlows().flatMap(flow => [...redesignsIn(flow.stages), ...(flow.heldRedesigns ?? [])]))]; } catch { return []; }
}
export function loadFlows(): CaseFlow[] {
  const KEY = flowsKey();
  try {
    const raw = localStorage.getItem(KEY) ?? '[]';
    const value: unknown = JSON.parse(raw);
    const flows = Array.isArray(value) ? value.flatMap(item => { try { return [parseFlow(item)]; } catch { return []; } }) : [];
    // Keep a copy of anything that failed validation before a later save overwrites it.
    if (!Array.isArray(value) || flows.length !== value.length) try { localStorage.setItem(`${KEY}.backup`, raw); } catch { /* storage full */ }
    return flows;
  } catch { return []; }
}
/** A saved flow never loses a hold: what it held before, or linked before and no longer does, stays in heldRedesigns
 *  (a restored older version or any edit that skips touch; review c7da33c S1). */
function keepHolds(flows: CaseFlow[]): CaseFlow[] {
  let before: CaseFlow[] = [];
  try { before = loadFlows(); } catch { return flows; }
  // In a space a case type with redesigns is never deleted (FlowEditor deleteFlow; the database refuses too): one left
  // out of this save (a tab holding an older list) is kept, so sync never trashes it (review 3927c68).
  const kept = activeSpace() ? before.filter(prev => !flows.some(flow => flow.id === prev.id) && (redesignsIn(prev.stages).length > 0 || (prev.heldRedesigns ?? []).length > 0)) : [];
  return [...flows.map(flow => {
    const prev = before.find(item => item.id === flow.id);
    if (!prev) return flow;
    const now = new Set(redesignsIn(flow.stages));
    const held = [...new Set([...(flow.heldRedesigns ?? []), ...(prev.heldRedesigns ?? []), ...redesignsIn(prev.stages).filter(id => !now.has(id))])];
    return held.length && held.join() !== (flow.heldRedesigns ?? []).join() ? { ...flow, heldRedesigns: held } : flow;
  }), ...kept];
}
/** A pulled case type keeps what this device held for it (an older build may push one without heldRedesigns). */
export function withLocalHolds(pulled: CaseFlow, local: CaseFlow | undefined): CaseFlow {
  if (!local) return pulled;
  const now = new Set(redesignsIn(pulled.stages));
  const held = [...new Set([...(pulled.heldRedesigns ?? []), ...(local.heldRedesigns ?? []), ...redesignsIn(local.stages).filter(id => !now.has(id))])];
  return held.length && held.join() !== (pulled.heldRedesigns ?? []).join() ? { ...pulled, heldRedesigns: held } : pulled;
}
export function saveFlows(input: CaseFlow[]) {
  const flows = keepHolds(input);
  const raw = JSON.stringify(flows);
  if (localStorage.getItem(flowsKey()) === raw) return;
  try { localStorage.setItem(flowsKey(), raw); }
  catch (error) { throw new Error('Browser storage is full: the case flow could not be saved. Delete old designs or versions.', { cause: error }); }
  localChanged();
}
/** Writes flows that came from the space (sync) without marking them as local edits. */
export function writeSyncedFlows(flows: CaseFlow[]) { localStorage.setItem(flowsKey(), JSON.stringify(flows)); }

// ---- Editing helpers (immutable) -----------------------------------------------------------------------------
export const flowSteps = (flow: CaseFlow) => flow.stages.flatMap(stage => stage.steps.map(step => ({ stage, step })));
const redesignsIn = (stages: readonly FlowStage[]) => stages.flatMap(stage => stage.steps.flatMap(step => [step.redesignId ?? '', ...(step.versions ?? [])])).filter(Boolean);
/** Every stage edit goes through here: a redesign that leaves the steps joins heldRedesigns. */
const touch = (flow: CaseFlow, stages: FlowStage[]): CaseFlow => {
  const now = new Set(redesignsIn(stages));
  const left = redesignsIn(flow.stages).filter(id => !now.has(id) && !(flow.heldRedesigns ?? []).includes(id));
  return { ...flow, stages, updatedAt: Date.now(), ...(left.length ? { heldRedesigns: [...new Set([...(flow.heldRedesigns ?? []), ...left])] } : {}) };
};
export const updateStage = (flow: CaseFlow, stageId: string, patch: Partial<Omit<FlowStage, 'id'>>) => touch(flow, flow.stages.map(stage => stage.id === stageId ? { ...stage, ...patch } : stage));
export const updateStep = (flow: CaseFlow, stepId: string, patch: Partial<Omit<FlowStep, 'id'>>) => touch(flow, flow.stages.map(stage => ({ ...stage, steps: stage.steps.map(step => step.id === stepId ? { ...step, ...patch } : step) })));
/** Every redesign of a step, in the order made (version 1, 2…); the one in use is among them. */
export const stepVersions = (step: Pick<FlowStep, 'redesignId' | 'versions'>): string[] => {
  const list = [...(step.versions ?? [])];
  if (step.redesignId && !list.includes(step.redesignId)) list.unshift(step.redesignId);
  return list;
};
/** A new redesign of the step, in use from now on; the one it replaces stays as a version (never dropped). */
/** At most this many versions per step: a further one is refused (never an older one dropped, which would let it out
 *  of the guard that keeps redesigns from Pega). */
export const MAX_VERSIONS = 20;
/** The versions field to store: the list when it says more than redesignId alone does. */
const versionsField = (list: string[], redesignId?: string) => list.length > 1 || (list.length === 1 && list[0] !== redesignId) ? list : undefined;
export function addRedesign(flow: CaseFlow, stepId: string, designId: string): CaseFlow {
  const step = flowSteps(flow).find(entry => entry.step.id === stepId)?.step;
  if (!step || !designId || designId === step.designId) return flow;
  const before = stepVersions(step);
  if (!before.includes(designId) && before.length >= MAX_VERSIONS) return flow;
  const versions = [...before.filter(id => id !== designId), designId];
  return updateStep(flow, stepId, { redesignId: designId, versions: versionsField(versions, designId) });
}
/** Makes one of the step's versions the one in use (Use this one); a design that is not a version of it is refused. */
export function useVersion(flow: CaseFlow, stepId: string, designId: string): CaseFlow {
  const step = flowSteps(flow).find(entry => entry.step.id === stepId)?.step;
  if (!step || !stepVersions(step).includes(designId)) return flow;
  return updateStep(flow, stepId, { redesignId: designId });
}
/** The step shows its screen as recorded again; every version stays listed (and so held from Pega). */
export function useRecorded(flow: CaseFlow, stepId: string): CaseFlow {
  const step = flowSteps(flow).find(entry => entry.step.id === stepId)?.step;
  if (!step?.redesignId) return flow;
  return updateStep(flow, stepId, { redesignId: undefined, versions: stepVersions(step) });
}
/** Takes a version off the step (its design stays in My designs). The version in use cannot be taken off this way. */
export function dropVersion(flow: CaseFlow, stepId: string, designId: string): CaseFlow {
  const step = flowSteps(flow).find(entry => entry.step.id === stepId)?.step;
  if (!step || step.redesignId === designId) return flow;
  const versions = stepVersions(step).filter(id => id !== designId);
  return updateStep(flow, stepId, { versions: versionsField(versions, step.redesignId) });
}
export const addStage = (flow: CaseFlow, stage = createStage()) => touch(flow, [...flow.stages, stage]);
export const removeStage = (flow: CaseFlow, stageId: string) => touch(flow, flow.stages.filter(stage => stage.id !== stageId));
export const addStep = (flow: CaseFlow, stageId: string, step = createStep()) => touch(flow, flow.stages.map(stage => stage.id === stageId ? { ...stage, steps: [...stage.steps, step] } : stage));
export const removeStep = (flow: CaseFlow, stepId: string) => touch(flow, flow.stages.map(stage => ({ ...stage, steps: stage.steps.filter(step => step.id !== stepId) })));
/** Moves a step up or down in the overall order, crossing stage boundaries when it reaches the end of its stage. */
export function moveStep(flow: CaseFlow, stepId: string, direction: -1 | 1): CaseFlow {
  const stages = flow.stages.map(stage => ({ ...stage, steps: [...stage.steps] }));
  const at = stages.findIndex(stage => stage.steps.some(step => step.id === stepId));
  if (at < 0) return flow;
  const steps = stages[at].steps;
  const index = steps.findIndex(step => step.id === stepId);
  const target = index + direction;
  if (target >= 0 && target < steps.length) { [steps[index], steps[target]] = [steps[target], steps[index]]; return touch(flow, stages); }
  const next = at + direction;
  if (next < 0 || next >= stages.length) return flow;
  const [step] = steps.splice(index, 1);
  if (direction > 0) stages[next].steps.unshift(step); else stages[next].steps.push(step);
  return touch(flow, stages);
}
/** Finds or appends a stage by name (used while recording). */
export function ensureStage(flow: CaseFlow, name: string): [CaseFlow, string] {
  const existing = flow.stages.find(stage => stage.name.toLowerCase() === name.toLowerCase());
  if (existing) return [flow, existing.id];
  const stage = createStage(name);
  return [addStage(flow, stage), stage.id];
}

// ---- Designs for steps ---------------------------------------------------------------------------------------
/** A screen design prefilled with a step's Pega fields (property bindings and required flags kept). */
export function designFromFields(name: string, fields: PegaField[], caseTypeName = ''): Design {
  const design = createDesign('blank');
  design.name = name;
  const card = createNode('card');
  card.name = name;
  // No heading and no intro line: Pega's form has neither. Pega titles the step with its name above the form, so a
  // heading of that name showed twice in the Work Portal (W1, 2026-12-11), and an intro line was invented text (D5, seen
  // live 2026-12-08: "Recipe Update · recorded · Update Cooking Details"). caseTypeName is kept for callers.
  void caseTypeName;
  const columns = fields.length > 4 ? 2 : 1;
  const parts = fields.map(field => {
    // A list (Pega's own table or list editor): a region named after it, so the layout keeps a place that Pega fills.
    if (field.kind === 'region') return pegaListRegion(field);
    const node = createNode(field.kind);
    node.text = field.label;
    node.name = field.label;
    node.property = field.property.replace(/^\./, '');
    node.required = field.required;
    // Pega's options, or nothing: the catalogue's sample placeholder/choices ("Enter your full name", "Savings account") would be wrong here.
    node.detail = field.options.join('\n');
    if (field.nodeOptions) node.options = { ...node.options, ...field.nodeOptions };
    // Pega's helper text under the field comes along (the studio's Helper text = Pega's helperText).
    if (field.helper) node.helper = field.helper;
    // Pega's property type picks the input's Type, so numbers, money and percentages record as such (not plain text).
    const inputType = field.kind === 'input' ? pegaInputType(field.type) : '';
    if (inputType) node.options = { ...node.options, type: inputType };
    const dateType = field.kind === 'date' ? pegaDateType(field.type) : '';
    if (dateType) node.options = { ...node.options, type: dateType };
    // Pega's own simple conditions (shown/required/read-only when) come along as studio rules.
    if (field.rules) node.rules = field.rules;
    // Read-only in Pega (calculated, or shown read-only by the view): always read-only. Rules have no "always" condition, so it is one that always holds
    // (the field is empty or filled in), which every target (canvas, templates, exports, Set up in Pega) understands.
    if (field.readOnly) node.rules = { ...node.rules, readOnly: alwaysCondition(node.property) };
    return node;
  });
  // A list (Pega's own table or list editor) spans the form, as in Pega's default form: a row of its own, between runs of
  // fields in the grid (D6, seen live 2026-12-08: Recipe tags in one of two columns, its table cut off).
  const rows: StudioNode[] = [];
  let run: StudioNode[] = [];
  const flush = () => { if (run.length) rows.push({ ...createNode('row'), name: 'Fields', columns, children: run }); run = []; };
  for (const part of parts) {
    if (part.kind === 'region') { flush(); rows.push({ ...createNode('row'), name: part.name.replace(/\s*\(\.[^)]*\)\s*$/, '') || 'List', columns: 1, children: [part] }); }
    else run.push(part);
  }
  flush();
  if (!rows.length) rows.push({ ...createNode('row'), name: 'Fields', columns, children: [{ ...createNode('text'), text: 'This step has no editable fields in its view.' }] });
  card.children = rows;
  // height 0: the blank canvas' free root is 900px tall, which a column would keep as its minimum height (a tall empty
  // area under the form in Pega, seen live on 26.1, 2026-11-19).
  design.root = { ...design.root, kind: 'column', padding: 24, gap: 16, height: 0, children: [card] };
  return design;
}

/**
 * Choices for a Data Reference while recording: the reference's data page rows as label (its label property, else the
 * key) and key. Rows may be flat ("Owner.Name") or nested. Rows without a key are left out; at most 200.
 */
export function referenceChoices(rows: readonly Record<string, unknown>[], labelProperty: string, keyProperty: string): { label: string; value: string }[] {
  const read = (row: Record<string, unknown>, path: string): unknown => !path ? undefined : path in row ? row[path] : path.split('.').reduce((value: any, key) => value?.[key], row);
  const seen = new Set<string>();
  return rows.flatMap(row => {
    const key = read(row, keyProperty);
    const value = key === undefined || key === null ? '' : String(key);
    if (!value || seen.has(value)) return [];
    seen.add(value);
    const label = read(row, labelProperty);
    return [{ label: label === undefined || label === null || label === '' ? value : String(label), value }];
  }).slice(0, 200);
}

/** A rule condition that always holds: the property is empty or filled in. */
export const alwaysCondition = (property: string): RuleCondition => ({ match: 'any', when: [{ property, op: 'empty' }, { property, op: 'filled' }] });

/** The studio date Type for a Pega type (Date Time → datetime, TimeOfDay → time); '' for a plain date. */
export function pegaDateType(type: string | undefined): string {
  const t = (type ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (/^(timeofday|time)$/.test(t)) return 'time';
  if (/datetime/.test(t)) return 'datetime';
  return '';
}

/** The studio input Type for a Pega property type (Integer → number, Decimal-Currency → currency…); '' when plain text. */
export function pegaInputType(type: string | undefined): string {
  const t = (type ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (/currency/.test(t)) return 'currency';
  if (/percent/.test(t)) return 'percentage';
  if (/^(integer|decimal|double|number)/.test(t)) return 'number';
  if (/email/.test(t)) return 'email';
  if (/phone/.test(t)) return 'phone';
  if (/url/.test(t)) return 'url';
  return '';
}

/** Template settings for a step: unique, stable key per flow + step name. */
export function stepTemplateOptions(flow: CaseFlow, step: FlowStep): TemplateOptions {
  const pascal = (value: string) => value.replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map(word => word[0].toUpperCase() + word.slice(1)).join('').replace(/^[^A-Za-z]+/, '');
  return { organization: 'Studio', library: 'Flows', name: `${pascal(flow.name) || 'Flow'}${pascal(step.name) || 'Step'}`.slice(0, 60), label: `${flow.name}: ${step.name}`, columns: 2 };
}

/** Machine- and human-readable map of which template goes on which Pega view. */
export function flowManifest(flow: CaseFlow, designs: Record<string, Pick<Design, 'name'>>) {
  const steps = flowSteps(flow).map(({ stage, step }, index) => ({
    order: index + 1, stage: stage.name, step: step.name, kind: step.kind,
    flowAction: step.actionId || null, view: step.viewId || null,
    design: step.designId ? designs[step.designId]?.name ?? null : null,
    template: step.designId && designs[step.designId] ? templateKey(stepTemplateOptions(flow, step)) : null,
  }));
  const setup = [
    `CASE FLOW: ${flow.name}${flow.caseTypeID ? ` (${flow.caseTypeID})` : ''}`,
    '',
    'Pega runs this flow: stages, steps, routing and validation stay in your case type. Each step below',
    'has a published FORM template. In App Studio open the case type, then for each step open its view',
    '(the flow action\'s view), choose Edit, and select the template named below as the view template.',
    '',
    ...steps.map(entry => `${String(entry.order).padStart(2)}. ${entry.stage} > ${entry.step}${entry.flowAction ? ` [flow action ${entry.flowAction}${entry.view ? `, view ${entry.view}` : ''}]` : ''}\n    ${entry.template ? `template ${entry.template}` : 'no design linked: keep the default view'}`),
    '',
    'Field properties must exist on the case type. Save a copy of each view before changing its template.',
    'A template missing from the picker or showing "Component not found": the ruleset version must be unlocked and in',
    'the application stack, and the component enabled for the application. An old version still showing after a republish:',
    'Pega keeps the ?v= stamp, so hard-reload with the cache disabled or open a fresh Pega session.',
  ].join('\n');
  return { flow: { name: flow.name, caseTypeID: flow.caseTypeID }, steps, setup };
}

/** Which step a live assignment corresponds to: flow action match first, then view, then order. */
export function matchStep(flow: CaseFlow, assignment: { actionId?: string; viewId?: string; name?: string }, fallbackIndex: number): FlowStep | undefined {
  const steps = flowSteps(flow).map(entry => entry.step);
  return (assignment.actionId && steps.find(step => step.actionId === assignment.actionId))
    || (assignment.viewId && steps.find(step => step.viewId === assignment.viewId))
    || (assignment.name && steps.find(step => step.name.toLowerCase() === assignment.name!.toLowerCase()))
    || steps[fallbackIndex];
}

/** The step a live assignment belongs to when keeping its case values: the same match placeRecordedStep uses for a
 *  recorded step (flow action, else step name), so a renamed or moved stage still finds its step. The stage only breaks
 *  a tie between two steps that share a flow action (the same action reused in another stage, which must not seed the
 *  wrong screen). */
export function recordedStepFor(flow: CaseFlow, stageName: string, actionId: string, name: string): FlowStep | undefined {
  const wantedStage = (stageName.trim() || 'Create').toLowerCase();
  const wantedName = name.trim().toLowerCase();
  const matches = flowSteps(flow).filter(entry => (actionId && entry.step.actionId === actionId) || (!!wantedName && entry.step.name.trim().toLowerCase() === wantedName));
  return (matches.find(entry => entry.stage.name.trim().toLowerCase() === wantedStage) ?? matches[0])?.step;
}

/** Pega's error routing when a case's own flow fails (ASSIGN-WORKBASKET …!FLOWPROBLEMS, "Problem Flow Assignment"): not a screen to record. */
export const isFlowProblem = (assignment: { id: string; name?: string }) => /!FLOWPROBLEMS$/i.test(assignment.id) || /^problem flow/i.test(assignment.name ?? '');

/**
 * Places a recorded screen in the flow: links it to an existing step of the same action/name (or the empty create
 * step), else adds it to the stage named like Pega's stage. A new flow's placeholder "Create" stage takes Pega's
 * stage name (merging into that stage when it already exists), so the flow mirrors the case type's real stages.
 * `makeDesign` is only called when a design is needed. Returns the flow and whether the screen was already recorded.
 */
/** A step recorded again (its old recording could not be the redesign's baseline): the fresh recording becomes the step's
 *  screen. Nothing is dropped: when the step has no redesign, its old screen (perhaps edited in place) becomes the
 *  redesign, so preview, publish and export show what they showed before; the flow action and view follow the fresh
 *  recording. Designs are never deleted here.
 *  `untouched`: the old screen is exactly as recorded, so there is nothing of the person's to keep in use.
 *  `changed`: Pega's step differs from the old recording. A step with redesigns then remembers the recording they were
 *  made from (the oldest one not looked at yet), so its changes can be taken or left. */
export function recordStepAgain(flow: CaseFlow, step: FlowStep, freshDesignId: string, actionId: string, viewId: string, oldLoads: boolean, { untouched = false, changed = false } = {}): CaseFlow {
  // A missing old screen is never promoted: the redesign would point at nothing and hide the fresh recording.
  const promote = !step.redesignId && oldLoads && !untouched;
  const from = changed && oldLoads && (promote || stepVersions(step).length > 0) ? step.changedFrom ?? step.designId : step.changedFrom;
  return updateStep(flow, step.id, { designId: freshDesignId, actionId: actionId || step.actionId, viewId: viewId || step.viewId, ...(promote ? { redesignId: step.designId } : {}), ...(from ? { changedFrom: from } : {}) });
}
/** The changes were taken or left: the step's redesign is up to date with its recording. */
export const changesSeen = (flow: CaseFlow, stepId: string): CaseFlow => updateStep(flow, stepId, { changedFrom: undefined });
/** Steps whose redesign in use was made before Pega changed the step. */
export const changedSteps = (flow: CaseFlow) => flow.screens === 'recorded' ? [] : flowSteps(flow).filter(({ step }) => step.changedFrom && step.redesignId && step.changedFrom !== step.redesignId);

export function placeRecordedStep(flow: CaseFlow, stageName: string, step: { name: string; kind: StepKind; actionId: string; viewId: string }, makeDesign: () => string): { flow: CaseFlow; already: boolean } {
  const target = stageName.trim() || 'Create';
  const existing = flowSteps(flow).find(entry => (step.actionId && entry.step.actionId === step.actionId) || entry.step.name.toLowerCase() === step.name.toLowerCase())
    ?? (step.kind === 'create' ? flowSteps(flow).find(entry => entry.step.kind === 'create' && !entry.step.designId) : undefined);
  if (existing?.step.designId) return { flow, already: true };
  const designId = makeDesign();
  if (existing) {
    let next = updateStep(flow, existing.step.id, { designId, actionId: step.actionId, viewId: step.viewId, kind: step.kind, name: step.name });
    const placeholder = existing.stage.name === 'Create' && target.toLowerCase() !== 'create';
    if (placeholder) {
      const named = next.stages.find(stage => stage.name.toLowerCase() === target.toLowerCase());
      if (!named) next = updateStage(next, existing.stage.id, { name: target });
      else {
        const moved = next.stages.find(stage => stage.id === existing.stage.id)!.steps.find(item => item.id === existing.step.id)!;
        next = removeStep(next, existing.step.id);
        next = touch(next, next.stages.map(stage => stage.id === named.id ? { ...stage, steps: [moved, ...stage.steps] } : stage));
        if (!next.stages.find(stage => stage.id === existing.stage.id)?.steps.length) next = removeStage(next, existing.stage.id);
      }
    }
    return { flow: next, already: false };
  }
  const [withStage, stageId] = ensureStage(flow, target);
  return { flow: addStep(withStage, stageId, createStep(step.name, step.kind, designId, step.actionId, step.viewId)), already: false };
}

/** Orders recorded fields like the published studio design they come from (template settings carry no order). */
export function orderLikeDesign<T extends { property: string }>(fields: T[], design: Design | null | undefined): T[] {
  if (!design) return fields;
  const order = new Map<string, number>();
  const walk = (node: Design['root']) => { if (node.property && !order.has(node.property)) order.set(node.property, order.size); node.children.forEach(walk); };
  walk(design.root);
  const rank = (field: T) => order.get(field.property.replace(/^\./, '')) ?? Number.MAX_SAFE_INTEGER;
  return fields.map((field, index) => ({ field, index })).sort((a, b) => rank(a.field) - rank(b.field) || a.index - b.index).map(entry => entry.field);
}

/** The view template a DX assignment response renders (e.g. "Studio_Forms_RecipeCaptureForm"), '' when none. */
export function viewTemplateOf(data: unknown): string {
  const ui = (data as { uiResources?: { root?: { config?: { name?: string } }; resources?: { views?: Record<string, unknown> } } })?.uiResources;
  const name = ui?.root?.config?.name;
  const variants = name ? ui?.resources?.views?.[name] : undefined;
  const view = (Array.isArray(variants) ? variants[0] : variants) as { config?: { template?: unknown } } | undefined;
  return typeof view?.config?.template === 'string' ? view.config.template : '';
}

/** A readable name from a case type ID when Pega's list is not loaded: MyOrg-App-Work-RecipeCapture → "Recipe Capture". */
export const caseTypeLabel = (id: string) => (id.split('-').filter(Boolean).pop() ?? id).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ').trim() || id;

/**
 * Mirrors the case type's stages (from caseInfo.stages: primary in order, then alternates) in the flow, so a recording
 * shows the whole life cycle, including stages without screens and alternate stages a run did not visit. Stages the
 * user added keep their place after Pega's. A completed stage without recorded screens is marked automatic.
 */
export function syncStages(flow: CaseFlow, stages: { name: string; id?: string; type?: string; status?: string }[]): CaseFlow {
  if (!stages.length) return flow;
  const lower = (name: string) => name.trim().toLowerCase();
  const pega = stages.filter(stage => stage.name.trim());
  const known = new Set(pega.map(stage => lower(stage.name)));
  // Primary stages in Pega's order. Pega lists visited alternates first, so alternates follow their stage ID
  // (ALT1, ALT2… = the case designer's order); without an ID they keep their place in the flow, new ones after.
  const rank = (stage: { name: string; id?: string; type?: string }, index: number) => {
    if (!/alternate/i.test(stage.type ?? '')) return index;
    const number = /(\d+)$/.exec(stage.id ?? '')?.[1];
    if (number) return 1000 + Number(number);
    const at = flow.stages.findIndex(item => lower(item.name) === lower(stage.name));
    return 2000 + (at >= 0 ? at : 500 + index);
  };
  pega.sort((a, b) => rank(a, stages.indexOf(a)) - rank(b, stages.indexOf(b)));
  const ordered: FlowStage[] = pega.map(stage => {
    const existing = flow.stages.find(item => lower(item.name) === lower(stage.name));
    const base = existing ?? createStage(stage.name.trim());
    const alternate = /alternate/i.test(stage.type ?? '');
    const automatic = !base.steps.length && /completed/i.test(stage.status ?? '') ? true : base.steps.length ? undefined : base.automatic;
    return { ...base, ...(alternate ? { alternate: true } : {}), ...(automatic ? { automatic: true } : { automatic: undefined }) };
  });
  const others = flow.stages.filter(stage => !known.has(lower(stage.name)));
  return touch(flow, [...ordered, ...others].map(stage => { const { automatic, ...rest } = stage; return automatic ? { ...rest, automatic } : rest; }));
}

/**
 * The kind of a recorded step: the create form, an approval when Pega's screen offers approve/reject buttons (never
 * guessed from the step's name: "Review recipe" is often an ordinary form), else an assignment.
 */
export function recordedStepKind(createForm: boolean, data: unknown): 'create' | 'approval' | 'assignment' {
  if (createForm) return 'create';
  return approvalDecisionsOf(data).length ? 'approval' : 'assignment';
}

/**
 * Approval steps (Constellation approveCase / rejectCase buttons) are one flow action; the decision is the case
 * property pyApprovalResult ("Approved" / "Rejected") sent with it. Returns the decisions the screen offers.
 */
export function approvalDecisionsOf(data: unknown): { label: string; value: 'Approved' | 'Rejected' }[] {
  const buttons = (data as { uiResources?: { actionButtons?: { main?: unknown[]; secondary?: unknown[] } } })?.uiResources?.actionButtons;
  const all = [...(buttons?.main ?? []), ...(buttons?.secondary ?? [])] as { jsAction?: string; name?: string }[];
  const out: { label: string; value: 'Approved' | 'Rejected' }[] = [];
  for (const button of all) {
    if (button?.jsAction === 'approveCase') out.push({ label: button.name || 'Approve', value: 'Approved' });
    if (button?.jsAction === 'rejectCase') out.push({ label: button.name || 'Reject', value: 'Rejected' });
  }
  return out;
}

// Why a recording stops, and what Pega did on its own between screens ------------------------------------------

interface StopInfo {
  id: string; businessId?: string; status?: string; stage?: { label?: string; id?: string };
  assignments: { name: string; canPerform: boolean; assignee?: string; assigneeType?: string }[];
}
const isQueue = (type = '', assignee = '') => /workbasket|queue/i.test(type) || (!type && /:/.test(assignee));
/**
 * Plain-language reason the recorder cannot go on (`waiting` = the case is still open, so moving it to another
 * stage can continue the recording). Assignments routed to someone else name who has them.
 */
export function stopReason(info: StopInfo, asSignedInUser = false): { text: string; waiting: boolean } {
  const label = info.businessId || info.id;
  const stage = info.stage?.label || info.stage?.id || '';
  if (/^resolved/i.test(info.status ?? '')) return { text: `${label} is ${info.status}: the case is finished. Recording finished.`, waiting: false };
  const others = info.assignments.filter(item => !item.canPerform);
  if (others.length) {
    const who = others.map(item => `"${item.name}" ${isQueue(item.assigneeType, item.assignee) ? `in work queue ${item.assignee || '(unnamed)'}` : `with ${item.assignee || 'another operator'}`}`).join(', ');
    const fix = asSignedInUser
      ? 'Add the signed-in user to that work queue (or route the step to them) in App Studio, or move the case to another stage below.'
      : 'Add the studio operator to that work queue (or route the step to them) in App Studio, record as the signed-in user (runner) instead, or move the case to another stage below.';
    return { text: `${label} is waiting on ${who}${stage ? ` in stage ${stage}` : ''}, which ${asSignedInUser ? 'the signed-in user' : 'the studio operator'} cannot perform. ${fix}`, waiting: true };
  }
  return { text: `${label} is open${stage ? ` in stage ${stage}` : ''}${info.status ? ` (status ${info.status})` : ''} with no assignment: Pega is waiting on something without a screen (a wait or timer step, a background step, a child case, or a stage set to "Wait for a user action"). Move the case to another stage below, or check the flow in App Studio.`, waiting: true };
}

/**
 * Parallel steps: the assignments of a case the operator can perform at the same time (a split in the flow opens
 * several). The recorder records one at a time and lets the user pick which; the note names them all.
 */
export function parallelSteps<T extends { canPerform: boolean; name: string }>(assignments: T[]): { open: T[]; note: string } {
  const open = assignments.filter(item => item.canPerform);
  return { open, note: open.length > 1 ? `${open.length} steps are open at the same time (parallel): ${open.map(item => `"${item.name}"`).join(', ')}. Recording them one after another; choose which one next below.` : '' };
}

interface HistoryRow { pzInsKey?: unknown; pxTimeCreated?: unknown; pyMessageKey?: unknown; pyMemo?: unknown }
/**
 * New case history entries (oldest first) that Pega wrote on its own: automatic stage moves, status changes,
 * correspondence, utilities that log. Entries that only mirror the recorder's own work (a submitted screen, a new
 * assignment, the case being created, a stage move the recorder asked for) are left out. Marks every row as seen.
 */
export function automaticEvents(rows: readonly HistoryRow[], seen: Set<string>, ownMoveTo = ''): string[] {
  const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
  const fresh = rows
    .map(row => ({ key: text(row.pzInsKey) || `${text(row.pxTimeCreated)}|${text(row.pyMessageKey)}`, time: text(row.pxTimeCreated), message: text(row.pyMessageKey), memo: text(row.pyMemo) }))
    .filter(row => row.message && !seen.has(row.key))
    .sort((a, b) => a.time.localeCompare(b.time));
  fresh.forEach(row => seen.add(row.key));
  const own = (message: string) => /completed by performing|^item created|^assigned to /i.test(message)
    || (!!ownMoveTo && !/automatic/i.test(message) && new RegExp(`^case moved from .+ to ${ownMoveTo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.?$`, 'i').test(message));
  return fresh.filter(row => !own(row.message)).map(row => row.memo && row.memo !== row.message ? `${row.message} (${row.memo})` : row.message);
}

/** The app a design belongs to (a flow's Home or Case page, or one of its step screens) when that flow has an App shell:
 * the exported app draws the design with the shell's theme, so the canvas does too. Null for the shell itself. */
export function appShellOf(flows: readonly CaseFlow[], designId: string): { flow: CaseFlow; shellId: string } | null {
  for (const flow of flows) {
    const shellId = flow.pages?.shell;
    if (!shellId || shellId === designId) continue;
    const steps = flowSteps(withScreens(flow)).map(({ step }) => step.designId);
    if (flow.pages?.home === designId || flow.pages?.casePage === designId || steps.includes(designId)) return { flow, shellId };
  }
  return null;
}

/** A design holding only this node (as published Display-as Fields draw it): same theme and style, no padding. */
export function singleNodeDesign(design: Design, node: StudioNode): Design {
  return { ...design, root: { ...design.root, kind: 'column', padding: 0, gap: 0, height: 0, children: [node] } };
}
