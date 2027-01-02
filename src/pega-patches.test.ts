import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readlinkSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { defaultPatch, lineOfPatch, patchOf, pegaPatches } from './pega.ts';
import { workspace } from '../server/publish-workspace.ts';
// @ts-expect-error plain JavaScript module
import { isBasePatch, patchPackages, pegaPatches as scriptPatches, pegaTargets } from '../scripts/publish-packages.mjs';

test('the studio offers exactly the patches the publisher builds for', () => {
  assert.deepEqual(pegaPatches['25.1'], Object.keys(scriptPatches[25]));
  assert.deepEqual(pegaPatches['26.1'], Object.keys(scriptPatches[26]));
  assert.equal(defaultPatch['25.1'], pegaTargets[25].infinity);
  assert.equal(defaultPatch['26.1'], pegaTargets[26].infinity);
  assert.ok(isBasePatch('26.1.1') && !isBasePatch('26.1.0'));
});

test('a patch follows its release line; older settings keep the patch they were built with', () => {
  assert.equal(lineOfPatch('25.1.0'), '25.1');
  assert.equal(lineOfPatch('26.1.2'), '26.1');
  assert.equal(lineOfPatch('24.2.4'), null);
  assert.equal(patchOf({ pegaVersion: '26.1' }), '26.1.1');
  assert.equal(patchOf({ pegaVersion: '25.1', pegaPatch: '25.1.0' }), '25.1.0');
  // A patch of the other line (edited settings) falls back to the line's default.
  assert.equal(patchOf({ pegaVersion: '25.1', pegaPatch: '26.1.2' }), '25.1.3');
});

test('a patch build swaps only the Cosmos packages', () => {
  const base = scriptPatches[26]['26.1.1'];
  const older = patchPackages('26', '26.1.0');
  assert.ok(older.includes('@pega/cosmos-react-core@9.5.5-8') && older.includes('@pega/cosmos-react-wss@9.5.5-8'));
  assert.ok(!older.some((spec: string) => spec.endsWith(`@${base}`)));
  assert.ok(older.includes('react@18.3.1') && older.includes('styled-components@5.3.11'));
});

test('a patch workspace links the patch’s own packages and the base install for the rest', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'patch-ws-'));
  const pkg = (folder: string) => { mkdirSync(folder, { recursive: true }); writeFileSync(path.join(folder, 'package.json'), '{}'); };
  const modules = path.join(root, 'node_modules');
  const overlay = path.join(root, 'patches', '26.1.0', 'node_modules');
  for (const name of ['react', '@pega/cosmos-react-core', '@pega/dx-component-builder-sdk']) pkg(path.join(modules, name));
  for (const name of ['@pega/cosmos-react-core', '@types/dompurify']) pkg(path.join(overlay, name));
  // A folder without package.json in the overlay never replaces a base package.
  mkdirSync(path.join(overlay, 'react', 'node_modules'), { recursive: true });
  const dir = workspace(modules, overlay);
  try {
    const target = (name: string) => readlinkSync(path.join(dir, 'node_modules', name));
    assert.equal(target('@pega/cosmos-react-core'), path.join(overlay, '@pega/cosmos-react-core'));
    assert.equal(target('@pega/dx-component-builder-sdk'), path.join(modules, '@pega/dx-component-builder-sdk'));
    assert.equal(target('react'), path.join(modules, 'react'));
    assert.equal(target('@types/dompurify'), path.join(overlay, '@types/dompurify'));
    // Without an overlay the whole base install is linked as before.
    const plain = workspace(modules);
    assert.equal(realpathSync(path.join(plain, 'node_modules')), realpathSync(modules));
    rmSync(plain, { recursive: true, force: true });
  } finally { rmSync(dir, { recursive: true, force: true }); rmSync(root, { recursive: true, force: true }); }
});

