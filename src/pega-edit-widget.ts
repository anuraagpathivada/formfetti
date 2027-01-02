/**
 * Editable widget (Also publish as…): a PAGE/CASE Widget that draws the design's layout (the FORM
 * template generator's layout and embedded field controls, so columns, free canvas, cards, theme, style and interaction
 * stay) with its fields filled from the open case, and saves them through Pega's own Edit details action:
 * GET cases/{ID}/actions/pyUpdateCaseDetails?viewType=form (fields Pega allows + eTag), then PATCH …?viewType=none with
 * If-Match and only the changed values, the way the exported app's case page does (DetailsLive in StudioCase.tsx).
 *
 * Inside Pega every request goes through PCore.getRestClient().invokeCustomRestApi, so Pega signs it; the widget never
 * reads or handles a token. The layout gets a small local pConnect: getValue reads the loaded Edit details values,
 * getActionsApi().updateFieldValue writes to the widget's own state, everything else is the real getPConnect.
 *
 * Checked on Pega 26.1 (2026-11-18): in a case-page tab and in Utilities it showed the case's values and Save wrote a
 * change through Edit details. Not yet tried on 25.1; the locked-case and stale-eTag paths are covered by tests only.
 */
import { configuredExport } from './pega-configuration.ts';
import type { Design, StudioNode } from './studio.ts';
import { commentText, exportFormTemplate, findNode, parseDesign } from './studio.ts';
import { embeddedFieldKinds } from './pega-fields.ts';
import { isNumericInput } from './field-types.ts';
import { valuesOf } from './custom-components.ts';
import { literal } from './pega-components.ts';
import { STUDIO_EDIT_TS } from './runtime/studio-edit-source.ts';
import { STUDIO_RULES_TS } from './runtime/studio-rules-source.ts';
import { CANNOT_SAVE_TEXT, CHANGED_TEXT, LOCKED_TEXT, NOT_IN_VIEW_TEXT } from './edit-widget.ts';
import { ruleState, valueProblem } from './rules.ts';
import type { FieldRules } from './rules.ts';

export const EDIT_WIDGET_EXPERIMENTAL = 'Saves to the open case through Pega\'s Edit details action. Place it in a case-page tab or in Utilities. Checked on Pega 26.1; not yet on 25.1.';
export const EDIT_WIDGET_LANDING = 'This widget edits an open case. It does not work on a landing page: add it to a case-page tab or to Utilities.';
export const EDIT_WIDGET_NO_ACTION = 'This case has no Edit details action for you, so nothing can be saved here.';
/** A field without a Pega property: the form template would offer a guessed one in App Studio, but a widget has no
 * setting to change it, so the widget never saves it (or guesses a property to save to). */
export const NO_PROPERTY_TEXT = 'No Pega property was chosen for this field, so it cannot be saved.';
/** A range whose upper value has no Pega property of its own: shows its lower value only, never saved. */
export const NO_UPPER_PROPERTY_TEXT = 'No Pega property was chosen for the upper value, so this range cannot be saved.';
/** Shown before the design's checks when Save is refused (the field's own message follows). */
export const NOT_SAVED_TEXT = 'Not saved.';
/** Save with no change: the button stays enabled and says so (Pega's guidance: no disabled buttons). */
export const NOTHING_TO_SAVE_TEXT = 'Nothing to save: no field has changed.';

/** Field kinds the widget's local pConnect cannot serve (they attach files, hold lists or references, run their own
 * state or are your own React code): drawn read-only with CANNOT_SAVE_TEXT. */
export const unsavableKinds: ReadonlySet<string> = new Set(['fileupload', 'signature', 'multiselect', 'checkboxgroup', 'reference', 'userref', 'location', 'richtext', 'timer', 'ranking']);

/** The layout the widget draws: the selection with every field the widget cannot save turned into a read-only stand-in
 * (same id, label and property, so the value still shows), and a conversation into its questions, all read-only.
 * locked: node id → why it cannot be saved. */
