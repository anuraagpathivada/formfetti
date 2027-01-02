import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GROUNDING_MAX, GROUNDING_SKILLS, NAMES_MAX, SKILLS, SKILL_EXCERPT_MAX, appNames, groundingNote, groundingText, loadSkills, proposedProperties, requestGrounding, skillExcerpt } from './ai-grounding.ts';
import type { Grounding, SkillExcerpt } from './ai-grounding.ts';
import type { CatalogProperty, PegaCatalog } from './pega-catalog.ts';
import type { AuthoringCall } from './pega-setup.ts';
import { createDesign, createNode } from './studio.ts';

const property = (id: string, extra: Partial<CatalogProperty> = {}): CatalogProperty => ({ id, label: id, type: 'Text', caseTypes: ['Recipe Capture'], options: [], description: '', system: /^p[xyz][A-Z]/.test(id), ...extra });
const catalog = (properties: CatalogProperty[], dataPages: PegaCatalog['dataPages'] = []): PegaCatalog => ({ server: 's', loadedAt: 1, properties, dataPages });

test('the plan’s skills: D1 for the design AI, D2 for the component plan, by Pega’s canonical names', () => {
  assert.deepEqual(GROUNDING_SKILLS.design, ['rules-rule-ui-view/references/view-template-patterns', 'rules-rule-ui-view/references/field-type-selection', 'rules-rule-ui-view/references/view-anti-patterns']);
  assert.deepEqual(GROUNDING_SKILLS.plan, ['rules-rule-ui-view/references/field-type-selection', 'rules-rule-ui-view/references/data-field-decision-tree']);
});

