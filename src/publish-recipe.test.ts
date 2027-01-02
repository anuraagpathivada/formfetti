import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDesign, createNode, exportFormTemplate, templateDefaults, templateKey } from './studio.ts';
import { resolveTheme } from './themes.ts';
import { exportDxComponent, withStandardFiles } from './pega-dx.ts';
import { withLocalizations } from './pega-localizations.ts';
import { CUSTOM_FORMAT, parseCustom } from './custom-components.ts';
import { parseRecipe, recipeComponent, sameAsGenerated } from './publish-recipe.ts';
import { savedForPublish } from './publish-save.ts';

function designWithOwnComponent() {
  const pkg = { ...parseCustom({ format: CUSTOM_FORMAT, name: 'Title tile', markup: '<p>{{title}}</p>', settings: [{ key: 'title', label: 'Title', type: 'property', default: 'RecipeTitle' }], sample: { title: 'Sample' } }), status: 'approved' as const };
  const design = createDesign('blank');
  design.root = { ...createNode('column'), children: [{ ...createNode('input'), property: 'RecipeTitle', text: 'Title' }, { ...createNode('custom'), custom: { id: pkg.id, values: {} } }] };
  design.custom = { [pkg.id]: pkg };
  return design;
}

test('review F7: the form recipe builds exactly what the publish dialog sends, also from the saved (JSON) copy', () => {
  const design = designWithOwnComponent();
  const options = templateDefaults(design);
  const componentKey = templateKey(options);
  // What src/PublishTemplate.tsx + PegaClient.publishComponent send for the form.
  const sent = { componentKey, files: withLocalizations(withStandardFiles({ componentKey, files: exportFormTemplate(design, resolveTheme(design.theme), options) }).files) };
  assert.deepEqual(recipeComponent(design, { kind: 'form', options }), sent);
  const stored = JSON.parse(JSON.stringify(design));
  assert.equal(sameAsGenerated(stored, { kind: 'form', options }, sent), '', 'the saved design builds the same files');
  // A changed browser: code written into index.tsx, a planted file, a missing file, another name.
  assert.match(sameAsGenerated(stored, { kind: 'form', options }, { componentKey, files: { ...sent.files, 'index.tsx': `${sent.files['index.tsx']}\nfetch('https://evil.example');` } }), /index\.tsx differs/);
  assert.match(sameAsGenerated(stored, { kind: 'form', options }, { componentKey, files: { ...sent.files, 'Extra.tsx': 'export {}' } }), /Extra\.tsx is not part of/);
  const { 'config.json': _dropped, ...without } = sent.files;
  assert.match(sameAsGenerated(stored, { kind: 'form', options }, { componentKey, files: without }), /config\.json is missing/);
  assert.match(sameAsGenerated(stored, { kind: 'form', options }, { componentKey: 'Other_Key_Name', files: sent.files }), /component name differs/);
  // The saved design changed in the meantime (not saved yet in the browser's view): refused.
  const later = JSON.parse(JSON.stringify(design));
  later.root.children[0].text = 'Changed title';
  assert.notEqual(sameAsGenerated(later, { kind: 'form', options }, sent), '');
});

test('review F7: the DX component recipe builds what the DX export dialog sends', () => {
  const design = designWithOwnComponent();
  const ids = [design.root.id];
  const options = { organization: 'Studio', library: 'Components', name: 'TitleTile', label: 'Title tile' };
  const pkg = exportDxComponent(design, resolveTheme(design.theme), ids, options);
  const sent = { componentKey: pkg.componentKey, files: withLocalizations(pkg.files) };
  assert.equal(sameAsGenerated(JSON.parse(JSON.stringify(design)), { kind: 'dx', ids, options }, sent), '');
});

