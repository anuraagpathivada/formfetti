// The round button with your initials: who is signed in, Account and teams, Sign out (owner, 2026-12-30: signing out was hard to
// find inside the account window). In local mode, or signed out, the button opens the account window itself.
import { useEffect, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Loader2, LogOut, UserRound, Users } from 'lucide-react';
import { friendlyError } from './cloud';
import { signOutAndLeave } from './spaces';

export function ProfileMenu({ email, initials, rail = false, tip, openAccount, onOpen, keys }: {
  email?: string; initials: string; rail?: boolean; tip: string; openAccount: () => void; onOpen: () => void;
  keys: (event: ReactKeyboardEvent<HTMLElement>, button: string, close: () => void) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Changes that have not reached the space: signing out asks once more, because it removes them from this browser. */
  const [unsaved, setUnsaved] = useState(0);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    if (!open) { setUnsaved(0); setProblem(''); return undefined; }
    const close = (event: MouseEvent) => { if (!(event.target as Element)?.closest?.('.profile-menu, [data-menu-button="profile"]')) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const leave = async () => {
    setBusy(true); setProblem('');
    try { setUnsaved((await signOutAndLeave(unsaved > 0)).unsaved); }
    catch (error) { setProblem(friendlyError(error)); }
    finally { setBusy(false); }
  };
  const name = email ? 'Your account' : 'Sign in';
  const button = <button type="button" className={`avatar ${email ? 'signed-in' : ''}`} data-menu-button="profile" {...(rail ? { 'data-rail-tip': tip } : { title: open ? undefined : tip })} aria-label={name}
    {...(email ? { 'aria-haspopup': 'menu' as const, 'aria-expanded': open } : {})} onClick={() => { if (!email) { openAccount(); return; } onOpen(); setOpen(!open); }}>{email ? initials : <UserRound size={14} aria-hidden="true" />}</button>;
  const menu = open && email && <div className="ui-size-menu help-menu profile-menu" role="menu" aria-label="Your account" onKeyDown={event => keys(event, 'profile', () => setOpen(false))}>
    <small className="profile-email">{email}</small>
    <button type="button" role="menuitem" autoFocus onClick={() => { setOpen(false); openAccount(); }}><Users size={16} aria-hidden="true" />Account and teams</button>
    <button type="button" role="menuitem" disabled={busy} onClick={() => void leave()}>{busy ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <LogOut size={16} aria-hidden="true" />}{unsaved ? 'Sign out anyway' : 'Sign out'}</button>
    {unsaved > 0 && <small role="alert">{unsaved} change{unsaved === 1 ? ' is' : 's are'} not saved to your account yet (offline?). Signing out removes {unsaved === 1 ? 'it' : 'them'} from this browser.</small>}
    {problem && <small role="alert">{problem}</small>}
  </div>;
  return rail ? <>{button}{menu}</> : <span className="top-menu">{button}{menu}</span>;
}
