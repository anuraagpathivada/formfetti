import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement, Fragment } from 'react';
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { transpileModule, ModuleKind, JsxEmit, createSourceFile, ScriptTarget, forEachChild, isJsxOpeningElement, isJsxSelfClosingElement, isJsxAttribute } from 'typescript';
import type { Node as TypeScriptNode } from 'typescript';
import { boundComponentKey, exportBoundComponents, exportEmbeddedTimelines } from './pega-components.ts';
import { embeddedFieldKinds, exportEmbeddedFields } from './pega-fields.ts';
import { gaugeMarkup } from './gauge.ts';
import { exportEmbeddedGauges } from './pega-gauge.ts';
import {
  cloneNode, createDesign, createNode, exportBlueprint, findNode, flatten, insertNode,
  moveNode, parseDesign, removeNode, reorderNode, updateNode, kinds, exportReactSdk,
} from './studio.ts';
import { readableOn, resolveTheme, themeCss } from './themes.ts';

test('starter templates have valid structure and unique identifiers', () => {
  for (const id of ['customer', 'dashboard', 'application', 'blank'] as const) {
    const design = createDesign(id);
    assert.equal(parseDesign(JSON.parse(JSON.stringify(design))).name, design.name);
    const nodes = flatten(design.root);
    assert.equal(new Set(nodes.map(node => node.id)).size, nodes.length);
  }
});
test('insert, update, reorder, clone and remove do not mutate the source', () => {
  const root = createDesign('blank').root;
  const first = createNode('heading');
  const second = createNode('region');
  const added = insertNode(insertNode(root, root.id, first), root.id, second);
  assert.equal(root.children.length, 0);
  const updated = updateNode(added, first.id, { text: 'Updated' });
  assert.equal(first.text, 'Section heading');
  assert.equal(findNode(updated, first.id)?.text, 'Updated');
  const reordered = reorderNode(updated, second.id, -1);
  assert.equal(reordered.children[0].id, second.id);
  assert.equal(removeNode(reordered, second.id).children.length, 1);
  const cloned = cloneNode(added);
  assert.notEqual(cloned.id, root.id);
  assert.notEqual(cloned.children[0].id, first.id);
  assert.equal(cloned.children[0].text, first.text);
});
test('move preserves identity, removes the old occurrence and prevents cycles', () => {
  const root = createDesign().root;
  const first = root.children[0];
  const target = root.children[1].children[0];
  const moved = moveNode(root, first.children[0].id, target.id);
  assert.equal(flatten(moved).filter(node => node.id === first.children[0].id).length, 1);
  assert.equal(findNode(moved, first.id)?.children.length, first.children.length - 1);
  assert.equal(findNode(moved, target.id)?.children.at(-1)?.id, first.children[0].id);
  assert.throws(() => moveNode(root, first.id, first.children[0].id), /inside itself/);
  assert.throws(() => moveNode(root, root.id, target.id), /page cannot/);
  assert.throws(() => moveNode(root, first.id, first.children[0].children[0].id), /layout or card/);
});
test('import rejects unknown types, duplicate IDs, invalid numbers and leaf children', () => {
  const design = createDesign();
  assert.throws(() => parseDesign({ ...design, schemaVersion: 2 }), /schema version/);
  assert.throws(() => parseDesign({ ...design, root: { ...design.root, kind: 'script' } }), /Unknown/);
  assert.throws(() => parseDesign({ ...design, root: { ...design.root, padding: -1 } }), /padding/);
  assert.throws(() => parseDesign({ ...design, root: { ...design.root, children: [design.root.children[0], design.root.children[0]] } }), /unique/);
  assert.throws(() => parseDesign({ ...design, root: { ...design.root, children: [{ ...createNode('text'), children: [createNode('text')] }] } }), /Only layout/);
});
test('older designs are upgraded by the schema migration hook before they are checked', () => {
  const design = createDesign() as unknown as Record<string, unknown>;
  assert.equal(DESIGN_SCHEMA_VERSION, 1);
  // Nothing to migrate today: a version-1 design comes back unchanged.
  assert.equal(migrateDesign(design), design);
  // A pretend version-0 design gains its name through a migration, then reaches the target version.
  const old = { ...design, schemaVersion: 0, title: 'Old name' } as Record<string, unknown>;
  delete old.name;
  const migrated = migrateDesign(old, { 0: ({ title, ...rest }) => ({ ...rest, name: title }) }, 1);
  assert.equal(migrated.schemaVersion, 1);
  assert.equal(migrated.name, 'Old name');
  assert.equal('title' in migrated, false);
  // A version without a migration (or newer than the studio) stays as it is and parseDesign refuses it.
  assert.equal(migrateDesign({ ...design, schemaVersion: 7 }).schemaVersion, 7);
  assert.throws(() => parseDesign({ ...design, schemaVersion: 0 }), /schema version/);
  // parseDesign returns the migrated design (a migration registered for version 0 runs before the checks).
  DESIGN_MIGRATIONS[0] = ({ title, ...rest }) => ({ ...rest, name: title });
  try { assert.equal(parseDesign(old).name, 'Old name'); } finally { delete DESIGN_MIGRATIONS[0]; }
});
test('import limits document size and nesting depth', () => {
  const design = createDesign('blank');
  assert.throws(() => parseDesign({ ...design, root: { ...design.root, children: Array.from({ length: 501 }, () => createNode('text')) } }), /500/);
  let deep = createNode('column');
  for (let depth = 0; depth < 14; depth++) deep = { ...createNode('column'), children: [deep] };
  assert.throws(() => parseDesign({ ...design, root: deep }), /nested/);
});
test('blueprint exports stable matching region slots and draft Pega metadata', () => {
  const design = createDesign();
  // The template has one region; two more prove that several stay matched.
  design.root.children.push({ ...createNode('region'), name: 'Account information' }, { ...createNode('region'), name: 'Activity' });
  const files = exportBlueprint(design);
  assert.deepEqual(Object.keys(files), ['design.json', 'template.html', 'config.draft.json', 'INTEGRATION.txt']);
  const config = JSON.parse(files['config.draft.json']);
  assert.equal(config.type, 'Template');
  assert.equal(config.properties.length, 3);
  for (const property of config.properties) {
    assert.ok(files['template.html'].includes(`data-region="${property.name}"`));
    assert.equal(property.format, 'CONTENTPICKER');
  }
  assert.deepEqual(parseDesign(JSON.parse(files['design.json'])), design);
  assert.match(files['INTEGRATION.txt'], /NOT A DEPLOYABLE DX PACKAGE/);
  assert.throws(() => exportBlueprint(createDesign('blank')), /at least one Pega region/);
});
test('sizing and spacing are validated, exported, and older designs are upgraded', () => {
  const design = createDesign();
  const region = flatten(design.root).find(node => node.kind === 'region')!;
  const spacer = createNode('spacer');
  let root = updateNode(design.root, region.id, { width: 50, height: 240, marginTop: 24, marginBottom: 8, align: 'center' });
  root = insertNode(root, root.id, spacer);
  const html = exportBlueprint({ ...design, root })['template.html'];
  assert.match(html, /data-region="Region1"[^>]*style="width:50%;max-width:100%;min-height:15rem;margin-top:1.5rem;margin-bottom:0.5rem;align-self:center;justify-self:center;"/);
  assert.match(html, /class="studio-spacer" aria-hidden="true" style="min-height:2rem;"/);
  assert.throws(() => parseDesign({ ...design, root: updateNode(design.root, region.id, { width: 101 }) }), /width/);
  assert.throws(() => parseDesign({ ...design, root: updateNode(design.root, region.id, { width: 5 }) }), /width/);
  assert.throws(() => parseDesign({ ...design, root: updateNode(design.root, region.id, { marginTop: -1 }) }), /marginTop/);
  assert.throws(() => parseDesign({ ...design, root: updateNode(design.root, region.id, { align: 'diagonal' as never }) }), /alignment/);
  const legacy = JSON.parse(JSON.stringify(design));
  const strip = (node: Record<string, unknown>) => { for (const key of ['width', 'height', 'marginTop', 'marginBottom', 'align']) delete node[key]; (node.children as Record<string, unknown>[]).forEach(strip); };
  strip(legacy.root);
  const upgraded = parseDesign(legacy);
  assert.equal(upgraded.root.width, 0);
  assert.equal(upgraded.root.align, 'stretch');
});
test('node value: 999 is accepted for the counter and 1000 is refused (T0-8)', () => {
  const counter = createNode('counter');
  const withValue = (value: number) => parseDesign(JSON.parse(JSON.stringify({ ...createDesign('blank'), root: { ...createDesign('blank').root, children: [{ ...counter, value }] } })));
  assert.equal(withValue(999).root.children[0].value, 999);
  assert.throws(() => withValue(1000), /Invalid value value/);
  assert.throws(() => withValue(-1), /Invalid value value/);
});
test('export escapes text and attributes instead of allowing injected markup', () => {
  const design = createDesign();
  const region = flatten(design.root).find(node => node.kind === 'region')!;
  const heading = flatten(design.root).find(node => node.kind === 'heading')!;
  const root = updateNode(updateNode(design.root, region.id, { name: '"><script>alert(1)</script>' }), heading.id, { text: '<img src=x onerror=alert(1)>' });
  const html = exportBlueprint({ ...design, root })['template.html'];
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&lt;img'));
  assert.ok(html.includes('&quot;&gt;&lt;script&gt;'));
});

