import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zipSync, strToU8 } from 'fflate';
import { adoptiumTarget, extractZip, javaIn, PEGA_TOOL, sha256, skillsRoot, TEMURIN } from './pega-tool-runtime.ts';
import { tempDir } from '../src/temp-dirs.ts';

test('Pega\'s tool is pinned to the launcher\'s published checksums', () => {
  assert.match(PEGA_TOOL.jar.url, /^https:\/\/github\.com\/pegasystems\/infinity-ai-plugins\/releases\/download\//);
  assert.match(PEGA_TOOL.jar.sha256, /^[0-9a-f]{64}$/);
  assert.match(PEGA_TOOL.skills.sha256, /^[0-9a-f]{64}$/);
  assert.equal(sha256(strToU8('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('ZIPs unpack inside their folder only; the skills root is found under a wrapping folder', async () => {
  const folder = tempDir('helper-zip-');
  await extractZip(zipSync({ 'wrap/26-1/skills/a.md': strToU8('x'), 'wrap/25-1/skills/b.md': strToU8('y') }), folder);
  assert.equal(skillsRoot(folder), join(folder, 'wrap'));
  const evil = zipSync({ 'ok.txt': strToU8('1') });
  // fflate cannot write "../" names, so build the evil entry by renaming in the central directory.
  const bytes = Buffer.from(evil); const name = Buffer.from('ok.txt'); const bad = Buffer.from('../x.t');
  for (let i = bytes.indexOf(name); i >= 0; i = bytes.indexOf(name, i + 1)) bad.copy(bytes, i);
  await assert.rejects(extractZip(bytes, join(folder, 'evil')), /outside its folder/);
  assert.equal(existsSync(join(folder, 'x.t')), false);
});

test('Adoptium names and the java program inside an unpacked runtime', () => {
  assert.deepEqual(adoptiumTarget('darwin', 'arm64'), { os: 'mac', arch: 'aarch64', ext: 'tar.gz' });
  assert.deepEqual(adoptiumTarget('win32', 'x64'), { os: 'windows', arch: 'x64', ext: 'zip' });
  assert.equal(adoptiumTarget('aix', 'ppc64'), null);
  const folder = tempDir('helper-java-');
  mkdirSync(join(folder, 'jdk-21-jre', 'Contents', 'Home', 'bin'), { recursive: true });
  writeFileSync(join(folder, 'jdk-21-jre', 'Contents', 'Home', 'bin', 'java'), '');
  assert.equal(javaIn(folder, 'darwin'), join(folder, 'jdk-21-jre', 'Contents', 'Home', 'bin', 'java'));
  mkdirSync(join(folder, 'win', 'bin'), { recursive: true });
  writeFileSync(join(folder, 'win', 'bin', 'java.exe'), '');
  assert.equal(javaIn(folder, 'win32'), join(folder, 'win', 'bin', 'java.exe'));
});

test('Temurin is pinned to one release and checksum per platform, from Adoptium\'s GitHub releases', () => {
  for (const [platform, arch] of [['darwin', 'arm64'], ['darwin', 'x64'], ['linux', 'x64'], ['linux', 'arm64'], ['win32', 'x64'], ['win32', 'arm64']]) {
    const target = adoptiumTarget(platform as NodeJS.Platform, arch as NodeJS.Architecture)!;
    const pkg = TEMURIN[`${target.os}-${target.arch}`];
    assert.ok(pkg, `${platform} ${arch}`);
    assert.match(pkg.url, /^https:\/\/github\.com\/adoptium\/temurin21-binaries\/releases\/download\/jdk-21\.[\d.]+%2B\d+\/OpenJDK21U-jre_/);
    assert.ok(pkg.url.endsWith(target.ext), pkg.url);
    assert.match(pkg.sha256, /^[0-9a-f]{64}$/);
  }
});

test('review Info: the local studio and the helper start Pega\'s tool from the SHA-256-checked files, never through npx', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
  assert.doesNotMatch(read('../src/authoring-server.ts'), /command: [^\n]*npx|--package=/);
  assert.match(read('../vite.config.ts'), /authoringMiddleware\(authoringFolder, undefined, \{ launch: pinnedLaunch\(/);
  assert.match(read('./setup-helper.ts'), /pinnedLaunch\(home, say, \{ PEGA_OAUTH_OPEN_BROWSER: 'false' \}\)/);
});
