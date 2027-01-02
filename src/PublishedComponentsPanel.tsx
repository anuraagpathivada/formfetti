// "Published to Pega" in Insert → Yours: every component this browser published, where Pega uses it (usage map, read
// through Pega's authoring tool) and whether it needs an update after the publish packages moved
// (src/component-health.ts). Reads only: the studio never deletes rules.
import { Fragment, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Copy, Download, RefreshCw, Upload } from 'lucide-react';
import { NO_CHANNEL_TEXT, readUsage, removalSteps, updateCheck, updateDetail, updateLabel, usageChannel, usageAcross, usageLabel, viewLine, whereLine } from './component-health';
import type { AppUsage } from './component-health';
import { lastPublishedText } from './publish-kinds';
import type { PublishRecord } from './publish-kinds';
import { listDesigns, loadStoredDesign, publishRecords } from './store';
import { guardrailReport, pegaFieldSwap, reportMarkdown, reportSummary, SWAP_AFTER } from './guardrail-report';
import { librariesOf, promotionSteps, promotionText, rulesToMove } from './promotion';
import { isStepRedesign, loadFlows } from './flow';
import { loadConfig } from './PegaConnect';
import { patchOf } from './pega';
import { reportedPatch } from './pega-detect';
import { hostsOf } from './shared-text';
import { recordsByServer, serverOrigin } from './publish-servers';
import { downloadEvidence } from './EvidencePanel';
import { loadReport } from './evidence-store';
import { HOSTED } from './HostedGate';
import { HelperPairing, useSetupHelper } from './HelperPairing';
import { groupReleases, pageOf } from './my-work';
import { designProjects, listConnections, MY_DESIGNS, projectKey, projectName } from './projects';
import { Pager } from './MyWork';

// Read once per tab and kept while the tab is open (reading every view takes a few seconds per view batch). One reading per
// application (projectKey): Pega answers for the connected application, so another one's reading is never shown as its own.
let readings: Record<string, AppUsage & { server: string }> = {};
/** The connection a reading belongs to. Servers compare by origin ("https://host/" and "https://host/prweb" are one). */
function scopeNow() {
  const config = loadConfig(), alias = config.appAlias.trim();
  return { server: config.server.trim(), alias, key: projectKey(config), origin: serverOrigin(config.server), app: alias ? projectName(config) : 'your default application' };
}

interface Props {
  /** On My work: one row per component with its releases inside, filters and pages. */
  full?: boolean;
  query: string;
  notify: (text: string, error?: boolean) => void;
  /** `pegaFields`: open the publish window with Pega fields chosen (this time only). */
  onRepublish: (key: string, record: PublishRecord, pegaFields?: boolean) => void;
}

