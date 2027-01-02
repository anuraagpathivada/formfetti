import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useContext } from 'react';
import type { PreviewNode, PreviewPayload } from './ConstellationPreview';

let mockDesign: unknown = null;
let mockTemplates: Record<string, unknown> = {};
jest.mock('./design', () => ({
  getDesign: () => mockDesign, subscribe: () => () => undefined,
  getTemplate: (name: string) => mockTemplates[name] ?? null,
  isStudioTemplateName: (name: unknown) => typeof name === 'string' && /^[A-Za-z][A-Za-z0-9]*_[A-Za-z][A-Za-z0-9]*_[A-Za-z][A-Za-z0-9]*$/.test(name),
  DesignDrawn: jest.requireActual('react').createContext(false)
}));
// The SDK field overrides import CSS and the full React SDK; the map test only needs their names.
jest.mock('./fields', () => ({ Checkbox: () => null, DateField: () => null, Dropdown: () => null, RadioButtons: () => null, TextArea: () => null, TextInput: () => null, IntegerField: () => null, DecimalField: () => null, CurrencyField: () => null, PercentageField: () => null, EmailField: () => null, URLField: () => null }));
jest.mock('./StudioForm', () => ({ __esModule: true, default: () => null }));
jest.mock('./StudioTodo', () => ({ __esModule: true, default: () => null }));
(globalThis as any).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
// eslint-disable-next-line import/first
import { DesignDrawn } from './design';
// eslint-disable-next-line import/first
import StudioTemplate, { ownFieldNeedsLabel, ownFieldTarget, RUNNER_UNWRITABLE, arrangeRegions, withFormTitles, boundProperties, isReadOnlyView, isStudioTemplateName, listProperties, selectedLists, nodeHash, pickRows, previewFor, slotName, templateComponent, writeReferenceList } from './StudioTemplate';

let next = 0;
const n = (kind: string, props: Partial<PreviewNode> = {}, children: PreviewNode[] = []): PreviewNode => ({
  id: `t${++next}`, kind, name: kind, text: '', detail: '', tone: 'neutral', gap: 16, padding: 0, width: 0, height: 0,
  marginTop: 0, marginBottom: 0, x: 0, y: 0, w: 0, align: 'stretch', value: 0, required: false, variant: '',
  color: '', background: '', borderColor: '', property: '', options: {}, ...props, children
});
const preview = (root: PreviewNode): PreviewPayload => ({
  type: 'studio-preview', version: 1, name: 'Recipe capture form', dark: false, theme: {},
  page: { background: '#ffffff', foreground: '#18181b', muted: '#71717a', border: '#e4e4e7', primary: '#c2410c' },
  themeCss: '', css: '', root
});
const design = preview(n('column', {}, [
  n('heading', { text: 'Capture a new recipe' }),
  n('card', {}, [
    n('input', { text: 'Recipe title', property: 'RecipeTitle', required: true }),
    n('input', { text: 'Servings', property: 'Servings' }),
    n('input', { text: 'Cooking time', property: 'CookingDetails.CookingTime' }),
    n('input', { text: 'Not in the template', property: 'Elsewhere' }),
    n('togglegroup', { text: 'Difficulty', detail: 'Easy\nIntermediate\nAdvanced', property: 'DifficultyLevel' }),
  ]),
  n('region', { name: 'Ingredients, steps and tags' }),
]));

function pConnect(values: Record<string, unknown>, state: Record<string, unknown>, config: Record<string, unknown> = {}) {
  const updates: [string, unknown][] = [];
  return {
    updates,
    getPConnect: () => ({
      getValue: (path: string) => values[path],
      getStateProps: () => state,
      getConfigProps: () => config,
      getActionsApi: () => ({ updateFieldValue: (path: string, value: unknown) => updates.push([path, value]), triggerFieldChange: () => undefined })
    })
  };
}

test('studio template names are recognised; Pega and SDK component names are not', () => {
  expect(isStudioTemplateName('Studio_Forms_RecipeCaptureForm')).toBe(true);
  expect(isStudioTemplateName('MyOrg_Lib_Form2')).toBe(true);
  for (const name of ['TextInput', 'DefaultForm', 'reference', 'Pega_Extensions', 'a_b', 'Org_Lib_Name_Extra', 'Org-Lib-Name', '']) expect(isStudioTemplateName(name)).toBe(false);
  expect(boundProperties({ fieldAValue: '.RecipeTitle', fieldBValue: '.CookingDetails.CookingTime', label: 'Recipe title', other: 7 })).toEqual(new Set(['RecipeTitle', 'CookingDetails.CookingTime']));
});

test('draws the studio design with the case values and writes edits back for bound properties only', () => {
  mockDesign = { preview: design };
  const fake = pConnect({ '.RecipeTitle': 'Lemon drizzle', '.Servings': 8, '.CookingDetails.CookingTime': 40 },
    { fieldAValue: '.RecipeTitle', fieldBValue: '.Servings', fieldCValue: '.CookingDetails.CookingTime', fieldDValue: '.DifficultyLevel' });
  render(<StudioTemplate getPConnect={fake.getPConnect}><p>Ingredients list editor</p></StudioTemplate>);
  expect(screen.getByRole('heading', { name: 'Capture a new recipe' })).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: /Recipe title/ })).toHaveValue('Lemon drizzle');
  expect(screen.getByRole('textbox', { name: /Servings/ })).toHaveValue('8'); // numbers from Pega show as text
  expect(screen.getByRole('textbox', { name: /Cooking time/ })).toHaveValue('40');
  // Values Pega pre-filled are registered once so they are submitted (e.g. a default date).
  expect(fake.updates).toEqual([['.RecipeTitle', 'Lemon drizzle'], ['.Servings', 8], ['.CookingDetails.CookingTime', 40]]);
  fake.updates.length = 0;
  const cooking = screen.getByRole('textbox', { name: /Cooking time/ });
  fireEvent.change(cooking, { target: { value: '4' } });
  fireEvent.change(cooking, { target: { value: '45' } });
  fireEvent.change(screen.getByRole('textbox', { name: /Not in the template/ }), { target: { value: 'x' } });
  expect(fake.updates).toEqual([]); // buffered while typing
  fireEvent.blur(cooking);
  expect(fake.updates).toEqual([['.CookingDetails.CookingTime', '45']]); // one write on blur, unbound property ignored
  fake.updates.length = 0;
  fireEvent.click(screen.getByRole('radio', { name: 'Advanced' }));
  fireEvent.blur(screen.getByRole('radio', { name: 'Advanced' }));
  expect(fake.updates).toEqual([['.DifficultyLevel', 'Advanced']]); // segmented choices are editable fields too
  expect(screen.getByText('Ingredients list editor')).toBeInTheDocument(); // App Studio region content still renders
  // ...in place of the design's region placeholder, and without the studio-only footnote.
  const slot = screen.getByText('Ingredients list editor').closest('.cp-slot') as Element;
  expect(slot).not.toBeNull();
  expect(screen.getByRole('textbox', { name: /Servings/ }).compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.queryByText('Pega content region')).toBeNull();
  expect(screen.queryByText(/No Pega equivalent/)).toBeNull();
});

test('without the matching design it explains how to open the case and still renders the regions', () => {
  mockDesign = { preview: design };
  expect(previewFor({ preview: design }, new Set(['SomethingElse']))).toBeNull();
  mockDesign = null;
  const fake = pConnect({}, { fieldAValue: '.RecipeTitle' });
  render(<StudioTemplate getPConnect={fake.getPConnect}><p>Region content</p></StudioTemplate>);
  expect(screen.getByRole('status')).toHaveTextContent(/published from Formfetti/);
  expect(screen.getByText('Region content')).toBeInTheDocument();
});

test('Pega content inside a drawn template is marked, so a form nested there keeps Pega\'s own form', () => {
  // Live 2026-12-22 (Motor Claims ReportMotorIncident, M-15003/M-15005): the step's published template held the embedded
  // "Incident details" view, whose DefaultForm (the runner's StudioForm) drew the whole design a second time.
  const Probe = () => <p>{useContext(DesignDrawn) ? 'nested in a drawn design' : 'not nested'}</p>;
  mockDesign = { preview: preview(n('column', {}, [n('heading', { text: 'Some other screen' })])) };
  mockTemplates = { Studio_Forms_OpenRecord: preview(n('column', {}, [n('heading', { text: 'Open a record' }), n('region', { name: 'Fields' })])) };
  const Template = templateComponent('Studio_Forms_OpenRecord');
  const drawn = render(<Template getPConnect={pConnect({}, {}).getPConnect}><Probe /></Template>);
  expect(screen.getByText('nested in a drawn design')).toBeInTheDocument();
  drawn.unmount();
  // A template that draws only Pega's regions (its design has not reached this runner) marks nothing.
  mockDesign = null; mockTemplates = {};
  const Missing = templateComponent('Studio_Forms_NotHereYet');
  render(<Missing getPConnect={pConnect({}, {}).getPConnect}><Probe /></Missing>);
  expect(screen.getByText('not nested')).toBeInTheDocument();
});

test('draws the design published under its own name, whatever design was opened with Run in Pega', () => {
  mockDesign = { preview: preview(n('column', {}, [n('heading', { text: 'Some other screen' })])) };
  mockTemplates = { Studio_Forms_ReviewStep: preview(n('column', {}, [n('heading', { text: 'Review the recipe' }), n('input', { text: 'Recipe title', property: 'RecipeTitle' })])) };
  const fake = pConnect({ '.RecipeTitle': 'Pho' }, { fieldAValue: '.RecipeTitle' });
  const Review = templateComponent('Studio_Forms_ReviewStep');
  expect(templateComponent('Studio_Forms_ReviewStep')).toBe(Review); // stable per name, so React keeps its state
  const { container } = render(<Review getPConnect={fake.getPConnect} />);
  expect(screen.getByRole('heading', { name: 'Review the recipe' })).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: /Recipe title/ })).toHaveValue('Pho');
  // B08 live core attempt 5: the drawn key is marked only for a design from the store under this name.
  expect(container.querySelector('[data-studio-template-key]')?.getAttribute('data-studio-template-key')).toBe('Studio_Forms_ReviewStep');
  mockTemplates = {};
});

test('the drawn-key marker is absent when the template falls back to the open design (key not in the store)', () => {
  mockDesign = { preview: design };
  mockTemplates = {};
  const fake = pConnect({ '.RecipeTitle': 'Pho' }, { fieldAValue: '.RecipeTitle' });
  const Missing = templateComponent('Studio_Forms_NotStored');
  const { container } = render(<Missing getPConnect={fake.getPConnect} />);
  expect(screen.getByRole('heading', { name: 'Capture a new recipe' })).toBeInTheDocument();
  expect(container.querySelector('[data-studio-template-key]')).toBeNull();
  mockDesign = null;
});

