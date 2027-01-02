import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isShellDesign, isShellFrame, shellScreenHeight, shellTemplates } from './shell-templates.ts';
import { createNode } from './studio.ts';
import { createDesign, flatten, parseDesign } from './studio.ts';
import { checkDesign } from './guidelines.ts';
import { resolveTheme } from './themes.ts';
import { createFlow, designFromFields, updateStep } from './flow.ts';
import { exportFlowApp } from './flow-export.ts';
import { appPageKinds, usedForOf } from './publish-kinds.ts';
import { publishBlock, SHELL_BLOCK } from './component-library.ts';

test('App shell templates: valid shell designs that the exported app draws as they say (layout, look, areas)', () => {
  assert.equal(new Set(shellTemplates.map(template => template.id)).size, shellTemplates.length);
  let flow = createFlow('Claim', 'ORG-App-Work-Claim');
  const screen = designFromFields('Enter details', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 's' });
  for (const template of shellTemplates) {
    const design = parseDesign(JSON.parse(JSON.stringify({ ...createDesign('blank'), name: template.title, root: template.build('My app') })));
    assert.ok(isShellDesign(design), `${template.id}: holds an App navigation part`);
    assert.equal(appPageKinds([{ id: 'h', design }], [flow]).get('h'), 'shell', `${template.id}: offered in App pages → App shell`);
    // Not yet picked by any case type: still a page, so Publish to Pega refuses it (review 2b8332a SAFETY).
    assert.equal(usedForOf(design, 'h', []).usedFor, 'page', `${template.id}: an App shell is never a step or widget for Pega`);
    // Every route into Pega (Publish to Pega, batch publish, the redesign run, Export DX) asks publishBlock, also when
    // the person set Used for by hand or the shell was picked as a step screen (review 47f119c).
    assert.equal(publishBlock({ ...design, usedFor: 'step' } as typeof design, { linkedToStep: false }), SHELL_BLOCK, `${template.id}: refused at every publish route`);
    assert.equal(publishBlock(design, { inRedesignRun: true }), SHELL_BLOCK, `${template.id}: refused in the redesign run`);
    const errors = checkDesign(design, { colors: resolveTheme(design.theme) }).filter(issue => issue.severity === 'error');
    assert.deepEqual(errors.map(issue => `${issue.rule}: ${issue.message}`), [], template.id);
    const nav = flatten(design.root).find(item => item.kind === 'appnav')!;
    const files = exportFlowApp({ ...flow, pages: { shell: 'h' } }, { s: screen, h: design });
    const app = files['src/FlowApp.tsx'];
    const layout = template.id.startsWith('top') ? 'top' : 'side';
    assert.equal(nav.options.layout, layout, `${template.id}: layout kept by parseDesign`);
    assert.match(app, new RegExp(`studio-app studio-app-${layout}`), `${template.id}: exported with the ${layout} menu`);
    assert.equal(nav.options.look, 'panel');
    assert.ok(files['src/pages/TopBar.tsx'], `${template.id}: the Header is the bar over every page`);
    assert.equal(Boolean(files['src/pages/RightRail.tsx']), template.id !== 'portal-plain', `${template.id}: Right pane only where the template has one`);
    assert.ok(isShellFrame(design.root), `${template.id}: drawn as the frame on the canvas`);
  }
  assert.ok(!isShellDesign(screen), 'a screen without a menu is not a shell');
});

