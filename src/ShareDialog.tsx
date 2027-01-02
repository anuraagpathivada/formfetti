// Share a clickable prototype (src/prototype.ts): this screen or every screen of its case flow, as a downloaded HTML
// file (anywhere, no account) or, in the online studio, a private link with comments (src/prototype-share.ts).
import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, Link2, Loader2, MessageSquare, Trash2 } from 'lucide-react';
import { cloud, currentSession, friendlyError } from './cloud';
import { flowSteps, loadFlows, withScreens } from './flow';
import type { CaseFlow } from './flow';
import { buildPrototype, prototypeFile, prototypeFileName } from './prototype';
import type { PrototypeComment, ScreenInput } from './prototype';
import { commentsFor, myPrototypes, revokePrototype, sharePrototype } from './prototype-share';
import type { SharedLink } from './prototype-share';
import type { Design } from './studio';
import { loadStoredDesign } from './store';
import { studioCss } from './constellation-preview';

const DAYS = [7, 30, 90] as const;

/** Screens of a case flow in order (stage by stage), each with its stage name; undesigned steps are left out. */
function flowScreens(flow: CaseFlow, open: { id: string; design: Design }): { screens: ScreenInput[]; missing: number } {
  let missing = 0;
  const screens = flowSteps(withScreens(flow)).flatMap(({ stage, step }) => {
    if (!step.designId) { missing++; return []; }
    try { return [{ id: step.id, title: step.name, stage: stage.name, design: step.designId === open.id ? open.design : loadStoredDesign(step.designId) }]; }
    catch { missing++; return []; }
  });
  return { screens, missing };
}

