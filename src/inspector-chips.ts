// The right-hand pane, stage 1 of the redesign (UX decision 2026-12-05, option C): under the part's name, what it is at a
// glance as chips — where it saves, whether it is required, when it is shown (and read-only when set) — each one a
// button to the tab that holds the setting. Pega's own words (Required, Read-only, When rule). Pure, tested.
import { fieldKinds, propertyName } from './studio.ts';
import type { StudioNode } from './studio.ts';
import { describeCondition } from './rules.ts';

export type ChipTab = 'properties' | 'interaction' | 'pega';
export interface InspectorChip {
  id: 'saves' | 'required' | 'shown' | 'readonly';
  label: string;
  /** The full sentence (tooltip and accessible name). */
  title: string;
  /** The tab that holds the setting. */
  tab: ChipTab;
  /** 'set': the part has this setting; 'none': the default (shown quieter). */
  state: 'set' | 'none';
}

const whenName = (value: string | undefined) => (value ?? '').replace(/^@W\s+/, '').trim();

/** The chips for a part. `_pegaPane` is kept for callers: a field's Saves to now always sits in Basics. */
export function inspectorChips(node: StudioNode, _pegaPane: boolean): InspectorChip[] {
  const chips: InspectorChip[] = [];
  const rules = node.rules;
  const field = fieldKinds.has(node.kind);
  if (field) {
    const property = node.property ? `.${propertyName(node)}` : '';
    chips.push(property
      // Basics holds a field's Saves to (src/basics-first.ts, 2026-12-22), so the chip opens Basics.
      ? { id: 'saves', label: property, title: `Saves to ${property}`, tab: 'properties', state: 'set' }
      : { id: 'saves', label: 'Not saved', title: 'Not bound to a Pega property yet: choose where it saves', tab: 'properties', state: 'none' });
    const requiredWhen = whenName(rules?.pega?.required);
    const requiredCondition = describeCondition(rules?.required);
    chips.push(requiredWhen
      ? { id: 'required', label: `Required: ${requiredWhen}`, title: `Required while the When rule ${requiredWhen} is true`, tab: 'interaction', state: 'set' }
      : requiredCondition
        ? { id: 'required', label: 'Required when…', title: `Required when ${requiredCondition}`, tab: 'interaction', state: 'set' }
        : node.required
          ? { id: 'required', label: 'Required', title: 'Required', tab: 'properties', state: 'set' }
          : { id: 'required', label: 'Optional', title: 'Not required', tab: 'properties', state: 'none' });
  }
  const shownWhen = whenName(rules?.pega?.visible);
  const shownCondition = describeCondition(rules?.visible);
  chips.push(shownWhen
    ? { id: 'shown', label: `Shown: ${shownWhen}`, title: `Shown while the When rule ${shownWhen} is true`, tab: 'interaction', state: 'set' }
    : shownCondition
      ? { id: 'shown', label: 'Shown when…', title: `Shown when ${shownCondition}`, tab: 'interaction', state: 'set' }
      : { id: 'shown', label: 'Always shown', title: 'Always shown', tab: 'interaction', state: 'none' });
  if (field) {
    const readOnlyWhen = whenName(rules?.pega?.readOnly);
    const readOnlyCondition = describeCondition(rules?.readOnly);
    if (readOnlyWhen) chips.push({ id: 'readonly', label: `Read-only: ${readOnlyWhen}`, title: `Read-only while the When rule ${readOnlyWhen} is true`, tab: 'interaction', state: 'set' });
    else if (readOnlyCondition) chips.push({ id: 'readonly', label: 'Read-only when…', title: `Read-only when ${readOnlyCondition}`, tab: 'interaction', state: 'set' });
  }
  return chips;
}

/** The "New panel" switch (stage by stage, testers compare old and new): remembered in this browser. */
export const NEW_PANEL_KEY = 'constellation-studio.new-panel';
