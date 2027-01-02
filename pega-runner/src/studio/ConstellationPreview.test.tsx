import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ConstellationPreview, { fromCase, pickSourceOf, readOnlyText, validPreview, withCaseValues, wordTone } from './ConstellationPreview';
import type { PreviewNode, PreviewPayload } from './ConstellationPreview';

// jsdom has no ResizeObserver; Cosmos popovers (Button, Select menus) create one on mount.
(globalThis as any).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

let next = 0;
const n = (kind: string, props: Partial<PreviewNode> = {}, children: PreviewNode[] = []): PreviewNode => ({
  id: `n${++next}`, kind, name: kind, text: '', detail: '', tone: 'neutral', gap: 16, padding: 0, width: 0, height: 0,
  marginTop: 0, marginBottom: 0, x: 0, y: 0, w: 0, align: 'stretch', value: 0, required: false, variant: '',
  color: '', background: '', borderColor: '', property: '', options: {}, ...props, children
});
const payload = (root: PreviewNode, extra: Partial<PreviewPayload> = {}): PreviewPayload => ({
  type: 'studio-preview', version: 1, name: 'Approval', dark: false,
  theme: { base: { palette: { 'brand-primary': '#7c5cc4' } } },
  page: { background: '#ffffff', foreground: '#18181b', muted: '#71717a', border: '#e4e4e7', primary: '#7c5cc4' },
  themeCss: ':root{--sc-primary:#7c5cc4}', css: '.p-4{padding:1rem}', root, ...extra
});

