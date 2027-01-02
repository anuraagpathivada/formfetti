// Rich studio components drawn with Pega's own Constellation components (@pega/cosmos-react-core and
// @pega/cosmos-react-work), from the same sample text the studio uses (see src/rich.ts in the studio).
// Kinds without a Cosmos equivalent return null and the preview falls back to the studio's own look.
import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  Avatar, Breadcrumbs, Button, Card, CardContent, EmptyState, FieldValueList, FileInput, Image, LineSkeleton, Pagination,
  ParagraphSkeleton, Progress, Rating, SearchInput, StandardTree, Status, SummaryList, Table, Tag, Text
} from '@pega/cosmos-react-core';
import type { StandardTreeNode } from '@pega/cosmos-react-core';
import { Stages, Tasks } from '@pega/cosmos-react-work';
import type { PreviewNode } from './ConstellationPreview';
import { cosmos26, cosmos26Kinds } from './Cosmos26';
import { AppMenu, Calendar, Carousel, Chart, Gauge, MapView, Pulse, Range, RelatedCases, Video } from './ConstellationMedia';

/** Kinds that render with Cosmos components here; every other rich kind keeps the studio look. */
export const cosmosRichKinds: ReadonlySet<string> = new Set([
  'datatable', 'stat', 'list', 'breadcrumb', 'pagination', 'rating', 'tags', 'search', 'skeleton', 'empty', 'fileupload',
  'progressring', 'tree', 'details', 'casesummary', 'stages', 'todo', 'attachments',
  // Built from Cosmos primitives (Card, Text, Button, Image), as Constellation would compose them.
  'image', 'hero', 'quicklinks', 'stepper', 'kanban',
  // Composed from Cosmos parts and the Cosmos palette (ConstellationMedia.tsx).
  'chart', 'gauge', 'calendar', 'carousel', 'video', 'map', 'range', 'pulse', 'relatedcases', 'appnav',
  // Pega's 26.1 pieces, where this runner's Cosmos has them (Cosmos26.tsx).
  ...cosmos26Kinds,
]);

/** Only https images (as the studio's safeUrl): anything else keeps the studio look. */
// https addresses, or an image uploaded into the design (embedded png/jpeg/webp/gif).
const httpsUrl = (text: string) => { const value = text.trim(); if (value.length <= 500_000 && /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/]+=*$/i.test(value)) return value; try { const url = new URL(value); return url.protocol === 'https:' ? url.href : ''; } catch { return ''; } };

const lines = (text: string) => text.split('\n').map(item => item.trim()).filter(Boolean);
const pair = (entry: string, separator = '|') => { const [a = '', ...rest] = entry.split(separator); return [a.trim(), rest.join(separator).trim()] as const; };
// "Label | Sample | .Property": the property names what an exported app shows live; the preview shows the sample.
const withoutProperty = (entry: string) => entry.replace(/\s*\|\s*(@P\s+)?\.[A-Za-z_][\w.]*\s*$/, '');
const parts = (entry: string) => entry.split('|').map(part => part.trim());
/** Fixed choices: "label" or "label|value" — the label shown (as Pega's fixed choices). */
const choiceLabel = (entry: string) => { const at = entry.indexOf('|'); return (at < 0 ? entry : entry.slice(0, at)).trim(); };
const option = (item: PreviewNode, key: string) => item.options?.[key];
const label = (item: PreviewNode) => item.text && <Text variant='h3'>{item.text}{item.required && <span aria-hidden='true' className='cp-required'> *</span>}</Text>;

/** Same keyword rule as the studio's status badges (rich.ts statusTone). */
export function statusVariant(value: string): 'success' | 'warn' | 'urgent' | 'pending' | 'info' {
  if (/^(active|approved|resolved|complete|completed|done|paid|open)$/i.test(value)) return 'success';
  if (/^(pending|review|in review|waiting|on hold|draft)$/i.test(value)) return 'warn';
  if (/^(closed|rejected|failed|overdue|cancelled|blocked)$/i.test(value)) return 'urgent';
  return 'info';
}

/** A table's cell colours (parsed by the studio, constellation-preview.ts: rich.ts cellToneRules): the first rule of the
 *  cell's column that matches, an exact value (any case) or a number comparison. */
