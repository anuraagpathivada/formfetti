// My work → New → From Figma: a frame in Figma as a new design, by fixed rules and without AI (src/figma-screen.ts). The
// studio's own server reads the frame (src/figma-server.ts). The token stays in this tab's memory until it is closed.
import { useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import { strangers } from './OwnToolScreens';
import { offline, readScreen } from './screen-file';
import type { FigmaScreen } from './figma-screen';
import type { Design } from './studio';

let kept = '';

export function FromFigma({ draw, onOpen }: { draw: (design: Design, id: string) => ReactNode; onOpen: (design: Design) => void }) {
  const [link, setLink] = useState('');
  const [token, setToken] = useState(kept);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ at: 'link' | 'token' | 'read'; text: string } | null>(null);
  const [screen, setScreen] = useState<FigmaScreen | null>(null);
  const result = useRef<HTMLHeadingElement>(null);
  const reading = useMemo(() => screen && readScreen(screen.file), [screen]);
  const design = reading?.design;
  const picture = useMemo(() => { try { return design ? draw(offline(design), 'figma') : null; } catch { return null; } }, [design]); // eslint-disable-line react-hooks/exhaustive-deps
  const read = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!link.trim() || !token.trim()) {
      const at = link.trim() ? 'token' : 'link';
      setError({ at, text: at === 'token' ? 'Paste your Figma access token.' : 'Paste the link of a frame.' }); document.getElementById(`figma-${at}`)?.focus(); return;
    }
    setBusy(true); setError(null); setScreen(null);
    try {
      const response = await fetch('/figma', { method: 'POST', headers: { 'x-studio-figma': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ link, token }) });
      const body = await response.json().catch(() => ({})) as FigmaScreen & { error?: string; at?: 'link' | 'token' };
      if (!response.ok || !body.file) { setError({ at: body.at ?? 'read', text: body.error ?? `The studio's server answered ${response.status}.` }); return; }
      kept = token.trim();
      setScreen(body);
      requestAnimationFrame(() => result.current?.focus());
    } catch (problem) { setError({ at: 'read', text: problem instanceof Error ? problem.message : String(problem) }); } finally { setBusy(false); }
  };
  const notes = design ? [...screen!.notes, ...strangers(design), ...reading!.note.map(line => line.replace(/^parts\[\S* \((.*?)\):/, '$1:'))] : [];
  return <div className="own-screens">
    <h2>From Figma</h2>
    <p>Turn one frame into a design you can change, publish and export. Words, fields, buttons, cards and rows come along; the look comes from the studio’s theme.</p>
    <form className="figma-form" onSubmit={event => void read(event)}>
      <div><label className="field-label" htmlFor="figma-link">Link to the frame</label>
        <input id="figma-link" value={link} placeholder="https://www.figma.com/design/…" autoComplete="off" spellCheck={false} aria-invalid={error?.at === 'link' || undefined} aria-describedby={`figma-link-help${error?.at === 'link' ? ' figma-link-error' : ''}`} onChange={event => setLink(event.target.value)} />
        {error?.at === 'link' && <p className="field-error" role="alert" id="figma-link-error">{error.text}</p>}
        <p className="field-help" id="figma-link-help">In Figma: right-click the frame, then <b>Copy/Paste as → Copy link to selection</b>.</p></div>
      {/* Not a password field: the browser would offer to save it. */}
      <div><label className="field-label" htmlFor="figma-token">Figma access token</label>
        <input id="figma-token" className="masked-input" value={token} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} aria-invalid={error?.at === 'token' || undefined} aria-describedby={`figma-token-help${error?.at === 'token' ? ' figma-token-error' : ''}`} onChange={event => setToken(event.target.value)} />
        {error?.at === 'token' && <p className="field-error" role="alert" id="figma-token-error">{error.text}</p>}
        <p className="field-help" id="figma-token-help">In Figma: <b>Settings → Security → Generate new token</b>, with read access to file content only. The studio sends it to Figma and forgets it when you close this tab.</p></div>
      {error?.at === 'read' && <p className="field-error" role="alert">{error.text}</p>}
      <span className="sr-only" role="status">{busy ? 'Reading the frame from Figma.' : ''}</span>
      <div><button type="submit" className={`button ${design ? 'secondary' : 'primary'}`} aria-disabled={busy}>{busy && <LoaderCircle size={14} className="spin" />}{busy ? 'Reading…' : 'Read the frame'}</button></div>
    </form>
    {screen && reading && <section className="own-screen-list" aria-label="The frame as a design"><div className="own-screen">
      <div className="own-screen-pic" data-design-sample aria-hidden="true" inert>{picture}</div>
      <div className="own-screen-text">
        <h3 ref={result} tabIndex={-1}>{reading.name}</h3>
        {design ? <>
          <p>{design.usedFor === 'step' ? 'A step form, because the frame has fields.' : 'A page, because the frame has no fields.'} Look at it beside Figma before you use it.</p>
          {reading.properties.length > 0 && <p><span className="own-screen-label">Saves to:</span> {reading.properties.slice(0, 12).join(', ')}{reading.properties.length > 12 ? ` and ${reading.properties.length - 12} more` : ''}</p>}
          {notes.length > 0 && <ul className="figma-notes">{notes.map((line, index) => <li key={index}>{line}</li>)}</ul>}
          <button type="button" className="button primary" onClick={() => { const fresh = readScreen(screen.file).design; if (fresh) onOpen(fresh); }}>Open as new design</button>
        </> : <p className="field-error" role="alert">The studio could not make a design of this frame: {reading.fix[0]}</p>}
      </div>
    </div></section>}
  </div>;
}
