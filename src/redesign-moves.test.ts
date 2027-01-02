import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanLabel, buildFromPlan, checkPlan, hardCheck, matchesPlan, movesPayload, planAdvice, resolvePlan, screenProblems, sectionHeadings, sectionNameProblem } from './redesign-moves.ts';
import { applyKit, builtInKits } from './design-kits.ts';
import type { SectionPlan } from './redesign-moves.ts';
import { checkMovesPayload } from './ai-moves.ts';
import { designFromFields } from './flow.ts';
import { groupOf, screenPartsOf } from './case-redesign.ts';
import { createNode, flatten } from './studio.ts';
import { parseDesign } from './studio-model.ts';
import type { Design, StudioNode } from './studio.ts';
import type { PegaField } from './pega.ts';

const fields: PegaField[] = [
  { property: 'RecipeTitle', label: 'Recipe title', kind: 'input', required: true, options: [], helper: 'As it appears in the cookbook' },
  { property: 'Description', label: 'Description', kind: 'textarea', required: false, options: [] },
  { property: 'Servings', label: 'Servings', kind: 'input', required: false, options: [], type: 'Integer' },
  { property: 'CookingDetails.CookingTime', label: 'Cooking time', kind: 'input', required: true, options: [] },
  { property: 'CookingDetails.Difficulty', label: 'Difficulty', kind: 'select', required: false, options: ['Easy', 'SECRET-OPTION'] },
  { property: 'Cuisine', label: 'Cuisine', kind: 'select', required: false, options: ['Thai'], rules: { visible: { match: 'all', when: [{ property: 'Servings', op: 'filled' }] } } },
  { property: 'RecipePhotos', label: 'Recipe photos', kind: 'region', required: false, options: [], readOnly: true },
];
const recorded = () => designFromFields('Enter recipe', fields, 'Recipe Capture');
const ids = (design: Design) => screenPartsOf(design).parts.map(part => part.id);
/** A valid plan: own fields in one section (reordered, 2 columns), the embedded page in another. */
const goodPlan = (design: Design): SectionPlan => {
  const parts = screenPartsOf(design).parts;
  const own = parts.filter(part => groupOf(part) === '').map(part => part.id);
  const page = parts.filter(part => groupOf(part).startsWith('page:')).map(part => part.id);
  const lists = parts.filter(part => groupOf(part).startsWith('list:')).map(part => ({ partIds: [part.id], columns: 1 as const }));
  return { sections: [{ partIds: [...own].reverse(), columns: 2, name: 'About the recipe' }, { partIds: page, columns: 1, name: 'Cooking' }, ...lists] };
};
/** Every planted bug below must make the hard check fail. */
const mutate = (design: Design, change: (node: StudioNode) => void, pick: (node: StudioNode) => boolean) => {
  const copy = structuredClone(design);
  const node = flatten(copy.root).find(pick)!;
  change(node);
  return copy;
};

test('moves: a valid plan builds a screen that passes the hard check, keeps every part once, and reorders', () => {
  const design = recorded();
  const plan = goodPlan(design);
  assert.deepEqual(checkPlan(design, plan), []);
  const built = buildFromPlan(design, plan);
  assert.deepEqual(hardCheck(design, built), []);
  assert.deepEqual([...ids(design)].sort(), flatten(built.root).filter(node => ids(design).includes(node.id)).map(node => node.id).sort());
  // Deterministic section names by default (AI names need the person's tick).
  const headings = flatten(built.root).filter(node => node.kind === 'heading').map(node => node.text);
  // The list's section has no heading: the list shows its own label ("Recipe photos" once, not twice).
  assert.deepEqual(headings, ['Cooking details']);
  const named = buildFromPlan(design, plan, true);
  assert.deepEqual(flatten(named.root).filter(node => node.kind === 'heading').map(node => node.text), ['About the recipe', 'Cooking']);
  assert.deepEqual(hardCheck(design, named), []);
  assert.deepEqual(buildFromPlan(design, plan), built, 'same input, same output');
  // The plan's order and columns are what the screen shows.
  const own = plan.sections[0].partIds;
  const placed = flatten(built.root.children[0]).filter(node => own.includes(node.id)).map(node => node.id);
  assert.deepEqual(placed, own, 'order follows the plan');
  const twoColumnRow = flatten(built.root.children[0]).find(node => node.kind === 'row' && node.children.length > 1)!;
  assert.equal(twoColumnRow.columns, 2);
  assert.ok(flatten(built.root.children[1]).filter(node => node.kind === 'row').every(node => node.columns === 1));
  assert.ok(matchesPlan(design, plan, false, built));
  assert.ok(!matchesPlan(design, plan, true, built), 'the names tick is part of the plan');
});

