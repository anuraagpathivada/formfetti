import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDesign, createNode, findNode, flatten, kinds, parseDesign } from './studio.ts';
import type { Design, Kind, StudioNode } from './studio.ts';
import { applyAllAutofixes, checkDesign, humanise, issuesFor, propertyProblems, rules, sanitiseProperty, summarize } from './guidelines.ts';
import type { Issue } from './guidelines.ts';

const n = (kind: Kind, props: Partial<StudioNode> = {}, children: StudioNode[] = []): StudioNode => ({ ...createNode(kind), ...props, children });

/** A small design that follows every guideline. */
function clean(children: StudioNode[] = []): Design {
  const design = createDesign('application');
  return {
    ...design,
    root: n('column', { id: 'root', name: 'Page', padding: 32 }, [
      n('heading', { id: 'h', text: 'Your details' }),
      n('card', { id: 'card' }, [
        n('row', { id: 'row', columns: 2 }, [n('input', { id: 'name', text: 'Full name', property: 'FullName' }), n('date', { id: 'dob', text: 'Date of birth' })]),
        n('radio', { id: 'contact', text: 'Contact preference', detail: 'Email\nPhone\nPost' }),
        ...children,
      ]),
    ]),
  };
}
const withNodes = (...children: StudioNode[]) => clean(children);
const rulesOf = (issues: Issue[]) => issues.map(issue => issue.rule);
const only = (design: Design, rule: string, options = {}) => checkDesign(design, options).filter(issue => issue.rule === rule);
const valid = (design: Design) => parseDesign(structuredClone(design));

/** Applies the single autofix for `rule`, validates the result and checks the issue is gone. */
function fix(design: Design, rule: string, nodeId?: string): Design {
  const issue = only(design, rule).find(item => !nodeId || item.nodeId === nodeId);
  assert.ok(issue, `expected a ${rule} issue`);
  assert.ok(issue.autofix, `expected an autofix for ${rule}`);
  const next = issue.autofix.apply(design);
  assert.notEqual(next, design, 'autofix returns a new design');
  valid(next);
  assert.ok(!checkDesign(next).some(item => item.id === issue.id), `${rule} cleared`);
  // Applying again is harmless.
  valid(issue.autofix.apply(next));
  return next;
}

test('a clean design has no issues and the rule list is complete', () => {
  assert.deepEqual(checkDesign(clean()), []);
  assert.equal(new Set(rules.map(rule => rule.id)).size, rules.length);
  for (const rule of rules) assert.ok(rule.title && rule.description && ['error', 'warning', 'info'].includes(rule.severity));
});

test('field-label fires on unlabelled fields and labels them from the property or kind', () => {
  const design = withNodes(n('input', { id: 'x', text: '  ', detail: 'Enter your name', property: 'Customer.FirstName' }), n('textarea', { id: 'y', text: '' }));
  const issues = only(design, 'field-label');
  assert.deepEqual(issues.map(issue => issue.nodeId), ['x', 'y']);
  assert.equal(issues[0].severity, 'error');
  assert.match(issues[0].message, /placeholder/);
  assert.equal(findNode(fix(design, 'field-label', 'x').root, 'x')!.text, 'First name');
  assert.equal(findNode(fix(design, 'field-label', 'y').root, 'y')!.text, 'Text area');
  assert.equal(only(clean(), 'field-label').length, 0);
});

test('property names follow Pega identifier rules', () => {
  assert.deepEqual(propertyProblems('Customer.FirstName'), []);
  assert.deepEqual(propertyProblems('Amount_2'), []);
  for (const bad of ['_Name', 'pyLabel', 'Customer.pxFlag', 'PZThing', 'Customer..Name', 'Name.', `A${'b'.repeat(64)}`, '2ndLine', 'Bad-Name']) {
    assert.ok(propertyProblems(bad).length, bad);
    const fixed = sanitiseProperty(bad);
    assert.deepEqual(propertyProblems(fixed), [], `${bad} → ${fixed}`);
    assert.match(fixed, /^[A-Za-z_][\w.]{0,120}$/);
  }
  assert.equal(sanitiseProperty('pyLabel'), 'Label');
  assert.equal(sanitiseProperty('Pyramid'), 'PropPyramid');
  assert.equal(sanitiseProperty('Customer..first-name'), 'Customer.firstname');
  assert.equal(sanitiseProperty('!!!'), 'Field');
  assert.equal(humanise('Customer.FirstName'), 'First name');
  assert.equal(humanise('VATNumber'), 'VAT number');
});

test('property-name fires for explicit and label-derived names, autofix sanitises', () => {
  // An explicit py/px property is one of Pega's own (bound, never created); a bad explicit name still fires.
  const design = withNodes(n('input', { id: 'a', text: 'Label', property: 'A'.repeat(70) }), n('input', { id: 'b', text: '2nd address line' }), n('input', { id: 'c', text: 'Notes', property: 'pyNote' }));
  assert.deepEqual(only(design, 'property-name').map(issue => issue.nodeId), ['a', 'b']);
  assert.match(only(design, 'property-name')[1].message, /derived from the label/);
  assert.equal(findNode(fix(design, 'property-name', 'a').root, 'a')!.property, 'A'.repeat(64));
  assert.equal(findNode(fix(design, 'property-name', 'b').root, 'b')!.property, 'NdAddressLine');
  assert.equal(only(clean(), 'property-name').length, 0);
});

test('property-name still fires for a leading dot (W4 review: the canvas strips it, the Check must not)', () => {
  const design = withNodes(n('input', { id: 'heat', text: 'Heat', property: '.Heat' }));
  const found = only(design, 'property-name');
  assert.equal(found.length, 1);
  assert.equal(found[0].nodeId, 'heat');
  assert.match(found[0].message, /empty segment/);
});

test('duplicate-property: warning for same kind, error for mixed kinds, case-insensitive', () => {
  const same = withNodes(n('input', { id: 'dup', text: 'Name again', property: 'fullname' }));
  const issue = only(same, 'duplicate-property');
  assert.equal(issue.length, 1);
  assert.equal(issue[0].nodeId, 'dup');
  assert.equal(issue[0].severity, 'warning');
  const fixed = fix(same, 'duplicate-property');
  assert.equal(findNode(fixed.root, 'dup')!.property, 'fullname2');
  const mixed = withNodes(n('checkbox', { id: 'dup', text: 'Agree', property: 'FullName' }));
  assert.equal(only(mixed, 'duplicate-property')[0].severity, 'error');
  // Derived from identical labels.
  assert.equal(only(withNodes(n('input', { id: 'z', text: 'Full name' })), 'duplicate-property').length, 1);
});

test('choice option rules', () => {
  const design = withNodes(
    n('select', { id: 'empty', text: 'Account', detail: ' \n ' }),
    n('togglegroup', { id: 'tg', text: 'View', detail: '' }),
    n('radio', { id: 'many', text: 'Colour', detail: 'Red\nGreen\nBlue\nYellow\nPink\nBlack', property: 'Colour' }),
    n('select', { id: 'few', text: 'Yes or no', detail: 'Yes\nNo' }),
    n('select', { id: 'ok', text: 'Country', detail: 'UK\nFrance\nSpain' }),
  );
  assert.deepEqual(only(design, 'choice-options').map(issue => issue.nodeId), ['empty', 'tg']);
  assert.deepEqual(only(design, 'radio-many-options').map(issue => issue.nodeId), ['many']);
  assert.deepEqual(only(design, 'select-few-options').map(issue => issue.nodeId), ['few']);
  const fixed = findNode(fix(design, 'radio-many-options').root, 'many')!;
  assert.equal(fixed.kind, 'select');
  assert.deepEqual([fixed.text, fixed.detail, fixed.property], ['Colour', 'Red\nGreen\nBlue\nYellow\nPink\nBlack', 'Colour']);
});

test('choice option values: empty values/labels and duplicate values are flagged with Pega\'s wording (T0-7)', () => {
  const design = withNodes(
    n('select', { id: 'empty-value', text: 'Level', detail: 'Easy|E\nHard|' }),
    n('radio', { id: 'bad-label', text: 'Pick', detail: '|E\nHard|H' }),
    n('tags', { id: 'dup-tags', text: 'Tags', detail: 'Easy|E\nHard|E' }),
    n('togglegroup', { id: 'dup-toggle', text: 'View', detail: 'Easy\nEasy' }),
    n('multiselect', { id: 'multi-empty', text: 'Multi', detail: 'Easy|' }),
    n('checkboxgroup', { id: 'checks-dup', text: 'Checks', detail: 'Easy|E\nHard|E' }),
    n('select', { id: 'ok', text: 'Country', detail: 'Easy|E\nPlain' }),
    n('select', { id: 'sourced', text: 'Sourced', detail: 'Easy|', options: { ...createNode('select').options, dataPageName: 'D_Options' } }),
  );
  const issues = only(design, 'choice-option-values');
  assert.deepEqual(issues.map(issue => issue.id), ['choice-option-values:empty-value:empty', 'choice-option-values:bad-label:empty', 'choice-option-values:dup-tags:unique', 'choice-option-values:dup-toggle:unique']);
  // Multi-select and checkbox group do not go through Pega's fixed choices: their options never raise this rule.
  assert.ok(!issues.some(issue => issue.nodeId === 'multi-empty' || issue.nodeId === 'checks-dup'));
  assert.ok(issues.some(issue => issue.message.includes('Each option must be a label or label|value.')));
  assert.ok(issues.some(issue => issue.message.includes('Option values must be unique.')));
});

test('library-unsupported fires only for kinds without a Pega component', () => {
  const design = withNodes(n('switch', { id: 's', text: 'Alerts', library: 'pega' }), n('input', { id: 'i', text: 'Email', library: 'pega' }));
  assert.deepEqual(only(design, 'library-unsupported').map(issue => issue.nodeId), ['s']);
  assert.equal(findNode(fix(design, 'library-unsupported').root, 's')!.library, '');
});

