// What a design or selection publishes as (Form template, Field or Widget), why, and what a republish under the same
// component key changes. Pure: no React, no storage, no network. The publish dialogs and the store build on it.
import { parseServerPublish, parseServers } from './publish-servers.ts';
import type { ServerPublish } from './publish-servers.ts';
import { catalogue, findNode, flatten, templateDefaults } from './studio.ts';
import type { Design, StudioNode, UsedFor } from './studio.ts';
import type { CaseFlow } from './flow.ts';
import { caseNodeOf, dxDecision, dxDefaults, dxFieldKinds, dxSelection, liveNodeOf, ownFieldOf } from './pega-dx.ts';
import type { DxOptions, DxType } from './pega-dx.ts';
import { displayAsFieldNodes, displayAsPrint, embeddedFieldKinds } from './pega-fields.ts';
import { isBindable } from './data-source.ts';
import { hashText } from './shared-text.ts';
import { parseBuild } from './component-health.ts';
import type { BuildStamp } from './component-health.ts';

/** 'details' = a Read-only display (view Template subtype DETAILS): it never stands in for a FORM in a view. */
export type PublishKind = 'form' | 'field' | 'widget' | 'details';
export const publishKinds: readonly PublishKind[] = ['form', 'field', 'widget', 'details'];
/** What content publishes as on its own; a Read-only display is always chosen explicitly. */
export type ContentKind = Exclude<PublishKind, 'details'>;
/** Only widgets have a variant: missing = static (every older record), 'editable' = saves through Edit details. */
export type PublishVariant = 'editable';

export function kindOfDxType(type: DxType): ContentKind {
  return type === 'Template' ? 'form' : type === 'Field' ? 'field' : 'widget';
}
export function kindLabel(kind: PublishKind, variant?: PublishVariant): string {
  if (kind === 'widget' && variant === 'editable') return 'Editable widget';
  return kind === 'form' ? 'Form template' : kind === 'field' ? 'Field' : kind === 'details' ? 'Read-only display' : 'Widget';
}
const withArticle = (kind: PublishKind, variant?: PublishVariant) => {
  const label = kindLabel(kind, variant);
  return `${/^[AEIOU]/.test(label) ? 'an' : 'a'} ${label}`;
};

export interface PublishDecision { kind: ContentKind; reason: string; subtype?: string; live: boolean }

const kindName = (node: StudioNode) => catalogue.find(item => item.kind === node.kind)?.label ?? node.kind;

/** What the nodes publish as and a one-line reason, from the same helper the export uses (dxDecision). */
export function publishAs(nodes: readonly StudioNode[], options: { publishToPega?: boolean; design?: Design } = {}): PublishDecision {
  if (options.publishToPega) return { kind: 'form', reason: 'Publish to Pega always publishes the whole design as a form template', live: false };
  const own = ownFieldOf(options.design, nodes);
  if (own) return { kind: 'field', reason: `Your own component on ${/^[AEIOU]/.test(own.setting.pegaType ?? '') ? 'an' : 'a'} ${own.setting.pegaType} property → Field (${own.subtype}), placed in Pega's own form`, subtype: own.subtype, live: false };
  const decision = dxDecision(nodes);
  const kind = kindOfDxType(decision.type);
  if (kind === 'field') return { kind, reason: `One ${kindName(nodes[0])} field → Field (${decision.subtype})`, subtype: decision.subtype, live: false };
  if (kind === 'form') {
    const count = nodes.reduce((sum, node) => sum + flatten(node).filter(item => embeddedFieldKinds.has(item.kind)).length, 0);
    return { kind, reason: `Contains ${count} field${count === 1 ? '' : 's'} → Form template`, live: false };
  }
  const caseNode = caseNodeOf(nodes);
  if (decision.live && caseNode) return { kind, reason: 'One Pega case widget → live on the open case (reads and changes it as the signed-in user)', live: true };
  if (decision.live) return { kind, reason: `One data component bound to ${liveNodeOf(nodes)?.source?.dataPage ?? 'a data page'} → live widget`, live: true };
  const sample = nodes.length === 1 && isBindable(nodes[0].kind);
  return { kind, reason: sample ? 'No fields → Widget (shows sample data)' : 'No fields → Widget', live: false };
}

export interface PublishBinding { setting: string; nodeId: string; label: string }
export interface PublishRecordOptions { organization: string; library: string; name: string; label: string }
export interface PublishRecord {
  designId: string;
  kind: PublishKind;
  /** Widgets only: 'editable' saves to the case; missing = static. */
  variant?: PublishVariant;
  designName: string;
  /** The whole design was published (Publish to Pega, flow steps, or a DX export of the root). */
  whole: boolean;
  /** Node ids of a DX export selection. */
  selection: string[];
  /** The person's own name parts, reused as the next suggestion. Missing on legacy records. */
  options?: PublishRecordOptions;
  ruleset?: string;
  rulesetVersion?: string;
  /** Value-binding settings of what was published. */
  bindings: PublishBinding[];
  /** Form templates: fingerprint of its App Studio settings and regions (settingsPrint). While a design still gives the
   *  same, Set up can use this published version. */
  settings?: string;
  /** The design was tested as published (src/evidence.ts): when, and how many problems the report lists. */
  tested?: { at: number; problems: number };
  /** Latest saved version at publish time (not necessarily what was published). */
  savedVersionId?: string;
  at: number;
  /** Migrated from the old key → design id map: nothing else is known. */
  legacy?: boolean;
  /** Form templates: how the fields were published ('pega' = Pega's fields in the regions, configured with Pega's
   * gear; 'snapshot' = a display-only picture of the canvas, no fields; missing = drawn by the template with template
   * settings, the older way). A snapshot is recorded so a later editable publish of the same name is release-checked
   * (release check leftover, 2026-12-21); it never settles the release check itself. */
  fieldsMode?: 'pega' | 'snapshot';
  /** The template follows the Pega application's theme (src/app-theme.ts); missing = the design's own look. */
  look?: 'theme';
  /** Published with "Keep the design's own colours" chosen on purpose (Readable by default, 2026-12-07): the next
   *  publish keeps that look. Missing with no `look`: published before the theme became the default for everyone; its
   *  next publish switches to the theme (lookSwitchNote says so). */
  keepOwnColours?: true;
  /** The Infinity patch and publish packages it was built with (src/component-health.ts); missing on records written
   *  before 2026-12-07, which read as "Unknown — republish to record it". */
  build?: BuildStamp;
  /** Published into a Pega component library (library mode; src/library-publish.ts): its Organization_Library name and
   *  version. Missing = a standalone component. */
  library?: { name: string; version: string };
  /** Every Pega server it was published to, by address (src/publish-servers.ts); missing on records written before
   *  2026-12-28. Stays in this browser: no report or checklist names a server. */
  servers?: Record<string, ServerPublish>;
  /** The publish from before servers were noted, when it was published to a known server since. */
  earlier?: ServerPublish;
}

