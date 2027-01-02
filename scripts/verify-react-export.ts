// Generates a React app that uses every component of every studio library, installs the real
// packages and type-checks + builds it. Needs network access to npm. Usage: npm run verify:react
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createDesign, createNode, isContainer, kinds } from '../src/studio.ts';
import type { Kind, StudioNode } from '../src/studio.ts';
import { libraries, supports } from '../src/libraries.ts';
import { CUSTOM_FORMAT, parseCustom } from '../src/custom-components.ts';
import { exportReactApp } from '../src/react-export.ts';
import { bindableKinds, defaultSource } from '../src/data-source.ts';
import { addStep, createFlow, createStep, designFromFields, updateStep } from '../src/flow.ts';
import { exportFlowApp } from '../src/flow-export.ts';
import { headerProblems } from './hosted-headers.ts';
import { appPageStarter } from '../src/sections.ts';

/** Record layouts in every library's card: a repeat over a list data page with "{.X}" / "{@P .X}" text, a badge bound
 *  to a record property, a list reading the row ("@R .pyGUID") and a single record inside each row. */
function recordLayouts(): StudioNode[] {
  return libraries.map(library => ({
    ...createNode('card'), name: `Recipes ${library}`, library,
    record: { dataPage: 'D_RecipeList', mode: 'repeat' as const, parameters: '{"Owner": "@P .OwnerID"}', limit: 5, sample: '{"RecipeName": "Bean soup", "Status": "Open", "pyGUID": "R-1"}' },
    children: [
      { ...createNode('heading'), library, text: '{.RecipeName} for {@P .Name}' }, { ...createNode('badge'), library, property: 'Status' },
      { ...createNode('list'), library, source: { ...defaultSource('list'), dataPage: 'D_RecipeSteps', parameters: '{"Recipe": "@R .pyGUID"}' } },
      { ...createNode('column'), library, record: { dataPage: 'D_Recipe', mode: 'single' as const, parameters: '{"pyGUID": "@R .pyGUID"}', limit: 10, sample: '{"Calories": 320}' }, children: [{ ...createNode('metric'), library, text: '{.Calories}', detail: 'Calories' }] },
    ],
  }) as StudioNode);
}

const design = createDesign('blank');
// Rules on every component (shown when), and on fields also required/read-only when and a value check: every
// library's emitter has to accept the run-time required expression and the fieldset wrapper.
const when = (op: 'isNot' | 'checked', value?: string) => ({ match: 'all' as const, when: [{ property: 'Gate', op, ...(value ? { value } : {}) }] });
const RULES = (kind: string) => ['input', 'textarea', 'select', 'checkbox', 'switch', 'radio', 'slider', 'date', 'range', 'rating', 'tags', 'togglegroup'].includes(kind)
  ? { visible: when('isNot', 'hide'), required: when('isNot', 'optional'), readOnly: when('checked'), check: { maxLength: 200 } } : { visible: when('isNot', 'hide') };
