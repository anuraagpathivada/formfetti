import { render, screen } from '@testing-library/react';
import { AssignmentCard, useStepOpen, withFill } from './StudioAssignment';

jest.mock('@pega/react-sdk-components/lib/components/infra/AssignmentCard', () => ({ __esModule: true, default: () => <p>Step</p> }));

test('a step counts as open only while Pega shows it ("Assignment completed" waits, live M-1005)', () => {
  const Note = () => <p>{useStepOpen() ? 'open' : 'none open'}</p>;
  const card = <AssignmentCard getPConnect={() => ({})} onButtonPress={() => undefined} />;
  const { rerender } = render(<><Note />{card}</>);
  expect(screen.getByText('open')).toBeInTheDocument();
  rerender(<><Note /></>);
  expect(screen.getByText('none open')).toBeInTheDocument();
});

describe('Fill with sample data (pilot P-11)', () => {
  test('fillFormWithAI goes to PCore\'s documented actions API with the container item; other actions to the SDK', async () => {
    const fillFormWithAI = jest.fn(() => Promise.resolve({}));
    const sdk = jest.fn();
    const press = withFill({ getPConnect: () => ({ getActionsApi: () => ({ fillFormWithAI }) }), itemKey: 'app/primary_1/workarea_2', onButtonPress: sdk });
    press('fillFormWithAI', 'secondary');
    expect(fillFormWithAI).toHaveBeenCalledWith('app/primary_1/workarea_2');
    expect(sdk).not.toHaveBeenCalled();
    press('cancelAssignment', 'secondary');
    press('finishAssignment', 'primary');
    expect(sdk.mock.calls).toEqual([['cancelAssignment', 'secondary'], ['finishAssignment', 'primary']]);
  });

  test('without the API or a container item the SDK keeps the action (it ignores it, as before)', () => {
    const sdk = jest.fn();
    withFill({ getPConnect: () => ({ getActionsApi: () => ({}) }), itemKey: 'app/primary_1/workarea_2', onButtonPress: sdk })('fillFormWithAI', 'secondary');
    withFill({ getPConnect: () => ({ getActionsApi: () => ({ fillFormWithAI: jest.fn() }) }), itemKey: '', onButtonPress: sdk })('fillFormWithAI', 'secondary');
    expect(sdk).toHaveBeenCalledTimes(2);
  });
});
