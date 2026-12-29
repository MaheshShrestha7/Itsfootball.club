import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/seo';
import { listResultsBetween, listSitemapData } from '@/lib/supabase/club-lookup';
import { recentSaturdays, weekendPath, weekendRoundup } from '@/lib/weekend-roundup';
import { FORMAT_PAGES } from '@/lib/tool-pages';
import { GUIDES, GUIDES_LAST_UPDATED, guideUpdated } from '@/lib/guides';
import { eventPath, matchPath, newsPath, tournamentPath } from '@/lib/slugs';
import { writeupKinds, writeupPath } from '@/lib/tournament-writeups';
import { previewReady } from '@/lib/tournament-preview';
import { cupHistoryPath } from '@/lib/cup-history';
import type { Match } from '@/lib/supabase/types';
import { CHECKED_COMPETITORS } from '@/lib/competitors';
import { MIN_INDEXABLE_TEAMS, isEventClub, isListedClub, tournamentPagePath } from '@/lib/public-tournaments';
import { groundSitemapEntries } from '@/lib/grounds';
import { COUNCILS, councilPath } from '@/lib/councils';
import { areaPath, isIndexableArea } from '@/lib/local-clubs';
import { clubsWithHomeGrounds, groundUse, listGrounds } from '@/lib/supabase/grounds-lookup';
import { clubTimeZone } from '@/lib/dates';

// Generated per request from live data. Not ISR: open-next.config.ts has no incremental cache store,
// so on Cloudflare a revalidated sitemap would never be saved and the build-time copy would be served forever.
export const dynamic = 'force-dynamic';