test('every component kind can be created, validated and exported', () => {
  const design = createDesign();
  let root = design.root;
  for (const kind of kinds) root = insertNode(root, root.id, createNode(kind));
  const full = parseDesign(JSON.parse(JSON.stringify({ ...design, root })));
  const html = exportBlueprint(full)['template.html'];
  assert.match(html, /<select/);
  assert.match(html, /role="switch"/);
  assert.match(html, /<progress max="100" value="60">/);
  const sdk = exportReactSdk(full);
  const tsx = sdk['CustomerOverviewView.tsx'];
  for (const name of ['Input', 'Select', 'Checkbox', 'Switch', 'RadioGroup', 'Slider', 'Tabs', 'Accordion', 'Table', 'Avatar', 'Alert', 'Progress']) {
    assert.ok(tsx.includes(`<${name}`), name);
  }
  assert.match(tsx, /from '@\/components\/ui\/radio-group'/);
  assert.match(tsx, /updateFieldValue/);
  assert.match(tsx, /pConn\.getValue\("\.FullName"\)/);
});
test('React SDK export binds fields, keeps regions in order and escapes text', () => {
  const design = createDesign('application');
  const heading = flatten(design.root).find(node => node.kind === 'heading')!;
  const root = updateNode(design.root, heading.id, { text: '"}<script>alert(1)</script>' });
  const files = exportReactSdk({ ...design, root });
  assert.deepEqual(Object.keys(files), ['LoanApplicationView.tsx', 'theme.css', 'fields.json', 'design.json', 'README.txt']);
  assert.match(files['README.txt'], /BEFORE REAL PEOPLE USE IT[\s\S]*Keep access rules in Pega/);
  const tsx = files['LoanApplicationView.tsx'];
  assert.ok(!tsx.includes('>"}<script>'));
  assert.ok(tsx.includes('{"\\"}<script>alert(1)</script>"}'));
  assert.match(tsx, /\{regions\[0\]\}/);
  const fields = JSON.parse(files['fields.json']);
  assert.ok(fields.some((field: { property: string; required: boolean }) => field.property === '.FullName' && field.required));
  assert.match(files['theme.css'], /\.studio-view \{[\s\S]*--primary: #27272a;/);
});
test('themes resolve, customise and validate', () => {
  assert.equal(resolveTheme({ theme: 'ocean', radius: 8, primary: '' }).primary, '#2563eb');
  const custom = resolveTheme({ theme: 'neutral', radius: 8, primary: '#ffcc00' });
  assert.equal(custom.primary, '#ffcc00');
  assert.equal(custom['primary-foreground'], readableOn('#ffcc00'));
  assert.equal(readableOn('#000000'), '#ffffff');
  assert.match(themeCss({ theme: 'midnight', radius: 12, primary: '' }, ':root', '--sc-'), /--sc-background: #09090b;[\s\S]*--sc-radius: 0.75rem;/);
  const design = createDesign();
  assert.throws(() => parseDesign({ ...design, theme: { theme: 'unknown', radius: 8, primary: '' } }), /theme/);
  assert.throws(() => parseDesign({ ...design, theme: { theme: 'ocean', radius: 8, primary: 'red;}' } }), /theme/);
  const legacy = JSON.parse(JSON.stringify(design));
  delete legacy.theme;
  assert.equal(parseDesign(legacy).theme.theme, 'constellation');
});

import { PegaClient, defaultPegaConfig, fieldsToCard, parseCaseTypes, parseFields, toContent } from './pega.ts';

test('component colours and variants validate and export', () => {
  const design = createDesign('customer');
  const button = createNode('button');
  Object.assign(button, { variant: 'secondary', background: '#123456', color: '#ffffff' });
  design.root = insertNode(design.root, design.root.id, button);
  const sdk = Object.values(exportReactSdk(design)).join('\n');
  assert.match(sdk, /variant="secondary"/);
  assert.match(sdk, /"background":"#123456"/);
  assert.match(Object.values(exportBlueprint(design)).join('\n'), /background:#123456/);
  assert.throws(() => parseDesign({ ...structuredClone(design), root: { ...design.root, children: [{ ...button, color: 'red' }] } }));
  design.theme.overrides = { secondary: '#ff0000' };
  assert.equal(resolveTheme(design.theme).secondary, '#ff0000');
  assert.throws(() => parseDesign({ ...design, theme: { ...design.theme, overrides: { secondary: 'nope' } } }));
});

test('DX API parsing builds bound fields and nested content', () => {
  assert.deepEqual(parseCaseTypes({ applicationCaseTypes: [{ ID: 'ORG-App-Work-Loan', name: 'Loan' }] }), [{ id: 'ORG-App-Work-Loan', name: 'Loan' }]);
  const fields = parseFields({ uiResources: { root: { type: 'View', children: [
    { type: 'TextInput', config: { value: '@P .FirstName', label: '@L First name', required: true } },
    { type: 'Dropdown', config: { value: '@P .Customer.Type', datasource: { source: [{ key: 'A', value: 'Retail' }] } } },
  ] }, resources: { fields: { FirstName: [{ type: 'Text' }], pyID: [{ type: 'Text' }], Amount: [{ type: 'Decimal', label: 'Amount' }] } } } });
  // Only the view's fields: the field catalogue (Amount) is used only when no view can be read (it is not on this form).
  assert.deepEqual(fields.map(field => [field.property, field.kind, field.required]), [['FirstName', 'input', true], ['Customer.Type', 'select', false]]);
  assert.deepEqual(parseFields({ uiResources: { resources: { fields: { Amount: [{ type: 'Decimal', label: 'Amount' }] } } } }).map(field => [field.property, field.type]), [['Amount', 'Decimal']]);
  const card = fieldsToCard({ id: 'X', name: 'Loan' }, fields);
  assert.equal(card.children[1].children[1].property, 'Customer.Type');
  assert.deepEqual(toContent({ FirstName: 'Al', 'Customer.Type': 'Retail', Empty: '' }), { FirstName: 'Al', Customer: { Type: 'Retail' } });
});

test('DX API client authenticates and creates a case', async () => {
  const calls: [string, RequestInit][] = [];
  const fake = async (url: string | URL | Request, init: RequestInit = {}) => {
    calls.push([String(url), init]);
    const body = String(url).endsWith('/token') ? { access_token: 'abc' } : { data: { caseInfo: { ID: 'L-1', status: 'New' } } };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  const client = new PegaClient({ ...defaultPegaConfig(), server: 'https://p.example', useProxy: false, clientId: 'id', username: 'u', password: 'p' }, fake as typeof fetch);
  await client.authenticate();
  const result = await client.createCase('Loan', { A: 1 });
  assert.equal(result.id, 'L-1');
  assert.equal(calls[0][0], 'https://p.example/prweb/PRRestService/oauth2/v1/token');
  assert.equal(calls[1][0], 'https://p.example/prweb/api/application/v2/cases?viewType=none');
  assert.equal((calls[1][1].headers as Record<string, string>).Authorization, 'Bearer abc');
});

import { DESIGN_MIGRATIONS, DESIGN_SCHEMA_VERSION, migrateDesign, placeFree, placeBeside, exportFormTemplate, exportSdkStarter, libraryOf, runPayload, templateDefaults, templateKey, templateRegions } from './studio.ts';
import { STATIC_RENDER_TSX, staticPart } from './pega-static.ts';
import { scopeCss } from '../pega-runner/scripts/static-css.mjs';
import { blueprintFiles } from './studio-export.ts';
import type { Kind, StudioNode } from './studio.ts';

test('library selection mixes Pega and shadcn per component', () => {
  const design = createDesign('application');
  assert.equal(design.library, 'shadcn');
  const field = flatten(design.root).find(item => item.kind === 'input')!;
  const table = createNode('table');
  assert.equal(libraryOf(design, field), 'shadcn');
  field.library = 'pega';
  assert.equal(libraryOf(design, field), 'pega');
  design.library = 'pega';
  table.library = 'pega';
  assert.equal(libraryOf(design, table), 'shadcn', 'non-Pega kinds always render with shadcn');
  const payload = runPayload(design, resolveTheme(design.theme), false, 'X');
  assert.equal(payload.library, 'pega');
  assert.ok(payload.fields.some(item => item.library === 'pega'));
  assert.match(exportSdkStarter(design, resolveTheme(design.theme), false)['README.txt'], /react-sdk-components 25\.1/);
  const legacy = structuredClone(design) as any;
  delete legacy.library;
  assert.equal(parseDesign(legacy).library, 'shadcn');
  assert.throws(() => parseDesign({ ...design, library: 'vuetify' }));
  // Other libraries apply where they have an equivalent component and fall back to shadcn otherwise.
  const mui = { ...design, library: 'mui' as const };
  assert.equal(libraryOf(mui, createNode('table')), 'mui');
  assert.equal(libraryOf(mui, createNode('kanban')), 'shadcn');
  assert.equal(libraryOf({ ...design, library: 'antd' }, createNode('rating')), 'antd');
});

test('every rich component validates, exports and renders static markup', async () => {
  const { richKinds, richMarkup } = await import('./rich.ts');
  const design = createDesign('blank');
  for (const kind of richKinds) design.root = insertNode(design.root, design.root.id, createNode(kind));
  const parsed = parseDesign(JSON.parse(JSON.stringify(design)));
  assert.equal(parsed.root.children.length, richKinds.length);
  for (const item of parsed.root.children) assert.ok(richMarkup(item).length > 20, item.kind);
  design.root = insertNode(design.root, design.root.id, createNode('region'));
  assert.ok(exportBlueprint(design)['template.html'].includes('Open cases'));
  const tsx = Object.entries(exportReactSdk(design)).find(([name]) => name.endsWith('.tsx'))![1];
  assert.ok(!/ class="/.test(tsx) && tsx.includes('className='));
});
test('component options are validated', () => {
  const design = createDesign('blank');
  const table = createNode('datatable');
  design.root = insertNode(design.root, design.root.id, table);
  const bad = JSON.parse(JSON.stringify(design));
  bad.root.children[0].options.pageSize = '7';
  assert.throws(() => parseDesign(bad), /Rows per page/);
  bad.root.children[0].options = { nope: true };
  assert.throws(() => parseDesign(bad), /Unknown option/);
  const old = JSON.parse(JSON.stringify(design));
  delete old.root.children[0].options;
  assert.equal(parseDesign(old).root.children[0].options.search, true);
});
test('rich markup escapes text and blocks unsafe URLs', async () => {
  const { richMarkup } = await import('./rich.ts');
  const image = { ...createNode('image'), text: '<script>', detail: 'javascript:alert(1)' };
  const html = richMarkup(image);
  assert.ok(!html.includes('<script>') && !html.includes('javascript:'));
});
test('design store saves, lists, versions and deletes', async () => {
  const data = new Map<string, string>();
  (globalThis as any).localStorage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k) };
  const store = await import('./store.ts');
  data.set('constellation-studio.design.v1', JSON.stringify(createDesign('dashboard')));
  const first = store.openInitial();
  assert.equal(first.design?.name, 'Operations dashboard');
  assert.equal(data.has('constellation-studio.design.v1'), false);
  store.saveDesign('b', createDesign('application'));
  assert.equal(store.listDesigns().length, 2);
  const edited = { ...first.design!, name: 'Edited' };
  store.commitVersion(first.id, first.design!, 'v1');
  store.commitVersion(first.id, edited, 'v2');
  assert.deepEqual(store.listVersions(first.id).map(v => v.message), ['v2', 'v1']);
  assert.match(store.diffSummary(first.design!, edited), /renamed/);
  store.deleteDesign(first.id);
  assert.equal(store.listDesigns().length, 1);
  assert.equal(store.listVersions(first.id).length, 0);
});

test('form template export is a valid Constellation FORM template with theme colours', () => {
  const design = createDesign('customer');
  const colors = resolveTheme({ ...design.theme, primary: '#123456' });
  const options = { ...templateDefaults(design), organization: 'my org', library: 'ui kit', name: 'account details!' };
  const key = templateKey(options);
  assert.equal(key, 'MyOrg_UiKit_AccountDetails');
  const files = exportFormTemplate(design, colors, options);
  const config = JSON.parse(files['config.json']);
  assert.equal(config.componentKey, key);
  assert.equal(config.type, 'Template');
  assert.equal(config.subtype, 'FORM');
  assert.ok(config.properties.some((p: any) => p.format === 'CONTENTPICKER'));
  assert.match(files['index.tsx'], /export default MyOrg_UiKit_AccountDetails;/);
  assert.doesNotMatch(files['index.tsx'], /withConfiguration/);
  assert.match(files['index.tsx'], /#123456/);
  assert.match(files['styles.ts'], /#123456/);
  for (const name of ['create-nonce.ts', 'PConnProps.d.ts', 'DetailsRender.tsx', 'DefaultForm.svg']) assert.ok(files[name], name);
});
test("form template caps field columns at Pega's 80 / 60 / 40 characters; full-width kinds stay full width", () => {
  const free = createDesign('blank');
  const blank = { ...free, root: { ...free.root, kind: 'column' as const } };
  const a = createNode('input'); const b = createNode('date'); const c = createNode('select');
  const lone = createNode('input'); const area = createNode('textarea');
  let root = insertNode(blank.root, blank.root.id, a);
  root = placeBeside(root, a.id, b, 'right');
  root = placeBeside(root, b.id, c, 'right');
  root = insertNode(root, root.id, lone);
  root = insertNode(root, root.id, area);
  const design = { ...blank, root };
  const styles = exportFormTemplate(design, resolveTheme(design.theme), templateDefaults(design))['styles.ts'];
  assert.match(styles, /max-width: 40ch;/, 'three columns: 40 ch per field');
  assert.match(styles, /max-width: 80ch;/, 'one column: 80 ch');
  assert.doesNotMatch(styles, /max-width: 60ch;/);
  const two = { ...design, root: { ...root, children: root.children.map(child => child.kind === 'row' ? { ...child, columns: 2, children: child.children.slice(0, 2) } : child) } };
  assert.match(exportFormTemplate(two, resolveTheme(two.theme), templateDefaults(two))['styles.ts'], /max-width: 60ch;/, 'two columns: 60 ch');
  const caps = [...styles.matchAll(/max-width: \d+ch;/g)].length;
  assert.ok(caps >= 2 && caps <= 3, 'the text area gets no cap');
});
test("a checkbox keeps the full form width like Pega's Default form (no character cap)", () => {
  const free = createDesign('blank');
  const blank = { ...free, root: { ...free.root, kind: 'column' as const } };
  const box = createNode('checkbox');
  const design = { ...blank, root: insertNode(blank.root, blank.root.id, box) };
  assert.doesNotMatch(exportFormTemplate(design, resolveTheme(design.theme), templateDefaults(design))['styles.ts'], /max-width: \d+ch;/);
});
test('placeBeside wraps siblings in a columns row and extends existing rows', () => {
  const page = createDesign('blank').root;
  const a = createNode('input'); const b = createNode('date'); const c = createNode('select');
  let root = insertNode(page, page.id, a);
  root = placeBeside(root, a.id, b, 'right');
  assert.equal(root.children[0].kind, 'row');
  assert.deepEqual(root.children[0].children.map(x => x.id), [a.id, b.id]);
  root = placeBeside(root, a.id, c, 'left');
  assert.deepEqual(root.children[0].children.map(x => x.id), [c.id, a.id, b.id]);
  assert.equal(root.children[0].columns, 3);
});

test('blank designs are a free canvas with absolutely positioned children', () => {
  const design = createDesign('blank');
  assert.equal(design.root.kind, 'free');
  const a = createNode('input'); const b = createNode('button');
  let root = placeFree(design.root, design.root.id, a, 40, 24);
  root = placeFree(root, design.root.id, b, 400, 24);
  root = placeFree(root, design.root.id, { ...b, w: 200 }, 400, 120);
  assert.equal(root.children.length, 2);
  assert.deepEqual([root.children[1].x, root.children[1].y, root.children[1].w], [400, 120, 200]);
  const next = parseDesign(structuredClone({ ...design, root }));
  assert.match(exportReactSdk(next)['StudioTemplate.tsx'] ?? Object.values(exportReactSdk(next)).join(''), /position.*absolute/);
  root = { ...root, children: [...root.children, { ...createNode('region'), x: 0, y: 300 }] };
  assert.match(exportBlueprint({ ...design, root })['template.html'], /left:0px;top:300px/);
});

test('published form includes budget range and timeline without any Pega regions', () => {
  const design = createDesign('blank');
  const range = { ...createNode('range'), text: 'Budget range', x: 24, y: 40, w: 360 };
  const timeline = { ...createNode('timeline'), detail: 'Application received | Today\nReview | Tomorrow', x: 400, y: 40, w: 320 };
  design.root.children = [range, timeline];
  const files = exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), mode: 'snapshot' });
  // The whole canvas is one static part drawn in the page (no frame, no style attributes: src/pega-static.ts).
  const canvas = JSON.parse(files['static-markup.json']).canvas as { html: string; css: string };
  assert.match(canvas.html, /Budget range/);
  assert.match(canvas.html, /Application received/);
  assert.doesNotMatch(canvas.html, /style=/);
  assert.match(canvas.css, /\[data-sb="\w+"\]\{[^}]*left:400px;top:40px;width:320px/);
  assert.match(canvas.html, /fieldset class="studio-sample" disabled/);
  assert.match(canvas.css, /^\.studio-static\[data-static="canvas"\]\{\s*--sc-/);
  assert.match(files['index.tsx'], /<StaticPart id='canvas' label='Studio design \(sample content\)' t=\{same\} \/>/);
  assert.doesNotMatch(files['index.tsx'], /<iframe|srcDoc|style=\{\{/);
  assert.equal((files['index.tsx'].match(/\{canvas\}/g) ?? []).length, 2);
  assert.match(files['index.tsx'], />\{children\}<\/Grid>/);
  assert.throws(() => exportBlueprint(design), /at least one Pega region/);
  range.text = '</iframe><script>alert("unsafe")</script>';
  const escaped = exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), mode: 'snapshot' });
  const escapedCanvas = JSON.parse(escaped['static-markup.json']).canvas.html as string;
  assert.doesNotMatch(escapedCanvas, /<script>/);
  assert.match(escapedCanvas, /&lt;script&gt;/);
});

test('editable publication exposes stable native regions instead of disabled canvas controls', () => {
  const design = createDesign('blank');
  const input = { ...createNode('input'), id: 'account-number', text: 'Account number', property: 'Account.Number', x: 24, y: 40, w: 360 };
  const timeline = { ...createNode('timeline'), id: 'events', text: 'Case history', x: 400, y: 40, w: 320 };
  design.root.children = [input, timeline, { ...createNode('heading'), text: '<script>not executable</script>' }];
  const files = exportFormTemplate(design, resolveTheme(design.theme), templateDefaults(design));
  const config = JSON.parse(files['config.json']);
  const regions = templateRegions(design);
  assert.deepEqual(config.properties.filter((p: { format: string }) => p.format === 'CONTENTPICKER').map((p: { name: string }) => p.name), ['Fields', ...regions.map(r => r.name)]);
  assert.equal(regions[0].label, 'Account number (.Account.Number)');
  // Layout is a class in the template's stylesheet, never an inline style (Pega's component rules, strict CSP).
  assert.match(files['styles.ts'], /\.studio-box-\w+ \{ [^}]*position: absolute; left: 24px; top: 40px; width: 360px;/);
  assert.doesNotMatch(files['index.tsx'], /style=\{/);
  assert.match(files['index.tsx'], /getRawMetadata/);
  assert.match(files['index.tsx'], /metadata.name.toLowerCase/);
  assert.doesNotMatch(files['index.tsx'], /<input|canvasDocument|fieldset|srcDoc/);
  assert.match(files['index.tsx'], /\\u003cscript>/);
  assert.match(files['index.tsx'], /DetailsRender child=\{child\}/);
  assert.ok(!('canvas.html' in files));
  assert.match(files['styles.ts'], /position: static !important/);
  assert.match(files['SETUP.txt'], /does not create case properties/);
  assert.equal(JSON.parse(files['BINDINGS.json'])[0].property, 'Account.Number');
  const timelineConfig = JSON.parse(files['TIMELINES.json'])[0];
  assert.equal(timelineConfig.nodeId, timeline.id);
  assert.ok(config.properties.some((p: { name: string }) => p.name === timelineConfig.properties.dataPageName));
  assert.match(files['index.tsx'], /dataPageName=\{props\./);
  design.root.children = [timeline, { ...input, text: 'Renamed' }];
  assert.equal(templateRegions(design)[0].name, regions[0].name);
  design.root.children = [{ ...input, id: 'a-b' }, { ...input, id: 'ab' }, { ...input, id: 'a_2d_b' }];
  assert.equal(new Set(templateRegions(design).map(r => r.name)).size, 3);
});

test('generated editable form renders reordered and sparse Pega regions without swapping bindings', () => {
  const design = createDesign('blank');
  // Named like a list region Record from Pega makes ("<Label> (.Property)", no property: never submitted).
  const first = { ...createNode('region'), name: 'Account number (.Account.Number)', id: 'account' };
  const second = { ...createNode('region'), name: 'Account type', id: 'type' };
  design.root.children = [first, second];
  const files = exportFormTemplate(design, resolveTheme(design.theme), templateDefaults(design));
  const output = transpileModule(files['index.tsx'], {
    compilerOptions: { module: ModuleKind.CommonJS, jsx: JsxEmit.ReactJSX }, fileName: 'index.tsx', reportDiagnostics: true,
  });
  assert.equal(output.diagnostics?.length, 0);
  const modules: Record<string, unknown> = {
    react: React, 'react/jsx-runtime': jsxRuntime,
    '@pega/cosmos-react-core': { Configuration: ({ children }: { children: React.ReactNode }) => createElement(Fragment, null, children), withConfiguration: (component: unknown) => component },
    './styles': { default: 'main' }, './create-nonce': {},
    // Shadow-root style target: outside a shadow root it renders its children unchanged.
    './shadow-styles': { default: ({ children }: { children: React.ReactNode }) => createElement(Fragment, null, children) },
    './static-render': { StaticPart: () => null, StaticUtilities: () => null },
    './DetailsRender': { default: () => createElement('output', null, 'Read-only value') },
  };
  const module = { exports: { default: (_props: { children: React.ReactNode; readOnly?: boolean }) => createElement(Fragment) } };
  new Function('require', 'module', 'exports', output.outputText)((name: string) => {
    assert.ok(name in modules, `Unexpected generated dependency: ${name}`);
    return modules[name];
  }, module, module.exports);
  const slots = templateRegions(design);
  const region = (name: string, value: string) => createElement(
    ({ label }: { label: string; getPConnect: () => { getRawMetadata: () => object } }) => createElement('input', { 'aria-label': label, defaultValue: value }),
    { key: name, label: value, getPConnect: () => ({ getRawMetadata: () => ({ name, children: [{}] }) }) },
  );
  const html = renderToStaticMarkup(createElement(module.exports.default, {
    children: [region(slots[1].name.toUpperCase(), 'TYPE'), region('Fields', 'EXTRA'), region(slots[0].name, 'ACCOUNT')],
  }));
  assert.ok(html.indexOf('value="ACCOUNT"') < html.indexOf('value="TYPE"'));
  assert.ok(html.indexOf('value="TYPE"') < html.indexOf('value="EXTRA"'));
  const sparse = renderToStaticMarkup(createElement(module.exports.default, { children: [region(slots[1].name, 'TYPE')] }));
  assert.match(sparse, /Add Account number \(\.Account\.Number\) in this region in App Studio/);
  assert.equal((sparse.match(/value="TYPE"/g) ?? []).length, 1);
  // No region named like a designed one, but Pega's Fields region has content: it fills that designed region (once).
  const moved = renderToStaticMarkup(createElement(module.exports.default, { children: [region(slots[1].name, 'TYPE'), region('Fields', 'EXTRA')] }));
  assert.doesNotMatch(moved, /Add Account number \(\.Account\.Number\) in this region in App Studio/);
  assert.equal((moved.match(/value="EXTRA"/g) ?? []).length, 1);
  assert.ok(moved.indexOf('value="EXTRA"') < moved.indexOf('value="TYPE"'), 'drawn at the first unmatched designed region');
  // A designed region left empty (Set up could not place a table there) while Pega's own field list shows its property
  // (a list keeps it in pagelistValue): drawn in the designed place, not under the form with the App Studio hint
  // (seen live on 26.1.1, 2026-12-08: Recipe Update's Ingredients).
  const listItem = (config: object, text: string) => ({ getPConnect: () => ({ getRawMetadata: () => ({ config }), getComponent: () => createElement('table', { 'data-list': text }) }) });
  const Stub = (_props: { getPConnect: () => unknown }) => null;
  const fieldsWithList = createElement(Stub, {
    key: 'Fields', getPConnect: () => ({ getRawMetadata: () => ({ name: 'Fields', children: [{}, {}] }), getChildren: () => [listItem({ pagelistValue: '@P .Account.Number' }, 'LIST'), listItem({ value: '@P .Other' }, 'OTHER')] }),
  });
  const emptyRegion = createElement(Stub, { key: slots[0].name, getPConnect: () => ({ getRawMetadata: () => ({ name: slots[0].name, children: [] }) }) });
  const listed = renderToStaticMarkup(createElement(module.exports.default, { children: [emptyRegion, region(slots[1].name, 'TYPE'), fieldsWithList] }));
  assert.doesNotMatch(listed, /Add Account number/, 'no App Studio hint where Pega shows the field');
  assert.equal((listed.match(/data-list="LIST"/g) ?? []).length, 1, 'the list is drawn once');
  assert.ok(listed.indexOf('data-list="LIST"') < listed.indexOf('value="TYPE"'), 'in the designed place');
  assert.ok(listed.indexOf('data-list="OTHER"') > listed.indexOf('value="TYPE"'), 'other extra fields stay below');
  // Pega's own reference to an embedded page's view whose fields the design places one by one: not drawn again below
  // (seen live on 26.1.1, 2026-12-08: Recipe Update's Cooking details twice).
  const placedRegion = createElement(Stub, { key: slots[1].name, getPConnect: () => ({ getRawMetadata: () => ({ name: slots[1].name, children: [{ config: { value: '@P .Account.Type' } }] }) }) });
  const refItem = { getPConnect: () => ({ getRawMetadata: () => ({ type: 'reference', config: { context: '.Account', name: 'pyPrimaryFields' } }), getComponent: () => createElement('fieldset', { 'data-ref': 'SUBVIEW' }) }) };
  const fieldsWithReference = createElement(Stub, { key: 'Fields', getPConnect: () => ({ getRawMetadata: () => ({ name: 'Fields', children: [{}, {}] }), getChildren: () => [refItem, listItem({ value: '@P .Other' }, 'OTHER')] }) });
  const referenced = renderToStaticMarkup(createElement(module.exports.default, { children: [placedRegion, fieldsWithReference] }));
  assert.doesNotMatch(referenced, /data-ref="SUBVIEW"/, 'the sub-view is not drawn twice');
  assert.match(referenced, /data-list="OTHER"/, 'other extra fields still show');
  const readOnly = renderToStaticMarkup(createElement(module.exports.default, { children: [region(slots[0].name, 'ACCOUNT')], readOnly: true }));
  assert.match(readOnly, /Read-only value/);
  assert.doesNotMatch(readOnly, /<input/);
});

test('every Studio kind exports a syntactically valid editable template', () => {
  for (const kind of kinds) {
    const design = createDesign('blank');
    design.root.children = [createNode(kind)];
    const files = exportFormTemplate(design, resolveTheme(design.theme), templateDefaults(design));
    for (const filename of Object.keys(files).filter(name => /\.tsx?$/.test(name) && !name.endsWith('.d.ts'))) {
      const output = transpileModule(files[filename], { compilerOptions: { jsx: JsxEmit.ReactJSX }, fileName: filename, reportDiagnostics: true });
      assert.equal(output.diagnostics?.length, 0, `${kind}: ${filename}`);
      const checkAttributes = (node: TypeScriptNode) => {
        if (isJsxOpeningElement(node) || isJsxSelfClosingElement(node)) {
          const names = node.attributes.properties.filter(isJsxAttribute).map(attribute => attribute.name.getText());
          assert.equal(new Set(names).size, names.length, `${kind}: duplicate JSX attributes in ${filename}`);
        }
        forEachChild(node, checkAttributes);
      };
      checkAttributes(createSourceFile(filename, files[filename], ScriptTarget.Latest, true));
    }
    if (files['static-markup.json']) assert.doesNotThrow(() => JSON.parse(files['static-markup.json']));
  }
});

const StudioConfiguration = ({ children }: { children?: React.ReactNode }) => children;
function generatedComponent(source: string, pcore: unknown = {}) {
  const states: unknown[] = [];
  const refs: { current: unknown }[] = [];
  const effects: { deps: unknown[]; cleanup?: () => void }[] = [];
  let stateIndex = 0, refIndex = 0, effectIndex = 0;
  const pending: (() => void)[] = [];
  const hooks = {
    ...React,
    useId: () => 'generated-field',
    useRef(initial: unknown) {
      const index = refIndex++;
      return refs[index] ?? (refs[index] = { current: initial });
    },
    useState(initial: unknown) {
      const index = stateIndex++;
      if (!(index in states)) states[index] = initial;
      return [states[index], (next: unknown) => { states[index] = typeof next === 'function' ? next(states[index]) : next; }];
    },
    useEffect(run: () => void | (() => void), deps: unknown[]) {
      const index = effectIndex++;
      if (!effects[index] || deps.some((dep, i) => !Object.is(dep, effects[index].deps[i]))) {
        pending.push(() => {
          effects[index]?.cleanup?.();
          effects[index] = { deps, cleanup: run() || undefined };
        });
      }
    },
  };
  const modules: Record<string, unknown> = {
    react: hooks, 'react/jsx-runtime': jsxRuntime, './create-nonce': {}, './styles': { default: 'div' },
    './shadow-styles': { default: ({ children }: { children: React.ReactNode }) => children },
    './gauge-renderer': { gaugeMarkup },
    // The real one walks the markup with DOMParser (static-render.tsx); in Node the test draws the markup as it is.
    './static-render': { markupElements: (html: string) => createElement('span', { dangerouslySetInnerHTML: { __html: html } }) },
    '@pega/cosmos-react-core': { Configuration: StudioConfiguration },
  };
  const module = { exports: { default: (_props: Record<string, unknown>): React.ReactNode => null } };
  const output = transpileModule(source, { compilerOptions: { module: ModuleKind.CommonJS, jsx: JsxEmit.ReactJSX }, fileName: 'index.tsx' });
  new Function('require', 'module', 'exports', 'PCore', output.outputText)((name: string) => {
    if (/^\.\/Embedded.*Styles$/.test(name)) return { default: 'div' };
    assert.ok(name in modules, `Unexpected generated dependency: ${name}`);
    return modules[name];
  }, module, module.exports, pcore);
  return {
    render(props: Record<string, unknown>) {
      stateIndex = refIndex = effectIndex = 0;
      // The default export wraps the component in a font-free Configuration (pega-configuration.ts): draw the inner one.
      const drawn = module.exports.default(props) as React.ReactElement<{ children: React.ReactElement<Record<string, unknown>> }> | null;
      if (drawn && typeof drawn === 'object' && drawn.type === StudioConfiguration) { const inner = drawn.props.children; return (inner.type as (props: Record<string, unknown>) => React.ReactNode)(inner.props); }
      return drawn;
    },
    flushEffects() { pending.splice(0).forEach(run => run()); },
    unmount() { effects.forEach(effect => effect.cleanup?.()); },
  };
}
function generatedInputs(tree: React.ReactNode): React.ReactElement<Record<string, unknown>>[] {
  return generatedElements(tree, 'input');
}
function generatedElements(tree: React.ReactNode, tag: string): React.ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(tree)) return tree.flatMap(child => generatedElements(child, tag));
  if (!React.isValidElement<Record<string, unknown>>(tree)) return [];
  if (tree.type === tag) return [tree];
  return generatedElements(tree.props.children as React.ReactNode, tag);
}

test('designed fields are embedded with template PROPERTY bindings, not empty slot placeholders', async () => {
  const design = createDesign('blank');
  const select = { ...createNode('select'), id: 'account-type', property: 'AccountType', text: 'Account type', detail: 'Current account\nSavings account' };
  const range = { ...createNode('range'), id: 'budget', property: 'BudgetLow' };
  design.root.children = [select, range];
  const options = templateDefaults(design);
  const fields = exportEmbeddedFields(design, resolveTheme(design.theme), options);
  const files = exportFormTemplate(design, resolveTheme(design.theme), options);
  const config = JSON.parse(files['config.json']);
  const metadata = JSON.parse(files['FIELDS.json']);
  const { flatSettings } = await import('./pega-fields.ts');
  // App Studio shows one collapsible group per field, headed by the field's label, with short setting names.
  const groups = config.properties.filter((p: { format: string }) => p.format === 'GROUP');
  assert.deepEqual(groups.map((group: { label: string }) => group.label).slice(0, 1), [fields[0].label]);
  for (const group of groups) assert.equal(group.collapsible, true);
  assert.ok(flatSettings(config.properties as { name: string; format: string; label: string }[]).every(p => !p.label.includes(options.label + ':')), 'no template-name prefix');
  assert.equal(fields.length, 2);
  assert.equal(metadata.length, 2);
  for (const field of fields) {
    assert.ok(files[field.sourceFile]);
    assert.ok(flatSettings(config.properties as { name: string; format: string }[]).some(p => p.name === field.propNames.value && p.format === 'PROPERTY'));
    assert.equal(config.defaultConfig[field.propNames.value], field.defaults[field.propNames.value]);
    assert.ok(files['index.tsx'].includes(`<${field.componentName} `));
    assert.ok(files['index.tsx'].includes(`valueName="${field.propNames.value}"`));
  }
  assert.equal(config.defaultConfig[fields[0].propNames.value], '@P .AccountType');
  assert.equal(config.defaultConfig[fields[1].propNames.value], '@P .BudgetLow');
  assert.ok(Object.values(fields[0].defaults).some(value => typeof value === 'string' && value.includes('Current account')));
  assert.ok(fields[0].properties.some(p => /data page/i.test(p.label)));
  assert.ok(config.properties.some((p: { format: string; label: string }) => p.format === 'CONTENTPICKER' && p.label.endsWith(': Pega field instead (optional)')));
  assert.match(files['index.tsx'], /fallback \?\?/);
  design.root.children = [range, { ...select, text: 'Renamed' }];
  const renamed = exportEmbeddedFields(design, resolveTheme(design.theme), options);
  assert.equal(renamed[1].propNames.value, fields[0].propNames.value);
  for (const kind of embeddedFieldKinds) {
    const example = createDesign('blank');
    example.root.children = [createNode(kind)];
    const exported = exportEmbeddedFields(example, resolveTheme(example.theme), templateDefaults(example));
    assert.equal(exported.length, 1, kind);
    for (const [filename, source] of Object.entries(exported[0].files).filter(([filename]) => /\.tsx?$/.test(filename))) {
      const result = transpileModule(source, { compilerOptions: { jsx: JsxEmit.ReactJSX }, fileName: filename, reportDiagnostics: true });
      assert.equal(result.diagnostics?.length, 0, `${kind}: ${filename}`);
    }
  }
  // App Studio 26.1.1 rejects any format it does not know ("Unknown format 'VALUE'"): bindings are PROPERTY pickers.
  const formats = new Set((JSON.parse(Object.values(exportFormTemplate(createDesign('claims'), {}, { organization: 'Org', library: 'Lib', name: 'Claims', label: 'Claims' } as never)).find(text => text.includes('"componentKey"'))!).properties as { name: string; format: string }[]).flatMap(item => item.format === 'GROUP' ? flatSettings([item]) : [item]).map(item => item.format));
  assert.ok(!formats.has('VALUE'));
  assert.ok(formats.has('PROPERTY'), 'bindings are property pickers');
  // Infinity 26 renders views in a shadow root: every generated StyledWrapper is wrapped so its styles land there.
  const published = exportFormTemplate(createDesign('claims'), {}, { organization: 'Org', library: 'Lib', name: 'Claims', label: 'Claims' } as never);
  assert.ok(published['shadow-styles.tsx']?.includes('StyleSheetManager'));
  for (const [name, source] of Object.entries(published).filter(([name, source]) => name.endsWith('.tsx') && source.includes('<StyledWrapper'))) {
    assert.ok(source.includes("import ShadowStyles from './shadow-styles'") && !/<StyledWrapper/.test(source.replace(/<ShadowStyles><StyledWrapper/g, '')), `${name} wraps its styles`);
  }
});

test('embedded dropdown stores option keys and embedded range updates its template property references', () => {
  const design = createDesign('blank');
  design.root.children = [
    { ...createNode('select'), text: 'Account type', detail: 'Current account|CURRENT\nSavings account|SAVINGS' },
    createNode('range'),
  ];
  const fields = exportEmbeddedFields(design, resolveTheme(design.theme), templateDefaults(design));
  const updates: unknown[][] = [], changes: unknown[][] = [];
  const references = {
    [fields[0].propNames.value]: '.FraudType',
    [fields[1].propNames.value]: '.BudgetLow',
    [fields[1].propNames.upperValue]: '.BudgetHigh',
  };
  const getPConnect = () => ({
    getStateProps: () => references, getContextName: () => 'case-context',
    getActionsApi: () => ({ updateFieldValue: (...args: unknown[]) => updates.push(args), triggerFieldChange: (...args: unknown[]) => changes.push(args) }),
    getValidationApi: () => ({ validate: () => ({ status: true }) }),
  });
  const dropdown = generatedComponent(fields[0].files[fields[0].sourceFile]);
  const props = { getPConnect, valueName: fields[0].propNames.value, value: 'CURRENT' };
  let select = generatedElements(dropdown.render(props), 'select')[0];
  const options = generatedElements(select, 'option').map(option => [option.props.value, option.props.children]);
  assert.ok(options.some(([value, label]) => value === 'CURRENT' && label === 'Current account'));
  const onChange = select.props.onChange;
  assert.equal(typeof onChange, 'function');
  if (typeof onChange === 'function') onChange({ currentTarget: { value: 'SAVINGS' } });
  select = generatedElements(dropdown.render(props), 'select')[0];
  if (typeof select.props.onBlur === 'function') select.props.onBlur();
  assert.deepEqual(updates, [['.FraudType', 'SAVINGS']]);
  assert.deepEqual(changes, updates);
  const unbound = generatedComponent(fields[0].files[fields[0].sourceFile]);
  const unboundProps = { ...props, getPConnect: () => ({ ...getPConnect(), getStateProps: () => ({ [fields[0].propNames.value]: '@P .FraudType' }) }) };
  assert.ok(generatedElements(unbound.render(unboundProps), 'select')[0].props.disabled);
  assert.match(renderToStaticMarkup(unbound.render(unboundProps)), /Bind this field to a case property/);
  const range = generatedComponent(fields[1].files[fields[1].sourceFile]);
  const rangeProps = { getPConnect, valueName: fields[1].propNames.value, upperValueName: fields[1].propNames.upperValue, value: 25, upperValue: 75 };
  let sliders = generatedInputs(range.render(rangeProps));
  assert.equal(sliders.length, 2);
  assert.ok(sliders.every(input => input.props.type === 'range'));
  if (typeof sliders[0].props.onChange === 'function') sliders[0].props.onChange({ currentTarget: { value: '35' } });
  sliders = generatedInputs(range.render(rangeProps));
  if (typeof sliders[0].props.onBlur === 'function') sliders[0].props.onBlur();
  if (typeof sliders[1].props.onChange === 'function') sliders[1].props.onChange({ currentTarget: { value: '85' } });
  sliders = generatedInputs(range.render(rangeProps));
  if (typeof sliders[1].props.onBlur === 'function') sliders[1].props.onBlur();
  assert.deepEqual(updates.slice(1), [['.BudgetLow', 35], ['.BudgetHigh', 85]]);
  assert.deepEqual(changes.slice(1), updates.slice(1));
  assert.equal(generatedInputs(range.render({ ...rangeProps, readOnly: true })).length, 0);
  assert.ok(generatedInputs(range.render({ ...rangeProps, disabled: true })).every(input => input.props.disabled));
});

test('embedded dropdown maps data pages, rejects malformed choices and ignores stale loads', async () => {
  const design = createDesign('blank');
  design.root.children = [{ ...createNode('select'), detail: 'Fixed sample' }];
  const field = exportEmbeddedFields(design, resolveTheme(design.theme), templateDefaults(design))[0];
  const calls: unknown[][] = [];
  const resolvers = new Map<string, (response: { data: unknown[] }) => void>();
  const component = generatedComponent(field.files[field.sourceFile], { getDataPageUtils: () => ({
    getDataAsync: (name: string, context: string, parameters: unknown) => {
      calls.push([name, context, parameters]);
      return new Promise<{ data: unknown[] }>(resolve => resolvers.set(name, resolve));
    },
  }) });
  const updates: unknown[][] = [];
  const props = {
    getPConnect: () => ({
      getStateProps: () => ({ [field.propNames.value]: '.AccountType' }), getContextName: () => 'case-context',
      getActionsApi: () => ({ updateFieldValue: (...args: unknown[]) => updates.push(args) }),
    }),
    valueName: field.propNames.value, value: '', dataPageName: 'D_Old', dataPageParameters: '{"Type":"Retail"}', keyProperty: 'Code', labelProperty: 'Name',
  };
  let tree = component.render(props); component.flushEffects();
  assert.ok(generatedElements(tree, 'select')[0].props.disabled);
  const next = { ...props, dataPageName: 'D_Current' };
  component.render(next); component.flushEffects();
  resolvers.get('D_Current')?.({ data: [{ Code: 'CURRENT', Name: 'Current account' }] });
  await Promise.resolve();
  tree = component.render(next);
  let select = generatedElements(tree, 'select')[0];
  assert.ok(!select.props.disabled);
  assert.ok(generatedElements(select, 'option').some(option => option.props.value === 'CURRENT' && option.props.children === 'Current account'));
  if (typeof select.props.onChange === 'function') select.props.onChange({ currentTarget: { value: 'CURRENT' } });
  assert.deepEqual(updates, [['.AccountType', 'CURRENT']]);
  resolvers.get('D_Old')?.({ data: [{ Code: 'STALE', Name: 'Old choice' }] });
  await Promise.resolve();
  assert.doesNotMatch(renderToStaticMarkup(component.render(next)), /Old choice|Fixed sample/);
  assert.deepEqual(calls[0], ['D_Old', 'case-context', { Type: 'Retail' }]);
  const invalid = { ...next, dataPageName: 'D_Invalid' };
  component.render(invalid); component.flushEffects();
  resolvers.get('D_Invalid')?.({ data: [{ Missing: 'No key' }] });
  await Promise.resolve();
  tree = component.render(invalid);
  assert.match(renderToStaticMarkup(tree), /missing its configured key or label/);
  assert.doesNotMatch(renderToStaticMarkup(tree), /Fixed sample/);
  select = generatedElements(tree, 'select')[0];
  assert.ok(select.props.disabled);
  const malformed = { ...invalid, dataPageParameters: '[]' };
  component.render(malformed); component.flushEffects();
  await Promise.resolve();
  assert.match(renderToStaticMarkup(component.render(malformed)), /parameters must be a JSON object/);
  assert.equal(calls.length, 3);
  component.unmount();
});

test('embedded radio buttons and toggle group take their choices from the data page set in the studio (key/label)', async () => {
  for (const kind of ['radio', 'togglegroup'] as const) {
    const design = createDesign('blank');
    design.root.children = [{ ...createNode(kind), detail: 'Fixed sample', property: 'Diet', options: { ...createNode(kind).options, dataPageName: 'D_DietList', keyProperty: 'Code', labelProperty: 'Name' } }];
    const field = exportEmbeddedFields(design, resolveTheme(design.theme), templateDefaults(design))[0];
    // The studio's Options are the template settings' defaults (App Studio can still change them).
    assert.equal(field.defaults[field.propNames.dataPageName], 'D_DietList', kind);
    assert.equal(field.defaults[field.propNames.keyProperty], 'Code');
    assert.equal(field.defaults[field.propNames.labelProperty], 'Name');
    const calls: unknown[][] = [];
    const component = generatedComponent(field.files[field.sourceFile], { getDataPageUtils: () => ({
      getDataAsync: async (name: string, context: string, parameters: unknown) => { calls.push([name, context, parameters]); return { data: [{ Code: 'VG', Name: 'Vegan' }, { Code: 'V', Name: 'Vegetarian' }] }; },
    }) });
    const updates: unknown[][] = [];
    const props = {
      getPConnect: () => ({ getStateProps: () => ({ [field.propNames.value]: '.Diet' }), getContextName: () => 'case-context', getActionsApi: () => ({ updateFieldValue: (...args: unknown[]) => updates.push(args) }) }),
      valueName: field.propNames.value, value: '', dataPageName: 'D_DietList', dataPageParameters: '{}', keyProperty: 'Code', labelProperty: 'Name',
    };
    component.render(props); component.flushEffects();
    await Promise.resolve(); await Promise.resolve();
    const markup = renderToStaticMarkup(component.render(props));
    assert.match(markup, /Vegan/, kind);
    assert.match(markup, /Vegetarian/);
    assert.doesNotMatch(markup, /Fixed sample/);
    assert.deepEqual(calls[0], ['D_DietList', 'case-context', {}]);
    const tree = component.render(props);
    if (kind === 'radio') {
      const radio = generatedElements(tree, 'input').find(input => input.props.value === 'VG')!;
      (radio.props.onChange as () => void)();
    } else {
      const button = generatedElements(tree, 'button').find(item => item.props.children === 'Vegan')!;
      (button.props.onClick as () => void)();
    }
    assert.deepEqual(updates.at(-1), ['.Diet', 'VG']);
    component.unmount();
  }
});

test('published FORM shows designed controls with empty regions and preserves populated native overrides', () => {
  const design = createDesign('blank');
  design.root.children = [{ ...createNode('select'), text: 'Account type', detail: 'Current account|CURRENT\nSavings account|SAVINGS' }, createNode('range')];
  const colors = resolveTheme(design.theme), options = templateDefaults(design);
  const fields = exportEmbeddedFields(design, colors, options);
  const files = exportFormTemplate(design, colors, options);
  const modules: Record<string, unknown> = {
    react: React, 'react/jsx-runtime': jsxRuntime, './create-nonce': {}, './styles': { default: 'div' },
    './static-render': { StaticPart: () => null, StaticUtilities: () => null },
    './shadow-styles': { default: ({ children }: { children: React.ReactNode }) => createElement(Fragment, null, children) },
    './DetailsRender': { default: () => createElement('span', null, 'Native read-only value') },
    '@pega/cosmos-react-core': { withConfiguration: (component: unknown) => component, Configuration: ({ children }: { children: React.ReactNode }) => createElement(Fragment, null, children) },
  };
  const load = (name: string): unknown => {
    if (name in modules) return modules[name];
    if (/Styles$/.test(name)) return { default: 'div' };
    const source = files[`${name.replace(/^\.\//, '')}.tsx`] ?? files[`${name.replace(/^\.\//, '')}.ts`];
    assert.ok(source, `Unexpected import: ${name}`);
    const module = { exports: { default: (_props: Record<string, unknown>): React.ReactNode => null } };
    modules[name] = module.exports;
    const result = transpileModule(source, { compilerOptions: { module: ModuleKind.CommonJS, jsx: JsxEmit.ReactJSX }, fileName: 'component.tsx' });
    new Function('require', 'module', 'exports', result.outputText)(load, module, module.exports);
    return module.exports;
  };
  const template = load('./index') as { default: React.ComponentType<Record<string, unknown>> };
  const props = {
    [fields[0].propNames.value]: 'CURRENT', [fields[1].propNames.value]: 25, [fields[1].propNames.upperValue]: 75,
    getPConnect: () => ({
      getStateProps: () => ({ [fields[0].propNames.value]: '.AccountType', [fields[1].propNames.value]: '.BudgetLow', [fields[1].propNames.upperValue]: '.BudgetHigh' }),
      getContextName: () => 'case-context',
    }),
  };
  const html = renderToStaticMarkup(createElement(template.default, props));
  assert.match(html, /<select/);
  assert.match(html, /value="CURRENT" selected/);
  assert.equal((html.match(/type="range"/g) ?? []).length, 2);
  assert.doesNotMatch(html, /Add Account type/);
  const slot = templateRegions(design)[0];
  const region = (empty: boolean) => createElement(
    (_props: { getPConnect: () => object }) => createElement('input', { 'aria-label': 'Existing native field' }),
    { getPConnect: () => ({ getRawMetadata: () => ({ name: slot.name, children: empty ? [] : [{}] }) }) },
  );
  const empty = renderToStaticMarkup(createElement(template.default, { ...props, children: region(true) }));
  assert.match(empty, /<select/);
  const overridden = renderToStaticMarkup(createElement(template.default, { ...props, children: region(false) }));
  assert.match(overridden, /Existing native field/);
  assert.doesNotMatch(overridden, /<select/);
  const readOnly = renderToStaticMarkup(createElement(template.default, { ...props, readOnly: true }));
  assert.doesNotMatch(readOnly, /<select|type="range"/);
  assert.match(readOnly, /Current account/);
});

test('speedometer dial has correct endpoints, clamps its needle and escapes labels', () => {
  const config = { label: 'Risk score', unit: 'points', value: 0, max: 100, reverse: false, ticks: true, showValue: true };
  assert.match(gaugeMarkup(config), /M160 148 L82 148/);
  assert.match(gaugeMarkup({ ...config, value: 50 }), /M160 148 L160 70/);
  assert.match(gaugeMarkup({ ...config, value: 100 }), /M160 148 L238 148/);
  const over = gaugeMarkup({ ...config, value: 150 });
  assert.match(over, /aria-valuenow="100"/);
  assert.match(over, /150 points/);
  assert.doesNotMatch(over, /NaN|Infinity/);
  for (const value of [null, undefined, '', 'not numeric', false, Infinity, NaN]) {
    const empty = gaugeMarkup({ ...config, value });
    assert.match(empty, /No value/);
    assert.doesNotMatch(empty, /data-gauge-needle|aria-valuenow/);
  }
  const unsafe = gaugeMarkup({ ...config, label: '<script>alert(1)</script>', unit: '"><img src=x>' });
  assert.doesNotMatch(unsafe, /<script>|<img/);
  assert.match(unsafe, /&lt;script&gt;/);
  const reverse = gaugeMarkup({ ...config, reverse: true });
  assert.ok(reverse.indexOf('stroke="#dc2626"') < reverse.indexOf('stroke="#16a34a"'));
});

test('speedometer is available on canvas, in exports and as a read-only bound Pega gauge', () => {
  const design = createDesign('blank');
  const gauge = { ...createNode('gauge'), property: 'RiskScore', options: { ...createNode('gauge').options, reading: 72, max: 200 } };
  design.root.children = [gauge];
  assert.equal(parseDesign(structuredClone(design)).root.children[0].kind, 'gauge');
  const sdk = Object.values(exportReactSdk(design)).join('\n');
  assert.match(sdk, /studio-gauge/);
  assert.match(sdk, /aria-valuemax=\{200\}/);
  const options = templateDefaults(design), colors = resolveTheme(design.theme);
  const files = exportFormTemplate(design, colors, options);
  const embedded = exportEmbeddedGauges(design, colors, options)[0];
  const config = JSON.parse(files['config.json']);
  assert.ok(files[embedded.sourceFile]);
  assert.equal(config.defaultConfig[embedded.propNames.value], '@P .RiskScore');
  assert.ok(config.properties.some((property: { name: string; format: string }) => property.name === embedded.propNames.value && property.format === 'PROPERTY'));
  assert.equal(JSON.parse(files['GAUGES.json'])[0].nodeId, gauge.id);
  assert.equal(templateRegions(design).length, 0);
  assert.match(files['index.tsx'], /<EmbeddedGauge/);
  assert.doesNotMatch(files[embedded.sourceFile], /updateFieldValue|triggerFieldChange/);
  assert.match(files[embedded.sourceFile], /Empty values show no needle/);
  const module = { exports: { gaugeMarkup: (_config: object) => '' } };
  const js = transpileModule(files['gauge-renderer.ts'], { compilerOptions: { module: ModuleKind.CommonJS }, fileName: 'gauge-renderer.ts' });
  new Function('module', 'exports', js.outputText)(module, module.exports);
  assert.equal(module.exports.gaugeMarkup({ label: 'Risk', unit: '', value: 75, max: 100, reverse: false, ticks: true, showValue: true }), gaugeMarkup({ label: 'Risk', unit: '', value: 75, max: 100, reverse: false, ticks: true, showValue: true }));
  const component = generatedComponent(files[embedded.sourceFile]);
  const render = (props: Record<string, unknown>) => renderToStaticMarkup(component.render(props));
  assert.match(render({ value: 80, readOnly: true }), /aria-valuenow="80"/);
  assert.match(render({ value: '40.5' }), /40.5 points/);
  assert.match(render({ value: 0 }), /aria-valuenow="0"/);
  assert.doesNotMatch(render({ value: undefined }), /data-gauge-needle|aria-valuenow/);
  assert.match(render({ value: '@P .RiskScore' }), /Select a numeric property/);
  assert.match(render({ value: 80, max: 0 }), /role="alert"/);
  assert.doesNotMatch(render({ value: 80, showValue: false }), /font-size="20"/);
  assert.match(render({ value: 80, max: '400' }), /aria-valuemax="400"/);
  assert.throws(() => parseDesign({ ...design, root: { ...design.root, children: [{ ...gauge, options: { ...gauge.options, max: 0 } }] } }), /Scale maximum/);
});

test('bound companions keep identities and two independent numeric property bindings', () => {
  const design = createDesign('blank');
  const range = { ...createNode('range'), property: 'BudgetLow' };
  const slider = createNode('slider');
  const timeline = createNode('timeline');
  design.root.children = [range, slider, timeline];
  const options = templateDefaults(design);
  const components = exportBoundComponents(design, resolveTheme(design.theme), options);
  const config = JSON.parse(components[0].files['config.json']);
  assert.equal(config.type, 'Field');
  assert.equal(config.subtype, 'Decimal');
  assert.deepEqual(config.properties.filter((p: { format: string }) => p.format === 'PROPERTY').map((p: { name: string }) => p.name), ['value', 'upperValue']);
  assert.equal(config.defaultConfig.value, '@P .BudgetLow');
  assert.equal(config.defaultConfig.upperValue, '@P .BudgetLowHigh');
  assert.equal(JSON.parse(components[1].files['config.json']).properties.filter((p: { format: string }) => p.format === 'PROPERTY').length, 1);
  design.root.children = [timeline, range];
  assert.equal(boundComponentKey(options, range, design), components[0].componentKey);
  assert.equal(boundComponentKey(options, timeline, design), components[2].componentKey);
  const embedded = exportEmbeddedTimelines(design, resolveTheme(design.theme), options)[0];
  assert.doesNotMatch(embedded.files[embedded.sourceFile], /withConfiguration/);
  assert.equal(new Set(Object.values(embedded.propNames)).size, 6);

  const updates: unknown[][] = [], changes: unknown[][] = [], validations: unknown[][] = [];
  const props = {
    value: 20, upperValue: 70, label: 'Budget',
    getPConnect: () => ({
      getStateProps: () => ({ value: '.BudgetLow', upperValue: '.BudgetHigh' }),
      getActionsApi: () => ({ updateFieldValue: (...args: unknown[]) => updates.push(args), triggerFieldChange: (...args: unknown[]) => changes.push(args) }),
      getValidationApi: () => ({ validate: (...args: unknown[]) => { validations.push(args); return { status: true }; } }),
    }),
  };
  const component = generatedComponent(components[0].files['index.tsx']);
  const numbers = () => generatedInputs(component.render(props)).filter(input => input.props.type === 'number');
  const invoke = (input: React.ReactElement<Record<string, unknown>>, name: string, value?: string) => {
    const handler = input.props[name];
    assert.equal(typeof handler, 'function');
    if (typeof handler === 'function') handler({ currentTarget: { value } });
  };
  invoke(numbers()[0], 'onChange', '30');
  invoke(numbers()[0], 'onBlur');
  invoke(numbers()[1], 'onChange', '80');
  invoke(numbers()[1], 'onBlur');
  assert.deepEqual(updates, [['.BudgetLow', 30], ['.BudgetHigh', 80]]);
  assert.deepEqual(changes, updates);
  assert.deepEqual(validations, [['30', '.BudgetLow'], ['80', '.BudgetHigh']]);
  assert.equal(generatedInputs(component.render({ ...props, readOnly: true })).length, 0);
  assert.ok(generatedInputs(component.render({ ...props, disabled: true })).every(input => input.props.disabled));
});

test('Pega fields mode gives a slider with a property its Display-as Field only, with no Range companion', () => {
  const design = createDesign('blank');
  const slider = { ...createNode('slider'), property: 'HeatLevel' };
  design.root.children = [slider];
  const colors = resolveTheme(design.theme);
  const options = templateDefaults(design);
  assert.deepEqual(exportBoundComponents(design, colors, { ...options, mode: 'pega' }).map(component => component.componentKey), [], 'Pega fields mode leaves the slider to its Display-as Field');
  assert.equal(exportBoundComponents(design, colors, { ...options, mode: 'editable' }).length, 1, 'fields drawn by the template keep the Range companion');
  // A range (two properties) keeps its Range companion in Pega fields mode; a slider without a property gets no Field, so it keeps Range.
  const range = { ...createNode('range'), property: 'BudgetLow' };
  const bare = createNode('slider');
  design.root.children = [range, bare];
  const kept = exportBoundComponents(design, colors, { ...options, mode: 'pega' });
  assert.equal(kept.length, 2, 'a range and an unbound slider keep their Range companions in Pega fields mode');
  assert.ok(kept.every(component => JSON.parse(component.files['config.json']).name.includes('Range')));
  // A slider inside a conversation gets no Display-as Field, so it keeps its Range companion.
  const chat = { ...createNode('conversation'), children: [slider] };
  design.root.children = [chat];
  assert.equal(exportBoundComponents(design, colors, { ...options, mode: 'pega' }).length, 1, 'a slider inside a conversation keeps its Range companion');
});

test('timeline uses the contextual data-page API and ignores stale responses', async () => {
  const design = createDesign('blank');
  design.root.children = [createNode('timeline')];
  const source = exportBoundComponents(design, resolveTheme(design.theme), templateDefaults(design))[0].files['index.tsx'];
  const calls: unknown[][] = [];
  const resolvers = new Map<string, (response: { data: unknown[] }) => void>();
  const component = generatedComponent(source, { getDataPageUtils: () => ({
    getDataAsync: (name: string, context: string, parameters: unknown) => {
      calls.push([name, context, parameters]);
      return new Promise<{ data: unknown[] }>(resolve => resolvers.set(name, resolve));
    },
  }) });
  const props = { getPConnect: () => ({ getContextName: () => 'case-context' }), dataPageName: 'D_Old', dataPageParameters: '{"CaseID":"C-1"}', labelProperty: 'Event.Label', timeProperty: 'When' };
  component.render(props); component.flushEffects();
  const next = { ...props, dataPageName: 'D_Current' };
  component.render(next); component.flushEffects();
  resolvers.get('D_Current')?.({ data: [{ Event: { Label: '<script>Current event</script>' }, When: 'Today' }] });
  await Promise.resolve();
  let html = renderToStaticMarkup(component.render(next));
  assert.match(html, /&lt;script&gt;Current event&lt;\/script&gt;/);
  assert.match(html, /Today/);
  resolvers.get('D_Old')?.({ data: [{ Event: { Label: 'Stale event' } }] });
  await Promise.resolve();
  html = renderToStaticMarkup(component.render(next));
  assert.doesNotMatch(html, /Stale event/);
  assert.deepEqual(calls[0], ['D_Old', 'case-context', { CaseID: 'C-1' }]);
  const invalid = { ...next, dataPageParameters: '[]' };
  component.render(invalid); component.flushEffects();
  await Promise.resolve();
  assert.match(renderToStaticMarkup(component.render(invalid)), /Data page parameters must be a JSON object/);
  assert.equal(calls.length, 2);
  component.unmount();
});

test('generic fit rules: columns wrap at a minimum width, free canvases stack when too narrow, components contain their content', async () => {
  const { columnTemplate, MIN_COLUMN, freeExtent, freeStackCss, placeFree } = await import('./studio.ts');
  const { richMarkup, FIT_CLASSES } = await import('./rich.ts');
  assert.equal(columnTemplate(1, 16), 'minmax(0, 1fr)');
  assert.match(columnTemplate(3, 16), new RegExp(`auto-fill.*${MIN_COLUMN}px.*\\(100% - 32px\\) / 3`));
  assert.match(columnTemplate(3, 16, 'rem'), /\(100% - 2rem\) \/ 3/);
  const design = createDesign('blank');
  let root = design.root;
  root = placeFree(root, root.id, { ...createNode('metric'), w: 300 }, 24, 24);
  root = placeFree(root, root.id, { ...createNode('metric'), w: 280 }, 700, 24);
  const free = { ...root };
  assert.equal(freeExtent(free), 980 + free.padding * 2);
  assert.match(freeStackCss(free, '.a', '.a>.b'), new RegExp(`@container [\\w-]+ \\(max-width: ${freeExtent(free) - 1}px\\)`));
  root = placeFree(root, root.id, createNode('region'), 24, 200);
  const html = exportBlueprint({ ...design, root })['template.html'];
  assert.match(html, /@container studio-free-/);
  assert.ok(richMarkup(createNode('datatable')).startsWith(`<div class="${FIT_CLASSES}">`));
});

test('a bound KPI shows only its real number, not the sample trend or sparkline', async () => {
  const { richMarkup } = await import('./rich.ts');
  const kpi = { ...createNode('stat'), text: '18', detail: 'Recipes captured' };
  assert.match(richMarkup(kpi), /vs last period/);
  const bound = { ...kpi, source: { dataPage: 'D_RecipeCaptureList', parameters: '{}', fields: ['pyID'], labels: [], limit: 100, aggregate: 'count' as const } };
  assert.doesNotMatch(richMarkup(bound), /vs last period|<svg/);
});

test('published static parts: a required mark is aria-hidden and "(required)" is hidden text in a compiled class, no inline style (review leftovers 2026-12-21)', async () => {
  const { richMarkup, REQUIRED_MARK, REQUIRED_STAR } = await import('./rich.ts');
  const kinds = ['range', 'rating', 'fileupload', 'tags', 'multiselect', 'checkboxgroup', 'richtext', 'userref', 'location', 'reference', 'togglegroup'] as const;
  for (const kind of kinds) {
    const html = richMarkup({ ...createNode(kind), text: 'Pick', required: true });
    // The toggle group's role="group" is named by aria-label: "(required)" goes there once, the label keeps the star.
    if (kind === 'togglegroup') { assert.ok(html.includes(`Pick${REQUIRED_STAR}</p>`) && html.includes('role="group" aria-label="Pick (required)"'), 'togglegroup: star in the label, required once in the group name'); assert.equal(html.match(/\(required\)/g)?.length, 1); continue; }
    assert.ok(html.includes(REQUIRED_MARK), `${kind}: star + hidden "(required)"`);
    assert.doesNotMatch(html.split(REQUIRED_MARK).join(''), /\*<\/span>|> \*/, `${kind}: no star outside the aria-hidden mark`);
    assert.doesNotMatch(richMarkup({ ...createNode(kind), text: 'Pick', required: false }), /\(required\)/, `${kind}: optional says nothing`);
  }
  assert.match(REQUIRED_MARK, /^<span aria-hidden="true" class="text-destructive"> \*<\/span><span class="sr-only"> \(required\)<\/span>$/);
  // Published into Pega, the part's markup keeps no style attribute, and the bundler's Tailwind build (the classes in the
  // markup, scoped to .studio-static: pega-runner/scripts/bundle-template.mjs) gives sr-only its visually-hidden rules.
  const part = staticPart('p', richMarkup({ ...createNode('tags'), text: 'Pick', required: true }), '');
  assert.doesNotMatch(part.html, /\sstyle=/);
  const { compile } = await import('@tailwindcss/node');
  const { readFileSync } = await import('node:fs');
  const { resolve: resolvePath } = await import('node:path');
  const studio = `${resolvePath(import.meta.dirname, '..')}/`;
  const css = readFileSync(new URL('./index.css', import.meta.url), 'utf8').replace(/@import "\.\/[\w-]+\.css" layer\(studio\);/g, '');
  const compiler = await compile(css, { base: studio, onDependency() {} });
  const utilities = scopeCss(compiler.build([...part.html.matchAll(/class="([^"]*)"/g)].flatMap(match => match[1].split(/\s+/))), '.studio-static');
  assert.match(utilities, /\.studio-static \.sr-only\{[^}]*position:\s*absolute[^}]*width:\s*1px[^}]*overflow:\s*hidden/);
  // The blueprint page (template.html: prototype, published canvas part) has no Tailwind: its own CSS hides sr-only text.
  const design = createDesign('blank');
  design.root.children = [{ ...createNode('tags'), text: 'Pick', required: true }];
  const page = blueprintFiles(design, false)['template.html'];
  assert.ok(page.includes(REQUIRED_MARK), 'the blueprint draws the rich mark');
  assert.match(page, /\.studio-layout \.sr-only\{position:absolute;width:1px;height:1px;[^}]*overflow:hidden;clip-path:inset\(50%\);white-space:nowrap/);
});

test('chart grid labels keep decimals on small scales (a 0–1 axis is not 0, 0, 1, 1, 1)', async () => {
  const { richMarkup } = await import('./rich.ts');
  const chart = { ...createNode('chart'), detail: 'A,1\nB,0', options: { ...createNode('chart').options, grid: true } };
  const labels = [...richMarkup(chart).matchAll(/fill-muted-foreground">([^<]+)<\/text>/g)].map(match => match[1]);
  assert.ok(labels.includes('0.5') && labels.includes('0.25'), labels.join(','));
});

test('Pega templates draw display components as designed (region overrides), size frames to content, keep the theme', async () => {
  const design = createDesign('blank');
  design.theme = { ...design.theme, theme: 'midnight' };
  design.theme.style = { ...(await import('./style.ts')).defaultStyle(), font: 'roboto-flex', headingFont: 'playfair-display' } as never;
  // A kanban board is still a picture in Pega; a carousel is a real control (runtime/StudioInteractive.tsx).
  const carousel = { ...createNode('kanban'), id: 'carousel-1' };
  const slides = { ...createNode('carousel'), id: 'slides-1' };
  const upload = { ...createNode('fileupload'), id: 'upload-1', text: 'Supporting documents', property: '' };
  design.root.children = [carousel, slides, upload, createNode('casesummary')];
  const files = exportFormTemplate(design, resolveTheme(design.theme), templateDefaults(design));
  const index = files['index.tsx'];
  // The board's region still exists (Pega content wins) but falls back to the designed board, not a hint.
  assert.match(index, /renderRegion\("Slot[^"]+", "[^"]*", <StaticPart id="carousel-1" label="[^"]*\(static content\)" t=\{t\} \/>/);
  assert.match(index, /<StudioInteractive spec=\{\{"kind":"carousel"/);
  assert.ok(files['StudioInteractive.tsx']);
  // A region that falls back to a designed control keeps it when the saved view has no region for it (a field added
  // before a republish); only an empty designed region gives its place to Pega's additional fields (live 26.1 bug).
  assert.match(index, /!isValidElement<RegionProps>\(child\) && fallback === undefined && name !== /);
  // Static parts are drawn in the page: no frames at all (Pega's strict content security policy).
  assert.doesNotMatch(index, /<iframe|srcDoc|sandbox=/);
  assert.match(index, /<StaticPart id="carousel-1"/);
  // An attachment area without a property uploads to the case.
  assert.match(index, /<StudioUpload label="Supporting documents" upload=\{readOnly \? undefined : files => chatUpload\(getPConnect, files\)\}/);
  // Snapshots carry the design's fonts and the theme's text colour (dark themes stay readable).
  const documents = JSON.parse(files['static-markup.json']) as Record<string, { html: string; css: string }>;
  // No outside stylesheet (strict CSP): the font families are named, the fonts come from Pega's theme or the font package.
  assert.doesNotMatch(documents['carousel-1'].css, /fonts\.googleapis\.com/);
  assert.match(documents['carousel-1'].css, /color:var\(--sc-foreground\)/);
  assert.match(documents['carousel-1'].css, /Playfair Display/);
  // The blueprint layout's fixed light colour and system font must not win inside the snapshot (found live: dark text
  // on dark cards, system font instead of the design's).
  assert.match(documents['carousel-1'].css, /\.studio-static\[data-static="carousel-1"\] \.studio-layout\{font-family:inherit;color:inherit\}/);
});

test('field helper text and ⓘ more information reach every target; the placeholder fix moves the hint to helper text', async () => {
  const { exportReactApp } = await import('./react-export.ts');
  const { previewPayload } = await import('./constellation-preview.ts');
  const { checkDesign, applyAllAutofixes } = await import('./guidelines.ts');
  const { chatFields } = await import('./chat.ts');
  const design = createDesign('blank');
  const title = { ...createNode('input'), id: 'title-1', text: 'Recipe title', property: 'RecipeTitle', helper: 'As it should appear in the collection', info: 'Keep it under 60 characters. Avoid brand names.' };
  design.root.children = [title, { ...createNode('textarea'), id: 'notes-1', text: 'Notes', detail: 'Anything we should know' }, { ...createNode('region'), name: 'Details' }];
  const parsed = parseDesign(JSON.parse(JSON.stringify(design)));
  assert.throws(() => parseDesign(JSON.parse(JSON.stringify({ ...design, root: { ...design.root, children: [{ ...createNode('input'), info: 42 }] } }))), /Invalid info text/);
  assert.equal(parseDesign(JSON.parse(JSON.stringify({ ...design, root: { ...design.root, children: [{ ...createNode('input'), helper: '  ' }] } }))).root.children[0].helper, undefined);
  // Pega template: the field's helper text and ⓘ settings default to the design's text.
  const files = exportFormTemplate(parsed, resolveTheme(parsed.theme), templateDefaults(parsed));
  const config = JSON.parse(files['config.json']);
  const defaults = config.defaultConfig as Record<string, unknown>;
  assert.ok(Object.entries(defaults).some(([key, value]) => /HelperText$/.test(key) && value === 'As it should appear in the collection'));
  assert.ok(Object.entries(defaults).some(([key, value]) => /Info$/.test(key) && value === 'Keep it under 60 characters. Avoid brand names.'));
  // React app, blueprint, Constellation preview, conversation.
  assert.match(exportReactApp(parsed)['src/StudioView.tsx'], /As it should appear in the collection[\s\S]*ⓘ More information/);
  assert.match(exportBlueprint(parsed)['template.html'], /<p class="studio-helper">As it should appear in the collection<\/p><details class="studio-info">/);
  assert.equal(previewPayload(parsed, resolveTheme(parsed.theme), { dark: false }).root.children[0].helper, 'As it should appear in the collection');
  const chat = { ...createNode('conversation'), children: [title] };
  assert.equal(chatFields(chat)[0].helper, 'As it should appear in the collection');
  // Placeholder rule: the autofix moves the hint into helper text.
  const issue = checkDesign(parsed, { colors: {} } as never).find(item => item.rule === 'placeholder' && item.nodeId === 'notes-1')!;
  assert.equal(issue.autofix?.label, 'Move it to helper text');
  const fixed = applyAllAutofixes(parsed, [issue]);
  const notes = fixed.root.children.find(node => node.id === 'notes-1')!;
  assert.deepEqual([notes.detail, notes.helper], ['', 'Anything we should know']);
});

test('parseDesign: usedFor is optional, kept when valid, dropped when not', () => {
  const base = createDesign('application');
  const before = JSON.stringify(base);
  const parsed = parseDesign(structuredClone(base));
  assert.equal('usedFor' in parsed, false);
  assert.equal(JSON.stringify(parsed), before);
  assert.equal(parseDesign({ ...structuredClone(base), usedFor: 'step' }).usedFor, 'step');
  for (const bad of ['anywhere', 3, null, undefined]) {
    const result = parseDesign({ ...structuredClone(base), usedFor: bad });
    assert.equal('usedFor' in result, false, String(bad));
    assert.equal(JSON.stringify(result), before);
  }
});

test('the exported app and the Editable widget ship the current Edit details helpers (npm run sync:runtime)', async () => {
  const { readFileSync } = await import('node:fs');
  const { STUDIO_EDIT_TS } = await import('./runtime/studio-edit-source.ts');
  const { RICH_TS } = await import('./runtime/studio-case-source.ts');
  assert.equal(STUDIO_EDIT_TS, readFileSync(new URL('./edit-widget.ts', import.meta.url), 'utf8'));
  // The app's rich.ts imports it without the .ts extension.
  assert.match(RICH_TS, /from '\.\/edit-widget';/);
  assert.doesNotMatch(RICH_TS, /from '\.\/edit-widget\.ts'/);
});

test('date, time and phone labels look like the labels beside them in a published form (live 2027-01-02: 16px grey beside 14px)', () => {
  const design = createDesign('blank');
  design.theme.style = { ...design.theme.style!, components: { type: { base: 14 } } };
  design.root.children = [{ ...createNode('date'), id: 'day', property: 'Day' }];
  const styles = exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), mode: 'pega' as const })['styles.ts'];
  assert.match(styles, /fieldset span\[id\$='-label'\]:where\([^{]*\{ color: [^;]+; font-weight: 500; \}/);
  assert.match(styles, /fieldset span\[id\$='-label'\][^{]*\{ font-size: 14px !important; \}/);
});
test("a section whose fields are all in Pega's embedded form is left out of the published form (live 2027-01-02)", () => {
  const design = createDesign('blank');
  const field = (id: string, property: string) => ({ ...createNode('input'), id, text: id, property });
  const card = (id: string, children: ReturnType<typeof createNode>[]) => ({ ...createNode('card'), id, children });
  const heading = (text: string) => ({ ...createNode('heading'), id: `h-${text}`, text });
  design.root.children = [
    card('first', [heading('What happened'), field('location', 'IncidentDetails.Location')]),
    card('second', [heading('Police'), { ...createNode('row'), id: 'pair', children: [field('number', 'IncidentDetails.PoliceNumber'), field('station', 'IncidentDetails.Station')] }]),
    card('mixed', [heading('Policy'), field('policy', 'PolicyNumber'), field('weather', 'IncidentDetails.Weather')]),
  ];
  const index = exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), mode: 'pega' as const })['index.tsx'];
  const groups = [...index.matchAll(/unlessInForm\((\[\[.*?\]\]),/g)].map(match => (JSON.parse(match[1]) as string[][]).map(([, property]) => property).join());
  assert.deepEqual(groups.sort(), ['IncidentDetails.Location', 'IncidentDetails.PoliceNumber,IncidentDetails.Station', 'IncidentDetails.PoliceNumber,IncidentDetails.Station']);
  assert.match(index, /const unlessInForm = /);
  // Never with the step's own fields in it, and nothing extra in a form without embedded pages.
  design.root.children = [card('own', [heading('Policy'), field('policy', 'PolicyNumber')])];
  assert.doesNotMatch(exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), mode: 'pega' as const })['index.tsx'], /unlessInForm/);
});

test('Pega fields mode: native field kinds become Pega fields in regions, configured with Pega\'s gear', async () => {
  const { flatSettings } = await import('./pega-fields.ts');
  const design = createDesign('blank');
  const title = { ...createNode('input'), id: 'title', text: 'Recipe title', property: 'RecipeTitle' };
  const level = { ...createNode('select'), id: 'level', text: 'Difficulty level', property: 'DifficultyLevel', detail: 'Easy\nHard' };
  const rating = { ...createNode('rating'), id: 'rating', text: 'Rating', property: 'Rating' };
  const budget = { ...createNode('range'), id: 'budget', text: 'Budget', property: 'BudgetLow' };
  const chat = { ...createNode('conversation'), id: 'chat', children: [{ ...createNode('input'), id: 'chat-q', text: 'Notes', property: 'Notes' }] };
  design.root.children = [title, level, rating, budget, chat];
  const options = { ...templateDefaults(design), mode: 'pega' as const };
  const files = exportFormTemplate(design, resolveTheme(design.theme), options);
  const config = JSON.parse(files['config.json']);
  const settings = flatSettings(config.properties as { name: string; format: string; label: string; addTypeList?: string[] }[]);
  const regionOf = (id: string) => templateRegions(design).find(region => region.nodeId === id)!;
  // Native kinds: a Fields-only region labelled with the field and its property; no template settings of their own.
  for (const id of ['title', 'level']) {
    const region = settings.find(p => p.name === regionOf(id).name)!;
    assert.equal(region.format, 'CONTENTPICKER');
    assert.deepEqual(region.addTypeList, ['Fields']);
    assert.ok(!settings.some(p => p.format !== 'CONTENTPICKER' && p.label && config.properties.some((g: { label: string; format: string }) => g.format === 'GROUP' && g.label === (id === 'title' ? 'Recipe title' : 'Difficulty level'))), id);
  }
  assert.equal(regionOf('title').label, 'Recipe title (.RecipeTitle)');
  assert.ok(!config.properties.some((p: { label: string }) => p.label === 'Difficulty level: choices'), 'no choice settings for a Pega dropdown');
  // A rating (Pega has no control for it) is a region too, shown with a Field component chosen under Display as.
  assert.deepEqual(settings.find(p => p.name === regionOf('rating').name)!.addTypeList, ['Fields']);
  assert.match(files['index.tsx'], /choose Display as \\"Rating\\" in its gear/);
  const { displayAsKey, displayAsOptions } = await import('./pega-dx.ts');
  assert.equal(displayAsKey('Studio_Forms_RecipeForm', rating), 'Studio_Fields_RecipeFormRating');
  assert.deepEqual(displayAsOptions('Studio_Forms_RecipeForm', 'Recipe form', rating), { organization: 'Studio', library: 'Fields', name: 'RecipeFormRating', label: 'Rating (Recipe form)' });
  // A dual range (two properties) and conversation questions stay drawn by the template with their settings.
  assert.ok(config.properties.some((p: { format: string; label: string }) => p.format === 'GROUP' && p.label === 'Budget'));
  assert.ok(config.properties.some((p: { format: string; label: string }) => p.format === 'GROUP' && p.label === 'Notes'));
  const fieldsJson = JSON.parse(files['FIELDS.json']) as { nodeId: string }[];
  assert.deepEqual(fieldsJson.map(entry => entry.nodeId).sort(), ['budget', 'chat-q']);
  // The template draws the region's field at the designed place, with a hint while it is empty.
  assert.match(files['index.tsx'], new RegExp(`renderRegion\\("${regionOf('title').name}", "Recipe title \\(\\.RecipeTitle\\)", <p className='studio-slot-help' hidden>`));
  assert.match(files['index.tsx'], /Add the field Recipe title \(\.RecipeTitle\) here in App Studio/);
  // A field placed in its region and still in the view's own field list is drawn once, in the designed place.
  assert.match(files['index.tsx'], /placedValues\.add\(item\.config\.value\)/);
  assert.ok(files['index.tsx'].includes("const placedHere = (item: { getPConnect: () => any }) => name === "), 'placed fields are matched by a non-empty value');
  assert.ok(files['index.tsx'].includes("valueOf(item) !== '' && placedValues.has(valueOf(item))"), 'a valueless item (view, group) is never taken for a placed field');
  // A field of Pega's embedded form left in the form by a guarded redesign: the page's first empty region draws the form
  // whole (full width), once, and the form is not drawn again under the template.
  assert.ok(files['index.tsx'].includes("if (!item && empty && page && !forms.has(page) && (FORM_LOOKS[page]?.at ?? property) === property)"), 'the embedded form moves to its first region only');
  assert.ok(files['index.tsx'].includes("const found = metadata.type === 'Group' ? embeddedFormIn("), 'also a form inside one of Pega\'s Groups (live M-16001)');
  assert.ok(files['index.tsx'].includes("if (metadata.type === 'Group') return !!metadata.children?.length && metadata.children.every("), 'a Group holding only moved forms is not drawn again below');
  // A section heading takes the portal's own h2 (the size Pega gives its list titles beside it, live M-16002).
  assert.doesNotMatch(files['styles.ts'], /\.studio-native-content h2 \{ font-size/);
  assert.ok(files['index.tsx'].includes("if (!nested) titled.add(entry);"), 'a form Pega titles itself is marked; one inside a Group is not');
  assert.ok(files['index.tsx'].includes("<div className={titled.has(item) ? 'studio-moved studio-moved-titled' : 'studio-moved'}>"));
  assert.ok(files['index.tsx'].includes('return movedField(item, titledForms, property);'));
  assert.ok(files['styles.ts'].includes('.studio-native-content:has(> h2):is(:has(+ .studio-moved-titled), :has(+ * .studio-moved-titled)) { display: none; }'));
  assert.ok(files['index.tsx'].includes("String(metadata.config?.context ?? '').replace(/^@P /, '') === `.${page}`"), 'matched by the form\'s context');
  assert.ok(files['index.tsx'].includes("placedValues.add(`@P .${property}`)"), 'its fields count as placed, so coversPlacedFields drops the form from the list below');
  assert.match(files['styles.ts'], /\*:has\(> \.studio-moved\) \{ grid-column: 1 \/ -1; max-width: none !important; \}/);
  // A field the view always hides (Set up's hidden field) is never drawn by the template, editable or read-only (live RC-13021);
  // a conditional one is left to Pega.
  assert.ok(files['index.tsx'].includes("configOf(item).visibility === false || configOf(item).visibility === 'false'"));
  assert.ok(files['index.tsx'].includes('const keep = items.filter(item => !placedHere(item) && !alwaysHidden(item));'));
  assert.ok(files['DetailsRender.tsx'].includes("if (config?.visibility === false || config?.visibility === 'false') return;"));
  assert.match(files['index.tsx'], /Properties the template draws itself/);
  assert.ok(files['index.tsx'].includes("/^@P \\.[A-Za-z_][\\w.]*$/.test(value)"), 'the generated pattern keeps its escapes');
  // The default (no mode) still draws every field itself.
  const older = JSON.parse(exportFormTemplate(design, resolveTheme(design.theme), templateDefaults(design))['config.json']);
  assert.ok(older.properties.some((p: { format: string; label: string }) => p.format === 'GROUP' && p.label === 'Recipe title'));
});

test('"{.Property}" in a design\'s text is filled from the open case in published templates', () => {
  const design = createDesign('blank');
  design.root.children = [{ ...createNode('heading'), text: 'Recipe {.RecipeTitle}' }, { ...createNode('button'), text: 'Open {.RelatedName}', detail: 'case:{.RelatedCaseID}' }];
  const files = exportFormTemplate(design, resolveTheme(design.theme), templateDefaults(design));
  assert.match(files['index.tsx'], /const caseValue = \(path: string\): string =>/);
  assert.match(files['index.tsx'], /\.replace\(\/\\\{\(\?:@P\\s\+\)\?\\\.\(\[A-Za-z_\]/);
  assert.match(files['index.tsx'], /\{t\("Recipe \{\.RecipeTitle\}"\)\}/);
  assert.match(files['StudioInteractive.tsx'], /export function fillCase/);
});

test('freeToGrid groups a free canvas into rows of up to three columns, keeping every child and id', async () => {
  const { freeToGrid, convertFormToGrid, formCanvas } = await import('./studio.ts');
  const at = (kind: Parameters<typeof createNode>[0], id: string, x: number, y: number, height = 0) => ({ ...createNode(kind), id, x, y, w: 200, height });
  const canvas = { ...createNode('free'), id: 'canvas', name: 'Page', height: 900, children: [
    at('input', 'right', 400, 100), at('input', 'left', 0, 110), // overlapping y ranges: one row, ordered by x
    at('heading', 'title', 0, 0, 40), // alone above them
    ...[0, 1, 2, 3, 4].map(index => at('input', `w${index}`, index * 150, 300 + index * 5)), // five side by side: wraps
    at('textarea', 'notes', 0, 500),
  ] };
  const grid = freeToGrid(canvas);
  assert.equal(grid.kind, 'column');
  assert.equal(grid.id, 'canvas');
  assert.equal(grid.height, 0);
  assert.equal(grid.name, 'Page');
  // Every child kept, ids unchanged, positions dropped.
  const placed = flatten(grid).filter(node => node.kind !== 'row' && node.id !== 'canvas');
  assert.deepEqual(placed.map(node => node.id).sort(), canvas.children.map(node => node.id).sort());
  assert.ok(placed.every(node => node.x === 0 && node.y === 0 && node.w === 0));
  // Rows in y order: heading alone, a 2-column row, the five wrapped into 3 + 2 (same column count), the textarea alone.
  assert.deepEqual(grid.children.map(node => node.kind === 'row' ? `${node.columns}:${node.children.map(child => child.id).join(',')}` : node.id),
    ['title', '2:left,right', '3:w0,w1,w2', '3:w3,w4', 'notes']);
  assert.ok(grid.children.every(node => node.kind !== 'row' || node.columns <= 3));
  // Measured heights decide overlap: a tall heading takes the next items into its row.
  assert.equal(freeToGrid(canvas, { title: { w: 200, h: 120 } }).children[0].kind, 'row');
  // Not a free canvas: unchanged.
  const column = createNode('column');
  assert.equal(freeToGrid(column), column);
  // The design-level conversion: a free root, or a stack root holding just a free canvas; the result parses.
  const design = { ...createDesign('blank'), usedFor: 'step' as const, root: canvas };
  assert.equal(formCanvas(design)?.id, 'canvas');
  const converted = convertFormToGrid(design);
  assert.equal(converted.root.kind, 'column');
  assert.equal(formCanvas(converted), null);
  parseDesign(structuredClone(converted));
  const nested = { ...design, root: { ...createNode('column'), id: 'root', children: [canvas] } };
  assert.equal(convertFormToGrid(nested).root.children[0].kind, 'column');
  assert.equal(formCanvas(createDesign('blank')), null, 'an empty canvas has nothing to convert');
  const flow = createDesign('application');
  assert.equal(convertFormToGrid(flow), flow, 'a flow layout is left as it is');
});

test('"When clicked" on a metric, a card and a hero: one control in Pega, the runner and the exported app; never a card holding controls', async () => {
  const { createDesign, createNode, exportFormTemplate, templateDefaults, clickTargetOf, parseDesign } = await import('./studio.ts');
  const { resolveTheme } = await import('./themes.ts');
  const { previewPayload } = await import('./constellation-preview.ts');
  const { exportReactApp } = await import('./react-export.ts');
  const design = createDesign('blank');
  design.root = { ...design.root, kind: 'column' };
  const metric = { ...createNode('metric'), id: 'm1', text: '12', detail: 'Open cases', options: { target: 'case:{.RelatedCaseID}' } };
  const hero = { ...createNode('hero'), id: 'h1', text: 'Welcome', options: { ...createNode('hero').options, target: 'action:pyUpdateCaseDetails' } };
  const plainCard = { ...createNode('card'), id: 'c1', options: { target: 'https://example.org/help' }, children: [{ ...createNode('heading'), id: 'c1h', text: 'Help' }] };
  const formCard = { ...createNode('card'), id: 'c2', options: { target: 'case:RC-1' }, children: [{ ...createNode('input'), id: 'c2i', property: 'RecipeTitle' }] };
  design.root.children = [metric, hero, plainCard, formCard];
  const parsed = parseDesign(design);
  assert.equal(clickTargetOf(parsed.root.children[0]), 'case:{.RelatedCaseID}');
  assert.equal(clickTargetOf(parsed.root.children[3]), '', 'a card with a field inside is not one control');
  assert.throws(() => parseDesign({ ...design, root: { ...design.root, children: [{ ...metric, options: { target: 'javascript:alert(1)' } }] } }), /target|When clicked|option/i);
  // Pega: StudioClick around the drawn part, imported from the interactive runtime.
  const files = exportFormTemplate(parsed, resolveTheme(parsed.theme), { ...templateDefaults(parsed), mode: 'editable' });
  const index = files['index.tsx'];
  assert.match(index, /import \{ [^}]*StudioClick[^}]*\} from '\.\/StudioInteractive';/);
  assert.match(index, /<StudioClick target="case:\{\.RelatedCaseID\}" label="Open cases: 12" getPConnect=\{getPConnect\}>/);
  assert.match(index, /<StudioClick target="action:pyUpdateCaseDetails"/);
  assert.match(index, /<StudioClick target="https:\/\/example\.org\/help"/);
  assert.doesNotMatch(index, /<StudioClick target="case:RC-1"/);
  assert.ok(files['StudioInteractive.tsx']?.includes('export function StudioClick('));
  // Runner: the target travels only where it applies.
  const payload = previewPayload(parsed, resolveTheme(parsed.theme), { dark: false });
  assert.equal(payload.root.children[0].options.target, 'case:{.RelatedCaseID}');
  assert.equal(payload.root.children[3].options.target, undefined);
  // Exported app: a role=button wrapper and clickOn (links and cases).
  const view = exportReactApp(parsed)['src/StudioView.tsx'];
  assert.match(view, /<div role="button" tabIndex=\{0\} className="studio-click" aria-label=\{"Open cases: 12"\} onClick=\{\(\) => clickOn\("case:\{\.RelatedCaseID\}"\)\}/);
  assert.match(view, /const clickOn = \(target: string\) =>/);
  assert.doesNotMatch(view, /clickOn\("case:RC-1"\)/);
});

test('a layout set to "one Pega group" publishes as one region for Pega\'s Group; off by default; not with other parts', async () => {
  const { pegaGroupsOf, slotNameOf } = await import('./studio.ts');
  const make = (kind: Kind, props: Partial<StudioNode> = {}, children: StudioNode[] = []): StudioNode => ({ ...createNode(kind), ...props, children });
  const title = make('input', { text: 'Recipe title', property: 'RecipeTitle' });
  const notes = make('textarea', { text: 'Cooking notes', property: 'CookingDetails.CookingNotes' });
  const card = make('card', { text: 'Cooking', options: { pegaGroup: true } }, [make('row', { columns: 2 }, [title, notes])]);
  const off = make('card', { text: 'Other' }, [make('input', { text: 'Servings', property: 'Servings' })]);
  const mixed = make('card', { text: 'Mixed', options: { pegaGroup: true } }, [make('heading', { text: 'Hi' }), make('input', { text: 'Cuisine', property: 'CuisineType' })]);
  const design = { ...createDesign('application'), root: { ...createDesign('application').root, children: [card, off, mixed] } };
  const groups = pegaGroupsOf(design, node => node.kind === 'input' || node.kind === 'textarea');
  assert.deepEqual(groups.map(group => [group.node.id, group.members.map(member => member.id)]), [[card.id, [title.id, notes.id]]]);
  const options = { ...templateDefaults(design), mode: 'pega' as const };
  const files = exportFormTemplate(design, resolveTheme(design.theme), options);
  const regions = JSON.parse(files['config.json']).properties.filter((property: { format?: string }) => property.format === 'CONTENTPICKER');
  const group = regions.find((region: { name: string }) => region.name === slotNameOf(card.id));
  assert.deepEqual(group, { name: slotNameOf(card.id), label: 'Cooking (Pega group)', format: 'CONTENTPICKER', addTypeList: ['Fields'], allowCreatingGroup: true });
  assert.ok(!regions.some((region: { name: string }) => region.name === slotNameOf(title.id) || region.name === slotNameOf(notes.id)), 'its fields have no region of their own');
  assert.ok(regions.some((region: { name: string }) => region.name === slotNameOf(off.children[0].id)), 'option off: a region per field');
  assert.ok(regions.some((region: { label?: string }) => region.label === 'Cuisine (.CuisineType)'), 'a layout with other parts stays drawn by the template');
  assert.match(files['index.tsx'], /studio-native-group[\s\S]*Pega group \\"Cooking\\": run Set up in Pega/);  // Size to content: a field or group section holding only its hidden Set up hint takes no room (pilot P-7 review).
  assert.match(files['styles.ts'], /\.studio-native-field:not\(:has\(> :not\(\.studio-slot-help\[hidden\]\)\)\), \.studio-native-group:not\(:has\(> :not\(\.studio-slot-help\[hidden\]\)\)\) \{ display: contents; \}/);
});

test('a field the template draws goes through StudioRule with its Required setting, so Pega\'s Submit waits for it', () => {
  const design = createDesign('application');
  const title = { ...createNode('input'), text: 'Recipe title', property: 'RecipeTitle', required: true };
  design.root = { ...design.root, children: [title] };
  const files = exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), mode: 'editable' as const });
  assert.match(files['index.tsx'], /<StudioRule getPConnect=\{getPConnect\} rules=\{RULES\["[^"]+"\]\} property="RecipeTitle" setting="\w+Value" label="Recipe title" required=\{props\.\w+Required === true\}/);
  // The rules run in the shipped rules runtime (src/runtime/StudioRule*.tsx), next to rules.ts.
  assert.match(files['index.tsx'], /^import \{ StudioRule \} from '\.\/StudioRule';$/m);
  assert.match(files['StudioRuleField.tsx'], /ruleState\(rules, required, get, pegaWhens\(pConnect\)\)/);
  assert.match(files['StudioRule.tsx'], /studioSubmitCheck\(pConnect, property/);
  for (const name of ['StudioRuleDisplay.tsx', 'StudioRuleField.tsx', 'StudioRule.tsx']) assert.doesNotMatch(files[name], /from '\.\.\/|\.tsx';/, name);
  assert.match(files['StudioRuleField.tsx'], /from '\.\/rules';/);
  assert.ok(files['rules.ts']?.includes('export function valueProblem'));
  // The field shows its rule problem itself (live 2026-12-04, RC-22001: "Recipe title is required." was shown under a
  // control still marked aria-invalid="false"): the control gets the problem, the wrapper does not print it again.
  assert.match(files['index.tsx'], /required=\{props\.\w+Required === true\} inline >\{rule => \(/);
  assert.match(files['index.tsx'], /getPConnect=\{getPConnect\} problem=\{rule\.problem\} warning=\{rule\.warning\} testId="RecipeTitle"/);
  assert.match(files['StudioRuleField.tsx'], /problem && !quiet && !inline \?/);
  const fieldFile = Object.entries(files).find(([name, source]) => name.endsWith('.tsx') && source.includes("'aria-invalid': Boolean(message)"));
  assert.ok(fieldFile, 'the drawn field component');
  assert.match(fieldFile![1], /props\.upperValidatemessage \|\| props\.problem \|\|/);
  // Warn only (item 5): the field shows its "warn when" message in the place of its helper text (described by the same
  // id, never aria-invalid), not while read-only; the rules runtime works it out and never adds it to Submit's checks.
  assert.ok(fieldFile![1].includes("const warning = !message && !readOnly && !displayOnly ? props.warning || '' : '';"));
  // No nested ternary (Pega's lint refuses it: no-nested-ternary, live publish 2026-12-08): the class is worked out first.
  assert.ok(fieldFile![1].includes("else if (warning) helpClass = 'studio-warning';"));
  assert.ok(fieldFile![1].includes("className={helpClass}"));
  assert.match(files['StudioRuleField.tsx'], /const warning = property && rule\.visible && !rule\.readOnly \? fieldWarning\(rules, get, pegaWhens\(pConnect\), translate\) : '';/);
  assert.doesNotMatch(files['StudioRuleField.tsx'].slice(files['StudioRuleField.tsx'].indexOf('const problemNow'), files['StudioRuleField.tsx'].indexOf('const rule = ')), /warning/i, 'the Submit check never reads the warning');
  assert.ok(files['rules.ts']?.includes('export function fieldWarning'));
});

test('a template field its condition (or a card around it) hides goes back to the value it opened with, like Pega\'s own fields (probe 8)', () => {
  const design = createDesign('application');
  const shownWhen = { visible: { match: 'all' as const, when: [{ property: 'Decision', op: 'is' as const, value: 'Reject' }] } };
  const reason = { ...createNode('input'), text: 'Reason', property: 'Reason', rules: shownWhen };
  const detail = { ...createNode('input'), text: 'Detail', property: 'Detail' };
  const card = { ...createNode('card'), rules: shownWhen, children: [detail] };
  design.root = { ...design.root, children: [reason, card] };
  const files = exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), mode: 'editable' as const });
  const index = files['index.tsx'];
  const runtime = files['StudioRuleField.tsx'];
  // The field resets through the property its Value setting is bound to in App Studio (never only the design's name).
  assert.match(runtime, /const reference = name \? pConnect\.getStateProps\?\.\(\)\?\.\[name\] : undefined;/);
  assert.match(index, /property="Reason" setting="\w+Value"/);
  // The card passes the fields inside it, each with its setting: hiding the card resets them too.
  assert.match(index, /contains=\{\[\["Detail","\w+Value"\]\]\}/);
  assert.match(runtime, /if \(rule\.visible\) return;/);
  // Reset and left out of the Submit like Pega's own hidden fields: the recorded change is dropped too (P17).
  assert.match(runtime, /updateFieldValue\(`\.\$\{name\}`, back \?\? '', \{ removePropertyFromChangedList: true \}\)/);
  assert.ok(runtime.indexOf('updateFieldValue(`.${name}`, back') < runtime.indexOf('if (!rule.visible) return null;'));
  // The required message is found by value, not by its English words, so a translated message still waits (P17).
  assert.match(runtime, /valueProblem\(get\(property\), rules\?\.check, now\.required, label \?\? '', translate\)/);
  assert.doesNotMatch(runtime, /is required\\\.\$/);
});

test('{.Property} in a published template\'s static parts is the case value: the markup keeps it, the text goes through t (R12)', () => {
  const design = createDesign('blank');
  const alert = { ...createNode('alert'), id: 'tip', text: 'Hello {.RecipeTitle}', detail: 'Serves {.Servings} people' };
  design.root = { ...createNode('column'), children: [alert, { ...createNode('input'), property: 'RecipeTitle', text: 'Title' }] };
  const files = exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), name: 'Static', label: 'Static' });
  const index = files['index.tsx'];
  assert.match(JSON.parse(files['static-markup.json']).tip.html, /Hello \{\.RecipeTitle\}/);
  assert.match(index, /<StaticPart id="tip" label="[^"]*" t=\{t\} \/>/);
  // t: Pega's translation first, then each {.Property} replaced with the open case's value.
  assert.ok(index.includes(".replace(/\\{(?:@P\\s+)?\\.([A-Za-z_][\\w.]*)\\}/g, (_found: string, path: string) => caseValue(path))"), 't fills {.Property} and {@P .Property}');
  // Text nodes and translated attributes of a static part go through t.
  assert.match(STATIC_RENDER_TSX, /return words\(word\) \? text\.replace\(word, t\(word\)\) : text;/);
  // An interaction's facts and a call pop's caller are static parts too: bound the same way.
  const pop = { ...createNode('callpop'), id: 'pop', text: '{.CustomerName}', detail: '{.Phone}\nAbout {.pyID}' };
  const facts = { ...createNode('interaction'), id: 'facts', detail: 'Customer | {.CustomerName}' };
  design.root = { ...createNode('column'), children: [pop, facts] };
  const bound = exportFormTemplate(design, resolveTheme(design.theme), { ...templateDefaults(design), name: 'Static', label: 'Static' });
  const markup = JSON.parse(bound['static-markup.json']);
  assert.match(markup.pop.html, /\{\.CustomerName\}[\s\S]*\{\.Phone\}/);
  assert.match(markup.facts.html, /\{\.CustomerName\}/);
  assert.match(bound['index.tsx'], /<StaticPart id="pop" label="[^"]*" t=\{t\} \/>/);
});

test("the runner's field kinds match the studio's (a design is drawn when its fields are the step's)", async () => {
  const { readFileSync } = await import('node:fs');
  // StudioForm's FIELD_KINDS is explain-field.ts DESIGN_FIELD_KINDS (shared with "Explain fields" in ConstellationPreview).
  const form = readFileSync(new URL('../pega-runner/src/studio/StudioForm.tsx', import.meta.url), 'utf8');
  assert.match(form, /FIELD_KINDS: ReadonlySet<string> = DESIGN_FIELD_KINDS;/);
  const source = readFileSync(new URL('../pega-runner/src/studio/explain-field.ts', import.meta.url), 'utf8');
  const listed = /DESIGN_FIELD_KINDS: ReadonlySet<string> = new Set\(\[([^\]]*)\]\)/.exec(source)![1].match(/'([a-z]+)'/g)!.map(item => item.slice(1, -1));
  const { fieldKinds: studioFields } = await import('./studio.ts');
  assert.deepEqual([...listed].sort(), [...studioFields].sort());
});

