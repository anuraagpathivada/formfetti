/**
 * Components the studio publishes into Pega, generated from representative designs. Shared by verify:dx (bundles and
 * demo-tests `verifyPackages`) and lint:dx (lints `lintPackages` with Pega's starter ESLint config, the step Pega's own
 * publish runs before it bundles; any error or warning stops it).
 */
import { createDesign, createNode, exportFormTemplate, flatten, insertNode, isContainer, kinds, templateKey } from '../src/studio.ts';
import type { Design, Kind, StudioNode, TemplateOptions } from '../src/studio.ts';
import { bindableKinds, defaultSource } from '../src/data-source.ts';
import { boundDisplayKinds } from '../src/pega-bound-display.ts';
import { displayAsOptions, dxFieldKinds, exportDxComponent, exportDxTarget, withStandardFiles } from '../src/pega-dx.ts';
import type { DxTarget } from '../src/pega-dx.ts';
import { exportBoundComponents } from '../src/pega-components.ts';
import { displayAsFieldNodes, embeddedFieldKinds } from '../src/pega-fields.ts';
import { CUSTOM_FORMAT, parseCustom } from '../src/custom-components.ts';
import { lintPackage } from '../src/pega-lint.ts';
import { resolveTheme, themes } from '../src/themes.ts';
import { fileURLToPath } from 'node:url';
import { readComponentFolder } from './component-folder.ts';

export interface Sample { componentKey: string; type: string; files: Record<string, string> }

const options = (name: string) => ({ organization: 'StudioVerify', library: 'Dx', name, label: name });

