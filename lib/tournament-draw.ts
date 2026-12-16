// Pure helpers for the tournament admin: the "Make the draw" checks, who can be named as a goal
// scorer, and what "Run it again" copies. Kept apart from the screens so they can be checked.
import type { Tournament, TournamentEntry, TournamentParticipant, TournamentSquadPlayer } from '@/lib/supabase/types';
import { juniorPublicName } from '@/lib/teams';
import { parseTournamentDate, toDateTimeLocal } from '@/lib/tournament-engine';

export interface DrawCheck {
  tone: 'warn' | 'ok';
  text: string;
  /** Team names the line is about */
  names?: string[];
  /** Which fix the line offers: the Teams tab */
  fix?: 'teams';
}

/**
 * What isn't ready before the draw: entries still open, guest clubs that haven't sent their entry or
 * paid, teams with no players. Only guest clubs with an entry row count (a club typed in with no entry
 * link isn't waiting on anything). Never blocks the draw.
 */
export function drawChecks({ tournament, participants, entries, squads, bills, now = Date.now(), loaded = true }: {
  tournament: Pick<Tournament, 'entry_deadline' | 'entry_fee_cents'>;
  participants: Pick<TournamentParticipant, 'id' | 'name' | 'team_type'>[];
  entries: Pick<TournamentEntry, 'participant_id' | 'status' | 'payment_id'>[];
  squads: Pick<TournamentSquadPlayer, 'participant_id'>[];
  bills: Record<string, { status: string }>;
  now?: number;
  /** Entries read from the database; false = nothing known, no lines about entries */
  loaded?: boolean;
}): DrawCheck[] {
  const out: DrawCheck[] = [];
  const deadline = tournament.entry_deadline ? Date.parse(tournament.entry_deadline) : NaN;
  if (deadline > now) {
    const when = new Date(deadline).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });
    out.push({ tone: 'warn', text: `Entries are open until ${when}. A late team can still join a group with no results.` });
  }
  if (!loaded) return out;
  const guests = participants.filter(p => p.team_type !== 'internal');
  const entryOf = (id: string) => entries.find(e => e.participant_id === id);
  const notSent = guests.filter(p => { const e = entryOf(p.id); return e && e.status !== 'submitted'; }).map(p => p.name);
  if (notSent.length) out.push({ tone: 'warn', text: `${notSent.length} club${notSent.length === 1 ? ' hasn\'t' : 's haven\'t'} sent ${notSent.length === 1 ? 'its' : 'their'} entry`, names: notSent, fix: 'teams' });
  const unpaid = guests.filter(p => { const id = entryOf(p.id)?.payment_id; return id && bills[id]?.status !== 'paid'; }).map(p => p.name);
  if (unpaid.length) {
    const fee = tournament.entry_fee_cents ? ` the $${(tournament.entry_fee_cents / 100).toFixed(tournament.entry_fee_cents % 100 ? 2 : 0)} entry fee` : ' the entry fee';
    out.push({ tone: 'warn', text: `${unpaid.length} club${unpaid.length === 1 ? ' hasn\'t' : 's haven\'t'} paid${fee}`, names: unpaid });
  }
  const empty = guests.filter(p => entryOf(p.id) && !squads.some(s => s.participant_id === p.id)).map(p => p.name);
  if (empty.length) out.push({ tone: 'warn', text: `${empty.length === 1 ? 'A team has' : `${empty.length} teams have`} no players yet`, names: empty });
  if (!out.length && guests.some(p => entryOf(p.id))) out.push({ tone: 'ok', text: 'Every club has sent its entry and paid, and every team has players.' });
  return out;
}

export interface PoolPlayer { name: string; number: number | null }

/**
 * Players who can be named as a goal scorer, by team name: a guest club's entered players, or for the
 * host's own team its roster (no roster set: nobody, rather than the whole club). Junior names are
 * shortened ("Ruby S."), as they show on the public timeline.
 */
