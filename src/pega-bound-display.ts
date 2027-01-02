// Display parts bound to a case property (product direction step 4, binding plan "value property"): metric, badge,
// progress bar and ring, counter, sentiment, avatar (name and photo), image, video, hero (banner image) and alert (tone)
// show the open case's value inside a published FORM template, drawn with Pega's own Cosmos components where Cosmos has
// one (Progress, Status, Avatar, Banner). Each is a small component fed by the template's settings ("@P .Property"
// bound in App Studio), like the gauge (src/pega-gauge.ts).
// Two more bindings that are not a value: a progress bar/ring showing the case's stage progress (drawn by the case-live
// runtime, src/runtime/StudioCaseLive.tsx, from the same caseInfo.stages the stages widget reads) and an empty state
// shown only while its list is empty (a wrapper around the designed empty state, `exportListEmpty`).
import type { Design, Kind, StudioNode, TemplateOptions } from './studio.ts';
import { flatten, propertyName } from './studio.ts';
import { isBindable } from './data-source.ts';
import { BINDING, literal, nodeHash, property, styles } from './pega-components.ts';
import type { EmbeddedField } from './pega-fields.ts';
import { STUDIO_DATA_TSX } from './runtime/studio-data-source.ts';

/** Display kinds that show a case property's value when the design binds one (Data section → Pega property). */
export const boundDisplayKinds: ReadonlySet<Kind> = new Set<Kind>(['metric', 'badge', 'progress', 'progressring', 'counter', 'sentiment', 'avatar', 'image', 'video', 'hero', 'alert']);

/** A property option as a property path: ".Photo", "@P .Photo" or "Photo" → "Photo" ('' when unset or invalid). */
export const optionProperty = (node: Pick<StudioNode, 'options'>, key: string): string => {
  const value = typeof node.options?.[key] === 'string' ? String(node.options[key]).trim().replace(/^@P\s+/, '').replace(/^\./, '') : '';
  return /^[A-Za-z_][\w.]{0,120}$/.test(value) ? value : '';
};
/** An avatar's photo: an optional second property holding the picture's https address (Data section → Photo property). */
export const photoPropertyOf = (node: Pick<StudioNode, 'kind' | 'options'>) => node.kind === 'avatar' ? optionProperty(node, 'photoProperty') : '';
/** A progress bar or ring that shows how far the open case is through its stages (Options → Stage progress of the case). */
export const isStageProgress = (node: Pick<StudioNode, 'kind' | 'options'>) => (node.kind === 'progress' || node.kind === 'progressring') && node.options?.stageProgress === true;

type BoundNode = Pick<StudioNode, 'kind' | 'property'> & { options?: StudioNode['options'] };
export const isBoundDisplay = (node: BoundNode) => boundDisplayKinds.has(node.kind) && !isStageProgress({ kind: node.kind, options: node.options ?? {} })
  && (!!node.property || !!photoPropertyOf({ kind: node.kind, options: node.options ?? {} }));

/** What the "Pega property" of a bound display means, per kind (the inspector's help under the field). */
export const boundDisplayHelp: Readonly<Partial<Record<Kind, string>>> = {
  image: 'Optional: a property holding the picture\'s https address; Pega and the exported app show the case\'s picture (the canvas keeps the sample).',
  video: 'Optional: a property holding the video\'s https address; Pega and the exported app play an .mp4/.webm/.ogg file from the case (any other https page opens as a link). The canvas keeps the sample.',
  hero: 'Optional: a property holding the banner picture\'s https address; Pega and the exported app show it above the banner\'s text (the canvas keeps the design).',
  avatar: 'Optional: a property holding the person\'s name; Pega and the exported app show it (the canvas keeps the sample).',
  alert: 'Optional: a property whose value picks the alert\'s tone (Options → Tones by value; without them Pega\'s usual status words decide, else the designed tone). The text keeps {.Property} placeholders.',
};

