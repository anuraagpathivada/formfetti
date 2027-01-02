import { fireEvent, render, screen } from '@testing-library/react';
import { Dropdown, TextInput, TextArea, IntegerField, DateField, DecimalField, CurrencyField, Checkbox, TimeField, PhoneField, pegaTime, pegaPhone } from './fields';

jest.mock('@pega/react-sdk-components/lib/components/field/TextInput', () => ({ __esModule: true, default: () => null }));
jest.mock('@pega/react-sdk-components/lib/components/field/TextArea', () => ({ __esModule: true, default: () => null }));
jest.mock('@pega/react-sdk-components/lib/components/field/Dropdown', () => ({ __esModule: true, default: () => null }));
jest.mock('@pega/react-sdk-components/lib/components/field/Checkbox', () => ({ __esModule: true, default: () => null }));
jest.mock('@pega/react-sdk-components/lib/components/field/Date', () => ({ __esModule: true, default: () => null }));
jest.mock('@pega/react-sdk-components/lib/components/field/RadioButtons', () => ({ __esModule: true, default: () => null }));
jest.mock('@pega/react-sdk-components/lib/components/field/Integer', () => ({ __esModule: true, default: () => null }));
jest.mock('@pega/react-sdk-components/lib/components/field/Decimal', () => ({ __esModule: true, default: () => null }));
jest.mock('@pega/react-sdk-components/lib/components/field/Currency', () => ({ __esModule: true, default: () => null }));
jest.mock('@pega/react-sdk-components/lib/components/field/Percentage', () => ({ __esModule: true, default: () => null }));
jest.mock('@pega/react-sdk-components/lib/components/field/Email', () => ({ __esModule: true, default: () => null }));
jest.mock('@pega/react-sdk-components/lib/components/field/URL', () => ({ __esModule: true, default: () => null }));
jest.mock('@pega/react-sdk-components/lib/components/field/Time', () => ({ __esModule: true, default: () => null }));
jest.mock('@pega/react-sdk-components/lib/components/field/Phone', () => ({ __esModule: true, default: () => null }));
jest.mock('@pega/react-sdk-components/lib/components/helpers/utils', () => ({ __esModule: true, default: {} }));
jest.mock('./shadcn.css', () => ({}));
jest.mock('@pega/react-sdk-components/lib/components/helpers/formatters', () => ({ format: (value: unknown, kind: string) => kind === 'currency' ? `$${Number(value).toFixed(2)}` : String(value) }));
jest.mock('@pega/react-sdk-components/lib/components/field/Currency/currency-utils', () => ({ getCurrencyCharacters: () => ({ theCurrencySymbol: '$' }), getCurrencyOptions: () => ({}) }));
jest.mock('./design', () => ({ fieldFor: () => undefined, getDesign: () => null, libraryFor: () => 'shadcn', subscribe: () => () => {}, DesignDrawn: jest.requireActual('react').createContext(false) }));
const calls: unknown[][] = [];
jest.mock('@pega/react-sdk-components/lib/components/helpers/event-utils', () => ({ __esModule: true, default: (...args: unknown[]) => { calls.push(args); } }));

const pConnect = () => ({ getStateProps: () => ({ value: '.HeatLevel' }), getActionsApi: () => ({}) });

// D10 (2026-12-09): Pega's Integer fields were drawn by the SDK's Material field next to the library's text fields.
test('an Integer field uses the design library look, a label above, and commits on blur without separators', () => {
  calls.length = 0;
  render(<IntegerField getPConnect={pConnect} label='Heat level' value='' />);
  const input = screen.getByLabelText('Heat level') as HTMLInputElement;
  expect(input.className).toContain('sc-input');
  expect(input.getAttribute('inputmode')).toBe('numeric');
  fireEvent.change(input, { target: { value: '1,234' } });
  fireEvent.blur(input);
  expect(input.value).toBe('1234');
  expect(calls[0].slice(1)).toEqual(['changeNblur', '.HeatLevel', '1234']);
});

test('a Decimal field keeps digits, a minus and a point', () => {
  calls.length = 0;
  render(<DecimalField getPConnect={pConnect} label='Cooking time' value={2.5} />);
  const input = screen.getByLabelText('Cooking time') as HTMLInputElement;
  expect(input.value).toBe('2.5');
  fireEvent.change(input, { target: { value: '-3.75' } });
  fireEvent.blur(input);
  expect(input.value).toBe('-3.75');
  // Typed with a comma it is the same number, never a hundred times as much.
  fireEvent.change(input, { target: { value: '12,50' } });
  fireEvent.blur(input);
  expect(calls[1].slice(1)).toEqual(['changeNblur', '.HeatLevel', '12.50']);
  // What nobody can read for certain is not turned into another number.
  fireEvent.change(input, { target: { value: '1.234,56,7' } });
  fireEvent.blur(input);
  expect(calls[2].slice(1)).toEqual(['changeNblur', '.HeatLevel', '1.234,56,7']);
});

