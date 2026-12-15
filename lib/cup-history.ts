// Cup history: one page per cup a club runs every year ("Northside Summer Cup winners"), built from each
// year's tournament on the platform. Years are joined by the host club and the cup's name without the
// year ("Northside Summer Cup 2026" and "Northside Summer Cup 2027" are one cup).
// shortcut: name matching only, so a renamed cup starts a new history; add a "same cup as" column if hosts ask.
import { siteDay } from './dates';
import { tournamentPath } from './slugs';
import { topScorers, winnerSide } from './tournament-stats';
import { isWinnerOnly } from './tournament-engine';
import type { Match, MatchEvent, Tournament, TournamentStanding } from './supabase/types';

/** The cup's name with years and seasons taken out: "Summer Cup 2026" and "2025/26 Summer Cup" are both "Summer Cup" */
export function cupBaseName(name: string): string {
  return name.replace(/\b(19|20)\d{2}(\s*[/-]\s*(19|20)?\d{2})?\b/g, ' ').replace(/\s+/g, ' ').replace(/^[\s,:-]+|[\s,:-]+$/g, '').trim() || name.trim();
}

export const cupKey = (name: string) => cupBaseName(name).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** The history key of one tournament: its name plus its age group, without the year */
export const tournamentCupKey = (t: Pick<Tournament, 'name' | 'age_group'>) => cupKey(`${t.name}${t.age_group && !t.name.includes(t.age_group) ? ` ${t.age_group}` : ''}`);
export const cupHistoryPath = (clubSlug: string, t: Pick<Tournament, 'name' | 'age_group'>) => `/${clubSlug}/cups/${tournamentCupKey(t)}`;

/** The year a tournament belongs to: from its name, else its start date */
export function cupYear(t: Pick<Tournament, 'name' | 'start_date' | 'season'>): string {
  return /\b(19|20)\d{2}\b/.exec(t.name)?.[0] || (t.start_date ? siteDay(t.start_date).slice(0, 4) : '') || /\b(19|20)\d{2}\b/.exec(t.season || '')?.[0] || '';
}

/** The cup's name with its year, for headlines: "Northside Summer Cup 2027" */
export function cupNameWithYear(t: Pick<Tournament, 'name' | 'start_date' | 'season'>): string {
  const y = cupYear(t);
  return /\b(19|20)\d{2}\b/.test(t.name) || !y ? t.name : `${t.name} ${y}`;
}

export interface CupResult {
  winner: string;
  runnerUp: string | null;
  /** From the winner's side, "2-1"; null for a league */
  score: string | null;
  /** "4-3" when the final went to penalties */
  pens: string | null;
  final: Match | null;
  topScorer: { name: string; team: string; goals: number } | null;
  teams: number;
  goals: number;
}

const done = (m: Match) => m.status === 'completed';

/** Who won a tournament: its final, else (a league) the table once every game is played. Null until then. */
export function cupResult(
  t: Pick<Tournament, 'id' | 'is_junior'>,
  matches: Match[],
  events: MatchEvent[],
  standings: () => TournamentStanding[],
  teams: number,
  showName: (n: string) => string = n => n,
): CupResult | null {
  const games = matches.filter(m => m.tournament_id === t.id && m.status !== 'cancelled');
  if (!games.length) return null;
  const final = games.find(m => m.tournament_stage === 'final');
  let winner = '', runnerUp: string | null = null, score: string | null = null, pens: string | null = null;
  if (final) {
    if (!done(final)) return null;
    const side = winnerSide(final);
    if (!side) return null;
    winner = side === 'home' ? final.home_team_name : final.away_team_name;
    runnerUp = side === 'home' ? final.away_team_name : final.home_team_name;
    // A final saved with only who won has no score to show
    score = isWinnerOnly(final) ? null : side === 'home' ? `${final.home_score}-${final.away_score}` : `${final.away_score}-${final.home_score}`;
    if (final.home_score === final.away_score && !isWinnerOnly(final)) {
      const [h, a] = [final.home_penalty_score ?? 0, final.away_penalty_score ?? 0];
      pens = side === 'home' ? `${h}-${a}` : `${a}-${h}`;
    }
  } else {
    if (games.some(m => m.tournament_stage && m.tournament_stage !== 'group') || !games.every(done)) return null;
    const table = standings();
    if (!table[0]) return null;
    winner = table[0].name;
    runnerUp = table[1]?.name || null;
  }
  const ids = new Set(games.map(m => m.id));
  const top = topScorers(games, events.filter(e => ids.has(e.match_id)))[0];
  return {
    winner, runnerUp, score, pens, final: final || null, teams,
    goals: games.filter(done).reduce((s, m) => s + m.home_score + m.away_score, 0),
    topScorer: top ? { name: showName(top.name), team: top.team, goals: top.goals } : null,
  };
}

export interface CupEdition { tournament: Tournament; year: string; href: string; result: CupResult | null }

/**
 * Every year of one cup at one club, oldest first. Age groups (parent_id) stay with their own age group's history
 * through their name, so "Summer Cup Under 12s" is its own cup.
 */
export function cupEditions(
  clubSlug: string,
  key: string,
  tournaments: Tournament[],
  result: (t: Tournament) => CupResult | null,
): CupEdition[] {
  return tournaments
    .filter(t => tournamentCupKey(t) === key)
    .sort((a, b) => (a.start_date || '').localeCompare(b.start_date || ''))
    .map(t => ({ tournament: t, year: cupYear(t), href: tournamentPath(clubSlug, t), result: result(t) }));
}


