// Review F7: a publish with your own components is generated on the server too. The studio sends, next to the files it
// built, the recipe it built them with (which export, its options, which parts); the online publisher reads the design
// stored with the item, builds the same component from that design with the same recipe, and publishes only when the
// two are identical file for file. So code written straight into the files (index.tsx) by a changed browser is
// refused: only what the studio itself generates from a saved design, with approved components, goes into Pega.
// Pure and DOM-free: the studio (src/PublishTemplate.tsx, src/DxExport.tsx) and server/publish-function.ts share it.
import { exportFormTemplate, parseDesign, templateKey } from './studio.ts';
import type { Design, TemplateOptions } from './studio.ts';
import { resolveTheme } from './themes.ts';
import { dxKey, exportDxComponent, exportDxTarget, withStandardFiles } from './pega-dx.ts';
import type { DxOptions, DxTarget } from './pega-dx.ts';
import { withLocalizations } from './pega-localizations.ts';

export type PublishRecipe =
  | { kind: 'form'; options: TemplateOptions }
  | { kind: 'target'; target: DxTarget; ids: string[]; options: DxOptions }
  | { kind: 'dx'; ids: string[]; options: DxOptions };

/** The component a recipe builds from a design: its key and files exactly as the studio sends them to Pega. */
export function recipeComponent(design: Design, recipe: PublishRecipe): { componentKey: string; files: Record<string, string> } {
  const colors = resolveTheme(design.theme);
  if (recipe.kind === 'form') {
    const componentKey = templateKey(recipe.options);
    return { componentKey, files: withLocalizations(withStandardFiles({ componentKey, files: exportFormTemplate(design, colors, recipe.options) }).files) };
  }
  const pkg = recipe.kind === 'target' ? exportDxTarget(recipe.target, design, colors, recipe.ids, recipe.options) : exportDxComponent(design, colors, recipe.ids, recipe.options);
  return { componentKey: dxKey(recipe.options), files: withLocalizations(pkg.files) };
}

/** The recipe of one component of a form-template publish (Publish to Pega's form, a flow's screen): the form template
 *  itself is rebuilt from the saved design with its options; its companions (bound components, Display-as Fields) carry
 *  no recipe, as in Publish to Pega. */
export function formRecipeOf(componentKey: string, form: { key: string; options: TemplateOptions }): PublishRecipe | undefined {
  return componentKey === form.key ? { kind: 'form', options: form.options } : undefined;
}

/** Why a publish cannot start: the ruleset and its version are both needed (Pega publishes into a ruleset version). */
export function publishSettingsProblem(settings: { rulesetName: string; rulesetVersion: string }): string {
  if (!settings.rulesetName.trim()) return 'Name the ruleset to publish into.';
  if (!settings.rulesetVersion.trim()) return 'Name the ruleset version to publish into (e.g. 01-01-01).';
  return '';
}

/** A recipe read from a request body, or null when it is not one (shape only; the export functions check the rest). */
export function parseRecipe(value: unknown): PublishRecipe | null {
  const raw = value as { kind?: unknown; options?: unknown; target?: unknown; ids?: unknown } | null;
  if (!raw || typeof raw !== 'object' || !raw.options || typeof raw.options !== 'object' || Array.isArray(raw.options)) return null;
  const ids = Array.isArray(raw.ids) && raw.ids.length <= 500 && raw.ids.every(id => typeof id === 'string' && id.length <= 100) ? raw.ids as string[] : null;
  if (raw.kind === 'form') return { kind: 'form', options: raw.options as TemplateOptions };
  if (raw.kind === 'dx' && ids) return { kind: 'dx', ids, options: raw.options as DxOptions };
  const targets: DxTarget[] = ['form', 'static-form', 'field', 'details', 'edit-widget', 'widget'];
  if (raw.kind === 'target' && ids && targets.includes(raw.target as DxTarget)) return { kind: 'target', target: raw.target as DxTarget, ids, options: raw.options as DxOptions };
  return null;
}

/** '' when the files the browser sent are exactly the ones the recipe builds from the stored design, else why not. */
export function sameAsGenerated(stored: unknown, recipe: PublishRecipe, sent: { componentKey: string; files: Record<string, unknown> }): string {
  let expected: { componentKey: string; files: Record<string, string> };
  try { expected = recipeComponent(parseDesign(stored), recipe); }
  catch (error) { return `the saved design could not be generated (${error instanceof Error ? error.message : String(error)})`; }
  if (expected.componentKey !== sent.componentKey) return `the component name differs (${sent.componentKey})`;
  const names = new Set([...Object.keys(expected.files), ...Object.keys(sent.files)]);
  for (const name of [...names].sort()) {
    if (!(name in expected.files)) return `${name} is not part of what the studio generates`;
    if (!(name in sent.files)) return `${name} is missing`;
    if (sent.files[name] !== expected.files[name]) return `${name} differs from what the studio generates from the saved design`;
  }
  return '';
}