test('free canvas with fields converts to an ordered stack', () => {
  const free = n('free', { id: 'free', height: 640 }, [
    n('input', { id: 'b', text: 'Second', x: 300, y: 100, w: 200 }),
    n('input', { id: 'a', text: 'First', x: 40, y: 100, w: 200 }),
    n('text', { id: 't', text: 'Top', x: 0, y: 10, w: 100 }),
  ]);
  const design = withNodes(free);
  assert.equal(only(design, 'free-layout-fields').length, 1);
  const fixed = findNode(fix(design, 'free-layout-fields').root, 'free')!;
  assert.equal(fixed.kind, 'column');
  assert.equal(fixed.height, 0);
  assert.deepEqual(fixed.children.map(child => child.id), ['t', 'a', 'b']);
  assert.ok(fixed.children.every(child => !child.x && !child.y && !child.w));
  // A free canvas without fields is fine, and so is the blank template.
  assert.equal(only(withNodes(n('free', {}, [n('text')])), 'free-layout-fields').length, 0);
  assert.equal(only(createDesign('blank'), 'free-layout-fields').length, 0);
});

test('too-many-columns, too-many-fields and crowded-container', () => {
  const wide = withNodes(n('row', { id: 'wide', columns: 4 }, [n('input', { text: 'One', property: 'One' })]));
  assert.equal(only(wide, 'too-many-columns').length, 1);
  assert.equal(findNode(fix(wide, 'too-many-columns').root, 'wide')!.columns, 3);
  assert.equal(only(withNodes(n('row', { columns: 4 }, [n('text')])), 'too-many-columns').length, 0);

  const fields = (count: number, prefix: string) => Array.from({ length: count }, (_, i) => n('input', { text: `${prefix} ${i}`, property: `${prefix}${i}` }));
  const crowded = withNodes(n('column', { id: 'crowd' }, fields(9, 'A')));
  assert.deepEqual(only(crowded, 'crowded-container').map(issue => issue.nodeId), ['crowd']);
  assert.equal(only(crowded, 'too-many-fields').length, 0); // 9 + 3
  const long = withNodes(n('column', {}, fields(7, 'A')), n('column', {}, fields(7, 'B')));
  assert.equal(only(long, 'too-many-fields')[0].nodeId, 'root');
  assert.equal(only(long, 'crowded-container').length, 0);
});

test('deep-nesting flags the first container past four levels', () => {
  const deep = withNodes(n('column', { id: 'l4' }, [n('column', { id: 'l5' }, [n('column', { id: 'l6' }, [n('text')])])]));
  // root(1) > card(2) > l4(3) > l5(4) > l6(5)
  assert.deepEqual(only(deep, 'deep-nesting').map(issue => issue.nodeId), ['l6']);
  assert.equal(only(withNodes(n('column', {}, [n('column')])), 'deep-nesting').length, 0);
});

test('fixed-height on non-free containers', () => {
  const design = withNodes(n('column', { id: 'tall', height: 300 }), n('free', { id: 'fr', height: 300 }));
  assert.deepEqual(only(design, 'fixed-height').map(issue => issue.nodeId), ['tall']);
  assert.equal(findNode(fix(design, 'fixed-height').root, 'tall')!.height, 0);
});

test('custom-buttons only when the design has fields', () => {
  assert.equal(only(withNodes(n('button', { id: 'btn', text: 'Save address' })), 'custom-buttons')[0].nodeId, 'btn');
  const noFields: Design = { ...clean(), root: n('column', { id: 'root' }, [n('heading', { text: 'Hi' }), n('button', { text: 'Open case' })]) };
  assert.equal(only(noFields, 'custom-buttons').length, 0);
});

test('colour-overrides: info with an autofix that clears all overrides', () => {
  const design = withNodes(n('text', { id: 'c', text: 'Hello', color: '#18181b', borderColor: '#cccccc' }));
  assert.equal(only(design, 'colour-overrides')[0].severity, 'info');
  const fixed = findNode(fix(design, 'colour-overrides').root, 'c')!;
  assert.deepEqual([fixed.color, fixed.background, fixed.borderColor], ['', '', '']);
});

test('custom-widget suggests out-of-the-box alternatives; data visuals get sample-data instead', () => {
  const design = withNodes(n('kanban', { id: 'k' }), n('stepper', { id: 's' }), n('fileupload', { id: 'f' }), n('timeline', { id: 't' }), n('chart', { id: 'c' }), n('rating', { id: 'r', text: 'Rate us', property: 'Rating' }));
  const widgets = only(design, 'custom-widget');
  assert.deepEqual(widgets.map(issue => issue.nodeId), ['k', 's', 'f', 't']);
  assert.match(widgets[1].fix, /case stages/);
  assert.match(widgets[2].fix, /Attachment/);
  assert.match(widgets[3].message, /case history/);
  assert.deepEqual(only(design, 'sample-data').map(issue => issue.nodeId), ['c']);
});

test('custom-widget points look-alikes of built-in Constellation components at the real thing', () => {
  // Kinds are looked up by name so this keeps working while the kind list grows.
  const builtIns = ['casesummary', 'stages', 'todo', 'pulse', 'attachments', 'details'].filter(kind => (kinds as readonly string[]).includes(kind)) as Kind[];
  const design = withNodes(...builtIns.map(kind => n(kind, { id: `b-${kind}` })));
  const widgets = only(design, 'custom-widget');
  assert.deepEqual(widgets.map(issue => issue.nodeId), builtIns.map(kind => `b-${kind}`));
  for (const issue of widgets) assert.match(issue.message, /already provides/);
});

test('region-name', () => {
  const design = withNodes(n('region', { id: 'r', name: ' ' }), n('region', { id: 'named', name: 'Docs' }));
  assert.deepEqual(only(design, 'region-name').map(issue => issue.nodeId), ['r']);
  assert.equal(findNode(fix(design, 'region-name').root, 'r')!.name, 'Region 1');
});

test('node contrast uses inherited colours, headings use the large-text threshold', () => {
  const design = withNodes(
    n('text', { id: 'pale', text: 'Pale', color: '#bbbbbb' }),
    n('heading', { id: 'big', text: 'Big', color: '#888888' }), // 3.54:1 on white: fine for a heading
    n('text', { id: 'small', text: 'Small', color: '#888888' }), // fails for body text
    n('card', { id: 'dark', background: '#222222' }, [n('text', { id: 'inner', text: 'Dark text', color: '#333333' })]),
    n('text', { id: 'good', text: 'Good', color: '#18181b' }),
  );
  const ids = only(design, 'contrast').map(issue => issue.nodeId);
  assert.deepEqual(ids, ['pale', 'small', 'dark', 'inner']);
  assert.equal(only(design, 'contrast')[0].severity, 'warning', 'accessibility findings warn at publish, never block (product direction §4)');
  const fixed = fix(design, 'contrast', 'pale');
  assert.equal(findNode(fixed.root, 'pale')!.color, '#18181b');
  assert.equal(findNode(fix(design, 'contrast', 'inner').root, 'inner')!.color, '#ffffff');
});

test('theme contrast uses options.colors when given and can fix via theme overrides', () => {
  assert.equal(only(clean(), 'theme-contrast').length, 0);
  const design = { ...clean(), theme: { ...clean().theme, overrides: { 'muted-foreground': '#dddddd' } } };
  const issues = only(design, 'theme-contrast');
  assert.deepEqual(issues.map(issue => issue.id), ['theme-contrast:root:muted-foreground']);
  const fixed = fix(design, 'theme-contrast');
  assert.equal(fixed.theme.overrides?.['muted-foreground'], '#18181b');
  const viaOptions = checkDesign(clean(), { colors: { primary: '#eeeeee', 'primary-foreground': '#ffffff' } }).filter(issue => issue.rule === 'theme-contrast');
  assert.deepEqual(viaOptions.map(issue => issue.id), ['theme-contrast:root:primary-foreground']);
});

test('image-alt and no-heading', () => {
  const design = withNodes(n('image', { id: 'img', text: '' }), n('image', { id: 'ok', text: 'Branch exterior' }));
  assert.deepEqual(only(design, 'image-alt').map(issue => issue.nodeId), ['img']);
  const noHeading: Design = { ...clean(), name: 'Loan form', root: n('column', { id: 'root' }, [n('input', { text: 'Name' })]) };
  assert.equal(only(noHeading, 'no-heading')[0].nodeId, 'root');
  const fixed = fix(noHeading, 'no-heading');
  assert.equal(fixed.root.children[0].kind, 'heading');
  assert.equal(fixed.root.children[0].text, 'Loan form');
  // A free page root cannot take an inserted heading safely.
  assert.equal(only(createDesign('blank'), 'no-heading')[0].autofix, undefined);
});

test('content rules: long labels, generic buttons, capitals', () => {
  const design = withNodes(
    n('input', { id: 'long', text: 'Please tell us the full legal name shown on your passport', property: 'LegalName' }),
    n('checkbox', { id: 'cb', text: 'I confirm that the information I have given is correct', property: 'Confirm' }),
    n('input', { id: 'caps', text: 'POSTAL ADDRESS', property: 'PostalAddress' }),
    n('input', { id: 'acr', text: 'VAT', property: 'Vat' }),
    n('button', { id: 'ok', text: 'OK' }),
    n('button', { id: 'sub', text: 'Submit', tone: 'neutral' }),
    n('button', { id: 'subp', text: 'Submit' }),
    n('button', { id: 'good', text: 'Save address' }),
  );
  assert.deepEqual(only(design, 'long-label').map(issue => issue.nodeId), ['long']);
  assert.deepEqual(only(design, 'all-caps-label').map(issue => issue.nodeId), ['caps']);
  assert.deepEqual(only(design, 'generic-button').map(issue => issue.nodeId), ['ok', 'sub']);
  assert.equal(findNode(fix(design, 'all-caps-label').root, 'caps')!.text, 'Postal address');
});

test('data rules: sample data once per node, inconsistent table columns', () => {
  const design = withNodes(
    n('datatable', { id: 'dt' }),
    n('table', { id: 'tb', detail: 'A, B, C\n1, 2, 3\n4, 5\n6, 7, 8, 9' }),
    n('list', { id: 'ls' }), n('stat', { id: 'st' }),
  );
  assert.deepEqual(only(design, 'sample-data').map(issue => issue.nodeId), ['dt', 'tb', 'ls', 'st']);
  const columns = only(design, 'table-columns');
  assert.deepEqual(columns.map(issue => issue.nodeId), ['tb']);
  assert.match(columns[0].message, /lines 3, 4/);
});

