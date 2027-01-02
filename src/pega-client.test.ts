// Fixes for problems people report on the Pega forums (read-only fields, date-times, locks, stale eTags,
// expired tokens, publish answers that say "success" but failed). No Pega needed: fetch is faked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PegaClient, dateTimeInput, dateTimeValue, defaultPegaConfig, describeDxError, parseFields, publishProblem, splitLintReport, toContent } from './pega.ts';
import type { PegaConfig } from './pega.ts';

const view = (children: unknown[]) => ({
  uiResources: { root: { type: 'View', config: {}, children: [{ type: 'Region', children }] }, resources: { fields: {
    Title: [{ type: 'Text', label: 'Title' }], Score: [{ type: 'Integer', label: 'Score' }], Due: [{ type: 'Date Time', label: 'Due' }],
  } } },
});

test('read-only fields are listed but never sent back to Pega', () => {
  const fields = parseFields(view([
    { type: 'TextInput', config: { value: '@P .Title', label: '@FL .Title', required: true } },
    { type: 'Integer', config: { value: '@P .Score', label: '@FL .Score', readOnly: true, required: true } },
  ]));
  assert.deepEqual(fields.map(field => [field.property, !!field.readOnly, field.required]), [['Title', false, true], ['Score', true, false]]);
  assert.deepEqual(toContent({ Title: 'Pancakes', Score: '7' }, fields), { Title: 'Pancakes' });
});

test('date-time fields keep their time and go to Pega as UTC ISO strings', () => {
  const [due] = parseFields(view([{ type: 'DateTime', config: { value: '@P .Due', label: '@FL .Due' } }]));
  assert.equal(due.type, 'Date Time');
  const local = '2026-11-13T09:30';
  const sent = toContent({ Due: local }, [due]).Due as string;
  assert.match(sent, /^2026-11-1\dT\d{2}:30:00\.000Z$/);
  assert.equal(new Date(sent).getTime(), new Date(local).getTime());
  assert.equal(dateTimeValue('not a date'), 'not a date');
  // Pega's own format and ISO both come back as the same local input value.
  assert.equal(dateTimeInput(sent), local);
  const pega = new Date(local).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, '.000 GMT');
  assert.equal(dateTimeInput(pega), local);
  assert.equal(dateTimeInput(''), '');
});

test('a locked case and a stale eTag reported as 403 get clear explanations', () => {
  assert.match(describeDxError({ status: 423, data: { errorClassification: 'Resource is locked by another user' } }), /locked.*time out/);
  assert.match(describeDxError({ status: 403, data: { errorDetails: [{ message: 'Pega_API_021' }] } }), /eTag is stale/);
  assert.match(describeDxError({ status: 400, data: { localizedValue: 'ifMatchHeader missing' } }), /eTag/);
  assert.match(describeDxError({ status: 403, data: null }), /PegaRULES:PegaAPI/);
  // A gateway error page becomes advice, never raw HTML.
  const asleep = describeDxError({ status: 503, data: '<html><head><title>503 Service Temporarily Unavailable</title></head><body><h1>503</h1></body></html>' }, 'Authentication failed');
  assert.match(asleep, /^Authentication failed \(503\): Pega is not answering/);
  assert.doesNotMatch(asleep, /</);
  assert.equal(describeDxError({ status: 500, data: { message: '<html><head><title>Boom</title></head></html>' } }), 'Request failed (500): Boom');
});

