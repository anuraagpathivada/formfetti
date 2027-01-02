import assert from 'node:assert/strict';
import test from 'node:test';
import { logEvent, pathOf, redact, withRequestLog } from './log.ts';

test('redact drops secret-named fields and masks secret-looking values', () => {
  const out = redact({ authorization: 'Bearer abc', token: 'x', status: 200, note: 'sent Bearer abcdef to eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig', nested: { apiKey: 'k', ok: true } });
  assert.deepEqual(Object.keys(out).sort(), ['nested', 'note', 'status']);
  assert.doesNotMatch(String(out.note), /abcdef|eyJ/);
  assert.deepEqual(out.nested, { ok: true });
});

test('a log line is one JSON object with level, service and event', () => {
  const lines: string[] = [];
  logEvent('warn', 'audit_publish_failed', { status: 500, password: 'p' }, line => lines.push(line));
  const line = JSON.parse(lines[0]);
  assert.equal(line.level, 'warn'); assert.equal(line.event, 'audit_publish_failed'); assert.equal(line.status, 500);
  assert.equal(line.password, undefined);
});

test('paths are logged without their query', () => assert.equal(pathOf('/pega/api/v2/cases?caseID=X'), '/pega/api/v2/cases'));

test('the wrapper answers with a request id and turns a crash into a 500 without details', async () => {
  const headers: Record<string, string> = {};
  let body = '';
  const res: any = { statusCode: 200, headersSent: false, setHeader: (k: string, v: string) => { headers[k] = v; }, end: (text: string) => { body = text; } };
  const writes: string[] = [];
  const original = process.stderr.write.bind(process.stderr);
  (process.stderr as any).write = (line: string) => { writes.push(line); return true; };
  try { await withRequestLog('test', () => { throw new Error('boom with Bearer secretvalue'); })({ headers: { 'x-vercel-id': 'fra1::abc' }, url: '/api/x?q=1', method: 'GET' } as any, res); }
  finally { (process.stderr as any).write = original; }
  assert.equal(headers['x-request-id'], 'fra1::abc');
  assert.equal(res.statusCode, 500);
  assert.doesNotMatch(body, /boom/);
  assert.ok(writes.some(line => /"event":"unhandled"/.test(line) && !/secretvalue/.test(line)));
});
