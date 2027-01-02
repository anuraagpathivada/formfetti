import { test } from 'node:test';
import assert from 'node:assert/strict';
import { figmaLink, figmaScreen, tooLarge, words } from './figma-screen.ts';
import type { FigmaNode } from './figma-screen.ts';
import { readScreen } from './screen-file.ts';
import { figmaMiddleware, readFigma, waitWords } from './figma-server.ts';
import { needsStudioToken } from './studio-token.ts';
import { LIBRARY, at, blue, box, field, ink, line, say, white } from '../scripts/figma-sample.ts';

/** Nobody named anything: words and boxes. */
const PLAIN: FigmaNode = { type: 'FRAME', name: 'Frame 12', fills: [white], ...at(100, 100, 600, 500), children: [
  box(120, 190, 250, 40), say('Email address', 120, 166), box(400, 190, 250, 40), say('Phone number*', 400, 166),
  say('Comments', 120, 256), box(120, 280, 530, 120), say('Contact', 120, 116, { size: 24 }),
  { type: 'GROUP', name: 'Group 3', ...at(120, 430, 120, 40), children: [] }, { type: 'FRAME', name: 'Frame 9', fills: [blue], cornerRadius: 8, ...at(120, 430, 140, 40), children: [say('Send a copy', 151, 440)] },
  { type: 'VECTOR', name: 'Icon', fills: [ink], ...at(620, 116, 24, 24) },
] };
type Part = { kind: string; text?: string; detail?: string; children?: Part[]; required?: boolean; options?: { type?: string }; variant?: string; columns?: number; property?: string };
const flat = (parts: Part[]): Part[] => parts.flatMap(part => [part, ...flat(part.children ?? [])]);
const made = (node: FigmaNode, use: 'step' | 'page') => { const screen = figmaScreen(node); assert.equal(screen.file.for, use); const reading = readScreen(screen.file); assert.deepEqual(reading.fix, []); assert.ok(reading.design); return { ...screen, parts: screen.file.parts as Part[], all: flat(screen.file.parts as Part[]), reading }; };

test('a frame of library components becomes a step form: fields, a row, one question for its radio buttons', () => {
  const { all, parts, notes } = made(LIBRARY, 'step');
  const seen = all.map(part => `${part.kind}${part.text ? `: ${part.text}` : ''}`);
  assert.deepEqual(seen, ['heading: Report a leak', 'text: It takes about three minutes. Turn the water off first if you can.', 'card', 'heading: The leak', 'row', 'select: Room', 'date: First noticed', 'textarea: What can you see?', 'radio: Is the water still running?', 'checkbox: Someone is at home today', 'button: Call us']);
  assert.equal(parts[2].children!.length, 5);
  const room = all.find(part => part.text === 'Room')!; assert.equal(room.required, true); assert.equal(room.property, 'Room');
  assert.equal(all.find(part => part.kind === 'radio')!.detail, 'Yes\nNo, I turned it off');
  assert.ok(notes.some(note => /Pega draws its own: Cancel, Submit/.test(note)), notes.join('\n'));
  assert.ok(notes.some(note => note.includes('“First noticed” is a date')));
  assert.ok(notes.some(note => note.includes('#1a4de6')));
});
test('without fields it is a page: its title is the page title, and its buttons stay', () => {
  const { all } = made({ ...LIBRARY, children: LIBRARY.children!.filter(child => child.name !== 'Leak card') }, 'page');
  assert.equal(all[0].variant, 'page');
  assert.deepEqual(all.filter(part => part.kind === 'button').map(part => part.text), ['Call us', 'Cancel', 'Submit']);
});
test('boxes and words without names: the label above a box names the field, side by side is a row', () => {
  const { all, parts } = made(PLAIN, 'step');
  assert.deepEqual(all.map(part => `${part.kind}: ${part.text ?? part.columns}`), ['heading: Contact', 'row: 2', 'input: Email address', 'input: Phone number', 'textarea: Comments', 'button: Send a copy']);
  assert.deepEqual(parts[1].children!.map(part => part.options?.type), ['email', 'phone']);
  assert.equal(parts[1].children![1].required, true);
});
test('a table, a picture, equal labels, and odd or hostile content', () => {
  const cell = (text: string, x: number, y: number) => say(text, x, y);
  const { all } = made({ type: 'FRAME', name: '\u202eevil\u200b', ...at(0, 0, 800, 600), children: [
    { type: 'FRAME', name: 'Data Table', ...at(0, 0, 600, 120), children: [cell('Claim', 0, 0), cell('Status', 200, 0), cell('C-1, late', 0, 40), cell('Open', 200, 40), cell('C-2', 0, 80), cell('Paid', 200, 80)] },
    box(0, 200, 300, 200, { strokes: [], name: 'car.png', fills: [{ type: 'IMAGE' }] }),
    field('Input', 'Name', 'e.g. Kim', 0, 420), field('Input', 'Name', '', 0, 500),
    { type: 'TEXT', characters: 'Hi\u0000\u202e <b>there</b>\u2028x', ...at(400, 420, 100, 20) }, null as never, { type: 'FRAME', children: 'x' as never },
  ] }, 'step');
  assert.equal(all.find(part => part.kind === 'datatable')!.detail, 'Claim, Status\nC-1 late, Open\nC-2, Paid');
  assert.ok(all.some(part => part.kind === 'image'));
  assert.deepEqual(all.filter(part => part.kind === 'input').map(part => part.property), ['Name', 'Name2']);
  assert.equal(words('a\u200bb\r\nc'), 'ab c');
});
const frame = (name: string, x: number, y: number, width: number, height: number, children: FigmaNode[], more: FigmaNode = {}): FigmaNode => ({ type: 'FRAME', name, ...at(x, y, width, height), children, ...more });
const page = (...children: FigmaNode[]) => frame('Test', 0, 0, 1500, 900, children, { fills: [white] });
const brief = (node: FigmaNode, use: 'step' | 'page' = 'step') => made(node, use).all.filter(part => !['row', 'column'].includes(part.kind)).map(part => `${part.kind}: ${part.text ?? ''}${part.required ? ' *' : ''}${part.detail ? ` [${part.detail.replace(/\n/g, '/')}]` : ''}`);
const mark = (name: string, label: string, x: number, y: number): FigmaNode => frame(name, x, y, 80, 20, [{ type: 'ELLIPSE', name: 'Dot', strokes: [line], ...at(x, y, 20, 20) }, say(label, x + 28, y + 2)]);
const control = (name: string, value: string, x: number, y: number, height = 40): FigmaNode => ({ type: 'INSTANCE', name, fills: [white], strokes: [line], cornerRadius: 6, ...at(x, y, 300, height), children: [say(value, x + 12, y + 10)] });

