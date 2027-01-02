// Embedded pages in a step ("IncidentDetails.Location"): Pega keeps the page's fields in one form of its own, and a guarded
// redesign draws that form whole where the page's first field sits. This works out how: in the design's columns, and with
// one title, the design's heading or Pega's. Pure module, for the published template and the runner.
import { fieldKinds } from './studio-model.ts';
import { dynamicKinds } from './widgets.ts';
import type { StudioNode } from './studio-model.ts';

/** at: the property in whose place the form goes (the page's first plain field: a part with a frame of its own, a widget or a
 *  conversation, only when there is no other). columns: as the design lays the page's fields out. headed: the section has a heading, so Pega's own title is left out. */
export interface FormLook { at: string; columns: number; headed: boolean }
export interface EmbeddedForms {
  looks: Record<string, FormLook>;
  /** Heading node → the page's name, for a page spread over several sections: they become one, and "When and where" would
   *  stand above the whole form. */
  titles: Record<string, { page: string; title: string }>;
}
const WORDS: ReadonlySet<string> = new Set(['card', 'row', 'column', 'heading', 'text', 'divider', 'spacer']);
const pageName = (page: string) => (page.split('.').pop() ?? page).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/^./, char => char.toUpperCase()).replace(/ ([A-Z])(?=[a-z])/g, (_, char: string) => ` ${char.toLowerCase()}`);
const pageOf = (node: StudioNode) => { const property = (node.property ?? '').replace(/^\./, ''); return fieldKinds.has(node.kind) && property.includes('.') ? property.slice(0, property.lastIndexOf('.')) : ''; };

export function embeddedForms(root: StudioNode): EmbeddedForms {
  const pages = new Map<string, { at: string; plain: boolean; cards: StudioNode[]; columns: number }>();
  const visit = (node: StudioNode, card: StudioNode, columns: number) => {
    const page = pageOf(node);
    const plain = !dynamicKinds.has(node.kind) && node.kind !== 'conversation', known = pages.get(page);
    if (page && (!known || plain || !known.plain)) {
      const found = known && known.plain === plain ? known : { at: node.property.replace(/^\./, ''), plain, cards: [], columns: 1 };
      if (!found.cards.includes(card)) found.cards.push(card);
      pages.set(page, { ...found, columns: Math.max(found.columns, columns) });
    }
    node.children.forEach(child => visit(child, node.kind === 'card' ? node : card, node.kind === 'row' ? Math.min(3, Math.max(1, node.columns)) : columns));
  };
  visit(root, root, 1);
  const parts = (node: StudioNode): StudioNode[] => WORDS.has(node.kind) ? node.children.flatMap(parts) : [node];
  const out: EmbeddedForms = { looks: {}, titles: {} };
  for (const [page, { at, cards, columns }] of pages) {
    const heading = cards[0].children[0], headed = heading?.kind === 'heading' && parts(cards[0]).every(part => pageOf(part) === page);
    out.looks[page] = { at, columns, headed };
    if (headed && cards.length > 1) out.titles[heading.id] = { page, title: pageName(page) };
  }
  return out;
}
