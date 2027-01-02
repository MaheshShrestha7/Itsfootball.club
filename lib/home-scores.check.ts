import assert from 'node:assert/strict';
import { clubTable, cupClubGames, uniqueGames, type ClubTableGame } from './home-scores';
import type { ClubTeam } from './supabase/types';

const team = (id: string, club_id: string, is_default: boolean, hide = false) =>
  ({ id, club_id, name: id, is_default, hide_public_scores: hide } as ClubTeam);
const g = (club_id: string, team_id: string | null, hs: number, as: number, is_club_home = true): ClubTableGame =>
  ({ club_id, team_id, match_type: 'friendly', tournament_id: null, is_club_home, home_score: hs, away_score: as });

const teams = [team('a1', 'A', true), team('a2', 'A', false), team('b1', 'B', true, true)];
const rows = clubTable([
  g('A', 'a1', 2, 0),          // A first team wins at home
  g('A', null, 1, 3, false),   // no team = the default team; away 3-1 win
  g('A', 'a2', 0, 5),          // A's other team counts too: a 5-0 loss
  g('B', 'b1', 9, 0),          // B's first team hides scores: left out
  g('C', null, 1, 1),          // C has no teams set up: its one side, a draw
], teams);

assert.deepEqual(rows.map(r => r.club_id), ['A', 'C']);
assert.deepEqual(rows[0], { club_id: 'A', played: 3, won: 2, drawn: 0, lost: 1, goals_for: 5, goals_against: 6, points: 6, form: 'WWL' });
assert.equal(rows[1].points, 1);
const sg = (home: string, away: string, hs: number, as: number, at = '2026-11-28T03:00:00Z', state = 'ft') => ({ state, at, home, away, homeScore: hs, awayScore: as });
const shown = uniqueGames([
  sg('Tamang Recreational Club', 'Hornsby North FC 40+', 1, 2),
  sg('Tamang Recreational Club', 'Hornsby North FC', 1, 2),   // the other club's record of the same game
  sg('Hornsby North FC', 'Tamang Recreational Club', 2, 1),   // logged with sides swapped
  sg('Tamang Recreational Club', 'Hornsby North FC', 0, 0),   // different score: another game
  sg('Tamang Recreational Club', 'Hornsby North FC', 1, 2, '2026-11-21T03:00:00Z'), // another day
]);
assert.equal(shown.length, 3);
assert.equal(uniqueGames([sg('St. Georges Friends FC', 'Hornsby North FC 40+', 1, 0), sg('St George Friends FC', 'Hornsby North FC', 1, 0)]).length, 1);
console.log('home-scores: ok');

// Cup games count for clubs on the site (owner 2026-12-29)
const cup = (home: string, away: string, hs: number, as: number, host = 'H', match_date = '2026-12-13') =>
  ({ club_id: host, tournament_id: 'T', match_date, home_team_name: home, away_team_name: away, home_score: hs, away_score: as });
const entries = [
  { tournament_id: 'T', name: 'Fewa FC (35+)', team_type: 'internal' as const, internal_team_id: 'h2' },
  { tournament_id: 'T', name: 'Host A', team_type: 'internal' as const },
  { tournament_id: 'T', name: 'Host B', team_type: 'internal' as const },
  { tournament_id: 'T', name: 'Beni FC', team_type: 'external' as const },
  { tournament_id: 'T', name: 'Strangers FC', team_type: 'external' as const },
];
const siteClubs = [{ id: 'B', name: 'Beni FC' }, { id: 'N', name: 'Nepal United FC' }];
const fromCups = cupClubGames([
  cup('Fewa FC (35+)', 'Beni FC', 1, 2),          // host's own team vs a club on the site: both count
  cup('Host A', 'Host B', 3, 0),                  // host's own teams play each other: nobody
  cup('Strangers FC', 'Nepal United FC', 0, 4),   // no entry row for Nepal United: matched by name, away side
  cup('Strangers FC', 'Beni FC', null as unknown as number, 1), // not scored: left out
  cup('Beni FC', 'Strangers FC', 2, 2, 'H', '2026-12-20'),       // Beni also logged this one itself: left to that record
], entries, siteClubs, [{ ...g('B', null, 2, 2), match_date: '2026-12-20T03:00:00Z' }]);
assert.deepEqual(fromCups.map(x => [x.club_id, x.team_id, x.is_club_home]), [['H', 'h2', true], ['B', null, false], ['N', null, false]]);
const cupRows = clubTable(fromCups, [team('h2', 'H', false)]);
assert.deepEqual(cupRows.map(r => [r.club_id, r.points]), [['N', 3], ['B', 3], ['H', 0]]);
