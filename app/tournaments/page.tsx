import type { Metadata } from 'next';
import CupsMonthPage from '@/components/CupsMonthPage';
import { fitDescription, pageMetadata } from '@/lib/seo';
import { monthName, thisMonth } from '@/lib/cups-month';

// Cups this month across every club (lib/cups-month.ts). Was a redirect to the tournament maker,
// which the page still links to.
export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const name = monthName(thisMonth());
  return pageMetadata({
    title: `Football Tournaments and Cups in ${name} | itsfootball.club`,
    description: fitDescription(`Grassroots football cups and gala days clubs on itsfootball.club host in ${name}.`, 'Dates, grounds, entry fees, previews and winners.'),
    path: '/tournaments',
  });
}

export default function TournamentsIndex() {
  return <CupsMonthPage month={thisMonth()} />;
}
