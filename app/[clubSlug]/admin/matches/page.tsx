'use client';

import React, { useState, use, useMemo, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useClub } from '@/lib/club-context';
import { useAuth } from '@/lib/auth-context';
import { takeNewItemRequest, type NewItemRequest } from '@/lib/admin-calendar';
import { useOpenItem } from '@/lib/use-open-item';
import { useEventFixturesReady, useOpponentClubReady } from '@/lib/use-event-fixtures-ready';
import OpponentClubPicker from '@/components/admin/OpponentClubPicker';
import { clubById, type FoundClub } from '@/lib/tournament-links';
import { KO_ROUNDS, isKoStage } from '@/lib/cup-progress';
import { Match, MatchType, MatchStatus, MatchFormat, type ClubEvent, type ContactInquiry } from '@/lib/supabase/types';
import { clubTeamsOf, defaultTeamOf, isTeamFixture, matchTypeForCompetition, publicScoreHidden, teamLabel, teamOfMatch } from '@/lib/teams';
import ImageUploadZone, { uploadImage } from '@/components/ImageUploadZone';
import EventFlyerMaker from '@/components/admin/EventFlyerMaker';
import CoverImage from '@/components/CoverImage';
import MatchGroundPicker from '@/components/grounds/MatchGroundPicker';
import { venueText } from '@/lib/grounds';
import DoorCheckinQrModal from '@/components/DoorCheckinQrModal';
import MatchShareButton from '@/components/MatchShareButton';
import { useMatchShare } from '@/lib/use-match-share';
import { makeSocialPostKey, publishSocial, publishSummary, useSocialAccount } from '@/lib/social-publish';
import CheckinPoster from '@/components/admin/CheckinPoster';
import {
  Calendar,
  Clock,
  MapPin,
  Plus,
  Trash2,
  Edit2,
  CheckCircle2,
  QrCode,
  Search,
  Filter,
  Star,
  ExternalLink,
  Printer,
  Shield,
  Radio,
  Trophy,
  Users,
  Eye,
  X,
  AlertTriangle,
  Info,
  Layers,
  ArrowRight,
  Share2,
  Repeat2,
  ImagePlus,
} from 'lucide-react';
import LiveMinute from '@/components/LiveMinute';
import { DEFAULT_HALF_MINUTES, validHalfMinutes } from '@/lib/match-length';
import { useMatchdayDetailsReady } from '@/lib/use-matchday-details-ready';
import HalfLengthField, { parseHalfMinutes, useHalfLengthReady } from '@/components/HalfLengthField';
import { defaultSeasonLabel } from '@/lib/season';
import { todayIso } from '@/lib/finance';
import { useDoorCheckinUrl } from '@/lib/door-code';
import { DEFAULT_CREST } from '@/lib/crest';
import { confirmAction } from '@/components/ConfirmDialog';
import { DATE_LOCALE, formatClock, formatShortDay } from '@/lib/dates';
import { matchPath } from '@/lib/slugs';
import { clubResult, hasKickoffTime, kickoff } from '@/lib/fixtures';
import LocalTime from '@/components/LocalTime';
import ResultChip from '@/components/ResultChip';
import { DayCheckLine } from '@/components/admin/FriendlyInvitation';
import { calendarFor, checkDay, fixtureFromInvitation, friendlyOf, opponentName, ourSide, shortName as initials, type FriendlyDetails } from '@/lib/friendlies';
import { Handshake } from 'lucide-react';
import { crestFile } from '@/lib/crest-image';
import { getAccessToken, getSupabaseClient } from '@/lib/supabase/client';
import { SITE_URL } from '@/lib/seo';
import PopupPanel from '@/components/PopupPanel';

// Still to be played: listed first, soonest at the top
const AHEAD: MatchStatus[] = ['upcoming', 'live', 'halftime', 'postponed'];
const isAhead = (m: Match) => AHEAD.includes(m.status);

const FLYER_PRESETS = [
  {
    name: 'Derby Clash Banner',
    url: 'https://images.unsplash.com/photo-1574629810360-7efbbe195018?w=1600&auto=format&fit=crop&q=80'
  },
  {
    name: 'Night Lights Stadium',
    url: 'https://images.unsplash.com/photo-1522778119026-d647f0596c20?w=1600&auto=format&fit=crop&q=80'
  },
  {
    name: 'Action Pitch Banner',
    url: 'https://images.unsplash.com/photo-1517466787929-bc90951d0974?w=1600&auto=format&fit=crop&q=80'
  }
];

