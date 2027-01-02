// The case type workspace: one page that walks a case type
// from Connect to Export app, with a status line per step and the place the person left off. Pure module: the caller
// passes in what it read (connection, publish records, guarded runs); tested in case-journey.test.ts.
import { changedSteps, flowSteps, redesignCount, screenOf, cockpitChosen } from './flow.ts';
import type { CaseFlow } from './flow.ts';
import { scopedKey } from './scope.ts';
import { flatten } from './studio.ts';
import { fieldKinds, isContainer } from './studio-model.ts';
import type { Design } from './studio-model.ts';
import { SHELLS, shellLookOf } from './shells.ts';
import { readStoredJson, writeStoredJson } from './storage.ts';

export type JourneyStep = 'connect' | 'record' | 'redesign' | 'pages' | 'publish' | 'export';
export const JOURNEY_STEPS: readonly { id: JourneyStep; label: string; optional?: boolean; finish?: boolean }[] = [
  { id: 'connect', label: 'Connect' },
  { id: 'record', label: 'Record' },
  { id: 'redesign', label: 'Redesign' },
  { id: 'pages', label: 'App pages', optional: true },
  // 2026-12-22: publishing and exporting are each optional; a case type is finished with either one, or both.
  { id: 'publish', label: 'Publish to Pega', finish: true },
  { id: 'export', label: 'Export app', finish: true },
];
/** Where the workspace can open: a step, or all case types of the application together. */
export type CasePlace = JourneyStep | 'application';
export const isJourneyStep = (value: unknown): value is JourneyStep => JOURNEY_STEPS.some(step => step.id === value);
export const stepLabel = (step: JourneyStep) => JOURNEY_STEPS.find(item => item.id === step)?.label ?? step;

/** Where the person was (this device only, not synced): the workspace or the canvas, the case type and its step. */
export interface JourneyMemory {
  v: 1;
  place: 'case' | 'design';
  flowId: string;
  step: JourneyStep;
  /** When each case type's app was last downloaded (Export app), and with how many screens. */
  exported?: Record<string, { at: number; screens: number }>;
}
const KEY = () => scopedKey('case-journey.v1');
const EMPTY: JourneyMemory = { v: 1, place: 'design', flowId: '', step: 'record' };

/** Reads the remembered place; anything unreadable or unknown falls back to the canvas. */
export function parseJourney(value: unknown): JourneyMemory {
  if (!value || typeof value !== 'object') return { ...EMPTY };
  const raw = value as Record<string, unknown>;
  const exported: JourneyMemory['exported'] = {};
  if (raw.exported && typeof raw.exported === 'object') {
    for (const [id, entry] of Object.entries(raw.exported as Record<string, unknown>)) {
      const at = Number((entry as { at?: unknown })?.at), screens = Number((entry as { screens?: unknown })?.screens);
      if (id && Number.isFinite(at) && Number.isFinite(screens)) exported[id] = { at, screens };
    }
  }
  return {
    v: 1,
    place: raw.place === 'case' ? 'case' : 'design',
    flowId: typeof raw.flowId === 'string' ? raw.flowId.slice(0, 100) : '',
    step: isJourneyStep(raw.step) ? raw.step : 'record',
    ...(Object.keys(exported).length ? { exported } : {}),
  };
}
export const loadJourney = (): JourneyMemory => parseJourney(readStoredJson<unknown>(KEY(), null));
/** Saves a change to the remembered place (a full browser storage only loses the memory, never breaks the page). */
export function saveJourney(patch: Partial<JourneyMemory>): JourneyMemory {
  const next = parseJourney({ ...loadJourney(), ...patch });
  writeStoredJson(KEY(), next);
  return next;
}

export type StepState = 'done' | 'partly' | 'todo' | 'optional' | 'attention';
export interface StepStatus { state: StepState; text: string }

