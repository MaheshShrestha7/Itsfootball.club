'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useClub } from '@/lib/club-context';
import { Match } from '@/lib/supabase/types';
import TournamentBracketView from '@/components/tournament/TournamentBracketView';
import TournamentStandingsTable from '@/components/tournament/TournamentStandingsTable';
import TournamentMatchesList from '@/components/tournament/TournamentMatchesList';
import TournamentScoreModal from '@/components/tournament/TournamentScoreModal';
import RunSheet from '@/components/tournament/RunSheet';
import TournamentFormModal from '@/components/tournament/TournamentFormModal';
import PlayerOfTournament from '@/components/tournament/PlayerOfTournament';
import { Trophy, ArrowLeft, Calendar, Layers, Shuffle, RefreshCw, Plus, Users, ExternalLink, Clock, Pencil, AlertCircle, CheckCircle2, NotebookPen, ShieldCheck, Lock, Play, Handshake, MoreHorizontal, Award, Pin, Radio, Tv, Image as ImageIcon } from 'lucide-react';
import { DEFAULT_CREST } from '@/lib/crest';
import { GROUP_LETTERS, parseTournamentDate, knockoutLockReason, knockoutStarted, groupGamesLeft, START_KNOCKOUT_CONFIRM } from '@/lib/tournament-engine';
import { useGroupStageFinishedPrompt } from '@/components/tournament/useGroupStageFinishedPrompt';
import { confirmAction } from '@/components/ConfirmDialog';
import { DATE_LOCALE } from '@/lib/dates';
import { isEventClub, tournamentPagePath } from '@/lib/public-tournaments';
import { useTournamentEntries } from '@/lib/use-tournament-entries';
import { juniorPublicName } from '@/lib/teams';
import { useMatchReviewsReady } from '@/lib/use-match-reviews';
import { useHostedTournamentsReady, useKnockoutStartReady } from '@/lib/use-event-fixtures-ready';
import { ageGroupFamily, ageGroupLabel } from '@/lib/hosted-tournaments';
import GuestTeamsPanel from '@/components/tournament/GuestTeamsPanel';
import PitchScorersModal from '@/components/tournament/PitchScorersModal';
import TournamentGraphicModal from '@/components/tournament/TournamentGraphicModal';
import { TournamentSponsorsAdmin } from '@/components/tournament/TournamentSponsors';
import { useTournamentSponsors } from '@/lib/use-tournament-sponsors';
import FairPlayTable from '@/components/tournament/FairPlayTable';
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
const TAB_IDS = ['bracket', 'standings', 'fixtures', 'teams', 'fairplay', 'sponsors'] as const;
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
    updateMatch,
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
  const initialHasLive = initialMatches.some(m => m.status === 'live' || m.status === 'halftime');
  const initialIsOngoing = initialHasLive || tournament?.status === 'ongoing';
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
  const [runSheet, setRunSheet] = useState(() => !tabParam && initialIsOngoing && initialMatches.length > 0);
  const [scorersOpen, setScorersOpen] = useState(false);
  const [graphicOpen, setGraphicOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [feedbackTone, setFeedbackTone] = useState<'success' | 'error'>('success');
  const [addTeamModalOpen, setAddTeamModalOpen] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamCode, setNewTeamCode] = useState('');
  const [editOpen, setEditOpen] = useState(false);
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
  const { squads: guestSquads } = useTournamentEntries(tournamentId, hosted && !isEventClub(club));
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
  const shortOf = (name: string) => participants.find(p => p.name === name)?.short_name || name;

  // Games under way or finished: once there are any, the draw buttons move into a menu
  const playedCount = tourneyMatches.filter(m => m.status !== 'upcoming').length;

  const handleGenerateTiesheet = async (shuffle = false, keepGroups = false) => {
    if (participants.length < 2) {
      setFeedbackTone('error');
      setFeedback('Add at least 2 teams before generating a tiesheet.');
      setTimeout(() => setFeedback(null), 3500);
      return;
    }
    if (tourneyMatches.length > 0) {
      const message = playedCount > 0
        ? `All ${tourneyMatches.length} games are made again and the ${playedCount} result${playedCount === 1 ? '' : 's'} already in (scores, scorers and cards) are deleted. This can't be undone.`
        : `The ${tourneyMatches.length} games are made again. No results are in yet.`;
      if (!(await confirmAction({ title: playedCount > 0 ? `Delete ${playedCount} result${playedCount === 1 ? '' : 's'} and redo the draw?` : 'Redo the draw?', message, confirmLabel: playedCount > 0 ? 'Delete results and redo' : 'Redo the draw', danger: true }))) {
        return;
      }
    }
    const generated = generateTournamentTiesheet(tournament.id, { shuffle, keepGroups });
    setFeedbackTone('success');
    setFeedback(`Tiesheet generated: ${generated.length} tournament fixtures.`);
    setTimeout(() => setFeedback(null), 3500);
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

    addTournamentParticipant({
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
    setFeedbackTone('success');
    setFeedback(`Added "${newTeamName.trim()}". Generate the tiesheet again to include them.`);
    setTimeout(() => setFeedback(null), 4000);
  };

  const formatLabel =
    tournament.format === 'knockout'
      ? 'Single-elimination knockout'
      : tournament.format === 'league'
      ? 'Round-robin league'
      : 'Group stage and knockout';

  const STATUS: Record<string, { label: string; tone: string }> = {
    draft: { label: 'Draft', tone: 'var(--text-secondary)' },
    ongoing: { label: 'In progress', tone: 'var(--c-amber)' },
    completed: { label: 'Completed', tone: 'var(--c-green)' },
  };
  const status = STATUS[tournament.status] || { label: tournament.status, tone: 'var(--text-secondary)' };
  const liveCount = tourneyMatches.filter(m => m.status === 'live' || m.status === 'halftime').length;
  const tabs = ([
    { id: 'teams', label: `Teams (${participants.length})`, Icon: Users, show: true },
    { id: 'bracket', label: 'Knockout bracket', Icon: Trophy, show: tournament.format !== 'league' },
    { id: 'standings', label: 'Standings', Icon: Layers, show: tournament.format !== 'knockout' },
    { id: 'fixtures', label: `Fixtures and results (${tourneyMatches.length})`, Icon: Calendar, show: true },
    { id: 'sponsors', label: `Sponsors (${sponsorApi.sponsors.length})`, Icon: Handshake, show: sponsorApi.ready && !isEvent },
    { id: 'fairplay', label: 'Fair play', Icon: ShieldCheck, show: hosted },
  ] as const).filter(t => t.show);
  // Age groups of a hosted tournament (one tournament each); not on free public tournaments
  const family = hosted && !isEvent ? ageGroupFamily(tournaments, tournament) : [];

  // Group stage + knockout: the knockout games wait for every group game, then for the host's confirm
  const groupsLeft = groupGamesLeft(tournament.id, tourneyMatches);
  const koWaiting = tournament.format === 'group_knockout'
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

  return (
    <div style={{ maxWidth: '1400px', margin: '0 auto', paddingBottom: '3rem' }}>
      <Link
        href={isEvent ? publicHref : `/${club.slug}/admin/tournaments`}
        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', minHeight: 36, marginBottom: '0.5rem', color: 'var(--text-secondary)', fontSize: '0.875rem', textDecoration: 'none' }}
      >
        <ArrowLeft size={16} aria-hidden="true" />
        <span>{isEvent ? 'Back to the tournament page' : 'Back to tournaments'}</span>
      </Link>

      {/* Heading and the screen's own actions, as on every admin screen */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: '1rem', marginBottom: '1.25rem' }}>
        <div style={{ minWidth: 0, flex: '1 1 320px' }}>
          {/* The status wraps under a long cup name instead of squeezing it into a narrow column */}
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.35rem 0.65rem' }}>
            <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: 'clamp(1.44rem, 4.5vw, 1.728rem)', lineHeight: 1.15, fontWeight: 600, letterSpacing: '-0.01em', color: 'var(--text-primary)', margin: 0, overflowWrap: 'anywhere' }}>
              {tournament.name}
            </h1>
            <span style={pill(status.tone)}>{status.label}</span>
          </div>
          {/* Spacing, not "•" separators: when the details wrap, a dot would be left dangling at a line end */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem 1.1rem', marginTop: '0.4rem', color: 'var(--text-secondary)', fontSize: '0.875rem', flexWrap: 'wrap' }}>
            <span className="row row-tight"><Layers size={14} aria-hidden="true" /><span>{formatLabel}</span></span>
            <span className="row row-tight"><Calendar size={14} aria-hidden="true" /><span>Season {tournament.season}</span></span>
            <span className="row row-tight">
              <Clock size={14} aria-hidden="true" />
              <span>{parseTournamentDate(tournament.start_date)?.toLocaleString(DATE_LOCALE, { dateStyle: 'medium', timeStyle: 'short' }) || 'Date to be confirmed'}</span>
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link href={publicHref} target="_blank" className="btn btn-sm btn-secondary" style={actionBtn}>
            <span>{isEvent ? 'Public page' : 'Spectator hub'}</span>
            <ExternalLink size={13} aria-hidden="true" />
          </Link>
          {!isEvent && (
            <Link href={`/${club.slug}/tournaments/${tournament.id}/board`} target="_blank" className="btn btn-sm btn-secondary" style={actionBtn} title="Open Clubhouse TV Display Board">
              <Tv size={14} aria-hidden="true" />
              <span>TV board</span>
            </Link>
          )}
          {!isEvent && (
            <button type="button" onClick={() => setScorersOpen(true)} className="btn btn-sm btn-secondary" style={actionBtn} title="Create matchday scoring links for referees or pitch marshalls">
              <Radio size={14} aria-hidden="true" />
              <span>Pitch scorers</span>
            </button>
          )}
          <button type="button" onClick={() => setGraphicOpen(true)} className="btn btn-sm btn-secondary" style={actionBtn} title="Create shareable broadcast graphics for Instagram, WhatsApp and Facebook">
            <ImageIcon size={14} aria-hidden="true" />
            <span>Share graphic</span>
          </button>
          {reviewsReady && !isEvent && tourneyMatches.some(m => m.status === 'completed') && (
            <Link href={`/${club.slug}/admin/match-center/cup-review?tournament=${tournament.id}`} className="btn btn-sm btn-secondary" style={actionBtn} title="Every game's match review together (coaches and admins only)">
              <NotebookPen size={14} aria-hidden="true" />
              <span>Review</span>
            </Link>
          )}
          <button type="button" onClick={() => setEditOpen(true)} className="btn btn-sm btn-secondary" style={actionBtn} title="Edit name, dates, venue, cover, format and teams">
            <Pencil size={14} aria-hidden="true" />
            <span>Edit</span>
          </button>
          {playedCount === 0 && (
            <>
              <button type="button" onClick={() => handleGenerateTiesheet(true)} className="btn btn-sm btn-secondary" style={actionBtn} title="Randomise the draw and make the fixtures again">
                <Shuffle size={14} aria-hidden="true" />
                <span>Shuffle draw</span>
              </button>
              <button type="button" onClick={() => handleGenerateTiesheet(false)} className="btn btn-sm btn-primary" style={actionBtn}>
                <RefreshCw size={14} aria-hidden="true" />
                <span>Generate tiesheet</span>
              </button>
            </>
          )}
          {/* The rarely used actions, out of the way */}
          {(!isEvent || family.length > 0 || canAwardEarly || playedCount > 0) && (
            <details className="ht-redo ht-more" ref={moreRef}>
              <summary className="btn btn-sm btn-secondary" style={actionBtn}>
                <MoreHorizontal size={14} aria-hidden="true" />
                <span>More</span>
              </summary>
              <div className="ht-redo-menu">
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
                {playedCount > 0 && (
                  <>
                    <hr />
                    <p>Redo the draw: {playedCount} game{playedCount === 1 ? ' has' : 's have'} started or finished, and redoing it deletes {playedCount === 1 ? 'its result' : 'their results'}.</p>
                    <button type="button" onClick={fromMenu(() => handleGenerateTiesheet(false))} className="btn btn-sm btn-danger">Make the fixtures again</button>
                    <button type="button" onClick={fromMenu(() => handleGenerateTiesheet(true))} className="btn btn-sm btn-danger">Shuffle and make them again</button>
                  </>
                )}
              </div>
            </details>
          )}
        </div>
      </div>

      {family.length > 1 && (
        <nav className="ht-ages" aria-label="Age groups">
          {family.map(t => (
            <Link key={t.id} href={`/${club.slug}/admin/tournaments/${t.id}`} className="ht-age" aria-current={t.id === tournament.id ? 'page' : undefined}>
              {ageGroupLabel(t)}
            </Link>
          ))}
        </nav>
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

      {/* #2: On Pitch Now · 1-Tap Matchday Command Strip */}
      {tourneyMatches.some(m => m.status === 'live' || m.status === 'halftime') && (
        <section className="ht-live-bar" aria-label="On pitch now quick scoring">
          <div className="ht-live-bar-head">
            <span><span className="pulse-dot" style={{ width: 7, height: 7, background: 'var(--c-red)', display: 'inline-block' }} /> On pitch now · 1-tap score</span>
            <small>Scores update standings &amp; spectator board straight away</small>
          </div>
          <div className="ht-live-bar-grid">
            {tourneyMatches
              .filter(m => m.status === 'live' || m.status === 'halftime')
              .map(m => (
                <div key={m.id} className="ht-live-card">
                  <div className="ht-live-card-meta">
                    <span>{m.pitch_label || 'Pitch'}{m.tournament_group ? ` · ${m.tournament_group}` : ''}</span>
                    <span className="ht-live-pill">{m.status === 'halftime' ? 'HT' : 'LIVE'}</span>
                  </div>
                  <div className="ht-live-card-score">
                    <span title={m.home_team_name}>{m.home_team_name}</span>
                    <b>{m.home_score ?? 0} – {m.away_score ?? 0}</b>
                    <span title={m.away_team_name} style={{ textAlign: 'right' }}>{m.away_team_name}</span>
                  </div>
                  <div className="ht-live-card-btns">
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      aria-label={`Goal for ${m.home_team_name}`}
                      onClick={() => {
                        updateTournamentMatchScore(m.id, (m.home_score ?? 0) + 1, m.away_score ?? 0, m.home_penalty_score ?? undefined, m.away_penalty_score ?? undefined, 'live');
                        showFeedback('success', `Goal ${m.home_team_name} (${(m.home_score ?? 0) + 1}–${m.away_score ?? 0})`);
                      }}
                    >
                      +1 {shortOf(m.home_team_name)}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      aria-label={`Goal for ${m.away_team_name}`}
                      onClick={() => {
                        updateTournamentMatchScore(m.id, m.home_score ?? 0, (m.away_score ?? 0) + 1, m.home_penalty_score ?? undefined, m.away_penalty_score ?? undefined, 'live');
                        showFeedback('success', `Goal ${m.away_team_name} (${m.home_score ?? 0}–${(m.away_score ?? 0) + 1})`);
                      }}
                    >
                      +1 {shortOf(m.away_team_name)}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={() => setSelectedMatch(m)}
                      title="Penalties, full-time or edit fixture"
                    >
                      FT / More
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </section>
      )}

      {koWaiting && (groupsLeft > 0 ? (
        <p role="status" className="ht-lock ht-ko-start">
          <Lock size={16} aria-hidden="true" />
          <span>Knockout games are locked until every group game is played. {groupsLeft} group {groupsLeft === 1 ? 'game' : 'games'} still to finish.</span>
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

      {/* Tab 1: Bracket / Tiesheet */}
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
            <div className="ht-fx-seg ht-rs-view" role="group" aria-label="View">
              <button type="button" aria-pressed={!runSheet} onClick={() => setRunSheet(false)}>Cards</button>
              <button type="button" aria-pressed={runSheet} onClick={() => setRunSheet(true)}>Run sheet</button>
            </div>
          )}
          {runSheet && tourneyMatches.length > 0 ? (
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
        <GuestTeamsPanel club={club} tournament={tournament} participants={participants} matches={tourneyMatches} isEvent={isEvent} onFeedback={showFeedback} onRedraw={() => handleGenerateTiesheet(false, true)} />
      )}

      {activeTab === 'sponsors' && sponsorApi.ready && <TournamentSponsorsAdmin clubId={club.id} api={sponsorApi} ageGroups={family} currentId={tournament.id} />}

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
          onSaveScore={(matchId, homeScore, awayScore, homePens, awayPens, status) => {
            updateTournamentMatchScore(matchId, homeScore, awayScore, homePens, awayPens, status);
            setFeedbackTone('success');
            setFeedback('Score saved. The standings and bracket are up to date.');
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
          onClose={() => setEditOpen(false)}
          onSaved={msg => {
            setEditOpen(false);
            setFeedbackTone('success');
            setFeedback(msg);
            setTimeout(() => setFeedback(null), 4000);
          }}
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
