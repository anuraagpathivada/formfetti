import { fieldWarningOf } from './field-warning';

// Pega's '25+ field warning in the runner's own field components, by the same rule as Pega's React SDK 26.1 fields.
// Seen live 2026-12-08 (RC-26012): the runner drew Pega's Validation notes with its shadcn field and showed nothing.
test('a field warning shows Pega\'s message while its condition holds, never with an error or read-only', () => {
  const on = { showFieldMessage: true, messageConfig: { content: 'QA warn: these notes say warn', visibility: true } } as never;
  expect(fieldWarningOf(on)).toBe('QA warn: these notes say warn');
  expect(fieldWarningOf({ ...(on as object), messageConfig: { content: 'x', visibility: false } } as never)).toBe('');
  expect(fieldWarningOf({ ...(on as object), showFieldMessage: false } as never)).toBe('');
  expect(fieldWarningOf({ ...(on as object), readOnly: true } as never)).toBe('');
  expect(fieldWarningOf({ ...(on as object), validatemessage: 'Required' } as never)).toBe('');
  expect(fieldWarningOf({} as never)).toBe('');
});
