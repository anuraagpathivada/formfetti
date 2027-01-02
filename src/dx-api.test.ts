import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PegaClient, PegaError, defaultPegaConfig, withQuery } from './pega.ts';
import type { PegaConfig } from './pega.ts';
import {
  DxApi, actionButtonsOf, assignmentActionsOf, caseInfoOf, dataViewBody, dvFilter, dxEndpoint, dxEndpoints, fillPath,
  normalizeDataView, pathParams, tableToDetail, uiFieldsOf, validationErrorsOf,
} from './dx-api.ts';
import { methodHasBody, proxyRequestHeaders, proxyResponseHeaders } from './pega-proxy.ts';

interface Call { url: string; method: string; headers: Record<string, string>; body: unknown }
type Reply = { status?: number; body?: unknown; headers?: Record<string, string> };

/** Fake fetch: records calls and answers token requests plus a queue (or function) of DX replies. */
function harness(config: Partial<PegaConfig> = {}, replies: Reply[] | ((call: Call) => Reply) = []) {
  const calls: Call[] = [];
  const queue = Array.isArray(replies) ? [...replies] : null;
  const fake = async (url: string | URL | Request, init: RequestInit = {}) => {
    const call: Call = { url: String(url), method: init.method ?? 'GET', headers: { ...(init.headers as Record<string, string>) }, body: init.body };
    calls.push(call);
    if (call.url.endsWith('/oauth2/v1/token')) return new Response(JSON.stringify({ access_token: 'tok-1' }), { status: 200 });
    const reply = queue ? queue.shift() ?? {} : (replies as (call: Call) => Reply)(call);
    const text = reply.body === undefined ? '' : typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body);
    return new Response(reply.status === 204 ? null : text, { status: reply.status ?? 200, headers: reply.headers });
  };
  const client = new PegaClient({ ...defaultPegaConfig(), server: 'https://p.example', useProxy: false, grant: 'token', accessToken: 'tok-1', ...config }, fake as typeof fetch);
  const dx = new DxApi(client);
  const dxCalls = () => calls.filter(call => !call.url.endsWith('/token'));
  return { client, dx, calls, dxCalls };
}
const base = 'https://p.example/prweb/api/application/v2/';
const json = (call: Call) => JSON.parse(String(call.body));

test('fillPath encodes parameters and throws on missing ones', () => {
  assert.equal(fillPath('cases/{caseID}/tags/{tagID}', { caseID: 'ORG-APP-WORK L-1', tagID: 'a/b' }), 'cases/ORG-APP-WORK%20L-1/tags/a%2Fb');
  assert.throws(() => fillPath('cases/{caseID}', {}), /Missing path parameter "caseID"/);
  assert.throws(() => fillPath('cases/{caseID}', { caseID: '  ' }), PegaError);
  assert.deepEqual(pathParams('assignments/{assignmentID}/actions/{actionID}'), ['assignmentID', 'actionID']);
  assert.equal(withQuery('cases', { viewType: 'none', pageName: undefined, x: ['a b', 'c+d'] }), 'cases?viewType=none&x=a%20b&x=c%2Bd');
  assert.equal(withQuery('cases?a=1', { b: 2 }), 'cases?a=1&b=2');
  assert.equal(withQuery('cases', {}), 'cases');
});

