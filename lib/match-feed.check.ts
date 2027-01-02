import assert from 'node:assert/strict';
import { matchFeed, type FeedInput } from './match-feed';
import { subDetail } from './match-subs';
import type { MatchEvent } from './supabase/types';

let n = 0;
const ev = (event_type: MatchEvent['event_type'], minute: number, team_side: 'home' | 'away', player_name = '', extra: Partial<MatchEvent> = {}): MatchEvent =>
  ({ id: `e${++n}`, match_id: 'm', club_id: 'c', minute, event_type, team_side, player_name, ...extra });
const base: FeedInput = { status: 'live', period: 'second_half', homeName: 'ANCC', awayName: 'Hamro Club', venue: 'Kunda Park', half: 45, scoreHidden: false, loggedBy: 'ANCC', squads: [] };

const events = [
  ev('own_goal', 12, 'away', 'Dipak Thapa'),
  ev('commentary', 38, 'home', '', { detail_text: 'Big save.' }),
  ev('goal', 52, 'away', 'Suman Tamang'),
  ev('sub', 55, 'home', 'Sameer Gurung', { detail_text: subDetail('Sameer Gurung', 'Bikash Gurung') }),
  ev('goal', 67, 'home', 'Ravi KC', { assist_player_name: 'Sunny Bhusal' }),
];
const live = matchFeed(events, { ...base, squads: [{ teamName: 'ANCC', names: ['Ravi KC', 'Sunny Bhusal'] }] });
assert.deepEqual(live.map(l => l.kind), ['goal', 'sub', 'goal', 'second_half', 'halftime', 'note', 'goal', 'kickoff', 'squad'], 'newest first, whistles in place, squad last');
assert.equal(live[0].text, 'Ravi KC scores for ANCC, set up by Sunny Bhusal. ANCC lead 2–1.');
assert.equal(live[0].score, '2–1');
assert.equal(live[2].text, "Suman Tamang scores for Hamro Club. It's level at 1–1.");
assert.equal(live[4].text, 'Half-time. ANCC lead Hamro Club 1–0.');
assert.equal(live[6].text, 'Dipak Thapa of Hamro Club put it in the wrong net. ANCC lead 1–0.', 'own goal counts for the other side');
assert.equal(live[1].text, 'Change for ANCC: Sameer Gurung comes on for Bikash Gurung.');
assert.equal(live[7].text, 'ANCC v Hamro Club is under way at Kunda Park.');
assert.equal(live[8].lead, 'ANCC squad today (2):');

// First half: no half-time line yet
assert.ok(!matchFeed(events.slice(0, 2), { ...base, period: 'first_half' }).some(l => l.kind === 'halftime'));
// At half-time: the half-time line, no second half yet
const ht = matchFeed(events.slice(0, 2), { ...base, status: 'halftime', period: 'halftime' });
assert.equal(ht[0].kind, 'halftime');
assert.ok(!ht.some(l => l.kind === 'second_half'));

// Full time uses the match's own score, and a shootout names the winner
const ft = matchFeed([], { ...base, status: 'completed', finalScore: { home: 1, away: 1 }, shootout: { home: 4, away: 3 } });
assert.equal(ft[0].text, 'ANCC 1–1 Hamro Club. ANCC win 4–3 on penalties.');
assert.equal(matchFeed([], { ...base, status: 'completed', finalScore: { home: 0, away: 2 } })[0].text, 'ANCC 0–2 Hamro Club. Hamro Club win.');

// Hidden scores: no score in any line
const hidden = matchFeed([ev('yellow_card', 20, 'home', 'Sam T.')], { ...base, status: 'completed', scoreHidden: true, finalScore: { home: 3, away: 0 } });
assert.ok(hidden.every(l => !/\d–\d/.test(l.text) && !l.score));
assert.equal(hidden[0].text, '');

// Not started: nothing
assert.deepEqual(matchFeed([], { ...base, status: 'upcoming' }), []);
console.log('match-feed checks passed');
