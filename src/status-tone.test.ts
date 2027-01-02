import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// The live table's status colours (src/runtime/StudioData.tsx `tone`), read from the file every live target ships.
const source = /function tone\(status: string\): string (\{[\s\S]*?\n\})/.exec(readFileSync('src/runtime/StudioData.tsx', 'utf8'))![1];
const tone = new Function('status', source) as (status: string) => string;

test('a live status: refused and cancelled cases are never shown as good news', () => {
  for (const status of ['Resolved-Rejected', 'Resolved-Cancelled', 'Resolved-Withdrawn', 'Failed', 'Overdue']) assert.equal(tone(status), 'sd-bad', status);
  for (const status of ['Resolved-Completed', 'Resolved-Approved', 'Active', 'Paid and closed']) assert.equal(tone(status), 'sd-ok', status);
  for (const status of ['Inactive', 'Incomplete', 'Not approved', 'Pending-Approval', 'New', 'Open']) assert.equal(tone(status), 'sd-warn', status);
  assert.equal(tone('Draft'), 'sd-neutral');
});

/** The word lists of the parts bound to a case value (badge, banner) and of case lists: the first list that matches wins. */
const shipped = readFileSync('src/pega-bound-display.ts', 'utf8');
const lists = [...shipped.matchAll(/(?:WORDS|words): Array<\[RegExp, \w+\]> = (\[\[.*?\]\]);/g)].map(found => (new Function(`return ${found[1].replaceAll('\\\\', '\\')}`) as () => Array<[RegExp, string]>)());
const variant = new Function('value', /function statusVariant\(value: string\): [^{]*(\{[\s\S]*?\n\})/.exec(readFileSync('src/runtime/StudioCaseLive.tsx', 'utf8'))![1]) as (value: string) => string;
test('a badge, banner or case list bound to a status: no bad ending in green', () => {
  assert.equal(lists.length, 3);
  const readers = [...lists.map(list => (status: string) => list.find(([words]) => words.test(status))?.[1]), variant];
  for (const read of readers) {
    for (const status of ['Resolved-Rejected', 'Resolved-Cancelled', 'Resolved-Withdrawn', 'Disapproved', 'Resolved-Fraud']) assert.equal(read(status), 'urgent', status);
    for (const status of ['Resolved-Completed', 'Approved']) assert.equal(read(status), 'success', status);
    for (const status of ['Not yet approved', 'Incomplete', 'Resolved-Duplicate']) assert.notEqual(read(status), 'success', status);
  }
});