test('a Read-only display template (Studio_Details_X) shows case values, never inputs, never writes', () => {
  mockDesign = { preview: design }; // the run design matches its fields, but must not be drawn editable
  const fake = pConnect({ '.RecipeTitle': 'Lemon drizzle', '.Servings': 8 }, { fieldAValue: '.RecipeTitle', fieldBValue: '.Servings' });
  const Details = templateComponent('Studio_Details_RecipeSummary');
  render(<Details getPConnect={fake.getPConnect}><p>Pega details region</p></Details>);
  expect(screen.queryAllByRole('textbox')).toEqual([]);
  expect(screen.queryAllByRole('radio')).toEqual([]);
  expect(document.querySelectorAll('input, textarea, select')).toHaveLength(0);
  expect(screen.getByText('Lemon drizzle')).toBeInTheDocument();
  expect(screen.getByText('8')).toBeInTheDocument();
  expect(screen.getByText('Pega details region')).toBeInTheDocument();
  expect(fake.updates).toEqual([]); // no pre-filled values registered
  fireEvent.blur(screen.getByText('Lemon drizzle'));
  expect(fake.updates).toEqual([]);
  // Drawn from the run design (fallback), not the store: no drawn-key mark (B08 live core attempt 5).
  expect(document.querySelector('[data-studio-template-key]')).toBeNull();
  mockDesign = null;
});

test('a Read-only display template drawn from the store carries its drawn-key mark', () => {
  mockTemplates = { Studio_Details_RecipeSummary: design };
  const fake = pConnect({ '.RecipeTitle': 'Lemon drizzle' }, { fieldAValue: '.RecipeTitle' });
  const Details = templateComponent('Studio_Details_RecipeSummary');
  const { container } = render(<Details getPConnect={fake.getPConnect} />);
  expect(screen.getByText('Lemon drizzle')).toBeInTheDocument();
  expect(container.querySelector('[data-studio-readonly="on"]')?.getAttribute('data-studio-template-key')).toBe('Studio_Details_RecipeSummary');
  mockTemplates = {};
});

test('a form template on a read-only view (readOnly / displayMode) is not drawn editable', () => {
  mockTemplates = { Studio_Forms_ReviewStep: preview(n('column', {}, [n('input', { text: 'Recipe title', property: 'RecipeTitle' })])) };
  for (const [props, config] of [[{ readOnly: true }, {}], [{}, { displayMode: 'DISPLAY_ONLY' }], [{ displayMode: 'LABELS_LEFT' }, {}]] as [Record<string, unknown>, Record<string, unknown>][]) {
    const fake = pConnect({ '.RecipeTitle': 'Pho' }, { fieldAValue: '.RecipeTitle' }, config);
    const Review = templateComponent('Studio_Forms_ReviewStep');
    const { unmount } = render(<Review getPConnect={fake.getPConnect} {...props} />);
    expect(document.querySelectorAll('input, textarea, select')).toHaveLength(0);
    expect(screen.getByText('Pho')).toBeInTheDocument();
    expect(fake.updates).toEqual([]);
    unmount();
    expect(fake.updates).toEqual([]); // nothing flushed on unmount either
  }
  mockTemplates = {};
  expect(isReadOnlyView('Studio_Forms_X', {})).toBe(false);
  expect(isReadOnlyView('Studio_Details_X', {})).toBe(true);
  expect(isReadOnlyView(undefined, { readOnly: 'true' })).toBe(true);
  expect(isReadOnlyView(undefined, {}, { displayMode: '' })).toBe(false);
});

test('the local component map hands studio template names to StudioTemplate', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const map = require('../../sdk-local-component-map').default;
  expect(map.Studio_Forms_RecipeCaptureForm).toBe(templateComponent('Studio_Forms_RecipeCaptureForm'));
  expect(map.TextInput).toBeDefined();
  expect(map.DefaultForm).toBeDefined(); // form views: StudioForm (the run design's layout, else Pega's DefaultForm)
  expect(map.TwoColumn).toBeUndefined(); // other Pega-provided components keep coming from the SDK
  expect(Object.keys(map)).not.toContain('Studio_Forms_RecipeCaptureForm');
  expect(map.Studio_Details_RecipeSummary).toBe(templateComponent('Studio_Details_RecipeSummary'));
});

// Pega's view as the React SDK hands it to a template: one element per region (the SDK's PConnect component), whose
// children are the fields placed in it. The fake draws a region's fields as "Pega field @P .X" markers.
function Pega(props: any) {
  // As the SDK's withVisibility (react_pconnect): a field drawn with visibility false renders nothing.
  if (props.visibility === false) return null;
  const metadata = props.getPConnect().getRawMetadata();
  if (metadata.type === 'Region') return <div data-region={metadata.name}>{props.getPConnect().getChildren().map((child: any, index: number) => <Pega key={index} {...child} />)}</div>;
  return <p>Pega field {metadata.config.value}</p>;
}
const pegaField = (value: string) => ({ getPConnect: () => ({ getRawMetadata: () => ({ type: 'TextInput', config: { value } }) }) });
const pegaRegion = (name: string, values: string[]) => {
  const children = values.map(pegaField);
  return <Pega key={name} getPConnect={() => ({ getRawMetadata: () => ({ type: 'Region', name, children: values.map(value => ({ type: 'TextInput', config: { value } })) }), getChildren: () => children })} />;
};
const count = (text: string) => screen.queryAllByText(text).length;

test('Pega fields mode: a field\'s own Slot region is drawn at the designed place, the Fields list only adds what the design lacks', () => {
  const title = n('input', { text: 'Recipe title', property: 'RecipeTitle' });
  const link = n('input', { text: 'Access link', property: 'RecipientAccessLink', options: { type: 'url' } });
  mockTemplates = { Studio_Forms_PegaMode: preview(n('column', {}, [n('heading', { text: 'Share' }), title, link])) };
  // Pega fields mode publishes no value settings for these fields: the template binds nothing itself.
  const fake = pConnect({ '.RecipeTitle': 'Pho', '.RecipientAccessLink': 'https://example.com/r/1' }, {});
  const Form = templateComponent('Studio_Forms_PegaMode');
  render(<Form getPConnect={fake.getPConnect}>
    {pegaRegion(slotName(title.id), ['@P .RecipeTitle'])}
    {pegaRegion(slotName(link.id), [])}
    {pegaRegion('Fields', ['@P .RecipeTitle', '@P .RecipientAccessLink', '@P .Notes'])}
  </Form>);
  // Recipe title: Pega's control, once, inside the designed node; not the design's own textbox.
  expect(count('Pega field @P .RecipeTitle')).toBe(1);
  expect(screen.getByText('Pega field @P .RecipeTitle').closest(`[data-node-id="${title.id}"]`)).not.toBeNull();
  expect(screen.queryByRole('textbox', { name: /Recipe title/ })).toBeNull();
  // Access link: its Slot region is empty, so the design's control draws it; the Fields list copy is left out.
  expect(screen.getAllByRole('textbox', { name: /Access link/ })).toHaveLength(1);
  expect(screen.getByRole('textbox', { name: /Access link/ })).toHaveValue('https://example.com/r/1');
  expect(count('Pega field @P .RecipientAccessLink')).toBe(0);
  // Notes: not in the design, drawn once after it.
  expect(count('Pega field @P .Notes')).toBe(1);
  // Only the design-drawn value is registered; Pega's own control submits Recipe title itself.
  expect(fake.updates).toEqual([['.RecipientAccessLink', 'https://example.com/r/1']]);
  fake.updates.length = 0;
  const box = screen.getByRole('textbox', { name: /Access link/ });
  fireEvent.change(box, { target: { value: 'https://example.com/r/2' } });
  fireEvent.blur(box);
  expect(fake.updates).toEqual([['.RecipientAccessLink', 'https://example.com/r/2']]); // written once
  mockTemplates = {};
});

test('every Pega field type the design draws writes once, in Pega\'s format, and keeps its value', () => {
  const types: [string, string, Record<string, string>, string, unknown][] = [
    ['input', 'Link', { type: 'url' }, 'https://example.com/x', 'https://example.com/x'],
    ['input', 'Email', { type: 'email' }, 'ada@example.com', 'ada@example.com'],
    ['input', 'Phone', { type: 'phone' }, '+44 20 7946 0000', '+44 20 7946 0000'],
    ['input', 'Weight', { type: 'number' }, '2.5', 2.5],
    ['input', 'Price', { type: 'currency' }, '12.99', 12.99],
    ['input', 'Share', { type: 'percentage' }, '40', 40],
    ['date', 'Cook at', { type: 'datetime' }, '2026-11-19T09:30', new Date('2026-11-19T09:30').toISOString()],
    ['date', 'Serve at', { type: 'time' }, '18:45', '18:45:00'],
  ];
  const nodes = types.map(([kind, label, options]) => n(kind, { text: label, property: label.replace(/ /g, ''), options }));
  mockTemplates = { Studio_Forms_Types: preview(n('column', {}, [n('heading', { text: 'Types' }), ...nodes])) };
  // Every property of the step's view is in its data, "" when empty (probe 9).
  const fake = pConnect({ ...Object.fromEntries(types.map(([, label]) => [`.${label.replace(/ /g, '')}`, ''])), '.Cookat': '2026-11-18T08:00:00.000Z' }, {});
  const Form = templateComponent('Studio_Forms_Types');
  const priorPCore = (window as any).PCore;
  (window as any).PCore = { getEnvironmentInfo: () => ({ getLocale: () => 'en_US' }) };
  try {
  render(<Form getPConnect={fake.getPConnect} />);
  const local = new Date("2026-11-18T08:00:00.000Z");
  // Editing stays the native input; the value is also shown in the operator's Pega locale (en_US: month first) beneath it.
  expect(document.querySelector('input[type="datetime-local"]')).toHaveValue(`2026-11-${String(local.getDate()).padStart(2, '0')}T${String(local.getHours()).padStart(2, '0')}:00`);
  expect(document.querySelector(`[data-node-id="${nodes[6].id}"]`)?.textContent).toContain(`11/${String(local.getDate()).padStart(2, '0')}/2026 ${String(local.getHours()).padStart(2, '0')}:00`);
  fake.updates.length = 0;
  types.forEach(([, label, , typed], index) => {
    const input = document.querySelector(`[data-node-id="${nodes[index].id}"] input`) as HTMLInputElement;
    fireEvent.change(input, { target: { value: typed } });
    fireEvent.blur(input);
  });
  expect(fake.updates).toEqual(types.map(([, label, , , written]) => [`.${label.replace(/ /g, '')}`, written]));
  // Number and currency are Pega's Cosmos NumberInput / CurrencyInput (a text box, so the shown value is text).
  types.forEach(([, , options, typed], index) => {
    const input = document.querySelector(`[data-node-id="${nodes[index].id}"] input`) as HTMLInputElement;
    const cosmosNumber = ['number', 'percentage', 'currency'].includes(String((options as { type?: string } | undefined)?.type));
    if (cosmosNumber) expect(input.value.replace(/,/g, '')).toBe(String(typed));
    else expect(input).toHaveValue(typeof typed === 'string' && /^\d+(\.\d+)?$/.test(typed) ? Number(typed) : typed);
  });
  } finally {
    if (priorPCore === undefined) delete (window as any).PCore; else (window as any).PCore = priorPCore;
  }
  mockTemplates = {};
});

