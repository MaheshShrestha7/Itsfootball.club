import assert from 'node:assert/strict';
import { applySwaps, cleanPlan, delayNext, gameTimeRows, lateCredit, makePlan, onAfter, planSpells, planStep, shareRest, spellMinutes, type SubPlan } from './sub-plan';

const kids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const totals = (p: SubPlan) => Object.fromEntries(Object.entries(planSpells(p)).map(([id, s]) => [id, spellMinutes(s)]));
/** Always the right number on, nobody comes on twice, nobody goes off who isn't on */
const valid = (p: SubPlan, onField = p.onField) => {
  let on = p.base, last = -1;
  for (const c of p.changes) {
    assert.ok(c.minute > last && c.minute < p.half * 2, `minute ${c.minute} after ${last}`);
    last = c.minute;
    for (const s of c.swaps) { assert.ok(!on.includes(s.on), 'already on'); assert.ok(!s.off || on.includes(s.off), 'not on'); }
    on = applySwaps(on, c.swaps);
    assert.equal(on.length, onField);
  }
};
const outfieldSpread = (p: SubPlan, mins: Record<string, number>) => {
  const v = p.players.filter(id => !p.out.includes(id) && !(p.keepers[0] === id && p.keepers[1] === id)).map(id => mins[id]);
  return Math.max(...v) - Math.min(...v);
};

// Kick-off plans: every format, squad size and keeper choice, with and without a picked line-up
for (const [onField, half] of [[4, 20], [5, 20], [7, 25], [9, 25], [11, 45]]) for (let n = onField; n <= onField + 6; n++) {
  for (const keeper of ['fixed', 'per-period', 'rolling'] as const) for (const lineup of [[], kids(n).slice(-onField)]) {
    const { plan } = makePlan({ players: kids(n), lineup, onField, half, keeper, keepers: ['p0', 'p1'] });
    assert.ok(plan, `${onField}v${onField} ${n}`);
    valid(plan!);
    if (lineup.length) assert.deepEqual([...plan!.starters].sort(), [...lineup].sort(), 'the picked line-up starts');
    const tag = `${onField}-a-side, ${n} players, ${keeper}, ${lineup.length ? 'line-up' : 'free'}: ${JSON.stringify(totals(plan!))}`;
    if (!lineup.length || keeper === 'rolling') assert.ok(outfieldSpread(plan!, totals(plan!)) <= Math.max(5, half * 0.35), tag);
    // The keeper is on for their half (unless the picked line-up left them on the bench at kick-off)
    if (!lineup.length) for (const h of [0, 1]) if (plan!.keepers[h]) {
      const inGoal = planSpells(plan!)[plan!.keepers[h]!].some(([a, b]) => a <= h * half && b >= (h + 1) * half);
      assert.ok(inGoal, `keeper on in half ${h + 1}: ${tag}`);
    }
  }
}
assert.match(makePlan({ players: kids(5), lineup: [], onField: 7, half: 25, keeper: 'rolling', keepers: [null, null] }).error || '', /at least 7/);

