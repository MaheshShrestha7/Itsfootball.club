'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useClub } from '@/lib/club-context';
import type { Match, TournamentParticipant } from '@/lib/supabase/types';
import TournamentBracketView from '@/components/tournament/TournamentBracketView';
import TournamentStandingsTable from '@/components/tournament/TournamentStandingsTable';
import TournamentMatchesList from '@/components/tournament/TournamentMatchesList';
import TournamentScoreModal from '@/components/tournament/TournamentScoreModal';
import RunSheet from '@/components/tournament/RunSheet';
import TournamentFormModal from '@/components/tournament/TournamentFormModal';
import PlayerOfTournament from '@/components/tournament/PlayerOfTournament';
import AwardsCard from '@/components/tournament/AwardsCard';
import { Trophy, ArrowLeft, Calendar, Layers, MapPin, Shuffle, RefreshCw, Plus, Undo2, Users, ExternalLink, Clock, Pencil, AlertCircle, CheckCircle2, NotebookPen, ShieldCheck, Lock, Play, Handshake, MoreHorizontal, Award, Pin, Radio, Tv, Image as ImageIcon, Camera, ClipboardPaste, Table2, SkipForward } from 'lucide-react';
import { DEFAULT_CREST } from '@/lib/crest';
import { GROUP_LETTERS, parseTournamentDate, knockoutLockReason, knockoutStarted, tournamentMatchLabel, isGameDay, formatName, groupGamesLeft, START_KNOCKOUT_CONFIRM } from '@/lib/tournament-engine';
import { useGroupStageFinishedPrompt } from '@/components/tournament/useGroupStageFinishedPrompt';
import { confirmAction } from '@/components/ConfirmDialog';
import { MakeDrawDialog, LateTeamDialog } from '@/components/tournament/DrawDialogs';
import { TypeInDrawDialog } from '@/components/tournament/TypeInDraw';
import { EditAllGames } from '@/components/tournament/EditAllGames';
import { drawChecks, scorerPool } from '@/lib/tournament-draw';
import { DATE_LOCALE } from '@/lib/dates';
import { isEventClub, tournamentPagePath } from '@/lib/public-tournaments';
import { useTournamentEntries } from '@/lib/use-tournament-entries';
import { juniorPublicName } from '@/lib/teams';
import { useMatchReviewsReady } from '@/lib/use-match-reviews';
import { useHostedTournamentsReady, useKnockoutStartReady, useTournamentPrizesReady } from '@/lib/use-event-fixtures-ready';
import { ageGroupFamily, ageGroupLabel } from '@/lib/hosted-tournaments';
import GuestTeamsPanel from '@/components/tournament/GuestTeamsPanel';
import AgeGroupSlider from '@/components/tournament/AgeGroupSlider';
import PitchScorersModal from '@/components/tournament/PitchScorersModal';
import TournamentGraphicModal from '@/components/tournament/TournamentGraphicModal';
import { TournamentSponsorsAdmin } from '@/components/tournament/TournamentSponsors';
import { useTournamentSponsors } from '@/lib/use-tournament-sponsors';
import FairPlayTable from '@/components/tournament/FairPlayTable';
import { TournamentMatchdayAdminBar, TournamentPhotosAdmin } from '@/components/tournament/TournamentAdminExtras';
import { topScorers } from '@/lib/tournament-stats';
import { getDefaultHeroPinnedItems } from '@/lib/hero-slider-utils';
import { SITE_URL, tournamentPath } from '@/lib/slugs';
import '@/components/tournament/hosted.css';

// Inline and on the app's own tokens, not the admin's classes: this screen also shows on
// /tournaments/{slug}/manage, outside the admin shell (inside it, the shell re-points these tokens)
const panel: React.CSSProperties = { background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '10px' };
const actionBtn: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: '0.35rem' };
const pill = (tone: string): React.CSSProperties => ({
  display: 'inline-flex', alignItems: 'center', padding: '0 0.5rem', borderRadius: 999, fontSize: '0.75rem', fontWeight: 600, lineHeight: '20px',
  whiteSpace: 'nowrap', background: `color-mix(in oklab, ${tone} 15%, transparent)`, color: tone,
});

/** A tournament's admin screen: on a club's admin pages, and on /tournaments/{slug}/manage for public tournaments */
const TAB_IDS = ['bracket', 'standings', 'fixtures', 'teams', 'fairplay', 'sponsors', 'photos'] as const;
type TabId = typeof TAB_IDS[number];

