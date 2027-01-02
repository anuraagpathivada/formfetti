import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canvasKey, canvasLayers, caseKeyFor, caseValueAt, caseValues, caseValuesFor, caseValuesVersion, contentWithView,
  fieldShownValue, forgetCaseValues, mergeCaseContent, readLayer, rememberCaseValues, subscribeCaseValues,
} from './case-values.ts';
import { createDesign, createNode, propertyName } from './studio.ts';
import type { CustomPackage } from './custom-components.ts';
import type { Design, StudioNode } from './studio.ts';
import { designKey, saveDesign } from './store.ts';

const node = (kind: StudioNode['kind'], props: Partial<StudioNode> = {}, children: StudioNode[] = []): StudioNode => ({ ...createNode(kind), ...props, children });
const design = (root: StudioNode, custom?: Record<string, CustomPackage>): Design => ({ ...createDesign('blank'), root, ...(custom ? { custom } : {}) });

// A recorded screen's shape: bound fields, {.X} / {@P .X} text and bound displays; one record layout, one list.
const screen = () => design(node('column', { name: 'Page' }, [
  node('input', { property: 'RecipeTitle', text: 'Recipe title' }),
  node('input', { property: 'CookingDetails.SpiceLevel', text: 'Spice level' }),
  node('text', { text: 'Ready in {.CookingDetails.CookingTime} minutes' }),
  node('heading', { text: '{@P .Customer.Name}' }),
  node('metric', { property: 'Rating', text: 'Rating' }),
  node('badge', { property: 'Tags', text: 'Tags' }),
  node('checkbox', { property: 'Approved', text: 'Approved' }),
  node('input', { property: 'NoSuchProperty', text: 'Missing in the case' }),
  node('input', { property: 'EmptyText', text: 'Empty in the case' }),
  node('text', { text: 'No placeholders here' }),
  node('row', { record: { dataPage: 'D_Recipe', mode: 'single', parameters: '{}', limit: 10, sample: '{}' } }, [
    node('text', { text: 'Record: {.Hidden} and case: {@P .Approved}' }),
    node('input', { property: 'InsideRecord', text: 'A field inside a record' }),
  ]),
]));

const content = () => ({
  RecipeTitle: 'Bean soup',
  CookingDetails: { SpiceLevel: 2, CookingTime: 45 },
  Customer: { Name: 'Ada' },
  Rating: 4.5,
  Tags: ['quick', 'vegetarian'],
  Approved: true,
  Hidden: 'record-only',
  InsideRecord: 'record-only',
  EmptyText: '',
});

test('caseValuesFor maps the properties a design shows: fields, placeholders, bound displays, dotted paths', () => {
  const values = caseValuesFor(screen(), content());
  assert.deepEqual(values, {
    RecipeTitle: 'Bean soup',
    'CookingDetails.SpiceLevel': 2,
    'CookingDetails.CookingTime': 45,
    'Customer.Name': 'Ada',
    Rating: 4.5,
    Approved: true,
  });
  assert.ok(!('Tags' in values), 'a list is left alone');
  assert.ok(!('NoSuchProperty' in values), 'a property the case has no value for is left out, not invented');
  assert.ok(!('Hidden' in values), '{.X} inside a record layout is the record, not the case');
  assert.ok(!('InsideRecord' in values), 'a field inside a record layout reads the record, not the case');
  assert.ok(!('EmptyText' in values), 'an empty string is an empty field, not a value');
  for (const value of Object.values(values)) assert.ok(['string', 'number', 'boolean'].includes(typeof value), 'only plain values are kept');
});

test('caseValuesFor: no content means no values; a leading dot is accepted and stripped', () => {
  assert.deepEqual(caseValuesFor(screen(), null), {});
  assert.deepEqual(caseValuesFor(screen(), {}), {});
  const one = design(node('column', { name: 'Page' }, [node('input', { property: '.RecipeTitle', text: 'Title' })]));
  assert.deepEqual(caseValuesFor(one, { RecipeTitle: 'Bean soup', Extra: 'not shown' }), { RecipeTitle: 'Bean soup' });
});

