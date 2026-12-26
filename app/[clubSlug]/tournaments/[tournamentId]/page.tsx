'use client';

import React, { useState, useEffect, use } from 'react';
import LocalTime from '@/components/LocalTime';
import { PageSkeleton } from '@/components/Skeleton';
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
  MapPin,
  QrCode,
  Tv,
  Radio,
  Maximize2,
} from 'lucide-react';
import { TournamentTabRow, TournamentStatsTab, TournamentNewsTab, type TournamentTab } from '@/components/tournament/TournamentStatsNews';
import { tournamentWriteups, writeupSourceFor } from '@/lib/tournament-writeups';
import { cupBaseName, cupHistoryPath, cupResult, tournamentCupKey } from '@/lib/cup-history';
import SupportedBy from '@/components/SupportedBy';
import { TournamentPresenter, TournamentSponsorStrip, TournamentSponsorList } from '@/components/tournament/TournamentSponsors';
import TournamentShareQrModal from '@/components/tournament/TournamentShareQrModal';
import { titleSponsor } from '@/lib/tournament-sponsors';
import { SITE_URL } from '@/lib/seo';
import { useTournamentSponsors } from '@/lib/use-tournament-sponsors';
import { useTournamentLinks } from '@/lib/tournament-links';
import { TeamDetail } from '@/components/tournament/HostedPublic';
import { tournamentOver } from '@/lib/tournament-overview';
import GettingThere, { useMatchGround } from '@/components/grounds/GettingThere';
import { groundPath } from '@/lib/grounds';
import AgeGroupSlider, { AgeGroupCaption } from '@/components/tournament/AgeGroupSlider';
import { ageGroupFamily, soleCup } from '@/lib/hosted-tournaments';
import { usePublicSquads } from '@/lib/use-tournament-entries';
import { juniorPublicName } from '@/lib/teams';
import { useMyTeam } from '@/lib/use-my-team';
import { GROUP_LETTERS, computeQualificationStatus, formatName, knockoutStarted, parseTournamentDate } from '@/lib/tournament-engine';
import TournamentMatchdayNotice from '@/components/tournament/TournamentMatchdayNotice';
import TournamentSyncIndicator from '@/components/tournament/TournamentSyncIndicator';
import TournamentPhotosTab from '@/components/tournament/TournamentPhotosTab';
import { clubTimeZone } from '@/lib/dates';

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
    gallery,
    isHydrated,
    syncStatus,
  } = useClub();

  const club = selectClubBySlug(resolvedParams.clubSlug) || clubs[0];
  const tournament = tournaments.find(t => t.id === resolvedParams.tournamentId) ||
    (club ? findByParam(tournaments.filter(t => t.club_id === club.id), resolvedParams.tournamentId) : undefined);

  const [activeTab, setActiveTab] = useState<TournamentTab>('overview');
  // Group + knockout cups: the Table tab holds both the groups and the knockout bracket
  const [tableView, setTableView] = useState<'groups' | 'knockout' | null>(null);
  // Live "As It Stands" vs completed-only table toggle (only shown while group/league games are live)
  const [liveStandings, setLiveStandings] = useState(true);
  // ?team=<id> opens one team's page (the link in its entry email and the share card)
  const [teamId, setTeamId] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const id = q.get('team');
    if (id) { setTeamId(id); setActiveTab('teams'); }
    // ?tab=news|stats|photos: deep links into tabs
    else if (q.get('tab') === 'news' || q.get('tab') === 'stats' || q.get('tab') === 'photos') setActiveTab(q.get('tab') as TournamentTab);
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
  // The ground guide linked in Cup details: the venue in the hero links to it
  const ground = useMatchGround(tournament?.ground_id ? { club_id: tournament.club_id, ground_id: tournament.ground_id, is_club_home: false, venue: tournament.venue } : undefined);


  if (!tournament) {
    // Opened in-app or before the club's data is in: wait for the load before calling the cup missing
    if (!isHydrated || syncStatus.phase === 'loading') return <PageSkeleton label="Loading the tournament" />;
    return (
      <div style={{ minHeight: '100vh', background: 'rgb(var(--dk-9-13-22))', color: 'var(--text-primary)' }}>
        <div style={{ padding: '6rem 1.5rem', textAlign: 'center' }}>
          <h2>Tournament Not Found</h2>
          <p className="text-secondary">The requested tournament does not exist or has concluded.</p>
          <Link href={`/${club?.slug || resolvedParams.clubSlug}/tournaments`} className="btn btn-primary" style={{ marginTop: '1rem', display: 'inline-block' }}>
            Back to Tournaments
          </Link>
        </div>
      </div>
    );
  }

  const participants = tournamentParticipants.filter(p => p.tournament_id === tournament.id);
  const tourneyMatches = matches.filter(m => m.tournament_id === tournament.id);
  // Half-time is still on: the LIVE badge shouldn't vanish for the break
  const liveMatches = tourneyMatches.filter(m => m.status === 'live' || m.status === 'halftime');
  const liveCount = liveMatches.length;
  const liveGroupMatches = liveMatches.filter(m => !m.tournament_stage || m.tournament_stage === 'group');
  const liveTeams = new Set(liveGroupMatches.flatMap(m => [m.home_team_name, m.away_team_name]));
  const tourneyPhotos = gallery.filter(
    g => g.club_id === club.id && g.media_type === 'image' && (g.tournament_id === tournament.id || (tournament.event_id && g.event_id === tournament.event_id))
  );
  // Two or more age groups: the slider docks on the hero edge (one age group: no switch at all)
  const ageGroups = ageGroupFamily(tournaments, tournament).length > 1;
  const anyPlayed = tourneyMatches.some(m => m.status === 'completed' || m.status === 'live' || m.status === 'halftime');
  // The Table tab opens on the knockout bracket once the host has started the knockout games
  const table = tableView ?? (knockoutStarted(tournament, tourneyMatches) ? 'knockout' : 'groups');
  // Old ?tab=bracket links: on a group + knockout cup the bracket lives inside the Table tab
  const tab: TournamentTab = activeTab === 'bracket' && tournament.format !== 'knockout' ? 'standings' : activeTab;
  const showName = (n: string) => (tournament.is_junior ? juniorPublicName(n) : n);
  // Not an event that only stands for this cup: its page comes straight back here
  const linkedEvent = tournament.event_id ? events.find(e => e.id === tournament.event_id && !soleCup(e, tournaments, matches)) : undefined;
  const openTeamRow = teamId ? participants.find(p => p.id === teamId) : undefined;
  const writeups = tournamentWriteups(club.slug, tournament, writeupSourceFor({
    clubSlug: club.slug, tournament, matches, matchEvents, participants, getTournamentStandings, sponsors: tournamentSponsors, clubName: club.name, zone: clubTimeZone(club),
  }));

  // Every year of this cup (same name without the year), once one of them is finished
  const cupKey = tournamentCupKey(tournament);
  const cupHistory = tournaments.some(t => t.club_id === club.id && tournamentCupKey(t) === cupKey
    && cupResult(t, matches, [], () => getTournamentStandings(t.id), 0))
    ? { href: cupHistoryPath(club.slug, tournament), label: `See every ${cupBaseName(tournament.name)} winner` } : null;

  const formatLabel = formatName(tournament.format);
  const showPoster = !!tournament.banner_url && !posterFailed;

  return (
    <div style={{ minHeight: '100vh', background: 'rgb(var(--dk-9-13-22))', color: 'var(--text-primary)' }}>

      {/* Tournament Header */}
      {/* The poster is shown whole below, never behind the text: a flyer's own words showed through and read as garbled */}
      <section
        className={`tp-hero-compact${ageGroups ? ' has-agseam' : ''}`}
        style={{
          background: 'radial-gradient(120% 55% at 50% 0%, rgba(var(--club-primary-rgb), 0.4) 0%, rgba(var(--club-primary-rgb), 0) 70%), rgb(var(--dk-9-13-22))',
          borderBottom: '1px solid rgba(var(--tint-rgb), 0.08)',
          position: 'relative',
        }}
      >
        <div className="tp-hero-inner">
          <div className="tp-hero-toprow">
            <Link href={`/${club.slug}/tournaments`} className="tp-hero-back">
              <ArrowLeft size={16} aria-hidden="true" />
              <span>All tournaments</span>
            </Link>
            <div className="tp-hero-actions">
              <Link href={`/${club.slug}/tournaments/${tournament.id}/board`} className="tp-hero-ibtn" aria-label="TV board" title="TV board for the clubhouse screen">
                <Tv size={18} aria-hidden="true" />
              </Link>
              <button type="button" className="tp-hero-ibtn" onClick={() => setQrOpen(true)} aria-label="Share and QR code" title="Share and QR code">
                <QrCode size={18} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* The cup's own poster leads, shown whole; the details sit on a sheet over its foot (beside it on desktop) */}
          <div className={`tp-hero-stage${showPoster ? ' has-poster' : ''}`}>
            {showPoster && (
              <a className="tp-hero-poster" href={tournament.banner_url} target="_blank" rel="noopener noreferrer">
                <img src={tournament.banner_url} alt={`${tournament.name} poster`} onError={() => setPosterFailed(true)} />
                <span className="tp-hero-zoom"><Maximize2 size={13} aria-hidden="true" />Full poster</span>
              </a>
            )}
            <div className="tp-hero-sheet">
              {/* The main sponsor, as on the poster: "<sponsor> presents" above the tournament name */}
              <TournamentPresenter sponsors={tournamentSponsors} />
              <div className="tp-hero-title-row">
                <h1>{tournament.name}</h1>
                {liveCount > 0 && (
                  <button type="button" onClick={() => showTab('overview')} aria-label={`${liveCount} live, see what's on now`} className="tp-hero-live">
                    <Radio size={13} aria-hidden="true" />
                    {liveCount} live
                  </button>
                )}
              </div>
              <p className="tp-hero-sub">
                <b>{formatLabel}</b>, season {tournament.season}{participants.length > 1 ? `, ${participants.length} teams` : ''}
                {linkedEvent && <>. <Link href={eventPath(club.slug, linkedEvent)}>Part of {linkedEvent.title}</Link></>}
              </p>

              <div className="tp-hero-facts">
                <div className="tp-hero-fact">
                  <span className="tp-hero-fact-icon" aria-hidden="true">{tournamentOver(tournament, tourneyMatches) ? <Trophy size={18} /> : <Calendar size={18} />}</span>
                  {/* Once the final is played the hero says so, instead of still showing the kick-off time */}
                  {tournamentOver(tournament, tourneyMatches) ? (
                    <div><b>Finished</b>{parseTournamentDate(tournament.start_date) && <span><LocalTime value={parseTournamentDate(tournament.start_date)!} format="date" options={{ day: 'numeric', month: 'long', year: 'numeric' }} /></span>}</div>
                  ) : parseTournamentDate(tournament.start_date) ? (
                    <div>
                      <b><LocalTime value={parseTournamentDate(tournament.start_date)!} format="date" options={{ weekday: 'long', day: 'numeric', month: 'long' }} /></b>
                      <span>First game <LocalTime value={parseTournamentDate(tournament.start_date)!} format="time" options={{ hour: 'numeric', minute: '2-digit' }} /></span>
                    </div>
                  ) : <div><b>Date to be confirmed</b></div>}
                </div>
                {tournament.venue && (
                  <div className="tp-hero-fact">
                    <span className="tp-hero-fact-icon" aria-hidden="true"><MapPin size={18} /></span>
                    <div>
                      <b>{ground ? <Link href={groundPath(ground)} className="ground-link">{tournament.venue}</Link> : tournament.venue}</b>
                      {ground && <span>{ground.suburb} {ground.state}</span>}
                    </div>
                    <a className="tp-hero-dir" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(tournament.venue)}`} target="_blank" rel="noopener noreferrer"
                      aria-label={`Directions to ${tournament.venue}`}>Directions</a>
                  </div>
                )}
              </div>

              <div className="tp-hero-cta">
                <button type="button" className="btn btn-primary" onClick={() => showTab('fixtures')}>See the games</button>
                <button type="button" className="btn btn-secondary" onClick={() => setQrOpen(true)}>
                  <QrCode size={16} aria-hidden="true" />
                  Share
                </button>
              </div>
              <TournamentSponsorStrip sponsors={tournamentSponsors} />
            </div>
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
        <TournamentMatchdayNotice tournament={tournament} />
        {ageGroups && (
          <div className="tp-agcap">
            <AgeGroupCaption tournaments={tournaments} tournament={tournament} matches={matches} participants={tournamentParticipants} />
          </div>
        )}
        {/* Stats, News and Photos only once they have something in them */}
        <TournamentTabRow active={tab} onChange={setActiveTab} tabs={[
          { key: 'overview', label: 'Overview' },
          { key: 'teams', label: 'Teams', count: participants.length },
          { key: 'fixtures', label: 'Games', count: tourneyMatches.length },
          tournament.format === 'knockout' ? { key: 'bracket' as const, label: 'Bracket' } : { key: 'standings' as const, label: 'Table' },
          ...(anyPlayed ? [{ key: 'stats' as const, label: 'Stats' }] : []),
          ...(writeups.length ? [{ key: 'news' as const, label: 'News', count: writeups.length }] : []),
          ...(tourneyPhotos.length ? [{ key: 'photos' as const, label: 'Photos', count: tourneyPhotos.length }] : []),
        ]} />

        {tab === 'overview' && (
          <TournamentOverview tournament={tournament} matches={tourneyMatches} events={matchEvents} participants={participants}
            members={members.filter(m => m.club_id === club.id)} clubSlug={club.slug} host={club} writeups={writeups}
            standings={g => getTournamentStandings(tournament.id, g)} showName={showName} onTeam={showTeamGames} onTab={showTab}
            ageGroups={ageGroups ? ageGroupFamily(tournaments, tournament).map(t => ({ tournament: t, href: tournamentPath(club.slug, t) })) : []} />
        )}
        {/* The ground guide the host linked in Cup details: directions, parking, council wet weather */}
        {tab === 'overview' && !tournamentOver(tournament, tourneyMatches) && tournament.ground_id && (
          <div style={{ marginTop: '1.5rem' }}>
            <GettingThere match={{ club_id: club.id, ground_id: tournament.ground_id, is_club_home: false, venue: tournament.venue }} />
          </div>
        )}

        {/* Tab 1: Bracket */}
        {tab === 'bracket' && (
          <div>
            {(anyPlayed || liveCount > 0) && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '0.75rem' }}>
                <TournamentSyncIndicator hasLive={liveCount > 0} />
              </div>
            )}
            <TournamentBracketView matches={tourneyMatches} isAdmin={false} highlightTeam={myTeam} />
          </div>
        )}

        {/* Tab 2: Standings */}
        {tab === 'standings' && (tournament.format === 'group_knockout' || liveGroupMatches.length > 0 || anyPlayed) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', marginBottom: '1rem' }}>
            {tournament.format === 'group_knockout' ? (
              <div className="ht-seg tp-switch" role="group" aria-label="Show" style={{ margin: 0 }}>
                <button type="button" aria-pressed={table === 'groups'} onClick={() => setTableView('groups')}>Groups</button>
                <button type="button" aria-pressed={table === 'knockout'} onClick={() => setTableView('knockout')}>Knockout</button>
              </div>
            ) : <div />}

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.6rem', marginLeft: 'auto' }}>
              {!(tournament.format === 'group_knockout' && table === 'knockout') && liveGroupMatches.length > 0 && (
                <div
                  className="ht-seg"
                  role="group"
                  aria-label="Table calculation"
                  style={{ display: 'inline-grid', width: 'auto', minWidth: '188px' }}
                >
                  <button type="button" aria-pressed={liveStandings} onClick={() => setLiveStandings(true)} style={{ minHeight: 34, padding: '0.3rem 0.7rem', fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                    Live table
                  </button>
                  <button type="button" aria-pressed={!liveStandings} onClick={() => setLiveStandings(false)} style={{ minHeight: 34, padding: '0.3rem 0.7rem', fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                    Official
                  </button>
                </div>
              )}
              {(anyPlayed || liveCount > 0) && <TournamentSyncIndicator hasLive={liveCount > 0} />}
            </div>
          </div>
        )}
        {tab === 'standings' && tournament.format === 'group_knockout' && table === 'knockout' && (
          <TournamentBracketView matches={tourneyMatches} isAdmin={false} highlightTeam={myTeam} />
        )}
        {tab === 'standings' && !(tournament.format === 'group_knockout' && table === 'knockout') && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
            {tournament.format === 'group_knockout' ? (
              GROUP_LETTERS.slice(0, tournament.group_count ?? 1).map(groupLetter => {
                const advancing = tournament.teams_advancing_per_group ?? 2;
                const groupStandings = getTournamentStandings(tournament.id, groupLetter, liveStandings);
                const qual = computeQualificationStatus(groupStandings, tourneyMatches, advancing, {
                  group: groupLetter,
                  pointsWin: tournament.points_win ?? 3,
                  includeLive: liveStandings,
                });
                return (
                  <div key={groupLetter}>
                    <TournamentStandingsTable tieBreakers={tournament.tie_breakers ?? null}
                      standings={groupStandings}
                      groupTitle={tournament.group_count === 1 ? 'Group Stage Standings' : `Group ${groupLetter} Standings`}
                      advancingCount={advancing}
                      onTeamClick={showTeamGames}
                      highlight={myTeam}
                      qualification={qual}
                      liveTeams={liveTeams}
                      isLiveTable={liveStandings && liveGroupMatches.length > 0}
                    />
                  </div>
                );
              })
            ) : (
              <TournamentStandingsTable tieBreakers={tournament.tie_breakers ?? null}
                standings={getTournamentStandings(tournament.id, undefined, liveStandings)}
                groupTitle={`${tournament.name} Standings`}
                advancingCount={0}
                onTeamClick={showTeamGames}
                highlight={myTeam}
                liveTeams={liveTeams}
                isLiveTable={liveStandings && liveGroupMatches.length > 0}
              />
            )}
          </div>
        )}

        {/* Tab 3: Fixtures */}
        {tab === 'fixtures' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {tourneyMatches.length > 0 && (
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <TournamentSyncIndicator hasLive={liveCount > 0} />
              </div>
            )}
            <TournamentMatchesList
              matches={tourneyMatches}
              clubSlug={club.slug}
              isAdmin={false}
              participants={participants}
              tournamentId={tournament.id}
            />
          </div>
        )}

        {tab === 'stats' && (
          <TournamentStatsTab matches={tourneyMatches} events={matchEvents} participants={participants} clubSlug={club.slug} showName={showName} onTeam={showTeamGames} />
        )}

        {tab === 'news' && <TournamentNewsTab writeups={writeups} history={cupHistory} />}

        {tab === 'photos' && <TournamentPhotosTab photos={tourneyPhotos} isJunior={tournament.is_junior} />}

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
