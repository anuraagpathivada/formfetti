// Choices from a data page (a dropdown, radio buttons, checkboxes… whose options come from a list data page): the value
// field must be unique, or the list shows duplicate entries and a saved value can stand for several records (reported on
// Pega's forums as stale or duplicate values in data-page dropdowns: forums.pega.com/t/…/11536).
// Set up's preview reads each such data page once through the DX API (a documented read, POST data_views) and says
// whether the value field is unique.
import { flatten, propertyName } from './studio.ts';
import type { Design, StudioNode } from './studio.ts';
import { choiceSourceOf } from './widgets.ts';

export interface ChoiceCheck { node: StudioNode; dataPage: string; keyProperty: string; labelProperty: string; rows: number; repeats: { value: string; count: number }[]; empty: number; problem?: string }

/** The values that occur more than once (most frequent first) and how many rows have no value. */
export function repeatedValues(rows: readonly Record<string, unknown>[], key: string): { repeats: { value: string; count: number }[]; empty: number } {
  const counts = new Map<string, number>();
  let empty = 0;
  for (const row of rows) {
    const raw = key.split('.').reduce<unknown>((value, part) => (value && typeof value === 'object' ? (value as Record<string, unknown>)[part] : undefined), row);
    const value = raw === undefined || raw === null ? '' : String(raw).trim();
    if (!value) { empty += 1; continue; }
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return { repeats: [...counts].filter(([, count]) => count > 1).map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count), empty };
}

export type DataViewQuery = (dataPage: string, fields: string[]) => Promise<Record<string, unknown>[]>;

/** Reads each data-page choice list of the design once and checks its value field. Never throws: a failed read is a problem line. */
export async function checkChoiceSources(design: Design, query: DataViewQuery): Promise<ChoiceCheck[]> {
  const found = flatten(design.root).flatMap(node => { const source = choiceSourceOf(node); return source ? [{ node, source }] : []; });
  return Promise.all(found.map(async ({ node, source }) => {
    const base = { node, dataPage: source.dataPage, keyProperty: source.keyProperty, labelProperty: source.labelProperty };
    try {
      const rows = await query(source.dataPage, [...new Set([source.keyProperty, source.labelProperty])]);
      return { ...base, rows: rows.length, ...repeatedValues(rows, source.keyProperty) };
    } catch (error) {
      return { ...base, rows: 0, repeats: [], empty: 0, problem: error instanceof Error ? error.message : String(error) };
    }
  }));
}

/** One Set up preview line per choice list: unique, repeated (with examples and what to do), or not readable. */
export function choiceCheckLine(check: ChoiceCheck): { label: string; status: 'done' | 'todo' | 'skipped'; detail: string } {
  const name = `${check.node.text || check.node.name} (.${propertyName(check.node)})`;
  const label = `Choices ${check.dataPage}`;
  if (check.problem) return { label, status: 'skipped', detail: `${name}: the studio could not read ${check.dataPage} (${check.problem.slice(0, 160)}).` };
  if (!check.repeats.length) return { label, status: 'done', detail: `${name}: ${check.rows} rows, the value field ${check.keyProperty} is unique${check.empty ? ` (${check.empty} without a value are left out of the list)` : ''}.` };
  const examples = check.repeats.slice(0, 3).map(item => `"${item.value.slice(0, 40)}" ×${item.count}`).join(', ');
  return { label, status: 'todo', detail: `${name}: the value field ${check.keyProperty} repeats in ${check.dataPage} (${check.repeats.length} values, e.g. ${examples}), so the list shows duplicates and a saved value can match several records. Use a unique field as the value (usually pyGUID or pyID) and keep ${check.labelProperty} as the label.` };
}