export function editWidgetDesign(design: Design): { design: Design; locked: Record<string, string> } {
  const locked: Record<string, string> = {};
  const standIn = (node: StudioNode, property: string, reason = CANNOT_SAVE_TEXT): StudioNode => {
    locked[node.id] = reason;
    if (!property) return { ...node, kind: 'text', text: `${node.text || node.name || 'Field'}: ${reason}`, detail: '', options: {}, children: [], property: '', source: null, rules: node.rules?.visible ? { visible: node.rules.visible } : undefined, custom: undefined };
    return { ...node, kind: 'input', detail: '', options: {}, children: [], property, source: null, helper: reason, rules: node.rules?.visible ? { visible: node.rules.visible } : undefined, custom: undefined };
  };
  const propertyOf = (value: unknown) => typeof value === 'string' ? value.trim().replace(/^@P\s+/, '').replace(/^\./, '') : '';
  const visit = (node: StudioNode, inChat: boolean): StudioNode => {
    if (node.kind === 'conversation') return { ...node, kind: 'column', options: {}, children: node.children.map(child => visit(child, true)) };
    if (embeddedFieldKinds.has(node.kind)) {
      const property = propertyOf(node.property);
      // No property: the template generator would guess one from the label; a widget must not save to a guess.
      if (!property) return standIn(node, '', NO_PROPERTY_TEXT);
      if (node.kind === 'range' && !propertyOf(node.options.upperProperty)) return standIn(node, property, NO_UPPER_PROPERTY_TEXT);
      if (inChat) { locked[node.id] = CANNOT_SAVE_TEXT; return { ...node, helper: CANNOT_SAVE_TEXT }; }
      return node;
    }
    if (unsavableKinds.has(node.kind)) return standIn(node, propertyOf(node.property));
    if (node.kind === 'custom') {
      const pkg = node.custom ? design.custom?.[node.custom.id] : undefined;
      if (pkg?.kind !== 'react') return node;
      const values = valuesOf(pkg, node.custom?.values);
      const bound = pkg.settings.find(setting => setting.type === 'property' && values[setting.key]);
      return standIn(node, bound ? String(values[bound.key]).replace(/^\./, '') : '');
    }
    return node.children.length ? { ...node, children: node.children.map(child => visit(child, inChat)) } : node;
  };
  return { design: parseDesign(structuredClone({ ...design, root: visit(design.root, false) })), locked };
}

/** One designed field of the widget: its template settings, the case properties it shows, and a lock decided now. */
interface WidgetField { node: string; label: string; property: string; value: string; upper?: { property: string; setting: string }; readOnly: string; helperText: string; locked?: string; check?: WidgetCheck }
/** What Save checks first for a field, like Submit does in the form template: its own Required and the design's rules
 * (required / read-only / shown when, value checks), evaluated with rules.ts. */
interface WidgetCheck { label: string; required: boolean; rules?: FieldRules }

/** A value the demo test types that the design's checks refuse, with the message (none when no simple one exists). The
 * mocked case has no other values, so conditions see only this field. */
function failingEdit(field: WidgetField): { value: string; message: string } | undefined {
  if (!field.check) return undefined;
  const { label, required, rules } = field.check;
  const check = rules?.check;
  const candidates = ['', ...(check?.minLength && check.minLength > 1 ? ['x'.repeat(check.minLength - 1)] : []), ...(check?.maxLength !== undefined ? ['x'.repeat(check.maxLength + 1)] : [])];
  for (const value of candidates) {
    const get = (property: string) => property === field.property ? value : undefined;
    const state = ruleState(rules, required, get);
    if (!state.visible || state.readOnly) continue;
    const message = valueProblem(value, check, state.required, label);
    if (message) return { value, message };
  }
  return undefined;
}
export interface EditWidgetFiles { files: Record<string, string>; fields: WidgetField[]; testField?: WidgetField }

