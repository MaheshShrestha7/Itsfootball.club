// Score sections of the platform home page (HP-2, HP-5, HP-6, HP-7, 2026-12-08): the Game of the week,
// the season counters, the club table and the pinned cup's table. Server-side reads only, through the
// public REST API, so every number is real data. Each returns null/[] when Supabase can't be asked
// (or a migration hasn't run), and the home page then hides that section.
import { CLUB_GAMES, PUBLIC_RESULTS_FILTER, RESULT_COLUMNS, listActiveClubs, publicRows, slugsReady, withGameCrests } from './supabase/club-lookup';
import { tournamentHref, type PulseClubRow } from './home-pulse';
import { isHiddenClub, isListedClub } from './public-tournaments';
import { teamOfMatch } from './teams';
import { cardPointsByTeam, computeStandings, tournamentMatchLabel } from './tournament-engine';
import type { ClubTeam, Match, MatchEvent, MatchType, Tournament, TournamentParticipant, TournamentStanding } from './supabase/types';
import { crestOf, withCrest } from '@/lib/crest';

// ---------- Club table (HP-6) ----------

export interface ClubTableGame {
  club_id: string;
  team_id: string | null;
  match_type: MatchType | null;
  tournament_id: string | null;
  is_club_home: boolean | null;
  home_score: number | null;
  away_score: number | null;
  match_date?: string;
}

export interface ClubTableRow { club_id: string; played: number; won: number; drawn: number; lost: number; goals_for: number; goals_against: number; points: number; form: string }

/**
 * Every finished club game of every team, 3 points a win (owner 2026-12-09: no first-team filter).
 * Only teams that hide their scores are left out. form = the last 5 results, newest first, when games come newest first. Sorted by points, goal difference, goals scored.
 */
export function clubTable(games: ClubTableGame[], teams: ClubTeam[]): ClubTableRow[] {
  const by = new Map<string, ClubTableRow>();
  for (const g of games) {
    if (g.home_score == null || g.away_score == null) continue;
    const team = teamOfMatch({ club_id: g.club_id, team_id: g.team_id, match_type: g.match_type ?? undefined, tournament_id: g.tournament_id ?? undefined }, teams);
    if (team?.hide_public_scores) continue;
    const home = g.is_club_home !== false;
    const gf = home ? g.home_score : g.away_score;
    const ga = home ? g.away_score : g.home_score;
    const row = by.get(g.club_id) || { club_id: g.club_id, played: 0, won: 0, drawn: 0, lost: 0, goals_for: 0, goals_against: 0, points: 0, form: '' };
    row.played++;
    row.goals_for += gf;
    row.goals_against += ga;
    if (gf > ga) { row.won++; row.points += 3; } else if (gf === ga) { row.drawn++; row.points += 1; } else row.lost++;
    // Games come newest first, so the first five are the last five played
    if (row.form.length < 5) row.form += gf > ga ? 'W' : gf === ga ? 'D' : 'L';
    by.set(g.club_id, row);
  }
  return [...by.values()].sort((a, b) =>
    b.points - a.points || (b.goals_for - b.goals_against) - (a.goals_for - a.goals_against) || b.goals_for - a.goals_for || b.won - a.won);
}

export interface ClubCupGame {
  club_id: string;
  tournament_id: string;
  match_date: string;
  home_team_name: string;
  away_team_name: string;
  home_score: number | null;
  away_score: number | null;
}
export type CupEntry = Pick<TournamentParticipant, 'tournament_id' | 'name' | 'team_type' | 'internal_team_id'>;

// "Fewa FC (35+)" and "Hornsby Everest Boys - A" are teams of Fewa FC and Hornsby Everest Boys
const baseName = (s: string) => s.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+-\s+\S{1,3}$/, '');

/**
 * Cup games on the site as club games (owner 2026-12-29: count cup games). A side counts for the host club
 * when it is one of the host's own entries, and for another club on the site when the entry carries that
 * club's name. A host's own teams playing each other count for nobody, and a game the club also logged
 * itself (same day and score) is left to that record.
 */
