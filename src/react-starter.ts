// The code a new React component starts with (Components → Library → New component → React code).
// Passes the studio's checks and Pega's lint as it is (styled-components, no inline styles: Pega refuses style={{…}}).
export const REACT_STARTER = `import * as React from 'react';
import styled from 'styled-components';
import type { StudioComponentProps } from './studio-component';

const Box = styled.div\`
  display: grid;
  gap: 8px;
  padding: 16px;
  border-radius: 12px;
  border: 1px solid var(--studio-border);
\`;
const Label = styled.p\`
  margin: 0;
  font-weight: 600;
\`;
const Count = styled.button\`
  justify-self: start;
  padding: 6px 12px;
  border: 0;
  border-radius: 8px;
  background: var(--studio-primary);
  color: var(--studio-primary-foreground);
\`;

// Settings come from Properties; colours from the theme (var(--studio-primary) …); value/set: the bound Pega property.
export default function Component({ settings, value, set }: StudioComponentProps) {
  const [count, setCount] = React.useState(Number(value) || 0);
  const add = () => {
    setCount(count + 1);
    set?.(count + 1);
  };
  return (
    <Box>
      <Label>{String(settings.label)}</Label>
      <Count type="button" onClick={add}>Counted {count}</Count>
    </Box>
  );
}
`;
