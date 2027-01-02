// Accessibility audit (WCAG 2.1 / 2.2 A and AA) with axe-core, the engine browsers' own audits use, run on what each
// target really draws: the studio canvas (Preview), the Constellation preview (Pega's Cosmos components, in the runner),
// and, from the command line (scripts/audit-a11y.ts), the static screens and the exported React app. Results are tied to
// studio components through data-node-id (every target writes it) and explained in plain language.
//
// This file has no imports: the runner and the audit script use it as is.

export type Impact = 'critical' | 'serious' | 'moderate' | 'minor';
export type AuditTarget = 'canvas' | 'constellation' | 'static' | 'react' | 'runner';
export interface AuditFinding {
  /** axe rule id + node: stable while the problem stays. */
  id: string;
  rule: string;
  impact: Impact;
  /** What is wrong, one line. */
  title: string;
  /** Why it matters and what axe saw. */
  message: string;
  /** What to do in the studio. */
  fix: string;
  /** The studio component it belongs to ('' when it is the page or Pega's own markup). */
  nodeId: string;
  /** Where it was found. */
  target: AuditTarget;
  /** axe's documentation. */
  help: string;
  /** How many elements in that component. */
  count: number;
}
/** The parts of an axe result this module reads. */
export interface AxeLike {
  violations: { id: string; impact?: string | null; help: string; description: string; helpUrl: string; tags: string[]; nodes: { failureSummary?: string; html?: string; element?: Element }[] }[];
}

/** WCAG A and AA (2.0, 2.1, 2.2). */
export const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];
/** axe's best-practice rules (tag best-practice, so a WCAG tag run leaves them out) that a form or part can fail on its
 *  own. Page-level ones (region, page-has-heading-one) are left out: a part or a step inside Pega's portal is not a page.
 *  duplicate-id is deprecated in axe 4.14 (duplicate-id-aria, a WCAG rule, still runs). */
export const AXE_BEST_PRACTICE_RULES = ['heading-order', 'empty-heading', 'label-title-only', 'tabindex', 'aria-allowed-role', 'presentation-role-conflict', 'empty-table-header', 'landmark-unique', 'aria-dialog-name'];
/** The options every audit runs with: the WCAG tags, plus the best-practice rules switched on by name (axe runs a rule
 *  named in `rules` with enabled: true even when runOnly lists tags). */
export const AXE_OPTIONS = {
  runOnly: { type: 'tag', values: AXE_TAGS },
  rules: Object.fromEntries(AXE_BEST_PRACTICE_RULES.map(rule => [rule, { enabled: true }])),
  resultTypes: ['violations'],
} as const;
/** Studio-only marks (selection, property chips) and frames with their own content are left out. */
export const AXE_EXCLUDE = ['.selection-label', '.selection-size', '.node-chips', '.prop-chip', '.rule-chip', '.resize-handle', '.spacing-handle', '.margin-zone', '.cp-studio-note'];

/** Added while auditing: animations finish at once, so colours are measured as people finally see them (an entrance
 * fade would otherwise read as low contrast). */
export const AUDIT_STILL_CSS = '*, *::before, *::after { animation: none !important; transition: none !important; }';

