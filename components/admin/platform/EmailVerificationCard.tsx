'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { MailCheck, ChevronDown, ChevronUp, Send, AtSign, Trash2 } from 'lucide-react';
import { platformApi, useCanChange } from '@/components/admin/platform/api';
import { askText, confirmAction, notify } from '@/components/ConfirmDialog';
import { formatDate } from '@/lib/dates';
import { settingLabel, type EmailVerification } from '@/lib/email-verification';

/** People tab: is email verification on, and who hasn't confirmed yet. Tap an email to open that person. */
export default function EmailVerificationCard({ onPick, showToast, onChanged }: { onPick: (email: string) => void; showToast: (msg: string) => void; onChanged: () => void }) {
  const canChange = useCanChange();
  const [busy, setBusy] = useState<string | null>(null);
  const [data, setData] = useState<EmailVerification | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);

  const load = useCallback(() => {
    platformApi<EmailVerification>('email-verification').then(r => (r.error ? setError(r.error) : setData(r)));
  }, []);
  useEffect(() => { load(); }, [load]);

  // Same account tools as People -> Fix their account (POST /api/platform/users), which logs each one
  const act = async (userId: string, action: string, extra: Record<string, unknown> = {}) => {
    setBusy(`${userId}:${action}`);
    const res = await platformApi<{ message?: string }>('users', { userId, action, ...extra });
    setBusy(null);
    if (res.error) { notify('That didn\'t work', res.error); return; }
    showToast(`✓ ${res.message || 'Done'}`);
    if (action !== 'confirm_email') { load(); onChanged(); }
  };
  const changeEmail = async (userId: string, email: string) => {
    const next = await askText({ title: `Change ${email}'s sign-in email`, message: 'The account moves to the new address and counts as confirmed. The old address gets a notice.', label: 'New email', placeholder: 'name@example.com', required: true, confirmLabel: 'Change email' });
    if (next) act(userId, 'change_email', { email: next });
  };
  const remove = async (userId: string, email: string) => {
    if (await confirmAction({ title: `Delete ${email}?`, message: 'The account is deleted for good and they would have to sign up again.', confirmLabel: 'Delete account', danger: true })) act(userId, 'delete');
  };

  if (error) return <div className="mc-card" style={{ marginBottom: 14 }}><p className="mc-muted">Email verification: {error}</p></div>;
  if (!data) return null;
  const label = settingLabel(data);

  return (
    <section className="mc-card" style={{ marginBottom: 14 }}>
      <div className="mc-card-h">
        <h3><MailCheck size={15} style={{ verticalAlign: '-2px', marginRight: 6 }} aria-hidden="true" />Email verification</h3>
        <span className={`mc-flag ${label.on === true ? 'ok' : label.on === false ? 'bad' : ''}`}>{label.text}</span>
      </div>
      <p style={{ margin: '-6px 0 12px', fontSize: 13, color: 'var(--mc-ink-2)' }}>
        {data.confirmed.toLocaleString('en-AU')} of {data.total.toLocaleString('en-AU')} accounts have confirmed their email.
        {data.recent.signups > 0 && ` Last 30 days: ${data.recent.confirmed} of ${data.recent.signups} email sign-ups confirmed.`}
      </p>
      {data.waiting.length === 0 ? (
        <div className="mc-empty">Everyone has confirmed their email.</div>
      ) : (
        <>
          <button type="button" className="mc-pill-btn ghost" aria-expanded={open} onClick={() => setOpen(o => !o)}>
            {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            {open ? 'Hide' : 'Show'} {data.waiting.length} waiting to confirm
          </button>
          {open && (
            <div className="mc-table-wrap" style={{ marginTop: 10 }}>
              <table className="mc-table">
                <thead><tr><th>Email</th><th>Signed up</th><th className="hide-phone">Signed in</th></tr></thead>
                <tbody>
                  {data.waiting.map(w => (
                    <tr key={w.id}>
                      <td><button type="button" className="mc-calm-link" onClick={() => onPick(w.email)} title="Open this person">{w.email}</button>
                        {/* Under the email, so the row fits a phone */}
                        {canChange && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                          <button type="button" className="mc-pill-btn ghost" disabled={!!busy} onClick={() => act(w.id, 'confirm_email')} title="Email a reminder to confirm"><Send size={13} aria-hidden="true" /> Remind</button>
                          <button type="button" className="mc-pill-btn ghost" disabled={!!busy} onClick={() => changeEmail(w.id, w.email)} title="Change their email"><AtSign size={13} aria-hidden="true" /> Change</button>
                          <button type="button" className="mc-pill-btn ghost" disabled={!!busy} onClick={() => remove(w.id, w.email)} title="Delete the account" style={{ color: 'var(--mc-red)' }}><Trash2 size={13} aria-hidden="true" /> Delete</button>
                          </div>
                        )}
                      </td>
                      <td>{formatDate(w.created_at)}</td>
                      <td className="hide-phone">{w.signed_in ? 'Yes' : 'Never'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
