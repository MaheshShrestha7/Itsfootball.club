import assert from 'node:assert/strict';
import {
  arrowPoints, between, cleanBoards, stepArrows, cleanDrill, moveLength, placedAtTime, stepAtTime, defaultBoards, dropItems, fromPlay, hitItem, lineShape, opponentsInShape, placedAt, sampleCurve, simplify, toPlay, withPieces,
  MAX_DRILL_ITEMS, MAX_FRAMES, MAX_ITEMS, MAX_PLAYS, type Pt,
} from './tactics-board';

// Nothing saved yet: the five starter boards, blank
const blank = cleanBoards(null);
assert.deepEqual(blank.map(b => b.name), ['Open play', 'Our corner', 'Their corner', 'Free kick', 'Goal kick']);
assert.deepEqual(cleanBoards('junk'), defaultBoards());

// Saved boards come back as drawn; anything malformed is dropped, and colours stay in the palette
const saved = cleanBoards([
  { id: 'corner', name: 'Renamed', show: true, note: 'Near post', players: { 'slot-1': [50, 8], bad: 'x', 'slot-2': [200, -40] },
    items: [
      { t: 'run', c: '#FACC15', p: [[10, 10], [20, 20]] },
      { t: 'pass', c: 'url(javascript:1)', p: [[1, 1], [2, 2]] },
      { t: 'run', c: '#FFFFFF', p: [[1, 1]] },
      { t: 'zone', c: '#38BDF8', x: 10, y: 10, w: 20, h: 9 },
      { t: 'opp', x: 40, y: 40 },
      { t: 'ball', x: 'NaN', y: 3 },
      { t: '<script>', x: 1, y: 1 },
      null,
    ] },
  { id: 'my-press', name: '  High press  ', items: [] },
  { id: 'my-press', name: 'Twice' },
  { id: 'bad id!', name: 'x' },
]);
const corner = saved.find(b => b.id === 'corner')!;
assert.equal(corner.name, 'Renamed', 'a starter board can be renamed');
assert.equal(corner.show, true);
assert.deepEqual(corner.players, { 'slot-1': [50, 8], 'slot-2': [98, 2] });
assert.deepEqual(corner.items.map(i => i.t), ['run', 'pass', 'zone', 'opp']);
assert.equal((corner.items[1] as { c: string }).c, '#FFFFFF');
assert.equal((corner.items[3] as { n?: number }).n, 1);
// Only what was saved comes back: the starter boards a coach deleted stay deleted
assert.deepEqual(saved.map(b => b.id), ['corner', 'my-press']);
assert.equal(saved[1].name, 'High press');
assert.equal(cleanBoards([{ id: 'x', name: '   ' }])[0].name, 'Board');
assert.deepEqual(cleanBoards([{ id: 'bad id!' }]), defaultBoards(), 'nothing usable saved: the starters');
assert.equal(cleanBoards([{ id: 'open', items: Array.from({ length: 200 }, () => ({ t: 'cone', x: 5, y: 5 })) }])[0].items.length, MAX_ITEMS);

// A shaky straight line becomes its two ends; a real corner is kept
const shaky: Pt[] = [[0, 0], [10, 0.3], [20, -0.2], [30, 0.1], [40, 0]];
assert.deepEqual(simplify(shaky, 1.6), [[0, 0], [40, 0]]);
assert.equal(simplify([[0, 0], [20, 0], [20, 20]], 1.6).length, 3);

// The curve is sampled evenly and ends exactly on the last point
const curve = sampleCurve([[0, 0], [50, 0], [100, 0]], 2);
assert.deepEqual(curve[curve.length - 1], [100, 0]);
assert.ok(Math.abs(curve.length - 51) <= 1, `about one point every 2px, got ${curve.length}`);

// An arrow has a head at the tip; the pen and a tiny flick have none
const run = lineShape('run', [[0, 0], [100, 0]]);
assert.ok(run.head.startsWith('100.0,0.0 '), run.head);
assert.ok(run.d.startsWith('M0.0 0.0L'));
assert.equal(lineShape('pen', [[0, 0], [100, 0]]).head, '');
assert.equal(lineShape('run', [[0, 0], [6, 0]]).head, '');
// A dribble leaves the straight line, a run does not
const offLine = (d: string) => d.slice(1).split('L').some(q => Math.abs(Number(q.split(' ')[1])) > 2);
assert.equal(offLine(lineShape('dribble', [[0, 0], [100, 0]]).d), true);
assert.equal(offLine(run.d), false);