type ToneRule = { column: string; op: string; value: string; tone: 'success' | 'warn' | 'urgent' | 'pending' | 'info' };
export function toneRules(item: PreviewNode): ToneRule[] {
  try {
    const parsed: unknown = JSON.parse(String(option(item, 'cellToneRules') ?? '[]'));
    return Array.isArray(parsed) ? parsed.filter((rule): rule is ToneRule => !!rule && typeof rule === 'object' && typeof rule.column === 'string' && typeof rule.value === 'string' && ['=', '>', '<', '>=', '<='].includes(rule.op) && ['success', 'warn', 'urgent', 'pending', 'info'].includes(rule.tone) && (rule.op === '=' || (rule.value.trim() !== '' && Number.isFinite(Number(rule.value))))) : [];
  } catch { return []; }
}
export function cellVariant(rules: readonly ToneRule[], column: string, value: string): ToneRule['tone'] | undefined {
  const text = value.trim();
  const number = Number(text.replace(/[,\s]/g, ''));
  return rules.find(rule => {
    if (rule.column.trim().toLowerCase() !== column.trim().toLowerCase() || !text) return false;
    if (rule.op === '=') return rule.value.toLowerCase() === text.toLowerCase();
    if (Number.isNaN(number)) return false;
    const limit = Number(rule.value);
    if (rule.op === '>') return number > limit;
    if (rule.op === '<') return number < limit;
    return rule.op === '>=' ? number >= limit : rule.op === '<=' && number <= limit;
  })?.tone;
}

/** The icon beside a coloured cell ("Icons with the colours"; the same Lucide shapes as rich.ts cellToneIcon and
 *  StudioData's TONE_ICON). */
const TONE_PATHS: Record<ToneRule['tone'], string[]> = {
  success: ['M20 6 9 17l-5-5'],
  warn: ['m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3', 'M12 9v4M12 17h.01'],
  pending: ['M12 7v5l3 2'],
  urgent: ['M18 6 6 18M6 6l12 12'],
  info: ['M12 16v-4M12 8h.01'],
};
export function ToneIcon({ tone }: { tone: ToneRule['tone'] }) {
  return <svg className='cp-tone-icon' viewBox='0 0 24 24' width='12' height='12' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true' focusable='false'>
    {(tone === 'pending' || tone === 'info') && <circle cx='12' cy='12' r={tone === 'pending' ? 9 : 10} />}
    {TONE_PATHS[tone].map(d => <path key={d} d={d} />)}
  </svg>;
}

function DataTable({ item }: { item: PreviewNode }) {
  const [head = [], ...rows] = lines(item.detail).map(row => row.split(',').map(cell => cell.trim()));
  const pageSize = option(item, 'pageSize') === 'all' ? Math.max(1, rows.length) : Number(option(item, 'pageSize')) || 10;
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const statusColumn = option(item, 'statusBadges') === false ? -1 : head.findIndex(name => /status/i.test(name));
  const rules = toneRules(item);
  const matching = query ? rows.filter(row => row.some(cell => cell.toLowerCase().includes(query.toLowerCase()))) : rows;
  // The page can outlive the rows (search, Live data refresh, a smaller page size): never show past the last page.
  const pages = Math.max(1, Math.ceil(matching.length / pageSize));
  const current = Math.min(page, pages);
  const visible = matching.slice((current - 1) * pageSize, current * pageSize);
  type Row = { id: number } & Record<string, string | number>;
  const columns = head.map((name, index) => ({
    label: name,
    noWrap: true,
    renderer: index === statusColumn || rules.some(rule => rule.column.trim().toLowerCase() === name.trim().toLowerCase())
      ? (row: Row) => {
        const text = String(row[`c${index}`] ?? '');
        const ruled = cellVariant(rules, name, text);
        // Cosmos' Status takes text only (an element inside it reads "[object Object]"), so the icon sits just before it.
        if (ruled) return option(item, 'cellIcons') === true ? <span className='cp-tone'><ToneIcon tone={ruled} /><Status variant={ruled}>{text}</Status></span> : <Status variant={ruled}>{text}</Status>;
        return index === statusColumn && text ? <Status variant={statusVariant(text)}>{text}</Status> : text;
      }
      : (`c${index}` as keyof Row)
  }));
  return <div className='cp-stack' style={{ gap: 12 }}>
    {option(item, 'search') !== false && <SearchInput placeholder={`Search ${item.text || 'rows'}`} value={query} onSearchChange={value => { setQuery(value); setPage(1); }} />}
    {/* Like the studio canvas: wide tables scroll inside their own box instead of spilling out. */}
    <div className={option(item, 'stickyHeader') === true ? 'cp-scroll cp-sticky' : 'cp-scroll'}><Table<Row> title={item.text} columns={columns as never} data={visible.map((row, index) => ({ id: index, ...Object.fromEntries(head.map((_, column) => [`c${column}`, row[column] ?? ''])) }))} /></div>
    {matching.length > pageSize && <Pagination total={matching.length} pageSize={pageSize} pageNumber={current} onPageChange={setPage} />}
  </div>;
}