design.root = { ...createNode('column'), children: libraries.map(library => ({ ...createNode('card'), name: library, children: kinds.filter(kind => !isContainer({ kind } as StudioNode) && kind !== 'region' && (library === 'shadcn' || supports(library, kind))).map(kind => ({ ...createNode(kind), library, interaction: { hover: 'lift' as const, enter: 'rise' as const, hide: ['mobile' as const], sticky: false, tooltip: `${kind} in ${library}` }, rules: RULES(kind) })) })) };
// Hold to confirm on a button in every library (exported app only), so its wrapper and event types are type-checked
// and built with each library's own button.
design.root.children.push({ ...createNode('card'), name: 'hold', children: libraries.filter(library => library === 'shadcn' || supports(library, 'button')).map(library => ({ ...createNode('button'), library, text: 'Approve', detail: 'action:pyApprove', options: { hold: true } })) });
// Hide what is typed, in every library's input, plain and read-only (its Show control works in a disabled fieldset).
design.root.children.push({ ...createNode('card'), name: 'sensitive', children: libraries.filter(library => library === 'shadcn' || supports(library, 'input')).flatMap(library => (['text', 'phone'] as const).map(type => ({ ...createNode('input'), library, text: `Hidden ${type} ${library}`, property: `Hidden${type}${library}`, options: { type, sensitive: true }, ...(type === 'phone' ? { rules: RULES('input') } : {}) }))) });
// Every heading level in every library.
design.root.children.push({ ...createNode('card'), name: 'headings', children: libraries.flatMap(library => (['page', 'section', 'subsection'] as const).map(level => ({ ...createNode('heading'), library, level, text: `${library} ${level}` }))) });
// Data binding: one bound component of every bindable kind, so the live data path is type-checked and built too.
design.root.children.push({ ...createNode('card'), name: 'bound', children: bindableKinds.map(kind => ({ ...createNode(kind), source: { ...defaultSource(kind), dataPage: 'D_pyMyWorkList' } })) });
// Display parts bound to the case (src/pega-bound-display.ts): video, banner picture, photo, alert tone, location, stage
// progress, and empty states following a page list or the data page of the bound list above.
const opts = (kind: Kind, extra: Record<string, string | boolean>) => ({ ...createNode(kind).options, ...extra });
design.root.children.push({ ...createNode('card'), name: 'bound displays', children: [
  { ...createNode('video'), property: 'TutorialURL' }, { ...createNode('hero'), text: 'Hi {.Name}', property: 'BannerURL' },
  { ...createNode('avatar'), property: 'OwnerName', options: opts('avatar', { photoProperty: 'OwnerPhoto' }) },
  { ...createNode('alert'), property: 'Decision', options: opts('alert', { tones: 'Approved=success' }) },
  { ...createNode('map'), property: 'Address', options: opts('map', { live: true }) },
  { ...createNode('progress'), options: opts('progress', { stageProgress: true }) }, { ...createNode('progressring'), options: opts('progressring', { stageProgress: true }) },
  { ...createNode('empty'), options: opts('empty', { emptyWhen: '.Orders' }) }, { ...createNode('empty'), options: opts('empty', { emptyWhen: 'D_pyMyWorkList' }) },
] });
// A section that starts closed (StudioFold), with a heading and a required field.
design.root.children.push({ ...createNode('card'), name: 'closed section', options: opts('card', { startsClosed: true }), children: [
  { ...createNode('heading'), text: 'Closed section' }, { ...createNode('input'), text: 'In a closed section', property: 'ClosedField', required: true },
] });
// Choices from a data page: a dropdown, radio buttons and a toggle group in every library (run-time CHOICES path).
design.root.children.push({ ...createNode('card'), name: 'choices', children: libraries.flatMap(library => (['select', 'radio', 'togglegroup'] as const).filter(kind => library === 'shadcn' || supports(library, kind)).map(kind => ({ ...createNode(kind), library, property: `Choice${kind}`, options: { ...createNode(kind).options, dataPageName: 'D_pyMyWorkList', keyProperty: 'pzInsKey', labelProperty: 'pyLabel' } }))) });
// Date-times and times in every library (Pega's ISO UTC / HH:mm:ss through src/dates.ts).
design.root.children.push({ ...createNode('card'), name: 'dates', children: libraries.flatMap(library => (['datetime', 'time'] as const).map(type => ({ ...createNode('date'), library, property: `At${type}${library}`, options: { ...createNode('date').options, type } }))) });
// Web fonts: a variable font for the body (Roboto Flex) and a static one for headings, bundled from @fontsource.
design.theme.style = { ...design.theme.style!, font: 'roboto-flex', headingFont: 'lora' };
// Your own React component, built in the app with React 19.
const counter = { ...parseCustom({ format: CUSTOM_FORMAT, name: 'Counter', kind: 'react', settings: [{ key: 'label', label: 'Label', type: 'text', default: 'Votes' }, { key: 'votes', label: 'Votes', type: 'property', default: 'Votes' }], code: "import * as React from 'react';\nimport type { StudioComponentProps } from './studio-component';\nexport default function Component({ settings, value, set }: StudioComponentProps) {\n  const [count, setCount] = React.useState(Number(value) || 0);\n  return <button type=\"button\" onClick={() => { setCount(count + 1); set?.(count + 1); }}>{String(settings.label)} {count}</button>;\n}\n" }), status: 'approved' as const };
design.custom = { [counter.id]: counter };
design.root.children.push({ ...createNode('custom'), custom: { id: counter.id, values: { votes: 'TastingVotes' } } });
// A conversation, so the shared chat runtime is type-checked and built in an app too.
design.root.children.push({ ...createNode('conversation'), children: [{ ...createNode('input'), text: 'Name', property: 'Name' }, { ...createNode('fileupload'), text: 'Photo' }] });
// Record layouts (src/record-source.ts): a card per recipe of a list data page in every library's card, each with "{.X}"
// text, a bound badge and a data part reading the row ("@R"), and a single record (page data page) inside the repeat.
design.root.children.push(...recordLayouts());
const files = exportReactApp(design);
const out = mkdtempSync(join(tmpdir(), 'studio-react-app-'));
for (const [name, text] of Object.entries(files)) { mkdirSync(dirname(join(out, name)), { recursive: true }); writeFileSync(join(out, name), text); }
const shadcn = JSON.parse(files['package.json']).scripts['ui:add']?.replace(/^shadcn add /, '').split(' ') ?? [];
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const step = (label: string, command: string, args: string[]) => {
  console.log(`\n> ${label}`);
  const result = spawnSync(command, args, { cwd: out, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) { console.error(`\n${label} failed. Project kept at ${out}`); process.exit(1); }
};
step('npm install', npm, ['install', '--no-audit', '--no-fund', '--loglevel=error']);
if (shadcn.length) step('shadcn add', npm, ['run', 'ui:add', '--', '--yes', '--overwrite']); // the app's own shadcn, as a user runs it
step('tsc', npx, ['tsc', '-p', '.', '--noEmit']);
// Built with a development token in .env.local (as a developer has it): the build must not carry it (E19).
const TOKEN_MARK = 'studio-dev-token-leak-check';
const noToken = (dir: string, label: string) => {
  const files = (readdirSync(join(dir, 'dist'), { recursive: true }) as string[]).filter(name => /\.(js|html|css|map)$/.test(name));
  const leaked = files.filter(name => readFileSync(join(dir, 'dist', name), 'utf8').includes(TOKEN_MARK));
  if (leaked.length) { console.error(`\n${label}: the production build carries VITE_PEGA_TOKEN (${leaked.join(', ')}). Project kept at ${dir}`); process.exit(1); }
  console.log(`${label}: no development token in the build (${files.length} files checked).`);
};
writeFileSync(join(out, '.env.local'), `VITE_PEGA_SERVER=https://pega.example/prweb/app/x\nVITE_PEGA_TOKEN=${TOKEN_MARK}\n`);
step('vite build', npx, ['vite', 'build', '--logLevel', 'warn']);
noToken(out, 'React app');
// Every part of every library under the security headers the hosting files send (src/hosting-export.ts): nothing blocked.
console.log('\n> open it with the security headers');
const blocked = await headerProblems(join(out, 'dist'));
if (blocked.length) { console.error(`\nBlocked by the security headers, or an error on opening:\n- ${blocked.join('\n- ')}\nProject kept at ${out}`); process.exit(1); }
console.log('Nothing was blocked.');

// Case flow app: designed home and case pages and two designed screens (one with a bound data component) run through the DX API loop.
const flowDir = mkdtempSync(join(tmpdir(), 'studio-flow-app-'));
let flow = createFlow('Verify flow', 'ORG-App-Work-Verify');
const screenA = designFromFields('Applicant', [{ property: 'Applicant.Name', label: 'Name', kind: 'input', required: true, options: [] }]);
const screenB = designFromFields('Decision', [{ property: 'Decision', label: 'Decision', kind: 'select', required: true, options: ['Approve', 'Reject'] }]);
screenB.root.children.push({ ...createNode('datatable'), source: { ...defaultSource('datatable'), dataPage: 'D_pyMyWorkList' } });
// A step screen with Pega widgets on the open case (E11), a button and a menu that run targets (E13–E16), "{.Property}"
// text (E12), a bound metric (E17) and a region for Pega's own step content (E2).
screenA.root.children.push({ ...createNode('casesummary') }, { ...createNode('button'), text: 'Escalate {.Applicant.Name}', detail: 'action:Escalate' },
  { ...createNode('menubutton'), detail: 'Parent | case:{.ParentID}\nDocs | https://example.com' }, { ...createNode('metric'), detail: 'Score', property: 'Score' }, { ...createNode('region'), name: 'Fields' },
  // A record layout on a step: loads through the app's DX caller (liveCase.call).
  ...recordLayouts().slice(0, 1),
  // A section that starts closed: its runtime is a file of its own, one folder above the screen.
  { ...createNode('card'), name: 'closed section', options: { ...createNode('card').options, startsClosed: true }, children: [{ ...createNode('heading'), text: 'Later' }, { ...createNode('input'), text: 'Note', property: 'Note' }] });
flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'a' });
flow = addStep(flow, flow.stages[0].id, createStep('Decide', 'approval', 'b', 'pyApproval'));
// App pages designed in the studio (home + case page from the starters): live Pega widgets and a bound history.
const appPage = (which: 'home' | 'casePage' | 'shell') => { const page = createDesign('blank'); page.root = appPageStarter(which, 'Verify', [{ label: 'Title', property: 'Title' }]); return page; };
flow = { ...flow, pages: { home: 'h', casePage: 'p', shell: 's' } };
const flowFiles = exportFlowApp(flow, { a: screenA, b: screenB, h: appPage('home'), p: appPage('casePage'), s: appPage('shell') });
for (const [name, text] of Object.entries(flowFiles)) { mkdirSync(dirname(join(flowDir, name)), { recursive: true }); writeFileSync(join(flowDir, name), text); }
symlinkSync(join(out, 'node_modules'), join(flowDir, 'node_modules'), 'junction');
cpSync(join(out, 'src/components'), join(flowDir, 'src/components'), { recursive: true });
const flowStep = (label: string, args: string[]) => {
  console.log(`\n> flow app: ${label}`);
  const result = spawnSync(npx, args, { cwd: flowDir, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) { console.error(`\nflow app ${label} failed. Project kept at ${flowDir}`); process.exit(1); }
};
flowStep('tsc', ['tsc', '-p', '.', '--noEmit']);
writeFileSync(join(flowDir, '.env.local'), `VITE_PEGA_SERVER=https://pega.example/prweb/app/x\nVITE_PEGA_TOKEN=${TOKEN_MARK}\n`);
flowStep('vite build', ['vite', 'build', '--logLevel', 'warn']);
noToken(flowDir, 'Case flow app');
const flowBlocked = await headerProblems(join(flowDir, 'dist'));
if (flowBlocked.length) { console.error(`\nThe case flow app under the security headers:\n- ${flowBlocked.join('\n- ')}\nProject kept at ${flowDir}`); process.exit(1); }
console.log('Case flow app: nothing was blocked by the security headers.');
rmSync(flowDir, { recursive: true, force: true });
// The same flow with the built-in case page: the Case cockpit (src/CaseCockpit.tsx + src/cockpit.ts) with a title
// property and header fields, type-checked and built.
const cockpitDir = mkdtempSync(join(tmpdir(), 'studio-flow-cockpit-'));
const cockpitFiles = exportFlowApp({ ...flow, pages: { home: 'h' }, shellLook: 'dusk', casePage: { layout: 'cockpit', title: '.Title', fields: 'Title | .Title\n.Amount' } }, { a: screenA, b: screenB, h: appPage('home'), s: appPage('shell') });
if (!cockpitFiles['src/CaseCockpit.tsx']) { console.error('The built-in case page did not ship the Case cockpit.'); process.exit(1); }
for (const [name, text] of Object.entries(cockpitFiles)) { mkdirSync(dirname(join(cockpitDir, name)), { recursive: true }); writeFileSync(join(cockpitDir, name), text); }
symlinkSync(join(out, 'node_modules'), join(cockpitDir, 'node_modules'), 'junction');
cpSync(join(out, 'src/components'), join(cockpitDir, 'src/components'), { recursive: true });
for (const [label, args] of [['tsc', ['tsc', '-p', '.', '--noEmit']], ['vite build', ['vite', 'build', '--logLevel', 'warn']]] as const) {
  console.log(`\n> cockpit app: ${label}`);
  const result = spawnSync(npx, [...args], { cwd: cockpitDir, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) { console.error(`\ncockpit app ${label} failed. Project kept at ${cockpitDir}`); process.exit(1); }
}
rmSync(cockpitDir, { recursive: true, force: true });
rmSync(out, { recursive: true, force: true });
console.log(`\nReact app export verified: ${libraries.length} libraries, ${Object.keys(files).length} files, type-checked and built; case flow app (${Object.keys(flowFiles).length} files) type-checked and built.`);
