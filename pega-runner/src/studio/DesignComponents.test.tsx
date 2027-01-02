import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import DesignComponents, { caseValue } from './DesignComponents';
import { resolveParameters } from './StudioData';
import type { StudioComponent } from './design';

const table: StudioComponent = {
  id: 't', kind: 'datatable', title: 'Open cases',
  data: { spec: { kind: 'datatable', title: 'Open cases', caption: '', fields: ['pyID', 'pyStatusWork'], labels: ['Case', 'Status'], limit: 10, aggregate: 'count', chartType: 'bar' }, dataPage: 'D_CaseList', parameters: '{}', sample: [{ pyID: 'SAMPLE-1', pyStatusWork: 'Open' }] },
};
const kpi: StudioComponent = {
  id: 'k', kind: 'stat', title: 'Revenue',
  data: { spec: { kind: 'stat', title: 'Monthly revenue', caption: '', fields: ['col0'], labels: [], limit: 1, aggregate: 'count', chartType: 'bar' }, dataPage: '', parameters: '{}', sample: [{ col0: '£48,250' }] },
};
const hero: StudioComponent = { id: 'h', kind: 'hero', title: 'Welcome', html: '<section class="p-4">Welcome back</section>' };
// Pega's documented container calls (catalog pcore-case-collaboration-details.md:17-18): the active item under
// app/primary, then its data context.
const containerUtils = (context: string) => ({
  getActiveContainerItemName: (target: string) => (target === 'app/primary' ? 'app/primary_1' : null),
  getDataContextName: (item: string) => (item === 'app/primary_1' ? context : null),
});

test('bound data loads live through PCore once Pega is ready; sample components show design data', async () => {
  (window as any).PCore = { getDataPageUtils: () => ({ getDataAsync: async (name: string) => ({ data: name === 'D_CaseList' ? [{ pyID: 'C-42', pyStatusWork: 'Resolved' }] : [] }) }) };
  render(<DesignComponents components={[table, kpi, hero]} css='.p-4{padding:1rem}' theme='' pegaReady />);
  expect(await screen.findByText('C-42')).toBeInTheDocument();
  expect(screen.queryByText('SAMPLE-1')).not.toBeInTheDocument();
  // Live data names no data page: that is for the developer, not the people using the app.
  expect(screen.queryByText('D_CaseList')).not.toBeInTheDocument();
  expect(screen.getByText('£48,250')).toBeInTheDocument();
  expect(screen.getByTitle('Welcome (design snapshot)')).toHaveAttribute('sandbox', 'allow-same-origin');
});

