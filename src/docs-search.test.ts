import { test } from 'node:test';
import assert from 'node:assert/strict';
import { citations, excerpt, loadDocsIndex, searchDocs, tokens } from './docs-search.ts';
import type { DocSection } from './docs-search.ts';

const sections: DocSection[] = [
  { page: 'publishing.html', pageTitle: 'Publishing', heading: 'After republishing: save the application rule once', anchor: 'after-republishing', text: 'Pega loads a component from an address with the application rule time; browsers keep it for 7 days. Save the application rule once.' },
  { page: 'designing.html', pageTitle: 'Designing', heading: 'Activity log', anchor: 'activity-log', text: 'The log button in the left rail opens the activity log: what the studio did and what Pega answered.' },
  { page: 'exports.html', pageTitle: 'Exports', heading: 'React app', anchor: 'react-app', text: 'Export a standalone React app on a Pega backend.' },
];
const base = 'https://docs.example';

test('the docs search ranks the section that answers the question first and links to its heading', () => {
  assert.deepEqual(tokens('Why does my republished component still look old?'), ['republish', 'component', 'still', 'look', 'old']);
  const [first] = searchDocs(sections, 'republished component looks old', base);
  assert.equal(first.section.anchor, 'after-republishing');
  assert.equal(first.url, 'https://docs.example/publishing.html#after-republishing');
  assert.equal(searchDocs(sections, 'activity log', base)[0].section.page, 'designing.html');
  assert.deepEqual(searchDocs(sections, 'the a of', base), []);
  assert.match(excerpt(sections[0].text, 'browsers'), /browsers keep it/);
});

test('a heading that is the question beats a section that only repeats its words', () => {
  const more: DocSection[] = [...sections,
    { page: 'case.html', pageTitle: 'Case', heading: 'Settings', anchor: 'settings', text: 'Run in Pega. Run in Pega again. Pega runs. Run Pega.' },
    { page: 'run.html', pageTitle: 'Try a design', heading: 'Run in Pega', anchor: 'run-in-pega', text: 'Opens a second page with a real case, drawn by the official React SDK, with your design on the step that it fits, and saves what you type when you submit.' }];
  assert.equal(searchDocs(more, 'run in pega', base)[0].section.anchor, 'run-in-pega');
});

test('citations keep only the numbers that were sent; the index keeps only well-formed public sections', async () => {
  const hits = searchDocs(sections, 'application rule activity log react', base);
  assert.deepEqual(citations('Do this [1] and that [2]; ignore [9] and [1].', hits).map(hit => hit.section.anchor), [hits[0].section.anchor, hits[1].section.anchor]);
  const fetcher = (async () => new Response(JSON.stringify({ version: 1, sections: [...sections, { page: 'javascript:alert(1)', pageTitle: 'x', heading: 'x', anchor: 'x', text: 'x' }, { page: 'ok.html', anchor: 'a"b', pageTitle: 'x', heading: 'x', text: 'x' }] }))) as typeof fetch;
  assert.equal((await loadDocsIndex(base, fetcher)).length, 3);
});