/** Builds the widget's own files (index.tsx, config.json, mock.ts, demo.test.tsx, the layout and its parts). pega-dx.ts
 * adds the stories and Docs.mdx. key = Org_Lib_Name. */
export function editWidgetFiles(design: Design, colors: Record<string, string>, key: string, label: string): EditWidgetFiles {
  const [organization, library, name] = key.split('_');
  const { design: layoutDesign, locked } = editWidgetDesign(design);
  const generated = exportFormTemplate(layoutDesign, colors, { organization, library, name, label, columns: 1, editWidget: true });
  const template = JSON.parse(generated['config.json']);
  const defaults: Record<string, unknown> = template.defaultConfig ?? {};
  const reference = (value: unknown) => typeof value === 'string' && value.startsWith('@P .') ? value.slice(4).trim() : '';
  // Every "@P .Property" setting of the layout (fields, dynamic and your own components): filled from the case.
  const bindings = Object.fromEntries(Object.entries(defaults).map(([setting, value]) => [setting, reference(value)]).filter(([, property]) => property));
  const embedded: Array<{ nodeId: string; properties: Record<string, string> }> = JSON.parse(generated['FIELDS.json'] ?? '[]');
  const fields: WidgetField[] = embedded.map(entry => {
    const node = findNode(layoutDesign.root, entry.nodeId);
    const upper = entry.properties.upperValue ? reference(defaults[entry.properties.upperValue]) : '';
    return {
      node: entry.nodeId, label: node?.text || node?.name || 'Field', property: reference(defaults[entry.properties.value]), value: entry.properties.value,
      ...(upper ? { upper: { property: upper, setting: entry.properties.upperValue } } : {}),
      readOnly: entry.properties.readOnly, helperText: entry.properties.helperText,
      ...(locked[entry.nodeId] ? { locked: locked[entry.nodeId] } : {}),
      ...(node && !locked[entry.nodeId] && (node.required || node.rules) ? { check: { label: node.text || node.name || 'Field', required: node.required, ...(node.rules ? { rules: node.rules } : {}) } } : {}),
    };
  });
  // The field the demo test edits: an unlocked text input or text area.
  const testField = fields.find(field => {
    const node = findNode(layoutDesign.root, field.node);
    return !field.locked && !field.upper && node && (node.kind === 'textarea' || (node.kind === 'input' && !isNumericInput(node)));
  });
  const checked = fields.some(field => field.check);
  const failing = testField ? failingEdit(testField) : undefined;
  const { 'config.json': _config, 'index.tsx': layout, 'SETUP.txt': _setup, 'BINDINGS.json': _bindings, 'DefaultForm.svg': _icon, ...parts } = generated;
  const config = {
    name: key, label, description: `${label} (${design.name}, Formfetti; editable widget)`, organization, version: '1.0.0', library,
    allowedApplications: [], componentKey: key, type: 'Widget', subtype: ['PAGE', 'CASE'], icon: 'icon.svg',
    properties: [
      { name: 'title', label: 'Title', format: 'TEXT', defaultValue: label },
      { name: 'visibility', label: 'Visibility', format: 'VISIBILITY' },
    ],
    defaultConfig: { title: label },
  };
  const index = `import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentType } from 'react';
import styled from 'styled-components';
import { Button, Card, CardContent, CardHeader, Text, Configuration } from '@pega/cosmos-react-core';
import './create-nonce';
import EditLayout from './EditLayout';
import { changedValues, editViewFields, errorOf, etagOf, fieldLock, hasEditAction, isCaseContext, noEditAction, saveProblem, toInput } from './edit-widget';
import type { EditField } from './edit-widget';
${checked ? `import { formProblems } from './rules';
import type { FieldRules } from './rules';
` : ''}
// Generated by Formfetti from "${commentText(design.name)}". An Editable widget: the design's layout with its
// fields filled from the open case and saved through Pega's own Edit details action (pyUpdateCaseDetails): GET
// ...?viewType=form gives the fields Pega allows and the eTag; Save sends PATCH ...?viewType=none with If-Match and only
// the changed values. Requests go through PCore.getRestClient().invokeCustomRestApi, so Pega signs them: this code never
// reads or handles a token. Fields Pega's Edit details view lacks (or makes read-only) and fields a widget cannot save
// are drawn read-only with the reason. Save first runs the design's checks (Required, rules) like Submit does in the form
// template, and refuses while one fails; Pega's own validation still runs on the PATCH.
// ${EDIT_WIDGET_EXPERIMENTAL}

interface StudioField { property: string; value: string; upper?: { property: string; setting: string }; readOnly: string; helperText: string; locked?: string${checked ? '; check?: { label: string; required: boolean; rules?: FieldRules }' : ''} }
/** The designed fields: their template settings and the case properties they show. */
const FIELDS: StudioField[] = ${literal(fields.map(({ node: _node, label: _label, ...field }) => field))};
/** Every "@P .Property" setting of the layout: setting → case property. */
const BINDINGS: Record<string, string> = ${literal(bindings)};
const LABEL = ${literal(label)};
const EXPERIMENTAL = ${literal(EDIT_WIDGET_EXPERIMENTAL)};
const LANDING = ${literal(EDIT_WIDGET_LANDING)};
const NO_ACTION = ${literal(EDIT_WIDGET_NO_ACTION)};
const NOT_SAVED = ${literal(NOT_SAVED_TEXT)};
const NOTHING_TO_SAVE = ${literal(NOTHING_TO_SAVE_TEXT)};

interface PConnect { getValue?: (path: string, ...rest: unknown[]) => unknown; [name: string]: unknown }
interface ${key}Props {
  title?: string;
  getPConnect?: () => PConnect;
}
type Phase = { kind: 'landing' } | { kind: 'loading' } | { kind: 'no-action' } | { kind: 'error'; message: string } | { kind: 'ready'; fields: EditField[]; eTag: string };

const pcore = (): any => (window as unknown as { PCore?: any }).PCore;
const read = (pConnect: PConnect | undefined, path: string | undefined): unknown => {
  try { return path && pConnect?.getValue ? pConnect.getValue(path) : undefined; } catch { return undefined; }
};
/** Edit details of the open case through Pega's rest client (Pega adds its own headers and signs the request). */
function editDetails(caseId: string, viewType: 'form' | 'none', method: 'GET' | 'PATCH', body?: unknown, eTag?: string): Promise<unknown> {
  // The 25.1 and 26.1 typedefs differ on withoutDefaultHeaders (false = Pega's own headers too): passed loosely, like
  // the runner's DX bridge.
  const options = { method, body: body === undefined ? '' : body, headers: eTag ? { 'If-Match': eTag } : {}, withoutDefaultHeaders: false };
  return pcore().getRestClient().invokeCustomRestApi(\`/api/application/v2/cases/\${encodeURIComponent(caseId)}/actions/pyUpdateCaseDetails?viewType=\${viewType}\`, options as unknown, '');
}
async function openForm(caseId: string): Promise<{ fields: EditField[]; eTag: string }> {
  const response = await editDetails(caseId, 'form', 'GET');
  return { fields: editViewFields((response as { data?: unknown } | null)?.data), eTag: etagOf(response) };
}
const lockOf = (field: StudioField, fields: EditField[]) => field.locked || fieldLock(fields, field.upper ? [field.property, field.upper.property] : [field.property]);
// The widget's own notes and layout as styled-components (Pega's component rules: no inline styles).
const Note = styled.p\`
  margin: 0;
  font-size: 0.875rem;
\`;
const Problem = styled(Note)\`
  color: #b91c1c;
\`;
const Fine = styled(Note)\`
  margin-top: 0.75rem;
  opacity: 0.75;
\`;
const Stack = styled.div\`
  display: grid;
  gap: 0.75rem;
\`;
const Actions = styled.div\`
  display: flex;
  justify-content: flex-end;
\`;
/** The widget's own text in the user's language: Pega's localization service for this view (translations added with
 * Pega's Localization wizard); the English text where Pega has none. */
function localizer(pConnect: PConnect | undefined): (text: string) => string {
  try {
    const service = (pConnect?.getLocalizationService as undefined | (() => { getLocalizedText?: (text: string) => string }))?.();
    if (service?.getLocalizedText) return text => (text ? service.getLocalizedText!(text) || text : text);
  } catch { /* no localization in this context (tests, landing pages) */ }
  return text => text;
}
/** What the widget says while it cannot edit: on a landing page, without Edit details, loading, or after an error. */
function phaseNote(phase: Exclude<Phase, { kind: 'ready' }>, t: (text: string) => string) {
  switch (phase.kind) {
    case 'landing': return <Note role='note'>{t(LANDING)}</Note>;
    case 'no-action': return <Note role='note'>{t(NO_ACTION)}</Note>;
    case 'loading': return <Note role='status'>{t('Loading the case…')}</Note>;
    default: return <Note role='alert'>{t(phase.message)}</Note>;
  }
}

function ${key}({ title = LABEL, getPConnect }: ${key}Props) {
  const real = getPConnect ? getPConnect() : undefined;
  const t = localizer(real);
  const constants = pcore()?.getConstants?.()?.CASE_INFO ?? {};
  const caseId = String(read(real, constants.CASE_INFO_ID) ?? '');
  const [phase, setPhase] = useState<Phase>(isCaseContext(caseId) ? { kind: 'loading' } : { kind: 'landing' });
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState('');
  const latest = useRef(values);
  latest.current = values;
  useEffect(() => {
    if (!isCaseContext(caseId)) { setPhase({ kind: 'landing' }); return undefined; }
    // The case's own actions, when readable: no Edit details for this person → a note, no request.
    if (hasEditAction(read(real, constants.AVAILABLEACTIONS)) === false) { setPhase({ kind: 'no-action' }); return undefined; }
    let active = true;
    setPhase({ kind: 'loading' });
    openForm(caseId).then(form => { if (active) { setValues({}); setPhase({ kind: 'ready', ...form }); } }, error => {
      if (!active) return;
      const { status, data } = errorOf(error);
      setPhase(noEditAction(status, data) ? { kind: 'no-action' } : { kind: 'error', message: saveProblem(status, data) });
    });
    return () => { active = false; };
  }, [caseId]);
  const viewFields = phase.kind === 'ready' ? phase.fields : [];
  const changed = phase.kind === 'ready' ? changedValues(phase.fields, values) : {};
  const dirty = Object.keys(changed).length > 0;
  // The value a setting shows: what was typed, else the Edit details value, else the case (fields outside the view).
  const shown = (property: string): unknown => {
    if (property in latest.current) return latest.current[property];
    const field = viewFields.find(item => item.property === property);
    if (field) return toInput(field, field.value);
    return read(real, \`.\${property}\`) ?? '';
  };
  // The layout's pConnect: reads and writes stay in this widget until Save; everything else is Pega's.
  const local = useMemo(() => {
    // Every field keeps its binding (so read-only ones draw their value); only unlocked ones may write.
    const states: Record<string, string> = {};
    const writable = new Set<string>();
    for (const field of FIELDS) {
      const references = [\`.\${field.property}\`, ...(field.upper ? [\`.\${field.upper.property}\`] : [])];
      states[field.value] = references[0];
      if (field.upper) states[field.upper.setting] = references[1];
      if (!lockOf(field, viewFields)) references.forEach(reference => writable.add(reference));
    }
    const actions = {
      updateFieldValue: (reference: string, value: unknown) => {
        if (!writable.has(reference)) return;
        setValues(current => ({ ...current, [reference.slice(1)]: value }));
        setDone('');
      },
      triggerFieldChange: () => undefined,
    };
    const pConnect = new Proxy((real ?? {}) as PConnect, {
      get(target, name) {
        if (name === 'getStateProps') return () => states;
        if (name === 'getActionsApi') return () => actions;
        if (name === 'getValidationApi') return () => ({ validate: () => ({ status: true, message: '' }) });
        if (name === 'getValue') return (path: string, ...rest: unknown[]) => {
          const property = String(path).replace(/^\\./, '');
          if (property in latest.current) return latest.current[property];
          const field = viewFields.find(item => item.property === property);
          if (field) return field.value;
          return typeof target.getValue === 'function' ? target.getValue(path, ...rest) : undefined;
        };
        const value = target[name as string];
        return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      },
    });
    return () => pConnect;
  }, [phase, real]);
${checked ? `  // The value the layout and its rules see (the local pConnect's getValue): typed, else Edit details, else the case.
  const valueOf = (property: string): unknown => {
    if (property in latest.current) return latest.current[property];
    const field = viewFields.find(item => item.property === property);
    if (field) return field.value;
    return read(real, \`.\${property}\`);
  };
` : ''}  // The design's checks on every field this widget may save (Submit waits for the same checks in the form template).
  const openProblems = (): string[] => ${checked ? `Object.values(formProblems(FIELDS.filter(field => field.check && !lockOf(field, viewFields)).map(field => ({ property: field.property, ...field.check! })), valueOf))` : '[]'};
  const save = async () => {
    if (phase.kind !== 'ready' || busy) return;
    // Pega's design system keeps buttons enabled and says why nothing happened (design.pega.com, Forms).
    if (!dirty) { setProblem(''); setDone(NOTHING_TO_SAVE); return; }
    const problems = openProblems();
    if (problems.length) { setDone(''); setProblem([NOT_SAVED, ...problems].join(' ')); return; }
    setBusy(true); setProblem(''); setDone('');
    let patched = '';
    try {
      patched = etagOf(await editDetails(caseId, 'none', 'PATCH', { content: changed }, phase.eTag));
    } catch (error) {
      const { status, data } = errorOf(error);
      setProblem(saveProblem(status, data));
      setBusy(false);
      return;
    }
    // Saved: values and eTag come back fresh from Pega (the PATCH's own eTag when it sent one).
    try {
      const form = await openForm(caseId);
      setValues({});
      setPhase({ kind: 'ready', fields: form.fields, eTag: patched || form.eTag });
      setDone('Saved to the case.');
    } catch {
      setPhase({ kind: 'ready', fields: phase.fields, eTag: patched || phase.eTag });
      setDone('Saved to the case. Reload the case to see what Pega stored.');
    } finally { setBusy(false); }
  };
  const Layout = EditLayout as unknown as ComponentType<Record<string, unknown>>;
  const props: Record<string, unknown> = {};
  if (phase.kind === 'ready') {
    for (const [setting, property] of Object.entries(BINDINGS)) props[setting] = shown(property);
    for (const field of FIELDS) {
      const reason = lockOf(field, viewFields);
      if (reason) { props[field.readOnly] = true; props[field.helperText] = reason; }
    }
  }
  return (
    <Card as='section' role='region' aria-label={title || LABEL} aria-busy={busy || phase.kind === 'loading'}>
      {title && <CardHeader><Text variant='h2'>{title}</Text></CardHeader>}
      <CardContent>
        {phase.kind === 'ready' ? <Stack>
          <Layout getPConnect={local} {...props} />
          {problem && <Problem role='alert'>{t(problem)}</Problem>}
          {done && <Note role='status'>{t(done)}</Note>}
          <Actions>
            <Button variant='primary' type='button' aria-disabled={busy} onClick={() => { void save(); }}>{busy ? t('Saving…') : t('Save')}</Button>
          </Actions>
        </Stack> : phaseNote(phase, t)}
        <Fine><small>{t(EXPERIMENTAL)}</small></Fine>
      </CardContent>
    </Card>
  );
}

${configuredExport(key)}
`;
  const caseId = 'STUDIO-VERIFY-WORK T-1';
  const viewProperty = testField?.property || fields.find(field => !field.locked)?.property || '';
  const viewLabel = (testField ?? fields.find(field => !field.locked))?.label ?? '';
  const view = {
    data: { caseInfo: { ID: caseId, content: viewProperty ? { [viewProperty]: 'Case value' } : {} } },
    uiResources: {
      root: { type: 'reference', config: { type: 'view', name: 'pyUpdateCaseDetails' } },
      resources: {
        views: { pyUpdateCaseDetails: [{ type: 'View', config: { template: 'DefaultForm' }, children: [{ type: 'Region', name: 'Fields', children: viewProperty ? [{ type: 'TextInput', config: { value: `@P .${viewProperty}`, label: `@L ${viewLabel}` } }] : [] }] }] },
        fields: viewProperty ? { [viewProperty]: [{ type: 'Text', label: viewLabel }] } : {},
      },
    },
  };
  const mock = `// Storybook/Jest mock: the open case and Pega's rest client, in the shapes the widget uses (no Pega server).
export const configProps = ${literal({ title: label })};

export const CASE_ID = ${literal(caseId)};
export const restCalls: Array<{ path: string; method: string; body: unknown; headers: Record<string, string> }> = [];
export const mockState: { caseId: string; actions: unknown; patchFailure: { status: number; data: unknown } | null } = { caseId: CASE_ID, actions: [{ ID: 'pyUpdateCaseDetails' }], patchFailure: null };
export function resetMock() {
  restCalls.length = 0;
  mockState.caseId = CASE_ID;
  mockState.actions = [{ ID: 'pyUpdateCaseDetails' }];
  mockState.patchFailure = null;
}
/** Pega's Edit details form for the case: one field, and an eTag. */
const VIEW = ${JSON.stringify(view, null, 2).replace(/</g, '\\u003c')};

(globalThis as unknown as { PCore: unknown }).PCore = {
  getConstants: () => ({ CASE_INFO: { CASE_INFO_ID: 'caseInfo.ID', AVAILABLEACTIONS: 'caseInfo.availableActions' } }),
  getRestClient: () => ({
    invokeCustomRestApi: async (path: string, options: { method: string; body: unknown; headers: Record<string, string> }) => {
      restCalls.push({ path, method: options.method, body: options.body, headers: options.headers });
      if (options.method === 'PATCH') {
        if (mockState.patchFailure) throw { response: mockState.patchFailure };
        return { status: 200, data: {}, headers: { etag: 'W/"2"' } };
      }
      return { status: 200, data: VIEW, headers: { etag: 'W/"1"' } };
    }
  }),
  getDataPageUtils: () => ({ getDataAsync: async () => ({ data: [] }) })
};

export const pConnect = {
  getValue: (path: string) => {
    if (path === 'caseInfo.ID') return mockState.caseId;
    return path === 'caseInfo.availableActions' ? mockState.actions : undefined;
  },
  getStateProps: () => ({}),
  getConfigProps: () => configProps,
  getInheritedProps: () => ({}),
  getContextName: () => 'app/primary_1',
  getPageReference: () => 'caseInfo.content',
  getChildren: () => [],
  getRawMetadata: () => ({}),
  resolveConfigProps: (props: Record<string, unknown>) => props
};

export const getPConnect = () => pConnect;
`;
  const story = `Base${name}`;
  const notInView = fields.some(field => !field.locked && field.property !== viewProperty);
  const test = `import { fireEvent, render, screen } from '@testing-library/react';
import { composeStories } from '@storybook/react';
import * as DemoStories from './demo.stories';
import { mockState, resetMock, restCalls } from './mock';

const { ${story} } = composeStories(DemoStories);
beforeEach(() => resetMock());

test('shows the case values from the Edit details view, with where to place it', async () => {
  render(<${story} />);
${testField ? `  expect(await screen.findByDisplayValue('Case value')).toBeTruthy();
` : `  await screen.findByRole('button', { name: 'Save' });
`}  expect(screen.getByText(/Checked on Pega 26\\.1; not yet on 25\\.1/)).toBeTruthy();
  expect(restCalls[0].path).toBe('/api/application/v2/cases/' + encodeURIComponent(mockState.caseId) + '/actions/pyUpdateCaseDetails?viewType=form');
${notInView ? `  expect(screen.getAllByText(${literal(NOT_IN_VIEW_TEXT)}).length).toBeGreaterThan(0);
` : ''}});
${testField ? `
const edit = async () => {
  render(<${story} />);
  const box = await screen.findByDisplayValue('Case value');
  // Save stays enabled; with nothing changed it says so and sends nothing.
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText(${literal(NOTHING_TO_SAVE_TEXT)})).toBeTruthy();
  fireEvent.change(box, { target: { value: 'Studio' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
};

test('Save sends If-Match and only the changed values', async () => {
  await edit();
  expect(await screen.findByText('Saved to the case.')).toBeTruthy();
  const patch = restCalls.find(call => call.method === 'PATCH')!;
  expect(patch.path).toContain('/actions/pyUpdateCaseDetails?viewType=none');
  expect(patch.headers['If-Match']).toBe('W/"1"');
  expect(patch.body).toEqual({ content: { ${literal(testField.property)}: 'Studio' } });
  expect(JSON.stringify(patch.headers)).not.toMatch(/authorization/i);
});

${failing ? `test("Save waits for the design's checks: nothing is sent while one fails", async () => {
  render(<${story} />);
  const box = await screen.findByDisplayValue('Case value');
  fireEvent.change(box, { target: { value: ${literal(failing.value)} } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText(${literal(`${NOT_SAVED_TEXT} ${failing.message}`)})).toBeTruthy();
  expect(restCalls.some(call => call.method === 'PATCH')).toBe(false);
});

` : ''}test('a locked case says so', async () => {
  mockState.patchFailure = { status: 423, data: {} };
  await edit();
  expect(await screen.findByText(${literal(LOCKED_TEXT)})).toBeTruthy();
});

test('a stale eTag (409) asks to reload', async () => {
  mockState.patchFailure = { status: 409, data: {} };
  await edit();
  expect(await screen.findByText(${literal(CHANGED_TEXT)})).toBeTruthy();
});

test('a missing or stale eTag answered with 403 Pega_API_021 asks to reload', async () => {
  mockState.patchFailure = { status: 403, data: { errorDetails: [{ message: 'Pega_API_021' }] } };
  await edit();
  expect(await screen.findByText(${literal(CHANGED_TEXT)})).toBeTruthy();
});
` : ''}
test('on a landing page (no case) it shows a note and calls nothing', async () => {
  mockState.caseId = '';
  render(<${story} />);
  expect(await screen.findByText(${literal(EDIT_WIDGET_LANDING)})).toBeTruthy();
  expect(restCalls).toEqual([]);
});

test('a case without the Edit details action shows a note', async () => {
  mockState.actions = [{ ID: 'pyOther' }];
  render(<${story} />);
  expect(await screen.findByText(${literal(EDIT_WIDGET_NO_ACTION)})).toBeTruthy();
  expect(restCalls).toEqual([]);
});
`;
  return {
    fields, ...(testField ? { testField } : {}),
    files: {
      ...parts,
      'EditLayout.tsx': layout,
      'edit-widget.ts': STUDIO_EDIT_TS,
      ...(checked ? { 'rules.ts': STUDIO_RULES_TS } : {}),
      'index.tsx': index,
      'config.json': JSON.stringify(config, null, 2),
      'mock.ts': mock,
      'demo.test.tsx': test,
    },
  };
}

