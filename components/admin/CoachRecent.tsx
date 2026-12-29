'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useClub } from '@/lib/club-context';
import { DATE_LOCALE } from '@/lib/dates';
import { kickoff } from '@/lib/fixtures';
import { fixtureLabel } from '@/lib/fixture-label';
import { recentGames, recentTraining } from '@/lib/coach-home';
import type { Club } from '@/lib/supabase/types';

const day = (ms: number) => new Date(ms).toLocaleDateString(DATE_LOCALE, { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * Notes home and Match review opened from the Coach area menu, with no session or game picked yet: the
 * last two weeks' training and finished games to pick from. `notes` lists both, `review` games only.
 */
export default function CoachRecent({ club, kind }: { club: Club; kind: 'notes' | 'review' }) {
  const { matches, events, tournamentParticipants } = useClub();
  const [now, setNow] = useState(0);
  useEffect(() => setNow(Date.now()), []);
  if (!now) return null;
  const base = `/${club.slug}/admin`;
  const games = recentGames(matches, club.id, undefined, [], now, { participants: tournamentParticipants, clubName: club.name }, kind === 'review' ? 30 : 14);
  const sessions = kind === 'notes' ? recentTraining(events, club.id, undefined, now, 14) : [];
  const items = [
    ...sessions.map(e => ({ key: e.id, at: Date.parse(e.start_time), text: e.title, href: `${base}/notes?event=${e.id}` })),
    ...games.map(m => ({ key: m.id, at: kickoff(m), text: fixtureLabel(m, club.name).split(' · ')[0], href: kind === 'notes' ? `${base}/notes?match=${m.id}` : `${base}/match-center/review?match=${m.id}` })),
  ].sort((a, b) => b.at - a.at).slice(0, 10);
  if (!items.length) return <p>{kind === 'notes' ? 'No training or finished games in the last two weeks.' : 'No finished games in the last month.'}</p>;
  return (
    <ul className="tb-plays coach-recent">
      {items.map(i => (
        <li key={i.key}>
          <span><b>{i.text}</b><small>{day(i.at)}</small></span>
          <Link href={i.href} className="btn btn-secondary btn-sm">{kind === 'notes' ? 'Write notes' : 'Review'}</Link>
        </li>
      ))}
    </ul>
  );
}