export default function AdminMatchesPage({
  params,
}: {
  params: Promise<{ clubSlug: string }>;
}) {
  const resolvedParams = use(params);
  const {
    clubs,
    selectClubBySlug,
    matches,
    addMatch,
    updateMatch,
    deleteMatch,
    seasons,
    getActiveSeason,
    clubTeams,
    events,
    inquiries,
    updateInquiry,
    applyInquiryRow,
  } = useClub();

  const { can, user } = useAuth();
  const club = selectClubBySlug(resolvedParams.clubSlug) || clubs[0];
  const clubMatches = useMemo(() => matches.filter(m => m.club_id === club.id), [matches, club.id]);
  const activeSeason = getActiveSeason ? getActiveSeason(club.id) : null;
  const clubSeasons = seasons.filter(s => s.club_id === club.id);
  // Team picker / filter / labels only once the club has more than one team
  const teams = useMemo(() => clubTeamsOf(clubTeams, club.id), [clubTeams, club.id]);
  const mainTeamId = defaultTeamOf(clubTeams, club.id)?.id || '';
  const multiTeam = teams.length > 1;
  // The share graphics' goals, photos, substitutes and Player of the Match, with junior players shortened
  const shareProps = useMatchShare(club);
  const { account: socialAccount } = useSocialAccount(club.id);
  const socialsConnected = !!socialAccount?.connected && !!socialAccount.page;
  const socialTarget = socialAccount?.page?.instagram ? 'Facebook & Instagram' : 'Facebook';

  // Filters state
  const [statusTab, setStatusTab] = useState<'all' | 'upcoming' | 'completed' | 'live'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [seasonFilter, setSeasonFilter] = useState<string>('ALL');
  const [teamFilter, setTeamFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals state
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingMatchId, setEditingMatchId] = useState<string | null>(null);
  // Status and score the edit form opened with, to tell what the admin changed
  const editOpenedWithRef = useRef<{ status: MatchStatus; home_score: number; away_score: number } | null>(null);
  const [qrModalMatch, setQrModalMatch] = useState<Match | null>(null);
  const [printPosterMatch, setPrintPosterMatch] = useState<Match | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  // The friendly invitation the form was filled in from (Inbox > Accept); linked to the fixture on save
  // `returnOf`: a return fixture (home and away swapped) for the friendly with this id
  const [fromInvitation, setFromInvitation] = useState<{ id: string; details: FriendlyDetails; senderName: string; returnOf?: string } | null>(null);
  // Email the person who sent the invitation: the confirmation for a new fixture, the change for an edit
  const [emailVisitor, setEmailVisitor] = useState(true);
  // Sent for a club on itsfootball.club: offer the fixture to its site too
  const [offerToThem, setOfferToThem] = useState(true);
  // The opponent's club on itsfootball.club (migration 20261204), which of their teams, and whether the
  // game is on their site: '' not offered, 'open' waiting for them, 'declined', 'on' added
  const [oppClub, setOppClub] = useState<FoundClub | null>(null);
  const [oppTeamId, setOppTeamId] = useState<string | null>(null);
  const [oppOffer, setOppOffer] = useState<'' | 'open' | 'declined' | 'on'>('');
  const [offerLinked, setOfferLinked] = useState(true);
  const oppLoadFor = useRef<string | null>(null);
  const clearOpponentLink = () => { oppLoadFor.current = null; setOppClub(null); setOppTeamId(null); setOppOffer(''); setOfferLinked(true); };
  const [saving, setSaving] = useState(false);
  const [posterMatch, setPosterMatch] = useState<Match | null>(null);
  // What the edit form opened with, to tell whether the visitor needs an update email
  const [editOpenedAt, setEditOpenedAt] = useState<{ match_date: string; match_time: string; venue: string; status: MatchStatus } | null>(null);

  // Form State
  const defaultDate = todayIso(new Date(Date.now() + 3 * 86400000));
  const [form, setForm] = useState<{
    title: string;
    match_type: MatchType;
    opponent_name: string;
    opponent_short_name: string;
    is_club_home: boolean;
    match_date: string;
    match_time: string;
    venue: string;
    match_flyer_url: string;
    description: string;
    meet_time: string;
    kit: string;
    competition: string;
    season: string;
    status: MatchStatus;
    is_completed: boolean;
    featured_on_hero: boolean;
    door_qr_checkin_enabled: boolean;
    /** No follower push alerts for this match */
    alerts_muted: boolean;
    home_score: number;
    away_score: number;
    team_id: string;
    /** The ground in the public directory ('' = not linked) and its pitch */
    ground_id: string;
    pitch_label: string;
    /** This game's own half length as typed; used only while half_custom is on */
    half_text: string;
    /** Off: the game follows its team's usual half length */
    half_custom: boolean;
    /** The opponent's crest ('' = the plain shield). A data URL (from an invitation) is uploaded on save */
    opponent_logo: string;
    /** The club event this game is part of, e.g. an outside cup ('' = none) */
    event_id: string;
    /** Its knockout round in that cup ('' = a group or league game) */
    tournament_stage: string;
  }>({
    title: '',
    match_type: 'friendly',
    opponent_name: '',
    opponent_short_name: '',
    is_club_home: true,
    match_date: defaultDate,
    match_time: '15:00',
    venue: club.stadium_name || '',
    match_flyer_url: '',
    description: '',
    meet_time: '',
    kit: '',
    competition: 'Club Friendly',
    season: activeSeason?.name || defaultSeasonLabel(),
    status: 'upcoming',
    is_completed: false,
    featured_on_hero: false,
    door_qr_checkin_enabled: true,
    alerts_muted: false,
    home_score: 0,
    away_score: 0,
    team_id: '',
    ground_id: '',
    pitch_label: '',
    half_text: '',
    half_custom: false,
    opponent_logo: '',
    event_id: '',
    tournament_stage: '',
  });

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Open modal for creating match; the calendar can prefill the day, kick-off and team
  const handleOpenAddModal = (prefill?: NewItemRequest) => {
    clearOpponentLink();
    // Teams may still be loading when the form opens from a link; the calendar only links real teams
    const prefillTeam = prefill?.team && (!teams.length || teams.some(t => t.id === prefill.team)) ? prefill.team : undefined;
    // "Add new fixture" on an event (an outside cup): its day, name and link come with it
    const prefillEvent = prefill?.event ? events.find(e => e.id === prefill.event && e.club_id === club.id) : undefined;
    // The cup's next game is usually where its last one was played
    const lastCupGame = prefillEvent ? clubMatches.filter(m => m.event_id === prefillEvent.id && (!prefillTeam || m.team_id === prefillTeam))
      .sort((a, b) => new Date(b.match_date).getTime() - new Date(a.match_date).getTime())[0] : undefined;
    setEditingMatchId(null);
    setFromInvitation(null);
    setForm({
      title: '',
      match_type: prefillEvent && matchTypeForCompetition(prefillEvent.title) === 'tournament' ? 'tournament' : 'friendly',
      opponent_name: '',
      opponent_short_name: '',
      is_club_home: true,
      match_date: prefill?.date || todayIso(new Date(Date.now() + 3 * 86400000)),
      match_time: prefill?.time || '15:00',
      // A cup game is at the cup's venue, not our home ground
      venue: lastCupGame?.venue || prefillEvent?.location || club.stadium_name || '',
      match_flyer_url: '',
      description: '',
      meet_time: '',
      kit: '',
      competition: prefillEvent ? prefillEvent.title : 'Club Friendly',
      season: activeSeason?.name || defaultSeasonLabel(),
      status: 'upcoming',
      is_completed: false,
      featured_on_hero: false,
      door_qr_checkin_enabled: true,
      alerts_muted: false,
      home_score: 0,
      away_score: 0,
      team_id: prefillTeam || (teamFilter !== 'ALL' && teams.some(t => t.id === teamFilter) ? teamFilter : mainTeamId),
      ground_id: lastCupGame?.ground_id || '',
      pitch_label: '',
      half_text: '',
      half_custom: false,
      opponent_logo: '',
      event_id: prefillEvent?.id || '',
      tournament_stage: prefillEvent && isKoStage(prefill?.stage) ? prefill.stage : '',
    });
    setEmailVisitor(true);
    setOfferToThem(true);
    setIsFormModalOpen(true);
  };

  // "Add match" from a calendar day (?new=YYYY-MM-DD): open the form once, for people who can add
  const canAddMatch = can(club.id, 'matches', 'edit');
  useEffect(() => {
    if (!canAddMatch) return;
    const req = takeNewItemRequest();
    if (req) handleOpenAddModal(req);
    // Only on arrival; the request is removed from the URL once read
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canAddMatch]);

  // Inbox > Accept on a friendly invitation (?friendly=<enquiry>&date=YYYY-MM-DD&time=HH:MM): the form
  // opens filled in from it, once the enquiry has loaded. Nothing is saved until the admin saves.
  const invitationTaken = useRef(false);
  useEffect(() => {
    if (!canAddMatch || invitationTaken.current) return;
    const q = new URLSearchParams(window.location.search);
    const id = q.get('friendly');
    if (!id) return;
    const item = inquiries.find(i => i.id === id && i.club_id === club.id);
    const details = item ? friendlyOf(item) : null;
    if (!item || !details) return;
    invitationTaken.current = true;
    // The date they accepted: read before it comes off the address
    const date = { date: q.get('date') || details.dates[0].date, time: q.get('time') || '' };
    ['friendly', 'date', 'time'].forEach(k => q.delete(k));
    const rest = q.toString();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
    if (item.match_id && clubMatches.some(m => m.id === item.match_id)) {
      showToast('A fixture was already made from this invitation.');
      return;
    }
    const team = teams.find(t => t.id === item.team_id);
    const fill = fixtureFromInvitation(details, date, team, club.stadium_name || '');
    handleOpenAddModal({ date: fill.match_date, time: fill.match_time, ...(team ? { team: team.id } : {}) });
    setForm(f => ({ ...f, ...fill, team_id: fill.team_id || f.team_id, opponent_logo: details.crest || details.crest_url || '' }));
    setFromInvitation({ id: item.id, details, senderName: item.sender_name });
    // Sent for a club on itsfootball.club: the fixture links to it (its own checkbox offers it to their site)
    if (item.visitor_club_id) clubById(item.visitor_club_id).then(c => { if (c) setOppClub(c); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canAddMatch, inquiries, club.id]);

  /** A linked opponent's club and teams, and where the game stands on their site */
  const loadOpponentLink = async (m: Match) => {
    const [found, offer] = await Promise.all([
      clubById(m.opponent_club_id!),
      getSupabaseClient()?.from('fixture_offers').select('status').eq('from_match_id', m.id).eq('to_club_id', m.opponent_club_id!).maybeSingle(),
    ]);
    // The form may have moved on to another fixture while this loaded
    if (!found || oppLoadFor.current !== m.id) return;
    setOppClub(found);
    setOppTeamId(m.opponent_team_id || null);
    setOppOffer(m.linked_match_id ? 'on' : offer?.data?.status === 'open' ? 'open' : offer?.data?.status === 'declined' ? 'declined' : offer?.data?.status === 'accepted' ? 'on' : '');
  };

  /** Picked from "Find a club": a new fixture takes their name, short name and crest; an edit keeps what was typed */
  const pickOpponentClub = (c: FoundClub, teamId = c.teams[0]?.id || null) => {
    const team = c.teams.find(t => t.id === teamId);
    setOppClub(c);
    setOppTeamId(teamId);
    setOppOffer('');
    const name = ourSide(c.name, team?.name);
    const crest = team?.logo_url || c.logo_url || '';
    setForm(f => editingMatchId
      ? { ...f, opponent_logo: f.opponent_logo || crest }
      : { ...f, opponent_name: name, opponent_short_name: initials(name).slice(0, 8), opponent_logo: crest });
  };

  /** The fixture offered to the linked club's site; their admins add it from "Fixtures to add" */
  const offerToLinkedClub = async (matchId: string, theirClub: string) => {
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/admin/fixture-offers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ action: 'offer', clubId: club.id, matchId }),
      });
      const data = await res.json().catch(() => ({}));
      showToast(res.ok ? `Sent to ${theirClub}. Their admins can add it to their fixtures.` : data.error || `It couldn’t be sent to ${theirClub}.`);
    } catch {
      showToast(`It couldn’t be sent to ${theirClub}. Check your connection.`);
    }
  };

  /** The opponent's own crest on a fixture, or '' for the plain shield */
  const opponentLogoOf = (m: Match) => {
    const logo = (m.is_club_home ? m.away_team_logo : m.home_team_logo) || '';
    return logo === DEFAULT_CREST || logo === club.logo_url ? '' : logo;
  };

  /** The friendly invitation a fixture was made from (or confirmed to), for the update email */
  const invitationOf = (matchId: string | null): ContactInquiry | undefined => {
    if (!matchId) return undefined;
    return inquiries.find(i => {
      if (i.club_id !== club.id || !friendlyOf(i)) return false;
      const sent = (i.details as { sent?: Record<string, unknown> } | null | undefined)?.sent;
      return i.match_id === matchId || !!(sent && typeof sent === 'object' && matchId in sent);
    });
  };
  const wasEmailed = (i: ContactInquiry | undefined, matchId: string) => {
    const sent = (i?.details as { sent?: Record<string, unknown> } | null | undefined)?.sent;
    return !!(sent && typeof sent === 'object' && matchId in sent);
  };

  /** Return fixture: the same friendly with home and away swapped, as a new fixture to date and save */
  const handleReturnFixture = (m: Match) => {
    const item = invitationOf(m.id);
    const details = item ? friendlyOf(item) : null;
    const home = !m.is_club_home;
    handleOpenAddModal({ date: todayIso(new Date(Date.now() + 14 * 86400000)), time: m.match_time || '15:00', ...(m.team_id ? { team: m.team_id } : {}) });
    setForm(f => ({
      ...f,
      match_type: 'friendly',
      competition: m.competition || 'Club Friendly',
      opponent_name: m.opponent_name || (m.is_club_home ? m.away_team_name : m.home_team_name) || '',
      opponent_short_name: m.opponent_short_name || '',
      is_club_home: home,
      // Our ground when we host; theirs is where we played them last time
      venue: home ? (club.stadium_name || '') : (details?.their_ground || (m.is_club_home ? '' : m.venue) || ''),
      half_text: validHalfMinutes(m.half_minutes) ? String(m.half_minutes) : '',
      half_custom: validHalfMinutes(m.half_minutes) !== null && validHalfMinutes(m.half_minutes) !== teamHalfOf(m.team_id || null),
      opponent_logo: opponentLogoOf(m),
    }));
    if (item && details) setFromInvitation({ id: item.id, details, senderName: item.sender_name, returnOf: m.id });
  };

  /** The poster maker draws events, so a fixture goes in as one */
  const posterEvent = (m: Match): ClubEvent => ({
    id: m.id,
    club_id: m.club_id,
    title: `${m.home_team_name} v ${m.away_team_name}`,
    description: m.description || '',
    category: 'match',
    start_time: hasKickoffTime(m) ? m.match_date : new Date(`${m.match_date.slice(0, 10)}T${(m.match_time || '15:00').slice(0, 5)}:00`).toISOString(),
    location: m.venue || '',
    is_public: true,
  } as ClubEvent);

  /** The confirmation or update email to the person who sent the invitation (after the fixture saves) */
  const emailFriendly = async (action: 'confirm' | 'update', inquiryId: string, matchId: string, name: string, expect?: Record<string, string>) => {
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/admin/friendlies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ action, clubId: club.id, inquiryId, matchId, expect, senderName: user?.full_name || `${club.name} Committee` }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.inquiry) applyInquiryRow(data.inquiry);
      if (!res.ok) showToast(data.error || `The email to ${name} didn’t go. Try saving again.`);
      else if (action === 'update' && !data.sent) return;
      else showToast(data.emailed
        ? `${action === 'confirm' ? 'Confirmation' : 'Update'} emailed to ${name}.`
        : `Saved, but email isn’t set up for your club yet, so ${name} wasn’t emailed. It’s in the Inbox to send yourself.`);
    } catch {
      showToast(`The email to ${name} didn’t go. Check your connection.`);
    }
  };

  /** The game on both clubs' sites: offered to the club the invitation came from (after the fixture saves) */
  const offerFixture = async (inquiryId: string, matchId: string, theirClub: string) => {
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/admin/friendlies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ action: 'offer', clubId: club.id, inquiryId, matchId }),
      });
      const data = await res.json().catch(() => ({}));
      showToast(res.ok ? `Offered to ${theirClub}. Their admins can add it to their fixtures.` : data.error || `It couldn’t be offered to ${theirClub}.`);
    } catch {
      showToast(`It couldn’t be offered to ${theirClub}. Check your connection.`);
    }
  };

  // Open modal for editing match
  const handleOpenEditModal = (m: Match) => {
    setEditingMatchId(m.id);
    clearOpponentLink();
    if (m.opponent_club_id) { oppLoadFor.current = m.id; loadOpponentLink(m); }
    setFromInvitation(null);
    let parsedDate = '';
    let parsedTime = m.match_time || '15:00';
    try {
      const dt = new Date(m.match_date);
      if (!isNaN(dt.getTime())) {
        // The club's own calendar day: a 9am kick-off in Sydney is still the previous day in UTC.
        // Date-only values (cup fixtures keep the time in match_time) are already that day.
        const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(m.match_date);
        parsedDate = dateOnly ? m.match_date : todayIso(dt);
        if (!m.match_time && !dateOnly) {
          parsedTime = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
        }
      }
    } catch {
      parsedDate = defaultDate;
    }

    setForm({
      title: m.title || '',
      match_type: m.match_type || (m.competition.toLowerCase().includes('cup') ? 'tournament' : 'friendly'),
      opponent_name: m.opponent_name || (m.is_club_home ? m.away_team_name : m.home_team_name) || '',
      opponent_short_name: m.opponent_short_name || '',
      is_club_home: m.is_club_home,
      match_date: parsedDate,
      match_time: parsedTime,
      // A blank venue stays blank, so saving doesn't move an away or cup game to our ground
      venue: m.venue || '',
      match_flyer_url: m.match_flyer_url || '',
      description: m.description || '',
      meet_time: m.meet_time || '',
      kit: m.kit || '',
      competition: m.competition || (m.match_type === 'internal' ? 'Intra-Squad Match' : 'Club Friendly'),
      season: m.season || activeSeason?.name || defaultSeasonLabel(),
      status: m.status || 'upcoming',
      is_completed: m.status === 'completed',
      featured_on_hero: !!m.featured_on_hero,
      door_qr_checkin_enabled: m.door_qr_checkin_enabled ?? true,
      alerts_muted: !!m.alerts_muted,
      home_score: m.home_score ?? 0,
      away_score: m.away_score ?? 0,
      team_id: m.team_id || mainTeamId,
      ground_id: m.ground_id || '',
      pitch_label: m.pitch_label || '',
      // A game whose length differs from its team's opens on its own length
      half_text: validHalfMinutes(m.half_minutes) ? String(m.half_minutes) : '',
      half_custom: validHalfMinutes(m.half_minutes) !== null
        && validHalfMinutes(m.half_minutes) !== validHalfMinutes(teams.find(t => t.id === (m.team_id || mainTeamId))?.half_minutes),
      // Keep the crest the opponent already has (it used to go back to the plain shield on every edit)
      opponent_logo: opponentLogoOf(m),
      event_id: m.event_id || '',
      tournament_stage: m.event_id ? m.tournament_stage || '' : '',
    });
    editOpenedWithRef.current = { status: m.status || 'upcoming', home_score: m.home_score ?? 0, away_score: m.away_score ?? 0 };
    setEditOpenedAt({ match_date: parsedDate, match_time: parsedTime, venue: m.venue || '', status: m.status || 'upcoming' });
    setEmailVisitor(true);
    setIsFormModalOpen(true);
  };

  // A fixture opened from the calendar (?open=<id>): shown in the list, and in the form for people who can edit
  useOpenItem(clubMatches, m => { if (canAddMatch && !m.tournament_id) handleOpenEditModal(m); });

  // Quick Preset Handlers for Internal Match Type
  // A cup or league name sets the match type to go with it (an intra-squad game keeps its own setup)
  const withCompetition = (f: typeof form, competition: string): typeof form => {
    const hint = matchTypeForCompetition(competition);
    return f.match_type !== 'internal' && (hint === 'friendly' || hint === 'tournament')
      ? { ...f, competition, match_type: hint }
      : { ...f, competition };
  };

  const handleInternalPreset = (presetName: string, shortName: string) => {
    setForm(prev => ({
      ...prev,
      match_type: 'internal',
      opponent_name: presetName,
      opponent_short_name: shortName,
      title: `${club.name} Intra-Squad: First Team vs ${presetName}`,
      competition: 'Intra-Squad Friendly',
      is_club_home: true,
      venue: club.stadium_name || prev.venue
    }));
  };

  const newMatchFormat = (teamId: string | null): MatchFormat | undefined => {
    const format = teams.find(t => t.id === teamId)?.match_format;
    return format === '7v7' || format === '9v9' ? format : undefined;
  };

  // Half length (migration 20261151): a fixture follows its team's usual length unless the admin
  // changes it for this game. Hidden, and never sent, until the database has the column.
  const halfReady = useHalfLengthReady();
  // Meet time and kit (migration 20261164): hidden, and never sent, until the database has the columns
  const detailsReady = useMatchdayDetailsReady();
  const eventsReady = useEventFixturesReady();
  const opponentClubReady = useOpponentClubReady();
  // Events a fixture can be part of: newest first, so this season's cup is at the top
  const linkableEvents = useMemo(
    () => events.filter(e => e.club_id === club.id).sort((a, b) => b.start_time.localeCompare(a.start_time)),
    [events, club.id]
  );
  const formTeamId = (form: { match_type: Match['match_type']; team_id: string }) =>
    isTeamFixture({ match_type: form.match_type }) ? (form.team_id || mainTeamId || null) : null;
  const teamHalfOf = (teamId: string | null) => validHalfMinutes(teams.find(t => t.id === teamId)?.half_minutes);
  /** The length a game falls back to with no team length: its format's usual one */
  const usualHalfOf = (teamId: string | null, editingFormat?: string | null) =>
    DEFAULT_HALF_MINUTES[editingFormat || newMatchFormat(teamId) || '11v11'] ?? 45;

  // The club's games and events, to say whether the team already has something on the picked day
  const calendar = useMemo(() => calendarFor({ clubId: club.id, matches: clubMatches, events, clubTeams }), [club.id, clubMatches, events, clubTeams]);

  // Editing a fixture the visitor was sent: did something they'd need to know about change?
  const opened = editOpenedAt;
  const visitorChange = !!editingMatchId && !!opened && (
    opened.match_date !== form.match_date || opened.match_time !== form.match_time
    || opened.venue.trim() !== form.venue.trim()
    || (form.status !== opened.status && (form.status === 'cancelled' || form.status === 'postponed'))
  );
  const linkedForEdit = editingMatchId ? invitationOf(editingMatchId) : undefined;
  const showUpdateEmail = !!linkedForEdit && !!editingMatchId && wasEmailed(linkedForEdit, editingMatchId) && visitorChange;

  // Submit Match Form (Create or Update)
  const handleSubmitMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    // Sanitize user inputs
    const cleanTitle = form.title.replace(/<[^>]*>?/gm, '').trim();
    const cleanOpponent = form.opponent_name.replace(/<[^>]*>?/gm, '').trim();
    // Left blank: the opponent's initials ("Lakeside Lions" is LL)
    const cleanOpponentShort = (form.opponent_short_name.replace(/<[^>]*>?/gm, '').trim()
      || cleanOpponent.split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 4)
      || cleanOpponent.slice(0, 3)).toUpperCase().slice(0, 8);
    // An empty venue falls back to the cup's venue for a cup game, else the home ground only for home games
    const linkedEvent = form.event_id ? events.find(e => e.id === form.event_id) : undefined;
    const cleanVenue = form.venue.replace(/<[^>]*>?/gm, '').trim()
      || (linkedEvent ? linkedEvent.location || '' : form.is_club_home ? club.stadium_name : '');
    const cleanDescription = form.description.replace(/<[^>]*>?/gm, '').trim();
    const cleanKit = form.kit.replace(/<[^>]*>?/gm, '').trim().slice(0, 80);
    const cleanCompetition = form.competition.replace(/<[^>]*>?/gm, '').trim() || (form.match_type === 'internal' ? 'Intra-Squad Match' : form.match_type === 'tournament' ? 'Cup Tournament' : 'Club Friendly');

    if (!cleanOpponent) {
      showToast('Please provide an opponent name or internal squad name.');
      return;
    }

    // This game's own half length, when the admin changed it; out of range stays in the form
    const halfTyped = parseHalfMinutes(form.half_text);
    if (halfReady && form.half_custom && !halfTyped.empty && halfTyped.minutes === null) {
      document.getElementById('form-half')?.focus();
      return;
    }

    const homeTeam = form.is_club_home ? club.name : cleanOpponent;
    const awayTeam = form.is_club_home ? cleanOpponent : club.name;
    // The crest that came with a friendly invitation is uploaded now, so the fixture keeps a real image
    let opponentLogo = form.opponent_logo;
    if (opponentLogo.startsWith('data:')) {
      const file = crestFile(opponentLogo);
      setSaving(true);
      try {
        opponentLogo = file ? await uploadImage(file, { folder: 'crests', clubId: club.id, maxDimension: 256 }) : '';
      } catch {
        opponentLogo = '';
        showToast('Their crest couldn’t be uploaded, so the fixture shows the plain shield. You can add it later.');
      } finally {
        setSaving(false);
      }
    }
    // The opponent has no crest on file: show the neutral shield, not a stock photo
    const homeLogo = form.is_club_home ? (club.logo_url || '') : (opponentLogo || DEFAULT_CREST);
    const awayLogo = form.is_club_home ? (opponentLogo || DEFAULT_CREST) : (club.logo_url || '');

    // Combine date and time to ISO string
    let combinedDateIso = new Date().toISOString();
    try {
      const [year, month, day] = form.match_date.split('-').map(Number);
      const [hours, minutes] = (form.match_time || '15:00').split(':').map(Number);
      const dateObj = new Date(year, (month || 1) - 1, day || 1, hours || 0, minutes || 0);
      combinedDateIso = dateObj.toISOString();
    } catch {
      combinedDateIso = new Date(Date.now() + 3 * 86400000).toISOString();
    }

    const resolvedStatus: MatchStatus = form.status;
    // Internal matches are between the club's own sides, not one team
    const teamId = isTeamFixture({ match_type: form.match_type }) ? (form.team_id || mainTeamId || null) : null;
    const homeScore = Number(form.home_score) || 0;
    const awayScore = Number(form.away_score) || 0;
    // The ground guide link: sent only when set or changed (the picker only appears once the
    // database has these columns, so a club that hasn't run the migration never sends them)
    const groundId = form.ground_id || null;
    const pitchLabel = groundId ? form.pitch_label || null : null;
    // Changed for this game: its own length (empty = the usual one); otherwise the team's
    const halfMinutes = form.half_custom ? (halfTyped.empty ? null : halfTyped.minutes) : teamHalfOf(teamId);

    const cupStage = form.event_id && isKoStage(form.tournament_stage) ? form.tournament_stage : null;
    // The opponent's club on itsfootball.club (never for a game between our own sides)
    const linkedClub = opponentClubReady && form.match_type !== 'internal' ? oppClub : null;
    const linkedTeam = linkedClub ? oppTeamId : null;
    const invitedByClub = !!(fromInvitation && inquiries.find(i => i.id === fromInvitation.id)?.visitor_club_id);
    const offerNow = !!linkedClub && offerLinked && !oppOffer && !invitedByClub;
    if (editingMatchId) {
      // Update existing fixture - PRESERVE status & scores
      const opened = editOpenedWithRef.current || { status: resolvedStatus, home_score: homeScore, away_score: awayScore };
      const editingMatch = clubMatches.find(x => x.id === editingMatchId);
      updateMatch(editingMatchId, {
        title: cleanTitle || `${homeTeam} vs ${awayTeam}`,
        match_type: form.match_type,
        opponent_name: cleanOpponent,
        opponent_short_name: cleanOpponentShort,
        competition: cleanCompetition,
        season: form.season,
        home_team_name: homeTeam,
        away_team_name: awayTeam,
        home_team_logo: homeLogo,
        away_team_logo: awayLogo,
        is_club_home: form.is_club_home,
        match_date: combinedDateIso,
        match_time: form.match_time,
        venue: cleanVenue,
        match_flyer_url: form.match_flyer_url,
        description: cleanDescription,
        featured_on_hero: form.featured_on_hero,
        door_qr_checkin_enabled: form.door_qr_checkin_enabled,
        ...(form.alerts_muted !== !!editingMatch?.alerts_muted ? { alerts_muted: form.alerts_muted } : {}),
        ...(teamId !== (editingMatch?.team_id ?? null) ? { team_id: teamId } : {}),
        ...(groundId !== (editingMatch?.ground_id ?? null) ? { ground_id: groundId } : {}),
        ...(pitchLabel !== (editingMatch?.pitch_label ?? null) ? { pitch_label: pitchLabel } : {}),
        ...(halfReady && halfMinutes !== validHalfMinutes(editingMatch?.half_minutes) ? { half_minutes: halfMinutes } : {}),
        ...(detailsReady && form.meet_time !== (editingMatch?.meet_time || '') ? { meet_time: form.meet_time } : {}),
        ...(detailsReady && cleanKit !== (editingMatch?.kit || '') ? { kit: cleanKit } : {}),
        ...(eventsReady && (form.event_id || null) !== (editingMatch?.event_id || null) ? { event_id: form.event_id || null } : {}),
        ...(opponentClubReady && (linkedClub?.id ?? null) !== (editingMatch?.opponent_club_id ?? null) ? { opponent_club_id: linkedClub?.id ?? null } : {}),
        ...(opponentClubReady && linkedTeam !== (editingMatch?.opponent_team_id ?? null) ? { opponent_team_id: linkedTeam } : {}),
        // A cup game's round; never touches a hosted tournament's games
        ...(eventsReady && !editingMatch?.tournament_id && cupStage !== (editingMatch?.tournament_stage || null) ? { tournament_stage: cupStage } : {}),
        // Only what the admin actually changed: the live match centre may have moved the score or
        // status on since this form was opened, and re-sending the old values would undo that
        ...(resolvedStatus !== opened.status ? { status: resolvedStatus } : {}),
        ...(homeScore !== opened.home_score ? { home_score: homeScore } : {}),
        ...(awayScore !== opened.away_score ? { away_score: awayScore } : {}),
        ...(resolvedStatus === 'completed' && opened.status !== 'completed' ? { period: 'full_time' } : {}),
      });
      showToast(`Updated fixture: ${cleanTitle || cleanOpponent}.${form.alerts_muted ? ' Followers weren’t notified.' : ''}`);
      if (offerNow && linkedClub) offerToLinkedClub(editingMatchId, linkedClub.name);
      // They were sent this fixture: tell them about a new date, time or ground, or that it's off
      const linked = invitationOf(editingMatchId);
      if (linked && emailVisitor && wasEmailed(linked, editingMatchId) && visitorChange) {
        emailFriendly('update', linked.id, editingMatchId, linked.sender_name, {
          match_date: combinedDateIso, match_time: form.match_time, venue: cleanVenue, status: resolvedStatus,
        });
      }
    } else {
      // Add new match
      const created = addMatch({
        club_id: club.id,
        title: cleanTitle || `${homeTeam} vs ${awayTeam}`,
        match_type: form.match_type,
        opponent_name: cleanOpponent,
        opponent_short_name: cleanOpponentShort,
        competition: cleanCompetition,
        season: form.season,
        home_team_name: homeTeam,
        away_team_name: awayTeam,
        home_team_logo: homeLogo,
        away_team_logo: awayLogo,
        is_club_home: form.is_club_home,
        match_date: combinedDateIso,
        match_time: form.match_time,
        venue: cleanVenue,
        match_flyer_url: form.match_flyer_url,
        description: cleanDescription,
        status: resolvedStatus,
        featured_on_hero: form.featured_on_hero,
        door_qr_checkin_enabled: form.door_qr_checkin_enabled,
        home_score: resolvedStatus === 'upcoming' ? 0 : homeScore,
        away_score: resolvedStatus === 'upcoming' ? 0 : awayScore,
        current_minute: 0,
        added_time: 0,
        period: resolvedStatus === 'completed' ? 'full_time' : 'pre_match',
        team_id: teamId,
        ...(groundId ? { ground_id: groundId, pitch_label: pitchLabel } : {}),
        // Youth teams play small-sided: start their fixtures in the team's format
        ...(newMatchFormat(teamId) ? { match_format: newMatchFormat(teamId) } : {}),
        // The team's usual half length (or this game's own), so the clock and minutes played follow it
        ...(halfReady && halfMinutes !== null ? { half_minutes: halfMinutes } : {}),
        ...(detailsReady && form.meet_time ? { meet_time: form.meet_time } : {}),
        ...(detailsReady && cleanKit ? { kit: cleanKit } : {}),
        ...(eventsReady && form.event_id ? { event_id: form.event_id } : {}),
        ...(eventsReady && cupStage ? { tournament_stage: cupStage } : {}),
        ...(linkedClub ? { opponent_club_id: linkedClub.id, opponent_team_id: linkedTeam } : {}),
      });
      if (offerNow && linkedClub) offerToLinkedClub(created.id, linkedClub.name);
      if (fromInvitation) {
        // A return fixture leaves the invitation linked to the first game
        const item = inquiries.find(i => i.id === fromInvitation.id);
        if (!item?.match_id) updateInquiry(fromInvitation.id, { match_id: created.id });
        if (emailVisitor) emailFriendly('confirm', fromInvitation.id, created.id, fromInvitation.senderName);
        if (offerToThem && item?.visitor_club_id) offerFixture(fromInvitation.id, created.id, fromInvitation.details.their_club);
        setFromInvitation(null);
      }
      showToast(`Scheduled new match: ${created.title || cleanOpponent}`);
    }

    setIsFormModalOpen(false);
  };

  // Full time: the result is only published with a score typed in (a one-tap "completed" used to post a 0-0)
  const [resultMatch, setResultMatch] = useState<Match | null>(null);
  const [resultScore, setResultScore] = useState({ ours: '', theirs: '' });
  const openResult = (m: Match) => {
    const ours = m.is_club_home ? m.home_score : m.away_score;
    const theirs = m.is_club_home ? m.away_score : m.home_score;
    // Scores logged in Match Centre are kept; a game nobody scored starts blank
    const logged = m.status === 'live' || m.status === 'halftime' || !!(m.home_score || m.away_score);
    setResultScore({ ours: logged ? String(ours ?? 0) : '', theirs: logged ? String(theirs ?? 0) : '' });
    setResultMatch(m);
  };
  const saveResult = () => {
    if (!resultMatch) return;
    const ours = Number(resultScore.ours), theirs = Number(resultScore.theirs);
    updateMatch(resultMatch.id, {
      status: 'completed',
      period: 'full_time',
      home_score: resultMatch.is_club_home ? ours : theirs,
      away_score: resultMatch.is_club_home ? theirs : ours,
    });
    showToast(`Result saved: ${club.name} ${ours} - ${theirs} ${resultMatch.opponent_name || ''}`.trim());
    setResultMatch(null);
  };

  // Back to Upcoming (a result entered by mistake): asks first, since it takes the result off the public site
  const handleMarkUpcoming = async (m: Match) => {
    const ok = await confirmAction({
      title: 'Move back to upcoming?',
      message: 'The result comes off the public Results list until it is entered again.',
      confirmLabel: 'Move to upcoming',
    });
    if (!ok) return false;
    updateMatch(m.id, { status: 'upcoming', period: 'pre_match' });
    showToast(`Restored "${m.title || m.opponent_name || 'Match'}" to Upcoming Fixtures.`);
    return true;
  };
  // The fixture open in the edit form; a finished one gets the "already completed" notice and its after-match tools
  const editingMatch = editingMatchId ? clubMatches.find(x => x.id === editingMatchId) : undefined;
  const editingCompleted = editingMatch?.status === 'completed';

  // 1-Click Hero Slider Pin Toggle
  const handleToggleHeroSlider = (m: Match) => {
    const nextFeatured = !m.featured_on_hero;
    updateMatch(m.id, { featured_on_hero: nextFeatured });
    if (nextFeatured) {
      showToast(`Spotlighted "${m.title || m.opponent_name || 'Match'}" on Home Page Hero Slider!`);
    } else {
      showToast(`Removed "${m.title || m.opponent_name || 'Match'}" from Hero Slider.`);
    }
  };

  // 1-Click Delete Confirmation
  const handleDeleteMatch = async (m: Match) => {
    if (await confirmAction({ title: `Delete fixture "${m.title || m.opponent_name || m.home_team_name}"?`, message: 'This cannot be undone.', confirmLabel: 'Delete fixture', danger: true })) {
      deleteMatch(m.id);
      showToast(`Deleted fixture record.`);
    }
  };

  // Filtered Matches Calculation
  const filteredMatches = useMemo(() => {
    return clubMatches.filter(m => {
      // Status filter
      if (statusTab === 'upcoming' && m.status !== 'upcoming') return false;
      if (statusTab === 'completed' && m.status !== 'completed') return false;
      if (statusTab === 'live' && m.status !== 'live' && m.status !== 'halftime') return false;

      // Type filter
      if (typeFilter !== 'ALL') {
        if ((m.match_type || 'friendly') !== typeFilter) return false;
      }

      // Season filter
      if (seasonFilter !== 'ALL') {
        if (m.season !== seasonFilter) return false;
      }

      // Team filter
      if (multiTeam && teamFilter !== 'ALL' && teamOfMatch(m, clubTeams)?.id !== teamFilter) return false;

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = m.title?.toLowerCase().includes(q);
        const matchesOpponent = m.opponent_name?.toLowerCase().includes(q) || m.away_team_name.toLowerCase().includes(q) || m.home_team_name.toLowerCase().includes(q);
        const matchesVenue = m.venue.toLowerCase().includes(q);
        const matchesComp = m.competition.toLowerCase().includes(q);
        if (!matchesTitle && !matchesOpponent && !matchesVenue && !matchesComp) return false;
      }

      return true;
    }).sort((a, b) =>
      // Games still to play first (next one at the top), then results newest first
      Number(isAhead(b)) - Number(isAhead(a)) || (isAhead(a) ? kickoff(a) - kickoff(b) : kickoff(b) - kickoff(a)));
  }, [clubMatches, statusTab, typeFilter, seasonFilter, searchQuery, multiTeam, teamFilter, clubTeams]);

  // Counts for KPI Cards
  const totalCount = clubMatches.length;
  const upcomingCount = clubMatches.filter(m => m.status === 'upcoming').length;
  const completedCount = clubMatches.filter(m => m.status === 'completed').length;
  const liveCount = clubMatches.filter(m => m.status === 'live' || m.status === 'halftime').length;
  const heroFeaturedCount = clubMatches.filter(m => m.featured_on_hero).length;
  const qrEnabledCount = clubMatches.filter(m => m.door_qr_checkin_enabled).length;

  // Only one of the QR modal / gate poster is open at a time
  const doorMatch = qrModalMatch || printPosterMatch;
  const doorCheckinUrl = useDoorCheckinUrl(doorMatch ? `/${club.slug}/match/${doorMatch.id}/checkin` : null, doorMatch?.id);

  return (
    <div style={{ paddingBottom: '4rem' }}>
      {/* Toast Notification */}
      {toastMessage && (
        <div role="status" className="admin-save-toast">
          <CheckCircle2 size={18} aria-hidden="true" />
          <span>{toastMessage}</span>
        </div>
      )}

      <div className="admin-head">
        <div>
          <h1>Fixtures</h1>
          <p>Add fixtures, design match flyers, feature a match on the home page and set up QR check-in at the gate. Season {activeSeason?.name || defaultSeasonLabel()}.</p>
        </div>

        <div className="admin-head-actions">
          <Link
            href={`/${club.slug}/admin/match-center`}
            className="btn btn-secondary"
          >
            <Radio size={16} aria-hidden="true" />
            <span>Match Centre</span>
          </Link>

          <button
            onClick={() => handleOpenAddModal()}
            className="btn btn-primary"
          >
            <Plus size={18} aria-hidden="true" />
            <span>Add a fixture</span>
          </button>
        </div>
      </div>

      {/* On a phone the five tiles are one line, so the fixtures start on the first screen */}
      <p className="admin-kpi-line text-meta">
        {totalCount} fixtures, <strong style={{ color: 'var(--club-ink)' }}>{upcomingCount} upcoming</strong>, {completedCount} played
        {heroFeaturedCount > 0 && <>, {heroFeaturedCount} on home page</>}
        {qrEnabledCount > 0 && <>, {qrEnabledCount} with door QR</>}
      </p>

      <div className="admin-panel admin-dash-figures-wrap admin-kpi-grid" style={{ marginBottom: 'var(--space-lg)' }}>
        <dl className="admin-dash-figures">
          <div><dt>Fixtures</dt><dd>{totalCount}</dd></div>
          <div><dt>Coming up</dt><dd>{upcomingCount}</dd><span className="admin-note">On the public site</span></div>
          <div><dt>Played</dt><dd>{completedCount}</dd></div>
          <div><dt>On the home page</dt><dd>{heroFeaturedCount}</dd></div>
          <div><dt>Door QR on</dt><dd>{qrEnabledCount}</dd></div>
        </dl>
      </div>

      {/* Filter and Search Bar */}
      <div className="admin-toolbar">
        <div className="admin-chips" role="group" aria-label="Show">
          {(['all', 'upcoming', 'completed', 'live'] as const).map(tab => (
            <button data-view-ok type="button" className="admin-chip"
              key={tab}
              aria-pressed={statusTab === tab}
              onClick={() => setStatusTab(tab)}
            >
              {tab === 'all' ? 'All' : tab === 'upcoming' ? 'Coming up' : tab === 'completed' ? 'Played' : <>Live <span className="num">{liveCount}</span></>}
            </button>
          ))}
        </div>

        {/* Filters and Search Input */}
        <div className="admin-toolbar-end">
          {/* Match Type Dropdown */}
          <select data-view-ok aria-label="Match type"
            value={typeFilter}
            onChange={e => setTypeFilter(e.target.value)}
            className="form-input"
          >
            <option value="ALL">All match types</option>
            <option value="internal">Internal, within the squad</option>
            <option value="friendly">League or friendly</option>
            <option value="tournament">Tournament or cup</option>
          </select>

          {/* Team Dropdown */}
          {multiTeam && (
            <select data-view-ok aria-label="Team"
              value={teamFilter}
              onChange={e => setTeamFilter(e.target.value)}
              className="form-input"
              >
              <option value="ALL">All teams</option>
              {teams.map(t => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          )}

          {/* Season Dropdown */}
          <select data-view-ok aria-label="Season"
            value={seasonFilter}
            onChange={e => setSeasonFilter(e.target.value)}
            className="form-input"
          >
            <option value="ALL">All seasons</option>
            {clubSeasons.map(s => (
              <option key={s.id} value={s.name}>{s.name} {s.is_current ? '(active)' : ''}</option>
            ))}
          </select>

          <div style={{ position: 'relative', minWidth: 'min(220px, 100%)', flex: '1 1 220px' }}>
            <Search size={14} aria-hidden="true" style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input data-view-ok aria-label="Search fixtures"
              type="text"
              placeholder="Search fixtures"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="form-input"
              style={{ width: '100%', paddingLeft: '2.2rem' }}
            />
          </div>
        </div>
      </div>

      {/* Matches Grid / List */}
      {filteredMatches.length === 0 ? (
        <div className="admin-panel admin-empty">
          <h2 style={{ margin: 0, fontSize: 'var(--text-md)', fontWeight: 600, color: 'var(--color-ink)' }}>No fixtures here</h2>
          <p style={{ margin: 0 }}>
            {searchQuery || statusTab !== 'all' || typeFilter !== 'ALL'
              ? 'Nothing matches these filters. Clear the search or pick another filter.'
              : 'Add your first fixture or friendly.'}
          </p>
          <button type="button" onClick={() => handleOpenAddModal()} className="btn btn-primary btn-sm">
            <Plus size={14} aria-hidden="true" />
            Add a fixture
          </button>
        </div>
      ) : (
        <div className="stack">
          {filteredMatches.map((m, i) => {
            // "Coming up" / "Played" headings where the list changes over
            const heading = statusTab === 'all' && (i === 0 || isAhead(filteredMatches[i - 1]) !== isAhead(m))
              ? (isAhead(m) ? 'Coming up' : 'Played')
              : null;
            const isCompleted = m.status === 'completed';
            const isLive = m.status === 'live' || m.status === 'halftime';
            // Cup games are scored and scheduled on their tournament page: editing names, deleting or
            // completing them here would break the standings and the bracket
            const cupHref = m.tournament_id ? `/${club.slug}/admin/tournaments/${m.tournament_id}` : null;
            const matchType = m.match_type || 'friendly';

            const result = isCompleted ? clubResult(m) : null;
            const when = hasKickoffTime(m) ? m.match_date : `${m.match_date?.slice(0, 10)}T12:00:00`;

            return (
              <React.Fragment key={m.id}>
              {heading && <h2 className="admin-fixture-heading">{heading}</h2>}
              <div
                data-item-id={m.id}
                className={`glass-panel admin-match-card-grid${m.match_flyer_url ? '' : ' admin-match-card-dated'}`}
                style={{
                  padding: '1.25rem',
                  borderRadius: 'var(--radius-lg)',
                  border: isLive ? '1px solid var(--color-danger)' : '1px solid var(--border-subtle)',
                  position: 'relative'
                }}
              >
                {/* No flyer: a date tile (as on the public fixture list) instead of an empty placeholder */}
                {!m.match_flyer_url ? (
                  <div className="admin-match-date">
                    <div className="fixture-row-date" aria-hidden="true">
                      <span className="fixture-row-dow"><LocalTime value={when} options={{ weekday: 'short' }} /></span>
                      <span className="fixture-row-day"><LocalTime value={when} options={{ day: 'numeric' }} /></span>
                      <span className="fixture-row-month"><LocalTime value={when} options={{ month: 'short' }} /></span>
                    </div>
                    <span className="admin-match-date-type">{matchType}{m.is_club_home ? ', home' : ''}</span>
                  </div>
                ) : (
                <div
                  className="match-flyer-thumb"
                  data-theme="dark" style={{
                    height: '100px',
                    borderRadius: 'var(--radius-md)',
                    overflow: 'hidden',
                    position: 'relative',
                    background: 'var(--color-scrim)',
                    border: '1px solid var(--border-subtle)'
                  }}
                >
                  <CoverImage
                    src={m.match_flyer_url}
                    alt={m.title || 'Match Flyer'}
                    crestUrl={club.logo_url}
                    style={{ width: '100%', height: '100%' }}
                  />
                  <div
                    data-theme="dark" style={{
                      position: 'absolute',
                      top: '6px',
                      left: '6px',
                      padding: '2px 6px',
                      borderRadius: '4px',
                      background: 'var(--color-scrim)',
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      color: 'var(--color-print)'
                    }}
                  >
                    {matchType}
                  </div>
                  {m.is_club_home && (
                    <div
                      style={{
                        position: 'absolute',
                        bottom: '6px',
                        left: '6px',
                        padding: '2px 6px',
                        borderRadius: '4px',
                        background: 'var(--club-primary)',
                        fontSize: '0.7rem',
                        fontWeight: 800,
                        color: 'var(--color-on-accent)'
                      }}
                    >
                      Home
                    </div>
                  )}
                </div>
                )}

                {/* Match Details */}
                <div className="min-w-0">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.35rem' }}>
                    <span style={{ fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--color-accent-ink)' }}>
                      {m.competition}
                    </span>
                    {multiTeam && (() => {
                      const team = teamOfMatch(m, clubTeams);
                      return team ? (
                        <span className="badge" style={{ fontSize: '0.7rem', background: `color-mix(in oklab, ${team.color || club.primary_color} 14%, transparent)`, color: 'var(--text-primary)', border: `1px solid color-mix(in oklab, ${team.color || club.primary_color} 40%, transparent)` }}>
                          {teamLabel(team)}
                        </span>
                      ) : null;
                    })()}
                    {m.season && (
                      <span className="admin-pill">
                        {m.season}
                      </span>
                    )}

                    {/* Status Badge */}
                    {m.status === 'live' ? (
                      <span className="admin-pill is-danger"><Radio size={10} aria-hidden="true" /> Live, <LiveMinute match={m} />&prime;</span>
                    ) : m.status === 'halftime' ? (
                      <span className="admin-pill is-warn"><Clock size={10} aria-hidden="true" /> Half-time</span>
                    ) : isCompleted ? (
                      <span className="admin-pill">Played</span>
                    ) : m.status === 'postponed' ? (
                      <span className="admin-pill is-warn">Postponed</span>
                    ) : m.status === 'cancelled' ? (
                      <span className="admin-pill is-danger">Cancelled</span>
                    ) : (
                      <span className="admin-pill is-ok">Coming up</span>
                    )}

                    {m.featured_on_hero && (
                      <span className="admin-pill"><Star size={10} aria-hidden="true" /> On the home page</span>
                    )}

                    {m.linked_match_id && (
                      <span className="admin-pill" title="This friendly is on the other club's site too, kept the same on both"><Handshake size={10} aria-hidden="true" /> On both sites</span>
                    )}

                    {m.door_qr_checkin_enabled && (
                      <span className="admin-pill"><QrCode size={10} aria-hidden="true" /> Door QR, {m.checkin_count || 0} in</span>
                    )}
                  </div>

                  <h3 style={{ fontSize: 'var(--text-lg)', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '0.4rem', overflowWrap: 'anywhere' }}>
                    {m.title ? (
                      <span>{m.title} <span style={{ color: 'var(--text-muted)', fontWeight: 500, fontSize: 'var(--text-sm)' }}>({m.home_team_name} vs {m.away_team_name})</span></span>
                    ) : (
                      `${m.home_team_name} vs ${m.away_team_name}`
                    )}
                  </h3>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    <span className="row row-inline row-tight">
                      <Calendar size={13} aria-hidden="true" />
                      {formatShortDay(m.match_date)}
                    </span>
                    <span className="row row-inline row-tight">
                      <Clock size={13} aria-hidden="true" />
                      {m.match_time ? formatClock(m.match_time) : new Date(m.match_date).toLocaleTimeString(DATE_LOCALE, { hour: 'numeric', minute: '2-digit' })}
                    </span>
                    <span className="row row-inline row-tight">
                      <MapPin size={13} aria-hidden="true" />
                      {m.venue}
                    </span>
                    {(isCompleted || isLive || (m.home_score !== undefined && m.home_score !== null && (m.home_score > 0 || m.away_score > 0))) && (
                      <span style={{ fontWeight: 600, color: 'var(--text-primary)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontVariantNumeric: 'tabular-nums' }}>
                        {result?.outcome ? <ResultChip outcome={result.outcome} /> : <Trophy size={13} aria-hidden="true" />}
                        {m.home_score ?? 0} to {m.away_score ?? 0}
                      </span>
                    )}
                  </div>

                  {m.description && (
                    <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.4rem', lineClamp: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {m.description}
                    </p>
                  )}
                </div>

                {/* Operations & Quick Actions */}
                <div className="match-card-actions" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', minWidth: 'min(100%, 170px)' }}>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    {/* Hero Slider Feature Toggle */}
                    <button
                      type="button"
                      onClick={() => handleToggleHeroSlider(m)}
                      aria-pressed={!!m.featured_on_hero}
                      title={m.featured_on_hero ? 'Take it off the home page' : 'Feature it on the home page'}
                      className="btn btn-secondary btn-sm"
                      style={{ flex: 1 }}
                    >
                      <Star size={13} aria-hidden="true" fill={m.featured_on_hero ? 'currentColor' : 'none'} />
                      <span>{m.featured_on_hero ? 'Featured' : 'Feature'}</span>
                    </button>

                    {/* Door QR Modal Button */}
                    <button
                      type="button"
                      onClick={() => setQrModalMatch(m)}
                      title="Show the door check-in QR code"
                      className="btn btn-secondary btn-sm"
                    >
                      <QrCode size={13} aria-hidden="true" />
                      <span>Door QR</span>
                    </button>
                  </div>

                  {/* Matchday / result graphic for Instagram, Facebook and WhatsApp */}
                  <MatchShareButton
                    {...shareProps(m)}
                    post={{
                      to: socialTarget,
                      page: socialAccount?.page,
                      disabled: !socialsConnected,
                      onPost: async image => {
                        const matchUrl = club.custom_domain
                          ? `https://${club.custom_domain}/match/${m.slug || m.id}`
                          : `${SITE_URL}${matchPath(club.slug, m)}`;
                        const scoreLine =
                          isCompleted && !publicScoreHidden(m, clubTeams)
                            ? `${m.home_team_name} ${m.home_score ?? 0} – ${m.away_score ?? 0} ${m.away_team_name}`
                            : `${m.home_team_name} vs ${m.away_team_name}`;
                        const caption = [
                          `⚽ ${scoreLine}`,
                          m.competition ? m.competition : '',
                          club.name,
                          matchUrl,
                        ].filter(Boolean).join('\n');
                        const res = await publishSocial({
                          clubId: club.id,
                          key: makeSocialPostKey('match', m.id),
                          caption,
                          by: user?.full_name || '',
                          image,
                        });
                        return { note: publishSummary(res), ok: res.status === 'shared', result: res };
                      },
                    }}
                    trigger={open => (
                      <button
                        type="button"
                        onClick={open}
                        title="Make a story or post graphic for Instagram, Facebook and WhatsApp"
                        className="btn btn-secondary btn-sm"
                      >
                        <Share2 size={13} aria-hidden="true" />
                        <span>{isCompleted && !publicScoreHidden(m, clubTeams) ? 'Share the result' : 'Share matchday'}</span>
                      </button>
                    )}
                  />

                  {/* Printable matchday poster (A5 to A3, Story, Post) with a QR to the match page */}
                  {!cupHref && !isCompleted && m.status !== 'cancelled' && m.match_type !== 'internal' && (
                    <button type="button" onClick={() => setPosterMatch(m)} className="btn btn-secondary btn-sm"
                      title="Print a poster for the ground, or download it for socials">
                      <Printer size={13} aria-hidden="true" />
                      <span>Matchday poster</span>
                    </button>
                  )}
                  {/* A friendly from an invitation, played: the reverse game, home and away swapped */}
                  {!cupHref && canAddMatch && m.match_type === 'friendly' && isCompleted && invitationOf(m.id) && (
                    <button type="button" onClick={() => handleReturnFixture(m)} className="btn btn-secondary btn-sm"
                      title="Make the reverse game, with home and away swapped">
                      <Repeat2 size={13} aria-hidden="true" />
                      <span>Return fixture</span>
                    </button>
                  )}

                  {/* Result: only once kickoff has passed, and it asks for the score. A played match is
                      corrected in the edit form ("Mark as not played" lives there too) */}
                  {!cupHref && canAddMatch && isCompleted && <button
                    type="button"
                    onClick={() => handleOpenEditModal(m)}
                    className="btn btn-secondary btn-sm"
                  >
                    <Edit2 size={13} aria-hidden="true" />
                    <span>Edit result</span>
                  </button>}
                  {!cupHref && !isCompleted && kickoff(m) <= Date.now() && <button
                    type="button"
                    onClick={() => openResult(m)}
                    className="btn btn-secondary btn-sm"
                  >
                    <CheckCircle2 size={13} aria-hidden="true" />
                    <span>Enter result</span>
                  </button>}

                  {/* Live Controller Quick Shortcut */}
                  {isLive && (
                    <Link
                      href={`/${club.slug}/admin/match-center`}
                      className="btn btn-danger btn-sm"
                    >
                      <Radio size={13} aria-hidden="true" />
                      <span>Open Match Centre</span>
                    </Link>
                  )}

                  {/* Edit / Delete / View Links */}
                  <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'flex-end' }}>
                    <Link
                      href={matchPath(club.slug, m)}
                      target="_blank"
                      className="btn btn-secondary btn-sm"
                      title="View the public match page"
                      aria-label="View the public match page"
                      style={{ padding: '0.35rem 0.6rem' }}
                    >
                      <ExternalLink size={13} aria-hidden="true" />
                    </Link>

                    {cupHref ? (
                      <Link
                        href={cupHref}
                        className="btn btn-secondary btn-sm row"
                        title="Scores and times for cup games are set on the tournament page"
                        style={{ padding: '0.35rem 0.6rem', gap: '0.35rem' }}
                      >
                        <Trophy size={13} /> <span>Manage in tournament</span>
                      </Link>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(m)}
                          className="btn btn-secondary btn-sm"
                          title="Edit the fixture"
                          aria-label="Edit the fixture"
                          style={{ padding: '0.35rem 0.6rem' }}
                        >
                          <Edit2 size={13} aria-hidden="true" />
                        </button>

                        <button data-needs-full
                          type="button"
                          onClick={() => handleDeleteMatch(m)}
                          className="btn btn-secondary btn-sm"
                          title="Delete the fixture"
                          aria-label="Delete the fixture"
                          style={{ padding: '0.35rem 0.6rem', color: 'var(--color-danger)' }}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
              </React.Fragment>
            );
          })}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 1. ADD / EDIT MATCH FORM MODAL                                            */}
      {/* ========================================================================= */}
      {isFormModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'var(--color-scrim)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '1.5rem'
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsFormModalOpen(false);
          }}
        >
          <PopupPanel onClose={() => setIsFormModalOpen(false)} label="Fixture details"
            className="glass-panel"
            style={{
              maxWidth: 'min(780px, calc(100vw - 2rem))',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: 'clamp(1rem, 3vw, 2rem)',
              borderRadius: 'var(--radius-xl)',
              border: '1px solid var(--border-medium)',
              background: 'var(--bg-surface-elevated)'
            }}
          >
            <div className="section-head">
              <div>
                <span className="badge badge-primary" style={{ marginBottom: '0.25rem' }}>
                  {editingMatchId ? 'EDIT MATCH' : 'NEW SCHEDULED FIXTURE'}
                </span>
                <h2 style={{ fontSize: '1.6rem', fontWeight: 900, color: 'var(--text-primary)' }}>
                  {editingMatchId ? 'Update Match Details' : 'Schedule Match Fixture'}
                </h2>
              </div>
              <button type="button" aria-label="Close" className="icon-close" onClick={() => setIsFormModalOpen(false)}>
                <X size={22} aria-hidden="true" />
              </button>
            </div>

            {editingCompleted && (
              <div role="note" style={{ display: 'flex', gap: '0.65rem', alignItems: 'flex-start', padding: '0.85rem 1rem', marginBottom: '1.25rem', borderRadius: 'var(--radius-md)', background: 'var(--color-warn-wash)', border: '1px solid var(--color-warn-line)' }}>
                <AlertTriangle size={18} aria-hidden="true" color="var(--color-warn)" style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong style={{ display: 'block', color: 'var(--text-primary)' }}>This match is already marked as completed</strong>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    Full time: {editingMatch.home_team_name} {editingMatch.home_score ?? 0}–{editingMatch.away_score ?? 0} {editingMatch.away_team_name}. Changes update the public result, league table and player stats as soon as you save.
                  </span>
                </div>
              </div>
            )}

            <form onSubmit={handleSubmitMatch}>
              {editingMatchId && clubMatches.find(x => x.id === editingMatchId)?.linked_match_id && (
                <div className="fx-from" role="note">
                  <Handshake size={17} aria-hidden="true" />
                  <span>This friendly is on <b>{form.opponent_name}</b>&apos;s site too. A new date, time, ground, status or score changes there as well. Line-ups and scorers stay each club&apos;s own.</span>
                </div>
              )}
              {fromInvitation && !editingMatchId && (
                <div className="fx-from" role="note">
                  {fromInvitation.returnOf ? <Repeat2 size={17} aria-hidden="true" /> : <Handshake size={17} aria-hidden="true" />}
                  <span>
                    {fromInvitation.returnOf
                      ? <>Return fixture against <b>{opponentName(fromInvitation.details)}</b>, with home and away swapped. Pick a date, then save.</>
                      : <>Filled in from the invitation from <b>{opponentName(fromInvitation.details)}</b>. Check the details, then save.</>}
                  </span>
                </div>
              )}
              {/* Field: Match Title */}
              <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                <label className="form-label" htmlFor="form-title">
                  Match Title (Optional / Custom Headline)
                </label>
                <input
                  id="form-title"
                  type="text"
                  className="form-input"
                  placeholder="e.g. Metropolitan Super Cup Semi-Final or Pre-Season Derby"
                  value={form.title}
                  onChange={e => setForm({ ...form, title: e.target.value })}
                />
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.25rem', display: 'block' }}>
                  Custom showcase headline. If left blank, defaults to &ldquo;[Home Team] vs [Away Team]&rdquo;.
                </span>
              </div>

              {/* Field: Match Type (Internal / Friendly / Tournament) */}
              <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                <label className="form-label">
                  Match Type *
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 100px), 1fr))', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  {(['internal', 'friendly', 'tournament'] as MatchType[]).map(type => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => {
                        const newComp = type === 'internal'
                          ? 'Intra-Squad Match'
                          : type === 'tournament'
                          ? 'Cup Tournament'
                          : 'Club Friendly';
                        setForm({
                          ...form,
                          match_type: type,
                          competition: form.competition === 'Premier Regional League' || form.competition === 'Club Friendly' || form.competition === 'Intra-Squad Match' || form.competition === 'Cup Tournament' ? newComp : form.competition
                        });
                      }}
                      style={{
                        padding: '0.75rem',
                        borderRadius: 'var(--radius-md)',
                        border: form.match_type === type ? '2px solid var(--color-accent)' : '1px solid var(--border-medium)',
                        background: form.match_type === type ? 'var(--color-accent-wash)' : 'color-mix(in oklab, var(--color-sidebar) 30%, transparent)',
                        color: form.match_type === type ? 'var(--text-primary)' : 'var(--text-secondary)',
                        fontWeight: 600,
                        fontSize: '0.85rem',
                        cursor: 'pointer',
                        textTransform: 'capitalize',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.4rem',
                        transition: 'background-color 0.2s, border-color 0.2s, color 0.2s'
                      }}
                    >
                      {type === 'internal' && <Users size={15} aria-hidden="true" />}
                      {type === 'friendly' && <Shield size={15} aria-hidden="true" />}
                      {type === 'tournament' && <Trophy size={15} aria-hidden="true" />}
                      <span>{type === 'friendly' ? 'League / Friendly' : type}</span>
                    </button>
                  ))}
                </div>

                {/* Internal Type Quick Presets */}
                {form.match_type === 'internal' && (
                  <div style={{ background: 'color-mix(in oklab, var(--color-sidebar) 30%, transparent)', padding: '0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--club-ink)', marginBottom: '0.4rem' }}>
                      Intra-Club Presets:
                    </div>
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => handleInternalPreset('Blue Squad', 'BLU')}
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: '0.72rem', padding: '0.25rem 0.55rem' }}
                      >
                        Squad A vs Squad B (Blue)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInternalPreset('Reserve Team', 'RES')}
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: '0.72rem', padding: '0.25rem 0.55rem' }}
                      >
                        First Team vs Reserves
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInternalPreset('Trialists XI', 'TRL')}
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: '0.72rem', padding: '0.25rem 0.55rem' }}
                      >
                        First Team vs Trialists
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Field: Competition / League & Season */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
                <div className="form-group">
                  <label className="form-label" htmlFor="form-competition">
                    Competition / Tournament *
                  </label>
                  <input
                    id="form-competition"
                    type="text"
                    className="form-input"
                    placeholder="e.g. Club Friendly, Championship League, State Cup"
                    value={form.competition}
                    onChange={e => setForm(withCompetition(form, e.target.value))}
                    required
                  />
                  <div style={{ display: 'flex', gap: '0.35rem', marginTop: '0.4rem', flexWrap: 'wrap' }}>
                    {['Club Friendly', 'League Match', 'Cup Tournament', 'Intra-Squad'].map(preset => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setForm(withCompetition(form, preset))}
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: '0.7rem', padding: '0.15rem 0.45rem', height: 'auto' }}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="form-season">
                    Campaign Season
                  </label>
                  <select
                    id="form-season"
                    value={form.season}
                    onChange={e => setForm({ ...form, season: e.target.value })}
                    className="form-input"
                  >
                    {clubSeasons.length > 0 ? (
                      clubSeasons.map(s => (
                        <option key={s.id} value={s.name}>{s.name} {s.is_current ? '(Current)' : ''}</option>
                      ))
                    ) : (
                      <>
                        <option value={defaultSeasonLabel()}>{defaultSeasonLabel()}</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              {/* The club event this game is part of (an outside cup): it shows on the event's page */}
              {eventsReady && form.match_type !== 'internal' && linkableEvents.length > 0 && (
                <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                  <label className="form-label" htmlFor="form-event">
                    Part of an event (optional)
                  </label>
                  <select
                    id="form-event"
                    value={form.event_id}
                    onChange={e => {
                      const evt = linkableEvents.find(x => x.id === e.target.value);
                      // A new fixture still on our home ground moves to the cup's venue
                      const atCup = evt?.location && !editingMatchId && (!form.venue || form.venue === club.stadium_name)
                        ? { venue: evt.location, ground_id: '', pitch_label: '' } : {};
                      setForm(evt ? withCompetition({ ...form, event_id: evt.id, ...atCup }, evt.title) : { ...form, event_id: '' });
                    }}
                    className="form-input"
                  >
                    <option value="">None</option>
                    {linkableEvents.map(e => (
                      <option key={e.id} value={e.id}>{e.title} · {formatShortDay(e.start_time)}</option>
                    ))}
                  </select>
                  <div className="text-meta" style={{ marginTop: '0.35rem' }}>
                    The game shows on the event&apos;s page. Picking an event fills in the competition name.
                  </div>
                </div>
              )}

              {/* Its round in that cup: knockout games, so admin can ask "Did we go through?" after each */}
              {eventsReady && form.event_id && form.match_type !== 'internal' && (
                <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                  <label className="form-label" htmlFor="form-cup-round">Round in the cup</label>
                  <select id="form-cup-round" className="form-input" value={form.tournament_stage}
                    onChange={e => setForm({ ...form, tournament_stage: e.target.value })}>
                    <option value="">Group or league game</option>
                    {KO_ROUNDS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                  </select>
                </div>
              )}

              {/* Which club team plays (internal matches are between the club's own sides) */}
              {multiTeam && form.match_type !== 'internal' && (
                <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                  <label className="form-label" htmlFor="form-team">
                    Team *
                  </label>
                  <select
                    id="form-team"
                    value={form.team_id || mainTeamId}
                    onChange={e => setForm({ ...form, team_id: e.target.value })}
                    className="form-input"
                  >
                    {teams.map(t => (
                      <option key={t.id} value={t.id}>{t.name}{t.is_default ? ' (main team)' : ''}</option>
                    ))}
                  </select>
                </div>
              )}

              {/* The opponent's club on itsfootball.club (migration 20261204) */}
              {opponentClubReady && form.match_type !== 'internal' && (
                <OpponentClubPicker
                  hostClubId={club.id}
                  editing={!!editingMatchId}
                  typedName={form.opponent_name}
                  linked={oppClub}
                  teamId={oppTeamId}
                  status={oppOffer === 'on' ? 'On their site too. Date, ground and score stay the same on both.'
                    : oppOffer === 'open' ? 'Waiting for their admins to add it to their site.'
                    : oppOffer === 'declined' ? 'They chose not to add it to their site.'
                    : editingMatchId ? 'Linked to their club page.' : ''}
                  onPick={c => pickOpponentClub(c)}
                  onTeam={id => oppClub && (editingMatchId ? setOppTeamId(id || null) : pickOpponentClub(oppClub, id || null))}
                  onUnlink={clearOpponentLink}
                />
              )}

              {/* Opponent Details & Home/Away */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
                <div className="form-group">
                  <label className="form-label" htmlFor="form-opponent-name">
                    Opponent Name *
                  </label>
                  <input
                    id="form-opponent-name"
                    type="text"
                    className="form-input"
                    placeholder="e.g. Metro Rovers FC"
                    value={form.opponent_name}
                    onChange={e => setForm({ ...form, opponent_name: e.target.value })}
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="form-opponent-short">
                    Short Name
                  </label>
                  <input
                    id="form-opponent-short"
                    type="text"
                    className="form-input"
                    placeholder="Optional, e.g. ROV"
                    maxLength={8}
                    value={form.opponent_short_name}
                    onChange={e => setForm({ ...form, opponent_short_name: e.target.value.toUpperCase() })}
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="matches-venue-side" className="form-label">
                    Venue Side
                  </label>
                  <select id="matches-venue-side"
                    value={form.is_club_home ? 'home' : 'away'}
                    onChange={e => {
                      const home = e.target.value === 'home';
                      const homeVenue = club.stadium_name || '';
                      setForm({
                        ...form,
                        is_club_home: home,
                        // A new away fixture isn't at the home ground the picker started on
                        ...(!editingMatchId && !home ? { ground_id: '', pitch_label: '' } : {}),
                        // Away games are at the other club's ground: clear our ground so it gets typed in
                        venue: !home && form.venue === homeVenue ? '' : home && !form.venue ? homeVenue : form.venue,
                      });
                    }}
                    className="form-input"
                  >
                    <option value="home">Home</option>
                    <option value="away">Away</option>
                  </select>
                </div>
              </div>

              {/* The opponent's crest: kept on edit, and the one that came with an invitation */}
              {form.match_type !== 'internal' && (
                <div className="fx-crest">
                  {form.opponent_logo
                    ? <img src={form.opponent_logo} alt="" width={40} height={40} />
                    : <Shield size={20} aria-hidden="true" className="fx-crest-empty" />}
                  <span className="fx-crest-txt">
                    <b>Opponent crest</b>
                    <small>{form.opponent_logo ? (form.opponent_logo.startsWith('data:') ? 'Their crest came with the invitation.' : 'Shown on the fixture and share graphics.') : 'None yet, so the fixture shows a plain shield.'}</small>
                  </span>
                  <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                    <ImagePlus size={13} aria-hidden="true" /> <span>{form.opponent_logo ? 'Change' : 'Add crest'}</span>
                    <input type="file" accept="image/png,image/jpeg,image/webp" hidden
                      onChange={async e => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        setSaving(true);
                        try {
                          const url = await uploadImage(file, { folder: 'crests', clubId: club.id, maxDimension: 256 });
                          setForm(f => ({ ...f, opponent_logo: url }));
                        } catch (err) {
                          showToast((err as Error).message || 'The crest couldn’t be uploaded.');
                        } finally {
                          setSaving(false);
                        }
                      }} />
                  </label>
                  {form.opponent_logo && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setForm(f => ({ ...f, opponent_logo: '' }))}>Remove</button>
                  )}
                </div>
              )}

              {/* Date, Time & Venue */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 140px), 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
                <div className="form-group">
                  <label className="form-label" htmlFor="form-date">
                    Match Date *
                  </label>
                  <input
                    id="form-date"
                    type="date"
                    className="form-input"
                    value={form.match_date}
                    onChange={e => setForm({ ...form, match_date: e.target.value })}
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="form-time">
                    Match Time *
                  </label>
                  <input
                    id="form-time"
                    type="time"
                    className="form-input"
                    value={form.match_time}
                    onChange={e => setForm({ ...form, match_time: e.target.value })}
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="form-venue">
                    Location / Venue *
                  </label>
                  <input
                    id="form-venue"
                    type="text"
                    className="form-input"
                    placeholder={form.is_club_home ? 'e.g. Riverside Park' : 'The other club\'s ground'}
                    value={form.venue}
                    onChange={e => setForm({ ...form, venue: e.target.value })}
                    required
                  />
                </div>
              </div>

              {form.match_date && form.match_type !== 'tournament' && (() => {
                const teamId = formTeamId(form);
                const team = teams.find(t => t.id === teamId);
                const result = checkDay(calendar, teamId, form.match_date, team?.name || club.name, editingMatchId || undefined);
                // Saying "free" on every edit is noise; a new fixture gets the reassurance
                if (result.kind === 'free' && editingMatchId) return null;
                return (
                  <div className="fx-check" aria-live="polite">
                    <DayCheckLine check={result.kind === 'free' ? { kind: 'free', text: `${team?.name || club.name} has nothing else on that day` } : result} />
                  </div>
                );
              })()}

              {halfReady && (() => {
                const teamId = formTeamId(form);
                const team = teams.find(t => t.id === teamId);
                const teamHalf = teamHalfOf(teamId);
                const editingFormat = editingMatchId ? clubMatches.find(x => x.id === editingMatchId)?.match_format : undefined;
                const usual = usualHalfOf(teamId, editingFormat);
                const follows = teamHalf ?? usual;
                const source = team && teamHalf !== null ? `from ${team.name}` : `the usual ${editingFormat || newMatchFormat(teamId) || '11v11'} length`;
                if (!form.half_custom) {
                  return (
                    <div className="hl-field" style={{ marginBottom: '1.25rem' }}>
                      <span className="form-label" id="form-half-label">Half length</span>
                      <div className="hl-from" aria-labelledby="form-half-label">
                        <span className="hl-from-val"><b>{follows} min</b> each half <span>{source}</span></span>
                        <button type="button" className="hl-link" onClick={() => setForm(f => ({ ...f, half_custom: true, half_text: String(follows) }))}>
                          Change<span className="sr-only"> half length for this game</span>
                        </button>
                      </div>
                    </div>
                  );
                }
                const typed = parseHalfMinutes(form.half_text);
                return (
                  <div style={{ marginBottom: '1.25rem' }}>
                    <HalfLengthField
                      id="form-half"
                      value={form.half_text}
                      placeholder={follows}
                      onChange={text => setForm(f => ({ ...f, half_text: text }))}
                      helper={<>
                        {!typed.empty && typed.minutes !== null && <b>A {typed.minutes * 2}-minute game. </b>}
                        Only this fixture changes{team && teamHalf !== null ? `; ${team.name} stays at ${teamHalf}` : ''}.{' '}
                        <button type="button" className="hl-link" onClick={() => setForm(f => ({ ...f, half_custom: false, half_text: '' }))}>
                          {team && teamHalf !== null ? `Use the team's ${teamHalf}` : `Use the usual ${usual}`}
                        </button>
                      </>}
                    />
                  </div>
                );
              })()}

              <MatchGroundPicker
                key={editingMatchId || 'new'}
                clubId={club.id}
                groundId={form.ground_id}
                pitch={form.pitch_label}
                preferHome={!editingMatchId && form.is_club_home}
                onChange={(g, pitch) => setForm(f => ({ ...f, ground_id: g?.id || '', pitch_label: g ? pitch : '', venue: g ? venueText(g.name, pitch) : f.venue }))}
              />

              {/* Match Flyer Image Zone */}
              <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                <label className="form-label">
                  Match Flyer / Promotional Banner
                </label>
                <ImageUploadZone
                  clubId={club.id}
                  label="Matchday Flyer"
                  recommendedText="High-res 16:9 promotional flyer (PNG, JPG, WebP up to 5MB)"
                  currentImageUrl={form.match_flyer_url}
                  aspectRatio="16:9"
                  folder="match-flyers"
                  onUploadComplete={url => setForm({ ...form, match_flyer_url: url })}
                />

                {/* Preset Banner Selectors */}
                <div style={{ marginTop: '0.6rem' }}>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.35rem' }}>
                    Or select a curated matchday flyer preset:
                  </span>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {FLYER_PRESETS.map((preset, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setForm({ ...form, match_flyer_url: preset.url })}
                        className="btn btn-secondary btn-sm"
                        style={{
                          fontSize: '0.72rem',
                          padding: '0.3rem 0.6rem',
                          border: form.match_flyer_url === preset.url ? '1px solid var(--color-accent)' : '1px solid var(--border-subtle)',
                          background: form.match_flyer_url === preset.url ? 'var(--color-accent-wash)' : undefined
                        }}
                      >
                        {preset.name}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* When to be there and what to wear: shown to players and on the match page before kick-off */}
              {detailsReady && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label" htmlFor="form-meet-time">Meet time (optional)</label>
                    <input id="form-meet-time" type="time" className="form-input" value={form.meet_time}
                      onChange={e => setForm({ ...form, meet_time: e.target.value })} />
                  </div>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label" htmlFor="form-kit">Kit to wear (optional)</label>
                    <input id="form-kit" type="text" className="form-input" maxLength={80} placeholder="Away kit, white socks" value={form.kit}
                      onChange={e => setForm({ ...form, kit: e.target.value })} />
                  </div>
                </div>
              )}

              {/* Match Description */}
              <div className="form-group" style={{ marginBottom: '1.5rem' }}>
                <label className="form-label" htmlFor="form-description">
                  Matchday details
                </label>
                <textarea
                  id="form-description"
                  className="form-textarea"
                  rows={3}
                  placeholder="Event briefing, gate opening times, live stream instructions, parking notices..."
                  value={form.description}
                  onChange={e => setForm({ ...form, description: e.target.value })}
                />
                <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
                  Shown on the match page before kick-off and in the availability reminder email.
                </p>
              </div>


              {/* Operational Controls & Progression Status Section */}
              <div
                style={{
                  background: 'color-mix(in oklab, var(--color-sidebar) 35%, transparent)',
                  padding: '1.25rem',
                  borderRadius: 'var(--radius-lg)',
                  border: '1px solid var(--border-medium)',
                  marginBottom: '1.75rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1.25rem'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ fontSize: 'var(--text-md)', fontWeight: 600, color: 'var(--text-primary)' }}>
                    Status and score
                  </div>
                  {(form.status === 'live' || form.status === 'halftime') && (
                    <span className="admin-pill is-danger">
                      <Radio size={11} aria-hidden="true" />
                      In play, the live score is kept
                    </span>
                  )}
                </div>

                {/* Match Status Selector */}
                <div className="form-group">
                  <label className="form-label" htmlFor="form-status">
                    Status *
                  </label>
                  <select
                    id="form-status"
                    className="form-input"
                    value={form.status}
                    onChange={e => {
                      const newStatus = e.target.value as MatchStatus;
                      setForm(prev => ({
                        ...prev,
                        status: newStatus,
                        is_completed: newStatus === 'completed'
                      }));
                    }}
                    style={{
                      background: form.status === 'live' ? 'var(--color-danger-wash)' : form.status === 'completed' ? 'var(--color-accent-wash)' : undefined,
                      borderColor: form.status === 'live' ? 'var(--color-danger)' : form.status === 'completed' ? 'var(--color-accent)' : undefined,
                      fontWeight: 700
                    }}
                  >
                    <option value="upcoming">Coming up</option>
                    <option value="live">Live, in play</option>
                    <option value="halftime">Half-time</option>
                    <option value="completed">Played, full-time result</option>
                    <option value="postponed">Postponed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.25rem', display: 'block' }}>
                    {form.status === 'upcoming' && 'Fixture displays in Upcoming Matches with kickoff countdown.'}
                    {form.status === 'live' && 'Fixture displays live badge and live score ticker on public pages.'}
                    {form.status === 'halftime' && 'Fixture displays half-time interval status on public pages.'}
                    {form.status === 'completed' && 'Fixture moves to Past Results with final scores recorded.'}
                    {form.status === 'postponed' && 'Fixture marked as postponed.'}
                    {form.status === 'cancelled' && 'Fixture marked as cancelled.'}
                  </span>
                </div>

                {/* Score Controls */}
                <div style={{
                  padding: '0.85rem',
                  borderRadius: 'var(--radius-md)',
                  background: 'color-mix(in oklab, var(--color-ink) 3%, transparent)',
                  border: '1px solid var(--border-subtle)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.6rem' }}>
                    <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                      Current Match Score
                    </label>
                    <span className="text-meta">
                      {form.is_club_home ? `${club.name} (Home) vs ${form.opponent_name || 'Opponent'} (Away)` : `${form.opponent_name || 'Opponent'} (Home) vs ${club.name} (Away)`}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                    <div>
                      <label htmlFor="form-home-score" style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '0.25rem' }}>
                        {form.is_club_home ? `${club.short_name || club.name} (Home)` : `${form.opponent_short_name || form.opponent_name || 'Opponent'} (Home)`}
                      </label>
                      <input
                        id="form-home-score"
                        type="number"
                        min="0"
                        className="form-input"
                        style={{ width: '90px', padding: '0.45rem 0.6rem', fontSize: '1.1rem', fontWeight: 800, textAlign: 'center' }}
                        value={form.home_score}
                        onChange={e => setForm(prev => ({ ...prev, home_score: Math.max(0, parseInt(e.target.value) || 0) }))}
                      />
                    </div>
                    <div style={{ fontSize: '1.2rem', fontWeight: 900, color: 'var(--text-muted)', paddingTop: '1.2rem' }}>
                      :
                    </div>
                    <div>
                      <label htmlFor="form-away-score" style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '0.25rem' }}>
                        {form.is_club_home ? `${form.opponent_short_name || form.opponent_name || 'Opponent'} (Away)` : `${club.short_name || club.name} (Away)`}
                      </label>
                      <input
                        id="form-away-score"
                        type="number"
                        min="0"
                        className="form-input"
                        style={{ width: '90px', padding: '0.45rem 0.6rem', fontSize: '1.1rem', fontWeight: 800, textAlign: 'center' }}
                        value={form.away_score}
                        onChange={e => setForm(prev => ({ ...prev, away_score: Math.max(0, parseInt(e.target.value) || 0) }))}
                      />
                    </div>
                  </div>
                </div>

                {/* Additional Visibility & Features */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', paddingTop: '0.5rem', borderTop: '1px solid var(--border-subtle)' }}>
                  {/* Hero Slider Feature Toggle */}
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
                    <input
                      id="toggle-hero"
                      type="checkbox"
                      checked={form.featured_on_hero}
                      onChange={e => setForm({ ...form, featured_on_hero: e.target.checked })}
                      style={{ width: '18px', height: '18px', marginTop: '3px', accentColor: 'var(--color-accent)', cursor: 'pointer' }}
                    />
                    <div style={{ flex: 1 }}>
                      <label htmlFor="toggle-hero" style={{ fontWeight: 800, color: 'var(--text-primary)', fontSize: '0.9rem', cursor: 'pointer' }}>
                        Feature on Home page hero slider
                      </label>
                      <p style={{ color: 'var(--text-secondary)', fontSize: '0.78rem', marginTop: '2px' }}>
                        Spotlights this match directly on the club&apos;s home page hero carousel with match flyer, title, and kickoff countdown.
                      </p>
                    </div>
                  </div>

                  {/* Door QR Self-Check-in Toggle */}
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
                    <input
                      id="toggle-door-qr"
                      type="checkbox"
                      checked={form.door_qr_checkin_enabled}
                      onChange={e => setForm({ ...form, door_qr_checkin_enabled: e.target.checked })}
                      style={{ width: '18px', height: '18px', marginTop: '3px', accentColor: 'var(--color-accent)', cursor: 'pointer' }}
                    />
                    <div style={{ flex: 1 }}>
                      <label htmlFor="toggle-door-qr" style={{ fontWeight: 800, color: 'var(--text-primary)', fontSize: '0.9rem', cursor: 'pointer' }}>
                        Enable Door QR Code self-check-in
                      </label>
                      <p style={{ color: 'var(--text-secondary)', fontSize: '0.78rem', marginTop: '2px' }}>
                        Makes a QR code to print for the entrance. People arriving scan it with their phone camera to check themselves in.
                      </p>
                    </div>
                  </div>

                  {/* Follower push alerts (kick-off, goals, full time) for this match */}
                  {editingMatchId && (
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
                      <input
                        id="toggle-notify"
                        type="checkbox"
                        checked={!form.alerts_muted}
                        onChange={e => setForm({ ...form, alerts_muted: !e.target.checked })}
                        style={{ width: '18px', height: '18px', marginTop: '3px', accentColor: 'var(--color-accent)', cursor: 'pointer' }}
                      />
                      <div style={{ flex: 1 }}>
                        <label htmlFor="toggle-notify" style={{ fontWeight: 800, color: 'var(--text-primary)', fontSize: '0.9rem', cursor: 'pointer' }}>
                          Notify followers about this match
                        </label>
                        <p style={{ color: 'var(--text-secondary)', fontSize: '0.78rem', marginTop: '2px' }}>
                          {form.alerts_muted
                            ? 'Off: no kick-off, goal or full-time alerts go out for this match, even if it’s reopened.'
                            : 'On: followers get kick-off, goal and full-time alerts as Match Centre records them.'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* After full time: the tools that change a finished match */}
                {editingCompleted && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border-subtle)' }}>
                    <div style={{ fontSize: 'var(--text-md)', fontWeight: 600, color: 'var(--text-primary)' }}>After full time</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <Link href={`/${club.slug}/admin/match-center?match=${editingMatch.id}`} className="btn btn-secondary btn-sm">
                        <Radio size={13} aria-hidden="true" /> <span>Goals, cards, subs and player stats</span>
                      </Link>
                      <Link href={`/${club.slug}/admin/lineup/draft?match=${editingMatch.id}`} className="btn btn-secondary btn-sm">
                        <Users size={13} aria-hidden="true" /> <span>Lineup and formation</span>
                      </Link>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ color: 'var(--color-danger)' }}
                        onClick={async () => { if (await handleMarkUpcoming(editingMatch)) setIsFormModalOpen(false); }}
                      >
                        <CheckCircle2 size={13} aria-hidden="true" /> <span>Mark as not played</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* The person who sent the friendly invitation: the confirmation, or what changed */}
              {((fromInvitation && !editingMatchId) || showUpdateEmail) && (
                <label className="fx-email">
                  <input type="checkbox" checked={emailVisitor} onChange={e => setEmailVisitor(e.target.checked)} />
                  <span>
                    {fromInvitation && !editingMatchId
                      ? <>Email {fromInvitation.senderName} the confirmation<small>Match page, add to calendar, directions and the ground guide.</small></>
                      : <>Email {linkedForEdit?.sender_name} about the change<small>{form.status === 'cancelled' ? 'That the game is called off.' : form.status === 'postponed' ? 'That the game is postponed.' : 'The new date, time or ground, with the match page link.'}</small></>}
                  </span>
                </label>
              )}

              {opponentClubReady && oppClub && !oppOffer && form.match_type !== 'internal' && !(fromInvitation && inquiries.find(i => i.id === fromInvitation.id)?.visitor_club_id) && (
                <label className="fx-email">
                  <input type="checkbox" checked={offerLinked} onChange={e => setOfferLinked(e.target.checked)} />
                  <span>
                    Put this game on {oppClub.name}&apos;s site too
                    <small>Their admins get it under &ldquo;Fixtures to add&rdquo; and add it in one tap. Date, ground and score then stay the same on both sites. Line-ups and scorers stay each club&apos;s own.</small>
                  </span>
                </label>
              )}

              {fromInvitation && !editingMatchId && inquiries.find(i => i.id === fromInvitation.id)?.visitor_club_id && (
                <label className="fx-email">
                  <input type="checkbox" checked={offerToThem} onChange={e => setOfferToThem(e.target.checked)} />
                  <span>
                    Offer it to {fromInvitation.details.their_club}&apos;s site
                    <small>They&apos;re on itsfootball.club, so their admins can add it to their fixtures in one tap. Date, ground and score then stay the same on both sites.</small>
                  </span>
                </label>
              )}

              {/* Modal Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button
                  type="button"
                  onClick={() => setIsFormModalOpen(false)}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={saving}
                  style={{ fontWeight: 800, padding: '0.65rem 1.5rem' }}
                >
                  {saving ? 'Uploading crest…' : editingMatchId ? 'Save Changes' : 'Schedule Match'}
                </button>
              </div>
            </form>
          </PopupPanel>
        </div>
      )}

      {resultMatch && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'var(--color-scrim)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1.5rem' }}
          onClick={(e) => { if (e.target === e.currentTarget) setResultMatch(null); }}
        >
          <form
            className="glass-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="result-title"
            onSubmit={e => { e.preventDefault(); saveResult(); }}
            style={{ maxWidth: '420px', width: '100%', padding: '1.5rem', borderRadius: 'var(--radius-xl)', border: '1px solid var(--border-medium)', background: 'var(--bg-surface-elevated)' }}
          >
            <h2 id="result-title" style={{ fontSize: '1.15rem', fontWeight: 800, marginBottom: '0.25rem' }}>Final score</h2>
            <p className="text-note" style={{ marginBottom: '1.25rem' }}>
              vs {resultMatch.opponent_name}, <LocalTime value={resultMatch.match_date} options={{ weekday: 'short', day: 'numeric', month: 'short' }} />. This shows on the public Results straight away.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: '0.75rem', alignItems: 'end', marginBottom: '1.5rem' }}>
              <div>
                <label className="form-label" htmlFor="result-ours">{club.short_name || club.name}</label>
                <input id="result-ours" className="form-input" type="number" inputMode="numeric" min={0} max={99} required autoFocus
                  value={resultScore.ours} onChange={e => setResultScore(s => ({ ...s, ours: e.target.value }))} style={{ textAlign: 'center', fontSize: '1.4rem', fontWeight: 800 }} />
              </div>
              <span style={{ fontWeight: 800, paddingBottom: '0.7rem' }}>-</span>
              <div>
                <label className="form-label" htmlFor="result-theirs">{resultMatch.opponent_short_name || resultMatch.opponent_name}</label>
                <input id="result-theirs" className="form-input" type="number" inputMode="numeric" min={0} max={99} required
                  value={resultScore.theirs} onChange={e => setResultScore(s => ({ ...s, theirs: e.target.value }))} style={{ textAlign: 'center', fontSize: '1.4rem', fontWeight: 800 }} />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setResultMatch(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary" style={{ fontWeight: 800 }}>Save result</button>
            </div>
          </form>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. DOOR QR GATE MODAL                                                     */}
      {/* ========================================================================= */}
      {qrModalMatch && (
        <DoorCheckinQrModal
          title={qrModalMatch.title || `${qrModalMatch.home_team_name} vs ${qrModalMatch.away_team_name}`}
          subtitle={`${qrModalMatch.venue}, ${formatShortDay(qrModalMatch.match_date)} at ${formatClock(qrModalMatch.match_time || '15:00')}`}
          checkinUrl={doorCheckinUrl}
          onClose={() => setQrModalMatch(null)}
          extraActions={
            <button
              type="button"
              onClick={() => {
                const target = qrModalMatch;
                setQrModalMatch(null);
                setPrintPosterMatch(target);
              }}
              className="btn btn-primary btn-sm row"
            >
              <Printer size={14} />
              <span>Print the gate poster</span>
            </button>
          }
        />
      )}

      {/* ========================================================================= */}
      {/* 3. PRINTABLE GATE POSTER                                                  */}
      {/* ========================================================================= */}
      {posterMatch && (
        <EventFlyerMaker
          club={club}
          event={posterEvent(posterMatch)}
          canSaveFlyer={false}
          onSaveFlyer={() => {}}
          fixtureUrl={club.custom_domain ? `https://${club.custom_domain}/match/${posterMatch.slug || posterMatch.id}` : `${SITE_URL}${matchPath(club.slug, posterMatch)}`}
          onClose={() => setPosterMatch(null)}
        />
      )}

      {printPosterMatch && (
        <CheckinPoster
          club={club}
          title={printPosterMatch.title || `${printPosterMatch.home_team_name} vs ${printPosterMatch.away_team_name}`}
          details={`${printPosterMatch.venue}, ${new Date(printPosterMatch.match_date).toLocaleDateString(DATE_LOCALE, { weekday: 'long', month: 'long', day: 'numeric' })} at ${formatClock(printPosterMatch.match_time || '15:00')}`}
          checkinUrl={doorCheckinUrl}
          onClose={() => setPrintPosterMatch(null)}
        />
      )}
    </div>
  );
}
