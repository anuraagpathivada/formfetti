import { gradientValue } from './style.ts';
import { configuredExport } from './pega-configuration.ts';
import type { Design, StudioNode, TemplateOptions } from './studio.ts';
import { boundDataNodes, dataWidget } from './pega-data.ts';
import { displayAsFieldNodes } from './pega-fields.ts';

export interface PublishComponent {
  componentKey: string;
  files: Record<string, string>;
}

export interface ComponentProperty {
  name: string;
  label: string;
  format: string;
  defaultValue?: unknown;
}

export type TimelineProperty = 'title' | 'dataPageName' | 'dataPageParameters' | 'labelProperty' | 'timeProperty' | 'emptyText';

export interface EmbeddedTimeline {
  nodeId: string;
  componentName: string;
  sourceFile: string;
  files: Record<string, string>;
  properties: ComponentProperty[];
  propNames: Record<TimelineProperty, string>;
}

const pascal = (value: string, fallback: string) => value.replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map(word => word[0].toUpperCase() + word.slice(1)).join('').replace(/^[^A-Za-z]+/, '') || fallback;
const nodesOf = (node: StudioNode): StudioNode[] => [node, ...node.children.flatMap(nodesOf)];
const isRange = (node: StudioNode) => node.kind === 'range' || node.kind === 'slider';
export const nodeHash = (id: string): string => {
  let hash = 14695981039346656037n;
  for (let i = 0; i < id.length; i++) hash = BigInt.asUintN(64, (hash ^ BigInt(id.charCodeAt(i))) * 1099511628211n);
  return hash.toString(16).padStart(16, '0');
};

/** Node-ID names remain stable when components are reordered or other nodes are deleted. */
export function boundComponentKey(options: TemplateOptions, node: StudioNode, design: Design): string {
  const family = node.kind === 'timeline' ? 'Timeline' : isRange(node) ? 'Range' : '';
  if (!family) throw new Error('Only range, slider and timeline nodes have bound components.');
  if (!nodesOf(design.root).some(item => item.id === node.id)) throw new Error('The component is not part of this design.');
  return `${pascal(options.organization, 'Studio')}_${pascal(options.library, 'Forms')}_${pascal(options.name, 'Form')}${family}${nodeHash(node.id)}`;
}

export const literal = (value: unknown) => JSON.stringify(value).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const finite = (value: unknown, fallback: number) => typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const textOption = (node: StudioNode, key: string, fallback: string) => typeof node.options[key] === 'string' ? String(node.options[key]) : fallback;
const numberOption = (node: StudioNode, key: string, fallback: number) => finite(node.options[key], fallback);
const hex = (value: string | undefined, fallback: string) => /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value ?? '') ? value! : fallback;
/**
 * Config format of a setting that binds a case property. App Studio (verified on Infinity 26.1.1) only knows PROPERTY,
 * a property picker on the view's class like Pega's own field components (ofContextClass lists nothing in a FORM
 * template); "VALUE" is rejected as "Unknown format".
 * At runtime the bound path arrives in getStateProps() and the value in the resolved props.
 */
export const BINDING = 'PROPERTY';
export const property = (name: string, label: string, format: string, defaultValue?: unknown): ComponentProperty => ({
  name, label, format, ...(defaultValue === undefined ? {} : { defaultValue }),
});

/**
 * Pega Infinity 26 renders case views inside a shadow root (<pega-constellation-hybrid>, verified on 26.1.1). styled-components
 * writes to document.head by default, which never reaches inside it, so generated components render unstyled. ShadowStyles
 * finds the root a component is rendered in and points styled-components there (the standard StyleSheetManager target).
 * Outside a shadow root (Infinity 25, App Studio preview) it renders its children unchanged.
 */
