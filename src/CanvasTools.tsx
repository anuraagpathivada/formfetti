import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { DragEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Asterisk, Columns2, Copy, GripVertical, Pencil, Plus, Rows2, Search, Trash2 } from 'lucide-react';
import { catalogue, fieldKinds, findNode, isContainer, parentOf } from './studio';
import type { Kind, StudioNode } from './studio';
import { SIMPLE_KINDS } from './PartPictures';
import { lineChoice, typedOnPage } from './canvas-edit';

/* Working on the page itself: a small toolbar beside the selected part, "+" between parts
   and typing a label where it stands. Everything here is drawn over the canvas inside its scroll area, never in the
   design, so exports and the design's own look are untouched. The right-hand pane keeps every setting. */

interface Spot { left: number; top: number; width: number; height: number }
interface Insert { targetId: string; place: 'before' | 'after' | 'right'; left: number; top: number; length: number; vertical: boolean }

const nodeElement = (stage: HTMLElement, id: string) => stage.querySelector<HTMLElement>(`.canvas-document [data-node-id="${CSS.escape(id)}"]`);
/** An element's place inside the scrolling stage, whatever the text size setting's zoom. */
function spotOf(stage: HTMLElement, element: Element): Spot {
  const outer = stage.getBoundingClientRect(), inner = element.getBoundingClientRect(), scale = outer.width / stage.offsetWidth || 1;
  return { left: (inner.left - outer.left) / scale + stage.scrollLeft, top: (inner.top - outer.top) / scale + stage.scrollTop, width: inner.width / scale, height: inner.height / scale };
}
/** The element that shows the part's own text, without the marks the canvas adds. */
function textElement(host: HTMLElement, text: string): HTMLElement | null {
  const wanted = text.replace(/\s+/g, ' ').trim();
  const found = [...host.querySelectorAll<HTMLElement>('*')].filter(element => element.closest('[data-node-id]') === host && !element.closest('.selection-label, .node-chips, .bound-chip, svg')
    && (element.textContent ?? '').replace(/\s+/g, ' ').replace(/\s*\*\s*$/, '').trim() === wanted && element.getClientRects().length > 0);
  return found.at(-1) ?? null;
}

