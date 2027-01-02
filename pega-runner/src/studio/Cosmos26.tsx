// Pega pieces added to Cosmos in Infinity 26.1 (InlineEdit, ClassificationMarking 26.1.0; RelatedContentPanel 26.1.2),
// drawn with Pega's own components when this runner's Cosmos has them. The 25.1 runner's older Cosmos does not: those
// kinds then keep the studio look, like the published component would be refused for a 25.1 server.
import { useState } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import * as Cosmos from '@pega/cosmos-react-core';
import { FieldValueList, Input } from '@pega/cosmos-react-core';
import type { PreviewNode } from './ConstellationPreview';

type Any = (props: Record<string, unknown>) => ReactNode;
const pick = (name: string): Any | undefined => (Cosmos as unknown as Record<string, Any | undefined>)[name];
const InlineEdit = pick('InlineEdit');
const ClassificationMarking = pick('ClassificationMarking');
const RelatedContentPanel = pick('RelatedContentPanel');

const lines = (text: string) => text.split('\n').map(line => line.trim()).filter(Boolean);
const TONES: Record<string, [string, string]> = { red: ['#b42318', '#ffffff'], amber: ['#f5a623', '#171717'], green: ['#1a7f37', '#ffffff'], blue: ['#0761d1', '#ffffff'], grey: ['#52525b', '#ffffff'] };
/** "Label | Sample | .Property" → label, sample and the case property ('' when the line names none). */
const field = (entry: string) => { const parts = entry.split('|').map(part => part.trim()); const last = parts.length > 1 ? parts[parts.length - 1] : ''; const bound = /^(@P\s+)?\.[A-Za-z_][\w.]*$/.test(last); return { label: parts[0] ?? '', value: (bound ? parts.slice(1, -1) : parts.slice(1)).join(' | '), property: bound ? last.replace(/^@P\s+/, '').replace(/^\./, '') : '' }; };
/** The case properties an inline edit shows and changes (its lines' last column). */
export const inlineEditProperties = (item: Pick<PreviewNode, 'kind' | 'detail'>): string[] => (item.kind === 'inlineedit' ? lines(item.detail).map(field).map(entry => entry.property).filter(Boolean) : []);

/** Live on a case (runner): a line bound to a property shows the case value and its edit box starts with it ('' when
 *  empty, never the design's "—" sample); Submit writes the changed values through the step's writer, as the published
 *  component does with updateFieldValue (src/pega-cosmos.ts inlineEdit). Unbound lines keep their sample. */
export function InlineEditLive({ item, values, onValue }: { item: PreviewNode; values: Record<string, unknown>; onValue: (property: string, value: unknown) => void }) {
  const entries = lines(item.detail).map(field);
  const caseText = (property: string) => { const value = values[property]; return value === undefined || value === null || typeof value === 'object' ? '' : String(value); };
  const start = (entry: ReturnType<typeof field>) => (entry.property ? caseText(entry.property) : entry.value);
  const [draft, setDraft] = useState<string[] | null>(null);
  const Component = InlineEdit!;
  const form = <div style={{ display: 'grid', gap: 8 }}>{entries.map((entry, index) => <Input key={entry.label} label={entry.label} value={draft?.[index] ?? ''} readOnly={!entry.property} onChange={(event: ChangeEvent<HTMLInputElement>) => { const next = event.target.value; setDraft(current => (current ?? []).map((value, at) => (at === index ? next : value))); }} />)}</div>;
  const submit = () => {
    (draft ?? []).forEach((next, index) => {
      const entry = entries[index];
      if (!entry?.property || next === start(entry)) return;
      const numeric = typeof values[entry.property] === 'number' && next.trim() !== '' && Number.isFinite(Number(next));
      onValue(entry.property, numeric ? Number(next) : next);
    });
    setDraft(null);
  };
  return <Component contextualLabel={item.text} editForm={draft ? form : undefined} onEdit={() => setDraft(entries.map(start))} onCancel={() => setDraft(null)} onSubmit={submit}>
    <FieldValueList fields={entries.map(entry => ({ id: entry.label, name: entry.label, value: start(entry) || '—' }))} />
  </Component>;
}

/** Which of these kinds this runner can draw with Pega's own component. */
export const cosmos26Kinds: ReadonlySet<string> = new Set([
  ...(InlineEdit ? ['inlineedit'] : []), ...(ClassificationMarking ? ['classification'] : []), ...(RelatedContentPanel ? ['relatedcontent'] : []),
]);

function InlineEditPreview({ item }: { item: PreviewNode }) {
  const [values, setValues] = useState(() => lines(item.detail).map(field));
  // Cosmos shows the edit dialog whenever editForm is passed: pass it only while editing.
  const [draft, setDraft] = useState<string[] | null>(null);
  const Component = InlineEdit!;
  const form = <div style={{ display: 'grid', gap: 8 }}>{values.map((entry, index) => <Input key={entry.label} label={entry.label} value={draft?.[index] ?? ''} onChange={(event: ChangeEvent<HTMLInputElement>) => { const next = event.target.value; setDraft(current => (current ?? []).map((value, at) => (at === index ? next : value))); }} />)}</div>;
  return <Component contextualLabel={item.text} editForm={draft ? form : undefined} onEdit={() => setDraft(values.map(entry => entry.value))} onCancel={() => setDraft(null)}
    onSubmit={() => { setValues(current => current.map((entry, index) => ({ ...entry, value: draft?.[index] ?? entry.value }))); setDraft(null); }}>
    <FieldValueList fields={values.map(entry => ({ id: entry.label, name: entry.label, value: entry.value || '—' }))} />
  </Component>;
}

function RelatedPreview({ item }: { item: PreviewNode }) {
  const [collapsed, setCollapsed] = useState(item.options?.collapsed === true);
  const [title = '', ...body] = item.text.split('|').map(part => part.trim());
  const Component = RelatedContentPanel!;
  const primary = <div style={{ display: 'grid', gap: 6 }}><h3 style={{ margin: 0 }}>{title}</h3>{body.map(line => <p key={line} style={{ margin: 0 }}>{line}</p>)}</div>;
  const list = <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>{lines(item.detail).map(entry => { const [name = '', note = ''] = entry.split('|').map(part => part.trim()); return <li key={name}><strong>{name}</strong>{note ? ` · ${note}` : ''}</li>; })}</ul>;
  const heading = typeof item.options?.related === 'string' && item.options.related ? item.options.related : 'Related';
  return <Component primary={primary} secondary={{ label: heading, content: list, collapsed, onCollapse: setCollapsed }} />;
}

/** The kind drawn with Pega's own 26.1 component, or null when this runner's Cosmos does not have it. */
export function cosmos26(item: PreviewNode): ReactNode | null {
  if (!cosmos26Kinds.has(item.kind)) return null;
  if (item.kind === 'inlineedit') return <InlineEditPreview item={item} />;
  if (item.kind === 'relatedcontent') return <RelatedPreview item={item} />;
  const [background, color] = TONES[String(item.options?.tone)] ?? TONES.red;
  const Component = ClassificationMarking!;
  // Cosmos draws the bars position: fixed; the transform keeps them on this component instead of the whole screen.
  return <div style={{ transform: 'translateZ(0)', padding: '1.5rem 0', position: 'relative' }}>
    <Component label={item.text} background={background} color={color} height='1.5rem'>
      <div style={{ display: 'grid', gap: 6, padding: 12 }}>{lines(item.detail).map(line => <p key={line} style={{ margin: 0 }}>{line}</p>)}</div>
    </Component>
  </div>;
}