export const SHADOW_STYLES_FILE = 'shadow-styles.tsx';
export const shadowStylesSource = `import { useCallback, useState } from 'react';
import type { ReactNode } from 'react';
import { StyleSheetManager } from 'styled-components';

export default function ShadowStyles({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<ShadowRoot | null | undefined>(undefined);
  const probe = useCallback((element: HTMLElement | null) => {
    if (!element) return;
    // Not instanceof ShadowRoot: Pega runs component code and the shadow DOM in different windows (iframe), so the
    // ShadowRoot class differs. A document fragment with a host is a shadow root in any window.
    const root = element.getRootNode() as Node & { host?: Element };
    setTarget(root.nodeType === 11 && root.host ? (root as unknown as ShadowRoot) : null);
  }, []);
  if (target === undefined) return <span ref={probe} hidden />;
  return target ? <StyleSheetManager target={target as any}>{children}</StyleSheetManager> : <>{children}</>;
}
`;
/** Wraps every generated StyledWrapper in ShadowStyles and adds shadow-styles.tsx once (idempotent). */
export function withShadowStyles(files: Record<string, string>): Record<string, string> {
  let used = false;
  const out = Object.fromEntries(Object.entries(files).map(([name, text]) => {
    if (!name.endsWith('.tsx') || name === SHADOW_STYLES_FILE || !text.includes('<StyledWrapper')) return [name, text];
    used = true;
    if (text.includes("from './shadow-styles'")) return [name, text];
    const imported = text.replace(/^(import (?:Studio)?StyledWrapper from [^\n]+\n)/m, `$1import ShadowStyles from './shadow-styles';\n`);
    return [name, imported.replace(/<StyledWrapper/g, '<ShadowStyles><StyledWrapper').replace(/<\/StyledWrapper>/g, '</StyledWrapper></ShadowStyles>')];
  }));
  return used ? { ...out, [SHADOW_STYLES_FILE]: shadowStylesSource } : out;
}
/** Pega's own create-nonce.ts (the DX component starter's template): webpack's nonce for the styles it injects. */
export const nonce = `// @ts-ignore
if (window?.__webpack_nonce__) {
  // @ts-ignore
  __webpack_nonce__ = window.__webpack_nonce__;
}
`;

export function styles(node: StudioNode, colors: Record<string, string>, design: Design): string {
  const primary = hex(colors.primary, '#4f46e5');
  const foreground = hex(node.color, hex(colors.foreground, '#18181b'));
  const background = hex(node.background, hex(colors.card, '#ffffff'));
  const border = hex(node.borderColor, hex(colors.border, '#e4e4e7'));
  return `import styled from 'styled-components';

export default styled.div\`
  color: ${foreground};
  background: ${background};${gradientValue(node.gradient) ? `\n  background-image: ${gradientValue(node.gradient)};` : ''}
  border: 1px solid ${border};
  border-radius: ${Math.max(0, Math.min(24, finite(design.theme.radius, 10)))}px;
  padding: 1rem;
  min-width: 0;
  font: inherit;
  label, h3 { display: block; margin: 0 0 .5rem; font-weight: 600; }
  input { font: inherit; accent-color: ${primary}; }
  input[type='range'] { width: 100%; margin: .5rem 0; }
  input[type='number'] { box-sizing: border-box; width: 100%; padding: .5rem; color: inherit; background: inherit; border: 1px solid ${border}; border-radius: .25rem; }
  input:focus-visible, button:focus-visible { outline: 2px solid ${primary}; outline-offset: 3px; }
  input:disabled { opacity: .6; cursor: not-allowed; }
  .studio-help, time { color: ${hex(colors['muted-foreground'], '#71717a')}; font-size: .875em; }
  .studio-error { color: ${hex(colors.destructive, '#dc2626')}; }
  ol { list-style: none; margin: 0; padding: 0; }
  li { border-inline-start: 2px solid ${primary}; padding: 0 0 1rem 1rem; overflow-wrap: anywhere; }
  li:last-child { padding-bottom: 0; }
  li strong, li time { display: block; }
  .studio-visually-hidden { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
\`;
`;
}

