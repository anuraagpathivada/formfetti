import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTIVITY_MAX, activityEntries, clearActivity, logActivity } from './activity-log.ts';
import { shipActivity } from './activity-ship.ts';
import { listenToRunners, traceEntry, traceTitle } from './runner-trace.ts';

test('a running case reads as steps, not as addresses', () => {
  const step = 'assignments/ASSIGN-WORKLIST%20MYORG-APP-WORK%20M-1001!REPORT/actions/ReportIncident';
  assert.equal(traceTitle('GET', step), 'Opened step ReportIncident · M-1001');
  assert.equal(traceTitle('PATCH', step), 'Submitted step ReportIncident · M-1001');
  assert.equal(traceTitle('PATCH', `${step}/refresh`), 'Refreshed the form of step ReportIncident · M-1001');
  assert.equal(traceTitle('PATCH', `${step}/save`), 'Saved step ReportIncident for later · M-1001');
  assert.equal(traceTitle('POST', 'cases'), 'Created a case');
  assert.equal(traceTitle('GET', 'cases/MYORG-APP-WORK%20M-1001'), 'Read the case · M-1001');
  assert.equal(traceTitle('POST', 'data_views/D_Policies'), 'Data page D_Policies');
  assert.equal(traceTitle('PUT', 'data/D_Rules'), 'Saved D_Rules');
  assert.equal(traceTitle('PATCH', 'cases/A%20M-1/views/Edit/refresh'), 'Refreshed view Edit · M-1');
  assert.equal(traceTitle('POST', `${step}/recipients`).startsWith('POST assignments/'), true);
  assert.equal(traceTitle('DELETE', 'attachments/X%'), 'DELETE attachments/X%');
});

test('a refused call keeps Pega’s message, a query never gets in, and nonsense is dropped', () => {
  const now = 1_800_000_000_000;
  const refused = traceEntry({ kind: 'call', at: now - 5, method: 'PATCH', path: 'cases/A%20M-1/actions/Edit?x=Alice', status: 422, ms: 12, message: '422: Excess is required' }, now)!;
  assert.equal(refused.status, 'warning');
  assert.equal(refused.title, 'Submitted case action Edit · M-1: refused');
  assert.match(refused.detail!, /Excess is required/);
  assert.ok(!JSON.stringify(refused).includes('Alice'));
  assert.equal(traceEntry({ kind: 'call', at: now, method: 'GET', path: 'cases/A', status: 0 }, now)!.status, 'error');
  assert.equal(traceEntry({ kind: 'call', at: 1, method: 'GET', path: 'cases/A', status: 200 }, now)!.at, now);
  for (const bad of [null, 'x', {}, { kind: 'call', method: 'get', path: 'a', status: 200 }, { kind: 'call', method: 'GET', status: 200 }]) assert.equal(traceEntry(bad, now), null);
});

test('only the runners are heard, and a runner is asked for its timeline when it is ready', () => {
  clearActivity();
  let listen: (event: unknown) => void = () => undefined;
  const events = { addEventListener: (_: string, l: never) => { listen = l; }, removeEventListener: () => { listen = () => undefined; } };
  const stop = listenToRunners(['http://localhost:3503'], events as never);
  const sent: unknown[] = [];
  const source = { postMessage: (message: unknown, origin: string) => sent.push([message, origin]) };
  listen({ origin: 'https://evil.example', source, data: { type: 'studio-runner-ready' } });
  assert.equal(sent.length, 0);
  listen({ origin: 'http://localhost:3503', source, data: { type: 'studio-runner-ready' } });
  assert.deepEqual(sent, [[{ type: 'studio-trace-on' }, 'http://localhost:3503']]);
  const entries = [{ kind: 'call', at: Date.now(), method: 'POST', path: 'cases', status: 201, ms: 9 }];
  listen({ origin: 'https://evil.example', data: { type: 'studio-trace', entries } });
  assert.equal(activityEntries().length, 0);
  listen({ origin: 'http://localhost:3503', data: { type: 'studio-trace', entries } });
  assert.deepEqual(activityEntries().map(entry => [entry.area, entry.title]), [['run', 'Created a case']]);
  stop();
});

test('a running case stays on this device and never pushes out what was published', async () => {
  clearActivity();
  logActivity({ area: 'publish', status: 'ok', title: 'Published X' });
  logActivity({ area: 'run', status: 'warning', title: 'Submitted step A: refused', detail: 'Alice' });
  const sent: string[] = [];
  const stop = shipActivity({ hosted: false, fetcher: (async (_: unknown, init: RequestInit) => { sent.push(String(init.body)); return new Response('', { status: 200 }); }) as never });
  for (let index = 0; index < ACTIVITY_MAX + 5; index += 1) logActivity({ area: 'run', status: 'ok', title: `Step ${index}` });
  for (let index = 0; index < 100; index += 1) logActivity({ area: 'pega', status: 'ok', title: `GET ${index}` });
  await new Promise(resolve => setTimeout(resolve, 20));
  stop();
  assert.equal(activityEntries().length, ACTIVITY_MAX);
  assert.equal(activityEntries()[0].title, 'Published X');
  assert.ok(sent.length > 0 && sent[0].includes('Published X') && !sent.join('').includes('Alice') && !sent.join('').includes('Step 0'));
});
