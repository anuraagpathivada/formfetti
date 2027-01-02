import { useEffect, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import PegaTextInput from '@pega/react-sdk-components/lib/components/field/TextInput';
import PegaTextArea from '@pega/react-sdk-components/lib/components/field/TextArea';
import PegaDropdown from '@pega/react-sdk-components/lib/components/field/Dropdown';
import PegaCheckbox from '@pega/react-sdk-components/lib/components/field/Checkbox';
import PegaDate from '@pega/react-sdk-components/lib/components/field/Date';
import PegaRadioButtons from '@pega/react-sdk-components/lib/components/field/RadioButtons';
import PegaInteger from '@pega/react-sdk-components/lib/components/field/Integer';
import PegaDecimal from '@pega/react-sdk-components/lib/components/field/Decimal';
import PegaCurrency from '@pega/react-sdk-components/lib/components/field/Currency';
import PegaPercentage from '@pega/react-sdk-components/lib/components/field/Percentage';
import PegaEmail from '@pega/react-sdk-components/lib/components/field/Email';
import PegaURL from '@pega/react-sdk-components/lib/components/field/URL';
import PegaTime from '@pega/react-sdk-components/lib/components/field/Time';
import PegaPhone from '@pega/react-sdk-components/lib/components/field/Phone';
import Utils from '@pega/react-sdk-components/lib/components/helpers/utils';
import { format } from '@pega/react-sdk-components/lib/components/helpers/formatters';
import { getCurrencyCharacters, getCurrencyOptions } from '@pega/react-sdk-components/lib/components/field/Currency/currency-utils';
import handleEvent from '@pega/react-sdk-components/lib/components/helpers/event-utils';
import { fieldFor, getDesign, libraryFor, subscribe } from './design';
import { fieldWarningOf } from './field-warning';
import { formatDate, pegaLocale } from './date-locale';
import { storedNumber, typedNumber, typingNumber } from './number-locale';
import './shadcn.css';

type Props = Record<string, any> & { getPConnect: () => any };

/** Re-render whenever the studio sends a new design. */
const useDesign = () => useSyncExternalStore(subscribe, getDesign);

function useField(props: Props) {
  useDesign();
  const pConn = props.getPConnect();
  const propName: string = pConn.getStateProps().value;
  const field = fieldFor(propName);
  const style: CSSProperties = {
    ...(field?.color ? { color: field.color } : {}),
    ...(field?.background ? { background: field.background } : {}),
    ...(field?.borderColor ? { borderColor: field.borderColor } : {}),
  };
  const commit = (value: any) => handleEvent(pConn.getActionsApi(), 'changeNblur', propName, value);
  return { pConn, propName, library: libraryFor(propName), style, commit };
}

function Shell({ id, label, required, message, warning, children, hideLabel, lib = 'shadcn' }: { id: string; label?: string; required?: boolean; message?: string; warning?: string; children: ReactNode; hideLabel?: boolean; lib?: string }) {
  return <div className={`sc-field sc-lib-${lib}`}>
    {!hideLabel && label && <label className='sc-label' htmlFor={id}>{label}{required && <span className='sc-required'> *</span>}</label>}
    {children}
    {message && <p className='sc-message' role='alert'>{message}</p>}
    {!message && warning && <p id={`${id}-warning`} className='sc-warning' role='status'><span aria-hidden='true'>⚠ </span>{warning}</p>}
  </div>;
}

/** A field that cannot be changed: in a review (display mode) label and value as text; on a form the value in a quiet
 *  box the size of an input, as the Work Portal draws read-only fields on a form (one look for every kind; live 26.1.1
 *  2026-12-11, Motor Claims: Pega's Material read-only fields stood out beside the library's fields). */
function readOnlyView(props: Props, value: ReactNode) {
  const shown = value === undefined || value === null || value === '' ? '—' : value;
  return <Shell id='' label={props.label} hideLabel={props.hideLabel}><div className={props.displayMode ? 'sc-readonly' : 'sc-input sc-readonly-box'} aria-readonly='true'>{shown}</div></Shell>;
}

/** Pega's formatting of a number field's value (the SDK fields' own format(), currency by the field's ISO code). */
export function formattedNumber(value: unknown, kind: 'integer' | 'decimal' | 'currency' | 'percentage', iso = 'USD'): string {
  if (value === undefined || value === null || value === '') return '';
  try { return String(format(value, kind, kind === 'currency' ? getCurrencyOptions(iso) : {}) ?? value); } catch { return String(value); }
}

/** The text being typed, replaced only when Pega's value really changes: no value yet (undefined), null and '' are the
 *  same empty field, as in Pega's own TextInput (value = ''). Read as three, a late '' emptied the box mid-typing. */
function useLocal(value: any) {
  const stored = value ?? '';
  const [local, setLocal] = useState(stored);
  useEffect(() => setLocal(stored), [stored]);
  return [local, setLocal] as const;
}

export function TextInput(props: Props) {
  const { library, style, commit } = useField(props);
  const [local, setLocal] = useLocal(props.value);
  if (library === 'pega') return <PegaTextInput {...(props as any)} />;
  if (props.displayMode || props.readOnly) return readOnlyView(props, props.value);
  const id = props.testId || `sc-${props.label}`;
  return <Shell lib={library} id={id} label={props.label} required={props.required} message={props.validatemessage} warning={fieldWarningOf(props)} hideLabel={props.hideLabel}>
    <input id={id} className='sc-input' style={style} value={local} placeholder={props.placeholder ?? ''} required={props.required} disabled={props.disabled} aria-invalid={!!props.validatemessage} aria-describedby={fieldWarningOf(props) ? `${id}-warning` : undefined}
      onChange={event => setLocal(event.target.value)} onBlur={() => commit(local)} />
  </Shell>;
}

export function TextArea(props: Props) {
  const { library, style, commit } = useField(props);
  const [local, setLocal] = useLocal(props.value);
  if (library === 'pega') return <PegaTextArea {...(props as any)} />;
  if (props.displayMode || props.readOnly) return readOnlyView(props, props.value);
  const id = props.testId || `sc-${props.label}`;
  return <Shell lib={library} id={id} label={props.label} required={props.required} message={props.validatemessage} warning={fieldWarningOf(props)} hideLabel={props.hideLabel}>
    <textarea id={id} className='sc-input sc-textarea' style={style} value={local} placeholder={props.placeholder ?? ''} required={props.required} disabled={props.disabled}
      onChange={event => setLocal(event.target.value)} onBlur={() => commit(local)} />
  </Shell>;
}

export function DateField(props: Props) {
  const { library, style, commit } = useField(props);
  const stored = typeof props.value === 'string' ? props.value.slice(0, 10) : '';
  const [typed, setTyped] = useState(stored);
  useEffect(() => setTyped(stored), [stored]);
  if (library === 'pega') return <PegaDate {...(props as any)} />;
  // Read-only: the date in the operator's Pega locale (Pega's Work Portal does), not the raw ISO value.
  if (props.displayMode || props.readOnly) return readOnlyView(props, formatDate(stored) || props.value);
  const id = props.testId || `sc-${props.label}`;
  // Editing stays the native date input (its picker and keyboard entry follow the browser). The date as the Work Portal writes it
  // is shown under it only when it reads differently from what the input itself shows (the browser's own locale).
  const shownByBrowser = formatDate(typed, Intl.DateTimeFormat().resolvedOptions().locale);
  const inLocale = formatDate(typed) === shownByBrowser ? '' : formatDate(typed);
  return <Shell lib={library} id={id} label={props.label} required={props.required} message={props.validatemessage} warning={fieldWarningOf(props)} hideLabel={props.hideLabel}>
    <input id={id} type='date' className='sc-input' style={style} value={typed} required={props.required} disabled={props.disabled} aria-describedby={inLocale ? `${id}-locale` : undefined} onChange={event => { setTyped(event.target.value); commit(event.target.value); }} />
    {inLocale && <p id={`${id}-locale`} className='sc-hint'>{inLocale}</p>}
  </Shell>;
}

/** Pega's Time field in the library's look (its label above the box like every other field; the SDK's Material time
 *  picker drew the label inside the box, so "Incident time" showed only as a placeholder and its row stood out). It
 *  writes Pega's own format, as the SDK's Time does (field/Time/Time.js): "HH:mm:ss", or nothing when cleared. */
export const pegaTime = (input: string): string => /^\d{2}:\d{2}$/.test(input) ? `${input}:00` : /^\d{2}:\d{2}:\d{2}$/.test(input) ? input : '';
export function TimeField(props: Props) {
  const { library, style, commit } = useField(props);
  if (library === 'pega') return <PegaTime {...(props as any)} />;
  if (props.displayMode || props.readOnly) return readOnlyView(props, props.value);
  const id = props.testId || `sc-${props.label}`;
  return <Shell lib={library} id={id} label={props.label} required={props.required} message={props.validatemessage} warning={fieldWarningOf(props)} hideLabel={props.hideLabel}>
    <input id={id} type='time' className='sc-input' style={style} defaultValue={String(props.value ?? '').slice(0, 5)} required={props.required} disabled={props.disabled} onChange={event => commit(pegaTime(event.target.value) || null)} />
  </Shell>;
}

/** Pega's Phone field in the library's look. It writes what the SDK's Phone writes on blur (field/Phone/Phone.js): "+"
 *  and the digits of the number with its calling code; a number typed without "+" gets the SDK's default code, +1 (US). */
export const pegaPhone = (input: string): string => {
  const digits = input.replace(/\D+/g, '');
  if (!digits) return '';
  return input.trim().startsWith('+') ? `+${digits}` : `+1${digits}`;
};
export function PhoneField(props: Props) {
  const { library, style, commit } = useField(props);
  const [local, setLocal] = useLocal(props.value === undefined || props.value === null ? '' : String(props.value));
  if (library === 'pega') return <PegaPhone {...(props as any)} />;
  if (props.displayMode || props.readOnly) return readOnlyView(props, props.value);
  const id = props.testId || `sc-${props.label}`;
  return <Shell lib={library} id={id} label={props.label} required={props.required} message={props.validatemessage} warning={fieldWarningOf(props)} hideLabel={props.hideLabel}>
    <input id={id} type='tel' inputMode='tel' autoComplete='tel' className='sc-input' style={style} value={local} placeholder={props.placeholder ?? ''} required={props.required} disabled={props.disabled}
      aria-invalid={!!props.validatemessage} onChange={event => setLocal(event.target.value)} onBlur={() => commit(pegaPhone(local))} />
  </Shell>;
}

function options(props: Props, pConn: any): { key: string; value: string }[] {
  try { return Utils.getOptionList(pConn.getConfigProps(), pConn.getDataObject('')) ?? []; } catch { return []; }
}

/** Pega does not say that choices are still loading: an empty list that stays empty for a while has none. */
function useStaysEmpty(empty: boolean): boolean {
  const [stayed, setStayed] = useState(false);
  useEffect(() => { setStayed(false); if (!empty) return undefined; const timer = setTimeout(() => setStayed(true), 5000); return () => clearTimeout(timer); }, [empty]);
  return stayed;
}

export function Dropdown(props: Props) {
  const { library, style, commit, pConn } = useField(props);
  const plain = library === 'pega' || props.displayMode || props.readOnly, choices = plain ? [] : options(props, pConn), value = String(props.value ?? '');
  const none = useStaysEmpty(!plain && !choices.length && !!value); // before every return: a field can turn read-only while it is open
  if (library === 'pega') return <PegaDropdown {...(props as any)} />;
  if (plain) return readOnlyView(props, props.value);
  const id = props.testId || `sc-${props.label}`;
  return <Shell lib={library} id={id} label={props.label} required={props.required} message={props.validatemessage} warning={fieldWarningOf(props)} hideLabel={props.hideLabel}>
    <select id={id} className='sc-input sc-select' style={style} value={value} required={props.required} disabled={props.disabled} onChange={event => commit(event.target.value)}>
      <option value=''>{props.placeholder || 'Select an option'}</option>
      {/* The case keeps its value while its choices load again, or when they no longer hold it: an empty box would say otherwise. */}
      {value && !choices.some(option => String(option.key) === value) && <option value={value} disabled>{choices.length || none ? `${value} (not available)` : value}</option>}
      {choices.map(option => <option key={option.key} value={option.key}>{option.value}</option>)}
    </select>
  </Shell>;
}

export function RadioButtons(props: Props) {
  const { library, commit, pConn } = useField(props);
  if (library === 'pega') return <PegaRadioButtons {...(props as any)} />;
  if (props.displayMode || props.readOnly) return readOnlyView(props, props.value);
  const name = props.testId || `sc-${props.label}`;
  return <fieldset className='sc-field sc-fieldset'><legend className='sc-label'>{props.label}{props.required && <span className='sc-required'> *</span>}</legend>
    {options(props, pConn).map(option => <label key={option.key} className='sc-check'><input type='radio' className='sc-radio' name={name} value={option.key} checked={props.value === option.key} onChange={() => commit(option.key)} />{option.value}</label>)}
    {props.validatemessage && <p className='sc-message' role='alert'>{props.validatemessage}</p>}
    {fieldWarningOf(props) && <p className='sc-warning' role='status'><span aria-hidden='true'>⚠ </span>{fieldWarningOf(props)}</p>}
  </fieldset>;
}

export function Checkbox(props: Props) {
  const { library, commit } = useField(props);
  if (library === 'pega') return <PegaCheckbox {...(props as any)} />;
  // A review (display mode) shows label and Yes/No; Pega puts a checkbox's text in its caption, so that is the label when
  // no label is set. A read-only checkbox on a form stays a ticked or empty box with its caption, as the Work Portal
  // draws it (live 26.1.1 2026-12-11, Motor Claims "Approval threshold exceeded": a bare "Yes" here before).
  if (props.displayMode) return readOnlyView({ ...props, label: props.label || props.caption }, props.value ? props.trueLabel ?? 'Yes' : props.falseLabel ?? 'No');
  const id = props.testId || `sc-${props.caption}`;
  if (props.readOnly) return <label htmlFor={id} className='sc-check sc-check-readonly'>
    <input id={id} type='checkbox' className='sc-checkbox' checked={!!props.value} readOnly disabled aria-readonly='true' />
    {props.caption || props.label}
  </label>;
  return <label htmlFor={id} className='sc-check'>
    <input id={id} type='checkbox' className='sc-checkbox' checked={!!props.value} disabled={props.disabled} onChange={event => commit(event.target.checked)} />
    {props.caption || props.label}{props.required && <span className='sc-required'> *</span>}
  </label>;
}

/** Number, e-mail and URL fields in the design's library look (D10, 2026-12-09: Pega's Integer fields were drawn with the
 *  SDK's Material field while text fields used the library's, so one form mixed two looks). Like Pega's own SDK
 *  fields, they commit on blur (Integer.js / Decimal.js). A number is read in the operator's way of writing ("1.234,50",
 *  number-locale.ts) and goes to Pega as 1234.50. Read-only views
 *  are drawn in the library's read-only box with Pega's formatting (live 2026-12-11). */
function typedField(Pega: (props: any) => any, kind: 'integer' | 'decimal' | 'email' | 'url', shape?: 'integer' | 'decimal' | 'currency' | 'percentage') {
  return function StudioTypedField(props: Props) {
    const { library, style, commit } = useField(props);
    const numeric = kind === 'integer' || kind === 'decimal';
    // An amount too: someone in London who types 1,234 in a euro field means one thousand, whatever the currency's own country writes.
    const shown = numeric ? typedNumber(props.value) : props.value === undefined || props.value === null ? '' : String(props.value);
    const [local, setLocal] = useLocal(shown);
    if (library === 'pega' || props.displayMode) return <Pega {...(props as any)} />;
    // Read-only on a form: the library's read-only box with Pega's formatting ($1,234.00, 12.50%).
    if (props.readOnly) return readOnlyView(props, shape ? formattedNumber(props.value, shape, props.currencyISOCode) : props.value);
    const id = props.testId || `sc-${props.label}`;
    // A currency field keeps its sign in front of the amount, as Pega's Currency field does.
    const sign = shape === 'currency' ? getCurrencyCharacters(props.currencyISOCode || 'USD')?.theCurrencySymbol : '';
    const clean = (text: string) => numeric ? typingNumber(text, local) : text;
    const leave = () => {
      if (!numeric) { commit(local); return; }
      // Only looked at: the value goes back exactly as it came.
      if (local === shown) { commit(props.value === undefined || props.value === null ? '' : String(props.value)); return; }
      const stored = storedNumber(local);
      setLocal(typedNumber(stored));
      commit(stored);
    };
    // Pega refuses these with a technical message, or not before Submit: say it at the field.
    const held = String(props.value ?? '').trim();
    const message = props.validatemessage || (numeric && held && local === shown && !props.disabled ? !/^-?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(held) ? 'Enter a number.' : kind === 'integer' && !Number.isInteger(Number(held)) ? 'Enter a whole number.' : undefined : undefined);
    return <Shell lib={library} id={id} label={props.label} required={props.required} message={message} warning={fieldWarningOf(props)} hideLabel={props.hideLabel}>
      {sign ? <span className='sc-affix'><span className='sc-affix-sign' aria-hidden='true'>{sign}</span><input id={id} className='sc-input' style={style} value={local} placeholder={props.placeholder ?? ''} required={props.required} disabled={props.disabled}
        type='text' inputMode='decimal' aria-invalid={!!message} aria-describedby={fieldWarningOf(props) ? `${id}-warning` : undefined}
        onChange={event => setLocal(clean(event.target.value))} onBlur={leave} /></span> :
      <input id={id} className='sc-input' style={style} value={local} placeholder={props.placeholder ?? ''} required={props.required} disabled={props.disabled}
        type={kind === 'email' ? 'email' : kind === 'url' ? 'url' : 'text'} inputMode={kind === 'integer' ? 'numeric' : kind === 'decimal' ? 'decimal' : undefined}
        aria-invalid={!!message} aria-describedby={fieldWarningOf(props) ? `${id}-warning` : undefined}
        onChange={event => setLocal(clean(event.target.value))} onBlur={leave} />}
    </Shell>;
  };
}
export const IntegerField = typedField(PegaInteger, 'integer', 'integer');
export const DecimalField = typedField(PegaDecimal, 'decimal', 'decimal');
export const CurrencyField = typedField(PegaCurrency, 'decimal', 'currency');
export const PercentageField = typedField(PegaPercentage, 'decimal', 'percentage');
export const EmailField = typedField(PegaEmail, 'email');
export const URLField = typedField(PegaURL, 'url');