// Erase: the drawing under the tap, the top one when two overlap, nothing on open grass
const items = cleanBoards([{ id: 'open', items: [
  { t: 'zone', c: '#FACC15', x: 10, y: 10, w: 30, h: 30 },
  { t: 'run', c: '#FFFFFF', p: [[0, 50], [100, 50]] },
  { t: 'ball', x: 20, y: 20 },
] }])[0].items;
assert.equal(hitItem(items, [50, 51], 400, 600), 1);
assert.equal(hitItem(items, [20, 20], 400, 600), 2);
assert.equal(hitItem(items, [35, 35], 400, 600), 0);
assert.equal(hitItem(items, [80, 90], 400, 600), -1);

console.log('tactics-board checks passed');

// ---- Steps, drills, opponent shapes and the playbook ----
{
  // Steps survive a save; a step can only move a piece that exists, and lines aren't pieces
  const [b] = cleanBoards([{ id: 'corner', items: [{ t: 'run', c: '#FFFFFF', p: [[1, 1], [9, 9]] }, { t: 'ball', x: 95, y: 5 }, { t: 'mate', x: 40, y: 40, n: 9 }],
    frames: [{ players: { s1: [50, 10] }, pieces: { 1: [60, 10], 0: [1, 1], 7: [5, 5], x: [1, 1] }, note: 'Cross it' }, { players: {}, pieces: {} }] }]);
  assert.equal(b.frames!.length, 2);
  assert.deepEqual(b.frames![0].pieces, { 1: [60, 10] });
  assert.equal(b.frames![0].note, 'Cross it');
  assert.equal(b.frames![1].note, undefined);
  assert.equal((b.items[2] as { n?: number }).n, 9, 'a drill player keeps its number');
  assert.equal(cleanBoards([{ id: 'x', frames: Array.from({ length: 20 }, () => ({})) }])[0].frames!.length, MAX_FRAMES);
  assert.equal(cleanBoards([{ id: 'x' }])[0].frames, undefined, 'no steps, no key');

  // Positions add up step by step; what a step doesn't list stays where the last one left it
  const s2 = placedAt(b, { s1: [50, 50], s2: [20, 80] }, 2);
  assert.deepEqual(s2.players, { s1: [50, 10], s2: [20, 80] });
  assert.deepEqual(s2.pieces, { 1: [60, 10], 2: [40, 40] });
  assert.deepEqual(placedAt(b, { s1: [50, 50] }, 0).pieces[1], [95, 5]);
  const half = between(placedAt(b, { s1: [50, 50] }, 0), s2, 0.5);
  assert.deepEqual(half.players.s1, [50, 30]);
  assert.deepEqual(between(placedAt(b, {}, 0), s2, 1).pieces[1], [60, 10]);
  const drawn = withPieces(b, s2);
  assert.deepEqual([(drawn.items[1] as { x: number }).x, (drawn.items[1] as { y: number }).y], [60, 10]);
  assert.equal(drawn.items[0], b.items[0], 'lines are drawn where they were');

  // Erasing a drawing keeps each step on the piece it moved
  const erased = dropItems(b, (_, i) => i === 0);
  assert.deepEqual(erased.frames![0].pieces, { 0: [60, 10] });
  assert.equal(erased.frames![0].note, 'Cross it');

  // Opponents in a shape: turned to face our goal, numbered from the keeper, replacing the old ones
  const withOpps = opponentsInShape({ ...b, items: [...b.items, { t: 'opp', x: 1, y: 1, n: 5 }] }, [{ x: 8, y: 50 }, { x: 26, y: 15 }]);
  const opps = withOpps.items.filter(i => i.t === 'opp');
  assert.deepEqual(opps, [{ t: 'opp', x: 50, y: 8, n: 1 }, { t: 'opp', x: 85, y: 26, n: 2 }]);
  assert.equal(withOpps.items.length, 5);

  // The playbook keys players by line-up place, so a play lands on the same spots in another game
  const play = toPlay({ ...b, show: true }, ['s0', 's1'], 'p1');
  assert.deepEqual(play.frames![0].players, { 1: [50, 10] });
  assert.equal(play.show, false);
  const back = fromPlay(play, ['t0', 't1'], 'b2');
  assert.deepEqual(back.frames![0].players, { t1: [50, 10] });
  assert.equal(back.id, 'b2');
  assert.deepEqual(cleanBoards([], false), [], 'an empty playbook stays empty');
  assert.equal(cleanBoards(Array.from({ length: 40 }, (_, i) => ({ id: `p${i}` })), false).length, MAX_PLAYS);

  // A drill diagram: drawings only, empty is nothing
  assert.equal(cleanDrill({ items: [] }), null);
  assert.equal(cleanDrill('junk'), null);
  assert.equal(cleanDrill({ items: Array.from({ length: 50 }, () => ({ t: 'cone', x: 5, y: 5 })) })!.items.length, MAX_DRILL_ITEMS);
}
console.log('tactics-board step checks passed');
{
  // A three-step move: a pause on step 1, a glide, a pause, a glide, then it rests on the last step
  assert.equal(moveLength(1), 0);
  assert.ok(Math.abs(moveLength(3) - 5.4) < 1e-9, String(moveLength(3)));
  assert.equal(stepAtTime(3, 0.5), 0);
  assert.ok(Math.abs(stepAtTime(3, 1.4) - 0.5) < 1e-9);
  assert.equal(stepAtTime(3, 2.2), 1);
  assert.ok(Math.abs(stepAtTime(3, 3.2) - 1.5) < 1e-9);
  assert.equal(stepAtTime(3, 99), 2);
  const b = cleanBoards([{ id: 'x', items: [{ t: 'ball', x: 0, y: 0 }], frames: [{ pieces: { 0: [100, 0] } }] }])[0];
  assert.deepEqual(placedAtTime(b, {}, 0.5).pieces[0], [50, 0]);
  assert.deepEqual(placedAtTime(b, {}, 1).pieces[0], [100, 0]);
  assert.deepEqual(placedAtTime(b, {}, 3).pieces[0], [100, 0], 'past the last step it stays there');
}
console.log('tactics-board timing checks passed');

