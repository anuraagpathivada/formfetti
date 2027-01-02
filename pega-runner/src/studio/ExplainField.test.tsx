import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { ExplainToggle, HiddenFields, WhyButton, explained, pegaFieldInput, setExplain } from './ExplainField';
import { explainField } from './explain-field';
import ConstellationPreview from './ConstellationPreview';
import type { PreviewNode, PreviewPayload } from './ConstellationPreview';

(globalThis as any).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

afterEach(() => { act(() => setExplain(false)); delete (window as any).PCore; });

/** A PConnect for one of Pega's fields, only with the documented calls the runner makes. */
const pConnectOf = (config: Record<string, unknown>, values: Record<string, unknown> = {}, visible = true, resolved: Record<string, unknown> = {}) => ({
  getRawMetadata: () => ({ type: 'TextInput', config: { value: '@P .Reason', label: '@L Reason', ...config } }),
  getStateProps: () => ({ value: '.Reason' }),
  getConfigProps: () => ({ label: 'Reason', value: values.Reason, ...resolved }),
  isVisible: () => visible,
  getValue: (path: string) => values[path.replace(/^\./, '')],
  getContextName: () => 'app/primary_1/workarea_1',
});
const withWhens = (summary: Record<string, unknown>) => {
  (window as any).PCore = { getStore: () => ({ getState: () => ({ data: { 'app/primary_1/workarea_1': { context_data: { caseInfo: { content: { summary_of_when_conditions__: summary } } } } } }) }) };
};

function Field(props: { label: string; value?: string; getPConnect: () => unknown }) {
  return <label className='sc-field'>{props.label}<input defaultValue={props.value} /></label>;
}
const ExplainedField = explained(Field);

