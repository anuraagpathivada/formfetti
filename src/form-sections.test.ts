import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designFromFields } from './flow.ts';
import { createDesign, createNode, flatten, isContainer } from './studio.ts';
import { checkDesign } from './guidelines.ts';
import { groupIntoSections, screensOf, screenTitle, sectionTarget, splitIntoScreens } from './form-sections.ts';
import { screenFlowActionContent, screenFlowUpdate, screenSplitPlan, screenViewContent, sectionGroupsUpdate } from './pega-authoring.ts';
import type { PegaField } from './pega.ts';
import type { Design, StudioNode } from './studio.ts';

// A long step shaped like Motor Claims' Report Motor Incident as recorded: two own fields, three embedded pages, a list
// and three own fields at the end.
const field = (property: string, label: string, kind: PegaField['kind'] = 'input'): PegaField => ({ property, label, kind, required: false, options: [] });
const fields: PegaField[] = [
  field('PolicyNumber', 'Policy number'), field('ClaimType', 'Claim type', 'select'),
  field('IncidentDetails.IncidentDate', 'Incident date', 'date'), field('IncidentDetails.IncidentLocation', 'Incident location'),
  field('IncidentDetails.IncidentDescription', 'Incident description', 'textarea'), field('IncidentDetails.PoliceAttendance', 'Police attendance', 'checkbox'),
  field('IncidentDetails.PoliceReportNumber', 'Police report number'),
  field('DriverDetails.DriverName', 'Driver name'), field('DriverDetails.DriverRole', 'Driver role'), field('DriverDetails.DateOfBirth', 'Date of birth', 'date'),
  field('VehicleDetails.Make', 'Make'), field('VehicleDetails.Model', 'Model'), field('VehicleDetails.Registration', 'Registration'),
  field('DamageAssessment.DamagedVehicleAreas', 'Damaged vehicle areas'), field('DamageAssessment.DamageSeverity', 'Damage severity'),
  field('PrimaryContactPhoneNumber', 'Primary contact phone number'), field('PreferredContactEmailAddress', 'Preferred contact email address'),
  field('EstimatedLossAmount', 'Estimated loss amount'),
];
const recorded = () => designFromFields('Report Motor Incident', fields, 'Motor Claim');
const parts = (design: Design) => flatten(design.root).filter(node => !isContainer(node) && node.kind !== 'heading' && node.kind !== 'text');
const sections = (design: Design) => flatten(design.root).filter(node => node.kind === 'card' && node.options?.pegaGroup === true);

test('sections: a long step groups by its data, one collapsible Pega group per embedded page', () => {
  const before = recorded();
  assert.ok(sectionTarget(before));
  const after = groupIntoSections(before);
  assert.deepEqual(sections(after).map(card => card.text), ['Incident details', 'Driver details', 'Vehicle details', 'Damage assessment']);
  assert.ok(sections(after).every(card => card.options?.pegaGroupCollapsible === true));
  // Nothing dropped, nothing reordered.
  assert.deepEqual(parts(after).map(node => node.property), parts(before).map(node => node.property));
  // Each section holds only its page's fields.
  for (const card of sections(after)) {
    const pages = new Set(flatten(card).filter(node => node.property).map(node => node.property.split('.')[0]));
    assert.equal(pages.size, 1);
  }
});

test('sections: a full-width part gets its own row inside the section, side-by-side fields share the form columns', () => {
  const incident = sections(groupIntoSections(recorded())).find(card => card.text === 'Incident details')!;
  const rows = incident.children;
  assert.deepEqual(rows.map(row => [row.columns, row.children.map(child => child.kind).join('+')]), [
    [2, 'date+input'], [1, 'textarea'], [1, 'checkbox'], [2, 'input'],
  ]);
});

