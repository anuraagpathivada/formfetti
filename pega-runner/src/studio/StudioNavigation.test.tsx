import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StudioInteractive, liveNavigation } from './StudioInteractive';
import { liveKindOf } from './LiveParts';

const CASE = 'MYORG-APP-WORK RC-7';
function fakePega(values: Record<string, unknown>, answers: Record<string, unknown> = {}) {
  const calls: { rest: string[]; opened: unknown[][] } = { rest: [], opened: [] };
  (window as any).PCore = {
    getConstants: () => ({ CASE_INFO: { CASE_INFO_ID: 'caseInfo.ID', STAGES: 'caseInfo.stages', STAGEID: 'caseInfo.stageID' } }),
    getRestClient: () => ({ invokeCustomRestApi: async (path: string) => { calls.rest.push(path); const found = Object.entries(answers).find(([end]) => path.includes(end)); return { data: found ? found[1] : {} }; } }),
  };
  const getPConnect = () => ({
    getValue: (path: string) => ({ 'caseInfo.ID': CASE, ...values })[path],
    getContextName: () => 'app/primary_1/workarea_1',
    getActionsApi: () => ({ openWorkByHandle: (...args: unknown[]) => calls.opened.push(args), openLocalAction: () => undefined }),
  });
  return { calls, getPConnect };
}
afterEach(() => { delete (window as any).PCore; });

test('which breadcrumbs and steppers are live (the studio\'s liveNavigationOf rule)', () => {
  expect(liveNavigation({ kind: 'breadcrumb', detail: 'Home\nHere', options: {} })).toBe(false);
  expect(liveNavigation({ kind: 'breadcrumb', detail: 'Home | case:RC-1\nHere', options: {} })).toBe(true);
  expect(liveNavigation({ kind: 'breadcrumb', detail: '', options: { from: 'hierarchy' } })).toBe(true);
  expect(liveNavigation({ kind: 'stepper', detail: 'A\nB', options: { from: 'stages' } })).toBe(true);
  expect(liveNavigation({ kind: 'stepper', detail: 'A\nB', options: { from: 'property' } })).toBe(false);
  expect(liveKindOf({ kind: 'stepper', text: '', detail: 'A', value: 1, options: { from: 'property', positionProperty: 'Step' } })).toBe('interactive');
  expect(liveKindOf({ kind: 'stepper', text: '', detail: 'A', value: 1, options: {} })).toBe('');
});

test('a stepper of the case\'s stages marks the current stage (Pega\'s store; alternate stages only while active)', () => {
  const stages = [{ ID: 'PRIM1', name: 'Create', visited_status: 'completed' }, { ID: 'PRIM2', name: 'Review', visited_status: 'active' }, { ID: 'PRIM3', name: 'Publish' }, { ID: 'ALT1', name: 'Rejected', type: 'Alternate' }];
  const { getPConnect, calls } = fakePega({ 'caseInfo.stages': stages, 'caseInfo.stageID': 'PRIM2' });
  render(<StudioInteractive spec={{ kind: 'stepper', text: 'Progress', detail: 'One\nTwo', options: { from: 'stages' } }} getPConnect={getPConnect} />);
  const items = screen.getAllByRole('listitem');
  expect(items.map(item => item.textContent)).toEqual(['✓Create(done)', '2Review', '3Publish']);
  expect(items[1].getAttribute('aria-current')).toBe('step');
  expect(calls.rest).toEqual([]); // the store had them
});

test('a stepper reads the stages through DX when the store has none; a position property marks the designed step', async () => {
  const { getPConnect, calls } = fakePega({}, { [`cases/${encodeURIComponent(CASE)}?viewType=none`]: { data: { caseInfo: { stageID: 'S2', stages: [{ ID: 'S1', name: 'Plan', visited_status: 'completed' }, { ID: 'S2', name: 'Cook' }] } } } });
  render(<StudioInteractive spec={{ kind: 'stepper', text: 'Progress', detail: '', options: { from: 'stages' } }} getPConnect={getPConnect} />);
  await waitFor(() => expect(screen.getByText('Cook')).toBeTruthy());
  expect(calls.rest[0]).toBe(`/api/application/v2/cases/${encodeURIComponent(CASE)}?viewType=none`);
  const other = fakePega({ '.CurrentStep': 3 });
  render(<StudioInteractive spec={{ kind: 'stepper', text: 'Steps', detail: 'A\nB\nC\nD', options: { from: 'property', positionProperty: 'CurrentStep' } }} getPConnect={other.getPConnect} />);
  expect(screen.getByText('C').closest('li')?.getAttribute('aria-current')).toBe('step');
});

