import assert from 'node:assert/strict';
import test from 'node:test';
import { currentServer, parseServers, serverNotes, recordsByServer, serverOrigin } from './publish-servers.ts';
import { parsePublishRecord } from './publish-kinds.ts';
import type { PublishRecord } from './publish-kinds.ts';
import { guardrailReport, reportMarkdown, reportSummary } from './guardrail-report.ts';
import { publishRecords, recordPublish } from './store.ts';

const A = 'https://a.example.com', B = 'https://b.example.com';
const record = (more: Partial<PublishRecord> = {}): PublishRecord => ({ designId: 'd', kind: 'form', designName: 'Claim', whole: true, selection: [], bindings: [], at: 5, ruleset: 'Two', rulesetVersion: '01-01-02', ...more });

const sent = (more: Partial<PublishRecord> = {}) => { const { bindings: _bindings, ...kept } = record(more); return kept; };

test('a server is kept by its address only, and unusable notes are dropped', () => {
  assert.equal(serverOrigin('https://A.example.com/prweb/'), A);
  for (const bad of ['', 'not a server', 'javascript:alert(1)', undefined]) assert.equal(serverOrigin(bad), '');
  assert.equal(currentServer(() => JSON.stringify({ server: `${A}/prweb` })), A);
  assert.equal(currentServer(() => 'broken'), '');
  assert.deepEqual(parseServers({ [A]: { ...sent({ at: 3 }), extra: 1 }, junk: sent(), [B]: { at: 'x' } }, parsePublishRecord), { [A]: sent({ at: 3 }) });
  assert.equal(parseServers({}, parsePublishRecord), undefined);
  assert.deepEqual(parsePublishRecord({ ...record(), servers: { [A]: sent({ at: 3 }), bad: 1 } })!.servers, { [A]: sent({ at: 3 }) });
});

test('records split by server: this one with its own ruleset and time, older ones unknown, the rest elsewhere', () => {
  const records = { Both: record({ servers: { [A]: sent({ at: 2, ruleset: 'One', rulesetVersion: '01-01-01', kind: 'widget' }), [B]: sent({ library: { name: 'L_B', version: '1.0.0' } }) }, library: { name: 'L_B', version: '1.0.0' } }), OnlyB: record({ servers: { [B]: sent() } }), Old: record() };
  const split = recordsByServer(records, `${A}/prweb`);
  assert.deepEqual([Object.keys(split.here), Object.keys(split.unknown), Object.keys(split.other)], [['Both'], ['Old'], ['OnlyB']]);
  assert.deepEqual([split.here.Both.ruleset, split.here.Both.at, split.here.Both.library, split.here.Both.kind], ['One', 2, undefined, 'widget'], 'as published there, not the later publish to the other server');
  assert.equal(Object.keys(recordsByServer(records, '').here).length, 3, 'no server: nothing is told apart');
});

test('the guardrail report counts only this server, says what it left out and what it cannot place, and names no server', () => {
  const records = { Studio_Forms_Here: record({ servers: { [A]: sent({ at: 2 }) } }), Studio_Forms_There: record({ servers: { [B]: sent({ at: 2 }) } }), Studio_Forms_Old: record() };
  const input = { records, design: () => null, flows: [], server: A };
  const report = guardrailReport(input);
  assert.deepEqual(report.rows.map(row => row.key), ['Studio_Forms_Here', 'Studio_Forms_Old']);
  assert.deepEqual([report.elsewhere, report.unplaced], [1, ['Studio_Forms_Old']]);
  assert.match(reportSummary(report), /^2 custom component rules published from this browser to this Pega server\. 1 of them was published before .* 1 more went to other servers and is not counted\./);
  const markdown = reportMarkdown(report);
  assert.match(markdown, /Not certain to be on this server/);
  assert.doesNotMatch(markdown, /There|example\.com/);
  const use = [{ view: 'Report', className: 'C', ruleType: 'Rule-UI-View', ruleSet: 'R', ruleSetVersion: '1', as: 'template' } as never];
  const read = guardrailReport({ ...input, usage: { Studio_Forms_Here: [], Studio_Forms_Old: use } });
  assert.deepEqual([read.unplaced, read.usageRead], [[], true], 'a view here uses it, so it is here');
  const all = guardrailReport({ ...input, server: undefined });
  assert.equal(all.rows.length, 3);
  assert.match(reportSummary(all), /^3 custom component rules published from this browser\. Check usage/);
});

test('publishing to a second server keeps the first, and an older publish is never lost', () => {
  const stored = new Map<string, string>();
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value), removeItem: (key: string) => void stored.delete(key) } });
  try {
    const { at: _at, ...item } = record();
    stored.set('constellation-studio.pega', JSON.stringify({ server: `${A}/prweb` })); recordPublish('Studio_Forms_Claim', item);
    stored.set('constellation-studio.pega', JSON.stringify({ server: B })); recordPublish('Studio_Forms_Claim', item);
    assert.deepEqual(Object.keys(publishRecords().Studio_Forms_Claim.servers!).sort(), [A, B]);
    assert.deepEqual(serverNotes(undefined, '', record()), {}, 'no server: nothing noted');
    // Published before servers were noted (really on A), then again to B: on A it stays listed as not certain.
    stored.set('constellation-studio.published', JSON.stringify({ Studio_Forms_Old: record({ ruleset: 'First' }) }));
    recordPublish('Studio_Forms_Old', item);
    const split = recordsByServer(publishRecords(), A);
    assert.deepEqual([Object.keys(split.unknown), Object.keys(split.other), split.unknown.Studio_Forms_Old.ruleset], [['Studio_Forms_Old'], [], 'First']);
    assert.deepEqual(Object.keys(recordsByServer(publishRecords(), B).here), ['Studio_Forms_Old']);
    recordPublish('Studio_Forms_Old', item);
    assert.equal(publishRecords().Studio_Forms_Old.earlier!.ruleset, 'First', 'kept through later publishes');
  } finally { if (before) Object.defineProperty(globalThis, 'localStorage', before); else delete (globalThis as { localStorage?: unknown }).localStorage; }
});
