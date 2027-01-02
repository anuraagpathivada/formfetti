// A made-up frame as Figma's REST API sends one: for the tests (src/figma-screen.test.ts), the design audit and the docs picture.
import type { FigmaNode } from '../src/figma-screen.ts';

export const ink = { type: 'SOLID', color: { r: 0.1, g: 0.1, b: 0.1, a: 1 } }, white = { type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 } }, blue = { type: 'SOLID', color: { r: 0.1, g: 0.3, b: 0.9, a: 1 } }, line = { type: 'SOLID', color: { r: 0.8, g: 0.8, b: 0.8, a: 1 } };
export const at = (x: number, y: number, width: number, height: number) => ({ absoluteBoundingBox: { x, y, width, height } });
export const say = (characters: string, x: number, y: number, more: { size?: number; weight?: number; width?: number } = {}): FigmaNode => ({ type: 'TEXT', name: characters, characters, fills: [ink], style: { fontSize: more.size ?? 14, fontWeight: more.weight ?? 400 }, ...at(x, y, more.width ?? characters.length * 7, (more.size ?? 14) * 1.4) });
export const box = (x: number, y: number, width: number, height: number, more: FigmaNode = {}): FigmaNode => ({ type: 'RECTANGLE', name: 'Rectangle 1', fills: [white], strokes: [line], cornerRadius: 6, ...at(x, y, width, height), ...more });
/** A library's field: label above, a framed box with a hint in it. */
export const field = (name: string, label: string, hint: string, x: number, y: number, width = 300): FigmaNode => ({ type: 'INSTANCE', name, ...at(x, y, width, 64), children: [say(label, x, y), { type: 'FRAME', name: 'Box', fills: [white], strokes: [line], cornerRadius: 6, ...at(x, y + 24, width, 40), children: [say(hint, x + 12, y + 34)] }] });
export const button = (label: string, x: number, y: number, fill = blue): FigmaNode => ({ type: 'INSTANCE', name: 'Button/Primary', fills: [fill], cornerRadius: 8, ...at(x, y, 120, 40), children: [say(label, x + 60 - label.length * 3.5, y + 10)] });

export const LIBRARY: FigmaNode = { type: 'FRAME', name: 'Report a leak', fills: [white], ...at(0, 0, 720, 900), children: [
  say('Report a leak', 40, 40, { size: 28, weight: 700 }), say('It takes about three minutes. Turn the water off first if you can.', 40, 90),
  { type: 'FRAME', name: 'Leak card', fills: [white], strokes: [line], cornerRadius: 12, ...at(40, 130, 640, 420), children: [
    say('The leak', 64, 150, { size: 20, weight: 600 }),
    { type: 'FRAME', name: 'Row', ...at(64, 190, 600, 64), children: [field('Select', 'Room *', 'Select a room', 64, 190, 290), field('Input/Default', 'First noticed', 'dd/mm/yyyy', 374, 190, 290)] },
    field('Text Area', 'What can you see?', 'Describe it', 64, 280, 600),
    { type: 'FRAME', name: 'Radio group', ...at(64, 360, 300, 90), children: [say('Is the water still running?', 64, 360), { type: 'INSTANCE', name: 'RadioButton', ...at(64, 386, 100, 20), children: [{ type: 'ELLIPSE', name: 'Dot', ...at(64, 386, 20, 20) }, say('Yes', 92, 388)] }, { type: 'INSTANCE', name: 'RadioButton', ...at(64, 412, 100, 20), children: [{ type: 'ELLIPSE', name: 'Dot', ...at(64, 412, 20, 20) }, say('No, I turned it off', 92, 414)] }] },
    { type: 'INSTANCE', name: 'Checkbox', ...at(64, 480, 300, 20), children: [{ type: 'FRAME', name: 'Box', strokes: [line], ...at(64, 480, 20, 20) }, say('Someone is at home today', 92, 482)] },
  ] },
  button('Cancel', 420, 600, white), button('Submit', 560, 600), button('Call us', 40, 600),
  { ...say('Hidden note', 40, 700), visible: false },
] };
