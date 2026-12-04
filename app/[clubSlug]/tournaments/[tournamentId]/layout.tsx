import type { Metadata } from 'next';
import { findClubTournament } from '@/lib/supabase/club-lookup';
import { tournamentPath } from '@/lib/slugs';
import { clubImage, clubName, clubPageMetadata, fitDescription, fitTitle, pageMetadata, ogCard } from '@/lib/seo';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ clubSlug: string; tournamentId: string }>;
}): Promise<Metadata> {
  const { clubSlug, tournamentId } = await params;
  const tournament = await findClubTournament(clubSlug, tournamentId);

  return clubPageMetadata(clubSlug, club => {
    const path = tournament ? tournamentPath(club.slug, tournament) : `/${club.slug}/tournaments/${tournamentId}`;
    if (!tournament || tournament.club_id !== club.id) {
      return pageMetadata({
        title: fitTitle('Tournament not found', clubName(club)),
        description: fitDescription(`This tournament could not be found. Browse all ${club.name} tournaments and cup competitions for fixtures, tables and results.`, 'See all tournaments.'),
        path,
        ...clubImage(club),
        noIndex: true,
      });
    }
    return pageMetadata({
      title: fitTitle(`${tournament.name}${tournament.season ? ` ${tournament.season}` : ''}`, 'Fixtures & Table', clubName(club)),
      description: fitDescription(
        `${tournament.name}${tournament.season ? ` ${tournament.season}` : ''} hosted by ${club.name}${tournament.venue ? ` at ${tournament.venue}` : ''}.`,
        'See fixtures, live results, group tables and the knockout bracket.',
        'Follow every match live.',
        'Follow live.'
      ),
      path,
      ...ogCard(club.slug, 'tournament', tournament.id),
    });
  });
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
