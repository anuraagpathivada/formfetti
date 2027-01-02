import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transpileModule, ModuleKind, JsxEmit, ScriptTarget } from 'typescript';

// BehaviourSwitches.tsx is JSX; load its real component with a small hooks harness (no DOM needed).
const source = readFileSync(new URL('./BehaviourSwitches.tsx', import.meta.url), 'utf8');
const output = transpileModule(source, { compilerOptions: { module: ModuleKind.CommonJS, jsx: JsxEmit.ReactJSX, target: ScriptTarget.ES2022 }, fileName: 'BehaviourSwitches.tsx' });
type Element = { type: unknown; props: Record<string, unknown> };
let harness: { draft: string; ref: { current: string } | undefined } | undefined;
const react = {
  useState(_initial: string) {
    const set = (next: unknown) => { harness!.draft = typeof next === 'function' ? (next as (value: string) => string)(harness!.draft) : String(next); };
    return [harness!.draft, set];
  },
  useRef(initial: string) { harness!.ref ??= { current: initial }; return harness!.ref; },
  useEffect() {},
};
const jsx = (type: unknown, props: Record<string, unknown>) => ({ type, props });
const module = { exports: {} as { refreshFormDraft: (text: string) => string | undefined; RefreshForm: (props: { value: string; property: string; onChange: (next: string) => void }) => Element } };
new Function('require', 'module', 'exports', output.outputText)((name: string) => {
  if (name === 'react') return react;
  if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: Symbol('Fragment') };
  if (name === './SectionHead') return { SectionHead: () => null };
  if (name === './HelpTip') return { HelpTip: () => null };
  if (name === './behaviour') return { DATA_TRANSFORM_NAME: /^[A-Za-z][A-Za-z0-9_]{0,63}$/ };
  if (name === './studio') return { fieldKinds: new Set(['input']), propertyName: () => 'Field' };
  if (name === './data-source') return { isBindable: () => false };
  throw new Error(`unexpected import ${name}`);
}, module, module.exports);
const { refreshFormDraft, RefreshForm } = module.exports;

const find = (tree: unknown, tag: string): Element | undefined => {
  if (Array.isArray(tree)) { for (const child of tree) { const found = find(child, tag); if (found) return found; } return undefined; }
  if (!tree || typeof tree !== 'object') return undefined;
  const element = tree as Element;
  if (element.type === tag) return element;
  return find(element.props?.children, tag);
};

test('refreshFormDraft: a valid name is saved, an empty draft clears, anything else sends nothing (N-2)', () => {
  assert.equal(refreshFormDraft(''), '', 'an empty box clears');
  assert.equal(refreshFormDraft('   '), '', 'whitespace alone clears');
  assert.equal(refreshFormDraft(' StudioRefreshDT '), 'StudioRefreshDT', 'a valid name is trimmed and saved');
  assert.equal(refreshFormDraft('StudioRefreshDT-'), undefined, 'a name Pega does not take sends nothing');
  assert.equal(refreshFormDraft('-'), undefined);
  assert.equal(refreshFormDraft('1Bad'), undefined, 'must start with a letter');
});

test('RefreshForm: typing an invalid character keeps the saved name; clearing the box sends ""', () => {
  const calls: string[] = [];
  harness = { draft: 'StudioRefreshDT', ref: undefined };
  const render = () => RefreshForm({ value: 'StudioRefreshDT', property: 'DifficultyLevel', onChange: next => calls.push(next) });
  const input = find(render(), 'input')!;
  const change = input.props.onChange as (event: { target: { value: string } }) => void;
  change({ target: { value: 'StudioRefreshDT-' } });
  assert.deepEqual(calls, [], 'invalid draft: nothing is sent, so the saved name stays');
  const flagged = render();
  const help = find(flagged, 'span')!;
  assert.equal(help.props.role, 'alert', 'the message is shown');
  assert.match(String(help.props.children), /nothing is saved until it fits/);
  change({ target: { value: '' } });
  assert.deepEqual(calls, [''], 'clearing the box still clears the saved name');
  change({ target: { value: 'NewTransform' } });
  assert.deepEqual(calls, ['', 'NewTransform'], 'a valid name is sent');
});