/** The publishing mode a form template's dialog starts with: a template already published keeps its way (so the views
 * using it keep working); a new one gets Pega fields. */
/** Readable by default: every publish follows the app's Pega theme, so it reads in Pega's light and
 *  dark mode, unless the person chose "Keep the design's own colours" for it before (record.keepOwnColours). A
 *  component last published with its own colours without that choice (records written before 2026-12-07) switches. */
/*  A first publish of a design that follows a kit of its own (not Pega Cosmos) starts with the design's look: the
 *  person chose that look on purpose (W1, 2026-12-10: a kit published with the theme lost its colours, corners and
 *  type, so Pega showed a different screen). The design's look still goes through the readable correction. */
export function startLook(record: PublishRecord | undefined, design?: Pick<Design, 'kit'>): 'theme' | 'design' {
  if (record) return record.look !== 'theme' && record.keepOwnColours ? 'design' : 'theme';
  return design?.kit && design.kit.id !== 'kit-pega-cosmos' ? 'design' : 'theme';
}
/** The look a component was last published with (what is in Pega now): missing look = the design's own colours. */
export function publishedLook(record: PublishRecord | undefined): 'theme' | 'design' | undefined {
  return record ? record.look ?? 'design' : undefined;
}
/** What a publish record stores for its look: an explicit "Keep the design's own colours" is remembered, so the next
 *  publish starts with it again. */
export function lookRecord(look: 'theme' | 'design' | undefined): Pick<PublishRecord, 'look' | 'keepOwnColours'> {
  return look === 'design' ? { keepOwnColours: true } : { look: 'theme' };
}
export const LOOK_SWITCHED_NOTE = "Switched to Follow the app's Pega theme so it reads in light and dark mode; choose Keep the design's own colours to go back.";
/** A note when a republish would switch an already-published component to the other look. A new release (…XV2) keeps
 *  the earlier component as it is, so the note names the earlier release and the new one. */
export function lookSwitchNote(record: PublishRecord | undefined, look: 'theme' | 'design', release?: ModeSwitchRelease): string {
  if (!record) return '';
  const before = publishedLook(record);
  if (before === look) return '';
  const newer = release && release.key !== release.replaces ? release : undefined;
  // Switched by the studio itself: published with its own colours before that became a remembered choice.
  if (look === 'theme' && !record.keepOwnColours) {
    return newer
      ? `The earlier release (${newer.replaces}) was published with the design's own colours. This new release (${newer.key}) follows the app's Pega theme so it reads in light and dark mode; choose Keep the design's own colours to keep the design's look.`
      : LOOK_SWITCHED_NOTE;
  }
  if (look === 'theme') {
    return newer
      ? `The earlier release (${newer.replaces}) was published with the design's own colours. This new release (${newer.key}) will take its colours, radius and font from the app's Pega theme: check it in the portal after publishing.`
      : "This component was published with the design's own colours. It will now take its colours, radius and font from the app's Pega theme: check it in the portal after publishing.";
  }
  return newer
    ? `The earlier release (${newer.replaces}) was published following the app's theme. This new release (${newer.key}) will carry the design's own colours (adjusted where they would not read in Pega's light or dark mode) and no longer change with the theme.`
    : "This component was published following the app's theme. It will now carry the design's own colours (adjusted where they would not read in Pega's light or dark mode) and no longer change with the theme.";
}
/** The Publishing mode a form template's dialog opens with: the mode last chosen for this design (remembered when it is
 *  picked, finding 9 of docs/qa/pega-matrix-2026-11-28/findings.md: it fell back to "Pega fields" when the dialog was
 *  reopened after connecting or a reload), else the mode it was last published with, else Pega fields. */
export function startMode(record: PublishRecord | undefined, chosen?: PublishMode): PublishMode {
  if (chosen) return chosen;
  return record && record.kind === 'form' ? record.fieldsMode ?? 'editable' : 'pega';
}
/** The key being published and the key of the earlier record (a new release when they differ; the same key twice for a
 *  true same-key overwrite). */
export interface ModeSwitchRelease { key: string; replaces: string }
/** A note when a republish would switch an already-published form template to the other field mode. A new release
 *  (…V2) leaves the earlier component and the views using it alone, so it says so plainly; a same-key overwrite warns
 *  that those views lose their field settings. */
export function modeSwitchNote(record: PublishRecord | undefined, mode: string | undefined, release: ModeSwitchRelease | undefined): string {
  if (!record || record.kind !== 'form' || mode === 'snapshot') return '';
  const before = record.fieldsMode ?? 'editable';
  const now = mode === 'pega' ? 'pega' : 'editable';
  if (before === now) return '';
  // A snapshot under the same name (the release check could not give it a new one): the picture is replaced.
  if (before === 'snapshot' && !(release && release.key !== release.replaces)) {
    return now === 'pega'
      ? 'This template was published as a display-only snapshot. Publishing it with Pega fields replaces the picture in Pega: add each field in its region in App Studio (or run Set up in Pega) after publishing.'
      : 'This template was published as a display-only snapshot. Publishing it with fields drawn by the template replaces the picture in Pega: bind each field in the template settings after publishing.';
  }
  if (release && release.key !== release.replaces) {
    return now === 'pega'
      ? `This publishes a new release (${release.key}) with Pega fields. Views that use ${release.replaces} keep using ${release.replaces}; place the new release where you want it. Add each field in its region in App Studio (or run Set up in Pega) on the new release.`
      : `This publishes a new release (${release.key}) with fields drawn by the template. Views that use ${release.replaces} keep using ${release.replaces}; place the new release where you want it. Bind each field in the template settings on the new release.`;
  }
  return now === 'pega'
    ? 'This template was published with fields drawn by the template. With Pega fields, the views that use it lose those field settings: add each field in its region in App Studio (or run Set up in Pega) after publishing.'
    : 'This template was published with Pega fields. Switching to fields drawn by the template leaves the fields placed in its regions as overrides; bind each field in the template settings instead.';
}

export const MAX_SELECTION = 50;
export const MAX_BINDINGS = 200;
const MAX_LABEL = 120;
const MAX_TEXT = 200;
const MAX_RECORDS = 1000;
const KEY = /^[A-Za-z0-9_]{1,200}$/;

const text = (value: unknown, max = MAX_TEXT) => typeof value === 'string' ? value.slice(0, max) : '';
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

function parseBinding(value: unknown): PublishBinding | null {
  if (!isObject(value)) return null;
  const setting = text(value.setting), nodeId = text(value.nodeId);
  return setting && nodeId ? { setting, nodeId, label: text(value.label, MAX_LABEL) } : null;
}

