import assert from 'node:assert/strict';
import { cupBaseName, cupEditions, cupHistory, cupKey, cupResult, tournamentCupKey } from './cup-history';
import type { Match, Tournament } from './supabase/types';

assert.equal(cupBaseName('Northside Summer Cup 2026'), 'Northside Summer Cup');
assert.equal(cupBaseName('2025/26 Summer Cup'), 'Summer Cup');
assert.equal(cupKey('Northside Summer Cup 2027'), 'northside-summer-cup');
assert.equal(tournamentCupKey({ name: 'Summer Cup 2026', age_group: 'Under 12s' }), 'summer-cup-under-12s');

const t = (id: string, year: string, extra: Partial<Tournament> = {}) => ({ id, club_id: 'c', name: `Northside Summer Cup ${year}`, start_date: `${year}-01-24`, venue: 'Rofe Park', format: 'group_knockout', ...extra }) as Tournament;
const final = (tid: string, home: string, away: string, hs: number, as: number, extra: Partial<Match> = {}) =>
  ({ id: `f${tid}`, tournament_id: tid, tournament_stage: 'final', home_team_name: home, away_team_name: away, home_score: hs, away_score: as, status: 'completed', match_date: '2026-01-24', ...extra }) as Match;
const big = { id: 'g1', tournament_id: 'b', tournament_stage: 'group', home_team_name: 'Hills Spurs', away_team_name: 'Ryde City', home_score: 7, away_score: 0, status: 'completed' } as Match;
const games = [final('a', 'Northside Rovers FC', 'Epping Eagles', 1, 1, { home_penalty_score: 4, away_penalty_score: 3 }), final('b', 'Northside Rovers FC', 'Hornsby Valley FC', 1, 2), big];
const cups = [t('a', '2025'), t('b', '2026'), t('c', '2027', { entry_deadline: '2027-01-15' })];
const eds = cupEditions('northside', 'northside-summer-cup', cups, x => cupResult(x, games, [], () => [], 8));
assert.equal(eds.length, 3);
assert.equal(eds[0].result!.winner, 'Northside Rovers FC');
assert.equal(eds[0].result!.pens, '4-3');
assert.equal(eds[1].result!.winner, 'Hornsby Valley FC');
assert.equal(eds[1].result!.score, '2-1');
assert.equal(eds[2].result, null);

const h = cupHistory(eds, games, '2026-12-09')!;
assert.equal(h.answer, 'Hornsby Valley FC won the 2026 Northside Summer Cup, beating Northside Rovers FC 2-1 in the final at Rofe Park. The cup has been played twice, and the 2027 cup is on Sunday 24 January 2027.');
assert.deepEqual(h.records.find(r => r.label === 'Biggest win'), { label: 'Biggest win', value: 'Hills Spurs 7-0 Ryde City, 2026' });
assert.equal(h.faqs[0].q, 'Who won the Northside Summer Cup in 2026?');
assert.equal(h.faqs[1].a, 'Sunday 24 January 2027 at Rofe Park. Entries close on 15 January 2027.');
// Nothing finished: no page
assert.equal(cupHistory([eds[2]], games), null);
// Cup dates are saved as UTC times and read in the club's time zone (13:00 UTC 23 Jan = Sunday 24 Jan in Sydney)
const utcEds = eds.map(e => (e.tournament.start_date === '2027-01-24' ? { ...e, tournament: { ...e.tournament, start_date: '2027-01-23T13:00:00.000Z' } } : e));
assert.ok(cupHistory(utcEds, games, '2026-12-09', 'Australia/Sydney')!.answer.endsWith('the 2027 cup is on Sunday 24 January 2027.'));
assert.ok(cupHistory(utcEds, games, '2026-12-09', 'Australia/Perth')!.answer.endsWith('the 2027 cup is on Saturday 23 January 2027.'));
console.log('cup-history checks passed');
