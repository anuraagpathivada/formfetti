import { useState, useSyncExternalStore } from 'react';
import { Database, Loader2, RefreshCw, Unplug } from 'lucide-react';
import { CatalogInput } from './CatalogInput';
import { SectionHead } from './SectionHead';
import { parameterReferences, parseParameters, resolveParameters } from './data-source';
import { MAX_RECORD_ROWS, MAX_RECORD_ROWS_WITH_DATA, defaultRecord, holdsDataParts, parseSample, recordReferences, sampleFromRecord } from './record-source';
import type { RecordSource } from './record-source';
import { GUARDRAIL_NOTE } from './pega-support';
import { getCatalog, subscribeCatalog } from './pega-catalog';
import { DxApi } from './dx-api';
import { pegaSession } from './PegaConnect';
import type { StudioNode } from './studio';

const errorText = (error: unknown) => error instanceof Error ? error.message : 'Could not read the data page.';

/** Data section of a row, stack or card: show a record of a data page (single), or repeat per row of a list data page
 *  Text inside reads the record with {.X}, the case with {@P .X}. */
export function RecordSourcePanel({ node, onPatch, openConnect, testLookup }: {
  node: StudioNode; onPatch: (patch: Partial<StudioNode>, note?: string) => void; openConnect: () => void; testLookup: (path: string) => string | undefined;
}) {
  const record = node.record;
  const catalog = useSyncExternalStore(subscribeCatalog, getCatalog);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const set = (change: Partial<RecordSource>) => onPatch({ record: { ...(record ?? defaultRecord()), ...change } });
  let paramError = '';
  let sampleError = '';
  if (record) {
    try { parseParameters(record.parameters); } catch (error) { paramError = errorText(error); }
    try { parseSample(record.sample); } catch (error) { sampleError = errorText(error); }
  }
  const known = record ? catalog.dataPages.find(page => page.id.toLowerCase() === record.dataPage.toLowerCase()) : undefined;
  const cap = holdsDataParts(node) ? MAX_RECORD_ROWS_WITH_DATA : MAX_RECORD_ROWS;

  /** Reads one record (single) or the first row (repeat) as the sample the canvas shows. */
  async function loadSample() {
    if (!record) return;
    const client = pegaSession();
    if (!client?.connected) { setMessage({ text: 'Connect to Pega first to read a record.', error: true }); return; }
    if (recordReferences(record.parameters).length) { setMessage({ text: 'Its parameters read the record of the layout around it (@R): load that layout\'s sample first, or type the sample here.', error: true }); return; }
    setBusy(true); setMessage(null);
    try {
      const { params, missing } = resolveParameters(record.parameters, testLookup);
      if (missing.length) { setMessage({ text: `Enter a test value for ${missing.map(path => '.' + path).join(', ')} first (a data part's Data source keeps test values).`, error: true }); return; }
      const api = new DxApi(client);
      let row: Record<string, unknown> | undefined;
      if (record.mode === 'single') {
        const answer = (await api.getDataView(record.dataPage, { dataViewParameters: JSON.stringify(params) })).data as Record<string, unknown> | undefined;
        const data = answer?.data;
        row = Array.isArray(data) ? data[0] as Record<string, unknown> : data && typeof data === 'object' ? data as Record<string, unknown> : answer;
      } else row = (await api.table(record.dataPage, { parameters: params, paging: { pageNumber: 1, pageSize: 1 } })).rows[0] as Record<string, unknown> | undefined;
      // A page holding only Pega's px/pz fields is a key that found nothing.
      if (!row || !Object.keys(row).some(key => !/^p[xz]/.test(key))) { setMessage({ text: `${record.dataPage} gave no record for these parameters.`, error: true }); return; }
      // Values only (no Pega internals, no lists; nested pages kept), at most 4000 characters to keep in the design.
      const sample = sampleFromRecord(row);
      if (!sample.kept) { setMessage({ text: `${record.dataPage}'s record has no values that fit in a sample (4000 characters at most). Type a sample by hand.`, error: true }); return; }
      onPatch({ record: { ...record, sample: sample.text } }, `Sample record read from ${record.dataPage}.`);
      setMessage({ text: `Read ${sample.kept} values${sample.dropped ? ` (${sample.dropped} more did not fit in 4000 characters)` : ''}. The canvas now shows them.` });
    } catch (error) { setMessage({ text: errorText(error), error: true }); }
    finally { setBusy(false); }
  }

  return <section className="property-section data-source">
    <SectionHead>Record source<span className="section-tag">{record ? 'Pega data page' : 'None'}</span></SectionHead>
    <div className="segmented-control" role="radiogroup" aria-label="Record source">
      <button role="radio" aria-checked={!record} className={!record ? 'active' : ''} onClick={() => onPatch({ record: undefined })}>None</button>
      <button role="radio" aria-checked={!!record} className={record ? 'active' : ''} onClick={() => { if (!record) onPatch({ record: defaultRecord() }); }}><Database size={13} />From a data page</button>
    </div>
    {!record ? <p className="field-help">Show one record of a data page in this layout, or repeat it for every row of a list data page. Text inside reads the record with <code>{'{.Property}'}</code> and the case with <code>{'{@P .Property}'}</code>.</p> : <>
      <label className="field-label">Data page<CatalogInput source="dataPages" value={record.dataPage} placeholder={record.mode === 'single' ? 'D_Recipe' : 'D_RecipeList'} spellCheck={false} onChange={event => set({ dataPage: event.target.value.trim() })} /></label>
      <div className="segmented-control" role="radiogroup" aria-label="Records shown">
        <button role="radio" aria-checked={record.mode === 'single'} className={record.mode === 'single' ? 'active' : ''} onClick={() => set({ mode: 'single' })}>One record</button>
        <button role="radio" aria-checked={record.mode === 'repeat'} className={record.mode === 'repeat' ? 'active' : ''} onClick={() => set({ mode: 'repeat' })}>One per row</button>
      </div>
      {known && (known.structure.toLowerCase() === 'page') !== (record.mode === 'single') && <p className="field-error" role="alert">{record.dataPage} is a {known.structure.toLowerCase()} data page: {record.mode === 'single' ? 'one record needs a page data page' : 'one per row needs a list data page'}.</p>}
      <label className="field-label"><span>Parameters <small>JSON</small></span><input value={record.parameters} placeholder='{"pyGUID": "@P .RecipeID"}' spellCheck={false} onChange={event => set({ parameters: event.target.value })} aria-invalid={!!paramError} /></label>
      {paramError && <p className="field-error">{paramError}</p>}
      <p className="field-help"><code>"@P .Property"</code> passes a case value; <code>"@R .Property"</code> a value of the record of the record layout around this one. A parameter without a value yet: the layout waits.{known?.parameters.length ? ` ${record.dataPage} takes ${known.parameters.join(', ')}.` : ''}</p>
      {record.mode === 'repeat' && <label className="field-label">Rows shown at most<input type="number" min={1} max={cap} value={Math.min(record.limit, cap)} onChange={event => set({ limit: Math.min(MAX_RECORD_ROWS, Math.max(1, Math.round(Number(event.target.value) || 1))) })} /></label>}
      {record.mode === 'repeat' && cap < MAX_RECORD_ROWS && <p className="field-help">At most {cap} rows: every row's data parts read their own data page.</p>}
      <label className="field-label"><span>Sample record <small>JSON, for the canvas and previews</small></span><textarea rows={4} value={record.sample} spellCheck={false} onChange={event => set({ sample: event.target.value })} aria-invalid={!!sampleError} /></label>
      {sampleError && <p className="field-error">{sampleError}</p>}
      <p className="field-help">The sample is kept in the design (studio only): published templates and exported apps never carry it once a data page is named.</p>
      <div className="data-actions">
        <button className="button secondary small" disabled={busy || !record.dataPage || !!paramError} onClick={() => void loadSample()}>{busy ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}Read a sample from Pega</button>
        {!pegaSession()?.connected && <button className="button ghost small" onClick={openConnect}><Unplug size={14} />Connect</button>}
      </div>
      {message && <p className={message.error ? 'field-error' : 'field-help'} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
      {parameterReferences(record.parameters).length > 0 && <p className="field-help">Test values for <code>@P</code> parameters are the ones a data part keeps (Data source → Test values).</p>}
      <p className="field-help">Inside: headings, text, metrics, badges, alerts, pictures and data parts (a data part's <code>@R</code> parameters read this record). No fields, Pega regions, Pega groups, case widgets or conversations; no repeat inside a repeat. Read-only: record values are never written.</p>
      <p className="field-help">Pega has no layout sourced by a data page: published, this layout is drawn by the template (custom). {GUARDRAIL_NOTE} Set up in Pega lists Pega's own way (a page property referring to the data page, or the rows copied into a case list shown as a field group or table).</p>
    </>}
  </section>;
}