/** One stored record, or null when it is unusable. Old entries (a plain design id) become legacy form records. */
export function parsePublishRecord(value: unknown): PublishRecord | null {
  if (typeof value === 'string') {
    return value ? { designId: value.slice(0, MAX_TEXT), kind: 'form', whole: true, selection: [], designName: '', bindings: [], at: 0, legacy: true } : null;
  }
  if (!isObject(value)) return null;
  const designId = text(value.designId);
  const kind = value.kind as PublishKind;
  if (!designId || !publishKinds.includes(kind)) return null;
  const record: PublishRecord = {
    designId, kind, designName: text(value.designName),
    whole: value.whole === true,
    selection: Array.isArray(value.selection) ? value.selection.filter((id): id is string => typeof id === 'string' && !!id).slice(0, MAX_SELECTION).map(id => id.slice(0, MAX_TEXT)) : [],
    bindings: Array.isArray(value.bindings) ? value.bindings.map(parseBinding).filter((item): item is PublishBinding => !!item).slice(0, MAX_BINDINGS) : [],
    at: typeof value.at === 'number' && Number.isFinite(value.at) && value.at > 0 ? value.at : 0,
  };
  // A variant only means something on a widget; unknown ones are dropped (the record reads as a static widget).
  if (kind === 'widget' && value.variant === 'editable') record.variant = 'editable';
  if (isObject(value.options)) {
    const options = value.options;
    record.options = { organization: text(options.organization, 80), library: text(options.library, 80), name: text(options.name, 80), label: text(options.label, MAX_LABEL) };
  }
  if (text(value.ruleset)) record.ruleset = text(value.ruleset, 120);
  if (text(value.rulesetVersion)) record.rulesetVersion = text(value.rulesetVersion, 40);
  if (text(value.savedVersionId)) record.savedVersionId = text(value.savedVersionId);
  if (kind === 'form' && /^[0-9a-f]{16}$/.test(text(value.settings))) record.settings = text(value.settings);
  if (isObject(value.tested) && Number.isFinite(value.tested.at) && (value.tested.at as number) > 0 && Number.isInteger(value.tested.problems) && (value.tested.problems as number) >= 0) record.tested = { at: value.tested.at as number, problems: value.tested.problems as number };
  if (value.legacy === true) record.legacy = true;
  if (kind === 'form' && (value.fieldsMode === 'pega' || value.fieldsMode === 'snapshot')) record.fieldsMode = value.fieldsMode;
  if (value.look === 'theme') record.look = 'theme';
  else if (value.keepOwnColours === true) record.keepOwnColours = true;
  const build = parseBuild(value.build);
  if (build) record.build = build;
  const servers = parseServers(value.servers, parsePublishRecord);
  if (servers) record.servers = servers;
  const earlier = servers && parseServerPublish(value.earlier, parsePublishRecord);
  if (earlier) record.earlier = earlier;
  // Library mode: kept only in its exact shape, so a library publish is never mistaken for a standalone one.
  const library = value.library;
  if (isObject(library) && typeof library.name === 'string' && /^[A-Za-z][A-Za-z0-9]*_[A-Za-z][A-Za-z0-9]*$/.test(library.name) && typeof library.version === 'string' && /^\d+\.\d+\.\d+$/.test(library.version)) record.library = { name: library.name, version: library.version };
  return record;
}

/** The settings and regions App Studio shows for a form template, as a fingerprint ('' when they cannot be read). */
/** `design`: with Pega fields, also the Field components published beside it (Display as), which config.json does not show. */
export function settingsPrint(config: string | undefined, design?: Design): string {
  const beside = design ? displayAsFieldNodes(design).map(displayAsPrint) : [];
  try { const list = (JSON.parse(config ?? '') as { properties?: unknown }).properties; return Array.isArray(list) ? hashText(JSON.stringify(list) + beside.join('')) : ''; } catch { return ''; }
}
/** The release already in Pega that Set up may use although the sheet moved on to the next name: this design's own, with
 *  exactly the settings and regions the design has now. '' = publish first. */
export function releaseForSetup(record: PublishRecord | undefined, releaseFrom: string, designId: string, config: string | undefined, design?: Design): string {
  return !!record?.settings && record.designId === designId && record.fieldsMode !== 'snapshot' && record.settings === settingsPrint(config, record.fieldsMode === 'pega' ? design : undefined) ? releaseFrom : '';
}

/** All stored records by component key; invalid keys and entries are dropped. */
export function parsePublishRecords(raw: unknown): Record<string, PublishRecord> {
  if (!isObject(raw)) return {};
  const out: Record<string, PublishRecord> = {};
  for (const [key, value] of Object.entries(raw).slice(0, MAX_RECORDS)) {
    if (!KEY.test(key)) continue;
    const record = parsePublishRecord(value);
    if (record) out[key] = record;
  }
  return out;
}

/** The latest whole-design form publish of a design that carries fields, which the canvas checks, part badges and the
 *  Look panel follow. Snapshot records are skipped: a picture of the canvas has no fields and its look is not the
 *  design's look in Pega, so after a snapshot the checks keep the last fields publish (or the default, Pega fields). */
export function lastFieldsPublish(records: Record<string, PublishRecord>, designId: string): PublishRecord | undefined {
  return Object.values(records).filter(record => record.designId === designId && record.kind === 'form' && record.whole && record.fieldsMode !== 'snapshot').sort((a, b) => b.at - a.at)[0];
}

/** Component key → design id of whole-design FORM templates: what Run in Pega sends to the runner. */
export function templateIds(records: Record<string, PublishRecord>): Record<string, string> {
  // Forms and read-only displays (DETAILS templates) of a whole design: the runner draws either from its design (R13; a
  // read-only display never reached it before, live 2026-11-27).
  return Object.fromEntries(Object.entries(records).filter(([, record]) => (record.kind === 'form' || record.kind === 'details') && record.whole && record.fieldsMode !== 'snapshot').map(([key, record]) => [key, record.designId]));
}

/** The case-property settings of a generated package (FIELDS.json, GAUGES.json, TIMELINES.json). */
export function bindingsOf(files: Record<string, string>, design: Design): PublishBinding[] {
  const out: PublishBinding[] = [];
  for (const file of ['FIELDS.json', 'GAUGES.json', 'TIMELINES.json']) {
    let entries: unknown;
    try { entries = JSON.parse(files[file] ?? '[]'); } catch { return []; }
    if (!Array.isArray(entries)) return [];
    for (const entry of entries) {
      if (!isObject(entry) || typeof entry.nodeId !== 'string' || !isObject(entry.properties)) continue;
      const node = findNode(design.root, entry.nodeId);
      const label = (node ? node.text.trim() || node.name.trim() : '') || entry.nodeId;
      // Every case-property setting: a field's value (and a range's upper end), a bound display's value or photo, the
      // list an empty state follows (a leftover list setting made Pega refuse the step, live 2026-11-28).
      for (const [name, suffix] of [['value', ''], ['upperValue', ' (upper value)'], ['photo', ' (photo)'], ['list', ' (list)']] as const) {
        const setting = entry.properties[name];
        if (typeof setting === 'string' && setting) out.push({ setting: setting.slice(0, MAX_TEXT), nodeId: entry.nodeId.slice(0, MAX_TEXT), label: `${label}${suffix}`.slice(0, MAX_LABEL) });
      }
    }
  }
  return out.slice(0, MAX_BINDINGS);
}

