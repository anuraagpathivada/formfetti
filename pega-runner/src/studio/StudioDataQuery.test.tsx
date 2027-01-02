import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StudioData, pegaAct, useDataRows, useReload } from './StudioData';
import type { DataRequest, DataSpec } from './StudioData';

const rows = [{ pyLabel: 'Lemon cake', Cuisine: 'British', pzInsKey: 'W RC-1' }, { pyLabel: 'Pho', Cuisine: 'Vietnamese', pzInsKey: 'W RC-2' }];
const list: DataSpec = { kind: 'list', title: 'Recipes', caption: '', fields: ['pyLabel', 'Cuisine'], labels: [], limit: 2, aggregate: 'count', chartType: 'bar', pageSize: 2, filters: ['Cuisine'] };

test('Next reads the next page from the data page; a filter reads the first filtered page (Pega filters)', async () => {
  const asked: DataRequest[] = [];
  const query = jest.fn(async (request: DataRequest) => { asked.push(request); return { rows: [{ pyLabel: `Page ${request.pageNumber}`, Cuisine: 'Thai' }], total: 5 }; });
  render(<StudioData spec={list} state={{ status: 'ready', rows, live: true, total: 5 }} source='D_RecipeList' query={query} />);
  // The first page is what the target loaded: Pega is not asked again.
  expect(screen.getByText('Lemon cake')).toBeTruthy();
  expect(screen.getByText('Page 1 of 3')).toBeTruthy();
  expect(query).not.toHaveBeenCalled();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Next' })); });
  await waitFor(() => expect(screen.getByText('Page 2')).toBeTruthy());
  expect(asked[0]).toEqual({ pageNumber: 2, pageSize: 2 });
  expect(screen.getByText('Page 2 of 3')).toBeTruthy();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Filter by Cuisine' }), { target: { value: 'thai' } });
  expect(query).toHaveBeenCalledTimes(1); // typing alone asks nothing
  await act(async () => { fireEvent.keyDown(screen.getByRole('searchbox', { name: 'Filter by Cuisine' }), { key: 'Enter' }); });
  await waitFor(() => expect(asked).toHaveLength(2));
  expect(asked[1]).toEqual({ pageNumber: 1, pageSize: 2, filter: { filterConditions: { T1: { lhs: { field: 'Cuisine' }, comparator: 'CONTAINS', rhs: { value: 'thai' }, ignoreCase: true } }, logic: 'T1' } });
  // Clear goes back to the rows the target loaded.
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Clear' })); });
  expect(screen.getByText('Lemon cake')).toBeTruthy();
});

test('without a query (the design sample) the part pages and filters the rows it has', () => {
  render(<StudioData spec={{ ...list, pageSize: 1 }} state={{ status: 'ready', rows, live: false }} />);
  expect(screen.getByText('Page 1 of 2')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByText('Pho')).toBeTruthy();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Filter by Cuisine' }), { target: { value: 'brit' } });
  fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
  expect(screen.getByText('Lemon cake')).toBeTruthy();
  expect(screen.queryByText('Pho')).toBeNull();
});

test('a search shows matching rows of the data page; each result opens its case', async () => {
  const opened: string[] = [];
  const query = jest.fn(async () => ({ rows: [rows[1]] }));
  const search: DataSpec = { kind: 'search', title: 'Find a recipe', caption: 'Recipe name…', fields: ['pyLabel', 'Cuisine'], labels: [], limit: 10, aggregate: 'count', chartType: 'bar', action: 'open', actionField: '', filters: ['pyLabel', 'Cuisine'] };
  render(<StudioData spec={search} state={{ status: 'ready', rows: [], live: true }} source='D_RecipeList' query={query} act={target => { opened.push(target); }} />);
  expect(screen.getByText(/Type what you are looking for/)).toBeTruthy();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Find a recipe' }), { target: { value: 'pho' } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Search' })); });
  await waitFor(() => expect(screen.getByText('Pho')).toBeTruthy());
  expect(query).toHaveBeenCalledWith({ pageNumber: 1, pageSize: 10, filter: { filterConditions: { T1: { lhs: { field: 'pyLabel' }, comparator: 'CONTAINS', rhs: { value: 'pho' }, ignoreCase: true }, T2: { lhs: { field: 'Cuisine' }, comparator: 'CONTAINS', rhs: { value: 'pho' }, ignoreCase: true } }, logic: 'T1 OR T2' } });
  fireEvent.click(screen.getByRole('button', { name: /Pho/ }));
  expect(opened).toEqual(['case:W RC-2']);
});

