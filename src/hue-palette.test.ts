import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hueChecks, hueChoiceOf, hueCss, hueOfColour, huePalette } from './hue-palette.ts';
import { themeTokens } from './themes.ts';

test('one colour: every hue and mood gives light and dark palettes whose pairs pass the contrast they promise', () => {
  const failures: string[] = [];
  for (let hue = 0; hue < 360; hue += 5) for (const mood of ['calm', 'vivid'] as const) {
    const palette = huePalette({ hue, mood });
    for (const [side, tokens] of Object.entries(palette)) {
      assert.deepEqual(Object.keys(tokens).sort(), [...themeTokens].sort());
      for (const token of themeTokens) assert.match(tokens[token], /^#[0-9a-f]{6}$/, `${hue} ${mood} ${side} ${token}`);
      for (const check of hueChecks(tokens)) if (check.ratio < check.need) failures.push(`${hue} ${mood} ${side}: ${check.pair} ${check.ratio} < ${check.need}`);
    }
  }
  assert.deepEqual(failures, []);
});

test('one colour: the choice is checked, a brand colour gives its hue, and the CSS has light and dark', () => {
  assert.deepEqual(hueChoiceOf({ hue: 210.4, mood: 'vivid' }), { hue: 210, mood: 'vivid' });
  assert.deepEqual(hueChoiceOf({ hue: 30, mood: 'loud' }), { hue: 30, mood: 'calm' });
  assert.deepEqual(hueChoiceOf({ hue: 359.6, mood: 'calm' }), { hue: 0, mood: 'calm' }, 'rounded onto the circle, never 360');
  for (const side of ['light', 'dark'] as const) for (const token of ['destructive', 'success', 'warning'] as const) assert.ok(Math.abs(hueOfColour(huePalette({ hue: 200, mood: 'vivid' })[side][token]) - hueOfColour(huePalette({ hue: 20, mood: 'calm' })[side][token])) <= 12, `${token} keeps its own hue whatever the app's hue (${side})`);
  for (const bad of [null, {}, { hue: -1 }, { hue: 360 }, { hue: 'red' }, { hue: Number.NaN }]) assert.equal(hueChoiceOf(bad), undefined);
  assert.ok(Math.abs(hueOfColour('#0b6bcb') - 254) <= 4, String(hueOfColour('#0b6bcb')));
  assert.equal(hueOfColour('#777777'), 250, 'a grey: the default blue');
  const css = hueCss({ hue: 150, mood: 'calm' });
  assert.match(css, /:root\[data-shell="hue"\]:not\(\.dark\) \{ --background: #[0-9a-f]{6};/);
  assert.match(css, /:root\[data-shell="hue"\]\.dark \{ color-scheme: dark; --background: #[0-9a-f]{6};/);
  for (const hue of [20, 90, 150, 210, 260, 330]) for (const side of ['light', 'dark'] as const) {
    const got = hueOfColour(huePalette({ hue, mood: 'vivid' })[side].primary);
    const off = Math.min(Math.abs(got - hue), 360 - Math.abs(got - hue));
    assert.ok(off <= 10, `the accent has the chosen hue: ${hue} gave ${got} (${side})`);
  }
  assert.notEqual(huePalette({ hue: 150, mood: 'calm' }).light.primary, huePalette({ hue: 150, mood: 'vivid' }).light.primary, 'vivid is more colourful');
});
