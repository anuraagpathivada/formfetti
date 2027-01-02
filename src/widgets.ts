// Dynamic components (runtime/StudioWidgets.tsx): which kinds they are and their runtime settings. Pure, used by the
// canvas, every exporter and tests.
import { propertyName } from './studio.ts';
import type { StudioNode } from './studio.ts';
import type { WidgetColors, WidgetSpec } from './runtime/StudioWidgets.tsx';

export const dynamicKinds = new Set(['timer', 'countdown', 'signature', 'ranking', 'multiselect', 'checkboxgroup', 'richtext', 'location', 'userref', 'reference']);
/** Kinds whose value is a Pega property: timer seconds (written), countdown date (read), ranking order (written),
 * several choices (a list). */
export const boundDynamicKinds = new Set(['timer', 'countdown', 'ranking', 'multiselect', 'checkboxgroup', 'richtext', 'location', 'userref', 'reference']);
/** Several choices: in Pega a list Data Reference (Mode Multi-select, Display as Combobox / Checkbox group). A custom
 * Pega Field can only bind one value, so published templates leave a region for Pega's own control. */
export const listChoiceKinds: ReadonlySet<string> = new Set(['multiselect', 'checkboxgroup']);
/** Pega field types that Pega draws with its own control in a published template (a region for it) and in Run in Pega:
 * several choices, rich text, user reference, location and a single case or data reference. Live everywhere else. */
export const pegaControlKinds: ReadonlySet<string> = new Set([...listChoiceKinds, 'richtext', 'location', 'userref', 'reference']);
/** A picker's records: "Label|key|column|column" per line. */
export const pickRowsOf = (detail: string) => detail.split('\n').map(line => line.trim()).filter(Boolean).map(line => { const [label, value, ...extra] = line.split('|').map(part => part.trim()); return { label, value: value || label, ...(extra.length ? { extra } : {}) }; });
const listOf = (value: unknown) => String(value ?? '').split(',').map(part => part.trim()).filter(Boolean).slice(0, 8);
/** "Label|key" per line (key defaults to the label). */
export const choicesOf = (detail: string) => detail.split('\n').map(line => line.trim()).filter(Boolean).map(line => { const [label, value] = line.split('|').map(part => part.trim()); return { label, value: value || label }; });
const lines = (text: string) => text.split('\n').map(line => line.trim()).filter(Boolean);
/** Choice fields that can take their choices from a list data page (key/label): Options → Choices from a data page.
 *  Tags too: the data page's records are the suggested tags (the published template's field loads them, pega-fields.ts). */
export const sourcedChoiceKinds: ReadonlySet<string> = new Set(['select', 'radio', 'togglegroup', 'tags']);
/** A choice field's "Data page parameters" option (a JSON object of fixed values, src/rich.ts): its values as the
 *  published template sends them (text, finite numbers, null); {} when empty or not such an object. */
export function choiceParametersOf(node: Pick<StudioNode, 'options'>): Record<string, string | number | null> {
  const text = String(node.options?.dataPageParameters ?? '').trim();
  if (!text) return {};
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const entries = Object.entries(parsed as Record<string, unknown>).filter((entry): entry is [string, string | number | null] => entry[1] === null || typeof entry[1] === 'string' || (typeof entry[1] === 'number' && Number.isFinite(entry[1])));
    return Object.fromEntries(entries);
  } catch { return {}; }
}
/** Where a dropdown, radio buttons or toggle group reads its choices (the same keys the published template's settings
 *  use, pega-fields.ts); undefined with fixed choices. Same shape as a reference picker's source. */
export function choiceSourceOf(node: Pick<StudioNode, 'kind' | 'options'>): { dataPage: string; labelProperty: string; keyProperty: string; columns: string[]; parameters?: Record<string, string | number | null> } | undefined {
  if (!sourcedChoiceKinds.has(node.kind)) return undefined;
  const dataPage = String(node.options?.dataPageName ?? '').trim();
  if (!/^D_[A-Za-z0-9_]{1,100}$/.test(dataPage)) return undefined;
  const path = (value: unknown, fallback: string) => { const text = String(value ?? '').trim().replace(/^\./, ''); return /^[A-Za-z_][\w.]{0,120}$/.test(text) ? text : fallback; };
  const parameters = choiceParametersOf(node);
  return { dataPage, labelProperty: path(node.options?.labelProperty, 'pyLabel'), keyProperty: path(node.options?.keyProperty, 'pyID'), columns: [], ...(Object.keys(parameters).length ? { parameters } : {}) };
}
/** Where a ranking reads its items: a list data page (options dataPageName, labelProperty: each record's label is one
 *  item, and the order of labels is saved); undefined with the fixed items in Supporting text. */