test('a value that is not a number says so at the field, and a decimal in a whole-number field too', () => {
  const { rerender } = render(<DecimalField getPConnect={pConnect} label='Excess' value='1.234,56,7' />);
  expect(screen.getByText('Enter a number.')).toBeTruthy();
  expect(screen.getByLabelText('Excess').getAttribute('aria-invalid')).toBe('true');
  for (const value of ['1234.56', 1e-7, 0, '-.5', '', undefined]) { rerender(<DecimalField getPConnect={pConnect} label='Excess' value={value} />); expect(screen.queryByText(/^Enter a/)).toBeNull(); }
  rerender(<IntegerField getPConnect={pConnect} label='Excess' value='12.50' />);
  expect(screen.getByText('Enter a whole number.')).toBeTruthy();
  rerender(<IntegerField getPConnect={pConnect} label='Excess' value='12.00' />);
  expect(screen.queryByText(/^Enter a/)).toBeNull();
});

test('a number that is only looked at goes back exactly as it came', () => {
  calls.length = 0;
  render(<DecimalField getPConnect={pConnect} label='Tiny' value={1e-7} />);
  fireEvent.blur(screen.getByLabelText('Tiny'));
  expect(calls[0].slice(1)).toEqual(['changeNblur', '.HeatLevel', '1e-7']);
});

// W1 (2026-12-11, Motor Claims Record Repair Estimate in the runner): currency had no sign, read-only number fields fell
// back to the SDK's Material look, and a read-only checkbox showed a bare "Yes" without its caption.
test('a Currency field shows its sign; read-only, the amount is formatted by Pega in the library read-only box', () => {
  const { container, rerender } = render(<CurrencyField getPConnect={pConnect} label='Parts cost' value='' currencyISOCode='USD' />);
  expect(container.querySelector('.sc-affix-sign')?.textContent).toBe('$');
  expect((screen.getByLabelText('Parts cost') as HTMLInputElement).getAttribute('inputmode')).toBe('decimal');
  rerender(<CurrencyField getPConnect={pConnect} label='Total payout' value={1250} readOnly currencyISOCode='USD' />);
  const box = container.querySelector('.sc-readonly-box');
  expect(box?.textContent).toBe('$1250.00');
  expect(screen.getByText('Total payout').className).toContain('sc-label');
});

test('a read-only checkbox on a form stays a box with its caption; a review shows the caption as the label', () => {
  const { container, rerender } = render(<Checkbox getPConnect={pConnect} label='' caption='Approval threshold exceeded' value readOnly />);
  const box = screen.getByLabelText('Approval threshold exceeded') as HTMLInputElement;
  expect(box.checked).toBe(true);
  expect(box.disabled).toBe(true);
  rerender(<Checkbox getPConnect={pConnect} label='' caption='Approval threshold exceeded' value displayMode='DISPLAY_ONLY' />);
  expect(container.textContent).toBe('Approval threshold exceededYes');
});


// Live 2026-12-11 (Motor Claims, Report Motor Incident): the SDK's Material time picker and phone field drew their label
// inside the box ("Incident time" showed only as a placeholder) and were taller than the library's fields beside them.
test('Time and Phone fields use the library look with the label above, and write Pega\'s own formats', () => {
  calls.length = 0;
  render(<TimeField getPConnect={pConnect} label='Incident time' value='14:30:00' />);
  const time = screen.getByLabelText('Incident time') as HTMLInputElement;
  expect(time.value).toBe('14:30');
  fireEvent.change(time, { target: { value: '09:05' } });
  expect(calls.at(-1)?.[3]).toBe('09:05:00');
  render(<PhoneField getPConnect={pConnect} label='Driver phone number' value='' />);
  const phone = screen.getByLabelText('Driver phone number');
  fireEvent.change(phone, { target: { value: '+44 7700 900123' } });
  fireEvent.blur(phone);
  expect(calls.at(-1)?.[3]).toBe('+447700900123');
  expect([pegaTime(''), pegaTime('7:5'), pegaTime('10:15:30')]).toEqual(['', '', '10:15:30']);
  expect([pegaPhone(''), pegaPhone('555 010 0100'), pegaPhone('+1 (555) 010-0100')]).toEqual(['', '+15550100100', '+15550100100']);
});