test('sorting, disabled rules, summarize and issuesFor', () => {
  const design = withNodes(n('text', { id: 'info', text: 'x', borderColor: '#cccccc' }), n('button', { id: 'warn', text: 'Save address' }), n('input', { id: 'err', text: '', property: 'Thing' }));
  const issues = checkDesign(design, { disabled: ['picture-in-pega'] });
  const rank = { error: 0, warning: 1, info: 2 };
  for (let i = 1; i < issues.length; i++) assert.ok(rank[issues[i - 1].severity] <= rank[issues[i].severity]);
  assert.deepEqual(issues.map(issue => issue.nodeId), ['err', 'warn', 'info']);
  // Same severity keeps document order.
  const two = checkDesign(withNodes(n('image', { id: 'i1', text: '' }), n('image', { id: 'i2', text: '' })), { disabled: ['custom-widget'] });
  assert.deepEqual(two.filter(issue => issue.rule === 'image-alt').map(issue => issue.nodeId), ['i1', 'i2']);
  assert.deepEqual(summarize(issues), { error: 1, warning: 1, info: 1 });
  assert.deepEqual(rulesOf(issuesFor(issues, 'warn')), ['custom-buttons']);
  const disabled = checkDesign(design, { disabled: ['field-label', 'custom-buttons', 'picture-in-pega'] });
  assert.deepEqual(rulesOf(disabled), ['colour-overrides']);
  // Ids are stable across runs and unique.
  assert.deepEqual(checkDesign(design, { disabled: ['picture-in-pega'] }).map(issue => issue.id), issues.map(issue => issue.id));
  assert.equal(new Set(issues.map(issue => issue.id)).size, issues.length);
});

test('applyAllAutofixes fixes everything fixable and stays valid', () => {
  const design = withNodes(
    n('input', { id: 'a', text: '', property: 'pyThing' }),
    n('radio', { id: 'r', text: 'COLOUR CHOICE', detail: 'a\nb\nc\nd\ne\nf' }),
    n('free', { id: 'fr' }, [n('input', { text: 'In free', x: 10, y: 10 })]),
    n('column', { id: 'tall', height: 200 }, [n('text', { text: 'Low', color: '#eeeeee' })]),
    n('region', { name: '' }),
    n('input', { id: 'dup', text: 'Full name' }),
  );
  const issues = checkDesign(design);
  const fixable = issues.filter(issue => issue.autofix);
  assert.ok(fixable.length >= 8);
  const original = structuredClone(design);
  const fixed = applyAllAutofixes(design, issues);
  assert.deepEqual(design, original, 'input design is not mutated');
  valid(fixed);
  const remaining = new Set(checkDesign(fixed).map(issue => issue.id));
  for (const issue of fixable) assert.ok(!remaining.has(issue.id), `${issue.id} still present`);
  assert.equal(flatten(fixed.root).filter(node => node.kind === 'free').length, 0);
  // A second pass has nothing left to fix from the first set.
  assert.deepEqual(applyAllAutofixes(fixed, issues), fixed);
});

test('applyAllAutofixes skips an autofix that would make the design invalid', () => {
  const broken: Issue = { id: 'x', rule: 'x', severity: 'error', nodeId: 'root', title: '', message: '', fix: '', autofix: { label: 'Break', apply: design => ({ ...design, name: '' }) } };
  const design = clean();
  assert.equal(applyAllAutofixes(design, [broken]).name, design.name);
});

test('every template produces valid autofix results', () => {
  for (const template of ['customer', 'dashboard', 'application', 'blank'] as const) {
    const design = createDesign(template);
    const issues = checkDesign(design);
    for (const issue of issues) if (issue.autofix) valid(issue.autofix.apply(design));
    valid(applyAllAutofixes(design, issues));
  }
});

test('free canvas: overlapping components and components past the page edge are flagged with working fixes', () => {
  const design = createDesign('blank');
  const first = { ...n('metric'), x: 24, y: 24, w: 300 };
  const second = { ...n('metric'), x: 120, y: 40, w: 300 };
  const wide = { ...n('text'), x: 900, y: 400, w: 300 };
  design.root = { ...design.root, children: [first, second, wide] };
  const layout = { widths: { [design.root.id]: 1000 }, sizes: { [first.id]: { w: 300, h: 100 }, [second.id]: { w: 300, h: 100 }, [wide.id]: { w: 300, h: 40 } } };
  const issues = checkDesign(design, { layout });
  const overlap = issues.find(issue => issue.rule === 'free-overlap');
  const offpage = issues.find(issue => issue.rule === 'free-offpage');
  assert.equal(overlap?.nodeId, second.id);
  assert.equal(offpage?.nodeId, wide.id);
  const fixed = applyAllAutofixes(design, issues.filter(issue => issue.rule.startsWith('free-')));
  assert.equal(findNode(fixed.root, second.id)?.y, 140, 'moved below the component it covered');
  assert.equal(findNode(fixed.root, wide.id)?.x, 700, 'moved inside the page');
  assert.deepEqual(checkDesign(fixed, { layout }).filter(issue => issue.rule.startsWith('free-')), []);
});

test('used-for checks: inputs on page content, single field shape, step forms', async () => {
  const { templates } = await import('./studio.ts');
  const { sections } = await import('./sections.ts');
  const { usedForOf } = await import('./publish-kinds.ts');
  const design = (children: StudioNode[], usedFor?: Design['usedFor']): Design => {
    const base = createDesign('blank');
    return { ...base, ...(usedFor ? { usedFor } : {}), root: n('column', { id: 'root', name: 'Page' }, children) };
  };
  const ruleIds = (issues: Issue[]) => issues.filter(issue => issue.rule.startsWith('used-for')).map(issue => `${issue.rule}:${issue.severity}:${issue.nodeId}`);
  const input = () => n('input', { id: 'i1', text: 'Recipe title', property: 'RecipeTitle' });
  // Nothing without usedFor: older callers see no change.
  assert.deepEqual(ruleIds(checkDesign(design([input()]))), []);
  assert.deepEqual(ruleIds(checkDesign(design([input()]), { usedFor: 'widget' })), ['used-for-widget-inputs:error:i1']);
  assert.deepEqual(ruleIds(checkDesign(design([input()]), { usedFor: 'page' })), ['used-for-widget-inputs:error:i1']);
  assert.match(checkDesign(design([input()]), { usedFor: 'widget' }).find(issue => issue.rule === 'used-for-widget-inputs')!.message, /values will not be saved/);
  assert.deepEqual(ruleIds(checkDesign(design([n('heading', { text: 'Recipes' })]), { usedFor: 'widget' })), []);
  // Single field: exactly one field with a Pega field type.
  assert.deepEqual(ruleIds(checkDesign(design([input(), n('input', { id: 'i2', text: 'Cuisine', property: 'Cuisine' })]), { usedFor: 'field' })), ['used-for-field-shape:error:root']);
  assert.deepEqual(ruleIds(checkDesign(design([n('input', { id: 'c', text: 'Price', property: 'Price', options: { type: 'currency' } })]), { usedFor: 'field' })), []);
  assert.deepEqual(ruleIds(checkDesign(design([n('heading', { text: 'Recipes' })]), { usedFor: 'field' })), ['used-for-field-shape:error:root']);
  assert.deepEqual(ruleIds(checkDesign(design([n('range', { id: 't', text: 'Budget', property: 'Budget' })]), { usedFor: 'field' })), ['used-for-field-shape:error:t']);
  // Step form: empty is info; unbound fields only at publish.
  assert.deepEqual(ruleIds(checkDesign(design([n('heading', { text: 'Review' })]), { usedFor: 'step' })), ['used-for-step-empty:info:root']);
  const unbound = design([n('input', { id: 'u', text: 'Notes' })]);
  assert.deepEqual(ruleIds(checkDesign(unbound, { usedFor: 'step' })), []);
  assert.deepEqual(ruleIds(checkDesign(unbound, { usedFor: 'step', atPublish: true })), ['used-for-step-unbound:error:u']);
  assert.deepEqual(ruleIds(checkDesign(design([input()]), { usedFor: 'step', atPublish: true })), []);
  // Muting works like any rule, and every used-for rule is listed for the Checks panel.
  assert.deepEqual(ruleIds(checkDesign(unbound, { usedFor: 'step', atPublish: true, disabled: ['used-for-step-unbound'] })), []);
  for (const id of ['used-for-widget-inputs', 'used-for-field-shape', 'used-for-step-unbound', 'used-for-step-empty']) assert.ok(rules.some(rule => rule.id === id && rule.category === 'Pega binding'), id);
  // Built-in templates and sections on the canvas path (inferred, not at publish): no new errors.
  for (const template of templates) {
    const built = createDesign(template.id);
    const errors = checkDesign(built, { usedFor: usedForOf(built, 'x', []).usedFor }).filter(issue => issue.rule.startsWith('used-for') && issue.severity === 'error');
    assert.deepEqual(errors, [], template.id);
  }
  // At publish (Publish to Pega), the starting form templates have fields without properties: they publish unbound
  // and the check says so until the person binds them (here or in App Studio) or ticks Publish anyway.
  const publishErrors: Record<string, number> = {};
  for (const template of templates) {
    const built = createDesign(template.id);
    const count = checkDesign(built, { usedFor: usedForOf(built, 'x', []).usedFor, atPublish: true }).filter(issue => issue.rule === 'used-for-step-unbound').length;
    if (count) publishErrors[template.id] = count;
  }
  assert.deepEqual(publishErrors, { application: 8, wizard: 4 });
  const sample = checkDesign(createDesign('application'), { usedFor: 'step', atPublish: true }).find(issue => issue.rule === 'used-for-step-unbound')!;
  assert.match(sample.message, /is published bound to \.FullName \(from its label\): if the case type has no such property, Pega refuses the whole Submit/);
  assert.match(sample.fix, /App Studio/);
  for (const section of sections) {
    const built = design([section.build()]);
    const errors = checkDesign(built, { usedFor: usedForOf(built, 'x', []).usedFor }).filter(issue => issue.rule.startsWith('used-for') && issue.severity === 'error');
    assert.deepEqual(errors, [], section.id);
  }
});