test('sections: the long-form check offers the fix, and after it no section check fires', () => {
  const before = recorded();
  const issue = checkDesign(before).find(item => item.rule === 'too-many-fields');
  assert.ok(issue?.autofix);
  assert.equal(issue.autofix.label, 'Group into sections');
  assert.match(issue.message, /Incident details, Driver details, Vehicle details, Damage assessment/);
  const after = issue.autofix.apply(before);
  assert.equal(sections(after).length, 4);
  assert.equal(checkDesign(after).find(item => item.rule === 'too-many-fields'), undefined, 'grouped: no longer a long form');
});

test('sections: a flat step (all fields on the case) is not grouped by structure', () => {
  const flat = designFromFields('Enter recipe', Array.from({ length: 18 }, (_, at) => field(`Field${at}`, `Field ${at}`)), 'Recipe');
  assert.equal(sectionTarget(flat), null);
  assert.equal(groupIntoSections(flat), flat);
  const issue = checkDesign(flat).find(item => item.rule === 'too-many-fields');
  assert.ok(issue && !issue.autofix);
});

// Set up's side: the design's sections become Pega's Groups around the step's own fields (Report Motor Incident's shape).
const motorView = () => {
  const text = (property: string) => ({ type: 'TextInput', config: { label: `@FL .${property}`, value: `@P .${property}` } });
  const embedded = (page: string, label: string) => ({ type: 'reference', config: { context: `.${page}`, displayAs: 'Form', inheritedProps: [{ prop: 'label', value: `@L ${label}` }, { prop: 'showLabel', value: true }], name: 'pyPrimaryFields', type: 'view' } });
  const meta = { type: 'View', config: { template: 'DefaultForm', NumCols: '2' }, children: [{ type: 'Region', name: 'Fields', children: [
    text('PolicyNumber'), embedded('IncidentDetails', 'Incident details'), embedded('DriverDetails', 'Driver details'), text('EstimatedLossAmount'),
  ] }] };
  return [
    `pxViewMetadata: ${JSON.stringify(JSON.stringify(meta))}`,
    `pxDependencies: ${JSON.stringify(JSON.stringify({ components: ['TextInput', 'Region', 'DefaultForm'] }))}`,
    'pyContent[1]:',
    '  - pxObjClass: Pega-UI-Content-Region',
    '    pyName: Fields',
    '    pyContent[4]:',
    '      - pxObjClass: Pega-UI-Content-Field-Text',
    '        pyComponentName: TextInput',
    '        pyFieldReference: PolicyNumber',
    '      - pxObjClass: Pega-UI-Content-Field-Data-Embedded',
    '        pyComponentName: reference',
    '        pyFieldReference: IncidentDetails',
    '        pyShowHeading: "true"',
    '      - pxObjClass: Pega-UI-Content-Field-Data-Embedded',
    '        pyComponentName: reference',
    '        pyFieldReference: DriverDetails',
    '        pyShowHeading: "true"',
    '      - pxObjClass: Pega-UI-Content-Field-Text',
    '        pyComponentName: TextInput',
    '        pyFieldReference: EstimatedLossAmount',
  ].join('\n');
};

test('sections in Pega: each section is a collapsible Pega Group around Pega\'s own field or embedded form, in Pega\'s order', () => {
  const design = groupIntoSections(recorded());
  const { update, grouped, problem } = sectionGroupsUpdate(motorView(), design, 'MyOrg-Claims-Work-Claim');
  assert.equal(problem, '');
  assert.deepEqual(grouped, ['Incident details', 'Driver details']);
  const region = JSON.parse(update!.pxViewMetadata).children[0];
  assert.deepEqual(region.children.map((child: { type: string; config: { heading?: string } }) => child.type === 'Group' ? `Group ${child.config.heading}` : child.type), ['TextInput', 'Group @L Incident details', 'Group @L Driver details', 'TextInput']);
  const incident = region.children[1];
  assert.equal(incident.config.collapsible, true);
  assert.equal(incident.children[0].config.context, '.IncidentDetails');
  assert.deepEqual(incident.children[0].config.inheritedProps.find((prop: { prop: string }) => prop.prop === 'showLabel').value, false, 'the group heading names it');
  const content = update!.pyContent[0].pyContent as Record<string, unknown>[];
  assert.deepEqual(content.map(item => item.pyComponentName), ['TextInput', 'Group', 'Group', 'TextInput']);
  assert.equal(content[1].pyCollapsible, true);
  assert.deepEqual((content[1].pyContent as Record<string, unknown>[]).map(item => [item.pyFieldReference, item.pyShowHeading]), [['IncidentDetails', 'false']]);
  assert.deepEqual(JSON.parse(update!.pxDependencies!).components, ['TextInput', 'Region', 'DefaultForm', 'Group']);
});

