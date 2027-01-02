// A background picture on a card or a group (Look → Background picture), and what keeps the text on it readable. Nobody
// knows what is in a picture, so the worst case decides: a white or a black spot right behind the words. Darkened enough,
// white text passes WCAG AA on every picture; dark text never does.
import { contrastRatio } from './editing.ts';
import { findNode, parentOf } from './studio-model.ts';
import type { StudioNode } from './studio-model.ts';
import { backgroundUrl } from './rich.ts';

export const pictureKinds: ReadonlySet<string> = new Set(['card', 'row', 'column', 'free']);
/** Parts that take the colour chosen for them in every place they are drawn: the ones a picture is made for. */
const textKinds: ReadonlySet<string> = new Set(['heading', 'text']);
/** Parts that hold nothing to read, or bring a surface of their own. */
const quietKinds: ReadonlySet<string> = new Set(['row', 'column', 'free', 'spacer', 'divider', 'image', 'video', 'icon', 'alert']);
const hollow: ReadonlySet<string> = new Set(['outline', 'ghost', 'link']);
const hasSurface = (node: StudioNode) => quietKinds.has(node.kind) || (node.kind === 'button' || node.kind === 'badge') && !hollow.has(node.variant || (node.kind === 'button' && node.tone === 'neutral' ? 'outline' : ''));
export const PICTURE_SHADES = [0, 40, 60, 80] as const;
export const READABLE_SHADE = 60;
const ON_PICTURE = '#ffffff';

/** A card, or a part with a colour of its own, covers the picture. */
const covers = (node: StudioNode) => node.kind === 'card' || !!(node.background || node.gradient || node.backgroundImage);
/** What lies straight on the picture of `holder`, without the parts inside something that covers it. */
export function onPicture(holder: StudioNode): StudioNode[] {
  return holder.children.flatMap(child => covers(child) ? [] : [child, ...onPicture(child)]);
}
export const textOnPicture = (holder: StudioNode) => onPicture(holder).filter(node => textKinds.has(node.kind));
/** What is hard to read straight on a picture, whatever its colour: fields, lists, charts… They belong on a plain card. */
export const looseOnPicture = (holder: StudioNode) => onPicture(holder).filter(node => !textKinds.has(node.kind) && !hasSurface(node));
/** The part whose picture is right behind this one, if any. */
export function pictureBehind(root: StudioNode, id: string): StudioNode | undefined {
  let node = findNode(root, id);
  if (node && (node.kind === 'button' || node.kind === 'badge') && hasSurface(node)) return undefined;
  while (node && !covers(node)) { node = parentOf(root, node.id); if (node?.backgroundImage) return node; }
  return undefined;
}
/** The lowest contrast this text can have on any picture darkened by `shade` %. */
export function contrastOnPicture(text: string, shade: number): number {
  const spot = Math.round(255 * (1 - shade / 100)).toString(16).padStart(2, '0');
  return Math.min(contrastRatio(text, '#000000') ?? 1, contrastRatio(text, `#${spot}${spot}${spot}`) ?? 1);
}
const paint = (node: StudioNode, ids: ReadonlySet<string>, colour: (node: StudioNode) => string): StudioNode => ({
  ...node, ...(ids.has(node.id) ? { color: colour(node) } : {}), children: node.children.map(child => paint(child, ids, colour)),
});
/** The part with this picture (in place of a gradient, which would hide it), darkened, and white text on it. Text that has a colour of its own keeps it unless `all`. */
export function withPicture(node: StudioNode, source: string, shade: number = node.backgroundShade ?? READABLE_SHADE, all = false): StudioNode {
  const ids = new Set(textOnPicture(node).map(item => item.id));
  return { ...paint(node, ids, item => all ? ON_PICTURE : item.color || ON_PICTURE), gradient: '', backgroundImage: backgroundUrl(source), backgroundShade: shade };
}
/** Without the picture; white text on it follows the theme again. */
export function withoutPicture(node: StudioNode): StudioNode {
  const ids = new Set(textOnPicture(node).map(item => item.id));
  const { backgroundImage: _picture, backgroundShade: _shade, ...rest } = paint(node, ids, item => item.color.toLowerCase() === ON_PICTURE && !node.background && !node.gradient ? '' : item.color);
  return rest as StudioNode;
}