export function cupClubGames(cupGames: ClubCupGame[], entries: CupEntry[], clubs: { id: string; name: string }[], clubGames: ClubTableGame[] = []): ClubTableGame[] {
  const byKey = new Map<string, string>();
  for (const c of clubs) if (nameKey(c.name)) byKey.set(nameKey(c.name), c.id);
  const out: ClubTableGame[] = [];
  for (const g of cupGames) {
    if (g.home_score == null || g.away_score == null) continue;
    const side = (name: string) => {
      const entry = entries.find(e => e.tournament_id === g.tournament_id && e.name === name);
      if (entry?.team_type === 'internal') return { club: g.club_id, team: entry.internal_team_id || null };
      const club = byKey.get(nameKey(baseName(name)));
      return club ? { club, team: null } : null;
    };
    const home = side(g.home_team_name), away = side(g.away_team_name);
    if (home && away && home.club === away.club) continue;
    for (const [s, isHome] of [[home, true], [away, false]] as const) {
      if (!s) continue;
      const gf = isHome ? g.home_score : g.away_score, ga = isHome ? g.away_score : g.home_score;
      const day = g.match_date.slice(0, 10);
      const logged = clubGames.some(c => c.club_id === s.club && c.match_date?.slice(0, 10) === day &&
        (c.is_club_home !== false ? c.home_score === gf && c.away_score === ga : c.away_score === gf && c.home_score === ga));
      if (logged) continue;
      out.push({ club_id: s.club, team_id: s.team, match_type: 'tournament', tournament_id: g.tournament_id, is_club_home: isHome, home_score: g.home_score, away_score: g.away_score, match_date: g.match_date });
    }
  }
  return out;
}

/** Finished club and cup games over the last 12 months, ranked by clubTable */
export async function listClubTable(): Promise<ClubTableRow[]> {
  const since = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
  // shortcut: one page of 1,000 games each; past that, page it (fetchPaged) or move the sum into a view
  const [games, cupGames, clubs] = await Promise.all([
    publicRows<ClubTableGame>(
      `matches?select=club_id,team_id,match_type,tournament_id,is_club_home,home_score,away_score,match_date&status=eq.completed&${CLUB_GAMES}&match_date=gte.${since}&order=match_date.desc&limit=1000`, 600),
    publicRows<ClubCupGame>(
      `matches?select=club_id,tournament_id,match_date,home_team_name,away_team_name,home_score,away_score&status=eq.completed&tournament_id=not.is.null&match_date=gte.${since}&order=match_date.desc&limit=1000`, 600),
    listActiveClubs(),
  ]);
  // A test or private club's cups are sample data: only cups of listed clubs count
  const listed = new Set(clubs.filter(isListedClub).map(c => c.id));
  const realCups = (cupGames || []).filter(g => listed.has(g.club_id));
  const cupIds = [...new Set(realCups.map(g => g.tournament_id))].filter(id => /^[0-9a-f-]{36}$/i.test(id));
  const entries = cupIds.length ? (await publicRows<CupEntry>(`tournament_participants?select=tournament_id,name,team_type,internal_team_id&tournament_id=in.(${cupIds.join(',')})`, 600)) || [] : [];
  const all = [...(games || []), ...cupClubGames(realCups, entries, clubs, games || [])]
    .sort((a, b) => (b.match_date || '').localeCompare(a.match_date || ''));
  if (!all.length) return [];
  const ids = [...new Set(all.map(g => g.club_id))].filter(id => /^[0-9a-f-]{36}$/i.test(id));
  const teams = (await publicRows<ClubTeam>(`club_teams?select=id,club_id,name,short_name,is_default,hide_public_scores&club_id=in.(${ids.join(',')})&is_active=eq.true`, 600)) || [];
  return clubTable(all, teams);
}

// ---------- One row per real game ----------

