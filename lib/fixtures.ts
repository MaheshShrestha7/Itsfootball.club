import { countsTowardClubRecord, type Match, type TournamentParticipant } from './supabase/types';
import { compareTournamentMatches } from './tournament-engine';
import { SITE_TIME_ZONE, zonedTimeToIso } from './dates';

type When = Pick<Match, 'match_date'> & { match_time?: string | null };

/** The real kick-off instant as ISO. Cup fixtures keep a bare date (midnight UTC) plus the venue's clock
 *  in match_time; those are read as that time in the club's zone. Anything else is match_date as saved. */
export function kickoffIso(m: When, zone: string = SITE_TIME_ZONE): string {
  if (!m.match_date || !m.match_time || hasKickoffTime(m)) return m.match_date;
  return zonedTimeToIso(m.match_date.slice(0, 10), m.match_time, zone) ?? m.match_date;
}

/** Kickoff as a timestamp, for sorting (0 when the date can't be read) */
export function kickoff(m: When, zone?: string): number {
  const t = Date.parse(kickoffIso(m, zone));
  return Number.isNaN(t) ? 0 : t;
}

export const soonestFirst = (a: When, b: When) => kickoff(a) - kickoff(b);
export const latestFirst = (a: When, b: When) => kickoff(b) - kickoff(a);

type ResultRow = Pick<Match, 'status' | 'match_date' | 'is_club_home' | 'home_score' | 'away_score' | 'home_penalty_score' | 'away_penalty_score' | 'match_type' | 'tournament_id'>;

/** Finished games that count for the club's record, newest first */
const decided = <M extends ResultRow>(matches: M[]) =>
  matches.filter(m => m.status === 'completed' && clubResult(m).outcome).sort(latestFirst);

/** The last few results as W/D/L, oldest first so the newest sits on the right (form guides read that way) */
export const teamForm = (matches: ResultRow[], count = 5): ClubOutcome[] =>
  decided(matches).slice(0, count).map(m => clubResult(m).outcome!).reverse();

/** The newest finished game that counts */
export const latestResult = <M extends ResultRow>(matches: M[]): M | undefined => decided(matches)[0];

/** A team's record for one season. A game with no season saved belongs to the season asked for,
 *  as on the player page. */
export function teamRecord(matches: (ResultRow & Pick<Match, 'season'>)[], season: string) {
  const inSeason = decided(matches).filter(m => (m.season || season) === season);
  const count = (o: ClubOutcome) => inSeason.filter(m => clubResult(m).outcome === o).length;
  return { played: inSeason.length, won: count('W'), drawn: count('D'), lost: count('L') };
}

/** Whether the club's own players take part: every match outside a tournament, and tournament
 *  matches unless both sides are invited (external) teams. A club hosting a cup between other
 *  clubs shouldn't list those games as its own fixtures or ask its players to RSVP for them.
 *  An entry under the club's own name ("Yeti FC" for Yeti Football Club) counts as the club.
 *  When the entries aren't known (not loaded yet), the match counts; a knockout slot ("Winner of
 *  SF1") counts only when the club has an entry of its own in that tournament. */
export function clubPlaysIn(
  m: Pick<Match, 'tournament_id' | 'home_team_name' | 'away_team_name'>,
  participants: Pick<TournamentParticipant, 'tournament_id' | 'team_type' | 'name'>[],
  clubName: string,
): boolean {
  if (!m.tournament_id) return true;
  const norm = (s?: string | null) => (s || '').trim().toLowerCase().replace(/\bfootball club\b/g, 'fc').replace(/\s+/g, ' ');
  const club = norm(clubName);
  const entries = participants.filter(p => p.tournament_id === m.tournament_id);
  const isOurs = (p: (typeof entries)[number]) => p.team_type !== 'external' || norm(p.name) === club;
  // A cup the club only hosts: none of its games, filled knockout slots or not, are the club's
  if (entries.length > 0 && !entries.some(isOurs)) return false;
  const external = new Set(entries.filter(p => !isOurs(p)).map(p => norm(p.name)));
  const isExternal = (name: string) => external.has(norm(name));
  return !(isExternal(m.home_team_name) && isExternal(m.away_team_name));
}