test('renders the design with Cosmos components and reports field values to the studio', () => {
  const onValue = jest.fn();
  const design = payload(n('column', { padding: 24 }, [
    n('heading', { text: 'Review the request' }),
    n('row', { grid: 'repeat(2, 1fr)' }, [
      n('card', {}, [n('input', { text: 'First name', detail: 'Jane', property: 'FirstName', required: true })]),
      n('card', {}, [n('select', { text: 'Decision', detail: 'Approve\nReject', property: 'Decision' })])
    ]),
    n('checkbox', { text: 'I confirm', property: 'Confirmed' }),
    n('badge', { text: 'Pending', variant: 'warning' }),
    n('alert', { text: 'Heads up', detail: 'Check the documents', tone: 'amber' }),
    n('table', { text: 'Items', detail: 'Name,Amount\nLaptop,1200' }),
    n('button', { text: 'Submit' }),
    n('newkind', { name: 'Welcome', html: '<section class="p-4">Welcome back</section>' })
  ]));
  render(<ConstellationPreview payload={design} onValue={onValue} />);
  expect(screen.getByRole('heading', { name: 'Review the request' })).toBeInTheDocument();
  const input = screen.getByRole('textbox', { name: /First name/ });
  expect(input).toBeRequired();
  fireEvent.change(input, { target: { value: 'Ada' } });
  expect(onValue).toHaveBeenCalledWith('FirstName', 'Ada');
  fireEvent.change(screen.getByRole('combobox', { name: /Decision/ }), { target: { value: 'Reject' } });
  expect(onValue).toHaveBeenCalledWith('Decision', 'Reject');
  fireEvent.click(screen.getByRole('checkbox', { name: /I confirm/ }));
  expect(onValue).toHaveBeenCalledWith('Confirmed', true);
  expect(screen.getByText('Pending')).toBeInTheDocument();
  expect(screen.getByText('Check the documents')).toBeInTheDocument();
  expect(screen.getByText('Laptop')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Submit' })).toBeInTheDocument();
  expect(screen.getByTitle('Welcome (design snapshot)')).toHaveAttribute('sandbox', 'allow-same-origin');
  expect(document.querySelector('.cp-row')).not.toBeNull(); // jsdom drops grid-template-columns; checked in the browser
});

test('a date says its format once: nothing under the field unless the design has help text (live M-8005, 2027-01-02)', () => {
  const draw = (more: Partial<PreviewNode>) => render(<ConstellationPreview payload={payload(n('column', {}, [n('date', { text: 'Visit date', property: 'RepairVisitDate', ...more })]))} />).container.textContent ?? '';
  expect(draw({})).not.toMatch(/(DD|MM|YYYY)\/(DD|MM)/);
  cleanup();
  expect(draw({ helper: 'Weekdays only' })).toContain('Weekdays only');
});

test('drawn fields carry the bound property as Test ID, options "<Property>:<value>", as the published template (live RC-14010)', () => {
  const { container } = render(<ConstellationPreview payload={payload(n('column', {}, [
    n('select', { text: 'Decision', detail: 'Approve\nReject', property: 'Decision' }),
    n('radio', { text: 'Diet', detail: 'Vegan\nVegetarian', property: 'DietaryCategory' }),
    n('input', { text: 'Unbound' })
  ]))} onValue={jest.fn()} />);
  const ids = Array.from(container.querySelectorAll('[data-testid$=":control"]')).map(el => el.getAttribute('data-testid'));
  expect(ids).toEqual(expect.arrayContaining(['Decision:select:control', 'DietaryCategory:Vegan:radio-button:control', 'DietaryCategory:Vegetarian:radio-button:control']));
  expect(ids).toContain(':input:control');
});

test('number and currency fields are Pega\'s Cosmos inputs, so their Test IDs match Pega\'s (live RC-22001, 2026-12-04); a phone keeps what was typed', () => {
  const onValue = jest.fn();
  const { container } = render(<ConstellationPreview payload={payload(n('column', {}, [
    n('input', { text: 'Servings', property: 'Servings', options: { type: 'number' } }),
    n('input', { text: 'Price', property: 'Price', options: { type: 'currency' } }),
    n('input', { text: 'Phone', property: 'Phone', options: { type: 'phone' } })
  ]))} onValue={onValue} />);
  const ids = Array.from(container.querySelectorAll('[data-testid$=":control"]')).map(el => el.getAttribute('data-testid'));
  expect(ids).toEqual(expect.arrayContaining(['Servings:number-input:control', 'Price:currency-input:control']));
  expect(ids).toContain('Phone:input:control');
  const servings = container.querySelector('[data-testid="Servings:number-input:control"]') as HTMLInputElement;
  fireEvent.change(servings, { target: { value: '12' } });
  expect(onValue).toHaveBeenCalledWith('Servings', 12);
  // Leaving the field takes the spaces out: Pega refuses them in a number without "+" (live 2027-01-02).
  const phone = container.querySelector('[data-testid="Phone:input:control"]') as HTMLInputElement;
  fireEvent.change(phone, { target: { value: '020 7946 0202' } });
  fireEvent.blur(phone);
  expect(onValue).toHaveBeenLastCalledWith('Phone', '02079460202');
  expect(phone.value).toBe('02079460202');
  fireEvent.change(phone, { target: { value: '+44 20 7946 0202' } });
  fireEvent.blur(phone);
  expect(onValue).toHaveBeenLastCalledWith('Phone', '+44 20 7946 0202');
});

test('free canvases place items absolutely and include the studio stacking rule', () => {
  const design = payload(n('free', { scope: 'studio-free-abc', minHeight: 400, css: '[data-free="studio-free-abc"]{container:x / inline-size}' }, [
    n('text', { text: 'Placed', x: 40, y: 80, w: 200 })
  ]));
  render(<ConstellationPreview payload={design} />);
  expect(document.querySelector('[data-free="studio-free-abc"]')).not.toBeNull();
  expect(screen.getByText('Placed').closest('.cp-node')).toHaveStyle({ position: 'absolute', left: '40px', top: '80px', width: '200px' });
});

test('validPreview rejects malformed, unsafe or oversized messages', () => {
  const good = payload(n('column', {}, [n('text', { text: 'Hi' })]));
  expect(validPreview(good)).toBe(true);
  expect(validPreview({ ...good, version: 2 })).toBe(false);
  expect(validPreview({ ...good, styleCss: '.cp-page .cp-card { box-shadow: 0 1px 2px #000; }' })).toBe(true);
  expect(validPreview(payload(n('card', { gradient: 'linear-gradient(135deg, #c2410c, #be185d)' })))).toBe(true);
  expect(validPreview(payload(n('button', { fx: 'fx-hover-lift fx-hide-mobile', tooltip: 'Opens the case' })))).toBe(true);
  for (const fx of ['fx"><script>', 'FX_UPPER', 7]) expect(validPreview(payload(n('button', { fx } as never)))).toBe(false);
  expect(validPreview(payload(n('button', { tooltip: 'x'.repeat(300) })))).toBe(true);
  expect(validPreview(payload(n('button', { tooltip: 'x'.repeat(301) })))).toBe(false);
  expect(validPreview(payload(n('card', { backgroundImage: 'https://example.com/a.jpg', backgroundShade: 40 } as never)))).toBe(true);
  expect(validPreview(payload(n('card', { backgroundImage: 'data:image/png;base64,iVBORw0KGgo=' } as never)))).toBe(true);
  for (const backgroundImage of ['http://x/a.jpg', 'https://x/a.jpg") ; background: url(evil', 'data:image/svg+xml;base64,PHN2Zz4=', 'javascript:x']) expect(validPreview(payload(n('card', { backgroundImage } as never)))).toBe(false);
  expect(validPreview(payload(n('card', { backgroundImage: 'https://x/a.jpg', backgroundShade: 95 } as never)))).toBe(false);
  for (const gradient of ['url(x)', 'linear-gradient(red, blue)', 'linear-gradient(135deg, #c2410c, #be185d); background: url(x)']) expect(validPreview(payload(n('card', { gradient })))).toBe(false);
  for (const styleCss of ['</style><script>', '@import "x.css";', 'a{background:url(https://x)}', 7]) expect(validPreview({ ...good, styleCss })).toBe(false);
  expect(validPreview({ ...good, type: 'studio-design' })).toBe(false);
  expect(validPreview({ ...good, page: { ...good.page, primary: 'red; background:url(x)' } })).toBe(false);
  expect(validPreview(payload(n('text', { color: 'expression(alert(1))' })))).toBe(false);
  expect(validPreview(payload(n('free', { scope: 'x"] body{' })))).toBe(false);
  expect(validPreview(payload(n('text', { width: Number.NaN })))).toBe(false);
  let deep = n('text');
  for (let i = 0; i < 70; i++) deep = n('column', {}, [deep]);
  expect(validPreview(payload(deep))).toBe(false);
});

test('fields start with values already entered in the studio (a reloaded preview keeps them)', () => {
  const design = payload(n('column', {}, [
    n('input', { text: 'First name', property: 'FirstName' }),
    n('checkbox', { text: 'Agree', property: 'Agree' }),
    n('input', { text: 'Wrong type', property: 'Odd' })
  ]), { values: { FirstName: 'Ada', Agree: true, Odd: { nested: 1 } } });
  expect(validPreview(design)).toBe(true);
  render(<ConstellationPreview payload={design} />);
  expect(screen.getByRole('textbox', { name: /First name/ })).toHaveValue('Ada');
  expect(screen.getByRole('checkbox', { name: /Agree/ })).toBeChecked();
  expect(screen.getByRole('textbox', { name: /Wrong type/ })).toHaveValue('');
  expect(validPreview({ ...design, values: [] })).toBe(false);
});

test('rules: a field shows, becomes required and reports a failed check as the other fields say', () => {
  const rejected = { match: 'all' as const, when: [{ property: 'Decision', op: 'is' as const, value: 'Reject' }] };
  const design = payload(n('column', {}, [
    n('select', { text: 'Decision', detail: 'Approve\nReject', property: 'Decision' }),
    n('input', { text: 'Reason', property: 'Reason', rules: { visible: rejected, required: rejected, check: { minLength: 5, message: 'Say a bit more.' } } }),
  ]));
  expect(validPreview(design)).toBe(true);
  expect(validPreview({ ...design, root: { ...design.root, children: [n('input', { rules: { visible: { match: 'all', when: [{ property: 'x', op: 'drop' }] } } as never })] } })).toBe(false);
  render(<ConstellationPreview payload={design} />);
  expect(screen.queryByRole('textbox', { name: /Reason/ })).toBeNull();
  fireEvent.change(screen.getByRole('combobox', { name: /Decision/ }), { target: { value: 'Reject' } });
  const reason = screen.getByRole('textbox', { name: /Reason/ });
  expect(reason).toBeRequired();
  fireEvent.change(reason, { target: { value: 'no' } });
  expect(screen.getByText('Say a bit more.')).toBeInTheDocument();
});

test('warn only (item 5): "warn when" shows its message under the field as a warning, and never while read-only', () => {
  const warn = { match: 'all' as const, when: [{ property: 'Notes', op: 'is' as const, value: 'warn' }] };
  const design = payload(n('column', {}, [
    n('input', { text: 'Notes', property: 'Notes', rules: { warn, warnMessage: 'Check these notes' } }),
    n('input', { text: 'Locked', property: 'Locked', rules: { readOnly: { match: 'all', when: [{ property: 'Notes', op: 'filled' }] }, warn, warnMessage: 'Not on a read-only field' } }),
  ]));
  expect(validPreview(design)).toBe(true);
  const { rerender } = render(<ConstellationPreview payload={design} />);
  expect(screen.queryByText('Check these notes')).toBeNull();
  rerender(<ConstellationPreview payload={{ ...design, values: { Notes: 'warn' } }} />);
  const message = screen.getByText('Check these notes');
  expect(message).toBeInTheDocument();
  const notes = screen.getByRole('textbox', { name: /Notes/ });
  // Described by the message (Cosmos' info), never marked invalid: it does not block.
  expect(notes.getAttribute('aria-describedby') ?? '').not.toBe('');
  expect(notes).not.toHaveAttribute('aria-invalid', 'true');
  expect(screen.queryByText('Not on a read-only field')).toBeNull();
});

const widgetColors = { primary: '#4f46e5', primaryForeground: '#ffffff', background: '#ffffff', foreground: '#111827', muted: '#f3f4f6', mutedForeground: '#6b7280', border: '#e5e7eb', card: '#ffffff', success: '#16a34a', warning: '#d97706', destructive: '#dc2626' };
const referenceNode = (options: Record<string, string>) => n('reference', { text: 'Collection', property: 'RecipeCollection.pyGUID', options,
  widget: { spec: { kind: 'reference', label: 'Collection', property: 'RecipeCollection.pyGUID', display: 'dropdown', choices: [{ label: 'Sample collection', value: 'S-1' }], columns: [] }, colors: widgetColors, radius: 8 } } as never);

test('a reference picker reads its data page through loadOptions; without it (preview page) it keeps the samples', async () => {
  const design = payload(n('column', {}, [referenceNode({ dataPage: 'D_RecipeCollectionList', labelProperty: 'RecipeCollectionName', columns: 'Owner, bad name!' })]));
  expect(validPreview(design)).toBe(true);
  // nodeId: the published template's settings for this node can replace the design's (R16).
  expect(pickSourceOf(design.root.children[0])).toEqual({ dataPage: 'D_RecipeCollectionList', labelProperty: 'RecipeCollectionName', keyProperty: 'pyGUID', columns: ['Owner'], nodeId: design.root.children[0].id });
  expect(pickSourceOf(referenceNode({ dataPage: 'not a page' }))).toBeUndefined();
  const loadOptions = jest.fn(async () => [{ label: 'Baking', value: 'G-2' }]);
  const onValue = jest.fn();
  const { unmount } = render(<ConstellationPreview payload={design} onValue={onValue} loadOptions={loadOptions} />);
  expect(loadOptions).toHaveBeenCalledWith({ dataPage: 'D_RecipeCollectionList', labelProperty: 'RecipeCollectionName', keyProperty: 'pyGUID', columns: ['Owner'], nodeId: design.root.children[0].id });
  await waitFor(() => expect(screen.getByRole('option', { name: 'Baking' })).toBeInTheDocument());
  expect(screen.queryByRole('option', { name: 'Sample collection' })).toBeNull();
  fireEvent.change(screen.getByRole('combobox', { name: /Collection/ }), { target: { value: 'G-2' } });
  expect(onValue).toHaveBeenCalledWith('RecipeCollection.pyGUID', 'G-2');
  unmount();
  render(<ConstellationPreview payload={design} />);
  expect(screen.getByRole('option', { name: 'Sample collection' })).toBeInTheDocument();
});

test('dropdown, radio buttons and toggle group take their choices from a data page (key/label) in the runner', async () => {
  const options = { dataPageName: 'D_DietList', keyProperty: 'Code', labelProperty: 'Name' };
  const select = n('select', { text: 'Diet', detail: 'Fixed one', property: 'Diet', options });
  const radio = n('radio', { text: 'Category', detail: 'Fixed two', property: 'Category', options });
  const toggle = n('togglegroup', { text: 'Level', detail: 'Fixed three', property: 'Level', options });
  expect(pickSourceOf(select)).toEqual({ dataPage: 'D_DietList', labelProperty: 'Name', keyProperty: 'Code', columns: [], nodeId: select.id });
  expect(pickSourceOf(n('select', { options: { dataPageName: 'nope' } }))).toBeUndefined();
  const loadOptions = jest.fn(async () => [{ label: 'Vegan', value: 'VG' }, { label: 'Vegetarian', value: 'V' }]);
  const onValue = jest.fn();
  const design = payload(n('column', {}, [select, radio, toggle]));
  const { unmount } = render(<ConstellationPreview payload={design} onValue={onValue} loadOptions={loadOptions} />);
  expect(loadOptions).toHaveBeenCalledTimes(3);
  await waitFor(() => expect(screen.getByRole('option', { name: 'Vegan' })).toBeInTheDocument());
  expect(screen.queryByRole('option', { name: 'Fixed one' })).toBeNull();
  fireEvent.change(screen.getByRole('combobox', { name: /Diet/ }), { target: { value: 'VG' } });
  expect(onValue).toHaveBeenCalledWith('Diet', 'VG');
  expect(screen.getAllByRole('radio', { name: 'Vegetarian' })).toHaveLength(2);
  expect(screen.queryByRole('radio', { name: 'Fixed two' })).toBeNull();
  unmount();
  // Without Pega (the preview page) the fixed choices stay.
  render(<ConstellationPreview payload={design} />);
  expect(screen.getByRole('option', { name: 'Fixed one' })).toBeInTheDocument();
  expect(screen.getByRole('radio', { name: 'Fixed three' })).toBeInTheDocument();
});

test('fixed choices show the label and save the value; tabs and accordion split Name | Text (T0-7, T0-10)', () => {
  const onValue = jest.fn();
  const select = n('select', { text: 'Diet', detail: 'Easy|E\nHard|H', property: 'Diet' });
  const radio = n('radio', { text: 'Level', detail: 'Easy|E\nHard|H', property: 'Level' });
  const toggle = n('togglegroup', { text: 'Size', detail: 'Easy|E\nHard|H', property: 'Size' });
  const tabs = n('tabs', { text: 'Fallback', detail: 'First | One\nSecond | Two' });
  const accordion = n('accordion', { text: 'Fallback', detail: 'Sec one | Body one\nSec two | Body two' });
  const { container } = render(<ConstellationPreview payload={payload(n('column', {}, [select, radio, toggle, tabs, accordion]))} onValue={onValue} />);
  expect(screen.getByRole('option', { name: 'Easy' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Easy|E' })).toBeNull();
  expect(screen.getAllByRole('radio', { name: 'Easy' }).length).toBeGreaterThanOrEqual(2);
  expect(screen.queryByText('Easy|E')).toBeNull();
  fireEvent.change(screen.getByRole('combobox', { name: /Diet/ }), { target: { value: 'E' } });
  expect(onValue).toHaveBeenCalledWith('Diet', 'E');
  const tabButtons = Array.from(container.querySelectorAll('[role="tab"]'));
  expect(tabButtons.map(button => button.textContent)).toEqual(['First', 'Second']);
  expect(container.querySelector('.cp-tab-body')?.textContent).toBe('One');
  fireEvent.click(tabButtons[1]);
  expect(container.querySelector('.cp-tab-body')?.textContent).toBe('Two');
  const sections = Array.from(container.querySelectorAll('.cp-accordion-item button'));
  expect(sections.map(button => button.querySelector('span')?.textContent)).toEqual(['Sec one', 'Sec two']);
  expect(screen.queryByText(/Sec one \| Body one/)).toBeNull();
  expect(screen.getByText('Body one')).toBeInTheDocument();
  fireEvent.click(sections[1]);
  expect(screen.getByText('Body two')).toBeInTheDocument();
});

test('read-only fixed choices show their label, not the saved key (T0-7)', () => {
  const select = n('select', { text: 'Diet', detail: 'Easy|E\nHard|H', property: 'Diet' });
  const tags = n('tags', { text: 'Tags', detail: 'Easy|E\nHard|H', property: 'Tags' });
  expect(readOnlyText(select, 'E')).toBe('Easy');
  expect(readOnlyText(select, 'H')).toBe('Hard');
  expect(readOnlyText(select, 'Z')).toBe('Z');
  expect(readOnlyText(tags, 'E\nH')).toBe('Easy, Hard');
  expect(readOnlyText(select, '')).toBe('–');
  render(<ConstellationPreview payload={payload(n('column', {}, [select]), { values: { Diet: 'E' } })} readOnly />);
  expect(screen.getByText('Easy')).toBeInTheDocument();
  expect(screen.queryByText('E')).toBeNull();
});

test('read-only choices from a data page keep their saved value (T0-7)', () => {
  const sourced = n('select', { text: 'Diet', detail: 'Easy|E\nHard|H', property: 'Diet', options: { dataPageName: 'D_DietList' } });
  expect(readOnlyText(sourced, 'E')).toBe('E');
  const sourcedTags = n('tags', { text: 'Tags', detail: 'Easy|E\nHard|H', property: 'Tags', options: { dataPageName: 'D_TagList' } });
  expect(readOnlyText(sourcedTags, 'E\nH')).toBe('E\nH');
  render(<ConstellationPreview payload={payload(n('column', {}, [sourced]), { values: { Diet: 'E' } })} readOnly />);
  expect(screen.getByText('E')).toBeInTheDocument();
  expect(screen.queryByText('Easy')).toBeNull();
});

test('a choice data page that fails says so under the field', async () => {
  const select = n('select', { text: 'Diet', detail: 'Fixed', property: 'Diet', options: { dataPageName: 'D_Missing' } });
  render(<ConstellationPreview payload={payload(n('column', {}, [select]))} loadOptions={async () => { throw new Error('not found'); }} />);
  await waitFor(() => expect(screen.getByText(/Cannot load choices from D_Missing: not found/)).toBeInTheDocument());
});

test('placed content is drawn at its designed place; the rest goes to the first region nobody fills', () => {
  const title = n('input', { text: 'Recipe title', property: 'RecipeTitle' });
  const filled = n('region', { name: 'Ingredients' });
  const free = n('region', { name: 'More' });
  render(<ConstellationPreview payload={payload(n('column', {}, [title, filled, free]))} placed={{ [title.id]: <p>Pega title</p>, [filled.id]: <p>Pega list</p> }} regions={<p>Other Pega fields</p>} notes={false} />);
  expect(screen.queryByRole('textbox', { name: /Recipe title/ })).toBeNull();
  expect(screen.getByText('Pega title').closest(`[data-node-id="${title.id}"]`)).not.toBeNull();
  expect(screen.getByText('Pega list').closest(`[data-node-id="${filled.id}"]`)).not.toBeNull();
  expect(screen.getByText('Other Pega fields').closest(`[data-node-id="${free.id}"]`)).not.toBeNull();
});

test('a scan field draws Pega\'s Scanner where Cosmos has it (26.1 runner) and a text input otherwise', () => {
  const onValue = jest.fn();
  // Cosmos offers the scan button only when the browser has a camera API.
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: () => Promise.reject(new Error('no camera')) }, configurable: true });
  render(<ConstellationPreview payload={payload(n('column', {}, [n('input', { text: 'Asset tag', property: 'AssetTag', options: { type: 'scan' } })]))} onValue={onValue} />);
  const input = screen.getByRole('textbox', { name: /Asset tag/ });
  fireEvent.change(input, { target: { value: 'QR-1234' } });
  expect(onValue).toHaveBeenCalledWith('AssetTag', 'QR-1234');
  const cosmos = require('@pega/cosmos-react-core');
  // Cosmos' Scanner adds its own scan button beside the input.
  if (cosmos.Scanner) expect(screen.getAllByRole('button').length).toBeGreaterThan(0);
});

test('voice input on a text area adds Pega\'s microphone where Cosmos has it and keeps typing working', () => {
  const onValue = jest.fn();
  render(<ConstellationPreview payload={payload(n('column', {}, [n('textarea', { text: 'Inspection notes', property: 'Notes', options: { voice: true } })]))} onValue={onValue} />);
  fireEvent.change(screen.getByRole('textbox', { name: /Inspection notes/ }), { target: { value: 'Dent on the left door' } });
  expect(onValue).toHaveBeenCalledWith('Notes', 'Dent on the left door');
});

test('Rewrite with AI: only where Pega says its AI is on, and the person decides', async () => {
  const cosmos = require('@pega/cosmos-react-core'), was = (globalThis as any).PCore, onValue = jest.fn();
  const rewriteText = jest.fn().mockResolvedValueOnce({ success: false, errorMessage: 'no' }).mockResolvedValue({ success: true, rewrittenText: 'The door is broken.' });
  const draw = (on: boolean) => { (globalThis as any).PCore = { ...was, getEnvironmentInfo: () => ({ isGenAIEnabled: () => on }), getGenAIUtils: () => ({ rewriteText }), getContainerUtils: () => ({ getActiveContainerItemName: () => 'app/primary_1' }) };
    return render(<ConstellationPreview payload={payload(n('column', {}, [n('textarea', { text: 'What happened', property: 'Notes', options: { rewrite: true } })]))} onValue={onValue} />); };
  try {
    const off = draw(false); expect(screen.queryByRole('button', { name: /Rewrite with AI/ })).toBeNull(); off.unmount();
    draw(true);
    if (!cosmos.AIRewrite) { expect(screen.queryByRole('button', { name: /Rewrite with AI/ })).toBeNull(); return; }
    const button = screen.getByRole('button', { name: 'Rewrite with AI: What happened' }); expect(button).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox', { name: /What happened/ }), { target: { value: 'door is broke' } });
    fireEvent.click(button);
    const generate = await screen.findByRole('button', { name: /generate/i });
    fireEvent.click(generate); expect(await screen.findByText(/Your text is unchanged/)).toBeTruthy();
    fireEvent.click(generate); await screen.findByDisplayValue('The door is broken.');
    expect(rewriteText.mock.calls[0][0]).toEqual({ originalText: 'door is broke', rewriteAction: 'improve', additionalInstructions: '', context: 'app/primary_1' });
    expect(onValue).toHaveBeenLastCalledWith('Notes', 'door is broke');
    fireEvent.click(screen.getByRole('button', { name: /^submit$/i }));
    expect(onValue).toHaveBeenLastCalledWith('Notes', 'The door is broken.');
  } finally { (globalThis as any).PCore = was; }
});

test('Pega\'s 26.1 pieces draw with Pega\'s own components where the runner\'s Cosmos has them', () => {
  const cosmos = require('@pega/cosmos-react-core');
  render(<ConstellationPreview payload={payload(n('column', {}, [
    n('classification', { text: 'Confidential', detail: 'Supplier prices', options: { tone: 'red' }, html: '<p>studio look</p>' }),
    n('inlineedit', { text: 'Cooking details', detail: 'Cuisine | Italian | .CuisineType', html: '<p>studio look</p>' }),
  ]))} onValue={() => undefined} />);
  if (cosmos.ClassificationMarking) expect(screen.getAllByText('Confidential').length).toBeGreaterThan(0);
  if (cosmos.InlineEdit) expect(screen.getByText('Italian')).toBeInTheDocument();
  if (!cosmos.InlineEdit) expect(screen.getAllByTitle(/design snapshot/).length).toBeGreaterThan(0);
});

test('a classification marking bound to a property shows the case value (26.1 runner), the designed marking without one', () => {
  const cosmos = require('@pega/cosmos-react-core');
  if (!cosmos.ClassificationMarking) return; // the 25.1 runner draws the studio look
  const marking = n('classification', { text: 'Confidential', detail: 'Supplier prices', property: 'Sensitivity', options: { tone: 'red' }, html: '<p>studio look</p>' });
  const { unmount } = render(<ConstellationPreview payload={payload(n('column', {}, [marking]), { values: { Sensitivity: 'Secret' } })} onValue={() => undefined} />);
  expect(screen.getAllByText('Secret').length).toBeGreaterThan(0);
  expect(screen.queryByText('Confidential')).toBeNull();
  unmount();
  render(<ConstellationPreview payload={payload(n('column', {}, [marking]))} onValue={() => undefined} />);
  expect(screen.getAllByText('Confidential').length).toBeGreaterThan(0);
});

// Seen live 2026-11-26: Run in Pega showed "E2E 1 for {.RecipeTitle}"; the published template shows the value.
test('designed text shows the case value for {.Property}, nothing for an unknown one', () => {
  expect(withCaseValues('E2E 1 for {.RecipeTitle}', { RecipeTitle: 'Pasta' })).toBe('E2E 1 for Pasta');
  expect(withCaseValues('{.Servings} servings, {.Missing}!', { Servings: 4 })).toBe('4 servings, !');
  expect(withCaseValues('No placeholders', undefined)).toBe('No placeholders');
});

// A chart's line can take its value from the case ("Parts, {.RepairEstimate.PartsCost}", src/chart.ts): the runner
// reads it like {.Property} text; no value or a value that is not a number draws 0, the donut total is the sum.
test('a chart line whose value is a case property draws the case value; missing or not a number is 0', () => {
  const chart = n('chart', { text: 'Repair cost breakdown', detail: 'Parts, {.RepairEstimate.PartsCost}\nLabour, {.RepairEstimate.LabourCost}\nExcess, {.RepairEstimate.Excess}\nMissing, {.RepairEstimate.Nothing}', options: { type: 'donut', legend: true } });
  const { container } = render(<ConstellationPreview payload={payload(n('column', {}, [chart]), { values: { 'RepairEstimate.PartsCost': 1200, 'RepairEstimate.LabourCost': '300.5', 'RepairEstimate.Excess': 'not set' } })} onValue={() => undefined} />);
  const titles = Array.from(container.querySelectorAll('svg title')).map(title => title.textContent);
  expect(titles).toEqual(['Parts: 1200', 'Labour: 300.5', 'Excess: 0', 'Missing: 0']);
  expect(screen.getByText('1500.5')).toBeInTheDocument();
});

test('"When clicked": a metric with a target is one button; its link opens, {.Property} comes from the case', () => {
  const opened: unknown[] = [];
  const original = window.open;
  window.open = ((...args: unknown[]) => { opened.push(args); return null; }) as typeof window.open;
  render(<ConstellationPreview payload={payload(n('column', {}, [
    n('metric', { text: '12', detail: 'Open cases', options: { target: 'https://example.org/cases/{.Region}' } }),
    n('metric', { text: '3', detail: 'Overdue' })
  ]), { values: { Region: 'north' } })} />);
  const button = screen.getByRole('button', { name: 'Open cases: 12' });
  fireEvent.keyDown(button, { key: 'Enter' });
  expect(opened).toEqual([['https://example.org/cases/north', '_blank', 'noopener,noreferrer']]);
  expect(screen.queryByRole('button', { name: /Overdue/ })).toBeNull();
  window.open = original;
});

test('Open this record in the runner: a card or metric says the record opens in the Work Portal, never calls showData (live 2026-12-22, M-15005)', async () => {
  const showData = jest.fn();
  const pConnect = { getActionsApi: () => ({ showData }), getValue: () => '' };
  (window as any).PCore = { getConstants: () => ({ CASE_INFO: { CASE_INFO_ID: 'caseInfo.ID' } }) };
  try {
    render(<ConstellationPreview payload={payload(n('column', {}, [
      n('card', { text: 'Police report', options: { target: 'record:' } }),
      n('metric', { text: '3', detail: 'Documents', options: { target: 'record:' } })
    ]))} pegaConnect={() => pConnect} />);
    const card = screen.getByRole('button', { name: 'Police report' });
    const note = within(card).getByRole('status');
    expect(note).toHaveTextContent('');
    fireEvent.click(card);
    await waitFor(() => expect(note).toHaveTextContent(/opens on its own page in the Work Portal/));
    // A repeat click empties the region first, so it is read out again.
    fireEvent.click(card);
    expect(note).toHaveTextContent('');
    await waitFor(() => expect(note).toHaveTextContent(/opens on its own page in the Work Portal/));
    const metric = screen.getByRole('button', { name: 'Documents: 3' });
    fireEvent.keyDown(metric, { key: 'Enter' });
    await waitFor(() => expect(within(metric).getByRole('status')).toHaveTextContent(/opens on its own page in the Work Portal/));
    expect(showData).not.toHaveBeenCalled();
  } finally {
    delete (window as any).PCore;
  }
});

test('a switch follows read-only and required rules (R7)', () => {
  const onValue = jest.fn();
  const design = payload(n('column', {}, [
    n('switch', { text: 'Oven required', property: 'OvenRequired', rules: { readOnly: { match: 'all', when: [{ property: 'Locked', op: 'is', value: 'Yes' }] } } }),
    n('switch', { text: 'I agree', property: 'Agreed', required: true }),
  ]), { values: { Locked: 'Yes' } } as Partial<PreviewPayload>);
  const { rerender } = render(<ConstellationPreview payload={design} onValue={onValue} />);
  const oven = screen.getByRole('switch', { name: 'Oven required' });
  expect(oven).toBeDisabled();
  fireEvent.click(oven);
  expect(onValue).not.toHaveBeenCalledWith('OvenRequired', expect.anything());
  const agree = screen.getByRole('switch', { name: 'I agree *' });
  expect(screen.queryByRole('alert')).toBeNull();
  // After a refused Submit a required switch that is off says so.
  rerender(<ConstellationPreview payload={design} onValue={onValue} attempted />);
  expect(screen.getByRole('alert')).toHaveTextContent('I agree is required.');
  fireEvent.click(agree);
  expect(onValue).toHaveBeenCalledWith('Agreed', true);
  expect(screen.queryByRole('alert')).toBeNull();
});

test('a badge or banner bound to a status takes the status\'s tone, as the published template (live M-3013)', () => {
  for (const [value, tone] of [['Resolved-Rejected', 'urgent'], ['Resolved-Completed', 'success'], ['Not yet approved', 'pending'], ['New', 'info'], ['Something', undefined]] as const) expect(wordTone(value)).toBe(tone);
  const banner = n('alert', { text: 'Decision', tone: 'amber', boundProperty: 'Decision', options: { tones: 'Maybe=success' } });
  expect(fromCase(banner, 'Resolved-Rejected').tone).toBe('red');
  expect(fromCase(banner, 'Maybe').tone).toBe('green');
  expect(fromCase(banner, 'Something').tone).toBe('amber');
  const { container } = render(<ConstellationPreview payload={payload(n('column', {}, [n('badge', { text: 'Draft', boundProperty: 'Status' })]), { values: { Status: 'Resolved-Rejected' } } as Partial<PreviewPayload>)} />);
  expect(container.textContent).toContain('Resolved-Rejected');
  expect(container.textContent).not.toContain('Draft');
});

test('a bound display outside a record layout shows the case value, a dash while it has none (live RC-14012)', () => {
  const design = (values: Record<string, unknown>) => payload(n('column', {}, [
    n('metric', { text: 'QA metric', detail: 'Servings', boundProperty: 'Servings' }),
    n('avatar', { text: 'QA avatar', boundProperty: 'RecipeTitle' }),
  ]), { values } as Partial<PreviewPayload>);
  const { rerender, container } = render(<ConstellationPreview payload={design({ Servings: 4, RecipeTitle: 'Lemon tart' })} />);
  expect(container.textContent).toContain('QA metric4');
  expect(container.textContent).toContain('Lemon tart');
  expect(container.textContent).not.toContain('QA avatar');
  rerender(<ConstellationPreview payload={design({})} />);
  expect(container.textContent).toContain('—');
  expect(container.textContent).toContain('QA metric'); // the label stays beside the value
  expect(validPreview(design({}))).toBe(true);
  expect(validPreview(payload(n('metric', { boundProperty: 'bad property!' })))).toBe(false);
});

test('a live inline edit shows the case value and starts its edit box with it, never the design\'s "—" (live RC-14016)', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { cosmos26Kinds } = require('./Cosmos26');
  if (!cosmos26Kinds.has('inlineedit')) return; // the 25.1 runner's Cosmos has no InlineEdit (studio look instead)
  const onValue = jest.fn();
  const design = (values: Record<string, unknown>) => payload(n('column', {}, [n('inlineedit', { text: 'QA inline edit', detail: 'Recipe summary | — | .RecipeSummary' })]), { values } as Partial<PreviewPayload>);
  const { container } = render(<ConstellationPreview payload={design({})} onValue={onValue} writable />);
  expect(container.textContent).toContain('—'); // empty on the case: a dash in the list
  fireEvent.click(screen.getByRole('button', { name: /QA inline edit/ }));
  const box = screen.getByRole('textbox', { name: /Recipe summary/ });
  expect(box).toHaveValue(''); // not the sample "—"
  fireEvent.change(box, { target: { value: 'QA inline' } });
  fireEvent.click(screen.getByRole('button', { name: /Submit|Save/ }));
  expect(onValue).toHaveBeenCalledWith('RecipeSummary', 'QA inline');
});

