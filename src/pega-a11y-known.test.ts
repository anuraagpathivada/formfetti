import test from 'node:test';
import assert from 'node:assert/strict';
import { affects, KNOWN_A11Y_ISSUES, knownA11yIssues } from './pega-a11y-known.ts';
import { createDesign, createNode, flatten } from './studio.ts';
import { checkDesign } from './guidelines.ts';

const issue = (id: string) => KNOWN_A11Y_ISSUES.find(item => item.id === id)!;

test("versions follow Pega's statements", () => {
  assert.equal(affects(issue('empty-table'), '26.1.1'), true);
  assert.equal(affects(issue('empty-table'), '25.1.5'), false, 'not listed');
  assert.equal(affects(issue('date-focus-trap'), '25.1.2'), true);
  assert.equal(affects(issue('date-focus-trap'), '25.1.3'), false);
  assert.equal(affects(issue('date-focus-trap'), '24.2.4'), true);
  assert.equal(affects(issue('date-focus-trap'), '24.2.5'), false);
  assert.equal(affects(issue('date-focus-trap'), '26.1.0'), false);
  assert.equal(affects(issue('rich-text-toolbar'), '26.1.0'), true);
  assert.equal(affects(issue('rich-text-toolbar'), '26.1.1'), false);
  assert.equal(affects(issue('table-drag'), '26.1.1'), true);
  assert.equal(affects(issue('date-focus-trap')), false, 'not connected: fixed issues are not shown');
  assert.equal(affects(issue('empty-table')), true);
  for (const item of KNOWN_A11Y_ISSUES) assert.match(item.source, /^https:\/\/(support\.pega\.com|www\.pega\.com)\//);
});

test("only Pega's own table (a page-list table) gets the table notes; Checks show them", () => {
  const design = createDesign('blank');
  design.root.children = [{ ...createNode('datatable'), property: 'Ingredients' }, { ...createNode('datatable') }, { ...createNode('richtext') }];
  const found = knownA11yIssues(flatten(design.root), '26.1.1').map(item => item.issue.id);
  assert.deepEqual(found, ['empty-table', 'table-drag', 'table-reflow']);
  assert.deepEqual(knownA11yIssues(flatten(design.root), '26.1.0').map(item => item.issue.id), ['empty-table', 'table-drag', 'table-reflow', 'rich-text-toolbar']);
  const notes = checkDesign(design, { pegaPatch: '26.1.1' } as never).filter(item => item.rule === 'pega-a11y-known');
  assert.equal(notes.length, 3);
  assert.equal(notes[0].nodeId, design.root.children[0].id);
  assert.match(notes[0].fix ?? '', /support\.pega\.com/);
});
