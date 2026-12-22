'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useClub } from '@/lib/club-context';
import { useAuth } from '@/lib/auth-context';
import { AvailabilityStatus, isPlayerMember } from '@/lib/supabase/types';
import PlayerAvatar from '@/components/PlayerAvatar';
import { periodLabel } from '@/lib/match-clock';
import { DEFAULT_CREST, crestOnError } from '@/lib/crest';
import {
  Calendar,
  Clock,
  MapPin,
  CheckCircle2,
  AlertCircle,
  XCircle,
  HelpCircle,
  Share2,
  Copy,
  Check,
  MessageSquare,
  Users,
  ChevronRight,
  Sparkles,
  ExternalLink,
  ArrowRight
} from 'lucide-react';
import SafetyCardLink from '@/components/admin/SafetyCardLink';
import { squadForMatch, teamOfMatch } from '@/lib/teams';
import { cupGames, defaultFixture, matchKind, prepFixtures, teamSideIn, tournamentTeamGroups, type MatchKind } from '@/lib/fixtures';
import { clubSidePlayers } from '@/lib/tournament-engine';
import { fixtureLabel } from '@/lib/fixture-label';
import MatchKindSwitch from '@/components/admin/MatchKindSwitch';
import { DATE_LOCALE, formatShortDay } from '@/lib/dates';

// The roster lists who still needs chasing first
const STATUS_ORDER: Record<AvailabilityStatus, number> = { pending: 0, maybe: 1, available: 2, unavailable: 3 };

