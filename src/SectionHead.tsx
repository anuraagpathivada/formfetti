// Collapsible section headings for the inspector and the side panels. The open/closed state is kept per title in this
// browser (a convenience only), so a section closed once stays closed for every component until it is opened again.
import { Children, useId, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { writeStoredJson } from './storage';

const KEY = 'constellation-studio.collapsed-sections';
function read(): Set<string> {
  try { const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return new Set(Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []); }
  catch { return new Set(); }
}
let collapsed = read();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function toggleSection(id: string, open?: boolean) {
  const next = new Set(collapsed);
  if (open ?? next.has(id)) next.delete(id); else next.add(id);
  collapsed = next;
  writeStoredJson(KEY, [...next]);
  listeners.forEach(listener => listener());
}
export const useSectionOpen = (id: string, closedByDefault = false) => useSyncExternalStore(subscribe, () => closedByDefault ? collapsed.has(`+${id}`) : !collapsed.has(id));

/** `<SectionHead>Title<span className="section-tag">…</span></SectionHead>`: the first child is the toggle's label,
 * the rest (tags, buttons) stays beside it. The section's other children hide while it is closed (CSS). */
export function SectionHead({ children, id }: { children: ReactNode; id?: string }) {
  const parts = Children.toArray(children);
  const [title, ...rest] = parts;
  const key = id ?? (typeof title === 'string' ? title : 'section');
  const open = useSectionOpen(key);
  return <h3 className="section-head">
    <button type="button" className="section-toggle" aria-expanded={open} onClick={() => toggleSection(key)}><ChevronRight size={12} className="section-chevron" aria-hidden="true" />{title}</button>
    {rest}
  </h3>;
}

/** An accordion group for long editors (Style): header with a one-line summary, body only while open. */
export function Group({ id, title, summary, children, closedByDefault = true }: { id: string; title: string; summary?: string; children: ReactNode; closedByDefault?: boolean }) {
  const open = useSectionOpen(id, closedByDefault);
  // "+id" marks a group that starts closed as open: present = open, so closing removes it.
  const toggle = () => closedByDefault ? toggleSection(`+${id}`, open) : toggleSection(id);
  return <div className={`accordion-group ${open ? 'open' : ''}`}>
    <button type="button" className="accordion-head" aria-expanded={open} onClick={toggle}>
      <ChevronRight size={12} className="section-chevron" aria-hidden="true" /><span className="accordion-title">{title}</span>{summary && !open && <span className="accordion-summary">{summary}</span>}
    </button>
    {open && <div className="accordion-body">{children}</div>}
  </div>;
}

/** Tabs at the top of a side panel (Carbon style: hairline, selected = bold + blue underline); arrows move between them. */
export function PanelTabs<T extends string>({ value, onChange, tabs, label, controls }: { controls?: string; value: T; onChange: (value: T) => void; tabs: readonly (readonly [T, string, number?])[]; label: string }) {
  const base = useId();
  return <div className="panel-tabs" role="tablist" aria-label={label}>
    {tabs.map(([id, text, count]) => <button key={id} id={`${base}-${id}`} aria-controls={value === id ? controls : undefined} role="tab" aria-selected={value === id} tabIndex={value === id ? 0 : -1} className={value === id ? 'active' : ''} onClick={() => onChange(id)}
      onKeyDown={event => { if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return; event.preventDefault(); const at = tabs.findIndex(([key]) => key === value); const next = tabs[(at + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length][0]; onChange(next); document.getElementById(`${base}-${next}`)?.focus(); }}>
      {text}{count !== undefined && <span className="tab-count">{count}</span>}
    </button>)}
  </div>;
}
