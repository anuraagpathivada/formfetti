import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDesign, createNode, flatten, kinds, isContainer, libraryOf } from './studio.ts';
import type { Design, StudioNode } from './studio.ts';
import { libraries, libraryKinds, librariesFor, mix, ramp, supports } from './libraries.ts';
import { exportReactApp, usedLibraries } from './react-export.ts';
import { defaultSource } from './data-source.ts';

function everyLibrary(): Design {
  const design = createDesign('blank');
  const children = libraries.map(library => ({ ...createNode('card'), name: library, children: kinds.filter(kind => !isContainer({ kind } as StudioNode) && kind !== 'region' && (library === 'shadcn' || supports(library, kind))).map(kind => ({ ...createNode(kind), library })) }));
  // Other libraries only for their own kinds: the rest fall back to shadcn, which the shadcn card already covers.
  return { ...design, root: { ...createNode('column'), children } };
}

test('library registry: support, fallbacks and colour ramps', () => {
  for (const library of libraries) assert.ok(supports(library, 'heading') || library === 'shadcn');
  assert.ok(supports('shadcn', 'kanban'));
  assert.ok(!supports('mui', 'kanban'));
  assert.deepEqual(librariesFor('input'), ['shadcn', 'pega', 'mui', 'antd', 'fluent', 'mantine', 'carbon', 'bootstrap']);
  assert.ok(libraryKinds.antd.has('rating'));
  assert.equal(mix('#000000', '#ffffff', 0.5), '#808080');
  const shades = ramp('#7c5cc4', 10, 6);
  assert.equal(shades.length, 10);
  assert.equal(shades[6], '#7c5cc4');
  assert.ok(shades.every(hex => /^#[0-9a-f]{6}$/.test(hex)));
});

test('react app export uses each library, aliases imports and themes every provider', () => {
  const design = everyLibrary();
  const files = exportReactApp(design);
  const view = files['src/StudioView.tsx'];
  const locals = [...view.matchAll(/^import \{ (.+) \} from '(.+)';$/gm)].flatMap(([, names]) => names.split(', ').map(name => name.split(' as ').pop()!));
  assert.equal(new Set(locals).size, locals.length, 'no duplicate imported identifiers');
  for (const module of ['@mui/material', 'antd', '@fluentui/react-components', '@mantine/core', '@carbon/react', 'react-bootstrap', '@/components/ui/button']) assert.match(view, new RegExp(`from '${module.replace(/[/@.]/g, '\\$&')}'`), module);
  assert.match(view, /<MuiTextField /);
  assert.match(view, /<AntdForm\.Item /);
  assert.match(view, /<CarbonTextInput /);
  assert.match(view, /<BsForm\.Control /);
  assert.ok(!view.includes('\u0000'), 'no unresolved child placeholders');
  const pkg = JSON.parse(files['package.json']);
  for (const dependency of ['@mui/material', 'antd', '@fluentui/react-components', '@mantine/core', '@carbon/react', 'react-bootstrap', 'react']) assert.ok(pkg.dependencies[dependency], dependency);
  const main = files['src/main.tsx'];
  for (const provider of ['ThemeProvider', 'ConfigProvider', 'FluentProvider', 'MantineProvider', '<Theme theme=']) assert.ok(main.includes(provider), provider);
  assert.match(main, /colorPrimary: '#27272a'/);
  // Review A9: the exported app never logs the values people type (personal data in the console).
  assert.ok(!/console\.(debug|log)/.test(main), 'no value logging in main.tsx');
  assert.match(main, /<StudioView \/>/);
  assert.ok(files['README.md'].includes('npm run ui:add'));
  assert.match(files['README.md'], /## Before real people use it[\s\S]*Keep access rules in Pega/);
});

test('react app export: shadcn-only designs stay lean and Pega maps to Material UI', () => {
  const design = createDesign('application');
  assert.deepEqual(usedLibraries(design), ['shadcn']);
  const files = exportReactApp(design);
  assert.ok(!JSON.parse(files['package.json']).dependencies['@mui/material']);
  const pega = { ...design, library: 'pega' as const };
  assert.ok(usedLibraries(pega).includes('mui'));
  assert.match(exportReactApp(pega)['src/StudioView.tsx'], /from '@mui\/material'/);
  // Kinds without an equivalent fall back to shadcn markup.
  const kanban = flatten(createDesign('worklist').root).find(node => node.kind === 'kanban')!;
  assert.equal(libraryOf({ ...design, library: 'mantine' }, kanban), 'shadcn');
});

test('awkward text in names and labels still produces code that compiles (quotes, newlines, U+2028, template syntax)', async () => {
  const ts = (await import('typescript')).default;
  const nasty = 'A "q" \'s\' `t` ${x} </script> {b} & \\   end';
  const base = everyLibrary();
  const withText = (node: StudioNode): StudioNode => ({ ...node, text: node.kind === 'table' ? `Col "1",Col 2\n"x",y` : nasty, name: nasty, children: node.children.map(withText) });
  const design: Design = { ...base, name: 'Line one\nINJECT();//   two', root: withText(base.root) };
  const parsed = (await import('./studio.ts')).parseDesign(structuredClone(design));
  assert.equal(parsed.name.includes('\n'), false, 'names lose line breaks on import');
  const syntaxErrors = (files: Record<string, string>) => Object.entries(files).filter(([file]) => /\.tsx?$/.test(file)).flatMap(([file, source]) =>
    (ts.transpileModule(source, { reportDiagnostics: true, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).diagnostics ?? []).map(item => `${file}: ${ts.flattenDiagnosticMessageText(item.messageText, '\n')}`));
  assert.deepEqual(syntaxErrors(exportReactApp(design)), []);
  const { exportDxComponent } = await import('./pega-dx.ts');
  const { exportFormTemplate } = await import('./studio.ts');
  const field = flatten(design.root).find(item => item.kind === 'input')!;
  const card = design.root.children[0];
  for (const files of [
    exportDxComponent(design, {}, [field.id], { organization: 'Org', library: 'Lib', name: 'Field', label: 'Field' }).files,
    exportDxComponent(design, {}, [card.id], { organization: 'Org', library: 'Lib', name: 'Form', label: 'Form' }).files,
    exportFormTemplate(design, {}, { organization: 'Org', library: 'Lib', name: 'Snap', label: 'Snap', mode: 'snapshot' } as never),
  ]) {
    assert.deepEqual(syntaxErrors(files), []);
    assert.ok(!Object.values(files).some(source => /^\s*INJECT\(\);/m.test(source)), 'a design name cannot add code');
  }
});

test('shadcn cards keep the designed padding and borders use the theme colour', () => {
  const design = createDesign('blank');
  const card = { ...createNode('card'), padding: 24, gap: 16, children: [createNode('input')] };
  design.root.children = [card];
  const files = exportReactApp(design);
  assert.match(files['src/StudioView.tsx'], /<Card className="flex flex-col" style=\{\{"padding":24,"gap":16[,}]/);
  assert.match(files['src/index.css'], /@layer base \{ \*, ::after, ::before, ::backdrop \{ border-color: var\(--border\)/);
});

test('the portal app styles only its own headings, not the designed screens', async () => {
  const { portalAppSource, PORTAL_CSS } = await import('./portal-export.ts');
  const app = portalAppSource({ name: 'X', caseTypeID: 'O-A-Work-X', stages: [] }, [], [], 'D_XList', 'X');
  assert.ok(!/<h[12]>/.test(app), 'portal headings carry a class');
  assert.ok(!/\.studio-app-main h[12]/.test(PORTAL_CSS), 'no element selectors that reach into screens');
});

test('an exported screen shows the case\'s current values: fields, a bound toggle group and a bound gauge', async () => {
  const { createDesign, createNode } = await import('./studio.ts');
  const { exportReactApp } = await import('./react-export.ts');
  const design = createDesign('blank');
  const meal = { ...createNode('togglegroup'), id: 'meal', text: 'Meal', detail: 'Breakfast\nLunch\nDinner', property: 'MealCategory' };
  const gauge = { ...createNode('gauge'), id: 'g', text: 'Completeness', property: 'OrganizationCompleteness' };
  design.root = { ...design.root, kind: 'column', children: [meal, gauge, { ...createNode('input'), id: 'name', property: 'RecipeOrganizationName' }] };
  const files = exportReactApp(design);
  const view = files['src/StudioView.tsx'];
  assert.match(view, /const read = \(property: string\)/);
  assert.match(view, /aria-pressed=\{read\("MealCategory"\) === "Dinner"\}/, 'the toggle group shows the case value');
  assert.doesNotMatch(view, /bg-primary text-primary-foreground shadow-sm"[^>]*aria-pressed="true"/, 'no first option preselected');
  assert.match(view, /gaugeMarkup\(\{ label: "Completeness", unit: [^,]*, value: read\("OrganizationCompleteness"\)/, 'the gauge reads the case value');
  assert.match(view, /value=\{String\(read\("RecipeOrganizationName"\) \?\? ''\)\}/);
  assert.ok(files['src/gauge.ts'], 'ships the gauge renderer');
});

test('exported app: fixed choices, Name | Text lines, stats, breadcrumbs and percents in every library (T0-5/6/7/8/10)', () => {
  for (const library of libraries) {
    const design = createDesign('blank');
    const part = (kind: Parameters<typeof createNode>[0], props: Partial<ReturnType<typeof createNode>> = {}) => ({ ...createNode(kind), library, ...props });
    design.root = { ...createNode('column'), children: [
      part('select', { text: 'Pick', property: 'Pick', detail: 'Easy|E\nHard|H' }),
      part('radio', { text: 'Choice', property: 'Choice', detail: 'Easy|E\nHard|H' }),
      part('togglegroup', { text: 'Level', property: 'Level', detail: 'Easy|E\nHard|H' }),
      part('tabs', { detail: 'First | One\nSecond | Two', text: 'Fallback' }),
      part('accordion', { detail: 'Sec one | Body one\nSec two | Body two', text: 'Fallback' }),
      part('progress', { text: 'Progress', value: 150 }),
      part('breadcrumb', { text: 'You are here', detail: 'Home\nHere' }),
      part('stat', { text: 'A very long KPI value that must not spill out of its column', detail: 'Total' }),
    ] };
    const view = exportReactApp(design)['src/StudioView.tsx'];
    assert.ok(!view.includes('Easy|E'), `${library}: fixed choices show labels only`);
    assert.match(view, /"Easy"/, library);
    if (library === 'antd' || library === 'mantine') assert.ok(view.includes('{"value":"E","label":"Easy"}'), `${library}: exact option value attribute`);
    else assert.ok(view.includes('value={"E"}'), `${library}: exact option value attribute`);
    assert.ok(!view.includes('First | One') && !view.includes('Sec one | Body one'), `${library}: Name | Text split`);
    assert.match(view, /First/, library);
    assert.match(view, /Sec one/, library);
    assert.ok(view.includes('"Body one"') && view.includes('"Body two"'), `${library}: accordion section bodies`);
    assert.ok(view.includes('"One"'), `${library}: first tab body`);
    assert.ok(view.includes('"Two"'), `${library}: second tab body`);
    assert.ok(!/value=\{?150|percent=\{150|now=\{150/.test(view), `${library}: percent clamped`);
    assert.match(view, /You are here/, `${library}: breadcrumb accessible label`);
    assert.ok(view.includes('truncate') && view.includes('title="A very long KPI value'), `${library}: stat truncates with a title`);
  }
});

test('exported breadcrumbs pass the label to the library\'s own nav (no nested nav); Mantine keeps its wrapper (T0-5)', () => {
  const viewFor = (library: typeof libraries[number]) => {
    const design = createDesign('blank');
    design.root = { ...createNode('column'), children: [{ ...createNode('breadcrumb'), library, text: 'You are here', detail: 'Home\nHere' }] };
    return exportReactApp(design)['src/StudioView.tsx'];
  };
  const antd = viewFor('antd');
  assert.match(antd, /<AntdBreadcrumb aria-label=\{"You are here"\}/);
  assert.ok(!/<nav[\s>]/.test(antd), 'antd Breadcrumb renders its own <nav>: no wrapper');
  const carbon = viewFor('carbon');
  assert.match(carbon, /<CarbonBreadcrumb aria-label=\{"You are here"\} noTrailingSlash>/);
  assert.ok(!/<nav[\s>]/.test(carbon), 'Carbon Breadcrumb renders its own <nav>: no wrapper');
  const bootstrap = viewFor('bootstrap');
  assert.match(bootstrap, /<BsBreadcrumb label=\{"You are here"\}>/);
  assert.ok(!/<nav[\s>]/.test(bootstrap), 'Bootstrap Breadcrumb renders its own <nav>: no wrapper');
  const mantine = viewFor('mantine');
  assert.match(mantine, /<nav aria-label=\{"You are here"\}><MantineBreadcrumbs/);
  assert.equal((mantine.match(/<nav[\s>]/g) ?? []).length, 1, 'Mantine Breadcrumbs is a div: one nav wrapper');
  assert.equal((viewFor('shadcn').match(/<nav[\s>]/g) ?? []).length, 1, 'the static breadcrumb keeps one nav');
});

test('exported toggle group: Mantine SegmentedControl gets its label and required mark (T0-1)', () => {
  const viewFor = (required: boolean) => {
    const design = createDesign('blank');
    design.root = { ...createNode('column'), children: [{ ...createNode('togglegroup'), library: 'mantine', text: 'Level', property: 'Level', detail: 'Easy\nHard', required }] };
    return exportReactApp(design)['src/StudioView.tsx'];
  };
  const required = viewFor(true);
  assert.match(required, /<MantineStack gap=\{4\}><MantineText id=\{"([^"]+)-label"\} size="sm" fw=\{500\}>\{"Level"\}\{rule\("[^"]+", true\)\.required && <><span aria-hidden="true" style=\{\{ color: "var\(--mantine-color-error\)" \}\}> \*<\/span><MantineVisuallyHidden> \(required\)<\/MantineVisuallyHidden><\/>\}<\/MantineText><MantineSegmentedControl aria-labelledby=\{"\1-label"\} /);
  const optional = viewFor(false);
  assert.match(optional, /<MantineText id=\{"([^"]+)-label"\} size="sm" fw=\{500\}>\{"Level"\}\{rule\("[^"]+", false\)\.required && <><span aria-hidden="true" style=\{\{ color: "var\(--mantine-color-error\)" \}\}> \*<\/span><MantineVisuallyHidden> \(required\)<\/MantineVisuallyHidden><\/>\}<\/MantineText><MantineSegmentedControl aria-labelledby=\{"\1-label"\} /);
});

test('exported MUI and Fluent tabs share one state, wrap list and panels in the styled node, and link each panel to its tab', () => {
  const design = createDesign('blank');
  design.root = { ...createNode('column'), children: [
    { ...createNode('tabs'), id: 'mui-tabs', library: 'mui', text: 'Fallback', color: '#123456', detail: 'First | One\nSecond | Two' },
    { ...createNode('tabs'), id: 'fluent-tabs', library: 'fluent', text: 'Fallback', color: '#654321', detail: 'First | One\nSecond | Two' },
  ] };
  const view = exportReactApp(design)['src/StudioView.tsx'];
  assert.match(view, /const \[selectedTabs, setSelectedTabs\] = useState<Record<string, number>>\(\{\}\);/);
  // MUI: controlled value/onChange, id + aria-controls on each tab, wrapping div carries the node's style.
  assert.match(view, /<div style=\{\{"color":"#123456"\}\}><MuiTabs value=\{selectedTabs\["f-mui-tabs"\] \?\? 0\} onChange=\{\(_event, value\) => setSelectedTabs\(current => \(\{ \.\.\.current, \["f-mui-tabs"\]: Number\(value\) \}\)\)\}>/);
  assert.match(view, /<MuiTab value=\{0\} id=\{"f-mui-tabs-tab-0"\} aria-controls=\{"f-mui-tabs-panel-0"\} label=\{"First"\} \/><MuiTab value=\{1\} id=\{"f-mui-tabs-tab-1"\} aria-controls=\{"f-mui-tabs-panel-1"\} label=\{"Second"\} \/><\/MuiTabs>/);
  assert.match(view, /<MuiBox role="tabpanel" id=\{"f-mui-tabs-panel-0"\} aria-labelledby=\{"f-mui-tabs-tab-0"\} hidden=\{\(selectedTabs\["f-mui-tabs"\] \?\? 0\) !== 0\}>\{"One"\}<\/MuiBox><MuiBox role="tabpanel" id=\{"f-mui-tabs-panel-1"\} aria-labelledby=\{"f-mui-tabs-tab-1"\} hidden=\{\(selectedTabs\["f-mui-tabs"\] \?\? 0\) !== 1\}>\{"Two"\}<\/MuiBox><\/div>/);
  assert.ok(!/<MuiTabs[^>]* style=/.test(view), 'the node style is on the wrapper, not the tab list');
  // Fluent: controlled selectedValue/onTabSelect, same wrapper + tab/panel ids.
  assert.match(view, /<div style=\{\{"color":"#654321"\}\}><FluentTabList selectedValue=\{String\(selectedTabs\["f-fluent-tabs"\] \?\? 0\)\} onTabSelect=\{\(_event, data\) => setSelectedTabs\(current => \(\{ \.\.\.current, \["f-fluent-tabs"\]: Number\(data\.value\) \}\)\)\}>/);
  assert.match(view, /<FluentTab value="0" id=\{"f-fluent-tabs-tab-0"\} aria-controls=\{"f-fluent-tabs-panel-0"\}>\{"First"\}<\/FluentTab><FluentTab value="1" id=\{"f-fluent-tabs-tab-1"\} aria-controls=\{"f-fluent-tabs-panel-1"\}>\{"Second"\}<\/FluentTab><\/FluentTabList>/);
  assert.match(view, /<div role="tabpanel" id=\{"f-fluent-tabs-panel-0"\} aria-labelledby=\{"f-fluent-tabs-tab-0"\} hidden=\{\(selectedTabs\["f-fluent-tabs"\] \?\? 0\) !== 0\}>\{"One"\}<\/div><div role="tabpanel" id=\{"f-fluent-tabs-panel-1"\} aria-labelledby=\{"f-fluent-tabs-tab-1"\} hidden=\{\(selectedTabs\["f-fluent-tabs"\] \?\? 0\) !== 1\}>\{"Two"\}<\/div><\/div>/);
  assert.ok(!/<FluentTabList[^>]* style=/.test(view), 'the node style is on the wrapper, not the tab list');
  assert.ok(!view.includes('defaultSelectedValue') && !/defaultValue="0"[^>]*><MuiTabs|MuiTabs value=\{0\}/.test(view), 'no uncontrolled or stuck MUI/Fluent tab list remains');
});

test('react app export: dropdown, radio buttons and toggle group read their choices from a data page in every library', async () => {
  const { createSourceFile, ScriptTarget, ScriptKind } = await import('typescript');
  const options = { dataPageName: 'D_DietList', keyProperty: 'Code', labelProperty: 'Name' };
  const children = libraries.flatMap(library => (['select', 'radio', 'togglegroup'] as const).map(kind => ({ ...createNode(kind), library, property: `Diet${kind}`, detail: 'Fixed A\nFixed B', options: { ...createNode(kind).options, ...options } })));
  const fixed = { ...createNode('select'), property: 'Plain', detail: 'One\nTwo' };
  const design = { ...createDesign('blank'), root: { ...createNode('column'), children: [...children, fixed] } };
  const view = exportReactApp(design)['src/StudioView.tsx'];
  assert.match(view, /import \{ useEffect, useRef, useState \} from 'react';/);
  assert.match(view, /const CHOICE_SOURCES: Record<string, ChoiceSource> = /);
  assert.ok(view.includes('"dataPage": "D_DietList"') && view.includes('"keyProperty": "Code"') && view.includes('"labelProperty": "Name"'));
  assert.match(view, /loadChoices\(source\)/);
  // Every sourced control maps its choices at run time (value = key property, label = label property).
  assert.match(view, /CHOICES\("[^"]+"\)\.map\(\(choice, index\) => <\w[\w.]* key=\{choice\.value\}/);
  assert.match(view, /options=\{CHOICES\("[^"]+"\)\}/);
  // A dropdown with fixed choices is written out as before.
  assert.match(view, /value=\{"One"\}/);
  const parsed = createSourceFile('StudioView.tsx', view, ScriptTarget.Latest, true, ScriptKind.TSX) as unknown as { parseDiagnostics: unknown[] };
  assert.deepEqual(parsed.parseDiagnostics, [], 'the generated view parses');
});

/** Runs a generated view's own module-level helper (valueOf, problemsOf…), not a copy: its source cut out of the file. */
async function viewHelper<T>(view: string, name: string, before = ''): Promise<T> {
  const { stripTypeScriptTypes } = await import('node:module');
  const start = view.indexOf(`export function ${name}(`);
  assert.ok(start >= 0, `the view defines ${name}`);
  const end = view.indexOf('\n}\n', start) + 3;
  const listKeys = /export const LIST_KEYS: Record<string, string> = (.*);/.exec(view)?.[1] ?? '{}';
  const valueOf = name === 'valueOf' ? '' : view.slice(view.indexOf('export function valueOf('), view.indexOf('\n}\n', view.indexOf('export function valueOf(')) + 3);
  const code = stripTypeScriptTypes(`${before}\nconst LIST_KEYS = ${listKeys};\n${valueOf}\n${view.slice(start, end)}`).replace(/export function/g, 'function');
  return new Function(`${code}; return ${name};`)() as T;
}

test('exported view: rules and data page parameters read nested properties of the case (E9)', async () => {
  const { ruleState } = await import('./rules.ts');
  const { resolveParameters } = await import('./data-source.ts'); // the same function as the runtime's (StudioData.tsx)
  const time = { ...createNode('input'), id: 'time', text: 'Cooking time', property: 'CookingDetails.CookingTime' };
  const notes = { ...createNode('textarea'), id: 'notes', text: 'Notes', property: 'Notes', rules: { visible: { match: 'all' as const, when: [{ property: 'CookingDetails.CookingTime', op: 'gt' as const, value: '30' }] } } };
  const table = { ...createNode('datatable'), id: 'tbl', source: { dataPage: 'D_Steps', parameters: '{"Minutes": "@P .CookingDetails.CookingTime"}', mapping: {} } };
  const design = { ...createDesign('blank'), root: { ...createNode('column'), children: [time, notes, table] } } as Design;
  const view = exportReactApp(design)['src/StudioView.tsx'];
  const valueOf = await viewHelper<(values: object, context: object | undefined, property: string) => unknown>(view, 'valueOf');
  const context = { RecipeTitle: 'Soup', CookingDetails: { CookingTime: 45 }, pzInsKey: 'X-W RC-1' };
  assert.equal(valueOf({}, context, 'CookingDetails.CookingTime'), 45, 'nested page of the case content');
  assert.equal(valueOf({ 'CookingDetails.CookingTime': 10 }, context, 'CookingDetails.CookingTime'), 10, 'what was entered wins');
  assert.equal(valueOf({}, context, 'pzInsKey'), 'X-W RC-1');
  assert.equal(valueOf({}, context, 'CookingDetails.Missing'), undefined);
  assert.equal(valueOf({}, undefined, 'RecipeTitle'), undefined);
  // The view's rules and parameters read through it.
  assert.match(view, /const read = \(property: string\): unknown => valueOf\(values, context, property\);/);
  assert.match(view, /const get = read;/);
  assert.match(view, /resolveParameters\(parameters, path => valueOf\(\{\}, values, path\), record \? path => valueAt\(record, path\) : undefined\)/);
  const get = (property: string) => valueOf({}, context, property);
  assert.equal(ruleState(notes.rules, false, get).visible, true, '45 > 30 read from the nested page');
  assert.deepEqual(resolveParameters('{"Minutes": "@P .CookingDetails.CookingTime"}', path => valueOf({}, { ...context }, path)), { params: { Minutes: 45 }, missing: [] });
});

test('exported view: a screen whose only rule is a When rule on a heading types its empty field list (live W3, 2026-11-29)', () => {
  // Seen live: "const FORM_FIELDS = [];" failed the exported app's strict type check (TS7034 implicit any[]).
  const heading = { ...createNode('heading'), id: 'h', text: 'Advanced', rules: { pega: { visible: '@W StudioProbeIsAdvanced' } } };
  const design = { ...createDesign('blank'), root: { ...createNode('column'), children: [heading] } } as Design;
  const view = exportReactApp(design)['src/StudioView.tsx'];
  assert.match(view, /const FORM_FIELDS: \{ id: string; property: string; label: string; required: boolean; within: string\[\] \}\[\] = \[\];/);
});

test('exported view and Pega form report a change outside a state updater (React: no parent update during render)', async () => {
  // Live 2026-11-29: "Cannot update a component (Assignment) while rendering a different component (Screen1/PegaForm)".
  const field = { ...createNode('input'), id: 't', text: 'Title', property: 'RecipeTitle', required: true };
  const view = exportReactApp({ ...createDesign('blank'), root: { ...createNode('column'), children: [field] } } as Design)['src/StudioView.tsx'];
  assert.doesNotMatch(view, /setValues\(current => \{[^}]*onChange/);
  assert.match(view, /latest\.current = next; setValues\(next\); onChange\?\.\(next/);
  const { readFileSync } = await import('node:fs');
  const portal = readFileSync(new URL('./portal-export.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(portal, /setValues\(current => \{[^}]*onChange/);
});

test('exported view: Submit checks every visible, editable field, plain Required too, untouched ones included (E7/E8)', async () => {
  const rules = await import('./rules.ts');
  const { stripTypeScriptTypes } = await import('node:module');
  const title = { ...createNode('input'), id: 'title', text: 'Recipe title', property: 'RecipeTitle', required: true };
  const notes = { ...createNode('input'), id: 'notes', text: 'Notes', property: 'CookingDetails.CookingNotes', rules: { check: { minLength: 3 } } };
  const hidden = { ...createNode('input'), id: 'hidden', text: 'Reason', property: 'Reason', required: true, rules: { visible: { match: 'all' as const, when: [{ property: 'RecipeTitle', op: 'is' as const, value: 'Show' }] } } };
  const locked = { ...createNode('input'), id: 'locked', text: 'Code', property: 'Code', required: true, rules: { readOnly: { match: 'all' as const, when: [{ property: 'RecipeTitle', op: 'filled' as const }] } } };
  const inside = { ...createNode('input'), id: 'inside', text: 'Inside', property: 'Inside', required: true };
  const card = { ...createNode('card'), id: 'card', rules: { visible: { match: 'all' as const, when: [{ property: 'RecipeTitle', op: 'is' as const, value: 'Show' }] } }, children: [inside] };
  const byWhen = { ...createNode('input'), id: 'bywhen', text: 'Why', property: 'Why', rules: { pega: { required: '@W NeedsWhy' } } };
  const design = { ...createDesign('blank'), root: { ...createNode('column'), children: [title, notes, hidden, locked, card, byWhen] } } as Design;
  const files = exportReactApp(design);
  const view = files['src/StudioView.tsx'];
  assert.ok(files['src/rules.ts'], 'the shared rules ship with a screen that has a required field');
  const constant = (name: string) => new RegExp(`const ${name}(?:: [^=]+)? = ([\\s\\S]*?);\\n(?:/\\*\\*|export)`).exec(view)![1];
  const start = view.indexOf('export function problemsOf(');
  const helpers = [view.slice(view.indexOf('export function valueOf('), view.indexOf('\n}\n', view.indexOf('export function valueOf(')) + 3), view.slice(start, view.indexOf('\n}\n', start) + 3)].join('\n');
  const code = stripTypeScriptTypes(`const LIST_KEYS = {};\nconst OPEN = { visible: true, required: false, readOnly: false };\nconst fieldView = (view, property) => view(property.replace(/^\\./, ''));\nconst RULES = ${constant('RULES')};\nconst FORM_FIELDS = ${constant('FORM_FIELDS')};\n${helpers}`).replace(/export function/g, 'function');
  const problemsOf = new Function('formProblems', 'ruleState', 'whenOf', `${code}; return problemsOf;`)(rules.formProblems, rules.ruleState, (context?: { summary_of_when_conditions__?: unknown }) => rules.sentWhens(context?.summary_of_when_conditions__)) as (values: object, context?: object, view?: (property: string) => { visible: boolean; required: boolean; readOnly: boolean }) => Record<string, string>;
  // Nothing typed yet: the required title fails at once (no change needed first). Hidden fields and their children,
  // and a field that is read-only now, are not checked.
  assert.deepEqual(problemsOf({}, {}), { RecipeTitle: 'Recipe title is required.', Code: 'Code is required.' });
  // A field Pega's When rule requires: required where Pega sent true with the step (summary_of_when_conditions__).
  assert.equal(problemsOf({}, { summary_of_when_conditions__: { NeedsWhy: true } }).Why, 'Why is required.');
  assert.equal(problemsOf({}, { summary_of_when_conditions__: { NeedsWhy: false } }).Why, undefined);
  // Pega's own rules on a property in the step's view count too (live RC-16001: a When rule only on Pega's view): required
  // there = required here; hidden or read-only there = not checked.
  const pegaView = (rules: Record<string, Partial<{ visible: boolean; required: boolean; readOnly: boolean }>>) => (property: string) => ({ visible: true, required: false, readOnly: false, ...rules[property] });
  assert.equal(problemsOf({ RecipeTitle: 'Soup', Code: 'C1' }, {}, pegaView({ Why: { required: true } })).Why, 'Why is required.');
  assert.deepEqual(problemsOf({}, {}, pegaView({ RecipeTitle: { visible: false }, Code: { readOnly: true } })), {});
  // The case already holds a title (nested values too): nothing to fix; a value check on a nested property applies.
  assert.deepEqual(problemsOf({}, { RecipeTitle: 'Soup', Code: 'C1', CookingDetails: { CookingNotes: 'ok' } }), { 'CookingDetails.CookingNotes': 'Notes needs at least 3 characters.' });
  assert.deepEqual(problemsOf({ 'CookingDetails.CookingNotes': 'Salted' }, { RecipeTitle: 'Soup' }), {}, 'Code is read-only once a title is there');
  // A controlling value shows the hidden fields: now they are checked.
  assert.deepEqual(Object.keys(problemsOf({ RecipeTitle: 'Show' }, {})).sort(), ['Inside', 'Reason']);
  // Problems show under every checked field after a refused Submit (showProblems), and under the untouched ones too.
  assert.match(view, /showProblems = false \}: \{ onChange\?: \(values: Values, problems: Record<string, string>\) => void; liveCase\?: LiveCase; context\?: Values; showProblems\?: boolean \}/);
  assert.match(view, /\(showProblems \|\| property in values\) && !state\.readOnly \? valueProblem\(read\(property\)/);
  assert.ok(view.includes('<FieldProblem id="title" property="RecipeTitle" problem={problemOf("title", "RecipeTitle", fill("Recipe title"), true)}>'), 'a plain required field gets its problem line');
  // The problem line is linked to the field's controls in every UI library (backlog: exported-app problem link).
  assert.ok(view.includes("control.setAttribute('aria-invalid', 'true'); control.setAttribute('aria-describedby', [...others, problemId].join(' '));"));
  assert.ok(view.includes('<p id={problemId} className="studio-problem" data-property={property} role="alert">{problem}</p>'));
  assert.match(view, /^import \{ useEffect, useRef, useState \} from 'react';/m);
  // Radio groups carry their question as the group's name in every library (shadcn, MUI/Pega, antd, bootstrap here).
  const radios = exportReactApp({ ...createDesign('blank'), root: { ...createNode('column'), children: (['shadcn', 'mui', 'antd', 'bootstrap'] as const).map(library => ({ ...createNode('radio'), id: `r-${library}`, library, text: 'Contact by', property: 'Contact' })) } })['src/StudioView.tsx'];
  assert.equal((radios.match(/aria-labelledby=\{"f-r-(shadcn|mui|antd|bootstrap)-label"\}/g) ?? []).length, 4);
  assert.match(radios, /<span id=\{"f-r-antd-label"\}>(<>)?\{"Contact by"\}/);
  // A field without its own rules is still checked: Pega's view can require it (liveCase.viewRule, live RC-16001).
  const free = exportReactApp({ ...createDesign('blank'), root: { ...createNode('column'), children: [{ ...createNode('input'), id: 'free', property: 'Free' }] } })['src/StudioView.tsx'];
  assert.match(free, /\{rule\("free"\)\.visible && \(<FieldProblem id="free"/);
  assert.match(free, /<fieldset className="studio-readonly" disabled=\{rule\("free"\)\.readOnly\}>/);
  assert.match(free, /required=\{rule\("free", false\)\.required\}/);
  // A screen without any field still exports problemsOf (the app calls it on every Submit).
  const plain = exportReactApp({ ...createDesign('blank'), root: { ...createNode('column'), children: [{ ...createNode('heading'), text: 'Hello' }] } })['src/StudioView.tsx'];
  assert.match(plain, /export function problemsOf\(_values: Values, _context: Values = \{\}, _view\?: unknown\): Record<string, string> \{ return \{\}; \}/);
});

test('exported view: conversation questions follow their rules and are checked on Submit (P9 in the exported app)', async () => {
  const rules = await import('./rules.ts');
  const { stripTypeScriptTypes } = await import('node:module');
  const name = { ...createNode('input'), id: 'q-name', text: 'Your name', property: 'CustomerName', required: true };
  const reason = { ...createNode('input'), id: 'q-reason', text: 'Reason', property: 'Reason', rules: { visible: { match: 'all' as const, when: [{ property: 'CustomerName', op: 'is' as const, value: 'Ann' }] }, required: { match: 'all' as const, when: [{ property: 'CustomerName', op: 'filled' as const }] } } };
  const code = { ...createNode('input'), id: 'q-code', text: 'Code', property: 'Code', rules: { check: { minLength: 3 } } };
  // A required file question attaches to the case (no value) and is never a Submit problem (review, item 1).
  const photo = { ...createNode('fileupload'), id: 'q-photo', text: 'Photo', property: 'Photo', required: true };
  const chat = { ...createNode('conversation'), id: 'chat', children: [name, reason, code, photo] };
  const design = { ...createDesign('blank'), root: { ...createNode('column'), children: [chat] } } as Design;
  const view = exportReactApp(design)['src/StudioView.tsx'];
  // The conversation gets the questions' rules and value checks; it shows the case's answers too.
  assert.match(view, /<StudioChat \{\.\.\.CHAT\["chat"\]\} values=\{\{ \.\.\.context, \.\.\.values \}\} set=\{\(property, value\) => set\(property\)\(value\)\} ruleOf=\{field => rule\(field\.id, field\.required\)\} check=\{\(field, answer, label\) => valueProblem\(answer, RULES\[field\.id\]\?\.check, false, label\)\}/);
  const constant = (key: string) => new RegExp(`const ${key}(?:: [^=]+)? = ([\\s\\S]*?);\\n(?:/\\*\\*|export)`).exec(view)![1];
  const cut = (fn: string) => { const start = view.indexOf(`export function ${fn}(`); return view.slice(start, view.indexOf('\n}\n', start) + 3); };
  const source = stripTypeScriptTypes(`const LIST_KEYS = {};\nconst OPEN = { visible: true, required: false, readOnly: false };\nconst fieldView = (view, property) => view(property.replace(/^\\./, ''));\nconst RULES = ${constant('RULES')};\nconst FORM_FIELDS = ${constant('FORM_FIELDS')};\nconst HIDABLE = ${constant('HIDABLE')};\n${cut('valueOf')}\n${cut('withoutHidden')}\n${cut('problemsOf')}`).replace(/export function/g, 'function');
  const { problemsOf, withoutHidden } = new Function('formProblems', 'ruleState', 'valueProblem', 'whenOf', `${source}; return { problemsOf, withoutHidden };`)(rules.formProblems, rules.ruleState, rules.valueProblem, (context?: { summary_of_when_conditions__?: unknown }) => rules.sentWhens(context?.summary_of_when_conditions__)) as { problemsOf: (values: object, context?: object) => Record<string, string>; withoutHidden: (values: object, context?: object) => object };
  // Required question, required-when on a shown question, value check: all stop Submit.
  assert.deepEqual(problemsOf({}, {}), { CustomerName: 'Your name is required.' });
  assert.deepEqual(problemsOf({ CustomerName: 'Ann', Code: 'ab' }, {}), { Reason: 'Reason is required.', Code: 'Code needs at least 3 characters.' });
  // Hidden (name is not Ann): not checked, and an answer typed while it showed is dropped (follows Pega, probe 8).
  assert.deepEqual(problemsOf({ CustomerName: 'Bob' }, {}), {});
  assert.deepEqual(withoutHidden({ CustomerName: 'Bob', Reason: 'typed before' }, {}), { CustomerName: 'Bob' });
});

test('exported app: the portal checks a step on Submit before any request, designed screen or Pega\'s own fields (E7/E8)', async () => {
  const { portalAppSource } = await import('./portal-export.ts');
  const app = portalAppSource({ name: 'Recipe', caseTypeID: 'X-Work-Recipe', stages: [] }, [], ['Screen1'], 'D_List', 'test');
  assert.match(app, /import Screen1, \{ LIST_KEYS as Screen1ListKeys, USES_CASE as Screen1UsesCase, USES_OPERATOR as Screen1UsesOperator, REGIONS as Screen1Regions, EDGE as Screen1Edge, problemsOf as Screen1Problems \} from '\.\/screens\/Screen1';/);
  assert.match(app, /const SCREEN_PROBLEMS: .* = \{ Screen1: Screen1Problems \};/);
  const submit = app.slice(app.indexOf('async function submit('), app.indexOf('\n  }\n', app.indexOf('async function submit(')));
  assert.ok(submit.indexOf('problemsNow()') >= 0 && submit.indexOf('problemsNow()') < submit.indexOf("method: 'PATCH'"), 'checked before the request');
  assert.match(submit, /if \(unresolved\.length\) \{ setChecked\(true\); setError\(''\); setRefusals\(count => count \+ 1\); return; \}/, 'the summary under the form follows the problems (checked), not a copy made at the click');
  assert.match(app, /SCREEN_PROBLEMS\[live\.step\.screen\]\?\.\(values, screenContext\(\), viewRule\)/); // rules read the case info too (E10)
  assert.match(app, /formProblems\(resolved\(live\.fields\)\.filter\(field => !field\.readOnly\), property => property in values \? values\[property\] : caseValue\(live\.current, property\)\)/);
  assert.match(app, /showProblems=\{checked\}/);
  assert.match(app, /<PegaForm fields=\{resolved\(live\.fields\)\} onChange=\{setValues\} problems=\{shownProblems\(\)\} \/>/);
});

test('exported app: Pega\'s When rules on the step\'s view hide, require and lock its fields, drawn ones too (live RC-16001)', async () => {
  const { portalAppSource } = await import('./portal-export.ts');
  const rules = await import('./rules.ts');
  const { stripTypeScriptTypes } = await import('node:module');
  const app = portalAppSource({ name: 'Recipe', caseTypeID: 'X-Work-Recipe', stages: [] }, [], ['Screen1'], 'D_List', 'test');
  const start = app.indexOf('function viewWhens(');
  const viewWhens = new Function('whenRuleName', `${stripTypeScriptTypes(app.slice(start, app.indexOf('\n}\n', start) + 3))}; return viewWhens;`)(rules.whenRuleName) as (config: unknown) => { pega: Record<string, string | undefined> } | undefined;
  // The view's config as Pega sends it (ApproveRecipe with the probe When rule, 26.1.1): "@W Name" per aspect.
  const found = viewWhens({ value: '@P .ValidationNotes', visibility: '@W StudioProbeIsAdvanced', required: '@W StudioProbeIsAdvanced' });
  assert.deepEqual(found?.pega, { visible: '@W StudioProbeIsAdvanced', required: '@W StudioProbeIsAdvanced', readOnly: undefined });
  // Literal settings and expressions are not When rules (literal ones stay on the field as before).
  assert.equal(viewWhens({ visibility: true, required: false }), undefined);
  assert.equal(viewWhens({ visibility: '@E .A == "B"' }), undefined);
  // Resolved with the results Pega sent: shown + required when true, hidden when false, open when Pega sent none.
  const get = () => undefined;
  assert.deepEqual(rules.ruleState(found as never, false, get, rules.sentWhens({ StudioProbeIsAdvanced: true })), { visible: true, required: true, readOnly: false });
  assert.deepEqual(rules.ruleState(found as never, false, get, rules.sentWhens({ StudioProbeIsAdvanced: false })), { visible: false, required: false, readOnly: false });
  assert.deepEqual(rules.ruleState(found as never, false, get, rules.sentWhens(undefined)), { visible: true, required: false, readOnly: false });
  // Pega's own fields are drawn and checked resolved; a drawn property's rule goes to the design's screen (viewRule).
  assert.match(app, /const resolved = \(fields: PegaField\[\]\) => fields\.map\(field => \(\{ field, state: stateOf\(field\) \}\)\)\.filter\(entry => entry\.state\.visible\)/);
  assert.match(app, /const viewRule = \(property: string\): ViewState =>/);
});

test('exported view: a rule "is" / "is not" on a list of references answers the same before and after a change (E21)', async () => {
  const { conditionHolds } = await import('./rules.ts');
  const paired = { ...createNode('multiselect'), id: 'paired', text: 'Paired recipes', property: 'PairedRecipes', options: { ...createNode('multiselect').options, keyProperty: 'RecipeID' } };
  const tags = { ...createNode('checkboxgroup'), id: 'tags', text: 'Diets', property: 'Diets' };
  const design = { ...createDesign('blank'), root: { ...createNode('column'), children: [paired, tags] } } as Design;
  const view = exportReactApp(design)['src/StudioView.tsx'];
  assert.match(view, /export const LIST_KEYS: Record<string, string> = \{"PairedRecipes":"RecipeID","Diets":"pyGUID"\};/);
  const valueOf = await viewHelper<(values: object, context: object | undefined, property: string) => unknown>(view, 'valueOf');
  const context = { PairedRecipes: [{ RecipeID: 'R-1', pyLabel: 'Soup' }, { RecipeID: 'R-2' }], Diets: [{ pyGUID: 'G-1' }], Other: [{ X: 1 }] };
  assert.deepEqual(valueOf({}, context, 'PairedRecipes'), ['R-1', 'R-2'], 'the case\'s records read as their keys (the part\'s Record key property)');
  assert.deepEqual(valueOf({}, context, 'Diets'), ['G-1']);
  assert.deepEqual(valueOf({}, context, 'Other'), [{ X: 1 }], 'a list without a part keeps its records');
  const is = (value: string) => ({ match: 'all' as const, when: [{ property: 'PairedRecipes', op: 'is' as const, value }] });
  const isNot = (value: string) => ({ match: 'all' as const, when: [{ property: 'PairedRecipes', op: 'isNot' as const, value }] });
  for (const values of [{}, { PairedRecipes: ['R-1', 'R-2'] }]) {
    const get = (property: string) => valueOf(values, context, property);
    // rules.ts: a list "is" a value when any entry is (the studio's preview answers the same).
    assert.deepEqual([conditionHolds(is('R-2'), get), conditionHolds(is('R-3'), get), conditionHolds(isNot('R-2'), get), conditionHolds(isNot('R-3'), get)], [true, false, false, true], JSON.stringify(values));
  }
});

test('exported tags field: the case\'s tags (one per line, as Pega\'s template keeps them), never the design\'s choices (live RC-15001)', () => {
  for (const library of ['shadcn', 'antd', 'mantine'] as const) {
    const tags = { ...createNode('tags'), id: 'cuisine', text: 'Cuisine', property: 'CuisineType', detail: 'Italian\nThai', library };
    const view = exportReactApp({ ...createDesign('blank'), root: { ...createNode('column'), children: [tags] } } as Design)['src/StudioView.tsx'];
    assert.match(view, /String\(read\("CuisineType"\) \?\? ''\)\.split\(\/\\r\?\\n\/\)/, `${library}: reads the case value`);
    assert.match(view, /set\("CuisineType"\)\(next\.join\('\\n'\)\)/, `${library}: writes one tag per line`);
    assert.doesNotMatch(view, /defaultValue=\{\["Italian","Thai"\]\}/, `${library}: the choices are not preselected`);
    assert.doesNotMatch(view, />Italian<svg/, `${library}: not the design's picture`);
  }
});

test('exported view: properties drawn by widgets and bound displays are not shown again as Pega\'s fields (live RC-15001)', () => {
  const ranking = { ...createNode('ranking'), id: 'rank', text: 'Validation notes', property: 'ValidationNotes' };
  const timer = { ...createNode('timer'), id: 'time', text: 'Cooking time', property: 'EstimatedCookingTime' };
  const metric = { ...createNode('metric'), id: 'serv', text: 'Servings', property: 'Servings' };
  const input = { ...createNode('input'), id: 'title', text: 'Title', property: 'RecipeTitle' };
  const view = exportReactApp({ ...createDesign('blank'), root: { ...createNode('column'), children: [ranking, timer, metric, input] } } as Design)['src/StudioView.tsx'];
  const drawn = JSON.parse(view.match(/export const REGIONS: \{ names: string\[\]; drawn: string\[\]; own: string\[\] \} = (\{.*\});/)![1]).drawn as string[];
  for (const property of ['RecipeTitle', 'ValidationNotes', 'EstimatedCookingTime', 'Servings']) assert.ok(drawn.includes(property), property);
});

test('exported range: lower and upper values bound to their properties never the design picture (live RC-15002)', () => {
  const range = { ...createNode('range'), id: 'time', text: 'Time range', property: 'EstimatedPreparationTime', value: 25, options: { high: 75, upperProperty: 'EstimatedCookingTime' } };
  const view = exportReactApp({ ...createDesign('blank'), root: { ...createNode('column'), children: [range] } } as Design)['src/StudioView.tsx'];
  assert.match(view, /min=\{0\} max=\{100\} step=\{1\}/, 'Pega\'s default Minimum/Maximum/Step (changed in App Studio)');
  assert.match(view, /onValueChange=\{\(\[low, high\]\) => \{ set\("EstimatedPreparationTime"\)\(low\); set\("EstimatedCookingTime"\)\(high\); \}\}/);
  assert.match(view, /read\("EstimatedCookingTime"\)/);
  assert.doesNotMatch(view, /style=\{\{"left":"25%"\}\}/, 'not the design picture');
  const drawn = JSON.parse(view.match(/export const REGIONS: \{ names: string\[\]; drawn: string\[\]; own: string\[\] \} = (\{.*\});/)![1]).drawn as string[];
  assert.ok(drawn.includes('EstimatedCookingTime'), 'the upper property is drawn by the design, not shown again as Pega\'s field');
});

test('a clickable part\'s accessible name shows the case value: placeholders filled, a bound metric by its property (live RC-15002)', async () => {
  const { clickLabelOf } = await import('./studio.ts');
  const metric = { ...createNode('metric'), id: 'm', text: 'QA metric', detail: 'Servings', property: 'Servings', options: { ...createNode('metric').options, target: 'https://example.com' } };
  const hero = { ...createNode('hero'), id: 'h', text: 'QA hero {.RecipeTitle}', options: { ...createNode('hero').options, target: 'https://example.com' } };
  assert.equal(clickLabelOf(metric as StudioNode), 'Servings: {.Servings}');
  assert.equal(clickLabelOf({ ...metric, property: '' } as StudioNode), 'Servings: QA metric', 'unbound: the designed value');
  const view = exportReactApp({ ...createDesign('blank'), root: { ...createNode('column'), children: [metric, hero] } } as Design)['src/StudioView.tsx'];
  assert.match(view, /aria-label=\{fill\("Servings: \{\.Servings\}"\)\}/);
  assert.match(view, /aria-label=\{fill\("QA hero \{\.RecipeTitle\}"\)\}/);
});

test('exported view: a part bound to a data page reads it even when the library draws that kind (live RC-15003: accordion)', () => {
  for (const kind of ['accordion', 'table', 'timeline'] as const) {
    for (const library of ['shadcn', 'antd', 'mantine'] as const) {
      const node = { ...createNode(kind), id: 'bound', text: 'QA', library, source: { ...defaultSource(kind), dataPage: 'D_pyMyWorkList' } };
      const view = exportReactApp({ ...createDesign('blank'), root: { ...createNode('column'), children: [node] } } as Design)['src/StudioView.tsx'];
      assert.match(view, /<BoundData \{\.\.\.BOUND\["bound"\]\}/, `${kind} in ${library}`);
    }
  }
});

test('exported field group bound to a page list shows the case\'s rows, never the design sample (live RC-15003)', () => {
  const group = { ...createNode('fieldgroups'), id: 'ing', text: 'Ingredients', property: 'Ingredients' };
  const view = exportReactApp({ ...createDesign('blank'), root: { ...createNode('column'), children: [group] } } as Design)['src/StudioView.tsx'];
  assert.match(view, /const rows = read\("Ingredients"\)/);
  assert.match(view, /No entries yet\./);
  assert.doesNotMatch(view, /Flour/);
});

test('exported dates: local YYYY-MM-DD days, ISO date-times in the Pega time zone, HH:mm:ss times (E4/E5)', async () => {
  const dates = await import('./dates.ts');
  const { STUDIO_DATES_TS } = await import('./runtime/studio-dates-source.ts');
  const { readFileSync } = await import('node:fs');
  assert.equal(STUDIO_DATES_TS, readFileSync(new URL('./dates.ts', import.meta.url), 'utf8'), 'run node scripts/sync-runtime.mjs');
  const zoneBefore = process.env.TZ;
  try {
    // A day never shifts, in zones behind and ahead of UTC (new Date('2026-11-13') is UTC midnight: the 12th in LA).
    for (const zone of ['America/Los_Angeles', 'Pacific/Auckland', 'UTC']) {
      process.env.TZ = zone;
      const day = dates.localDate('2026-11-13');
      assert.equal(day?.getDate(), 13, zone);
      assert.equal(dates.dateText(day), '2026-11-13', zone);
      assert.equal(dates.dateText(new Date(2026, 0, 1)), '2026-01-01', `${zone}: a picked local day`);
    }
  } finally { if (zoneBefore === undefined) delete process.env.TZ; else process.env.TZ = zoneBefore; }
  assert.equal(dates.localDate(''), undefined);
  assert.equal(dates.localDate('13/11/2026'), undefined);
  assert.equal(dates.dateText(undefined), '');
  // Same answers as the runner (pega-runner/src/studio/DateTimeZone.test.tsx).
  assert.equal(dates.pegaDateTime('datetime', '2026-11-27T09:30', 'America/New_York'), '2026-11-27T14:30:00.000Z');
  assert.equal(dates.pegaDateTime('datetime', '2026-07-01T09:30', 'America/New_York'), '2026-07-01T13:30:00.000Z');
  assert.equal(dates.pegaDateTime('time', '09:30', 'America/New_York'), '09:30:00');
  assert.equal(dates.pegaDateTime('datetime', '27/11/2026', 'America/New_York'), '');
  assert.equal(dates.localDateTime('2026-11-27T14:30:00.000Z', 'America/New_York'), '2026-11-27T09:30');
  assert.equal(dates.localDateTime('20261127T143000.000 GMT', 'America/New_York'), '2026-11-27T09:30');
  // The zone the app was told (the Pega profile's), else the browser's.
  dates.setTimeZone('Asia/Tokyo');
  assert.equal(dates.timeZone(), 'Asia/Tokyo');
  assert.equal(dates.localDateTime('2026-11-27T00:00:00.000Z'), '2026-11-27T09:00');
  dates.setTimeZone('');
  assert.equal(dates.timeZone(), Intl.DateTimeFormat().resolvedOptions().timeZone);
});

test('exported dates: every library\'s date picker shows the current value and writes Pega\'s format (E4/E5)', () => {
  const nodes = libraries.flatMap(library => (['date', 'datetime', 'time'] as const).map(type => ({ ...createNode('date'), library, id: `${library}-${type}`, property: `When${type}`, options: { ...createNode('date').options, type } })));
  const files = exportReactApp({ ...createDesign('blank'), root: { ...createNode('column'), children: nodes } });
  const view = files['src/StudioView.tsx'];
  assert.ok(files['src/dates.ts'], 'ships the date helpers');
  assert.match(view, /import \{ dateText, localDate, localDateTime, pegaDateTime, timeZone \} from '\.\/dates';/);
  assert.match(view, /import dayjs from 'dayjs';/);
  assert.doesNotMatch(view, /toISOString\(\)\.slice\(0, 10\)/, 'no UTC day');
  assert.doesNotMatch(view, /onChange=\{\(_, text\) =>/, 'antd: no picker without a value');
  assert.match(view, /<AntdDatePicker [^>]*value=\{localDate\(read\("Whendate"\)\) \? dayjs\(localDate\(read\("Whendate"\)\)\) : null\} onChange=\{date => set\("Whendate"\)\(date \? dateText\(date\.toDate\(\)\) : ''\)\}/);
  assert.match(view, /<CarbonDatePicker datePickerType="single" value=\{localDate\(read\("Whendate"\)\) \?\? ''\} onChange=\{dates => set\("Whendate"\)\(dateText\(dates\[0\]\)\)\}>/);
  // Date-times: the stored ISO value shown in the Pega zone, written back as ISO UTC; times as HH:mm:ss — in every library.
  assert.equal(view.split('localDateTime(read("Whendatetime"))').length - 1, libraries.length);
  assert.equal(view.split('((input: string) => set("Whendatetime")(pegaDateTime("datetime", input)))').length - 1, libraries.length);
  assert.equal(view.split('((input: string) => set("Whentime")(pegaDateTime("time", input)))').length - 1, libraries.length);
  // Without dates: nothing extra.
  const plain = exportReactApp({ ...createDesign('blank'), root: { ...createNode('column'), children: [{ ...createNode('input'), property: 'Free' }] } });
  // Without date fields only the zone is imported ("{.Property}" date-times in text use it; live 2026-12-05).
  assert.ok(plain['src/dates.ts'] && plain['src/StudioView.tsx'].includes("import { timeZone } from './dates';"));
});

test('exported view: a field its condition hides drops the value typed before, like Pega\'s own fields (E18, probe 8)', async () => {
  const rules = await import('./rules.ts');
  const { stripTypeScriptTypes } = await import('node:module');
  const decision = { ...createNode('select'), id: 'decision', text: 'Decision', property: 'Decision', detail: 'Approve\nReject' };
  const reason = { ...createNode('input'), id: 'reason', text: 'Reason', property: 'Reason', rules: { visible: { match: 'all' as const, when: [{ property: 'Decision', op: 'is' as const, value: 'Reject' }] } } };
  const inside = { ...createNode('input'), id: 'inside', text: 'Detail', property: 'Detail' };
  const card = { ...createNode('card'), id: 'card', rules: { visible: { match: 'all' as const, when: [{ property: 'Decision', op: 'is' as const, value: 'Reject' }] } }, children: [inside] };
  const design = { ...createDesign('blank'), root: { ...createNode('column'), children: [decision, reason, card] } } as Design;
  const view = exportReactApp(design)['src/StudioView.tsx'];
  const constant = (name: string) => new RegExp(`const ${name}(?:: [^=]+)? = ([\\s\\S]*?);\\n(?:/\\*\\*|export)`).exec(view)![1];
  const start = view.indexOf('export function withoutHidden(');
  const helpers = [view.slice(view.indexOf('export function valueOf('), view.indexOf('\n}\n', view.indexOf('export function valueOf(')) + 3), view.slice(start, view.indexOf('\n}\n', start) + 3)].join('\n');
  const code = stripTypeScriptTypes(`const LIST_KEYS = {};\nconst RULES = ${constant('RULES')};\nconst HIDABLE = ${constant('HIDABLE')};\n${helpers}`).replace(/export function/g, 'function');
  const withoutHidden = new Function('ruleState', 'whenOf', `${code}; return withoutHidden;`)(rules.ruleState, (context?: { summary_of_when_conditions__?: unknown }) => rules.sentWhens(context?.summary_of_when_conditions__)) as (values: object, context?: object) => object;
  // Shown: typed values stay.
  assert.deepEqual(withoutHidden({ Decision: 'Reject', Reason: 'Too salty', Detail: 'More' }, {}), { Decision: 'Reject', Reason: 'Too salty', Detail: 'More' });
  // The user goes back up and approves: the hidden fields (directly, or inside a hidden card) lose what was typed.
  assert.deepEqual(withoutHidden({ Decision: 'Approve', Reason: 'Too salty', Detail: 'More' }, {}), { Decision: 'Approve' });
  // The case's own value decides when nothing was typed for the controlling field.
  assert.deepEqual(withoutHidden({ Reason: 'x' }, { Decision: 'Approve' }), {});
  assert.match(view, /const next = withoutHidden\(\{ \.\.\.latest\.current, \[property\]: value \}, context\);/);
});

test('exported view: withoutHidden keeps a property another visible part shows, and follows chained conditions (review)', async () => {
  const rules = await import('./rules.ts');
  const { stripTypeScriptTypes } = await import('node:module');
  const when = (property: string, op: 'is' | 'filled', value?: string) => ({ visible: { match: 'all' as const, when: [{ property, op, ...(value ? { value } : {}) }] } });
  const notes = { ...createNode('input'), id: 'notes', text: 'Notes', property: 'Notes' };
  const notesAgain = { ...createNode('textarea'), id: 'notes2', text: 'Notes again', property: 'Notes', rules: when('Decision', 'is', 'Reject') };
  const reason = { ...createNode('input'), id: 'reason', text: 'Reason', property: 'Reason', rules: when('Decision', 'is', 'Reject') };
  const extra = { ...createNode('input'), id: 'extra', text: 'Extra', property: 'Extra', rules: when('Reason', 'filled') };
  const decision = { ...createNode('select'), id: 'decision', text: 'Decision', property: 'Decision', detail: 'Approve\nReject' };
  const design = { ...createDesign('blank'), root: { ...createNode('column'), children: [decision, notes, notesAgain, reason, extra] } } as Design;
  const view = exportReactApp(design)['src/StudioView.tsx'];
  const constant = (name: string) => new RegExp(`const ${name}(?:: [^=]+)? = ([\\s\\S]*?);\\n(?:/\\*\\*|export)`).exec(view)![1];
  const start = view.indexOf('export function withoutHidden(');
  const helpers = [view.slice(view.indexOf('export function valueOf('), view.indexOf('\n}\n', view.indexOf('export function valueOf(')) + 3), view.slice(start, view.indexOf('\n}\n', start) + 3)].join('\n');
  const code = stripTypeScriptTypes(`const LIST_KEYS = {};\nconst RULES = ${constant('RULES')};\nconst HIDABLE = ${constant('HIDABLE')};\n${helpers}`).replace(/export function/g, 'function');
  const withoutHidden = new Function('ruleState', 'whenOf', `${code}; return withoutHidden;`)(rules.ruleState, (context?: { summary_of_when_conditions__?: unknown }) => rules.sentWhens(context?.summary_of_when_conditions__)) as (values: object, context?: object) => object;
  // Notes is still shown by the plain input: kept. Reason hidden → dropped; then Extra (shown when Reason is filled) too.
  assert.deepEqual(withoutHidden({ Decision: 'Approve', Notes: 'Keep me', Reason: 'Too salty', Extra: 'x' }, {}), { Decision: 'Approve', Notes: 'Keep me' });
});

test('exported view: "{.Property}" in any part a person reads shows the case value, never the placeholder (E12)', async () => {
  const parts: StudioNode[] = [
    { ...createNode('heading'), text: 'Recipe {.RecipeTitle}' },
    { ...createNode('button'), text: 'Open {.pyID}' },
    { ...createNode('alert'), text: 'Status', detail: 'Now {.pyStatusWork}' },
    { ...createNode('input'), text: 'Notes for {.RecipeTitle}', property: 'Notes', helper: 'Saved on {.pyID}' },
    { ...createNode('metric'), text: '{.Servings}', detail: 'Servings' },
    { ...createNode('casesummary'), text: 'Case {.pyID}' },
  ];
  for (const library of ['shadcn', 'mui', 'antd', 'mantine'] as const) {
    const design = { ...createDesign('blank'), root: { ...createNode('column'), children: parts.map(part => ({ ...part, library })) } } as Design;
    const view = exportReactApp(design)['src/StudioView.tsx'];
    // Every placeholder is read at run time through fill(); none is left as literal JSX text.
    for (const text of ['Recipe {.RecipeTitle}', 'Open {.pyID}', 'Now {.pyStatusWork}', 'Notes for {.RecipeTitle}', 'Saved on {.pyID}', '{.Servings}']) assert.ok(view.includes(`fill(${JSON.stringify(text)})`), `${library}: ${text}`);
    assert.doesNotMatch(view.replace(/fill\("[^"]*"\)/g, '').replace(/CASE_NODES: Record<string, any> = [\s\S]*?\n};/, '').replace(/const FORM_FIELDS: .*\n/, ''), /\{\.(RecipeTitle|pyID|pyStatusWork|Servings)\}/, library);
    // The case widget's sample is filled too (filledMarkup) until live data arrives.
    assert.match(view, /filledMarkup\(CASE_NODES\["[^"]+"\], read\)/);
  }
  // fill() itself: the entered value, else the case's; objects and missing values show nothing.
  const view = exportReactApp({ ...createDesign('blank'), root: { ...createNode('column'), children: [parts[0]] } } as Design)['src/StudioView.tsx'];
  const line = view.split('\n').find(text => text.includes('const fill = '))!;
  const { stripTypeScriptTypes } = await import('node:module');
  const fill = new Function('read', `${stripTypeScriptTypes(line)}; return fill;`)((property: string) => ({ RecipeTitle: 'Soup', Page: { A: 1 } } as Record<string, unknown>)[property]) as (text: string) => string;
  assert.equal(fill('Recipe {.RecipeTitle}'), 'Recipe Soup');
  assert.equal(fill('{.Page} {.Missing}!'), ' !');
});

test('exported view: a metric bound to a property keeps its design; only the value comes from the case (E17)', () => {
  const metric = { ...createNode('metric'), id: 'm1', text: '128', detail: 'Servings', tone: 'green' as const, color: '#123456', property: 'Servings', options: { ...createNode('metric').options, target: 'case:{.ParentID}' } };
  const plain = { ...createNode('metric'), id: 'm2', text: '94%', detail: 'SLA', tone: 'red' as const };
  const view = exportReactApp({ ...createDesign('blank'), root: { ...createNode('column'), children: [metric, plain] } } as Design)['src/StudioView.tsx'];
  const bound = view.split('\n').find(line => line.includes('read("Servings")'))!;
  assert.ok(bound, 'reads the bound property');
  assert.match(bound, /<p style=\{\{ margin: 0, fontSize: 14, opacity: 0\.7 \}\}>\{"Servings"\}<\/p>/, 'its own label line, not the sample value');
  assert.match(bound, /fontSize: 30, fontWeight: 700, color: "var\(--success\)"/, 'the design\'s tone');
  assert.match(bound, /"color":"#123456"/, 'the design\'s own styling');
  assert.match(bound, /Intl\.NumberFormat/);
  assert.match(bound, /\|\| '—'/);
  assert.doesNotMatch(bound, /128/, 'never the design sample');
  assert.match(view, /clickOn\("case:\{\.ParentID\}"\)/, '"When clicked" stays');
  assert.match(view, /\{"94%"\}<\/p>/);
  assert.match(view, /color: "var\(--destructive\)"/, 'unbound metrics get their tone too');
});

test('exported view: buttons, links, menus, quick links and dialogs run their target; interactive parts are real controls (E13–E16)', async () => {
  const { readFileSync } = await import('node:fs');
  const { STUDIO_ACTIVE_TSX } = await import('./runtime/studio-active-source.ts');
  assert.equal(STUDIO_ACTIVE_TSX, readFileSync(new URL('./runtime/StudioActive.tsx', import.meta.url), 'utf8'), 'studio-active-source.ts is in sync (npm run sync:runtime)');
  // The search box names no example ID; the App shell's former default hint shows as plain "Case ID" (live 2026-12-23).
  const hint = /export function searchHint[\s\S]*?\n\}/.exec(STUDIO_ACTIVE_TSX)?.[0] ?? '';
  const searchHint = new Function(`${hint.replace(/^export /, '').replace(/: string \| undefined\): string/, ')').replace('(detail', '(detail')}; return searchHint;`)() as (detail?: string) => string;
  assert.equal(searchHint('Case ID, for example C-1001'), 'Case ID');
  assert.equal(searchHint(undefined), 'Case ID');
  assert.equal(searchHint('Claim number'), 'Claim number');
  assert.ok(!/for example RC-44/.test(STUDIO_ACTIVE_TSX));
  const parts: StudioNode[] = [
    { ...createNode('button'), id: 'b1', text: 'Escalate', detail: 'action:Escalate' },
    { ...createNode('button'), id: 'b2', text: 'Plain', detail: '' },
    { ...createNode('link'), id: 'l1', text: 'Parent', detail: 'case:{.ParentID}' },
    { ...createNode('menubutton'), id: 'm1', text: 'More', detail: 'Approve | action:Approve\nDocs | https://example.com' },
    { ...createNode('quicklinks'), id: 'q1', text: 'Go to', detail: 'Parent | The parent case | case:{.ParentID}' },
    { ...createNode('dialog'), id: 'd1', text: 'Close case', detail: 'Sure?\nClose|Keep\naction:CloseCase' },
    { ...createNode('carousel'), id: 'c1' }, { ...createNode('tree'), id: 't1' }, { ...createNode('toast'), id: 'o1' },
    { ...createNode('datatable'), id: 'tb', source: { ...defaultSource('datatable'), dataPage: 'D_Cases' } },
  ];
  for (const library of ['shadcn', 'mui', 'antd', 'carbon'] as const) {
    const files = exportReactApp({ ...createDesign('blank'), root: { ...createNode('column'), children: parts.map(part => ({ ...part, library })) } } as Design);
    const view = files['src/StudioView.tsx'];
    // A button with a target: the library's own button with a click (E13); one without stays as designed.
    assert.match(view, /onClick=\{\(\) => clickOn\("action:Escalate"\)\}/, library);
    assert.equal((view.match(/clickOn\(/g) ?? []).length, 1, `${library}: only the button with a target calls clickOn`);
    // Interactive kinds (E14–E16): the shared runtime, "{.Property}" filled first, the app's act passed on.
    for (const id of ['l1', 'm1', 'q1', 'd1', 'c1', 't1', 'o1']) assert.ok(view.includes(`<ActivePart node={{ ...ACTIVE_NODES["${id}"], text: fill(ACTIVE_NODES["${id}"].text), detail: fill(ACTIVE_NODES["${id}"].detail) }}`), `${library}: ${id}`);
    assert.match(view, /act=\{appAct\}/);
    assert.match(view, /const appAct = \(liveCase as \{ act\?: \(target: string, label: string\) => string \} \| undefined\)\?\.act;/);
    // A table row's case action goes to the app's act too (not only "open the case").
    assert.match(view, /appAct=\{appAct\} \/>/);
    assert.match(view, /if \(appAct\) \{ const note = appAct\(target, label\); if \(note\) console\.warn\(note\); return; \}/);
    // clickOn: {.Property} filled, the app decides, a note when nothing can open it.
    assert.match(view, /const filled = fill\(target\)\.trim\(\);/);
    assert.match(view, /if \(appAct\) \{ tell\(filled, appAct\(filled, ''\)\); return; \}/);
    assert.match(view, /const tell = \(target: string, note: string\) => \{ setClickNote\(note\); \};/, 'no toast after actions: only the note');
    assert.equal(files['src/StudioActive.tsx'], STUDIO_ACTIVE_TSX);
    assert.ok(files['src/rich.ts'], 'the studio markup ships for the dialog, popover and toast');
  }
  // A toast shown after an action: clickOn tells it what happened (StudioActive's announce, which runActive calls too).
  const after = parts.map(part => part.id === 'o1' ? { ...part, options: { ...part.options, show: 'action' } } : part);
  const view = exportReactApp({ ...createDesign('blank'), root: { ...createNode('column'), children: after } } as Design)['src/StudioView.tsx'];
  assert.match(view, /import \{ ActivePart, announce \} from '\.\/StudioActive';/);
  assert.match(view, /const tell = \(target: string, note: string\) => \{ setClickNote\(note\); announce\(\{ ok: !note, label: target, message: note \}\); \};/);
  assert.match(STUDIO_ACTIVE_TSX, /announce\(\{ ok: !note, label, message: note \}\);/);
});

test('exported view: a rating bound to a property is a field (one radio per star), empty on a Pega backend until rated (live RC-13022)', () => {
  const design = { ...createDesign('blank'), root: { ...createNode('column'), children: [{ ...createNode('rating'), id: 'r', property: 'Servings', text: 'Servings', value: 4 }] } } as Design;
  const view = exportReactApp(design)['src/StudioView.tsx'];
  assert.match(view, /<Label id=\{"[^"]+-label"\}>/);
  assert.match(view, /role="radiogroup" aria-labelledby=\{"[^"]+-label"\} aria-required=\{rule\("r", false\)\.required\}/);
  // One tab stop (the chosen star, else the first), arrow keys move and choose, a second click clears an optional rating.
  assert.match(view, /tabIndex=\{Number\(read\("Servings"\) \?\? \(context \? 0 : 4\)\) === star \|\| \(Number\(read\("Servings"\) \?\? \(context \? 0 : 4\)\) < 1 && star === 1\) \? 0 : -1\}/);
  assert.match(view, /ArrowRight: Math\.min\(5, star \+ 1\)/);
  assert.match(view, /=== star && !\(rule\("r", false\)\.required\) \? '' : star\)/);
  assert.match(view, /text-primary/);
  // The design's sample (4) only without a case (the prototype); on a Pega backend an empty case value is no stars.
  assert.match(view, /Number\(read\("Servings"\) \?\? \(context \? 0 : 4\)\)/);
  assert.doesNotMatch(view, /4 of 5 stars/);
});

test('a Pega When rule hides a heading, a card (and the fields inside) and locks a field in the exported app', () => {
  const heading = { ...createNode('heading'), id: 'head', text: 'Advanced', rules: { pega: { visible: '@W IsAdvanced' } } };
  const inside = { ...createNode('input'), id: 'in', text: 'Inside', property: 'Inside' };
  const card = { ...createNode('card'), id: 'box', rules: { pega: { visible: '@W IsAdvanced' } }, children: [inside] };
  const locked = { ...createNode('input'), id: 'lock', text: 'Locked', property: 'Locked', rules: { pega: { readOnly: '@W IsLocked' } } };
  const design = { ...createDesign('blank'), root: { ...createNode('column'), children: [heading, card, locked] } } as Design;
  const view = exportReactApp(design)['src/StudioView.tsx'];
  assert.match(view, /\{rule\("head"\)\.visible && \(/);
  assert.match(view, /\{rule\("box"\)\.visible && \(/);
  assert.match(view, /disabled=\{rule\("lock"\)\.readOnly\}/);
  assert.match(view, /"property":\s*"Inside",\s*"within":\s*\[\s*"box"\s*\]/);
});

test('exported view: an inline edit bound to case properties shows their values and saves the changed ones into the step (live RC-17001)', () => {
  const edit = { ...createNode('inlineedit'), id: 'ie', text: 'Notes', detail: 'Summary | — | .RecipeSummary\nCooking notes | — | .CookingDetails.CookingNotes\nPlain | sample' };
  const design = { ...createDesign('blank'), root: { ...createNode('column'), children: [edit] } } as Design;
  const view = exportReactApp(design)['src/StudioView.tsx'];
  assert.match(view, /<InlineEditBox title=\{"Notes"\} fields=\{\[\{"label":"Summary","sample":"—","property":"RecipeSummary"\},\{"label":"Cooking notes","sample":"—","property":"CookingDetails\.CookingNotes"\},\{"label":"Plain","sample":"sample","property":""\}\]\} read=\{read\} set=\{onChange \? set : undefined\} \/>/);
  assert.match(view, /function InlineEditBox\(/);
  // Only values that changed go into the step (an untouched line of a property outside the step is not sent).
  assert.ok(view.includes("if ((draft[field.property] ?? '') !== text(read(field.property))) set(field.property)(draft[field.property])"));
  // Its properties are drawn by the design: Pega's own form does not show them a second time.
  assert.match(view, /"drawn":\[[^\]]*"RecipeSummary"[^\]]*"CookingDetails\.CookingNotes"/);
  // Without a bound line it stays the design's picture.
  const plain = exportReactApp({ ...createDesign('blank'), root: { ...createNode('column'), children: [{ ...edit, detail: 'Plain | sample' }] } } as Design)['src/StudioView.tsx'];
  assert.doesNotMatch(plain, /InlineEditBox/);
});

test('exported app: a step or case action Pega cannot open offers the way back to the case (live: unknown action)', async () => {
  const { portalAppSource } = await import('./portal-export.ts');
  const app = portalAppSource({ name: 'Recipe', caseTypeID: 'X-Work-Recipe', stages: [] }, [], ['Screen1'], 'D_List', 'test');
  assert.ok(app.includes("{loaded.error && !live && caseID ? <footer className=\"studio-flow-actions\"><button className=\"secondary\" onClick={() => open({ name: 'case', id: caseID })}>Back to the case</button></footer> : null}"));
});

test('exported apps show case date-times in the signed-in user\'s Pega time zone everywhere (live 2026-12-05: New York profile, London browser)', async () => {
  const { exportReactApp } = await import('./react-export.ts');
  const { createDesign: create, createNode: node } = await import('./studio.ts');
  const design = create('blank');
  design.root = { ...node('column'), children: [{ ...node('text'), text: 'Created {.pxCreateDateTime}' }] };
  const app = exportReactApp(design);
  assert.ok(app['src/dates.ts'], 'every export ships dates.ts');
  assert.match(app['src/StudioView.tsx'], /import \{ timeZone \} from '\.\/dates';/);
  assert.ok(app['src/StudioView.tsx'].includes('new Date(String(value)).toLocaleString(undefined, { timeZone: timeZone() })'), '{.Property} date-times use the zone');
  const { readFileSync } = await import('node:fs');
  const portal = readFileSync(new URL('./portal-export.ts', import.meta.url), 'utf8');
  assert.ok(portal.includes('date.toLocaleString(undefined, { ...style, timeZone: timeZone() })'), 'worklist, history and Pulse times use the zone');
  assert.ok(!/date\.toLocaleString\(\); \};/.test(portal), 'no browser-zone shortcut left');
});

test('warn only (item 5): the exported app shows "warn when" under the field, described by it, never a problem', () => {
  const warned = { ...createNode('input'), id: 'notes', text: 'Notes', property: 'Notes', rules: { warn: { match: 'all' as const, when: [{ property: 'Notes', op: 'is' as const, value: 'warn' }] }, warnMessage: 'Check these notes' } };
  const view = exportReactApp({ ...createDesign('blank'), root: { ...createNode('column'), children: [warned] } })['src/StudioView.tsx'];
  assert.ok(view.includes('<FieldProblem id="notes" property="Notes" problem={problemOf("notes", "Notes", fill("Notes"), false)} warning={warningOf("notes")}>'));
  assert.match(view, /^import \{ fieldWarning, formProblems, ruleState, sentWhens, valueProblem \} from '\.\/rules';/m);
  assert.ok(view.includes("const warningOf = (id: string) => { const state = rule(id); return state.visible && !state.readOnly ? fieldWarning(RULES[id], get, whenOf(context)) : ''; };"));
  assert.ok(view.includes("if (warned) { control.setAttribute('aria-describedby', [...others, warningId].join(' ')); return; }"));
  assert.ok(view.includes('<p id={warningId} className="studio-warning" role="status">'));
  // problemsOf (what stops a Submit) never reads the warning.
  assert.doesNotMatch(view.slice(view.indexOf('export function problemsOf'), view.indexOf('export default function StudioView')), /fieldWarning|warningOf/);
  // A design without warnings keeps its old import line.
  const plain = exportReactApp({ ...createDesign('blank'), root: { ...createNode('column'), children: [{ ...createNode('input'), id: 'p', property: 'P' }] } })['src/StudioView.tsx'];
  assert.match(plain, /^import \{ formProblems, ruleState, sentWhens, valueProblem \} from '\.\/rules';/m);
  assert.doesNotMatch(plain, /warningOf/);
});

test('react app export: a required label never puts a readable star into the field name (live 2026-12-21: "Recipe title *")', async () => {
  const ts = (await import('typescript')).default;
  for (const library of ['shadcn', 'carbon', 'bootstrap', 'antd', 'mantine'] as const) {
    const design = createDesign('application');
    design.library = library;
    const field = { ...createNode('input'), text: 'Recipe title', required: true };
    const area = { ...createNode('textarea'), text: 'Notes', required: true };
    const when = { ...createNode('date'), text: 'When', required: true, options: { ...createNode('date').options, type: 'datetime' } };
    const day = { ...createNode('date'), text: 'Day', required: true };
    const range = { ...createNode('slider'), text: 'Amount', required: true };
    const pick = { ...createNode('select'), text: 'Pick', required: true };
    const level = { ...createNode('togglegroup'), text: 'Level', required: true };
    design.root.children = [field, area, when, day, pick, level, range];
    const view = exportReactApp(design)['src/StudioView.tsx'];
    const diagnostics = ts.transpileModule(view, { reportDiagnostics: true, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).diagnostics ?? [];
    assert.deepEqual(diagnostics.map(item => ts.flattenDiagnosticMessageText(item.messageText, '\n')), [], `${library}: the view parses`);
    assert.ok(!/["'`] ?\*["'`]|> \*</.test(view.replace(/<span aria-hidden="true"[^>]*> \*<\/span>/g, '')), `${library}: every star is aria-hidden`);
    assert.match(view, /aria-hidden="true"[^>]*> \*<\/span>/, `${library}: the star is still drawn`);
    if (library === 'antd') {
      assert.ok(!/Form\.Item[^>]*\srequired=/.test(view), 'antd: no CSS star from Form.Item required');
      assert.ok((view.match(/clip: 'rect\(0 0 0 0\)'[^>]*> \(required\)<\/span>/g) ?? []).length >= 4, 'antd: hidden "(required)" in the labels');
    }
    if (library === 'mantine') assert.match(view, /<MantineVisuallyHidden> \(required\)<\/MantineVisuallyHidden>/, 'mantine: the toggle group says it hidden');
    if (library === 'bootstrap') {
      assert.match(view, /as="textarea"[^\n]*\srequired=\{/, 'bootstrap: textarea carries required');
      assert.match(view, /<BsForm\.Select required=\{/, 'bootstrap: select carries required');
      assert.match(view, /className="visually-hidden"> \(required\)/, 'bootstrap: range says it hidden');
    }
    if (library === 'carbon') { assert.match(view, /labelText=\{<>/, 'carbon: label is a node'); assert.equal((view.match(/labelText=\{<>[^\n]*?<\/>\} required=\{/g) ?? []).length >= 4, true, 'carbon: the controls carry required'); assert.match(view, /cds--visually-hidden"> \(required\)/, 'carbon: the date picker says it hidden'); }
    if (library === 'shadcn') assert.match(view, /sr-only"> \(required\)/, 'shadcn: a textarea without its own required says it hidden');
  }
});

test('react app export: a required group or slider says "required" once, in its own name (review leftovers 2026-12-21)', () => {
  const viewOf = (library: 'antd' | 'shadcn' | 'mantine') => {
    const design = createDesign('application');
    design.library = library;
    design.root.children = [
      { ...createNode('radio'), id: 'choice', text: 'Choice', detail: 'A\nB', required: true },
      { ...createNode('slider'), id: 'amount', text: 'Amount', required: true },
      { ...createNode('togglegroup'), id: 'level', text: 'Level', required: true },
      { ...createNode('rating'), id: 'stars', text: 'Stars', required: true },
      { ...createNode('input'), id: 'title', text: 'Title', required: true },
      { ...createNode('textarea'), id: 'notes', text: 'Notes', required: true },
      { ...createNode('select'), id: 'pick', text: 'Pick', detail: 'A\nB', required: true },
    ];
    return exportReactApp(design)['src/StudioView.tsx'];
  };
  const hiddenAnt = String.raw`<span style=\{\{ position: 'absolute'[^}]*\}\}> \(required\)<\/span>`;
  // Ant: the radio group and the slider handle are named by the label's span (its hidden "(required)" included), never by
  // an aria-label that would replace it.
  const ant = viewOf('antd');
  assert.match(ant, new RegExp(String.raw`label=\{<span id=\{"f-choice-label"\}><>\{"Choice"\}[^\n]*?${hiddenAnt}[^\n]*?</span>\}[^\n]*?<AntdRadio\.Group aria-labelledby=\{"f-choice-label"\}`), 'antd: radio group labelled by its label');
  assert.doesNotMatch(ant, /<AntdRadio\.Group aria-label=/, 'antd: no aria-label overriding the label');
  assert.match(ant, new RegExp(String.raw`label=\{<span id=\{"f-amount-label"\}><>\{"Amount"\}[^\n]*?${hiddenAnt}[^\n]*?</span>\}[^\n]*?<AntdSlider ariaLabelledByForHandle=\{"f-amount-label"\}`), 'antd: slider handle labelled by its label');
  // shadcn: the toggle group is labelled by its label; the rating's radiogroup says required by aria-required only.
  const shadcn = viewOf('shadcn');
  assert.match(shadcn, /<Label id=\{"f-level-label"\}>\{"Level"\}[^\n]*?<span className="sr-only"> \(required\)<\/span><\/>\}<\/Label><div role="group" aria-labelledby=\{"f-level-label"\}/, 'shadcn: toggle group labelled by its label');
  assert.doesNotMatch(shadcn, /role="group" aria-label=/, 'shadcn: toggle group has no aria-label of its own');
  const stars = shadcn.match(/<Label id=\{"f-stars-label"\}>.*?<\/Label><div role="radiogroup" aria-labelledby=\{"f-stars-label"\} aria-required=\{[^}]+\}/)?.[0] ?? '';
  assert.ok(stars, 'shadcn: rating radiogroup with aria-required');
  assert.equal((stars.match(/\(required\)|aria-required/g) ?? []).length, 1, 'shadcn: rating says required once');
  assert.match(stars, /<span aria-hidden="true" className="text-destructive"> \*<\/span>/, 'shadcn: rating star still drawn');
  // Mantine: `required` (native required / aria-required, asterisk aria-hidden by Mantine), never withAsterisk.
  const mantine = viewOf('mantine');
  assert.doesNotMatch(mantine, /withAsterisk/, 'mantine: no star-only withAsterisk');
  // Every non-input Ant control is named by its label's span, and that label has no htmlFor pointing nowhere.
  for (const [id, control] of [['stars', 'div role="radiogroup" aria-labelledby'], ['level', 'AntdSegmented aria-labelledby'], ['choice', 'AntdRadio\\.Group aria-labelledby'], ['amount', 'AntdSlider ariaLabelledByForHandle']]) {
    assert.match(ant, new RegExp(`label=\\{<span id=\\{"f-${id}-label"\\}>[^\\n]*?</span>\\} style=\\{\\{ margin: 0 \\}\\}><${control}=\\{"f-${id}-label"\\}`), `antd: ${id} named by its label, no htmlFor`);
  }
  // Mantine slider thumb and rating are labelled by their label text; the rating says required by aria-required only.
  assert.match(mantine, /<MantineText id=\{"f-amount-label"\}[^>]*>\{"Amount"\}[^\n]*?<MantineVisuallyHidden> \(required\)<\/MantineVisuallyHidden><\/>\}<\/MantineText><MantineSlider thumbProps=\{\{ 'aria-labelledby': "f-amount-label" \}\}/);
  assert.match(mantine, /<MantineText id=\{"f-stars-label"\}[^>]*>\{"Stars"\}\{[^\n]*?> \*<\/span><\/>\}<\/MantineText><MantineRating role="radiogroup" aria-labelledby=\{"f-stars-label"\} aria-required=\{/);
  for (const tag of ['MantineTextInput type="text" label=\\{"Title"\\}', 'MantineTextarea label=\\{"Notes"\\}', 'MantineSelect label=\\{"Pick"\\}', 'MantineRadio\\.Group label=\\{"Choice"\\}']) assert.match(mantine, new RegExp(`<${tag}[^\\n]*? required=\\{rule\\(`), `mantine: ${tag} carries required`);
});

test('react app export: every required field kind in every library draws an aria-hidden star and says "required" once (cold review 2026-12-21)', () => {
  const fieldKinds = ['input', 'textarea', 'select', 'date', 'checkbox', 'switch', 'radio', 'slider', 'rating', 'tags', 'fileupload', 'togglegroup'];
  // These libraries' own components draw the star, aria-hidden, from their `required` prop (MUI FormLabel asterisk,
  // Fluent Label, Mantine InputLabel), so the generated line carries only `required`.
  const ownStar = new Set(['mui', 'pega', 'fluent', 'mantine']);
  // Known gaps outside the 2026-12-21 review's scope: no star or no required state yet.
  // The list must match exactly, so a new gap fails and a fixed one has to be taken off.
  const gaps = ['bootstrap:checkbox', 'bootstrap:radio', 'bootstrap:switch', 'carbon:checkbox', 'carbon:fileupload', 'carbon:radio', 'carbon:slider', 'carbon:switch', 'fluent:switch', 'mui:slider', 'mui:switch'];
  const found: string[] = [];
  for (const library of libraries) for (const kind of fieldKinds) {
    if (!supports(library, kind)) continue;
    for (const type of kind === 'date' ? ['date', 'datetime'] : ['']) {
      const design = createDesign('application');
      design.library = library;
      const node = { ...createNode(kind as never), id: 'k', text: 'Lbl', detail: 'A\nB', property: 'Prop', required: true };
      if (type) node.options = { ...node.options, type };
      design.root.children = [node];
      const line = exportReactApp(design)['src/StudioView.tsx'].split('\n').find(text => /^\s*<(?!FieldProblem)/.test(text) && text.includes('Lbl')) ?? '';
      assert.ok(line, `${library}:${kind}: the field is drawn`);
      const starred = /aria-hidden="true"[^>]*> \*</.test(line) || (ownStar.has(library) && / required=\{/.test(line));
      const says = (line.match(/ required=\{|aria-required=\{|\(required\)/g) ?? []).length;
      assert.doesNotMatch(line.replace(/<span aria-hidden="true"[^>]*> \*<\/span>/g, ''), /> \*<|["'`] ?\*["'`]/, `${library}:${kind}: no readable star`);
      if (!starred || says !== 1) found.push(`${library}:${kind}`);
    }
  }
  assert.deepEqual([...new Set(found)].sort(), gaps);
});

test('an empty row or column draws nothing in any export; one with a surface or height of its own is kept', async () => {
  const { exportFormTemplate, exportReactSdk, templateDefaults } = await import('./studio.ts');
  const { resolveTheme } = await import('./themes.ts');
  const design = createDesign('application');
  const field = (property: string) => ({ ...createNode('input'), name: property, text: property, property });
  const emptyRow = { ...createNode('row'), name: 'Gone', children: [] };
  const emptyColumn = { ...createNode('column'), name: 'Gone too', children: [] };
  const band = { ...createNode('row'), name: 'Band', children: [], background: '#eeeeff' };
  const tall = { ...createNode('row'), name: 'Tall', children: [], height: 40 };
  design.root = { ...design.root, children: [field('Before'), emptyRow, emptyColumn, band, tall, field('After')] as StudioNode[] };
  const app = exportReactApp(design)['src/StudioView.tsx'];
  assert.equal((app.match(/className="studio-columns"/g) ?? []).length, 2, 'only the band and the tall row');
  // The Pega template: the same boxes as without the empty row and column (the band and the tall row stay).
  const boxes = (item: Design) => (exportFormTemplate(item, resolveTheme(item.theme), templateDefaults(item))['index.tsx'].match(/studio-box-[a-z0-9]+/g) ?? []).length;
  const without = { ...design, root: { ...design.root, children: design.root.children.filter(child => child !== emptyRow && child !== emptyColumn) } };
  const withoutBand = { ...without, root: { ...without.root, children: without.root.children.filter(child => child !== band) } };
  assert.equal(boxes(design), boxes(without));
  assert.ok(boxes(without) > boxes(withoutBand), 'the band is drawn');
  const sdk = Object.values(exportReactSdk(design)).join('\n');
  assert.equal((sdk.match(/<div className="grid"/g) ?? []).length, 2);
  // An empty column that is a cell of a row keeps its place (a spacer), as on the canvas and in Run in Pega.
  const { droppedLayouts } = await import('./studio-model.ts');
  const spacer = { ...createNode('column'), name: 'Spacer', children: [] };
  const twoUp = { ...createNode('row'), name: 'Two up', children: [field('Left'), spacer, field('Right')] as StudioNode[] };
  const dropped = droppedLayouts({ ...design.root, children: [emptyRow, twoUp] as StudioNode[] });
  assert.ok(dropped.has(emptyRow.id) && !dropped.has(spacer.id) && !dropped.has(twoUp.id));
  // An empty layout with a surface (a glass or raised box) draws that box: kept (review 2026-12-23).
  const glass = { ...createNode('column'), name: 'Glass', children: [], interaction: { hover: '', enter: '', hide: [], sticky: false, tooltip: '', surface: 'glass' } } as StudioNode;
  assert.ok(!droppedLayouts({ ...design.root, children: [glass] }).has(glass.id));
});

test('Hold to confirm: a case or case action button runs only after a one-second hold, by pointer or Enter / Space', async () => {
  const { optionSchema } = await import('./rich.ts');
  const { stripTypeScriptTypes } = await import('node:module');
  assert.ok(optionSchema.button?.some(def => def.key === 'hold' && def.type === 'boolean' && /Exported app only/.test(def.help ?? '')));
  const design = createDesign('blank');
  const approve = { ...createNode('button'), id: 'b1', text: 'Approve claim', detail: 'action:pyApprove', options: { hold: true } } as StudioNode;
  const twin = { ...createNode('button'), id: 'b2', text: 'Approve too', detail: 'action:pyApprove', options: { hold: true } } as StudioNode;
  const link = { ...createNode('button'), id: 'b3', text: 'Docs', detail: 'https://example.com/x', options: { hold: true } } as StudioNode;
  const plain = { ...createNode('button'), text: 'Open', detail: 'case:M-1' } as StudioNode;
  design.root = { ...design.root, children: [approve, twin, link, plain] };
  const files = exportReactApp(design);
  const view = files['src/StudioView.tsx'];
  // Keyed by part id: two buttons with the same target hold on their own.
  assert.match(view, /<span className="studio-hold"(?: style=\{\{[^{}]*\}\})? data-holding=\{holding === "b1" \? 'true' : undefined\} \{\.\.\.holdOn\("b1", "action:pyApprove", "Approve claim"\)\}>/);
  assert.match(view, /\{holding === "b2" \? 'Keep holding…' : 'Press and hold'\}/);
  assert.doesNotMatch(view, /onClick=\{\(\) => clickOn\("action:pyApprove"\)\}/, 'no plain click on a held button');
  // A link is not held (a tab opened a second later is pop-up-blocked): it clicks as before.
  assert.match(view, /onClick=\{\(\) => clickOn\("https:\/\/example\.com\/x"\)\}/);
  assert.doesNotMatch(view, /holdOn\("b3"/);
  assert.match(view, /onClick=\{\(\) => clickOn\("case:M-1"\)\}/, 'other buttons click as before');
  assert.match(view, /^import \{ useEffect, useRef, useState \} from 'react';/m, 'the cleanup effect is imported');
  assert.match(files['src/index.css'], /\.studio-hold\[data-holding="true"\] \.studio-hold-bar i \{ width: 100%; transition: width 1s linear; \}/);
  assert.match(files['src/index.css'], /prefers-reduced-motion: reduce\) \{ \.studio-hold/);

  // Run the generated hold code with fake timers and hooks (not only its text).
  const start = view.indexOf("  const [holding, setHolding] = useState('');");
  const end = view.indexOf('  });', view.indexOf('  const holdOn = ')) + 5;
  const block = stripTypeScriptTypes(view.slice(start, end));
  const make = () => {
    let now = 0; let seq = 0; const timers = new Map<number, { at: number; fn: () => void }>();
    const listeners: Record<string, (() => void)[]> = {}; const effects: (() => (() => void) | void)[] = [];
    const ran: string[] = []; let answer = false; const asked: string[] = [];
    const win = { setTimeout: (fn: () => void, ms: number) => { timers.set(++seq, { at: now + ms, fn }); return seq; }, clearTimeout: (id: number) => { timers.delete(id); }, addEventListener: (type: string, fn: () => void) => { (listeners[type] ??= []).push(fn); }, removeEventListener: (type: string, fn: () => void) => { listeners[type] = (listeners[type] ?? []).filter(item => item !== fn); }, confirm: (text: string) => { asked.push(text); return answer; } };
    const doc = { addEventListener: win.addEventListener, removeEventListener: win.removeEventListener };
    const api = new Function('window', 'document', 'useState', 'useRef', 'useEffect', 'clickOn', 'fill', `${block}\nreturn holdOn;`)(
      win, doc, (value: unknown) => [value, () => undefined], (value: unknown) => ({ current: value }), (fn: () => (() => void) | void) => { effects.push(fn); },
      (target: string) => ran.push(target), (text: string) => text) as (id: string, target: string, label: string) => Record<string, (event?: unknown) => void>;
    const tick = (ms: number) => { now += ms; for (const [id, timer] of [...timers]) if (timer.at <= now) { timers.delete(id); timer.fn(); } };
    const el = { closest: () => null, hasPointerCapture: () => true, releasePointerCapture: () => { released++; } };
    let released = 0;
    return { on: api('b1', 'action:pyApprove', 'Approve claim'), tick, ran, effects, listeners, asked, setAnswer: (value: boolean) => { answer = value; }, el, released: () => released };
  };
  const down = (h: ReturnType<typeof make>) => h.on.onPointerDown({ isPrimary: true, button: 0, pointerId: 1, target: h.el });
  const key = (k: string, repeat = false) => ({ key: k, repeat, preventDefault: () => undefined });
  let h = make(); down(h); h.tick(999); assert.deepEqual(h.ran, [], 'not before one second'); h.tick(1); assert.deepEqual(h.ran, ['action:pyApprove']);
  assert.equal(h.released(), 1, 'touch capture released so sliding off ends the hold');
  h = make(); down(h); h.tick(500); h.on.onPointerUp(); h.tick(2000); assert.deepEqual(h.ran, [], 'released early');
  h = make(); down(h); h.tick(500); h.on.onPointerLeave(); h.tick(2000); assert.deepEqual(h.ran, [], 'moved off');
  h = make(); h.on.onKeyDown(key('Enter')); h.tick(600); h.on.onBlur(); h.tick(2000); assert.deepEqual(h.ran, [], 'Tab away mid-hold');
  h = make(); h.on.onKeyDown(key('Enter')); h.tick(600); h.on.onKeyDown(key('Enter', true)); h.tick(400); assert.deepEqual(h.ran, ['action:pyApprove'], 'key repeat does not restart the second');
  h = make(); const cleanup = h.effects[0]() as () => void; down(h); h.tick(500); h.listeners.blur[0](); h.tick(2000); assert.deepEqual(h.ran, [], 'window blur stops it');
  down(h); h.tick(500); cleanup(); h.tick(2000); assert.deepEqual(h.ran, [], 'unmount stops it'); assert.equal(h.listeners.blur.length, 0, 'listeners removed');
  h = make(); down(h); h.tick(1000); assert.equal(h.ran.length, 1); h.tick(5000); assert.equal(h.ran.length, 1, 'runs once');
  h = make(); h.on.onPointerDown({ isPrimary: true, button: 0, pointerId: 1, target: { ...h.el, closest: () => ({}) } }); h.tick(2000); assert.deepEqual(h.ran, [], 'pressing the hint does not start it');
  // A mouse click (detail 1) does nothing; an assistive click (detail 0) asks first.
  h = make(); h.on.onClick({ detail: 1 }); assert.deepEqual([h.ran, h.asked], [[], []]);
  h.on.onClick({ detail: 0 }); assert.deepEqual(h.ran, [], 'declined'); assert.match(h.asked[0], /^Approve claim: are you sure\?$/);
  h.setAnswer(true); h.on.onClick({ detail: 0 }); assert.deepEqual(h.ran, ['action:pyApprove'], 'confirmed');
  h = make(); h.setAnswer(true); h.on.onKeyDown(key(' ')); h.on.onKeyUp(key(' ')); h.on.onClick({ detail: 0 }); assert.deepEqual([h.ran, h.asked], [[], []], 'the click Space makes is not an assistive click');

  // Off: no hold code at all.
  design.root = { ...design.root, children: [plain] };
  const off = exportReactApp(design);
  assert.doesNotMatch(off['src/StudioView.tsx'], /holdOn|studio-hold/);
  assert.doesNotMatch(off['src/index.css'], /studio-hold/);
});

test('Hold to confirm on a free canvas: the button\'s place moves to the wrapper, so the bar and hint stay with it', () => {
  const design = createDesign('blank');
  const free = { ...createNode('free'), children: [{ ...createNode('button'), id: 'fb', text: 'Approve', detail: 'action:pyApprove', options: { hold: true }, x: 40, y: 60 } as StudioNode] } as StudioNode;
  design.root = { ...design.root, children: [free] };
  const view = exportReactApp(design)['src/StudioView.tsx'];
  const at = view.indexOf('<span className="studio-hold"');
  const tag = view.slice(at, view.indexOf('>', view.indexOf('holdOn(', at)));
  assert.match(tag, / style=\{\{[^{}]*"position":"absolute"/, 'position on the wrapper');
  const button = view.slice(view.indexOf('>', view.indexOf('holdOn(', at)) + 1, view.indexOf('<span className="studio-hold-bar"', at));
  assert.doesNotMatch(button, /"position":"absolute"/, 'not on the inner button');
});

