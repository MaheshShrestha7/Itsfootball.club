import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import CupsMonthPage from '@/components/CupsMonthPage';
import { fitDescription, pageMetadata } from '@/lib/seo';
import { isMonth, loadCupsMonth, monthName, monthPath, thisMonth } from '@/lib/cups-month';

export const revalidate = 300;

export async function generateMetadata({ params }: { params: Promise<{ month: string }> }): Promise<Metadata> {
  const { month } = await params;
  if (!isMonth(month)) return {};
  const name = monthName(month);
  // An empty month stays out of search results
  const empty = !(await loadCupsMonth(month)).cups.length;
  return pageMetadata({
    title: `Football Tournaments and Cups in ${name} | itsfootball.club`,
    description: fitDescription(`Grassroots football cups and gala days clubs on itsfootball.club host in ${name}.`, 'Dates, grounds, entry fees, previews and winners.'),
    path: monthPath(month),
    noIndex: empty,
  });
}

export default async function CupsMonth({ params }: { params: Promise<{ month: string }> }) {
  const { month } = await params;
  if (!isMonth(month)) notFound();
  // This month lives at /tournaments
  if (month === thisMonth()) permanentRedirect('/tournaments');
  return <CupsMonthPage month={month} />;
}
