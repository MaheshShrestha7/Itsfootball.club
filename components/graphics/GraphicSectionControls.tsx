'use client';

import React, { useState } from 'react';
import { RotateCcw, SlidersHorizontal, LayoutTemplate, PanelTop, PanelBottom, Palette } from 'lucide-react';
import {
  resolveGraphicColors,
  resolveMainAndFooterSponsors,
  type ContentAlignOption,
  type ContentDensityOption,
  type GraphicSectionConfig,
  type GraphicSponsor,
} from '@/lib/graphics';
import { HeaderControls } from './HeaderControls';
import { FooterControls } from './FooterControls';

export type GraphicSectionTab = 'top' | 'content' | 'bottom';

export interface GraphicSectionControlsProps {
  config: GraphicSectionConfig;
  onChange: (next: GraphicSectionConfig) => void;
  onReset?: () => void;
  sponsors?: GraphicSponsor[];
  supportsQr?: boolean;
  /** Default club colors shown as the starting swatches for Primary, Secondary, and Accent */
  clubColors?: {
    primary?: string | null;
    secondary?: string | null;
    accent?: string | null;
  };
  /** Generator-specific controls rendered inside the Content (Body) tab */
  contentControls?: React.ReactNode;
  /** Which tab is open initially (default: 'content') */
  defaultTab?: GraphicSectionTab;
  /** Allow collapsing the whole studio panel for compact modals */
  collapsible?: boolean;
  defaultOpen?: boolean;
}