test('load errors are shown, never replaced by sample rows', async () => {
  (window as any).PCore = { getDataPageUtils: () => ({ getDataAsync: async () => { throw new Error('Access denied to D_CaseList'); } }) };
  render(<DesignComponents components={[table]} css='' theme='' pegaReady />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Access denied to D_CaseList');
  expect(screen.queryByText('SAMPLE-1')).not.toBeInTheDocument();
});

test('"@P .Property" parameters read the open case and wait until it has a value', async () => {
  const caseData: Record<string, unknown> = {};
  const listeners: Array<() => void> = [];
  const calls: unknown[] = [];
  (window as any).PCore = {
    getContainerUtils: () => containerUtils('app/primary_1'),
    getStoreValue: (path: string, page: string, context: string) => (page === 'caseInfo.content' && context === 'app/primary_1' ? caseData[path.slice(1)] : undefined),
    getStore: () => ({ subscribe: (listener: () => void) => { listeners.push(listener); return () => undefined; } }),
    getDataPageUtils: () => ({ getDataAsync: async (_name: string, _context: string, params: unknown) => { calls.push(params); return { data: [{ pyID: 'C-77', pyStatusWork: 'Open' }] }; } }),
  };
  const bound: StudioComponent = { ...table, id: 'p', data: { ...table.data!, parameters: '{"CustomerID": "@P .CustomerID", "Max": 5}' } };
  const { act } = await import('react');
  render(<DesignComponents components={[bound]} css='' theme='' pegaReady />);
  expect(await screen.findByText(/Waiting for \.CustomerID on the case/)).toBeInTheDocument();
  expect(calls).toHaveLength(0);
  caseData.CustomerID = 'CUST-9';
  await act(async () => { listeners.forEach(listener => listener()); });
  expect(await screen.findByText('C-77')).toBeInTheDocument();
  expect(calls).toEqual([{ CustomerID: 'CUST-9', Max: 5 }]);
});

test('"@P .pzInsKey" reads caseInfo.ID: DX API v2 keeps the case key beside the content', () => {
  const store: Record<string, Record<string, unknown>> = {
    'caseInfo.content': { RecipeTitle: 'Pho' },
    caseInfo: { ID: 'MYORG-DIYRECIPE-WORK RS-3', businessID: 'RS-3' },
  };
  (window as any).PCore = {
    getContainerUtils: () => containerUtils('app/primary_1'),
    getStoreValue: (path: string, scope: string) => store[scope]?.[path.slice(1)],
  };
  expect(caseValue('pzInsKey')).toBe('MYORG-DIYRECIPE-WORK RS-3');
  expect(caseValue('pyID')).toBe('RS-3');
  expect(caseValue('RecipeTitle')).toBe('Pho');
  expect(resolveParameters('{"CaseInstanceKey": "@P .pzInsKey"}', caseValue).params).toEqual({ CaseInstanceKey: 'MYORG-DIYRECIPE-WORK RS-3' });
  delete (window as any).PCore;
});

test('Run in Pega: selected rows run the bulk action after a confirmation, every case gets a result, the rows reload', async () => {
  const rows = [{ pyID: 'C-1', pzInsKey: 'W C-1', pyStatusWork: 'Open' }, { pyID: 'C-2', pzInsKey: 'W C-2', pyStatusWork: 'Open' }, { pyID: 'C-3', pzInsKey: 'W C-3', pyStatusWork: 'Open' }];
  let loads = 0;
  const calls: unknown[][] = [];
  (window as any).PCore = {
    getDataPageUtils: () => ({ getDataAsync: async () => { loads++; return { data: rows }; } }),
    getRestClient: () => ({ invokeCustomRestApi: async (url: string, options: { method: string; headers: Record<string, string> }) => {
      calls.push([options.method, url, options.headers['If-Match']]);
      if (url.includes('C-2') && options.method === 'PUT') throw { response: { status: 423, data: { errorDetails: [{ localizedValue: 'Locked by Sam' }] } } };
      return { status: 200, data: {}, headers: { etag: `"${url.length}"` } };
    } })
  };
  const bulk: StudioComponent = { ...table, data: { ...table.data!, spec: { ...table.data!.spec, select: 'multi', bulk: { label: 'Close selected', kind: 'stage', id: 'ALT3' } } } };
  render(<DesignComponents components={[bulk]} css='' theme='' pegaReady />);
  await screen.findByText('C-1');
  const button = screen.getByRole('button', { name: 'Close selected' });
  expect(button).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select C-1' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select C-2' }));
  expect(screen.getByText('2 selected')).toBeInTheDocument();
  fireEvent.click(button);
  const dialog = screen.getByRole('alertdialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(calls).toEqual([]); // Cancel does nothing
  fireEvent.click(button);
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Close selected' }));
  expect(await screen.findByText('1 changed, 1 not changed.')).toBeInTheDocument();
  expect(screen.getByText(/Locked: someone else has this case open \(Locked by Sam\)\. Not changed\./)).toBeInTheDocument();
  expect(calls.map(call => `${call[0]} ${call[1]}`)).toEqual([
    'GET /api/application/v2/cases/W%20C-1?viewType=none', 'PUT /api/application/v2/cases/W%20C-1/stages/ALT3',
    'GET /api/application/v2/cases/W%20C-2?viewType=none', 'PUT /api/application/v2/cases/W%20C-2/stages/ALT3'
  ]);
  expect(calls[1][2]).toBe(`"${'/api/application/v2/cases/W%20C-1?viewType=none'.length}"`); // the eTag read just before
  await waitFor(() => expect(loads).toBe(2)); // reloaded after a change
  expect(await screen.findByText('1 selected')).toBeInTheDocument(); // the refused case stays selected
  // Select all on the page, then a single-select table uses radios.
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select all on this page' }));
  expect(screen.getByText('3 selected')).toBeInTheDocument();
});