test('a design without the app menu is not held back as a shell', () => {
  const screen = designFromFields('Enter details', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  assert.equal(publishBlock(screen, {}), '');
});

test('Work Portal shell exports as the app frame: menu with a page item, header search, right pane, /page/ address', () => {
  let flow = createFlow('Claim', 'ORG-App-Work-Claim');
  const screen = designFromFields('Enter details', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 's' });
  const root = shellTemplates.find(template => template.id === 'portal')!.build('Claims', [{ name: 'Claim', id: 'ORG-App-Work-Claim' }]);
  const nav = flatten(root).find(item => item.kind === 'appnav')!;
  nav.detail += '\nClaims report | page:report-id\nGone | page:missing-id';
  const report = { ...designFromFields('Claims report', []), usedFor: 'page' as const };
  const shell = parseDesign(JSON.parse(JSON.stringify({ ...createDesign('blank'), name: 'Shell', root })));
  const files = exportFlowApp({ ...flow, pages: { shell: 'h' } }, { s: screen, h: shell, 'report-id': report });
  const app = files['src/FlowApp.tsx'];
  assert.ok(files['src/pages/MenuPage1.tsx'], 'the page a menu item opens is part of the app');
  // Top bar and right rail (review): designs whose rules read the person wait for D_OperatorID like screens.
  assert.match(app, /import TopBar, \{ USES_OPERATOR as TopBarUsesOperator \} from '\.\/pages\/TopBar';/);
  assert.match(app, /import RightRail, \{ USES_OPERATOR as RightRailUsesOperator \} from '\.\/pages\/RightRail';/);
  assert.match(app, /\{!TopBarUsesOperator \|\| operatorPage\.ready \? <TopBar [^\n]*context=\{TopBarUsesOperator \? operatorPage\.values : undefined\} \/> : operatorPage\.failed \? <OperatorWait who=\{operatorPage\} \/> : null\}/, 'a failed read offers Try again');
  assert.match(app, /const operatorPage = useOperatorPage\(!!token\);\n  const who = useOperator\([^\n]*, operatorPage\.ready\);/, 'the name is read again after Try again');
  assert.match(files['src/index.css'] ?? '', /:root\.ff-dark\.dark:not\(\[data-shell="hue"\]\)/, 'the person\'s dark choice keeps One colour\'s own dark palette');
  assert.match(app, /View=\{RightRail\} operator=\{RightRailUsesOperator\} \/>/);
  assert.match(app, /\{liveCase && \(operator && !who\.ready \? <OperatorWait who=\{who\} \/> : <View liveCase=\{liveCase\} context=\{context && operator \? \{ \.\.\.context, \.\.\.who\.values \} : context\} \/>\)\}/);
  assert.match(app, /pyStatusWork: data\.info\.status, \.\.\.\(data\.me \? \{ OperatorID: data\.operatorPage \} : \{\}\) \}/, 'no empty OperatorID page that "is not" rules would pass');
  // A step waiting for the person cannot be submitted (its Required on the person is unknown).
  assert.match(app, /const waiting = !!live\?\.step && !!SCREEN_USES_OPERATOR\[live\.step\.screen\] && !who\.ready;\n  async function submit\(decision\?: string\) \{\n    if \(!live \|\| waiting\) return;/);
  assert.match(app, /<button disabled=\{busy \|\| waiting\} onClick=\{\(\) => void submit\(\)\}>/);
  // "Try again" asks again everywhere the person is read (the menu too).
  assert.match(app, /retry: \(\) => \{ operator = null; operatorReaders\.forEach\(again => again\(\)\); \}/);
  assert.match(app, /import MenuPage1, \{ USES_OPERATOR as MenuPage1UsesOperator \} from '\.\/pages\/MenuPage1';/);
  assert.match(app, /"claims-report": \{ title: "Claims report", View: MenuPage1, operator: MenuPage1UsesOperator \}/);
  assert.match(app, /Claims report \| page:claims-report/, 'the shipped menu names the page by its address, not the design id');
  assert.doesNotMatch(app, /report-id|missing-id|Gone \|/, 'no studio ids; an item whose page is missing is left out');
  assert.match(app, /New Claim \| create:ORG-App-Work-Claim/, 'the Work Portal items come attached');
  assert.ok(files['src/pages/TopBar.tsx'], 'Header → the bar over every page');
  assert.ok(files['src/pages/RightRail.tsx'], 'Right pane → beside an open case');
  assert.match(app, /page\.name === 'page' && <MenuPage/);
});

test('the page route: /page/<name> opens a menu page, anything else is refused', async () => {
  const { routeOf, pathOf } = await import('./app-routes.ts');
  assert.deepEqual(routeOf('/page/claims-report', ''), { name: 'page', id: 'claims-report' });
  assert.equal(pathOf({ name: 'page', id: 'claims-report' }, ''), '/page/claims-report');
  assert.equal(routeOf('/page/Bad Name', ''), null);
  assert.equal(routeOf('/page/../x', ''), null);
});

