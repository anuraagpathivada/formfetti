// Record layouts: the shared runtime StudioRecord, and the runner drawing a design's
// record layout with Pega's data page API (ConstellationPreview → StudioRecord → PCore getPageDataAsync / getDataAsync).
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StudioRecord, dxRecordLoader, limited, pegaRecordLoader, recordText, resolveRecordParameters, useRecord } from './StudioRecord';
import type { RecordLoad, RecordSpec } from './StudioRecord';
import ConstellationPreview, { fromRecord, validPreview } from './ConstellationPreview';
import type { PreviewNode, PreviewPayload } from './ConstellationPreview';

(globalThis as any).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const spec = (extra: Partial<RecordSpec> = {}): RecordSpec => ({ dataPage: 'D_RecipeList', mode: 'repeat', parameters: '{}', limit: 5, label: 'Recipes', sample: { RecipeName: 'Sample soup' }, ...extra });
const Title = ({ record }: { record: Record<string, unknown> }) => <h3>{String(record.RecipeName ?? '')}</h3>;
const never = () => undefined;

afterEach(() => { delete (window as any).PCore; });

test('without a loader the sample record shows, twice for a repeat (the studio and previews without Pega)', () => {
  const { unmount } = render(<StudioRecord spec={spec()} caseValue={never}>{record => <Title record={record} />}</StudioRecord>);
  expect(screen.getAllByRole('heading', { name: 'Sample soup' })).toHaveLength(2);
  expect(screen.getByRole('list', { name: 'Recipes' })).toBeInTheDocument();
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
  unmount();
  render(<StudioRecord spec={spec({ mode: 'single' })} caseValue={never}>{record => <Title record={record} />}</StudioRecord>);
  expect(screen.getAllByRole('heading', { name: 'Sample soup' })).toHaveLength(1);
  expect(screen.queryByRole('list')).toBeNull();
});

test('repeat: loading keeps the space (aria-busy), then one copy per row keyed by its key, and "Showing N of M"', async () => {
  let answer: (load: RecordLoad) => void = () => undefined;
  const load = jest.fn(() => new Promise<RecordLoad>(resolve => { answer = resolve; }));
  render(<StudioRecord spec={spec({ limit: 2 })} load={load} caseValue={never}>{record => <Title record={record} />}</StudioRecord>);
  expect(screen.getByRole('status')).toHaveTextContent('Loading…');
  expect(screen.getByRole('status').closest('.studio-record')).toHaveAttribute('aria-busy', 'true');
  await act(async () => answer({ rows: [{ RecipeName: 'Pho', pyGUID: 'R-1' }, { RecipeName: 'Pad thai', pyGUID: 'R-2' }], total: 7 }));
  expect(screen.getAllByRole('listitem').map(item => item.textContent)).toEqual(['Pho', 'Pad thai']);
  expect(screen.getByText('Showing 2 of 7')).toBeInTheDocument();
  expect(load).toHaveBeenCalledTimes(1);
});

test('a failed load shows the reason with Retry (never an empty list); Retry asks again', async () => {
  const load = jest.fn().mockRejectedValueOnce(new Error('D_RecipeList: HTTP 403')).mockResolvedValueOnce({ rows: [{ RecipeName: 'Pho' }] });
  render(<StudioRecord spec={spec()} load={load} caseValue={never}>{record => <Title record={record} />}</StudioRecord>);
  expect(await screen.findByRole('alert')).toHaveTextContent('D_RecipeList: HTTP 403');
  expect(screen.queryByText('No rows')).toBeNull();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retry' })); });
  expect(await screen.findByRole('heading', { name: 'Pho' })).toBeInTheDocument();
  expect(load).toHaveBeenCalledTimes(2);
});