test('caseValuesFor maps an own component\'s Pega property settings (M7)', () => {
  const pkg = {
    id: 'damage', name: 'Damage map', kind: 'template', markup: '<p>{{areas}}</p>', code: '',
    settings: [
      { key: 'areas', label: 'Damaged areas', type: 'property', default: 'DamagedAreas' },
      { key: 'caption', label: 'Caption', type: 'text', default: 'Damage' },
    ],
    sample: { areas: 'front door' }, version: 1, source: 'editor', status: 'approved',
  } as unknown as CustomPackage;
  const withValues = design(node('column', { name: 'Page' }, [node('custom', { custom: { id: 'damage', values: { areas: 'ClaimAreas' } }, text: 'Damage' })]), { damage: pkg });
  assert.deepEqual(caseValuesFor(withValues, { ClaimAreas: 'front door, bumper', Caption: 'not a property' }), { ClaimAreas: 'front door, bumper' });
  const withDefault = design(node('column', { name: 'Page' }, [node('custom', { custom: { id: 'damage', values: {} }, text: 'Damage' })]), { damage: pkg });
  assert.deepEqual(caseValuesFor(withDefault, { DamagedAreas: 'rear bumper' }), { DamagedAreas: 'rear bumper' });
});

test('caseValueAt reads a path and never returns a page or a list', () => {
  const values = { A: { B: 'value' }, List: [1, 2], Page: { C: 1 }, Zero: 0, No: false };
  assert.equal(caseValueAt(values, '.A.B'), 'value');
  assert.equal(caseValueAt(values, 'Zero'), 0);
  assert.equal(caseValueAt(values, 'No'), false);
  assert.equal(caseValueAt(values, 'List'), undefined);
  assert.equal(caseValueAt(values, 'Page'), undefined);
  assert.equal(caseValueAt(values, 'Missing'), undefined);
  assert.equal(caseValueAt(undefined, 'A.B'), undefined);
});

test('caseValueAt finds the flat dotted keys caseValuesFor stores (round trip, H1)', () => {
  const values = caseValuesFor(screen(), content());
  assert.equal(caseValueAt(values, 'CookingDetails.SpiceLevel'), 2);
  assert.equal(caseValueAt(values, 'CookingDetails.CookingTime'), 45);
  assert.equal(caseValueAt(values, '.CookingDetails.SpiceLevel'), 2);
  assert.equal(caseValueAt(values, 'Customer.Name'), 'Ada');
  assert.equal(caseValueAt(values, 'CookingDetails'), undefined, 'a page is not a plain value');
});

test('the read layer: a recorded case with typed values on top, so the next flow step still sees step 1\'s answer (H3)', () => {
  const caseLayer = { 'CookingDetails.SpiceLevel': 2, Customer: { Name: 'Ada' } };
  const typed = { RecipeTitle: 'Bean soup' };
  const layer = readLayer(caseLayer, typed);
  assert.deepEqual(layer, { 'CookingDetails.SpiceLevel': 2, Customer: { Name: 'Ada' }, RecipeTitle: 'Bean soup' });
  assert.equal(caseValueAt(layer, 'RecipeTitle'), 'Bean soup', 'step 2 reads the answer typed on step 1');
  assert.equal(caseValueAt(layer, 'CookingDetails.SpiceLevel'), 2);
  // Typed wins over the case.
  assert.equal(caseValueAt(readLayer({ RecipeTitle: 'From the case' }, typed), 'RecipeTitle'), 'Bean soup');
  // No case values: the same object (no needless redraws).
  assert.equal(readLayer(undefined, typed), typed);
});

