'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Loader2, RotateCcw, Send, X } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { makeSocialPostKey, publishSocial, publishSummary, useSocialAccount, type PublishResult } from '@/lib/social-publish';

export interface SocialPageMeta {
  name?: string | null;
  instagram?: string | null;
}

function formatIgHandle(raw?: string | null): string | null {
  const s = raw?.trim();
  if (!s) return null;
  return s.startsWith('@') ? s : `@${s}`;
}

export function socialButtonVisualStyle(status: 'idle' | 'success' | 'partial' | 'error'): React.CSSProperties | undefined {
  if (status === 'success') {
    return {
      background: 'rgba(16, 185, 129, 0.14)',
      borderColor: '#10B981',
      color: '#059669',
    };
  }
  if (status === 'partial') {
    return {
      background: 'rgba(245, 158, 11, 0.12)',
      borderColor: '#F59E0B',
      color: '#B45309',
    };
  }
  if (status === 'error') {
    return {
      background: 'rgba(239, 68, 68, 0.1)',
      borderColor: '#EF4444',
      color: '#DC2626',
    };
  }
  return undefined;
}

/**
 * Option A: High-visibility semantic confirmation card showing which connected
 * Facebook Page and Instagram username the graphic was posted under.
 */
export function SocialPostFeedbackCard({
  result,
  fallbackText,
  fallbackOk,
  page,
  onDismiss,
}: {
  result?: PublishResult | null;
  fallbackText?: string;
  fallbackOk?: boolean;
  page?: SocialPageMeta | null;
  onDismiss?: () => void;
}) {
  if (!result && !fallbackText) return null;

  const isShared = result ? result.status === 'shared' : Boolean(fallbackOk);
  const hasWarnings = Boolean(result?.errors?.length);
  const tone: 'success' | 'partial' | 'error' = isShared ? (hasWarnings ? 'partial' : 'success') : 'error';

  const palette =
    tone === 'success'
      ? { accent: '#10B981', ink: '#047857', bg: 'rgba(16, 185, 129, 0.11)', border: 'rgba(16, 185, 129, 0.38)' }
      : tone === 'partial'
        ? { accent: '#F59E0B', ink: '#B45309', bg: 'rgba(245, 158, 11, 0.12)', border: 'rgba(245, 158, 11, 0.42)' }
        : { accent: '#EF4444', ink: '#DC2626', bg: 'rgba(239, 68, 68, 0.10)', border: 'rgba(239, 68, 68, 0.38)' };

  const fbName = page?.name?.trim() || null;
  const igHandle = formatIgHandle(page?.instagram);

  const pills: { label: string; ok: boolean }[] = [];
  if (result) {
    if (result.facebook) {
      pills.push({ label: fbName ? `Facebook · ${fbName}` : 'Facebook Page', ok: true });
    } else if (tone === 'partial' && fbName) {
      pills.push({ label: `Facebook · ${fbName}`, ok: false });
    }
    if (result.instagram) {
      const igKind = result.story ? 'Instagram Story' : 'Instagram';
      pills.push({ label: igHandle ? `${igKind} · ${igHandle}` : igKind, ok: true });
    } else if (tone === 'partial' && igHandle) {
      pills.push({ label: `Instagram · ${igHandle}`, ok: false });
    }
  } else if (isShared) {
    if (fbName) pills.push({ label: `Facebook · ${fbName}`, ok: true });
    if (igHandle) pills.push({ label: `Instagram · ${igHandle}`, ok: true });
  }

  const title =
    tone === 'success'
      ? 'Live on your club socials'
      : tone === 'partial'
        ? 'Posted with a warning'
        : 'Could not post to socials';

  const subtitle =
    tone === 'success'
      ? 'Published just now with your caption.'
      : result?.errors?.length
        ? result.errors.join(' ')
        : result?.error || fallbackText || 'Please try again.';

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        marginTop: '0.55rem',
        padding: '0.75rem 0.85rem',
        borderRadius: 12,
        background: palette.bg,
        border: `1px solid ${palette.border}`,
        textAlign: 'left',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem' }}>
        <span
          aria-hidden="true"
          style={{
            width: 24,
            height: 24,
            borderRadius: '50%',
            background: palette.accent,
            color: '#FFFFFF',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            marginTop: 1,
          }}
        >
          {tone === 'success' ? <Check size={14} strokeWidth={3} /> : tone === 'partial' ? <AlertTriangle size={13} /> : <X size={14} strokeWidth={3} />}
        </span>

        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <strong style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--text-primary)' }}>{title}</strong>
            {onDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Dismiss notification"
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: 2,
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  lineHeight: 0,
                }}
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>

          <p style={{ margin: '0.18rem 0 0', fontSize: '0.78rem', lineHeight: 1.35, color: 'var(--text-secondary)' }}>
            {subtitle}
          </p>

          {pills.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.5rem' }}>
              {pills.map(p => (
                <span
                  key={p.label}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.28rem',
                    padding: '0.2rem 0.55rem',
                    borderRadius: 999,
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    background: p.ok ? 'rgba(16, 185, 129, 0.16)' : 'rgba(239, 68, 68, 0.15)',
                    color: p.ok ? '#047857' : '#DC2626',
                    border: `1px solid ${p.ok ? 'rgba(16, 185, 129, 0.32)' : 'rgba(239, 68, 68, 0.32)'}`,
                  }}
                >
                  <span aria-hidden="true">{p.ok ? '✓' : '✕'}</span>
                  <span>{p.label}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// "Post to Facebook and Instagram" in the share popups of Admin > Social media, once the club's
// Page is connected. onPost posts the graphic shown and says how it went; onDone runs once the popup
// closes after a post went out (marking it then, so the popup isn't pulled away while it says so).
export interface SocialPostProps {
  onPost: (image: Blob) => Promise<{ note: string; ok: boolean; result?: PublishResult }>;
  onDone?: () => void;
  /** "Facebook and Instagram", or just "Facebook" when no Instagram is linked */
  to: string;
  /** Connected page metadata (Facebook Page name + Instagram username) */
  page?: SocialPageMeta | null;
  /** Disable when no socials are connected yet */
  disabled?: boolean;
  /** Optional tooltip / helper note when disabled */
  disabledReason?: string;
}

export default function SocialPostButton({
  image,
  onPost,
  onDone,
  to,
  page,
  disabled = false,
  disabledReason,
}: SocialPostProps & { image: Blob | null }) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ note: string; ok: boolean; result?: PublishResult } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const posted = useRef(false);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const dialog = box.current?.closest('dialog');
    const closed = () => { if (posted.current) { posted.current = false; setFeedback(null); done.current?.(); } };
    dialog?.addEventListener('close', closed);
    // A popup taken off the page (not just closed) counts as closed too
    return () => { dialog?.removeEventListener('close', closed); closed(); };
  }, []);
  const post = async () => {
    if (!image || busy || disabled) return;
    setBusy(true);
    setFeedback(null);
    const r = await onPost(image);
    if (r.ok) posted.current = true;
    setFeedback(r);
    setBusy(false);
  };
  const isDisabled = disabled || !image || busy;
  const visualStatus: 'idle' | 'success' | 'partial' | 'error' = !feedback
    ? 'idle'
    : feedback.ok
      ? feedback.result?.errors?.length
        ? 'partial'
        : 'success'
      : 'error';
  return (
    <div ref={box} style={{ marginTop: '0.75rem' }}>
      <button
        type="button"
        className={`btn ${disabled || visualStatus !== 'idle' ? 'btn-secondary' : 'btn-primary'}`}
        style={{ width: '100%', ...socialButtonVisualStyle(visualStatus) }}
        onClick={post}
        disabled={isDisabled}
        title={disabled ? (disabledReason || 'Connect Facebook or Instagram in Admin → Social Media to post directly') : undefined}
      >
        {busy ? (
          <Loader2 size={16} className="spin" aria-hidden="true" />
        ) : visualStatus === 'success' ? (
          <Check size={16} aria-hidden="true" />
        ) : visualStatus === 'error' || visualStatus === 'partial' ? (
          <RotateCcw size={16} aria-hidden="true" />
        ) : (
          <Send size={16} aria-hidden="true" />
        )}
        {busy
          ? `Posting to ${to}…`
          : disabled
            ? 'Post to Socials'
            : visualStatus === 'success'
              ? `Posted to ${to}`
              : visualStatus === 'error'
                ? 'Try again'
                : `Post to ${to}`}
      </button>
      {feedback ? (
        <SocialPostFeedbackCard
          result={feedback.result}
          fallbackText={feedback.note}
          fallbackOk={feedback.ok}
          page={page}
          onDismiss={() => setFeedback(null)}
        />
      ) : (
        <p className="text-note" style={{ margin: '0.3rem 0 0', fontSize: '0.78rem' }}>
          {disabled
            ? (disabledReason || 'Connect Facebook or Instagram in Admin → Social Media to enable direct posting.')
            : 'Posts this graphic and caption now. A Story-size graphic goes to your Instagram Story, which shows no caption.'}
        </p>
      )}
    </div>
  );
}

