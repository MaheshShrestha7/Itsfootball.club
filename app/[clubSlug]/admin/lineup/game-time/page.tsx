'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { useClub } from '@/lib/club-context';
import type { MatchStatLine } from '@/lib/match-stats';
import { gameTimeRows } from '@/lib/sub-plan';
import { clubTeamsOf, teamOfMatch } from '@/lib/teams';
import { loadStatLines } from '@/lib/use-match-reviews';

/** Lineup workbench > Game time: a team's minutes this season from the saved player stats, lowest a game first */
export default function GameTimePage({ params, searchParams }: {
  params: Promise<{ clubSlug: string }>;
  searchParams: Promise<{ team?: string }>;
}) {
  const { clubSlug } = use(params);
  const { team: teamId } = use(searchParams);
  const router = useRouter();
  const { clubs, selectClubBySlug, clubTeams, matches, members, getActiveSeason } = useClub();
  const club = selectClubBySlug(clubSlug) || clubs[0];
  const teams = clubTeamsOf(clubTeams, club.id);
  const team = teams.find(t => t.id === teamId) || teams[0];
  const season = getActiveSeason(club.id)?.name;
  const games = matches.filter(m => m.club_id === club.id && m.status === 'completed' && (!season || m.season === season) && teamOfMatch(m, clubTeams)?.id === team?.id);
  const key = games.map(g => g.id).sort().join(',');
  const [got, setGot] = useState<{ key: string; lines: Record<string, MatchStatLine[]> } | null>(null);
  useEffect(() => {
    let live = true;
    void loadStatLines(key ? key.split(',') : []).then(lines => { if (live) setGot({ key, lines }); });
    return () => { live = false; };
  }, [key]);
  const lines = got?.key === key ? got.lines : null;

  const player = (id: string) => members.find(m => m.id === id);
  const keeper = (id: string) => player(id)?.player_position === 'GK';
  const rows = lines ? gameTimeRows(games, lines, keeper).filter(r => player(r.member_id)) : [];
  const counted = lines ? games.filter(g => lines[g.id]?.some(l => l.minutes > 0)).length : 0;

  return (
    <div className="roll-page">
      <Link href={`/${club.slug}/admin/lineup/draft`} className="rv-crumb safety-back"><ArrowLeft size={14} aria-hidden="true" /> Lineup workbench</Link>
      <h1>{team ? `${team.name} game time` : 'Game time'}</h1>
      <p className="roll-when">{season ? `${season} season, ` : ''}{counted} game{counted === 1 ? '' : 's'}. Lowest minutes a game first</p>
      {teams.length > 1 && (
        <label className="form-group sp-team"><span className="form-label">Team</span>
          <select data-view-ok className="form-select" value={team?.id} onChange={e => router.replace(`/${club.slug}/admin/lineup/game-time?team=${e.target.value}`)}>
            {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
      )}
      {!lines ? <p role="status">Loading the minutes…</p> : !rows.length ? (
        <div className="admin-panel admin-empty"><p>No minutes yet. They come from the player stats you save after a game that had a line-up or a sub plan.</p></div>
      ) : (
        <>
          <div className="glass-panel sp-panel">
            <table className="sp-table">
              <thead><tr><th scope="col">Player</th><th scope="col">Games</th><th scope="col">Minutes</th><th scope="col">A game</th></tr></thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.member_id}>
                    <th scope="row">{player(r.member_id)!.full_name}{keeper(r.member_id) && <small>Keeper</small>}</th>
                    <td>{r.games}</td>
                    <td>{r.minutes}</td>
                    <td className={r.low ? 'is-low' : undefined}>{Math.round(r.average)}{r.low && <span className="sr-only">, low</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="roll-when">{rows.some(r => r.low) ? 'Amber is well under what the rest of the team gets. ' : ''}Coaches and club admins only. Players and parents don&apos;t see this list.</p>
        </>
      )}
    </div>
  );
}
