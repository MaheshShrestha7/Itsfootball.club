import assert from 'node:assert/strict';
import { AGES, DRILLS, SESSIONS, TOPICS, WARMUP_LENGTHS, WARMUP_PLAYERS, WARMUP_SETUPS, asActivity, fitsAge, sessionActivities, sessionMinutes } from './drill-library';
import { cleanPlan, MAX_ACTIVITIES } from './session-plan';
import { MAX_DRILL_ITEMS } from './tactics-board';

const ids = new Set<string>();
for (const d of DRILLS) {
  assert.ok(!ids.has(d.id), `${d.id} is used once`);
  ids.add(d.id);
  assert.ok(TOPICS.includes(d.topic) && d.ages[0] <= d.ages[1], `${d.id} has a topic and an age range`);
  // A drill goes into a plan exactly as written: nothing is cut or dropped when the plan is tidied and saved
  const a = asActivity(d);
  assert.deepEqual(cleanPlan({ bring: '', activities: [a] })!.activities[0], a, `${d.id} survives saving`);
  if (d.board) assert.ok(d.board.items.length <= MAX_DRILL_ITEMS, `${d.id} diagram fits`);
}
assert.ok(DRILLS.filter(d => d.board).length >= 30, 'most drills come with a diagram');
const added = asActivity(DRILLS[0]);
added.board!.items.pop();
assert.notEqual(added.board!.items.length, DRILLS[0].board!.items.length, 'changing an added diagram leaves the library alone');

for (const s of SESSIONS) {
  const acts = sessionActivities(s);
  assert.equal(acts.length, s.items.length, `${s.id} uses only drills that exist`);
  assert.ok(acts.length <= MAX_ACTIVITIES);
  assert.equal(acts.reduce((n, a) => n + a.minutes, 0), sessionMinutes(s));
  assert.deepEqual(cleanPlan({ bring: s.bring, focus: s.focus, activities: acts })!.activities, acts, `${s.id} survives saving`);
}
const mins = Object.fromEntries(SESSIONS.map(s => [s.id, sessionMinutes(s)]));
assert.deepEqual([mins['fun-young'], mins['keep-ball'], mins['final-third'], mins['pre-match']], [45, 75, 90, 25]);

assert.ok(fitsAge({ ages: [5, 10] }, 'mid') && !fitsAge({ ages: [14, 99] }, 'mid') && fitsAge({ ages: [14, 99] }, ''));
assert.equal(AGES.length, 3);
const pre = SESSIONS.find(s => s.id === 'pre-match')!;
for (const [len, mins] of Object.entries(WARMUP_LENGTHS)) assert.ok(mins.length === pre.items.length && mins.reduce((a, b) => a + b, 0) === Number(len), `the ${len} minute warm-up adds up`);
assert.deepEqual(WARMUP_LENGTHS['25'], pre.items.map(i => i[1]), 'the 25 minute warm-up is the session as written');
for (const set of Object.values(WARMUP_SETUPS)) assert.ok(WARMUP_PLAYERS.every(p => set[p]), 'every player count has a set-up');
console.log('drill library checks passed');
