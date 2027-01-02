// Projects home (UX round 2026-12-05, mockup 07): Carry on, then one block per project (a Pega application on one
// server) with its designs, its case types drawn as screens while it is the live connection, and New design (blank or a
// template: templates live only here now). Untagged designs are "My designs"; a design moves with its "Move to" menu.
import { useEffect, useState } from 'react';
import { ArrowRight, LayoutTemplate, Plug, Plus, Upload, Workflow } from 'lucide-react';
import { loadFlows } from './flow';
import type { CaseFlow } from './flow';
import { journeyStatus, flowSummary, loadJourney } from './case-journey';
import { publishedRedesigns, storedInPega } from './case-redesign';
import { publishRecords } from './store';
import type { DesignMeta } from './store';
import type { TemplateId, TemplateInfo } from './studio-model';
import { shownServer } from './presentation';
import { designProjects, groupProjects, listConnections, moveDesign, MY_DESIGNS } from './projects';
import type { Project, SavedConnection } from './projects';
import { PROJECTS_CHANGED } from './projects-events';

const ago = (at: number) => { const minutes = Math.round((Date.now() - at) / 60000); return minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min ago` : minutes < 1440 ? `${Math.round(minutes / 60)} h ago` : `${Math.round(minutes / 1440)} d ago`; };

/** A case type drawn as its screen: a header bar, a stage line and a two-column form. */
function ScreenPicture() {
  return <svg className="screen-picture" viewBox="0 0 96 60" aria-hidden="true" focusable="false">
    <rect x="1" y="1" width="94" height="58" rx="5" fill="none" stroke="currentColor" strokeOpacity=".35" />
    <rect x="1" y="1" width="94" height="10" rx="5" fill="var(--c-pega)" opacity=".85" />
    {[10, 32, 54, 76].map((x, index) => <rect key={x} x={x} y="16" width="14" height="3" rx="1.5" fill={index === 1 ? 'var(--c-blue)' : 'currentColor'} opacity={index === 1 ? 1 : .3} />)}
    {[26, 38].map(y => <g key={y}><rect x="10" y={y} width="34" height="7" rx="2" fill="none" stroke="currentColor" strokeOpacity=".4" /><rect x="52" y={y} width="34" height="7" rx="2" fill="none" stroke="currentColor" strokeOpacity=".4" /></g>)}
    <rect x="66" y="50" width="20" height="5" rx="2" fill="var(--c-blue)" />
  </svg>;
}

export function ProjectsHome({ designs, designId, templates, live, onOpen, onNew, onConnect, onCaseType, onPublish }: {
  designs: DesignMeta[]; designId: string; templates: TemplateInfo[];
  /** The live connection's project and case types, while signed in. */
  live: { key: string; caseTypes: { id: string; name: string }[] } | null;
  onOpen: (id: string) => void;
  /** Creates a design in a project ('' = My designs), from a template, optionally named after a case type. */
  onNew: (template: TemplateId, project: string, name?: string) => void;
  /** Opens Connect to Pega, with this saved connection loaded when given. */
  onConnect: (connection?: SavedConnection) => void;
  /** Opens the case type workspace: a recorded case type, or (with a Pega case type) the one for it, made when missing. */
  onCaseType?: (target: { flowId?: string; caseType?: { id: string; name: string }; step?: 'record' }) => void;
  /** Publishes the open design to a ruleset (the top bar's Publish). */
  onPublish?: () => void;
}) {
  const [version, setVersion] = useState(0);
  useEffect(() => { const bump = () => setVersion(value => value + 1); window.addEventListener(PROJECTS_CHANGED, bump); return () => window.removeEventListener(PROJECTS_CHANGED, bump); }, []);
  // Long lists start short: five, then twenty more at a time.
  const [more, setMore] = useState<Record<string, number>>({});
  const upTo = (key: string) => 5 + 20 * (more[key] ?? 0);
  const showMore = (key: string, total: number) => total > upTo(key) && <button type="button" className="button ghost small home-more" onClick={() => setMore(current => ({ ...current, [key]: (current[key] ?? 0) + 1 }))}>Show {Math.min(20, total - upTo(key))} more of {total}</button>;
  const [choosing, setChoosing] = useState<string | null>(null);
  void version;
  const projects = groupProjects(designs, designProjects(), listConnections());
  const recent = [...designs].sort((a, b) => b.updatedAt - a.updatedAt)[0];
  // Case types the person is working on (recorded or built by hand), newest change first.
  let flows: CaseFlow[] = [];
  try { flows = loadFlows(); } catch { /* unreadable storage: none listed */ }
  const memory = loadJourney();
  const working = [...flows].sort((a, b) => b.updatedAt - a.updatedAt);
  const lastFlow = memory.place === 'case' ? flows.find(item => item.id === memory.flowId) : undefined;
  const records = publishRecords();
  const changed = (id: string) => designs.find(entry => entry.id === id)?.updatedAt ?? 0;
  // As the workspace counts them (review fb890da 13): the newest change to the flow or any of its screens and pages.
  const summary = (flow: CaseFlow) => {
    const done = publishedRedesigns(flow, records, changed, storedInPega(flow.id));
    const ids = [...flow.stages.flatMap(stage => stage.steps.flatMap(step => [step.designId, step.redesignId ?? ''])), ...Object.values(flow.pages ?? {})].filter(Boolean) as string[];
    const changedAt = Math.max(flow.updatedAt, ...ids.map(changed));
    return flowSummary(flow, journeyStatus({ flow, connection: { state: 'none' }, published: { count: done.length, ruleset: done[0]?.ruleset, version: done[0]?.rulesetVersion }, exported: memory.exported?.[flow.id], changedAt }));
  };
  const flowFor = (caseTypeId: string) => flows.find(item => item.caseTypeID === caseTypeId);
  const move = (id: string, key: string) => { moveDesign(id, key); setVersion(value => value + 1); };
  const targets = projects.map(project => [project.key, project.name] as const);

  const block = (project: Project) => {
    const isLive = !!live && live.key === project.key;
    const projectKey = project.key === MY_DESIGNS ? '' : project.key;
    return <section key={project.key} className={`home-project ${isLive ? 'is-live' : ''}`} aria-label={project.name}>
      <header className="home-project-head">
        <div><h3>{project.name}</h3>{project.host && <small>{shownServer(project.host)}</small>}</div>
        {project.key === MY_DESIGNS ? <small className="home-note">Not tied to a Pega application</small>
          : isLive ? <span className="home-live"><span aria-hidden="true" />Live</span>
            : project.connection && <button type="button" className="button secondary small" onClick={() => onConnect(project.connection!)}><Plug size={13} />Connect</button>}
        <button type="button" className="button secondary small" aria-expanded={choosing === project.key} onClick={() => setChoosing(open => open === project.key ? null : project.key)}><Plus size={13} />New design</button>
      </header>
      {choosing === project.key && <div className="home-new" role="group" aria-label={`New design in ${project.name}`}>
        {templates.map(template => <button type="button" key={template.id} className="home-template" onClick={() => onNew(template.id, projectKey)}>
          <div className={`template-thumbnail thumbnail-${template.thumb}`}><div /><div /><div /></div><strong>{template.title}</strong><small>{template.category}</small></button>)}
      </div>}
      {isLive && live!.caseTypes.length > 0 && <div className="home-case-types" aria-label="Case types">
        {live!.caseTypes.map(type => { const flow = flowFor(type.id); return <button type="button" key={type.id} className="home-screen" title={flow ? `Open ${type.name}: ${summary(flow)}` : `Record ${type.name} and redesign its screens`} onClick={() => onCaseType ? onCaseType(flow ? { flowId: flow.id } : { caseType: type, step: 'record' }) : onNew('blank', projectKey, type.name)}><ScreenPicture /><span>{type.name}</span><small>{flow ? summary(flow) : 'Not recorded yet'}</small></button>; })}
      </div>}
      {project.designs.length > 0
        ? <><ul className="home-designs">{project.designs.slice(0, upTo(project.key)).map(entry => <li key={entry.id} className={entry.id === designId ? 'current' : ''}>
            <button type="button" className="home-design-open" onClick={() => onOpen(entry.id)}><strong>{entry.name}</strong><small>{entry.id === designId ? 'Open now · ' : ''}{entry.components} parts · {ago(entry.updatedAt)}</small></button>
            <label className="home-move"><span className="sr-only">Move {entry.name} to</span><select value={project.key} onChange={event => move(entry.id, event.target.value)}>
              {targets.map(([key, name]) => <option key={key} value={key}>{key === project.key ? `In ${name}` : `Move to ${name}`}</option>)}</select></label>
          </li>)}</ul>{showMore(project.key, project.designs.length)}</>
        : <p className="field-help">{project.key === MY_DESIGNS ? 'Designs made without a Pega connection land here.' : 'No designs yet.'}</p>}
    </section>;
  };

  return <div className="projects-home">
    <div className="home-top">
      {lastFlow && onCaseType ? <button type="button" className="home-carry-on" onClick={() => onCaseType({ flowId: lastFlow.id })}>
        <span className="home-carry-label">Carry on</span><strong>{lastFlow.name}</strong><small>{summary(lastFlow)}</small><ArrowRight size={16} aria-hidden="true" /></button>
        : recent && <button type="button" className="home-carry-on" onClick={() => onOpen(recent.id)}>
        <span className="home-carry-label">Carry on</span><strong>{recent.name}</strong><small>{ago(recent.updatedAt)}</small><ArrowRight size={16} aria-hidden="true" /></button>}
      <button type="button" className="home-connect" onClick={() => onConnect()}><Plug size={15} aria-hidden="true" />{live ? 'Live connection' : 'Connect to Pega'}<small>{live ? 'Change or add one' : 'Each Pega application becomes a project'}</small></button>
    </div>
    {/* Three ways in: none of them needs the others. */}
    <div className="home-starts" role="group" aria-label="Start something">
      {onCaseType && <button type="button" className="home-start" onClick={() => onCaseType({ step: 'record' })}><Workflow size={18} aria-hidden="true" /><strong>Redesign a case type</strong><small>Record a real case from Pega, redesign its screens, then publish them, export an app, or both.</small></button>}
      <button type="button" className="home-start" onClick={() => onNew('blank', '')}><LayoutTemplate size={18} aria-hidden="true" /><strong>Design a screen</strong><small>Start from a blank page or a template. No Pega connection needed.</small></button>
      {onPublish && <button type="button" className="home-start" onClick={onPublish}><Upload size={18} aria-hidden="true" /><strong>Publish a component</strong><small>Publish the open design to a ruleset as a custom component, without a case type.</small></button>}
    </div>
    {working.length > 0 && onCaseType && <section className="home-project" aria-label="Case types you are working on">
      <header className="home-project-head"><div><h3>Case types you are working on</h3></div></header>
      <ul className="home-designs">{working.slice(0, upTo('case types')).map(flow => <li key={flow.id}>
        <button type="button" className="home-design-open" onClick={() => onCaseType({ flowId: flow.id })}><strong>{flow.name}</strong><small>{summary(flow)}</small></button>
      </li>)}</ul>{showMore('case types', working.length)}
    </section>}
    {projects.map(block)}
  </div>;
}
