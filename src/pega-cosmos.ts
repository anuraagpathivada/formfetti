// Pega pieces Pega added to Cosmos in Infinity 26.1 (src/pega-requirements.ts), embedded in published FORM templates
// as Pega's own components: InlineEdit (26.1.0), ClassificationMarking (26.1.0), RelatedContentPanel (26.1.2) and the
// case preview opening in PreviewPanel (26.1.0). Each is a small component file fed by the template's settings, like the
// gauge (src/pega-gauge.ts). The publish gate refuses them for an older server, so the Cosmos they import always has them.
import type { Design, StudioNode, TemplateOptions } from './studio.ts';
import { flatten } from './studio.ts';
import { fieldLine } from './edit-widget.ts';
import { BINDING, literal, nodeHash, property, styles } from './pega-components.ts';
import type { EmbeddedField } from './pega-fields.ts';

const lines = (text: string) => text.split('\n').map(line => line.trim()).filter(Boolean);
type Definition = [name: string, caption: string, format: string, value: string | number | boolean];

/** Whether a node is drawn by one of Pega's 26.1 components in a published template. */
export const cosmosKinds = (node: Pick<StudioNode, 'kind' | 'options'> & { property?: string }) =>
  node.kind === 'inlineedit' || node.kind === 'classification' || node.kind === 'relatedcontent' || (node.kind === 'casepreview' && node.options.panel === true && !node.property);

const TONES: Record<string, [string, string]> = { red: ['#b42318', '#ffffff'], amber: ['#f5a623', '#171717'], green: ['#1a7f37', '#ffffff'], blue: ['#0761d1', '#ffffff'], grey: ['#52525b', '#ffffff'] };

function embedded(node: StudioNode, colors: Record<string, string>, design: Design, prefix: string, definitions: Definition[], source: (componentName: string, names: Record<string, string>) => string, pconnect = false): EmbeddedField & { pconnect?: boolean } {
  const suffix = nodeHash(node.id), componentName = `Embedded${prefix}${suffix}`, sourceFile = `${componentName}.tsx`;
  const label = (node.text || node.name).split('|')[0].trim() || node.name;
  const propNames = Object.fromEntries(definitions.map(([name]) => [name, `${prefix.toLowerCase()}${suffix}${name[0].toUpperCase()}${name.slice(1)}`]));
  return {
    nodeId: node.id, componentName, sourceFile, propNames, label, pconnect,
    defaults: Object.fromEntries(definitions.map(([name, , , value]) => [propNames[name], value])),
    properties: definitions.map(([name, caption, format, value]) => property(propNames[name], `${label} — ${caption}`, format, value)),
    files: { [`${componentName}Styles.ts`]: styles(node, colors, design), [sourceFile]: source(componentName, propNames) },
  };
}

function classification(node: StudioNode, colors: Record<string, string>, design: Design) {
  const [background, color] = TONES[String(node.options.tone)] ?? TONES.red;
  // Bound to a case property (Data section → Pega property): the marking shows the case's value, the design's text until it has one.
  const bound = node.property.replace(/^\./, '');
  const definitions: Definition[] = [['label', 'marking', 'TEXT', node.text], ['content', 'marked text', 'TEXT', lines(node.detail).join('\n')], ...(bound ? [['value', 'marking from a case property', BINDING, `@P .${bound}`] as Definition] : [])];
  return embedded(node, colors, design, 'Marking', definitions, componentName => `import styled from 'styled-components';
import { ClassificationMarking } from '@pega/cosmos-react-core';
import StyledWrapper from './${componentName}Styles';

// Cosmos draws the marking's bars position: fixed (top and bottom of the screen, highest layer), which in a Pega form
// covered the step's Submit buttons. The transform makes this box their containing block: the bars mark the component.
const MarkedBox = styled.div\`
  transform: translateZ(0);
  padding: 1.5rem 0;
  position: relative;
\`;

// A bound setting comes typed string | number | boolean (the template's Props for any case property): a marking bound
// to a text property failed Pega's build (TS2322, live 2026-11-28 on 26.1.1, QA matrix design 5).
interface Props { label?: string; content?: string; value?: string | number | boolean | null }
export default function ${componentName}({ label = ${literal(node.text)}, content = ${literal(lines(node.detail).join('\n'))}, value }: Props) {
  const marking = value === undefined || value === null || String(value).trim() === '' ? label : String(value);
  const paragraphs = content.split('\\n').map(line => line.trim()).filter(Boolean);
  return <StyledWrapper>
    <MarkedBox className='studio-marking'>
      <ClassificationMarking label={marking} background='${background}' color='${color}' height='1.5rem'>
        <div className='studio-marked'>{paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}</div>
      </ClassificationMarking>
    </MarkedBox>
  </StyledWrapper>;
}
`);
}