/**
 * Self-contained "Post to Facebook & Instagram" button for any club-admin graphics surface.
 * Automatically checks whether the club has a connected Facebook Page / Instagram account
 * and stays disabled until socials are connected.
 */
export function ClubSocialPostButton({
  clubId,
  postKey,
  getCaption,
  getImage,
  active = true,
  disabled = false,
  compact = false,
}: {
  clubId: string;
  postKey: string;
  getCaption: () => string;
  getImage: () => Blob | null | Promise<Blob | null>;
  active?: boolean;
  disabled?: boolean;
  compact?: boolean;
}) {
  const { user } = useAuth();
  const { account } = useSocialAccount(clubId, active);
  const connected = !!account?.connected && !!account.page;
  const to = account?.page?.instagram ? 'Facebook & Instagram' : 'Facebook';
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PublishResult | null>(null);

  const handlePost = async () => {
    if (!connected || disabled || busy) return;
    setBusy(true);
    setResult(null);
    try {
      const img = await getImage();
      if (!img) {
        setResult({ error: 'Graphic is still rendering. Please try again in a moment.' });
        return;
      }
      const [rawPrefix, ...rest] = postKey.split(':');
      const res = await publishSocial({
        clubId,
        key: makeSocialPostKey(rawPrefix || 'graphic', rest.join('-') || 'post'),
        caption: getCaption(),
        by: user?.full_name || '',
        image: img,
      });
      setResult(res);
    } finally {
      setBusy(false);
    }
  };

  const visualStatus: 'idle' | 'success' | 'partial' | 'error' = !result
    ? 'idle'
    : result.status === 'shared'
      ? result.errors?.length
        ? 'partial'
        : 'success'
      : 'error';

  return (
    <div style={{ marginTop: compact ? 0 : '0.6rem', width: compact ? undefined : '100%' }}>
      <button
        type="button"
        className={`btn btn-secondary${compact ? ' btn-sm' : ''}`}
        style={{
          ...(compact ? {} : { width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem' }),
          ...socialButtonVisualStyle(visualStatus),
        }}
        onClick={handlePost}
        disabled={!connected || disabled || busy}
        title={
          connected
            ? `Post graphic & caption directly to ${to}`
            : 'Connect Facebook or Instagram in Admin → Social Media to post directly'
        }
      >
        {busy ? (
          <Loader2 size={compact ? 14 : 16} className="spin" aria-hidden="true" />
        ) : visualStatus === 'success' ? (
          <Check size={compact ? 14 : 16} aria-hidden="true" />
        ) : visualStatus === 'error' || visualStatus === 'partial' ? (
          <RotateCcw size={compact ? 14 : 16} aria-hidden="true" />
        ) : (
          <Send size={compact ? 14 : 16} aria-hidden="true" />
        )}
        {busy
          ? 'Posting…'
          : !connected
            ? 'Post to Socials'
            : visualStatus === 'success'
              ? `Posted to ${to}`
              : visualStatus === 'error'
                ? 'Try again'
                : `Post to ${to}`}
      </button>
      {result && (
        <SocialPostFeedbackCard
          result={result}
          fallbackText={publishSummary(result)}
          fallbackOk={result.status === 'shared'}
          page={account?.page}
          onDismiss={() => setResult(null)}
        />
      )}
    </div>
  );
}


