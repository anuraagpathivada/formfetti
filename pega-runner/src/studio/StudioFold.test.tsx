// A section that starts closed (src/runtime/StudioFold.tsx): what is closed stays in the page and opens when it must.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { StudioFold } from './StudioFold';

const Section = ({ problem = false, number = '' }: { problem?: boolean; number?: string }) => <StudioFold title='Driver' heading={<h3>Driver</h3>}>
  <input aria-label='Name' required defaultValue='' />
  <fieldset><input aria-label='Day' required defaultValue='' /><input aria-label='Month' required defaultValue='' /></fieldset>
  <input aria-label='Notes' /><input aria-label='Number' required value={number} readOnly={false} onChange={() => undefined} aria-invalid={problem} />
</StudioFold>;
const button = () => screen.getByRole('button', { name: 'Driver' });

test('closed it says how many required fields are empty, a date counts once, and the fields stay in the page', async () => {
  const { rerender } = render(<Section />);
  expect(button()).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getByText('3 to fill in')).toBeInTheDocument();
  expect(screen.getByLabelText('Name')).not.toBeVisible();
  // A value Pega sets while the section is closed counts.
  await act(async () => { rerender(<Section number='7' />); });
  expect(screen.getByText('2 to fill in')).toBeInTheDocument();
  fireEvent.click(button());
  expect(screen.getByLabelText('Name')).toBeVisible();
  expect(screen.queryByText(/to fill in/)).toBeNull();
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Sam' } });
  fireEvent.click(button());
  expect(screen.getByText('1 to fill in')).toBeInTheDocument();
  expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Sam');
});
test('a field that needs correcting opens the section', async () => {
  const { rerender } = render(<Section />);
  await act(async () => { rerender(<Section problem />); });
  expect(button()).toHaveAttribute('aria-expanded', 'true');
  // Closed with the mistake still in it: the line says so, and the form's Submit opens it again.
  fireEvent.click(button());
  expect(screen.getByText('1 to correct')).toBeInTheDocument();
  const submit = document.body.appendChild(document.createElement('button'));
  fireEvent.click(submit);
  submit.remove();
  expect(button()).toHaveAttribute('aria-expanded', 'true');
});

const Message = ({ icon }: { icon: string }) => <StudioFold title='Driver' heading={<h3>Driver</h3>}><div id='a-field'><input aria-label='Phone' defaultValue='1' /><div id='a-info'><svg data-icon-name={icon} /></div></div></StudioFold>;
test("Pega's warning or tick under a field is not a mistake; its error is", () => {
  for (const [icon, open] of [['diamond-minus', 'false'], ['check', 'false'], ['warn-solid', 'true']]) {
    const { unmount } = render(<Message icon={icon} />);
    expect(button()).toHaveAttribute('aria-expanded', open);
    unmount();
  }
});
test('the form button that opens a section takes the focus to what needs correcting; a menu or calendar button does nothing', () => {
  render(<><Message icon='warn-solid' /><button type='button'>Submit</button><button type='button' aria-haspopup='menu'>Menu</button></>);
  fireEvent.click(button());
  fireEvent.click(screen.getByText('Menu'));
  expect(button()).toHaveAttribute('aria-expanded', 'false');
  screen.getByText('Submit').focus();
  fireEvent.click(screen.getByText('Submit'));
  expect(button()).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByLabelText('Phone')).toHaveFocus();
});
test('a required group of boxes is filled in with one box; the words are translated', () => {
  const group = (checked: boolean) => <StudioFold title='Driver' heading={<h3>Driver</h3>} t={text => ({ 'to fill in': 'auszufüllen' })[text] ?? text}><fieldset><input type='checkbox' required defaultChecked={checked} /><input type='checkbox' required /></fieldset></StudioFold>;
  const first = render(group(true));
  expect(screen.queryByText(/auszufüllen/)).toBeNull();
  first.unmount();
  render(group(false));
  expect(screen.getByText('1 auszufüllen')).toBeInTheDocument();
});
