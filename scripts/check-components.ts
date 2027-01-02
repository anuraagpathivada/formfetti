/**
 * Pega's component check (check-component.mjs from Pega's AI-assisted component kit, 26.1.12; copied in
 * .pega-vendor/check, downloaded by scripts/fetch-pega-vendor.mjs) over every kind of component the studio generates (scripts/dx-samples.ts
 * lintPackages). The static checks run here, exactly as Pega's script does them; tsc, ESLint, Jest and the bundle are
 * already run by verify:dx / lint:dx.
 *   FAIL: inline styles (style={{…}}), raw HTML (dangerouslySetInnerHTML), secrets or environment URLs, config
 *         properties the code never reads.
 *   WARN: formats Pega's scaffolds don't use, one story or test only, properties without a story control.
 * Usage: node --experimental-strip-types scripts/check-components.ts [--json] [--strict]
 *   --strict exits 1 on any FAIL (verify:dx runs it this way once the generators pass).
 */
import { vendorPath } from './fetch-pega-vendor.mjs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { lintPackages, verifyPackages } from './dx-samples.ts';
import type { Sample } from './dx-samples.ts';

const root = path.resolve(import.meta.dirname, '..');
const pega = await import(pathToFileURL(vendorPath('check', '26', 'check-component.mjs')).href);

export interface Finding { component: string; check: string; status: 'FAIL' | 'WARN'; detail: string; files: string[] }

/** The component's own code, as Pega's script reads it: .ts/.tsx except demo.*, mock.ts, *.d.ts, tests and stories. */
const isSource = (file: string) => /\.(ts|tsx)$/.test(file) && !/^demo\./.test(file) && file !== 'mock.ts' && !file.endsWith('.d.ts') && !/\.(test|stories)\./.test(file);

export function checkSample(sample: Sample): Finding[] {
  const files = sample.files;
  const sources = Object.keys(files).filter(isSource);
  const code = sources.map(file => files[file]).join('\n');
  const config = JSON.parse(files['config.json'] ?? '{}');
  const found: Finding[] = [];
  const add = (check: string, status: 'FAIL' | 'WARN', detail: string, where: string[] = []) => found.push({ component: sample.componentKey, check, status, detail, files: where });
  const inline = sources.filter(file => /style=\{\{/.test(files[file]));
  if (inline.length) add('no inline styles', 'FAIL', 'style={{ … }} found; use Cosmos props or styles.ts', inline);
  const raw = sources.filter(file => /dangerouslySetInnerHTML/.test(files[file]));
  if (raw.length) add('no dangerouslySetInnerHTML', 'FAIL', 'raw HTML injection found', raw);
  const secrets = pega.findSecrets(`${code}\n${files['config.json'] ?? ''}\n${files['mock.ts'] ?? ''}`) as string[];
  if (secrets.length) add('no secrets or environment URLs', 'FAIL', `found: ${secrets.join(', ')}`);
  const missing = pega.unconsumedProperties(config, code) as string[];
  if (missing.length) add('config properties are consumed', 'FAIL', `never referenced in the component: ${missing.join(', ')}`);
  const formats = pega.unprovenFormats(config) as string[];
  if (formats.length) add('formats are scaffold-proven', 'WARN', `not proven for custom components: ${formats.join(', ')}`);
  if (pega.countTests(files['demo.test.tsx'] ?? '') <= 1) add('tests beyond the scaffold', 'WARN', 'one test only');
  if (pega.countStories(files['demo.stories.tsx'] ?? '') <= 1) add('stories per state', 'WARN', 'one story only');
  const controls = pega.missingStoryControls(config, files['demo.stories.tsx'] ?? '') as string[];
  if (controls.length) add('story controls', 'WARN', `no argTypes for: ${controls.slice(0, 6).join(', ')}${controls.length > 6 ? ` (+${controls.length - 6})` : ''}`);
  return found;
}

export function checkAll(): Finding[] {
  const seen = new Set<string>();
  const samples = [...verifyPackages(), ...lintPackages()].filter(sample => !seen.has(sample.componentKey) && seen.add(sample.componentKey));
  return samples.flatMap(checkSample);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const findings = checkAll();
  if (process.argv.includes('--json')) console.log(JSON.stringify(findings, null, 2));
  else {
    const byCheck = new Map<string, Finding[]>();
    for (const finding of findings) byCheck.set(`${finding.status} ${finding.check}`, [...(byCheck.get(`${finding.status} ${finding.check}`) ?? []), finding]);
    for (const [name, list] of [...byCheck].sort()) {
      console.log(`${name}: ${list.length} component(s)`);
      const files = new Map<string, number>();
      for (const finding of list) for (const file of finding.files) files.set(file, (files.get(file) ?? 0) + 1);
      if (files.size) console.log(`   files: ${[...files].sort((a, b) => b[1] - a[1]).map(([file, count]) => `${file} (${count})`).join(', ')}`);
    }
    const fails = findings.filter(finding => finding.status === 'FAIL').length;
    console.log(`check-components: ${fails} failures, ${findings.length - fails} warnings across the generated components.`);
  }
  if (process.argv.includes('--strict') && findings.some(finding => finding.status === 'FAIL')) process.exit(1);
}