test('a widget table with more than 3 columns or a board warns about the 368 px Utilities panel', async () => {
  const { createNode, createDesign } = await import('./studio.ts');
  const base = createDesign('blank');
  const make = (children: ReturnType<typeof createNode>[]) => ({ ...base, root: { ...base.root, kind: 'column' as const, children } });
  const wide = { ...createNode('datatable'), id: 't4', detail: 'Recipe,Cuisine,Meal,Rating\nSoup,Italian,Open,5' };
  const narrow = { ...createNode('datatable'), id: 't3', detail: 'Recipe,Cuisine,Meal\nSoup,Italian,Open' };
  const width = (design: ReturnType<typeof make>, usedFor: 'widget' | 'step') => checkDesign(design, { usedFor }).filter(issue => issue.rule === 'used-for-widget-width').map(issue => issue.nodeId);
  assert.deepEqual(width(make([wide, narrow]), 'widget'), ['t4']);
  assert.match(checkDesign(make([wide]), { usedFor: 'widget' }).find(issue => issue.rule === 'used-for-widget-width')!.message, /368 px: this table has 4 columns/);
  assert.deepEqual(width(make([{ ...createNode('kanban'), id: 'k' }]), 'widget'), ['k']);
  assert.deepEqual(width(make([wide]), 'step'), [], 'only widgets');
  const bound = { ...wide, detail: '', source: { dataPage: 'D_RecipeList', parameters: '{}', fields: ['A', 'B', 'C'], labels: [], limit: 5, aggregate: 'count' } } as never as ReturnType<typeof createNode>;
  assert.deepEqual(width(make([bound]), 'widget'), [], 'a bound table counts its bound columns');
});

test('on an app page, case tags and an upload area without a property are not flagged as unsaved inputs', async () => {
  const { createNode, createDesign } = await import('./studio.ts');
  const base = createDesign('blank');
  const tags = { ...createNode('tags'), id: 'tags', property: '' };
  const bound = { ...createNode('tags'), id: 'bound', property: 'Labels' };
  const design = { ...base, root: { ...base.root, kind: 'column' as const, children: [tags, bound] } };
  const ids = (usedFor: 'page' | 'widget') => checkDesign(design, { usedFor }).filter(issue => issue.rule === 'used-for-widget-inputs').map(issue => issue.nodeId);
  assert.deepEqual(ids('page'), ['bound']);
  assert.deepEqual(ids('widget'), ['tags', 'bound'], 'a widget published into Pega has no case tags of its own');
});

test('a design going into Pega with a font Pega does not ship is flagged and fixed to the nearest Pega font', async () => {
  const { createDesign } = await import('./studio.ts');
  const { normalizeStyle } = await import('./style.ts');
  const base = createDesign('blank');
  const design = { ...base, theme: { ...base.theme, style: { ...normalizeStyle(base.theme.style), font: 'geist' as const } } };
  const issue = checkDesign(design, { usedFor: 'step' }).find(item => item.rule === 'pega-font')!;
  assert.match(issue.message, /Geist, which Pega does not ship/);
  assert.equal(normalizeStyle(issue.autofix!.apply(design).theme.style).font, 'inter');
  assert.equal(checkDesign(design, { usedFor: 'page' }).some(item => item.rule === 'pega-font'), false, 'an app page is not in Pega');
});

test('Pega form patterns: three columns, tall inputs side by side', () => {
  const three = withNodes(n('row', { id: 'r3', columns: 3 }, [n('input', { id: 'a', text: 'First name', property: 'A' }), n('input', { id: 'b', text: 'Last name', property: 'B' }), n('input', { id: 'c', text: 'City', property: 'C' })]));
  assert.equal(only(three, 'three-columns').length, 1);
  assert.equal(only(clean(), 'three-columns').length, 0);
  const fixed = applyAllAutofixes(three, checkDesign(three).filter(issue => issue.rule === 'three-columns'));
  assert.equal(findNode(fixed.root, 'r3')?.columns, 2);
  const tall = withNodes(n('row', { id: 'rt', columns: 2 }, [n('textarea', { id: 't', text: 'Notes', property: 'Notes' }), n('input', { id: 'i', text: 'Title', property: 'Title' })]));
  assert.deepEqual(only(tall, 'side-by-side-tall').map(issue => issue.nodeId), ['t']);
  const alone = withNodes(n('row', { id: 'ra', columns: 2 }, [n('textarea', { id: 't2', text: 'Notes', property: 'Notes' })]));
  assert.equal(only(alone, 'side-by-side-tall').length, 0);
});

test('Pega text guidelines: labels name the field; field help is not a tooltip', () => {
  const design = withNodes(n('input', { id: 'e', text: 'Enter your date of birth', property: 'Dob' }), n('input', { id: 'ok', text: 'Selected plan', property: 'Plan' }), n('input', { id: 'tip', text: 'Reference', property: 'Ref', interaction: { tooltip: 'The number on your letter' } as StudioNode['interaction'] }));
  assert.deepEqual(only(design, 'label-instruction').map(issue => issue.nodeId), ['e']);
  assert.deepEqual(only(design, 'tooltip-help').map(issue => issue.nodeId), ['tip']);
  const fixed = applyAllAutofixes(design, checkDesign(design).filter(issue => issue.rule === 'tooltip-help'));
  const node = findNode(fixed.root, 'tip')!;
  assert.equal(node.info, 'The number on your letter');
  assert.ok(!node.interaction?.tooltip);
  valid(fixed);
});

test('Pega writing and layout rules: info with safe fixes; tabs over seven and nested tabs warn; switches in step forms', () => {
  const design = createDesign('blank');
  const heading = { ...createNode('heading'), text: 'Upload Recipe Photos & Notes' };
  const field = { ...createNode('input'), text: 'Select a Country', property: 'Country' };
  const tabs = { ...createNode('tabs'), detail: Array.from({ length: 8 }, (_, index) => `Tab ${index + 1} | Body`).join('\n') };
  const toggle = { ...createNode('switch'), text: 'Instructions confirmed', property: 'InstructionsConfirmed' };
  design.root.children = [heading, field, tabs, toggle];
  const issues = checkDesign(design, { usedFor: 'step' });
  const of = (rule: string) => issues.filter(issue => issue.rule === rule);
  assert.equal(of('writing-ampersand')[0].severity, 'info');
  assert.equal(of('writing-title-case')[0].nodeId, heading.id);
  assert.equal(of('writing-filler')[0].nodeId, field.id);
  assert.equal(of('tabs-count')[0].severity, 'warning');
  assert.equal(of('switch-in-form')[0].nodeId, toggle.id);
  const fixed = applyAllAutofixes(design, issues);
  const byId = (id: string) => flatten(fixed.root).find(node => node.id === id)!;
  assert.equal(byId(heading.id).text, 'Upload recipe photos and notes');
  assert.equal(byId(toggle.id).kind, 'checkbox');
  // RC-44 and PDF keep their capitals.
  const ids = { ...createNode('heading'), text: 'Open Case RC-44 As PDF Now' };
  design.root.children = [ids];
  const sentence = applyAllAutofixes(design, checkDesign(design));
  assert.equal(flatten(sentence.root)[1].text, 'Open case RC-44 as PDF now');
  // Outside a step form a switch is fine.
  design.root.children = [toggle];
  assert.equal(checkDesign(design, { usedFor: 'widget' }).filter(issue => issue.rule === 'switch-in-form').length, 0);
});

test('a step form on a free canvas gets a gentle suggestion to convert it to a grid (undoable autofix)', () => {
  const canvas = n('free', { id: 'canvas', name: 'Page', height: 900 }, [
    n('heading', { id: 'title', text: 'Your details', x: 0, y: 0, w: 400, height: 40 }),
    n('input', { id: 'first', text: 'First name', property: 'FirstName', x: 0, y: 80, w: 300 }),
    n('input', { id: 'last', text: 'Last name', property: 'LastName', x: 340, y: 80, w: 300 }),
  ]);
  const design: Design = { ...createDesign('blank'), root: canvas };
  const grid = (usedFor?: Design['usedFor']) => only(design, 'used-for-step-grid', usedFor ? { usedFor } : {});
  // Only for a step form.
  assert.equal(grid('step').length, 1);
  assert.equal(grid('step')[0].severity, 'info');
  assert.equal(grid('step')[0].nodeId, 'canvas');
  assert.match(grid('step')[0].message, /grid \(1–3 columns\)/);
  for (const usedFor of ['widget', 'field', 'page'] as const) assert.equal(grid(usedFor).length, 0, usedFor);
  assert.equal(grid().length, 0);
  // Not for a flow layout or an empty canvas.
  assert.equal(only(clean(), 'used-for-step-grid', { usedFor: 'step' }).length, 0);
  assert.equal(only(createDesign('blank'), 'used-for-step-grid', { usedFor: 'step' }).length, 0);
  // The generic free-canvas warning gives way to it on a step form, so the canvas is not reported twice.
  assert.equal(only(design, 'free-layout-fields', { usedFor: 'step' }).length, 0);
  assert.equal(only(design, 'free-layout-fields').length, 1);
  // One click converts it: every component kept, the two names side by side become two columns.
  const issue = grid('step')[0];
  assert.equal(issue.autofix?.label, 'Convert to a grid');
  const next = issue.autofix!.apply(design);
  valid(next);
  assert.equal(next.root.kind, 'column');
  assert.deepEqual(next.root.children.map(node => node.kind === 'row' ? `${node.columns}:${node.children.map(child => child.id).join(',')}` : node.id), ['title', '2:first,last']);
  assert.equal(only(next, 'used-for-step-grid', { usedFor: 'step' }).length, 0);
  assert.equal(issue.autofix!.apply(next), next, 'applying again is harmless');
});