test('an expired client-credentials token is renewed once and the call repeated', async () => {
  let tokens = 0;
  const seen: string[] = [];
  const fake = async (url: string | URL | Request, init: RequestInit = {}) => {
    if (String(url).endsWith('/oauth2/v1/token')) { tokens++; return new Response(JSON.stringify({ access_token: `tok-${tokens}` })); }
    const auth = (init.headers as Record<string, string>).Authorization;
    seen.push(auth);
    return auth === 'Bearer tok-1' ? new Response('{"error":"invalid_token"}', { status: 401 }) : new Response('{"ok":true}');
  };
  const config: PegaConfig = { ...defaultPegaConfig(), server: 'https://p.example', useProxy: false, grant: 'client_credentials', clientId: 'c', clientSecret: 's' };
  const client = new PegaClient(config, fake as typeof fetch, () => config);
  await client.authenticate();
  const response = await client.requestRaw('casetypes');
  assert.equal(response.status, 200);
  assert.equal(tokens, 2);
  assert.deepEqual(seen, ['Bearer tok-1', 'Bearer tok-2']);

  // Without a way to renew (or with other settings now) the 401 is returned as is.
  tokens = 0;
  const other = new PegaClient(config, fake as typeof fetch, () => ({ ...config, clientId: 'changed' }));
  await other.authenticate();
  assert.equal((await other.requestRaw('casetypes')).status, 401);
  assert.equal(tokens, 1);
});

test('publish answers that report a failure in a 200 body are recognised', () => {
  assert.equal(publishProblem(''), '');
  assert.equal(publishProblem('{"status":"success","message":"Component published"}'), '');
  assert.match(publishProblem('{"errorDetails":[{"message":"Ruleset CustomConstellation:01-01-01 is locked"}]}'), /locked: unlock it/);
  assert.match(publishProblem('{"status":"Failed","message":"Could not save rule"}'), /Could not save rule/);
  assert.match(publishProblem('com.pega.pegarules.pub.PRRuntimeException: boom'), /Exception/);
});

