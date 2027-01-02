import { fireEvent, render, screen } from '@testing-library/react';
import type { PreviewNode, PreviewPayload } from './ConstellationPreview';

let mockDesign: unknown = null;
// A Pega view in the design's region that is itself a form (an embedded view): drawn as the runner's StudioForm.
let mockNested: ((props: any) => any) | null = null;
jest.mock('./design', () => ({
  getDesign: () => mockDesign, subscribe: () => () => undefined, getTemplate: () => null,
  isStudioTemplateName: () => false, DesignDrawn: jest.requireActual('react').createContext(false)
}));
// The SDK's form and field rendering need the whole SDK: markers show which one draws what.
jest.mock('@pega/react-sdk-components/lib/components/template/DefaultForm', () => ({ __esModule: true, default: () => <p>Pega default form</p> }));
jest.mock('@pega/react-sdk-components/lib/bridge/react_pconnect', () => ({ __esModule: true, default: () => (props: any) => (props.name === 'Incident details' && mockNested ? mockNested(props) : <p>Pega field {props.name}</p>) }));
jest.mock('@pega/react-sdk-components/lib/components/helpers/state-utils', () => ({ __esModule: true, default: () => (component: any) => component }));
jest.mock('@pega/react-sdk-components/lib/components/template/DefaultForm/utils', () => ({ mapStateToProps: () => ({}), getKeyForMappedField: (kid: any) => kid.name }));
// eslint-disable-next-line import/first
import StudioForm, { designFor, editableProperty, pegaStates } from './StudioForm';

let next = 0;
const n = (kind: string, props: Partial<PreviewNode> = {}, children: PreviewNode[] = []): PreviewNode => ({
  id: `f${++next}`, kind, name: kind, text: '', detail: '', tone: 'neutral', gap: 16, padding: 0, width: 0, height: 0,
  marginTop: 0, marginBottom: 0, x: 0, y: 0, w: 0, align: 'stretch', value: 0, required: false, variant: '',
  color: '', background: '', borderColor: '', property: '', options: {}, ...props, children
});
const payload = (root: PreviewNode): PreviewPayload => ({
  type: 'studio-preview', version: 1, name: 'Recipe', dark: false, theme: {},
  page: { background: '#ffffff', foreground: '#18181b', muted: '#71717a', border: '#e4e4e7', primary: '#c2410c' },
  themeCss: '', css: '', root
});
const kid = (value: unknown, extra: Record<string, unknown> = {}, name = String(value)) => ({ name, getPConnect: () => ({ getRawMetadata: () => ({ type: 'TextInput', config: { value, ...extra } }) }) });
const fields = [n('input', { text: 'Sharing title', property: 'Title' }), n('input', { text: 'Objective', property: 'Objective' })];
const withKpi = payload(n('column', {}, [n('heading', { text: 'Share a recipe' }), ...fields, n('stat', { text: '128', detail: 'Open cases' })]));
const withRegion = payload(n('column', {}, [n('heading', { text: 'Share a recipe' }), n('region', { name: 'Pega fields' }), ...fields]));

test('which views the run design draws', () => {
  expect(editableProperty(kid('@P .Title'))).toBe('Title');
  expect(editableProperty(kid('@P .Title', { readOnly: true }))).toBe('');
  expect(editableProperty(kid('@P .Title', { displayMode: 'DISPLAY_ONLY' }))).toBe('');
  expect(editableProperty(kid(undefined))).toBe('');
  // Same fields: drawn, nothing left for Pega.
  expect(designFor({ preview: withKpi }, [kid('@P .Title'), kid('@P .Objective')])).toEqual({ preview: withKpi, bound: ['Title', 'Objective'], rest: [] });
  // A field the view has and the design does not: only with a Pega region in the design, which then holds it.
  expect(designFor({ preview: withKpi }, [kid(undefined, {}, 'Recipe'), kid('@P .Title'), kid('@P .Objective')])).toBeNull();
  expect(designFor({ preview: withRegion }, [kid(undefined, {}, 'Recipe'), kid('@P .Title'), kid('@P .Objective')])?.rest).toEqual([0]);
  // A display part bound to a case property (hero, alert…) is not a field: it does not have to be in the view.
  const withHero = payload(n('column', {}, [n('hero', { text: 'Hello', property: 'RecipeSummary' }), ...fields]));
  expect(designFor({ preview: withHero }, [kid('@P .Title'), kid('@P .Objective')])?.bound).toEqual(['Title', 'Objective']);
  // A design field the view lacks (or has read-only): never, the value could not be saved.
  expect(designFor({ preview: withKpi }, [kid('@P .Title')])).toBeNull();
  expect(designFor({ preview: withRegion }, [kid('@P .Title'), kid('@P .Objective', { readOnly: true })])).toBeNull();
  // Nothing but fields: Pega's form already shows everything.
  expect(designFor({ preview: payload(n('column', {}, fields)) }, [kid('@P .Title'), kid('@P .Objective')])).toBeNull();
  expect(designFor(null, [kid('@P .Title')])).toBeNull();
});

