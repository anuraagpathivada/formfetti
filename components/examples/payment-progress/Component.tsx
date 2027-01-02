import * as React from 'react';
import styled from 'styled-components';
import type { StudioComponentProps } from './studio-component';

const Box = styled.div`
  display: grid;
  gap: 8px;
  color: var(--studio-foreground);
`;
const Row = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 16px;
  font-size: 14px;
`;
const Label = styled.span`
  font-weight: 600;
`;
const Quiet = styled.span`
  color: var(--studio-muted-foreground);
  font-variant-numeric: tabular-nums;
`;
const Track = styled.div`
  height: 8px;
  border-radius: 4px;
  overflow: hidden;
  background: var(--studio-muted);
`;
const Fill = styled.div<{ $percent: number; $done: boolean }>`
  width: ${props => props.$percent}%;
  height: 100%;
  background: ${props => (props.$done ? 'var(--studio-success)' : 'var(--studio-primary)')};
`;

// Pega sends a number as 700, as "700" or as "" when there is none yet.
const amountOf = (value: unknown) => {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
};

export default function Component({ settings, values }: StudioComponentProps) {
  const id = React.useId();
  const paid = amountOf(values?.paid);
  const total = amountOf(values?.total);
  if (!total) {
    return (
      <Box>
        <Row>
          <Label>{String(settings.label)}</Label>
          <Quiet>{String(settings.noTotal)}</Quiet>
        </Row>
      </Box>
    );
  }
  const percent = Math.min(100, Math.round((paid / total) * 100));
  const money = (amount: number) => amount.toLocaleString(undefined, { style: 'currency', currency: String(settings.currency) });
  return (
    <Box>
      <Row>
        <Label id={id}>{String(settings.label)}</Label>
        <Quiet>{`${money(paid)} of ${money(total)} (${percent}%)`}</Quiet>
      </Row>
      <Track role="progressbar" aria-labelledby={id} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <Fill $percent={percent} $done={percent === 100} />
      </Track>
    </Box>
  );
}