export type MatchKind = 'club' | 'tournament' | 'inhouse';

/** Which Match Centre list a game sits in: a game in one of the club's tournaments (whoever plays),
 *  two of the club's own teams against each other, or a game against another club (league, cup or
 *  friendly; a cup game typed in by hand without a tournament is one of these too). */
export function matchKind(m: Pick<Match, 'tournament_id' | 'match_type'>): MatchKind {
  if (m.tournament_id) return 'tournament';
  return m.match_type === 'internal' ? 'inhouse' : 'club';
}

/** The games fans see as the club's fixtures (home page hero, Next Match, Fixtures, a pass's next
 *  game): in-house games between two of the club's own sides are for the squad, so they're left out,
 *  unless `all` (the club's whole list) has nothing else, as for a club that only plays in-house. */
export function publicFixtures<M extends Pick<Match, 'tournament_id' | 'match_type'>>(games: M[], all: M[] = games): M[] {
  return all.some(m => matchKind(m) !== 'inhouse') ? games.filter(m => matchKind(m) !== 'inhouse') : games;
}

/** The games a coach gets ready for (Availability, Lineup Draft): not yet played, not more than a day
 *  past kick-off (one left on "upcoming" after its day), and only games the club's own players are in */
export function prepFixtures<M extends Match>(
  matches: M[],
  participants: Pick<TournamentParticipant, 'tournament_id' | 'team_type' | 'name'>[],
  clubName: string,
  now = Date.now(),
): M[] {
  return matches
    .filter(m => m.status === 'upcoming' && kickoff(m) >= now - 86400000 && clubPlaysIn(m, participants, clubName))
    // Tournament games share a date and keep their kick-off in match_time
    .sort((a, b) => soonestFirst(a, b) || (a.match_time || '').localeCompare(b.match_time || ''));
}

/** One of the club's teams on one tournament day: the unit a coach asks availability and picks a
 *  line-up for, instead of game by game */
export interface TournamentTeamGroup<M extends Match = Match> {
  key: string;
  tournamentId: string;
  participant: TournamentParticipant;
  /** Its games, in playing order */
  games: M[];
}

/** The side a tournament team plays on in one of its games */
export const teamSideIn = (m: Pick<Match, 'home_team_name' | 'away_team_name'>, teamName: string): 'home' | 'away' =>
  m.home_team_name.trim().toLowerCase() === teamName.trim().toLowerCase() ? 'home' : 'away';

/** The club's own (internal) teams in each tournament, each with its games from `games` */
export function tournamentTeamGroups<M extends Match>(games: M[], participants: TournamentParticipant[]): TournamentTeamGroup<M>[] {
  const norm = (s: string) => s.trim().toLowerCase();
  const groups: TournamentTeamGroup<M>[] = [];
  for (const p of participants) {
    if (p.team_type !== 'internal') continue;
    const own = games
      .filter(m => m.tournament_id === p.tournament_id && (norm(m.home_team_name) === norm(p.name) || norm(m.away_team_name) === norm(p.name)))
      .sort(compareTournamentMatches);
    if (own.length) groups.push({ key: `${p.tournament_id}:${p.id}`, tournamentId: p.tournament_id, participant: p, games: own });
  }
  return groups.sort((a, b) => soonestFirst(a.games[0], b.games[0]) || compareTournamentMatches(a.games[0], b.games[0]) || a.participant.name.localeCompare(b.participant.name));
}

/** A fixture's cup: the games of its event (an outside cup) for the same team, soonest first.
 *  Just the one game when it isn't linked to an event. */
