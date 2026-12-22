'use client';

import React, { useEffect, useState, use } from 'react';
import { useClub } from '@/lib/club-context';
import { useAuth } from '@/lib/auth-context';
import { takeNewItemRequest, type NewItemRequest } from '@/lib/admin-calendar';
import { useOpenItem } from '@/lib/use-open-item';
import { ClubEvent, EventCategory, type CupFormat } from '@/lib/supabase/types';
import CupAskPanel, { cupTeamName } from '@/components/admin/CupAskPanel';
import { CUP_FORMATS, cupAsks } from '@/lib/cup-progress';
import { getDefaultHeroPinnedItems } from '@/lib/hero-slider-utils';
import QRScannerModal from '@/components/QRScannerModal';
import DoorCheckinQrModal from '@/components/DoorCheckinQrModal';
import CheckinPoster from '@/components/admin/CheckinPoster';
import EventFlyerMaker from '@/components/admin/EventFlyerMaker';
import ImageUploadZone from '@/components/ImageUploadZone';
import {
  Calendar,
  Plus,
  Trash2,
  Edit2,
  CheckCircle2,
  QrCode,
  MapPin,
  X,
  Pin,
  ImageIcon,
  Printer,
  FileImage,
  Trophy,
  FileText,
  Check,
  RotateCcw,
  ListChecks,
  ImageDown,
  Repeat,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  MessageSquareHeart,
} from 'lucide-react';
import Link from 'next/link';
import EventFixturesModal from '@/components/admin/EventFixturesModal';
import EventFixturesPoster from '@/components/admin/EventFixturesPoster';
import { soonestFirst } from '@/lib/fixtures';
import { useCupFormatReady, useEventFixturesReady, useEventGroundReady, usePlayerNotesReady, useSessionPlansReady } from '@/lib/use-event-fixtures-ready';
import MatchGroundPicker from '@/components/grounds/MatchGroundPicker';
import { venueText } from '@/lib/grounds';
import { defaultSeasonLabel } from '@/lib/season';
import { byDate, groupRepeats, isPastEvent, type DateOrder } from '@/lib/club-lists';
import { EVENT_TYPES } from '@/lib/event-report';
import { useEventWrapupReady, useEventWriteupReady } from '@/lib/use-match-reviews';
import CompleteEventModal from '@/components/admin/CompleteEventModal';
import { useDoorCheckinUrl } from '@/lib/door-code';
import { confirmAction } from '@/components/ConfirmDialog';
import TrainingAttendance from '@/components/TrainingAttendance';
import TrainingToday, { trainingToday } from '@/components/TrainingToday';
import { useFamilyTeams } from '@/lib/use-training';
import { clubTeamsOf, teamLabel } from '@/lib/teams';
import { getSupabaseClient } from '@/lib/supabase/client';
import { formatMoney } from '@/lib/finance';
import { toDateTimeLocal } from '@/lib/tournament-engine';
import { DATE_LOCALE, formatShortDay } from '@/lib/dates';
import PopupPanel from '@/components/PopupPanel';

const MAX_REPEAT_WEEKS = 26;
const WEEK_MS = 7 * 24 * 3600 * 1000;

