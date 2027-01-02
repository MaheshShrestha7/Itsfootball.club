import { isEventClub, isHiddenClub, tournamentPagePath } from './public-tournaments';
import { eventPath, newsPath, tournamentPath } from './slugs';

export type HomePulseKind = 'club' | 'tournament' | 'winner' | 'event' | 'news';

export interface HomePulseItem {
  id: string;
  kind: HomePulseKind;
  tag: string;
  text: string;
  href: string;
  /** ISO timestamp used for ordering newest-first */
  at: string;
  /** Hosting / source club's name */
  clubName: string;
  /** Hosting / source club's crest URL (null falls back to DEFAULT_CREST) */
  clubLogo: string | null;
  /** Pinned tournaments surface first in the homepage top slider */
  pinned?: boolean;
}

export interface PulseClubRow {
  id: string;
  name: string;
  short_name?: string | null;
  slug: string;
  logo_url?: string | null;
  primary_color?: string | null;
  secondary_color?: string | null;
  created_at?: string | null;
  config?: { kind?: string; hidden?: boolean } | null;
}

export interface PulseTournamentRow {
  id: string;
  slug?: string | null;
  previous_slugs?: string[] | null;
  club_id: string;
  name: string;
  status?: string | null;
  start_date?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  pin_to_home_slider?: boolean | null;
}

export interface PulseFinalMatchRow {
  id: string;
  club_id: string;
  tournament_id: string | null;
  home_team_name: string;
  away_team_name: string;
  home_score: number;
  away_score: number;
  home_penalty_score?: number | null;
  away_penalty_score?: number | null;
  winner_side?: string | null;
  match_date: string;
  updated_at?: string | null;
}

export interface PulseEventRow {
  id: string;
  slug?: string | null;
  club_id: string;
  title: string;
  start_time?: string | null;
  created_at?: string | null;
}

export interface PulseNewsRow {
  id: string;
  club_id: string;
  title: string;
  slug: string;
  published_at: string;
}

export interface BuildHomePulseInput {
  clubs: PulseClubRow[];
  tournaments: PulseTournamentRow[];
  finals: PulseFinalMatchRow[];
  events: PulseEventRow[];
  news: PulseNewsRow[];
  /** Maximum items returned in the rail */
  limit?: number;
  /** Maximum items of any single kind so one category doesn't crowd out the others */
  maxPerKind?: number;
  /** Today, for picking a weekly run's next session (tests pass a fixed time) */
  now?: number;
}

/** Resolves the winning team name of a completed final (goals, then penalties, then winner_side). */
export function finalWinnerName(m: PulseFinalMatchRow): string | null {
  if (m.home_score !== m.away_score) return m.home_score > m.away_score ? m.home_team_name : m.away_team_name;
  const hp = m.home_penalty_score;
  const ap = m.away_penalty_score;
  if (hp != null && ap != null && hp !== ap) return hp > ap ? m.home_team_name : m.away_team_name;
  if (m.winner_side === 'home') return m.home_team_name;
  if (m.winner_side === 'away') return m.away_team_name;
  return null;
}

export const tournamentHref = (club: PulseClubRow, t: Pick<PulseTournamentRow, 'id' | 'slug' | 'previous_slugs'>) =>
  isEventClub(club) ? tournamentPagePath(club.slug) : tournamentPath(club.slug, t);

const clubDisplayName = (club: PulseClubRow) => club.short_name || club.name;

/**
 * Builds the homepage top news rail from the latest clubs, tournaments, tournament winners,
 * public events and club news. Always attributes each item to its hosting/source club's logo.
 */
