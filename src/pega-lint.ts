// "Pega's lint" check for your own React components (CustomComponentDialog): the component placed alone in a form
// template, then Pega's config check and ESLint with the rules of Pega's starter project run on it by the publisher
// (POST /publish-template with x-publish-mode: lint; vite.config.ts locally, server/publish-function.ts online). Nothing
// is built or sent to Pega. Publish runs the same lint and refuses any error, so code that passes the studio's own checks
// can still be refused there (seen live 2026-11-26: an AI-built component with nested ternaries).
import { createDesign, createNode, exportFormTemplate, templateDefaults } from './studio.ts';
import type { Design } from './studio.ts';
import type { CustomPackage } from './custom-components.ts';
import { patchOf } from './pega.ts';
import type { PegaConfig } from './pega.ts';

/** The component alone in a form template, as Publish to Pega would send it (`name`: to lint several in one run). */
export function lintPackage(pkg: CustomPackage, colors: Record<string, string>, name = 'LintCheck'): { componentKey: string; file: string; files: Record<string, string> } {
  const blank = createDesign('blank');
  const node = { ...createNode('custom'), custom: { id: pkg.id, values: {} } };
  const design: Design = { ...blank, name: 'Lint check', root: { ...blank.root, kind: 'column', children: [node] }, custom: { [pkg.id]: pkg } };
  const files = exportFormTemplate(design, colors, { ...templateDefaults(design), name, label: 'Lint check' });
  const componentKey = String(JSON.parse(files['config.json']).componentKey);
  // The component's own file: the one holding its code (Custom<hash>.tsx).
  const file = Object.keys(files).find(name => /^Custom\w+\.tsx$/.test(name) && files[name] === (pkg.code ?? '')) ?? '';
  return { componentKey, file, files };
}

export interface LintProblem { line: number; column: number; severity: 'error' | 'warning'; message: string; rule: string }

/** ESLint's stylish report → problems, for one file (other files' problems are kept with line 0). */
export function parseLintReport(report: string, file: string): LintProblem[] {
  const problems: LintProblem[] = [];
  let current = '';
  for (const line of report.split(/\r?\n/)) {
    const entry = /^\s+(\d+):(\d+)\s+(error|warning)\s+(.+?)(?:\s{2,}(\S+))?\s*$/.exec(line);
    if (!entry) { if (line.trim() && !/^\s/.test(line) && !/^✖/.test(line.trim())) current = line.trim(); continue; }
    const own = !file || current.endsWith(file);
    problems.push({ line: own ? Number(entry[1]) : 0, column: own ? Number(entry[2]) : 0, severity: entry[3] as 'error' | 'warning', message: own ? entry[4] : `${current}: ${entry[4]}`, rule: entry[5] ?? 'syntax' });
  }
  return problems;
}

export type LintOutcome = { ok: true } | { ok: false; problems: LintProblem[]; error: string };

/** Runs Pega's lint on the component through the studio's publisher (local dev server or the online studio). */
export async function lintWithPega(pkg: CustomPackage, colors: Record<string, string>, config: Pick<PegaConfig, 'pegaVersion' | 'pegaPatch'>, session?: string | null, fetcher: typeof fetch = (...args) => fetch(...args)): Promise<LintOutcome> {
  const { componentKey, file, files } = lintPackage(pkg, colors);
  const version = config.pegaVersion ?? '25.1';
  const response = await fetcher(`/publish-template/${version}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-publish-mode': 'lint', ...(session ? { 'x-studio-session': session } : {}) },
    body: JSON.stringify({ componentKey, files, pegaVersion: version, pegaPatch: patchOf({ pegaVersion: version, pegaPatch: config.pegaPatch }) }),
  });
  let data: { ok?: boolean; error?: string; lint?: string } = {};
  try { data = await response.json(); } catch { /* reported below */ }
  if (!response.ok) throw new Error(data.error ?? `Pega's lint could not run (${response.status}).`);
  if (data.ok) return { ok: true };
  const problems = parseLintReport(data.lint ?? '', file);
  return { ok: false, problems, error: problems.length ? '' : String(data.error ?? 'Pega refused the component.') };
}

/** One line per problem, for the checks list and Fix with AI ("line 86: Do not nest ternary expressions (no-nested-ternary)"). */
export const lintMessages = (outcome: LintOutcome): string[] => outcome.ok ? [] : outcome.problems.length
  ? outcome.problems.map(problem => `Pega's lint${problem.line ? `, line ${problem.line}` : ''}: ${problem.message} (${problem.rule})`)
  : [`Pega's lint: ${outcome.error}`];
