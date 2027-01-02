import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDesign, createNode, exportFormTemplate, templateDefaults } from './studio.ts';
import type { Design, StudioNode } from './studio.ts';
import { resolveTheme } from './themes.ts';
import { dxDecision } from './pega-dx.ts';
import { defaultSource } from './data-source.ts';
// @ts-expect-error plain JavaScript module
import { pegaPatches } from '../scripts/publish-packages.mjs';
import {
  FIRST_COMPARE_TEXT, bindingsOf, confirmKey, kindLabel, kindOfDxType, parsePublishRecord, parsePublishRecords, publishAs, publishChanges, publishPlan, releaseCheckKey, suggestName, templateIds,
} from './publish-kinds.ts';
import type { PublishBinding, PublishRecord } from './publish-kinds.ts';

const node = (kind: StudioNode['kind'], extra: Partial<StudioNode> = {}): StudioNode => ({ ...createNode(kind), ...extra });
const designOf = (children: StudioNode[], name = 'Recipe intake'): Design => {
  const design = createDesign('blank');
  return { ...design, name, root: { ...design.root, kind: 'column', id: 'root', children } };
};
const record = (extra: Partial<PublishRecord> = {}): PublishRecord => ({ designId: 'd1', kind: 'form', designName: 'Recipe intake', whole: true, selection: [], bindings: [], at: 0, ...extra });

test('dxDecision and publishAs: kind, subtype and reason', () => {
  assert.deepEqual(dxDecision([node('input')]), { type: 'Field', live: false, subtype: 'Text' });
  assert.equal(publishAs([node('input')]).reason, 'One Text input field → Field (Text)');
  const currency = publishAs([node('input', { options: { type: 'currency' } })]);
  assert.equal(currency.kind, 'field');
  assert.equal(currency.subtype, 'Decimal-Currency');
  assert.equal(publishAs([node('date', { options: { type: 'datetime' } })]).subtype, 'DateTime');
  const group = publishAs([node('card', { children: [node('input'), node('heading')] })]);
  assert.equal(group.kind, 'form');
  assert.equal(group.reason, 'Contains 1 field → Form template');
  assert.equal(publishAs([node('card', { children: [node('input'), node('textarea')] })]).reason, 'Contains 2 fields → Form template');
  const card = publishAs([node('card', { children: [node('heading')] })]);
  assert.deepEqual(card, { kind: 'widget', reason: 'No fields → Widget', live: false });
  const live = publishAs([node('datatable', { source: { ...defaultSource('datatable'), dataPage: 'D_RecipeList' } })]);
  assert.deepEqual(live, { kind: 'widget', reason: 'One data component bound to D_RecipeList → live widget', live: true });
  const unbound = publishAs([node('datatable', { source: { ...defaultSource('datatable'), dataPage: '' } })]);
  assert.equal(unbound.live, false);
  assert.equal(unbound.reason, 'No fields → Widget (shows sample data)');
  assert.deepEqual(publishAs([node('heading')], { publishToPega: true }), { kind: 'form', reason: 'Publish to Pega always publishes the whole design as a form template', live: false });
  assert.equal(kindOfDxType('Template'), 'form');
  assert.equal(kindOfDxType('Widget'), 'widget');
  assert.equal(kindLabel('field'), 'Field');
});

test('parsePublishRecords migrates old entries, drops invalid ones and caps lengths', () => {
  const records = parsePublishRecords({
    Studio_Forms_Old: 'design-1',
    'bad key!': 'design-2',
    Studio_Forms_Empty: '',
    Studio_Fields_Bad: { designId: 'x', kind: 'gadget' },
    Studio_Widgets_Num: 42,
    Studio_Fields_New: { designId: 'd2', kind: 'field', designName: 'n'.repeat(500), whole: false, selection: Array.from({ length: 80 }, (_, i) => `n${i}`),
      bindings: [...Array.from({ length: 250 }, (_, i) => ({ setting: `s${i}`, nodeId: `n${i}`, label: 'l'.repeat(300) })), { setting: '', nodeId: 'x' }],
      options: { organization: 'Studio', library: 'Fields', name: 'Title', label: '  My title ' }, at: 5, ruleset: 'CustomConstellation', rulesetVersion: '01-01-01' },
  });
  assert.deepEqual(Object.keys(records).sort(), ['Studio_Fields_New', 'Studio_Forms_Old']);
  assert.deepEqual(records.Studio_Forms_Old, { designId: 'design-1', kind: 'form', whole: true, selection: [], designName: '', bindings: [], at: 0, legacy: true });
  const fresh = records.Studio_Fields_New;
  assert.equal(fresh.designName.length, 200);
  assert.equal(fresh.selection.length, 50);
  assert.equal(fresh.bindings.length, 200);
  assert.equal(fresh.bindings[0].label.length, 120);
  assert.equal(fresh.options!.label, '  My title ');
  assert.equal(fresh.rulesetVersion, '01-01-01');
  assert.deepEqual(parsePublishRecords(null), {});
  assert.deepEqual(parsePublishRecords(['x']), {});
});

test('templateIds keeps whole-design form and read-only display records only', () => {
  const ids = templateIds({
    Studio_Forms_A: record({ designId: 'a' }),
    Studio_Forms_Part: record({ designId: 'b', whole: false, selection: ['card'] }),
    Studio_Fields_C: record({ designId: 'c', kind: 'field', whole: false }),
    ...parsePublishRecords({ Studio_Forms_Legacy: 'l' }),
  });
  assert.deepEqual(ids, { Studio_Forms_A: 'a', Studio_Forms_Legacy: 'l' });
});

test('bindingsOf reads only value settings of a form template', () => {
  const title = node('input', { id: 'title-node', text: 'Recipe title' });
  const range = node('range', { id: 'range-node', text: 'Servings' });
  const gauge = node('gauge', { id: 'gauge-node', text: 'Score' });
  const design = designOf([title, range, gauge, node('timeline', { id: 'time-node' })]);
  const files = exportFormTemplate(design, resolveTheme(design.theme), templateDefaults(design));
  const bindings = bindingsOf(files, design);
  const labels = bindings.map(item => item.label);
  assert.ok(labels.includes('Recipe title'));
  assert.ok(labels.includes('Servings') && labels.includes('Servings (upper value)'));
  assert.ok(labels.includes('Score'));
  for (const item of bindings) assert.match(item.setting, /Value$/);
  const all = bindings.map(item => item.setting).join(' ');
  assert.doesNotMatch(all, /HelperText|Info|Heading|DataPage/i);
  assert.deepEqual(bindingsOf({ 'FIELDS.json': '{broken' }, design), []);
  assert.deepEqual(bindingsOf({}, design), []);
});

const binding = (setting: string, label = setting): PublishBinding => ({ setting, nodeId: `n-${setting}`, label });

test('publishChanges compares by setting name', () => {
  assert.equal(publishChanges(undefined, [binding('a')]), null);
  assert.deepEqual(publishChanges(parsePublishRecords({ K: 'd' }).K, [binding('a')]), { kept: [], added: [], removed: [], firstCompare: true });
  const changes = publishChanges(record({ bindings: [binding('a'), binding('gone', 'Old field')] }), [binding('a', 'A new label'), binding('b')])!;
  assert.deepEqual(changes.kept.map(item => item.label), ['A new label']);
  assert.deepEqual(changes.added.map(item => item.setting), ['b']);
  assert.deepEqual(changes.removed, [binding('gone', 'Old field')]);
  assert.equal(changes.firstCompare, false);
  assert.ok(FIRST_COMPARE_TEXT.length > 0);
});

