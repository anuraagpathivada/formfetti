import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sections } from './sections.ts';
import { createDesign, flatten, insertNode, parseDesign } from './studio.ts';
import { checkDesign } from './guidelines.ts';
import { resolveTheme } from './themes.ts';

test('every gallery section inserts into a design that validates and passes the Pega checks without errors', () => {
  assert.equal(new Set(sections.map(section => section.id)).size, sections.length);
  for (const section of sections) {
    const design = createDesign('blank');
    const built = section.build();
    const again = section.build();
    assert.notEqual(built.id, again.id, `${section.id}: fresh ids on every insert`);
    const root = insertNode(design.root, design.root.id, built);
    const parsed = parseDesign(JSON.parse(JSON.stringify({ ...design, root })));
    assert.ok(flatten(parsed.root).length > 1, section.id);
    const errors = checkDesign(parsed, { colors: resolveTheme(parsed.theme) }).filter(issue => issue.severity === 'error');
    assert.deepEqual(errors.map(issue => `${issue.rule}: ${issue.message}`), [], section.id);
  }
});

import { blockContextFor } from './sections.ts';
import { pegaDateType, pegaInputType } from './flow.ts';

const catalog = {
  properties: [
    { id: 'ClaimAmount', label: 'Claim amount', type: 'Decimal', caseTypes: ['Motor Claim'], caseTypeIds: ['MyOrg-Claims-Work-MotorClaim'], options: [], description: '', forms: { 'myorg-claims-work-motorclaim': { type: 'Decimal', kind: 'input', readOnly: false } } },
    { id: 'IncidentDate', label: 'Incident date', type: 'Date', caseTypes: ['Motor Claim'], caseTypeIds: ['MyOrg-Claims-Work-MotorClaim'], options: [], description: '', forms: { 'myorg-claims-work-motorclaim': { type: 'Date', kind: 'date', readOnly: false } } },
    { id: 'Severity', label: 'Severity', type: 'Text', caseTypes: ['Motor Claim'], caseTypeIds: ['MyOrg-Claims-Work-MotorClaim'], options: ['Low', 'High'], description: '', forms: { 'myorg-claims-work-motorclaim': { type: 'Text', kind: 'select', readOnly: false, options: ['Low', 'High'] } } },
    { id: 'Vehicles', label: 'Vehicles', type: 'Page List', caseTypes: ['Motor Claim'], caseTypeIds: ['MyOrg-Claims-Work-MotorClaim'], options: [], description: '', forms: { 'myorg-claims-work-motorclaim': { type: 'Page List', kind: 'region', readOnly: false } } },
    { id: 'Region', label: 'Region', type: 'Picklist', caseTypes: ['Motor Claim'], caseTypeIds: ['MyOrg-Claims-Work-MotorClaim'], options: [], description: '', forms: { 'myorg-claims-work-motorclaim': { type: 'Picklist', kind: 'select', readOnly: false } } },
    { id: 'ReportedAt', label: 'Reported at', type: 'Date Time', caseTypes: ['Motor Claim'], caseTypeIds: ['MyOrg-Claims-Work-MotorClaim'], options: [], description: '', forms: { 'myorg-claims-work-motorclaim': { type: 'Date Time', kind: 'date', readOnly: false } } },
    { id: 'RiskScore', label: 'Risk score', type: 'Integer', caseTypes: ['Motor Claim'], caseTypeIds: ['MyOrg-Claims-Work-MotorClaim'], options: [], description: '', forms: { 'myorg-claims-work-motorclaim': { type: 'Integer', kind: 'input', readOnly: true } } },
    { id: 'SeenInList', label: 'Seen in a list', type: 'Text', caseTypes: ['Motor Claim'], caseTypeIds: ['MyOrg-Claims-Work-MotorClaim'], options: [], description: '' },
    { id: 'pyLabel', label: 'Label', type: 'Text', caseTypes: ['Motor Claim'], caseTypeIds: ['MyOrg-Claims-Work-MotorClaim'], options: [], description: '' },
    { id: 'Driver.Name', label: 'Driver', type: 'Text', caseTypes: ['Motor Claim'], caseTypeIds: ['MyOrg-Claims-Work-MotorClaim'], options: [], description: '' },
    { id: 'Other', label: 'Other', type: 'Text', caseTypes: ['Other'], caseTypeIds: ['MyOrg-Claims-Work-Other'], options: [], description: '' },
  ],
  dataPages: [{ id: 'D_MotorClaimList', label: 'Motor claims', className: 'MyOrg-Claims-Work-MotorClaim', structure: 'List', queryable: true, parameters: [], fields: ['pyID', 'pyStatusWork', 'ClaimAmount', 'pxUpdateDateTime'] }],
} as unknown as Parameters<typeof blockContextFor>[1] & { dataPages: { fields: string[] }[]; properties: { id: string }[] };
const flow = { name: 'Motor Claim', caseTypeID: 'MyOrg-Claims-Work-MotorClaim', stages: [{ name: 'Report' }, { name: 'Assess' }, { name: 'Settle' }] };

