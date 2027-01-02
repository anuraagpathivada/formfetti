import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PegaClient, defaultPegaConfig } from './pega.ts';
import { catalogServer, dataObjectsOf, dataPageNamesIn, listDataPageOf, listDataViewOf, loadCatalog, mergeProperties, metadataDataPage, metadataProperties } from './pega-catalog.ts';

// Shapes as returned by Infinity 26.1.1 (data_views/{ID}/metadata and casetypes/{ID}/actions/Create).
const listMeta = {
  classID: 'MyOrg-DIYRecipe-Work-RecipeCapture', structure: 'List', isQueryable: true, name: 'Recipe Capture List',
  fields: [
    { fieldID: 'CuisineType', name: 'Cuisine type', dataType: 'Text', description: 'The culinary tradition.' },
    { fieldID: 'DietaryCategory', name: 'Dietary category', dataType: 'Text', fieldType: 'Picklist', source: { type: 'List', availableValues: [{ value: 'Vegan', displayValue: 'Vegan' }, { value: 'Vegetarian', displayValue: 'Vegetarian' }] } },
    { fieldID: 'pyID', name: 'Case ID', dataType: 'Text' },
    { fieldID: 'bad name', name: 'x' },
  ],
};
const createView = {
  uiResources: {
    root: { type: 'reference', config: { name: 'Create', type: 'view' } },
    resources: { views: { Create: [{ name: 'Create', type: 'View', config: { template: 'DefaultForm' }, children: [{ name: 'A', type: 'Region', children: [
      { type: 'TextInput', config: { value: '@P .RecipeTitle', label: 'Recipe title' } },
      { type: 'Dropdown', config: { value: '@P .Chef', label: 'Chef', datasource: { name: 'D_ChefList' } } },
    ] }] }] } },
  },
};

test('properties, data pages and references are read from Pega metadata', () => {
  assert.equal(listDataPageOf({ id: 'MyOrg-DIYRecipe-Work-RecipeCapture', name: 'Recipe Capture' }), 'D_RecipeCaptureList');
  const props = metadataProperties(listMeta, 'Recipe Capture');
  assert.deepEqual(props.map(item => [item.id, item.label, item.system]), [['CuisineType', 'Cuisine type', false], ['DietaryCategory', 'Dietary category', false], ['pyID', 'Case ID', true]]);
  assert.deepEqual(props[1].options, ['Vegan', 'Vegetarian']);
  assert.deepEqual(metadataDataPage('D_pyWorkHistory', { name: 'Case history', structure: 'List', isQueryable: false, parameters: [{ name: 'CaseInstanceKey' }], fields: [{ fieldID: 'pxTimeCreated' }] }),
    { id: 'D_pyWorkHistory', label: 'Case history', className: '', structure: 'List', queryable: false, parameters: ['CaseInstanceKey'], fields: ['pxTimeCreated'] });
  assert.deepEqual(dataPageNamesIn(createView), ['D_ChefList']);
  const merged = mergeProperties([[{ id: 'pyID', label: 'pyID', type: 'input', caseTypes: ['A'], options: [], description: '', system: true }], props, [{ id: 'CuisineType', label: 'CuisineType', type: 'input', caseTypes: ['Recipe Update'], options: [], description: '', system: false }]]);
  assert.deepEqual(merged.map(item => item.id), ['CuisineType', 'DietaryCategory', 'pyID']); // own properties first
  assert.deepEqual(merged[0].caseTypes, ['Recipe Capture', 'Recipe Update']);
  assert.equal(merged[2].label, 'Case ID'); // the descriptive label wins
  assert.equal(catalogServer({ server: 'https://Pega.example/ ', appPath: '/prweb/' }), 'https://pega.example/prweb');
});