test('the canvas reads the case layer alone; Preview reads typed values over it (review: design vs Preview)', () => {
  const caseLayer = { 'CookingDetails.SpiceLevel': 2, Customer: { Name: 'Ada' } };
  const typed = { RecipeTitle: 'Bean soup' };
  // Design canvas: the recorded case only. Answers typed in Preview never reach the design.
  const design = canvasLayers(false, caseLayer, typed);
  assert.deepEqual(design.shown, caseLayer);
  assert.ok(!('RecipeTitle' in design.shown), 'a typed answer stays out of the design canvas');
  // Preview: typed wins, as before W4.
  assert.deepEqual(canvasLayers(true, caseLayer, typed).shown, { ...caseLayer, RecipeTitle: 'Bean soup' });
  // Without a recorded case: the design canvas is empty and Preview reads the typed layer exactly as before.
  assert.deepEqual(canvasLayers(false, undefined, typed).shown, {});
  assert.equal(canvasLayers(true, undefined, typed).shown, typed);
});

test('"Create case with preview values" carries only what the designer typed (M4)', () => {
  const caseLayer = { RecipeTitle: 'SECRET-CASE-VALUE-123', SpiceLevel: 4 };
  const typed = { RecipeTitle: 'Typed title' };
  for (const preview of [false, true]) {
    const layers = canvasLayers(preview, caseLayer, typed);
    assert.deepEqual(layers.create, { RecipeTitle: 'Typed title' });
    assert.ok(!JSON.stringify(layers.create).includes('SECRET-CASE-VALUE-123'), 'no recorded case value goes into a new case');
    assert.ok(!('SpiceLevel' in layers.create), 'a case value the designer did not type is never sent');
  }
  assert.deepEqual(canvasLayers(false, caseLayer, {}).create, {}, 'no typed values: an empty case');
});

test('the full case key to read: a short ID takes the recorded case\'s class, else only a full key (H2)', () => {
  const recorded = 'MYORG-CLAIMS-WORK M-10007';
  assert.equal(caseKeyFor('M-10002', recorded), 'MYORG-CLAIMS-WORK M-10002');
  assert.equal(caseKeyFor(' M-10002 ', recorded), 'MYORG-CLAIMS-WORK M-10002');
  assert.equal(caseKeyFor('MYORG-CLAIMS-WORK M-10002', recorded), 'MYORG-CLAIMS-WORK M-10002', 'a full key is used as typed');
  assert.equal(caseKeyFor('M-10002', ''), undefined, 'no recorded key: a short ID cannot be made into a key');
  assert.equal(caseKeyFor('M-10002'), undefined);
  assert.equal(caseKeyFor('  ', recorded), undefined);
  assert.equal(caseKeyFor('', recorded), undefined);
});

test('fieldShownValue: plain values as text, dates in the input shape, a missing value empty', () => {
  assert.equal(fieldShownValue({ kind: 'input', options: {} }, 'Bean soup'), 'Bean soup');
  assert.equal(fieldShownValue({ kind: 'input', options: {} }, 2), '2');
  assert.equal(fieldShownValue({ kind: 'input', options: {} }, false), 'false');
  assert.equal(fieldShownValue({ kind: 'input', options: {} }, undefined), '');
  assert.equal(fieldShownValue({ kind: 'input', options: {} }, { a: 1 }), '');
  assert.equal(fieldShownValue({ kind: 'date', options: { type: 'date' } }, '2026-12-14T23:00:00.000Z'), '2026-12-14');
  assert.match(fieldShownValue({ kind: 'date', options: { type: 'datetime' } }, '2026-12-14T09:30:00.000Z'), /^\d{4}-\d\d-\d\dT\d\d:\d\d$/);
});

