import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transpileModule, ModuleKind, ScriptTarget } from 'typescript';
import {
  CANNOT_SAVE_TEXT, CHANGED_TEXT, LOCKED_TEXT, NOT_ALLOWED_TEXT, NOT_IN_VIEW_TEXT, READ_ONLY_TEXT,
  changedValues, editFieldFor, editViewFields, errorOf, etagOf, fieldLock, fromInput, hasEditAction, isCaseContext, noEditAction, saveProblem, toInput,
} from './edit-widget.ts';
import type { EditField } from './edit-widget.ts';
import * as rich from './rich.ts';
import { whenRuleName } from './rules.ts';

// The shape Pega 26.1 answers GET cases/{ID}/actions/pyUpdateCaseDetails?viewType=form with: the Edit view referenced
// by name, its own fields, a studio-published template binding through "*Value" settings, a list editor (skipped).
const view = {
  data: { caseInfo: { ID: 'DIY-RECIPE-WORK RC-44', content: { RecipeTitle: 'Lemon tart', CuisineType: 'Italian', Servings: 4, CookedOn: '2026-11-15T10:30:00.000Z', Vegan: true, Notes: 'Old' } } },
  uiResources: {
    root: { type: 'reference', config: { type: 'view', name: 'pyUpdateCaseDetails', context: '@P .pyCaseInfo' } },
    resources: {
      views: {
        pyUpdateCaseDetails: [{ type: 'View', config: { template: 'DefaultForm', name: 'pyUpdateCaseDetails' }, children: [{ type: 'Region', name: 'Fields', children: [
          { type: 'TextInput', config: { value: '@P .RecipeTitle', label: '@L Recipe title', required: true } },
          { type: 'Dropdown', config: { value: '@P .CuisineType', label: 'Cuisine', readOnly: 'true' } },
          { type: 'reference', config: { type: 'view', name: 'Extra' } },
          { type: 'SimpleTable', config: { referenceList: '@P .Ingredients' }, children: [{ type: 'TextInput', config: { value: '@P .IngredientName' } }] },
          { type: 'Studio_Forms_RecipeForm', config: { field1Value: '@P .Servings', field2Value: '@P .CookedOn', field3Value: '@P .Vegan', value: '@P .Notes' } },
        ] }] }],
        Extra: [{ type: 'View', config: {}, children: [{ type: 'Region', children: [{ type: 'TextArea', config: { value: '@P .Notes', label: 'Notes' } }] }] }],
      },
      fields: {
        RecipeTitle: [{ type: 'Text', label: 'Recipe title' }],
        CuisineType: [{ type: 'Text', label: 'Cuisine type', datasource: { records: [{ key: 'Italian', value: 'Italian' }, { key: 'Thai', value: 'Thai' }] } }],
        Servings: [{ type: 'Integer', label: 'Servings' }],
        CookedOn: [{ type: 'DateTime', label: 'Cooked on' }],
        Vegan: [{ type: 'TrueFalse', label: 'Vegan', isReadOnly: true }],
        Notes: [{ type: 'Text', label: 'Notes' }],
      },
    },
  },
};

/** The exported app's own parser (generated pegaFields in portal-export.ts), compiled from its source text. */
function exportedAppParser(): (data: unknown, info: unknown) => EditField[] {
  const source = readFileSync(new URL('./portal-export.ts', import.meta.url), 'utf8');
  const start = source.indexOf('function pegaFields(');
  const end = source.indexOf('\n}\n', start);
  // It lives inside a template literal: undo its escapes.
  const helper = source.indexOf('const caseValue =');
  const whens = source.indexOf('function viewWhens(');
  const code = `${source.slice(helper, source.indexOf('\n', helper))}\n${source.slice(whens, source.indexOf('\n}\n', whens) + 2)}\n${source.slice(start, end + 2)}`.replace(/\\\\/g, '\\');
  const js = transpileModule(code, { compilerOptions: { module: ModuleKind.None, target: ScriptTarget.ES2020 } }).outputText;
  const parse = new Function('whenRuleName', `${js}; return pegaFields;`)(whenRuleName) as (data: unknown, info: unknown) => (EditField & { region?: string; rules?: unknown })[];
  // The app also tags each field with its view region and names lists (E2: a designed step's regions); Edit details
  // reads the same fields.
  return (data, info) => parse(data, info).filter(field => field.type !== 'List').map(({ region: _region, rules: _rules, ...field }) => field);
}

test('editViewFields reads an Edit details form like the exported app does', () => {
  const fields = editViewFields(view);
  assert.deepEqual(fields.map(field => field.property), ['RecipeTitle', 'CuisineType', 'Notes', 'Servings', 'CookedOn', 'Vegan']);
  const byProperty = Object.fromEntries(fields.map(field => [field.property, field]));
  assert.equal(byProperty.RecipeTitle.label, 'Recipe title');
  assert.equal(byProperty.RecipeTitle.required, true);
  assert.equal(byProperty.CuisineType.readOnly, true);
  assert.deepEqual(byProperty.CuisineType.options, [{ key: 'Italian', value: 'Italian' }, { key: 'Thai', value: 'Thai' }]);
  assert.equal(byProperty.Servings.type, 'Integer');
  assert.equal(byProperty.CookedOn.type, 'DateTime');
  assert.equal(byProperty.Vegan.type, 'Checkbox');
  assert.equal(byProperty.Vegan.readOnly, true);
  assert.equal(byProperty.Notes.value, 'Old');
  assert.ok(!fields.some(field => field.property === 'IngredientName'));
  const info = view.data.caseInfo;
  assert.deepEqual(fields, exportedAppParser()(view, info));
  assert.deepEqual(editViewFields(null), []);
  assert.deepEqual(editViewFields({ uiResources: {} }), []);
});