test('moves: a list region gets its own section, named after the list; a step title with @ or < still builds', () => {
  const design = designFromFields('Review Q&A @ desk <today>', fields, 'Recipe Capture');
  const parts = screenPartsOf(design).parts;
  const region = parts.find(part => part.kind === 'region')!;
  assert.equal(groupOf(region), 'list:RecipePhotos');
  const plan = goodPlan(design);
  const mixed = structuredClone(plan); mixed.sections[1].partIds.push(region.id); mixed.sections.pop();
  assert.ok(checkPlan(design, mixed).some(p => /mixes parts/.test(p.text)), 'the region cannot share the page section');
  assert.deepEqual(checkPlan(design, plan), []);
  const built = buildFromPlan(design, plan);
  assert.deepEqual(hardCheck(design, built), []);
  assert.ok(!flatten(built.root).some(node => node.kind === 'heading' && node.text === 'Recipe photos'), 'the list labels itself');
  assert.ok(flatten(built.root).some(node => node.kind === 'region' && node.name.startsWith('Recipe photos')));
});

test('moves: the plan check refuses unknown, missing and duplicate parts, mixed groups, 3 columns and unsafe names', () => {
  const design = recorded();
  const plan = goodPlan(design);
  const withUnknown = structuredClone(plan); withUnknown.sections[0].partIds.push('invented-field');
  assert.match(checkPlan(design, withUnknown).map(p => p.text).join(' '), /Unknown part "invented-field"/);
  const missing = structuredClone(plan); missing.sections[0].partIds.pop();
  assert.match(checkPlan(design, missing).map(p => p.text).join(' '), /missing from the plan/);
  const twice = structuredClone(plan); twice.sections[1].partIds.push(twice.sections[0].partIds[0]);
  assert.match(checkPlan(design, twice).map(p => p.text).join(' '), /placed 2 times/);
  const mixed: SectionPlan = { sections: [{ partIds: ids(design), columns: 1 }] };
  assert.match(checkPlan(design, mixed).map(p => p.text).join(' '), /mixes parts of different groups/);
  const three = structuredClone(plan); (three.sections[0] as { columns: number }).columns = 3;
  assert.match(checkPlan(design, three).map(p => p.text).join(' '), /Columns must be 1 or 2/);
  for (const bad of ['{.Secret}', 'Notes @P', '<b>x</b>', 'x'.repeat(61), ' ', '\u200b', 'Abc\u202edef', 'a\u2028b', 'a\u007fb', 'a\u0085b', '\u3164', '\u2800', '\u115f', '\uffa0', '\u034f', 'x\ue000', 'x\ud800', '\u0301\u0301']) {
    const named = structuredClone(plan); named.sections[0].name = bad;
    assert.ok(checkPlan(design, named).some(p => /Section name/.test(p.text)), bad);
    assert.ok(sectionNameProblem(bad), bad);
  }
  assert.throws(() => buildFromPlan(design, withUnknown), /does not fit the screen/);
  assert.deepEqual(checkPlan(design, { sections: [] }), [{ text: 'The plan has no sections.' }]);
  // Malformed answers are refused, never thrown.
  for (const bad of [{ sections: [null] }, { sections: [{ partIds: [1, 2], columns: 1 }] }, { sections: [{ ...plan.sections[0], name: 123 }, ...plan.sections.slice(1)] }, { sections: [{ ...plan.sections[0], name: ['ok'] }, ...plan.sections.slice(1)] }, {}] as unknown as SectionPlan[]) {
    assert.doesNotThrow(() => checkPlan(design, bad));
    assert.ok(checkPlan(design, bad).length > 0, JSON.stringify(bad));
    assert.throws(() => buildFromPlan(design, bad, true), /does not fit the screen/);
  }
});

test('moves: a saved recording (parsed: its page is a column with Pega\'s group flags off) can be laid out; a real group on the page cannot', () => {
  const saved = parseDesign(JSON.parse(JSON.stringify(recorded())));
  assert.equal(saved.root.kind, 'column');
  assert.deepEqual(screenProblems(saved), []);
  const plan = goodPlan(saved);
  assert.deepEqual(checkPlan(saved, plan), []);
  assert.deepEqual(hardCheck(saved, buildFromPlan(saved, plan)), []);
  const grouped = parseDesign(JSON.parse(JSON.stringify(recorded())));
  grouped.root.options = { ...grouped.root.options, pegaGroup: true };
  assert.match(screenProblems(grouped).join(' '), /"Page" carries options/);
});

test('moves: one embedded page split into two sections is headed once (live: "Incident details" four times)', () => {
  const design = recorded();
  const base = goodPlan(design);
  const [time, difficulty] = base.sections[1].partIds;
  const plan: SectionPlan = { sections: [base.sections[0], { partIds: [time], columns: 1, name: 'Timing' }, { partIds: [difficulty], columns: 1, name: 'Effort' }, ...base.sections.slice(2)] };
  assert.deepEqual(checkPlan(design, plan), []);
  assert.deepEqual(sectionHeadings(design, plan).slice(1, 3), ['Cooking details', '']);
  const built = buildFromPlan(design, plan);
  assert.equal(flatten(built.root).filter(node => node.kind === 'heading' && node.text === 'Cooking details').length, 1);
  assert.deepEqual(hardCheck(design, built), []);
  assert.deepEqual(sectionHeadings(design, plan, true).slice(1, 3), ['Timing', 'Effort'], 'different AI names keep both headings');
});

test('moves: Pega\'s ten-field guidance is advice only', () => {
  const design = recorded();
  assert.deepEqual(planAdvice(goodPlan(design)), []);
  assert.match(planAdvice({ sections: [{ partIds: Array.from({ length: 10 }, (_, i) => `p${i}`), columns: 2 }] })[0], /fewer than ten fields/);
});

