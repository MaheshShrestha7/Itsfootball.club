'use client';

// The age group switch on a tournament (public page and admin screen): one pill track, a club-colour thumb
// that glides to the age group you tap, a red count of live games, and one line saying what you are on.
import React, { useState } from 'react';
import Link from 'next/link';
import type { Match, Tournament, TournamentParticipant } from '@/lib/supabase/types';
import { ageGroupFamily, ageGroupLabel, kickoffLabel } from '@/lib/hosted-tournaments';
import '@/components/tournament/hosted.css';

const isLive = (m: Match) => m.status === 'live' || m.status === 'halftime';
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "12 teams, 3 games live now" (public) or "12 teams, 18 of 30 games played" (admin), from the age group's own rows */
export function ageGroupSummary(t: Tournament, matches: Match[], participants: TournamentParticipant[], admin: boolean): string {
  const games = matches.filter(m => m.tournament_id === t.id);
  const teams = plural(participants.filter(p => p.tournament_id === t.id).length, 'team');
  const live = games.filter(isLive).length;
  const played = games.filter(m => m.status === 'completed').length;
  if (live) return `${teams}, ${plural(live, 'game')} live now`;
  if (!games.length) return admin ? `${teams}, draw not made yet` : teams;
  if (played === games.length) return `${teams}, finished`;
  if (admin) return `${teams}, ${played} of ${games.length} games played`;
  const next = games.filter(m => m.status === 'upcoming')
    .sort((a, b) => `${a.match_date}${a.match_time}`.localeCompare(`${b.match_date}${b.match_time}`))[0];
  return next ? `${teams}, ${played ? 'next' : 'first'} game ${kickoffLabel(next)}` : teams;
}

/** The "Showing <age group>: ..." line on its own, for the public page where the slider sits on the hero's edge */
export function AgeGroupCaption({ tournaments, tournament, matches, participants }: {
  tournaments: Tournament[]; tournament: Tournament; matches: Match[]; participants: TournamentParticipant[];
}) {
  if (ageGroupFamily(tournaments, tournament).length < 2) return null;
  return <span className="ht-agsl-cap">Showing <b>{ageGroupLabel(tournament)}</b>: {ageGroupSummary(tournament, matches, participants, false)}</span>;
}

export default function AgeGroupSlider({ tournaments, tournament, matches, participants, href, admin = false, caption = true }: {
  tournaments: Tournament[];
  tournament: Tournament;
  matches: Match[];
  participants: TournamentParticipant[];
  href: (t: Tournament) => string;
  admin?: boolean;
  /** false: the line under the track is shown elsewhere (AgeGroupCaption) */
  caption?: boolean;
}) {
  const family = ageGroupFamily(tournaments, tournament);
  const current = Math.max(0, family.findIndex(t => t.id === tournament.id));
  // Set on tap so the thumb glides while the next age group loads
  const [picked, setPicked] = useState<number | null>(null);
  if (family.length < 2) return null;
  const at = picked ?? current;
  const shown = family[at];
  return (
    <div className="ht-agsl">
      <span className="ht-agsl-label" id="ht-agsl-label">Age group</span>
      <nav className={`ht-agsl-track${family.length > 2 ? ' is-many' : ''}`} aria-labelledby="ht-agsl-label"
        style={{ '--n': family.length, '--i': at } as React.CSSProperties}>
        <span className="ht-agsl-thumb" aria-hidden="true" />
        {family.map((t, i) => {
          const live = matches.filter(m => m.tournament_id === t.id && isLive(m)).length;
          return (
            <Link key={t.id} href={href(t)} className="ht-agsl-opt" aria-current={i === at ? 'page' : undefined} onClick={() => setPicked(i)}>
              {ageGroupLabel(t)}
              {live > 0 && <span className="ht-agsl-live" title={`${plural(live, 'game')} live now`}>{live}</span>}
            </Link>
          );
        })}
      </nav>
      {caption && <span key={shown.id} className="ht-agsl-cap">
        {admin ? 'Managing' : 'Showing'} <b>{ageGroupLabel(shown)}</b>: {ageGroupSummary(shown, matches, participants, admin)}
      </span>}
    </div>
  );
}