export interface PublishChanges { kept: PublishBinding[]; added: PublishBinding[]; removed: PublishBinding[]; firstCompare: boolean }

/** What a republish changes, by setting name. Null on a first publish; a legacy record has nothing to compare yet. */
export function publishChanges(previous: PublishRecord | readonly PublishBinding[] | undefined, next: readonly PublishBinding[]): PublishChanges | null {
  if (!previous) return null;
  if (!Array.isArray(previous) && (previous as PublishRecord).legacy) return { kept: [], added: [], removed: [], firstCompare: true };
  const before: readonly PublishBinding[] = Array.isArray(previous) ? previous : (previous as PublishRecord).bindings;
  const old = new Set(before.map(item => item.setting));
  const now = new Set(next.map(item => item.setting));
  return {
    kept: next.filter(item => old.has(item.setting)),
    added: next.filter(item => !old.has(item.setting)),
    // The node is gone and setting names cannot be turned back into nodes: keep the stored label.
    removed: before.filter(item => !now.has(item.setting)),
    firstCompare: false,
  };
}
export const FIRST_COMPARE_TEXT = 'The comparison starts from the next publish';

/** Node id → Pega property of the design's bound nodes (what bindingLabels uses to tell equal labels apart). */
export function propertiesOf(design: Design): Record<string, string> {
  return Object.fromEntries(flatten(design.root).filter(node => node.property.trim()).map(node => [node.id, node.property.trim().replace(/^\./, '')]));
}

/** How each binding reads in the change list, in the same order: the field's label only, never Pega's setting name.
 * A field without a label (bindingsOf fell back to its node id) reads 'Unnamed field'. Labels that clash get the
 * property when it is known ('Servings (.Servings)'), else their position among the clashing ones ('Servings (2)'). */
export function bindingLabels(bindings: readonly PublishBinding[], properties: Record<string, string> = {}): string[] {
  const base = bindings.map(binding => {
    const label = binding.label.trim();
    if (!label) return 'Unnamed field';
    // bindingsOf uses the node id when the node has no text or name; keep a suffix such as ' (upper value)'.
    if (label === binding.nodeId || label.startsWith(`${binding.nodeId} (`)) return `Unnamed field${label.slice(binding.nodeId.length)}`;
    return label;
  });
  const count = new Map<string, number>();
  for (const label of base) count.set(label, (count.get(label) ?? 0) + 1);
  const seen = new Map<string, number>();
  return base.map((label, index) => {
    if ((count.get(label) ?? 0) < 2) return label;
    const position = (seen.get(label) ?? 0) + 1;
    seen.set(label, position);
    const property = properties[bindings[index].nodeId];
    return property ? `${label} (.${property})` : position > 1 ? `${label} (${position})` : label;
  });
}

export type ConflictKind = 'other-design' | 'other-kind' | 'other-variant' | 'other-selection';
export interface PublishConflict { kind: ConflictKind; message: string }
export interface PublishPlan { conflicts: PublishConflict[]; changes: PublishChanges | null; needsConfirm: boolean; firstCompare: boolean }
export interface PublishTarget {
  key: string;
  designId: string;
  kind: PublishKind;
  /** Widgets only: 'editable' or missing (static). */
  variant?: PublishVariant;
  selection: readonly string[];
  /** The whole design is published (Publish to Pega, flow steps, DX export of the root). */
  whole?: boolean;
  bindings: readonly PublishBinding[];
  designNames: Record<string, string>;
}

const sameSelection = (record: PublishRecord, target: PublishTarget) => {
  if (record.whole || target.whole) return record.whole === !!target.whole;
  const a = [...record.selection].sort(), b = [...target.selection].sort();
  return a.length === b.length && a.every((id, index) => id === b[index]);
};

/** How a record's design reads in a sentence: never an empty name. */
export function designLabel(designId: string, designNames: Record<string, string>): string {
  const name = designNames[designId];
  return name === undefined ? 'a design that no longer exists' : name.trim() ? `the design "${name.trim()}"` : 'an unnamed design';
}

/** One line about the last publish under a key; old records have no date or ruleset, so those parts are left out. */
export function lastPublishedText(key: string, record: PublishRecord, designNames: Record<string, string>): string {
  const when = record.at > 0 ? ` on ${new Date(record.at).toISOString().slice(0, 10)}` : '';
  const where = record.ruleset ? ` to ${record.ruleset}${record.rulesetVersion ? ` ${record.rulesetVersion}` : ''}` : '';
  return `${key} was last published from ${designLabel(record.designId, designNames)} as ${withArticle(record.kind, record.variant)}${when}${where}.`;
}

/** Warnings before publishing over a key, and what changes in Pega. */
export function publishPlan(record: PublishRecord | undefined, target: PublishTarget): PublishPlan {
  if (!record) return { conflicts: [], changes: null, needsConfirm: false, firstCompare: false };
  const when = record.at > 0 ? ` on ${new Date(record.at).toISOString().slice(0, 10)}` : '';
  const conflicts: PublishConflict[] = [];
  if (record.designId !== target.designId) {
    const from = designLabel(record.designId, target.designNames);
    conflicts.push({ kind: 'other-design', message: `${target.key} was last published${when} from ${from}; publishing replaces it in Pega` });
  }
  if (record.kind !== target.kind) {
    conflicts.push({ kind: 'other-kind', message: `${target.key} was last published${when} as ${withArticle(record.kind, record.variant)}; publishing ${withArticle(target.kind, target.variant)} under the same name breaks views that use it` });
  } else if (record.kind === 'widget' && record.variant !== target.variant) {
    const was = record.variant === 'editable' ? 'an editable widget (saves to the case)' : 'a display-only widget';
    const now = target.variant === 'editable' ? 'an editable widget that saves to the case' : 'a display-only widget that saves nothing';
    conflicts.push({ kind: 'other-variant', message: `${target.key} was last published${when} as ${was}; publishing ${now} under the same name changes it on every page that uses it` });
  } else if (!record.legacy && record.designId === target.designId && !sameSelection(record, target)) {
    conflicts.push({ kind: 'other-selection', message: `${target.key} was last published${when} from another part of this design` });
  }
  const changes = publishChanges(record, target.bindings);
  return { conflicts, changes, needsConfirm: conflicts.length > 0, firstCompare: !!changes?.firstCompare };
}

/** Identifies what the person confirms: a new key or a different set of conflicts asks again. Empty = nothing to confirm. */
export function confirmKey(plan: PublishPlan, key: string): string {
  return plan.needsConfirm ? `${key}|${plan.conflicts.map(item => item.kind).join(',')}` : '';
}

