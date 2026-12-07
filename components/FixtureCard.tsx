'use client';

import React from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { Match } from '@/lib/supabase/types';
import { clubResult, hasKickoffTime } from '@/lib/fixtures';
import { matchPath } from '@/lib/slugs';
import { isAwaitingResult } from '@/lib/club-lists';
import { DEFAULT_CREST, crestFallbackRef, crestOnError } from '@/lib/crest';
import LocalTime from '@/components/LocalTime';
import ResultChip from '@/components/ResultChip';
import MatchGlideLink from '@/components/MatchGlideLink';
import { KickoffTime } from '@/components/MatchdayStrip';
import { useGroundPath } from '@/lib/use-ground-path';

const SHORT_DATE = { weekday: 'short', day: 'numeric', month: 'short' } as const;

/** "Ground, Pitch 1" with pitch_label "Pitch 1" is the same ground: the pitch shows in the score box */
export function groundOf(m: Pick<Match, 'venue' | 'pitch_label'>) {
  const v = (m.venue || '').trim();
  const pitch = (m.pitch_label || '').trim();
  return pitch && v.toLowerCase().endsWith(`, ${pitch.toLowerCase()}`) ? v.slice(0, -(pitch.length + 2)).trim() : v;
}

/**
 * One game as a card (club home Fixtures & results, /club/fixtures): the date and details on top with W/D/L,
 * then home crest and name | a score box (score or kick-off, its state, the pitch) | away crest and name.
 * The whole card opens the match page.
 */
export default function FixtureCard({ match, clubSlug, club, hideScore, meta, cup, adminLink }: {
  match: Match;
  /** The club whose site the match page opens on (a host club, for our games in its cup) */
  clubSlug: string;
  club: { name: string; short_name?: string | null; logo_url?: string | null };
  hideScore: boolean;
  /** "Competition, ground, team", already joined */
  meta?: string;
  /** The tournament's page and how many games it has, for a card standing in for the whole cup */
  cup?: { href: string; games: number };
  /** Admins see an Availability link on upcoming games */
  adminLink?: string;
}) {
  const clubNames = new Set([club.name, club.short_name].filter(Boolean).map(s => s!.toLowerCase()));
  // In a tournament or an in-house game is_club_home says nothing about which side is ours: go by name only
  const byNameOnly = !!match.tournament_id || match.match_type === 'internal';
  const isUs = (side: 'home' | 'away') =>
    (!byNameOnly && (side === 'home' ? match.is_club_home : !match.is_club_home))
    || clubNames.has((side === 'home' ? match.home_team_name : match.away_team_name).toLowerCase());
  const isLive = match.status === 'live' || match.status === 'halftime';
  const hasScore = (match.status === 'completed' || isLive) && !hideScore;
  const outcome = match.status === 'completed' && !hideScore ? clubResult(match).outcome : null;
  const homeLost = hasScore && match.home_score < match.away_score;
  const awayLost = hasScore && match.away_score < match.home_score;
  const boxState = isLive ? 'Live'
    : match.status === 'postponed' ? 'Postponed'
    : match.status === 'cancelled' ? 'Cancelled'
    : match.status === 'completed' ? 'Full time'
    : isAwaitingResult(match) ? 'Result to come'
    : '';
  const timeKnown = hasKickoffTime(match) || !!match.match_time;
  // A linked ground guide turns the ground's name in the meta line into a link to its page
  const groundHref = useGroundPath(match.ground_id);
  const ground = groundOf(match);
  const at = groundHref && ground && meta ? meta.indexOf(ground) : -1;
  const metaNode = at < 0 ? meta : <>{meta!.slice(0, at)}<Link href={groundHref!} className="ground-link">{ground}</Link>{meta!.slice(at + ground.length)}</>;

  const team = (side: 'home' | 'away') => {
    const us = isUs(side);
    // Our crest stands in on our side when the fixture has none; anyone else gets the plain shield
    const crest = (side === 'home' ? match.home_team_logo : match.away_team_logo) || (us ? club.logo_url : '') || DEFAULT_CREST;
    return (
      <div className={`fx-m-team is-${side}${us ? ' is-us' : ''}${(side === 'home' ? homeLost : awayLost) ? ' is-loser' : ''}`}>
        <img className="fx-m-crest" src={crest} alt="" width={40} height={40} loading="lazy" decoding="async"
          ref={crestFallbackRef} onError={crestOnError} />
        <span className="fx-m-name">{side === 'home' ? match.home_team_name : match.away_team_name}</span>
      </div>
    );
  };

  return (
    // data-glide-card: opening the match glides this card into the match page's scoreboard (MatchGlideLink)
    <div data-glide-card className="fx-m-row">
      <div className="fx-m-top">
        <span className="fx-m-when">
          <strong>{match.match_date ? <LocalTime value={match.match_date} options={SHORT_DATE} /> : 'Date TBC'}</strong>
          {meta && <span>{metaNode}</span>}
          {cup && cup.games > 1 && <Link href={cup.href} className="fx-m-cup">All {cup.games} games</Link>}
        </span>
        <div className="fx-m-right">
          {adminLink && match.status === 'upcoming' && <Link href={adminLink} className="fx-admin">Availability</Link>}
          {outcome && <ResultChip outcome={outcome} />}
          <MatchGlideLink
            matchId={match.id}
            href={matchPath(clubSlug, match)}
            className="fx-b-link"
            aria-label={`${match.home_team_name} vs ${match.away_team_name}, ${match.status === 'completed' ? 'Match report' : isLive ? 'Follow live' : 'Match preview'}`}
          >
            <ChevronRight size={16} aria-hidden="true" />
          </MatchGlideLink>
        </div>
      </div>
      <div className="fx-m-body">
        {team('home')}
        <div className={`fx-m-box${isLive ? ' is-live' : ''}${match.status === 'postponed' || match.status === 'cancelled' ? ' is-warn' : ''}`}>
          {hasScore ? (
            <span data-glide-score className="fx-m-score">
              <span className={homeLost ? 'is-loser' : undefined}>{match.home_score}</span>
              <span className="fx-m-dash" aria-hidden="true">-</span>
              <span className={awayLost ? 'is-loser' : undefined}>{match.away_score}</span>
            </span>
          ) : match.status === 'completed' && hideScore ? (
            <span className="fx-m-score" aria-label="Score not shown">-</span>
          ) : (
            <span className="fx-m-time">{timeKnown ? <KickoffTime m={match} /> : 'TBC'}</span>
          )}
          {boxState && <small className="fx-m-state">{boxState}</small>}
          {match.pitch_label && <small className="fx-m-pitch">{match.pitch_label}</small>}
        </div>
        {team('away')}
      </div>
    </div>
  );
}
