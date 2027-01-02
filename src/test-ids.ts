// Test IDs and Playwright locators for a design, following Pega's convention (forum item 9, 2026-12-04).
//
// Pega's fields carry data-testid "<Test ID>:<type>:" on the field, "…:<type>:label" and "…:<type>:control" inside, where
// the Test ID is the field's label unless one is configured, and the type depends on the control. Source: Pega's
// authoring skill rules-rule-test-application-businessaction/references/businessaction-ui-automation (its
// field-type-to-locator table), confirmed live on 26.1.1 (RC-22001, Enter Recipe Details: "Recipe title:input:",
// "Dietary category:select:", "Servings:number-input:", and a date and a checkbox with no label at all:
// ":date-input:", ":checkbox:"). Fields drawn by a studio template use the same types, with the property as the Test ID
// (unique per step, and stable when the label is translated).
import type { Design, StudioNode } from './studio.ts';
import { flatten, propertyName } from './studio.ts';
import { testIdType } from './field-types.ts';
import { templateDraws } from './pega-requirements.ts';
import { displayAsFieldKinds, embeddedFieldKinds, pegaFieldKinds } from './pega-fields.ts';

export type LocatorMode = 'pega' | 'editable';
export interface LocatorRow {
  nodeId: string;
  label: string;
  /** The data-testid of the field's control, or '' when Pega gives the field no unique one. */
  testId: string;
  /** Playwright code that finds the control. */
  locator: string;
  /** Why this field cannot be found by a unique test ID (a fallback locator is given). */
  note?: string;
}

const quote = (value: string) => `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const labelOf = (node: StudioNode) => (node.text || node.name || node.kind).trim();

/** One row per field of the design that the published step shows; Pega's fields in "Pega fields" mode, the template's
 * own fields otherwise. Display-only canvas snapshots have no fields. */
export function locatorRows(design: Design, mode: LocatorMode): LocatorRow[] {
  return flatten(design.root).filter(node => embeddedFieldKinds.has(node.kind)).map(node => {
    const label = labelOf(node);
    const type = testIdType(node);
    const pegas = mode === 'pega' && (pegaFieldKinds.has(node.kind) || displayAsFieldKinds.has(node.kind)) && !templateDraws(node);
    if (!pegas) {
      const testId = `${propertyName(node)}:${type}:control`;
      return { nodeId: node.id, label, testId, locator: `page.getByTestId(${quote(testId)})` };
    }
    // Pega's own field: the label is the Test ID unless one is set in the field's gear (Advanced → Test ID).
    if (node.kind === 'radio') return { nodeId: node.id, label, testId: label, locator: `page.locator(${quote(`fieldset[data-testid="${label.replace(/"/g, '\\"')}"]`)})` };
    if (node.kind === 'checkbox' || node.kind === 'switch') return {
      nodeId: node.id, label, testId: '', locator: `page.getByTestId(':checkbox:').filter({ hasText: ${quote(label)} }).locator('input[type="checkbox"]')`,
      note: "Pega gives a checkbox no label in its test ID (\":checkbox:\"): set a Test ID in the field's gear, or keep this text filter.",
    };
    if (node.kind === 'date') return {
      nodeId: node.id, label, testId: '', locator: `page.getByTestId(':date-input:').filter({ hasText: ${quote(label)} })`,
      note: "Pega gives a date no label in its test ID (\":date-input:\"): set a Test ID in the field's gear, or keep this text filter (Pega's own tests use commonUtils.Handle_Date).",
    };
    const testId = `${label}:${type}:control`;
    return { nodeId: node.id, label, testId, locator: `page.getByTestId(${quote(testId)})` };
  });
}

/** Test IDs used by more than one field of the step: Playwright's getByTestId then finds several elements. */
export function duplicateTestIds(rows: LocatorRow[]): string[] {
  const seen = new Map<string, number>();
  for (const row of rows) if (row.testId) seen.set(row.testId, (seen.get(row.testId) ?? 0) + 1);
  return [...seen].filter(([, count]) => count > 1).map(([testId]) => testId);
}

const identifier = (label: string, used: Set<string>) => {
  const base = label.replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map((word, index) => index ? word[0].toUpperCase() + word.slice(1) : word[0].toLowerCase() + word.slice(1)).join('').replace(/^[^A-Za-z_]+/, '') || 'field';
  let name = base;
  for (let count = 2; used.has(name); count++) name = `${base}${count}`;
  used.add(name);
  return name;
};

/** A TypeScript module of Playwright locators for the design's step (import it in a Playwright test). */
export function playwrightLocators(design: Design, mode: LocatorMode): string {
  const rows = locatorRows(design, mode);
  const used = new Set<string>();
  const duplicates = new Set(duplicateTestIds(rows));
  const lines = rows.map(row => {
    const notes = [row.note, duplicates.has(row.testId) ? `Two or more fields share the test ID ${row.testId}: give one a different ${mode === 'pega' ? 'label or Test ID' : 'property'}.` : ''].filter(Boolean);
    return `${notes.map(note => `  // ${note}\n`).join('')}  ${identifier(row.label, used)}: (page: Page) => ${row.locator},`;
  });
  return `// Playwright locators for "${design.name.replace(/\n/g, ' ')}" (${mode === 'pega' ? "published with Pega's fields" : 'fields drawn by the template'}).
// Made by Formfetti from Pega's test ID convention: data-testid "<Test ID>:<type>:control", where the Test ID is
// ${mode === 'pega' ? "the field's label in Pega (or the Test ID set in its gear). If Pega's label for a property differs from the design's, use Pega's." : "the field's property."}
// Pega's own step buttons: ':assignment-action-buttons:submit' and ':assignment-action-buttons:cancel' (in Pega's portal;
// the studio's runner uses Pega's React SDK buttons, which have none: find them there by their text).
import type { Page } from '@playwright/test';

export const fields = {
${lines.join('\n')}
};

export const submit = (page: Page) => page.getByTestId(':assignment-action-buttons:submit');
export const cancel = (page: Page) => page.getByTestId(':assignment-action-buttons:cancel');
`;
}
