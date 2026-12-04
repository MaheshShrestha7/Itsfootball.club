'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Match, TournamentParticipant } from '@/lib/supabase/types';
import { Calendar, MapPin, Edit3, ArrowRight, Star } from 'lucide-react';
import { DEFAULT_CREST } from '@/lib/crest';
import LiveMinute from '@/components/LiveMinute';
import { compareTournamentMatches, fixtureWhenLabel } from '@/lib/tournament-engine';
import { matchPath } from '@/lib/slugs';

interface TournamentMatchesListProps {
  matches: Match[];
  clubSlug: string;
  onSelectMatch?: (match: Match) => void;
  isAdmin?: boolean;
  /** False on public tournament pages, whose tournament-only club has no match pages */
  linkToMatch?: boolean;
  /** Optional team list for the public "My Team" filter pill */
  participants?: TournamentParticipant[];
  tournamentId?: string;
}

export default function TournamentMatchesList({
  matches,
  clubSlug,
  onSelectMatch,
  isAdmin = false,
  linkToMatch = true,
  participants = [],
  tournamentId,
}: TournamentMatchesListProps) {
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [myTeam, setMyTeam] = useState<string>('all');

  // Persist the visitor's followed team per tournament so it's still pinned when they check back
  const storageKey = tournamentId && !isAdmin ? `ifc_my_team_${tournamentId}` : null;
  useEffect(() => {
    if (!storageKey) return;
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved && participants.some(p => p.name === saved)) setMyTeam(saved);
    } catch {
      // Storage unavailable
    }
  }, [storageKey, participants]);

  const pickTeam = (name: string) => {
    setMyTeam(name);
    if (!storageKey) return;
    try {
      if (name === 'all') window.localStorage.removeItem(storageKey);
      else window.localStorage.setItem(storageKey, name);
    } catch {
      // Ignore storage errors
    }
  };

  // Extract available stages (in tournament order)
  const availableStages = Array.from(new Set([...matches].sort(compareTournamentMatches).map(m => m.tournament_stage || 'group')));

  const teamMatches = myTeam === 'all'
    ? matches
    : matches.filter(m => m.home_team_name === myTeam || m.away_team_name === myTeam);

  const nextForMyTeam = myTeam !== 'all'
    ? [...teamMatches]
        .sort(compareTournamentMatches)
        .find(m => m.status === 'live' || m.status === 'halftime' || m.status === 'upcoming')
    : undefined;

  const filteredMatches = teamMatches
    .filter(m => {
      if (stageFilter !== 'all' && (m.tournament_stage || 'group') !== stageFilter) return false;
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      return true;
    })
    .sort(compareTournamentMatches);

  if (matches.length === 0) {
    return (
      <div
        style={{
          background: 'rgba(var(--tint-rgb), 0.02)',
          border: '1px solid rgba(var(--tint-rgb), 0.08)',
          borderRadius: '14px',
          padding: '3rem',
          textAlign: 'center',
          color: 'var(--text-secondary)',
        }}
      >
        <Calendar size={32} style={{ opacity: 0.4, margin: '0 auto 0.75rem auto' }} />
        <h3 style={{ margin: '0 0 0.5rem 0', color: 'var(--text-primary)', fontWeight: 800 }}>
          {isAdmin ? 'No games yet' : 'The games aren’t out yet'}
        </h3>
        <p style={{ margin: 0, fontSize: '0.85rem' }}>
          {isAdmin ? 'Make the draw once your teams are in, and the games show here.' : 'They show here once the draw is made, with times and pitches.'}
        </p>
      </div>
    );
  }

  return (
    <div>
      {/* Follow My Team Strip (public tournament Games tab) */}
      {!isAdmin && participants.length > 1 && (
        <div className="tp-myteam-wrap">
          <div className="tp-myteam-row" role="group" aria-label="Follow a team">
            <button
              type="button"
              className={`tp-myteam-pill${myTeam === 'all' ? ' is-active' : ''}`}
              onClick={() => pickTeam('all')}
            >
              All teams
            </button>
            {participants.map(p => (
              <button
                key={p.id}
                type="button"
                className={`tp-myteam-pill${myTeam === p.name ? ' is-active' : ''}`}
                onClick={() => pickTeam(p.name)}
              >
                {myTeam === p.name && <Star size={11} aria-hidden="true" fill="currentColor" />}
                <span>{p.name}</span>
              </button>
            ))}
          </div>

          {nextForMyTeam && (
            <div className="tp-myteam-pin">
              <div className="tp-myteam-pin-top">
                <span>
                  <Star size={11} aria-hidden="true" fill="currentColor" />{' '}
                  {nextForMyTeam.status === 'live' || nextForMyTeam.status === 'halftime'
                    ? `On pitch now · ${myTeam}`
                    : `Next up · ${myTeam}`}
                </span>
                {nextForMyTeam.pitch_label && <b>{nextForMyTeam.pitch_label}</b>}
              </div>
              <div className="tp-myteam-pin-main">
                <span>
                  {nextForMyTeam.home_team_name}{' '}
                  {nextForMyTeam.status === 'upcoming'
                    ? 'vs'
                    : `${nextForMyTeam.home_score ?? 0}–${nextForMyTeam.away_score ?? 0}`}{' '}
                  {nextForMyTeam.away_team_name}
                </span>
                {linkToMatch && (
                  <Link href={matchPath(clubSlug, nextForMyTeam)} className="tp-myteam-pin-link">
                    Match <ArrowRight size={13} aria-hidden="true" />
                  </Link>
                )}
              </div>
              <div className="tp-myteam-pin-meta">
                {nextForMyTeam.status === 'live'
                  ? <>Live <LiveMinute match={nextForMyTeam} />&apos;</>
                  : nextForMyTeam.status === 'halftime'
                    ? 'Half-time'
                    : fixtureWhenLabel(nextForMyTeam) || 'Time TBC'}
                {nextForMyTeam.venue ? ` · ${nextForMyTeam.venue}` : ''}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Filter Bar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.75rem',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '1.25rem',
          padding: '0.75rem 1rem',
          background: 'rgba(var(--dk-15-23-42), 0.6)',
          border: '1px solid rgba(var(--tint-rgb), 0.08)',
          borderRadius: '12px',
        }}
      >
        {/* Stage Filter Pills */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
          <button data-view-ok
            onClick={() => setStageFilter('all')}
            style={{
              padding: '0.35rem 0.75rem',
              borderRadius: '8px',
              border: stageFilter === 'all' ? '1px solid var(--club-primary)' : '1px solid rgba(var(--tint-rgb), 0.1)',
              background: stageFilter === 'all' ? 'rgba(var(--club-primary-rgb), 0.15)' : 'rgba(var(--tint-rgb), 0.04)',
              color: stageFilter === 'all' ? 'var(--club-ink)' : 'var(--text-primary)',
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            All Stages ({matches.length})
          </button>
          {availableStages.map(stage => {
            const label =
              stage === 'group'
                ? 'Group Stage'
                : stage === 'quarter_final'
                ? 'Quarter-Finals'
                : stage === 'semi_final'
                ? 'Semi-Finals'
                : stage === 'final'
                ? 'Final'
                : stage === 'third_place'
                ? '3rd Place'
                : stage.replace('_', ' ');

            const count = matches.filter(m => (m.tournament_stage || 'group') === stage).length;

            return (
              <button data-view-ok
                key={stage}
                onClick={() => setStageFilter(stage)}
                style={{
                  padding: '0.35rem 0.75rem',
                  borderRadius: '8px',
                  border: stageFilter === stage ? '1px solid var(--club-primary)' : '1px solid rgba(var(--tint-rgb), 0.1)',
                  background: stageFilter === stage ? 'rgba(var(--club-primary-rgb), 0.15)' : 'rgba(var(--tint-rgb), 0.04)',
                  color: stageFilter === stage ? 'var(--club-ink)' : 'var(--text-primary)',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  textTransform: 'capitalize',
                }}
              >
                {label} ({count})
              </button>
            );
          })}
        </div>

        {/* Status Filter */}
        <div style={{ display: 'flex', gap: '0.4rem' }}>
          {(['all', 'live', 'upcoming', 'completed'] as const).map(st => (
            <button data-view-ok
              key={st}
              onClick={() => setStatusFilter(st)}
              style={{
                padding: '0.35rem 0.65rem',
                borderRadius: '6px',
                border: statusFilter === st ? '1px solid var(--club-primary)' : '1px solid rgba(var(--tint-rgb), 0.08)',
                background: statusFilter === st ? 'rgba(var(--tint-rgb), 0.1)' : 'transparent',
                color: statusFilter === st ? 'var(--text-primary)' : 'var(--text-secondary)',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer',
                textTransform: 'capitalize',
              }}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Matches Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 360px), 1fr))',
          gap: '1rem',
        }}
      >
        {filteredMatches.map(match => {
          const isLive = match.status === 'live';
          const isCompleted = match.status === 'completed';

          return (
            <div
              key={match.id}
              style={{
                background: 'rgba(var(--dk-15-23-42), 0.75)',
                border: isLive
                  ? '1.5px solid var(--c-red)'
                  : '1px solid rgba(var(--tint-rgb), 0.08)',
                borderRadius: '12px',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                
              }}
            >
              {/* Card Header */}
              <div
                style={{
                  padding: '0.65rem 1rem',
                  background: 'rgba(var(--shade-rgb), 0.35)',
                  borderBottom: '1px solid rgba(var(--tint-rgb), 0.06)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: '0.75rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--text-secondary)' }}>
                  <Calendar size={13} />
                  <span>{fixtureWhenLabel(match)}</span>
                  {match.pitch_label && <span>• {match.pitch_label}</span>}
                </div>

                <div className="row">
                  {isLive && (
                    <span
                      style={{
                        color: 'var(--c-red)',
                        fontWeight: 800,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '3px',
                      }}
                    >
                      <span
                        style={{
                          width: '6px',
                          height: '6px',
                          borderRadius: '50%',
                          background: 'var(--c-red)',
                          animation: 'pulse 1.5s infinite',
                        }}
                      />
                      <LiveMinute match={match} />&apos; LIVE
                    </span>
                  )}
                  {isCompleted && (
                    <span
                      style={{
                        color: 'var(--club-ink)',
                        fontWeight: 800,
                        background: 'rgba(var(--club-primary-rgb), 0.1)',
                        padding: '1px 6px',
                        borderRadius: '4px',
                      }}
                    >
                      FT
                    </span>
                  )}
                  {!isLive && !isCompleted && (
                    <span className="text-muted">Upcoming</span>
                  )}
                </div>
              </div>

              {/* Match Content (Teams & Score) */}
              <div style={{ padding: '1rem', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr auto 1fr',
                    alignItems: 'center',
                    gap: '0.75rem',
                  }}
                >
                  {/* Home Team */}
                  <div className="text-center">
                    <img loading="lazy" decoding="async" width={38} height={38}
                      src={match.home_team_logo || DEFAULT_CREST}
                      alt={`${match.home_team_name} crest`}
                      style={{ width: '38px', height: '38px', objectFit: 'contain', margin: '0 auto 0.4rem auto' }}
                    />
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: '0.85rem',
                        color: 'var(--text-primary)',
                        overflowWrap: 'anywhere',
                        lineHeight: 1.25,
                      }}
                    >
                      {match.home_team_name}
                    </div>
                  </div>

                  {/* Score */}
                  <div style={{ textAlign: 'center', minWidth: '70px' }}>
                    {isCompleted || isLive ? (
                      <div>
                        <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--text-primary)', letterSpacing: '0.05em' }}>
                          {match.home_score} - {match.away_score}
                        </div>
                        {match.home_penalty_score !== undefined && match.away_penalty_score !== undefined && (
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 700 }}>
                            ({match.home_penalty_score} - {match.away_penalty_score} pens)
                          </div>
                        )}
                      </div>
                    ) : (
                      <div
                        style={{
                          fontSize: '0.9rem',
                          fontWeight: 800,
                          color: 'var(--text-secondary)',
                          background: 'rgba(var(--tint-rgb), 0.05)',
                          padding: '0.25rem 0.65rem',
                          borderRadius: '6px',
                        }}
                      >
                        VS
                      </div>
                    )}
                  </div>

                  {/* Away Team */}
                  <div className="text-center">
                    <img loading="lazy" decoding="async" width={38} height={38}
                      src={match.away_team_logo || DEFAULT_CREST}
                      alt={`${match.away_team_name} crest`}
                      style={{ width: '38px', height: '38px', objectFit: 'contain', margin: '0 auto 0.4rem auto' }}
                    />
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: '0.85rem',
                        color: 'var(--text-primary)',
                        overflowWrap: 'anywhere',
                        lineHeight: 1.25,
                      }}
                    >
                      {match.away_team_name}
                    </div>
                  </div>
                </div>

                {/* Venue & Title Info */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.5rem',
                    fontSize: '0.75rem',
                    color: 'var(--text-muted)',
                    marginTop: '0.75rem',
                  }}
                >
                  <MapPin size={12} />
                  <span>{match.venue || 'Venue to be confirmed'}</span>
                </div>
              </div>

              {/* Action Footer */}
              <div
                style={{
                  padding: '0.65rem 1rem',
                  background: 'rgba(var(--shade-rgb), 0.25)',
                  borderTop: '1px solid rgba(var(--tint-rgb), 0.05)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                }}
              >
                <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                  {match.tournament_group || (match.tournament_stage ? match.tournament_stage.replace('_', ' ').toUpperCase() : 'Match')}
                  {(match.tournament_stage || 'group') === 'group' && match.tournament_round ? ` • Round ${match.tournament_round}` : ''}
                </div>

                <div className="row">
                  {isAdmin && onSelectMatch && (
                    <button
                      onClick={() => onSelectMatch(match)}
                      className="btn btn-sm btn-secondary"
                      style={{
                        padding: '0.3rem 0.6rem',
                        fontSize: '0.75rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.3rem',
                        background: 'rgba(var(--tint-rgb), 0.08)',
                        color: 'var(--text-primary)',
                        border: '1px solid rgba(var(--tint-rgb), 0.12)',
                        borderRadius: '6px',
                        cursor: 'pointer',
                      }}
                    >
                      <Edit3 size={12} color="var(--club-ink)" />
                      <span>{match.status === 'upcoming' ? 'Edit fixture' : 'Update score'}</span>
                    </button>
                  )}

                  {linkToMatch && <Link
                    href={matchPath(clubSlug, match)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.25rem',
                      fontSize: '0.75rem',
                      color: 'var(--club-ink)',
                      textDecoration: 'none',
                      fontWeight: 700,
                    }}
                  >
                    <span>Match Centre</span>
                    <ArrowRight size={12} />
                  </Link>}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