/** The packages verify:dx bundles with DXCB and whose demo tests it runs. */
export function verifyPackages(): Sample[] {
  const app = createDesign('application');
  const dashboard = createDesign('dashboard');
  // Style, gradients and interaction on every component, so the bundler type-checks the generated markup for them too.
  app.theme.style = { ...app.theme.style!, motion: 'expressive', surface: 'glass', backdrop: 'mesh', gradientButtons: true, gradientAccent: true, inputStyle: 'filled', buttonShape: 'pill', font: 'inter', headingFont: 'playfair-display' };
  // Tooltips plain, with quotes, with ' & { } < >, and with an entity: Pega's lint refuses braces around a string that
  // does not need them (react/jsx-curly-brace-presence, live 2026-12-23); only quotes and entities need them.
  for (const [index, item] of flatten(app.root).slice(1).entries()) {
    item.interaction = { hover: 'lift', enter: 'rise', hide: ['mobile'], sticky: item.kind === 'card', tooltip: [`${item.kind} tip`, `${item.kind} "tip"`, `${item.kind}'s tip & {more} <here>`, `${item.kind} &amp; tip`][index % 4], attention: index % 3 ? '' : 'pulse' };
    if (item.kind === 'card' || item.kind === 'alert' || item.kind === 'metric') item.gradient = '#c2410c,#be185d,135';
  }
  const nodes = flatten(app.root);
  const card = nodes.find(item => item.kind === 'card' && flatten(item).some(child => child.kind === 'input'))!;
  const metrics = flatten(dashboard.root).filter(item => item.kind === 'card').slice(0, 2);
  // Data binding: a bound table inside the FORM (embedded live component) and a bound chart as its own live widget.
  const table = { ...createNode('datatable'), source: { ...defaultSource('datatable'), dataPage: 'D_pyMyWorkList', fields: ['CaseID', 'Customer', 'Status'], labels: ['Case', 'Customer', 'Status'], action: 'action' as const, actionName: 'pyUpdateCaseDetails', select: 'multi' as const, bulk: { label: 'Close selected', kind: 'stage' as const, id: 'ALT3', keyField: 'pxRefObjectKey' } } };
  const boundApp = { ...app, root: insertNode(app.root, card.id, table) };
  // A conversation (form asked one question at a time, attachments included) as its own FORM template; its questions
  // keep their rules (shown when, value check) and Submit checks, and "Label|value" choices save the value.
  const chat = { ...createNode('conversation'), children: [
    { ...createNode('input'), text: 'Recipe title', property: 'RecipeTitle', required: true, rules: { visible: { match: 'all' as const, when: [{ property: 'Archived', op: 'unchecked' as const }] }, check: { minLength: 3 } } },
    { ...createNode('select'), text: 'Cuisine', property: 'CuisineType', detail: 'Italian|ITA\nThai|THA' },
    { ...createNode('checkbox'), text: 'Oven needed', property: 'OvenRequired' },
    { ...createNode('fileupload'), text: 'Photo' },
  ] };
  const chatApp = { ...app, root: insertNode(app.root, app.root.id, chat) };
  // Dynamic components (timer and ranking bound to properties, countdown, signature) as their own FORM template.
  const live = { ...createNode('card'), children: [
    // Rules (StudioRule + rules.ts): Notes hidden once Archived is ticked, required after a minute, read-only when locked.
    { ...createNode('input'), text: 'Notes', property: 'Notes', rules: { visible: { match: 'all', when: [{ property: 'Archived', op: 'unchecked' }] }, required: { match: 'all', when: [{ property: 'HandlingSeconds', op: 'gt', value: '60' }] }, readOnly: { match: 'any', when: [{ property: 'Locked', op: 'checked' }] }, check: { minLength: 3, message: 'Say a bit more.' } } },
    { ...createNode('timer'), property: 'HandlingSeconds' }, { ...createNode('countdown') }, { ...createNode('signature') }, { ...createNode('ranking'), property: 'Priorities' },
  ] } as StudioNode;
  const liveApp = { ...app, root: insertNode(app.root, app.root.id, live) };
  // Your own components: a template and a React component (approved), bound to properties, in one FORM template.
  const tile = { ...parseCustom({ format: CUSTOM_FORMAT, name: 'Score tile', markup: '<div style="color: {{tone}}"><strong>{{score}}</strong> <span>{{label}}</span></div>', settings: [{ key: 'score', label: 'Score', type: 'property', default: 'Score' }, { key: 'label', label: 'Label', type: 'text', default: 'points' }, { key: 'tone', label: 'Tone', type: 'colour', default: 'primary' }] }), status: 'approved' as const };
  const counter = { ...parseCustom({ format: CUSTOM_FORMAT, name: 'Counter', kind: 'react', settings: [{ key: 'label', label: 'Label', type: 'text', default: 'Votes' }, { key: 'votes', label: 'Votes', type: 'property', default: 'Votes' }], code: `import * as React from 'react';
import styled from 'styled-components';
import type { StudioComponentProps } from './studio-component';

const Box = styled.div\`display: grid; gap: 8px; color: var(--studio-foreground); p { margin: 0; }\`;

export default function Component({ settings, value, set }: StudioComponentProps) {
  const [count, setCount] = React.useState(Number(value) || 0);
  React.useEffect(() => { setCount(Number(value) || 0); }, [value]);
  return <Box><p>{String(settings.label)}</p>
    <button type="button" onClick={() => { setCount(count + 1); set?.(count + 1); }}>Counted {count}</button></Box>;
}` }), status: 'approved' as const };
  const own = { ...createNode('card'), children: [
    // A field makes the group an editable FORM template (else it exports as a static widget snapshot).
    { ...createNode('input'), text: 'Recipe title', property: 'RecipeTitle' },
    // Drawn as designed in Pega (frame sized to content), and an attachment area that uploads to the case.
    createNode('carousel'), { ...createNode('fileupload'), text: 'Recipe photos', property: '' },
    { ...createNode('custom'), custom: { id: tile.id, values: { score: 'RecipeScore' } } },
    { ...createNode('custom'), custom: { id: counter.id, values: { votes: 'TastingVotes' } } },
  ] } as StudioNode;
  const ownApp = { ...app, custom: { [tile.id]: tile, [counter.id]: counter }, root: insertNode(app.root, app.root.id, own) } as Design;
  const boundDisplays = { ...createNode('card'), children: [
    { ...createNode('input'), text: 'Notes', property: 'Notes' },
    { ...createNode('hero'), text: 'Hello {.RecipeTitle}', property: 'PhotoURL' }, { ...createNode('video'), property: 'VideoURL' },
    { ...createNode('avatar'), property: 'Owner', options: { ...createNode('avatar').options, photoProperty: 'PhotoURL' } },
    { ...createNode('alert'), property: 'Status', options: { ...createNode('alert').options, tones: 'Approved=success, Rejected=urgent' } },
  ] } as StudioNode;
  const boundDisplaysApp = { ...app, root: insertNode(app.root, app.root.id, boundDisplays) };
  const amount = { ...createNode('input'), text: 'Amount', property: 'Amount', options: { type: 'currency' } };
  const amountApp = { ...app, root: insertNode(app.root, app.root.id, amount) };
  const chart = { ...createNode('chart'), source: { ...defaultSource('chart'), dataPage: 'D_CasesByMonth', fields: ['Month', 'Count'] } };
  const chartDesign = { ...dashboard, root: insertNode(dashboard.root, dashboard.root.id, chart) };
  // A Read-only display (Template DETAILS): a text field, a picklist and a static component, with a "shown when" rule.
  const shown = { ...createNode('card'), children: [
    { ...createNode('input'), text: 'Recipe title', property: 'RecipeTitle', rules: { visible: { match: 'all', when: [{ property: 'Archived', op: 'unchecked' }] }, check: { minLength: 3 } } },
    { ...createNode('select'), text: 'Cuisine', property: 'CuisineType', detail: 'Italian\nThai' },
    createNode('metric'),
  ] } as StudioNode;
  const shownApp = { ...app, root: insertNode(app.root, app.root.id, shown) };
  // An Editable widget (experimental): two columns with a text field (in the mocked Edit details view, saved), a picklist
  // (not in the view: read-only with the reason), an attachment area (cannot be saved from a widget) and a rule.
  const editable = { ...createNode('card'), children: [
    { ...createNode('row'), columns: 2, children: [
      { ...createNode('input'), text: 'Recipe title', property: 'RecipeTitle', rules: { required: { match: 'all', when: [{ property: 'Archived', op: 'unchecked' }] }, check: { minLength: 3 } } },
      { ...createNode('select'), text: 'Cuisine', property: 'CuisineType', detail: 'Italian\nThai' },
    ] },
    { ...createNode('fileupload'), text: 'Recipe photos', property: 'RecipePhotos' },
    createNode('metric'),
  ] } as StudioNode;
  const editableApp = { ...app, root: insertNode(app.root, app.root.id, editable) };
  // The same widget with no field check (live core attempt 5, 2026-12-19: L8's Rel1218DxForm widget declared valueOf
  // without using it and Pega's lint stopped the publish): two plain text fields, no rule.
  const plain = { ...createNode('card'), children: [
    { ...createNode('input'), text: 'Recipe title', property: 'RecipeTitle' },
    { ...createNode('input'), text: 'Recipe notes', property: 'RecipeNotes' },
  ] } as StudioNode;
  const plainApp = { ...app, root: insertNode(app.root, app.root.id, plain) };
  // Pega case widgets live on the open case (runtime/StudioCaseLive.tsx): all of them in a form, and one on its own.
  const caseKinds = ['casesummary', 'details', 'stages', 'todo', 'pulse', 'attachments', 'relatedcases', 'stakeholders', 'casehierarchy'] as const;
  const caseCard = { ...createNode('card'), children: [{ ...createNode('input'), text: 'Recipe title', property: 'RecipeTitle' }, ...caseKinds.map(kind => createNode(kind))] } as StudioNode;
  const caseApp = { ...app, root: insertNode(app.root, app.root.id, caseCard) };
  const files = createNode('attachments');
  const filesApp = { ...dashboard, root: insertNode(dashboard.root, dashboard.root.id, files) };
  // Interactive parts as real controls (runtime/StudioInteractive.tsx), with link / case action / open-case targets.
  const interactiveKinds = ['tabs', 'accordion', 'carousel', 'tree', 'popover', 'dialog', 'toast', 'lightbox', 'menubutton', 'button', 'link', 'quicklinks', 'video', 'search'] as const;
  const targets: Partial<Record<string, string>> = { button: 'case:{.RelatedCaseID}', link: 'https://design.pega.com/', menubutton: 'Edit | action:pyUpdateCaseDetails\nOpen | case:RC-44', quicklinks: 'Recipe | Open it | case:RC-44', dialog: 'Open it?\nOpen|Cancel\ncase:RC-44' };
  const clickCard = { ...createNode('card'), children: [{ ...createNode('input'), text: 'Recipe title', property: 'RecipeTitle' }, { ...createNode('text'), text: 'Recipe {.RecipeTitle} is ready' }, ...interactiveKinds.map(kind => ({ ...createNode(kind), ...(targets[kind] ? { detail: targets[kind] } : {}), ...(kind === 'button' ? { text: 'Open {.RelatedName}' } : {}) }))] } as StudioNode;
  // "When clicked" parts (StudioClick): a metric and a hero.
  clickCard.children.push({ ...createNode('metric'), text: '12', detail: 'Open cases', options: { target: 'case:{.RelatedCaseID}' } }, { ...createNode('hero'), options: { ...createNode('hero').options, target: 'action:pyUpdateCaseDetails' } });
  // The case's pictures and PDFs: in Pega's viewer, and in the page.
  clickCard.children.push({ ...createNode('lightbox'), text: 'Files', options: { from: 'attachments', files: 'pictures and PDFs', opens: 'in a window' } }, { ...createNode('lightbox'), text: 'Files here', options: { from: 'attachments', files: 'pictures and PDFs', opens: 'in the page' } });
  const clickApp = { ...app, root: insertNode(app.root, app.root.id, clickCard) };
  // Record layouts (runtime/StudioRecord.tsx): a recipe read by its key from the case, with "{.X}" text, a static metric, a
  // badge bound to a record property and a list reading the record ("@R"), and one card per photo row inside it.
  const photos = { ...createNode('card'), name: 'Photos', record: { dataPage: 'D_RecipePhotoList', mode: 'repeat' as const, parameters: '{"Recipe": "@R .pyGUID"}', limit: 5, sample: '{"Caption": "Front"}' }, children: [{ ...createNode('text'), text: 'Photo {.Caption} of {@P .RecipeTitle}' }] } as StudioNode;
  const recordCard = { ...createNode('card'), name: 'Recipe', children: [
    { ...createNode('input'), text: 'Recipe ID', property: 'RecipeID' },
    { ...createNode('column'), name: 'Recipe record', record: { dataPage: 'D_Recipe', mode: 'single' as const, parameters: '{"pyGUID": "@P .RecipeID"}', limit: 10, sample: '{"RecipeName": "Bean soup", "Calories": 320}' }, children: [
      { ...createNode('heading'), text: '{.RecipeName}' }, { ...createNode('metric'), text: '{.Calories}', detail: 'Calories' },
      { ...createNode('badge'), property: 'Status', text: 'Status' },
      { ...createNode('list'), source: { ...defaultSource('list'), dataPage: 'D_RecipeSteps', parameters: '{"Recipe": "@R .pyGUID"}', fields: ['Step', 'Minutes'] } },
      photos,
    ] },
  ] } as StudioNode;
  const recordApp = { ...app, root: insertNode(app.root, app.root.id, recordCard) };
  return [
    exportDxComponent(recordApp, {}, [recordCard.id], options('RecordForm')),
    exportDxComponent(recordApp, {}, [recordCard.id], { ...options('PegaRecordForm'), fieldsMode: 'pega' }),
    exportDxComponent(clickApp, {}, [clickCard.id], options('InteractiveForm')),
    exportDxComponent(caseApp, {}, [caseCard.id], options('CaseForm')),
    exportDxComponent(filesApp, {}, [files.id], options('CaseWidget')),
    exportDxComponent(app, {}, [nodes.find(item => item.kind === 'input')!.id], options('Field')),
    exportDxComponent(app, {}, [card.id], options('Form')),
    // Pega fields: the native fields are regions configured with Pega's gear; the rest is drawn by the template.
    exportDxComponent(app, {}, [card.id], { ...options('PegaForm'), fieldsMode: 'pega' }),
    // Pega fields with display parts bound to the case (embedded components with their own settings): an avatar with a
    // photo property once failed Pega's build only in this mode (live 2026-11-27).
    exportDxComponent(boundDisplaysApp, {}, [boundDisplays.id], { ...options('PegaBoundForm'), fieldsMode: 'pega' }),
    exportDxComponent(dashboard, {}, metrics.map(item => item.id), options('Widget')),
    exportDxComponent(boundApp, {}, [card.id], options('DataForm')),
    exportDxComponent(chartDesign, {}, [chart.id], options('DataWidget')),
    exportDxComponent(chatApp, {}, [chat.id], options('ChatForm')),
    exportDxComponent(liveApp, {}, [live.id], options('LiveForm')),
    // A typed Field (Pega's Currency component): published with the builder's Decimal-Currency subtype.
    exportDxComponent(amountApp, {}, [amount.id], options('AmountField')),
    exportDxComponent(ownApp, {}, [own.id], options('OwnForm')),
    exportDxTarget('details', shownApp, {}, [shown.id], options('Details')),
    exportDxTarget('edit-widget', editableApp, {}, [editable.id], options('EditWidget')),
    exportDxTarget('edit-widget', plainApp, {}, [plain.id], options('EditWidgetPlain')),
    // Readable by default: the design's own colours with Pega fields (the card switches with the portal's mode through
    // the generated studio-mode.ts) and a Field component on Pega's page (its text switches too).
    exportDxComponent(app, resolveTheme(app.theme), [card.id], { ...options('ReadableForm'), fieldsMode: 'pega', look: 'design' }),
    exportDxComponent(app, resolveTheme(app.theme), [nodes.find(item => item.kind === 'input')!.id], { ...options('ReadableField'), look: 'design' }),
  ];
}