test('labels: beside the box, a little higher, with a "*" of its own; a box without one is told', () => {
  assert.deepEqual(brief(page(say('First name', 40, 52), box(200, 40, 300, 40), say('*', 80, 120), say('Email', 40, 120), box(40, 144, 300, 40), say('City', 40, 220), box(40, 272, 300, 40))), ['input: First name', 'input: Email *', 'input: City']);
  const { notes } = made(page(say('Address', 40, 40), box(40, 64, 300, 40), box(40, 116, 300, 40)), 'step');
  assert.ok(notes.some(note => note.startsWith('An empty box without a label was left out')), notes.join('\n'));
});
test('library fields: the control inside a "Field" decides, an open menu gives the choices, every kind is one the studio has', () => {
  assert.deepEqual(brief(page(frame('Field', 40, 40, 300, 70, [say('Country', 40, 40), control('Dropdown', 'United Kingdom', 40, 64)]), frame('Menu', 40, 108, 300, 100, [say('France', 52, 116), say('Spain', 52, 146)], { fills: [white] }), frame('Field', 40, 240, 300, 110, [say('Notes', 40, 240), control('Textarea', 'None', 40, 264, 80)]), field('File upload', 'Photos', 'Drop files', 40, 400), field('Slider', 'Damage', '', 40, 500))), ['select: Country [First choice/Second choice]', 'card: ', 'text: France', 'text: Spain', 'textarea: Notes', 'fileupload: Photos', 'slider: Damage']);
  assert.deepEqual(brief(page(say('Country', 40, 40), control('Dropdown', 'France', 40, 64), frame('Menu', 40, 108, 300, 100, [say('France', 52, 116), say('Spain', 52, 146)], { fills: [white] }))), ['select: Country [France/Spain]']);
});
test('radio buttons: side by side, close together, and called only "Option"', () => {
  const pair = (name: string, x: number, y: number, across: boolean) => ['Yes', 'No'].map((label, at) => mark(name, label, across ? x + at * 100 : x, across ? y : y + at * 22));
  assert.deepEqual(brief(page(say('Injured?', 40, 40), say('Police told?', 400, 40), ...pair('Radio', 40, 64, true), ...pair('Radio', 400, 64, true))), ['radio: Injured? [Yes/No]', 'radio: Police told? [Yes/No]']);
  assert.deepEqual(brief(page(frame('Radio group', 40, 40, 300, 70, [say('Injured?', 40, 40), ...pair('Radio', 40, 64, false)]), frame('Radio group', 40, 116, 300, 70, [say('Police told?', 40, 116), ...pair('Option', 40, 140, false)]))), ['radio: Injured? [Yes/No]', 'radio: Police told? [Yes/No]']);
  assert.deepEqual(brief(page(say('Extras', 40, 40), frame('Checkbox group', 40, 64, 300, 50, [mark('Option', 'Legal cover', 40, 64), mark('Option', 'Courtesy car', 40, 90)]))), ['text: Extras', 'checkbox: Legal cover', 'checkbox: Courtesy car']);
});
test('a section called after a part is still a section, and a rectangle behind its content is a card', () => {
  assert.deepEqual(brief(page(frame('Select plan', 40, 40, 600, 160, [say('Select plan', 56, 56, { size: 20, weight: 600 }), say('Basic covers third party only.', 56, 100), say('Premium covers everything.', 56, 130)]), frame('Notification settings', 40, 240, 600, 100, [say('Notifications', 56, 250), mark('Checkbox', 'Email me', 56, 280)]))), ['heading: Select plan', 'text: Basic covers third party only.', 'text: Premium covers everything.', 'text: Notifications', 'checkbox: Email me']);
  assert.deepEqual(brief(page(say('Summary', 40, 40), box(40, 72, 500, 180), say('Policy number', 56, 90), say('AB-123', 300, 90), say('Excess', 56, 130)), 'page').map(line => line.split(':')[0]), ['text', 'card', 'text', 'text', 'text']);
  assert.deepEqual(brief(page(say('Name', 40, 40), box(40, 64, 300, 40), say('e.g. Kim', 52, 74))), ['input: Name']);
});
test('tables: a cell stays in its column, a toolbar is not the header, and what is cut is told', () => {
  const row = (y: number, cells: string[]) => frame('Row', 40, y, 1400, 32, cells.flatMap((cell, at) => cell ? [say(cell, 40 + at * 140, y + 8)] : []));
  const rows = [row(90, ['ID', 'Status', 'Amount']), ...Array.from({ length: 9 }, (_, at) => row(122 + at * 32, [`C-${at}`, at === 1 ? '' : 'Open', '£1,000']))];
  const { all, notes } = made(page(frame('Table', 40, 40, 1400, 500, [say('Claims', 40, 50), { type: 'INSTANCE', name: 'Button', fills: [blue], ...at(620, 40, 100, 32), children: [say('Export', 640, 50)] }, ...rows])), 'page');
  const lines = all[0].detail!.split('\n'); assert.equal(all[0].text, 'Claims'); assert.equal(lines[0], 'ID, Status, Amount'); assert.equal(lines[2], 'C-1, , £1000');
  assert.ok(notes.some(note => /Left out of the table “Claims”: 2 example rows, “Export”/.test(note)), notes.join('\n'));
  assert.equal(made(page(frame('Frame 5', 40, 80, 1400, 300, rows.filter((_, at) => at !== 2))), 'page').all[0].kind, 'datatable');
});
test('other scripts, line breaks, hidden help: kept or told', () => {
  const { all, notes } = made(page(say('姓名', 40, 40), box(40, 64, 300, 40), say('Straße', 40, 120), box(40, 144, 300, 40), say('One\n• Two', 40, 220), { type: 'INSTANCE', name: 'Tooltip', fills: [ink], ...at(40, 300, 200, 40), children: [say('Your legal name', 60, 310)] }, frame('Clip', 40, 400, 100, 40, [say('Far away', 4000, 4000)], { clipsContent: true })), 'step');
  assert.deepEqual(all.map(part => part.property ?? part.text), ['Answer', 'Strasse', 'One\n• Two']);
  assert.ok(notes.some(note => note.includes('needs Latin letters'))); assert.ok(notes.some(note => note.includes('“Your legal name”')));
  assert.equal(words('می\u200cخواهم'), 'می خواهم');
});
test('a very large or very deep frame stays within what a file may hold', () => {
  const many = Array.from({ length: 600 }, (_, index) => say(`Line ${index}`, 0, index * 30));
  const { notes, all } = made({ type: 'FRAME', name: 'Long', ...at(0, 0, 400, 18000), children: many }, 'page');
  assert.ok(all.length <= 300); assert.ok(notes.some(note => note.includes('parts were left out')));
  let deep: FigmaNode = { type: 'FRAME', name: 'Inner', fills: [white], strokes: [line], ...at(0, 0, 300, 300), children: [say('One', 0, 0), say('Two', 0, 40)] };
  for (let index = 0; index < 40; index += 1) deep = { type: 'FRAME', name: 'Wrap', fills: [white], strokes: [line], ...at(0, 0, 300, 400), children: [deep, say(`Beside ${index}`, 0, 320 + index)] };
  made(deep, 'page');
  assert.equal(tooLarge(deep), false);
  assert.equal(tooLarge({ children: Array.from({ length: 15_001 }, () => ({})) }), true);
  let chain: FigmaNode = {}; for (let index = 0; index < 5000; index += 1) chain = { children: [chain] };
  assert.equal(tooLarge(chain), true);
});
test('links: a design link with a frame; anything else says what to do', () => {
  assert.deepEqual(figmaLink('https://www.figma.com/design/AbCdEf123456/My-file?node-id=12-345&t=x'), { key: 'AbCdEf123456', node: '12:345' });
  assert.deepEqual(figmaLink(' https://figma.com/file/AbCdEf123456?node-id=1%3A2 '), { key: 'AbCdEf123456', node: '1:2' });
  assert.equal(figmaLink('https://www.figma.com/design/AbCdEf123456/branch/ZyXwVu987654/F?node-id=1-2').key, 'ZyXwVu987654');
  for (const [bad, says] of [['hello', /whole link/], ['https://www.figma.com.evil.test/design/AbCdEf123456/x?node-id=1-2', /not a link to figma/], ['http://www.figma.com/design/AbCdEf123456/x?node-id=1-2', /not a link/], ['https://www.figma.com/board/AbCdEf123456/x?node-id=1-2', /design file/], ['https://www.figma.com/design/AbCdEf123456/x', /which frame/], ['https://www.figma.com/design/AbCdEf123456/x?node-id=1-2,3', /which frame/]] as const) assert.throws(() => figmaLink(bad), says);
});