test('Pega\'s server notice that the data page changed reads the record again as Retry does (bypassing Pega\'s cache); unmounting unsubscribes (product extension 2a)', async () => {
  const pushed: Array<{ id: string; callback: () => void; page: string; params: unknown }> = [];
  const dropped: unknown[][] = [];
  (window as any).PCore = { getDataPageUtils: () => ({
    subscribeToDataPageUpdates: (id: string, callback: () => void, page: string, params: unknown) => { pushed.push({ id, callback, page, params }); return true; },
    unsubscribeToDataPageUpdates: (...args: unknown[]) => { dropped.push(args); return true; },
  }) };
  const load = jest.fn().mockResolvedValueOnce({ rows: [{ RecipeName: 'Pho' }] }).mockResolvedValueOnce({ rows: [{ RecipeName: 'Pho bo' }] });
  const { unmount } = render(<StudioRecord spec={spec({ mode: 'single', dataPage: 'D_Recipe', parameters: '{"ID":"R-1"}' })} load={load} caseValue={never}>{record => <Title record={record} />}</StudioRecord>);
  expect(await screen.findByRole('heading', { name: 'Pho' })).toBeInTheDocument();
  expect(pushed.map(({ page, params }) => [page, params])).toEqual([['D_Recipe', { ID: 'R-1' }]]);
  await act(async () => { pushed[0].callback(); await new Promise(resolve => setTimeout(resolve, 450)); });
  expect(await screen.findByRole('heading', { name: 'Pho bo' })).toBeInTheDocument();
  expect(load).toHaveBeenCalledTimes(2);
  expect(load.mock.calls[1][2]).toEqual({ refresh: true });
  unmount();
  expect(dropped).toEqual([[pushed[0].id, 'D_Recipe', { ID: 'R-1' }]]);
});

test('empty and not found: "No rows" for a repeat, "No record" for a single', async () => {
  const { unmount } = render(<StudioRecord spec={spec()} load={async () => ({ rows: [] })} caseValue={never}>{record => <Title record={record} />}</StudioRecord>);
  expect(await screen.findByText('No rows')).toBeInTheDocument();
  unmount();
  render(<StudioRecord spec={spec({ mode: 'single', dataPage: 'D_Recipe' })} load={async () => ({ rows: [] })} caseValue={never}>{record => <Title record={record} />}</StudioRecord>);
  expect(await screen.findByText('No record')).toBeInTheDocument();
});

test('a parameter without a value waits (no query); "@P" reads the case, "@R" the record around; a late answer for old parameters is ignored', async () => {
  const asked: unknown[] = [];
  const answers: Array<(load: RecordLoad) => void> = [];
  const load = jest.fn((_spec: RecordSpec, params: Record<string, unknown>) => { asked.push(params); return new Promise<RecordLoad>(resolve => { answers.push(resolve); }); });
  const { rerender } = render(<StudioRecord spec={spec({ mode: 'single', dataPage: 'D_Recipe', parameters: '{"pyGUID": "@P .RecipeID"}' })} load={load} caseValue={never}>{record => <Title record={record} />}</StudioRecord>);
  expect(screen.getByText('Waiting for .RecipeID.')).toBeInTheDocument();
  expect(load).not.toHaveBeenCalled();
  const draw = (id: string) => <StudioRecord spec={spec({ mode: 'single', dataPage: 'D_Recipe', parameters: '{"pyGUID": "@P .RecipeID"}' })} load={load} caseValue={path => (path === 'RecipeID' ? id : undefined)}>{record => <Title record={record} />}</StudioRecord>;
  rerender(draw('R-1'));
  await waitFor(() => expect(asked).toEqual([{ pyGUID: 'R-1' }]));
  rerender(draw('R-2'));
  await waitFor(() => expect(asked).toHaveLength(2));
  // The answer for R-1 arrives last: it is ignored.
  await act(async () => answers[1]({ rows: [{ RecipeName: 'Second' }] }));
  await act(async () => answers[0]({ rows: [{ RecipeName: 'First (stale)' }] }));
  expect(screen.getByRole('heading', { name: 'Second' })).toBeInTheDocument();
  expect(screen.queryByText('First (stale)')).toBeNull();
  // "@R": the record of the layout around (the context), never sent as text.
  expect(resolveRecordParameters('{"Recipe": "@R .pyGUID", "Kind": "Soup"}', never, { pyGUID: 'R-9' })).toEqual({ params: { Recipe: 'R-9', Kind: 'Soup' }, missing: [], problem: '' });
  expect(resolveRecordParameters('{"Recipe": "@R .pyGUID"}', never).missing).toEqual(['.pyGUID (record)']);
});