const pascal = (text: string) => text.replace(/(^|[^A-Za-z0-9])([a-z])/g, (_, __, c: string) => c.toUpperCase()).replace(/[^A-Za-z0-9]/g, '');

/**
 * Every kind of component the studio publishes, for the lint check: the verify:dx packages, plus every component kind
 * in a form template in each publishing mode (with its companions: live data widgets with and without parameters
 * (DATASOURCE), range/slider Fields, timeline widgets, Display as Fields), each Also publish as… kind over all kinds, a
 * Field per field kind and a live widget per bindable kind.
 */
export function lintPackages(): Sample[] {
  const skip = new Set<Kind>(['region', 'spacer', 'divider']);
  const shown = kinds.filter(kind => !isContainer({ kind } as StudioNode) && !skip.has(kind) && kind !== 'custom');
  const design: Design = createDesign('application');
  design.name = 'Lint all components';
  design.theme.style = { ...design.theme.style!, motion: 'expressive', surface: 'glass', gradientButtons: true, font: 'inter', headingFont: 'playfair-display' };
  const prop = (kind: Kind) => `${pascal(kind)}Value`;
  const fieldNodes = shown.filter(kind => embeddedFieldKinds.has(kind)).map(kind => ({ ...createNode(kind), property: prop(kind), rules: kind === 'input' ? { visible: { match: 'any' as const, when: [{ property: 'Archived', op: 'unchecked' as const }, { match: 'all' as const, when: [{ property: 'Level', op: 'eq' as const, value: 'High' }] }] }, check: { minLength: 2, maxLength: 40 } } : undefined }));
  // Bound displays with their extra bindings (avatar photo, alert tones), parts bound to the case or a data page (ranking
  // items, breadcrumb hierarchy, stepper stages, lightbox attachments), plus stage progress and empty states that follow
  // a page list or the data page of a bound list below (src/pega-bound-display.ts).
  const extra: Partial<Record<Kind, Record<string, string>>> = { avatar: { photoProperty: 'PhotoURL' }, alert: { tones: 'Approved=success, Rejected=urgent' }, ranking: { dataPageName: 'D_pyMyWorkList', labelProperty: 'pxRefObjectInsName' }, breadcrumb: { from: 'hierarchy' }, stepper: { from: 'stages' }, lightbox: { from: 'attachments' } };
  const others = [...shown.filter(kind => !embeddedFieldKinds.has(kind)).map(kind => ({ ...createNode(kind), ...(kind === 'gauge' || boundDisplayKinds.has(kind) ? { property: kind === 'image' || kind === 'video' || kind === 'hero' ? 'PhotoURL' : 'Score' } : {}), options: { ...createNode(kind).options, ...extra[kind] } })),
    ...(['progress', 'progressring'] as const).map(kind => ({ ...createNode(kind), options: { ...createNode(kind).options, stageProgress: true } })),
    ...['.Orders', 'D_pyMyWorkList'].map(emptyWhen => ({ ...createNode('empty'), options: { ...createNode('empty').options, emptyWhen } })),
    // A chart whose values are case properties: drawn again at run time by chart-renderer.ts (src/chart.ts).
    ...(['donut', 'horizontal'] as const).map(type => ({ ...createNode('chart'), text: 'Repair cost breakdown', detail: 'Parts, {.PartsCost}\nLabour, {.LabourCost}\nExcess, 100', options: { ...createNode('chart').options, type } }))];
  const bound = bindableKinds.map((kind, index) => ({ ...createNode(kind), source: { ...defaultSource(kind), dataPage: 'D_pyMyWorkList', fields: ['pxRefObjectInsName', 'pyAssignmentStatus'], labels: ['Case', 'Status'], ...(index % 2 ? { parameters: '{"Status":"@P .pyStatusWork"}' } : {}) } }));
  const chat = { ...createNode('conversation'), children: [{ ...createNode('input'), text: 'Title', property: 'Title' }, { ...createNode('date'), text: 'Due', property: 'Due' }] };
  // Date-time and time fields carry their own conversion helpers (P10): linted too.
  const dateTimes = (['datetime', 'time'] as const).map(type => ({ ...createNode('date'), text: `When ${type}`, property: `When${pascal(type)}`, options: { ...createNode('date').options, type } }));
  const fieldsCard = { ...createNode('card'), name: 'Fields', children: [...fieldNodes, ...dateTimes, { ...createNode('row'), columns: 2, children: [{ ...createNode('input'), property: 'Left' }, { ...createNode('select'), property: 'Right', detail: 'A\nB' }] }] };
  const othersCard = { ...createNode('card'), name: 'Others', children: others };
  // One embedded page over two cards: the second is left out when Pega draws the page's form in the first (studio-export.ts unlessInForm).
  const pages = ['Location', 'PoliceNumber'].map(name => ({ ...createNode('card'), name, children: [{ ...createNode('heading'), text: name }, { ...createNode('input'), text: name, property: `IncidentDetails.${name}` }] }));
  // A section that starts closed (runtime/StudioFold.tsx).
  const closed = { ...createNode('card'), name: 'Closed', options: { ...createNode('card').options, startsClosed: true }, children: [{ ...createNode('heading'), text: 'Driver' }, { ...createNode('input'), text: 'Driver name', property: 'DriverName', required: true }] };
  const free = { ...createNode('free'), children: [{ ...createNode('input'), property: 'FreeText', x: 0, y: 0, w: 320 }, { ...createNode('metric'), x: 340, y: 0, w: 320 }] };
  design.root = { ...createNode('column'), children: [fieldsCard, othersCard, { ...createNode('card'), name: 'Live', children: bound }, ...pages, closed, chat, free] as StudioNode[] };
  const out: Sample[] = [...verifyPackages()];
  const form = (mode: TemplateOptions['mode'], name: string) => {
    const opts: TemplateOptions = { organization: 'StudioLint', library: 'Forms', name, label: name, columns: 2, mode };
    const key = templateKey(opts);
    const companions = mode === 'snapshot' ? [] : exportBoundComponents(design, {}, opts);
    // The same Display-as Field nodes PublishTemplate publishes (src/pega-fields.ts displayAsFieldNodes).
    const displayAs = mode === 'pega' ? displayAsFieldNodes(design).map(node => exportDxComponent(design, {}, [node.id], displayAsOptions(key, name, node))) : [];
    // As Publish to Pega sends them: with Pega's standard demo files (withStandardFiles).
    return [...companions.map(c => ({ ...withStandardFiles(c), type: c.files['config.json'] ? JSON.parse(c.files['config.json']).type : 'Widget' })), ...displayAs, withStandardFiles({ componentKey: key, type: 'Template', files: exportFormTemplate(design, {}, opts) })];
  };
  out.push(...form('editable', 'AllEditable'), ...form('pega', 'AllPega'), ...form('snapshot', 'AllSnapshot'));
  // Follow the app's theme (src/app-theme.ts): the same templates without their own palette, colours from Pega's theme.
  for (const mode of ['pega', 'editable', 'snapshot'] as const) {
    const opts: TemplateOptions = { organization: 'StudioLint', library: 'Themed', name: `All${pascal(mode)}`, label: mode, columns: 2, mode, look: 'theme' };
    out.push(withStandardFiles({ componentKey: templateKey(opts), type: 'Template', files: exportFormTemplate(design, {}, opts) }));
  }
  // The system font has no font stack of its own (seen live: it once broke the themed styles).
  const systemFont: Design = { ...design, theme: { ...design.theme, style: { ...design.theme.style!, font: 'system', headingFont: 'body' } } };
  const systemOpts: TemplateOptions = { organization: 'StudioLint', library: 'Themed', name: 'SystemFont', label: 'System font', columns: 2, mode: 'pega', look: 'theme' };
  out.push(withStandardFiles({ componentKey: templateKey(systemOpts), type: 'Template', files: exportFormTemplate(systemFont, {}, systemOpts) }));
  const target = (t: DxTarget, ids: string[], name: string) => exportDxTarget(t, design, {}, ids, { organization: 'StudioLint', library: 'Targets', name, label: name });
  out.push(
    target('details', [fieldsCard.id, othersCard.id], 'AllDetails'),
    target('edit-widget', [fieldsCard.id, othersCard.id], 'AllEditWidget'),
    target('form', [fieldsCard.id], 'FieldsForm'),
    target('static-form', [othersCard.id], 'OthersStaticForm'),
    target('widget', [othersCard.id], 'OthersWidget'),
  );
  for (const node of fieldNodes.filter(item => dxFieldKinds.has(item.kind))) out.push(target('field', [node.id], `${pascal(node.kind)}Field`));
  bound.forEach((node, index) => out.push(exportDxComponent(design, {}, [node.id], { organization: 'StudioLint', library: 'Live', name: `${pascal(node.kind)}${index % 2 ? 'Params' : 'Native'}`, label: node.kind })));
  // The examples of the component format (components/guide.md) people copy.
  ['fact-tile', 'payment-progress', 'severity-scale'].forEach((name, at) => {
    const { pkg, problems } = readComponentFolder(fileURLToPath(new URL(`../components/examples/${name}`, import.meta.url)));
    if (!pkg) throw new Error(`components/examples/${name}: ${problems.join(' ')}`);
    out.push({ type: 'Template', ...lintPackage(pkg, themes[0].colors, `Example${at + 1}`) });
  });
  return out;
}

