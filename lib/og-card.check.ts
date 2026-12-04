import assert from 'node:assert/strict';
import { cardColors, fitSize, goalLine, ogDay, pickSeason, rgba } from './og-card';

assert.equal(rgba('#ff0000', 0.5), 'rgba(255, 0, 0, 0.5)');
assert.equal(rgba('nope', 1), 'rgba(16, 185, 129, 1)');
assert.equal(cardColors(null).main, '#10b981');
assert.equal(cardColors('#B80040').main, '#b80040');
assert.notEqual(cardColors('#0f172a').main, '#0f172a'); // a navy club gets a visible glow
assert.equal(cardColors('#ffffff').onMain, '#0b0d12');

assert.equal(fitSize('Short', 80, 20), 80);
assert.equal(fitSize('x'.repeat(40), 80, 20), 44);
assert.equal(fitSize('x'.repeat(400), 80, 20), 44);

assert.equal(ogDay('2026-12-13', 'Australia/Perth', { weekday: 'short', day: 'numeric', month: 'short' }), 'Sun 13 Dec');
assert.equal(ogDay('2026-12-13T00:30:00Z', 'Australia/Sydney', { day: 'numeric', month: 'short' }), '13 Dec');
assert.equal(ogDay('bad', 'UTC', {}), null);

assert.equal(goalLine([
  { event_type: 'goal', player_name: 'Yuvraj Lama' }, { event_type: 'yellow_card', player_name: 'X' },
  { event_type: 'penalty', player_name: 'Yuvraj Lama' }, { event_type: 'own_goal', player_name: 'Ram' }, { event_type: 'goal', player_name: '' },
]), 'Goals: Yuvraj Lama 2, Ram (OG)');
assert.equal(goalLine([]), null);
assert.match(goalLine('abcdefg'.split('').map(n => ({ event_type: 'goal', player_name: n })))!, /and 2 more$/);

assert.equal(pickSeason([{ season: '2025/26', goals: 3 }, { season: '2026/27', appearances: 1 }, { season: '2027/28' }])?.season, '2026/27');
assert.equal(pickSeason([]), null);
console.log('og-card checks passed');
