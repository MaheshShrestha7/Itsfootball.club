// Training by team: who a session is for, the coach's roll and the attendance table
import type { ClubEvent, ClubMember, ClubTeamMember, GateScanRecord } from './supabase/types';
import { isPlayerMember } from './supabase/types';
import { teamMemberIds } from './teams';

const byName = (a: ClubMember, b: ClubMember) => a.full_name.localeCompare(b.full_name);
/** Approved and still at the club */
const current = (m: ClubMember) => m.status !== 'alumni' && (m.membership_status ?? 'approved') === 'approved';

/** The players a session is for: its team's squad, or every player when it's for the whole club (or the team has no squad yet) */
export function sessionSquad(event: Pick<ClubEvent, 'club_id' | 'team_id'>, members: ClubMember[], rows: ClubTeamMember[]): ClubMember[] {
  const club = members.filter(m => m.club_id === event.club_id && current(m));
  const ids = event.team_id ? new Set(teamMemberIds(rows, event.team_id)) : null;
  return (ids?.size ? club.filter(m => ids.has(m.id)) : club.filter(isPlayerMember)).sort(byName);
}

/** Players a coach can add to the roll who aren't in the session's squad */
export function otherPlayers(squad: ClubMember[], clubId: string, members: ClubMember[]): ClubMember[] {
  const ids = new Set(squad.map(m => m.id));
  return members.filter(m => m.club_id === clubId && current(m) && isPlayerMember(m) && !ids.has(m.id)).sort(byName);
}

/** "le" finds Leo Brown and Ava Lee: the start of any part of the name, accents ignored */
export function nameMatches(name: string, typed: string): boolean {
  const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  return ` ${plain(name).replace(/[\s-]+/g, ' ')}`.includes(` ${plain(typed).replace(/[\s-]+/g, ' ')}`);
}

export interface AttendanceRow { member: ClubMember; came: Set<string>; expected: Set<string> }

/** Who came to which sessions. A player is counted against the sessions that were for them, plus any other they came to. */
export function attendanceRows(sessions: ClubEvent[], members: ClubMember[], rows: ClubTeamMember[], scans: GateScanRecord[]): AttendanceRow[] {
  const out = new Map<string, AttendanceRow>();
  const rowFor = (m: ClubMember) => out.get(m.id) || out.set(m.id, { member: m, came: new Set(), expected: new Set() }).get(m.id)!;
  sessions.forEach(s => sessionSquad(s, members, rows).forEach(m => rowFor(m).expected.add(s.id)));
  const ids = new Set(sessions.map(s => s.id));
  const byId = new Map(members.map(m => [m.id, m]));
  for (const s of scans) {
    const m = s.scan_type === 'event_checkin' && s.valid && s.member_id && s.event_id && ids.has(s.event_id) ? byId.get(s.member_id) : undefined;
    if (!m) continue;
    rowFor(m).came.add(s.event_id!);
    rowFor(m).expected.add(s.event_id!);
  }
  return [...out.values()].sort((a, b) => b.came.size / b.expected.size - a.came.size / a.expected.size || b.came.size - a.came.size || byName(a.member, b.member));
}
