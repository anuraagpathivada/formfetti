// My work: everything the person made, on one full page in place of the canvas (new layout; 2026-12-29: long lists
// belong in the middle, not in the side panel or a window). Each tab finds, filters and pages its own list.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Copy, Frame, LayoutTemplate, PanelsTopLeft, Pin, PinOff, Plug, Plus, Search, Sparkles, Trash2, Workflow, X } from 'lucide-react';
import { flowSummary, journeyStatus, loadJourney } from './case-journey';
import { publishedRedesigns, storedInPega } from './case-redesign';
import { loadFlows } from './flow';
import type { CaseFlow } from './flow';
import { findDesigns, pageOf, WORK_TABS } from './my-work';
import type { DesignQuery, WorkTab } from './my-work';
import { shownServer } from './presentation';
import { designProjects, groupProjects, listConnections, moveDesign, MY_DESIGNS } from './projects';
import type { SavedConnection } from './projects';
import { PROJECTS_CHANGED } from './projects-events';
import { PanelTabs } from './SectionHead';
import { publishRecords } from './store';
import type { DesignMeta } from './store';
import type { TemplateId, TemplateInfo } from './studio-model';

const ago = (at: number) => { const minutes = Math.round((Date.now() - at) / 60000); return minutes < 1 ? 'Just now' : minutes < 60 ? `${minutes} min ago` : minutes < 1440 ? `${Math.round(minutes / 60)} h ago` : minutes < 43200 ? `${Math.round(minutes / 1440)} d ago` : new Date(at).toLocaleDateString('en-GB', { dateStyle: 'medium' }); };

/** "1–25 of 222" with Previous and Next; nothing when everything fits on one page. */
export function Pager({ view, onPage, what }: { view: { page: number; pages: number; from: number; to: number; total: number }; onPage: (page: number) => void; what: string }) {
  if (view.pages < 2) return null;
  return <nav className="work-pager" aria-label={`Pages of ${what}`}>
    <span role="status">{view.from}–{view.to} of {view.total}</span>
    <button type="button" className="icon-button" aria-label="Previous page" disabled={!view.page} onClick={() => onPage(view.page - 1)}><ChevronLeft size={16} /></button>
    <button type="button" className="icon-button" aria-label="Next page" disabled={view.page >= view.pages - 1} onClick={() => onPage(view.page + 1)}><ChevronRight size={16} /></button>
  </nav>;
}

