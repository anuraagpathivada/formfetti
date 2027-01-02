// Whether a field's Pega property is one the connected application already has. A field with no property of its own
// binds to a name made from its label ("Meal category" → MealCategory, see propertyName), so naming a field the way the
// application names its properties binds it with no typing; the note under the property box says which happened.
import { createNode, propertyName } from './studio.ts';
import type { StudioNode } from './studio.ts';

export interface KnownProperty { id: string; label: string; options?: string[] }

/** The application's property this field binds to (exact name, or the same name ignoring case), else undefined. */
export function catalogMatch(properties: KnownProperty[], node: StudioNode): KnownProperty | undefined {
  const name = propertyName(node);
  return properties.find(item => item.id === name) ?? properties.find(item => item.id.toLowerCase() === name.toLowerCase());
}

/** One line for under the property box. */
export function propertyMatchText(properties: KnownProperty[], node: StudioNode): string {
  const match = catalogMatch(properties, node);
  const name = propertyName(node);
  if (match && match.id !== name) return `Pega calls it .${match.id}: pick it in the box to bind exactly.`;
  if (match) return node.property ? `✓ Pega property .${match.id}${match.label ? ` (${match.label})` : ''}` : `✓ Matches Pega's .${match.id} from the label: bound, nothing to type.`;
  const page = name.includes('.') ? name.slice(0, name.indexOf('.')).toLowerCase() : '';
  if (page && properties.some(item => item.id.toLowerCase().startsWith(`${page}.`) || item.id.toLowerCase() === page)) return `Inside the page .${name.slice(0, name.indexOf('.'))}: Pega does not list every property inside pages, so the studio cannot confirm .${name}. Check the name in App Studio (Data model).`;
  return `New property .${name}: not in the application yet. Set up in Pega can create it.`;
}

const choiceKinds = new Set(['select', 'radio', 'togglegroup', 'tags', 'multiselect', 'checkboxgroup']);
/** Typing a label that names one of Pega's properties binds the field; for a choice field still showing the sample
 *  choices, Pega's own choices (its picklist) come along, as when the property is picked in the box. */
export function choicesFromLabel(properties: KnownProperty[], node: StudioNode, text: string): Partial<StudioNode> {
  if (node.property.trim() || !choiceKinds.has(node.kind)) return {};
  const match = catalogMatch(properties, { ...node, text });
  const sample = createNode(node.kind).detail;
  return match?.options?.length && (node.detail === sample || !node.detail.trim()) ? { detail: match.options.join('\n') } : {};
}