test('a live attachment area sends its files to the case and says so, as the published template (live RC-14018)', async () => {
  const upload = jest.fn(() => Promise.resolve());
  const { container } = render(<ConstellationPreview payload={payload(n('column', {}, [n('fileupload', { text: 'QA file upload', detail: 'PNG up to 1 MB' })]))} upload={upload} writable />);
  const input = container.querySelector('input[type="file"]') as HTMLInputElement;
  const file = new File(['x'], 'qa-matrix.png', { type: 'image/png' });
  fireEvent.change(input, { target: { files: [file] } });
  await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Attached: qa-matrix.png'));
  expect(upload).toHaveBeenCalledWith([file]);
});

// W1 (2026-12-11, Motor Claims Record Repair Estimate): inside Pega's assignment card the runner drew the design's own
// screen-wide card too (two frames), while the published template draws none there.
test('a step form draws no frame for the page and its one screen-wide card; elsewhere the card stays', () => {
  const card = n('card', { padding: 24 }, [n('input', { text: 'Parts cost', property: 'PartsCost' })]);
  const root = n('column', { padding: 24, background: '#f6f9fc' }, [card]);
  const { container, rerender } = render(<ConstellationPreview payload={payload(root)} stepForm notes={false} />);
  expect(container.querySelector(`[data-node-id="${card.id}"]`)?.className).toContain('cp-frameless');
  expect(container.querySelector('.cp-card')).toBeNull();
  expect((container.querySelector(`[data-node-id="${root.id}"]`) as HTMLElement).style.background).toBe('');
  rerender(<ConstellationPreview payload={payload(root)} notes={false} />);
  expect(container.querySelector('.cp-card')).not.toBeNull();
});

