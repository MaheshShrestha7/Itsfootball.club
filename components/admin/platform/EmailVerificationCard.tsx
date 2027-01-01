'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { MailCheck, ChevronDown, ChevronUp, Send, AtSign, Trash2 } from 'lucide-react';
import { Avatar } from '@/components/admin/platform/McArt';
import './email-verification.css';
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

  const n = (v: number) => v.toLocaleString('en-AU');
  const header = (flag?: React.ReactNode) => (
    <div className="mc-card-h">
      <span className="mc-ev-title">
        <span className="mc-sq" style={{ background: 'var(--mc-mint)', color: 'var(--mc-green-ink)' }}><MailCheck size={14} aria-hidden="true" /></span>
        <h3>Email verification</h3>
      </span>
      {flag}
    </div>
  );

  if (error) return <section className="mc-card mc-ev">{header()}<p className="mc-muted" role="alert">Couldn&apos;t load accounts: {error}</p></section>;
  if (!data) return <section className="mc-card mc-ev" aria-busy="true">{header()}<p className="mc-muted">Checking accounts…</p></section>;
  const label = settingLabel(data);
  const pct = data.total ? Math.round((data.confirmed / data.total) * 100) : 0;

  return (
    <section className="mc-card mc-ev">
      {header(<span className={`mc-flag ${label.on === true ? 'ok' : label.on === false ? 'bad' : ''}`}>{label.text}</span>)}

      <div className="mc-big num">{n(data.confirmed)}<small>of {n(data.total)} accounts confirmed</small></div>
      <div className="mc-meter" role="img" aria-label={`${pct}% of accounts confirmed`}><i style={{ width: `${pct}%` }} /></div>

      <div className="mc-ov-nums mc-ev-nums">
        <div><b className="num">{n(data.confirmed)}</b><small>confirmed</small></div>
        <div><b className="num">{n(data.waiting.length)}</b><small>waiting to confirm</small></div>
        <div><b className="num">{data.recent.signups ? `${n(data.recent.confirmed)} of ${n(data.recent.signups)}` : 'None'}</b><small>email sign-ups confirmed, last 30 days</small></div>
      </div>

      {data.waiting.length === 0 ? (
        <p className="mc-muted mc-ev-empty">Everyone has confirmed their email.</p>
      ) : (
        <>
          <button type="button" className="mc-pill-btn ghost mc-ev-toggle" aria-expanded={open} aria-controls="mc-ev-list" onClick={() => setOpen(o => !o)}>
            {open ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
            {open ? 'Hide' : 'Show'} the {n(data.waiting.length)} waiting
          </button>
          {open && (
            <ul id="mc-ev-list" className="mc-ev-list">
              {data.waiting.map(w => {
                const doing = (a: string) => busy === `${w.id}:${a}`;
                return (
                  <li key={w.id} className="mc-ev-row">
                    <button type="button" className="mc-ev-who" onClick={() => onPick(w.email)} title="Open this person">
                      <Avatar name={w.email} />
                      <span>
                        <b>{w.email}</b>
                        <small>Signed up {formatDate(w.created_at)}, {w.signed_in ? 'has signed in' : 'never signed in'}</small>
                      </span>
                    </button>
                    {canChange && (
                      <div className="mc-ev-acts">
                        <button type="button" className="mc-pill-btn ok" disabled={!!busy} onClick={() => act(w.id, 'confirm_email')}><Send size={13} aria-hidden="true" />{doing('confirm_email') ? 'Sending…' : 'Remind'}</button>
                        <button type="button" className="mc-pill-btn ghost" disabled={!!busy} onClick={() => changeEmail(w.id, w.email)}><AtSign size={13} aria-hidden="true" />{doing('change_email') ? 'Changing…' : 'Change email'}</button>
                        <button type="button" className="mc-pill-btn danger" disabled={!!busy} onClick={() => remove(w.id, w.email)}><Trash2 size={13} aria-hidden="true" />{doing('delete') ? 'Deleting…' : 'Delete'}</button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