// A player on the pitch is hurt at 12 minutes: replaced now, and the rest stays fair
const { plan } = makePlan({ players: kids(10), lineup: [], onField: 7, half: 25, keeper: 'fixed', keepers: ['p0', null] });
const p = { ...plan!, done: 1 };
const on = onAfter(p, 1);
const played: Record<string, number> = {};
for (const id of p.players) played[id] = spellMinutes(planSpells(p)[id].map(([a, b]) => [Math.min(a, 12), Math.min(b, 12)]));
const hurt = on.find(id => id !== 'p0')!;
const rest = shareRest({ ...p, out: [hurt] }, 12, on, played);
valid(rest);
assert.deepEqual([rest.changes[0].minute, rest.changes[0].swaps[0].off, rest.changes[0].swaps.length], [12, hurt, 1]);
assert.ok(!rest.changes.some(c => c.swaps.some(s => s.on === hurt)), 'the hurt player does not come back on');
const after = (q: SubPlan, from: number) => { // minutes had + minutes still planned
  const out = { ...played }; let now = q.base, at = from;
  for (const c of [...q.changes, { minute: q.half * 2, swaps: [] }]) { for (const id of now) out[id] += c.minute - at; now = applySwaps(now, c.swaps); at = c.minute; }
  return out;
};
assert.ok(outfieldSpread(rest, after(rest, 12)) <= 6, JSON.stringify(after(rest, 12)));
// The keeper is hurt: their replacement takes the gloves and stays on
const noKeeper = shareRest({ ...p, out: ['p0'] }, 12, on, played);
valid(noKeeper);
assert.equal(noKeeper.keepers[0], noKeeper.changes[0].swaps[0].on);
assert.ok(!noKeeper.changes.slice(1).some(c => c.swaps.some(s => s.off === noKeeper.keepers[0])));
// Hurt on the bench: nobody has to move now
const benched = p.players.find(id => !on.includes(id))!;
assert.ok(shareRest({ ...p, out: [benched] }, 12, on, played).changes[0].minute > 12);
// Late arrival: counted as having the others' average, so they don't play the whole rest of the game
const late = { ...p, players: [...p.players, 'late'], credit: { late: lateCredit(p, 'late', played) } };
assert.equal(late.credit.late, 8, 'six of nine outfield players on for 12 minutes');
const withLate = shareRest(late, 12, on, { ...played, late: 0 });
valid(withLate);
assert.ok(withLate.changes.some(c => c.swaps.some(s => s.on === 'late')));
// A player short: the late one comes straight on for nobody
const short = shareRest({ ...p, out: p.players.filter(id => !on.includes(id)).concat(hurt), players: [...p.players, 'late'] }, 12, on.filter(id => id !== hurt), played);
assert.deepEqual(short.changes, [{ minute: 12, swaps: [{ off: null, on: 'late' }] }]);
// Nobody left on the bench
assert.deepEqual(shareRest({ ...p, players: on, out: [hurt] }, 12, on, played).changes, []);
// Near the end: no change at or after the final whistle
valid(shareRest(p, 49, on, played));

// Where the plan is up to, from who is really on
assert.equal(planStep(p, on), 1);
assert.equal(planStep(p, p.base), 0, 'the whole change was undone');
assert.equal(planStep({ ...p, done: 0 }, on), 1, 'made on another phone');
assert.equal(planStep(p, applySwaps(p.base, [p.changes[0].swaps[0]])), null, 'only one of the swaps');
assert.equal(planStep({ ...p, out: [hurt] }, on.filter(id => id !== hurt)), 1, 'a hurt player already off');

// In 2 minutes: the next change moves, the ones after keep their order
const later = delayNext(p, p.changes[2] ? p.changes[2].minute + 3 : 30);
assert.ok(later.changes.every((c, i) => !i || c.minute > later.changes[i - 1].minute || c.minute === 49));
assert.equal(later.changes[0].minute, p.changes[0].minute);

assert.deepEqual(cleanPlan(JSON.parse(JSON.stringify(p))), p);
assert.equal(cleanPlan({ players: 'x' }), null);
assert.equal(cleanPlan(null), null);

// Season game time: lowest a game first, a gap in the data isn't a zero, and the keeper doesn't set the bar
const line = (member_id: string, minutes: number) => ({ member_id, minutes, played: true, goals: 0, assists: 0, yellow_cards: 0, red_cards: 0, clean_sheet: false, motm: false });
const rows = gameTimeRows([{ id: 'a', match_format: '7v7', half_minutes: 25 }, { id: 'b', match_format: '7v7', half_minutes: 25 }],
  { a: [line('gk', 50), line('x', 34), line('y', 34), line('z', 20)], b: [line('gk', 50), line('x', 34), line('y', 0), line('z', 22)] }, id => id === 'gk');
assert.deepEqual(rows.map(r => [r.member_id, r.games, r.minutes, r.low]), [['z', 2, 42, true], ['x', 2, 68, false], ['y', 1, 34, false], ['gk', 2, 100, false]]);
console.log('sub-plan checks passed');