test('a field the template draws itself is never repeated from the view\'s Fields list; one it cannot write moves to its place', () => {
  const title = n('input', { text: 'Recipe title', property: 'RecipeTitle' });
  const servings = n('input', { text: 'Servings', property: 'Servings' });
  mockTemplates = { Studio_Forms_Drawn: preview(n('column', {}, [n('heading', { text: 'Recipe' }), title, servings])) };
  const fake = pConnect({ '.RecipeTitle': 'Pho' }, { fieldAValue: '.RecipeTitle' });
  const Form = templateComponent('Studio_Forms_Drawn');
  render(<Form getPConnect={fake.getPConnect}>{pegaRegion('Fields', ['@P .RecipeTitle', '@P .Servings', '@P .Notes'])}</Form>);
  expect(screen.getAllByRole('textbox', { name: /Recipe title/ })).toHaveLength(1);
  expect(count('Pega field @P .RecipeTitle')).toBe(0);
  // Servings is not bound by the template (its own control could not save it): Pega's field takes the designed place.
  expect(screen.queryByRole('textbox', { name: /Servings/ })).toBeNull();
  expect(screen.getByText('Pega field @P .Servings').closest(`[data-node-id="${servings.id}"]`)).not.toBeNull();
  expect(count('Pega field @P .Notes')).toBe(1);
  mockTemplates = {};
});

test('arrangeRegions: conversation questions count as drawn by the design; untouched regions stay as they are', () => {
  const chat = n('conversation', { chat: { fields: [{ id: 'q1', property: 'Answer', label: 'Your answer', type: 'text', required: false, options: [] }], intro: '', assistant: '', summary: false, radius: 8, colors: {} } } as never,
    [n('input', { text: 'Your answer', property: 'Answer' })]);
  const root = n('column', {}, [chat, n('region', { name: 'Extras' })]);
  const kids = [pegaRegion(slotName(chat.children[0].id), ['@P .Answer']), pegaRegion('Fields', ['@P .Answer', '@P .Other']), pegaRegion('Ingredients', ['@P .Ingredients'])];
  const { placed, rest, pega } = arrangeRegions(kids, root, () => true);
  expect(placed).toEqual({}); // a question's region is never drawn (the conversation asks it)
  expect(pega.size).toBe(0);
  render(<>{rest}</>);
  expect(count('Pega field @P .Answer')).toBe(0);
  expect(count('Pega field @P .Other')).toBe(1);
  expect(count('Pega field @P .Ingredients')).toBe(1);
  expect(screen.getByText('Pega field @P .Ingredients').closest('[data-region="Ingredients"]')).not.toBeNull();
});

test("arrangeRegions: each of Pega's lists goes to the card kept for it; a card without its list leaves no empty box (live M-1005)", () => {
  const communication = n('region', { name: 'Communication (.Communication)' }), documentation = n('region', { name: 'Documentation (.Documentation)' });
  const root = n('column', {}, [n('card', {}, [communication]), n('card', {}, [documentation])]);
  const list = (name: string) => ({ getPConnect: () => ({ getRawMetadata: () => ({ type: 'ObjectReference', config: { value: '', referenceList: `@P .${name}` } }) }) });
  const other = pegaField('@P .Adjuster');
  const fields = (items: unknown[]) => <Pega key='Fields' getPConnect={() => ({ getRawMetadata: () => ({ type: 'Region', name: 'Fields', children: items }), getChildren: () => items })} />;
  const both = arrangeRegions([fields([list('Communication'), list('Documentation'), other])], root, () => true);
  expect(Object.keys(both.placed).sort()).toEqual([communication.id, documentation.id].sort());
  render(<>{both.rest}</>);
  expect(count('Pega field @P .Adjuster')).toBe(1);
  // A longer property name is not the same list.
  expect(arrangeRegions([fields([list('CommunicationLog')])], root, () => true).placed).toEqual({});
});

test("arrangeRegions: Pega's reference to an embedded page whose fields the design shows is not drawn again (live 2026-12-08)", () => {
  // Recipe Update's Update Cooking Details after a redesign: the design places Cooking details' fields one by one, the
  // view's Fields list still holds Pega's reference to the pyPrimaryFields sub-view of .CookingDetails.
  const cooking = n('input', { text: 'Cooking time', property: 'CookingDetails.CookingTime' });
  const root = n('column', {}, [cooking]);
  const reference = { getPConnect: () => ({ getRawMetadata: () => ({ type: 'reference', config: { context: '.CookingDetails', name: 'pyPrimaryFields', value: '' } }) }) };
  const other = pegaField('@P .RecipeTags');
  const fields = <Pega key='Fields' getPConnect={() => ({ getRawMetadata: () => ({ type: 'Region', name: 'Fields', children: [{}, {}] }), getChildren: () => [reference, other] })} />;
  const { rest } = arrangeRegions([fields], root, () => true);
  render(<>{rest}</>);
  expect(count('Pega field @P .RecipeTags')).toBe(1);
  expect(count('Pega field ')).toBe(0); // the reference (no value) would render as "Pega field " here
});

test("arrangeRegions: an embedded form the design cannot save field by field is Pega's own form, once, and emptied sections go (live 2027-01-02, M-9014)", () => {
  const field = (text: string) => n('input', { text, property: `IncidentDetails.${text}` });
  const first = field('Location'), second = field('Weather'), third = field('Police'), fourth = field('Witness');
  const firstCard = n('card', {}, [n('heading', { text: 'What happened' }), n('row', {}, [first, second])]);
  const emptied = n('card', {}, [n('heading', { text: 'Police' }), n('row', {}, [third, fourth])]);
  const policy = n('input', { text: 'Policy', property: 'PolicyNumber' });
  const root = n('column', {}, [n('card', {}, [policy]), firstCard, emptied]);
  const form = { getPConnect: () => ({ getRawMetadata: () => ({ type: 'reference', config: { context: '.IncidentDetails', name: 'pyPrimaryFields', value: '@P .Form' } }) }) };
  const region = (items: { getPConnect: () => any }[]) => <Pega key='Fields' getPConnect={() => ({ getRawMetadata: () => ({ type: 'Region', name: 'Fields', children: items.map(() => ({})) }), getChildren: () => items })} />;
  const onlyPolicy = (property: string) => property === 'PolicyNumber';
  const group = { getPConnect: () => ({ getRawMetadata: () => ({ type: 'Group', config: {}, children: [{}] }), getChildren: () => [form] }) };
  for (const items of [[form], [group]]) {
    const { placed, rest } = arrangeRegions([region(items)], root, onlyPolicy);
    expect(placed[first.id]).toBeTruthy();
    expect([second, third, fourth, emptied].map(node => placed[node.id])).toEqual([null, null, null, null]);
    expect(placed[firstCard.id]).toBeUndefined();
    expect(placed[policy.id]).toBeUndefined();
    const drawn = render(<>{placed[first.id]}{rest}</>);
    expect(count('Pega field @P .Form')).toBe(1); // in the section, not again below
    drawn.unmount();
  }
  // Fields the design can save stay the design's; a review step shows their values.
  expect(arrangeRegions([region([form])], root, () => true).placed).toEqual({});
  expect(arrangeRegions([region([form])], root, () => false, true).placed).toEqual({});
});

test("an embedded form is drawn in the design's columns under the section's one title; only on this screen", () => {
  const made: any[] = [];
  const metadata = { type: 'reference', config: { context: '.DriverDetails', name: 'pyPrimaryFields', inheritedProps: [{ prop: 'label', value: '@L Driver details' }, { prop: 'showLabel', value: true }] } };
  const view = { type: 'View', config: { template: 'DefaultForm', NumCols: '1' } };
  const form = { getPConnect: () => ({ getRawMetadata: () => metadata, getReferencedView: () => view, createComponent: (meta: any) => { made.push(meta); return <p>Driver form</p>; } }) };
  const field = n('input', { text: 'Name', property: 'DriverDetails.Name' });
  const heading = n('heading', { text: 'Who drove' });
  const root = n('column', {}, [n('card', { fold: 'Who drove' }, [heading, field])]);
  const region = <Pega key='Fields' getPConnect={() => ({ getRawMetadata: () => ({ type: 'Region', name: 'Fields', children: [{}] }), getChildren: () => [form] })} />;
  const forms = { looks: { DriverDetails: { columns: 2, headed: true } }, titles: { [heading.id]: { page: 'DriverDetails', title: 'Driver details' } } };
  const out = arrangeRegions([region], root, () => false, false, forms.looks);
  render(<>{out.placed[field.id]}</>);
  expect(screen.getByText('Driver form')).toBeInTheDocument();
  expect(made[0].config.NumCols).toBe('2');
  expect(made[0].config.inheritedProps).toEqual([{ prop: 'label', value: '@L Driver details' }, { prop: 'showLabel', value: false }]);
  expect(view.config.NumCols).toBe('1'); // Pega's own form, shared with other screens, is untouched
  const titled = withFormTitles(root, forms, out.forms).children[0];
  expect([titled.fold, titled.children[0].text]).toEqual(['Driver details', 'Driver details']);
  expect(withFormTitles(root, forms, new Map())).toBe(root);
  // Pega's own name for the page; a form the view always hides is not drawn and leaves its section empty.
  expect(out.forms.get('DriverDetails')).toBe('Driver details');
  (metadata.config as any).visibility = false;
  const hidden = arrangeRegions([region], root, () => false, false, forms.looks);
  const { container } = render(<>{hidden.placed[field.id]}</>);
  expect(container.querySelector('.cp-form-whole')).toBeEmptyDOMElement();
  expect(hidden.forms.size).toBe(0);
  expect(made).toHaveLength(1);
});

