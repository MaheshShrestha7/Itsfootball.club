'use client';

// The tournament preview page (lib/tournament-preview.ts): shown from the moment the cup has a date and
// 4 teams, and filling in as the draw, kick-off times, ground, entry details and sponsors come in.
// Laid out like the club's match reports, with question headings search engines and AI answers can lift.
import React from 'react';
import Link from 'next/link';
import CoverImage from '@/components/CoverImage';
import LocalTime from '@/components/LocalTime';
import ShareLinkButton from '@/components/ShareLinkButton';
import JsonLd from '@/components/JsonLd';
import { Linked } from '@/components/MatchReport';
import GettingThere, { useMatchGround } from '@/components/grounds/GettingThere';
import { TournamentSponsorList } from '@/components/tournament/TournamentSponsors';
import { plainText } from '@/lib/match-report';
import { groundPath } from '@/lib/grounds';
import { tournamentPath } from '@/lib/slugs';
import { tournamentPreviewSchema } from '@/lib/schema';
import { tournamentPreview } from '@/lib/tournament-preview';
import { cupHistoryPath, cupNameWithYear, cupResult, cupYear, tournamentCupKey } from '@/lib/cup-history';
import { writeupKinds, writeupPath, type WriteupSource } from '@/lib/tournament-writeups';
import type { TournamentSponsor } from '@/lib/tournament-sponsors';
import type { Club, MatchEvent, Match, Tournament, TournamentParticipant, TournamentStanding } from '@/lib/supabase/types';

