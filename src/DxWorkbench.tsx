import { hidePersonal, presentationOn, shownServer } from './presentation.ts';
import { CatalogInput } from './CatalogInput';
import { useMemo, useState } from 'react';
import { AlertOctagon, Briefcase, CheckCircle2, Copy, Database, FileUp, Loader2, Play, Plus, RefreshCw, Save, Send, Terminal, Trash2 } from 'lucide-react';
import { loadConfig, pegaSession } from './PegaConnect';
import { checkSource, defaultSource, snapshot } from './data-source';
import { HelpTip } from './HelpTip';
import { PEGA_DX_DOCS_LABEL, endpointHelp, helpFor } from './dx-help';
import type { EndpointHelp } from './dx-help';
import { DxApi, PegaError, caseInfoOf, dvFilter, dxEndpoint, dxEndpoints, normalizeDataView, pathParams, tableToDetail, uiFieldsOf, worklistDataView } from './dx-api';
import type { CaseSummary, DxResponse, NormalizedTable } from './dx-api';
import { NO_CREATE_VIEW, isNumericType, toContent, valueAt } from './pega';
import type { PegaField } from './pega';
import { createNode } from './studio';
import type { StudioNode } from './studio';

type Tab = 'cases' | 'data' | 'explorer';
type Side = 'stages' | 'attachments' | 'history' | 'pulse' | 'tags' | 'followers' | 'related' | 'participants';
interface LogEntry { at: number; label: string; status: number; ms: number; ok: boolean }
interface Shown { label: string; status: number; ms: number; eTag: string; headers: Record<string, string>; data: unknown; error?: string }

const pretty = (value: unknown) => { const text = JSON.stringify(value, null, 2) ?? ''; return text.length > 200_000 ? `${text.slice(0, 200_000)}\n… truncated` : text; };
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const scalarEntries = (content: Record<string, unknown>) => Object.entries(content).filter(([key, value]) => !/^p[xyz]/.test(key) && value !== null && value !== '' && typeof value !== 'object').slice(0, 9);
const humanise = (key: string) => key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ');

function FieldInput({ field, value, onChange }: { field: PegaField; value: unknown; onChange: (value: unknown) => void }) {
  const label = <>{field.label}{field.required && <span className="required-star"> *</span>}<small>.{field.property}</small></>;
  if (field.kind === 'region') return <div className="field-label">{label}<span className="field-help">A list: filled with Pega's own list editor, not here.</span></div>;
  if (field.kind === 'checkbox') return <label className="check-label"><input type="checkbox" checked={value === true} onChange={event => onChange(event.target.checked)} /> {label}</label>;
  if ((field.kind === 'select' || field.kind === 'radio') && field.options.length) return <label className="field-label">{label}<select value={String(value ?? '')} onChange={event => onChange(event.target.value)}><option value="">Select…</option>{field.options.map(option => <option key={option}>{option}</option>)}</select></label>;
  if (field.kind === 'textarea') return <label className="field-label">{label}<textarea rows={3} value={String(value ?? '')} onChange={event => onChange(event.target.value)} /></label>;
  return <label className="field-label">{label}<input type={field.kind === 'date' ? 'date' : isNumericType(field.type) ? 'number' : 'text'} step={isNumericType(field.type) && field.type !== 'Integer' ? 'any' : undefined} value={String(value ?? '')} onChange={event => onChange(event.target.value)} /></label>;
}

function MiniTable({ table, max = 12 }: { table: NormalizedTable; max?: number }) {
  if (!table.rows.length) return <p className="field-help">No rows.</p>;
  const columns = table.columns.slice(0, 8);
  return <div className="dx-table-wrap"><table className="dx-table"><thead><tr>{columns.map(column => <th key={column}>{column}</th>)}</tr></thead>
    <tbody>{table.rows.slice(0, max).map((row, index) => <tr key={index}>{columns.map(column => <td key={column}>{String(row[column] ?? '')}</td>)}</tr>)}</tbody></table>
    <small>{table.rows.length > max ? `Showing ${max} of ${table.rows.length} rows. ` : ''}{table.total !== undefined ? `${table.total} total.` : ''}{table.hasMore ? ' More available.' : ''}</small></div>;
}

