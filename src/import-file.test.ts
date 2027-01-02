import test from 'node:test';
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { designFromFile } from './import-file.ts';
import { createDesign, exportBlueprint } from './studio.ts';
import { exportReactApp } from './react-export.ts';

const zip = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])));

test('import: design JSON and studio export ZIPs give the design back', () => {
  const design = createDesign('customer');
  assert.deepEqual(designFromFile(strToU8(JSON.stringify(design))), design);
  assert.deepEqual(designFromFile(zip(exportReactApp(design))), design);
  assert.deepEqual(designFromFile(zip(exportBlueprint(design))), design);
  // Re-packed into a folder.
  assert.deepEqual(designFromFile(zip(Object.fromEntries(Object.entries(exportReactApp(design)).map(([name, text]) => ['my-app/' + name, text])))), design);
});

test('import: ZIPs without a design, broken files and oversized designs are refused', () => {
  assert.throws(() => designFromFile(zip({ 'README.md': 'hi' })), /no design\.json/);
  assert.throws(() => designFromFile(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3])), /could not be read/);
  assert.throws(() => designFromFile(zip({ 'design.json': JSON.stringify({ ...createDesign('blank'), name: 'x'.repeat(2_100_000) }) })), /no design\.json/);
  assert.throws(() => designFromFile(strToU8('{"not":"a design"}')));
});
