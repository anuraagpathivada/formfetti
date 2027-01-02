// Field types Pega has as their own components (Cosmos Currency, Number, Email, Phone, URL, DateTime): a "Type" option
// on Text input and Date, mapped to the HTML input type every target draws and to the subtype a published Pega Field
// declares (which decides the properties App Studio offers it for).
import type { StudioNode } from './studio.ts';

// 'scan' = Pega's Scanner (a text input with a camera button for barcodes and QR codes; Cosmos from Infinity 26.1.1,
// see pega-requirements.ts): other targets draw a text input.
export const inputTypes = ['text', 'number', 'currency', 'percentage', 'email', 'phone', 'url', 'scan'] as const;
export const dateTypes = ['date', 'datetime', 'time'] as const;
export type InputType = typeof inputTypes[number];

export const inputTypeOf = (node: Pick<StudioNode, 'kind' | 'options'>): InputType | '' => node.kind === 'input' && (inputTypes as readonly string[]).includes(String(node.options?.type)) ? node.options.type as InputType : node.kind === 'input' ? 'text' : '';
export const dateTypeOf = (node: Pick<StudioNode, 'kind' | 'options'>) => node.kind === 'date' && (dateTypes as readonly string[]).includes(String(node.options?.type)) ? node.options.type as typeof dateTypes[number] : 'date';

/** The HTML input type of a text input or date field. */
export function htmlInputType(node: Pick<StudioNode, 'kind' | 'options'>): string {
  if (node.kind === 'date') return { date: 'date', datetime: 'datetime-local', time: 'time' }[dateTypeOf(node)];
  return { text: 'text', number: 'number', currency: 'number', percentage: 'number', email: 'email', phone: 'tel', url: 'url', scan: 'text', '': 'text' }[inputTypeOf(node)];
}
/** Numbers are written as numbers (Pega Decimal, Integer, Currency, Percentage properties). */
export const isNumericInput = (node: Pick<StudioNode, 'kind' | 'options'>) => ['number', 'currency', 'percentage'].includes(inputTypeOf(node));

/** "Hide what is typed": dots on the screen with a Show button (text, email and phone). The screen only: the value is saved
 *  and sent as typed. Who may see it is Pega's own access control (guidelines.ts sensitive-field). */
export const hidesTyping = (node: Pick<StudioNode, 'kind' | 'options'>) => node.options?.sensitive === true && ['text', 'email', 'phone'].includes(inputTypeOf(node));

/** A phone number as Pega's ValidPhoneNumber rule takes it: without a "+" only digits, "-" and "x" (read in the rule, 26.1.2;
 *  live 2027-01-02: "020 7946 0202" was refused). Spaces, brackets and dots go when the person leaves the field; a number
 *  with "+", or anything else, stays as typed. The same expression is in StudioChat, StudioCase and the runner. */
export const TIDY_PHONE = ".replace(/^[\\d\\s().xX-]+$/, typed => typed.replace(/[\\s().]/g, ''))";
/** The onBlur of a phone field in generated React ('' for every other field). */
export const phoneBlur = (node: Pick<StudioNode, 'kind' | 'options'>, set: string): string => inputTypeOf(node) === 'phone'
  ? ` onBlur={e => { const tidy = e.target.value${TIDY_PHONE}; if (tidy !== e.target.value) ${set}(tidy); }}` : '';

/** Subtype of a published Pega Field for a text input or date. */
export function pegaSubtype(node: Pick<StudioNode, 'kind' | 'options'>): string | undefined {
  // Names as Pega's component builder knows them (@pega/dx-component-builder-sdk field configs).
  if (node.kind === 'date') return { date: 'Date', datetime: 'DateTime', time: 'TimeOfDay' }[dateTypeOf(node)];
  if (node.kind !== 'input') return undefined;
  return { text: 'Text', number: 'Decimal', currency: 'Decimal-Currency', percentage: 'Decimal-Percentage', email: 'Text-Email', phone: 'Text-Phone', url: 'Text-URL', scan: 'Text', '': 'Text' }[inputTypeOf(node)];
}

const NUMBER_LIKE: Record<string, string> = { number: 'number-input', percentage: 'number-input', currency: 'currency-input', phone: 'phone-input' };
/** The control type in a field's test ID, as Pega names it for its own control of the same kind (sources: src/test-ids.ts). */
export function testIdType(node: Pick<StudioNode, 'kind' | 'options'>): string {
  switch (node.kind) {
    case 'input': return NUMBER_LIKE[inputTypeOf(node)] ?? 'input';
    case 'textarea': return 'text-area';
    case 'select': return 'select';
    case 'checkbox': case 'switch': return 'checkbox';
    case 'date': return 'date-input';
    case 'slider': case 'range': return 'slider';
    // Radio buttons, toggle groups, ratings and tags: Pega has no single control token for these (its radio group is a
    // fieldset named by the label); the field keeps "input", each option is "<Test ID>:<option value>".
    default: return 'input';
  }
}

