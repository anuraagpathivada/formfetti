/**
 * Roadmap 2: export a selected node or group as a Pega-standard Constellation DX component package
 * (the layout `npx @pega/custom-dx-components` scaffolds): index.tsx, config.json, mock.ts,
 * demo.stories.tsx, demo.test.tsx and Docs.mdx, plus the support files the generated source imports.
 *
 * - One form field          -> Field (subtype = the property type Pega matches under Display as: Text, Picklist, Boolean, ...)
 * - A group with fields     -> Template FORM (editable: fields bind to case properties)
 * - A group without fields  -> Widget PAGE/CASE (static, display-only themed content)
 * exportDxTarget picks the kind explicitly (Also publish as…): e.g. a group with fields as a Read-only display
 * (Template DETAILS: the FORM generator with its read-only flags forced), or as an Editable widget (experimental: the
 * FORM layout in a PAGE/CASE Widget saving through Pega's Edit details action, see pega-edit-widget.ts).
 *
 * The package is bundled and published by the existing /publish-template flow (DXCB bundler).
 */
import { configuredExport } from './pega-configuration.ts';
import { choiceParts, scaleOf, withinScale } from './rich.ts';
import { isNumericInput, pegaSubtype } from './field-types.ts';
import { isBindable, sampleRows } from './data-source.ts';
import { isRecordLayout } from './record-source.ts';
import type { BindableKind } from './data-source.ts';
import { dataWidget } from './pega-data.ts';
import { PEGA_BACKGROUNDS, generateReadable, keptColoursOf, readablePlan } from './readable-colours.ts';
import { caseLiveKinds, commentText, exportFormTemplate, findNode, flatten, freeHeight, isContainer, parseDesign } from './studio.ts';
import { STUDIO_CASE_LIVE_TSX } from './runtime/studio-case-live-source.ts';
import type { Design, Kind, StudioNode } from './studio.ts';
import { topLevel, sharedFreeParent } from './editing.ts';
import { derivedProperty, embeddedFieldKinds, fieldDefinitions, fieldSource, fieldStyles, followThemeField, propertyPath } from './pega-fields.ts';
import { literal, nodeHash, styles, withShadowStyles } from './pega-components.ts';
import type { PublishComponent } from './pega-components.ts';
import { EDIT_WIDGET_EXPERIMENTAL, editWidgetFiles } from './pega-edit-widget.ts';
import { REACT_CONTRACT, themeStyle, valuesOf } from './custom-components.ts';
import type { CustomPackage, CustomSetting, PegaPropertyType } from './custom-components.ts';
import { resolveTheme } from './themes.ts';

export type DxType = 'Field' | 'Widget' | 'Template';
/** The kinds exportDxTarget builds (the same ids as PublishTargetId in publish-kinds.ts). */
export type DxTarget = 'form' | 'static-form' | 'field' | 'details' | 'edit-widget' | 'widget';
export interface DxOptions { organization: string; library: string; name: string; label: string; /** Fields: the subtype of the property the Field shows (Pega offers a Field under Display as only for properties of its subtype). */ fieldSubtype?: string; /** Form templates: Pega fields in regions (see TemplateOptions.mode). */ fieldsMode?: 'pega';
  /** Templates: follow the Pega application's theme (src/app-theme.ts); missing = the design's own look. */ look?: 'theme' | 'design' }
export interface DxPackage extends PublishComponent { type: DxType; subtype: string | string[] }

/** Standard DX files every generated package contains (Pega's custom-dx-components layout). */
export const dxStandardFiles = ['index.tsx', 'config.json', 'mock.ts', 'demo.stories.tsx', 'demo.test.tsx', 'Docs.mdx'] as const;

/** Field subtypes from @pega/dx-component-builder-sdk 25.1 (COMPONENT_SCHEMA.subtype.field). */
// Pega offers a Field under "Display as" only for properties of its subtype. These are the subtypes Pega's own builder
// writes (its create task turns the Text-Input template into "Text" and the Picklist variants into "Picklist"); the
// template folder names are not subtypes. "Text-Input" kept our text Field out of Display as (seen live 2026-11-15).
export const dxFieldSubtypes: Partial<Record<Kind, string>> = {
  input: 'Text', textarea: 'Text-Paragraph', tags: 'Text-Paragraph', date: 'Date',
  select: 'Picklist', togglegroup: 'Picklist', radio: 'Picklist',
  checkbox: 'Boolean', switch: 'Boolean', slider: 'Decimal', rating: 'Integer',
};
/** Dual ranges bind two properties, which a single Field cannot; they publish via the FORM template instead. */
export const dxFieldKinds: ReadonlySet<Kind> = new Set([...embeddedFieldKinds].filter(kind => kind in dxFieldSubtypes));

