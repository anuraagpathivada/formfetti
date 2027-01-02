// Test evidence of one screen: the design as
// it is now, drawn with Pega's own components in four states by the runner's preview page, and judged here. Every line
// comes from what that page drew; a part it cannot test is listed as not tested, never as passed.
import type { AuditFinding } from './a11y.ts';
import { fieldKinds, flatten, propertyName } from './studio.ts';
import type { Design, StudioNode } from './studio.ts';
import { classicDesign } from './studio-export.ts';
import { ruleState, valueProblem } from './rules.ts';
import { choiceParts, scaleOf } from './rich.ts';
import { choiceSourceOf } from './widgets.ts';
import { hashText } from './shared-text.ts';

export type EvidenceState = 'filled' | 'empty' | 'readonly' | 'errors';
export const EVIDENCE_STATES: readonly { id: EvidenceState; label: string; checks: string }[] = [
  { id: 'filled', label: 'Filled in', checks: 'Every field shows its value' },
  { id: 'empty', label: 'Empty', checks: 'Every field draws, with nothing filled in' },
  { id: 'readonly', label: 'Read-only', checks: 'Every field shows its value and none can be changed' },
  { id: 'errors', label: 'With errors', checks: 'Every required field says so' },
];
export interface DrawnNode { id: string; text: string; values: string[]; editable: boolean }
export interface EvidencePicture { html: string; css: string; width: number; height: number }
export interface StateAnswer { nodes: DrawnNode[]; /** Ids of parts drawn in a frame of their own. */ framed: string[]; picture: EvidencePicture; findings: AuditFinding[] }
export interface StateResult { state: EvidenceState; checked: number; problems: string[]; /** Findings in Pega's own components: nothing in the design changes them. */ pega: string[]; picture: EvidencePicture }
export interface Evidence {
  designName: string; print: string; at: number; pega: string; width: number;
  states: StateResult[];
  /** Parts these four states do not test, with the reason. */
  untested: string[];
}

/** What Pega's own Cosmos markup fails whatever the design is: its inputs carry autocomplete="_off", and the clear and
 *  calendar buttons inside its date field are under 24 px (both seen 2026-12-29, Cosmos 26.1). */
const pegaOwn = (finding: AuditFinding, kind: string | undefined) => finding.rule === 'autocomplete-valid' || (finding.rule === 'target-size' && kind === 'date');
/** Space around a picture. */
export const PICTURE_PAD = 12;

/** Field kinds the preview draws as one control and can be judged on. */
const TESTED = new Set(['input', 'textarea', 'date', 'select', 'checkbox', 'switch', 'radio', 'togglegroup', 'slider']);
const CHOICES = new Set(['select', 'radio', 'togglegroup']);
const nameOf = (node: StudioNode) => node.text.trim() || node.name;

/** A value of the right type that passes the field's own checks, or undefined when none can be made up. */
export function sampleFor(node: StudioNode): unknown {
  const check = node.rules?.check;
  const type = String(node.options.type ?? '');
  const choice = () => { const first = node.detail.split('\n').map(line => line.trim()).find(Boolean); return first && !choiceSourceOf(node) ? choiceParts(first).value : undefined; };
  const number = (usual: number) => Math.min(Math.max(usual, check?.min ?? usual), check?.max ?? usual);
  let value: unknown;
  if (node.kind === 'input') value = type === 'number' ? number(12) : type === 'currency' ? number(250) : type === 'percentage' ? number(10)
    : type === 'email' ? 'alex@example.com' : type === 'phone' ? '020 7946 0000' : type === 'url' ? 'https://example.com' : 'Sample text';
  else if (node.kind === 'textarea') value = 'Sample text over a few words.';
  else if (node.kind === 'date') value = type === 'time' ? '09:30:00' : type === 'datetime' ? '2027-01-15T09:30:00.000Z' : '2027-01-15';
  else if (node.kind === 'checkbox' || node.kind === 'switch') value = true;
  else if (node.kind === 'slider') value = scaleOf(node).max;
  else value = choice();
  if (typeof value === 'string' && ['input', 'textarea'].includes(node.kind) && (!type || type === 'text')) {
    if (check?.minLength && value.length < check.minLength) value = value.padEnd(check.minLength, ' text').slice(0, check.minLength - 1) + 'x';
    if (check?.maxLength && (value as string).length > check.maxLength) value = (value as string).slice(0, check.maxLength).trimEnd();
  }
  return value === undefined || valueProblem(value, check, false, nameOf(node)) ? undefined : value;
}