test('Pega-aware blocks: filled only from the catalogue, never an invented property or data page; still valid designs', () => {
  const context = blockContextFor(flow, catalog)!;
  assert.deepEqual(context.fields.map(field => field.property), ['ClaimAmount', 'IncidentDate', 'Severity', 'Region', 'ReportedAt', 'RiskScore', 'SeenInList'], 'own single-value properties only: no py*, no embedded, no Page List, no other case type');
  assert.equal(context.listPage?.id, 'D_MotorClaimList');
  assert.equal(blockContextFor(undefined, catalog), undefined);
  assert.equal(blockContextFor({ ...flow, caseTypeID: 'MyOrg-Claims-Work-Unknown' }, catalog), undefined, 'nothing known: samples stay');
  const known = new Set([...catalog.properties.map(item => item.id), ...catalog.dataPages[0].fields]);
  const pages = new Set(['D_MotorClaimList', 'D_pyMyWorkList', 'D_pyWorkHistory']);
  const worklist = new Set(['pxRefObjectInsName']);
  const history = new Set(['pyMessageKey', 'pxTimeCreated']);
  for (const section of sections) {
    const built = section.build(context);
    for (const item of flatten(built)) {
      if (item.property && section.pegaAware?.(context)) assert.ok(known.has(item.property), `${section.id}: ${item.property} comes from the catalogue`);
      if (item.source) {
        assert.ok(pages.has(item.source.dataPage), `${section.id}: data page ${item.source.dataPage}`);
        const allowed = item.source.dataPage === 'D_pyMyWorkList' ? worklist : item.source.dataPage === 'D_pyWorkHistory' ? history : known;
        for (const field of item.source.fields) assert.ok(allowed.has(field), `${section.id}: field ${field} of ${item.source.dataPage}`);
      }
    }
    const design = createDesign('blank');
    const parsed = parseDesign(JSON.parse(JSON.stringify({ ...design, root: insertNode(design.root, design.root.id, built) })));
    const errors = checkDesign(parsed, { colors: resolveTheme(parsed.theme) }).filter(issue => issue.severity === 'error');
    assert.deepEqual(errors.map(issue => `${issue.rule}: ${issue.message}`), [], `${section.id} with a case type`);
  }
  const details = flatten(sections.find(section => section.id === 'form-section')!.build(context));
  const bound = details.filter(item => item.property);
  assert.deepEqual(bound.map(item => `${item.kind}:${item.property}`), ['input:ClaimAmount', 'date:IncidentDate', 'select:Severity', 'input:Region', 'date:ReportedAt'], 'form fields only: no read-only, no list-only, no Page List');
  assert.equal(bound.find(item => item.property === 'Region')!.detail, '', 'a picklist without Pega values keeps no sample choices');
  assert.equal(bound.find(item => item.property === 'Severity')!.detail, 'Low\nHigh');
  assert.equal(bound.find(item => item.property === 'ClaimAmount')!.options.type, pegaInputType('Decimal'), 'numbers keep the Pega type');
  assert.equal(bound.find(item => item.property === 'ReportedAt')!.options.type, pegaDateType('Date Time'), 'Date Time stays a date and time');
  const home = blockContextFor(flow, catalog, false)!;
  const activity = flatten(sections.find(section => section.id === 'activity')!.build(home));
  assert.ok(!activity.find(item => item.kind === 'timeline')!.source, 'no open case on a home page: the history is not bound');
  assert.ok(!sections.find(section => section.id === 'activity')!.pegaAware!(home) && !sections.find(section => section.id === 'case-header')!.pegaAware!(home), 'and not tagged From');
  const report = flatten(sections.find(section => section.id === 'report')!.build(context));
  assert.deepEqual(report.find(item => item.kind === 'chart')?.source?.fields, ['pyID', 'ClaimAmount'], 'chart: one bar per case from a numeric property the list carries');
  assert.ok(flatten(sections.find(section => section.id === 'onboarding')!.build(context)).some(item => item.kind === 'stepper' && item.detail === 'Report\nAssess\nSettle'));
});

