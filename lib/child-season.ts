// "How <child>'s season is going" in a parent's family view: one row per season, newest first.
import type { ClubScoreProfile, ClubSeason, PlayerStats } from './supabase/types';
import { seasonOptions } from './member-season-stats';

/** child_attendance RPC (migration 20261224) */
export interface AttendanceRow { season: string; sessions: number; attended: number; last_attended: string | null }

export interface ChildSeasonRow {
  season: string;
  training: AttendanceRow | null;
  stats: PlayerStats | null;
  score: ClubScoreProfile | null;
  /** Coach notes sent in this season */
  notes: number;
}

/** Which season a dated thing falls in: the club season whose dates hold it, else the active one */
export function seasonAt(date: string, clubSeasons: ClubSeason[], activeName: string): string {
  const day = date.slice(0, 10);
  return clubSeasons.find(s => s.start_date <= day && day <= s.end_date)?.name || activeName;
}

/** The active season always, then each earlier season the child has anything in */
export function childSeasons(input: {
  clubSeasons: ClubSeason[];
  activeName: string;
  stats: PlayerStats[];
  scores: ClubScoreProfile[];
  attendance: AttendanceRow[];
  noteDates: string[];
}): ChildSeasonRow[] {
  const { clubSeasons, activeName, stats, scores, attendance, noteDates } = input;
  const noteSeasons = noteDates.map(d => seasonAt(d, clubSeasons, activeName));
  const used = new Set([...stats.map(s => s.season), ...scores.map(s => s.season), ...attendance.map(a => a.season), ...noteSeasons]);
  return seasonOptions(clubSeasons, activeName, [...used])
    .filter(name => name === activeName || used.has(name))
    .map(season => ({
      season,
      training: attendance.find(a => a.season === season) || null,
      stats: stats.find(s => s.season === season) || null,
      score: scores.find(s => s.season === season) || null,
      notes: noteSeasons.filter(n => n === season).length,
    }));
}

/** "8 of 10 sessions" */
export function trainingText(t: AttendanceRow | null): string {
  if (!t || !t.sessions) return 'No sessions yet';
  return `${t.attended} of ${t.sessions} session${t.sessions === 1 ? '' : 's'}`;
}
