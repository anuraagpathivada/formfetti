// What kind of value a studio field holds and what a Pega property holds, in the few families that matter when a
// property's type changes in Pega: a number typed into a date property is refused on Submit. '' = not known or not one
// value (references, uploads, your own components): never compared.
import type { StudioNode } from './studio-model.ts';

export type ValueFamily = '' | 'text' | 'choice' | 'number' | 'boolean' | 'date' | 'datetime' | 'time' | 'list';
const NUMBER_INPUTS = new Set(['number', 'currency', 'percentage']);

export function designFamily(node: Pick<StudioNode, 'kind' | 'options'>): ValueFamily {
  const type = String(node.options?.type ?? '');
  switch (node.kind) {
    case 'input': return NUMBER_INPUTS.has(type) ? 'number' : 'text';
    case 'textarea': case 'richtext': return 'text';
    case 'select': case 'radio': case 'togglegroup': return 'choice';
    case 'slider': case 'rating': return 'number';
    case 'checkbox': case 'switch': return 'boolean';
    case 'date': return type === 'datetime' ? 'datetime' : type === 'time' ? 'time' : 'date';
    case 'region': case 'multiselect': case 'checkboxgroup': return 'list';
    default: return '';
  }
}

/** A Pega type as the DX API ("True-False", "Date Time", "Page List") or a property rule (pyStringType) names it. */
export function pegaFamily(type: string | undefined): ValueFamily {
  const t = (type ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (/^(text|textsingleline|textparagraph|textarea|identifier|picklist|email|phone|url)$/.test(t)) return 'text';
  if (/^(integer|decimal|double|number|currency|percentage)$/.test(t)) return 'number';
  if (/^(truefalse|boolean)$/.test(t)) return 'boolean';
  if (/^(date|dateonly)$/.test(t)) return 'date';
  if (t === 'datetime') return 'datetime';
  if (/^(timeofday|time)$/.test(t)) return 'time';
  if (/^(pagelist|valuelist|stringlist)$/.test(t)) return 'list';
  return '';
}

/** Whether the property can hold what the field sends. A text property takes any single value; choices also fit numbers
 *  and yes/no; unknown types always fit. */
export const familiesFit = (design: ValueFamily, pega: ValueFamily): boolean =>
  !design || !pega || design === pega || (design === 'choice' && (pega === 'number' || pega === 'boolean')) || (pega === 'text' && design !== 'list');

export const familyWords: Record<ValueFamily, string> = { '': 'unknown', text: 'text', choice: 'a choice', number: 'a number', boolean: 'yes/no', date: 'a date', datetime: 'a date and time', time: 'a time', list: 'a list' };