export function rankSourceOf(node: Pick<StudioNode, 'kind' | 'options'>): { dataPage: string; labelProperty: string; keyProperty: string; columns: string[] } | undefined {
  if (node.kind !== 'ranking') return undefined;
  const dataPage = String(node.options?.dataPageName ?? '').trim();
  if (!/^D_[A-Za-z0-9_]{1,100}$/.test(dataPage)) return undefined;
  const text = String(node.options?.labelProperty ?? '').trim().replace(/^\./, '');
  const labelProperty = /^[A-Za-z_][\w.]{0,120}$/.test(text) ? text : 'pyLabel';
  return { dataPage, labelProperty, keyProperty: labelProperty, columns: [] };
}
const num = (value: unknown, fallback: number) => Number.isFinite(Number(value)) ? Number(value) : fallback;

export function widgetSpec(node: StudioNode): WidgetSpec {
  const property = boundDynamicKinds.has(node.kind) && node.property ? propertyName(node) : '';
  switch (node.kind) {
    case 'timer': return { kind: 'timer', label: node.text, property, warnAt: num(node.options?.warnAt, 5), alertAt: num(node.options?.alertAt, 10) };
    case 'countdown': return { kind: 'countdown', label: node.text, property, target: node.detail.trim(), warnHours: num(node.options?.warnHours, 4) };
    case 'signature': return { kind: 'signature', label: node.text, property: '' };
    case 'multiselect': case 'checkboxgroup': return { kind: node.kind, label: node.text, property, choices: choicesOf(node.detail), keyProperty: String(node.options?.keyProperty || 'pyGUID'), ...(node.required ? { required: true } : {}) };
    case 'richtext': return { kind: 'richtext', label: node.text, property, toolbar: node.options?.toolbar === 'full' ? 'full' : 'basic', rows: num(node.options?.rows, 6), sample: node.detail, ...(node.required ? { required: true } : {}) };
    case 'location': return { kind: 'location', label: node.text, property, sample: node.detail.trim(), map: node.options?.map !== false, current: node.options?.current !== false, ...(node.required ? { required: true } : {}) };
    case 'userref': case 'reference': {
      const userref = node.kind === 'userref';
      const display = String(node.options?.display ?? (userref ? 'search' : 'combobox'));
      const columns = userref ? [] : listOf(node.options?.columns);
      const dataPage = String(node.options?.dataPage ?? '');
      return {
        kind: node.kind, label: node.text, property,
        display: (userref ? (display === 'dropdown' ? 'dropdown' : 'search') : (['dropdown', 'table'].includes(display) ? display : 'combobox')) as 'search' | 'dropdown' | 'combobox' | 'table',
        choices: pickRowsOf(node.detail), columns: columns.length ? columns : !userref && display === 'table' && pickRowsOf(node.detail).some(row => row.extra?.length) ? ['Detail'] : [],
        ...(dataPage ? { source: { dataPage, labelProperty: String(node.options?.labelProperty || (userref ? 'pyUserName' : 'pyLabel')), keyProperty: String(node.options?.keyProperty || (userref ? 'pyUserIdentifier' : 'pyGUID')), columns } } : {}),
        ...(node.required ? { required: true } : {}),
      };
    }
    default: return { kind: 'ranking', label: node.text, property, options: lines(node.detail), ...(rankSourceOf(node) ? { source: rankSourceOf(node) } : {}) };
  }
}

export function widgetColors(colors: Record<string, string>): WidgetColors {
  return {
    primary: colors.primary, primaryForeground: colors['primary-foreground'], background: colors.background, foreground: colors.foreground,
    muted: colors.muted, mutedForeground: colors['muted-foreground'], border: colors.border, card: colors.card,
    success: colors.success, warning: colors.warning, destructive: colors.destructive,
  };
}
