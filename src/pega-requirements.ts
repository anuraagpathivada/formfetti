// What a design needs from the Pega server it is published to. Components published into Pega bundle the Cosmos of
// the server's exact patch (scripts/publish-packages.mjs pegaPatches), and Pega adds Cosmos components in patches:
// a studio feature built on one only works from that patch on. Each requirement names the oldest Infinity patch it
// needs; the checks report it against the patch picked under Connect to Pega, and the publish gates block on it.
// Pure (no imports beyond types and field-types) so the checks, the inspector and tests share it.
import type { StudioNode } from './studio.ts';
import { hidesTyping, inputTypeOf } from './field-types.ts';

export interface Requirement {
  id: string;
  /** Oldest Infinity patch with what it needs, e.g. '26.1.1'. */
  minPatch: string;
  /** What the person picked, in their words. */
  label: string;
  /** Why, in plain language (shown in the finding). */
  why: string;
  /** What to do on an older server. */
  instead: string;
  applies: (node: Pick<StudioNode, 'kind' | 'options'>) => boolean;
}

/** Infinity 25.1 is the oldest release line the studio is built for (older lines: on the backlog, not supported). */
export const OLDEST_SUPPORTED = '25.1.0';

export const requirements: readonly Requirement[] = [
  {
    id: 'scanner',
    minPatch: '26.1.1',
    label: 'Barcode / QR scan field',
    why: 'It uses Pega\'s own Scanner control, which Pega added to Cosmos in Infinity 26.1.1.',
    instead: 'Use a plain text input on older servers.',
    applies: node => inputTypeOf(node) === 'scan',
  },
  {
    id: 'voice',
    minPatch: '25.1.2',
    label: 'Voice input on a text area',
    why: 'It uses Pega\'s SpeechToTextButton and speech recognition, which Pega added to Cosmos in Infinity 25.1.2.',
    instead: 'Turn Voice input off on older servers.',
    applies: node => node.kind === 'textarea' && node.options?.voice === true,
  },
  {
    id: 'rewrite',
    minPatch: '26.1.0',
    label: 'Rewrite with AI on a text area',
    why: 'It uses Pega\'s AIRewrite window, which Pega added to Cosmos in Infinity 26.1.0.',
    instead: 'Turn Rewrite with AI off on older servers.',
    applies: node => node.kind === 'textarea' && node.options?.rewrite === true,
  },
  {
    id: 'inlineedit',
    minPatch: '26.1.0',
    label: 'Inline edit',
    why: 'It is Pega\'s InlineEdit, which Pega added to Cosmos in Infinity 26.1.0.',
    instead: 'Use a Details component with its Edit button on older servers.',
    applies: node => node.kind === 'inlineedit',
  },
  {
    id: 'classification',
    minPatch: '26.1.0',
    label: 'Classification marking',
    why: 'It is Pega\'s ClassificationMarking, which Pega added to Cosmos in Infinity 26.1.0.',
    instead: 'Use an Alert with the marking on older servers.',
    applies: node => node.kind === 'classification',
  },
  {
    id: 'relatedcontent',
    minPatch: '26.1.2',
    label: 'Related content',
    why: 'It is Pega\'s RelatedContentPanel, which Pega added to Cosmos in Infinity 26.1.2.',
    instead: 'Use two columns with a card of related items on older servers.',
    applies: node => node.kind === 'relatedcontent',
  },
  {
    id: 'previewpanel',
    minPatch: '26.1.0',
    label: 'Case preview in Pega\'s preview panel',
    why: 'It opens in Pega\'s PreviewPanel, which Pega added to Cosmos in Infinity 26.1.0.',
    instead: 'Turn "Opens in Pega\'s preview panel" off: the preview then shows in place.',
    // A preview bound to a case property shows that case in place (no panel), so it needs no 26.1 server.
    applies: node => node.kind === 'casepreview' && node.options?.panel === true && !(node as { property?: string }).property,
  },
];

/** Requirements of a whole kind of component (not of one of its options): the Components panel marks these. */
export const kindRequirement = (kind: string): Requirement | undefined =>
  requirements.find(requirement => requirement.applies({ kind: kind as StudioNode['kind'], options: {} }));

/** Compares Infinity versions like '26.1.1' and '25.1.10' by number (missing parts count as 0). */
export function compareVersions(a: string, b: string): number {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference) return Math.sign(difference);
  }
  return 0;
}

/** Whether a patch meets a requirement's minimum. */
export const meets = (patch: string, requirement: Pick<Requirement, 'minPatch'>) => compareVersions(patch, requirement.minPatch) >= 0;

/** The requirements one component has (met or not). */
export const requirementsOf = (node: Pick<StudioNode, 'kind' | 'options'>) => requirements.filter(requirement => requirement.applies(node));

/** Fields the published form draws itself also in "Pega fields" mode: Pega's own field cannot do what was asked. */
export const templateDraws = (node: Pick<StudioNode, 'kind' | 'options'>) => requirementsOf(node).length > 0 || hidesTyping(node);

/** Every component whose requirement the patch does not meet. */
export function unmetRequirements(nodes: readonly StudioNode[], patch: string): Array<{ node: StudioNode; requirement: Requirement }> {
  return nodes.flatMap(node => requirementsOf(node).filter(requirement => !meets(patch, requirement)).map(requirement => ({ node, requirement })));
}

/** The note shown beside a choice that needs a newer server, e.g. "Infinity 26.1.1+". */
export const requirementNote = (requirement: Pick<Requirement, 'minPatch'>) => `Infinity ${requirement.minPatch}+`;
