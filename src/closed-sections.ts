// Sections that start closed: which cards fold, and the look of the line (one stylesheet for the published template, the
// runner, the exported app and the studio's Preview). The behaviour is runtime/StudioFold.tsx. Pure module.
import { fieldKinds } from './studio-model.ts';
import type { Design, StudioNode } from './studio-model.ts';

/** A card that starts closed: its heading, and what the heading opens. Needs a heading as its first part (nothing to press
 *  without one). A Pega group is Pega's own, which always opens expanded; the one card of a screen is the whole form
 *  (pass the screen's root). */
export function foldOf(item: StudioNode, root?: StudioNode): { heading: StudioNode; rest: StudioNode[]; title: string } | null {
  if (item.kind !== 'card' || item.options?.startsClosed !== true || item.options?.pegaGroup === true || item.record || (root?.children.length === 1 && root.children[0].id === item.id)) return null;
  const [heading, ...rest] = item.children;
  return heading?.kind === 'heading' && rest.length ? { heading, rest, title: heading.text || item.name } : null;
}

/** More fields than this on one screen: the later sections of a new layout start closed (the same number as "Split into steps"). */
export const LONG_SCREEN = 24;
const within = (node: StudioNode): StudioNode[] => [node, ...node.children.flatMap(within)];
const isField = (node: StudioNode) => fieldKinds.has(node.kind);
/** The sections that can start closed on a long screen: cards with a heading and fields, not the first one, and none with a
 *  field people must fill in (those stay in sight). Empty when the screen is short or a section is closed already. */
export function laterSections(root: StudioNode): StudioNode[] {
  const nodes = within(root);
  if (nodes.filter(isField).length <= LONG_SCREEN || nodes.some(node => node.options?.startsClosed === true)) return [];
  const cards = nodes.filter(node => node.kind === 'card' && within(node).some(isField));
  const required = (node: StudioNode) => within(node).some(child => isField(child) && (child.required || !!child.rules?.required || !!child.rules?.pega?.required));
  return cards.slice(1).filter(card => !!foldOf({ ...card, options: { ...card.options, startsClosed: true } }) && !required(card));
}
export function closeLaterSections(design: Design): Design {
  const ids = new Set(laterSections(design.root).map(node => node.id));
  if (!ids.size) return design;
  const visit = (node: StudioNode): StudioNode => ({ ...node, ...(ids.has(node.id) ? { options: { ...node.options, startsClosed: true } } : {}), children: node.children.map(visit) });
  return { ...design, root: visit(design.root) };
}

/** Cards set to start closed that cannot: no heading first, a Pega group, or the only card of the screen. */
export const neverCloses = (root: StudioNode): StudioNode[] => within(root).filter(node => node.kind === 'card' && node.options?.startsClosed === true && !foldOf(node, root));

/** Colours follow the text (currentColor), so the line reads in light and dark and in every library. */
export const FOLD_CSS = `
.studio-fold { display: block; min-width: 0; }
.studio-fold-head { position: relative; display: flex; align-items: center; gap: 12px; min-height: 32px; }
.studio-fold-head > :first-child { flex: 1 1 auto; min-width: 0; margin: 0; }
.studio-fold-left { flex: none; font-size: 14px; font-weight: 500; opacity: 0.8; }
.studio-fold-toggle { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; margin: 0; padding: 0; border: 0; border-radius: 6px; background: transparent; color: inherit; cursor: pointer; }
.studio-fold-toggle::after { content: ''; position: absolute; inset: 0; border-radius: 6px; }
.studio-fold-toggle:focus-visible { outline: none; }
.studio-fold-toggle:focus-visible::after { outline: 2px solid currentColor; outline-offset: 4px; }
.studio-fold-toggle[aria-expanded='true'] > svg { transform: rotate(180deg); }
.studio-fold-body { display: flex; flex-direction: column; min-width: 0; margin-top: 16px; }
.studio-fold-body[hidden] { display: none; }
@media screen {
  .studio-native-card:has(> .studio-fold > .studio-fold-body[hidden]), .studio-view :has(> .studio-fold > .studio-fold-body[hidden]) { padding-top: 12px !important; padding-bottom: 12px !important; }
  .cp-stack:has(> .studio-fold > .studio-fold-body[hidden]) { padding-top: 0 !important; padding-bottom: 0 !important; }
}
@media print { .studio-fold-body[hidden] { display: flex; } .studio-fold-left, .studio-fold-toggle { display: none; } }
`;