// Only indexable pages. noindex routes (admin, check-in, availability, pass verification, My Clubs)
// are deliberately left out: listing them here would contradict their robots meta tag.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = Date.now();
  const [data, grounds, groundClubs] = await Promise.all([listSitemapData(), listGrounds(), clubsWithHomeGrounds()]);
  const { matches, events, news, teams, shopClubIds, galleryClubIds, sponsorClubIds, teamCounts } = data;
  // Tournament-only clubs have no club pages, only their public tournament page (added below)
  const eventSlugById = new Map(data.clubs.filter(isEventClub).map(c => [c.id, c.slug]));
  const clubs = data.clubs.filter(isListedClub);
  const tournaments = data.tournaments.filter(t => !eventSlugById.has(t.club_id));
  const slugById = new Map(clubs.map(c => [c.id, c.slug]));
  const tournamentClubIds = new Set(tournaments.map(t => t.club_id));
  const url = (path: string) => `${SITE_URL}${path}`;
  const date = (...values: (string | null | undefined)[]) => {
    const t = values.map(v => (v ? Date.parse(v) : NaN)).filter(n => !isNaN(n) && n <= now);
    return t.length ? new Date(Math.max(...t)) : undefined;
  };

  const staticDate = new Date('2026-10-18T00:00:00Z');

  const entries: MetadataRoute.Sitemap = [
    { url: url('/'), lastModified: staticDate, changeFrequency: 'weekly', priority: 1 },
    { url: url('/pricing'), lastModified: staticDate, changeFrequency: 'monthly', priority: 0.8 },
    { url: url('/running-costs'), lastModified: staticDate, changeFrequency: 'monthly', priority: 0.5 },
    { url: url('/grounds'), lastModified: staticDate, changeFrequency: 'daily', priority: 0.8 },
    { url: url('/clubs'), lastModified: staticDate, changeFrequency: 'daily', priority: 0.8 },
    { url: url('/about'), lastModified: staticDate, changeFrequency: 'yearly', priority: 0.5 },
    { url: url('/create-club'), lastModified: staticDate, changeFrequency: 'monthly', priority: 0.7 },
    { url: url('/faq'), lastModified: staticDate, changeFrequency: 'monthly', priority: 0.5 },
    { url: url('/football-club-management-software'), lastModified: new Date('2026-12-15'), changeFrequency: 'monthly', priority: 0.8 },
    { url: url('/football-club-app'), lastModified: new Date('2026-12-15'), changeFrequency: 'monthly', priority: 0.8 },
    { url: url('/live-scores'), lastModified: staticDate, changeFrequency: 'monthly', priority: 0.6 },
    { url: url('/scores'), lastModified: new Date(), changeFrequency: 'hourly', priority: 0.6 },
    { url: url('/tournaments'), lastModified: new Date(), changeFrequency: 'daily', priority: 0.6 },
    { url: url('/tools'), lastModified: staticDate, changeFrequency: 'monthly', priority: 0.7 },
    { url: url('/tools/lineup-builder'), lastModified: staticDate, changeFrequency: 'monthly', priority: 0.6 },
    { url: url('/tools/tournament-maker'), lastModified: staticDate, changeFrequency: 'monthly', priority: 0.6 },
    { url: url('/tools/match-result-graphic-maker'), lastModified: staticDate, changeFrequency: 'monthly', priority: 0.6 },
    { url: url('/tools/player-card-maker'), lastModified: staticDate, changeFrequency: 'monthly', priority: 0.6 },
    { url: url('/tools/equal-playing-time-calculator'), lastModified: staticDate, changeFrequency: 'monthly', priority: 0.6 },
    { url: url('/tools/season-fee-calculator'), lastModified: staticDate, changeFrequency: 'monthly', priority: 0.6 },
    ...FORMAT_PAGES.map(t => ({ url: url(t.path), lastModified: staticDate, changeFrequency: 'monthly' as const, priority: 0.5 })),
    { url: url('/guides'), lastModified: new Date(GUIDES_LAST_UPDATED), changeFrequency: 'monthly', priority: 0.6 },
    ...GUIDES.map(g => ({ url: url(g.path), lastModified: new Date(guideUpdated(g)), changeFrequency: 'monthly' as const, priority: 0.5 })),
    { url: url('/compare'), lastModified: staticDate, changeFrequency: 'monthly', priority: 0.7 },
    { url: url('/best-free-football-club-website-builders-australia'), lastModified: staticDate, changeFrequency: 'monthly', priority: 0.7 },
    { url: url('/best-team-management-apps-australia'), lastModified: new Date('2026-12-15'), changeFrequency: 'monthly', priority: 0.7 },
    ...CHECKED_COMPETITORS.map(c => ({ url: url(`/compare/${c.alternativeSlug}`), lastModified: staticDate, changeFrequency: 'monthly' as const, priority: 0.7 })),
    { url: url('/privacy'), lastModified: staticDate, changeFrequency: 'yearly', priority: 0.2 },
    { url: url('/terms'), lastModified: staticDate, changeFrequency: 'yearly', priority: 0.2 },
  ];

  for (const club of clubs) {
    const lastModified = date(club.updated_at);
    entries.push(
      { url: url(`/${club.slug}`), lastModified, changeFrequency: 'daily', priority: 0.9 },
      { url: url(`/${club.slug}/about`), lastModified, changeFrequency: 'monthly', priority: 0.5 },
    );
    // Sub-pages only when they have something on them: an empty list is a thin page to Google
    if (tournamentClubIds.has(club.id)) entries.push({ url: url(`/${club.slug}/tournaments`), lastModified, changeFrequency: 'weekly', priority: 0.6 });
    if (sponsorClubIds.includes(club.id)) entries.push({ url: url(`/${club.slug}/sponsor`), changeFrequency: 'monthly', priority: 0.4 });
    if (matches.some(m => m.club_id === club.id)) entries.push({ url: url(`/${club.slug}/fixtures`), changeFrequency: 'daily', priority: 0.7 });
    if (events.some(e => e.club_id === club.id)) entries.push({ url: url(`/${club.slug}/events`), changeFrequency: 'weekly', priority: 0.5 });
    if (matches.some(m => m.club_id === club.id) || events.some(e => e.club_id === club.id)) entries.push({ url: url(`/${club.slug}/calendar`), changeFrequency: 'daily', priority: 0.5 });
    if (news.some(n => n.club_id === club.id)) entries.push({ url: url(`/${club.slug}/news`), changeFrequency: 'weekly', priority: 0.5 });
    const clubTeams = teams.filter(t => t.club_id === club.id);
    if (clubTeams.length) entries.push({ url: url(`/${club.slug}/teams`), changeFrequency: 'weekly', priority: 0.6 });
    for (const t of clubTeams) entries.push({ url: url(`/${club.slug}/teams/${t.slug}`), changeFrequency: 'weekly', priority: 0.6 });
    if (shopClubIds.includes(club.id)) entries.push({ url: url(`/${club.slug}/shop`), changeFrequency: 'weekly', priority: 0.5 });
    if (galleryClubIds.includes(club.id)) entries.push({ url: url(`/${club.slug}/gallery`), changeFrequency: 'weekly', priority: 0.4 });
  }

  for (const m of matches) {
    const slug = slugById.get(m.club_id);
    if (!slug) continue; // match of an inactive club
    // A finished game with only a score is a thin page (its report has nothing to say yet): left out
    // until a scorer is logged or the stats are saved. Skipped when the goal log couldn't be read.
    if (m.status === 'completed' && !m.is_audited && data.goalMatchIds.size > 0 && !data.goalMatchIds.has(m.id)) continue;
    const kickoff = m.match_date ? Date.parse(m.match_date) : NaN;
    const live = m.status === 'live' || m.status === 'halftime';
    const upcoming = !live && !['completed', 'full_time', 'cancelled'].includes(m.status) && (isNaN(kickoff) || kickoff > now - 3 * 3600 * 1000);
    entries.push({
      url: url(matchPath(slug, m)),
      // Saving the stats fills out the report, so it counts as a change (the hourly IndexNow ping reads this)
      lastModified: date(m.created_at, m.match_date, m.audited_at),
      changeFrequency: live ? 'always' : upcoming ? 'hourly' : 'monthly',
      priority: live ? 0.9 : upcoming ? 0.8 : 0.6,
    });
  }

  for (const e of events) {
    const slug = slugById.get(e.club_id);
    if (!slug) continue;
    const future = e.start_time ? Date.parse(e.start_time) > now : true;
    entries.push({
      url: url(eventPath(slug, e)),
      // Marking it Completed adds the cup write-up: a fresh date so search engines come back for it
      lastModified: date(e.completed_at || e.created_at),
      changeFrequency: future ? 'weekly' : 'yearly',
      priority: future ? 0.7 : 0.4,
    });
  }

  for (const n of news) {
    const slug = slugById.get(n.club_id);
    if (!slug || !n.slug) continue;
    entries.push({
      url: url(newsPath(slug, n.slug)),
      lastModified: date(n.published_at, n.updated_at),
      changeFrequency: 'monthly',
      priority: 0.6,
    });
  }

  const historyAt = new Map<string, string>();
  for (const t of tournaments) {
    const slug = slugById.get(t.club_id);
    if (!slug) continue;
    const running = !t.status || !['completed', 'archived', 'cancelled'].includes(t.status);
    entries.push({
      url: url(tournamentPath(slug, t)),
      lastModified: date(t.updated_at),
      changeFrequency: running ? 'daily' : 'monthly',
      priority: running ? 0.7 : 0.5,
    });
    // Its write-ups, once their games are played (lib/tournament-writeups.ts)
    const games = matches.filter(m => m.tournament_id === t.id) as Pick<Match, 'status' | 'tournament_stage' | 'match_date'>[];
    const kinds = writeupKinds(games, previewReady(t, teamCounts.get(t.id) || 0));
    for (const kind of kinds) {
      // The preview changes with the cup (teams, draw, kick-offs); the others with their games
      if (kind === 'preview') entries.push({ url: url(writeupPath(slug, t, kind)), lastModified: date(t.updated_at), changeFrequency: running ? 'daily' : 'yearly', priority: running ? 0.7 : 0.3 });
      else entries.push({ url: url(writeupPath(slug, t, kind)), lastModified: date(...games.map(m => m.match_date)), changeFrequency: 'monthly', priority: 0.5 });
    }
    // Cup history (/{club}/cups/{cup}): once one year of the cup is finished; one entry per cup
    if (kinds.includes('round-up')) {
      const path = cupHistoryPath(slug, t);
      const at = historyAt.get(path);
      if (!at || (t.updated_at || '') > at) historyAt.set(path, t.updated_at || '');
    }
  }
  for (const [path, at] of historyAt) entries.push({ url: url(path), lastModified: date(at), changeFrequency: 'monthly', priority: 0.5 });

  // Public tournament pages (/tournaments/{slug})
  for (const t of data.tournaments) {
    const slug = eventSlugById.get(t.club_id);
    if (!slug) continue;
    const running = !t.status || !['completed', 'archived', 'cancelled'].includes(t.status);
    entries.push({
      url: url(tournamentPagePath(slug)),
      lastModified: date(t.updated_at) || staticDate,
      changeFrequency: running ? 'daily' : 'monthly',
      priority: running ? 0.7 : 0.5,
    });
  }

  // Ground guides (lib/grounds.ts): only pages that pass their own indexing rule
  for (const g of groundSitemapEntries(grounds, groundUse(groundClubs).count)) {
    if (g.path === '/grounds' && entries.some(e => e.url === url('/grounds'))) continue;
    entries.push({ url: url(g.path), lastModified: date(g.lastModified) || staticDate, changeFrequency: 'weekly', priority: g.priority });
  }
  // Council wet weather pages: only councils with a ground in the directory (the rest are noindex)
  for (const c of COUNCILS.filter(c => grounds.some(g => g.council_key === c.key))) {
    entries.push({ url: url(councilPath(c)), changeFrequency: 'weekly', priority: 0.6 });
  }
  // Football clubs by council area: same indexing rule as the page (app/clubs/[area])
  const today = new Date().toISOString().slice(0, 10);
  for (const c of COUNCILS) {
    const groundIds = new Set(grounds.filter(g => g.council_key === c.key).map(g => g.id));
    const ids = new Set(groundClubs.filter(gc => gc.grounds_directory_listed && groundIds.has(gc.home_ground_id)).map(gc => gc.id));
    const upcoming = matches.some(m => ids.has(m.club_id) && m.status === 'upcoming' && (m.match_date || '') >= today);
    if (isIndexableArea(ids.size, upcoming)) entries.push({ url: url(areaPath(c)), changeFrequency: 'weekly', priority: 0.7 });
  }

  // Weekend round-ups (/scores/weekend/{saturday}): the last 8 weekends with 3 or more public results
  const sats = recentSaturdays(8);
  const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const listedIds = new Map(clubs.map(c => [c.id, c.slug]));
  const weekendGames = (await listResultsBetween(shift(sats[7], -1), shift(sats[0], 3)))
    .filter(r => listedIds.has(r.club_id) && !r.scores_hidden)
    .map(r => ({ href: '', club: { name: listedIds.get(r.club_id)!, slug: listedIds.get(r.club_id)! }, at: r.match_date, zone: clubTimeZone(clubs.find(c => c.id === r.club_id)), home: r.home_team_name, away: r.away_team_name, homeScore: r.home_score ?? 0, awayScore: r.away_score ?? 0, ourSide: null, team: null }));
  for (const sat of sats) {
    if (weekendRoundup(sat, weekendGames)) entries.push({ url: url(weekendPath(sat)), lastModified: new Date(`${shift(sat, 2)}T00:00:00Z`), changeFrequency: 'yearly', priority: 0.5 });
  }

  return entries;
}
