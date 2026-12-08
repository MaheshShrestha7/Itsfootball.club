'use client';

import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, CloudLightning, Megaphone, X } from 'lucide-react';
import type { Tournament, TournamentNoticeKind } from '@/lib/supabase/types';

const NOTICE_META: Record<TournamentNoticeKind, { label: string; color: string; Icon: typeof Megaphone }> = {
  delay: { label: 'Weather delay', color: 'var(--c-amber)', Icon: CloudLightning },
  urgent: { label: 'Pitch change', color: 'var(--c-red)', Icon: ArrowLeftRight },
  info: { label: 'Matchday notice', color: 'var(--club-primary)', Icon: Megaphone },
};

function relativeTime(iso?: string | null, nowMs = Date.now()): string | null {
  if (!iso) return null;
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return null;
  const sec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (sec < 60) return 'Posted just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `Posted ${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `Posted ${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `Posted ${days}d ago`;
}

/**
 * Pinned matchday announcement banner for public tournament pages and the Clubhouse TV board.
 * Dismissing hides the current notice locally until the organiser posts an updated notice.
 */
export default function TournamentMatchdayNotice({
  tournament,
  compact = false,
}: {
  tournament: Pick<Tournament, 'id' | 'notice_message' | 'notice_kind' | 'notice_updated_at'>;
  /** Compact non-dismissible strip for the Clubhouse TV board */
  compact?: boolean;
}) {
  const message = (tournament.notice_message || '').trim();
  const kind: TournamentNoticeKind = tournament.notice_kind === 'delay' || tournament.notice_kind === 'urgent' ? tournament.notice_kind : 'info';
  const updatedAt = tournament.notice_updated_at || null;
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const noticeKey = `${tournament.id}:${updatedAt || message}`;

  useEffect(() => {
    if (!updatedAt) return;
    const id = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(id);
  }, [updatedAt]);

  if (!message) return null;
  if (!compact && dismissedKey === noticeKey) return null;

  const meta = NOTICE_META[kind];
  const Icon = meta.Icon;
  const postedLabel = relativeTime(updatedAt, nowMs);

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: 'flex',
        alignItems: compact ? 'center' : 'flex-start',
        justifyContent: 'space-between',
        gap: '0.75rem',
        padding: compact ? '0.6rem 1rem' : '0.85rem 1.1rem',
        borderRadius: compact ? '10px' : '12px',
        background: `color-mix(in oklab, ${meta.color} 11%, rgb(var(--dk-15-23-42)))`,
        border: `1px solid color-mix(in oklab, ${meta.color} 35%, transparent)`,
        marginTop: compact ? '0.85rem' : 0,
        marginBottom: compact ? 0 : '1.15rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: compact ? 'center' : 'flex-start', gap: '0.75rem', minWidth: 0 }}>
        <span
          aria-hidden="true"
          style={{
            flex: 'none',
            width: compact ? 28 : 34,
            height: compact ? 28 : 34,
            borderRadius: '8px',
            display: 'inline-grid',
            placeItems: 'center',
            background: `color-mix(in oklab, ${meta.color} 18%, transparent)`,
            color: meta.color,
            marginTop: compact ? 0 : '1px',
          }}
        >
          <Icon size={compact ? 15 : 17} />
        </span>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', marginBottom: compact ? 0 : '0.2rem' }}>
            <span
              style={{
                fontSize: '0.7rem',
                fontWeight: 800,
                letterSpacing: '0.05em',
                textTransform: 'uppercase',
                padding: '0.12rem 0.45rem',
                borderRadius: '5px',
                background: `color-mix(in oklab, ${meta.color} 18%, transparent)`,
                color: meta.color,
              }}
            >
              {meta.label}
            </span>
            {postedLabel && (
              <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                {postedLabel}
              </span>
            )}
          </div>
          <p
            style={{
              margin: 0,
              fontSize: compact ? '0.92rem' : '0.9rem',
              fontWeight: 600,
              color: 'var(--text-primary)',
              lineHeight: 1.45,
              overflowWrap: 'anywhere',
            }}
          >
            {message}
          </p>
        </div>
      </div>

      {!compact && (
        <button
          type="button"
          onClick={() => setDismissedKey(noticeKey)}
          aria-label="Dismiss matchday notice"
          style={{
            flex: 'none',
            minWidth: 32,
            minHeight: 32,
            background: 'transparent',
            border: 0,
            color: 'var(--text-muted)',
            padding: '0.25rem',
            borderRadius: '6px',
            cursor: 'pointer',
            display: 'inline-grid',
            placeItems: 'center',
          }}
        >
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
