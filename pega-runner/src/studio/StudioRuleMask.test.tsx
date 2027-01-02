// The rules runtime shipped inside published templates (src/runtime): a value Pega masks for this person stays out of
// Pega's form. Seen live on 26.1.2: the check's node alone made Pega submit the mask over the real value.
import '@testing-library/jest-dom';
import { render } from '@testing-library/react';

// require, not import: the runner's build type-checks this folder and must not follow the studio's own files.
const { StudioRule } = require('../../../src/runtime/StudioRule') as { StudioRule: (props: any) => any };

function pega(masked: string[]) {
  const nodes: string[] = [], updates: string[] = [];
  (window as any).PCore = {
    getContextTreeManager: () => ({ isFieldExists: () => false, addFieldNode: (_c: string, _p: string, _v: string, field: string) => nodes.push(field), removeFieldNode: () => undefined }),
    getFormUtils: () => ({ setCustomValidator: () => undefined })
  };
  const pConnect = {
    getStateProps: () => ({}), getContextName: () => 'app/primary_1', getPageReference: () => 'caseInfo.content', getValue: () => '*0871',
    getFieldMetadata: (name: string) => (masked.includes(name) ? { isReadOnly: true } : {}),
    getActionsApi: () => ({ updateFieldValue: (path: string) => updates.push(path) })
  };
  return { nodes, updates, getPConnect: () => pConnect };
}
afterEach(() => { delete (window as any).PCore; });

test('a masked field adds no node to Pega\'s form, shows read-only and fails no check; an ordinary field does', () => {
  const fake = pega(['PolicyNumber']);
  const seen: Record<string, { readOnly: boolean; problem: string }> = {};
  const draw = (property: string) => <StudioRule getPConnect={fake.getPConnect} property={property} label={property} required rules={{ check: { minLength: 9 } } as any}>{(rule: any) => { seen[property] = rule; return <span>{property}</span>; }}</StudioRule>;
  render(<>{draw('PolicyNumber')}{draw('ClaimType')}</>);
  expect(fake.nodes).toEqual(['.ClaimType']);
  expect(seen.PolicyNumber).toMatchObject({ readOnly: true, problem: '' });
  expect(seen.ClaimType.readOnly).toBe(false);
});

test('hiding a masked field never writes it back', () => {
  const fake = pega(['PolicyNumber']);
  const hidden = { visible: { match: 'all', when: [{ property: 'X', op: '=', value: 'never' }] } } as any;
  render(<><StudioRule getPConnect={fake.getPConnect} property="PolicyNumber" rules={hidden}>{() => null}</StudioRule>
    <StudioRule getPConnect={fake.getPConnect} property="ClaimType" rules={hidden}>{() => null}</StudioRule></>);
  expect(fake.updates).not.toContain('.PolicyNumber');
});
