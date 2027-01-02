// Report a problem or suggest an idea (src/feedback.ts). Signed in: the report goes to the studio's database and the
// person sees its status here later. Not signed in (a local studio without an account): it opens the project's issue form
// on GitHub, filled in, or they copy it.
import { useEffect, useState } from 'react';
import { Bug, Check, Copy, ExternalLink, Lightbulb, Loader2, Send } from 'lucide-react';
import { cloud, currentSession, friendlyError } from './cloud';
import { feedbackProblem, issueUrl, reportContext, statusLabel } from './feedback';
import type { FeedbackDraft, ReportContext } from './feedback';
import type { Design } from './studio';

interface Sent { id: string; created_at: string; kind: string; title: string; status: string; note: string | null }

export function FeedbackDialog({ design, place, version, close, notify, initialKind = 'bug' }: {
  design: Design; place: ReportContext['place']; version: string; close: () => void; notify: (text: string, error?: boolean) => void; initialKind?: FeedbackDraft['kind'];
}) {
  const [draft, setDraft] = useState<FeedbackDraft>({ kind: initialKind, title: '', body: '', attachDesign: false });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<Sent[] | null>(null);
  const [showContext, setShowContext] = useState(false);
  const supabase = cloud();
  const signedIn = !!supabase && !!currentSession();
  const context = reportContext(place, version);
  const problem = feedbackProblem(draft);

  useEffect(() => {
    if (!supabase || !signedIn) return;
    void supabase.from('feedback').select('id, created_at, kind, title, status, note').order('created_at', { ascending: false }).limit(10)
      .then(({ data }) => setSent((data ?? []) as Sent[]));
  }, [supabase, signedIn]);

  const asText = () => [`${draft.kind === 'bug' ? 'Problem' : 'Suggestion'}: ${draft.title}`, '', draft.body, '', `Studio ${context.version} · ${context.browser} · ${context.screen}`,
    ...Object.entries(context.place).map(([key, value]) => `${key}: ${value}`), ...(context.errors.length ? ['', 'Recent errors:', ...context.errors.map(item => `- ${item.text}`)] : [])].join('\n');

  async function send() {
    if (problem || !supabase) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('feedback').insert({ kind: draft.kind, title: draft.title.trim(), body: draft.body.trim(), context, design: draft.attachDesign ? design : null });
      if (error) throw error;
      notify(draft.kind === 'bug' ? 'Thank you: the problem is reported. You will see its status here.' : 'Thank you for the idea. You will see its status here.');
      close();
    } catch (error) { notify(friendlyError(error), true); }
    finally { setBusy(false); }
  }

  return <div className="feedback">
    <div className="segmented-control feedback-kind" role="radiogroup" aria-label="What is it?">
      <button role="radio" aria-checked={draft.kind === 'bug'} className={draft.kind === 'bug' ? 'active' : ''} onClick={() => setDraft({ ...draft, kind: 'bug' })}><Bug size={14} />Something is wrong</button>
      <button role="radio" aria-checked={draft.kind === 'suggestion'} className={draft.kind === 'suggestion' ? 'active' : ''} onClick={() => setDraft({ ...draft, kind: 'suggestion' })}><Lightbulb size={14} />An idea</button>
    </div>
    <label className="field-label">Title<input autoFocus value={draft.title} maxLength={140} placeholder={draft.kind === 'bug' ? 'e.g. Publish stops at 92%' : 'e.g. A date range picker'} onChange={event => setDraft({ ...draft, title: event.target.value })} /></label>
    <label className="field-label">{draft.kind === 'bug' ? 'What happened, and what did you expect?' : 'What would you like, and what would it help with?'}
      <textarea rows={6} value={draft.body} maxLength={4000} placeholder={draft.kind === 'bug' ? '1. I opened…\n2. I clicked…\nThen… I expected…' : ''} onChange={event => setDraft({ ...draft, body: event.target.value })} /></label>
    {signedIn && <label className="check-label"><input type="checkbox" checked={draft.attachDesign} onChange={event => setDraft({ ...draft, attachDesign: event.target.checked })} />Attach the open design “{design.name}” (helps us reproduce it)</label>}
    {signedIn && <button className="link-button" onClick={() => setShowContext(value => !value)} aria-expanded={showContext}>{showContext ? 'Hide' : 'Show'} what else is sent</button>}
    {signedIn && showContext && <pre className="feedback-context">{JSON.stringify(context, null, 2)}</pre>}
    <p className="field-help">{signedIn
      ? 'Sent with it: the studio version, your browser, where you were in the studio and the last error messages. Never your Pega server address, passwords, tokens, keys or Pega data.'
      : 'Opens the form on GitHub, filled in with this, the studio version, your browser and the last error messages. Everyone can read an issue: check it there before you submit, and leave out server addresses, names and customer data.'}</p>
    <div className="modal-footer">
      {signedIn && <span className="field-help">Goes to the studio team. Your own reports and their status are listed below.</span>}
      {signedIn
        ? <button className="button primary" disabled={!!problem || busy} title={problem || undefined} onClick={() => void send()}>{busy ? <Loader2 size={14} className="spin" /> : <Send size={14} />}Send report</button>
        : <><button className="button secondary" disabled={!!problem} title={problem || undefined} onClick={() => { void navigator.clipboard.writeText(asText()).then(() => notify('Copied.')); }}><Copy size={14} />Copy report</button>
          <button className="button primary" disabled={!!problem} title={problem || undefined} onClick={() => { window.open(issueUrl(draft, context), '_blank', 'noopener,noreferrer'); }}><ExternalLink size={14} />Open on GitHub</button></>}
    </div>
    {sent && sent.length > 0 && <section className="feedback-sent" aria-label="Your reports">
      <h3>Your reports</h3>
      <ul>{sent.map(item => <li key={item.id}>
        <span className={`feedback-status status-${item.status}`}>{item.status === 'fixed' && <Check size={11} />}{statusLabel[item.status] ?? item.status}</span>
        <b>{item.title}</b><small>{new Date(item.created_at).toLocaleDateString()}{item.note ? ` · ${item.note}` : ''}</small>
      </li>)}</ul>
    </section>}
  </div>;
}
