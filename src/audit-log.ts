// Audit log (supabase/migrations/20261121100000_audit_log.sql): reading a space's entries (owners) or your own, in
// plain words, and exporting them as CSV or JSON. Pure helpers here; src/AuditLog.tsx is the panel.

export interface AuditEntry {
  id: number;
  at: string;
  actor_email: string | null;
  action: string;
  target_type: string;
  target_id: string;
  target_name: string;
  details: Record<string, unknown>;
}

const ACTIONS: Record<string, string> = {
  'item.created': 'created', 'item.renamed': 'renamed', 'item.edited': 'edited', 'item.trashed': 'moved to trash',
  'item.restored': 'restored', 'item.deleted': 'deleted for good',
  'team.created': 'created the team', 'team.renamed': 'renamed the team', 'team.deleted': 'deleted the team',
  'member.added': 'added', 'member.role_changed': 'changed the role of', 'member.publisher_changed': 'changed Publisher for',
  'member.removed': 'removed', 'invite.sent': 'invited', 'invite.withdrawn': 'closed the invitation for',
  'component.approved': 'approved', 'component.rejected': 'rejected',
  'account.signed_in': 'signed in', 'account.disabled': 'disabled the account', 'account.enabled': 'enabled the account',
  'account.erased': 'erased an account', 'signup.allowed': 'allowed sign-up for', 'signup.removed': 'removed sign-up for',
  'pega.server_set': 'set the Pega server', 'pega.server_removed': 'removed the Pega server',
  'ai_key.saved': 'saved an AI key', 'ai_key.removed': 'removed the AI key',
  'prototype.shared': 'shared a prototype link', 'prototype.revoked': 'revoked a prototype link',
  'pega.published': 'published to Pega',
};

/** "edited", "published to Pega"… (unknown actions as they are). */
export const actionText = (action: string) => ACTIONS[action] ?? action;

/** The details worth showing, in words: "developer → owner", "CustomConstellation 01-01-01 on 26.1.1, failed (500)". */
export function detailText(entry: Pick<AuditEntry, 'action' | 'details'>): string {
  const d = entry.details ?? {};
  const text = (key: string) => (typeof d[key] === 'string' || typeof d[key] === 'number' ? String(d[key]) : '');
  switch (entry.action) {
    case 'item.renamed': case 'team.renamed': return text('from') ? `was "${text('from')}"` : '';
    case 'member.role_changed': return `${text('from')} → ${text('to')}`;
    case 'member.added': case 'member.removed': case 'invite.sent': return text('role');
    case 'member.publisher_changed': return d.publisher === true ? 'now a Publisher' : 'no longer a Publisher';
    case 'account.signed_in': return text('provider');
    case 'pega.published': return [`${text('ruleset')} ${text('version')}`.trim(), text('patch') && `Infinity ${text('patch')}`,
      d.ok === true ? 'done' : `failed${text('status') ? ` (${text('status')})` : ''}`].filter(Boolean).join(', ');
    default: return '';
  }
}

const csvCell = (value: unknown) => {
  const text = value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  // Spreadsheet formula injection: a cell starting with = + - @ is read as text.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** CSV with a header row; one line per entry. */
export function auditCsv(entries: readonly AuditEntry[]): string {
  const head = ['when', 'who', 'action', 'what', 'type', 'id', 'details'];
  const rows = entries.map(entry => [entry.at, entry.actor_email ?? '', entry.action, entry.target_name, entry.target_type, entry.target_id, entry.details]);
  return [head, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
