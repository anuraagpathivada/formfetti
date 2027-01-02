import assert from 'node:assert/strict';
import test from 'node:test';
import { bootstrapPatch, detectPatch, detected, detectedNote, patchFromText, rememberDetected, reportedPatch, unverifiedVersionNote, versionIn } from './pega-detect.ts';

test('patchFromText reads Infinity versions only', () => {
  assert.equal(patchFromText('Pega Infinity 26.1.1 (build 2026-05)'), '26.1.1');
  assert.equal(patchFromText('25.1.3'), '25.1.3');
  assert.equal(patchFromText('8.24.51'), null);
  assert.equal(patchFromText('Java 17.0.12'), null);
  assert.equal(patchFromText(undefined), null);
});

test('versionIn finds a version under a version key and skips unrelated ones', () => {
  assert.equal(versionIn({ pxRequestor: { pyJavaVersion: '17.0.12', pxPegaVersion: 'Pega Infinity 26.1.1' } }), '26.1.1');
  assert.equal(versionIn({ data: { pySchemaVersion: '26.1.0', pyReleaseLabel: '25.1.5' } }), '25.1.5');
  assert.equal(versionIn({ pyLabel: '26.1.1' }), null);
  assert.equal(versionIn(null), null);
});

test('bootstrapPatch reads the static content address of D_pxBootstrapConfig (shape seen live on 26.1.1)', () => {
  const config = JSON.stringify({ environmentInfo: { pyInfinityStaticService: '/webwb' }, serverConfig: { staticContentServer: 'https://release.constellation.pega.com/26.1.1-105720/react/prod/' } });
  assert.equal(bootstrapPatch({ data: { pzLoadTime: 'x', pyConfigJSON: config } }), '26.1.1');
  assert.equal(bootstrapPatch({ pyConfigJSON: config.replace(/\//g, '\\/') }), '26.1.1');
  assert.equal(bootstrapPatch({ pyConfigJSON: '{"appStaticContentServer":"https://example.com/static/"}' }), null);
});

test('detectPatch asks the bootstrap config first, then session details, and tolerates refusals', async () => {
  const config = { pyConfigJSON: '{"staticContentServer":"https://release.constellation.pega.com/26.1.1-105720/react/prod/"}' };
  // Live 26.1.1: session details carry no platform version; the bootstrap config does.
  assert.equal(await detectPatch({ requestRaw: async path => ({ ok: true, data: path.includes('Bootstrap') ? config : { pyApplicationVersion: '01.01.01' } }) }), '26.1.1');
  assert.equal(await detectPatch({ requestRaw: async path => (path.includes('Bootstrap') ? { ok: false, data: null } : { ok: true, data: { data: { pxPlatformVersion: '26.1.2' } } }) }), '26.1.2');
  assert.equal(await detectPatch({ requestRaw: async () => { throw new Error('network'); } }), null);
  assert.equal(await detectPatch({ requestRaw: async () => ({ ok: false, data: null }) }), null);
});

test('detectedNote explains a match, a mismatch and an unsupported version', () => {
  assert.match(detectedNote(detected('26.1.1', 'connect'), '26.1.1'), /reports Infinity 26\.1\.1/);
  assert.match(detectedNote(detected('26.1.2', 'connect'), '26.1.1'), /but Infinity 26\.1\.1 is selected/);
  assert.match(detectedNote(detected('24.2.3', 'connect'), '25.1.3'), /25\.1 and newer/);
  assert.match(detectedNote(detected('26.1.9', 'connect'), '26.1.1'), /does not list yet/);
  assert.equal(detected('26.1.1', 'connect').line, '26.1');
});

test('review A3: a 25.x server gets the plain "unverified on 25.1" note; 26.1 does not', () => {
  assert.match(unverifiedVersionNote('25.1'), /^Unverified on Infinity 25\.1: the studio was tested live on Infinity 26\.1\.1 only/);
  assert.equal(unverifiedVersionNote('26.1'), '');
  assert.equal(unverifiedVersionNote(undefined), '');
});

test('the version said to be "your Pega" is the one the server reported, never a preselected or hand-picked one', () => {
  const stored = new Map<string, string>();
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value), removeItem: (key: string) => void stored.delete(key) } });
  try {
    assert.equal(reportedPatch('https://pega.example.com', '26.1.1'), undefined, 'address typed, never connected');
    rememberDetected('https://pega.example.com', detected('26.1.2', 'connect'));
    assert.equal(reportedPatch('https://pega.example.com/prweb', '26.1.2'), '26.1.2');
    assert.equal(reportedPatch('https://pega.example.com', '25.1.5'), undefined, 'another version chosen by hand');
    assert.equal(reportedPatch('https://other.example.com', '26.1.2'), undefined, 'another server');
    assert.equal(reportedPatch('', '26.1.2'), undefined);
  } finally { if (before) Object.defineProperty(globalThis, 'localStorage', before); else delete (globalThis as { localStorage?: unknown }).localStorage; }
});
