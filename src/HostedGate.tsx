// The hosted studio opens only for signed-in people: until Supabase confirms a session, the page shows sign-in and
// the studio itself is not loaded. Fails closed: a hosted build without Supabase settings shows an error, never the studio.
// The local studio (npm start) has no gate; it keeps working without an account.
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { BrandMark } from './BrandMark';
import { DISABLED_MESSAGE, cloudEnabled, currentSession, myAccount, passwordRecovery, sessionKnown, signOut, subscribeSession, termsAccepted } from './cloud';
import { AcceptTerms, DOCS_URL, PRIVACY_URL, SetPassword, SignIn, TERMS_URL } from './Account';

export { DOCS_URL };

export const HOSTED = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_HOSTED === '1';

export function HostedGate({ children }: { children: ReactNode }) {
  const session = useSyncExternalStore(subscribeSession, currentSession, () => null);
  const known = useSyncExternalStore(subscribeSession, sessionKnown, () => false);
  const recovery = useSyncExternalStore(subscribeSession, passwordRecovery, () => false);
  // A disabled account (soft-deleted) is signed out here even if its sign-in token has not expired yet.
  const [disabled, setDisabled] = useState(false);
  const userId = session?.user.id;
  // Terms: password sign-ups ticked them; Microsoft, Google and SSO sign-ins accept once here. Unknown = still checking.
  const [terms, setTerms] = useState<{ user: string; ok: boolean } | null>(null);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    termsAccepted().then(ok => { if (live) setTerms({ user: userId, ok }); }).catch(() => { if (live) setTerms({ user: userId, ok: false }); });
    return () => { live = false; };
  }, [userId]);
  useEffect(() => {
    if (!userId) return;
    myAccount().then(account => { if (account.disabled) { setDisabled(true); void signOut().catch(() => undefined); } }).catch(() => undefined);
  }, [userId]);
  if (!cloudEnabled()) return <GatePage><p className="account-error" role="alert">Sign-in is not set up for this site, so the studio cannot open.</p></GatePage>;
  if (!known) return <GatePage><p className="gate-wait" aria-busy="true"><Loader2 size={18} className="spin" /> Checking your sign-in…</p></GatePage>;
  if (!session || disabled) return <GatePage>{disabled && <p className="account-error" role="alert">{DISABLED_MESSAGE}</p>}<SignIn /></GatePage>;
  if (recovery) return <GatePage><div className="account"><SetPassword recovery /></div></GatePage>;
  if (!terms || terms.user !== userId) return <GatePage><p className="gate-wait" aria-busy="true"><Loader2 size={18} className="spin" /> Checking your sign-in…</p></GatePage>;
  if (!terms.ok) return <GatePage><AcceptTerms onAccepted={() => setTerms({ user: userId!, ok: true })} /></GatePage>;
  return <>{children}</>;
}

function GatePage({ children }: { children: ReactNode }) {
  return <main className="gate">
    <section className="gate-card" aria-labelledby="gate-title">
      <div className="gate-brand"><span className="gate-logo gate-mark"><BrandMark size={36} /></span><h1 id="gate-title">Formfetti</h1></div>
      <p className="gate-lead">Design Pega Constellation screens with your team. New and free: expect rough edges, and feedback is welcome.</p>
      {children}
      <p className="gate-docs"><a href={DOCS_URL} target="_blank" rel="noopener noreferrer">Documentation</a> · <a href={TERMS_URL} target="_blank" rel="noopener noreferrer">Terms</a> · <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">Privacy</a></p>
    </section>
  </main>;
}
