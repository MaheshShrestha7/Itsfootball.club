'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Copy, Info, MessageSquare, X } from 'lucide-react';
import { feeTextMessage, smsHref, textCount, type TextParts, type TextTarget } from '@/lib/fee-text';

export interface TextRow {
  paymentId: string;
  /** The person the fee is for */
  name: string;
  target: TextTarget;
  link: string;
  reference: string;
}

interface Props {
  clubName: string;
  title: string;
  amount: string;
  due: string;
  rows: TextRow[];
  /** People left out of "Text all unpaid", with why */
  skipped: { name: string; why: string }[];
  bankDetails: string;
  /** Saves new bank details to Finance > Settings; false when it could not */
  saveBank: (text: string) => Promise<boolean>;
  onTexted: (paymentId: string) => void;
  onClose: () => void;
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';

/**
 * "Text from my phone": fills in the admin's own Messages app, one person at a time. The website
 * can't send a text by itself, so nothing goes until the admin taps Send there.
 */
export default function FeeTextDialog({ clubName, title, amount, due, rows, skipped, bankDetails, saveBank, onTexted, onClose }: Props) {
  const [index, setIndex] = useState(0);
  const [sent, setSent] = useState<Set<string>>(() => new Set());
  const [parts, setParts] = useState<TextParts>({ amount: true, link: true, bank: !!bankDetails.trim(), reference: true });
  const [bank, setBank] = useState(bankDetails);
  const [saveForLater, setSaveForLater] = useState(!bankDetails.trim());
  const [edited, setEdited] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const row = rows[index];
  const many = rows.length > 1;
  const done = index >= rows.length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const built = row ? feeTextMessage({ target: row.target, clubName, title, amount, due, link: row.link, bank, reference: row.reference, parts }) : '';
  const body = edited ?? built;
  const bankChanged = parts.bank && bank.trim() !== bankDetails.trim() && !!bank.trim();
  const tick = (k: keyof TextParts) => { setParts(p => ({ ...p, [k]: !p[k] })); setEdited(null); };

  const next = () => { setIndex(i => i + 1); setEdited(null); setCopied(false); };
  const opened = () => {
    if (bankChanged && saveForLater) void saveBank(bank.trim());
    onTexted(row.paymentId);
    setSent(s => new Set(s).add(row.paymentId));
    // After the link has opened Messages, so coming back shows the next person
    setTimeout(many ? next : onClose, 300);
  };
  const copy = async () => {
    const ok = await navigator.clipboard?.writeText(body).then(() => true, () => false);
    setCopied(!!ok);
    if (ok) { onTexted(row.paymentId); setSent(s => new Set(s).add(row.paymentId)); }
  };

  return createPortal(
    <div role="dialog" aria-modal="true" aria-labelledby="fee-text-title"
      style={{ position: 'fixed', inset: 0, zIndex: 999, background: 'var(--color-scrim)', backdropFilter: 'blur(12px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', overflowY: 'auto' }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="glass-panel" style={{ margin: 'auto', width: '100%', maxWidth: '520px', background: 'var(--bg-surface-elevated)', border: '1px solid var(--border-medium)', padding: '1.5rem' }}>
        <div className="section-head" style={{ marginBottom: '0.35rem' }}>
          <h3 id="fee-text-title" style={{ fontSize: 'var(--text-xl)', fontWeight: 600, color: 'var(--text-primary)' }}>
            {many ? `Text ${rows.length} unpaid` : `Text ${row?.name}`}
          </h3>
          <button type="button" onClick={onClose} aria-label="Close" title="Close (Esc)" className="touch-target" style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
            <X size={20} />
          </button>
        </div>
        <p className="text-meta" style={{ margin: '0 0 1.1rem' }}>{title}, {amount} due {due}{many ? '. One text each, with their own pay link.' : ''}</p>

        {done ? (
          <>
            <p style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', color: 'var(--text-primary)', margin: '0 0 1rem' }}>
              <CheckCircle2 size={18} aria-hidden="true" style={{ color: 'var(--color-success, #10b981)' }} />
              That&apos;s everyone. Opened Messages for {sent.size} of {rows.length}.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}><button type="button" className="btn btn-primary" onClick={onClose}>Done</button></div>
          </>
        ) : (
          <>
            {many && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '0.4rem' }}>
                  <span><b style={{ color: 'var(--text-primary)' }}>{index + 1} of {rows.length}</b>, {row.name}</span>
                  <span>{sent.size} opened</span>
                </div>
                <div className="admin-bar-track" style={{ marginBottom: '1rem' }}><span style={{ transform: `scaleX(${index / rows.length})` }} /></div>
              </>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.75rem', borderRadius: 10, background: 'var(--color-paper-2, rgba(127,127,127,0.08))', marginBottom: '1rem' }}>
              <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: 10, display: 'grid', placeItems: 'center', fontWeight: 800, color: '#fff', background: 'var(--club-secondary, #1E3A8A)', flex: 'none' }}>
                {initials(row.target.name || row.name)}
              </span>
              <div>
                <b style={{ display: 'block', color: 'var(--text-primary)' }}>{row.target.childName ? `${row.target.name || 'Parent'}, ${row.target.shown}` : row.target.shown}</b>
                <span className="text-meta">{row.target.childName ? `${row.target.childName.split(/\s+/)[0]}'s parent or guardian` : `${row.name.split(/\s+/)[0]}'s mobile, from People`}</span>
              </div>
            </div>

            <fieldset style={{ border: '1px solid var(--border-subtle)', borderRadius: 10, padding: '0.6rem 0.85rem 0.75rem', margin: '0 0 1rem' }}>
              <legend className="form-label" style={{ padding: '0 0.3rem', margin: 0 }}>Put in the text</legend>
              <label className="form-check"><input type="checkbox" checked={parts.amount} onChange={() => tick('amount')} /> Amount and due date ({amount}, {due})</label>
              <label className="form-check"><input type="checkbox" checked={parts.link} onChange={() => tick('link')} /> Pay link (it ticks itself off when they pay by card)</label>
              <label className="form-check"><input type="checkbox" checked={parts.bank} onChange={() => tick('bank')} /> Bank details or PayID</label>
              {parts.bank && (
                <div style={{ margin: '0.1rem 0 0.35rem 1.65rem' }}>
                  <textarea className="form-textarea" rows={3} maxLength={300} aria-label="Bank details or PayID to put in the text" placeholder="PayID treasurer@yourclub.org.au or BSB 062-000 Acc 1234 5678"
                    value={bank} onChange={e => { setBank(e.target.value); setEdited(null); }} />
                  {bankChanged && (
                    <label className="form-check" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      <input type="checkbox" checked={saveForLater} onChange={() => setSaveForLater(s => !s)} /> Save as the club&apos;s bank details (Finance &gt; Settings)
                    </label>
                  )}
                </div>
              )}
              <label className="form-check"><input type="checkbox" checked={parts.reference} disabled={!parts.bank} onChange={() => tick('reference')} /> Payment reference ({row.reference}), to match the transfer</label>
            </fieldset>

            <div className="form-group">
              <label className="form-label" htmlFor="fee-text-body">Message</label>
              <textarea id="fee-text-body" className="form-textarea" rows={6} value={body} onChange={e => setEdited(e.target.value)} />
              <div className="text-meta" style={{ marginTop: '0.35rem' }}>{body.length} characters, {textCount(body) === 1 ? '1 text' : `${textCount(body)} texts`}</div>
            </div>

            <p className="text-meta" style={{ display: 'flex', gap: '0.45rem', alignItems: 'flex-start', margin: '0.9rem 0 0' }}>
              <Info size={16} aria-hidden="true" style={{ flex: 'none', marginTop: 2 }} />
              <span>Opens Messages on your phone with this filled in. Nothing is sent until you tap Send there{many ? ', then come back here for the next person' : ''}. On a computer without Messages, use Copy message.</span>
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', justifyContent: 'flex-end', marginTop: '1.1rem' }}>
              <button type="button" className="btn btn-secondary" style={{ marginRight: 'auto' }} onClick={copy}>
                {copied ? <CheckCircle2 size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />} {copied ? 'Copied' : 'Copy message'}
              </button>
              {many ? <button type="button" className="btn btn-secondary" onClick={next}>{sent.has(row.paymentId) ? 'Next' : 'Skip'}</button>
                : <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>}
              <a className="btn btn-primary" href={smsHref(row.target.number, body)} onClick={opened}>
                <MessageSquare size={16} aria-hidden="true" /> Open Messages
              </a>
            </div>

            {many && (
              <ul aria-label="Who's next" style={{ listStyle: 'none', margin: '1rem 0 0', padding: 0, fontSize: '0.85rem', borderTop: '1px solid var(--border-subtle)' }}>
                {rows.map((r, i) => (
                  <li key={r.paymentId} style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', padding: '0.45rem 0', borderBottom: '1px solid var(--border-subtle)', color: i === index ? 'var(--text-primary)' : 'var(--text-muted)', fontWeight: i === index ? 700 : 400 }}>
                    {sent.has(r.paymentId) ? <CheckCircle2 size={16} aria-hidden="true" style={{ color: 'var(--color-success, #10b981)' }} />
                      : <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: '50%', border: '2px solid', borderColor: i === index ? 'var(--club-primary)' : 'var(--border-medium)', background: i === index ? 'var(--club-primary)' : 'transparent', flex: 'none', margin: '0 1px' }} />}
                    {r.name}{r.target.childName ? ' (parent)' : ''}
                  </li>
                ))}
                {skipped.map(s => (
                  <li key={s.name} style={{ display: 'flex', gap: '0.55rem', padding: '0.45rem 0', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-muted)' }}>
                    {s.name}<em style={{ fontStyle: 'normal', marginLeft: 'auto', fontSize: '0.75rem' }}>{s.why}</em>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
