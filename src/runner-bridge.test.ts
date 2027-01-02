import test from 'node:test';
import assert from 'node:assert/strict';
import { RunnerTransport } from './runner-bridge.ts';
import { DxApi } from './dx-api.ts';
import { runnerLaunch } from './pega.ts';

/** A fake runner window: answers each request through the fake message bus like the runner's DX bridge. */
function fakeRunner(answer: (request: any) => { status: number; data: unknown; eTag?: string; error?: string }) {
  const listeners = new Set<(event: MessageEvent) => void>();
  const sent: any[] = [];
  const events = { addEventListener: (_: 'message', listener: (event: MessageEvent) => void) => listeners.add(listener), removeEventListener: (_: 'message', listener: (event: MessageEvent) => void) => listeners.delete(listener) };
  const target = {
    closed: false,
    postMessage(message: any, origin: string) {
      sent.push({ message, origin });
      const reply = { type: 'studio-dx-response', id: message.id, eTag: '', ...answer(message) };
      queueMicrotask(() => {
        listeners.forEach(listener => listener({ origin: 'http://evil.example', data: { ...reply, status: 500 } } as MessageEvent));
        listeners.forEach(listener => listener({ origin: 'http://localhost:3503', data: reply } as MessageEvent));
      });
    },
  };
  return { transport: new RunnerTransport(target, 'http://localhost:3503', 'Ada', events, 1000), sent, target, listeners };
}

test('DxApi runs over the runner: path with query, method, body and If-Match travel; status, data and eTag come back', async () => {
  const runner = fakeRunner(request => request.method === 'GET' ? { status: 200, data: { data: { caseInfo: { ID: 'O-W C-1' } } }, eTag: '"E1"' } : { status: 200, data: {}, eTag: '"E2"' });
  const dx = new DxApi(runner.transport);
  const got = await dx.getCase('O-W C-1', { viewType: 'none' });
  assert.equal(got.eTag, '"E1"');
  await dx.jumpToStage('O-W C-1', 'ALT1', '"E1"');
  assert.deepEqual(runner.sent.map(item => [item.origin, item.message.method, item.message.path, item.message.ifMatch ?? '']), [
    ['http://localhost:3503', 'GET', 'cases/O-W%20C-1?viewType=none', ''],
    ['http://localhost:3503', 'PUT', 'cases/O-W%20C-1/stages/ALT1', '"E1"'],
  ]);
  assert.equal(runner.listeners.size, 0, 'listeners are removed after each answer');
});

test('HTTP errors resolve as not ok (DxApi turns them into PegaError); a dead runner, a closed window and uploads reject', async () => {
  const failing = fakeRunner(() => ({ status: 403, data: { errorDetails: [{ message: 'Error_Unauthorized' }] } }));
  const raw = await failing.transport.requestRaw('cases/X');
  assert.deepEqual([raw.status, raw.ok], [403, false]);
  await assert.rejects(new DxApi(failing.transport).getCase('X'), /403|failed/i);
  const offline = fakeRunner(() => ({ status: 0, data: null, error: 'Network Error' }));
  await assert.rejects(offline.transport.requestRaw('cases/X'), /Network Error/);
  await assert.rejects(offline.transport.requestRaw('attachments/upload', { method: 'POST', body: 'file' }), /uploads/);
  offline.target.closed = true;
  await assert.rejects(offline.transport.requestRaw('cases/X'), /closed/);
});

test('runnerLaunch: https only, needs the SDK client ID, no secret in the URL, window shared with Run in Pega', () => {
  const config = { server: 'https://pega.example.com/', appPath: '/prweb', appAlias: 'app', sdkClientId: '123', caseType: 'O-A-Work-X', pegaVersion: '26.1' as const };
  const launch = runnerLaunch(config);
  assert.ok(!('error' in launch));
  if ('error' in launch) return;
  assert.equal(launch.origin, 'http://localhost:3503');
  assert.equal(launch.name, 'constellation-studio-runner-26.1');
  const cfg = JSON.parse(Buffer.from(decodeURIComponent(launch.url.split('cfg=')[1]), 'base64').toString());
  assert.deepEqual(cfg, { server: 'https://pega.example.com/prweb', appAlias: 'app', clientId: '123', caseType: 'O-A-Work-X' });
  assert.match((runnerLaunch({ ...config, server: 'http://pega.example.com' }) as { error: string }).error, /https/);
  assert.match((runnerLaunch({ ...config, sdkClientId: '' }) as { error: string }).error, /SDK client ID/);
});