export default function AdminEventsPage({
  params,
}: {
  params: Promise<{ clubSlug: string }>;
}) {
  const resolvedParams = use(params);
  const { clubs, selectClubBySlug, events, matches, matchEvents, clubTeams, news, addEvent, deleteEvent, updateEvent, updateMatch, updateClubBranding, seasons, getActiveSeason } = useClub();
  const { can, user } = useAuth();
  // Mark as completed needs migration 20261175; until then past events just show the summary
  const wrapupReady = useEventWrapupReady();
  // How the team finished, for the cup write-up: asked only once migration 20261176 has run
  const writeupReady = useEventWriteupReady();
  const [completingId, setCompletingId] = useState<string | null>(null);
  const club = selectClubBySlug(resolvedParams.clubSlug) || clubs[0];

  const clubEvents = events.filter(e => e.club_id === club.id);
  const clubSeasons = seasons.filter(s => s.club_id === club.id);
  const activeSeason = getActiveSeason ? getActiveSeason(club.id) : null;

  const [scannerEvent, setScannerEvent] = useState<ClubEvent | null>(null);
  const [qrModalEvent, setQrModalEvent] = useState<ClubEvent | null>(null);
  const [printPosterEvent, setPrintPosterEvent] = useState<ClubEvent | null>(null);
  const [flyerEvent, setFlyerEvent] = useState<ClubEvent | null>(null);
  // Fixtures linked to an event (an outside cup); hidden until migration 20261169 has run
  const eventFixturesReady = useEventFixturesReady();
  const [fixturesEventId, setFixturesEventId] = useState<string | null>(null);
  const [posterEventId, setPosterEventId] = useState<string | null>(null);
  const clubMatches = matches.filter(m => m.club_id === club.id);
  const fixturesEvent = clubEvents.find(e => e.id === fixturesEventId) || null;
  const canLinkFixtures = eventFixturesReady && can(club.id, 'matches', 'edit');
  const gamesIn = (eventId: string) => clubMatches.filter(m => m.event_id === eventId).sort(soonestFirst);
  const posterEvent = clubEvents.find(e => e.id === posterEventId) || null;
  // How an outside cup is played (migration 20261192): hidden and never sent until it has run
  const cupFormatReady = useCupFormatReady();
  const groundReady = useEventGroundReady();
  // Training by team and the roll need migration 20261213
  const rollReady = !!useFamilyTeams(club.id);
  const teams = clubTeamsOf(clubTeams, club.id);
  const teamOf = (e: ClubEvent) => rollReady ? teams.find(t => t.id === e.team_id) : undefined;
  // "No, we're out" from Match Centre (?complete=<event>): open Mark as completed once the event has loaded
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('complete');
    if (!id || !clubEvents.some(e => e.id === id)) return;
    setCompletingId(id);
    const q = new URLSearchParams(window.location.search);
    q.delete('complete');
    const rest = q.toString();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
  }, [clubEvents]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  // "Edit all coming sessions": the form edits the next session and the change is copied to these
  const [seriesIds, setSeriesIds] = useState<string[] | null>(null);
  const [openSeries, setOpenSeries] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [seasonFilter, setSeasonFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | EventCategory>('ALL');
  const [whenFilter, setWhenFilter] = useState<'all' | 'coming' | 'past' | 'wrap' | 'done'>('all');
  const [order, setOrder] = useState<DateOrder>('newest');
  // Read once, so Coming up and Past don't shift while the page is open
  const [now] = useState(() => Date.now());

  // Tickets sold per event (door list rows created by paid orders); admins read them under RLS
  const [ticketsSold, setTicketsSold] = useState<Record<string, number>>({});
  const [currency, setCurrency] = useState('AUD');
  // Tickets are sold by card or bank transfer: warn when a paid event goes up with neither set up
  const [canSell, setCanSell] = useState<boolean | null>(null);
  useEffect(() => {
    const client = getSupabaseClient();
    client?.from('event_attendees').select('event_id').eq('club_id', club.id)
      .not('payment_id', 'is', null).neq('checkin_status', 'cancelled')
      .then(({ data }) => {
        const sold: Record<string, number> = {};
        (data || []).forEach(a => { sold[a.event_id] = (sold[a.event_id] || 0) + 1; });
        setTicketsSold(sold);
      });
    client?.from('club_payment_settings').select('currency, stripe_charges_enabled, bank_details').eq('club_id', club.id).maybeSingle()
      .then(({ data }) => {
        if (data?.currency) setCurrency(data.currency);
        setCanSell(Boolean(data?.stripe_charges_enabled || data?.bank_details?.trim()));
      });
  }, [club.id]);

  // Flyers need migration 20261115_event_flyers.sql; until it runs the upload stays hidden so saves keep working
  const [flyersReady, setFlyersReady] = useState<boolean | null>(() => (getSupabaseClient() ? null : true));
  useEffect(() => {
    getSupabaseClient()?.from('events').select('flyer_url').limit(1).then(({ error }) => setFlyersReady(!error));
  }, []);
  // Member ticket prices need migration 20261143; hidden (and never sent) until it runs
  const [memberPricesReady, setMemberPricesReady] = useState(false);
  useEffect(() => {
    getSupabaseClient()?.from('events').select('ticket_member_price_cents').limit(1).then(({ error }) => setMemberPricesReady(!error));
  }, []);

  // The QR popup and the printable poster both carry the door code
  const doorEvent = qrModalEvent || printPosterEvent;
  const doorCheckinUrl = useDoorCheckinUrl(doorEvent ? `/${club.slug}/events/${doorEvent.id}/checkin` : null, doorEvent?.id);

  const seasonOf = (e: ClubEvent) => e.season || activeSeason?.name || defaultSeasonLabel();
  const inSeasonAndType = clubEvents.filter(e =>
    (seasonFilter === 'ALL' || seasonOf(e) === seasonFilter) && (typeFilter === 'ALL' || e.category === typeFilter));
  const isWhen = (e: ClubEvent, when: typeof whenFilter) => when === 'all'
    || (when === 'coming' ? !isPastEvent(e, now)
      : when === 'past' ? isPastEvent(e, now)
        : when === 'done' ? !!e.completed_at
          : isPastEvent(e, now) && !e.completed_at);
  const whenChips = ([['all', 'All'], ['coming', 'Coming up'], ...(wrapupReady ? [['wrap', 'To wrap up'], ['done', 'Completed']] : [['past', 'Past']])] as [typeof whenFilter, string][])
    .map(([key, label]) => ({ key, label, n: inSeasonAndType.filter(e => isWhen(e, key)).length }));
  const filteredEvents = byDate(inSeasonAndType.filter(e => isWhen(e, whenFilter)), e => e.start_time, order);
  // Seasons the club set up, plus any label an older event still carries
  const seasonNames = [...new Set([...clubSeasons.map(s => s.name), ...clubEvents.map(seasonOf)])];

  const markCompleted = (evt: ClubEvent, extra: Partial<ClubEvent> = {}) => {
    updateEvent(evt.id, { completed_at: new Date().toISOString(), completed_by_name: user?.full_name || '', ...extra });
    setToastMessage(`"${evt.title}" is marked as completed`);
    setCompletingId(null);
  };
  const completingEvent = clubEvents.find(e => e.id === completingId);

  const handleTogglePinEvent = (evt: ClubEvent) => {
    // Preserve default slides if no custom pins exist yet
    const existing = (club.hero_pinned_items && club.hero_pinned_items.length > 0)
      ? club.hero_pinned_items
      : getDefaultHeroPinnedItems(club, matches, news, events);

    const isPinned = existing.some(p => p.type === 'event' && p.target_id === evt.id);
    let updated;
    if (isPinned) {
      updated = existing.filter(p => !(p.type === 'event' && p.target_id === evt.id));
      setToastMessage(`Unpinned "${evt.title}" from Hero Slider`);
    } else {
      updated = [
        ...existing,
        {
          id: `pin-event-${evt.id}-${Date.now()}`,
          type: 'event' as const,
          target_id: evt.id,
          title: evt.title,
          subtitle: evt.description,
          badge: `PINNED EVENT • ${evt.category.toUpperCase()}`,
          image_url: '',
          cta_label: 'Event Details',
          cta_link: `/${club.slug}/events/${evt.id}`,
          is_active: true,
          order: existing.length + 1,
        }
      ];
      setToastMessage(`Pinned "${evt.title}" to the home page`);
    }
    updated.forEach((item, idx) => (item.order = idx + 1));
    updateClubBranding(club.id, { hero_pinned_items: updated });
    setTimeout(() => setToastMessage(null), 3500);
  };

  const [form, setForm] = useState({
    title: '',
    description: '',
    category: 'training' as EventCategory,
    season: activeSeason?.name || defaultSeasonLabel(),
    start_time: toDateTimeLocal(new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString()),
    location: club.stadium_name,
    ground_id: '',
    team_id: '',
    max_capacity: 0, // 0 = no limit
    is_public: true,
    door_qr_checkin_enabled: true,
    ticket_price: '',
    ticket_member_price: '',
    flyer_url: '',
    repeat_weeks: 1,
    cup_format: '' as CupFormat | '',
  });

  // The calendar can prefill the day and start time (training evenings by default)
  const handleOpenAdd = (prefill?: NewItemRequest) => {
    setEditingEventId(null);
    setSeriesIds(null);
    setForm({
      title: '',
      description: '',
      category: 'training',
      season: activeSeason?.name || defaultSeasonLabel(),
      start_time: prefill ? `${prefill.date}T${prefill.time || '19:00'}` : toDateTimeLocal(new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString()),
      location: club.stadium_name,
      ground_id: '',
      team_id: '',
      max_capacity: 0, // 0 = no limit
      is_public: true,
      door_qr_checkin_enabled: true,
      ticket_price: '',
      ticket_member_price: '',
      flyer_url: '',
      repeat_weeks: 1,
      cup_format: '',
    });
    setModalOpen(true);
  };

  // "Add event" from a calendar day (?new=YYYY-MM-DD): open the form once, for people who can add
  const canAddEvent = can(club.id, 'events', 'edit');
  const plansReady = useSessionPlansReady();
  const notesReady = usePlayerNotesReady();
  const planLink = (evt: ClubEvent, label: string) => plansReady && canAddEvent && evt.category === 'training' && !isPastEvent(evt, now) && (
    <Link href={`/${club.slug}/admin/events/plan?event=${evt.id}`} className="btn btn-secondary btn-sm row">
      <ClipboardList size={14} aria-hidden="true" />
      <span>{label}</span>
    </Link>
  );
  useEffect(() => {
    if (!canAddEvent) return;
    const req = takeNewItemRequest();
    if (req) handleOpenAdd(req);
    // Only on arrival; the request is removed from the URL once read
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canAddEvent]);

  const handleOpenEdit = (evt: ClubEvent, series: string[] | null = null) => {
    setEditingEventId(evt.id);
    setSeriesIds(series);
    setForm({
      title: evt.title,
      description: evt.description,
      category: evt.category,
      season: evt.season || activeSeason?.name || defaultSeasonLabel(),
      // Local time, as the input shows it (an ISO slice shows UTC and shifted the event on every save)
      start_time: toDateTimeLocal(evt.start_time),
      location: evt.location,
      ground_id: evt.ground_id || '',
      team_id: evt.team_id || '',
      max_capacity: evt.max_capacity,
      is_public: evt.is_public,
      door_qr_checkin_enabled: evt.door_qr_checkin_enabled ?? true,
      ticket_price: evt.ticket_price_cents ? (evt.ticket_price_cents / 100).toFixed(2) : '',
      ticket_member_price: evt.ticket_member_price_cents ? (evt.ticket_member_price_cents / 100).toFixed(2) : '',
      flyer_url: evt.flyer_url || '',
      repeat_weeks: 1,
      cup_format: evt.cup_format || '',
    });
    setModalOpen(true);
  };

  // An event opened from the calendar (?open=<id>): shown in the list, and in the form for people who can edit
  useOpenItem(clubEvents, evt => { if (canAddEvent) handleOpenEdit(evt); });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title) return;
    const { ticket_price, ticket_member_price, repeat_weeks, flyer_url, cup_format, ground_id, team_id, ...fields } = form;
    // The ground guide link (migration 20261207); the free-text location stays as typed
    const ground = groundReady ? { ground_id: ground_id || null } : {};
    const forTeam = rollReady ? { team_id: team_id || null } : {};
    // Only tournaments have a format; sent once the column exists
    const cupFormat = cupFormatReady ? { cup_format: form.category === 'tournament' && cup_format ? cup_format : null } : {};
    const ticket_price_cents = Math.max(0, Math.round((Number(ticket_price) || 0) * 100));
    // Blank = members pay the full price. Only sent once the column exists (migration 20261143)
    const memberCents = ticket_member_price.trim() && ticket_price_cents > 0 ? Math.round((Number(ticket_member_price) || 0) * 100) : null;
    if (memberCents !== null && (memberCents <= 0 || memberCents > ticket_price_cents)) {
      setToastMessage('The member ticket price must be more than 0 and no more than the ticket price. Leave it blank for none.');
      setTimeout(() => setToastMessage(null), 4000);
      return;
    }
    const memberPrice = memberPricesReady ? { ticket_member_price_cents: memberCents } : {};
    if (ticket_price_cents > 0 && canSell === false && !(await confirmAction({
      title: 'No way to pay yet',
      message: 'Nobody can buy tickets for this event until card payments or bank details are set up in Finance, Settings. Save it anyway?',
      confirmLabel: 'Save anyway',
    }))) return;
    const start = new Date(form.start_time).getTime();

    // Only sent once the flyer column exists, and only when there is a flyer to set or clear
    const editing = editingEventId ? clubEvents.find(e => e.id === editingEventId) : undefined;
    const flyer = flyersReady && (flyer_url || editing?.flyer_url) ? { flyer_url } : {};

    if (editingEventId) {
      // A series moves by the same amount as the session in the form, so each keeps its own week
      const shift = editing ? start - Date.parse(editing.start_time) : 0;
      for (const id of seriesIds || [editingEventId]) {
        const at = id === editingEventId ? start : Date.parse(clubEvents.find(e => e.id === id)?.start_time || '') + shift;
        if (Number.isNaN(at)) continue;
        updateEvent(id, {
          ...fields,
          ...flyer,
          start_time: new Date(at).toISOString(),
          ticket_price_cents,
          ...memberPrice,
          ...cupFormat,
          ...ground,
          ...forTeam,
        });
      }
      if (seriesIds) {
        setToastMessage(`Updated ${seriesIds.length} coming sessions of "${form.title}"`);
        setTimeout(() => setToastMessage(null), 3500);
      }
    } else {
      // Weekly sessions are separate events, so one can be moved or cancelled without touching the rest
      for (let week = 0; week < repeat_weeks; week++) {
        addEvent({
          club_id: club.id,
          title: form.title,
          description: form.description,
          category: form.category,
          season: form.season,
          start_time: new Date(start + week * WEEK_MS).toISOString(),
          location: form.location,
          max_capacity: Number(form.max_capacity),
          rsvp_count: 0,
          is_public: form.is_public,
          door_qr_checkin_enabled: form.door_qr_checkin_enabled,
          ticket_price_cents,
          ...memberPrice,
          ...flyer,
          ...cupFormat,
          ...ground,
          ...forTeam,
        });
      }
      if (repeat_weeks > 1) {
        setToastMessage(`Scheduled ${repeat_weeks} weekly sessions of "${form.title}"`);
        setTimeout(() => setToastMessage(null), 3500);
      }
    }

    setModalOpen(false);
  };

  // Pin, Door QR, flyer and check-in before the day; Summary report and Completed after it
  const dayActions = (evt: ClubEvent) => (
    <>
                {planLink(evt, 'Session plan')}
                {notesReady && canAddEvent && evt.category === 'training' && Date.parse(evt.start_time) < now && (
                  <Link href={`/${club.slug}/admin/notes?event=${evt.id}`} className="btn btn-secondary btn-sm row">
                    <MessageSquareHeart size={14} aria-hidden="true" />
                    <span>Notes home</span>
                  </Link>
                )}
                {/* From the day before, so a coach can look at the list early; afterwards to fix it */}
                {rollReady && canAddEvent && evt.category === 'training' && !evt.ticket_price_cents && Date.parse(evt.start_time) < now + 24 * 3600 * 1000 && (
                  <Link href={`/${club.slug}/admin/events/roll?event=${evt.id}`} className="btn btn-secondary btn-sm row">
                    <ListChecks size={14} aria-hidden="true" />
                    <span>{isPastEvent(evt, now) ? 'Edit the roll' : 'Take the roll'}</span>
                  </Link>
                )}
                {isPastEvent(evt, now) ? (
                  <>
                    <Link href={`/${club.slug}/admin/events/report?event=${evt.id}`} className={`btn ${evt.completed_at || !wrapupReady ? 'btn-primary' : 'btn-secondary'} btn-sm row`}>
                      <FileText size={14} aria-hidden="true" />
                      <span>Summary report</span>
                    </Link>
                    {wrapupReady && (evt.completed_at ? (
                      <button type="button" className="btn btn-secondary btn-sm row" onClick={() => updateEvent(evt.id, { completed_at: '', completed_by_name: '' })}>
                        <RotateCcw size={14} aria-hidden="true" />
                        <span>Reopen</span>
                      </button>
                    ) : (
                      <button type="button" className="btn btn-primary btn-sm row" onClick={() => {
                        // An event with games gets the write-up questions first
                        if (clubMatches.some(m => m.event_id === evt.id)) setCompletingId(evt.id);
                        else markCompleted(evt);
                      }}>
                        <Check size={14} aria-hidden="true" />
                        <span>Mark as completed</span>
                      </button>
                    ))}
                  </>
                ) : (
                  <>
                  {(() => {
                    const isPinned = club.hero_pinned_items?.some(p => p.type === 'event' && p.target_id === evt.id);
                    return (
                      <button
                        type="button"
                        onClick={() => handleTogglePinEvent(evt)}
                        className="btn btn-secondary btn-sm"
                        aria-pressed={!!isPinned}
                        title={isPinned ? 'On the home page slider. Select to take it off' : 'Show it in the home page slider'}
                      >
                        <Pin size={14} aria-hidden="true" />
                        <span>{isPinned ? 'On the home page' : 'Pin to the home page'}</span>
                      </button>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={() => setQrModalEvent(evt)}
                    className="btn btn-secondary btn-sm"
                    title="The QR code people scan to check themselves in"
                  >
                    <QrCode size={14} aria-hidden="true" />
                    <span>Door QR</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFlyerEvent(evt)}
                    className="btn btn-secondary btn-sm row"
                    title={`Make a printable flyer for ${evt.title}`}
                  >
                    <FileImage size={14} aria-hidden="true" />
                    <span>Make a flyer</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setScannerEvent(evt)}
                    className="btn btn-primary btn-sm row"
                  >
                    <CheckCircle2 size={14} aria-hidden="true" />
                    <span>Check people in</span>
                  </button>
                  </>
                )}

                {canLinkFixtures && (
                  <button
                    type="button"
                    onClick={() => setFixturesEventId(evt.id)}
                    className="btn btn-secondary btn-sm"
                    title={`Link the games played in ${evt.title}`}
                  >
                    <Trophy size={14} aria-hidden="true" />
                    <span>Fixtures</span>
                  </button>
                )}

                {canLinkFixtures && clubMatches.some(m => m.event_id === evt.id) && (
                  <button
                    type="button"
                    onClick={() => setPosterEventId(evt.id)}
                    className="btn btn-secondary btn-sm row"
                    title={`Make a poster of the games in ${evt.title}`}
                  >
                    <ImageDown size={14} aria-hidden="true" />
                    <span>Make fixtures poster</span>
                  </button>
                )}
    </>
  );

  // Weekly sessions made with Repeat: one card, today's buttons on the next session, the rest behind "Show all"
  const renderSeries = (key: string, group: ClubEvent[]) => {
    const sessions = [...group].sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));
    const coming = sessions.filter(e => !isPastEvent(e, now));
    const done = sessions.filter(e => isPastEvent(e, now)).reverse();
    const focus = coming[0] || done[0];
    const first = sessions[0];
    const last = sessions[sessions.length - 1];
    const open = openSeries === key;
    const time = new Date(first.start_time).toLocaleTimeString(DATE_LOCALE, { hour: 'numeric', minute: '2-digit' });
    const weekday = new Date(first.start_time).toLocaleDateString(DATE_LOCALE, { weekday: 'long' });
    const row = (evt: ClubEvent) => (
      <li key={evt.id} data-item-id={evt.id}>
        <span className="ev-series-day">{formatShortDay(evt.start_time)}<small>{new Date(evt.start_time).toLocaleTimeString(DATE_LOCALE, { hour: 'numeric', minute: '2-digit' })}</small></span>
        <span className="ev-series-state">
          {evt.completed_at
            ? <span className="admin-pill is-ok"><Check size={11} aria-hidden="true" /> Completed</span>
            : evt.id === coming[0]?.id ? <span className="admin-pill is-ok">Next</span>
              : wrapupReady && isPastEvent(evt, now) && <span className="admin-pill is-warn">Date has passed</span>}
          Checked in: {evt.rsvp_count}{evt.max_capacity > 0 ? ` / ${evt.max_capacity}` : ''}
        </span>
        <span className="row">
          {planLink(evt, 'Plan')}
          {isPastEvent(evt, now) && rollReady && canAddEvent && evt.category === 'training' && !evt.ticket_price_cents && (
            <Link href={`/${club.slug}/admin/events/roll?event=${evt.id}`} className="btn btn-secondary btn-sm row">
              <ListChecks size={14} aria-hidden="true" />
              <span>Roll</span>
            </Link>
          )}
          {isPastEvent(evt, now) && (
            <Link href={`/${club.slug}/admin/events/report?event=${evt.id}`} className="btn btn-secondary btn-sm row">
              <FileText size={14} aria-hidden="true" />
              <span>Report</span>
            </Link>
          )}
          <button type="button" onClick={() => handleOpenEdit(evt)} className="btn btn-secondary btn-sm ev-series-icon" title={`Edit ${formatShortDay(evt.start_time)}`} aria-label={`Edit the ${formatShortDay(evt.start_time)} session`}>
            <Edit2 size={14} aria-hidden="true" />
          </button>
          <button data-needs-full type="button" className="btn btn-danger btn-sm ev-series-icon" aria-label={`Delete the ${formatShortDay(evt.start_time)} session`}
            onClick={async () => {
              if (await confirmAction({ title: `Delete the ${formatShortDay(evt.start_time)} session?`, message: 'The other sessions stay. This cannot be undone.', confirmLabel: 'Delete session', danger: true })) deleteEvent(evt.id);
            }}>
            <Trash2 size={14} aria-hidden="true" />
          </button>
        </span>
      </li>
    );
    return (
      <div key={key} className="glass-panel ev-series">
        <div>
          <div className="row row-wrap" style={{ gap: '0.6rem', marginBottom: '0.4rem' }}>
            <span className="admin-pill" style={{ textTransform: 'capitalize' }}>{first.category}</span>
            {teamOf(first) && <span className="admin-pill">{teamLabel(teamOf(first)!)}</span>}
            <span className="admin-pill">{seasonOf(first)} Season</span>
            <span className="admin-pill is-ok"><Repeat size={11} aria-hidden="true" /> Every {weekday}, {sessions.length} sessions</span>
            {first.flyer_url && <span className="admin-pill"><ImageIcon size={11} aria-hidden="true" /> Flyer</span>}
          </div>
          <h3 style={{ fontSize: 'var(--text-lg)', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '0.4rem', overflowWrap: 'anywhere' }}>{first.title}</h3>
          <div className="row row-wrap" style={{ gap: '0.3rem 1.25rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            <span className="row row-tight"><Calendar size={14} aria-hidden="true" />{weekday}s · {time} · {formatShortDay(first.start_time)} to {formatShortDay(last.start_time)}</span>
            {first.location && <span className="row row-tight"><MapPin size={14} aria-hidden="true" />{first.location}</span>}
            <span>{done.length} done, {coming.length} to go</span>
          </div>
        </div>

        {!open && (
          <ol className="ev-series-strip" aria-label="Sessions">
            {sessions.map(evt => {
              const d = new Date(evt.start_time);
              const past = isPastEvent(evt, now);
              return (
                <li key={evt.id} className={past ? 'is-done' : evt.id === coming[0]?.id ? 'is-next' : undefined}>
                  <b>{d.getDate()}</b>{d.toLocaleDateString(DATE_LOCALE, { month: 'short' })}
                  {past ? <span>✓ {evt.rsvp_count}</span> : evt.id === coming[0]?.id ? <span>Next</span> : null}
                </li>
              );
            })}
          </ol>
        )}

        <div className="ev-series-next">
          <div className="ev-series-when">
            {coming.length ? 'Next session' : 'Last session'}
            <b>{formatShortDay(focus.start_time, true)}</b>
            Checked in: {focus.rsvp_count}{focus.max_capacity > 0 ? ` / ${focus.max_capacity}` : ''}
          </div>
          <div className="row row-wrap">{dayActions(focus)}</div>
        </div>

        {open && (
          <div>
            {coming.length > 0 && <><p className="ev-series-label">Coming up · {coming.length}</p><ul className="ev-series-list">{coming.map(row)}</ul></>}
            {done.length > 0 && <><p className="ev-series-label">Done · {done.length}</p><ul className="ev-series-list">{done.map(row)}</ul></>}
          </div>
        )}

        <div className="row row-wrap" style={{ justifyContent: 'space-between' }}>
          <button type="button" className="btn btn-secondary btn-sm row" aria-expanded={open} onClick={() => setOpenSeries(open ? null : key)}>
            {open ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
            <span>{open ? 'Hide sessions' : `Show all ${sessions.length} sessions`}</span>
          </button>
          {coming.length > 0 && (
            <div className="row row-wrap">
              <button type="button" className="btn btn-secondary btn-sm row" onClick={() => handleOpenEdit(coming[0], coming.map(e => e.id))}>
                <Edit2 size={14} aria-hidden="true" />
                <span>Edit all coming sessions</span>
              </button>
              <button data-needs-full type="button" className="btn btn-danger btn-sm ev-series-icon" aria-label={`Delete the ${coming.length} coming sessions of ${first.title}`} title="Delete the coming sessions"
                onClick={async () => {
                  if (await confirmAction({ title: `Delete ${coming.length} coming session${coming.length === 1 ? '' : 's'}?`, message: `Every session of "${first.title}" from ${formatShortDay(coming[0].start_time)} on is deleted. Past sessions and their reports stay. This cannot be undone.`, confirmLabel: 'Delete sessions', danger: true })) {
                    coming.forEach(e => deleteEvent(e.id));
                  }
                }}>
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>Events and training</h1>
          <p>Training sessions, AGMs, trials and socials, with QR check-in at the door.</p>
        </div>

        <div className="admin-head-actions">
          <button type="button" onClick={() => handleOpenAdd()} className="btn btn-primary row">
            <Plus size={16} aria-hidden="true" />
            <span>Add an event</span>
          </button>
        </div>
      </div>

      {rollReady && canAddEvent && <TrainingToday club={club} sessions={trainingToday(events, club.id)} />}

      <div className="admin-toolbar">
        <div className="admin-chips" role="group" aria-label="Show">
          {whenChips.map(({ key, label, n }) => (
            <button data-view-ok type="button" className="admin-chip" key={key} aria-pressed={whenFilter === key} onClick={() => setWhenFilter(key)}>
              {label} <span className="num">{n}</span>
            </button>
          ))}
        </div>
        <div className="admin-toolbar-end">
          <select data-view-ok aria-label="Event type" className="form-input" value={typeFilter} onChange={e => setTypeFilter(e.target.value as 'ALL' | EventCategory)}>
            <option value="ALL">All types</option>
            {EVENT_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select data-view-ok aria-label="Season" className="form-input" value={seasonFilter} onChange={e => setSeasonFilter(e.target.value)}>
            <option value="ALL">All seasons</option>
            {seasonNames.map(name => (
              <option key={name} value={name}>{name}{clubSeasons.find(s => s.name === name)?.is_current ? ' (current)' : ''}</option>
            ))}
          </select>
          <select data-view-ok aria-label="Order" className="form-input" value={order} onChange={e => setOrder(e.target.value as DateOrder)}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </div>
      </div>

      {/* Events Table / Grid */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {filteredEvents.length === 0 ? (
          <div className="admin-panel admin-empty">
            <p style={{ margin: 0 }}>
              {clubEvents.length === 0 ? 'No events yet. Add an event to create your first one.' : 'No events match these filters.'}
            </p>
          </div>
        ) : (
          groupRepeats(filteredEvents).map(({ key, sessions }) => { if (sessions.length > 1) return renderSeries(key, sessions); const evt = sessions[0]; return (
            <div
              key={evt.id}
              data-item-id={evt.id}
              className="glass-panel"
              style={{
                padding: '1.5rem',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '1.5rem',
              }}
            >
              <div style={{ flex: 1, minWidth: 'min(260px, 100%)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.4rem', flexWrap: 'wrap' }}>
                  <span className="admin-pill" style={{ textTransform: 'capitalize' }}>
                    {evt.category}
                  </span>
                  {teamOf(evt) && <span className="admin-pill">{teamLabel(teamOf(evt)!)}</span>}
                  {evt.category === 'tournament' && evt.cup_format && (
                    <span className="admin-pill">{CUP_FORMATS.find(([v]) => v === evt.cup_format)?.[1]}</span>
                  )}
                  <span className="admin-pill">
                    {evt.season || activeSeason?.name || defaultSeasonLabel()} Season
                  </span>
                  {evt.completed_at
                    ? <span className="admin-pill is-ok"><Check size={11} aria-hidden="true" /> Completed</span>
                    : wrapupReady && isPastEvent(evt, now) && <span className="admin-pill is-warn">Date has passed</span>}
                  <span className="text-meta">
                    Checked in: {evt.rsvp_count}{evt.max_capacity > 0 ? ` / ${evt.max_capacity}` : ''}
                  </span>
                  {(evt.ticket_price_cents ?? 0) > 0 && (
                    <span className="admin-pill">
                      {formatMoney(evt.ticket_price_cents ?? 0, currency)} ticket, {ticketsSold[evt.id] || 0} sold
                    </span>
                  )}
                  {evt.flyer_url && (
                    <span className="admin-pill">
                      <ImageIcon size={11} aria-hidden="true" /> Flyer
                    </span>
                  )}
                  {(() => {
                    const games = clubMatches.filter(m => m.event_id === evt.id).length;
                    return games > 0 ? (
                      <span className="admin-pill is-ok">
                        <Trophy size={11} aria-hidden="true" /> {games} fixture{games === 1 ? '' : 's'}
                      </span>
                    ) : null;
                  })()}
                </div>

              <h3 style={{ fontSize: 'var(--text-lg)', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '0.4rem', overflowWrap: 'anywhere' }}>
                {evt.title}
              </h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '0.75rem', lineHeight: 1.5 }}>
                {evt.description}
              </p>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.25rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                <span className="row row-tight">
                  <Calendar size={14} aria-hidden="true" />
                  {formatShortDay(evt.start_time, true)}
                </span>
                <span className="row row-tight">
                  <MapPin size={14} aria-hidden="true" />
                  {evt.location}
                </span>
              </div>
            </div>

            {/* An outside cup whose games are all played: did we go through? (full width, under the buttons) */}
            {canLinkFixtures && cupAsks(evt, clubMatches).map(ask => (
              <div key={ask.last.id} style={{ order: 1, flexBasis: '100%' }}>
                <CupAskPanel clubSlug={club.slug} event={evt} ask={ask} teamName={cupTeamName(club, clubTeams, ask)} onOut={() => setCompletingId(evt.id)} />
              </div>
            ))}

            {/* Action Buttons */}
            <div className="row row-wrap">
              {dayActions(evt)}

              <button
                type="button"
                onClick={() => handleOpenEdit(evt)}
                title={`Edit ${evt.title}`}
                aria-label={`Edit ${evt.title}`}
                className="btn btn-secondary btn-sm"
                style={{ minWidth: '40px', minHeight: '40px' }}
              >
                <Edit2 size={14} aria-hidden="true" />
              </button>

              <button data-needs-full
                type="button"
                onClick={async () => {
                  if (await confirmAction({ title: `Delete "${evt.title}"?`, message: 'This cannot be undone.', confirmLabel: 'Delete event', danger: true })) {
                    deleteEvent(evt.id);
                  }
                }}
                title={`Delete ${evt.title}`}
                aria-label={`Delete ${evt.title}`}
                className="btn btn-danger btn-sm"
                style={{ minWidth: '40px', minHeight: '40px' }}
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        );}))}
      </div>

      <TrainingAttendance club={club} events={filteredEvents} />

      {/* Add / Edit Event Modal */}
      {modalOpen && (
        <div style={{
          position: 'fixed',
          inset: 0,
          overflowY: 'auto',
          overscrollBehavior: 'contain',
          zIndex: 999,
          background: 'var(--color-scrim)',
          backdropFilter: 'blur(12px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem',
        }}>
          <PopupPanel onClose={() => setModalOpen(false)} label="Event details" className="glass-panel" style={{
            margin: 'auto',
            width: '100%',
            maxWidth: '560px',
            background: 'var(--bg-surface-elevated)',
            border: '1px solid var(--border-medium)',
            borderRadius: 'var(--radius-xl)',
            padding: '2rem',
          }}>
            <div className="section-head">
              <h3 style={{ fontSize: 'var(--text-xl)', fontWeight: 600, color: 'var(--text-primary)' }}>
                {seriesIds ? `Edit ${seriesIds.length} coming sessions` : editingEventId ? 'Edit event' : 'Add an event'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="admin-icon-btn" aria-label="Close">
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSave}>
              <div className="form-group">
                <label htmlFor="events-event-title" className="form-label">Event Title *</label>
                <input id="events-event-title"
                  type="text"
                  required
                  className="form-input"
                  placeholder="e.g. Senior Open Training Session"
                  value={form.title}
                  onChange={e => setForm({ ...form, title: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label htmlFor="events-associated-season" className="form-label">Associated Season</label>
                <select id="events-associated-season"
                  className="form-select"
                  value={form.season}
                  onChange={e => setForm({ ...form, season: e.target.value })}
                >
                  {clubSeasons.map(s => (
                    <option key={s.id} value={s.name}>
                      {s.name} {s.is_current ? '(Current Active Season)' : ''}
                    </option>
                  ))}
                  {!clubSeasons.some(s => s.name === form.season) && (
                    <option value={form.season}>{form.season}</option>
                  )}
                </select>
              </div>

              <div className="form-row-2" style={{ gap: '1rem' }}>
                <div className="form-group">
                  <label htmlFor="events-category" className="form-label">Category</label>
                  <select id="events-category"
                    className="form-select"
                    value={form.category}
                    onChange={e => setForm({ ...form, category: e.target.value as EventCategory })}
                  >
                    {EVENT_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="events-max-attendees-capacity" className="form-label">Max Attendees (0 = no limit)</label>
                  <input id="events-max-attendees-capacity"
                    type="number"
                    min={0}
                    className="form-input"
                    value={form.max_capacity}
                    onChange={e => setForm({ ...form, max_capacity: Number(e.target.value) })}
                  />
                </div>
              </div>

              {rollReady && teams.length > 1 && (
                <div className="form-group">
                  <label htmlFor="events-team" className="form-label">Who is it for?</label>
                  <select id="events-team" className="form-select" value={form.team_id} onChange={e => setForm({ ...form, team_id: e.target.value })} aria-describedby="events-team-hint">
                    <option value="">Whole club</option>
                    {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                  <p id="events-team-hint" className="text-note" style={{ margin: '0.3rem 0 0' }}>
                    {form.team_id
                      ? `Only ${teams.find(t => t.id === form.team_id)?.name || 'that team'} players and their parents are asked if they can come.`
                      : 'All players and parents in the club are asked if they can come.'}
                  </p>
                </div>
              )}

              {cupFormatReady && form.category === 'tournament' && (
                <fieldset className="form-group" style={{ border: 0, padding: 0, minWidth: 0 }}>
                  <legend className="form-label">How is the cup played?</legend>
                  <div className="admin-chips" style={{ flexWrap: 'wrap', overflow: 'visible' }}>
                    {CUP_FORMATS.map(([value, label]) => (
                      <button key={value} type="button" className="admin-chip" aria-pressed={form.cup_format === value} onClick={() => setForm({ ...form, cup_format: value })}>{label}</button>
                    ))}
                    <button type="button" className="admin-chip" aria-pressed={!form.cup_format} onClick={() => setForm({ ...form, cup_format: '' })}>Not sure</button>
                  </div>
                  <div className="text-meta" style={{ marginTop: '0.45rem' }}>
                    For a cup you enter. After your last group game we&apos;ll ask if you went through, then help you add the next game.
                  </div>
                </fieldset>
              )}

              <div className="form-row-2" style={{ gap: '1rem' }}>
                <div className="form-group">
                  <label htmlFor="events-start-date-time" className="form-label">Start Date & Time</label>
                  <input id="events-start-date-time"
                    type="datetime-local"
                    className="form-input"
                    value={form.start_time}
                    onChange={e => setForm({ ...form, start_time: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="events-location-pitch" className="form-label">Location / Pitch</label>
                  <input id="events-location-pitch"
                    type="text"
                    className="form-input"
                    value={form.location}
                    onChange={e => setForm({ ...form, location: e.target.value })}
                  />
                </div>
              </div>

              {/* Same ground search as fixtures; picking a ground fills the location (still editable) */}
              {groundReady && (
                <MatchGroundPicker clubId={club.id} groundId={form.ground_id} pitch="" page="event" preferHome={!editingEventId}
                  onChange={g => setForm(f => ({ ...f, ground_id: g?.id || '', location: g ? venueText(g.name, '') : f.location }))} />
              )}

              <div className="form-group">
                <label htmlFor="events-description-instructions" className="form-label">Description & Instructions</label>
                <textarea id="events-description-instructions"
                  rows={3}
                  className="form-textarea"
                  value={form.description}
                  onChange={e => setForm({ ...form, description: e.target.value })}
                />
              </div>

              {flyersReady && (
                <div className="form-group">
                  <ImageUploadZone
                    clubId={club.id}
                    label="Event Flyer (optional)"
                    recommendedText="A poster or flyer, portrait or landscape (PNG, JPG, WebP up to 5MB). Shown on the public event page."
                    currentImageUrl={form.flyer_url}
                    folder="event-flyers"
                    maxDimension={1600}
                    onUploadComplete={url => setForm(f => ({ ...f, flyer_url: url }))}
                  />
                </div>
              )}
              {flyersReady === false && (
                <p className="text-note" style={{ margin: '0 0 1rem' }}>
                  Event flyers turn on after a quick database update (migration 20261115_event_flyers.sql).
                </p>
              )}

              <div className="form-row-2" style={{ gap: '1rem' }}>
                <div className="form-group">
                  <label htmlFor="events-ticket-price" className="form-label">Ticket price ({currency})</label>
                  <input id="events-ticket-price"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    placeholder="Free entry"
                    className="form-input"
                    value={form.ticket_price}
                    onChange={e => setForm({ ...form, ticket_price: e.target.value })}
                    aria-describedby="events-ticket-price-hint"
                  />
                  <p id="events-ticket-price-hint" className="text-note" style={{ margin: '0.3rem 0 0' }}>
                    A price sells tickets on the public event page, up to the capacity: by card, or by bank transfer once the treasurer verifies the receipt in Finance. Only ticket holders get in.
                  </p>
                  {memberPricesReady && Number(form.ticket_price) > 0 && (
                    <div style={{ marginTop: '0.75rem' }}>
                      <label htmlFor="events-ticket-member-price" className="form-label">Member ticket price ({currency})</label>
                      <input id="events-ticket-member-price" type="number" inputMode="decimal" min="0.01" step="0.01" placeholder="Same price" className="form-input"
                        value={form.ticket_member_price} onChange={e => setForm({ ...form, ticket_member_price: e.target.value })}
                        aria-describedby="events-ticket-member-price-hint" />
                      <p id="events-ticket-member-price-hint" className="text-note" style={{ margin: '0.3rem 0 0' }}>
                        For signed-in members with an active membership, on every ticket they buy.
                      </p>
                    </div>
                  )}
                  {canSell === false && Number(form.ticket_price) > 0 && (
                    <p role="alert" style={{ margin: '0.4rem 0 0', padding: '0.5rem 0.7rem', borderRadius: '8px', fontSize: '0.8rem', border: '1px solid var(--color-warn-line)', background: 'var(--color-warn-wash)', color: 'var(--text-primary)' }}>
                      Card payments and bank details aren&apos;t set up yet, so tickets can&apos;t be bought.{' '}
                      <a href={`/${club.slug}/admin/finance?tab=settings`} style={{ color: 'var(--club-ink)', fontWeight: 700 }}>Set up payments</a>
                    </p>
                  )}
                </div>

                {!editingEventId && (
                  <div className="form-group">
                    <label htmlFor="events-repeat-weeks" className="form-label">Repeat</label>
                    <select id="events-repeat-weeks"
                      className="form-select"
                      value={form.repeat_weeks}
                      onChange={e => setForm({ ...form, repeat_weeks: Number(e.target.value) })}
                    >
                      <option value={1}>Does not repeat</option>
                      {Array.from({ length: MAX_REPEAT_WEEKS - 1 }, (_, i) => i + 2).map(n => (
                        <option key={n} value={n}>Weekly, {n} sessions</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.85rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.door_qr_checkin_enabled}
                  onChange={e => setForm({ ...form, door_qr_checkin_enabled: e.target.checked })}
                />
                Allow attendees to self check-in via door QR code
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.5rem' }}>
                <button type="button" onClick={() => setModalOpen(false)} className="btn btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  {!editingEventId && form.repeat_weeks > 1 ? `Create ${form.repeat_weeks} Sessions` : 'Save Event'}
                </button>
              </div>
            </form>
          </PopupPanel>
        </div>
      )}

      {/* Self Check-In QR Code Modal */}
      {qrModalEvent && (
        <DoorCheckinQrModal
          badgeLabel="SELF CHECK-IN STATION"
          title={qrModalEvent.title}
          subtitle={`${qrModalEvent.location}, ${formatShortDay(qrModalEvent.start_time, true)}`}
          checkinUrl={doorCheckinUrl}
          disabledNotice={!qrModalEvent.door_qr_checkin_enabled ? 'Self check-in is turned off for this event. Enable it in Edit Event to let this QR code work.' : undefined}
          onClose={() => setQrModalEvent(null)}
          extraActions={
            <button
              type="button"
              onClick={() => {
                const target = qrModalEvent;
                setQrModalEvent(null);
                setPrintPosterEvent(target);
              }}
              className="btn btn-primary btn-sm row"
            >
              <Printer size={14} />
              <span>Print Door Poster</span>
            </button>
          }
        />
      )}

      {printPosterEvent && (
        <CheckinPoster
          club={club}
          title={printPosterEvent.title}
          details={`${printPosterEvent.location}, ${new Date(printPosterEvent.start_time).toLocaleDateString(DATE_LOCALE, { weekday: 'long', month: 'long', day: 'numeric' })} at ${new Date(printPosterEvent.start_time).toLocaleTimeString(DATE_LOCALE, { hour: 'numeric', minute: '2-digit' })}`}
          checkinUrl={doorCheckinUrl}
          eventId={printPosterEvent.id}
          disabledNotice={!printPosterEvent.door_qr_checkin_enabled ? 'Self check-in is turned off for this event, so this QR code won\'t work until you turn it on in Edit Event.' : undefined}
          onClose={() => setPrintPosterEvent(null)}
        />
      )}

      {completingEvent && (
        <CompleteEventModal
          club={club}
          event={completingEvent}
          matches={clubMatches}
          matchEvents={matchEvents}
          clubTeams={clubTeams}
          askFinish={writeupReady}
          onConfirm={extra => markCompleted(completingEvent, extra)}
          onClose={() => setCompletingId(null)}
        />
      )}

      {posterEvent && (
        <EventFixturesPoster club={club} event={posterEvent} games={gamesIn(posterEvent.id)} clubTeams={clubTeams} onClose={() => setPosterEventId(null)} />
      )}

      {fixturesEvent && (
        <EventFixturesModal
          event={fixturesEvent}
          club={club}
          clubTeams={clubTeams}
          matches={clubMatches}
          onLink={m => {
            // The game's competition becomes the event's name (it can still be changed on the fixture)
            updateMatch(m.id, { event_id: fixturesEvent.id, competition: fixturesEvent.title });
            setToastMessage(`Linked to ${fixturesEvent.title}`);
            setTimeout(() => setToastMessage(null), 3500);
          }}
          onUnlink={m => {
            updateMatch(m.id, { event_id: null });
            setToastMessage(`Unlinked from ${fixturesEvent.title}`);
            setTimeout(() => setToastMessage(null), 3500);
          }}
          onOut={() => { setFixturesEventId(null); setCompletingId(fixturesEvent.id); }}
          onClose={() => setFixturesEventId(null)}
        />
      )}

      {flyerEvent && (
        <EventFlyerMaker
          club={club}
          event={flyerEvent}
          price={(flyerEvent.ticket_price_cents ?? 0) > 0 ? formatMoney(flyerEvent.ticket_price_cents ?? 0, currency) : undefined}
          canSaveFlyer={flyersReady === true}
          onSaveFlyer={url => {
            updateEvent(flyerEvent.id, { flyer_url: url });
            setToastMessage(`Flyer saved to "${flyerEvent.title}"`);
            setTimeout(() => setToastMessage(null), 3500);
          }}
          onClose={() => setFlyerEvent(null)}
        />
      )}

      {/* QR Scanner Check-in Reticle Modal */}
      {scannerEvent && (
        <QRScannerModal
          isOpen={Boolean(scannerEvent)}
          onClose={() => setScannerEvent(null)}
          targetEvent={scannerEvent}
          mode="event_checkin"
        />
      )}

      {/* Floating Live Toast Notification */}
      {toastMessage && (
        <div role="status" className="admin-save-toast">
          <CheckCircle2 size={18} aria-hidden="true" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
