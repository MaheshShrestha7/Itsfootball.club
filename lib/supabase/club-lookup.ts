import type { CalendarEvent, CalendarMatch } from '../calendar';
import {
  buildHomePulse,
  type HomePulseItem,
  type PulseClubRow,
  type PulseEventRow,
  type PulseFinalMatchRow,
  type PulseNewsRow,
  type PulseTournamentRow,
} from '../home-pulse';
import { fetchPaged } from '../paged';
import { previewReady } from '../tournament-preview';
import { WRITEUP_LABELS, writeupKinds, writeupTime, type WriteupKind } from '../tournament-writeups';
import { cupNameWithAge } from '../hosted-tournaments';
import { SITE_TIME_ZONE, zonedTimeToIso } from '../dates';
import { isPrivateClub, type SummaryMatch } from '../public-tournaments';
import { squadPlayerIds, teamOfMatch } from '../teams';
import type { ClubMember, ClubTeam, ClubTeamMember, MatchType } from './types';
import { cachedPublicJson } from '../edge-cache';
import { hasCrest, withCrest, withMatchCrests, SLOT_NAME, type CrestOwner } from '@/lib/crest';

// Lightweight server-side lookups for <title>/OG metadata (findClubBySlug and friends) and the sitemap.
// Mirrors the slug/previous_slugs matching logic in lib/club-context.tsx's selectClubBySlug.

export interface ClubMetadataRow {
  id: string;
  name: string;
  short_name: string;
  motto: string | null;
  logo_url: string | null;
  banner_url: string | null;
  /** The club colour (hex), for its link preview card */
  primary_color?: string | null;
  slug: string;
  previous_slugs: string[] | null;
  stadium_name: string | null;
  stadium_address: string | null;
  founded_year: number | null;
  /** config.kind 'event': a tournament-only club; config.hidden: a hidden test club; config.private: hidden from public view (lib/public-tournaments.ts) */
  config: { kind?: string; hidden?: boolean; private?: boolean; organiser?: string; team_size?: string; time_zone?: string; socials?: unknown; from_cup?: { id: string; slug: string } } | null;
}

export async function fetchActiveClubs(): Promise<ClubMetadataRow[] | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) return null;

  // Shared for 5 minutes across page views (lib/edge-cache.ts): this ran on every page's metadata
  const rows = await cachedPublicJson<ClubMetadataRow[]>(
    `${url}/rest/v1/clubs?select=id,name,short_name,motto,logo_url,banner_url,primary_color,slug,previous_slugs,stadium_name,stadium_address,founded_year,config&is_active=eq.true`,
    { apikey: key, Authorization: `Bearer ${key}` },
    300
  );
  return Array.isArray(rows) ? rows : null;
}

export async function findClubBySlug(slug: string): Promise<ClubMetadataRow | null> {
  if (!slug) return null;
  const clubs = await fetchActiveClubs();
  if (!clubs) return null;
  const clean = slug.toLowerCase();
  return (
    clubs.find(c => c.slug?.toLowerCase() === clean) ||
    clubs.find(c => c.previous_slugs?.some(prev => prev?.toLowerCase() === clean)) ||
    null
  );
}

export interface MatchMetadataRow {
  id: string;
  club_id: string;
  home_team_name: string;
  away_team_name: string;
  home_score: number;
  away_score: number;
  status: string;
  competition: string | null;
  match_date: string;
  match_time?: string | null;
  venue: string | null;
  ground_id?: string | null;
  is_club_home: boolean | null;
  home_team_logo: string | null;
  away_team_logo: string | null;
  team_id?: string | null;
  match_type?: string | null;
  tournament_id?: string | null;
  tournament_stage?: string | null;
  tournament_round?: number | null;
  /** When the player stats were saved */
  audited_at?: string | null;
  /** Its team hides scores publicly (junior grassroots rules): metadata must not give the score away */
  score_hidden?: boolean;
  /** Its readable URL (see matchPath), once migration 20261117_match_slugs.sql has run */
  slug?: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** What a match slug can look like (lowercase words and dashes, see match_slug_base in the migration) */
const MATCH_SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** The rows of a public REST query; null when Supabase couldn't be asked or didn't answer */
export async function publicRows<T>(path: string, revalidate = 30): Promise<T[] | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  // Shared across page views for `revalidate` seconds (lib/edge-cache.ts)
  const rows = await cachedPublicJson<unknown>(`${url}/rest/v1/${path}`, { apikey: key, Authorization: `Bearer ${key}` }, revalidate);
  return Array.isArray(rows) ? (rows as T[]) : null;
}

/**
 * True only when Supabase answered and the row isn't there, so the page can return a real 404.
 * A failed lookup counts as found: a network blip must never 404 a real match or article.
 */
async function publicRowMissing(path: string): Promise<boolean> {
  const rows = await publicRows(path);
  return rows !== null && rows.length === 0;
}

/** Whether a table has its slug columns yet (matches: 20261117_match_slugs.sql; events, tournaments:
 *  20261203_event_tournament_slugs.sql). Until then a select naming them fails, so every lookup below
 *  leaves them out and those URLs stay on the id. */
export async function slugsReady(table: 'matches' | 'events' | 'tournaments'): Promise<boolean> {
  return (await publicRows(`${table}?select=slug,previous_slugs&limit=1`, 300)) !== null;
}
export const matchSlugsReady = () => slugsReady('matches');

/** The REST filter for one of a club's matches, events or cups named by a URL param: its id, its slug or a
 *  slug it had before a rename or reschedule. null when the param can't name one. */
async function paramFilter(table: 'matches' | 'events' | 'tournaments', clubId: string, param: string): Promise<string | null> {
  if (UUID.test(param)) return `id=eq.${param}&club_id=eq.${clubId}`;
  const slug = param.toLowerCase();
  if (slug.length > 120 || !MATCH_SLUG.test(slug) || !(await slugsReady(table))) return null;
  return `club_id=eq.${clubId}&or=(slug.eq.${slug},previous_slugs.cs.{${slug}})`;
}

export type MatchParamResult =
  /** Supabase answered: no such row in this club (or the public can't see it) */
  | 'missing'
  /** Couldn't tell (lookup failed): serve the page as asked */
  | null
  | { id: string; slug: string | null };

/** The row a /{club}/{match|events|tournaments}/{param} URL names, so the club layout can 404 a missing match
 *  and send an id or old slug on to the current slug */