test('publishPlan: conflicts, changes and confirmation', () => {
  const target = { key: 'Studio_Forms_X', designId: 'd1', kind: 'form' as const, selection: [], whole: true, bindings: [binding('a')], designNames: { d1: 'Recipe intake', d2: 'Other' } };
  assert.deepEqual(publishPlan(undefined, target), { conflicts: [], changes: null, needsConfirm: false, firstCompare: false });

  const legacy = parsePublishRecords({ K: 'd1' }).K;
  const same = publishPlan(legacy, target);
  assert.deepEqual(same.conflicts, []);
  assert.equal(same.firstCompare, true);
  assert.equal(same.needsConfirm, false);
  const legacyOther = publishPlan(parsePublishRecords({ K: 'd2' }).K, target);
  assert.deepEqual(legacyOther.conflicts.map(item => item.kind), ['other-design']);
  assert.doesNotMatch(legacyOther.conflicts[0].message, / on \d/);

  const other = publishPlan(record({ designId: 'd2', at: Date.UTC(2026, 10, 17) }), target);
  assert.equal(other.needsConfirm, true);
  assert.match(other.conflicts[0].message, /"Other"/);
  assert.match(other.conflicts[0].message, /2026-11-17/);
  const gone = publishPlan(record({ designId: 'deleted' }), target);
  assert.match(gone.conflicts[0].message, /a design that no longer exists/);
  const unnamed = publishPlan(record({ designId: 'd3' }), { ...target, designNames: { d3: '  ' } });
  assert.doesNotMatch(unnamed.conflicts[0].message, /""/);

  const kind = publishPlan(record({ kind: 'field', whole: false, selection: ['n'] }), { ...target, kind: 'widget', whole: false, selection: ['n'] });
  assert.deepEqual(kind.conflicts.map(item => item.kind), ['other-kind']);
  assert.match(kind.conflicts[0].message, /last published as a Field; publishing a Widget under the same name breaks views that use it/);

  const part = publishPlan(record({ whole: false, selection: ['card-1'] }), { ...target, whole: false, selection: ['card-2'] });
  assert.deepEqual(part.conflicts.map(item => item.kind), ['other-selection']);
  assert.match(part.conflicts[0].message, /another part of this design/);
  assert.deepEqual(publishPlan(record({ whole: false, selection: ['b', 'a'] }), { ...target, whole: false, selection: ['a', 'b'] }).conflicts, []);

  const changed = publishPlan(record({ bindings: [binding('a'), binding('old')] }), target);
  assert.deepEqual(changed.changes!.removed.map(item => item.setting), ['old']);
  assert.equal(changed.needsConfirm, false);

  assert.equal(confirmKey(same, 'Studio_Forms_X'), '');
  assert.notEqual(confirmKey(other, 'Studio_Forms_X'), confirmKey(other, 'Studio_Forms_Y'));
});

test('suggestName: per-kind defaults, Publish to Pega defaults and the last name used', () => {
  const card = node('card', { id: 'card', name: 'Recipe card', children: [node('heading')] });
  const title = node('input', { id: 'title', text: 'Recipe title' });
  const design = designOf([card, title]);
  assert.deepEqual(suggestName('widget', design, 'd1', ['card'], {}), { organization: 'Studio', library: 'Widgets', name: 'RecipeCard', label: 'Recipe card' });
  assert.equal(suggestName('field', design, 'd1', ['title'], {}).library, 'Fields');
  assert.deepEqual(suggestName('form', design, 'd1', ['root'], {}), { organization: 'Studio', library: 'Forms', name: 'RecipeIntake', label: 'Recipe intake' });
  const pega = suggestName('form', design, 'd1', [], {}, { publishToPega: true });
  const defaults = templateDefaults(design);
  assert.deepEqual(pega, { organization: defaults.organization, library: 'Forms', name: defaults.name, label: defaults.label });

  const own = { organization: 'Acme', library: 'My widgets', name: 'Card', label: '  Card  label ' };
  const records = {
    Acme_MyWidgets_Card: record({ kind: 'widget', whole: false, selection: ['card'], options: own, at: 10 }),
    Acme_MyWidgets_Older: record({ kind: 'widget', whole: false, selection: ['card'], options: { ...own, name: 'Older' }, at: 5 }),
    Studio_Forms_Legacy: parsePublishRecords({ x: 'd1' }).x,
  };
  assert.deepEqual(suggestName('widget', design, 'd1', ['card'], records), own);
  assert.equal(suggestName('widget', design, 'd1', ['title'], records).library, 'Widgets');
  assert.equal(suggestName('field', design, 'd1', ['card'], records).library, 'Fields');
  // Legacy records have no stored options: defaults.
  assert.deepEqual(suggestName('form', design, 'd1', [], records, { publishToPega: true }), pega);
});

test('store: publish records keep old data working and store the richer record', async () => {
  const data = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); },
    key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size; },
  };
  const store = await import('./store.ts');
  // Old data: key → design id gives the same map.
  data.set('constellation-studio.published', JSON.stringify({ Studio_Forms_RecipeCaptureForm: 'd1', Studio_Components_Old: 'd2' }));
  assert.deepEqual(store.publishedTemplates(), { Studio_Forms_RecipeCaptureForm: 'd1', Studio_Components_Old: 'd2' });
  assert.equal(store.publishRecords().Studio_Components_Old.legacy, true);
  // A DX export of a partial selection is recorded but never sent to the runner as a whole design.
  const design = createDesign('customer');
  store.commitVersion('d3', design, 'v1');
  const record = store.recordPublish('Studio_Widgets_Kpis', {
    designId: 'd3', kind: 'widget', whole: false, selection: ['n1', 'n2'], designName: 'Customer',
    options: { organization: 'Studio', library: 'Widgets', name: 'Kpis', label: 'KPIs' }, ruleset: 'CustomConstellation', rulesetVersion: '01-01-01',
    bindings: [{ setting: 'fieldAbcValue', nodeId: 'n1', label: 'Name' }],
  });
  assert.ok(record && record.at > 0 && record.savedVersionId === store.listVersions('d3')[0].id);
  assert.deepEqual(store.publishedTemplates(), { Studio_Forms_RecipeCaptureForm: 'd1', Studio_Components_Old: 'd2' });
  const stored = JSON.parse(data.get('constellation-studio.published')!);
  const written = stored.Studio_Widgets_Kpis;
  for (const field of ['kind', 'whole', 'selection', 'options', 'ruleset', 'rulesetVersion', 'bindings', 'at']) assert.ok(field in written, field);
  assert.equal(written.legacy, undefined);
  // Stamped with the packages it was built with (no Pega connection saved: the 25.1 line's base patch).
  assert.equal(written.build.patch, '25.1.3');
  assert.equal(store.publishRecords().Studio_Widgets_Kpis.build?.packages['@pega/cosmos-react-core'], pegaPatches[25]['25.1.3']); // the pin, not a copy: Pega moves its tags
  // Old entries survive the rewrite and still read as legacy form records.
  assert.equal(store.publishRecords().Studio_Forms_RecipeCaptureForm.designId, 'd1');
  // The older wrapper records a whole form; no saved version → no savedVersionId.
  store.recordPublished('Studio_Forms_New', 'd4');
  const form = store.publishRecords().Studio_Forms_New;
  assert.equal(form.kind, 'form'); assert.equal(form.whole, true); assert.equal(form.savedVersionId, undefined); assert.ok(form.at > 0);
  assert.equal(store.publishedTemplates().Studio_Forms_New, 'd4');
  // Storage errors are swallowed.
  (globalThis as any).localStorage.setItem = () => { throw new Error('full'); };
  assert.equal(store.recordPublish('Studio_Forms_Full', { designId: 'd5', kind: 'form', whole: true, selection: [], designName: '', bindings: [] }), null);
  assert.doesNotThrow(() => store.recordPublished('Studio_Forms_Full', 'd5'));
});

