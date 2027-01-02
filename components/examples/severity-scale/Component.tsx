import * as React from 'react';
import styled from 'styled-components';
import type { StudioComponentProps } from './studio-component';

const STEPS = [1, 2, 3, 4, 5];

const Group = styled.fieldset`
  display: grid;
  gap: 8px;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
  color: var(--studio-foreground);
`;
const Legend = styled.legend`
  margin-bottom: 8px;
  padding: 0;
  font-size: 14px;
  font-weight: 600;
`;
const Steps = styled.div`
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
  max-width: 400px;
`;
const Step = styled.label<{ $chosen: boolean; $locked: boolean }>`
  position: relative;
  display: grid;
  place-items: center;
  min-height: 40px;
  border: 1px solid ${props => (props.$chosen ? 'var(--studio-primary)' : 'var(--studio-border)')};
  border-radius: 8px;
  background: ${props => (props.$chosen ? 'var(--studio-primary)' : 'var(--studio-background)')};
  color: ${props => (props.$chosen ? 'var(--studio-primary-foreground)' : 'var(--studio-foreground)')};
  font-weight: 600;
  cursor: ${props => (props.$locked ? 'default' : 'pointer')};
  &:focus-within {
    outline: 2px solid var(--studio-ring);
    outline-offset: 2px;
  }
`;
// The real radio button covers the step and stays invisible, so mouse, keyboard and screen readers all use it.
const Radio = styled.input`
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  opacity: 0;
  cursor: inherit;
`;
const Ends = styled.div`
  display: flex;
  justify-content: space-between;
  max-width: 400px;
  font-size: 14px;
  color: var(--studio-muted-foreground);
`;

const nameOf = (step: number, lowest: string, highest: string) => {
  if (step === 1) return `1, ${lowest}`;
  if (step === 5) return `5, ${highest}`;
  return String(step);
};

export default function Component({ settings, value, set }: StudioComponentProps) {
  const name = React.useId();
  const [chosen, setChosen] = React.useState(Number(value) || 0);
  // Pega may change the value later (a saved case opens, another field sets it): follow it.
  React.useEffect(() => {
    setChosen(Number(value) || 0);
  }, [value]);
  // Without set the field is read-only.
  const locked = !set;
  const choose = (step: number) => {
    setChosen(step);
    set?.(step);
  };
  return (
    <Group disabled={locked}>
      <Legend>{String(settings.label)}</Legend>
      <Steps>
        {STEPS.map(step => (
          <Step key={step} $chosen={step === chosen} $locked={locked}>
            <Radio
              type="radio"
              name={name}
              value={step}
              checked={step === chosen}
              aria-label={nameOf(step, String(settings.lowest), String(settings.highest))}
              onChange={() => choose(step)}
            />
            {step}
          </Step>
        ))}
      </Steps>
      <Ends aria-hidden="true">
        <span>{String(settings.lowest)}</span>
        <span>{String(settings.highest)}</span>
      </Ends>
    </Group>
  );
}
