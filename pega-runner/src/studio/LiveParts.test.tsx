import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { PreviewNode, PreviewPayload } from './ConstellationPreview';

let mockTemplates: Record<string, unknown> = {};
jest.mock('./design', () => ({
  getDesign: () => null, subscribe: () => () => undefined,
  getTemplate: (name: string) => mockTemplates[name] ?? null,
  isStudioTemplateName: (name: unknown) => typeof name === 'string' && /^[A-Za-z][A-Za-z0-9]*_[A-Za-z][A-Za-z0-9]*_[A-Za-z][A-Za-z0-9]*$/.test(name),
  DesignDrawn: jest.requireActual('react').createContext(false)
}));
(globalThis as any).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
// eslint-disable-next-line import/first
import { templateComponent } from './StudioTemplate';
// eslint-disable-next-line import/first
import ConstellationPreview, { validPreview } from './ConstellationPreview';
// eslint-disable-next-line import/first
import { liveKindOf, loadAllPages } from './LiveParts';
// eslint-disable-next-line import/first
import { runTarget } from './StudioInteractive';

let next = 0;
const n = (kind: string, props: Partial<PreviewNode> = {}, children: PreviewNode[] = []): PreviewNode => ({
  id: `l${++next}`, kind, name: kind, text: '', detail: '', tone: 'neutral', gap: 16, padding: 0, width: 0, height: 0,
  marginTop: 0, marginBottom: 0, x: 0, y: 0, w: 0, align: 'stretch', value: 0, required: false, variant: '',
  color: '', background: '', borderColor: '', property: '', options: {}, ...props, children
});
const preview = (root: PreviewNode): PreviewPayload => ({
  type: 'studio-preview', version: 1, name: 'Live parts', dark: false, theme: {},
  page: { background: '#ffffff', foreground: '#18181b', muted: '#71717a', border: '#e4e4e7', primary: '#c2410c' },
  themeCss: '', css: '', root
});
const tableData = { spec: { kind: 'datatable', title: 'Recipes', caption: '', fields: ['RecipeName', 'Cuisine'], labels: ['Name', 'Cuisine'], limit: 2, aggregate: 'count', chartType: 'bar' }, dataPage: 'D_RecipeList', parameters: '{"cuisine":"@P .CuisineType"}' } as const;

function fakePega(values: Record<string, unknown>) {
  const calls: { data: unknown[][]; rest: string[]; local: unknown[][] } = { data: [], rest: [], local: [] };
  (window as any).PCore = {
    getConstants: () => ({ CASE_INFO: { CASE_INFO_ID: 'caseInfo.ID', AVAILABLEACTIONS: 'caseInfo.availableActions' }, PUB_SUB_EVENTS: {} }),
    getDataPageUtils: () => ({ getDataAsync: async (...args: unknown[]) => { calls.data.push(args); return { data: [{ RecipeName: 'Pho', Cuisine: 'Vietnamese' }, { RecipeName: 'Pad thai', Cuisine: 'Thai' }], pageNumber: 1, pageSize: 2, totalCount: 5 }; } }),
    getRestClient: () => ({ invokeCustomRestApi: async (path: string) => { calls.rest.push(path); return { data: { data: { caseInfo: { ID: 'MYORG-APP-WORK RC-7', businessID: 'RC-7', name: 'Lemon cake', status: 'Open', content: {} } } } }; } }),
  };
  const getPConnect = () => ({
    getValue: (path: string) => values[path],
    getContextName: () => 'app/primary_3/workarea_1',
    getPageReference: () => 'caseInfo.content',
    getStateProps: () => ({ a: '.RecipeTitle' }),
    getConfigProps: () => ({}),
    getActionsApi: () => ({ updateFieldValue: () => undefined, openLocalAction: (...args: unknown[]) => calls.local.push(args) }),
  });
  return { calls, getPConnect };
}

afterEach(() => { delete (window as any).PCore; mockTemplates = {}; });