test('usedForOf: explicit choice, case-flow use, then content', async () => {
  const { usedForOf } = await import('./publish-kinds.ts');
  const { createFlow, createStep } = await import('./flow.ts');
  const flow = createFlow('Recipe capture');
  flow.stages[0].steps = [createStep('Enter details', 'assignment', 'stepDesign'), { ...createStep('Photos'), designId: 'recorded', redesignId: 'redesigned' }];
  const other = { ...createFlow('App'), pages: { home: 'homeDesign', shell: 'shellDesign' } };
  const flows = [flow, other];
  const lone = designOf([node('input')]);
  const still = designOf([node('heading'), node('text')]);
  const form = designOf([node('card', { children: [node('input'), node('textarea')] })]);
  assert.deepEqual(usedForOf({ ...still, usedFor: 'field' }, 'stepDesign', flows), { usedFor: 'field', inferred: false, reason: 'Set in the design settings' });
  assert.equal(usedForOf(still, 'stepDesign', flows).usedFor, 'step');
  assert.equal(usedForOf(still, 'redesigned', flows).usedFor, 'step');
  assert.equal(usedForOf(still, 'recorded', flows).usedFor, 'step');
  assert.equal(usedForOf(lone, 'homeDesign', flows).usedFor, 'page');
  assert.equal(usedForOf(lone, 'shellDesign', flows).inferred, true);
  assert.equal(usedForOf(lone, 'shellDesign', flows).usedFor, 'page');
  assert.equal(usedForOf(lone, 'free', flows).usedFor, 'field');
  assert.equal(usedForOf(still, 'free', flows).usedFor, 'widget');
  assert.equal(usedForOf(form, 'free', flows).usedFor, 'step');
  // A design that is not saved yet never matches a step with no design.
  const empty = { ...createFlow('Empty'), stages: [{ id: 's', name: 'Create', steps: [createStep('Blank')] }] };
  assert.equal(usedForOf(still, '', [empty]).usedFor, 'widget');
});

test('withUsedFor: Automatic removes the key, a choice sets it', async () => {
  const { withUsedFor } = await import('./publish-kinds.ts');
  const plain = designOf([node('heading')]);
  const before = JSON.stringify(plain);
  assert.equal(withUsedFor(plain, null), plain);
  const set = withUsedFor(plain, 'page');
  assert.equal(set.usedFor, 'page');
  assert.equal(JSON.stringify(plain), before);
  const back = withUsedFor(set, null);
  assert.equal('usedFor' in back, false);
  assert.equal(JSON.stringify(back), before);
});

test('dialog helpers: last publish line, one confirm per run, Used for mismatches', async () => {
  const { lastPublishedText, runConfirmKey, usedForMismatch, kindForUsedFor } = await import('./publish-kinds.ts');
  const names = { d1: 'Recipe intake' };
  // Old records: the resolved design name, never an empty name or a 1970 date.
  const legacy = lastPublishedText('Studio_Forms_X', parsePublishRecords({ K: 'd1' }).K, names);
  assert.equal(legacy, 'Studio_Forms_X was last published from the design "Recipe intake" as a Form template.');
  assert.doesNotMatch(lastPublishedText('K', parsePublishRecords({ K: 'gone' }).K, names), /""|1970/);
  assert.match(lastPublishedText('K', parsePublishRecords({ K: 'gone' }).K, names), /a design that no longer exists/);
  assert.match(lastPublishedText('K', record({ at: Date.UTC(2026, 10, 17), ruleset: 'CustomConstellation', rulesetVersion: '01-01-01' }), names), /on 2026-11-17 to CustomConstellation 01-01-01\.$/);

  const target = { key: 'A', designId: 'd1', kind: 'form' as const, selection: [], whole: true, bindings: [], designNames: names };
  const clean = publishPlan(record(), target);
  const other = publishPlan(record({ designId: 'd2' }), target);
  assert.equal(runConfirmKey([{ key: 'A', plan: clean }]), '');
  assert.match(runConfirmKey([{ key: 'A', plan: clean }], 'mismatch'), /^mismatch;run:/);
  const run = runConfirmKey([{ key: 'A', plan: other }, { key: 'B', plan: clean }]);
  assert.ok(run);
  // A different set of conflicting keys asks again.
  assert.notEqual(run, runConfirmKey([{ key: 'C', plan: other }]));

  assert.equal(kindForUsedFor('step'), 'form');
  assert.equal(kindForUsedFor('page'), null);
  assert.equal(usedForMismatch('step', 'form'), null);
  assert.equal(usedForMismatch('widget', 'form', { publishToPega: true }), 'This design is set to be used as Page content (widget); Publish to Pega publishes a form template. Use Export as DX component instead.');
  assert.match(usedForMismatch('field', 'widget')!, /Single field; this publishes as a Widget/);
  assert.match(usedForMismatch('page', 'form')!, /app page/);
});

test('Publish to Pega: an inferred Used for only informs, a set one asks to confirm', async () => {
  const { publishToPegaMismatch, usedForOf } = await import('./publish-kinds.ts');
  // A display-only design with nothing set is inferred as page content: a line, no tick, no "is set to".
  const display = designOf([node('heading', { text: 'Recipes' })]);
  const inferred = usedForOf(display, 'd1', []);
  assert.equal(inferred.usedFor, 'widget');
  assert.equal(inferred.inferred, true);
  const line = publishToPegaMismatch(inferred)!;
  assert.equal(line.confirm, false);
  assert.doesNotMatch(line.text, /is set to/);
  assert.match(line.text, /will still publish as a form template/);
  // One field inferred as a single field: also only informs.
  const field = publishToPegaMismatch(usedForOf(designOf([node('input', { property: 'Title' })]), 'd1', []))!;
  assert.equal(field.confirm, false);
  // Set by the person: the confirm stays.
  const set = publishToPegaMismatch(usedForOf({ ...display, usedFor: 'widget' }, 'd1', []))!;
  assert.equal(set.confirm, true);
  assert.match(set.text, /is set to be used as Page content/);
  assert.equal(publishToPegaMismatch(usedForOf({ ...display, usedFor: 'step' }, 'd1', [])), null);
  assert.equal(publishToPegaMismatch(usedForOf(designOf([node('input', { property: 'Title' }), node('textarea', { property: 'Notes' })]), 'd1', [])), null);
  // App page (inferred or set) keeps its line but no tick: the dialog blocks it.
  assert.equal(publishToPegaMismatch({ usedFor: 'page', inferred: true, reason: 'x' })!.confirm, false);
  assert.equal(publishToPegaMismatch({ usedFor: 'page', inferred: false, reason: 'x' })!.confirm, false);
  // The built-in display templates no longer need the tick.
  for (const id of ['customer', 'case-review', 'profile', 'portal', 'dashboard', 'worklist', 'analytics', 'blank'] as const) {
    const built = createDesign(id);
    assert.notEqual(publishToPegaMismatch(usedForOf(built, 'd1', []))?.confirm, true, id);
  }
});