/** Badge and alert tones by value: "Approved=success, Rejected=urgent" in options.tones; without them Pega's usual status words decide. */
export function toneMap(node: Pick<StudioNode, 'options'>): Record<string, string> {
  const text = typeof node.options.tones === 'string' ? node.options.tones : '';
  return Object.fromEntries(text.split(/[\n,]/).map(line => line.split('=').map(part => part.trim())).filter(([value, tone]) => value && ['success', 'urgent', 'warn', 'pending', 'info'].includes(tone)));
}
/** Cosmos Banner variants (@pega/cosmos-react-core Banner.d.ts: urgent | warning | success | info) for the badge tones. */
const BANNER: Record<string, 'urgent' | 'warning' | 'success' | 'info'> = { success: 'success', urgent: 'urgent', warn: 'warning', pending: 'info', info: 'info' };
/** The alert's designed tone as a Banner variant (the studio's tones: green, amber, red, else information). */
export const designedBanner = (tone: string) => ({ green: 'success', amber: 'warning', red: 'urgent' } as const)[tone as 'green'] ?? 'info';
/** The alert's tones by value as Banner variants. */
export const alertTones = (node: Pick<StudioNode, 'options'>): Record<string, 'urgent' | 'warning' | 'success' | 'info'> =>
  Object.fromEntries(Object.entries(toneMap(node)).map(([value, tone]) => [value, BANNER[tone]]));

/** The bound display's label: its title text without "{.Property}" placeholders. */
const labelOf = (node: StudioNode) => (node.kind === 'metric' || node.kind === 'progressring' ? node.text : node.text || node.name).replace(/\{\.[^}]*\}/g, '').trim() || node.name;
/** The https rule every address from case data passes (as rich.ts safeUrl and the image kind). */
const HTTPS = "/^https:\\/\\/[^\\s\"'<>]+$/i";

