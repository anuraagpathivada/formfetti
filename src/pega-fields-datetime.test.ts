import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { TIDY_PHONE } from './field-types.ts';
import { fieldSource } from './pega-fields.ts';
import { createDesign, createNode } from './studio.ts';
import { libraries } from './libraries.ts';
import { exportReactApp } from './react-export.ts';

// The published template's own date-time / time field (P10): its generated helpers run here, not a copy.
const field = (type: 'datetime' | 'time' | 'date') => fieldSource('StudioField', 'StudioFieldStyles', { ...createNode('date'), property: 'When', options: { ...createNode('date').options, type } }, {});
function helpers(source: string, zone: string) {
  const start = source.indexOf('/** The signed-in user');
  const end = source.indexOf('\n}\n', source.indexOf('function storedDateTime(')) + 3;
  const code = stripTypeScriptTypes(source.slice(start, end));
  const window = { PCore: { getEnvironmentInfo: () => ({ getTimeZone: () => zone }) } };
  return new Function('window', `${code}; return { shownDateTime, storedDateTime };`)(window) as { shownDateTime: (stored: string) => string; storedDateTime: (input: string) => string };
}

test('a template date-time field shows and writes in the Pega profile zone, as Pega\'s DateTime field (P10)', () => {
  const source = field('datetime');
  const { shownDateTime, storedDateTime } = helpers(source, 'America/New_York');
  assert.equal(storedDateTime('2026-11-27T09:30'), '2026-11-27T14:30:00.000Z');
  assert.equal(storedDateTime('2026-07-01T09:30'), '2026-07-01T13:30:00.000Z'); // summer time
  assert.equal(storedDateTime('27/11/2026'), '');
  assert.equal(shownDateTime('2026-11-27T14:30:00.000Z'), '2026-11-27T09:30');
  assert.equal(shownDateTime('20261127T143000.000 GMT'), '2026-11-27T09:30');
  assert.equal(shownDateTime(''), '');
  assert.match(source, /value=\{shownDateTime\(view\.stringValue\)\}/);
  assert.match(source, /view\.change\('value', storedDateTime\(event\.currentTarget\.value\)\)/);
});

test('a template time field writes HH:mm:ss; a date field and other inputs carry no date-time helpers', () => {
  const time = field('time');
  assert.match(time, /const storedTime = /);
  assert.match(time, /view\.change\('value', storedTime\(event\.currentTarget\.value\)\)/);
  assert.doesNotMatch(time, /function storedDateTime/);
  const date = field('date');
  assert.doesNotMatch(date, /storedDateTime|storedTime/);
  assert.equal(new Function(`${stripTypeScriptTypes(time.slice(time.indexOf('const storedTime'), time.indexOf('\n', time.indexOf('const storedTime'))))}; return storedTime;`)()('09:30'), '09:30:00');
});

// P17: the template's own fields — localization, option test IDs, pre-filled values.
const choiceField = (kind: 'radio' | 'togglegroup' | 'rating' | 'range') => fieldSource('StudioField', 'StudioFieldStyles', { ...createNode(kind), property: 'Pick' }, {});
function choiceHelpers(source: string) {
  const start = source.indexOf('function translatorOf(');
  const end = source.indexOf('\nfunction parameters(');
  return new Function(`${stripTypeScriptTypes(source.slice(start, end))}; return { translatorOf, fixedChoices };`)() as {
    translatorOf: (pConnect: unknown) => (words: string, args?: Array<string | number>) => string;
    fixedChoices: (value: string, t: (words: string) => string) => Array<{ key: string; label: string }>;
  };
}