async function resolveParam(table: 'matches' | 'events' | 'tournaments', clubSlug: string, param: string): Promise<MatchParamResult> {
  const club = await findClubBySlug(clubSlug);
  if (!club) return null;
  const filter = await paramFilter(table, club.id, param);
  if (!filter) return 'missing';
  const ready = await slugsReady(table);
  const rows = await publicRows<{ id: string; slug?: string | null }>(`${table}?select=${ready ? 'id,slug' : 'id'}&${filter}&limit=2`);
  if (!rows) return null;
  // A slug that is one row's current slug and another's old one (can't be made by the trigger, but cheap to settle)
  const row = rows.find(r => r.slug === param.toLowerCase()) || rows[0];
  return row ? { id: row.id, slug: (ready && row.slug) || null } : 'missing';
}
export const resolveMatchParam = (clubSlug: string, param: string) => resolveParam('matches', clubSlug, param);
export const resolveEventParam = (clubSlug: string, param: string) => resolveParam('events', clubSlug, param);
export const resolveTournamentParam = (clubSlug: string, param: string) => resolveParam('tournaments', clubSlug, param);

/** A news slug this club has never used (news is public to everyone by RLS) */
export async function newsMissing(clubSlug: string, slug: string): Promise<boolean> {
  const club = await findClubBySlug(clubSlug);
  if (!club || !slug) return false;
  return publicRowMissing(`news_articles?select=id&club_id=eq.${club.id}&slug=eq.${encodeURIComponent(slug)}&limit=1`);
}

const MATCH_COLUMNS = 'id,club_id,audited_at,home_team_name,away_team_name,home_score,away_score,status,competition,match_date,match_time,venue,ground_id,is_club_home,home_team_logo,away_team_logo,team_id,match_type,tournament_id,tournament_stage,tournament_round';
/** MATCH_COLUMNS plus slug once the column exists */
const matchColumns = async () => (await matchSlugsReady() ? `${MATCH_COLUMNS},slug` : MATCH_COLUMNS);

/** One of a club's matches by the /match/{param} of its URL (id, slug or old slug), for metadata and JSON-LD */
export async function findClubMatch(clubSlug: string, param: string): Promise<MatchMetadataRow | null> {
  const club = await findClubBySlug(clubSlug);
  if (!club || !param) return null;
  const filter = await paramFilter('matches', club.id, param);
  if (!filter) return null;
  const rows = await publicRows<MatchMetadataRow>(`matches?select=${await matchColumns()}&${filter}&limit=2`);
  const row = rows?.find(r => r.slug === param.toLowerCase()) || rows?.[0];
  if (!row) return null;
  return { ...row, score_hidden: matchScoreHidden(row, await hiddenScoreTeams(row.club_id)) };
}

/**
 * Whether a finished match's report says more than its score: a goal scorer, a line-up or a Player of
 * the Match was logged (reportReady in lib/match-report.ts). A bare score is a thin page, kept out of
 * search until the club adds more. True when Supabase can't be asked, so a failed lookup never hides a page.
 */
export async function matchReportReady(matchId: string): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || !UUID.test(matchId)) return true;
  const [goals, lineups, motm] = await Promise.all([
    publicRows<{ id: string }>(`match_events?select=id&match_id=eq.${matchId}&event_type=in.(goal,penalty,own_goal)&limit=1`),
    publicRows<{ home_lineup_coords: unknown[] | null; away_lineup_coords: unknown[] | null }>(`matches?select=home_lineup_coords,away_lineup_coords&id=eq.${matchId}&limit=1`),
    // public_match_motm (migration 20261165) answers with one id or null, not rows
    fetch(`${url}/rest/v1/rpc/public_match_motm?p_match_id=${matchId}`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, next: { revalidate: 30 } })
      .then(res => (res.ok ? res.json() : undefined), () => undefined) as Promise<string | null | undefined>,
  ]);
  if (goals === null || lineups === null) return true;
  return goals.length > 0 || !!lineups[0]?.home_lineup_coords?.length || !!lineups[0]?.away_lineup_coords?.length || !!motm;
}

/** Whether a completed event carries a cup write-up: at least one of its linked games has a score.
 *  False when Supabase can't be asked, so the page only claims a report it is sure of. */
export async function eventHasResults(eventId: string): Promise<boolean> {
  if (!UUID.test(eventId)) return false;
  const rows = await publicRows<{ id: string }>(`matches?select=id&event_id=eq.${eventId}&status=eq.completed&home_score=not.is.null&away_score=not.is.null&limit=1`);
  return !!rows?.length;
}

/** A club's live and upcoming match fixtures, for schema.org SportsEvent markup */
export async function listClubLiveMatches(clubId: string, limit = 5): Promise<MatchMetadataRow[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || !/^[0-9a-f-]{36}$/i.test(clubId)) return [];

  try {
    const res = await fetch(
      `${url}/rest/v1/matches?select=${await matchColumns()}&club_id=eq.${encodeURIComponent(clubId)}&order=match_date.desc&limit=20`,
      {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
        next: { revalidate: 30 },
      }
    );
    if (!res.ok) return [];
    const rows: MatchMetadataRow[] = await res.json();
    const hidden = await hiddenScoreTeams(clubId);
    const enriched = rows.map(r => ({ ...r, score_hidden: matchScoreHidden(r, hidden) }));

    // Prioritise live fixtures ('live', 'halftime'), followed by upcoming fixtures
    const live = enriched.filter(m => m.status === 'live' || m.status === 'halftime');
    if (live.length > 0) return live.slice(0, limit);
    const upcoming = enriched.filter(m => m.status === 'upcoming');
    if (upcoming.length > 0) return upcoming.slice(0, limit);
    return enriched.slice(0, limit);
  } catch {
    return [];
  }
}