function AvailabilityHub() {
  const params = useParams();
  const searchParams = useSearchParams();
  const slug = params?.clubSlug as string;
  const token = searchParams?.get('token') || '';

  const {
    selectClubBySlug,
    members,
    matches,
    events,
    availabilities,
    setPlayerAvailability,
    getAvailabilityByToken,
    ensureAvailability,
    syncStatus,
    clubTeams,
    clubTeamMembers,
    tournamentParticipants,
    tournaments,
    internalTeams,
  } = useClub();

  const club = selectClubBySlug(slug);

  // Filter squad players for this club
  const squadPlayers = useMemo(() => {
    if (!club) return [];
    return members.filter(m => m.club_id === club.id && isPlayerMember(m));
  }, [club, members]);

  // Every fixture for this club, soonest first, so the coach can pick which one to RSVP for
  const clubMatches = useMemo(() => {
    if (!club) return [];
    return matches
      .filter(m => m.club_id === club.id)
      .sort((a, b) => new Date(a.match_date).getTime() - new Date(b.match_date).getTime());
  }, [club, matches]);

  // Opens on the club's next fixture (not another club's game in a cup it hosts); recomputed as data arrives
  const defaultMatch = useMemo(
    () => (club ? defaultFixture(clubMatches, tournamentParticipants, club.name, { skipLive: true, preferClubGames: true }) : undefined),
    [club, clubMatches, tournamentParticipants]
  );

  const [selectedMatchId, setSelectedMatchId] = useState<string>(() => {
    return defaultMatch?.id || '';
  });

  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  // Roster row whose personal RSVP link was just copied, and the row whose note is open for editing
  const [copiedPlayerId, setCopiedPlayerId] = useState<string | null>(null);
  const [notePlayerId, setNotePlayerId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState<string>('');
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);
  const [searchFilter, setSearchFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const targetMatch = clubMatches.find(m => m.id === selectedMatchId) || defaultMatch;

  // The games worth asking about: still to play, and only ones the club's own players are in
  const prepGames = useMemo(
    () => (club ? prepFixtures(clubMatches, tournamentParticipants, club.name) : []),
    [club, clubMatches, tournamentParticipants]
  );
  // Club games, tournaments and in-house games each have their own list (the switch above the picker)
  const kind: MatchKind = targetMatch ? matchKind(targetMatch) : 'club';
  const kindGames = (k: MatchKind) => prepGames.filter(m => matchKind(m) === k);
  // A tournament is asked about per team for the whole day, not game by game: one answer covers
  // every game that team plays there
  const teamGroups = useMemo(
    () => tournamentTeamGroups(prepGames.filter(m => m.tournament_id), tournamentParticipants),
    [prepGames, tournamentParticipants]
  );
  const [groupPick, setGroupPick] = useState<string | null>(null);
  const activeGroup = useMemo(
    () => (kind === 'tournament' && targetMatch
      ? teamGroups.find(g => g.key === groupPick && g.games.some(x => x.id === targetMatch.id))
        || teamGroups.find(g => g.games.some(x => x.id === targetMatch.id))
      : undefined),
    [kind, targetMatch, teamGroups, groupPick]
  );
  // An outside cup (games linked to one club event): one answer covers all the team's games there,
  // unless the admin switches to marking them game by game
  const [gameByGame, setGameByGame] = useState(false);
  const cupList = useMemo(
    () => (kind === 'club' && targetMatch?.event_id ? cupGames(prepGames, targetMatch) : []),
    [kind, targetMatch, prepGames]
  );
  const cupName = cupList.length > 1
    ? events.find(e => e.id === targetMatch?.event_id)?.title || targetMatch?.competition || 'Cup'
    : null;
  const cupGroup = !!cupName && !gameByGame;
  const groupGames = useMemo(
    () => (activeGroup ? activeGroup.games : cupGroup ? cupList : targetMatch ? [targetMatch] : []),
    [activeGroup, cupGroup, cupList, targetMatch]
  );
  const groupGameIds = groupGames.map(m => m.id).join(',');
  const tournamentName = (id?: string | null) => tournaments.find(t => t.id === id)?.name || 'Tournament';
  const pickKind = (k: MatchKind) => {
    if (k === 'tournament' && teamGroups[0]) {
      setGroupPick(teamGroups[0].key);
      setSelectedMatchId(teamGroups[0].games[0].id);
      return;
    }
    const first = kindGames(k)[0];
    if (first) setSelectedMatchId(first.id);
  };
  // The picker's own list keeps the open game even when it's no longer "to play"
  const kindList = kindGames(kind);
  const pickerGames = targetMatch && kind !== 'tournament' && !kindList.some(m => m.id === targetMatch.id) ? [targetMatch, ...kindList] : kindList;

  // The fixture's team squad once the club has several teams (everyone otherwise); a tournament
  // team fields its own roster
  const matchSquad = useMemo(() => {
    const squad = squadForMatch(squadPlayers, targetMatch, clubTeams, clubTeamMembers);
    if (!activeGroup || !targetMatch) return squad;
    const side = teamSideIn(targetMatch, activeGroup.participant.name);
    return clubSidePlayers(targetMatch, side, squad, tournamentParticipants, internalTeams) ?? squad;
  }, [squadPlayers, targetMatch, clubTeams, clubTeamMembers, activeGroup, tournamentParticipants, internalTeams]);

  // Opened from a player's personal link: show that link's fixture
  useEffect(() => {
    if (!token) return;
    const matchId = getAvailabilityByToken(token)?.availability.match_id;
    if (matchId) setSelectedMatchId(matchId);
  }, [token, getAvailabilityByToken]);

  // Give every squad player a personal, unguessable RSVP link for this match. Only once the
  // admin's own data has loaded: until then only the public view is here (available players,
  // no tokens), and rows that already exist would be created again as duplicates.
  const dataLoaded = ['off', 'idle', 'saving', 'readonly'].includes(syncStatus.phase);
  useEffect(() => {
    if (!targetMatch || !dataLoaded) return;
    groupGames.forEach(g => matchSquad.forEach(p => ensureAvailability(g.id, p.id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetMatch?.id, groupGameIds, matchSquad.length, dataLoaded]);

  // Match Availabilities (every game of a tournament team's day)
  const matchAvailabilities = useMemo(() => {
    const ids = new Set(groupGames.map(g => g.id));
    return availabilities.filter(a => a.match_id && ids.has(a.match_id));
  }, [availabilities, groupGames]);

  // Map squad players with their availability status. Across a tournament team's games: one answer
  // when they all agree, else Doubtful with how many games the player is in for
  const playerRosterWithStatus = useMemo(() => {
    return matchSquad.map(player => {
      const own = matchAvailabilities.filter(a => a.member_id === player.id);
      const record = own.find(a => a.match_id === targetMatch?.id) || own[0];
      const answered = new Set(own.map(a => a.status).filter(st => st !== 'pending'));
      const mixed = groupGames.length > 1 && (answered.size > 1 || (answered.size === 1 && own.some(a => a.status === 'pending')));
      const inFor = own.filter(a => a.status === 'available').length;
      return {
        player,
        mixedLabel: mixed ? `In for ${inFor} of ${groupGames.length} games` : null,
        availability: record ? {
          ...record,
          status: mixed ? 'maybe' as AvailabilityStatus : answered.size === 1 ? [...answered][0] : record.status,
          note: own.map(a => a.note).find(Boolean),
        } : {
          id: `tmp-${player.id}`,
          club_id: club?.id || '',
          match_id: targetMatch?.id,
          member_id: player.id,
          status: 'pending' as AvailabilityStatus,
          note: undefined as string | undefined,
          response_token: '',
        },
      };
    });
  }, [matchSquad, matchAvailabilities, club, targetMatch, groupGames]);

  // Counts breakdown
  const confirmedCount = playerRosterWithStatus.filter(p => p.availability.status === 'available').length;
  const maybeCount = playerRosterWithStatus.filter(p => p.availability.status === 'maybe').length;
  const unavailableCount = playerRosterWithStatus.filter(p => p.availability.status === 'unavailable').length;
  const pendingCount = playerRosterWithStatus.filter(p => p.availability.status === 'pending').length;

  if (!club) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p>Loading club…</p>
      </div>
    );
  }

  // Admin-only manual override: set a player's answer directly from the roster,
  // regardless of what (or whether) that player has responded themselves.
  const handleAdminSetStatus = (memberId: string, status: AvailabilityStatus) => {
    if (!targetMatch) return;
    const player = squadPlayers.find(p => p.id === memberId);
    const existingNote = matchAvailabilities.find(a => a.member_id === memberId && a.note)?.note;
    groupGames.forEach(g => setPlayerAvailability(g.id, memberId, status, existingNote));
    setFeedbackToast(`${player?.full_name || 'Player'} marked ${status} by an admin${groupGames.length > 1 ? ` for all ${groupGames.length} games` : ''}`);
    setTimeout(() => setFeedbackToast(null), 3500);
  };

  const openNote = (memberId: string, note?: string) => {
    setNotePlayerId(notePlayerId === memberId ? null : memberId);
    setNoteDraft(note || '');
  };

  // Saves the note and keeps the player's current answer (a player with no answer yet stays pending)
  const handleSaveNote = (memberId: string, status: AvailabilityStatus) => {
    if (!targetMatch) return;
    // A tournament team's answer can differ game by game: each game keeps its own, the note goes on all
    groupGames.forEach(g => setPlayerAvailability(g.id, memberId,
      matchAvailabilities.find(a => a.match_id === g.id && a.member_id === memberId)?.status || status, noteDraft));
    setNotePlayerId(null);
    setFeedbackToast('Note saved');
    setTimeout(() => setFeedbackToast(null), 3500);
  };

  const shareableUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/${club.slug}/availability`
    : `https://itsfootball.club/${club.slug}/availability`;

  const whatsappMessage = encodeURIComponent(
    `⚽ *${club.name} Match Call-Up*\n` +
    (activeGroup
      ? `🏆 ${activeGroup.participant.name} at ${tournamentName(activeGroup.tournamentId)} (${groupGames.length} games)\n`
      : cupGroup
      ? `🏆 ${cupName} (${groupGames.length} games)\n`
      : `🆚 ${targetMatch?.home_team_name} vs ${targetMatch?.away_team_name}\n`) +
    `📍 ${targetMatch?.venue}\n` +
    `📅 ${targetMatch ? new Date(targetMatch.match_date).toLocaleDateString(DATE_LOCALE, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''}\n\n` +
    `Please tap In, Maybe or Out:\n` +
    `${shareableUrl}`
  );

  const handleCopyLink = () => {
    if (typeof navigator !== 'undefined') {
      navigator.clipboard.writeText(shareableUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  // Copies one player's personal link, which opens their own one-tap RSVP page
  const handleCopyPlayerLink = (memberId: string, responseToken: string) => {
    if (!responseToken || typeof navigator === 'undefined') return;
    navigator.clipboard.writeText(`${shareableUrl}?token=${responseToken}`);
    setCopiedPlayerId(memberId);
    setTimeout(() => setCopiedPlayerId(null), 2000);
  };

  // The answers an admin can set from a roster row
  const overrideOptions: { value: AvailabilityStatus; label: string; title: string; icon: typeof CheckCircle2; color: string; border: string; bg: string }[] = [
    { value: 'available', label: 'In', title: 'available', icon: CheckCircle2, color: 'var(--color-ok, var(--c-green))', border: 'var(--color-ok, var(--c-green))', bg: 'color-mix(in oklab, var(--color-ok, var(--c-green)) 20%, transparent)' },
    { value: 'maybe', label: 'Maybe', title: 'doubtful', icon: AlertCircle, color: 'var(--c-amber)', border: 'var(--c-amber)', bg: 'color-mix(in oklab, var(--c-amber) 20%, transparent)' },
    { value: 'unavailable', label: 'Out', title: 'unavailable', icon: XCircle, color: 'var(--c-red)', border: 'var(--c-red)', bg: 'color-mix(in oklab, var(--c-red) 20%, transparent)' },
  ];
  const rowButtonStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: '0.3rem',
    padding: '0.35rem 0.6rem',
    borderRadius: '8px',
    fontSize: '0.7rem',
    fontWeight: 800,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  };

  const filteredRoster = playerRosterWithStatus.filter(({ player, availability }) => {
    const matchesSearch = player.full_name.toLowerCase().includes(searchFilter.toLowerCase())
      || (player.player_position && player.player_position.toLowerCase().includes(searchFilter.toLowerCase()));
    const matchesStatus = statusFilter === 'all' || availability.status === statusFilter;
    return matchesSearch && matchesStatus;
  })
    // Who still needs chasing first, then Maybe, In and Out
    .sort((a, b) => STATUS_ORDER[a.availability.status] - STATUS_ORDER[b.availability.status]);

  // A WhatsApp message to just the players who haven't answered, by first name
  const pendingNames = playerRosterWithStatus.filter(p => p.availability.status === 'pending').map(p => p.player.full_name.split(' ')[0]);
  const nudgeMessage = encodeURIComponent(
    `${pendingNames.join(', ')}: can you play ` +
    (activeGroup ? `for ${activeGroup.participant.name} at ${tournamentName(activeGroup.tournamentId)}` : cupGroup ? `in the ${cupName} (${groupGames.length} games)` : `${targetMatch?.home_team_name} v ${targetMatch?.away_team_name}`) +
    `${targetMatch ? ` on ${new Date(targetMatch.match_date).toLocaleDateString(DATE_LOCALE, { weekday: 'short', day: 'numeric', month: 'short' })}` : ''}? ` +
    `Tap In, Maybe or Out: ${shareableUrl}`
  );

  return (
    <div style={{ minHeight: '100vh' }}>
      <main style={{ padding: '2rem 1rem 4rem', maxWidth: '1200px', margin: '0 auto', width: '100%' }}>
        {/* Header Breadcrumbs & Title */}
        <div style={{ marginBottom: '2rem' }}>
          {/* Short labels kept on one line each, so the trail reads as one line on a phone */}
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.75rem' }}>
            <Link href={`/${club.slug}`} title={club.name} style={{ color: 'var(--text-secondary)', textDecoration: 'none', whiteSpace: 'nowrap' }}>{club.short_name || club.name}</Link>
            <ChevronRight size={14} />
            <span className="text-primary" style={{ whiteSpace: 'nowrap' }}>Availability &amp; RSVP</span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
            <div>
              <h1 style={{ fontSize: 'clamp(1.6rem, 3vw, 2.2rem)', fontWeight: 700, color: 'var(--text-primary)' }}>
                Availability
              </h1>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', marginTop: '0.35rem' }}>
                See who can play, and chase anyone who hasn&apos;t answered.
              </p>
            </div>

            {/* Quick Action Buttons */}
            <div className="row row-loose">
              {targetMatch && <SafetyCardLink clubSlug={club.slug} teamId={teamOfMatch(targetMatch, clubTeams)?.id} />}
              <button
                onClick={handleCopyLink}
                className="btn btn-secondary btn-sm row"
                title="Copy general availability link"
              >
                {copiedLink ? <Check size={14} aria-hidden="true" color="var(--color-ok, var(--c-green))" /> : <Copy size={14} aria-hidden="true" />}
                <span>{copiedLink ? 'Link copied' : 'Copy the team link'}</span>
              </button>

              <a
                href={`https://api.whatsapp.com/send?text=${whatsappMessage}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary btn-sm"
                style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'var(--whatsapp)', color: 'var(--whatsapp-ink)', border: 'none' }}
              >
                <Share2 size={14} aria-hidden="true" />
                <span>Call up on WhatsApp</span>
              </a>
            </div>
          </div>
        </div>

        {/* Feedback Toast */}
        {feedbackToast && (
          <div role="status" className="admin-save-toast" style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            background: 'var(--bg-surface-elevated)',
            border: '1px solid var(--color-ok, var(--c-green))',
            color: 'var(--text-primary)',
            padding: '0.85rem 1.4rem',
            borderRadius: '12px',
            fontWeight: 600,
            fontSize: '0.9rem',
            boxShadow: 'var(--shadow-md)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}>
            <CheckCircle2 size={18} aria-hidden="true" color="var(--color-ok, var(--c-green))" />
            <span>{feedbackToast}</span>
          </div>
        )}

        {/* Main Grid: Left = Fixture Card, Right = Roster Breakdown */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))', gap: '1.75rem', alignItems: 'start' }}>
          
          {/* LEFT COLUMN: Fixture Details */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>

            {/* Match Selector: club games, tournaments (one entry per team for the day) or in-house */}
            {(prepGames.length > 0 || targetMatch) && (
              <div>
                <MatchKindSwitch games={prepGames} active={kind} onPick={pickKind} />
                <label htmlFor="availability-availability-for" style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '0.4rem' }}>
                  Availability For:
                </label>
                {activeGroup ? (
                  <select data-view-ok id="availability-availability-for"
                    className="form-select"
                    value={activeGroup.key}
                    onChange={e => {
                      const g = teamGroups.find(x => x.key === e.target.value);
                      if (!g) return;
                      setGroupPick(g.key);
                      setSelectedMatchId(g.games[0].id);
                    }}
                    style={{ width: '100%', padding: '0.65rem 0.85rem', fontSize: '0.9rem' }}
                  >
                    {teamGroups.map(g => (
                      <option key={g.key} value={g.key}>
                        {g.participant.name}, {tournamentName(g.tournamentId)} ({g.games.length} game{g.games.length === 1 ? '' : 's'})
                      </option>
                    ))}
                  </select>
                ) : (
                  <select data-view-ok id="availability-availability-for"
                    className="form-select"
                    value={targetMatch?.id || selectedMatchId}
                    onChange={e => setSelectedMatchId(e.target.value)}
                    style={{ width: '100%', padding: '0.65rem 0.85rem', fontSize: '0.9rem' }}
                  >
                    {pickerGames.map(m => (
                      <option key={m.id} value={m.id}>
                        {fixtureLabel(m, club.name)}{m.status !== 'upcoming' ? ` (${m.status})` : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {/* A tournament team's day: every game its answer covers */}
            {activeGroup && (
              <div className="glass-panel" style={{ padding: '1.25rem', borderColor: 'color-mix(in oklab, var(--c-amber) 35%, transparent)' }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--c-amber)', marginBottom: '0.35rem' }}>
                  {tournamentName(activeGroup.tournamentId)}
                </div>
                <div style={{ fontWeight: 800, color: 'var(--text-primary)', marginBottom: '0.6rem' }}>
                  One answer covers all of {activeGroup.participant.name}&apos;s {groupGames.length} games
                </div>
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '0.35rem', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                  {groupGames.map(g => {
                    const opp = teamSideIn(g, activeGroup.participant.name) === 'home' ? g.away_team_name : g.home_team_name;
                    return (
                      <li key={g.id} style={{ display: 'flex', gap: '0.5rem', justifyContent: 'space-between' }}>
                        <span className="min-w-0">vs {opp}</span>
                        <span style={{ flexShrink: 0, color: 'var(--text-muted)' }}>{[g.match_time, g.pitch_label].filter(Boolean).join(', ')}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {/* An outside cup: one answer for all its games by default, or game by game */}
            {cupName && (
              <div className="glass-panel" style={{ padding: '1.25rem', borderColor: 'color-mix(in oklab, var(--c-amber) 35%, transparent)' }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--c-amber)', marginBottom: '0.35rem' }}>
                  {cupName}
                </div>
                <div style={{ fontWeight: 800, color: 'var(--text-primary)', marginBottom: '0.6rem' }}>
                  {cupGroup ? `One answer covers all ${cupList.length} games` : 'Marking this game on its own'}
                </div>
                {cupGroup && (
                  <ul style={{ listStyle: 'none', margin: '0 0 0.75rem', padding: 0, display: 'grid', gap: '0.35rem', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                    {cupList.map(g => (
                      <li key={g.id} style={{ display: 'flex', gap: '0.5rem', justifyContent: 'space-between' }}>
                        <span className="min-w-0">vs {g.opponent_name || (g.is_club_home ? g.away_team_name : g.home_team_name)}</span>
                        <span style={{ flexShrink: 0, color: 'var(--text-muted)' }}>{[formatShortDay(g.match_date), g.match_time, g.pitch_label].filter(Boolean).join(', ')}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <button data-view-ok type="button" className="btn btn-secondary btn-sm" onClick={() => setGameByGame(!gameByGame)}>
                  {cupGroup ? 'Mark game by game' : 'One answer for the whole cup'}
                </button>
              </div>
            )}

            {/* 1. Upcoming Fixture Card (a tournament team's day or a cup lists its games above instead) */}
            {targetMatch && !activeGroup && !cupGroup && (
              <div className="glass-panel" style={{ padding: '1.5rem', border: `1.5px solid ${club.primary_color}40`, position: 'relative', overflow: 'hidden' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
                  <span className="badge badge-secondary" style={{ fontSize: '0.72rem' }}>
                    {targetMatch.competition}
                  </span>
                  <span style={{ fontSize: '0.78rem', color: 'var(--c-amber)', fontWeight: 800 }}>
                    {periodLabel(targetMatch.period)}
                  </span>
                </div>

                {/* Each side gets an equal share, crest above its name, so a long name wraps between words
                    instead of breaking in the middle of one */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', padding: '0.75rem 0', borderBottom: '1px solid var(--border-subtle)' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: '0.4rem', flex: '1 1 0', minWidth: 0 }}>
                    <img loading="eager" decoding="async" width={40} height={40} src={targetMatch.home_team_logo || DEFAULT_CREST} onError={crestOnError} alt={`${targetMatch.home_team_name} crest`} style={{ width: '40px', height: '40px', borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                    <span style={{ fontWeight: 800, fontSize: '1rem', lineHeight: 1.25, color: 'var(--text-primary)', overflowWrap: 'break-word', minWidth: 0 }}>{targetMatch.home_team_name}</span>
                  </div>
                  <span style={{ fontSize: '0.85rem', fontWeight: 900, color: 'var(--text-muted)', flexShrink: 0, padding: '0 0.25rem' }}>VS</span>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: '0.4rem', flex: '1 1 0', minWidth: 0 }}>
                    <img loading="eager" decoding="async" width={40} height={40} src={targetMatch.away_team_logo || DEFAULT_CREST} onError={crestOnError} alt={`${targetMatch.away_team_name} crest`} style={{ width: '40px', height: '40px', borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                    <span style={{ fontWeight: 800, fontSize: '1rem', lineHeight: 1.25, color: 'var(--text-primary)', overflowWrap: 'break-word', minWidth: 0 }}>{targetMatch.away_team_name}</span>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '1rem', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  <div className="row">
                    <Calendar size={15} color={club.primary_color} />
                    <span>{new Date(targetMatch.match_date).toLocaleDateString(DATE_LOCALE, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</span>
                  </div>
                  <div className="row">
                    <Clock size={15} color={club.primary_color} />
                    <span>Kick-off {new Date(targetMatch.match_date).toLocaleTimeString(DATE_LOCALE, { hour: 'numeric', minute: '2-digit' })}</span>
                  </div>
                  <div className="row">
                    <MapPin size={15} color={club.primary_color} />
                    <span>{targetMatch.venue}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Quick Link to Draft Lineup for Coaches */}
            <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontSize: '0.9rem', fontWeight: 800, color: 'var(--text-primary)' }}>Line-up</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Pick the team from who&apos;s in.</div>
              </div>
              <Link
                href={`/${club.slug}/admin/lineup/draft`}
                className="btn btn-secondary btn-sm"
                style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
              >
                <span>Pick line-up</span>
                <ArrowRight size={14} />
              </Link>
            </div>
          </div>

          {/* RIGHT COLUMN: Real-Time Roster Breakdown */}
          <div className="glass-panel avail-roster-panel">
            {/* Header & Metric Badges */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
              <div>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 900, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Users size={20} color={club.primary_color} /> Who&apos;s in
                </h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', marginTop: '0.2rem' }}>
                  Answers so far for this game. You can set one for a player too.
                </p>
              </div>
            </div>

            {/* 4 Status KPI Counters */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.5rem', marginBottom: '1.25rem' }}>
              <div style={{ background: 'color-mix(in oklab, var(--color-ok, var(--c-green)) 10%, transparent)', border: '1px solid color-mix(in oklab, var(--color-ok, var(--c-green)) 30%, transparent)', borderRadius: '10px', padding: '0.75rem 0.5rem', textAlign: 'center' }}>
                <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--color-ok, var(--c-green))' }}>{confirmedCount}</div>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-ok, var(--c-green))' }}>Confirmed</div>
              </div>

              <div style={{ background: 'color-mix(in oklab, var(--c-amber) 10%, transparent)', border: '1px solid color-mix(in oklab, var(--c-amber) 30%, transparent)', borderRadius: '10px', padding: '0.75rem 0.5rem', textAlign: 'center' }}>
                <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--c-amber)' }}>{maybeCount}</div>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--c-amber)' }}>Doubtful</div>
              </div>

              <div style={{ background: 'color-mix(in oklab, var(--c-red) 10%, transparent)', border: '1px solid color-mix(in oklab, var(--c-red) 30%, transparent)', borderRadius: '10px', padding: '0.75rem 0.5rem', textAlign: 'center' }}>
                <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--c-red)' }}>{unavailableCount}</div>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--c-red)' }}>Out</div>
              </div>

              <div style={{ background: 'color-mix(in oklab, var(--text-primary) 5%, transparent)', border: '1px solid var(--border-subtle)', borderRadius: '10px', padding: '0.75rem 0.5rem', textAlign: 'center' }}>
                <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--text-muted)' }}>{pendingCount}</div>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>Pending</div>
              </div>
            </div>

            {pendingCount > 0 && (
              <a
                href={`https://api.whatsapp.com/send?text=${nudgeMessage}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary btn-sm"
                style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.4rem', width: '100%', marginBottom: '1rem' }}
              >
                <Share2 size={14} aria-hidden="true" />
                <span>Nudge the {pendingCount} who haven&apos;t answered</span>
              </a>
            )}

            {/* Filter Bar */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', marginBottom: '1rem' }}>
              <input data-view-ok aria-label="Search players"
                type="text"
                className="form-input"
                placeholder="Search player or position"
                value={searchFilter}
                onChange={e => setSearchFilter(e.target.value)}
                style={{ flex: 1, minWidth: '160px', padding: '0.45rem 0.75rem', fontSize: '0.82rem' }}
              />

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem', background: 'color-mix(in oklab, var(--bg-pitch) 30%, transparent)', padding: '2px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                {['all', 'pending', 'available', 'maybe', 'unavailable'].map(st => (
                  <button data-view-ok
                    key={st}
                    onClick={() => setStatusFilter(st)}
                    style={{
                      padding: '0.25rem 0.55rem',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                      borderRadius: '5px',
                      border: 'none',
                      background: statusFilter === st ? 'var(--club-primary)' : 'transparent',
                      color: statusFilter === st ? 'var(--text-on-primary)' : 'var(--text-muted)',
                      cursor: 'pointer',
                      textTransform: 'capitalize',
                    }}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {/* Roster: one compact row per player, in the page's own scroll (no box inside a box) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              {filteredRoster.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                  No players match the current filter.
                </div>
              ) : (
                filteredRoster.map(({ player, availability, mixedLabel }) => {
                  const statusColors = {
                    available: { bg: 'color-mix(in oklab, var(--color-ok, var(--c-green)) 15%, transparent)', text: 'var(--color-ok, var(--c-green))', border: 'color-mix(in oklab, var(--color-ok, var(--c-green)) 40%, transparent)', icon: CheckCircle2, label: 'Available' },
                    maybe: { bg: 'color-mix(in oklab, var(--c-amber) 15%, transparent)', text: 'var(--c-amber)', border: 'color-mix(in oklab, var(--c-amber) 40%, transparent)', icon: AlertCircle, label: 'Doubtful' },
                    unavailable: { bg: 'color-mix(in oklab, var(--c-red) 15%, transparent)', text: 'var(--c-red)', border: 'color-mix(in oklab, var(--c-red) 40%, transparent)', icon: XCircle, label: 'Out' },
                    pending: { bg: 'color-mix(in oklab, var(--text-primary) 5%, transparent)', text: 'var(--text-muted)', border: 'var(--border-subtle)', icon: HelpCircle, label: 'Pending' },
                  };

                  const cfg = statusColors[availability.status] || statusColors.pending;
                  const Icon = cfg.icon;

                  return (
                    <div
                      key={player.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '0.5rem 0.75rem',
                        borderRadius: '10px',
                        background: 'color-mix(in oklab, var(--bg-pitch) 60%, transparent)',
                        border: '1px solid var(--border-subtle)',
                        borderLeft: `3px solid ${cfg.border}`,
                        gap: '0.4rem 0.75rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      {/* Player Info: takes the whole first line on narrow screens, status + actions wrap below */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0, flex: '1 1 12rem' }}>
                        <PlayerAvatar photoUrl={player.photo_url} name={player.full_name} size={32} />
                        <div className="min-w-0">
                          <div className="row">
                            <span style={{ fontWeight: 800, fontSize: '0.88rem', color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>
                              {player.full_name}
                            </span>
                            <span className="shrink-0" style={{ fontSize: '0.7rem', color: 'var(--club-ink)', fontWeight: 900, fontFamily: 'var(--font-mono)' }}>
                              #{player.jersey_number || '-'}
                            </span>
                            <span className="badge badge-secondary shrink-0" style={{ fontSize: '0.7rem', padding: '0.1rem 0.35rem' }}>
                              {player.player_position || 'Squad'}
                            </span>
                          </div>

                          <div className="row" style={{ gap: '0.3rem', fontSize: '0.72rem', fontWeight: 700, color: cfg.text, marginTop: '0.1rem' }}>
                            <Icon size={12} aria-hidden="true" />
                            <span>{mixedLabel || (availability.status === 'pending' ? 'No answer yet' : cfg.label)}</span>
                          </div>
                          {availability.note && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--c-amber)', fontStyle: 'italic', marginTop: '0.15rem' }}>
                              &ldquo;{availability.note}&rdquo;
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Admin Manual Override: set the answer, add a note, or copy the player's own RSVP link */}
                      <div className="avail-row-actions" style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', minWidth: 0 }}>
                        {overrideOptions.map(o => {
                          const OptionIcon = o.icon;
                          const active = availability.status === o.value;
                          return (
                            <button
                              key={o.value}
                              type="button"
                              onClick={() => handleAdminSetStatus(player.id, o.value)}
                              title={`Mark ${player.full_name} ${o.title}`}
                              style={{
                                ...rowButtonStyle,
                                border: `1px solid ${active ? o.border : 'var(--border-subtle)'}`,
                                background: active ? o.bg : 'color-mix(in oklab, var(--text-primary) 3%, transparent)',
                                color: o.color,
                              }}
                            >
                              <OptionIcon size={13} className="avail-row-icon" aria-hidden="true" />
                              <span>{o.label}</span>
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => openNote(player.id, availability.note)}
                          title={`${availability.note ? 'Edit' : 'Add'} a note for ${player.full_name}`}
                          aria-label={`${availability.note ? 'Edit' : 'Add'} a note for ${player.full_name}`}
                          style={{ ...rowButtonStyle, border: '1px solid var(--border-subtle)', background: notePlayerId === player.id ? 'color-mix(in oklab, var(--text-primary) 10%, transparent)' : 'color-mix(in oklab, var(--text-primary) 3%, transparent)', color: 'var(--text-secondary)' }}
                        >
                          <MessageSquare size={13} />
                          <span className="avail-row-label">Note</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyPlayerLink(player.id, availability.response_token)}
                          disabled={!availability.response_token}
                          title={`Copy ${player.full_name}'s personal RSVP link`}
                          aria-label={`Copy ${player.full_name}'s personal RSVP link`}
                          style={{ ...rowButtonStyle, border: '1px solid var(--border-subtle)', background: 'color-mix(in oklab, var(--text-primary) 3%, transparent)', color: 'var(--text-secondary)', opacity: availability.response_token ? 1 : 0.5, cursor: availability.response_token ? 'pointer' : 'not-allowed' }}
                        >
                          {copiedPlayerId === player.id ? <Check size={13} color="var(--c-green)" /> : <Copy size={13} />}
                          <span className="avail-row-label">{copiedPlayerId === player.id ? 'Copied' : 'Link'}</span>
                        </button>
                      </div>

                      {/* Note editor, opened from the row's Note button */}
                      {notePlayerId === player.id && (
                        <div style={{ display: 'flex', gap: '0.5rem', flexBasis: '100%' }}>
                          <input aria-label={`Note for ${player.full_name}`}
                            type="text"
                            className="form-input"
                            placeholder="e.g. Can only play 2nd half, slight ankle sprain"
                            value={noteDraft}
                            onChange={e => setNoteDraft(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter') handleSaveNote(player.id, availability.status); }}
                            autoFocus
                            style={{ flex: 1, minWidth: 0, padding: '0.45rem 0.75rem', fontSize: '0.82rem' }}
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveNote(player.id, availability.status)}
                            className="btn btn-secondary btn-sm"
                            style={{ padding: '0.45rem 0.8rem' }}
                          >
                            Save
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

        </div>
      </main>
    </div>
  );
}


// ---------------------------------------------------------------------------
// Player view: a personal link (?token=...) lets one player answer for themselves
// ---------------------------------------------------------------------------
function PlayerRsvp({ slug, token }: { slug: string; token: string }) {
  const { selectClubBySlug, resolveAvailabilityToken, respondToAvailabilityToken, members, tournaments, events } = useClub();
  const { user } = useAuth();
  const router = useRouter();
  const club = selectClubBySlug(slug);

  // The shared team link (no personal code): signed-in members answer in the club app instead
  const isMember = !!club && !!user && members.some(m => m.club_id === club.id && m.user_id === user.id
    && (m.membership_status || 'approved') === 'approved');
  useEffect(() => {
    if (!token && isMember) router.replace(`/${slug}/app`);
  }, [token, isMember, slug, router]);

  const [state, setState] = useState<'loading' | 'invalid' | 'ready'>('loading');
  const [record, setRecord] = useState<Awaited<ReturnType<typeof resolveAvailabilityToken>>>(null);
  const [status, setStatus] = useState<AvailabilityStatus>('pending');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!token) {
      setState('invalid');
      return;
    }
    resolveAvailabilityToken(token).then(res => {
      if (cancelled) return;
      if (!res) {
        setState('invalid');
        return;
      }
      setRecord(res);
      setStatus(res.availability.status);
      setNote(res.availability.note || '');
      setState('ready');
    });
    return () => {
      cancelled = true;
    };
    // resolve once per link; the context lookups it uses change as data loads
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, club?.id]);

  const respond = async (next: AvailabilityStatus) => {
    setSaving(true);
    setMessage(null);
    const res = await respondToAvailabilityToken(token, next, note);
    setSaving(false);
    if (res.success) {
      setStatus(next);
      setMessage({ ok: true, text: 'Thanks, your answer has been saved.' });
    } else {
      setMessage({ ok: false, text: res.error || 'Could not save your answer.' });
    }
  };

  const match = record?.match;
  const options: { value: AvailabilityStatus; label: string }[] = [
    { value: 'available', label: "I'm available" },
    { value: 'maybe', label: 'Maybe' },
    { value: 'unavailable', label: "Can't make it" },
  ];

  return (
    <div style={{ minHeight: '70vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem 1rem' }}>
      <div className="glass-panel" style={{ maxWidth: '520px', width: '100%', padding: '2rem' }}>
        {state === 'loading' && <p className="text-muted">Checking your link…</p>}

        {state === 'invalid' && !token && (
          <div className="text-center">
            <h2 style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--text-primary)', marginBottom: '0.5rem' }}>
              {isMember ? 'Opening your matches…' : 'Sign in to answer'}
            </h2>
            {!isMember && (
              <>
                <p className="text-body" style={{ marginBottom: '1.25rem' }}>
                  Sign in to {club?.name || 'the club'} to say whether you can play. You can also use the personal link in your reminder email.
                </p>
                <Link href={`/${slug}/member?next=${encodeURIComponent(`/${slug}/app`)}`} className="btn btn-primary" style={{ justifyContent: 'center' }}>
                  Sign in
                </Link>
              </>
            )}
          </div>
        )}

        {state === 'invalid' && token && (
          <div className="text-center">
            <h2 style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--text-primary)', marginBottom: '0.5rem' }}>Link not recognised</h2>
            <p className="text-body">
              This availability link is missing or no longer valid. Ask your club for your personal link.
            </p>
          </div>
        )}

        {state === 'ready' && record && (
          <>
            <h2 style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
              {record.member ? `Hi ${record.member.full_name.split(' ')[0]}, are you in?` : 'Are you available?'}
            </h2>
            {match && (
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '1.25rem' }}>
                {match.home_team_name} vs {match.away_team_name}
                <br />
                {new Date(match.match_date).toLocaleString(DATE_LOCALE, { dateStyle: 'full', timeStyle: 'short' })}, {match.venue}
                {/* respond_availability answers the player's other games in the tournament too */}
                {match.tournament_id && (
                  <>
                    <br />
                    <strong style={{ color: 'var(--text-primary)' }}>
                      Your answer covers all your games at {tournaments.find(t => t.id === match.tournament_id)?.name || 'this tournament'}.
                    </strong>
                  </>
                )}
                {/* ...and in an outside cup (fixtures linked to one club event) */}
                {!match.tournament_id && match.event_id && (
                  <>
                    <br />
                    <strong style={{ color: 'var(--text-primary)' }}>
                      Your answer covers all your upcoming games in {events.find(e => e.id === match.event_id)?.title || 'this cup'}.
                    </strong>
                  </>
                )}
              </p>
            )}

            <div style={{ display: 'grid', gap: '0.6rem', marginBottom: '1rem' }}>
              {options.map(o => (
                <button
                  key={o.value}
                  type="button"
                  disabled={saving}
                  onClick={() => respond(o.value)}
                  aria-pressed={status === o.value}
                  className={`answer-pop ${status === o.value ? 'btn btn-primary' : 'btn btn-secondary'}`}
                  style={{ justifyContent: 'center' }}
                >
                  {o.label}
                </button>
              ))}
            </div>

            <textarea aria-label="Note (optional)"
              className="form-textarea"
              rows={2}
              maxLength={500}
              placeholder="Add a note (optional)"
              value={note}
              onChange={e => setNote(e.target.value)}
            />

            {message && (
              <div role="status" style={{ marginTop: '0.75rem', fontSize: '0.85rem', color: message.ok ? 'var(--c-green)' : 'var(--c-red)' }}>
                {message.text}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default function PlayerAvailabilityPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  // The admin menu re-uses this page; only there does it lock controls for view-only roles
  const inAdmin = usePathname()?.includes('/admin/') ?? false;
  const slug = params?.clubSlug as string;
  const token = searchParams?.get('token') || '';
  const { selectClubBySlug } = useClub();
  const { isLoading, can } = useAuth();
  const club = selectClubBySlug(slug);

  if (isLoading) {
    return (
      <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
        Loading...
      </div>
    );
  }

  // Coaches / admins get the full squad hub; everyone else only their own personal link
  if (club && can(club.id, 'availability', inAdmin ? 'view' : 'edit')) return <AvailabilityHub />;
  return <PlayerRsvp slug={slug} token={token} />;
}
