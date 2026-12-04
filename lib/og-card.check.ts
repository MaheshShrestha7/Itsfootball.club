import assert from 'node:assert/strict';
import { cardColors, fitInBox, fitSize, foundedYear, goalLine, imageSize, ogDay, pickSeason, rgba } from './og-card';
import { readFileSync } from 'node:fs';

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
const file = (f: string) => new Uint8Array(readFileSync(f));
assert.deepEqual(imageSize(file('public/logo.png')), { w: 512, h: 512 });
assert.deepEqual(imageSize(file('public/og-image.jpg')), { w: 1200, h: 630 });
assert.deepEqual(imageSize(file('public/images/stadium_hero_bg.webp')), { w: 1376, h: 768 });
assert.equal(imageSize(new Uint8Array([1, 2, 3])), null);
assert.deepEqual(fitInBox({ w: 700, h: 328 }, 536, 542), { w: 536, h: 251 });
assert.deepEqual(fitInBox({ w: 400, h: 400 }, 536, 542), { w: 536, h: 536 });
assert.equal(foundedYear(1978, '2026-10-01T00:00:00Z'), 1978);
assert.equal(foundedYear(2026, '2026-10-01T00:00:00Z'), null);
assert.equal(foundedYear(2024, null), null);
console.log('og-card checks passed');
