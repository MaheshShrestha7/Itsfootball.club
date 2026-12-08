import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { preload } from 'react-dom';
import { fitDescription, pageMetadata } from '@/lib/seo';
import { homeSchema } from '@/lib/schema';
import JsonLd from '@/components/JsonLd';
import HomeClient from './HomeClient';
import { findGameOfWeek, findHomeCup, listClubTable, listHomeCounts } from '@/lib/home-scores';
import { findHomeDemoClub, listHomePulse, listLatestClubContent, listLatestResults, listUpcoming } from '@/lib/supabase/club-lookup';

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
  const [latest, demoClub, results, upcoming, pulse, gameOfWeek, counts, clubTable, cup] = await Promise.all([
    listLatestClubContent(),
    findHomeDemoClub(),
    listLatestResults(),
    listUpcoming(),
    listHomePulse(),
    findGameOfWeek(),
    listHomeCounts(),
    listClubTable(),
    findHomeCup(),
  ]);
  return (
    <>
      <JsonLd data={homeSchema()} />
      <HomeClient latestNews={latest.news} latestPhotos={latest.photos} results={results} upcoming={upcoming} demoClub={demoClub} pulse={pulse}
        gameOfWeek={gameOfWeek} counts={counts} clubTable={clubTable} cup={cup} />
    </>
  );
}
