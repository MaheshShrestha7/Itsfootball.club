'use client';

import React from 'react';
import type {
  GraphicSponsor,
  HeaderAlignOption,
  HeaderSectionConfig,
  HeaderSurfaceOption,
  LogoFrameOption,
  LogoSizeOption,
  MainSponsorMode,
  MainSponsorStyle,
} from '@/lib/graphics';
import { LogoFitControls } from './FooterControls';
import { SponsorPicker } from './SponsorPicker';

interface HeaderControlsProps {
  value: HeaderSectionConfig;
  onChange: (next: HeaderSectionConfig) => void;
  sponsors?: GraphicSponsor[];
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

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-primary)', cursor: 'pointer' }}>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} style={{ width: 15, height: 15, accentColor: 'var(--club-primary, var(--c-green, #10B981))' }} />
      <span>{label}</span>
    </label>
  );
}

export function HeaderControls({ value, onChange, sponsors = [] }: HeaderControlsProps) {
  const patch = (p: Partial<HeaderSectionConfig>) => onChange({ ...value, ...p });

  const toggleCustomMain = (id: string) => {
    const exists = value.mainSponsorIds.includes(id);
    const next = exists
      ? value.mainSponsorIds.filter(x => x !== id)
      : [...value.mainSponsorIds, id].slice(0, 3);
    patch({ mainSponsorIds: next });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <Toggle label="Show Top Section (Header)" checked={value.enabled} onChange={enabled => patch({ enabled })} />
        {value.enabled && (
          <Toggle label="Hairline divider" checked={value.showDivider} onChange={showDivider => patch({ showDivider })} />
        )}
      </div>

      {value.enabled && (
        <>
          {/* Club identity */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingTop: '0.4rem', borderTop: '1px solid var(--border-subtle, rgba(148,163,184,0.18))' }}>
            <div style={{ display: 'flex', gap: '0.9rem', flexWrap: 'wrap' }}>
              <Toggle label="Club logo" checked={value.showLogo} onChange={showLogo => patch({ showLogo })} />
              <Toggle label="Club name" checked={value.showClubName} onChange={showClubName => patch({ showClubName })} />
            </div>

            {value.showLogo && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '0.5rem' }}>
                <Segmented<LogoSizeOption>
                  label="Logo size"
                  value={value.logoSize}
                  options={[{ id: 'sm', label: 'S' }, { id: 'md', label: 'M' }, { id: 'lg', label: 'L' }]}
                  onChange={logoSize => patch({ logoSize })}
                />
                <Segmented<LogoFrameOption>
                  label="Logo frame"
                  value={value.logoFrame}
                  options={[{ id: 'orb', label: 'Orb' }, { id: 'tile', label: 'Tile' }, { id: 'clean', label: 'Clean' }]}
                  onChange={logoFrame => patch({ logoFrame })}
                />
              </div>
            )}

            {value.showClubName && (
              <input
                type="text"
                className="form-input"
                value={value.clubNameOverride}
                onChange={e => patch({ clubNameOverride: e.target.value })}
                placeholder="Club name override (optional)"
                aria-label="Club name override"
                style={{ fontSize: '0.8rem', padding: '0.4rem 0.6rem' }}
              />
            )}
          </div>

          {/* Title & Tag */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingTop: '0.4rem', borderTop: '1px solid var(--border-subtle, rgba(148,163,184,0.18))' }}>
            <div style={{ display: 'flex', gap: '0.9rem', flexWrap: 'wrap' }}>
              <Toggle label="Title" checked={value.showTitle} onChange={showTitle => patch({ showTitle })} />
              <Toggle label="Subtitle / meta" checked={value.showSubtitle} onChange={showSubtitle => patch({ showSubtitle })} />
              <Toggle label="Stage tag" checked={value.showTag} onChange={showTag => patch({ showTag })} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '0.45rem' }}>
              {value.showTitle && (
                <input
                  type="text"
                  className="form-input"
                  value={value.titleOverride}
                  onChange={e => patch({ titleOverride: e.target.value })}
                  placeholder="Custom title (optional)"
                  aria-label="Custom title"
                  style={{ fontSize: '0.8rem', padding: '0.4rem 0.6rem' }}
                />
              )}
              {value.showTag && (
                <input
                  type="text"
                  className="form-input"
                  value={value.tagOverride}
                  onChange={e => patch({ tagOverride: e.target.value })}
                  placeholder="Custom tag (optional)"
                  aria-label="Custom tag"
                  style={{ fontSize: '0.8rem', padding: '0.4rem 0.6rem' }}
                />
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '0.5rem' }}>
              <Segmented<HeaderAlignOption>
                label="Alignment"
                value={value.align}
                options={[{ id: 'left', label: 'Left' }, { id: 'center', label: 'Center' }]}
                onChange={align => patch({ align })}
              />
              <Segmented<HeaderSurfaceOption>
                label="Header surface"
                value={value.surface}
                options={[{ id: 'transparent', label: 'Clean' }, { id: 'glass', label: 'Glass' }, { id: 'tinted-band', label: 'Band' }]}
                onChange={surface => patch({ surface })}
              />
            </div>
          </div>

          {/* Main Sponsor(s) */}
          {sponsors.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingTop: '0.4rem', borderTop: '1px solid var(--border-subtle, rgba(148,163,184,0.18))' }}>
              <Toggle label="Main sponsor lockup in header" checked={value.showMainSponsor} onChange={showMainSponsor => patch({ showMainSponsor })} />
              {value.showMainSponsor && (
                <>
                  <Segmented<MainSponsorMode>
                    label="Selection"
                    value={value.mainSponsorMode}
                    options={[
                      { id: 'auto', label: 'Auto' },
                      { id: 'title-only', label: 'Title only' },
                      { id: 'custom', label: 'Pick' },
                      { id: 'none', label: 'None' },
                    ]}
                    onChange={mainSponsorMode => patch({ mainSponsorMode })}
                  />
                  {value.mainSponsorMode === 'custom' && (
                    <SponsorPicker
                      sponsors={sponsors}
                      mode="include-only"
                      selectedIds={value.mainSponsorIds}
                      onToggleSelected={toggleCustomMain}
                    />
                  )}
                  {value.mainSponsorMode !== 'none' && (
                    <>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
                            Main sponsor cover area
                          </span>
                          <span style={{ fontSize: '0.74rem', fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: 'var(--text-primary)' }}>
                            {(value.mainSponsorCoverPct ?? 5).toFixed(1)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={2}
                          max={10}
                          step={0.5}
                          value={value.mainSponsorCoverPct ?? 5}
                          onChange={e => patch({ mainSponsorCoverPct: Number(e.target.value) })}
                          aria-label="Main sponsor cover percentage"
                          style={{ width: '100%', accentColor: 'var(--club-primary, var(--c-green, #10B981))', cursor: 'pointer' }}
                        />
                      </div>

                      <Segmented<MainSponsorStyle>
                        label="Lockup style"
                        value={value.mainSponsorStyle}
                        options={[
                          { id: 'presents', label: 'Presents' },
                          { id: 'logo-and-name', label: 'Logo+Name' },
                          { id: 'logo-only', label: 'Logo only' },
                        ]}
                        onChange={mainSponsorStyle => patch({ mainSponsorStyle })}
                      />

                      <LogoFitControls
                        fit={value.mainLogoFit ?? 'fit'}
                        zoom={value.mainLogoZoom ?? 1}
                        onFit={mainLogoFit => patch({ mainLogoFit })}
                        onZoom={mainLogoZoom => patch({ mainLogoZoom })}
                      />
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