test('sections in Pega: a second run regroups the groups it placed, and leaves someone else\'s group alone', () => {
  const design = groupIntoSections(recorded());
  const first = sectionGroupsUpdate(motorView(), design, 'C').update!;
  // The view as Pega keeps it after the first run (TOON): the same metadata, the content list with its groups.
  const content = first.pyContent[0].pyContent as Record<string, unknown>[];
  const toon = (item: Record<string, unknown>, pad: string): string[] => Object.entries(item).flatMap(([key, value]) => Array.isArray(value)
    ? [`${pad}${key}[${value.length}]:`, ...value.flatMap(entry => { const [head, ...rest] = toon(entry as Record<string, unknown>, `${pad}    `); return [`${pad}  - ${head.trim()}`, ...rest]; })]
    : [`${pad}${key}: ${JSON.stringify(String(value))}`]);
  const after = [`pxViewMetadata: ${JSON.stringify(first.pxViewMetadata)}`, 'pyContent[1]:', '  - pxObjClass: Pega-UI-Content-Region', '    pyName: Fields', `    pyContent[${content.length}]:`,
    ...content.flatMap(item => { const [head, ...rest] = toon(item, '        '); return [`      - ${head.trim()}`, ...rest]; })].join('\n');
  const again = sectionGroupsUpdate(after, design, 'C');
  assert.equal(again.problem, '');
  const region = JSON.parse(again.update!.pxViewMetadata).children[0];
  assert.deepEqual(region.children.map((child: { type: string }) => child.type), ['TextInput', 'Group', 'Group', 'TextInput'], 'regrouped, not nested');
  assert.equal(region.children[1].children[0].type, 'reference');
});

test('sections in Pega: a legacy group headed by the default card text is found and regrouped under the card name (T0-11)', () => {
  const design = groupIntoSections(recorded());
  const makeLegacy = (node: StudioNode): StudioNode => ({ ...node, ...(node.kind === 'card' && node.options?.pegaGroup && node.name === 'Incident details' ? { text: 'Add your supporting text here.' } : {}), children: node.children.map(makeLegacy) });
  const legacy = { ...design, root: { ...design.root, children: design.root.children.map(makeLegacy) } };
  const first = sectionGroupsUpdate(motorView(), design, 'C').update!;
  const content = first.pyContent[0].pyContent as Record<string, unknown>[];
  const toon = (item: Record<string, unknown>, pad: string): string[] => Object.entries(item).flatMap(([key, value]) => Array.isArray(value)
    ? [`${pad}${key}[${value.length}]:`, ...value.flatMap(entry => { const [head, ...rest] = toon(entry as Record<string, unknown>, `${pad}    `); return [`${pad}  - ${head.trim()}`, ...rest]; })]
    : [`${pad}${key}: ${JSON.stringify(String(value))}`]);
  const legacyMeta = first.pxViewMetadata.replace('@L Incident details', '@L Add your supporting text here.');
  assert.notEqual(legacyMeta, first.pxViewMetadata);
  const after = [`pxViewMetadata: ${JSON.stringify(legacyMeta)}`, 'pyContent[1]:', '  - pxObjClass: Pega-UI-Content-Region', '    pyName: Fields', `    pyContent[${content.length}]:`,
    ...content.flatMap(item => { const [head, ...rest] = toon(item, '        '); return [`      - ${head.trim()}`, ...rest]; })].join('\n');
  const again = sectionGroupsUpdate(after, legacy, 'C');
  assert.equal(again.problem, '');
  assert.deepEqual(again.grouped, ['Incident details', 'Driver details']);
  const region = JSON.parse(again.update!.pxViewMetadata).children[0];
  const headings = region.children.filter((child: { type: string }) => child.type === 'Group').map((child: { config: { heading?: string } }) => child.config.heading);
  assert.deepEqual(headings, ['@L Incident details', '@L Driver details']);
  assert.ok(!JSON.stringify(again.update!.pxViewMetadata).includes('Add your supporting text here.'), 'the legacy heading is written as the card name');
});

