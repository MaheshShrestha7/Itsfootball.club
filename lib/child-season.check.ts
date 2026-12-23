// Self-check for the parent's season view.
// Run: npx esbuild lib/child-season.check.ts --bundle --platform=node --log-level=warning | node
import assert from 'node:assert/strict';
import type { ClubScoreProfile, ClubSeason, PlayerStats } from './supabase/types';
import { childSeasons, seasonAt, trainingText } from './child-season';

const season = (name: string, start_date: string, end_date: string, is_current = false): ClubSeason => ({
  id: name, club_id: 'c1', name, start_date, end_date, is_current, status: is_current ? 'active' : 'completed',
});
const clubSeasons = [season('2025/26', '2025-08-01', '2026-07-31'), season('2026/27', '2026-08-01', '2027-07-31', true), season('2024/25', '2024-08-01', '2025-07-31')];
const stat = (s: string, goals: number) => ({ id: s, club_id: 'c1', member_id: 'm1', season: s, appearances: 3, goals } as PlayerStats);
const score = (s: string, total_points: number) => ({ id: s, club_id: 'c1', member_id: 'm1', season: s, total_points } as ClubScoreProfile);

// Notes fall in the season whose dates hold them; undated club seasons fall back to the active one
assert.equal(seasonAt('2025-12-01T10:00:00Z', clubSeasons, '2026/27'), '2025/26');
assert.equal(seasonAt('2030-01-01', clubSeasons, '2026/27'), '2026/27');

// Active season first even when empty; a season with nothing for the child is left out
const rows = childSeasons({
  clubSeasons, activeName: '2026/27',
  stats: [stat('2025/26', 4)], scores: [score('2025/26', 120)],
  attendance: [{ season: '2025/26', sessions: 10, attended: 8, last_attended: null }],
  noteDates: ['2025-09-02', '2025-10-02', '2026-12-20'],
});
assert.deepEqual(rows.map(r => r.season), ['2026/27', '2025/26']);
assert.equal(rows[0].stats, null);
assert.equal(rows[0].notes, 1);
assert.equal(rows[1].stats?.goals, 4);
assert.equal(rows[1].score?.total_points, 120);
assert.equal(rows[1].notes, 2);
assert.equal(trainingText(rows[1].training), '8 of 10 sessions');
assert.equal(trainingText(rows[0].training), 'No sessions yet');
assert.equal(trainingText({ season: 'x', sessions: 1, attended: 1, last_attended: null }), '1 of 1 session');

// A season name only in the data (not a club season) still shows
assert.deepEqual(childSeasons({ clubSeasons: [], activeName: '2026/27', stats: [stat('2025/2026', 1)], scores: [], attendance: [], noteDates: [] }).map(r => r.season), ['2026/27', '2025/2026']);

console.log('child-season: ok');