test('a leading dot is stripped where values are captured and read; propertyName keeps it so Checks still flag it', () => {
  const one = design(node('column', { name: 'Page' }, [node('input', { property: '.RecipeTitle', text: 'Title' })]));
  assert.deepEqual(caseValuesFor(one, { RecipeTitle: 'Bean soup' }), { RecipeTitle: 'Bean soup' });
  // Canvas captures and reads use one key per property.
  assert.equal(canvasKey(propertyName(node('input', { property: '.RecipeTitle' }))), 'RecipeTitle');
  assert.equal(canvasKey(propertyName(node('input', { property: '', text: 'Date of birth' }))), 'DateOfBirth');
  // propertyName itself keeps the dot: the property-name Check still reports the empty segment (guidelines.test.ts).
  assert.equal(propertyName(node('input', { property: '.RecipeTitle' })), '.RecipeTitle');
});

test('the case values stay in memory for this tab: per design, cleared on request, notified on change', () => {
  let calls = 0;
  const stop = subscribeCaseValues(() => { calls += 1; });
  rememberCaseValues(['d1', 'd1-redesign'], 'M-10001', { RecipeTitle: 'Bean soup' }, 'ORG-APP-WORK M-10001');
  assert.equal(calls, 1);
  assert.deepEqual(caseValues('d1'), { caseId: 'M-10001', caseKey: 'ORG-APP-WORK M-10001', values: { RecipeTitle: 'Bean soup' } });
  assert.deepEqual(caseValues('d1-redesign'), { caseId: 'M-10001', caseKey: 'ORG-APP-WORK M-10001', values: { RecipeTitle: 'Bean soup' } });
  assert.equal(caseValues('d2'), undefined);
  // The same values again: no new entry, no notification (useSyncExternalStore needs a stable snapshot).
  const before = caseValues('d1');
  rememberCaseValues(['d1'], 'M-10001', { RecipeTitle: 'Bean soup' }, 'ORG-APP-WORK M-10001');
  assert.equal(caseValues('d1'), before);
  assert.equal(calls, 1);
  // A new full key for the same ID is a change (a later read needs the new key).
  rememberCaseValues(['d1'], 'M-10001', { RecipeTitle: 'Bean soup' }, 'OTHER-CLASS M-10001');
  assert.equal(calls, 2);
  rememberCaseValues(['d1'], 'M-10002', { RecipeTitle: 'Other case' }, 'ORG-APP-WORK M-10002');
  assert.equal(calls, 3);
  assert.equal(caseValuesVersion('d1'), 3);
  forgetCaseValues('d1');
  assert.equal(caseValues('d1'), undefined);
  assert.equal(caseValues('d1-redesign')?.caseId, 'M-10001', 'the redesign keeps its own entry');
  assert.equal(calls, 4);
  forgetCaseValues('d1');
  assert.equal(calls, 4, 'clearing a design without values changes nothing');
  stop();
});

test('fillScoped keeps a placeholder the case has no value for: a design never goes blank by itself (M6)', async () => {
  const { fillScoped } = await import('./record-source.ts');
  assert.equal(fillScoped('Ready in {.CookingTime} minutes', undefined, () => undefined), 'Ready in {.CookingTime} minutes');
  assert.equal(fillScoped('{.Name} / {@P .Name}', undefined, () => undefined), '{.Name} / {@P .Name}');
  assert.equal(fillScoped('{.CookingTime}', undefined, path => path === 'CookingTime' ? 45 : undefined), '45');
  assert.equal(fillScoped('[ {.Name} ]', () => undefined, () => undefined), '[  ]', 'a record keeps its own scope: Preview shows nothing');
});