test('arrangeRegions: a field the view always hides is not drawn; a conditional one is left to Pega (live RC-13020)', () => {
  const field = (value: string, visibility?: unknown) => ({ getPConnect: () => ({ getRawMetadata: () => ({ type: 'TextInput', config: { value, ...(visibility === undefined ? {} : { visibility }) } }) }) });
  const region = (name: string, fields: ReturnType<typeof field>[]) => <Pega key={name} getPConnect={() => ({ getRawMetadata: () => ({ type: 'Region', name }), getChildren: () => fields })} />;
  const title = n('input', { text: 'Recipe title', property: 'RecipeTitle' });
  const root = n('column', {}, [title]);
  // Untouched region with a hidden field (Set up's P12 field) and a conditional one; a region the design takes a field from.
  const kids = [
    region('Fields', [field('@P .Visible'), field('@P .RecipeSummary', false), field('@P .Conditional', "@E .Difficulty == 'Advanced'")]),
    region('Other', [field('@P .RecipeTitle'), field('@P .Gone', 'false')]),
    region('Plain', [field('@P .Untouched')]),
  ];
  const { rest } = arrangeRegions(kids, root, () => true);
  render(<>{rest}</>);
  expect(count('Pega field @P .Visible')).toBe(1);
  expect(count('Pega field @P .RecipeSummary')).toBe(0);
  // A condition is Pega's to apply (the SDK hides it by its visibility prop): drawn here, never decided once and kept.
  expect(count('Pega field @P .Conditional')).toBe(1);
  expect(count('Pega field @P .Gone')).toBe(0);
  // Regions without such a field stay Pega's own element.
  expect(screen.getByText('Pega field @P .Untouched').closest('[data-region="Plain"]')).not.toBeNull();
  expect(screen.getByText('Pega field @P .Visible').closest('[data-region="Fields"]')).not.toBeNull();
});

test("arrangeRegions: Pega's own field for a reference (.Recipe) is the designed picker (.Recipe.pyGUID): drawn once, at the designed place", () => {
  const picker = n('reference', { text: 'Recipe', property: 'Recipe.pyGUID', widget: { spec: { property: 'Recipe.pyGUID' } } } as never);
  const root = n('column', {}, [picker]);
  const kids = [pegaRegion('Fields', ['@P .Recipe.pyGUID', '@P .Other'])];
  const { placed, rest } = arrangeRegions(kids, root, () => false);
  expect(placed[picker.id]).toBeDefined();
  render(<>{placed[picker.id]}{rest}</>);
  expect(count('Pega field @P .Recipe.pyGUID')).toBe(1);
  expect(count('Pega field @P .Other')).toBe(1);
});

test("a part the runner cannot write keeps Pega's own field (placed at the designed spot), never dropped", () => {
  const upload = n('fileupload', { text: 'Photo', property: 'RecipePhoto' });
  const root = n('column', {}, [upload]);
  const kids = [pegaRegion('Fields', ['@P .RecipePhoto'])];
  // StudioTemplate's canWrite is false for RUNNER_UNWRITABLE kinds: Pega's field is placed, not left out.
  expect(RUNNER_UNWRITABLE.has('fileupload')).toBe(true);
  expect(RUNNER_UNWRITABLE.has('rating')).toBe(false); // written since R1
  const { placed } = arrangeRegions(kids, root, property => property !== 'RecipePhoto');
  render(<>{placed[upload.id]}</>);
  expect(count('Pega field @P .RecipePhoto')).toBe(1);
});

test('rating, tags and range bound to properties write the case (R1)', () => {
  mockDesign = { preview: preview(n('column', {}, [
    n('rating', { text: 'Rating', property: 'RecipeRating', options: { max: 5 } }),
    n('tags', { text: 'Tags', property: 'TagText', detail: 'Sample' }),
    n('range', { text: 'Heat', property: 'HeatLow', options: { upperProperty: '.HeatHigh' } }),
  ])) };
  const fake = pConnect({ '.RecipeRating': 3, '.TagText': 'Quick\nVegan', '.HeatLow': 20, '.HeatHigh': 80 }, { a: '.RecipeRating', b: '.TagText', c: '.HeatLow', d: '.HeatHigh' });
  render(<StudioTemplate getPConnect={fake.getPConnect} />);
  fake.updates.length = 0;
  expect(screen.getByRole('radio', { name: '3' })).toBeChecked();
  fireEvent.click(screen.getByRole('radio', { name: '5' }));
  const tags = screen.getByRole('textbox', { name: /Tags/ }) as HTMLTextAreaElement;
  expect(tags.value).toBe('Quick\nVegan');
  fireEvent.change(tags, { target: { value: 'Quick\nVegan\nSpicy' } });
  fireEvent.blur(tags);
  expect(fake.updates).toEqual(expect.arrayContaining([['.RecipeRating', 5], ['.TagText', 'Quick\nVegan\nSpicy']]));
  expect(screen.getByText('20 – 80')).toBeInTheDocument(); // both ends read from the case
});

test('a reference picker loads its records from the data page through PCore and writes the key', async () => {
  const calls: unknown[][] = [];
  (window as any).PCore = { getDataPageUtils: () => ({ getDataAsync: async (...args: unknown[]) => { calls.push(args); return { data: [
    { pyGUID: 'G-1', RecipeCollectionName: 'Weeknight dinners' }, { pyGUID: 'G-2', RecipeCollectionName: 'Baking' }, { RecipeCollectionName: 'No key' }] }; } }) };
  expect(await pickRows({ dataPage: 'D_RecipeCollectionList', labelProperty: 'RecipeCollectionName', keyProperty: 'pyGUID', columns: [] }))
    .toEqual([{ label: 'Weeknight dinners', value: 'G-1', extra: [] }, { label: 'Baking', value: 'G-2', extra: [] }]);
  expect(calls[0]).toEqual(['D_RecipeCollectionList', 'app/primary', {}, { pageNumber: 1, pageSize: 100 }, null, { additionalApiParams: { includeTotalCount: true } }]);
  const colors = { primary: '#4f46e5', primaryForeground: '#ffffff', background: '#ffffff', foreground: '#111827', muted: '#f3f4f6', mutedForeground: '#6b7280', border: '#e5e7eb', card: '#ffffff', success: '#16a34a', warning: '#d97706', destructive: '#dc2626' };
  const picker = n('reference', { text: 'Collection', property: 'RecipeCollection.pyGUID', options: { dataPage: 'D_RecipeCollectionList', labelProperty: 'RecipeCollectionName', keyProperty: 'pyGUID' },
    widget: { spec: { kind: 'reference', label: 'Collection', property: 'RecipeCollection.pyGUID', display: 'combobox', choices: [{ label: 'Sample collection', value: 'S-1' }], columns: [] }, colors, radius: 8 } } as never);
  mockTemplates = { Studio_Forms_Pick: preview(n('column', {}, [n('heading', { text: 'Pick' }), picker])) };
  const fake = pConnect({}, { fieldAValue: '.RecipeCollection.pyGUID' });
  const Form = templateComponent('Studio_Forms_Pick');
  render(<Form getPConnect={fake.getPConnect} />);
  const box = screen.getByRole('combobox', { name: /Collection/ });
  await waitFor(() => expect(calls).toHaveLength(2));
  await waitFor(() => expect(screen.queryByRole('status')).toBeNull()); // "Loading…" gone
  fireEvent.focus(box);
  fireEvent.change(box, { target: { value: 'bak' } });
  expect(screen.queryByRole('option', { name: 'Weeknight dinners' })).toBeNull(); // filtered by the typed text
  expect(screen.queryByRole('option', { name: 'Sample collection' })).toBeNull(); // live records, not the samples
  fireEvent.mouseDown(screen.getByRole('option', { name: 'Baking' }));
  fireEvent.blur(box);
  expect(fake.updates).toEqual([['.RecipeCollection.pyGUID', 'G-2']]);
  delete (window as any).PCore;
  mockTemplates = {};
});

/** Pega's list actions as the React SDK's Checkbox group / Multiselect use them, recorded. */
function fakeListPCore(store?: { list: unknown[] }) {
  const calls: unknown[][] = [];
  const created: unknown[] = [];
  const pcore = { createPConnect: (config: unknown) => { created.push(config); return { getPConnect: () => ({
    getConfigProps: (props: Record<string, unknown>) => { props.registered = true; },
    populateAdditionalProps: (props: Record<string, unknown>) => calls.push(['register', props.registered]),
    setReferenceList: (list: string) => calls.push(['setReferenceList', list]),
    getListActions: () => ({
      initDefaultPageInstructions: (list: string, keys: string[]) => calls.push(['init', list, keys]),
      insert: (payload: object, index: number) => { calls.push(['insert', payload, index]); store?.list.splice(index, 0, payload); },
      deleteEntry: (index: number) => { calls.push(['delete', index]); store?.list.splice(index, 1); }
    })
  }) }; } };
  return { calls, created, pcore };
}

test('a list of references is written as Pega page instructions: removed keys deleted last first, added keys inserted as { pyGUID }', () => {
  const { calls, created, pcore } = fakeListPCore();
  const view = { viewName: 'UploadRecipePhotos', getValue: (path: string) => path === '.PairedRecipes' ? [{ pyGUID: 'R-1' }, { pyGUID: 'R-2' }, { pyGUID: 'R-3' }] : undefined, getContextName: () => 'app/primary_1/workarea_1', getPageReference: () => 'caseInfo.content', getActionsApi: () => ({ updateFieldValue: () => undefined }) };
  const started = new Set<string>();
  expect(writeReferenceList(view, 'PairedRecipes', ['R-2', 'R-4', 'R-5'], pcore, started)).toBe(true);
  // A multi-select list with a referenceList under the view's name: Pega registers it in the form's context tree, so its
  // instructions are part of the Submit.
  expect(created[0]).toEqual({ meta: { type: 'Multiselect', config: { selectionMode: 'multi', selectionList: '@P .PairedRecipes', referenceList: '@P .PairedRecipes', selectionKey: '.pyGUID' } }, options: { context: 'app/primary_1/workarea_1', pageReference: 'caseInfo.content', referenceList: '.PairedRecipes', viewName: 'UploadRecipePhotos' } });
  expect(calls).toEqual([
    ['register', true], ['setReferenceList', '.PairedRecipes'], ['init', '.PairedRecipes', []],
    ['delete', 2], ['delete', 0],
    ['insert', { pyGUID: 'R-4' }, 1], ['insert', { pyGUID: 'R-5' }, 2]
  ]);
  calls.length = 0;
  writeReferenceList(view, 'PairedRecipes', ['R-1', 'R-2', 'R-3'], pcore, started);
  expect(calls).toEqual([['register', true], ['setReferenceList', '.PairedRecipes']]); // nothing changed: no instructions, init only once
  expect(writeReferenceList(view, 'PairedRecipes', ['R-1'], {}, started)).toBe(false); // no list actions: caller falls back
  // A list the step's view does not contain has no value at all: Pega would refuse its instructions (400 for the Submit).
  calls.length = 0;
  expect(writeReferenceList({ ...view, getValue: () => undefined }, 'PairedRecipes', ['R-1'], pcore, started)).toBe('not-in-view');
  expect(calls).toEqual([]);
});