function view(values: Record<string, unknown>, kids: unknown[]) {
  return () => ({
    getChildren: () => [{ getPConnect: () => ({ getChildren: () => kids }) }],
    getValue: (path: string) => values[path],
    getStateProps: () => ({}),
    getActionsApi: () => ({ updateFieldValue: () => undefined, triggerFieldChange: () => undefined }),
  });
}

test('draws the design in place of the form, with its heading and KPI', () => {
  mockDesign = { preview: withKpi };
  render(<StudioForm getPConnect={view({ '.Title': 'Lemon tart' }, [kid('@P .Title'), kid('@P .Objective')])} />);
  expect(screen.queryByText('Pega default form')).toBeNull();
  expect(screen.getByText('Share a recipe')).toBeTruthy();
  expect(screen.getByText('128')).toBeTruthy();
  expect(screen.getByDisplayValue('Lemon tart')).toBeTruthy();
});

test('the view\'s other fields are drawn by Pega inside the design\'s region', () => {
  mockDesign = { preview: withRegion };
  render(<StudioForm getPConnect={view({}, [kid(undefined, {}, 'Recipe'), kid('@P .Title'), kid('@P .Objective')])} />);
  expect(screen.getByText('Pega field Recipe')).toBeTruthy();
  expect(screen.queryByText('Pega default form')).toBeNull();
});

test('keeps Pega\'s form when the design cannot hold the view', () => {
  mockDesign = { preview: withKpi };
  render(<StudioForm getPConnect={view({}, [kid(undefined, {}, 'Recipe'), kid('@P .Title'), kid('@P .Objective')])} />);
  expect(screen.getByText('Pega default form')).toBeTruthy();
});

test('a Pega form nested in the drawn design keeps Pega\'s own form (the design is drawn once)', () => {
  // Live 2026-12-22 (Motor Claims ReportMotorIncident, M-15003/M-15005): the embedded "Incident details" view drew the
  // whole design a second time, heading and record layout included. The Work Portal draws it once.
  mockDesign = { preview: withRegion };
  mockNested = () => <StudioForm getPConnect={view({}, [kid(undefined, {}, 'Recipe'), kid('@P .Title'), kid('@P .Objective')])} />;
  try {
    render(<StudioForm getPConnect={view({}, [kid(undefined, {}, 'Incident details'), kid('@P .Title'), kid('@P .Objective')])} />);
    expect(screen.getAllByText('Share a recipe')).toHaveLength(1);
    expect(screen.getByText('Pega default form')).toBeTruthy();
  } finally { mockNested = null; }
});

// R5: Pega's own conditions on a field the design replaces still apply (Pega resolves them; never translated).
const pegaKid = (property: string, visible: boolean, config: Record<string, unknown>) => ({ name: property, getPConnect: () => ({
  getRawMetadata: () => ({ type: 'TextInput', config: { value: `@P .${property}` } }), isVisible: () => visible, getConfigProps: () => config
}) });

test("Pega's resolved visibility, required and read-only are read for the fields the design draws", () => {
  const kids = [pegaKid('Title', false, {}), pegaKid('Objective', true, { required: 'true', disabled: true }), pegaKid('Other', true, { required: true })];
  expect(JSON.parse(pegaStates(kids, new Set(['Title', 'Objective'])))).toEqual({
    Title: { visible: false, required: false, readOnly: false },
    Objective: { visible: true, required: true, readOnly: true }
  });
});

