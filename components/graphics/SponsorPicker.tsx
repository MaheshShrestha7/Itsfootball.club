'use client';

import React from 'react';
import {
  SPONSOR_TIER_ORDER,
  TIER_SPECS,
  effectiveTierOf,
  type GraphicSponsor,
  type SponsorTierLevel,
} from '@/lib/graphics';

interface SponsorPickerProps {
  sponsors: GraphicSponsor[];
  mode: 'include-only' | 'filter-tiers-and-exclude';
  /** For 'include-only' (e.g. picking custom main sponsors) */
  selectedIds?: string[];
  onToggleSelected?: (id: string) => void;
  /** For 'filter-tiers-and-exclude' (Footer sponsors) */
  visibleTiers?: Record<SponsorTierLevel, boolean>;
  onToggleTier?: (tier: SponsorTierLevel) => void;
  excludedIds?: string[];
  onToggleExcluded?: (id: string) => void;
}

export function SponsorPicker({
  sponsors,
  mode,
  selectedIds = [],
  onToggleSelected,
  visibleTiers,
  onToggleTier,
  excludedIds = [],
  onToggleExcluded,
}: SponsorPickerProps) {
  if (!sponsors.length) {
    return (
      <p style={{ margin: '0.25rem 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
        No active sponsors available for this graphic.
      </p>
    );
  }

  const presentTiers = SPONSOR_TIER_ORDER.filter(t => sponsors.some(s => effectiveTierOf(s) === t));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      {mode === 'filter-tiers-and-exclude' && visibleTiers && onToggleTier && presentTiers.length > 0 && (
        <div>
          <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
            Visible tiers
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
            {presentTiers.map(tier => {
              const active = visibleTiers[tier] !== false;
              const spec = TIER_SPECS[tier];
              return (
                <button
                  key={tier}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onToggleTier(tier)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                    padding: '0.28rem 0.58rem',
                    borderRadius: 999,
                    fontSize: '0.73rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: `1px solid ${active ? spec.rail : 'var(--border-subtle, rgba(15, 23, 42, 0.14))'}`,
                    background: active ? 'var(--bg-surface, transparent)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    opacity: active ? 1 : 0.55,
                  }}
                >
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: spec.rail, flexShrink: 0 }} />
                  {spec.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div>
        <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
          {mode === 'include-only' ? 'Pick main sponsors (up to 3)' : 'Individual sponsors'}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
          {sponsors.map(s => {
            const tier = effectiveTierOf(s);
            const spec = TIER_SPECS[tier];
            const isActive =
              mode === 'include-only'
                ? selectedIds.includes(s.id)
                : !excludedIds.includes(s.id) && (visibleTiers ? visibleTiers[tier] !== false : true);
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => (mode === 'include-only' ? onToggleSelected?.(s.id) : onToggleExcluded?.(s.id))}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                  padding: '0.28rem 0.58rem',
                  borderRadius: 8,
                  fontSize: '0.74rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: `1px solid ${isActive ? 'var(--club-primary, var(--c-green, #10B981))' : 'var(--border-subtle, rgba(15, 23, 42, 0.14))'}`,
                  background: isActive ? 'color-mix(in srgb, var(--club-primary, var(--c-green, #10B981)) 12%, var(--bg-surface, transparent))' : 'transparent',
                  color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                  textDecoration: !isActive && mode === 'filter-tiers-and-exclude' ? 'line-through' : 'none',
                  opacity: isActive ? 1 : 0.55,
                }}
              >
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: spec.rail, flexShrink: 0 }} />
                <span>{s.name || 'Sponsor'}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
