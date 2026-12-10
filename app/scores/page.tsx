import Link from 'next/link';
import PlatformNavbar from '@/components/PlatformNavbar';
import Footer from '@/components/Footer';
import ScoresPageBoard from '@/components/ScoresPageBoard';
import { pageMetadata } from '@/lib/seo';
import { isListedClub } from '@/lib/public-tournaments';
import { listActiveClubs, listLatestResults, listResultsBetween, listUpcoming } from '@/lib/supabase/club-lookup';
import { recentSaturdays, weekendDates, weekendPath, weekendRoundup } from '@/lib/weekend-roundup';
import { clubTimeZone } from '@/lib/dates';

const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

// HP-9 (2026-12-08): every club's live scores, results and next games on one page, the "All scores"
// link of the home page's scores board and strip
export const metadata = pageMetadata({
  title: 'Local Football Scores and Results | itsfootball.club',
  description: 'Live scores, results and upcoming games from grassroots football clubs on itsfootball.club, updated from the touchline.',
  path: '/scores',
});

export const revalidate = 30;

export default async function ScoresPage() {
  const saturdays = recentSaturdays(4);
  const [clubs, results, upcoming, recent] = await Promise.all([
    listActiveClubs(), listLatestResults(80), listUpcoming(40), listResultsBetween(shift(saturdays[3], -1), shift(saturdays[0], 3)),
  ]);
  const listed = clubs.filter(isListedClub).map(c => ({ id: c.id, name: c.name, short_name: c.short_name, slug: c.slug, logo_url: c.logo_url }));
  // The last 4 weekends that got a round-up (3 or more public results)
  const byId = new Map(listed.map(c => [c.id, c]));
  const recentGames = recent.filter(r => byId.has(r.club_id) && !r.scores_hidden).map(r => ({
    href: '', club: byId.get(r.club_id)!, at: r.match_date, zone: clubTimeZone(clubs.find(c => c.id === r.club_id)), home: r.home_team_name, away: r.away_team_name,
    homeScore: r.home_score ?? 0, awayScore: r.away_score ?? 0, ourSide: null, team: null,
  }));
  const weekends = saturdays.map(sat => ({ sat, roundup: weekendRoundup(sat, recentGames) })).filter(w => w.roundup);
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
        {weekends.length > 0 && (
          <section id="weekends" aria-labelledby="weekends-title" style={{ marginTop: '2.5rem' }}>
            <h2 id="weekends-title" style={{ fontFamily: 'var(--font-heading)', fontSize: '1.4rem', fontWeight: 800, margin: '0 0 0.75rem' }}>Weekend round-ups</h2>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '0.5rem' }}>
              {weekends.map(w => (
                <li key={w.sat}>
                  <Link href={weekendPath(w.sat)} style={{ color: 'var(--club-ink)', fontWeight: 700 }}>{weekendDates(w.sat)}</Link>
                  <span className="text-meta">, {w.roundup!.games} results</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
      <Footer />
    </div>
  );
}
