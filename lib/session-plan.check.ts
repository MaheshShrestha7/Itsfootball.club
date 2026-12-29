import assert from 'node:assert/strict';
import { ACTIVITIES, activityTimes, cleanPlan, earlierSessions, plannedText } from './session-plan';
import type { ClubEvent } from './supabase/types';

const plan = { bring: 'balls', activities: ACTIVITIES.slice(0, 3) };
const start = '2026-12-22T06:30:00.000Z', end_time = '2026-12-22T07:30:00.000Z';
assert.deepEqual(activityTimes(plan, start).map(t => (t.start - Date.parse(start)) / 60000), [0, 10, 20]);
assert.equal(plannedText(plan, { start_time: start, end_time }), '35 of 60 minutes planned');
assert.equal(plannedText({ ...plan, activities: [{ name: 'Game', minutes: 70, how: '' }] }, { start_time: start, end_time }), '70 minutes planned, 10 over');
assert.equal(plannedText(plan, { start_time: start }), '35 minutes planned');

assert.equal(cleanPlan(null), null);
assert.equal(cleanPlan({ bring: ' ', activities: [{ name: '', minutes: 5, how: '' }] }), null, 'nothing in it');
assert.deepEqual(cleanPlan({ activities: [{ name: ' Game ', minutes: '12.4' }, null, { name: 'x', minutes: -3 }, { how: 'y', minutes: 'abc' }] }),
  { bring: '', activities: [{ name: 'Game', minutes: 12, how: '' }, { name: 'x', minutes: 0, how: '' }, { name: '', minutes: 0, how: 'y' }] });

const ev = (id: string, day: number, o = {}) => ({ id, club_id: 'c', category: 'training', title: 'Training', team_id: 'u10', start_time: `2026-12-${day}T06:30:00Z`, ...o }) as ClubEvent;
const list = [ev('a', 10), ev('b', 15), ev('other', 16, { team_id: 'u8' }), ev('now', 22), ev('later', 29), ev('all', 17, { team_id: null })];
assert.deepEqual(earlierSessions(list[3], list).map(e => e.id), ['b', 'a']);
assert.deepEqual(earlierSessions(ev('x', 20, { team_id: null }), list).map(e => e.id), ['all']);
console.log('session-plan ok');

// A drill diagram stays with its activity; an empty one is dropped, and a diagram alone keeps the activity
{
  const drawn = cleanPlan({ activities: [
    { name: 'Rondo', minutes: 10, board: { items: [{ t: 'mate', x: 10, y: 10, n: 1 }, { t: 'bad' }] } },
    { name: 'Game', minutes: 15, board: { items: [] } },
    { board: { items: [{ t: 'cone', x: 50, y: 50 }] } },
  ] })!;
  assert.deepEqual(drawn.activities[0].board, { items: [{ t: 'mate', x: 10, y: 10, n: 1 }] });
  assert.equal('board' in drawn.activities[1], false);
  assert.equal(drawn.activities.length, 3);
}
console.log('session plan diagram checks passed');