export default function TournamentAdminScreen({ clubSlug, tournamentId }: { clubSlug: string; tournamentId: string }) {
  const {
    clubs,
    selectClubBySlug,
    updateClubBranding,
    tournaments,
    tournamentParticipants,
    matches,
    news,
    events,
    gallery,
    updateMatch,
    addMatch,
    addMatchEvent,
    internalTeams,
    updateTournamentParticipant,
    generateTournamentTiesheet,
    updateTournamentMatchScore,
    getTournamentStandings,
    addTournamentParticipant,
    repairTournaments,
    members,
    updateTournament,
    matchEvents,
  } = useClub();
  const reviewsReady = useMatchReviewsReady();
  const hosted = useHostedTournamentsReady();
  const koStartReady = useKnockoutStartReady();
  const prizesReady = useTournamentPrizesReady();
  // The tournament's own sponsors: the tab shows once migration 20261196 has run
  const sponsorApi = useTournamentSponsors(tournamentId);
  const [addAgeGroup, setAddAgeGroup] = useState(false);
  // Player of the Tournament opened early from the More menu, before the final is played
  const [awardEarly, setAwardEarly] = useState(false);
  const moreRef = useRef<HTMLDetailsElement>(null);
  const fromMenu = (fn: () => void) => () => { if (moreRef.current) moreRef.current.open = false; fn(); };

  const club = selectClubBySlug(clubSlug) || clubs[0];
  const tournament = tournaments.find(t => t.id === tournamentId);
  const initialMatches = matches.filter(m => m.tournament_id === tournamentId);
  const [openedAt] = useState(() => Date.now());
  const initialHasLive = initialMatches.some(m => m.status === 'live' || m.status === 'halftime');
  // Game day counts even while the cup is still marked Draft: the draw is made and the first game is today or past
  const initialIsOngoing = initialHasLive || tournament?.status === 'ongoing' || (tournament?.status !== 'completed' && isGameDay(initialMatches, openedAt));
  const initialIsCompleted = tournament?.status === 'completed';

  // Smart default tab (#2): Run Sheet on matchday, Bracket/Standings when finished, Teams before kick-off
  const tabParam = useSearchParams().get('tab');
  const [activeTab, setActiveTab] = useState<TabId>(() => {
    const explicit = TAB_IDS.find(t => t === tabParam);
    if (explicit) return explicit;
    if (initialIsOngoing && initialMatches.length > 0) return 'fixtures';
    if (initialIsCompleted) return tournament?.format === 'league' ? 'standings' : 'bracket';
    return 'teams';
  });
  const [selectedMatch, setSelectedMatch] = useState<Match | null>(null);
  const [gamesView, setGamesView] = useState<'cards' | 'sheet' | 'edit'>(() => (!tabParam && initialIsOngoing && initialMatches.length > 0 ? 'sheet' : 'cards'));
  // Type in the draw: the organiser's own games and times
  const [typeInOpen, setTypeInOpen] = useState(false);
  const [scorersOpen, setScorersOpen] = useState(false);
  const [graphicOpen, setGraphicOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [feedbackTone, setFeedbackTone] = useState<'success' | 'error'>('success');
  const [addTeamModalOpen, setAddTeamModalOpen] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamCode, setNewTeamCode] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  // Cup details: the name, venue, cover and organiser every age group shares
  const [cupOpen, setCupOpen] = useState(false);
  const [drawOpen, setDrawOpen] = useState(false);
  // A team added after the draw, being put into a group with no results
  const [lateTeam, setLateTeam] = useState<TournamentParticipant | null>(null);
  // Live strip: after a quick goal, "Who scored?" for that game (the side that scored)
  const [asking, setAsking] = useState<Record<string, 'home' | 'away'>>({});
  const showFeedback = (tone: 'success' | 'error', message: string) => {
    setFeedbackTone(tone);
    setFeedback(message);
    setTimeout(() => setFeedback(null), 5000);
  };
  useEffect(() => repairTournaments(club.id), [repairTournaments, club.id]);
  const startKnockout = (t: { id: string }) => {
    updateTournament(t.id, { knockout_started_at: new Date().toISOString() });
    showFeedback('success', 'Group tables are final. The qualified teams are in the knockout games, which can now be played and scored.');
  };
  // Last group game at full time: ask straight away instead of waiting for the host to find the button
  useGroupStageFinishedPrompt(tournament, matches, koStartReady, startKnockout);
  // Guest clubs' entered players, offered for Player of the Tournament (hidden players left out)
  const { squads: guestSquads, entries: guestEntries, bills: guestBills, loaded: entriesLoaded } = useTournamentEntries(tournamentId, hosted && !isEventClub(club));
  const guestPlayers = guestSquads.filter(p => !p.hide_public).flatMap(p => {
    const team = tournamentParticipants.find(t => t.id === p.participant_id);
    return team ? [{ team: team.name, name: tournament?.is_junior || p.is_junior ? juniorPublicName(p.name) : p.name }] : [];
  });

  if (!tournament) {
    return (
      <div style={{ padding: '4rem', textAlign: 'center', color: 'var(--text-primary)' }}>
        <h2>Tournament not found</h2>
        <p className="text-secondary">The requested tournament does not exist or has been deleted.</p>
        <Link href={`/${club.slug}/admin/tournaments`} className="btn btn-primary" style={{ marginTop: '1rem', display: 'inline-block' }}>
          Back to tournaments
        </Link>
      </div>
    );
  }

  // A public tournament (/tournaments/{slug}/manage) has no club site: its links go to the tournament page
  const isEvent = isEventClub(club);
  const publicHref = isEvent ? tournamentPagePath(club.slug) : tournamentPath(club.slug, tournament);

  const participants = tournamentParticipants.filter(p => p.tournament_id === tournament.id);
  const tourneyMatches = matches.filter(m => m.tournament_id === tournament.id);
  // The team's short name on the quick goal buttons: a first word gives "+1 The" or "+1 FC"

  // Games under way or finished: once there are any, the draw buttons move into a menu
  const playedCount = tourneyMatches.filter(m => m.status !== 'upcoming').length;
  const drawn = tourneyMatches.length > 0;

  // Make (or redo) the draw: the dialog shows what isn't ready yet and asks before deleting results
  const openDraw = () => {
    if (participants.length < 2) return showFeedback('error', 'Add at least 2 teams before making the draw.');
    setDrawOpen(true);
  };
  const makeDraw = (keepGroups: boolean) => {
    const generated = generateTournamentTiesheet(tournament.id, { keepGroups });
    showFeedback('success', `Draw made: ${generated.length} game${generated.length === 1 ? '' : 's'}. They're on the Games tab and the public page.`);
  };
  // Who can be named as a scorer, by team: guest clubs' entered players, the host's team roster
  const scorers = scorerPool({
    participants, squads: guestSquads, rosters: internalTeams,
    members: members.filter(m => m.club_id === club.id), junior: !!tournament.is_junior,
  });
  const stopAsking = (id: string) => setAsking(prev => { const next = { ...prev }; delete next[id]; return next; });
  const pens = (m: Match) => [m.home_penalty_score ?? undefined, m.away_penalty_score ?? undefined] as const;
  // +1 saves the score straight away; then, when the team has players entered, ask who scored
  const quickGoal = (m: Match, side: 'home' | 'away') => {
    const h = (m.home_score ?? 0) + (side === 'home' ? 1 : 0), a = (m.away_score ?? 0) + (side === 'away' ? 1 : 0);
    updateTournamentMatchScore(m.id, h, a, ...pens(m), 'live');
    const team = side === 'home' ? m.home_team_name : m.away_team_name;
    if (scorers[team]?.length) setAsking(prev => ({ ...prev, [m.id]: side }));
    else showFeedback('success', `Goal ${team} (${h}–${a})`);
  };
  const nameGoal = (m: Match, side: 'home' | 'away', name: string, ownGoal: boolean) => {
    const other = side === 'home' ? 'away' : 'home';
    addMatchEvent({
      match_id: m.id, club_id: m.club_id || club.id, minute: m.current_minute || 1,
      event_type: ownGoal ? 'own_goal' : 'goal', team_side: ownGoal ? other : side, player_name: name,
    });
    // The goal is already in the score: addMatchEvent counts it again, so the score is put back as it is
    updateTournamentMatchScore(m.id, m.home_score ?? 0, m.away_score ?? 0, ...pens(m), 'live');
    stopAsking(m.id);
    showFeedback('success', `${ownGoal ? 'Own goal' : `Goal: ${name}`} (${m.home_score ?? 0}–${m.away_score ?? 0})`);
  };
  const undoGoal = (m: Match, side: 'home' | 'away') => {
    updateTournamentMatchScore(m.id, Math.max(0, (m.home_score ?? 0) - (side === 'home' ? 1 : 0)), Math.max(0, (m.away_score ?? 0) - (side === 'away' ? 1 : 0)), ...pens(m), 'live');
    stopAsking(m.id);
    showFeedback('success', 'Goal taken off.');
  };
  // A late team joins a group with no results: its own games are added, later games that day move back
  const addLateTeam = (team: TournamentParticipant, group: string, plan: { added: Match[]; moved: { id: string; match_time: string }[] }) => {
    if (group) updateTournamentParticipant(team.id, { group });
    for (const game of plan.added) addMatch(game); // addMatch gives each its own id
    for (const m of plan.moved) updateMatch(m.id, { match_time: m.match_time });
    showFeedback('success', `${team.name} is in ${group ? `Group ${group}` : 'the league'} with ${plan.added.length} new game${plan.added.length === 1 ? '' : 's'}.`);
  };

  const handleAddGuestTeam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTeamName.trim()) return;
    if (participants.some(p => p.name.toLowerCase() === newTeamName.trim().toLowerCase())) {
      setFeedbackTone('error');
      setFeedback(`"${newTeamName.trim()}" is already in this tournament. Team names must be unique.`);
      setTimeout(() => setFeedback(null), 3500);
      return;
    }

    const created = addTournamentParticipant({
      tournament_id: tournament.id,
      team_type: 'external',
      name: newTeamName.trim(),
      short_name: newTeamCode.trim() || newTeamName.slice(0, 3).toUpperCase(),
      logo_url: DEFAULT_CREST,
      color: 'var(--c-blue)',
    });

    setNewTeamName('');
    setNewTeamCode('');
    setAddTeamModalOpen(false);
    showFeedback('success', `Added "${newTeamName.trim()}".`);
    // After the draw: straight on to putting them in a group
    if (tourneyMatches.length > 0) {
      if (tournament.format === 'knockout') showFeedback('success', `Added "${newTeamName.trim()}". Redo the draw (in More) to put them in.`);
      else setLateTeam(created);
    }
  };

  const formatLabel = formatName(tournament.format);

  const STATUS: Record<string, { label: string; tone: string }> = {
    draft: { label: 'Draft', tone: 'var(--text-secondary)' },
    ongoing: { label: 'In progress', tone: 'var(--c-amber)' },
    completed: { label: 'Completed', tone: 'var(--c-green)' },
  };
  // A draft with its draw made isn't a draft any more to the host: say so until the first result moves it to In progress
  const status = tournament.status === 'draft' && tourneyMatches.length ? { label: 'Draw made', tone: 'var(--text-secondary)' }
    : STATUS[tournament.status] || { label: tournament.status, tone: 'var(--text-secondary)' };
  const liveCount = tourneyMatches.filter(m => m.status === 'live' || m.status === 'halftime').length;
  const photoCount = gallery.filter(
    g => g.club_id === club.id && g.media_type === 'image' && (g.tournament_id === tournament.id || (tournament.event_id && g.event_id === tournament.event_id))
  ).length;
  const tabs = ([
    // Same names and order as the public tabs: Teams, Games, Table, Bracket
    { id: 'teams', label: `Teams (${participants.length})`, Icon: Users, show: true },
    { id: 'fixtures', label: `Games (${tourneyMatches.length})`, Icon: Calendar, show: true },
    { id: 'standings', label: 'Table', Icon: Layers, show: tournament.format !== 'knockout' },
    { id: 'bracket', label: 'Bracket', Icon: Trophy, show: tournament.format !== 'league' },
    { id: 'sponsors', label: `Sponsors (${sponsorApi.sponsors.length})`, Icon: Handshake, show: sponsorApi.ready && !isEvent },
    { id: 'photos', label: `Photos (${photoCount})`, Icon: Camera, show: !isEvent },
    { id: 'fairplay', label: 'Fair play', Icon: ShieldCheck, show: hosted },
  ] as const).filter(t => t.show);
  // Age groups of a hosted tournament (one tournament each); not on free public tournaments
  const family = hosted && !isEvent ? ageGroupFamily(tournaments, tournament) : [];
  // Several age groups: the cup's own line and the slider come first, then one box for the age group picked
  const multi = family.length > 1;
  const agLabel = ageGroupLabel(tournament);

  // Group stage + knockout: the knockout games wait for every group game, then for the host's confirm
  const groupsLeft = groupGamesLeft(tournament.id, tourneyMatches);
  // Before the first game the lock note is noise: it reads like something is wrong with a fresh draw
  const koWaiting = tournament.format === 'group_knockout'
    && (tourneyMatches.some(m => m.status !== 'upcoming') || isGameDay(tourneyMatches, openedAt))
    && tourneyMatches.some(m => m.tournament_stage && m.tournament_stage !== 'group')
    && tourneyMatches.some(m => (m.tournament_stage || 'group') === 'group')
    && !knockoutStarted(tournament, tourneyMatches);
  // Player of the Tournament waits for the final (or, with no knockout, the last game)
  const finalGame = tourneyMatches.find(m => m.tournament_stage === 'final');
  const cupOver = finalGame ? finalGame.status === 'completed' : tourneyMatches.length > 0 && tourneyMatches.every(m => m.status === 'completed' || m.status === 'cancelled');
  const awarded = !!tournament.player_of_tournament_name;
  const showAward = !isEvent && (awarded || cupOver || awardEarly);
  const canAwardEarly = !isEvent && !awarded && !cupOver;
  const top = showAward && !awarded ? topScorers(tourneyMatches, matchEvents)[0] : undefined;
  const awardHint = top ? `Top scorer: ${top.name} (${top.team}), ${top.goals} goal${top.goals === 1 ? '' : 's'}.` : undefined;
  const handleStartKnockout = async () => {
    if (await confirmAction(START_KNOCKOUT_CONFIRM)) startKnockout(tournament);
  };
  // Group games not started yet: "Skip the rest" saves them all as no result
  const unplayedGroupGames = tourneyMatches.filter(m => (m.tournament_stage || 'group') === 'group' && m.status === 'upcoming');
  const handleSkipRest = async () => {
    const n = unplayedGroupGames.length;
    const ok = await confirmAction({
      title: `Skip ${n} group ${n === 1 ? 'game' : 'games'}?`,
      message: `${n === 1 ? 'It is' : 'They are'} saved as No result: left out of the tables, with no points or goals. Games being played now are not touched. You can still pick the knockout teams yourself in Edit all, and type a real score into any of these games later.`,
      confirmLabel: `Skip ${n} ${n === 1 ? 'game' : 'games'}`,
      cancelLabel: 'Not yet',
    });
    if (!ok) return;
    for (const m of unplayedGroupGames) updateTournamentMatchScore(m.id, 0, 0, undefined, undefined, 'no_result');
    showFeedback('success', `${n} group ${n === 1 ? 'game' : 'games'} saved as no result.`);
  };

  return (
    <div style={{ maxWidth: '1400px', margin: '0 auto', paddingBottom: '3rem' }}>
      <Link
        href={isEvent ? publicHref : `/${club.slug}/admin/tournaments`}
        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', minHeight: 36, marginBottom: '0.5rem', color: 'var(--text-secondary)', fontSize: '0.875rem', textDecoration: 'none' }}
      >
        <ArrowLeft size={16} aria-hidden="true" />
        <span>{isEvent ? 'Back to the tournament page' : 'Back to tournaments'}</span>
      </Link>

      {multi && (
        <div className="ht-cupline">
          <div style={{ minWidth: 0, flex: '1 1 280px' }}>
            <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: 'clamp(1.44rem, 4.5vw, 1.728rem)', lineHeight: 1.15, fontWeight: 600, letterSpacing: '-0.01em', color: 'var(--text-primary)', margin: 0, overflowWrap: 'anywhere' }}>
              {tournament.name}
            </h1>
            <div className="ht-cupline-meta">
              <span className="row row-tight"><Calendar size={14} aria-hidden="true" /><span>Season {tournament.season}</span></span>
              {tournament.venue && <span className="row row-tight"><MapPin size={14} aria-hidden="true" /><span>{tournament.venue}</span></span>}
              <span className="row row-tight"><Users size={14} aria-hidden="true" /><span>Run by {tournament.organiser_name || club.name}</span></span>
            </div>
          </div>
          <button type="button" onClick={() => setCupOpen(true)} className="btn btn-sm btn-secondary" style={actionBtn} title="Name, season, venue, cover and organiser: the same for every age group">
            <Pencil size={14} aria-hidden="true" />
            <span>Edit cup details</span>
          </button>
        </div>
      )}
      {multi && (
        <AgeGroupSlider admin tournaments={tournaments} tournament={tournament} matches={matches} participants={tournamentParticipants}
          href={t => `/${club.slug}/admin/tournaments/${t.id}`} />
      )}

      {feedback && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            background: `color-mix(in oklab, ${feedbackTone === 'error' ? 'var(--c-red)' : 'var(--c-green)'} 14%, transparent)`,
            border: `1px solid color-mix(in oklab, ${feedbackTone === 'error' ? 'var(--c-red)' : 'var(--c-green)'} 45%, transparent)`,
            color: 'var(--text-primary)',
            padding: '0.75rem 1rem',
            borderRadius: '10px',
            marginBottom: '1.25rem',
            fontWeight: 500,
            fontSize: '0.875rem',
          }}
        >
          {feedbackTone === 'error'
            ? <AlertCircle size={16} aria-hidden="true" style={{ flex: 'none', color: 'var(--c-red)' }} />
            : <CheckCircle2 size={16} aria-hidden="true" style={{ flex: 'none', color: 'var(--c-green)' }} />}
          {feedback}
        </div>
      )}

      {/* With several age groups, everything from here to the figures is for the age group picked */}
      <div className={multi ? 'ht-agbox' : undefined}>
      {/* Heading and the screen's own actions, as on every admin screen */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: '1rem', marginBottom: '1.25rem' }}>
        <div style={{ minWidth: 0, flex: '1 1 320px' }}>
          {/* The status wraps under a long cup name instead of squeezing it into a narrow column */}
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.35rem 0.65rem' }}>
            {multi ? (
              <h2 className="ht-agbox-name">{agLabel}</h2>
            ) : (
              <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: 'clamp(1.44rem, 4.5vw, 1.728rem)', lineHeight: 1.15, fontWeight: 600, letterSpacing: '-0.01em', color: 'var(--text-primary)', margin: 0, overflowWrap: 'anywhere' }}>
                {tournament.name}
              </h1>
            )}
            <span style={pill(status.tone)}>{status.label}</span>
          </div>
          {/* Spacing, not "•" separators: when the details wrap, a dot would be left dangling at a line end */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem 1.1rem', marginTop: '0.4rem', color: 'var(--text-secondary)', fontSize: '0.875rem', flexWrap: 'wrap' }}>
            <span className="row row-tight"><Layers size={14} aria-hidden="true" /><span>{formatLabel}</span></span>
            {!multi && <span className="row row-tight"><Calendar size={14} aria-hidden="true" /><span>Season {tournament.season}</span></span>}
            <span className="row row-tight">
              <Clock size={14} aria-hidden="true" />
              <span>{parseTournamentDate(tournament.start_date)?.toLocaleString(DATE_LOCALE, { dateStyle: 'medium', timeStyle: 'short' }) || 'Date to be confirmed'}</span>
            </span>
          </div>
        </div>

        {/* Four buttons at most: before the draw the setup ones, on the day the matchday ones; the rest under More */}
        <div className="ht-head-acts" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', position: 'relative' }}>
          <Link href={publicHref} target="_blank" className="btn btn-sm btn-secondary" style={actionBtn}>
            <span>Public page</span>
            <ExternalLink size={13} aria-hidden="true" />
          </Link>
          {drawn ? (
            <>
              {!isEvent && (
                <button type="button" onClick={() => setScorersOpen(true)} className="btn btn-sm btn-secondary" style={actionBtn} title="Scoring links for referees or pitch marshals">
                  <Radio size={14} aria-hidden="true" />
                  <span>Pitch scorers</span>
                </button>
              )}
              <button type="button" onClick={() => setGraphicOpen(true)} className="btn btn-sm btn-secondary" style={actionBtn} title="Graphics to share on Instagram, WhatsApp and Facebook">
                <ImageIcon size={14} aria-hidden="true" />
                <span>Share graphic</span>
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setEditOpen(true)} className="btn btn-sm btn-secondary" style={actionBtn} title={multi ? `Dates, format, teams, fee and prizes for ${agLabel}` : "Name, dates, venue, cover, format and teams"}>
                <Pencil size={14} aria-hidden="true" />
                <span>{multi ? `Edit ${agLabel}` : 'Edit'}</span>
              </button>
              {/* The draw needs two teams; until then Add a club on the Teams tab is the one main button */}
              {participants.length >= 2 && (
                <button type="button" onClick={openDraw} className="btn btn-sm btn-primary" style={actionBtn}>
                  <Shuffle size={14} aria-hidden="true" />
                  <span>Make the draw</span>
                </button>
              )}
            </>
          )}
          <details className="ht-redo ht-more" ref={moreRef}>
            <summary className="btn btn-sm btn-secondary" style={actionBtn}>
              <MoreHorizontal size={14} aria-hidden="true" />
              <span>More</span>
            </summary>
            <div className="ht-redo-menu">
              {!isEvent && (
                <Link href={`/${club.slug}/tournaments/${tournament.id}/board`} target="_blank" className="ht-more-item" style={{ textDecoration: 'none' }} onClick={fromMenu(() => {})}>
                  <Tv size={14} aria-hidden="true" />
                  <span>TV board<small>For the clubhouse screen</small></span>
                </Link>
              )}
              {drawn && (
                <button type="button" className="ht-more-item" onClick={fromMenu(() => setEditOpen(true))}>
                  <Pencil size={14} aria-hidden="true" />
                  <span>{multi ? <>Edit {agLabel}<small>Dates, format, teams, fee and prizes</small></> : <>Edit tournament<small>Name, dates, venue, format and teams</small></>}</span>
                </button>
              )}
              {!drawn && !isEvent && (
                <button type="button" className="ht-more-item" onClick={fromMenu(() => setScorersOpen(true))}>
                  <Radio size={14} aria-hidden="true" />
                  <span>Pitch scorers<small>Scoring links for referees or pitch marshals</small></span>
                </button>
              )}
              {!drawn && (
                <button type="button" className="ht-more-item" onClick={fromMenu(() => setGraphicOpen(true))}>
                  <ImageIcon size={14} aria-hidden="true" />
                  <span>Share graphic<small>For Instagram, WhatsApp and Facebook</small></span>
                </button>
              )}
              {reviewsReady && !isEvent && tourneyMatches.some(m => m.status === 'completed') && (
                <Link href={`/${club.slug}/admin/match-center/cup-review?tournament=${tournament.id}`} className="ht-more-item" style={{ textDecoration: 'none' }}>
                  <NotebookPen size={14} aria-hidden="true" />
                  <span>Match reviews<small>Every game&apos;s review together, coaches and admins only</small></span>
                </Link>
              )}
                {!isEvent && (() => {
                  const pinnedToClubHero = (club.hero_pinned_items || []).some(
                    p => p.type === 'tournament' && p.target_id === tournament.id
                  );
                  return (
                    <button
                      type="button"
                      className="ht-more-item"
                      onClick={fromMenu(() => {
                        const existing = (club.hero_pinned_items && club.hero_pinned_items.length > 0)
                          ? club.hero_pinned_items
                          : getDefaultHeroPinnedItems(club, matches, news, events);
                        const next = pinnedToClubHero
                          ? existing.filter(p => !(p.type === 'tournament' && p.target_id === tournament.id))
                          : [
                              {
                                id: `pin-tournament-${tournament.id}-${Date.now()}`,
                                type: 'tournament' as const,
                                target_id: tournament.id,
                                title: tournament.name,
                                subtitle: [tournament.venue || club.stadium_name, tournament.season ? `Season ${tournament.season}` : ''].filter(Boolean).join(' · '),
                                badge: `TOURNAMENT${tournament.season ? ` • ${tournament.season}` : ''}`,
                                image_url: tournament.banner_url || '',
                                cta_label: 'Open tournament hub',
                                cta_link: tournamentPath(club.slug, tournament),
                                is_active: true,
                                order: 1,
                              },
                              ...existing,
                            ];
                        const ordered = next.map((item, idx) => ({ ...item, order: idx + 1 }));
                        updateClubBranding(club.id, { hero_pinned_items: ordered });
                        showFeedback(
                          'success',
                          pinnedToClubHero
                            ? `Unpinned "${tournament.name}" from ${club.short_name || club.name}'s home page slider.`
                            : `Pinned "${tournament.name}" to the top of ${club.short_name || club.name}'s home page slider.`
                        );
                      })}
                    >
                      <Pin size={14} aria-hidden="true" />
                      <span>
                        {pinnedToClubHero ? 'Unpin from club home slider' : 'Pin to club home slider'}
                        <small>
                          {pinnedToClubHero
                            ? `Showing in ${club.short_name || club.name}'s hero slider`
                            : `Add as a slide on ${club.short_name || club.name}'s home page`}
                        </small>
                      </span>
                    </button>
                  );
                })()}
                {family.length > 0 && (
                  <button type="button" className="ht-more-item" onClick={fromMenu(() => setAddAgeGroup(true))}>
                    <Plus size={14} aria-hidden="true" />
                    <span>Add an age group<small>Same days, its own teams and draw</small></span>
                  </button>
                )}
                {canAwardEarly && (
                  <button type="button" className="ht-more-item" onClick={fromMenu(() => setAwardEarly(true))}>
                    <Award size={14} aria-hidden="true" />
                    <span>Award Player of the Tournament<small>Usually done after the final</small></span>
                  </button>
                )}
                {participants.length >= 2 && (
                  <button type="button" className="ht-more-item" onClick={fromMenu(() => setTypeInOpen(true))}>
                    <ClipboardPaste size={14} aria-hidden="true" />
                    <span>Type in the draw<small>The organiser&apos;s own games and times, pasted or typed</small></span>
                  </button>
                )}
                {drawn && (
                  <>
                    <hr />
                    <button type="button" className="ht-more-item" data-tone="danger" onClick={fromMenu(openDraw)}>
                      <RefreshCw size={14} aria-hidden="true" />
                      <span>Redo the draw<small>{playedCount > 0 ? `${playedCount} game${playedCount === 1 ? ' has' : 's have'} started or finished. Redoing the draw deletes ${playedCount === 1 ? 'its result' : 'their results'}.` : 'No results yet. Every game is made again.'}</small></span>
                    </button>
                  </>
                )}
              </div>
            </details>
        </div>
      </div>

      {/* The figures: one ruled strip */}
      <dl style={{ ...panel, display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', margin: '0 0 1.25rem', overflow: 'hidden' }}>
        {([
          ['Teams', participants.length, undefined],
          ['Fixtures', tourneyMatches.length, undefined],
          ['Completed', tourneyMatches.filter(m => m.status === 'completed').length, undefined],
          ['Live now', liveCount, liveCount > 0 ? 'var(--c-red)' : undefined],
        ] as const).map(([label, value, tone], i) => (
          <div key={label} style={{ minWidth: 0, padding: '0.75rem 1rem', borderLeft: i ? '1px solid var(--border-subtle)' : undefined }}>
            <dt style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{label}</dt>
            <dd style={{ margin: '0.15rem 0 0', fontFamily: 'var(--font-heading)', fontSize: '1.44rem', fontWeight: 600, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums', color: tone || 'var(--text-primary)' }}>{value}</dd>
          </div>
        ))}
      </dl>
      </div>

      {/* #2: On Pitch Now · 1-Tap Matchday Command Strip */}
      {tourneyMatches.some(m => m.status === 'live' || m.status === 'halftime') && (
        <section className="ht-live-bar" aria-label="On pitch now quick scoring">
          <div className="ht-live-bar-head">
            <span><Radio size={15} aria-hidden="true" />On the pitch now</span>
            <small>A goal here updates the table and the public page straight away</small>
          </div>
          <div className="ht-live-bar-grid">
            {tourneyMatches
              .filter(m => m.status === 'live' || m.status === 'halftime')
              .map(m => (
                <div key={m.id} className={`ht-live-card${asking[m.id] ? ' is-asking' : ''}`}>
                  <div className="ht-live-card-meta">
                    <span>{[m.pitch_label, m.tournament_group || tournamentMatchLabel(m)].filter(Boolean).join(', ')}</span>
                    <span className="ht-live-pill">{m.status === 'halftime' || m.period === 'halftime' ? 'Half time' : 'Live'}</span>
                  </div>
                  <div className="ht-live-card-score">
                    <span className="ht-live-team" title={m.home_team_name}>
                      <img src={m.home_team_logo || DEFAULT_CREST} alt="" width={26} height={26} loading="lazy" /><span>{m.home_team_name}</span>
                    </span>
                    <b>{m.home_score ?? 0}–{m.away_score ?? 0}</b>
                    <span className="ht-live-team is-away" title={m.away_team_name}>
                      <span>{m.away_team_name}</span><img src={m.away_team_logo || DEFAULT_CREST} alt="" width={26} height={26} loading="lazy" />
                    </span>
                  </div>
                  {/* Each +1 sits under its own team, the rest of the game's controls in the middle */}
                  <div className="ht-live-card-btns">
                    <button type="button" className="btn btn-sm btn-primary" aria-label={`Goal for ${m.home_team_name}`} onClick={() => quickGoal(m, 'home')}>
                      +1 goal
                    </button>
                    <button type="button" className="btn btn-sm btn-secondary" onClick={() => setSelectedMatch(m)} title="Half time, full time, penalties or edit the game">
                      More
                    </button>
                    <button type="button" className="btn btn-sm btn-primary" aria-label={`Goal for ${m.away_team_name}`} onClick={() => quickGoal(m, 'away')}>
                      +1 goal
                    </button>
                  </div>
                  {asking[m.id] && (() => {
                    const side = asking[m.id];
                    const team = side === 'home' ? m.home_team_name : m.away_team_name;
                    const other = side === 'home' ? m.away_team_name : m.home_team_name;
                    return (
                      <div className="ht-ws" role="group" aria-label={`Who scored for ${team}?`}>
                        <p className="ht-ws-q">Goal for <b>{team}</b>, {m.home_score ?? 0}–{m.away_score ?? 0}. Who scored?</p>
                        <div className="ht-ws-chips">
                          {(scorers[team] || []).map(p => (
                            <button key={`${p.number}-${p.name}`} type="button" className="ht-ws-chip" onClick={() => nameGoal(m, side, p.name, false)}>
                              {p.number != null && <span className="n">{p.number}</span>}{p.name}
                            </button>
                          ))}
                          <button type="button" className="ht-ws-chip is-og" onClick={() => nameGoal(m, side, '', true)}>Own goal by {other}</button>
                        </div>
                        <div className="ht-ws-foot">
                          <button type="button" className="ht-ws-undo" onClick={() => undoGoal(m, side)}><Undo2 size={14} aria-hidden="true" />Undo goal</button>
                          <button type="button" className="ht-ws-skip" onClick={() => stopAsking(m.id)}>Not sure</button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ))}
          </div>
        </section>
      )}

      {koWaiting && (groupsLeft > 0 ? (
        <p role="status" className="ht-lock ht-ko-start">
          <Lock size={16} aria-hidden="true" />
          <span>Knockout games are locked until every group game is played or skipped. {groupsLeft} group {groupsLeft === 1 ? 'game' : 'games'} still to finish.</span>
          {unplayedGroupGames.length > 0 && (
            <button type="button" className="btn btn-sm btn-secondary" style={actionBtn} onClick={handleSkipRest}>
              <SkipForward size={14} aria-hidden="true" />
              <span>Skip the rest</span>
            </button>
          )}
        </p>
      ) : koStartReady && (
        <div role="status" className="ht-lock ht-ko-start" data-ready="true">
          <CheckCircle2 size={16} aria-hidden="true" />
          <span>All group games are played. Check the results, then start the knockout stage to open the knockout games.</span>
          <button type="button" className="btn btn-sm btn-primary" style={actionBtn} onClick={handleStartKnockout}>
            <Play size={14} aria-hidden="true" />
            <span>Start knockout stage</span>
          </button>
        </div>
      ))}

      {/* Public tournaments show teams only, no player names */}
      {showAward && (
        <PlayerOfTournament
          tournament={tournament}
          members={members.filter(m => m.club_id === club.id)}
          guests={guestPlayers}
          isAdmin
          startEditing={awardEarly && !awarded}
          onCancel={() => setAwardEarly(false)}
          hint={!awarded && cupOver ? awardHint : undefined}
          onSaved={updates => updateTournament(tournament.id, updates)}
        />
      )}
      {!isEvent && cupOver && prizesReady && (
        <AwardsCard tournament={tournament} matches={tourneyMatches} events={matchEvents} participants={participants}
          onSaved={updates => updateTournament(tournament.id, updates)} />
      )}

      {!isEvent && (
        <TournamentMatchdayAdminBar
          tournament={tournament}
          onSave={updates => updateTournament(tournament.id, updates)}
          onFeedback={showFeedback}
        />
      )}

      {/* Tabs: an underlined row that scrolls sideways on a phone */}
      <div role="tablist" aria-label="Tournament" style={{ display: 'flex', gap: '0.25rem', borderBottom: '1px solid var(--border-subtle)', marginBottom: '1.5rem', overflowX: 'auto', scrollbarWidth: 'none' }}>
        {tabs.map(({ id, label, Icon }) => {
          const on = activeTab === id;
          return (
            <button key={id} type="button" role="tab" aria-selected={on} data-view-ok onClick={() => setActiveTab(id)}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '0.5rem', minHeight: 40, padding: '0 0.75rem', marginBottom: -1,
                background: 'none', border: 0, borderBottom: `2px solid ${on ? 'var(--club-primary)' : 'transparent'}`,
                color: on ? 'var(--text-primary)' : 'var(--text-secondary)', fontFamily: 'inherit', fontSize: '0.875rem', fontWeight: on ? 600 : 500,
                whiteSpace: 'nowrap', cursor: 'pointer',
              }}>
              <Icon size={14} aria-hidden="true" style={{ color: on ? 'var(--club-ink)' : 'var(--text-muted)' }} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Bracket */}
      {activeTab === 'bracket' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              Tap a match to enter the full-time score or penalties, or open it in Match Centre.
            </span>
          </div>
          <TournamentBracketView
            matches={tourneyMatches}
            onSelectMatch={m => setSelectedMatch(m)}
            isAdmin={true}
          />
        </div>
      )}

      {/* Tab 2: Standings / Points Table */}
      {activeTab === 'standings' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          {tournament.format === 'group_knockout' ? (
            // Render each group
            GROUP_LETTERS.slice(0, tournament.group_count ?? 1).map(groupLetter => {
              const groupStandings = getTournamentStandings(tournament.id, groupLetter);
              return (
                <div key={groupLetter}>
                  <TournamentStandingsTable tieBreakers={tournament.tie_breakers ?? null}
                    standings={groupStandings}
                    groupTitle={tournament.group_count === 1 ? 'Group stage standings' : `Group ${groupLetter} standings`}
                    advancingCount={tournament.teams_advancing_per_group ?? 2}
                  />
                </div>
              );
            })
          ) : (
            // League standings
            <TournamentStandingsTable tieBreakers={tournament.tie_breakers ?? null}
              standings={getTournamentStandings(tournament.id)}
              groupTitle="Standings"
              advancingCount={0}
            />
          )}
        </div>
      )}

      {/* Tab 3: Fixtures & Results List */}
      {activeTab === 'fixtures' && (
        <>
          {tourneyMatches.length > 0 && (
            <div className="ht-ea-bar">
              <div className="ht-fx-seg ht-rs-view ht-rs-view-3" role="group" aria-label="View">
                <button type="button" aria-pressed={gamesView === 'cards'} onClick={() => setGamesView('cards')}>Cards</button>
                <button type="button" aria-pressed={gamesView === 'sheet'} onClick={() => setGamesView('sheet')}>Run sheet</button>
                <button type="button" aria-pressed={gamesView === 'edit'} onClick={() => setGamesView('edit')}><Table2 size={14} aria-hidden="true" />Edit all</button>
              </div>
              {gamesView === 'edit' && (
                <button type="button" className="btn btn-sm btn-secondary" onClick={() => setTypeInOpen(true)}>
                  <ClipboardPaste size={14} aria-hidden="true" /><span>Type in the draw</span>
                </button>
              )}
            </div>
          )}
          {gamesView === 'edit' && tourneyMatches.length > 0 ? (
            <EditAllGames
              tournament={tournament}
              matches={tourneyMatches}
              participants={participants}
              onSave={changes => {
                changes.forEach(({ id, ...slot }) => updateMatch(id, slot));
                showFeedback('success', `Saved ${changes.length} ${changes.length === 1 ? 'game' : 'games'}. The public page shows the new times.`);
              }}
            />
          ) : gamesView === 'sheet' && tourneyMatches.length > 0 ? (
            <RunSheet
              title={tournament.name}
              matches={tourneyMatches}
              matchMinutes={tournament.match_minutes}
              onSelectMatch={m => setSelectedMatch(m)}
              onSave={changes => {
                changes.forEach(({ id, ...slot }) => updateMatch(id, slot));
                showFeedback('success', `New times saved for ${changes.length} ${changes.length === 1 ? 'game' : 'games'}.`);
              }}
            />
          ) : (
            <TournamentMatchesList
              matches={tourneyMatches}
              clubSlug={club.slug}
              linkToMatch={!isEvent}
              onSelectMatch={m => setSelectedMatch(m)}
              isAdmin={true}
            />
          )}
        </>
      )}

      {/* Tab 4: Teams & Roster */}
      {activeTab === 'teams' && hosted && (
        <GuestTeamsPanel club={club} tournament={tournament} participants={participants} matches={tourneyMatches} isEvent={isEvent} onFeedback={showFeedback} onRedraw={openDraw} onLateTeam={setLateTeam} />
      )}

      {activeTab === 'sponsors' && sponsorApi.ready && <TournamentSponsorsAdmin clubId={club.id} api={sponsorApi} ageGroups={family} currentId={tournament.id} />}
      {activeTab === 'photos' && !isEvent && <TournamentPhotosAdmin clubId={club.id} tournament={tournament} />}

      {activeTab === 'fairplay' && hosted && (
        <FairPlayTable matches={tourneyMatches} events={matchEvents} participants={participants} />
      )}

      {activeTab === 'teams' && !hosted && (
        <div>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem' }}>
            <span style={{ flex: '1 1 260px', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
              Teams in this tournament. Club teams link to club members.
            </span>
            <button type="button" onClick={() => setAddTeamModalOpen(true)} className="btn btn-sm btn-primary" style={actionBtn}>
              <Plus size={14} aria-hidden="true" />
              <span>Add a guest team</span>
            </button>
          </div>

          <ul style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))', gap: '0.75rem', margin: 0, padding: 0, listStyle: 'none' }}>
            {participants.map(part => (
              <li key={part.id} style={{ ...panel, padding: '0.85rem 1rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div
                  style={{
                    flex: 'none',
                    width: '40px',
                    height: '40px',
                    borderRadius: '8px',
                    background: 'color-mix(in oklab, var(--text-primary) 6%, transparent)',
                    boxShadow: `inset 0 0 0 2px ${part.color || 'var(--border-medium)'}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    padding: '4px',
                  }}
                >
                  <img loading="lazy" decoding="async" src={part.logo_url || DEFAULT_CREST} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.9rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {part.name}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.25rem 0.5rem', marginTop: '0.25rem' }}>
                    <span style={pill(part.team_type === 'internal' ? 'var(--c-green)' : 'var(--text-secondary)')}>
                      {part.team_type === 'internal' ? 'Club team' : 'Guest team'}
                    </span>
                    {part.seed && <span className="text-meta">Seed {part.seed}</span>}
                    {part.group && <span className="text-meta">Group {part.group}</span>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {drawOpen && (
        <MakeDrawDialog
          tournament={tournament}
          participants={participants}
          checks={drawChecks({ tournament, participants, entries: guestEntries, squads: guestSquads, bills: guestBills, loaded: hosted && !isEvent && entriesLoaded })}
          games={tourneyMatches.length}
          played={playedCount}
          onClose={() => setDrawOpen(false)}
          onDraw={makeDraw}
          onTeams={() => setActiveTab('teams')}
          onTypeIn={() => setTypeInOpen(true)}
        />
      )}
      {typeInOpen && (
        <TypeInDrawDialog
          tournament={tournament}
          participants={participants}
          games={tourneyMatches.length}
          played={playedCount}
          onClose={() => setTypeInOpen(false)}
          onMake={built => {
            const made = generateTournamentTiesheet(tournament.id, { prebuilt: built });
            setActiveTab('fixtures');
            setGamesView('sheet');
            showFeedback('success', `Made ${made.length} ${made.length === 1 ? 'game' : 'games'} from the organiser's draw. They're on the Games tab and the public page.`);
          }}
        />
      )}
      {lateTeam && (
        <LateTeamDialog
          tournament={tournament}
          team={lateTeam}
          matches={tourneyMatches}
          participants={participants.some(p => p.id === lateTeam.id) ? participants : [...participants, lateTeam]}
          onClose={() => setLateTeam(null)}
          onAdd={(group, plan) => addLateTeam(lateTeam, group, plan)}
        />
      )}

      {/* Quick Score Modal */}
      {selectedMatch && (
        <TournamentScoreModal
          match={selectedMatch}
          clubSlug={club.slug}
          linkToMatch={!isEvent}
          isOpen={!!selectedMatch}
          onClose={() => setSelectedMatch(null)}
          teams={participants}
          lockReason={knockoutLockReason(selectedMatch, tournament, tourneyMatches, koStartReady)}
          onSaveSchedule={(matchId, changes) => updateMatch(matchId, changes)}
          onSaveScore={(matchId, homeScore, awayScore, homePens, awayPens, status, winner) => {
            updateTournamentMatchScore(matchId, homeScore, awayScore, homePens, awayPens, status, winner);
            setFeedbackTone('success');
            setFeedback(status === 'no_result' ? 'Saved as no result. It is left out of the table.' : 'Score saved. The standings and bracket are up to date.');
            setTimeout(() => setFeedback(null), 3500);
          }}
        />
      )}

      {/* Add a guest team */}
      {addTeamModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            background: 'rgba(var(--dk-4-6-9), 0.7)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem',
          }}
          onClick={() => setAddTeamModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="tournament-guest-title"
            style={{
              margin: 'auto',
              background: 'var(--bg-surface-elevated)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '10px',
              width: '100%',
              maxWidth: '420px',
              padding: '1.5rem',
              color: 'var(--text-primary)',
            }}
            onClick={e => e.stopPropagation()}
            onKeyDown={e => { if (e.key === 'Escape') setAddTeamModalOpen(false); }}
          >
            <h2 id="tournament-guest-title" style={{ margin: '0 0 1rem 0', fontSize: '1.2rem', fontWeight: 600 }}>Add a guest team</h2>
            <form onSubmit={handleAddGuestTeam}>
              <div className="form-group">
                <label htmlFor="tournamentid-team-name" className="form-label">Team name *</label>
                <input id="tournamentid-team-name"
                  type="text"
                  className="form-input"
                  required
                  autoFocus
                  placeholder="e.g. Northern United"
                  value={newTeamName}
                  onChange={e => setNewTeamName(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label htmlFor="tournamentid-short-code" className="form-label">Short code</label>
                <input id="tournamentid-short-code"
                  type="text"
                  className="form-input"
                  maxLength={4}
                  placeholder="e.g. NUFC"
                  value={newTeamCode}
                  onChange={e => setNewTeamCode(e.target.value.toUpperCase())}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" onClick={() => setAddTeamModalOpen(false)} className="btn btn-secondary">Cancel</button>
                <button type="submit" className="btn btn-primary">Add team</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editOpen && (
        <TournamentFormModal
          club={club}
          tournament={tournament}
          part={multi ? 'age' : undefined}
          onClose={() => setEditOpen(false)}
          onSaved={msg => {
            setEditOpen(false);
            setFeedbackTone('success');
            setFeedback(msg);
            setTimeout(() => setFeedback(null), 4000);
          }}
        />
      )}
      {cupOpen && (
        <TournamentFormModal
          club={club}
          tournament={tournament}
          part="cup"
          onClose={() => setCupOpen(false)}
          onSaved={msg => { setCupOpen(false); showFeedback('success', msg); }}
        />
      )}
      {addAgeGroup && (
        <TournamentFormModal
          club={club}
          ageGroupOf={tournament}
          onClose={() => setAddAgeGroup(false)}
          onSaved={msg => { setAddAgeGroup(false); showFeedback('success', msg); }}
        />
      )}
      {scorersOpen && (
        <PitchScorersModal
          clubId={club.id}
          clubSlug={club.slug}
          tournamentId={tournament.id}
          tournamentName={tournament.name}
          pitches={Array.from(new Set(tourneyMatches.map(m => m.pitch_label).filter((p): p is string => !!p)))}
          onClose={() => setScorersOpen(false)}
        />
      )}
      {graphicOpen && (
        <TournamentGraphicModal
          open={graphicOpen}
          onClose={() => setGraphicOpen(false)}
          club={club}
          tournament={tournament}
          participants={participants}
          matches={tourneyMatches}
          standings={getTournamentStandings(tournament.id)}
          scorers={topScorers(tourneyMatches, matchEvents)}
          sponsors={sponsorApi.sponsors}
          publicUrl={`${SITE_URL}${publicHref}`}
        />
      )}
    </div>
  );
}
