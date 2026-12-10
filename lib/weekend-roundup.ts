// Weekend round-up (/scores/weekend/{saturday}): one short article a weekend about every result clubs
// logged on itsfootball.club, published Monday 9 am Sydney time once 3 or more games have results.
// Club-level highlights only (biggest win, most goals, busiest club, clean sheets, cups finished), never
// player names, so junior players stay private. Games whose team hides its scores aren't counted.
// Same house rules as the match articles: facts from the data, plain verbs, no opinion words, no closing line.
import { SITE_TIME_ZONE, siteDay } from './dates';
import { uniqueGames } from './home-scores';

export const ROUNDUP_MIN_GAMES = 3;
const DAY = 86400000;

/** The local (Sydney) date of a match_date: a plain date as it is, a timestamp in Sydney time */
export const localDay = (at: string, zone?: string) => siteDay(at, zone);
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const weekday = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
export const isSaturday = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && weekday(d) === 6;
export const sundayOf = (sat: string) => addDays(sat, 1);

/** Sydney's date and time now, as "2026-12-08 09:00" */
const sydneyNow = (now: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: SITE_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
/** The round-up for this Saturday is out: it's Monday 9 am in Sydney or later */
export const roundupOut = (sat: string, now = new Date()) => sydneyNow(now) >= `${addDays(sat, 2)} 09:00`;

/** The last `n` Saturdays whose round-up is out, newest first */
export function recentSaturdays(n: number, now = new Date()): string[] {
  let d = sydneyNow(now).slice(0, 10);
  while (weekday(d) !== 6 || !roundupOut(d, now)) d = addDays(d, -1);
  return Array.from({ length: n }, (_, i) => addDays(d, -7 * i));
}

export const weekendPath = (sat: string) => `/scores/weekend/${sat}`;

export interface WeekendGame {
  href: string;
  club: { name: string; slug: string };
  at: string;
  /** The club's time zone (clubTimeZone), for which day the game was on */
  zone?: string;
  home: string;
  away: string;
  homeScore: number;
  awayScore: number;
  /** The club's own side (club games); null for tournament games */
  ourSide: 'home' | 'away' | null;
  team: string | null;
  /** A final, with its cup, when the game decided one */
  cupFinal?: { name: string; href: string; writeupHref: string; homePens?: number | null; awayPens?: number | null } | null;
}

export interface WeekendRoundup {
  headline: string;
  lead: string;
  paragraphs: string[];
  stats: { label: string; value: string }[];
  description: string;
  games: number;
}

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const num = (n: number) => WORDS[n] ?? String(n);
const day = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-AU', { ...o, timeZone: 'UTC' });
/** "6 and 7 December 2026", "31 January and 1 February 2027", "31 December 2026 and 1 January 2027" */
export function weekendDates(sat: string): string {
  const sun = sundayOf(sat);
  if (sat.slice(0, 7) === sun.slice(0, 7)) return `${day(sat, { day: 'numeric' })} and ${day(sun, { day: 'numeric', month: 'long', year: 'numeric' })}`;
  if (sat.slice(0, 4) === sun.slice(0, 4)) return `${day(sat, { day: 'numeric', month: 'long' })} and ${day(sun, { day: 'numeric', month: 'long', year: 'numeric' })}`;
  return `${day(sat, { day: 'numeric', month: 'long', year: 'numeric' })} and ${day(sun, { day: 'numeric', month: 'long', year: 'numeric' })}`;
}
const link = (t: string, h: string) => `[${t}](${h})`;
const line = (g: WeekendGame) => `${g.home} ${g.homeScore}-${g.awayScore} ${g.away}`;

/** The weekend's article, or null below ROUNDUP_MIN_GAMES results. `games`: finished, scores public, listed clubs only. */
export function weekendRoundup(sat: string, all: WeekendGame[]): WeekendRoundup | null {
  const sun = sundayOf(sat);
  const mine = all.filter(g => [sat, sun].includes(localDay(g.at, g.zone)));
  // Both clubs may log the same game: count it once (the records still count for each club's own lines)
  const games = uniqueGames(mine.map(g => ({ ...g, state: 'ft' }))) as (WeekendGame & { state: string })[];
  if (games.length < ROUNDUP_MIN_GAMES) return null;
  const onSat = games.filter(g => localDay(g.at, g.zone) === sat).length;
  const onSun = games.length - onSat;
  const goals = games.reduce((s, g) => s + g.homeScore + g.awayScore, 0);
  const clubs = new Set(mine.map(g => g.club.slug));
  const homeWins = games.filter(g => g.homeScore > g.awayScore).length;
  const draws = games.filter(g => g.homeScore === g.awayScore).length;
  const cleanSheets = games.reduce((s, g) => s + Number(g.homeScore === 0) + Number(g.awayScore === 0), 0);
  const dates = weekendDates(sat);

  const lead = [
    `Clubs on itsfootball.club logged ${games.length} results on the weekend of ${dates}${onSat && onSun ? `, ${onSat} on Saturday and ${onSun} on Sunday` : onSat ? ', all on Saturday' : ', all on Sunday'}.`,
    goals ? `${goals === 1 ? 'One goal' : `${goals} goals`} went in.` : 'No goals went in.',
  ].join(' ');

  const paragraphs: string[] = [];
  const margin = (g: WeekendGame) => Math.abs(g.homeScore - g.awayScore);
  const biggest = [...games].sort((a, b) => margin(b) - margin(a) || (b.homeScore + b.awayScore) - (a.homeScore + a.awayScore))[0];
  const mostGoals = [...games].sort((a, b) => (b.homeScore + b.awayScore) - (a.homeScore + a.awayScore))[0];
  const big = biggest && margin(biggest) >= 2 ? `The biggest win was ${link(line(biggest), biggest.href)}${biggest.team ? ` (${biggest.team})` : ''}.` : '';
  const most = mostGoals && mostGoals !== biggest && mostGoals.homeScore + mostGoals.awayScore >= 5
    ? `The most goals came in ${link(line(mostGoals), mostGoals.href)}, with ${mostGoals.homeScore + mostGoals.awayScore}.` : '';
  if (big || most) paragraphs.push([big, most].filter(Boolean).join(' '));

  // Club lines: each club's own records (club games only)
  const byClub = new Map<string, { club: WeekendGame['club']; played: number; won: number; clean: number }>();
  for (const g of mine) {
    if (!g.ourSide) continue;
    const [f, a] = g.ourSide === 'home' ? [g.homeScore, g.awayScore] : [g.awayScore, g.homeScore];
    const row = byClub.get(g.club.slug) || { club: g.club, played: 0, won: 0, clean: 0 };
    row.played++;
    if (f > a) row.won++;
    if (a === 0) row.clean++;
    byClub.set(g.club.slug, row);
  }
  const rows = [...byClub.values()];
  const busiest = rows.sort((a, b) => b.played - a.played || b.won - a.won)[0];
  const tight = [...rows].sort((a, b) => b.clean - a.clean)[0];
  const clubLine = [
    busiest && busiest.played >= 3 ? `${link(busiest.club.name, `/${busiest.club.slug}`)} played the most games, ${num(busiest.played)}, and won ${num(busiest.won)} of them.` : '',
    tight && tight.clean >= 2 ? `${link(tight.club.name, `/${tight.club.slug}`)} kept ${num(tight.clean)} clean sheets.` : '',
  ].filter(Boolean);
  if (clubLine.length) paragraphs.push(clubLine.join(' '));

  // Cups decided this weekend
  for (const g of games) {
    const f = g.cupFinal;
    if (!f) continue;
    const pens = g.homeScore === g.awayScore && f.homePens != null && f.awayPens != null && f.homePens !== f.awayPens;
    const homeWon = g.homeScore > g.awayScore || (pens && f.homePens! > f.awayPens!);
    if (g.homeScore === g.awayScore && !pens) continue;
    const [w, l] = homeWon ? [g.home, g.away] : [g.away, g.home];
    const score = homeWon ? `${g.homeScore}-${g.awayScore}` : `${g.awayScore}-${g.homeScore}`;
    const pensText = pens ? ` (${homeWon ? `${f.homePens}-${f.awayPens}` : `${f.awayPens}-${f.homePens}`} on penalties)` : '';
    paragraphs.push(`The ${link(f.name, f.href)} finished on ${localDay(g.at, g.zone) === sat ? 'Saturday' : 'Sunday'}. ${w} won it, beating ${l} ${score}${pensText} in the final. ${link('Read the tournament round-up', f.writeupHref)}.`);
  }

  const stats = [
    { label: 'results', value: String(games.length) },
    { label: 'goals', value: String(goals) },
    { label: 'clubs', value: String(clubs.size) },
    { label: 'clean sheets', value: String(cleanSheets) },
    { label: 'home wins / draws / away wins', value: `${homeWins} / ${draws} / ${games.length - homeWins - draws}` },
  ];
  return {
    headline: `Grassroots football results: ${dates}`,
    lead, paragraphs, stats, games: games.length,
    description: `${games.length} grassroots football results from clubs on itsfootball.club on ${dates}: ${goals} goals${big ? `, biggest win ${line(biggest)}` : ''}.`,
  };
}
