// A text box with Pega suggestions (case properties or data pages of the connected app) in a fixed-height list that
// scrolls and filters while typing. Replaces the browser's <datalist>, which showed every entry in one tall list.
// Free text stays allowed: any property or data page name can be typed, the list only suggests.
import { useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ChangeEvent, InputHTMLAttributes, KeyboardEvent, TextareaHTMLAttributes } from 'react';
import { dataPageHint, filterSuggestions, getCatalog, groupSuggestions, insertPlaceholder, placeholderAt, propertyHint, subscribeCatalog } from './pega-catalog';
import type { Suggestion } from './pega-catalog';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'list' | 'value' | 'onChange'> & {
  source: 'properties' | 'dataPages';
  value: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  /** Suggestion groups, in order (e.g. this case type, its recorded screens); what none holds comes last as "Other". */
  groups?: readonly { label: string; ids: ReadonlySet<string> }[];
};

export function CatalogInput({ source, value, onChange, onKeyDown, onBlur, onFocus, groups, ...rest }: Props) {
  const catalog = useSyncExternalStore(subscribeCatalog, getCatalog);
  const all = useMemo<Suggestion[]>(() => source === 'properties'
    ? catalog.properties.map(item => ({ value: item.id, hint: propertyHint(item) }))
    : catalog.dataPages.map(item => ({ value: item.id, hint: dataPageHint(item) })), [catalog, source]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  // With groups, the whole list is ordered by group before the cut, so this case type's properties are never cut off.
  const grouped = useMemo(() => groups?.some(group => group.ids.size) ? groupSuggestions(filterSuggestions(groupSuggestions(all, groups).map(entry => entry.item), value), groups) : null, [all, value, groups]);
  const shown = useMemo(() => grouped ? grouped.map(entry => entry.item) : filterSuggestions(all, value), [grouped, all, value]);
  const visible = open && shown.length > 0 && !(shown.length === 1 && shown[0].value === value);
  const groupLabel = (index: number) => grouped && (index === 0 || grouped[index - 1].group !== grouped[index].group) ? (groups?.[grouped[index].group]?.label ?? 'Other properties') : '';

  // Picking a suggestion goes through the caller's onChange, as typing does (callers read event.target.value).
  const pick = (picked: string) => {
    const element = input.current;
    onChange({ target: { ...(element ?? {}), value: picked }, currentTarget: { ...(element ?? {}), value: picked } } as unknown as ChangeEvent<HTMLInputElement>);
    setOpen(false);
    setActive(-1);
  };
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' && shown.length) { event.preventDefault(); setOpen(true); setActive(index => Math.min(shown.length - 1, index + 1)); }
    else if (event.key === 'ArrowUp' && visible) { event.preventDefault(); setActive(index => Math.max(0, index - 1)); }
    else if (event.key === 'Enter' && visible && active >= 0) { event.preventDefault(); pick(shown[active].value); }
    else if (event.key === 'Escape' && visible) { event.preventDefault(); event.stopPropagation(); setOpen(false); }
    onKeyDown?.(event);
  };
  return <span className="catalog-input">
    <input {...rest} ref={input} value={value} role="combobox" aria-autocomplete="list" aria-expanded={visible} aria-controls={listId}
      aria-activedescendant={visible && active >= 0 ? `${listId}-${active}` : undefined} autoComplete="off"
      onChange={event => { onChange(event); setOpen(true); setActive(-1); }}
      onFocus={event => { setOpen(true); onFocus?.(event); }}
      onBlur={event => { setOpen(false); onBlur?.(event); }}
      onKeyDown={keys} />
    {visible && <ul className="catalog-input-list" id={listId} role="listbox">
      {shown.map((item, index) => [groupLabel(index) && <li key={`group-${index}`} role="presentation" className="catalog-input-group" onMouseDown={event => event.preventDefault()}>{groupLabel(index)}</li>, <li key={item.value} id={`${listId}-${index}`} role="option" aria-selected={index === active}
        className={index === active ? 'is-active' : undefined}
        ref={index === active ? element => element?.scrollIntoView({ block: 'nearest' }) : undefined}
        // mousedown, not click: picking happens before the input's blur closes the list.
        onMouseDown={event => { event.preventDefault(); pick(item.value); }}>
        <span className="catalog-input-value">{item.value}</span>{item.hint && <span className="catalog-input-hint">{item.hint}</span>}
      </li>])}
    </ul>}
  </span>;
}

/** A text area where typing `{.` offers the app's properties; picking one writes `{.Property}` (shown live in Pega). */
export function PlaceholderTextarea({ value, onChange, onKeyDown, onBlur, ...rest }: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> & { value: string; onChange: (text: string) => void }) {
  const catalog = useSyncExternalStore(subscribeCatalog, getCatalog);
  const all = useMemo<Suggestion[]>(() => catalog.properties.map(item => ({ value: item.id, hint: propertyHint(item) })), [catalog]);
  const area = useRef<HTMLTextAreaElement>(null);
  const [caret, setCaret] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const [closed, setClosed] = useState(false);
  const listId = useId();
  const at = caret === null ? null : placeholderAt(value, caret);
  const shown = useMemo(() => (at ? filterSuggestions(all, at.typed) : []), [all, at?.typed, at?.start]);
  const visible = !!at && !closed && shown.length > 0;
  const track = () => { const element = area.current; if (element) setCaret(element.selectionStart === element.selectionEnd ? element.selectionStart : null); };
  const pick = (property: string) => {
    if (!at || caret === null) return;
    const next = insertPlaceholder(value, at.start, caret, property);
    onChange(next.text);
    setCaret(null);
    requestAnimationFrame(() => { const element = area.current; if (element) { element.focus(); element.setSelectionRange(next.caret, next.caret); } });
  };
  const keys = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (visible && event.key === 'ArrowDown') { event.preventDefault(); setActive(index => Math.min(shown.length - 1, index + 1)); return; }
    if (visible && event.key === 'ArrowUp') { event.preventDefault(); setActive(index => Math.max(0, index - 1)); return; }
    if (visible && (event.key === 'Enter' || event.key === 'Tab')) { event.preventDefault(); pick(shown[Math.min(active, shown.length - 1)].value); return; }
    if (visible && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setClosed(true); return; }
    onKeyDown?.(event);
  };
  return <span className="catalog-input">
    <textarea {...rest} ref={area} value={value} aria-autocomplete="list" aria-controls={visible ? listId : undefined}
      onChange={event => { onChange(event.target.value); setClosed(false); setActive(0); setCaret(event.target.selectionStart === event.target.selectionEnd ? event.target.selectionStart : null); }}
      onKeyUp={event => { if (!['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(event.key)) track(); }}
      onClick={track}
      onBlur={event => { setCaret(null); onBlur?.(event); }}
      onKeyDown={keys} />
    {visible && <ul className="catalog-input-list" id={listId} role="listbox" aria-label="Case properties">
      {shown.map((item, index) => <li key={item.value} role="option" aria-selected={index === active} className={index === active ? 'is-active' : undefined}
        ref={index === active ? element => element?.scrollIntoView({ block: 'nearest' }) : undefined}
        onMouseDown={event => { event.preventDefault(); pick(item.value); }}>
        <span className="catalog-input-value">{`{.${item.value}}`}</span>{item.hint && <span className="catalog-input-hint">{item.hint}</span>}
      </li>)}
    </ul>}
  </span>;
}