test('template fields translate their words through Pega\'s localization service; values stay the keys (P17)', () => {
  const source = choiceField('radio');
  const { translatorOf, fixedChoices } = choiceHelpers(source);
  const german: Record<string, string> = { Yes: 'Ja', 'Cannot update field: {1}': 'Feld nicht aktualisiert: {1}', 'Large portion': 'Große Portion' };
  const pConnect = { getLocalizationService: () => ({ getLocalizedText: (words: string) => german[words] ?? words }) };
  const t = translatorOf(pConnect);
  assert.equal(t('Yes'), 'Ja');
  assert.equal(t('Cannot update field: {1}', ['locked']), 'Feld nicht aktualisiert: locked');
  assert.equal(t('Enter a number between {1} and {2}.', [1, 5]), 'Enter a number between 1 and 5.', 'English kept where Pega has no translation');
  // No localization service (older Pega or a mock): English, tokens still filled.
  assert.equal(translatorOf({ getLocalizationService: () => { throw new Error('none'); } })('Remove {1}', ['Salt']), 'Remove Salt');
  assert.deepEqual(fixedChoices('Large portion|L\nSmall', t), [{ key: 'L', label: 'Große Portion' }, { key: 'Small', label: 'Small' }]);
  // Labels, help, placeholders and every message of the field go through t; data-page labels through Pega's own
  // data-page localization (as Dropdown/RadioButtons).
  assert.match(source, /const label = t\(props\.label \|\| /);
  assert.match(source, /helperText: t\(settings\.helperText\), info: t\(settings\.info\), placeholder: t\(settings\.placeholder\)/);
  // Pega's documented call (catalog pconnect-case-info-data-info-localization.md:586-602), not the deprecated
  // getLocalizedValue + the uncatalogued getLocaleRuleNameFromKeys (plan A1).
  assert.match(source, /pConnect\.getLocalizationService\(\)\.getLocalizedDataPage\(label, dataPageName, labelPath\)/);
  assert.doesNotMatch(source, /getLocaleRuleNameFromKeys|getLocalizedValue\(/);
  assert.doesNotMatch(source, /'Select an option'\}|`Cannot update field|`Remove /);
});

test('a data-page choice label goes through getLocalizedDataPage(label, data page, label field); the raw label when Pega has none or fails (A1)', () => {
  // Run the generated label helper itself: the same result the old getLocalizedValue(label, field,
  // '@baseclass!datapage!<page>') gave (both resolve the locale key "@BASECLASS!DATAPAGE!<page>#<field>").
  const source = choiceField('radio');
  const start = source.indexOf('const labelPath = ');
  const end = source.indexOf('\n        };', start) + 11;
  const make = new Function('pConnect', 'labelProperty', 'dataPageName', `${stripTypeScriptTypes(source.slice(start, end))}; return localized;`) as
    (pConnect: unknown, labelProperty: string, dataPageName: string) => (label: string) => string;
  const calls: unknown[][] = [];
  const german: Record<string, string> = { '@BASECLASS!DATAPAGE!D_CUISINES#NAME|Soup': 'Suppe' };
  const pConnect = { getLocalizationService: () => ({ getLocalizedDataPage: (input: string, page: string, fieldName: string) => {
    calls.push([input, page, fieldName]);
    return german[`@BASECLASS!DATAPAGE!${page.toUpperCase()}#${fieldName.toUpperCase()}|${input}`] ?? input;
  } }) };
  const localized = make(pConnect, 'Info.Name', 'D_Cuisines');
  assert.equal(localized('Soup'), 'Suppe');
  assert.equal(localized('Bread'), 'Bread');
  assert.deepEqual(calls, [['Soup', 'D_Cuisines', 'Name'], ['Bread', 'D_Cuisines', 'Name']], 'the last segment of the label property is the field name');
  assert.equal(make({ getLocalizationService: () => ({ getLocalizedDataPage: () => '' }) }, 'Name', 'D_X')('Rice'), 'Rice', 'empty answer: the label');
  assert.equal(make({ getLocalizationService: () => { throw new Error('none'); } }, 'Name', 'D_X')('Rice'), 'Rice', 'no service: the label');
});

test('each radio, toggle and star option has its own test ID "<testId>:<value>"; the field keeps "<testId>:<type>:" (P17)', () => {
  for (const kind of ['radio', 'togglegroup', 'rating'] as const) {
    const source = choiceField(kind);
    assert.match(source, /return view\.testId \? `\$\{view\.testId\}:\$\{option\}` : undefined;/);
    assert.match(source, kind === 'rating' ? /\{\.\.\.view\.accessibility\} data-testid=\{optionTestId\(view, star\)\}/ : /\{\.\.\.view\.accessibility\}\s+data-testid=\{optionTestId\(view, choice\.key\)\}/);
    assert.match(source, /const testType: string = "input";/, 'no Pega control token for choices: "input"');
    assert.match(source, /data-testid=\{testId \? `\$\{testId\}:\$\{testType\}:` : undefined\}/);
    assert.match(source, /'data-testid': `\$\{testId\}:\$\{testType\}:control`/);
  }
});

test('a pre-filled value is registered once per bound end, never a typed one and not while read-only (P17)', () => {
  const source = choiceField('range');
  assert.match(source, /if \(registered\.current\[bound\] \|\| !references\[bound\] \|\| readOnly \|\| prefilled === ''\) return;/);
  assert.match(source, /useEffect\(\(\) => register\('value', value\), \[value, references\.value, readOnly\]\);/);
  assert.match(source, /useEffect\(\(\) => register\('upperValue', upperValue\), \[upperValue, references\.upperValue, readOnly\]\);/);
  // The user's own change marks its end registered, so the effect never writes the typed value back.
  assert.match(source, /updateFieldValue\(references\[bound\], next\);\n\s+registered\.current\[bound\] = true;/);
});

test('a choice field filled from a data page reloads on Pega\'s data page push and keeps its choices meanwhile (forum t/14411)', () => {
  const source = fieldSource('StudioField', 'StudioFieldStyles', { ...createNode('select'), property: 'Diet', options: { ...createNode('select').options, dataPageName: 'D_DietList', keyProperty: 'Code', labelProperty: 'Name' } }, {});
  assert.match(source, /utils\.subscribeToDataPageUpdates\(id, later, dataPageName, named\) === true/);
  assert.match(source, /utils\.unsubscribeToDataPageUpdates\?\.\(id, dataPageName, named\)/, 'unsubscribed with the same id, page and parameters');
  assert.match(source, /if \(loadedKey\.current !== requestKey\) setResult\(\{ key: requestKey, status: 'loading', choices: \[\] \}\);/, 'a push reload keeps the choices shown');
  assert.match(source, /\[requestKey, dataPageName, dataPageParameters, context, keyProperty, labelProperty, pushed\]\);/);
});

