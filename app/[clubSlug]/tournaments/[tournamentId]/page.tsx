'use client';

import React, { useState, useEffect, use } from 'react';
import LocalTime from '@/components/LocalTime';
import Link from 'next/link';
import { useClub } from '@/lib/club-context';
import { eventPath, findByParam, tournamentPath } from '@/lib/slugs';
import TournamentBracketView from '@/components/tournament/TournamentBracketView';
import TournamentStandingsTable from '@/components/tournament/TournamentStandingsTable';
import TournamentMatchesList from '@/components/tournament/TournamentMatchesList';
import TournamentOverview from '@/components/tournament/TournamentOverview';
import TournamentTeamsTab from '@/components/tournament/TournamentTeamsTab';
import {
  Trophy,
  ArrowLeft,
  Calendar,
  Layers,
  MapPin,
  Clock,
  Sparkles,
  QrCode,
  Tv,
  Radio,
} from 'lucide-react';
import { TournamentTabRow, TournamentStatsTab, TournamentNewsTab, type TournamentTab } from '@/components/tournament/TournamentStatsNews';
import { tournamentWriteups, writeupSourceFor } from '@/lib/tournament-writeups';
import SupportedBy from '@/components/SupportedBy';
import { TournamentPresenter, TournamentSponsorStrip, TournamentSponsorList } from '@/components/tournament/TournamentSponsors';
import TournamentShareQrModal from '@/components/tournament/TournamentShareQrModal';
import { titleSponsor } from '@/lib/tournament-sponsors';
import { SITE_URL } from '@/lib/seo';
import { useTournamentSponsors } from '@/lib/use-tournament-sponsors';
import { useTournamentLinks } from '@/lib/tournament-links';
import { TeamDetail } from '@/components/tournament/HostedPublic';
import { tournamentOver } from '@/lib/tournament-overview';
import AgeGroupSlider, { AgeGroupCaption } from '@/components/tournament/AgeGroupSlider';
import { ageGroupFamily } from '@/lib/hosted-tournaments';
import { usePublicSquads } from '@/lib/use-tournament-entries';
import { juniorPublicName } from '@/lib/teams';
import { useMyTeam } from '@/lib/use-my-team';
import { GROUP_LETTERS, formatName, knockoutStarted, parseTournamentDate } from '@/lib/tournament-engine';