test('the From tag promises only what the case type gave: no fields, no filled Details form', () => {
  const listOnly = blockContextFor(flow, { properties: [], dataPages: catalog.dataPages })!;
  assert.ok(listOnly, 'a list alone is enough to fill the Report');
  const aware = sections.filter(section => section.pegaAware?.(listOnly)).map(section => section.id);
  assert.ok(aware.includes('report') && !aware.includes('form-section'), aware.join());
  const header = sections.find(section => section.id === 'case-header')!.build(listOnly);
  assert.match(flatten(header).find(item => item.kind === 'casesummary')!.text, /^Motor Claim \| MC-1001/, 'the header speaks the case type, not the loan sample');
});

test('form facts are per case type: a name that is a text field on one case type\'s form is not a field on another\'s (review 7220105)', async () => {
  const { mergeProperties } = await import('./pega-catalog.ts');
  const base = { label: 'Tags', options: [], description: '', system: false };
  const merged = mergeProperties([
    [{ ...base, id: 'Tags', type: 'Text', caseTypes: ['A'], caseTypeIds: ['ORG-Work-A'], forms: { 'org-work-a': { type: 'Text', kind: 'input', readOnly: false } } }],
    [{ ...base, id: 'Tags', type: 'Page List', caseTypes: ['B'], caseTypeIds: ['ORG-Work-B'], forms: { 'org-work-b': { type: 'Page List', kind: 'region', readOnly: false } } }],
    [{ ...base, id: 'Notes', type: 'Text', caseTypes: ['A', 'B'], caseTypeIds: ['ORG-Work-A', 'ORG-Work-B'], forms: { 'org-work-a': { type: 'Text', kind: 'textarea', readOnly: true } } }],
  ]);
  const flowOf = (id: string) => ({ name: id, caseTypeID: `ORG-Work-${id}`, stages: [] });
  const a = blockContextFor(flowOf('A'), { properties: merged, dataPages: [] })!;
  const b = blockContextFor(flowOf('B'), { properties: merged, dataPages: [] })!;
  assert.deepEqual(a.fields.filter(field => field.form).map(field => field.property), ['Tags'], 'A: Tags is on its form; Notes read-only there');
  assert.ok(!b.fields.some(field => field.property === 'Tags'), 'B: Tags is a list on B\'s form, never a text field');
  assert.ok(!b.fields.find(field => field.property === 'Notes')!.form, 'B: Notes is not on B\'s form (A\'s read-only does not decide for B either way)');
});

test('picklist values come from the open case type\'s own form, never another case type\'s (review ac1a34c)', async () => {
  const { mergeProperties } = await import('./pega-catalog.ts');
  const base = { label: 'Channel', type: 'Text', description: '', system: false };
  const merged = mergeProperties([
    [{ ...base, id: 'Channel', options: ['Web', 'Phone'], caseTypes: ['A'], caseTypeIds: ['ORG-Work-A'], forms: { 'org-work-a': { type: 'Text', kind: 'select', readOnly: false, options: ['Web', 'Phone'] } } }],
    [{ ...base, id: 'Channel', options: [], caseTypes: ['B'], caseTypeIds: ['ORG-Work-B'], forms: { 'org-work-b': { type: 'Text', kind: 'input', readOnly: false } } }],
  ]);
  const flowOf = (id: string) => ({ name: id, caseTypeID: `ORG-Work-${id}`, stages: [] });
  const fieldOf = (id: string) => blockContextFor(flowOf(id), { properties: merged, dataPages: [] })!.fields.find(field => field.property === 'Channel')!;
  assert.deepEqual(fieldOf('A').options, ['Web', 'Phone']);
  assert.deepEqual(fieldOf('B').options, [], 'B\'s form has no values: A\'s are never borrowed');
  const details = flatten(sections.find(section => section.id === 'form-section')!.build(blockContextFor(flowOf('B'), { properties: merged, dataPages: [] })!));
  const channel = details.find(item => item.property === 'Channel')!;
  assert.equal(channel.kind, 'input');
  assert.equal(channel.detail, '');
});

test('a catalogue read before form values were kept: a property of one case type keeps its values, a shared one does not', async () => {
  const one = { id: 'Severity', label: 'Severity', type: 'Text', options: ['Low', 'High'], description: '', system: false, caseTypes: ['A'], caseTypeIds: ['ORG-Work-A'], forms: { 'org-work-a': { type: 'Text', kind: 'select', readOnly: false } } };
  const shared = { ...one, id: 'Channel', label: 'Channel', options: ['Web'], caseTypes: ['A', 'B'], caseTypeIds: ['ORG-Work-A', 'ORG-Work-B'] };
  const context = blockContextFor({ name: 'A', caseTypeID: 'ORG-Work-A', stages: [] }, { properties: [one, shared], dataPages: [] } as never)!;
  assert.deepEqual(context.fields.find(field => field.property === 'Severity')!.options, ['Low', 'High']);
  assert.deepEqual(context.fields.find(field => field.property === 'Channel')!.options, [], 'shared by two case types: never borrowed');
});
