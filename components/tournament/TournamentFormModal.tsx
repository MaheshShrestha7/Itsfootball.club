'use client';

import React, { useState } from 'react';
import { useClub } from '@/lib/club-context';
import { Club, HeroSliderPinnedItem, TieBreaker, Tournament, TournamentFormat, TournamentParticipant, TournamentPrize } from '@/lib/supabase/types';
import { Trophy, X, Save, AlertTriangle, Pencil, Plus, Send } from 'lucide-react';
import ImageUploadZone from '@/components/ImageUploadZone';
import CoverPresetPicker from '@/components/CoverPresetPicker';
import { DEFAULT_CREST } from '@/lib/crest';
import { COVER_PRESETS } from '@/lib/cover-presets';
import { defaultSeasonLabel } from '@/lib/season';
import { FORMAT_NAMES, STAGE_TITLES, buildTiesheet, knockoutTiming, effectiveGroupRules, knockoutStageFor, parseTournamentDate, tieBreakerOrder, toDateTimeLocal } from '@/lib/tournament-engine';
import { ageGroupFamily, ageGroupLabel, packKickoffs, shortCode } from '@/lib/hosted-tournaments';
import { useHostedTournamentsReady, useTieBreakersReady, useTournamentGroundReady, useTournamentLengthReady, useTournamentPrizesReady } from '@/lib/use-event-fixtures-ready';
import MatchGroundPicker from '@/components/grounds/MatchGroundPicker';
import { venueText } from '@/lib/grounds';
import HalfLengthField, { parseHalfMinutes } from '@/components/HalfLengthField';
import TieBreakersEditor from '@/components/tournament/TieBreakersEditor';
import { confirmAction } from '@/components/ConfirmDialog';
import PopupPanel from '@/components/PopupPanel';
import { TeamEditor, type ContactFields } from '@/components/tournament/GuestTeamsPanel';
import { saveLink, useLinksReady, type LinkPick } from '@/lib/tournament-links';
import { getAccessToken, getSupabaseClient } from '@/lib/supabase/client';
import { isEventClub } from '@/lib/public-tournaments';
import { getDefaultHeroPinnedItems } from '@/lib/hero-slider-utils';
import { tournamentPath } from '@/lib/slugs';
import '@/components/tournament/hosted.css';

// A team that was already in the tournament keeps its id (and with it its crest, entry link and squad)
type ParticipantInput = Omit<TournamentParticipant, 'id' | 'tournament_id'> & { id?: string };

/** Create a tournament, or edit one when `tournament` is given */
const NEW_EVENT = 'new';

/** A prize without its winner: other age groups and new cups copy what is on offer, not who won it */
const prizeOnly = ({ label, prize }: TournamentPrize): TournamentPrize => ({ label, prize });

