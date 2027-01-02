import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeToon, toonCells, withoutStamps } from './toon.ts';

// Shapes as Pega's authoring tool answers get-rule (detail full) on 26.1.1, 2026-12-10 (Motor Claims views).
const VIEW = [
  'pxContextMetadata: "{\\"$fields\\":[]}"',
  'pyRuleName: ReportMotorIncident',
  'pxWarnings[0]:',
  'pyAdditionalDependencies[1]: ""',
  'pyContent[1]:',
  '  - pxObjClass: Pega-UI-Content-Region',
  '    pyName: Fields',
  '    pyContent[3]:',
  '      - pxCreateDateTime: "2026-12-10T19:39:14.002Z"',
  '        pxObjClass: Pega-UI-Content-Field-Decimal-Currency',
  '        pyComponentName: Currency',
  '        pyFieldReference: EstimatedLossAmount',
  '        pyNumberDisplay:',
  '          pxObjClass: Pega-UI-Content-Field-NumberDisplay',
  '          pyCurrencyISOCodeType: constant',
  '      - pxObjClass: Pega-UI-Content-Field-Data-Reference',
  '        pyComponentName: ObjectReference',
  '        pyFieldReference: Documentation',
  '        pyColumns[1]{pxObjClass,pyComponentName,pyLabel,pyShowHeading}:',
  '          Pega-UI-Content-Reference,reference,Primary Fields,"true"',
  '        pyType: PageList',
  '      - pxObjClass: Pega-UI-Content-Field-Data-Embedded',
  '        pyComponentName: reference',
  '        pyFieldReference: IncidentDetails',
  '        pyTargetProperties[2]:',
  '          - pyName: a',
  '            pyValue: "1, 2"',
  '          - pyName: b',
  'pyLabel: Report Motor Incident',
].join('\n');

test('decodeToon reads scalars, nested pages, dash lists, tables and inline lists as Pega sends them', () => {
  const rule = decodeToon(VIEW);
  assert.equal(rule.pyRuleName, 'ReportMotorIncident');
  assert.equal(rule.pxContextMetadata, '{"$fields":[]}');
  assert.deepEqual(rule.pxWarnings, []);
  assert.deepEqual(rule.pyAdditionalDependencies, ['']);
  assert.equal(rule.pyLabel, 'Report Motor Incident', 'a field after deep lists is read at the top again');
  const region = (rule.pyContent as never[])[0] as Record<string, unknown>;
  assert.equal(region.pyName, 'Fields');
  const [currency, reference, embedded] = region.pyContent as Record<string, unknown>[];
  assert.deepEqual(currency.pyNumberDisplay, { pxObjClass: 'Pega-UI-Content-Field-NumberDisplay', pyCurrencyISOCodeType: 'constant' });
  assert.deepEqual(reference.pyColumns, [{ pxObjClass: 'Pega-UI-Content-Reference', pyComponentName: 'reference', pyLabel: 'Primary Fields', pyShowHeading: 'true' }]);
  assert.equal(reference.pyType, 'PageList', 'the field after a table belongs to the same item');
  assert.deepEqual(embedded.pyTargetProperties, [{ pyName: 'a', pyValue: '1, 2' }, { pyName: 'b' }]);
});

test('withoutStamps drops Pega\'s create/update/save stamps at every depth; toonCells splits CSV with quotes', () => {
  const clean = withoutStamps({ pxCreateDateTime: 'x', pyA: '1', pyB: [{ pxUpdateOperator: 'y', pyC: '2' }] });
  assert.deepEqual(clean, { pyA: '1', pyB: [{ pyC: '2' }] });
  assert.deepEqual(toonCells('a,"b, c",,"d\\"e"'), ['a', 'b, c', '', 'd"e']);
});