export function ShareDialog({ design, designId, notify }: { design: Design; designId: string; notify: (text: string, error?: boolean) => void }) {
  const flow = useMemo(() => loadFlows().find(item => flowSteps(withScreens(item)).some(({ step }) => step.designId === designId)) ?? null, [designId]);
  const [scope, setScope] = useState<'screen' | 'flow'>(flow ? 'flow' : 'screen');
  const [days, setDays] = useState<typeof DAYS[number]>(30);
  const [allowComments, setAllowComments] = useState(true);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<string>('');
  const [links, setLinks] = useState<SharedLink[] | null>(null);
  const [reading, setReading] = useState<{ id: string; comments: PrototypeComment[] } | null>(null);
  const online = !!cloud() && !!currentSession();

  const refresh = () => { if (online) myPrototypes().then(setLinks, () => setLinks([])); };
  useEffect(refresh, [online]); // eslint-disable-line react-hooks/exhaustive-deps

  const prepare = () => {
    if (scope === 'flow' && flow) {
      const { screens, missing } = flowScreens(flow, { id: designId, design });
      return { data: buildPrototype(flow.name, screens, new Date(), studioCss()), missing };
    }
    return { data: buildPrototype(design.name, [{ id: designId, title: design.name, design }], new Date(), studioCss()), missing: 0 };
  };
  const counted = scope === 'flow' && flow ? flowScreens(flow, { id: designId, design }) : null;

  function download() {
    try {
      const { data, missing } = prepare();
      const url = URL.createObjectURL(new Blob([prototypeFile(data)], { type: 'text/html' }));
      const link = Object.assign(document.createElement('a'), { href: url, download: prototypeFileName(data.name) });
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify(`Downloaded “${data.name}” as a clickable prototype (${data.screens.length} screen${data.screens.length === 1 ? '' : 's'}${missing ? `, ${missing} step${missing === 1 ? '' : 's'} without a design left out` : ''}). Open it in any browser.`);
    } catch (error) { notify(error instanceof Error ? error.message : String(error), true); }
  }

  async function share() {
    setBusy(true);
    try {
      const { data } = prepare();
      const { link } = await sharePrototype(data, days, allowComments);
      setMade(link);
      try { await navigator.clipboard.writeText(link); notify('Link created and copied. Anyone with it can open the prototype until it expires.'); }
      catch { notify('Link created. Copy it below.'); }
      refresh();
    } catch (error) { notify(friendlyError(error), true); }
    finally { setBusy(false); }
  }

  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); notify('Copied.'); } catch { notify('The browser did not allow copying.', true); } };

  return <div className="share-dialog">
    <section className="share-options" aria-label="What to share">
      {flow && <div className="segmented-control" role="radiogroup" aria-label="Screens">
        <button role="radio" aria-checked={scope === 'flow'} className={scope === 'flow' ? 'active' : ''} onClick={() => setScope('flow')}>Case flow “{flow.name}” ({counted?.screens.length ?? flowScreens(flow, { id: designId, design }).screens.length} screens)</button>
        <button role="radio" aria-checked={scope === 'screen'} className={scope === 'screen' ? 'active' : ''} onClick={() => setScope('screen')}>This screen</button>
      </div>}
      {counted && counted.missing > 0 && <p className="field-help">{counted.missing} step{counted.missing === 1 ? ' has' : 's have'} no design yet and {counted.missing === 1 ? 'is' : 'are'} left out.</p>}
      <p className="field-help">Viewers click through the screens (Back / Next, stages, desktop / tablet / phone width). Screens are static: fields can be typed into, nothing is sent to Pega.</p>
      <div className="share-actions"><button className="button secondary" onClick={download}><Download size={14} />Download prototype</button><span className="field-help">One HTML file; works offline, no account needed.</span></div>
    </section>

    <section className="share-online" aria-label="Private link">
      <h3>Private link</h3>
      {online ? <>
        <div className="field-row">
          <label className="field-label">Link works for<select value={days} onChange={event => setDays(Number(event.target.value) as typeof DAYS[number])}>{DAYS.map(value => <option key={value} value={value}>{value} days</option>)}</select></label>
          <label className="check-label"><input type="checkbox" checked={allowComments} onChange={event => setAllowComments(event.target.checked)} />Viewers can comment</label>
        </div>
        <button className="button primary" disabled={busy} onClick={() => void share()}>{busy ? <Loader2 size={14} className="spin" /> : <Link2 size={14} />}Create link</button>
        {made && <div className="share-made" role="status"><Check size={14} /><input readOnly value={made} aria-label="Prototype link" onFocus={event => event.target.select()} /><button className="button ghost small" onClick={() => void copy(made)}><Copy size={13} />Copy</button></div>}
        <p className="field-help">Anyone with the link sees the screens{allowComments ? ' and can comment without an account' : ''}. The link is shown only now: copy it. You can revoke it below.</p>
        {links && links.length > 0 && <ul className="share-links">{links.map(item => {
          const live = !item.revoked && new Date(item.expires).getTime() > Date.now();
          return <li key={item.id} className={live ? '' : 'share-dead'}>
            <span className="share-link-name"><b>{item.name}</b><small>{item.screens} screen{item.screens === 1 ? '' : 's'} · {item.views} view{item.views === 1 ? '' : 's'} · {item.revoked ? 'revoked' : live ? `until ${new Date(item.expires).toLocaleDateString()}` : 'expired'}</small></span>
            {item.comments && <button className="button ghost small" onClick={() => void commentsFor(item.id).then(comments => setReading(reading?.id === item.id ? null : { id: item.id, comments }), error => notify(friendlyError(error), true))}><MessageSquare size={13} />{item.commentCount}</button>}
            {live && <button className="button ghost small" aria-label={`Revoke ${item.name}`} onClick={() => void revokePrototype(item.id).then(() => { notify('Revoked: the link no longer opens.'); refresh(); }, error => notify(friendlyError(error), true))}><Trash2 size={13} />Revoke</button>}
            {reading?.id === item.id && <ol className="share-comments">{reading.comments.length ? reading.comments.map(comment => <li key={comment.id}><b>{comment.author || 'Someone'}</b> <small>{new Date(comment.created).toLocaleString()} · screen {comment.screen}</small><p>{comment.body}</p></li>) : <li className="field-help">No comments yet.</li>}</ol>}
          </li>;
        })}</ul>}
      </> : <p className="field-help">Private links with comments need the online studio, signed in. Download the prototype to share it as a file.</p>}
    </section>
  </div>;
}