function Stat({ item }: { item: PreviewNode }) {
  const trend = String(option(item, 'trend') ?? 'up');
  const change = Math.min(100, Math.max(0, item.value));
  return <Card><CardContent>
    <div className='cp-stack' style={{ gap: 4 }}>
      <Text variant='secondary'>{item.detail}</Text>
      {/* T0-6: one line cut with "…" when it does not fit (also for a long token with no spaces); the full value is on hover.
          The styles sit on the h1 itself: Cosmos Text renders a block heading, so ellipsis on a wrapper never paints. */}
      <Text variant='h1' title={item.text} style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.text}</Text>
      {/* A bound KPI shows the real number only: the sample trend would be made-up data next to it. */}
      {option(item, 'bound') !== true && <Text><Text status={trend === 'up' ? 'success' : trend === 'down' ? 'error' : undefined} variant={trend === 'flat' ? 'secondary' : 'primary'}>{trend === 'up' ? '▲' : trend === 'down' ? '▼' : '■'} {change}%</Text> <Text variant='secondary'>vs last period</Text></Text>}
    </div>
  </CardContent></Card>;
}

function treeNodes(detail: string): StandardTreeNode[] {
  const root: StandardTreeNode[] = [];
  const stack: { depth: number; path: string; nodes: StandardTreeNode[] }[] = [{ depth: -1, path: '', nodes: root }];
  const used = new Map<string, number>();
  lines(detail).forEach(entry => {
    const depth = entry.match(/^>+/)?.[0].length ?? 0;
    while (stack.length > 1 && stack[stack.length - 1].depth >= depth) stack.pop();
    const text = entry.replace(/^>+\s*/, '');
    // Id from the label path, so an expand/collapse stays on the same node when lines are added or removed.
    const path = `${stack[stack.length - 1].path}/${text}`;
    const seen = (used.get(path) ?? 0) + 1;
    used.set(path, seen);
    const node: StandardTreeNode = { id: seen > 1 ? `${path}~${seen}` : path, label: text, nodes: [], expanded: true };
    stack[stack.length - 1].nodes.push(node);
    stack.push({ depth, path: node.id, nodes: node.nodes! });
  });
  const prune = (nodes: StandardTreeNode[]): StandardTreeNode[] => nodes.map(node => (node.nodes?.length ? { ...node, nodes: prune(node.nodes) } : { ...node, nodes: undefined }));
  return prune(root);
}

function Tree({ item }: { item: PreviewNode }) {
  const expanded = option(item, 'expanded') !== false;
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const apply = (nodes: StandardTreeNode[]): StandardTreeNode[] => nodes.map(node => ({ ...node, expanded: open[node.id] ?? expanded, nodes: node.nodes && apply(node.nodes) }));
  return <div className='cp-stack' style={{ gap: 8 }}>{label(item)}
    <StandardTree nodes={apply(treeNodes(item.detail))} onNodeToggle={id => setOpen(current => ({ ...current, [id]: !(current[id] ?? expanded) }))} />
  </div>;
}