test("visibility is Pega\'s isVisible(); a resolved visibility of false still hides; nothing else counts (A3)", () => {
  const kid = (property: string, isVisible: unknown, config: Record<string, unknown>) => ({ name: property, getPConnect: () => ({
    getRawMetadata: () => ({ type: 'TextInput', config: { value: `@P .${property}` } }), isVisible: () => isVisible, getConfigProps: () => config
  }) });
  const kids = [kid('A', true, {}), kid('B', false, {}), kid('C', true, { visibility: false }), kid('D', true, { visibility: true }), kid('E', undefined, {})];
  const states = JSON.parse(pegaStates(kids, new Set(['A', 'B', 'C', 'D', 'E'])));
  expect(Object.fromEntries(Object.entries(states).map(([key, value]: [string, any]) => [key, value.visible]))).toEqual({ A: true, B: false, C: false, D: true, E: true });
  // A field Pega cannot resolve (isVisible throws) keeps the design's own state: not listed.
  const broken = { name: 'F', getPConnect: () => ({ getRawMetadata: () => ({ type: 'TextInput', config: { value: '@P .F' } }), isVisible: () => { throw new Error('no'); }, getConfigProps: () => ({}) }) };
  expect(JSON.parse(pegaStates([broken], new Set(['F'])))).toEqual({});
});

test("a field Pega hides stays hidden in the drawn design; one Pega requires is marked required", () => {
  mockDesign = { preview: withKpi };
  render(<StudioForm getPConnect={view({}, [pegaKid('Title', false, {}), pegaKid('Objective', true, { required: true })])} />);
  expect(screen.queryByText('Pega default form')).toBeNull();
  expect(screen.queryByLabelText(/Sharing title/)).toBeNull();
  expect(screen.getByText('128')).toBeTruthy();
  const objective = screen.getByLabelText(/Objective/) as HTMLInputElement;
  expect(objective.required || objective.getAttribute('aria-required') === 'true').toBe(true);
});

// "Explain fields": Pega draws nothing for a hidden field, so the form lists them, each with its Why?.
describe('Explain fields on the form', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { setExplain } = require('./ExplainField');
  afterEach(() => setExplain(false));
  const hiddenKid = (property: string, visible: boolean, config: Record<string, unknown> = {}) => ({ name: property, getPConnect: () => ({
    getRawMetadata: () => ({ type: 'TextInput', config: { value: `@P .${property}`, ...config } }), isVisible: () => visible, getConfigProps: () => ({ label: property }), getStateProps: () => ({ value: `.${property}` })
  }) });

  test("off: nothing extra; on: Pega's hidden fields listed after Pega's form, shown ones not", () => {
    mockDesign = null;
    const getPConnect = view({}, [hiddenKid('Shown', true), hiddenKid('Approver', false, { visibility: '@W IsManager' })]);
    const { rerender } = render(<StudioForm getPConnect={getPConnect} />);
    expect(screen.getByText('Pega default form')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Hidden fields on this step' })).toBeNull();
    setExplain(true);
    rerender(<StudioForm getPConnect={getPConnect} />);
    const group = screen.getByRole('group', { name: 'Hidden fields on this step' });
    expect(group.textContent).toContain('Approver');
    expect(group.textContent).not.toContain('Shown');
    expect(screen.getByRole('button', { name: 'Explain Approver' })).toBeTruthy();
  });

  test("with the design drawn: a hidden field the design draws is not listed twice; Pega's view config reaches the design's Why?", () => {
    mockDesign = { preview: withKpi };
    setExplain(true);
    render(<StudioForm getPConnect={view({}, [pegaKid('Title', false, {}), hiddenKid('Objective', true, { required: '@W IsBig' })])} />);
    expect(screen.queryByRole('group', { name: 'Hidden fields on this step' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Explain Objective' }));
    expect(screen.getByRole('dialog').textContent).toContain('When rule IsBig');
  });
});
