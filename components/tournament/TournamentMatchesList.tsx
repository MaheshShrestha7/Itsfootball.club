'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Match, TournamentParticipant } from '@/lib/supabase/types';
import { Calendar, MapPin, Edit3, ArrowRight, Star, LayoutGrid, Table2 } from 'lucide-react';
import { DEFAULT_CREST } from '@/lib/crest';
import LiveMinute from '@/components/LiveMinute';
import { STAGE_TITLES, compareTournamentMatches, fixtureWhenLabel, fixtureTimeLabel, isWinnerOnly, winnerOnlyName } from '@/lib/tournament-engine';
import { matchPath } from '@/lib/slugs';
import { useMyTeam } from '@/lib/use-my-team';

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
  const [pitchFilter, setPitchFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'cards' | 'grid'>('cards');
  // The visitor's followed team, saved on this phone and shared with the Overview and Table
  const [followed, follow] = useMyTeam(isAdmin ? undefined : tournamentId, participants.map(p => p.name));
  const myTeam = followed ?? 'all';
  const pickTeam = (name: string) => follow(name === 'all' ? null : name);

  // Extract available stages (in tournament order) and pitches (natural numeric sort)
  const availableStages = Array.from(new Set([...matches].sort(compareTournamentMatches).map(m => m.tournament_stage || 'group')));
  const availablePitches = Array.from(
    new Set(matches.map(m => (m.pitch_label || '').trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const hasPitchGrid = availablePitches.length >= 2;

  const teamMatches = myTeam === 'all'
    ? matches
    : matches.filter(m => m.home_team_name === myTeam || m.away_team_name === myTeam);

  const nextForMyTeam = myTeam !== 'all'
    ? [...teamMatches]
        .sort(compareTournamentMatches)
        .find(m => m.status === 'live' || m.status === 'halftime' || m.status === 'upcoming')
    : undefined;

  const manyVenues = new Set(matches.map(m => (m.venue || '').trim())).size > 1;
  const filteredMatches = teamMatches
    .filter(m => {
      if (stageFilter !== 'all' && (m.tournament_stage || 'group') !== stageFilter) return false;
      if (statusFilter !== 'all' && (statusFilter === 'live' ? m.status !== 'live' && m.status !== 'halftime' : m.status !== statusFilter)) return false;
      if (pitchFilter !== 'all' && (m.pitch_label || '').trim() !== pitchFilter) return false;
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
                    ? `On pitch now: ${myTeam}`
                    : `Next up: ${myTeam}`}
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
            All stages ({matches.length})
          </button>
          {availableStages.map(stage => {
            const label = STAGE_TITLES[stage] || stage.replace(/_/g, ' ');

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
              aria-pressed={statusFilter === st}
              style={{
                padding: '0.35rem 0.65rem',
                borderRadius: '6px',
                border: statusFilter === st ? '1px solid var(--club-primary)' : '1px solid rgba(var(--tint-rgb), 0.08)',
                background: statusFilter === st ? 'rgba(var(--tint-rgb), 0.1)' : 'transparent',
                color: statusFilter === st ? 'var(--text-primary)' : 'var(--text-secondary)',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {{ all: 'All', live: 'Live', upcoming: 'Upcoming', completed: 'Played' }[st]}
            </button>
          ))}
        </div>

        {/* Pitch Filter & Time-by-Pitch Grid Toggle (shown when 2+ pitches exist) */}
        {hasPitchGrid && (
          <div
            style={{
              width: '100%',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.6rem',
              paddingTop: '0.65rem',
              borderTop: '1px solid rgba(var(--tint-rgb), 0.08)',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.35rem' }} role="group" aria-label="Filter by pitch">
              <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700, marginRight: '0.2rem' }}>Pitch:</span>
              <button
                data-view-ok
                type="button"
                onClick={() => setPitchFilter('all')}
                aria-pressed={pitchFilter === 'all'}
                style={{
                  padding: '0.3rem 0.65rem',
                  borderRadius: '7px',
                  border: pitchFilter === 'all' ? '1px solid var(--club-primary)' : '1px solid rgba(var(--tint-rgb), 0.1)',
                  background: pitchFilter === 'all' ? 'rgba(var(--club-primary-rgb), 0.15)' : 'rgba(var(--tint-rgb), 0.04)',
                  color: pitchFilter === 'all' ? 'var(--club-ink)' : 'var(--text-primary)',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                All pitches
              </button>
              {availablePitches.map(pitch => (
                <button
                  data-view-ok
                  key={pitch}
                  type="button"
                  onClick={() => setPitchFilter(pitch)}
                  aria-pressed={pitchFilter === pitch}
                  style={{
                    padding: '0.3rem 0.65rem',
                    borderRadius: '7px',
                    border: pitchFilter === pitch ? '1px solid var(--club-primary)' : '1px solid rgba(var(--tint-rgb), 0.1)',
                    background: pitchFilter === pitch ? 'rgba(var(--club-primary-rgb), 0.15)' : 'rgba(var(--tint-rgb), 0.04)',
                    color: pitchFilter === pitch ? 'var(--club-ink)' : 'var(--text-primary)',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {pitch}
                </button>
              ))}
            </div>

            <div
              role="group"
              aria-label="Schedule layout"
              style={{
                display: 'inline-flex',
                padding: '2px',
                borderRadius: '8px',
                border: '1px solid rgba(var(--tint-rgb), 0.12)',
                background: 'rgba(var(--shade-rgb), 0.4)',
              }}
            >
              <button
                data-view-ok
                type="button"
                onClick={() => setViewMode('cards')}
                aria-pressed={viewMode === 'cards'}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.3rem 0.65rem',
                  borderRadius: '6px',
                  border: 0,
                  background: viewMode === 'cards' ? 'var(--club-primary)' : 'transparent',
                  color: viewMode === 'cards' ? 'var(--club-primary-contrast, var(--text-on-primary, #fff))' : 'var(--text-secondary)',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <LayoutGrid size={13} aria-hidden="true" />
                Cards
              </button>
              <button
                data-view-ok
                type="button"
                onClick={() => setViewMode('grid')}
                aria-pressed={viewMode === 'grid'}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.3rem 0.65rem',
                  borderRadius: '6px',
                  border: 0,
                  background: viewMode === 'grid' ? 'var(--club-primary)' : 'transparent',
                  color: viewMode === 'grid' ? 'var(--club-primary-contrast, var(--text-on-primary, #fff))' : 'var(--text-secondary)',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <Table2 size={13} aria-hidden="true" />
                Pitch Grid
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Time-by-Pitch Grid View */}
      {hasPitchGrid && viewMode === 'grid' ? (() => {
        const visiblePitches = pitchFilter === 'all' ? availablePitches : [pitchFilter];
        const multiDay = new Set(filteredMatches.map(m => (m.match_date || '').slice(0, 10)).filter(Boolean)).size > 1;
        const slotKey = (m: Match) => `${(m.match_date || '').slice(0, 10)}|${m.match_time || ''}`;
        const slotMap = new Map<string, { label: string; games: Match[] }>();
        for (const m of filteredMatches) {
          const key = slotKey(m);
          const existing = slotMap.get(key);
          if (existing) existing.games.push(m);
          else {
            const label = multiDay
              ? fixtureWhenLabel(m) || 'TBC'
              : fixtureTimeLabel(m.match_time) || fixtureWhenLabel(m) || 'TBC';
            slotMap.set(key, { label, games: [m] });
          }
        }
        const slots = Array.from(slotMap.entries());

        if (slots.length === 0) {
          return (
            <div className="glass-panel" style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
              No games match the selected filters.
            </div>
          );
        }

        return (
          <div className="glass-panel" style={{ padding: 0, overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
            <table style={{ width: '100%', minWidth: `${104 + visiblePitches.length * 220}px`, borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.8rem' }}>
              <thead>
                <tr style={{ background: 'rgba(var(--shade-rgb), 0.35)', borderBottom: '1px solid rgba(var(--tint-rgb), 0.08)', color: 'var(--text-secondary)', fontSize: '0.75rem' }}>
                  <th style={{ padding: '0.75rem 0.85rem', width: '96px', fontWeight: 700, position: 'sticky', left: 0, zIndex: 2, background: 'rgb(var(--dk-15-23-42))', borderRight: '1px solid rgba(var(--tint-rgb), 0.08)' }}>Time</th>
                  {visiblePitches.map(p => (
                    <th key={p} style={{ padding: '0.75rem 0.85rem', fontWeight: 800, color: 'var(--text-primary)' }}>{p}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {slots.map(([key, slot]) => (
                  <tr key={key} style={{ borderBottom: '1px solid rgba(var(--tint-rgb), 0.06)' }}>
                    <td style={{ padding: '0.75rem 0.85rem', fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--text-primary)', verticalAlign: 'top', whiteSpace: 'nowrap', position: 'sticky', left: 0, zIndex: 1, background: 'rgb(var(--dk-15-23-42))', borderRight: '1px solid rgba(var(--tint-rgb), 0.08)' }}>
                      {slot.label}
                    </td>
                    {visiblePitches.map(p => {
                      const cellGames = slot.games.filter(g => (g.pitch_label || '').trim() === p);
                      return (
                        <td key={p} style={{ padding: '0.55rem 0.65rem', verticalAlign: 'top', minWidth: '210px' }}>
                          {cellGames.length === 0 ? (
                            <div style={{ height: '54px', borderRadius: '8px', border: '1px dashed rgba(var(--tint-rgb), 0.08)', display: 'grid', placeItems: 'center', color: 'var(--text-muted)', opacity: 0.45 }}>
                              —
                            </div>
                          ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                              {cellGames.map(m => {
                                const isLive = m.status === 'live' || m.status === 'halftime';
                                const isHalf = m.status === 'halftime' || (m.status === 'live' && m.period === 'halftime');
                                const isDone = m.status === 'completed';
                                const isMine = myTeam !== 'all' && (m.home_team_name === myTeam || m.away_team_name === myTeam);
                                const stage = m.tournament_group || (m.tournament_stage ? STAGE_TITLES[m.tournament_stage] : '');
                                const inner = (
                                  <div
                                    style={{
                                      padding: '0.55rem 0.7rem',
                                      borderRadius: '9px',
                                      background: isMine
                                        ? 'rgba(var(--club-primary-rgb), 0.12)'
                                        : isLive
                                          ? 'rgba(239, 68, 68, 0.08)'
                                          : 'rgba(var(--dk-15-23-42), 0.65)',
                                      border: isLive
                                        ? '1px solid rgba(239, 68, 68, 0.5)'
                                        : isMine
                                          ? '1px solid rgba(var(--club-primary-rgb), 0.45)'
                                          : '1px solid rgba(var(--tint-rgb), 0.08)',
                                      boxShadow: isMine ? 'inset 3px 0 0 var(--club-primary)' : undefined,
                                    }}
                                  >
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', fontSize: '0.68rem', marginBottom: '0.35rem' }}>
                                      <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>{stage || 'Match'}</span>
                                      {isLive ? (
                                        <span style={{ color: 'var(--c-red)', fontWeight: 800 }}>
                                          {isHalf ? 'HT' : <><LiveMinute match={m} />&apos;</>}
                                        </span>
                                      ) : isDone ? (
                                        <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>{isWinnerOnly(m) ? 'Winner only' : 'FT'}</span>
                                      ) : m.status === 'cancelled' ? (
                                        <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>No result</span>
                                      ) : null}
                                    </div>
                                    {([
                                      [m.home_team_name, m.home_team_logo, isWinnerOnly(m) ? (m.winner_side === 'home' ? '✓' : '') : m.home_score],
                                      [m.away_team_name, m.away_team_logo, isWinnerOnly(m) ? (m.winner_side === 'away' ? '✓' : '') : m.away_score],
                                    ] as const).map(([name, logo, score], i) => (
                                      <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, fontSize: '0.78rem', lineHeight: 1.25, color: 'var(--text-primary)', marginTop: i ? '0.3rem' : 0 }}>
                                        <img loading="lazy" decoding="async" width={20} height={20} src={logo || DEFAULT_CREST} alt="" style={{ width: '20px', height: '20px', objectFit: 'contain', flexShrink: 0 }} />
                                        {/* Full name, wrapping between words: a cell is too narrow for a cut-off name to be readable */}
                                        <span style={{ flex: 1, minWidth: 0, overflowWrap: 'break-word', color: name === myTeam ? 'var(--club-ink)' : undefined }}>
                                          {name}
                                        </span>
                                        {(isDone || isLive) && (
                                          <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 800, flexShrink: 0, minWidth: '1.4rem', textAlign: 'center', padding: '0.05rem 0.3rem', borderRadius: '5px', background: 'rgba(var(--tint-rgb), 0.07)' }}>
                                            {score}
                                          </span>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                );
                                if (isAdmin && onSelectMatch) {
                                  return (
                                    <button key={m.id} type="button" onClick={() => onSelectMatch(m)} style={{ padding: 0, border: 0, background: 'none', textAlign: 'left', cursor: 'pointer', width: '100%' }}>
                                      {inner}
                                    </button>
                                  );
                                }
                                return linkToMatch ? (
                                  <Link key={m.id} href={matchPath(clubSlug, m)} style={{ textDecoration: 'none', color: 'inherit', display: 'block' }}>
                                    {inner}
                                  </Link>
                                ) : (
                                  <div key={m.id}>{inner}</div>
                                );
                              })}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })() : (
      /* Matches Grid */
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 360px), 1fr))',
          gap: '1rem',
        }}
      >
        {filteredMatches.map(match => {
          const isHalf = match.status === 'halftime' || (match.status === 'live' && match.period === 'halftime');
          const isLive = match.status === 'live' || match.status === 'halftime';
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
                  {match.pitch_label && <span>, {match.pitch_label}</span>}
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
                      {isHalf ? 'Half time' : <>Live <LiveMinute match={match} />&apos;</>}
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
                      {isWinnerOnly(match) ? 'Winner only' : 'Full time'}
                    </span>
                  )}
                  {!isLive && !isCompleted && (
                    <span className="text-muted">{match.status === 'cancelled' ? 'No result' : 'Upcoming'}</span>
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
                    <img className="ht-crest" loading="lazy" decoding="async" width={38} height={38}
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
                    {isCompleted && isWinnerOnly(match) ? (
                      <span className="ht-nores" data-tone="thru" aria-label={`${winnerOnlyName(match)} went through`}>{match.winner_side === 'home' ? '← Through' : 'Through →'}</span>
                    ) : isCompleted || isLive ? (
                      <div>
                        <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                          {match.home_score}–{match.away_score}
                        </div>
                        {match.home_penalty_score != null && match.away_penalty_score != null && (
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 700 }}>
                            {match.home_penalty_score}–{match.away_penalty_score} on pens
                          </div>
                        )}
                      </div>
                    ) : (
                      <div style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-muted)' }}>v</div>
                    )}
                  </div>

                  {/* Away Team */}
                  <div className="text-center">
                    <img className="ht-crest" loading="lazy" decoding="async" width={38} height={38}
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

                {/* Venue: only when the games aren't all at the same ground, or every card repeats it */}
                {manyVenues && <div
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
                </div>}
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
                  {match.tournament_group || (match.tournament_stage ? STAGE_TITLES[match.tournament_stage] || match.tournament_stage.replace(/_/g, ' ') : 'Match')}
                  {(match.tournament_stage || 'group') === 'group' && match.tournament_round ? `, round ${match.tournament_round}` : ''}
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
      )}
    </div>
  );
}
