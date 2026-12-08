'use client';

import React, { useMemo, useState } from 'react';
import { Camera } from 'lucide-react';
import { Lightbox } from '@/components/PhotoGallery';
import type { MediaGalleryItem } from '@/lib/supabase/types';

/**
 * Public tournament Photo Gallery tab.
 * Shows photos linked directly to the tournament (or its linked club event),
 * with album filter pills when multiple albums exist and a full-screen swipe/keyboard lightbox.
 */
export default function TournamentPhotosTab({
  photos,
  isJunior,
}: {
  photos: MediaGalleryItem[];
  isJunior?: boolean;
}) {
  const [album, setAlbum] = useState<string>('all');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const imagePhotos = useMemo(
    () =>
      photos
        .filter(p => p.media_type === 'image')
        .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')),
    [photos]
  );

  const albums = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of imagePhotos) {
      const name = p.album_name || 'Matchday Moments';
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    return Array.from(counts.entries());
  }, [imagePhotos]);

  const filtered = useMemo(
    () => (album === 'all' ? imagePhotos : imagePhotos.filter(p => (p.album_name || 'Matchday Moments') === album)),
    [imagePhotos, album]
  );

  if (imagePhotos.length === 0) {
    return (
      <div
        className="glass-panel"
        style={{ padding: '3rem 1.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}
      >
        <Camera size={32} style={{ opacity: 0.35, margin: '0 auto 0.75rem' }} aria-hidden="true" />
        <p style={{ margin: 0, fontWeight: 700, color: 'var(--text-primary)' }}>No photos yet</p>
        <p style={{ margin: '0.35rem 0 0', fontSize: '0.84rem' }}>Matchday moments and trophy photos will appear here once uploaded.</p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.65rem' }}>
        {albums.length > 1 ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }} role="group" aria-label="Filter photos by album">
            <button
              type="button"
              onClick={() => { setAlbum('all'); setLightboxIndex(null); }}
              style={{
                padding: '0.35rem 0.75rem',
                borderRadius: '8px',
                border: album === 'all' ? '1px solid var(--club-primary)' : '1px solid rgba(var(--tint-rgb), 0.12)',
                background: album === 'all' ? 'rgba(var(--club-primary-rgb), 0.15)' : 'rgba(var(--tint-rgb), 0.04)',
                color: album === 'all' ? 'var(--club-ink)' : 'var(--text-primary)',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              All photos ({imagePhotos.length})
            </button>
            {albums.map(([name, count]) => (
              <button
                key={name}
                type="button"
                onClick={() => { setAlbum(name); setLightboxIndex(null); }}
                style={{
                  padding: '0.35rem 0.75rem',
                  borderRadius: '8px',
                  border: album === name ? '1px solid var(--club-primary)' : '1px solid rgba(var(--tint-rgb), 0.12)',
                  background: album === name ? 'rgba(var(--club-primary-rgb), 0.15)' : 'rgba(var(--tint-rgb), 0.04)',
                  color: album === name ? 'var(--club-ink)' : 'var(--text-primary)',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {name} ({count})
              </button>
            ))}
          </div>
        ) : (
          <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
            {imagePhotos.length} photo{imagePhotos.length === 1 ? '' : 's'}
          </span>
        )}
        {isJunior && (
          <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
            Junior photo permissions respected
          </span>
        )}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 220px), 1fr))',
          gap: '0.85rem',
        }}
      >
        {filtered.map((photo, idx) => (
          <button
            key={photo.id}
            type="button"
            onClick={() => setLightboxIndex(idx)}
            className="glass-panel"
            style={{
              padding: 0,
              overflow: 'hidden',
              textAlign: 'left',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              border: '1px solid rgba(var(--tint-rgb), 0.1)',
            }}
          >
            <div style={{ position: 'relative', aspectRatio: '4 / 3', width: '100%', background: 'rgba(var(--shade-rgb), 0.45)', overflow: 'hidden' }}>
              <img
                src={photo.thumbnail_url || photo.media_url}
                alt={photo.title || photo.album_name || 'Tournament photo'}
                loading="lazy"
                decoding="async"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
              {photo.album_name && albums.length > 1 && (
                <span
                  style={{
                    position: 'absolute',
                    top: '0.5rem',
                    left: '0.5rem',
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    padding: '0.15rem 0.45rem',
                    borderRadius: '6px',
                    background: 'rgba(9, 13, 22, 0.78)',
                    color: '#fff',
                  }}
                >
                  {photo.album_name}
                </span>
              )}
            </div>
            {photo.title && (
              <div style={{ padding: '0.6rem 0.75rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {photo.title}
              </div>
            )}
          </button>
        ))}
      </div>

      <Lightbox
        photos={filtered}
        index={lightboxIndex}
        onIndex={setLightboxIndex}
        onClose={() => setLightboxIndex(null)}
      />
    </div>
  );
}
