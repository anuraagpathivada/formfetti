// The right-hand pane's Basics section opens with the three settings a part is mostly about (UX round 2026-12-05,
// "first three" per kind, in Pega's words: Field label, Required, Helper text, Options), the rest follows below.
import { fieldKinds, isContainer } from './studio.ts';
import type { Kind, StudioNode } from './studio.ts';
import { detailLabels, textLabels } from './inspector-labels.ts';

export type FirstSetting = 'text' | 'detail' | 'required' | 'helper' | 'name' | 'gap' | 'padding' | 'tone' | 'saves' | 'level';
export interface FirstItem { id: FirstSetting; label: string; multiline?: boolean }

const NO_TEXT: ReadonlySet<Kind> = new Set(['region', 'spacer', 'divider']);

export function firstThree(node: Pick<StudioNode, 'kind'>, toneKinds: ReadonlySet<Kind>): FirstItem[] {
  const { kind } = node;
  const detail = detailLabels[kind];
  const text: FirstItem = { id: 'text', label: textLabels[kind] ?? 'Content', multiline: kind === 'text' };
  // A field is about its label, where it saves and whether it is required; options follow below.
  if (fieldKinds.has(kind)) return [text, { id: 'saves', label: 'Saves to' }, { id: 'required', label: 'Required' }];
  // A conversation is about what it says: its opening message and the assistant's name (Pega's words would be the same).
  if (kind === 'conversation') return [{ id: 'text', label: 'Opening message', multiline: true }, { id: 'detail', label: 'Assistant name' }, { id: 'name', label: 'Name' }];
  if (isContainer(node as StudioNode)) return [{ id: 'name', label: 'Name' }, { id: 'gap', label: 'Gap' }, { id: 'padding', label: 'Padding' }];
  if (kind === 'heading') return [text, { id: 'level', label: 'Level' }, { id: 'name', label: 'Name' }];
  const items: FirstItem[] = [];
  if (!NO_TEXT.has(kind)) items.push(text);
  if (detail && kind !== 'image') items.push({ id: 'detail', label: detail[0], multiline: !!detail[1] });
  if (toneKinds.has(kind)) items.push({ id: 'tone', label: 'Semantic tone' });
  if (items.length < 3) items.unshift({ id: 'name', label: 'Name' });
  return items.slice(0, 3);
}
