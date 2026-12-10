import type { Metadata } from 'next';
import { findClubTournament } from '@/lib/supabase/club-lookup';
import { clubImage, clubName, clubPageMetadata, fitDescription, fitTitle, pageMetadata, ogCard } from '@/lib/seo';
import { WRITEUP_LABELS, isWriteupKind } from '@/lib/tournament-writeups';
import { tournamentPath } from '@/lib/slugs';
import { cupNameWithYear } from '@/lib/cup-history';
import { longDay } from '@/lib/tournament-preview';
import { clubTimeZone } from '@/lib/dates';

export async function generateMetadata({ params }: { params: Promise<{ clubSlug: string; tournamentId: string; kind: string }> }): Promise<Metadata> {
  const { clubSlug, tournamentId, kind } = await params;
  const tournament = await findClubTournament(clubSlug, tournamentId);
  return clubPageMetadata(clubSlug, club => {
    const path = `${tournament ? tournamentPath(club.slug, tournament) : `/${club.slug}/tournaments/${tournamentId}`}/news/${kind}`;
    if (!tournament || tournament.club_id !== club.id || !isWriteupKind(kind)) {
      return pageMetadata({ title: fitTitle('Tournament news not found', clubName(club)), description: fitDescription(`Tournament news from ${club.name}.`), path, ...clubImage(club), noIndex: true });
    }
    const label = WRITEUP_LABELS[kind];
    if (kind === 'preview') {
      // The page itself checks the cup has 4 teams; the words here only need its name, date and place
      const name = cupNameWithYear({ name: tournament.name, start_date: tournament.start_date || '', season: tournament.season || '' });
      return pageMetadata({
        title: fitTitle(`${name} preview: teams, fixtures${tournament.venue ? `, ${tournament.venue}` : ' and venue'}`, clubName(club)),
        description: fitDescription(
          `${tournament.start_date ? `${longDay(tournament.start_date, clubTimeZone(club))}` : name}${tournament.venue ? ` at ${tournament.venue}` : ''}. Hosted by ${club.name}.`,
          'Who is playing, kick-off times, how to get there and how to enter.',
        ),
        path,
        ...ogCard(club.slug, 'tournament', tournament.id),
      });
    }
    return pageMetadata({
      title: fitTitle(`${tournament.name}: ${kind === 'round-up' ? 'tournament round-up' : `${label.toLowerCase()} report`}`, clubName(club)),
      description: fitDescription(
        kind === 'round-up' ? `How the ${tournament.name} went, hosted by ${club.name}${tournament.venue ? ` at ${tournament.venue}` : ''}.` : `${label} report from the ${tournament.name}, hosted by ${club.name}.`,
        'Results, goalscorers and who goes through.',
      ),
      path,
      ...ogCard(club.slug, 'tournament', tournament.id),
    });
  });
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