export function CanvasTools({ stage, root, selected, many, locked, off, editing, drawn, setEditing, onText, onRequired, onLine, onDuplicate, onRemove, onMove, onInsert, onDragStart, onSettings, design, onLost }: {
  stage: HTMLElement | null; root: StudioNode; selected: StudioNode; many: boolean; locked: boolean;
  /** Preview, a design someone else is editing, or a resize under way: no tools at all. */
  off: boolean;
  editing: string; setEditing: (id: string) => void;
  /** Changes whenever the canvas is drawn at another size (zoom, artboard). */
  drawn: string;
  onText: (id: string, text: string) => void; onRequired: () => void; onLine: () => void; onDuplicate: () => void; onRemove: () => void; onMove: (by: -1 | 1) => void;
  onInsert: (kind: Kind, targetId: string, place: Insert['place']) => string | undefined;
  onDragStart: (event: DragEvent, id: string) => void; onSettings: () => void;
  /** The open design: text being typed belongs to it and is never written into another one (a copy has the same part ids). */
  design: string; onLost: (text: string) => void;
}) {
  const [spot, setSpot] = useState<Spot | null>(null);
  const openedIn = useRef(design);
  const [text, setText] = useState<(Spot & { font: string; color: string; align: string }) | null>(null);
  const [insert, setInsert] = useState<Insert | null>(null);
  const [menu, setMenu] = useState<Insert | null>(null);
  const [dragging, setDragging] = useState(false);
  // The drag may end anywhere, and the part (with its toolbar) may have been drawn again by then.
  useEffect(() => {
    if (!dragging) return;
    const end = () => setDragging(false);
    document.addEventListener('dragend', end, true); document.addEventListener('drop', end, true); document.addEventListener('pointermove', end, true);
    return () => { document.removeEventListener('dragend', end, true); document.removeEventListener('drop', end, true); document.removeEventListener('pointermove', end, true); };
  }, [dragging]);
  const focusPart = (id: string) => requestAnimationFrame(() => { if (stage && (!document.activeElement || document.activeElement === document.body)) nodeElement(stage, id)?.focus({ preventScroll: true }); });
  const bar = useRef<HTMLDivElement>(null);
  const [barSize, setBarSize] = useState({ width: 260, height: 34 });
  const shown = !off && !many && !locked && selected.id !== root.id;

  useLayoutEffect(() => {
    const host = stage && shown ? nodeElement(stage, selected.id) : null;
    if (!stage || !host) { setSpot(null); return; }
    const measure = () => { setSpot(spotOf(stage, host)); if (bar.current) setBarSize({ width: bar.current.offsetWidth, height: bar.current.offsetHeight }); };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host); observer.observe(stage);
    const sheet = host.closest('.canvas-document'); if (sheet) observer.observe(sheet);
    return () => observer.disconnect();
  }, [stage, shown, selected, root, drawn]);

  // Typing on the page: a field laid over the part's own text, in the same font and size.
  useLayoutEffect(() => {
    // The design changed under an open edit (another version, a colleague's): the edit ends, nothing is written.
    const moved = openedIn.current !== design; openedIn.current = design;
    if (moved && editing) { setText(null); setEditing(''); return; }
    const node = editing ? findNode(root, editing) : undefined;
    const host = stage && node && !off ? nodeElement(stage, node.id) : null;
    const element = host && node ? textElement(host, node.text) : null;
    if (!stage || !element) { setText(null); if (editing) { setEditing(''); if (host) onSettings(); } return; }
    const style = getComputedStyle(element), outer = stage.getBoundingClientRect(), scale = outer.width / stage.offsetWidth || 1;
    const shownScale = element.offsetWidth ? element.getBoundingClientRect().width / element.offsetWidth / scale : 1;
    setText({ ...spotOf(stage, element), font: `${style.fontStyle} ${style.fontWeight} ${parseFloat(style.fontSize) * shownScale}px / ${style.lineHeight === 'normal' ? 1.4 : parseFloat(style.lineHeight) * shownScale + 'px'} ${style.fontFamily}`, color: style.color, align: style.textAlign });
  // Opened once per edit: the design does not change under it until the text is saved.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, stage, design]);

  // "+" between parts: where the pointer is between two parts of a layout (or just at their edge).
  useEffect(() => {
    if (!stage || off) { setInsert(null); return; }
    let frame = 0;
    const move = (event: PointerEvent) => {
      const target = event.target as Element | null, { clientX: x, clientY: y } = event;
      if (event.buttons || target?.closest('.canvas-tools')) return;
      // The resize and spacing handles of the selected part win over the "+".
      if (target?.closest('.resize-handle, .spacing-handle')) { cancelAnimationFrame(frame); setInsert(null); return; }
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setInsert(event.pointerType === 'touch' ? null : gapAt(stage, root, target, x, y, selected.id)));
    };
    const leave = () => { cancelAnimationFrame(frame); setInsert(null); };
    stage.addEventListener('pointermove', move); stage.addEventListener('pointerleave', leave);
    return () => { cancelAnimationFrame(frame); stage.removeEventListener('pointermove', move); stage.removeEventListener('pointerleave', leave); };
  }, [stage, off, root, selected.id]);
  useEffect(() => { setInsert(null); setMenu(null); }, [root, off]);

  if (!stage || off) return null;
  const choice = lineChoice(root, selected.id);
  const free = parentOf(root, selected.id)?.kind === 'free';
  const label = catalogue.find(item => item.kind === selected.kind)?.label ?? 'part';
  // On the top edge of a tall part, where its own padding and the gap above meet, so it covers no text; above the name
  // tag of a small one; under it when there is no room above.
  const onEdge = !!spot && isContainer(selected) && spot.height >= 120 && spot.width >= barSize.width + 180;
  const above = spot ? onEdge ? spot.top - barSize.height / 2 : spot.top - 30 - barSize.height : 0;
  const barTop = spot ? (above >= 4 ? above : spot.top + spot.height + 14) : 0;
  // At the right end of the part: the text of what sits above it starts at the left.
  const barLeft = spot ? Math.max(4, Math.min(Math.max(spot.left - 4, spot.left + spot.width + 4 - barSize.width - (onEdge ? 88 : 0)), stage.scrollLeft + stage.clientWidth - barSize.width - 8)) : 0;
  const keys = (event: ReactKeyboardEvent) => {
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); event.stopPropagation(); onMove(event.key === 'ArrowUp' ? -1 : 1); }
  };
  const line = menu ?? insert;
  return <div className="canvas-tools">
    {shown && spot && !text && <div ref={bar} className={`part-bar ${dragging ? 'is-dragging' : ''}`} role="toolbar" aria-label={`${selected.name}: quick actions`} style={{ left: barLeft, top: barTop }} onClick={event => event.stopPropagation()} onKeyDown={event => { if (['Delete', 'Backspace'].includes(event.key) || event.key.startsWith('Arrow')) event.stopPropagation(); }}>
      {!free && <button type="button" className="part-grab" draggable title="Drag to move, or press the up and down arrow keys" aria-label={`Move ${selected.name}. Drag, or press the up and down arrow keys`} onKeyDown={keys}
        onDragStart={event => { onDragStart(event, selected.id); setTimeout(() => setDragging(true)); }} onDragEnd={() => setDragging(false)}><GripVertical size={14} /></button>}
      {typedOnPage(selected) && <button type="button" title="Edit the text on the page (or double-click it)" aria-label="Edit text" onClick={() => setEditing(selected.id)}><Pencil size={14} /></button>}
      {fieldKinds.has(selected.kind) && <button type="button" className="with-word" aria-pressed={!!selected.required} title={selected.required ? 'People must fill this in. Click to make it optional.' : 'Make people fill this in'} onClick={onRequired}><Asterisk size={13} />Required</button>}
      {choice && <button type="button" title={choice === 'beside' ? 'Put it beside the part above' : 'Take it out of its columns, onto its own line'} aria-label={choice === 'beside' ? 'Side by side with the part above' : 'Onto its own line'} onClick={onLine}>{choice === 'beside' ? <Columns2 size={14} /> : <Rows2 size={14} />}</button>}
      {!free && <button type="button" title="Add a part under this one" aria-label="Add a part under this one" aria-haspopup="dialog" onClick={() => setMenu({ targetId: selected.id, place: 'after', left: spot.left, top: spot.top + spot.height + 8, length: spot.width, vertical: false })}><Plus size={14} /></button>}
      <button type="button" title="Duplicate" aria-label={`Duplicate this ${label.toLowerCase()}`} onClick={onDuplicate}><Copy size={14} /></button>
      <button type="button" title="Remove" aria-label={`Remove this ${label.toLowerCase()}`} onClick={() => { const next = parentOf(root, selected.id)?.id; onRemove(); (document.activeElement as HTMLElement | null)?.blur(); if (next) focusPart(next); }}><Trash2 size={14} /></button>
    </div>}
    {line && !text && <div className={`insert-line ${line.vertical ? 'vertical' : ''} ${line.targetId === selected.id ? 'aside' : ''}`} style={line.vertical ? { left: line.left - 1, top: line.top, height: line.length } : { left: line.left, top: line.top - 1, width: line.length }}>
      {!menu && <button type="button" tabIndex={-1} aria-label="Add a part here" title="Add a part here" onClick={event => { event.stopPropagation(); setMenu(line); }}><Plus size={13} /></button>}
    </div>}
    {menu && <InsertMenu stage={stage} at={menu} close={() => { setMenu(null); setInsert(null); }} pick={kind => { const id = onInsert(kind, menu.targetId, menu.place); setMenu(null); setInsert(null); if (id) focusPart(id); }} />}
    {text && <TextField key={editing} spot={text} value={findNode(root, editing)?.text ?? ''} long={findNode(root, editing)?.kind === 'text' || !!findNode(root, editing)?.text.includes('\n')} lost={onLost}
      done={value => { const id = editing; setEditing(''); setText(null); if (value !== null) onText(id, value); focusPart(id); }} />}
  </div>;
}

