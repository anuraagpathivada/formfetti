import { act, fireEvent, render, screen } from '@testing-library/react';
import { StudioClick, recordPageOf } from './StudioInteractive';

const types = {
  getDataPageKeys: (page: string) => (page === 'D_Recipe' ? [{ keyName: 'pyGUID', isAlternateKeyStorage: true, linkedField: 'pyGUID' }] : []),
  getLookUpDataPage: (type: string) => (type === 'MyOrg-Data-Recipe' ? 'D_Recipe' : ''),
  getLookUpDataPageInfo: (type: string) => (type === 'MyOrg-Data-Recipe' ? { isAlternateKeyStorage: true, parameters: { pyGUID: '@P .pyGUID' } } : undefined),
};
beforeEach(() => { (window as any).PCore = { getDataTypeUtils: () => types }; });

test('Open this record: one record uses its layout\'s data page and keys; a row of a list the lookup data page of its class', () => {
  expect(recordPageOf({ row: { RecipeName: 'Soup', pyGUID: 'R-1' }, page: 'D_Recipe', mode: 'single' })).toEqual({ page: 'D_Recipe', params: { pyGUID: 'R-1' } });
  expect(recordPageOf({ row: { pxObjClass: 'MyOrg-Data-Recipe', pyGUID: 'R-2' }, page: 'D_RecipeList', mode: 'repeat' })).toEqual({ page: 'D_Recipe', params: { pyGUID: 'R-2' } });
  // Nothing Pega can open: a row without a class, a key without a value.
  expect(recordPageOf({ row: { pyGUID: 'R-3' }, page: 'D_RecipeList', mode: 'repeat' })).toBeUndefined();
  expect(recordPageOf({ row: { RecipeName: 'Soup' }, page: 'D_Recipe', mode: 'single' })).toBeUndefined();
});

test('clicking a part with "record:" opens the record with Pega\'s showData(pyDetails, page, keys); without a record it says why', async () => {
  const shown: unknown[][] = [];
  const getPConnect = () => ({ getActionsApi: () => ({ showData: async (...args: unknown[]) => { shown.push(args); } }), getValue: () => '' });
  render(<StudioClick target='record:' label='Open recipe' getPConnect={getPConnect} record={{ pxObjClass: 'MyOrg-Data-Recipe', pyGUID: 'R-2' }} recordPage='D_RecipeList' recordMode='repeat'><span>Soup</span></StudioClick>);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Open recipe' })); });
  expect(shown).toEqual([['pyDetails', 'D_Recipe', { pyGUID: 'R-2' }]]);
  render(<StudioClick target='record:' label='Lonely' getPConnect={getPConnect}><span>No record</span></StudioClick>);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Lonely' })); });
  expect(screen.getByText(/inside a record layout/)).toBeInTheDocument();
  expect(shown).toHaveLength(1);
});

test('in the studio\'s SDK runner "Open this record" never calls showData (the SDK cannot draw the record page) and says where it opens', async () => {
  const shown: unknown[][] = [];
  const getPConnect = () => ({ getActionsApi: () => ({ showData: async (...args: unknown[]) => { shown.push(args); } }), getValue: () => '' });
  document.documentElement.dataset.formfettiSdkRunner = '1';
  try {
    render(<StudioClick target='record:' label='Open recipe in runner' getPConnect={getPConnect} record={{ pxObjClass: 'MyOrg-Data-Recipe', pyGUID: 'R-2' }} recordPage='D_RecipeList' recordMode='repeat'><span>Soup</span></StudioClick>);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Open recipe in runner' })); });
    expect(shown).toEqual([]);
    expect(screen.getByText(/opens on its own page in the Work Portal/)).toBeInTheDocument();
  } finally { delete document.documentElement.dataset.formfettiSdkRunner; }
});