test('which runtime draws a part live follows the published template (studio.ts editableFormFiles)', () => {
  expect(liveKindOf(n('datatable', { data: tableData as never }))).toBe('data');
  expect(liveKindOf(n('datatable'))).toBe(''); // not bound: drawn as designed (sample)
  expect(liveKindOf(n('casesummary'))).toBe('case');
  expect(liveKindOf(n('todo', { data: { ...tableData, spec: { ...tableData.spec, kind: 'todo' } } as never }))).toBe('data'); // a data page wins
  expect(liveKindOf(n('casepreview'))).toBe(''); // the sample, unless bound to a case ID property
  expect(liveKindOf(n('casepreview', { caseProperty: 'OtherCase' }))).toBe('case');
  expect(liveKindOf(n('button'))).toBe('interactive');
  expect(liveKindOf(n('heading'))).toBe('');
});

test('a progress bar or ring with "Stage progress of the case" shows the open case\'s stages (src/pega-bound-display.ts)', async () => {
  expect(liveKindOf(n('progress', { options: { stageProgress: true } }))).toBe('case');
  expect(liveKindOf(n('progressring', { options: { stageProgress: true } }))).toBe('case');
  expect(liveKindOf(n('progress'))).toBe(''); // its sample, or a bound property
  const { getPConnect } = fakePega({ 'caseInfo.ID': 'MYORG-APP-WORK RC-7' });
  const stages = [{ ID: 'PRIM0', name: 'Create', type: 'Primary', visited_status: 'completed' }, { ID: 'PRIM1', name: 'Review', type: 'Primary', visited_status: 'completed' },
    { ID: 'PRIM2', name: 'Cook', type: 'Primary', visited_status: 'active' }, { ID: 'PRIM3', name: 'Share', type: 'Primary', visited_status: '' }, { ID: 'ALT1', name: 'Rejected', type: 'Alternate', visited_status: '' }];
  (window as any).PCore.getRestClient = () => ({ invokeCustomRestApi: async () => ({ data: { data: { caseInfo: { ID: 'MYORG-APP-WORK RC-7', name: 'Lemon cake', status: 'Open', stageID: 'PRIM2', stages, content: {} } } } }) });
  render(<ConstellationPreview payload={preview(n('column', {}, [n('progress', { text: 'Recipe progress', value: 10, options: { stageProgress: true } })]))} pegaConnect={getPConnect} notes={false} />);
  // Two of the four primary stages are completed (the alternate stage does not count).
  await waitFor(() => expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50'));
  expect(screen.getByText('Recipe progress')).toBeInTheDocument();
});

test('a payload with a data part or a bound case preview is accepted; a bad data page or property is refused', () => {
  expect(validPreview(preview(n('column', {}, [n('datatable', { data: tableData as never }), n('casepreview', { caseProperty: 'Other.CaseID' })])))).toBe(true);
  expect(validPreview(preview(n('column', {}, [n('datatable', { data: { ...tableData, dataPage: 'D_X; drop' } as never })])))).toBe(false);
  expect(validPreview(preview(n('column', {}, [n('casepreview', { caseProperty: '.x y' })])))).toBe(false);
});

test('in a published template, case widgets, data parts and buttons run live with the view\'s PConnect (R9–R11)', async () => {
  const { calls, getPConnect } = fakePega({ '.RecipeTitle': 'Pho', '.CuisineType': 'Asian', 'caseInfo.ID': 'MYORG-APP-WORK RC-7', 'caseInfo.availableActions': [{ ID: 'pyUpdateCaseDetails', name: 'Edit details', type: 'Case' }] });
  mockTemplates = { Studio_Forms_Live: preview(n('column', {}, [
    n('input', { text: 'Recipe title', property: 'RecipeTitle' }),
    n('casesummary', { text: 'Sample case | S-1 | New', detail: 'Owner | Sample owner' }),
    n('datatable', { text: 'Recipes', detail: 'Name,Cuisine\nSample,Sample', data: tableData as never }),
    n('button', { text: 'Edit details', detail: 'action:pyUpdateCaseDetails' }),
  ])) };
  const Form = templateComponent('Studio_Forms_Live');
  render(<Form getPConnect={getPConnect as never} />);
  // Case widget: the open case through Pega's rest client, not the design's sample.
  await waitFor(() => expect(screen.getByText('Lemon cake')).toBeInTheDocument());
  expect(calls.rest[0]).toBe('/api/application/v2/cases/MYORG-APP-WORK%20RC-7?viewType=none');
  expect(screen.queryByText('Sample case')).toBeNull();
  // Data part: the data page in the view's context, "@P .CuisineType" read from the case, one page with Pega's total.
  await waitFor(() => expect(screen.getByText('Pad thai')).toBeInTheDocument());
  expect(calls.data[0]).toEqual(['D_RecipeList', 'app/primary_3/workarea_1', { cuisine: 'Asian' }, { pageNumber: 1, pageSize: 2 }, null, { additionalApiParams: { includeTotalCount: true } }]);
  expect(screen.getByText(/Showing 2 of 5/)).toBeInTheDocument();
  // Button: runs its case action on the open case.
  fireEvent.click(screen.getByRole('button', { name: 'Edit details' }));
  // As Pega's own Actions menu (React SDK CaseViewActionsMenu): the case's available action spread in, so Pega titles
  // the dialog with its name (live 2026-11-28, 26.1.1).
  expect(calls.local[0]).toEqual(['pyUpdateCaseDetails', { ID: 'pyUpdateCaseDetails', name: 'Edit details', type: 'express', containerName: 'modal' }]);
});

test('selected items bound to a list: the records in it, and × hands the list without that record to the step form', async () => {
  const { getPConnect } = fakePega({ '.PairedRecipes': [{ RecipeName: 'Pho' }, { RecipeName: 'Laksa' }], '.CuisineType': 'Asian' });
  const chips = { ...tableData, spec: { ...tableData.spec, kind: 'selecteditems', fields: ['RecipeName'], labels: [], list: { property: 'PairedRecipes', keyField: 'RecipeName' } } };
  const written: unknown[][] = [];
  render(<ConstellationPreview payload={preview(n('column', {}, [n('selecteditems', { text: 'selected', data: chips as never })]))} pegaConnect={getPConnect} onValue={(...args) => written.push(args)} notes={false} />);
  await waitFor(() => expect(screen.getByText('Pho')).toBeInTheDocument());
  expect(screen.queryByText('Pad thai')).toBeNull(); // on the data page, not in the list
  fireEvent.click(screen.getByRole('button', { name: 'Remove Pho' }));
  expect(written).toEqual([['PairedRecipes', ['Laksa']]]); // records not on the page stay in the list
});

test('a toast set to show after an action appears when a button runs (through Pega\'s pub/sub), with the reason when it cannot', async () => {
  const { getPConnect } = fakePega({ 'caseInfo.ID': 'MYORG-APP-WORK RC-7' });
  // Pega's pub/sub as its React SDK components call it: subscribe(type, callback, id), unsubscribe(type, id), publish(type, payload).
  const subscribers = new Map<string, Map<string, (payload: unknown) => void>>();
  (window as any).PCore.getPubSubUtils = () => ({
    subscribe: (type: string, callback: (payload: unknown) => void, id: string) => { if (!subscribers.has(type)) subscribers.set(type, new Map()); subscribers.get(type)!.set(id, callback); },
    unsubscribe: (type: string, id: string) => subscribers.get(type)?.delete(id),
    publish: (type: string, payload: unknown) => subscribers.get(type)?.forEach(callback => callback(payload)),
  });
  render(<ConstellationPreview payload={preview(n('column', {}, [
    n('button', { text: 'Edit details', detail: 'action:pyUpdateCaseDetails' }),
    n('button', { text: 'Elsewhere', detail: 'action:Escalate' }),
    n('toast', { text: 'Done', detail: 'The action opened.', options: { show: 'action' } }),
    n('toast', { text: 'Could not run', detail: 'Sample reason', options: { show: 'failure' } }),
  ]))} pegaConnect={getPConnect} notes={false} />);
  expect(screen.queryByText('Done')).toBeNull(); // hidden until an action runs
  fireEvent.click(screen.getByRole('button', { name: 'Edit details' }));
  expect(await screen.findByText('Done')).toBeInTheDocument();
  expect(screen.queryByText('Could not run')).toBeNull(); // it ran
  // Not while the case is being created (a modal context): the failure toast shows Pega's reason.
  (window as any).PCore.getPubSubUtils().publish('constellation-studio-action-result', { ok: false, label: 'Elsewhere', message: 'Case actions open on the case page.' });
  expect(await screen.findByText('Could not run')).toBeInTheDocument();
  expect(screen.getAllByText('Case actions open on the case page.').length).toBeGreaterThan(0);
});

test('a data part waits for an "@P" parameter the case has no value for yet', async () => {
  const { calls, getPConnect } = fakePega({ '.RecipeTitle': 'Pho' });
  render(<ConstellationPreview payload={preview(n('column', {}, [n('datatable', { text: 'Recipes', data: tableData as never })]))} pegaConnect={getPConnect} notes={false} />);
  expect(screen.getByText(/Waiting for \.CuisineType on the case/)).toBeInTheDocument();
  await act(async () => undefined);
  expect(calls.data).toEqual([]);
});

test('without Pega (the studio\'s preview) the same parts draw as designed', () => {
  render(<ConstellationPreview payload={preview(n('column', {}, [n('button', { text: 'Edit details', detail: 'action:pyUpdateCaseDetails' }), n('datatable', { text: 'Recipes', detail: 'Name,Cuisine\nSample row,Sample', data: tableData as never })]))} notes={false} />);
  expect(screen.getByText('Sample row')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Edit details' })).toBeInTheDocument();
});

test('every record of a data page is read page by page by totalCount, never past it (probe 13)', async () => {
  const pages: unknown[][] = [];
  (window as any).PCore = { getDataPageUtils: () => ({ getDataAsync: async (...args: unknown[]) => {
    pages.push(args);
    const { pageNumber, pageSize } = args[3] as { pageNumber: number; pageSize: number };
    const all = Array.from({ length: 5 }, (_, index) => ({ pyGUID: `G-${index + 1}` }));
    // hasMoreResults false although more rows exist: Pega 26.1.1 did this live (probe 13), so it is ignored.
    return { data: all.slice((pageNumber - 1) * pageSize, pageNumber * pageSize), totalCount: 5, hasMoreResults: false };
  } }) };
  expect(await loadAllPages('D_RecipeList', 'app/primary_1', {}, 500, 2)).toHaveLength(5);
  expect(pages.map(args => (args[3] as { pageNumber: number }).pageNumber)).toEqual([1, 2, 3]);
  expect(await loadAllPages('D_RecipeList', 'app/primary_1', {}, 3, 2)).toHaveLength(3); // the cap
});

test('a case action neither the case nor its open step offers is refused with a reason, not opened (live 2026-11-29, RC-17003: Pega\'s dialog had no way out)', () => {
  const { calls, getPConnect } = fakePega({
    'caseInfo.ID': 'MYORG-APP-WORK RC-7',
    'caseInfo.availableActions': [{ ID: 'pyUpdateCaseDetails', name: 'Edit details', type: 'Case' }],
    'caseInfo.assignments': [{ ID: 'ASSIGN-WORKLIST RC-7!APPROVE', actions: [{ ID: 'pyApproval', name: 'Approve' }] }],
  });
  const pConnect = getPConnect() as never;
  expect(runTarget({ type: 'action', value: 'No_Such_Action' }, 'Broken', pConnect)).toBe('This case does not offer the action No_Such_Action.');
  expect(calls.local).toEqual([]);
  // The open step's own action still opens (Pega lists it on the assignment, not in the case's actions).
  expect(runTarget({ type: 'action', value: 'pyApproval' }, 'Approve', pConnect)).toBe('');
  expect(calls.local[0]).toEqual(['pyApproval', { containerName: 'modal', type: 'express' }]);
});
