'use client';

import React, { useState } from 'react';
import { RotateCcw, SlidersHorizontal, LayoutTemplate, PanelTop, PanelBottom } from 'lucide-react';
import {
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
  contentControls,
  defaultTab = 'content',
  collapsible = false,
  defaultOpen = true,
}: GraphicSectionControlsProps) {
  const [tab, setTab] = useState<GraphicSectionTab>(defaultTab);
  const [open, setOpen] = useState(defaultOpen);

  const { main, footer } = resolveMainAndFooterSponsors(sponsors, config);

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
        border: '1px solid var(--border-subtle, rgba(148,163,184,0.22))',
        borderRadius: 12,
        background: 'var(--bg-elevated, rgba(15, 23, 42, 0.35))',
        overflow: 'hidden',
      }}
    >
      {/* Panel header bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.55rem 0.75rem',
          borderBottom: open ? '1px solid var(--border-subtle, rgba(148,163,184,0.18))' : 'none',
          gap: '0.5rem',
        }}
      >
        <button
          type="button"
          onClick={() => collapsible && setOpen(v => !v)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            background: 'transparent',
            border: 'none',
            padding: 0,
            color: 'var(--text-primary)',
            fontWeight: 800,
            fontSize: '0.8rem',
            cursor: collapsible ? 'pointer' : 'default',
          }}
        >
          <SlidersHorizontal size={14} aria-hidden="true" style={{ color: 'var(--c-green, #10B981)' }} />
          <span>Graphic Sections</span>
          {collapsible && (
            <span style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
              ({open ? 'Hide' : 'Customise Top · Content · Bottom'})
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
              background: 'transparent',
              border: 'none',
              padding: '0.2rem 0.4rem',
              borderRadius: 6,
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
          {/* 3-Section Tabs */}
          <div
            role="tablist"
            aria-label="Graphic section controls"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: '0.25rem',
              padding: '0.45rem 0.55rem',
              background: 'rgba(0, 0, 0, 0.12)',
              borderBottom: '1px solid var(--border-subtle, rgba(148,163,184,0.16))',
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
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.35rem',
                    padding: '0.42rem 0.4rem',
                    borderRadius: 8,
                    border: `1px solid ${active ? 'var(--c-green, #10B981)' : 'transparent'}`,
                    background: active ? 'rgba(16, 185, 129, 0.16)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    fontSize: '0.76rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {t.icon}
                  <span>{t.label}</span>
                  {t.badge && (
                    <span
                      style={{
                        fontSize: '0.65rem',
                        fontWeight: 700,
                        padding: '0.08rem 0.35rem',
                        borderRadius: 999,
                        background: active ? 'rgba(16,185,129,0.22)' : 'rgba(148,163,184,0.16)',
                        color: active ? 'var(--c-green, #10B981)' : 'var(--text-secondary)',
                      }}
                    >
                      {t.badge}
                    </span>
                  )}
                </button>
              );
            })}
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
                    borderTop: contentControls ? '1px solid var(--border-subtle, rgba(148,163,184,0.18))' : 'none',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                    <span style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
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
                              padding: '0.3rem 0.35rem',
                              borderRadius: 8,
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              border: `1px solid ${active ? 'var(--c-green, #10B981)' : 'var(--border-subtle, rgba(148,163,184,0.28))'}`,
                              background: active ? 'rgba(16, 185, 129, 0.16)' : 'transparent',
                              color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                            }}
                          >
                            {d === 'compact' ? 'Tight' : d === 'balanced' ? 'Normal' : 'Airy'}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                    <span style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
                      Vertical align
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
                              padding: '0.3rem 0.35rem',
                              borderRadius: 8,
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              border: `1px solid ${active ? 'var(--c-green, #10B981)' : 'var(--border-subtle, rgba(148,163,184,0.28))'}`,
                              background: active ? 'rgba(16, 185, 129, 0.16)' : 'transparent',
                              color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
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