import { compareVersions, meets, requirementsOf, unmetRequirements } from './pega-requirements.ts';
import { checkDesign } from './guidelines.ts';
import { createDesign, createNode, exportFormTemplate, flatten, insertNode } from './studio.ts';
import { exportDxComponent } from './pega-dx.ts';

test('versions compare by number and requirements name their oldest patch', () => {
  assert.equal(compareVersions('25.1.10', '25.1.3'), 1);
  assert.equal(compareVersions('26.1.1', '26.1.1'), 0);
  assert.equal(compareVersions('26.1.0', '26.1.1'), -1);
  const scan = { ...createNode('input'), options: { type: 'scan' } };
  assert.deepEqual(requirementsOf(scan).map(item => item.id), ['scanner']);
  assert.deepEqual(requirementsOf(createNode('input')), []);
  assert.ok(meets('26.1.2', requirementsOf(scan)[0]) && !meets('26.1.0', requirementsOf(scan)[0]) && !meets('25.1.5', requirementsOf(scan)[0]));
  assert.equal(unmetRequirements([scan], '26.1.1').length, 0);
  assert.equal(unmetRequirements([scan], '25.1.3').length, 1);
});

test('a scan field is an error for an older server, with a quick fix; nothing without a connected server', () => {
  const design = createDesign('application');
  const card = flatten(design.root).find(item => item.kind === 'card')!;
  const scan = { ...createNode('input'), text: 'Parcel code', property: 'ParcelCode', options: { type: 'scan' } };
  const withScan = { ...design, root: insertNode(design.root, card.id, scan) };
  const finding = checkDesign(withScan, { pegaPatch: '26.1.0' }).find(issue => issue.rule === 'pega-version');
  assert.ok(finding && finding.severity === 'error' && finding.nodeId === scan.id);
  assert.match(finding.message, /26\.1\.1 or newer.*26\.1\.0/);
  const fixed = finding.autofix!.apply(withScan);
  assert.equal(flatten(fixed.root).find(item => item.id === scan.id)!.options.type, 'text');
  assert.ok(!checkDesign(withScan, { pegaPatch: '26.1.1' }).some(issue => issue.rule === 'pega-version'));
  assert.ok(!checkDesign(withScan).some(issue => issue.rule === 'pega-version'));
});

test('a published scan field uses Pega’s Scanner; other inputs never import it', () => {
  const design = createDesign('application');
  const card = flatten(design.root).find(item => item.kind === 'card')!;
  const scan = { ...createNode('input'), text: 'Parcel code', property: 'ParcelCode', options: { type: 'scan' } };
  const withScan = { ...design, root: insertNode(design.root, card.id, scan) };
  const field = exportDxComponent(withScan, {}, [scan.id], { organization: 'Studio', library: 'Test', name: 'Scan', label: 'Scan' });
  const source = Object.entries(field.files).filter(([name]) => name.endsWith('.tsx')).map(([, text]) => text).join('\n');
  assert.match(source, /import \{ Scanner \} from '@pega\/cosmos-react-core'/);
  assert.match(source, /<Scanner /);
  const plain = exportDxComponent(design, {}, [flatten(design.root).find(item => item.kind === 'input')!.id], { organization: 'Studio', library: 'Test', name: 'Plain', label: 'Plain' });
  assert.doesNotMatch(Object.values(plain.files).join('\n'), /Scanner/);
});