test('moves: planted bugs — the hard check catches every change beyond position', () => {
  const design = recorded();
  const built = buildFromPlan(design, goodPlan(design));
  const field = (property: string) => (node: StudioNode) => node.property === property;
  const mutants: [string, Design][] = [
    ['property rebound', mutate(built, node => { node.property = 'OtherProperty'; }, field('RecipeTitle'))],
    ['required dropped', mutate(built, node => { node.required = false; }, field('RecipeTitle'))],
    ['condition dropped', mutate(built, node => { delete node.rules; }, field('Cuisine'))],
    ['label changed', mutate(built, node => { node.text = 'Title'; }, field('RecipeTitle'))],
    ['helper changed', mutate(built, node => { node.helper = 'Made up rule: max 10'; }, field('RecipeTitle'))],
    ['kind changed', mutate(built, node => { node.kind = 'textarea'; }, field('RecipeTitle'))],
    ['options changed', mutate(built, node => { node.options = { ...node.options, dataPageName: 'D_Other' }; }, field('CookingDetails.Difficulty'))],
    ['layout node bound', mutate(built, node => { node.property = 'Secret'; }, node => node.kind === 'card')],
    ['layout node reads {.X}', mutate(built, node => { node.text = 'Total {.Secret}'; }, node => node.kind === 'heading')],
    ['layout node with pegaGroup', mutate(built, node => { node.options = { pegaGroup: 'Group' }; }, node => node.kind === 'card')],
    ['layout node with rules', mutate(built, node => { node.rules = { visible: { match: 'all', when: [] } } as StudioNode['rules']; }, node => node.kind === 'row')],
  ];
  // A part dropped, a part duplicated, an invented field.
  const dropped = structuredClone(built);
  const row = flatten(dropped.root).find(node => node.kind === 'row' && node.children.length)!;
  row.children.pop();
  mutants.push(['part dropped', dropped]);
  const doubled = structuredClone(built);
  const firstRow = flatten(doubled.root).find(node => node.kind === 'row' && node.children.length)!;
  firstRow.children.push(structuredClone(firstRow.children[0]));
  mutants.push(['part duplicated', doubled]);
  const invented = structuredClone(built);
  flatten(invented.root).find(node => node.kind === 'row')!.children.push({ ...createNode('input'), id: 'ai-new', property: 'Invented' });
  mutants.push(['field invented', invented]);
  // Layout-node keys outside the allowlist (each would reach Pega), data on layout nodes, an unbound extra node.
  const card = (node: StudioNode) => node.kind === 'card';
  mutants.push(
    ['layout detail {.X}', mutate(built, node => { node.detail = 'Total {.Secret}'; }, card)],
    ['root detail {@P}', mutate(built, node => { node.detail = '{@P .Salary}'; }, node => node.id === built.root.id)],
    ['layout helper', mutate(built, node => { node.helper = 'Made up'; }, card)],
    ['layout info', mutate(built, node => { node.info = 'Made up'; }, card)],
    ['layout refreshForm', mutate(built, node => { node.refreshForm = 'Servings'; }, card)],
    ['layout interaction', mutate(built, node => { node.interaction = { tooltip: 'x' } as StudioNode['interaction']; }, card)],
    ['layout backgroundImage', mutate(built, node => { node.backgroundImage = 'https://example.com/x.png'; }, card)],
    ['layout required', mutate(built, node => { node.required = true; }, card)],
    ['row with 4 columns', mutate(built, node => { node.columns = 4; }, node => node.kind === 'row')],
    ['layout source', mutate(built, node => { node.source = { dataPage: 'D_X' } as StudioNode['source']; }, card)],
    ['layout record', mutate(built, node => { node.record = { dataPage: 'D_X' } as StudioNode['record']; }, card)],
    ['layout custom', mutate(built, node => { node.custom = { id: 'x', values: {} }; }, card)],
    ['read-only rule dropped', mutate(built, node => { node.options = { ...node.options, readOnly: false }; delete node.rules; }, node => node.kind === 'region')],
  );
  const extraText = structuredClone(built);
  extraText.root.children[0].children.push({ ...createNode('text'), id: 'ai-note', text: 'Fields marked optional may be skipped' });
  mutants.push(['unbound text node added', extraText]);
  const otherCustom = structuredClone(built); otherCustom.custom = { x: {} as never };
  mutants.push(['design packages swapped', otherCustom]);
  const notStep = structuredClone(built); notStep.usedFor = 'page' as Design['usedFor'];
  mutants.push(['usedFor changed', notStep]);
  const opens = structuredClone(built); opens.opensIn = 'modal' as Design['opensIn'];
  mutants.push(['opensIn changed', opens]);
  for (const [name, mutant] of mutants) assert.ok(hardCheck(design, mutant).length > 0, `planted bug not caught: ${name}`);
  // An extra heading made of allowed keys passes the structure check, but not matchesPlan.
  const extraHeading = structuredClone(built);
  extraHeading.root.children[0].children.unshift({ ...createNode('heading'), id: 'ai-h', text: 'Optional fields may be skipped', name: 'x' });
  assert.ok(!matchesPlan(design, goodPlan(design), false, extraHeading), 'extra heading caught by matchesPlan');
  // Position-only changes pass.
  const moved = mutate(built, node => { node.width = 50; node.marginTop = 8; }, field('RecipeTitle'));
  assert.deepEqual(hardCheck(design, moved), []);
});

