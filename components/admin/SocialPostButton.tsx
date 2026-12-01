'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { makeSocialPostKey, publishSocial, publishSummary, useSocialAccount } from '@/lib/social-publish';

// "Post to Facebook and Instagram" in the share popups of Admin > Social media, once the club's
// Page is connected. onPost posts the graphic shown and says how it went; onDone runs once the popup
// closes after a post went out (marking it then, so the popup isn't pulled away while it says so).
export interface SocialPostProps {
  onPost: (image: Blob) => Promise<{ note: string; ok: boolean }>;
  onDone?: () => void;
  /** "Facebook and Instagram", or just "Facebook" when no Instagram is linked */
  to: string;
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
  disabled = false,
  disabledReason,
}: SocialPostProps & { image: Blob | null }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const posted = useRef(false);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const dialog = box.current?.closest('dialog');
    const closed = () => { if (posted.current) { posted.current = false; setNote(''); done.current?.(); } };
    dialog?.addEventListener('close', closed);
    // A popup taken off the page (not just closed) counts as closed too
    return () => { dialog?.removeEventListener('close', closed); closed(); };
  }, []);
  const post = async () => {
    if (!image || busy || disabled) return;
    setBusy(true);
    setNote('');
    const r = await onPost(image);
    if (r.ok) posted.current = true;
    setNote(r.note);
    setBusy(false);
  };
  const isDisabled = disabled || !image || busy;
  return (
    <div ref={box} style={{ marginTop: '0.75rem' }}>
      <button
        type="button"
        className={`btn ${disabled ? 'btn-secondary' : 'btn-primary'}`}
        style={{ width: '100%' }}
        onClick={post}
        disabled={isDisabled}
        title={disabled ? (disabledReason || 'Connect Facebook or Instagram in Admin → Social Media to post directly') : undefined}
      >
        {busy ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}
        {busy ? 'Posting…' : disabled ? 'Post to Socials' : `Post to ${to}`}
      </button>
      <p className="text-note" role="status" style={{ margin: '0.3rem 0 0', fontSize: '0.78rem' }}>
        {note
          || (disabled
            ? (disabledReason || 'Connect Facebook or Instagram in Admin → Social Media to enable direct posting.')
            : 'Posts this graphic and caption now. A Story-size graphic goes to your Instagram Story, which shows no caption.')}
      </p>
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
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);

  const handlePost = async () => {
    if (!connected || disabled || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const img = await getImage();
      if (!img) {
        setNote({ text: 'Graphic is still rendering. Please try again in a moment.', ok: false });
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
      setNote({ text: publishSummary(res), ok: res.status === 'shared' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ marginTop: compact ? 0 : '0.6rem', width: compact ? undefined : '100%' }}>
      <button
        type="button"
        className={`btn btn-secondary${compact ? ' btn-sm' : ''}`}
        style={compact ? undefined : { width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem' }}
        onClick={handlePost}
        disabled={!connected || disabled || busy}
        title={
          connected
            ? `Post graphic & caption directly to ${to}`
            : 'Connect Facebook or Instagram in Admin → Social Media to post directly'
        }
      >
        {busy ? <Loader2 size={compact ? 14 : 16} className="spin" aria-hidden="true" /> : <Send size={compact ? 14 : 16} aria-hidden="true" />}
        {busy ? 'Posting…' : connected ? `Post to ${to}` : 'Post to Socials'}
      </button>
      {note && (
        <p
          role="status"
          style={{
            margin: '0.3rem 0 0',
            fontSize: '0.78rem',
            fontWeight: 600,
            color: note.ok ? 'var(--c-green, #047857)' : 'var(--c-red, #DC2626)',
          }}
        >
          {note.text}
        </p>
      )}
    </div>
  );
}