describe('ExplainToggle', () => {
  test('off by default; a pressed switch with a status line when on; off again', () => {
    render(<ExplainToggle />);
    const toggle = screen.getByRole('button', { name: 'Explain fields' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('status').textContent).toMatch(/nothing is sent to Pega/);
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
  });
});

describe('explained field (Pega\'s own fields)', () => {
  test('off: the field alone, no wrapper and no button', () => {
    const { container } = render(<ExplainedField label='Reason' getPConnect={() => pConnectOf({})} />);
    expect(container.firstElementChild?.className).toBe('sc-field');
    expect(screen.queryByRole('button')).toBeNull();
  });

  test('on: a "Why?" button named after the field opens the three facts with reasons; Escape closes and returns focus', () => {
    withWhens({ IsManager: false });
    render(<><ExplainToggle /><ExplainedField label='Reason' value='Late' getPConnect={() => pConnectOf({ required: '@W IsManager', readOnly: true }, { Reason: 'Late' })} {...{ value: 'Late', required: false, readOnly: true } as any} /></>);
    fireEvent.click(screen.getByRole('button', { name: 'Explain fields' }));
    const why = screen.getByRole('button', { name: 'Explain Reason' });
    expect(why.textContent).toBe('Why?');
    expect(why.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(why);
    const card = screen.getByRole('dialog', { name: 'Why: Reason' });
    expect(why.getAttribute('aria-expanded')).toBe('true');
    expect(why.getAttribute('aria-controls')).toBe(card.id);
    expect(document.activeElement).toBe(card);
    expect(within(card).getByText('Shown')).toBeTruthy();
    expect(within(card).getByText('Optional')).toBeTruthy();
    expect(within(card).getByText('Read-only')).toBeTruthy();
    expect(card.textContent).toContain('When rule IsManager. Pega sent its result for this case: false');
    expect(card.textContent).toContain("Pega's view always makes it read-only.");
    expect(card.textContent).toContain('.Reason');
    expect(card.textContent).toContain('Value now: Late');
    expect(card.textContent).toContain('Control: TextInput');
    fireEvent.keyDown(card, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(why);
  });

  test('the Close button closes the card', () => {
    act(() => setExplain(true));
    render(<ExplainedField label='Reason' getPConnect={() => pConnectOf({})} />);
    fireEvent.click(screen.getByRole('button', { name: 'Explain Reason' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('switching off removes the buttons again', () => {
    act(() => setExplain(true));
    render(<ExplainedField label='Reason' getPConnect={() => pConnectOf({})} />);
    expect(screen.getByRole('button', { name: 'Explain Reason' })).toBeTruthy();
    act(() => setExplain(false));
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('pegaFieldInput', () => {
  test('reads the written config, Pega\'s resolved props, the property, the value and the step\'s When results', () => {
    withWhens({ IsManager: true });
    const input = pegaFieldInput(pConnectOf({ visibility: '@W IsManager' }, { Reason: 'Late', Amount: 3 }) as any, { label: 'Reason', value: 'Late', required: 'true', disabled: true, getPConnect: () => undefined });
    expect(input.property).toBe('Reason');
    expect(input.control).toBe('TextInput');
    expect(input.config?.visibility).toBe('@W IsManager');
    expect(input.pega).toEqual({ visible: true, required: true, readOnly: false, disabled: true });
    expect(input.get?.('Amount')).toBe(3);
    expect(input.when?.('IsManager')).toBe(true);
    expect(input.when?.('Other')).toBeUndefined();
    expect(input.displayOnly).toBe(false);
  });
  test('without the field\'s props (a hidden field): Pega\'s resolved config and isVisible()', () => {
    const input = pegaFieldInput(pConnectOf({ visibility: "@E .Decision == 'Rejected'" }, { Reason: 'x' }, false, { displayMode: 'DISPLAY_ONLY' }) as any);
    expect(input.label).toBe('Reason');
    expect(input.value).toBe('x');
    expect(input.pega?.visible).toBe(false);
    expect(input.displayOnly).toBe(true);
    expect(explainField(input).visible.value).toBe(false);
  });
  test('a PConnect that throws gives an empty input, never an error', () => {
    const broken = { getRawMetadata: () => { throw new Error('no'); }, getStateProps: () => { throw new Error('no'); }, isVisible: () => { throw new Error('no'); } };
    expect(() => explainField(pegaFieldInput(broken as any))).not.toThrow();
  });
});

describe('HiddenFields', () => {
  test('nothing when no field is hidden; else a labelled group with a Why? per field', () => {
    const { container, rerender } = render(<HiddenFields items={[]} />);
    expect(container.innerHTML).toBe('');
    rerender(<HiddenFields items={[{ key: 'a', explain: () => explainField({ label: 'Approver', property: 'Approver', value: '', config: { visibility: false } }) }]} />);
    const group = screen.getByRole('group', { name: 'Hidden fields on this step' });
    fireEvent.click(within(group).getByRole('button', { name: 'Explain Approver' }));
    expect(screen.getByRole('dialog').textContent).toContain("Pega's view always hides it.");
  });
});

test('WhyButton re-reads the facts while open (they follow the case)', () => {
  let amount = 10;
  const explain = () => explainField({ label: 'Note', property: 'Note', value: '', rules: { required: { match: 'all', when: [{ property: 'Amount', op: 'gt', value: '100' }] } }, get: () => amount });
  const { rerender } = render(<WhyButton label='Note' explain={explain} />);
  fireEvent.click(screen.getByRole('button', { name: 'Explain Note' }));
  expect(screen.getByRole('dialog').textContent).toContain('Optional');
  amount = 500;
  rerender(<WhyButton label='Note' explain={explain} />);
  expect(screen.getByRole('dialog').textContent).toContain('Required');
});

// ---- The design's own fields (ConstellationPreview) -------------------------------------------------------------
let next = 0;
const n = (kind: string, props: Partial<PreviewNode> = {}, children: PreviewNode[] = []): PreviewNode => ({
  id: `x${++next}`, kind, name: kind, text: '', detail: '', tone: 'neutral', gap: 16, padding: 0, width: 0, height: 0,
  marginTop: 0, marginBottom: 0, x: 0, y: 0, w: 0, align: 'stretch', value: 0, required: false, variant: '',
  color: '', background: '', borderColor: '', property: '', options: {}, ...props, children
});
const payload = (root: PreviewNode, values: Record<string, unknown> = {}): PreviewPayload => ({
  type: 'studio-preview', version: 1, name: 'Claim', dark: false, theme: {},
  page: { background: '#ffffff', foreground: '#18181b', muted: '#71717a', border: '#e4e4e7', primary: '#7c5cc4' },
  themeCss: '', css: '', root, values
});
const rejected = { match: 'all' as const, when: [{ property: 'Decision', op: 'is' as const, value: 'Rejected' }] };
const design = payload(n('column', {}, [
  n('heading', { text: 'Claim' }),
  n('input', { text: 'Decision', property: 'Decision' }),
  n('input', { text: 'Reason', property: 'Reason', rules: { visible: rejected } }),
  n('input', { text: 'Amount', property: 'Amount', required: true }),
]), { Decision: 'Approved' });

describe('design fields (ConstellationPreview)', () => {
  test('without explain: no Why? and the hidden field draws nothing', () => {
    const { container } = render(<ConstellationPreview payload={design} />);
    expect(screen.queryByRole('button', { name: /^Explain/ })).toBeNull();
    expect(container.querySelector('.sr-explain-hidden-field')).toBeNull();
    expect(container.querySelector('.sr-explain-field')).toBeNull();
  });

  test('with explain: each field has a Why?, a heading has none; the hidden field is marked where it would be', () => {
    render(<ConstellationPreview payload={design} explain={{ pegaConfig: { Amount: { readOnly: '@W IsLocked' } } }} pega={{ Amount: { visible: true, required: false, readOnly: true } }} />);
    expect(screen.getAllByRole('button', { name: /^Explain / }).map(button => button.getAttribute('aria-label'))).toEqual(['Explain Decision', 'Explain Reason', 'Explain Amount']);
    expect(screen.getByText('Hidden: Reason')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Explain Reason' }));
    const reason = screen.getByRole('dialog', { name: 'Why: Reason' });
    expect(within(reason).getByText('Hidden')).toBeTruthy();
    expect(reason.textContent).toContain('The design shows it when: Decision is Rejected. That is false now, so it hides it.');
    fireEvent.keyDown(reason, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Explain Amount' }));
    const amount = screen.getByRole('dialog', { name: 'Why: Amount' });
    expect(within(amount).getByText('Required')).toBeTruthy();
    expect(within(amount).getByText('Read-only')).toBeTruthy();
    expect(amount.textContent).toContain('The design marks it required.');
    // Pega's state for a design field joins Read-only and Disabled: no When result is claimed from it (review fix 2).
    expect(amount.textContent).toContain("Pega's view uses the When rule IsLocked. Pega did not send its result with this step; the runner cannot tell its result here.");
    expect(amount.textContent).toContain("Pega's field is read-only (its Read-only or Disabled setting; the runner cannot tell which).");
  });
});

describe('review fixes (components)', () => {
  test('1: clicks and keys on Why?, the card and Close never reach a clickable card or a label around it', () => {
    const cardClick = jest.fn();
    const cardKey = jest.fn();
    const explain = () => explainField({ label: 'Reason', property: 'Reason', value: '' });
    render(<div role='button' tabIndex={0} onClick={cardClick} onKeyDown={cardKey} onKeyUp={cardKey}><WhyButton label='Reason' explain={explain} /></div>);
    const why = screen.getByRole('button', { name: 'Explain Reason' });
    fireEvent.keyDown(why, { key: 'Enter' });
    fireEvent.keyUp(why, { key: ' ' });
    fireEvent.click(why);
    const card = screen.getByRole('dialog');
    fireEvent.click(card);
    fireEvent.keyDown(card, { key: 'Enter' });
    fireEvent.click(within(card).getByRole('button', { name: 'Close' }));
    expect(cardClick).not.toHaveBeenCalled();
    expect(cardKey).not.toHaveBeenCalled();
  });
  test("1: inside a field's label, the card does not toggle the field", () => {
    render(<label>Agree <input type='checkbox' /><WhyButton label='Agree' explain={() => explainField({ label: 'Agree', property: 'Agree', value: false })} /></label>);
    fireEvent.click(screen.getByRole('button', { name: 'Explain Agree' }));
    // Text in the card: a label would toggle its control on such a click unless the click's default is cancelled
    // (jsdom skips label activation inside the focusable card, browsers need not: so the cancel itself is checked).
    expect(fireEvent.click(within(screen.getByRole('dialog')).getByText('Optional'))).toBe(false);
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
  });
  test('6: switching Explain on and off never redraws the field: no second mount, typed text kept; off is the field alone', () => {
    let mounts = 0;
    function Typed(props: { label: string; getPConnect: () => unknown }) {
      const [text, setText] = useState('');
      useEffect(() => { mounts += 1; }, []);
      return <div className='sc-field'><label>{props.label}<input value={text} onChange={event => setText(event.target.value)} /></label></div>;
    }
    const Wrapped = explained(Typed);
    const plain = render(<Typed label='Reason' getPConnect={() => pConnectOf({})} />);
    const plainHtml = plain.container.innerHTML;
    plain.unmount();
    mounts = 0;
    const { container } = render(<Wrapped label='Reason' getPConnect={() => pConnectOf({})} />);
    expect(container.innerHTML).toBe(plainHtml);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'half typed' } });
    act(() => setExplain(true));
    expect(screen.getByRole('button', { name: 'Explain Reason' })).toBeTruthy();
    // The Why? sits inside the field's own element: the form's grid gets no extra item.
    expect(container.children).toHaveLength(2); // the field and the hidden marker (display: none)
    expect((container.lastElementChild as HTMLElement).hidden).toBe(true);
    expect(container.firstElementChild?.querySelector('.sr-why-host .sr-why-button')).toBeTruthy();
    act(() => setExplain(false));
    expect(mounts).toBe(1);
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('half typed');
    expect(container.querySelector('.sr-why-host')).toBeNull();
  });
  test('nit: a press outside closes the card; Escape from the Close button closes it', () => {
    const explain = () => explainField({ label: 'Note', property: 'Note', value: '' });
    render(<><p>Outside</p><WhyButton label='Note' explain={explain} /></>);
    fireEvent.click(screen.getByRole('button', { name: 'Explain Note' }));
    fireEvent.mouseDown(screen.getByText('Outside'));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Explain Note' }));
    fireEvent.mouseDown(screen.getByRole('dialog'));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Close' }), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  test('nit: an explanation that throws says so instead of breaking the step', () => {
    act(() => setExplain(true));
    const broken = () => ({ getRawMetadata: () => ({}), getStateProps: () => ({ value: '.X' }), isVisible: () => true, getValue: () => undefined, getContextName: () => '' });
    const throwing = () => { throw new Error('boom'); };
    render(<WhyButton label='Broken' explain={throwing} />);
    fireEvent.click(screen.getByRole('button', { name: 'Explain Broken' }));
    expect(screen.getByRole('dialog').textContent).toContain('Could not explain this field.');
    render(<ExplainedField label='X' getPConnect={() => { const pConnect = broken(); Object.defineProperty(pConnect, 'getRawMetadata', { get() { throw new Error('boom'); } }); return pConnect; }} />);
    // A PConnect whose metadata getter throws: the field still draws, with its Why?.
    expect(screen.getByRole('button', { name: 'Explain X' })).toBeTruthy();
  });
});
