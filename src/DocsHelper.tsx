// Ask the docs (Studio guide): search the documentation without AI, or ask a question that is answered only from the
// sections the search found (src/docs-search.ts, ai-server /ask), each fact linked to its section. Uses the person's
// own AI key, like AI assist; without one, the search still works.
import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { BookOpen, Loader2, Search, Sparkles } from 'lucide-react';
import { citations, loadDocsIndex, searchDocs } from './docs-search';
import type { DocHit, DocSection } from './docs-search';
import { askDocs } from './ai-client';

export function DocsHelper({ docsUrl, context }: { docsUrl: string; context: string }) {
  const [sections, setSections] = useState<DocSection[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [asked, setAsked] = useState<{ question: string; hits: DocHit[]; answer: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { let live = true; loadDocsIndex(docsUrl).then(found => { if (live) setSections(found); }, problem => { if (live) setLoadError(problem instanceof Error ? problem.message : String(problem)); }); return () => { live = false; }; }, [docsUrl]);
  const hits = useMemo(() => (sections && query.trim().length > 1 ? searchDocs(sections, query, docsUrl) : []), [sections, query, docsUrl]);
  async function ask(event: FormEvent) {
    event.preventDefault();
    if (!hits.length || busy) return;
    setBusy(true); setError(''); setAsked(null);
    const sent = hits.slice(0, 5);
    try {
      const { answer } = await askDocs(query.trim(), sent.map(hit => ({ title: `${hit.section.pageTitle}: ${hit.section.heading}`, url: hit.url, text: hit.section.text })), context);
      setAsked({ question: query.trim(), hits: sent, answer });
    } catch (problem) { setError(problem instanceof Error ? problem.message : String(problem)); }
    finally { setBusy(false); }
  }
  const cited = asked ? citations(asked.answer, asked.hits) : [];
  return (
    <section className="docs-helper" aria-label="Ask the docs">
      <form onSubmit={ask} className="docs-helper-form">
        <label className="field-label" htmlFor="docs-helper-query">Search or ask the docs</label>
        <div className="docs-helper-row">
          <Search size={15} aria-hidden="true" />
          <input id="docs-helper-query" type="search" value={query} maxLength={1000} placeholder="e.g. Why does my republished component still look old?" onChange={event => { setQuery(event.target.value); setAsked(null); setError(''); }} autoComplete="off" />
          <button type="submit" className="button small" disabled={!hits.length || busy} title={hits.length ? 'Answer from the sections below (uses your AI key)' : 'Type a question first'}>{busy ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}Ask</button>
        </div>
        <small className="field-help">Search needs no AI. <b>Ask</b> sends your question and the best few sections below to Claude with your own AI key; the answer only uses those sections.</small>
      </form>
      {loadError && <p className="field-help error" role="status">The docs search could not load ({loadError}). Use the Documentation link instead.</p>}
      {error && <p className="field-help error" role="status">{error}</p>}
      {asked && <div className="docs-helper-answer" aria-live="polite">
        <p>{asked.answer.split(/(\[\d{1,2}\]|\*\*[^*\n]{1,200}\*\*)/).map((part, index) => {
          // Plain text only (never HTML): [n] becomes a link to that section, **text** bold.
          const match = /^\[(\d{1,2})\]$/.exec(part);
          const hit = match ? asked.hits[Number(match[1]) - 1] : undefined;
          if (hit) return <a key={index} href={hit.url} target="_blank" rel="noopener noreferrer" title={`${hit.section.pageTitle}: ${hit.section.heading}`}>{part}</a>;
          if (/^\*\*[^*]+\*\*$/.test(part)) return <b key={index}>{part.slice(2, -2)}</b>;
          return <span key={index}>{part}</span>;
        })}</p>
        {cited.length > 0 && <small className="field-help">From: {cited.map((hit, index) => <span key={hit.url}>{index ? ' · ' : ''}<a href={hit.url} target="_blank" rel="noopener noreferrer">{hit.section.pageTitle}: {hit.section.heading}</a></span>)}</small>}
      </div>}
      {hits.length > 0 && <ol className="docs-helper-hits">
        {hits.map(hit => <li key={hit.url}><a href={hit.url} target="_blank" rel="noopener noreferrer"><BookOpen size={13} aria-hidden="true" /><b>{hit.section.heading}</b><span>{hit.section.pageTitle}</span></a><p>{hit.excerpt}</p></li>)}
      </ol>}
      {sections && query.trim().length > 1 && !hits.length && <p className="field-help">Nothing in the docs matches. Try other words, or use Report a problem.</p>}
    </section>
  );
}