function rangeSource(key: string, node: StudioNode, min: number, max: number, step: number): string {
  return `import { useEffect, useId, useRef, useState } from 'react';
import { Configuration } from '@pega/cosmos-react-core';
import type { getPConnect as GetPConnect } from '@pega/pcore-pconnect-typedefs';
import './create-nonce';
import StyledWrapper from './styles';

interface Props {
  getPConnect: typeof GetPConnect;
  value?: string | number | null;
  upperValue?: string | number | null;
  label?: string;
  helperText?: string;
  validatemessage?: string;
  upperValidatemessage?: string;
  required?: boolean | string;
  disabled?: boolean | string;
  readOnly?: boolean | string;
  hideLabel?: boolean | string;
  displayMode?: string;
  min?: number | string;
  max?: number | string;
  step?: number | string;
  testId?: string;
}
const enabled = (value: boolean | string | undefined) => value === true || value === 'true';
const number = (value: unknown, fallback: number) => (value !== '' && value != null && Number.isFinite(Number(value)) ? Number(value) : fallback);
const orDash = (value: string) => value || '\\u2014';
/** Pega masks this property for this person (its field metadata says read-only): never written, Pega would store the mask. */
function pegaLocks(pConnect: any, path: string): boolean {
  try { return !!path && [pConnect.getFieldMetadata?.(path.replace(/^\\./, ''))].flat().some((entry: any) => entry?.isReadOnly === true); } catch { return false; }
}
function bindingErrorOf(value: string, upperValue: string, dual: boolean): string {
  if (!value) return 'Bind this field to a numeric property in App Studio.';
  if (dual && (!upperValue || upperValue === value)) return 'Bind the upper value to a separate numeric property in App Studio.';
  return '';
}

function ${key}(props: Props) {
  const { getPConnect, value, label = ${literal(node.text || node.name)}, helperText = ${literal(node.detail)}, validatemessage = '', testId } = props;
  const dual = ${node.kind === 'range'};
  const id = useId();
  type Bound = 'value' | 'upperValue';
  const [draft, setDraft] = useState({ value: value == null ? '' : String(value), upperValue: props.upperValue == null ? '' : String(props.upperValue) });
  const [boundMessages, setBoundMessages] = useState({ value: '', upperValue: '' });
  const dirty = useRef({ value: false, upperValue: false });
  useEffect(() => { setDraft(previous => ({ ...previous, value: value == null ? '' : String(value) })); }, [value]);
  useEffect(() => { setDraft(previous => ({ ...previous, upperValue: props.upperValue == null ? '' : String(props.upperValue) })); }, [props.upperValue]);
  const pConnect = getPConnect();
  const state: { value?: unknown; upperValue?: unknown } = pConnect.getStateProps();
  // State props contain the property reference; props.value contains its resolved value.
  const references = {
    value: typeof state.value === 'string' ? state.value : '',
    upperValue: typeof state.upperValue === 'string' ? state.upperValue : ''
  };
  const bindingError = bindingErrorOf(references.value, references.upperValue, dual);
  const lower = number(props.min, ${min});
  const upper = Math.max(lower, number(props.max, ${max}));
  const increment = Math.max(Number.EPSILON, number(props.step, ${step}));
  const required = enabled(props.required);
  const disabled = enabled(props.disabled) || Boolean(bindingError);
  const readOnly = enabled(props.readOnly) || ['DISPLAY_ONLY', 'LABELS_LEFT', 'STACKED_LARGE_VAL'].includes(props.displayMode || '')
    || pegaLocks(pConnect, references.value) || pegaLocks(pConnect, references.upperValue);
  const hiddenLabel = enabled(props.hideLabel);
  const change = (bound: Bound, next: string) => {
    if (disabled || readOnly || (next !== '' && !Number.isFinite(Number(next)))) return;
    setDraft(previous => ({ ...previous, [bound]: next }));
    setBoundMessages(previous => ({ ...previous, [bound]: '' }));
    dirty.current[bound] = true;
    pConnect.getActionsApi().updateFieldValue(references[bound], next === '' ? '' : Number(next));
  };
  const blur = (bound: Bound) => {
    if (!disabled && !readOnly && dirty.current[bound]) {
      dirty.current[bound] = false;
      const validation = pConnect.getValidationApi().validate(draft[bound], references[bound]);
      setBoundMessages(previous => ({ ...previous, [bound]: validation.status ? '' : validation.message || 'Invalid value.' }));
      pConnect.getActionsApi().triggerFieldChange(references[bound], draft[bound] === '' ? '' : Number(draft[bound]));
    }
  };
  const orderError = dual && draft.value !== '' && draft.upperValue !== '' && Number(draft.value) > Number(draft.upperValue);
  const message = validatemessage || props.upperValidatemessage || boundMessages.value || boundMessages.upperValue || bindingError || (orderError ? 'The lower value must not exceed the upper value.' : '');
  const bounds: Bound[] = dual ? ['value', 'upperValue'] : ['value'];
  const helpId = \`\${id}-help\`;
  return <StyledWrapper data-testid={testId}>
    <label htmlFor={\`\${id}-value\`} className={hiddenLabel ? 'studio-visually-hidden' : undefined}>{label}{required ? <span aria-hidden='true'> *</span> : null}</label>
    {readOnly ? <span id={\`\${id}-value\`}>{dual ? \`\${orDash(draft.value)} \\u2013 \${orDash(draft.upperValue)}\` : orDash(draft.value)}</span> :
      bounds.map(bound => {
        const which = bound === 'value' ? ' lower value' : ' upper value';
        const boundLabel = dual ? \`\${label}\${which}\` : label;
        const boundMin = dual && bound === 'upperValue' && draft.value !== '' ? Math.min(upper, Math.max(lower, number(draft.value, lower))) : lower;
        const boundMax = dual && bound === 'value' && draft.upperValue !== '' ? Math.max(lower, Math.min(upper, number(draft.upperValue, upper))) : upper;
        const emptyAt = bound === 'value' ? boundMin : boundMax;
        return <div key={bound}>
          {dual && <label htmlFor={\`\${id}-\${bound}\`}>{bound === 'value' ? 'Lower value' : 'Upper value'}</label>}
          <input type='range' aria-label={boundLabel} aria-valuetext={draft[bound] || 'No value'} aria-required={required}
            aria-invalid={Boolean(message)} aria-describedby={helpId} min={boundMin} max={boundMax} step={increment}
            value={draft[bound] === '' ? emptyAt : number(draft[bound], boundMin)} disabled={disabled}
            onChange={event => change(bound, event.currentTarget.value)} onBlur={() => blur(bound)} />
          <input id={\`\${id}-\${bound}\`} type='number' aria-label={boundLabel} aria-invalid={Boolean(message)} aria-describedby={helpId}
            min={boundMin} max={boundMax} step={increment} value={draft[bound]} required={required} disabled={disabled}
            onChange={event => change(bound, event.currentTarget.value)} onBlur={() => blur(bound)} />
        </div>;
      })}
    <div id={helpId} className={message ? 'studio-error' : 'studio-help'} role={message ? 'alert' : undefined}>{message || helperText}</div>
  </StyledWrapper>;
}
${configuredExport(key)}
`;
}

