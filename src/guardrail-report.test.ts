import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guardrailReport, howPublished, partKinds, pegaFieldSwap, reportMarkdown, reportSummary, swapsByVersion } from './guardrail-report.ts';
import { createFlow, updateStep } from './flow.ts';
import { createDesign, createNode } from './studio.ts';
import type { PublishRecord } from './publish-kinds.ts';

const record = (designId: string, over: Partial<PublishRecord> = {}): PublishRecord => ({ designId, kind: 'form', designName: `Design ${designId}`, whole: true, selection: [], bindings: [], at: 1, ruleset: 'CustomConstellation', rulesetVersion: '01-01-01', ...over });

test('guardrail report (community research R1): per case type, the custom parts with Pega\'s way, usage when read', () => {
  const claim = createDesign('blank');
  const signature = createNode('signature');
  const select = createNode('select');
  claim.root = { ...claim.root, children: [createNode('heading'), select, signature] };
  const widget = createDesign('blank');
  const stepper = createNode('stepper');
  const picked = createNode('input');
  widget.root = { ...widget.root, children: [stepper, picked] };
  let flow = createFlow('Motor Claim', 'MyOrg-MotorClaims-Work-MotorClaim');
  flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'claim' });
  const designs: Record<string, typeof claim> = { claim, widget };
  const records = {
    Studio_Forms_Claim: record('claim', { fieldsMode: 'pega' }),
    // A DX export of one part only: the stepper, not the input beside it.
    Studio_Widgets_Steps: record('widget', { kind: 'widget', whole: false, selection: [stepper.id] }),
    Studio_Fields_Gone: record('gone', { kind: 'field', library: { name: 'Formfetti_Fields', version: '1.0.0' } }),
  };
  const report = guardrailReport({ records, design: id => designs[id] ?? null, flows: [flow] });
  const row = (key: string) => report.rows.find(entry => entry.key === key)!;
  assert.equal(row('Studio_Forms_Claim').caseType, 'MyOrg-MotorClaims-Work-MotorClaim');
  // Pega fields mode: the select is Pega's own field; the signature is drawn by the component, with Pega's way named.
  assert.deepEqual(row('Studio_Forms_Claim').custom.map(part => part.kind), ['heading', 'signature']);
  assert.match(row('Studio_Forms_Claim').custom[1].pegaWay, /Paragraph property shown as a signature/);
  assert.equal(row('Studio_Forms_Claim').pega, 1);
  // Drawn by the template (no fieldsMode on the record): the select is the component's own too.
  assert.deepEqual(guardrailReport({ records: { K: record('claim') }, design: id => designs[id] ?? null, flows: [] }).rows[0].custom.map(part => part.kind), ['heading', 'select', 'signature']);
  assert.deepEqual(row('Studio_Widgets_Steps').custom.map(part => part.kind), ['stepper'], 'only the exported selection counts');
  assert.equal(row('Studio_Widgets_Steps').caseType, '');
  assert.equal(row('Studio_Fields_Gone').designMissing, true);
  assert.equal(howPublished(records.Studio_Fields_Gone), 'Field, in the component library Formfetti_Fields 1.0.0');
  assert.equal(howPublished(records.Studio_Forms_Claim), "Form template, Pega's fields in its regions, standalone");
  assert.deepEqual(report.caseTypes, ['MyOrg-MotorClaims-Work-MotorClaim', ''], 'case types first, the rest last');
  assert.equal(report.usageRead, false);
  assert.match(reportSummary(report), /^3 custom component rules published from this browser\. Check usage in Pega/);
  const markdown = reportMarkdown(report, new Date('2026-12-27T12:00:00Z'));
  assert.match(markdown, /on 2026-12-27/);
  assert.match(markdown, /## MyOrg-MotorClaims-Work-MotorClaim/);
  assert.match(markdown, /## Not part of a case type in this browser/);
  assert.match(markdown, /\| Studio_Fields_Gone \| Design gone \| Field, in the component library Formfetti_Fields 1\.0\.0 \| CustomConstellation 01-01-01 \| Not checked \| Design not in this browser \| 0 \|/);
  assert.match(markdown, /- \*\*Signature\*\* \(for example .* in Studio_Forms_Claim\): on 26\.1\.2 and later, a Paragraph property shown as a signature\./);
  assert.match(markdown, /\| Studio_Forms_Claim \| .* \| Not checked \| Heading, Signature \| 1 \|/);
  assert.equal(partKinds([{ name: 'A', kind: 'row', pegaWay: '' }, { name: 'B', kind: 'row', pegaWay: '' }, { name: 'C', kind: 'nosuchkind', pegaWay: '' }]), 'Columns (2), nosuchkind');
  assert.match(markdown, /does not read them/);

  // With usage read: counts views; a name with a pipe or a line break cannot break the table.
  const used = guardrailReport({ records: { ...records, Studio_Forms_Claim: { ...records.Studio_Forms_Claim, designName: 'Claim | v2\nnew' } }, design: id => designs[id] ?? null, flows: [flow], usage: {
    Studio_Forms_Claim: [{ view: 'ReportIncident', className: 'MyOrg-MotorClaims-Work-MotorClaim', ruleType: 'Rule-UI-View', ruleSet: 'MotorClaims', ruleSetVersion: '01-01-01', as: 'template' } as never, { view: 'Review', className: 'MyOrg-MotorClaims-Work-MotorClaim', ruleType: 'Rule-UI-View', ruleSet: 'MotorClaims', ruleSetVersion: '01-01-01', as: 'template' } as never],
    Studio_Widgets_Steps: [{ view: 'Review', className: 'MyOrg-MotorClaims-Work-MotorClaim', ruleType: 'Rule-UI-View', ruleSet: 'MotorClaims', ruleSetVersion: '01-01-01', as: 'template' } as never], Studio_Fields_Gone: [],
  } });
  assert.equal(used.usageRead, true);
  assert.equal(used.usedComponents, 2);
  assert.equal(used.uses, 2, 'Review shows two components: one view');
  assert.match(reportSummary(used), /3 custom component rules published from this browser; 2 used in 2 views\./);
  const table = reportMarkdown(used);
  assert.match(table, /\| Claim \\\| v2 new \|/);
  assert.match(table, /ReportIncident · MyOrg-MotorClaims-Work-MotorClaim; Review · MyOrg-MotorClaims-Work-MotorClaim/);
  // Usage read for some keys only is not "read".
  assert.equal(guardrailReport({ records, design: () => null, flows: [], usage: { Studio_Forms_Claim: [] } }).usageRead, false);
  // Names from a design or a teammate cannot add links or headings outside the table.
  const sneaky = createDesign('blank');
  sneaky.root = { ...sneaky.root, children: [{ ...createNode('signature'), name: '[click](https://evil.example)' }] };
  const escaped = reportMarkdown(guardrailReport({ records: { K: record('s') }, design: () => sneaky, flows: [] }));
  assert.doesNotMatch(escaped, /(?<!\\)\[click/);
  assert.match(escaped, /\\\[click\\\]\(\\<address\\>/);
  // Table cells and the case-type heading too (round 2).
  const cells = reportMarkdown(guardrailReport({ records: { K: { ...record('s'), designName: '[Claim](//evil.example) <img src=x>' } as never }, design: () => null, flows: [], usage: { K: [{ view: '[v](//e.example)', className: 'C', ruleType: 'Rule-UI-View', ruleSet: 'R', ruleSetVersion: '01', as: 'template' } as never] } }));
  assert.doesNotMatch(cells, /(?<!\\)\[(Claim|v)\]|(?<!\\)<img/);
  // The connected server's host, passed at download, is hidden in every cell.
  const hosted = reportMarkdown(guardrailReport({ records: { K: { ...record('s'), designName: 'Copied from pega-dev.acme.se' } as never }, design: () => null, flows: [] }), new Date(), ['pega-dev.acme.se']);
  assert.doesNotMatch(hosted, /pega-dev/);
  // Every cell and the case-type heading are escaped (round 7: key, how, ruleset, parts, case type).
  const every = reportMarkdown({ rows: [{ key: '[k]', design: '[d]', how: '[h]', ruleset: '[r]', caseType: '[t]', custom: [], pega: 0, designMissing: true, changedSince: false } as never], caseTypes: ['[t]'], usageRead: false, forServer: false, elsewhere: 0, unplaced: [], usedComponents: 0, uses: 0 } as never);
  for (const field of ['k', 'd', 'h', 'r', 't']) assert.ok(every.includes(`\\[${field}\\]`) && !every.includes(` [${field}]`), field);
  // A design saved after the publish: today's parts, said so.
  const later = guardrailReport({ records: { K: record('s') }, design: () => sneaky, flows: [], savedAt: () => 5 });
  assert.equal(later.rows[0].changedSince, true);
  assert.match(reportMarkdown(later), /Signature \(design changed since this publish: today's parts\)/);
  assert.equal(guardrailReport({ records: { K: record('s') }, design: () => sneaky, flows: [], savedAt: () => 1 }).rows[0].changedSince, false);
});

test('guardrail report: what the connected version has built in now, and what comes with an upgrade', () => {
  const design = createDesign('blank');
  design.root = { ...design.root, children: [createNode('heading'), createNode('signature'), createNode('badge')] };
  const report = guardrailReport({ records: { K1: record('d', { fieldsMode: 'pega' }), K2: record('d', { fieldsMode: 'pega' }) }, design: () => design, flows: [] });
  const kinds = (patch?: string) => { const { now, later } = swapsByVersion(report, patch); return [now.map(swap => swap.kind), later.map(swap => swap.kind)]; };
  assert.deepEqual(kinds('26.1.2'), [['badge', 'signature'], []]);
  assert.deepEqual(kinds('26.1.1'), [['badge'], ['signature']]);
  assert.deepEqual(kinds('25.1.5'), [[], ['badge', 'signature']]);
  assert.deepEqual(kinds(), [[], ['badge', 'signature']]);
  const at = new Date('2026-12-28T12:00:00Z');
  const middle = reportMarkdown(report, at, [], '26.1.1');
  assert.match(middle, /Compared with the version the connected Pega reports, Infinity 26\.1\.1\./);
  assert.match(middle, /### Built in on Infinity 26\.1\.1: worth a look\n\n- \*\*[^*]+\*\*: a field displayed as a Badge[^\n]* In K1, K2\./);
  assert.match(middle, /### After an upgrade: keep the custom part until then\n\n- \*\*Signature\*\*, from Infinity 26\.1\.2: a Paragraph/);
  assert.match(reportMarkdown(report, at), /version of your Pega is not known/);
  // Only parts every version covers: no section.
  const plain = createDesign('blank');
  plain.root = { ...plain.root, children: [createNode('heading')] };
  assert.doesNotMatch(reportMarkdown(guardrailReport({ records: { K: record('p') }, design: () => plain, flows: [] }), at, [], '26.1.2'), /newer Pega versions/);
});

test('use Pega\'s own fields: only what really becomes Pega\'s, only on the release the window opens on', () => {
  const design = createDesign('blank');
  const [name, unbound, sign] = [createNode('input'), createNode('input'), createNode('signature')];
  name.name = 'Policy number'; name.property = 'PolicyNumber'; unbound.property = '';
  design.root = { ...design.root, children: [createNode('heading'), name, unbound, sign] };
  const swap = (over: Partial<PublishRecord> = {}, key = 'Studio_Forms_A', others: Record<string, PublishRecord> = {}) => pegaFieldSwap(design, key, { [key]: record('d', over), ...others });
  assert.deepEqual(swap(), ['Policy number'], 'no property, the heading and the signature: not counted');
  assert.deepEqual(swap({ fieldsMode: 'pega' }), []);
  assert.deepEqual(swap({ fieldsMode: 'snapshot' }), []);
  assert.deepEqual(swap({ kind: 'widget' }), []);
  assert.deepEqual(swap({ whole: false, selection: [name.id] }), []);
  assert.deepEqual(swap({}, 'Studio_Flows_Step'), [], 'a step is published from its case type');
  assert.deepEqual(swap({}, 'Studio_Forms_A', { Studio_Forms_AV2: record('d', { at: 2, fieldsMode: 'pega' }) }), [], 'an older release');
  assert.deepEqual(swap({}, 'Studio_Forms_A', { Studio_Forms_B: record('other', { at: 2 }) }), ['Policy number'], 'another design does not count');
  const text = (over: Partial<PublishRecord>) => reportMarkdown(guardrailReport({ records: { Studio_Forms_A: record('d', over) }, design: () => design, flows: [] }));
  assert.match(text({}), /## Fields Pega can draw itself[\s\S]*run Set up in Pega on each view[\s\S]*Use Pega's own fields\.[\s\S]*: 1 field\./);
  assert.doesNotMatch(text({ fieldsMode: 'pega' }), /Fields Pega can draw itself/);
});
