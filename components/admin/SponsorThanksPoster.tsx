'use client';

import React, { useMemo } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { countPosterPrint, useGroundSponsors } from '@/components/GroundSponsors';
import { posterQrLink } from '@/lib/sponsors';
import { tagLink } from '@/lib/visit-source';
import { SITE_URL } from '@/lib/seo';
import { shareLink } from '@/lib/share-card';
import { normalizeTier, resolveMainAndFooterSponsors, type GraphicSponsor } from '@/lib/graphics';
import { GraphicSectionControls, useGraphicSectionConfig } from '@/components/graphics';
import type { Club } from '@/lib/supabase/types';
import type { GroundSponsor } from '@/lib/sponsor-ground-server';
import PrintablePoster, { PosterFooter, PosterHeader, PrintSponsorTile } from './PrintablePoster';

const ZOOM = { A5: 0.82, A4: 1.18, A3: 1.7 };
// Logo tiles get smaller down the tiers, so the biggest sponsors stand out
const TILE: Record<string, { height: number; width: number }> = {
  platinum: { height: 104, width: 210 },
  gold: { height: 80, width: 160 },
  silver: { height: 64, width: 128 },
  bronze: { height: 52, width: 104 },
  grassroots: { height: 46, width: 92 },
};

/** "Thank you to our sponsors": modular 3-section printable poster for the clubhouse, canteen or noticeboard */
export default function SponsorThanksPoster({ club, onClose }: {
  club: Pick<Club, 'id' | 'name' | 'slug' | 'logo_url' | 'primary_color' | 'custom_domain'>;
  onClose: () => void;
}) {
  const sponsors = useGroundSponsors(club.id, 'thanks_poster');
  const accent = club.primary_color || '#10B981';
  const signupUrl = club.custom_domain ? `https://${club.custom_domain}/sponsor` : `${SITE_URL}/${club.slug}/sponsor`;

  const { config: sectionConfig, setConfig: setSectionConfig, resetConfig: resetSectionConfig } = useGraphicSectionConfig(
    `${club.id}:sponsor-thanks-poster`,
    {
      header: { align: 'center', showMainSponsor: false, surface: 'transparent', showDivider: false },
      footer: {
        showSponsors: false, // Full tiered sponsors showcase is the Content Section
        showQr: true,
        qrCtaLine1: 'Want your business here?',
        qrCtaLine2: `Scan to become a sponsor, or visit ${shareLink(club)}/sponsor`,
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

  const { main: mainSponsors } = useMemo(
    () => resolveMainAndFooterSponsors(graphicSponsors, sectionConfig),
    [graphicSponsors, sectionConfig],
  );

  // One row per tier, in the order the list comes in (biggest tier first)
  const rows: { tier: string; list: GroundSponsor[] }[] = [];
  for (const s of sponsors || []) {
    if (sectionConfig.footer.excludedSponsorIds.includes(s.id)) continue;
    const t = normalizeTier(s.tier);
    if (sectionConfig.footer.visibleTiers[t] === false) continue;
    const last = rows[rows.length - 1];
    if (last?.tier === s.tier) last.list.push(s);
    else rows.push({ tier: s.tier, list: [s] });
  }

  const posterAccent = sectionConfig.colors?.primary || sectionConfig.colors?.accent || accent;
  return (
    <PrintablePoster accent={posterAccent} zoom={ZOOM} onClose={onClose}
      onPrint={sponsors?.length ? () => countPosterPrint(club.id, 'thanks_poster') : undefined}
      controls={
        <div style={{ marginTop: '0.75rem' }}>
          <GraphicSectionControls
            config={sectionConfig}
            onChange={setSectionConfig}
            onReset={resetSectionConfig}
            sponsors={graphicSponsors}
            supportsQr
            clubColors={{ primary: club.primary_color, secondary: (club as { secondary_color?: string | null }).secondary_color, accent: (club as { accent_color?: string | null }).accent_color }}
            collapsible
            defaultOpen={false}
            defaultTab="top"
          />
          {sponsors !== null && !sponsors.length && (
            <p style={{ margin: '0.5rem 0 0', fontSize: '0.8rem', color: '#64748B' }}>
              No sponsors on this poster yet. Tick &quot;Sponsor thank-you poster&quot; on a package in Sponsors, Packages.
            </p>
          )}
        </div>
      }
    >
      {/* 1. Top Section (Header) */}
      <PosterHeader
        clubName={club.name}
        clubLogoUrl={club.logo_url}
        accent={posterAccent}
        title="Thank you to our sponsors"
        subtitle="Please support the local businesses who support our club."
        mainSponsors={mainSponsors}
        config={sectionConfig.header}
      />

      {/* 2. Content Section (Full Tiered Sponsor Showcase) */}
      {sponsors === null ? (
        <p style={{ color: '#64748B', marginBottom: '1.5rem' }}>Loading sponsors…</p>
      ) : (
        <div style={{ display: 'grid', gap: '0.9rem', marginBottom: '1.25rem' }}>
          {rows.map(row => (
            <div key={row.tier} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0.7rem' }}>
              {row.list.map(sp => (
                <PrintSponsorTile
                  key={sp.id}
                  name={sp.name}
                  logoUrl={sp.logo_url}
                  showName={sectionConfig.footer.showSponsorName}
                  {...(TILE[sp.tier] || TILE.grassroots)}
                />
              ))}
            </div>
          ))}
        </div>
      )}

      {/* 3. Bottom Section (Become a Sponsor QR + itsfootball.club branding) */}
      <PosterFooter
        accent={posterAccent}
        clubLink={shareLink(club)}
        config={sectionConfig.footer}
        qrSlot={
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', textAlign: 'left', background: '#F1F5F9', borderRadius: 12, padding: '0.85rem 1rem' }}>
            <div style={{ background: '#fff', padding: 6, borderRadius: 8, lineHeight: 0, flexShrink: 0 }}>
              <QRCodeSVG
                value={sponsors?.length ? posterQrLink(window.location.origin, club.id, 'thanks_poster') : tagLink(signupUrl, 'qr', 'poster', 'sponsor-thanks-poster')}
                size={sectionConfig.footer.qrSize === 'lg' ? 104 : sectionConfig.footer.qrSize === 'sm' ? 72 : 88}
                level="M"
              />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: '0.98rem', color: '#0F172A' }}>
                {sectionConfig.footer.qrCtaLine1 || 'Want your business here?'}
              </div>
              <div style={{ fontSize: '0.8rem', color: '#475569' }}>
                {sectionConfig.footer.qrCtaLine2 || `Scan to become a sponsor, or visit ${shareLink(club)}/sponsor`}
              </div>
            </div>
          </div>
        }
      />
    </PrintablePoster>
  );
}
