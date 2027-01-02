import { flatten } from './studio.ts';
import type { Design, Kind, StudioNode, TemplateOptions } from './studio.ts';
import { hidesTyping, htmlInputType, inputTypeOf, isNumericInput, TIDY_PHONE, testIdType } from './field-types.ts';
import { gradientValue } from './style.ts';
import { BINDING, literal, nodeHash, property, styles } from './pega-components.ts';
import type { ComponentProperty } from './pega-components.ts';
import { THEME_EDGE, readableEdge } from './readable-colours.ts';
import { humanise } from './humanise.ts';

export const embeddedFieldKinds: ReadonlySet<Kind> = new Set([
  'input', 'textarea', 'select', 'checkbox', 'switch', 'radio', 'slider', 'range',
  'date', 'rating', 'tags', 'togglegroup',
]);
/** Field kinds Pega has its own control for: in a template published with Pega fields they are Pega's fields in the
 * template's regions, configured with Pega's gear (the others stay drawn by the template). */
export const pegaFieldKinds: ReadonlySet<Kind> = new Set(['input', 'textarea', 'select', 'checkbox', 'switch', 'radio', 'date']);
/** Field kinds Pega has no control for, but a single property: in a template with Pega fields they too live in a region,
 * and the publish adds a Field component in the design's look that you choose under Display as in the field's gear. */
export const displayAsFieldKinds: ReadonlySet<Kind> = new Set(['slider', 'rating', 'togglegroup', 'tags']);
/** The nodes a template published with Pega fields gives a Display as Field component (one per rating, slider, toggle
 * group or tags field with a property; not inside a conversation). The bound components leave the same nodes out, so
 * one field gets one component (a slider is not also published as a Range). */
export function displayAsFieldNodes(design: Design): StudioNode[] {
  const chats = new Set(flatten(design.root).filter(node => node.kind === 'conversation').flatMap(node => flatten(node).map(child => child.id)));
  return flatten(design.root).filter(node => displayAsFieldKinds.has(node.kind) && node.property && !chats.has(node.id));
}

/** What the publish built such a Field component from: another kind, title or setting is another component. */
export const displayAsPrint = (node: StudioNode): string => JSON.stringify([node.kind, node.text || node.name, String(node.property ?? '').replace(/^\./, ''), node.options]);

export interface EmbeddedField {
  nodeId: string;
  componentName: string;
  sourceFile: string;
  files: Record<string, string>;
  properties: ComponentProperty[];
  propNames: Record<string, string>;
  /** The field's label: the heading of its settings group in App Studio. */
  label: string;
  defaults: Record<string, unknown>;
}

const nodesOf = (node: StudioNode): StudioNode[] => [node, ...node.children.flatMap(nodesOf)];
const text = (node: StudioNode, key: string, fallback: string) => typeof node.options[key] === 'string' ? String(node.options[key]) : fallback;
const number = (node: StudioNode, key: string, fallback: number) => typeof node.options[key] === 'number' && Number.isFinite(node.options[key]) ? Number(node.options[key]) : fallback;
export const propertyPath = (value: string, fallback: string) => value.trim().replace(/^@P\s+/, '').replace(/^\./, '') || fallback;
export const derivedProperty = (label: string, suffix: string) => label.replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map(part => part[0].toUpperCase() + part.slice(1)).join('').replace(/^[^A-Za-z]+/, '') || `Field${suffix}`;

/** A theme colour when it is a plain hex value (styled-components text), else the fallback. */
const hexColour = (value: string | undefined, fallback: string) => /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value ?? '') ? value! : fallback;
/** A field drawn by the template or published as a field component. Its edge reaches 3:1 (WCAG 2.1 1.4.11) against
 *  what it sits on (Readable by default, point 3; seen live 2026-12-07: fields with no border and a fill equal to the
 *  card, 1:1): `edgeOn` = the template's card (default) or Pega's page and card in both modes (a field component).
 *  Under "Follow the app's Pega theme" followThemeField draws it from the page's text colour instead. */
export function fieldStyles(node: StudioNode, colors: Record<string, string>, design: Design, edgeOn?: readonly (string | undefined)[]): string {
  const edge = readableEdge(colors.input, node.background ? [node.background] : edgeOn ?? [colors.card || '#ffffff']);
  return styles(node, colors, design).replace('export default styled.div`', 'const Base = styled.div`') + `
export default styled(Base)\`
  border: ${node.borderColor ? `1px solid ${node.borderColor}` : '0'}; padding: 0; background: ${node.background || 'transparent'};${gradientValue(node.gradient) ? ` background-image: ${gradientValue(node.gradient)};` : ''}
  input, textarea, select, button { font: inherit; color: inherit; }
  input:not([type='checkbox']):not([type='radio']):not([type='range']), textarea, select {
    box-sizing: border-box; width: 100%; padding: .5rem .75rem; background: transparent;
    border: 1px solid currentColor; border-color: ${edge}; border-radius: .375rem;
  }
  textarea { min-height: 6rem; resize: vertical; }
  textarea:focus-visible, select:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
  button { border: 1px solid currentColor; border-radius: .375rem; background: transparent; padding: .375rem .75rem; cursor: pointer; }
  button:disabled, select:disabled, textarea:disabled { opacity: .6; cursor: not-allowed; }
  fieldset { border: 0; padding: 0; margin: 0; min-width: 0; }
  legend { margin-bottom: .5rem; font-weight: 600; }
  .studio-choices { display: flex; flex-wrap: wrap; gap: .5rem; }
  .studio-choice { display: flex; align-items: center; gap: .5rem; font-weight: normal; }
  .studio-boolean { display: flex; align-items: center; gap: .5rem; }
  .studio-boolean label { margin: 0; }
  input[role='switch'] { appearance: none; width: 2.5rem; height: 1.4rem; border-radius: 1rem; background: #71717a; position: relative; }
  input[role='switch']::after { content: ''; position: absolute; width: 1rem; height: 1rem; left: .2rem; top: .2rem; border-radius: 50%; background: white; transition: left .15s; }
  input[role='switch']:checked { background: var(--studio-field-accent); }
  input[role='switch']:checked::after { left: 1.3rem; }
  button[aria-pressed='true'] { background: var(--studio-field-accent); color: white; }
  .studio-rating button { border: 0; padding: .125rem; font-size: 1.75rem; background: transparent; color: color-mix(in srgb, currentColor 25%, transparent); }
  .studio-rating button[aria-pressed='true'] { background: transparent; color: var(--studio-field-accent); }
  .studio-tags { display: flex; flex-wrap: wrap; gap: .375rem; align-items: center; border: 1px solid ${edge}; border-radius: .375rem; padding: .375rem; }
  .studio-tags span { display: inline-flex; gap: .25rem; align-items: center; background: #71717a18; border-radius: .25rem; padding: .125rem .375rem; }
  .studio-tags span button { border: 0; padding: 0 .25rem; min-width: 24px; min-height: 24px; display: inline-grid; place-items: center; }
  .studio-tags span button:focus-visible { outline: 2px solid currentColor; outline-offset: 1px; }
  .studio-tags > input { flex: 1; min-width: 6rem; }
  .studio-range-heading { display: flex; justify-content: space-between; align-items: baseline; gap: .5rem; margin-bottom: .375rem; }
  .studio-range-heading label { margin: 0; min-width: 0; }
  .studio-range-heading output { white-space: nowrap; font-size: .875em; }
  .studio-range { height: 1.5rem; position: relative; margin-inline: .625rem; }
  .studio-range-track, .studio-range-fill { position: absolute; height: .375rem; top: .5625rem; border-radius: 1rem; }
  .studio-range-track { width: 100%; background: #71717a35; }
  .studio-range-fill { left: 0; width: 100%; overflow: hidden; }
  .studio-beside { display: grid; grid-template-columns: minmax(8rem, 1fr) 2fr; gap: .5rem; }
  .studio-sensitive { display: grid; gap: 2px; min-width: 0; }
  .studio-sensitive:not([data-shown]) input, .studio-sensitive:not([data-shown]) span { -webkit-text-security: disc; }
  .studio-sensitive:not([data-shown]) input:placeholder-shown { -webkit-text-security: none; }
  .studio-sensitive-toggle { justify-self: start; min-height: 24px; padding: 0 2px; border: 0; background: none; color: inherit; font: inherit; font-size: 12px; text-decoration: underline; cursor: pointer; }
  .studio-voice { display: flex; gap: .5rem; align-items: flex-start; }
  .studio-voice textarea { flex: 1; min-width: 0; }
  .studio-rewrite { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; margin-top: .5rem; }
  .studio-range-fill rect { fill: var(--studio-field-accent); }
  .studio-range input[type='range'] { appearance: none; position: absolute; inset: 0; width: 100%; height: 1.5rem; margin: 0; background: transparent; pointer-events: none; }
  .studio-range input[type='range']:enabled:only-of-type { pointer-events: auto; cursor: pointer; }
  .studio-range input[type='range']::-webkit-slider-thumb { appearance: none; pointer-events: auto; width: 1.25rem; height: 1.25rem; border-radius: 50%; background: white; border: 2px solid var(--studio-field-accent); cursor: grab; }
  .studio-range input[type='range']::-moz-range-thumb { pointer-events: auto; width: 1rem; height: 1rem; border-radius: 50%; background: white; border: 2px solid var(--studio-field-accent); cursor: grab; }
  .studio-range input[type='range']:disabled::-webkit-slider-thumb { cursor: not-allowed; }
  .studio-range input[type='range']:disabled::-moz-range-thumb { cursor: not-allowed; }
  .studio-help, .studio-error, .studio-warning { margin-top: .375rem; overflow-wrap: anywhere; }
  .studio-warning { color: ${hexColour(colors.warning, '#a14a07')}; }
  .studio-info { margin-top: .25rem; font-size: .8125rem; }
  .studio-info summary { cursor: pointer; width: fit-content; color: inherit; opacity: .8; }
  .studio-info p { margin: .25rem 0 0; opacity: .85; }
  --studio-field-accent: ${/^#[0-9a-f]{3,8}$/i.test(colors.primary ?? '') ? colors.primary : '#4f46e5'};
\`;
`;
}

