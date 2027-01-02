import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StudioWidget, sanitizeRich } from './StudioWidgets';
import type { PickRow, PickSource, WidgetColors } from './StudioWidgets';

const colors: WidgetColors = { primary: '#4f46e5', primaryForeground: '#ffffff', background: '#ffffff', foreground: '#111827', muted: '#f3f4f6', mutedForeground: '#6b7280', border: '#e5e7eb', card: '#ffffff', success: '#16a34a', warning: '#d97706', destructive: '#dc2626' };
const records: PickRow[] = [{ label: 'Weeknight dinners', value: 'COL-1', extra: ['12'] }, { label: 'Baking basics', value: 'COL-2', extra: ['8'] }];

test('rich text keeps only a safe subset: no scripts, handlers, styles or non-https links', () => {
  expect(sanitizeRich('<p onclick="x()">Hi <b>there</b><script>alert(1)</script></p><img src=x onerror=alert(1)><a href="javascript:alert(1)">bad</a><a href="https://example.com/a">good</a><span style="color:red">red</span>'))
    .toBe('<p>Hi <b>there</b></p>bad<a href="https://example.com/a" target="_blank" rel="noopener noreferrer">good</a>red');
  expect(sanitizeRich('<div>one</div><ul><li>two</li></ul><h3>three</h3>')).toBe('<p>one</p><ul><li>two</li></ul><h3>three</h3>');
});

test('rich text editor: a toolbar, an editable area with the sample, and the sanitised value on blur', () => {
  const set = jest.fn();
  render(<StudioWidget spec={{ kind: 'richtext', label: 'Method', property: 'Method', toolbar: 'full', rows: 4, sample: 'Whisk the eggs.' }} colors={colors} set={set} />);
  expect(screen.getByRole('toolbar', { name: 'Formatting for Method' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Underline' })).toBeTruthy();
  const area = screen.getByRole('textbox', { name: 'Method' });
  expect(area.innerHTML).toBe('<p>Whisk the eggs.</p>');
  area.innerHTML = '<p>Bake <b>25</b> minutes</p><img src=x onerror="alert(1)">';
  fireEvent.blur(area);
  expect(set).toHaveBeenLastCalledWith('<p>Bake <b>25</b> minutes</p>');
});

test('location: typed address is the value; the map link follows it', () => {
  const set = jest.fn();
  render(<StudioWidget spec={{ kind: 'location', label: 'Pickup location', property: 'PickupLocation', sample: '', map: true, current: true }} colors={colors} set={set} />);
  fireEvent.change(screen.getByLabelText('Pickup location'), { target: { value: '10 Downing Street, London' } });
  expect(set).toHaveBeenLastCalledWith('10 Downing Street, London');
  expect(screen.getByRole('link', { name: 'Show on map' }).getAttribute('href')).toBe('https://www.openstreetmap.org/search?query=10%20Downing%20Street%2C%20London');
  expect(screen.getByRole('button', { name: 'Use my location' })).toBeTruthy();
});

test('reference: records from the data page (loadOptions), chosen in a table; the key is the value', async () => {
  const set = jest.fn();
  const source: PickSource = { dataPage: 'D_RecipeCollectionList', labelProperty: 'RecipeCollectionName', keyProperty: 'pyGUID', columns: ['Recipes'] };
  const loadOptions = jest.fn(async () => records);
  render(<StudioWidget spec={{ kind: 'reference', label: 'Recipe collection', property: 'RecipeCollection.pyGUID', display: 'table', choices: [], columns: ['Recipes'], source }} colors={colors} set={set} loadOptions={loadOptions} />);
  await waitFor(() => expect(screen.getByRole('radio', { name: 'Choose Baking basics' })).toBeTruthy());
  expect(loadOptions).toHaveBeenCalledWith(source);
  expect(screen.getByRole('columnheader', { name: 'Recipes' })).toBeTruthy();
  fireEvent.click(screen.getByRole('radio', { name: 'Choose Baking basics' }));
  expect(set).toHaveBeenLastCalledWith('COL-2');
});

test('reference combobox and user reference: search and pick; without a data page the samples are used', async () => {
  const set = jest.fn();
  render(<StudioWidget spec={{ kind: 'userref', label: 'Reviewer', property: 'Reviewer', display: 'search', choices: [{ label: 'Priya Shah', value: 'priya.shah' }, { label: 'Marco Rossi', value: 'marco.rossi' }], columns: [] }} colors={colors} set={set} value="marco.rossi" />);
  const box = screen.getByRole('combobox', { name: 'Reviewer' }) as HTMLInputElement;
  expect(box.value).toBe('Marco Rossi');
  fireEvent.focus(box);
  fireEvent.change(box, { target: { value: 'pri' } });
  expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['PSPriya Shah']);
  fireEvent.keyDown(box, { key: 'Enter' });
  expect(set).toHaveBeenLastCalledWith('priya.shah');
  // A data page that fails shows why, instead of an empty list.
  const failing = jest.fn(async () => { throw new Error('Data page not found'); });
  await act(async () => { render(<StudioWidget spec={{ kind: 'reference', label: 'Collection', property: 'C.pyGUID', display: 'dropdown', choices: records, columns: [], source: { dataPage: 'D_Missing', labelProperty: 'pyLabel', keyProperty: 'pyGUID', columns: [] } }} colors={colors} set={set} loadOptions={failing} />); });
  expect(screen.getByText('Data page not found')).toBeTruthy();
});

// Known issue 2026-12-19 (review): the star is hidden from screen readers, so a required field says so itself.
test('required rich text and location: named by their label, marked required', () => {
  render(<StudioWidget spec={{ kind: 'richtext', label: 'Method', property: 'Method', toolbar: 'full', rows: 4, sample: '', required: true }} colors={colors} set={() => undefined} />);
  expect(screen.getByRole('textbox', { name: 'Method' }).getAttribute('aria-required')).toBe('true');
  render(<StudioWidget spec={{ kind: 'location', label: 'Pickup location', property: 'PickupLocation', sample: '', map: false, current: false, required: true }} colors={colors} set={() => undefined} />);
  expect(screen.getByRole('textbox', { name: 'Pickup location' }).getAttribute('aria-required')).toBe('true');
});
