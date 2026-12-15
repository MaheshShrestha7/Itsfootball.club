'use client';

import React from 'react';
import { Match } from '@/lib/supabase/types';
import { STAGE_TITLES, fixtureWhenLabel, isWinnerOnly, scoreLine } from '@/lib/tournament-engine';

// "Winner M#13" -> "Winner of game 13", "Group A #1" -> "1st Group A"
const sourceLabel = (src: string) => {
  const m = src.match(/^(Winner|Loser) M#(\d+)$/);
  if (m) return `${m[1]} of game ${m[2]}`;
  const g = src.match(/^Group ([A-Z]) #(\d+)$/i);
  if (g) {
    const n = Number(g[2]);
    const ord = n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
    return `${ord} Group ${g[1].toUpperCase()}`;
  }
  return src;
};
import { Trophy, Edit3, Award } from 'lucide-react';
import { DEFAULT_CREST } from '@/lib/crest';
import LiveMinute from '@/components/LiveMinute';

interface TournamentBracketViewProps {
  matches: Match[];
  onSelectMatch?: (match: Match) => void;
  isAdmin?: boolean;
  /** The visitor's followed team: its matches and projected knockout path are subtly highlighted */
  highlightTeam?: string | null;
}

export default function TournamentBracketView({
  matches,
  onSelectMatch,
  isAdmin = false,
  highlightTeam,
}: TournamentBracketViewProps) {
  // Filter only knockout stages (exclude group matches)
  const koMatches = matches.filter(
    m => m.tournament_stage && m.tournament_stage !== 'group' && m.tournament_stage !== 'third_place'
  );

  const thirdPlaceMatch = matches.find(m => m.tournament_stage === 'third_place');

  // Trace the followed team's current and projected path through the bracket
  const byId = new Map(koMatches.map(m => [m.id, m]));
  const directIds = new Set<string>();
  const pathIds = new Set<string>();
  if (highlightTeam) {
    for (const m of koMatches) {
      if (m.home_team_name === highlightTeam || m.away_team_name === highlightTeam) {
        directIds.add(m.id);
        const lost =
          m.status === 'completed' &&
          ((m.home_team_name === highlightTeam && m.winner_side === 'away') ||
            (m.away_team_name === highlightTeam && m.winner_side === 'home'));
        if (!lost) {
          let nextId = m.next_match_id;
          let guard = 0;
          while (nextId && guard < 8) {
            pathIds.add(nextId);
            nextId = byId.get(nextId)?.next_match_id;
            guard += 1;
          }
        }
      }
    }
  }

  if (koMatches.length === 0) {
    return (
      <div
        style={{
          background: 'rgba(var(--tint-rgb), 0.02)',
          border: '1px solid rgba(var(--tint-rgb), 0.08)',
          borderRadius: '16px',
          padding: '3rem',
          textAlign: 'center',
          color: 'var(--text-secondary)',
        }}
      >
        <Trophy size={36} style={{ opacity: 0.3, margin: '0 auto 1rem auto' }} />
        <h3 style={{ margin: '0 0 0.5rem 0', color: 'var(--text-primary)', fontWeight: 800 }}>
          {isAdmin ? 'No knockout draw yet' : 'Knockout bracket coming soon'}
        </h3>
        <p style={{ margin: 0, fontSize: '0.85rem' }}>
          {isAdmin
            ? 'Make the draw, or finish the group games, and the knockout rounds show here.'
            : 'The knockout rounds will appear here once the group stage is finished.'}
        </p>
      </div>
    );
  }

  // Group knockout matches by round number
  const roundsMap = new Map<number, Match[]>();
  koMatches.forEach(m => {
    const r = m.tournament_round || 1;
    const list = roundsMap.get(r) || [];
    list.push(m);
    roundsMap.set(r, list);
  });

  const sortedRoundNumbers = Array.from(roundsMap.keys()).sort((a, b) => a - b);
  const totalRounds = sortedRoundNumbers.length;

  const getRoundHeading = (roundNum: number, matchSample?: Match) => {
    if (matchSample?.tournament_stage && STAGE_TITLES[matchSample.tournament_stage]) {
      return STAGE_TITLES[matchSample.tournament_stage];
    }
    const roundsFromEnd = totalRounds - roundNum;
    if (roundsFromEnd === 0) return STAGE_TITLES.final;
    if (roundsFromEnd === 1) return STAGE_TITLES.semi_final;
    if (roundsFromEnd === 2) return STAGE_TITLES.quarter_final;
    if (roundsFromEnd === 3) return 'Round of 16';
    return `Round ${roundNum}`;
  };

  return (
    <div className="w-full">
      {highlightTeam && directIds.size > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
          <span aria-hidden="true" style={{ width: '3px', height: '14px', borderRadius: '2px', background: 'var(--club-primary)' }} />
          <span>Tracking <strong style={{ color: 'var(--text-primary)' }}>{highlightTeam}</strong>&apos;s path through the bracket</span>
        </div>
      )}
      {/* Visual Bracket Container with Horizontal Scroll */}
      <div
        style={{
          overflowX: 'auto',
          padding: '1rem 0.5rem 2rem 0.5rem',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        <div
          style={{
            display: 'flex',
            gap: '2.5rem',
            alignItems: 'stretch',
            minWidth: `${sortedRoundNumbers.length * 280}px`,
            position: 'relative',
          }}
        >
          {sortedRoundNumbers.map((roundNum, rIdx) => {
            const roundMatches = roundsMap.get(roundNum) || [];
            const heading = getRoundHeading(roundNum, roundMatches[0]);

            return (
              <div
                key={roundNum}
                style={{
                  flex: '0 0 270px',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                {/* Round Column Header */}
                <div
                  style={{
                    textAlign: 'center',
                    marginBottom: '1.25rem',
                    padding: '0.65rem',
                    // The final in the club's own colour (AI10-1)
                    background:
                      rIdx === totalRounds - 1
                        ? 'rgba(var(--club-primary-rgb), 0.06)'
                        : 'rgba(var(--tint-rgb), 0.03)',
                    borderRadius: '10px',
                    border:
                      rIdx === totalRounds - 1
                        ? '1px solid rgba(var(--club-primary-rgb), 0.45)'
                        : '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}>
                    {rIdx === totalRounds - 1 && <Trophy size={15} color="var(--club-ink)" aria-hidden="true" />}
                    <span
                      style={{
                        fontWeight: 700,
                        fontSize: '0.9rem',
                        color: rIdx === totalRounds - 1 ? 'var(--club-ink)' : 'var(--text-primary)',
                      }}
                    >
                      {heading}
                    </span>
                  </div>
                  <span className="text-meta">
                    {roundMatches.length} {roundMatches.length === 1 ? 'game' : 'games'}
                  </span>
                </div>

                {/* Match Cards Stack */}
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-around',
                    flex: 1,
                    gap: '1.5rem',
                  }}
                >
                  {roundMatches.map(match => {
                    const isLive = match.status === 'live' || match.status === 'halftime';
                    const isCompleted = match.status === 'completed';
                    // A winner only counts once the game is finished (a reset game can keep an old winner_side)
                    const isHomeWinner = isCompleted && match.winner_side === 'home';
                    const isAwayWinner = isCompleted && match.winner_side === 'away';
                    const isMyMatch = directIds.has(match.id);
                    const isOnMyPath = !isMyMatch && pathIds.has(match.id);
                    const isHomeMine = Boolean(highlightTeam && match.home_team_name === highlightTeam);
                    const isAwayMine = Boolean(highlightTeam && match.away_team_name === highlightTeam);
                    const baseBorder = isLive
                      ? '1.5px solid var(--c-red)'
                      : isMyMatch
                        ? '1px solid rgba(var(--club-primary-rgb), 0.65)'
                        : isOnMyPath
                          ? '1px solid rgba(var(--club-primary-rgb), 0.35)'
                          : '1px solid var(--border-medium)';

                    return (
                      <div
                        key={match.id}
                        onClick={() => onSelectMatch && onSelectMatch(match)}
                        style={{
                          background: 'rgb(var(--dk-17-24-39))',
                          border: baseBorder,
                          boxShadow: isMyMatch ? 'inset 3px 0 0 var(--club-primary)' : undefined,
                          borderRadius: '12px',
                          overflow: 'hidden',
                          cursor: onSelectMatch ? 'pointer' : 'default',
                          transition: 'transform 0.15s ease, border-color 0.15s ease',
                          position: 'relative',
                        }}
                        onMouseEnter={e => {
                          if (onSelectMatch) {
                            e.currentTarget.style.transform = 'translateY(-2px)';
                            e.currentTarget.style.borderColor = 'var(--club-primary)';
                          }
                        }}
                        onMouseLeave={e => {
                          if (onSelectMatch) {
                            e.currentTarget.style.transform = 'translateY(0)';
                            e.currentTarget.style.borderColor = isLive
                              ? 'var(--c-red)'
                              : isMyMatch
                                ? 'rgba(var(--club-primary-rgb), 0.65)'
                                : isOnMyPath
                                  ? 'rgba(var(--club-primary-rgb), 0.35)'
                                  : 'var(--border-medium)';
                          }
                        }}
                      >
                        {/* Match Card Header Info */}
                        <div
                          style={{
                            padding: '0.45rem 0.75rem',
                            background: 'rgba(var(--shade-rgb), 0.4)',
                            borderBottom: '1px solid rgba(var(--tint-rgb), 0.05)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            fontSize: '0.7rem',
                          }}
                        >
                          <span style={{ color: 'var(--text-muted)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                            <span>{match.tournament_match_number ? `Game ${match.tournament_match_number}` : ''}</span>
                            {isOnMyPath && (
                              <span style={{ fontSize: '0.62rem', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--club-ink)' }}>
                                · Path
                              </span>
                            )}
                          </span>

                          <div className="row">
                            {isLive && (
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '3px',
                                  color: 'var(--c-red)',
                                  fontWeight: 800,
                                }}
                              >
                                {match.status === 'halftime' || match.period === 'halftime' ? 'Half time' : <>Live <LiveMinute match={match} />&apos;</>}
                              </span>
                            )}
                            {isCompleted && (
                              <span style={{ color: 'var(--text-secondary)', fontWeight: 800 }}>
                                Full time
                              </span>
                            )}
                            {!isLive && !isCompleted && (
                              <span className="text-secondary">
                                {match.match_date ? `${fixtureWhenLabel(match)}${match.pitch_label ? `, ${match.pitch_label}` : ''}` : 'Upcoming'}
                              </span>
                            )}
                            {isAdmin && (
                              <Edit3 size={11} color="var(--club-primary)" style={{ opacity: 0.8 }} />
                            )}
                          </div>
                        </div>

                        {/* Teams Box */}
                        <div style={{ padding: '0.5rem 0.65rem' }}>
                          {/* Home Team Row */}
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '0.35rem 0.45rem',
                              borderRadius: '6px',
                              background: isHomeMine
                                ? 'rgba(var(--club-primary-rgb), 0.14)'
                                : isHomeWinner
                                  ? 'rgba(var(--club-primary-rgb), 0.08)'
                                  : 'transparent',
                              marginBottom: '2px',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
                              <img className="ht-crest" loading="lazy" decoding="async" width={22} height={22}
                                src={match.home_team_logo || DEFAULT_CREST}
                                alt=""
                                style={{ width: '22px', height: '22px', objectFit: 'contain', flexShrink: 0 }}
                              />
                              <div className="min-w-0">
                                <div
                                  style={{
                                    fontSize: '0.8rem',
                                    fontWeight: isHomeWinner || isHomeMine ? 800 : 600,
                                    color: isHomeMine ? 'var(--club-ink)' : isHomeWinner ? 'var(--text-primary)' : isCompleted ? 'rgba(var(--tint-rgb), 0.6)' : 'var(--text-primary)',
                                    overflowWrap: 'anywhere',
                                    lineHeight: 1.25,
                                  }}
                                >
                                  {match.home_team_name}
                                  {isHomeWinner && rIdx === totalRounds - 1 && <Trophy size={13} color="var(--club-ink)" aria-label="Champions" style={{ marginLeft: 6, verticalAlign: -2 }} />}
                                </div>
                                {match.home_team_name === 'TBD' && match.home_team_source && !match.home_team_source.startsWith('Seed #') && (
                                  <div className="text-meta">
                                    {sourceLabel(match.home_team_source)}
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Score & Penalty indicator */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                              {match.home_penalty_score != null && (
                                <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 700 }}>
                                  ({match.home_penalty_score})
                                </span>
                              )}
                              <span
                                style={{
                                  fontSize: '0.95rem',
                                  fontWeight: 800,
                                  color: isHomeWinner ? 'var(--club-ink)' : isCompleted ? 'var(--text-primary)' : 'var(--text-muted)',
                                  minWidth: '18px',
                                  textAlign: 'right',
                                }}
                              >
                                {isWinnerOnly(match) ? (isHomeWinner ? '✓' : '') : isCompleted || isLive ? match.home_score : '-'}
                              </span>
                            </div>
                          </div>

                          {/* Away Team Row */}
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '0.35rem 0.45rem',
                              borderRadius: '6px',
                              background: isAwayMine
                                ? 'rgba(var(--club-primary-rgb), 0.14)'
                                : isAwayWinner
                                  ? 'rgba(var(--club-primary-rgb), 0.08)'
                                  : 'transparent',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
                              <img className="ht-crest" loading="lazy" decoding="async" width={22} height={22}
                                src={match.away_team_logo || DEFAULT_CREST}
                                alt=""
                                style={{ width: '22px', height: '22px', objectFit: 'contain', flexShrink: 0 }}
                              />
                              <div className="min-w-0">
                                <div
                                  style={{
                                    fontSize: '0.8rem',
                                    fontWeight: isAwayWinner || isAwayMine ? 800 : 600,
                                    color: isAwayMine ? 'var(--club-ink)' : isAwayWinner ? 'var(--text-primary)' : isCompleted ? 'rgba(var(--tint-rgb), 0.6)' : 'var(--text-primary)',
                                    overflowWrap: 'anywhere',
                                    lineHeight: 1.25,
                                  }}
                                >
                                  {match.away_team_name}
                                  {isAwayWinner && rIdx === totalRounds - 1 && <Trophy size={13} color="var(--club-ink)" aria-label="Champions" style={{ marginLeft: 6, verticalAlign: -2 }} />}
                                </div>
                                {match.away_team_name === 'TBD' && match.away_team_source && !match.away_team_source.startsWith('Seed #') && (
                                  <div className="text-meta">
                                    {sourceLabel(match.away_team_source)}
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Score & Penalty indicator */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                              {match.away_penalty_score != null && (
                                <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 700 }}>
                                  ({match.away_penalty_score})
                                </span>
                              )}
                              <span
                                style={{
                                  fontSize: '0.95rem',
                                  fontWeight: 800,
                                  color: isAwayWinner ? 'var(--club-ink)' : isCompleted ? 'var(--text-primary)' : 'var(--text-muted)',
                                  minWidth: '18px',
                                  textAlign: 'right',
                                }}
                              >
                                {isWinnerOnly(match) ? (isAwayWinner ? '✓' : '') : isCompleted || isLive ? match.away_score : '-'}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Third place play-off card if applicable */}
      {thirdPlaceMatch && (
        <div
          style={{
            marginTop: '1.5rem',
            background: 'rgb(var(--dk-17-24-39))',
            border: '1px solid var(--border-medium)',
            borderRadius: '12px',
            padding: '1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            maxWidth: '520px',
            cursor: onSelectMatch ? 'pointer' : 'default',
          }}
          onClick={() => onSelectMatch && onSelectMatch(thirdPlaceMatch)}
        >
          <div className="row row-loose">
            <Award size={22} color="var(--text-muted)" aria-hidden="true" />
            <div>
              <div style={{ fontWeight: 800, fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                {STAGE_TITLES.third_place}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                {thirdPlaceMatch.home_team_name} v {thirdPlaceMatch.away_team_name}
              </div>
            </div>
          </div>
          <div className="row row-loose">
            <span
              style={{
                fontSize: '1rem',
                fontWeight: 900,
                color: thirdPlaceMatch.status === 'completed' ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              {thirdPlaceMatch.status === 'completed'
                ? scoreLine(thirdPlaceMatch)
                : 'v'}
            </span>
            {isAdmin && <Edit3 size={14} color="var(--club-primary)" />}
          </div>
        </div>
      )}
    </div>
  );
}