test('a record inside a repeat reads the row it is in ("@R"), and text reads the record ({.X}) or the case ({@P .X})', async () => {
  const Inner = () => <>{JSON.stringify(useRecord())}</>;
  const load = jest.fn(async (_spec: RecordSpec, params: Record<string, unknown>) => ({ rows: [{ Calories: params.pyGUID === 'R-1' ? 320 : 410 }] }));
  render(<StudioRecord spec={spec()} load={async () => ({ rows: [{ pyGUID: 'R-1' }, { pyGUID: 'R-2' }] })} caseValue={never}>
    {() => <StudioRecord spec={spec({ mode: 'single', dataPage: 'D_Recipe', parameters: '{"pyGUID": "@R .pyGUID"}' })} load={load} caseValue={never}>{() => <Inner />}</StudioRecord>}
  </StudioRecord>);
  await waitFor(() => expect(screen.getAllByRole('listitem').map(item => item.textContent)).toEqual(['{"Calories":320}', '{"Calories":410}']));
  expect(recordText('{.RecipeName} for {@P .Name} ({.Missing})', { RecipeName: 'Pho' }, path => (path === 'Name' ? 'Ana' : 'case'))).toBe('Pho for Ana ()');
  expect(recordText('{.Name} / {@P .Name}', undefined, () => 'Ana')).toBe('Ana / Ana');
});

test('at most four record requests run at a time', async () => {
  let running = 0, most = 0;
  const releases: Array<() => void> = [];
  const task = () => new Promise<void>(resolve => { running += 1; most = Math.max(most, running); releases.push(() => { running -= 1; resolve(); }); });
  const all = Array.from({ length: 7 }, () => limited(task));
  await act(async () => undefined);
  expect(releases).toHaveLength(4);
  while (releases.length) { await act(async () => { releases.shift()!(); }); }
  await Promise.all(all);
  expect(most).toBe(4);
});

test('exported app loader: GET data_views with dataViewParameters for a page (fields flat), POST with paging and totalCount for a list', async () => {
  const calls: unknown[][] = [];
  const call = async (...args: unknown[]) => { calls.push(args); return args[0] === 'GET' ? { status: 200, data: { RecipeName: 'Pho', pyGUID: 'R-1' } } : { status: 200, data: { data: [{ RecipeName: 'A' }], totalCount: 3 } }; };
  const load = dxRecordLoader(call as never);
  expect(await load(spec({ mode: 'single', dataPage: 'D_Recipe' }), { pyGUID: 'R-1' })).toEqual({ rows: [{ RecipeName: 'Pho', pyGUID: 'R-1' }] });
  expect(calls[0]).toEqual(['GET', `data_views/D_Recipe?dataViewParameters=${encodeURIComponent('{"pyGUID":"R-1"}')}`]);
  expect(await load(spec({ limit: 3 }), { Owner: 'O-1' })).toEqual({ rows: [{ RecipeName: 'A' }], total: 3 });
  expect(calls[1]).toEqual(['POST', 'data_views/D_RecipeList', { dataViewParameters: { Owner: 'O-1' }, includeTotalCount: true, paging: { pageNumber: 1, pageSize: 3 } }]);
  await expect(dxRecordLoader(async () => ({ status: 500, data: {} }))(spec(), {})).rejects.toThrow(/HTTP 500/);
});

let next = 0;
const n = (kind: string, props: Partial<PreviewNode> = {}, children: PreviewNode[] = []): PreviewNode => ({
  id: `r${++next}`, kind, name: kind, text: '', detail: '', tone: 'neutral', gap: 16, padding: 0, width: 0, height: 0,
  marginTop: 0, marginBottom: 0, x: 0, y: 0, w: 0, align: 'stretch', value: 0, required: false, variant: '',
  color: '', background: '', borderColor: '', property: '', options: {}, ...props, children
});
const preview = (root: PreviewNode): PreviewPayload => ({
  type: 'studio-preview', version: 1, name: 'Records', dark: false, theme: {},
  page: { background: '#ffffff', foreground: '#18181b', muted: '#71717a', border: '#e4e4e7', primary: '#c2410c' },
  themeCss: '', css: '', root, values: { Name: 'Ana', RecipeName: 'Case title' }
});
const listData = { spec: { kind: 'list', title: 'Steps', caption: '', fields: ['Step'], labels: [], limit: 5, aggregate: 'count', chartType: 'bar' }, dataPage: 'D_Steps', parameters: '{"Recipe":"@R .pyGUID"}' } as const;
const design = () => preview(n('column', {}, [n('card', { name: 'Recipes', record: spec({ dataPage: 'D_RecipeList', parameters: '{"Owner": "@P .OwnerID"}' }) }, [
  n('heading', { text: '{.RecipeName} for {@P .Name}' }), n('badge', { text: 'x', recordProperty: 'Status' }), n('list', { text: 'Steps', data: listData as never }),
])]));

