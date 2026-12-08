import assert from 'node:assert/strict';
import { buildHomePulse, finalWinnerName } from './home-pulse';

// Winner resolution: explicit winner_side, then goals, then penalties
assert.equal(finalWinnerName({
  id: 'm1', club_id: 'c1', tournament_id: 't1',
  home_team_name: 'Rovers', away_team_name: 'United',
  home_score: 1, away_score: 1, home_penalty_score: 4, away_penalty_score: 3,
  match_date: '2026-11-28',
}), 'Rovers');

assert.equal(finalWinnerName({
  id: 'm2', club_id: 'c1', tournament_id: 't1',
  home_team_name: 'Rovers', away_team_name: 'United',
  home_score: 0, away_score: 2, match_date: '2026-11-28',
}), 'United');

const items = buildHomePulse({
  clubs: [
    { id: 'c1', name: 'Himalayan FC', short_name: 'HFC', slug: 'himalayan-fc', logo_url: '/hfc.png', created_at: '2026-11-28T09:00:00Z' },
    { id: 'c-hidden', name: 'Test Club', slug: 'test-club', logo_url: '/t.png', created_at: '2026-11-28T12:00:00Z', config: { hidden: true } },
    { id: 'c-event', name: 'Dashain Cup', slug: 'dashain-cup', logo_url: '/dc.png', created_at: '2026-11-28T11:00:00Z', config: { kind: 'event' } },
  ],
  tournaments: [
    { id: 't1', slug: 'autumn-cup', previous_slugs: [], club_id: 'c1', name: 'Autumn Cup', status: 'completed', created_at: '2026-11-20T00:00:00Z' },
    { id: 't2', club_id: 'c-event', name: 'Dashain Cup 2026', status: 'upcoming', created_at: '2026-11-27T10:00:00Z' },
  ],
  finals: [
    {
      id: 'f1', club_id: 'c1', tournament_id: 't1',
      home_team_name: 'Marrickville Utd', away_team_name: 'Rovers',
      home_score: 2, away_score: 1, match_date: '2026-11-28', updated_at: '2026-11-28T10:00:00Z',
    },
  ],
  events: [
    { id: 'e1', slug: 'presentation-night', club_id: 'c1', title: 'Presentation Night', created_at: '2026-11-26T10:00:00Z' },
  ],
  news: [
    { id: 'n1', club_id: 'c1', title: 'Pre-season training dates', slug: 'pre-season', published_at: '2026-11-25T10:00:00Z' },
  ],
});

// Hidden club is excluded; event-only club is not announced as a "New club" signup
assert.ok(!items.some(i => i.clubName === 'Test Club'));
assert.ok(!items.some(i => i.kind === 'club' && i.href === '/dashain-cup'));

// Completed tournament shows Champion card (not duplicated as Tournament announcement)
assert.equal(items[0].kind, 'winner');
assert.equal(items[0].text, 'Marrickville Utd crowned Autumn Cup winners');
assert.equal(items[0].clubLogo, '/hfc.png');
assert.ok(!items.some(i => i.id === 'tournament-t1'));
// Cups and events link to their readable address, not the id
assert.equal(items[0].href, '/himalayan-fc/tournaments/autumn-cup');
assert.equal(items.find(i => i.kind === 'event')?.href, '/himalayan-fc/events/presentation-night');

// Event-only club's tournament links to /tournaments/{slug} and keeps its logo
const dashain = items.find(i => i.id === 'tournament-t2');
assert.ok(dashain);
assert.equal(dashain.href, '/tournaments/dashain-cup');
assert.equal(dashain.clubLogo, '/dc.png');

// New club, event, and news are all included in newest-first order with source club logo
assert.deepEqual(items.map(i => i.kind), ['winner', 'club', 'tournament', 'event', 'news']);

// A weekly repeat (13 rows, no series id) shows once, linking the next session
const weekly = (n: number) => ({
  id: `k${n}`, slug: `kids-training-${n}`, club_id: 'c1', title: 'Kids Football Training', category: 'training', location: 'Oval',
  start_time: new Date(Date.UTC(2026, 11, 3 + 7 * n, 6)).toISOString(), created_at: '2026-12-01T10:00:00Z',
});
const repeat = buildHomePulse({
  clubs: [{ id: 'c1', name: 'Himalayan FC', short_name: 'HFC', slug: 'himalayan-fc', logo_url: null, created_at: '2026-01-01T00:00:00Z' }],
  tournaments: [], finals: [], news: [],
  // plus the same session on a second weekday at another time
  events: [...Array.from({ length: 13 }, (_, n) => weekly(n)), { ...weekly(20), id: 'sat', slug: 'kids-training-sat', start_time: '2026-12-12T23:00:00Z' }],
  now: Date.UTC(2026, 11, 8),
});
assert.equal(repeat.filter(i => i.kind === 'event').length, 1);
assert.equal(repeat[0].href, '/himalayan-fc/events/kids-training-1');
// Once the run is over, it still shows once (its last session)
const over = buildHomePulse({
  clubs: [{ id: 'c1', name: 'Himalayan FC', short_name: 'HFC', slug: 'himalayan-fc', logo_url: null, created_at: '2026-01-01T00:00:00Z' }],
  tournaments: [], finals: [], news: [],
  events: Array.from({ length: 3 }, (_, n) => weekly(n)),
  now: Date.UTC(2027, 5, 1),
});
assert.deepEqual(over.filter(i => i.kind === 'event').map(i => i.href), ['/himalayan-fc/events/kids-training-2']);

console.log('home-pulse checks passed');
