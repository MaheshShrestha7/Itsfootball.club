'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Link2, Plus, Trash2, X } from 'lucide-react';
import { useDialog } from '@/lib/use-escape-to-close';
import { getSupabaseClient } from '@/lib/supabase/client';

interface ScorerLink {
  id: string;
  pitch_label: string | null;
  label: string;
  scorer_key: string;
  expires_at: string;
}

interface PitchScorersModalProps {
  clubId: string;
  clubSlug: string;
  tournamentId: string;
  tournamentName: string;
  pitches: string[];
  onClose: () => void;
}

/**
 * Admin modal to generate, copy, and revoke time-limited Pitch Scorer magic links (#5).
 */
export default function PitchScorersModal({
  clubId,
  clubSlug,
  tournamentId,
  tournamentName,
  pitches,
  onClose,
}: PitchScorersModalProps) {
  const dialogRef = useDialog(true, onClose);
  const [links, setLinks] = useState<ScorerLink[]>([]);
  const [ready, setReady] = useState(true);
  const [loading, setLoading] = useState(true);
  const [pitchLabel, setPitchLabel] = useState(pitches[0] || '');
  const [label, setLabel] = useState('');
  const [expiresHours, setExpiresHours] = useState(12);
  const [busy, setBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const authHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const token = (await getSupabaseClient()?.auth.getSession())?.data.session?.access_token;
    return token ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/admin/tournament-scorers?clubId=${encodeURIComponent(clubId)}&tournamentId=${encodeURIComponent(tournamentId)}`, { headers });
      const json = await res.json();
      if (res.ok) {
        setReady(json.ready !== false);
        setLinks(json.links || []);
      }
    } finally {
      setLoading(false);
    }
  }, [authHeaders, clubId, tournamentId]);

  useEffect(() => { load(); }, [load]);

  const createLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/admin/tournament-scorers', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          clubId,
          tournamentId,
          pitchLabel: pitchLabel || null,
          label: label.trim() || undefined,
          expiresHours,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not create scorer link.');
      } else {
        setLabel('');
        await load();
      }
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (id: string) => {
    const headers = await authHeaders();
    await fetch('/api/admin/tournament-scorers', {
      method: 'DELETE',
      headers,
      body: JSON.stringify({ clubId, id }),
    });
    setLinks(prev => prev.filter(l => l.id !== id));
  };

  const copy = async (l: ScorerLink) => {
    const url = `${window.location.origin}/${clubSlug}/score/${l.scorer_key}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(l.id);
      setTimeout(() => setCopiedId(null), 2200);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="tp-qr-backdrop" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="ps-modal-title" className="tp-qr-dialog">
        <div className="tp-qr-head">
          <div>
            <span className="tp-qr-eyebrow">Matchday Delegation</span>
            <h2 id="ps-modal-title">Pitch Scorer Links · {tournamentName}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="ht-icon-btn">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', margin: '0 0 1rem' }}>
          Send a time-limited link to a referee or pitch marshall so they can kick off, log goals, and end matches on their pitch without needing club admin access.
        </p>

        {!ready && !loading && (
          <p className="ht-hint" style={{ marginBottom: '1rem' }}>
            Run migration <code>20261201_tournament_scorer_links.sql</code> in Supabase to enable delegated pitch scorer links.
          </p>
        )}

        {error && <p style={{ color: 'var(--c-red)', fontSize: '0.82rem', margin: '0 0 0.75rem' }}>{error}</p>}

        {ready && (
          <form onSubmit={createLink} className="ps-admin-form">
            <select
              aria-label="Pitch scope"
              className="form-input"
              value={pitchLabel}
              onChange={e => setPitchLabel(e.target.value)}
            >
              <option value="">All pitches</option>
              {pitches.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
            <input
              type="text"
              className="form-input"
              placeholder="Label (e.g. Ref Pitch 1)"
              value={label}
              onChange={e => setLabel(e.target.value)}
            />
            <select
              aria-label="Link duration"
              className="form-input"
              value={expiresHours}
              onChange={e => setExpiresHours(Number(e.target.value))}
            >
              <option value={6}>6 hours</option>
              <option value={12}>12 hours (matchday)</option>
              <option value={24}>24 hours</option>
              <option value={48}>48 hours (weekend)</option>
            </select>
            <button type="submit" disabled={busy} className="btn btn-primary btn-sm">
              <Plus size={14} aria-hidden="true" />
              <span>Create link</span>
            </button>
          </form>
        )}

        <div className="ps-admin-list">
          {loading ? (
            <p className="ht-hint">Loading active links…</p>
          ) : links.length === 0 ? (
            <p className="ht-hint">No active scorer links yet.</p>
          ) : (
            links.map(l => (
              <div key={l.id} className="ps-admin-row">
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                    <Link2 size={13} aria-hidden="true" style={{ display: 'inline', marginRight: 5 }} />
                    {l.label}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {l.pitch_label || 'All pitches'} · Expires {new Date(l.expires_at).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}
                  </div>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(l)}>
                  {copiedId === l.id ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                  <span>{copiedId === l.id ? 'Copied' : 'Copy'}</span>
                </button>
                <button type="button" className="ht-icon-btn is-danger" aria-label={`Revoke ${l.label}`} onClick={() => revoke(l.id)}>
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