function Details({ item, columns }: { item: PreviewNode; columns: number }) {
  const fields = lines(item.detail).map(entry => { const [name, value] = pair(withoutProperty(entry)); return { name, value: value || '—' }; });
  // Row by row like the studio's grid: field 1, 2, 3 across the first row, and so on.
  const count = Math.max(1, columns);
  return <div className='cp-details' style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, max(140px, calc((100% - ${count - 1} * 2rem) / ${count} - 0.5px))), 1fr))` }}>
    {fields.map((field, index) => <FieldValueList key={index} variant='stacked' fields={[field]} />)}
  </div>;
}

function Paging({ item }: { item: PreviewNode }) {
  const pages = Number(option(item, 'pages')) || 10;
  const [page, setPage] = useState(1);
  return <Pagination total={pages * 10} pageSize={10} pageNumber={page} onPageChange={setPage} />;
}

function Search({ item }: { item: PreviewNode }) {
  const [value, setValue] = useState('');
  return <SearchInput placeholder={item.detail || item.text} value={value} onSearchChange={setValue} />;
}

function CaseSummary({ item }: { item: PreviewNode }) {
  const [title = 'Case', id = '', status = '', urgency = ''] = parts(item.text);
  const fields = lines(item.detail).map(entry => { const [name, value] = pair(withoutProperty(entry)); return { name, value: value || '—' }; });
  return <Card><CardContent>
    <div className='cp-stack' style={{ gap: 12 }}>
      <div className='cp-case-head'>
        <div className='cp-stack' style={{ gap: 2 }}>{id && <Text variant='secondary'>{id}</Text>}<Text variant='h2'>{title}</Text></div>
        <div className='cp-badges'>
          {option(item, 'status') !== false && status && <Status variant={statusVariant(status)}>{status}</Status>}
          {option(item, 'priority') !== false && urgency && <Status variant='info'>{`Urgency ${urgency}`}</Status>}
        </div>
      </div>
      <Details item={item} columns={Number(option(item, 'columns')) || 3} />
      {!fields.length && <Text variant='secondary'>Add one "Label | value" per line.</Text>}
    </div>
  </CardContent></Card>;
}

function CaseStages({ item }: { item: PreviewNode }) {
  const names = lines(item.detail);
  if (!names.length) return <Text variant='secondary'>Add one stage per line.</Text>;
  const current = Math.min(Math.max(item.value, 1), names.length);
  return <Stages caseTitle={item.text} current={`s${current}`} stages={names.map((name, index) => ({ id: `s${index + 1}`, name, completed: index + 1 < current }))} />;
}

function Todo({ item }: { item: PreviewNode }) {
  const tasks = lines(item.detail).map((entry, index) => { const [task = '', caseId = '', due = ''] = parts(entry); return { index, task, caseId, due }; });
  return <Tasks name={item.text || 'To do'} count={tasks.length} items={tasks.map(({ index, task, caseId, due }) => ({
    id: `task-${index}`, name: task, processName: caseId,
    meta: option(item, 'due') !== false && due ? <Text variant='secondary'>{due}</Text> : undefined,
    onOpen: option(item, 'go') !== false ? () => undefined : undefined
  }))} />;
}

function Attachments({ item }: { item: PreviewNode }) {
  const files = lines(item.detail).map((entry, index) => { const [name = '', size = '', by = ''] = parts(entry); return { id: `f${index}`, name, size, by }; });
  return <SummaryList name={item.text || 'Attachments'} count={files.length} noItemsText='No attachments'
    actions={option(item, 'add') !== false ? [{ id: 'add', text: 'Add', icon: 'plus', onClick: () => undefined }] : undefined}
    items={files.map(file => ({ id: file.id, primary: file.name, secondary: [file.size, file.by].filter(Boolean).join(' · '), visual: <Avatar name={file.name || 'File'} icon='document-doc' shape='squircle' /> }))} />;
}

function People({ item }: { item: PreviewNode }) {
  return <SummaryList name={item.text} count={lines(item.detail).length}
    items={lines(item.detail).map((entry, index) => { const [title, sub] = pair(entry); return {
      id: `i${index}`, primary: title, secondary: sub || undefined,
      visual: option(item, 'avatars') !== false ? <Avatar name={title || '?'} /> : undefined
    }; })} />;
}

function Upload({ item }: { item: PreviewNode }) {
  return <FileInput label={item.text} required={item.required} info={item.detail || undefined} multiple onFilesAdded={() => undefined} />;
}
/** On a live case (runner): files go to the case, as the published template's attachment area does (studio.ts
 *  StudioUpload: "Uploading…", "Attached: …", "The upload failed. Try again."). */
export function UploadLive({ item, upload }: { item: PreviewNode; upload: (files: File[]) => Promise<void> }) {
  const [state, setState] = useState<{ busy: boolean; note: string }>({ busy: false, note: '' });
  const add = (files: File[]) => {
    if (!files.length || state.busy) return;
    setState({ busy: true, note: 'Uploading…' });
    upload(files).then(() => setState({ busy: false, note: `Attached: ${files.map(file => file.name).join(', ')}` }), () => setState({ busy: false, note: 'The upload failed. Try again.' }));
  };
  return <div className='cp-stack' style={{ gap: 4 }}>
    <FileInput label={item.text} required={item.required} info={item.detail || undefined} multiple disabled={state.busy} onFilesAdded={(files: File[]) => add(Array.from(files ?? []))} />
    <Text variant='secondary' role='status'>{state.note}</Text>
  </div>;
}

/** The Cosmos rendering of a rich component, or null when Cosmos has no equivalent. */
export function cosmosRich(item: PreviewNode): ReactNode | null {
  if (cosmos26Kinds.has(item.kind)) return cosmos26(item);
  switch (item.kind) {
    case 'datatable': return <DataTable item={item} />;
    case 'stat': return <Stat item={item} />;
    case 'image': {
      const src = httpsUrl(item.detail);
      // No https address yet: a placeholder of the image's shape, as the studio canvas shows.
      if (!src) return <Card style={{ width: '100%' }}><CardContent><div className='cp-media cp-media-empty' role='img' aria-label={item.text} style={{ aspectRatio: String(option(item, 'aspect') ?? '16/9') }}><Text variant='secondary'>{item.text || 'Image'}</Text></div></CardContent></Card>;
      const ratio = String(option(item, 'aspect') ?? '16/9');
      return <Image src={src} alt={item.text} loading='lazy' style={{ width: '100%', aspectRatio: ratio, objectFit: option(item, 'fit') === 'contain' ? 'contain' : 'cover', borderRadius: option(item, 'rounded') ? 8 : 0 }} />;
    }
    case 'hero': {
      const [summary = '', primary = 'Get started', secondary = ''] = lines(item.detail);
      const center = option(item, 'align') === 'center';
      return <Card><CardContent>
        <div className='cp-stack' style={{ gap: 12, padding: '24px 8px', alignItems: center ? 'center' : 'flex-start', textAlign: center ? 'center' : 'start' }}>
          <Text variant='h1'>{item.text}</Text>
          {summary && <Text variant='secondary'>{summary}</Text>}
          {option(item, 'cta') !== false && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button variant='primary'>{primary}</Button>
            {secondary && <Button variant='secondary'>{secondary}</Button>}
          </div>}
        </div>
      </CardContent></Card>;
    }
    case 'quicklinks': {
      const columns = Number(option(item, 'columns')) || 3;
      return <div className='cp-stack' style={{ gap: 8 }}>
        {item.text && <Text variant='h3'>{item.text}</Text>}
        <div style={{ display: 'grid', gap: 12, gridTemplateColumns: `repeat(auto-fit, minmax(max(180px, calc((100% - ${(columns - 1) * 12}px) / ${columns})), 1fr))` }}>
          {lines(item.detail).map((entry, index) => { const [title = '', sub = ''] = parts(entry); return <Card key={index}><CardContent>
            <div className='cp-stack' style={{ gap: 2 }}><Button variant='link'>{title}</Button>{sub && <Text variant='secondary'>{sub}</Text>}</div>
          </CardContent></Card>; })}
        </div>
      </div>;
    }
    case 'stepper': {
      const steps = lines(item.detail);
      const current = Math.min(Math.max(item.value, 1), steps.length || 1);
      const vertical = option(item, 'orientation') === 'vertical';
      return <ol aria-label={item.text} style={{ display: 'flex', flexDirection: vertical ? 'column' : 'row', gap: 12, listStyle: 'none', margin: 0, padding: 0 }}>
        {steps.map((step, index) => { const done = index + 1 < current; const active = index + 1 === current; return <li key={index} aria-current={active ? 'step' : undefined} style={{ display: 'flex', alignItems: 'center', gap: 8, flex: vertical ? undefined : 1 }}>
          <Status variant={done ? 'success' : active ? 'info' : 'pending'}>{done ? '✓' : String(index + 1)}</Status>
          <Text variant={active ? 'primary' : 'secondary'}>{step}</Text>
        </li>; })}
      </ol>;
    }
    case 'kanban': {
      const columns = lines(item.detail).map(entry => { const [title, cards] = pair(entry, ':'); return { title, cards: cards.split(',').map(card => card.trim()).filter(Boolean) }; });
      return <div className='cp-stack' style={{ gap: 8 }}>
        {item.text && <Text variant='h3'>{item.text}</Text>}
        <div style={{ display: 'grid', gap: 12, overflowX: 'auto', gridTemplateColumns: `repeat(${Math.max(1, columns.length)}, minmax(160px, 1fr))` }}>
          {columns.map((column, index) => <section key={index} className='cp-stack' style={{ gap: 8, alignContent: 'start' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><Text variant='h3'>{column.title}</Text><Status variant='pending'>{String(column.cards.length)}</Status></div>
            {column.cards.map((card, cardIndex) => <Card key={cardIndex}><CardContent><Text>{card}</Text></CardContent></Card>)}
          </section>)}
        </div>
      </div>;
    }
    case 'list': return <People item={item} />;
    case 'breadcrumb': {
      const crumbs = lines(item.detail).map(line => parts(line)[0]);
      return <nav aria-label={item.text || 'Breadcrumb'}><Breadcrumbs path={crumbs.map((crumb, index) => ({ id: `b${index}`, primary: crumb, ...(index < crumbs.length - 1 ? { href: '#' } : {}) }))} /></nav>;
    }
    case 'pagination': return <Paging item={item} />;
    case 'rating': {
      const max = Number(option(item, 'max')) || 5;
      const value = Math.max(0, Math.min(max, item.value));
      return <div className='cp-stack' style={{ gap: 6 }}>{label(item)}<Rating value={value} maxRating={max} readOnly aria-label={`${item.text}: ${value} of ${max}`} /></div>;
    }
    case 'tags': return <div className='cp-stack' style={{ gap: 6 }}>{label(item)}<div className='cp-badges'>{lines(item.detail).map((tag, index) => <Tag key={index}>{choiceLabel(tag)}</Tag>)}</div></div>;
    case 'search': return <Search item={item} />;
    case 'skeleton': {
      const count = Number(option(item, 'lines')) || 3;
      return <div className='cp-skeleton' role='status' aria-label={item.text || 'Loading'}>
      {option(item, 'avatar') !== false && <Avatar name='…' />}
      <ParagraphSkeleton>{Array.from({ length: count }, (_, index) => <LineSkeleton key={index} width={index === count - 1 ? 'm' : 'default'} />)}</ParagraphSkeleton>
    </div>;
    }
    case 'empty': return <div className='cp-stack cp-empty' style={{ gap: 8 }}>
      <EmptyState message={item.text || undefined} />
      {item.detail && <Text variant='secondary'>{item.detail}</Text>}
      {option(item, 'action') !== false && <Button variant='primary'>Get started</Button>}
    </div>;
    case 'fileupload': return <Upload item={item} />;
    case 'progressring': {
      const value = Math.min(100, Math.max(0, item.value));
      return <div className='cp-stack cp-ring' style={{ gap: 6 }}>
        <Progress variant='ring' placement='inline' value={value} maxValue={100} message={`${item.text}: ${value}%`} />
        {option(item, 'label') !== false && <Text>{item.text} · {value}%</Text>}
      </div>;
    }
    case 'tree': return <Tree item={item} />;
    case 'details': return <div className='cp-stack' style={{ gap: 8 }}>{label(item)}<Details item={item} columns={Number(option(item, 'columns')) || 2} /></div>;
    case 'casesummary': return <CaseSummary item={item} />;
    case 'stages': return <CaseStages item={item} />;
    case 'todo': return <Todo item={item} />;
    case 'attachments': return <Attachments item={item} />;
    case 'chart': return <Chart item={item} />;
    case 'gauge': return <Gauge item={item} />;
    case 'calendar': return <Calendar item={item} />;
    case 'carousel': return <Carousel item={item} />;
    case 'video': return <Video item={item} />;
    case 'map': return <MapView item={item} />;
    case 'range': return <Range item={item} />;
    case 'pulse': return <Pulse item={item} />;
    case 'relatedcases': return <RelatedCases item={item} statusVariant={statusVariant} />;
    case 'appnav': return <AppMenu item={item} />;
    default: return null;
  }
}