test('voice input on a text area needs Infinity 25.1.2: refused before, built with Pega’s speech button after', () => {
  const design = createDesign('application');
  const card = flatten(design.root).find(item => item.kind === 'card')!;
  const voice = { ...createNode('textarea'), text: 'Inspection notes', property: 'InspectionNotes', options: { voice: true } };
  const withVoice = { ...design, root: insertNode(design.root, card.id, voice) };
  const finding = checkDesign(withVoice, { pegaPatch: '25.1.1' }).find(issue => issue.rule === 'pega-version');
  assert.ok(finding && finding.nodeId === voice.id);
  assert.equal(flatten(finding.autofix!.apply(withVoice).root).find(item => item.id === voice.id)!.options.voice, false);
  assert.ok(!checkDesign(withVoice, { pegaPatch: '25.1.2' }).some(issue => issue.rule === 'pega-version'));
  const field = exportDxComponent(withVoice, {}, [voice.id], { organization: 'Studio', library: 'Test', name: 'Voice', label: 'Voice' });
  const source = Object.entries(field.files).filter(([name]) => name.endsWith('.tsx')).map(([, text]) => text).join('\n');
  assert.match(source, /import \{ SpeechToTextButton, useSpeechRecognition \} from '@pega\/cosmos-react-core'/);
  assert.match(source, /<VoiceTextArea view=\{view\} \/>/);
});

test('Rewrite with AI needs Infinity 26.1, asks Pega whether its AI is on, and sends this field only', () => {
  const design = createDesign('application'), card = flatten(design.root).find(item => item.kind === 'card')!;
  const area = { ...createNode('textarea'), text: 'What happened', property: 'Description', options: { rewrite: true } };
  const withIt = { ...design, root: insertNode(design.root, card.id, area) };
  const finding = checkDesign(withIt, { pegaPatch: '25.1.5' }).find(issue => issue.rule === 'pega-version');
  assert.equal(flatten(finding!.autofix!.apply(withIt).root).find(item => item.id === area.id)!.options.rewrite, false);
  assert.ok(!checkDesign(withIt, { pegaPatch: '26.1.0' }).some(issue => issue.rule === 'pega-version'));
  const sourceOf = (id: string) => Object.entries(exportDxComponent(withIt, {}, [id], { organization: 'Studio', library: 'Test', name: 'Rewrite', label: 'Rewrite' }).files).filter(([name]) => name.endsWith('.tsx')).map(([, text]) => text).join('\n');
  const source = sourceOf(area.id);
  assert.match(source, /import \{ AIRewrite, Button \} from '@pega\/cosmos-react-core'/);
  assert.match(source, /isGenAIEnabled\(\) === true/);
  assert.match(source, /rewriteText\(\{ originalText: view\.stringValue, rewriteAction, additionalInstructions, context \}\)/);
  assert.doesNotMatch(sourceOf(flatten(design.root).find(item => item.kind === 'input')!.id), /AIRewrite/);
});

test('Pega fields mode keeps scan and voice fields drawn by the template (Pega’s own field has no camera or microphone)', () => {
  const design = createDesign('application');
  const card = flatten(design.root).find(item => item.kind === 'card')!;
  const voice = { ...createNode('textarea'), text: 'Inspection notes', property: 'InspectionNotes', options: { voice: true } };
  const plain = { ...createNode('textarea'), text: 'Plain notes', property: 'PlainNotes' };
  const root = insertNode(insertNode(design.root, card.id, voice), card.id, plain);
  const files = exportFormTemplate({ ...design, root }, {}, { organization: 'Studio', library: 'Test', name: 'VoiceForm', label: 'Voice form', mode: 'pega', columns: 1 } as Parameters<typeof exportFormTemplate>[2]);
  const fields = Object.entries(files).find(([name]) => name.endsWith('FIELDS.json'))![1];
  assert.ok(fields.includes(voice.id), 'the voice field is drawn by the template');
  assert.ok(!fields.includes(plain.id), 'a plain text area is Pega\'s own field');
});

