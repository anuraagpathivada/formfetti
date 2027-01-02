// A sample Pega server for the docs pictures: the studio's own proxy calls (/pega/…) are answered inside the headless
// page, so nothing reaches a real server. It has one case type (Recipe Capture: Enter Recipe Details, Upload Recipe
// Photos, then Get Approval beside Check Photo Rights) and one data page (D_RecipeList). Answers have the shape of Pega
// Infinity '26.1's DX API v2 as in src/dx-api.test.ts; the content is made up.
import type { Page } from 'playwright-core';
import { FLOW_NAME } from './docs-studio-kit.ts';

export const SAMPLE_SERVER = 'https://pega.example.com';
export const sampleConnection = { server: SAMPLE_SERVER, appPath: '/prweb', pegaVersion: '26.1', appAlias: 'recipe-app', useProxy: true, grant: 'client_credentials', clientId: 'SAMPLE-CLIENT-ID', clientSecret: 'sample' };
const CASE = 'ORG-Recipes-Work-RecipeCapture', CASE_ID = 'ORG-RECIPES-WORK RC-101';

const text = (property: string, label: string, required = false) => ({ type: 'TextInput', config: { value: `@P .${property}`, label, required } });
const pick = (property: string, label: string, options: string[]) => ({ type: 'Dropdown', config: { value: `@P .${property}`, label, datasource: { source: options.map(value => ({ key: value, value })) } } });
const whole = (property: string, label: string) => ({ type: 'Integer', config: { value: `@P .${property}`, label } });
const SCREENS: Record<string, { name: string; stage: string; fields: object[]; approval?: boolean }> = {
  EnterRecipeDetails: { name: 'Enter Recipe Details', stage: 'Recipe Intake', fields: [text('RecipeTitle', 'Recipe title', true), pick('CuisineType', 'Cuisine', ['Italian', 'Thai', 'Indian', 'Mexican']), { type: 'TextArea', config: { value: '@P .Summary', label: 'Summary' } }, pick('DietaryCategory', 'Dietary category', ['Vegetarian', 'Vegan', 'Gluten free']), { type: 'Date', config: { value: '@P .CapturedOn', label: 'Captured on' } }, pick('DifficultyLevel', 'Difficulty', ['Easy', 'Medium', 'Hard']), whole('PreparationTime', 'Preparation time (min)'), whole('CookingTime', 'Cooking time (min)'), whole('Servings', 'Servings')] },
  UploadRecipePhotos: { name: 'Upload Recipe Photos', stage: 'Recipe Intake', fields: [text('PhotoCaption', 'Photo caption'), pick('PhotoType', 'Photo type', ['Finished dish', 'Ingredients', 'Method'])] },
  GetApproval: { name: 'Get Approval', stage: 'Recipe Validation', approval: true, fields: [pick('ValidationResult', 'Validation result', ['Complete', 'Needs changes']), whole('CompletenessScore', 'Completeness score'), text('ValidationNotes', 'Validation notes')] },
  CheckPhotoRights: { name: 'Check Photo Rights', stage: 'Recipe Validation', fields: [text('PhotoOwner', 'Photo owner'), pick('RightsStatus', 'Rights', ['Cleared', 'Waiting'])] },
};
const STAGES = ['Recipe Intake', 'Recipe Validation', 'Recipe Collection'];
export const RECIPES = [['Lemon ricotta pasta', 'Italian', 'Dinner', 5], ['Green curry', 'Thai', 'Dinner', 4], ['Dal tadka', 'Indian', 'Lunch', 5], ['Mole poblano', 'Mexican', 'Dinner', 4], ['Roasted root vegetables', 'French', 'Side', 4]]
  .map(([RecipeName, CuisineType, MealType, RecipeRating], index) => ({ pyGUID: `recipe-${index + 1}`, RecipeName, CuisineType, MealType, RecipeRating }));

