'use client';

import { useMemo } from 'react';
import { useClub } from '@/lib/club-context';
import type { Club, NewsArticle } from '@/lib/supabase/types';
import { newsPath } from '@/lib/slugs';
import { newestFirst } from '@/lib/news';
import { matchReportCards } from '@/lib/match-article';
import { cupWriteupCards } from '@/lib/cup-writeup';
import { plainText } from '@/lib/match-report';
import { tournamentWriteups, writeupSourceFor } from '@/lib/tournament-writeups';
import { clubTimeZone } from '@/lib/dates';
import { cupNameWithAge } from '@/lib/hosted-tournaments';

/** One item in a club's news: a posted article, or a match/cup/tournament report written from the results */
export type NewsFeedItem = Pick<NewsArticle, 'id' | 'title' | 'published_at'> & Partial<Pick<NewsArticle, 'slug' | 'summary' | 'cover_image_url' | 'tags' | 'author_name' | 'is_featured'>> & { href: string };

/** The club's own articles plus each finished game's report, newest first (the News page and the home page's Latest news) */
export function useClubNewsFeed(club: Club | null | undefined): NewsFeedItem[] {
  const { news, matches, matchEvents, members, clubTeams, clubTeamMembers, playerStats, activityLogs, events, tournaments, tournamentParticipants, getTournamentStandings } = useClub();
  return useMemo(() => {
    if (!club) return [];
    // A hosted tournament's write-ups: group stage, semi-finals, final and round-up (each opens its own page)
    const writeups = tournaments.filter(t => t.club_id === club.id).map(t => ({ t, list: tournamentWriteups(club.slug, t,
      writeupSourceFor({ clubSlug: club.slug, tournament: t, matches, matchEvents, participants: tournamentParticipants, getTournamentStandings, clubName: club.name, zone: clubTimeZone(club) })) }));
    // Once a tournament has write-ups they stand in for the guest teams' games, so a cup day doesn't fill the
    // list; the club's own teams' games keep their reports
    const covered = new Set(writeups.filter(w => w.list.length).map(w => w.t.id));
    const ours = new Set(tournamentParticipants.filter(p => covered.has(p.tournament_id) && p.team_type === 'internal').map(p => `${p.tournament_id}|${p.name}`));
    const coveredMatch = new Set(matches.filter(m => m.tournament_id && covered.has(m.tournament_id)
      && !ours.has(`${m.tournament_id}|${m.home_team_name}`) && !ours.has(`${m.tournament_id}|${m.away_team_name}`)).map(m => m.id));
    return newestFirst<NewsFeedItem>([
      ...news.filter(n => n.club_id === club.id).map(n => ({ ...n, href: newsPath(club.slug, n.slug) })),
      ...matchReportCards({ club, matches, matchEvents, members, clubTeams, clubTeamMembers, playerStats, activityLogs, events })
        .filter(r => !coveredMatch.has(r.id))
        .map(r => ({ id: r.id, href: r.href, title: r.title, summary: r.summary, published_at: r.published_at, cover_image_url: r.cover, tags: ['Match Report'] })),
      // A completed cup's write-up (its card opens the event page)
      ...cupWriteupCards({ club, events, matches, matchEvents, clubTeams })
        .map(r => ({ id: r.id, href: r.href, title: r.title, summary: r.summary, published_at: r.published_at, cover_image_url: r.cover, tags: ['Cup Report'] })),
      ...writeups.flatMap(({ t, list }) => list.map(w => ({ id: `${t.id}:${w.kind}`, href: w.href, title: w.writeup.headline, summary: plainText(w.writeup.lead), published_at: w.at, cover_image_url: t.banner_url || undefined, tags: ['Tournament Report', cupNameWithAge(t)] }))),
    ]);
  }, [news, club, matches, matchEvents, members, clubTeams, clubTeamMembers, playerStats, activityLogs, events, tournaments, tournamentParticipants, getTournamentStandings]);
}