test('a skill excerpt drops front matter and code, keeps the named sections and is cut at a line end', () => {
  const raw = '---\nname: view-template-patterns\ndescription: x\n---\n# View Template Patterns\nIntro.\n## ListView (Worklist / Case Type List)\nLists.\n```json\n{"big": "payload"}\n```\n## DataReference — SimpleTableSelect\nNot wanted.\n## View Type Comparison (DefaultForm variants)\n| a | b |\n### Step Form\n- DefaultForm';
  const excerpt = skillExcerpt(SKILLS.layouts, raw);
  assert.doesNotMatch(excerpt.text, /^---|name: view-template/);
  assert.doesNotMatch(excerpt.text, /payload/);
  assert.match(excerpt.text, /\[example omitted\]/);
  assert.doesNotMatch(excerpt.text, /Not wanted/, 'sections not named are left out');
  assert.match(excerpt.text, /View Type Comparison[\s\S]*Step Form/);
  const long = skillExcerpt(SKILLS.fieldTypes, `# Field Type Selection\n${'| Text | TextInput |\n'.repeat(2000)}`);
  assert.ok(long.text.length <= SKILL_EXCERPT_MAX);
  assert.match(long.text, /\|\n\[… cut for length; the full text is Pega's skill rules-rule-ui-view\/references\/field-type-selection\]$/);
  assert.equal(skillExcerpt(SKILLS.antiPatterns, '# View Anti-Patterns\nOnly this.').text, '# View Anti-Patterns\nOnly this.', 'a skill without named sections is kept whole');
  assert.match(skillExcerpt(SKILLS.dataFields, '# Data Field Decision Tree\n## Decision Tree — Which Path?\n```\nWhat kind?\n├─ Path A\n```\n## Dependency Graphs\nLong.').text, /├─ Path A/, 'plain text trees stay');
});

test('the application’s names: own properties (not px/py/pz) with type, choices and case types, then data pages, capped', () => {
  const names = appNames(catalog([property('RecipeTitle'), property('SpiceLevel', { options: ['Mild', 'Hot'] }), property('pyLabel')], [{ id: 'D_RecipeList', label: 'Recipes', className: 'C', structure: 'List', queryable: true, parameters: ['Cuisine'], fields: [] }]));
  assert.match(names, /- RecipeTitle \(Text; Recipe Capture\)/);
  assert.match(names, /- SpiceLevel \(Text; choices Mild \/ Hot; Recipe Capture\)/);
  assert.doesNotMatch(names, /pyLabel/);
  assert.match(names, /Data pages:\n- D_RecipeList \(List; parameters Cuisine\)/);
  assert.equal(appNames(catalog([])), '');
  const many = appNames(catalog(Array.from({ length: 2000 }, (_, index) => property(`Field${index}`)), [{ id: 'D_Last', label: 'x', className: 'C', structure: 'List', queryable: true, parameters: [], fields: [] }]));
  assert.ok(many.length <= NAMES_MAX);
  assert.match(many, /more not listed/);
  assert.match(many, /D_Last/, 'a long property list never hides the data pages');
});

test('the grounding text: version from the connection, names as proposals the person confirms, skills named; empty when nothing', () => {
  const grounding: Grounding = { version: '26.1.1', names: 'Properties…:\n- RecipeTitle (Text)', skills: [{ name: SKILLS.antiPatterns, text: '# View Anti-Patterns' }], reason: '' };
  const design = groundingText(grounding, 'design');
  assert.match(design, /Pega Infinity 26\.1\.1/);
  assert.match(design, /exact path[\s\S]*only a proposal[\s\S]*never creates a property/);
  assert.match(design, /### rules-rule-ui-view\/references\/view-anti-patterns\n# View Anti-Patterns/);
  assert.match(groundingText(grounding, 'plan'), /say it is new \(the person confirms it\)/);
  assert.equal(groundingText({ version: '', names: '', skills: [], reason: 'not connected' }, 'design'), '');
  const huge = groundingText({ ...grounding, skills: Array.from({ length: 10 }, (_, index) => ({ name: `s${index}`, text: 'x'.repeat(SKILL_EXCERPT_MAX) })) }, 'design');
  assert.ok(huge.length <= GROUNDING_MAX);
  assert.match(groundingNote(grounding), /Grounded in 1 of Pega's skills and your application’s property and data page names \(Pega Infinity 26\.1\.1\)/);
  assert.match(groundingNote({ version: '', names: '', skills: [], reason: 'not connected to Pega' }), /^Not grounded in Pega's skills: not connected to Pega\. The AI uses the studio's built-in Pega rules\.$/);
});

test('the server takes a grounding string up to the cap, nothing else', () => {
  assert.equal(requestGrounding(undefined), '');
  assert.equal(requestGrounding(''), '');
  assert.equal(requestGrounding('ok'), 'ok');
  assert.equal(requestGrounding('x'.repeat(GROUNDING_MAX + 1)), null);
  assert.equal(requestGrounding({ text: 'x' }), null);
});

test('skills are read with get-skill once and kept; a failing skill is skipped and reported', async () => {
  const calls: string[] = [];
  const call: AuthoringCall = async (name, args) => {
    calls.push(`${name} ${args.name}`);
    if (args.name === SKILLS.dataFields) throw new Error('Skill not found');
    return `---\nname: x\n---\n# ${args.name}`;
  };
  const cache = new Map<string, SkillExcerpt>();
  const first = await loadSkills(call, GROUNDING_SKILLS.plan, cache);
  assert.deepEqual(first.skills.map(skill => skill.name), [SKILLS.fieldTypes]);
  assert.match(first.problem, /Skill not found/);
  await loadSkills(call, GROUNDING_SKILLS.plan, cache);
  assert.deepEqual(calls.filter(line => line.includes('field-type-selection')), [`get-skill ${SKILLS.fieldTypes}`], 'read once');
  assert.ok(calls.every(line => line.startsWith('get-skill ')), 'only get-skill is called');
});

test('properties the AI bound that the application lacks are listed as proposals', () => {
  const design = createDesign();
  const title = createNode('input'); title.property = 'RecipeTitle';
  const fresh = createNode('input'); fresh.property = '.ChefNotes';
  const again = createNode('textarea'); again.property = 'ChefNotes';
  design.root.children = [title, fresh, again, createNode('heading')];
  assert.deepEqual(proposedProperties(design, catalog([property('recipetitle')])), ['ChefNotes']);
  assert.deepEqual(proposedProperties(design, catalog([])), [], 'no catalogue read: nothing to compare with');
});

test("a data page's own fields come first, then its keys; other system fields are left out", () => {
  const system = Array.from({ length: 20 }, (_, index) => `pxField${index}`);
  const names = appNames(catalog([], [{ id: 'D_RecipeList', label: 'Recipes', className: 'C', structure: 'List', queryable: true, parameters: [], fields: [...system, 'pyGUID', 'RecipeName', 'RecipeRating'] }]));
  assert.match(names, /- D_RecipeList \(List; fields RecipeName, RecipeRating, pyGUID\)/);
  assert.doesNotMatch(names, /pxField/);
});

test('fields a data part reads that its data page does not list are named', async () => {
  const { createDesign, createNode } = await import('./studio.ts');
  const { unknownSourceFields } = await import('./ai-grounding.ts');
  const design = createDesign('blank');
  design.root = { ...design.root, children: [{ ...createNode('datatable'), source: { dataPage: 'D_RecipeList', parameters: '{}', fields: ['RecipeName', 'Rating'], labels: [], limit: 10, aggregate: 'count' as const } }] };
  assert.deepEqual(unknownSourceFields(design, { dataPages: [{ id: 'D_RecipeList', label: '', className: '', structure: 'List', queryable: true, parameters: [], fields: ['RecipeName', 'RecipeRating'] }] }), ['D_RecipeList .Rating']);
});
