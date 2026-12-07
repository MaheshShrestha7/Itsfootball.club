// Self-check for the public list helpers (fixtures, events, tournaments: upcoming vs past).
// Run: npx esbuild lib/club-lists.check.ts --bundle --platform=node --log-level=warning | node
import assert from 'node:assert/strict';
import { byDate, groupByMonth, groupRepeats, isAwaitingResult, isPastEvent, isPastFixture, isPastTournament, seasonOfMatch, seasonOptions } from './club-lists';

const now = Date.parse('2026-11-03T12:00:00Z');
const HOUR = 3600000;
const at = (ms: number) => new Date(ms).toISOString();

// Fixtures: past once played, called off, or scheduled over a day ago
assert.equal(isPastFixture({ status: 'completed', match_date: at(now + 5 * HOUR) }, now), true);
assert.equal(isPastFixture({ status: 'cancelled', match_date: at(now + 48 * HOUR) }, now), true);
assert.equal(isPastFixture({ status: 'upcoming', match_date: at(now + HOUR) }, now), false);
assert.equal(isPastFixture({ status: 'upcoming', match_date: at(now - 3 * HOUR) }, now), false, 'kicked off this afternoon: still upcoming');
assert.equal(isPastFixture({ status: 'upcoming', match_date: at(now - 30 * HOUR) }, now), true, 'scheduled in the past: goes to Past');
assert.equal(isAwaitingResult({ status: 'upcoming', match_date: '2026-10-01' }, now), true, 'date-only fixtures too');
assert.equal(isAwaitingResult({ status: 'upcoming', match_date: '' }, now), false, 'no date: not past');
assert.equal(isPastFixture({ status: 'live', match_date: at(now - 30 * HOUR) }, now), false);
assert.equal(isPastFixture({ status: 'postponed', match_date: at(now - 30 * HOUR) }, now), false, 'postponed waits for a new date');

// Events: by end time, else start
assert.equal(isPastEvent({ start_time: at(now - 50 * HOUR), end_time: at(now - 30 * HOUR) }, now), true);
assert.equal(isPastEvent({ start_time: at(now - 50 * HOUR), end_time: at(now + HOUR) }, now), false, 'multi-day event still on');
assert.equal(isPastEvent({ start_time: at(now + 50 * HOUR), completed_at: at(now) }, now), true, 'marked Completed counts as past');
assert.equal(isPastEvent({ start_time: at(now + 50 * HOUR), completed_at: '' }, now), false, 'reopened (cleared) is not');
assert.equal(isPastEvent({ start_time: at(now - 2 * HOUR) }, now), false);
assert.equal(isPastEvent({ start_time: at(now - 30 * HOUR) }, now), true);

// Tournaments
assert.equal(isPastTournament({ status: 'completed', start_date: '2027-01-01' }, now), true);
assert.equal(isPastTournament({ status: 'ongoing', start_date: '2026-01-01' }, now), false);
assert.equal(isPastTournament({ status: 'draft', start_date: '2026-10-01', end_date: '2026-10-02' }, now), true);
assert.equal(isPastTournament({ status: 'draft', start_date: '2026-12-01' }, now), false);
assert.equal(isPastTournament({ status: 'draft', start_date: '' }, now), false);

// Seasons: own label wins, else the club season the date falls in
const seasons = [
  { name: '2025', start_date: '2025-02-01', end_date: '2025-10-31' },
  { name: '2026', start_date: '2026-02-01', end_date: '2026-10-31' },
];
assert.equal(seasonOfMatch({ season: '2024', match_date: '2026-05-01' }, seasons), '2024');
assert.equal(seasonOfMatch({ season: '', match_date: '2025-05-01T05:00:00Z' }, seasons), '2025');
assert.equal(seasonOfMatch({ season: '', match_date: '2024-05-01' }, seasons), '');
assert.deepEqual(seasonOptions(['2025', '', '2026', '2025', '2023/24'], seasons), ['2026', '2025', '2023/24', '']);
assert.deepEqual(seasonOptions(['2024/25', '2025/26'], []), ['2025/26', '2024/25']);

// Month groups keep order and read in the site's zone (Sydney: 31 Oct 14:00 UTC is 1 Nov there)
const groups = groupByMonth(['2026-11-08T05:00:00Z', '2026-11-01T05:00:00Z', '2026-10-31T14:00:00Z', '2026-10-20', 'nope'], d => d);
assert.deepEqual(groups.map(g => [g.label, g.items.length]), [['November 2026', 3], ['October 2026', 1], ['Date to be confirmed', 1]]);

// Admin lists: newest first by default, oldest first on request, undated last both ways
const dated = [{ d: '2026-03-01' }, { d: '' }, { d: '2026-11-01T09:00:00Z' }, { d: '2025-12-31' }];
assert.deepEqual(byDate(dated, x => x.d).map(x => x.d), ['2026-11-01T09:00:00Z', '2026-03-01', '2025-12-31', '']);
assert.deepEqual(byDate(dated, x => x.d, 'oldest').map(x => x.d), ['2025-12-31', '2026-03-01', '2026-11-01T09:00:00Z', '']);
assert.equal(dated[0].d, '2026-03-01', 'the list it was given is left alone');

// Repeat sessions bundle by name, type, ground, season, weekday and time; anything different stays alone
const sess = (title: string, start: string, location = 'Craik Park') => ({ title, category: 'training' as const, location, season: '2026/27', start_time: start });
const grouped = groupRepeats([
  sess('Kids Training', '2027-02-04T07:00:00Z'), sess('AGM', '2027-01-30T07:00:00Z'), sess('kids training ', '2027-01-28T07:00:00Z'),
  sess('Kids Training', '2027-01-21T08:00:00Z'), sess('Kids Training', '2027-01-14T07:00:00Z', 'Rofe Park'),
]);
assert.deepEqual(grouped.map(g => g.sessions.length), [2, 1, 1, 1]);
assert.equal(grouped[0].sessions[1].start_time, '2027-01-28T07:00:00Z');

console.log('club-lists checks passed');