export interface ShellCard { id: string; title: string; detail: string }
export function MyWork({ unsaved, tab, onTab, creating, onCreating, backTo, onClose, designs, designId, places, pins, onPin, readOnly, live, templates, shells, shellTemplates, shellPicture, library, published, publishedCount, componentCount, spaceBar, extras, onOpen, onNew, onDuplicate, onDelete, onConnect, onCaseType, onNewShell, ownTool, figma }: {
  tab: WorkTab; onTab: (tab: WorkTab) => void; creating: boolean; onCreating: (open: boolean) => void;
  backTo: string; onClose: () => void;
  /** The design that is open but was never saved, so it is in no list: shown first, so it does not look lost. */
  unsaved?: DesignMeta;
  designs: DesignMeta[]; designId: string; places: ReadonlyMap<string, string>; pins: readonly string[]; onPin: (id: string) => void; readOnly: boolean;
  live: { key: string; caseTypes: { id: string; name: string }[] } | null;
  templates: TemplateInfo[]; shells: DesignMeta[]; shellTemplates: readonly ShellCard[];
  /** A small drawing of a starter shell or of one of the person's own shells. */
  shellPicture: (from: 'template' | 'design', id: string) => ReactNode;
  library: (query: string) => ReactNode; published: (query: string) => ReactNode; publishedCount: number; componentCount: number;
  spaceBar: ReactNode; extras: ReactNode;
  onOpen: (id: string) => void; onNew: (template: TemplateId, project: string) => void; onDuplicate: (id: string) => void; onDelete: (id: string) => void;
  onConnect: (connection: SavedConnection) => void;
  onCaseType: (target: { flowId?: string; caseType?: { id: string; name: string }; step?: 'record' | 'application'; sample?: boolean }) => void;
  onNewShell: (id: string) => void;
  /** New → From your AI tool; absent online, where there is no folder on the person's computer. */
  ownTool?: ReactNode;
  /** From Figma (the local studio only: its own server reads the frame). */
  figma?: ReactNode;
}) {
  const [query, setQuery] = useState<Omit<DesignQuery, 'text'>>({ project: 'all', show: 'all', sort: 'changed' });
  const [text, setText] = useState('');
  const [page, setPage] = useState(0);
  const [confirm, setConfirm] = useState('');
  const [from, setFrom] = useState<'' | 'figma' | 'tool'>('');
  const [, setVersion] = useState(0);
  const root = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { const bump = () => setVersion(value => value + 1); window.addEventListener(PROJECTS_CHANGED, bump); return () => window.removeEventListener(PROJECTS_CHANGED, bump); }, []);
  useEffect(() => { title.current?.focus(); }, []);
  // Another tab starts with an empty search on its first page.
  useEffect(() => { setText(''); setPage(0); setConfirm(''); }, [tab]);
  useEffect(() => { root.current?.scrollTo({ top: 0 }); }, [tab, page]);
  // Escape steps back once: the delete question, the search, the New section, then the page. On the window, so it works
  // wherever the focus is; a menu, the dock or the command palette open above the page keeps its own Escape.
  const keep = () => { const id = confirm; setConfirm(''); requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-bin="${CSS.escape(id)}"]`)?.focus()); };
  const step = useRef(() => {});
  step.current = () => { if (confirm) keep(); else if (text) { setText(''); setPage(0); } else if (creating) onCreating(false); else onClose(); };
  useEffect(() => {
    // The key press that closed a window above and brought this page back is not one for the page.
    const since = performance.now();
    const escape = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key !== 'Escape' || event.timeStamp < since || event.defaultPrevented || document.querySelector('.palette, [role=dialog], .ui-size-menu') || target?.closest?.('.dock-panel, .dock-tabs')) return;
      step.current();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, []);
  const change = (next: Partial<typeof query>) => { setQuery(current => ({ ...current, ...next })); setPage(0); };

  const tags = designProjects();
  const projects = groupProjects(designs, tags, listConnections());
  const project = projects.find(item => item.key === query.project);
  const projectOf = (id: string) => tags[id] || MY_DESIGNS;
  const newIn = query.project !== 'all' ? query.project === MY_DESIGNS ? '' : query.project : live?.key ?? '';
  const needle = text.trim().toLowerCase();

  let flows: CaseFlow[] = [];
  try { flows = loadFlows(); } catch { /* unreadable storage: none listed */ }
  const waiting = (live?.caseTypes ?? []).filter(type => !flows.some(flow => flow.caseTypeID === type.id));
  const counts: Record<WorkTab, number | undefined> = { designs: designs.length + (unsaved ? 1 : 0), cases: flows.length + waiting.length, shells: undefined, components: componentCount, published: publishedCount };

  const projectSelect = (item: DesignMeta) => <select aria-label={`Project of ${item.name}`} value={projectOf(item.id)} onChange={event => { moveDesign(item.id, event.target.value); setVersion(value => value + 1); }}>{projects.map(entry => <option key={entry.key} value={entry.key}>{entry.name}</option>)}</select>;

  function designsBody() {
    const found = findDesigns(designs, { ...query, text }, { place: id => places.get(id) ?? '', project: projectOf, pins });
    const view = pageOf(found, page);
    const first = unsaved && page === 0 && query.project === 'all' && query.show === 'all' && unsaved.name.toLowerCase().includes(needle) ? unsaved : undefined;
    return <>
      {spaceBar}
      <div className="work-filters">
        <label className="work-select"><select aria-label="Project" value={query.project} onChange={event => change({ project: event.target.value })}>
          <option value="all">All projects</option>{projects.map(item => <option key={item.key} value={item.key}>{item.name}{item.host ? ` · ${shownServer(item.host)}` : ''} ({item.designs.length})</option>)}</select></label>
        <label className="work-select"><select aria-label="Show" value={query.show} onChange={event => change({ show: event.target.value as DesignQuery['show'] })}>
          <option value="all">All designs</option><option value="case">In a case type</option><option value="free">Not in a case type</option><option value="pinned">Pinned</option></select></label>
        <label className="work-select"><select aria-label="Sort by" value={query.sort} onChange={event => change({ sort: event.target.value as DesignQuery['sort'] })}>
          <option value="changed">Last changed</option><option value="name">Name</option></select></label>
        {project?.connection && live?.key !== project.key && <button type="button" className="button secondary" onClick={() => onConnect(project.connection!)}><Plug size={14} />Connect to {project.name}</button>}
      </div>
      {view.total || first ? <table className="work-table"><thead><tr><th scope="col">Name</th><th scope="col" className="work-wide">Used in</th><th scope="col" className="work-mid">Project</th><th scope="col">Changed</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>{first && <tr className="current"><td><button type="button" className="work-open" onClick={onClose} title={first.name}>{first.name}</button><span className="work-note">Open now</span></td>
          <td className="work-wide">–</td><td className="work-mid">–</td><td className="work-when">Not saved yet</td><td /></tr>}
          {view.items.map(item => { const pinned = pins.includes(item.id); return <tr key={item.id} className={item.id === designId ? 'current' : ''}>
          <td><button type="button" className="work-open" onClick={() => onOpen(item.id)} title={item.name}>{item.name}</button>{item.id === designId && <span className="work-note">Open now</span>}{!readOnly && projects.length > 1 && <span className="work-under">{projectSelect(item)}</span>}</td>
          <td className="work-wide" title={places.get(item.id)}>{places.get(item.id) ?? '–'}</td>
          <td className="work-mid">{readOnly || projects.length < 2 ? projects.find(entry => entry.key === projectOf(item.id))?.name
            : projectSelect(item)}</td>
          <td className="work-when">{ago(item.updatedAt)}</td>
          <td className="work-actions">{confirm === item.id
            ? <span role="group" aria-label={`Delete ${item.name}?`}><button type="button" className="button danger small" onClick={() => { setConfirm(''); onDelete(item.id); title.current?.focus(); }}>Delete</button><button type="button" className="button secondary small" autoFocus onClick={keep}>Keep</button></span>
            : <><button type="button" className="icon-button" aria-pressed={pinned} title={pinned ? 'Unpin' : 'Pin to the side panel'} aria-label={`${pinned ? 'Unpin' : 'Pin'} ${item.name}`} onClick={() => onPin(item.id)}>{pinned ? <PinOff size={15} /> : <Pin size={15} />}</button>
              {!readOnly && <><button type="button" className="icon-button" title="Make a copy" aria-label={`Duplicate ${item.name}`} onClick={() => onDuplicate(item.id)}><Copy size={15} /></button>
                <button type="button" className="icon-button" title="Delete" data-bin={item.id} aria-label={`Delete ${item.name}`} onClick={() => setConfirm(item.id)}><Trash2 size={15} /></button></>}</>}</td>
        </tr>; })}</tbody></table>
        : <div className="work-empty"><p>{designs.length ? 'No designs match.' : 'No designs yet.'}</p>{designs.length ? <button type="button" className="button secondary" onClick={() => { setText(''); change({ project: 'all', show: 'all' }); }}>Clear the filters</button> : <button type="button" className="button secondary" onClick={() => onCreating(true)}><Plus size={14} />New design</button>}</div>}
      <Pager view={view} onPage={setPage} what="designs" />
      {extras}
    </>;
  }

  function casesBody() {
    const records = publishRecords();
    const changed = (id: string) => designs.find(entry => entry.id === id)?.updatedAt ?? 0;
    const exported = loadJourney().exported;
    const changedAt = (flow: CaseFlow) => Math.max(flow.updatedAt, ...([...flow.stages.flatMap(stage => stage.steps.flatMap(step => [step.designId, step.redesignId ?? ''])), ...Object.values(flow.pages ?? {})].filter(Boolean) as string[]).map(changed));
    const summary = (flow: CaseFlow) => { const done = publishedRedesigns(flow, records, changed, storedInPega(flow.id));
      return flowSummary(flow, journeyStatus({ flow, connection: { state: 'none' }, published: { count: done.length, ruleset: done[0]?.ruleset, version: done[0]?.rulesetVersion }, exported: exported?.[flow.id], changedAt: changedAt(flow) })); };
    const mine = flows.map(flow => ({ flow, at: changedAt(flow) })).filter(({ flow }) => flow.name.toLowerCase().includes(needle)).sort((a, b) => b.at - a.at);
    const view = pageOf(mine, page);
    const others = waiting.filter(type => type.name.toLowerCase().includes(needle));
    return <>
      {!readOnly && flows.some(flow => !flow.sample) && flows.filter(flow => !flow.sample).length + waiting.length > 1 && <div className="work-filters"><button type="button" className="button secondary" onClick={() => onCaseType({ step: 'application' })}><Workflow size={14} />Redesign all case types together</button></div>}
      {view.total > 0 && <table className="work-table"><thead><tr><th scope="col">Name</th><th scope="col">Progress</th><th scope="col">Changed</th></tr></thead>
        <tbody>{view.items.map(({ flow, at }) => <tr key={flow.id}><td><button type="button" className="work-open" onClick={() => onCaseType({ flowId: flow.id })}>{flow.name}</button></td><td>{summary(flow)}</td><td className="work-when">{ago(at)}</td></tr>)}</tbody></table>}
      <Pager view={view} onPage={setPage} what="case types" />
      {others.length > 0 && <section aria-label="In Pega, not recorded yet"><h2>In Pega, not recorded yet</h2><div className="work-chips">{others.map(type => <button type="button" key={type.id} className="button secondary" onClick={() => onCaseType({ caseType: type, step: 'record' })}><Workflow size={14} />{type.name}</button>)}</div></section>}
      {!view.total && !others.length && <div className="work-empty"><p>{needle ? 'No case types match.' : 'No case types yet.'}</p>{!needle && <button type="button" className="button secondary" onClick={() => onCaseType({ step: 'record' })}><Workflow size={14} />Record a case type</button>}{!needle && !readOnly && <button type="button" className="button secondary" onClick={() => onCaseType({ sample: true })}>Try the sample claim</button>}</div>}
    </>;
  }

  function shellsBody() {
    const mine = shells.filter(item => item.name.toLowerCase().includes(needle));
    const starters = shellTemplates.filter(item => `${item.title} ${item.detail}`.toLowerCase().includes(needle));
    const view = pageOf(mine, page, 9);
    const card = (key: string, name: string, about: string, picture: ReactNode, label: string, open: () => void) => <div key={key} className="section-card">
      <button type="button" className="section-card-button" aria-label={label} onClick={open} />
      <span className="section-thumb" aria-hidden="true" inert><span className="section-thumb-inner">{picture}</span></span><strong aria-hidden="true">{name}</strong><small aria-hidden="true">{about}</small></div>;
    return <>
      <p className="work-lead">The menu and frame around every page of an exported app. Pega's portal keeps its own.</p>
      {mine.length > 0 && <section aria-label="Your shells"><h2>Your shells</h2><div className="shell-gallery work-cards">{view.items.map(item => card(item.id, item.name, item.id === designId ? 'Open now' : ago(item.updatedAt), shellPicture('design', item.id), `Open ${item.name}`, () => onOpen(item.id)))}</div><Pager view={view} onPage={setPage} what="your shells" /></section>}
      {starters.length > 0 && !readOnly && <section aria-label="Start a shell"><h2>Start a shell</h2><div className="shell-gallery work-cards">{starters.map(item => card(item.id, item.title, item.detail, shellPicture('template', item.id), `${item.title}: ${item.detail}. Start a new App shell from it`, () => onNewShell(item.id)))}</div></section>}
      {!mine.length && (!starters.length || readOnly) && <div className="work-empty"><p>{needle ? 'No shells match.' : 'No shells yet.'}</p></div>}
    </>;
  }

  return <main
    // A held Enter presses a button once, and the second half of a double click never lands on the row action beside it.
    onKeyDownCapture={event => { if (event.repeat && event.key === 'Enter' && (event.target as HTMLElement).closest('button')) event.preventDefault(); }}
    onClickCapture={event => { if (event.detail > 1 && (event.target as HTMLElement).closest('.work-actions .icon-button')) { event.preventDefault(); event.stopPropagation(); } }}
    ref={root} className="my-work" aria-labelledby="my-work-title">
    <div className="work-page">
      <header className="work-head">
        <button type="button" className="button ghost work-back" onClick={onClose}><ArrowLeft size={15} /><span>{backTo}</span></button>
        <div className="work-title"><h1 id="my-work-title" ref={title} tabIndex={-1}>My work</h1>
          {!readOnly && <button type="button" className={`button ${creating ? 'secondary' : 'primary'}`} aria-expanded={creating} title={creating ? undefined : 'Start a screen, a case type or an app shell'} onClick={() => onCreating(!creating)}>{creating ? <X size={15} /> : <Plus size={15} />}{creating ? 'Close' : 'New'}</button>}</div>
      </header>
      {creating && !readOnly && <section className="work-new" aria-label="Start something new">
        <div className="work-chips"><button type="button" className="button secondary" onClick={() => onNew('blank', newIn)}><LayoutTemplate size={14} />Blank screen</button>
          <button type="button" className="button secondary" onClick={() => onCaseType({ step: 'record' })}><Workflow size={14} />Case type from Pega</button>
          <button type="button" className="button secondary" onClick={() => { onCreating(false); onTab('shells'); }}><PanelsTopLeft size={14} />App shell</button>
          {figma && <button type="button" className="button secondary" aria-expanded={from === 'figma'} onClick={() => setFrom(from === 'figma' ? '' : 'figma')}><Frame size={14} />From Figma</button>}
          {ownTool && <button type="button" className="button secondary" aria-expanded={from === 'tool'} onClick={() => setFrom(from === 'tool' ? '' : 'tool')}><Sparkles size={14} />From your AI tool</button>}</div>
        {from === 'figma' && figma ? figma : from === 'tool' && ownTool ? ownTool : <>
        <h2>Or start from a template</h2>
        <div className="work-templates">{templates.filter(item => item.id !== 'blank').map(item => <button type="button" key={item.id} className="home-template" onClick={() => onNew(item.id, newIn)}><div className={`template-thumbnail thumbnail-${item.thumb}`}><div /><div /><div /></div><strong>{item.title}</strong><small>{item.category}</small></button>)}</div></>}
      </section>}
      <div className="work-bar"><PanelTabs label="My work" controls="work-panel" value={tab} onChange={onTab} tabs={WORK_TABS.map(([id, label]) => [id, label, counts[id]] as const)} />
        <label className="search-field work-search"><Search size={15} aria-hidden="true" /><input value={text} placeholder="Search" aria-label={`Search ${WORK_TABS.find(([id]) => id === tab)![1].toLowerCase()}`} onChange={event => { setText(event.target.value); setPage(0); }} />{text && <button type="button" aria-label="Clear search" onClick={() => setText('')}><X size={13} /></button>}</label></div>
      <div id="work-panel" role="tabpanel" aria-label={WORK_TABS.find(([id]) => id === tab)![1]} className={`work-body work-${tab}`}>
        {tab === 'designs' ? designsBody() : tab === 'cases' ? casesBody() : tab === 'shells' ? shellsBody() : tab === 'components' ? library(text) : published(text)}
      </div>
    </div>
  </main>;
}