export default function TournamentFormModal({
  club,
  tournament,
  ageGroupOf,
  part,
  onClose,
  onSaved,
}: {
  club: Club;
  tournament?: Tournament;
  /** Editing one age group of a cup with several: 'cup' = the details every age group shares (saved to all of them),
   *  'age' = this age group's own settings. Left out: the whole form, as for a cup with one age group. */
  part?: 'cup' | 'age';
  /** New age group of this hosted tournament: starts from its settings, with its own teams and draw */
  ageGroupOf?: Tournament;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { tournaments, internalTeams, tournamentParticipants, matches, events, news, createTournament, saveTournament, addEvent, updateEvent, updateClubBranding, getActiveSeason, saveNow } = useClub();
  const hosted = useHostedTournamentsReady();
  const tieReady = useTieBreakersReady();
  const lengthReady = useTournamentLengthReady();
  const prizesReady = useTournamentPrizesReady();
  const groundReady = useTournamentGroundReady();
  // A new age group copies the event's settings; its teams start empty
  const base = tournament ?? ageGroupOf;
  const clubInternalTeams = internalTeams.filter(t => t.club_id === club.id);
  const existing = tournament ? tournamentParticipants.filter(p => p.tournament_id === tournament.id) : [];
  const isEdit = !!tournament;
  // Which fields show: the cup's shared details, this age group's own settings, or both
  const showCup = part !== 'age';
  const showAge = part !== 'cup';
  const family = tournament && part ? ageGroupFamily(tournaments, tournament) : [];
  const others = family.filter(t => t.id !== tournament?.id);
  const prizeKey = (list?: TournamentPrize[] | null) => JSON.stringify((list ?? []).filter(p => p?.label && p?.prize));
  // Another age group whose prizes differ from these, to copy from
  const differs = part === 'age' ? others.find(t => prizeKey(t.prizes) !== prizeKey(tournament?.prizes)) : undefined;
  const [prizesEverywhere, setPrizesEverywhere] = useState(false);

  const startDefault = new Date();
  startDefault.setHours(15, 0, 0, 0);
  const [name, setName] = useState(base?.name ?? '');
  const [season, setSeason] = useState(base?.season ?? (getActiveSeason(club.id)?.name || defaultSeasonLabel()));
  const [format, setFormat] = useState<TournamentFormat>(base?.format ?? 'group_knockout');
  const [venue, setVenue] = useState(base?.venue ?? club.stadium_name ?? '');
  const [groundId, setGroundId] = useState(base?.ground_id ?? '');
  const [bannerUrl, setBannerUrl] = useState(base?.banner_url ?? COVER_PRESETS[0].url);
  const [startAt, setStartAt] = useState(toDateTimeLocal(base?.start_date ?? startDefault.toISOString()));
  const [endAt, setEndAt] = useState(
    // A new cup ends the same day: most hosted cups are one day
    toDateTimeLocal(base ? base.end_date : new Date(startDefault.getTime() + 3 * 3600000).toISOString())
  );
  const [description, setDescription] = useState(base?.description ?? '');
  const [groupCount, setGroupCount] = useState(base?.group_count ?? 2);
  const [teamsAdvancing, setTeamsAdvancing] = useState(base?.teams_advancing_per_group ?? 2);
  const [hasThirdPlace, setHasThirdPlace] = useState(base?.has_third_place_match ?? true);
  // Points for the group tables (a knockout has none)
  const [points, setPoints] = useState({ win: base?.points_win ?? 3, draw: base?.points_draw ?? 1, loss: base?.points_loss ?? 0 });
  const [tieBreakers, setTieBreakers] = useState<TieBreaker[]>(tieBreakerOrder(base?.tie_breakers));
  // Hosted tournament settings (migration 20261180)
  const [ageGroup, setAgeGroup] = useState(tournament?.age_group ?? '');
  const [isJunior, setIsJunior] = useState(base?.is_junior ?? false);
  const [timed, setTimed] = useState(base ? !!base.match_minutes : true); // most one-day cups need times and pitches, so a new cup starts with them on
  const [matchMinutes, setMatchMinutes] = useState(base?.match_minutes ?? 25);
  const [pitches, setPitches] = useState(base?.pitches ?? 2);
  const [dayEnd, setDayEnd] = useState(base?.day_end_time ?? '17:00');
  // Game length per stage (migration 20261194); empty = the usual 2 x 45
  const [groupHalf, setGroupHalf] = useState(base?.half_minutes ? String(base.half_minutes) : '');
  const [koHalf, setKoHalf] = useState(base?.ko_half_minutes ? String(base.ko_half_minutes) : '');
  const [finalHalf, setFinalHalf] = useState(base?.final_half_minutes ? String(base.final_half_minutes) : '');
  const [koSlot, setKoSlot] = useState(base?.ko_match_minutes ? String(base.ko_match_minutes) : '');
  const [koBreak, setKoBreak] = useState(base?.ko_break_minutes ? String(base.ko_break_minutes) : '');
  const [entryFee, setEntryFee] = useState(base?.entry_fee_cents ? (base.entry_fee_cents / 100).toFixed(2) : '');
  const [deadline, setDeadline] = useState(toDateTimeLocal(base?.entry_deadline ?? undefined));
  const [maxSquad, setMaxSquad] = useState(base?.max_squad ? String(base.max_squad) : '');
  const [teamInfo, setTeamInfo] = useState(base?.team_info ?? '');
  const [prizes, setPrizes] = useState<TournamentPrize[]>(base?.prizes?.length ? (base === tournament ? base.prizes : base.prizes.map(prizeOnly)) : []);
  const [organiser, setOrganiser] = useState(base?.organiser_name ?? '');
  const [orgPhone, setOrgPhone] = useState(base?.organiser_phone ?? '');
  const [orgEmail, setOrgEmail] = useState(base?.organiser_email ?? '');
  // A cup with no event yet (a new one, or one made before this) gets its own by default, so it shows in
  // Events and the calendar. Not a new age group: it shares the cup's event.
  const offerNewEvent = hosted && showCup && !ageGroupOf && !isEventClub(club) && !base?.event_id && !tournament?.parent_id;
  const [eventChoice, setEventChoice] = useState(base?.event_id ?? (offerNewEvent ? NEW_EVENT : ''));
  const makeEvent = offerNewEvent && eventChoice === NEW_EVENT;
  const eventId = eventChoice === NEW_EVENT ? '' : eventChoice;
  const clubEvents = events.filter(ev => ev.club_id === club.id).sort((a, b) => b.start_time.localeCompare(a.start_time)).slice(0, 40);
  const [selectedInternalTeamIds, setSelectedInternalTeamIds] = useState<string[]>(
    isEdit
      ? existing.filter(p => p.team_type === 'internal' && p.internal_team_id).map(p => p.internal_team_id!)
      : []
  );
  // Own club teams are opt-in: a hosted cup is often all guest clubs
  const [withOwn, setWithOwn] = useState(selectedInternalTeamIds.length > 0);
  const [externalTeams, setExternalTeams] = useState<ParticipantInput[]>(
    existing.filter(p => p.team_type === 'external').map(({ tournament_id: _t, ...p }) => p)
  );
  const [newExternalName, setNewExternalName] = useState('');
  const [newExternalCode, setNewExternalCode] = useState('');
  const [editingGuest, setEditingGuest] = useState<number | 'new' | null>(null);
  // Each new guest club's private contact, by lower-case name. Saved to its entry once the
  // tournament exists; only on a new tournament (an existing one has the Teams tab for this).
  const [contacts, setContacts] = useState<Record<string, ContactFields>>({});
  const [sending, setSending] = useState(false);
  const askContacts = hosted && !isEdit && !isEventClub(club);
  // Guest clubs picked from "Find a club on itsfootball.club", by lower-case name; linked once the teams are saved
  const [picks, setPicks] = useState<Record<string, LinkPick>>({});
  const linksReady = useLinksReady(askContacts);
  const emailCount = askContacts ? externalTeams.filter(t => contacts[t.name.toLowerCase()]?.contact_email).length : 0;
  const [error, setError] = useState<string | null>(null);

  const ownIds = withOwn ? selectedInternalTeamIds : [];
  const teamCount = ownIds.length + externalTeams.length;
  const rules = effectiveGroupRules({ group_count: groupCount, teams_advancing_per_group: teamsAdvancing }, teamCount);
  const qualifiers = rules.groupCount * rules.advancing;

  const handleAddExternalTeam = () => {
    const teamName = newExternalName.trim();
    if (!teamName) return;
    setExternalTeams(prev => [...prev, { team_type: 'external', name: teamName, short_name: newExternalCode.trim() || shortCode(teamName), logo_url: DEFAULT_CREST }]);
    setNewExternalName('');
    setNewExternalCode('');
  };

  const hostedFields = (): Partial<Tournament> => {
    const fee = Math.round(parseFloat(entryFee) * 100);
    const close = deadline ? new Date(deadline) : null;
    const squad = parseInt(maxSquad, 10);
    return {
      age_group: ageGroup.trim() || null,
      is_junior: isJunior,
      match_minutes: timed ? Math.min(180, Math.max(5, matchMinutes || 25)) : null,
      pitches: timed ? Math.min(20, Math.max(1, pitches || 1)) : null,
      day_end_time: timed && /^\d{2}:\d{2}$/.test(dayEnd) ? dayEnd : null,
      entry_fee_cents: fee > 0 ? fee : null,
      entry_deadline: close && !isNaN(close.getTime()) ? close.toISOString() : null,
      max_squad: squad > 0 ? Math.min(60, squad) : null,
      team_info: teamInfo.trim().slice(0, 4000) || null,
      event_id: eventId || null,
      ...(ageGroupOf && !isEdit ? { parent_id: ageGroupOf.parent_id || ageGroupOf.id } : {}),
    };
  };

  const prizeFields = (): Partial<Tournament> => {
    // Keeps any winner saved from the Awards card
    const list = prizes.map(p => ({ ...p, label: p.label.trim().slice(0, 60), prize: p.prize.trim().slice(0, 120) })).filter(p => p.label && p.prize).slice(0, 20);
    return {
      prizes: list.length ? list : null,
      organiser_name: organiser.trim().slice(0, 120) || null,
      organiser_phone: orgPhone.trim().slice(0, 40) || null,
      organiser_email: orgEmail.trim().slice(0, 200) || null,
    };
  };

  const halfOf = (text: string) => { const p = parseHalfMinutes(text); return p.empty ? null : p.minutes; };
  const halfInvalid = (text: string) => { const p = parseHalfMinutes(text); return !p.empty && p.minutes === null; };
  const minutesOf = (text: string, min: number, max: number) => { const n = parseInt(text, 10); return n >= min ? Math.min(max, n) : null; };
  const lengthFields = (): Partial<Tournament> => ({
    half_minutes: format === 'knockout' ? null : halfOf(groupHalf),
    ko_half_minutes: format === 'league' ? null : halfOf(koHalf),
    final_half_minutes: format === 'league' ? null : halfOf(finalHalf),
    ko_match_minutes: timed && format === 'group_knockout' ? minutesOf(koSlot, 5, 180) : null,
    ko_break_minutes: timed && format === 'group_knockout' ? minutesOf(koBreak, 0, 240) : null,
  });

  // How the day works out with these settings: games, days and when the last one finishes
  const preview = (() => {
    if (!hosted || !timed) return null;
    const start = parseTournamentDate(startAt ? new Date(startAt).toISOString() : undefined);
    if (!start || teamCount < 2) return null;
    const draft = {
      id: 'preview', club_id: club.id, name: name || 'Cup', slug: 'preview', season, format, status: 'draft', points_win: points.win, points_draw: points.draw, points_loss: points.loss,
      group_count: groupCount, teams_advancing_per_group: teamsAdvancing, has_third_place_match: format !== 'league' && hasThirdPlace,
      start_date: start.toISOString(), end_date: endAt ? new Date(endAt).toISOString() : undefined,
    } as Tournament;
    const teams = Array.from({ length: teamCount }, (_, i) => ({ id: `p${i}`, tournament_id: 'preview', team_type: 'external' as const, name: `Team ${i + 1}`, short_name: `T${i + 1}`, logo_url: '' }));
    const games = buildTiesheet(draft, teams).matches;
    const lengths = lengthReady ? lengthFields() : {};
    const koTiming = knockoutTiming({ format, match_minutes: matchMinutes, ko_match_minutes: null, ko_break_minutes: null, ...lengths });
    const res = packKickoffs(games, { start, end: endAt ? new Date(endAt) : null, matchMinutes, pitches, dayEnd, ...koTiming });
    // A game longer than its slot runs into the next one on the same pitch
    const tooLong = (half: number | null | undefined, slot: number) => (half ?? 45) * 2 > slot ? `A 2 x ${half ?? 45} game doesn't fit a ${slot}-minute slot.` : null;
    const groupHalfMin = lengths.half_minutes;
    const koHalfMin = lengths.ko_half_minutes ?? groupHalfMin;
    const finalHalfMin = lengths.final_half_minutes ?? koHalfMin;
    const clash = !lengthReady ? null
      : format === 'knockout' ? tooLong(koHalfMin, matchMinutes)
      : tooLong(groupHalfMin, matchMinutes) ?? (format === 'group_knockout'
        ? tooLong(koHalfMin, koTiming.koMatchMinutes || matchMinutes)?.replace('A 2', 'A knockout 2') ?? tooLong(finalHalfMin, koTiming.koMatchMinutes || matchMinutes)?.replace('A 2', 'A final of 2') ?? null
        : null);
    return { games: games.length, clash, ...res };
  })();

  /** After create: each guest's contact goes on its private entry (which makes its entry link);
   *  with sendInvites, the clubs with an email get their link straight away */
  // The new teams save in the background: keep flushing until every named team is in the database
  // (a fixed short wait missed them on slow phones, and their links and contacts silently didn't save)
  const savedTeams = async (tournamentId: string, names: string[]) => {
    const db = getSupabaseClient();
    // Only teams still on the form: a key left from a renamed team would never turn up
    const want = new Set(names.map(n => n.toLowerCase()).filter(n => externalTeams.some(t => t.name.toLowerCase() === n)));
    let teams: { id: string; name: string }[] = [];
    const deadline = Date.now() + 15000;
    while (db && Date.now() < deadline) {
      await saveNow();
      const { data } = await db.from('tournament_participants').select('id, name').eq('tournament_id', tournamentId);
      teams = data || [];
      if ([...want].every(n => teams.some(t => t.name.toLowerCase() === n))) break;
      await new Promise(resolve => setTimeout(resolve, 400));
    }
    return teams;
  };

  // Links the guest clubs picked from the search, once their team rows exist
  const saveLinks = async (tournamentId: string): Promise<string> => {
    const db = getSupabaseClient();
    if (!db) return '';
    const teams = await savedTeams(tournamentId, Object.keys(picks));
    const todo = (teams || []).filter(t => picks[t.name.toLowerCase()]);
    const errors = (await Promise.all(todo.map(t => saveLink(t.id, picks[t.name.toLowerCase()])))).filter(Boolean);
    if (errors.length) return ' Some clubs didn\'t link: open Edit on the Teams tab to try again.';
    return todo.length ? ` ${todo.length} club${todo.length === 1 ? '' : 's'} on itsfootball.club got an invitation to accept.` : '';
  };

  const saveContacts = async (tournamentId: string, sendInvites: boolean): Promise<string> => {
    const db = getSupabaseClient();
    if (!db) return ' Add the club emails on the Teams tab.';
    setSending(true);
    try {
      // The new teams save in the background; their entries point at them, so they go first
      const teams = await savedTeams(tournamentId, Object.keys(contacts));
      const rows = (teams || []).flatMap(t => {
        const c = contacts[t.name.toLowerCase()];
        return c && Object.values(c).some(Boolean)
          // tournament_id and club_id are filled in by the database from the team
          ? [{ participant_id: t.id, tournament_id: tournamentId, club_id: '00000000-0000-0000-0000-000000000000', entry_key: `te-${crypto.randomUUID().replace(/-/g, '')}`, ...c }]
          : [];
      });
      if (!rows.length) return '';
      const { error: err } = await db.from('tournament_entries').insert(rows);
      if (err) return ' The club contacts didn\'t save: add them on the Teams tab.';
      if (!sendInvites) return ' Send each club its entry link from the Teams tab.';
      const ids = rows.filter(row => row.contact_email).map(row => row.participant_id);
      const token = await getAccessToken();
      const res = await fetch('/api/admin/tournament-entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ clubId: club.id, tournamentId, action: 'invite', participantIds: ids }),
      }).catch(() => null);
      const out = res ? await res.json().catch(() => ({})) : {};
      return out.sent
        ? ` Entry links emailed to ${out.sent} club${out.sent === 1 ? '' : 's'}.`
        : ` The entry links didn't send${out.error ? ` (${out.error})` : ''}: use Copy link or the envelope on the Teams tab.`;
    } finally {
      setSending(false);
    }
  };

  /** The cup's own event, when the form says to make one */
  const makeCupEvent = (f: { name: string; description?: string; season: string; start?: string; end?: string; venue?: string }) => makeEvent ? addEvent({
    club_id: club.id,
    title: f.name,
    description: f.description || '',
    category: 'tournament',
    season: f.season,
    start_time: f.start || new Date().toISOString(),
    end_time: f.end,
    location: f.venue || '',
    max_capacity: 0,
    rsvp_count: 0,
    is_public: true,
  }) : null;

  /** Puts a new cup first on the home page slider. With nothing pinned yet the slider shows the club's
   *  usual slides, so those are kept behind it (as pinning from Events does). */
  const pinOnHome = (t: Tournament) => {
    const current = club.hero_pinned_items?.length ? club.hero_pinned_items : getDefaultHeroPinnedItems(club, matches, news, events);
    if (current.some(p => p.type === 'tournament' && p.target_id === t.id)) return;
    const pin: HeroSliderPinnedItem = {
      id: `pin-tournament-${t.id}`,
      type: 'tournament',
      target_id: t.id,
      title: t.name,
      subtitle: t.venue || club.stadium_name || '',
      badge: 'Tournament',
      image_url: t.banner_url || '',
      cta_label: 'View tournament',
      cta_link: tournamentPath(club.slug, t),
      is_active: true,
      order: 1,
    };
    updateClubBranding(club.id, { hero_pinned_items: [pin, ...current].map((p, i) => ({ ...p, order: i + 1 })) });
  };

  /** The event made with this cup follows its name, place and dates. An event the club made and
   *  named itself (its title isn't the cup's old name) is left as it is. */
  const followEvent = (changes: { title?: string; location?: string; start_time?: string; end_time?: string }) => {
    const ev = tournament && events.find(e => e.id === eventId);
    if (!ev || ev.category !== 'tournament' || ev.title !== tournament.name) return;
    updateEvent(ev.id, Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined)));
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const sendInvites = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === 'send';
    if (!name.trim()) return;
    // Cup details: the same on every age group, so they save to each one
    if (part === 'cup' && tournament) {
      const shared: Partial<Tournament> = {
        name: name.trim(),
        season,
        venue: venue.trim(),
        ...(groundReady ? { ground_id: groundId || null } : {}),
        description: description.trim(),
        banner_url: bannerUrl.trim() || COVER_PRESETS[0].url,
        ...(hosted ? { team_info: teamInfo.trim().slice(0, 4000) || null, event_id: eventId || null } : {}),
        ...(prizesReady ? {
          organiser_name: organiser.trim().slice(0, 120) || null,
          organiser_phone: orgPhone.trim().slice(0, 40) || null,
          organiser_email: orgEmail.trim().slice(0, 200) || null,
        } : {}),
      };
      // Events save before tournaments, so the cup can point at an event made in this save
      const cupEvent = makeCupEvent({ name: shared.name!, description: shared.description, season, start: tournament.start_date, end: tournament.end_date, venue: shared.venue });
      if (cupEvent) shared.event_id = cupEvent.id;
      for (const t of family.length ? family : [tournament]) saveTournament(t.id, shared);
      followEvent({ title: shared.name, location: shared.venue });
      if (cupEvent) pinOnHome({ ...tournament, ...shared } as Tournament);
      onSaved(`Saved the cup details for ${family.length > 1 ? `all ${family.length} age groups` : `"${shared.name}"`}.${cupEvent ? ' It\'s now on your Events page and the home page slider.' : ''}`);
      return;
    }
    const start = new Date(startAt);
    const end = endAt ? new Date(endAt) : null;
    if (isNaN(start.getTime())) return setError('Set a valid start date & time.');
    if (end && end < start) return setError('End date must be after the start date.');
    if (lengthReady && (halfInvalid(groupHalf) || halfInvalid(koHalf) || halfInvalid(finalHalf))) return setError('A half can be 1 to 60 minutes. For a 2 x 10 game, enter 10.');

    const names = [
      ...ownIds.map(id => clubInternalTeams.find(t => t.id === id)?.name),
      ...externalTeams.map(t => t.name),
    ].filter(Boolean).map(n => n!.toLowerCase());
    if (new Set(names).size !== names.length) return setError('Two teams share a name. Team names must be unique.');

    const participantInputs: ParticipantInput[] = [
      ...ownIds.flatMap(id => {
        const team = clubInternalTeams.find(t => t.id === id);
        const kept = existing.find(p => p.internal_team_id === id);
        return team
          ? [{ ...(kept ? { id: kept.id } : {}), team_type: 'internal' as const, internal_team_id: team.id, name: team.name, short_name: team.short_name, logo_url: team.logo_url || DEFAULT_CREST, color: team.color || 'var(--c-green)', seed: kept?.seed }]
          : [];
      }),
      // Kit second colour and staff are hosted-tournament columns (migration 20261180)
      ...externalTeams.map(t => (hosted ? t : { ...t, secondary_color: undefined, manager_name: undefined, coach_name: undefined })),
    ];

    const fields = {
      name: name.trim(),
      season,
      format,
      group_count: format === 'group_knockout' ? groupCount : undefined,
      teams_advancing_per_group: format === 'group_knockout' ? teamsAdvancing : undefined,
      has_third_place_match: format !== 'league' && hasThirdPlace,
      start_date: start.toISOString(),
      end_date: end ? end.toISOString() : undefined,
      venue: venue.trim(),
      // Migration 20261206
      ...(groundReady ? { ground_id: groundId || null } : {}),
      description: description.trim(),
      banner_url: bannerUrl.trim() || COVER_PRESETS[0].url,
      // Only once the database has these columns: sending them before would fail the whole save
      ...(hosted ? hostedFields() : {}),
      // Migration 20261194
      ...(lengthReady ? lengthFields() : {}),
      ...(prizesReady ? prizeFields() : {}),
      // Migration 20261181; a knockout has no table to split
      ...(tieReady && format !== 'knockout' ? { tie_breakers: tieBreakers } : {}),
      points_win: points.win,
      points_draw: points.draw,
      points_loss: points.loss,
    };

    if (!isEdit) {
      const slug = fields.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      // Its own event goes in first: the tournament points at it (events save before tournaments)
      const newEvent = makeCupEvent({ name: fields.name, description: fields.description, season: fields.season, start: fields.start_date, end: fields.end_date, venue: fields.venue });
      const created = createTournament(
        { ...fields, ...(newEvent ? { event_id: newEvent.id } : {}), club_id: club.id, slug: `${slug}-${Date.now().toString().slice(-4)}`, status: 'draft' },
        participantInputs,
        // The draw waits: clubs enter first, the host presses Make the draw when the teams are in
        { noDraw: true }
      );
      const linkNote = Object.keys(picks).length ? await saveLinks(created.id) : '';
      const emailNote = (askContacts && Object.keys(contacts).length ? await saveContacts(created.id, sendInvites) : '') + linkNote;
      if (!ageGroupOf && !isEventClub(club)) pinOnHome(created);
      if (ageGroupOf) {
        onSaved(`Added the ${ageGroup.trim() || fields.name} age group. Add its teams on the Teams tab.`);
        return;
      }
      const homeNote = newEvent ? ' It\'s on your Events page and the home page slider.' : ' It\'s on the home page slider.';
      onSaved(
        participantInputs.length >= 2
          ? `Created "${fields.name}" with ${participantInputs.length} teams.${homeNote}${emailNote} Open it and press Make the draw when your teams are in.`
          : `Created "${fields.name}".${homeNote}${emailNote} Add at least 2 teams, then press Make the draw.`
      );
      return;
    }

    // Structure or team list changed -> the draw has to be made again
    const teamKey = (list: { name: string }[]) => list.map(p => p.name).sort().join('|');
    const structural =
      format !== tournament.format ||
      fields.has_third_place_match !== !!tournament.has_third_place_match ||
      (format === 'group_knockout' && (groupCount !== tournament.group_count || teamsAdvancing !== tournament.teams_advancing_per_group)) ||
      teamKey(participantInputs) !== teamKey(existing);
    const played = matches.some(m => m.tournament_id === tournament.id && (m.status === 'completed' || m.status === 'live'));
    if (structural && played && !(await confirmAction({ title: 'Regenerate all fixtures?', message: 'Changing the format or teams regenerates all fixtures and clears recorded results.', confirmLabel: 'Save and regenerate', danger: true }))) {
      return;
    }
    const cupEvent = makeCupEvent({ name: fields.name, description: fields.description, season: fields.season, start: fields.start_date, end: fields.end_date, venue: fields.venue });
    // Its age groups share the cup's event
    if (cupEvent) for (const t of others) saveTournament(t.id, { event_id: cupEvent.id });
    saveTournament(tournament.id, cupEvent ? { ...fields, event_id: cupEvent.id } : fields, structural ? participantInputs : undefined);
    if (cupEvent) pinOnHome({ ...tournament, ...fields } as Tournament);
    const eventNote = cupEvent ? ' It\'s now on your Events page and the home page slider.' : '';
    if (!tournament.parent_id) followEvent({ title: fields.name, location: fields.venue, start_time: fields.start_date, end_time: fields.end_date });
    // "Use these prizes in every age group"
    const everywhere = prizesReady && prizesEverywhere && others.length > 0;
    if (everywhere) for (const t of others) saveTournament(t.id, { prizes: prizeFields().prizes?.map(prizeOnly) ?? null });
    if (everywhere) return onSaved(`Saved "${ageGroupLabel(tournament)}" and put its prizes in every age group.${eventNote}`);
    onSaved(structural ? `Saved "${fields.name}" and made the draw again.${eventNote}` : `Saved "${fields.name}".${eventNote}`);
  };

  const formatSummary =
    qualifiers < 2
      ? 'Needs more teams for a knockout stage.'
      : qualifiers === 3 && rules.groupCount === 1
      ? 'Single group (round-robin) → 1st gets a bye to the final, 2nd v 3rd in the semi-final, winner faces 1st for the title'
      : `${rules.groupCount === 1 ? 'Single group (round-robin)' : `${rules.groupCount} groups (round-robin)`} → top ${rules.advancing} per group (${qualifiers} teams) → ${STAGE_TITLES[knockoutStageFor(qualifiers)]}${qualifiers & (qualifiers - 1) ? ' (top seeds get byes)' : ''}`;
  const clamped = teamCount >= 2 && (rules.groupCount !== groupCount || rules.advancing !== teamsAdvancing);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(var(--dk-4-6-9), 0.88)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
        padding: '1rem',
      }}
      onClick={onClose}
    >
      <PopupPanel onClose={onClose} label="Tournament details"
        style={{
          // Same surface as the other tournament dialogs (.ht-dialog), not the public navy glass
          background: 'var(--bg-surface-elevated)',
          border: '1px solid var(--border-medium)',
          borderRadius: 'var(--radius-xl)',
          width: '100%',
          maxWidth: '680px',
          maxHeight: '92vh',
          overflowY: 'auto',
          boxShadow: 'var(--shadow-lg)',
          color: 'var(--text-primary)',
        }}
        onClick={e => e.stopPropagation()}
      >
        <div
          style={{
            padding: '1.25rem 1.5rem',
            borderBottom: '1px solid rgba(var(--tint-rgb), 0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div className="row">
            <Trophy size={20} color="var(--club-ink)" />
            <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>
              {part === 'cup' ? 'Cup details' : part === 'age' && tournament ? `${ageGroupLabel(tournament)} settings` : isEdit ? 'Edit tournament' : ageGroupOf ? 'Add an age group' : 'Set up a tournament'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: '1.5rem' }}>
          {part === 'cup' && others.length > 0 && (
            <p className="ht-hint" style={{ margin: '0 0 1rem' }}>Saved to every age group: {family.map(ageGroupLabel).join(', ')}.</p>
          )}
          {part === 'age' && tournament && (
            <p className="ht-hint" style={{ margin: '0 0 1rem' }}>Only for {ageGroupLabel(tournament)}. The cup name, venue, cover and organiser are in Cup details.</p>
          )}
          {showCup && <div className="form-row-2-1" style={{ gap: '1rem', marginBottom: '1rem' }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label htmlFor="tournamentformmodal-tournament-title" className="form-label">Tournament Title *</label>
              <input id="tournamentformmodal-tournament-title" className="form-input" type="text" required placeholder="e.g. Summer Intra-Club Cup" value={name} onChange={e => setName(e.target.value)} />
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label htmlFor="tournamentformmodal-season" className="form-label">Season</label>
              <input id="tournamentformmodal-season" className="form-input" type="text" value={season} onChange={e => setSeason(e.target.value)} />
            </div>
          </div>}

          {/* Schedule */}
          <div className="form-grid" style={{ marginBottom: showAge ? '0.4rem' : '1rem' }}>
            {showAge && <>
            <div className="form-group">
              <label htmlFor="tournamentformmodal-starts-date-kick-off" className="form-label">Starts (date & kick-off) *</label>
              <input id="tournamentformmodal-starts-date-kick-off" className="form-input" type="datetime-local" required value={startAt} onChange={e => {
                const v = e.target.value;
                // Ends moves with Starts so the cup keeps its length and Create isn't blocked by an old end date
                const from = new Date(startAt).getTime(), to = new Date(v).getTime(), end = new Date(endAt).getTime();
                if (v && endAt && !isNaN(from) && !isNaN(to) && !isNaN(end)) setEndAt(toDateTimeLocal(new Date(end + to - from).toISOString()));
                setStartAt(v);
              }} />
            </div>
            <div className="form-group">
              <label htmlFor="tournamentformmodal-ends" className="form-label">Ends</label>
              <input id="tournamentformmodal-ends" className="form-input" type="datetime-local" value={endAt} min={startAt} onChange={e => setEndAt(e.target.value)} />
            </div>
            </>}
            {showCup && <div className="form-group">
              <label htmlFor="tournamentformmodal-venue" className="form-label">Venue</label>
              <input id="tournamentformmodal-venue" className="form-input" type="text" placeholder="e.g. Club Ground" value={venue} onChange={e => setVenue(e.target.value)} />
            </div>}
          </div>
          {/* Same ground search as fixtures; picking a ground fills the venue (still editable) */}
          {showCup && groundReady && (
            <MatchGroundPicker clubId={club.id} groundId={groundId} pitch="" page="cup" preferHome={!base}
              onChange={g => { setGroundId(g?.id || ''); if (g) setVenue(venueText(g.name, '')); }} />
          )}
          {showAge && <p style={{ margin: '0 0 1rem 0', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            {/* With per-game kick-offs the timetable below decides the times instead */}
            {!(hosted && timed) && 'Rounds are spread evenly from the start to the end date at the start kick-off time. For a cup over several days, move the end date. '}
            Each fixture&apos;s date & time can be changed afterwards from its match card.
          </p>}

          {showCup && <div className="form-group" style={{ marginBottom: '1.25rem' }}>
            <label htmlFor="tournamentformmodal-description" className="form-label">Description</label>
            <textarea id="tournamentformmodal-description" className="form-textarea" rows={2} value={description} onChange={e => setDescription(e.target.value)} style={{ resize: 'vertical' }} />
          </div>}

          {hosted && (
            <div className="ht-form-block">
              {showAge && <>
              <div className="ht-two">
                <div className="form-group">
                  <label htmlFor="tfm-age" className="form-label">Age group {ageGroupOf ? '*' : '(optional)'}</label>
                  <input id="tfm-age" className="form-input" type="text" maxLength={32} required={!!ageGroupOf} placeholder="e.g. Under 11s" value={ageGroup} onChange={e => setAgeGroup(e.target.value)} />
                </div>
                <label className="form-check" style={{ alignSelf: 'end', marginBottom: '0.6rem' }}>
                  <input type="checkbox" checked={isJunior} onChange={e => setIsJunior(e.target.checked)} />
                  Junior players: show first name and last initial on public pages
                </label>
              </div>

              {lengthReady && (
                <div className="ht-two">
                  {format !== 'knockout' && (
                    <HalfLengthField
                      id="tfm-half"
                      label={format === 'league' ? 'Half length' : 'Group games: half length'}
                      value={groupHalf}
                      onChange={setGroupHalf}
                      placeholder={45}
                      helper={groupHalf ? `Group games are 2 x ${groupHalf} minutes.` : 'Empty = 2 x 45. The Match Centre clock calls half time at this minute.'}
                    />
                  )}
                  {format !== 'league' && (
                    <HalfLengthField
                      id="tfm-kohalf"
                      label="Knockout games: half length"
                      value={koHalf}
                      onChange={setKoHalf}
                      placeholder={halfOf(groupHalf) ?? 45}
                      helper={format === 'knockout' ? (koHalf ? `Every round before the final is 2 x ${koHalf} minutes.` : 'Empty = 2 x 45.') : koHalf ? `Knockout games are 2 x ${koHalf} minutes.` : 'Empty = the same as group games.'}
                    />
                  )}
                  {format !== 'league' && (
                    <HalfLengthField
                      id="tfm-finalhalf"
                      label="Final: half length"
                      value={finalHalf}
                      onChange={setFinalHalf}
                      placeholder={halfOf(koHalf) ?? halfOf(groupHalf) ?? 45}
                      helper={finalHalf ? `The final is 2 x ${finalHalf} minutes.` : 'Empty = the same as the other knockout games.'}
                    />
                  )}
                </div>
              )}

              <label className="form-check">
                <input type="checkbox" checked={timed} onChange={e => setTimed(e.target.checked)} />
                Give every game its own kick-off time and pitch
              </label>
              {timed && (
                <>
                  <div className="ht-three">
                    <div className="form-group">
                      <label htmlFor="tfm-slot" className="form-label">Minutes per game</label>
                      <input id="tfm-slot" className="form-input" type="number" inputMode="numeric" min={5} max={180} value={matchMinutes} onChange={e => setMatchMinutes(parseInt(e.target.value, 10) || 0)} />
                    </div>
                    <div className="form-group">
                      <label htmlFor="tfm-pitches" className="form-label">Pitches</label>
                      <input id="tfm-pitches" className="form-input" type="number" inputMode="numeric" min={1} max={20} value={pitches} onChange={e => setPitches(parseInt(e.target.value, 10) || 0)} />
                    </div>
                    <div className="form-group">
                      <label htmlFor="tfm-dayend" className="form-label">Last game ends by</label>
                      <input id="tfm-dayend" className="form-input" type="time" value={dayEnd} onChange={e => setDayEnd(e.target.value)} />
                    </div>
                  </div>
                  <p className="ht-hint">Count the game and the changeover, e.g. 2 x 10 minutes plus 5 = 25. Games that don&rsquo;t fit before the finish time carry on the next day from the start time.</p>
                  {lengthReady && format === 'group_knockout' && (
                    <div className="ht-two">
                      <div className="form-group">
                        <label htmlFor="tfm-koslot" className="form-label">Knockout minutes per game</label>
                        <input id="tfm-koslot" className="form-input" type="number" inputMode="numeric" min={5} max={180} placeholder={String(knockoutTiming({ format, match_minutes: matchMinutes, ...lengthFields(), ko_match_minutes: null, ko_break_minutes: null }).koMatchMinutes || matchMinutes || 25)} value={koSlot} onChange={e => setKoSlot(e.target.value)} />
                      </div>
                      <div className="form-group">
                        <label htmlFor="tfm-kobreak" className="form-label">Break before knockouts (min)</label>
                        <input id="tfm-kobreak" className="form-input" type="number" inputMode="numeric" min={0} max={240} placeholder="0" value={koBreak} onChange={e => setKoBreak(e.target.value)} />
                      </div>
                    </div>
                  )}
                  {preview && (
                    <p className={preview.overflow ? 'ht-error' : 'ht-ok'} role="status">
                      {preview.games} games over {preview.days} day{preview.days === 1 ? '' : 's'}, last game ends {preview.finish}.
                      {preview.overflow && ' That runs past the end date: add a pitch, shorten the games or move the end date.'}
                    </p>
                  )}
                  {preview?.clash && (
                    <p className="ht-error" role="status">{preview.clash} Make the slot longer or the halves shorter.</p>
                  )}
                </>
              )}

              <div className="ht-three">
                <div className="form-group">
                  <label htmlFor="tfm-fee" className="form-label">Entry fee per team ($)</label>
                  <input id="tfm-fee" className="form-input" type="number" inputMode="decimal" min={0} step="0.01" placeholder="None" value={entryFee} onChange={e => setEntryFee(e.target.value)} />
                </div>
                <div className="form-group">
                  <label htmlFor="tfm-deadline" className="form-label">Entries close</label>
                  <input id="tfm-deadline" className="form-input" type="datetime-local" max={startAt} value={deadline} onChange={e => setDeadline(e.target.value)} />
                </div>
                <div className="form-group">
                  <label htmlFor="tfm-squad" className="form-label">Most players per team</label>
                  <input id="tfm-squad" className="form-input" type="number" inputMode="numeric" min={1} max={60} placeholder="No limit" value={maxSquad} onChange={e => setMaxSquad(e.target.value)} />
                </div>
              </div>
              </>}
              {showCup && <div className="form-group">
                <label htmlFor="tfm-info" className="form-label">Info for teams</label>
                <textarea id="tfm-info" className="form-textarea" rows={3} maxLength={4000} placeholder="Parking, canteen, first aid, rules, what to bring" value={teamInfo} onChange={e => setTeamInfo(e.target.value)} style={{ resize: 'vertical' }} />
                <p className="ht-hint">Shown on every team&rsquo;s entry page and in the info pack email.</p>
              </div>}
              {prizesReady && (
                <>
                  {showAge && <fieldset className="form-group tfm-prizes">
                    <legend className="form-label">{part === 'age' && tournament ? <>Prizes for <b className="tfm-for">{ageGroupLabel(tournament)}</b></> : 'Prizes'}</legend>
                    {differs && (
                      <div className="tfm-differs">
                        <span><b>{ageGroupLabel(differs)}</b> has {differs.prizes?.length ? 'different prizes' : 'no prizes'}{differs.prizes?.[0] ? `: ${differs.prizes[0].label} ${differs.prizes[0].prize}${differs.prizes.length > 1 ? `, and ${differs.prizes.length - 1} more` : ''}` : ''}.</span>
                        {!!differs.prizes?.length && (
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPrizes(differs.prizes!.map(prizeOnly))}>Copy from {ageGroupLabel(differs)}</button>
                        )}
                      </div>
                    )}
                    {prizes.map((p, i) => (
                      <div key={i} className="tfm-prize">
                        <input className="form-input" list="tfm-prize-kinds" aria-label={`Prize ${i + 1}: what for`} maxLength={60} placeholder="Winner" value={p.label}
                          onChange={e => setPrizes(list => list.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                        <input className="form-input" aria-label={`Prize ${i + 1}: the prize`} maxLength={120} placeholder="$500 and the trophy" value={p.prize}
                          onChange={e => setPrizes(list => list.map((x, j) => (j === i ? { ...x, prize: e.target.value } : x)))} />
                        <button type="button" className="btn btn-secondary btn-sm" aria-label={`Remove prize ${i + 1}`} onClick={() => setPrizes(list => list.filter((_, j) => j !== i))}>Remove</button>
                      </div>
                    ))}
                    <datalist id="tfm-prize-kinds">
                      {['Winner', 'Runner-up', 'Third place', 'Player of the Tournament', 'Best goalkeeper', 'Top scorer', 'Fair play award'].map(k => <option key={k} value={k} />)}
                    </datalist>
                    <div className="tfm-prize-tools">
                      {prizes.length < 20 && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPrizes(list => [...list, { label: list.length ? '' : 'Winner', prize: '' }])}>Add a prize</button>
                      )}
                      {part === 'age' && others.length > 0 && (
                        <label className="form-check">
                          <input type="checkbox" checked={prizesEverywhere} onChange={e => setPrizesEverywhere(e.target.checked)} />
                          Use these prizes in every age group
                        </label>
                      )}
                    </div>
                    <p className="ht-hint">{part === 'age' ? 'Each age group has its own prizes. Visitors see the ones for the age group they are looking at, with the others listed under them.' : 'Shown on the public tournament page, in this order.'}</p>
                  </fieldset>}
                  {showCup && <>
                  <div className="ht-three">
                    <div className="form-group">
                      <label htmlFor="tfm-org" className="form-label">Organiser</label>
                      <input id="tfm-org" className="form-input" maxLength={120} placeholder={club.name} value={organiser} onChange={e => setOrganiser(e.target.value)} />
                    </div>
                    <div className="form-group">
                      <label htmlFor="tfm-org-phone" className="form-label">Contact phone</label>
                      <input id="tfm-org-phone" className="form-input" type="tel" maxLength={40} autoComplete="off" value={orgPhone} onChange={e => setOrgPhone(e.target.value)} />
                    </div>
                    <div className="form-group">
                      <label htmlFor="tfm-org-email" className="form-label">Contact email</label>
                      <input id="tfm-org-email" className="form-input" type="email" maxLength={200} autoComplete="off" value={orgEmail} onChange={e => setOrgEmail(e.target.value)} />
                    </div>
                  </div>
                  <p className="ht-hint" style={{ marginTop: '-0.5rem', marginBottom: '1rem' }}>Shown to the public so families and teams can ask questions.</p>
                  </>}
                </>
              )}
              {showCup && (offerNewEvent || clubEvents.length > 0) && (
                <div className="form-group">
                  <label htmlFor="tfm-event" className="form-label">Club event</label>
                  <select id="tfm-event" className="form-select" value={eventChoice} onChange={e => setEventChoice(e.target.value)}>
                    {offerNewEvent && <option value={NEW_EVENT}>Make an event for this tournament</option>}
                    <option value="">No event</option>
                    {clubEvents.length > 0 && (
                      <optgroup label="Part of an event you already have">
                        {clubEvents.map(ev => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
                      </optgroup>
                    )}
                  </select>
                  <p className="ht-hint">
                    {makeEvent
                      ? 'It goes on your Events page and calendar, and opens this tournament when people tap it.'
                      : 'The event page links to the draw, and the event\u2019s sponsors show on the tournament page.'}
                    {makeEvent && ' The tournament also goes first on your home page slider.'}
                  </p>
                </div>
              )}
            </div>
          )}

          {showCup && <div style={{ marginBottom: '1.25rem' }}>
            <ImageUploadZone
              clubId={club.id}
              label="Tournament Cover Banner (16:9)"
              recommendedText="Wide 16:9 banner for bracket, spectator fixtures, and matchday programs"
              currentImageUrl={bannerUrl}
              onUploadComplete={url => setBannerUrl(url)}
              folder="tournaments"
              aspectRatio="16:9"
            />
            <CoverPresetPicker value={bannerUrl} onPick={setBannerUrl} />
          </div>}

          {showAge && <>
          {/* Format */}
          <div style={{ marginBottom: '1.25rem' }}>
            <div className="form-label" style={{ marginBottom: '0.5rem' }}>Tournament Format</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))', gap: '0.65rem' }}>
              {[
                { id: 'knockout', label: FORMAT_NAMES.knockout, desc: 'Lose and you\'re out' },
                { id: 'group_knockout', label: FORMAT_NAMES.group_knockout, desc: 'Round-robin groups, then the top teams play off' },
                { id: 'league', label: FORMAT_NAMES.league, desc: 'Everyone plays everyone' },
              ].map(f => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFormat(f.id as TournamentFormat)}
                  aria-pressed={format === f.id}
                  style={{
                    padding: '0.85rem',
                    borderRadius: '10px',
                    textAlign: 'left',
                    border: format === f.id ? '2px solid var(--club-primary)' : '1px solid var(--border-medium)',
                    background: format === f.id ? 'rgba(var(--club-primary-rgb), 0.12)' : 'transparent',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ fontWeight: 800, fontSize: '0.85rem', color: format === f.id ? 'var(--club-ink)' : 'var(--text-primary)' }}>{f.label}</div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: '3px' }}>{f.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {format !== 'league' && (
            <div
              style={{
                background: 'rgba(var(--tint-rgb), 0.03)',
                border: '1px solid rgba(var(--tint-rgb), 0.08)',
                borderRadius: '10px',
                padding: '1rem',
                marginBottom: '1.25rem',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))',
                gap: '1rem',
              }}
            >
              {format === 'group_knockout' && (
                <>
                  <div className="form-group" style={{ margin: 0, gridColumn: '1 / -1' }} role="group" aria-labelledby="tournamentformmodal-groups">
                    <span id="tournamentformmodal-groups" className="form-label">Groups</span>
                    <div className="ht-seg-n">
                      {[1, 2, 3, 4, 5, 6, 7, 8].map(n => (
                        <button key={n} type="button" aria-pressed={groupCount === n} aria-label={n === 1 ? '1 group' : `${n} groups`} onClick={() => setGroupCount(n)}>{n}</button>
                      ))}
                    </div>
                  </div>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label htmlFor="tournamentformmodal-groupcount-1-teams-advancing-to-knockout" className="form-label">
                      {groupCount === 1 ? 'Teams advancing to knockout' : 'Teams advancing per group'}
                    </label>
                    <select id="tournamentformmodal-groupcount-1-teams-advancing-to-knockout" className="form-select" value={teamsAdvancing} onChange={e => setTeamsAdvancing(parseInt(e.target.value, 10))}>
                      {(groupCount === 1 ? [2, 3, 4, 8, 16] : [1, 2, 3, 4]).map(n => (
                        <option key={n} value={n}>{groupCount === 1 ? (n === 3 ? 'Top 3 (1st gets bye to Final)' : `Top ${n}`) : `Top ${n} per group`}</option>
                      ))}
                    </select>
                  </div>
                </>
              )}
              <label className="form-check" style={{ alignSelf: 'end' }}>
                <input type="checkbox" checked={hasThirdPlace} onChange={e => setHasThirdPlace(e.target.checked)} />
                Include 3rd Place Match
              </label>
              {format === 'group_knockout' && (
                <div
                  style={{
                    gridColumn: '1 / -1',
                    fontSize: '0.72rem',
                    color: 'var(--text-secondary)',
                    background: 'rgba(var(--club-primary-rgb), 0.08)',
                    padding: '0.5rem 0.75rem',
                    borderRadius: '6px',
                    border: '1px solid rgba(var(--club-primary-rgb), 0.2)',
                  }}
                >
                  {teamCount < 2 ? 'Select at least 2 teams.' : formatSummary}
                  {clamped && ` (adjusted to fit ${teamCount} teams)`}
                </div>
              )}
            </div>
          )}

          {format !== 'knockout' && (
            <div className="form-group" role="group" aria-labelledby="tournamentformmodal-points" style={{ marginBottom: '1.25rem' }}>
              <span id="tournamentformmodal-points" className="form-label">Points</span>
              <div className="ht-pts">
                {(['win', 'draw', 'loss'] as const).map(k => (
                  <label key={k}>
                    <span>{k === 'win' ? 'Win' : k === 'draw' ? 'Draw' : 'Loss'}</span>
                    <input className="form-input" type="number" inputMode="numeric" min={0} max={9} value={points[k]}
                      onChange={e => setPoints(p => ({ ...p, [k]: Math.max(0, Math.min(9, parseInt(e.target.value, 10) || 0)) }))} />
                  </label>
                ))}
              </div>
              <p className="ht-hint">Used for the group tables. Changing it after games are played updates the tables straight away.</p>
            </div>
          )}

          {tieReady && format !== 'knockout' && <TieBreakersEditor value={tieBreakers} onChange={setTieBreakers} />}

          {/* Guest clubs: the heart of a hosted tournament */}
          <fieldset className="ht-fieldset ht-setup-teams">
            <legend>Guest clubs ({externalTeams.length})</legend>
            <div className="ht-setup-quick">
              <input aria-label="Guest club name" className="form-input" type="text" placeholder="Club name" value={newExternalName}
                onChange={e => setNewExternalName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddExternalTeam(); } }} />
              <input className="form-input ht-setup-code" type="text" maxLength={4} placeholder="Code" aria-label="Short code" value={newExternalCode}
                onChange={e => setNewExternalCode(e.target.value.toUpperCase())} />
              <button type="button" onClick={handleAddExternalTeam} className="btn btn-secondary btn-sm">Add</button>
            </div>
            <p className="ht-hint">Type a name to add a club fast, then tap it to add its email, crest, kit colours, manager and coach. Or <button type="button" className="ht-link-btn" onClick={() => setEditingGuest('new')}><Plus size={14} aria-hidden="true" />add a club with all its details</button>. Each club also gets its own entry link for its players once the tournament is set up.</p>
            {externalTeams.length > 0 && (
              <ul className="ht-setup-list">
                {externalTeams.map((ext, idx) => {
                  const email = contacts[ext.name.toLowerCase()]?.contact_email;
                  const pick = picks[ext.name.toLowerCase()];
                  const staff = [pick && `Linked to ${pick.club_name}`, email, ext.manager_name && `Manager ${ext.manager_name}`, ext.coach_name && `coach ${ext.coach_name}`].filter(Boolean).join(', ');
                  return (
                    <li key={`${ext.name}-${idx}`}>
                      <span className="ht-crest" style={{ width: 36, height: 36, '--ht-c1': ext.color || undefined, '--ht-c2': ext.secondary_color || ext.color || undefined } as React.CSSProperties}>
                        <img loading="lazy" decoding="async" src={ext.logo_url || DEFAULT_CREST} alt="" width={28} height={28} />
                      </span>
                      <button type="button" className="ht-setup-name" onClick={() => setEditingGuest(idx)}>
                        <span className="ht-name">{ext.name}</span>
                        <span className="ht-sub">{staff || (ext.logo_url && ext.logo_url !== DEFAULT_CREST ? ext.short_name : 'Add crest, colours and staff')}</span>
                      </button>
                      <button type="button" className="ht-icon-btn" aria-label={`Edit ${ext.name}`} onClick={() => setEditingGuest(idx)}><Pencil size={15} aria-hidden="true" /></button>
                      <button type="button" className="ht-icon-btn is-danger" aria-label={`Remove ${ext.name}`} onClick={() => { setExternalTeams(prev => prev.filter((_, i) => i !== idx)); setContacts(prev => { const next = { ...prev }; delete next[ext.name.toLowerCase()]; return next; }); setPicks(prev => { const next = { ...prev }; delete next[ext.name.toLowerCase()]; return next; }); }}><X size={15} aria-hidden="true" /></button>
                    </li>
                  );
                })}
              </ul>
            )}
          </fieldset>

          {/* Own club teams: opt-in */}
          <div className="ht-setup-own">
            <label className="form-check">
              <input type="checkbox" checked={withOwn} onChange={e => setWithOwn(e.target.checked)} />
              Our own in-house sides play in it too
            </label>
            {withOwn && (clubInternalTeams.length === 0 ? (
              <p className="ht-hint">
                No in-house sides yet. Make them in{' '}
                <a href={`/${club.slug}/admin/sides`} className="te-link">In-house sides</a>.
              </p>
            ) : (
              <div className="ht-setup-own-grid">
                {clubInternalTeams.map(t => (
                  <label key={t.id} className="ht-setup-own-item">
                    <input type="checkbox" checked={selectedInternalTeamIds.includes(t.id)}
                      onChange={() => setSelectedInternalTeamIds(prev => (prev.includes(t.id) ? prev.filter(id => id !== t.id) : [...prev, t.id]))} />
                    <img loading="lazy" decoding="async" width={20} height={20} src={t.logo_url || DEFAULT_CREST} alt="" />
                    <span>{t.name}</span>
                  </label>
                ))}
              </div>
            ))}
          </div>
          </>}

          {error && (
            <div role="alert" style={{ display: 'flex', gap: '0.4rem', color: 'var(--c-red)', fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.75rem' }}>
              <AlertTriangle size={14} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} /><span>{error}</span>
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: '0.75rem' }}>
            <button type="button" onClick={onClose} className="btn btn-secondary" style={{ padding: '0.65rem 1.25rem' }}>
              Cancel
            </button>
            <button
              type="submit"
              value="launch"
              disabled={sending}
              className={emailCount ? 'btn btn-secondary' : 'btn btn-primary'}
              style={{ padding: '0.65rem 1.5rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
            >
              {isEdit ? <Save size={16} /> : <Plus size={16} aria-hidden="true" />}
              <span>{part === 'cup' && others.length ? 'Save for every age group' : isEdit ? 'Save Changes' : emailCount ? 'Create, email later' : 'Create tournament'}</span>
            </button>
            {emailCount > 0 && (
              <button type="submit" value="send" disabled={sending} className="btn btn-primary" title="Each club with an email gets its own link to enter its players"
                style={{ maxWidth: '100%', padding: '0.65rem 1.5rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                <Send size={16} aria-hidden="true" />
                <span>{sending ? 'Sending…' : `Create and email ${emailCount} club${emailCount === 1 ? '' : 's'}`}</span>
              </button>
            )}
          </div>
        </form>
        {editingGuest !== null && (
          <TeamEditor
            club={club}
            team={editingGuest === 'new' ? null : externalTeams[editingGuest]}
            isEvent={!askContacts}
            entry={editingGuest === 'new' ? undefined : contacts[externalTeams[editingGuest]?.name.toLowerCase()]}
            taken={[
              ...ownIds.map(id => clubInternalTeams.find(t => t.id === id)?.name.toLowerCase() || ''),
              ...externalTeams.filter((_, i) => i !== editingGuest).map(t => t.name.toLowerCase()),
            ]}
            canLink={linksReady}
            onClose={() => setEditingGuest(null)}
            onSave={(fields, contact, pick) => {
              const old = editingGuest === 'new' ? null : externalTeams[editingGuest].name.toLowerCase();
              // A renamed team keeps its link; a new one picked from the search adds it
              setPicks(prev => {
                const next = { ...prev };
                const kept = old ? next[old] : undefined;
                if (old) delete next[old];
                if (pick || kept) next[fields.name.toLowerCase()] = (pick || kept)!;
                return next;
              });
              setContacts(prev => {
                const next = { ...prev };
                if (old) delete next[old];
                if (Object.values(contact).some(Boolean)) next[fields.name.toLowerCase()] = contact;
                return next;
              });
              setExternalTeams(prev => editingGuest === 'new'
                ? [...prev, { team_type: 'external', ...fields }]
                : prev.map((t, i) => (i === editingGuest ? { ...t, ...fields } : t)));
              setEditingGuest(null);
            }}
          />
        )}
      </PopupPanel>
    </div>
  );
}