export function GraphicSectionControls({
  config,
  onChange,
  onReset,
  sponsors = [],
  supportsQr = false,
  clubColors,
  contentControls,
  defaultTab = 'content',
  collapsible = false,
  defaultOpen = true,
}: GraphicSectionControlsProps) {
  const [tab, setTab] = useState<GraphicSectionTab>(defaultTab);
  const [open, setOpen] = useState(defaultOpen);

  const { main, footer } = resolveMainAndFooterSponsors(sponsors, config);
  const resolvedColors = resolveGraphicColors(config.colors, clubColors ?? {});
  const hasCustomColors = Boolean(config.colors?.primary || config.colors?.secondary || config.colors?.accent);

  const updateColor = (key: 'primary' | 'secondary' | 'accent', val: string) => {
    onChange({
      ...config,
      colors: {
        primary: config.colors?.primary ?? '',
        secondary: config.colors?.secondary ?? '',
        accent: config.colors?.accent ?? '',
        [key]: val,
      },
    });
  };

  const resetColors = () => {
    onChange({
      ...config,
      colors: { primary: '', secondary: '', accent: '' },
    });
  };

  const topBadge = !config.header.enabled
    ? 'Off'
    : main.length
      ? `${main.length} main`
      : 'On';

  const bottomParts: string[] = [];
  if (!config.footer.enabled) {
    bottomParts.push('Off');
  } else {
    if (footer.length) bottomParts.push(`${footer.length} sp`);
    if (supportsQr && config.footer.showQr) bottomParts.push('QR');
    if (!bottomParts.length) bottomParts.push('Brand');
  }
  const bottomBadge = bottomParts.join(' · ');

  const tabs: { id: GraphicSectionTab; label: string; badge?: string; icon: React.ReactNode }[] = [
    { id: 'top', label: 'Top', badge: topBadge, icon: <PanelTop size={14} aria-hidden="true" /> },
    { id: 'content', label: 'Content', icon: <LayoutTemplate size={14} aria-hidden="true" /> },
    { id: 'bottom', label: 'Bottom', badge: bottomBadge, icon: <PanelBottom size={14} aria-hidden="true" /> },
  ];

  return (
    <div
      style={{
        border: '1px solid var(--border-medium, rgba(15, 23, 42, 0.14))',
        borderRadius: 12,
        background: 'var(--bg-surface-elevated, var(--bg-surface, #FFFFFF))',
        boxShadow: '0 1px 2px rgba(15, 23, 42, 0.05)',
        overflow: 'hidden',
      }}
    >
      {/* Panel header bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.6rem 0.8rem',
          borderBottom: open ? '1px solid var(--border-subtle, rgba(15, 23, 42, 0.1))' : 'none',
          gap: '0.5rem',
        }}
      >
        <button
          type="button"
          onClick={() => collapsible && setOpen(v => !v)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
            background: 'transparent',
            border: 'none',
            padding: 0,
            color: 'var(--text-primary)',
            fontWeight: 800,
            fontSize: '0.82rem',
            cursor: collapsible ? 'pointer' : 'default',
          }}
        >
          <SlidersHorizontal size={14} aria-hidden="true" style={{ color: 'var(--club-primary, var(--c-green, #10B981))' }} />
          <span>Graphic Sections</span>
          {collapsible && (
            <span style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
              ({open ? 'Hide' : 'Top · Content · Bottom'})
            </span>
          )}
        </button>

        {onReset && open && (
          <button
            type="button"
            onClick={onReset}
            title="Reset all 3 sections to defaults"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
              background: 'var(--bg-pitch, rgba(15, 23, 42, 0.05))',
              border: '1px solid var(--border-subtle, rgba(15, 23, 42, 0.1))',
              padding: '0.24rem 0.5rem',
              borderRadius: 7,
              color: 'var(--text-secondary)',
              fontSize: '0.72rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <RotateCcw size={12} aria-hidden="true" />
            Reset
          </button>
        )}
      </div>

      {open && (
        <>
          {/* Whole-Graphic Colors (Primary, Secondary, Accent — defaults to club colors) */}
          <div
            style={{
              padding: '0.6rem 0.75rem 0',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.35rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.32rem',
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.07em',
                  color: 'var(--text-secondary)',
                }}
              >
                <Palette size={12} aria-hidden="true" />
                <span>Graphic Colors</span>
              </span>
              {hasCustomColors && (
                <button
                  type="button"
                  onClick={resetColors}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--club-primary, var(--c-green, #10B981))',
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  Use club colors
                </button>
              )}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.35rem' }}>
              {(
                [
                  { key: 'primary', label: 'Primary', value: resolvedColors.primary },
                  { key: 'secondary', label: 'Secondary', value: resolvedColors.secondary },
                  { key: 'accent', label: 'Accent', value: resolvedColors.accent },
                ] as const
              ).map(c => (
                <label
                  key={c.key}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.32rem 0.45rem',
                    borderRadius: 8,
                    border: '1px solid var(--border-subtle, rgba(15, 23, 42, 0.12))',
                    background: 'var(--bg-surface, transparent)',
                    cursor: 'pointer',
                    minWidth: 0,
                  }}
                >
                  <input
                    type="color"
                    value={c.value}
                    onChange={e => updateColor(c.key, e.target.value)}
                    aria-label={`${c.label} graphic color`}
                    style={{
                      width: 22,
                      height: 22,
                      padding: 0,
                      border: 'none',
                      borderRadius: 5,
                      background: 'transparent',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  />
                  <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, lineHeight: 1.15 }}>
                    <span style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {c.label}
                    </span>
                    <span style={{ fontSize: '0.62rem', fontWeight: 600, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                      {c.value.toUpperCase()}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          {/* 3-Section Segmented Tabs */}
          <div style={{ padding: '0.6rem 0.75rem 0' }}>
            <div
              role="tablist"
              aria-label="Graphic section controls"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: '0.25rem',
                padding: '0.25rem',
                borderRadius: 10,
                background: 'var(--bg-pitch, rgba(15, 23, 42, 0.05))',
                border: '1px solid var(--border-subtle, rgba(15, 23, 42, 0.1))',
              }}
            >
              {tabs.map(t => {
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(t.id)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.12rem',
                      padding: '0.42rem 0.3rem',
                      borderRadius: 8,
                      border: `1px solid ${active ? 'var(--club-primary, var(--c-green, #10B981))' : 'transparent'}`,
                      background: active ? 'var(--club-primary, var(--c-green, #10B981))' : 'transparent',
                      color: active ? 'var(--text-on-primary, #FFFFFF)' : 'var(--text-secondary)',
                      boxShadow: active ? '0 1px 3px rgba(0, 0, 0, 0.14)' : 'none',
                      cursor: 'pointer',
                      minWidth: 0,
                      transition: 'background 0.15s ease, color 0.15s ease',
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.3rem',
                        fontSize: '0.78rem',
                        fontWeight: 800,
                        lineHeight: 1.15,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {t.icon}
                      <span>{t.label}</span>
                    </span>
                    <span
                      style={{
                        fontSize: '0.64rem',
                        fontWeight: 700,
                        lineHeight: 1.1,
                        opacity: active ? 0.9 : 0.72,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        maxWidth: '100%',
                      }}
                    >
                      {t.badge || 'Body'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Section Panel */}
          <div style={{ padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {tab === 'top' && (
              <HeaderControls
                value={config.header}
                onChange={header => onChange({ ...config, header })}
                sponsors={sponsors}
              />
            )}

            {tab === 'content' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {contentControls}

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
                    gap: '0.5rem',
                    paddingTop: contentControls ? '0.55rem' : 0,
                    borderTop: contentControls ? '1px solid var(--border-subtle, rgba(15, 23, 42, 0.1))' : 'none',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                    <span style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
                      Content spacing
                    </span>
                    <div style={{ display: 'flex', gap: '0.25rem' }}>
                      {(['compact', 'balanced', 'spacious'] as ContentDensityOption[]).map(d => {
                        const active = config.content.density === d;
                        return (
                          <button
                            key={d}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onChange({ ...config, content: { ...config.content, density: d } })}
                            style={{
                              flex: 1,
                              padding: '0.34rem 0.4rem',
                              borderRadius: 8,
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              border: `1px solid ${active ? 'var(--club-primary, var(--c-green, #10B981))' : 'var(--border-subtle, rgba(15, 23, 42, 0.14))'}`,
                              background: active ? 'var(--club-primary, var(--c-green, #10B981))' : 'var(--bg-surface, transparent)',
                              color: active ? 'var(--text-on-primary, #FFFFFF)' : 'var(--text-secondary)',
                            }}
                          >
                            {d === 'compact' ? 'Tight' : d === 'balanced' ? 'Normal' : 'Airy'}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                    <span style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
                      Vertical position
                    </span>
                    <div style={{ display: 'flex', gap: '0.25rem' }}>
                      {(['top', 'center', 'stretch'] as ContentAlignOption[]).map(a => {
                        const active = config.content.verticalAlign === a;
                        return (
                          <button
                            key={a}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onChange({ ...config, content: { ...config.content, verticalAlign: a } })}
                            style={{
                              flex: 1,
                              padding: '0.34rem 0.4rem',
                              borderRadius: 8,
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              border: `1px solid ${active ? 'var(--club-primary, var(--c-green, #10B981))' : 'var(--border-subtle, rgba(15, 23, 42, 0.14))'}`,
                              background: active ? 'var(--club-primary, var(--c-green, #10B981))' : 'var(--bg-surface, transparent)',
                              color: active ? 'var(--text-on-primary, #FFFFFF)' : 'var(--text-secondary)',
                            }}
                          >
                            {a === 'top' ? 'Top' : a === 'center' ? 'Center' : 'Fill'}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'bottom' && (
              <FooterControls
                value={config.footer}
                onChange={footer => onChange({ ...config, footer })}
                sponsors={sponsors}
                supportsQr={supportsQr}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}
