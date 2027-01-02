import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { packFolder, unpack, unpacked } from './pack.ts';

test('a folder packs and unpacks with files, modes, links; filtered files are left out', async () => {
  const work = mkdtempSync(path.join(tmpdir(), 'pack-'));
  try {
    const source = path.join(work, 'src');
    mkdirSync(path.join(source, 'a/b'), { recursive: true });
    writeFileSync(path.join(source, 'a/b/x.js'), 'module.exports = 1;');
    writeFileSync(path.join(source, 'run.sh'), '#!/bin/sh', { mode: 0o755 });
    writeFileSync(path.join(source, 'a/x.js.map'), '{}');
    symlinkSync('b/x.js', path.join(source, 'a/link.js'));
    writeFileSync(path.join(work, 'pack.gz'), packFolder(source, rel => !rel.endsWith('.map')));
    const count = await unpack(path.join(work, 'pack.gz'), path.join(work, 'out'));
    assert.equal(count, 3);
    assert.equal(readFileSync(path.join(work, 'out/a/b/x.js'), 'utf8'), 'module.exports = 1;');
    assert.equal(readlinkSync(path.join(work, 'out/a/link.js')).split(path.sep).join('/'), 'b/x.js'); // Windows reports '\\'
    // Windows has no Unix permission bits (files read back as 0o666); the hosted build that packs runs on macOS/Linux.
    if (process.platform !== 'win32') assert.equal(statSync(path.join(work, 'out/run.sh')).mode & 0o777, 0o755);
    assert.ok(!existsSync(path.join(work, 'out/a/x.js.map')));
    const [first, second] = await Promise.all([unpacked(path.join(work, 'pack.gz'), path.join(work, 'once')), unpacked(path.join(work, 'pack.gz'), path.join(work, 'once'))]);
    assert.equal(first, second);
    assert.ok(existsSync(path.join(work, 'once/.complete')));
  } finally { rmSync(work, { recursive: true, force: true }); }
});

test('a pack cannot write or link outside its folder', async () => {
  const work = mkdtempSync(path.join(tmpdir(), 'pack-'));
  const entry = (kind: string, name: string, data: string) => {
    const n = Buffer.from(name), d = Buffer.from(data), head = Buffer.alloc(11);
    head.write(kind, 0); head.writeUInt16BE(n.length, 1); head.writeUInt32BE(0o644, 3); head.writeUInt32BE(d.length, 7);
    return Buffer.concat([head.subarray(0, 3), n, head.subarray(3), d]);
  };
  try {
    for (const [kind, name, data] of [['F', '../escape.txt', 'x'], ['F', '/etc/escape', 'x'], ['L', 'link', '../../etc/passwd']]) {
      writeFileSync(path.join(work, 'bad.gz'), gzipSync(entry(kind, name, data)));
      await assert.rejects(unpack(path.join(work, 'bad.gz'), path.join(work, `out-${Math.random()}`)), /Unsafe/);
    }
    assert.ok(!existsSync(path.join(work, 'escape.txt')));
  } finally { rmSync(work, { recursive: true, force: true }); }
});
