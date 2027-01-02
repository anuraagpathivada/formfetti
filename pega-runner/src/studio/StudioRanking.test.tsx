import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StudioWidget } from './StudioWidgets';
import type { WidgetColors } from './StudioWidgets';
import { pickSourceOf } from './ConstellationPreview';
import type { PreviewNode } from './ConstellationPreview';

const colors: WidgetColors = { primary: '#4f46e5', primaryForeground: '#ffffff', background: '#ffffff', foreground: '#18181b', muted: '#f4f4f5', mutedForeground: '#71717a', border: '#e4e4e7', card: '#ffffff', success: '#16a34a', warning: '#d97706', destructive: '#dc2626' };
const source = { dataPage: 'D_CuisineList', labelProperty: 'CuisineName', keyProperty: 'CuisineName', columns: [] };

test('a ranking from a data page ranks the records\' labels, keeps the saved order and saves labels', async () => {
  const set = jest.fn();
  const loadOptions = jest.fn(async (..._args: unknown[]) => [{ label: 'Thai', value: 'Thai' }, { label: 'Italian', value: 'Italian' }, { label: 'Thai', value: 'Thai' }]);
  // A new loader function on every render (as a template passes it) loads once per source.
  const { rerender } = render(<StudioWidget spec={{ kind: 'ranking', label: 'Favourite cuisines', property: 'Cuisines', options: ['Fixed'], source }} colors={colors} value={'Italian\nGone'} set={set} loadOptions={(...args) => loadOptions(...args)} />);
  expect(screen.getByText('Loading…')).toBeTruthy();
  await waitFor(() => expect(screen.getByText('Thai')).toBeTruthy());
  rerender(<StudioWidget spec={{ kind: 'ranking', label: 'Favourite cuisines', property: 'Cuisines', options: ['Fixed'], source }} colors={colors} value={'Italian\nGone'} set={set} loadOptions={(...args) => loadOptions(...args)} />);
  expect(loadOptions).toHaveBeenCalledTimes(1);
  expect(loadOptions).toHaveBeenCalledWith(source);
  // Saved order first (an item the data page no longer has drops out), duplicates once, fixed items not shown.
  const items = screen.getAllByRole('listitem').map(item => item.textContent);
  expect(items[0]).toContain('Italian');
  expect(items[1]).toContain('Thai');
  expect(items).toHaveLength(2);
  expect(screen.queryByText('Fixed')).toBeNull();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Move Thai up' })); });
  expect(set).toHaveBeenLastCalledWith('Thai\nItalian');
});

test('a ranking says why it has no items; without a loader it keeps its fixed items', async () => {
  render(<StudioWidget spec={{ kind: 'ranking', label: 'R', property: '', options: ['A'], source }} colors={colors} loadOptions={async () => { throw new Error('D_CuisineList is not a list data page'); }} />);
  await waitFor(() => expect(screen.getByRole('status').textContent).toBe('D_CuisineList is not a list data page'));
  render(<StudioWidget spec={{ kind: 'ranking', label: 'S', property: '', options: ['Fixed one'], source }} colors={colors} />);
  expect(screen.getByText('Fixed one')).toBeTruthy();
});

test('Run in Pega reads a ranking\'s items from the data page named in its options', () => {
  const node = { id: 'r1', kind: 'ranking', options: { dataPageName: 'D_CuisineList', labelProperty: 'CuisineName' } } as unknown as PreviewNode;
  expect(pickSourceOf(node)).toEqual({ dataPage: 'D_CuisineList', labelProperty: 'CuisineName', keyProperty: 'CuisineName', columns: [], nodeId: 'r1' });
  expect(pickSourceOf({ ...node, options: {} } as PreviewNode)).toBeUndefined();
});
