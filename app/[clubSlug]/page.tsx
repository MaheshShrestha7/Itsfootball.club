// Club home page. The page itself is a client component (ClubHome.tsx); this server wrapper adds the
// "Play football in {suburb}" block and the home ground links from the club's own data, so they are in
// the HTML that search engines and AI crawlers read.
import PlayFootball from '@/components/PlayFootball';
import { clubTimeZone, siteDay } from '@/lib/dates';
import { groundPath } from '@/lib/grounds';
import { findClubBySlug } from '@/lib/supabase/club-lookup';
import { findClubLocal } from '@/lib/supabase/local-lookup';
import { isPrivateClub } from '@/lib/public-tournaments';
import { publishedYearReview } from '@/lib/supabase/year-review-lookup';
import { onClubHome, yearTeaser } from '@/lib/year-review';
import YearReviewCard from '@/components/year/YearReviewCard';
import ClubHome from './ClubHome';

export default async function ClubPage({ params }: { params: Promise<{ clubSlug: string }> }) {
  const club = await findClubBySlug((await params).clubSlug);
  // A private club shows its members' page instead; nothing local to add for it
  const [local, story] = club && !isPrivateClub(club) ? await Promise.all([findClubLocal(club), publishedYearReview(club.id, undefined, 300)]) : [null, null];
  // The Year in review stays here until 31 January, then moves to the About page
  const year = club && story && onClubHome(story.year, siteDay(new Date().toISOString(), clubTimeZone(club))) ? yearTeaser(story) : null;
  return (
    <ClubHome
      params={params}
      yearReview={club && year ? <YearReviewCard club={{ slug: club.slug, primary_color: story!.club.primary, secondary_color: story!.club.secondary }} teaser={year} /> : null}
      play={club && local ? <PlayFootball club={club} local={local} timeZone={clubTimeZone(club)} /> : null}
      homeGround={local?.ground ? { path: groundPath(local.ground), area: local.area } : null}
    />
  );
}
