import { test } from 'node:test';
import assert from 'node:assert/strict';
import { customGate, embeddedPackages } from './custom-gate.ts';
import { CUSTOM_FORMAT, parseCustom } from '../src/custom-components.ts';
import { createDesign, createNode, exportFormTemplate, templateDefaults } from '../src/studio.ts';
import { resolveTheme } from '../src/themes.ts';

const team = '00000000-0000-4000-8000-0000000000aa';
function files(markup: string) {
  const pkg = { ...parseCustom({ format: CUSTOM_FORMAT, name: 'Score tile', markup, settings: [{ key: 'score', label: 'Score', type: 'number', default: 1 }] }), status: 'approved' as const };
  const design = createDesign('blank');
  design.root = { ...createNode('column'), children: [{ ...createNode('custom'), custom: { id: pkg.id, values: {} } }] };
  design.custom = { [pkg.id]: pkg };
  return exportFormTemplate(design, resolveTheme(design.theme), templateDefaults(design));
}
const db = (allowed: boolean, approved: string[]) => async <T>(name: string) => (name === 'can_publish' ? allowed : approved) as T;

test('the publisher reads the components from the bundle and allows only approved versions, for owners and Publishers', async () => {
  const approved = '<p style="color: var(--studio-primary)">{{score}}</p>';
  const bundle = files(approved);
  assert.deepEqual(embeddedPackages(bundle)?.map(pkg => pkg.name), ['Score tile']);
  assert.equal(await customGate(bundle, team, db(true, [approved])), '');
  // A design without your own components is not affected.
  const plain = createDesign('blank');
  assert.equal(await customGate(exportFormTemplate(plain, resolveTheme(plain.theme), templateDefaults(plain)), undefined, db(false, [])), '');
  // Not a Publisher, a draft (different markup), a tampered bundle, a missing space: refused.
  assert.match(await customGate(bundle, team, db(false, [approved])), /owner, or a member the owner made Publisher/);
  assert.match(await customGate(files('<p>{{score}} changed</p>'), team, db(true, [approved])), /Not an approved version/);
  const tampered = { ...bundle, 'index.tsx': (bundle['index.tsx'] as string).replace(/\nconst CUSTOM: [^\n]*\n/, '\n') };
  assert.match(await customGate(tampered, team, db(true, [approved])), /Not an approved version/);
  assert.match(await customGate(bundle, undefined, db(true, [approved])), /needs the design they belong to/);
  assert.match(await customGate(bundle, team, async () => { throw new Error('down'); }), /could not check/);
});

test('the gate refuses changed runtime files and the component contract used outside a component file', async () => {
  const { tamperedSupport } = await import('./custom-gate.ts');
  const approved = '<p style="color: var(--studio-primary)">{{score}}</p>';
  const bundle = files(approved);
  assert.equal(tamperedSupport(bundle), '');
  // A rewritten runtime could draw anything: refused even with every approval in place.
  const runtime = { ...bundle, 'StudioCustom.ts': `${bundle['StudioCustom.ts']}\nexport const extra = 1;\n` };
  assert.match(await customGate(runtime, team, db(true, [approved])), /changed after the studio made it.*StudioCustom\.ts/);
  // React code smuggled into another file under the contract, or a changed contract.
  const disguised = { ...bundle, 'Helper.tsx': `import type { StudioComponentProps } from './studio-component';\nexport default function X(p: StudioComponentProps) { return null; }\n` };
  assert.match(await customGate(disguised, team, db(true, [approved])), /Helper\.tsx uses the component contract/);
  assert.match(await customGate({ ...bundle, 'studio-component.ts': 'export type StudioComponentProps = any;' }, team, db(true, [approved])), /studio-component\.ts/);
  // A React file under the Custom<id> name is still compared with the approved code.
  assert.match(await customGate({ ...bundle, 'Customdeadbeef00000000.tsx': 'export default () => null;' }, team, db(true, [approved])), /Not an approved version.*Customdeadbeef00000000/);
});

test('every component the studio generates passes the runtime-file check', async () => {
  const { tamperedSupport } = await import('./custom-gate.ts');
  const { lintPackages } = await import('../scripts/dx-samples.ts');
  for (const pkg of lintPackages()) assert.equal(tamperedSupport(pkg.files), '', pkg.componentKey);
});
