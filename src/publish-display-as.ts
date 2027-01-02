// The Display as Field companions of a form published with Pega fields (moved from PublishTemplate.tsx so Case flows →
// Redesign publishes each screen exactly as the Publish sheet does).
import type { Design, TemplateOptions } from './studio.ts';
import { displayAsFieldNodes, displayAsPrint } from './pega-fields.ts';
import { companionSubtype, displayAsKey, displayAsOptions, exportDxComponent } from './pega-dx.ts';
import { getCatalog } from './pega-catalog.ts';

/** The Display as Field components of a template published with Pega fields (one per rating, slider, toggle group or
 * tags field with a property; not inside a conversation). */
export function displayAsComponents(design: Design, colors: Record<string, string>, templateKey: string, label: string, look?: TemplateOptions['look']) {
  return displayAsFieldNodes(design).map(node => {
    const property = getCatalog().properties.find(item => item.id === node.property);
    const fieldSubtype = companionSubtype(node, property);
    const pkg = exportDxComponent(design, colors, [node.id], { ...displayAsOptions(templateKey, label, node), ...(fieldSubtype ? { fieldSubtype } : {}), ...(look ? { look } : {}) });
    return { componentKey: pkg.componentKey, files: pkg.files };
  });
}


/** The settings of those components, by node id: Set up compares them with what Pega holds under the name. */
export function displayAsSettings(design: Design, templateKey: string, components: { componentKey: string; files: Record<string, string> }[]): Record<string, unknown> {
  return Object.fromEntries(displayAsFieldNodes(design).map(node => {
    const config = components.find(item => item.componentKey === displayAsKey(templateKey, node))?.files['config.json'];
    return [node.id, config ? (JSON.parse(config) as { properties?: unknown }).properties : undefined];
  }));
}
/** Two different fields with one title would publish one component over the other ('' = none). */
export function displayAsClash(design: Design): string {
  const seen = new Map<string, string>();
  for (const node of displayAsFieldNodes(design)) {
    const key = displayAsKey('A_B_C', node), form = displayAsPrint(node);
    if ((seen.get(key) ?? form) !== form) return `Two fields are both called “${node.text || node.name}”, so one would replace the other in Pega. Rename one first.`;
    seen.set(key, form);
  }
  return '';
}
