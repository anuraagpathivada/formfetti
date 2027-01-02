import { allowedCall, startDxBridge, validRequest } from './dx-bridge';

const request = (extra: Record<string, unknown> = {}) => ({ type: 'studio-dx-request', id: 'r1', method: 'GET', path: 'cases/O-W%20C-1?viewType=none', ...extra });

test('only relative DX v2 requests from the studio are accepted', () => {
  expect(validRequest(request())).toBe(true);
  expect(validRequest(request({ method: 'PATCH', body: { content: {} }, ifMatch: '"20261113T1"' }))).toBe(true);
  expect(validRequest(request({ path: '/cases/X' }))).toBe(false);
  expect(validRequest(request({ path: 'https://evil.example/x' }))).toBe(false);
  expect(validRequest(request({ path: 'cases/../../prweb/PRRestService' }))).toBe(false);
  expect(validRequest(request({ path: 'cases/X#frag' }))).toBe(false);
  expect(validRequest(request({ path: 'cases/%2e%2e/%2E%2E/prweb/PRRestService' }))).toBe(false);
  expect(validRequest(request({ path: 'cases/%252e%252e/x' }))).toBe(false);
  expect(validRequest(request({ path: 'cases/.%2e/x' }))).toBe(false);
  expect(validRequest(request({ path: 'cases/%2f%2fevil' }))).toBe(false);
  expect(validRequest(request({ path: 'cases/%5c..' }))).toBe(false);
  expect(validRequest(request({ path: 'cases/%E0%A4%A' }))).toBe(false);
  expect(validRequest(request({ path: 'cases/O-W%20C-1?viewType=none' }))).toBe(true);
  expect(validRequest(request({ method: 'OPTIONS' }))).toBe(false);
  expect(validRequest(request({ body: [1, 2] }))).toBe(false);
  expect(validRequest(request({ id: '' }))).toBe(false);
  expect(validRequest({ ...request(), type: 'studio-design' })).toBe(false);
});

test('answers studio requests with status, data and eTag using the signed-in session; ignores other origins', async () => {
  const invoke = jest.fn().mockResolvedValue({ status: 200, data: { data: { caseInfo: { ID: 'C-1' } } }, headers: { etag: '"E1"' } });
  (globalThis as any).PCore = { getRestClient: () => ({ invokeCustomRestApi: invoke }), getEnvironmentInfo: () => ({ getOperatorName: () => 'Ada' }), getPCoreVersion: () => '26.1.1' };
  startDxBridge();
  const replies: any[] = [];
  const source = { postMessage: (message: unknown) => replies.push(message) };
  window.dispatchEvent(new MessageEvent('message', { origin: 'http://evil.example', data: request(), source: source as any }));
  window.dispatchEvent(new MessageEvent('message', { origin: 'http://127.0.0.1:5173', data: request({ method: 'PATCH', path: 'assignments/A-1/actions/Go?viewType=none', body: { content: {} }, ifMatch: '"E0"' }), source: source as any }));
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(invoke).toHaveBeenCalledWith('/api/application/v2/assignments/A-1/actions/Go?viewType=none', { method: 'PATCH', body: { content: {} }, headers: { 'If-Match': '"E0"' }, withoutDefaultHeaders: false }, '');
  expect(replies).toEqual([{ type: 'studio-dx-response', id: 'r1', status: 200, data: { data: { caseInfo: { ID: 'C-1' } } }, eTag: '"E1"' }]);

  invoke.mockRejectedValueOnce({ response: { status: 409, data: { errorDetails: [] } } });
  window.dispatchEvent(new MessageEvent('message', { origin: 'http://localhost:5173', data: request({ id: 'r2' }), source: source as any }));
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(replies[1]).toMatchObject({ id: 'r2', status: 409, data: { errorDetails: [] } });

  window.dispatchEvent(new MessageEvent('message', { origin: 'http://localhost:5173', data: { type: 'studio-dx-ping' }, source: source as any }));
  expect(replies[2]).toEqual({ type: 'studio-dx-ready', operator: 'Ada' });

  // A call outside the allow list never reaches Pega and gets a plain 403.
  window.dispatchEvent(new MessageEvent('message', { origin: 'http://localhost:5173', data: request({ id: 'r3', method: 'PUT', path: 'data/D_pxRuleService', body: {} }), source: source as any }));
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(replies[3]).toMatchObject({ id: 'r3', status: 403 });
  expect(replies[3].data.errorDetails[0].localizedValue).toMatch(/does not make this call/);
});

test('the bridge makes only the calls Record from Pega needs', () => {
  const ok: [string, string][] = [
    ['GET', 'casetypes'],
    ['GET', 'casetypes/MyOrg-App-Work-Case'],
    ['GET', 'casetypes/MyOrg-App-Work-Case/actions/Create?viewType=form'],
    ['POST', 'cases?viewType=form'],
    ['GET', 'cases/MYORG-APP-WORK%20C-1?viewType=page'],
    ['GET', 'cases/MYORG-APP-WORK%20C-1/views/pyDetails'],
    ['GET', 'assignments/ASSIGN-WORKLIST%20MYORG-APP-WORK%20C-1!FLOW/actions/Enter?viewType=form'],
    ['PATCH', 'assignments/ASSIGN-WORKLIST%20MYORG-APP-WORK%20C-1!FLOW/actions/Enter?viewType=form'],
    ['PUT', 'cases/MYORG-APP-WORK%20C-1/stages/ALT3'],
    ['POST', 'data_views/D_pyWorkHistory'],
    ['GET', 'data_views/D_RecipeList/metadata'],
  ];
  for (const [method, path] of ok) expect([method, path, allowedCall(method, path)]).toEqual([method, path, true]);
  const refused: [string, string][] = [
    ['PUT', 'data/D_pxRuleService?dataViewParameters=%7B%7D'],
    ['GET', 'data_views/D_pxRuleService?dataViewParameters=%7B%7D'],
    ['GET', 'data_views/D_pxSetBranchDevelopmentPreferences?dataViewParameters=%7B%7D'],
    ['POST', 'data_views/D_pzSomething'],
    ['DELETE', 'cases/MYORG-APP-WORK%20C-1'],
    ['DELETE', 'data/D_Recipe?dataViewParameters=%7B%7D'],
    ['PATCH', 'data/D_Recipe'],
    ['PATCH', 'cases/MYORG-APP-WORK%20C-1'],
    ['POST', 'messages'],
    ['PUT', 'cases/X/stages/Y/extra'],
    ['GET', 'casetypes/X/actions/Create/more'],
  ];
  for (const [method, path] of refused) expect([method, path, allowedCall(method, path)]).toEqual([method, path, false]);
});
