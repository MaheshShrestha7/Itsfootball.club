// ==============================================================================
// itsfootball.club: Soccer Tournament Engine (Challonge Parity for Football)
// ==============================================================================

import {
  Tournament,
  TournamentParticipant,
  TournamentStanding,
  Match,
  MatchEvent,
  ClubMember,
  InternalTeam,
  TieBreaker
} from './supabase/types';
import { DEFAULT_CREST } from '@/lib/crest';
import { stableId } from './ids';
import { DATE_LOCALE } from './dates';
import { packKickoffs } from './hosted-tournaments';
import { validHalfMinutes, fullMinutes } from './match-length';

/** One name per format, the same on every tournament screen */
export const FORMAT_NAMES: Record<string, string> = {
  knockout: 'Knockout cup',
  league: 'League',
  group_knockout: 'Groups, then knockouts',
};
export const formatName = (format?: string | null) => FORMAT_NAMES[format || ''] || FORMAT_NAMES.group_knockout;

// Human-readable stage titles
export const STAGE_TITLES: Record<string, string> = {
  group: 'Group stage',
  round_of_32: 'Round of 32',
  round_of_16: 'Round of 16',
  quarter_final: 'Quarter-finals',
  semi_final: 'Semi-finals',
  final: 'Final',
  third_place: 'Third place play-off',
};

/** One tournament match's place in the cup ("Semi-Final", "Round 5"), or null outside a tournament.
 *  Tells apart two meetings of the same teams on the same day, e.g. in page titles. */
export function tournamentMatchLabel(m: { tournament_id?: string | null; tournament_stage?: string | null; tournament_round?: number | null }): string | null {
  if (!m.tournament_id) return null;
  const stage = m.tournament_stage || 'group';
  if (stage === 'group') return m.tournament_round ? `Round ${m.tournament_round}` : null;
  return (STAGE_TITLES[stage] || null)?.replace(/-finals$/, '-final') ?? null;
}