test('pilot P-9/P-10: a required rating bound to a property shows its message after a refused Submit, under a visible label', () => {
  const design = payload(n('column', {}, [n('rating', { text: 'QA rating', property: 'QARating', required: true, options: { max: 5 } })]));
  const { rerender } = render(<ConstellationPreview payload={design} writable />);
  // The choice group is named by the visible label (no visually hidden "(choose a rating)" label beside a heading).
  expect(screen.getByRole('group', { name: 'QA rating' })).toBeInTheDocument();
  expect(screen.queryByText(/choose a rating/)).toBeNull();
  expect(screen.queryByText('QA rating is required.')).toBeNull();
  rerender(<ConstellationPreview payload={design} writable attempted />);
  expect(screen.getByText('QA rating is required.')).toBeInTheDocument();
});

test('pilot P-9 review: a bound field shows its message when Pega names it (showProblems) or after a change', () => {
  const rating = payload(n('column', {}, [n('rating', { text: 'QA rating', property: 'QARating', required: true, options: { max: 5 } })]));
  render(<ConstellationPreview payload={rating} writable showProblems={new Set(['QARating'])} />);
  expect(screen.getByText('QA rating is required.')).toBeInTheDocument();
  cleanup();
  const tags = payload(n('column', {}, [n('tags', { text: 'QA tags', property: 'QATags', required: true })]));
  render(<ConstellationPreview payload={tags} writable />);
  expect(screen.queryByText('QA tags is required.')).toBeNull();
  // Typing and then clearing it again (a change that leaves it empty) shows the message, as other fields do.
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'x' } });
  expect(screen.queryByText('QA tags is required.')).toBeNull();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '' } });
  expect(screen.getByText('QA tags is required.')).toBeInTheDocument();
});

