// App navigation's menu items as a list. Each item
// has a label and what it opens in the exported app's work area: My work, My cases, a new case of a case type, or a
// page you designed (a dashboard or a report from a data page). Stored as before, one "Label | target" line per item
// (rich.ts, runtime/StudioCase.tsx AppNav and portal-export.ts read that), so older designs keep working.
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';

import { formatMenuItems, parseMenuItems, targetLabel } from './menu-items';
import type { MenuChoices, MenuItem } from './menu-items';

export function MenuItemsEditor({ value, onChange, choices }: { value: string; onChange: (detail: string) => void; choices: MenuChoices }) {
  const items = parseMenuItems(value);
  const set = (next: MenuItem[]) => onChange(formatMenuItems(next));
  const update = (index: number, patch: Partial<MenuItem>) => set(items.map((item, at) => at === index ? { ...item, ...patch } : item));
  const move = (index: number, by: number) => { const next = [...items]; const [item] = next.splice(index, 1); next.splice(index + by, 0, item); set(next); };
  const options = [
    { value: 'work', label: 'My work' },
    { value: 'cases', label: 'My cases' },
    { value: 'queues', label: 'Work queues' },
    ...(choices.caseTypes.length ? choices.caseTypes.map(type => ({ value: `create:${type.id}`, label: `New ${type.name}` })) : [{ value: 'create', label: 'New case of the app\'s case type' }]),
    ...choices.pages.map(page => ({ value: `page:${page.id}`, label: `Page: ${page.name}` })),
  ];
  const addPage = choices.pages[0];
  return <div className="menu-items" role="group" aria-label="Menu items">
    <span className="field-label-text">Menu items</span>
    <ol className="menu-items-list">
      {items.map((item, index) => {
        const known = options.some(option => option.value === item.target);
        return <li key={index} className="menu-item-row">
          <input aria-label={`Menu item ${index + 1} label`} value={item.label} maxLength={60} onChange={event => update(index, { label: event.target.value })} />
          <select aria-label={`Menu item ${index + 1} opens`} value={item.target} onChange={event => {
            const target = event.target.value;
            // A label still named after what the item opened follows the new choice ("Claims report" → "Claims dashboard").
            const named = (value: string) => { const option = options.find(entry => entry.value === value)?.label ?? ''; return option.replace(/^Page: /, ''); };
            update(index, { target, ...(!item.label.trim() || item.label === named(item.target) ? { label: named(target) } : {}) });
          }}>
            {!known && <option value={item.target}>{targetLabel(item.target, choices)}</option>}
            {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <span className="menu-item-tools">
            <button type="button" aria-label={`Move ${item.label || 'item'} up`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={14} /></button>
            <button type="button" aria-label={`Move ${item.label || 'item'} down`} disabled={index === items.length - 1} onClick={() => move(index, 1)}><ArrowDown size={14} /></button>
            <button type="button" aria-label={`Remove ${item.label || 'item'}`} onClick={() => set(items.filter((_, at) => at !== index))}><Trash2 size={14} /></button>
          </span>
        </li>;
      })}
    </ol>
    <button type="button" className="button ghost small" onClick={() => set([...items, addPage ? { label: addPage.name, target: `page:${addPage.id}` } : { label: 'My work', target: 'work' }])}><Plus size={14} />Add a menu item</button>
    <span className="field-help">Each item opens its page in the work area of the exported app. A page item opens a page you designed (for example a dashboard, or a report reading a data page): make one in My designs and set its Used for to App page.</span>
  </div>;
}
