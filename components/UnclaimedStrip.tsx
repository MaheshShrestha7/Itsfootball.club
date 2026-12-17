'use client';

import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Info, X, Send, CheckCircle2 } from 'lucide-react';
import type { Club } from '@/lib/supabase/types';
import { useDialog } from '@/lib/use-escape-to-close';
import { useAuth } from '@/lib/auth-context';
import Captcha, { captchaError, type CaptchaHandle } from '@/components/Captcha';
import { CLAIM_ROLES, type ClaimWant } from '@/lib/claim-club';

/** Under the club menu on every public page of an unclaimed club profile (Mission Control's "Show as unclaimed"):
 *  says the club doesn't run the page yet, and opens the claim / removal request. */
export default function UnclaimedStrip({ club }: { club: Club }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="uc-strip" role="note">
      <div className="container">
        <span className="uc-tag"><Info size={16} aria-hidden="true" />Unclaimed club profile <small>Basic info only</small></span>
        <button type="button" className="uc-link" onClick={() => setOpen(true)} aria-haspopup="dialog">
          Are you from this club? Claim or request removal
        </button>
      </div>
      {open && <ClaimClubModal club={club} onClose={() => setOpen(false)} />}
    </div>
  );
}

function ClaimClubModal({ club, onClose }: { club: Club; onClose: () => void }) {
  const { user } = useAuth();
  const [want, setWant] = useState<ClaimWant>('claim');
  const [name, setName] = useState(user?.full_name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<string>(CLAIM_ROLES[0]);
  const [note, setNote] = useState('');
  const [website, setWebsite] = useState('');
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const captcha = useRef<CaptchaHandle>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const dialogRef = useDialog(true, onClose);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const notReady = captchaError(captchaToken);
    if (notReady) return setError(notReady);
    setSending(true);
    setError(null);
    const res = await fetch('/api/claim-club', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clubId: club.id, want, name, email, phone, role, note, website, captchaToken }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    setSending(false);
    captcha.current?.reset();
    if (!res?.ok) return setError(data.error || 'Your request could not be sent. Please try again in a moment.');
    setSent(true);
  };

  // Only opened by a click, so document exists. On <body>, like ContactModal: a scroll-animated parent would trap position: fixed
  return createPortal(
    <div className="uc-scrim">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="uc-modal-title" className="uc-modal">
        <div className="uc-modal-head">
          <h2 id="uc-modal-title">Are you from {club.name}?</h2>
          <button type="button" className="uc-close" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        {sent ? (
          <div className="uc-done">
            <CheckCircle2 size={36} aria-hidden="true" />
            <p>Thanks{name.trim() ? `, ${name.trim().split(/\s+/)[0]}` : ''}. We&apos;ll get back to you at <strong>{email}</strong> or on <strong>{phone}</strong>.</p>
            <button type="button" className="btn btn-primary" onClick={onClose}>Close</button>
          </div>
        ) : (
          <form onSubmit={submit}>
            <p className="uc-lead">itsfootball.club set up this page, not the club. Tell us what you&apos;d like and we&apos;ll get back to you.</p>
            <div className="uc-hp" aria-hidden="true">
              <label htmlFor="uc-website">Website</label>
              <input id="uc-website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={e => setWebsite(e.target.value)} />
            </div>
            <fieldset className="uc-choice">
              <legend className="sr-only">What would you like?</legend>
              <label>
                <input type="radio" name="uc-want" value="claim" checked={want === 'claim'} onChange={() => setWant('claim')} />
                <b>Claim this club</b><span>Run this page yourself. It&apos;s free.</span>
              </label>
              <label>
                <input type="radio" name="uc-want" value="remove" checked={want === 'remove'} onChange={() => setWant('remove')} />
                <b>Remove this page</b><span>We hide it once we&apos;ve checked with you.</span>
              </label>
            </fieldset>
            <div className="form-row-2" style={{ gap: '0.75rem' }}>
              <div className="form-group">
                <label htmlFor="uc-name" className="form-label">Your name *</label>
                <input id="uc-name" className="form-input" required autoComplete="name" maxLength={120} value={name} onChange={e => setName(e.target.value)} />
              </div>
              <div className="form-group">
                <label htmlFor="uc-role" className="form-label">Your role at the club *</label>
                <select id="uc-role" className="form-select" value={role} onChange={e => setRole(e.target.value)}>
                  {CLAIM_ROLES.map(r => <option key={r}>{r}</option>)}
                </select>
              </div>
            </div>
            <div className="form-row-2" style={{ gap: '0.75rem' }}>
              <div className="form-group">
                <label htmlFor="uc-email" className="form-label">Email *</label>
                <input id="uc-email" className="form-input" type="email" required autoComplete="email" maxLength={200} value={email} onChange={e => setEmail(e.target.value)} />
              </div>
              <div className="form-group">
                <label htmlFor="uc-phone" className="form-label">Phone *</label>
                <input id="uc-phone" className="form-input" type="tel" required autoComplete="tel" inputMode="tel" maxLength={40} placeholder="e.g. 0400 000 000" value={phone} onChange={e => setPhone(e.target.value)} />
              </div>
            </div>
            <div className="form-group">
              <label htmlFor="uc-note" className="form-label">Anything else? (optional)</label>
              <textarea id="uc-note" className="form-textarea" rows={2} maxLength={2000} value={note} onChange={e => setNote(e.target.value)} />
            </div>
            <Captcha ref={captcha} onToken={setCaptchaToken} />
            {error && <p role="alert" className="uc-error">{error}</p>}
            <div className="uc-actions">
              <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={sending}><Send size={14} aria-hidden="true" /> {sending ? 'Sending…' : 'Send request'}</button>
            </div>
            <p className="uc-note">We may call to check you&apos;re from the club. Nothing changes until we have.</p>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