function timelineSource(key: string, node: StudioNode, embedded = false, styleModule = './styles'): string {
  return `import { useEffect, useState } from 'react';
${embedded ? '' : "import { Configuration } from '@pega/cosmos-react-core';"}
import type { getPConnect as GetPConnect } from '@pega/pcore-pconnect-typedefs';
import './create-nonce';
import StyledWrapper from ${literal(styleModule)};

interface Props {
  getPConnect: typeof GetPConnect;
  title?: string;
  dataPageName?: string;
  dataPageParameters?: string;
  labelProperty?: string;
  timeProperty?: string;
  emptyText?: string;
}
type Result = { key: string; status: 'loading' | 'ready' | 'error'; rows: unknown[]; message?: string };
function parameters(text: string): Record<string, string | number | null> {
  const parsed: unknown = JSON.parse(text || '{}');
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Data page parameters must be a JSON object.');
  const result: Record<string, string | number | null> = {};
  for (const [name, value] of Object.entries(parsed)) {
    if (value !== null && typeof value !== 'string' && typeof value !== 'number') throw new Error('Parameter values must be strings, numbers or null.');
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
/** React keys from each event's label and time (repeats numbered). */
function eventKeys(rows: unknown[], labelProperty: string, timeProperty: string): { row: unknown; key: string }[] {
  const seen = new Map<string, number>();
  return rows.map(row => {
    const base = \`\${field(row, labelProperty)}|\${field(row, timeProperty)}\`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return { row, key: \`\${base}#\${count}\` };
  });
}
function ${key}({
  getPConnect, title = ${literal(node.text || node.name || 'Timeline')},
  dataPageName = ${literal(textOption(node, 'dataPageName', ''))},
  dataPageParameters = ${literal(textOption(node, 'dataPageParameters', '{}'))},
  labelProperty = ${literal(textOption(node, 'labelProperty', 'pyLabel'))},
  timeProperty = ${literal(textOption(node, 'timeProperty', 'pxCreateDateTime'))},
  emptyText = 'No events to display.'
}: Props) {
  const context = getPConnect().getContextName();
  const requestKey = JSON.stringify([context, dataPageName, dataPageParameters]);
  const [result, setResult] = useState<Result>({ key: '', status: 'loading', rows: [] });
  useEffect(() => {
    let active = true;
    setResult({ key: requestKey, status: 'loading', rows: [] });
    const load = async () => {
      try {
        if (!dataPageName.trim()) {
          if (active) setResult({ key: requestKey, status: 'error', rows: [], message: 'Configure a list data page in App Studio.' });
          return;
        }
        const params = parameters(dataPageParameters);
        // Installed PCore API: getDataAsync(name, context, parameters) resolves { data: [] }.
        const response = await PCore.getDataPageUtils().getDataAsync(dataPageName.trim(), context, params);
        if (!Array.isArray(response.data)) throw new Error('The data page did not return a list.');
        if (active) setResult({ key: requestKey, status: 'ready', rows: response.data });
      } catch (error: unknown) {
        if (active) setResult({ key: requestKey, status: 'error', rows: [], message: error instanceof Error ? error.message : 'Unable to load timeline. Check the list data page, parameters and access permissions.' });
      }
    };
    void load();
    // getDataAsync has no AbortSignal parameter; ignore completions after a source change or unmount.
    return () => { active = false; };
  }, [context, dataPageName, dataPageParameters, requestKey]);
  const loading = result.key !== requestKey || result.status === 'loading';
  let body;
  if (loading) body = <p role='status'>Loading timeline\\u2026</p>;
  else if (result.status === 'error') body = <p className='studio-error' role='alert'>{result.message}</p>;
  else if (result.rows.length === 0) body = <p role='status'>{emptyText}</p>;
  else body = <ol>{eventKeys(result.rows, labelProperty, timeProperty).map(({ row, key: eventKey }) => {
    const label = field(row, labelProperty);
    const time = field(row, timeProperty);
    return <li key={eventKey}><strong>{label || 'Untitled event'}</strong>{time && <time>{time}</time>}</li>;
  })}</ol>;
  return <StyledWrapper>
    <section aria-label={title} aria-busy={loading}>
      {title && <h3>{title}</h3>}
      {body}
    </section>
  </StyledWrapper>;
}
${embedded ? `export default ${key};` : configuredExport(key)}
`;
}