/** The bound parts' styles: the part's box (pega-components styles) plus the bound pieces (no inline styles: strict CSP). */
function boundStyles(node: StudioNode, colors: Record<string, string>, design: Design): string {
  return styles(node, colors, design).replace(/\n`;\n$/, `
  &.studio-bound { display: flex; flex-direction: column; gap: .5rem; }
  &.studio-bound-plain { border: 0; padding: 0; background: none; }
  &.studio-bound-badge { align-items: flex-start; }
  &.studio-bound-avatar { flex-direction: row; align-items: center; gap: .75rem; }
  .studio-bound-label { font-size: .875em; opacity: .8; }
  .studio-bound-value { font-size: 1.75em; font-weight: 700; }
  .studio-bound-image, .studio-bound-video { display: block; max-width: 100%; border-radius: .5rem; }
  .studio-bound-video { width: 100%; background: #000; }
  .studio-bound-hero-image { display: block; width: 100%; max-height: 18rem; object-fit: cover; border-radius: .5rem; }
  .studio-bound-hero h2 { margin: 0; font-size: 1.75em; font-weight: 700; }
  .studio-bound-hero p { margin: 0; }
  .studio-bound-cta { align-self: flex-start; padding: .5rem 1rem; border-radius: .375rem; font-weight: 600; background: ${/^#[0-9a-f]{3,8}$/i.test(colors.primary ?? '') ? colors.primary : '#4f46e5'}; color: ${/^#[0-9a-f]{3,8}$/i.test(colors['primary-foreground'] ?? '') ? colors['primary-foreground'] : '#ffffff'}; }
\`;
`);
}

/** "{.Property}" in the design's words as the open case's value, in the user's language (as the template's own text). */
const WORDS = `/** The design's words in the user's language (Pega's localization) with "{.Property}" as the open case's value. */
function wordsOf(getPConnect: Props['getPConnect'], words: string): string {
  if (!words) return '';
  let pConnect: ReturnType<NonNullable<Props['getPConnect']>> | undefined;
  try { pConnect = getPConnect?.(); } catch { pConnect = undefined; }
  let local = words;
  try {
    const service = pConnect?.getLocalizationService() as { getLocalizedText?: (phrase: string) => string } | undefined;
    if (service?.getLocalizedText) local = service.getLocalizedText(words) || words;
  } catch { local = words; }
  return local.replace(/\\{\\.[A-Za-z_][\\w.]*\\}/g, (found: string) => {
    try {
      const value: unknown = pConnect?.getValue(\`.\${found.slice(2, -1)}\`);
      return value === undefined || value === null || typeof value === 'object' ? '' : String(value);
    } catch { return ''; }
  });
}
`;

function source(node: StudioNode, componentName: string): string {
  // Pega's lint: a blank line after the imports, no unused helpers, no nested ternaries.
  const imports = (cosmos: string, pconnect = false) => `${cosmos ? `import { ${cosmos} } from '@pega/cosmos-react-core';\n` : ''}${pconnect ? "import type { getPConnect as GetPConnect } from '@pega/pcore-pconnect-typedefs';\n" : ''}import StyledWrapper from './${componentName}Styles';\n\n`;
  const props = `interface Props { value?: string | number | boolean | null; label?: string }\n`;
  const text = `const text = (value: Props['value']): string => (value === null || value === undefined ? '' : String(value));\n`;
  const number = `const number = (value: Props['value']): number => (value === '' || value === null || value === undefined ? NaN : Number(value));\n`;
  const open = `export default function ${componentName}({ value, label = ${literal(labelOf(node))} }: Props) {\n`;
  switch (node.kind) {
    case 'progress': case 'progressring': return `${imports('Progress')}${props}${number}/** A share (0.75) or a percentage (75), kept between 0 and 100. */
function percentOf(shown: number): number {
  if (!Number.isFinite(shown)) return 0;
  const scaled = shown > 0 && shown < 1 ? shown * 100 : shown;
  return Math.max(0, Math.min(100, scaled));
}
${open}  const shown = number(value);
  const percent = percentOf(shown);
  return <StyledWrapper className='studio-bound'>
    <span className='studio-bound-label'>{label}</span>
    <Progress variant='${node.kind === 'progressring' ? 'ring' : 'bar'}' placement='block' value={percent} message={\`\${label}: \${Math.round(percent)}%\`} />
    {!Number.isFinite(shown) && <p className='studio-help' role='status'>No value on the case yet.</p>}
  </StyledWrapper>;
}
`;
    case 'badge': return `${imports('Status')}${props}${text}type Tone = 'success' | 'urgent' | 'warn' | 'pending' | 'info';
const TONES: Record<string, Tone> = ${literal(toneMap(node))};
const WORDS: Array<[RegExp, Tone]> = [[/reject|fail|overdue|error|cancel|urgent|withdraw|denied|declin|disapprov|invalid|abandon|revok|fraud/i, 'urgent'], [/\\b(in|un|not( yet)?[ -]?)(active|complete|resolved|approved|valid)|duplicate/i, 'pending'], [/resolved|complete|approved|closed|done|valid|yes/i, 'success'], [/pending|wait|review|hold/i, 'pending'], [/new|open/i, 'info']];
/** Without a tone list: Pega's usual status words. */
const guess = (shown: string): Tone => WORDS.find(([words]) => words.test(shown))?.[1] ?? 'warn';
${open}  const shown = text(value);
  if (!shown) return <StyledWrapper className='studio-bound studio-bound-plain'><span className='studio-help'>—</span></StyledWrapper>;
  return <StyledWrapper className='studio-bound studio-bound-plain studio-bound-badge'><Status variant={TONES[shown] ?? guess(shown)} aria-label={\`\${label}: \${shown}\`}>{shown}</Status></StyledWrapper>;
}
`;
    // A person: the name from the case (Pega property) and, with Data section → Photo property, their picture (Cosmos Avatar
    // imageSrc, @pega/cosmos-react-core Avatar.d.ts; https only, else the initials).
    case 'avatar': return `${imports('Avatar')}interface Props { value?: string | number | boolean | null; label?: string; photo?: string | number | boolean | null }
${text}${open.replace('{ value, label', '{ value, photo, label')}  const shown = text(value).trim();
  const picture = text(photo).trim();
  const imageSrc = ${HTTPS}.test(picture) ? picture : undefined;
  if (!shown && !imageSrc) return <StyledWrapper className='studio-bound'><span className='studio-help' aria-label={label}>—</span></StyledWrapper>;
  return <StyledWrapper className='studio-bound studio-bound-avatar'><Avatar name={shown || label} imageSrc={imageSrc} size='m' />{shown && <span>{shown}</span>}</StyledWrapper>;
}
`;
    case 'image': return `${imports('')}${props}${text}${open}  const shown = text(value).trim();
  // Only https addresses (no data: or javascript: URLs from the case).
  if (${HTTPS}.test(shown)) return <StyledWrapper className='studio-bound'><img className='studio-bound-image' src={shown} alt={label} /></StyledWrapper>;
  return <StyledWrapper className='studio-bound'><p className='studio-help' role='status'>{shown ? 'The image address must start with https://.' : 'No image on the case yet.'}</p></StyledWrapper>;
}
`;
    // A video from the case: an https .mp4/.webm/.ogg file plays here (as the studio's video, rich.ts); any other https
    // address (a video page) opens as a link: no frames (Pega's strict content security policy).
    case 'video': return `${imports('')}${props}${text}const CONTROLS = ${node.options.controls !== false};
${open}  const shown = text(value).trim();
  if (!${HTTPS}.test(shown)) return <StyledWrapper className='studio-bound'><p className='studio-help' role='status'>{shown ? 'The video address must start with https://.' : 'No video on the case yet.'}</p></StyledWrapper>;
  if (/\\.(mp4|webm|ogg)([?#]|$)/i.test(shown)) {
    return <StyledWrapper className='studio-bound'>
      <video className='studio-bound-video' src={shown} controls={CONTROLS} aria-label={label}><track kind='captions' /></video>
    </StyledWrapper>;
  }
  return <StyledWrapper className='studio-bound'><a href={shown} target='_blank' rel='noreferrer noopener'>{label}</a></StyledWrapper>;
}
`;
    // A banner whose picture is a case property: the picture (https only) above the designed heading, text and call to
    // action ("{.Property}" in them is the case's value). Clicking it runs "When clicked" (the template wraps it).
    case 'hero': {
      const [body = '', cta = ''] = node.detail.split('\n').map(line => line.trim()).filter(Boolean);
      return `${imports('', true)}interface Props { value?: string | number | boolean | null; label?: string; getPConnect?: typeof GetPConnect }
${text}const HEADING = ${literal(node.text)};
const BODY = ${literal(body)};
const CTA = ${literal(node.options.cta === false ? '' : cta || 'Get started')};
${WORDS}
export default function ${componentName}({ value, label = ${literal(labelOf(node))}, getPConnect }: Props) {
  const shown = text(value).trim();
  const picture = ${HTTPS}.test(shown) ? shown : '';
  return <StyledWrapper className='studio-bound studio-bound-hero'>
    {picture && <img className='studio-bound-hero-image' src={picture} alt={label} />}
    <h2>{wordsOf(getPConnect, HEADING)}</h2>
    {BODY && <p>{wordsOf(getPConnect, BODY)}</p>}
    {CTA && <span className='studio-bound-cta'>{wordsOf(getPConnect, CTA)}</span>}
  </StyledWrapper>;
}
`;
    }
    // An alert whose tone follows a case property: Options → Tones by value first, then Pega's usual status words, else
    // the designed tone. Drawn with Cosmos Banner (variants urgent | warning | success | info, Banner.d.ts).
    case 'alert': return `${imports('Banner', true)}type Variant = 'urgent' | 'warning' | 'success' | 'info';
interface Props { value?: string | number | boolean | null; label?: string; getPConnect?: typeof GetPConnect }
${text}const TONES: Record<string, Variant> = ${literal(alertTones(node))};
const DESIGNED: Variant = ${literal(designedBanner(node.tone))};
const WORDS: Array<[RegExp, Variant]> = [[/reject|fail|overdue|error|cancel|urgent|withdraw|denied|declin|disapprov|invalid|abandon|revok|fraud/i, 'urgent'], [/\\b(in|un|not( yet)?[ -]?)(active|complete|resolved|approved|valid)|duplicate/i, 'warning'], [/resolved|complete|approved|closed|done|valid|yes/i, 'success'], [/pending|wait|review|hold/i, 'warning']];
const HEADING = ${literal(node.text)};
const MESSAGE = ${literal(node.detail)};
${WORDS}
/** The tone for the case's value: the design's list, then Pega's usual status words, else the designed tone. */
function variantOf(shown: string): Variant {
  if (TONES[shown]) return TONES[shown];
  return (shown && WORDS.find(([words]) => words.test(shown))?.[1]) || DESIGNED;
}
export default function ${componentName}({ value, label = ${literal(labelOf(node))}, getPConnect }: Props) {
  const heading = wordsOf(getPConnect, HEADING) || label;
  const message = wordsOf(getPConnect, MESSAGE);
  return <StyledWrapper className='studio-bound studio-bound-plain'>
    <Banner variant={variantOf(text(value).trim())} headingText={heading} messages={[message || heading]} />
  </StyledWrapper>;
}
`;
    case 'sentiment': return `${imports('Status')}${props}${number}/** A score from -1 to 1 (or -100 to 100) as a word and a tone. */
function moodOf(score: number): ['Positive' | 'Negative' | 'Neutral', 'success' | 'urgent' | 'info'] {
  const scaled = Math.abs(score) > 1 ? score / 100 : score;
  if (scaled > 0.25) return ['Positive', 'success'];
  if (scaled < -0.25) return ['Negative', 'urgent'];
  return ['Neutral', 'info'];
}
${open}  const shown = number(value);
  if (!Number.isFinite(shown)) return <StyledWrapper className='studio-bound'><span className='studio-bound-label'>{label}</span><span className='studio-help'>—</span></StyledWrapper>;
  const [word, tone] = moodOf(shown);
  return <StyledWrapper className='studio-bound'><span className='studio-bound-label'>{label}</span><Status variant={tone}>{word}</Status></StyledWrapper>;
}
`;
    default: return `${imports('')}${props}${text}/** Numbers in the user's format; text as it is; an empty value as a dash. */
function shownOf(value: Props['value']): string {
  if (typeof value === 'number' && Number.isFinite(value)) return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);
  return text(value) || '—';
}
${open}  return <StyledWrapper className='studio-bound studio-bound-${node.kind}'>
    <span className='studio-bound-label'>{label}</span>
    <strong className='studio-bound-value' aria-live='polite'>{shownOf(value)}</strong>
  </StyledWrapper>;
}
`;
  }
}

/** One embedded component per bound display part, with its property and label as template settings. */
export function exportEmbeddedBound(design: Design, colors: Record<string, string>, _options: TemplateOptions): Array<EmbeddedField & { pconnect?: boolean }> {
  return flatten(design.root).filter(isBoundDisplay).map(node => {
    const suffix = nodeHash(node.id), componentName = `EmbeddedBound${suffix}`, sourceFile = `${componentName}.tsx`;
    const label = labelOf(node);
    const photo = photoPropertyOf(node);
    const definitions: [string, string, string, string][] = [
      ['value', node.kind === 'avatar' ? 'name property' : node.kind === 'hero' ? 'picture property' : node.kind === 'alert' ? 'tone property' : 'case property', BINDING, node.property ? `@P .${propertyName(node)}` : ''],
      ['label', 'label', 'TEXT', label],
      ...(photo ? [['photo', 'photo property', BINDING, `@P .${photo}`] as [string, string, string, string]] : []),
    ];
    const propNames = Object.fromEntries(definitions.map(([name]) => [name, `bound${suffix}${name[0].toUpperCase()}${name.slice(1)}`]));
    return {
      nodeId: node.id, componentName, sourceFile, propNames, label,
      // Hero and alert fill "{.Property}" in their words and localize them through Pega's PConnect.
      pconnect: node.kind === 'hero' || node.kind === 'alert',
      defaults: Object.fromEntries(definitions.map(([name, , , value]) => [propNames[name], value])),
      properties: definitions.map(([name, caption, format, value]) => property(propNames[name], `${label} — ${caption}`, format, value)),
      files: { [`${componentName}Styles.ts`]: boundStyles(node, colors, design), [sourceFile]: source(node, componentName) },
    };
  });
}

// ── An empty state shown only while its list is empty ────────────────────────────────────────────────────────────────
/** Options → "Shown when this list is empty": a page list property (".Orders") or the data page (D_…) of a list or table
 *  in this design. '' when unset. */
export const emptyListOf = (node: Pick<StudioNode, 'kind' | 'options'>): string => {
  if (node.kind !== 'empty') return '';
  const value = typeof node.options?.emptyWhen === 'string' ? node.options.emptyWhen.trim().replace(/^@P\s+/, '') : '';
  if (/^D_[A-Za-z0-9_]{1,100}$/.test(value)) return value;
  return /^\.?[A-Za-z_][\w.]{0,120}$/.test(value) ? `.${value.replace(/^\./, '')}` : '';
};
/** The design's list or table bound to that data page (the empty state loads the same page with the same parameters). */
export const emptyDataNode = (design: Design, node: StudioNode): StudioNode | undefined => {
  const list = emptyListOf(node);
  return list.startsWith('D_') ? flatten(design.root).find(item => isBindable(item.kind) && item.source?.dataPage === list) : undefined;
};
/** An empty state that follows a list: a page list property, or a data page another part of this design shows. */
export const isListEmpty = (design: Design, node: StudioNode): boolean => {
  const list = emptyListOf(node);
  return !!list && (list.startsWith('.') || !!emptyDataNode(design, node));
};

/**
 * Wrappers around designed empty states that follow a list (template settings: the list property, or the data page and
 * its parameters). The template draws the empty state as designed inside the wrapper; the wrapper shows it only when
 * the list has no rows:
 *  - a page list: getPConnect().getValue(".List") (a list the view references comes as an array, [] at least: seen live
 *    2026-11-26, pega-runner/src/studio/StudioTemplate.tsx writeReferenceList); anything but rows counts as empty;
 *  - a data page: PCore.getDataPageUtils().getDataAsync(name, context, parameters), the call the template's own data
 *    components make (src/pega-data.ts), with "@P" parameters resolved by the shared data runtime; shown once it answered
 *    with no rows (never while loading or after an error: the list itself shows those).
 */
export function exportListEmpty(design: Design, _colors: Record<string, string>, _options: TemplateOptions): Array<EmbeddedField & { pconnect: true; wrapper: true }> {
  // Only the data page mode in a Pega template: a page list (".Orders") as a property setting made Pega 26.1.1 refuse to
  // load the step (500 "Execution error"; App Studio: "This Rule is no longer valid" on that setting; seen live
  // 2026-11-28, QA matrix design 2). Pega's own list settings use a data page (React SDK DynamicTabs: referenceList,
  // CONTENTPICKERSOURCE), so a page list empty state is drawn as designed there; Run in Pega and the exported app follow it.
  return flatten(design.root).filter(node => isListEmpty(design, node) && !!emptyDataNode(design, node)).map(node => {
    const suffix = nodeHash(node.id), componentName = `EmbeddedEmpty${suffix}`, sourceFile = `${componentName}.tsx`;
    const label = node.text || node.name;
    const list = emptyListOf(node);
    const data = emptyDataNode(design, node);
    const definitions: [string, string, string, string][] = data
      ? [['dataPage', 'shown when this data page has no rows', 'TEXT', list], ['parameters', 'data page parameters (JSON)', 'TEXT', data.source?.parameters ?? '']]
      : [['list', 'shown when this list is empty', BINDING, `@P ${list}`]];
    const propNames = Object.fromEntries(definitions.map(([name]) => [name, `empty${suffix}${name[0].toUpperCase()}${name.slice(1)}`]));
    const head = `import type { ReactNode } from 'react';
import type { getPConnect as GetPConnect } from '@pega/pcore-pconnect-typedefs';
${data ? "import { resolveParameters, useDataRows, withCaseInfo } from './StudioData';\n" : ''}
`;
    const body = data ? `interface Props { getPConnect: typeof GetPConnect; dataPage?: string; parameters?: string; children?: ReactNode }

/** The designed empty state, shown once the data page answered with no rows (as the list bound to it shows them). */
export default function ${componentName}({ getPConnect, dataPage = ${literal(list)}, parameters = ${literal(data.source?.parameters ?? '')}, children }: Props) {
  const context = getPConnect().getContextName();
  const name = dataPage.trim();
  let resolved: { params: Record<string, string | number | null>; missing: string[] } = { params: {}, missing: [] };
  let problem = false;
  try { resolved = resolveParameters(parameters, withCaseInfo(path => getPConnect().getValue(\`.\${path}\`), key => getPConnect().getValue(\`caseInfo.\${key}\`))); } catch { problem = true; }
  const ready = !!name && !problem && !resolved.missing.length;
  const load = ready ? async () => {
    const response = await PCore.getDataPageUtils().getDataAsync(name, context, resolved.params);
    if (!Array.isArray(response?.data)) throw new Error(\`\${name} did not return a list.\`);
    return response.data as unknown[];
  } : null;
  const state = useDataRows(load, JSON.stringify([context, name, resolved.params]), []);
  if (!ready || state.status !== 'ready' || state.rows.length > 0) return null;
  return <div className='studio-list-empty'>{children}</div>;
}
` : `interface Props { getPConnect: typeof GetPConnect; list?: unknown; children?: ReactNode }

/** The designed empty state, shown while the list has no rows (anything but rows counts as empty). */
export default function ${componentName}({ getPConnect, list, children }: Props) {
  let rows: unknown = list;
  if (!Array.isArray(rows)) {
    try { rows = getPConnect().getValue(${literal(list)}); } catch { rows = undefined; }
  }
  if (Array.isArray(rows) && rows.length > 0) return null;
  return <div className='studio-list-empty'>{children}</div>;
}
`;
    return {
      nodeId: node.id, componentName, sourceFile, propNames, label, pconnect: true, wrapper: true,
      defaults: Object.fromEntries(definitions.map(([name, , , value]) => [propNames[name], value])),
      properties: definitions.map(([name, caption, format, value]) => property(propNames[name], `${label} — ${caption}`, format, value)),
      files: { [sourceFile]: `${head}${body}`, ...(data ? { 'StudioData.tsx': STUDIO_DATA_TSX } : {}) },
    };
  });
}

// ── The exported app (src/react-export.ts) ───────────────────────────────────────────────────────────────────────────
// Bound parts read the open case through the view's read() (values entered here, else the case) and fill "{.Property}"
// with fill(); addresses from case data pass httpsOf (https only). Library-neutral markup with the app's utilities.

/** Helpers the view gets once when it draws a bound video, hero, avatar, alert or map. */
export const EXPORTED_BOUND_HELPERS = String.raw`/** An https address from case data, else '' (no data: or javascript: URLs). */
const httpsOf = (value: unknown): string => { const text = String(value ?? '').trim(); return /^https:\/\/[^\s"'<>]+$/i.test(text) ? text : ''; };
/** An alert's tone for a case value: the design's tones by value, then Pega's usual status words, else the designed tone. */
function alertTone(value: unknown, tones: Record<string, string>, designed: string): string {
  const text = String(value ?? '').trim();
  if (tones[text]) return tones[text];
  const words: Array<[RegExp, string]> = [[/reject|fail|overdue|error|cancel|urgent|withdraw|denied|declin|disapprov|invalid|abandon|revok|fraud/i, 'urgent'], [/\b(in|un|not( yet)?[ -]?)(active|complete|resolved|approved|valid)|duplicate/i, 'warning'], [/resolved|complete|approved|closed|done|valid|yes/i, 'success'], [/pending|wait|review|hold/i, 'warning']];
  return (text && words.find(([pattern]) => pattern.test(text))?.[1]) || designed;
}
const ALERT_TONES: Record<string, string> = { success: 'border-success/40 bg-success/10', urgent: 'border-destructive/40 bg-destructive/10', warning: 'border-amber-500/40 bg-amber-500/10', info: 'border-primary/30 bg-primary/5' };
/** A location as Pega's Location field keeps it (an address, or "lat, lng" when it saves coordinates: react-sdk-components
 *  field/Location): the text, an OpenStreetMap link and, for coordinates, an OpenStreetMap embed. null when there is none. */
function placeOf(value: unknown, zoom: number): { text: string; href: string; embed: string } | null {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const match = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.exec(text);
  const lat = match ? Number(match[1]) : NaN;
  const lon = match ? Number(match[2]) : NaN;
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return { text, href: 'https://www.openstreetmap.org/search?query=' + encodeURIComponent(text), embed: '' };
  const span = 360 / 2 ** zoom;
  const bbox = [lon - span, lat - span / 2, lon + span, lat + span / 2].map(edge => edge.toFixed(5)).join(',');
  return { text, href: 'https://www.openstreetmap.org/?mlat=' + lat + '&mlon=' + lon + '#map=' + zoom + '/' + lat + '/' + lon, embed: 'https://www.openstreetmap.org/export/embed.html?bbox=' + bbox + '&layer=mapnik&marker=' + lat + ',' + lon };
}
`;

/** An empty state following a data page in the exported app: shown once the page answered with no rows (the DX
 *  data_views call the view's BoundData makes; it uses BoundData's helpers, which the bound list or table brings). */
export const EXPORTED_LIST_EMPTY = String.raw`/** The designed empty state, shown once its data page answered with no rows (never while loading or after an error). */
function ListEmpty({ dataPage, parameters, values, call, children }: { dataPage: string; parameters: string; values: Record<string, unknown>; call?: DxCall; children: import('react').ReactNode }) {
  const { params, missing } = resolveParameters(parameters, path => valueOf({}, values, path));
  const caller = call ?? (token ? dxCall(token) : undefined);
  const load = caller && !missing.length ? async () => {
    const response = await caller('POST', 'data_views/' + encodeURIComponent(dataPage), { dataViewParameters: params, paging: { pageNumber: 1, pageSize: 1 } });
    if (response.status < 200 || response.status >= 300) throw new Error(dataPage + ': HTTP ' + response.status);
    return Array.isArray(response.data?.data) ? response.data.data : [];
  } : null;
  const state = useDataRows(load, JSON.stringify([dataPage, params]), []);
  return load && state.status === 'ready' && state.rows.length === 0 ? <>{children}</> : null;
}
`;

const js = (text: string) => JSON.stringify(text);
const wordsJsx = (text: string) => /\{\.[A-Za-z_][\w.]*\}/.test(text) ? `fill(${js(text)})` : js(text);

/** The exported app's JSX for a bound video, hero, avatar or alert, and a map bound to a location property ('' for other
 *  parts: the exporter draws those). style = the part's style attribute (react-export styleOf). */
export function exportedBound(item: StudioNode, style: string): string {
  const read = item.property ? `read(${js(propertyName(item))})` : 'undefined';
  const label = js((item.text || item.name).replace(/\{\.[^}]*\}/g, '').trim() || item.name);
  if (item.kind === 'map' && item.property) {
    const zoom = Math.max(3, Math.min(18, Number(item.options.zoom) || 13));
    const frame = item.options.live === true ? `{place.embed ? <iframe title={${label}} src={place.embed} className="aspect-video w-full rounded-lg border" loading="lazy" /> : null}` : '';
    return `<div${style}>{(() => { const place = placeOf(${read}, ${zoom}); if (!place) return <p className="text-sm text-muted-foreground">No location on the case yet.</p>; return <div className="grid gap-2">${frame}<p className="m-0 flex flex-wrap items-center justify-between gap-2 text-sm"><span>{place.text}</span><a href={place.href} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-4">Open in map</a></p></div>; })()}</div>`;
  }
  if (!isBoundDisplay(item)) return '';
  switch (item.kind) {
    case 'video': return `<div${style}>{(() => { const url = httpsOf(${read}); if (!url) return <p className="text-sm text-muted-foreground">No video on the case yet.</p>; return ${String.raw`/\.(mp4|webm|ogg)([?#]|$)/i`}.test(url) ? <video src={url} controls={${item.options.controls !== false}} className="aspect-video w-full rounded-lg border bg-black" aria-label={${label}} /> : <a href={url} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-primary underline underline-offset-4">{${label}}</a>; })()}</div>`;
    case 'hero': {
      const [body = '', cta = ''] = item.detail.split('\n').map(line => line.trim()).filter(Boolean);
      const center = item.options.align === 'center';
      const button = item.options.cta === false ? '' : `<span className="inline-flex h-10 w-fit items-center rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground shadow-sm">{${wordsJsx(cta || 'Get started')}}</span>`;
      return `<div${style}><section className="grid gap-4 rounded-xl px-8 py-12 ${item.options.gradient === false ? 'bg-muted/50' : 'bg-gradient-to-br from-primary/15 via-background to-accent'}${center ? ' justify-items-center text-center' : ''}">{httpsOf(${read}) && <img src={httpsOf(${read})} alt={${label}} className="max-h-72 w-full rounded-lg object-cover" onError={event => { event.currentTarget.hidden = true; }} />}<h2 className="m-0 max-w-2xl text-3xl font-bold tracking-tight">{${wordsJsx(item.text)}}</h2>${body ? `<p className="m-0 max-w-xl text-base text-muted-foreground">{${wordsJsx(body)}}</p>` : ''}${button}</section></div>`;
    }
    case 'avatar': {
      const photo = photoPropertyOf(item);
      const name = item.property ? `String(${read} ?? '').trim()` : wordsJsx(item.text);
      return `<div${style}>{(() => { const name = ${name}; const photo = ${photo ? `httpsOf(read(${js(photo)}))` : "''"}; const initials = name.split(' ').filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase(); return <div className="flex items-center gap-3">{photo ? <img src={photo} alt={name || ${label}} className="size-10 rounded-full object-cover" onError={event => { event.currentTarget.hidden = true; }} /> : <span className="flex size-10 items-center justify-center rounded-full bg-muted text-sm font-medium" aria-hidden="true">{initials || '?'}</span>}<div className="grid"><span className="text-sm font-medium">{name || '—'}</span>${item.detail ? `<span className="text-sm text-muted-foreground">{${wordsJsx(item.detail)}}</span>` : ''}</div></div>; })()}</div>`;
    }
    case 'alert': return `<div${style}><div role="alert" className={'grid gap-1 rounded-lg border px-4 py-3 ' + ALERT_TONES[alertTone(${read}, ${JSON.stringify(alertTones(item))}, ${js(designedBanner(item.tone))})]}><strong className="text-sm font-semibold">{${wordsJsx(item.text)}}</strong>${item.detail ? `<p className="m-0 text-sm">{${wordsJsx(item.detail)}}</p>` : ''}</div></div>`;
    default: return '';
  }
}
