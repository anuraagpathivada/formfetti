import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { MAX_BACKUPS, backupMiddleware, backupTrusted, validBackup } from './backup-server.ts';
import { designCount, hasWork, snapshotEntries } from './backup.ts';

const headers = { host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173', 'sec-fetch-site': 'same-origin', 'x-studio-backup': '1' };

test('only the studio page may read or write backups', () => {
  assert.equal(backupTrusted({ headers, method: 'POST' }), true);
  assert.equal(backupTrusted({ headers: { ...headers, origin: 'https://evil.example' }, method: 'POST' }), false);
  assert.equal(backupTrusted({ headers: { ...headers, 'x-studio-backup': undefined }, method: 'GET' }), false);
  assert.equal(backupTrusted({ headers: { ...headers, host: 'evil.example:5173' }, method: 'GET' }), false);
  assert.equal(backupTrusted({ headers: { ...headers, origin: undefined }, method: 'POST' }), false);
  assert.equal(validBackup({ version: 1, at: 'x', entries: { 'constellation-studio.design.a': '{}' } }), true);
  assert.equal(validBackup({ version: 1, at: 'x', entries: { 'other.key': '{}' } }), false);
});

test('snapshots never contain secrets and empty studios are not backed up over good ones', () => {
  const store = new Map(Object.entries({
    'constellation-studio.pega': JSON.stringify({ server: 'https://p', clientId: 'c', clientSecret: 'S3CRET', password: 'pw', accessToken: 't' }),
    'constellation-studio.design.abc': '{"name":"A"}', 'constellation-studio.design.v1': '{}', 'other.app': 'x',
  }));
  const storage = { get length() { return store.size; }, key: (index: number) => [...store.keys()][index] ?? null, getItem: (key: string) => store.get(key) ?? null };
  const entries = snapshotEntries(storage);
  assert.deepEqual(Object.keys(entries).sort(), ['constellation-studio.design.abc', 'constellation-studio.design.v1', 'constellation-studio.pega']);
  assert.doesNotMatch(entries['constellation-studio.pega'], /S3CRET|pw|"t"/);
  assert.equal(designCount(entries), 1);
  assert.equal(hasWork({ 'constellation-studio.library.v1': '[{"id":"a"}]' }), true, 'a component without any design is work too');
  assert.equal(hasWork({ 'constellation-studio.library.v1': '[]', 'constellation-studio.design.v1': '{}', 'constellation-studio.pega': '{}' }), false);
});

test('backups are written owner-only, listed newest first and pruned', async () => {
  const directory = path.join(mkdtempSync(path.join(tmpdir(), 'studio-backup-')), '.studio-backups');
  const handler = backupMiddleware(directory);
  const call = async (method: string, url: string, body?: unknown) => {
    const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), { method, url, headers });
    let status = 0; let text = '';
    const res = { statusCode: 0, setHeader: () => undefined, end: (value: string) => { status = res.statusCode; text = value; } };
    await handler(req as never, res as never);
    return { status, body: JSON.parse(text) };
  };
  assert.equal((await call('POST', '/', { version: 1, at: 'now', entries: { 'other': 'x' } })).status, 400);
  const saved = await call('POST', '/', { version: 1, at: 'now', entries: { 'constellation-studio.design.a': '{"name":"A"}' } });
  assert.equal(saved.status, 201);
  const file = path.join(directory, saved.body.file);
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600);
  const list = await call('GET', '/');
  assert.equal(list.body[0].designs, 1);
  assert.deepEqual((await call('GET', `/${saved.body.file}`)).body.entries, { 'constellation-studio.design.a': '{"name":"A"}' });
  assert.equal((await call('GET', '/../../etc/passwd')).status, 404);
  for (let index = 0; index < MAX_BACKUPS + 3; index++) await call('POST', '/', { version: 1, at: 'now', entries: { 'constellation-studio.design.a': String(index) } });
  assert.equal(readdirSync(directory).length, MAX_BACKUPS);
  rmSync(path.dirname(directory), { recursive: true, force: true });
});

test('review afe8fbf: a restore keeps redesign marks and holds, and never writes a team space', async () => {
  const { restoreBackup } = await import('./backup.ts');
  const store = new Map<string, string>(Object.entries({
    'constellation-studio.design.d': JSON.stringify({ name: 'D', origin: 'redesign' }),
    'constellation-studio.flows.v1': JSON.stringify([{ id: 'f', stages: [{ steps: [{ redesignId: 'd' }] }] }]),
  }));
  const storage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); } };
  const entries = {
    'constellation-studio.design.d': JSON.stringify({ name: 'D older' }),
    'constellation-studio.flows.v1': JSON.stringify([{ id: 'f', stages: [{ steps: [{}] }] }]),
    'constellation-studio.space.s1.flows.v1': '[]',
  };
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => ({ ok: true, json: async () => ({ entries }) })) as unknown as typeof fetch;
  try { await restoreBackup('b.json', storage); } finally { globalThis.fetch = realFetch; }
  assert.deepEqual(JSON.parse(store.get('constellation-studio.design.d')!), { name: 'D older', origin: 'redesign' });
  assert.deepEqual(JSON.parse(store.get('constellation-studio.flows.v1')!)[0].heldRedesigns, ['d']);
  assert.equal(store.has('constellation-studio.space.s1.flows.v1'), false);
});
