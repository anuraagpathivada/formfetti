// localizations.json for a published component (backlog item 7, 2026-12-04). Pega's documentation ("Localizing a
// standalone Constellation DX component", docs.pega.com constellation-dx-components): integrate with the localization
// APIs AND externalize the component's static strings into a localizations.json in the component's root folder,
// {"fields": {"Edit": "Edit"}}, so it is packaged with the component when it is published. Pega's publish tool adds the
// file to the component's package next to config.json (@pega/dx-component-builder-sdk src/tasks/publish/helper.js).
// The generated components already translate at run time (getLocalizationService().getLocalizedText): this file lists
// the same words, so Pega knows them and its Localization wizard can offer them for translation.

// A translate call with a literal first argument: t('…'), view.t("…"), getLocalizedText('…'), recordWords(x, "…"), and
// the rules runtime's translate('…') / say('…') / fail('…') (src/rules.ts valueProblem: "{1} is required.").
const CALLS = /(?:(?<![\w$])(?:t|translate|say|fail)|getLocalizedText)\(\s*('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*")|recordWords\([^,()]+,\s*("(?:[^"\\\n]|\\.)*")/g;
// Settings whose default is shown as words and passed through the component's translate function.
const WORD_SETTINGS = new Set(['label', 'helperText', 'placeholder', 'info', 'title', 'heading', 'validatemessage', 'upperValidatemessage', 'emptyMessage']);
// A template names each drawn field's settings with the field's prefix ("field1a2bLabel"): the same words, translated by
// the field (t(props.label || …), src/pega-fields.ts).
const WORD_SUFFIXES = [...WORD_SETTINGS].map(name => name[0].toUpperCase() + name.slice(1));
const wordSetting = (name: string) => WORD_SETTINGS.has(name) || WORD_SUFFIXES.some(suffix => name.length > suffix.length && name.endsWith(suffix));

function unquote(literal: string): string {
  const inner = literal.slice(1, -1);
  if (literal[0] === '"') { try { return JSON.parse(literal); } catch { return inner; } }
  return inner.replace(/\\(['"\\])/g, '$1').replace(/\\n/g, '\n');
}

/** The words a component looks up through Pega's localization, from its source files and its settings' defaults. */
export function localizedWords(files: Record<string, string>): string[] {
  const words = new Set<string>();
  for (const [name, text] of Object.entries(files)) {
    if (!/\.(tsx|ts)$/.test(name) || /\.(stories|test)\.tsx?$|^mock\.ts$/.test(name)) continue;
    for (const match of text.matchAll(CALLS)) {
      const word = unquote(match[1] ?? match[2]).trim();
      if (word && !/^\{\d+\}$/.test(word)) words.add(word);
    }
  }
  // The designer's own words in the template's rules (src/rules.ts): the "Warn when" message and a value check's own
  // message, translated at run time (fieldWarning / valueProblem) but written as data, not as a literal call (seen
  // live 2026-12-08: Studio_Forms_QAWarn1208's localizations.json lacked "QA warn: these notes say warn").
  for (const [name, text] of Object.entries(files)) {
    if (!/\.tsx?$/.test(name)) continue;
    const match = /const RULES: [^=]+= (\{[\s\S]*?\});\r?\n/.exec(text);
    if (!match) continue;
    try {
      for (const rules of Object.values(JSON.parse(match[1]) as Record<string, { warnMessage?: unknown; check?: { message?: unknown } }>)) {
        for (const word of [rules?.warnMessage, rules?.check?.message]) if (typeof word === 'string' && word.trim()) words.add(word.trim());
      }
    } catch { /* not the studio's rules table */ }
  }
  try {
    const config = JSON.parse(files['config.json'] ?? '{}');
    for (const [name, value] of Object.entries(config.defaultConfig ?? {})) {
      if (wordSetting(name) && typeof value === 'string' && value.trim() && !value.startsWith('@')) words.add(value.trim());
    }
  } catch { /* no config: nothing more to list */ }
  return [...words].sort((a, b) => a.localeCompare(b));
}

/** The component's files with Pega's localizations.json added (kept as it is when the component brings its own). */
export function withLocalizations(files: Record<string, string>): Record<string, string> {
  if (files['localizations.json'] || !files['config.json']) return files;
  const words = localizedWords(files);
  if (!words.length) return files;
  return { ...files, 'localizations.json': `${JSON.stringify({ fields: Object.fromEntries(words.map(word => [word, word])) }, null, 2)}\n` };
}