test('loadCatalog combines list data pages, create forms and standard data pages with read-only calls only', async () => {
  const calls: string[] = [];
  const fake = async (url: string | URL | Request, init: RequestInit = {}) => {
    const path = String(url).replace('https://p.example/prweb/api/application/v2/', '');
    calls.push(`${init.method ?? 'GET'} ${path}`);
    const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
    if (path === 'data_views/D_RecipeCaptureList/metadata') return reply(200, listMeta);
    if (path.startsWith('casetypes/MyOrg-DIYRecipe-Work-RecipeCapture/actions/Create')) return reply(200, createView);
    if (path === 'data_views/D_ChefList/metadata') return reply(200, { name: 'Chefs', structure: 'List', fields: [{ fieldID: 'Name' }] });
    if (path === 'data_views/D_pyMyWorkList/metadata') return reply(200, { name: 'Work List', structure: 'List', fields: [] });
    return reply(404, 'Resource not found');
  };
  const client = new PegaClient({ ...defaultPegaConfig(), server: 'https://p.example', useProxy: false, grant: 'token', accessToken: 't' }, fake as typeof fetch);
  await client.authenticate();
  const catalog = await loadCatalog(client, [{ id: 'MyOrg-DIYRecipe-Work-RecipeCapture', name: 'Recipe Capture' }, { id: 'MyOrg-DIYRecipe-Work-Gone', name: 'Gone' }], 'srv');
  assert.ok(calls.every(call => call.startsWith('GET ')), calls.join('\n'));
  assert.deepEqual(catalog.dataPages.map(item => item.id), ['D_ChefList', 'D_pyMyWorkList', 'D_RecipeCaptureList']);
  assert.deepEqual(catalog.properties.filter(item => !item.system).map(item => item.id), ['Chef', 'CuisineType', 'DietaryCategory', 'RecipeTitle']);
  assert.equal(catalog.properties.find(item => item.id === 'RecipeTitle')?.label, 'Recipe title');
});

test('data pages come from Pega\'s own discovery, GET data_objects (plan C6; live P0.4); the naming convention only where Pega names none', async () => {
  const answer = { dataObjects: [
    { classID: 'MyOrg-DIYRecipe-Work-RecipeCapture', dataObjectID: 'RecipeCapture', defaultListDataView: 'D_RecipeIntakeList', isDefaultListDataViewQueryable: true },
    { classID: 'MyOrg-DIYRecipe-Data-Recipe', dataObjectID: 'Recipe', defaultListDataView: 'D_RecipeList', isDefaultListDataViewQueryable: false },
    { classID: 'MyOrg-DIYRecipe-Data-Broken', dataObjectID: 'Broken', defaultListDataView: 'not a data page' },
  ] };
  assert.deepEqual(dataObjectsOf(answer).map(item => [item.defaultListDataView, item.queryable]), [['D_RecipeIntakeList', true], ['D_RecipeList', false]]);
  assert.deepEqual(dataObjectsOf({}), []);
  const objects = dataObjectsOf(answer);
  assert.equal(listDataViewOf({ id: 'myorg-diyrecipe-work-recipecapture', name: 'Recipe Capture' }, objects), 'D_RecipeIntakeList');
  assert.equal(listDataViewOf({ id: 'MyOrg-DIYRecipe-Work-Sharing', name: 'Sharing' }, objects), 'D_SharingList');
  const calls: string[] = [];
  const fake = async (url: string | URL | Request, init: RequestInit = {}) => {
    const path = String(url).replace('https://p.example/prweb/api/application/v2/', '');
    calls.push(`${init.method ?? 'GET'} ${path}`);
    const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
    if (path === 'data_objects') return reply(200, answer);
    if (path === 'data_views/D_RecipeIntakeList/metadata') return reply(200, listMeta);
    if (path === 'data_views/D_RecipeList/metadata') return reply(200, { name: 'Recipes', structure: 'List', fields: [{ fieldID: 'RecipeName' }] });
    return reply(404, 'Resource not found');
  };
  const client = new PegaClient({ ...defaultPegaConfig(), server: 'https://p.example', useProxy: false, grant: 'token', accessToken: 't' }, fake as typeof fetch);
  await client.authenticate();
  const catalog = await loadCatalog(client, [{ id: 'MyOrg-DIYRecipe-Work-RecipeCapture', name: 'Recipe Capture' }], 'srv');
  assert.ok(calls.every(call => call.startsWith('GET ')), calls.join('\n'));
  assert.ok(!calls.includes('GET data_views/D_RecipeCaptureList/metadata'), 'no guessed name when Pega names the list');
  assert.deepEqual(catalog.dataPages.map(item => item.id), ['D_RecipeIntakeList', 'D_RecipeList']);
  // A data object's fields are not case properties.
  assert.ok(!catalog.properties.some(item => item.id === 'RecipeName'));
  assert.ok(catalog.properties.some(item => item.id === 'CuisineType'), 'case properties from the case type\'s list data view');
});