test('recording: every field of a long view is kept (a 60-field cap cut Report Motor Incident\'s last fields)', async () => {
  const { parseFields } = await import('./pega.ts');
  const children = Array.from({ length: 70 }, (_, at) => ({ type: 'TextInput', config: { value: `@P .Field${at}`, label: `Field ${at}` } }));
  const data = { uiResources: { root: { type: 'View', children: [{ type: 'Region', children }] }, resources: { fields: {}, views: {} } } };
  const fields = parseFields(data);
  assert.equal(fields.length, 70);
  assert.equal(fields[69].property, 'Field69');
});

// Split into steps: Pega's multi-step form (live 2026-12-11: Report Motor Incident + "Driver and vehicle").
test('screens: the first screen keeps the step\'s own fields and its first section, the rest fill screens in order', () => {
  const design = splitIntoScreens(groupIntoSections(recorded()));
  const screens = screensOf(design);
  assert.deepEqual(screens.map(screen => screen.sections.map(section => section.text)), [['Incident details'], ['Driver details', 'Vehicle details', 'Damage assessment']]);
  assert.equal(screens[1].title, 'Driver, vehicle and damage assessment');
  assert.equal(screenTitle([{ text: 'Driver details', name: '' }, { text: 'Vehicle details', name: '' }]), 'Driver and vehicle');
});