test("a publish stopped by Pega's lint shows the lint report, not the builder log", async () => {
  const report = 'StudioField.tsx\n  12:3  error  Do not nest ternary expressions  no-nested-ternary\n\n✖ 1 problem (1 error, 0 warnings)';
  const answer = { error: "Pega's lint (ESLint with the rules of Pega's starter project) stopped the publish.", lint: report, log: 'webpack noise' };
  const fake = async (url: string | URL | Request) => String(url).endsWith('/oauth2/v1/token') ? new Response('{"access_token":"t"}') : new Response(JSON.stringify(answer), { status: 500 });
  const config: PegaConfig = { ...defaultPegaConfig(), server: 'https://p.example', useProxy: false, grant: 'client_credentials', clientId: 'c', clientSecret: 's' };
  const client = new PegaClient(config, fake as typeof fetch, () => config);
  await client.authenticate();
  const error = await client.publishComponent({ componentKey: 'Org_Lib_Name', files: {}, rulesetName: 'R', rulesetVersion: '01-01-01' }).then(() => null, (reason: Error) => reason);
  assert.ok(error);
  const { text, report: shown } = splitLintReport(error.message);
  assert.match(text, /Publish failed \(500\): Pega's lint/);
  assert.equal(shown, report);
  assert.doesNotMatch(error.message, /webpack noise/);
  assert.deepEqual(splitLintReport('Publish failed (500): no such ruleset'), { text: 'Publish failed (500): no such ruleset', report: '' });
});

test('studio endpoints only answer the studio page (no DNS rebinding, other origins or cross-site calls)', async () => {
  const { fromStudio } = await import('./pega-proxy.ts');
  assert.equal(fromStudio({ host: '127.0.0.1:5173' }), true);
  assert.equal(fromStudio({ host: 'localhost:5173', origin: 'http://localhost:5173', 'sec-fetch-site': 'same-origin' }), true);
  assert.equal(fromStudio({ host: 'evil.example:5173' }), false);
  assert.equal(fromStudio({ host: '127.0.0.1:5173', origin: 'http://localhost:8080' }), false);
  assert.equal(fromStudio({ host: '127.0.0.1:5173', 'sec-fetch-site': 'same-site' }), false);
  assert.equal(fromStudio({ host: '127.0.0.1:5173', 'sec-fetch-site': 'cross-site' }), false);
});

// Record from Pega on a 26.1 Recipe app (sweep 2026-11-19): view metadata and resources.fields in Pega's own shape, trimmed.
const recipeView = (children: unknown[], fields: Record<string, unknown[]>, embedded: unknown[] = []) => ({
  data: { caseInfo: { caseTypeID: 'MyOrg-DIYRecipe-Work-RecipeCapture', content: { RecipeCompletenessScore: 80, CookingDetails: { TotalPreparationDuration: 45 } } } },
  uiResources: {
    root: { type: 'reference', config: { type: 'view', name: 'EnterRecipeDetails', context: 'caseInfo.content' } },
    resources: {
      views: {
        EnterRecipeDetails: [{ name: 'EnterRecipeDetails', type: 'View', classID: 'MyOrg-DIYRecipe-Work-RecipeCapture', config: { template: 'DefaultForm', NumCols: '2' }, children: [{ name: 'Fields', type: 'Region', children }] }],
        pyEdit: [{ name: 'pyEdit', type: 'View', classID: 'MyOrg-DIYRecipe-Data-CookingDetails', config: { template: 'DefaultForm' }, children: [{ name: 'Fields', type: 'Region', children: embedded }] }],
      },
      fields,
    },
  },
});
const caseClass = 'MyOrg-DIYRecipe-Work-RecipeCapture';

test('calculated fields (declare expression targets) are read-only: listed, never sent, never required', () => {
  const fields = parseFields(recipeView([
    { type: 'TextInput', config: { value: '@P .RecipeTitle', label: '@FL .RecipeTitle', required: true } },
    { type: 'Decimal', config: { value: '@P .RecipeCompletenessScore', label: '@FL .RecipeCompletenessScore', required: true } },
    { type: 'reference', config: { type: 'view', name: 'pyEdit', context: '.CookingDetails' } },
  ], {
    RecipeTitle: [{ classID: caseClass, type: 'Text', label: 'Recipe title' }],
    RecipeCompletenessScore: [{ classID: caseClass, type: 'Decimal', label: 'Recipe completeness score', isDeclarativeTarget: true }],
    CookingDetails: [{ classID: caseClass, type: 'Page', pageClass: 'MyOrg-DIYRecipe-Data-CookingDetails', label: 'Cooking details' }],
    CookingTime: [{ classID: 'MyOrg-DIYRecipe-Data-CookingDetails', type: 'Integer', label: 'Cooking time' }],
    TotalPreparationDuration: [{ classID: 'MyOrg-DIYRecipe-Data-CookingDetails', type: 'Integer', label: 'Total preparation duration', isDeclarativeTarget: true }],
  }, [
    { type: 'Integer', config: { value: '@P .CookingTime', label: '@FL .CookingTime' } },
    { type: 'Integer', config: { value: '@P .TotalPreparationDuration', label: '@FL .TotalPreparationDuration' } },
  ]));
  assert.deepEqual(fields.map(field => [field.property, !!field.readOnly, !!field.calculated, field.required]), [
    ['RecipeTitle', false, false, true],
    ['RecipeCompletenessScore', true, true, false],
    ['CookingDetails.CookingTime', false, false, false],
    ['CookingDetails.TotalPreparationDuration', true, true, false],
  ]);
  assert.deepEqual(toContent({ RecipeTitle: 'Soup', RecipeCompletenessScore: '99', 'CookingDetails.CookingTime': '30', 'CookingDetails.TotalPreparationDuration': '50' }, fields),
    { RecipeTitle: 'Soup', CookingDetails: { CookingTime: 30 } });
});

test('the view component\'s type wins over the property type (Currency, Percentage, Email, Phone, URL, DateTime, Time)', () => {
  const fields = parseFields(recipeView([
    { type: 'Currency', config: { value: '@P .EstimatedCost', label: '@FL .EstimatedCost' } },
    { type: 'Percentage', config: { value: '@P .SharingReadinessScore', label: '@FL .SharingReadinessScore' } },
    { type: 'Email', config: { value: '@P .AuthorEmail', label: '@FL .AuthorEmail' } },
    { type: 'Phone', config: { value: '@P .AuthorPhone', label: '@FL .AuthorPhone' } },
    { type: 'URL', config: { value: '@P .SourceLink', label: '@FL .SourceLink' } },
    { type: 'DateTime', config: { value: '@P .PlannedFor', label: '@FL .PlannedFor' } },
    { type: 'Time', config: { value: '@P .ServeAt', label: '@FL .ServeAt' } },
    { type: 'Integer', config: { value: '@P .Servings', label: '@FL .Servings' } },
  ], {
    EstimatedCost: [{ classID: caseClass, type: 'Decimal', label: 'Estimated cost' }],
    SharingReadinessScore: [{ classID: caseClass, type: 'Decimal', label: 'Sharing readiness score' }],
    AuthorEmail: [{ classID: caseClass, type: 'Text', label: 'Author email' }],
    AuthorPhone: [{ classID: caseClass, type: 'Text', label: 'Author phone' }],
    SourceLink: [{ classID: caseClass, type: 'Text', label: 'Source link' }],
    PlannedFor: [{ classID: caseClass, type: 'Date Time', label: 'Planned for' }],
    ServeAt: [{ classID: caseClass, type: 'TimeOfDay', label: 'Serve at' }],
    Servings: [{ classID: caseClass, type: 'Integer', label: 'Servings' }],
  }));
  assert.deepEqual(fields.map(field => [field.property, field.kind, field.type]), [
    ['EstimatedCost', 'input', 'Currency'], ['SharingReadinessScore', 'input', 'Percentage'], ['AuthorEmail', 'input', 'Email'], ['AuthorPhone', 'input', 'Phone'],
    ['SourceLink', 'input', 'URL'], ['PlannedFor', 'date', 'Date Time'], ['ServeAt', 'date', 'TimeOfDay'], ['Servings', 'input', 'Integer'],
  ]);
  // Money and percentages still go to Pega as numbers.
  assert.deepEqual(toContent({ EstimatedCost: '12.5', SharingReadinessScore: '80', Servings: '4', AuthorEmail: 'a@b.example' }, fields), { EstimatedCost: 12.5, SharingReadinessScore: 80, Servings: 4, AuthorEmail: 'a@b.example' });
});

test('a field shown with a custom Display as component records from its metadata (displayAs, choices)', () => {
  const choices = { records: [{ key: 'Beginner', value: 'Beginner' }, { key: 'Intermediate', value: 'Intermediate' }, { key: 'Advanced', value: 'Advanced' }] };
  const fields = parseFields(recipeView([
    { type: 'Studio_Fields_RecipeCaptureFormDifficulty', config: { value: '@P .DifficultyLevel', label: '@FL .DifficultyLevel', required: true } },
    { type: 'Studio_Fields_RecipeCaptureFormUnit', config: { value: '@P .TemperatureUnit', label: '@FL .TemperatureUnit' } },
    { type: 'Studio_Fields_RecipeCaptureFormRating', config: { value: '@P .RecipeRating', label: '@FL .RecipeRating' } },
    { type: 'Studio_Fields_RecipeCaptureFormNotes', config: { value: '@P .ChefNotes', label: '@FL .ChefNotes' } },
  ], {
    DifficultyLevel: [{ classID: caseClass, type: 'Text', label: 'Difficulty level', displayAs: 'pxDropdown', datasource: choices }],
    TemperatureUnit: [{ classID: caseClass, type: 'Text', label: 'Temperature unit', displayAs: 'pxRadioButtons', datasource: { records: [{ key: 'Celsius', value: 'Celsius' }, { key: 'Fahrenheit', value: 'Fahrenheit' }] } }],
    RecipeRating: [{ classID: caseClass, type: 'Integer', label: 'Recipe rating', displayAs: 'pxInteger' }],
    ChefNotes: [{ classID: caseClass, type: 'Text', label: 'Chef notes', datasource: { records: [{ key: 'Spicy', value: 'Spicy' }] } }],
  }));
  assert.deepEqual(fields.map(field => [field.property, field.kind, field.required, field.options]), [
    ['DifficultyLevel', 'select', true, ['Beginner', 'Intermediate', 'Advanced']],
    ['TemperatureUnit', 'radio', false, ['Celsius', 'Fahrenheit']],
    ['RecipeRating', 'input', false, []],
    // No displayAs, but choices: a picklist.
    ['ChefNotes', 'select', false, ['Spicy']],
  ]);
});

test('lists record as regions: a Data Reference list as a table and an embedded list, never sent', () => {
  const fields = parseFields(recipeView([
    { type: 'ObjectReference', config: { mode: 'multi', componentType: 'Table', label: '@FL .PairedRecipes', pagelistValue: '@P .PairedRecipes', referenceList: 'D_RecipeList', targetObjectClass: 'MyOrg-DIYRecipe-Work-RecipeCapture', targetObjectType: 'case' } },
    { type: 'EmbeddedDataMulti', config: { label: '@L Ingredients', pagelistValue: '@P .Ingredients', referenceList: '@P .Ingredients', renderMode: 'Table', columns: [{ type: 'reference', config: { name: 'pyPrimaryFields' } }] } },
    { type: 'TextInput', config: { value: '@P .RecipeTitle', label: '@FL .RecipeTitle' } },
  ], {
    PairedRecipes: [{ classID: caseClass, type: 'Page List', label: 'Paired recipes', pageClass: 'MyOrg-DIYRecipe-Work-RecipeCapture' }],
    Ingredients: [{ classID: caseClass, type: 'Page List', label: 'Ingredients', pageClass: 'MyOrg-DIYRecipe-Data-Ingredient' }],
    IngredientName: [{ classID: 'MyOrg-DIYRecipe-Data-Ingredient', type: 'Text' }],
    RecipeTitle: [{ classID: caseClass, type: 'Text', label: 'Recipe title' }],
  }));
  assert.deepEqual(fields.map(field => [field.property, field.label, field.kind, !!field.readOnly]), [
    ['PairedRecipes', 'Paired recipes', 'region', true], ['Ingredients', 'Ingredients', 'region', true], ['RecipeTitle', 'Recipe title', 'input', false],
  ]);
  assert.deepEqual(toContent({ PairedRecipes: [{ pyGUID: 'x' }], Ingredients: [], RecipeTitle: 'Soup' }, fields), { RecipeTitle: 'Soup' });
});
test("a list's columns are read as Pega's table heads them, so the canvas previews Pega's table (not an empty box)", async () => {
  const { pegaListRegion } = await import('./pega.ts');
  // Update Ingredients (Recipe Update) and the Ingredient class's pyPrimaryFields as Pega 26.1.1 stores them (get-rule,
  // 2026-12-20; first five of eleven fields), served as DX uiResources views.
  const view = recipeView([
    { type: 'EmbeddedDataMulti', config: { addEditAction: 'pyEdit', columns: [{ config: { inheritedProps: [{ prop: 'label', value: '@L Primary Fields' }], name: 'pyPrimaryFields', value: 'pyPrimaryFields' }, type: 'reference' }], displayAs: 'table', editMode: 'modal', label: '@FL .Ingredients', pagelistValue: '@P .Ingredients', targetObjectClass: 'MyOrg-DIYRecipe-Data-Ingredient' } },
    { type: 'TextInput', config: { label: '@FL .EditorNotes', value: '@P .EditorNotes' } },
  ], {
    Ingredients: [{ classID: caseClass, type: 'Page List', label: 'Ingredients', pageClass: 'MyOrg-DIYRecipe-Data-Ingredient' }],
    IngredientName: [{ classID: 'MyOrg-DIYRecipe-Data-Ingredient', type: 'Text', label: 'Ingredient name' }],
    Quantity: [{ classID: 'MyOrg-DIYRecipe-Data-Ingredient', type: 'Decimal', label: 'Quantity' }],
    UnitOfMeasure: [{ classID: 'MyOrg-DIYRecipe-Data-Ingredient', type: 'Text', label: 'Unit of measure' }],
    OptionalIngredient: [{ classID: 'MyOrg-DIYRecipe-Data-Ingredient', type: 'True-False', label: 'Optional ingredient' }],
    EditorNotes: [{ classID: caseClass, type: 'Text', label: 'Editor notes' }],
  }) as { uiResources: { resources: { views: Record<string, unknown> } } };
  view.uiResources.resources.views.pyPrimaryFields = [{ name: 'pyPrimaryFields', classID: 'MyOrg-DIYRecipe-Data-Ingredient', type: 'View', config: { template: 'DefaultForm' }, children: [{ name: 'Fields', type: 'Region', children: [
    { type: 'TextInput', config: { label: '@FL .IngredientName', value: '@P .IngredientName' } },
    { type: 'Decimal', config: { label: '@FL .Quantity', value: '@P .Quantity' } },
    { type: 'TextInput', config: { label: '@FL .UnitOfMeasure', value: '@P .UnitOfMeasure' } },
    { type: 'Checkbox', config: { caption: '@FL .OptionalIngredient', hideLabel: true, value: '@P .OptionalIngredient' } },
  ] }] }];
  const [list] = parseFields(view);
  assert.equal(list.kind, 'region');
  assert.equal(list.nodeOptions?.pegaList, 'Ingredient name\nQuantity\nUnit of measure\nOptional ingredient');
  const region = pegaListRegion(list);
  assert.deepEqual([region.kind, region.name, region.detail], ['region', 'Ingredients (.Ingredients)', 'Pega draws Ingredients here with its own list editor. Columns: Ingredient name | Quantity | Unit of measure | Optional ingredient']);
  const { pegaListOf } = await import('./pega.ts');
  assert.deepEqual(pegaListOf(region), { label: 'Ingredients', columns: ['Ingredient name', 'Quantity', 'Unit of measure', 'Optional ingredient'] });
  // A region recorded before the columns were read still previews Pega's table (without a header row); the person's
  // own content region does not.
  assert.deepEqual(pegaListOf({ ...region, detail: 'Pega draws Ingredients here with its own list editor.' }), { label: 'Ingredients', columns: [] });
  assert.equal(pegaListOf({ ...region, detail: 'Add your supporting text here.' }), null);
  // A table's own children are its columns; a hidden column is left out; a "|" or line break in a label stays one column.
  const table = recipeView([{ type: 'SimpleTable', config: { label: '@L Steps', referenceList: '@P .Steps' }, children: [{ type: 'Region', children: [
    { type: 'TextInput', config: { label: '@L Step | part', value: '@P .StepName' } },
    { type: 'TextInput', config: { label: '@L Hidden', value: '@P .Secret', visibility: false } },
    { type: 'Integer', config: { label: '@L Minutes\nneeded', value: '@P .Minutes' } },
  ] }] }], { Steps: [{ classID: caseClass, type: 'Page List', label: 'Steps', pageClass: 'MyOrg-DIYRecipe-Data-Step' }] });
  const [steps] = parseFields(table);
  assert.deepEqual(pegaListOf(pegaListRegion(steps))!.columns, ['Step / part', 'Minutes needed']);
  // Without targetObjectClass the list property's page class finds the same view.
  const bare = JSON.parse(JSON.stringify(view));
  delete bare.uiResources.resources.views[Object.keys(bare.uiResources.resources.views).find((name: string) => name !== 'pyPrimaryFields')!][0].children[0].children[0].config.targetObjectClass;
  assert.equal(parseFields(bare)[0].nodeOptions?.pegaList, 'Ingredient name\nQuantity\nUnit of measure\nOptional ingredient');
});

test('a wrong client ID or secret is named as that, not as an expired token', async () => {
  const refused = (body: unknown) => new PegaClient({ ...defaultPegaConfig(), server: 'https://p.example', useProxy: false, grant: 'client_credentials', clientId: 'id', clientSecret: 'old' }, (async () => new Response(JSON.stringify(body), { status: 401 })) as never).authenticate();
  await assert.rejects(refused({ errors: [{ ID: 'invalid_client', message: 'Client authentication failed ' }] }), (error: Error) => /does not accept this client ID and secret/.test(error.message) && !/expired/.test(error.message));
  await assert.rejects(refused({}), /missing or expired/);
});
