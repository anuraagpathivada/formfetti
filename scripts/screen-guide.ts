/**
 * Writes screens/PARTS.md, the parts and themes an AI tool reads (server/own-tool-guide.ts), from the studio's own
 * catalogue, so it cannot fall behind. A test compares it with this text.
 *   npm run guide:screens
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describePart } from '../src/ai-design.ts';
import { partLevel } from '../src/pega-support.ts';
import { toneKinds, valueLabels } from '../src/inspector-labels.ts';
import { optionSchema } from '../src/rich.ts';
import { SAMPLE_OPTIONS, screenKinds } from '../src/screen-file.ts';
import { catalogue, containers, createNode, fieldKinds } from '../src/studio.ts';
import { themes } from '../src/themes.ts';

const MARK = { pega: 'Pega', custom: 'Custom', app: 'App only', mockup: 'Mockup' } as const;
export function partsGuide(): string {
  const groups = [...new Set(catalogue.filter(item => (screenKinds as readonly string[]).includes(item.kind)).map(item => item.group))];
  const line = (kind: (typeof screenKinds)[number]) => describePart(kind).replace(/^- (\S+) /, (_, name: string) => `- \`${name}\`${containers.has(kind) ? ' (holds parts)' : ''} **${MARK[partLevel({ ...createNode(kind), property: fieldKinds.has(kind) ? 'Name' : '' }).level]}** `)
    .replace(/ \(([^()]+), [^()]+\):/, ' ($1):')
    + (valueLabels[kind] ? ` Its \`value\`: ${valueLabels[kind][0].toLowerCase()}${valueLabels[kind][3] === '%' ? ' in %' : ''}.` : '') + (toneKinds.has(kind) ? ' Takes a `tone`.' : '') + (SAMPLE_OPTIONS[kind] ? ` Always set \`${SAMPLE_OPTIONS[kind]}\`.` : '');
  /** The first sentence of the studio's help, without where a person clicks: a file has no such place. */
  const first = (help: string) => (/^.+?(?<!e\.g)[.](?=\s+[A-Z(]|$)/s.exec(help.replace(/^Optional: /, '').replace(/\s*\((?:Options|Basics)[^)]*\)/g, ''))?.[0] ?? help).replaceAll('Supporting text', '`detail`');
  // Options that take text, each explained once (the same option means the same on every part).
  const words = new Map<string, string>();
  for (const kind of screenKinds) for (const def of optionSchema[kind] ?? []) if (def.type === 'text' && !words.has(def.key)) words.set(def.key, `- \`${def.key}\` (${def.label})${def.placeholder ? `, such as \`${def.placeholder.replace(/^e\.g\. /, '')}\`` : ''}${def.help ? `: ${def.key === 'target' || def.key === 'cellTones' ? def.help : first(def.help)}` : ''}`);
  return `<!-- Written by npm run guide:screens from the studio's catalogue. Do not edit. -->

# Parts and themes

Each line: the part, where it comes from, what it is, an example of its text and detail, its
options. Write options as JSON: \`{ "columns": 2, "sortable": true, "type": "bar" }\`. An option you leave out keeps its usual value.

- **Pega**: Pega's own field or control. Prefer these on a step form.
- **Custom**: drawn by the studio's component. Infinity '26 shows a guardrail warning for each published component.
- **App only**: works in the exported app, not inside Pega.
- **Mockup**: a picture of an idea. It does nothing when published.

${groups.map(group => `## ${group}\n\n${screenKinds.filter(kind => catalogue.find(item => item.kind === kind)?.group === group).map(line).join('\n')}`).join('\n\n')}

## Themes

${themes.map(theme => `- \`${theme.id}\`: ${theme.label}${theme.dark ? ', dark' : ''}`).join('\n')}

## Options that take text

${[...words.values()].join('\n')}
`;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const folder = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'screens');
  writeFileSync(path.join(folder, 'PARTS.md'), partsGuide());
  console.log(`Written: PARTS.md in ${folder}`);
}