// Arrows a step draws by itself: a run, a pass, a dribble, and a play's shape kept
{
  const b = cleanBoards([{ id: 'm', name: 'Move', show: false, note: '', players: {}, shape: { format: '7v7', key: '2-3-1' },
    items: [{ t: 'ball', x: 50, y: 50 }, { t: 'opp', x: 20, y: 20, n: 1 }],
    frames: [
      { players: { a: [10, 40] }, pieces: { 0: [10, 40] } },
      { players: { c: [60, 20] }, pieces: { 0: [70, 20], 1: [25, 20] } },
    ] }], false)[0];
  assert.deepEqual(b.shape, { format: '7v7', key: '2-3-1' });
  const base: Record<string, Pt> = { a: [50, 50], c: [60, 60] };
  assert.deepEqual(stepArrows(b, base, 0), [], 'step 1 has nothing before it');
  assert.deepEqual(stepArrows(b, base, 1).map(x => x.kind), ['dribble'], 'a moves with the ball: a dribble, no pass');
  const two = stepArrows(b, base, 2);
  assert.deepEqual(two.map(x => x.kind), ['run', 'run', 'pass'], 'c runs, the opponent steps across, the ball is passed');
  assert.equal(two[1].opp, true);
  assert.deepEqual(two[2].from, [10, 40]);
  const pts = arrowPoints(two[0]);
  assert.deepEqual(pts[0], [60, 60]);
  assert.deepEqual(pts[pts.length - 1], [60, 20]);
  assert.deepEqual(stepArrows(b, base, 3), [], 'no step past the last');
  assert.equal(cleanBoards([{ id: 'x', name: 'X', items: [], shape: { format: 7, key: 'a' } }], false)[0].shape, undefined);
}
console.log('tactics-board arrow checks passed');
{
  const [b] = cleanBoards([{ id: 'c', name: 'C', items: [], cast: { 0: 'm-1', 3: 'm 2', x: 'm-3', 10: 'm-4' } }], false);
  assert.deepEqual(b.cast, { 0: 'm-1', 10: 'm-4' }, 'a play keeps who stands on each spot, by spot number');
}
console.log('tactics-board cast checks passed');
assert.deepEqual(cleanBoards([{ id: 'o', name: 'O', items: [], off: [3, 1, 3, -1, 40, 'x'] }], false)[0].off, [1, 3], 'spots taken off a play');
assert.equal(cleanBoards([{ id: 'o', name: 'O', items: [], off: [] }], false)[0].off, undefined);
console.log('tactics-board off checks passed');