test('ticking a checkbox group in a published template writes the list through list actions (no template setting needed)', () => {
  const store = { list: [] as unknown[] };
  const { calls, pcore } = fakeListPCore(store);
  (window as any).PCore = pcore;
  const colors = { primary: '#4f46e5', primaryForeground: '#ffffff', background: '#ffffff', foreground: '#111827', muted: '#f3f4f6', mutedForeground: '#6b7280', border: '#e5e7eb', card: '#ffffff', success: '#16a34a', warning: '#d97706', destructive: '#dc2626' };
  const group = n('checkboxgroup', { text: 'Paired recipes', property: 'PairedRecipes',
    widget: { spec: { kind: 'checkboxgroup', label: 'Paired recipes', property: 'PairedRecipes', choices: [{ label: 'Lemon cake', value: 'R-1' }, { label: 'Thai curry', value: 'R-2' }] }, colors, radius: 8 } } as never);
  const root = n('column', {}, [n('input', { text: 'Recipe title', property: 'RecipeTitle' }), group]);
  expect(listProperties(root)).toEqual(new Set(['PairedRecipes']));
  mockTemplates = { Studio_Forms_Paired: preview(root) };
  const fake = pConnect({ '.PairedRecipes': store.list }, { fieldAValue: '.RecipeTitle' });
  const Form = templateComponent('Studio_Forms_Paired');
  render(<Form getPConnect={fake.getPConnect} />);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Lemon cake' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Thai curry' }));
  expect(calls.filter(call => call[0] !== 'setReferenceList' && call[0] !== 'register')).toEqual([['init', '.PairedRecipes', []], ['insert', { pyGUID: 'R-1' }, 0], ['insert', { pyGUID: 'R-2' }, 1]]);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Lemon cake' })); // untick: its entry is deleted
  expect(calls[calls.length - 1]).toEqual(['delete', 0]);
  expect(store.list).toEqual([{ pyGUID: 'R-2' }]);
  expect(fake.updates.filter(([path]) => path === '.PairedRecipes')).toEqual([]); // never put in content
  delete (window as any).PCore;
  mockTemplates = {};
});

test('selected items bound to a list count as a list of references, under their record key property', () => {
  const chips = n('selecteditems', { data: { spec: { kind: 'selecteditems', title: '', caption: '', fields: ['RecipeName'], labels: [], limit: 10, aggregate: 'count', chartType: 'bar', list: { property: 'PairedRecipes', keyField: 'RecipeID' } }, dataPage: 'D_RecipeList', parameters: '' } } as never);
  expect(listProperties(n('column', {}, [chips]))).toEqual(new Set(['PairedRecipes']));
  expect(selectedLists(n('column', {}, [chips]))).toEqual([['PairedRecipes', 'RecipeID']]);
  expect(selectedLists(n('column', {}, [n('selecteditems')]))).toEqual([]);
});

test('a list the step\'s view does not contain is not sent (Pega would refuse the whole Submit): a note says how to save it', () => {
  const { calls, pcore } = fakeListPCore();
  (window as any).PCore = pcore;
  const colors = { primary: '#4f46e5', primaryForeground: '#ffffff', background: '#ffffff', foreground: '#111827', muted: '#f3f4f6', mutedForeground: '#6b7280', border: '#e5e7eb', card: '#ffffff', success: '#16a34a', warning: '#d97706', destructive: '#dc2626' };
  const group = n('checkboxgroup', { text: 'Paired recipes', property: 'PairedRecipes',
    widget: { spec: { kind: 'checkboxgroup', label: 'Paired recipes', property: 'PairedRecipes', choices: [{ label: 'Lemon cake', value: 'R-1' }] }, colors, radius: 8 } } as never);
  mockTemplates = { Studio_Forms_NotInView: preview(n('column', {}, [n('input', { text: 'Recipe title', property: 'RecipeTitle' }), group])) };
  const fake = pConnect({}, { fieldAValue: '.RecipeTitle' }); // .PairedRecipes is not in the step's data at all
  const Form = templateComponent('Studio_Forms_NotInView');
  render(<Form getPConnect={fake.getPConnect} />);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Lemon cake' }));
  expect(calls).toEqual([]);
  expect(screen.getByRole('status').textContent).toMatch(/\.PairedRecipes: not part of this step's view in Pega/);
  expect(fake.updates.filter(([path]) => path === '.PairedRecipes')).toEqual([]);
  delete (window as any).PCore;
  mockTemplates = {};
});

test('rules follow values Pega changes after the view opened (store subscription, R6)', () => {
  const listeners = new Set<() => void>();
  (window as any).PCore = { getStore: () => ({ subscribe: (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); } }) };
  const shownWhenRejected = preview(n('column', {}, [
    n('heading', { text: 'Why was it rejected?', rules: { visible: { match: 'all', when: [{ property: 'Decision', op: 'is', value: 'Rejected' }] } } }),
    n('input', { text: 'Recipe title', property: 'RecipeTitle' }),
  ]));
  mockDesign = { preview: shownWhenRejected };
  const values: Record<string, unknown> = { '.RecipeTitle': 'Soup', '.Decision': 'Approved' };
  render(<StudioTemplate getPConnect={pConnect(values, { fieldAValue: '.RecipeTitle' }).getPConnect} />);
  expect(screen.queryByRole('heading', { name: 'Why was it rejected?' })).toBeNull();
  // Pega changes .Decision (its own field elsewhere, or a refresh): the rule follows.
  act(() => { values['.Decision'] = 'Rejected'; listeners.forEach(listener => listener()); });
  expect(screen.getByRole('heading', { name: 'Why was it rejected?' })).toBeInTheDocument();
  delete (window as any).PCore;
});

test('a drawn field shows a value Pega changes after the view opened, and keeps what the user typed (R6)', () => {
  const listeners = new Set<() => void>();
  (window as any).PCore = { getStore: () => ({ subscribe: (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); } }) };
  mockDesign = { preview: preview(n('column', {}, [n('input', { text: 'Recipe title', property: 'RecipeTitle' })])) };
  const values: Record<string, unknown> = { '.RecipeTitle': 'Soup' };
  render(<StudioTemplate getPConnect={pConnect(values, { fieldAValue: '.RecipeTitle' }).getPConnect} />);
  const field = screen.getByLabelText('Recipe title') as HTMLInputElement;
  expect(field.value).toBe('Soup');
  // Pega changes the value (a refresh, a data transform, its own field elsewhere): the drawn field follows.
  act(() => { values['.RecipeTitle'] = 'Stew'; listeners.forEach(listener => listener()); });
  expect(field.value).toBe('Stew');
  // The user types; the store reporting an unrelated change does not undo the typing.
  fireEvent.change(field, { target: { value: 'Stew with beans' } });
  act(() => { values['.Other'] = 'x'; listeners.forEach(listener => listener()); });
  expect(field.value).toBe('Stew with beans');
  delete (window as any).PCore;
});

test('required and value checks of drawn fields block Pega\'s Submit; a field Pega holds is left to Pega (R4)', () => {
  const validators = new Map<string, () => string | null>();
  const nodes: [string, string][] = [];
  const held = new Set(['/caseInfo/content.Servings']);
  (window as any).PCore = {
    getContextTreeManager: () => ({
      addFieldNode: (_context: string, _page: string, _parent: string, field: string, _value: unknown, meta: { componentName: string }) => nodes.push([field, meta.componentName]),
      removeFieldNode: (_context: string, _page: string, _parent: string, field: string) => { const at = nodes.findIndex(([name]) => name === field); if (at >= 0) nodes.splice(at, 1); },
      isFieldExists: (_context: string, path: string) => held.has(path),
    }),
    getFormUtils: () => ({ setCustomValidator: (type: string, run: () => string | null) => validators.set(type, run) }),
  };
  mockDesign = { preview: preview(n('column', {}, [
    n('input', { text: 'Recipe title', property: 'RecipeTitle', required: true }),
    n('input', { text: 'Servings', property: 'Servings', required: true }),
    n('input', { text: 'Summary', property: 'RecipeSummary', rules: { check: { minLength: 5, message: 'At least 5 characters.' } } }),
    n('input', { text: 'Notes', property: 'Notes' }),
  ])) };
  const values: Record<string, unknown> = { '.RecipeTitle': '', '.RecipeSummary': 'abc' };
  const base = pConnect(values, { a: '.RecipeTitle', b: '.Servings', c: '.RecipeSummary', d: '.Notes' }).getPConnect;
  const getPConnect = () => ({ ...base(), getContextName: () => 'app/primary_1/workarea_1', getPageReference: () => '/caseInfo/content' });
  const { unmount } = render(<StudioTemplate getPConnect={getPConnect as never} />);
  // Servings is Pega's own field in the tree: not registered again; Notes has no check.
  expect(nodes.map(([field]) => field)).toEqual(['.RecipeTitle', '.RecipeSummary']);
  const run = (field: string) => validators.get(nodes.find(([name]) => name === field)![1])!();
  expect(screen.queryByText('Recipe title is required.')).toBeNull();
  act(() => { expect(run('.RecipeTitle')).toBe('Recipe title is required.'); });
  expect(run('.RecipeSummary')).toBe('At least 5 characters.');
  // A refused Submit shows the problem under every drawn field, also the untouched ones.
  expect(screen.getByText('Recipe title is required.')).toBeInTheDocument();
  // A value still being typed counts.
  fireEvent.change(screen.getByRole('textbox', { name: /Recipe title/ }), { target: { value: 'Soup' } });
  expect(run('.RecipeTitle')).toBeNull();
  unmount();
  expect(nodes).toEqual([]); // removed with the view
  delete (window as any).PCore;
});