test('{.Property} placeholders not in the connected app are reported; known ones, page members and no connection are quiet', () => {
  const design = clean([n('heading', { id: 'hi', text: 'Welcome {.CustomerName} from {.Customer.Town}' }), n('text', { id: 'ok', text: 'Hi {.FullName}', detail: '' })]);
  const unknown = (known?: string[]) => checkDesign(design, { knownProperties: known }).filter(issue => issue.rule === 'unknown-placeholder');
  assert.deepEqual(unknown(), []); // not connected: nothing to compare with
  const found = unknown(['FullName', 'Customer.Name']);
  assert.equal(found.length, 2);
  assert.ok(found.every(issue => issue.nodeId === 'hi'));
  assert.match(found[0].message, /^\{\.CustomerName\} is not among/);
  assert.equal(found[0].severity, 'warning');
  // Customer.Town: its page (known through Customer.Name) is known, but Pega does not list every property inside pages.
  assert.match(found[1].message, /^\{\.Customer\.Town\}: the page is known/);
  assert.equal(found[1].severity, 'info');
  assert.deepEqual(unknown(['fullname', 'customername', 'Customer.Town']), []); // any case
});

test('a table bound to a page list is not reported as static sample data', () => {
  const sample = (props: Partial<StudioNode>) => checkDesign(clean([n('datatable', { id: 't', text: 'Ingredients', ...props })])).filter(issue => issue.rule === 'sample-data');
  assert.equal(sample({}).length, 1);
  assert.deepEqual(sample({ property: 'Ingredients' }), []);
});

test('a layout set to one Pega group with non-field parts is reported (Pega\'s Group holds fields only)', () => {
  const mixed = n('card', { id: 'g', name: 'Cooking', options: { pegaGroup: true } }, [n('heading', { id: 'h2', text: 'Hi' }), n('input', { id: 'i', text: 'Notes', property: 'Notes' })]);
  const fine = n('card', { id: 'g2', name: 'Fine', options: { pegaGroup: true } }, [n('input', { id: 'i2', text: 'Cuisine', property: 'Cuisine' })]);
  const issues = checkDesign(clean([mixed, fine])).filter(issue => issue.rule === 'pega-group-mixed');
  assert.deepEqual(issues.map(issue => issue.nodeId), ['g']);
});

test('conditions as Pega evaluates them: top to bottom, no "=" in values, none on lists', () => {
  const filled = (property: string) => ({ match: 'all' as const, when: [{ property, op: 'filled' as const }] });
  const design = clean([
    n('input', { id: 'a', text: 'Level', property: 'Level', rules: { visible: filled('Later') } }),
    n('input', { id: 'later', text: 'Later', property: 'Later' }),
    n('input', { id: 'self', text: 'Self', property: 'Self', rules: { required: filled('Self') } }),
    n('multiselect', { id: 'tags', text: 'Tags', property: 'Tags' }),
    n('input', { id: 'eq', text: 'Eq', property: 'Eq', rules: { visible: { match: 'all', when: [{ property: 'Level', op: 'is', value: 'a=b' }] } } }),
    n('input', { id: 'onlist', text: 'On list', property: 'OnList', rules: { visible: filled('Tags') } }),
    n('input', { id: 'fine', text: 'Fine', property: 'Fine', rules: { visible: { match: 'all', when: [{ property: 'Level', op: 'is', value: 'a==b' }] } } }),
  ]);
  const by = (rule: string) => checkDesign(design).filter(issue => issue.rule === rule).map(issue => issue.nodeId);
  assert.deepEqual(by('rule-reads-below'), ['a', 'self']);
  assert.deepEqual(by('rule-value-equals'), ['eq'], '"==" is not rewritten by Pega');
  assert.deepEqual(by('rule-on-list'), ['onlist']);
});

test('PG3: a condition none of the fixed choices can meet is flagged; data-page choices and reachable ones are not', () => {
  const when = (property: string, op: string, value?: string) => ({ match: 'all' as const, when: [{ property, op: op as 'gt', value }] });
  const design = clean([
    n('select', { id: 'size', text: 'Size', property: 'Size', detail: 'Small\nLarge' }),
    n('radio', { id: 'level', text: 'Level', property: 'Level', detail: 'Low|1\nHigh|5' }),
    n('select', { id: 'pages', text: 'From a data page', property: 'Paged', detail: 'A\nB', options: { dataPageName: 'D_Things' } }),
    n('input', { id: 'gt', text: 'Gt', property: 'Gt', rules: { visible: when('Size', 'gt', '5') } }),
    n('input', { id: 'label', text: 'Label', property: 'Lb', rules: { required: when('Level', 'is', 'High') } }),
    n('input', { id: 'ok1', text: 'Ok1', property: 'Ok1', rules: { visible: when('Level', 'gte', '3') } }),
    n('input', { id: 'ok2', text: 'Ok2', property: 'Ok2', rules: { visible: when('Size', 'is', 'Large') } }),
    n('input', { id: 'ok3', text: 'Ok3', property: 'Ok3', rules: { visible: when('Size', 'empty') } }),
    n('input', { id: 'ok4', text: 'Ok4', property: 'Ok4', rules: { visible: when('Size', 'isNot', 'Large') } }),
    n('input', { id: 'ok5', text: 'Ok5', property: 'Ok5', rules: { visible: when('Paged', 'gt', '5') } }), // the data page's records decide
    n('select', { id: 'shape', text: 'Shape', property: 'Shape', detail: 'Round' }),
    n('radio', { id: 'shape2', text: 'Shape again', property: 'Shape', detail: 'Square' }),
    n('input', { id: 'ok6', text: 'Ok6', property: 'Ok6', rules: { visible: when('Shape', 'is', 'Square') } }), // a second field's choices count
    n('input', { id: 'ok6b', text: 'Ok6b', property: 'Ok6b', rules: { visible: when('Shape', 'is', 'Round') } }), // and the first's
    n('select', { id: 'colour', text: 'Colour', property: 'Colour', detail: 'Red' }),
    n('input', { id: 'colourFree', text: 'Colour typed', property: 'Colour' }),
    n('input', { id: 'ok7', text: 'Ok7', property: 'Ok7', rules: { visible: when('Colour', 'is', 'Blue') } }), // a free field can type it
    n('togglegroup', { id: 'speed', text: 'Speed', property: 'Speed', detail: 'Slow\nFast' }),
    n('input', { id: 'anyGroup', text: 'Any', property: 'Any', rules: { warn: { match: 'any', when: [{ property: 'Speed', op: 'is', value: 'Fast' }, { property: 'Speed', op: 'checked' }] } } }),
  ]);
  const found = checkDesign(design).filter(issue => issue.rule === 'rule-never-holds');
  assert.deepEqual(found.map(issue => issue.nodeId), ['gt', 'label', 'anyGroup']);
  assert.match(found[0].message, /"\.Size is more than 5" is never true for the choices listed here \(Small, Large\)/);
  assert.match(found[0].fix ?? '', /changes what is saved in Pega/);
  assert.match(found[1].message, /"\.Level is High"/);
  assert.match(found[1].fix ?? '', /stored choice values exactly/);
  assert.match(found[2].message, /"\.Speed is checked"/, 'the dead part of an "any" group is named, not the whole condition');
  assert.match(found[2].fix ?? '', /operator that fits/);
});

test('PG2: length or pattern checks on a checkbox, switch, date or list are flagged; on text they are not', () => {
  const check = { check: { minLength: 2 } }, pattern = { check: { pattern: '[0-9]+' } };
  const design = clean([
    n('checkbox', { id: 'cb', text: 'Agree', property: 'Agree', rules: check }),
    n('switch', { id: 'sw', text: 'On', property: 'On', rules: pattern }),
    n('date', { id: 'dt', text: 'When', property: 'When', rules: { check: { maxLength: 4 } } }),
    n('multiselect', { id: 'ms', text: 'Tags', property: 'Tags', detail: 'A\nB', rules: pattern }),
    n('input', { id: 'txt', text: 'Code', property: 'Code', rules: pattern }),
    n('checkbox', { id: 'none', text: 'Plain', property: 'Plain', rules: { check: { message: 'x' } } }),
    n('date', { id: 'dtp', text: 'Year', property: 'Year', rules: { check: { pattern: '2026-.*' } } }), // a pattern on the ISO text works
    n('checkboxgroup', { id: 'cg', text: 'Extras', property: 'Extras', detail: 'A\nB', rules: check }),
    n('tags', { id: 'tg', text: 'Labels', property: 'Labels', rules: pattern }),
    n('select', { id: 'sel', text: 'Pick', property: 'Pick', detail: 'A\nB', rules: pattern }),
  ]);
  const found = checkDesign(design).filter(issue => issue.rule === 'check-not-text');
  assert.deepEqual(found.map(issue => issue.nodeId), ['cb', 'sw', 'dt', 'ms', 'cg', 'tg']);
  assert.match(found[0].message, /can block Submit/);
  assert.match(found[2].message, /always passes or always fails/);
  assert.match(found[2].fix ?? '', /Remove the length check/);
  assert.match(found[3].message, /one joined text/);
});

test('a number with thousands separators in a condition is flagged (P5: 1,000 compares as text in Pega)', async () => {
  const { checkDesign } = await import('./guidelines.ts');
  const { createDesign, createNode } = await import('./studio.ts');
  const at = (id: string, value: string) => ({ ...createNode('input'), id, text: id, property: id, rules: { visible: { match: 'all' as const, when: [{ property: 'Amount', op: 'gte' as const, value }] } } });
  const amount = { ...createNode('input'), id: 'amount', text: 'Amount', property: 'Amount' };
  const design = { ...createDesign('blank'), root: { ...createNode('column'), children: [amount, at('Comma', '1,000'), at('Dot', '1.000'), at('Space', '12 500'), at('Plain', '1000'), at('Decimal', '1.5'), at('Big', '1,250,000.50'), at('Word', 'Gold')] } };
  const issues = checkDesign(design as never).filter(issue => issue.rule === 'rule-value-separator');
  assert.deepEqual(issues.map(issue => issue.nodeId), ['Comma', 'Dot', 'Space', 'Big']);
  assert.match(issues[0].fix ?? '', /e\.g\. 1000/);
});