/** What one confirm tick covers for a run of keys (the flow publisher, or every ticked target of one publish) plus an
 * extra reason (a Used for mismatch). Empty = nothing to confirm. When something needs confirming, every item's target
 * and key are part of it, so ticking, unticking or renaming any target asks again. Callers pass the key the tick was
 * given for: the Publish sheet maps its studio-added release key back to the earlier key for as long as the bump is
 * pending (src/publish-kinds.ts publishSheet), so a tick survives the bump while a new risk still asks again. */
export function runConfirmKey(items: readonly { key: string; plan: PublishPlan; target?: PublishTargetId }[], extra = ''): string {
  const conflicts = items.map(item => confirmKey(item.plan, item.key)).filter(Boolean);
  if (!conflicts.length && !extra) return '';
  const all = items.map(item => `${item.target ?? ''}:${item.key}`).join(',');
  return [...conflicts, extra, `run:${all}`].filter(Boolean).join(';');
}

/** Which record, which wording and which confirm token the Publish sheet uses for the current key. Pure. While the
 * release check has bumped the key (…X → …XV2) and nothing is recorded under the bumped key yet, the sheet keeps the
 * earlier record's switch notes and maps the pending release key back to the earlier one in the confirm token, so a
 * tick for a Used-for mismatch given before the bump survives it. The earlier record's conflicts are NOT carried over
 * to the new key: a new release replaces nothing, so it asks for no "replace anyway" tick. Any other key (a rename, or a
 * published …XV2 with its own record) reads its own record, wording and token. */
export interface PublishSheetInput {
  key: string;
  records: Record<string, PublishRecord>;
  /** The key before the release bump and the key the bump produced (empty/undefined when no bump happened). */
  releaseFrom?: string;
  releasedTo?: string;
  /** The plan for the current key against records[key]. */
  plan: PublishPlan;
  mode?: string;
  look?: 'theme' | 'design';
  /** The other components of the run ("Also publish as…"), unchanged by the bump. */
  extras?: readonly { key: string; plan: PublishPlan; target?: PublishTargetId }[];
  /** Extra reason in the token (a Used for mismatch), or ''. */
  extra?: string;
  /** An App page is blocked outright: no token. */
  blocked?: boolean;
  /** The release note (shown only while the bump is pending). */
  releaseNote?: string;
  /** The person is editing the name on step 2: the key is checked on Continue, so its record-based warnings, notes,
   *  change list and replace tick wait until then. A Used for mismatch still asks for its own tick. */
  editingName?: boolean;
}
export interface PublishSheetDecision {
  /** Record under the current key (the change list and its warnings compare with it). */
  record?: PublishRecord;
  /** Record the switch notes read: the earlier one while the bump is pending, else the current one. */
  priorRecord?: PublishRecord;
  /** True while the key is the bump's new release and nothing is recorded under it yet. */
  pendingRelease: boolean;
  /** The release passed to modeSwitchNote (undefined without a prior record). */
  release?: ModeSwitchRelease;
  modeNote: string;
  lookNote: string;
  releaseNote: string;
  /** Key and plan the main item contributes to the confirm token. */
  tokenKey: string;
  tokenPlan: PublishPlan;
  /** The confirm token of the run ('' when nothing needs confirming or the sheet is blocked). */
  token: string;
}
export function publishSheet(input: PublishSheetInput): PublishSheetDecision {
  const { key, records, releaseFrom = '', releasedTo = '', plan, mode, look, extras = [], extra = '', blocked = false, releaseNote = '', editingName = false } = input;
  const record = records[key];
  // Pending release bump: the key is the one the release check produced and nothing is recorded under it yet.
  // Any other key (renamed after the bump, or the bumped key once published) ignores releaseFrom/releasedTo, so a
  // manual rename reads its own record, wording and token; typing the bumped key back restores the earlier one's view.
  const pendingRelease = !!releaseFrom && !!releasedTo && releasedTo === key && !record;
  const priorRecord = pendingRelease ? records[releaseFrom] : record;
  const release: ModeSwitchRelease | undefined = priorRecord ? (pendingRelease ? { key, replaces: releaseFrom } : { key, replaces: key }) : undefined;
  const modeNote = editingName ? '' : modeSwitchNote(priorRecord, mode, release);
  const lookNote = editingName ? '' : lookSwitchNote(priorRecord, look ?? 'theme', release);
  // Keep the earlier key in the run part of the token so a tick for the Used-for mismatch survives the bump. The plan
  // is the one for the key actually being published: an earlier release's conflicts do not apply to a new release.
  // While the name is edited the typed key's conflicts wait for the check on Continue, so they stay out of the token.
  const tokenKey = pendingRelease ? releaseFrom : key;
  const tokenPlan = editingName ? { ...plan, conflicts: [], needsConfirm: false } : plan;
  const token = blocked ? '' : runConfirmKey([{ key: tokenKey, plan: tokenPlan, target: 'form' }, ...extras], extra);
  return { record, priorRecord, pendingRelease, release, modeNote, lookNote, releaseNote: pendingRelease ? releaseNote : '', tokenKey, tokenPlan, token };
}

/** Inputs of the release check decision (pure: no DOM, no state). */
export interface ReleaseCheckInput {
  /** The publish sheet step (only 2 and 3 ever ask). */
  step: number;
  /** The component key the sheet would publish now. */
  key: string;
  /** The mode is not a snapshot (a picture of the canvas is never released). */
  editable: boolean;
  /** Packaged as a Pega component library: never released under a new name. Pega replaces the library version, and
   *  saving the application rule refreshes the caches (Pega's docs); a new name would drop the member from the
   *  library (live 2026-12-21: the guard refused …QAPilotLibV2). */
  library?: boolean;
  /** A Pega server is saved. */
  serverSaved: boolean;
  /** Online: the setup helper is paired; local: always true. */
  helperReady: boolean;
  /** A publish record exists in this browser under this key. */
  recorded: boolean;
  /** The person is editing the component name/keys on step 2: wait until they leave the step. */
  editingName: boolean;
  /** Keys already checked (or published) in this sheet. */
  checked: readonly string[];
  /** The key of a check in flight, '' when none. */
  inFlight: string;
}
/** Which key the release check should ask Pega about now, or '' when it should not run. Pure. Per key, not once per
 *  sheet: a renamed key is checked when the person leaves step 2 (or before Publish), while typing intermediate names
 *  on step 2 never starts a check or uses one up. */
export function releaseCheckKey(input: ReleaseCheckInput): string {
  const { step, key, editable, serverSaved, helperReady, recorded, editingName, checked, inFlight, library } = input;
  if (library) return '';
  if (step < 2 || step > 4) return ''; // Set up (4) can be reached from step 1: it must not take an old release for today's
  if (!editable || !serverSaved || !helperReady || !recorded) return '';
  if (inFlight) return '';
  if (step === 2 && editingName) return '';
  if (checked.includes(key)) return '';
  return key;
}

/** The publish kind a Used for setting expects; an App page is drawn by the exported app and publishes as nothing. */
export function kindForUsedFor(usedFor: UsedFor): PublishKind | null {
  return usedFor === 'step' ? 'form' : usedFor === 'page' ? null : usedFor;
}

