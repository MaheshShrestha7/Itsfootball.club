'use client';

import React from 'react';
import { TieBreaker, TournamentStanding } from '@/lib/supabase/types';
import { tieBreakerLine } from '@/lib/tournament-engine';
import { Trophy } from 'lucide-react';
import { DEFAULT_CREST } from '@/lib/crest';
import '@/components/tournament/hosted.css';

interface TournamentStandingsTableProps {
  standings: TournamentStanding[];
  groupTitle?: string;
  advancingCount?: number;
  showForm?: boolean;
  /** Shows "Level on points? Decided by …" under the table. Left out: no line (free tools) */
  tieBreakers?: TieBreaker[] | null;
  /** Makes each team name a button that opens that team's games and results */
  onTeamClick?: (teamId: string) => void;
  /** The visitor's followed team: its row is marked */
  highlight?: string | null;
  /** Mathematically qualified ('Q') or eliminated ('E') status keyed by team name */
  qualification?: Map<string, 'Q' | 'E'>;
  /** Team names currently playing a live/halftime match */
  liveTeams?: Set<string>;
  /** True when live scores are included in this table */
  isLiveTable?: boolean;
}

export default function TournamentStandingsTable({
  standings,
  groupTitle,
  advancingCount = 2,
  showForm = true,
  tieBreakers,
  onTeamClick,
  highlight,
  qualification,
  liveTeams,
  isLiveTable = false,
}: TournamentStandingsTableProps) {
  if (!standings || standings.length === 0) {
    return (
      <div
        style={{
          background: 'rgba(var(--tint-rgb), 0.02)',
          border: '1px solid rgba(var(--tint-rgb), 0.08)',
          borderRadius: '12px',
          padding: '2.5rem',
          textAlign: 'center',
          color: 'var(--text-secondary)',
        }}
      >
        <Trophy size={28} style={{ opacity: 0.3, margin: '0 auto 0.75rem auto' }} />
        <p style={{ margin: 0, fontWeight: 600 }}>No games played yet.</p>
        <span style={{ fontSize: '0.8rem', opacity: 0.7 }}>The table fills in as results come in.</span>
      </div>
    );
  }

  const hasQ = qualification ? Array.from(qualification.values()).includes('Q') : false;
  const hasE = qualification ? Array.from(qualification.values()).includes('E') : false;
  const hasLiveInGroup = Boolean(isLiveTable && liveTeams && standings.some(s => liveTeams.has(s.name)));

  return (
    <div className="glass-panel" style={{ padding: 0, overflow: 'hidden' }}>
      {/* Table Header / Title */}
      {groupTitle && (
        <div
          style={{
            padding: '0.9rem 1.25rem',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          <div className="row" style={{ gap: '0.55rem' }}>
            <span style={{ fontWeight: 800, fontSize: '0.95rem', color: 'var(--text-primary)' }}>{groupTitle}</span>
            {hasLiveInGroup && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                  fontSize: '0.66rem',
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: 'var(--c-red)',
                  padding: '0.12rem 0.45rem',
                  borderRadius: '999px',
                  background: 'rgba(239, 68, 68, 0.1)',
                  border: '1px solid rgba(239, 68, 68, 0.28)',
                }}
              >
                <span aria-hidden="true" style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--c-red)', animation: 'pulse 1.5s infinite' }} />
                Live table
              </span>
            )}
          </div>
          <div className="text-meta">
            3 points for a win, 1 for a draw
          </div>
        </div>
      )}

      {/* Table Container with smooth mobile scroll */}
      <div className="admin-table-container" style={{ width: '100%', overflowX: 'auto' }}>
        <table
          style={{
            width: '100%',
            minWidth: '640px',
            borderCollapse: 'collapse',
            fontSize: '0.85rem',
            textAlign: 'left',
          }}
        >
          <thead>
            <tr
              style={{
                background: 'rgba(var(--shade-rgb), 0.35)',
                borderBottom: '1px solid rgba(var(--tint-rgb), 0.08)',
                color: 'var(--text-secondary)',
                fontSize: '0.75rem',
              }}
            >
              <th style={{ padding: '0.75rem 1rem', width: '45px', textAlign: 'center' }}>#</th>
              <th style={{ padding: '0.75rem 1rem' }}>Team</th>
              <th style={{ padding: '0.75rem 0.6rem', textAlign: 'center', width: '42px' }}>P</th>
              <th style={{ padding: '0.75rem 0.6rem', textAlign: 'center', width: '42px' }}>W</th>
              <th style={{ padding: '0.75rem 0.6rem', textAlign: 'center', width: '42px' }}>D</th>
              <th style={{ padding: '0.75rem 0.6rem', textAlign: 'center', width: '42px' }}>L</th>
              <th style={{ padding: '0.75rem 0.6rem', textAlign: 'center', width: '45px' }}>GF</th>
              <th style={{ padding: '0.75rem 0.6rem', textAlign: 'center', width: '45px' }}>GA</th>
              <th style={{ padding: '0.75rem 0.6rem', textAlign: 'center', width: '48px' }}>GD</th>
              <th style={{ padding: '0.75rem 0.9rem', textAlign: 'center', width: '55px' }}>Pts</th>
              {showForm && (
                <th style={{ padding: '0.75rem 1rem', textAlign: 'center', width: '120px' }}>Form</th>
              )}
            </tr>
          </thead>
          <tbody>
            {standings.map((team, idx) => {
              const rank = idx + 1;
              const isAdvancing = advancingCount > 0 && rank <= advancingCount;
              const isCutoffRow = advancingCount > 0 && rank === advancingCount && rank < standings.length;
              const mine = !!highlight && team.name === highlight;
              const status = qualification?.get(team.name);
              const playingNow = Boolean(isLiveTable && liveTeams?.has(team.name));
              const barColor = status === 'Q'
                ? 'var(--c-green)'
                : status === 'E'
                  ? 'rgba(239, 68, 68, 0.5)'
                  : isAdvancing
                    ? 'var(--club-primary)'
                    : undefined;

              return (
                <tr
                  key={team.team_id || team.name}
                  style={{
                    borderBottom: isCutoffRow
                      ? '1px solid rgba(var(--tint-rgb), 0.18)'
                      : '1px solid rgba(var(--tint-rgb), 0.04)',
                    background: mine ? 'rgba(var(--club-primary-rgb), 0.12)' : 'transparent',
                    transition: 'background 0.15s ease',
                  }}
                  onMouseEnter={e => (e.currentTarget.style.background = 'rgba(var(--tint-rgb), 0.04)')}
                  onMouseLeave={e =>
                    (e.currentTarget.style.background = mine ? 'rgba(var(--club-primary-rgb), 0.12)' : 'transparent')
                  }
                >
                  {/* Position / Rank with broadcast-style 3px left status rail */}
                  <td style={{
                    padding: '0.85rem 1rem', textAlign: 'center', fontFamily: 'var(--font-mono)', fontWeight: 700,
                    color: status === 'Q' ? 'var(--c-green)' : status === 'E' ? 'var(--text-muted)' : isAdvancing ? 'var(--text-primary)' : 'var(--text-secondary)',
                    boxShadow: barColor ? `inset 3px 0 0 ${barColor}` : undefined,
                  }}>
                    {rank}
                  </td>

                  {/* Team Crest & Name */}
                  <td style={{ padding: '0.85rem 1rem', whiteSpace: 'nowrap' }}>
                    <div className="row row-loose" style={{ flexWrap: 'nowrap' }}>
                      <img className="ht-crest" loading="lazy" decoding="async" width={26} height={26}
                        src={team.logo_url || DEFAULT_CREST}
                        alt={`${team.name} crest`}
                        style={{ width: '26px', height: '26px', objectFit: 'contain', flexShrink: 0 }}
                      />
                      {onTeamClick ? (
                        <button type="button" className="ht-standing-team" onClick={() => onTeamClick(team.team_id)}>
                          {team.name}{mine && <span className="ht-standing-yours"> (yours)</span>}<span aria-hidden="true" className="ht-standing-arrow">›</span>
                          <span className="sr-only">: games and results</span>
                        </button>
                      ) : (
                      <span style={{ fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
                        {team.name}
                      </span>
                      )}
                      {status === 'Q' && (
                        <span
                          title="Qualified for knockout stage"
                          style={{
                            fontSize: '0.64rem',
                            fontWeight: 800,
                            lineHeight: 1.2,
                            letterSpacing: '0.04em',
                            padding: '0.1rem 0.35rem',
                            borderRadius: '4px',
                            color: 'var(--c-green)',
                            background: 'rgba(16, 185, 129, 0.12)',
                            border: '1px solid rgba(16, 185, 129, 0.28)',
                            flexShrink: 0,
                          }}
                        >
                          Q
                        </span>
                      )}
                      {status === 'E' && (
                        <span
                          title="Eliminated from knockout contention"
                          style={{
                            fontSize: '0.64rem',
                            fontWeight: 700,
                            lineHeight: 1.2,
                            letterSpacing: '0.04em',
                            padding: '0.1rem 0.35rem',
                            borderRadius: '4px',
                            color: 'var(--text-muted)',
                            background: 'rgba(var(--tint-rgb), 0.05)',
                            border: '1px solid rgba(var(--tint-rgb), 0.12)',
                            flexShrink: 0,
                          }}
                        >
                          E
                        </span>
                      )}
                      {playingNow && (
                        <span
                          title="Currently playing"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem',
                            fontSize: '0.62rem',
                            fontWeight: 700,
                            lineHeight: 1.2,
                            letterSpacing: '0.05em',
                            textTransform: 'uppercase',
                            color: 'var(--c-red)',
                            flexShrink: 0,
                          }}
                        >
                          <span aria-hidden="true" style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--c-red)', animation: 'pulse 1.5s infinite' }} />
                          Live
                        </span>
                      )}
                    </div>
                  </td>

                  {/* P */}
                  <td style={{ padding: '0.85rem 0.6rem', textAlign: 'center', color: 'var(--text-primary)' }}>
                    {team.played}
                  </td>
                  {/* W */}
                  <td style={{ padding: '0.85rem 0.6rem', textAlign: 'center', color: 'var(--text-primary)' }}>
                    {team.won}
                  </td>
                  {/* D */}
                  <td style={{ padding: '0.85rem 0.6rem', textAlign: 'center', color: 'var(--text-primary)' }}>
                    {team.drawn}
                  </td>
                  {/* L */}
                  <td style={{ padding: '0.85rem 0.6rem', textAlign: 'center', color: 'var(--text-primary)' }}>
                    {team.lost}
                  </td>
                  {/* GF */}
                  <td style={{ padding: '0.85rem 0.6rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    {team.goals_for}
                  </td>
                  {/* GA */}
                  <td style={{ padding: '0.85rem 0.6rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    {team.goals_against}
                  </td>
                  {/* GD */}
                  <td
                    style={{
                      padding: '0.85rem 0.6rem',
                      textAlign: 'center',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {team.goal_difference > 0 ? `+${team.goal_difference}` : team.goal_difference}
                  </td>
                  {/* Points */}
                  <td
                    style={{
                      padding: '0.85rem 0.9rem',
                      textAlign: 'center',
                      fontWeight: 800,
                      fontSize: '0.95rem',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {team.points}
                  </td>

                  {/* Form Pills */}
                  {showForm && (
                    <td style={{ padding: '0.85rem 1rem', textAlign: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '3px' }}>
                        {team.form.length > 0 ? (
                          team.form.map((res, fIdx) => {
                            // Green means a win; a draw is grey and a loss just an outline, so the guide reads at a glance
                            const look: React.CSSProperties = res === 'W'
                              ? { background: 'var(--c-green)', color: 'var(--hc-ink)' }
                              : res === 'D'
                              ? { background: 'rgba(var(--tint-rgb), 0.18)', color: 'var(--text-primary)' }
                              : { background: 'transparent', color: 'var(--text-secondary)', boxShadow: 'inset 0 0 0 1px var(--border-medium)' };
                            return (
                              <span
                                key={fIdx}
                                style={{
                                  width: '18px',
                                  height: '18px',
                                  borderRadius: '4px',
                                  ...look,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontSize: '0.7rem',
                                  fontWeight: 900,
                                }}
                              >
                                {res}
                              </span>
                            );
                          })
                        ) : (
                          <span className="text-meta">-</span>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {(advancingCount > 0 || hasQ || hasE) && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem 1.15rem', padding: '0.7rem 1.25rem', borderTop: '1px solid var(--border-subtle)', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
          {advancingCount > 0 && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
              <span aria-hidden="true" style={{ width: '3px', height: '13px', borderRadius: '2px', background: 'var(--club-primary)' }} />
              Top {advancingCount} advance
            </span>
          )}
          {hasQ && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <span aria-hidden="true" style={{ width: '3px', height: '13px', borderRadius: '2px', background: 'var(--c-green)' }} />
              <strong>Q</strong> Qualified
            </span>
          )}
          {hasE && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <span aria-hidden="true" style={{ width: '3px', height: '13px', borderRadius: '2px', background: 'rgba(239, 68, 68, 0.5)' }} />
              <strong>E</strong> Eliminated
            </span>
          )}
        </div>
      )}
      {tieBreakers !== undefined && (
        <p style={{ margin: 0, padding: '0.6rem 1.25rem 0.75rem', borderTop: '1px solid var(--border-subtle)', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
          {tieBreakerLine(tieBreakers)}
        </p>
      )}
    </div>
  );
}