test('a recorded case value never reaches the saved design, exports, shares or AI prompts', async () => {
  const data = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, String(value)); },
    removeItem: (key: string) => { data.delete(key); },
    get length() { return data.size; },
    key: (index: number) => [...data.keys()][index] ?? null,
  };
  const secretValue = 'SECRET-CASE-VALUE-123';
  const secretId = 'SECRET-CASE-9001';
  try {
    // The secret arrives through the real path: a case read mapped for this design and kept in the tab's store.
    const kept = screen();
    const values = caseValuesFor(kept, { ...content(), RecipeTitle: secretValue, Customer: { Name: secretValue } });
    assert.equal(values.RecipeTitle, secretValue, 'the value is in the session store');
    rememberCaseValues(['design-1'], secretId, values, `ORG-APP-WORK ${secretId}`);

    // The saved design.
    saveDesign('design-1', kept);
    const raw = localStorage.getItem(designKey('design-1')) ?? '';
    assert.ok(raw.length > 0, 'the design was saved');
    assert.ok(!raw.includes(secretValue), 'the saved design carries no case value');
    assert.ok(!raw.includes(secretId), 'the saved design carries no case ID');
    assert.ok(!JSON.stringify(kept).includes(secretValue), 'the exported design carries no case value');

    // The case flow app export.
    const { exportFlowApp } = await import('./flow-export.ts');
    const { createFlow, updateStep } = await import('./flow.ts');
    let flow = createFlow('Secret flow', 'ORG-App-Work-Secret');
    flow = updateStep(flow, flow.stages[0].steps[0].id, { designId: 'design-1' });
    const files = exportFlowApp(flow, { 'design-1': kept });
    for (const [name, text] of Object.entries(files)) {
      for (const secret of [secretValue, secretId]) assert.ok(!text.includes(secret), `exported ${name} carries no ${secret}`);
    }

    // The share payload (a prototype link stores exactly this JSON).
    const { buildPrototype, prototypeFile } = await import('./prototype.ts');
    const shared = buildPrototype('Secret', [{ id: 'design-1', title: 'Secret screen', design: kept }]);
    for (const secret of [secretValue, secretId]) {
      assert.ok(!JSON.stringify(shared).includes(secret), `the share payload carries no ${secret}`);
      assert.ok(!prototypeFile(shared).includes(secret), `the downloaded prototype carries no ${secret}`);
    }

    // The AI prompt builders (the design, never the case store).
    const { aiUserText, designNodes, designOutline } = await import('./ai-design.ts');
    const { componentUserText, planUserText } = await import('./ai-component.ts');
    const prompts = [
      aiUserText({ prompt: 'Design this screen', mode: 'edit', outline: '', budget: 0, current: designNodes(kept), hasImage: false }),
      designNodes(kept),
      designOutline(kept),
      componentUserText('Build it'),
      planUserText('Plan it', {}),
    ];
    for (const prompt of prompts) assert.ok(!prompt.includes(secretValue), 'an AI prompt carries no case value');

    // The values live in memory, not in the storage they were saved next to.
    data.clear();
    assert.equal(caseValues('design-1')?.values.RecipeTitle, secretValue);
    forgetCaseValues('design-1');
  } finally {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});