test('moves: the AI payload carries labels and property names only — planted values never reach it', () => {
  const design = recorded();
  // Plant values a design can hold: a sample value, option rows, a record sample, the design's name.
  const planted = structuredClone(design);
  planted.name = 'PLANTED-DESIGN-NAME host.pega.example.com';
  const input = flatten(planted.root).find(node => node.property === 'RecipeTitle')!;
  input.value = 4242; input.detail = 'PLANTED-SAMPLE-VALUE';
  const select = flatten(planted.root).find(node => node.property === 'CookingDetails.Difficulty')!;
  select.options = { ...select.options, dataPageName: 'D_PLANTED' };
  // Content on non-field parts: a bound text part, a region's text, a field's info.
  select.info = 'PLANTED-INFO';
  const region = flatten(planted.root).find(node => node.kind === 'region')!;
  region.text = 'PLANTED-REGION-TEXT';
  const bound = { ...createNode('text'), id: 'bound-text', property: 'Balance', text: 'Customer PLANTED-PERSON owes 4,000' };
  flatten(planted.root).find(node => node.property === 'Description')!;
  planted.root.children.push(bound);
  const payload = JSON.stringify(movesPayload(planted));
  for (const secret of ['PLANTED-INFO', 'PLANTED-REGION-TEXT', 'PLANTED-PERSON', 'bound-text', 'PLANTED-DESIGN-NAME', 'pega.example.com', 'PLANTED-SAMPLE-VALUE', 'SECRET-OPTION', 'D_PLANTED', '4242', 'As it appears in the cookbook', 'Recipe Capture']) {
    assert.ok(!payload.includes(secret), `leaked: ${secret}`);
  }
  const parts = movesPayload(design).parts;
  assert.deepEqual(parts.find(part => part.property === 'RecipeTitle'), { id: 'p1', kind: 'input', label: 'Recipe title', property: 'RecipeTitle', required: true, group: 'g0' });
  assert.deepEqual(parts.find(part => part.kind === 'region'), { id: `p${parts.length}`, kind: 'region', label: 'Recipe photos', property: 'RecipePhotos', group: 'g2' });
  // A region whose group falls back to its recorded id sends a group number, never the id.
  const odd = structuredClone(design);
  const oddRegion = flatten(odd.root).find(node => node.kind === 'region')!;
  oddRegion.name = 'Photos'; oddRegion.id = 'REC-ID-123';
  assert.ok(!JSON.stringify(movesPayload(odd)).includes('REC-ID-123'));
  // A property that is not a plain path (a data page reference with a parameter value) is not sent.
  const param = structuredClone(design);
  flatten(param.root).find(node => node.property === 'Servings')!.property = 'D_Customer[CustomerID:SECRET123].Name';
  assert.ok(!JSON.stringify(movesPayload(param)).includes('SECRET123'));
  // Recorded ids never leave the studio; the AI's numbers map back.
  for (const part of screenPartsOf(design).parts) assert.ok(!JSON.stringify(parts).includes(part.id), part.id);
  const aiPlan = goodPlan(design);
  const numbered: SectionPlan = { sections: aiPlan.sections.map(section => ({ ...section, partIds: section.partIds.map(id => `p${ids(design).indexOf(id) + 1}`) })) };
  assert.deepEqual(resolvePlan(design, numbered), aiPlan);
  assert.ok(checkPlan(design, resolvePlan(design, { sections: [{ partIds: ['p99'], columns: 1 }] })).some(p => /Unknown part "\?p99"/.test(p.text)));
  // A recorded id the AI was never given is not taken as is, and "p01" is not p1.
  assert.deepEqual(resolvePlan(design, { sections: [{ partIds: [ids(design)[0], 'p01'], columns: 1 }] }).sections[0].partIds, [`?${ids(design)[0]}`, '?p01']);
  for (const part of parts) assert.deepEqual(Object.keys(part).sort().filter(key => !['id', 'kind', 'label', 'property', 'required', 'group'].includes(key)), []);
});