/** A plain-language line when the design's Used for and what it publishes as disagree, else null. */
export function usedForMismatch(usedFor: UsedFor, kind: PublishKind, options: { publishToPega?: boolean } = {}): string | null {
  const expected = kindForUsedFor(usedFor);
  if (expected === kind) return null;
  if (expected === null) return `This design is an app page: the exported app draws it, so it does not need to be published to Pega.`;
  if (options.publishToPega) return `This design is set to be used as ${usedForLabel(usedFor)}; Publish to Pega publishes a form template. Use Export as DX component instead.`;
  return `This design is set to be used as ${usedForLabel(usedFor)}; this publishes as ${withArticle(kind)}.`;
}

/** The Used for line in Publish to Pega (which always publishes a form template) and whether it needs the confirm tick.
 * A Used for the person set that disagrees needs the tick; an inferred one only informs, since the person chose nothing
 * (a display-only design is inferred as page content, and a form template without fields is fine for a review step). */
export function publishToPegaMismatch(info: UsedForInfo): { text: string; confirm: boolean } | null {
  if (info.usedFor === 'step') return null;
  if (!info.inferred || info.usedFor === 'page') {
    const text = usedForMismatch(info.usedFor, 'form', { publishToPega: true });
    // An App page is blocked outright: there is nothing to tick.
    return text ? { text, confirm: info.usedFor !== 'page' } : null;
  }
  if (info.usedFor === 'widget') return { text: 'No fields, so this looks like page content; it will still publish as a form template. For a widget, use Export as DX component.', confirm: false };
  return { text: 'One field only, so this looks like a single field; it will still publish as a form template. For a single Field, use Export as DX component.', confirm: false };
}

/** Rules checked only when the whole design publishes as a step's form template (checkDesign atPublish). */
export const FORM_PUBLISH_RULES: ReadonlySet<string> = new Set(['used-for-step-unbound']);

/** The checks for Export as DX component from the publish checks (atPublish): only issues on the selection, and the
 * form-publish rules only when the whole design publishes as a form template. A single Field picks its property in Pega
 * (Display as), and a part of a design is not the step's form. */
export function dxIssueList<T extends { rule: string; nodeId: string; nodeIds?: string[] }>(design: Design, ids: readonly string[], issues: readonly T[]): T[] {
  const nodes = dxSelection(design, ids);
  const whole = ids.includes(design.root.id);
  const formPublish = whole && nodes.length > 0 && publishAs(nodes).kind === 'form';
  const inside = whole ? null : new Set(nodes.flatMap(node => flatten(node).map(item => item.id)));
  return issues.filter(issue => (formPublish || !FORM_PUBLISH_RULES.has(issue.rule))
    && (!inside || inside.has(issue.nodeId) || (issue.nodeIds ?? []).some(id => inside.has(id)) || issue.rule === 'theme-contrast'));
}

/** Where a published widget goes in Pega (case Utilities only draws Pega's own utilities). */
export const WIDGET_REGION_NOTE = "A widget goes in a page region (Portal navigation → a landing page or Home → Region A → Add → Widgets), or on the case page (case type → UX → Full Page View, Channel \"Power User Portal\" for the Work Portal; each channel has its own case page): a tab (Tabs → a tab → Add → Widgets) or Utilities (opens from the utility rail).";

const libraryFor: Record<PublishKind, string> = { form: 'Forms', field: 'Fields', widget: 'Widgets', details: 'Details' };
const pascal = (value: string) => value.replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map(word => word[0].toUpperCase() + word.slice(1)).join('').replace(/^[^A-Za-z]+/, '');

/** A case-flow step record (Studio_Flows_…, or a stored library Flows, any organisation and spelling). Publish to Pega
 * never suggests these: a step's screen is published from the case flow under its own name. */
export function isFlowRecord(key: string, record: PublishRecord): boolean {
  const library = record.options?.library;
  if (library !== undefined && pascal(library).toLowerCase() === 'flows') return true;
  return (key.split('_')[1] ?? '').toLowerCase() === 'flows';
}

/** Name parts to suggest: the person's own last ones for this design, kind, variant and selection, else per-kind
 * defaults. Publish to Pega (publishToPega) uses whole-design defaults (pascal(design.name)) and ignores flow records. */
export function suggestName(kind: PublishKind, design: Design, designId: string, selection: readonly string[], records: Record<string, PublishRecord>, options: { publishToPega?: boolean; variant?: PublishVariant; ignoreFlows?: boolean } = {}): DxOptions {
  const whole = !!options.publishToPega || (selection.length === 1 && selection[0] === design.root.id);
  const ignoreFlows = options.ignoreFlows ?? !!options.publishToPega;
  const target: PublishTarget = { key: '', designId, kind, selection, whole, bindings: [], designNames: {} };
  const previous = Object.entries(records)
    .filter(([key, record]) => record.options && record.designId === designId && record.kind === kind && record.variant === options.variant
      && sameSelection(record, target) && !(ignoreFlows && isFlowRecord(key, record)))
    .map(([, record]) => record)
    .sort((a, b) => b.at - a.at)[0];
  if (previous?.options) return { ...previous.options };
  if (options.publishToPega) {
    const defaults = templateDefaults(design);
    return { organization: defaults.organization, library: kind === 'form' ? defaults.library : libraryFor[kind], name: defaults.name, label: defaults.label };
  }
  const nodes = dxSelection(design, selection);
  return { ...dxDefaults(design, nodes.length ? nodes : [design.root]), library: libraryFor[kind] };
}

/** The extra notes when a key has no publish record in this browser: a hand-made name or an old DX export
 * (Studio_Components_…, published before records existed) may already exist in Pega. Else null. */
export function noRecordNote(key: string, record: PublishRecord | undefined, options: { edited?: boolean } = {}): string | null {
  if (record) return null;
  if (!options.edited && (key.split('_')[1] ?? '') !== 'Components') return null;
  return `No publish record for ${key} in this browser: if it already exists in Pega (published earlier or from another browser), publishing replaces it without a warning or change list.`;
}

// ---- Publish targets: the same content published as other kinds of Pega component ("Also publish as…").

export type PublishTargetId = 'form' | 'static-form' | 'field' | 'details' | 'edit-widget' | 'widget';
export const publishTargetIds: readonly PublishTargetId[] = ['form', 'static-form', 'field', 'details', 'edit-widget', 'widget'];

export function targetLabel(target: PublishTargetId): string {
  switch (target) {
    case 'form': return 'Form template';
    case 'static-form': return 'Static step screen (form template without fields)';
    case 'field': return 'Field';
    case 'details': return 'Read-only display';
    case 'edit-widget': return 'Editable widget';
    case 'widget': return 'Widget';
  }
}

/** The record kind and variant of a target. A static step screen is recorded as a plain form template, exactly like a
 * Publish to Pega of a design without fields, so either dialog can republish it without a warning. */
