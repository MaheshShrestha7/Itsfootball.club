'use client';

import React, { useEffect, useState } from 'react';
import { MailCheck, ChevronDown, ChevronUp } from 'lucide-react';
import { platformApi } from '@/components/admin/platform/api';
import { formatDate } from '@/lib/dates';
import { settingLabel, type EmailVerification } from '@/lib/email-verification';

/** People tab: is email verification on, and who hasn't confirmed yet. Tap an email to open that person. */
export default function EmailVerificationCard({ onPick }: { onPick: (email: string) => void }) {
  const [data, setData] = useState<EmailVerification | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    platformApi<EmailVerification>('email-verification').then(r => (r.error ? setError(r.error) : setData(r)));
  }, []);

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
                      <td><button type="button" className="mc-calm-link" onClick={() => onPick(w.email)} title="Open this person">{w.email}</button></td>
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
