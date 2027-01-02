import { useState } from 'react';
import { CatalogInput } from './CatalogInput';
import { Database, Loader2, Plus, RefreshCw, Trash2, Unplug } from 'lucide-react';
import { SectionHead } from './SectionHead';
import { PEGA_BULK_WAY, actionKinds, aggregates, defaultSource, filterKinds, isTableKind, pagedKinds, parameterReferences, parseParameters, resolveParameters, roles, snapshot } from './data-source';
import { GUARDRAIL_NOTE } from './pega-support';
import type { BindableKind, DataSource } from './data-source';
import { DxApi } from './dx-api';
import { pegaSession } from './PegaConnect';
import type { StudioNode } from './studio';

const errorText = (error: unknown) => error instanceof Error ? error.message : 'Could not load the data page.';

/** Properties section: bind a data component to a Pega list data page and map its fields. */
export function DataSourcePanel({ node, onPatch, openConnect, testValues, setTestValue, testLookup, live }: {
  node: StudioNode; onPatch: (patch: Partial<StudioNode>, note?: string) => void; openConnect: () => void;
  testValues: Record<string, string>; setTestValue: (path: string, value: string) => void; testLookup: (path: string) => string | undefined;
  live?: { rows?: unknown[]; error?: string; at: number };
}) {
  const kind = node.kind as BindableKind;
  const source = node.source;
  const [columns, setColumns] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const set = (patch: Partial<DataSource>) => onPatch({ source: { ...(source ?? defaultSource(kind)), ...patch } });
  let paramError = '';
  if (source) try { parseParameters(source.parameters); } catch (error) { paramError = errorText(error); }
  const references = source ? parameterReferences(source.parameters) : [];
  const table = isTableKind(kind);
  const slots = table ? (source?.fields ?? []).map((_, index) => `Column ${index + 1}`) : roles[kind];

  async function load() {
    if (!source) return;
    const client = pegaSession();
    if (!client?.connected) { setMessage({ text: 'Connect to Pega first to load live rows.', error: true }); return; }
    setBusy(true); setMessage(null);
    try {
      const { params, missing: needed } = resolveParameters(source.parameters, testLookup);
      if (needed.length) { setMessage({ text: `Enter a test value for ${needed.map(path => '.' + path).join(', ')} first.`, error: true }); return; }
      const table = await new DxApi(client).table(source.dataPage, { parameters: params, paging: { pageNumber: 1, pageSize: Math.min(source.limit, 100) } });
      setColumns(table.columns);
      let missing = source.fields.filter(field => field && !table.columns.includes(field.replace(/^\./, '')));
      let used = source;
      // None of the mapped columns exist (typically after switching to another data page): map the first readable columns
      // instead of showing a list of "—", and say so.
      if (table.rows.length && missing.length && missing.length === source.fields.filter(Boolean).length) {
        const readable = table.columns.filter(column => !/^p[xz]/.test(column) && table.rows.some(row => { const value = (row as Record<string, unknown>)[column]; return value !== null && value !== undefined && typeof value !== 'object'; }));
        const fields = source.fields.map((_, index) => readable[index] ?? '');
        if (readable.length) { used = { ...source, fields }; missing = []; }
      }
      const remapped = used !== source;
      onPatch({ ...snapshot(kind, used, table.rows), ...(remapped ? { source: used } : {}) }, `Loaded ${table.rows.length} row${table.rows.length === 1 ? '' : 's'} from ${source.dataPage}${remapped ? `; mapped ${used.fields.filter(Boolean).join(', ')} because the previous fields are not in this data page` : ''}.`);
      setMessage({ text: `${table.rows.length} row${table.rows.length === 1 ? '' : 's'} loaded${table.total !== undefined ? ` of ${table.total}` : ''}. The canvas now shows this snapshot.${missing.length ? ` Not found in the data page: ${missing.join(', ')}.` : ''}`, error: missing.length > 0 });
    } catch (error) { setMessage({ text: errorText(error), error: true }); }
    finally { setBusy(false); }
  }

  return <section className="property-section data-source">
    <SectionHead>Data source<span className="section-tag">{source ? 'Pega data page' : 'Sample data'}</span></SectionHead>
    <div className="segmented-control" role="radiogroup" aria-label="Data source">
      <button role="radio" aria-checked={!source} className={!source ? 'active' : ''} onClick={() => onPatch({ source: null })}>Sample data</button>
      <button role="radio" aria-checked={!!source} className={source ? 'active' : ''} onClick={() => { if (!source) onPatch({ source: defaultSource(kind) }); }}><Database size={13} />Pega data page</button>
    </div>
    {!source ? <p className="field-help">Shows the sample you type in Settings. Switch to a Pega data page to show live rows in Run in Pega, published Pega widgets and exports.</p> : <>
      <label className="field-label">Data page<CatalogInput source="dataPages" value={source.dataPage} placeholder="D_pyMyWorkList" spellCheck={false} onChange={event => set({ dataPage: event.target.value.trim() })} /></label>
      <label className="field-label"><span>Parameters <small>JSON</small></span><input value={source.parameters} placeholder='{"Status": "Open"}' spellCheck={false} onChange={event => set({ parameters: event.target.value })} aria-invalid={!!paramError} /></label>
      {paramError && <p className="field-error">{paramError}</p>}
      <p className="field-help">Use <code>"@P .Property"</code> as a value to pass a case property, e.g. <code>{'{"CustomerID": "@P .CustomerID"}'}</code>. Run in Pega and published components read it from the case.</p>
      {references.length > 0 && <div className="test-values"><span className="field-label">Test values while designing</span>
        {references.map(path => <label key={path} className="test-value"><code>.{path}</code><input value={testValues[path] ?? ''} placeholder={testLookup(path) ?? 'value'} onChange={event => setTestValue(path, event.target.value)} aria-label={`Test value for .${path}`} /></label>)}
      </div>}
      <div className="data-fields">
        {slots.map((slot, index) => <div key={index} className="data-field-row">
          <label className="field-label">{slot}<input list={`dp-cols-${node.id}`} value={source.fields[index] ?? ''} placeholder="pyLabel" spellCheck={false} onChange={event => { const fields = [...source.fields]; fields[index] = event.target.value.trim(); set({ fields }); }} /></label>
          {table && <>
            <label className="field-label">Heading<input value={source.labels[index] ?? ''} placeholder={source.fields[index] || 'Heading'} onChange={event => { const labels = [...source.labels]; labels[index] = event.target.value; set({ labels }); }} /></label>
            <button className="icon-only" title="Remove column" aria-label={`Remove column ${index + 1}`} disabled={source.fields.length <= 1} onClick={() => set({ fields: source.fields.filter((_, at) => at !== index), labels: source.labels.filter((_, at) => at !== index) })}><Trash2 size={14} /></button>
          </>}
        </div>)}
        {table && source.fields.length < 12 && <button className="reset-size" onClick={() => set({ fields: [...source.fields, ''], labels: [...source.labels, ''] })}><Plus size={14} />Add column</button>}
        <datalist id={`dp-cols-${node.id}`}>{columns.map(column => <option key={column} value={column} />)}</datalist>
      </div>
      <div className="field-row">
        <label className="field-label">Row limit<input type="number" min={1} max={500} value={source.limit} onChange={event => set({ limit: Math.min(500, Math.max(1, Math.round(Number(event.target.value) || 1))) })} /></label>
        {pagedKinds.has(kind) && <label className="field-label">Rows per page<input type="number" min={0} max={100} value={source.pageSize ?? 0} aria-describedby={`dp-paging-${node.id}`} onChange={event => { const value = Math.min(100, Math.max(0, Math.round(Number(event.target.value) || 0))); const next: DataSource = { ...source, pageSize: value }; if (!value) delete next.pageSize; onPatch({ source: next }); }} /></label>}
        {kind === 'chart' && <label className="field-label">Bars<select value={source.group ?? ''} aria-describedby={`dp-group-${node.id}`} onChange={event => {
          const { group: _off, ...rest } = source;
          const group = event.target.value as DataSource['group'] | '';
          // Grouped bars need the rows to count: a chart's 12-row default would count only those.
          onPatch({ source: group ? { ...rest, group, limit: Math.max(rest.limit, 500) } : rest });
        }}><option value="">One per row</option><option value="count">Rows counted per Label</option><option value="sum">Value added up per Label</option></select></label>}
        {kind === 'stat' && <label className="field-label">Value<select value={source.aggregate} onChange={event => set({ aggregate: event.target.value as DataSource['aggregate'] })}>{aggregates.map(value => <option key={value} value={value}>{value === 'count' ? 'Count of rows' : value === 'first' ? 'First row' : value === 'average' ? 'Average' : 'Sum'}</option>)}</select></label>}
      </div>
      {kind === 'chart' && source.group && <p className="field-help" id={`dp-group-${node.id}`}>{source.group === 'count' ? 'One bar per Label, as tall as the number of rows with it (for example claims per status).' : 'One bar per Label, as tall as its rows\' Values added up.'} Counts the first {source.limit} rows the data page returns (Row limit).</p>}
      {pagedKinds.has(kind) && <p className="field-help" id={`dp-paging-${node.id}`}>Rows per page 0 = no paging (the row limit is shown). With paging, Previous / Next read the data page one page at a time (Pega's total count says how many pages).</p>}
      {filterKinds.has(kind) && <label className="field-label">{kind === 'search' ? 'Search in' : 'Filter boxes'} <small>properties, comma separated</small><input key={(source.filters ?? []).join(',')} defaultValue={(source.filters ?? []).join(', ')} placeholder={kind === 'search' ? source.fields[0] || 'pyLabel' : 'pyStatusWork, pyLabel'} spellCheck={false}
        onBlur={event => { const filters = event.target.value.split(',').map(part => part.trim().replace(/^\./, '')).filter(Boolean).slice(0, 6); const next: DataSource = { ...source, filters }; if (!filters.length) delete next.filters; onPatch({ source: next }); }}
        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} /></label>}
      {filterKinds.has(kind) && <p className="field-help">{kind === 'search'
        ? 'People type, press Enter, and see the rows whose properties contain it (any of them; empty = the Result property). Pega filters on its side, so the data page must be one Pega can query (a report definition source).'
        : 'One box per property; rows whose property contains the typed text (all boxes must match). Pega filters on its side, so the data page must be one Pega can query (a report definition source).'}</p>}
      {pagedKinds.has(kind) && (!!source.filters?.length || source.filterFirst === true) && <label className="option-toggle"><span>Rows only after a filter is filled<small>{source.filters?.length
        ? 'Nothing is read from the data page until someone fills at least one filter box; the part says "Fill a filter to see rows." instead. For large data pages people search in, not browse. In Pega, Run in Pega and the exported app.'
        : 'Add a filter box first: without one this setting does nothing.'}</small></span>
        <input type="checkbox" role="switch" checked={source.filterFirst === true} onChange={event => {
          const { filterFirst: _off, ...rest } = source;
          onPatch({ source: event.target.checked ? { ...rest, filterFirst: true } : rest });
        }} /></label>}
      {actionKinds.has(kind) && <div className="field-row">
        <label className="field-label">{table ? 'Link column' : kind === 'search' ? 'Clicking a result' : 'Clicking an item'}<select value={source.action ?? 'none'} onChange={event => set({ action: event.target.value as DataSource['action'] })}>
          <option value="none">Does nothing</option>
          <option value="open">Opens its case</option>
          <option value="link">Opens its web address</option>
          <option value="action">Runs a case action on its case</option>
          <option value="assignment">Opens its assignment (worklists)</option>
        </select></label>
        {source.action === 'action' && <label className="field-label">Case action ID<input value={source.actionName ?? ''} placeholder="pyUpdateCaseDetails" spellCheck={false} onChange={event => set({ actionName: event.target.value.trim() })} /></label>}
        {(source.action ?? 'none') !== 'none' && <label className="field-label">{source.action === 'link' ? 'Address property' : source.action === 'assignment' ? 'Assignment key property' : 'Case key property'}<input list={`dp-cols-${node.id}`} value={source.actionField ?? ''} placeholder={source.action === 'link' ? 'pyURL' : 'pzInsKey'} spellCheck={false} onChange={event => set({ actionField: event.target.value.trim() })} /></label>}
        {table && (source.action ?? 'none') !== 'none' && <label className="field-label">Column<select value={Math.max(0, source.linkColumn ?? 0)} onChange={event => set({ linkColumn: Number(event.target.value) })}>{source.fields.map((field, index) => <option key={index} value={index}>{source.labels[index] || field || `Column ${index + 1}`}</option>)}</select></label>}
      </div>}
      {source.action === 'action' && <p className="field-help">In Pega and Run in Pega: a row of the case that is open runs the action in a dialog; a row of another case opens that case, with the action in its Actions menu (Pega documents no way to run an action on another case directly; Pega decides who may run it). The exported app opens the row's case page. To act on many cases at once, use On selected rows.</p>}
      {source.action === 'assignment' && <p className="field-help">For a worklist (D_pyMyWorkList, or any data page whose rows hold an assignment key, ASSIGN-…): Pega and Run in Pega open the assignment as Pega's own worklist does; the exported app opens that step's screen.</p>}
      {kind === 'datatable' && <>
        <div className="field-row">
          <label className="field-label">Row selection<select value={source.select ?? (node.options.selectable === true || source.bulk ? 'multi' : '')} onChange={event => set({ select: (event.target.value || undefined) as DataSource['select'] })}>
            <option value="">None</option>
            <option value="single">One row</option>
            <option value="multi">Several rows (select all on the page)</option>
          </select></label>
          <label className="field-label">On selected rows<select value={source.bulk?.kind ?? ''} onChange={event => { const value = event.target.value; set({ bulk: value === 'stage' || value === 'action' ? { label: source.bulk?.label || (value === 'stage' ? 'Close selected' : 'Run on selected'), kind: value, id: source.bulk?.id || (value === 'stage' ? 'ALT1' : 'pyUpdateCaseDetails'), ...(source.bulk?.keyField ? { keyField: source.bulk.keyField } : {}) } : undefined }); }}>
            <option value="">Nothing (selection only)</option>
            <option value="stage">Move each case to a stage (custom)</option>
            <option value="action">Run a case action on each case (custom)</option>
          </select></label>
        </div>
        {source.bulk && <div className="field-row">
          <label className="field-label">{source.bulk.kind === 'stage' ? 'Stage ID' : 'Case action ID'}<input value={source.bulk.id} placeholder={source.bulk.kind === 'stage' ? 'ALT3' : 'pyUpdateCaseDetails'} spellCheck={false} onChange={event => set({ bulk: { ...source.bulk!, id: event.target.value.trim() } })} /></label>
          <label className="field-label">Button<input value={source.bulk.label} maxLength={40} onChange={event => set({ bulk: { ...source.bulk!, label: event.target.value } })} /></label>
          <label className="field-label">Case key property<input list={`dp-cols-${node.id}`} value={source.bulk.keyField ?? ''} placeholder="pzInsKey" spellCheck={false} onChange={event => set({ bulk: { ...source.bulk!, keyField: event.target.value.trim() || undefined } })} /></label>
        </div>}
        {source.bulk && <p className="field-help">Asks first, then changes each selected case through DX as the signed-in user, one at a time, and lists every case it could not change (locked, changed meanwhile, no access). Worklists (D_pyMyWorkList) give the case key in pxRefObjectKey. {GUARDRAIL_NOTE}</p>}
        {(source.bulk || source.select || node.options.selectable === true) && <details className="field-help"><summary>Pega's own bulk actions first</summary>{PEGA_BULK_WAY.split('\n').map(line => <p key={line}>{line}</p>)}</details>}
      </>}
      {(kind === 'quicklinks' || kind === 'menubutton') && <p className="field-help">Each item runs the value of its Target property: <code>case:RC-44</code> opens a case, <code>action:pyUpdateCaseDetails</code> runs a case action, <code>https://…</code> opens a page.</p>}
      <div className="data-actions">
        <button className="button secondary small" disabled={busy || !source.dataPage || !!paramError} onClick={() => void load()}>{busy ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}Load from Pega</button>
        {!pegaSession()?.connected && <button className="button ghost small" onClick={openConnect}><Unplug size={14} />Connect</button>}
      </div>
      {message && <p className={message.error ? 'field-error' : 'field-help'} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
      {live && <p className={live.error ? 'field-error' : 'field-help live-status'} role="status">{live.error ? `Live data: ${live.error}` : `Live: ${live.rows?.length ?? 0} rows at ${new Date(live.at).toLocaleTimeString()} (refreshes every 30 s). Load from Pega keeps them as the saved sample.`}</p>}
      <p className="field-help">Live in Run in Pega, Publish to Pega (as a widget), the DX component, the React SDK export and the React app. The canvas shows the last loaded snapshot or the sample text.</p>
    </>}
  </section>;
}