test('a single-select table without a bulk action only selects; sample rows never run an action', async () => {
  delete (window as any).PCore;
  const single: StudioComponent = { ...table, data: { ...table.data!, dataPage: '', spec: { ...table.data!.spec, select: 'single', bulk: { label: 'Close selected', kind: 'stage', id: 'ALT3' } } } };
  render(<DesignComponents components={[single]} css='' theme='' pegaReady={false} />);
  fireEvent.click(screen.getByRole('radio', { name: 'Select SAMPLE-1' }));
  expect(screen.getByText('1 selected')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close selected' }));
  expect(screen.getByText(/runs live in Pega/)).toBeInTheDocument();
  expect(screen.queryByRole('alertdialog')).toBeNull();
});

test('the open case is read in the data context of app/primary\'s active item; app/primary_1 when Pega names none (A2)', () => {
  const asked: string[] = [];
  const read = (context: string) => (path: string, page: string, at: string) => { asked.push(`${path} ${page} ${at}`); return at === context ? 'Pho' : undefined; };
  // A second case opens a new item: its own context is read, not the first one's.
  (window as any).PCore = {
    getContainerUtils: () => ({ getActiveContainerItemName: (target: string) => (target === 'app/primary' ? 'app/primary_2' : null), getDataContextName: (item: string) => (item === 'app/primary_2' ? 'app/primary_2' : null) }),
    getStoreValue: read('app/primary_2'),
  };
  expect(caseValue('RecipeTitle')).toBe('Pho');
  expect(asked).toEqual(['.RecipeTitle caseInfo.content app/primary_2']);
  // No active item (or no data context for it): app/primary_1, as before.
  asked.length = 0;
  (window as any).PCore = { getContainerUtils: () => ({ getActiveContainerItemName: () => null, getDataContextName: () => null }), getStoreValue: read('app/primary_1') };
  expect(caseValue('RecipeTitle')).toBe('Pho');
  (window as any).PCore = { getContainerUtils: () => ({ getActiveContainerItemName: () => 'app/primary_3', getDataContextName: () => null }), getStoreValue: read('app/primary_1') };
  expect(caseValue('RecipeTitle')).toBe('Pho');
  expect(asked).toEqual(['.RecipeTitle caseInfo.content app/primary_1', '.RecipeTitle caseInfo.content app/primary_1']);
  delete (window as any).PCore;
});

test('a snapshot beside the case shows {.Property} as the open case\'s value, escaped (R12)', () => {
  (window as any).PCore = { getContainerUtils: () => containerUtils('app/primary_1'), getStoreValue: (path: string) => (path === '.RecipeTitle' ? 'Pho & <i>rice</i>' : undefined), getStore: () => ({ subscribe: () => () => undefined }) };
  render(<DesignComponents components={[{ ...hero, html: '<section>Welcome to {.RecipeTitle}{.Missing}</section>' }]} css='.p-4{}' theme='' pegaReady />);
  expect(screen.getByTitle('Welcome (design snapshot)').getAttribute('srcdoc')).toContain('<section>Welcome to Pho &#38; &#60;i&#62;rice&#60;/i&#62;</section>');
  delete (window as any).PCore;
});

test('a snapshot frame has the studio fonts from the runner itself, never from Google or the studio (N-1)', () => {
  render(<DesignComponents components={[{ ...hero, html: '<section>Welcome</section>' }]} css='.p-4{}' theme='' pegaReady={false} />);
  const doc = screen.getByTitle('Welcome (design snapshot)').getAttribute('srcdoc') ?? '';
  for (const family of ['Geist', 'Geist Mono', 'DM Sans', 'Manrope']) expect(doc).toContain(`font-family:'${family}'`);
  // The address webpack emits for each font file, made absolute on the runner's own page.
  expect(doc).toContain(`src:url('${new URL('/static/studio-font.woff2', document.baseURI).href}') format('woff2')`);
  expect(doc).not.toMatch(/fonts\.(googleapis|gstatic)\.com|\/assets\//);
});