export function PublishedComponentsPanel({ query, notify, onRepublish, full = false }: Props) {
  const all = publishRecords();
  const server = loadConfig().server.trim();
  // Only this server's components are counted, checked and listed for a move; the rest stay one click away.
  const split = recordsByServer(all, server);
  const records = { ...split.unknown, ...split.here };
  const elsewhere = Object.keys(split.other).length;
  const [showOther, setShowOther] = useState(false);
  // Usage is per application. Readings of other applications on this server only ever add uses.
  const { key: appKey, app, origin } = scopeNow();
  const [read, setRead] = useState(readings);
  const usage = read[appKey]?.result ?? null;
  const sameServer = Object.values(read).filter(item => item.server === origin);
  const uses = usageAcross(sameServer, usage);
  // Published after the reading: Pega was not asked about it since, so nothing is said about it being missing or unused.
  const newer = (key: string) => !!usage && all[key].at >= usage.at;
  for (const key of Object.keys(uses)) if (!uses[key].length && all[key] && newer(key)) delete uses[key];
  const otherApps = Object.entries(read).filter(([key, item]) => key !== appKey && item.server === origin).map(([, item]) => item.app);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState('');
  const [openGroup, setOpenGroup] = useState('');
  const [signIn, setSignIn] = useState('');
  const [filter, setFilter] = useState<'all' | 'here' | 'update' | 'used' | 'unused' | 'absent'>('here');
  const [ofApp, setOfApp] = useState('');
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [query]);
  // Online: the setup helper on this computer runs Pega's authoring tool. Its state is asked for (not read from the stored
  // token): a restarted or lapsed helper refuses the old token, and the panel then shows how to pair again in place.
  const { helper, findHelper } = useSetupHelper(HOSTED && !!server);
  const channel = usageChannel({ hosted: HOSTED, helperPaired: helper === 'paired', server });
  const newest = (from: Record<string, PublishRecord>) => Object.keys(from).sort((a, b) => (from[b].at - from[a].at) || a.localeCompare(b));
  const keys = newest(records);
  const index = listDesigns();
  const designs = Object.fromEntries(index.map(entry => [entry.id, entry.name]));
  const savedAt = new Map(index.map(entry => [entry.id, entry.updatedAt]));
  const needle = query.trim().toLowerCase();
  const listed = [...keys, ...(full || showOther || needle ? newest(split.other) : [])];
  const shown = listed.filter(key => !needle || `${key} ${all[key].designName} ${all[key].options?.label ?? ''}`.toLowerCase().includes(needle));
  if (full && !Object.keys(all).length) return <div className="work-empty"><p>Nothing published to Pega yet.</p></div>;
  if (!Object.keys(all).length || (!full && needle && !shown.length)) return null;

  /** The guardrail report (community research R1): built when asked for, from this browser's records and designs. */
  const report = () => guardrailReport({
    records: reported, server, flows: loadFlows(), usage: sameServer.length ? uses : undefined, usageIn: app,
    savedAt: id => savedAt.get(id),
    design: id => { try { return loadStoredDesign(id); } catch { return null; } },
  });
  function downloadReport() {
    const url = URL.createObjectURL(new Blob([reportMarkdown(report(), new Date(), hostsOf(loadConfig().server), reportedPatch(server, patchOf(loadConfig())))], { type: 'text/markdown' }));
    Object.assign(document.createElement('a'), { href: url, download: 'custom-components-guardrail-report.md' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function check() {
    if (!channel) return;
    // One look at the connection for the whole reading: another tab may change it meanwhile.
    const scope = scopeNow();
    setError(''); setSignIn('');
    // Without an alias Pega's tool answers for whatever application it is in, so the answer could not be named.
    if (!scope.alias) { setError('Name the application first: Connect to Pega → Application alias. Usage is read for one application.'); return; }
    setBusy(true);
    try {
      const helperClient = channel === 'helper' ? await import('./setup-helper-client') : null;
      const call = helperClient ? helperClient.helperAuthoring(scope.server, scope.alias) : (await import('./pega-setup')).localAuthoring(scope.server, scope.alias);
      // The helper's authoring tool needs one Pega sign-in per helper session: offer it here, as Explain the application does.
      if (helperClient && !await helperClient.waitForSignIn(call, setSignIn)) throw new Error('Pega’s authoring tool is still waiting for the sign-in. Sign in, then check again.');
      const result = await readUsage(call, keys);
      readings = { ...readings, [scope.key]: { app: scope.app, server: scope.origin, result } };
      setRead(readings);
      const known = keys.filter(key => !result.absent?.includes(key)), used = known.filter(key => result.usage[key].length).length;
      notify(`Read ${result.views} view${result.views === 1 ? '' : 's'} in ${scope.app}: ${used} of the ${known.length} published components it has are used.${result.truncated ? ' Not every view was read; the counts may be low.' : ''}`);
    } catch (failure) {
      setError(`Pega's authoring tool could not read the views: ${failure instanceof Error ? failure.message : String(failure)}`);
    } finally { setBusy(false); }
  }

  async function testReport(key: string, at: number) {
    const evidence = await loadReport(key, at).catch(() => undefined);
    if (evidence) downloadEvidence(evidence); else notify('The report of this release is not in this browser. Only the newest 60 are kept, where they were made.');
  }

  // Pega's search listed no such rule here. For a library component that is said as "not found": how Pega lists those was
  // not checked, so its update note stays.
  const inLibrary = (key: string) => !!(records[key] ?? all[key]).library;
  const isAbsent = (key: string) => key in records && !uses[key]?.length && !newer(key) && !!usage?.absent?.includes(key);

  // The report leaves out what Pega said it does not have here.
  const reported = Object.fromEntries(Object.entries(all).filter(([key]) => !isAbsent(key) || inLibrary(key)));

  /** One published name with its details: a list item in the side panel, or a release inside a row of My work. */
  const row = (key: string) => {
    const other = !(key in records);
    const record = records[key] ?? all[key];
    const used = other ? undefined : uses[key];
    const health = updateCheck(record.build);
    const gone = !other && isAbsent(key);
    const label = gone ? `${inLibrary(key) ? 'Not found' : 'Not'} in ${app}` : usageLabel(used, app);
    const expanded = open === key;
    const designGone = !(record.designId in designs);
    // Read only for the open row: the fields this form draws itself that Pega could draw.
    const swap = (() => { if (!expanded || other || gone || designGone || isStepRedesign(record.designId)) return []; try { return pegaFieldSwap(loadStoredDesign(record.designId), key, all); } catch { return []; } })();
    return <li key={key} className={`library-item published-item ${health.state === 'update' || health.state === 'retired' ? 'needs-update' : ''}`}>
      <button className="published-head" aria-expanded={expanded} onClick={() => setOpen(expanded ? '' : key)} title={expanded ? 'Hide details' : 'Show details'}>
        {expanded ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronRight size={13} aria-hidden="true" />}
        <strong>{key}</strong>
      </button>
      <small className="field-help published-badges">
        {other ? <span className="published-badge badge-unused">Another server</span> : label && <span className={`published-badge ${used?.length ? 'badge-used' : 'badge-unused'}`}>{label}</span>}
        <span className={`published-badge badge-${health.state}`}>{updateLabel(health)}</span>
      </small>
      {expanded && <div className="published-details">
        <p className="field-help">{lastPublishedText(key, record, designs)}</p>
        <p className="field-help">{updateDetail(health)}</p>
        {record.tested && <p className="field-help">Tested {new Date(record.tested.at).toLocaleString()}: {record.tested.problems ? `${record.tested.problems} to look at` : 'all checks passed'}.</p>}
        <div className="library-actions">
          <button className="button ghost small" disabled={designGone} title={designGone ? 'The design it was published from is not in this browser any more.' : 'Opens the publish window for this design with the same name. Nothing is sent yet.'} onClick={() => onRepublish(key, record)}><Upload size={13} />Republish</button>
          {swap.length > 0 && <button className="button ghost small" title="Opens the publish window with Pega fields chosen. Nothing is sent yet." onClick={() => onRepublish(key, record, true)}>Use Pega's own fields</button>}
          {record.tested && <button className="button ghost small" title="The four pictures and every check of the design as it was published" onClick={() => void testReport(key, record.tested!.at)}><Download size={13} />Test report</button>}
        </div>
        {swap.length > 0 && <p className="field-help">Pega can draw {swap.length === 1 ? '1 field' : `${swap.length} fields`} of this form itself ({swap.slice(0, 3).join(', ')}{swap.length > 3 ? ', …' : ''}). Only the layout stays custom. {SWAP_AFTER}</p>}
        {other && <p className="field-help">Published to another Pega server, not to the one under Connect to Pega. Publish again puts it on this one.</p>}
        {!used && !other && channel && <p className="field-help">Choose <strong>Check usage in Pega</strong> to see the views of {app} that use it.</p>}
        {used && used.length > 0 && <ul className="published-views" aria-label={`Views that use ${key}`}>
          {used.map(use => <li key={`${use.className}|${use.view}|${use.ruleSet}|${use.ruleSetVersion}`}><span>{viewLine(use)}</span><small>{whereLine(use)}</small></li>)}
        </ul>}
        {gone && <p className="field-help">Pega’s search found no component with this name in {app}. {inLibrary(key) ? 'Components in a library may not be listed there: look for the library in Dev Studio to be sure.' : 'It was published to another server or application, or removed since.'}</p>}
        {used && !used.length && !gone && <>
          <p className="field-help">No view in {app} uses it. To remove it (the studio never deletes rules):</p>
          <ol className="published-steps">{removalSteps(key, record.ruleset, record.rulesetVersion, app).map(step => <li key={step}>{step}</li>)}</ol>
        </>}
      </div>}
    </li>;
  };
  const toUpdate = (key: string) => ['update', 'retired'].includes(updateCheck((records[key] ?? all[key]).build).state);
  // Undefined: not known (usage not read, published since, or on another server). Unknown never reads as "not used".
  const usedIn = (key: string) => key in records ? uses[key]?.length : undefined;
  const tags = full ? designProjects() : {};
  // A replaced release needs no update when Pega does not have it, or when no view of its own application uses it; the
  // newest one always counts, unless Pega does not have it.
  const groups = !full ? [] : groupReleases(shown, all).map(group => ({ ...group, update: group.keys.some((key, index) => toUpdate(key) && (!isAbsent(key) || inLibrary(key)) && (!index || usedIn(key) !== 0 || tags[all[key].designId] !== appKey)), absent: group.keys.every(isAbsent), used: group.keys.reduce((sum, key) => sum + (usedIn(key) ?? 0), 0), known: group.keys.every(key => usedIn(key) !== undefined || isAbsent(key)), here: group.keys.some(key => key in records), at: Math.max(...group.keys.map(key => all[key].at)) }));
  // The application a design belongs to: its project on My work (none = My designs).
  const names = new Map(listConnections().map(item => [item.key, item.name]));
  const appOf = (key: string) => tags[all[key].designId] || MY_DESIGNS;
  const apps = [...new Set(groups.map(group => appOf(group.name)))].sort();
  const chosen = apps.includes(ofApp) ? ofApp : '';
  const inApp = groups.filter(group => !chosen || appOf(group.name) === chosen);
  const some = inApp.some(group => group.absent);
  // Once Pega said which of them it has, the list starts with those.
  const active = filter === 'here' ? some ? 'here' : 'all' : sameServer.length ? filter : filter === 'update' ? 'update' : 'all';
  const matching = inApp.filter(group => active === 'all' || (active === 'update' ? group.update : active === 'used' ? group.used > 0 : active === 'absent' ? group.absent : active === 'here' ? !group.absent : group.known && !group.used && !group.absent));
  const view = pageOf(matching, page);

  return <section className={`catalogue-group published-components${full ? ' published-full' : ''}`} aria-label="Published to Pega">
    <div className="section-eyebrow">Published to Pega<span>{keys.length}</span></div>
    {!full && <p className="field-help">Components this browser published. See where Pega uses each one before you change or retire it, and which ones need an update after the publish packages moved.</p>}
    {channel
      ? <div className="published-check">
        <button className="button secondary small" onClick={() => void check()} disabled={busy || !keys.length} title={`Finds which screens of ${app} use these components. Changes nothing in Pega.`}>
          <RefreshCw size={13} className={busy ? 'spin' : undefined} />{busy ? 'Reading views…' : usage ? 'Check usage again' : 'Check usage in Pega'}
        </button>
        {usage && !busy && <small className="field-help">{app}: read {usage.views} view{usage.views === 1 ? '' : 's'} at {new Date(usage.at).toLocaleTimeString()}{usage.truncated ? ' (not all: counts may be low)' : ''}.{otherApps.length ? ` Also read: ${otherApps.join(', ')}.` : ''}</small>}
      </div>
      : HOSTED && server && helper !== 'paired' ? <HelperPairing helper={helper} findHelper={findHelper} /> : <p className="field-help published-channel">{NO_CHANNEL_TEXT}</p>}
    <div className="published-check">
      <button className="button ghost small" onClick={downloadReport} title="Downloads a list of your custom components, with Pega's own alternative for each. Reads nothing from Pega.">
        <Download size={13} />Guardrail report
      </button>
      {/* The counts only: no design is opened for the line (the download builds the whole report). */}
      <small className="field-help">{reportSummary(guardrailReport({ records: reported, server, flows: [], usage: sameServer.length ? uses : undefined, usageIn: app, design: () => null }))}</small>
    </div>
    {/* Community research R3: moving the components on, with only the steps that have a source. */}
    <details className="published-promotion">
      <summary title="Shows a checklist. It moves nothing itself.">Move them to another environment</summary>
      <ol className="published-steps">{promotionSteps(records).map(step => <li key={step.text}>{step.text} <small className="field-help">Source: {step.source.split(/(https:\/\/\S+?)(?=;|$|\s)/).map((part, index) => /^https:\/\//.test(part) ? <a key={index} href={part} target="_blank" rel="noopener noreferrer">{part.startsWith('https://forums.pega.com/') ? `forum ${part.replace('https://forums.pega.com/', '')}` : "Pega's PCore API changes"}</a> : part)}</small></li>)}</ol>
      {rulesToMove(records).length > 0 && <><p className="field-help">Standalone components to move (Rule-UI-Component):</p>
      <ul className="published-steps">{rulesToMove(records).map(group => <li key={group.ruleset}><b>{group.ruleset}</b>: {group.keys.length} component{group.keys.length === 1 ? '' : 's'}</li>)}</ul></>}
      {librariesOf(records).length > 0 && <><p className="field-help">Component libraries to move (with their components and files):</p><ul className="published-steps">{librariesOf(records).map(library => <li key={library}><b>{library}</b></li>)}</ul></>}
      <p className="field-help">Pega's documentation names no steps for components in product rules or Deployment Manager pipelines beyond moving the rules.</p>
      <button className="button ghost small" onClick={() => { void navigator.clipboard?.writeText(promotionText(records)).then(() => notify('Copied the checklist and the list of rules to move.'), () => notify('The browser did not allow copying.', true)); }}><Copy size={13} />Copy the checklist</button>
    </details>
    {signIn && <p className="field-help" role="status">Pega's authoring tool needs you to sign in once per helper session. <a className="button secondary small" href={signIn} target="_blank" rel="noopener noreferrer">Sign in to Pega</a></p>}
    {error && /no longer accepts this studio|pair/i.test(error) && helper === 'paired' && <button className="link-button" onClick={() => { setError(''); void findHelper(); }}>Check the helper again</button>}
    {error && <p className="field-help published-error" role="alert">{error}</p>}
    {full && <div className="work-filters">
      <label className="work-select"><select aria-label="Show" value={active} onChange={event => { setFilter(event.target.value as typeof filter); setPage(0); }}>
        {some && <option value="here">In {app} ({inApp.filter(group => !group.absent).length})</option>}<option value="all">All components ({inApp.length})</option><option value="update">Update needed ({inApp.filter(group => group.update).length})</option>
        {sameServer.length > 0 && <><option value="used">Used in Pega ({inApp.filter(group => group.used > 0).length})</option><option value="unused">Not used in {app} ({inApp.filter(group => group.known && !group.used && !group.absent).length})</option><option value="absent">Not found in {app} ({inApp.filter(group => group.absent).length})</option></>}</select></label>
      {apps.length > 1 && <label className="work-select"><select aria-label="Application" title="The project each design belongs to on My work" value={chosen} onChange={event => { setOfApp(event.target.value); setPage(0); }}>
        <option value="">All applications</option>{apps.map(key => <option key={key} value={key}>{key === MY_DESIGNS ? 'My designs (no application)' : names.get(key) ?? (key.split('|')[1] || key)}</option>)}</select></label>}
    </div>}
    {full && (view.total ? <table className="work-table"><thead><tr><th scope="col">Name</th><th scope="col">Status</th><th scope="col" className="work-wide">Used in</th><th scope="col" className="work-wide">Ruleset</th><th scope="col">Published</th></tr></thead>
      <tbody>{view.items.map(group => { const newest = all[group.name]; const expanded = openGroup === group.name; return <Fragment key={group.name}>
        <tr className={expanded ? 'open' : ''}><td><button type="button" className="published-head" aria-expanded={expanded} onClick={() => { setOpenGroup(expanded ? '' : group.name); setOpen(expanded ? '' : group.name); }}>{expanded ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronRight size={13} aria-hidden="true" />}<strong title={group.name}>{group.name}</strong></button>{group.keys.length > 1 && <span className="work-note">{group.keys.length} releases</span>}</td>
          <td><span title={group.update ? 'Built with older Pega packages than the studio uses today. Open the row and choose Republish.' : undefined} className={`published-badge badge-${group.update ? 'update' : group.absent ? 'unused' : updateCheck(newest.build).state}`}>{group.update ? 'Update needed' : group.absent ? '–' : updateLabel(updateCheck(newest.build))}</span></td>
          <td className="work-wide" title={group.absent ? `${inLibrary(group.name) ? 'Not found' : 'Not'} in ${app}` : group.known && !group.used ? `Not used in ${app}` : undefined}>{!group.here ? 'Another server' : group.used ? `${group.used} view${group.used === 1 ? '' : 's'}` : group.absent ? inLibrary(group.name) ? 'Not found' : 'Not in this app' : group.known ? 'Not used in this app' : 'Not read'}</td>
          <td className="work-wide">{newest.ruleset ? `${newest.ruleset} ${newest.rulesetVersion ?? ''}` : '–'}</td><td className="work-when">{group.at ? new Date(group.at).toLocaleDateString('en-GB', { dateStyle: 'medium' }) : '–'}</td></tr>
        {expanded && <tr className="work-inside"><td colSpan={5}><ul className="library-list">{group.keys.map(row)}</ul></td></tr>}
      </Fragment>; })}</tbody></table> : <div className="work-empty"><p>No published components match.</p></div>)}
    {full && <Pager view={view} onPage={setPage} what="published components" />}
    {!full && <ul className="library-list">{shown.map(row)}</ul>}
    {!full && elsewhere > 0 && !needle && <button className="link-button" aria-expanded={showOther} onClick={() => setShowOther(value => !value)}>{showOther ? 'Hide' : 'Show'} {elsewhere} published to other servers</button>}
  </section>;
}