test('Export as DX component: the form-publish check only for a whole design published as a form template', async () => {
  const { checkDesign } = await import('./guidelines.ts');
  const { dxIssueList } = await import('./publish-kinds.ts');
  const unbound = node('input', { id: 'u', text: 'Notes', property: '' });
  const card = node('card', { id: 'c', children: [node('input', { id: 'u2', text: 'Cuisine', property: '' })] });
  const design = designOf([unbound, card]);
  const issues = checkDesign(design, { usedFor: 'step', atPublish: true });
  const unboundRules = (list: { rule: string; nodeId: string }[]) => list.filter(issue => issue.rule === 'used-for-step-unbound').map(issue => issue.nodeId);
  assert.deepEqual(unboundRules(issues).sort(), ['u', 'u2']);
  // One field as a Field: its property is picked in Pega (Display as), so no false error.
  assert.deepEqual(unboundRules(dxIssueList(design, ['u'], issues)), []);
  // A group as a Template is part of the design, not the step's form.
  assert.deepEqual(unboundRules(dxIssueList(design, ['c'], issues)), []);
  // The whole design as a form template keeps the check.
  assert.deepEqual(unboundRules(dxIssueList(design, ['root'], issues)).sort(), ['u', 'u2']);
  // New fields start without a property, which is what made the old export fail.
  assert.equal(createNode('input').property, '');
});

test('records: details kind and the editable widget variant', async () => {
  const { kindLabel: label, lastPublishedText } = await import('./publish-kinds.ts');
  const records = parsePublishRecords({
    Studio_Details_A: { designId: 'd1', kind: 'details', whole: true },
    Studio_Widgets_E: { designId: 'd1', kind: 'widget', variant: 'editable', whole: true },
    Studio_Widgets_U: { designId: 'd1', kind: 'widget', variant: 'gadget', whole: true },
    Studio_Forms_V: { designId: 'd1', kind: 'form', variant: 'editable', whole: true },
    Studio_Widgets_S: { designId: 'd1', kind: 'widget', whole: true },
  });
  assert.equal(records.Studio_Details_A.kind, 'details');
  assert.equal(records.Studio_Widgets_E.variant, 'editable');
  assert.equal('variant' in records.Studio_Widgets_U, false);
  assert.equal('variant' in records.Studio_Forms_V, false);
  assert.equal('variant' in records.Studio_Widgets_S, false);
  assert.equal(label('details'), 'Read-only display');
  assert.equal(label('widget', 'editable'), 'Editable widget');
  assert.match(lastPublishedText('K', records.Studio_Widgets_E, {}), /as an Editable widget\.$/);
  assert.equal(kindOfDxType('Template'), 'form');
  // Existing fixtures parse exactly as before (no variant key appears).
  const old = { designId: 'd2', kind: 'widget', designName: 'x', whole: false, selection: ['n'], bindings: [], at: 3 };
  assert.deepEqual(parsePublishRecords({ K: old }).K, old);
  assert.deepEqual(templateIds(records), { Studio_Details_A: 'd1', Studio_Forms_V: 'd1' });
});

test('publishPlan: form → details and static → editable widget under one key warn; a static step screen does not', async () => {
  const { targetRecord, targetShape } = await import('./publish-kinds.ts');
  const target = { key: 'K', designId: 'd1', kind: 'details' as const, selection: [], whole: true, bindings: [], designNames: { d1: 'Recipe intake' } };
  assert.deepEqual(publishPlan(record(), target).conflicts.map(item => item.kind), ['other-kind']);
  const widget = publishPlan(record({ kind: 'widget' }), { ...target, kind: 'widget', variant: 'editable' });
  assert.deepEqual(widget.conflicts.map(item => item.kind), ['other-variant']);
  assert.match(widget.conflicts[0].message, /display-only widget; publishing an editable widget/);
  assert.equal(widget.needsConfirm, true);
  assert.deepEqual(publishPlan(record({ kind: 'widget', variant: 'editable' }), { ...target, kind: 'widget' }).conflicts.map(item => item.kind), ['other-variant']);
  assert.deepEqual(publishPlan(record({ kind: 'widget', variant: 'editable' }), { ...target, kind: 'widget', variant: 'editable' }).conflicts, []);
  // A static step screen from DX (whole design) and a no-field Publish to Pega share a record shape.
  const design = designOf([node('heading', { id: 'h' })]);
  const fromDx = targetShape('static-form', design, { ids: ['root'] });
  const fromPega = targetShape('form', design, { publishToPega: true });
  assert.deepEqual(fromDx, fromPega);
  assert.deepEqual(targetRecord('static-form'), { kind: 'form' });
  const stored = record({ ...fromDx });
  assert.deepEqual(publishPlan(stored, { ...target, ...fromPega, kind: 'form' }).conflicts, []);
});

test('alsoPublishOptions: only the spec combinations, never the main kind', async () => {
  const { alsoPublishOptions, contentNodes } = await import('./publish-kinds.ts');
  const fields = [node('card', { children: [node('input'), node('heading')] })];
  const display = [node('heading')];
  const one = [node('input')];
  const pega = { publishToPega: true };
  assert.deepEqual(alsoPublishOptions(fields, 'form', pega), ['edit-widget', 'details']);
  assert.deepEqual(alsoPublishOptions(display, 'form', pega), ['widget']);
  assert.deepEqual(alsoPublishOptions(one, 'form', pega), ['field', 'details']);
  assert.deepEqual(alsoPublishOptions(contentNodes(designOf(one)), 'form', pega), ['field', 'details']);
  assert.deepEqual(alsoPublishOptions(fields, 'form'), ['edit-widget', 'details']);
  assert.deepEqual(alsoPublishOptions(display, 'widget'), ['static-form']);
  assert.deepEqual(alsoPublishOptions(one, 'field'), ['form', 'details']);
  assert.deepEqual(alsoPublishOptions(fields, 'form', { ...pega, appPage: true }), []);
  assert.deepEqual(alsoPublishOptions(fields, 'form', { appPage: true }), []);
  assert.deepEqual(alsoPublishOptions(display, 'widget', { live: true }), []);
  assert.deepEqual(alsoPublishOptions([], 'widget'), []);
});