test('endpoint catalogue is unique, well formed and documents If-Match', () => {
  const ids = dxEndpoints.map(item => item.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(dxEndpoints.length >= 50);
  for (const item of dxEndpoints) {
    assert.match(item.method, /^(GET|POST|PUT|PATCH|DELETE)$/);
    assert.ok(!item.path.startsWith('/') && item.summary, item.id);
    fillPath(item.path, Object.fromEntries(pathParams(item.path).map(name => [name, 'X'])));
  }
  assert.equal(dxEndpoint('assignments.action.perform').needsETag, true);
  assert.ok(dxEndpoint('cases.stages.next').verified);
  // Every endpoint was checked live on 26.1.1 or is documented as untested by having neither note.
  assert.deepEqual(dxEndpoints.filter(item => item.uncertain).map(item => item.id), []);
  assert.throws(() => dxEndpoint('nope'), /Unknown DX endpoint/);
  const groups = new Set(dxEndpoints.map(item => item.group));
  for (const group of ['Case types', 'Cases', 'Stages', 'Attachments', 'Followers', 'Related cases', 'Tags', 'Participants', 'Assignments', 'Data views', 'Messages', 'Portals']) assert.ok(groups.has(group as never), group);
});

test('requestRaw returns status, data, eTag, headers and duration without throwing', async () => {
  const { client, dxCalls } = harness({}, [{ status: 200, body: { ok: 1 }, headers: { ETag: '"20250101T000000.000 GMT"', 'X-Thing': 'y' } }, { status: 500, body: 'plain text' }]);
  await client.authenticate();
  const ok = await client.requestRaw('cases/X', { query: { viewType: 'page' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.data, { ok: 1 });
  assert.equal(ok.eTag, '"20250101T000000.000 GMT"');
  assert.equal(ok.headers['x-thing'], 'y');
  assert.equal(typeof ok.durationMs, 'number');
  assert.equal(dxCalls()[0].url, `${base}cases/X?viewType=page`);
  const failed = await client.requestRaw('cases/Y');
  assert.equal(failed.ok, false);
  assert.equal(failed.data, 'plain text');
});

test('requests carry Authorization, JSON content type, and x-pega-server only through the proxy', async () => {
  const direct = harness();
  await direct.client.authenticate();
  await direct.client.request('casetypes');
  const [call] = direct.dxCalls();
  assert.equal(call.headers.Authorization, 'Bearer tok-1');
  assert.equal(call.headers['Content-Type'], 'application/json');
  assert.equal(call.headers.Accept, 'application/json');
  assert.equal(call.headers['x-pega-server'], undefined);

  const proxied = harness({ useProxy: true, server: 'https://pega.example/ ' });
  await proxied.client.authenticate();
  await proxied.dx.getCaseTypes();
  const [viaProxy] = proxied.dxCalls();
  assert.equal(viaProxy.url, '/pega/prweb/api/application/v2/casetypes');
  assert.equal(viaProxy.headers['x-pega-server'], 'https://pega.example/');
});

test('an application alias that cannot go into the DX address is refused at Connect', async () => {
  const { appAliasProblem } = await import('./pega.ts');
  assert.equal(appAliasProblem(''), '');
  assert.equal(appAliasProblem('diy-recipe-tracker'), '');
  assert.match(appAliasProblem('DIY Recipe Tracker'), /not a URL alias/);
  assert.match(appAliasProblem('app.v2'), /not a URL alias/);
});

test('pilot P-3: DX calls name the connection\'s application (app/<alias>), the token does not', async () => {
  const aliased = harness({ appAlias: 'diy-recipe-tracker', grant: 'password', accessToken: '', username: 'u', password: 'p', clientId: 'c' });
  await aliased.client.authenticate();
  await aliased.dx.getCaseTypes();
  assert.equal(aliased.dxCalls()[0].url, 'https://p.example/prweb/app/diy-recipe-tracker/api/application/v2/casetypes');
  assert.ok(aliased.calls.some(call => call.url === 'https://p.example/prweb/PRRestService/oauth2/v1/token'));
});

test('not connected → PegaError before any fetch', async () => {
  const { dx, calls } = harness();
  await assert.rejects(dx.getCase('C-1'), /Not connected/);
  assert.equal(calls.length, 0);
});

test('case lifecycle: create, get with view options, perform action with If-Match, delete', async () => {
  const caseBody = { data: { caseInfo: { ID: 'ORG-APP-WORK L-1', caseTypeID: 'ORG-App-Work-Loan', status: 'New', stageID: 'PRIM0', stageLabel: 'Intake',
    assignments: [{ ID: 'ASSIGN-WORKLIST ORG-APP-WORK L-1!FLOW', name: 'Enter details', canPerform: 'true', actions: [{ ID: 'Enter', name: 'Enter details', type: 'Assignment' }] }],
    availableActions: [{ ID: 'pyUpdateCaseDetails', name: 'Edit details', type: 'Case' }], content: { Amount: 5 } } },
  nextAssignmentInfo: { ID: 'ASSIGN-WORKLIST ORG-APP-WORK L-1!FLOW' } };
  const { client, dx, dxCalls } = harness({}, [
    { status: 201, body: caseBody, headers: { etag: 'E1' } },
    { body: caseBody, headers: { etag: 'E2' } },
    { body: caseBody, headers: { etag: 'E3' } },
    { status: 200, body: {} },
  ]);
  await client.authenticate();
  const created = await dx.createCase({ caseTypeID: 'ORG-App-Work-Loan', content: { Amount: 5 }, parentCaseID: 'P-1', viewType: 'form' });
  assert.equal(created.eTag, 'E1');
  const info = caseInfoOf(created.data, created.eTag);
  assert.equal(info.id, 'ORG-APP-WORK L-1');
  assert.deepEqual(info.stage, { id: 'PRIM0', label: 'Intake' });
  assert.equal(info.assignments[0].canPerform, true);
  assert.equal(info.assignments[0].actions[0].id, 'Enter');
  assert.equal(info.availableActions[0].id, 'pyUpdateCaseDetails');
  assert.equal(info.nextAssignmentId, 'ASSIGN-WORKLIST ORG-APP-WORK L-1!FLOW');
  assert.equal(info.eTag, 'E1');
  assert.deepEqual(assignmentActionsOf(created.data), [{ id: 'Enter', name: 'Enter details', type: 'Assignment', assignmentId: 'ASSIGN-WORKLIST ORG-APP-WORK L-1!FLOW' }]);

  await dx.getCase(info.id, { viewType: 'page', pageName: 'pyDetails' });
  await dx.performCaseAction(info.id, 'pyUpdateCaseDetails', { content: { Amount: 6 } }, 'E2', { viewType: 'none' });
  await dx.deleteCase(info.id, 'E3');
  const [create, get, perform, del] = dxCalls();
  assert.equal(create.method, 'POST');
  assert.equal(create.url, `${base}cases?viewType=form`);
  assert.deepEqual(json(create), { caseTypeID: 'ORG-App-Work-Loan', content: { Amount: 5 }, parentCaseID: 'P-1' });
  assert.equal(get.url, `${base}cases/ORG-APP-WORK%20L-1?viewType=page&pageName=pyDetails`);
  assert.equal(perform.method, 'PATCH');
  assert.equal(perform.url, `${base}cases/ORG-APP-WORK%20L-1/actions/pyUpdateCaseDetails?viewType=none`);
  assert.equal(perform.headers['If-Match'], 'E2');
  assert.deepEqual(json(perform), { content: { Amount: 6 } });
  assert.equal(del.method, 'DELETE');
  assert.equal(del.headers['If-Match'], 'E3');
  assert.equal(del.body, undefined);
});

test('mandatory If-Match is enforced client-side (rejects, no request)', async () => {
  const { client, dx, dxCalls } = harness();
  await client.authenticate();
  await assert.rejects(dx.performAssignmentAction('A-1', 'Submit', { content: {} }, ''), (error: unknown) => error instanceof PegaError && error.status === 428);
  await assert.rejects(dx.nextStage('C-1', ''), /eTag/);
  assert.equal(dxCalls().length, 0);
});

test('assignment endpoints: get, action, submit, refresh, save, navigation', async () => {
  const { client, dx, dxCalls } = harness({}, () => ({ body: { data: {} }, headers: { etag: 'E' } }));
  await client.authenticate();
  const id = 'ASSIGN-WORKLIST ORG-APP-WORK L-1!FLOW';
  await dx.getAssignment(id, { viewType: 'form' });
  await dx.getAssignmentAction(id, 'Enter');
  await dx.performAssignmentAction(id, 'Enter', { content: { A: 1 }, pageInstructions: [{ instruction: 'APPEND', target: '.Items', content: { N: 1 } }] }, 'E9');
  await dx.refreshAssignmentAction(id, 'Enter', { content: { A: 2 } }, 'E9', '.A');
  await dx.saveAssignmentAction(id, 'Enter', { content: { A: 3 } }, 'E9');
  await dx.navigateAssignmentStep(id, 'Step2', { content: {} }, 'E9');
  const encoded = encodeURIComponent(id);
  assert.deepEqual(dxCalls().map(call => `${call.method} ${call.url.slice(base.length)}`), [
    `GET assignments/${encoded}?viewType=form`,
    `GET assignments/${encoded}/actions/Enter`,
    `PATCH assignments/${encoded}/actions/Enter`,
    `PATCH assignments/${encoded}/actions/Enter/refresh?refreshFor=.A`,
    `PATCH assignments/${encoded}/actions/Enter/save`,
    `PATCH assignments/${encoded}/navigation_steps/Step2`,
  ]);
  assert.deepEqual(json(dxCalls()[2]).pageInstructions[0].target, '.Items');
  assert.ok(dxCalls().slice(2).every(call => call.headers['If-Match'] === 'E9'));
});

test('case sub-resources: views, stages, history, followers, related, tags, participants', async () => {
  const { client, dx, dxCalls } = harness({}, () => ({ body: {} }));
  await client.authenticate();
  const c = 'C-1';
  await dx.getCaseView(c, 'pyDetails');
  await dx.refreshCaseView(c, 'pyDetails', { content: { A: 1 } }, 'E');
  await dx.getCaseAction(c, 'pyUpdateCaseDetails', { viewType: 'form' });
  await dx.refreshCaseAction(c, 'pyUpdateCaseDetails', {}, 'E');
  await dx.getStages(c);
  await dx.nextStage(c, 'E');
  await dx.jumpToStage(c, 'PRIM2', 'E');
  await dx.getCaseHistory(c);
  await dx.addFollowers(c, ['u1', 'u2']);
  await dx.removeFollower(c, 'u1');
  await dx.addRelatedCases(c, ['C-2']);
  await dx.removeRelatedCase(c, 'C-2');
  await dx.addTags(c, ['vip']);
  await dx.removeTag(c, 'vip');
  await dx.getParticipants(c);
  await dx.getParticipantRoles(c);
  await dx.removeParticipant(c, 'P1', 'E');
  await dx.replyToMessage('PEGASOCIAL M-1', 'Thanks');
  await dx.likeMessage('PEGASOCIAL M-1');
  await dx.likeMessage('PEGASOCIAL M-1', false);
  await dx.editMessage('PEGASOCIAL M-1', 'Fixed');
  await dx.searchMentions(c, 'rec');
  const lines = dxCalls().map(call => `${call.method} ${call.url.slice(base.length)}`);
  assert.deepEqual(lines, [
    'GET cases/C-1/views/pyDetails', 'PATCH cases/C-1/views/pyDetails/refresh', 'GET cases/C-1/actions/pyUpdateCaseDetails?viewType=form',
    'PATCH cases/C-1/actions/pyUpdateCaseDetails/refresh', 'GET cases/C-1/stages', 'POST cases/C-1/stages/next', 'PUT cases/C-1/stages/PRIM2',
    'POST data_views/D_pyWorkHistory', 'POST cases/C-1/followers', 'DELETE cases/C-1/followers/u1', 'POST cases/C-1/related_cases',
    'DELETE cases/C-1/related_cases/C-2', 'POST cases/C-1/tags', 'DELETE cases/C-1/tags/vip', 'GET cases/C-1/participants',
    'GET cases/C-1/participant_roles', 'DELETE cases/C-1/participants/P1',
    'POST messages', 'POST messages/PEGASOCIAL%20M-1/likes', 'DELETE messages/PEGASOCIAL%20M-1/likes', 'PUT messages/PEGASOCIAL%20M-1',
    'GET mentions?context=C-1&mentionsType=Users&searchFor=rec&listSize=5',
  ]);
  assert.deepEqual(json(dxCalls()[lines.indexOf('POST messages')]), { context: 'PEGASOCIAL M-1', parentMessageId: 'PEGASOCIAL M-1', message: 'Thanks' });
  const bodyOf = (line: string) => json(dxCalls()[lines.indexOf(line)]);
  assert.deepEqual(bodyOf('POST cases/C-1/followers'), { users: [{ ID: 'u1' }, { ID: 'u2' }] });
  assert.deepEqual(bodyOf('POST cases/C-1/related_cases'), { cases: [{ ID: 'C-2' }] });
  assert.deepEqual(bodyOf('POST cases/C-1/tags'), { tags: [{ Name: 'vip' }] });
  assert.deepEqual(bodyOf('PUT messages/PEGASOCIAL%20M-1'), { message: 'Fixed' });
});

test('attachment upload sends multipart without forcing a JSON content type; link/list/delete', async () => {
  const { client, dx, dxCalls } = harness({}, [{ status: 201, body: { ID: 'TEMP-1' } }, { body: {} }, { body: { attachments: [] } }, { body: {} }, { body: {} }]);
  await client.authenticate();
  const uploaded = await dx.uploadAttachment(new Blob(['hello'], { type: 'text/plain' }), 'hello.txt');
  assert.equal(uploaded.data.ID, 'TEMP-1');
  await dx.linkAttachments('C-1', [{ type: 'File', category: 'File', ID: 'TEMP-1' }]);
  await dx.getAttachments('C-1', true);
  await dx.deleteAttachment('LINK-ATTACHMENT C-1!1');
  await dx.getAttachmentCategories('C-1', 'File');
  const [upload, link, list, del, categories] = dxCalls();
  assert.equal(upload.url, `${base}attachments/upload`);
  assert.ok(upload.body instanceof FormData);
  assert.equal(((upload.body as FormData).get('content') as File).name, 'hello.txt');
  assert.equal(upload.headers['Content-Type'], undefined);
  assert.equal(upload.headers.Authorization, 'Bearer tok-1');
  assert.deepEqual(json(link), { attachments: [{ type: 'File', category: 'File', ID: 'TEMP-1' }] });
  assert.equal(list.url, `${base}cases/C-1/attachments?includeThumbnails=true`);
  assert.equal(del.url, `${base}attachments/LINK-ATTACHMENT%20C-1!1`);
  assert.equal(categories.url, `${base}cases/C-1/attachment_categories?type=File`);
});

test('data views: query body, count drops paging, metadata, legacy GET, worklist and operator conventions', async () => {
  const { client, dx, dxCalls } = harness({}, () => ({ body: { data: [] } }));
  await client.authenticate();
  const query = { parameters: { Region: 'EU' }, select: ['pyID', { field: 'Customer.Name' }], filter: dvFilter({ pyStatusWork: 'Open' }), sortBy: [{ field: 'pyID', type: 'DESC' as const }], paging: { pageNumber: 2, pageSize: 25 }, useExtendedTimeout: true };
  await dx.queryDataView('D_Cases', query);
  await dx.countDataView('D_Cases', query);
  await dx.getDataViewMetadata('D_Cases');
  await dx.getDataView('D_Customer', { CustomerID: 'C 1' });
  await dx.getWorklist();
  await dx.getOperator();
  await dx.updateDataView('D_Savable', { Name: 'x' }, { ID: 1 });
  const [q, count, meta, legacy, worklist, operator, update] = dxCalls();
  assert.equal(q.method, 'POST');
  assert.equal(q.url, `${base}data_views/D_Cases`);
  assert.deepEqual(json(q), {
    dataViewParameters: { Region: 'EU' },
    query: { select: [{ field: 'pyID' }, { field: 'Customer.Name' }], filter: { filterConditions: { F1: { lhs: { field: 'pyStatusWork' }, comparator: 'EQ', rhs: { value: 'Open' } } }, logic: 'F1' }, sortBy: [{ field: 'pyID', type: 'DESC' }] },
    paging: { pageNumber: 2, pageSize: 25 }, useExtendedTimeout: true,
  });
  assert.equal(count.url, `${base}data_views/D_Cases/count`);
  assert.equal(json(count).paging, undefined);
  assert.equal(meta.url, `${base}data_views/D_Cases/metadata`);
  assert.equal(legacy.method, 'GET');
  assert.equal(legacy.url, `${base}data_views/D_Customer?CustomerID=C%201`);
  assert.equal(worklist.url, `${base}data_views/D_pyMyWorkList`);
  assert.deepEqual(json(worklist), { dataViewParameters: {}, paging: { pageNumber: 1, pageSize: 50 } });
  assert.equal(operator.url, `${base}data_views/D_OperatorID`);
  assert.equal(update.method, 'PATCH');
  assert.deepEqual(json(update), { dataViewParameters: { ID: 1 }, data: { Name: 'x' } });
});

test('dvFilter and dataViewBody helpers', () => {
  assert.deepEqual(dvFilter([['Amount', 'GT', 100], ['Note', 'IS_NULL']], 'OR'), {
    filterConditions: { F1: { lhs: { field: 'Amount' }, comparator: 'GT', rhs: { value: 100 } }, F2: { lhs: { field: 'Note' }, comparator: 'IS_NULL' } },
    logic: 'F1 OR F2',
  });
  assert.deepEqual(dataViewBody({}), { dataViewParameters: {} });
  assert.deepEqual(dataViewBody({ filter: dvFilter({}) }), { dataViewParameters: {} });
});

test('data view normalisation and studio table detail text', () => {
  const table = normalizeDataView({
    data: [
      { pyID: 'L-1', Customer: { Name: 'Doe, Jane', Address: { City: 'Paris' } }, Notes: 'line1\nline2', Amount: 5, links: { x: 1 } },
      { pyID: 'L-2', Customer: { Name: 'Al' }, Tags: ['a', 'b'], Flag: true, pxObjClass: 'ORG-Data-X' },
    ],
    pageNumber: 1, pageSize: 2, totalCount: 7,
  }, ['Amount', 'pyID']);
  assert.deepEqual(table.columns, ['Amount', 'pyID', 'Customer.Name', 'Customer.Address.City', 'Notes', 'Tags', 'Flag']);
  assert.equal(table.rows[0]['Customer.Address.City'], 'Paris');
  assert.equal(table.total, 7);
  assert.equal(table.hasMore, true);
  assert.equal(tableToDetail(table, { columns: ['pyID', 'Customer.Name', 'Notes', 'Tags', 'Flag'] }), 'ID, Name, Notes, Tags, Flag\nL-1, Doe Jane, line1 line2, , \nL-2, Al, , a b, true');
  assert.equal(tableToDetail(table, { maxRows: 0 }).split('\n').length, 1);

  assert.deepEqual(normalizeDataView({ data: [], hasMoreResults: false, resultCount: 0 }), { columns: [], rows: [], total: 0, hasMore: false });
  assert.deepEqual(normalizeDataView({ pyUserIdentifier: 'ada', pyUserName: 'Ada' }).rows, [{ pyUserIdentifier: 'ada', pyUserName: 'Ada' }]);
  assert.deepEqual(normalizeDataView({ data: { pyUserName: 'Ada' } }).columns, ['pyUserName']);
  assert.deepEqual(normalizeDataView([{ a: 1 }]).columns, ['a']);
  assert.deepEqual(normalizeDataView(null), { columns: [], rows: [] });
});

test('DX validation errors map to friendly PegaError with details', async () => {
  const errorBody = {
    errorClassification: 'Validation fail', localizedValue: 'Validation failed: Errors Detected.',
    errorDetails: [
      { message: 'Error_Validation_Fail', localizedValue: 'Value cannot be blank', erroneousInputOutputIdentifier: '.FirstName', erroneousInputOutputFieldInPage: '.FirstName' },
      { message: 'Error_Validation_Fail', localizedValue: 'Amount: must be positive', erroneousInputOutputIdentifier: '.Amount', messageParameters: ['0'] },
    ],
  };
  const { client, dx } = harness({}, [{ status: 422, body: errorBody }, { status: 412, body: '' }, { status: 401, body: '<html><body>Login</body></html>' }]);
  await client.authenticate();
  const error = await dx.performAssignmentAction('A-1', 'Submit', { content: {} }, 'E').catch(caught => caught) as PegaError;
  assert.ok(error instanceof PegaError);
  assert.equal(error.status, 422);
  assert.equal(error.message, 'Submit an assignment action failed (422): FirstName: Value cannot be blank; Amount: must be positive');
  assert.equal(error.details[0].field, 'FirstName');
  assert.equal(error.details[0].key, 'Error_Validation_Fail');
  assert.deepEqual(error.details[1].parameters, ['0']);
  assert.deepEqual(validationErrorsOf(error), { FirstName: ['Value cannot be blank'], Amount: ['Amount: must be positive'] });
  await assert.rejects(dx.getCase('C-1'), /\(412\): The If-Match eTag is stale/);
  await assert.rejects(client.request('casetypes'), /Request failed \(401\): Login/);
});

test('generic call() drives any catalogue endpoint and never throws on HTTP errors', async () => {
  const { client, dx, dxCalls } = harness({}, [{ status: 404, body: { errorDetails: [{ localizedValue: 'No case' }] } }, { body: { ok: true } }]);
  await client.authenticate();
  const missing = await dx.call('cases.get', { params: { caseID: 'C 9' }, query: { viewType: 'none' } });
  assert.equal(missing.status, 404);
  assert.equal(missing.ok, false);
  await dx.call('cases.action.perform', { params: { caseID: 'C-1', actionID: 'A' }, body: { content: {} }, eTag: 'E5', headers: { 'x-origin-channel': 'Web' } });
  const [, perform] = dxCalls();
  assert.equal(perform.headers['If-Match'], 'E5');
  assert.equal(perform.headers['x-origin-channel'], 'Web');
  await assert.rejects(dx.call('cases.get', {}), /Missing path parameter/);
});

test('uiResources helpers: fields and action buttons', () => {
  const response = { uiResources: {
    root: { type: 'View', children: [{ type: 'TextInput', config: { value: '@P .FirstName', label: '@L First name', required: true } }] },
    resources: { fields: { FirstName: [{ type: 'Text' }] } },
    actionButtons: { main: [{ name: 'Submit', jsAction: 'finishAssignment', actionID: 'Enter' }], secondary: [{ name: 'Cancel', jsAction: 'cancelAssignment' }] },
  } };
  assert.deepEqual(uiFieldsOf(response).map(field => [field.property, field.label, field.required]), [['FirstName', 'First name', true]]);
  const buttons = actionButtonsOf(response);
  assert.equal(buttons.main[0].jsAction, 'finishAssignment');
  assert.equal(buttons.secondary[0].name, 'Cancel');
  assert.deepEqual(actionButtonsOf({}), { main: [], secondary: [] });
});

test('existing PegaClient helpers still work (createCase, submitAssignment)', async () => {
  const { client, dxCalls } = harness({}, [{ body: { data: { caseInfo: { ID: 'L-1', status: 'New', assignments: [{ ID: 'A-1' }] } } } }, { body: {} }]);
  await client.authenticate();
  assert.deepEqual((({ id, status, assignment }) => ({ id, status, assignment }))(await client.createCase('Loan', { A: 1 })), { id: 'L-1', status: 'New', assignment: 'A-1' });
  await client.submitAssignment('A-1', 'Go', { B: 2 }, 'E7');
  const [, submit] = dxCalls();
  assert.equal(submit.url, `${base}assignments/A-1/actions/Go?viewType=none`);
  assert.equal(submit.headers['If-Match'], 'E7');
});

test('proxy header rules: allow-list in, etag out, body methods', () => {
  const forwarded = proxyRequestHeaders({ authorization: 'Bearer t', 'if-match': 'E', 'content-type': 'multipart/form-data; boundary=x', cookie: 'secret', host: 'localhost', 'x-pega-server': 'https://p', 'accept-language': ['en', 'fr'] });
  assert.deepEqual(forwarded, { 'accept-language': 'en, fr', 'content-type': 'multipart/form-data; boundary=x', authorization: 'Bearer t', 'if-match': 'E' });
  const back = proxyResponseHeaders(new Headers({ ETag: 'E2', 'Content-Type': 'application/json', 'Set-Cookie': 'x=1', 'Content-Encoding': 'gzip' }));
  assert.deepEqual(back, { 'content-type': 'application/json', etag: 'E2', 'x-pega-etag': 'E2' });
  assert.deepEqual(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'].map(methodHasBody), [false, false, true, true, true, true]);
});

test('blueprint assignment views: pzCreateDetails → "@P .pyViewName" is followed, embedded-page fields are not offered, numbers are typed', async () => {
  const { toContent } = await import('./pega.ts');
  // Shape of a real Infinity 26.1.1 blueprint assignment (GET assignments/{ID}), trimmed.
  const response = {
    data: { caseInfo: { caseTypeID: 'Org-App-Work-Recipe', content: { pyViewName: 'EnterRecipeDetails', RecipeTitle: 'Soup', Servings: 2 } } },
    uiResources: {
      root: { type: 'reference', config: { type: 'view', name: 'pzCreateDetails', context: 'caseInfo.content' } },
      resources: {
        views: {
          pzCreateDetails: [{ name: 'pzCreateDetails', type: 'View', config: { template: 'OneColumn' }, children: [{ name: 'A', type: 'Region', children: [{ type: 'reference', config: { type: 'view', name: '@P .pyViewName' } }] }] }],
          EnterRecipeDetails: [{ name: 'EnterRecipeDetails', type: 'View', children: [{ type: 'Region', children: [
            { type: 'TextInput', config: { label: '@FL .RecipeTitle', value: '@P .RecipeTitle', required: true } },
            { type: 'EmbeddedDataMulti', config: { pagelistValue: '@P .Ingredients', columns: [{ type: 'reference', config: { name: 'pyPrimaryFields' } }] } },
            { type: 'reference', config: { type: 'view', name: 'pyPrimaryFields', context: '.CookingDetails' } },
            { type: 'Integer', config: { label: '@FL .Servings', value: '@P .Servings' } },
            { type: 'Dropdown', config: { label: '@FL .DifficultyLevel', value: '@P .DifficultyLevel' } },
            { type: 'Checkbox', config: { label: 'Vegetarian', value: '@P .Vegetarian' } },
          ] }] }],
          // Shared view: one variant per data class; only the CookingDetail one is on this form (embedded page .CookingDetails).
          pyPrimaryFields: [
            { name: 'pyPrimaryFields', classID: 'Org-App-Data-CookingDetail', type: 'View', children: [{ type: 'Region', children: [
              { type: 'TextInput', config: { label: '@FL .CookingDetailName', value: '@P .CookingDetailName' } },
              { type: 'Dropdown', config: { label: '@FL .DifficultyLevel', value: '@P .DifficultyLevel' } },
            ] }] },
            { name: 'pyPrimaryFields', classID: 'Org-App-Data-Ingredient', type: 'View', children: [{ type: 'TextInput', config: { value: '@P .IngredientName' } }] },
          ],
        },
        fields: {
          RecipeTitle: [{ classID: 'Org-App-Work-Recipe', type: 'Text', label: 'Recipe title' }], Servings: [{ classID: 'Org-App-Work-Recipe', type: 'Integer', label: 'Servings' }],
          // Same name in the case class and the embedded data class.
          DifficultyLevel: [{ classID: 'Org-App-Work-Recipe', type: 'Text', label: 'Difficulty level' }, { classID: 'Org-App-Data-CookingDetail', type: 'Text', label: 'Cooking difficulty' }],
          Vegetarian: [{ classID: 'Org-App-Work-Recipe', type: 'True-False', label: 'Vegetarian' }],
          CookingDetails: [{ classID: 'Org-App-Work-Recipe', type: 'Page', pageClass: 'Org-App-Data-CookingDetail', label: 'Cooking details' }],
          CookingDetailName: [{ classID: 'Org-App-Data-CookingDetail', type: 'Text', label: 'Cooking detail name' }],
          CookingTemperature: [{ classID: 'Org-App-Data-CookingDetail', type: 'Integer' }], IngredientName: [{ classID: 'Org-App-Data-Ingredient', type: 'Text' }],
        },
      },
    },
  };
  const fields = uiFieldsOf(response);
  assert.deepEqual(fields.map(field => [field.property, field.label, field.kind, field.type]), [
    ['RecipeTitle', 'Recipe title', 'input', 'Text'],
    // The embedded list keeps a region (Pega's list editor fills it); never sent.
    ['Ingredients', 'Ingredients', 'region', 'Page List'],
    ['CookingDetails.CookingDetailName', 'Cooking detail name', 'input', 'Text'],
    ['CookingDetails.DifficultyLevel', 'Cooking difficulty', 'select', 'Text'],
    ['Servings', 'Servings', 'input', 'Integer'],
    ['DifficultyLevel', 'Difficulty level', 'select', 'Text'],
    ['Vegetarian', 'Vegetarian', 'checkbox', 'True-False'],
  ]);
  assert.deepEqual(toContent({ RecipeTitle: 'Soup', 'CookingDetails.CookingDetailName': 'Oven', Servings: '4', DifficultyLevel: 'Easy', Vegetarian: true }, fields),
    { RecipeTitle: 'Soup', CookingDetails: { CookingDetailName: 'Oven' }, Servings: 4, DifficultyLevel: 'Easy', Vegetarian: true }, 'embedded page fields nest under their page');
  assert.deepEqual(toContent({ Servings: '4' }), { Servings: '4' }, 'without field types values are sent as entered');
});

test('a view with only a data-reference list yields a region for it (never the field catalogue of other classes)', () => {
  // Shape of "Upload Recipe Photos" on Infinity 26.1.1: an ObjectReference (multi-select of data records) and nothing else.
  const response = {
    data: { caseInfo: { caseTypeID: 'Org-App-Work-Recipe', content: { pyViewName: 'UploadRecipePhotos' } } },
    uiResources: {
      root: { type: 'reference', config: { type: 'view', name: 'pzCreateDetails' } },
      resources: {
        views: {
          pzCreateDetails: [{ name: 'pzCreateDetails', type: 'View', children: [{ type: 'Region', children: [{ type: 'reference', config: { type: 'view', name: '@P .pyViewName' } }] }] }],
          UploadRecipePhotos: [{ name: 'UploadRecipePhotos', type: 'View', classID: 'Org-App-Work-Recipe', children: [{ type: 'Region', children: [
            { type: 'ObjectReference', config: { label: '@FL .RecipePhotos', pagelistValue: '@P .RecipePhotos', referenceList: 'D_RecipePhotoList', mode: 'multi' } },
            { type: 'ObjectReference', config: { label: '@FL .MainPhoto', value: '@P .MainPhoto', referenceList: 'D_RecipePhotoList' } },
          ] }] }],
        },
        fields: {
          RecipePhotos: [{ classID: 'Org-App-Work-Recipe', type: 'Page List' }], MainPhoto: [{ classID: 'Org-App-Work-Recipe', type: 'Page' }],
          RecipePhotoTitle: [{ classID: 'Org-App-Data-RecipePhoto', type: 'Text' }], PhotoType: [{ classID: 'Org-App-Data-RecipePhoto', type: 'Text' }],
        },
      },
    },
  };
  assert.deepEqual(uiFieldsOf(response).map(field => [field.property, field.kind, field.readOnly]), [['RecipePhotos', 'region', true]]);
});

test('caseTypeFields falls back to the create action when GET casetypes/{ID} is 404 (Infinity 24+/26.1)', async () => {
  const view = { uiResources: { root: { type: 'reference', config: { name: 'Create', type: 'view' } }, resources: { views: { Create: [{ name: 'Create', type: 'View', config: { template: 'DefaultForm' }, children: [{ name: 'A', type: 'Region', children: [{ type: 'TextInput', config: { value: '@P .RecipeSharingTitle', label: 'Title' } }] }] }] } } } };
  const { client, dxCalls } = harness({}, [{ status: 404, body: 'Resource not found' }, { body: view }]);
  await client.authenticate();
  const fields = await client.caseTypeFields('MyOrg-App-Work-Share');
  assert.deepEqual(fields.map(field => field.property), ['RecipeSharingTitle']);
  assert.deepEqual(dxCalls().map(call => call.url), [`${base}casetypes/MyOrg-App-Work-Share`, `${base}casetypes/MyOrg-App-Work-Share/actions/Create`]);
  // Other errors are reported, not hidden behind the fallback.
  const failing = harness({}, [{ status: 401, body: { errorClassification: 'Unauthorized' } }]);
  await failing.client.authenticate();
  await assert.rejects(failing.client.caseTypeFields('X'), PegaError);
});

test('fields bound through a custom view template\'s settings are read (studio-published forms)', async () => {
  const { parseFields } = await import('./pega.ts');
  const data = {
    data: { caseInfo: { caseTypeID: 'MyOrg-App-Work-Recipe', content: {} } },
    uiResources: {
      root: { type: 'reference', config: { type: 'view', name: 'EnterRecipeDetails', context: 'caseInfo.content' } },
      resources: {
        fields: { RecipeTitle: [{ classID: 'MyOrg-App-Work-Recipe', type: 'Text', label: 'Recipe title' }], Servings: [{ classID: 'MyOrg-App-Work-Recipe', type: 'Integer' }], RestingTime: [{ classID: 'MyOrg-Data-Cooking', type: 'Integer', label: 'Resting time' }], CookingDetails: [{ classID: 'MyOrg-App-Work-Recipe', type: 'Page', pageClass: 'MyOrg-Data-Cooking' }] },
        views: { EnterRecipeDetails: [{ name: 'EnterRecipeDetails', type: 'View', classID: 'MyOrg-App-Work-Recipe', config: {
          template: 'Studio_Forms_RecipeCaptureForm', NumCols: '2',
          field1Value: '@P .RecipeTitle', field1Label: 'Recipe title', field1Required: true,
          field2Value: '@P .Servings', field2Label: 'Servings',
          field3Value: '@P .CookingDetails.RestingTime', field3Label: 'Resting time (min)',
          field4Value: '@P .CookingDetails', heading: 'Capture a recipe',
        }, children: [{ name: 'Fields', type: 'Region', children: [] }] }] },
      },
    },
  };
  const fields = parseFields(data);
  // The page itself (.CookingDetails) is not a field; types come from the field catalogue.
  assert.deepEqual(fields.map(field => [field.property, field.label, field.type, field.required]), [
    ['RecipeTitle', 'Recipe title', 'Text', true], ['Servings', 'Servings', 'Integer', false], ['CookingDetails.RestingTime', 'Resting time (min)', 'Integer', false],
  ]);
});

test('Pulse: posts put the case key in `context` and the feed is read by filterBy=context (live 26.1.1)', async () => {
  const { client, dx, dxCalls } = harness({}, () => ({ body: { entryCount: 1, messages: [{ ID: 'PEGASOCIAL M-4' }] } }));
  await client.authenticate();
  await dx.postMessage('ORG-APP-WORK C-1', 'Hello');
  const feed = await dx.getMessages('ORG-APP-WORK C-1');
  const [post, list] = dxCalls();
  assert.deepEqual(JSON.parse(String(post.body)), { context: 'ORG-APP-WORK C-1', message: 'Hello' });
  assert.equal(list.url, `${base}messages?filterBy=context&filterFor=ORG-APP-WORK%20C-1`);
  assert.equal(feed.data.messages?.length, 1);
});

test('data objects: open in a view, update, create and delete go to the data object endpoints', async () => {
  const { client, dx, dxCalls } = harness({}, () => ({ status: 200, body: { responseData: {} } }));
  await client.authenticate();
  await dx.openDataObject('D_Recipe', 'pyEdit', { pyGUID: 'g1' });
  await dx.updateDataObject('D_Recipe', { pyGUID: 'g1', FavoriteRecipe: true });
  await dx.createDataObject('D_Recipe', { RecipeName: 'Soup' });
  await dx.deleteDataObject('D_Recipe', { pyGUID: 'g1' });
  const calls = dxCalls().map(call => [call.method, call.url.replace('https://p.example/prweb/api/application/v2/', '').replace(/^.*api\/application\/v2\//, ''), call.body ? JSON.parse(String(call.body)) : null]);
  assert.deepEqual(calls, [
    ['POST', 'data_views/D_Recipe/views/pyEdit', { dataViewParameters: { pyGUID: 'g1' } }],
    ['PATCH', 'data/D_Recipe', { data: { pyGUID: 'g1', FavoriteRecipe: true }, pageInstructions: [] }],
    ['POST', 'data/D_Recipe', { data: { RecipeName: 'Soup' }, pageInstructions: [] }],
    ['DELETE', `data/D_Recipe?dataViewParameters=${encodeURIComponent(JSON.stringify({ pyGUID: 'g1' }))}`, null],
  ]);
});
