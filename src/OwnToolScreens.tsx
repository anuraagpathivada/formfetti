// My work → New → From your AI tool: the screens the person's own tool (Claude Code, Copilot, Cursor…) wrote in
// screens/mine, drawn and checked here, and opened as new designs. No API key in the studio. What a file may say:
// src/screen-file.ts, which the tool's own check uses too. The studio never writes in that folder.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import { ConnectTool, CopyText, SharedList, useOwnTool } from './OwnToolConnect';
import { proposedProperties, unknownDataPages, unknownSourceFields } from './ai-grounding';
import { getCatalog } from './pega-catalog';
import { offline, readScreen } from './screen-file';
import type { ScreenReading } from './screen-file';
import type { ScreenFile, ScreenFiles } from './screen-folder-server';
import type { Design } from './studio';

const REQUEST = 'Use Formfetti. Design a screen where a tenant reports a water leak.';
const many = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
const plain = (error: unknown) => error instanceof Error ? error.message : String(error);

async function ask(): Promise<ScreenFiles> {
  const response = await fetch('/screen-folder', { headers: { 'x-studio-screens': '1' } });
  const body = await response.json().catch(() => ({})) as ScreenFiles & { error?: string };
  if (!response.ok || !Array.isArray(body.files)) throw new Error(body.error ?? `The studio's server answered ${response.status}.`);
  return body;
}

/** What the connected application does not have. Nothing when the studio has not read an application. */
export function strangers(design: Design): string[] {
  const catalog = getCatalog();
  const line = (names: string[], what: string) => names.length ? [`${what}: ${names.slice(0, 8).join(', ')}${names.length > 8 ? ', …' : ''}.`] : [];
  return [...line(proposedProperties(design, catalog), 'Properties not in your application yet'), ...line(unknownDataPages(design, catalog), 'Data pages not in your application'), ...line(unknownSourceFields(design, catalog), 'Fields the data page does not have')];
}

function ScreenRow({ item, index, reading, draw, onOpen }: { index: number; item: ScreenFile; reading: ScreenReading | null; draw: (design: Design, id: string) => ReactNode; onOpen: () => void }) {
  const design = reading?.design, title = reading?.name || item.file, fix = item.problem ? [item.problem] : reading?.fix ?? [];
  const picture = useMemo(() => { try { return design ? draw(offline(design), `own-${index}`) : null; } catch { return null; } }, [design, index]); // eslint-disable-line react-hooks/exhaustive-deps
  const notes = design ? [...strangers(design), ...reading.note] : [];
  const more = (names: string[]) => `${names.slice(0, 12).join(', ')}${names.length > 12 ? ` and ${names.length - 12} more` : ''}`;
  return <li className="own-screen">
    <div className="own-screen-pic" data-design-sample aria-hidden="true" inert>{picture}</div>
    <div className="own-screen-text">
      <h4>{title}</h4>
      <small>{item.file} · {new Date(item.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</small>
      {reading?.about && <p><span className="own-screen-label">Your tool says:</span> {reading.about}</p>}
      {design && reading.properties.length > 0 && <p><span className="own-screen-label">Saves to or shows:</span> {more(reading.properties)}</p>}
      {design && reading.dataPages.length > 0 && <p><span className="own-screen-label">Reads:</span> {more(reading.dataPages)}</p>}
      {design && reading.hosts.length > 0 && <p><span className="own-screen-label">When you open it, it loads from:</span> {more(reading.hosts)}</p>}
      {fix.length > 0 && <div className="field-error"><p>{many(fix.length, 'thing')} to fix. Ask your tool to fix this.</p><ul>{fix.slice(0, 4).map((line, at) => <li key={at}>{line}</li>)}{fix.length > 4 && <li>and {fix.length - 4} more</li>}</ul></div>}
      {notes.length > 0 && <details><summary>{many(notes.length, 'note')}</summary><ul>{notes.map((line, index) => <li key={index}>{line}</li>)}</ul></details>}
      {design && <button type="button" className="button secondary small" aria-label={`Open as new design: ${title}`} onClick={onOpen}>Open as new design</button>}
    </div>
  </li>;
}

export function OwnToolScreens({ draw, onOpen }: { draw: (design: Design, id: string) => ReactNode; onOpen: (design: Design) => void }) {
  const [answer, setAnswer] = useState<ScreenFiles | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const own = useOwnTool();
  const look = useCallback(async () => {
    setBusy(true);
    try {
      const next = await ask();
      // The same files again: the pictures and an opened note stay as they are.
      setAnswer(now => JSON.stringify(now) === JSON.stringify(next) ? now : next);
      setError('');
    } catch (problem) { setError(plain(problem)); } finally { setBusy(false); }
  }, []);
  // Coming back from the other tool shows what it wrote.
  useEffect(() => { void look(); const again = () => void look(); window.addEventListener('focus', again); return () => window.removeEventListener('focus', again); }, [look]);
  const rows = useMemo(() => (answer?.files ?? []).map(item => ({ item, reading: item.problem ? null : readScreen(item.value) })), [answer]);
  return <div className="own-screens">
    <h2>From your AI tool</h2>
    {own.state && <ConnectTool key={answer ? 'known' : 'first'} script={own.state.script} open={answer?.files.length === 0} />}
    <p>Ask Claude Code, Copilot or Cursor for the screen you want. For example:</p>
    <CopyText text={REQUEST} label="the example" />
    <div className="own-screens-head"><h3>Your screens</h3><button type="button" className="button secondary small" aria-disabled={busy} aria-label="Look again for your screens" onClick={() => { if (!busy) void look(); }}><RefreshCw size={14} />Look again</button></div>
    {error && <p className="field-error" role="alert">{error}</p>}
    {answer && <p className="field-help" role="status">{rows.length ? `${many(rows.length + answer.more, 'screen')}.${answer.more ? ` The newest ${rows.length} are shown.` : ''}` : 'No screens yet. They appear here when your tool has written one.'}</p>}
    {rows.length > 0 && <ul className="own-screen-list">{rows.map(({ item, reading }, index) => <ScreenRow key={item.file} index={index} item={item} reading={reading} draw={draw} onOpen={() => {
      // Read again, so a screen opened twice gives two designs that share no part.
      const fresh = readScreen(item.value).design;
      if (fresh) onOpen(fresh);
    }} />)}</ul>}
    {own.error && !error && <p className="field-error" role="alert">{own.error}</p>}
    {own.state && <SharedList shared={own.state.shared} onStop={item => void own.stop(item)} />}
  </div>;
}
