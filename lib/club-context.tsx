'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from './auth-context';
import {
  Club,
  ClubMember,
  ClubRole,
  PlayerStats,
  Match,
  MatchEvent,
  ClubEvent,
  Sponsor,
  NewsArticle,
  MediaGalleryItem,
  ContactInquiry,
  ClubScoreProfile,
  GamificationActivityLog,
  ClubScoreRuleConfig,
  ClubBadge,
  PlayerAvailability,
  AvailabilityStatus,
  DraftLineup,
  ClubSeason,
  ClubAnalytics,
  GateScanRecord,
  ClubAnalyticsSummary,
  SponsorAnalyticsEvent,
  SponsorAnalyticsEventType,
  SponsorAnalyticsSummary,
  SponsorPlacementStats,
  MatchAuditPayload,
  MatchAuditItem,
  MemberMessage,
  MemberApplicationInput,
  ClubSeasonStatsSummary,
  HeroSliderPinnedItem,
  InternalTeam,
  ClubTeam,
  ClubTeamMember,
  Tournament,
  TournamentParticipant,
  TournamentStanding,
  countsTowardClubRecord,
} from './supabase/types';
import { getDefaultClubScoreRules, getGoalPointsForPosition } from './clubscore-defaults';
import { addSeasonStats, type StatsDelta } from './player-stats';
import { isEmptyLine, lineDelta, linesFromAudit, linesFromLog, pointChanges, emptyLine, type MatchStatLine } from './match-stats';
import { eventMinuteLabel, halfMinutes, periodStartMinute } from './match-length';

/** A tournament score save: second_half is Live picked on a game at half time (restarts the clock) */
/** 'no_result': a group game saved with no score (status 'cancelled'), left out of the table */
export type TournamentScoreStatus = 'upcoming' | 'live' | 'halftime' | 'second_half' | 'completed' | 'no_result';
import { inSeason } from './member-season-stats';
import {
  buildTiesheet,
  shuffleUnseeded,
  clubLineupSide,
  computeStandings,
  cardPointsByTeam,
  resolveTournament,
  upgradeLegacyMatches, knockoutLockReason, isSettled, tournamentHalfMinutes, type TiesheetOptions } from './tournament-engine';

/** Tiesheet options, plus noDraw: save the teams only and make the draw later */
/** prebuilt: games already made (the organiser's typed-in draw), saved as they are */
type DrawOptions = TiesheetOptions & { noDraw?: boolean; prebuilt?: ReturnType<typeof buildTiesheet> };
import { getAccessToken, getSupabaseClient, isSupabaseConfigured } from './supabase/client';
import { newId, stableId, secureToken, isUuid } from './ids';
import { defaultSeasonLabel } from './season';
import { DEFAULT_CREST, withCrest, withMatchCrests, type CrestOwner } from './crest';
import { keepEditsMadeDuringLoad, SupabaseSync, SyncState, EntityKey, cleanPhotoUrl, dropSharedPhotos } from './supabase/sync';
import { cacheSafeMembers, cacheSafeSponsors } from './cache-safe';
import { checkClubSlug, clubSlugFromPath, normalizeDomain } from './slugs';
import { pageName } from './club-overview';
import { fetchPaged } from './paged';
import { membershipTermEnd, todayIso, policyAllowsWaiver } from './finance';
import { goalScoringSide, publicScoreHidden } from './teams';
import { chartBuckets, summariseSponsorEvents } from '@/lib/sponsors';
import { countBySource, summariseSources, visitTags } from '@/lib/visit-source';
import { trackClubSignup } from '@/lib/platform-tracking';

// Singleton BroadcastChannel for reliable cross-tab live synchronization without premature channel closure
let liveBroadcastChannel: BroadcastChannel | null = null;
export function broadcastLiveMatchdayEvent(message: any) {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return;
  try {
    if (!liveBroadcastChannel) {
      liveBroadcastChannel = new BroadcastChannel('itsfootball_live_matchday');
    }
    liveBroadcastChannel.postMessage(message);
  } catch {
    try {
      const ch = new BroadcastChannel('itsfootball_live_matchday');
      ch.postMessage(message);
      setTimeout(() => {
        try { ch.close(); } catch {}
      }, 1500);
    } catch {}
  }
}

export interface SyncStatus {
  /** off = Supabase not configured; readonly = changes are waiting for a sign-in */
  phase: 'off' | 'loading' | 'idle' | 'saving' | 'readonly' | 'error';
  message?: string;
  pending?: number;
  /** When this browser's last changes reached the database (shows "Saved" in admin) */
  savedAt?: number;
}

interface ClubContextType {
  clubs: Club[];
  activeClub: Club | null;
  members: ClubMember[];
  playerStats: PlayerStats[];
  matches: Match[];
  matchEvents: MatchEvent[];
  events: ClubEvent[];
  sponsors: Sponsor[];
  news: NewsArticle[];
  gallery: MediaGalleryItem[];
  seasons: ClubSeason[];
  
  // Hydration state
  isHydrated: boolean;

  // Supabase sync
  syncStatus: SyncStatus;
  /** The live (realtime) feed: 'off' while the connection is dropped, so a live page can say it's reconnecting */
  liveFeed: 'connecting' | 'on' | 'off';
  retrySync: () => void;
  /** Re-read everything from Supabase (e.g. after a member profile was linked) */
  reloadFromServer: () => void;
  /** Saves pending changes now and resolves once they've reached Supabase (e.g. before navigating) */
  /** Saves now; true once everything is in the database (false on an error, or while changes wait for a sign-in) */
  saveNow: () => Promise<boolean>;
  /** Saves now and waits (up to 15s) until the server has a club just created here, before navigating to its pages */
  /** `startedAs`: wait until a free tournament has become a club at this slug (KeepCupPanel) */
  waitForClubSaved: (clubId: string, opts?: { startedAs?: string }) => Promise<boolean>;

  // Selection
  selectClubBySlug: (slug: string) => Club | null;
  
  // Club Management
  createClub: (clubData: Partial<Club>) => Club;
  updateClubBranding: (clubId: string, updates: Partial<Club>) => void;

  // Seasons Management
  addSeason: (seasonData: Omit<ClubSeason, 'id' | 'created_at' | 'updated_at'>) => ClubSeason;
  updateSeason: (seasonId: string, updates: Partial<ClubSeason>) => void;
  deleteSeason: (seasonId: string) => void;
  setCurrentSeason: (clubId: string, seasonId: string) => void;
  getActiveSeason: (clubId: string) => ClubSeason | undefined;
  
  // Match Day Live Controller & Fixtures CRUD
  addMatch: (matchData: Omit<Match, 'id' | 'created_at'>) => Match;
  deleteMatch: (matchId: string) => void;
  updateMatch: (matchId: string, updates: Partial<Match>) => void;
  /** Returns the saved event, so the Match Centre can offer Undo */
  addMatchEvent: (eventData: Omit<MatchEvent, 'id' | 'created_at'>) => MatchEvent;
  deleteMatchEvent: (eventId: string) => void;
  
  // Events Management
  addEvent: (eventData: Omit<ClubEvent, 'id' | 'created_at'>) => ClubEvent;
  updateEvent: (eventId: string, updates: Partial<ClubEvent>) => void;
  deleteEvent: (eventId: string) => void;
  
  // Member & Squad Management
  addMember: (memberData: Omit<ClubMember, 'id' | 'created_at'>) => ClubMember;
  bulkAddMembers: (
    membersData: Partial<Omit<ClubMember, 'id' | 'created_at'>>[],
    options?: { updateDuplicates?: boolean }
  ) => { added: number; updated: number };
  updateMember: (memberId: string, updates: Partial<ClubMember>) => void;
  deleteMember: (memberId: string) => void;
  appointExecutive: (memberId: string, title: string, bio?: string, order?: number, season?: string) => void;
  updatePlayerStats: (memberId: string, stats: Partial<PlayerStats>) => void;
  
  // Sponsors Management
  addSponsor: (sponsorData: Omit<Sponsor, 'id'>) => void;
  updateSponsor: (sponsorId: string, updates: Partial<Sponsor>) => void;
  deleteSponsor: (sponsorId: string) => void;
  
  // Content CMS Management
  addNewsArticle: (articleData: Omit<NewsArticle, 'id' | 'published_at'>) => void;
  updateNewsArticle: (articleId: string, updates: Partial<NewsArticle>) => void;
  deleteNewsArticle: (articleId: string) => void;
  addMediaItem: (mediaData: Omit<MediaGalleryItem, 'id' | 'created_at'>) => void;
  updateMediaItems: (itemIds: string[], updates: Partial<MediaGalleryItem>) => void;
  deleteMediaItems: (itemIds: string[]) => void;
  
  // QR Verification & Check-in
  verifyMemberPass: (token: string, clubId?: string) => { valid: boolean; member?: ClubMember; message: string };
  /** Public pass check, run on the server (visitors never receive pass tokens) */
  verifyMemberPassPublic: (token: string) => Promise<{ valid: boolean; member?: ClubMember; message: string }>;
  /** Public door check-in, run on the server */
  publicMatchCheckin: (matchId: string, attendee: { name?: string; email?: string; token?: string; doorCode?: string }) => Promise<{ success: boolean; message: string; attendeeName?: string }>;
  publicEventCheckin: (eventId: string, attendee: { name?: string; email?: string; token?: string; doorCode?: string }) => Promise<{ success: boolean; message: string; attendeeName?: string }>;

  // Inquiries
  submitInquiry: (inquiryData: Omit<ContactInquiry, 'id' | 'created_at' | 'status'>, honeypot?: string, about?: string, friendly?: { team_id: string; details: Record<string, unknown>; visitor_club_id?: string }, captchaToken?: string | null) => Promise<{ success: boolean; error?: string }>;
  /** Changes an enquiry's fields (e.g. the fixture made from a friendly invitation); synced like any other row */
  updateInquiry: (inquiryId: string, patch: Partial<Pick<ContactInquiry, 'status' | 'match_id'>>) => void;
  /** Puts a row the server saved into the list without uploading it again */
  applyInquiryRow: (row: ContactInquiry) => void;
  /** Puts a fixture the server saved (e.g. a friendly added from another club) into the list without uploading it again */
  applyMatchRow: (row: Match) => void;
  inquiries: ContactInquiry[];
  updateInquiryStatus: (inquiryId: string, status: ContactInquiry['status']) => void;

  // Gamification & ClubScore Engine
  clubScoreProfiles: ClubScoreProfile[];
  activityLogs: GamificationActivityLog[];
  clubScoreRules: Record<string, ClubScoreRuleConfig>;
  awardClubScorePoints: (memberId: string, points: number, eventType: GamificationActivityLog['event_type'], description: string, referenceId?: string) => void;
  updateClubScoreRules: (clubId: string, rules: Partial<ClubScoreRuleConfig>) => void;
  getMemberClubScore: (memberId: string) => ClubScoreProfile | undefined;
  getMemberActivityLogs: (memberId: string) => GamificationActivityLog[];

  // Pre-Match Availability & RSVP Hub
  availabilities: PlayerAvailability[];
  setPlayerAvailability: (matchId: string, memberId: string, status: AvailabilityStatus, note?: string) => void;
  getMatchAvailabilities: (matchId: string) => PlayerAvailability[];
  getAvailabilityByToken: (token: string) => { availability: PlayerAvailability; member: ClubMember; match?: Match; event?: ClubEvent } | null;
  /** Player-facing: look up a personal RSVP link (works for signed-out visitors) */
  resolveAvailabilityToken: (token: string) => Promise<{ availability: PlayerAvailability; member?: ClubMember; match?: Match; event?: ClubEvent } | null>;
  respondToAvailabilityToken: (token: string, status: AvailabilityStatus, note?: string) => Promise<{ success: boolean; error?: string }>;
  /** Admin: make sure a player has a personal RSVP link for this match */
  ensureAvailability: (matchId: string, memberId: string) => PlayerAvailability | undefined;

  // Draft Lineups (Coach Workbench)
  draftLineups: DraftLineup[];
  saveDraftLineup: (draft: Partial<DraftLineup> & { match_id: string; club_id: string }) => void;
  getDraftLineup: (matchId: string) => DraftLineup | undefined;
  /** `side`: the columns to write (a tournament team playing away); else the club's usual side */
  publishDraftLineup: (matchId: string, latest?: Pick<DraftLineup, 'format' | 'formation' | 'lineup_coords'>, side?: 'home' | 'away', benchIds?: string[]) => { success: boolean; message: string };

  // Post-Match Stats Audit & Leaderboard Baking
  auditAndBakeMatchStats: (matchId: string, payload: MatchAuditPayload) => { success: boolean; totalPointsAwarded: number; message: string };
  /** What each player got from a saved match (null: saved before per-match stats were kept, or not loadable) */
  loadMatchStatLines: (matchId: string) => Promise<MatchStatLine[] | null>;
  /** Moves season totals and ClubScore points from `before` to `after` and stores `after`. undo: the match can be saved again. */
  fixMatchStats: (matchId: string, before: MatchStatLine[], after: MatchStatLine[], adminName: string, options?: { undo?: boolean }) => Promise<{ success: boolean; message: string; changed: number }>;

  // Live Analytics & Operations Tracking
  analyticsEvents: ClubAnalytics[];
  gateScans: GateScanRecord[];
  trackPageView: (clubId: string, path: string) => void;
  loadClubAnalytics: (clubId: string) => Promise<void>;
  recordGateScan: (scan: Omit<GateScanRecord, 'id' | 'scanned_at'>) => void;
  getClubAnalytics: (clubId: string) => ClubAnalyticsSummary;

  // Sponsor Placement Analytics (real impressions/clicks, not modeled)
  sponsorAnalyticsEvents: SponsorAnalyticsEvent[];
  trackSponsorEvent: (clubId: string, sponsorId: string, eventType: SponsorAnalyticsEventType, opts?: { placement?: string; dwellMs?: number }) => void;
  /** Loads the last 90 days, or from `since` when that's earlier (a custom range in the Sponsor Report) */
  loadSponsorAnalytics: (clubId: string, since?: Date) => Promise<void>;
  getSponsorAnalytics: (clubId: string, range?: { since?: Date; until?: Date }) => SponsorAnalyticsSummary;

  // Member Portal, Application Lifecycle & Messaging
  memberMessages: MemberMessage[];
  applyForMembership: (clubId: string, input: MemberApplicationInput) => Promise<{ success: boolean; member?: ClubMember; message: string; error?: string }>;
  /** Saved to the database straight away, then the applicant is emailed (emailed: false if that failed) */
  approveMemberApplication: (
    memberId: string,
    adminName?: string,
    options?: { waiveFee?: boolean; waiverReason?: string; teamId?: string }
  ) => Promise<{ success: boolean; member?: ClubMember; message: string; emailed?: boolean }>;
  rejectMemberApplication: (memberId: string, reason: string, adminName?: string) => Promise<{ success: boolean; member?: ClubMember; message: string; emailed?: boolean }>;
  /** Re-reads one member from the database (after a server-side change such as a payment approving them) */
  refreshMemberRow: (memberId: string) => Promise<void>;
  /** Pull one event's check-ins again after the roll changed them in the database */
  refreshEventScans: (eventId: string) => Promise<void>;
  /** Cash or bank payment taken by hand for an application (Finance edit). Under an auto-approve policy it also approves. */
  recordMembershipSignupPayment: (
    memberId: string,
    payment: { amountCents: number; method: 'cash' | 'bank_transfer' | 'other'; note?: string }
  ) => Promise<{ success: boolean; autoApproved?: boolean; message: string }>;
  sendMemberMessage: (messageData: Omit<MemberMessage, 'id' | 'created_at' | 'is_read'>) => MemberMessage;
  replyToMemberMessage: (originalMessageId: string, replyContent: string, adminName?: string) => { success: boolean; message?: MemberMessage };
  markMemberMessageRead: (messageId: string) => void;
  /** A member (or their parent) has read the club's messages to them */
  markClubMessagesRead: (clubId: string, memberId: string) => Promise<void>;
  getMemberMessages: (clubId: string, memberId: string) => MemberMessage[];
  getClubMemberMessages: (clubId: string) => MemberMessage[];
  /** Club record for one season (all seasons when none is given) */
  getClubSeasonStats: (clubId: string, season?: string) => ClubSeasonStatsSummary;

  // Club teams (first team, reserves, academy, youth)
  clubTeams: ClubTeam[];
  clubTeamMembers: ClubTeamMember[];
  createClubTeam: (teamData: Omit<ClubTeam, 'id' | 'created_at' | 'updated_at'>) => ClubTeam;
  updateClubTeam: (teamId: string, updates: Partial<ClubTeam>) => void;
  /** Makes this team the club's main team (the one fixtures without a team belong to) */
  setDefaultClubTeam: (teamId: string) => void;
  deleteClubTeam: (teamId: string) => void;
  /** Replaces who holds `role` in a team (players, coaches, ...) with exactly these members */
  setClubTeamRoster: (teamId: string, role: ClubTeamMember['team_role'], memberIds: string[]) => void;

  // Tournaments & Internal Teams Engine (Challonge for Football)
  internalTeams: InternalTeam[];
  tournaments: Tournament[];
  tournamentParticipants: TournamentParticipant[];
  createInternalTeam: (teamData: Omit<InternalTeam, 'id' | 'created_at' | 'updated_at'>) => InternalTeam;
  updateInternalTeam: (teamId: string, updates: Partial<InternalTeam>) => void;
  deleteInternalTeam: (teamId: string) => void;
  createTournament: (tournamentData: Omit<Tournament, 'id' | 'created_at' | 'updated_at'>, participantInputs?: Omit<TournamentParticipant, 'id' | 'tournament_id'>[], options?: DrawOptions) => Tournament;
  updateTournament: (tournamentId: string, updates: Partial<Tournament>) => void;
  /** Edit a tournament; pass participantInputs to replace the teams and rebuild the tiesheet */
  saveTournament: (tournamentId: string, updates: Partial<Tournament>, participantInputs?: (Omit<TournamentParticipant, 'id' | 'tournament_id'> & { id?: string })[]) => void;
  deleteTournament: (tournamentId: string) => void;
  addTournamentParticipant: (participantData: Omit<TournamentParticipant, 'id'>) => TournamentParticipant;
  /** Edit a team in a tournament: a new name or crest also shows on its fixtures */
  updateTournamentParticipant: (participantId: string, updates: Partial<TournamentParticipant>) => void;
  deleteTournamentParticipant: (participantId: string) => void;
  generateTournamentTiesheet: (tournamentId: string, options?: { shuffle?: boolean; keepGroups?: boolean; prebuilt?: ReturnType<typeof buildTiesheet> }) => Match[];
  updateTournamentMatchScore: (matchId: string, homeScore: number, awayScore: number, homePens?: number, awayPens?: number, status?: TournamentScoreStatus, winner?: 'home' | 'away') => void;
  progressKnockoutStage: (tournamentId: string) => void;
  /** Upgrades a club's tournaments built by older versions (safe to call repeatedly) */
  repairTournaments: (clubId: string) => void;
  getTournamentStandings: (tournamentId: string, group?: string, includeLive?: boolean) => TournamentStanding[];
  getTournamentMatches: (tournamentId: string) => Match[];
}

const ClubContext = createContext<ClubContextType | undefined>(undefined);

const STORAGE_KEY = 'itsfootball_state_v1';
// Tracks, per entity type, which ids were confirmed present on the server the last
// time this browser successfully loaded from Supabase. Lets the merge below tell
// "never synced yet, still pending" apart from "was on the server, now deleted" -
// the former must survive indefinitely for offline support, the latter should not
// keep reappearing forever just because a stale local copy remains in localStorage.
const SYNCED_IDS_KEY = 'itsfootball_synced_ids_v1';

export { RESERVED_SLUGS } from './slugs';

export function sanitizeText(text: string | undefined): string {
  if (!text) return '';
  return text
    .replace(/[<>]/g, '') // Strip potential script injection tags
    .trim();
}

/** A scanned QR may carry a whole link (".../verify?token=abc"); returns just the token */
export function passTokenFrom(raw: string): string {
  const cleaned = raw.trim();
  try {
    return new URL(cleaned).searchParams.get('token')?.trim() || cleaned;
  } catch {
    return cleaned; // not a URL: use as typed
  }
}

/**
 * Asks the database whether a slug is free, including inactive clubs and old slugs this browser
 * can't see. Returns true when it can't be checked (the insert's unique constraint still holds).
 */
export async function isClubSlugAvailable(slug: string, currentClubId?: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return true;
  const { data, error } = await client.rpc('club_slug_available', { p_slug: slug, p_club_id: currentClubId ?? null });
  return error ? true : data !== false;
}

export function validateClubSlug(
  rawSlug: string,
  existingClubs: Club[],
  currentClubId?: string
): { valid: boolean; error?: string; cleanSlug: string } {
  const { cleanSlug, error } = checkClubSlug(rawSlug);
  if (error) return { valid: false, error, cleanSlug };

  const collision = existingClubs.find(
    c => c.slug.toLowerCase() === cleanSlug && c.id !== currentClubId
  );
  if (collision) {
    return { valid: false, error: `The URL slug "${cleanSlug}" is already taken by ${collision.name}.`, cleanSlug };
  }

  return { valid: true, cleanSlug };
}