export interface JourneyInput {
  flow: CaseFlow | null;
  /** The studio's connection in this tab. */
  connection: { state: 'connected' | 'signed-out' | 'none'; host?: string; version?: string; caseTypes?: number };
  /** Redesigned steps published from this browser and not changed since (case-redesign publishedRedesigns), and where. */
  published?: { count: number; ruleset?: string; version?: string };
  /** Redesigned screens Publish and set up would take now (its plan has no blocker); missing = every redesigned one. */
  ready?: number;
  /** Redesigned screens it holds back (a blocker: no view, check errors, ...). */
  held?: number;
  /** A guarded Set up run is still open (put back or keep). */
  openRun?: boolean;
  /** Check errors on the screens in use, when the caller counted them. */
  toFix?: number;
  /** The last download of this case type's app, and the newest change to the flow or its screens since. */
  exported?: { at: number; screens: number };
  changedAt?: number;
  now?: number;
}

/** Steps that have a screen recorded from Pega (a design and the Pega view it came from). */
export const recordedSteps = (flow: CaseFlow) => flowSteps(flow).filter(({ step }) => step.designId && step.viewId);
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
export function ago(at: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - at) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${plural(minutes, 'minute')} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${plural(hours, 'hour')} ago`;
  return `${plural(Math.round(hours / 24), 'day')} ago`;
}

/** One status line per step of the workspace: what is done, from what the studio knows (never more). */
/** The look of the app's menu, as App pages names it: for a designed App shell its look ('' when the shell keeps its own
 *  colours), else the ready-made shell's look ("Original" by default). Step 4 and Export say the same. */
export function menuLookName(flow: CaseFlow): string {
  const lookName = (id: string | undefined, kit?: { name: string }) => id === 'kit' ? kit?.name ?? '' : id && id !== 'classic' ? SHELLS.find(item => item.id === id)?.name ?? '' : '';
  if (flow.pages?.shell) return lookName(flow.shellDesignLook, flow.designLookKit);
  return flow.shellLook === 'kit' ? flow.lookKit?.name ?? 'Original' : flow.shellLook === 'hue' && flow.shellHue ? 'One colour' : SHELLS.find(item => item.id === shellLookOf(flow.shellLook))?.name ?? 'Original';
}

export function journeyStatus(input: JourneyInput): Record<JourneyStep, StepStatus> {
  const { flow, connection } = input;
  const now = input.now ?? Date.now();
  const connect: StepStatus = connection.state === 'connected'
    ? { state: 'done', text: ['Connected', connection.host, connection.version ? `Infinity ${connection.version}` : '', connection.caseTypes ? plural(connection.caseTypes, 'case type') : ''].filter(Boolean).join(' · ') }
    : connection.state === 'signed-out' ? { state: 'todo', text: `Not signed in${connection.host ? ` · ${connection.host}` : ''}` }
    : { state: 'todo', text: 'Not connected in this tab' };
  if (!flow) return { connect, record: { state: 'todo', text: 'Choose a case type' }, redesign: { state: 'todo', text: 'Record first' }, pages: { state: 'optional', text: 'optional' }, publish: { state: 'todo', text: 'Record first' }, export: { state: 'todo', text: 'Record first' } };

  const all = flowSteps(flow);
  const withScreen = all.filter(({ step }) => step.designId);
  const recorded = recordedSteps(flow);
  const stages = flow.stages.filter(stage => stage.steps.some(step => step.designId)).length;
  const without = all.length - withScreen.length;
  const record: StepStatus = !flow.caseTypeID && !withScreen.length ? { state: 'todo', text: 'Choose a case type' }
    : !withScreen.length ? { state: 'todo', text: 'Nothing recorded yet' }
    : { state: 'done', text: `${plural(withScreen.length, 'screen')} ${recorded.length === withScreen.length ? 'recorded' : 'in the flow'} · ${plural(stages, 'stage')}${without ? ` · ${plural(without, 'step')} without a screen` : ''}` };

  if (flow.sample) record.text = `${plural(withScreen.length, 'sample screen')} · ${plural(stages, 'stage')}`;

  const redesigned = redesignCount(flow);
  const changed = changedSteps(flow).length;
  const toFix = `${changed ? ` · ${changed} changed in Pega` : ''}${input.toFix ? ` · ${input.toFix} to fix` : ''}`;
  const redesign: StepStatus = !withScreen.length ? { state: 'todo', text: 'Record first' }
    : !redesigned ? { state: 'todo', text: `No screen redesigned yet · ${withScreen.length} as recorded` }
    : flow.screens === 'recorded' ? { state: 'attention', text: `${redesigned} redesigned, not in use (using screens as recorded)` }
    : { state: input.toFix || changed ? 'attention' : redesigned >= withScreen.length ? 'done' : 'partly', text: `${redesigned} of ${plural(withScreen.length, 'screen')} redesigned${toFix}` };

  const pages = flow.pages ?? {};
  const designLook = menuLookName(flow);
  const menu = pages.shell ? `your design${designLook ? `, ${designLook}` : ''}` : designLook;
  const home = pages.home ? 'your design' : 'My work';
  const casePage = pages.casePage ? 'your design' : cockpitChosen(flow) ? 'Case cockpit' : 'Simple lists';
  const pagesStatus: StepStatus = { state: 'optional', text: `Menu: ${menu} · Home: ${home} · Case page: ${casePage}` };

  const run = input.openRun ? 'A run is open · ' : '';
  const published = input.published?.count ?? 0;
  const where = input.published?.ruleset ? ` · ${[input.published.ruleset, input.published.version].filter(Boolean).join(' ')}` : '';
  // Only screens the run would take count (review fb890da 8): none while the case type uses screens as recorded.
  const ready = flow.screens === 'recorded' ? 0 : input.ready ?? redesigned;
  const heldNote = input.held ? ` · ${input.held} held back` : '';
  const publish: StepStatus = flow.sample ? { state: 'optional', text: 'Needs a case type of your own' }
    : !withScreen.length ? { state: 'todo', text: 'Record first' }
    : !redesigned ? { state: input.openRun ? 'attention' : 'optional', text: `${run}Nothing to publish: no screen is redesigned` }
    : flow.screens === 'recorded' ? { state: input.openRun ? 'attention' : 'optional', text: `${run}Nothing to publish: the case type uses screens as recorded` }
    : !ready ? { state: 'attention', text: `${run}Nothing ready to publish${heldNote}` }
    : published ? { state: input.openRun || input.held ? 'attention' : published >= ready ? 'done' : 'partly', text: `${run}${published} of ${ready} published from this browser${where}${heldNote}` }
    : { state: input.openRun || input.held ? 'attention' : 'optional', text: `${run}Not published · ${plural(ready, 'redesigned screen')} ready${heldNote}` };

  const exported = input.exported;
  const exportStatus: StepStatus = !withScreen.length ? { state: 'todo', text: 'Record first' }
    : !exported ? { state: 'optional', text: `Not downloaded yet · ${plural(withScreen.length, 'screen')}` }
    : (input.changedAt ?? 0) > exported.at ? { state: 'attention', text: `Changed since the download (${ago(exported.at, now)})` }
    : { state: 'done', text: `Downloaded ${ago(exported.at, now)} · ${plural(exported.screens, 'screen')}` };

  return { connect, record, redesign, pages: pagesStatus, publish, export: exportStatus };
}

/** The first step still to do, for "next:" lines; publishing and exporting are a choice, so they read as one. */
export function nextStep(status: Record<JourneyStep, StepStatus>): string {
  if (status.record.state === 'todo') return 'Record';
  if (status.redesign.state === 'todo') return 'Redesign';
  if (status.publish.state !== 'done' && status.export.state !== 'done') return 'Publish to Pega or Export app';
  return '';
}

/** One line for a case type (Projects home): screens, redesigns and what is left. */
export function flowSummary(flow: CaseFlow, status: Record<JourneyStep, StepStatus>): string {
  const screens = flowSteps(flow).filter(({ step }) => step.designId).length;
  if (!screens) return 'Not recorded yet';
  const parts = [plural(screens, 'screen'), `${redesignCount(flow)} redesigned`];
  if (flow.sample) return ['To try without Pega', ...parts].join(' · ');
  if (status.export.state === 'done') parts.push(status.export.text.replace(/ ·.*$/, '').replace(/^Downloaded/, 'exported'));
  // Read the counts from the step's own line, so a part-published case type says "7 of 8 published" and never also
  // "not published or exported yet" (seen on Projects home 2026-12-24); an open run or a held redesign keeps its count.
  const published = /(\d+) of (\d+) published/.exec(status.publish.text);
  if (published && Number(published[1]) > 0) parts.push(Number(published[1]) >= Number(published[2]) ? 'published' : `${published[1]} of ${published[2]} published`);
  // A held redesign is not in Pega even when every ready screen is: say so (review 2026-12-24).
  const held = / · (\d+) held back/.exec(status.publish.text);
  if (held) parts.push(`${held[1]} held back`);
  const next = nextStep(status);
  if (next === 'Publish to Pega or Export app') { if (!published || Number(published[1]) === 0) parts.push('not published or exported yet'); }
  else if (next) parts.push(`next: ${next}`);
  return parts.join(' · ');
}

/** Where a design sits in the case types (for the strip above the canvas); a design in several prefers `preferFlowId`. */
export interface DesignPlace {
  flow: CaseFlow;
  role: 'recorded' | 'redesign' | 'home' | 'casePage' | 'shell';
  stage?: string;
  step?: string;
  stepId?: string;
  /** Position among the steps that have a screen (1-based), and how many there are. */
  index: number;
  total: number;
}
export function designInFlow(flows: readonly CaseFlow[], designId: string, preferFlowId = ''): DesignPlace | null {
  if (!designId) return null;
  const ordered = [...flows].sort((a, b) => Number(b.id === preferFlowId) - Number(a.id === preferFlowId));
  for (const flow of ordered) {
    const screens = flowSteps(flow).filter(({ step }) => step.designId);
    const at = screens.findIndex(({ step }) => step.redesignId === designId || (step.versions ?? []).includes(designId) || step.designId === designId);
    if (at >= 0) {
      const { stage, step } = screens[at];
      const role = step.designId === designId ? 'recorded' : 'redesign';
      return { flow, role, stage: stage.name, step: step.name, stepId: step.id, index: at + 1, total: screens.length };
    }
    const page = (['shell', 'home', 'casePage'] as const).find(key => flow.pages?.[key] === designId);
    if (page) return { flow, role: page, index: 0, total: screens.length };
  }
  return null;
}
/** The screen in use on the step before or after this one (for ‹ Previous screen / Next screen ›). */
export function neighbourScreen(place: DesignPlace, offset: -1 | 1): string {
  const screens = flowSteps(place.flow).filter(({ step }) => step.designId);
  const next = screens[place.index - 1 + offset];
  return next ? screenOf(place.flow, next.step) : '';
}

/** Said on the window when something a status line reads changed outside the workspace's own state (a publish record,
 *  a guarded run): the workspace reads its lines again. */
export const JOURNEY_CHANGED = 'formfetti-journey-changed';
export const journeyChanged = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(JOURNEY_CHANGED)); };

/** What sets one version of a step's screen apart, worked out from the design itself (2026-12-22: versions are
 *  told apart by a name you choose plus these labels): its layout, how many fields, the other parts, motion, look, and
 *  (from the caller) its checks and whether this browser published it. */
export function versionLabels(design: Design, extra: { errors?: number; warnings?: number; published?: boolean } = {}): string[] {
  const nodes = flatten(design.root).filter(node => node.id !== design.root.id);
  const fields = nodes.filter(node => fieldKinds.has(node.kind)).length;
  const parts = nodes.filter(node => !fieldKinds.has(node.kind) && !isContainer(node)).length;
  const columns = Math.max(1, ...nodes.filter(node => node.kind === 'row').map(node => node.columns || 1));
  const moves = (design.theme.style?.motion && design.theme.style.motion !== 'off') || nodes.some(node => node.interaction?.enter && node.interaction.enter !== 'none');
  return [
    columns > 1 ? `${columns} columns` : 'one column',
    plural(fields, 'field'),
    ...(parts ? [`+ ${plural(parts, 'part')}`] : []),
    ...(moves ? ['motion'] : []),
    // The kit it was styled with, else the studio theme it uses (review cb78c9d 8: not "Pega's look" for any design).
    `look: ${design.kit?.name ?? `${design.theme.theme} theme`}`,
    ...(extra.errors ? [`${extra.errors} to fix`] : extra.warnings ? [plural(extra.warnings, 'warning')] : ['checks pass']),
    ...(extra.published ? ['published'] : []),
  ];
}