test('P7: with "Pega fields", required when / read-only when / value checks on Pega\'s fields wait for Set up in Pega', async () => {
  const { pegaFieldRulesNote } = await import('./guidelines.ts');
  const when = { match: 'all' as const, when: [{ property: 'Decision', op: 'is' as const, value: 'No' }] };
  const design = clean([
    n('input', { id: 'reason', text: 'Reason', property: 'Reason', rules: { required: when, check: { maxLength: 200 } } }),
    n('textarea', { id: 'notes', text: 'Notes', property: 'Notes', rules: { readOnly: when } }),
    n('input', { id: 'shown', text: 'Shown only', property: 'Shown', rules: { visible: when, check: { message: 'only a message' } } }),
  ]);
  const found = (mode?: 'pega' | 'editable') => checkDesign(design, mode ? { fieldsMode: mode } : {}).filter(issue => issue.rule === 'pega-field-rules-setup');
  assert.deepEqual(found().map(issue => issue.nodeId), ['reason', 'notes'], '"shown when" is applied by the template; a message alone is no check');
  assert.match(found()[0].message, /"required when" and value checks.*nothing in Pega until Set up in Pega/);
  assert.equal(found()[0].severity, 'info');
  assert.deepEqual(found('editable'), [], 'the template applies them itself');
  assert.match(pegaFieldRulesNote(design), /Reason \("required when" and value checks\), Notes \("read-only when"\) do nothing in Pega until you run Set up in Pega/);
  // Pilot P-5: at publish one line names every field instead of one line per field.
  const atPublish = checkDesign(design, { atPublish: true }).filter(issue => issue.rule === 'pega-field-rules-setup');
  assert.equal(atPublish.length, 1);
  assert.equal(atPublish[0].severity, 'warning');
  assert.match(atPublish[0].message, /^2 fields have rules Pega does not apply yet: “Reason” \("required when" and value checks\), “Notes” \("read-only when"\)\./);
  // Export as DX component for a selection keeps the line when any of its fields is selected (review 2026-12-12).
  const { dxIssueList } = await import('./publish-kinds.ts');
  assert.deepEqual(atPublish[0].nodeIds, ['reason', 'notes']);
  assert.equal(dxIssueList(design, ['notes'], atPublish).length, 1, 'only the second field selected');
  assert.equal(dxIssueList(design, ['shown'], atPublish).length, 0, 'a field without waiting rules');
  assert.equal(pegaFieldRulesNote(clean()), '');
});

test('a When rule on a part that is not a field warns unless a field of the design uses the same When rule', () => {
  const heading = { ...createNode('heading'), rules: { pega: { visible: '@W IsAdvanced' } } };
  const field = { ...createNode('input'), property: 'Notes' };
  const design = createDesign('blank');
  design.root.children = [heading, field];
  assert.equal(only(design, 'when-rule-unsent').length, 1);
  design.root.children = [heading, { ...field, rules: { pega: { required: '@W IsAdvanced' } } }];
  assert.equal(only(design, 'when-rule-unsent').length, 0);
});

test('property-length: a ranking or tags bound to a property Pega limits is flagged; other parts and unknown limits are not', () => {
  const ranking = { ...createNode('ranking'), name: 'Order', property: 'ValidationNotes' };
  const tags = { ...createNode('tags'), name: 'Tags', property: 'Labels' };
  const input = { ...createNode('input'), name: 'Notes', text: 'Notes', property: 'ValidationNotes' };
  const design: Design = { ...createDesign('blank'), root: { ...createNode('column'), children: [ranking, tags, input] } };
  const found = checkDesign(design, { propertyLengths: { ValidationNotes: 256, Labels: 100 } }).filter(issue => issue.rule === 'property-length');
  assert.deepEqual(found.map(issue => issue.nodeId).sort(), [ranking.id, tags.id].sort());
  assert.match(found.find(issue => issue.nodeId === ranking.id)!.message, /\.ValidationNotes, and Pega keeps at most 256 characters there/);
  assert.equal(checkDesign(design, {}).some(issue => issue.rule === 'property-length'), false, 'not connected: nothing to compare with');
  assert.equal(checkDesign(design, { propertyLengths: { Other: 10 } }).some(issue => issue.rule === 'property-length'), false);
});

test('messages name a layout by its name, not by the unused "Add your supporting text here." default', () => {
  const card = n('card', { id: 'rec', name: 'Selected recipe', record: { dataPage: 'D_Recipe', mode: 'single', parameters: '{"pyGUID":"@P .Recipe.pyGUID"}', limit: 10, sample: '{"RecipeName":"Bean soup"}' } }, [n('text', { id: 't', text: '{.RecipeName}' })]);
  const found = checkDesign(withNodes(card)).filter(issue => issue.rule === 'record-behaviour');
  assert.equal(found.length, 1);
  assert.match(found[0].message, /^“Selected recipe” shows one record/);
  assert.doesNotMatch(found[0].message, /Add your supporting text/);
});

test('a When rule on a field is noted on Pega 25.1 only, with a switch to the built condition when there is one', () => {
  const field = { ...createNode('input'), text: 'Notes', property: 'Notes', rules: { visible: { match: 'all' as const, when: [{ property: 'Advanced', op: 'is' as const, value: 'true' }] }, pega: { visible: '@W IsAdvanced', required: '@W IsUrgent' } } };
  const design = { ...createDesign('blank'), root: { ...createNode('column'), children: [field] } } as ReturnType<typeof createDesign>;
  const on = (pegaPatch?: string) => checkDesign(design, { pegaPatch }).filter(issue => issue.rule === 'when-rule-25');
  assert.equal(on('26.1.1').length, 0);
  assert.equal(on(undefined).length, 0);
  const [note] = on('25.1.5');
  assert.equal(note.severity, 'info');
  assert.match(note.message, /shown when IsAdvanced, required when IsUrgent/);
  const fixed = note.autofix!.apply(design);
  assert.deepEqual((fixed.root.children[0].rules as { pega?: object }).pega, { required: '@W IsUrgent' });
});

test('a rule reading a property two page levels deep gets a note (Condition Builder cannot show it); one level does not', () => {
  const rule = (property: string) => ({ visible: { match: 'all' as const, when: [{ property, op: 'is' as const, value: 'Beans' }] } });
  const deep = { ...createNode('textarea'), text: 'Notes', property: 'ValidationNotes', rules: rule('CookingDetails.MainIngredient.IngredientName') };
  const shallow = { ...createNode('input'), text: 'Title', property: 'RecipeTitle', rules: rule('Recipe.CuisineType') };
  const design = { ...createDesign('blank'), root: { ...createNode('column'), children: [deep, shallow] } } as ReturnType<typeof createDesign>;
  const notes = checkDesign(design).filter(issue => issue.rule === 'condition-nested');
  assert.deepEqual(notes.map(issue => issue.nodeId), [deep.id]);
  assert.equal(notes[0].severity, 'info');
  assert.match(notes[0].message, /\.CookingDetails\.MainIngredient\.IngredientName, two or more page levels deep/);
});

test('review A6: retired pagination and promoted filters convert to the table\'s own Rows per page / Filter boxes in one click', async () => {
  const { defaultSource } = await import('./data-source.ts');
  const design = createDesign('blank');
  const table = { ...createNode('datatable'), name: 'Recipes' };
  table.source = { ...defaultSource('datatable'), dataPage: 'D_RecipeList', fields: ['pyID', 'Cuisine', 'pyStatusWork'], labels: ['Recipe', 'Cuisine', 'Status'] };
  const pager = createNode('pagination');
  const chips = { ...createNode('filters'), detail: 'Status: Open\nCuisine\nCreated' };
  design.root.children.push(chips, table, pager);
  const issueOf = (current: typeof design, id: string) => checkDesign(current, { atPublish: true }).find(issue => issue.rule === 'picture-in-pega' && issue.nodeId === id);
  const paging = issueOf(design, pager.id)!;
  assert.equal(paging.autofix?.label, 'Page Recipes instead (Rows per page 10)');
  const paged = paging.autofix!.apply(design);
  assert.equal(findNode(paged.root, table.id)!.source!.pageSize, 10);
  assert.ok(!findNode(paged.root, pager.id), 'the pagination part is gone');
  assert.doesNotThrow(() => parseDesign(JSON.parse(JSON.stringify(paged))), 'the result is a valid design');
  const filtering = issueOf(paged, chips.id)!;
  assert.equal(filtering.autofix?.label, 'Filter boxes on Recipes instead (Cuisine, pyStatusWork)');
  const filtered = filtering.autofix!.apply(paged);
  assert.deepEqual(findNode(filtered.root, table.id)!.source!.filters, ['Cuisine', 'pyStatusWork']);
  assert.ok(!findNode(filtered.root, chips.id));
  assert.doesNotThrow(() => parseDesign(JSON.parse(JSON.stringify(filtered))));
  // Stale: applied again after the part is gone, nothing changes.
  assert.equal(filtering.autofix!.apply(filtered), filtered);
  // No bound table or list: the fix only removes the retired part, and says so.
  const alone = createDesign('blank');
  const lonely = createNode('pagination');
  alone.root.children.push(lonely);
  const removal = issueOf(alone, lonely.id)!;
  assert.match(removal.autofix!.label, /^Remove the pagination \(no bound table or list to page\)$/);
  assert.ok(!findNode(removal.autofix!.apply(alone).root, lonely.id));
  // The app menu in a step form: removed (Pega's portal has its own navigation); in an app page it stays as it is.
  const step = createDesign('blank');
  const menu = createNode('appnav');
  step.root.children.push(menu);
  const fixOf = (usedFor: 'step' | 'page') => checkDesign(step, { atPublish: true, usedFor }).find(issue => issue.rule === 'picture-in-pega' && issue.nodeId === menu.id)?.autofix;
  assert.match(fixOf('step')!.label, /Remove the app menu/);
  assert.equal(fixOf('page'), undefined);
});

