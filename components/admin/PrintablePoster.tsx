'use client';

import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import { BrandWordmarkSmall } from '@/components/BrandLogo';
import {
  SPONSOR_TIER_ORDER,
  TIER_SPECS,
  effectiveTierOf,
  type FooterSectionConfig,
  type GraphicSponsor,
  type HeaderSectionConfig,
} from '@/lib/graphics';
import { useDialog } from '@/lib/use-escape-to-close';

export type PosterPaper = 'A5' | 'A4' | 'A3';
const PAPERS: [PosterPaper, string][] = [['A5', 'Table card'], ['A4', 'Home printer'], ['A3', 'Gate or fence']];

/**
 * A white poster in a popup, with a paper size choice and Print. Printing shows only the poster,
 * scaled by `zoom` to fill the page inside 12mm margins (the popup is a direct child of body, so
 * everything else can be hidden). `children` is the poster; `controls` sit under the paper size.
 */
export default function PrintablePoster({ accent, zoom, onClose, onPrint, controls, children }: {
  accent: string;
  /** Called on each Print press (counted for the sponsors on the poster) */
  onPrint?: () => void;
  /** How much to enlarge the on-screen poster (540px wide) on each paper size */
  zoom: Record<PosterPaper, number>;
  onClose: () => void;
  controls?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [paper, setPaper] = useState<PosterPaper>('A4');
  const dialogRef = useDialog<HTMLDivElement>(true, onClose);
  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Poster"
      className="printable-poster-overlay"
      style={{
        position: 'fixed', inset: 0, overflowY: 'auto', overscrollBehavior: 'contain', background: 'rgba(0, 0, 0, 0.9)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 'clamp(0.75rem, 3vw, 1.5rem)',
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <style>{`
        @media print {
          @page { size: ${paper} portrait; margin: 12mm; }
          :root { color-scheme: light !important; }
          html, body { background: #fff !important; }
          body::before, body::after { display: none !important; }
          body > :not(.printable-poster-overlay) { display: none !important; }
          .printable-poster-overlay { position: static !important; background: none !important; padding: 0 !important; display: block !important; overflow: visible !important; }
          .printable-poster-overlay .no-print { display: none !important; }
          .printable-poster { box-shadow: none !important; border-radius: 0 !important; margin: 0 auto !important; zoom: ${zoom[paper]}; break-inside: avoid; }
        }
      `}</style>
      <div
        className="printable-poster"
        style={{
          margin: 'auto', background: '#FFFFFF', color: '#0F172A', padding: 'clamp(1.1rem, 4vw, 2.5rem)', borderRadius: '16px', maxWidth: '560px',
          width: '100%', textAlign: 'center', boxShadow: '0 20px 60px rgba(0,0,0,0.6)', boxSizing: 'border-box',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '0.75rem' }} className="no-print">
          <button type="button" onClick={onClose} aria-label="Close" style={{ background: 'transparent', border: 'none', color: '#64748B', cursor: 'pointer' }}>
            <X size={24} />
          </button>
        </div>

        {children}

        <div className="no-print" style={{ marginBottom: '1.25rem', textAlign: 'left' }}>
          <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#0F172A', marginBottom: '0.4rem' }}>Paper size</div>
          <div role="group" aria-label="Paper size" style={{ display: 'flex', gap: '0.4rem' }}>
            {PAPERS.map(([size, hint]) => (
              <button key={size} type="button" aria-pressed={paper === size} onClick={() => setPaper(size)}
                style={{ flex: 1, padding: '0.5rem 0.25rem', borderRadius: 10, cursor: 'pointer', fontWeight: 800, fontSize: '0.9rem',
                  border: `2px solid ${paper === size ? accent : '#E2E8F0'}`, background: paper === size ? '#F1F5F9' : '#fff', color: '#0F172A' }}>
                {size}
                <span style={{ display: 'block', fontSize: '0.7rem', fontWeight: 600, color: '#64748B' }}>{hint}</span>
              </button>
            ))}
          </div>
          {controls}
        </div>

        <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', justifyContent: 'center' }}>
          <button type="button" onClick={() => { onPrint?.(); window.print(); }} className="btn btn-primary" style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Printer size={16} />
            <span>Print Poster</span>
          </button>
          <button type="button" onClick={onClose} className="btn btn-secondary">Close</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/** Modular Section 1 (Top / Header) for printable posters: club logo, club name, tag, title, main sponsor(s). */
export function PosterHeader({
  clubName,
  clubLogoUrl,
  accent,
  tag,
  title,
  subtitle,
  mainSponsors = [],
  config,
}: {
  clubName: string;
  clubLogoUrl?: string | null;
  accent: string;
  tag?: string;
  title: string;
  subtitle?: string;
  mainSponsors?: GraphicSponsor[];
  config: HeaderSectionConfig;
}) {
  if (!config.enabled) return null;
  const logoH = config.logoSize === 'sm' ? 44 : config.logoSize === 'lg' ? 76 : 60;
  const shownClub = config.clubNameOverride.trim() || clubName;
  const shownTitle = config.titleOverride.trim() || title;
  const shownTag = config.tagOverride.trim() || tag;
  const isLeft = config.align === 'left';

  return (
    <header
      style={{
        textAlign: isLeft ? 'left' : 'center',
        padding: config.surface === 'tinted-band' ? '1.25rem' : config.surface === 'glass' ? '1rem' : '0 0 1.1rem',
        borderRadius: config.surface !== 'transparent' ? 12 : 0,
        background: config.surface === 'tinted-band' ? accent : config.surface === 'glass' ? '#F8FAFC' : 'transparent',
        color: config.surface === 'tinted-band' ? '#FFFFFF' : '#0F172A',
        borderBottom: config.showDivider && config.surface === 'transparent' ? '1.5px solid #E2E8F0' : 'none',
        marginBottom: '1.35rem',
      }}
    >
      {config.showLogo && clubLogoUrl && (
        <div style={{ marginBottom: '0.55rem', display: 'flex', justifyContent: isLeft ? 'flex-start' : 'center' }}>
          <img
            src={clubLogoUrl}
            alt=""
            style={{
              height: logoH,
              maxWidth: logoH * 2.2,
              objectFit: 'contain',
              padding: config.logoFrame !== 'clean' ? 6 : 0,
              borderRadius: config.logoFrame === 'orb' ? '50%' : config.logoFrame === 'tile' ? 10 : 0,
              background: config.logoFrame !== 'clean' ? '#FFFFFF' : 'transparent',
              border: config.logoFrame !== 'clean' ? '1px solid #E2E8F0' : 'none',
            }}
          />
        </div>
      )}

      {(config.showClubName || (config.showTag && shownTag)) && (
        <div
          style={{
            textTransform: 'uppercase',
            fontWeight: 900,
            color: config.surface === 'tinted-band' ? 'rgba(255,255,255,0.9)' : accent,
            letterSpacing: '0.1em',
            fontSize: '0.82rem',
            marginBottom: '0.25rem',
          }}
        >
          {[config.showClubName ? shownClub : '', config.showTag && shownTag ? shownTag : ''].filter(Boolean).join(' • ')}
        </div>
      )}

      {config.showMainSponsor && mainSponsors.length > 0 && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: isLeft ? 'flex-start' : 'center',
            gap: '0.5rem',
            margin: '0.5rem 0',
          }}
        >
          {mainSponsors.map(sp => (
            <PrintSponsorTile
              key={sp.id}
              name={sp.name}
              logoUrl={sp.logoUrl}
              height={config.mainSponsorScale === 'lg' ? 54 : config.mainSponsorScale === 'sm' ? 36 : 44}
              showName={config.mainSponsorStyle !== 'logo-only'}
            />
          ))}
          {config.mainSponsorStyle === 'presents' && (
            <span style={{ fontSize: '0.68rem', fontWeight: 800, letterSpacing: '0.16em', opacity: 0.8, width: '100%' }}>
              {mainSponsors.length > 1 ? 'PRESENT' : 'PRESENTS'}
            </span>
          )}
        </div>
      )}

      {config.showTitle && (
        <h1 style={{ fontSize: '1.8rem', fontWeight: 900, lineHeight: 1.16, margin: '0.25rem 0 0.4rem' }}>{shownTitle}</h1>
      )}
      {config.showSubtitle && subtitle && (
        <p style={{ color: config.surface === 'tinted-band' ? 'rgba(255,255,255,0.86)' : '#475569', fontSize: '0.95rem', fontWeight: 600, margin: 0 }}>
          {subtitle}
        </p>
      )}
    </header>
  );
}

/** Modular Section 3 (Bottom / Footer) for printable posters: tiered sponsors + optional QR + itsfootball.club mark. */
export function PosterFooter({
  sponsors = [],
  accent,
  clubLink,
  qrSlot,
  config,
}: {
  sponsors?: GraphicSponsor[];
  accent: string;
  clubLink?: string;
  qrSlot?: React.ReactNode;
  config: FooterSectionConfig;
}) {
  if (!config.enabled) return null;

  const grouped = SPONSOR_TIER_ORDER.map(tier => ({
    tier,
    items: sponsors.filter(s => effectiveTierOf(s) === tier),
  })).filter(g => g.items.length > 0);

  const density = config.sponsorDensity === 'compact' ? 0.82 : config.sponsorDensity === 'prominent' ? 1.18 : 1;

  return (
    <footer
      style={{
        marginTop: '1.25rem',
        padding: config.surface !== 'transparent' ? '1rem' : '0.9rem 0 0',
        borderRadius: config.surface !== 'transparent' ? 12 : 0,
        background: config.surface === 'solid-bar' ? '#F8FAFC' : config.surface === 'glass-bar' ? '#F1F5F9' : 'transparent',
        borderTop: config.showTopAccent ? `3px solid ${accent}` : '1px solid #E2E8F0',
      }}
    >
      {config.showSponsors && grouped.length > 0 && (
        <div style={{ marginBottom: qrSlot ? '0.9rem' : '0.8rem' }}>
          {config.sponsorsHeading.trim() && (
            <div style={{ fontSize: '0.68rem', fontWeight: 800, letterSpacing: '0.16em', color: '#64748B', marginBottom: '0.55rem' }}>
              {config.sponsorsHeading.trim().toUpperCase()}
            </div>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: '0.5rem' }}>
            {grouped.flatMap(({ tier, items }) => {
              const spec = TIER_SPECS[tier];
              const coverPct = Math.max(10, Math.min(55, config.sponsorsCoverPct ?? 24));
              const coverScale = Math.pow(coverPct / 24, 0.55);
              const scale = spec.scale[config.tierCurve] * density * coverScale;
              const h = Math.max(36, Math.round(78 * scale));
              return items.map(sp => (
                <PrintSponsorTile
                  key={sp.id}
                  name={sp.name}
                  logoUrl={sp.logoUrl}
                  height={h}
                  width={Math.round(h * 1.75)}
                  railColor={config.showTierRails ? (tier === 'silver' ? '#64748B' : spec.rail) : undefined}
                  tierLabel={config.showTierLabels ? spec.titleLabel : undefined}
                  showName={config.showSponsorName && config.sponsorStyle !== 'logo-tile'}
                  minimal={config.sponsorStyle === 'minimal'}
                />
              ));
            })}
          </div>
        </div>
      )}

      {config.showQr && qrSlot && <div style={{ marginBottom: '0.85rem' }}>{qrSlot}</div>}

      {/* Signature itsfootball.club branding bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: config.showClubLink && clubLink ? 'space-between' : 'center',
          gap: '0.75rem',
          paddingTop: '0.65rem',
          borderTop: '1px solid #E2E8F0',
          color: '#0F172A',
        }}
      >
        {config.showClubLink && clubLink && (
          <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#64748B' }}>{clubLink}</span>
        )}
        <div style={{ ['--text-primary' as string]: '#0F172A', ['--text-secondary' as string]: '#64748B', ['--c-green' as string]: '#047857' }}>
          <BrandWordmarkSmall height={config.brandStyle === 'compact' ? 14 : 18} />
        </div>
      </div>
    </footer>
  );
}

/** A sponsor's logo on a white print tile (subtle tier label above, logo on top, optional name centered underneath) */
export function PrintSponsorTile({
  name,
  logoUrl,
  height = 56,
  width,
  railColor,
  tierLabel,
  showName = false,
  minimal = false,
}: {
  name: string;
  logoUrl?: string | null;
  height?: number;
  width?: number;
  railColor?: string;
  tierLabel?: string;
  showName?: boolean;
  minimal?: boolean;
}) {
  const fontSize = Math.max(10, Math.round(height / 4.8));
  return (
    <div
      style={{
        height,
        minWidth: width ?? 96,
        maxWidth: width ? width * 1.4 : 165,
        padding: minimal ? '0.15rem 0.4rem' : '0.22rem 0.45rem',
        background: minimal ? 'transparent' : '#FFFFFF',
        border: minimal ? 'none' : '1px solid #E2E8F0',
        borderTop: !minimal && railColor ? `3px solid ${railColor}` : minimal ? 'none' : '1px solid #E2E8F0',
        borderRadius: 8,
        display: 'inline-flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '0.12rem',
        boxSizing: 'border-box',
      }}
    >
      {tierLabel && (
        <span style={{ fontSize: Math.max(8, Math.round(fontSize * 0.7)), fontWeight: 700, letterSpacing: '0.03em', color: '#64748B', lineHeight: 1.05, flexShrink: 0 }}>
          {tierLabel}
        </span>
      )}
      {logoUrl ? (
        <>
          <div
            style={{
              flex: 1,
              minHeight: 0,
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <img
              src={logoUrl}
              alt={name}
              style={{
                maxHeight: '100%',
                maxWidth: '100%',
                objectFit: 'contain',
              }}
            />
          </div>
          {showName && (
            <span style={{ fontWeight: 700, fontSize: Math.max(8, Math.round(fontSize * 0.65)), color: '#334155', lineHeight: 1.08, textAlign: 'center', wordBreak: 'break-word', maxWidth: '100%', flexShrink: 0 }}>
              {name}
            </span>
          )}
        </>
      ) : (
        <span style={{ fontWeight: 900, fontSize, color: '#0F172A' }}>{name}</span>
      )}
    </div>
  );
}