test('Pega\'s 26.1 pieces: marked with their patch, refused before it, embedded as Pega\'s own components', async () => {
  const { kindRequirement } = await import('./pega-requirements.ts');
  assert.equal(kindRequirement('inlineedit')?.minPatch, '26.1.0');
  assert.equal(kindRequirement('classification')?.minPatch, '26.1.0');
  assert.equal(kindRequirement('relatedcontent')?.minPatch, '26.1.2');
  assert.equal(kindRequirement('input'), undefined);
  const design = createDesign('application');
  const card = flatten(design.root).find(item => item.kind === 'card')!;
  const nodes = (['inlineedit', 'classification', 'relatedcontent'] as const).map(kind => createNode(kind));
  const preview = { ...createNode('casepreview'), options: { ...createNode('casepreview').options, panel: true } };
  const root = [...nodes, preview].reduce((tree, node) => insertNode(tree, card.id, node), design.root);
  const withAll = { ...design, root };
  // No check errors without a server; on 26.1.1 only Related content (26.1.2) is refused; on 25.1.5 all four.
  assert.ok(!checkDesign(withAll).some(issue => issue.severity === 'error'));
  assert.deepEqual(checkDesign(withAll, { pegaPatch: '26.1.1' }).filter(issue => issue.rule === 'pega-version').map(issue => issue.nodeId), [nodes[2].id]);
  assert.equal(checkDesign(withAll, { pegaPatch: '25.1.5' }).filter(issue => issue.rule === 'pega-version').length, 4);
  const files = exportFormTemplate(withAll, {}, { organization: 'Studio', library: 'Test', name: 'Pieces', label: 'Pieces', columns: 1 } as Parameters<typeof exportFormTemplate>[2]);
  const source = Object.values(files).join('\n');
  for (const name of ['InlineEdit', 'ClassificationMarking', 'RelatedContentPanel', 'PreviewPanel']) assert.match(source, new RegExp(`import \\{[^}]*\\b${name}\\b[^}]*\\} from '@pega/cosmos-react-core'`));
  // Inline edit writes the bound property through Pega (updateFieldValue) and gets its setting names.
  assert.match(source, /updateFieldValue\(path/);
  assert.match(source, /getPConnect=\{getPConnect\} title=\{props\.inlineedit[a-z0-9]+Title\} values=\{\[/);
  // Found live on 26.1.1 (RC-9001): Cosmos opens InlineEdit's dialog whenever editForm is passed, so it is passed only
  // while editing; ClassificationMarking's bars are position: fixed and covered the step's Submit buttons, so the
  // component's own box contains them; the preview panel's text clears its close button.
  assert.match(source, /editForm=\{draft \? form : undefined\}/);
  assert.match(source, /onCancel=\{\(\) => setDraft\(null\)\}/);
  // Found live on 26.1.1 (2026-11-28, RC-14006): an empty bound value opened the edit box with the design's sample ("—").
  // The box starts with the case value for a bound field; only an unbound field shows its sample.
  const inline = Object.values(files).find(file => file.includes('const start = ')) ?? '';
  const helpers = /type Value[^\n]*\n[\s\S]*?\nconst start = [\s\S]*?\n\};\n/.exec(inline)?.[0].replace(/^interface Props[^\n]*\n/m, '') ?? '';
  assert.match(helpers, /const start = /);
  const ts = await import('typescript');
  const js = ts.transpileModule(`${helpers}\nexport { start };`, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = { exports: {} as { start?: (value: unknown, index: number, bound: boolean) => string } };
  new Function('module', 'exports', js)(mod, mod.exports);
  const start = mod.exports.start!;
  assert.equal(start('', 0, true), '', 'bound and empty: an empty box');
  assert.equal(start(null, 0, true), '');
  assert.equal(start('Soup', 0, true), 'Soup');
  assert.notEqual(start('', 0, false), '', 'unbound: the sample');
  assert.match(source, /onEdit=\{\(\) => setDraft\(labels\.map\(\(_, index\) => start\(values\[index\], index, !!reference\(state\[settings\[index\]\]\)\)\)\)\}/);
  assert.match(source, /const MarkedBox = styled.div`\s*transform: translateZ\(0\);/);
  assert.match(source, /<MarkedBox className='studio-marking'>/);
  assert.match(source, /<PanelBody className='studio-preview-panel'>/);
});
