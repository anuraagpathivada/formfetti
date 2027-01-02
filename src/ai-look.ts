// "Looks AI-made" checks: the tells of generated, template-looking screens that a studio design can carry — emoji in
// labels, shouty or hyped copy, purple-to-blue gradients, glows, glass and mesh everywhere, entrances from every
// direction, spacing off the grid. Adapted from unslop by Damir Sokolovsky (https://github.com/heydamir/unslop),
// CC BY 4.0: its "signs of slop", narrowed to what a studio design can contain. Pure helpers; guidelines.ts runs them.

/** Credit and the full list behind these checks (CC BY 4.0 asks for both). */
export const UNSLOP_DOCS = 'https://github.com/heydamir/unslop';
export const UNSLOP_CREDIT = 'Based on unslop by Damir Sokolovsky (github.com/heydamir/unslop, CC BY 4.0).';

const EMOJI = /\p{Extended_Pictographic}/u;
// eslint-disable-next-line no-misleading-character-class -- the class lists the emoji parts one by one on purpose
const EMOJI_ALL = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{1F3FB}-\u{1F3FF}]/gu;
/** Text has an emoji (pictographs only: digits, # and * are not counted). */
export const hasEmoji = (text: string) => EMOJI.test(text);
/** Text without its emoji, spaces tidied. */
export const withoutEmoji = (text: string) => text.replace(EMOJI_ALL, '').replace(/\s{2,}/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim();

/** Words that say nothing about what a product does. */
const HYPE = /\b(supercharge[ds]?|seamless(ly)?|unlock(s|ed)?|magic(al|ally)?|revolutioni[sz]e[ds]?|revolutionary|game[- ]chang(er|ing)|next[- ]level|cutting[- ]edge|effortless(ly)?|blazing(ly)?[- ]fast|ai[- ]powered|10x)\b/i;
export const hypeWord = (text: string) => text.match(HYPE)?.[0] ?? '';

/** A greeting used as a headline ("Welcome back, Sam! 👋"). */
export const isGreeting = (text: string) => /^(welcome( back)?|hi|hello|hey|good (morning|afternoon|evening))\b/i.test(text.trim());

/** Exclamation marks in interface text, and the text without them. */
export const hasExclamation = (text: string) => /!/.test(text);
export const withoutExclamation = (text: string) => text.replace(/\s*!+/g, '').replace(/\s{2,}/g, ' ').trim();

/** One short phrase ending in a period ("Save changes.") — not "…", not several sentences. */
export const hasTrailingPeriod = (text: string) => {
  const value = text.trim();
  return value.length > 0 && value.length <= 80 && /[^.]\.$/.test(value) && !/[.!?]\s/.test(value.slice(0, -1));
};

/** A badge that reads as a marketing sticker. */
export const isStickerBadge = (text: string) => /^(pro|new|beta|hot|premium|ai)\b/i.test(withoutEmoji(text)) || /[✨🚀🔥]/u.test(text);

/** Hue (0–360) and saturation (0–1) of a hex colour; null when it is not one. */
export function hueOf(hex: string): { hue: number; saturation: number; lightness: number } | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const value = parseInt(match[1], 16);
  const [r, g, b] = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map(channel => channel / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), lightness = (max + min) / 2, delta = max - min;
  if (delta === 0) return { hue: 0, saturation: 0, lightness };
  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  const hue = max === r ? 60 * (((g - b) / delta) % 6) : max === g ? 60 * ((b - r) / delta + 2) : 60 * ((r - g) / delta + 4);
  return { hue: (hue + 360) % 360, saturation, lightness };
}

/**
 * How a gradient between two colours reads: 'neutral' (a tone shift inside one hue, which is fine), 'hue' (one hue to
 * another) or 'violet' (one hue to another through purple/violet/magenta, the most common generated look).
 */
export function gradientKind(from: string, to: string): 'neutral' | 'hue' | 'violet' {
  const a = hueOf(from), b = hueOf(to);
  if (!a || !b) return 'neutral';
  const coloured = (c: { saturation: number; lightness: number }) => c.saturation >= 0.3 && c.lightness > 0.08 && c.lightness < 0.95;
  if (!coloured(a) || !coloured(b)) return 'neutral';
  const apart = Math.min(Math.abs(a.hue - b.hue), 360 - Math.abs(a.hue - b.hue));
  if (apart < 30) return 'neutral';
  const violet = (hue: number) => hue >= 250 && hue <= 330;
  return violet(a.hue) || violet(b.hue) ? 'violet' : 'hue';
}