function relatedContent(node: StudioNode, colors: Record<string, string>, design: Design) {
  const [title = '', ...body] = node.text.split('|').map(part => part.trim());
  const heading = typeof node.options.related === 'string' && node.options.related ? node.options.related : 'Related';
  return embedded(node, colors, design, 'Related', [
    ['title', 'title', 'TEXT', title], ['body', 'text', 'TEXT', body.join('\n')], ['heading', 'related heading', 'TEXT', heading],
    ['items', 'related items (Title | Note per line)', 'TEXT', lines(node.detail).join('\n')], ['collapsed', 'related items collapsed', 'BOOLEAN', node.options.collapsed === true],
  ], componentName => `import { useState } from 'react';
import { RelatedContentPanel } from '@pega/cosmos-react-core';
import StyledWrapper from './${componentName}Styles';

interface Props { title?: string; body?: string; heading?: string; items?: string; collapsed?: boolean | string }
export default function ${componentName}({ title = ${literal(title)}, body = ${literal(body.join('\n'))}, heading = ${literal(heading)}, items = ${literal(lines(node.detail).join('\n'))}, collapsed = ${node.options.collapsed === true} }: Props) {
  const [closed, setClosed] = useState(collapsed === true || collapsed === 'true');
  const related = items.split('\\n').map(line => line.split('|').map(part => part.trim())).filter(([name]) => name);
  const primary = <div className='studio-related-main'>
    <h3>{title}</h3>
    {body.split('\\n').filter(Boolean).map(line => <p key={line}>{line}</p>)}
  </div>;
  const list = <ul className='studio-related-list'>{related.map(([name, note]) => <li key={name}><strong>{name}</strong>{note && <span>{note}</span>}</li>)}</ul>;
  return <StyledWrapper>
    <RelatedContentPanel primary={primary} secondary={{ label: heading, content: list, collapsed: closed, onCollapse: setClosed }} />
  </StyledWrapper>;
}
`);
}

function previewPanel(node: StudioNode, colors: Record<string, string>, design: Design) {
  const [title = 'Case', id = '', status = ''] = node.text.split('|').map(part => part.trim());
  return embedded(node, colors, design, 'Preview', [
    ['title', 'title', 'TEXT', title], ['caseId', 'case ID', 'TEXT', id], ['status', 'status', 'TEXT', status],
    ['facts', 'key facts (Label | Value per line)', 'TEXT', lines(node.detail).join('\n')],
  ], componentName => `import { useState } from 'react';
import styled from 'styled-components';
import { Button, FieldValueList, PreviewPanel } from '@pega/cosmos-react-core';
import StyledWrapper from './${componentName}Styles';

// The panel is drawn outside the wrapper (Cosmos portals it), so it carries its own styles.
const PanelBody = styled.div\`
  padding: 2.75rem 1.25rem 1.25rem;
  display: grid;
  gap: 0.5rem;
  h3, p { margin: 0; }
\`;

interface Props { title?: string; caseId?: string; status?: string; facts?: string }
export default function ${componentName}({ title = ${literal(title)}, caseId = ${literal(id)}, status = ${literal(status)}, facts = ${literal(lines(node.detail).join('\n'))} }: Props) {
  const [open, setOpen] = useState(false);
  const rows = facts.split('\\n').map(line => line.split('|').map(part => part.trim())).filter(([name]) => name);
  const fields = [...(status ? [{ id: 'status', name: 'Status', value: status }] : []), ...rows.map(([name, value]) => ({ id: name, name, value: value || '—' }))];
  return <StyledWrapper>
    <Button variant='link' onClick={() => setOpen(true)}>{\`Preview \${title}\`}</Button>
    <PreviewPanel open={open} previewLabel={title} onAfterClose={() => setOpen(false)}>
      <PanelBody className='studio-preview-panel'>
        <h3>{title}</h3>
        {caseId && <p>{caseId}</p>}
        <FieldValueList fields={fields} />
      </PanelBody>
    </PreviewPanel>
  </StyledWrapper>;
}
`);
}

