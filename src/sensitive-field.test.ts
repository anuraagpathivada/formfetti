import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chatFields } from './chat.ts';
import { hidesTyping } from './field-types.ts';
import { checkDesign } from './guidelines.ts';
import { exportReactApp } from './react-export.ts';
import { exportFormTemplate, exportReactSdk } from './studio-export.ts';
import { partLevel } from './pega-support.ts';
import { locatorRows } from './test-ids.ts';
import { exportDxComponent } from './pega-dx.ts';
import { createDesign, createNode, flatten, insertNode } from './studio.ts';
import type { Design, StudioNode } from './studio.ts';

const bank = (options: StudioNode['options'] = {}): StudioNode => ({ ...createNode('input'), text: 'Account number', property: 'AccountNumber', options: { type: 'text', sensitive: true, ...options } });
const withField = (field: StudioNode): Design => { const design = createDesign('application'); return { ...design, root: insertNode(design.root, flatten(design.root).find(item => item.kind === 'card')!.id, field) }; };

test('hide what is typed: text, email and phone only, and off unless asked for', () => {
  for (const type of ['text', 'email', 'phone']) assert.ok(hidesTyping(bank({ type })), type);
  for (const type of ['number', 'currency', 'percentage', 'url', 'scan']) assert.ok(!hidesTyping(bank({ type })), type);
  assert.ok(!hidesTyping(bank({ sensitive: false })));
  assert.ok(!hidesTyping({ ...createNode('textarea'), options: { sensitive: true } }));
});

test('every UI library draws the hidden field with a Show control, once, and other fields without', () => {
  for (const library of ['shadcn', 'mui', 'antd', 'fluent', 'mantine', 'carbon', 'bootstrap'] as const) {
    const source = (field: StudioNode) => { return Object.entries(exportReactApp(withField({ ...field, library }))).filter(([name]) => name.endsWith('.tsx')).map(([, text]) => text).join('\n'); };
    const hidden = source(bank()), plain = source(bank({ sensitive: false }));
    assert.equal(hidden.match(/<Sensitive label=/g)?.length, 1, library);
    assert.match(hidden, /<Sensitive label=\{"Account number"\}>[\s\S]*?autoComplete="off"/, library);
    assert.match(hidden, /function Sensitive\(/, library);
    assert.ok(!plain.includes('Sensitive'), library);
  }
});

test('the published field hides it while typing and when read-only, and the form draws it itself also in Pega fields mode', () => {
  const field = bank(), plain = { ...createNode('input'), text: 'City', property: 'City' };
  const files = exportDxComponent(withField(field), {}, [field.id], { organization: 'Studio', library: 'Test', name: 'Account', label: 'Account' }).files;
  const source = Object.values(files).join('\n');
  assert.match(source, /return <Sensitive view=\{view\}><input autoComplete='off' id=\{view\.id\}[\s\S]*?\/><\/Sensitive>;/);
  assert.match(source, /<Sensitive view=\{view\}><span>\{shownValue\(view\)\}<\/span><\/Sensitive>/);
  assert.match(source, /-webkit-text-security: disc/);
  const design = withField(field), both = { ...design, root: insertNode(design.root, flatten(design.root).find(item => item.kind === 'card')!.id, plain) };
  const form = exportFormTemplate(both, {}, { organization: 'Studio', library: 'Test', name: 'AccountForm', label: 'Account form', mode: 'pega', columns: 1 } as Parameters<typeof exportFormTemplate>[2]);
  const fields = Object.entries(form).find(([name]) => name.endsWith('FIELDS.json'))![1];
  assert.ok(fields.includes(field.id));
  assert.ok(!fields.includes(plain.id));
});

test('a conversation never repeats the hidden answer, and Checks says what the setting does not do', () => {
  const chat = { ...createNode('conversation'), children: [bank()] };
  const [question] = chatFields(chat);
  assert.equal(question.hidden, true);
  // What the bubble and the summary show (chatAnswer): the shared runtime is JSX, so its rule is read from the source.
  assert.match(readFileSync(new URL('./runtime/StudioChat.tsx', import.meta.url), 'utf8'), /if \(!filled\(value\)\) return say\('Skipped'\);\n  if \(field\.hidden\) return '••••••';/);
  const found = checkDesign(withField(bank())).filter(issue => issue.rule === 'sensitive-field');
  assert.equal(found.length, 1);
  assert.equal(found[0].severity, 'info');
  assert.ok(!checkDesign(withField(bank({ sensitive: false }))).some(issue => issue.rule === 'sensitive-field'));
});

test('the React SDK export hides it too, and only then carries the helper', () => {
  const source = (field: StudioNode) => Object.entries(exportReactSdk(withField(field))).find(([name]) => name.endsWith('.tsx'))![1];
  assert.match(source(bank()), /<Sensitive label=\{"Account number"\}><Input [^\n]*autoComplete="off"[^\n]*\/><\/Sensitive>/);
  assert.match(source(bank()), /import \{ useState \} from 'react';/);
  assert.ok(!source(bank({ sensitive: false })).includes('Sensitive'));
});

test('on a free canvas the wrapper takes the field\'s place, so Show stays under it', () => {
  const design = createDesign('blank'), free = { ...createNode('free'), children: [{ ...bank(), x: 120, y: 300, w: 240 }] };
  const source = Object.values(exportReactApp({ ...design, root: { ...design.root, children: [free] } })).join('\n');
  assert.match(source, /<Sensitive label=\{"Account number"\} style=\{\{"position":"absolute","left":120,"top":300[^}]*\}\}><div className="grid gap-2">/);
});

test('the studio says the published form draws it, and lists that field\'s own test ID', () => {
  const field = bank();
  assert.equal(partLevel(field, { fieldsMode: 'pega' } as never).level, 'custom');
  assert.equal(partLevel(bank({ sensitive: false }), { fieldsMode: 'pega' } as never).level, 'pega');
  const id = (node: StudioNode) => locatorRows(withField(node), 'pega').find(row => row.nodeId === node.id)!.testId;
  assert.equal(id(field), 'AccountNumber:input:control');
  const open = bank({ sensitive: false });
  assert.equal(id(open), 'Account number:input:control');
});