const pascal = (value: string, fallback: string) => value.replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map(word => word[0].toUpperCase() + word.slice(1)).join('').replace(/^[^A-Za-z]+/, '') || fallback;
export const dxKey = (options: DxOptions) => `${pascal(options.organization, 'Studio')}_${pascal(options.library, 'Components')}_${pascal(options.name, 'Component')}`;
// Containers keep unused default text, so their layer name is the meaningful title.
const titleOf = (node: StudioNode) => (isContainer(node) || node.kind === 'region' ? node.name.trim() || node.text.trim() : node.text.trim() || node.name.trim()) || node.kind;
const json = (value: unknown) => JSON.stringify(value, null, 2).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const mdx = (text: string) => text.replace(/[{}<>`*_#\\[\]|]/g, char => `&#${char.charCodeAt(0)};`);
/** The first usable fixed choice's value: its label and value both filled in (Pega refuses either when empty); '' without one. */
function firstChoiceValue(detail: string): string {
  for (const line of String(detail ?? '').split('\n')) {
    const choice = choiceParts(line);
    if (choice.label && choice.value) return choice.value;
  }
  return '';
}

/** Selected top-level nodes in document order. Selecting the root selects the whole page. */
export function dxSelection(design: Design, ids: readonly string[]): StudioNode[] {
  if (ids.includes(design.root.id)) return [design.root];
  const keep = new Set(topLevel(design.root, ids));
  return flatten(design.root).filter(node => keep.has(node.id));
}

export function dxTypeOf(nodes: readonly StudioNode[]): DxType {
  if (nodes.length === 1 && dxFieldKinds.has(nodes[0].kind)) return 'Field';
  // A record layout loads its record live in a FORM template (src/record-source.ts); as a widget it would be a picture.
  return nodes.some(node => flatten(node).some(item => embeddedFieldKinds.has(item.kind) || isRecordLayout(item))) ? 'Template' : 'Widget';
}

/** What a selection publishes as. One helper, so the export and the reason shown in the dialogs cannot drift. */
/** Layout and text around one data component (a card with a heading, a column): presentation only. */
const presentational = new Set(['card', 'column', 'row', 'heading', 'text', 'divider', 'spacer', 'badge']);
/** The one component bound to a data page in a selection that is otherwise presentation, else undefined. Publishing
 *  it as a live widget beats a static snapshot of its sample rows (seen live on 26.1, 2026-11-19: a card with a heading
 *  and a bound timeline showed the design's sample history on a real case). */
export function liveNodeOf(nodes: readonly StudioNode[]): StudioNode | undefined {
  const all = nodes.flatMap(node => flatten(node));
  const bound = all.filter(node => isBindable(node.kind) && !!node.source?.dataPage);
  return bound.length === 1 && all.every(node => node === bound[0] || presentational.has(node.kind)) ? bound[0] : undefined;
}

/** The one Pega case widget (attachments, Pulse, stages…) in a selection that is otherwise presentation: it publishes
 *  as a widget showing the open case live (runtime/StudioCaseLive.tsx), not as a picture of its sample. */
export function caseNodeOf(nodes: readonly StudioNode[]): StudioNode | undefined {
  const all = nodes.flatMap(node => flatten(node));
  const cases = all.filter(node => caseLiveKinds.has(node.kind) && !node.source?.dataPage);
  return cases.length === 1 && all.every(node => node === cases[0] || presentational.has(node.kind)) ? cases[0] : undefined;
}

/** The Field subtype Pega offers under Display as for a property of each Pega type (DXCB 26.1.12 COMPONENT_SCHEMA). */
const OWN_FIELD_SUBTYPES: Record<PegaPropertyType, string> = { Text: 'Text', Integer: 'Integer', Decimal: 'Decimal', TrueFalse: 'Boolean', Date: 'Date' };
/** One of your own React components selected alone, whose first Pega property setting states its Pega type: it can be
 *  published as a Pega Field, placed on that property in Pega's own form (Display as) the way Pega's DX component
 *  agent builds a field (2026-12-09 comparison), instead of inside a whole-form template. */
export function ownFieldOf(design: Design | undefined, nodes: readonly StudioNode[]): { node: StudioNode; pkg: CustomPackage; setting: CustomSetting; subtype: string } | undefined {
  if (!design || nodes.length !== 1 || nodes[0].kind !== 'custom' || !nodes[0].custom) return undefined;
  const pkg = design.custom?.[nodes[0].custom.id];
  if (!pkg || pkg.kind !== 'react' || !pkg.code) return undefined;
  const setting = pkg.settings.find(item => item.type === 'property');
  if (!setting?.pegaType) return undefined;
  return { node: nodes[0], pkg, setting, subtype: OWN_FIELD_SUBTYPES[setting.pegaType] };
}

export function dxDecision(nodes: readonly StudioNode[], design?: Design): { type: DxType; live: boolean; subtype?: string } {
  const own = ownFieldOf(design, nodes);
  if (own) return { type: 'Field', live: false, subtype: own.subtype };
  const type = dxTypeOf(nodes);
  const live = type === 'Widget' && (!!liveNodeOf(nodes) || !!caseNodeOf(nodes));
  const subtype = type === 'Field' ? pegaSubtype(nodes[0]) ?? dxFieldSubtypes[nodes[0].kind] : undefined;
  return subtype ? { type, live, subtype } : { type, live };
}

export function dxDefaults(design: Design, nodes: readonly StudioNode[]): DxOptions {
  const label = nodes.length === 1 && nodes[0].id !== design.root.id ? titleOf(nodes[0]) : design.name;
  return { organization: 'Studio', library: 'Components', name: pascal(label, 'Component'), label };
}

/** A standalone design containing only the selection (ids kept, so generated names stay stable). */
export function selectionDesign(design: Design, nodes: readonly StudioNode[]): Design {
  if (!nodes.length) throw new Error('Select a component or group to export.');
  const clone = <T,>(value: T): T => structuredClone(value);
  if (nodes.length === 1 && (nodes[0].kind === 'column' || nodes[0].kind === 'free')) return parseDesign(clone({ ...design, root: nodes[0] }));
  const free = sharedFreeParent(design.root, nodes.map(node => node.id));
  let root: StudioNode;
  if (free) {
    const left = Math.min(...nodes.map(node => node.x)), top = Math.min(...nodes.map(node => node.y));
    const children = nodes.map(node => ({ ...clone(node), x: node.x - left, y: node.y - top }));
    root = { ...clone(free), id: `${free.id}-dx`, children, height: 0, marginTop: 0, marginBottom: 0 };
  } else {
    root = { ...clone(design.root), kind: 'column', id: `${design.root.id}-dx`, padding: 0, height: 0, width: 0, x: 0, y: 0, w: 0, children: nodes.map(node => ({ ...clone(node), x: 0, y: 0, w: 0 })) };
  }
  return parseDesign(clone({ ...design, root }));
}

const nonce = `// @ts-ignore
if (window?.__webpack_nonce__) {
  // @ts-ignore
  __webpack_nonce__ = window.__webpack_nonce__;
}
`;
const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9h10M7 13h6"/></svg>';

/** Shared mock PConnect; mirrors the PConnect calls the generated source makes. */
function mockFile(configProps: Record<string, unknown>, stateProps: Record<string, string>): string {
  return `// Storybook/Jest mock data, in the shape Constellation passes to the component.
export const configProps = ${json(configProps)};

export const stateProps: Record<string, string> = ${json(stateProps)};

export const updates: Array<{ property: string; value: unknown }> = [];

export const pConnect = {
  getStateProps: () => stateProps,
  getConfigProps: () => configProps,
  getInheritedProps: () => ({}),
  getContextName: () => 'app/primary_1',
  getChildren: () => [],
  getRawMetadata: () => ({}),
  resolveConfigProps: (props: Record<string, unknown>) => props,
  getActionsApi: () => ({
    updateFieldValue: (property: string, value: unknown) => { updates.push({ property, value }); },
    triggerFieldChange: () => {}
  }),
  getValidationApi: () => ({ validate: () => ({ status: true, message: '' }) })
};

export const getPConnect = () => pConnect;
`;
}

/** A component published as-is (a form template and its companions from Publish to Pega) gets Pega's standard demo
 * files too: mock.ts from config.json's defaultConfig ("@P" settings become state props), one story per state with a
 * control for every authoring property, and tests that draw every state. Packages that already have them are unchanged. */
export function withStandardFiles<T extends { componentKey: string; files: Record<string, string> }>(component: T): T {
  const { files, componentKey: key } = component;
  if (files['demo.stories.tsx'] || !files['config.json'] || !files['index.tsx']) return component;
  const config = JSON.parse(files['config.json']);
  const type: DxType = config.type === 'Field' ? 'Field' : config.type === 'Template' ? 'Template' : 'Widget';
  const configProps: Record<string, unknown> = {};
  const stateProps: Record<string, string> = {};
  for (const [prop, value] of Object.entries(config.defaultConfig ?? {})) {
    if (typeof value === 'string' && value.startsWith('@P ')) stateProps[prop] = value.slice(3).trim();
    else configProps[prop] = value;
  }
  const story = `Base${key.split('_')[2]}`;
  const test = `import { render, screen } from '@testing-library/react';
import { composeStories } from '@storybook/react';
import axe from 'axe-core';
import * as DemoStories from './demo.stories';

const { ${story} } = composeStories(DemoStories);

// Every state story (read-only, display only, …) draws without an error and without frames or scripts.
test.each(Object.entries(composeStories(DemoStories)))('state %s draws safely', async (_name, Story) => {
  const { container } = render(<Story />);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(container.innerHTML).not.toBe('');
  expect(container.querySelector('iframe, script')).toBeNull();
});

// Pega's component guidance: test accessibility with axe (page-level rules and contrast are the portal's).
test('has no accessibility problems axe can find', async () => {
  const { container } = render(<${story} />);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(screen).toBeTruthy();
  const results = await axe.run(container, {
    iframes: false,
    rules: { region: { enabled: false }, 'landmark-one-main': { enabled: false }, 'page-has-heading-one': { enabled: false }, 'color-contrast': { enabled: false } },
  });
  expect(results.violations.map(violation => \`\${violation.id}: \${violation.help}\`)).toEqual([]);
});
`;
  return { ...component, files: { ...files, 'mock.ts': files['mock.ts'] ?? mockFile(configProps, stateProps), 'demo.stories.tsx': storiesFile(key, type, String(config.label ?? key), config), 'demo.test.tsx': files['demo.test.tsx'] ?? test } };
}

/** Pega's authoring formats a story control cannot drive (Pega evaluates them itself), as in check-component.mjs. */
const PLATFORM_FORMATS = new Set(['VISIBILITY', 'REQUIRED', 'DISABLED', 'READONLY', 'CONTENTPICKER', 'INSTRUCTIONS', 'LABEL', 'INLINE']);
interface ConfigProperty { name?: string; label?: string; format?: string; properties?: ConfigProperty[]; source?: unknown }
/** Every authoring property of config.json a story should expose as a control (GROUPs flattened). */
export function storyControls(properties: readonly ConfigProperty[] = []): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  const walk = (list: readonly ConfigProperty[]) => list.forEach(property => {
    if (property.format === 'GROUP') return walk(property.properties ?? []);
    if (!property.name || PLATFORM_FORMATS.has(property.format ?? '')) return;
    const options = Array.isArray(property.source) ? (property.source as Array<{ key?: string }>).map(option => String(option.key ?? '')) : undefined;
    const control = property.format === 'BOOLEAN' ? 'boolean' : property.format === 'NUMBER' || property.format === 'INTEGER' ? 'number'
      : options?.length ? 'select' : property.format === 'PROPERTY' ? false : 'text';
    out[property.name] = { name: property.label ?? property.name, ...(control === false ? { control: false } : { control }), ...(control === 'select' ? { options } : {}) };
  });
  walk(properties);
  return out;
}

/** The states a story shows besides the base one (Pega's state matrix: read-only, disabled, required, error, empty). */
export function storyStates(type: DxType): Array<{ name: string; args: Record<string, unknown> }> {
  if (type === 'Field') return [
    { name: 'ReadOnly', args: { readOnly: true } },
    { name: 'DisplayOnly', args: { displayMode: 'DISPLAY_ONLY' } },
    { name: 'Disabled', args: { disabled: true } },
    { name: 'Required', args: { required: true } },
    { name: 'WithError', args: { validatemessage: 'Enter a valid value.' } },
    { name: 'Empty', args: { value: '' } },
  ];
  if (type === 'Template') return [
    { name: 'ReadOnly', args: { readOnly: true } },
    { name: 'DisplayOnly', args: { displayMode: 'DISPLAY_ONLY' } },
  ];
  return [{ name: 'WithoutTitle', args: { title: '' } }];
}

function storiesFile(key: string, type: DxType, label: string, config?: { properties?: ConfigProperty[] }): string {
  const story = `Base${key.split('_')[2]}`;
  const controls = storyControls(config?.properties);
  return `import type { Meta, StoryObj } from '@storybook/react';
import ${key} from './index';
import { configProps, getPConnect } from './mock';

const meta: Meta<typeof ${key}> = {
  title: ${literal(`Formfetti/${type}s/${label}`)},
  component: ${key},
  excludeStories: /.*Data$/,
  parameters: { layout: 'padded' },
  // One control per authoring property in config.json (Pega's component guidance).
  argTypes: ${JSON.stringify(controls, null, 2).replace(/\n/g, '\n  ')}
};
export default meta;
type Story = StoryObj<typeof ${key}>;

const draw = (args: Story['args']) => {
  const props = { ...configProps, ...args, getPConnect } as any;
  return <${key} {...props} />;
};

export const ${story}: Story = {
  args: configProps as Story['args'],
  render: draw
};
${storyStates(type).map(state => `
export const ${state.name}: Story = {
  args: { ...configProps, ...${JSON.stringify(state.args)} } as Story['args'],
  render: draw
};
`).join('')}`;
}

function testFile(key: string, type: DxType, expectText: string, field?: StudioNode, live?: { rows: unknown[]; expect: string }, caseWidget = false): string {
  const story = `Base${key.split('_')[2]}`;
  const editable = field && ['input', 'textarea'].includes(field.kind);
  return `import { fireEvent, render, screen } from '@testing-library/react';
import { composeStories } from '@storybook/react';
import axe from 'axe-core';
import * as DemoStories from './demo.stories';
${editable ? "import { updates } from './mock';\n" : ''}
const { ${story} } = composeStories(DemoStories);

// Every state story (read-only, disabled, error, …) draws without an error and without frames, scripts or inline styles.
test.each(Object.entries(composeStories(DemoStories)))('state %s draws safely', async (_name, Story) => {
  const { container } = render(<Story />);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(container.innerHTML).not.toBe('');
  expect(container.querySelector('iframe, script')).toBeNull();
});

test(${literal(`renders the ${type.toLowerCase()} designed in Formfetti`)}, async () => {
  render(<${story} />);
  expect((await screen.findAllByText(${literal(expectText)}, { exact: false })).length).toBeGreaterThan(0);
});

// Pega's component guidance: test accessibility with axe. Page-level rules (landmarks, title) belong to the portal, and
// colour contrast needs a real browser; the studio's own audit (Checks → Run audit) covers contrast.
test('has no accessibility problems axe can find', async () => {
  const { container } = render(<${story} />);
  await screen.findAllByText(${literal(expectText)}, { exact: false });
  const results = await axe.run(container, {
    iframes: false,
    rules: { region: { enabled: false }, 'landmark-one-main': { enabled: false }, 'page-has-heading-one': { enabled: false }, 'color-contrast': { enabled: false } },
  });
  expect(results.violations.map(violation => \`\${violation.id}: \${violation.help} (\${violation.nodes.map(node => node.html.slice(0, 160)).join(' | ')})\`)).toEqual([]);
});
${editable ? `
test('writes edits to the bound case property', async () => {
  render(<${story} />);
  const control = await screen.findByRole('${isNumericInput(field) ? 'spinbutton' : 'textbox'}');
  fireEvent.change(control, { target: { value: '${isNumericInput(field) ? '42' : 'Studio'}' } });
  expect(updates).toContainEqual({ property: '.${propertyPath(field.property, derivedProperty(titleOf(field), nodeHash(field.id)))}', value: ${isNumericInput(field) ? '42' : "'Studio'"} });
});

test('read-only (DISPLAY_ONLY) shows the label beside the value, like Pega fields (FieldValueList); a hidden label leaves the value', async () => {
  render(<${story} displayMode='DISPLAY_ONLY' />);
  expect(await screen.findByText('—')).toBeTruthy();
  expect(screen.queryByText(${literal(expectText)}, { exact: false })).toBeTruthy();
});

test('read-only (DISPLAY_ONLY) with a hidden label shows only the value', async () => {
  render(<${story} displayMode='DISPLAY_ONLY' hideLabel />);
  expect(await screen.findByText('—')).toBeTruthy();
  expect(screen.queryByText(${literal(expectText)}, { exact: false })).toBeNull();
});
` : ''}${live ? `
test('loads rows from the configured data page', async () => {
  (globalThis as unknown as { PCore: unknown }).PCore = { getDataPageUtils: () => ({ getDataAsync: async () => ({ data: ${literal(live.rows)} }) }) };
  render(<${story} />);
  expect((await screen.findAllByText(${literal(live.expect)}, { exact: false })).length).toBeGreaterThan(0);
});
` : ''}${type === 'Widget' && !live && !caseWidget ? `
test('draws its static content in the page: no frames, no inline styles, no scripts', async () => {
  const { container } = render(<${story} />);
  const part = await screen.findByRole('group', { name: /static Studio content/ });
  // Pega's strict content security policy: nothing here may need a frame, a style attribute or a script.
  expect(container.querySelector('iframe, script')).toBeNull();
  expect(part.querySelector('[style]')).toBeNull();
});
` : ''}`;
}

function docsFile(key: string, type: DxType, subtype: string | string[], label: string, notes: string[]): string {
  return `import { Meta, Primary, Controls, Story } from '@storybook/blocks';
import * as DemoStories from './demo.stories';

<Meta of={DemoStories} />

# ${mdx(label)}

${mdx(`${type} (${Array.isArray(subtype) ? subtype.join(', ') : subtype}) generated by Formfetti. Component key: ${key}.`)}

<Primary />

## Props

<Controls />

## Setup in App Studio

${notes.map(note => `- ${mdx(note)}`).join('\n')}
`;
}

/** Field settings the view author sets in Pega; a published Field never presets them from the design. */
const PEGA_DECIDES = new Set(['label', 'required', 'disabled', 'readOnly', 'placeholder', 'helperText', 'hideLabel']);

/** A packaged Field in a template that follows the app's Pega theme: its text, help text and borders take the colour of the
 *  Pega page around it (CSS inheritance), so they follow the application's light or dark theme like the template does;
 *  the design's accent stays (Constellation 101 C14b: live 26.1.1 the design's fixed dark text drew dim on the dark portal). */
export { followThemeField };

/** A field component placed straight in a Pega view paints no background: published with the design's own colours,
 *  its text and edges are corrected for Pega's page and card in both modes (readable-colours.ts, context 'page');
 *  without a wrapper to carry the mode it follows the app's theme instead. */
function fieldPackage(design: Design, colors: Record<string, string>, node: StudioNode, key: string, options: DxOptions): DxPackage {
  if (options.look !== 'design') return fieldPackageWith(design, colors, node, key, options);
  let pkg: DxPackage | undefined;
  const files = generateReadable(colors, readablePlan(colors, { context: 'page', keep: keptColoursOf(design) }), palette => (pkg = fieldPackageWith(design, palette, node, key, options)).files);
  return files && pkg ? { ...pkg, files } : fieldPackageWith(design, colors, node, key, { ...options, look: 'theme' });
}
function fieldPackageWith(design: Design, colors: Record<string, string>, node: StudioNode, key: string, options: DxOptions): DxPackage {
  const [organization, library] = key.split('_');
  // Text inputs and dates publish with the subtype of their Type (Currency, Email, DateTime…).
  const subtype = options.fieldSubtype ?? dxDecision([node]).subtype!;
  const label = options.label.trim() || titleOf(node);
  const path = propertyPath(node.property, derivedProperty(titleOf(node), nodeHash(node.id)));
  const definitions = fieldDefinitions(node, path).filter(([name]) => name !== 'value' && name !== 'validatemessage');
  const defaults: Record<string, unknown> = Object.fromEntries(definitions.map(([name, , , value]) => [name, name === 'label' ? label : value]));
  const input = definitions.filter(([name]) => !['label', 'required', 'disabled', 'readOnly'].includes(name));
  const caption = (text: string) => text[0].toUpperCase() + text.slice(1);
  const config = {
    name: key, label, description: `${label} field (${design.name}, Formfetti)`, organization, version: '1.0.0', library,
    allowedApplications: [], componentKey: key, type: 'Field', subtype, icon: 'icon.svg',
    properties: [
      { name: 'label', label: 'Field label', format: 'TEXT', required: true },
      { name: 'readOnly', label: 'Edit mode', format: 'READONLY' },
      { label: 'Input settings', format: 'GROUP', collapsible: true, properties: input.map(([name, text, format, value]) => ({ name, label: caption(text), format, ...(value === undefined || PEGA_DECIDES.has(name) ? {} : { defaultValue: value }) })) },
      { label: 'Conditions', format: 'GROUP', properties: [
        { name: 'required', label: 'Required', format: 'REQUIRED' },
        { name: 'disabled', label: 'Disabled', format: 'DISABLED' },
        { name: 'visibility', label: 'Visibility', format: 'VISIBILITY' },
      ] },
      { label: 'Advanced', format: 'GROUP', collapsible: true, properties: [{ name: 'testId', label: 'Test ID', format: 'TEXT', ignorePattern: '[^-_\\p{N}\\p{L}]' }] },
    ],
    // Like Pega's own Field templates: the label is the property's label, and what the view author decides in Pega
    // (required, disabled, placeholder, helper text, hide label) is not preset from the design (seen live: "Cuisine type *"
    // and the design's placeholder in an Edit form whose settings said Required: Never and no placeholder).
    defaultConfig: { ...Object.fromEntries(Object.entries(defaults).filter(([name]) => !PEGA_DECIDES.has(name))), label: '@L $this.label', detailFVLItem: true },
  };
  const sample = ['checkbox', 'switch'].includes(node.kind) ? true : ['slider', 'rating'].includes(node.kind) ? withinScale(node.value, scaleOf(node))
    : node.kind === 'select' || node.kind === 'radio' || node.kind === 'togglegroup' ? firstChoiceValue(node.detail) : '';
  const configProps = { ...defaults, value: sample, testId: `${key}-demo` };
  const index = `import { Configuration } from '@pega/cosmos-react-core';
import type { getPConnect as GetPConnect } from '@pega/pcore-pconnect-typedefs';
import './create-nonce';
import StudioField from './StudioField';

// Generated by Formfetti from "${commentText(design.name)}" (${node.kind}). Standard Field contract:
// Constellation passes the resolved value and config props; getStateProps().value is the bound property reference.
type ConfigValue = string | number | boolean | null;
interface ${key}Props {
  getPConnect: typeof GetPConnect;
  value?: ConfigValue;
  label?: string;
  helperText?: string;
  placeholder?: string;
  validatemessage?: string;
  required?: boolean | string;
  disabled?: boolean | string;
  readOnly?: boolean | string;
  hideLabel?: boolean | string;
  displayMode?: string;
  testId?: string;
  [setting: string]: unknown;
}

function ${key}(props: ${key}Props) {
  // Pega's Test ID convention: the field is "<testId>:<type>:", its label and control "…:<type>:label" / "…:<type>:control" (type as Pega names its control: input, text-area, select, number-input…).
  return <StudioField {...(props as any)} valueName='value' />;
}

${configuredExport(key)}
`;
  return {
    componentKey: key, type: 'Field', subtype,
    files: {
      'index.tsx': index,
      'config.json': JSON.stringify(config, null, 2),
      'mock.ts': mockFile(configProps, { value: `.${path}` }),
      'demo.stories.tsx': storiesFile(key, 'Field', label, config),
      'demo.test.tsx': testFile(key, 'Field', label, node),
      'Docs.mdx': docsFile(key, 'Field', subtype, label, [
        `Choose this component as the presentation of a ${subtype.split('-')[0]} property (field configuration > Display as).`,
        `The default property in the demo is .${path}; the real binding is the property you place in the view.`,
        ...(['select', 'radio', 'togglegroup', 'tags'].includes(node.kind) ? ['Choices come from the fixed list in Input settings (label|value per line)' + ' or an optional list data page with key/label mappings' + (node.kind === 'tags' ? ' (suggestions).' : '.')] : []),
        'Required, disabled and visibility conditions use the standard Conditions group.',
      ]),
      // At run time an unset Pega setting means Pega's default (not required, enabled, no placeholder), never the design's.
      'StudioField.tsx': fieldSource('StudioField', 'StudioFieldStyles', node, Object.fromEntries(Object.entries(defaults).filter(([name]) => !PEGA_DECIDES.has(name)))),
      'StudioFieldStyles.ts': options.look === 'theme' ? followThemeField(fieldStyles(node, colors, design, PEGA_BACKGROUNDS)) : fieldStyles(node, colors, design, PEGA_BACKGROUNDS),
      'create-nonce.ts': nonce,
      'icon.svg': ICON,
    },
  };
}

/** Your own React component as a Pega Field: Pega draws its own form and puts this on one property (Display as). The
 *  component gets the same contract as in a template (settings, value, set, values, theme); the value is the property
 *  Pega binds (getStateProps().value), written with Pega's documented updateFieldValue + triggerFieldChange
 *  (catalog pconnect-actions-api.md). Read-only, disabled or a display mode: no set, the component shows the value. */
function ownFieldPackage(design: Design, colors: Record<string, string>, own: NonNullable<ReturnType<typeof ownFieldOf>>, key: string, options: DxOptions): DxPackage {
  const [organization, library] = key.split('_');
  const { node, pkg, setting, subtype } = own;
  const label = options.label.trim() || pkg.name;
  const values = valuesOf(pkg, node.custom?.values);
  // A text setting the component shows as its label (key ending in "label"): Pega's field label fills it, so the label
  // App Studio shows (the property's) is the one on screen.
  const labelSetting = pkg.settings.find(item => item.type === 'text' && /label$/i.test(item.key) && !/^aria/i.test(item.key))?.key; // a visible label, never the screen-reader name (ariaLabel)
  const theme = { ...resolveTheme(design.theme), ...colors };
  const vars = Object.entries(themeStyle(theme)).map(([name, value]) => `  ${name}: ${value};`).join('\n');
  const component = `Own${nodeHash(pkg.id)}`;
  const sample = String(pkg.sample?.[setting.key] ?? '');
  const config = {
    name: key, label, description: `${label}: your own component as a ${subtype} field (Formfetti)`, organization, version: '1.0.0', library,
    allowedApplications: [], componentKey: key, type: 'Field', subtype, icon: 'icon.svg',
    properties: [
      { name: 'label', label: 'Field label', format: 'TEXT', required: true },
      { name: 'readOnly', label: 'Edit mode', format: 'READONLY' },
      { label: 'Conditions', format: 'GROUP', properties: [
        { name: 'required', label: 'Required', format: 'REQUIRED' },
        { name: 'disabled', label: 'Disabled', format: 'DISABLED' },
        { name: 'visibility', label: 'Visibility', format: 'VISIBILITY' },
      ] },
      { label: 'Advanced', format: 'GROUP', collapsible: true, properties: [{ name: 'testId', label: 'Test ID', format: 'TEXT', ignorePattern: '[^-_\\p{N}\\p{L}]' }] },
    ],
    defaultConfig: { label: '@L $this.label', detailFVLItem: true },
  };
  const index = `import { Configuration${labelSetting ? '' : ', FieldValueList, FormField'} } from '@pega/cosmos-react-core';
import type { getPConnect as GetPConnect } from '@pega/pcore-pconnect-typedefs';
import './create-nonce';
import ${component} from './${component}';
import { OwnField } from './OwnFieldStyles';

// Generated by Formfetti: your component "${commentText(pkg.name)}" (from "${commentText(design.name)}") as a
// Pega ${subtype} field. Pega binds the property; getStateProps().value is its reference.
type ConfigValue = string | number | boolean | null;
interface ${key}Props {
  getPConnect: typeof GetPConnect;
  value?: ConfigValue;
  label?: string;${labelSetting ? '' : `
  hideLabel?: boolean;
  helperText?: string;
  validatemessage?: string;
  required?: boolean | string;`}
  disabled?: boolean | string;
  readOnly?: boolean | string;
  displayMode?: string;
  testId?: string;
}
const SETTINGS: Record<string, string | number | boolean> = ${json(values)};
const THEME: Record<string, string> = ${json(theme)};
const on = (flag: boolean | string | undefined) => flag === true || flag === 'true';

function ${key}(props: ${key}Props) {
  const pConnect = props.getPConnect();
  const property = (pConnect.getStateProps() as Record<string, string>).value;
  const editable = !on(props.readOnly) && !on(props.disabled) && !props.displayMode && typeof property === 'string';
  const set = editable ? (next: unknown) => {
    const actions = pConnect.getActionsApi();
    actions.updateFieldValue(property, next);
    actions.triggerFieldChange(property, next);
  } : undefined;
  const settings = { ...SETTINGS${labelSetting ? `, ...(props.label ? { ${JSON.stringify(labelSetting)}: props.label } : {})` : ''} };
  const field = <OwnField data-testid={props.testId}><${component} settings={settings} theme={THEME} value={props.value ?? undefined} values={{ ${JSON.stringify(setting.key)}: props.value ?? undefined }} set={set} /></OwnField>;${labelSetting ? `
  // The component draws Pega's field label itself (its "${labelSetting}" setting).
  return field;` : `
  // Pega's own field anatomy around the component: its label, required mark, helper text and validation message (a
  // form), or its label and value (read-only details), as Pega draws its own fields (2026-12-11: the damage map showed
  // no label on Pega's form).
  const label = props.hideLabel ? '' : props.label ?? '';
  if (props.displayMode) return <FieldValueList variant='stacked' fields={[{ id: 'value', name: label, value: field }]} />;
  return (
    <FormField as='fieldset' label={label} labelHidden={!label} required={on(props.required)} info={props.validatemessage || props.helperText} status={props.validatemessage ? 'error' : undefined} readOnly={on(props.readOnly)} disabled={on(props.disabled)}>
      {field}
    </FormField>
  );`}
}

${configuredExport(key)}
`;
  return {
    componentKey: key, type: 'Field', subtype,
    files: {
      'index.tsx': index,
      'config.json': JSON.stringify(config, null, 2),
      'mock.ts': mockFile({ label, value: sample, testId: `${key}-demo` }, { value: `.${String(values[setting.key] ?? setting.default ?? 'Value').replace(/^\./, '')}` }),
      'demo.stories.tsx': storiesFile(key, 'Field', label, config),
      'demo.test.tsx': ownFieldTest(),
      'Docs.mdx': docsFile(key, 'Field', subtype, label, [
        `Choose this component as the presentation of a ${subtype} property (field configuration > Display as) in one of Pega's own views.`,
        'Pega draws the rest of the form; label, required, read-only and visibility are set on the field in App Studio.',
      ]),
      [`${component}.tsx`]: pkg.code ?? '',
      'studio-component.ts': REACT_CONTRACT,
      'OwnFieldStyles.ts': `import styled from 'styled-components';\n\n// The design's theme colours as the CSS variables the component may use (var(--studio-primary) …).\nexport const OwnField = styled.div\`\n${vars}\n\`;\n`,
      'create-nonce.ts': nonce,
      'icon.svg': ICON,
    },
  };
}
function ownFieldTest(): string {
  return `import { render } from '@testing-library/react';
import { composeStories } from '@storybook/react';
import * as DemoStories from './demo.stories';

// Every state story (read-only, disabled, …) draws your component without frames or scripts.
test.each(Object.entries(composeStories(DemoStories)))('state %s draws safely', async (_name, Story) => {
  const { container } = render(<Story />);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(container.innerHTML).not.toBe('');
  expect(container.querySelector('iframe, script')).toBeNull();
});
`;
}

function templatePackage(colors: Record<string, string>, sub: Design, key: string, options: DxOptions): DxPackage {
  const [organization, library, name] = key.split('_');
  const label = options.label.trim() || sub.name;
  const generated = exportFormTemplate(sub, colors, { organization, library, name, label, columns: 1, ...(options.fieldsMode === 'pega' ? { mode: 'pega' as const } : {}), look: options.look });
  const config = JSON.parse(generated['config.json']);
  config.allowedApplications = [];
  const fields: Array<{ nodeId: string; properties: Record<string, string> }> = JSON.parse(generated['FIELDS.json'] ?? '[]');
  const configProps: Record<string, unknown> = {};
  const stateProps: Record<string, string> = {};
  for (const [prop, value] of Object.entries(config.defaultConfig ?? {})) {
    if (typeof value === 'string' && value.startsWith('@P ')) stateProps[prop] = value.slice(3).trim();
    else configProps[prop] = value;
  }
  for (const field of fields) {
    const node = findNode(sub.root, field.nodeId);
    if (!node) continue;
    configProps[field.properties.value] = ['checkbox', 'switch'].includes(node.kind) ? false : ['slider', 'rating', 'range'].includes(node.kind) ? withinScale(node.value, scaleOf(node)) : '';
    if (field.properties.upperValue) configProps[field.properties.upperValue] = withinScale(Number(node.options.high ?? 75), scaleOf(node));
  }
  const first = flatten(sub.root).find(node => embeddedFieldKinds.has(node.kind) || node.kind === 'heading');
  const { 'SETUP.txt': setup = '', ...files } = generated;
  return {
    componentKey: key, type: 'Template', subtype: 'FORM',
    files: {
      ...files,
      'config.json': JSON.stringify(config, null, 2),
      'mock.ts': mockFile(configProps, stateProps),
      'demo.stories.tsx': storiesFile(key, 'Template', label, config),
      'demo.test.tsx': testFile(key, 'Template', first ? titleOf(first) : label),
      'Docs.mdx': docsFile(key, 'Template', 'FORM', label, setup.split('\n').filter(Boolean)),
      'SETUP.txt': setup,
    },
  };
}


function widgetPackage(design: Design, colors: Record<string, string>, sub: Design, key: string, options: DxOptions): DxPackage {
  const [organization, library, name] = key.split('_');
  const label = options.label.trim() || sub.name;
  const snapshot = exportFormTemplate(sub, colors, { organization, library, name, label, columns: 1, mode: 'snapshot', look: options.look });
  const nodes = flatten(sub.root);
  const height = Math.min(4000, sub.root.kind === 'free' ? freeHeight(sub.root) : Math.max(160, nodes.reduce((sum, node) => sum + (node.height || (node.children.length ? 0 : 96)), 0)));
  const config = {
    name: key, label, description: `${label} (${design.name}, Formfetti; static content)`, organization, version: '1.0.0', library,
    allowedApplications: [], componentKey: key, type: 'Widget', subtype: ['PAGE', 'CASE'], icon: 'icon.svg',
    properties: [
      { name: 'title', label: 'Title', format: 'TEXT', defaultValue: label },
      { name: 'height', label: 'Maximum height (px)', format: 'NUMBER', defaultValue: height },
      { name: 'visibility', label: 'Visibility', format: 'VISIBILITY' },
    ],
    defaultConfig: { title: label, height },
  };
  const index = `import styled from 'styled-components';
import { Card, CardContent, CardHeader, Text, Configuration } from '@pega/cosmos-react-core';
import './create-nonce';
import StyledWrapper from './styles';
import { StaticPart, StaticUtilities } from './static-render';

// Generated by Formfetti from "${commentText(design.name)}". Static, display-only content in a Cosmos card
// like Pega's own widgets, not bound to case data. It is drawn in the page as plain elements (no frame, no scripts, no
// inline styles: src/pega-static.ts), so it works under Pega's strict content security policy; links open outside.
interface ${key}Props {
  title?: string;
  height?: number | string;
}

/** Height is a maximum: shorter content takes its own height, longer content scrolls inside the card. */
const Scroll = styled.div<{ $maximum: number }>\`
  max-height: \${({ $maximum }) => $maximum}px;
  overflow: auto;
\`;
const same = (text: string): string => text;

function ${key}({ title = ${literal(label)}, height = ${height} }: ${key}Props) {
  const maximum = Number(height) > 0 ? Math.min(4000, Number(height)) : ${height};
  return (
    <StyledWrapper>
      <StaticUtilities />
      <Card as='section' role='region' aria-label={title || ${literal(label)}}>
        {title && <CardHeader><Text variant='h2'>{title}</Text></CardHeader>}
        <CardContent>
          <Scroll $maximum={maximum}>
            <StaticPart id='canvas' label={\`\${title || ${literal(label)}} (static Studio content)\`} t={same} />
          </Scroll>
        </CardContent>
      </Card>
    </StyledWrapper>
  );
}

${configuredExport(key)}
`;
  return {
    componentKey: key, type: 'Widget', subtype: ['PAGE', 'CASE'],
    files: {
      'index.tsx': index,
      'config.json': JSON.stringify(config, null, 2),
      'mock.ts': mockFile({ title: label, height }, {}),
      'demo.stories.tsx': storiesFile(key, 'Widget', label, config),
      'demo.test.tsx': testFile(key, 'Widget', label),
      'Docs.mdx': docsFile(key, 'Widget', ['PAGE', 'CASE'], label, [
        'Add this widget to a page region: App Studio → Portal navigation → a landing page or Home → Region A → Add → Widgets (not a FORM field picker, and not the case Utilities pane, which draws only Pega\'s own utilities).',
        'Content is the static Studio design (sample data); it is not bound to case properties or data pages.',
        'Adjust Title and Height in the widget settings.',
      ]),
      'styles.ts': styles(sub.root.kind === 'column' && sub.root.children.length === 1 ? sub.root.children[0] : sub.root, colors, sub).replace('padding: 1rem;', 'padding: 0;').replace('border: 1px solid', 'border: 0 solid'),
      // Same origin (for measuring) with a strict policy: no scripts, no requests but images and fonts, links leave the frame.
      'static-markup.json': snapshot['static-markup.json'],
      'static-markup.ts': snapshot['static-markup.ts'],
      'static-render.tsx': snapshot['static-render.tsx'],
      'create-nonce.ts': nonce,
      'icon.svg': ICON,
    },
  };
}

/** One data-bound component: a live PAGE/CASE widget reading its data page (see pega-data.ts). */
function dataPackage(design: Design, colors: Record<string, string>, node: StudioNode, key: string, options: DxOptions): DxPackage {
  const [organization, library, name] = key.split('_');
  const widget = dataWidget(design, colors, { organization, library, name, label: options.label, columns: 1 }, node, key);
  const config = JSON.parse(widget.files['config.json']);
  config.label = options.label.trim() || config.label;
  config.allowedApplications = [];
  const rows = sampleRows(node.kind as BindableKind, node.source!, node.text, node.detail);
  const first = rows.find(row => Object.values(row).some(Boolean)) ?? {};
  const expect = node.kind === 'stat' ? config.defaultConfig.title || config.label : String(Object.values(first).find(Boolean) ?? config.label);
  return {
    componentKey: key, type: 'Widget', subtype: ['PAGE', 'CASE'],
    files: {
      ...widget.files,
      'config.json': JSON.stringify(config, null, 2),
      'mock.ts': mockFile(config.defaultConfig, {}),
      'demo.stories.tsx': storiesFile(key, 'Widget', config.label, config),
      'demo.test.tsx': testFile(key, 'Widget', config.defaultConfig.title || config.label, undefined, { rows, expect }),
      'Docs.mdx': docsFile(key, 'Widget', ['PAGE', 'CASE'], config.label, [
        `Shows live rows from the list data page ${node.source!.dataPage} (change it in the widget settings).`,
        'Add this widget to a page region: App Studio → Portal navigation → a landing page or Home → Region A → Add → Widgets (not a FORM field picker, and not the case Utilities pane, which draws only Pega\'s own utilities).',
        'Settings: data page name, JSON parameters, properties (comma separated, in display order), headings, row limit, KPI aggregate, chart type.',
        'Errors loading the data page are shown in the widget; the design snapshot appears only while no data page is configured.',
      ]),
    },
  };
}

/** One Pega case widget: a PAGE/CASE widget that shows the open case live (Pega's rest client, Cosmos components). */
function casePackage(design: Design, node: StudioNode, key: string, options: DxOptions): DxPackage {
  const [organization, library] = key.split('_');
  const label = options.label.trim() || node.text.split('|')[0].trim() || node.name;
  const spec = { kind: node.kind, text: node.text, detail: node.detail, value: node.value, options: node.options };
  const config = {
    name: key, label, description: `${label} (${design.name}, Formfetti): the open case, live`, organization, version: '1.0.0', library,
    allowedApplications: [], componentKey: key, type: 'Widget', subtype: ['PAGE', 'CASE'], icon: 'icon.svg',
    properties: [{ name: 'title', label: 'Title', format: 'TEXT', defaultValue: label }, { name: 'visibility', label: 'Visibility', format: 'VISIBILITY' }],
    defaultConfig: { title: label },
  };
  const index = `import { Configuration } from '@pega/cosmos-react-core';
import type { getPConnect as GetPConnect } from '@pega/pcore-pconnect-typedefs';
import './create-nonce';
import { CaseLive } from './StudioCaseLive';

// Generated by Formfetti from "${commentText(design.name)}". A Pega widget that shows the open case live: it
// reads the case through Pega's own rest client (Pega signs every request) and acts as the signed-in user. On a page
// without a case it shows the design's sample.
const SPEC = ${literal(spec)};
/** The widget's Title setting names the list (case summary and stages keep their own header text). */
const TITLED = ${literal(!['casesummary', 'stages'].includes(node.kind))};

interface ${key}Props {
  title?: string;
  getPConnect?: typeof GetPConnect;
}

function ${key}({ title = ${literal(label)}, getPConnect }: ${key}Props) {
  return (
    <section aria-label={title}>
      <CaseLive spec={TITLED ? { ...SPEC, text: title } : SPEC} getPConnect={getPConnect} />
    </section>
  );
}

${configuredExport(key)}
`;
  return {
    componentKey: key, type: 'Widget', subtype: ['PAGE', 'CASE'],
    files: {
      'index.tsx': index,
      'config.json': JSON.stringify(config, null, 2),
      'StudioCaseLive.tsx': STUDIO_CASE_LIVE_TSX,
      'mock.ts': mockFile({ title: label }, {}),
      'demo.stories.tsx': storiesFile(key, 'Widget', label, config),
      'demo.test.tsx': testFile(key, 'Widget', label, undefined, undefined, true),
      'Docs.mdx': docsFile(key, 'Widget', ['PAGE', 'CASE'], label, [
        'Shows the open case live: place it on the case page (Full Page View → a tab region, or Utilities) in App Studio.',
        'It reads and changes the case as the signed-in user through Pega\'s own rest client; Pega decides what that person may do.',
        'On a landing page (no open case) it shows the design\'s sample.',
      ]),
      'create-nonce.ts': nonce,
      'icon.svg': ICON,
    },
  };
}

/** Builds the DX component package for the selected node ids. */
/** The name parts of the Field component a Pega fields template publishes for a field Pega has no control for: library
 * "Fields", named after the template and the field (Studio_Forms_RecipeForm → Studio_Fields_RecipeFormRating). */
export function displayAsOptions(templateKey: string, label: string, node: StudioNode): DxOptions {
  const [organization, , name] = templateKey.split('_');
  const title = (node.text || node.name || 'Field').trim();
  return { organization, library: 'Fields', name: `${name}${pascal(title, 'Field')}`, label: `${title} (${label})` };
}
export const displayAsKey = (templateKey: string, node: StudioNode) => dxKey(displayAsOptions(templateKey, '', node));

export function exportDxComponent(design: Design, colors: Record<string, string>, ids: readonly string[], options: DxOptions): DxPackage {
  const pkg = withWidth(exportDxComponentRaw(design, colors, ids, options), dxSelection(design, ids));
  return { ...pkg, files: withShadowStyles(pkg.files) };
}

/** Fields Pega would not draw at full form width by itself (it already does for paragraphs, radio buttons, Booleans,
 * attachments and field groups): they declare it, as Pega's templates-for-views guidance asks. */
export const formWidthKinds: ReadonlySet<Kind> = new Set<Kind>(['richtext', 'signature', 'location', 'ranking', 'range', 'tags', 'multiselect', 'checkboxgroup']);
/** Widgets that need the whole container (tables, boards, charts, lists). */
export const containerWidthKinds: ReadonlySet<Kind> = new Set<Kind>(['datatable', 'table', 'kanban', 'calendar', 'chart', 'timeline', 'list', 'carousel', 'map', 'tree']);
/** Width declared to Pega in config.json's defaultConfig: isFormWidth (Fields of wide kinds) and isContainerWidth
 * (widgets holding a table-like part). Views and templates take the container width by themselves. */
export function withWidth(pkg: DxPackage, nodes: readonly StudioNode[]): DxPackage {
  const raw = pkg.files['config.json'];
  if (!raw) return pkg;
  const config = JSON.parse(raw);
  const kinds = nodes.flatMap(node => flatten(node).map(item => item.kind));
  const flag = pkg.type === 'Field' ? (formWidthKinds.has(nodes[0]?.kind) ? 'isFormWidth' : '')
    : pkg.type === 'Widget' && kinds.some(kind => containerWidthKinds.has(kind)) ? 'isContainerWidth' : '';
  if (!flag) return pkg;
  config.defaultConfig = { ...(config.defaultConfig ?? {}), [flag]: true };
  return { ...pkg, files: { ...pkg.files, 'config.json': JSON.stringify(config, null, 2) } };
}
function exportDxComponentRaw(design: Design, colors: Record<string, string>, ids: readonly string[], options: DxOptions): DxPackage {
  const nodes = dxSelection(design, ids);
  if (!nodes.length) throw new Error('Select a component or group to export.');
  const key = dxKey(options);
  const own = ownFieldOf(design, nodes);
  if (own) return ownFieldPackage(design, colors, own, key, options);
  const { type, live } = dxDecision(nodes);
  if (type === 'Field') return fieldPackage(design, colors, nodes[0], key, options);
  if (live && caseNodeOf(nodes)) return casePackage(design, caseNodeOf(nodes)!, key, options);
  if (live) return dataPackage(design, colors, liveNodeOf(nodes)!, key, options);
  const sub = selectionDesign(design, nodes);
  sub.name = options.label.trim() || sub.name;
  return type === 'Template' ? templatePackage(colors, sub, key, options) : widgetPackage(design, colors, sub, key, options);
}

/** A Read-only display (view Template subtype DETAILS): the FORM generator with its read-only flags forced, so every
 * field shows its case value (label beside it), nothing is written and no submit checks are added. Its demo test checks
 * exactly that against the mock. Placement in a Details view is not yet verified on a live Pega server. */
function detailsPackage(colors: Record<string, string>, sub: Design, key: string, options: DxOptions): DxPackage {
  const [organization, library, name] = key.split('_');
  const label = options.label.trim() || sub.name;
  const generated = exportFormTemplate(sub, colors, { organization, library, name, label, columns: 1, details: true, look: options.look });
  const config = JSON.parse(generated['config.json']);
  config.allowedApplications = [];
  const fields: Array<{ nodeId: string; properties: Record<string, string> }> = JSON.parse(generated['FIELDS.json'] ?? '[]');
  const configProps: Record<string, unknown> = {};
  const stateProps: Record<string, string> = {};
  for (const [prop, value] of Object.entries(config.defaultConfig ?? {})) {
    if (typeof value === 'string' && value.startsWith('@P ')) stateProps[prop] = value.slice(3).trim();
    else configProps[prop] = value;
  }
  // Mocked case values: what Pega resolves each field's property setting to.
  let expectValue = '';
  for (const field of fields) {
    const node = findNode(sub.root, field.nodeId);
    if (!node) continue;
    const choice = firstChoiceValue(node.detail);
    const value = ['checkbox', 'switch'].includes(node.kind) ? true : ['slider', 'rating', 'range'].includes(node.kind) ? withinScale(node.value, scaleOf(node))
      : ['select', 'radio', 'togglegroup'].includes(node.kind) ? choice : node.kind === 'date' ? '2026-01-31' : `Case value ${nodeHash(node.id).slice(0, 6)}`;
    configProps[field.properties.value] = value;
    if (field.properties.upperValue) configProps[field.properties.upperValue] = withinScale(Number(node.options.high ?? 75), scaleOf(node));
    if (!expectValue && typeof value === 'string' && value && !['select', 'radio', 'togglegroup'].includes(node.kind)) expectValue = value;
  }
  const first = flatten(sub.root).find(node => embeddedFieldKinds.has(node.kind));
  const story = `Base${name}`;
  const test = `import { fireEvent, render, screen } from '@testing-library/react';
import { composeStories } from '@storybook/react';
import * as DemoStories from './demo.stories';
import { updates } from './mock';

const { ${story} } = composeStories(DemoStories);
// Pega's form APIs, watched: a read-only display must never register fields or validators.
const calls: string[] = [];
const watch = (name: string) => (..._args: unknown[]) => { calls.push(name); };
(globalThis as unknown as { PCore: unknown }).PCore = {
  getContextTreeManager: () => ({ addFieldNode: watch('addFieldNode'), removeFieldNode: watch('removeFieldNode'), isFieldExists: () => false }),
  getFormUtils: () => ({ setCustomValidator: watch('setCustomValidator') }),
  getMessageManager: () => ({ addMessages: watch('addMessages'), clearMessages: () => {} }),
  getStore: () => ({ subscribe: () => () => {} })
};

test('shows the case values read-only, as designed in Formfetti', async () => {
  render(<${story} />);
  expect((await screen.findAllByText(${literal(first ? titleOf(first) : label)}, { exact: false })).length).toBeGreaterThan(0);
${expectValue ? `  expect((await screen.findAllByText(${literal(expectValue)}, { exact: false })).length).toBeGreaterThan(0);
` : ''}});

test('never writes to the case or adds checks to the Pega form', async () => {
  render(<${story} />);
  await screen.findAllByText(${literal(first ? titleOf(first) : label)}, { exact: false });
  for (const control of [...screen.queryAllByRole('textbox'), ...screen.queryAllByRole('spinbutton'), ...screen.queryAllByRole('combobox')]) {
    fireEvent.change(control, { target: { value: 'Typed' } });
    fireEvent.blur(control);
  }
  for (const box of [...screen.queryAllByRole('checkbox'), ...screen.queryAllByRole('switch')]) fireEvent.click(box);
  expect(updates).toEqual([]);
  expect(calls).toEqual([]);
});
`;
  const { 'SETUP.txt': setup = '', ...files } = generated;
  return {
    componentKey: key, type: 'Template', subtype: 'DETAILS',
    files: {
      ...files,
      'config.json': JSON.stringify(config, null, 2),
      'mock.ts': mockFile(configProps, stateProps),
      'demo.stories.tsx': storiesFile(key, 'Template', label, config),
      'demo.test.tsx': test,
      'Docs.mdx': docsFile(key, 'Template', 'DETAILS', label, [
        'Choose it as the template of a Details view (read-only case data, for example on the case page).',
        'Read-only: every field shows the value of its case property; nothing is entered or saved.',
        'Placement in a Details view is not yet verified on a live Pega server.',
        ...setup.split('\n').filter(Boolean).slice(1),
      ]),
      'SETUP.txt': setup,
    },
  };
}

/** An Editable widget (experimental): the design's layout in a PAGE/CASE Widget whose fields save to the open case
 * through Pega's Edit details action (pega-edit-widget.ts). Not yet verified on a live Pega server. */
function editWidgetPackage(colors: Record<string, string>, sub: Design, key: string, options: DxOptions): DxPackage {
  const label = options.label.trim() || sub.name;
  const built = editWidgetFiles(sub, colors, key, label);
  return {
    componentKey: key, type: 'Widget', subtype: ['PAGE', 'CASE'],
    files: {
      ...built.files,
      'demo.stories.tsx': storiesFile(key, 'Widget', label, JSON.parse(built.files['config.json'] ?? '{}')),
      'Docs.mdx': docsFile(key, 'Widget', ['PAGE', 'CASE'], label, [
        EDIT_WIDGET_EXPERIMENTAL,
        'Shows the design with its fields filled from the open case; Save sends only the changed values through the case type\'s Edit details action (pyUpdateCaseDetails), with the case\'s eTag (If-Match), so Pega validates the change and refuses it when someone else changed or locked the case.',
        'Only fields in the case type\'s Edit details view can be saved; the others show read-only with the reason. Attachments, signatures, lists of choices, references, rich text, conversations and your own React components cannot be saved from a widget.',
        'It works only on an open case (CASE context). On a landing page it shows a note instead.',
        'Requests go through Pega\'s own rest client (PCore.getRestClient), which signs them; the widget never handles a token.',
      ]),
      'icon.svg': ICON,
      'SETUP.txt': [
        'Editable widget (experimental): a widget that edits the open case through its Edit details action.',
        EDIT_WIDGET_EXPERIMENTAL,
        'Add the fields you want to edit to the case type\'s Edit details view (Other views → Edit) in App Studio; other fields show read-only.',
        'This package does not create case properties, views or actions automatically.',
      ].join('\n'),
    },
  };
}

/** Builds the package for one explicit kind (Also publish as…). exportDxComponent keeps choosing the kind itself.
 * field: one field; form: editable FORM; static-form: a FORM template without fields (the screen as designed);
 * details: Read-only display; widget: static PAGE/CASE widget; edit-widget: Editable widget (experimental). */
export function exportDxTarget(target: DxTarget, design: Design, colors: Record<string, string>, ids: readonly string[], options: DxOptions): DxPackage {
  const pkg = withWidth(exportDxTargetRaw(target, design, colors, ids, options), dxSelection(design, ids));
  return { ...pkg, files: withShadowStyles(pkg.files) };
}
function exportDxTargetRaw(target: DxTarget, design: Design, colors: Record<string, string>, ids: readonly string[], options: DxOptions): DxPackage {
  const nodes = dxSelection(design, ids);
  if (!nodes.length) throw new Error('Select a component or group to export.');
  const key = dxKey(options);
  const fields = nodes.some(node => flatten(node).some(item => embeddedFieldKinds.has(item.kind)));
  if (target === 'field') {
    if (nodes.length !== 1 || !dxFieldKinds.has(nodes[0].kind)) throw new Error('Only a single form field publishes as a Field.');
    return fieldPackage(design, colors, nodes[0], key, options);
  }
  if ((target === 'form' || target === 'details' || target === 'edit-widget') && !fields) throw new Error('A form template, read-only display or editable widget needs at least one field.');
  if ((target === 'static-form' || target === 'widget') && fields) throw new Error('This content has fields: publish it as a form template, a read-only display or an editable widget.');
  const sub = selectionDesign(design, nodes);
  sub.name = options.label.trim() || sub.name;
  if (target === 'details') return detailsPackage(colors, sub, key, options);
  if (target === 'edit-widget') return editWidgetPackage(colors, sub, key, options);
  if (target === 'widget') return widgetPackage(design, colors, sub, key, options);
  return templatePackage(colors, sub, key, options);
}

/** The subtype a Display-as companion Field is published with: a choice control (chips, radios, dropdown) shown for a plain
 *  Text property is a Text Field, else Pega would not offer it under Display as for that property (seen live on 26.1,
 *  2026-11-19: Meal category, a Text property, did not list the chips). A property with Pega choices stays Picklist. */
export function companionSubtype(node: Pick<StudioNode, 'kind' | 'options'>, property?: { type: string; options: string[] }): string | undefined {
  if (!property || !['togglegroup', 'select', 'radio'].includes(node.kind)) return undefined;
  if (property.options.length) return 'Picklist';
  return /^text\b|text \(single line\)|^identifier/i.test(property.type) ? 'Text' : undefined;
}