type GameLike = { state: string; at: string; home: string; away: string; homeScore: number; awayScore: number };
// "St. Georges Friends FC" = "St George Friends FC": no punctuation, no plural s on any word
const nameKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).map(w => w.replace(/s$/, '')).join('');
const sameTeam = (a: string, b: string) => { const x = nameKey(a), y = nameKey(b); return !!x && !!y && (x.startsWith(y) || y.startsWith(x)); };
const sameGame = (a: GameLike, b: GameLike) => a.state === b.state && a.at.slice(0, 10) === b.at.slice(0, 10) && (
  (sameTeam(a.home, b.home) && sameTeam(a.away, b.away) && a.homeScore === b.homeScore && a.awayScore === b.awayScore) ||
  (sameTeam(a.home, b.away) && sameTeam(a.away, b.home) && a.homeScore === b.awayScore && a.awayScore === b.homeScore));

/**
 * When both clubs log the same game (same day, state and score; names can differ, like "Hornsby North FC"
 * and "Hornsby North FC 40+"), keep the first record. The crest row's form line still uses every record.
 */
export function uniqueGames<T extends GameLike>(games: T[]): T[] {
  const out: T[] = [];
  for (const g of games) if (!out.some(o => sameGame(o, g))) out.push(g);
  return out;
}

// ---------- Counters (HP-5) ----------

