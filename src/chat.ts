// The Conversation component (a form asked one question at a time): its fields as questions for the shared runtime
// (runtime/StudioChat.tsx), and the theme colours it is drawn with. Pure, used by the canvas, every exporter and tests.
import { fieldKinds, propertyName } from './studio.ts';
import type { StudioNode } from './studio.ts';
import type { ChatColors, ChatField } from './runtime/StudioChat.tsx';
import { dateTypeOf, hidesTyping, inputTypeOf, isNumericInput } from './field-types.ts';
import { choicesOf } from './widgets.ts';
import { scaleOf } from './rich.ts';

const formatOf = (node: StudioNode): ChatField['format'] => {
  const input = inputTypeOf(node);
  if (input === 'email' || input === 'phone' || input === 'url') return input;
  const date = node.kind === 'date' ? dateTypeOf(node) : 'date';
  return date === 'datetime' || date === 'time' ? date : undefined;
};

/** Field kinds a conversation can ask (an upload area asks for attachments); others (tags, ranges) stay in a normal form. */
export const chatKinds = new Set(['input', 'textarea', 'select', 'radio', 'togglegroup', 'checkbox', 'switch', 'date', 'slider', 'rating', 'fileupload']);

const typeOf = (node: StudioNode): ChatField['type'] => node.kind === 'textarea' ? 'long'
  : node.kind === 'select' || node.kind === 'radio' || node.kind === 'togglegroup' ? 'choice'
  : node.kind === 'checkbox' || node.kind === 'switch' ? 'yesno'
  : node.kind === 'date' ? 'date'
  : node.kind === 'slider' ? 'number'
  : node.kind === 'rating' ? 'rating'
  : isNumericInput(node) ? 'number'
  : node.kind === 'fileupload' ? 'file' : 'text';

/** Every field inside the conversation, in reading order, that a conversation can ask. */
export function chatNodes(node: StudioNode): StudioNode[] {
  const all = (item: StudioNode): StudioNode[] => [item, ...item.children.flatMap(all)];
  return node.children.flatMap(all).filter(item => fieldKinds.has(item.kind));
}

/** A choice field's options: the labels shown, and the values saved when a line is "Label|value" (the same split as the
 *  other choice parts, widgets.ts choicesOf). */
function choiceOptions(item: StudioNode): Pick<ChatField, 'options' | 'values'> {
  if (!['select', 'radio', 'togglegroup'].includes(item.kind)) return { options: [] };
  const choices = choicesOf(item.detail);
  const options = choices.map(choice => choice.label);
  return choices.some(choice => choice.value !== choice.label) ? { options, values: choices.map(choice => choice.value) } : { options };
}

export function chatFields(node: StudioNode): ChatField[] {
  return chatNodes(node).filter(item => chatKinds.has(item.kind)).map(item => ({
    id: item.id, property: propertyName(item), label: item.text, type: typeOf(item), required: item.required,
    // Choice lists come from the field's lines; inputs keep their sample text out (Pega: never use placeholders).
    ...choiceOptions(item),
    ...(item.kind === 'slider' ? { min: scaleOf(item).min, max: scaleOf(item).max } : item.kind === 'rating' ? { max: Number(item.options?.max) || 5 } : {}),
    ...(formatOf(item) ? { format: formatOf(item) } : {}),
    ...(hidesTyping(item) ? { hidden: true as const } : {}),
    ...(item.helper ? { helper: item.helper } : {}),
  }));
}

/** The conversation's runtime settings (everything except values and the setter). */
export function chatSpec(node: StudioNode, colors: Record<string, string>, radius: number) {
  return {
    fields: chatFields(node), intro: node.text.trim(), assistant: node.detail.trim() || 'Assistant',
    summary: node.options?.summary !== false, avatar: node.options?.avatar !== false, radius, colors: chatColors(colors),
  };
}

export function chatColors(colors: Record<string, string>): ChatColors {
  return {
    primary: colors.primary, primaryForeground: colors['primary-foreground'], background: colors.background, foreground: colors.foreground,
    muted: colors.muted, mutedForeground: colors['muted-foreground'], border: colors.border, card: colors.card, destructive: colors.destructive,
  };
}