/** What to do in the studio, per axe rule (the ones studio designs can run into). */
const FIXES: Record<string, string> = {
  'color-contrast': 'Pick colours with more contrast (Look → Colours, or the kit). Text needs 4.5:1, large text 3:1.',
  'color-contrast-enhanced': 'For AAA, text needs 7:1 against its background.',
  label: 'Give the field a label (Basics → Field label). A placeholder is not a label.',
  'label-title-only': 'Give the field a visible label, not only a tooltip.',
  'select-name': 'Give the dropdown a label (Basics → Field label).',
  'button-name': 'Give the button text (Basics → Text), or a tooltip if it shows only an icon.',
  'link-name': 'Give the link text that says where it goes.',
  'image-alt': 'Describe the picture (Basics → Alt text), or mark it decorative.',
  'empty-heading': 'Give the heading text, or use a text component instead.',
  'heading-order': 'Use headings in order (a page heading before section headings).',
  'list': 'Lists may only hold list items: rebuild the list component from the catalogue.',
  'listitem': 'List items need a list around them: rebuild the list component from the catalogue.',
  'aria-required-children': 'A component lost required parts: replace it with a fresh one from the catalogue.',
  'aria-required-parent': 'A component lost required parts: replace it with a fresh one from the catalogue.',
  'duplicate-id': 'Two elements share an id: duplicate components get new ids when pasted again.',
  'duplicate-id-aria': 'Two elements that labels point to share an id: paste the component again to get new ids.',
  'nested-interactive': 'Do not put buttons or links inside other buttons or links.',
  'frame-title': 'Frames need a title (the studio sets one; this is Pega or your own component).',
  'aria-valid-attr-value': 'An ARIA attribute points at nothing: check your own component’s markup.',
  'aria-allowed-attr': 'An ARIA attribute is not allowed here: check your own component’s markup.',
  'scrollable-region-focusable': 'A scrolling area must be reachable with the keyboard: give it less content or a fixed height with room.',
  'target-size': 'Make the control at least 24 × 24 px (Style → component styles).',
  'definition-list': 'Definition lists may only hold terms and descriptions: rebuild the component.',
  'td-headers-attr': 'Table cells point at headers that do not exist: rebuild the table.',
  'th-has-data-cells': 'A table header has no cells: remove the empty column.',
  'autocomplete-valid': 'Comes from the field’s own markup (in the Constellation preview: Pega’s Cosmos component). Nothing to change in the design; report it to Pega if it also shows in the portal.',
  'region': 'Put content inside landmarks (the studio page is one); this comes from your own component.',
  tabindex: 'Do not give anything a tabindex above 0: keyboard users then jump around the page. Check your own component’s markup.',
  'aria-allowed-role': 'An element has a role it may not take: check your own component’s markup.',
  'presentation-role-conflict': 'Something marked decorative can still be focused or has ARIA: remove one or the other in your own component.',
  'empty-table-header': 'Give every table column a header (Rows: the first line names the columns).',
  'landmark-unique': 'Two areas of the same kind share a name: give each its own label.',
  'aria-dialog-name': 'Give the dialog a title (Basics → Title).',
};

const IMPACTS: Impact[] = ['critical', 'serious', 'moderate', 'minor'];
const impactOf = (value: unknown): Impact => IMPACTS.includes(value as Impact) ? value as Impact : 'moderate';

/** Turns axe's violations into findings per studio component. `nodeIdOf` maps an axe node to its component. */
export function auditFindings(result: AxeLike, target: AuditTarget, nodeIdOf: (node: AxeLike['violations'][number]['nodes'][number]) => string): AuditFinding[] {
  const found = new Map<string, AuditFinding>();
  for (const violation of result.violations) {
    for (const node of violation.nodes) {
      const nodeId = nodeIdOf(node);
      const id = `${target}:${violation.id}:${nodeId || 'page'}`;
      const known = found.get(id);
      if (known) { known.count++; continue; }
      const summary = (node.failureSummary ?? '').replace(/^Fix (any|all) of the following:\s*/i, '').replace(/\s+/g, ' ').trim().slice(0, 300);
      found.set(id, {
        id, rule: violation.id, impact: impactOf(violation.impact), title: violation.help.replace(/\.$/, ''),
        message: `${violation.description.replace(/\.$/, '')}.${summary ? ` ${summary}` : ''}`,
        fix: FIXES[violation.id] ?? (target === 'constellation' ? 'This comes from how Pega’s Cosmos component draws it; change the component kind or its settings, or report it to Pega.'
          // Run in Pega: outside the design's parts is what Pega's React SDK draws around the step; inside a part can also be
          // a Pega field placed in one of its regions (review 181b1ae 5), so neither is blamed for sure.
          : target === 'runner' ? (nodeId ? 'In or inside a part of the design: fix the part, or, for a Pega field placed in one of its regions, its settings in App Studio.' : 'Outside the design’s parts, in what Pega draws around the step: check the Pega field’s settings in App Studio (label, helper text), or report it to Pega.')
          : 'See the rule’s explanation; if it comes from your own component, fix it there.'),
        nodeId, target, help: violation.helpUrl, count: 1,
      });
    }
  }
  return [...found.values()].sort((a, b) => IMPACTS.indexOf(a.impact) - IMPACTS.indexOf(b.impact) || a.title.localeCompare(b.title));
}

export const TARGET_LABELS: Record<AuditTarget, string> = { canvas: 'Studio preview', constellation: 'Constellation (Pega)', static: 'Static screens', react: 'React app', runner: 'Run in Pega' };
export const IMPACT_LABELS: Record<Impact, string> = { critical: 'Critical', serious: 'Serious', moderate: 'Moderate', minor: 'Minor' };

/** Findings in the studio's checks severities: critical/serious block like errors, the rest are warnings. */
export const severityOf = (impact: Impact) => impact === 'critical' || impact === 'serious' ? 'error' as const : 'warning' as const;