function TextField({ spot, value, long, done, lost }: { spot: Spot & { font: string; color: string; align: string }; value: string; long: boolean; done: (value: string | null) => void; lost: (text: string) => void }) {
  const field = useRef<HTMLTextAreaElement>(null), finished = useRef(false);
  const [draft, setDraft] = useState(value);
  useEffect(() => { field.current?.focus(); field.current?.select(); }, []);
  // Taken away while typing (a colleague's lock, another version): say what was typed instead of dropping it silently.
  const typed = useRef(draft); typed.current = draft;
  const say = useRef(lost); say.current = lost;
  useEffect(() => { finished.current = false; return () => { const words = typed.current.trim(); setTimeout(() => { if (!finished.current && words && words !== value.trim()) say.current(words); }); }; }, [value]);
  useLayoutEffect(() => { const element = field.current; if (element) { element.style.height = '0'; element.style.height = `${element.scrollHeight}px`; } }, [draft]);
  // An emptied text keeps the old one: a part without words cannot be read out.
  const finish = (save: boolean) => { if (finished.current) return; finished.current = true; const next = draft.trim(); done(save && next && next !== value.trim() ? next : null); };
  return <textarea ref={field} className="page-text" rows={1} aria-label="Text on the page" value={draft}
    style={{ left: spot.left - 4, top: spot.top - 2, minWidth: Math.max(120, spot.width + 24), font: spot.font, color: spot.color, textAlign: spot.align as 'left' }}
    onChange={event => setDraft(long ? event.target.value : event.target.value.replace(/\n/g, ' '))} onBlur={() => finish(true)} onClick={event => event.stopPropagation()}
    onKeyDown={event => { event.stopPropagation(); if (event.nativeEvent.isComposing) return; if (event.key === 'Escape') finish(false); else if (event.key === 'Enter' && !(long && event.shiftKey)) { event.preventDefault(); finish(true); } }} />;
}

