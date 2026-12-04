'use client';

import React from 'react';
import type {
  BrandStyleOption,
  FooterSectionConfig,
  FooterSponsorStyle,
  FooterSurfaceOption,
  GraphicSponsor,
  LogoFitOption,
  LogoSizeOption,
  QrPositionOption,
  SponsorDensityOption,
  SponsorLogoBlendStyle,
  SponsorTierLevel,
  TierCurveOption,
} from '@/lib/graphics';
import { SponsorPicker } from './SponsorPicker';

interface FooterControlsProps {
  value: FooterSectionConfig;
  onChange: (next: FooterSectionConfig) => void;
  sponsors?: GraphicSponsor[];
  supportsQr?: boolean;
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
      <span style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
        {label}
      </span>
      <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
        {options.map(o => {
          const active = value === o.id;
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(o.id)}
              style={{
                flex: '1 1 auto',
                padding: '0.36rem 0.52rem',
                borderRadius: 8,
                fontSize: '0.75rem',
                fontWeight: 700,
                cursor: 'pointer',
                border: `1px solid ${active ? 'var(--club-primary, var(--c-green, #10B981))' : 'var(--border-subtle, rgba(15, 23, 42, 0.14))'}`,
                background: active ? 'var(--club-primary, var(--c-green, #10B981))' : 'var(--bg-surface, transparent)',
                color: active ? 'var(--text-on-primary, #FFFFFF)' : 'var(--text-secondary)',
              }}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Fit / Fill + zoom for logos in their boxes (Fit is the default: the whole logo shows) */
export function LogoFitControls({
  fit,
  zoom,
  onFit,
  onZoom,
  label = 'Logo in box',
}: {
  fit: LogoFitOption;
  zoom: number;
  onFit: (v: LogoFitOption) => void;
  onZoom: (v: number) => void;
  label?: string;
}) {
  const pct = Math.round((zoom || 1) * 100);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.5rem', alignItems: 'start' }}>
      <Segmented<LogoFitOption>
        label={label}
        value={fit}
        options={[
          { id: 'fit', label: 'Fit' },
          { id: 'fill', label: 'Fill' },
        ]}
        onChange={onFit}
      />
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
            Zoom
          </span>
          <span style={{ fontSize: '0.74rem', fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: 'var(--text-primary)' }}>
            {pct}%
          </span>
        </div>
        <input
          type="range"
          min={100}
          max={160}
          step={5}
          value={pct}
          onChange={e => onZoom(Number(e.target.value) / 100)}
          aria-label={`${label} zoom`}
          style={{ width: '100%', accentColor: 'var(--club-primary, var(--c-green, #10B981))', cursor: 'pointer' }}
        />
      </div>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-primary)', cursor: 'pointer' }}>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} style={{ width: 15, height: 15, accentColor: 'var(--club-primary, var(--c-green, #10B981))' }} />
      <span>{label}</span>
    </label>
  );
}

export function FooterControls({ value, onChange, sponsors = [], supportsQr = false }: FooterControlsProps) {
  const patch = (p: Partial<FooterSectionConfig>) => onChange({ ...value, ...p });

  const toggleTier = (tier: SponsorTierLevel) => {
    patch({
      visibleTiers: {
        ...value.visibleTiers,
        [tier]: value.visibleTiers[tier] === false,
      },
    });
  };

  const toggleExcluded = (id: string) => {
    const exists = value.excludedSponsorIds.includes(id);
    patch({
      excludedSponsorIds: exists
        ? value.excludedSponsorIds.filter(x => x !== id)
        : [...value.excludedSponsorIds, id],
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <Toggle label="Show Bottom Section (Footer)" checked={value.enabled} onChange={enabled => patch({ enabled })} />
        {value.enabled && (
          <Toggle label="Top accent line" checked={value.showTopAccent} onChange={showTopAccent => patch({ showTopAccent })} />
        )}
      </div>

      {value.enabled && (
        <>
          {/* Tiered Sponsors */}
          {sponsors.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', paddingTop: '0.45rem', borderTop: '1px solid var(--border-subtle, rgba(148,163,184,0.18))' }}>
              <Toggle label={`Show sponsors (${sponsors.length})`} checked={value.showSponsors} onChange={showSponsors => patch({ showSponsors })} />
              {value.showSponsors && (
                <>
                  <input
                    type="text"
                    className="form-input"
                    value={value.sponsorsHeading}
                    onChange={e => patch({ sponsorsHeading: e.target.value })}
                    placeholder="Sponsors heading (leave blank to hide)"
                    aria-label="Sponsors heading"
                    style={{ fontSize: '0.8rem', padding: '0.4rem 0.6rem' }}
                  />

                  <Segmented<FooterSponsorStyle>
                    label="Sponsor card style"
                    value={value.sponsorStyle}
                    options={[
                      { id: 'logo-and-name', label: 'Logo + Name' },
                      { id: 'logo-tile', label: 'Logo Tiles' },
                      { id: 'minimal', label: 'Minimal' },
                    ]}
                    onChange={sponsorStyle => patch({ sponsorStyle })}
                  />

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
                        Sponsors cover area
                      </span>
                      <span style={{ fontSize: '0.74rem', fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: 'var(--text-primary)' }}>
                        {Math.round(value.sponsorsCoverPct ?? 24)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={55}
                      step={1}
                      value={value.sponsorsCoverPct ?? 24}
                      onChange={e => patch({ sponsorsCoverPct: Number(e.target.value) })}
                      aria-label="Sponsors section cover percentage"
                      style={{ width: '100%', accentColor: 'var(--club-primary, var(--c-green, #10B981))', cursor: 'pointer' }}
                    />
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.66rem', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                      <span>10%</span>
                      <span>24% default</span>
                      <span>55%</span>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.5rem' }}>
                    <Segmented<TierCurveOption>
                      label="Tier sizing"
                      value={value.tierCurve}
                      options={[
                        { id: 'tiered-auto', label: 'Tiered' },
                        { id: 'tiered-strong', label: 'Strong' },
                        { id: 'uniform', label: 'Equal' },
                      ]}
                      onChange={tierCurve => patch({ tierCurve })}
                    />
                    <Segmented<SponsorDensityOption>
                      label="Scale"
                      value={value.sponsorDensity}
                      options={[
                        { id: 'compact', label: 'S' },
                        { id: 'standard', label: 'M' },
                        { id: 'prominent', label: 'L' },
                      ]}
                      onChange={sponsorDensity => patch({ sponsorDensity })}
                    />
                  </div>

                  <LogoFitControls
                    fit={value.logoFit ?? 'fit'}
                    zoom={value.logoZoom ?? 1}
                    onFit={logoFit => patch({ logoFit })}
                    onZoom={logoZoom => patch({ logoZoom })}
                  />

                  <div style={{ display: 'flex', gap: '0.85rem', flexWrap: 'wrap' }}>
                    <Toggle label="Sponsor name (with logo)" checked={value.showSponsorName} onChange={showSponsorName => patch({ showSponsorName })} />
                    <Toggle label="Tier labels" checked={value.showTierLabels} onChange={showTierLabels => patch({ showTierLabels })} />
                    <Toggle label="Tier rails" checked={value.showTierRails} onChange={showTierRails => patch({ showTierRails })} />
                    <Toggle label="Skip main sponsor" checked={value.excludeMainSponsors} onChange={excludeMainSponsors => patch({ excludeMainSponsors })} />
                  </div>

                  {/* Logo background removal & blending */}
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem',
                      padding: '0.55rem 0.65rem',
                      borderRadius: 10,
                      background: 'var(--bg-pitch, rgba(15, 23, 42, 0.04))',
                      border: '1px solid var(--border-subtle, rgba(148, 163, 184, 0.18))',
                    }}
                  >
                    <div style={{ display: 'flex', gap: '0.85rem', flexWrap: 'wrap' }}>
                      <Toggle
                        label="Remove logo background"
                        checked={Boolean(value.removeLogoBg)}
                        onChange={removeLogoBg => patch({ removeLogoBg })}
                      />
                      <Toggle
                        label="Blend sponsor logos"
                        checked={Boolean(value.blendSponsorLogos)}
                        onChange={blendSponsorLogos => patch({ blendSponsorLogos })}
                      />
                    </div>

                    {value.removeLogoBg && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
                            Background removal sensitivity
                          </span>
                          <span style={{ fontSize: '0.74rem', fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: 'var(--text-primary)' }}>
                            {Math.round(value.logoBgTolerance ?? 34)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={10}
                          max={75}
                          step={1}
                          value={value.logoBgTolerance ?? 34}
                          onChange={e => patch({ logoBgTolerance: Number(e.target.value) })}
                          aria-label="Sponsor logo background removal sensitivity"
                          style={{ width: '100%', accentColor: 'var(--club-primary, var(--c-green, #10B981))', cursor: 'pointer' }}
                        />
                        <Toggle
                          label="Also remove enclosed background (inside O, A, P)"
                          checked={value.logoBgRemoveInterior !== false}
                          onChange={logoBgRemoveInterior => patch({ logoBgRemoveInterior })}
                        />
                      </div>
                    )}

                    {value.blendSponsorLogos && (
                      <Segmented<SponsorLogoBlendStyle>
                        label="Logo blend style"
                        value={value.sponsorLogoBlendStyle ?? 'soft-glass'}
                        options={[
                          { id: 'soft-glass', label: 'Soft Glass' },
                          { id: 'seamless', label: 'Seamless' },
                          { id: 'monochrome', label: 'Monochrome' },
                        ]}
                        onChange={sponsorLogoBlendStyle => patch({ sponsorLogoBlendStyle })}
                      />
                    )}
                  </div>

                  <SponsorPicker
                    sponsors={sponsors}
                    mode="filter-tiers-and-exclude"
                    visibleTiers={value.visibleTiers}
                    onToggleTier={toggleTier}
                    excludedIds={value.excludedSponsorIds}
                    onToggleExcluded={toggleExcluded}
                  />
                </>
              )}
            </div>
          )}

          {/* QR Code (when applicable) */}
          {supportsQr && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingTop: '0.45rem', borderTop: '1px solid var(--border-subtle, rgba(148,163,184,0.18))' }}>
              <Toggle label="Show QR code" checked={value.showQr} onChange={showQr => patch({ showQr })} />
              {value.showQr && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '0.5rem' }}>
                    <Segmented<LogoSizeOption>
                      label="QR size"
                      value={value.qrSize}
                      options={[{ id: 'sm', label: 'S' }, { id: 'md', label: 'M' }, { id: 'lg', label: 'L' }]}
                      onChange={qrSize => patch({ qrSize })}
                    />
                    <Segmented<QrPositionOption>
                      label="QR dock"
                      value={value.qrPosition}
                      options={[{ id: 'right', label: 'Right' }, { id: 'left', label: 'Left' }]}
                      onChange={qrPosition => patch({ qrPosition })}
                    />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '0.45rem' }}>
                    <input
                      type="text"
                      className="form-input"
                      value={value.qrCtaLine1}
                      onChange={e => patch({ qrCtaLine1: e.target.value })}
                      placeholder="QR label line 1"
                      aria-label="QR label line 1"
                      style={{ fontSize: '0.8rem', padding: '0.4rem 0.6rem' }}
                    />
                    <input
                      type="text"
                      className="form-input"
                      value={value.qrCtaLine2}
                      onChange={e => patch({ qrCtaLine2: e.target.value })}
                      placeholder="QR label line 2"
                      aria-label="QR label line 2"
                      style={{ fontSize: '0.8rem', padding: '0.4rem 0.6rem' }}
                    />
                  </div>
                </>
              )}
            </div>
          )}

          {/* itsfootball.club Branding & Surface */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingTop: '0.45rem', borderTop: '1px solid var(--border-subtle, rgba(148,163,184,0.18))' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.5rem' }}>
              <Segmented<BrandStyleOption>
                label="itsfootball.club brand"
                value={value.brandStyle}
                options={[
                  { id: 'wordmark', label: 'Wordmark' },
                  { id: 'icon-and-link', label: 'Icon+Link' },
                  { id: 'compact', label: 'Compact' },
                ]}
                onChange={brandStyle => patch({ brandStyle })}
              />
              <Segmented<FooterSurfaceOption>
                label="Footer surface"
                value={value.surface}
                options={[
                  { id: 'solid-bar', label: 'Solid' },
                  { id: 'glass-bar', label: 'Glass' },
                  { id: 'transparent', label: 'Clean' },
                ]}
                onChange={surface => patch({ surface })}
              />
            </div>
            <Toggle label="Show club website link" checked={value.showClubLink} onChange={showClubLink => patch({ showClubLink })} />
          </div>
        </>
      )}
    </div>
  );
}
