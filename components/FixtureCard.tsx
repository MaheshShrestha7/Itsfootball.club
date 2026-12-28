'use client';

import React from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { Match } from '@/lib/supabase/types';
import { clubResult, hasKickoffTime } from '@/lib/fixtures';
import { matchPath } from '@/lib/slugs';
import { isAwaitingResult } from '@/lib/club-lists';
import { isWinnerOnly } from '@/lib/tournament-engine';
import { DEFAULT_CREST, crestFallbackRef, crestOnError, hasCrest } from '@/lib/crest';
import LocalTime from '@/components/LocalTime';
import ResultChip from '@/components/ResultChip';
import MatchGlideLink from '@/components/MatchGlideLink';
import { KickoffTime } from '@/components/MatchdayStrip';
import { useGroundPath } from '@/lib/use-ground-path';
import { SITE_URL } from '@/lib/slugs';
import { findClubLink } from '@/lib/club-links';
import { useClubLinks } from '@/components/ClubLinksProvider';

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
  // A knockout game saved with only its winner has no score to show: its stored 0-0 isn't the result
  const winnerOnly = isWinnerOnly(match);
  const hasScore = (match.status === 'completed' || isLive) && !hideScore && !winnerOnly;
  const outcome = match.status === 'completed' && !hideScore ? clubResult(match).outcome : null;
  const homeLost = hasScore ? match.home_score < match.away_score : winnerOnly && !hideScore && match.winner_side === 'away';
  const awayLost = hasScore ? match.away_score < match.home_score : winnerOnly && !hideScore && match.winner_side === 'home';
  const boxState = isLive ? 'Live'
    : match.status === 'postponed' ? 'Postponed'
    // A cup game closed without a score was played, not called off (the tournament pages say the same)
    : match.status === 'cancelled' ? (match.tournament_id ? 'No result' : 'Cancelled')
    : winnerOnly && !hideScore ? 'Score not saved'
    : match.status === 'completed' ? 'Full time'
    : isAwaitingResult(match) ? 'Result to come'
    : '';
  const timeKnown = hasKickoffTime(match) || !!match.match_time;
  // A linked ground guide turns the ground's name in the meta line into a link to its page
  const groundHref = useGroundPath(match.ground_id);
  const ground = groundOf(match);
  const at = groundHref && ground && meta ? meta.indexOf(ground) : -1;
  const metaNode = at < 0 ? meta : <>{meta!.slice(0, at)}<Link href={groundHref!} className="ground-link">{ground}</Link>{meta!.slice(at + ground.length)}</>;

  const clubLinks = useClubLinks();
  const team = (side: 'home' | 'away') => {
    const us = isUs(side);
    const name = side === 'home' ? match.home_team_name : match.away_team_name;
    // A side that is a club on the site links to its club page (full address, so it works on a club's own domain).
    // In-house games are the club's own sides; the admin-picked opponent club only applies to the other side.
    // Our own side never links (isUs); a host club's side in its cup does, so no club is left out here.
    const linked = us || match.match_type === 'internal' ? null
      : findClubLink(clubLinks, '', name, (side === 'home') !== match.is_club_home && !byNameOnly ? match.opponent_club_id : null);
    // Our crest stands in on our side when the fixture has none, a linked club's own crest on theirs; anyone else gets the short-name shield
    const own = side === 'home' ? match.home_team_logo : match.away_team_logo;
    const crest = [own, us ? club.logo_url : linked?.logo_url].find(hasCrest) || own || (us ? club.logo_url : null) || DEFAULT_CREST;
    return (
      <div className={`fx-m-team is-${side}${us ? ' is-us' : ''}${(side === 'home' ? homeLost : awayLost) ? ' is-loser' : ''}`}>
        <img className="fx-m-crest" src={crest} alt="" width={40} height={40} loading="lazy" decoding="async"
          ref={crestFallbackRef} onError={crestOnError} />
        {linked
          ? <Link href={`${SITE_URL}/${linked.slug}`} className="fx-m-name fx-m-club" title={`${linked.name} club page`}>{name}</Link>
          : <span className="fx-m-name">{name}</span>}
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
          ) : match.status === 'completed' ? (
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