export function buildHomePulse({
  clubs,
  tournaments,
  finals,
  events,
  news,
  limit = 14,
  maxPerKind = 4,
  now = Date.now(),
}: BuildHomePulseInput): HomePulseItem[] {
  const clubById = new Map<string, PulseClubRow>();
  for (const c of clubs) {
    if (!isHiddenClub(c)) clubById.set(c.id, c);
  }
  const tournamentById = new Map<string, PulseTournamentRow>();
  for (const t of tournaments) tournamentById.set(t.id, t);

  const raw: HomePulseItem[] = [];
  const crownedTournamentIds = new Set<string>();

  // 1. Tournament winners (completed finals)
  for (const f of finals) {
    if (!f.tournament_id) continue;
    const club = clubById.get(f.club_id);
    const tourney = tournamentById.get(f.tournament_id);
    const winner = finalWinnerName(f);
    if (!club || !tourney || !winner || isEventClub(club)) continue;
    crownedTournamentIds.add(tourney.id);
    raw.push({
      id: `winner-${tourney.id}`,
      kind: 'winner',
      tag: 'Champion',
      text: `${winner} crowned ${tourney.name} winners`,
      href: tournamentHref(club, tourney),
      at: f.updated_at || f.match_date,
      clubName: clubDisplayName(club),
      clubLogo: club.logo_url || null,
      pinned: !!tourney.pin_to_home_slider,
    });
  }

  // 2. New club signups (listed clubs only, never tournament-only event clubs or hidden clubs)
  for (const c of clubs) {
    if (isHiddenClub(c) || isEventClub(c) || !c.created_at) continue;
    raw.push({
      id: `club-${c.id}`,
      kind: 'club',
      tag: 'New club',
      text: `Welcome ${c.name} — newest club on itsfootball.club`,
      href: `/${c.slug}`,
      at: c.created_at,
      clubName: clubDisplayName(c),
      clubLogo: c.logo_url || null,
    });
  }

  // 3. Tournament announcements (skip ones that already have a Champion card above)
  for (const t of tournaments) {
    if (crownedTournamentIds.has(t.id)) continue;
    const club = clubById.get(t.club_id);
    // Free tournaments (event clubs) aren't a club's news
    if (!club || isEventClub(club)) continue;
    const verb = t.status === 'in_progress' || t.status === 'active' || t.status === 'ongoing' ? 'is underway' : 'announced';
    raw.push({
      id: `tournament-${t.id}`,
      kind: 'tournament',
      tag: t.pin_to_home_slider ? 'Featured' : 'Tournament',
      text: `${t.name} ${verb}`,
      href: tournamentHref(club, t),
      at: t.created_at || t.start_date || t.updated_at || '',
      clubName: clubDisplayName(club),
      clubLogo: club.logo_url || null,
      pinned: !!t.pin_to_home_slider,
    });
  }

  // 4. Public event announcements. A weekly "Repeat" is many rows (no series id), and a club can run
  //    the same session on two weekdays or move its time, so the ticker shows a club's title once and
  //    links its next session, or its last one once they're all over.
  const nowIso = new Date(now).toISOString();
  const runs = new Map<string, PulseEventRow[]>();
  for (const row of events) {
    const key = `${row.club_id}|${row.title.trim().toLowerCase()}`;
    runs.set(key, [...(runs.get(key) || []), row]);
  }
  for (const sessions of runs.values()) {
    const dated = [...sessions].sort((a, b) => (a.start_time || '').localeCompare(b.start_time || ''));
    const e = dated.find(s => (s.start_time || '') >= nowIso) ?? dated[dated.length - 1];
    const club = clubById.get(e.club_id);
    if (!club || isEventClub(club)) continue;
    raw.push({
      id: `event-${e.id}`,
      kind: 'event',
      tag: 'Event',
      text: e.title,
      href: eventPath(club.slug, e),
      at: e.created_at || e.start_time || '',
      clubName: clubDisplayName(club),
      clubLogo: club.logo_url || null,
    });
  }

  // 5. Latest club news
  for (const n of news) {
    const club = clubById.get(n.club_id);
    if (!club || isEventClub(club)) continue;
    raw.push({
      id: `news-${n.id}`,
      kind: 'news',
      tag: 'News',
      text: n.title,
      href: newsPath(club.slug, n.slug),
      at: n.published_at,
      clubName: clubDisplayName(club),
      clubLogo: club.logo_url || null,
    });
  }

  // Pinned tournaments first, then newest-first, enforcing per-kind cap for non-pinned items
  raw.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || (b.at || '').localeCompare(a.at || ''));
  const counts: Record<HomePulseKind, number> = { club: 0, tournament: 0, winner: 0, event: 0, news: 0 };
  const out: HomePulseItem[] = [];
  for (const item of raw) {
    if (!item.text.trim()) continue;
    if (!item.pinned && counts[item.kind] >= maxPerKind) continue;
    counts[item.kind]++;
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}
