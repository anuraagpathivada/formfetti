import { act, fireEvent, render } from '@testing-library/react';
import { SandboxComponent, sandboxValues, settableValue, validReact } from './SandboxComponent';

const spec = { name: 'Time needed', code: 'export default function Component() { return null; }', settings: { label: 'Time' }, properties: { prepTime: 'EstimatedPreparationTime', cookTime: 'EstimatedCookingTime' }, sample: { prepTime: 15, cookTime: 30 }, theme: { primary: '#7c5cc4' } };

test('React components: only what the studio sends is accepted; values come from the case, else the sample', () => {
  expect(validReact(spec)).toBe(true);
  expect(validReact({ ...spec, properties: { prepTime: 'bad path!' } })).toBe(false);
  expect(validReact({ ...spec, theme: { primary: 'url(x)' } })).toBe(false);
  expect(validReact({ ...spec, code: 'x'.repeat(60_001) })).toBe(false);
  expect(sandboxValues(spec, property => (property === 'EstimatedPreparationTime' ? 20 : undefined))).toEqual({ prepTime: 20, cookTime: 30 });
  // In a case step (writable): the case's value, empty included, never the sample.
  expect(sandboxValues(spec, property => (property === 'EstimatedPreparationTime' ? 20 : ''), true)).toEqual({ prepTime: 20, cookTime: '' });
});

test('the code runs in the studio\'s sandbox frame (never in the runner page), which gets the case values once loaded', () => {
  const { container } = render(<SandboxComponent spec={spec} read={property => ({ EstimatedPreparationTime: 12, EstimatedCookingTime: 48 } as Record<string, unknown>)[property]} origin='http://127.0.0.1:5173' />);
  const frame = container.querySelector('iframe')!;
  expect(frame.getAttribute('src')).toBe('http://127.0.0.1:5173/component-sandbox.html');
  expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
  const sent: unknown[] = [];
  Object.defineProperty(frame, 'contentWindow', { value: { postMessage: (message: unknown) => sent.push(message) } });
  fireEvent.load(frame);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ type: 'studio-component', code: spec.code, values: { prepTime: 12, cookTime: 48 }, value: 12, readOnly: true, settings: { label: 'Time', prepTime: 12, cookTime: 48 } });
});

test('D9: a component may set only plain values of a sane size (the runner writes them through updateFieldValue)', () => {
  expect(settableValue(3)).toBe(true);
  expect(settableValue('Hot')).toBe(true);
  expect(settableValue(true)).toBe(true);
  expect(settableValue(Number.NaN)).toBe(false);
  expect(settableValue('x'.repeat(2001))).toBe(false);
  expect(settableValue({ level: 3 })).toBe(false);
  expect(settableValue(undefined)).toBe(false);
});

// Live 2026-12-09: the chilli Field's frame inside Pega's form never got its component (its load event passed unseen).
test('the component is sent when the sandbox page says hello, even without a load event', async () => {
  const { container } = render(<SandboxComponent spec={spec} read={() => undefined} origin='http://127.0.0.1:5173' />);
  const frame = container.querySelector('iframe')!;
  const sent: unknown[] = [];
  const win = { postMessage: (message: unknown) => sent.push(message) };
  Object.defineProperty(frame, 'contentWindow', { value: win });
  await act(async () => { window.dispatchEvent(new MessageEvent('message', { data: { type: 'studio-component-hello' }, source: win as unknown as Window })); });
  expect(sent).toHaveLength(1);
  // A reloaded frame says hello again and gets the component again.
  await act(async () => { window.dispatchEvent(new MessageEvent('message', { data: { type: 'studio-component-hello' }, source: win as unknown as Window })); });
  expect(sent).toHaveLength(2);
});

test('the frame takes the height the sandbox page reports as it resizes', async () => {
  const { container } = render(<SandboxComponent spec={spec} read={() => undefined} origin='http://127.0.0.1:5173' />);
  const frame = container.querySelector('iframe')!;
  const win = { postMessage: () => undefined };
  Object.defineProperty(frame, 'contentWindow', { value: win });
  await act(async () => { window.dispatchEvent(new MessageEvent('message', { data: { type: 'studio-component-size', height: 123 }, source: win as unknown as Window })); });
  expect(frame.style.height).toBe('123px');
});
