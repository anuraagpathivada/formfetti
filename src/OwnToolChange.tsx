// AI → Your own tool: a copy of the open design is shared, the person's tool (Claude Code, Copilot, Cursor…) changes it, and
// this panel says in words what is different, draws it, and puts it on the canvas as one undo step. No API key. What the
// file may say: src/screen-file.ts; what it holds: src/screen-change.ts.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { RefreshCw, Share2 } from 'lucide-react';
import type { ChangeAnswer } from './screen-change-server';
import { designStamp, nothingChanged } from './screen-change';
import type { ChangeList } from './screen-change';
import { offline, readScreen } from './screen-file';
import { ConnectTool, CopyText, stopSharing, useOwnTool } from './OwnToolConnect';
import { strangers } from './OwnToolScreens';
import type { Design } from './studio';

const many = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
async function ask(url: string, init?: RequestInit): Promise<ChangeAnswer> {
  const response = await fetch(url, { headers: { 'Content-Type': 'application/json', 'x-studio-screens': '1' }, ...init });
  const body = await response.json().catch(() => ({})) as ChangeAnswer & { error?: string };
  if (!response.ok || typeof body.folder !== 'string') throw new Error(body.error ?? `The studio's server answered ${response.status}.`);
  return body;
}

function Changes({ list }: { list: ChangeList }) {
  const groups = [['Fields taken out', list.lostFields], ['Added', list.added], ['Changed', list.changed], ['Moved', [...new Set(list.moved)]], ['Taken out', list.removed]] as const;
  return <>{groups.filter(([, lines]) => lines.length).map(([title, lines]) => <section key={title}>
    <h4>{title}</h4>
    <ul>{lines.map((line, index) => <li key={index}>{line}</li>)}</ul>
  </section>)}</>;
}

export function OwnToolChange({ design, designId, draw, onUse }: { design: Design; designId: string; draw: (design: Design, id: string) => ReactNode; /** False when it could not be used. */ onUse: (design: Design) => boolean }) {
  const [answer, setAnswer] = useState<ChangeAnswer | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [wish, setWish] = useState('');
  const own = useOwnTool();
  const run = useCallback(async (url: string, init?: RequestInit) => {
    setBusy(true);
    try { const next = await ask(url, init); setAnswer(now => JSON.stringify(now) === JSON.stringify(next) ? now : next); setError(''); }
    catch (problem) { setError(problem instanceof Error ? problem.message : String(problem)); } finally { setBusy(false); }
  }, []);
  const look = useCallback(() => run(`/screen-folder/change?id=${encodeURIComponent(designId)}`), [run, designId]);
  // Coming back from the other tool shows what it changed.
  useEffect(() => { setAnswer(null); void look(); const again = () => void look(); window.addEventListener('focus', again); return () => window.removeEventListener('focus', again); }, [look]);
  const same = useMemo(() => !!answer?.stamp && answer.stamp === designStamp(design), [answer, design]);
  const reading = useMemo(() => same && answer?.value !== undefined ? readScreen(answer.value, design) : null, [same, answer, design]);
  const next = reading?.design, list = reading?.changes, untouched = !!next && !!list && nothingChanged(list);
  const picture = useMemo(() => { try { return next && !untouched ? draw(offline(next), 'own-change') : null; } catch { return null; } }, [next, untouched]); // eslint-disable-line react-hooks/exhaustive-deps
  const fix = answer?.problem ? [answer.problem] : reading?.fix ?? [], notes = next && !untouched ? [...(list?.rules.length ? [`Check the rules of: ${list.rules.join(', ')}. They stay as they were.`] : []), ...strangers(next), ...reading.note] : [];
  const id = answer?.folder.split('/').pop() ?? '';
  const request = id ? `Use Formfetti. Change the shared design ${id}. ${wish.trim() ? `The change: ${wish.trim().replace(/[.\s]+$/, '')}.` : 'Ask me what to change.'}` : '';
  const write = () => run('/screen-folder/change', { method: 'POST', body: JSON.stringify({ id: designId, design }) });
  const stop = async () => { setBusy(true); try { await stopSharing('design', id); await look(); } catch (problem) { setError(problem instanceof Error ? problem.message : String(problem)); } finally { setBusy(false); } };
  const ready = !!next && !untouched;
  return <div className="own-change">
    <p className="field-help">Change “{design.name}” with Claude Code, Copilot or Cursor. No API key needed here.</p>
    {own.state && <ConnectTool script={own.state.script} />}
    <section>
      <h3>1. Share the design</h3>
      <p className="field-help">Your tool gets a copy of its parts: texts, choices, example rows, web addresses, and the names of properties and data pages with their parameters. It can also look at a picture of the design. It does not get rules, pictures you uploaded or example records.</p>
      <div className="dx-actions"><button type="button" className={`button ${answer?.folder ? 'secondary' : 'primary'} small`} disabled={busy || !design.root.children.length} onClick={() => void write()}><Share2 size={14} />{answer?.folder ? 'Share it again' : 'Share this design'}</button>
        {answer?.folder && <button type="button" className="button secondary small" disabled={busy} onClick={() => void stop()}>Stop sharing</button>}</div>
      {!design.root.children.length && <p className="field-help">This design is empty. Add a part first.</p>}
      {answer?.folder && !same && <p className="field-help" role="status">{answer.stamp ? 'This design changed since you shared it.' : 'The shared copy is damaged.'} Share it again before you ask for a change.</p>}
      {answer?.folder && same && !untouched && <p className="field-help">Sharing it again, or stopping, takes away what your tool changed.</p>}
    </section>
    {answer?.folder && same && <section>
      <h3>2. Ask your tool</h3>
      <label className="field-label">What should change?<textarea rows={2} maxLength={2000} value={wish} placeholder="e.g. Put the phone number and the email side by side" onChange={event => setWish(event.target.value)} /></label>
      <p className="field-help">Paste this in your tool.</p>
      <CopyText text={request} label="the request" />
    </section>}
    {answer?.folder && same && <section>
      <h3>3. Look at the change</h3>
      <button type="button" className="button secondary small" aria-disabled={busy} onClick={() => { if (!busy) void look(); }}><RefreshCw size={14} />Look again</button>
      {untouched && <p className="field-help" role="status">No change yet.</p>}
      {fix.length > 0 && <div className="field-error" role="alert"><p>{many(fix.length, 'thing')} to fix. Ask your tool to fix this.</p><ul>{fix.slice(0, 4).map((line, index) => <li key={index}>{line}</li>)}{fix.length > 4 && <li>and {fix.length - 4} more</li>}</ul></div>}
      {ready && list && <>
        <div className="own-screen-pic" data-design-sample aria-hidden="true" inert>{picture}</div>
        <Changes list={list} />
        {reading.hosts.length > 0 && <p><span className="own-screen-label">When you use it, it loads from:</span> {reading.hosts.join(', ')}</p>}
        {notes.length > 0 && <details><summary>{many(notes.length, 'note')}</summary><ul>{notes.map((line, index) => <li key={index}>{line}</li>)}</ul></details>}
        <button type="button" className="button primary" onClick={() => { if (!onUse(next)) setError('The studio could not use this change now.'); }}>Use this change</button>
      </>}
    </section>}
    {error && <p className="field-error" role="alert">{error}</p>}
  </div>;
}