test('a value check on a field Pega holds goes to Pega\'s message manager (blocks Submit) and shows under the field (R4)', () => {
  const messages = new Map<string, string>();
  (window as any).PCore = {
    getContextTreeManager: () => ({ addFieldNode: () => undefined, removeFieldNode: () => undefined, isFieldExists: (_context: string, path: string) => path === '/caseInfo/content.CuisineType' }),
    getFormUtils: () => ({ setCustomValidator: () => undefined }),
    getMessageManager: () => ({
      addMessages: ({ messages: list, property }: { messages: { message: string }[]; property: string }) => messages.set(property, list[0].message),
      clearMessages: ({ property }: { property: string }) => messages.delete(property),
    }),
  };
  mockDesign = { preview: preview(n('column', {}, [
    n('input', { text: 'Cuisine', property: 'CuisineType', rules: { check: { minLength: 4, message: 'At least 4 characters.' } } }),
  ])) };
  const values: Record<string, unknown> = { '.CuisineType': 'Thai' };
  const base = pConnect(values, { a: '.CuisineType' }).getPConnect;
  const getPConnect = () => ({ ...base(), getContextName: () => 'app/primary_1/workarea_2', getPageReference: () => '/caseInfo/content' });
  const { rerender, unmount } = render(<StudioTemplate getPConnect={getPConnect as never} />);
  expect(messages.size).toBe(0); // 'Thai' passes
  values['.CuisineType'] = 'Ab';
  rerender(<StudioTemplate getPConnect={getPConnect as never} />);
  expect(messages.get('.CuisineType')).toBe('At least 4 characters.');
  expect(screen.getByText('At least 4 characters.')).toBeInTheDocument();
  values['.CuisineType'] = '';
  rerender(<StudioTemplate getPConnect={getPConnect as never} />);
  expect(messages.size).toBe(0); // empty: Pega's own Required decides, nothing blocks unseen
  values['.CuisineType'] = 'Ab';
  rerender(<StudioTemplate getPConnect={getPConnect as never} />);
  unmount();
  expect(messages.size).toBe(0); // cleared with the view
  delete (window as any).PCore;
});

test('a click without blur puts a held field\'s value check in Pega\'s message manager before Pega\'s Submit handler runs (item 8)', () => {
  const messages = new Map<string, string>();
  (window as any).PCore = {
    getContextTreeManager: () => ({ addFieldNode: () => undefined, removeFieldNode: () => undefined, isFieldExists: (_context: string, path: string) => path === '/caseInfo/content.CuisineType' }),
    getFormUtils: () => ({ setCustomValidator: () => undefined }),
    getMessageManager: () => ({
      addMessages: ({ messages: list, property }: { messages: { message: string }[]; property: string }) => messages.set(property, list[0].message),
      clearMessages: ({ property }: { property: string }) => messages.delete(property),
    }),
  };
  mockDesign = { preview: preview(n('column', {}, [
    n('input', { text: 'Cuisine', property: 'CuisineType', rules: { check: { minLength: 4, message: 'At least 4 characters.' } } }),
  ])) };
  const values: Record<string, unknown> = { '.CuisineType': 'Thai' };
  const base = pConnect(values, { a: '.CuisineType' }).getPConnect;
  // Pega's store takes the written value at once (updateFieldValue), the view re-renders only later.
  const getPConnect = () => ({ ...base(), getContextName: () => 'app/primary_1/workarea_3', getPageReference: () => '/caseInfo/content',
    getActionsApi: () => ({ updateFieldValue: (path: string, value: unknown) => { values[path] = value; }, triggerFieldChange: () => undefined }) });
  const { unmount } = render(<StudioTemplate getPConnect={getPConnect as never} />);
  fireEvent.change(screen.getByRole('textbox', { name: /Cuisine/ }), { target: { value: 'Ab' } });
  // What Pega's Submit handler sees, on the same click (bubble phase, after the template's capture listener).
  let seen: string | undefined;
  const submit = () => { seen = messages.get('.CuisineType'); };
  document.body.addEventListener('click', submit);
  document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  document.body.removeEventListener('click', submit);
  expect(values['.CuisineType']).toBe('Ab');
  expect(seen).toBe('At least 4 characters.');
  unmount();
  delete (window as any).PCore;
});

test('{.Property} in a snapshot part and in a "When clicked" target shows the case value, escaped (R12)', () => {
  const snapshot = n('custom', { name: 'My part', html: '<p>Recipe: {.RecipeTitle}</p><p>{.Missing}</p>' });
  const avatar = n('avatar', { text: 'Chef', options: { target: 'case:{.OtherCase}' } });
  mockTemplates = { Studio_Forms_Snap: { ...preview(n('column', {}, [n('input', { text: 'Recipe title', property: 'RecipeTitle' }), snapshot, avatar])), css: '.x{}' } };
  const fake = pConnect({ '.RecipeTitle': 'Pho <b>&</b>', '.OtherCase': 'RC-9' }, { fieldAValue: '.RecipeTitle' });
  const Form = templateComponent('Studio_Forms_Snap');
  render(<Form getPConnect={fake.getPConnect} />);
  const frame = document.querySelector(`[data-node-id="${snapshot.id}"] iframe`) as HTMLIFrameElement;
  expect(frame.getAttribute('srcdoc')).toContain('<p>Recipe: Pho &#60;b&#62;&#38;&#60;/b&#62;</p><p></p>');
  expect(document.querySelector(`[data-node-id="${avatar.id}"]`)?.getAttribute('data-click')).toBe('case:RC-9');
  mockTemplates = {};
});

test('a review (read-only) view keeps the whole design: headings, case widgets, buttons, conversation answers (R13)', async () => {
  const restCalls: string[] = [];
  (window as any).PCore = {
    getConstants: () => ({ CASE_INFO: { CASE_INFO_ID: 'caseInfo.ID' }, PUB_SUB_EVENTS: {} }),
    getRestClient: () => ({ invokeCustomRestApi: async (path: string) => { restCalls.push(path); return { data: { data: { caseInfo: { ID: 'W RC-1', businessID: 'RC-1', name: 'Lemon cake', status: 'Open', content: {} } } } }; } }),
  };
  const colors = { primary: '#4f46e5', primaryForeground: '#ffffff', background: '#ffffff', foreground: '#111827', muted: '#f3f4f6', mutedForeground: '#6b7280', border: '#e5e7eb', card: '#ffffff', success: '#16a34a', warning: '#d97706', destructive: '#dc2626' };
  const chat = n('conversation', { chat: { fields: [{ id: 'q1', property: 'Cuisine', label: 'Cuisine', type: 'text', required: false, options: [] }], intro: 'Hi', assistant: 'Chef', summary: true, radius: 8, colors: { primary: '#4f46e5', surface: '#ffffff', text: '#111827', muted: '#6b7280', border: '#e5e7eb', userBubble: '#4f46e5', userText: '#ffffff' } } } as never, [n('input', { text: 'Cuisine', property: 'Cuisine' })]);
  const group = n('checkboxgroup', { text: 'Paired recipes', property: 'PairedRecipes', widget: { spec: { kind: 'checkboxgroup', label: 'Paired recipes', property: 'PairedRecipes', choices: [{ label: 'Lemon cake', value: 'R-1' }] }, colors, radius: 8 } } as never);
  mockTemplates = { Studio_Details_Review: preview(n('column', {}, [
    n('heading', { text: 'Check {.RecipeTitle}' }),
    n('input', { text: 'Recipe title', property: 'RecipeTitle' }),
    n('switch', { text: 'Oven', property: 'Oven' }),
    n('casesummary', { text: 'Sample | S-1', detail: '' }),
    n('button', { text: 'Edit details', detail: 'action:pyUpdateCaseDetails' }),
    chat, group,
    n('region', { name: 'Region A' }),
  ])) };
  const fake = pConnect({ '.RecipeTitle': 'Pho', '.Oven': true, '.Cuisine': 'Thai', '.PairedRecipes': [{ pyGUID: 'R-1' }], 'caseInfo.ID': 'W RC-1' }, { fieldAValue: '.RecipeTitle' });
  const Review = templateComponent('Studio_Details_Review');
  render(<Review getPConnect={fake.getPConnect}><p>Pega region content</p></Review>);
  expect(screen.getByRole('heading', { name: 'Check Pho' })).toBeInTheDocument();
  expect(screen.getByText('Pho')).toBeInTheDocument();
  expect(screen.getByText('Yes')).toBeInTheDocument();
  expect(screen.getByText('Thai')).toBeInTheDocument(); // the conversation's answer as a line, not a chat
  expect(screen.getByRole('button', { name: 'Edit details' })).toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: 'Lemon cake' })).toBeDisabled(); // shown as chosen, not editable
  expect(screen.getByRole('checkbox', { name: 'Lemon cake' })).toBeChecked();
  expect(screen.getByText('Pega region content')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByText('Lemon cake', { selector: 'h2' })).toBeInTheDocument()); // the case widget, live
  expect(document.querySelectorAll('input:not([type="checkbox"]), textarea, select')).toHaveLength(0);
  expect(fake.updates).toEqual([]);
  delete (window as any).PCore;
  mockTemplates = {};
});

test('a template whose design has not reached the runner draws the run design only when it is that design (R14)', () => {
  // `design` is "Recipe capture form" with RecipeTitle, Servings, CookingDetails.CookingTime, Elsewhere, DifficultyLevel.
  const run = { preview: design };
  expect(previewFor(run, new Set(['RecipeTitle', 'Servings']))).toBe(design); // every bound property is drawn
  expect(previewFor(run, new Set(['RecipeTitle', 'ApprovalNote']))).toBeNull(); // one overlap is not enough
  expect(previewFor(run, new Set())).toBeNull(); // binds nothing (Pega fields mode): another design
  expect(previewFor(run, new Set(), 'Studio_Forms_RecipeCaptureForm')).toBe(design); // its default published name
  expect(previewFor(run, new Set(), 'Studio_Forms_ApproveRecipe')).toBeNull();
  // In the runner: the other step's template shows the note, not the open design's fields.
  mockDesign = run;
  const fake = pConnect({ '.RecipeTitle': 'Pho', '.ApprovalNote': '' }, { a: '.RecipeTitle', b: '.ApprovalNote' });
  const Approve = templateComponent('Studio_Forms_ApproveRecipe');
  render(<Approve getPConnect={fake.getPConnect}><p>Region content</p></Approve>);
  expect(screen.getByRole('status')).toHaveTextContent(/has not reached this runner/);
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(fake.updates).toEqual([]);
  mockDesign = null;
});

test('a value still buffered is written before Pega\'s Next / Submit click runs, without a blur first (R15)', () => {
  mockTemplates = { Studio_Forms_Flush: preview(n('column', {}, [n('input', { text: 'Recipe title', property: 'RecipeTitle' })])) };
  const fake = pConnect({ '.RecipeTitle': '' }, { fieldAValue: '.RecipeTitle' });
  const Form = templateComponent('Studio_Forms_Flush');
  const seen: unknown[][] = [];
  // Pega's own button, outside the template: its click handler reads what has been written by then.
  const next = () => { seen.push([...fake.updates]); };
  render(<><Form getPConnect={fake.getPConnect} /><button type='button' onClick={next}>Next</button></>);
  fireEvent.change(screen.getByRole('textbox', { name: /Recipe title/ }), { target: { value: 'Pho' } });
  expect(fake.updates).toEqual([]); // buffered while typing, no blur yet
  act(() => { screen.getByRole('button', { name: 'Next' }).click(); }); // a script's click: no pointer, no blur
  expect(seen).toEqual([[['.RecipeTitle', 'Pho']]]);
  mockTemplates = {};
});

