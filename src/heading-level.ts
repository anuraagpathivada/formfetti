// Heading levels (the design standard). A heading says what it is (Page title, Section, Subsection); the tag follows
// from where the design lands. A heading made before levels existed has none and is drawn as it always was (h2).
import type { StudioNode } from './studio-model.ts';

export const headingLevels = ['page', 'section', 'subsection'] as const;
export type HeadingLevel = typeof headingLevels[number];
export const headingLevelLabel: Record<HeadingLevel, string> = { page: 'Page title', section: 'Section', subsection: 'Subsection' };
/** 'page': a page of its own. 'step': a screen inside the exported app's case page (the case is the h1). 'pega': a step
 *  form, dialog or widget in Pega, where Pega's own title above it is the h2. */
export type HeadingPlace = 'page' | 'step' | 'pega';
const ranks: Record<HeadingPlace, Record<HeadingLevel, 1 | 2 | 3 | 4>> = {
  page: { page: 1, section: 2, subsection: 3 },
  step: { page: 2, section: 2, subsection: 3 },
  pega: { page: 2, section: 3, subsection: 4 },
};
export const headingRank = (item: Pick<StudioNode, 'level'>, place: HeadingPlace): 1 | 2 | 3 | 4 => item.level ? ranks[place][item.level] : 2;
export const headingTag = (item: Pick<StudioNode, 'level'>, place: HeadingPlace) => `h${headingRank(item, place)}` as 'h1' | 'h2' | 'h3' | 'h4';
export const hasLevels = (nodes: readonly Pick<StudioNode, 'kind' | 'level'>[]) => nodes.some(node => node.kind === 'heading' && !!node.level);