test('targets: labels, record shapes and names', async () => {
  const { targetLabel, targetRecord, targetShape, suggestTargetName, publishTargetIds } = await import('./publish-kinds.ts');
  assert.deepEqual(publishTargetIds.map(targetLabel), ['Form template', 'Static step screen (form template without fields)', 'Field', 'Read-only display', 'Editable widget', 'Widget']);
  assert.deepEqual(targetRecord('edit-widget'), { kind: 'widget', variant: 'editable' });
  assert.deepEqual(targetRecord('details'), { kind: 'details' });
  const title = node('input', { id: 'title', text: 'Recipe title' });
  const single = designOf([title]);
  const many = designOf([node('card', { id: 'card', name: 'Recipe card', children: [node('input', { id: 'i' })] })]);
  for (const target of ['details', 'edit-widget', 'widget', 'static-form'] as const) {
    const shape = targetShape(target, many, { publishToPega: true });
    assert.equal(shape.whole, true); assert.deepEqual(shape.selection, []);
  }
  assert.deepEqual(targetShape('field', single, { publishToPega: true }), { kind: 'field', whole: false, selection: ['title'] });
  assert.deepEqual(targetShape('details', many, { ids: ['card'] }), { kind: 'details', whole: false, selection: ['card'] });
  assert.deepEqual(targetShape('edit-widget', many, { ids: ['root'] }), { kind: 'widget', variant: 'editable', whole: true, selection: [] });

  assert.deepEqual(suggestTargetName('details', many, 'd1', {}, { publishToPega: true }), { organization: 'Studio', library: 'Details', name: 'RecipeIntake', label: 'Recipe intake' });
  assert.equal(suggestTargetName('edit-widget', many, 'd1', {}, { publishToPega: true }).library, 'Widgets');
  assert.equal(suggestTargetName('widget', many, 'd1', {}, { publishToPega: true }).library, 'Widgets');
  assert.equal(suggestTargetName('static-form', many, 'd1', {}, { ids: ['root'] }).library, 'Forms');
  assert.equal(suggestTargetName('details', many, 'd1', {}, { ids: ['card'] }).name, 'RecipeCard');

  // Publish to Pega's extra Field and a later DX export of that field: same key, same record, no warning.
  const extra = suggestTargetName('field', single, 'd1', {}, { publishToPega: true });
  const dx = suggestName('field', single, 'd1', ['title'], {});
  assert.deepEqual(extra, dx);
  assert.equal(dx.name, 'RecipeTitle');
  const shape = targetShape('field', single, { publishToPega: true });
  const stored = record({ ...shape, options: extra });
  const dxShape = targetShape('field', single, { ids: ['title'] });
  assert.deepEqual(publishPlan(stored, { key: 'Studio_Fields_RecipeTitle', designId: 'd1', ...dxShape, bindings: [], designNames: {} }).conflicts, []);
  // Names are matched by variant too: a static widget's name is not suggested for the editable one.
  const own = { organization: 'Acme', library: 'Mine', name: 'Static', label: 'Static' };
  const records = { Acme_Mine_Static: record({ kind: 'widget', options: own, at: 5 }) };
  assert.deepEqual(suggestTargetName('widget', many, 'd1', records, { publishToPega: true }), own);
  assert.equal(suggestTargetName('edit-widget', many, 'd1', records, { publishToPega: true }).name, 'RecipeIntake');
});

test('suggestName: Publish to Pega never picks up case-flow step records', () => {
  const design = designOf([node('input', { id: 'title' })]);
  const flowOptions = (library: string, organization = 'Acme') => ({ organization, library, name: 'Step', label: 'Step' });
  for (const [key, library] of [['Acme_Flows_Step', 'flows'], ['Acme_Flows_Step2', 'Flows'], ['Corp_Flows_Step3', 'Other'], ['Corp_X_Step4', ' flows ']] as const) {
    const records = { [key]: record({ options: flowOptions(library), at: 10 }) };
    assert.equal(suggestName('form', design, 'd1', [], records, { publishToPega: true }).library, 'Forms', key);
    // The DX dialog keeps its own behaviour.
    assert.equal(suggestName('form', design, 'd1', ['root'], records).name, 'Step', key);
  }
  const mine = { Acme_MyForms_Mine: record({ options: flowOptions('My forms'), at: 10 }) };
  assert.equal(suggestName('form', design, 'd1', [], mine, { publishToPega: true }).library, 'My forms');
});

test('noRecordNote, run confirm token and run helpers', async () => {
  const { noRecordNote, buildRun, runSequential, resultText, runConfirmKey } = await import('./publish-kinds.ts');
  assert.match(noRecordNote('Studio_Components_X', undefined)!, /^No publish record for Studio_Components_X in this browser: .*without a warning or change list\.$/);
  assert.match(noRecordNote('Acme_Forms_Mine', undefined, { edited: true })!, /Acme_Forms_Mine/);
  assert.equal(noRecordNote('Studio_Forms_X', undefined), null);
  assert.equal(noRecordNote('Studio_Components_X', record()), null);

  const target = { key: 'A', designId: 'd1', kind: 'form' as const, selection: [], whole: true, bindings: [], designNames: {} };
  const clean = publishPlan(record(), target);
  const other = publishPlan(record({ designId: 'd2' }), target);
  const base = runConfirmKey([{ key: 'A', plan: other, target: 'form' }]);
  assert.ok(base);
  assert.equal(runConfirmKey([{ key: 'A', plan: clean, target: 'form' }, { key: 'B', plan: clean, target: 'details' }]), '');
  const ticked = runConfirmKey([{ key: 'A', plan: other, target: 'form' }, { key: 'B', plan: clean, target: 'details' }]);
  const renamed = runConfirmKey([{ key: 'A', plan: other, target: 'form' }, { key: 'C', plan: clean, target: 'details' }]);
  assert.notEqual(ticked, base);
  assert.notEqual(renamed, ticked);
  assert.equal(runConfirmKey([{ key: 'A', plan: other, target: 'form' }]), base);

  const shape = { kind: 'form' as const, whole: true, selection: [] };
  const run = buildRun({ target: 'form', key: 'Studio_Forms_A', shape }, [{ target: 'details', key: 'Studio_Details_A', shape }, { target: 'edit-widget', key: 'studio_forms_a', shape }]);
  assert.deepEqual(run.items.map(item => item.target), ['form', 'details', 'edit-widget']);
  assert.deepEqual(run.duplicate, ['Studio_Forms_A', 'studio_forms_a']);
  assert.deepEqual(buildRun({ target: 'form', key: 'A', shape }, [{ target: 'details', key: 'B', shape }]).duplicate, []);

  let active = 0, most = 0;
  const order: string[] = [], recorded: string[] = [];
  const publishOne = async (item: { key: string }) => {
    active++; most = Math.max(most, active); order.push(item.key);
    await new Promise(resolve => setTimeout(resolve, 5));
    active--;
    if (item.key === 'C') throw new Error('Pega said no');
  };
  const items = (['A', 'B', 'C', 'D'] as const).map(key => ({ key, target: 'form' as const }));
  const result = await runSequential(items, publishOne, item => recorded.push(item.key));
  assert.equal(most, 1);
  assert.deepEqual(order, ['A', 'B', 'C']);
  assert.deepEqual(recorded, ['A', 'B']);
  assert.deepEqual(result.published.map(item => item.key), ['A', 'B']);
  assert.deepEqual(result.failed, { key: 'C', target: 'form', message: 'Pega said no' });
  assert.deepEqual(result.notTried.map(item => item.key), ['D']);
  const all = await runSequential(items.slice(0, 2), async () => {}, () => { throw new Error('storage full'); });
  assert.equal(all.failed, undefined);
  assert.equal(all.published.length, 2);

  assert.match(resultText('details', 'K'), /Details view/);
  assert.match(resultText('widget', 'K'), /page region/);
  assert.match(resultText('edit-widget', 'K'), /case-page tab .* or to Utilities. It saves to the open case/);
});