test('insertNode adds after a given child of the container, else at the end', () => {
  const root = { ...createNode('column'), children: [createNode('text'), createNode('text')] };
  const added = createNode('button');
  assert.deepEqual(insertNode(root, root.id, added, root.children[0].id).children.map(child => child.id), [root.children[0].id, added.id, root.children[1].id]);
  assert.equal(insertNode(root, root.id, added).children.at(-1)!.id, added.id);
});

test('npm test runs every test file of the studio (a new file can never be left out)', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const script = JSON.parse(readFileSync('package.json', 'utf8')).scripts.test as string;
  assert.equal(script, 'node scripts/run-tests.mjs');
  const { testFiles } = await import('../scripts/run-tests.mjs');
  const listed: string[] = testFiles();
  const onDisk = ['src', 'server', 'scripts'].flatMap(dir => readdirSync(dir).filter(name => name.endsWith('.test.ts')).map(name => `${dir}/${name}`));
  assert.deepEqual(onDisk.filter(file => !listed.includes(file)), []);
  assert.ok(listed.includes('src/studio.test.ts') && listed.includes('server/pack.test.ts'));
  assert.ok(listed.length >= 69, `found ${listed.length} test files`);
});

test('static parts in Pega: an outside link opens in a new tab, an in-page anchor stays in the page (live 2026-12-05)', () => {
  // Seen live on 26.1.1: a custom component's "#tpl-…" anchor opened a new tab in the Work Portal.
  assert.ok(STATIC_RENDER_TSX.includes("if (element.localName === 'a' && typeof props.href === 'string' && !props.href.startsWith('#')) { props.target = '_blank'; props.rel = 'noreferrer noopener'; }"));
  assert.ok(!STATIC_RENDER_TSX.includes("if (element.localName === 'a' && props.href) { props.target = '_blank'"));
});