/** The row count of a public REST query (Prefer: count=exact on a 1-row read); null when unknown */
async function countRows(path: string): Promise<number | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    const res = await fetch(`${url}/rest/v1/${path}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: 'count=exact', Range: '0-0' },
      next: { revalidate: 600 },
    });
    const total = Number(res.headers.get('content-range')?.split('/')[1]);
    return res.ok && Number.isFinite(total) ? total : null;
  } catch {
    return null;
  }
}

export interface HomeCounts { games: number | null; goals: number | null; news: number | null }

export async function listHomeCounts(): Promise<HomeCounts> {
  const now = `${new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 13)}:59:59Z`;
  const [games, goals, news] = await Promise.all([
    countRows(`matches?select=id&status=eq.completed&${PUBLIC_RESULTS_FILTER}`),
    countRows('match_events?select=id&event_type=in.(goal,penalty,own_goal)'),
    countRows(`news_articles?select=id&published_at=lte.${now}`),
  ]);
  return { games, goals, news };
}

// ---------- Game of the week (HP-2), picked in Mission Control -> Matchday ----------

export interface HomeGameOfWeek {
  id: string;
  club_id: string;
  slug?: string | null;
  status: 'upcoming' | 'live' | 'halftime' | 'completed' | 'postponed' | 'cancelled';
  home_score: number;
  away_score: number;
  home_team_name: string;
  away_team_name: string;
  home_team_logo: string | null;
  away_team_logo: string | null;
  match_date: string;
  current_minute: number | null;
  venue: string | null;
  /** Goals and cards, newest first: the minute, what and which side. No player names on the platform home page. */
  events: { minute: number; added_minute: number | null; event_type: 'goal' | 'penalty' | 'own_goal' | 'yellow_card' | 'red_card'; team_side: 'home' | 'away' | null }[];
}

export async function findGameOfWeek(): Promise<HomeGameOfWeek | null> {
  // gotw_match_id: migration 20261209; before it runs this read fails and the section stays hidden
  const pick = (await publicRows<{ gotw_match_id: string | null }>('platform_home_demo?select=gotw_match_id&limit=1', 60))?.[0]?.gotw_match_id;
  if (!pick || !/^[0-9a-f-]{36}$/i.test(pick)) return null;
  const [rows, events] = await Promise.all([
    publicRows<Omit<HomeGameOfWeek, 'events'> & { team_id: string | null; match_type: MatchType | null; tournament_id: string | null }>(
      `matches?select=${RESULT_COLUMNS},venue&id=eq.${pick}&${PUBLIC_RESULTS_FILTER}&limit=1`, 30),
    publicRows<HomeGameOfWeek['events'][number]>(
      `match_events?select=minute,added_minute,event_type,team_side&match_id=eq.${pick}&event_type=in.(goal,penalty,own_goal,yellow_card,red_card)&order=minute.desc,created_at.desc&limit=12`, 30),
  ]);
  const game = rows?.[0];
  if (!game) return null;
  // Same junior rule as the club's own pages: a team that hides its scores never shows here
  const teams = (await publicRows<ClubTeam>(`club_teams?select=id,club_id,name,short_name,is_default,hide_public_scores&club_id=eq.${game.club_id}&is_active=eq.true`, 300)) || [];
  const team = teamOfMatch({ club_id: game.club_id, team_id: game.team_id, match_type: game.match_type ?? undefined, tournament_id: game.tournament_id ?? undefined }, teams);
  if (team?.hide_public_scores) return null;
  return { ...(await withGameCrests([game]))[0], events: events || [] };
}

// ---------- Cup spotlight (HP-7): the tournament pinned to the home slider ----------

export interface HomeCup {
  name: string;
  href: string;
  club: { name: string; logo_url: string | null };
  /** Group letter, or null for a league */
  group: string | null;
  standings: TournamentStanding[];
  /** How many teams in the shown group go through (a tick line under them) */
  advancing: number;
  next: { home: string; away: string; at: string; label: string | null } | null;
}

type CupRow = Pick<Tournament, 'id' | 'name' | 'status' | 'points_win' | 'points_draw' | 'points_loss' | 'tie_breakers' | 'teams_advancing_per_group'> & { club_id: string; slug?: string | null; previous_slugs?: string[] | null };

export async function findHomeCup(): Promise<HomeCup | null> {
  const cupCols = (await slugsReady('tournaments')) ? 'slug,previous_slugs,' : '';
  const cols = `id,${cupCols}club_id,name,status,points_win,points_draw,points_loss,tie_breakers,teams_advancing_per_group`;
  const pinned = (await publicRows<CupRow>(`tournaments?select=${cols}&pin_to_home_slider=eq.true&status=eq.ongoing&order=created_at.desc&limit=1`, 120))?.[0];
  if (!pinned) return null;
  const club = (await publicRows<PulseClubRow>(`clubs?select=id,name,short_name,slug,logo_url,primary_color,secondary_color,config&id=eq.${pinned.club_id}&is_active=eq.true&limit=1`, 300))?.[0];
  if (!club || isHiddenClub(club)) return null;
  // An age-group cup keeps its teams on its age groups (parent_id); show the first one that has a draw
  const children = (await publicRows<CupRow>(`tournaments?select=${cols}&parent_id=eq.${pinned.id}&order=created_at`, 120)) || [];
  for (const t of [pinned, ...children]) {
    const [parts, games] = await Promise.all([
      publicRows<TournamentParticipant>(`tournament_participants?select=*&tournament_id=eq.${t.id}`, 60),
      publicRows<Match>(`matches?select=*&tournament_id=eq.${t.id}&order=match_date,match_time`, 30),
    ]);
    if (!parts?.length || !games?.length) continue;
    const ids = games.map(m => m.id).slice(0, 150);
    const events = (await publicRows<MatchEvent>(`match_events?select=*&match_id=in.(${ids.join(',')})&event_type=in.(yellow_card,red_card)`, 60)) || [];
    const groups = [...new Set(parts.map(p => p.group).filter((g): g is string => !!g))].sort();
    // The group with a game on now, else the first
    const liveGroup = games.find(m => m.status === 'live' || m.status === 'halftime')?.tournament_group?.replace(/^Group\s+/i, '');
    const group = groups.length ? (liveGroup && groups.includes(liveGroup) ? liveGroup : groups[0]) : null;
    const standings = computeStandings(games, parts.map(withCrest), {
      group: group || undefined,
      pointsWin: t.points_win ?? 3, pointsDraw: t.points_draw ?? 1, pointsLoss: t.points_loss ?? 0,
      tieBreakers: t.tie_breakers, cardPoints: cardPointsByTeam(games, events), lotSeed: t.id,
    });
    const next = games.find(m => m.status === 'upcoming' && m.home_team_name && m.away_team_name);
    return {
      name: t.name,
      href: tournamentHref(club, pinned),
      club: { name: club.short_name || club.name, logo_url: crestOf(club) },
      group,
      standings: standings.slice(0, 6),
      advancing: group ? (t.teams_advancing_per_group ?? 2) : 0,
      next: next ? { home: next.home_team_name, away: next.away_team_name, at: next.match_date, label: tournamentMatchLabel(next) } : null,
    };
  }
  return null;
}