test('screens in Pega: the grouped view splits into the first screen and one view per screen; the screen flow gets the screens after the step', () => {
  const design = splitIntoScreens(groupIntoSections(recorded()));
  // The view as Pega keeps it with its groups (sectionGroupsUpdate's output read back as TOON).
  const grouped = sectionGroupsUpdate(motorView(), design, 'C').update!;
  const content = grouped.pyContent[0].pyContent as Record<string, unknown>[];
  const toon = (item: Record<string, unknown>, pad: string): string[] => Object.entries(item).flatMap(([key, value]) => Array.isArray(value)
    ? [`${pad}${key}[${value.length}]:`, ...value.flatMap(entry => { const [head, ...rest] = toon(entry as Record<string, unknown>, `${pad}    `); return [`${pad}  - ${head.trim()}`, ...rest]; })]
    : [`${pad}${key}: ${JSON.stringify(String(value))}`]);
  const cm = { $views: [{ name: 'pyPrimaryFields', context: '.IncidentDetails' }, { name: 'pyPrimaryFields', context: '.DriverDetails' }] };
  const viewText = [`pxViewMetadata: ${JSON.stringify(grouped.pxViewMetadata)}`, `pxContextMetadata: ${JSON.stringify(JSON.stringify(cm))}`, 'pyContent[1]:', '  - pxObjClass: Pega-UI-Content-Region', '    pyName: Fields', `    pyContent[${content.length}]:`,
    ...content.flatMap(item => { const [head, ...rest] = toon(item, '        '); return [`      - ${head.trim()}`, ...rest]; })].join('\n');
  const plan = screenSplitPlan(viewText, design);
  assert.equal(plan.problem, '');
  assert.deepEqual(plan.screens.map(screen => [screen.name, screen.meta.map(node => node.config?.heading)]), [['DriverVehicleAndDamageAssessment', ['@L Driver details']]]);
  assert.deepEqual(plan.screens[0].views.map(view => view.context), ['.DriverDetails']);
  const first = JSON.parse(plan.first!.pxViewMetadata).children[0].children.map((child: { type: string; config: { heading?: string } }) => child.config.heading ?? child.type);
  assert.deepEqual(first, ['TextInput', '@L Incident details', 'TextInput']);
  assert.deepEqual(JSON.parse(plan.first!.pxContextMetadata).$views.map((view: { context: string }) => view.context), ['.IncidentDetails']);
  const view = screenViewContent(plan.screens[0], 'C');
  assert.equal(view.pyRuleName, 'DriverVehicleAndDamageAssessment');
  assert.equal(screenFlowActionContent(plan.screens[0], 'C').pyViewReference, 'DriverVehicleAndDamageAssessment');
  // The screen flow: Start → step screen → Utility; the new screen goes between the step and the utility.
  const flow = ['pyCategory: ScreenFlow', 'pyRuleName: ClaimReport_Flow', 'pyModelProcess:', '  pyShapes:', '    AssignmentSF1:', '      pxObjClass: Data-MO-Activity-Assignment-WorkAction', '      pyMOId: AssignmentSF1', '      pyFlowAction: ReportMotorIncident', '      pyCoordX: "2.24"', '      pyCoordY: "0"', '    Utility1:', '      pxObjClass: Data-MO-Activity-Utility', '      pyMOId: Utility1',
    '  pyConnectors:', '    Transition1:', '      pyMOId: Transition1', '      pyFrom: AssignmentSF1', '      pyExpression: ReportMotorIncident', '      pyTo: Utility1', '    Transition2:', '      pyMOId: Transition2', '      pyFrom: Start62', '      pyTo: AssignmentSF1'].join('\n');
  const update = screenFlowUpdate(flow, 'ReportMotorIncident', [{ name: 'DriverAndVehicle', title: 'Driver and vehicle' }, { name: 'Damage', title: 'Damage' }], 'MotorClaim');
  assert.equal(update.problem, '');
  const model = update.updates!.pyModelProcess as { pyShapes: Record<string, { pyFlowAction: string }>; pyConnectors: Record<string, { pyTo: string; pyFrom?: string; pyExpression?: string }> };
  assert.deepEqual(Object.values(model.pyShapes).map(shape => shape.pyFlowAction), ['DriverAndVehicle', 'Damage']);
  // Pega fills an empty harness purpose in itself, which then reads as a change by someone else (live 26.1.2, 2026-12-29).
  assert.ok(Object.values(model.pyShapes as unknown as Record<string, { pyCallParams: { HarnessPurpose: string } }>).every(shape => shape.pyCallParams.HarnessPurpose === 'PerformScreenFlow'));
  assert.equal(model.pyConnectors.Transition1.pyTo, 'AssignmentSF2');
  assert.deepEqual([model.pyConnectors.Transition3.pyFrom, model.pyConnectors.Transition3.pyTo, model.pyConnectors.Transition3.pyExpression], ['AssignmentSF2', 'AssignmentSF3', 'DriverAndVehicle']);
  assert.deepEqual([model.pyConnectors.Transition4.pyFrom, model.pyConnectors.Transition4.pyTo], ['AssignmentSF3', 'Utility1']);
  // A standard flow is left alone: its assignments are separate steps, not screens of one form.
  assert.match(screenFlowUpdate(flow.replace('ScreenFlow', 'FlowStandard'), 'ReportMotorIncident', [{ name: 'X', title: 'X' }], 'M').problem, /not a screen flow/);
});

test('screens in Pega: a preview plans the screens from the flat view (the groups are not written yet)', () => {
  const design = splitIntoScreens(groupIntoSections(recorded()));
  const plan = screenSplitPlan(motorView(), design, 'C');
  assert.equal(plan.problem, '');
  assert.deepEqual(plan.screens.map(screen => screen.meta.map(node => node.config?.heading)), [['@L Driver details']]);
  assert.deepEqual(JSON.parse(plan.first!.pxViewMetadata).children[0].children.map((child: { type: string }) => child.type), ['TextInput', 'Group', 'TextInput']);
});