function inlineEdit(node: StudioNode, colors: Record<string, string>, design: Design) {
  const fields = lines(node.detail).map(fieldLine);
  const definitions: Definition[] = [['title', 'title', 'TEXT', node.text], ...fields.flatMap((field, index): Definition[] => [
    [`label${index}`, `field ${index + 1} label`, 'TEXT', field.label],
    [`value${index}`, `field ${index + 1} property`, BINDING, field.property ? `@P ${field.property}` : ''],
  ])];
  return embedded(node, colors, design, 'InlineEdit', definitions, componentName => `import { useState } from 'react';
import type { ChangeEvent } from 'react';
import { FieldValueList, InlineEdit, Input } from '@pega/cosmos-react-core';
import type { getPConnect as GetPConnect } from '@pega/pcore-pconnect-typedefs';
import StyledWrapper from './${componentName}Styles';

type Value = string | number | boolean | null | undefined;
interface Props { getPConnect: typeof GetPConnect; title?: string; values: Value[]; labels: string[]; settings: string[] }
const SAMPLES: string[] = ${literal(fields.map(field => field.value))};
const shown = (value: Value, index: number) => (value === null || value === undefined || value === '' ? SAMPLES[index] ?? '' : String(value));
const reference = (value: unknown) => (typeof value === 'string' && /^\\.?[A-Za-z_][\\w.]*$/.test(value) ? value : '');
/** Pega masks this property for this person (its field metadata says read-only): never editable, never written. */
const locked = (pConnect: any, path: string) => { try { return [pConnect.getFieldMetadata?.(path.replace(/^\\./, ''))].flat().some((entry: any) => entry?.isReadOnly === true); } catch { return false; } };
/** What the edit box starts with: a field bound to a case property starts with the case value ('' when empty), never the
 *  design's sample (live 2026-11-28: an empty Recipe summary opened as "—"); an unbound field keeps its sample. */
const start = (value: Value, index: number, bound: boolean) => {
  if (!bound) return shown(value, index);
  return value === null || value === undefined ? '' : String(value);
};

/** Pega's InlineEdit: the values, a pencil, and a small form whose Submit writes the changed values to the case. */
export default function ${componentName}({ getPConnect, title = ${literal(node.text)}, values, labels, settings }: Props) {
  const pConnect = getPConnect();
  const state = pConnect.getStateProps() as Record<string, unknown>;
  // Cosmos shows the edit dialog whenever editForm is passed, so it is passed only while editing (draft not null).
  const [draft, setDraft] = useState<string[] | null>(null);
  const [problem, setProblem] = useState('');
  const submit = () => {
    try {
      (draft ?? []).forEach((next, index) => {
        const path = reference(state[settings[index]]);
        if (!path || next === start(values[index], index, true) || locked(pConnect, path)) return;
        const numeric = typeof values[index] === 'number' && next.trim() !== '' && Number.isFinite(Number(next));
        pConnect.getActionsApi().updateFieldValue(path, numeric ? Number(next) : next);
      });
      setProblem('');
      setDraft(null);
    } catch (error: unknown) {
      setProblem(error instanceof Error ? error.message : 'The values could not be changed.');
    }
  };
  const change = (index: number) => (event: ChangeEvent<HTMLInputElement>) => {
    const next = event.target.value;
    setDraft(previous => (previous ?? []).map((value, at) => (at === index ? next : value)));
  };
  const form = <div className='studio-inline-form'>{labels.map((label, index) => <Input key={settings[index]} label={label} value={draft?.[index] ?? ''} readOnly={!reference(state[settings[index]]) || locked(pConnect, reference(state[settings[index]]))} onChange={change(index)} />)}</div>;
  return <StyledWrapper>
    <InlineEdit contextualLabel={title} editForm={draft ? form : undefined} onEdit={() => setDraft(labels.map((_, index) => start(values[index], index, !!reference(state[settings[index]]))))} onCancel={() => setDraft(null)} onSubmit={submit}>
      <FieldValueList fields={labels.map((label, index) => ({ id: settings[index], name: label, value: (reference(state[settings[index]]) ? start(values[index], index, true) : shown(values[index], index)) || '—' }))} />
    </InlineEdit>
    {problem && <p role='alert' className='studio-help'>{problem}</p>}
  </StyledWrapper>;
}
`, true);
}

/**
 * The 26.1 pieces of a design as embedded components. InlineEdit gets its values as arrays: the template passes
 * `values` / `labels` from its settings and `settings` (the setting names, so the component can read each bound path).
 */
export function exportEmbeddedCosmos(design: Design, colors: Record<string, string>, _options: TemplateOptions): Array<EmbeddedField & { pconnect?: boolean; arrays?: { values: string[]; labels: string[] } }> {
  return flatten(design.root).filter(cosmosKinds).map(node => {
    if (node.kind === 'classification') return classification(node, colors, design);
    if (node.kind === 'relatedcontent') return relatedContent(node, colors, design);
    if (node.kind === 'casepreview') return previewPanel(node, colors, design);
    const result = inlineEdit(node, colors, design);
    const count = lines(node.detail).length;
    const indexes = Array.from({ length: count }, (_, index) => index);
    return { ...result, arrays: { values: indexes.map(index => result.propNames[`value${index}`]), labels: indexes.map(index => result.propNames[`label${index}`]) } };
  });
}