test('pilot P-9 review: an empty range reads "—", not the minimum its slider rests on', () => {
  const range = (values: Record<string, unknown>) => ({ ...payload(n('column', {}, [n('range', { text: 'QA range', property: 'QALow', required: true, options: { min: 0, max: 100 } })])), values });
  const { rerender } = render(<ConstellationPreview payload={range({})} writable attempted />);
  expect(screen.getByText('—')).toBeInTheDocument();
  expect(screen.getByText('QA range is required.')).toBeInTheDocument();
  rerender(<ConstellationPreview payload={range({ QALow: 40 })} writable attempted />);
  expect(screen.queryByText('—')).toBeNull();
  expect(screen.getByText('40')).toBeInTheDocument();
});

test('an empty slider on a real case says so instead of showing the sample; a number sent as text shows (live 2026-12-29)', () => {
  const slider = (values: Record<string, unknown>) => ({ ...payload(n('column', {}, [n('slider', { text: 'QA level', property: 'QALevel', value: 40, required: true })])), values });
  const onValue = jest.fn();
  const { rerender } = render(<ConstellationPreview payload={slider({ QALevel: '' })} writable attempted onValue={onValue} />);
  expect(screen.queryByDisplayValue('40')).toBeNull();
  expect(screen.getByText('QA level is required.')).toBeInTheDocument();
  fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowRight' });
  expect(onValue).toHaveBeenLastCalledWith('QALevel', 1);
  fireEvent.keyDown(screen.getByRole('slider'), { key: 'Home' });
  expect(onValue).toHaveBeenLastCalledWith('QALevel', 0);
  rerender(<ConstellationPreview payload={slider({ QALevel: '62' })} writable onValue={onValue} />);
  expect(screen.getByRole('slider')).toHaveAttribute('aria-valuenow', '62');
});

