// What the studio page can ask of /own-tool: what is shared, and to stop sharing it.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { foldersOf } from './own-tool-folders.ts';
import { ownToolMiddleware, ownToolState, stopSharing } from './own-tool-server.ts';
import { writeChange } from './screen-change-server.ts';
import { readScreen } from './screen-file.ts';
import { tempDir } from './temp-dirs.ts';

const leak = readScreen(JSON.parse(readFileSync(path.join(import.meta.dirname, '..', 'screens/examples/report-a-leak.json'), 'utf8'))).design!;
function studio() {
  const root = tempDir('own-tool-server-');
  for (const name of ['screens', 'redesigns', 'components']) mkdirSync(path.join(root, name));
  writeChange(foldersOf(root).changes, 'one', leak);
  return { root, id: readdirSync(foldersOf(root).changes)[0] };
}

test('the list names what is shared, and stop sharing takes away the copy', () => {
  const { root, id } = studio();
  assert.deepEqual(ownToolState(root).shared.map(({ kind, id, name }) => ({ kind, id, name })), [{ kind: 'design', id, name: 'Report a leak' }]);
  stopSharing(root, 'design', id);
  assert.deepEqual(ownToolState(root).shared, []);
  assert.equal(existsSync(path.join(foldersOf(root).changes, id)), false);
  assert.throws(() => stopSharing(root, 'design', id), /not shared any more/);
});

test('stop sharing leaves files of somebody else and refuses everything that is not shared', () => {
  const { root, id } = studio(), folder = path.join(foldersOf(root).changes, id);
  writeFileSync(path.join(folder, 'my-notes.txt'), 'mine');
  for (const [kind, name] of [['design', '../..'], ['design', ''], ['component', id], ['brief', id], [null, id], ['design', [id]]]) assert.throws(() => stopSharing(root, kind, name), /not shared any more/);
  assert.equal(existsSync(path.join(folder, 'design.json')), true);
  stopSharing(root, 'design', id);
  assert.deepEqual(readdirSync(folder), ['my-notes.txt']);
});

test('a link is neither listed nor emptied', { skip: process.platform === 'win32' ? 'links need administrator rights there' : false }, () => {
  const { root } = studio(), elsewhere = path.join(root, 'elsewhere');
  mkdirSync(elsewhere); writeFileSync(path.join(elsewhere, 'design.json'), '{}');
  symlinkSync(elsewhere, path.join(foldersOf(root).changes, 'linked-1a2b3c4d'));
  assert.equal(ownToolState(root).shared.length, 1);
  assert.throws(() => stopSharing(root, 'design', 'linked-1a2b3c4d'), /not shared any more/);
  assert.equal(existsSync(path.join(elsewhere, 'design.json')), true);
});

test('only the studio page is answered', async () => {
  const { root, id } = studio();
  const res = { statusCode: 0, setHeader() {}, end() {} } as unknown as ServerResponse;
  await ownToolMiddleware(root)({ method: 'POST', headers: { host: '127.0.0.1:5173', origin: 'https://example.com', 'sec-fetch-site': 'cross-site' } } as unknown as IncomingMessage, res);
  assert.equal(res.statusCode, 403);
  assert.equal(existsSync(path.join(foldersOf(root).changes, id, 'design.json')), true);
});
