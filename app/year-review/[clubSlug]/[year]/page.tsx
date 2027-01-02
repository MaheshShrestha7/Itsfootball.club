import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import YearStory from '@/components/year/YearStory';
import { clubImage, clubName, clubPageMetadata, fitDescription, fitTitle, pageMetadata } from '@/lib/seo';
import { findClubBySlug } from '@/lib/supabase/club-lookup';
import { publishedYearReview } from '@/lib/supabase/year-review-lookup';
import { cardText, yearReviewPath } from '@/lib/year-review';
import { isPrivateClub } from '@/lib/public-tournaments';

// A club's Year in review. Visitors open it at /{club}/2026 (middleware.ts rewrites that here), outside the
// club layout, so it gets the whole screen and none of the club site's data. Shows the published copy only.

type Params = Promise<{ clubSlug: string; year: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { clubSlug, year } = await params;
  return clubPageMetadata(clubSlug, club =>
    pageMetadata({
      title: fitTitle(`Our ${year}`, clubName(club)),
      description: fitDescription(`Watch ${club.name}’s ${year} in about a minute: the games, the goals, the big days and the people behind them.`),
      path: yearReviewPath(club.slug, Number(year)),
      ...clubImage(club),
    })
  );
}

export default async function YearReviewPage({ params }: { params: Params }) {
  const { clubSlug, year } = await params;
  const club = /^20\d\d$/.test(year) ? await findClubBySlug(clubSlug) : null;
  if (!club || isPrivateClub(club)) notFound();
  if (club.slug.toLowerCase() !== clubSlug.toLowerCase()) permanentRedirect(yearReviewPath(club.slug, Number(year)));
  const review = await publishedYearReview(club.id, Number(year));
  if (review === undefined) throw new Error('The year in review could not be loaded'); // app/error.tsx offers Try again
  if (!review) notFound();
  return (
    <main>
      <h1 className="sr-only">{club.name}: our {year}</h1>
      <YearStory review={review} closeHref={`/${club.slug}`} />
      {/* The story is drawn on a canvas: the same cards in words, for search engines and without JavaScript */}
      <noscript><ul>{review.cards.map(c => <li key={c.id}>{cardText(c, review)}</li>)}</ul></noscript>
    </main>
  );
}
