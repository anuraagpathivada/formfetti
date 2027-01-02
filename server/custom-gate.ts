// Online publishing of designs with your own components: the server reads the
// components from what it is about to bundle, never from what the browser says, and allows them only when every one is
// an approved version in the caller's space and the caller is its owner or a Publisher (public.can_publish,
// public.approved_markups), the space being the one of the design item the studio names (itemId; never the browser's
// teamId alone). This is a WORKFLOW control for teams, not a security boundary (review F7): a person can approve their
// own components in their personal space, and code written straight into index.tsx (below) cannot be told apart. What
// is a boundary: the bundler guards on the server, and the publish reaching only the person's own Pega sign-in.
import { REACT_CONTRACT, sanitizeMarkup } from '../src/custom-components.ts';
import { CUSTOM_COMPONENTS_TS } from '../src/runtime/studio-custom-source.ts';
//
// What this can and cannot prove: the server builds the files the browser generated, so it can only check that the
// parts the generator writes for your own components are exact: the shipped runtime (StudioCustom.ts) and contract
// (studio-component.ts) are byte-for-byte the studio's, React code lives only in Custom<id>.tsx files whose code is
// approved, nothing else uses the component contract, and template packages are approved. Code written straight into
// index.tsx looks like generated code and cannot be told apart without generating the template on the server; the
// bundler's guards (pega-runner/scripts/publish-guard.mjs) still keep any such code from running on the server, and it
// only reaches the Pega server of the person's own Pega sign-in (who could publish it with Pega's own tools anyway).

/** React components a FORM template ships (files Custom<hash>.tsx): their exact code. */
export const embeddedReact = (files: Record<string, unknown>) => Object.entries(files).filter(([name]) => /^Custom[0-9a-z]+\.tsx$/i.test(name)).map(([name, code]) => ({ name: name.replace(/\.tsx$/, ''), code: String(code) }));

/** The packages a FORM template embeds (its generated `const CUSTOM = {…};` line), or null if it has none. */
export function embeddedPackages(files: Record<string, unknown>): { markup: string; name: string }[] | null {
  const uses = Object.prototype.hasOwnProperty.call(files, 'StudioCustom.ts');
  const index = typeof files['index.tsx'] === 'string' ? files['index.tsx'] as string : '';
  const match = /\nconst CUSTOM: Record<string, CustomPackage> = (\{.*\});\n/.exec(index);
  if (!uses && !match) return null;
  if (!match) return [{ markup: '\u0000unreadable', name: 'an unreadable component' }];
  try {
    const packages = JSON.parse(match[1]) as Record<string, { markup?: unknown; name?: unknown }>;
    return Object.values(packages).map(pkg => ({ markup: String(pkg.markup ?? ''), name: String(pkg.name ?? 'a component') }));
  } catch { return [{ markup: '\u0000unreadable', name: 'an unreadable component' }]; }
}

/** Whether the files carry your own components (template packages, React code or the shipped runtime). */
export const hasOwnComponents = (files: Record<string, unknown>) => (embeddedPackages(files) ?? []).length > 0 || embeddedReact(files).length > 0 || Object.prototype.hasOwnProperty.call(files, 'StudioCustom.ts');

/** '' when the publish may go ahead, else why not. `rpc` calls the database as the signed-in person. */
/** Generated support files of your own components that must be exactly the studio's, or '' when they are. */
export function tamperedSupport(files: Record<string, unknown>): string {
  const has = (name: string) => Object.prototype.hasOwnProperty.call(files, name);
  if (has('StudioCustom.ts') && files['StudioCustom.ts'] !== CUSTOM_COMPONENTS_TS) return 'StudioCustom.ts is not the studio\'s own';
  if (has('studio-component.ts') && files['studio-component.ts'] !== REACT_CONTRACT) return 'studio-component.ts is not the studio\'s own';
  // The React contract is for Custom<id>.tsx files only: anything else using it is custom code in disguise.
  const disguised = Object.entries(files).filter(([name, text]) => !/^Custom[0-9a-z]+\.tsx$/i.test(name) && name !== 'studio-component.ts' && name !== 'StudioCustom.ts' && /\.(tsx?|jsx?|mjs|cjs)$/i.test(name)
    && /['"]\.\/studio-component['"]|\bStudioComponentProps\b/.test(String(text))).map(([name]) => name);
  return disguised.length ? `${disguised.join(', ')} uses the component contract outside a component file` : '';
}

export async function customGate(files: Record<string, unknown>, team: unknown, rpc: <T>(name: string, args: Record<string, unknown>) => Promise<T>): Promise<string> {
  const tampered = tamperedSupport(files);
  if (tampered) return `This publish was changed after the studio made it (${tampered}). Reload the studio and publish again.`;
  const packages = embeddedPackages(files) ?? [];
  const react = embeddedReact(files);
  if (!packages.length && !react.length && !Object.prototype.hasOwnProperty.call(files, 'StudioCustom.ts')) return '';
  if (typeof team !== 'string' || !/^[0-9a-f-]{36}$/i.test(team)) return 'Publishing your own components needs the design they belong to (saved in a space). Reload the studio and try again.';
  let allowed = false, approved: string[] = [];
  try { [allowed, approved] = await Promise.all([rpc<boolean>('can_publish', { team }), rpc<string[]>('approved_markups', { team })]); }
  catch { return 'The studio could not check the component approvals. Try again in a minute.'; }
  if (!allowed) return 'Only the team owner, or a member the owner made Publisher, can publish designs that contain your own components.';
  const known = new Set((approved ?? []).map(markup => sanitizeMarkup(String(markup))));
  const exact = new Set((approved ?? []).map(String));
  // Templates compare in their safe form; React code must be exactly the approved code.
  const unapproved = [...packages.filter(pkg => !known.has(sanitizeMarkup(pkg.markup))).map(pkg => pkg.name), ...react.filter(file => !exact.has(file.code)).map(file => file.name)];
  return unapproved.length ? `Not an approved version in this space, so it cannot go into Pega: ${[...new Set(unapproved)].join(', ')}.` : '';
}