test('screens in Pega: one group matching two screens\' sections is placed on one screen only (T0-7)', () => {
  const section = (id: string, text: string, newScreen = false): StudioNode => ({
    ...createNode('card'), id, text, children: [createNode('input')],
    options: { ...createNode('card').options, pegaGroup: true, ...(newScreen ? { pegaGroupNewScreen: true } : {}) },
  });
  const design: Design = {
    ...createDesign('blank'),
    root: { ...createNode('column'), children: [section('s1', 'Incident details'), section('s2', 'Driver details', true), section('s3', 'Driver details', true)] },
  };
  const meta = { type: 'View', config: { template: 'DefaultForm' }, children: [{ type: 'Region', name: 'Fields', children: [
    { type: 'Group', config: { heading: '@L Driver details' }, children: [{ type: 'reference', config: { context: '.DriverDetails' } }] },
  ] }] };
  const cm = { $views: [{ name: 'pyPrimaryFields', context: '.DriverDetails' }] };
  const viewText = [
    `pxViewMetadata: ${JSON.stringify(JSON.stringify(meta))}`,
    `pxContextMetadata: ${JSON.stringify(JSON.stringify(cm))}`,
    'pyContent[1]:',
    '  - pxObjClass: Pega-UI-Content-Region',
    '    pyName: Fields',
    '    pyContent[1]:',
    '      - pxObjClass: Pega-UI-Content-Group',
    '        pyComponentName: Group',
    '        pyContent[1]:',
    '          - pxObjClass: Pega-UI-Content-Field-Data-Embedded',
    '            pyFieldReference: DriverDetails',
  ].join('\n');
  const plan = screenSplitPlan(viewText, design);
  assert.equal(plan.problem, '');
  assert.deepEqual(plan.screens.map(screen => [screen.name, screen.meta.map(node => node.config?.heading), screen.content.length, screen.views.length]), [['Driver', ['@L Driver details'], 1, 1]]);
  assert.deepEqual(plan.kept, []);
  assert.deepEqual(JSON.parse(plan.first!.pxContextMetadata).$views, []);
  assert.deepEqual(JSON.parse(plan.first!.pxViewMetadata).children[0].children, []);
});

