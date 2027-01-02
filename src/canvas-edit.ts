// Placing parts between other parts on the canvas: the "+" between parts, dropping above or below a
// part, "Side by side" and "Own line" in the small toolbar beside the selection. Pure functions over the design tree.
import { findNode, insertNode, isContainer, parentOf, placeBeside, removeNode } from './studio.ts';
import type { StudioNode } from './studio.ts';

export type Side = 'left' | 'right' | 'top' | 'bottom';

const withChildren = (root: StudioNode, id: string, change: (children: StudioNode[]) => StudioNode[]): StudioNode =>
  root.id === id ? { ...root, children: change(root.children) } : { ...root, children: root.children.map(child => withChildren(child, id, change)) };

/** Puts a part (new, or already in the design) directly before or after another one, in that one's layout. */
export function placeNear(root: StudioNode, targetId: string, part: StudioNode, place: 'before' | 'after'): StudioNode {
  if (targetId === root.id) throw new Error('Drop beside a component, not the page.');
  if (part.id === targetId) return root;
  if (part.id === root.id) throw new Error('The page cannot be moved.');
  if (findNode(part, targetId)) throw new Error('A component cannot be moved inside itself.');
  const base = findNode(root, part.id) ? removeNode(root, part.id) : root;
  const parent = parentOf(base, targetId);
  if (!parent) throw new Error('The drop target no longer exists.');
  if (parent.kind === 'free') throw new Error('Parts on a free canvas are placed by dragging.');
  return withChildren(base, parent.id, children => {
    const at = children.findIndex(child => child.id === targetId) + (place === 'after' ? 1 : 0);
    return [...children.slice(0, at), part, ...children.slice(at)];
  });
}

/** Where a dragged part lands: above/below keeps the layout, left/right makes (or joins) columns. */
export const placeAt = (root: StudioNode, targetId: string, part: StudioNode, side: Side): StudioNode =>
  side === 'left' || side === 'right' ? placeBeside(root, targetId, part, side) : placeNear(root, targetId, part, side === 'top' ? 'before' : 'after');

/** What the toolbar's layout button does for this part: join the part above, leave its columns, or nothing. */
export function lineChoice(root: StudioNode, id: string): 'beside' | 'own-line' | null {
  const parent = parentOf(root, id);
  if (!parent || parent.kind === 'free') return null;
  // Columns inside columns or on a free canvas have no line of their own to give.
  if (parent.kind === 'row') { const outer = parentOf(root, parent.id); return outer && !['row', 'free'].includes(outer.kind) ? 'own-line' : null; }
  return parent.children.findIndex(child => child.id === id) > 0 ? 'beside' : null;
}

/** Puts a part next to the one above it: in two new columns, or as one more column when that one is a row already. */
export function sideBySide(root: StudioNode, id: string): StudioNode {
  const parent = parentOf(root, id), part = findNode(root, id);
  const above = parent?.children[parent.children.findIndex(child => child.id === id) - 1];
  if (!part || !above || lineChoice(root, id) !== 'beside') return root;
  if (above.kind !== 'row') return placeBeside(root, above.id, part, 'right');
  const last = above.children.at(-1);
  return last ? placeBeside(root, last.id, part, 'right') : insertNode(removeNode(root, id), above.id, part);
}

/** Takes a part out of its columns, onto a line of its own under them. Columns with one part left are dropped when the
 *  studio made them (named "Columns", nothing set on them), so the page does not fill with empty layouts. */
export function ownLine(root: StudioNode, id: string): StudioNode {
  const row = parentOf(root, id), part = findNode(root, id);
  if (!row || !part || lineChoice(root, id) !== 'own-line') return root;
  const placed = placeNear(root, row.id, part, 'after');
  const left = findNode(placed, row.id)!;
  const plain = left.name === 'Columns' && left.gap === 16 && !left.width && !left.height && !left.marginTop && !left.marginBottom && !left.rules && !left.background && !left.gradient && !left.padding;
  if (left.children.length === 1 && plain) return withChildren(placed, parentOf(placed, row.id)!.id, children => children.map(child => child.id === row.id ? left.children[0] : child));
  if (!left.children.length && plain) return removeNode(placed, row.id);
  const shrink = (node: StudioNode): StudioNode => node.id === row.id ? { ...node, columns: Math.max(1, Math.min(node.columns, node.children.length || 1)) } : { ...node, children: node.children.map(shrink) };
  return shrink(placed);
}

/** Can this part's text be typed on the page: it has text of its own, not a value from the case. */
export const typedOnPage = (node: StudioNode) => !isContainer(node) && !!node.text.trim() && !/\{[^}]*\.[^}]*\}/.test(node.text) && !['spacer', 'divider', 'region', 'custom'].includes(node.kind);
