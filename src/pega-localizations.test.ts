import test from 'node:test';
import assert from 'node:assert/strict';
import { localizedWords, withLocalizations } from './pega-localizations.ts';
import { createDesign, createNode, exportFormTemplate } from './studio.ts';

test("Pega's localizations.json format: {fields: {word: word}}, packaged only when there are words", () => {
  const files = { 'config.json': JSON.stringify({ defaultConfig: { label: 'Recipe', value: '@P .Name', helperText: '' } }), 'index.tsx': `const a = t('Save'); const b = view.t("Say \\"hi\\""); const c = t('{1} of {2}', [1, 2]); const d = t('It\\'s'); recordWords(row, "Open");`, 'demo.stories.tsx': "t('Story only')" };
  assert.deepEqual(localizedWords(files), ['{1} of {2}', 'It\'s', 'Open', 'Recipe', 'Save', 'Say "hi"']);
  const out = withLocalizations(files);
  assert.deepEqual(JSON.parse(out['localizations.json']), { fields: { '{1} of {2}': '{1} of {2}', "It's": "It's", Open: 'Open', Recipe: 'Recipe', Save: 'Save', 'Say "hi"': 'Say "hi"' } });
  assert.equal(withLocalizations({ 'config.json': '{}', 'index.tsx': 'const x = 1;' })['localizations.json'], undefined);
  const own = { ...files, 'localizations.json': '{"fields":{}}' };
  assert.equal(withLocalizations(own), own, 'a component that brings its own file keeps it');
});

test('a generated form template lists its designed words and the field runtime words', () => {
  const design = createDesign('blank');
  design.root.children = [{ ...createNode('heading'), text: 'Recipe details' }, { ...createNode('input'), text: 'Recipe title', property: 'RecipeTitle' }];
  const files = exportFormTemplate(design, {}, { organization: 'Qa', library: 'Forms', name: 'Loc', label: 'Loc', columns: 1 });
  const fields = JSON.parse(withLocalizations(files)['localizations.json']).fields;
  assert.equal(fields['Recipe details'], 'Recipe details');
  assert.ok(fields['Invalid value.'], 'a field runtime message is listed');
  // Live 2026-12-04 (QA Forum Items, captured from the publish build): the field labels (prefixed settings such as
  // "field1a2bLabel") and the rules runtime's "{1} is required." were missing.
  assert.equal(fields['Recipe title'], 'Recipe title', 'a drawn field\'s label setting');
  assert.equal(fields['{1} is required.'], '{1} is required.', 'the rules runtime message');
});

test("the designer's own rule words (Warn when message, a check's message) are listed too", () => {
  // Seen live 2026-12-08: Studio_Forms_QAWarn1208's localizations.json (read back from Pega) lacked its warning text,
  // which the template translates at run time (src/rules.ts fieldWarning) but writes as data in RULES.
  const design = createDesign('blank');
  const input = { ...createNode('input'), text: 'Validation notes', property: 'ValidationNotes', rules: { warn: { match: 'all' as const, when: [{ property: 'ValidationNotes', op: 'is' as const, value: 'warn' }] }, warnMessage: 'These notes say warn', check: { minLength: 3, message: 'Write at least three letters' } } };
  design.root.children = [input];
  for (const mode of ['editable', 'pega'] as const) {
    const files = exportFormTemplate(design, {}, { organization: 'Qa', library: 'Forms', name: 'Loc', label: 'Loc', columns: 1, mode });
    const words = localizedWords(files);
    if (!Object.values(files).some(text => text.includes('const RULES'))) continue;
    assert.ok(words.includes('These notes say warn'), `${mode}: the warning text`);
    assert.ok(words.includes('Write at least three letters'), `${mode}: the check's own message`);
  }
  // Multi-line (the React export writes RULES with indentation).
  const pretty = { 'config.json': '{}', 'index.tsx': `const RULES: Record<string, FieldRules> = ${JSON.stringify({ a: { warnMessage: 'Pretty warning' } }, null, 2)};\nexport default 1;\n` };
  assert.deepEqual(localizedWords(pretty), ['Pretty warning']);
});

test('the words of a closed section are in localizations.json (translated live in portal and runner, 2027-01-02)', async () => {
  const { STUDIO_FOLD_TSX } = await import('./runtime/studio-fold-source.ts');
  const words = localizedWords({ 'StudioFold.tsx': STUDIO_FOLD_TSX });
  assert.ok(words.includes('to correct') && words.includes('to fill in'), words.join(', '));
});