test('review A1: Checks says where a part\'s rules apply when not every target applies them; Pega-field rules waiting for Set up warn at publish', () => {
  const design = createDesign('blank');
  const decision = { ...createNode('select'), text: 'Decision', property: 'Decision', detail: 'Approved\nRejected' };
  const reason = { ...createNode('input'), text: 'Reason', property: 'Reason', rules: { required: { match: 'all' as const, when: [{ property: 'Decision', op: 'is' as const, value: 'Rejected' }] }, pega: { visible: '@W IsAdvanced' } } };
  const note = { ...createNode('text'), text: 'Only for big orders', rules: { visible: { match: 'all' as const, when: [{ property: 'OrderTotal', op: 'gt' as const, value: '1000' }] } } };
  const plain = { ...createNode('input'), text: 'Name', property: 'Name' };
  design.root.children.push(decision, reason, note, plain);
  const issues = checkDesign(design);
  const line = (id: string) => issues.find(issue => issue.rule === 'rule-targets' && issue.nodeId === id);
  const reasonLine = line(reason.id)!;
  assert.equal(reasonLine.severity, 'info');
  assert.match(reasonLine.message, /When rule IsAdvanced: applied in Run in Pega, the published form and the app on a Pega backend[\s\S]*not in the canvas Preview or the Constellation preview/);
  assert.match(reasonLine.message, /"required when": applied in the canvas Preview, .* in the published form only after Set up in Pega writes it/);
  assert.match(reasonLine.message, /does not re-check it while you type/);
  assert.match(line(note.id)!.message, /Reads \.OrderTotal, which no field here fills: .* never changes in the canvas Preview/);
  assert.equal(line(plain.id), undefined, 'no rules: no line');
  assert.equal(line(decision.id), undefined);
  // Fields drawn by the template apply their own rules: only the When rule gap stays.
  const drawn = checkDesign(design, { fieldsMode: 'editable' }).find(issue => issue.rule === 'rule-targets' && issue.nodeId === reason.id)!;
  assert.doesNotMatch(drawn.message, /Set up in Pega writes/);
  assert.match(drawn.message, /When rule IsAdvanced/);
  // Rules on a Pega field that wait for Set up: information while designing, a warning when publishing.
  const waiting = (atPublish: boolean) => checkDesign(design, { atPublish }).find(issue => issue.rule === 'pega-field-rules-setup' && issue.nodeId === reason.id)!.severity;
  assert.equal(waiting(false), 'info');
  assert.equal(waiting(true), 'warning');
});

test('C1: filters or search on a data page Pega cannot query are reported (connected only)', async () => {
  const { defaultSource } = await import('./data-source.ts');
  const table = (dataPage: string, filters?: string[]) => n('datatable', { id: 't', text: 'Recipes', source: { ...defaultSource('datatable'), dataPage, fields: ['RecipeTitle'], ...(filters ? { filters } : {}) } });
  const pages = [{ id: 'D_Open', structure: 'List', parameters: [], queryable: true }, { id: 'D_Closed', structure: 'List', parameters: [], queryable: false }];
  const found = (node: StudioNode, connected = true) => checkDesign(clean([node]), connected ? { dataPages: pages } : {}).filter(issue => issue.rule === 'data-binding' && /cannot be queried/.test(issue.title));
  assert.equal(found(table('D_Closed', ['DifficultyLevel'])).length, 1);
  assert.match(found(table('D_Closed', ['DifficultyLevel']))[0].fix ?? '', /Allow querying/);
  assert.deepEqual(found(table('D_Open', ['DifficultyLevel'])), [], 'queryable');
  assert.deepEqual(found(table('D_Closed')), [], 'no filters');
  assert.deepEqual(found(table('D_Closed', ['DifficultyLevel']), false), [], 'not connected: nothing to compare with');
});

test('C11: a fixed-shape pattern check on a connected \'26 server suggests Pega\'s Input Format (info) and the check without separators', async () => {
  const { fixedShapePattern } = await import('./guidelines.ts');
  assert.ok(fixedShapePattern('^\\d{3}-\\d{4}$'));
  assert.ok(fixedShapePattern('^[A-Z]{2} \\d{2}$'));
  assert.ok(!fixedShapePattern('^\\d+$'), 'no fixed length');
  assert.ok(!fixedShapePattern('^[a-z]+@[a-z]+$'), 'not a fixed shape');
  assert.ok(!fixedShapePattern('^\\d{6}$'), 'no separator to insert');
  const field = n('input', { id: 'p', text: 'Phone', property: 'Phone', rules: { check: { pattern: '^\\d{3}-\\d{4}$' } } } as Partial<StudioNode>);
  const found = (patch?: string) => checkDesign(clean([field]), patch ? { pegaPatch: patch } : {}).filter(issue => issue.rule === 'input-format');
  assert.equal(found('26.1.1').length, 1);
  assert.equal(found('26.1.1')[0].severity, 'info');
  assert.deepEqual(found('25.1.3'), [], 'not before 26');
  assert.deepEqual(found(), [], 'not connected');
  // Live 2026-12-21 (RC-34007): Pega saves the value without the separators, so the note asks for the check without them;
  // Pega's create-rule refuses Rule-UI-Format, so the fix is App Studio only (no Set up tick).
  assert.match(found('26.1.1')[0].message, /saved AB123\): Pega saves the value without the separators, so if you add the format, change this check to \^\\d\{3\}\\d\{4\}\$/);
  assert.match(found('26.1.1')[0].fix ?? '', /^App Studio → Data model → Phone .*pattern 000\{-\}0000/);
  assert.doesNotMatch(found('26.1.1')[0].fix ?? '', /Set up/);
  const wide = n('input', { id: 'w', text: 'Code', property: 'Code', rules: { check: { pattern: '^[A-Za-z]{2}-\\d{2}$' } } } as Partial<StudioNode>);
  const [manual] = checkDesign(clean([wide]), { pegaPatch: '26.1.1' }).filter(issue => issue.rule === 'input-format');
  assert.match(manual.fix ?? '', /^App Studio → Data model → Code/, 'no exact Pega pattern: only the manual route');
  assert.doesNotMatch(manual.fix ?? '', /Set up/);
});

test('C11b: inputFormatOf writes a fixed-shape check in Pega\'s Input Format syntax exactly, or refuses', async () => {
  const { inputFormatOf } = await import('./guidelines.ts');
  // Pega: 0 digit, a lowercase, A uppercase, { } fixed text (live probe 2026-12-21 saved "AA{-}000").
  assert.equal(inputFormatOf('^[A-Z]{2}-\\d{3}$'), 'AA{-}000');
  assert.equal(inputFormatOf('^\\d{3}-\\d{4}$'), '000{-}0000');
  assert.equal(inputFormatOf('\\d{3}-\\d{4}'), '000{-}0000', 'anchors optional: the check anchors the pattern itself');
  assert.equal(inputFormatOf('^[0-9]{2}/[0-9]{2}/[0-9]{4}$'), '00{/}00{/}0000');
  assert.equal(inputFormatOf('^[a-z]{3}\\.\\d{1}$'), 'aaa{.}0');
  assert.equal(inputFormatOf('^\\(\\d{3}\\)\\d{3}-\\d{4}$'), '{(}000{)}000{-}0000', 'single separators, leading too');
  assert.equal(inputFormatOf('^\\(\\d{3}\\) \\d{3}-\\d{4}$'), '', 'two separators in a row: one {…} of several characters is not proven live, refused');
  assert.equal(inputFormatOf('^[A-Z]{2} \\d{2}$'), 'AA{ }00');
  assert.equal(inputFormatOf('^\\d{2}\\ \\d{2}$'), '00{ }00', 'an escaped space');
  assert.equal(inputFormatOf('^\\d{03}-\\d{1}$'), '000{-}0', 'a count with a leading zero');
  assert.equal(inputFormatOf('^\\d{2}-$'), '00{-}', 'trailing fixed text');
  // Refused: not a fixed shape, no exact Pega mark, zero length, too long, anything else.
  for (const pattern of ['', '^\\d+$', '^\\d{6}$', '^[a-z]+@[a-z]+$', '^[A-Za-z]{2}-\\d{3}$', '^\\d{0}-\\d{3}$', '^\\d{3,4}-\\d{2}$', '^\\w{3}-\\d{2}$',
    '^.{3}-\\d{2}$', '^\\d{3}.\\d{2}$', '^\\d{3}-\\d{2}|x$', '^\\d{3}-(\\d{2})?$', '^\\d{3}-\\d{2}{2}$', '^\\d{300}-\\d{2}$', '^\\d{2}-\\d{251}-$', '^\\d{255}-\\d{1}$', '^\\d{2}--\\d{2}$', '^\\d{99999999999999999999}-\\d{2}$', '^[A-Z]{2}_\\d{2}$', '^[A-Z0-9]{2}-\\d{2}$'])
    assert.equal(inputFormatOf(pattern), '', pattern);
  // Every result uses only Pega's marks: 0 / a / A and single fixed separators in { }.
  for (const pattern of ['^[A-Z]{2}-\\d{3}$', '^\\(\\d{3}\\)\\d{3}-\\d{4}$', '^[a-z]{3}\\.\\d{1}$']) assert.match(inputFormatOf(pattern), /^(?:[0aA]|\{[-/.() ]\})+$/);
  // Exactly 256 characters is the most (the bound is checked after the trailing fixed text too).
  assert.equal(inputFormatOf('^\\d{2}-\\d{248}-$').length, 256);
});

test('C11: withoutSeparators drops the fixed separators the Input Format adds, never a dash inside [...]', async () => {
  const { withoutSeparators } = await import('./guidelines.ts');
  assert.equal(withoutSeparators('^[A-Z]{2}-\\d{3}$'), '^[A-Z]{2}\\d{3}$');
  assert.equal(withoutSeparators('^[0-9]{2}/[0-9]{2}/[0-9]{4}$'), '^[0-9]{2}[0-9]{2}[0-9]{4}$');
  assert.equal(withoutSeparators('^\\(\\d{3}\\)\\d{3}-\\d{4}$'), '^\\d{3}\\d{3}\\d{4}$');
  assert.equal(withoutSeparators('^[a-z]{3}\\.\\d{1}$'), '^[a-z]{3}\\d{1}$');
  assert.equal(withoutSeparators('^[A-Z]{2} \\d{2}$'), '^[A-Z]{2}\\d{2}$');
  assert.equal(withoutSeparators('^\\d{2}\\-\\d{2}\\/\\d{2}\\ \\d{2}$'), '^\\d{2}\\d{2}\\d{2}\\d{2}$', 'escaped separators');
});