/** Inline timelines use the FORM's resolved props and PConnect, not a field-picker widget. */
export function exportEmbeddedTimelines(design: Design, colors: Record<string, string>, _options: TemplateOptions): EmbeddedTimeline[] {
  // Timelines bound to a data page in the studio use the generic live data component (pega-data.ts) instead.
  return nodesOf(design.root).filter(node => node.kind === 'timeline' && !node.source?.dataPage).map(node => {
    const suffix = nodeHash(node.id);
    const componentName = `EmbeddedTimeline${suffix}`;
    const sourceFile = `${componentName}.tsx`;
    const styleName = `${componentName}Styles`;
    const prefix = `timeline${suffix}`;
    const propNames: Record<TimelineProperty, string> = {
      title: `${prefix}Title`,
      dataPageName: `${prefix}DataPageName`,
      dataPageParameters: `${prefix}DataPageParameters`,
      labelProperty: `${prefix}LabelProperty`,
      timeProperty: `${prefix}TimeProperty`,
      emptyText: `${prefix}EmptyText`,
    };
    const label = node.text || node.name || 'Timeline';
    const propertyLabel = label;
    return {
      nodeId: node.id, componentName, sourceFile, propNames,
      files: {
        [sourceFile]: timelineSource(componentName, node, true, `./${styleName}`),
        [`${styleName}.ts`]: styles(node, colors, design),
      },
      properties: [
        property(propNames.title, `${propertyLabel} — title`, 'TEXT', label),
        property(propNames.dataPageName, `${propertyLabel} — list data page name (D_...)`, 'TEXT', textOption(node, 'dataPageName', '')),
        property(propNames.dataPageParameters, `${propertyLabel} — data page parameters (JSON object)`, 'TEXT', textOption(node, 'dataPageParameters', '{}')),
        property(propNames.labelProperty, `${propertyLabel} — event label property path`, 'TEXT', textOption(node, 'labelProperty', 'pyLabel')),
        property(propNames.timeProperty, `${propertyLabel} — event time property path`, 'TEXT', textOption(node, 'timeProperty', 'pxCreateDateTime')),
        property(propNames.emptyText, `${propertyLabel} — empty message`, 'TEXT', 'No events to display.'),
      ],
    };
  });
}

/**
 * Publish alongside the FORM. In App Studio, choose each range (two properties) as a numeric field's presentation;
 * in Pega fields mode a slider with a property is shown with its Display as Field component instead, so it gets no
 * Range companion too. Range binds value to the lower property and upperValue to a separate numeric property (defaults to
 * <property>High); node.value/options.high remain design samples, never substitute for case values.
 * add each timeline as a PAGE/CASE widget and configure its list data page, JSON parameters and mappings.
 * Widgets are not fields: place them in a widget-capable view region, not the FORM's field picker.
 */