/** Rows the server rendered the page with win over the browser's cached copy; cached-only rows are kept */
function withCached<T extends { id: string }>(current: T[], cached: T[]): T[] {
  if (current.length === 0) return cached;
  const ids = new Set(current.map(r => r.id));
  return [...current, ...cached.filter(r => !ids.has(r.id))];
}

export function ClubProvider({
  children,
  initialData,
  hostSlug,
}: {
  children: React.ReactNode;
  /** Public data loaded on the server (lib/supabase/server-data.ts), so the first render already has the page */
  initialData?: Partial<SyncState> | null;
  /** The club whose own domain the site is on (middleware.ts); its paths don't carry the slug */
  hostSlug?: string;
}) {
  const initialDataRef = useRef(initialData);
  const [clubs, setClubs] = useState<Club[]>(() => initialData?.clubs ?? []);
  const [activeClub, setActiveClub] = useState<Club | null>(null);
  const [members, setMembers] = useState<ClubMember[]>(() => dropSharedPhotos(initialData?.members ?? []));
  const [playerStats, setPlayerStats] = useState<PlayerStats[]>(() => initialData?.playerStats ?? []);
  const [matches, setMatches] = useState<Match[]>(() => initialData?.matches ?? []);
  const [matchEvents, setMatchEvents] = useState<MatchEvent[]>(() => initialData?.matchEvents ?? []);
  const [events, setEvents] = useState<ClubEvent[]>(() => initialData?.events ?? []);
  const [sponsors, setSponsors] = useState<Sponsor[]>(() => initialData?.sponsors ?? []);
  const [news, setNews] = useState<NewsArticle[]>(() => initialData?.news ?? []);
  const [gallery, setGallery] = useState<MediaGalleryItem[]>(() => initialData?.gallery ?? []);
  const [clubScoreProfiles, setClubScoreProfiles] = useState<ClubScoreProfile[]>(() => initialData?.clubScoreProfiles ?? []);
  const [activityLogs, setActivityLogs] = useState<GamificationActivityLog[]>(() => initialData?.activityLogs ?? []);
  const [clubScoreRules, setClubScoreRules] = useState<Record<string, ClubScoreRuleConfig>>(() =>
    Object.fromEntries(((initialData?.clubScoreRules as ClubScoreRuleConfig[] | undefined) ?? []).map(r => [r.club_id, r]))
  );
  const [availabilities, setAvailabilities] = useState<PlayerAvailability[]>(() => initialData?.availabilities ?? []);
  const [draftLineups, setDraftLineups] = useState<DraftLineup[]>(() => initialData?.draftLineups ?? []);
  const [seasons, setSeasons] = useState<ClubSeason[]>(() => initialData?.seasons ?? []);
  const [analyticsEvents, setAnalyticsEvents] = useState<ClubAnalytics[]>([]);
  const [gateScans, setGateScans] = useState<GateScanRecord[]>(() => initialData?.gateScans ?? []);
  const [sponsorAnalyticsEvents, setSponsorAnalyticsEvents] = useState<SponsorAnalyticsEvent[]>([]);
  const [inquiries, setInquiries] = useState<ContactInquiry[]>(() => initialData?.inquiries ?? []);
  const [memberMessages, setMemberMessages] = useState<MemberMessage[]>(() => initialData?.memberMessages ?? []);
  const [internalTeams, setInternalTeams] = useState<InternalTeam[]>(() => initialData?.internalTeams ?? []);
  const [clubTeams, setClubTeams] = useState<ClubTeam[]>(() => initialData?.clubTeams ?? []);
  const [clubTeamMembers, setClubTeamMembers] = useState<ClubTeamMember[]>(() => initialData?.clubTeamMembers ?? []);
  const [tournaments, setTournaments] = useState<Tournament[]>(() => initialData?.tournaments ?? []);
  const [tournamentParticipants, setTournamentParticipants] = useState<TournamentParticipant[]>(() => initialData?.tournamentParticipants ?? []);
  const [isHydrated, setIsHydrated] = useState(false);
  const syncedIdsRef = useRef<Record<string, string[]>>({});

  // Label of a club's current season (falls back to the calendar-based default)
  const seasonsRef = useRef<ClubSeason[]>([]);
  seasonsRef.current = seasons;
  // New members' expiry follows the club's renewal method (year to year / fiscal year)
  const clubsRef = useRef<Club[]>([]);
  clubsRef.current = clubs;
  const seasonLabelFor = useCallback((clubId: string): string => {
    const clubSeasons = seasonsRef.current.filter(x => x.club_id === clubId);
    const current = clubSeasons.find(x => x.is_current) || clubSeasons.find(x => x.status === 'active') || clubSeasons[0];
    return current?.name || defaultSeasonLabel();
  }, []);

  // Load from localStorage on mount if present
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.clubs?.length) {
            setClubs(prev => withCached(prev, parsed.clubs));
            if (parsed.activeClubId) {
              const found = parsed.clubs.find((c: Club) => c.id === parsed.activeClubId);
              setActiveClub(found || parsed.clubs[0]);
            } else {
              setActiveClub(parsed.clubs[0]);
            }
          }
          if (parsed.members?.length) {
            setMembers(prev => withCached(prev, dropSharedPhotos(parsed.members.map((m: ClubMember) => ({
              ...m,
              membership_status: m.membership_status || 'approved'
            })))));
          }
          if (parsed.playerStats?.length) setPlayerStats(prev => withCached(prev, parsed.playerStats));
          if (Array.isArray(parsed.matches)) {
            setMatches(prev => withCached(prev, parsed.matches));
          }
          if (parsed.matchEvents?.length) setMatchEvents(prev => withCached(prev, parsed.matchEvents));
          // Use Array.isArray so empty arrays (all items deleted) are respected
          if (Array.isArray(parsed.events)) setEvents(prev => withCached(prev, parsed.events));
          if (Array.isArray(parsed.sponsors)) setSponsors(prev => withCached(prev, parsed.sponsors));
          if (Array.isArray(parsed.news)) setNews(prev => withCached(prev, parsed.news));
          if (parsed.gallery?.length) setGallery(prev => withCached(prev, parsed.gallery));
          if (parsed.clubScoreProfiles?.length) setClubScoreProfiles(prev => withCached(prev, parsed.clubScoreProfiles));
          if (parsed.activityLogs?.length) setActivityLogs(prev => withCached(prev, parsed.activityLogs));
          if (parsed.clubScoreRules) setClubScoreRules(prev => ({ ...parsed.clubScoreRules, ...prev }));
          if (parsed.draftLineups?.length) setDraftLineups(prev => withCached(prev, parsed.draftLineups));
          if (Array.isArray(parsed.seasons)) setSeasons(prev => withCached(prev, parsed.seasons));
          if (Array.isArray(parsed.internalTeams)) {
            setInternalTeams(prev => withCached(prev, parsed.internalTeams));
          }
          if (Array.isArray(parsed.clubTeams)) setClubTeams(prev => withCached(prev, parsed.clubTeams));
          if (Array.isArray(parsed.clubTeamMembers)) setClubTeamMembers(prev => withCached(prev, parsed.clubTeamMembers));
          if (Array.isArray(parsed.tournaments)) {
            setTournaments(prev => withCached(prev, parsed.tournaments));
          }
          if (Array.isArray(parsed.tournamentParticipants)) {
            setTournamentParticipants(prev => withCached(prev, parsed.tournamentParticipants));
          }
        }
      } catch (err) {
        console.warn('Could not read state from localStorage', err);
      }

      try {
        const savedIds = localStorage.getItem(SYNCED_IDS_KEY);
        if (savedIds) syncedIdsRef.current = JSON.parse(savedIds);
      } catch {
        // Not fatal: worst case this run treats every local-only row as still-pending,
        // same as before this fix existed.
      } finally {
        // Rows the page was server-rendered with are in the database: a later load that no longer
        // returns one means it was deleted, not that it's a local edit waiting to be saved
        for (const [key, rows] of Object.entries(initialDataRef.current || {})) {
          if (!Array.isArray(rows)) continue;
          const known = new Set(syncedIdsRef.current[key] || []);
          rows.forEach((r: { id: string }) => known.add(r.id));
          syncedIdsRef.current[key] = [...known];
        }
        setIsHydrated(true);
      }

    }
  }, []);

  // ---------------------------------------------------------------------------
  // Supabase sync: the database is the source of truth, localStorage is a cache
  // ---------------------------------------------------------------------------
  const syncRef = useRef<SupabaseSync | null>(null);
  const syncStateRef = useRef<Partial<SyncState>>({});
  const flushingRef = useRef(false);
  const dirtyRef = useRef(false);
  const [syncReady, setSyncReady] = useState(false);
  const [loadNonce, setLoadNonce] = useState(0);
  // The realtime feed: 'on' once subscribed, 'off' while it's dropped (pages show "Reconnecting")
  const [liveFeed, setLiveFeed] = useState<'connecting' | 'on' | 'off'>('connecting');
  const droppedRef = useRef(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    phase: isSupabaseConfigured ? 'loading' : 'off',
  });

  syncStateRef.current = {
    clubs,
    members,
    seasons,
    clubTeams,
    clubTeamMembers,
    internalTeams,
    tournaments,
    tournamentParticipants,
    playerStats,
    matches,
    matchEvents,
    events,
    sponsors,
    news,
    gallery,
    clubScoreRules,
    clubScoreProfiles,
    activityLogs,
    availabilities,
    draftLineups,
    memberMessages,
    gateScans,
    inquiries,
  };

  // Reload when the signed-in user changes (admins see more rows than visitors)
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const client = getSupabaseClient();
    if (!client) return;
    let lastUid: string | null | undefined;
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      const uid = session?.user?.id ?? null;
      if (lastUid === undefined) {
        lastUid = uid;
        return;
      }
      if (uid !== lastUid) {
        lastUid = uid;
        setLoadNonce(n => n + 1);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // What to load: the club in the URL plus the signed-in user's own clubs (see SupabaseSync.load)
  const pathname = usePathname();
  const { user, isLoading: authLoading } = useAuth();
  const scopeSlug = hostSlug || clubSlugFromPath(pathname);
  const scopeClubIdsKey = Object.keys(user?.club_roles || {}).sort().join(',');
  const [loadedClubIds, setLoadedClubIds] = useState<string[]>([]);
  // The scope of the load running or done; a page reached in-app has a new scope a render before its load starts
  const [loadScope, setLoadScope] = useState(`${scopeSlug}|${scopeClubIdsKey}`);
  const scopeKey = `${scopeSlug}|${scopeClubIdsKey}`;

  // Deletions the user made, waiting for the next flush (nothing is deleted just for being absent)
  const pendingDeletesRef = useRef<Partial<Record<EntityKey, Set<string>>>>({});
  const queueDelete = useCallback((key: EntityKey, ids: string[]) => {
    const queue = (pendingDeletesRef.current[key] ??= new Set<string>());
    ids.forEach(id => queue.add(id));
  }, []);

  // Initial / repeat load from Supabase
  const lastLoadAtRef = useRef(0);
  // State when the running load began, to tell what was edited during it (kept across a restarted load)
  const loadBaselineRef = useRef<Partial<SyncState> | null>(null);
  useEffect(() => {
    if (!isHydrated || !isSupabaseConfigured || authLoading) return;
    const client = getSupabaseClient();
    if (!client) return;

    let cancelled = false;
    // A reload cancels the save timer, so anything changed in the last moment goes up first
    const previous = syncRef.current;
    const saved = previous ? previous.flush(syncStateRef.current, pendingDeletesRef.current).catch(() => null) : Promise.resolve(null);
    const engine = new SupabaseSync(client);
    syncRef.current = engine;
    lastLoadAtRef.current = Date.now();
    loadBaselineRef.current ??= syncStateRef.current;
    setSyncReady(false);
    setSyncStatus({ phase: 'loading' });
    setLoadScope(`${scopeSlug}|${scopeClubIdsKey}`);

    saved
      .then(() => engine.load({ slug: scopeSlug, clubIds: scopeClubIdsKey ? scopeClubIdsKey.split(',') : [] }))
      .then(({ data, errors, clubIds }) => {
        if (cancelled) return;
        setLoadedClubIds(clubIds);
        const local = syncStateRef.current;
        const nextSyncedIds: Record<string, string[]> = {};
        // A local-only row with no created_at (or one older than this) that has never been
        // confirmed synced is treated as abandoned rather than "still pending offline sync" -
        // long enough to comfortably cover a real offline editing session, short enough that
        // stale local data doesn't keep masking what's actually in the database for days.
        const NEVER_SYNCED_MAX_AGE_MS = 6 * 60 * 60 * 1000;
        const nowMs = Date.now();

        // Remote wins field-by-field. A local-only row (no matching remote row) survives
        // only if it was never confirmed on the server before (still pending its first sync -
        // offline support) AND is recent enough to plausibly still be mid-sync. One that WAS
        // previously confirmed synced but is now absent from the server response has been
        // deleted there, so it's dropped instead of resurrecting forever from a stale local
        // cache (see SYNCED_IDS_KEY above); one that was NEVER confirmed synced and is older
        // than the window above is treated as abandoned local test/demo data.
        const mergeById = (entityName: string, localRows: any[] = [], remoteRows: any[]) => {
          const localById = new Map(localRows.map(r => [r.id, r]));
          const remoteIds = new Set(remoteRows.map(r => r.id));
          const previouslySynced = new Set(syncedIdsRef.current[entityName] || []);
          nextSyncedIds[entityName] = Array.from(remoteIds);
          // Deleted while this load was running: it goes at the next flush, so it mustn't come back now
          const deleting = pendingDeletesRef.current[entityName as EntityKey];
          return [
            ...remoteRows.filter(r => !deleting?.has(r.id)).map(r => ({ ...(localById.get(r.id) || {}), ...r })),
            ...localRows.filter(r => {
              if (remoteIds.has(r.id) || previouslySynced.has(r.id)) return false;
              const createdAt = r.created_at ? Date.parse(r.created_at) : NaN;
              if (Number.isNaN(createdAt)) return true; // no timestamp: can't judge age, keep it
              return nowMs - createdAt < NEVER_SYNCED_MAX_AGE_MS;
            }),
          ];
        };

        // Seeded against the same *merged* rows that become app state (not the raw remote
        // rows) - otherwise a merged-in local field the fresh fetch doesn't echo back (e.g. a
        // column that's NULL server-side and so absent from the stripped remote row) hashes
        // differently from what seed() recorded, so flush() sees a phantom "unsaved change" on
        // every load, even for a read-only visitor who never edited anything.
        const mergedState: Partial<SyncState> = {};

        if (data.clubs) {
          const merged = mergeById('clubs', local.clubs, data.clubs) as Club[];
          mergedState.clubs = merged;
          setClubs(merged);
          setActiveClub(prev => merged.find(c => c.id === prev?.id) || prev || merged[0] || null);
        }
        if (data.members) mergedState.members = dropSharedPhotos(mergeById('members', local.members, data.members));
        if (data.seasons) mergedState.seasons = mergeById('seasons', local.seasons, data.seasons);
        if (data.clubTeams) mergedState.clubTeams = mergeById('clubTeams', local.clubTeams, data.clubTeams);
        if (data.clubTeamMembers) mergedState.clubTeamMembers = mergeById('clubTeamMembers', local.clubTeamMembers, data.clubTeamMembers);
        if (data.internalTeams) mergedState.internalTeams = mergeById('internalTeams', local.internalTeams, data.internalTeams);
        if (data.tournaments) mergedState.tournaments = mergeById('tournaments', local.tournaments, data.tournaments);
        if (data.tournamentParticipants) mergedState.tournamentParticipants = mergeById('tournamentParticipants', local.tournamentParticipants, data.tournamentParticipants);
        if (data.playerStats) mergedState.playerStats = mergeById('playerStats', local.playerStats, data.playerStats);
        if (data.matches) mergedState.matches = mergeById('matches', local.matches, data.matches);
        if (data.matchEvents) mergedState.matchEvents = mergeById('matchEvents', local.matchEvents, data.matchEvents);
        if (data.events) mergedState.events = mergeById('events', local.events, data.events);
        if (data.sponsors) mergedState.sponsors = mergeById('sponsors', local.sponsors, data.sponsors);
        if (data.news) mergedState.news = mergeById('news', local.news, data.news);
        if (data.gallery) mergedState.gallery = mergeById('gallery', local.gallery, data.gallery);
        if (data.clubScoreProfiles) mergedState.clubScoreProfiles = mergeById('clubScoreProfiles', local.clubScoreProfiles, data.clubScoreProfiles);
        if (data.activityLogs) mergedState.activityLogs = mergeById('activityLogs', local.activityLogs, data.activityLogs);
        if (data.availabilities) mergedState.availabilities = mergeById('availabilities', local.availabilities, data.availabilities);
        if (data.draftLineups) mergedState.draftLineups = mergeById('draftLineups', local.draftLineups, data.draftLineups);
        if (data.memberMessages) mergedState.memberMessages = mergeById('memberMessages', local.memberMessages, data.memberMessages);
        if (data.gateScans) mergedState.gateScans = mergeById('gateScans', local.gateScans, data.gateScans);
        if (data.inquiries) mergedState.inquiries = mergeById('inquiries', local.inquiries, data.inquiries);
        if (data.clubScoreRules) {
          const rules: Record<string, ClubScoreRuleConfig> = { ...(local.clubScoreRules || {}) };
          (data.clubScoreRules as ClubScoreRuleConfig[]).forEach(r => {
            rules[r.club_id] = { ...(rules[r.club_id] || {}), ...r };
          });
          mergedState.clubScoreRules = rules;
        }

        engine.seed(mergedState);

        // Now the engine knows what the server has, put back what was edited meanwhile: the next flush
        // uploads it. (Rules are one record per club, not rows, and are saved on their own.)
        const baseline = loadBaselineRef.current;
        loadBaselineRef.current = null;
        if (baseline) {
          for (const key of Object.keys(mergedState) as (keyof SyncState)[]) {
            if (key === 'clubScoreRules') continue;
            (mergedState as any)[key] = keepEditsMadeDuringLoad((mergedState as any)[key], (local as any)[key], (baseline as any)[key]);
          }
          if (mergedState.clubs) setClubs(mergedState.clubs);
        }

        if (mergedState.members) setMembers(mergedState.members);
        if (mergedState.seasons) setSeasons(mergedState.seasons);
        if (mergedState.clubTeams) setClubTeams(mergedState.clubTeams);
        if (mergedState.clubTeamMembers) setClubTeamMembers(mergedState.clubTeamMembers);
        if (mergedState.internalTeams) setInternalTeams(mergedState.internalTeams);
        if (mergedState.tournaments) setTournaments(mergedState.tournaments);
        if (mergedState.tournamentParticipants) setTournamentParticipants(mergedState.tournamentParticipants);
        if (mergedState.playerStats) setPlayerStats(mergedState.playerStats);
        if (mergedState.matches) setMatches(mergedState.matches);
        if (mergedState.matchEvents) setMatchEvents(mergedState.matchEvents);
        if (mergedState.events) setEvents(mergedState.events);
        if (mergedState.sponsors) setSponsors(mergedState.sponsors);
        if (mergedState.news) setNews(mergedState.news);
        if (mergedState.gallery) setGallery(mergedState.gallery);
        if (mergedState.clubScoreProfiles) setClubScoreProfiles(mergedState.clubScoreProfiles);
        if (mergedState.activityLogs) setActivityLogs(mergedState.activityLogs);
        if (mergedState.availabilities) setAvailabilities(mergedState.availabilities);
        if (mergedState.draftLineups) setDraftLineups(mergedState.draftLineups);
        if (mergedState.memberMessages) setMemberMessages(mergedState.memberMessages);
        if (mergedState.gateScans) setGateScans(mergedState.gateScans);
        if (mergedState.inquiries) setInquiries(mergedState.inquiries);
        if (mergedState.clubScoreRules) setClubScoreRules(mergedState.clubScoreRules);

        syncedIdsRef.current = nextSyncedIds;
        try {
          if (typeof window !== 'undefined') {
            localStorage.setItem(SYNCED_IDS_KEY, JSON.stringify(nextSyncedIds));
          }
        } catch {
          // Non-fatal: worst case the next load can't distinguish stale-vs-pending
          // for this run and falls back to the old "keep everything local" behavior.
        }

        setSyncReady(true);
        setSyncStatus(
          errors.length > 0
            ? { phase: 'error', message: `Could not load: ${errors.join('; ')}` }
            : { phase: 'idle' }
        );
      })
      .catch(err => {
        if (cancelled) return;
        setSyncStatus({ phase: 'error', message: `Could not reach Supabase: ${err?.message || err}` });
      });

    return () => {
      cancelled = true;
    };
  }, [isHydrated, loadNonce, authLoading, scopeSlug, scopeClubIdsKey]);


  // Live sync: Supabase pushes changes on the core, frequently-edited tables to every open
  // screen, so a club/member/sponsor/etc. edited from another tab, device, or admin session
  // shows up here without waiting for the next full page load.
  const clubIdsKey = loadedClubIds.slice().sort().join(',');
  useEffect(() => {
    if (!syncReady || !isSupabaseConfigured || !clubIdsKey) return;
    const client = getSupabaseClient();
    const engine = syncRef.current;
    if (!client || !engine) return;

    const ids = clubIdsKey.split(',').slice(0, 100);
    const filterOn = (column: string) => `${column}=in.(${ids.join(',')})`;

    const apply = <T extends { id: string }>(
      key: EntityKey,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      payload: any
    ) => {
      if (payload.eventType === 'DELETE') {
        const id = payload.old?.id;
        if (!id) return;
        engine.removeRemote(key, id);
        setter(prev => prev.filter(r => r.id !== id));
        return;
      }
      const row = payload.new;
      if (!row?.id) return;
      // Undone moments after it was added: the late echo of the add must not bring it back
      if (pendingDeletesRef.current[key]?.has(row.id)) return;
      setter(prev => {
        const existing = prev.find(r => r.id === row.id);
        const merged = engine.applyRemote(key, existing as any, row) as T;
        return existing ? prev.map(r => (r.id === row.id ? merged : r)) : [...prev, merged];
      });
    };

    let closing = false;
    // One channel per table: Supabase sends nothing at all on a channel if any one of its tables
    // isn't in the supabase_realtime publication, so a missing table (sponsors, say) used to silence
    // live scores too. Each table now stands alone.
    const feeds: [string, string, (payload: any) => void][] = [
      ['clubs', 'id', p => apply<Club>('clubs', setClubs, p)],
      ['club_members', 'club_id', p => apply<ClubMember>('members', setMembers, p)],
      ['club_seasons', 'club_id', p => apply<ClubSeason>('seasons', setSeasons, p)],
      ['club_teams', 'club_id', p => apply<ClubTeam>('clubTeams', setClubTeams, p)],
      ['club_team_members', 'club_id', p => apply<ClubTeamMember>('clubTeamMembers', setClubTeamMembers, p)],
      ['events', 'club_id', p => apply<ClubEvent>('events', setEvents, p)],
      ['sponsors', 'club_id', p => apply<Sponsor>('sponsors', setSponsors, p)],
      ['news_articles', 'club_id', p => apply<NewsArticle>('news', setNews, p)],
      ['media_gallery', 'club_id', p => apply<MediaGalleryItem>('gallery', setGallery, p)],
      ['matches', 'club_id', p => apply<Match>('matches', setMatches, p)],
      ['match_events', 'club_id', p => apply<MatchEvent>('matchEvents', setMatchEvents, p)],
      ['member_messages', 'club_id', p => apply<MemberMessage>('memberMessages', setMemberMessages, p)],
      ['contact_inquiries', 'club_id', p => apply<ContactInquiry>('inquiries', setInquiries, p)],
    ];
    const channels = feeds.map(([table, column, handle]) => client
      .channel(`live-${table}`)
      .on('postgres_changes', { event: '*', schema: 'public', table, filter: filterOn(column) }, handle));

    // Say when the live feed drops (a phone on the sideline losing signal) and catch up when it's back:
    // changes made while it was down never arrive on their own. The matches channel speaks for all of
    // them: they share one connection, so they drop and come back together.
    // Some browsers (in-app browsers, privacy add-ons) refuse to open a WebSocket and subscribe() throws.
    // The page still works from the normal data load, so treat it as "no live feed" instead of crashing.
    try {
      channels.forEach((channel, i) => channel.subscribe(status => {
        if (closing || feeds[i][0] !== 'matches') return;
        if (status === 'SUBSCRIBED') {
          if (droppedRef.current) setLoadNonce(n => n + 1);
          droppedRef.current = false;
          setLiveFeed('on');
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          droppedRef.current = true;
          setLiveFeed('off');
        }
      }));
    } catch (err) {
      console.warn('Live updates unavailable in this browser:', err);
      setLiveFeed('off');
    }

    return () => {
      // Leaving on purpose (the page changing clubs or closing) isn't a dropped feed
      closing = true;
      droppedRef.current = false;
      channels.forEach(channel => client.removeChannel(channel).catch(() => {}));
    };
  }, [syncReady, clubIdsKey]);

  // true = everything saved, false = an error or changes waiting for a sign-in, null = deferred behind a running flush
  const runFlush = useCallback(async (): Promise<boolean | null> => {
    const engine = syncRef.current;
    if (!engine) return true;
    if (flushingRef.current) {
      dirtyRef.current = true;
      return null;
    }
    let saved = false;
    flushingRef.current = true;
    try {
      const result = await engine.flush(syncStateRef.current, pendingDeletesRef.current, () => setSyncStatus({ phase: 'saving' }));
      const done = new Set(result.deletedIds);
      Object.values(pendingDeletesRef.current).forEach(queue => done.forEach(id => queue?.delete(id)));
      if (result.errors.length > 0) {
        setSyncStatus({ phase: 'error', message: Array.from(new Set(result.errors)).slice(0, 3).join('; ') });
      } else if (result.pendingReadonly > 0) {
        setSyncStatus({
          phase: 'readonly',
          pending: result.pendingReadonly,
          message: 'Sign in to save your changes to the cloud.',
        });
      } else {
        setSyncStatus(result.wrote + result.deleted > 0 ? { phase: 'idle', savedAt: Date.now() } : prev => (prev.phase === 'idle' ? prev : { phase: 'idle' }));
        saved = true;
      }
    } catch (err: any) {
      setSyncStatus({ phase: 'error', message: `Sync failed: ${err?.message || err}` });
    } finally {
      flushingRef.current = false;
      if (dirtyRef.current) {
        dirtyRef.current = false;
        runFlush();
      }
    }
    return saved;
  }, []);

  // Push local changes shortly after the last edit
  useEffect(() => {
    if (!syncReady) return;
    const timer = setTimeout(runFlush, 800);
    return () => clearTimeout(timer);
  }, [
    syncReady, runFlush,
    clubs, members, seasons, clubTeams, clubTeamMembers, internalTeams, tournaments, tournamentParticipants, playerStats,
    matches, matchEvents, events, sponsors, news, gallery, clubScoreRules, clubScoreProfiles,
    activityLogs, availabilities, draftLineups, memberMessages, gateScans, inquiries,
  ]);

  /** Folds a row the server just wrote (e.g. an RPC result) into state without re-uploading it */
  const applyServerRow = useCallback(<T extends { id: string }>(
    key: EntityKey,
    setter: React.Dispatch<React.SetStateAction<T[]>>,
    row: any
  ) => {
    if (!row?.id) return;
    setter(prev => {
      const existing = prev.find(r => r.id === row.id);
      const engine = syncRef.current;
      const merged = (engine ? engine.applyRemote(key, existing, row) : { ...existing, ...row }) as T;
      return existing ? prev.map(r => (r.id === row.id ? merged : r)) : [merged, ...prev];
    });
  }, []);

  const reloadFromServer = useCallback(() => setLoadNonce(n => n + 1), []);

  const saveNow = useCallback(async () => {
    // A flush already running may have started before the latest edit: wait for it, then flush again
    // ponytail: 100ms polling; a promise queue if this ever needs to be tighter
    for (;;) {
      while (flushingRef.current) await new Promise(resolve => setTimeout(resolve, 100));
      const saved = await runFlush();
      if (saved !== null) return saved;
    }
  }, [runFlush]);

  // A new club is saved in the background a moment after it's created; its pages (server-checked)
  // 404 until the server has it. Used by the create-club wizard and the free Tournament Maker.
  const waitForClubSaved = useCallback(async (clubId: string, opts?: { startedAs?: string }) => {
    const client = getSupabaseClient();
    if (!client) return false;
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 400));
      await saveNow();
      let row = client.from('clubs').select('id').eq('id', clubId);
      if (opts?.startedAs) row = row.eq('slug', opts.startedAs).is('config->>kind', null);
      const { data } = await row.maybeSingle();
      if (data) return true;
    }
    return false;
  }, [saveNow]);

  const retrySync = useCallback(() => {
    syncRef.current?.clearFailures();
    if (syncReady) runFlush();
    else setLoadNonce(n => n + 1);
  }, [syncReady, runFlush]);

  // Re-pull from Supabase when a long-lived tab regains focus, so a page left open for a
  // while (or backgrounded on mobile) doesn't keep showing data that's drifted from the
  // database - the initial load effect above only runs once per mount / auth change.
  useEffect(() => {
    if (typeof document === 'undefined' || !isSupabaseConfigured) return;
    const REFRESH_AFTER_MS = 60 * 1000;
    const maybeRefresh = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastLoadAtRef.current > REFRESH_AFTER_MS) {
        setLoadNonce(n => n + 1);
      }
    };
    document.addEventListener('visibilitychange', maybeRefresh);
    window.addEventListener('focus', maybeRefresh);
    return () => {
      document.removeEventListener('visibilitychange', maybeRefresh);
      window.removeEventListener('focus', maybeRefresh);
    };
  }, []);

  // Auto-retry with exponential backoff while sync is in an error state, so a transient
  // network blip or a Supabase hiccup self-heals instead of leaving the UI stuck showing
  // (possibly stale) local data with no visible recovery until someone clicks Retry.
  const syncStatusRef = useRef(syncStatus);
  syncStatusRef.current = syncStatus;
  useEffect(() => {
    if (syncStatus.phase !== 'error') return;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      if (syncStatusRef.current.phase !== 'error') return;
      retrySync();
      attempt += 1;
      const delayMs = Math.min(5000 * 2 ** attempt, 60000);
      timer = setTimeout(tick, delayMs);
    };
    timer = setTimeout(tick, 5000);
    return () => clearTimeout(timer);
  }, [syncStatus.phase, retrySync]);

  // Listen to cross-tab storage changes for real-time multi-window sync
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (isSupabaseConfigured) return;
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (parsed.clubs?.length) {
            setClubs(parsed.clubs);
            if (parsed.activeClubId) {
              const found = parsed.clubs.find((c: Club) => c.id === parsed.activeClubId);
              setActiveClub(found || parsed.clubs[0]);
            }
          }
          // The cached copy has no personal details (lib/cache-safe.ts): lay it over this tab's rows so
          // the details this tab already has stay, rather than being blanked (and then saved as blank)
          if (parsed.members?.length) {
            setMembers(prev => {
              const mine = new Map(prev.map(m => [m.id, m]));
              return dropSharedPhotos((parsed.members as ClubMember[]).map(m => ({ ...(mine.get(m.id) || {}), ...m })));
            });
          }
          if (parsed.playerStats?.length) setPlayerStats(parsed.playerStats);
          if (parsed.matches?.length) setMatches(parsed.matches);
          if (parsed.matchEvents?.length) setMatchEvents(parsed.matchEvents);
          if (Array.isArray(parsed.events)) setEvents(parsed.events);
          if (Array.isArray(parsed.sponsors)) setSponsors(parsed.sponsors);
          if (Array.isArray(parsed.news)) setNews(parsed.news);
          if (parsed.gallery?.length) setGallery(parsed.gallery);
          if (parsed.clubScoreProfiles?.length) setClubScoreProfiles(parsed.clubScoreProfiles);
          if (parsed.activityLogs?.length) setActivityLogs(parsed.activityLogs);
          if (parsed.clubScoreRules) setClubScoreRules(parsed.clubScoreRules);
          if (parsed.draftLineups?.length) setDraftLineups(parsed.draftLineups);
          if (Array.isArray(parsed.seasons)) setSeasons(parsed.seasons);
          if (Array.isArray(parsed.internalTeams)) setInternalTeams(parsed.internalTeams);
          if (Array.isArray(parsed.clubTeams)) setClubTeams(parsed.clubTeams);
          if (Array.isArray(parsed.clubTeamMembers)) setClubTeamMembers(parsed.clubTeamMembers);
          if (Array.isArray(parsed.tournaments)) setTournaments(parsed.tournaments);
          if (Array.isArray(parsed.tournamentParticipants)) setTournamentParticipants(parsed.tournamentParticipants);
        } catch (err) {
          console.warn('Cross-tab storage parse error', err);
        }
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // Sync back to localStorage ONLY when hydrated
  useEffect(() => {
    if (!isHydrated) return;
    if (typeof window !== 'undefined') {
      try {
        // Personal details, messages, gate scans and availability notes stay out (lib/cache-safe.ts)
        const stateToSave = {
          clubs,
          activeClubId: activeClub?.id || clubs[0]?.id,
          members: cacheSafeMembers(members, syncedIdsRef.current.members || []),
          playerStats,
          matches,
          matchEvents,
          events,
          sponsors: cacheSafeSponsors(sponsors, syncedIdsRef.current.sponsors || []),
          news,
          gallery,
          clubScoreProfiles,
          activityLogs,
          clubScoreRules,
          draftLineups,
          seasons,
          internalTeams,
          clubTeams,
          clubTeamMembers,
          tournaments,
          tournamentParticipants,
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(stateToSave));
      } catch (err) {
        console.warn('Could not save state to localStorage', err);
      }
    }
  }, [
    isHydrated,
    clubs,
    activeClub?.id,
    members,
    playerStats,
    matches,
    matchEvents,
    events,
    sponsors,
    news,
    gallery,
    clubScoreProfiles,
    activityLogs,
    clubScoreRules,
    availabilities,
    draftLineups,
    seasons,
    gateScans,
    memberMessages,
    internalTeams,
    clubTeams,
    clubTeamMembers,
    tournaments,
    tournamentParticipants,
  ]);

  // Cross-tab live synchronization via BroadcastChannel (local-only mode; see the storage listener above)
  useEffect(() => {
    if (isSupabaseConfigured || typeof window === 'undefined' || !('BroadcastChannel' in window)) return;
    try {
      const channel = new BroadcastChannel('itsfootball_live_matchday');
      channel.onmessage = (event) => {
        const data = event.data;
        if (!data || !data.type) return;

        if (data.type === 'MATCH_UPDATED' && data.matchId && data.updates) {
          setMatches(prev => prev.map(m => m.id === data.matchId ? { ...m, ...data.updates } : m));
        } else if (data.type === 'MATCH_EVENT_ADDED' && data.event) {
          setMatchEvents(prev => {
            if (prev.some(e => e.id === data.event.id)) return prev;
            return [...prev, data.event];
          });
          const scoredFor = goalScoringSide(data.event);
          if (scoredFor) {
            setMatches(prev => prev.map(m => {
              if (m.id === data.matchId) {
                return {
                  ...m,
                  home_score: scoredFor === 'home' ? m.home_score + 1 : m.home_score,
                  away_score: scoredFor === 'away' ? m.away_score + 1 : m.away_score,
                };
              }
              return m;
            }));
          }
        } else if (data.type === 'MATCH_EVENT_DELETED' && data.eventId) {
          setMatchEvents(prev => {
            const target = prev.find(e => e.id === data.eventId);
            const scoredFor = target ? goalScoringSide(target) : null;
            if (target && scoredFor) {
              setMatches(matchesPrev => matchesPrev.map(m => {
                if (m.id === (data.matchId || target.match_id)) {
                  return {
                    ...m,
                    home_score: scoredFor === 'home' ? Math.max(0, m.home_score - 1) : m.home_score,
                    away_score: scoredFor === 'away' ? Math.max(0, m.away_score - 1) : m.away_score,
                  };
                }
                return m;
              }));
            }
            return prev.filter(e => e.id !== data.eventId);
          });
        } else if (data.type === 'MATCH_CHECKIN' && data.matchId) {
          setMatches(prev => prev.map(m => m.id === data.matchId ? { ...m, checkin_count: (m.checkin_count || 0) + 1 } : m));
        }
      };
      return () => {
        channel.close();
      };
    } catch {
      // BroadcastChannel unavailable
    }
  }, []);

  // Helper to select active club by slug (with previous_slugs alias support for redirects)
  const selectClubBySlug = useCallback((slug: string): Club | null => {
    if (!slug) return null;
    const clean = slug.toLowerCase();
    const found = clubs.find(c => c.slug.toLowerCase() === clean)
      || clubs.find(c => c.previous_slugs?.some(prev => prev.toLowerCase() === clean))
      || null;
    return found && withCrest(found);
  }, [clubs]);

  // 1. Create Club with validation & sanitization
  const createClub = useCallback((clubData: Partial<Club>): Club => {
    const rawSlug = clubData.slug || clubData.name || `club-${Date.now()}`;
    const slugResult = validateClubSlug(rawSlug, clubs);
    const finalSlug = slugResult.cleanSlug;

    const clubId = newId();
    const cleanName = sanitizeText(clubData.name) || 'New Football Club';

    const newClub: Club = {
      id: clubId,
      owner_id: clubData.owner_id,
      slug: finalSlug,
      name: cleanName,
      short_name: sanitizeText(clubData.short_name) || cleanName.substring(0, 3).toUpperCase(),
      motto: sanitizeText(clubData.motto),
      founded_year: clubData.founded_year || new Date().getFullYear(),
      logo_url: clubData.logo_url || DEFAULT_CREST,
      banner_url: clubData.banner_url || '',
      primary_color: clubData.primary_color || '#10B981',
      secondary_color: clubData.secondary_color || '#0F172A',
      accent_color: clubData.accent_color || '#F59E0B',
      stadium_name: sanitizeText(clubData.stadium_name),
      stadium_address: sanitizeText(clubData.stadium_address),
      stadium_capacity: clubData.stadium_capacity || 0,
      stadium_pitch_type: sanitizeText(clubData.stadium_pitch_type),
      stadium_parking_info: sanitizeText(clubData.stadium_parking_info),
      contact_email: sanitizeText(clubData.contact_email),
      contact_phone: sanitizeText(clubData.contact_phone),
      custom_domain: normalizeDomain(clubData.custom_domain) || undefined,
      hero_pinned_items: clubData.hero_pinned_items || [],
      ...(clubData.config ? { config: clubData.config } : {}),
      is_active: true,
      created_at: new Date().toISOString(),
    };

    setClubs(prev => [...prev, newClub]);
    setActiveClub(newClub);

    // If Supabase is connected, asynchronously insert the club

    return newClub;
  }, [clubs]);

  // 2. Update Club Branding & Interface Settings with Supabase sync and slug migration
  const updateClubBranding = useCallback((clubId: string, updates: Partial<Club>) => {
    setClubs(prev =>
      prev.map(c => {
        if (c.id === clubId) {
          const previous_slugs = Array.isArray(c.previous_slugs) ? [...c.previous_slugs] : [];
          if (updates.slug && updates.slug !== c.slug && !previous_slugs.includes(c.slug)) {
            previous_slugs.push(c.slug);
          }
          return {
            ...c,
            ...updates,
            previous_slugs,
            updated_at: new Date().toISOString(),
          };
        }
        return c;
      })
    );

    setActiveClub(prev => {
      if (!prev || prev.id === clubId) {
        return {
          ...(prev || {}),
          ...updates,
          updated_at: new Date().toISOString(),
        } as Club;
      }
      return prev;
    });

    // When team name, stadium, or crest is updated, also sync match records for this club
    setMatches(prevMatches =>
      prevMatches.map(m => {
        // Internal and tournament fixtures are between the club's own teams, not the club itself
        if (m.club_id === clubId && m.match_type !== 'internal' && !m.tournament_id) {
          return {
            ...m,
            home_team_name: updates.name && m.is_club_home ? updates.name : m.home_team_name,
            away_team_name: updates.name && !m.is_club_home ? updates.name : m.away_team_name,
            home_team_logo: updates.logo_url && m.is_club_home ? updates.logo_url : m.home_team_logo,
            away_team_logo: updates.logo_url && !m.is_club_home ? updates.logo_url : m.away_team_logo,
            venue: updates.stadium_name && m.is_club_home ? updates.stadium_name : m.venue,
          };
        }
        return m;
      })
    );

    if (typeof window !== 'undefined') {
      try {
        const currentSaved = localStorage.getItem(STORAGE_KEY);
        const parsed = currentSaved ? JSON.parse(currentSaved) : {};
        const updatedClubs = (parsed.clubs || clubs).map((c: Club) =>
          c.id === clubId ? { ...c, ...updates, updated_at: new Date().toISOString() } : c
        );
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          ...parsed,
          clubs: updatedClubs,
          activeClubId: activeClub?.id === clubId ? clubId : parsed.activeClubId,
        }));
      } catch (err) {
        console.warn('Could not immediately sync branding to localStorage', err);
      }

      try {
        window.dispatchEvent(new CustomEvent('itsfootball-club-updated', { detail: { clubId } }));
      } catch (e) {
        // ignore
      }
    }
  }, [clubs, activeClub]);

  // Season Management
  const addSeason = useCallback((seasonData: Omit<ClubSeason, 'id' | 'created_at' | 'updated_at'>): ClubSeason => {
    const newSeason: ClubSeason = {
      ...seasonData,
      id: newId(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    setSeasons(prev => {
      if (newSeason.is_current) {
        return [...prev.map(s => s.club_id === newSeason.club_id ? { ...s, is_current: false } : s), newSeason];
      }
      return [...prev, newSeason];
    });

    return newSeason;
  }, []);

  const updateSeason = useCallback((seasonId: string, updates: Partial<ClubSeason>) => {
    setSeasons(prev => {
      const target = prev.find(s => s.id === seasonId);
      if (!target) return prev;
      const clubId = target.club_id;

      return prev.map(s => {
        if (s.id === seasonId) {
          return { ...s, ...updates, updated_at: new Date().toISOString() };
        }
        if (updates.is_current && s.club_id === clubId && s.id !== seasonId) {
          return { ...s, is_current: false };
        }
        return s;
      });
    });
  }, []);

  const deleteSeason = useCallback((seasonId: string) => {
    queueDelete('seasons', [seasonId]);
    setSeasons(prev => prev.filter(s => s.id !== seasonId));
  }, [queueDelete]);

  const setCurrentSeason = useCallback((clubId: string, seasonId: string) => {
    setSeasons(prev =>
      prev.map(s => {
        if (s.club_id !== clubId) return s;
        return {
          ...s,
          is_current: s.id === seasonId,
          status: s.id === seasonId ? 'active' : s.status,
          updated_at: new Date().toISOString(),
        };
      })
    );
  }, []);

  const getActiveSeason = useCallback((clubId: string): ClubSeason | undefined => {
    const clubSeasons = seasons.filter(s => s.club_id === clubId);
    return clubSeasons.find(s => s.is_current) || clubSeasons.find(s => s.status === 'active') || clubSeasons[0];
  }, [seasons]);

  // Fixtures CRUD
  const addMatch = useCallback((matchData: Omit<Match, 'id' | 'created_at'>): Match => {
    const matchId = newId();

    const newMatch: Match = {
      ...matchData,
      id: matchId,
      checkin_count: matchData.checkin_count || 0,
      created_at: new Date().toISOString(),
    };
    setMatches(prev => [newMatch, ...prev]);

    // Handle hero slider pinning if requested
    if (newMatch.featured_on_hero) {
      setClubs(prevClubs => prevClubs.map(c => {
        if (c.id === newMatch.club_id) {
          const existingPins = c.hero_pinned_items || [];
          const pinId = `pin-fixture-${newMatch.id}`;
          const newPin: HeroSliderPinnedItem = {
            id: pinId,
            type: 'fixture',
            target_id: newMatch.id,
            title: newMatch.title || `${newMatch.home_team_name} vs ${newMatch.away_team_name}`,
            subtitle: `${newMatch.match_type ? newMatch.match_type.toUpperCase() + ' • ' : ''}${newMatch.venue}`,
            badge: `FEATURED MATCH • ${(newMatch.match_type || 'FIXTURE').toUpperCase()}`,
            image_url: newMatch.match_flyer_url || '',
            cta_label: 'Match Preview & Details',
            cta_link: `/${c.slug}/match/${newMatch.id}`,
            is_active: true,
            order: 1,
          };
          const filtered = existingPins.filter(p => p.target_id !== newMatch.id && p.id !== pinId);
          return {
            ...c,
            hero_pinned_items: [newPin, ...filtered.map((item, idx) => ({ ...item, order: idx + 2 }))],
            updated_at: new Date().toISOString(),
          };
        }
        return c;
      }));
    }

    return newMatch;
  }, []);

  const deleteMatch = useCallback((matchId: string) => {
    queueDelete('matches', [matchId]);
    setMatches(prev => prev.filter(m => m.id !== matchId));
    setMatchEvents(prev => prev.filter(e => e.match_id !== matchId));

    // Also remove from hero slider pinned items if present
    setClubs(prevClubs => prevClubs.map(c => ({
      ...c,
      hero_pinned_items: (c.hero_pinned_items || []).filter(p => p.target_id !== matchId && p.id !== `pin-fixture-${matchId}`)
    })));
  }, [queueDelete]);

  // 3. Update Match
  const updateMatch = useCallback((matchId: string, updates: Partial<Match>) => {
    setMatches(prev =>
      prev.map(m => {
        if (m.id === matchId) {
          const updated = { ...m, ...updates };
          // A real change to the period / status / minute / pause state restarts the shared
          // match clock's reference point. While paused, getLiveMinute ignores this value
          // entirely, so resetting it here just means the clock resumes cleanly from
          // current_minute the moment is_paused flips back to false. An update that merely
          // repeats the current value (e.g. the fixture edit form re-sending `status`) must
          // not, or a live clock would jump back to the minute its period started.
          const clockChanged = (['period', 'status', 'current_minute', 'is_paused'] as const).some(
            k => updates[k] !== undefined && updates[k] !== m[k]
          );
          if (updates.period_started_at === undefined && clockChanged) {
            updated.period_started_at = new Date().toISOString();
          }
          return updated;
        }
        return m;
      })
    );

    // Sync hero slider if featured_on_hero was updated
    if (updates.featured_on_hero !== undefined) {
      setMatches(currentMatches => {
        const targetMatch = currentMatches.find(m => m.id === matchId);
        if (targetMatch) {
          const clubId = targetMatch.club_id;
          setClubs(prevClubs => prevClubs.map(c => {
            if (c.id === clubId) {
              const existingPins = c.hero_pinned_items || [];
              const pinId = `pin-fixture-${matchId}`;
              if (updates.featured_on_hero) {
                const newPin: HeroSliderPinnedItem = {
                  id: pinId,
                  type: 'fixture',
                  target_id: matchId,
                  title: updates.title || targetMatch.title || `${targetMatch.home_team_name} vs ${targetMatch.away_team_name}`,
                  subtitle: `${(updates.match_type || targetMatch.match_type) ? (updates.match_type || targetMatch.match_type)!.toUpperCase() + ' • ' : ''}${updates.venue || targetMatch.venue}`,
                  badge: `FEATURED MATCH • ${(updates.match_type || targetMatch.match_type || 'FIXTURE').toUpperCase()}`,
                  image_url: updates.match_flyer_url || targetMatch.match_flyer_url || '',
                  cta_label: 'Match Preview & Details',
                  cta_link: `/${c.slug}/match/${matchId}`,
                  is_active: true,
                  order: 1,
                };
                const filtered = existingPins.filter(p => p.target_id !== matchId && p.id !== pinId);
                return {
                  ...c,
                  hero_pinned_items: [newPin, ...filtered.map((item, idx) => ({ ...item, order: idx + 2 }))],
                  updated_at: new Date().toISOString(),
                };
              } else {
                return {
                  ...c,
                  hero_pinned_items: existingPins.filter(p => p.target_id !== matchId && p.id !== pinId),
                  updated_at: new Date().toISOString(),
                };
              }
            }
            return c;
          }));
        }
        return currentMatches;
      });
    }

    // Cross-tab broadcast for live match centre and public screens
    broadcastLiveMatchdayEvent({
      type: 'MATCH_UPDATED',
      matchId,
      updates,
      timestamp: Date.now(),
    });
  }, []);

  // Gamification & ClubScore Engine. Points, streaks, tiers and badges are all worked out by the
  // database (admin_award_clubscore), the same code door check-ins use, so the two never disagree
  // and a stale copy here can't overwrite points awarded elsewhere.
  // Awards go out one at a time so the last profile applied here is also the newest one.
  const awardQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const awardClubScorePoints = useCallback(
    (memberId: string, basePoints: number, eventType: GamificationActivityLog['event_type'], description: string, referenceId?: string, season?: string) => {
      const client = getSupabaseClient();
      const member = members.find(m => m.id === memberId);
      if (!client || !member) return;
      awardQueueRef.current = awardQueueRef.current.then(() => client
        .rpc('admin_award_clubscore', {
          p_member_id: memberId,
          p_event_type: eventType,
          p_points: basePoints,
          p_description: description,
          p_reference_id: referenceId && isUuid(referenceId) ? referenceId : null,
          p_season: season || seasonLabelFor(member.club_id),
        })
        .then(({ data, error }) => {
          if (error || !data) {
            setSyncStatus({ phase: 'error', message: `Could not award ClubScore points: ${error?.message || 'no response'}` });
            return;
          }
          applyServerRow('clubScoreProfiles', setClubScoreProfiles, data.profile);
          applyServerRow('activityLogs', setActivityLogs, data.log);
        }, err => {
          // A rejected award must not stall the ones queued after it
          setSyncStatus({ phase: 'error', message: `Could not award ClubScore points: ${err?.message || 'network error'}` });
        }));
    },
    [members, seasonLabelFor, applyServerRow]
  );

  const updateClubScoreRules = useCallback((clubId: string, rules: Partial<ClubScoreRuleConfig>) => {
    setClubScoreRules(prev => ({
      ...prev,
      [clubId]: {
        ...(prev[clubId] || getDefaultClubScoreRules(clubId)),
        ...rules,
      },
    }));
  }, []);

  const getMemberClubScore = useCallback((memberId: string): ClubScoreProfile | undefined => {
    return clubScoreProfiles.find(p => p.member_id === memberId);
  }, [clubScoreProfiles]);

  const getMemberActivityLogs = useCallback((memberId: string): GamificationActivityLog[] => {
    return activityLogs.filter(l => l.member_id === memberId);
  }, [activityLogs]);

  // 4. Add Live Match Event
  const addMatchEvent = useCallback((eventData: Omit<MatchEvent, 'id' | 'created_at'>) => {
    const newEvent: MatchEvent = {
      ...eventData,
      id: newId(),
      created_at: new Date().toISOString(),
    };

    setMatchEvents(prev => [...prev, newEvent]);

    // Update match score if event is a goal (an own goal counts for the other side)
    const scoringSide = goalScoringSide(eventData);
    if (scoringSide) {
      setMatches(prev =>
        prev.map(m => {
          if (m.id === eventData.match_id) {
            return {
              ...m,
              home_score: scoringSide === 'home' ? m.home_score + 1 : m.home_score,
              away_score: scoringSide === 'away' ? m.away_score + 1 : m.away_score,
            };
          }
          return m;
        })
      );
    }

    // Broadcast live event to public match centres and scoreboards
    broadcastLiveMatchdayEvent({
      type: 'MATCH_EVENT_ADDED',
      matchId: eventData.match_id,
      event: newEvent,
      timestamp: Date.now(),
    });
    return newEvent;
  }, []);

  const deleteMatchEvent = useCallback((eventId: string) => {
    queueDelete('matchEvents', [eventId]);
    setMatchEvents(prev => {
      const target = prev.find(e => e.id === eventId);
      const scoredFor = target ? goalScoringSide(target) : null;
      if (target && scoredFor) {
        setMatches(matchesPrev =>
          matchesPrev.map(m => {
            if (m.id === target.match_id) {
              return {
                ...m,
                home_score: scoredFor === 'home' ? Math.max(0, m.home_score - 1) : m.home_score,
                away_score: scoredFor === 'away' ? Math.max(0, m.away_score - 1) : m.away_score,
              };
            }
            return m;
          })
        );
      }

      broadcastLiveMatchdayEvent({
        type: 'MATCH_EVENT_DELETED',
        eventId,
        matchId: target?.match_id,
        timestamp: Date.now(),
      });

      return prev.filter(e => e.id !== eventId);
    });
  }, [queueDelete]);

  // 5. Events Management
  const addEvent = useCallback((eventData: Omit<ClubEvent, 'id' | 'created_at'>) => {
    const newEvt: ClubEvent = {
      ...eventData,
      id: newId(),
      created_at: new Date().toISOString(),
    };
    setEvents(prev => [newEvt, ...prev]);
    return newEvt;
  }, []);

  const updateEvent = useCallback((eventId: string, updates: Partial<ClubEvent>) => {
    setEvents(prev => prev.map(e => (e.id === eventId ? { ...e, ...updates } : e)));
  }, []);

  const deleteEvent = useCallback((eventId: string) => {
    queueDelete('events', [eventId]);
    setEvents(prev => prev.filter(e => e.id !== eventId));
  }, [queueDelete]);

  // 6. Member & Squad Management
  const addMember = useCallback((memberData: Omit<ClubMember, 'id' | 'created_at'>): ClubMember => {
    const newMem: ClubMember = {
      ...memberData,
      id: newId(),
      qr_code_token: memberData.qr_code_token || secureToken('pass'),
      created_at: new Date().toISOString(),
    };
    setMembers(prev => [...prev, newMem]);

    // Initialize stats
    const newStats: PlayerStats = {
      id: stableId(`stat-${newMem.id}-${new Date().getFullYear()}`),
      club_id: newMem.club_id,
      member_id: newMem.id,
      season: seasonLabelFor(newMem.club_id),
      appearances: 0,
      minutes_played: 0,
      goals: 0,
      assists: 0,
      clean_sheets: 0,
      yellow_cards: 0,
      red_cards: 0,
      motm_awards: 0,
    };
    setPlayerStats(prev => [...prev, newStats]);

    return newMem;
  }, []);

  const bulkAddMembers = useCallback(
    (
      membersData: Partial<Omit<ClubMember, 'id' | 'created_at'>>[],
      options?: { updateDuplicates?: boolean }
    ): { added: number; updated: number } => {
      const updateDuplicates = options?.updateDuplicates ?? true;
      const now = new Date().toISOString();
      // Planned against the current members (not inside a state updater, which React may run later
      // or, in development, twice), so the added/updated counts returned are the real ones
      const emailKey = (clubId: string | undefined, email: string | undefined) =>
        email?.trim() ? `${clubId}|${email.trim().toLowerCase()}` : null;
      const byEmail = new Map<string, ClubMember>();
      for (const m of (syncStateRef.current.members || []) as ClubMember[]) {
        const key = emailKey(m.club_id, m.email);
        if (key) byEmail.set(key, m);
      }

      const updates = new Map<string, Partial<ClubMember>>();
      const created: ClubMember[] = [];
      const newStats: PlayerStats[] = [];
      let updated = 0;

      membersData.forEach(memData => {
        const key = emailKey(memData.club_id, memData.email);
        const existing = key ? byEmail.get(key) : undefined;
        if (existing) {
          if (!updateDuplicates) return;
          updated++;
          // A row repeated within this same import updates the member it just created
          if (created.includes(existing)) Object.assign(existing, memData, { updated_at: now });
          else updates.set(existing.id, { ...updates.get(existing.id), ...memData, updated_at: now });
          return;
        }
        // memData is Partial here (bulk import may only send the columns a CSV/JSON row
        // actually had); a brand-new member still needs every required field filled in.
        const newMem: ClubMember = {
          ...memData,
          id: newId(),
          club_id: memData.club_id!,
          full_name: memData.full_name || 'Member',
          email: memData.email || '',
          role: memData.role || 'Player',
          status: memData.status || 'active',
          membership_tier: memData.membership_tier || 'Full Senior Member',
          membership_expires_at:
            memData.membership_expires_at ||
            membershipTermEnd(todayIso(), clubsRef.current.find(c => c.id === memData.club_id)),
          is_executive: memData.is_executive ?? false,
          qr_code_token: memData.qr_code_token || secureToken('pass'),
          created_at: now,
        };
        created.push(newMem);
        if (key) byEmail.set(key, newMem);
        newStats.push({
          id: stableId(`stat-${newMem.id}-${new Date().getFullYear()}`),
          club_id: newMem.club_id,
          member_id: newMem.id,
          season: seasonLabelFor(newMem.club_id),
          appearances: 0,
          minutes_played: 0,
          goals: 0,
          assists: 0,
          clean_sheets: 0,
          yellow_cards: 0,
          red_cards: 0,
          motm_awards: 0,
        });
      });

      setMembers(prev => [...prev.map(m => (updates.has(m.id) ? { ...m, ...updates.get(m.id) } : m)), ...created]);
      if (newStats.length > 0) setPlayerStats(prev => [...prev, ...newStats]);
      return { added: created.length, updated };
    },
    [seasonLabelFor]
  );

  const updateMember = useCallback((memberId: string, updates: Partial<ClubMember>) => {
    setMembers(prev => prev.map(m => (m.id === memberId ? { ...m, ...updates } : m)));
  }, []);

  const deleteMember = useCallback((memberId: string) => {
    queueDelete('members', [memberId]);
    setMembers(prev => prev.filter(m => m.id !== memberId));
    setPlayerStats(prev => prev.filter(s => s.member_id !== memberId));
  }, [queueDelete]);

  const appointExecutive = useCallback((memberId: string, title: string, bio?: string, order?: number, season?: string) => {
    setMembers(prev =>
      prev.map(m =>
        m.id === memberId
          ? {
              ...m,
              is_executive: true,
              executive_title: title,
              executive_bio: bio || m.executive_bio,
              executive_order: order ?? (m.executive_order ?? 99),
              executive_season: season || m.executive_season,
            }
          : m
      )
    );
  }, []);

  const updatePlayerStats = useCallback((memberId: string, stats: Partial<PlayerStats>) => {
    const clubId = members.find(m => m.id === memberId)?.club_id;
    const label = clubId ? seasonLabelFor(clubId) : undefined;
    setPlayerStats(prev => {
      const rows = prev.filter(s => s.member_id === memberId);
      // Edit only the current season's row; older seasons keep their history
      const target = rows.find(s => s.season === label) || (rows.length === 1 ? rows[0] : undefined);
      if (!target) return prev;
      return prev.map(s => (s.id === target.id ? { ...s, ...stats, id: s.id, member_id: s.member_id, season: s.season } : s));
    });
  }, [members, seasonLabelFor]);

  // 7. Sponsors
  const addSponsor = useCallback((sponsorData: Omit<Sponsor, 'id'>) => {
    const newSpon: Sponsor = {
      ...sponsorData,
      id: newId(),
    };
    setSponsors(prev => [...prev, newSpon]);
  }, []);

  const updateSponsor = useCallback((sponsorId: string, updates: Partial<Sponsor>) => {
    setSponsors(prev => prev.map(s => (s.id === sponsorId ? { ...s, ...updates } : s)));
  }, []);

  const deleteSponsor = useCallback((sponsorId: string) => {
    queueDelete('sponsors', [sponsorId]);
    setSponsors(prev => prev.filter(s => s.id !== sponsorId));
  }, [queueDelete]);

  // 8. News Articles CMS
  const addNewsArticle = useCallback((articleData: Omit<NewsArticle, 'id' | 'published_at'>) => {
    const newArticle: NewsArticle = {
      ...articleData,
      id: newId(),
      published_at: new Date().toISOString(),
    };
    setNews(prev => [newArticle, ...prev]);
  }, []);

  const updateNewsArticle = useCallback((articleId: string, updates: Partial<NewsArticle>) => {
    setNews(prev => prev.map(n => (n.id === articleId ? { ...n, ...updates } : n)));
  }, []);

  const deleteNewsArticle = useCallback((articleId: string) => {
    queueDelete('news', [articleId]);
    setNews(prev => prev.filter(n => n.id !== articleId));
  }, [queueDelete]);

  const addMediaItem = useCallback((mediaData: Omit<MediaGalleryItem, 'id' | 'created_at'>) => {
    const newMedia: MediaGalleryItem = {
      ...mediaData,
      id: newId(),
      created_at: new Date().toISOString(),
    };
    setGallery(prev => [newMedia, ...prev]);
  }, []);

  const updateMediaItems = useCallback((itemIds: string[], updates: Partial<MediaGalleryItem>) => {
    setGallery(prev => prev.map(m => (itemIds.includes(m.id) ? { ...m, ...updates } : m)));
  }, []);

  const deleteMediaItems = useCallback((itemIds: string[]) => {
    queueDelete('gallery', itemIds);
    setGallery(prev => prev.filter(m => !itemIds.includes(m.id)));
  }, [queueDelete]);

  // 9. QR Verification & Check-in
  const recordGateScan = useCallback((scan: Omit<GateScanRecord, 'id' | 'scanned_at'>) => {
    const newScan: GateScanRecord = {
      ...scan,
      id: newId(),
      scanned_at: new Date().toISOString(),
    };

    setGateScans(prev => [newScan, ...prev.slice(0, 499)]);
  }, []);

  // Exact token match only: member ids are public, and rows without a token (public view) must never match
  const verifyMemberPass = useCallback((token: string, clubId?: string): { valid: boolean; member?: ClubMember; message: string } => {
    const cleaned = passTokenFrom(token);
    const member = cleaned
      ? members.find(m => (!clubId || m.club_id === clubId) && m.qr_code_token === cleaned)
      : undefined;

    if (!member) {
      return {
        valid: false,
        message: 'Invalid pass: No matching club member found for this QR token.'
      };
    }

    if ((member.membership_status || 'approved') !== 'approved') {
      return { valid: false, member, message: 'Pass not active: this membership has not been approved.' };
    }

    if (member.status === 'suspended') {
      return {
        valid: false,
        member,
        message: 'Pass suspended: This member is currently suspended from club activities.'
      };
    }

    const expiryDate = new Date(member.membership_expires_at);
    if (expiryDate < new Date()) {
      return {
        valid: false,
        member,
        message: `Pass expired: Membership expired on ${member.membership_expires_at}.`
      };
    }

    return {
      valid: true,
      member,
      message: `Verified: Active ${member.membership_tier} pass.`
    };
  }, [members]);

  // 11. Inquiries
  const submitInquiry = useCallback(async (
    inquiryData: Omit<ContactInquiry, 'id' | 'created_at' | 'status'>,
    honeypot?: string,
    about?: string,
    friendly?: { team_id: string; details: Record<string, unknown>; visitor_club_id?: string },
    captchaToken?: string | null
  ): Promise<{ success: boolean; error?: string }> => {
    const message = sanitizeText(inquiryData.message);
    const name = sanitizeText(inquiryData.sender_name);
    const email = sanitizeText(inquiryData.sender_email);
    // A friendly invitation's note is optional: the server writes the summary
    if (!name || !email || (!message && !friendly)) return { success: false, error: 'Please fill in your name, email and message.' };
    if (message.length > 4000) return { success: false, error: 'Your message is too long (4000 characters maximum).' };

    // Routed through /api/contact (not a direct Supabase insert) so the server can
    // apply the honeypot check and a per-IP throttle ahead of the DB's own cooldown.
    try {
      // Sent for the visitor's own club: the server checks they run it, so it needs who they are
      const token = friendly?.visitor_club_id ? await getAccessToken() : null;
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          club_id: inquiryData.club_id,
          sender_name: name,
          sender_email: email,
          sender_phone: inquiryData.sender_phone ? sanitizeText(inquiryData.sender_phone) : undefined,
          inquiry_type: inquiryData.inquiry_type,
          message,
          about: about || undefined,
          website: honeypot,
          captchaToken: captchaToken || undefined,
          ...(friendly ? { team_id: friendly.team_id, friendly: friendly.details, visitor_club_id: friendly.visitor_club_id } : {}),
        }),
      });
      const data = await res.json().catch(() => ({ success: false }));
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || 'Your message could not be sent. Please try again in a moment.' };
      }
      return { success: true };
    } catch {
      return { success: false, error: 'Your message could not be sent. Please try again in a moment.' };
    }
  }, []);

  const updateInquiryStatus = useCallback((inquiryId: string, status: ContactInquiry['status']) => {
    setInquiries(prev => prev.map(i => (i.id === inquiryId ? { ...i, status } : i)));
  }, []);

  const updateInquiry = useCallback((inquiryId: string, patch: Partial<Pick<ContactInquiry, 'status' | 'match_id'>>) => {
    setInquiries(prev => prev.map(i => (i.id === inquiryId ? { ...i, ...patch } : i)));
  }, []);

  // A row the server just saved (e.g. dates suggested for a friendly): shown now, and not uploaded
  // again, the same as a live update from the database
  const applyInquiryRow = useCallback((row: ContactInquiry) => {
    const engine = syncRef.current;
    setInquiries(prev => {
      const existing = prev.find(i => i.id === row.id);
      const merged = (engine ? engine.applyRemote('inquiries', existing as any, row as any) : { ...existing, ...row }) as ContactInquiry;
      return existing ? prev.map(i => (i.id === row.id ? merged : i)) : prev;
    });
  }, []);

  const applyMatchRow = useCallback((row: Match) => {
    const engine = syncRef.current;
    setMatches(prev => {
      const existing = prev.find(m => m.id === row.id);
      // linked_match_id is server-written, so it isn't a synced column: keep it on the local row
      const merged = { ...(engine ? engine.applyRemote('matches', existing as any, row as any) : { ...existing, ...row }), linked_match_id: row.linked_match_id } as Match;
      return existing ? prev.map(m => (m.id === row.id ? merged : m)) : [...prev, merged];
    });
  }, []);

  // 12. Pre-Match Availability & RSVP Hub
  const setPlayerAvailability = useCallback((
    matchId: string,
    memberId: string,
    status: AvailabilityStatus,
    note?: string
  ) => {
    setAvailabilities(prev => {
      const existing = prev.find(a => a.match_id === matchId && a.member_id === memberId);
      if (existing) {
        return prev.map(a =>
          a.id === existing.id
            ? {
                ...a,
                status,
                note: note !== undefined ? sanitizeText(note) : a.note,
                responded_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              }
            : a
        );
      }
      const newAvail: PlayerAvailability = {
        id: newId(),
        club_id: matches.find(m => m.id === matchId)?.club_id || members.find(m => m.id === memberId)?.club_id || '',
        match_id: matchId,
        member_id: memberId,
        status,
        note: note ? sanitizeText(note) : undefined,
        response_token: secureToken('rsvp'),
        responded_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      return [...prev, newAvail];
    });
  }, [matches, members]);

  const getMatchAvailabilities = useCallback((matchId: string): PlayerAvailability[] => {
    return availabilities.filter(a => a.match_id === matchId);
  }, [availabilities]);

  const ensureAvailability = useCallback((matchId: string, memberId: string): PlayerAvailability | undefined => {
    const existing = availabilities.find(a => a.match_id === matchId && a.member_id === memberId);
    if (existing) return existing;
    const match = matches.find(m => m.id === matchId);
    if (!match) return undefined;
    const created: PlayerAvailability = {
      id: newId(),
      club_id: match.club_id,
      match_id: matchId,
      member_id: memberId,
      status: 'pending',
      response_token: secureToken('rsvp'),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    setAvailabilities(prev =>
      prev.some(a => a.match_id === matchId && a.member_id === memberId) ? prev : [...prev, created]
    );
    return created;
  }, [availabilities, matches]);

  const resolveAvailabilityToken = useCallback(async (token: string) => {
    const client = getSupabaseClient();
    if (!client || !token) return null;
    const { data, error } = await client.rpc('get_availability_by_token', { p_token: token });
    const availability = Array.isArray(data) ? (data[0] as PlayerAvailability | undefined) : undefined;
    if (error || !availability) return null;
    return {
      availability,
      member: members.find(m => m.id === availability.member_id),
      match: matches.find(m => m.id === availability.match_id),
      event: events.find(e => e.id === availability.event_id),
    };
  }, [members, matches, events]);

  const respondToAvailabilityToken = useCallback(async (token: string, status: AvailabilityStatus, note?: string) => {
    const client = getSupabaseClient();
    if (!client) return { success: false, error: 'Responses cannot be saved right now.' };
    const { data, error } = await client.rpc('respond_availability', {
      p_token: token,
      p_status: status,
      p_note: note ? sanitizeText(note) : null,
    });
    if (error || !Array.isArray(data) || data.length === 0) {
      return { success: false, error: 'This link is no longer valid. Please ask your club for a new one.' };
    }
    return { success: true };
  }, []);

  const getAvailabilityByToken = useCallback((token: string) => {
    if (!token) return null;
    const avail = availabilities.find(a => a.response_token === token);
    if (!avail) return null;
    const member = members.find(m => m.id === avail.member_id);
    if (!member) return null;
    const match = matches.find(m => m.id === avail.match_id);
    const event = events.find(e => e.id === avail.event_id);
    return { availability: avail, member, match, event };
  }, [availabilities, members, matches, events]);

  // 13. Draft Lineups (Coach Workbench)
  const saveDraftLineup = useCallback((draft: Partial<DraftLineup> & { match_id: string; club_id: string }) => {
    setDraftLineups(prev => {
      const existing = prev.find(d => d.match_id === draft.match_id);
      if (existing) {
        return prev.map(d =>
          d.id === existing.id
            ? {
                ...d,
                ...draft,
                updated_at: new Date().toISOString(),
              }
            : d
        );
      }
      const newDraft: DraftLineup = {
        id: newId(),
        club_id: draft.club_id,
        match_id: draft.match_id,
        format: draft.format || '11v11',
        formation: draft.formation || '4-3-3',
        lineup_coords: draft.lineup_coords || [],
        bench_member_ids: draft.bench_member_ids || [],
        tactical_notes: draft.tactical_notes ? sanitizeText(draft.tactical_notes) : undefined,
        is_published: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      return [...prev, newDraft];
    });
  }, []);

  const getDraftLineup = useCallback((matchId: string): DraftLineup | undefined => {
    return draftLineups.find(d => d.match_id === matchId);
  }, [draftLineups]);

  const publishDraftLineup = useCallback((
    matchId: string,
    latest?: Pick<DraftLineup, 'format' | 'formation' | 'lineup_coords'>,
    side?: 'home' | 'away',
    // The named substitutes, for the public match page (left out until migration 20261164 has run)
    benchIds?: string[]
  ): { success: boolean; message: string } => {
    // `latest` lets a caller publish the lineup it just saved in the same event: saveDraftLineup's
    // state update hasn't landed yet, so `draftLineups` here would still be the previous version.
    const draft = latest || draftLineups.find(d => d.match_id === matchId);
    if (!draft || !draft.lineup_coords?.length) {
      return { success: false, message: 'Save a lineup for this match before publishing.' };
    }

    setMatches(prev =>
      prev.map(m =>
        m.id === matchId
          ? {
              ...m,
              [`${side || clubLineupSide(m)}_formation`]: draft.formation,
              [`${side || clubLineupSide(m)}_lineup_coords`]: draft.lineup_coords,
              match_format: draft.format,
              ...(benchIds ? { bench_member_ids: benchIds } : {}),
            }
          : m
      )
    );

    setDraftLineups(prev =>
      prev.map(d =>
        d.match_id === matchId
          ? {
              ...d,
              is_published: true,
              published_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            }
          : d
      )
    );

    return {
      success: true,
      message: `Published ${draft.format} ${draft.formation} lineup to live Match Centre!`,
    };
  }, [draftLineups]);

  // 14. Post-Match Stats Audit & Leaderboard Baking
  const auditAndBakeMatchStats = useCallback((
    matchId: string,
    payload: MatchAuditPayload
  ): { success: boolean; totalPointsAwarded: number; message: string } => {
    const targetMatch = matches.find(m => m.id === matchId);
    if (!targetMatch) {
      return { success: false, totalPointsAwarded: 0, message: 'Match fixture not found.' };
    }
    if (targetMatch.is_audited) {
      return { success: false, totalPointsAwarded: 0, message: 'Stats for this match are already saved; its points were awarded then.' };
    }
    // Nobody ticked as playing would save the match with no appearances (and lock it as saved)
    if (payload.appearance_member_ids.length === 0) {
      return { success: false, totalPointsAwarded: 0, message: 'Nobody is ticked as playing. Add the line-up first, or tick who played under "Check each player first".' };
    }

    let totalXP = 0;
    // The other side (the club can be home or away)
    const opponent = targetMatch.is_club_home === false ? targetMatch.home_team_name : targetMatch.away_team_name;
    const rules = clubScoreRules[targetMatch.club_id] || getDefaultClubScoreRules(targetMatch.club_id);
    // Stats and points go to the match's season (a fixture without one counts toward the current season)
    const season = targetMatch.season || seasonLabelFor(targetMatch.club_id);
    const addStats = (memberId: string, delta: StatsDelta) =>
      setPlayerStats(prev => addSeasonStats(prev, { clubId: targetMatch.club_id, memberId, season }, delta));

    // 1. Process and award Clean Sheet points to GK & Defenders
    payload.clean_sheet_member_ids.forEach((memId: string) => {
      const pts = rules.points_clean_sheet_gk_def ?? 10;
      awardClubScorePoints(
        memId,
        pts,
        'match_clean_sheet',
        `Clean sheet vs ${opponent}`,
        matchId,
        season
      );
      totalXP += pts;

      addStats(memId, { clean_sheets: 1 });
    });

    // 2. Process and award Man of the Match (MOTM)
    if (payload.motm_member_id) {
      const pts = rules.points_motm ?? 15;
      awardClubScorePoints(
        payload.motm_member_id,
        pts,
        'match_motm',
        `Player of the Match vs ${opponent}`,
        matchId,
        season
      );
      totalXP += pts;

      addStats(payload.motm_member_id, { motm_awards: 1 });
    }

    // 3. Process audited match events (goals, assists, cards)
    payload.audited_events.forEach((evt: MatchAuditItem) => {
      if (evt.player_id) {
        if (evt.event_type === 'goal' || evt.event_type === 'penalty') {
          const scorer = members.find(m => m.id === evt.player_id);
          const pts = getGoalPointsForPosition(rules, scorer?.player_position);
          awardClubScorePoints(evt.player_id, pts, 'match_goal', `Goal (${eventMinuteLabel(evt)}') vs ${opponent}`, matchId, season);
          totalXP += pts;
          addStats(evt.player_id, { goals: 1 });
        } else if (evt.event_type === 'yellow_card') {
          const pts = rules.points_yellow_card_penalty ?? -3;
          awardClubScorePoints(evt.player_id, pts, 'disciplinary_card', `Yellow card (${eventMinuteLabel(evt)}') vs ${opponent}`, matchId, season);
          totalXP += pts;
          addStats(evt.player_id, { yellow_cards: 1 });
        } else if (evt.event_type === 'red_card') {
          const pts = rules.points_red_card_penalty ?? -10;
          awardClubScorePoints(evt.player_id, pts, 'disciplinary_card', `Red card (${eventMinuteLabel(evt)}') vs ${opponent}`, matchId, season);
          totalXP += pts;
          addStats(evt.player_id, { red_cards: 1 });
        }
      }

      if (evt.assist_player_id) {
        const pts = rules.points_assist ?? 7;
        awardClubScorePoints(evt.assist_player_id, pts, 'match_assist', `Assist (${eventMinuteLabel(evt)}') vs ${opponent}`, matchId, season);
        totalXP += pts;
        addStats(evt.assist_player_id, { assists: 1 });
      }
    });

    // 4. Record appearance for squad participants. Appearance points are once per match: players
    // who already got them at the turnstile only get the stat (the database enforces this too).
    payload.appearance_member_ids.forEach((memId: string) => {
      // Net of any stats fix that took the appearance away (migration 20261121)
      const alreadyAwarded = activityLogs
        .filter(l => l.member_id === memId && l.event_type === 'match_appearance' && l.reference_id === matchId)
        .reduce((n, l) => n + (l.final_points ?? l.points_awarded ?? 0), 0) > 0;
      if (!alreadyAwarded) {
        const pts = rules.points_match_appearance ?? 5;
        awardClubScorePoints(memId, pts, 'match_appearance', `Appearance vs ${opponent}`, matchId, season);
        totalXP += pts;
      }
      addStats(memId, { appearances: 1, minutes_played: payload.minutes_by_member?.[memId] ?? 0 });
    });

    // 5. What each player got from this match, so the stats can be fixed later (migration 20261121;
    // before it, nothing is kept and the save works as it always did)
    const lines = linesFromAudit(payload);
    void getSupabaseClient()?.from('match_player_stats')
      .upsert(lines.map(l => ({ ...l, club_id: targetMatch.club_id, match_id: matchId, season })), { onConflict: 'match_id,member_id' })
      .then(({ error }) => { if (error && !/match_player_stats/.test(error.message)) console.warn('[stats] per-match rows not saved:', error.message); });

    // 6. Mark match fixture as audited
    setMatches(prev =>
      prev.map(m =>
        m.id === matchId
          ? {
              ...m,
              is_audited: true,
              audited_at: new Date().toISOString(),
            }
          : m
      )
    );

    return {
      success: true,
      totalPointsAwarded: totalXP,
      message: `Player stats saved. ${totalXP} ClubScore points awarded across the squad (before streak bonuses).`,
    };
  }, [matches, members, activityLogs, clubScoreRules, awardClubScorePoints, seasonLabelFor]);

  const loadMatchStatLines = useCallback(async (matchId: string): Promise<MatchStatLine[] | null> => {
    const client = getSupabaseClient();
    if (!client) return null;
    const { data, error } = await client.from('match_player_stats')
      .select('member_id, played, minutes, goals, assists, yellow_cards, red_cards, clean_sheet, motm')
      .eq('match_id', matchId);
    if (error || !data) return null;
    // No rows: saved before per-match rows existed (it awarded points then), so they're rebuilt from
    // the points it logged; or saved with nobody ticked (nothing awarded), which can still be fixed here
    if (data.length === 0 && activityLogs.some(l => l.reference_id === matchId)) {
      const match = matches.find(m => m.id === matchId);
      const coords = (match && (clubLineupSide(match) === 'home' ? match.home_lineup_coords : match.away_lineup_coords)) || [];
      // Straight from the database, so a log still loading can't leave anyone out
      const { data: logs, error: logError } = await client.from('gamification_activity_log')
        .select('member_id, event_type, points_awarded, final_points, description, reference_id')
        .eq('reference_id', matchId);
      if (logError || !logs) return null;
      return linesFromLog(logs, matchId, coords.map(c => c.member_id));
    }
    return data as MatchStatLine[];
  }, [activityLogs, matches]);

  const fixMatchStats = useCallback(async (
    matchId: string,
    before: MatchStatLine[],
    after: MatchStatLine[],
    adminName: string,
    options?: { undo?: boolean }
  ): Promise<{ success: boolean; message: string; changed: number }> => {
    const client = getSupabaseClient();
    const targetMatch = matches.find(m => m.id === matchId);
    if (!client || !targetMatch) return { success: false, message: 'Match not found.', changed: 0 };
    const season = targetMatch.season || seasonLabelFor(targetMatch.club_id);
    const opponent = targetMatch.is_club_home === false ? targetMatch.home_team_name : targetMatch.away_team_name;
    const rules = clubScoreRules[targetMatch.club_id] || getDefaultClubScoreRules(targetMatch.club_id);
    const old = new Map(before.map(l => [l.member_id, l]));
    const next = new Map(after.map(l => [l.member_id, l]));
    const ids = [...new Set([...old.keys(), ...next.keys()])];
    const changes = ids
      .map(id => ({ id, from: old.get(id) || emptyLine(id), to: next.get(id) || emptyLine(id) }))
      .filter(c => Object.keys(lineDelta(c.from, c.to)).length > 0);
    if (changes.length === 0 && !options?.undo) return { success: true, message: 'Nothing changed.', changed: 0 };

    // The per-match rows first: if they can't be saved, nothing else moves. A match saved before rows
    // were kept (its lines rebuilt from the points log) gets every player's row, so later fixes start from all of them
    const { count: rowCount } = await client.from('match_player_stats').select('member_id', { count: 'exact', head: true }).eq('match_id', matchId);
    const keep = rowCount === 0 && !options?.undo
      ? after.filter(l => !isEmptyLine(l)).map(l => ({ id: l.member_id, to: l }))
      : changes.filter(c => !isEmptyLine(c.to));
    const drop = changes.filter(c => isEmptyLine(c.to)).map(c => c.id);
    if (keep.length) {
      const { error } = await client.from('match_player_stats').upsert(
        keep.map(c => ({ ...c.to, club_id: targetMatch.club_id, match_id: matchId, season, updated_by_name: adminName })),
        { onConflict: 'match_id,member_id' });
      if (error) return { success: false, message: `Could not save the fix: ${error.message}`, changed: 0 };
    }
    if (drop.length) {
      const { error } = await client.from('match_player_stats').delete().eq('match_id', matchId).in('member_id', drop);
      if (error) return { success: false, message: `Could not save the fix: ${error.message}`, changed: 0 };
    }

    changes.forEach(c => {
      setPlayerStats(prev => addSeasonStats(prev, { clubId: targetMatch.club_id, memberId: c.id, season }, lineDelta(c.from, c.to)));
      const position = members.find(m => m.id === c.id)?.player_position;
      pointChanges(c.from, c.to, rules, position).forEach(p => awardClubScorePoints(
        c.id, p.points, p.event_type,
        `Stats fix by ${adminName}: ${p.points > 0 ? '' : 'removed '}${p.what} vs ${opponent}`,
        matchId, season));
    });

    if (options?.undo) {
      setMatches(prev => prev.map(m => (m.id === matchId ? { ...m, is_audited: false, audited_at: undefined } : m)));
    }
    return {
      success: true,
      changed: changes.length,
      message: options?.undo
        ? 'Saved stats taken off this match. You can save them again from the Match Centre.'
        : `Fixed ${changes.length} player${changes.length === 1 ? '' : 's'}. Season totals and ClubScore points now match.`,
    };
  }, [matches, members, clubScoreRules, awardClubScorePoints, seasonLabelFor]);

  // 18. Live Analytics & Operations Tracking
  const trackPageView = useCallback((clubId: string, path: string) => {
    if (typeof window === 'undefined') return;
    const client = getSupabaseClient();
    if (!client || !isUuid(clubId)) return;

    try {
      // One count per page per 30 minutes for the same browser
      const key = `itsfootball_pv_${clubId}_${path}`;
      const last = Number(sessionStorage.getItem(key) || 0);
      if (Date.now() - last < 30 * 60 * 1000) return;
      sessionStorage.setItem(key, String(Date.now()));
    } catch {
      // storage unavailable: count it anyway
    }

    let device = 'Desktop';
    const ua = navigator.userAgent || '';
    if (/tablet|ipad/i.test(ua) || (window.innerWidth >= 768 && window.innerWidth <= 1024)) {
      device = 'Tablet';
    } else if (/mobile|iphone|android|phone/i.test(ua) || window.innerWidth < 768) {
      device = 'Mobile';
    }

    // Anonymous, stable per browser so unique visitors can be counted
    let visitor = '';
    try {
      visitor = localStorage.getItem('itsfootball_vid') || '';
      if (!visitor) {
        visitor = secureToken('v').slice(0, 24);
        localStorage.setItem('itsfootball_vid', visitor);
      }
    } catch {
      visitor = 'anon';
    }

    client
      .from('club_analytics')
      .insert({
        id: newId(),
        club_id: clubId,
        event_type: 'page_view',
        page_path: path.slice(0, 255),
        visitor_hash: visitor,
        referrer: document.referrer.slice(0, 500) || null, // the database caps it at 500
        // Link tags (utm_*, fbclid) on the page a visitor lands on: where the visit came from
        metadata: { device, screenWidth: window.innerWidth, ...visitTags() },
      })
      .then(({ error }) => {
        if (error) console.warn('Could not record page view:', error.message);
      });
  }, []);

  // Admin dashboards read the last 90 days of visits straight from the database
  const loadClubAnalytics = useCallback(async (clubId: string) => {
    const client = getSupabaseClient();
    if (!client || !isUuid(clubId)) return;
    const since = new Date(Date.now() - 90 * 24 * 3600 * 1000).toISOString();
    const { data, error } = await fetchPaged<ClubAnalytics>(
      (from, to) => client
        .from('club_analytics')
        .select('*')
        .eq('club_id', clubId)
        .gte('created_at', since)
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, to),
      5000
    );
    if (error) {
      console.warn('Could not load analytics:', error);
      return;
    }
    setAnalyticsEvents(prev => [
      ...data,
      ...prev.filter(e => e.club_id !== clubId),
    ]);
  }, []);

  const verifyMemberPassPublic = useCallback(async (token: string): Promise<{ valid: boolean; member?: ClubMember; message: string }> => {
    const cleaned = passTokenFrom(token);
    if (!cleaned) return { valid: false, message: 'Please enter a pass token.' };

    const client = getSupabaseClient();
    if (!client) return { valid: false, message: 'Pass verification is unavailable right now.' };

    const { data, error } = await client.rpc('verify_member_pass', { p_token: cleaned });
    if (error) return { valid: false, message: 'Pass verification is unavailable right now. Please try again.' };

    const row = Array.isArray(data) ? data[0] : undefined;
    if (!row) return { valid: false, message: 'Invalid pass: No matching club member found for this QR token.' };

    const member = {
      id: row.id,
      club_id: row.club_id,
      full_name: row.full_name,
      email: '',
      role: row.role,
      player_position: row.player_position || undefined,
      jersey_number: row.jersey_number ?? undefined,
      photo_url: cleanPhotoUrl(row.photo_url),
      status: row.status,
      qr_code_token: '',
      membership_tier: row.membership_tier,
      membership_expires_at: row.membership_expires_at,
      is_executive: row.is_executive,
      executive_title: row.executive_title || undefined,
      created_at: '',
    } as ClubMember;

    if (row.membership_status !== 'approved') {
      return { valid: false, member, message: 'Pass not active: this membership has not been approved.' };
    }
    if (row.status === 'suspended') {
      return { valid: false, member, message: 'Pass suspended: This member is currently suspended from club activities.' };
    }
    if (row.membership_expires_at && new Date(row.membership_expires_at) < new Date()) {
      return { valid: false, member, message: `Pass expired: Membership expired on ${row.membership_expires_at}.` };
    }
    return { valid: true, member, message: 'Valid pass: this member is accredited and active.' };
  }, []);

  const publicMatchCheckin = useCallback(async (
    matchId: string,
    attendee: { name?: string; email?: string; token?: string; doorCode?: string }
  ): Promise<{ success: boolean; message: string; attendeeName?: string }> => {
    const client = getSupabaseClient();
    if (!client) return { success: false, message: 'Check-in is unavailable right now. Please try again.' };

    const { data, error } = await client.rpc('public_match_checkin', {
      p_match_id: matchId,
      p_token: attendee.token || null,
      p_name: attendee.name ? sanitizeText(attendee.name) : null,
      p_email: attendee.email ? sanitizeText(attendee.email) : null,
      p_door_code: attendee.doorCode || null,
    });
    if (error) return { success: false, message: 'Check-in failed. Please try again or ask a steward for help.' };

    const row = Array.isArray(data) ? data[0] : undefined;
    if (!row) return { success: false, message: 'Check-in failed. Please try again.' };
    return { success: row.success, message: row.message, attendeeName: row.attendee_name || undefined };
  }, []);

  const publicEventCheckin = useCallback(async (
    eventId: string,
    attendee: { name?: string; email?: string; token?: string; doorCode?: string }
  ): Promise<{ success: boolean; message: string; attendeeName?: string }> => {
    const client = getSupabaseClient();
    if (!client) return { success: false, message: 'Check-in is unavailable right now. Please try again.' };

    const { data, error } = await client.rpc('public_event_checkin', {
      p_event_id: eventId,
      p_token: attendee.token || null,
      p_name: attendee.name ? sanitizeText(attendee.name) : null,
      p_email: attendee.email ? sanitizeText(attendee.email) : null,
      p_door_code: attendee.doorCode || null,
    });
    if (error) return { success: false, message: 'Check-in failed. Please try again or ask an organizer for help.' };

    const row = Array.isArray(data) ? data[0] : undefined;
    if (!row) return { success: false, message: 'Check-in failed. Please try again.' };
    return { success: row.success, message: row.message, attendeeName: row.attendee_name || undefined };
  }, []);

  const getClubAnalytics = useCallback((clubId: string): ClubAnalyticsSummary => {
    const clubRows = analyticsEvents.filter(e => e.club_id === clubId);
    // Older rows may carry other event types: only page views are visits
    const clubViews = clubRows.filter(e => e.event_type === 'page_view');
    const clubScans = gateScans.filter(s => s.club_id === clubId);

    const totalVisits = clubViews.length;

    // Day of week buckets (Mon -> Sun)
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const weeklyVisits = [0, 0, 0, 0, 0, 0, 0];

    // Add real views into corresponding days
    clubViews.forEach(v => {
      const dayIdx = new Date(v.created_at).getDay(); // 0 is Sun, 1 is Mon...
      const mappedIdx = dayIdx === 0 ? 6 : dayIdx - 1; // map to 0=Mon, ..., 6=Sun
      weeklyVisits[mappedIdx] = (weeklyVisits[mappedIdx] || 0) + 1;
    });

    // Gate Scans
    const gateScansCount = clubScans.length;

    // Match Centre peak viewers
    const liveMatch = matches.find(m => m.club_id === clubId && m.status === 'live');
    const matchViews = clubViews.filter(v => v.page_path?.includes('/match') || v.page_path?.includes('match-center')).length;
    const matchCenterFans = liveMatch ? matchViews : 0;

    // Device breakdown
    const mobileCount = clubViews.filter(v => (v.metadata as any)?.device === 'Mobile').length;
    const desktopCount = clubViews.filter(v => (v.metadata as any)?.device === 'Desktop').length;
    const tabletCount = clubViews.filter(v => (v.metadata as any)?.device === 'Tablet').length;
    const totalRecorded = clubViews.length || 1;
    const mobilePct = Math.round((mobileCount / totalRecorded) * 100);
    const desktopPct = Math.round((desktopCount / totalRecorded) * 100);
    const tabletPct = Math.round((tabletCount / totalRecorded) * 100);

    // Most visited pages: real counts by page, named as the dashboard names them (DASH-2: was fixed labels times 5)
    const thisClub = clubs.find(c => c.id === clubId);
    const slug = thisClub?.slug || '';
    const own = { slug, domain: thisClub?.custom_domain };
    const signups = clubRows.filter(e => e.event_type === 'signup');
    const sectionHits: Record<string, number> = {};
    for (const v of clubViews) {
      const name = pageName(v.page_path || '/', slug);
      sectionHits[name] = (sectionHits[name] || 0) + 1;
    }
    const topSections = Object.entries(sectionHits)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, count]) => ({
        name,
        count,
        views: `${Math.round((count / (totalVisits || 1)) * 1000) / 10}%`,
        color: 'var(--color-accent)',
      }));

    return {
      totalVisits,
      weeklyVisits,
      weeklyDays: days,
      matchCenterFans,
      gateScansCount,
      topSections,
      deviceBreakdown: [
        { name: 'Mobile Phones (Smartphones)', percentage: `${mobilePct}%`, color: '#10B981' },
        { name: 'Desktop & Laptops', percentage: `${desktopPct}%`, color: '#3B82F6' },
        { name: 'Tablets & Consoles', percentage: `${tabletPct}%`, color: '#F59E0B' },
      ],
      recentGateScans: clubScans.slice(0, 10),
      sources: summariseSources(clubViews, own),
      memberSources: countBySource(signups.filter(e => (e.metadata as { kind?: string } | undefined)?.kind === 'member'), own),
      ticketSources: countBySource(signups.filter(e => (e.metadata as { kind?: string } | undefined)?.kind === 'ticket'), own),
    };
  }, [analyticsEvents, gateScans, matches, clubs]);

  // 16b. Sponsor Placement Analytics: real impressions/clicks recorded as visitors see/click a
  // sponsor placement (see components/Footer.tsx), posted through the API route so country can be
  // resolved server-side from the CDN geo header rather than trusted from the client.
  const trackSponsorEvent = useCallback((
    clubId: string,
    sponsorId: string,
    eventType: SponsorAnalyticsEventType,
    opts?: { placement?: string; dwellMs?: number }
  ) => {
    if (typeof window === 'undefined' || !isUuid(clubId) || !isUuid(sponsorId)) return;
    // The club's own admins browsing the admin panel aren't sponsor audience (same rule as page views)
    if (window.location.pathname.includes('/admin')) return;
    // Nor is a sponsor checking their own page or invoice (SPE-11): that would pad their own results
    if (/\/sponsor\/(your-sponsorship|invoice)(\/|$)/.test(window.location.pathname)) return;

    // One impression per sponsor per placement per browser per 30 minutes; clicks are never deduped.
    if (eventType !== 'click') {
      try {
        const key = `itsfootball_sp_${eventType}_${sponsorId}_${opts?.placement || ''}`;
        const last = Number(sessionStorage.getItem(key) || 0);
        if (Date.now() - last < 30 * 60 * 1000) return;
        sessionStorage.setItem(key, String(Date.now()));
      } catch {
        // storage unavailable: count it anyway
      }
    }

    let device = 'Desktop';
    const ua = navigator.userAgent || '';
    if (/tablet|ipad/i.test(ua) || (window.innerWidth >= 768 && window.innerWidth <= 1024)) {
      device = 'Tablet';
    } else if (/mobile|iphone|android|phone/i.test(ua) || window.innerWidth < 768) {
      device = 'Mobile';
    }

    let visitor = '';
    try {
      visitor = localStorage.getItem('itsfootball_vid') || '';
      if (!visitor) {
        visitor = secureToken('v').slice(0, 24);
        localStorage.setItem('itsfootball_vid', visitor);
      }
    } catch {
      visitor = 'anon';
    }

    const payload = JSON.stringify({
      club_id: clubId,
      sponsor_id: sponsorId,
      event_type: eventType,
      placement: opts?.placement || null,
      device,
      visitor_hash: visitor,
      dwell_ms: opts?.dwellMs,
    });

    // A click is immediately followed by navigation to the sponsor's site, so use sendBeacon
    // (fire-and-forget, survives the page unload) instead of fetch where it's available.
    if (eventType === 'click' && navigator.sendBeacon) {
      navigator.sendBeacon('/api/sponsor-track', new Blob([payload], { type: 'application/json' }));
      return;
    }

    fetch('/api/sponsor-track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true })
      .catch(() => { /* best-effort */ });
  }, []);

  const loadSponsorAnalytics = useCallback(async (clubId: string, from?: Date) => {
    const client = getSupabaseClient();
    if (!client || !isUuid(clubId)) return;
    const ninetyDays = Date.now() - 90 * 24 * 3600 * 1000;
    const since = new Date(from && from.getTime() < ninetyDays ? from.getTime() : ninetyDays).toISOString();
    const { data, error } = await fetchPaged<SponsorAnalyticsEvent>(
      (from, to) => client
        .from('sponsor_analytics')
        .select('*')
        .eq('club_id', clubId)
        .gte('created_at', since)
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, to),
      10000
    );
    if (error) {
      console.warn('Could not load sponsor analytics:', error);
      return;
    }
    setSponsorAnalyticsEvents(prev => [
      ...data,
      ...prev.filter(e => e.club_id !== clubId),
    ]);
  }, []);

  const getSponsorAnalytics = useCallback((clubId: string, range?: { since?: Date; until?: Date }): SponsorAnalyticsSummary => {
    const sinceMs = range?.since?.getTime();
    const untilMs = range?.until?.getTime();
    const rows = sponsorAnalyticsEvents.filter(e => {
      if (e.club_id !== clubId) return false;
      if (sinceMs !== undefined || untilMs !== undefined) {
        const t = new Date(e.created_at).getTime();
        if (sinceMs !== undefined && t < sinceMs) return false;
        if (untilMs !== undefined && t > untilMs) return false;
      }
      return true;
    });
    const impressionsRows = rows.filter(r => r.event_type === 'impression');
    const viewableRows = rows.filter(r => r.event_type === 'viewable_impression');
    const clickRows = rows.filter(r => r.event_type === 'click');

    const impressions = impressionsRows.length;
    const viewableImpressions = viewableRows.length;
    const clicks = clickRows.length;
    const uniqueVisitors = new Set(impressionsRows.map(r => r.visitor_hash).filter(Boolean));
    const uniqueReach = uniqueVisitors.size;
    const ctr = impressions > 0 ? (clicks / impressions) * 100 : 0;
    const viewabilityRate = impressions > 0 ? (viewableImpressions / impressions) * 100 : 0;

    // Share of unique visitors who saw a sponsor placement more than once.
    const visitCounts = new Map<string, number>();
    impressionsRows.forEach(r => {
      if (!r.visitor_hash) return;
      visitCounts.set(r.visitor_hash, (visitCounts.get(r.visitor_hash) || 0) + 1);
    });
    const repeatVisitors = [...visitCounts.values()].filter(c => c > 1).length;
    const repeatExposureRate = uniqueReach > 0 ? (repeatVisitors / uniqueReach) * 100 : 0;

    // The range picked, one bar a day (a week for long ranges). With no start date, from the
    // earliest data loaded (or the last 30 days when there is none)
    const earliest = rows.reduce((min, r) => Math.min(min, new Date(r.created_at).getTime()), Date.now());
    const chartFrom = new Date(sinceMs ?? Math.min(earliest, Date.now() - 29 * 24 * 3600 * 1000));
    const byDay = chartBuckets(chartFrom, new Date(untilMs ?? Date.now())).map(b => {
      const inBar = (r: SponsorAnalyticsEvent) => {
        const t = new Date(r.created_at).getTime();
        return t >= b.start && t < b.end;
      };
      return { day: b.label, impressions: impressionsRows.filter(inBar).length, clicks: clickRows.filter(inBar).length };
    });

    // Per-sponsor breakdown
    const sponsorIds = new Set(rows.map(r => r.sponsor_id));
    const bySponsor: Record<string, SponsorPlacementStats> = {};
    sponsorIds.forEach(sponsorId => {
      const sImpr = impressionsRows.filter(r => r.sponsor_id === sponsorId);
      const sViewable = viewableRows.filter(r => r.sponsor_id === sponsorId);
      const sClicks = clickRows.filter(r => r.sponsor_id === sponsorId);
      const sUnique = new Set(sImpr.map(r => r.visitor_hash).filter(Boolean)).size;
      const dwellValues = sViewable.map(r => r.dwell_ms || 0).filter(v => v > 0);
      bySponsor[sponsorId] = {
        sponsorId,
        placements: [...new Set(sImpr.map(r => r.placement).filter((p): p is string => !!p))],
        impressions: sImpr.length,
        viewableImpressions: sViewable.length,
        clicks: sClicks.length,
        uniqueReach: sUnique,
        ctr: sImpr.length > 0 ? (sClicks.length / sImpr.length) * 100 : 0,
        viewabilityRate: sImpr.length > 0 ? (sViewable.length / sImpr.length) * 100 : 0,
        avgDwellMs: dwellValues.length > 0 ? dwellValues.reduce((a, b) => a + b, 0) / dwellValues.length : 0,
        topPlacement: summariseSponsorEvents(sImpr).byPlacement[0]?.label ?? null,
      };
    });

    // Country breakdown (server-resolved; 'Unknown' when the geo header wasn't available, e.g. local dev)
    const countryCounts = new Map<string, number>();
    impressionsRows.forEach(r => {
      const c = r.country || 'Unknown';
      countryCounts.set(c, (countryCounts.get(c) || 0) + 1);
    });
    const byCountry = [...countryCounts.entries()]
      .map(([country, count]) => ({ country, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    // Device breakdown across sponsor impressions
    const totalDeviceRows = impressionsRows.length || 1;
    const mobileCount = impressionsRows.filter(r => r.device === 'Mobile').length;
    const desktopCount = impressionsRows.filter(r => r.device === 'Desktop').length;
    const tabletCount = impressionsRows.filter(r => r.device === 'Tablet').length;

    return {
      hasAnyData: rows.length > 0,
      totals: { impressions, viewableImpressions, clicks, uniqueReach, ctr, viewabilityRate, repeatExposureRate },
      byDay,
      bySponsor,
      byPlacement: summariseSponsorEvents(rows).byPlacement,
      byCountry,
      byDevice: [
        { name: 'Mobile Phones (Smartphones)', percentage: `${Math.round((mobileCount / totalDeviceRows) * 100)}%`, color: '#10B981' },
        { name: 'Desktop & Laptops', percentage: `${Math.round((desktopCount / totalDeviceRows) * 100)}%`, color: '#3B82F6' },
        { name: 'Tablets & Consoles', percentage: `${Math.round((tabletCount / totalDeviceRows) * 100)}%`, color: '#F59E0B' },
      ],
    };
  }, [sponsorAnalyticsEvents]);

  // 17. Member Portal Workflow, Applications, Magic Links & Admin Messaging

  /** Emails the applicant about their application (see app/api/members/application-email). True when it went out or already had. */
  const sendApplicationEmail = useCallback(async (clubId: string, memberId: string, kind: 'applied' | 'approved' | 'rejected'): Promise<boolean> => {
    try {
      const token = kind === 'applied' ? null : await getAccessToken();
      const res = await fetch('/api/members/application-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ clubId, memberId, kind }),
      });
      const data = await res.json().catch(() => ({}));
      return res.ok && (data.sent || data.alreadySent);
    } catch {
      return false;
    }
  }, []);

  const applyForMembership = useCallback(async (clubId: string, input: MemberApplicationInput): Promise<{ success: boolean; member?: ClubMember; message: string; error?: string }> => {
    const guardianEmail = (input.guardian_email || '').toLowerCase().trim();
    // A child applied for by their parent or guardian needs no email of their own: the club emails
    // the guardian, and the guardian's sign-in shows every child under that email. A child given the
    // guardian's own address is stored without one, so brothers and sisters can all apply and the
    // parent's sign-in never becomes the child's.
    const ownEmail = input.email.toLowerCase().trim();
    const cleanEmail = guardianEmail && ownEmail === guardianEmail ? '' : ownEmail;
    const cleanName = sanitizeText(input.full_name.trim());

    if (!cleanName || (!cleanEmail && !guardianEmail)) {
      return { success: false, message: 'Please provide full name and valid email address.', error: 'Missing required fields' };
    }

    const existing = cleanEmail ? members.find(m => m.club_id === clubId && (m.email || '').toLowerCase() === cleanEmail) : undefined;
    if (existing) {
      if (existing.membership_status === 'pending') {
        return {
          success: false,
          member: existing,
          message: 'You already have an active application under committee review. Club administrators will process your membership shortly.',
          error: 'Application already pending'
        };
      } else if (existing.membership_status === 'approved') {
        return {
          success: false,
          member: existing,
          message: 'An active membership already exists for this email address. Please proceed to sign in with your email or magic link.',
          error: 'Member already approved'
        };
      }
    }

    if (!input.terms_accepted) {
      return { success: false, message: 'Please accept the club terms and privacy policy.', error: 'Terms not accepted' };
    }
    const role: ClubRole = input.role === 'supporter' ? 'supporter' : 'player';
    const now = new Date().toISOString();
    const newMemberId = newId();
    const pendingToken = secureToken('pass-pending');

    const newMem: ClubMember = {
      id: newMemberId,
      club_id: clubId,
      full_name: cleanName,
      email: cleanEmail,
      phone: input.phone ? sanitizeText(input.phone.trim()) : undefined,
      role,
      player_position: input.player_position,
      jersey_number: input.jersey_number,
      status: 'active',
      membership_status: 'pending',
      membership_tier: input.membership_tier || 'Supporter',
      membership_expires_at: membershipTermEnd(todayIso(), clubsRef.current.find(c => c.id === clubId)),
      qr_code_token: pendingToken,
      is_executive: false,
      applied_at: new Date().toISOString(),
      application_notes: input.application_notes ? sanitizeText(input.application_notes) : undefined,
      emergency_contact: input.emergency_contact ? sanitizeText(input.emergency_contact) : undefined,
      date_of_birth: input.date_of_birth || undefined,
      terms_accepted_at: now,
      guardian_consent_at: input.guardian_consent ? now : null,
      ...(input.requested_team_id && role === 'player' ? { requested_team_id: input.requested_team_id } : {}),
      ...(input.guardian_name ? { guardian_name: sanitizeText(input.guardian_name) } : {}),
      ...(guardianEmail ? { guardian_email: guardianEmail } : {}),
      ...(input.guardian_phone ? { guardian_phone: sanitizeText(input.guardian_phone) } : {}),
      ...(typeof input.photo_consent === 'boolean' ? { photo_consent: input.photo_consent } : {}),
      created_at: now,
    };

    // Saved right away rather than by the background sync, so the applicant hears the real outcome:
    // visitors can't read other members' emails, so only the database knows the email is taken.
    const client = getSupabaseClient();
    if (client) {
      let { error } = await client.from('club_members').insert(newMem);
      // Before migration 20261102 there are no guardian / photo consent columns: apply without them
      // (the guardian still goes in as the emergency contact)
      const { guardian_name: _gn, guardian_email: _ge, guardian_phone: _gp, photo_consent: _pc, ...withoutGuardian } = newMem;
      void _gn; void _ge; void _gp; void _pc;
      if (error?.code === 'PGRST204' && Object.keys(withoutGuardian).length < Object.keys(newMem).length) {
        // Without a guardian email column the club would have no way to reach a child with no email
        if (!cleanEmail) {
          return { success: false, message: 'Please add an email address for the player.', error: 'No guardian columns yet' };
        }
        ({ error } = await client.from('club_members').insert(withoutGuardian));
      }
      // Before migration 20261101 there is no requested team column, or the team was deleted
      // while the form was open: apply without it (the club places the player)
      if ((error?.code === 'PGRST204' || error?.code === '23503') && newMem.requested_team_id) {
        const { requested_team_id: _r, ...withoutTeam } = withoutGuardian;
        void _r;
        ({ error } = await client.from('club_members').insert(withoutTeam));
      }
      // Before migration 20261030 the consent columns don't exist yet: apply without them
      if (error?.code === 'PGRST204') {
        const { terms_accepted_at: _t, guardian_consent_at: _g, requested_team_id: _r, ...withoutConsent } = withoutGuardian;
        void _t; void _g; void _r;
        ({ error } = await client.from('club_members').insert(withoutConsent));
      }
      if (error) {
        const taken = error.code === '23505' && /email/i.test(error.message);
        return {
          success: false,
          message: taken
            ? 'This email already has an application or membership with this club. Sign in with it to see where it stands.'
            : 'Your application could not be sent. Please try again in a moment.',
          error: error.message,
        };
      }
      // Only a signed-in applicant (a parent adding a child) can read the row back. A visitor's row
      // stays out of the app's state: it would sit in this browser's storage with their contact
      // details, and the next load, not finding it on the server, would upload it again (409)
      const { data: { session } } = await client.auth.getSession();
      const keep = (row: ClubMember) => { if (session) applyServerRow('members', setMembers, row); };
      // A club can approve free supporter passes straight away (Finance -> Settings, migration
      // 20261120). The database decides: only an adult supporter on an active $0 plan qualifies.
      let autoApproved = false;
      if (role === 'supporter') {
        const { data } = await client.rpc('auto_approve_free_application', { p_club_id: clubId, p_member_id: newMem.id });
        autoApproved = data === true;
      }
      if (autoApproved) {
        const approved: ClubMember = {
          ...newMem,
          membership_status: 'approved',
          reviewed_at: new Date().toISOString(),
          reviewed_by: 'Automatic (free supporter plan)',
          membership_starts_at: todayIso(),
        };
        keep(approved);
        trackClubSignup(clubId, 'member');
        void fetch('/api/members/application-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clubId, memberId: newMem.id, kind: 'approved' }),
        }).catch(() => undefined);
        return {
          success: true,
          member: approved,
          message: 'You are in! Your free supporter pass is active. Sign in with your email to see it.',
        };
      }
      keep(newMem);
      trackClubSignup(clubId, 'member');
      // Not awaited: the application is in either way, the email is a courtesy
      void sendApplicationEmail(clubId, newMem.id, 'applied');
    } else {
      setMembers(prev => [...prev, newMem]);
    }

    return {
      success: true,
      member: newMem,
      message: 'Membership application submitted successfully! Your application is in the committee queue for approval.'
    };
  }, [members, applyServerRow, sendApplicationEmail]);

  /**
   * Writes an application decision to the database now (not via the background sync), so the email
   * that follows can rely on it. Without Supabase (local demo data) it just updates the screen.
   */
  const saveApplicationDecision = useCallback(async (updated: ClubMember): Promise<string | null> => {
    const client = getSupabaseClient();
    if (!client) {
      setMembers(prev => prev.map(m => (m.id === updated.id ? updated : m)));
      return null;
    }
    const { data, error } = await client.from('club_members')
      .update({
        membership_status: updated.membership_status,
        rejection_reason: updated.rejection_reason ?? null,
        reviewed_at: updated.reviewed_at,
        reviewed_by: updated.reviewed_by,
        qr_code_token: updated.qr_code_token,
        fee_waived_at: updated.fee_waived_at ?? null,
        fee_waived_by: updated.fee_waived_by ?? null,
        fee_waiver_reason: updated.fee_waiver_reason ?? null,
        ...(updated.requested_team_id ? { requested_team_id: updated.requested_team_id } : {}),
        // Only when approving sets a new term (never clears dates a payment set)
        ...(updated.membership_status === 'approved' && updated.membership_starts_at
          ? { membership_starts_at: updated.membership_starts_at, membership_expires_at: updated.membership_expires_at }
          : {}),
        updated_at: updated.updated_at,
      })
      .eq('id', updated.id)
      .select()
      .maybeSingle();
    if (error || !data) return error?.message || 'You are not allowed to review this application.';
    applyServerRow('members', setMembers, data);
    return null;
  }, [applyServerRow]);

  const refreshMemberRow = useCallback(async (memberId: string) => {
    const { data } = await (getSupabaseClient()?.from('club_members').select('*').eq('id', memberId).maybeSingle() ?? Promise.resolve({ data: null }));
    if (data) applyServerRow('members', setMembers, data);
  }, [applyServerRow]);

  const refreshEventScans = useCallback(async (eventId: string) => {
    const { data } = await (getSupabaseClient()?.from('gate_scans').select('*').eq('event_id', eventId) ?? Promise.resolve({ data: null }));
    if (!data) return;
    const kept = new Set(data.map(r => r.id));
    setGateScans(prev => prev.filter(s => {
      if (s.event_id !== eventId || kept.has(s.id)) return true;
      syncRef.current?.removeRemote('gateScans', s.id);
      return false;
    }));
    data.forEach(row => applyServerRow('gateScans', setGateScans, row));
  }, [applyServerRow]);

  const recordMembershipSignupPayment = useCallback(async (
    memberId: string,
    payment: { amountCents: number; method: 'cash' | 'bank_transfer' | 'other'; note?: string }
  ): Promise<{ success: boolean; autoApproved?: boolean; message: string }> => {
    const member = members.find(m => m.id === memberId);
    const client = getSupabaseClient();
    if (!member || !client) return { success: false, message: 'Member record not found.' };
    const { data: plan } = await client.from('membership_plans').select('id, name')
      .eq('club_id', member.club_id).eq('name', member.membership_tier).maybeSingle();
    const { data: settings } = await client.from('club_payment_settings').select('currency')
      .eq('club_id', member.club_id).maybeSingle();

    const { data: row, error } = await client.from('payments').insert({
      club_id: member.club_id,
      kind: 'membership_signup',
      category: 'membership',
      member_id: member.id,
      plan_id: plan?.id ?? null,
      description: `${plan?.name || member.membership_tier || 'Membership'} (${member.full_name})${payment.note?.trim() ? ` - ${payment.note.trim()}` : ''}`,
      amount_cents: payment.amountCents,
      currency: settings?.currency || 'AUD',
      method: payment.method,
      status: 'pending',
      payer_name: member.full_name,
      payer_email: member.email || null,
    }).select('id').single();
    if (error || !row) return { success: false, message: error?.message || 'Could not save the payment.' };

    // Fulfilment marks it paid and starts the membership term (and approves under auto-approve)
    const { error: fulfilError } = await client.rpc('fulfil_payment', { p_payment_id: row.id });
    if (fulfilError) return { success: false, message: `The payment was saved but not confirmed: ${fulfilError.message}. Finish it in Finance -> Income.` };

    const { data: fresh } = await client.from('club_members').select('*').eq('id', member.id).maybeSingle();
    if (fresh) applyServerRow('members', setMembers, fresh);
    const autoApproved = fresh?.membership_status === 'approved';
    return { success: true, autoApproved, message: autoApproved ? 'Payment recorded and application approved.' : 'Payment recorded.' };
  }, [members, applyServerRow]);

  const approveMemberApplication = useCallback(async (
    memberId: string,
    adminName: string = 'Club Committee',
    options?: { waiveFee?: boolean; waiverReason?: string; teamId?: string }
  ): Promise<{ success: boolean; member?: ClubMember; message: string; emailed?: boolean }> => {
    const member = members.find(m => m.id === memberId);
    if (!member) {
      return { success: false, message: 'Member record not found.' };
    }

    const club = clubsRef.current.find(c => c.id === member.club_id);
    const policy = club?.membership_payment_policy || 'require_payment';
    const client = getSupabaseClient();

    // Check if the applicant's chosen membership tier requires payment
    const { data: plan } = await (client?.from('membership_plans')
      .select('id, name, price_cents, duration_months')
      .eq('club_id', member.club_id)
      .eq('name', member.membership_tier)
      .maybeSingle() ?? Promise.resolve({ data: null }));

    const priceCents = plan?.price_cents ?? 0;
    const isPaidPlan = priceCents > 0;

    if (isPaidPlan && !member.fee_waived_at) {
      // Check if signup payment is confirmed
      const { data: paidRows } = await (client?.from('payments')
        .select('id, status')
        .eq('member_id', member.id)
        .eq('club_id', member.club_id)
        .eq('kind', 'membership_signup')
        .eq('status', 'paid')
        .limit(1) ?? Promise.resolve({ data: null }));

      const isPaid = Array.isArray(paidRows) && paidRows.length > 0;

      if (!isPaid) {
        if (options?.waiveFee) {
          if (!policyAllowsWaiver(policy)) {
            return {
              success: false,
              message: 'Fee waivers are disabled for this club. You can enable them under Finance -> Settings.',
            };
          }
        } else {
          return {
            success: false,
            message: `Payment required: ${member.full_name} has not paid the fee for ${member.membership_tier}. Unpaid applications cannot be approved under this club's policy.`,
          };
        }
      }
    }

    const activeToken = secureToken('pass');

    // A membership nobody has paid for yet starts the day it's approved (applying only pre-filled a
    // placeholder expiry). A paid sign-up already set its own dates when the payment came in.
    let term: Partial<Pick<ClubMember, 'membership_starts_at' | 'membership_expires_at'>> = {};
    if (!member.membership_starts_at) {
      const today = todayIso();
      term = {
        membership_starts_at: today,
        membership_expires_at: membershipTermEnd(today, club, plan?.duration_months || 12),
      };
    }

    const updatedMember: ClubMember = {
      ...member,
      ...term,
      membership_status: 'approved',
      rejection_reason: undefined,
      reviewed_at: new Date().toISOString(),
      reviewed_by: adminName,
      qr_code_token: activeToken,
      // The team the admin picked on the card (e.g. a junior team): the database puts them in it on approval
      ...(options?.teamId ? { requested_team_id: options.teamId } : {}),
      ...(options?.waiveFee ? {
        fee_waived_at: new Date().toISOString(),
        fee_waived_by: adminName,
        fee_waiver_reason: options.waiverReason?.trim() || 'Fee waived by committee',
      } : {}),
      updated_at: new Date().toISOString(),
    };

    const saveError = await saveApplicationDecision(updatedMember);
    if (saveError) return { success: false, message: `Could not approve ${member.full_name}: ${saveError}` };

    // Approving puts a player in a team (database trigger, 20261031/20261101): bring that row in
    void getSupabaseClient()?.from('club_team_members').select('*').eq('member_id', memberId)
      .then(({ data }) => (data || []).forEach(row => applyServerRow('clubTeamMembers', setClubTeamMembers, row)));

    // Stats start with the approved membership (a signed-out applicant can't save them)
    setPlayerStats(prev => prev.some(st => st.member_id === memberId) ? prev : [...prev, {
      id: stableId(`stat-${memberId}-${new Date().getFullYear()}`),
      club_id: member.club_id,
      member_id: memberId,
      season: seasonLabelFor(member.club_id),
      appearances: 0,
      minutes_played: 0,
      goals: 0,
      assists: 0,
      clean_sheets: 0,
      yellow_cards: 0,
      red_cards: 0,
      motm_awards: 0,
    }]);

    // Award welcome points
    awardClubScorePoints(memberId, 50, 'admin_award', 'Membership Application Approved & Welcome Pack');

    // Automated welcome message
    const welcomeMsg: MemberMessage = {
      id: newId(),
      club_id: member.club_id,
      member_id: member.id,
      sender_type: 'admin',
      sender_name: `${adminName} (Administration)`,
      subject: 'Official Membership Approved & Digital Pass Active',
      category: 'Committee',
      content: `Welcome ${member.full_name}! Your application for ${member.membership_tier} has been approved. Your member pass is ready in the app: show it at the gate or when you check in.`,
      is_read: false,
      created_at: new Date().toISOString(),
    };

    setMemberMessages(prev => [...prev, welcomeMsg]);

    const emailed = await sendApplicationEmail(member.club_id, memberId, 'approved');
    return {
      success: true,
      member: updatedMember,
      emailed,
      message: `Approved ${member.full_name}'s membership application!`
    };
  }, [members, awardClubScorePoints, seasonLabelFor, saveApplicationDecision, sendApplicationEmail, applyServerRow]);

  const rejectMemberApplication = useCallback(async (memberId: string, reason: string, adminName: string = 'Club Committee'): Promise<{ success: boolean; member?: ClubMember; message: string; emailed?: boolean }> => {
    const member = members.find(m => m.id === memberId);
    if (!member) {
      return { success: false, message: 'Member record not found.' };
    }

    const updatedMember: ClubMember = {
      ...member,
      membership_status: 'rejected',
      rejection_reason: sanitizeText(reason || 'Application not approved for current season.'),
      reviewed_at: new Date().toISOString(),
      reviewed_by: adminName,
      updated_at: new Date().toISOString(),
    };

    const saveError = await saveApplicationDecision(updatedMember);
    if (saveError) return { success: false, message: `Could not reject ${member.full_name}'s application: ${saveError}` };

    const emailed = await sendApplicationEmail(member.club_id, memberId, 'rejected');
    return {
      success: true,
      member: updatedMember,
      emailed,
      message: `Application for ${member.full_name} marked as rejected.`
    };
  }, [members, saveApplicationDecision, sendApplicationEmail]);

  const sendMemberMessage = useCallback((messageData: Omit<MemberMessage, 'id' | 'created_at' | 'is_read'>): MemberMessage => {
    const newMsg: MemberMessage = {
      ...messageData,
      id: newId(),
      subject: messageData.subject ? sanitizeText(messageData.subject) : 'Member Inquiry',
      content: sanitizeText(messageData.content),
      is_read: false,
      created_at: new Date().toISOString(),
    };

    setMemberMessages(prev => [...prev, newMsg]);
    return newMsg;
  }, []);

  const replyToMemberMessage = useCallback((originalMessageId: string, replyContent: string, adminName: string = 'Club Administrator'): { success: boolean; message?: MemberMessage } => {
    const original = memberMessages.find(m => m.id === originalMessageId);
    if (!original) {
      return { success: false };
    }

    const replyMsg: MemberMessage = {
      id: newId(),
      club_id: original.club_id,
      member_id: original.member_id,
      sender_type: 'admin',
      sender_name: adminName,
      subject: original.subject ? `Re: ${original.subject}` : 'Club Committee Response',
      category: original.category,
      content: sanitizeText(replyContent),
      is_read: false,
      created_at: new Date().toISOString(),
    };

    setMemberMessages(prev => [...prev.map(m => (m.id === originalMessageId ? { ...m, is_read: true } : m)), replyMsg]);

    return { success: true, message: replyMsg };
  }, [memberMessages]);

  // An admin opening a member's message has read it (the Inbox badge counts the unread ones)
  const markMemberMessageRead = useCallback((messageId: string) => {
    setMemberMessages(prev => prev.map(m => (m.id === messageId && !m.is_read ? { ...m, is_read: true } : m)));
  }, []);

  // Saved by the server (members can't edit message rows), then folded in as already synced
  const markClubMessagesRead = useCallback(async (clubId: string, memberId: string) => {
    const unread = memberMessages.filter(m => m.club_id === clubId && m.member_id === memberId && m.sender_type === 'admin' && !m.is_read);
    const client = getSupabaseClient();
    if (!unread.length || !client) return;
    const { error } = await client.rpc('mark_messages_read', { p_club_id: clubId, p_member_id: memberId });
    if (!error) unread.forEach(m => applyServerRow('memberMessages', setMemberMessages, { ...m, is_read: true }));
  }, [memberMessages, applyServerRow]);

  const getMemberMessages = useCallback((clubId: string, memberId: string): MemberMessage[] => {
    return memberMessages
      .filter(m => m.club_id === clubId && m.member_id === memberId)
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  }, [memberMessages]);

  const getClubMemberMessages = useCallback((clubId: string): MemberMessage[] => {
    return memberMessages
      .filter(m => m.club_id === clubId)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [memberMessages]);

  const getClubSeasonStats = useCallback((clubId: string, season?: string): ClubSeasonStatsSummary => {
    // Fixtures without a season count toward the active one
    const activeName = getActiveSeason(clubId)?.name || defaultSeasonLabel();
    // Teams that hide their scores publicly (junior grassroots rules) stay out of the record
    const clubMatches = matches.filter(m => m.club_id === clubId && m.status === 'completed' && countsTowardClubRecord(m) && !publicScoreHidden(m, clubTeams)
      && (!season || inSeason(m.season, season, activeName)));
    let wins = 0;
    let draws = 0;
    let losses = 0;
    let goalsFor = 0;
    let goalsAgainst = 0;
    let cleanSheets = 0;

    const form: ('W' | 'D' | 'L')[] = [];

    const sorted = [...clubMatches].sort((a, b) => new Date(a.match_date).getTime() - new Date(b.match_date).getTime());

    sorted.forEach(m => {
      const isHome = m.is_club_home;
      const clubScore = isHome ? m.home_score : m.away_score;
      const oppScore = isHome ? m.away_score : m.home_score;

      goalsFor += clubScore;
      goalsAgainst += oppScore;
      if (oppScore === 0) cleanSheets++;

      if (clubScore > oppScore) {
        wins++;
        form.push('W');
      } else if (clubScore === oppScore) {
        draws++;
        form.push('D');
      } else {
        losses++;
        form.push('L');
      }
    });

    const clubStats = playerStats.filter(s => s.club_id === clubId && (!season || s.season === season));
    const sortedStats = [...clubStats].sort((a, b) => b.goals - a.goals);
    const topPlayer = sortedStats[0];
    const topMember = topPlayer && topPlayer.goals > 0 ? members.find(m => m.id === topPlayer.member_id) : undefined;

    return {
      matchesPlayed: clubMatches.length,
      wins,
      draws,
      losses,
      goalsFor,
      goalsAgainst,
      goalDifference: goalsFor - goalsAgainst,
      winRate: clubMatches.length > 0 ? Math.round((wins / clubMatches.length) * 100) : 0,
      cleanSheets,
      form: form.slice(-5),
      topScorer: topMember ? { name: topMember.full_name, goals: topPlayer.goals } : undefined
    };
  }, [matches, playerStats, members, clubTeams, getActiveSeason]);

  // ==============================================================================
  // CLUB TEAMS (first team, reserves, academy, youth)
  // ==============================================================================
  const createClubTeam = useCallback((teamData: Omit<ClubTeam, 'id' | 'created_at' | 'updated_at'>) => {
    const now = new Date().toISOString();
    const newTeam: ClubTeam = { ...teamData, is_default: false, id: newId(), created_at: now, updated_at: now };
    setClubTeams(prev => [...prev, newTeam]);
    return newTeam;
  }, []);

  const updateClubTeam = useCallback((teamId: string, updates: Partial<ClubTeam>) => {
    // The main team is changed with setDefaultClubTeam only, so a club always has exactly one
    const rest = { ...updates };
    delete rest.is_default;
    setClubTeams(prev => prev.map(t => t.id === teamId ? { ...t, ...rest, updated_at: new Date().toISOString() } : t));
  }, []);

  const setDefaultClubTeam = useCallback((teamId: string) => {
    setClubTeams(prev => {
      const target = prev.find(t => t.id === teamId);
      if (!target) return prev;
      const now = new Date().toISOString();
      const isOldDefault = (t: ClubTeam) => t.club_id === target.club_id && t.is_default && t.id !== teamId;
      // Order matters: the database allows one main team per club, and the sync saves rows in
      // array order, so the old main team is unset before the new one is set
      return [
        ...prev.filter(t => t.id !== teamId && !isOldDefault(t)),
        ...prev.filter(isOldDefault).map(t => ({ ...t, is_default: false, updated_at: now })),
        { ...target, is_default: true, is_active: true, updated_at: now },
      ];
    });
  }, []);

  const deleteClubTeam = useCallback((teamId: string) => {
    const team = clubTeams.find(t => t.id === teamId);
    if (!team || team.is_default) return;
    const rosterIds = clubTeamMembers.filter(r => r.team_id === teamId).map(r => r.id);
    if (rosterIds.length) queueDelete('clubTeamMembers', rosterIds);
    queueDelete('clubTeams', [teamId]);
    setClubTeamMembers(prev => prev.filter(r => r.team_id !== teamId));
    setClubTeams(prev => prev.filter(t => t.id !== teamId));
    // The database clears team_id on the team's rows (ON DELETE SET NULL); mirror it locally
    setMatches(prev => prev.map(m => m.team_id === teamId ? { ...m, team_id: undefined } : m));
  }, [clubTeams, clubTeamMembers, queueDelete]);

  const setClubTeamRoster = useCallback((teamId: string, role: ClubTeamMember['team_role'], memberIds: string[]) => {
    const team = clubTeams.find(t => t.id === teamId);
    if (!team) return;
    const wanted = new Set(memberIds);
    const current = clubTeamMembers.filter(r => r.team_id === teamId && r.team_role === role);
    const removed = current.filter(r => !wanted.has(r.member_id)).map(r => r.id);
    const have = new Set(current.map(r => r.member_id));
    const now = new Date().toISOString();
    const added: ClubTeamMember[] = memberIds.filter(id => !have.has(id)).map(memberId => ({
      id: newId(),
      club_id: team.club_id,
      team_id: teamId,
      member_id: memberId,
      team_role: role,
      jersey_number: role === 'player' ? members.find(m => m.id === memberId)?.jersey_number : undefined,
      is_active: true,
      created_at: now,
    }));
    if (removed.length) queueDelete('clubTeamMembers', removed);
    const removedSet = new Set(removed);
    setClubTeamMembers(prev => [...prev.filter(r => !removedSet.has(r.id)), ...added]);
  }, [clubTeams, clubTeamMembers, members, queueDelete]);

  // ==============================================================================
  // TOURNAMENTS & INTERNAL TEAMS ENGINE (Challonge for Football)
  // ==============================================================================

  const createInternalTeam = useCallback((teamData: Omit<InternalTeam, 'id' | 'created_at' | 'updated_at'>) => {
    const newTeam: InternalTeam = {
      ...teamData,
      id: newId(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    setInternalTeams(prev => [newTeam, ...prev]);
    return newTeam;
  }, []);

  const updateInternalTeam = useCallback((teamId: string, updates: Partial<InternalTeam>) => {
    setInternalTeams(prev => prev.map(t => t.id === teamId ? { ...t, ...updates, updated_at: new Date().toISOString() } : t));

    // Carry name / code / crest / colour into every tournament the team is enrolled in
    const team = internalTeams.find(t => t.id === teamId);
    if (!team) return;
    const next = { ...team, ...updates };
    const entries = tournamentParticipants.filter(p => p.internal_team_id === teamId);
    if (entries.length === 0) return;
    const logo = next.logo_url || DEFAULT_CREST;
    setTournamentParticipants(prev => prev.map(p => p.internal_team_id === teamId
      ? { ...p, name: next.name, short_name: next.short_name, logo_url: logo, color: next.color || p.color }
      : p));
    const renamed = new Map(entries.map(p => [p.tournament_id, p.name]));
    setMatches(prev => prev.map(m => {
      const oldName = m.tournament_id ? renamed.get(m.tournament_id) : undefined;
      if (!oldName) return m;
      const home = m.home_team_name === oldName;
      const away = m.away_team_name === oldName;
      if (!home && !away) return m;
      return {
        ...m,
        ...(home ? { home_team_name: next.name, home_team_logo: logo } : {}),
        ...(away ? { away_team_name: next.name, away_team_logo: logo } : {}),
      };
    }));
  }, [internalTeams, tournamentParticipants]);

  const deleteInternalTeam = useCallback((teamId: string) => {
    queueDelete('internalTeams', [teamId]);
    setInternalTeams(prev => prev.filter(t => t.id !== teamId));
  }, [queueDelete]);

  /** Replaces a tournament's fixtures (and participant seeds / groups) with a freshly built tiesheet */
  const applyTiesheet = useCallback((
    tournament: Tournament,
    participants: TournamentParticipant[],
    options?: DrawOptions
  ) => {
    // noDraw: only the teams are saved; the host makes the draw later (Make the draw)
    const res = options?.noDraw
      ? { participants, matches: [] as Match[], tournamentUpdates: {} }
      : options?.prebuilt ?? buildTiesheet(tournament, shuffleUnseeded(participants), options);
    const keptParticipants = new Set(res.participants.map(p => p.id));
    const keptMatches = new Set(res.matches.map(m => m.id));
    setTournamentParticipants(prev => {
      queueDelete('tournamentParticipants', prev.filter(p => p.tournament_id === tournament.id && !keptParticipants.has(p.id)).map(p => p.id));
      return [...prev.filter(p => p.tournament_id !== tournament.id), ...res.participants];
    });
    setMatches(prev => {
      queueDelete('matches', prev.filter(m => m.tournament_id === tournament.id && !keptMatches.has(m.id)).map(m => m.id));
      return [...prev.filter(m => m.tournament_id !== tournament.id), ...res.matches];
    });
    // A new draw reuses the game ids, so the old games' goals and cards would carry over to the new ones
    if (res.matches.length > 0) {
      setMatchEvents(prev => {
        queueDelete('matchEvents', prev.filter(e => keptMatches.has(e.match_id)).map(e => e.id));
        return prev.filter(e => !keptMatches.has(e.match_id));
      });
    }
    setTournaments(prev => prev.map(t => t.id === tournament.id ? {
      ...t,
      ...res.tournamentUpdates,
      // A fresh draw has nothing played: it shows as Draft until a game kicks off or gets a result
      status: res.matches.length > 0 ? 'draft' : t.status,
      // A new draw starts the groups again, so the knockout stage waits for the host's tap again
      ...(res.matches.length > 0 && t.knockout_started_at ? { knockout_started_at: null } : {}),
      updated_at: new Date().toISOString(),
    } : t));
    return res.matches;
  }, [queueDelete]);

  const createTournament = useCallback((
    tournamentData: Omit<Tournament, 'id' | 'created_at' | 'updated_at'>,
    participantInputs: Omit<TournamentParticipant, 'id' | 'tournament_id'>[] = [],
    options?: DrawOptions
  ) => {
    const tournId = newId();
    const newTournament: Tournament = {
      ...tournamentData,
      id: tournId,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    setTournaments(prev => [newTournament, ...prev]);
    // Built from the new objects directly: state isn't updated until the next render
    applyTiesheet(newTournament, participantInputs.map(p => ({ ...p, id: newId(), tournament_id: tournId })), options);
    return newTournament;
  }, [applyTiesheet]);

  const updateTournament = useCallback((tournamentId: string, updates: Partial<Tournament>) => {
    setTournaments(prev => prev.map(t => t.id === tournamentId ? { ...t, ...updates, updated_at: new Date().toISOString() } : t));
  }, []);

  const saveTournament = useCallback((
    tournamentId: string,
    updates: Partial<Tournament>,
    participantInputs?: (Omit<TournamentParticipant, 'id' | 'tournament_id'> & { id?: string })[]
  ) => {
    const current = tournaments.find(t => t.id === tournamentId);
    if (!current) return;
    const merged = { ...current, ...updates };
    updateTournament(tournamentId, updates);

    // Teams or structure changed: rebuild the tiesheet
    if (participantInputs) {
      // A team that stays keeps its id, so its entry link, squad and crest stay with it. No draw
      // yet: still none (the host makes it when the teams are in).
      const drawn = matches.some(m => m.tournament_id === tournamentId);
      applyTiesheet(merged, participantInputs.map(p => ({ ...p, id: p.id || newId(), tournament_id: tournamentId })), drawn ? undefined : { noDraw: true });
      return;
    }

    // Otherwise keep results; carry the new name / season / venue / dates onto unplayed fixtures
    const datesChanged = merged.start_date !== current.start_date || merged.end_date !== current.end_date
      || merged.match_minutes !== current.match_minutes || merged.pitches !== current.pitches || merged.day_end_time !== current.day_end_time
      || merged.ko_match_minutes !== current.ko_match_minutes || merged.ko_break_minutes !== current.ko_break_minutes;
    // New game lengths go onto the games not played yet (a game already on keeps its clock)
    const lengthChanged = merged.half_minutes !== current.half_minutes || merged.ko_half_minutes !== current.ko_half_minutes
      || merged.final_half_minutes !== current.final_half_minutes;
    const fresh = datesChanged
      ? new Map(buildTiesheet(merged, tournamentParticipants.filter(p => p.tournament_id === tournamentId)).matches.map(m => [m.id, m]))
      : null;
    setMatches(prev => prev.map(m => {
      if (m.tournament_id !== tournamentId) return m;
      const next = { ...m, competition: merged.name, season: merged.season };
      if (m.status === 'upcoming') {
        if (merged.venue && m.venue === current.venue) next.venue = merged.venue;
        const f = fresh?.get(m.id);
        if (f) Object.assign(next, { match_date: f.match_date, match_time: f.match_time, ...(merged.match_minutes ? { pitch_label: f.pitch_label } : {}) });
        if (lengthChanged) next.half_minutes = tournamentHalfMinutes(merged, m.tournament_stage);
      }
      return next;
    }));
  }, [tournaments, tournamentParticipants, matches, updateTournament, applyTiesheet]);

  const deleteTournament = useCallback((tournamentId: string) => {
    // Its age groups go with it (the database deletes them too: parent_id ON DELETE CASCADE)
    const ids = [tournamentId, ...tournaments.filter(t => t.parent_id === tournamentId).map(t => t.id)];
    queueDelete('tournaments', ids);
    setTournaments(prev => prev.filter(t => !ids.includes(t.id)));
    setTournamentParticipants(prev => prev.filter(p => !ids.includes(p.tournament_id)));
    setMatches(prev => prev.filter(m => !m.tournament_id || !ids.includes(m.tournament_id)));
  }, [queueDelete, tournaments]);

  const addTournamentParticipant = useCallback((participantData: Omit<TournamentParticipant, 'id'>) => {
    const newParticipant: TournamentParticipant = {
      ...participantData,
      id: newId(),
    };
    setTournamentParticipants(prev => [...prev, newParticipant]);
    return newParticipant;
  }, []);

  const updateTournamentParticipant = useCallback((participantId: string, updates: Partial<TournamentParticipant>) => {
    const current = tournamentParticipants.find(p => p.id === participantId);
    if (!current) return;
    const next = { ...current, ...updates };
    setTournamentParticipants(prev => prev.map(p => p.id === participantId ? next : p));
    if (next.name === current.name && next.logo_url === current.logo_url) return;
    // Fixtures hold the team's name and crest themselves (standings and the bracket match by name)
    setMatches(prev => prev.map(m => {
      if (m.tournament_id !== current.tournament_id) return m;
      const home = m.home_team_name === current.name;
      const away = m.away_team_name === current.name;
      if (!home && !away) return m;
      return {
        ...m,
        ...(home ? { home_team_name: next.name, home_team_logo: next.logo_url } : {}),
        ...(away ? { away_team_name: next.name, away_team_logo: next.logo_url } : {}),
      };
    }));
  }, [tournamentParticipants]);

  const deleteTournamentParticipant = useCallback((participantId: string) => {
    queueDelete('tournamentParticipants', [participantId]);
    setTournamentParticipants(prev => prev.filter(p => p.id !== participantId));
  }, [queueDelete]);

  const generateTournamentTiesheet = useCallback((tournamentId: string, options?: { shuffle?: boolean; keepGroups?: boolean; prebuilt?: ReturnType<typeof buildTiesheet> }) => {
    const tournament = tournaments.find(t => t.id === tournamentId);
    if (!tournament) return [];
    return applyTiesheet(tournament, tournamentParticipants.filter(p => p.tournament_id === tournamentId), options);
  }, [tournaments, tournamentParticipants, applyTiesheet]);

  const updateTournamentMatchScore = useCallback((
    matchId: string,
    homeScore: number,
    awayScore: number,
    homePens?: number,
    awayPens?: number,
    status: TournamentScoreStatus = 'completed',
    /** A knockout game saved with only who went through (no score) */
    winner?: 'home' | 'away'
  ) => {
    const noResult = status === 'no_result';
    const winnerOnly = status === 'completed' && !!winner;
    const played = status !== 'upcoming' && !noResult;
    // Safety net behind the screens' own lock: a knockout game can't start before the games that feed it
    const locked = matches.find(m => m.id === matchId);
    if (played && locked && knockoutLockReason(locked, tournaments.find(t => t.id === locked.tournament_id), matches, false)) return;
    // A score saved mid-game keeps the half it's in (a quick goal in the first half used to jump to the
    // second), and a half-time score stays at half-time
    const inPlay = locked && ['first_half', 'halftime', 'second_half', 'extra_time', 'penalties'].includes(locked.period) ? locked.period : 'first_half';
    const updates: Partial<Match> = noResult ? {
      home_score: 0, away_score: 0, home_penalty_score: undefined, away_penalty_score: undefined, winner_side: undefined,
      status: 'cancelled', period: 'pre_match',
    } : {
      home_score: played && !winnerOnly ? homeScore : 0,
      away_score: played && !winnerOnly ? awayScore : 0,
      home_penalty_score: played && !winnerOnly ? homePens : undefined,
      away_penalty_score: played && !winnerOnly ? awayPens : undefined,
      // Worked out again from the score below (resolveTournament); kept only for a winner-only game
      winner_side: winnerOnly ? winner : undefined,
      status: status === 'live' && locked?.status === 'halftime' ? 'halftime' : status === 'second_half' ? 'live' : status,
      period: status === 'completed' ? (homePens !== undefined && !winnerOnly ? 'penalties' : 'full_time') : status === 'halftime' || status === 'second_half' ? status : played ? inPlay : 'pre_match',
      // Called from the score popup: half time stops the clock at the half, the second half restarts it
      ...(status === 'halftime' ? { current_minute: halfMinutes(locked) } : {}),
      ...(status === 'second_half' ? { current_minute: periodStartMinute(locked, 'second_half'), period_started_at: new Date().toISOString() } : {}),
    };

    setMatches(prevMatches => {
      const target = prevMatches.find(m => m.id === matchId);
      if (!target) return prevMatches;
      const next = prevMatches.map(m => m.id === matchId ? { ...m, ...updates } : m);
      const tourney = tournaments.find(t => t.id === target.tournament_id);
      if (!tourney) return next;
      return resolveTournament(next, tourney, tournamentParticipants.filter(p => p.tournament_id === tourney.id), matchEvents);
    });

    // Finished once every fixture has a result; back to ongoing if one is reopened
    const target = matches.find(m => m.id === matchId);
    const tourney = tournaments.find(t => t.id === target?.tournament_id);
    if (tourney) {
      const own = matches.filter(m => m.tournament_id === tourney.id).map(m => (m.id === matchId ? { ...m, ...updates } : m));
      const nextStatus = own.every(isSettled) ? 'completed' : 'ongoing';
      if (tourney.status !== nextStatus) updateTournament(tourney.id, { status: nextStatus });
    }

    broadcastLiveMatchdayEvent({
      type: 'MATCH_UPDATED',
      matchId,
      updates,
      timestamp: Date.now(),
    });
  }, [matches, tournaments, tournamentParticipants, updateTournament, matchEvents]);

  /**
   * Brings a club's tournaments up to date with the current engine, keeping results:
   * builds fixtures for tournaments that never got any (old setup bug), upgrades old
   * 3rd place sources and re-derives every bracket slot from the recorded results.
   * Idempotent. Only runs once data has loaded, so it never works on a half-loaded state.
   */
  const repairTournaments = useCallback((clubId: string) => {
    if (!isHydrated || !['off', 'idle', 'saving', 'readonly'].includes(syncStatus.phase)) return;
    const fixes = new Map<string, Match>();
    for (const t of tournaments.filter(x => x.club_id === clubId)) {
      const parts = tournamentParticipants.filter(p => p.tournament_id === t.id);
      const own = matches.filter(m => m.tournament_id === t.id);
      if (own.length === 0) {
        // A draft with no fixtures is waiting for its draw on purpose (draw later)
        if (parts.length >= 2 && t.status !== 'draft') applyTiesheet(t, parts);
        continue;
      }
      const repaired = resolveTournament(upgradeLegacyMatches(own), t, parts, matchEvents);
      repaired.forEach((m, i) => {
        if (JSON.stringify(m) !== JSON.stringify(own[i])) fixes.set(m.id, m);
      });
    }
    if (fixes.size > 0) setMatches(prev => prev.map(m => fixes.get(m.id) || m));
  }, [isHydrated, syncStatus.phase, tournaments, tournamentParticipants, matches, applyTiesheet, matchEvents]);

  const progressKnockoutStage = useCallback((tournamentId: string) => {
    const tourney = tournaments.find(t => t.id === tournamentId);
    if (!tourney) return;
    setMatches(prev => resolveTournament(prev, tourney, tournamentParticipants.filter(p => p.tournament_id === tournamentId), matchEvents));
  }, [tournaments, tournamentParticipants, matchEvents]);

  const getTournamentStandings = useCallback((tournamentId: string, group?: string, includeLive = true) => {
    const tourney = tournaments.find(t => t.id === tournamentId);
    const tourneyMatches = matches.filter(m => m.tournament_id === tournamentId);
    const participants = tournamentParticipants.filter(p => p.tournament_id === tournamentId);
    return computeStandings(tourneyMatches, participants.map(withCrest), {
      group,
      pointsWin: tourney?.points_win ?? 3,
      pointsDraw: tourney?.points_draw ?? 1,
      pointsLoss: tourney?.points_loss ?? 0,
      tieBreakers: tourney?.tie_breakers,
      cardPoints: cardPointsByTeam(tourneyMatches, matchEvents),
      lotSeed: tournamentId,
      includeLive,
    });
  }, [tournaments, matches, tournamentParticipants, matchEvents]);

  // What the screens get: a team without an uploaded crest shows its short name. The state itself (which
  // syncs to the database) keeps what was saved, so a new name, colour or crest shows straight away.
  const shownClubs = useMemo(() => clubs.map(withCrest), [clubs]);
  const shownInternalTeams = useMemo(() => internalTeams.map(withCrest), [internalTeams]);
  const shownParticipants = useMemo(() => tournamentParticipants.map(withCrest), [tournamentParticipants]);
  const shownMatches = useMemo(() => {
    const clubOf = new Map(clubs.map(c => [c.id, c]));
    const teamsOf = new Map<string, CrestOwner[]>();
    const add = (key: string, t: CrestOwner) => { const list = teamsOf.get(key); if (list) list.push(t); else teamsOf.set(key, [t]); };
    tournamentParticipants.forEach(p => add(p.tournament_id, p));
    internalTeams.forEach(t => add(t.club_id, t));
    return matches.map(m => withMatchCrests(m, teamsOf.get(m.tournament_id || (m.match_type === 'internal' ? m.club_id : '')) || [], clubOf.get(m.club_id)));
  }, [matches, clubs, tournamentParticipants, internalTeams]);

  const getTournamentMatches = useCallback((tournamentId: string) => {
    return shownMatches.filter(m => m.tournament_id === tournamentId);
  }, [shownMatches]);

  return (
    <ClubContext.Provider
      value={{
        clubs: shownClubs,
        isHydrated,
        // Not loaded for this page's club yet: say so, so a page shows its loading state, not "not found"
        syncStatus: isSupabaseConfigured && scopeKey !== loadScope ? { phase: 'loading' } : syncStatus,
        retrySync,
        liveFeed,
        reloadFromServer,
        saveNow,
        waitForClubSaved,
        activeClub: activeClub && withCrest(activeClub),
        members,
        playerStats,
        matches: shownMatches,
        matchEvents,
        events,
        sponsors,
        news,
        gallery,
        seasons,
        clubScoreProfiles,
        activityLogs,
        clubScoreRules,
        availabilities,
        draftLineups,
        analyticsEvents,
        gateScans,
        inquiries,
        updateInquiryStatus,
        updateInquiry,
        applyInquiryRow,
        applyMatchRow,
        loadClubAnalytics,
        resolveAvailabilityToken,
        respondToAvailabilityToken,
        ensureAvailability,
        selectClubBySlug,
        createClub,
        updateClubBranding,
        addSeason,
        updateSeason,
        deleteSeason,
        setCurrentSeason,
        getActiveSeason,
        addMatch,
        deleteMatch,
        updateMatch,
        addMatchEvent,
        deleteMatchEvent,
        addEvent,
        updateEvent,
        deleteEvent,
        addMember,
        bulkAddMembers,
        updateMember,
        deleteMember,
        appointExecutive,
        updatePlayerStats,
        awardClubScorePoints,
        updateClubScoreRules,
        getMemberClubScore,
        getMemberActivityLogs,
        addSponsor,
        updateSponsor,
        deleteSponsor,
        addNewsArticle,
        updateNewsArticle,
        deleteNewsArticle,
        addMediaItem,
        updateMediaItems,
        deleteMediaItems,
        verifyMemberPass,
        verifyMemberPassPublic,
        publicMatchCheckin,
        publicEventCheckin,
        submitInquiry,
        setPlayerAvailability,
        getMatchAvailabilities,
        getAvailabilityByToken,
        saveDraftLineup,
        getDraftLineup,
        publishDraftLineup,
        auditAndBakeMatchStats,
        loadMatchStatLines,
        fixMatchStats,
        trackPageView,
        recordGateScan,
        getClubAnalytics,
        sponsorAnalyticsEvents,
        trackSponsorEvent,
        loadSponsorAnalytics,
        getSponsorAnalytics,
        memberMessages,
        applyForMembership,
        approveMemberApplication,
        rejectMemberApplication,
        recordMembershipSignupPayment,
        refreshMemberRow,
        refreshEventScans,
        sendMemberMessage,
        replyToMemberMessage,
        markMemberMessageRead,
        markClubMessagesRead,
        getMemberMessages,
        getClubMemberMessages,
        getClubSeasonStats,
        clubTeams,
        clubTeamMembers,
        createClubTeam,
        updateClubTeam,
        setDefaultClubTeam,
        deleteClubTeam,
        setClubTeamRoster,
        // Tournaments & Internal Teams
        internalTeams: shownInternalTeams,
        tournaments,
        tournamentParticipants: shownParticipants,
        createInternalTeam,
        updateInternalTeam,
        deleteInternalTeam,
        createTournament,
        updateTournament,
        saveTournament,
        deleteTournament,
        addTournamentParticipant,
        deleteTournamentParticipant,
        updateTournamentParticipant,
        generateTournamentTiesheet,
        updateTournamentMatchScore,
        progressKnockoutStage,
        repairTournaments,
        getTournamentStandings,
        getTournamentMatches,
      }}
    >
      {children}
    </ClubContext.Provider>
  );
}

export function useClub() {
  const context = useContext(ClubContext);
  if (!context) {
    throw new Error('useClub must be used within a ClubProvider');
  }
  return context;
}