test('moves: screens the AI may not redesign are refused before any call (planted bugs)', () => {
  const design = recorded();
  assert.deepEqual(screenProblems(design), []);
  const refused = (name: string, broken: Design, pattern: RegExp) => {
    assert.match(screenProblems(broken).join(' '), pattern, name);
    assert.ok(checkPlan(broken, goodPlan(design)).length > 0, `${name}: checkPlan`);
    assert.ok(hardCheck(broken, buildFromPlan(design, goodPlan(design))).length > 0, `${name}: hardCheck`);
  };
  // Two parts share an id: a Map would keep the last and drop a field.
  const dup = structuredClone(design);
  const own = flatten(dup.root).filter(node => node.property === 'RecipeTitle' || node.property === 'Description');
  own[1].id = own[0].id;
  refused('duplicate ids', dup, /share an id/);
  // A condition or Pega Group on an unbound container, and on the root.
  const ruled = structuredClone(design);
  const container = { ...createNode('row'), id: 'rec-row', children: ruled.root.children.splice(0, 2), rules: { visible: { match: 'all', when: [{ property: 'Servings', op: 'filled' }] } } } as StudioNode;
  ruled.root.children.unshift(container);
  refused('condition on a container', ruled, /carries rules/);
  const grouped = structuredClone(ruled); flatten(grouped.root).find(node => node.id === 'rec-row')!.rules = undefined;
  delete flatten(grouped.root).find(node => node.id === 'rec-row')!.rules;
  flatten(grouped.root).find(node => node.id === 'rec-row')!.options = { pegaGroup: 'Details' };
  refused('Pega Group on a container', grouped, /carries options/);
  const rootRule = structuredClone(design); rootRule.root.rules = { visible: { match: 'all', when: [] } } as StudioNode['rules'];
  refused('condition on the root', rootRule, /carries rules/);
  // A title with { }, a non-step design, a screen with no fields.
  refused('title with braces', designFromFields('Pay {.Amount}', fields, 'Recipe Capture'), /title holds/);
  const field = structuredClone(design); field.usedFor = 'field' as Design['usedFor'];
  refused('not a step', field, /not a step screen/);
  assert.match(screenProblems(designFromFields('Confirm', [], 'Recipe Capture')).join(' '), /no fields/);
  // A conversation (or any non-layout) container holding the fields, also as the root.
  const chat = structuredClone(design);
  chat.root.children = [{ ...createNode('conversation'), id: 'chat', children: chat.root.children } as StudioNode];
  refused('conversation container', chat, /conversation container/);
  const chatRoot = structuredClone(design); chatRoot.root.kind = 'conversation' as StudioNode['kind'];
  refused('conversation root', chatRoot, /conversation container/);
  // A node sharing the root's id.
  const shared = structuredClone(design);
  shared.root.children.push({ ...createNode('text'), id: shared.root.id, text: 'Do not submit before the audit' });
  refused('id shared with the root', shared, /share an id/);
  // A plain content heading is not the recorded title.
  const warned = structuredClone(design);
  warned.root.children.unshift({ ...createNode('heading'), id: 'warn', text: 'Warning: irreversible' });
  refused('content heading', warned, /would be left out/);
  // The recorded title heading (text = the step name) is still left out, as before.
  const titled = structuredClone(design);
  titled.root.children.unshift({ ...createNode('heading'), id: 'title', text: 'Enter recipe' });
  assert.deepEqual(screenProblems(titled), []);
});

test('moves: a bound heading or text part is a part, not the recorded title (shared screenPartsOf)', () => {
  const design = recorded();
  const withBound = structuredClone(design);
  withBound.root.children.unshift({ ...createNode('heading'), id: 'bound-h', text: 'Amount', property: 'Amount' });
  withBound.root.children.push({ ...createNode('text'), id: 'bound-t', text: 'Owed · Enter recipe', property: 'Total' });
  const ids2 = screenPartsOf(withBound).parts.map(part => part.id);
  assert.ok(ids2.includes('bound-h') && ids2.includes('bound-t'), 'bound heading and text are kept');
  assert.equal(screenPartsOf(withBound).title, 'Enter recipe');
});

test('moves: matchesPlan covers the kit-applied design that is published', () => {
  const design = recorded();
  const plan = goodPlan(design);
  const kit = builtInKits[0];
  const published = applyKit(buildFromPlan(design, plan), kit);
  assert.ok(matchesPlan(design, plan, false, published, kit));
  const renamed = structuredClone(published); renamed.name = 'Other';
  assert.ok(!matchesPlan(design, plan, false, renamed, kit), 'design name');
  const themed = structuredClone(published); themed.theme = { ...themed.theme, accent: '#ff0000' } as Design['theme'];
  assert.ok(!matchesPlan(design, plan, false, themed, kit), 'theme');
  assert.ok(!matchesPlan(design, plan, false, published), 'kit is part of the check');
});

test('moves: the AI\'s section names cannot refuse a plan whose names are not used', () => {
  const design = recorded();
  const plan = goodPlan(design); plan.sections[0].name = '{.Secret}';
  assert.ok(checkPlan(design, plan).length > 0);
  assert.deepEqual(checkPlan(design, plan, false), []);
  const built = buildFromPlan(design, plan, false);
  assert.ok(!JSON.stringify(built).includes('Secret'));
  assert.throws(() => buildFromPlan(design, plan, true), /does not fit/);
});

