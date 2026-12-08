import Link from 'next/link';
import PlatformNavbar from '@/components/PlatformNavbar';
import Footer from '@/components/Footer';
import ScoresPageBoard from '@/components/ScoresPageBoard';
import { pageMetadata } from '@/lib/seo';
import { isListedClub } from '@/lib/public-tournaments';
import { listActiveClubs, listLatestResults, listUpcoming } from '@/lib/supabase/club-lookup';

// HP-9 (2026-12-08): every club's live scores, results and next games on one page, the "All scores"
// link of the home page's scores board and strip
export const metadata = pageMetadata({
  title: 'Local Football Scores and Results | itsfootball.club',
  description: 'Live scores, results and upcoming games from grassroots football clubs on itsfootball.club, updated from the touchline.',
  path: '/scores',
});

export const revalidate = 30;

export default async function ScoresPage() {
  const [clubs, results, upcoming] = await Promise.all([listActiveClubs(), listLatestResults(80), listUpcoming(40)]);
  const listed = clubs.filter(isListedClub).map(c => ({ id: c.id, name: c.name, short_name: c.short_name, slug: c.slug, logo_url: c.logo_url }));
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <PlatformNavbar />
      <main className="container" style={{ padding: '3rem 1rem 4rem', flex: 1, maxWidth: '880px' }}>
        <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: 'clamp(2rem, 5vw, 3rem)', fontWeight: 800, lineHeight: 1.05, margin: '0 0 0.6rem' }}>Scores.</h1>
        <p style={{ color: 'var(--text-secondary)', margin: '0 0 1.75rem' }}>
          Live games, results and what&apos;s next from every club on itsfootball.club. Clubs post them from the touchline.{' '}
          <Link href="/live-scores" style={{ color: 'var(--club-ink)', fontWeight: 600 }}>Post your club&apos;s scores</Link>
        </p>
        <ScoresPageBoard clubs={listed} results={results} upcoming={upcoming} />
      </main>
      <Footer />
    </div>
  );
}
