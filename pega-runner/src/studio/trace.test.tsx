import { createTrace, errorText, tracePath, traceCall, traceXhr, trace } from './trace';

const studio = 'http://127.0.0.1:5173';
const call = (path: string) => ({ at: 1, kind: 'call' as const, method: 'GET', path, status: 200 });

test('paths carry no query and only Pega’s own calls count', () => {
  const origin = 'http://localhost:3503';
  expect(tracePath(`${origin}/pega/prweb/app/claims/api/application/v2/cases/A%20M-1?viewType=page&q=Alice`, origin)).toBe('cases/A%20M-1');
  expect(tracePath('/pega/prweb/api/application/v2/data_views/D_X', origin)).toBe('data_views/D_X');
  expect(tracePath(`${origin}/pega-token?code=abc`, origin)).toBe('sign-in');
  expect(tracePath(`${origin}/constellation/bootstrap.js`, origin)).toBeNull();
  expect(tracePath('https://other.example/pega/api/application/v2/cases', origin)).toBeNull();
});

test('nothing is sent before the opener, on a studio address, asks; then what was held goes out in order', () => {
  const sent: any[] = [];
  const opener = { postMessage: (message: any, origin: string) => { sent.push([message, origin]); } };
  const own = createTrace(() => opener, [studio]);
  own.add(call('cases/1'));
  own.onMessage({ origin: 'https://evil.example', source: opener, data: { type: 'studio-trace-on' } });
  own.onMessage({ origin: studio, source: {}, data: { type: 'studio-trace-on' } });
  expect(sent).toEqual([]);
  own.onMessage({ origin: studio, source: opener, data: { type: 'studio-trace-on' } });
  own.add(call('cases/2'));
  expect(sent.map(([message, origin]) => [message.entries.map((entry: any) => entry.path), origin])).toEqual([[['cases/1'], studio], [['cases/2'], studio]]);
});

test('a runner opened by hand holds nothing, and a call the studio asked for is left out once', () => {
  let opener: any = null;
  const own = createTrace(() => opener, [studio]);
  own.add(call('cases/1'));
  const sent: any[] = [];
  opener = { postMessage: (message: any) => { sent.push(message); } };
  own.onMessage({ origin: studio, source: opener, data: { type: 'studio-trace-on' } });
  expect(sent).toEqual([]);
  // Two overlapping calls of the studio's own: the first one's undo does not use up the second one's skip.
  const first = own.skipNext('GET', 'cases/3'); const second = own.skipNext('GET', 'cases/3');
  expect(own.skipped('GET', 'cases/3')).toBe(true); first();
  expect(own.skipped('GET', 'cases/3')).toBe(true); second();
  expect(own.skipped('GET', 'cases/3')).toBe(false);
  own.skipNext('GET', 'cases/4')(); // never went out
  expect(own.skipped('GET', 'cases/4')).toBe(false);
});

test('XMLHttpRequest calls are reported with Pega’s message and never the answer itself', () => {
  const add = jest.spyOn(trace, 'add').mockImplementation(() => undefined);
  class Fake extends EventTarget {
    status = 422; responseType = ''; responseText = '{"secret":"value"}';
    open() { /* fake */ }
    send() { this.dispatchEvent(new Event('loadend')); }
  }
  traceXhr(status => `${status}: Refused`, Fake as any);
  const xhr: any = new Fake();
  xhr.open('PATCH', `${window.location.origin}/pega/prweb/api/application/v2/cases/A`);
  xhr.send('{"typed":"value"}');
  expect(add).toHaveBeenCalledTimes(1);
  expect(add.mock.calls[0][0]).toMatchObject({ method: 'PATCH', path: 'cases/A', status: 422, message: '422: Refused' });
  expect(JSON.stringify(add.mock.calls)).not.toContain('value');
  add.mockRestore();
});

test('a cancelled call is not a problem, and people in a path are not named', () => {
  const add = jest.spyOn(trace, 'add').mockImplementation(() => undefined);
  class Cancelled extends EventTarget { status = 0; responseType = ''; responseText = ''; open() { /* fake */ } send() { this.dispatchEvent(new Event('abort')); this.dispatchEvent(new Event('loadend')); } }
  traceXhr(() => undefined, Cancelled as any);
  const xhr: any = new Cancelled(); xhr.open('GET', '/pega/prweb/api/application/v2/data_views/D_X'); xhr.send();
  expect(add).not.toHaveBeenCalled();
  traceCall('DELETE', '/pega/prweb/api/application/v2/cases/A%20M-1/followers/jane', Date.now(), 200);
  expect((add.mock.calls[0][0] as any).path).toBe('cases/A%20M-1/followers/(person)');
  add.mockRestore();
});

test('a page error never carries case data', () => {
  expect(errorText(new SyntaxError('Unexpected token, "Alice Smith 07700" is not valid JSON'))).not.toMatch(/Alice/);
  expect(errorText('Alice Smith')).not.toMatch(/Alice/);
  expect(errorText(new TypeError("Cannot read properties of undefined (reading 'getValue')"))).toBe("TypeError: Cannot read properties of undefined (reading 'getValue')");
  expect(errorText(new Error('No policy "Alice Smith" 12345678 for a@b.example at https://pega.example/x'))).toBe('Error: No policy “…” … for (person) at (address)');
  expect(errorText(undefined, 'ResizeObserver loop completed with undelivered notifications.')).toBeNull();
});
