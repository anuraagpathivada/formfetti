import { fireEvent, render, screen } from '@testing-library/react';

const opened: string[] = [];
// The SDK's to-do rows after an assignment: avatar, name + case, and an unnamed chevron button that opens the item.
jest.mock('@pega/react-sdk-components/lib/components/widget/ToDo', () => ({
  __esModule: true,
  default: ({ datasource }: { datasource: { source: { name: string }[] } }) => <ul>{datasource.source.map(item => (
    <div key={item.name} className='psdk-todo-avatar-header'>
      <span>AP</span>
      <div><h6>{item.name}</h6>In RC-1 • Urgency 10</div>
      <div><button type='button' id='go-btn' onClick={() => opened.push(item.name)}><svg /></button></div>
    </div>
  ))}</ul>
}));
// eslint-disable-next-line import/first
import StudioTodo from './StudioTodo';

test('next-work rows: the button is named after the item and the whole row opens it', () => {
  render(<StudioTodo datasource={{ source: [{ name: 'Get approval' }, { name: 'Upload photos' }] }} />);
  expect(screen.getByRole('button', { name: 'Open Get approval' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Open Upload photos' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('heading', { name: 'Get approval' }));
  expect(opened).toEqual(['Get approval']);
  fireEvent.click(screen.getByRole('button', { name: 'Open Upload photos' }));
  expect(opened).toEqual(['Get approval', 'Upload photos']); // the button itself opens once, not twice
});
