import { fireEvent, render, screen } from '@testing-library/react';
import { StudioWidget, selectedKeys } from './StudioWidgets';
import type { WidgetColors } from './StudioWidgets';

const colors: WidgetColors = { primary: '#4f46e5', primaryForeground: '#ffffff', background: '#ffffff', foreground: '#111827', muted: '#f3f4f6', mutedForeground: '#6b7280', border: '#e5e7eb', card: '#ffffff', success: '#16a34a', warning: '#d97706', destructive: '#dc2626' };
const choices = [{ label: 'Lemon cake', value: 'R-1' }, { label: 'Thai curry', value: 'R-2' }, { label: 'Sourdough', value: 'R-3' }];

test('Pega list values ({ pyGUID }) and plain keys both read as selected keys', () => {
  expect(selectedKeys([{ pyGUID: 'R-1' }, { pyGUID: 'R-3' }])).toEqual(['R-1', 'R-3']);
  expect(selectedKeys(['R-2'])).toEqual(['R-2']);
  expect(selectedKeys(undefined)).toEqual([]);
});

test('multi-select: search, choose with the keyboard, remove a chip; a host form is never submitted', () => {
  const set = jest.fn();
  const submit = jest.fn((event: { preventDefault: () => void }) => event.preventDefault());
  render(<form onSubmit={submit}><StudioWidget spec={{ kind: 'multiselect', label: 'Paired recipes', property: 'PairedRecipes', choices }} colors={colors} value={[{ pyGUID: 'R-1' }]} set={set} /></form>);
  expect(screen.getByText('Lemon cake')).toBeTruthy();
  const box = screen.getByRole('combobox', { name: 'Paired recipes' });
  fireEvent.focus(box);
  fireEvent.change(box, { target: { value: 'thai' } });
  expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['Thai curry']);
  fireEvent.keyDown(box, { key: 'Enter' });
  expect(set).toHaveBeenLastCalledWith(['R-1', 'R-2']);
  fireEvent.click(screen.getByRole('button', { name: 'Remove Lemon cake' }));
  expect(set).toHaveBeenLastCalledWith(['R-2']);
  expect(submit).not.toHaveBeenCalled();
});

test('required choices widgets show the required mark (T0-1)', () => {
  render(<StudioWidget spec={{ kind: 'multiselect', label: 'Paired recipes', property: 'PairedRecipes', choices, required: true }} colors={colors} />);
  // The star is drawn but not read out: the name stays the label, "required" comes from the control (known issue 2026-12-19).
  const box = screen.getByRole('combobox', { name: 'Paired recipes' });
  expect(box.getAttribute('aria-required')).toBe('true');
  expect(box.closest('.studio-widget')!.querySelector('.studio-widget-label')!.textContent).toBe('Paired recipes *');
  render(<StudioWidget spec={{ kind: 'checkboxgroup', label: 'Dietary needs', property: 'DietaryNeeds', choices, required: true }} colors={colors} />);
  expect(screen.getByRole('group', { name: 'Dietary needs (required)' })).toBeTruthy();
  expect(screen.getByText('*', { selector: 'legend span' }).getAttribute('aria-hidden')).toBe('true');
});

test('checkbox group: ticking keeps the choices in their order', () => {
  const set = jest.fn();
  render(<StudioWidget spec={{ kind: 'checkboxgroup', label: 'Dietary needs', property: 'DietaryNeeds', choices }} colors={colors} set={set} />);
  expect(screen.getByRole('group', { name: 'Dietary needs' })).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Sourdough' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Lemon cake' }));
  expect(set).toHaveBeenLastCalledWith(['R-1', 'R-3']);
});

// Published templates hand Pega's localization in as `t`: the widget's label and its own words follow it.
test("a widget's label and own words go through the translator", () => {
  const french: Record<string, string> = { 'Paired recipes': 'Recettes associées', 'Remove {0}': 'Retirer {0}', 'Search and choose': 'Rechercher et choisir' };
  render(<StudioWidget spec={{ kind: 'multiselect', label: 'Paired recipes', property: 'PairedRecipes', choices }} colors={colors} value={[{ pyGUID: 'R-1' }]} set={() => undefined} t={text => french[text] ?? text} />);
  expect(screen.getByRole('combobox', { name: 'Recettes associées' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Retirer Lemon cake' })).toBeTruthy();
});