test('store: Also publish as choices round-trip and survive corrupt storage', async () => {
  const data = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); },
    key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size; },
  };
  const store = await import('./store.ts');
  const { parseAlsoPublish } = await import('./publish-kinds.ts');
  assert.deepEqual(store.alsoPublishChoices('d1'), []);
  store.rememberAlsoPublish('d1', ['details', 'edit-widget']);
  store.rememberAlsoPublish('d2', ['widget']);
  assert.deepEqual(store.alsoPublishChoices('d1'), ['details', 'edit-widget']);
  assert.deepEqual(store.alsoPublishChoices('d2'), ['widget']);
  store.rememberAlsoPublish('d1', []);
  assert.deepEqual(store.alsoPublishChoices('d1'), []);
  data.set('constellation-studio.also-publish', '{broken');
  assert.deepEqual(store.alsoPublishChoices('d1'), []);
  assert.doesNotThrow(() => store.rememberAlsoPublish('d3', ['details']));
  assert.deepEqual(store.alsoPublishChoices('d3'), ['details']);
  data.set('constellation-studio.also-publish', JSON.stringify({ d1: ['details', 'gadget', 'details', 7], d2: 'widget', '': ['form'] }));
  assert.deepEqual(store.alsoPublishChoices('d1'), ['details']);
  assert.deepEqual(store.alsoPublishChoices('d2'), []);
  (globalThis as any).localStorage.getItem = () => { throw new Error('blocked'); };
  assert.deepEqual(store.alsoPublishChoices('d1'), []);
  assert.doesNotThrow(() => store.rememberAlsoPublish('d1', ['details']));
  assert.equal(Object.keys(parseAlsoPublish(Object.fromEntries(Array.from({ length: 600 }, (_, i) => [`d${i}`, ['form']])))).length, 500);
  assert.deepEqual(parseAlsoPublish(['x']), {});
});

test('finding 9: the Publishing mode picked for a design is remembered and wins when the dialog opens again', async () => {
  const data = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); },
    key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size; },
  };
  const store = await import('./store.ts');
  const { parsePublishModes, startMode } = await import('./publish-kinds.ts');
  const published = { designId: 'd1', kind: 'form' as const, designName: 'D', whole: true, selection: [], bindings: [], at: 1, fieldsMode: 'pega' as const };
  assert.equal(store.publishModeChoice('d1'), undefined);
  assert.equal(startMode(undefined, store.publishModeChoice('d1')), 'pega', 'nothing picked, never published: Pega fields');
  store.rememberPublishMode('d1', 'editable');
  store.rememberPublishMode('d2', 'snapshot');
  // Reopened (after connecting, or after a reload: a fresh read of storage): the picked mode, not "Pega fields".
  assert.equal(startMode(undefined, store.publishModeChoice('d1')), 'editable');
  assert.equal(startMode(published, store.publishModeChoice('d1')), 'editable', 'the pick wins over the mode last published');
  assert.equal(startMode(published, store.publishModeChoice('d3')), 'pega', 'no pick: the published mode');
  assert.equal(store.publishModeChoice('d2'), 'snapshot');
  store.rememberPublishMode('d1', 'pega');
  assert.equal(store.publishModeChoice('d1'), 'pega');
  data.set('constellation-studio.publish-mode', '{broken');
  assert.equal(store.publishModeChoice('d1'), undefined);
  assert.doesNotThrow(() => store.rememberPublishMode('d1', 'editable'));
  assert.equal(store.publishModeChoice('d1'), 'editable');
  assert.deepEqual(parsePublishModes({ d1: 'pega', d2: 'gadget', d3: 7, '': 'pega' }), { d1: 'pega' });
  assert.deepEqual(parsePublishModes(['pega']), {});
  assert.equal(Object.keys(parsePublishModes(Object.fromEntries(Array.from({ length: 600 }, (_, i) => [`d${i}`, 'pega'])))).length, 500);
  (globalThis as any).localStorage.getItem = () => { throw new Error('blocked'); };
  assert.equal(store.publishModeChoice('d1'), undefined);
  assert.doesNotThrow(() => store.rememberPublishMode('d1', 'pega'));
});

test('bindingLabels: labels only, clashes by property or position, unnamed fields', async () => {
  const { bindingLabels, propertiesOf } = await import('./publish-kinds.ts');
  const b = (setting: string, nodeId: string, label: string): PublishBinding => ({ setting, nodeId, label });
  assert.deepEqual(bindingLabels([b('field3921260bb8b37d95Value', 'n1', 'Servings')]), ['Servings']);
  assert.deepEqual(bindingLabels([b('s1', 'n1', 'Servings'), b('s2', 'n2', 'Servings')], { n1: 'Servings', n2: 'GuestCount' }), ['Servings (.Servings)', 'Servings (.GuestCount)']);
  assert.deepEqual(bindingLabels([b('s1', 'n1', 'Servings'), b('s2', 'n2', 'Servings'), b('s3', 'n3', 'Servings')]), ['Servings', 'Servings (2)', 'Servings (3)']);
  assert.deepEqual(bindingLabels([b('s1', 'node-x', 'node-x'), b('s2', 'node-y', 'node-y (upper value)'), b('s3', 'n3', '  ')]), ['Unnamed field', 'Unnamed field (upper value)', 'Unnamed field (2)']);
  const labels = bindingLabels([b('s1', 'n1', 'Servings'), b('s2', 'n2', 'Title')]);
  assert.ok(labels.every(label => !/Value$/.test(label) && !label.includes('s1')));
  const design = designOf([node('input', { id: 'a', property: '.Servings' }), node('input', { id: 'b', property: '' })]);
  assert.deepEqual(propertiesOf(design), { a: 'Servings' });
});

