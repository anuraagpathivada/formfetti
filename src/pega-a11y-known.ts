// Pega's own known accessibility issues for the Pega controls a design places (backlog item 13, 2026-12-04). Only what
// Pega's sources state (research 2026-12-04): its support articles, the Constellation v25.1 conformance report (VPAT,
// pega.com/system/files/resources/pdf/pega-platform-vpat-ui-v25-1.pdf, updated August 2026) and its accessibility
// release notes. These are Pega's controls, not the studio's: the studio cannot fix them, it says where they bite.
import type { StudioNode } from './studio.ts';
import { isPegaEditableTable } from './studio.ts';
import { compareVersions } from './pega-requirements.ts';

export interface KnownA11yIssue {
  id: string;
  /** Which design parts become this Pega control. */
  part: string;
  applies: (node: StudioNode) => boolean;
  issue: string;
  /** Patches Pega lists as affected; [] = stated for a version line only (see `versions`). */
  affected: string[];
  versions: string;
  /** First patch Pega states it is fixed in, when it states one. */
  fixedIn?: string;
  workaround: string;
  source: string;
}

const pegaTable = (node: StudioNode) => isPegaEditableTable(node);
const VPAT = 'https://www.pega.com/system/files/resources/pdf/pega-platform-vpat-ui-v25-1.pdf';

export const KNOWN_A11Y_ISSUES: KnownA11yIssue[] = [
  {
    id: 'empty-table', part: "Pega's own table", applies: pegaTable,
    issue: 'Screen readers (JAWS) do not announce the "No results" message of an empty table, and keyboard users cannot reach the empty-state row (WCAG 4.1.2), also in tables inside modal dialogs.',
    affected: ['24.2.1', '24.2.2', '24.2.3', '24.2.4', '24.2.5', '25.1.1', '25.1.2', '25.1.3', '25.1.4', '26.1.0', '26.1.1'], versions: '24.2.1–24.2.5, 25.1.1–25.1.4, 26.1, 26.1.1',
    workaround: 'None on the client, Pega says; planned for a future release. Say on the step when the list can be empty, or use the studio\'s own table, which announces "No items to show."',
    source: 'https://support.pega.com/support-doc/screen-reader-does-not-announce-empty-table-results-constellation-ui',
  },
  {
    id: 'table-drag', part: "Pega's own table", applies: pegaTable,
    issue: 'Dragging table columns to reorder them cannot be done with the keyboard (WCAG 2.1.1).', affected: [], versions: 'Constellation 25.1 (Pega plans a fix for 27)',
    workaround: "Turn column drag and drop off in the table's settings in App Studio (it is on by default).", source: VPAT,
  },
  {
    id: 'table-reflow', part: "Pega's own table", applies: pegaTable,
    issue: 'Column headers do not reflow at 400% zoom (WCAG 1.4.10).', affected: [], versions: 'Constellation 25.1 (Pega plans a fix for 27)',
    workaround: 'Keep the table to the columns people need; test at 400% zoom.', source: VPAT,
  },
  {
    id: 'date-focus-trap', part: "Pega's own date field", applies: node => node.kind === 'date',
    issue: 'Keyboard focus stays trapped in the calendar dialog of the date picker.', affected: [], versions: 'before 24.2.5, 25.1.3 and 26.1', fixedIn: '25.1.3',
    workaround: 'Upgrade to 24.2.5, 25.1.3 or 26.1.', source: 'https://support.pega.com/support-doc/pega-infinity-2425-accessibility-release-notes',
  },
  {
    id: 'rich-text-toolbar', part: "Pega's own rich text editor", applies: node => node.kind === 'richtext',
    issue: 'Keyboard navigation in the rich text toolbar stops after Bold.', affected: [], versions: 'before 26.1.1', fixedIn: '26.1.1',
    workaround: 'Upgrade to 26.1.1.', source: 'https://support.pega.com/support-doc/pega-infinity-2611-accessibility-release-notes',
  },
  {
    id: 'textarea-scroll-focus', part: "Pega's own text area", applies: node => node.kind === 'textarea',
    issue: 'Focus is lost when scrolling inside a text area.', affected: [], versions: 'before 26.1.1 (Pega also patched 24.2 and 25.1)', fixedIn: '26.1.1',
    workaround: 'Upgrade to 26.1.1 or the 24.2 / 25.1 patch that has the fix.', source: 'https://support.pega.com/support-doc/pega-infinity-2611-accessibility-release-notes',
  },
];

/** Whether an issue applies on a patch: listed as affected, older than the fix, or (no patch known / version-line only)
 * open issues only when no patch is known. */
export function affects(issue: KnownA11yIssue, patch?: string): boolean {
  // Not connected: only what is still open (a fixed issue depends on the server's patch).
  if (!patch) return !issue.fixedIn;
  if (issue.fixedIn) return compareVersions(patch, issue.fixedIn) < 0 && !(issue.id === 'date-focus-trap' && /^24\.2\.([5-9]|\d\d)/.test(patch));
  if (issue.affected.length) return issue.affected.includes(patch) || issue.affected.includes(patch.replace(/^(\d+\.\d+)$/, '$1.0'));
  return /^25\./.test(patch) || /^26\./.test(patch);
}

/** The known issues a design meets: one entry per issue, with the first part that uses that Pega control. */
export function knownA11yIssues(nodes: StudioNode[], patch?: string): { issue: KnownA11yIssue; node: StudioNode }[] {
  return KNOWN_A11Y_ISSUES.flatMap(issue => {
    const node = nodes.find(issue.applies);
    return node && affects(issue, patch) ? [{ issue, node }] : [];
  });
}