test('a value Pega masks for this person makes the drawn field read-only, so the mask is never sent back', () => {
  const source = choiceField('range');
  assert.match(source, /const readOnly = enabled\(props\.readOnly\) \|\| displayOnly \|\| pegaLocks\(pConnect, references\.value\) \|\| pegaLocks\(pConnect, references\.upperValue\);/);
  const body = /function pegaLocks\(pConnect: any, path: string\): boolean \{([\s\S]*?)\n\}/.exec(source)![1].replace('(entry: any)', '(entry)');
  const locks = new Function('pConnect', 'path', body) as (pConnect: unknown, path: string) => boolean;
  const asked: string[] = [];
  const pConnect = { getFieldMetadata: (name: string) => { asked.push(name); return name === 'PolicyNumber' ? { isReadOnly: true } : name === 'Driver.Licence' ? [{}, { isReadOnly: true }] : {}; } };
  assert.equal(locks(pConnect, '.PolicyNumber'), true);
  assert.equal(locks(pConnect, '.Driver.Licence'), true);
  assert.equal(locks(pConnect, '.ClaimType'), false);
  assert.equal(locks({}, '.PolicyNumber'), false, 'older Pega without the call');
  assert.deepEqual(asked, ['PolicyNumber', 'Driver.Licence', 'ClaimType']);
});

test('a phone number loses its spaces when the person leaves the field: Pega refuses them without "+" (live 2027-01-02)', () => {
  const tidy = new Function('value', `return value${TIDY_PHONE}`) as (value: string) => string;
  assert.equal(tidy('020 7946 0202'), '02079460202');
  assert.equal(tidy('(020) 7946.0202'), '02079460202');
  assert.equal(tidy('020-7946-0202 x12'), '020-7946-0202x12');
  for (const kept of ['+44 20 7946 0202', '', 'ask for Sam']) assert.equal(tidy(kept), kept);
  const phone = (type: string) => ({ ...createNode('input'), property: 'GaragePhone', options: { type } });
  const source = (type: string) => fieldSource('StudioField', 'StudioFieldStyles', phone(type), {});
  assert.ok(source('phone').includes(TIDY_PHONE) && source('phone').includes("view.change('value', tidy); view.blur('value');"));
  assert.ok(!source('text').includes(TIDY_PHONE));
  const files = [readFileSync(new URL('./runtime/StudioChat.tsx', import.meta.url), 'utf8'), readFileSync(new URL('./runtime/StudioCase.tsx', import.meta.url), 'utf8'), readFileSync(new URL('../pega-runner/src/studio/ConstellationPreview.tsx', import.meta.url), 'utf8')];
  for (const file of files) assert.ok(file.includes(TIDY_PHONE));
  // Every library of the exported app, and the React SDK component.
  for (const library of libraries) {
    const design = { ...createDesign(), library };
    design.root = { ...design.root, children: [phone('phone')] };
    assert.ok(JSON.stringify(exportReactApp(design)).includes('typed.replace('), library);
  }
});