export async function samplePega(page: Page, options: { debug?: boolean } = {}) {
  const content: Record<string, unknown> = {};
  let open = ['EnterRecipeDetails'], status = 'New';
  const id = (action: string) => `ASSIGN-WORKLIST ${CASE_ID}!${action.toUpperCase()}`;
  const caseInfo = () => {
    const at = open.length ? STAGES.indexOf(SCREENS[open[0]].stage) : 2;
    return {
      ID: CASE_ID, businessID: 'RC-101', caseTypeID: CASE, name: FLOW_NAME, caseTypeName: FLOW_NAME, status, urgency: '10', owner: 'Sample Author', createdBy: 'Sample Author', createTime: '2026-12-01T09:30:00.000Z', lastUpdateTime: '2026-12-01T09:42:00.000Z',
      stageID: `PRIM${at}`, stageLabel: STAGES[at], content: { ...content, pyViewName: open[0] ?? '' },
      stages: STAGES.map((name, index) => ({ ID: `PRIM${index}`, name, type: 'Primary', visited_status: index < at ? 'completed' : index === at ? 'active' : 'future' })),
      assignments: open.map(action => ({ ID: id(action), name: SCREENS[action].name, processName: SCREENS[action].name, canPerform: 'true', assigneeInfo: { name: 'Sample Author', ID: 'sample', type: 'worklist' }, actions: [{ ID: action, name: SCREENS[action].name, type: 'FlowAction' }] })),
      availableActions: [{ ID: 'pyUpdateCaseDetails', name: 'Edit details', type: 'Case' }], availableProcesses: [], followers: [],
    };
  };
  const form = (action: string) => {
    const screen = SCREENS[action];
    const button = (name: string, jsAction: string) => ({ name, jsAction, actionID: action });
    return { data: { caseInfo: { ...caseInfo(), content: { ...content, pyViewName: action } } }, uiResources: {
      root: { type: 'reference', config: { type: 'view', name: action, context: 'caseInfo.content' } },
      resources: { views: { [action]: [{ name: action, classID: CASE, type: 'View', config: { template: 'DefaultForm' }, children: [{ name: 'Fields', type: 'Region', children: screen.fields }] }] }, fields: {} },
      actionButtons: screen.approval ? { main: [button('Approve', 'approveCase')], secondary: [button('Reject', 'rejectCase')] } : { main: [button('Submit', 'finishAssignment')], secondary: [button('Cancel', 'cancelAssignment')] },
    } };
  };
  await page.route(url => url.pathname.startsWith('/pega/'), async route => {
    const request = route.request(), url = new URL(request.url()), method = request.method();
    const path = decodeURIComponent(url.pathname);
    const send = (json: unknown, code = 200) => route.fulfill({ status: code, json: json as object, headers: { etag: '20261201T094200.000 GMT', 'x-pega-etag': '20261201T094200.000 GMT', 'x-pega-version': '26.1.2' } });
    if (/oauth2.*token/.test(path)) return send({ access_token: 'sample', token_type: 'bearer', expires_in: 3600 });
    const call = path.split('/application/v2/')[1] ?? path;
    if (options.debug) console.log(method, call);
    if (call === 'data_views/D_pxBootstrapConfig') return send({ data: [{ pyConfigJSON: '{"staticContentServer":"https://pega.example.com/c11n/26.1.2-100000/react/prod/"}' }] });
    if (/^data_views\/[^/]+\/metadata$/.test(call) && !call.includes('D_RecipeList')) return send({ fields: [] });
    if (call === 'data_objects') return send({ dataObjects: [] });
    if (call === 'data_views/D_pyWorkHistory') return send({ data: [] });
    if (call === 'casetypes') return send({ applicationIsConstellationCompatible: true, caseTypes: [{ ID: CASE, name: FLOW_NAME }], applicationCaseTypes: [{ ID: CASE, name: FLOW_NAME }] });
    if (call === `casetypes/${CASE}`) return send({ localizedValue: 'Resource not found' }, 404);
    if (call === `casetypes/${CASE}/actions/Create`) return send(form('EnterRecipeDetails'));
    if (call === 'cases' && method === 'POST') return send({ ID: CASE_ID, data: { caseInfo: caseInfo() } }, 201);
    if (/^cases\/[^/]+$/.test(call)) return send({ data: { caseInfo: caseInfo() } });
    const view = /^cases\/.+\/views\/(\w+)$/.exec(call)?.[1];
    if (view && SCREENS[view]) return send(form(view));
    const step = Object.keys(SCREENS).find(action => call.includes(id(action)));
    if (step && method === 'PATCH') {
      Object.assign(content, (request.postDataJSON() as { content?: object } | null)?.content ?? {});
      open = step === 'EnterRecipeDetails' ? ['UploadRecipePhotos'] : step === 'UploadRecipePhotos' ? ['GetApproval', 'CheckPhotoRights'] : open.filter(action => action !== step);
      if (!open.length) status = 'Resolved-Completed';
      return send({ data: { caseInfo: caseInfo() }, ...(open.length ? { nextAssignmentInfo: { ID: id(open[0]) } } : {}) });
    }
    if (step) return send(form(step));
    if (call === 'data_views/D_RecipeList') return send({ data: RECIPES, resultCount: RECIPES.length, totalCount: RECIPES.length, hasMoreResults: false, fetchDateTime: '2026-12-01T09:42:00.000Z', queryStats: {} });
    if (call.startsWith('data_views/D_RecipeList/')) return send(call.endsWith('count') ? { totalCount: RECIPES.length } : { fields: Object.keys(RECIPES[0]).map(ID => ({ ID, name: ID, dataType: 'Text' })) });
    return send({ errorClassification: 'Not found', localizedValue: 'Not part of the sample server' }, 404);
  });
}

/** Signs in to the sample server through Connect to Pega (the page must have been opened with samplePega on). */
export async function connectSample(page: Page) {
  await page.getByRole('button', { name: /Connect to Pega/ }).first().click();
  const fill = async (label: string, value: string) => page.getByLabel(label, { exact: true }).first().fill(value);
  await fill('Pega server URL', SAMPLE_SERVER);
  await page.getByRole('button', { name: 'Client credentials', exact: true }).click();
  await fill('Client ID', 'SAMPLE-CLIENT-ID');
  await fill('Client secret', 'sample');
  await fill('Application alias', 'recipe-app').catch(() => {});
  await page.getByRole('button', { name: /^(Connect|Sign in)/ }).last().click();
  await page.waitForTimeout(1500);
}
