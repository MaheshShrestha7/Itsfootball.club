'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { useClub } from '@/lib/club-context';

const subscribeOnline = (cb: () => void) => {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
};
const getOnlineSnapshot = () => (typeof navigator === 'undefined' ? true : navigator.onLine);
const getOnlineServerSnapshot = () => true;

/**
 * Compact live sync indicator for public tournament pages.
 * Reassures spectators on patchy mobile signal that scores are up to date,
 * and allows a one-tap manual refresh.
 */
export default function TournamentSyncIndicator({ hasLive }: { hasLive: boolean }) {
  const { syncStatus, reloadFromServer } = useClub();
  const online = useSyncExternalStore(subscribeOnline, getOnlineSnapshot, getOnlineServerSnapshot);
  const [manualUpdatedAt, setManualUpdatedAt] = useState<number>(() => Date.now());
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [spinning, setSpinning] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);

  const handleRefresh = () => {
    setSpinning(true);
    reloadFromServer();
    setTimeout(() => {
      setSpinning(false);
      setManualUpdatedAt(Date.now());
      setNowMs(Date.now());
    }, 650);
  };

  const lastUpdated = Math.max(manualUpdatedAt, syncStatus.savedAt || 0);
  const sec = Math.max(0, Math.floor((nowMs - lastUpdated) / 1000));
  const ago = sec < 10 ? 'just now' : sec < 60 ? `${sec}s ago` : `${Math.floor(sec / 60)}m ago`;
  const isError = !online || syncStatus.phase === 'error';
  const isLoading = syncStatus.phase === 'loading' || spinning;

  return (
    <button
      type="button"
      onClick={handleRefresh}
      title="Tap to refresh tournament scores"
      aria-label={isError ? 'Offline or sync issue. Tap to retry.' : `Live scores updated ${ago}. Tap to refresh.`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.45rem',
        padding: '0.32rem 0.65rem',
        borderRadius: '999px',
        border: `1px solid ${isError ? 'color-mix(in oklab, var(--c-amber) 45%, transparent)' : 'rgba(var(--tint-rgb), 0.14)'}`,
        background: isError
          ? 'color-mix(in oklab, var(--c-amber) 12%, rgba(var(--dk-15-23-42), 0.85))'
          : 'rgba(var(--dk-15-23-42), 0.72)',
        color: isError ? 'var(--c-amber)' : 'var(--text-secondary)',
        fontSize: '0.74rem',
        fontWeight: 600,
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      }}
    >
      {isError ? (
        <WifiOff size={12} aria-hidden="true" />
      ) : (
        <span
          aria-hidden="true"
          style={{
            width: 7,
            height: 7,
            borderRadius: '50%',
            background: hasLive ? 'var(--c-green)' : 'var(--club-primary)',
            animation: hasLive ? 'pulse 1.6s infinite' : undefined,
            flexShrink: 0,
          }}
        />
      )}
      <span style={{ fontVariantNumeric: 'tabular-nums' }}>
        {isError ? 'Offline · Tap to retry' : isLoading ? 'Refreshing…' : `${hasLive ? 'Live' : 'Synced'} · ${ago}`}
      </span>
      <RefreshCw
        size={12}
        aria-hidden="true"
        style={{
          opacity: 0.75,
          transition: 'transform 0.5s ease',
          transform: isLoading ? 'rotate(360deg)' : 'none',
        }}
      />
    </button>
  );
}
