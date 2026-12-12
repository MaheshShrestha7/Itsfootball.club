import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { preload } from 'react-dom';
import { fitDescription, pageMetadata } from '@/lib/seo';
import { homeSchema } from '@/lib/schema';
import JsonLd from '@/components/JsonLd';
import HomeClient from './HomeClient';
import { findGameOfWeek, findHomeCup, listClubTable, listHomeCounts } from '@/lib/home-scores';
import { listActiveClubs, listHomePulse, listLatestClubContent, listLatestResults, listUpcoming } from '@/lib/supabase/club-lookup';
import { isListedClub } from '@/lib/public-tournaments';
import { listNearYouAreas } from '@/lib/supabase/local-lookup';

export const metadata: Metadata = pageMetadata({
  title: 'Football & Soccer Club Management Software | itsfootball.club',
  description: fitDescription(
    'Free football and soccer club management software with club websites, a live match centre, digital member passes, lineups, a club shop and sponsors.',
    'Create your club free today.'
  ),
  path: '/',
});

export default async function Page() {
  // The hero background is the page's largest paint; fetch the one for the current theme early (same cookie as the root layout)
  const light = (await cookies()).get('theme')?.value === 'light';
  preload(light ? '/images/stadium_hero_daytime.webp' : '/images/stadium_hero_bg.webp', { as: 'image', fetchPriority: 'high' });
  const [latest, results, upcoming, pulse, gameOfWeek, counts, clubTable, cup, activeClubs, nearYou] = await Promise.all([
    listLatestClubContent(),
    listLatestResults(),
    listUpcoming(),
    listHomePulse(),
    findGameOfWeek(),
    listHomeCounts(),
    listClubTable(),
    findHomeCup(),
    listActiveClubs(),
    listNearYouAreas(),
  ]);
  // Schema mirrors the page: the club table's clubs (ClubTable shows the first 8 listed) and the newest result or news date
  const byId = new Map(activeClubs.filter(isListedClub).map(c => [c.id, c]));
  const tableClubs = clubTable.flatMap(r => byId.get(r.club_id) ?? []).slice(0, 8);
  const modified = [...results.map(r => r.match_date), ...latest.news.map(n => n.published_at)].filter(Boolean).sort().pop();
  return (
    <>
      <JsonLd data={homeSchema({ modified, clubs: tableClubs })} />
      <HomeClient latestNews={latest.news} latestPhotos={latest.photos} results={results} upcoming={upcoming} pulse={pulse}
        gameOfWeek={gameOfWeek} counts={counts} clubTable={clubTable} cup={cup} nearYou={nearYou} />
    </>
  );
}