test('a screen that opens in a modal: a Confirmation part is reported (Pega closes a case action with a toast), with a fix that removes it', async () => {
  const { withOpensIn } = await import('./studio.ts');
  const page = withNodes(n('confirmation', { id: 'done', name: 'Confirmation' }));
  assert.equal(only(page, 'modal-confirmation').length, 0);
  const modal = withOpensIn(page, 'modal');
  const [issue] = only(modal, 'modal-confirmation');
  assert.equal(issue.severity, 'warning');
  assert.equal(issue.nodeId, 'done');
  assert.match(issue.message, /opens in a modal.*short success message/);
  const fixed = fix(modal, 'modal-confirmation');
  assert.equal(findNode(fixed.root, 'done'), undefined);
  assert.equal(fixed.opensIn, 'modal');
  // Used as something other than a step form: the setting is ignored (one note, no modal checks).
  assert.deepEqual(rulesOf(checkDesign(modal, { usedFor: 'widget' })).filter(rule => rule.startsWith('modal-')), ['modal-not-step']);
  assert.deepEqual(rulesOf(checkDesign(modal, { usedFor: 'step' })).filter(rule => rule.startsWith('modal-')), ['modal-confirmation']);
});

test('When rule on Pega 25.1 in a screen that opens in a modal: a warning that names the modal, not an "if"', async () => {
  const { withOpensIn } = await import('./studio.ts');
  const field = { ...createNode('input'), text: 'Notes', property: 'Notes', rules: { pega: { visible: '@W IsAdvanced' } } };
  const design = withOpensIn({ ...createDesign('blank'), root: { ...createNode('column'), children: [field] } } as Design, 'modal');
  const [note] = checkDesign(design, { pegaPatch: '25.1.5' }).filter(issue => issue.rule === 'when-rule-25');
  assert.equal(note.severity, 'warning');
  assert.match(note.message, /this screen opens in a modal/);
  assert.doesNotMatch(note.fix, /^If /);
  assert.equal(checkDesign(design, { pegaPatch: '26.1.1' }).filter(issue => issue.rule === 'when-rule-25').length, 0);
});

test('warn only (item 5): a warning without a message must be fixed; below Pega \'25 it gets a note', () => {
  const warn = { match: 'all' as const, when: [{ property: 'Notes', op: 'is' as const, value: 'warn' }] };
  const withField = (rules: StudioNode['rules']) => ({ ...createDesign('blank'), root: { ...createNode('column'), children: [{ ...createNode('input'), text: 'Notes', property: 'Notes', rules }] } }) as ReturnType<typeof createDesign>;
  const found = (design: Design, rule: string, pegaPatch?: string) => checkDesign(design, { pegaPatch }).filter(issue => issue.rule === rule);
  const [missing] = found(withField({ warn }), 'warn-message');
  assert.equal(missing.severity, 'error');
  assert.equal(found(withField({ pega: { warn: '@W IsOdd' } }), 'warn-message').length, 1);
  assert.equal(found(withField({ warn, warnMessage: 'Check these notes' }), 'warn-message').length, 0);
  const complete = withField({ warn, warnMessage: 'Check these notes' });
  assert.equal(found(complete, 'warn-pega-25', '24.2.1').length, 1);
  assert.equal(found(complete, 'warn-pega-25', '8.8.3').length, 1);
  assert.equal(found(complete, 'warn-pega-25', '25.1.5').length, 0);
  assert.equal(found(complete, 'warn-pega-25').length, 0);
  assert.ok(rules.some(rule => rule.id === 'warn-message') && rules.some(rule => rule.id === 'warn-pega-25'));
  // A warning on the field's own value is Pega's intended use (live probe 2026-12-07: ".ValidationNotes == 'warn'" on
  // Validation notes); "shown when" on its own value still gets both notes.
  assert.equal(found(complete, 'field-rules').length, 0, 'no "rule on its own value" note for a warning');
  assert.equal(found(complete, 'rule-reads-below').length, 0, 'no "reads a field below" note for a warning on itself');
  const hides = withField({ visible: warn });
  assert.equal(found(hides, 'field-rules').length, 1);
  assert.equal(found(hides, 'rule-reads-below').length, 1);
});

test("Pega's way for a value in a label, and hiding is not access control (forum review 2026-12-07, Pega docs)", () => {
  const design = createDesign('blank');
  const field = { ...createNode('input'), text: 'Notes for {.RecipeTitle}', property: 'Notes' };
  const button = { ...createNode('button'), text: 'Delete', rules: { visible: { match: 'all' as const, when: [{ property: 'Status', op: 'is' as const, value: 'Open' }] } } };
  design.root.children = [field, button];
  const rules = (mode: 'pega' | 'editable') => checkDesign(design, { fieldsMode: mode }).map(issue => issue.rule);
  assert.ok(rules('pega').includes('label-dynamic-text'));
  assert.ok(!rules('editable').includes('label-dynamic-text'), 'the template draws its own label: it fills the value');
  assert.ok(rules('pega').includes('hide-not-security'));
});

test('a rule on the signed-in person (OperatorID) is the exported app\'s: Checks say so, no "no field fills it", Set up leaves it out', async () => {
  const { withoutOperatorRules } = await import('./pega-setup.ts');
  const { pegaRulesOf } = await import('./rules.ts');
  const managers = { match: 'all' as const, when: [{ property: 'OperatorID.pyAccessGroup', op: 'is' as const, value: 'MotorClaims:ClaimsManager' }] };
  const blank = createDesign('blank');
  const design = { ...blank, root: { ...blank.root, children: [
    n('metric', { id: 'payouts', text: 'Payouts', rules: { visible: managers } }),
    n('input', { id: 'note', text: 'Note', options: { ...createNode('input').options, property: 'Note' }, rules: { visible: { match: 'any', when: [{ property: 'OperatorID.pyAccessGroup', op: 'is', value: 'G' }, { property: 'Note', op: 'empty' }] } } }),
  ] } } as Design;
  const issues = checkDesign(design);
  const operator = issues.filter(issue => issue.rule === 'operator-rule-app-only');
  assert.deepEqual(operator.map(issue => issue.nodeId).sort(), ['note', 'payouts']);
  assert.match(operator.find(issue => issue.nodeId === 'payouts')!.message, /in Pega \(published template, Run in Pega, Set up\) that rule is left out, so the part is shown to everyone there/);
  assert.ok(!issues.some(issue => issue.rule === 'field-rules' && /OperatorID/.test(issue.message)), 'not a field to fill');
  assert.ok(rules.some(rule => rule.id === 'operator-rule-app-only'));
  // What Pega gets: a condition that reads the signed-in person left out WHOLE (never cut down to its other clauses).
  const pega = withoutOperatorRules(design);
  assert.equal(findNode(pega.root, 'payouts')!.rules, undefined);
  assert.equal(findNode(pega.root, 'note')!.rules, undefined);
  assert.deepEqual(findNode(design.root, 'payouts')!.rules, { visible: managers }, 'the design itself is unchanged');
  assert.deepEqual(pegaRulesOf({ visible: { match: 'all', when: [{ match: 'any', when: [{ property: 'OperatorID.pyWorkGroup', op: 'is', value: 'W' }] }, { property: 'A', op: 'filled' }] }, check: { min: 1 } }), { check: { min: 1 } }, 'a condition with an OperatorID group goes whole; other rules stay');
  // The published template and Run in Pega get the same (studio-export classicDesign).
  const { classicDesign } = await import('./studio-export.ts');
  assert.equal(findNode(classicDesign(design).root, 'payouts')!.rules, undefined);
  assert.equal(checkDesign({ ...blank, root: { ...blank.root, children: [n('metric', { id: 'm', text: 'M', rules: { visible: { match: 'all', when: [{ property: 'Status', op: 'is', value: 'x' }] } } })] } } as Design).some(issue => issue.rule === 'operator-rule-app-only'), false);
});

test('property-length: rich text or a text area on a short text property (forum t/14405), not on a long one', () => {
  const design = withNodes(n('richtext', { id: 'rt', text: 'Notes', property: 'Notes' }), n('textarea', { id: 'ta', text: 'Reason', property: 'Reason' }), n('textarea', { id: 'long', text: 'Story', property: 'Story' }));
  const found = checkDesign(design, { propertyLengths: { Notes: 256, Reason: 100, Story: 10000 } }).filter(issue => issue.rule === 'property-length');
  assert.deepEqual(found.map(issue => issue.nodeId).sort(), ['rt', 'ta']);
  assert.match(found.find(issue => issue.nodeId === 'rt')!.message, /HTML.*\.Notes.*256 characters/);
  assert.equal(checkDesign(design).some(issue => issue.rule === 'property-length'), false, 'no lengths known: no warning');
});

test('row-case-key: a table opening cases from a data page without a key column (forum t/14505)', () => {
  const table = (source: Record<string, unknown>) => withNodes(n('datatable', { id: 't', text: 'Claims', source: { dataPage: 'D_Claims', fields: ['pyID', 'pyLabel'], labels: ['ID', 'Claim'], parameters: '', ...source } as StudioNode['source'] }));
  assert.equal(only(table({ action: 'open' }), 'row-case-key').length, 1);
  assert.equal(only(table({ action: 'action', actionName: 'pyUpdateCaseDetails' }), 'row-case-key').length, 1);
  assert.equal(only(table({ action: 'open', actionField: 'CaseKey' }), 'row-case-key').length, 0, 'a named key column');
  assert.equal(only(table({ action: 'open', fields: ['.pzInsKey', 'pyLabel'] }), 'row-case-key').length, 0, 'pzInsKey among the columns');
  assert.equal(only(table({ action: 'none' }), 'row-case-key').length, 0);
  assert.equal(only(table({ action: 'link', actionField: 'Url' }), 'row-case-key').length, 0, 'links open addresses, not cases');
});

test('row-case-key covers every part whose items open cases; rich text warns on any known limit', () => {
  const list = withNodes(n('list', { id: 'l', text: 'Claims', source: { dataPage: 'D_Claims', fields: ['pyLabel', 'pyID'], labels: [], parameters: '', action: 'open' } as unknown as StudioNode['source'] }));
  assert.equal(only(list, 'row-case-key').length, 1);
  const rich = withNodes(n('richtext', { id: 'rt', text: 'Notes', property: 'Notes' }), n('textarea', { id: 'ta', text: 'Reason', property: 'Reason' }));
  assert.deepEqual(checkDesign(rich, { propertyLengths: { Notes: 1000, Reason: 1000 } }).filter(issue => issue.rule === 'property-length').map(issue => issue.nodeId), ['rt']);
});
