'use client';

import React, { useMemo } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { countPosterPrint, useGroundSponsors } from '@/components/GroundSponsors';
import { posterQrLink } from '@/lib/sponsors';
import { tagLink } from '@/lib/visit-source';
import { normalizeTier, resolveMainAndFooterSponsors, type GraphicSponsor } from '@/lib/graphics';
import { GraphicSectionControls, useGraphicSectionConfig } from '@/components/graphics';
import PrintablePoster, { PosterFooter, PosterHeader } from './PrintablePoster';

const ZOOM = { A5: 0.82, A4: 1.18, A3: 1.7 };

/** The printable door check-in poster for a match or an event: modular 3-section poster with
 *  Top Header, Check-in QR Content, and Bottom Tiered Sponsors + itsfootball.club branding. */
export default function CheckinPoster({ club, title, details, checkinUrl, eventId, disabledNotice, onClose }: {
  club: { id: string; name: string; logo_url?: string | null; primary_color?: string | null };
  title: string;
  details: string;
  /** null while the door code is being fetched */
  checkinUrl: string | null;
  eventId?: string;
  /** Shown on screen only, e.g. when door check-in is turned off */
  disabledNotice?: string;
  onClose: () => void;
}) {
  const sponsors = useGroundSponsors(club.id, 'checkin_posters', eventId);
  const accent = club.primary_color || '#10B981';

  const { config: sectionConfig, setConfig: setSectionConfig, resetConfig: resetSectionConfig } = useGraphicSectionConfig(
    `${club.id}:checkin-poster`,
    {
      header: { align: 'center', showMainSponsor: false, surface: 'transparent', showDivider: false },
      footer: {
        sponsorsHeading: eventId ? 'THIS EVENT IS SUPPORTED BY' : 'OUR SPONSORS',
        sponsorStyle: 'logo-tile',
        showQr: false, // Check-in QR is the Content Section
        surface: 'transparent',
      },
    },
  );

  const graphicSponsors: GraphicSponsor[] = useMemo(
    () =>
      (sponsors || []).map(s => {
        const tier = normalizeTier(s.tier);
        return { id: s.id, name: s.name, logoUrl: s.logo_url, tier, placement: tier === 'platinum' ? 'main' : 'footer' };
      }),
    [sponsors],
  );

  const { main: mainSponsors, footer: footerSponsors } = useMemo(
    () => resolveMainAndFooterSponsors(graphicSponsors, sectionConfig),
    [graphicSponsors, sectionConfig],
  );

  const withSponsors = sectionConfig.footer.showSponsors && footerSponsors.length > 0;
  const qrValue = checkinUrl && withSponsors ? posterQrLink(window.location.origin, club.id, 'checkin_posters', { eventId, checkinUrl })
    : checkinUrl && tagLink(checkinUrl, 'qr', 'poster', 'checkin-poster');

  const posterAccent = sectionConfig.colors?.primary || sectionConfig.colors?.accent || accent;
  return (
    <PrintablePoster accent={posterAccent} zoom={ZOOM} onClose={onClose}
      onPrint={withSponsors ? () => countPosterPrint(club.id, 'checkin_posters', eventId) : undefined}
      controls={
        <div style={{ marginTop: '0.75rem' }}>
          <GraphicSectionControls
            config={sectionConfig}
            onChange={setSectionConfig}
            onReset={resetSectionConfig}
            sponsors={graphicSponsors}
            clubColors={{ primary: club.primary_color, secondary: (club as { secondary_color?: string | null }).secondary_color, accent: (club as { accent_color?: string | null }).accent_color }}
            collapsible
            defaultOpen={false}
            defaultTab="bottom"
          />
          {sponsors !== null && !sponsors.length && (
            <p style={{ margin: '0.5rem 0 0', fontSize: '0.8rem', color: '#64748B' }}>
              No sponsors on this poster yet. Tick &quot;Check-in posters&quot; on a package in Sponsors, Packages.
            </p>
          )}
        </div>
      }
    >
      {disabledNotice && (
        <p className="no-print" role="status" style={{ background: '#FEF3C7', color: '#92400E', borderRadius: 10, padding: '0.6rem 0.8rem', fontSize: '0.85rem', marginBottom: '1rem' }}>
          {disabledNotice}
        </p>
      )}

      {/* 1. Top Section (Header) */}
      <PosterHeader
        clubName={club.name}
        clubLogoUrl={club.logo_url}
        accent={posterAccent}
        tag="Check In Here"
        title={title}
        subtitle={details}
        mainSponsors={mainSponsors}
        config={sectionConfig.header}
      />

      {/* 2. Content Section (Gate QR) */}
      <div style={{ display: 'inline-block', padding: '1rem', border: '3px solid #0F172A', borderRadius: '16px', marginBottom: '1.5rem' }}>
        {qrValue ? (
          <QRCodeSVG value={qrValue} size={250} level="H" includeMargin={false} />
        ) : (
          <div style={{ width: 250, height: 250, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#475569' }}>
            Generating check-in code...
          </div>
        )}
      </div>

      <div style={{ background: '#F1F5F9', borderRadius: '12px', padding: '0.9rem 1rem', marginBottom: '1.25rem' }}>
        <div style={{ fontWeight: 800, fontSize: '1.05rem', color: '#0F172A', marginBottom: '0.2rem' }}>SCAN WITH MOBILE CAMERA</div>
        <div style={{ fontSize: '0.85rem', color: '#64748B' }}>
          {eventId ? 'Check in with your Member Pass or as a guest at the door.' : 'Validate your Member Pass or check in as a Guest Supporter at the gate.'}
        </div>
      </div>

      {/* 3. Bottom Section (Tiered Sponsors + itsfootball.club branding) */}
      <PosterFooter
        sponsors={footerSponsors}
        accent={posterAccent}
        config={sectionConfig.footer}
      />
    </PrintablePoster>
  );
}
