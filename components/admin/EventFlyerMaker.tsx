'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { QRCodeCanvas } from 'qrcode.react';
import { Download, ImagePlus, Printer, X } from 'lucide-react';
import { countPosterPrint, useGroundSponsors } from '@/components/GroundSponsors';
import { posterQrLink } from '@/lib/sponsors';
import { tagLink } from '@/lib/visit-source';
import { uploadImage } from '@/components/ImageUploadZone';
import { drawEventFlyer, type FlyerSize } from '@/lib/event-flyer';
import { savePassImage } from '@/lib/pass-image';
import { SITE_URL } from '@/lib/seo';
import { normalizeTier, type GraphicSponsor } from '@/lib/graphics';
import { GraphicSectionControls, useGraphicSectionConfig } from '@/components/graphics';
import { ClubSocialPostButton } from './SocialPostButton';
import type { Club, ClubEvent } from '@/lib/supabase/types';

type Choice = 'A5' | 'A4' | 'A3' | 'story' | 'post';
const PAPER: Choice[] = ['A5', 'A4', 'A3'];
const sizeOf = (c: Choice): FlyerSize => (c === 'story' || c === 'post' ? c : 'paper');

/**
 * "Make a flyer" in Admin > Events: a flyer drawn from the event (title, date, place, price) in club
 * colours, with a QR to the event page and the sponsors whose package includes event flyers (the
 * event's own sponsors first). Paper sizes print (or save as PDF) to fit the page; Story and Post
 * download as images. "Use as the event's flyer" saves it to the event like an uploaded flyer.
 */
