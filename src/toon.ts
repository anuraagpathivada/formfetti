// A reader for the compact "TOON" text Pega's authoring tool answers with (get-rule, list-rules…): `key: value` lines
// nested by two-space indentation, lists as `key[N]:` with `- ` items, flat lists of objects as a table
// `key[N]{a,b}:` followed by CSV rows, and short lists of values inline `key[N]: a,b`. Quoted values are JSON strings.
// Every value is kept as text (Pega's rule fields are text), so what is read can be sent back exactly as Pega keeps it.
// Seen on 26.1.1 (2026-12-10): a Currency field's pyNumberDisplay page and a Data Reference's pyColumns table inside a
// view's pyContent list.

export type ToonValue = string | ToonObject | ToonValue[];
export interface ToonObject { [key: string]: ToonValue }

interface Line { indent: number; text: string }

/** One CSV row of a TOON table or inline list: commas split, double quotes group and are JSON strings. */
export function toonCells(text: string): string[] {
  const cells: string[] = [];
  let at = 0;
  while (at <= text.length) {
    if (text[at] === '"') {
      let end = at + 1;
      while (end < text.length && !(text[end] === '"' && text[end - 1] !== '\\')) end++;
      const raw = text.slice(at, end + 1);
      try { cells.push(JSON.parse(raw) as string); } catch { cells.push(raw); }
      at = end + 2;
    } else {
      const end = text.indexOf(',', at);
      cells.push(text.slice(at, end < 0 ? text.length : end));
      if (end < 0) break;
      at = end + 1;
    }
  }
  return cells;
}

const scalar = (raw: string): string => {
  const value = raw.trim();
  if (value.startsWith('"')) { try { return JSON.parse(value) as string; } catch { return value; } }
  return value;
};

const FIELD = /^([A-Za-z_$][\w$.-]*)(?:\[(\d+)\])?(?:\{([^}]*)\})?:(?: (.*))?$/;

/** Reads TOON text into plain objects, lists and text values. Lines it cannot read are skipped. */
export function decodeToon(text: string): ToonObject {
  const lines: Line[] = text.split('\n').filter(line => line.trim()).map(line => ({ indent: line.length - line.trimStart().length, text: line.trim() }));
  let at = 0;

  // The fields of an object whose lines start at `indent`; `first` is a field already taken from a list item's dash line.
  const object = (indent: number, first?: string): ToonObject => {
    const out: ToonObject = {};
    if (first !== undefined) field(first, indent, out);
    while (at < lines.length && lines[at].indent === indent && !lines[at].text.startsWith('- ')) {
      const line = lines[at++];
      field(line.text, indent, out);
    }
    return out;
  };

  // One `key…: value` line (already consumed) at `indent`; its children, when any, follow deeper.
  const field = (text: string, indent: number, out: ToonObject) => {
    const match = FIELD.exec(text);
    if (!match) { while (at < lines.length && lines[at].indent > indent) at++; return; }
    const [, key, count, columns, value] = match;
    const deeper = at < lines.length && lines[at].indent > indent ? lines[at].indent : -1;
    if (count === undefined) {
      if (value !== undefined && value !== '') out[key] = scalar(value);
      else out[key] = deeper > 0 ? object(deeper) : '';
      return;
    }
    if (columns !== undefined) {
      const names = toonCells(columns);
      const rows: ToonObject[] = [];
      while (at < lines.length && deeper > 0 && lines[at].indent === deeper) {
        const cells = toonCells(lines[at++].text);
        rows.push(Object.fromEntries(names.map((name, index) => [name, cells[index] ?? ''])));
      }
      out[key] = rows;
      return;
    }
    if (value !== undefined && value !== '') { out[key] = toonCells(value); return; }
    const items: ToonValue[] = [];
    while (at < lines.length && deeper > 0 && lines[at].indent === deeper && lines[at].text.startsWith('- ')) {
      const rest = lines[at++].text.slice(2);
      // An object item: its first field on the dash line, the others two deeper than the dash.
      if (FIELD.test(rest)) items.push(object(deeper + 2, rest));
      else items.push(scalar(rest));
    }
    out[key] = items;
  };

  const root: ToonObject = {};
  while (at < lines.length) {
    const indent = lines[at].indent;
    Object.assign(root, object(indent));
    if (at < lines.length && lines[at].indent !== indent) at++;
  }
  return root;
}

/** A copy without Pega's own stamps (pxCreate…, pxUpdate…, pxSave…), at every depth: Pega sets those itself. */
export function withoutStamps<T extends ToonValue>(value: T): T {
  if (Array.isArray(value)) return value.map(item => withoutStamps(item)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([key]) => !/^px(Create|Update|Save)/.test(key)).map(([key, item]) => [key, withoutStamps(item)])) as T;
  }
  return value;
}
