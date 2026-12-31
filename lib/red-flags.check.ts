// Self-check for Mission Control's red flags. Run: npx esbuild lib/red-flags.check.ts --bundle --platform=node --log-level=warning | node
import assert from 'node:assert/strict';
import { nameMatch, nameWords, redFlags, type FlagClub, type FlagCup } from './red-flags';

assert.deepEqual(nameWords('Royal Coast FC Official'), ['royal', 'coast']);
assert.equal(nameMatch('shantidhara', 'shantidhara spoting club sootball turnament season 1'), 1);
assert.equal(nameMatch('Royal Coast Football Club', 'Royal Coast FC Official'), 1);
assert.ok(nameMatch('Hornsby North FC', 'Hornsby Everest Boys') < 0.6);
assert.equal(nameMatch('FC', 'Club'), 0);

const now = new Date('2026-12-31T02:00:00Z');
const club = (id: string, name: string, owner: string, made: string, extra: Partial<FlagClub> = {}): FlagClub =>
  ({ id, name, slug: id, owner_id: owner, created_at: made, members: 0, ...extra });
const cup = (id: string, club_id: string, name: string, extra: Partial<FlagCup> = {}): FlagCup =>
  ({ id, club_id, name, status: 'draft', start_date: '2027-01-01T02:00:00Z', created_at: '2026-12-30T12:00:00Z', updated_at: '2026-12-30T13:00:00Z', teams: 16, games: 30, played: 0, ...extra });

// Three Shantidhara pages on two accounts in one night: one duplicate flag with all four signs
const clubs = [
  club('a', 'shantidhara', 'u2', '2026-12-30T11:45:00Z'),
  club('b', 'shantidhara spoting club sootball turnament season 1 MAIN', 'u1', '2026-12-30T14:02:00Z'),
  club('c', 'shantidhara spoting club sootball turnament season 1', 'u1', '2026-12-30T14:23:00Z'),
  club('r', 'Royal Coast Football Club', 'u3', '2026-12-01T00:00:00Z', { members: 4 }),
  club('x', 'Royal Coast FC Official', 'u4', '2026-12-29T00:00:00Z'),
  club('t', 'Test club please ignore', 'u5', '2026-12-01T00:00:00Z'),
  club('h', 'Hidden demo club', 'u5', '2026-12-01T00:00:00Z', { hidden: true }),
  club('f', 'Copa do mundo de clubes 2029', 'u6', '2026-12-23T18:02:00Z'),
];
const cups = [
  cup('k1', 'a', 'shantidhara spoting club sootball turnament season 1', { teams: 2, games: 2, start_date: '2027-01-01T03:00:00Z' }),
  cup('k2', 'c', 'shantidhara spoting club sootball turnament season 1'),
  cup('k3', 'b', 'shantidhara spoting club sootball turnament season 1 MAIN', { teams: 0, games: 0 }),
  cup('k4', 'f', 'Copa do mundo de clubes 2029', { teams: 32, games: 244, start_date: '2026-12-23T16:53:00Z', created_at: '2026-12-23T18:02:03Z', updated_at: '2026-12-23T18:02:05Z' }),
  cup('k5', 'h', 'Hidden demo cup 2030', { games: 300 }),
];
const games = [
  { id: 'g1', club_id: 'r', tournament_id: null, home_team_name: 'Royal Coast', away_team_name: 'Bhairab', home_score: 21, away_score: 0, status: 'completed', match_date: '2026-12-28T03:00:00Z' },
  { id: 'g2', club_id: 'r', tournament_id: null, home_team_name: 'Royal Coast', away_team_name: 'Bhairab', home_score: 3, away_score: 2, status: 'completed', match_date: '2026-12-28T03:00:00Z' },
  { id: 'g3', club_id: 'c', tournament_id: 'k2', home_team_name: 'Winner A1', away_team_name: 'Winner A1', home_score: null, away_score: null, status: 'upcoming', match_date: '2027-01-01T03:00:00Z' },
  { id: 'g4', club_id: 'h', tournament_id: null, home_team_name: 'X', away_team_name: 'X', home_score: 30, away_score: 0, status: 'completed', match_date: '2026-12-28T03:00:00Z' },
];
const posts = [{ id: 'p1', club_id: 'r', title: 'Big wins', content: 'https://bet.example https://bet2.example https://bet3.example and https://youtube.com/x', created_at: '2026-12-29T00:00:00Z' }];

const flags = redFlags({ clubs, cups, games, posts, now });
const of = (kind: string) => flags.filter(f => f.kind === kind);

assert.equal(of('duplicate_club').length, 1);
assert.deepEqual(of('duplicate_club')[0].clubs, ['a', 'b', 'c']);
assert.equal(of('duplicate_club')[0].signs.length, 4);
assert.ok(of('duplicate_club')[0].strong);

assert.equal(of('duplicate_cup').length, 1);
assert.deepEqual([...of('duplicate_cup')[0].cups!].sort(), ['k1', 'k2', 'k3']);

assert.equal(of('fake_cup').length, 1, 'Copa only; the hidden club\'s cup is left out');
assert.equal(of('fake_cup')[0].cups![0], 'k4');
assert.ok(of('fake_cup')[0].signs.length >= 4);

assert.equal(of('copycat').length, 1);
assert.deepEqual(of('copycat')[0].clubs, ['r', 'x']);

assert.equal(of('test_club').length, 1);
assert.equal(of('test_club')[0].clubs![0], 't');

assert.deepEqual(of('odd_score').map(f => f.games![0]), ['g1'], 'placeholders and hidden clubs are left out');
assert.equal(of('spam').length, 1);
assert.ok(flags[0].strong, 'strong flags come first');

// "Looks fine" keys stay hidden
const again = redFlags({ clubs, cups, games, posts, now, dismissed: [of('copycat')[0].key] });
assert.equal(again.filter(f => f.kind === 'copycat').length, 0);

// Clubs a platform admin made for prospects pair up only on the very same name
const staffClubs = [club('s1', 'Friends Football Club', 'staff', '2026-11-27T00:00:00Z'), club('s2', 'St. Georges Friends FC', 'staff', '2026-12-04T00:00:00Z'),
  club('s3', 'Hornsby North FC', 'staff', '2026-11-26T00:00:00Z', { members: 4 }), club('s4', 'Hornsby North FC', 'u9', '2026-11-27T00:00:00Z', { members: 2 })];
const sf = redFlags({ clubs: staffClubs, cups: [], games: [], posts: [], staff: ['staff'], now });
assert.equal(sf.length, 1);
assert.deepEqual(sf[0].clubs, ['s3', 's4']);
assert.ok(!sf[0].signs.some(s => s.name === 'Same organiser'));
assert.ok(nameMatch('Friends Football Club', 'St. Georges Friends FC') < 0.6, 'a shared last word is not a match');

console.log('red-flags ok');