test('an empty slider that is not required reads "No value yet"; the design preview keeps its sample', () => {
  const slider = payload(n('column', {}, [n('slider', { text: 'QA level', property: 'QALevel', value: 40 })]));
  const { unmount } = render(<ConstellationPreview payload={{ ...slider, values: {} }} writable />);
  expect(screen.getByText('No value yet')).toBeInTheDocument();
  unmount();
  render(<ConstellationPreview payload={slider} />);
  expect(screen.getByRole('slider')).toHaveAttribute('aria-valuenow', '40');
});

test('choices from a data page load again when Pega says the data page changed (documented subscribeToDataPageUpdates; forum t/14411)', async () => {
  const pushed: Array<{ id: string; callback: () => void; page: string; params: unknown }> = [];
  const dropped: unknown[][] = [];
  (window as any).PCore = { getDataPageUtils: () => ({
    subscribeToDataPageUpdates: (id: string, callback: () => void, page: string, params: unknown) => { pushed.push({ id, callback, page, params }); return true; },
    unsubscribeToDataPageUpdates: (...args: unknown[]) => { dropped.push(args); return true; },
  }) };
  const select = n('select', { text: 'Diet', detail: 'Fixed one', property: 'Diet', options: { dataPageName: 'D_DietList', keyProperty: 'Code', labelProperty: 'Name' } });
  const reference = referenceNode({ dataPage: 'D_RecipeCollectionList', labelProperty: 'RecipeCollectionName' });
  let diets = [{ label: 'Vegan', value: 'VG' }];
  const loadOptions = jest.fn(async (source: { dataPage: string }) => (source.dataPage === 'D_DietList' ? diets : [{ label: 'Baking', value: 'G-2' }]));
  const { unmount } = render(<ConstellationPreview payload={payload(n('column', {}, [select, reference]))} loadOptions={loadOptions as never} />);
  await waitFor(() => expect(screen.getByRole('option', { name: 'Vegan' })).toBeInTheDocument());
  expect(pushed.map(item => item.page).sort()).toEqual(['D_DietList', 'D_RecipeCollectionList']);
  const before = loadOptions.mock.calls.length;
  diets = [{ label: 'Vegan', value: 'VG' }, { label: 'Keto', value: 'K' }];
  jest.useFakeTimers();
  act(() => { pushed.filter(item => item.page === 'D_DietList').forEach(item => { item.callback(); item.callback(); }); jest.advanceTimersByTime(500); });
  jest.useRealTimers();
  await waitFor(() => expect(screen.getByRole('option', { name: 'Keto' })).toBeInTheDocument());
  expect(loadOptions.mock.calls.length).toBeGreaterThan(before);
  act(() => { pushed.find(item => item.page === 'D_RecipeCollectionList')!.callback(); });
  unmount();
  expect(dropped.map(args => args[1]).sort()).toEqual(['D_DietList', 'D_RecipeCollectionList']);
  delete (window as any).PCore;
});

