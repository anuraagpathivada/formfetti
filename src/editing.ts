/**
 * Pure editing helpers for the Studio canvas: multi-select operations, align/distribute,
 * nudging, clipboard, smart-guide snapping and colour contrast. No DOM or React here so
 * everything is unit-testable with `node --test`.
 */
import { cloneNode, createNode, findNode, flatten, isContainer, limits, parentOf, parseDesign, defaultTheme } from './studio.ts';
import type { StudioNode } from './studio.ts';

export interface Box { id: string; x: number; y: number; w: number; h: number }
export type AlignMode = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom';
export type Positions = Record<string, { x?: number; y?: number }>;

const clampX = (value: number) => Math.min(limits.x[1], Math.max(0, Math.round(value)));
const clampY = (value: number) => Math.min(limits.y[1], Math.max(0, Math.round(value)));

/** Removes ids that are the root, missing, or descendants of another id in the list (keeps order). */
export function topLevel(root: StudioNode, ids: readonly string[]): string[] {
  const set = new Set(ids.filter(id => id !== root.id));
  return ids.filter((id, index) => {
    if (id === root.id || ids.indexOf(id) !== index) return false;
    const node = findNode(root, id);
    if (!node) return false;
    for (let parent = parentOf(root, id); parent; parent = parentOf(root, parent.id)) if (set.has(parent.id)) return false;
    return true;
  });
}

/** The shared free-canvas parent when every id is a direct child of the same free canvas. */
export function sharedFreeParent(root: StudioNode, ids: readonly string[]): StudioNode | undefined {
  if (!ids.length) return undefined;
  const parent = parentOf(root, ids[0]);
  if (!parent || parent.kind !== 'free') return undefined;
  return ids.every(id => parent.children.some(child => child.id === id)) ? parent : undefined;
}

export function alignBoxes(boxes: Box[], mode: AlignMode): Positions {
  if (boxes.length < 2) return {};
  const left = Math.min(...boxes.map(box => box.x));
  const right = Math.max(...boxes.map(box => box.x + box.w));
  const top = Math.min(...boxes.map(box => box.y));
  const bottom = Math.max(...boxes.map(box => box.y + box.h));
  const out: Positions = {};
  for (const box of boxes) {
    if (mode === 'left') out[box.id] = { x: left };
    if (mode === 'right') out[box.id] = { x: right - box.w };
    if (mode === 'hcenter') out[box.id] = { x: (left + right) / 2 - box.w / 2 };
    if (mode === 'top') out[box.id] = { y: top };
    if (mode === 'bottom') out[box.id] = { y: bottom - box.h };
    if (mode === 'vcenter') out[box.id] = { y: (top + bottom) / 2 - box.h / 2 };
  }
  return out;
}

/** Equal gaps between neighbours along an axis; the first and last boxes stay put. Needs 3+ boxes. */
export function distributeBoxes(boxes: Box[], axis: 'x' | 'y'): Positions {
  if (boxes.length < 3) return {};
  const size = axis === 'x' ? 'w' : 'h';
  const sorted = [...boxes].sort((a, b) => a[axis] - b[axis]);
  const first = sorted[0], last = sorted[sorted.length - 1];
  const span = last[axis] + last[size] - first[axis];
  const gap = (span - sorted.reduce((sum, box) => sum + box[size], 0)) / (sorted.length - 1);
  const out: Positions = {};
  let cursor = first[axis] + first[size] + gap;
  for (const box of sorted.slice(1, -1)) {
    out[box.id] = { [axis]: cursor };
    cursor += box[size] + gap;
  }
  return out;
}

export function applyPositions(root: StudioNode, positions: Positions): StudioNode {
  const next = positions[root.id];
  const self = next ? { ...root, ...(next.x !== undefined ? { x: clampX(next.x) } : {}), ...(next.y !== undefined ? { y: clampY(next.y) } : {}) } : root;
  return { ...self, children: self.children.map(child => applyPositions(child, positions)) };
}

/** Moves free-canvas items by dx/dy px. Items outside a free canvas are ignored. */
export function nudge(root: StudioNode, ids: readonly string[], dx: number, dy: number): StudioNode {
  const positions: Positions = {};
  for (const id of topLevel(root, ids)) {
    if (parentOf(root, id)?.kind !== 'free') continue;
    const node = findNode(root, id)!;
    positions[id] = { x: node.x + dx, y: node.y + dy };
  }
  return applyPositions(root, positions);
}

export function removeMany(root: StudioNode, ids: readonly string[]): StudioNode {
  const set = new Set(topLevel(root, ids));
  const visit = (node: StudioNode): StudioNode => ({ ...node, children: node.children.filter(child => !set.has(child.id)).map(visit) });
  return visit(root);
}

/** Duplicates each top-level id right after the original; free-canvas copies are offset. */
export function duplicateMany(root: StudioNode, ids: readonly string[], offset = 16): { root: StudioNode; ids: string[] } {
  const chosen = new Set(topLevel(root, ids));
  const created: string[] = [];
  const visit = (node: StudioNode): StudioNode => ({
    ...node,
    children: node.children.flatMap(child => {
      const kept = visit(child);
      if (!chosen.has(child.id)) return [kept];
      const copy = cloneNode(child);
      copy.name = `${child.name} copy`.slice(0, 120);
      if (node.kind === 'free') { copy.x = clampX(child.x + offset); copy.y = clampY(child.y + offset); }
      created.push(copy.id);
      return [kept, copy];
    }),
  });
  return { root: visit(root), ids: created };
}