test('Opens in: older designs open as a page; only Modal is stored, so Page round-trips unchanged', async () => {
  const { opensInOf, withOpensIn, PEGA_MODAL_WIDTH } = await import('./studio.ts');
  const design = createDesign('application');
  const old = parseDesign(JSON.parse(JSON.stringify(design)));
  assert.equal(opensInOf(old), 'page');
  assert.ok(!('opensIn' in old));
  const modal = withOpensIn(design, 'modal');
  assert.equal(modal.opensIn, 'modal');
  assert.equal(opensInOf(parseDesign(JSON.parse(JSON.stringify(modal)))), 'modal');
  assert.equal(withOpensIn(modal, 'modal'), modal);
  const back = withOpensIn(modal, 'page');
  assert.ok(!('opensIn' in back));
  assert.deepEqual(JSON.parse(JSON.stringify(back)), JSON.parse(JSON.stringify(design)));
  assert.equal(withOpensIn(design, 'page'), design);
  // 'page' written by hand, or anything unknown, is dropped on parse.
  for (const value of ['page', 'drawer', 3, undefined]) assert.ok(!('opensIn' in parseDesign({ ...JSON.parse(JSON.stringify(design)), opensIn: value })), String(value));
  // The 26.1 React SDK's modal content width (studio-model.ts PEGA_MODAL_WIDTH: 900 px dialog, 16 px margins, 24 px padding).
  assert.equal(PEGA_MODAL_WIDTH, 900 - 2 * 16 - 2 * 24);
});

