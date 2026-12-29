// Coach home (Admin > Coach area): one team's next game, next training and what is left to do after the last ones
import type { ClubEvent, ClubTeam, Match, PlayerAvailability } from './supabase/types';
import { kickoff } from './fixtures';
import { isTeamFixture, teamOfMatch } from './teams';

const HOUR = 3600000, DAY = 24 * HOUR;
const onTeam = (m: Match, team: ClubTeam | undefined, teams: ClubTeam[]) => !team || teamOfMatch(m, teams)?.id === team.id;
const forTeam = (e: ClubEvent, team: ClubTeam | undefined) => !team || !e.team_id || e.team_id === team.id;

/** The team's next game: its own fixtures (not tournament or in-house games), a game on now included.
 *  shortcut: tournament games are left out; add them when coaches ask for a cup day here. */
export function nextGame(matches: Match[], clubId: string, team: ClubTeam | undefined, teams: ClubTeam[], now: number): Match | undefined {
  return matches
    .filter(m => m.club_id === clubId && ['upcoming', 'live', 'halftime'].includes(m.status) && isTeamFixture(m)
      && kickoff(m) >= now - 3 * HOUR && onTeam(m, team, teams))
    .sort((a, b) => kickoff(a) - kickoff(b))[0];
}

/** The next training session for the team (a session for the whole club counts too), one on now included */
export function nextTraining(events: ClubEvent[], clubId: string, team: ClubTeam | undefined, now: number): ClubEvent | undefined {
  return events
    .filter(e => e.club_id === clubId && e.category === 'training' && Date.parse(e.end_time || e.start_time) >= now - HOUR && forTeam(e, team))
    .sort((a, b) => a.start_time.localeCompare(b.start_time))[0];
}

/** The team's finished games in the last `days` days, latest first */
export function recentGames(matches: Match[], clubId: string, team: ClubTeam | undefined, teams: ClubTeam[], now: number, days = 14): Match[] {
  return matches
    .filter(m => m.club_id === clubId && m.status === 'completed' && isTeamFixture(m) && kickoff(m) >= now - days * DAY && kickoff(m) <= now && onTeam(m, team, teams))
    .sort((a, b) => kickoff(b) - kickoff(a));
}

/** Training that has started in the last `days` days, latest first */
export function recentTraining(events: ClubEvent[], clubId: string, team: ClubTeam | undefined, now: number, days = 7): ClubEvent[] {
  return events
    .filter(e => e.club_id === clubId && e.category === 'training' && Date.parse(e.start_time) <= now && Date.parse(e.start_time) >= now - days * DAY && forTeam(e, team))
    .sort((a, b) => b.start_time.localeCompare(a.start_time));
}

/** How the squad answered for one game: in, out, maybe and no answer yet */
export function answers(squadIds: string[], rows: PlayerAvailability[], matchId: string) {
  const said = new Map(rows.filter(r => r.match_id === matchId).map(r => [r.member_id, r.status]));
  const count = (s: string | undefined) => squadIds.filter(id => (said.get(id) === 'pending' ? undefined : said.get(id)) === s).length;
  return { in: count('available'), out: count('unavailable'), maybe: count('maybe'), none: count(undefined) };
}