test('moves: round 4 planted bugs (title/intro with content, mv- ids, bound containers, repeated headings, kit spacing)', () => {
  const design = recorded();
  // A title heading carrying more than text, and a content line ending in " · <title>", are refused, not dropped.
  const decorated = structuredClone(design);
  decorated.root.children.unshift({ ...createNode('heading'), id: 'title', text: 'Enter recipe', helper: 'Call the customer first', detail: 'x' });
  assert.match(screenProblems(decorated).join(' '), /would be left out/);
  const line = structuredClone(design);
  line.root.children.unshift({ ...createNode('text'), id: 'line', text: 'Do NOT submit before calling the customer · Enter recipe' });
  assert.match(screenProblems(line).join(' '), /would be left out/);
  const intro = structuredClone(design);
  intro.root.children.unshift({ ...createNode('text'), id: 'intro', text: 'Complete the fields below.' });
  assert.deepEqual(screenProblems(intro), [], 'the recorder\'s own intro line is still left out');
  // A recorded id that the builder uses is refused; the built screen's ids are unique.
  const clash = structuredClone(design);
  flatten(clash.root).find(node => node.property === 'RecipeTitle')!.id = 'mv-root';
  assert.match(screenProblems(clash).join(' '), /starts with "mv-"/);
  // A bound container with children is one part: not refused.
  const boundCard = structuredClone(design);
  boundCard.root.children.push({ ...createNode('card'), id: 'rec-card', property: 'Customer', children: [{ ...createNode('text'), id: 'rec-card-name', text: '{.Name}' }] });
  assert.deepEqual(screenProblems(boundCard), []);
  // Several own-field sections with names off: no heading repeats the step title.
  const own = screenPartsOf(design).parts.filter(part => groupOf(part) === '').map(part => part.id);
  const base = goodPlan(design);
  const split: SectionPlan = { sections: [{ partIds: own.slice(0, 2), columns: 2 }, { partIds: own.slice(2), columns: 1 }, ...base.sections.slice(1)] };
  const built = buildFromPlan(design, split);
  assert.ok(!flatten(built.root).some(node => node.kind === 'heading' && node.text === 'Enter recipe'));
  // The kit-applied design passes the hard check in kit mode; a real change inside a part still fails it.
  const spaced = structuredClone(boundCard);
  const card = flatten(spaced.root).find(node => node.id === 'rec-card')!;
  card.padding = 10; card.gap = 6;
  const kitPlan: SectionPlan = { sections: [...goodPlan(spaced).sections] };
  for (const kit of builtInKits) {
    const published = applyKit(buildFromPlan(spaced, kitPlan), kit);
    assert.deepEqual(hardCheck(spaced, published, kit), [], kit.id);
    assert.ok(matchesPlan(spaced, kitPlan, false, published, kit), kit.id);
    const tampered = structuredClone(published);
    flatten(tampered.root).find(node => node.id === 'rec-card-name')!.text = '{.Salary}';
    assert.ok(hardCheck(spaced, tampered, kit).length > 0, `${kit.id}: change inside a part`);
  }
  // Colour settings are carried and checked.
  const coloured = structuredClone(design); coloured.keepColours = ['#123456']; coloured.readableColours = true;
  const keptColours = buildFromPlan(coloured, goodPlan(coloured));
  assert.deepEqual([keptColours.keepColours, keptColours.readableColours], [['#123456'], true]);
  const lost = structuredClone(keptColours); delete lost.keepColours;
  assert.match(hardCheck(coloured, lost).join(' '), /colour settings/);
  // Two built nodes sharing an id are caught.
  const twin = structuredClone(buildFromPlan(design, goodPlan(design)));
  twin.root.children[1].id = twin.root.children[0].id;
  assert.match(hardCheck(design, twin).join(' '), /share an id/);
});

