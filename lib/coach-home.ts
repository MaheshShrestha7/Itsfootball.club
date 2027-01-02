// Coach home (Admin > Coach area): one team's next game, next training and what is left to do after the last ones
import type { ClubEvent, ClubTeam, Match, PlayerAvailability, TournamentParticipant } from './supabase/types';
import { clubPlaysIn, kickoff } from './fixtures';
import { isTeamFixture, teamOfMatch } from './teams';

const HOUR = 3600000, DAY = 24 * HOUR;

/** What tells a cup game the club plays in from one it only hosts: the cups' entries and the club's name */
export interface CupSide { participants: Pick<TournamentParticipant, 'tournament_id' | 'team_type' | 'name'>[]; clubName: string }

/**
 * A game of the team's: its own fixtures (not in-house games), and cup games the club itself plays in, never the
 * other teams' games in a cup it only hosts. A cup game counts for the team it names, or for the club's main team.
 */
function isTeamGame(m: Match, team: ClubTeam | undefined, teams: ClubTeam[], cup: CupSide): boolean {
  if (m.tournament_id) {
    if (!clubPlaysIn(m, cup.participants, cup.clubName)) return false;
    return !team || (m.team_id ? m.team_id === team.id : team.is_default || teams.length <= 1);
  }
  return isTeamFixture(m) && (!team || teamOfMatch(m, teams)?.id === team.id);
}
const forTeam = (e: ClubEvent, team: ClubTeam | undefined) => !team || !e.team_id || e.team_id === team.id;

/** The team's next game (see isTeamGame), a game on now included */
export function nextGame(matches: Match[], clubId: string, team: ClubTeam | undefined, teams: ClubTeam[], now: number, cup: CupSide): Match | undefined {
  return matches
    .filter(m => m.club_id === clubId && ['upcoming', 'live', 'halftime'].includes(m.status)
      && kickoff(m) >= now - 3 * HOUR && isTeamGame(m, team, teams, cup))
    .sort((a, b) => kickoff(a) - kickoff(b) || (a.match_time || '').localeCompare(b.match_time || ''))[0];
}

/** The next training session for the team (a session for the whole club counts too), one on now included */
export function nextTraining(events: ClubEvent[], clubId: string, team: ClubTeam | undefined, now: number): ClubEvent | undefined {
  return events
    .filter(e => e.club_id === clubId && e.category === 'training' && Date.parse(e.end_time || e.start_time) >= now - HOUR && forTeam(e, team))
    .sort((a, b) => a.start_time.localeCompare(b.start_time))[0];
}

/** The team's finished games in the last `days` days, latest first */
export function recentGames(matches: Match[], clubId: string, team: ClubTeam | undefined, teams: ClubTeam[], now: number, cup: CupSide, days = 14): Match[] {
  return matches
    .filter(m => m.club_id === clubId && m.status === 'completed' && kickoff(m) >= now - days * DAY && kickoff(m) <= now && isTeamGame(m, team, teams, cup))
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
