import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JUSTIFIED, checkAll, exampleJson, schemaProblems, shapeDiff, templateOf, useFiles } from './check-pega-skills.ts';

const md = (value: unknown) => `---\nname: x\n---\n\n\`\`\`json\n${JSON.stringify(value, null, 2)}\n\`\`\`\n`;

test('the first json block of an example is its template', () => {
  assert.deepEqual(exampleJson(md({ a: 1 })), { a: 1 });
  assert.throws(() => exampleJson('no block'), /no json block/);
});

test('shape: names and nesting must match, values may differ; list rows match their closest example row', () => {
  assert.deepEqual(shapeDiff({ a: 'x', b: { c: 1 } }, { a: 'other', b: { c: 2 } }), { extra: [], missing: [], kind: [] });
  assert.deepEqual(shapeDiff({ a: 'x' }, { a: 'x', z: 1 }).extra, ['z']);
  assert.deepEqual(shapeDiff({ a: 'x', b: 'y' }, { a: 'x' }).missing, ['b']);
  assert.deepEqual(shapeDiff({ a: { b: 1 } }, { a: 'flat' }).kind, ['a is not a page']);
  const rows: Array<Record<string, string | number | string[]>> = [{ kind: 'Count', n: 1 }, { kind: 'List', items: [] }];
  assert.deepEqual(shapeDiff({ list: rows }, { list: [{ kind: 'Count', n: 3 }] }), { extra: [], missing: [], kind: [] });
  assert.deepEqual(shapeDiff({ list: [] }, { list: [{ anything: 1 }] }).extra, [], 'an empty example list takes any rows');
});

test('a template is its example files merged, a sub-example placed at its list', () => {
  const files: Record<string, string> = { 'a.md': md({ x: 1, list: [{ kind: 'Connector' }] }), 'b.md': md({ kind: 'ReportDefinition', name: 'R' }) };
  assert.deepEqual(templateOf([{ file: 'a.md' }, { file: 'b.md', at: 'list[]' }], file => files[file]), { x: 1, list: [{ kind: 'ReportDefinition', name: 'R' }] });
});

test('schema: types, enums and if/then conditions; required keys are listed separately', () => {
  const schema = { type: 'object', required: ['pxObjClass', 'a'], properties: { a: { type: 'string', enum: ['x', 'y'] }, n: { $ref: '#/$defs/N' } }, $defs: { N: { type: 'integer' } },
    allOf: [{ if: { properties: { a: { const: 'x' } }, required: ['a'] }, then: { properties: { n: { const: 1 } } } }] };
  assert.deepEqual(schemaProblems(schema as never, { a: 'x', n: 1 }), { problems: [], required: ['pxObjClass'] });
  assert.match(schemaProblems(schema as never, { a: 'z' }).problems[0], /"z" is not one of/);
  assert.match(schemaProblems(schema as never, { a: 'x', n: 2 }).problems.join(), /the schema wants 1/);
  assert.match(schemaProblems(schema as never, { a: 'y', n: 'two' }).problems.join(), /string, the schema wants integer/);
});

test('the real builders against stand-in examples: an added key fails, a key Pega lists as justified passes', () => {
  useFiles({ 'rules-rule-obj-property/schema/s.json': JSON.stringify({ type: 'object', properties: {} }), 'rules-rule-obj-property/examples/stub.md': md({ pyPropertyName: 'X' }) });
  const read = (file: string) => file.endsWith('.json') ? JSON.stringify({ type: 'object', properties: {} }) : ({ 'rules-rule-obj-property/examples/stub.md': md({ pyPropertyName: 'X', pyLabel: 'L', pyClassName: 'C', pyPropertyMode: 'String', pyStringType: 'Text', pyStreamName: 'pxTextInput', pyDescription: 'd' }) } as Record<string, string>)[file] ?? '';
  const ok = checkAll(read, [{ name: 'text', skill: 'rules-rule-obj-property', template: [{ file: 'rules-rule-obj-property/examples/stub.md' }], built: { pyPropertyName: 'A', pyLabel: 'A', pyClassName: 'C', pyPropertyMode: 'String', pyStringType: 'Text', pyMaxLength: '256', pyStreamName: 'pxTextInput', pyDescription: 'd' } }]);
  assert.equal(ok.failed, 0, ok.lines.join('\n'));
  assert.match(ok.lines.join('\n'), /ok, adds pyMaxLength/);
  const bad = checkAll(read, [{ name: 'text', skill: 'rules-rule-obj-property', template: [{ file: 'rules-rule-obj-property/examples/stub.md' }], built: { pyPropertyName: 'A', pyLabel: 'A', pyClassName: 'C', pyPropertyMode: 'String', pyStringType: 'Text', pyStreamName: 'pxTextInput', pyInvented: 'x' } }]);
  assert.equal(bad.failed, 1);
  assert.match(bad.lines.join('\n'), /adds pyInvented[\s\S]*leaves out pyDescription/);
});

test('a justified extra key holds for the examples it is listed for only, never for the whole rule type', () => {
  const schema = JSON.stringify({ type: 'object', properties: {} });
  useFiles({ 'rules-rule-obj-property/schema/s.json': schema });
  const read = (file: string) => file.endsWith('.json') ? schema : md({ pyPropertyName: 'X', pyStringType: 'Integer' });
  const built = { pyPropertyName: 'A', pyStringType: 'Integer', pyMaxLength: '256' };
  // pyMaxLength is justified for text examples (stub, text-textarea…), not for integer.
  const integer = checkAll(read, [{ name: 'integer', skill: 'rules-rule-obj-property', template: [{ file: 'rules-rule-obj-property/examples/integer.md' }], built }]);
  assert.equal(integer.failed, 1, integer.lines.join('\n'));
  assert.match(integer.lines.join('\n'), /adds pyMaxLength \(not in the example\)/);
  assert.equal(checkAll(read, [{ name: 'stub', skill: 'rules-rule-obj-property', template: [{ file: 'rules-rule-obj-property/examples/stub.md' }], built }]).failed, 0);
  for (const [key, source] of Object.entries(JUSTIFIED.extra)) {
    assert.match(key, /^rules-[a-z-]+\/examples\/[a-z0-9/-]+:\S+$/, key);
    assert.match(source, /(SKILL\.md|\.json|\.md):\d+/, `${key}: a source with its place`);
  }
});

test('a schema problem Pega\'s own example shares is a conflict in Pega\'s skills, reported but not failed', () => {
  const schema = { type: 'object', properties: { pyStringType: { type: 'string', enum: ['Text'] } } };
  useFiles({ 'rules-rule-obj-property/schema/s.json': JSON.stringify(schema) });
  const read = (file: string) => file.endsWith('.json') ? JSON.stringify(schema) : md({ pyStringType: 'TimeOfDay' });
  const result = checkAll(read, [{ name: 'time', skill: 'rules-rule-obj-property', template: [{ file: 'rules-rule-obj-property/examples/time-only.md' }], built: { pyStringType: 'TimeOfDay' } }]);
  assert.equal(result.failed, 0);
  assert.match(result.lines.join('\n'), /example and schema disagree/);
});