test('moves: round 5 (kit mode allows only the kit\'s own snap, theme checked, list names never an id)', () => {
  const design = recorded();
  design.root.children.push({ ...createNode('card'), id: 'rec-card', property: 'Customer', padding: 10, gap: 6, children: [{ ...createNode('text'), id: 'rec-card-name', text: 'Name' }] });
  const plan = goodPlan(design);
  for (const kit of builtInKits) {
    const published = applyKit(buildFromPlan(design, plan), kit);
    assert.deepEqual(hardCheck(design, published, kit), [], kit.id);
    const resized = structuredClone(published);
    const child = flatten(resized.root).find(node => node.id === 'rec-card-name')!;
    child.w = 999; child.padding = 77;
    assert.ok(hardCheck(design, resized, kit).length > 0, `${kit.id}: spacing beyond the kit's snap`);
    const otherTheme = structuredClone(published); otherTheme.theme = structuredClone(design.theme);
    if (JSON.stringify(otherTheme.theme) !== JSON.stringify(published.theme)) assert.match(hardCheck(design, otherTheme, kit).join(' '), /kit's/, kit.id);
  }
  const themed = structuredClone(buildFromPlan(design, plan)); themed.theme = { ...themed.theme, radius: 99 } as Design['theme'];
  assert.match(hardCheck(design, themed).join(' '), /theme differs/);
  // A list with no name and no property: the section heading is "List", never the node id.
  const unnamed = recorded();
  const region = flatten(unnamed.root).find(node => node.kind === 'region')!;
  region.name = ''; region.id = '7a80451f-3984';
  const built = buildFromPlan(unnamed, goodPlan(unnamed));
  assert.ok(!flatten(built.root).some(node => node.kind === 'heading' && node.text.includes('7a80451f')));
  // A list named with braces cannot become a heading.
  const braced = recorded();
  flatten(braced.root).find(node => node.kind === 'region')!.name = 'Total {.Secret} (.RecipePhotos)';
  assert.ok(checkPlan(braced, goodPlan(braced), false).some(p => /brace/.test(p.text)));
  // resolvePlan edge numbers.
  const ids = screenPartsOf(design).parts.map(part => part.id);
  assert.deepEqual(resolvePlan(design, { sections: [{ partIds: ['p0', 'p99', 'p1'], columns: 1 }] }).sections[0].partIds, ['?p0', '?p99', ids[0]]);
});

test('moves: a section of one list named like the list gets no heading (the list shows its own label)', () => {
  const design = recorded();
  const plan = goodPlan(design);
  const headings = (built: Design) => flatten(built.root).filter(node => node.kind === 'heading').map(node => node.text);
  assert.ok(!headings(buildFromPlan(design, plan)).includes('Recipe photos'), 'default name = the list label');
  // An AI name that differs from the list's label is still a heading (when the names are ticked).
  const named = structuredClone(plan); named.sections[named.sections.length - 1].name = 'Photos of the dish';
  assert.ok(headings(buildFromPlan(design, named, true)).includes('Photos of the dish'));
  // A list sharing a section with another list keeps the heading.
  const built = buildFromPlan(design, plan);
  assert.deepEqual(hardCheck(design, built), []);
  assert.ok(matchesPlan(design, plan, false, built));
});

test('moves: what the page sends always passes the server check, odd labels included (cleaned, never refused)', () => {
  const odd = ['', 'Amount (<1000)', 'Total {GBP}', 'Line\tone\ntwo', 'Regis\u00adtration', '\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645', 'x'.repeat(119) + '\u{1F600}', 'A\ufe00\u{e0100}\u034f', '{}<>'];
  for (const text of odd) {
    const design = recorded();
    const field = flatten(design.root).find(node => node.kind === 'input' && node.property)!;
    field.text = text;
    const region = flatten(design.root).find(node => node.kind === 'region');
    if (region) region.name = text + ' (.RecipePhotos)';
    const payload = movesPayload(design);
    assert.doesNotThrow(() => checkMovesPayload(payload), JSON.stringify(text));
  }
  const long = recorded();
  flatten(long.root).find(node => node.kind === 'input' && node.property)!.property = 'A' + '.Bcdefghij'.repeat(30);
  assert.doesNotThrow(() => checkMovesPayload(movesPayload(long)), 'a property over 200 characters is left out, not refused');
});

test('moves: a list never shares a section', () => {
  const design = recorded();
  const parts = screenPartsOf(design).parts;
  const list = parts.find(part => part.kind === 'region');
  if (!list) return;
  const sameGroup = parts.find(part => part.id !== list.id && part.kind !== 'region');
  const plan = goodPlan(design);
  const merged: SectionPlan = { sections: [...plan.sections.map(section => ({ ...section, partIds: section.partIds.filter(id => id !== list.id) })).filter(section => section.partIds.length)] };
  merged.sections[0] = { ...merged.sections[0], partIds: [...merged.sections[0].partIds, list.id] };
  assert.ok(sameGroup);
  assert.ok(checkPlan(design, merged).some(problem => /own/.test(problem.text) || /different groups/.test(problem.text)));
});

test('moves round 2: words stay apart across line breaks, hidden tag and unassigned characters go, odd plans never throw, big screens are refused before any call', () => {
  assert.equal(cleanLabel('First\nName\tHere'), 'First Name Here');
  assert.equal(cleanLabel('Name\u{E0080}\u{E0081}\uFFFF\uFDD0'), 'Name');
  assert.match(sectionNameProblem('\u{E0080}a'), /invisible/);
  const design = recorded();
  assert.deepEqual(resolvePlan(design, { sections: 'abc' } as never), { sections: [] });
  assert.deepEqual(resolvePlan(design, { sections: {} } as never), { sections: [] });
  const big = recorded();
  const host = flatten(big.root).find(node => node.kind === 'input' && node.property)!;
  const parent = flatten(big.root).find(node => node.children?.includes(host))!;
  for (let i = 0; i < 201; i++) parent.children!.push({ ...structuredClone(host), id: `extra-${i}`, property: `Extra${i}` });
  assert.ok(screenProblems(big).some(problem => /at most 200/.test(problem)));
});

test('an AI layout carries its origin mark; Set up and publishing outside a guarded run refuse it (plan 3a)', async () => {
  const { isAiLayout } = await import('./redesign-moves.ts');
  const { guardHold } = await import('./redesign-guard.ts');
  const { parseDesign } = await import('./studio.ts');
  const { setupInPega } = await import('./pega-setup.ts');
  const design = recorded();
  const built = buildFromPlan(design, goodPlan(design));
  assert.equal(built.origin, 'ai-layout');
  assert.ok(isAiLayout(built));
  assert.equal(isAiLayout(design), false);
  assert.equal(guardHold(design), '');
  assert.match(guardHold(built), /laid out by the AI.*Case type → Publish to Pega/);
  assert.match(guardHold(design, true), /redesigned step screen/, 'a step\'s redesign without the mark is guarded by the link');
  // The mark survives a save round trip; any other value is dropped.
  assert.equal(parseDesign(JSON.parse(JSON.stringify(built))).origin, 'ai-layout');
  assert.equal(parseDesign({ ...JSON.parse(JSON.stringify(design)), origin: 'other' }).origin, undefined);
  // Set up refuses before its first call to Pega (preview included).
  const calls: string[] = [];
  await assert.rejects(setupInPega(async name => { calls.push(name); return ''; }, { design: built, className: 'MyOrg-App-Work-Case', viewName: 'V', branch: 'B', conditions: false, validation: false, dryRun: true }), /from its case type: Case type → Publish to Pega/);
  assert.deepEqual(calls, []);
  // Publishing: every publish path asks publishBlock first.
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage ??= { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); }, removeItem: (key: string) => { store.delete(key); } };
  const { publishBlock } = await import('./component-library.ts');
  assert.match(publishBlock(built), /from its case type: Case type → Publish to Pega/);
  assert.match(publishBlock({ ...design, origin: 'redesign' }), /redesigned step screen/);
  assert.match(publishBlock(design, { linkedToStep: true }), /redesigned step screen/);
  assert.equal(publishBlock(built, { inRedesignRun: true }), '');
  assert.equal(publishBlock(design), '');
});