export default function PublicTournamentDetailPage({
  params,
}: {
  params: Promise<{ clubSlug: string; tournamentId: string }>;
}) {
  const resolvedParams = use(params);
  const {
    clubs,
    selectClubBySlug,
    tournaments,
    tournamentParticipants,
    matches,
    members,
    getTournamentStandings,
    matchEvents,
    events,
  } = useClub();

  const club = selectClubBySlug(resolvedParams.clubSlug) || clubs[0];
  const tournament = tournaments.find(t => t.id === resolvedParams.tournamentId) ||
    (club ? findByParam(tournaments.filter(t => t.club_id === club.id), resolvedParams.tournamentId) : undefined);

  const [activeTab, setActiveTab] = useState<TournamentTab>('overview');
  // Group + knockout cups: the Table tab holds both the groups and the knockout bracket
  const [tableView, setTableView] = useState<'groups' | 'knockout' | null>(null);
  // ?team=<id> opens one team's page (the link in its entry email and the share card)
  const [teamId, setTeamId] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const id = q.get('team');
    if (id) { setTeamId(id); setActiveTab('teams'); }
    // ?tab=news: the way back from a write-up
    else if (q.get('tab') === 'news' || q.get('tab') === 'stats') setActiveTab(q.get('tab') as TournamentTab);
    else if (q.get('tab') === 'bracket') { setActiveTab('bracket'); setTableView('knockout'); }
  }, []);
  const showTab = (t: TournamentTab) => {
    setActiveTab(t);
    requestAnimationFrame(() => document.getElementById('tournament-tabs')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const openTeam = (id: string | null) => {
    setTeamId(id);
    const u = new URL(window.location.href);
    if (id) u.searchParams.set('team', id); else u.searchParams.delete('team');
    window.history.replaceState(null, '', u);
  };
  // A team tapped in the live table: its page on the Teams tab, with its games and results
  const showTeamGames = (id: string) => {
    openTeam(id);
    setActiveTab('teams');
    requestAnimationFrame(() => document.getElementById('tournament-tabs')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const squads = usePublicSquads(tournament?.id, !!tournament);
  const { sponsors: tournamentSponsors } = useTournamentSponsors(tournament?.id);
  // Teams that are clubs on itsfootball.club and accepted: their page links to the club's own site
  const { linkOf } = useTournamentLinks(tournament?.id);
  // The visitor's followed team (picked on Overview or Games): its row is marked in the tables
  const [myTeam] = useMyTeam(tournament?.id, tournamentParticipants.filter(p => p.tournament_id === tournament?.id).map(p => p.name));


  if (!tournament) {
    return (
      <div style={{ minHeight: '100vh', background: 'rgb(var(--dk-9-13-22))', color: 'var(--text-primary)' }}>
        <div style={{ padding: '6rem 1.5rem', textAlign: 'center' }}>
          <h2>Tournament Not Found</h2>
          <p className="text-secondary">The requested tournament does not exist or has concluded.</p>
          <Link href={`/${club.slug}/tournaments`} className="btn btn-primary" style={{ marginTop: '1rem', display: 'inline-block' }}>
            Back to Tournaments
          </Link>
        </div>
      </div>
    );
  }

  const participants = tournamentParticipants.filter(p => p.tournament_id === tournament.id);
  const tourneyMatches = matches.filter(m => m.tournament_id === tournament.id);
  // Half-time is still on: the LIVE badge shouldn't vanish for the break
  const liveCount = tourneyMatches.filter(m => m.status === 'live' || m.status === 'halftime').length;
  // Two or more age groups: the slider docks on the hero edge (one age group: no switch at all)
  const ageGroups = ageGroupFamily(tournaments, tournament).length > 1;
  const anyPlayed = tourneyMatches.some(m => m.status === 'completed' || m.status === 'live' || m.status === 'halftime');
  // The Table tab opens on the knockout bracket once the host has started the knockout games
  const table = tableView ?? (knockoutStarted(tournament, tourneyMatches) ? 'knockout' : 'groups');
  // Old ?tab=bracket links: on a group + knockout cup the bracket lives inside the Table tab
  const tab: TournamentTab = activeTab === 'bracket' && tournament.format !== 'knockout' ? 'standings' : activeTab;
  const showName = (n: string) => (tournament.is_junior ? juniorPublicName(n) : n);
  const linkedEvent = tournament.event_id ? events.find(e => e.id === tournament.event_id) : undefined;
  const openTeamRow = teamId ? participants.find(p => p.id === teamId) : undefined;
  const writeups = tournamentWriteups(club.slug, tournament, writeupSourceFor({
    clubSlug: club.slug, tournament, matches, matchEvents, participants, getTournamentStandings, sponsors: tournamentSponsors,
  }));

  const formatLabel = formatName(tournament.format);
  const showPoster = !!tournament.banner_url && !posterFailed;

  return (
    <div style={{ minHeight: '100vh', background: 'rgb(var(--dk-9-13-22))', color: 'var(--text-primary)' }}>

      {/* Tournament Header */}
      {/* The poster is shown whole below, never behind the text: a flyer's own words showed through and read as garbled */}
      <section
        className={`tp-hero-compact${ageGroups ? ' has-agseam' : ''}`}
        style={{
          background: 'linear-gradient(180deg, rgba(var(--club-primary-rgb), 0.12) 0%, rgba(var(--dk-9-13-22), 0.95) 100%)',
          borderBottom: '1px solid rgba(var(--tint-rgb), 0.08)',
          position: 'relative',
        }}
      >
        <div className="tp-hero-inner">
          <div className="tp-hero-toprow">
            <Link
              href={`/${club.slug}/tournaments`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                color: 'var(--text-secondary)',
                fontSize: '0.82rem',
                textDecoration: 'none',
              }}
            >
              <ArrowLeft size={14} />
              <span>All tournaments</span>
            </Link>

            <div className="tp-hero-actions">
              <Link
                href={`/${club.slug}/tournaments/${tournament.id}/board`}
                className="btn btn-sm btn-secondary tp-hero-action"
                title="Open Clubhouse TV Display Board"
              >
                <Tv size={14} aria-hidden="true" />
                <span className="tp-hero-action-long">TV board</span>
                <span className="tp-hero-action-short">TV</span>
              </Link>
              <button
                type="button"
                className="btn btn-sm btn-secondary tp-hero-action"
                onClick={() => setQrOpen(true)}
              >
                <QrCode size={14} aria-hidden="true" />
                <span className="tp-hero-action-long">Share and QR code</span>
                <span className="tp-hero-action-short">Share</span>
              </button>
            </div>
          </div>

          {/* The main sponsor, as on the poster: "<sponsor> presents" above the tournament name */}
          <TournamentPresenter sponsors={tournamentSponsors} />

          <div className={`tp-hero-main${showPoster ? ' has-poster' : ''}`}>
          <div className="tp-hero-row">
            <div className="tp-hero-badge" aria-hidden="true">
              <Trophy size={26} />
            </div>

            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="tp-hero-title-row">
                <h1>{tournament.name}</h1>
                {liveCount > 0 && (
                  <button type="button" onClick={() => showTab('overview')} aria-label={`${liveCount} live, see what's on now`} className="tp-hero-live">
                    <Radio size={13} aria-hidden="true" />
                    {liveCount} live
                  </button>
                )}
              </div>

              <div className="tp-hero-meta">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: 'var(--club-ink)', fontWeight: 700 }}>
                  <Layers size={13} />
                  <span>{formatLabel}</span>
                </span>
                <span className="row row-tight">
                  <Calendar size={13} />
                  <span>Season {tournament.season}</span>
                </span>
                {linkedEvent && (
                  <Link href={eventPath(club.slug, linkedEvent)} className="row row-tight" style={{ color: 'var(--club-ink)', fontWeight: 700 }}>
                    <Sparkles size={13} />
                    <span>Part of {linkedEvent.title}</span>
                  </Link>
                )}
              </div>
              <TournamentSponsorStrip sponsors={tournamentSponsors} />
            </div>
          </div>
          {/* When and where on their own line, under the name and sponsors */}
          <div className="tp-hero-meta tp-hero-where">
              {/* Once the final is played the hero says so, instead of still showing the kick-off time */}
              {tournamentOver(tournament, tourneyMatches) ? (
                <span className="row row-tight tp-hero-over">
                  <Trophy size={13} aria-hidden="true" />
                  <span>Finished{parseTournamentDate(tournament.start_date) ? <>, <LocalTime value={parseTournamentDate(tournament.start_date)!} format="date" options={{ day: 'numeric', month: 'short', year: 'numeric' }} /></> : ''}</span>
                </span>
              ) : <span className="row row-tight">
                <Clock size={13} />
                <span>{parseTournamentDate(tournament.start_date) ? <LocalTime value={parseTournamentDate(tournament.start_date)!} format="both" options={{ dateStyle: 'medium', timeStyle: 'short' }} /> : 'Date TBC'}</span>
              </span>}
              {tournament.venue && (
                <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(tournament.venue)}`} target="_blank" rel="noopener noreferrer"
                  className="row row-tight tp-hero-venue" title={`Directions to ${tournament.venue}`}>
                  <MapPin size={13} aria-hidden="true" />
                  <span>{tournament.venue}</span>
                  <span className="tp-hero-dir">Directions</span>
                </a>
              )}
          </div>
          {showPoster && (
            <a className="tp-hero-poster" href={tournament.banner_url} target="_blank" rel="noopener noreferrer" title="Open the poster">
              <img src={tournament.banner_url} alt={`${tournament.name} poster`} onError={() => setPosterFailed(true)} />
            </a>
          )}
          </div>
        </div>
        {/* Several age groups: the switch sits on the hero's bottom edge, the first choice before the tabs */}
        {ageGroups && (
          <div className="tp-agseam">
            <AgeGroupSlider tournaments={tournaments} tournament={tournament} matches={matches} participants={tournamentParticipants}
              href={t => tournamentPath(club.slug, t)} caption={false} />
          </div>
        )}
      </section>

      {/* Main Tabs and Content */}
      <main style={{ maxWidth: '1300px', margin: '0 auto', padding: '1.35rem 1.25rem 4rem 1.25rem' }}>
        {ageGroups && (
          <div className="tp-agcap">
            <AgeGroupCaption tournaments={tournaments} tournament={tournament} matches={matches} participants={tournamentParticipants} />
          </div>
        )}
        {/* Stats and News only once they have something in them */}
        <TournamentTabRow active={tab} onChange={setActiveTab} tabs={[
          { key: 'overview', label: 'Overview' },
          { key: 'teams', label: 'Teams', count: participants.length },
          { key: 'fixtures', label: 'Games', count: tourneyMatches.length },
          tournament.format === 'knockout' ? { key: 'bracket' as const, label: 'Bracket' } : { key: 'standings' as const, label: 'Table' },
          ...(anyPlayed ? [{ key: 'stats' as const, label: 'Stats' }] : []),
          ...(writeups.length ? [{ key: 'news' as const, label: 'News', count: writeups.length }] : []),
        ]} />

        {tab === 'overview' && (
          <TournamentOverview tournament={tournament} matches={tourneyMatches} events={matchEvents} participants={participants}
            members={members.filter(m => m.club_id === club.id)} clubSlug={club.slug} host={club} writeups={writeups}
            standings={g => getTournamentStandings(tournament.id, g)} showName={showName} onTeam={showTeamGames} onTab={showTab}
            ageGroups={ageGroups ? ageGroupFamily(tournaments, tournament).map(t => ({ tournament: t, href: tournamentPath(club.slug, t) })) : []} />
        )}

        {/* Tab 1: Bracket */}
        {tab === 'bracket' && (
          <div>
            <TournamentBracketView matches={tourneyMatches} isAdmin={false} />
          </div>
        )}

        {/* Tab 2: Standings */}
        {tab === 'standings' && tournament.format === 'group_knockout' && (
          <div className="ht-seg tp-switch" role="group" aria-label="Show">
            <button type="button" aria-pressed={table === 'groups'} onClick={() => setTableView('groups')}>Groups</button>
            <button type="button" aria-pressed={table === 'knockout'} onClick={() => setTableView('knockout')}>Knockout</button>
          </div>
        )}
        {tab === 'standings' && tournament.format === 'group_knockout' && table === 'knockout' && (
          <TournamentBracketView matches={tourneyMatches} isAdmin={false} />
        )}
        {tab === 'standings' && !(tournament.format === 'group_knockout' && table === 'knockout') && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
            {tournament.format === 'group_knockout' ? (
              GROUP_LETTERS.slice(0, tournament.group_count ?? 1).map(groupLetter => {
                const groupStandings = getTournamentStandings(tournament.id, groupLetter);
                return (
                  <div key={groupLetter}>
                    <TournamentStandingsTable tieBreakers={tournament.tie_breakers ?? null}
                      standings={groupStandings}
                      groupTitle={tournament.group_count === 1 ? 'Group Stage Standings' : `Group ${groupLetter} Standings`}
                      advancingCount={tournament.teams_advancing_per_group ?? 2}
                      onTeamClick={showTeamGames}
                      highlight={myTeam}
                    />
                  </div>
                );
              })
            ) : (
              <TournamentStandingsTable tieBreakers={tournament.tie_breakers ?? null}
                standings={getTournamentStandings(tournament.id)}
                groupTitle={`${tournament.name} Standings`}
                advancingCount={0}
                onTeamClick={showTeamGames}
                highlight={myTeam}
              />
            )}
          </div>
        )}

        {/* Tab 3: Fixtures */}
        {tab === 'fixtures' && (
          <TournamentMatchesList
            matches={tourneyMatches}
            clubSlug={club.slug}
            isAdmin={false}
            participants={participants}
            tournamentId={tournament.id}
          />
        )}

        {tab === 'stats' && (
          <TournamentStatsTab matches={tourneyMatches} events={matchEvents} participants={participants} clubSlug={club.slug} showName={showName} onTeam={showTeamGames} />
        )}

        {tab === 'news' && <TournamentNewsTab writeups={writeups} />}

        {tab === 'teams' && openTeamRow && (
          <TeamDetail team={openTeamRow} tournament={tournament} matches={tourneyMatches} events={matchEvents}
            squad={squads} participants={participants} clubSlug={club.slug} host={club} showName={showName} onClose={() => openTeam(null)}
            clubPage={(l => (l?.status === 'accepted' && l.linked ? { name: l.linked.name, href: `/${l.linked.slug}` } : undefined))(linkOf(openTeamRow.id))} />
        )}

        {/* Tab 4: Teams */}
        {tab === 'teams' && !openTeamRow && (
          <TournamentTeamsTab tournament={tournament} participants={participants} matches={tourneyMatches} events={matchEvents}
            standings={g => getTournamentStandings(tournament.id, g)}
            onOpen={showTeamGames} />
        )}
        {/* The tournament's own sponsors; without any, the event's or club's top sponsors as before */}
        <div style={{ marginTop: '2.5rem' }}>
          {tournamentSponsors.some(s => s.is_active)
            ? <TournamentSponsorList sponsors={tournamentSponsors} />
            : <SupportedBy clubId={club.id} eventId={tournament.event_id || undefined} />}
        </div>
      </main>

      {qrOpen && (
        <TournamentShareQrModal
          tournamentName={tournament.name}
          clubName={club.name}
          venue={tournament.venue}
          url={`${typeof window !== 'undefined' ? window.location.origin : SITE_URL}${tournamentPath(club.slug, tournament)}`}
          mainSponsor={titleSponsor(tournamentSponsors)}
          onClose={() => setQrOpen(false)}
        />
      )}
    </div>
  );
}
