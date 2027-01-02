// What the checks say to the person's own AI tool, in lines: used by the MCP server
// (server/own-tool.ts).
import { drawPlan, readPlan } from './redesign-brief.ts';
import type { Brief } from './redesign-brief.ts';
import { nothingChanged } from './screen-change.ts';
import { readScreen } from './screen-file.ts';
import type { Design } from './studio.ts';

export interface ToolReport { ok: boolean; lines: string[]; design?: Design; /** A change that changes nothing. */ same?: boolean; /** How many lines say FIX. */ fixes: number }
const drawn = (drawing: string[]) => drawing.length ? ['', ...drawing.map(line => `  ${line}`), ''] : [];
const said = (fix: string[], note: string[]) => [...fix.map(line => `  FIX   ${line}`), ...note.map(line => `  note  ${line}`)];

export function screenReport(value: unknown): ToolReport {
  const { design, fix, note, drawing, hosts, properties, dataPages } = readScreen(value);
  const names = [properties.length && `properties ${properties.map(name => `.${name}`).join(', ')}`, dataPages.length && `data pages ${dataPages.join(', ')}`].filter(Boolean).join('; ');
  return { ok: !fix.length, design, fixes: fix.length, lines: [...drawn(drawing), ...said(fix, note),
    ...(hosts.length ? [`  note  It loads pictures, films or maps from the internet: ${hosts.join(', ')}.`] : []),
    ...(names && !fix.length ? [`  note  Nobody checked these names against a Pega application: ${names}.`] : [])] };
}

export function changeReport(base: Design, value: unknown, drawing = true): ToolReport {
  const reading = readScreen(value, base), { design, fix, note, changes } = reading, same = !!changes && nothingChanged(changes);
  const list = changes && !same ? ([['Fields taken out', changes.lostFields], ['Added', changes.added], ['Changed', changes.changed], ['Moved', [...new Set(changes.moved)]], ['Taken out', changes.removed]] as const).flatMap(([title, lines]) => lines.map(line => `  ${title}: ${line}`)) : [];
  return { ok: !fix.length, design, same, fixes: fix.length, lines: [...(drawing ? drawn(reading.drawing) : []), ...list, ...said(fix, note),
    ...(changes?.lostFields.length ? ['  note  A field was taken out: its answer is no longer asked for. Do this only when the person asked for it, and tell them.'] : []),
    ...(changes?.rules.length ? [`  note  These parts have rules, which stay: ${changes.rules.join(', ')}. Ask the person to check that they still fit.`] : []),
    ...(reading.hosts.length ? [`  note  New addresses it loads from: ${reading.hosts.join(', ')}.`] : [])] };
}

export function planReport(brief: Brief, plan: unknown): ToolReport & { screens: number } {
  const reading = readPlan(brief, plan);
  const layout = reading.screens.flatMap(screen => ['', ...drawPlan(brief.screens.find(item => item.id === screen.id)!, screen.sections).map(line => `  ${line}`)]);
  return { ok: !reading.fix.length, fixes: reading.fix.length, screens: reading.screens.length, lines: [...layout, '', ...said(reading.fix, reading.note)] };
}
