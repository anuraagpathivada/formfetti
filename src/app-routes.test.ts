import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { keepRoute, pathOf, routeOf, takeRoute, workPoolOf } from './app-routes.ts';
import { STUDIO_ROUTES_TS } from './runtime/studio-routes-source.ts';

const POOL = 'MYORG-DIYRECIPE-WORK';

test('the work pool comes from the case type ID, as the top bar search builds a case key', () => {
  assert.equal(workPoolOf('MyOrg-DIYRecipe-Work-RecipeCapture'), POOL);
  assert.equal(workPoolOf(''), '');
  assert.equal(workPoolOf('Single'), '');
});

test('/case/<ID or key> opens that case; a short ID takes the work pool, a full key is used as it is', () => {
  assert.deepEqual(routeOf('/case/RC-14002', POOL), { name: 'case', id: `${POOL} RC-14002` });
  assert.deepEqual(routeOf('/case/rc-7/', POOL), { name: 'case', id: `${POOL} RC-7` });
  assert.deepEqual(routeOf('/case/MYORG-OTHER-WORK%20OT-3', POOL), { name: 'case', id: 'MYORG-OTHER-WORK OT-3' });
  assert.deepEqual(routeOf('/case/RC-1?x=1#top', POOL), { name: 'case', id: `${POOL} RC-1` });
  // Without a case type only a full key opens.
  assert.equal(routeOf('/case/RC-1', ''), null);
  assert.deepEqual(routeOf('/case/MYORG-APP-WORK%20RC-1', ''), { name: 'case', id: 'MYORG-APP-WORK RC-1' });
  // Anything else is not a case.
  for (const bad of ['/case/', '/case/RC', '/case/RC-1/extra', '/case/%E0%A4%A', '/case/a%20b%20c', '/case/<script>', `/case/${'A'.repeat(301)}-1`]) assert.equal(routeOf(bad, POOL), null, bad);
});

test('/assignment/<key> opens that task, its case read from the key; other paths', () => {
  const key = `ASSIGN-WORKLIST ${POOL} RC-1!UPLOADPHOTOS_FLOW`;
  assert.deepEqual(routeOf(`/assignment/${encodeURIComponent(key)}`, POOL), { name: 'assignment', id: key, caseID: `${POOL} RC-1` });
  assert.equal(routeOf('/assignment/RC-1', POOL), null, 'a case ID is not an assignment');
  assert.equal(routeOf(`/assignment/${encodeURIComponent(`ASSIGN-WORKLIST ${POOL} RC-1`)}`, POOL), null, 'no flow');
  assert.deepEqual(routeOf('/', POOL), { name: 'work' });
  assert.deepEqual(routeOf('', POOL), { name: 'work' });
  assert.deepEqual(routeOf('/work', POOL), { name: 'work' });
  assert.deepEqual(routeOf('/cases', POOL), { name: 'cases' });
  assert.equal(routeOf('/settings', POOL), null);
});

test('the address of a page reads back as the same page', () => {
  const key = `ASSIGN-WORKLIST ${POOL} RC-1!UPLOADPHOTOS_FLOW`;
  assert.equal(pathOf({ name: 'case', id: `${POOL} RC-1` }, POOL), '/case/RC-1');
  assert.equal(pathOf({ name: 'case', id: 'MYORG-OTHER-WORK OT-3' }, POOL), '/case/MYORG-OTHER-WORK%20OT-3');
  assert.equal(pathOf({ name: 'action', caseID: `${POOL} RC-1`, action: 'pyUpdateCaseDetails' }, POOL), '/case/RC-1');
  assert.equal(pathOf({ name: 'work' }, POOL), '/');
  assert.equal(pathOf({ name: 'cases' }, POOL), '/cases');
  for (const page of [{ name: 'case', id: `${POOL} RC-1` }, { name: 'case', id: 'MYORG-OTHER-WORK OT-3' }, { name: 'assignment', id: key, caseID: `${POOL} RC-1` }, { name: 'cases' }, { name: 'work' }] as const) {
    assert.deepEqual(routeOf(pathOf(page, POOL), POOL), page);
  }
});

test('the address asked for is kept across Pega\'s sign-in once; exported apps ship this file as it is', () => {
  const store = new Map<string, string>();
  (globalThis as { sessionStorage?: unknown }).sessionStorage = { getItem: (name: string) => store.get(name) ?? null, setItem: (name: string, value: string) => store.set(name, value), removeItem: (name: string) => store.delete(name) };
  try {
    keepRoute('/');
    assert.equal(takeRoute(), '', 'the root is not kept');
    keepRoute('/case/RC-1');
    assert.equal(takeRoute(), '/case/RC-1');
    assert.equal(takeRoute(), '', 'once');
  } finally { delete (globalThis as { sessionStorage?: unknown }).sessionStorage; }
  assert.equal(takeRoute(), '', 'no storage: nothing kept');
  assert.equal(STUDIO_ROUTES_TS, readFileSync(new URL('./app-routes.ts', import.meta.url), 'utf8'), 'run node scripts/sync-runtime.mjs');
});

test('/queues opens the work queues page and reads back', () => {
  assert.deepEqual(routeOf('/queues', POOL), { name: 'queues' });
  assert.equal(pathOf({ name: 'queues' }, POOL), '/queues');
});
