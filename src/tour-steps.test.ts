import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardPlace, TOUR_STEPS, tourDue, tourSeen } from './tour-steps.ts';

const view = { width: 1440, height: 900 }, card = { width: 320, height: 180 };
test('the tour card sits beside a panel, below a button and never outside the window', () => {
  assert.deepEqual(cardPlace(null, card, view), { left: 560, top: 360 });
  assert.equal(cardPlace({ left: 0, top: 48, width: 232, height: 818 }, card, view).left, 244);
  assert.equal(cardPlace({ left: 1160, top: 48, width: 280, height: 818 }, card, view).left, 828);
  assert.deepEqual(cardPlace({ left: 1357, top: 8, width: 71, height: 32 }, card, view), { left: 1108, top: 52 });
  assert.equal(cardPlace({ left: 8, top: 8, width: 32, height: 32 }, card, { width: 340, height: 500 }).left, 12);
});
test('the tour opens by itself once, never over a link or in a scripted browser', () => {
  const kept = new Map<string, string>();
  const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); } };
  assert.equal(tourDue(store, '', false), true);
  assert.equal(tourDue(store, '?design=abc', false), false);
  assert.equal(tourDue(store, '', true), false);
  tourSeen(store);
  assert.equal(tourDue(store, '', false), false);
});
test('the tour stays short', () => { assert.ok(TOUR_STEPS.length <= 7); for (const step of TOUR_STEPS) assert.ok(step.text.length <= 190, step.id); });