export function targetRecord(target: PublishTargetId): { kind: PublishKind; variant?: PublishVariant } {
  if (target === 'static-form') return { kind: 'form' };
  if (target === 'edit-widget') return { kind: 'widget', variant: 'editable' };
  return { kind: target };
}

/** What a design publishes from in Publish to Pega: its top-level content (the page container is never the content). */
export function contentNodes(design: Design): StudioNode[] {
  return design.root.children.length ? design.root.children : [design.root];
}
/** The design's only field when its content is one field (what a single Field publishes), else null. */
export function singleField(nodes: readonly StudioNode[]): StudioNode | null {
  return nodes.length === 1 && dxFieldKinds.has(nodes[0].kind) ? nodes[0] : null;
}

export interface RecordShape { kind: PublishKind; variant?: PublishVariant; whole: boolean; selection: string[] }
/** Where a publish comes from: Publish to Pega (the whole design) or Export as DX component (the selected ids). */
export interface PublishSource { publishToPega?: boolean; ids?: readonly string[] }

/** The record a target writes. Publish to Pega: whole-design extras are whole (selection []); its extra Field is the
 * design's one field (whole false, selection [its id]), so a later DX export of that field lands on the same record.
 * Export as DX component: the selection's ids, whole only when the selection is the root (selection [] then). */
export function targetShape(target: PublishTargetId, design: Design, from: PublishSource): RecordShape {
  const { kind, variant } = targetRecord(target);
  const base = variant ? { kind, variant } : { kind };
  if (from.publishToPega) {
    const field = target === 'field' ? singleField(contentNodes(design)) : null;
    return field ? { ...base, whole: false, selection: [field.id] } : { ...base, whole: true, selection: [] };
  }
  const ids = from.ids ?? [];
  const whole = ids.length === 1 && ids[0] === design.root.id;
  return { ...base, whole, selection: whole ? [] : [...ids] };
}

/** The ids a target's package is generated from: the root for a whole-design target, else the shape's selection. */
export function dxSelectionFor(shape: RecordShape, design: Design): string[] {
  return shape.whole ? [design.root.id] : [...shape.selection];
}

/** Name parts for a target, as suggestName does for the dialog's main kind. Whole-design targets use pascal(design.name);
 * the Field of a single-field design uses the field's own title, like a DX export of it. Publish to Pega never suggests
 * case-flow step records. */
export function suggestTargetName(target: PublishTargetId, design: Design, designId: string, records: Record<string, PublishRecord>, from: PublishSource): DxOptions {
  const shape = targetShape(target, design, from);
  const ignoreFlows = !!from.publishToPega;
  if (shape.whole) return suggestName(shape.kind, design, designId, [design.root.id], records, { publishToPega: true, variant: shape.variant, ignoreFlows });
  return suggestName(shape.kind, design, designId, shape.selection, records, { variant: shape.variant, ignoreFlows });
}

/** The other kinds this content can validly be published as, besides the dialog's main kind (never offered again).
 * Publish to Pega (main form): fields → editable widget + read-only display; no fields → widget; one field → field +
 * read-only display. Export as DX component: fields (main form) → editable widget + read-only display; no fields (main
 * widget) → static step screen; one field (main field) → form template + read-only display. Nothing for an App page or
 * a live data widget. */
export function alsoPublishOptions(nodes: readonly StudioNode[], main: PublishKind, options: { publishToPega?: boolean; appPage?: boolean; live?: boolean } = {}): PublishTargetId[] {
  if (options.appPage || options.live || !nodes.length) return [];
  const single = !!singleField(nodes);
  const fields = nodes.some(node => flatten(node).some(item => embeddedFieldKinds.has(item.kind)));
  let offered: PublishTargetId[];
  if (options.publishToPega) offered = single ? ['field', 'details'] : fields ? ['edit-widget', 'details'] : ['widget'];
  else if (main === 'field') offered = ['form', 'details'];
  else if (main === 'form') offered = ['edit-widget', 'details'];
  else offered = ['static-form'];
  const mainKind = options.publishToPega ? 'form' : main;
  return offered.filter(target => targetRecord(target).kind !== mainKind);
}

// ---- A run: the main publish plus the ticked extras, one after another.

export interface RunItem { target: PublishTargetId; key: string; shape: RecordShape }

/** The ordered run (main first) and the keys used by more than one item (compared ignoring case, as Pega names are):
 * the dialog refuses to publish while any are listed. */
export function buildRun(main: RunItem, extras: readonly RunItem[]): { items: RunItem[]; duplicate: string[] } {
  const items = [main, ...extras];
  const seen = new Map<string, number>();
  for (const item of items) seen.set(item.key.toLowerCase(), (seen.get(item.key.toLowerCase()) ?? 0) + 1);
  const duplicate = [...new Set(items.filter(item => (seen.get(item.key.toLowerCase()) ?? 0) > 1).map(item => item.key))];
  return { items, duplicate };
}

export interface RunResult<T> { published: T[]; failed?: { key: string; target: PublishTargetId; message: string }; notTried: T[] }

/** Publishes one item at a time (the online publisher builds at most 2 at once), in order. onSuccess runs after each
 * success, so its record is written even when a later item fails. Stops at the first failure. */
export async function runSequential<T extends { key: string; target: PublishTargetId }>(items: readonly T[], publishOne: (item: T) => Promise<unknown>, onSuccess: (item: T) => void = () => {}): Promise<RunResult<T>> {
  const published: T[] = [];
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    try { await publishOne(item); }
    catch (error) {
      return { published, failed: { key: item.key, target: item.target, message: error instanceof Error ? error.message : String(error) }, notTried: items.slice(index + 1) };
    }
    published.push(item);
    // The component is in Pega now: a failing record must not turn it into a failure.
    try { onSuccess(item); } catch { /* recording is best effort (storage full) */ }
  }
  return { published, notTried: [] };
}

/** Where each published kind goes in Pega, one line per target. */
export function resultText(target: PublishTargetId, key: string): string {
  switch (target) {
    case 'form': return `${key} (Form template): in App Studio, choose it as a view template and pick the case property for each field.`;
    case 'static-form': return `${key} (Static step screen): in App Studio, choose it as a step's view template; it shows the screen as designed and saves nothing.`;
    case 'field': return `${key} (Field): in App Studio, open a view, select a matching property and choose this component under Display as.`;
    case 'details': return `${key} (Read-only display): in App Studio, choose it as the template of a Details view (read-only case data, for example on the case page).`;
    case 'widget': return `${key} (Widget): add it to a page region (Portal navigation → a landing page or Home → Region A → Add → Widgets).`;
    case 'edit-widget': return `${key} (Editable widget): in App Studio, add it to a case-page tab (Full Page View → Tabs → a tab → Add → Widgets) or to Utilities. It saves to the open case through Edit details (checked on Pega 26.1).`;
  }
}

