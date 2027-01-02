// Pega's assignment buttons with one action the React SDK does not wire: "Fill with sample data" (jsAction
// fillFormWithAI, sent by Infinity 26.1 in caseInfo.actionButtons.secondary). The SDK's Assignment handles navigateToStep,
// saveAssignment, cancelAssignment and rejectCase and drops any other action (react-sdk-components 26.1.10,
// Assignment.js buttonPress: `default: break`), so the button did nothing in the runner (pilot P-11, 2026-12-12).
// It now calls PCore's documented actions API, getActionsApi().fillFormWithAI(containerItemID) ("Fill the assignment
// form for the user with logical sample data based on the name and type of field using AI",
// @pega/pcore-pconnect-typedefs actions/api.d.ts). Every other action goes to the SDK unchanged.
// The SDK's own components are loaded when a card renders, not when the component map is read: the map is imported
// by tests that never draw an assignment, and the SDK card pulls in modules Jest cannot load.
import { useEffect, useSyncExternalStore } from 'react';

declare const require: (id: string) => { default: unknown };
/* eslint-disable @typescript-eslint/no-require-imports */
const sdkCard = () => require('@pega/react-sdk-components/lib/components/infra/AssignmentCard').default as (p: Props) => any;
const sdkSteps = () => require('@pega/react-sdk-components/lib/components/infra/MultiStep').default as (p: Props) => any;
/* eslint-enable @typescript-eslint/no-require-imports */

type Press = (action: string, type: string) => void;
interface Props { getPConnect: () => any; itemKey?: string; onButtonPress: Press; [key: string]: unknown }

export const FILL_WITH_AI = 'fillFormWithAI';

/** onButtonPress with fillFormWithAI handled through PCore; anything else is the SDK's own handling. */
export function withFill(props: Pick<Props, 'getPConnect' | 'itemKey' | 'onButtonPress'>): Press {
  return (action, type) => {
    if (action !== FILL_WITH_AI) return props.onButtonPress(action, type);
    const api = props.getPConnect?.()?.getActionsApi?.();
    if (!props.itemKey || typeof api?.fillFormWithAI !== 'function') return props.onButtonPress(action, type);
    api.fillFormWithAI(props.itemKey).catch((error: unknown) => console.error('Fill with sample data failed', error));
  };
}

// Whether Pega shows a step to fill in right now: the run page says "Assignment completed" only while none is open
// (Pega opens the next step under it, live M-1005 2026-12-29).
let open = 0;
const listeners = new Set<() => void>();
const count = (by: number) => { open += by; listeners.forEach(tell => tell()); };
const useCounted = () => useEffect(() => { count(1); return () => count(-1); }, []);
const listen = (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; };
export const useStepOpen = () => useSyncExternalStore(listen, () => open > 0);

export function AssignmentCard(props: Props) {
  useCounted();
  const Card = sdkCard();
  return <Card {...props} onButtonPress={withFill(props)} />;
}

export function MultiStep(props: Props) {
  useCounted();
  const Steps = sdkSteps();
  return <Steps {...props} onButtonPress={withFill(props)} />;
}
