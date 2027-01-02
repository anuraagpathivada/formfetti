// Pega's form must survive a redraw of the page around it (live 2027-01-02: a date being typed landed in the first field).
import { createTheme } from '@mui/material';
import { act, fireEvent, render, screen } from '@testing-library/react';

jest.mock('../samples/Embedded/context/PegaAuthProvider', () => ({ usePegaAuth: () => ({ isAuthenticated: true }) }));
jest.mock('@pega/react-sdk-components/lib/bridge/react_pconnect', () => {
  const Form = () => <input aria-label='Garage name' />;
  return { __esModule: true, default: () => Form };
});
jest.mock('@pega/react-sdk-components/lib/bridge/Context/StoreContext', () => ({ __esModule: true, default: jest.requireActual('react').createContext({}) }));
jest.mock('@pega/react-sdk-components/lib/bridge/helpers/sdk_component_map', () => ({ getSdkComponentMap: async () => ({}) }));
jest.mock('../../sdk-local-component-map', () => ({ __esModule: true, default: {} }));

import { PegaReadyProvider, usePega } from '../samples/Embedded/context/PegaReadyContext';

function Page() {
  const { PegaContainer } = usePega();
  return <PegaContainer />;
}

test("a new design or theme keeps Pega's form, its focus and what is being typed", async () => {
  const store = {};
  (globalThis as any).PCore = { onPCoreReady: (ready: (o: unknown) => void) => ready({ props: {} }), getStore: () => store };
  (globalThis as any).myLoadMashup = () => undefined;
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  const page = (spacing: number) => <PegaReadyProvider theme={createTheme({ spacing })}><Page /></PegaReadyProvider>;
  const { rerender } = render(page(1));
  await act(async () => undefined);
  const field = screen.getByLabelText('Garage name') as HTMLInputElement;
  field.focus();
  fireEvent.change(field, { target: { value: 'Mill Lane' } });
  rerender(page(2));
  expect(screen.getByLabelText('Garage name')).toBe(field);
  expect(document.activeElement).toBe(field);
  expect(field.value).toBe('Mill Lane');
});