/** Full DX API v2 workbench: run real cases, assignments and data views, and explore every endpoint. */
export function DxWorkbench({ openConnect, onInsert }: { openConnect: () => void; onInsert: (node: StudioNode, note: string) => void }) {
  const client = pegaSession();
  const api = useMemo(() => client?.connected ? new DxApi(client) : null, [client]);
  const [tab, setTab] = useState<Tab>('cases');
  const [busy, setBusy] = useState('');
  const [shown, setShown] = useState<Shown | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  async function run<T>(label: string, call: (api: DxApi) => Promise<DxResponse<T>>): Promise<DxResponse<T> | null> {
    if (!api) { openConnect(); return null; }
    setBusy(label); setNotice(null);
    const started = performance.now();
    try {
      const response = await call(api);
      setShown({ label, status: response.status, ms: response.durationMs, eTag: response.eTag, headers: response.headers, data: response.data });
      setLog(current => [{ at: Date.now(), label, status: response.status, ms: response.durationMs, ok: response.ok }, ...current].slice(0, 30));
      return response;
    } catch (error) {
      const status = error instanceof PegaError ? error.status : 0;
      setShown({ label, status, ms: Math.round(performance.now() - started), eTag: '', headers: {}, data: error instanceof PegaError ? error.data : null, error: message(error) });
      setLog(current => [{ at: Date.now(), label, status, ms: Math.round(performance.now() - started), ok: false }, ...current].slice(0, 30));
      setNotice({ text: label.startsWith('Create view of') && status === 404 ? NO_CREATE_VIEW : message(error), error: true });
      return null;
    } finally { setBusy(''); }
  }

  // ---- Cases -------------------------------------------------------------------------------------------------
  const [caseTypes, setCaseTypes] = useState<{ id: string; name: string }[]>([]);
  const [caseType, setCaseType] = useState(() => loadConfig().caseType);
  const [createFields, setCreateFields] = useState<PegaField[]>([]);
  const [createValues, setCreateValues] = useState<Record<string, unknown>>({});
  const [caseId, setCaseId] = useState('');
  const [current, setCurrent] = useState<CaseSummary | null>(null);
  const [work, setWork] = useState<{ assignmentId: string; actionId: string; name: string; fields: PegaField[]; values: Record<string, unknown>; eTag: string } | null>(null);
  const [side, setSide] = useState<Side>('stages');
  const [sideTable, setSideTable] = useState<NormalizedTable | null>(null);
  const [sideInput, setSideInput] = useState('');

  async function loadCaseTypes() {
    const response = await run('List case types', dx => dx.getCaseTypes());
    if (!response) return;
    const list = [...(response.data?.applicationCaseTypes ?? []), ...(response.data?.caseTypes ?? [])].map(item => ({ id: String(item.ID), name: String(item.name ?? item.ID) }));
    setCaseTypes(list);
    if (!caseType && list[0]) setCaseType(list[0].id);
  }
  async function loadCreateView() {
    if (!caseType) return;
    const response = await run(`Create view of ${caseType}`, dx => dx.getCaseType(caseType));
    if (response) { setCreateFields(uiFieldsOf(response.data)); setCreateValues({}); }
  }
  async function openCase(id: string, eTagHint = '') {
    const response = await run(`Open case ${id}`, dx => dx.getCase(id, { viewType: 'none' }));
    if (!response) return;
    setCurrent(caseInfoOf(response.data, response.eTag || eTagHint));
    setCaseId(id); setWork(null); setSideTable(null);
  }
  async function createCase() {
    const response = await run(`Create ${caseType}`, dx => dx.createCase({ caseTypeID: caseType, content: toContent(createValues), viewType: 'none' }));
    if (!response) return;
    const info = caseInfoOf(response.data, response.eTag);
    setNotice({ text: `Created ${info.businessId || info.id}${info.nextAssignmentId ? `; next assignment ${info.nextAssignmentId}` : ''}.` });
    if (info.id) await openCase(info.id, response.eTag);
  }
  async function openAction(assignmentId: string, actionId: string, name: string) {
    const response = await run(`Open ${name}`, dx => dx.getAssignmentAction(assignmentId, actionId, { viewType: 'form' }));
    if (!response) return;
    const fields = uiFieldsOf(response.data);
    const content = caseInfoOf(response.data).content;
    setWork({ assignmentId, actionId, name, fields, values: Object.fromEntries(fields.map(field => [field.property, valueAt(content, field.property)]).filter(([, value]) => value !== undefined)), eTag: response.eTag || current?.eTag || '' });
  }
  async function submitWork(mode: 'submit' | 'save' | 'refresh') {
    if (!work || !current) return;
    const body = { content: toContent(work.values, work.fields) };
    const response = await run(`${mode === 'submit' ? 'Submit' : mode === 'save' ? 'Save for later' : 'Refresh'} ${work.name}`, dx =>
      mode === 'submit' ? dx.performAssignmentAction(work.assignmentId, work.actionId, body, work.eTag, { viewType: 'none' })
        : mode === 'save' ? dx.saveAssignmentAction(work.assignmentId, work.actionId, body, work.eTag)
          : dx.refreshAssignmentAction(work.assignmentId, work.actionId, body, work.eTag));
    if (!response) return;
    if (mode === 'refresh') { setWork({ ...work, fields: uiFieldsOf(response.data).length ? uiFieldsOf(response.data) : work.fields, eTag: response.eTag || work.eTag }); return; }
    const info = caseInfoOf(response.data);
    setNotice({ text: mode === 'save' ? 'Saved for later.' : info.confirmationNote || `Submitted.${info.nextAssignmentId ? ` Next assignment: ${info.nextAssignmentId}.` : ''}` });
    await openCase(current.id, response.eTag);
  }
  async function performCaseAction(actionId: string, name: string) {
    if (!current) return;
    const response = await run(`Case action ${name}`, dx => dx.getCaseAction(current.id, actionId, { viewType: 'form' }));
    if (!response) return;
    // Start from the case's current values (the action response carries them), like Pega's own action form.
    const fields = uiFieldsOf(response.data);
    const content = (response.data as { data?: { caseInfo?: { content?: unknown } } })?.data?.caseInfo?.content;
    setWork({ assignmentId: '', actionId, name, fields, values: Object.fromEntries(fields.map(field => [field.property, valueAt(content, field.property)]).filter(([, value]) => value !== undefined && value !== null)), eTag: response.eTag || current.eTag });
  }
  async function submitCaseAction() {
    if (!work || !current) return;
    const response = await run(`Perform ${work.name}`, dx => dx.performCaseAction(current.id, work.actionId, { content: toContent(work.values, work.fields) }, work.eTag, { viewType: 'none' }));
    if (response) { setNotice({ text: `${work.name} done.` }); await openCase(current.id, response.eTag); }
  }
  async function loadSide(next: Side) {
    setSide(next); setSideTable(null); setSideInput('');
    if (!current || next === 'stages') return;
    const id = current.id;
    const response = await run<unknown>(`${next} of ${id}`, dx => (next === 'attachments' ? dx.getAttachments(id) : next === 'history' ? dx.getCaseHistory(id) : next === 'pulse' ? dx.getMessages(id)
      : next === 'tags' ? dx.getTags(id) : next === 'followers' ? dx.getFollowers(id) : next === 'related' ? dx.getRelatedCases(id) : dx.getParticipants(id)) as Promise<DxResponse<unknown>>);
    if (!response) return;
    const data = response.data as Record<string, unknown>;
    const content = (data?.data as { content?: { pyParticipants?: unknown } } | undefined)?.content;
    // Participants come as data.content.pyParticipants; Pulse as { entryCount, messages } (both verified on 26.1.1).
    const list = data?.attachments ?? (next === 'participants' ? content?.pyParticipants ?? [] : next === 'pulse' ? data?.messages ?? [] : undefined) ?? data?.data ?? data?.messageIDs ?? data?.tags ?? data?.followers ?? data?.relatedCases ?? data?.participants ?? data;
    setSideTable(normalizeDataView(list));
  }
  async function sideAdd(file?: File) {
    if (!current) return;
    const id = current.id, value = sideInput.trim();
    if (side === 'attachments' && file) {
      const upload = await run(`Upload ${file.name}`, dx => dx.uploadAttachment(file, file.name));
      const tempId = upload?.data?.ID;
      if (tempId) await run('Attach to case', dx => dx.linkAttachments(id, [{ type: 'File', category: 'File', ID: String(tempId) }]));
    } else if (value) {
      await run(`Add to ${side}`, dx => side === 'tags' ? dx.addTags(id, [value]) : side === 'followers' ? dx.addFollowers(id, [value]) : side === 'related' ? dx.addRelatedCases(id, [value]) : dx.postMessage(id, value));
    }
    await loadSide(side);
  }
  function insertCase() {
    if (!current) return;
    const summary = createNode('casesummary');
    summary.name = 'Case summary';
    summary.text = [current.name || current.caseTypeName || 'Case', current.businessId || current.id, current.status, current.urgency].join(' | ');
    summary.detail = scalarEntries(current.content).map(([key, value]) => `${humanise(key)} | ${String(value).replace(/\n/g, ' ')}`).join('\n') || summary.detail;
    onInsert(summary, `Inserted a case summary from ${current.businessId || current.id}.`);
  }
  function insertStages() {
    if (!current?.stages.length) return;
    const stages = createNode('stages');
    stages.detail = current.stages.map(stage => stage.name).join('\n');
    stages.value = Math.max(1, current.stages.findIndex(stage => stage.id === current.stage.id) + 1);
    onInsert(stages, 'Inserted the real case stages.');
  }
  function insertSide() {
    if (!sideTable?.rows.length) return;
    const node = createNode(side === 'attachments' ? 'attachments' : side === 'history' ? 'timeline' : 'datatable');
    if (side === 'attachments') node.detail = sideTable.rows.map(row => [row.name ?? row.fileName ?? row.ID, row.size ?? row.category ?? '', row.createdByName ?? row.createdBy ?? ''].map(String).join(' | ')).join('\n');
    else if (side === 'history') node.detail = sideTable.rows.slice(0, 12).map(row => `${String(row.messageKey ?? row.pyMessageKey ?? row.description ?? Object.values(row)[0] ?? '')} | ${String(row.timeStamp ?? row.pxTimeCreated ?? '')}`).join('\n');
    else node.detail = tableToDetail(sideTable, { maxRows: 25 });
    onInsert(node, `Inserted ${side} from ${current?.businessId || current?.id}.`);
  }

  // ---- Data views ---------------------------------------------------------------------------------------------
  const [dataView, setDataView] = useState(worklistDataView);
  const [dvParams, setDvParams] = useState('{}');
  const [dvSelect, setDvSelect] = useState('');
  const [dvFilterText, setDvFilterText] = useState('');
  const [dvPage, setDvPage] = useState(1);
  const [dvSize, setDvSize] = useState(25);
  const [dvTable, setDvTable] = useState<NormalizedTable | null>(null);
  async function queryDataView(page = dvPage) {
    let parameters: Record<string, unknown> = {};
    try { parameters = dvParams.trim() ? JSON.parse(dvParams) : {}; } catch { setNotice({ text: 'Parameters must be JSON, e.g. {"CustomerID": "C-1"}', error: true }); return; }
    const select = dvSelect.split(',').map(item => item.trim()).filter(Boolean);
    const filter = dvFilterText.trim() ? dvFilter(dvFilterText.split(';').map(part => part.trim()).filter(Boolean).map(part => {
      const match = part.match(/^([\w.]+)\s*(=|!=|>=|<=|>|<|~)\s*(.*)$/);
      if (!match) return [part, 'IS_NOT_NULL'] as [string, string];
      const comparator = ({ '=': 'EQ', '!=': 'NEQ', '>': 'GT', '>=': 'GTE', '<': 'LT', '<=': 'LTE', '~': 'CONTAINS' } as Record<string, string>)[match[2]];
      return [match[1], comparator, match[3]] as [string, string, string];
    })) : undefined;
    setDvPage(page);
    const response = await run(`Query ${dataView}`, dx => dx.queryDataView(dataView, { parameters, select: select.length ? select : undefined, filter, paging: { pageNumber: page, pageSize: dvSize } }));
    if (response) setDvTable(normalizeDataView(response.data, select.length ? select : undefined));
  }
  /** Inserts a component bound to this data page (live in Run in Pega and exports), showing the loaded rows as its snapshot. */
  function insertData(kind: 'datatable' | 'list' | 'chart') {
    if (!dvTable?.rows.length) return;
    const columns = dvTable.columns;
    const numeric = columns.find((column, index) => index > 0 && dvTable.rows.every(row => row[column] === undefined || row[column] === '' || !Number.isNaN(Number(row[column]))));
    const fields = kind === 'datatable' ? columns.slice(0, 8) : kind === 'list' ? columns.slice(0, 2) : [columns[0], numeric ?? columns[1] ?? columns[0]];
    const node = createNode(kind);
    node.name = dataView;
    node.text = dataView.replace(/^D_/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
    const source = { ...defaultSource(kind), dataPage: dataView, parameters: dvParams.trim() || '{}', fields, labels: kind === 'datatable' ? fields.map(field => field.replace(/^p[xyz]/, '').replace(/([a-z])([A-Z])/g, '$1 $2')) : [], limit: kind === 'chart' ? 12 : Math.max(dvSize, 10) };
    try { node.source = checkSource(kind, source); }
    catch (error) { setNotice({ text: `Could not bind ${dataView}: ${message(error)}`, error: true }); return; }
    Object.assign(node, snapshot(kind, node.source!, dvTable.rows));
    onInsert(node, `Inserted ${kind === 'datatable' ? 'a data table' : kind === 'list' ? 'a list' : 'a chart'} bound to ${dataView}: live in Run in Pega and exports, change the mapping under Data → Data source.`);
  }

  // ---- Explorer -----------------------------------------------------------------------------------------------
  const [endpointId, setEndpointId] = useState('cases.get');
  const endpoint = dxEndpoint(endpointId);
  const [params, setParams] = useState<Record<string, string>>({});
  const [query, setQuery] = useState<Record<string, string>>({});
  const [bodyText, setBodyText] = useState('');
  const [eTag, setETag] = useState('');
  /** The case the eTag in the box belongs to (an eTag of another case is never sent). */
  const [eTagCase, setETagCase] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const groups = useMemo(() => [...new Set(dxEndpoints.map(item => item.group))], []);
  function pickEndpoint(id: string) {
    const next = dxEndpoint(id);
    setEndpointId(id);
    setBodyText(next.body === undefined ? '' : JSON.stringify(next.body, null, 2));
    setQuery({});
    setParams(current => Object.fromEntries(pathParams(next.path).map(name => [name, current[name] ?? (name === 'caseID' ? current.caseID ?? currentCaseId() : '')])));
    // Keep an eTag read for the case in the box; take the open case's only when the box has none for this case.
    const caseID = params.caseID ?? currentCaseId();
    if (next.needsETag && current?.eTag && caseID === current.id && eTagCase !== caseID) { setETag(current.eTag); setETagCase(caseID); }
  }
  const currentCaseId = () => current?.id ?? '';
  async function send() {
    let body: unknown;
    if (endpoint.multipart) { if (!file) { setNotice({ text: 'Choose a file to upload.', error: true }); return; } const form = new FormData(); form.append('content', file, file.name); body = form; }
    else if (bodyText.trim()) { try { body = JSON.parse(bodyText); } catch { setNotice({ text: 'The body is not valid JSON.', error: true }); return; } }
    // An eTag left over from another case would be refused (412): send it only for the case it was read from.
    const sendETag = eTag && endpoint.method !== 'GET' && (!params.caseID || !eTagCase || eTagCase === params.caseID) ? eTag : undefined;
    const response = await run(`${endpoint.method} ${endpoint.path}`, async dx => dx.call(endpointId, { params, query: Object.fromEntries(Object.entries(query).filter(([, value]) => value !== '')), body, eTag: sendETag }));
    if (response?.eTag) { setETag(response.eTag); setETagCase(params.caseID ?? ''); }
  }
  function curl() {
    const config = loadConfig();
    let path = endpoint.path;
    try { path = pathParams(endpoint.path).reduce((text, name) => text.replace(`{${name}}`, encodeURIComponent(params[name] || `{${name}}`)), endpoint.path); } catch { /* keep template */ }
    const search = new URLSearchParams(Object.entries(query).filter(([, value]) => value)).toString();
    const url = `${config.server.replace(/\/+$/, '') || 'https://<pega-host>'}${config.appPath.replace(/\/+$/, '')}/api/application/v2/${path}${search ? `?${search}` : ''}`;
    const parts = [`curl -X ${endpoint.method} '${url}'`, `-H "Authorization: Bearer $PEGA_TOKEN"`, `-H 'Accept: application/json'`];
    if (eTag && (endpoint.needsETag || endpoint.method !== 'GET')) parts.push(`-H 'If-Match: ${eTag}'`);
    if (endpoint.multipart) parts.push(`-F 'content=@./file.pdf'`);
    else if (bodyText.trim()) parts.push(`-H 'Content-Type: application/json'`, `--data '${bodyText.replace(/'/g, "'\\''").replace(/\s*\n\s*/g, ' ')}'`);
    void navigator.clipboard?.writeText(parts.join(' \\\n  '));
    setNotice({ text: 'cURL copied. Set PEGA_TOKEN in your shell; the studio never copies your token.' });
  }

  const sideTabs: [Side, string][] = [['stages', 'Stages'], ['attachments', 'Attachments'], ['history', 'History'], ['pulse', 'Pulse'], ['tags', 'Tags'], ['followers', 'Followers'], ['related', 'Related'], ['participants', 'Participants']];
  return <div className="dx-workbench">
    <div className="dx-top">
      <div className="dx-tabs" role="tablist">
        {([['cases', 'Cases', Briefcase], ['data', 'Data views', Database], ['explorer', 'API explorer', Terminal]] as const).map(([id, label, Icon]) =>
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}><Icon size={15} />{label}</button>)}
      </div>
      <span className={`dx-status ${api ? 'on' : ''}`} title={api ? shownServer(loadConfig().server) || 'Studio proxy' : 'Connect to Pega to send requests'}><i />{api ? <span>Connected · {shownServer(loadConfig().server) || 'proxy'}</span> : <span>Not connected</span>}<button className={`button small ${api ? 'secondary' : 'primary'}`} onClick={openConnect}>{api ? 'Settings' : 'Connect to Pega'}</button></span>
    </div>
    {notice && <div className={`dx-notice ${notice.error ? 'error' : ''}`} role={notice.error ? 'alert' : 'status'}>{notice.error ? <AlertOctagon size={15} /> : <CheckCircle2 size={15} />}<span>{notice.text}</span></div>}

    <div className="dx-body">
      <div className="dx-main">
        {tab === 'cases' && <>
          <section className="pega-group"><div className="pega-group-head"><h3>Create a case</h3><span>POST /cases</span></div>
            <div className="field-row">
              <label className="field-label" style={{ gridColumn: '1 / -1' }}>Case type{caseTypes.length ? <select value={caseType} onChange={event => { setCaseType(event.target.value); setCreateFields([]); }}>{caseTypes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select> : <input value={caseType} placeholder="ORG-App-Work-CaseType" onChange={event => setCaseType(event.target.value)} />}</label>
            </div>
            <div className="dx-actions">
              <button className="button secondary small" disabled={!!busy} onClick={() => void loadCaseTypes()}><RefreshCw size={13} />List case types</button>
              <button className="button secondary small" disabled={!!busy || !caseType} onClick={() => void loadCreateView()}>Load create view</button>
              <button className={`button ${api && !work ? 'primary' : 'secondary'} small`} disabled={!!busy || !caseType} onClick={() => void createCase()}><Plus size={13} />Create case</button>
            </div>
            {createFields.length > 0 && <div className="dx-form">{createFields.map(field => <FieldInput key={field.property} field={field} value={createValues[field.property]} onChange={value => setCreateValues(current => ({ ...current, [field.property]: value }))} />)}</div>}
          </section>
          <section className="pega-group"><div className="pega-group-head"><h3>Open a case</h3><span>GET /cases/{'{ID}'}</span></div>
            <div className="dx-inline"><input value={caseId} placeholder="ORG-APP-WORK L-1001" onChange={event => setCaseId(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && caseId.trim()) void openCase(caseId.trim()); }} /><button className="button secondary small" disabled={!!busy || !caseId.trim()} onClick={() => void openCase(caseId.trim())}>Open</button></div>
          </section>
          {current && <section className="pega-group dx-case">
            <div className="dx-case-head"><div><small>{current.caseTypeName || current.caseTypeId}</small><h3>{current.name || current.businessId || current.id}</h3><p>{current.businessId || current.id} · <b>{current.status || 'No status'}</b>{current.stage.label && <> · Stage: {current.stage.label}</>}{current.urgency && <> · Urgency {current.urgency}</>}</p></div>
              <div className="dx-actions"><button className="button secondary small" onClick={insertCase}><Plus size={13} />Insert summary</button>{current.stages.length > 0 && <button className="button secondary small" onClick={insertStages}><Plus size={13} />Insert stages</button>}<button className="button secondary small" disabled={!!busy} onClick={() => void openCase(current.id)}><RefreshCw size={13} /></button></div>
            </div>
            <p className="field-help">eTag: <code>{current.eTag || 'not returned (expose the etag header or use the proxy)'}</code></p>
            <h4>Assignments</h4>
            {current.assignments.length ? <ul className="dx-list">{current.assignments.map(item => <li key={item.id}><span><b>{item.name}</b><small>{item.instructions || item.processName} {item.assignee && `· ${item.assignee}`}</small></span>
              <span className="dx-actions">{item.actions.map(action => <button key={action.id} className="button secondary small" disabled={!item.canPerform || !!busy} title={item.canPerform ? '' : 'Not assigned to you'} onClick={() => void openAction(item.id, action.id, action.name)}>{action.name}</button>)}</span></li>)}</ul> : <p className="field-help">No open assignments.</p>}
            {current.availableActions.length > 0 && <><h4>Case actions</h4><div className="dx-actions">{current.availableActions.map(action => <button key={action.id} className="button secondary small" disabled={!!busy} onClick={() => void performCaseAction(action.id, action.name)}>{action.name}</button>)}</div></>}
            {work && <div className="dx-work"><h4>{work.name}<small>{work.assignmentId ? `assignment ${work.assignmentId}` : 'case action'}</small></h4>
              {work.fields.length ? <div className="dx-form">{work.fields.map(field => <FieldInput key={field.property} field={field} value={work.values[field.property]} onChange={value => setWork(currentWork => currentWork && ({ ...currentWork, values: { ...currentWork.values, [field.property]: value } }))} />)}</div> : <p className="field-help">This step has no editable fields in its view.</p>}
              <div className="dx-actions">{work.assignmentId ? <>
                <button className="button primary small" disabled={!!busy} onClick={() => void submitWork('submit')}><Send size={13} />Submit</button>
                <button className="button secondary small" disabled={!!busy} onClick={() => void submitWork('save')}><Save size={13} />Save for later</button>
                <button className="button secondary small" disabled={!!busy} onClick={() => void submitWork('refresh')}><RefreshCw size={13} />Refresh</button>
              </> : <button className="button primary small" disabled={!!busy} onClick={() => void submitCaseAction()}><Send size={13} />Perform</button>}
                <button className="button secondary small" onClick={() => setWork(null)}>Cancel</button></div>
            </div>}
            <div className="dx-side-tabs" role="tablist">{sideTabs.map(([id, label]) => <button key={id} role="tab" aria-selected={side === id} className={side === id ? 'active' : ''} onClick={() => void loadSide(id)}>{label}</button>)}</div>
            {side === 'stages' ? <ol className="dx-stages">{current.stages.map(stage => <li key={stage.id} className={stage.id === current.stage.id ? 'active' : stage.status === 'completed' ? 'done' : ''}>{stage.name}</li>)}{!current.stages.length && <li>Stages are returned with viewType=page or on the case type.</li>}</ol>
              : <>{sideTable ? <MiniTable table={sideTable} /> : busy ? null : <p className="field-help">Nothing loaded.</p>}
                <div className="dx-inline">
                  {side === 'attachments' ? <label className="button secondary small"><FileUp size={13} />Upload file<input type="file" hidden onChange={event => { const chosen = event.target.files?.[0]; if (chosen) void sideAdd(chosen); event.target.value = ''; }} /></label>
                    : ['tags', 'followers', 'related', 'pulse'].includes(side) && <><input value={sideInput} placeholder={side === 'tags' ? 'Tag name' : side === 'followers' ? 'Operator ID' : side === 'related' ? 'Case ID' : 'Message'} onChange={event => setSideInput(event.target.value)} /><button className="button secondary small" disabled={!sideInput.trim() || !!busy} onClick={() => void sideAdd()}><Plus size={13} />Add</button></>}
                  {sideTable && sideTable.rows.length > 0 && <button className="button secondary small" onClick={insertSide}><Plus size={13} />Insert into design</button>}
                </div></>}
          </section>}
        </>}

        {tab === 'data' && <section className="pega-group"><div className="pega-group-head"><b><Database size={13} /></b><h3>Query a data view</h3><span>POST /data_views/{'{ID}'}</span></div>
          <div className="field-row">
            <label className="field-label">Data page<CatalogInput source="dataPages" value={dataView} onChange={event => setDataView(event.target.value.trim())} placeholder="D_CustomerList" /></label>
            <label className="field-label">Page size<select value={dvSize} onChange={event => setDvSize(Number(event.target.value))}>{[10, 25, 50, 100].map(size => <option key={size}>{size}</option>)}</select></label>
            <label className="field-label"><span>Parameters <small>JSON</small></span><input value={dvParams} placeholder='{"CustomerID": "C-1"}' onChange={event => setDvParams(event.target.value)} /></label>
            <label className="field-label"><span>Columns <small>empty = all</small></span><input value={dvSelect} placeholder="pyID, pyLabel, pyStatusWork" onChange={event => setDvSelect(event.target.value)} /></label>
            <label className="field-label">Filter<input value={dvFilterText} placeholder="pyStatusWork=Open; Amount>100; Name~ann" onChange={event => setDvFilterText(event.target.value)} /></label>
          </div>
          <div className="dx-actions">
            <button className={`button ${api ? 'primary' : 'secondary'} small`} disabled={!!busy || !dataView} onClick={() => void queryDataView(1)}><Play size={13} />Run query</button>
            <button className="button secondary small" disabled={!!busy || !dataView} onClick={() => void run(`Metadata of ${dataView}`, dx => dx.getDataViewMetadata(dataView))}>Metadata</button>
            <button className="button secondary small" disabled={!!busy || !dataView} onClick={() => void run(`Count ${dataView}`, dx => dx.countDataView(dataView))}>Count</button>
            {dvTable && <><button className="button secondary small" disabled={dvPage <= 1 || !!busy} onClick={() => void queryDataView(dvPage - 1)}>Previous</button><span className="field-help">Page {dvPage}</span><button className="button secondary small" disabled={!dvTable.hasMore || !!busy} onClick={() => void queryDataView(dvPage + 1)}>Next</button></>}
          </div>
          <p className="field-help">Try <code>D_pyMyWorkList</code> (your worklist) or any list data page exposed to the DX API. Inserted components are snapshots of real rows; bind them to the data page when you publish.</p>
          {dvTable && <><MiniTable table={dvTable} max={25} /><div className="dx-actions"><button className="button secondary small" onClick={() => insertData('datatable')}><Plus size={13} />Insert as data table</button><button className="button secondary small" onClick={() => insertData('list')}><Plus size={13} />Insert as list</button><button className="button secondary small" onClick={() => insertData('chart')}><Plus size={13} />Insert as chart</button></div></>}
        </section>}

        {tab === 'explorer' && <section className="pega-group"><div className="pega-group-head"><b><Terminal size={13} /></b><h3>Any DX API v2 endpoint</h3><span>{dxEndpoints.length} endpoints</span></div>
          <label className="field-label">Endpoint<select value={endpointId} onChange={event => pickEndpoint(event.target.value)}>{groups.map(group => <optgroup key={group} label={group}>{dxEndpoints.filter(item => item.group === group).map(item => <option key={item.id} value={item.id}>{item.method} {item.path} — {item.summary}</option>)}</optgroup>)}</select></label>
          <p className="dx-endpoint"><span className={`method method-${endpoint.method.toLowerCase()}`}>{endpoint.method}</span><code>/api/application/v2/{endpoint.path}</code>{endpoint.needsETag && <span className="pill">If-Match</span>}{endpoint.multipart && <span className="pill">multipart</span>}</p>
          <p className="field-help">{endpoint.summary}{endpoint.uncertain && <><br /><b>Verify on your server:</b> {endpoint.uncertain}</>}{endpoint.verified && <><br /><b>Pega's answer:</b> {endpoint.verified}</>}</p>
          {endpointHelp[endpoint.id] && <EndpointExplained help={endpointHelp[endpoint.id]} />}
          <div className="field-row">
            {pathParams(endpoint.path).map(name => <label key={name} className="field-label"><span className="dx-param-name">{name}<ParamInfo endpointId={endpoint.id} name={name} /></span><input value={params[name] ?? ''} onChange={event => setParams(current => ({ ...current, [name]: event.target.value }))} /></label>)}
            {(endpoint.query ?? []).map(name => { const help = helpFor(endpoint.id, name); return <label key={name} className="field-label"><span className="dx-param-name">?{name}<ParamInfo endpointId={endpoint.id} name={name} /></span>
              {help?.choices ? <select value={query[name] ?? ''} onChange={event => setQuery(current => ({ ...current, [name]: event.target.value }))}>
                <option value="">{help.fallback ? `Pega's default (${help.fallback})` : 'Not sent'}</option>
                {help.choices.map(choice => <option key={choice.value} value={choice.value}>{choice.value}: {choice.plain}</option>)}
              </select>
              : <input value={query[name] ?? ''} placeholder={help?.fallback ? `Empty = ${help.fallback}` : ''} onChange={event => setQuery(current => ({ ...current, [name]: event.target.value }))} />}</label>; })}
            {(endpoint.needsETag || endpoint.method !== 'GET') && <label className="field-label"><span className="dx-param-name">eTag (If-Match)<HelpTip id="dx-etag" label="What is the eTag?">
              <b>eTag (If-Match)</b>
              <span>The case's version stamp. Pega gives it with every case answer and changes it whenever the case changes.</span>
              <span><i>Why set it:</i> Pega only accepts a change made on the latest version, so two people never overwrite each other. With an old stamp Pega answers "conflict" (409/412, sometimes 403 Pega_API_020/021): open the case again and retry.</span>
              <span><i>What to give:</i> Leave it: the explorer fills in the last one it saw for this case. Paste one only to try a specific version.</span>
              <span className="help-tip-tech"><i>Technical:</i> Sent as the If-Match request header; the value comes from the etag response header of the latest GET or change of the same case.</span>
            </HelpTip></span><input value={eTag} placeholder={endpoint.needsETag ? 'Required' : 'Optional'} onChange={event => { setETag(event.target.value); setETagCase(params.caseID ?? ''); }} /></label>}
          </div>
          {endpoint.multipart ? <label className="field-label">File<input type="file" onChange={event => setFile(event.target.files?.[0] ?? null)} /></label>
            : endpoint.method !== 'GET' && endpoint.method !== 'DELETE' && <label className="field-label"><span className="dx-param-name">Body (JSON)<HelpTip id="dx-body" label="What goes in the body?">
              <b>Body</b>
              <span>The values you send to Pega, written as JSON (names in quotes, then a colon and the value).</span>
              <span><i>What to give:</i> <code>content</code> holds the fields by their property name, e.g. <code>{'{ "content": { "CuisineType": "Thai" } }'}</code>. <code>pageInstructions</code> adds or removes rows of lists; leave it <code>[]</code> otherwise.</span>
              <span><i>How it changes the answer:</i> Pega saves only what you send and checks it like the form would; a wrong value comes back as a 422 with a message per field.</span>
              <span className="help-tip-tech"><i>Technical:</i> application/json request body. Property names without the leading dot; embedded pages as nested objects; lists through pageInstructions (APPEND, INSERT, DELETE, UPDATE, REPLACE, MOVE).</span>
            </HelpTip></span><textarea className="code-input" rows={8} value={bodyText} onChange={event => setBodyText(event.target.value)} /></label>}
          <div className="dx-actions"><button className={`button ${api ? 'primary' : 'secondary'} small`} disabled={!!busy} onClick={() => void send()}><Send size={13} />Send</button><button className="button secondary small" onClick={curl}><Copy size={13} />Copy as cURL</button></div>
        </section>}
      </div>

      <aside className="dx-response">
        <div className="dx-response-head"><b>Response</b>{busy && <span><Loader2 size={13} className="spin" />{busy}…</span>}</div>
        {shown ? <>
          <p className="dx-endpoint"><span className={`status ${shown.status >= 200 && shown.status < 300 ? 'ok' : 'bad'}`}>{shown.status || 'ERR'}</span><span>{shown.label}</span><small>{shown.ms} ms</small></p>
          {shown.eTag && <p className="field-help">eTag <code>{shown.eTag}</code></p>}
          {shown.error && <p className="dx-error">{shown.error}</p>}
          <pre className="dx-json">{pretty(presentationOn() ? hidePersonal(shown.data) : shown.data)}</pre>
          {Object.keys(shown.headers).length > 0 && <details><summary>Headers</summary><pre className="dx-json">{pretty(shown.headers)}</pre></details>}
        </> : <div className="dx-empty"><Terminal size={22} /><b>No requests yet</b><p>Responses, status codes, eTags and headers appear here. Requests use your Connect to Pega token and go through the studio proxy when it is on.</p></div>}
        {log.length > 0 && <><div className="dx-response-head"><b>Recent calls</b><button className="icon-button" title="Clear" aria-label="Clear recent calls" onClick={() => setLog([])}><Trash2 size={13} /></button></div>
          <ul className="dx-log">{log.map(entry => <li key={entry.at + entry.label}><span className={`status ${entry.ok ? 'ok' : 'bad'}`}>{entry.status || 'ERR'}</span><span>{entry.label}</span><small>{entry.ms} ms</small></li>)}</ul></>}
      </aside>
    </div>
  </div>;
}

/** What an endpoint does, in plain words first; the technical detail and Pega's documentation one click away. */
function EndpointExplained({ help }: { help: EndpointHelp }) {
  return <div className="dx-explained" role="note">
    <p><b>In plain words:</b> {help.plain}</p>
    <p><b>Use it to:</b> {help.when}</p>
    <p><b>You get back:</b> {help.returns}</p>
    <details><summary>Technical</summary><p>{help.technical}</p></details>
    {help.docs && <p><a href={help.docs} target="_blank" rel="noopener noreferrer">{PEGA_DX_DOCS_LABEL} ↗</a></p>}
  </div>;
}

/** ⓘ beside a parameter (HelpTip): the plain explanation first, then the technical one. */
function ParamInfo({ endpointId, name }: { endpointId: string; name: string }) {
  const help = helpFor(endpointId, name);
  if (!help) return null;
  return <HelpTip id={`dx-${endpointId}-${name}`} label={`What is ${name}?`}>
    <b>{name}</b>
    <span>{help.plain}</span>
    <span><i>Why set it:</i> {help.why}</span>
    <span><i>What to give:</i> {help.give}</span>
    {help.choices && <span className="help-tip-choices">{help.choices.map(choice => <span key={choice.value}><code>{choice.value}</code> {choice.plain}</span>)}</span>}
    {help.fallback && <span><i>Left empty:</i> Pega uses <code>{help.fallback}</code>.</span>}
    <span className="help-tip-tech"><i>Technical:</i> {help.technical}</span>
  </HelpTip>;
}