test('a push reload keeps the choices shown until the new ones arrive; case-dependent parameters are not subscribed', async () => {
  const { pushParameters } = require('./StudioWidgets');
  expect(pushParameters(undefined)).toBe('{}');
  expect(pushParameters('{"Cuisine":"Thai"}')).toBe('{"Cuisine":"Thai"}');
  expect(pushParameters({ Cuisine: 'Thai' })).toBe('{"Cuisine":"Thai"}');
  expect(pushParameters('{"Owner":"@P .Owner"}')).toBeNull();
  expect(pushParameters('not json')).toBeNull();
  const pushed: Array<{ callback: () => void; page: string }> = [];
  (window as any).PCore = { getDataPageUtils: () => ({ subscribeToDataPageUpdates: (_id: string, callback: () => void, page: string) => { pushed.push({ callback, page }); return true; }, unsubscribeToDataPageUpdates: () => true }) };
  const select = n('select', { text: 'Diet', detail: 'Fixed one', property: 'Diet', options: { dataPageName: 'D_DietList', keyProperty: 'Code', labelProperty: 'Name' } });
  let release: (rows: { label: string; value: string }[]) => void = () => undefined;
  let calls = 0;
  const loadOptions = jest.fn(() => { calls += 1; return calls === 1 ? Promise.resolve([{ label: 'Vegan', value: 'VG' }]) : new Promise<{ label: string; value: string }[]>(resolve => { release = resolve; }); });
  render(<ConstellationPreview payload={payload(n('column', {}, [select]))} loadOptions={loadOptions as never} />);
  await waitFor(() => expect(screen.getByRole('option', { name: 'Vegan' })).toBeInTheDocument());
  jest.useFakeTimers();
  act(() => { pushed[0].callback(); jest.advanceTimersByTime(500); });
  jest.useRealTimers();
  await waitFor(() => expect(loadOptions).toHaveBeenCalledTimes(2));
  expect(screen.getByRole('option', { name: 'Vegan' })).toBeInTheDocument();
  expect(screen.queryByText(/Loading choices/)).toBeNull();
  await act(async () => { release([{ label: 'Keto', value: 'K' }]); });
  await waitFor(() => expect(screen.getByRole('option', { name: 'Keto' })).toBeInTheDocument());
  cleanup();
  delete (window as any).PCore;
});