/**
 * One component per requirement in src/pega-requirements.ts, each using what it needs from a newer Pega patch: a
 * Field and a FORM template with a barcode / QR scan field (Pega's Scanner, Infinity 26.1.1+). verify:patches checks
 * that each builds on the patches that meet the requirement and is refused on older ones.
 */
export function requirementPackages(): Array<Sample & { requirement: string }> {
  const app = createDesign('application');
  const scan = { ...createNode('input'), text: 'Parcel code', property: 'ParcelCode', options: { type: 'scan' } };
  const card = flatten(app.root).find(item => item.kind === 'card' && flatten(item).some(child => child.kind === 'input'))!;
  const withScan = { ...app, root: insertNode(app.root, card.id, scan) };
  const voice = { ...createNode('textarea'), text: 'Inspection notes', property: 'InspectionNotes', options: { voice: true } };
  const withVoice = { ...app, root: insertNode(app.root, card.id, voice) };
  const rewrite = { ...createNode('textarea'), text: 'What happened', property: 'Description', options: { voice: true, rewrite: true } };
  const withRewrite = { ...app, root: insertNode(app.root, card.id, rewrite) };
  // Pega's 26.1 pieces, each in a form template (the gate refuses them before their patch).
  const piece = (kind: 'inlineedit' | 'classification' | 'relatedcontent' | 'casepreview', options: Record<string, unknown> = {}, fields: Partial<StudioNode> = {}) => {
    const node = { ...createNode(kind), ...fields, options: { ...createNode(kind).options, ...options } };
    return { ...app, root: insertNode(app.root, card.id, node as StudioNode) };
  };
  return [
    { requirement: 'inlineedit', ...exportDxComponent(piece('inlineedit'), {}, [card.id], options('InlineEditForm')) },
    { requirement: 'classification', ...exportDxComponent(piece('classification'), {}, [card.id], options('MarkingForm')) },
    // Bound to a case property: its value setting is typed string | number | boolean by the template (a bound marking
    // failed Pega's build before it accepted that, live 2026-11-28).
    { requirement: 'classification', ...exportDxComponent(piece('classification', {}, { property: 'ContentConfirmed' }), {}, [card.id], options('MarkingBoundForm')) },
    { requirement: 'relatedcontent', ...exportDxComponent(piece('relatedcontent'), {}, [card.id], options('RelatedForm')) },
    { requirement: 'previewpanel', ...exportDxComponent(piece('casepreview', { panel: true }), {}, [card.id], options('PreviewForm')) },
    { requirement: 'voice', ...exportDxComponent(withVoice, {}, [voice.id], options('VoiceField')) },
    { requirement: 'voice', ...exportDxComponent(withVoice, {}, [card.id], options('VoiceForm')) },
    { requirement: 'rewrite', ...exportDxComponent(withRewrite, {}, [rewrite.id], options('RewriteField')) },
    { requirement: 'rewrite', ...exportDxComponent(withRewrite, {}, [card.id], options('RewriteForm')) },
    { requirement: 'scanner', ...exportDxComponent(withScan, {}, [scan.id], options('ScanField')) },
    { requirement: 'scanner', ...exportDxComponent(withScan, {}, [card.id], options('ScanForm')) },
  ];
}
