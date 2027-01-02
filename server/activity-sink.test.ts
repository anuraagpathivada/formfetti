import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { collectorBody, deliver, fileNameFor, readBatch, sinkSettings, writeFiles } from './activity-sink.ts';
import { activityTrusted } from '../src/activity-server.ts';
import { tempDir } from '../src/temp-dirs.ts';

const who = { actor: 'user-1', instance: 'studio-a', version: '1.2.3' };
const entry = (extra: Record<string, unknown> = {}) => ({ at: Date.parse('2026-12-03T15:20:00Z'), area: 'publish', status: 'error', title: 'Publish X', detail: 'Bearer abc.def refused', ms: 12.4, ...extra });

test('a batch keeps only known fields, adds who and where, cleans again, and refuses what is not a batch', () => {
  const [record, ...rest] = readBatch({ tab: 'tab-12345678', entries: [entry(), { area: 'nope', status: 'ok', title: 'x', at: 1 }, entry({ secret: 'x' })] }, who);
  assert.equal(rest.length, 1);
  assert.deepEqual(record, { ts: '2026-12-03T15:20:00.000Z', source: 'constellation-studio', kind: 'activity', area: 'publish', status: 'error', title: 'Publish X', detail: 'Bearer <hidden> refused', ms: 12, tab: 'tab-12345678', actor: 'user-1', instance: 'studio-a', version: '1.2.3' });
  assert.equal('secret' in rest[0], false);
  assert.throws(() => readBatch({ entries: [] }, who), /tab ID/);
  assert.throws(() => readBatch({ tab: 'tab-12345678', entries: Array(201).fill(entry()) }, who), /1 to 200/);
});

test('rolling files: per day or per N hours, a next part at the size cap, old files removed', () => {
  const at = new Date('2026-12-03T15:20:00Z');
  assert.equal(fileNameFor(at, 24), 'activity-2026-12-03.jsonl');
  assert.equal(fileNameFor(at, 5), 'activity-2026-12-03T15.jsonl');
  assert.equal(fileNameFor(new Date('2026-12-03T04:59:00Z'), 5), 'activity-2026-12-03T00.jsonl');
  const dir = tempDir('activity-');
  writeFileSync(path.join(dir, 'activity-2026-11-01.jsonl'), '{}\n');
  writeFileSync(path.join(dir, 'notes.txt'), 'kept');
  const records = readBatch({ tab: 'tab-12345678', entries: [entry(), entry(), entry()] }, who);
  const size = Buffer.byteLength(`${JSON.stringify(records[0])}\n`);
  const written = writeFiles(records, { dir, rotateHours: 24, maxBytes: size * 2, keepDays: 14 }, at);
  assert.deepEqual(written, ['activity-2026-12-03.jsonl', 'activity-2026-12-03.1.jsonl']);
  assert.deepEqual(readdirSync(dir).sort(), ['activity-2026-12-03.1.jsonl', 'activity-2026-12-03.jsonl', 'notes.txt']);
  assert.equal(readFileSync(path.join(dir, 'activity-2026-12-03.jsonl'), 'utf8').trim().split('\n').length, 2);
});

test('settings come from the environment; a collector needs https; Splunk HEC and JSON bodies', async () => {
  const settings = sinkSettings({ STUDIO_ACTIVITY_ROTATE_HOURS: '5', STUDIO_ACTIVITY_MAX_MB: '2', STUDIO_ACTIVITY_KEEP_DAYS: '30', STUDIO_ACTIVITY_HTTP_URL: 'https://splunk.example.com:8088/services/collector', STUDIO_ACTIVITY_HTTP_TOKEN: 't0k' }, { dir: '/tmp/x' });
  assert.deepEqual([settings.dir, settings.rotateHours, settings.maxBytes, settings.keepDays, settings.httpFormat, settings.stdout], ['/tmp/x', 5, 2 * 1024 * 1024, 30, 'splunk-hec', false]);
  assert.equal(sinkSettings({ STUDIO_ACTIVITY_HTTP_URL: 'http://collector.example.com/x' }).httpUrl, '');
  const records = readBatch({ tab: 'tab-12345678', entries: [entry()] }, who);
  const hec = JSON.parse(collectorBody(records, 'splunk-hec'));
  assert.deepEqual([hec.sourcetype, hec.host, hec.event.title, hec.time], ['constellation-studio:activity', 'studio-a', 'Publish X', Date.parse('2026-12-03T15:20:00Z') / 1000]);
  assert.equal(JSON.parse(collectorBody(records, 'json'))[0].title, 'Publish X');
  const sent: { url: string; init: RequestInit }[] = [];
  await deliver(records, { ...settings, dir: '' }, (async (url: string, init: RequestInit) => { sent.push({ url, init }); return new Response('{}'); }) as typeof fetch);
  assert.equal(sent[0].url, 'https://splunk.example.com:8088/services/collector');
  assert.equal((sent[0].init.headers as Record<string, string>).authorization, 'Splunk t0k');
});

test('only the studio page on this computer may send its activity', () => {
  const ok = { method: 'POST', headers: { host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173', 'sec-fetch-site': 'same-origin', 'x-studio-activity': '1' } };
  assert.equal(activityTrusted(ok, ['127.0.0.1:5173']), true);
  assert.equal(activityTrusted({ ...ok, headers: { ...ok.headers, origin: 'https://evil.example' } }, ['127.0.0.1:5173']), false);
  assert.equal(activityTrusted({ ...ok, headers: { ...ok.headers, 'x-studio-activity': undefined } }, ['127.0.0.1:5173']), false);
  assert.equal(activityTrusted({ ...ok, headers: { ...ok.headers, origin: undefined } }, ['127.0.0.1:5173']), false);
});