/** Non-blocking notes for one extra target (the checks gate stays the main publish's). */
export function targetNotes(target: PublishTargetId, nodes: readonly StudioNode[]): string[] {
  const all = nodes.flatMap(node => flatten(node));
  const unbound = all.filter(node => embeddedFieldKinds.has(node.kind) && !node.property.trim()).length;
  const fields = unbound === 1 ? '1 field has' : `${unbound} fields have`;
  if (target === 'edit-widget') return [
    'Saves only on a case page (a case-page tab or Utilities), and only the fields that are in the case type\'s Edit details view; the others show read-only. Checked on Pega 26.1.',
    ...(unbound ? [`${fields} no Pega property, so the editable widget never saves ${unbound === 1 ? 'it' : 'them'}: ${unbound === 1 ? 'it shows' : 'they show'} the label and the reason instead.`] : []),
    ...(all.some(node => node.kind === 'range' && node.property.trim() && !(typeof node.options.upperProperty === 'string' && node.options.upperProperty.trim())) ? ['A range without a Pega property for its upper value shows read-only in the editable widget.'] : []),
    ...(all.some(node => embeddedFieldKinds.has(node.kind) && (node.required || node.rules)) ? ['Save runs the design\'s checks first (Required and rules) and saves nothing while one fails, like Submit in the form template.'] : []),
  ];
  if (target === 'details') return unbound ? [`${fields} no Pega property, so the read-only display shows no value for ${unbound === 1 ? 'it' : 'them'} until you pick one in App Studio.`] : [];
  if (target === 'widget' && all.some(node => node.source)) return ['Bound components show sample data in this widget; their live data widgets are published separately with the form template.'];
  if (target === 'static-form') return ['A step screen without fields saves nothing: it shows the screen as designed.'];
  return [];
}

/** What to remember after the person ticks targets in one dialog: this dialog's choices, plus remembered targets that
 * this dialog does not offer (the other dialog's), so neither dialog forgets the other's. */
export function mergeAlsoPublish(remembered: readonly PublishTargetId[], offered: readonly PublishTargetId[], chosen: readonly PublishTargetId[]): PublishTargetId[] {
  return [...new Set([...remembered.filter(target => !offered.includes(target)), ...chosen.filter(target => offered.includes(target))])];
}

// ---- Remembered Publishing mode per design (Publish to Pega's form template).

export type PublishMode = 'pega' | 'editable' | 'snapshot';
const publishModes: readonly PublishMode[] = ['pega', 'editable', 'snapshot'];
/** designId → chosen Publishing mode; invalid ids and unknown modes are dropped, the map is capped like Also publish. */
export function parsePublishModes(raw: unknown): Record<string, PublishMode> {
  if (!isObject(raw)) return {};
  const out: Record<string, PublishMode> = {};
  for (const [designId, value] of Object.entries(raw).slice(0, MAX_ALSO_DESIGNS)) {
    if (!designId || designId.length > MAX_TEXT || !publishModes.includes(value as PublishMode)) continue;
    out[designId] = value as PublishMode;
  }
  return out;
}

// ---- Remembered "Also publish as…" choices per design.

export const MAX_ALSO_DESIGNS = 500;
/** designId → ticked targets; invalid ids, unknown targets and duplicates are dropped, the map is capped. */
export function parseAlsoPublish(raw: unknown): Record<string, PublishTargetId[]> {
  if (!isObject(raw)) return {};
  const out: Record<string, PublishTargetId[]> = {};
  for (const [designId, value] of Object.entries(raw).slice(0, MAX_ALSO_DESIGNS)) {
    if (!designId || designId.length > MAX_TEXT || !Array.isArray(value)) continue;
    out[designId] = [...new Set(value.filter((item): item is PublishTargetId => publishTargetIds.includes(item as PublishTargetId)))];
  }
  return out;
}

export interface UsedForInfo { usedFor: UsedFor; inferred: boolean; reason: string }

export function usedForLabel(usedFor: UsedFor): string {
  return usedFor === 'step' ? 'Step form' : usedFor === 'widget' ? 'Page content (widget)' : usedFor === 'field' ? 'Single field' : 'App page';
}

/** The design with Used for set, or with the key removed for Automatic (null), so the stored JSON of a design saved
 * on Automatic stays exactly as it was (sync and version diffs see no change). */
export function withUsedFor(design: Design, usedFor: UsedFor | null): Design {
  if (usedFor) return { ...design, usedFor };
  if (!('usedFor' in design)) return design;
  const { usedFor: _removed, ...rest } = design;
  return rest;
}

/** What a design is for: the person's own choice, else where a case flow uses it, else what its content publishes as. */
export function usedForOf(design: Design, designId: string, flows: readonly CaseFlow[] = []): UsedForInfo {
  if (design.usedFor) return { usedFor: design.usedFor, inferred: false, reason: 'Set in the design settings' };
  // An empty id (a design not saved yet) never matches a step that has no design.
  for (const flow of designId ? flows : []) {
    const step = flow.stages.some(stage => stage.steps.some(item => item.designId === designId || item.redesignId === designId));
    if (step) return { usedFor: 'step', inferred: true, reason: `A step screen in the case flow ${flow.name}` };
  }
  for (const flow of designId ? flows : []) {
    const pages = flow.pages;
    if (pages && (pages.home === designId || pages.casePage === designId || pages.shell === designId)) return { usedFor: 'page', inferred: true, reason: `An app page of the case flow ${flow.name}` };
  }
  // A design with the app's menu is an App shell: the exported app's frame, never a Pega screen (review 2b8332a SAFETY:
  // a new shell not yet picked by a case type was worked out as a widget or a step and could be published).
  if (flatten(design.root).some(node => node.kind === 'appnav')) return { usedFor: 'page', inferred: true, reason: 'It holds the app menu, so it is an App shell' };
  // The page container itself is never the content: one field on the page is a single field.
  const kind = publishAs(contentNodes(design)).kind;
  const usedFor: UsedFor = kind === 'form' ? 'step' : kind;
  return { usedFor, inferred: true, reason: kind === 'form' ? 'It contains fields' : kind === 'field' ? 'It is one field' : 'It has no fields' };
}

/** Which App pages row offers each design: a design with an
 *  App navigation part is a menu (App shell); a page design (Used for: Page, set or worked out) is offered for Home and
 *  the Case page; step screens, widgets and fields are offered for neither. */
export function appPageKinds(entries: readonly { id: string; design: Design }[], flows: readonly CaseFlow[]): Map<string, 'shell' | 'page' | 'home' | 'casePage'> {
  const kinds = new Map<string, 'shell' | 'page' | 'home' | 'casePage'>();
  for (const { id, design } of entries) {
    if (flatten(design.root).some(node => node.kind === 'appnav')) kinds.set(id, 'shell');
    // A page design says which page it is for (Design settings → Which page); else it is offered for both.
    else if (usedForOf(design, id, flows).usedFor === 'page') kinds.set(id, design.appPage ?? 'page');
  }
  return kinds;
}
