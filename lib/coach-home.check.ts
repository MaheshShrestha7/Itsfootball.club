import assert from 'node:assert/strict';
import { answers, nextGame, nextTraining, recentGames, recentTraining } from './coach-home';
import type { ClubEvent, ClubTeam, Match, PlayerAvailability } from './supabase/types';

const now = Date.parse('2026-12-29T08:00:00Z');
const team = (id: string, def = false) => ({ id, club_id: 'c', name: id, is_active: true, is_default: def, sort_order: 0 }) as unknown as ClubTeam;
const teams = [team('u10', true), team('u12')];
const m = (id: string, date: string, extra: Partial<Match> = {}) =>
  ({ id, club_id: 'c', status: 'upcoming', match_date: date, match_time: '10:00', match_type: 'friendly', home_team_name: 'Us', away_team_name: id, ...extra }) as Match;
const matches = [
  m('later', '2027-01-09', { team_id: 'u10' }),
  m('soon', '2027-01-02', { team_id: 'u10' }),
  m('u12', '2027-01-01', { team_id: 'u12' }),
  m('cup', '2026-12-31', { team_id: 'u10', tournament_id: 't' }),
  m('done', '2026-12-26', { team_id: 'u10', status: 'completed' }),
  m('old', '2026-11-01', { team_id: 'u10', status: 'completed' }),
  m('other', '2027-01-01', { club_id: 'z' }),
];
assert.equal(nextGame(matches, 'c', teams[0], teams, now)?.id, 'soon', 'the soonest of the team’s own games; cup games and other teams left out');
assert.equal(nextGame(matches, 'c', teams[1], teams, now)?.id, 'u12');
assert.equal(nextGame(matches, 'c', undefined, [], now)?.id, 'u12', 'a club with no teams: every fixture');
assert.deepEqual(recentGames(matches, 'c', teams[0], teams, now).map(x => x.id), ['done']);

const e = (id: string, start: string, extra: Partial<ClubEvent> = {}) => ({ id, club_id: 'c', category: 'training', title: id, start_time: start, ...extra }) as ClubEvent;
const events = [e('tue', '2026-12-27T07:00:00Z'), e('thu', '2026-12-31T07:00:00Z', { team_id: 'u10' }), e('u12', '2026-12-30T07:00:00Z', { team_id: 'u12' }), e('social', '2026-12-30T07:00:00Z', { category: 'social' })];
assert.equal(nextTraining(events, 'c', teams[0], now)?.id, 'thu');
assert.equal(nextTraining(events, 'c', teams[1], now)?.id, 'u12');
assert.deepEqual(recentTraining(events, 'c', teams[0], now).map(x => x.id), ['tue'], 'a whole-club session counts for the team');

const rows = [{ match_id: 'soon', member_id: 'a', status: 'available' }, { match_id: 'soon', member_id: 'b', status: 'unavailable' },
  { match_id: 'soon', member_id: 'c', status: 'pending' }, { match_id: 'later', member_id: 'd', status: 'available' }] as PlayerAvailability[];
assert.deepEqual(answers(['a', 'b', 'c', 'd'], rows, 'soon'), { in: 1, out: 1, maybe: 0, none: 2 });

console.log('coach-home checks passed');