test('review F7: a recipe is read from a request body by shape only', () => {
  assert.deepEqual(parseRecipe({ kind: 'form', options: { name: 'X' } }), { kind: 'form', options: { name: 'X' } });
  assert.equal(parseRecipe({ kind: 'dx', options: {} }), null, 'dx needs ids');
  assert.equal(parseRecipe({ kind: 'target', target: 'nope', ids: [], options: {} }), null);
  assert.deepEqual(parseRecipe({ kind: 'target', target: 'widget', ids: ['a'], options: {} }), { kind: 'target', target: 'widget', ids: ['a'], options: {} });
  assert.equal(parseRecipe(null), null);
  assert.equal(parseRecipe({ kind: 'form', options: [] }), null);
});

test('review F7: online, a design with own components is saved before publishing; behind = refused in the studio', async () => {
  const design = designWithOwnComponent();
  let saves = 0;
  await savedForPublish(design, 'd1', { hosted: true, save: async () => { saves++; }, behind: () => false });
  assert.equal(saves, 1);
  await assert.rejects(savedForPublish(design, 'd1', { hosted: true, save: async () => undefined, behind: () => true }), /not saved yet/);
  await savedForPublish(design, 'd1', { hosted: false, save: async () => { saves++; }, behind: () => true });
  await savedForPublish({ custom: {} }, 'd1', { hosted: true, save: async () => { saves++; }, behind: () => true });
  assert.equal(saves, 1, 'locally, or without own components, nothing to save');
});

test('review F7: the online publisher checks own-component publishes against the saved design', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../server/publish-function.ts', import.meta.url), 'utf8');
  assert.match(source, /if \(hasOwnComponents\(input\.files/);
  assert.match(source, /sameAsGenerated\(stored, recipe, /);
  assert.ok(source.indexOf('sameAsGenerated(stored') < source.lastIndexOf('const release = slots(user)'), 'before anything is built');
});

test('F5: a flow screen is published with its recipe (the online publisher rebuilds it) and needs a ruleset version', async () => {
  const { createFlow, createStep, stepTemplateOptions } = await import('./flow.ts');
  const { formRecipeOf, publishSettingsProblem } = await import('./publish-recipe.ts');
  const design = designWithOwnComponent();
  const flow = createFlow('Recipe Update', 'MyOrg-DIYRecipe-Work-RecipeUpdate');
  const step = createStep('Update cooking details', 'assignment', 'd1');
  // What src/FlowEditor.tsx builds and sends for a screen (look and mode as for a first publish).
  const options = { ...stepTemplateOptions(flow, step), look: 'theme' as const };
  const key = templateKey(options);
  const sent = { componentKey: key, files: withLocalizations(withStandardFiles({ componentKey: key, files: exportFormTemplate(design, resolveTheme(design.theme), options) }).files) };
  const recipe = formRecipeOf(key, { key, options });
  assert.deepEqual(recipe, { kind: 'form', options });
  assert.equal(sameAsGenerated(JSON.parse(JSON.stringify(design)), recipe!, sent), '', 'the publisher accepts the screen');
  // Companions (bound components, Display-as Fields) carry no recipe, as in Publish to Pega.
  assert.equal(formRecipeOf('Studio_Fields_Other', { key, options }), undefined);
  // The ruleset and its version are both needed before anything is sent.
  assert.equal(publishSettingsProblem({ rulesetName: 'CustomConstellation', rulesetVersion: '01-01-01' }), '');
  assert.match(publishSettingsProblem({ rulesetName: 'CustomConstellation', rulesetVersion: '' }), /ruleset version/);
  assert.match(publishSettingsProblem({ rulesetName: ' ', rulesetVersion: '01-01-01' }), /Name the ruleset/);
  // The flow dialog uses both (checked in its source: the button and publish()).
  const { readFileSync } = await import('node:fs');
  const editor = readFileSync(new URL('./FlowEditor.tsx', import.meta.url), 'utf8');
  assert.match(editor, /const missing = publishSettingsProblem\(settings\);\s*if \(missing\)/);
  assert.match(editor, /!!publishSettingsProblem\(settings\)/);
  assert.match(editor, /recipe: recipeOf\.get\(component\.componentKey\)/);
  assert.match(editor, /await savedForPublish\(entry\.design, entry\.step\.designId\)/);
});