test('row selection is kept by case key across pages; the bulk action runs on every selected case, changed ones leave', async () => {
  const cases = [1, 2, 3, 4].map(n => ({ pyID: `C-${n}`, pzInsKey: `W C-${n}` }));
  const table: DataSpec = { kind: 'datatable', title: 'Cases', caption: '', fields: ['pyID'], labels: ['Case'], limit: 10, aggregate: 'count', chartType: 'bar', pageSize: 2, select: 'multi', bulk: { label: 'Close selected', kind: 'stage', id: 'ALT3' } };
  const query = jest.fn(async (request: DataRequest) => ({ rows: cases.slice((request.pageNumber - 1) * 2, request.pageNumber * 2), total: 4 }));
  const run = jest.fn(async (_bulk: unknown, keys: string[]) => keys.map(key => ({ key, ok: key !== 'W C-3', message: key === 'W C-3' ? 'Locked.' : 'Moved.' })));
  const reload = jest.fn();
  render(<StudioData spec={table} state={{ status: 'ready', rows: cases.slice(0, 2), live: true, total: 4 }} source='D_Cases' query={query} run={run} reload={reload} />);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select C-1' }));
  expect(screen.getByText('1 selected')).toBeTruthy();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Next' })); });
  await waitFor(() => expect(screen.getByText('C-3')).toBeTruthy());
  // Select all ticks this page's rows only; the count includes the row picked on page 1.
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select all on this page' }));
  expect(screen.getByText('3 selected (1 on other pages or not shown)')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Close selected' }));
  expect(screen.getByText(/for 3 selected cases \(C-1, C-3, C-4\)/)).toBeTruthy(); // names them, also the one off screen
  await act(async () => { fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Close selected' })); });
  expect(run).toHaveBeenCalledWith(table.bulk, ['W C-1', 'W C-3', 'W C-4']); // C-1's page is not on screen
  await waitFor(() => expect(screen.getByText('2 changed, 1 not changed.')).toBeTruthy());
  expect(reload).toHaveBeenCalled();
  expect(screen.getByText('1 selected')).toBeTruthy(); // the refused case stays selected
  expect((screen.getByRole('checkbox', { name: 'Select C-3' }) as HTMLInputElement).checked).toBe(true);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Previous' })); });
  expect((screen.getByRole('checkbox', { name: 'Select C-1' }) as HTMLInputElement).checked).toBe(false);
  expect(screen.getByText('1 selected (1 on other pages or not shown)')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
  expect(screen.getByText('0 selected')).toBeTruthy();
  // Kept (unavailable) rather than removed, so the keyboard focus stays on it.
  expect(screen.getByRole('button', { name: 'Clear selection' }).getAttribute('aria-disabled')).toBe('true');
});

test('one-row selection: a row picked on another page replaces the earlier one', () => {
  const cases = [1, 2, 3, 4].map(n => ({ pyID: `C-${n}`, pzInsKey: `W C-${n}` }));
  const table: DataSpec = { kind: 'datatable', title: 'Cases', caption: '', fields: ['pyID'], labels: ['Case'], limit: 10, aggregate: 'count', chartType: 'bar', pageSize: 2, select: 'single' };
  render(<StudioData spec={table} state={{ status: 'ready', rows: cases, live: false }} />);
  fireEvent.click(screen.getByRole('radio', { name: 'Select C-1' }));
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByText('1 selected (1 on other pages or not shown)')).toBeTruthy();
  fireEvent.click(screen.getByRole('radio', { name: 'Select C-4' }));
  expect(screen.getByText('1 selected')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
  expect((screen.getByRole('radio', { name: 'Select C-1' }) as HTMLInputElement).checked).toBe(false);
});

test('a selection belongs to one list: new parameters empty it; a reload of the same list keeps it; the bar stays when nothing matches', () => {
  const cases = [1, 2].map(n => ({ pyID: `C-${n}`, pzInsKey: `W C-${n}` }));
  const table: DataSpec = { kind: 'datatable', title: 'Cases', caption: '', fields: ['pyID'], labels: ['Case'], limit: 10, aggregate: 'count', chartType: 'bar', select: 'multi' };
  const { rerender } = render(<StudioData spec={table} state={{ status: 'ready', rows: cases, live: true, scope: '["D_Cases",{"Cuisine":"Thai"}]' }} />);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select C-1' }));
  expect(screen.getByText('1 selected')).toBeTruthy();
  rerender(<StudioData spec={table} state={{ status: 'ready', rows: [...cases], live: true, scope: '["D_Cases",{"Cuisine":"Thai"}]' }} />);
  expect(screen.getByText('1 selected')).toBeTruthy();
  rerender(<StudioData spec={table} state={{ status: 'ready', rows: [], live: true, scope: '["D_Cases",{"Cuisine":"Thai"}]' }} />);
  expect(screen.getByText('1 selected (1 on other pages or not shown)')).toBeTruthy();
  rerender(<StudioData spec={table} state={{ status: 'ready', rows: cases, live: true, scope: '["D_Cases",{"Cuisine":"Italian"}]' }} />);
  expect(screen.getByText('0 selected')).toBeTruthy();
});

test('lists reload when Pega\'s own modals finish (local action, bulk action, data object events; plan A16), the data page\'s cached instance marked stale first', async () => {
  const handlers = new Map<string, () => void>();
  const unsubscribed: string[] = [];
  const dirty: unknown[][] = [];
  (window as any).PCore = {
    getEvents: () => ({ getLocalActionProcessEvent: () => ({ LOCAL_ACTION_SUBMIT: 'localActionSubmit' }), getBulkProcessEvent: () => ({ BULK_ACTION_SUBMIT: 'bulkActionSubmit' }), getDataEvent: () => ({ DATA_OBJECT_UPDATED: 'DATA_OBJECT_UPDATED' }) }),
    getPubSubUtils: () => ({ subscribe: (name: string, handler: () => void) => handlers.set(name, handler), unsubscribe: (name: string) => unsubscribed.push(name) }),
    getDataPageUtils: () => ({ markDataInstanceDirty: (...args: unknown[]) => dirty.push(args) }),
  };
  function Probe() { const [tick] = useReload('D_RecipeList', { Cuisine: 'Thai' }); return <p>{`tick ${tick}`}</p>; }
  const { unmount } = render(<Probe />);
  expect([...handlers.keys()].sort()).toEqual(['DATA_OBJECT_UPDATED', 'bulkActionSubmit', 'localActionSubmit']);
  act(() => { handlers.get('localActionSubmit')!(); handlers.get('DATA_OBJECT_UPDATED')!(); });
  await waitFor(() => expect(screen.getByText('tick 1')).toBeTruthy()); // two events in a row: one reload
  expect(dirty).toEqual([['D_RecipeList', { Cuisine: 'Thai' }]]);
  unmount();
  expect(unsubscribed.sort()).toEqual(['DATA_OBJECT_UPDATED', 'bulkActionSubmit', 'localActionSubmit']);
  delete (window as any).PCore;
});

test('"Reload when the case moves on": a list also hears Pega\'s case events for a step submitted or a case created (this page only), never the others', async () => {
  const handlers = new Map<string, () => void>();
  const unsubscribed: string[] = [];
  const dirty: unknown[][] = [];
  (window as any).PCore = {
    getEvents: () => ({
      getLocalActionProcessEvent: () => ({ LOCAL_ACTION_SUBMIT: 'localActionSubmit' }), getBulkProcessEvent: () => ({}), getDataEvent: () => ({}),
      getCaseEvent: () => ({ ASSIGNMENT_SUBMISSION: 'assignmentSubmission', END_OF_ASSIGNMENT_PROCESSING: 'endOfAssignmentProcessing', CREATE_STAGE_DONE: 'createStageDone', CASE_CREATED: 'caseCreated', ASSIGNMENT_OPENED: 'assignmentOpened', CASE_OPENED: 'caseOpened' }),
    }),
    getPubSubUtils: () => ({ subscribe: (name: string, handler: () => void) => handlers.set(name, handler), unsubscribe: (name: string) => unsubscribed.push(name) }),
    getDataPageUtils: () => ({ markDataInstanceDirty: (...args: unknown[]) => dirty.push(args) }),
  };
  function Probe({ on }: { on: boolean }) { const [tick] = useReload('D_pyMyWorkList', {}, on); return <p>{`tick ${tick}`}</p>; }
  const { rerender, unmount } = render(<Probe on={false} />);
  expect([...handlers.keys()]).toEqual(['localActionSubmit']);
  rerender(<Probe on />);
  expect([...handlers.keys()].sort()).toEqual(['assignmentSubmission', 'caseCreated', 'createStageDone', 'endOfAssignmentProcessing', 'localActionSubmit']);
  act(() => { handlers.get('assignmentSubmission')!(); handlers.get('endOfAssignmentProcessing')!(); });
  await waitFor(() => expect(screen.getByText('tick 1')).toBeTruthy()); // a submit fires both: one reload
  expect(dirty).toEqual([['D_pyMyWorkList', {}]]);
  unmount();
  expect(unsubscribed).toEqual(expect.arrayContaining(['assignmentSubmission', 'caseCreated', 'createStageDone', 'endOfAssignmentProcessing']));
  delete (window as any).PCore;
});

test('lists reload when Pega\'s server says their data page changed (documented subscribeToDataPageUpdates; product extension 2a), and unsubscribe with the same id, page and parameters', async () => {
  const pushed: Array<{ id: string; callback: () => void; page: string; params: unknown }> = [];
  const dropped: unknown[][] = [];
  (window as any).PCore = {
    getDataPageUtils: () => ({
      markDataInstanceDirty: () => undefined,
      subscribeToDataPageUpdates: (id: string, callback: () => void, page: string, params: unknown) => { pushed.push({ id, callback, page, params }); return true; },
      unsubscribeToDataPageUpdates: (...args: unknown[]) => { dropped.push(args); return true; },
    }),
  };
  function Probe() { const [tick] = useReload('D_pyMyWorkList', { Cuisine: 'Thai' }); return <p>{`tick ${tick}`}</p>; }
  const { unmount } = render(<Probe />);
  expect(pushed.map(({ page, params }) => [page, params])).toEqual([['D_pyMyWorkList', { Cuisine: 'Thai' }]]);
  act(() => { pushed[0].callback(); pushed[0].callback(); });
  await waitFor(() => expect(screen.getByText('tick 1')).toBeTruthy()); // two notices in a row: one reload
  unmount();
  expect(dropped).toEqual([[pushed[0].id, 'D_pyMyWorkList', { Cuisine: 'Thai' }]]);
  delete (window as any).PCore;
});

test('no data page (an exported app, Pega\'s own DATASOURCE rows): nothing is subscribed', () => {
  const pushed: unknown[] = [];
  (window as any).PCore = { getDataPageUtils: () => ({ subscribeToDataPageUpdates: (...args: unknown[]) => pushed.push(args) }) };
  function Probe() { const [tick] = useReload(''); return <p>{`tick ${tick}`}</p>; }
  render(<Probe />);
  expect(pushed).toEqual([]);
  delete (window as any).PCore;
});

test('outside Pega (an exported app) a reload is the plain counter', () => {
  let reload = () => undefined as void;
  function Probe() { const [tick, again] = useReload('D_RecipeList'); reload = again; return <p>{`tick ${tick}`}</p>; }
  render(<Probe />);
  act(() => reload());
  expect(screen.getByText('tick 1')).toBeTruthy();
});

/** Pega for pegaAct: the view's actions and the DX case read are recorded. open: the view's case key ('' = none). */
function actingPega(open: string, context = 'app/primary_1') {
  const calls: unknown[][] = [];
  (window as any).PCore = {
    getConstants: () => ({ CASE_INFO: { CASE_INFO_ID: 'caseInfo.ID' } }),
    getRestClient: () => ({ invokeCustomRestApi: async (path: string) => { calls.push(['dx', path]); return { data: { data: { caseInfo: { ID: decodeURIComponent(path.split('/cases/')[1]?.split('?')[0] ?? ''), caseTypeID: 'MyOrg-App-Work-Recipe' } } } }; } }),
  };
  const getPConnect = () => ({
    getValue: (path: string) => (path === 'caseInfo.ID' ? open : undefined), getContextName: () => context,
    getActionsApi: () => ({ openLocalAction: (...args: unknown[]) => calls.push(['openLocalAction', ...args]), openWorkByHandle: (...args: unknown[]) => calls.push(['openWorkByHandle', ...args]) }),
  });
  return { calls, act: pegaAct(getPConnect) };
}
afterEach(() => { delete (window as any).PCore; });

test('a row\'s case action on the open case runs there, also when the row names it by its short ID (review of b17b4cc, #2)', async () => {
  const { calls, act: run } = actingPega('MYORG-APP-WORK RC-1');
  run('action:pyUpdateCaseDetails@RC-1', 'Edit');
  run('action:pyUpdateCaseDetails@myorg-app-work rc-1', 'Edit');
  expect(calls).toEqual([
    ['openLocalAction', 'pyUpdateCaseDetails', { containerName: 'modal', type: 'express' }],
    ['openLocalAction', 'pyUpdateCaseDetails', { containerName: 'modal', type: 'express' }],
  ]);
});

test('a row\'s case action on another case opens that case (no documented option runs it there), its short ID taking the open case\'s prefix', async () => {
  const { calls, act: run } = actingPega('MYORG-APP-WORK RC-1');
  run('action:pyUpdateCaseDetails@RC-2', 'Edit');
  await waitFor(() => expect(calls).toContainEqual(['openWorkByHandle', 'MYORG-APP-WORK RC-2', 'MyOrg-App-Work-Recipe']));
  expect(calls[0]).toEqual(['dx', '/api/application/v2/cases/MYORG-APP-WORK%20RC-2?viewType=none']);
  expect(calls.some(call => call[0] === 'openLocalAction')).toBe(false);
});

test('pegaAct with no open case (a landing page): a row\'s case action and a case open the named case as it is', async () => {
  const { calls, act: run } = actingPega('');
  run('action:pyUpdateCaseDetails@MYORG-APP-WORK RC-4', 'Edit');
  await waitFor(() => expect(calls).toContainEqual(['openWorkByHandle', 'MYORG-APP-WORK RC-4', 'MyOrg-App-Work-Recipe']));
  run('case:RC-5', 'Open');
  await waitFor(() => expect(calls).toContainEqual(['dx', '/api/application/v2/cases/RC-5?viewType=none']));
  expect(calls.some(call => call[0] === 'openLocalAction')).toBe(false);
});

test('a reload (an event or a bulk action) reads the page on screen again: page 2 stays page 2 with the new rows (review of b17b4cc, #6)', async () => {
  let version = 1;
  const pages: number[] = [];
  const query = jest.fn(async (request: DataRequest) => { pages.push(request.pageNumber); return { rows: [{ pyLabel: `Page ${request.pageNumber} v${version}`, Cuisine: 'Thai' }], total: 5 }; });
  let again = () => undefined as void;
  // A target as the runner and the published widget wire it: useReload's tick in the first page's key.
  function Target() {
    const [tick, reload] = useReload();
    again = reload;
    const state = useDataRows(async () => ({ rows: rows.map(row => ({ ...row, pyLabel: `${row.pyLabel} v${version}` })), total: 5 }), JSON.stringify(['D_RecipeList', {}, tick]), []);
    return <StudioData spec={list} state={state} source='D_RecipeList' query={query} reload={reload} />;
  }
  render(<Target />);
  await screen.findByText('Lemon cake v1');
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Next' })); });
  await screen.findByText('Page 2 v1');
  version = 2;
  await act(async () => { again(); });
  await screen.findByText('Page 2 v2');
  expect(pages).toEqual([2, 2]);
});

test('"Rows only after a filter is filled": the prompt first; the first filter asks Pega; Clear goes back to the prompt', async () => {
  const query = jest.fn(async () => ({ rows: [rows[1]], total: 1 }));
  // The target's first load was skipped (firstLoad): an empty, live list.
  render(<StudioData spec={{ ...list, filterFirst: true }} state={{ status: 'ready', rows: [], live: true }} source='D_RecipeList' query={query} />);
  expect(screen.getByText('Fill a filter to see rows.')).toBeTruthy();
  expect(query).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Filter by Cuisine' }), { target: { value: 'viet' } });
  await act(async () => { fireEvent.keyDown(screen.getByRole('searchbox', { name: 'Filter by Cuisine' }), { key: 'Enter' }); });
  await waitFor(() => expect(screen.getByText('Pho')).toBeTruthy());
  expect(query).toHaveBeenCalledWith({ pageNumber: 1, pageSize: 2, filter: { filterConditions: { T1: { lhs: { field: 'Cuisine' }, comparator: 'CONTAINS', rhs: { value: 'viet' }, ignoreCase: true } }, logic: 'T1' } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Clear' })); });
  expect(screen.getByText('Fill a filter to see rows.')).toBeTruthy();
  expect(screen.queryByText('Pho')).toBeNull();
});

test('a KPI count shows how many records the data page has: Pega\'s total, else the rows loaded (reviews 968ebb8, 7220105)', () => {
  const stat: DataSpec = { kind: 'stat', title: 'Cases', caption: '', fields: ['pyID'], labels: [], limit: 2, aggregate: 'count', chartType: 'bar' };
  const { unmount } = render(<StudioData spec={stat} state={{ status: 'ready', rows, live: true, total: 1234 }} />);
  expect(screen.getByText(new Intl.NumberFormat().format(1234))).toBeTruthy();
  unmount();
  const second = render(<StudioData spec={stat} state={{ status: 'ready', rows, live: true }} />);
  expect(screen.getByText('2')).toBeTruthy();
  second.unmount();
  render(<StudioData spec={{ ...stat, limit: 10 }} state={{ status: 'ready', rows, live: true }} />);
  expect(screen.getAllByText('2').length).toBeGreaterThan(0);
  expect(screen.queryByText(/At least/)).toBeNull();
});

test('a count that fills the row limit without Pega\'s total tells screen readers it is at least that many (review 47f119c)', () => {
  const stat: DataSpec = { kind: 'stat', title: 'Cases', caption: '', fields: ['pyID'], labels: [], limit: 2, aggregate: 'count', chartType: 'bar' };
  render(<StudioData spec={stat} state={{ status: 'ready', rows, live: true }} />);
  expect(screen.getByText(/At least 2: the data page may hold more/)).toBeTruthy();
});