async function fetchOne<T>(table: string, select: string, id: string): Promise<T | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  try {
    const res = await fetch(`${url}/rest/v1/${table}?select=${select}&id=eq.${id}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      next: { revalidate: 60 },
    });
    if (!res.ok) return null;
    const rows: T[] = await res.json();
    return rows[0] || null;
  } catch {
    return null;
  }
}

export interface EventMetadataRow {
  id: string;
  /** Missing until migration 20261203_event_tournament_slugs.sql runs */
  slug?: string | null;
  club_id: string;
  title: string;
  category: string | null;
  start_time: string | null;
  end_time: string | null;
  location: string | null;
  description: string | null;
  /** Missing until migration 20261115_event_flyers.sql runs */
  flyer_url?: string | null;
  completed_at?: string | null;
}

/** Public events only (row-level security hides private ones from the anon key).
 *  `*` rather than a column list, so the lookup still works before newer columns (flyer_url) exist. */
export const findEventById = (eventId: string) =>
  fetchOne<EventMetadataRow>('events', '*', eventId);

export interface TournamentMetadataRow {
  id: string;
  slug?: string | null;
  previous_slugs?: string[] | null;
  club_id: string;
  name: string;
  season: string | null;
  format: string | null;
  venue: string | null;
  banner_url: string | null;
  start_date: string | null;
  end_date: string | null;
  description: string | null;
}

export const findTournamentById = (tournamentId: string) =>
  fetchOne<TournamentMetadataRow>('tournaments', 'id,club_id,name,season,format,venue,banner_url,start_date,end_date,description', tournamentId);

/** One of a club's rows by the URL param of its page (id, slug or old slug), for metadata and JSON-LD */
async function findClubRow<T>(table: 'events' | 'tournaments', select: string, clubSlug: string, param: string): Promise<T | null> {
  const club = await findClubBySlug(clubSlug);
  if (!club || !param) return null;
  const filter = await paramFilter(table, club.id, param);
  if (!filter) return null;
  const rows = await publicRows<T & { slug?: string | null }>(`${table}?select=${select}&${filter}&limit=2`, 60);
  return rows?.find(r => r.slug === param.toLowerCase()) || rows?.[0] || null;
}

/** A club's public event by its /events/{param} (`*`: see findEventById) */
export const findClubEvent = (clubSlug: string, param: string) => findClubRow<EventMetadataRow>('events', '*', clubSlug, param);

/** A club cup by its /tournaments/{param}; slug comes with it once previous_slugs exists (see tournamentPath) */
export const findClubTournament = async (clubSlug: string, param: string) =>
  findClubRow<TournamentMetadataRow>('tournaments', `id,club_id,name,season,format,venue,banner_url,start_date,end_date,description${(await slugsReady('tournaments')) ? ',slug,previous_slugs' : ''}`, clubSlug, param);

export interface EventTournamentRow extends TournamentMetadataRow {
  slug: string | null;
  status: string | null;
  /** Teams entered, for deciding whether the page is worth indexing */
  team_count: number;
  team_names: string[];
  /** Its matches, for the server-rendered summary and structured data */
  matches: EventMatchRow[];
}

export interface EventMatchRow extends SummaryMatch {
  id: string;
  venue: string | null;
}

/** The tournament of a tournament-only club (lib/public-tournaments.ts), with its teams and matches */
export async function findEventTournament(clubId: string): Promise<EventTournamentRow | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || !/^[0-9a-f-]{36}$/i.test(clubId)) return null;
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  try {
    const res = await fetch(
      `${url}/rest/v1/tournaments?select=id,club_id,name,slug,status,season,format,venue,banner_url,start_date,end_date,description&club_id=eq.${clubId}&order=created_at&limit=1`,
      { headers, next: { revalidate: 60 } }
    );
    if (!res.ok) return null;
    const tournament = ((await res.json()) as Omit<EventTournamentRow, 'team_count'>[])[0];
    if (!tournament) return null;
    const [teams, matches] = await Promise.all([
      fetch(`${url}/rest/v1/tournament_participants?select=name&tournament_id=eq.${tournament.id}`, { headers, next: { revalidate: 60 } }),
      fetch(
        `${url}/rest/v1/matches?select=id,home_team_name,away_team_name,match_date,venue,status,home_score,away_score,home_penalty_score,away_penalty_score,winner_side,tournament_stage&tournament_id=eq.${tournament.id}&order=match_date`,
        { headers, next: { revalidate: 60 } }
      ),
    ]);
    const team_names = teams.ok ? ((await teams.json()) as { name: string }[]).map(t => t.name).filter(Boolean) : [];
    return { ...tournament, team_count: team_names.length, team_names, matches: matches.ok ? ((await matches.json()) as EventMatchRow[]) : [] };
  } catch {
    return null;
  }
}

export interface NewsMetadataRow {
  id: string;
  title: string;
  slug: string;
  summary: string | null;
  cover_image_url: string | null;
  author_name: string | null;
  tags: string[] | null;
  published_at: string;
}

/** A club's published news, newest first */
export async function listClubNews(clubId: string, limit = 20): Promise<NewsMetadataRow[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || !/^[0-9a-f-]{36}$/i.test(clubId)) return [];
  try {
    const res = await fetch(
      `${url}/rest/v1/news_articles?select=id,title,slug,summary,cover_image_url,author_name,tags,published_at&club_id=eq.${clubId}&published_at=lte.${new Date().toISOString().slice(0, 13)}:59:59Z&order=published_at.desc&limit=${limit}`,
      { headers: { apikey: key, Authorization: `Bearer ${key}` }, next: { revalidate: 60 } }
    );
    return res.ok ? await res.json() : [];
  } catch {
    return [];
  }
}

/** `cup` marks a cup's auto write-up (preview, final...; lib/tournament-writeups.ts): it links to /news/{kind} under the cup, not /news */
export interface LatestNewsRow extends NewsMetadataRow { club_id: string; cup?: { id: string; slug?: string | null; previous_slugs?: string[] | null; kind?: WriteupKind } }
export interface LatestPhotoRow { id: string; club_id: string; title: string | null; media_url: string; thumbnail_url: string | null; album_name: string | null; created_at: string }

/**
 * The newest published news and photos across every club, for the platform home page.
 * Over-fetches so the page can drop rows of clubs it doesn't list (tournament-only clubs) and still show 3.
 */
export interface HomeDemoClub { slug: string; name: string }

/**
 * The club the platform home page links to as its demo (F10-9, migration 20261162), picked in
 * Mission Control. null: none picked yet (or before that migration), so the page keeps its old pick.
 */
export async function findHomeDemoClub(): Promise<HomeDemoClub | null> {
  const rows = await publicRows<{ clubs: { slug: string; name: string; is_active: boolean; config: unknown } | null }>(
    'platform_home_demo?select=clubs(slug,name,is_active,config)&club_id=not.is.null&limit=1', 300);
  const club = rows?.[0]?.clubs;
  return club?.is_active && club.slug && !isPrivateClub(club) ? { slug: club.slug, name: club.name } : null;
}

/** +14h UTC buffer covers up to UTC+14 (AU/NZ) so same-day local articles/dates are never hidden by UTC lag */
const localCutoffIso = () => `${new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 13)}:59:59Z`;

export async function listLatestClubContent(limit = 12): Promise<{ news: LatestNewsRow[]; photos: LatestPhotoRow[] }> {
  const now = localCutoffIso();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: SITE_TIME_ZONE }).format(new Date());
  const cupSlug = (await slugsReady('tournaments')) ? 'slug,previous_slugs,' : '';
  type CupRow = { id: string; club_id: string; slug?: string | null; previous_slugs?: string[] | null; name: string; start_date: string | null; banner_url: string | null; updated_at: string | null; created_at: string | null };
  const since = new Intl.DateTimeFormat('en-CA', { timeZone: SITE_TIME_ZONE }).format(new Date(Date.now() - 30 * 86400_000));
  type PlayedCupRow = Omit<CupRow, 'start_date' | 'updated_at' | 'created_at'> & { age_group: string | null };
  type CupGame = { tournament_id: string; status: string; tournament_stage: string | null; match_date: string | null; match_time: string | null };
  const [news, photos, cups, played] = await Promise.all([
    publicRows<LatestNewsRow>(`news_articles?select=id,club_id,title,slug,summary,cover_image_url,author_name,tags,published_at&published_at=lte.${now}&order=published_at.desc&limit=${limit}`, 60),
    publicRows<LatestPhotoRow>(`media_gallery?select=id,club_id,title,media_url,thumbnail_url,album_name,created_at&media_type=eq.image&order=created_at.desc.nullslast&limit=${limit}`, 60),
    // Cups still to come or running: each has a preview once it has a start date and 4+ teams
    publicRows<CupRow>(`tournaments?select=id,${cupSlug}club_id,name,start_date,banner_url,updated_at,created_at&parent_id=is.null&start_date=not.is.null&status=neq.completed&or=(start_date.gte.${today},end_date.gte.${today})&order=start_date&limit=${limit}`, 120),
    // Cups played in the last 30 days: their group stage / semis / final write-ups (the club News page builds the same ones)
    publicRows<PlayedCupRow>(`tournaments?select=id,${cupSlug}club_id,name,age_group,banner_url&start_date=gte.${since}&start_date=lte.${today}&order=start_date.desc&limit=${limit}`, 120),
  ]);
  const ids = (cups || []).map(c => c.id).filter(id => /^[0-9a-f-]{36}$/i.test(id));
  const entries = ids.length ? await publicRows<{ tournament_id: string }>(`tournament_participants?select=tournament_id&tournament_id=in.(${ids.join(',')})`, 120) : [];
  const teams = new Map<string, number>();
  for (const e of entries || []) teams.set(e.tournament_id, (teams.get(e.tournament_id) || 0) + 1);
  const previews: LatestNewsRow[] = (cups || []).filter(c => previewReady(c, teams.get(c.id) || 0)).map(c => ({
    id: `preview-${c.id}`, club_id: c.club_id, title: `${c.name} preview`, slug: '', summary: null, cover_image_url: c.banner_url,
    author_name: null, tags: null, published_at: c.updated_at || c.created_at || c.start_date || '',
    cup: { id: c.id, slug: c.slug, previous_slugs: c.previous_slugs },
  }));
  const playedIds = (played || []).map(c => c.id).filter(id => /^[0-9a-f-]{36}$/i.test(id));
  const games = playedIds.length ? await publicRows<CupGame>(`matches?select=tournament_id,status,tournament_stage,match_date,match_time&tournament_id=in.(${playedIds.join(',')})`, 120) : [];
  // One card per cup: its newest write-up (the final before the round-up, which comes with it)
  const writeups: LatestNewsRow[] = (played || []).flatMap(c => {
    const ms = (games || []).filter(m => m.tournament_id === c.id) as unknown as Parameters<typeof writeupTime>[1];
    const kinds = writeupKinds(ms);
    const kind = kinds.includes('final') ? 'final' : kinds.at(-1);
    if (!kind) return [];
    return [{
      id: `${kind}-${c.id}`, club_id: c.club_id, title: `${cupNameWithAge(c)} ${kind === 'round-up' ? 'round-up' : WRITEUP_LABELS[kind].toLowerCase()}`, slug: '', summary: null,
      cover_image_url: c.banner_url, author_name: null, tags: null, published_at: writeupTime(kind, ms),
      cup: { id: c.id, slug: c.slug, previous_slugs: c.previous_slugs, kind },
    }];
  });
  const written = new Set(writeups.map(w => w.cup!.id));
  return { news: [...(news || []), ...previews.filter(p => !written.has(p.cup!.id)), ...writeups], photos: photos || [] };
}

/** A club game for the platform home page's results board */
export interface HomeResultRow {
  id: string;
  club_id: string;
  slug?: string | null;
  team_id: string | null;
  match_type: MatchType | null;
  tournament_id: string | null;
  status: 'live' | 'halftime' | 'completed';
  home_score: number;
  away_score: number;
  home_team_name: string;
  away_team_name: string;
  home_team_logo: string | null;
  away_team_logo: string | null;
  match_date: string;
  current_minute: number | null;
  /** The club's own side in a club game (false = away) */
  is_club_home?: boolean | null;
  /** The club team playing it ('Under 9s'), when the club has teams */
  team_name: string | null;
  /** The team keeps its scores off the public site (junior rules): show the game, never the score */
  scores_hidden: boolean;
}

export const RESULT_COLUMNS = 'id,club_id,slug,team_id,match_type,tournament_id,status,home_score,away_score,home_team_name,away_team_name,home_team_logo,away_team_logo,match_date,current_minute,is_club_home';
// Non-internal games (club fixtures + tournament matches); in-house scrimmages stay off the platform board
export const PUBLIC_RESULTS_FILTER = 'or=(match_type.is.null,match_type.neq.internal)';
// Upcoming fixtures on the homepage still exclude internal scrimmages and unscheduled tournament slots
export const CLUB_GAMES = 'tournament_id=is.null&or=(match_type.is.null,match_type.neq.internal)';

/**
 * Live games first, then the latest finished ones, across every club, for the platform home page.
 * Each row says whether its team hides scores, using the same rule as the club's own pages.
 */
export async function listLatestResults(limit = 40): Promise<HomeResultRow[]> {
  type Row = Omit<HomeResultRow, 'team_name' | 'scores_hidden'>;
  const [live, done] = await Promise.all([
    publicRows<Row>(`matches?select=${RESULT_COLUMNS}&status=in.(live,halftime)&${PUBLIC_RESULTS_FILTER}&order=match_date.desc,updated_at.desc&limit=20`, 30),
    publicRows<Row & { match_time?: string | null; updated_at?: string | null }>(`matches?select=${RESULT_COLUMNS},match_time,updated_at&status=eq.completed&${PUBLIC_RESULTS_FILTER}&order=updated_at.desc,match_date.desc,match_time.desc.nullslast&limit=${limit}`, 60),
  ]);
  // Owner 2026-12-16: last updated result first; when several were saved together, the latest kick-off first
  // (tournament games sit at midnight of their day, so kick-off comes from match_time)
  const kick = (m: { match_date: string; match_time?: string | null }) => Date.parse(tournamentKickoff(m) || m.match_date) || 0;
  const edited = (m: { updated_at?: string | null }) => Date.parse(m.updated_at || '') || 0;
  const latest = (done || []).sort((a, b) => edited(b) - edited(a) || kick(b) - kick(a));
  return withTeams([...(live || []), ...latest]);
}

type CrestRow = Parameters<typeof withMatchCrests>[0] & { club_id: string };

/** Rows with a side that has no uploaded crest get its short-name shield; nothing extra is read when every side has one */
export async function withGameCrests<R extends CrestRow>(rows: R[]): Promise<R[]> {
  const bare = rows.filter(r => !hasCrest(r.home_team_logo) || !hasCrest(r.away_team_logo));
  if (!bare.length) return rows;
  const ids = (list: (string | null | undefined)[]) => [...new Set(list)].filter(id => id && /^[0-9a-f-]{36}$/i.test(id)).join(',');
  const cupIds = ids(bare.map(r => r.tournament_id));
  const clubIds = ids(bare.filter(r => !r.tournament_id).map(r => r.club_id));
  const [teams, clubs] = await Promise.all([
    cupIds ? publicRows<CrestOwner & { tournament_id: string }>(`tournament_participants?select=tournament_id,name,short_name,logo_url,color,secondary_color&tournament_id=in.(${cupIds})`, 300) : null,
    clubIds ? publicRows<CrestOwner & { id: string }>(`clubs?select=id,name,short_name,logo_url,primary_color,secondary_color&id=in.(${clubIds})`, 300) : null,
  ]);
  return rows.map(r => withMatchCrests(r, (teams || []).filter(t => t.tournament_id === r.tournament_id), clubs?.find(c => c.id === r.club_id)));
}

/** Each result row with its club team's name and whether that team hides its scores */
async function withTeams<R extends Omit<HomeResultRow, 'team_name' | 'scores_hidden'>>(plain: R[]): Promise<(R & Pick<HomeResultRow, 'team_name' | 'scores_hidden'>)[]> {
  if (!plain.length) return [];
  const rows = await withGameCrests(plain);
  const clubIds = [...new Set(rows.map(r => r.club_id))].filter(id => /^[0-9a-f-]{36}$/i.test(id));
  const teams = (await publicRows<ClubTeam>(`club_teams?select=id,club_id,name,short_name,is_default,hide_public_scores&club_id=in.(${clubIds.join(',')})&is_active=eq.true`, 300)) || [];
  return rows.map(r => {
    const team = teamOfMatch({ club_id: r.club_id, team_id: r.team_id, match_type: r.match_type ?? undefined, tournament_id: r.tournament_id ?? undefined }, teams);
    return { ...r, team_name: team ? team.short_name || team.name : null, scores_hidden: !!team?.hide_public_scores };
  });
}

export type WeekendResultRow = HomeResultRow & { tournament_stage: string | null; home_penalty_score: number | null; away_penalty_score: number | null };

/** Finished public games from the Friday to the Tuesday (UTC) around a weekend; the caller keeps the Sydney Saturday and Sunday */
export async function listResultsBetween(from: string, to: string, revalidate = 600): Promise<WeekendResultRow[]> {
  type Row = Omit<WeekendResultRow, 'team_name' | 'scores_hidden'>;
  // shortcut: one page of 500 games a weekend; past that, page it (fetchPaged)
  const rows = await publicRows<Row>(
    `matches?select=${RESULT_COLUMNS},tournament_stage,home_penalty_score,away_penalty_score&status=eq.completed&${PUBLIC_RESULTS_FILTER}&match_date=gte.${from}&match_date=lt.${to}&order=match_date,id&limit=500`, revalidate);
  return withTeams(rows || []);
}

/** Cups by id, for naming the finals in a weekend round-up */
export async function listTournamentsById(ids: string[]): Promise<{ id: string; club_id: string; name: string; slug?: string | null; previous_slugs?: string[] | null }[]> {
  const clean = ids.filter(id => /^[0-9a-f-]{36}$/i.test(id));
  if (!clean.length) return [];
  // previous_slugs too, or tournamentPath links the id (see listUpcoming)
  const cupSlug = (await slugsReady('tournaments')) ? 'slug,previous_slugs,' : '';
  return (await publicRows<{ id: string; club_id: string; name: string; slug?: string | null; previous_slugs?: string[] | null }>(`tournaments?select=id,${cupSlug}club_id,name&id=in.(${clean.join(',')})`, 600)) || [];
}

/** A club's next fixture or public event, for the platform home page's "Coming up" list */
export type HomeUpcomingRow =
  | { kind: 'match'; id: string; club_id: string; slug?: string | null; at: string; home_team_name: string; away_team_name: string; home_team_logo?: string | null; away_team_logo?: string | null; venue: string | null; tournament_id?: string | null; competition?: string | null }
  | { kind: 'event'; id: string; club_id: string; slug?: string | null; at: string; title: string; location: string | null; image?: string | null }
  | { kind: 'cup'; id: string; club_id: string; slug?: string | null; previous_slugs?: string[] | null; at: string; title: string; location: string | null; image?: string | null };

/** Tournament games keep the day as midnight UTC plus a local "14:30" match_time; the site's clock is Sydney */
function tournamentKickoff(m: { match_date: string; match_time?: string | null }): string | null {
  const d = new Date(m.match_date);
  if (Number.isNaN(d.getTime())) return null;
  if (d.getUTCHours() || d.getUTCMinutes()) return d.toISOString();
  return zonedTimeToIso(m.match_date.slice(0, 10), m.match_time || '00:00');
}

/** Upcoming club games, tournament games with both teams known, and public events across every club, soonest first */
export async function listUpcoming(limit = 20): Promise<HomeUpcomingRow[]> {
  const now = `${new Date().toISOString().slice(0, 13)}:00:00Z`;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: SITE_TIME_ZONE }).format(new Date());
  // A cup's link uses its slug only when previous_slugs comes too (tournamentPath): without it the card linked
  // to the id, and the id-to-slug redirect during an in-app tap left the page blank until a reload
  const [eventSlug, cupSlug] = await Promise.all([slugsReady('events'), slugsReady('tournaments')]).then(([e, c]) => [e ? 'slug,' : '', c ? 'slug,previous_slugs,' : '']);
  type GameRow = { id: string; club_id: string; slug?: string | null; match_date: string; match_time?: string | null; tournament_id?: string | null; home_team_name: string; away_team_name: string; home_team_logo?: string | null; away_team_logo?: string | null; venue: string | null };
  type EventRow = { id: string; club_id: string; slug?: string | null; title: string; start_time: string; location: string | null; flyer_url?: string | null };
  type CupRow = { id: string; club_id: string; slug?: string | null; previous_slugs?: string[] | null; name: string; start_date: string; end_date?: string | null; venue?: string | null; banner_url?: string | null; event_id?: string | null };
  const eventsQuery = (cols: string) => publicRows<EventRow>(`events?select=id,${eventSlug}club_id,title,start_time,location${cols}&is_public=eq.true&start_time=gte.${now}&order=start_time&limit=${limit}`, 120);
  const [games, cupGames, events, cups] = await Promise.all([
    publicRows<GameRow>(
      `matches?select=id,club_id,slug,match_date,home_team_name,away_team_name,home_team_logo,away_team_logo,is_club_home,venue&status=eq.upcoming&match_date=gte.${now}&${CLUB_GAMES}&order=match_date&limit=${limit}`, 120),
    publicRows<GameRow>(
      `matches?select=id,club_id,slug,match_date,match_time,tournament_id,home_team_name,away_team_name,home_team_logo,away_team_logo,venue&status=eq.upcoming&tournament_id=not.is.null&match_date=gte.${today}&order=match_date,match_time&limit=${limit}`, 120),
    // Flyers need migration 20261115; without the column the plain list still loads
    eventsQuery(',flyer_url').then(rows => rows ?? eventsQuery('')),
    // Top-level cups (not age groups) that haven't finished: today or later, or still running
    publicRows<CupRow>(`tournaments?select=id,${cupSlug}club_id,name,start_date,end_date,venue,banner_url,event_id&parent_id=is.null&status=neq.completed&or=(start_date.gte.${today},end_date.gte.${today})&order=start_date&limit=${limit}`, 120),
  ]);
  // A cup made with its own event (PR #375) shows once, as the cup, with the event's flyer when it has no banner
  const cupEvent = new Map((cups || []).filter(c => c.event_id).map(c => [c.event_id!, c.id]));
  const flyerOf = new Map((events || []).map(e => [e.id, e.flyer_url]));
  const cup = (cupGames || []).flatMap(g => {
    const at = tournamentKickoff(g);
    if (!at || at < now || !g.home_team_name?.trim() || !g.away_team_name?.trim() || SLOT_NAME.test(g.home_team_name.trim()) || SLOT_NAME.test(g.away_team_name.trim())) return [];
    return [{ ...g, match_date: at }];
  });
  // The cup's name (age group too) and, when the game has none, its venue, for the home board
  const cupIds = [...new Set(cup.map(g => g.tournament_id!).filter(id => /^[0-9a-f-]{36}$/i.test(id)))];
  const cupRows = cupIds.length ? await publicRows<{ id: string; name: string; venue: string | null; parent_id: string | null; age_group: string | null }>(
    `tournaments?select=id,name,venue,parent_id,age_group&id=in.(${cupIds.join(',')})`, 120) : [];
  const cupOf = new Map((cupRows || []).map(c => [c.id, c]));
  const cupName = (id?: string | null) => { const c = id ? cupOf.get(id) : undefined; return c ? `${c.name}${c.parent_id && c.age_group ? ` ${c.age_group}` : ''}` : null; };
  // start_date is a timestamptz ("2026-12-12T22:00:00+00:00" = 9 am Sydney on the 13th): slicing its UTC date put
  // cups a day early. Only old date-only values need the Sydney midnight.
  const cupStartIso = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? zonedTimeToIso(v, '00:00') || v : v);
  return [
    ...(await withGameCrests([...(games || []), ...cup])).map(g => ({ kind: 'match' as const, id: g.id, club_id: g.club_id, slug: g.slug, at: g.match_date, home_team_name: g.home_team_name, away_team_name: g.away_team_name, home_team_logo: g.home_team_logo ?? null, away_team_logo: g.away_team_logo ?? null, venue: g.venue || (g.tournament_id ? cupOf.get(g.tournament_id)?.venue : null) || null, tournament_id: g.tournament_id ?? null, competition: cupName(g.tournament_id) })),
    ...(events || []).filter(e => !cupEvent.has(e.id)).map(e => ({ kind: 'event' as const, id: e.id, club_id: e.club_id, slug: e.slug, at: e.start_time, title: e.title, location: e.location, image: e.flyer_url || null })),
    ...(cups || []).map(c => ({ kind: 'cup' as const, id: c.id, club_id: c.club_id, slug: c.slug, previous_slugs: c.previous_slugs, at: cupStartIso(c.start_date), title: c.name, location: c.venue || null, image: c.banner_url || (c.event_id ? flyerOf.get(c.event_id) : null) || null })),
  ].sort((a, b) => a.at.localeCompare(b.at));
}

/**
 * Latest platform-wide highlights for the homepage top rail: new club signups, tournament announcements,
 * tournament winners, public events and club news — each attributed to its hosting club's crest.
 */
export async function listHomePulse(limit = 14): Promise<HomePulseItem[]> {
  const now = localCutoffIso();
  const [eventSlug, cupSlug] = await Promise.all([slugsReady('events'), slugsReady('tournaments')]);
  const cupCols = cupSlug ? 'slug,previous_slugs,' : '';
  const [clubs, tournamentsWithPin, finals, events, news] = await Promise.all([
    publicRows<PulseClubRow>('clubs?select=id,name,short_name,slug,logo_url,primary_color,secondary_color,created_at,config&is_active=eq.true&order=created_at.desc.nullslast&limit=200', 120),
    publicRows<PulseTournamentRow>(`tournaments?select=id,${cupCols}club_id,name,status,start_date,created_at,updated_at,pin_to_home_slider&order=pin_to_home_slider.desc,created_at.desc.nullslast&limit=24`, 120),
    publicRows<PulseFinalMatchRow>(
      'matches?select=id,club_id,tournament_id,home_team_name,away_team_name,home_score,away_score,home_penalty_score,away_penalty_score,winner_side,match_date,updated_at&tournament_stage=eq.final&status=eq.completed&tournament_id=not.is.null&order=match_date.desc&limit=10',
      120
    ),
    publicRows<PulseEventRow>(`events?select=id,${eventSlug ? 'slug,' : ''}club_id,title,start_time,created_at&is_public=eq.true&order=created_at.desc.nullslast&limit=60`, 120),
    publicRows<PulseNewsRow>(`news_articles?select=id,club_id,title,slug,published_at&published_at=lte.${now}&order=published_at.desc&limit=12`, 120),
  ]);
  const tournaments = tournamentsWithPin ?? (await publicRows<PulseTournamentRow>(`tournaments?select=id,${cupCols}club_id,name,status,start_date,created_at,updated_at&order=created_at.desc.nullslast&limit=24`, 120)) ?? [];
  return buildHomePulse({
    clubs: (clubs || []).map(withCrest),
    tournaments,
    finals: finals || [],
    events: events || [],
    news: news || [],
    limit,
  });
}

export interface NewsArticleRow extends NewsMetadataRow {
  club_id: string;
  updated_at: string | null;
  /** Article body (plain text or HTML), the description's fallback when there's no summary */
  content: string | null;
}

/** One article of a club by its slug, for the article page's metadata and JSON-LD */
export async function findNewsBySlug(clubId: string, slug: string): Promise<NewsArticleRow | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || !/^[0-9a-f-]{36}$/i.test(clubId) || !slug) return null;
  try {
    const res = await fetch(
      `${url}/rest/v1/news_articles?select=id,club_id,title,slug,summary,content,cover_image_url,author_name,tags,published_at,updated_at&club_id=eq.${clubId}&slug=eq.${encodeURIComponent(slug)}&limit=1`,
      { headers: { apikey: key, Authorization: `Bearer ${key}` }, next: { revalidate: 60 } }
    );
    if (!res.ok) return null;
    const rows: NewsArticleRow[] = await res.json();
    return rows[0] || null;
  } catch {
    return null;
  }
}

export interface TeamMetadataRow {
  id: string;
  club_id: string;
  name: string;
  slug: string;
  age_group: string | null;
  description: string | null;
  logo_url: string | null;
}

export interface PublicPlayerRow {
  id: string;
  full_name: string;
  photo_url?: string | null;
  player_position?: string | null;
  jersey_number?: number | null;
}

/** A player with a public page (publicPlayerIds in lib/teams.ts), for the player page's title and link
 *  preview card. club_members_public works out is_junior in the database and holds approved members only,
 *  so anything but a clear "not a junior" (a failed lookup, an older view) stays unnamed. */
export async function findPublicPlayer(clubId: string, playerId: string): Promise<PublicPlayerRow | null> {
  if (!UUID.test(clubId) || !UUID.test(playerId)) return null;
  const scope = `club_id=eq.${clubId}`;
  const [members, rows] = await Promise.all([
    publicRows<PublicPlayerRow & { role: ClubMember['role']; roles?: ClubMember['roles']; is_junior?: boolean }>(
      `club_members_public?select=id,full_name,role,roles,is_junior,photo_url,player_position,jersey_number&id=eq.${playerId}&${scope}&limit=1`),
    publicRows<Pick<ClubTeamMember, 'member_id' | 'team_role'>>(
      `club_team_members_public?select=member_id,team_role&member_id=eq.${playerId}&${scope}`),
  ]);
  const member = members?.[0];
  if (!member || member.is_junior !== false || !rows) return null;
  if (!squadPlayerIds([member], rows).has(member.id)) return null;
  const { id, full_name, photo_url, player_position, jersey_number } = member;
  return { id, full_name, photo_url, player_position, jersey_number };
}

/** The name for a player page's title: only for someone who has a public page (findPublicPlayer) */
export const findPublicPlayerName = async (clubId: string, playerId: string) =>
  (await findPublicPlayer(clubId, playerId))?.full_name ?? null;

/** Rows of a public table or view by a PostgREST query, for the link preview cards (app/api/og) */
export const publicQuery = <T>(path: string, revalidate = 60) => publicRows<T>(path, revalidate);

/** One active club team by its slug, for the team page's metadata */
export async function findTeamBySlug(clubId: string, slug: string): Promise<TeamMetadataRow | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || !/^[0-9a-f-]{36}$/i.test(clubId) || !slug) return null;
  try {
    const res = await fetch(
      `${url}/rest/v1/club_teams?select=id,club_id,name,slug,age_group,description,logo_url&club_id=eq.${clubId}&slug=eq.${encodeURIComponent(slug)}&is_active=eq.true&limit=1`,
      { headers: { apikey: key, Authorization: `Bearer ${key}` }, next: { revalidate: 60 } }
    );
    if (!res.ok) return null;
    const rows: TeamMetadataRow[] = await res.json();
    return rows[0] || null;
  } catch {
    return null;
  }
}

/** Every active club, for the /clubs directory's schema */
/** Clubs for the directory: tournament-only clubs (lib/public-tournaments.ts) left out */
export async function listActiveClubs(): Promise<ClubMetadataRow[]> {
  return ((await fetchActiveClubs()) || []).filter(c => c.config?.kind !== 'event');
}

export interface ShopProductRow {
  name: string;
  description: string | null;
  photos: string[];
  price_cents: number;
}

/** A club's products on sale and the currency it charges in, for the shop's schema. Fresh within a minute,
 *  since Google expects schema prices to match the page. */
export async function listClubShop(clubId: string): Promise<{ products: ShopProductRow[]; currency: string }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const empty = { products: [], currency: 'AUD' };
  if (!url || !key || !/^[0-9a-f-]{36}$/i.test(clubId)) return empty;
  const get = async <T,>(query: string): Promise<T[]> => {
    const res = await fetch(`${url}/rest/v1/${query}`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, next: { revalidate: 60 } });
    return res.ok ? res.json() : [];
  };
  try {
    const [products, settings] = await Promise.all([
      get<ShopProductRow>(`shop_products?select=name,description,photos,price_cents&club_id=eq.${clubId}&is_active=eq.true&order=sort_order`),
      get<{ currency: string | null }>(`club_payment_settings?select=currency&club_id=eq.${clubId}`),
    ]);
    // Same default as the shop page shows
    return { products, currency: settings[0]?.currency || 'AUD' };
  } catch {
    return empty;
  }
}

/** Up to 5,000 rows of a REST query, a page at a time (Supabase returns at most 1,000 per request) */
async function fetchRows<T>(query: string, max = 5000): Promise<T[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return [];
  const { data } = await fetchPaged<T>(async (from, to) => {
    try {
      const res = await fetch(`${url}/rest/v1/${query}&offset=${from}&limit=${to - from + 1}`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
        next: { revalidate: 3600 },
      });
      return res.ok ? { data: await res.json(), error: null } : { data: null, error: { message: res.statusText } };
    } catch (err) {
      return { data: null, error: { message: String(err) } };
    }
  }, max);
  return data;
}

export interface SitemapData {
  clubs: { id: string; slug: string; updated_at: string | null; config: { kind?: string; time_zone?: string } | null }[];
  matches: { id: string; slug?: string | null; club_id: string; status: string; match_date: string | null; created_at: string | null; is_audited: boolean | null; audited_at: string | null; tournament_id?: string | null; tournament_stage?: string | null }[];
  /** Matches with at least one goal scorer logged; empty when that couldn't be read */
  goalMatchIds: Set<string>;
  events: { id: string; slug?: string | null; club_id: string; start_time: string | null; created_at: string | null; completed_at?: string | null }[];
  tournaments: { id: string; slug?: string | null; previous_slugs?: string[] | null; club_id: string; name: string; age_group?: string | null; start_date: string | null; status: string | null; updated_at: string | null }[];
  news: { club_id: string; slug: string; published_at: string | null; updated_at: string | null }[];
  teams: { club_id: string; slug: string }[];
  shopClubIds: string[];
  galleryClubIds: string[];
  /** Clubs with at least one active sponsorship package (an empty sponsor page is thin) */
  sponsorClubIds: string[];
  /** Teams entered per tournament */
  teamCounts: Map<string, number>;
}

/** Everything the public can read that deserves a sitemap entry. Events are public-only by RLS. */
export async function listSitemapData(): Promise<SitemapData> {
  const [matchSlug, eventSlug] = await Promise.all(
    (['matches', 'events'] as const).map(async t => ((await slugsReady(t)) ? 'slug,' : ''))
  );
  const [clubs, matches, events, tournaments, news, teams, products, photos, participants, packages, goalRows] = await Promise.all([
    fetchRows<SitemapData['clubs'][number]>('clubs?select=id,slug,updated_at,config&is_active=eq.true&order=id'),
    fetchRows<SitemapData['matches'][number]>(`matches?select=id,${matchSlug}club_id,status,match_date,created_at,is_audited,audited_at,tournament_id,tournament_stage&order=match_date.desc,id`),
    fetchRows<SitemapData['events'][number]>(`events?select=id,${eventSlug}club_id,start_time,created_at,completed_at&is_public=eq.true&order=start_time.desc,id`),
    // * so age_group (cup history keys) comes along where its migration ran, without failing where it hasn't
    fetchRows<SitemapData['tournaments'][number]>('tournaments?select=*&order=id'),
    // Published only: a scheduled article joins the sitemap once its time comes
    fetchRows<SitemapData['news'][number]>(`news_articles?select=club_id,slug,published_at,updated_at&published_at=lte.${new Date().toISOString().slice(0, 13)}:59:59Z&order=id`),
    fetchRows<SitemapData['teams'][number]>('club_teams?select=club_id,slug&is_active=eq.true&slug=not.is.null&order=id'),
    fetchRows<{ club_id: string }>('shop_products?select=club_id&is_active=eq.true&order=id'),
    // ponytail: reads one row per photo; a distinct-club_id view if galleries grow into the tens of thousands
    fetchRows<{ club_id: string }>('media_gallery?select=club_id&media_type=eq.image&order=id'),
    fetchRows<{ tournament_id: string }>('tournament_participants?select=tournament_id&order=id'),
    fetchRows<{ club_id: string }>('sponsorship_packages?select=club_id&is_active=eq.true&order=id'),
    // ponytail: one row per goal; a distinct-match_id view if the log grows past this
    fetchRows<{ match_id: string }>('match_events?select=match_id&event_type=in.(goal,penalty,own_goal)&order=id', 50000),
  ]);
  const teamCounts = new Map<string, number>();
  for (const p of participants) teamCounts.set(p.tournament_id, (teamCounts.get(p.tournament_id) || 0) + 1);
  return {
    clubs, matches, events, tournaments, news, teams,
    goalMatchIds: new Set(goalRows.map(g => g.match_id)),
    shopClubIds: Array.from(new Set(products.map(p => p.club_id))),
    galleryClubIds: Array.from(new Set(photos.map(p => p.club_id))),
    sponsorClubIds: Array.from(new Set(packages.map(p => p.club_id))),
    teamCounts,
  };
}

export interface HiddenScoreTeams {
  /** Teams with "hide scores publicly" on */
  hidden: Set<string>;
  /** The main team hides its scores (applies to team fixtures saved without a team) */
  defaultHidden: boolean;
}

/** Which of a club's teams hide their scores publicly (none if the teams table can't be read) */
export async function hiddenScoreTeams(clubId: string): Promise<HiddenScoreTeams> {
  const rows = /^[0-9a-f-]{36}$/i.test(clubId)
    ? await fetchRows<{ id: string; is_default: boolean; hide_public_scores: boolean }>(
        `club_teams?select=id,is_default,hide_public_scores&club_id=eq.${clubId}&is_active=eq.true&order=id`, 500)
    : [];
  return {
    hidden: new Set(rows.filter(t => t.hide_public_scores).map(t => t.id)),
    defaultHidden: rows.some(t => t.is_default && t.hide_public_scores),
  };
}

/** Same rule as publicScoreHidden in lib/teams.ts, for rows read on the server */
export function matchScoreHidden(
  m: { team_id?: string | null; match_type?: string | null; tournament_id?: string | null },
  teams: HiddenScoreTeams
): boolean {
  if (m.team_id) return teams.hidden.has(m.team_id);
  return teams.defaultHidden && !m.tournament_id && (m.match_type || 'friendly') !== 'internal';
}

/** A club's fixtures and public events from `sinceIso` on, for its calendar feed (public rows only, by RLS) */
export async function listCalendarData(clubId: string, sinceIso: string) {
  const id = encodeURIComponent(clubId);
  const since = encodeURIComponent(sinceIso);
  const [rows, events, hidden] = await Promise.all([
    fetchRows<CalendarMatch & { team_id?: string | null; match_type?: string | null; tournament_id?: string | null }>(`matches?select=id,title,competition,home_team_name,away_team_name,match_date,match_time,venue,status,home_score,away_score,team_id,match_type,tournament_id&club_id=eq.${id}&match_date=gte.${since}&order=match_date,id`, 2000),
    fetchRows<CalendarEvent>(`events?select=id,title,description,start_time,end_time,location&club_id=eq.${id}&is_public=eq.true&start_time=gte.${since}&order=start_time,id`, 2000),
    hiddenScoreTeams(clubId),
  ]);
  const matches: CalendarMatch[] = rows.map(m => ({ ...m, score_hidden: matchScoreHidden(m, hidden) }));
  return { matches, events };
}

export interface ClubAppIconsRow {
  slug: string;
  app_icons: { icon192?: string; icon512?: string; maskable512?: string } | null;
}

/** The club's home-screen icons (null: none made yet, or the column isn't there yet) */
export async function findClubAppIcons(slug: string): Promise<ClubAppIconsRow['app_icons']> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const club = await findClubBySlug(slug);
  if (!url || !key || !club) return null;
  try {
    const res = await fetch(`${url}/rest/v1/clubs?select=app_icons&id=eq.${club.id}&is_active=eq.true`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      next: { revalidate: 30 },
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as ClubAppIconsRow[];
    return rows[0]?.app_icons ?? null;
  } catch {
    return null;
  }
}