test('a designed App shell takes a look: colours over the whole app, its own menu kept; none chosen = its own colours', () => {
  let flow = createFlow('Claim', 'ORG-App-Work-Claim');
  const screen = designFromFields('Enter details', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  flow = { ...updateStep(flow, flow.stages[0].steps[0].id, { designId: 's' }), shellLook: 'aurora' };
  const shell = parseDesign(JSON.parse(JSON.stringify({ ...createDesign('blank'), name: 'Shell', root: shellTemplates[0].build('Claims', []) })));
  const plain = exportFlowApp({ ...flow, pages: { shell: 'h' } }, { s: screen, h: shell });
  assert.doesNotMatch(plain['src/FlowApp.tsx'], /dataset\.shell/, 'a look chosen for the ready-made menu never reaches a designed shell');
  const dusk = exportFlowApp({ ...flow, shellDesignLook: 'dusk', pages: { shell: 'h' } }, { s: screen, h: shell });
  const app = dusk['src/FlowApp.tsx'];
  assert.match(app, /const SHELL_LOOK = "dusk";/);
  assert.match(app, /classList\.add\('dark'\)/);
  assert.match(app, /<AppNav node=\{navFor\(operatorPage\)\}/, 'the designed menu stays');
  assert.doesNotMatch(app, /ff-rail/, 'no ready-made rail');
  assert.match(dusk['src/index.css'], /:root\[data-shell="dusk"\]/);
});

test('a kit as the app look: its theme copied on the flow, on :root[data-shell="kit"], its font installed, dark kits dark', async () => {
  const { parseFlow } = await import('./flow.ts');
  const { builtInKits } = await import('./design-kits.ts');
  let flow = createFlow('Claim', 'ORG-App-Work-Claim');
  const screen = designFromFields('Enter details', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  const kit = builtInKits[0];
  flow = { ...updateStep(flow, flow.stages[0].steps[0].id, { designId: 's' }), shellLook: 'kit', lookKit: { id: 'k1', name: 'Harbour */ kit', theme: { ...kit.theme, style: { ...kit.theme.style!, font: 'inter' } as never } } };
  const files = exportFlowApp(flow, { s: screen });
  assert.match(files['src/FlowApp.tsx'], /const SHELL_LOOK = "kit";/);
  assert.match(files['src/index.css'], /:root\[data-shell="kit"\] \{/);
  assert.doesNotMatch(files['src/index.css'], /Harbour \*\/ kit/, 'a kit name cannot close the CSS comment');
  // Stored flows keep a valid kit look and drop a broken one.
  const kept = parseFlow(JSON.parse(JSON.stringify(flow)));
  assert.equal(kept.shellLook, 'kit');
  assert.equal(kept.lookKit?.name, 'Harbour   kit', 'characters that could end a comment are dropped from the name');
  const broken = parseFlow(JSON.parse(JSON.stringify({ ...flow, lookKit: 'x' })));
  assert.equal(broken.lookKit, undefined);
  assert.equal(broken.shellLook, undefined, 'no kit, no kit look');
});

test('One colour look and brand: palettes on :root[data-shell="hue"], brand name/logo in the menu and tab, stored values cleaned', async () => {
  const { parseFlow, brandOf } = await import('./flow.ts');
  let flow = createFlow('Claim', 'ORG-App-Work-Claim');
  const screen = designFromFields('Enter details', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  const logo = 'data:image/png;base64,iVBORw0KGgo=';
  flow = { ...updateStep(flow, flow.stages[0].steps[0].id, { designId: 's' }), shellLook: 'hue', shellHue: { hue: 160, mood: 'vivid' }, brand: { name: 'Harbour Motor', logo, color: '#0b6bcb' } };
  const files = exportFlowApp(flow, { s: screen });
  const app = files['src/FlowApp.tsx'];
  assert.match(app, /const SHELL_LOOK = "hue";/);
  assert.match(files['src/index.css'], /:root\[data-shell="hue"\]:not\(\.dark\) \{ --background: #[0-9a-f]{6};/);
  assert.match(files['src/index.css'], /:root\[data-shell="hue"\]\.dark \{ color-scheme: dark;/);
  assert.match(app, /const BRAND: \{ name: string; logo: string \} = \{"name":"Harbour Motor","logo":"data:image\/png;base64,iVBORw0KGgo="\};/);
  assert.match(app, /document\.title = BRAND\.name \|\| FLOW\.name;/);
  assert.match(app, /<span className="ff-mark ff-logo" aria-hidden="true"><img src=\{BRAND\.logo\} alt="" \/><\/span>\{BRAND\.name\}/);
  assert.doesNotMatch(app, /"color":"#0b6bcb"/, 'the brand colour feeds the palette in the studio; the app gets no unused value');
  assert.match(app, /const BRAND: \{ name: string; logo: string \} = /, 'typed as given: a name alone or a logo alone still builds (tsc -b, live 2026-12-23)');
  const nameOnly = exportFlowApp({ ...flow, brand: { name: 'Harbour Motor' } }, { s: screen })['src/FlowApp.tsx'];
  assert.match(nameOnly, /<h1 className="studio-app-title">\{BRAND\.name\}<\/h1>/);
  assert.match(nameOnly, /const BRAND: \{ name: string; logo\?: string \} = /);
  const logoOnly = exportFlowApp({ ...flow, brand: { logo } }, { s: screen })['src/FlowApp.tsx'];
  assert.match(logoOnly, /<h1 className="studio-app-title">\{FLOW\.name\}<\/h1>/, 'no name: the case type name on the sign-in screen');
  assert.match(logoOnly, /const BRAND: \{ name\?: string; logo: string \} = /);
  // Behaviours: the marker slides under the current item of the ready-made menu, only with motion allowed; saves say so.
  assert.match(app, /<nav className="studio-app-nav ff-rail" aria-label="Main" ref=\{navMarker\}>\s*<span className="ff-marker" aria-hidden="true" \/>/);
  // Called with the other hooks, before any early return (review: hooks after "Signing you in…" crashed the app).
  assert.match(app, /if \(marker\.style\.opacity !== '1'\) \{ marker\.style\.transition = 'none'; place\(\); void marker\.offsetWidth; marker\.style\.transition = ''; \} else place\(\);/, 'first shown in place, no slide from the corner');
  const markerAt = app.indexOf('const navMarker = useNavMarker(');
  assert.ok(markerAt > 0 && markerAt < app.indexOf('if (!configured) return <Prototype />;'), 'the marker hook runs before the early returns');
  assert.match(app, /useNavMarker\(page\.name \+ ':' \+ \(page\.name === 'page' \? page\.id : ''\) \+ ':' \+ prefs\.collapsed \+ ':' \+ !!token \+ ':' \+ zoneRead\)/);
  assert.match(app, /<h1 className="studio-app-title">\{BRAND\.name\}<\/h1><\/div>\n\s*<p>Sign in with your Pega account/, 'the brand on the sign-in screen');
  assert.match(app, /const toastsHeld = \(\) => !!toastBox && \(toastBox\.matches\(':hover'\) \|\| toastBox\.contains\(document\.activeElement\)\);/, 'a note stays while pointed at or focused, read at expiry');
  assert.match(app, /if \(toastsHeld\(\)\) timeToast\(id\); else dropToast\(id\);/);
  assert.match(files['src/index.css'], /@media \(max-width: 720px\) \{ \.ff-rail \{ position: relative; \} \}/, 'desktop rail stays sticky');
  assert.match(app, /import \{ useEffect, useLayoutEffect, useRef, useState \} from 'react';/);
  assert.match(files['src/index.css'], /@media \(prefers-reduced-motion: no-preference\) \{ \.ff-rail > \.ff-marker \{ transition: transform/);
  assert.doesNotMatch(files['src/index.css'].replace(/@media \(prefers-reduced-motion: no-preference\) \{[^\n]*\n/g, ''), /\.ff-marker \{[^}]*transition/, 'no slide outside the reduced-motion query');
  assert.match(files['src/index.css'], /\.ff-rail\.ff-marked \.ff-nav\[aria-current="true"\] \{ background: transparent; box-shadow: none; \}/);
  assert.match(app, /<div className="ff-toasts" role="status" aria-live="polite" ref=\{box => \{ toastBox = box; \}\}>/);
  assert.match(app, /notify\('Saved: ' \+ live\.name\);\s*open\(next/);
  assert.match(app, /notify\('Case details saved'\);/);
  assert.match(app, /toasts = \[\.\.\.toasts\.slice\(-2\), \{ id, text \}\]/, 'at most three at a time');
  // A designed menu has no ready-made rail, so no marker code (nothing unused in the app).
  const designed = exportFlowApp({ ...flow, shellLook: 'classic' }, { s: screen })['src/FlowApp.tsx'];
  assert.doesNotMatch(designed, /useNavMarker/);
  assert.match(designed, /<Toasts \/>/, 'save notes in every app');
  // Without a brand: the case type's name and its first letter, as before.
  const plain = exportFlowApp({ ...flow, brand: undefined }, { s: screen })['src/FlowApp.tsx'];
  assert.doesNotMatch(plain, /BRAND/);
  assert.match(plain, /\{FLOW\.name\.trim\(\)\.charAt\(0\)\.toUpperCase\(\)\}<\/span>\{FLOW\.name\}/);
  // Stored values: a valid hue look and brand stay; anything else is dropped, never shipped.
  const kept = parseFlow(JSON.parse(JSON.stringify(flow)));
  assert.equal(kept.shellLook, 'hue');
  assert.deepEqual(kept.shellHue, { hue: 160, mood: 'vivid' });
  assert.deepEqual(kept.brand, { name: 'Harbour Motor', logo, color: '#0b6bcb' });
  const broken = parseFlow(JSON.parse(JSON.stringify({ ...flow, shellHue: { hue: 'teal' } })));
  assert.equal(broken.shellHue, undefined);
  assert.equal(broken.shellLook, undefined, 'no hue, no One colour look');
  assert.equal(brandOf({ logo: 'data:text/html;base64,PHNjcmlwdD4=' }), undefined, 'only image types');
  assert.equal(brandOf({ logo: 'javascript:alert(1)' }), undefined);
  assert.equal(brandOf({ logo: `data:image/png;base64,${'A'.repeat(200_001)}` }), undefined, 'size-limited');
  assert.equal(brandOf({ logo: 'data:image/svg+xml;base64,PHN2Zz4=" onerror="x' }), undefined, 'nothing after the base64');
  assert.deepEqual(brandOf({ name: '  </style><b>Acme\u0000  ', color: 'red' }), { name: '/style b Acme' });
});

test('menu page items ship only as known page addresses (review S2, B2, B3), the export loads them (B1)', async () => {
  const { flowDesignIds } = await import('./flow-export.ts');
  let flow = createFlow('Claim', 'ORG-App-Work-Claim');
  const screen = designFromFields('Enter details', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 's' });
  const root = shellTemplates[0].build('Claims', []);
  const nav = flatten(root).find(item => item.kind === 'appnav')!;
  const long = 'A'.repeat(49) + ' report';
  nav.detail += `\nReports | Page:rep\npage:rep\nBroken | page:constructor\n${long} | page:long`;
  const shell = parseDesign(JSON.parse(JSON.stringify({ ...createDesign('blank'), name: 'Shell', root })));
  const page = (name: string) => ({ ...designFromFields(name, []), usedFor: 'page' as const });
  const designs = { s: screen, h: shell, rep: page('Reports'), long: page('Long') };
  const ids = flowDesignIds({ ...flow, pages: { shell: 'h' } }, id => (designs as Record<string, typeof shell>)[id]);
  assert.ok(ids.includes('rep') && ids.includes('long'), 'the export loads the pages the menu opens');
  const app = exportFlowApp({ ...flow, pages: { shell: 'h' } }, designs)['src/FlowApp.tsx'];
  const menu = /"detail": "(.*)"/.exec(app)?.[1] ?? '';
  assert.doesNotMatch(menu, /page:rep\b|page:constructor|page:long\b|Page:|Broken/, `no studio id ships, whatever its case: ${menu}`);
  assert.match(menu, /\\nReports \| page:reports\\nReports \| page:reports/, 'a target-only line shows the page\'s name');
  assert.match(app, /Reports \| page:reports/);
  const slug = /\| page:(a{40,}[a-z0-9-]*)/.exec(app)?.[1];
  assert.ok(slug && !slug.endsWith('-'), `the address name never ends in a dash: ${slug}`);
});

test('an older shell with a container called "Header" gains no top bar (review S3); the frame\'s own Header does', () => {
  let flow = createFlow('Claim', 'ORG-App-Work-Claim');
  const screen = designFromFields('Enter details', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 's' });
  const old = createDesign('blank');
  const header = { ...createNode('column'), name: 'Header', children: [createNode('heading')] };
  old.root = { ...old.root, children: [{ ...createNode('appnav'), detail: 'My work | work' }, header] };
  const files = exportFlowApp({ ...flow, pages: { shell: 'o' } }, { s: screen, o: parseDesign(JSON.parse(JSON.stringify(old))) });
  assert.equal(files['src/pages/TopBar.tsx'], undefined);
});

test('the two kit looks keep their own copies (review B4)', () => {
  let flow = createFlow('Claim', 'ORG-App-Work-Claim');
  const screen = designFromFields('Enter details', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 's' });
  const a = { id: 'a', name: 'A', theme: { theme: 'constellation', radius: 4, primary: '' } };
  const b = { id: 'b', name: 'B', theme: { theme: 'constellation', radius: 20, primary: '' } };
  const both = { ...flow, shellLook: 'kit', lookKit: a, shellDesignLook: 'kit', designLookKit: b };
  const ready = exportFlowApp(both, { s: screen })['src/index.css'];
  assert.match(ready, /:root\[data-shell="kit"\] \{[^}]*--radius: 0\.25rem/);
});

test('menu items: a label-only line is read as its target, as the runtime does', async () => {
  const { parseMenuItems } = await import('./menu-items.ts');
  assert.deepEqual(parseMenuItems('work\nMy cases | cases'), [{ label: 'work', target: 'work' }, { label: 'My cases', target: 'cases' }]);
});

test('review round 2: stray page ids never ship, unreadable kits drop only the kit, old designed-shell kits carry over', async () => {
  const { parseFlow } = await import('./flow.ts');
  let flow = createFlow('Claim', 'ORG-App-Work-Claim');
  const screen = designFromFields('Enter details', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 's' });
  const root = shellTemplates[0].build('Claims', []);
  const nav = flatten(root).find(item => item.kind === 'appnav')!;
  nav.detail += '\npage:secret-id | work\nX | work | page:secret-id';
  const shell = parseDesign(JSON.parse(JSON.stringify({ ...createDesign('blank'), name: 'Shell', root })));
  const app = exportFlowApp({ ...flow, pages: { shell: 'h' } }, { s: screen, h: shell })['src/FlowApp.tsx'];
  assert.doesNotMatch(app, /secret-id/);
  assert.match(app, /Object\.hasOwn\(MENU_PAGES, id\)/, '/page/constructor finds no page');
  const kept = parseFlow(JSON.parse(JSON.stringify({ ...flow, shellLook: 'kit', lookKit: { id: 'k', name: 'K', theme: { theme: 'from-a-newer-studio', radius: 4 } } })));
  assert.equal(kept.name, 'Claim', 'the case type stays');
  assert.equal(kept.lookKit, undefined);
  assert.equal(kept.shellLook, undefined);
  const old = parseFlow(JSON.parse(JSON.stringify({ ...flow, shellDesignLook: 'kit', lookKit: { id: 'k', name: 'K', theme: { theme: 'constellation', radius: 4, primary: '' } } })));
  assert.equal(old.shellDesignLook, 'kit');
  assert.equal(old.designLookKit?.id, 'k');
});

test('a Work Portal frame whose menu column was renamed keeps its Header and Right pane', () => {
  let flow = createFlow('Claim', 'ORG-App-Work-Claim');
  const screen = designFromFields('Enter details', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 's' });
  const root = shellTemplates[0].build('Claims', []);
  root.children[0] = { ...root.children[0], name: 'Sidebar' };
  const shell = parseDesign(JSON.parse(JSON.stringify({ ...createDesign('blank'), name: 'Shell', root })));
  assert.ok(isShellFrame(shell.root));
  const files = exportFlowApp({ ...flow, pages: { shell: 'h' } }, { s: screen, h: shell });
  assert.ok(files['src/pages/TopBar.tsx'] && files['src/pages/RightRail.tsx']);
});

test('an older step form with a menu part on it is not offered as an App shell', () => {
  const root = shellTemplates[0].build('Claims', []);
  assert.ok(isShellDesign({ root }));
  assert.ok(isShellDesign({ root, usedFor: 'page' }));
  assert.ok(!isShellDesign({ root, usedFor: 'step' }));
  assert.ok(!isShellDesign({ root, usedFor: 'widget' }));
});

test('a right pane with Attachments and Pulse: the exported cockpit leaves its own cards out; no pane, no change', () => {
  let flow = createFlow('Claim', 'ORG-App-Work-Claim');
  const screen = designFromFields('Enter details', [{ property: 'Title', label: 'Title', kind: 'input', required: true, options: [] }]);
  flow = { ...updateStep(flow, flow.stages[0].steps[0].id, { designId: 's' }), casePage: { layout: 'cockpit' } as never };
  const shell = parseDesign(JSON.parse(JSON.stringify({ ...createDesign('blank'), name: 'Shell', root: shellTemplates[0].build('Claims', []) })));
  const app = exportFlowApp({ ...flow, pages: { shell: 'h' } }, { s: screen, h: shell })['src/FlowApp.tsx'];
  assert.match(app, /inPane=\{\{"attachments":true,"pulse":true\}\}/);
  const plain = exportFlowApp(flow, { s: screen })['src/FlowApp.tsx'];
  assert.doesNotMatch(plain, /inPane=/);
});

test('An App shell on the canvas is one screen: its height follows the canvas, and only its areas scroll', () => {
  assert.equal(shellScreenHeight(752, 56), 1342, 'the visible height in design pixels at this zoom');
  assert.equal(shellScreenHeight(752, 100), 752);
  assert.equal(shellScreenHeight(200, 100), 480, 'a very low window keeps a usable frame (the canvas scrolls)');
  const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.fits-screen \.layout-column\.shell-frame\{height:var\(--screen-height\);min-height:0;grid-template-rows:auto minmax\(0,1fr\)\}/);
  assert.match(css, /\[data-shell-area=menu\],\[data-shell-area=right\]\)>\.node-content\{[^}]*overflow:hidden auto/);
  assert.match(css, /\[data-shell-area=work\]>:not\(\.selection-label,\.pega-region\)\{[^}]*overflow:auto/);
});

test('a new brand colour moves the One colour look at once; the slider, a new name and removing the colour do not', async () => {
  const { withBrand } = await import('./flow.ts');
  const { hueOfColour } = await import('./hue-palette.ts');
  const start = { ...createFlow('Claim', 'C'), shellLook: 'hue', shellHue: { hue: 20, mood: 'vivid' as const } };
  const branded = withBrand(start, { color: '#0b6bcb' });
  assert.deepEqual(branded.shellHue, { hue: hueOfColour('#0b6bcb'), mood: 'vivid' }, 'the mood stays');
  const moved = { ...branded, shellHue: { hue: 99, mood: 'calm' as const } };
  assert.equal(withBrand(moved, { color: '#0b6bcb', name: 'Harbour' }).shellHue?.hue, 99, 'a colour set on the slider stays');
  const removed = withBrand(moved, undefined);
  assert.equal(removed.shellHue?.hue, 99);
  assert.equal('brand' in removed, false);
  assert.equal(withBrand({ ...start, shellLook: 'daylight' }, { color: '#0b6bcb' }).shellHue?.hue, 20, 'under another look the saved colour is not changed unseen');
  assert.equal(withBrand(start, { color: '#808080' }).shellHue?.hue, 20, 'a grey has no hue to follow');
});
