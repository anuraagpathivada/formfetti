import { fireEvent, render, screen } from '@testing-library/react';
import { StudioChat } from './StudioChat';
import type { ChatColors, ChatField } from './StudioChat';

const colors: ChatColors = { primary: '#4f46e5', primaryForeground: '#ffffff', background: '#ffffff', foreground: '#111827', muted: '#f3f4f6', mutedForeground: '#6b7280', border: '#e5e7eb', card: '#ffffff', destructive: '#dc2626' };
const fields: ChatField[] = [
  { id: 'a', property: 'RecipeTitle', label: 'Recipe title', type: 'text', required: true, options: [] },
  { id: 'b', property: 'EstimatedPreparationTime', label: 'Preparation time', type: 'number', required: false, options: [] },
];

// In Pega the template is drawn inside Pega's own <form>: answering a question must never submit that form
// (found live on 26.1: a nested form's submit closed the Work Portal preview window).
test('answering inside a host form never submits the host form (Next and Enter)', () => {
  const hostSubmit = jest.fn((event: { preventDefault: () => void }) => event.preventDefault());
  const set = jest.fn();
  const { container } = render(<form onSubmit={hostSubmit}><StudioChat fields={fields} values={{}} set={set} colors={colors} /></form>);
  expect(container.querySelectorAll('form form')).toHaveLength(0);
  fireEvent.change(screen.getByRole('textbox', { name: /Recipe title/ }), { target: { value: 'Soup' } });
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(set).toHaveBeenCalledWith('RecipeTitle', 'Soup');
  const minutes = screen.getByRole('spinbutton', { name: /Preparation time/ });
  fireEvent.change(minutes, { target: { value: '25' } });
  fireEvent.keyDown(minutes, { key: 'Enter' });
  expect(set).toHaveBeenCalledWith('EstimatedPreparationTime', 25);
  expect(hostSubmit).not.toHaveBeenCalled();
});

// Published templates hand Pega's localization in as `t`: the conversation's own words and the questions follow it.
test("the conversation's words go through the translator, values put in after translating", () => {
  const french: Record<string, string> = { Next: 'Suivant', Skip: 'Passer', Assistant: 'Assistant·e', 'Recipe title': 'Titre de la recette', 'Preparation time': 'Temps de préparation', '{0} (optional)': '{0} (facultatif)', 'This question needs an answer.': 'Cette question attend une réponse.', 'Enter {0} or more.': 'Saisissez {0} ou plus.' };
  const t = (text: string) => french[text] ?? text;
  const numbered: ChatField[] = [{ ...fields[0] }, { ...fields[1], min: 5 }];
  render(<StudioChat fields={numbered} values={{}} set={() => undefined} colors={colors} t={t} />);
  expect(screen.getAllByText('Titre de la recette').length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole('button', { name: 'Suivant' }));
  expect(screen.getByRole('alert').textContent).toBe('Cette question attend une réponse.');
  fireEvent.change(screen.getByRole('textbox', { name: /Titre de la recette/ }), { target: { value: 'Soupe' } });
  fireEvent.click(screen.getByRole('button', { name: 'Suivant' }));
  expect(screen.getAllByText('Temps de préparation (facultatif)').length).toBeGreaterThan(0);
  expect(screen.getByRole('button', { name: 'Passer' })).toBeTruthy();
  fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Suivant' }));
  expect(screen.getByRole('alert').textContent).toBe('Saisissez 5 ou plus.');
});

// Audit P9: "Label|value" choices save only the value; the answer bubble shows the label.
test('a choice written "Label|value" saves the value and shows the label', () => {
  const set = jest.fn();
  const choice: ChatField[] = [{ id: 'c', property: 'CuisineType', label: 'Cuisine', type: 'choice', required: true, options: ['Italian', 'Thai'], values: ['ITA', 'THA'] }];
  const { rerender } = render(<StudioChat fields={choice} values={{}} set={set} colors={colors} />);
  fireEvent.click(screen.getByRole('button', { name: 'Thai' }));
  expect(set).toHaveBeenCalledWith('CuisineType', 'THA');
  rerender(<StudioChat fields={choice} values={{ CuisineType: 'THA' }} set={set} colors={colors} />);
  expect(screen.getAllByText('Thai').length).toBeGreaterThan(0);
  expect(screen.queryByText(/THA/)).toBeNull();
});

// Audit P9: the design's value check (rules.ts valueProblem in the hosts) runs on each answer, shown like a field's.
test('a value check stops the answer and shows its problem in the conversation', () => {
  const set = jest.fn();
  const check = jest.fn((field: ChatField, answer: unknown) => (String(answer).length < 3 ? `${field.label} needs at least 3 characters.` : ''));
  render(<StudioChat fields={fields} values={{}} set={set} colors={colors} check={check} />);
  fireEvent.change(screen.getByRole('textbox', { name: /Recipe title/ }), { target: { value: 'Ab' } });
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByRole('alert').textContent).toBe('Recipe title needs at least 3 characters.');
  expect(set).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole('textbox', { name: /Recipe title/ }), { target: { value: 'Soup' } });
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(set).toHaveBeenCalledWith('RecipeTitle', 'Soup');
  // Numbers reach the check as numbers; an empty optional answer is not checked (Skip).
  fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '25' } });
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(check).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'b' }), 25, 'Preparation time');
});

// Audit P9 / user decision 2026-11-27: a hidden question is not asked; a read-only one shows its value; required when
// removes Skip. A question that shows again is asked again.
test('question rules: hidden ones are not asked, read-only ones are shown, required when cannot be skipped', () => {
  const three: ChatField[] = [...fields, { id: 'n', property: 'Notes', label: 'Notes', type: 'text', required: false, options: [] }];
  let hide = true;
  const ruleOf = (field: ChatField) => ({ visible: !(hide && field.id === 'a'), required: field.required || field.id === 'n', readOnly: field.id === 'b' });
  const set = jest.fn();
  const { rerender } = render(<StudioChat fields={three} values={{ EstimatedPreparationTime: 20 }} set={set} colors={colors} ruleOf={ruleOf} />);
  // Recipe title hidden, preparation time read-only (shown, no Change): Notes is asked first, without Skip.
  expect(screen.queryByRole('textbox', { name: /Recipe title/ })).toBeNull();
  expect(screen.getByRole('textbox', { name: /Notes/ })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
  expect(screen.queryByRole('button', { name: /Change your answer to Preparation time/ })).toBeNull();
  expect(screen.getByText('20')).toBeTruthy();
  hide = false;
  rerender(<StudioChat fields={three} values={{ EstimatedPreparationTime: 20 }} set={set} colors={colors} ruleOf={ruleOf} />);
  expect(screen.getByRole('textbox', { name: /Recipe title/ })).toBeTruthy();
});