test('the most a moves call can cost, estimated before any call', async () => {
  const { movesCostEstimate, MOVES_MAX_TOKENS, MOVES_SYSTEM, movesUserText } = await import('./ai-moves.ts');
  const payload = movesPayload(recorded());
  const opus = movesCostEstimate(payload, 'claude-opus-5-5');
  assert.equal(opus.inputTokens, Math.ceil((MOVES_SYSTEM.length + movesUserText(payload).length) / 3));
  // Two tries, each at the output cap: Opus 5.5 $4 in / $20 out per million tokens.
  assert.equal(opus.maxUsd, 2 * (opus.inputTokens * 4 + MOVES_MAX_TOKENS * 20) / 1e6);
  assert.ok(movesCostEstimate(payload, 'claude-haiku-5-5').maxUsd < movesCostEstimate(payload, 'claude-sonnet-5-5').maxUsd);
  assert.ok(movesCostEstimate(payload, 'claude-sonnet-5-5').maxUsd < opus.maxUsd);
});

test('sectionPlanFrom: sends only the payload, asks again once on an unusable answer, never on a refused request', async () => {
  const { sectionPlanFrom } = await import('./ai-moves.ts');
  const design = recorded();
  // The plan in p-numbers, as the server returns it.
  const numbered = (plan: SectionPlan): SectionPlan => { const all = ids(design); return { sections: plan.sections.map(section => ({ ...section, partIds: section.partIds.map(id => `p${all.indexOf(id) + 1}`) })) }; };
  const good = numbered(goodPlan(design));
  const bodies: Record<string, unknown>[] = [];
  type Answer = { plan: SectionPlan; model: string; usage: { input: number; output: number } };
  let answers: (() => Answer)[] = [];
  const reply = (list: (() => Answer)[]) => { answers = list; };
  // As the page sends it (ai-client.ts aiSectionPlan): the payload with the model and quality level only.
  const aiSectionPlan = (design: Design) => { let n = 0; return sectionPlanFrom(design, async payload => { bodies.push({ payload, model: 'claude-opus-5-5', effort: 'medium' }); return answers[n++](); }); };
  const ok = (plan: unknown) => (): Answer => ({ plan: plan as SectionPlan, model: 'claude-opus-5-5', usage: { input: 900, output: 300 } });
  const fail = (status: number) => (): Answer => { throw Object.assign(new Error(`failed ${status}`), { status }); };

  reply([ok(good)]);
  const first = await aiSectionPlan(design);
  assert.equal(first.tries, 1);
  assert.deepEqual(first.plan.sections.map(section => section.partIds), goodPlan(design).sections.map(section => section.partIds));
  assert.ok(first.namesOk);
  assert.deepEqual(Object.keys(bodies[0]).sort(), ['effort', 'model', 'payload']);
  assert.deepEqual(bodies[0].payload, movesPayload(design));
  assert.ok(!JSON.stringify(bodies[0]).includes('SECRET-OPTION'), 'no option values leave the studio');

  // An answer that drops a part, then a good one: the second is used; usage adds up.
  bodies.length = 0;
  reply([ok({ sections: [{ partIds: ['p1'], columns: 1 }] }), ok(good)]);
  const second = await aiSectionPlan(design);
  assert.equal(second.tries, 2);
  assert.deepEqual(second.usage, { input: 1800, output: 600 });
  // A refusal (422) or unreadable answer (502) is asked again too.
  reply([fail(502), ok(good)]);
  assert.equal((await aiSectionPlan(design)).tries, 2);
  // Two unusable answers: nothing is returned.
  bodies.length = 0;
  reply([ok({ sections: [] }), fail(422), ok(good)]);
  await assert.rejects(aiSectionPlan(design), /Asked twice/);
  assert.equal(bodies.length, 2, 'never a third call');
  // A refused request (no key, bad payload) is not asked again.
  bodies.length = 0;
  reply([fail(400), ok(good)]);
  await assert.rejects(aiSectionPlan(design), /failed 400/);
  assert.equal(bodies.length, 1);
  // AI names that break the name rules: the layout is still usable, its names are not offered.
  reply([ok({ sections: good.sections.map(section => ({ ...section, name: 'Use {.Secret}' })) })]);
  assert.equal((await aiSectionPlan(design)).namesOk, false);
});