test('exports: Name | Text lines split, fixed choices show labels, percents clamp (T0-7, T0-8, T0-10)', async () => {
  const { pegaGroupHeading } = await import('./studio.ts');
  const part = (kind: Parameters<typeof createNode>[0], props: Partial<ReturnType<typeof createNode>> = {}) => ({ ...createNode(kind), ...props });
  const design = createDesign('blank');
  design.root = { ...createNode('column'), children: [
    part('region', { name: 'Content' }),
    part('tabs', { text: 'Fallback', detail: 'First | One\nSecond | Two' }),
    part('accordion', { text: 'Fallback', detail: 'Sec one | Body one\nSec two | Body two' }),
    part('select', { text: 'Pick', detail: 'Easy|E\nHard|H' }),
    part('radio', { text: 'Pick one', detail: 'Easy|E\nHard|H' }),
    part('progress', { text: 'Progress', value: 150 }),
    part('breadcrumb', { text: 'You are here', detail: 'Home | case:1\nHere' }),
    part('stat', { text: 'A very long KPI value that must not spill out of its column', detail: 'Total' }),
  ] };
  const html = exportBlueprint(design)['template.html'];
  assert.match(html, /role="tab" aria-selected="true">First<\/button>/);
  assert.match(html, /<div role="tabpanel"><p>One<\/p><\/div><div role="tabpanel" hidden><p>Two<\/p><\/div>/);
  assert.match(html, /<summary>Sec one<\/summary><p>Body one<\/p>/);
  assert.doesNotMatch(html, /First \| One|Sec one \| Body one/);
  assert.match(html, /<option value="E">Easy<\/option><option value="H">Hard<\/option>/);
  assert.match(html, /value="E" \/> Easy<\/label>/);
  assert.match(html, /<progress max="100" value="100"><\/progress>/);
  assert.match(html, /<nav aria-label="You are here">/);
  assert.match(html, /min-w-0 truncate text-3xl font-semibold tracking-tight" title="A very long KPI value/);
  const sdk = Object.values(exportReactSdk(design)).join('\n');
  assert.match(sdk, /<TabsTrigger value="0">\{"First"\}<\/TabsTrigger>/);
  assert.match(sdk, /<TabsContent value="0">\{"One"\}<\/TabsContent>/);
  assert.match(sdk, /<TabsContent value="1">\{"Two"\}<\/TabsContent>/);
  assert.match(sdk, /<AccordionTrigger>\{"Sec one"\}<\/AccordionTrigger><AccordionContent>\{"Body one"\}/);
  assert.match(sdk, /<SelectItem value=\{"E"\}>\{"Easy"\}<\/SelectItem>/);
  assert.match(sdk, /<RadioGroupItem id=\{[^}]*\} value=\{"E"\} \/><Label[^>]*>\{"Easy"\}<\/Label>/);
  assert.match(sdk, /<Progress value=\{100\} \/>/);
  assert.match(sdk, /aria-label="You are here"|nav aria-label=\{"You are here"\}/);
  // T0-11: the unused default text of a new card does not become its Pega group heading.
  assert.equal(pegaGroupHeading({ ...createNode('card'), name: 'Cooking details' }), 'Cooking details');
  assert.equal(pegaGroupHeading({ ...createNode('card'), name: 'Card', text: 'Cooking' }), 'Cooking');
});