const day = (d: string, o: Intl.DateTimeFormatOptions, zone?: string) => new Date(`${siteDay(d, zone)}T12:00:00Z`).toLocaleDateString('en-AU', { ...o, timeZone: 'UTC' });
const longDate = (d: string, zone?: string) => day(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }, zone);
const plainDate = (d: string, zone?: string) => day(d, { day: 'numeric', month: 'long', year: 'numeric' }, zone);
const TIMES = ['', 'once', 'twice'];
const times = (n: number) => TIMES[n] || `${n} times`;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
const placeOf = (t: Pick<Tournament, 'venue'>) => t.venue?.trim() || '';

export interface CupHistory {
  base: string;
  /** Years played, oldest first */
  finished: (CupEdition & { result: CupResult })[];
  /** The next year still to come, if one is set up */
  next: CupEdition | null;
  answer: string;
  records: { label: string; value: string }[];
  faqs: { q: string; a: string }[];
}

/** The words of a cup history page, from its editions. Null until one year is finished. House rules as the write-ups: facts only. */
/** `zone`: the host club's time zone (clubTimeZone); cup dates are saved as UTC times */
export function cupHistory(editions: CupEdition[], games: Match[], today?: string, zone?: string): CupHistory | null {
  today ??= siteDay(new Date().toISOString(), zone);
  const finished = editions.filter((e): e is CupEdition & { result: CupResult } => !!e.result);
  if (!finished.length) return null;
  const base = cupBaseName(editions[0].tournament.name) + (editions[0].tournament.age_group && !editions[0].tournament.name.includes(editions[0].tournament.age_group) ? ` ${editions[0].tournament.age_group}` : '');
  const latest = finished.at(-1)!;
  const next = editions.find(e => !e.result && (e.tournament.start_date ? siteDay(e.tournament.start_date, zone) : '') >= today) || null;
  const r = latest.result;
  const where = placeOf(latest.tournament);
  const finalBit = r.runnerUp && r.score ? `, beating ${r.runnerUp} ${r.score}${r.pens ? ` (${r.pens} on penalties)` : ''} in the final${where ? ` at ${where}` : ''}` : r.runnerUp ? `, finishing ahead of ${r.runnerUp}` : '';
  const answer = [
    `${r.winner} won the ${latest.year} ${base}${finalBit}.`,
    `The cup has been played ${times(finished.length)}${next?.tournament.start_date ? `, and the ${next.year} cup is on ${longDate(next.tournament.start_date, zone)}` : ''}.`,
  ].join(' ');

  // Records
  const wins = new Map<string, number>();
  for (const e of finished) wins.set(e.result.winner, (wins.get(e.result.winner) || 0) + 1);
  const most = Math.max(...wins.values());
  const winners = [...wins].filter(([, n]) => n === most).map(([w]) => w);
  const ids = new Map(finished.map(e => [e.tournament.id, e.year]));
  const big = games
    .filter(m => ids.has(m.tournament_id || '') && m.status === 'completed' && m.home_score !== m.away_score)
    .sort((a, b) => Math.abs(b.home_score - b.away_score) - Math.abs(a.home_score - a.away_score))[0];
  const bigWin = big && (big.home_score > big.away_score
    ? `${big.home_team_name} ${big.home_score}-${big.away_score} ${big.away_team_name}`
    : `${big.away_team_name} ${big.away_score}-${big.home_score} ${big.home_team_name}`);
  const scorer = finished.filter(e => e.result.topScorer).sort((a, b) => b.result.topScorer!.goals - a.result.topScorer!.goals)[0];
  const records = [
    { label: 'Most wins', value: `${list(winners)} (${most}${winners.length > 1 ? ' each' : ''})` },
    ...(bigWin ? [{ label: 'Biggest win', value: `${bigWin}, ${ids.get(big.tournament_id!)}` }] : []),
    ...(scorer ? [{ label: 'Most goals in one cup', value: `${scorer.result.topScorer!.name}, ${scorer.result.topScorer!.goals} (${scorer.year})` }] : []),
    { label: 'Teams', value: list(finished.map(e => `${e.result.teams} in ${e.year}`)) },
  ];

  const places = [...new Set(finished.map(e => placeOf(e.tournament)).filter(Boolean))];
  const finalDay = r.final?.match_date || latest.tournament.start_date;
  const faqs = [
    {
      q: `Who won the ${base} in ${latest.year}?`,
      a: `${r.winner}.${r.runnerUp && r.score ? ` They beat ${r.runnerUp} ${r.score}${r.pens ? ` (${r.pens} on penalties)` : ''} in the final${where ? ` at ${where}` : ''}${finalDay ? ` on ${plainDate(finalDay, zone)}` : ''}.` : ''}`,
    },
    ...(next?.tournament.start_date ? [{
      q: `When is the next ${base}?`,
      a: `${longDate(next.tournament.start_date, zone)}${placeOf(next.tournament) ? ` at ${placeOf(next.tournament)}` : ''}.${next.tournament.entry_deadline && siteDay(next.tournament.entry_deadline, zone) >= today ? ` Entries close on ${plainDate(next.tournament.entry_deadline, zone)}.` : ''}`,
    }] : []),
    ...(places.length ? [{
      q: `Where is the ${base} played?`,
      a: places.length === 1 ? `Every ${base} so far has been at ${places[0]}.` : `It has been played at ${list(places)}.`,
    }] : []),
    {
      q: `Who has won the ${base} the most?`,
      a: most > 1 ? `${list(winners)}, with ${most} wins${winners.length > 1 ? ' each' : ''}.` : `No team has won it more than once. The winners so far: ${list(finished.map(e => `${e.result.winner} (${e.year})`))}.`,
    },
  ];
  return { base, finished, next, answer, records, faqs };
}