test('a breadcrumb of the case hierarchy: parents open their case, the case itself is where you are', async () => {
  const id = encodeURIComponent(CASE);
  const { getPConnect, calls } = fakePega({}, {
    [`cases/${id}/ancestors`]: { ancestors: [{ ID: 'MYORG-APP-WORK RC-1', name: 'Cookbook' }] },
    [`cases/${id}?viewType=none`]: { data: { caseInfo: { ID: CASE, name: 'Lemon cake' } } },
    'cases/MYORG-APP-WORK%20RC-1?viewType=none': { data: { caseInfo: { ID: 'MYORG-APP-WORK RC-1', caseTypeID: 'MyOrg-App-Work-Book' } } },
  });
  render(<StudioInteractive spec={{ kind: 'breadcrumb', text: 'Breadcrumb', detail: 'Home\nHere', options: { from: 'hierarchy' } }} getPConnect={getPConnect} />);
  await waitFor(() => expect(screen.getByText('Lemon cake')).toBeTruthy());
  expect(screen.getByText('Lemon cake').closest('li')?.getAttribute('aria-current')).toBe('page');
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cookbook' })); });
  await waitFor(() => expect(calls.opened).toEqual([['MYORG-APP-WORK RC-1', 'MyOrg-App-Work-Book']]));
});

test('a fixed breadcrumb runs each line\'s target (a link opens in a new tab)', () => {
  const { getPConnect } = fakePega({});
  const open = jest.spyOn(window, 'open').mockImplementation(() => null);
  render(<StudioInteractive spec={{ kind: 'breadcrumb', text: 'Breadcrumb', detail: 'Home | https://example.org/home\nRecipes\nLemon cake', options: {} }} getPConnect={getPConnect} />);
  fireEvent.click(screen.getByRole('button', { name: 'Home' }));
  expect(open).toHaveBeenCalledWith('https://example.org/home', '_blank', 'noopener,noreferrer');
  expect(screen.queryByRole('button', { name: 'Recipes' })).toBeNull();
  open.mockRestore();
});

