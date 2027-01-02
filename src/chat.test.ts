import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDesign, createNode, parseDesign } from './studio.ts';
import { chatFields, chatSpec } from './chat.ts';
import { exportReactApp } from './react-export.ts';
import { checkDesign } from './guidelines.ts';
import { resolveTheme } from './themes.ts';
import { STUDIO_CHAT_TSX } from './runtime/studio-chat-source.ts';

function conversation() {
  const chat = createNode('conversation');
  const name = { ...createNode('input'), text: 'Recipe title', property: 'RecipeTitle', required: true };
  const cuisine = { ...createNode('select'), text: 'Cuisine', detail: 'Italian\nThai\nBritish' };
  const oven = { ...createNode('checkbox'), text: 'Oven needed' };
  const time = { ...createNode('slider'), text: 'Cooking time' };
  const upload = { ...createNode('fileupload'), text: 'Photo', property: 'Photo' };
  chat.children = [name, cuisine, oven, time, upload];
  return chat;
}

test('a conversation asks its fields one at a time, typed for the chat', () => {
  const fields = chatFields(conversation());
  assert.deepEqual(fields.map(field => [field.property, field.type, field.required]), [['RecipeTitle', 'text', true], ['Cuisine', 'choice', false], ['OvenNeeded', 'yesno', false], ['CookingTime', 'number', false], ['Photo', 'file', false]]);
  assert.deepEqual(fields[1].options, ['Italian', 'Thai', 'British']);
  // An upload area becomes an attachment question.
  const spec = chatSpec(conversation(), resolveTheme({ theme: 'constellation', radius: 10, primary: '' }), 10);
  assert.equal(spec.assistant, 'Assistant');
  assert.match(spec.colors.primary, /^#/);
});

test('conversation designs validate, export as the shared chat runtime and still list their fields', () => {
  const design = createDesign('blank');
  design.root.children = [conversation()];
  const parsed = parseDesign(JSON.parse(JSON.stringify(design)));
  assert.equal(parsed.root.children[0].kind, 'conversation');
  const files = exportReactApp(parsed);
  assert.match(files['src/StudioView.tsx'], /<StudioChat \{\.\.\.CHAT\[/);
  assert.match(files['src/StudioView.tsx'], /import \{ StudioChat(, fillAttachmentField)? \} from '\.\/StudioChat';/);
  assert.equal(files['src/StudioChat.tsx'], STUDIO_CHAT_TSX);
  assert.ok(JSON.parse(files['fields.json']).some((field: { property: string }) => field.property === '.RecipeTitle'));
  checkDesign(parsed, { colors: resolveTheme(parsed.theme) });
});

test('a conversation scrolls and takes focus only once the person uses it, never when the step opens (live RC-15002)', () => {
  const source = readFileSync(new URL('./runtime/StudioChat.tsx', import.meta.url), 'utf8');
  assert.match(source, /useEffect\(\(\) => \{ if \(engaged\.current\) end\.current\?\.scrollIntoView/);
  assert.match(source, /useEffect\(\(\) => \{ if \(focus\) first\.current\?\.focus\(\); \}, \[\]\)/);
  assert.match(source, /focus=\{engaged\.current\}/);
  assert.match(source, /const moveOn = \(field: ChatField\) => \{\n    engaged\.current = true;/);
});

test('the chat runtime copies match the source', () => {
  const source = readFileSync(new URL('./runtime/StudioChat.tsx', import.meta.url), 'utf8');
  assert.equal(STUDIO_CHAT_TSX, source);
  assert.equal(readFileSync(new URL('../pega-runner/src/studio/StudioChat.tsx', import.meta.url), 'utf8'), source);
});

test('a published FORM template asks a conversation with the runtime, bound through each question\'s field setting', async () => {
  const { exportFormTemplate, templateDefaults } = await import('./studio.ts');
  const design = createDesign('blank');
  design.root = { ...createNode('column'), children: [conversation()] };
  const colors = resolveTheme(design.theme);
  const files = exportFormTemplate(design, colors, templateDefaults(design));
  const index = files['index.tsx'];
  assert.equal(files['StudioChat.tsx'], STUDIO_CHAT_TSX);
  assert.match(index, /import \{ StudioChat(, fillAttachmentField)? \} from '\.\/StudioChat';/);
  assert.match(index, /<StudioChat \{\.\.\.\(\{.*\} as ChatSettings\)\}/);
  // Each answer is read from and written to its question's own template setting (bound in App Studio).
  const config = JSON.parse(files['config.json']);
  const valueSettings = (await import('./pega-fields.ts')).flatSettings(config.properties as { name: string; format: string }[]).filter((property: { name: string; format: string }) => /^field.*Value$/.test(property.name)).map((property: { name: string }) => property.name);
  assert.ok(valueSettings.length >= 4); // the upload area attaches files instead of binding a property
  for (const name of valueSettings) assert.ok(index.includes(`props.${name}`), name);
  assert.match(index, /chatWrite\(getPConnect/);
  assert.match(index, /linkAttachmentsToCase/);
});

// Audit P9: a choice written "Label|value" shows the label and saves only the value (widgets.ts choicesOf rule).
test('conversation choices split "Label|value": labels shown, values saved', () => {
  const chat = createNode('conversation');
  chat.children = [{ ...createNode('radio'), text: 'Cuisine', property: 'CuisineType', detail: 'Italian|ITA\nThai|THA\nBritish' }];
  const [cuisine] = chatFields(chat);
  assert.deepEqual(cuisine.options, ['Italian', 'Thai', 'British']);
  assert.deepEqual(cuisine.values, ['ITA', 'THA', 'British']);
  // Plain lines keep no separate values.
  assert.equal(chatFields(conversation())[1].values, undefined);
});

// Audit P9: every question bound to a property gets the template's Submit check (StudioRule → studioSubmitCheck), its
// rules (chatRule) and value check (chatCheck); an attachment question has no property to check.
test('published conversation: one Submit check per question property, rules and value checks applied', async () => {
  const { exportFormTemplate, templateDefaults } = await import('./studio.ts');
  const design = createDesign('blank');
  const chat = conversation();
  chat.children[0].rules = { visible: { match: 'all', when: [{ property: 'Archived', op: 'unchecked' }] }, check: { minLength: 3 } };
  chat.children[1].property = 'CuisineType';
  design.root.children = [chat];
  const files = exportFormTemplate(design, resolveTheme(design.theme), templateDefaults(design));
  const index = files['index.tsx'];
  const checks = [...index.matchAll(/<StudioRule [^>]*property="(\w+)"[^>]* quiet>\{\(\) => null\}<\/StudioRule>/g)].map(match => match[1]);
  assert.deepEqual(checks, ['RecipeTitle', 'CuisineType', 'OvenNeeded', 'CookingTime']);
  assert.match(index, /ruleOf=\{field => chatRule\(getPConnect, field\.id, /);
  assert.match(index, /check=\{\(field, value, label\) => chatCheck\(field\.id, value, label, t\)\}/);
  assert.match(index, /^import \{ StudioRule, studioChatRule, studioChatCheck \} from '\.\/StudioRule';$/m);
  assert.match(files['StudioRule.tsx'], /function studioSubmitCheck\(/);
  assert.match(index, /"minLength":3/);
  // The conversation re-reads the case when Pega's store changes (drawn through StudioRule).
  assert.match(index, /<StudioRule getPConnect=\{getPConnect\} rules=\{RULES\["[^"]+"\]\} >\{\(\) => \(<section className='studio-native-conversation/);
});