// 2026-12-11: Pega's Work Portal shows dates in the operator's Pega locale; a native date input follows the browser.
describe("Date field and the operator's Pega locale", () => {
  const withLocale = (locale: string) => { (globalThis as any).PCore = { getEnvironmentInfo: () => ({ getLocale: () => locale }) }; };
  afterEach(() => { delete (globalThis as any).PCore; });

  test('editing stays the native date input (YYYY-MM-DD written as before); the date in Pega\'s locale is shown under it', () => {
    withLocale('de_DE');
    calls.length = 0;
    const { container } = render(<DateField getPConnect={pConnect} label='Cook on' value='2026-11-23' />);
    const input = screen.getByLabelText('Cook on') as HTMLInputElement;
    expect(input.type).toBe('date');
    expect(input.value).toBe('2026-11-23');
    expect(container.querySelector('.sc-hint')?.textContent).toBe('23.11.2026');
    fireEvent.change(input, { target: { value: '2026-12-31' } });
    expect(calls.at(-1)?.slice(1)).toEqual(['changeNblur', '.HeatLevel', '2026-12-31']);
    expect(container.querySelector('.sc-hint')?.textContent).toBe('31.12.2026');
  });

  test('an empty date shows no hint', () => {
    withLocale('de_DE');
    const { container, rerender } = render(<DateField getPConnect={pConnect} label='Cook on' value='2026-11-23' />);
    expect(container.querySelector('.sc-hint')?.textContent).toBe('23.11.2026');
    rerender(<DateField getPConnect={pConnect} label='Cook on' value='' />);
    expect(container.querySelector('.sc-hint')).toBeNull();
  });

  // Owner 2027-01-01: "20/01/2027" in grey under a box already showing 20/01/2027 says nothing.
  test('no hint when the input already shows the date that way', () => {
    withLocale(Intl.DateTimeFormat().resolvedOptions().locale.replace('-', '_'));
    const { container } = render(<DateField getPConnect={pConnect} label='Cook on' value='2026-11-23' />);
    expect(container.querySelector('.sc-hint')).toBeNull();
  });

  test('read-only, the date shows in the locale instead of the raw ISO value', () => {
    withLocale('en_US');
    const { container } = render(<DateField getPConnect={pConnect} label='Cook on' value='2026-11-23' readOnly />);
    expect(container.querySelector('.sc-readonly-box')?.textContent).toBe('11/23/2026');
  });
});

// 2026-12-30 (Motor Claim in the runner, tour filming): Pega's late empty value emptied a box someone was typing in.
test('an empty value arriving after the form is drawn keeps what is being typed; a real new value replaces it', () => {
  for (const Field of [TextInput, TextArea, PhoneField, IntegerField]) {
    const { rerender, unmount } = render(<Field getPConnect={pConnect} label='Policy number' value={undefined} />);
    const box = () => screen.getByLabelText('Policy number') as HTMLInputElement;
    fireEvent.change(box(), { target: { value: '20871' } });
    rerender(<Field getPConnect={pConnect} label='Policy number' value='' />);
    expect(box().value).toBe('20871');
    rerender(<Field getPConnect={pConnect} label='Policy number' value={null} />);
    expect(box().value).toBe('20871');
    rerender(<Field getPConnect={pConnect} label='Policy number' value='555' />);
    expect(box().value).toBe('555');
    unmount();
  }
});

// t/14521 (2026-12-24): a dropdown looked empty while its choices loaded again, though the case still held the value.
test('a dropdown keeps its value in sight when its choices do not hold it', () => {
  render(<Dropdown getPConnect={pConnect} label='State' value='CA' />);
  const select = screen.getByLabelText('State') as HTMLSelectElement;
  expect(select.value).toBe('CA');
  expect(select.selectedOptions[0].textContent).toBe('CA');
});

test('a dropdown can turn read-only and back while it is open', () => {
  const { container, rerender } = render(<Dropdown getPConnect={pConnect} label='Region' value='CA' />);
  rerender(<Dropdown getPConnect={pConnect} label='Region' value='CA' readOnly />);
  expect(container.querySelector('select')).toBeNull();
  rerender(<Dropdown getPConnect={pConnect} label='Region' value='CA' />);
  expect(container.querySelector('select')).toBeTruthy();
});