test('pickers and choice fields load with the field\'s parameters (case values), the template\'s settings, every page (R16)', async () => {
  const calls: unknown[][] = [];
  (window as any).PCore = { getDataPageUtils: () => ({ getDataAsync: async (...args: unknown[]) => {
    calls.push(args);
    const { pageNumber } = args[3] as { pageNumber: number };
    const all = Array.from({ length: 150 }, (_, index) => ({ Code: `C-${index + 1}`, Name: `Cuisine ${index + 1}` }));
    return { data: all.slice((pageNumber - 1) * 100, pageNumber * 100), totalCount: 150, hasMoreResults: false };
  } }), getStore: () => ({ subscribe: () => () => undefined }) };
  const select = n('select', { text: 'Cuisine', property: 'Cuisine', options: { dataPageName: 'D_Cuisines', keyProperty: 'Code', labelProperty: 'Name', dataPageParameters: '{"region":"@P .Region","active":"Y"}' } });
  mockTemplates = { Studio_Forms_Choose: preview(n('column', {}, [n('heading', { text: 'Choose' }), select])) };
  const values: Record<string, unknown> = { '.Cuisine': '', '.Region': 'Asia' };
  const base = pConnect(values, { fieldAValue: '.Cuisine' }).getPConnect;
  const getPConnect = () => ({ ...base(), getContextName: () => 'app/primary_2/workarea_1' });
  const Form = templateComponent('Studio_Forms_Choose');
  render(<Form getPConnect={getPConnect as never} />);
  await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(151)); // "Select…" + 150 records over two pages
  expect(calls.map(args => [args[0], args[1], args[2], (args[3] as { pageNumber: number }).pageNumber])).toEqual([
    ['D_Cuisines', 'app/primary_2/workarea_1', { region: 'Asia', active: 'Y' }, 1],
    ['D_Cuisines', 'app/primary_2/workarea_1', { region: 'Asia', active: 'Y' }, 2],
  ]);
  // App Studio's settings for the published field win over the design's (the template's field reads them). The prefix
  // is the studio's own (pega-components.ts nodeHash gives these for 'node-abc-1' and 't1').
  expect([nodeHash('node-abc-1'), nodeHash('t1')]).toEqual(['99881898f4d97ed2', '08c7ff07b56a5e16']);
  calls.length = 0;
  const prefix = `field${nodeHash(select.id)}`;
  expect(await pickRows({ dataPage: 'D_Cuisines', keyProperty: 'Code', labelProperty: 'Name', columns: [], nodeId: select.id, parameters: '{"region":"@P .Region"}' },
    () => ({ ...getPConnect(), getConfigProps: () => ({ [`${prefix}DataPageName`]: 'D_OtherCuisines', [`${prefix}DataPageParameters`]: '{"region":"Europe"}' }) }))).toHaveLength(150);
  expect(calls[0].slice(0, 3)).toEqual(['D_OtherCuisines', 'app/primary_2/workarea_1', { region: 'Europe' }]);
  // A parameter the case has no value for yet: no request, the field says what it waits for.
  await expect(pickRows({ dataPage: 'D_Cuisines', keyProperty: 'Code', labelProperty: 'Name', columns: [], parameters: '{"region":"@P .Missing"}' }, getPConnect)).rejects.toThrow('Waiting for .Missing on the case.');
  delete (window as any).PCore;
  mockTemplates = {};
});

test('a field whose property the step\'s view does not reference is not sent: Pega would refuse the whole Submit (R17)', () => {
  const title = n('input', { text: 'Recipe title', property: 'RecipeTitle' });
  const notes = n('input', { text: 'Notes', property: 'Notes' });
  mockTemplates = { Studio_Forms_Scalars: preview(n('column', {}, [n('heading', { text: 'Scalars' }), title, notes])) };
  // Pega fields mode: the template binds nothing; .Notes is not in the step's data at all (not in the view).
  const fake = pConnect({ '.RecipeTitle': '' }, {});
  const Form = templateComponent('Studio_Forms_Scalars');
  render(<Form getPConnect={fake.getPConnect} />);
  const box = (name: RegExp) => screen.getByRole('textbox', { name });
  fireEvent.change(box(/Recipe title/), { target: { value: 'Pho' } });
  fireEvent.blur(box(/Recipe title/));
  fireEvent.change(box(/Notes/), { target: { value: 'Spicy' } });
  fireEvent.blur(box(/Notes/));
  expect(fake.updates).toEqual([['.RecipeTitle', 'Pho']]);
  expect(screen.getByRole('status').textContent).toMatch(/\.Notes: not part of this step's view in Pega, so Pega would refuse the whole Submit with it/);
  mockTemplates = {};
});

test('a part the template does not bind (an empty region meant for Pega\'s own field) says its value is not sent (live RC-14010)', () => {
  const title = n('input', { text: 'Recipe title', property: 'RecipeTitle' });
  const description = n('input', { text: 'Description', property: 'pyDescription' });
  mockTemplates = { Studio_Forms_Unbound: preview(n('column', {}, [title, description])) };
  // App Studio bound only the title; pyDescription has no template setting (its part was a region for Pega's field).
  const fake = pConnect({ '.RecipeTitle': '' }, { titleValue: '.RecipeTitle' });
  const Form = templateComponent('Studio_Forms_Unbound');
  render(<Form getPConnect={fake.getPConnect} />);
  const box = (name: RegExp) => screen.getByRole('textbox', { name });
  fireEvent.change(box(/Description/), { target: { value: 'QA' } });
  fireEvent.blur(box(/Description/));
  expect(fake.updates).toEqual([]);
  expect(screen.getByRole('status').textContent).toMatch(/\.pyDescription: not part of this step's view in Pega/);
  mockTemplates = {};
});

test('a drawn field its condition hides goes back to the value the step opened with, like Pega\'s own fields (probe 8)', () => {
  const listeners = new Set<() => void>();
  const cleared: unknown[] = [];
  (window as any).PCore = { getStore: () => ({ subscribe: (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); } }), getMessageManager: () => ({ clearMessages: (target: unknown) => cleared.push(target) }) };
  mockDesign = { preview: preview(n('column', {}, [
    n('input', { text: 'Decision', property: 'Decision' }),
    n('input', { text: 'Reason', property: 'Reason', rules: { visible: { match: 'all', when: [{ property: 'Decision', op: 'is', value: 'Reject' }] } } }),
  ])) };
  const values: Record<string, unknown> = { '.Decision': 'Reject', '.Reason': '' };
  const fake = pConnect(values, { a: '.Decision', b: '.Reason' });
  const getPConnect = () => ({ ...fake.getPConnect(), getActionsApi: () => ({ updateFieldValue: (path: string, value: unknown) => { fake.updates.push([path, value]); values[path] = value; }, triggerFieldChange: () => undefined }) });
  render(<StudioTemplate getPConnect={getPConnect as never} />);
  const reason = screen.getByRole('textbox', { name: /Reason/ });
  fireEvent.change(reason, { target: { value: 'Too salty' } });
  fireEvent.blur(reason);
  expect(values['.Reason']).toBe('Too salty');
  fake.updates.length = 0;
  // The user goes back up and approves: Reason is hidden and its typed value is dropped.
  act(() => { values['.Decision'] = 'Approve'; listeners.forEach(listener => listener()); });
  expect(screen.queryByRole('textbox', { name: /Reason/ })).toBeNull();
  expect(fake.updates).toEqual([['.Reason', '']]);
  // …and a message from an earlier Submit goes with it (live RC-14010).
  expect(cleared).toContainEqual(expect.objectContaining({ type: 'error', property: '.Reason' }));
  delete (window as any).PCore;
});

test('review fixes: a required field in a hidden card is not checked; own check nodes are never taken for Pega\'s (R4)', () => {
  const validators = new Map<string, () => string | null>();
  const tree = new Map<string, string>();
  (window as any).PCore = {
    getContextTreeManager: () => ({
      addFieldNode: (_context: string, page: string, _parent: string, field: string, _value: unknown, meta: { componentName: string }) => tree.set(page + field, meta.componentName),
      removeFieldNode: (_context: string, page: string, _parent: string, field: string) => tree.delete(page + field),
      isFieldExists: (_context: string, path: string) => tree.has(path), // reflects addFieldNode, as Pega's does
    }),
    getFormUtils: () => ({ setCustomValidator: (type: string, run: () => string | null) => validators.set(type, run) }),
  };
  const design = (emailRequired: boolean) => preview(n('column', {}, [
    n('input', { text: 'Title', property: 'Title', required: true }),
    n('input', { text: 'Email', property: 'Email', required: emailRequired }),
    n('card', { rules: { visible: { match: 'all', when: [{ property: 'Decision', op: 'is', value: 'Reject' }] } } }, [n('input', { text: 'Reason', property: 'Reason', required: true })]),
  ]));
  mockDesign = { preview: design(false) };
  const values: Record<string, unknown> = { '.Decision': 'Approve' };
  const base = pConnect(values, { a: '.Title', b: '.Email', c: '.Reason' }).getPConnect;
  const getPConnect = () => ({ ...base(), getContextName: () => 'app/primary_1/workarea_1', getPageReference: () => '/caseInfo/content' });
  const run = (field: string) => validators.get(tree.get(`/caseInfo/content.${field}`)!)!();
  const { rerender } = render(<StudioTemplate getPConnect={getPConnect as never} />);
  act(() => { expect(run('Reason')).toBeNull(); }); // inside the hidden card: never blocks Submit
  act(() => { expect(run('Title')).toBe('Title is required.'); });
  // The checked set changes (Email becomes required): Title keeps its own node and check.
  mockDesign = { preview: design(true) };
  rerender(<StudioTemplate getPConnect={getPConnect as never} />);
  expect(tree.has('/caseInfo/content.Title')).toBe(true);
  act(() => { expect(run('Title')).toBe('Title is required.'); });
  expect(tree.has('/caseInfo/content.Email')).toBe(true);
  delete (window as any).PCore;
});

test('review fixes: two parts on one property — one hidden, one shown — keep the typed value (probe 8 rule)', () => {
  const root = n('column', {}, [
    n('input', { text: 'Notes', property: 'Notes' }),
    n('card', { rules: { visible: { match: 'all', when: [{ property: 'Decision', op: 'is', value: 'Reject' }] } } }, [n('textarea', { text: 'Notes again', property: 'Notes' }), n('input', { text: 'Reason', property: 'Reason' })]),
  ]);
  const get = (property: string) => ({ Decision: 'Approve' } as Record<string, unknown>)[property];
  const { hiddenFields } = jest.requireActual('./StudioTemplate');
  expect(hiddenFields(root, get)).toEqual(['Reason']);
});

// Audit P9: conversation questions get the same Submit check as drawn fields (one node per property; one Pega holds is
// left to Pega); a hidden question is not checked; value checks show in the conversation.
test('conversation questions block Pega\'s Submit like drawn fields; hidden ones are not checked (P9)', () => {
  const validators = new Map<string, () => string | null>();
  const nodes: [string, string][] = [];
  const held = new Set(['/caseInfo/content.CuisineType']);
  (window as any).PCore = {
    getContextTreeManager: () => ({
      addFieldNode: (_context: string, _page: string, _parent: string, field: string, _value: unknown, meta: { componentName: string }) => nodes.push([field, meta.componentName]),
      removeFieldNode: (_context: string, _page: string, _parent: string, field: string) => { const at = nodes.findIndex(([name]) => name === field); if (at >= 0) nodes.splice(at, 1); },
      isFieldExists: (_context: string, path: string) => held.has(path),
    }),
    getFormUtils: () => ({ setCustomValidator: (type: string, run: () => string | null) => validators.set(type, run) }),
  };
  const chatColors = { primary: '#4f46e5', primaryForeground: '#ffffff', background: '#ffffff', foreground: '#111827', muted: '#f3f4f6', mutedForeground: '#6b7280', border: '#e5e7eb', card: '#ffffff', destructive: '#dc2626' };
  const hide = { visible: { match: 'all' as const, when: [{ property: 'Archived', op: 'unchecked' as const }] } };
  const title = n('input', { id: 'q1', text: 'Recipe title', property: 'RecipeTitle', required: true, rules: { check: { minLength: 3, message: 'At least 3 characters.' } } as never });
  const cuisine = n('select', { id: 'q2', text: 'Cuisine', property: 'CuisineType', required: true });
  const notes = n('input', { id: 'q3', text: 'Notes', property: 'Notes', required: true, rules: hide as never });
  const chat = n('conversation', { chat: { fields: [
    { id: 'q1', property: 'RecipeTitle', label: 'Recipe title', type: 'text', required: true, options: [] },
    { id: 'q2', property: 'CuisineType', label: 'Cuisine', type: 'choice', required: true, options: ['Italian'] },
    { id: 'q3', property: 'Notes', label: 'Notes', type: 'text', required: true, options: [] },
  ], intro: '', assistant: 'Assistant', summary: true, radius: 10, colors: chatColors } } as never, [title, cuisine, notes]);
  mockDesign = { preview: preview(n('column', {}, [chat])) };
  const values: Record<string, unknown> = { '.RecipeTitle': '', '.Archived': true };
  const base = pConnect(values, { a: '.RecipeTitle', b: '.CuisineType', c: '.Notes' }).getPConnect;
  const getPConnect = () => ({ ...base(), getContextName: () => 'app/primary_1/workarea_3', getPageReference: () => '/caseInfo/content' });
  const { unmount } = render(<StudioTemplate getPConnect={getPConnect as never} />);
  // Cuisine is Pega's own field in the tree: left to Pega.
  expect(nodes.map(([field]) => field)).toEqual(['.RecipeTitle', '.Notes']);
  const run = (field: string) => validators.get(nodes.find(([name]) => name === field)![1])!();
  act(() => { expect(run('.RecipeTitle')).toBe('Recipe title is required.'); });
  // Notes is hidden (Archived is ticked): not checked.
  expect(run('.Notes')).toBeNull();
  // The value check shows in the conversation when the answer is given.
  fireEvent.change(screen.getByRole('textbox', { name: /Recipe title/ }), { target: { value: 'Ab' } });
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByRole('alert').textContent).toBe('At least 3 characters.');
  unmount();
  expect(nodes).toEqual([]);
  delete (window as any).PCore;
});