/** A field's styles under "Follow the app's Pega theme": text in the page's colour, help text and edges mixed from it
 *  (edges at THEME_EDGE_MIX, which reaches 3:1 on Pega's page and card in light and dark mode; readable-colours.ts). */
export function followThemeField(styles: string): string {
  return styles
    .replace(/^(\s*)color: #[0-9a-fA-F]{3,8};$/m, '$1color: inherit;')
    .replace(/(\.studio-help, time \{ color: )#[0-9a-fA-F]{3,8};/, '$1color-mix(in srgb, currentColor 68%, transparent);')
    .replace(/(border: 1px solid currentColor; border-color: )[^;]+;/, `$1${THEME_EDGE};`)
    .replace(/(\.studio-tags \{[^}]*?border: 1px solid )[^;]+;/, `$1${THEME_EDGE};`)
    .replace(/1px solid #e4e4e7/g, '1px solid color-mix(in srgb, currentColor 20%, transparent)');
}

/** A template field's date-time in Pega's own format (P10): shown in the signed-in user's Pega time zone, written as ISO
 *  UTC — what Pega's DateTime field does (React SDK field/DateTime/DateTime.js; probe 6: profile zone ≠ browser zone).
 *  The same conversion as the runner (ConstellationPreview localDateTime / pegaDateTime) and exported apps (dates.ts). */
const DATE_TIME_HELPERS = [
  '/** The signed-in user\'s Pega time zone (profile first, then the zone in use), the browser\'s only outside Pega. */',
  'function pegaZone(): string {',
  '  const pcore = (window as any).PCore;',
  '  try { const zone = pcore?.getEnvironmentInfo?.()?.getTimeZone?.() || pcore?.getLocaleUtils?.()?.getTimeZoneInUse?.(); if (zone) return String(zone); } catch { /* not in Pega */ }',
  '  return Intl.DateTimeFormat().resolvedOptions().timeZone;',
  '}',
  'const pad2 = (part: number) => String(part).padStart(2, \'0\');',
  'function zoneOffset(instant: number, zone: string): number {',
  '  const parts = Object.fromEntries(new Intl.DateTimeFormat(\'en-US\', { timeZone: zone, hourCycle: \'h23\', year: \'numeric\', month: \'2-digit\', day: \'2-digit\', hour: \'2-digit\', minute: \'2-digit\', second: \'2-digit\' }).formatToParts(new Date(instant)).map(part => [part.type, part.value]));',
  '  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second)) - Math.floor(instant / 1000) * 1000;',
  '}',
  '/** A stored Pega date-time (ISO UTC or "20261119T093000.000 GMT") as the input\'s "YYYY-MM-DDTHH:mm" in the Pega zone. */',
  'function shownDateTime(stored: string): string {',
  '  if (!stored) return \'\';',
  '  if (/^\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d$/.test(stored)) return stored;',
  '  const iso = /^\\d{8}T\\d{6}/.test(stored) ? stored.replace(/^(\\d{4})(\\d\\d)(\\d\\d)T(\\d\\d)(\\d\\d)(\\d\\d)(?:\\.(\\d+))?\\s*(?:GMT|Z)?$/, \'$1-$2-$3T$4:$5:$6Z\') : stored;',
  '  const date = new Date(iso);',
  '  if (Number.isNaN(date.getTime())) return \'\';',
  '  const shown = new Date(date.getTime() + zoneOffset(date.getTime(), pegaZone()));',
  '  return `${shown.getUTCFullYear()}-${pad2(shown.getUTCMonth() + 1)}-${pad2(shown.getUTCDate())}T${pad2(shown.getUTCHours())}:${pad2(shown.getUTCMinutes())}`;',
  '}',
  '/** The typed wall-clock time, read in the Pega zone, as ISO UTC (around a daylight-saving change too). */',
  'function storedDateTime(input: string): string {',
  '  const match = /^(\\d{4})-(\\d\\d)-(\\d\\d)T(\\d\\d):(\\d\\d)(?::(\\d\\d))?$/.exec(input);',
  '  if (!match) return \'\';',
  '  const zone = pegaZone();',
  '  const wall = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]), Number(match[6] ?? 0));',
  '  const first = zoneOffset(wall, zone);',
  '  const second = zoneOffset(wall - first, zone);',
  '  return new Date(wall - (second === first ? first : second)).toISOString();',
  '}',
].join('\n');
/** A time as Pega stores it, HH:mm:ss (React SDK field/Time/Time.js). */
const TIME_HELPERS = "const storedTime = (input: string) => (/^\\d\\d:\\d\\d$/.test(input) ? `${input}:00` : input);";

/** The plain input's JSX: date-times and times converted to Pega's formats (P10), every other type as typed. */
function inputReturn(node: StudioNode): string {
  const type = htmlInputType(node);
  if (type === 'datetime-local') return `  return <input id={view.id} type={htmlType} value={shownDateTime(view.stringValue)} required={view.required} disabled={view.locked}
    {...view.accessibility} onChange={event => view.change('value', storedDateTime(event.currentTarget.value))} onBlur={() => view.blur('value')} />;`;
  if (type === 'time') return `  return <input id={view.id} type={htmlType} value={view.stringValue} required={view.required} disabled={view.locked}
    {...view.accessibility} onChange={event => view.change('value', storedTime(event.currentTarget.value))} onBlur={() => view.blur('value')} />;`;
  return `  return <input id={view.id} type={htmlType} value={view.stringValue} placeholder={view.props.placeholder} required={view.required} disabled={view.locked}
    {...view.accessibility} onChange={event => view.change('value', numericInput && event.currentTarget.value !== '' ? Number(event.currentTarget.value) : event.currentTarget.value)} onBlur={${type === 'tel' ? `event => { const tidy = event.currentTarget.value${TIDY_PHONE}; if (tidy !== event.currentTarget.value) view.change('value', tidy); view.blur('value'); }` : "() => view.blur('value')"}} />;`;
}
export function fieldSource(componentName: string, styleName: string, node: StudioNode, defaults: Record<string, unknown>): string {
  // The generated code passes Pega's publish lint as generated (starter eslint.config.mjs: no nested ternaries, template
  // literals, no shadowing, cognitive complexity <= 45), so the control is drawn by small render functions (plain
  // functions, not components: their elements are part of this component's tree).
  // A barcode / QR field draws Pega's own Scanner (Cosmos from Infinity 26.1.1: the publish gate checks the server's
  // version, pega-requirements.ts); its scans and typing both write the value.
  const scan = inputTypeOf(node) === 'scan';
  const sensitive = hidesTyping(node);
  // Voice input on a text area: Pega's SpeechToTextButton + speech recognition hook (Cosmos from Infinity 25.1.2);
  // what is said is added to the end of the text.
  const voice = node.kind === 'textarea' && node.options?.voice === true;
  // "Rewrite with AI": Pega's AIRewrite window (Cosmos from Infinity 26.1.0) with PCore.getGenAIUtils().rewriteText. Only the
  // text of this field is sent, when the person asks; they see the suggestion before it replaces anything.
  const rewrite = node.kind === 'textarea' && node.options?.rewrite === true;
  return `import { useEffect, useId, useRef, useState } from 'react';
import type { FocusEvent, ReactNode } from 'react';
import type { getPConnect as GetPConnect } from '@pega/pcore-pconnect-typedefs';
${scan ? "import { Scanner } from '@pega/cosmos-react-core';\n" : ''}${voice ? "import { SpeechToTextButton, useSpeechRecognition } from '@pega/cosmos-react-core';\n" : ''}${rewrite ? "import { AIRewrite, Button } from '@pega/cosmos-react-core';\n" : ''}import StyledWrapper from ${literal(`./${styleName}`)};

type ConfigValue = string | number | boolean | null;
type ConfigProp = 'value' | 'upperValue' | 'label' | 'helperText' | 'info' | 'placeholder' | 'options' |
  'required' | 'disabled' | 'readOnly' | 'hideLabel' | 'displayMode' | 'validatemessage' |
  'upperValidatemessage' | 'min' | 'max' | 'step' | 'removable' | 'dataPageName' |
  'dataPageParameters' | 'keyProperty' | 'labelProperty' | 'testId';
interface Props extends Partial<Record<ConfigProp, ConfigValue>> {
  getPConnect: typeof GetPConnect;
  valueName: string;
  upperValueName?: string;
  /** The template's rule check for this field ("… is required.", a value check), shown here so the control is marked
   *  invalid and described by it (StudioRule passes it; src/runtime/StudioRuleField.tsx). */
  problem?: string;
  /** The template's "warn when" message for this field (Pega '25+ field warning): shown under it in the warning colour,
   *  never blocks Submit and is not shown read-only (StudioRule passes it). */
  warning?: string;
}
type Bound = 'value' | 'upperValue';
type Value = string | number | boolean;
type Choice = { key: string; label: string };
type OptionsResult = { key: string; status: 'loading' | 'ready' | 'error'; choices: Choice[]; message?: string };
const kind: string = ${literal(node.kind)};
// HTML input type from the field's Type (text, number, currency, email, phone, URL; date, date-time, time).
const htmlType: string = ${literal(htmlInputType(node))};
// Pega's control type in test IDs ("<testId>:text-area:control" like Pega's own text area; src/test-ids.ts).
const testType: string = ${literal(testIdType(node))};
${['datetime-local', 'time'].includes(htmlInputType(node)) ? '' : `const numericInput = ${isNumericInput(node)};\n`}${htmlInputType(node) === 'datetime-local' ? `${DATE_TIME_HELPERS}\n` : ''}${htmlInputType(node) === 'time' ? `${TIME_HELPERS}\n` : ''}const DEFAULTS: Partial<Record<ConfigProp, ConfigValue>> = ${literal(defaults)};
const enabled = (value: ConfigValue | undefined) => value === true || value === 'true';
const text = (value: ConfigValue | undefined, fallback = '') => (value == null ? fallback : String(value));
const scalar = (value: unknown): Value => (typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)) ? value : '');
const numeric = (value: unknown, fallback: number) => (value !== '' && value != null && Number.isFinite(Number(value)) ? Number(value) : fallback);
// Bound (PROPERTY) settings arrive resolved in props; only PConnect state props supply the update reference.
const reference = (value: unknown): string => (typeof value === 'string' && value.includes('.') && /^\\.?[A-Za-z_$][\\w$]*(?:\\[\\d+\\])?(?:\\.[A-Za-z_$][\\w$]*(?:\\[\\d+\\])?)*$/.test(value) ? value : '');
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const tagsOf = (value: Value) => String(value).split(/\\r?\\n/).map(item => item.trim()).filter(Boolean);
const orDash = (value: Value) => (value === '' ? '—' : String(value));
// Focus left a group of controls (radio buttons, stars, tags) rather than moving inside it.
const leftGroup = (event: FocusEvent<HTMLElement>) => !event.currentTarget.contains(event.relatedTarget as Node | null);
/** The studio's words in the user's language (labels, help, choices, messages). */
type Translate = (words: string, args?: Array<string | number>) => string;
// Pega's localization service for this view, as the template translates its designed text and as the typedefs advise
// (c11n-env.d.ts: getLocalizationService().getLocalizedText; English where Pega has no translation; no locale chosen
// here). {1}, {2}… are filled after translating, 1-based like Pega's LocalizationService tokens.
function translatorOf(pConnect: ReturnType<typeof GetPConnect>): Translate {
  let service: { getLocalizedText?: (input: string) => string } | undefined;
  try { service = pConnect.getLocalizationService(); } catch { service = undefined; }
  return (words, args = []) => {
    const translated = words && service?.getLocalizedText ? service.getLocalizedText(words) || words : words;
    return translated.replace(/\\{(\\d+)\\}/g, (token: string, position: string) => {
      const arg = args[Number(position) - 1];
      return arg === undefined ? token : String(arg);
    });
  };
}
function fixedChoices(value: string, t: Translate): Choice[] {
  const choices = value.split(/\\r?\\n/).map(line => line.trim()).filter(Boolean).map(line => {
    const separator = line.indexOf('|');
    return separator < 0 ? { key: line, label: line } : { label: line.slice(0, separator).trim(), key: line.slice(separator + 1).trim() };
  });
  if (choices.some(choice => !choice.key || !choice.label)) throw new Error(t('Each option must be a label or label|value.'));
  if (new Set(choices.map(choice => choice.key)).size !== choices.length) throw new Error(t('Option values must be unique.'));
  // The saved value stays the key; only the label shown is translated.
  return choices.map(choice => ({ key: choice.key, label: t(choice.label) }));
}
function parameters(json: string, t: Translate): Record<string, string | number | null> {
  const parsed: unknown = JSON.parse(json || '{}');
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(t('Data page parameters must be a JSON object.'));
  const result: Record<string, string | number | null> = {};
  for (const [name, value] of Object.entries(parsed)) {
    if (value !== null && typeof value !== 'string' && (typeof value !== 'number' || !Number.isFinite(value))) throw new Error(t('Data page parameters must be strings, finite numbers or null.'));
    Object.defineProperty(result, name, { value, enumerable: true });
  }
  return result;
}
function field(row: unknown, path: string): string {
  let value: unknown = row;
  for (const segment of path.replace(/^\\./, '').split('.')) {
    if (!value || typeof value !== 'object' || !Object.prototype.hasOwnProperty.call(value, segment)) return '';
    value = (value as Record<string, unknown>)[segment];
  }
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}
/** The field's settings with the design's defaults filled in. */
function settingsOf(input: Props) {
  return {
    ...input,
    label: text(input.label, text(DEFAULTS.label)),
    helperText: text(input.helperText, text(DEFAULTS.helperText)),
    info: text(input.info, text(DEFAULTS.info)),
    placeholder: text(input.placeholder, text(DEFAULTS.placeholder)),
    options: text(input.options, text(DEFAULTS.options)),
    required: input.required ?? DEFAULTS.required,
    disabled: input.disabled ?? DEFAULTS.disabled,
    hideLabel: input.hideLabel ?? DEFAULTS.hideLabel,
    displayMode: text(input.displayMode),
    validatemessage: text(input.validatemessage),
    upperValidatemessage: text(input.upperValidatemessage),
    min: input.min ?? DEFAULTS.min,
    max: input.max ?? DEFAULTS.max,
    step: input.step ?? DEFAULTS.step,
    removable: input.removable ?? DEFAULTS.removable,
    dataPageName: text(input.dataPageName, text(DEFAULTS.dataPageName)),
    dataPageParameters: text(input.dataPageParameters, text(DEFAULTS.dataPageParameters)),
    keyProperty: text(input.keyProperty, text(DEFAULTS.keyProperty)),
    labelProperty: text(input.labelProperty, text(DEFAULTS.labelProperty))
  };
}
type Settings = ReturnType<typeof settingsOf>;
function bindingErrorOf(value: string, upperValue: string, dual: boolean, t: Translate): string {
  if (!value) return t('Bind this field to a case property.');
  if (dual && (!upperValue || upperValue === value)) return t('Bind upper value to a different property.');
  return '';
}
function statusOf(loading: boolean, emptyOptions: boolean, t: Translate): string {
  if (loading) return t('Loading options…');
  return emptyOptions ? t('No options available.') : '';
}
/** A dropdown's choices from a list data page (key and label properties), loaded in the case's context. */
// Choice controls that can take their choices from a list data page (key/label mapping).
const SOURCED_KINDS = ['select', 'radio', 'togglegroup', 'tags'];
function useDataPageOptions(pConnect: ReturnType<typeof GetPConnect>, props: Settings, t: Translate) {
  const dataPageName = (props.dataPageName || '').trim();
  const dataPageParameters = props.dataPageParameters || '{}';
  const keyProperty = props.keyProperty || 'pyID';
  const labelProperty = props.labelProperty || 'pyLabel';
  const context = pConnect.getContextName();
  const requestKey = JSON.stringify([context, dataPageName, dataPageParameters, keyProperty, labelProperty]);
  const [result, setResult] = useState<OptionsResult>({ key: '', status: 'loading', choices: [] });
  // Pega's server announces a changed data page (it calls pxC11NPublishDatapageUpdate); the choices load again, the ones
  // shown staying until the new ones arrive. Pega's documented DataPageUtils.subscribeToDataPageUpdates(subscriptionId,
  // callback, dataPageName, parameters) / unsubscribeToDataPageUpdates with the same id, page and parameters.
  const [pushed, setPushed] = useState(0);
  useEffect(() => {
    if (!SOURCED_KINDS.includes(kind) || !dataPageName) return undefined;
    let named: Record<string, string | number | null>;
    try { named = parameters(dataPageParameters, t); } catch { return undefined; }
    const utils = PCore.getDataPageUtils() as unknown as { subscribeToDataPageUpdates?: (id: string, callback: () => void, page: string, params: object) => unknown; unsubscribeToDataPageUpdates?: (id: string, page: string, params: object) => unknown };
    if (!utils.subscribeToDataPageUpdates) return undefined;
    const id = \`studio-field-push-\${Math.random().toString(36).slice(2)}\`;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => { clearTimeout(timer); timer = setTimeout(() => setPushed(value => value + 1), 400); };
    let subscribed = false;
    try { subscribed = utils.subscribeToDataPageUpdates(id, later, dataPageName, named) === true; } catch { subscribed = false; }
    return () => { clearTimeout(timer); if (subscribed) { try { utils.unsubscribeToDataPageUpdates?.(id, dataPageName, named); } catch { /* gone */ } } };
  }, [dataPageName, dataPageParameters]);
  const loadedKey = useRef('');
  useEffect(() => {
    if (!SOURCED_KINDS.includes(kind) || !dataPageName) return;
    let active = true;
    if (loadedKey.current !== requestKey) setResult({ key: requestKey, status: 'loading', choices: [] });
    const load = async () => {
      try {
        const response: unknown = await PCore.getDataPageUtils().getDataAsync(dataPageName, context, parameters(dataPageParameters, t));
        const data = response && typeof response === 'object' ? response as Record<string, unknown> : {};
        const rows: unknown = Array.isArray(response) ? response : data.data ?? data.pxResults;
        if (!Array.isArray(rows)) throw new Error(t('The option data page must return a list of records.'));
        // A choice label from a data page is translated by the data page's localization under the label property, as
        // Pega's own Dropdown and RadioButtons do. Pega's documented call (catalog
        // pconnect-case-info-data-info-localization.md:586-602, getLocalizedDataPage(input, dataPageName, fieldName));
        // it replaces the deprecated pConnect localized-value call with a locale rule name built from keys (deprecation:
        // pconnect-reference-context-component.md:451; the key builder is not in the catalog). Same locale key
        // "@BASECLASS!DATAPAGE!<data page>#<field>" in constellation-core, so the labels stay the same.
        const labelPath = labelProperty.slice(labelProperty.lastIndexOf('.') + 1);
        const localized = (label: string): string => {
          try { return pConnect.getLocalizationService().getLocalizedDataPage(label, dataPageName, labelPath) || label; } catch { return label; }
        };
        const choices = rows.map(row => ({ key: field(row, keyProperty), label: field(row, labelProperty) }));
        if (choices.some(choice => !choice.key || !choice.label)) throw new Error(t('An option record is missing its configured key or label property.'));
        if (new Set(choices.map(choice => choice.key)).size !== choices.length) throw new Error(t('Option data page keys must be unique.'));
        const shown = choices.map(choice => ({ key: choice.key, label: localized(choice.label) }));
        if (active) { loadedKey.current = requestKey; setResult({ key: requestKey, status: 'ready', choices: shown }); }
      } catch (error: unknown) {
        if (active) setResult({ key: requestKey, status: 'error', choices: [], message: t('Cannot load options: {1}', [errorText(error)]) });
      }
    };
    void load();
    return () => { active = false; };
  }, [requestKey, dataPageName, dataPageParameters, context, keyProperty, labelProperty, pushed]);
  return { sourced: SOURCED_KINDS.includes(kind) && Boolean(dataPageName), requestKey, result };
}
/** The choices on offer: from the data page once loaded (with its problem, if any), else the fixed choices. */
function choicesOf(props: Settings, options: ReturnType<typeof useDataPageOptions>, t: Translate): { choices: Choice[]; optionError: string; loading: boolean } {
  const { sourced, requestKey, result } = options;
  if (sourced) {
    const loading = result.key !== requestKey || result.status === 'loading';
    if (result.key !== requestKey) return { choices: [], optionError: '', loading };
    return { choices: result.choices, optionError: result.status === 'error' ? result.message || t('Cannot load options.') : '', loading };
  }
  if (!['select', 'radio', 'togglegroup', 'tags'].includes(kind)) return { choices: [], optionError: '', loading: false };
  try { return { choices: fixedChoices(props.options || '', t), optionError: '', loading: false }; }
  catch (error: unknown) { return { choices: [], optionError: errorText(error), loading: false }; }
}
/** A number outside the field's range, or a lower value above the upper one. */
function numericProblem(next: Value, bound: Bound, other: Value, limits: { min: number; max: number; dual: boolean }, t: Translate): string {
  if (!['slider', 'range', 'rating'].includes(kind) || next === '') return '';
  if (!Number.isFinite(Number(next)) || Number(next) < limits.min || Number(next) > limits.max) return t('Enter a number between {1} and {2}.', [limits.min, limits.max]);
  if (!limits.dual || other === '') return '';
  const reversed = bound === 'value' ? Number(next) > Number(other) : Number(next) < Number(other);
  return reversed ? t('The lower value must not exceed the upper value.') : '';
}

/** Pega marks a property this person may only read (an access control policy masks its value) in the step's field
 * metadata (live 26.1.2: isReadOnly, value "*0871"). Its own fields turn read-only then, and so does this one: Pega
 * accepts the mask as a new value, so writing it back would destroy the real one. */
function pegaLocks(pConnect: any, path: string): boolean {
  try { return !!path && [pConnect.getFieldMetadata?.(path.replace(/^\\./, ''))].flat().some((entry: any) => entry?.isReadOnly === true); } catch { return false; }
}

/** What a render function needs to draw the control. */
interface View {
  props: Settings; id: string; label: string; labelId: string; labelClass?: string; required: boolean; locked: boolean;
  /** Pega's Test ID convention: "<id>:<type>:" on the field, "<id>:<type>:label" / "<id>:<type>:control" inside. */
  labelTestId?: string; testId: string; t: Translate;
  loading: boolean; dual: boolean; min: number; max: number; step: number; draft: Record<Bound, Value>; stringValue: string;
  choices: Choice[]; selectedTags: string[]; tagInput: string; status: string; lowerPercent: number; upperPercent: number;
  accessibility: { 'aria-invalid': boolean; 'aria-describedby': string; 'aria-required': boolean; 'data-testid'?: string };
  choiceLabel: (key: string) => string; change: (bound: Bound, next: Value) => void; blur: (bound: Bound) => void;
  setTagInput: (next: string) => void; addTag: () => void;${rewrite ? '\n  /** Where Pega runs the rewrite for this field. */\n  context: string;' : ''}
}
/** The star is for the eye only: the control carries aria-required (view.accessibility). */
const requiredMark = (view: View) => (view.required ? <span aria-hidden='true'> *</span> : null);
/** The value shown when nothing can be entered. */
function shownValue(view: View): string {
  if (view.dual) return \`\${orDash(view.draft.value)} – \${orDash(view.draft.upperValue)}\`;
  if (kind === 'checkbox' || kind === 'switch') return view.t(enabled(view.draft.value as boolean | string) ? 'Yes' : 'No');
  if (kind === 'tags') return view.selectedTags.map(view.choiceLabel).join(', ') || '—';
  return view.choiceLabel(view.stringValue) || '—';
}
// Read-only like Pega's own fields (React SDK TextInput: FieldValueList with the label unless hideLabel): DISPLAY_ONLY and
// LABELS_LEFT put the label beside the value, STACKED_LARGE_VAL above it; a hidden label leaves the value alone. Details
// views draw no label for a field themselves (live 26.1.1, RC-23025: only "—" showed). No required mark when nothing can
// be entered.
${sensitive ? `/** Dots over the value until Show is pressed: the screen only, the value is what Pega sent. */
function Sensitive({ view, children }: { view: View; children: ReactNode }) {
  const [shown, setShown] = useState(false);
  return <div className='studio-sensitive' data-shown={shown || undefined} spellCheck={false}>
    {children}
    <button type='button' className='studio-sensitive-toggle' aria-label={view.t(shown ? 'Hide {1}' : 'Show {1}', [view.label])} onClick={() => setShown(!shown)}>{view.t(shown ? 'Hide' : 'Show')}</button>
  </div>;
}
function shownText(view: View): ReactNode {
  return view.stringValue ? <Sensitive view={view}><span>{shownValue(view)}</span></Sensitive> : shownValue(view);
}
` : 'const shownText = shownValue;\n'}function readOnlyView(view: View): ReactNode {
  if (enabled(view.props.hideLabel)) return <span>{shownText(view)}</span>;
  const beside = view.props.displayMode === 'LABELS_LEFT' || view.props.displayMode === 'DISPLAY_ONLY';
  return <div className={beside ? 'studio-beside' : undefined}>
    <div id={view.labelId} className={view.labelClass} data-testid={view.labelTestId}>{view.label}</div>
    <div aria-labelledby={view.labelId}>{shownText(view)}</div>
  </div>;
}
function booleanControl(view: View): ReactNode {
  return <div className='studio-boolean'>
    <input id={view.id} type='checkbox' role={kind === 'switch' ? 'switch' : undefined} checked={enabled(view.draft.value as boolean | string)}
      required={view.required} disabled={view.locked} {...view.accessibility} onChange={event => view.change('value', event.currentTarget.checked)} onBlur={() => view.blur('value')} />
    <label id={view.labelId} htmlFor={view.id} className={view.labelClass} data-testid={view.labelTestId}>{view.label}{requiredMark(view)}</label>
  </div>;
}
// Each option has its own Test ID: Pega's SDK names an option "<testId>:<option>" (react-sdk-components Checkbox.js,
// multi mode); the option's saved value is used, so the ID does not change with the user's language. The group keeps
// "<testId>:<type>:control".
function optionTestId(view: View, option: string | number): string | undefined {
  return view.testId ? \`\${view.testId}:\${option}\` : undefined;
}
function stars(view: View): ReactNode[] {
  const count = Math.max(1, Math.min(10, Math.floor(view.max)));
  return Array.from({ length: count }, (_, index) => index + 1).map(star =>
    <button type='button' key={star} disabled={view.locked} aria-label={view.t('{1}: {2} of {3} stars', [view.label, star, Math.floor(view.max)])}
      aria-pressed={view.draft.value !== '' && Number(view.draft.value) >= star} {...view.accessibility} data-testid={optionTestId(view, star)} onClick={() => view.change('value', star)}>★</button>);
}
function choiceOption(view: View, choice: Choice, index: number): ReactNode {
  if (kind === 'radio') return <label className='studio-choice' key={choice.key} htmlFor={\`\${view.id}-\${index}\`}>
    <input id={\`\${view.id}-\${index}\`} type='radio' name={view.id} value={choice.key} checked={view.stringValue === choice.key} required={view.required}
      disabled={view.locked} {...view.accessibility} data-testid={optionTestId(view, choice.key)} onChange={() => view.change('value', choice.key)} />{choice.label}</label>;
  return <button type='button' key={choice.key} disabled={view.locked} aria-pressed={view.stringValue === choice.key} {...view.accessibility}
    data-testid={optionTestId(view, choice.key)} onClick={() => view.change('value', choice.key)}>{choice.label}</button>;
}
function choiceControl(view: View): ReactNode {
  return <fieldset disabled={view.locked} {...view.accessibility}>
    <legend id={view.labelId} className={view.labelClass} data-testid={view.labelTestId}>{view.label}{requiredMark(view)}</legend>
    <div className={kind === 'rating' ? 'studio-choices studio-rating' : 'studio-choices'} onBlur={event => { if (leftGroup(event)) view.blur('value'); }}>
      {kind === 'rating' ? stars(view) : view.choices.map((choice, index) => choiceOption(view, choice, index))}
    </div>
  </fieldset>;
}
function selectControl(view: View): ReactNode {
  return <select id={view.id} value={view.stringValue} required={view.required} disabled={view.locked} {...view.accessibility} aria-busy={view.loading}
    onChange={event => view.change('value', event.currentTarget.value)} onBlur={() => view.blur('value')}>
    <option value=''>{view.status || view.props.placeholder || view.t('Select an option')}</option>
    {view.stringValue && !view.choices.some(choice => choice.key === view.stringValue) && <option value={view.stringValue} disabled>{view.loading ? view.stringValue : view.t('{1} (not available)', [view.stringValue])}</option>}
    {view.choices.map(choice => <option key={choice.key} value={choice.key}>{choice.label}</option>)}
  </select>;
}
function tagsControl(view: View): ReactNode {
  const listId = \`\${view.id}-options\`;
  return <div className='studio-tags' onBlur={event => { if (leftGroup(event)) { view.addTag(); view.blur('value'); } }}>
    {view.selectedTags.map(tag => <span key={tag}>{view.choiceLabel(tag)}{enabled(view.props.removable ?? true) &&
      <button type='button' disabled={view.locked} aria-label={view.t('Remove {1}', [view.choiceLabel(tag)])} onClick={() => view.change('value', view.selectedTags.filter(item => item !== tag).join('\\n'))}>×</button>}</span>)}
    <input id={view.id} value={view.tagInput} disabled={view.locked} placeholder={view.props.placeholder || view.t('Add…')} list={view.choices.length ? listId : undefined}
      {...view.accessibility} onChange={event => view.setTagInput(event.currentTarget.value)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ',') { event.preventDefault(); view.addTag(); } }} />
    {view.choices.length > 0 && <datalist id={listId}>{view.choices.map(choice => <option key={choice.key} value={choice.label} />)}</datalist>}
  </div>;
}
function boundLabel(view: View, bound: Bound): string {
  if (!view.dual) return view.label;
  return view.t(bound === 'value' ? '{1} lower value' : '{1} upper value', [view.label]);
}
function rangeInput(view: View, bound: Bound): ReactNode {
  const lower = bound === 'value';
  return <input key={bound} id={lower ? view.id : \`\${view.id}-upper\`} type='range'
    aria-label={boundLabel(view, bound)} {...view.accessibility}
    aria-valuetext={view.draft[bound] === '' ? view.t('No value') : String(view.draft[bound])}
    min={view.min} max={view.max} step={view.step} disabled={view.locked}
    value={numeric(view.draft[bound], lower ? view.min : view.max)}
    onChange={event => view.change(bound, Number(event.currentTarget.value))} onBlur={() => view.blur(bound)}
    onPointerUp={event => { if (view.draft[bound] === '') view.change(bound, Number(event.currentTarget.value)); }}
    onKeyDown={event => { if (view.draft[bound] === '' && /^(Home|End|Arrow|Page)/.test(event.key)) view.change(bound, Number(event.currentTarget.value)); if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); view.change(bound, ''); } }} />;
}
function rangeControl(view: View): ReactNode {
  const bounds: Bound[] = view.dual ? ['value', 'upperValue'] : ['value'];
  const left = view.dual ? view.lowerPercent : 0;
  const width = view.dual ? view.upperPercent - view.lowerPercent : view.lowerPercent;
  return <div className='studio-range'>
    <span className='studio-range-track' />
    <svg className='studio-range-fill' viewBox='0 0 100 6' preserveAspectRatio='none' aria-hidden='true'><rect x={left} width={width} height='6' /></svg>
    {bounds.map(bound => rangeInput(view, bound))}
  </div>;
}
${voice ? `function VoiceTextArea({ view }: { view: View }) {
  const latest = useRef(view);
  useEffect(() => { latest.current = view; });
  const speech = useSpeechRecognition({
    onResult: spoken => {
      const before = latest.current.stringValue;
      latest.current.change('value', before ? \`\${before} \${spoken}\` : spoken);
      latest.current.blur('value');
    }
  });
  const toggle = () => (speech.active ? speech.stop() : speech.start());
  return <div className='studio-voice'>
    <textarea id={view.id} value={view.stringValue} placeholder={view.props.placeholder} required={view.required} disabled={view.locked}
      {...view.accessibility} onChange={event => view.change('value', event.currentTarget.value)} onBlur={() => view.blur('value')} />
    {speech.supported && <SpeechToTextButton active={speech.active} disabled={view.locked} aria-label={view.t('Dictate {1}', [view.label])} onClick={toggle} />}
  </div>;
}
` : ''}${rewrite ? `/** Pega says whether its AI is on for this application; without it there is no button. */
const aiIsOn = () => { try { return PCore.getEnvironmentInfo().isGenAIEnabled() === true; } catch { return false; } };
type RewriteAction = 'improve' | 'shorter' | 'professional' | 'friendly';
function RewriteText({ view, context }: { view: View; context: string }) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [suggestion, setSuggestion] = useState('');
  const [problem, setProblem] = useState('');
  const button = useRef<HTMLButtonElement>(null);
  const run = useRef(0);
  const asked = useRef('');
  const close = () => { run.current += 1; setTarget(null); setBusy(false); setSuggestion(''); setProblem(''); };
  // Locked while the window was open (a form refresh, a rule): the window must not come back by itself later.
  useEffect(() => { if (view.locked) close(); }, [view.locked]);
  const generate = async (rewriteAction: RewriteAction, additionalInstructions: string) => {
    run.current += 1;
    const mine = run.current;
    asked.current = view.stringValue;
    setBusy(true); setSuggestion(''); setProblem('');
    let next = '';
    try {
      const result = await PCore.getGenAIUtils().rewriteText({ originalText: view.stringValue, rewriteAction, additionalInstructions, context });
      if (result.success) next = result.rewrittenText.trim();
    } catch { next = ''; }
    // Closed or asked again meanwhile: this answer is not wanted any more.
    if (mine !== run.current) return;
    setBusy(false); setSuggestion(next);
    if (!next) setProblem(view.t('Pega could not rewrite this text. Your text is unchanged.'));
  };
  const apply = () => {
    // Typed on while the window was open: those words must not go without a word.
    if (asked.current !== view.stringValue) { setSuggestion(''); setProblem(view.t('Your text changed since. Generate again.')); return; }
    view.change('value', suggestion); view.blur('value'); close(); button.current?.focus();
  };
  if (view.locked || !aiIsOn()) return null;
  return <div className='studio-rewrite'>
    <Button ref={button} type='button' compact disabled={!view.stringValue.trim()} aria-haspopup='dialog' aria-label={view.t('Rewrite with AI: {1}', [view.label])} onClick={() => setTarget(button.current)}>{view.t('Rewrite with AI')}</Button>
    {target && <AIRewrite target={target} isGenerating={busy} suggestion={suggestion} onGenerate={generate} onSubmit={apply} onCancel={close} />}
    <span role='status'>{busy ? view.t('Pega is rewriting your text…') : problem}</span>
  </div>;
}
` : ''}function inputControl(view: View): ReactNode {
  if (kind === 'select') return selectControl(view);
${voice ? `  if (kind === 'textarea') return <VoiceTextArea view={view} />;
` : ''}  if (kind === 'textarea') return <textarea id={view.id} value={view.stringValue} placeholder={view.props.placeholder} required={view.required} disabled={view.locked}
    {...view.accessibility} onChange={event => view.change('value', event.currentTarget.value)} onBlur={() => view.blur('value')} />;
  if (kind === 'tags') return tagsControl(view);
  if (kind === 'range' || kind === 'slider') return rangeControl(view);
${scan ? `  if (kind === 'input') return <Scanner id={view.id} label={view.label} labelHidden value={view.stringValue} placeholder={view.props.placeholder} required={view.required} disabled={view.locked}
    onChange={next => view.change('value', next)} onScan={next => { view.change('value', next); view.blur('value'); }} onBlur={() => view.blur('value')} />;
` : ''}${sensitive ? inputReturn(node).replace('return <input id', 'return <Sensitive view={view}><input autoComplete=\'off\' id').replace(/\/>;$/, '/></Sensitive>;') : inputReturn(node)}
}
function labelledControl(view: View): ReactNode {
  const ranged = kind === 'range' || kind === 'slider';
  return <><div className={ranged ? 'studio-range-heading' : undefined}>
    <label id={view.labelId} htmlFor={view.id} className={view.labelClass} data-testid={view.labelTestId}>{view.label}{requiredMark(view)}</label>
    {ranged && <output aria-label={view.t('{1} selected values', [view.label])}>
      {view.dual ? \`\${orDash(view.draft.value)} – \${orDash(view.draft.upperValue)}\` : orDash(view.draft.value)}
    </output>}
  </div>
    {inputControl(view)}${rewrite ? `
    <RewriteText view={view} context={view.context} />` : ''}
  </>;
}
function control(view: View, showValue: boolean): ReactNode {
  if (showValue) return readOnlyView(view);
  if (kind === 'checkbox' || kind === 'switch') return booleanControl(view);
  if (['radio', 'togglegroup', 'rating'].includes(kind)) return choiceControl(view);
  return labelledControl(view);
}

export default function ${componentName}(input: Props) {
  const settings = settingsOf(input);
  const id = useId();
  const pConnect = settings.getPConnect();
  const t = translatorOf(pConnect);
  // Words set in App Studio or the design (help, placeholder, messages) go through Pega's localization like the label.
  const props: Settings = {
    ...settings, helperText: t(settings.helperText), info: t(settings.info), placeholder: t(settings.placeholder),
    validatemessage: t(settings.validatemessage), upperValidatemessage: t(settings.upperValidatemessage)
  };
  const state: Record<string, unknown> = pConnect.getStateProps();
  const references = {
    value: reference(state[props.valueName]),
    upperValue: reference(props.upperValueName ? state[props.upperValueName] : undefined)
  };
  const dual = kind === 'range';
  const bindingError = bindingErrorOf(references.value, references.upperValue, dual, t);
  const required = enabled(props.required);
  const displayOnly = ['DISPLAY_ONLY', 'LABELS_LEFT', 'STACKED_LARGE_VAL'].includes(props.displayMode || '');
  const infoInDetails = () => { try { return (window as any).PCore?.getEnvironmentInfo?.()?.getFeatureMap?.()?.pyEnableAdditionalInfoIconForDetailsView === true; } catch { return false; } };
  const readOnly = enabled(props.readOnly) || displayOnly || pegaLocks(pConnect, references.value) || pegaLocks(pConnect, references.upperValue);
  const disabled = enabled(props.disabled) || Boolean(bindingError);
  const label = t(props.label || ${literal(node.text || humanise(node.property || '') || node.name)});
  const min = numeric(props.min, kind === 'rating' ? 1 : 0);
  const max = Math.max(min, numeric(props.max, kind === 'rating' ? 5 : 100));
  const step = Math.max(Number.EPSILON, numeric(props.step, 1));
  const value = scalar(props.value);
  const upperValue = scalar(props.upperValue);
  const [draft, setDraft] = useState<Record<Bound, Value>>({ value, upperValue });
  const current = useRef<Record<Bound, Value>>({ value, upperValue });
  const [localError, setLocalError] = useState({ value: '', upperValue: '' });
  const [tagInput, setTagInput] = useState('');
  useEffect(() => {
    current.current.value = value;
    setDraft(previous => ({ ...previous, value }));
    setLocalError(previous => ({ ...previous, value: '' }));
  }, [value, references.value]);
  useEffect(() => {
    current.current.upperValue = upperValue;
    setDraft(previous => ({ ...previous, upperValue }));
    setLocalError(previous => ({ ...previous, upperValue: '' }));
  }, [upperValue, references.upperValue]);
  // A value Pega pre-filled (e.g. a default "today" date) is shown here but would not be submitted, because Pega only
  // sends fields it knows are on the form: register it once, as Pega's own fields do (verified on Infinity 26.1.1).
  // Writing the value the store already holds leaves the form clean and starts no refresh (constellation-core
  // property-change-middleware: SET_PROPERTY records the store's value as the initial one, so isContextDirty stays
  // false; refreshes and cascades follow FIELD_CHANGE only). Once per bound end (a range's upper end too); never a
  // value the user typed (change() writes and marks it) and not while read-only (Pega leaves those out of a Submit).
  const registered = useRef<Record<Bound, boolean>>({ value: false, upperValue: false });
  const register = (bound: Bound, prefilled: Value) => {
    if (registered.current[bound] || !references[bound] || readOnly || prefilled === '') return;
    registered.current[bound] = true;
    try { pConnect.getActionsApi().updateFieldValue(references[bound], prefilled); } catch { /* not editable here */ }
  };
  useEffect(() => register('value', value), [value, references.value, readOnly]);
  useEffect(() => register('upperValue', upperValue), [upperValue, references.upperValue, readOnly]);

  const options = useDataPageOptions(pConnect, props, t);
  const { choices, optionError, loading } = choicesOf(props, options, t);
  const emptyOptions = ['select', 'radio', 'togglegroup'].includes(kind) && !loading && !optionError && choices.length === 0;
  const locked = disabled || readOnly || loading || Boolean(optionError) || emptyOptions;
  const limits = { min, max, dual };
  const orderError = dual && draft.value !== '' && draft.upperValue !== '' && numeric(draft.value, min) > numeric(draft.upperValue, max) ? t('The lower value must not exceed the upper value.') : '';
  const message = bindingError || props.validatemessage || props.upperValidatemessage || props.problem || localError.value || localError.upperValue || optionError || orderError;
  const warning = !message && !readOnly && !displayOnly ? props.warning || '' : '';
  const status = statusOf(loading, emptyOptions, t);
  const other = (bound: Bound): Bound => (bound === 'value' ? 'upperValue' : 'value');
  const change = (bound: Bound, next: Value) => {
    if (locked || !references[bound]) return;
    const invalid = numericProblem(next, bound, current.current[other(bound)], limits, t);
    if (invalid) {
      current.current[bound] = next;
      setDraft(previous => ({ ...previous, [bound]: next }));
      setLocalError(previous => ({ ...previous, [bound]: invalid }));
      return;
    }
    try {
      pConnect.getActionsApi().updateFieldValue(references[bound], next);
      registered.current[bound] = true;
      current.current[bound] = next;
      setDraft(previous => ({ ...previous, [bound]: next }));
      setLocalError(previous => ({ ...previous, [bound]: '' }));
    } catch (error: unknown) {
      setLocalError(previous => ({ ...previous, [bound]: t('Cannot update field: {1}', [errorText(error)]) }));
    }
  };
  const blur = (bound: Bound) => {
    if (locked || !references[bound]) return;
    const next = current.current[bound];
    const invalid = numericProblem(next, bound, current.current[other(bound)], limits, t);
    if (invalid) {
      setLocalError(previous => ({ ...previous, [bound]: invalid }));
      return;
    }
    try {
      const validation = pConnect.getValidationApi().validate(String(next), references[bound]);
      setLocalError(previous => ({ ...previous, [bound]: validation.status ? '' : validation.message || t('Invalid value.') }));
      pConnect.getActionsApi().triggerFieldChange(references[bound], next);
    } catch (error: unknown) {
      setLocalError(previous => ({ ...previous, [bound]: t('Cannot validate field: {1}', [errorText(error)]) }));
    }
  };
  const helpId = \`\${id}-help\`;
  const testId = text(props.testId);
  const selectedTags = tagsOf(draft.value);
  const choiceLabel = (key: string) => choices.find(choice => choice.key === key)?.label || key;
  const addTag = () => {
    const next = tagInput.trim();
    if (!next || locked) return;
    const key = choices.find(choice => choice.label === next || choice.key === next)?.key || next;
    if (!selectedTags.includes(key)) change('value', [...selectedTags, key].join('\\n'));
    setTagInput('');
  };
  const percent = (at: unknown, fallback: number) => (max === min ? 0 : Math.max(0, Math.min(100, (numeric(at, fallback) - min) / (max - min) * 100)));
  const lowerPercent = percent(draft.value, min);
  const view: View = {
    props, id, label, labelId: \`\${id}-label\`, labelClass: enabled(props.hideLabel) ? 'studio-visually-hidden' : undefined, required, locked,
    labelTestId: testId ? \`\${testId}:\${testType}:label\` : undefined, testId, t,
    loading, dual, min, max, step, draft, stringValue: String(draft.value), choices, selectedTags, tagInput, status,
    lowerPercent, upperPercent: dual ? percent(draft.upperValue, max) : lowerPercent,
    accessibility: { 'aria-invalid': Boolean(message), 'aria-describedby': helpId, 'aria-required': required, ...(testId ? { 'data-testid': \`\${testId}:\${testType}:control\` } : {}) },
    choiceLabel, change, blur, setTagInput, addTag${rewrite ? ', context: pConnect.getContextName()' : ''}
  };
  // Pega's lint refuses nested ternaries (no-nested-ternary): the helper line's class and warning text are worked out here.
  let helpClass = 'studio-help';
  if (message) helpClass = 'studio-error';
  else if (warning) helpClass = 'studio-warning';
  const warningText = warning ? <><span aria-hidden='true'>⚠ </span>{warning}</> : null;
  return <StyledWrapper data-field-kind={kind} data-testid={testId ? \`\${testId}:\${testType}:\` : undefined}>
    {control(view, readOnly && !bindingError)}
    {/* Like Pega's fields: no helper text in a read-only view (a field locked inside a form keeps it: it may say why). */}
    {/* A warning (warn only) takes the helper text's place, as Pega's own fields show messageConfig.content as their helper
        text (React SDK 26.1 field components): described by the same id, never aria-invalid, never while read-only. */}
    <div id={helpId} className={helpClass} role={message ? 'alert' : 'status'} aria-live='polite'>{message || warningText || status || (displayOnly ? '' : props.helperText)}</div>
    {/* Pega shows a field's More information (ⓘ) in a read-only view only when its When rule
        pyEnableAdditionalInfoIconForDetailsView is true (26.1.1; off by default), read from Pega's feature map
        (PCore.getEnvironmentInfo().getFeatureMap(), Pega's PCore catalog; Constellation 101 t/14197). */}
    {props.info && (!displayOnly || infoInDetails()) && <details className='studio-info'><summary aria-label={t('More information about {1}', [label])}>ⓘ {t('More information')}</summary><p>{props.info}</p></details>}
  </StyledWrapper>;
}
`;
}

/** A collapsible settings group in App Studio's template panel (Pega's "GROUP" format). */
export interface SettingGroup { label: string; format: 'GROUP'; collapsible: true; properties: ComponentProperty[] }
/** Settings of a choice list: kept, but in their own collapsed group so a field reads as one short line. */
const CHOICE_SETTINGS = ['options', 'dataPageName', 'dataPageParameters', 'keyProperty', 'labelProperty'];
/** A field's template settings for App Studio: one collapsible group headed by the field's label (like a field row
 * you open), and its choices (fixed choices and the list data page) in a second collapsed group. */
export function fieldSettingGroups(field: Pick<EmbeddedField, 'label' | 'properties' | 'propNames'>): SettingGroup[] {
  const choiceNames = new Set(CHOICE_SETTINGS.map(name => field.propNames[name]).filter(Boolean));
  const main = field.properties.filter(setting => !choiceNames.has(setting.name));
  const choices = field.properties.filter(setting => choiceNames.has(setting.name));
  return [
    ...(main.length ? [{ label: field.label, format: 'GROUP' as const, collapsible: true as const, properties: main }] : []),
    ...(choices.length ? [{ label: `${field.label}: choices`, format: 'GROUP' as const, collapsible: true as const, properties: choices }] : []),
  ];
}
/** Every setting of a template config, with groups opened up (for code that reads settings by name). */
export function flatSettings<T extends { name?: string; format?: string; properties?: unknown }>(properties: readonly T[]): T[] {
  return properties.flatMap(setting => setting.format === 'GROUP' && Array.isArray(setting.properties) ? flatSettings(setting.properties as T[]) : [setting]);
}

export type FieldDefinition = [name: string, caption: string, format: string, value: unknown];
/** Config props of a Studio field control: [prop, caption, Pega property format, default]. path = bound property without the dot. */
export function fieldDefinitions(node: StudioNode, path: string): FieldDefinition[] {
  // No label of its own: its property in words ("Validation notes"), not the part's name ("Text input"), seen live
  // on 26.1.1, 2026-12-08 (readable point 4).
  const label = node.text || humanise(node.property || '') || node.name || 'Field';
  const min = number(node, 'min', node.kind === 'rating' ? 1 : 0);
  const max = Math.max(min, number(node, 'max', node.kind === 'rating' ? 5 : 100));
  const definitions: FieldDefinition[] = [
    ['value', node.kind === 'range' ? 'Lower value property' : 'Property', BINDING, `@P .${path}`],
    // No invented name for the upper value: a property Pega does not have makes its Submit fail ("undefined property",
    // seen live 2026-11-23). Without one the setting stays empty and the control asks for it.
    ...(node.kind === 'range' ? [['upperValue', 'Upper value property (a separate number)', BINDING, text(node, 'upperProperty', '').trim() ? `@P .${propertyPath(text(node, 'upperProperty', ''), `${path}High`)}` : ''] as FieldDefinition] : []),
    ['label', 'Label', 'TEXT', label],
    ['helperText', 'Helper text', 'TEXT', node.helper ?? ''],
    ['info', 'More information (ⓘ)', 'TEXT', node.info ?? ''],
    ['required', 'Required', 'BOOLEAN', node.required],
    ['disabled', 'Disabled', 'BOOLEAN', false],
    ['readOnly', 'Read only', 'BOOLEAN', false],
    ['hideLabel', 'Hide label', 'BOOLEAN', false],
    ['validatemessage', 'Validation message', 'TEXT', ''],
  ];
  if (node.kind === 'range') definitions.push(['upperValidatemessage', 'Upper validation message', 'TEXT', '']);
  if (['input', 'textarea', 'date', 'tags', 'select'].includes(node.kind)) definitions.push(['placeholder', 'Placeholder', 'TEXT', ['input', 'textarea', 'date'].includes(node.kind) ? node.detail : '']);
  if (['select', 'radio', 'togglegroup', 'tags'].includes(node.kind)) definitions.push(['options', 'Fixed choices (one per line: label, or label|value)', 'TEXT', node.detail]);
  if (['slider', 'range', 'rating'].includes(node.kind)) {
    definitions.push(['min', 'Minimum', 'NUMBER', min], ['max', 'Maximum', 'NUMBER', max], ['step', 'Step', 'NUMBER', Math.max(Number.EPSILON, number(node, 'step', 1))]);
  }
  if (node.kind === 'tags') definitions.push(['removable', 'Removable tags', 'BOOLEAN', node.options.removable !== false]);
  if (['select', 'radio', 'togglegroup', 'tags'].includes(node.kind)) definitions.push(
    ['dataPageName', 'Choices from a list data page (D_…, optional)', 'TEXT', text(node, 'dataPageName', '')],
    // Studio option "Data page parameters" (src/rich.ts); empty = none.
    ['dataPageParameters', 'Data page parameters (JSON)', 'TEXT', text(node, 'dataPageParameters', '').trim() || '{}'],
    ['keyProperty', 'Choice value property', 'TEXT', text(node, 'keyProperty', 'pyID')],
    ['labelProperty', 'Choice label property', 'TEXT', text(node, 'labelProperty', 'pyLabel')],
  );
  return definitions;
}

/** Template properties own the bindings; raw children receive their resolved values and config names. */
export function exportEmbeddedFields(design: Design, colors: Record<string, string>, _options: TemplateOptions): EmbeddedField[] {
  return nodesOf(design.root).filter(node => embeddedFieldKinds.has(node.kind)).map(node => {
    const suffix = nodeHash(node.id);
    const componentName = `EmbeddedField${suffix}`;
    const sourceFile = `${componentName}.tsx`;
    const styleName = `${componentName}Styles`;
    const prefix = `field${suffix}`;
    const label = node.text || humanise(node.property || '') || node.name || 'Field';
    const definitions = fieldDefinitions(node, propertyPath(node.property, derivedProperty(label, suffix)));
    const propNames = Object.fromEntries(definitions.map(([name]) => [name, `${prefix}${name[0].toUpperCase()}${name.slice(1)}`]));
    const defaults = Object.fromEntries(definitions.map(([name, , , value]) => [propNames[name], value]));
    const componentDefaults = Object.fromEntries(definitions.filter(([name]) => name !== 'value' && name !== 'upperValue').map(([name, , , value]) => [name, value]));
    return {
      nodeId: node.id, componentName, sourceFile, propNames, defaults,
      label, properties: definitions.map(([name, caption, format, value]) => property(propNames[name], caption, format, value)),
      files: { [sourceFile]: fieldSource(componentName, styleName, node, componentDefaults), [`${styleName}.ts`]: fieldStyles(node, colors, design) },
    };
  });
}
