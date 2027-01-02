import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scopeCss } from '../pega-runner/scripts/static-css.mjs';

// Pega's portal writes published styles with styled-components 5, which cannot write @container: it broke the rule and
// dropped the next one (seen live on 26.1.2, 2026-12-28: the published table lost its width). Inside @supports the
// damage stays in that block.
const bare = (css: string) => css.replace(/@supports \(container-type:inline-size\)\{@container/g, '').includes('@container');

test('the live data styles keep @container inside @supports', () => {
  const css = readFileSync(new URL('./runtime/StudioData.tsx', import.meta.url), 'utf8').split('export const STUDIO_DATA_CSS')[1];
  assert.ok(css.includes('@container (max-width: 440px)'), 'the narrow table look is still there');
  assert.equal(bare(css), false);
  assert.ok(css.indexOf('.sd-table{width:100%') < css.indexOf('@container'), 'it comes after the rules it changes');
});

test('scoped static styles keep @container inside @supports', () => {
  const css = scopeCss('@container (max-width: 440px){.a{color:red}}.b{color:blue}', '.s');
  assert.equal(css, '@supports (container-type:inline-size){@container (max-width: 440px){.s .a{color:red}}}.s .b{color:blue}');
});