function InsertMenu({ stage, at, close, pick }: { stage: HTMLElement; at: Insert; close: () => void; pick: (kind: Kind) => void }) {
  const [query, setQuery] = useState('');
  const box = useRef<HTMLDivElement>(null), search = useRef<HTMLInputElement>(null);
  const back = useRef(document.activeElement as HTMLElement | null);
  const words = query.trim().toLowerCase();
  const items = catalogue.filter(item => item.kind !== 'custom' && !item.retired && (words ? `${item.label} ${item.description}`.toLowerCase().includes(words) : SIMPLE_KINDS.has(item.kind)))
    .sort((a, b) => Number(b.label.toLowerCase().startsWith(words)) - Number(a.label.toLowerCase().startsWith(words)));
  const quit = () => { close(); back.current?.focus?.(); };
  useEffect(() => { search.current?.focus({ preventScroll: true }); box.current?.scrollIntoView({ block: 'nearest' }); }, []);
  useEffect(() => {
    const outside = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) close(); };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  });
  const width = 240, middle = at.vertical ? at.left : at.left + at.length / 2;
  const left = Math.max(8, Math.min(middle - width / 2, stage.scrollLeft + stage.clientWidth - width - 12));
  const step = (event: ReactKeyboardEvent, by: number) => {
    event.preventDefault();
    const buttons = [...(box.current?.querySelectorAll<HTMLButtonElement>('li button') ?? [])], now = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (now + by < 0) search.current?.focus(); else buttons[Math.min(buttons.length - 1, now + by)]?.focus();
  };
  return <div ref={box} className="insert-menu" role="dialog" aria-label="Add a part here" style={{ left, top: (at.vertical ? at.top + at.length / 2 : at.top) + 14, width }} onClick={event => event.stopPropagation()} onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) close(); }}
    onKeyDown={event => { event.stopPropagation(); if (event.key === 'Escape') quit(); else if (event.key === 'ArrowDown') step(event, 1); else if (event.key === 'ArrowUp') step(event, -1); }}>
    <label className="insert-search"><Search size={13} aria-hidden="true" /><input ref={search} aria-label="Find a part" placeholder="Find a part" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && items[0]) { event.preventDefault(); pick(items[0].kind); } }} /></label>
    <ul>{items.map(item => <li key={item.kind}><button type="button" title={item.description} onClick={() => pick(item.kind)}>{item.label}</button></li>)}</ul>
    {!items.length && <p>No part with that name.</p>}
  </div>;
}

/** The gap between two parts under the pointer: in a column above/below, in columns between them. */
function gapAt(stage: HTMLElement, root: StudioNode, target: Element | null, x: number, y: number, selectedId: string): Insert | null {
  const id = target?.closest<HTMLElement>('.canvas-document [data-node-id]')?.dataset.nodeId;
  const node = id ? findNode(root, id) : undefined;
  if (!node) return null;
  const layout = isContainer(node) ? node : parentOf(root, node.id);
  if (!layout || layout.kind === 'free') return null;
  const parts = layout.children.flatMap(child => { const element = nodeElement(stage, child.id); return element ? [{ id: child.id, box: element.getBoundingClientRect(), spot: spotOf(stage, element) }] : []; });
  for (let index = 0; index < parts.length; index += 1) {
    const { box, spot, id: targetId } = parts[index], next = parts[index + 1];
    if (layout.kind === 'row') {
      if (!next || next.box.top > box.bottom || y < box.top || y > box.bottom || x < box.right - 4 || x > next.box.left + 4) continue;
      return { targetId, place: 'right', left: (spot.left + spot.width + next.spot.left) / 2, top: spot.top, length: Math.max(spot.height, next.spot.height), vertical: true };
    }
    if (x < box.left || x > box.right) continue;
    // The selected part's own resize handle sits in the middle of its lower edge.
    if (targetId === selectedId && Math.abs(x - (box.left + box.right) / 2) < 26 && y < box.bottom + 8) return null;
    if (index === 0 && y >= box.top - 14 && y <= box.top + 2) return { targetId, place: 'before', left: spot.left, top: spot.top - 7, length: spot.width, vertical: false };
    const end = next ? next.box.top + 3 : box.bottom + 14;
    if (y >= box.bottom - 3 && y <= end) return { targetId, place: 'after', left: spot.left, top: next ? (spot.top + spot.height + next.spot.top) / 2 : spot.top + spot.height + 7, length: spot.width, vertical: false };
  }
  return null;
}