/** Inserts fresh copies of `nodes` into the container `targetId`. */
export function pasteInto(root: StudioNode, targetId: string, nodes: readonly StudioNode[], offset = 16): { root: StudioNode; ids: string[] } {
  const target = findNode(root, targetId);
  if (!target || !isContainer(target)) throw new Error('Select a layout to paste into.');
  const copies = nodes.map(node => {
    const copy = cloneNode(node);
    if (target.kind === 'free') { copy.x = clampX(node.x + offset); copy.y = clampY(node.y + offset); copy.w ||= isContainer(copy) ? 480 : 320; }
    return copy;
  });
  const visit = (node: StudioNode): StudioNode => node.id === targetId
    ? { ...node, children: [...node.children, ...copies] }
    : { ...node, children: node.children.map(visit) };
  return { root: visit(root), ids: copies.map(copy => copy.id) };
}

export const CLIPBOARD_FORMAT = 'constellation-studio/clipboard@1';
export function serializeClipboard(nodes: readonly StudioNode[]): string {
  return JSON.stringify({ format: CLIPBOARD_FORMAT, nodes });
}
/** Parses and validates clipboard JSON with the same rules as a design file. */
export function parseClipboard(text: string): StudioNode[] {
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new Error('The clipboard does not contain Studio components.'); }
  const data = value as { format?: unknown; nodes?: unknown };
  if (data?.format !== CLIPBOARD_FORMAT || !Array.isArray(data.nodes) || !data.nodes.length) throw new Error('The clipboard does not contain Studio components.');
  const holder = { ...createNode('column'), id: '__clipboard__', children: data.nodes as StudioNode[] };
  parseDesign({ schemaVersion: 1, name: 'Clipboard', description: '', theme: defaultTheme(), library: 'shadcn', root: holder });
  return holder.children;
}

export interface Guides { v: number[]; h: number[] }
/**
 * Snaps a moving box to the left/centre/right (and top/middle/bottom) edges of other boxes
 * when within `threshold` px. Returns the adjusted position and the guide lines to draw.
 */
export function snapToGuides(moving: Box, others: readonly Box[], threshold = 6): { x: number; y: number; guides: Guides; snappedX: boolean; snappedY: boolean } {
  const pick = (points: number[], targets: number[]) => {
    let best: { delta: number; line: number } | null = null;
    for (const point of points) for (const line of targets) {
      const delta = line - point;
      if (Math.abs(delta) <= threshold && (!best || Math.abs(delta) < Math.abs(best.delta))) best = { delta, line };
    }
    return best;
  };
  const xs = others.flatMap(box => [box.x, box.x + box.w / 2, box.x + box.w]);
  const ys = others.flatMap(box => [box.y, box.y + box.h / 2, box.y + box.h]);
  const bx = pick([moving.x, moving.x + moving.w / 2, moving.x + moving.w], xs);
  const by = pick([moving.y, moving.y + moving.h / 2, moving.y + moving.h], ys);
  const x = moving.x + (bx?.delta ?? 0), y = moving.y + (by?.delta ?? 0);
  const v = bx ? [...new Set([x, x + moving.w / 2, x + moving.w].filter(point => xs.some(line => Math.abs(line - point) < 0.5)))] : [];
  const h = by ? [...new Set([y, y + moving.h / 2, y + moving.h].filter(point => ys.some(line => Math.abs(line - point) < 0.5)))] : [];
  return { x, y, guides: { v, h }, snappedX: !!bx, snappedY: !!by };
}

function luminance(hex: string): number | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const full = match[1].length === 3 ? match[1].split('').map(c => c + c).join('') : match[1];
  const [r, g, b] = [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16) / 255)
    .map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG 2.x contrast ratio between two hex colours, or null when either is not a hex colour. */
export function contrastRatio(a: string, b: string): number | null {
  const la = luminance(a), lb = luminance(b);
  if (la === null || lb === null) return null;
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}
export const contrastGrade = (ratio: number) => ratio >= 7 ? 'AAA' : ratio >= 4.5 ? 'AA' : ratio >= 3 ? 'AA large' : 'Fail';

/** Every id in the subtree of the given ids (inclusive). */
export const subtreeIds = (root: StudioNode, ids: readonly string[]) => new Set(ids.flatMap(id => { const node = findNode(root, id); return node ? flatten(node).map(item => item.id) : []; }));

/** True when two boxes share more than `tolerance` px in both directions. */
export const overlaps = (a: Box, b: Box, tolerance = 2) =>
  Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > tolerance && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > tolerance;

/** Keeps a box inside a container of `width` px: x moves left (and w shrinks only if the box is wider than the container). */
export function fitInside(box: Box, width: number): { x: number; w?: number } {
  if (width <= 0) return { x: Math.max(0, box.x) };
  if (box.w > width) return { x: 0, w: Math.floor(width) };
  return { x: Math.max(0, Math.min(box.x, Math.floor(width - box.w))) };
}

/** Moves a box down (keeping x) until it overlaps none of `others`. */
export function findFreeSpot(box: Box, others: readonly Box[], gap = 16): { x: number; y: number } {
  let y = box.y;
  for (let guard = 0; guard <= others.length; guard++) {
    const hit = others.filter(other => other.id !== box.id && overlaps({ ...box, y }, other)).sort((a, b) => b.y + b.h - (a.y + a.h))[0];
    if (!hit) break;
    y = Math.round(hit.y + hit.h + gap);
  }
  return { x: box.x, y };
}