export function exportBoundComponents(design: Design, colors: Record<string, string>, options: TemplateOptions): PublishComponent[] {
  return exportBoundComponentsRaw(design, colors, options).map(component => ({ ...component, files: withShadowStyles(component.files) }));
}
function exportBoundComponentsRaw(design: Design, colors: Record<string, string>, options: TemplateOptions): PublishComponent[] {
  const live = boundDataNodes(design).map(node => dataWidget(design, colors, options, node));
  // Pega fields mode: one component per field. A node that gets a Display as Field companion keeps no Range companion;
  // ranges (two properties), unbound sliders, sliders in other modes and sliders inside a conversation keep Range.
  const displayAs = options.mode === 'pega' ? new Set(displayAsFieldNodes(design).map(node => node.id)) : null;
  return [...live, ...nodesOf(design.root).filter(node => (isRange(node) && !displayAs?.has(node.id)) || (node.kind === 'timeline' && !node.source?.dataPage)).map(node => {
    const componentKey = boundComponentKey(options, node, design);
    const [organization, library] = componentKey.split('_');
    const range = isRange(node);
    const min = numberOption(node, 'min', 0);
    const max = Math.max(min, numberOption(node, 'max', 100));
    const step = Math.max(Number.EPSILON, numberOption(node, 'step', 1));
    const label = node.text || node.name || (range ? 'Range' : 'Timeline');
    const propertyName = node.property.trim().replace(/^\./, '') || pascal(label, 'Value');
    const config = {
      name: componentKey, componentKey, organization, library, version: '1.0.0',
      label, description: `${label} (${design.name}, Formfetti)`,
      type: range ? 'Field' : 'Widget', subtype: range ? 'Decimal' : ['PAGE', 'CASE'],
      icon: 'icon.svg',
      properties: range ? [
        property('value', node.kind === 'range' ? 'Lower value' : 'Value', BINDING),
        ...(node.kind === 'range' ? [property('upperValue', 'Upper value (separate numeric property)', BINDING)] : []),
        property('label', 'Field label', 'TEXT', label),
        property('readOnly', 'Edit mode', 'READONLY'),
        property('min', 'Minimum', 'NUMBER', min),
        property('max', 'Maximum', 'NUMBER', max),
        property('step', 'Step', 'NUMBER', step),
        property('helperText', 'Helper text', 'TEXT', node.detail),
        property('hideLabel', 'Hide label', 'BOOLEAN', false),
        property('required', 'Required', 'REQUIRED', node.required),
        property('disabled', 'Disabled', 'DISABLED'),
        property('visibility', 'Visibility', 'VISIBILITY'),
      ] : [
        property('title', 'Title', 'TEXT', label),
        property('dataPageName', 'List data page name (D_...)', 'TEXT', textOption(node, 'dataPageName', '')),
        property('dataPageParameters', 'Data page parameters (JSON object)', 'TEXT', textOption(node, 'dataPageParameters', '{}')),
        property('labelProperty', 'Event label property path', 'TEXT', textOption(node, 'labelProperty', 'pyLabel')),
        property('timeProperty', 'Event time property path', 'TEXT', textOption(node, 'timeProperty', 'pxCreateDateTime')),
        property('emptyText', 'Empty message', 'TEXT', 'No events to display.'),
        property('visibility', 'Visibility', 'VISIBILITY'),
      ],
      defaultConfig: range ? {
        value: `@P .${propertyName}`, label, min, max, step, helperText: node.detail, required: node.required,
        ...(node.kind === 'range' ? { upperValue: `@P .${propertyName}High` } : {}),
      } : {
        title: label, dataPageName: textOption(node, 'dataPageName', ''),
        dataPageParameters: textOption(node, 'dataPageParameters', '{}'),
        labelProperty: textOption(node, 'labelProperty', 'pyLabel'), timeProperty: textOption(node, 'timeProperty', 'pxCreateDateTime'),
        emptyText: 'No events to display.',
      },
    };
    return {
      componentKey,
      files: {
        'config.json': JSON.stringify(config, null, 2),
        'index.tsx': range ? rangeSource(componentKey, node, min, max, step) : timelineSource(componentKey, node),
        'styles.ts': styles(node, colors, design),
        'create-nonce.ts': nonce,
        'icon.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="10" cy="18" r="2"/></svg>',
      },
    };
  })];
}