test('targetNotes and mergeAlsoPublish', async () => {
  const { targetNotes, mergeAlsoPublish } = await import('./publish-kinds.ts');
  const nodes = [node('input', { property: 'Title' }), node('input', { property: '' })];
  const edit = targetNotes('edit-widget', nodes);
  assert.match(edit[0], /Checked on Pega 26\.1/);
  assert.match(edit[1], /1 field has no Pega property, so the editable widget never saves it/);
  assert.match(targetNotes('edit-widget', [node('range', { property: 'Low' })])[1], /upper value shows read-only/);
  assert.match(targetNotes('edit-widget', [node('input', { property: 'Title', required: true })])[1], /Save runs the design's checks first/);
  assert.equal(targetNotes('edit-widget', [node('input', { property: 'Title' })]).length, 1);
  assert.match(targetNotes('details', nodes)[0], /shows no value/);
  assert.deepEqual(targetNotes('details', [node('input', { property: 'Title' })]), []);
  assert.deepEqual(targetNotes('widget', [node('heading')]), []);
  assert.match(targetNotes('widget', [node('datatable', { source: { ...defaultSource('datatable'), dataPage: 'D_X' } })])[0], /sample data/);
  assert.deepEqual(targetNotes('form', nodes), []);
  assert.deepEqual(mergeAlsoPublish(['static-form', 'details'], ['edit-widget', 'details'], ['edit-widget']), ['static-form', 'edit-widget']);
  assert.deepEqual(mergeAlsoPublish([], ['widget'], ['widget', 'details']), ['widget']);
});

test('dxSelectionFor: root for whole-design targets, else the selection', async () => {
  const { dxSelectionFor, targetShape } = await import('./publish-kinds.ts');
  const design = designOf([node('input', { id: 'f1' })]);
  assert.deepEqual(dxSelectionFor(targetShape('details', design, { publishToPega: true }), design), ['root']);
  assert.deepEqual(dxSelectionFor(targetShape('field', design, { publishToPega: true }), design), ['f1']);
  assert.deepEqual(dxSelectionFor(targetShape('form', design, { ids: ['f1'] }), design), ['f1']);
});

test('form templates keep their field mode: new ones get Pega fields, published ones keep theirs', async () => {
  const { startMode, modeSwitchNote, parsePublishRecords } = await import('./publish-kinds.ts');
  const base = { designId: 'd', kind: 'form' as const, designName: 'D', whole: true, selection: [], bindings: [], at: 1 };
  assert.equal(startMode(undefined), 'pega');
  assert.equal(startMode(base), 'editable');
  assert.equal(startMode({ ...base, fieldsMode: 'pega' }), 'pega');
  assert.equal(modeSwitchNote(undefined, 'pega', undefined), '');
  assert.equal(modeSwitchNote(base, 'editable', undefined), '');
  const sameKey = { key: 'Studio_Forms_X', replaces: 'Studio_Forms_X' };
  assert.match(modeSwitchNote(base, 'pega', sameKey), /lose those field settings/);
  assert.match(modeSwitchNote({ ...base, fieldsMode: 'pega' }, 'editable', sameKey), /bind each field in the template settings/);
  const newRelease = { key: 'Studio_Forms_XV2', replaces: 'Studio_Forms_X' };
  assert.match(modeSwitchNote(base, 'pega', newRelease), /This publishes a new release \(Studio_Forms_XV2\).*Views that use Studio_Forms_X keep using Studio_Forms_X/);
  assert.match(modeSwitchNote({ ...base, fieldsMode: 'pega' }, 'editable', newRelease), /new release \(Studio_Forms_XV2\) with fields drawn by the template/);
  assert.doesNotMatch(modeSwitchNote(base, 'pega', newRelease), /lose those field settings/);
  const parsed = parsePublishRecords({ Studio_Forms_K: { ...base, fieldsMode: 'pega' }, Studio_Widgets_W: { ...base, kind: 'widget', fieldsMode: 'pega' } });
  assert.equal(parsed.Studio_Forms_K.fieldsMode, 'pega');
  assert.equal(parsed.Studio_Widgets_W.fieldsMode, undefined);
});

test('the publish reason names the data page of the one bound component inside a card', async () => {
  const { createNode } = await import('./studio.ts');
  const { publishAs } = await import('./publish-kinds.ts');
  const table = { ...createNode('datatable'), source: { dataPage: 'D_RecipeList', parameters: '{}', fields: [], labels: [], limit: 5, aggregate: 'count' } } as never as ReturnType<typeof createNode>;
  const card = { ...createNode('card'), children: [createNode('heading'), table] };
  const result = publishAs([card]);
  assert.equal(result.live, true);
  assert.match(result.reason, /D_RecipeList → live widget/);
});

test('bindingsOf also lists a bound display\'s photo setting, so a republish that drops it says "Removed"', () => {
  const avatar = node('avatar', { id: 'avatar-node', text: 'Owner', property: 'OwnerName', options: { ...createNode('avatar').options, photoProperty: 'OwnerPhoto' } });
  const design = designOf([avatar]);
  const files = exportFormTemplate(design, resolveTheme(design.theme), templateDefaults(design));
  const labels = bindingsOf(files, design).map(item => item.label);
  assert.ok(labels.includes('Owner') && labels.includes('Owner (photo)'), labels.join(', '));
  const before = bindingsOf(files, design);
  const changes = publishChanges({ designId: 'd', kind: 'form', whole: true, selection: [], designName: 'D', bindings: before, at: 1 }, before.filter(item => !item.label.endsWith('(photo)')));
  assert.deepEqual(changes?.removed.map(item => item.label), ['Owner (photo)']);
});

test('Readable by default: every publish starts with the theme; only a remembered "Keep the design\'s own colours" keeps it', async () => {
  const { startLook, publishedLook, lookRecord, lookSwitchNote, LOOK_SWITCHED_NOTE, parsePublishRecord } = await import('./publish-kinds.ts');
  // New, theme and legacy design records (no look, published before 2026-12-07) all start with the theme.
  assert.equal(startLook(undefined), 'theme');
  assert.equal(startLook(record({ look: 'theme' })), 'theme');
  assert.equal(startLook(record()), 'theme');
  // The legacy record is still in Pega with its own colours (Checks compare those), and its next publish says it switched.
  assert.equal(publishedLook(record()), 'design');
  assert.equal(publishedLook(undefined), undefined);
  assert.equal(lookSwitchNote(record(), 'theme'), LOOK_SWITCHED_NOTE);
  assert.match(LOOK_SWITCHED_NOTE, /^Switched to Follow the app's Pega theme so it reads in light and dark mode; choose Keep the design's own colours to go back\.$/);
  // An explicit choice is stored and remembered for the next publish.
  assert.deepEqual(lookRecord('design'), { keepOwnColours: true });
  assert.deepEqual(lookRecord('theme'), { look: 'theme' });
  assert.deepEqual(lookRecord(undefined), { look: 'theme' });
  const kept = record(lookRecord('design'));
  assert.equal(startLook(kept), 'design');
  assert.equal(publishedLook(kept), 'design');
  assert.equal(lookSwitchNote(kept, 'design'), '');
  // Choosing the theme on a kept record is the person's own switch, not the automatic one.
  assert.notEqual(lookSwitchNote(kept, 'theme'), LOOK_SWITCHED_NOTE);
  assert.match(lookSwitchNote(record({ look: 'theme' }), 'design'), /adjusted where they would not read/);
  // A first publish of a design with a kit of its own keeps that look; Pega Cosmos or no kit follow the theme; a record decides once it exists.
  const kitted = { kit: { id: 'kit-fintech-indigo', name: 'Fintech indigo', version: 1, base: {} as never } };
  assert.equal(startLook(undefined, kitted), 'design');
  assert.equal(startLook(undefined, { kit: { ...kitted.kit, id: 'kit-pega-cosmos' } }), 'theme');
  assert.equal(startLook(undefined, {}), 'theme');
  assert.equal(startLook(record({ look: 'theme' }), kitted), 'theme', 'an earlier theme publish stays the person\'s choice');
  // Stored and read back; nonsense is dropped.
  assert.equal(parsePublishRecord({ ...kept })?.keepOwnColours, true);
  assert.equal(parsePublishRecord({ ...record(), keepOwnColours: 'yes' })?.keepOwnColours, undefined);
  assert.equal(parsePublishRecord({ ...record({ look: 'theme' }), keepOwnColours: true })?.keepOwnColours, undefined);
});

test('releaseCheckKey: should the release check run now, and for which key (per key, not once per sheet)', () => {
  const base = {
    step: 2, key: 'Studio_Forms_X', editable: true, serverSaved: true, helperReady: true,
    recorded: true, editingName: false, checked: [] as string[], inFlight: '',
  };
  assert.equal(releaseCheckKey(base), 'Studio_Forms_X');
  assert.equal(releaseCheckKey({ ...base, library: true }), '', 'a library member keeps its name (live 2026-12-21)');
  // Per key: a renamed recorded key is checked too; a checked key is not asked again; one check at a time.
  assert.equal(releaseCheckKey({ ...base, key: 'Studio_Forms_Other' }), 'Studio_Forms_Other');
  assert.equal(releaseCheckKey({ ...base, checked: ['Studio_Forms_X'], key: 'Studio_Forms_Other' }), 'Studio_Forms_Other');
  assert.equal(releaseCheckKey({ ...base, checked: ['Studio_Forms_X'] }), '');
  assert.equal(releaseCheckKey({ ...base, inFlight: 'Studio_Forms_X' }), '');
  // Typing intermediate names on step 2 waits for Continue; step 3 checks the final key.
  assert.equal(releaseCheckKey({ ...base, editingName: true }), '');
  assert.equal(releaseCheckKey({ ...base, step: 3, editingName: true }), 'Studio_Forms_X');
  // Never in snapshot mode, without a server, without the online helper, or for a key with no record.
  assert.equal(releaseCheckKey({ ...base, editable: false }), '');
  assert.equal(releaseCheckKey({ ...base, serverSaved: false }), '');
  assert.equal(releaseCheckKey({ ...base, helperReady: false }), '');
  assert.equal(releaseCheckKey({ ...base, recorded: false }), '');
  // Not on step 1; Set up (4) checks too: it can be opened straight from step 1.
  assert.equal(releaseCheckKey({ ...base, step: 4 }), 'Studio_Forms_X');
  assert.equal(releaseCheckKey({ ...base, step: 1 }), '');
  // A key just published in this sheet is settled: the record it wrote must not start a check.
  assert.equal(releaseCheckKey({ ...base, checked: ['Studio_Forms_X'] }), '');
});

test('library mode: a publish record keeps its library (name and version) so it is never read as standalone', () => {
  const base = { designId: 'd1', kind: 'form', whole: true, selection: [], designName: 'D', bindings: [], at: 1 };
  assert.deepEqual(parsePublishRecord({ ...base, library: { name: 'Formfetti_Forms', version: '1.0.0' } })?.library, { name: 'Formfetti_Forms', version: '1.0.0' });
  assert.equal(parsePublishRecord({ ...base, library: { name: 'Bad', version: '1.0.0' } })?.library, undefined);
  assert.equal(parsePublishRecord({ ...base, library: { name: 'Formfetti_Forms', version: '01-01-01' } })?.library, undefined);
  assert.equal(parsePublishRecord(base)?.library, undefined);
});

test('leftover 2026-12-21: a snapshot publish record is kept as a snapshot, never drawn by the runner, and reopens as a snapshot', async () => {
  const { modeSwitchNote, startMode } = await import('./publish-kinds.ts');
  const parsed = parsePublishRecord({ designId: 'd1', kind: 'form', designName: 'X', whole: true, selection: [], bindings: [], at: 1, fieldsMode: 'snapshot', ruleset: 'R', rulesetVersion: '01-01-01', options: { organization: 'Studio', library: 'Forms', name: 'X', label: 'X' } });
  assert.equal(parsed?.fieldsMode, 'snapshot', 'the snapshot mode survives a read-back');
  assert.equal(parsed?.ruleset, 'R');
  assert.equal(parsePublishRecord({ designId: 'd1', kind: 'field', designName: 'X', whole: true, selection: [], bindings: [], fieldsMode: 'snapshot' })?.fieldsMode, undefined, 'only form templates carry a mode');
  assert.deepEqual(templateIds({ Studio_Forms_Snap: parsed!, Studio_Forms_A: record({ designId: 'a' }) }), { Studio_Forms_A: 'a' }, 'the runner never draws a snapshot as an editable form');
  assert.equal(startMode(parsed!), 'snapshot');
  assert.match(modeSwitchNote(parsed!, 'editable', { key: 'Studio_Forms_X', replaces: 'Studio_Forms_X' }), /display-only snapshot/);
  assert.match(modeSwitchNote(parsed!, 'pega', { key: 'Studio_Forms_XV2', replaces: 'Studio_Forms_X' }), /new release \(Studio_Forms_XV2\)/, 'a new release keeps the release wording');
  assert.equal(modeSwitchNote(parsed!, 'snapshot', undefined), '');
});

test('review 2026-12-21: the canvas checks and Look follow the last fields publish, never a later snapshot', async () => {
  const { lastFieldsPublish, startMode, publishedLook } = await import('./publish-kinds.ts');
  const pega = record({ designId: 'd1', fieldsMode: 'pega', look: 'theme', at: 100 });
  const snap = record({ designId: 'd1', fieldsMode: 'snapshot', keepOwnColours: true, at: 200 });
  const records = { Studio_Forms_A: pega, Studio_Forms_B: snap, Studio_Forms_C: record({ designId: 'd2', at: 300 }) };
  assert.equal(lastFieldsPublish(records, 'd1'), pega, 'the later snapshot is skipped');
  assert.equal(startMode(lastFieldsPublish(records, 'd1')), 'pega', 'checks keep Pega fields mode after a snapshot');
  assert.equal(publishedLook(lastFieldsPublish(records, 'd1')), 'theme', "a snapshot's look does not become the design's look");
  assert.equal(lastFieldsPublish({ Studio_Forms_B: snap }, 'd1'), undefined, 'only a snapshot: as if never published (default Pega fields)');
  assert.equal(startMode(lastFieldsPublish({ Studio_Forms_B: snap }, 'd1')), 'pega');
});

test('Set up may use the release in Pega only for this design and exactly the same regions and settings', async () => {
  const { releaseForSetup, settingsPrint, parsePublishRecord } = await import('./publish-kinds.ts');
  const config = JSON.stringify({ name: 'V1', properties: [{ name: 'Fields', format: 'CONTENTPICKER' }] });
  const record = parsePublishRecord({ designId: 'd', kind: 'form', whole: true, at: 1, settings: settingsPrint(config) })!;
  assert.equal(record.settings?.length, 16, 'kept when it is read back');
  assert.equal(releaseForSetup(record, 'K', 'd', config.replace('V1', 'V2')), 'K', 'the name does not count');
  assert.equal(releaseForSetup(record, 'K', 'd', config.replace('Fields', 'Other')), '');
  assert.equal(releaseForSetup(record, 'K', 'another', config), '');
  assert.equal(releaseForSetup({ ...record, fieldsMode: 'snapshot' }, 'K', 'd', config), '');
  assert.equal(releaseForSetup({ ...record, settings: undefined }, 'K', 'd', config), '', 'older records: publish first');
  assert.equal(settingsPrint('nonsense'), '');
});