test('Pega\'s own fields in a content region take the Cosmos control look of the same theme', () => {
  const field = <div className='sc-field sc-lib-shadcn'><label className='sc-label' htmlFor='p'>Policy number</label><input id='p' className='sc-input' /></div>;
  const page = payload(n('column', {}, [n('region')]), { theme: { base: { 'border-radius': '1rem', palette: { 'primary-background': '#ffffff' } } } } as never);
  const { container, rerender } = render(<ConstellationPreview payload={page} regions={field} />);
  const css = Array.from(container.ownerDocument.querySelectorAll('style')).map(item => item.textContent).find(text => text?.includes('.sc-lib-shadcn .sc-input')) ?? '';
  expect(css).toContain('border-radius:calc(1rem * 0.5)');
  expect(css).not.toMatch(/undefined|NaN|\[object/);
  if (process.env.STUDIO_CSS_OUT) require('fs').writeFileSync(process.env.STUDIO_CSS_OUT, css);
  // A design drawn without Pega content needs none of it.
  rerender(<ConstellationPreview payload={page} />);
  expect(Array.from(container.ownerDocument.querySelectorAll('style')).some(item => item.textContent?.includes('.sc-lib-shadcn'))).toBe(false);
});

test('a second content region with nothing of its own leaves no empty box; pickers get their label above the box (live M-1005)', () => {
  const first = n('region', { name: 'One' }), second = n('region', { name: 'Two' });
  const { container } = render(<ConstellationPreview payload={payload(n('column', {}, [first, second]))} regions={<p>Pega fields</p>} notes={false} />);
  expect(screen.getByText('Pega fields')).toBeInTheDocument();
  expect(container.querySelectorAll('.cp-region')).toHaveLength(1);
  const css = Array.from(document.querySelectorAll('style')).map(item => item.textContent).join('');
  expect(css).toContain('.MuiAutocomplete-root .MuiInputLabel-root{position:static');
  expect(css).toContain('.cp-region.cp-placed{border:0'); // a list in its own card has no second, dashed frame
});

test('hide what is typed: dots on a step to fill in and on a review step, until Show; an empty value has no Show', () => {
  const field = n('input', { text: 'Account number', property: 'Account', options: { type: 'text', sensitive: true } });
  const hidden = (text: string) => screen.queryByRole('button', { name: text });
  const open = render(<ConstellationPreview payload={payload(n('column', {}, [field]), { values: { Account: '12345678' } })} />);
  expect(hidden('Show Account number')).toBeTruthy();
  open.unmount();
  const review = render(<ConstellationPreview payload={payload(n('column', {}, [field]), { values: { Account: '12345678' } })} readOnly />);
  const box = screen.getByText('12345678').parentElement!;
  expect(box.hasAttribute('data-shown')).toBe(false);
  fireEvent.click(hidden('Show Account number')!);
  expect(box.hasAttribute('data-shown')).toBe(true);
  review.unmount();
  render(<ConstellationPreview payload={payload(n('column', {}, [field]), { values: {} })} readOnly />);
  expect(hidden('Show Account number')).toBeNull();
});
