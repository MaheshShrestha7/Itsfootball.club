'use client';

// Cup history (/{club}/cups/{cup}): every year of a cup the club runs, its winners and finals, built from
// each year's results (lib/cup-history.ts). Shows once one year is finished.
import React, { use } from 'react';
import Link from 'next/link';
import { Trophy } from 'lucide-react';
import JsonLd from '@/components/JsonLd';
import ClubSubPage, { EmptyState, ListSkeleton } from '@/components/ClubSubPage';
import { useClub } from '@/lib/club-context';
import { SITE_URL } from '@/lib/seo';
import { matchPath } from '@/lib/slugs';
import { juniorPublicName } from '@/lib/teams';
import { cupEditions, cupHistory, cupResult } from '@/lib/cup-history';
import { previewReady } from '@/lib/tournament-preview';
import { writeupPath } from '@/lib/tournament-writeups';
import { clubTimeZone } from '@/lib/dates';

export default function CupHistoryPage({ params }: { params: Promise<{ clubSlug: string; cupKey: string }> }) {
  const { clubSlug, cupKey } = use(params);
  const { clubs, selectClubBySlug, tournaments, tournamentParticipants, matches, matchEvents, getTournamentStandings, isHydrated } = useClub();
  const club = selectClubBySlug(clubSlug) || clubs[0];
  const teamsIn = (id: string) => tournamentParticipants.filter(p => p.tournament_id === id).length;
  const editions = club ? cupEditions(club.slug, decodeURIComponent(cupKey), tournaments.filter(t => t.club_id === club.id), t =>
    cupResult(t, matches, matchEvents, () => getTournamentStandings(t.id), teamsIn(t.id), t.is_junior ? juniorPublicName : undefined)) : [];
  const h = cupHistory(editions, matches, undefined, clubTimeZone(club));
  const trail = club ? [{ href: `/${club.slug}/tournaments`, label: 'Tournaments' }] : [];

  if (!club) return null;
  if (!h) {
    return (
      <ClubSubPage club={club} title="Cup history" trail={trail}>
        {!isHydrated ? <ListSkeleton rows={2} height={120} label="Loading the cup" /> : <EmptyState title={editions.length ? 'No finished year yet' : 'Cup not found'} />}
      </ClubSubPage>
    );
  }

  const first = h.finished[0].year;
  const path = `/${club.slug}/cups/${cupKey}`;
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'ItemList',
        '@id': `${SITE_URL}${path}#years`,
        name: `${h.base} winners`,
        itemListElement: h.finished.map((e, i) => ({
          '@type': 'ListItem', position: i + 1,
          item: { '@type': 'SportsEvent', name: `${h.base} ${e.year}`, url: `${SITE_URL}${e.href}`, startDate: e.tournament.start_date, sport: 'Soccer', location: e.tournament.venue ? { '@type': 'Place', name: e.tournament.venue, address: e.tournament.venue } : undefined, organizer: { '@type': 'SportsOrganization', name: club.name, url: `${SITE_URL}/${club.slug}` } },
        })),
      },
      { '@type': 'FAQPage', '@id': `${SITE_URL}${path}#faq`, mainEntity: h.faqs.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
    ],
  };
  // The year chips: the next cup's preview (or page), then each finished year's round-up, newest first
  const chips = [
    ...(h.next ? [{ href: previewReady(h.next.tournament, teamsIn(h.next.tournament.id)) ? writeupPath(club.slug, h.next.tournament, 'preview') : h.next.href, label: `${h.next.year} ${previewReady(h.next.tournament, teamsIn(h.next.tournament.id)) ? 'preview' : 'cup'}`, on: true }] : []),
    ...[...h.finished].reverse().map(e => ({ href: writeupPath(club.slug, e.tournament, 'round-up'), label: `${e.year} round-up`, on: false })),
  ];
  const showScorer = h.finished.some(e => e.result.topScorer);

  return (
    <ClubSubPage club={club} title={`${h.base} winners`} trail={trail} icon={<Trophy size={22} color="var(--c-amber)" aria-hidden="true" />}
      intro={`Hosted by ${club.name} since ${first}.`} width={860}>
      <JsonLd data={schema} />
      <div className="glass-panel cup-history">
        <p className="cup-history-answer">{h.answer}</p>
        <div className="cup-history-chips">
          {chips.map(c => <Link key={c.href} href={c.href} className={`btn btn-sm ${c.on ? 'btn-primary' : 'btn-secondary'}`}>{c.label}</Link>)}
        </div>

        <h2 className="match-article-q">Every final</h2>
        <div className="match-article-table-wrap">
          <table className="match-article-table">
            <thead><tr><th>Year</th><th>Winner</th><th>Runner-up</th><th>Final</th><th>Teams</th>{showScorer && <th>Top scorer</th>}</tr></thead>
            <tbody>
              {[...h.finished].reverse().map(e => (
                <tr key={e.tournament.id}>
                  <td><Link href={e.href}>{e.year}</Link></td>
                  <td><strong>{e.result.winner}</strong></td>
                  <td>{e.result.runnerUp || ''}</td>
                  <td>{e.result.final && e.result.score ? <><Link href={matchPath(club.slug, e.result.final)}>{e.result.score}</Link>{e.result.pens && <span className="text-muted"> ({e.result.pens} pens)</span>}</> : 'League'}</td>
                  <td>{e.result.teams}</td>
                  {showScorer && <td>{e.result.topScorer ? `${e.result.topScorer.name}, ${e.result.topScorer.goals}` : ''}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 className="match-article-q">Cup records</h2>
        <div className="match-article-facts" style={{ marginTop: 0 }}>
          <dl>{h.records.map(r => <div key={r.label}><dt>{r.label}</dt><dd>{r.value}</dd></div>)}</dl>
        </div>

        <h2 className="match-article-q">Questions</h2>
        <div className="council-faq">
          {h.faqs.map((f, i) => <details key={f.q} open={i === 0}><summary>{f.q}</summary><p>{f.a}</p></details>)}
        </div>
        <p className="text-meta" style={{ margin: '1.25rem 0 0' }}>
          Built from each year&apos;s results on itsfootball.club.{h.finished.some(e => e.tournament.is_junior) ? ' Junior players are shown by first name and initial.' : ''}
        </p>
      </div>
    </ClubSubPage>
  );
}