/** What is tested on this design: its fields, the sample values, and what is left out and why. */
export function evidencePlan(source: Design): { design: Design; fields: StudioNode[]; values: Record<string, unknown>; shared: Set<string>; untested: string[] } {
  const design = classicDesign(source); // what Pega gets
  const all = flatten(design.root);
  const fields: StudioNode[] = [], untested: string[] = [], values: Record<string, unknown> = {};
  /** A second field on a property that already has another field's example. */
  const shared = new Set<string>();
  const asked = new Set(all.filter(node => node.kind === 'conversation').flatMap(node => node.children.flatMap(flatten)).map(node => node.id));
  for (const node of all) {
    if (asked.has(node.id)) { if (fieldKinds.has(node.kind)) untested.push(`${nameOf(node)}: asked in a conversation`); continue; }
    if (TESTED.has(node.kind)) {
      fields.push(node);
      const value = sampleFor(node);
      if (value === undefined) untested.push(`${nameOf(node)}, filled in: ${choiceSourceOf(node) ? 'its choices come from Pega' : CHOICES.has(node.kind) && !node.detail.trim() ? 'it has no choices' : 'no example value fits its checks'}`);
      else if (Object.hasOwn(values, propertyName(node)) && values[propertyName(node)] !== value) { shared.add(node.id); untested.push(`${nameOf(node)}, filled in: it shares .${propertyName(node)} with another field`); }
      else values[propertyName(node)] = value;
    } else if (fieldKinds.has(node.kind) || node.property) untested.push(`${nameOf(node)}: its value`);
    else if (node.kind === 'custom') untested.push(`${nameOf(node)}: what it does`);
  }
  if (all.some(node => node.rules?.pega)) untested.push('Pega When rules: only a real case can answer them');
  return { design, fields, values, shared, untested: [...new Set(untested)] };
}

export const stateValues = (state: EvidenceState, values: Record<string, unknown>): Record<string, unknown> => state === 'filled' || state === 'readonly' ? values : {};

/** Parts the page drew in a frame. */
export const framedLines = (design: Design, framed: ReadonlySet<string>): string[] => flatten(design.root).filter(node => framed.has(node.id)).map(node => `${nameOf(node)}: drawn in a frame, so it is not in the pictures and not audited inside`);

/** Kinds whose control holds the value exactly as it was sent (others format it: dates, amounts, ticks). */
const exact = (field: StudioNode) => field.kind === 'textarea' || CHOICES.has(field.kind) || (field.kind === 'input' && ['', 'text', 'email', 'url'].includes(String(field.options.type ?? '')));
const digits = (value: unknown) => String(value).replace(/\D/g, '');
/** Does the control show the example it was given? Amounts and phones by their digits, dates by their year. */
const showsValue = (field: StudioNode, sample: unknown, shown: readonly string[]) => {
  if (exact(field)) return shown.includes(String(sample));
  if (field.kind === 'slider') return shown.some(value => Number(value) === Number(sample));
  if (field.kind === 'input') return shown.some(value => !!digits(sample) && digits(value).includes(digits(sample)));
  if (field.kind === 'date' && /^\d{4}-/.test(String(sample))) return shown.some(value => value.includes(String(sample).slice(0, 4)));
  return shown.length > 0;
};
/** A label's {.Property} shows the value, as the preview fills it (withCaseValues). */
const fillLabel = (text: string, get: (property: string) => unknown) => text.replace(/\{(?:@P\s+)?\.([A-Za-z_][\w.]*)\}/g, (_found, property: string) => String(get(property) ?? ''));