export const GROUP_LETTERS =['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

const STAGE_ORDER = ['group', 'round_of_32', 'round_of_16', 'quarter_final', 'semi_final', 'third_place', 'final'];

/** Fixture list order: stage, then round (Round 1, Round 2, ...), then kick-off, then match number */
export function compareTournamentMatches(a: Match, b: Match): number {
  const stage = (m: Match) => {
    const i = STAGE_ORDER.indexOf(m.tournament_stage || 'group');
    return i < 0 ? STAGE_ORDER.length : i;
  };
  return (
    stage(a) - stage(b) ||
    (a.tournament_round ?? 0) - (b.tournament_round ?? 0) ||
    `${a.match_date || ''} ${a.match_time || ''}`.localeCompare(`${b.match_date || ''} ${b.match_time || ''}`) ||
    (a.tournament_match_number ?? 0) - (b.tournament_match_number ?? 0)
  );
}

/** Run sheet drag: move the item at `from` to `to`; the ones in between shift by one place */
export function runSheetMove<T>(list: T[], from: number, to: number): T[] {
  if (from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** Run sheet: a game's slot as a local timestamp ("2026-11-30" + "10:30[:00]"); NaN without both */
export function slotTime(m: Pick<Match, 'match_date' | 'match_time'>): number {
  const day = m.match_date?.slice(0, 10), time = m.match_time?.slice(0, 5);
  return day && time ? new Date(`${day}T${time}`).getTime() : NaN;
}

/** "HH:MM" a number of minutes after a match_time */
export function addToTime(time: string, minutes: number): string {
  const [h, m] = time.split(':').map(Number);
  const t = (((h * 60 + m + minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

export interface PitchDelay { pitch: string; minutes: number; game: Match; started: boolean }

/** Pitches running behind: a live game that kicked off late, or a game past its time that hasn't
 *  kicked off. Under 3 minutes doesn't count. */
export function pitchDelays(matches: Match[], now: number): PitchDelay[] {
  const out: PitchDelay[] = [];
  for (const pitch of [...new Set(matches.map(m => m.pitch_label || ''))]) {
    const games = matches.filter(m => (m.pitch_label || '') === pitch && !isNaN(slotTime(m))).sort((a, b) => slotTime(a) - slotTime(b));
    const live = games.find(m => m.status === 'live' || m.status === 'halftime');
    let minutes = 0, game: Match | undefined, started = true;
    // shortcut: only the first half shows the kick-off (after half time the break hides it); good enough for one-day cups
    if (live?.period === 'first_half' && live.period_started_at) {
      const kick = Date.parse(live.period_started_at) - Math.max(0, (live.current_minute || 1) - 1) * 60000;
      minutes = Math.round((kick - slotTime(live)) / 60000);
      game = live;
    } else if (!live) {
      game = games.find(m => m.status === 'upcoming' && slotTime(m) < now);
      minutes = game ? Math.floor((now - slotTime(game)) / 60000) : 0;
      started = false;
    }
    if (game && minutes >= 3) out.push({ pitch, minutes, game, started });
  }
  return out;
}

/** "Push Pitch 2 back": every game still to play on that pitch on that day, from `from` on, moved by the same minutes */
export function pushBackPitch(matches: Match[], from: Match, minutes: number): { id: string; match_time: string }[] {
  const pitch = from.pitch_label || '', day = from.match_date?.slice(0, 10), start = slotTime(from);
  return matches
    .filter(m => m.status === 'upcoming' && (m.pitch_label || '') === pitch && m.match_date?.slice(0, 10) === day && m.match_time && slotTime(m) >= start && (m.id !== from.id || from.status === 'upcoming'))
    .map(m => ({ id: m.id, match_time: addToTime(m.match_time!, minutes) }));
}

/** Rest between a team's games on the same day: the next kick-off minus the last game's full time
 *  (its two halves). Each team's shortest, shortest first. */
export function teamBreaks(matches: Match[]): { team: string; minutes: number }[] {
  const byTeam = new Map<string, Match[]>();
  for (const m of matches) {
    if (isNaN(slotTime(m)) || m.status === 'cancelled') continue;
    for (const t of [m.home_team_name, m.away_team_name]) if (t && t !== 'TBD') byTeam.set(t, [...(byTeam.get(t) || []), m]);
  }
  const out: { team: string; minutes: number }[] = [];
  for (const [team, games] of byTeam) {
    games.sort((a, b) => slotTime(a) - slotTime(b));
    let min = Infinity;
    for (let i = 1; i < games.length; i++) {
      if (games[i].match_date?.slice(0, 10) !== games[i - 1].match_date?.slice(0, 10)) continue;
      min = Math.min(min, Math.round((slotTime(games[i]) - slotTime(games[i - 1])) / 60000) - fullMinutes(games[i - 1]));
    }
    if (min !== Infinity) out.push({ team, minutes: min });
  }
  return out.sort((a, b) => a.minutes - b.minutes || a.team.localeCompare(b.team));
}

/** The game after this one on the same pitch (or simply the tournament's next game when pitches
 *  aren't labelled), for the "Next on Pitch 2" shortcut on tournament day */
export function nextOnPitch(match: Match, matches: Match[]): Match | undefined {
  if (!match.tournament_id) return undefined;
  const pitch = match.pitch_label || null;
  return matches
    .filter(m => m.tournament_id === match.tournament_id && m.id !== match.id && m.status === 'upcoming'
      && (m.pitch_label || null) === pitch && compareTournamentMatches(m, match) > 0)
    .sort(compareTournamentMatches)[0];
}

export interface TiesheetOptions {
  shuffle?: boolean;
  /** Minutes per match slot (game plus changeover). Set: matches on the same day get their own
   *  kick-offs, filling the pitches round by round, instead of all sharing the day's start time. */
  matchMinutes?: number;
  /** Pitches played on at once (default 1) */
  pitches?: number;
  /** Keep the groups the host set by hand (when every team has one and each group has 2+ teams) */
  keepGroups?: boolean;
}

/**
 * Kick-offs within each day: a round's matches fill the pitches in order (Pitch 1, Pitch 2, then the
 * next slot), and the next round starts once the previous round's last slot is over. The day starts
 * at the time its matches already have (the tournament's kick-off). Changes the matches in place.
 */
export function spreadKickoffs(matches: Match[], { matchMinutes, pitches = 1 }: { matchMinutes: number; pitches?: number }) {
  if (!(matchMinutes > 0)) return matches;
  const lanes = Math.max(1, Math.floor(pitches));
  const days = new Map<string, Match[]>();
  for (const m of matches) {
    if (!m.match_date) continue;
    days.set(m.match_date, [...(days.get(m.match_date) || []), m]);
  }
  for (const day of days.values()) {
    day.sort(compareTournamentMatches);
    const [h, min] = (day[0].match_time || '15:00').split(':').map(Number);
    let cursor = h * 60 + (min || 0);
    let roundKey: string | null = null;
    let inRound = 0;
    for (const m of day) {
      const key = `${m.tournament_stage}-${m.tournament_round}`;
      if (key !== roundKey) {
        cursor += Math.ceil(inRound / lanes) * matchMinutes;
        roundKey = key;
        inRound = 0;
      }
      const t = Math.min(cursor + Math.floor(inRound / lanes) * matchMinutes, 23 * 60 + 59);
      m.match_time = `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
      if (lanes > 1) m.pitch_label = `Pitch ${(inRound % lanes) + 1}`;
      inRound++;
    }
  }
  return matches;
}

/** "Sat, 24 Oct · 9:00 am" for a fixture's local date and time (no time zone change: it's the venue's clock) */
export function fixtureWhenLabel(m: Pick<Match, 'match_date' | 'match_time'>): string {
  const date = m.match_date?.slice(0, 10);
  if (!date) return 'TBD';
  const d = new Date(`${date}T${m.match_time || '12:00'}`);
  if (isNaN(d.getTime())) return date;
  const day = d.toLocaleDateString(DATE_LOCALE, { weekday: 'short', day: 'numeric', month: 'short' });
  return m.match_time ? `${day}, ${d.toLocaleTimeString(DATE_LOCALE, { hour: 'numeric', minute: '2-digit' })}` : day;
}

/** "9:00 am" for a fixture's local kick-off time, or '' when it has none */
export function fixtureTimeLabel(time?: string | null): string {
  const d = time ? new Date(`2000-01-01T${time.slice(0, 5)}`) : null;
  return d && !isNaN(d.getTime()) ? d.toLocaleTimeString(DATE_LOCALE, { hour: 'numeric', minute: '2-digit' }) : '';
}

const DAY = 86400000;
const pad = (n: number) => String(n).padStart(2, '0');

/** Date-only values (older tournaments) start at 15:00 local instead of midnight UTC */
export function parseTournamentDate(value?: string): Date | null {
  if (!value) return null;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T15:00` : value);
  return isNaN(d.getTime()) ? null : d;
}

/** Local "YYYY-MM-DDTHH:mm" for <input type="datetime-local"> */
export function toDateTimeLocal(value?: string): string {
  const d = parseTournamentDate(value);
  if (!d) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Kick-off for each scheduling round: round 0 starts at the tournament start, the last round
 * lands on the end date, rounds in between are spread evenly (whole days, same kick-off time).
 */
function scheduler(tournament: Tournament, totalRounds: number) {
  const start = parseTournamentDate(tournament.start_date) || new Date();
  const end = parseTournamentDate(tournament.end_date);
  const spanDays = end ? Math.max(0, Math.floor((end.getTime() - start.getTime()) / DAY)) : (totalRounds - 1) * 7;
  const gapDays = totalRounds > 1 ? Math.floor(spanDays / (totalRounds - 1)) : 0;
  return (round: number) => {
    const d = new Date(start.getTime() + round * gapDays * DAY);
    return {
      match_date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      match_time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
    };
  };
}

/** The half length the host set for this stage (group games, knockout games or the final; an empty
 *  one falls back to the stage before), or null for the usual 45 */
export function tournamentHalfMinutes(tournament: Pick<Tournament, 'half_minutes' | 'ko_half_minutes' | 'final_half_minutes'>, stage?: Match['tournament_stage'] | null): number | null {
  const group = tournament.half_minutes;
  const ko = tournament.ko_half_minutes ?? group;
  return validHalfMinutes(stage === 'final' ? tournament.final_half_minutes ?? ko : stage && stage !== 'group' ? ko : group);
}

export function baseMatch(tournament: Tournament, fields: Partial<Match>): Match {
  const half = tournamentHalfMinutes(tournament, fields.tournament_stage);
  return {
    club_id: tournament.club_id,
    tournament_id: tournament.id,
    competition: tournament.name,
    season: tournament.season,
    match_type: 'tournament',
    is_club_home: true,
    venue: tournament.venue || 'Home Stadium Arena',
    // The cup's ground guide, so each game page shows Getting there too
    ...(tournament.ground_id ? { ground_id: tournament.ground_id } : {}),
    status: 'upcoming',
    home_score: 0,
    away_score: 0,
    current_minute: 0,
    added_time: 0,
    period: 'pre_match',
    home_formation: '4-3-3',
    away_formation: '4-3-3',
    match_format: '11v11',
    door_qr_checkin_enabled: true,
    checkin_count: 0,
    ...(half ? { half_minutes: half } : {}),
    ...fields,
  } as Match;
}

/** A group + knockout cup's own knockout slot length and the break before the knockouts, for packKickoffs */
export function knockoutTiming(t: Pick<Tournament, 'format' | 'ko_match_minutes' | 'ko_break_minutes'>
  & Partial<Pick<Tournament, 'match_minutes' | 'half_minutes' | 'ko_half_minutes' | 'final_half_minutes'>>): { koMatchMinutes?: number; koBreakMinutes?: number } {
  if (t.format !== 'group_knockout') return {};
  // A knockout slot is never shorter than its longest game (semi or final) plus the group games' changeover,
  // so a blank or too-short slot can't book a 2 x 15 semi into a 25-minute gap before the next game on its pitch
  const ko = tournamentHalfMinutes(t, 'semi_final');
  const fin = tournamentHalfMinutes(t, 'final');
  const group = tournamentHalfMinutes(t, 'group');
  const changeover = group && t.match_minutes ? Math.max(0, t.match_minutes - group * 2) : 0;
  const longest = Math.max(ko ?? 0, fin ?? 0) * 2;
  const needed = longest ? longest + changeover : 0;
  const slot = Math.max(t.ko_match_minutes || t.match_minutes || 0, needed);
  return { koMatchMinutes: slot || undefined, koBreakMinutes: t.ko_break_minutes || undefined };
}

/**
 * Standard tournament bracket seeding order for a given power of 2.
 * E.g., for 8 teams: [1, 8, 4, 5, 2, 7, 3, 6]
 */
export function getStandardSeedingOrder(numTeams: number): number[] {
  let seeds = [1, 2];
  while (seeds.length < numTeams) {
    const nextLength = seeds.length * 2;
    const nextSeeds: number[] = [];
    for (const seed of seeds) {
      nextSeeds.push(seed);
      nextSeeds.push(nextLength + 1 - seed);
    }
    seeds = nextSeeds;
  }
  return seeds;
}

const nextPow2 = (n: number) => {
  let size = 2;
  while (size < n) size *= 2;
  return size;
};

export const knockoutRoundCount = (entrants: number) => (entrants < 2 ? 0 : Math.log2(nextPow2(entrants)));

/** Stage of the knockout round that starts with this many entrants */
export function knockoutStageFor(entrants: number): NonNullable<Match['tournament_stage']> {
  // ponytail: 33+ entrants still label their opening rounds "Round of 32"
  const stages = ['final', 'semi_final', 'quarter_final', 'round_of_16', 'round_of_32'] as const;
  return stages[Math.min(knockoutRoundCount(entrants) - 1, stages.length - 1)];
}

const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

/** A bracket entrant: a real team, or a placeholder such as "1st Group A" */
interface Entry {
  name: string;
  logo: string;
  source: string;
}

/**
 * Single-elimination bracket over seeded entries (entries[0] = seed 1).
 * Byes don't create matches: the top seeds go straight into round 2.
 */
function buildBracket(
  tournament: Tournament,
  entries: Entry[],
  when: (round: number) => { match_date: string; match_time: string },
  roundOffset: number,
  firstNumber: number,
  inBracketOrder = false
): Match[] {
  if (entries.length < 2) return [];
  const size = nextPow2(entries.length);
  const totalRounds = Math.log2(size);
  const all: Match[] = [];
  let number = firstNumber;

  let feeds: (Entry | Match)[] = (inBracketOrder ? entries : getStandardSeedingOrder(size).map(seed => entries[seed - 1] || null)) as (Entry | Match)[];
  let semiFeeds: (Entry | Match)[] = [];

  for (let r = 1; r <= totalRounds; r++) {
    const stage = knockoutStageFor(2 ** (totalRounds - r + 1));
    const next: (Entry | Match)[] = [];
    let played = 0; // match label within the round, skipping byes
    if (r === totalRounds) semiFeeds = feeds;

    for (let i = 0; i < feeds.length; i += 2) {
      const home = feeds[i];
      const away = feeds[i + 1];
      if (!home || !away) {
        next.push(home || away); // bye
        continue;
      }
      const id = stableId(`match-tourn-${tournament.id}-ko-r${r}-m${i / 2 + 1}`);
      const side = (feed: Entry | Match, slot: 'home' | 'away') => {
        if ('source' in feed) return { name: feed.name, logo: feed.logo, source: feed.source };
        feed.next_match_id = id;
        feed.next_match_slot = slot;
        return { name: 'TBD', logo: DEFAULT_CREST, source: `Winner M#${feed.tournament_match_number}` };
      };
      const h = side(home, 'home');
      const a = side(away, 'away');
      const match = baseMatch(tournament, {
        id,
        title: stage === 'final' ? 'Final' : `${STAGE_TITLES[stage]}, match ${++played}`,
        tournament_stage: stage,
        tournament_round: r,
        tournament_match_number: number++,
        home_team_name: h.name,
        away_team_name: a.name,
        home_team_logo: h.logo,
        away_team_logo: a.logo,
        home_team_source: h.source,
        away_team_source: a.source,
        ...when(roundOffset + r - 1),
      });
      all.push(match);
      next.push(match);
    }
    feeds = next;
  }

  // 3rd place: only when both semi-finals are real matches (a bye semi has no loser)
  const semis = semiFeeds.filter((f): f is Match => !!f && !('source' in f));
  if (tournament.has_third_place_match && semis.length === 2) {
    all.push(baseMatch(tournament, {
      id: stableId(`match-tourn-${tournament.id}-ko-third-place`),
      title: 'Third place play-off',
      tournament_stage: 'third_place',
      tournament_round: totalRounds,
      tournament_match_number: number++,
      home_team_name: 'TBD',
      away_team_name: 'TBD',
      home_team_logo: DEFAULT_CREST,
      away_team_logo: DEFAULT_CREST,
      home_team_source: `Loser M#${semis[0].tournament_match_number}`,
      away_team_source: `Loser M#${semis[1].tournament_match_number}`,
      ...when(roundOffset + totalRounds - 1),
    }));
  }
  return all;
}

/**
 * Round-robin fixtures (circle method). Returns matches with a 0-based `round` for scheduling.
 */
function roundRobin(
  tournament: Tournament,
  participants: TournamentParticipant[],
  when: (round: number) => { match_date: string; match_time: string },
  firstNumber: number,
  group?: string
): Match[] {
  if (participants.length < 2) return [];
  const teams: (TournamentParticipant | null)[] = [...participants];
  if (teams.length % 2) teams.push(null);

  const n = teams.length;
  const matches: Match[] = [];
  let number = firstNumber;

  for (let r = 0; r < n - 1; r++) {
    for (let m = 0; m < n / 2; m++) {
      let home = teams[m === 0 ? r % (n - 1) : (r + m) % (n - 1)];
      let away = teams[m === 0 ? n - 1 : (n - 1 - m + r) % (n - 1)];
      if (!home || !away) continue;
      // Alternate who hosts the fixed team
      if (r % 2 === 1 && m === 0) [home, away] = [away, home];

      matches.push(baseMatch(tournament, {
        id: stableId(`match-tourn-${tournament.id}${group ? `-g${group}` : ''}-r${r + 1}-m${m + 1}`),
        title: `${group ? `Group ${group}` : 'League'} • Round ${r + 1}`,
        tournament_stage: 'group',
        tournament_group: group ? `Group ${group}` : undefined,
        tournament_round: r + 1,
        tournament_match_number: number++,
        home_team_name: home.name,
        away_team_name: away.name,
        home_team_logo: home.logo_url || DEFAULT_CREST,
        away_team_logo: away.logo_url || DEFAULT_CREST,
        ...when(r),
      }));
    }
  }
  return matches;
}

const roundRobinRounds = (teams: number) => (teams < 2 ? 0 : teams % 2 ? teams : teams - 1);

/** Groups a late team can join: no game in them has started (a league is one group, letter '') */
export function openGroups(tournament: Pick<Tournament, 'id' | 'format'>, matches: Match[], participants: TournamentParticipant[]): { group: string; teams: number; played: number }[] {
  if (tournament.format === 'knockout') return [];
  const own = matches.filter(m => m.tournament_id === tournament.id && (m.tournament_stage || 'group') === 'group');
  const letters = tournament.format === 'league' ? [''] : [...new Set(participants.filter(p => p.group).map(p => p.group!))].sort();
  return letters.map(g => ({
    group: g,
    teams: participants.filter(p => (g ? p.group === g : true)).length,
    played: own.filter(m => (g ? m.tournament_group === `Group ${g}` : true) && m.status !== 'upcoming').length,
  }));
}

/**
 * A late entry joins one group (or the league) with no results yet: only its games against that group
 * are made. They go one after another after the last group game, on the pitches in turn, and later games
 * that day (the knockouts) move back to make room. Pure: the new games and the moved kick-offs.
 */
export function lateTeamGames(
  tournament: Tournament,
  matches: Match[],
  participants: TournamentParticipant[],
  team: TournamentParticipant,
  group: string
): { added: Match[]; moved: { id: string; match_time: string }[] } {
  const own = matches.filter(m => m.tournament_id === tournament.id);
  const label = group ? `Group ${group}` : undefined;
  const groupGames = own.filter(m => (m.tournament_stage || 'group') === 'group');
  const opponents = participants.filter(p => p.id !== team.id && (group ? p.group === group : true));
  const slot = tournament.match_minutes || 0;
  const lanes = Math.max(1, Math.floor(tournament.pitches || 1));
  const timed = groupGames.filter(m => !isNaN(slotTime(m))).sort((a, b) => slotTime(a) - slotTime(b));
  const last = timed[timed.length - 1] || groupGames[groupGames.length - 1];
  const day = last?.match_date || tournament.start_date?.slice(0, 10);
  const start = last?.match_time ? (slot ? addToTime(last.match_time.slice(0, 5), slot) : last.match_time.slice(0, 5)) : undefined;
  const round0 = Math.max(0, ...groupGames.filter(m => (m.tournament_group || undefined) === label).map(m => m.tournament_round ?? 0));
  let number = Math.max(0, ...own.map(m => m.tournament_match_number ?? 0));
  // The late team plays every new game, so they can't share a slot
  const added = opponents.map((opp, i) => {
    const [home, away] = i % 2 ? [opp, team] : [team, opp];
    return baseMatch(tournament, {
      id: stableId(`match-tourn-${tournament.id}-late-${team.id}-${opp.id}`),
      title: `${label || 'League'} • Round ${round0 + i + 1}`,
      tournament_stage: 'group',
      tournament_group: label,
      tournament_round: round0 + i + 1,
      tournament_match_number: ++number,
      home_team_name: home.name,
      away_team_name: away.name,
      home_team_logo: home.logo_url || DEFAULT_CREST,
      away_team_logo: away.logo_url || DEFAULT_CREST,
      match_date: day,
      ...(start ? { match_time: slot ? addToTime(start, i * slot) : start } : {}),
      ...(lanes > 1 ? { pitch_label: `Pitch ${(i % lanes) + 1}` } : last?.pitch_label ? { pitch_label: last.pitch_label } : {}),
    });
  });
  // Games still to play that day from the first new slot on move back by the new games' time
  const from = start && day ? slotTime({ match_date: day, match_time: start }) : NaN;
  const moved = slot && !isNaN(from)
    ? own.filter(m => m.status === 'upcoming' && (m.tournament_stage || 'group') !== 'group' && m.match_date?.slice(0, 10) === day?.slice(0, 10) && slotTime(m) >= from)
      .map(m => ({ id: m.id, match_time: addToTime(m.match_time!.slice(0, 5), added.length * slot) }))
    : [];
  return { added, moved };
}

/** Group count / advancing per group clamped to what the team count can actually support */
export function effectiveGroupRules(tournament: Pick<Tournament, 'group_count' | 'teams_advancing_per_group'>, teamCount: number) {
  const groupCount = Math.max(1, Math.min(tournament.group_count ?? 1, Math.floor(teamCount / 2) || 1, GROUP_LETTERS.length));
  const smallestGroup = Math.floor(teamCount / groupCount);
  const advancing = Math.max(
    Math.ceil(2 / groupCount),
    Math.min(tournament.teams_advancing_per_group ?? 2, smallestGroup)
  );
  return { groupCount, advancing };
}

/** Random order for teams with no seed (an open draw); seeded teams are placed by buildTiesheet's sort */
export function shuffleUnseeded<T extends { seed?: number | null }>(participants: T[]): T[] {
  const out = [...participants];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Builds the complete fixture list for a tournament. Pure: returns new participants
 * (with seeds / groups) and any rule corrections instead of mutating the inputs.
 */
export function buildTiesheet(
  tournament: Tournament,
  participantsIn: TournamentParticipant[],
  options?: TiesheetOptions
): { matches: Match[]; participants: TournamentParticipant[]; tournamentUpdates: Partial<Tournament> } {
  let participants = participantsIn.map(p => ({ ...p }));
  const handGroups = new Map(participantsIn.map(p => [p.id, p.group]));
  if (options?.shuffle) {
    for (let i = participants.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [participants[i], participants[j]] = [participants[j], participants[i]];
    }
  } else {
    participants = participants
      .map((p, idx) => ({ p, idx }))
      .sort((a, b) => (a.p.seed ?? 999) - (b.p.seed ?? 999) || a.idx - b.idx)
      .map(x => x.p);
  }
  // Seeds are optional and only set by the host: the draw order is not written back as seeds
  participants.forEach(p => { p.group = undefined; });

  if (participants.length < 2) return { matches: [], participants, tournamentUpdates: {} };
  // The free maker passes its own slot length; a club tournament with a match length gets the
  // day-by-day timetable (packKickoffs), which also carries games over to the next day
  const start = parseTournamentDate(tournament.start_date);
  const timed = (matches: Match[]) => {
    if (options?.matchMinutes) return spreadKickoffs(matches, { matchMinutes: options.matchMinutes, pitches: options.pitches });
    if (tournament.match_minutes && start) {
      packKickoffs(matches, { start, end: parseTournamentDate(tournament.end_date), matchMinutes: tournament.match_minutes, pitches: tournament.pitches || 1, dayEnd: tournament.day_end_time, ...knockoutTiming(tournament) });
    }
    return matches;
  };

  if (tournament.format === 'knockout') {
    const entries = participants.map(p => ({ name: p.name, logo: p.logo_url || DEFAULT_CREST, source: '' }));
    const when = scheduler(tournament, knockoutRoundCount(entries.length));
    return { matches: timed(buildBracket(tournament, entries, when, 0, 1)), participants, tournamentUpdates: {} };
  }

  if (tournament.format === 'league') {
    const when = scheduler(tournament, roundRobinRounds(participants.length));
    return { matches: timed(roundRobin(tournament, participants, when, 1)), participants, tournamentUpdates: {} };
  }

  // Group stage + knockout: deal seeds across groups (A, B, C, A, B, C, ...)
  const rules = effectiveGroupRules(tournament, participants.length);
  const { groupCount } = rules;
  let { advancing } = rules;
  const letters = GROUP_LETTERS.slice(0, groupCount);
  const kept = options?.keepGroups && participants.every(p => letters.includes(handGroups.get(p.id) || ''))
    && letters.every(l => participants.filter(p => handGroups.get(p.id) === l).length >= 2);
  participants.forEach((p, idx) => {
    p.group = kept ? handGroups.get(p.id) : letters[idx % groupCount];
  });
  const groups = letters.map(letter => participants.filter(p => p.group === letter));
  // Hand-made groups can be uneven: nobody can go through from a group they're not in
  if (kept) advancing = Math.max(Math.ceil(2 / groupCount), Math.min(advancing, ...groups.map(g => g.length)));
  const groupRounds = Math.max(...groups.map(g => roundRobinRounds(g.length)));

  // Qualifiers ordered as seeds: every group winner first, then every runner-up, ...
  // ponytail: with an odd group count two teams from one group can meet in round 1
  const entries: Entry[] = [];
  for (let rank = 1; rank <= advancing; rank++) {
    for (const letter of letters) {
      const label = `${ordinal(rank)} Group ${letter}`;
      entries.push({ name: label, logo: DEFAULT_CREST, source: label });
    }
  }

  // Top two from an even number of groups: neighbouring groups cross (1st A v 2nd B, 1st B v 2nd A, 1st C v 2nd D...),
  // with the A and B winners in opposite halves so they can only meet in the final
  const crossNeighbours = advancing === 2 && letters.length % 2 === 0 && (letters.length & (letters.length - 1)) === 0;
  const lbl = (rank: number, letter: string) => `${ordinal(rank)} Group ${letter}`;
  const pairs = crossNeighbours ? letters.flatMap((l, i) => i % 2 ? [] : [[1, l, letters[i + 1]], [1, letters[i + 1], l]] as const) : [];
  const ordered = [...pairs.filter((_, i) => i % 2 === 0), ...pairs.filter((_, i) => i % 2 === 1)]
    .flatMap(([, a, b]) => [lbl(1, a), lbl(2, b)])
    .map(label => ({ name: label, logo: DEFAULT_CREST, source: label }));

  const when = scheduler(tournament, groupRounds + knockoutRoundCount(entries.length));
  const matches: Match[] = [];
  groups.forEach((g, i) => matches.push(...roundRobin(tournament, g, when, matches.length + 1, letters[i])));
  matches.push(...(crossNeighbours
    ? buildBracket(tournament, ordered, when, groupRounds, matches.length + 1, true)
    : buildBracket(tournament, entries, when, groupRounds, matches.length + 1)));

  const tournamentUpdates: Partial<Tournament> = {};
  if (groupCount !== tournament.group_count) tournamentUpdates.group_count = groupCount;
  if (advancing !== tournament.teams_advancing_per_group) tournamentUpdates.teams_advancing_per_group = advancing;
  return { matches: timed(matches), participants, tournamentUpdates };
}

export const TIE_BREAKERS: Record<TieBreaker, { name: string; note: string }> = {
  gd: { name: 'Goal difference', note: 'Goals scored minus goals let in, all games' },
  gf: { name: 'Goals scored', note: 'Most goals in all games' },
  h2h: { name: 'Head-to-head', note: 'Points in the games between the tied teams only' },
  wins: { name: 'Most wins', note: 'Number of games won' },
  fair_play: { name: 'Fair play', note: 'Fewest card points: yellow 1, red 3' },
  lots: { name: 'Drawing lots', note: 'The app draws once for this tournament and keeps it' },
};
export const STANDARD_TIE_BREAKERS: TieBreaker[] = ['gd', 'gf', 'h2h'];

/** The saved order, or the standard one; unknown or repeated rules are dropped */
export function tieBreakerOrder(saved?: TieBreaker[] | null): TieBreaker[] {
  if (!saved) return STANDARD_TIE_BREAKERS;
  return saved.filter((r, i) => r in TIE_BREAKERS && saved.indexOf(r) === i);
}

/** "Level on points? Decided by goal difference, then goals scored." for the public table */
export function tieBreakerLine(saved?: TieBreaker[] | null): string {
  const order = tieBreakerOrder(saved);
  return order.length
    ? `Level on points? Decided by ${order.map(r => TIE_BREAKERS[r].name.toLowerCase()).join(', then ')}.`
    : 'Teams level on points share the place.';
}

/** Card points per team name (yellow 1, red 3), as on the fair play table */
export function cardPointsByTeam(matches: Match[], events: MatchEvent[]): Map<string, number> {
  const byId = new Map(matches.map(m => [m.id, m]));
  const out = new Map<string, number>();
  for (const e of events) {
    const m = byId.get(e.match_id);
    if (!m || (e.event_type !== 'yellow_card' && e.event_type !== 'red_card')) continue;
    const team = e.team_side === 'home' ? m.home_team_name : m.away_team_name;
    out.set(team, (out.get(team) || 0) + (e.event_type === 'red_card' ? 3 : 1));
  }
  return out;
}

/** A fixed pseudo-random number per team and tournament: the "lots" drawn once and kept */
function lot(seed: string, name: string): number {
  let h = 2166136261;
  for (const c of `${seed}|${name}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

/**
 * Computes Standings / Points Table from completed or ongoing matches.
 * Points first, then the tournament's tie-breakers in order (standard: goal difference, goals
 * scored, head-to-head). Teams still level after every rule share the place, listed A to Z.
 */
export function computeStandings(
  matches: Match[],
  participants: TournamentParticipant[],
  options?: {
    group?: string;
    pointsWin?: number;
    pointsDraw?: number;
    pointsLoss?: number;
    /** Null or left out: the standard order */
    tieBreakers?: TieBreaker[] | null;
    /** Card points per team, for the fair play rule */
    cardPoints?: Map<string, number>;
    /** The tournament id, for drawing lots */
    lotSeed?: string;
    /** Include live/halftime scores as-it-stands (default true) */
    includeLive?: boolean;
  }
): TournamentStanding[] {
  const ptsWin = options?.pointsWin ?? 3;
  const ptsDraw = options?.pointsDraw ?? 1;
  const ptsLoss = options?.pointsLoss ?? 0;
  const includeLive = options?.includeLive ?? true;

  // Filter participants
  const targetParticipants = options?.group
    ? participants.filter(p => p.group === options.group)
    : participants;

  // Initialize standings dictionary keyed by participant name
  const standingsMap = new Map<string, TournamentStanding>();

  targetParticipants.forEach(p => {
    standingsMap.set(p.name, {
      team_id: p.id,
      name: p.name,
      short_name: p.short_name,
      logo_url: p.logo_url || DEFAULT_CREST,
      group: p.group,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      goals_for: 0,
      goals_against: 0,
      goal_difference: 0,
      points: 0,
      form: [],
    });
  });

  // Filter matches belonging to this group / stage
  const groupMatches = matches.filter(m => {
    // Only evaluate group / league matches
    if (m.tournament_stage && m.tournament_stage !== 'group') return false;
    if (options?.group && m.tournament_group && m.tournament_group !== `Group ${options.group}` && m.tournament_group !== options.group) {
      return false;
    }
    // Only count completed matches, plus live/halftime when includeLive is true
    if (m.status === 'completed') return true;
    return includeLive && (m.status === 'live' || m.status === 'halftime');
  });

  // Sort matches in the order they were played for the Form column: a one-day cup has every game on
  // the same date, so the kick-off time decides
  const playedAt = (m: Match) => (m.match_time ? `${(m.match_date || '').slice(0, 10)}T${m.match_time}` : m.match_date || '');
  const sortedMatches = [...groupMatches].sort((a, b) => playedAt(a).localeCompare(playedAt(b)) || compareTournamentMatches(a, b));

  sortedMatches.forEach(m => {
    const homeStanding = standingsMap.get(m.home_team_name);
    const awayStanding = standingsMap.get(m.away_team_name);

    if (!homeStanding || !awayStanding) return;

    homeStanding.played += 1;
    awayStanding.played += 1;

    homeStanding.goals_for += m.home_score;
    homeStanding.goals_against += m.away_score;
    homeStanding.goal_difference = homeStanding.goals_for - homeStanding.goals_against;

    awayStanding.goals_for += m.away_score;
    awayStanding.goals_against += m.home_score;
    awayStanding.goal_difference = awayStanding.goals_for - awayStanding.goals_against;

    if (m.home_score > m.away_score) {
      // Home Win
      homeStanding.won += 1;
      homeStanding.points += ptsWin;
      homeStanding.form.push('W');

      awayStanding.lost += 1;
      awayStanding.points += ptsLoss;
      awayStanding.form.push('L');
    } else if (m.home_score < m.away_score) {
      // Away Win
      awayStanding.won += 1;
      awayStanding.points += ptsWin;
      awayStanding.form.push('W');

      homeStanding.lost += 1;
      homeStanding.points += ptsLoss;
      homeStanding.form.push('L');
    } else {
      // Draw
      homeStanding.drawn += 1;
      homeStanding.points += ptsDraw;
      homeStanding.form.push('D');

      awayStanding.drawn += 1;
      awayStanding.points += ptsDraw;
      awayStanding.form.push('D');
    }
  });

  // Convert to array and keep last 5 form results
  const standings = Array.from(standingsMap.values()).map(s => ({
    ...s,
    form: s.form.slice(-5),
  }));

  // Head-to-head: points from the games between the teams in `tied` only
  const h2hPoints = (tied: TournamentStanding[]) => {
    const names = new Set(tied.map(t => t.name));
    const pts = new Map(tied.map(t => [t.name, 0]));
    for (const m of groupMatches) {
      if (!names.has(m.home_team_name) || !names.has(m.away_team_name)) continue;
      const [h, a] = m.home_score > m.away_score ? [ptsWin, ptsLoss] : m.home_score < m.away_score ? [ptsLoss, ptsWin] : [ptsDraw, ptsDraw];
      pts.set(m.home_team_name, pts.get(m.home_team_name)! + h);
      pts.set(m.away_team_name, pts.get(m.away_team_name)! + a);
    }
    return pts;
  };
  const value = (rule: TieBreaker | 'points', tied: TournamentStanding[]): ((t: TournamentStanding) => number) => {
    switch (rule) {
      case 'points': return t => t.points;
      case 'gd': return t => t.goal_difference;
      case 'gf': return t => t.goals_for;
      case 'wins': return t => t.won;
      case 'fair_play': return t => -(options?.cardPoints?.get(t.name) || 0);
      case 'lots': return t => lot(options?.lotSeed || '', t.name);
      case 'h2h': { const pts = h2hPoints(tied); return t => pts.get(t.name) || 0; }
    }
  };
  // Each rule only splits the teams still level after the rules before it (so head-to-head is
  // worked out between exactly those teams)
  const rank = (tied: TournamentStanding[], rules: (TieBreaker | 'points')[]): TournamentStanding[] => {
    if (tied.length < 2 || !rules.length) return [...tied].sort((a, b) => a.name.localeCompare(b.name));
    const v = value(rules[0], tied);
    const levels = [...new Set(tied.map(v))].sort((a, b) => b - a);
    return levels.flatMap(level => rank(tied.filter(t => v(t) === level), rules.slice(1)));
  };

  return rank(standings, ['points', ...tieBreakerOrder(options?.tieBreakers)]);
}

/**
 * Determines which teams in a group standings table have mathematically clinched ('Q')
 * a top-N advancing spot or been mathematically eliminated ('E') from reaching top-N.
 * Conservative: ties are treated as undecided so tie-breakers never cause false badges.
 */
export function computeQualificationStatus(
  standings: TournamentStanding[],
  matches: Match[],
  advancingCount: number,
  options?: { group?: string; pointsWin?: number; includeLive?: boolean }
): Map<string, 'Q' | 'E'> {
  const result = new Map<string, 'Q' | 'E'>();
  if (advancingCount <= 0 || standings.length <= advancingCount) return result;

  const ptsWin = options?.pointsWin ?? 3;
  const includeLive = options?.includeLive ?? true;
  const groupMatches = matches.filter(m => {
    if (m.tournament_stage && m.tournament_stage !== 'group') return false;
    if (options?.group && m.tournament_group && m.tournament_group !== `Group ${options.group}` && m.tournament_group !== options.group) {
      return false;
    }
    return true;
  });

  // Require at least one match played in the group before showing Q/E
  const anyPlayed = standings.some(s => s.played > 0);
  if (!anyPlayed) return result;

  const remaining = new Map<string, number>();
  standings.forEach(s => remaining.set(s.name, 0));

  for (const m of groupMatches) {
    if (m.status === 'cancelled' || m.status === 'completed') continue;
    if (includeLive && (m.status === 'live' || m.status === 'halftime')) continue;
    if (remaining.has(m.home_team_name)) remaining.set(m.home_team_name, (remaining.get(m.home_team_name) || 0) + 1);
    if (remaining.has(m.away_team_name)) remaining.set(m.away_team_name, (remaining.get(m.away_team_name) || 0) + 1);
  }

  const maxPts = new Map<string, number>();
  standings.forEach(s => maxPts.set(s.name, s.points + (remaining.get(s.name) || 0) * ptsWin));

  for (const t of standings) {
    const tMax = maxPts.get(t.name) ?? t.points;
    // Clinched: fewer than advancingCount other teams can reach or exceed t's current points
    const canCatchOrBeat = standings.filter(o => o.name !== t.name && (maxPts.get(o.name) ?? o.points) >= t.points).length;
    if (canCatchOrBeat < advancingCount) {
      result.set(t.name, 'Q');
      continue;
    }
    // Eliminated: at least advancingCount other teams already have strictly more points than t can ever reach
    const strictlyAhead = standings.filter(o => o.name !== t.name && o.points > tMax).length;
    if (strictlyAhead >= advancingCount) {
      result.set(t.name, 'E');
    }
  }

  return result;
}

/**
 * Records the result of a knockout match: sets winner_side, moves the winner into the
 * next match and the loser of a semi-final into the 3rd place playoff.
 */
export function progressKnockoutMatch(allMatches: Match[], updatedMatch: Match): Match[] {
  const updatedMatches = [...allMatches];
  const matchIndex = updatedMatches.findIndex(m => m.id === updatedMatch.id);
  if (matchIndex === -1) return updatedMatches;

  let winnerSide: 'home' | 'away' | undefined;
  if (updatedMatch.status === 'completed') {
    const hp = updatedMatch.home_penalty_score;
    const ap = updatedMatch.away_penalty_score;
    if (updatedMatch.home_score !== updatedMatch.away_score) {
      winnerSide = updatedMatch.home_score > updatedMatch.away_score ? 'home' : 'away';
    } else if (hp != null && ap != null && hp !== ap) {
      winnerSide = hp > ap ? 'home' : 'away';
    } else if (isWinnerOnly(updatedMatch)) {
      winnerSide = updatedMatch.winner_side;
    }
  }
  updatedMatches[matchIndex] = { ...updatedMatch, winner_side: winnerSide };
  if (!winnerSide) return updatedMatches;

  const loserSide = winnerSide === 'home' ? 'away' : 'home';
  const team = (side: 'home' | 'away') => ({
    name: side === 'home' ? updatedMatch.home_team_name : updatedMatch.away_team_name,
    logo: side === 'home' ? updatedMatch.home_team_logo : updatedMatch.away_team_logo,
  });
  const place = (idx: number, slot: 'home' | 'away', t: { name: string; logo: string }) => {
    // A team the host picked by hand stays, whatever the results say
    if (updatedMatches[idx][`${slot}_team_source`] === PICKED_SOURCE) return;
    updatedMatches[idx] = {
      ...updatedMatches[idx],
      ...(slot === 'home'
        ? { home_team_name: t.name, home_team_logo: t.logo }
        : { away_team_name: t.name, away_team_logo: t.logo }),
    };
  };

  if (updatedMatch.next_match_id) {
    const nextIdx = updatedMatches.findIndex(m => m.id === updatedMatch.next_match_id);
    if (nextIdx !== -1) place(nextIdx, updatedMatch.next_match_slot === 'away' ? 'away' : 'home', team(winnerSide));
  }

  const loserSource = `Loser M#${updatedMatch.tournament_match_number}`;
  updatedMatches.forEach((m, idx) => {
    if (m.tournament_id !== updatedMatch.tournament_id) return;
    if (m.home_team_source === loserSource) place(idx, 'home', team(loserSide));
    if (m.away_team_source === loserSource) place(idx, 'away', team(loserSide));
  });

  return updatedMatches;
}

/** A game saved as "We don't have the score" in a group or league: left out of the table (stored as 'cancelled') */
export const isNoResult = (m: Pick<Match, 'status'>) => m.status === 'cancelled';

/** Finished as far as the draw goes: a full-time result, or no result */
export const isSettled = (m: Pick<Match, 'status'>) => m.status === 'completed' || m.status === 'cancelled';

/** A knockout game saved with only who went through: level score, no penalties, a winner. It has no score to show */
export function isWinnerOnly(m: Pick<Match, 'status' | 'tournament_stage' | 'winner_side' | 'home_score' | 'away_score' | 'home_penalty_score' | 'away_penalty_score'>): boolean {
  return m.status === 'completed' && !!m.tournament_stage && m.tournament_stage !== 'group' && !!m.winner_side
    && m.home_score === m.away_score && m.home_penalty_score == null && m.away_penalty_score == null;
}

/** The team that went through a winner-only knockout game */
export const winnerOnlyName = (m: Pick<Match, 'winner_side' | 'home_team_name' | 'away_team_name'>) =>
  m.winner_side === 'home' ? m.home_team_name : m.away_team_name;

/** A finished game's score for a line of text ("2–1"), or who went through when only that was saved */
export const scoreLine = (m: Match, sep = '–') =>
  isWinnerOnly(m) ? `${winnerOnlyName(m)} through` : `${m.home_score ?? 0}${sep}${m.away_score ?? 0}`;

/** One side's box on a compact game row: the goals, a tick for who went through a winner-only game, or blank */
export const sideMark = (m: Match, side: 'home' | 'away') =>
  m.status === 'upcoming' || m.status === 'cancelled' ? '' : isWinnerOnly(m) ? (m.winner_side === side ? '✓' : '') : (side === 'home' ? m.home_score : m.away_score);

/** A knockout side whose team the host picked by hand (Edit all): results never replace it */
export const PICKED_SOURCE = 'Picked';

/**
 * Seeds qualified teams from completed group standings into the initial knockout bracket matches.
 * E.g., fills '1st Group A', '2nd Group B', etc. with concrete team names and crests.
 */
export function seedKnockoutFromGroups(
  matches: Match[],
  standingsByGroup: Record<string, TournamentStanding[]>
): Match[] {
  return matches.map(m => {
    if (!m.tournament_stage || m.tournament_stage === 'group') return m;
    const copy = { ...m };
    for (const side of ['home', 'away'] as const) {
      const parsed = parseGroupSource(copy[`${side}_team_source`] || '');
      const team = parsed && standingsByGroup[parsed.group]?.[parsed.rank - 1];
      if (team) {
        copy[`${side}_team_name`] = team.name;
        copy[`${side}_team_logo`] = team.logo_url;
      }
    }
    return copy;
  });
}

/**
 * Re-derives everything that follows from results: knockout slots filled from finished
 * groups, then winners / losers carried through the bracket in match order.
 */
export function resolveTournament(
  allMatches: Match[],
  tournament: Tournament,
  participants: TournamentParticipant[],
  /** Cards, for the fair play tie-breaker */
  events: MatchEvent[] = []
): Match[] {
  const own = (list: Match[]) => list.filter(m => m.tournament_id === tournament.id);

  // Start from placeholders so an edited / reverted result can't leave a stale team behind
  let result = allMatches.map(m => {
    if (m.tournament_id !== tournament.id || !m.tournament_stage || m.tournament_stage === 'group') return m;
    const copy = { ...m };
    for (const side of ['home', 'away'] as const) {
      const source = copy[`${side}_team_source`] || '';
      if (parseGroupSource(source) || /^(Winner|Loser) M#/.test(source)) {
        copy[`${side}_team_name`] = source.startsWith('Winner') || source.startsWith('Loser') ? 'TBD' : source;
        copy[`${side}_team_logo`] = DEFAULT_CREST;
      }
    }
    return copy;
  });

  // Teams go into the knockout slots once the host confirms the group tables are final ("Start the
  // knockout stage"). Without the knockout_started_at column (migration 20261185) a finished group is enough.
  const tablesFinal = !('knockout_started_at' in tournament) || knockoutStarted(tournament, own(allMatches));
  if (tournament.format === 'group_knockout' && tablesFinal) {
    const standingsByGroup: Record<string, TournamentStanding[]> = {};
    for (const letter of GROUP_LETTERS.slice(0, tournament.group_count ?? 1)) {
      const groupMatches = own(result).filter(m => m.tournament_group === `Group ${letter}`);
      // Only a finished group decides who qualifies
      if (groupMatches.length === 0 || groupMatches.some(m => !isSettled(m))) continue;
      standingsByGroup[letter] = computeStandings(groupMatches, participants, {
        group: letter,
        pointsWin: tournament.points_win,
        pointsDraw: tournament.points_draw,
        pointsLoss: tournament.points_loss,
        tieBreakers: tournament.tie_breakers,
        cardPoints: cardPointsByTeam(groupMatches, events),
        lotSeed: tournament.id,
      });
    }
    const seeded = seedKnockoutFromGroups(own(result), standingsByGroup);
    const byId = new Map(seeded.map(m => [m.id, m]));
    result = result.map(m => byId.get(m.id) || m);
  }

  const knockout = own(result)
    .filter(m => m.tournament_stage && m.tournament_stage !== 'group' && m.status === 'completed')
    .sort((a, b) => (a.tournament_match_number ?? 0) - (b.tournament_match_number ?? 0));
  for (const m of knockout) {
    result = progressKnockoutMatch(result, result.find(x => x.id === m.id)!);
  }
  return result;
}

/** True once the host has started the knockout stage, or it was already being played (older tournaments) */
export function knockoutStarted(tournament: Pick<Tournament, 'id' | 'knockout_started_at'>, matches: Match[]): boolean {
  return !!tournament.knockout_started_at || matches.some(m => m.tournament_id === tournament.id
    && !!m.tournament_stage && m.tournament_stage !== 'group' && m.status !== 'upcoming');
}

/** The host's confirm that the group stage is over: shown by the Start button and by itself after the last group game */
export const START_KNOCKOUT_CONFIRM = {
  title: 'Group stage finished?',
  message: 'Every group game has a full-time result or no result. Confirm the group tables are final: the qualified teams then go into the knockout games by name and the knockout games open. Check the group results first.',
  confirmLabel: 'Tables are final, start knockouts',
  cancelLabel: 'Not yet',
};

/** Group games of this tournament not yet at full time or saved as no result */
export const groupGamesLeft = (tournamentId: string, matches: Match[]) =>
  matches.filter(m => m.tournament_id === tournamentId && (m.tournament_stage || 'group') === 'group' && !isSettled(m)).length;

/**
 * Why a knockout game can't be started or scored yet, or null when it can. A game waits for the games
 * that feed it (a final for both semi-finals), and the first knockout round for every group game plus
 * the host's "Start the knockout stage" tap. `needsStart` is false until the database can save that tap.
 * A game already under way is never locked, so nothing being played today gets stuck.
 */
export function knockoutLockReason(
  match: Match,
  tournament: Pick<Tournament, 'id' | 'format' | 'knockout_started_at'> | undefined,
  matches: Match[],
  needsStart = true
): string | null {
  if (!tournament || match.tournament_id !== tournament.id) return null;
  if (!match.tournament_stage || match.tournament_stage === 'group' || match.status !== 'upcoming') return null;
  const own = matches.filter(m => m.tournament_id === tournament.id);
  for (const source of [match.home_team_source, match.away_team_source]) {
    const feed = source?.match(/^(?:Winner|Loser) M#(\d+)$/);
    if (!feed) continue;
    const from = own.find(m => m.tournament_match_number === Number(feed[1]));
    if (from && from.status !== 'completed') return `Waiting for M#${feed[1]} to finish. This game opens once it has a full-time result.`;
  }
  const fromGroups = [match.home_team_source, match.away_team_source].some(s => !!s && !!parseGroupSource(s));
  if (tournament.format === 'group_knockout' && fromGroups) {
    const left = groupGamesLeft(tournament.id, matches);
    if (left > 0) return `Knockout games open once every group game is played. ${left} group ${left === 1 ? 'game' : 'games'} still to finish.`;
    if (needsStart && !knockoutStarted(tournament, matches)) return 'All group games are played. Start the knockout stage on the tournament page to open this game.';
    // A side still showing "1st Group A" has no team yet: never let it get a result
    if (needsStart && (match.home_team_name === match.home_team_source && !!parseGroupSource(match.home_team_source || '')
      || match.away_team_name === match.away_team_source && !!parseGroupSource(match.away_team_source || '')))
      return 'The teams for this game are not set yet. Open the tournament page so the group tables can fill the knockout games.';
  }
  return null;
}

/**
 * Brackets built by the old engine sourced the 3rd place playoff as "Loser Semi #1/#2";
 * rewrites those to "Loser M#<n>" so the result carries over like any other slot.
 */
export function upgradeLegacyMatches(matches: Match[]): Match[] {
  const semis = matches
    .filter(m => m.tournament_stage === 'semi_final')
    .sort((a, b) => (a.tournament_match_number ?? 0) - (b.tournament_match_number ?? 0));
  const fix = (source?: string) => {
    const k = source?.match(/^Loser Semi #(\d)$/)?.[1];
    const semi = k ? semis[Number(k) - 1] : undefined;
    return semi ? `Loser M#${semi.tournament_match_number}` : source;
  };
  return matches.map(m =>
    [m.home_team_source, m.away_team_source].some(s => s?.startsWith('Loser Semi #'))
      ? { ...m, home_team_source: fix(m.home_team_source), away_team_source: fix(m.away_team_source) }
      : m
  );
}

export function parseGroupSource(source: string): { rank: number; group: string } | null {
  const match = source.match(/^(\d+)(?:st|nd|rd|th)?\s+Group\s+([A-Za-z0-9]+)$/i);
  if (match) {
    return {
      rank: parseInt(match[1], 10),
      group: match[2].toUpperCase(),
    };
  }
  return null;
}

/**
 * The side whose formation / lineup columns hold the club's lineup: the away side when the club
 * plays away. Tournament and internal fixtures field the club on both sides and edit the home one.
 */
export function clubLineupSide(match: Match): 'home' | 'away' {
  return !match.tournament_id && match.match_type !== 'internal' && match.is_club_home === false ? 'away' : 'home';
}

/**
 * The club's own players on one side of a fixture, or null when that side is an outside team.
 * Tournament fixtures store is_club_home = true for every match, so their sides come from the
 * tournament's participants instead: an internal team fields its roster (the whole squad if it has none).
 */
export function clubSidePlayers(
  match: Match,
  side: 'home' | 'away',
  squad: ClubMember[],
  participants: TournamentParticipant[],
  internalTeams: InternalTeam[],
): ClubMember[] | null {
  if (match.tournament_id) {
    const teamName = side === 'home' ? match.home_team_name : match.away_team_name;
    const participant = participants.find(p => p.tournament_id === match.tournament_id && p.name === teamName);
    if (participant?.team_type !== 'internal') return null;
    const roster = new Set(internalTeams.find(t => t.id === participant.internal_team_id)?.player_ids ?? []);
    return roster.size > 0 ? squad.filter(p => roster.has(p.id)) : squad;
  }
  if (match.match_type === 'internal') return squad;
  return (side === 'home') === (match.is_club_home ?? true) ? squad : null;
}

/**
 * Short scoreboard name for one side (shown on narrow screens). Tournament sides use their
 * participant's short name, since is_club_home is true for every tournament fixture; otherwise
 * the club's or opponent's short name. Falls back to the team name's initials.
 */
export function sideShortName(
  match: Match,
  side: 'home' | 'away',
  clubShortName: string | undefined,
  participants: TournamentParticipant[],
): string {
  const name = (side === 'home' ? match.home_team_name : match.away_team_name) || '';
  const explicit = match.tournament_id
    ? sideParticipant(match, side, participants)?.short_name
    : (side === 'home') === (match.is_club_home ?? true) ? clubShortName : match.opponent_short_name;
  const words = name.trim().split(/\s+/).filter(Boolean);
  const initials = words.length > 1 ? words.map(w => w[0]).join('') : words[0] || '';
  return (explicit || initials.slice(0, 4)).toUpperCase();
}

const sideParticipant = (match: Match, side: 'home' | 'away', participants: TournamentParticipant[]) => {
  const name = side === 'home' ? match.home_team_name : match.away_team_name;
  return participants.find(p => p.tournament_id === match.tournament_id && p.name === name);
};

export const OPPONENT_COLOR = '#3B82F6';

/**
 * Brand color for one side of a fixture (crest, confetti, stat bars). The club's color goes to the
 * club's own side, never just "home". Tournament sides use their participant's or internal team's color.
 */
export function sideColor(
  match: Match,
  side: 'home' | 'away',
  clubColor: string,
  participants: TournamentParticipant[],
  internalTeams: InternalTeam[],
): string {
  const hex = (c?: string) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : undefined);
  if (match.tournament_id) {
    const p = sideParticipant(match, side, participants);
    const own = hex(p?.color) || hex(internalTeams.find(t => t.id === p?.internal_team_id)?.color);
    if (own) return own;
    return side === 'home' ? clubColor : OPPONENT_COLOR;
  }
  return (side === 'home') === (match.is_club_home ?? true) ? clubColor : OPPONENT_COLOR;
}

/** The draw is made and the first game's day has come (by local date), whatever the cup's status says */
export function isGameDay(matches: Pick<Match, 'match_date' | 'status'>[], now: number): boolean {
  const d = new Date(now);
  const today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return matches.some(m => m.status !== 'cancelled' && !!m.match_date && m.match_date.slice(0, 10) <= today);
}