test('the runner validates a record layout: plain values only, on layouts only', () => {
  expect(validPreview(design())).toBe(true);
  expect(validPreview(preview(n('column', {}, [n('heading', { record: spec() })])))).toBe(false);
  expect(validPreview(preview(n('column', {}, [n('card', { record: { ...spec(), limit: 99 } })])))).toBe(false);
  expect(validPreview(preview(n('column', {}, [n('card', { record: { ...spec(), sample: 'text' as never } })])))).toBe(false);
});

test('the studio\'s preview (no Pega) draws a repeat with its sample record twice, {.X} from the record and {@P .X} from the case', () => {
  render(<ConstellationPreview payload={design()} notes={false} />);
  expect(screen.getAllByRole('heading', { name: 'Sample soup for Ana' })).toHaveLength(2);
  expect(screen.queryByText(/Case title/)).toBeNull();
});

test('Run in Pega: the record layout reads its list data page through PCore; the data part inside reads its row ("@R")', async () => {
  const data: unknown[][] = [];
  (window as any).PCore = {
    getDataPageUtils: () => ({
      getDataAsync: async (...args: unknown[]) => {
        data.push(args);
        if (args[0] === 'D_RecipeList') return { data: [{ RecipeName: 'Pho', Status: 'Open', pyGUID: 'R-1' }, { RecipeName: 'Pad thai', Status: 'Done', pyGUID: 'R-2' }], totalCount: 2 };
        return { data: [{ Step: `Step of ${(args[2] as { Recipe: string }).Recipe}` }], totalCount: 1 };
      },
      getPageDataAsync: async () => ({}),
    }),
    getStore: () => ({ subscribe: () => () => undefined }),
  };
  const getPConnect = () => ({ getValue: (path: string) => ({ '.OwnerID': 'O-1' } as Record<string, unknown>)[path], getContextName: () => 'app/primary_1/workarea_1' });
  render(<ConstellationPreview payload={design()} pegaConnect={getPConnect} notes={false} />);
  expect(await screen.findByRole('heading', { name: 'Pho for Ana' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Pad thai for Ana' })).toBeInTheDocument();
  expect(data[0].slice(0, 5)).toEqual(['D_RecipeList', 'app/primary_1/workarea_1', { Owner: 'O-1' }, { pageNumber: 1, pageSize: 5 }, null]);
  expect(screen.getByText('Open')).toBeInTheDocument();
  expect(screen.getByText('Done')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByText('Step of R-1')).toBeInTheDocument());
  expect(screen.getByText('Step of R-2')).toBeInTheDocument();
});

// ── Review fixes (2026-11-28) ────────────────────────────────────────────────────────────────────────────────────────

test('a loader that arrives after the first render starts the load (no endless "Loading…")', async () => {
  const draw = (load?: () => Promise<RecordLoad>) => <StudioRecord spec={spec({ mode: 'single', dataPage: 'D_Recipe' })} load={load} caseValue={never}>{record => <Title record={record} />}</StudioRecord>;
  const { rerender } = render(draw());
  expect(screen.getByRole('heading', { name: 'Sample soup' })).toBeInTheDocument();
  rerender(draw(async () => ({ rows: [{ RecipeName: 'Pho' }] })));
  expect(await screen.findByRole('heading', { name: 'Pho' })).toBeInTheDocument();
});

test('new parameters keep the current rows visible (aria-busy) until the new ones arrive', async () => {
  const answers: Array<(load: RecordLoad) => void> = [];
  const load = jest.fn(() => new Promise<RecordLoad>(resolve => { answers.push(resolve); }));
  const draw = (owner: string) => <StudioRecord spec={spec({ parameters: '{"Owner": "@P .Owner"}' })} load={load} caseValue={() => owner}>{record => <Title record={record} />}</StudioRecord>;
  const { rerender, container } = render(draw('O-1'));
  await waitFor(() => expect(answers).toHaveLength(1));
  await act(async () => answers[0]({ rows: [{ RecipeName: 'Old', pyGUID: 'R-1' }] }));
  rerender(draw('O-2'));
  expect(screen.getByRole('heading', { name: 'Old' })).toBeInTheDocument();
  expect(container.querySelector('.studio-record')).toHaveAttribute('aria-busy', 'true');
  await waitFor(() => expect(answers).toHaveLength(2));
  await act(async () => answers[1]({ rows: [{ RecipeName: 'New', pyGUID: 'R-2' }] }));
  expect(screen.getByRole('heading', { name: 'New' })).toBeInTheDocument();
  expect(container.querySelector('.studio-record')).not.toHaveAttribute('aria-busy');
});

test('Retry keeps focus on the layout and asks Pega again past its cache (invalidateCache / markDataInstanceDirty)', async () => {
  const calls: unknown[][] = [];
  let fail = true;
  (window as any).PCore = {
    getDataPageUtils: () => ({
      getPageDataAsync: async (...args: unknown[]) => { calls.push(['page', ...args]); if (fail) throw new Error('D_Recipe: HTTP 500'); return { RecipeName: 'Pho' }; },
      getDataAsync: async (...args: unknown[]) => { calls.push(['list', ...args]); return { data: [] }; },
      markDataInstanceDirty: (...args: unknown[]) => { calls.push(['dirty', ...args]); },
    }),
  };
  const load = pegaRecordLoader(() => ({ getContextName: () => 'ctx' }));
  render(<StudioRecord spec={spec({ mode: 'single', dataPage: 'D_Recipe', parameters: '{"pyGUID": "R-1"}' })} load={load} caseValue={never}>{record => <Title record={record} />}</StudioRecord>);
  const retry = await screen.findByRole('button', { name: 'Retry' });
  expect(calls[0]).toEqual(['page', 'D_Recipe', 'ctx', { pyGUID: 'R-1' }]);
  fail = false;
  retry.focus();
  await act(async () => { fireEvent.click(retry); });
  expect(await screen.findByRole('heading', { name: 'Pho' })).toBeInTheDocument();
  expect(document.activeElement).toHaveClass('studio-record');
  expect(calls[1]).toEqual(['page', 'D_Recipe', 'ctx', { pyGUID: 'R-1' }, { invalidateCache: true }]);
  await load(spec({ limit: 3 }), { Owner: 'O-1' }, { refresh: true });
  expect(calls.slice(2).map(call => call[0])).toEqual(['dirty', 'list']);
  expect(calls[2]).toEqual(['dirty', 'D_RecipeList', { Owner: 'O-1' }]);
});

test('only the outermost record layout announces; a repeat inside a repeat and a third level show why they are not drawn', async () => {
  const load = async (inner: RecordSpec) => ({ rows: inner.mode === 'single' ? [] : [{ pyGUID: 'R-1' }, { pyGUID: 'R-2' }] });
  render(<StudioRecord spec={spec()} load={load} caseValue={never}>
    {() => <StudioRecord spec={spec({ mode: 'single', dataPage: 'D_Recipe' })} load={load} caseValue={never}>{() => null}</StudioRecord>}
  </StudioRecord>);
  await waitFor(() => expect(screen.getAllByText('No record')).toHaveLength(2));
  expect(screen.queryAllByRole('status')).toHaveLength(0);
  const { unmount } = render(<StudioRecord spec={spec()} caseValue={never}>{() => <StudioRecord spec={spec()} caseValue={never}>{record => <Title record={record} />}</StudioRecord>}</StudioRecord>);
  expect(screen.getAllByText(/cannot sit inside another one/)).toHaveLength(2);
  expect(screen.queryAllByRole('alert')).toHaveLength(0);
  unmount();
  const single = spec({ mode: 'single' });
  render(<StudioRecord spec={single} caseValue={never}>{() => <StudioRecord spec={single} caseValue={never}>{() => <StudioRecord spec={single} caseValue={never}>{record => <Title record={record} />}</StudioRecord>}</StudioRecord>}</StudioRecord>);
  expect(screen.getByText(/nest at most two deep/)).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Sample soup' })).toBeNull();
});

test('the request limit: a request that never answers frees its place after the timeout; a row gone before its turn never asks', async () => {
  const started: string[] = [];
  const hang = (name: string) => () => { started.push(name); return new Promise<void>(() => undefined); };
  const stuck = Array.from({ length: 4 }, (_, index) => limited(hang(`stuck${index}`), () => true, 20).catch((error: Error) => error.message));
  let alive = true;
  const gone = limited(hang('gone'), () => alive).catch((error: Error) => error.message);
  const after = limited(async () => { started.push('after'); return 'ran'; });
  alive = false;
  expect(started).toEqual(['stuck0', 'stuck1', 'stuck2', 'stuck3']);
  expect(await Promise.all(stuck)).toEqual(Array(4).fill('The data page did not answer in time.'));
  expect(await gone).toBe('Not needed any more.');
  expect(await after).toBe('ran');
  expect(started).not.toContain('gone');
});

test('a page holding only Pega\'s px/pz fields is no record', async () => {
  const load = dxRecordLoader(async () => ({ status: 200, data: { pxObjClass: 'MyOrg-Data-Recipe', pzStatus: 'valid' } }));
  expect(await load(spec({ mode: 'single', dataPage: 'D_Recipe' }), {})).toEqual({ rows: [] });
});

test('Run in Pega: bound displays inside a record layout read the record like the published template (number, picture, video, photo; never a page)', () => {
  const card = n('card', { record: spec({ mode: 'single', dataPage: '', sample: { Done: 40, Ring: '75', Photo: 'https://example.com/a.png', Clip: 'https://example.com/v.mp4', Name: 'Ana', Page: { X: 1 }, Face: 'https://example.com/f.png' } }) }, []);
  const read = (node: PreviewNode) => fromRecord(node, card.record!.sample);
  expect(read(n('progress', { recordProperty: 'Done', value: 10 })).value).toBe(40);
  expect(read(n('progressring', { recordProperty: 'Ring', value: 10 })).value).toBe(75);
  expect(read(n('image', { recordProperty: 'Photo', detail: 'https://example.com/sample.png' })).detail).toBe('https://example.com/a.png');
  expect(read(n('video', { recordProperty: 'Clip' })).detail).toBe('https://example.com/v.mp4');
  expect(read(n('badge', { recordProperty: 'Page', text: 'Designed' })).text).toBe('Designed');
  expect(read(n('metric', { recordProperty: 'Name', text: 'x' })).text).toBe('Ana');
  card.children.push(n('avatar', { text: 'x', recordProperty: 'Name', recordPhoto: 'Face' }));
  const { container } = render(<ConstellationPreview payload={preview(n('column', {}, [card]))} notes={false} />);
  expect(container.querySelector('img[src="https://example.com/f.png"]')).not.toBeNull();
  expect(validPreview(preview(n('column', {}, [n('card', { record: spec() }, [n('avatar', { recordPhoto: 'bad path!' })])])))).toBe(false);
});

test('a list PCore serves from its cache ({ data } without totalCount) keeps "Showing N of M" from the first answer', async () => {
  let cached = false;
  (window as any).PCore = {
    getDataPageUtils: () => ({
      getDataAsync: async () => {
        const answer = cached ? { data: [{ RecipeName: 'A' }, { RecipeName: 'B' }] } : { data: [{ RecipeName: 'A' }, { RecipeName: 'B' }], totalCount: 5 };
        cached = true;
        return answer;
      },
    }),
  };
  const load = pegaRecordLoader(() => ({ getContextName: () => 'ctx' }));
  const first = await load(spec({ limit: 2, dataPage: 'D_CachedList' }), {});
  const second = await load(spec({ limit: 2, dataPage: 'D_CachedList' }), {});
  expect(first.total).toBe(5);
  expect(second.total).toBe(5);
  // Another page size or other parameters never borrow that total.
  expect((await load(spec({ limit: 3, dataPage: 'D_CachedList' }), {})).total).toBeUndefined();
  expect((await load(spec({ limit: 2, dataPage: 'D_CachedList' }), { Owner: 'O-1' })).total).toBeUndefined();
});