/** Judges what the page drew for one state. */
export function judge(state: EvidenceState, plan: ReturnType<typeof evidencePlan>, answer: StateAnswer): StateResult {
  const values = stateValues(state, plan.values);
  const get = (property: string) => values[property.replace(/^\./, '')];
  const drawn = new Map(answer.nodes.map(node => [node.id, node]));
  const problems: string[] = [];
  let checked = 0;
  // A field inside a hidden container is not drawn either.
  const hidden = new Set<string>();
  const walk = (node: StudioNode, inside: boolean) => {
    const off = inside || !ruleState(node.rules, node.required, get).visible;
    if (off) hidden.add(node.id);
    node.children.forEach(child => walk(child, off));
  };
  walk(plan.design.root, false);
  for (const field of plan.fields) {
    const name = nameOf(field), node = drawn.get(field.id), property = propertyName(field);
    if (hidden.has(field.id)) { checked++; if (node) problems.push(`${name} shows although its condition hides it`); continue; }
    if (!node) { checked++; problems.push(`${name} is not drawn`); continue; }
    const rule = ruleState(field.rules, field.required, get);
    const sample = plan.shared.has(field.id) ? undefined : values[property], label = fillLabel(field.text, get);
    if (state === 'filled' && sample !== undefined) { checked++; if (!showsValue(field, sample, node.values)) problems.push(`${name} does not show its value`); }
    if (state === 'empty' && field.kind !== 'slider') { checked++; if (node.values.length) problems.push(`${name} is already filled in`); }
    if (state === 'readonly') checked++;
    if (state === 'readonly' && node.editable) problems.push(`${name} can still be changed`);
    // Read-only draws "label value", with a dash for no value.
    else if (state === 'readonly' && sample !== undefined && !/[\p{L}\p{N}]/u.test(node.text.replace(label || property, ''))) problems.push(`${name} does not show its value`);
    if (state === 'errors' && !rule.readOnly && field.kind !== 'slider') {
      const expected = valueProblem(get(property), field.rules?.check, rule.required, label);
      if (expected) checked++;
      if (expected && !node.text.includes(expected)) problems.push(`${name} does not say “${expected}”`);
    }
  }
  const pega: string[] = [];
  const parts = new Map(flatten(plan.design.root).map(node => [node.id, node]));
  for (const finding of answer.findings) {
    const part = parts.get(finding.nodeId);
    if (pegaOwn(finding, part?.kind)) pega.push(finding.title);
    else problems.push(`${part ? nameOf(part) : 'Page'}, accessibility: ${finding.title}. ${finding.fix}`);
  }
  return { state, checked, problems: [...new Set(problems)], pega: [...new Set(pega)], picture: answer.picture };
}

/** What the evidence was made from: another design (or an edited one) gives another print. */
export const evidencePrint = (design: Design) => hashText(JSON.stringify({ root: design.root, theme: design.theme, custom: design.custom }));
export const evidenceProblems = (evidence: Evidence) => evidence.states.reduce((sum, state) => sum + state.problems.length, 0);

const escape = (text: string) => text.replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
/** One picture as a page of its own. It runs nothing and loads nothing (sandboxed where it is shown). */
export const pictureDocument = (picture: EvidencePicture) => `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><style>${picture.css}</style></head><body style="margin:0;padding:${PICTURE_PAD}px;height:auto;overflow:hidden"><div id="preview">${picture.html}</div></body></html>`;

/** The report: one file with the four pictures and every result. */
export function evidenceReport(evidence: Evidence): string {
  const problems = evidenceProblems(evidence);
  const states = evidence.states.map(result => {
    const about = EVIDENCE_STATES.find(item => item.id === result.state)!;
    return `<section><h2>${about.label} <small class="${result.problems.length ? 'bad' : 'ok'}">${result.problems.length ? `${result.problems.length} to look at` : 'Passed'}</small></h2><p>${about.checks} (${result.checked} checked), and the accessibility audit.</p>${result.problems.length ? `<ul>${result.problems.map(line => `<li>${escape(line)}</li>`).join('')}</ul>` : ''}<iframe sandbox="" title="${about.label}" style="height:${result.picture.height + 2 * PICTURE_PAD}px" srcdoc="${escape(pictureDocument(result.picture))}"></iframe></section>`;
  }).join('\n');
  const pega = [...new Set(evidence.states.flatMap(result => result.pega))];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(evidence.designName)}: test evidence</title><style>body{font:15px/1.5 system-ui;margin:32px auto;max-width:${evidence.width + 40}px;padding:0 20px;color:#1c1c22}h1{font-size:24px;margin:0}h2{font-size:17px;margin:32px 0 0}small{font-size:13px;font-weight:500;margin-left:8px}.ok{color:#17713f}.bad{color:#a62b1f}iframe{width:100%;border:1px solid #d8d8e0;border-radius:8px}</style></head><body>
<h1>${escape(evidence.designName)}</h1><p>${new Date(evidence.at).toLocaleString()} · drawn with Pega ${escape(evidence.pega)} components, ${evidence.width} px wide, with made-up values · ${problems ? `${problems} to look at` : 'all checks passed'} · design ${evidence.print}</p>
<p>This tests the design in Formfetti's preview, before Pega. It does not prove the published screen on a case. Pictures from a web address and web fonts are missing below.</p>
${evidence.untested.length ? `<h2>Not tested</h2><ul>${evidence.untested.map(line => `<li>${escape(line)}</li>`).join('')}</ul>` : ''}
${pega.length ? `<h2>In Pega’s own components</h2><p>Not caused by this design.</p><ul>${pega.map(line => `<li>${escape(line)}</li>`).join('')}</ul>` : ''}
${states}
</body></html>`;
}