test('rich.ts re-exports the same helpers (one implementation)', () => {
  assert.equal(rich.editFieldFor, editFieldFor);
  assert.equal(rich.toInput, toInput);
  assert.equal(rich.fromInput, fromInput);
  assert.equal(typeof rich.fieldLine, 'function');
});

test('changedValues sends only real changes of editable fields, converted for Pega', () => {
  const fields = editViewFields(view);
  const shownDate = toInput(fields.find(field => field.property === 'CookedOn')!, '2026-11-15T10:30:00.000Z');
  const changed = changedValues(fields, {
    RecipeTitle: 'Lemon tart', // unchanged
    Notes: 'New',
    Servings: '6',
    CookedOn: shownDate, // unchanged (as the control shows it)
    CuisineType: 'Thai', // read-only in the view
    Vegan: false, // read-only in the view
    Unknown: 'x', // not in the view
  });
  assert.deepEqual(changed, { Notes: 'New', Servings: 6 });
  assert.deepEqual(changedValues(fields, {}), {});
});

test('case context, available actions and locks', () => {
  assert.equal(isCaseContext('DIY-RECIPE-WORK RC-44'), true);
  assert.equal(isCaseContext(''), false);
  assert.equal(isCaseContext('  '), false);
  assert.equal(isCaseContext(undefined), false);
  assert.equal(hasEditAction([{ ID: 'pyUpdateCaseDetails' }]), true);
  assert.equal(hasEditAction([{ ID: 'pyOther' }]), false);
  assert.equal(hasEditAction(undefined), undefined);
  const fields = editViewFields(view);
  assert.equal(fieldLock(fields, ['RecipeTitle']), '');
  assert.equal(fieldLock(fields, ['Missing']), NOT_IN_VIEW_TEXT);
  assert.equal(fieldLock(fields, ['CuisineType']), READ_ONLY_TEXT);
  assert.equal(fieldLock(fields, ['RecipeTitle', 'Missing']), NOT_IN_VIEW_TEXT);
  assert.match(CANNOT_SAVE_TEXT, /cannot be saved from a widget/);
});

test('etagOf and errorOf read both shapes of Pega rest client results', () => {
  assert.equal(etagOf({ headers: { etag: 'W/"1"' } }), 'W/"1"');
  assert.equal(etagOf({ headers: { ETag: 'W/"2"' } }), 'W/"2"');
  assert.equal(etagOf({ headers: { Etag: 'W/"3"' } }), 'W/"3"');
  assert.equal(etagOf({ headers: new Headers({ ETag: 'W/"4"' }) }), 'W/"4"');
  assert.equal(etagOf({}), '');
  assert.equal(etagOf(null), '');
  assert.deepEqual(errorOf({ response: { status: 423, data: { a: 1 } } }), { status: 423, data: { a: 1 } });
  assert.deepEqual(errorOf({ status: 409, data: 'x' }), { status: 409, data: 'x' });
  assert.deepEqual(errorOf(new Error('offline')), { status: 0, data: null });
  assert.deepEqual(errorOf(undefined), { status: 0, data: null });
});

test('saveProblem: Pega first, then locked, changed meanwhile, not allowed', () => {
  assert.equal(saveProblem(422, { errorDetails: [{ localizedValue: 'Servings: Between 1 and 20 servings.' }, { localizedValue: 'Servings: Between 1 and 20 servings.' }] }), 'Servings: Between 1 and 20 servings.');
  assert.equal(saveProblem(423, { localizedValue: 'Locked by Demo User' }), 'Locked by Demo User');
  assert.equal(saveProblem(423, {}), LOCKED_TEXT);
  assert.equal(saveProblem(500, { errorDetails: [{ message: 'Pega_API_031' }] }), LOCKED_TEXT);
  assert.equal(saveProblem(409, {}), CHANGED_TEXT);
  assert.equal(saveProblem(412, null), CHANGED_TEXT);
  assert.equal(saveProblem(403, { errorDetails: [{ message: 'Pega_API_021' }] }), CHANGED_TEXT);
  assert.equal(saveProblem(400, { errorDetails: [{ message: 'Pega_API_020' }] }), CHANGED_TEXT);
  assert.equal(saveProblem(403, { errorDetails: [{ erroneousInputOutputIdentifier: 'ifMatchHeader' }] }), CHANGED_TEXT);
  assert.equal(saveProblem(403, {}), NOT_ALLOWED_TEXT);
  assert.equal(saveProblem(400, {}), 'Saving failed (400).');
  assert.equal(saveProblem(0, null), 'Pega could not be reached. Try again.');
  // Opening: 404 or a 403 that is not about the eTag means "no Edit details action for you".
  assert.equal(noEditAction(404, {}), true);
  assert.equal(noEditAction(403, {}), true);
  assert.equal(noEditAction(403, { errorDetails: [{ message: 'Pega_API_021' }] }), false);
  assert.equal(noEditAction(500, {}), false);
});
