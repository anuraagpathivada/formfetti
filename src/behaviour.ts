// Behaviour switches : plain switches in the
// pane that map to Pega's documented runtime or to a Pega rule setting, never to raw API.
//  - "Reload when the case moves on" (data parts): DataSource.reloadOnCase, heard through Pega's case events
//    (src/runtime/StudioData.tsx useReload, CASE_MOVES).
//  - "When this field changes, refresh the form" (form fields): StudioNode.refreshForm, the name of an EXISTING data
//    transform. Set up writes it into the step's flow action as Pega's form refresh condition: pxFARefreshSettingsOfView
//    entries { pxObjClass: 'Embed-FARefreshSettingsOfView', pyPropertyName: '.Prop', pyDataTransform: 'Name',
//    pyDataTransformCallParams: {} } (Pega's authoring skill rules-rule-obj-flowaction/references/
//    constellation-assignment-preview, "pxFARefreshSettingsOfView shape": runs the data transform "On field value
//    change (while user is on form)").
//  - "Open a record": When clicked → record: (src/ClickTarget.tsx), already there; listed in the help.
// Pure module: imported by studio.ts, pega-setup.ts, guidelines.ts and tests.
import { csvRow } from './pega-authoring.ts';
import { fieldKinds, propertyName } from './studio.ts';
import type { Design, StudioNode } from './studio.ts';

/** A data transform's name as Pega takes it in the flow action's form refresh (letters, digits, _; starts with a letter). */
export const DATA_TRANSFORM_NAME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
/** The class of one form refresh entry (the skill's shape). */
export const REFRESH_ENTRY_CLASS = 'Embed-FARefreshSettingsOfView';

/** The design's form refreshes: a field (bound to a Pega property) and the data transform its change runs. */
export interface FormRefresh { nodeId: string; label: string; property: string; transform: string }
const flat = (node: StudioNode): StudioNode[] => [node, ...node.children.flatMap(flat)];
export function designFormRefreshes(design: Design): FormRefresh[] {
  return flat(design.root)
    .filter(node => fieldKinds.has(node.kind) && typeof node.refreshForm === 'string' && DATA_TRANSFORM_NAME.test(node.refreshForm))
    .map(node => ({ nodeId: node.id, label: (node.text || node.name || node.kind).replace(/\{\.[^}]*\}/g, '').trim().slice(0, 40), property: propertyName(node), transform: node.refreshForm! }));
}

/** One form refresh entry as read from the flow action (property with its dot, as Pega stores it). */
export interface RefreshEntry { property: string; transform: string }
/**
 * The flow action's form refresh entries, in order, from the authoring tool's get-rule (full) text. The tool writes a
 * list either as dash entries or, when its items are flat, as a table ("name[2]{a,b}:" then CSV rows); both are read
 * (as parseRuleText does). `readable` is false when the count in the header and the entries read differ: then nothing
 * may be merged into it (a positional patch would land on the wrong entry).
 */
export function refreshSettingsOf(ruleText: string): { entries: RefreshEntry[]; readable: boolean } {
  const lines = ruleText.split('\n');
  const start = lines.findIndex(line => /^pxFARefreshSettingsOfView(\[\d+\])?(\{[^}]*\})?:/.test(line));
  if (start < 0) return { entries: [], readable: true };
  const head = /^pxFARefreshSettingsOfView(?:\[(\d+)\])?(?:\{([^}]*)\})?:\s?(.*)$/.exec(lines[start])!;
  const count = head[1] === undefined ? undefined : Number(head[1]);
  if (head[3] && !head[3].trim().startsWith('[') && count === undefined) return { entries: [], readable: !head[3].trim() || head[3].trim() === '""' };
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) { if (/^\S/.test(line)) break; body.push(line); }
  const entries: RefreshEntry[] = [];
  if (head[2]) {
    const columns = head[2].split(',');
    for (const line of body) {
      if (!/^ {2}\S/.test(line)) continue;
      const cells = csvRow(line.slice(2));
      entries.push({ property: (cells[columns.indexOf('pyPropertyName')] ?? '').trim(), transform: (cells[columns.indexOf('pyDataTransform')] ?? '').trim() });
    }
  } else {
    let entry: RefreshEntry | null = null;
    for (const line of body) {
      const dash = /^ {2}- (.*)$/.exec(line);
      const own = dash ? dash[1] : /^ {4}(\S.*)$/.exec(line)?.[1];
      if (dash) { entry = { property: '', transform: '' }; entries.push(entry); }
      if (!entry || own === undefined) continue;
      const pair = /^(pyPropertyName|pyDataTransform):\s?(.*)$/.exec(own);
      if (!pair) continue;
      let value = pair[2].trim();
      if (value.startsWith('"')) { try { value = JSON.parse(value); } catch { /* as written */ } }
      if (pair[1] === 'pyPropertyName') entry.property = value; else entry.transform = value;
    }
  }
  return { entries, readable: count === undefined ? entries.length > 0 : entries.length === count };
}

const sameProperty = (a: string, b: string) => a.replace(/^\./, '').toLowerCase() === b.replace(/^\./, '').toLowerCase();
/**
 * The update that adds the design's form refreshes to a flow action, never dropping or changing an entry it did not
 * make. update-rule's default list mode is a positional patch ("elements are merged by index and omitted trailing base
 * elements are preserved"; map-to-map {} is a no-op): every existing entry is sent as {} (kept as it is, its call
 * parameters too) and the new ones go at the end. A field that already refreshes with the same data transform is left
 * alone; one that refreshes with a different data transform is a conflict for the person (not replaced: the studio
 * cannot tell who set it, and a positional patch would keep that entry's call parameters for the new transform).
 */
export function refreshSettingsUpdate(existing: RefreshEntry[], wanted: FormRefresh[]): {
  update: { pxFARefreshSettingsOfView: Record<string, unknown>[] } | null; added: FormRefresh[]; present: FormRefresh[]; conflicts: { wanted: FormRefresh; current: string }[];
} {
  const added: FormRefresh[] = [], present: FormRefresh[] = [], conflicts: { wanted: FormRefresh; current: string }[] = [];
  const seen = new Set<string>();
  for (const item of wanted) {
    const key = item.property.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const current = existing.find(entry => sameProperty(entry.property, item.property));
    if (!current) added.push(item);
    else if (current.transform.toLowerCase() === item.transform.toLowerCase()) present.push(item);
    else conflicts.push({ wanted: item, current: current.transform });
  }
  const update = added.length ? { pxFARefreshSettingsOfView: [
    ...existing.map(() => ({})),
    ...added.map(item => ({ pxObjClass: REFRESH_ENTRY_CLASS, pyPropertyName: `.${item.property}`, pyDataTransform: item.transform, pyDataTransformCallParams: {} })),
  ] } : null;
  return { update, added, present, conflicts };
}