export default function EventFlyerMaker({ club, event, price, canSaveFlyer, onSaveFlyer, onClose, fixtureUrl }: {
  club: Pick<Club, 'id' | 'name' | 'slug' | 'logo_url' | 'primary_color' | 'custom_domain'>;
  event: ClubEvent;
  /** The ticket price as money ("$25.00"), when the event sells tickets */
  price?: string;
  /** The event flyer column exists (migration 20261115_event_flyers.sql) */
  canSaveFlyer: boolean;
  onSaveFlyer: (url: string) => void;
  onClose: () => void;
  /** A matchday poster for a fixture (Admin > Matches): `event` is drawn from the fixture, and the
   *  QR goes straight to its match page (the tracked sponsor link only forwards to event pages) */
  fixtureUrl?: string;
}) {
  const isFixture = !!fixtureUrl;
  const sponsors = useGroundSponsors(club.id, 'event_flyers', isFixture ? null : event.id);
  const [choice, setChoice] = useState<Choice>('A4');
  const [showPrice, setShowPrice] = useState(!!price);
  const { config: sectionConfig, setConfig: setSectionConfig, resetConfig: resetSectionConfig } = useGraphicSectionConfig(
    `${club.id}:event-flyer`,
    {
      header: { logoFrame: 'tile', surface: 'tinted-band', showDivider: false, mainSponsorStyle: 'logo-and-name' },
      footer: {
        sponsorsHeading: 'THIS EVENT IS SUPPORTED BY',
        sponsorStyle: 'logo-tile',
        showQr: true,
        qrCtaLine1: 'Scan for',
        qrCtaLine2: price ? 'tickets' : 'event info',
        surface: 'solid-bar',
      },
    },
  );
  const graphicSponsors: GraphicSponsor[] = useMemo(
    () =>
      (sponsors || []).map(s => {
        const tier = normalizeTier(s.tier);
        return {
          id: s.id,
          name: s.name,
          logoUrl: s.logo_url,
          tier,
          placement: tier === 'platinum' ? 'main' : 'footer',
        };
      }),
    [sponsors],
  );
  const [photo, setPhoto] = useState<string | null>(null);
  const [image, setImage] = useState<{ url: string; blob: Blob } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<'idle' | 'saving' | 'saved'>('idle');
  const qrRef = useRef<HTMLCanvasElement>(null);

  const eventUrl = fixtureUrl || (club.custom_domain ? `https://${club.custom_domain}/events/${event.id}` : `${SITE_URL}/${club.slug}/events/${event.id}`);
  const shortLink = eventUrl.replace(/^https?:\/\//, '').replace(/\/(events|match)\/.*$/, isFixture ? '/fixtures' : '/events');
  const size = sizeOf(choice);
  const withSponsors = sectionConfig.footer.showSponsors && !!sponsors?.length;
  const qrValue = withSponsors && !isFixture ? posterQrLink(window.location.origin, club.id, 'event_flyers', { eventId: event.id })
    : tagLink(eventUrl, 'qr', 'flyer', isFixture ? 'match-flyer' : 'event-flyer');

  useEffect(() => {
    if (sponsors === null) return;
    let stale = false;
    let url: string | null = null;
    drawEventFlyer(event, club, {
      size,
      price: showPrice && price ? price : undefined,
      qr: sectionConfig.footer.showQr && qrRef.current ? { canvas: qrRef.current, link: shortLink, ticketed: !!price } : undefined,
      graphicSponsors,
      photo: photo || undefined,
      sectionConfig,
    })
      .then(blob => {
        if (stale) return;
        url = URL.createObjectURL(blob);
        setImage({ url, blob });
        setError(null);
      })
      .catch(e => !stale && setError((e as Error).message));
    return () => { stale = true; if (url) URL.revokeObjectURL(url); };
  }, [event, club, size, showPrice, price, shortLink, graphicSponsors, sponsors, photo, qrValue, sectionConfig]);

  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);

  const fileName = `${club.slug}-${event.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'event'}-${isFixture ? 'poster' : 'flyer'}${size === 'paper' ? '' : `-${size}`}.png`;

  const saveAsFlyer = async () => {
    if (!image) return;
    setSaving('saving');
    setError(null);
    try {
      const url = await uploadImage(new File([image.blob], fileName, { type: 'image/png' }), { folder: 'event-flyers', clubId: club.id, maxDimension: 1600 });
      onSaveFlyer(url);
      setSaving('saved');
    } catch (e) {
      setError((e as Error).message);
      setSaving('idle');
    }
  };

  const tab = (c: Choice, label: string, hint?: string) => (
    <button key={c} type="button" aria-pressed={choice === c} onClick={() => setChoice(c)}
      className={`btn btn-sm ${choice === c ? 'btn-primary' : 'btn-secondary'}`}
      style={{ flex: 1, flexDirection: 'column', gap: 0, minHeight: 44 }}>
      <span style={{ fontWeight: 800 }}>{label}</span>
      {hint && <span style={{ fontSize: '0.7rem', opacity: 0.75 }}>{hint}</span>}
    </button>
  );
  const tick = (checked: boolean, set: (v: boolean) => void, label: React.ReactNode, disabled = false) => (
    <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minHeight: 36, fontSize: '0.92rem', color: disabled ? 'var(--text-muted)' : 'var(--text-primary)', cursor: disabled ? 'default' : 'pointer' }}>
      <input type="checkbox" checked={checked && !disabled} disabled={disabled} onChange={e => set(e.target.checked)} style={{ width: 18, height: 18 }} />
      <span>{label}</span>
    </label>
  );

  return createPortal(
    <div className="flyer-maker-overlay" role="dialog" aria-modal="true" aria-label={`${isFixture ? 'Make a matchday poster' : 'Make a flyer'} for ${event.title}`}
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0, 0, 0, 0.88)', overflowY: 'auto', overscrollBehavior: 'contain', padding: 'clamp(0.75rem, 3vw, 1.25rem)' }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <style>{`
        @media print {
          @page { size: ${size === 'paper' ? choice : 'A4'} portrait; margin: 8mm; }
          :root { color-scheme: light !important; }
          html, body { background: #fff !important; }
          body::before, body::after { display: none !important; }
          body > :not(.flyer-maker-overlay) { display: none !important; }
          .flyer-maker-overlay { position: static !important; background: none !important; padding: 0 !important; overflow: visible !important; }
          .flyer-maker-overlay .no-print { display: none !important; }
          .flyer-maker-layout { display: block !important; }
          .flyer-print { width: 100% !important; height: calc(100vh - 1px) !important; object-fit: contain; border-radius: 0 !important; box-shadow: none !important; max-height: none !important; }
        }
      `}</style>
      {/* Hidden QR, drawn into the flyer */}
      <QRCodeCanvas ref={qrRef} value={qrValue} size={640} level="M" marginSize={0} style={{ display: 'none' }} aria-hidden="true" />

      <div className="flyer-maker-layout" style={{ display: 'flex', flexWrap: 'wrap', gap: '1.25rem', justifyContent: 'center', alignItems: 'flex-start', maxWidth: 1100, margin: '0 auto' }}>
        <div style={{ flex: '1 1 min(100%, 340px)', minWidth: 0, width: '100%', maxWidth: 560, display: 'flex', justifyContent: 'center' }}>
          {image
            ? <img className="flyer-print" src={image.url} alt={`${isFixture ? 'Poster' : 'Flyer'} for ${event.title}`} style={{ width: '100%', maxHeight: '86vh', objectFit: 'contain', borderRadius: 12, boxShadow: '0 20px 60px rgba(0,0,0,0.6)' }} />
            : <p className="text-note no-print" role="status" style={{ padding: '3rem 0' }}>{error || (isFixture ? 'Drawing your poster…' : 'Drawing your flyer…')}</p>}
        </div>

        <div className="glass-panel no-print" style={{ flex: '1 1 min(100%, 320px)', minWidth: 0, width: '100%', maxWidth: 440, padding: 'clamp(1rem, 3.5vw, 1.5rem)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem' }}>
            <div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 900, margin: 0 }}>{isFixture ? 'Matchday poster' : 'Make a flyer'}</h2>
              <p className="text-meta" style={{ margin: '0.25rem 0 0' }}>{event.title}. Filled in from the {isFixture ? 'fixture' : 'event'}.</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="btn btn-secondary btn-sm" style={{ minWidth: 40, minHeight: 40 }}><X size={16} /></button>
          </div>

          <div className="form-label" style={{ marginTop: '1.25rem' }}>Size</div>
          <div role="group" aria-label="Paper size" style={{ display: 'flex', gap: '0.4rem', marginBottom: '0.4rem' }}>
            {PAPER.map(p => tab(p, p))}
          </div>
          <div role="group" aria-label="Social size" style={{ display: 'flex', gap: '0.4rem' }}>
            {tab('story', 'Story', '9:16')}
            {tab('post', 'Post', '4:5')}
          </div>
          <p className="text-note" style={{ margin: '0.5rem 0 0' }}>Paper sizes print, or save as a PDF from the print window. Story and Post download as images for socials.</p>

          <div style={{ marginTop: '1rem' }}>
            <GraphicSectionControls
              config={sectionConfig}
              onChange={setSectionConfig}
              onReset={resetSectionConfig}
              sponsors={graphicSponsors}
              supportsQr
              clubColors={{ primary: club.primary_color, secondary: (club as { secondary_color?: string | null }).secondary_color, accent: (club as { accent_color?: string | null }).accent_color }}
              defaultTab="content"
              contentControls={
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {!isFixture && tick(showPrice, setShowPrice, price ? `Ticket price (${price})` : 'Ticket price (this event is free)', !price)}
                  <div>
                    <div className="form-label" style={{ marginBottom: '0.35rem' }}>Photo behind the title (optional)</div>
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                      <label className="btn btn-secondary btn-sm" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', minHeight: 36 }}>
                        <ImagePlus size={14} />
                        <span>{photo ? 'Change photo' : 'Choose a photo'}</span>
                        <input type="file" accept="image/*" style={{ display: 'none' }}
                          onChange={e => { const f = e.target.files?.[0]; if (f) setPhoto(URL.createObjectURL(f)); e.target.value = ''; }} />
                      </label>
                      {photo && <button type="button" className="btn btn-secondary btn-sm" style={{ minHeight: 36 }} onClick={() => setPhoto(null)}>Remove</button>}
                    </div>
                  </div>
                </div>
              }
            />
          </div>

          <div style={{ display: 'grid', gap: '0.6rem', marginTop: '1.5rem' }}>
            {size === 'paper' ? (
              <button type="button" className="btn btn-primary" disabled={!image} onClick={() => { if (withSponsors && !isFixture) countPosterPrint(club.id, 'event_flyers', event.id); window.print(); }}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', fontWeight: 800 }}>
                <Printer size={16} /> Print or save {choice} PDF
              </button>
            ) : (
              <button type="button" className="btn btn-primary" disabled={!image} onClick={() => image && savePassImage(image.blob, fileName)}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', fontWeight: 800 }}>
                <Download size={16} /> Download {choice === 'story' ? 'Story' : 'Post'} image
              </button>
            )}
            <ClubSocialPostButton
              clubId={club.id}
              postKey={`${isFixture ? 'match-poster' : 'event-flyer'}:${event.id}:${choice}`}
              disabled={!image}
              getImage={() => image?.blob ?? null}
              getCaption={() =>
                [
                  event.title,
                  event.location ? `📍 ${event.location}` : '',
                  club.name,
                  fixtureUrl || `${club.custom_domain ? `https://${club.custom_domain}` : `${SITE_URL}/${club.slug}`}/events/${event.id}`,
                ].filter(Boolean).join('\n')
              }
            />
            {canSaveFlyer && (
              <>
                <button type="button" className="btn btn-secondary" disabled={!image || saving === 'saving'} onClick={saveAsFlyer}>
                  {saving === 'saving' ? 'Saving…' : saving === 'saved' ? 'Saved as the event\'s flyer' : 'Use as the event\'s flyer'}
                </button>
                <p className="text-note" style={{ margin: 0, textAlign: 'center' }}>
                  Saves this flyer to the event, so it shows on the event page like an uploaded flyer.{event.flyer_url && saving !== 'saved' ? ' It replaces the flyer the event has now.' : ''}
                </p>
              </>
            )}
            {error && image && <p role="alert" style={{ color: 'var(--c-red)', fontSize: '0.85rem', margin: 0 }}>{error}</p>}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