export function scorerPool({ participants, squads, rosters, members, junior }: {
  participants: Pick<TournamentParticipant, 'id' | 'name' | 'team_type' | 'internal_team_id'>[];
  squads: Pick<TournamentSquadPlayer, 'participant_id' | 'name' | 'shirt_number' | 'is_junior' | 'sort_order'>[];
  rosters: { id: string; player_ids: string[] }[];
  members: { id: string; full_name: string; jersey_number?: number | null; membership_status?: string | null }[];
  junior: boolean;
}): Record<string, PoolPlayer[]> {
  const out: Record<string, PoolPlayer[]> = {};
  const byNumber = (a: PoolPlayer, b: PoolPlayer) => (a.number ?? 999) - (b.number ?? 999) || a.name.localeCompare(b.name);
  for (const p of participants) {
    let list: PoolPlayer[];
    if (p.team_type === 'internal') {
      const roster = new Set(rosters.find(r => r.id === p.internal_team_id)?.player_ids || []);
      list = members
        .filter(m => roster.has(m.id) && m.full_name && m.membership_status !== 'rejected' && m.membership_status !== 'pending')
        .map(m => ({ name: junior ? juniorPublicName(m.full_name) : m.full_name, number: m.jersey_number ?? null }));
    } else {
      list = squads
        .filter(s => s.participant_id === p.id && s.name.trim())
        .map(s => ({ name: junior || s.is_junior ? juniorPublicName(s.name) : s.name.trim(), number: s.shirt_number ?? null }));
    }
    out[p.name] = list.sort(byNumber);
  }
  return out;
}

/** The new tournament's settings for "Run it again": the format, lengths and rules, and on request the prizes and fee */
export function runAgainFields(t: Tournament, { name, start, prizes }: { name: string; start: string; prizes: boolean }): Omit<Tournament, 'id' | 'created_at' | 'updated_at'> {
  // start is the form's local "YYYY-MM-DDTHH:mm"; the end keeps the old event's length
  const oldStart = parseTournamentDate(t.start_date)?.getTime() ?? NaN, oldEnd = parseTournamentDate(t.end_date)?.getTime() ?? NaN;
  const newStart = new Date(start).getTime();
  const end = !isNaN(oldEnd) && !isNaN(oldStart) && !isNaN(newStart) ? new Date(newStart + (oldEnd - oldStart)).toISOString() : undefined;
  const year = start.slice(0, 4);
  return {
    club_id: t.club_id,
    name,
    slug: '',
    season: /^\d{4}$/.test(t.season) && /^\d{4}$/.test(year) ? year : t.season,
    format: t.format,
    status: 'draft',
    points_win: t.points_win,
    points_draw: t.points_draw,
    points_loss: t.points_loss,
    group_count: t.group_count,
    teams_advancing_per_group: t.teams_advancing_per_group,
    has_third_place_match: t.has_third_place_match,
    start_date: isNaN(newStart) ? start : new Date(newStart).toISOString(),
    end_date: end,
    venue: t.venue,
    description: t.description,
    age_group: t.age_group,
    is_junior: t.is_junior,
    match_minutes: t.match_minutes,
    pitches: t.pitches,
    day_end_time: t.day_end_time,
    max_squad: t.max_squad,
    tie_breakers: t.tie_breakers,
    half_minutes: t.half_minutes,
    ko_half_minutes: t.ko_half_minutes,
    final_half_minutes: t.final_half_minutes,
    ko_match_minutes: t.ko_match_minutes,
    ko_break_minutes: t.ko_break_minutes,
    organiser_name: t.organiser_name,
    organiser_phone: t.organiser_phone,
    organiser_email: t.organiser_email,
    ...(prizes ? { prizes: t.prizes && t.prizes.map(({ label, prize }) => ({ label, prize })), entry_fee_cents: t.entry_fee_cents, team_info: t.team_info } : {}),
  };
}

/** "Fewa Cup 2026" -> "Fewa Cup 2027"; no year in the name: the name as it is */
export function nextYearName(name: string): string {
  return name.replace(/\b(20\d{2})\b(?!.*\b20\d{2}\b)/, y => String(Number(y) + 1));
}

/** The start a year on, same day of the week and time ("2026-12-05T09:00" -> "2027-12-04T09:00") */
export function nextYearStart(start: string): string {
  const d = parseTournamentDate(start);
  if (!d) return '';
  d.setDate(d.getDate() + 364);
  return toDateTimeLocal(d.toISOString());
}