test('mergeCaseContent: the view read wins over the case read, embedded pages kept from both (live 2026-12-14)', () => {
  // Motor Claim M-11002 was the case that showed the gap: cases/{key}?viewType=none had only top-level values while
  // the step's view carried the embedded pages (and the values inside them). The live proof after the fix was M-11003.
  const caseRead = { PolicyNumber: 'P-1', IncidentDetails: { IncidentDetailsTitle: 'Old title', Other: 'kept' }, DamageAssessment: { DamagedVehicleAreas: 'Front' } };
  const viewRead = { IncidentDetails: { IncidentDetailsTitle: 'Rear-end collision' }, DamageAssessment: { DamagedVehicleAreas: 'Bonnet, Boot, Rear bumper' }, ViewOnly: 'x' };
  const merged = mergeCaseContent(caseRead, viewRead);
  assert.deepEqual(merged, {
    PolicyNumber: 'P-1',
    IncidentDetails: { IncidentDetailsTitle: 'Rear-end collision', Other: 'kept' },
    DamageAssessment: { DamagedVehicleAreas: 'Bonnet, Boot, Rear bumper' },
    ViewOnly: 'x',
  });
  assert.deepEqual(caseRead, { PolicyNumber: 'P-1', IncidentDetails: { IncidentDetailsTitle: 'Old title', Other: 'kept' }, DamageAssessment: { DamagedVehicleAreas: 'Front' } }, 'the case read is not changed');
  // Embedded pages the canvas shows now map to their values.
  const claim = design(node('column', { name: 'Claim' }, [
    node('input', { property: 'IncidentDetails.IncidentDetailsTitle', text: 'Title' }),
    node('input', { property: 'DamageAssessment.DamagedVehicleAreas', text: 'Damaged areas' }),
    node('input', { property: 'PolicyNumber', text: 'Policy number' }),
  ]));
  assert.deepEqual(caseValuesFor(claim, merged), {
    'IncidentDetails.IncidentDetailsTitle': 'Rear-end collision',
    'DamageAssessment.DamagedVehicleAreas': 'Bonnet, Boot, Rear bumper',
    PolicyNumber: 'P-1',
  });
  // A list is taken whole from the view; a missing side is just the other side.
  assert.deepEqual(mergeCaseContent({ Tags: ['a'] }, { Tags: ['b', 'c'] }).Tags, ['b', 'c']);
  assert.deepEqual(mergeCaseContent(null, { A: 1 }), { A: 1 });
  assert.deepEqual(mergeCaseContent({ A: 1 }, null), { A: 1 });
  // A null or undefined value in the view read does not overwrite the case read's value: a scalar stays, a whole page
  // stays, and a key inside a page keeps its case value.
  assert.deepEqual(
    mergeCaseContent(
      { PolicyNumber: 'P-1', IncidentDetails: { IncidentDetailsTitle: 'Old title', Other: 'kept' } },
      { PolicyNumber: null, IncidentDetails: { IncidentDetailsTitle: undefined, Other: null }, NotSent: null },
    ),
    { PolicyNumber: 'P-1', IncidentDetails: { IncidentDetailsTitle: 'Old title', Other: 'kept' } },
  );
  assert.deepEqual(
    mergeCaseContent({ DamageAssessment: { DamagedVehicleAreas: 'Front' } }, { DamageAssessment: null }),
    { DamageAssessment: { DamagedVehicleAreas: 'Front' } },
    'a null page from the view does not replace the case page',
  );
  // A key called __proto__ stays an ordinary property instead of changing the prototype.
  const proto = mergeCaseContent({}, JSON.parse('{"__proto__":{"polluted":true}}'));
  assert.equal(({} as { polluted?: boolean }).polluted, undefined);
  assert.equal(Object.getPrototypeOf(proto), Object.prototype);
  assert.ok(Object.prototype.hasOwnProperty.call(proto, '__proto__'));
});

test('contentWithView: the view read is merged over the case content; a failed or empty read leaves it unchanged', async () => {
  const caseRead = { PolicyNumber: 'P-1', DamageAssessment: { DamagedVehicleAreas: 'Front' } };
  const ok = await contentWithView(caseRead, async () => ({ DamageAssessment: { DamagedVehicleAreas: 'Bonnet' }, ViewOnly: 'x' }));
  assert.deepEqual(ok, { PolicyNumber: 'P-1', DamageAssessment: { DamagedVehicleAreas: 'Bonnet' }, ViewOnly: 'x' });
  assert.deepEqual(caseRead, { PolicyNumber: 'P-1', DamageAssessment: { DamagedVehicleAreas: 'Front' } }, 'the case read is not changed');
  assert.deepEqual(await contentWithView(caseRead, async () => null), caseRead, 'no view content: unchanged');
  assert.deepEqual(await contentWithView(caseRead, async () => undefined), caseRead);
  // A view read that throws: the case content comes back unchanged and the error is handed to onError.
  const seen: unknown[] = [];
  const failed = await contentWithView(caseRead, async () => { throw new Error('view failed'); }, error => seen.push(error));
  assert.deepEqual(failed, caseRead);
  assert.equal(seen.length, 1);
  assert.match(String((seen[0] as Error).message), /view failed/);
  // Without onError the failure is still quiet.
  assert.deepEqual(await contentWithView(caseRead, async () => { throw new Error('view failed'); }), caseRead);
});