export default function TournamentPreviewArticle({ club, tournament, src, sponsors, clubTournaments, matches, matchEvents, participants, getTournamentStandings }: {
  club: Pick<Club, 'id' | 'slug' | 'name' | 'logo_url' | 'banner_url'>;
  tournament: Tournament;
  src: WriteupSource;
  sponsors: TournamentSponsor[];
  /** The club's tournaments, for last year's winner */
  clubTournaments: Tournament[];
  matches: Match[];
  matchEvents: MatchEvent[];
  participants: TournamentParticipant[];
  getTournamentStandings: (tournamentId: string, group?: string) => TournamentStanding[];
}) {
  const ground = useMatchGround({ club_id: tournament.club_id, ground_id: tournament.ground_id, is_club_home: false, venue: tournament.venue });
  const cupPath = tournamentPath(club.slug, tournament);
  const path = writeupPath(club.slug, tournament, 'preview');

  // The last finished year of the same cup (same name without the year, same age group)
  const key = tournamentCupKey(tournament);
  const last = clubTournaments
    .filter(t => t.id !== tournament.id && tournamentCupKey(t) === key && (t.start_date || '') < (tournament.start_date || ''))
    .sort((a, b) => (b.start_date || '').localeCompare(a.start_date || ''))
    .map(t => ({ year: cupYear(t), result: cupResult(t, matches, matchEvents, () => getTournamentStandings(t.id), participants.filter(p => p.tournament_id === t.id).length) }))
    .find(x => x.result);
  const historyHref = last ? cupHistoryPath(club.slug, tournament) : null;

  const p = tournamentPreview({
    tournament, hostName: club.name, hostHref: `/${club.slug}`, participants: src.participants, matches: src.matches,
    sponsors: src.sponsors, ground, groundHref: ground ? groundPath(ground) : undefined,
    last: last && { year: last.year, result: last.result! }, historyHref, teamHref: src.teamHref, zone: src.zone,
  });
  if (!p) return null;
  const finished = writeupKinds(src.matches).includes('round-up');
  const schema = tournamentPreviewSchema(club, {
    path, cupPath, cupName: cupNameWithYear(tournament), headline: p.headline, description: p.description,
    sections: p.sections.map(s => ({ q: s.q, a: plainText(s.paragraphs.join(' ')) })),
    startDate: tournament.start_date, endDate: tournament.end_date, image: tournament.banner_url,
    place: tournament.venue, ground, entryFeeCents: tournament.entry_fee_cents, entryDeadline: tournament.entry_deadline,
    teams: src.participants.map(x => x.name),
    sponsors: sponsors.filter(s => s.is_active !== false).map(s => ({ name: s.name, url: s.website_url })),
    published: tournament.created_at, modified: tournament.updated_at,
  });

  return (
    <>
      <JsonLd data={schema} />
      <article aria-label="Preview" className="glass-panel match-article">
        {tournament.banner_url && (
          <CoverImage loading="eager" src={tournament.banner_url} alt={p.headline} crestUrl={club.logo_url || undefined} style={{ width: '100%', aspectRatio: '16 / 9', maxHeight: 380, objectFit: 'cover' }} />
        )}
        <div className="match-article-in">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
            <span className="badge badge-primary">Preview</span>
            <span className="badge badge-primary">{tournament.name}</span>
          </div>
          <h2>{p.headline}</h2>
          <div className="match-article-byline">
            <p className="text-meta" style={{ margin: 0 }}>
              By {club.name}{(tournament.updated_at || tournament.created_at) && <> · Updated <LocalTime value={(tournament.updated_at || tournament.created_at)!} /></>}
            </p>
            <ShareLinkButton url={path} title={p.headline} text={plainText(p.lead)} />
          </div>
          {finished && (
            <p className="match-article-p match-article-note">
              The {tournament.name} has been played. <Link href={writeupPath(club.slug, tournament, 'round-up')}>Read the tournament round-up</Link>.
            </p>
          )}
          <p className="match-article-lead"><Linked text={p.lead} /></p>
          {p.sections.map(s => (
            <React.Fragment key={s.q}>
              <h3 className="match-article-q">{s.q}</h3>
              {s.paragraphs.map((x, i) => <p key={i} className="match-article-p"><Linked text={x} /></p>)}
            </React.Fragment>
          ))}
          <div className="match-article-facts">
            <h3>Cup facts</h3>
            <dl>{p.facts.map(f => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
          </div>
          {p.firstGames.length > 0 && (
            <>
              <h3 className="match-article-q">First games</h3>
              <div className="match-article-table-wrap">
                <table className="match-article-table">
                  <thead><tr><th>Time</th>{p.firstGames.some(g => g.pitch) && <th>Pitch</th>}<th>Game</th>{p.firstGames.some(g => g.group) && <th>Group</th>}</tr></thead>
                  <tbody>
                    {p.firstGames.map((g, i) => (
                      <tr key={i}>
                        <td>{g.time}</td>
                        {p.firstGames.some(x => x.pitch) && <td>{g.pitch}</td>}
                        <td><Link href={src.teamHref(g.home)}>{g.home}</Link> vs <Link href={src.teamHref(g.away)}>{g.away}</Link></td>
                        {p.firstGames.some(x => x.group) && <td className="text-muted">{g.group}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {p.coming.length > 0 && (
            <>
              <h3 className="match-article-q">Coming to this page</h3>
              <ul className="match-article-steps">
                {p.coming.map(c => (
                  <li key={c.label} className={c.done ? undefined : 'is-todo'}>
                    <span className="match-article-dot" aria-hidden="true">{c.done ? '✓' : ''}</span>
                    <span>{c.label}<span className="sr-only">{c.done ? ': done' : ': not yet'}</span></span>
                    <small>{c.note}</small>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="match-article-more"><a href={cupPath}>See the full draw and every game</a></p>
          <p className="text-meta" style={{ margin: '0.85rem 0 0' }}>Written from the cup details, draw and fixtures the host club entered. It updates as they change.</p>
        </div>
      </article>
      <GettingThere match={{ club_id: tournament.club_id, ground_id: tournament.ground_id, is_club_home: false, venue: tournament.venue }} />
      <TournamentSponsorList sponsors={sponsors} />
    </>
  );
}
