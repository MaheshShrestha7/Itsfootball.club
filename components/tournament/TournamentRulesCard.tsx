'use client';

import React from 'react';
import { BookOpen, Car, Coffee, Shirt } from 'lucide-react';
import { tieBreakerLine } from '@/lib/tournament-engine';
import type { Tournament } from '@/lib/supabase/types';

/**
 * Structured Rules & Matchday Info card on the public tournament Overview tab.
 * Shows match length (from tournament settings), quick rule tiles, practical matchday
 * cards (kit clashes, canteen/BBQ, parking), and a collapsible full competition rules block.
 */
export default function TournamentRulesCard({ tournament }: { tournament: Tournament }) {
  const r = tournament.rules_info || {};
  const hasHalf = Boolean(tournament.half_minutes);
  const matchLength = hasHalf
    ? `2 × ${tournament.half_minutes} mins`
    : tournament.match_minutes
      ? `${tournament.match_minutes} min slots`
      : null;
  const matchLengthSub = tournament.ko_half_minutes && tournament.ko_half_minutes !== tournament.half_minutes
    ? `Knockouts: 2 × ${tournament.ko_half_minutes} mins`
    : tournament.final_half_minutes && tournament.final_half_minutes !== tournament.half_minutes
      ? `Final: 2 × ${tournament.final_half_minutes} mins`
      : null;

  const quickFacts: { label: string; value: string; sub?: string | null }[] = [];
  if (matchLength) quickFacts.push({ label: 'Match length', value: matchLength, sub: matchLengthSub });
  if (r.substitutions?.trim()) quickFacts.push({ label: 'Substitutions', value: r.substitutions.trim() });
  if (r.knockout_draws?.trim()) quickFacts.push({ label: 'Knockout draws', value: r.knockout_draws.trim() });
  if (r.offside?.trim()) quickFacts.push({ label: 'Offside & cards', value: r.offside.trim() });

  const practical: { label: string; text: string; Icon: typeof Shirt }[] = [];
  if (r.kit_clash?.trim()) practical.push({ label: 'Kit clashes', text: r.kit_clash.trim(), Icon: Shirt });
  if (r.canteen?.trim()) practical.push({ label: 'Canteen & BBQ', text: r.canteen.trim(), Icon: Coffee });
  if (r.parking?.trim()) practical.push({ label: 'Parking & venue', text: r.parking.trim(), Icon: Car });

  const fullRulesText = (r.extra_rules || tournament.team_info || '').trim();
  const tbLine = tournament.format !== 'knockout' ? tieBreakerLine(tournament.tie_breakers ?? null) : null;

  // Don't render an empty card if the organiser hasn't entered any rules or practical info
  if (quickFacts.length === 0 && practical.length === 0 && !fullRulesText) return null;

  const ruleLines = fullRulesText
    ? fullRulesText.split(/\r?\n/).map(l => l.replace(/^[-•*]\s*/, '').trim()).filter(Boolean)
    : [];

  return (
    <section className="glass-panel tp-card" aria-labelledby="tp-rules-title">
      <div className="tp-ov-head" style={{ marginBottom: '0.85rem' }}>
        <h3 id="tp-rules-title" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', margin: 0 }}>
          <BookOpen size={17} aria-hidden="true" />
          Rules &amp; matchday info
        </h3>
      </div>

      {quickFacts.length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 165px), 1fr))',
            gap: '0.65rem',
            marginBottom: practical.length > 0 || ruleLines.length > 0 ? '0.85rem' : 0,
          }}
        >
          {quickFacts.map(f => (
            <div
              key={f.label}
              style={{
                padding: '0.75rem 0.85rem',
                borderRadius: '10px',
                border: '1px solid var(--border-subtle)',
                background: 'rgba(var(--tint-rgb), 0.03)',
              }}
            >
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 600 }}>{f.label}</div>
              <div style={{ fontSize: '0.9rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: '0.18rem' }}>{f.value}</div>
              {f.sub && <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>{f.sub}</div>}
            </div>
          ))}
        </div>
      )}

      {practical.length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))',
            gap: '0.65rem',
            marginBottom: ruleLines.length > 0 ? '0.85rem' : 0,
          }}
        >
          {practical.map(({ label, text, Icon }) => (
            <div
              key={label}
              style={{
                padding: '0.75rem 0.9rem',
                borderRadius: '10px',
                border: '1px solid var(--border-subtle)',
                background: 'rgba(var(--tint-rgb), 0.025)',
              }}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                <Icon size={14} color="var(--club-ink)" aria-hidden="true" />
                <span>{label}</span>
              </div>
              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{text}</p>
            </div>
          ))}
        </div>
      )}

      {ruleLines.length > 0 && (
        <details
          style={{
            borderRadius: '10px',
            border: '1px solid var(--border-subtle)',
            background: 'rgba(var(--tint-rgb), 0.025)',
            padding: '0.65rem 0.9rem',
          }}
        >
          <summary style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-primary)', cursor: 'pointer' }}>
            Full competition rules{tbLine ? ' & tie-breakers' : ''}
          </summary>
          <ul style={{ margin: '0.65rem 0 0.2rem', paddingLeft: '1.15rem', display: 'grid', gap: '0.35rem', fontSize: '0.83rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            {ruleLines.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
            {tbLine && <li>{tbLine}</li>}
          </ul>
        </details>
      )}
    </section>
  );
}