test('a lightbox of the case\'s attachments lists its pictures and shows one when opened (its file read then)', async () => {
  const id = encodeURIComponent(CASE);
  const { getPConnect, calls } = fakePega({}, {
    [`cases/${id}/attachments`]: { attachments: [{ ID: 'LINK-1', type: 'URL', name: 'Site', url: 'https://example.org' }, { ID: 'FILE-1', type: 'File', name: 'Cake photo', fileName: 'cake.JPG' }, { ID: 'FILE-2', type: 'File', name: 'Recipe', fileName: 'recipe.pdf' }] },
    'attachments/FILE-1': 'iVBORw0KGgo=',
  });
  render(<StudioInteractive spec={{ kind: 'lightbox', text: 'Photos', detail: 'Designed | https://example.org/a.png', options: { from: 'attachments' } }} getPConnect={getPConnect} />);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Cake photo' })).toBeTruthy());
  expect(screen.queryByRole('button', { name: 'Recipe' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Designed' })).toBeNull();
  expect(calls.rest.some(path => path.includes('attachments/FILE-1'))).toBe(false); // nothing read until opened
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cake photo' })); });
  await waitFor(() => expect(screen.getByAltText('Cake photo').getAttribute('src')).toBe('data:image/jpeg;base64,iVBORw0KGgo='));
});

describe('pictures and PDFs of the case', () => {
  const id = encodeURIComponent(CASE);
  const answers = () => ({
    [`cases/${id}/attachments`]: { attachments: [{ ID: 'FILE-2', type: 'File', name: 'Estimate', fileName: 'estimate.pdf' }, { ID: 'FILE-1', type: 'File', name: 'Car', fileName: 'car.png' }, { ID: 'FILE-3', type: 'File', name: 'Sheet', fileName: 'sheet.xlsx' }] },
    'attachments/FILE-1': 'iVBORw0KGgo=', 'attachments/FILE-2': 'JVBERi0xLjQ=',
  });
  const made: Blob[] = []; const gone: string[] = [];
  beforeEach(() => {
    made.length = 0; gone.length = 0;
    (URL as any).createObjectURL = (blob: Blob) => { made.push(blob); return `blob:test/${made.length}`; };
    (URL as any).revokeObjectURL = (url: string) => { gone.push(url); };
  });
  test('in the page: the first file shows at once, another when chosen; the memory goes with the part', async () => {
    const { getPConnect, calls } = fakePega({}, answers());
    const view = render(<StudioInteractive spec={{ kind: 'lightbox', text: 'Files', detail: '', options: { from: 'attachments', files: 'pictures and PDFs', opens: 'in the page' } }} getPConnect={getPConnect} />);
    await waitFor(() => expect(view.container.querySelector('object')?.getAttribute('data')).toBe('blob:test/1'));
    expect(made[0].type).toBe('application/pdf');
    expect(view.container.querySelector('object')!.getAttribute('aria-label')).toBe('Estimate');
    expect(screen.queryByRole('button', { name: 'Sheet' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Estimate' }).getAttribute('aria-pressed')).toBe('true');
    expect(calls.rest.some(path => path.includes('FILE-1'))).toBe(false);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Car' })); });
    await waitFor(() => expect(screen.getByAltText('Car').getAttribute('src')).toBe('data:image/png;base64,iVBORw0KGgo='));
    expect(view.container.querySelector('object')).toBeNull();
    view.unmount();
    expect(gone).toEqual(['blob:test/1']);
  });
  test('in a window: nothing is read before a file is opened in Pega\'s viewer', async () => {
    const { getPConnect, calls } = fakePega({}, answers());
    render(<StudioInteractive spec={{ kind: 'lightbox', text: 'Files', detail: '', options: { from: 'attachments', files: 'pictures and PDFs' } }} getPConnect={getPConnect} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Estimate' })).toBeTruthy());
    expect(calls.rest.some(path => path.includes('attachments/FILE'))).toBe(false);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Estimate' })); });
    await waitFor(() => expect(made.length).toBe(1));
    expect(screen.getAllByText('Estimate').length).toBeGreaterThan(1);
  });
  test('the list changes while a file is open: the same file stays open; what is not a file says so', async () => {
    const id = encodeURIComponent(CASE), all: any = answers();
    all['attachments/FILE-2'] = { error: 'not a file' };
    const { getPConnect } = fakePega({}, all);
    const listeners: ((payload: unknown) => void)[] = [];
    (window as any).PCore.getPubSubUtils = () => ({ subscribe: (_: string, callback: (payload: unknown) => void) => listeners.push(callback), unsubscribe: () => undefined });
    render(<StudioInteractive spec={{ kind: 'lightbox', text: 'Files', detail: '', options: { from: 'attachments', files: 'pictures and PDFs' } }} getPConnect={getPConnect} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Car' })).toBeTruthy());
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Car' })); });
    await waitFor(() => expect(screen.getByAltText('Car')).toBeTruthy());
    const list = all[`cases/${id}/attachments`];
    all[`cases/${id}/attachments`] = { attachments: list.attachments.slice(1) };
    await act(async () => { listeners.forEach(tell => tell({ caseID: CASE })); });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Estimate' })).toBeNull());
    expect(screen.getByAltText('Car')).toBeTruthy();
  });
});

test('a lightbox of attachments with none says so; without a case it shows the design', async () => {
  const { getPConnect } = fakePega({}, { attachments: { attachments: [] } });
  render(<StudioInteractive spec={{ kind: 'lightbox', text: 'Photos', detail: '', options: { from: 'attachments' } }} getPConnect={getPConnect} />);
  await waitFor(() => expect(screen.getByText('No pictures attached to this case yet.')).toBeTruthy());
  delete (window as any).PCore;
  render(<StudioInteractive spec={{ kind: 'lightbox', text: 'Designed', detail: 'Cake | https://example.org/a.png', options: { from: 'attachments' } }} />);
  expect(screen.getByRole('button', { name: 'Cake' })).toBeTruthy();
});

test('a lightbox of attachments reads the case again when the page announces a new file (live 2026-11-30, RC-17004)', async () => {
  const id = encodeURIComponent(CASE);
  const answers: Record<string, unknown> = { [`cases/${id}/attachments`]: { attachments: [] } };
  const { getPConnect } = fakePega({}, answers);
  const listeners = new Map<string, (payload: unknown) => void>();
  (window as any).PCore.getPubSubUtils = () => ({
    subscribe: (type: string, callback: (payload: unknown) => void, name: string) => listeners.set(`${type}/${name}`, callback),
    unsubscribe: (type: string, name: string) => listeners.delete(`${type}/${name}`),
    publish: (type: string, payload: unknown) => [...listeners].filter(([key]) => key.startsWith(`${type}/`)).forEach(([, callback]) => callback(payload)),
  });
  render(<StudioInteractive spec={{ kind: 'lightbox', text: 'Photos', detail: '', options: { from: 'attachments' } }} getPConnect={getPConnect} />);
  await waitFor(() => expect(screen.getByText('No pictures attached to this case yet.')).toBeTruthy());
  answers[`cases/${id}/attachments`] = { attachments: [{ ID: 'FILE-9', type: 'File', name: 'New photo', fileName: 'new.png' }] };
  // Another case's announcement changes nothing; this case's makes the lightbox read again.
  await act(async () => { (window as any).PCore.getPubSubUtils().publish('StudioAttachmentsChanged', { caseID: 'OTHER-1' }); });
  expect(screen.queryByRole('button', { name: 'New photo' })).toBeNull();
  await act(async () => { (window as any).PCore.getPubSubUtils().publish('StudioAttachmentsChanged', { caseID: CASE }); });
  await waitFor(() => expect(screen.getByRole('button', { name: 'New photo' })).toBeTruthy());
});