test('when the metadata of the list Pega names cannot be read, loadCatalog falls back to D_<CaseType>List', async () => {
  const calls: string[] = [];
  const fake = async (url: string | URL | Request, init: RequestInit = {}) => {
    const path = String(url).replace('https://p.example/prweb/api/application/v2/', '');
    calls.push(`${init.method ?? 'GET'} ${path}`);
    const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
    if (path === 'data_objects') return reply(200, { dataObjects: [{ classID: 'MyOrg-DIYRecipe-Work-RecipeCapture', defaultListDataView: 'D_RecipeIntakeList' }] });
    if (path === 'data_views/D_RecipeIntakeList/metadata') return reply(403, { localizedValue: 'No access' });
    if (path === 'data_views/D_RecipeCaptureList/metadata') return reply(200, listMeta);
    return reply(404, 'Resource not found');
  };
  const client = new PegaClient({ ...defaultPegaConfig(), server: 'https://p.example', useProxy: false, grant: 'token', accessToken: 't' }, fake as typeof fetch);
  await client.authenticate();
  const catalog = await loadCatalog(client, [{ id: 'MyOrg-DIYRecipe-Work-RecipeCapture', name: 'Recipe Capture' }], 'srv');
  assert.ok(calls.includes('GET data_views/D_RecipeIntakeList/metadata'), 'Pega\'s name first');
  assert.ok(calls.every(call => call.startsWith('GET ')), calls.join('\n'));
  assert.ok(catalog.dataPages.some(item => item.id === 'D_RecipeCaptureList'));
  assert.ok(!catalog.dataPages.some(item => item.id === 'D_RecipeIntakeList'));
  assert.ok(catalog.properties.some(item => item.id === 'CuisineType'), 'case properties from the fallback list');
});

test('property and data page suggestions filter while typing: names starting with the text first, then name or hint containing it', async () => {
  const { filterSuggestions } = await import('./pega-catalog.ts');
  const items = [
    { value: 'CookingDetails.CookingTime', hint: 'Cooking time · Integer' },
    { value: 'RecipeTitle', hint: 'Recipe title · Text' },
    { value: 'PairedRecipes', hint: 'Paired recipes · Recipe' },
    { value: 'Difficulty', hint: 'Text' },
  ];
  assert.deepEqual(filterSuggestions(items, '').map(item => item.value), items.map(item => item.value));
  assert.deepEqual(filterSuggestions(items, '.recipe').map(item => item.value), ['RecipeTitle', 'PairedRecipes']);
  assert.deepEqual(filterSuggestions(items, 'cooking time').map(item => item.value), ['CookingDetails.CookingTime']);
  assert.deepEqual(filterSuggestions(items, 'zzz'), []);
  assert.equal(filterSuggestions(Array.from({ length: 500 }, (_, index) => ({ value: `P${index}`, hint: '' })), '').length, 200);
});

test('typing {. in a text offers properties: the placeholder before the caret is found and replaced whole', async () => {
  const { placeholderAt, insertPlaceholder, placeholdersIn } = await import('./pega-catalog.ts');
  assert.deepEqual(placeholderAt('Welcome {.Cust', 14), { start: 8, typed: 'Cust' });
  assert.deepEqual(placeholderAt('Welcome {.', 10), { start: 8, typed: '' });
  assert.equal(placeholderAt('Welcome {.Name} and', 19), null);
  assert.equal(placeholderAt('Welcome', 7), null);
  assert.deepEqual(insertPlaceholder('Welcome {.Cust!', 8, 14, 'Customer.FirstName'), { text: 'Welcome {.Customer.FirstName}!', caret: 29 });
  assert.deepEqual(insertPlaceholder('Hi {.Cu}, bye', 3, 7, 'CustomerName'), { text: 'Hi {.CustomerName}, bye', caret: 18 });
  assert.deepEqual(placeholdersIn('Hi {.A.B}, {.C} {D}'), ['A.B', 'C']);
});

test("metadataProperties keeps Pega's maxLength; mergeProperties keeps the strictest", () => {
  // As D_RecipeCaptureList's metadata reads on 26.1.1 (get-data-view-metadata, 2026-11-30).
  const meta = { fields: [
    { category: 'Recipe Capture', displayAs: 'pxTextInput', fieldID: 'CuisineType', fieldType: 'Text (single line)', name: 'Cuisine type', maxLength: 256, dataType: 'Text' },
    { displayAs: 'pxInteger', fieldID: 'EstimatedCookingTime', fieldType: 'Integer', name: 'Estimated cooking time', dataType: 'Integer' },
    { fieldID: 'Odd', name: 'Odd', dataType: 'Text', maxLength: 'lots' },
  ] };
  const props = metadataProperties(meta, 'Recipe Capture');
  assert.equal(props.find(item => item.id === 'CuisineType')!.maxLength, 256);
  assert.equal('maxLength' in props.find(item => item.id === 'EstimatedCookingTime')!, false);
  assert.equal('maxLength' in props.find(item => item.id === 'Odd')!, false, 'only a positive whole number counts');
  const merged = mergeProperties([props, metadataProperties({ fields: [{ fieldID: 'CuisineType', name: 'Cuisine type', dataType: 'Text', maxLength: 64 }] }, 'Other')]);
  assert.equal(merged.find(item => item.id === 'CuisineType')!.maxLength, 64);
});