test('a read-only display makes Pega\'s regions read-only, with or without its design (found live 2026-11-27)', () => {
  const inherited: [string, unknown][] = [];
  const region = <Pega key='Fields' getPConnect={() => ({ getRawMetadata: () => ({ type: 'Region', name: 'Fields' }), getChildren: () => [pegaField('@P .ValidationNotes')], setInheritedProp: (name: string, value: unknown) => inherited.push([name, value]) })} />;
  const Review = templateComponent('Studio_Details_NotSent');
  const fake = pConnect({}, {});
  render(<Review getPConnect={fake.getPConnect}>{region}</Review>);
  expect(inherited).toEqual(expect.arrayContaining([['readOnly', true], ['displayMode', 'DISPLAY_ONLY']]));
  expect(document.querySelector('[data-studio-readonly="on"]')).not.toBeNull();
  // With its design too (RC-13025: Pega's Fields region was drawn editable beside the read-only design).
  inherited.length = 0;
  mockTemplates = { Studio_Details_Sent: preview(n('column', {}, [n('heading', { text: 'Review' }), n('input', { text: 'Notes', property: 'Notes' })])) };
  const Sent = templateComponent('Studio_Details_Sent');
  render(<Sent getPConnect={fake.getPConnect}>{region}</Sent>);
  expect(inherited).toEqual(expect.arrayContaining([['readOnly', true], ['displayMode', 'DISPLAY_ONLY']]));
  mockTemplates = {};
});

test('a field with a When rule follows the result Pega sent with the step; one Pega did not send is not applied (live 26.1.1)', () => {
  let summary: Record<string, boolean> = { IsAdvanced: false };
  const listeners = new Set<() => void>();
  (window as any).PCore = { getStore: () => ({ getState: () => ({ data: { 'app/primary_1/workarea_9': { context_data: { caseInfo: { content: { summary_of_when_conditions__: summary } } } } } }), subscribe: (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); } }) };
  mockDesign = { preview: preview(n('column', {}, [
    n('input', { text: 'Notes', property: 'Notes', rules: { pega: { visible: '@W IsAdvanced' } } }),
    n('input', { text: 'Other', property: 'Other', rules: { pega: { visible: '@W NotSent' } } }),
  ])) };
  const base = pConnect({ '.Notes': '', '.Other': '' }, { a: '.Notes', b: '.Other' }).getPConnect;
  const getPConnect = () => ({ ...base(), getContextName: () => 'app/primary_1/workarea_9', getPageReference: () => 'caseInfo.content' });
  render(<StudioTemplate getPConnect={getPConnect as never} />);
  expect(screen.queryByRole('textbox', { name: /Notes/ })).toBeNull(); // Pega: IsAdvanced is false
  expect(screen.getByRole('textbox', { name: /Other/ })).toBeInTheDocument(); // not sent: not decided here
  act(() => { summary = { IsAdvanced: true }; listeners.forEach(listener => listener()); });
  expect(screen.getByRole('textbox', { name: /Notes/ })).toBeInTheDocument();
  delete (window as any).PCore;
});

test('a classification marking bound to a property only reads it: Pega\'s own field for that property stays (live 2026-11-30, RC-17005)', () => {
  const marking = n('classification', { text: 'Marking', detail: 'Marked text', property: 'Sensitivity', options: { tone: 'red' } });
  mockTemplates = { Studio_Forms_Marking: preview(n('column', {}, [n('heading', { text: 'Review' }), marking])) };
  const fake = pConnect({ '.Sensitivity': 'Validated' }, {});
  const Form = templateComponent('Studio_Forms_Marking');
  render(<Form getPConnect={fake.getPConnect}>{pegaRegion('Fields', ['@P .Sensitivity'])}</Form>);
  expect(count('Pega field @P .Sensitivity')).toBe(1);
  expect(fake.updates).toEqual([]); // the marking writes nothing
  mockTemplates = {};
});

// A Field published from your own component (2026-12-09): it reads and writes the property the view places it on.
test('an own-component Field follows the property Pega binds, not the one it was designed with', () => {
  const react = { name: 'Chilli', code: 'x', settings: {}, properties: { spiceLevel: 'HeatLevel' }, sample: {}, theme: {} };
  const own = n('custom', { react } as Partial<PreviewNode>);
  const preview = { root: n('column', {}, [own]) } as unknown as PreviewPayload;
  const moved = ownFieldTarget(preview, new Set(['SpiceLevel']));
  const node = (moved!.root.children[0] as PreviewNode & { react: typeof react });
  expect(node.react.properties.spiceLevel).toBe('SpiceLevel');
  expect(ownFieldTarget(preview, new Set(['HeatLevel']))).toBe(preview);
  expect(ownFieldTarget(preview, new Set(['A', 'B']))).toBe(preview);
  // Pega's field label replaces the component's own label setting.
  const labelled = { root: n('column', {}, [n('custom', { react: { ...react, settings: { fieldLabel: 'Spiciness' } } } as Partial<PreviewNode>)]) } as unknown as PreviewPayload;
  const relabelled = ownFieldTarget(labelled, new Set(['HeatLevel']), 'Spice level');
  expect((relabelled!.root.children[0] as PreviewNode & { react: { settings: Record<string, string> } }).react.settings.fieldLabel).toBe('Spice level');
});

test("an own-component Field without a label setting gets Pega's field label from the runner (2026-12-11, damage map)", () => {
  const react = { name: 'Damage map', code: 'x', settings: { hintText: 'Click', ariaLabel: 'Damaged areas' }, properties: { damagedAreas: 'DamageAssessment.DamagedVehicleAreas' }, sample: {}, theme: {} };
  const preview = { root: n('column', {}, [n('custom', { react } as Partial<PreviewNode>)]) } as unknown as PreviewPayload;
  expect(ownFieldNeedsLabel(preview, new Set(['DamagedVehicleAreas']))).toBe(true);
  const labelled = { root: n('column', {}, [n('custom', { react: { ...react, settings: { fieldLabel: 'x' } } } as Partial<PreviewNode>)]) } as unknown as PreviewPayload;
  expect(ownFieldNeedsLabel(labelled, new Set(['DamagedVehicleAreas']))).toBe(false);
  expect(ownFieldNeedsLabel(preview, new Set(['A', 'B']))).toBe(false);
});

test('a value Pega masks for this person is shown read-only and never sent back (Pega would store the mask)', () => {
  mockDesign = { preview: design };
  const fake = pConnect({ '.RecipeTitle': '*0871', '.Servings': 8 }, { fieldAValue: '.RecipeTitle', fieldBValue: '.Servings' });
  const masked = () => ({ ...fake.getPConnect(), getFieldMetadata: (name: string) => (name === 'RecipeTitle' ? { type: 'Text', isReadOnly: true } : { type: 'Integer' }) });
  render(<StudioTemplate getPConnect={masked as any}><p>Ingredients</p></StudioTemplate>);
  const field = screen.queryByRole('textbox', { name: /Recipe title/ });
  if (field) expect(field).toHaveAttribute('readonly'); else expect(screen.getByText('*0871')).toBeInTheDocument();
  expect(fake.updates).toEqual([['.Servings', 8]]);
});