export function cupGames<M extends Pick<Match, 'id' | 'event_id' | 'team_id' | 'match_date'>>(games: M[], m: M): M[] {
  if (!m.event_id) return [m];
  const own = games.filter(g => g.event_id === m.event_id && (g.team_id || null) === (m.team_id || null));
  if (!own.some(g => g.id === m.id)) own.push(m);
  return own.sort(soonestFirst);
}

/** The fixture an admin page should open on: the live one (unless `skipLive`, for pages about the
 *  next game such as availability), else the club's next fixture, else its latest result (and only
 *  then other teams' tournament games). */
export function defaultFixture<M extends Match>(
  matches: M[],
  participants: Pick<TournamentParticipant, 'tournament_id' | 'team_type' | 'name'>[],
  clubName: string,
  { skipLive = false, preferClubGames = false }: { skipLive?: boolean; preferClubGames?: boolean } = {},
): M | undefined {
  const live = matches.find(m => m.status === 'live' || m.status === 'halftime');
  if (live && !skipLive) return live;
  const ours = matches.filter(m => clubPlaysIn(m, participants, clubName));
  const upcoming = ours.filter(m => m.status === 'upcoming').sort(soonestFirst);
  // A match left on "upcoming" after its day (never updated) shouldn't win over the real next one
  const dayAgo = Date.now() - 86400000;
  // Availability and Lineup Draft open on a game against another club (or a cup) before a training game
  const pool = preferClubGames && upcoming.some(m => matchKind(m) !== 'inhouse') ? upcoming.filter(m => matchKind(m) !== 'inhouse') : upcoming;
  const next = pool.find(m => kickoff(m) >= dayAgo) || pool[0];
  if (next) return next;
  return live || ours.filter(m => m.status === 'completed').sort(latestFirst)[0] || [...matches].sort(latestFirst)[0];
}

export type ClubOutcome = 'W' | 'D' | 'L';

/** A finished match from the club's side: its own score first, the opponent's second, and W/D/L.
 *  Level games decided on penalties count as a win or loss. Internal and tournament matches
 *  (is_club_home is true whoever plays there) have no outcome and keep home-away order. */
export function clubResult(
  m: Pick<Match, 'is_club_home' | 'home_score' | 'away_score' | 'home_penalty_score' | 'away_penalty_score' | 'match_type' | 'tournament_id'>,
): { us: number; them: number; outcome: ClubOutcome | null; onPens: boolean } {
  const home = m.is_club_home !== false;
  const us = (home ? m.home_score : m.away_score) ?? 0;
  const them = (home ? m.away_score : m.home_score) ?? 0;
  if (!countsTowardClubRecord(m)) return { us: m.home_score ?? 0, them: m.away_score ?? 0, outcome: null, onPens: false };
  if (us !== them) return { us, them, outcome: us > them ? 'W' : 'L', onPens: false };
  const pUs = home ? m.home_penalty_score : m.away_penalty_score;
  const pThem = home ? m.away_penalty_score : m.home_penalty_score;
  if (pUs != null && pThem != null && pUs !== pThem) return { us, them, outcome: pUs > pThem ? 'W' : 'L', onPens: true };
  return { us, them, outcome: 'D', onPens: false };
}

export const OUTCOME_LABEL: Record<ClubOutcome, string> = { W: 'Win', D: 'Draw', L: 'Loss' };

/** Whether match_date is the kickoff instant. Tournament fixtures store just the date (or midnight
 *  UTC) with the local time in match_time, the same rule as matchTimes() in lib/calendar.ts. */
export function hasKickoffTime(m: When): boolean {
  if (!m.match_date || /^\d{4}-\d{2}-\d{2}$/.test(m.match_date)) return false;
  const d = new Date(m.match_date);
  if (Number.isNaN(d.getTime())) return false;
  return !(m.match_time && d.getUTCHours() === 0 && d.getUTCMinutes() === 0);
}
