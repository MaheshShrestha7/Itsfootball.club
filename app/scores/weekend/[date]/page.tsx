import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import PlatformNavbar from '@/components/PlatformNavbar';
import Footer from '@/components/Footer';
import ScoresPageBoard from '@/components/ScoresPageBoard';
import JsonLd from '@/components/JsonLd';
import { Linked } from '@/components/MatchReport';
import { SITE_URL, fitDescription, pageMetadata } from '@/lib/seo';
import { isListedClub } from '@/lib/public-tournaments';
import { matchPath, tournamentPath } from '@/lib/slugs';
import { writeupPath } from '@/lib/tournament-writeups';
import { plainText } from '@/lib/match-report';
import { listActiveClubs, listResultsBetween, listTournamentsById } from '@/lib/supabase/club-lookup';
import { isSaturday, localDay, roundupOut, sundayOf, weekendPath, weekendRoundup, type WeekendGame } from '@/lib/weekend-roundup';
import { clubTimeZone } from '@/lib/dates';

// One weekend's results across every club (lib/weekend-roundup.ts), out on Monday 9 am Sydney time
export const revalidate = 600;

const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

const load = cache(async (sat: string) => {
  if (!isSaturday(sat) || !roundupOut(sat)) return null;
  const [clubs, rows] = await Promise.all([listActiveClubs(), listResultsBetween(shift(sat, -1), shift(sat, 3))]);
  const listed = clubs.filter(isListedClub);
  const byId = new Map(listed.map(c => [c.id, c]));
  const sun = sundayOf(sat);
  const weekend = rows.filter(r => byId.has(r.club_id) && [sat, sun].includes(localDay(r.match_date, clubTimeZone(byId.get(r.club_id)))));
  const finals = weekend.filter(r => r.tournament_stage === 'final' && r.tournament_id);
  const cups = new Map((await listTournamentsById(finals.map(r => r.tournament_id!))).map(t => [t.id, t]));
  const games: WeekendGame[] = weekend.filter(r => !r.scores_hidden).map(r => {
    const club = byId.get(r.club_id)!;
    const cup = r.tournament_stage === 'final' && r.tournament_id ? cups.get(r.tournament_id) : undefined;
    return {
      href: matchPath(club.slug, r), club: { name: club.name, slug: club.slug }, at: r.match_date, zone: clubTimeZone(club),
      home: r.home_team_name, away: r.away_team_name, homeScore: r.home_score ?? 0, awayScore: r.away_score ?? 0,
      ourSide: r.tournament_id ? null : r.is_club_home === false ? 'away' : 'home', team: r.team_name,
      cupFinal: cup ? { name: cup.name, href: tournamentPath(club.slug, cup), writeupHref: writeupPath(club.slug, cup, 'round-up'), homePens: r.home_penalty_score, awayPens: r.away_penalty_score } : null,
    };
  });
  const article = weekendRoundup(sat, games);
  if (!article) return null;
  return { article, listed, weekend };
});

export async function generateMetadata({ params }: { params: Promise<{ date: string }> }): Promise<Metadata> {
  const { date } = await params;
  const data = await load(date);
  if (!data) return pageMetadata({ title: 'Weekend results | itsfootball.club', description: 'Grassroots football results from clubs on itsfootball.club.', path: weekendPath(date), noIndex: true });
  return pageMetadata({
    title: `${data.article.headline} | itsfootball.club`,
    description: fitDescription(data.article.description, 'Every score, the biggest win and the clubs that played the most.'),
    path: weekendPath(date),
    type: 'article',
  });
}

export default async function WeekendRoundupPage({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  const data = await load(date);
  if (!data) notFound();
  const { article, listed, weekend } = data;
  const monday = shift(date, 2);
  const url = `${SITE_URL}${weekendPath(date)}`;
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'NewsArticle', '@id': `${url}#article`, headline: article.headline, description: plainText(article.lead), url, mainEntityOfPage: url,
        datePublished: monday, inLanguage: 'en-AU',
        author: { '@type': 'Organization', name: 'itsfootball.club', url: SITE_URL }, publisher: { '@id': `${SITE_URL}/#organization` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Scores', item: `${SITE_URL}/scores` },
          { '@type': 'ListItem', position: 2, name: article.headline },
        ],
      },
    ],
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <PlatformNavbar />
      <JsonLd data={schema} />
      <main className="container weekend-roundup" style={{ padding: '3rem 1rem 4rem', flex: 1, maxWidth: '880px' }}>
        <Link href="/scores" className="text-meta" style={{ textDecoration: 'none' }}>All scores</Link>
        <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: 'clamp(1.8rem, 4.6vw, 2.6rem)', fontWeight: 800, lineHeight: 1.1, margin: '0.6rem 0 0.5rem', textWrap: 'balance' }}>{article.headline}</h1>
        <p className="text-meta" style={{ margin: '0 0 1.25rem' }}>
          By itsfootball.club · {new Date(`${monday}T12:00:00Z`).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}
        </p>
        <p className="match-article-lead"><Linked text={article.lead} /></p>
        {article.paragraphs.map((p, i) => <p key={i} className="match-article-p"><Linked text={p} /></p>)}
        <div className="match-article-facts" style={{ margin: '1.5rem 0' }}>
          <h2 style={{ fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-muted)', margin: '0 0 0.7rem' }}>The weekend in numbers</h2>
          <dl>{article.stats.map(s => <div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl>
        </div>
        <ScoresPageBoard clubs={listed.map(c => ({ id: c.id, name: c.name, short_name: c.short_name, slug: c.slug, logo_url: c.logo_url }))} results={weekend} upcoming={[]} />
        <p className="match-article-p" style={{ marginTop: '1.5rem' }}>
          <Link href="/scores#weekends">Other weekends</Link>
        </p>
        <p className="text-meta">Written from the results clubs logged by Monday 9 am. Games whose team keeps its scores private aren&apos;t counted. No player names, so junior players stay private.</p>
      </main>
      <Footer />
    </div>
  );
}