const TOKEN = 'figd_abcdefghijklmnopqrstuvwxyz', LINK = 'https://www.figma.com/design/AbCdEf123456/My-file?node-id=1-2';
const answering = (status: number, body: unknown, headers: Record<string, string> = {}) => { const calls: { url: string; init?: RequestInit }[] = []; return { calls, ask: (async (url: string, init?: RequestInit) => { calls.push({ url, init }); return new Response(JSON.stringify(body), { status, headers }); }) as unknown as typeof fetch }; };
test('reading a frame: one request, to Figma only, with the token in its header', async () => {
  const { calls, ask } = answering(200, { nodes: { '1:2': { document: LIBRARY } } });
  const screen = await readFigma(LINK, TOKEN, ask);
  assert.equal(screen.file.name, 'Report a leak');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.figma.com/v1/files/AbCdEf123456/nodes?ids=1%3A2');
  assert.deepEqual(calls[0].init?.headers, { 'X-Figma-Token': TOKEN });
  assert.equal(calls[0].init?.redirect, 'error');
  assert.ok(!JSON.stringify(screen).includes(TOKEN));
});
test('reading a frame: each refusal says what to do', async () => {
  for (const [status, body, says, headers] of [[403, {}, /token is wrong/, {}], [404, {}, /no such file/, {}], [429, {}, /in 4 days/, { 'retry-after': '350000' }], [500, {}, /error \(500\)/, {}], [200, { nodes: { '1:2': null } }, /no such frame/, {}], [200, { nodes: { '1:2': { document: { type: 'CANVAS' } } } }, /whole page/, {}], [200, { nodes: { '1:2': { document: { type: 'FRAME', children: [] } } } }, /no text or fields/, {}]] as const)
    await assert.rejects(readFigma(LINK, TOKEN, answering(status, body, headers).ask), says);
  await assert.rejects(readFigma(LINK, 'bad token\nX: y', answering(200, {}).ask), /does not look like/);
  await assert.rejects(readFigma(LINK, TOKEN, (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch), /cannot reach/);
  assert.equal(waitWords(null), 'later'); assert.equal(waitWords('60'), 'in 60 seconds');
});
test('the endpoint answers the studio page only, and is behind the studio key', async () => {
  const call = async (headers: Record<string, string>, method = 'POST') => { const { ask, calls } = answering(200, { nodes: { '1:2': { document: LIBRARY } } }); let text = ''; const res = { statusCode: 0, setHeader() {}, end(body: string) { text = body; } }; const req = Object.assign((async function* () { yield Buffer.from(JSON.stringify({ link: LINK, token: TOKEN })); })(), { headers, method }); await figmaMiddleware(ask)(req as never, res as never); return { status: res.statusCode, text, calls: calls.length }; };
  const good = { host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173', 'x-studio-figma': '1' };
  assert.equal((await call(good)).status, 200);
  for (const bad of [{ ...good, origin: 'https://evil.test' }, { ...good, host: 'evil.test' }, { host: good.host, origin: good.origin }]) { const answer = await call(bad as never); assert.equal(answer.status, 403); assert.equal(answer.calls, 0); }
  assert.ok(needsStudioToken('POST', '/figma'));
});