// The whole "Split into steps" Set up run against a fake Pega, with the authoring server's own guard (callProblem) in
// front of it: a write the real server refuses fails here, not live (2026-12-11: a create without its base ruleset, then a
// flow action the allow-list did not include, were both first seen on the live run).
test('screens through Set up: every call passes the authoring server\'s guard, and the screens land in the screen flow', async () => {
  const { setupInPega } = await import('./pega-setup.ts');
  const { callProblem } = await import('./authoring-server.ts');
  const design = splitIntoScreens(groupIntoSections(recorded()));
  const grouped = sectionGroupsUpdate(motorView(), design, 'MyOrg-App-Work-Claim').update!;
  const content = grouped.pyContent[0].pyContent as Record<string, unknown>[];
  const toon = (item: Record<string, unknown>, pad: string): string[] => Object.entries(item).flatMap(([key, value]) => Array.isArray(value)
    ? [`${pad}${key}[${value.length}]:`, ...value.flatMap(entry => { const [head, ...rest] = toon(entry as Record<string, unknown>, `${pad}    `); return [`${pad}  - ${head.trim()}`, ...rest]; })]
    : [`${pad}${key}: ${JSON.stringify(String(value))}`]);
  const viewText = [`pxViewMetadata: ${JSON.stringify(grouped.pxViewMetadata)}`, `pxContextMetadata: ${JSON.stringify(JSON.stringify({ $views: [{ name: 'pyPrimaryFields', context: '.DriverDetails' }] }))}`, 'pyContent[1]:', '  - pxObjClass: Pega-UI-Content-Region', '    pyName: Fields', `    pyContent[${content.length}]:`,
    ...content.flatMap(item => { const [head, ...rest] = toon(item, '        '); return [`      - ${head.trim()}`, ...rest]; }), 'pyRuleSet: App_Branch_BP-7'].join('\n');
  const flowText = ['pyCategory: ScreenFlow', 'pyRuleName: ClaimReport_Flow', 'pyRuleSet: App_Branch_BP-7', 'pyModelProcess:', '  pyShapes:', '    AssignmentSF1:', '      pxObjClass: Data-MO-Activity-Assignment-WorkAction', '      pyMOId: AssignmentSF1', '      pyFlowAction: ReportMotorIncident', '      pyCoordY: "0"',
    '  pyConnectors:', '    Transition1:', '      pyMOId: Transition1', '      pyFrom: AssignmentSF1', '      pyExpression: ReportMotorIncident', '      pyTo: Utility1'].join('\n');
  const row = (type: string, name: string, key: string) => `results[1]{label,ruleName,className,ruleType,available,ruleSet,ruleSetVersion,insKey}:\n  ${name},${name},MyOrg-App-Work-Claim,${type},null,App_Branch_BP-7,"01-01-01",${key}`;
  const writes: { name: string; args: Record<string, unknown> }[] = [];
  const created = new Set<string>();
  const stored = new Map<string, Record<string, unknown>>();
  let viewMeta = grouped.pxViewMetadata;
  const call = async (name: string, args: Record<string, unknown>): Promise<string> => {
    const problem = callProblem(name, args);
    if (problem) throw new Error(`refused by the authoring server: ${problem}`);
    if (name === 'update-rule' && String(args.key).includes('REPORTMOTORINCIDENT')) viewMeta = JSON.parse(String(args.updates)).pxViewMetadata ?? viewMeta;
    if (name === 'create-rule' || name === 'update-rule') { writes.push({ name, args }); if (name === 'create-rule') { const body = JSON.parse(String(args.content)); const ruleName = body.pyRuleName ?? body.pyActionName; created.add(`${args.ruleType}:${ruleName}`); stored.set(`${String(args.ruleType).toUpperCase()} MYORG-APP-WORK-CLAIM ${String(ruleName).toUpperCase()} #NEW`, body); } return name === 'create-rule' && warnNew ? 'status: created\nwarnings[1]:\n  - Label looks generated' : 'status: ok'; }
    if (name === 'get-application') return 'RuleSet: App\npxRecordManagementPreferences:\n  pyBranch: BP-7\n  pyBranchDevToggle: true\n  pyBranchList[1]:\n    - pyBranchID: BP-7';
    if (name === 'search') return 'results[1]{item,insName}:\n  App_Branch_BP-7 01-01-01,APP_BRANCH_BP-7!01-01-01';
    if (name === 'list-rules' && args.ruleType === 'Rule-UI-View' && args.ruleName === 'ReportMotorIncident') return row('Rule-UI-View', 'ReportMotorIncident', 'RULE-UI-VIEW MYORG-APP-WORK-CLAIM REPORTMOTORINCIDENT #1');
    if (name === 'list-rules' && args.ruleType === 'Rule-Obj-Flow') return row('Rule-Obj-Flow', 'ClaimReport_Flow', 'RULE-OBJ-FLOW MYORG-APP-WORK-CLAIM CLAIMREPORT_FLOW #1');
    if (name === 'list-rules' && created.has(`${args.ruleType}:${args.ruleName}`)) return row(String(args.ruleType), String(args.ruleName), `${String(args.ruleType).toUpperCase()} MYORG-APP-WORK-CLAIM ${String(args.ruleName).toUpperCase()} #NEW`);
    if (name === 'list-rules') return 'results[0]:';
    if (name === 'get-rule' && String(args.key).includes('CLAIMREPORT_FLOW')) return flowText;
    if (name === 'get-rule' && String(args.key).includes('REPORTMOTORINCIDENT')) return viewText.replace(/^pxViewMetadata: .*$/m, `pxViewMetadata: ${JSON.stringify(viewMeta)}`);
    if (name === 'get-rule' && stored.has(String(args.key))) return [...Object.entries(stored.get(String(args.key))!).filter(([, value]) => typeof value !== 'object').map(([key, value]) => `${key}: ${JSON.stringify(String(value))}`), 'pyRuleSet: App_Branch_BP-7'].join('\n');
    if (name === 'get-rule') return 'pyRuleSet: App_Branch_BP-7';
    // Pega's rule review: clean.
    if (name === 'run-data-page') return 'pyRuleReviewGuidelines: ""\npxWarningsToDisplay[0]:';
    return 'ok';
  };
  let warnNew = false;
  const steps = await setupInPega(call, { design, className: 'MyOrg-App-Work-Claim', viewName: 'ReportMotorIncident', branch: 'BP-7', conditions: false, validation: false, screens: true, only: new Set(['screens']) });
  const screens = steps.find(step => step.label.startsWith('Screens'));
  assert.ok(screens, JSON.stringify(steps));
  assert.notEqual(screens!.status, 'failed', screens!.detail);
  assert.deepEqual(writes.map(write => `${write.name}:${write.args.ruleType ?? String(write.args.key).split(' ')[0]}`), [
    'create-rule:Rule-UI-View', 'create-rule:Rule-Obj-FlowAction', 'update-rule:RULE-OBJ-FLOW', 'update-rule:RULE-UI-VIEW',
  ]);
  assert.ok(writes.filter(write => write.name === 'create-rule').every(write => write.args.ruleSet === 'App'), 'every new rule names its base ruleset');
  // Each screen's new view and flow action are in the hand-over list.
  const handOver = steps.find(step => step.label === 'Created in Pega');
  assert.ok(handOver, JSON.stringify(steps.map(step => step.label)));
  const keys = writes.filter(write => write.name === 'create-rule').map(write => `${String(write.args.ruleType).toUpperCase()} MYORG-APP-WORK-CLAIM ${String(JSON.parse(String(write.args.content)).pyRuleName ?? JSON.parse(String(write.args.content)).pyActionName).toUpperCase()} #NEW`);
  assert.equal(keys.length, 2);
  for (const key of keys) assert.ok(handOver!.detail.includes(`- ${key}`), key);
  assert.equal(screens!.status, 'done', screens!.detail);

  // Again on a fresh store, Pega warning on each new screen rule: the row is left for a developer.
  writes.length = 0; created.clear(); stored.clear(); viewMeta = grouped.pxViewMetadata; warnNew = true;
  const again = await setupInPega(call, { design, className: 'MyOrg-App-Work-Claim', viewName: 'ReportMotorIncident', branch: 'BP-7', conditions: false, validation: false, screens: true, only: new Set(['screens']) });
  const flagged = again.find(step => step.label.startsWith('Screens'))!;
  assert.equal(flagged.status, 'todo', `${flagged.detail}\n${JSON.stringify(writes.map(write => write.name + ':' + String(write.args.ruleType ?? write.args.key)))}`);
  assert.match(flagged.detail, /Rule-UI-View \S+: .*Pega's warnings: Label looks generated/);
});

test('embedded forms: the pages a view shows as Pega\'s embedded forms, and the form a field belongs to', async () => {
  const { embeddedFormPages, formPageOf } = await import('./pega-authoring.ts');
  const meta = JSON.stringify({ type: 'View', children: [{ type: 'Region', name: 'Fields', children: [
    { type: 'TextInput', config: { value: '@P .PolicyNumber', context: '.NotAReference' } },
    { type: 'Group', config: {}, children: [{ type: 'reference', config: { context: '@P .IncidentDetails', type: 'view' } }] },
    { type: 'reference', config: { name: 'SomeView', type: 'view' } },
  ] }] });
  const forms = embeddedFormPages(meta);
  assert.deepEqual([...forms], ['incidentdetails']);
  assert.equal(formPageOf('.IncidentDetails.IncidentDate', forms), 'IncidentDetails');
  assert.equal(formPageOf('incidentdetails.Leaf', forms), 'incidentdetails');
  assert.equal(formPageOf('IncidentDetails', forms), '', 'the page itself is not one of its fields');
  assert.equal(formPageOf('NotAReference.Leaf', forms), '');
  assert.deepEqual([...embeddedFormPages('not json')], []);
});
