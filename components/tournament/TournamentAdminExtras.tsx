'use client';

import React, { useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  Camera,
  CloudLightning,
  Megaphone,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { confirmAction, notify } from '@/components/ConfirmDialog';
import { deleteUploadedPhoto, uploadImage } from '@/components/ImageUploadZone';
import { useClub } from '@/lib/club-context';
import type {
  MediaGalleryItem,
  Tournament,
  TournamentNoticeKind,
  TournamentRulesInfo,
} from '@/lib/supabase/types';

const NOTICE_KINDS: { id: TournamentNoticeKind; label: string; Icon: typeof Megaphone; color: string }[] = [
  { id: 'delay', label: 'Weather delay', Icon: CloudLightning, color: 'var(--c-amber)' },
  { id: 'urgent', label: 'Pitch change', Icon: ArrowLeftRight, color: 'var(--c-red)' },
  { id: 'info', label: 'Matchday notice', Icon: Megaphone, color: 'var(--club-primary)' },
];

const DEFAULT_ALBUMS = ['Match action', 'Team photos', 'Trophy & awards', 'Matchday Moments'];
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

/**
 * Compact quick-post Matchday Notice + Rules & Matchday Info bar for TournamentAdminScreen.
 * Saves directly to the tournament row via updateTournament.
 */
export function TournamentMatchdayAdminBar({
  tournament,
  onSave,
  onFeedback,
}: {
  tournament: Tournament;
  onSave: (updates: Partial<Tournament>) => void;
  onFeedback: (tone: 'success' | 'error', message: string) => void;
}) {
  const [panel, setPanel] = useState<'none' | 'notice' | 'rules'>('none');

  // Notice state
  const [noticeKind, setNoticeKind] = useState<TournamentNoticeKind>(tournament.notice_kind || 'info');
  const [noticeMsg, setNoticeMsg] = useState(tournament.notice_message || '');

  // Rules state
  const existingRules = tournament.rules_info || {};
  const [rules, setRules] = useState<TournamentRulesInfo>({
    substitutions: existingRules.substitutions || '',
    knockout_draws: existingRules.knockout_draws || '',
    offside: existingRules.offside || '',
    kit_clash: existingRules.kit_clash || '',
    canteen: existingRules.canteen || '',
    parking: existingRules.parking || '',
    extra_rules: existingRules.extra_rules || '',
  });

  const hasNotice = Boolean((tournament.notice_message || '').trim());
  const hasRules = Boolean(
    Object.values(existingRules).some(v => typeof v === 'string' && v.trim().length > 0)
  );

  const openNotice = () => {
    setNoticeKind(tournament.notice_kind || 'info');
    setNoticeMsg(tournament.notice_message || '');
    setPanel(p => (p === 'notice' ? 'none' : 'notice'));
  };

  const openRules = () => {
    const r = tournament.rules_info || {};
    setRules({
      substitutions: r.substitutions || '',
      knockout_draws: r.knockout_draws || '',
      offside: r.offside || '',
      kit_clash: r.kit_clash || '',
      canteen: r.canteen || '',
      parking: r.parking || '',
      extra_rules: r.extra_rules || '',
    });
    setPanel(p => (p === 'rules' ? 'none' : 'rules'));
  };

  const postNotice = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = noticeMsg.trim().slice(0, 400);
    if (!trimmed) return clearNotice();
    onSave({
      notice_message: trimmed,
      notice_kind: noticeKind,
      notice_updated_at: new Date().toISOString(),
    });
    setPanel('none');
    onFeedback('success', 'Matchday notice posted to the public page and TV board.');
  };

  const clearNotice = () => {
    onSave({
      notice_message: null,
      notice_kind: null,
      notice_updated_at: null,
    });
    setNoticeMsg('');
    setPanel('none');
    onFeedback('success', 'Matchday notice cleared.');
  };

  const saveRules = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: TournamentRulesInfo = {};
    (Object.keys(rules) as (keyof TournamentRulesInfo)[]).forEach(k => {
      const val = (rules[k] || '').trim();
      if (val) cleaned[k] = val;
    });
    const isEmpty = Object.keys(cleaned).length === 0;
    onSave({ rules_info: isEmpty ? null : cleaned });
    setPanel('none');
    onFeedback('success', isEmpty ? 'Rules & matchday info cleared.' : 'Rules & matchday info saved to the public Overview.');
  };

  const activeMeta = NOTICE_KINDS.find(k => k.id === (tournament.notice_kind || 'info')) || NOTICE_KINDS[2];
  const ActiveIcon = activeMeta.Icon;

  return (
    <div style={{ marginBottom: '1.25rem' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
        <button
          type="button"
          className="btn btn-sm btn-secondary"
          onClick={openNotice}
          aria-expanded={panel === 'notice'}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            borderColor: hasNotice ? `color-mix(in oklab, ${activeMeta.color} 50%, transparent)` : undefined,
          }}
        >
          <ActiveIcon size={14} color={hasNotice ? activeMeta.color : undefined} aria-hidden="true" />
          <span>{hasNotice ? 'Edit matchday notice' : 'Post matchday notice'}</span>
        </button>

        <button
          type="button"
          className="btn btn-sm btn-secondary"
          onClick={openRules}
          aria-expanded={panel === 'rules'}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
        >
          <BookOpen size={14} aria-hidden="true" />
          <span>{hasRules ? 'Edit rules & matchday info' : 'Add rules & matchday info'}</span>
        </button>

        {hasNotice && panel !== 'notice' && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.28rem 0.65rem',
              borderRadius: '8px',
              background: `color-mix(in oklab, ${activeMeta.color} 12%, transparent)`,
              border: `1px solid color-mix(in oklab, ${activeMeta.color} 32%, transparent)`,
              fontSize: '0.78rem',
              color: 'var(--text-primary)',
              maxWidth: '100%',
            }}
          >
            <span style={{ fontWeight: 700, color: activeMeta.color, flexShrink: 0 }}>{activeMeta.label}:</span>
            <span style={{ minWidth: 0, flex: '1 1 auto', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {tournament.notice_message}
            </span>
            <button
              type="button"
              onClick={clearNotice}
              title="Clear notice"
              aria-label="Clear matchday notice"
              style={{ background: 'none', border: 0, color: 'var(--text-muted)', cursor: 'pointer', padding: 2, display: 'inline-grid', placeItems: 'center' }}
            >
              <X size={13} />
            </button>
          </div>
        )}
      </div>

      {/* Matchday Notice Composer */}
      {panel === 'notice' && (
        <form
          onSubmit={postNotice}
          className="ht-form-block"
          style={{ marginTop: '0.75rem', marginBottom: 0 }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
            <strong style={{ fontSize: '0.9rem' }}>Matchday notice (shown on public page &amp; TV board)</strong>
            <button type="button" className="ht-x" onClick={() => setPanel('none')} aria-label="Close"><X size={15} /></button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }} role="radiogroup" aria-label="Notice type">
            {NOTICE_KINDS.map(({ id, label, Icon, color }) => {
              const active = noticeKind === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setNoticeKind(id)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.4rem 0.75rem',
                    borderRadius: '8px',
                    border: active ? `1px solid ${color}` : '1px solid var(--border-subtle)',
                    background: active ? `color-mix(in oklab, ${color} 15%, transparent)` : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <Icon size={14} color={color} aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>
          <input
            type="text"
            className="form-input"
            value={noticeMsg}
            onChange={e => setNoticeMsg(e.target.value)}
            maxLength={400}
            placeholder="e.g. 20-minute lightning delay on all pitches. Next round kicks off at 11:20am."
          />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            <button type="submit" className="btn btn-sm btn-primary">Post notice</button>
            {hasNotice && (
              <button type="button" className="btn btn-sm btn-secondary" onClick={clearNotice}>
                Clear notice
              </button>
            )}
          </div>
        </form>
      )}

      {/* Rules & Matchday Info Editor */}
      {panel === 'rules' && (
        <form
          onSubmit={saveRules}
          className="ht-form-block"
          style={{ marginTop: '0.75rem', marginBottom: 0 }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
            <div>
              <strong style={{ fontSize: '0.9rem' }}>Rules &amp; matchday info</strong>
              <span className="ht-sub">Shown on the public Overview tab. Leave any field blank to hide it.</span>
            </div>
            <button type="button" className="ht-x" onClick={() => setPanel('none')} aria-label="Close"><X size={15} /></button>
          </div>
          <div className="ht-three">
            <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.78rem', fontWeight: 600 }}>
              Substitutions
              <input
                type="text"
                className="form-input"
                value={rules.substitutions || ''}
                onChange={e => setRules(r => ({ ...r, substitutions: e.target.value }))}
                placeholder="e.g. Rolling subs from halfway"
              />
            </label>
            <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.78rem', fontWeight: 600 }}>
              Knockout draws
              <input
                type="text"
                className="form-input"
                value={rules.knockout_draws || ''}
                onChange={e => setRules(r => ({ ...r, knockout_draws: e.target.value }))}
                placeholder="e.g. 3 penalties each, then sudden death"
              />
            </label>
            <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.78rem', fontWeight: 600 }}>
              Offside &amp; cards
              <input
                type="text"
                className="form-input"
                value={rules.offside || ''}
                onChange={e => setRules(r => ({ ...r, offside: e.target.value }))}
                placeholder="e.g. No offside · 2 yellows = 1 game"
              />
            </label>
          </div>
          <div className="ht-three">
            <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.78rem', fontWeight: 600 }}>
              Kit clashes
              <input
                type="text"
                className="form-input"
                value={rules.kit_clash || ''}
                onChange={e => setRules(r => ({ ...r, kit_clash: e.target.value }))}
                placeholder="e.g. Away team wears bibs or change kit"
              />
            </label>
            <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.78rem', fontWeight: 600 }}>
              Canteen &amp; BBQ
              <input
                type="text"
                className="form-input"
                value={rules.canteen || ''}
                onChange={e => setRules(r => ({ ...r, canteen: e.target.value }))}
                placeholder="e.g. Open from 8:30am near Pitch 1"
              />
            </label>
            <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.78rem', fontWeight: 600 }}>
              Parking &amp; venue
              <input
                type="text"
                className="form-input"
                value={rules.parking || ''}
                onChange={e => setRules(r => ({ ...r, parking: e.target.value }))}
                placeholder="e.g. Main lot off River Rd; dogs on leash"
              />
            </label>
          </div>
          <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.78rem', fontWeight: 600 }}>
            Full competition rules (one rule per line)
            <textarea
              className="form-input"
              rows={3}
              value={rules.extra_rules || ''}
              onChange={e => setRules(r => ({ ...r, extra_rules: e.target.value }))}
              placeholder="Check in 20 minutes before first game.&#10;Shin guards mandatory for all players."
            />
          </label>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="submit" className="btn btn-sm btn-primary">Save rules &amp; info</button>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => setPanel('none')}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}

/**
 * Photos tab in TournamentAdminScreen.
 * Uploads photos directly into media_gallery linked via tournament_id so they appear
 * on the public tournament Photos tab immediately.
 */
export function TournamentPhotosAdmin({
  clubId,
  tournament,
}: {
  clubId: string;
  tournament: Tournament;
}) {
  const { gallery, addMediaItem, deleteMediaItems, saveNow } = useClub();
  const [albumName, setAlbumName] = useState(DEFAULT_ALBUMS[0]);
  const [caption, setCaption] = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const photos = gallery
    .filter(
      g =>
        g.club_id === clubId &&
        g.media_type === 'image' &&
        (g.tournament_id === tournament.id || (tournament.event_id && g.event_id === tournament.event_id))
    )
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

  const handleFiles = async (files: File[]) => {
    if (!files.length || progress) return;
    const images = files.filter(f => IMAGE_TYPES.includes(f.type));
    const failures = files
      .filter(f => !IMAGE_TYPES.includes(f.type))
      .map(f => `${f.name}: not a PNG, JPG, WebP or GIF`);

    setProgress({ done: 0, total: images.length });
    for (const [i, file] of images.entries()) {
      try {
        const url = await uploadImage(file, { folder: 'gallery', clubId, maxDimension: 1600 });
        addMediaItem({
          club_id: clubId,
          title: caption.trim(),
          media_type: 'image',
          media_url: url,
          album_name: albumName.trim() || 'Matchday Moments',
          tournament_id: tournament.id,
          ...(tournament.event_id ? { event_id: tournament.event_id } : {}),
        });
      } catch (err) {
        failures.push(`${file.name}: ${(err as Error).message}`);
      }
      setProgress({ done: i + 1, total: images.length });
    }
    setProgress(null);
    setCaption('');
    if (failures.length) {
      notify(`${failures.length} file${failures.length === 1 ? ' was' : 's were'} not uploaded`, failures.slice(0, 4).join('\n'));
    }
  };

  const removePhoto = async (photo: MediaGalleryItem) => {
    const ok = await confirmAction({
      title: 'Delete this photo?',
      message: 'It will be removed from the tournament gallery.',
      confirmLabel: 'Delete photo',
      danger: true,
    });
    if (!ok) return;
    deleteMediaItems([photo.id]);
    await saveNow();
    await deleteUploadedPhoto(clubId, photo.media_url, 'gallery');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="ht-form-block" style={{ margin: 0 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
          <div>
            <strong style={{ fontSize: '0.95rem' }}>Tournament photo gallery</strong>
            <span className="ht-sub">Uploaded photos appear on the public Photos tab right away.</span>
          </div>
          <span className="text-meta">{photos.length} photo{photos.length === 1 ? '' : 's'}</span>
        </div>

        <div className="ht-two">
          <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.78rem', fontWeight: 600 }}>
            Category / album
            <select
              className="form-select"
              value={albumName}
              onChange={e => setAlbumName(e.target.value)}
            >
              {DEFAULT_ALBUMS.map(a => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </label>
          <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.78rem', fontWeight: 600 }}>
            Caption (optional)
            <input
              type="text"
              className="form-input"
              value={caption}
              onChange={e => setCaption(e.target.value)}
              placeholder="e.g. Semi-Final winning goal on Pitch 1"
            />
          </label>
        </div>

        <div>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple
            style={{ display: 'none' }}
            onChange={e => {
              handleFiles(Array.from(e.target.files || []));
              e.target.value = '';
            }}
          />
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={!!progress}
            onClick={() => inputRef.current?.click()}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
          >
            <UploadCloud size={15} aria-hidden="true" />
            <span>{progress ? `Uploading ${progress.done} of ${progress.total}…` : 'Upload tournament photos'}</span>
          </button>
        </div>
      </div>

      {photos.length === 0 ? (
        <div className="ht-empty">
          <Camera size={28} style={{ opacity: 0.35, margin: '0 auto 0.5rem' }} aria-hidden="true" />
          <p style={{ margin: 0 }}>No tournament photos uploaded yet.</p>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 190px), 1fr))',
            gap: '0.85rem',
          }}
        >
          {photos.map(photo => (
            <div
              key={photo.id}
              style={{
                borderRadius: '10px',
                border: '1px solid var(--border-subtle)',
                background: 'var(--bg-card)',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <div style={{ position: 'relative', aspectRatio: '4 / 3', background: 'rgba(var(--shade-rgb), 0.35)' }}>
                <img
                  src={photo.thumbnail_url || photo.media_url}
                  alt={photo.title || photo.album_name}
                  loading="lazy"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
                <button
                  type="button"
                  onClick={() => removePhoto(photo)}
                  aria-label="Delete photo"
                  title="Delete photo"
                  className="ht-icon-btn is-danger"
                  style={{ position: 'absolute', top: 6, right: 6, width: 30, height: 30, background: 'rgba(9, 13, 22, 0.78)', color: '#fff' }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
              <div style={{ padding: '0.55rem 0.65rem', fontSize: '0.76rem' }}>
                <div style={{ fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {photo.title || photo.album_name}
                </div>
                {photo.title && <div style={{ color: 'var(--text-muted)' }}>{photo.album_name}</div>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
