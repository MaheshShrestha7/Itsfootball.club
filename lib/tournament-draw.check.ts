// Self-check: the Make the draw checks, the late team, who can score, Run it again.
// Run: npx tsx lib/tournament-draw.check.ts
import assert from 'node:assert/strict';
import { drawChecks, scorerPool, runAgainFields, nextYearName, nextYearStart } from './tournament-draw';
import { buildTiesheet, lateTeamGames, openGroups } from './tournament-engine';
import type { Tournament, TournamentParticipant } from './supabase/types';

// --- Make the draw checks
const parts = [
  { id: 'a', name: 'Fewa FC', team_type: 'external' as const },
  { id: 'b', name: 'Lakeside', team_type: 'external' as const },
  { id: 'c', name: 'Host', team_type: 'internal' as const },
  { id: 'd', name: 'Typed in', team_type: 'external' as const },
];
const now = Date.parse('2026-12-04T10:00:00Z');
let checks = drawChecks({
  tournament: { entry_deadline: '2026-12-10T10:00:00Z', entry_fee_cents: 15000 },
  participants: parts,
  entries: [{ participant_id: 'a', status: 'submitted', payment_id: 'p1' }, { participant_id: 'b', status: 'in_progress', payment_id: 'p2' }],
  squads: [{ participant_id: 'a' }],
  bills: { p1: { status: 'paid' }, p2: { status: 'pending' } },
  now,
});
assert.equal(checks.length, 4);
assert.match(checks[0].text, /^Entries are open until/);
assert.deepEqual(checks[1], { tone: 'warn', text: '1 club hasn\'t sent its entry', names: ['Lakeside'], fix: 'teams' });
assert.equal(checks[2].text, '1 club hasn\'t paid the $150 entry fee');
// "Typed in" has no entry link and the host's own team is never asked
assert.deepEqual(checks[3].names, ['Lakeside']);
checks = drawChecks({ tournament: {}, participants: parts, entries: [{ participant_id: 'a', status: 'submitted', payment_id: null }], squads: [{ participant_id: 'a' }], bills: {}, now });
assert.deepEqual(checks.map(c => c.tone), ['ok']);
assert.deepEqual(drawChecks({ tournament: {}, participants: parts, entries: [], squads: [], bills: {}, now }), []);
assert.deepEqual(drawChecks({ tournament: {}, participants: parts, entries: [{ participant_id: 'b', status: 'in_progress', payment_id: null }], squads: [], bills: {}, now, loaded: false }), []);

// --- A late team joins a group with no results
const t: Tournament = {
  id: 't1', club_id: 'c', name: 'Fewa Cup 2026', slug: 'fewa', season: '2026', format: 'group_knockout', status: 'draft',
  points_win: 3, points_draw: 1, points_loss: 0, group_count: 2, teams_advancing_per_group: 2,
  start_date: new Date(2026, 11, 5, 9, 0).toISOString(), match_minutes: 20, pitches: 2,
};
const teams: TournamentParticipant[] = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, tournament_id: 't1', team_type: 'external', name: `Team ${i + 1}`, short_name: `T${i + 1}`, logo_url: '' }));
const drawn = buildTiesheet(t, teams);
let matches = drawn.matches;
const grouped = drawn.participants;
// Group A has a result, group B doesn't
const firstA = matches.find(m => m.tournament_group === 'Group A')!;
matches = matches.map(m => (m.id === firstA.id ? { ...m, status: 'completed' as const, home_score: 1 } : m));
assert.deepEqual(openGroups(t, matches, grouped).map(g => [g.group, g.teams, g.played]), [['A', 4, 1], ['B', 4, 0]]);
const late: TournamentParticipant = { id: 'late', tournament_id: 't1', team_type: 'external', name: 'Late FC', short_name: 'LFC', logo_url: '' };
const { added, moved } = lateTeamGames(t, matches, grouped, late, 'B');
assert.equal(added.length, 4);
assert.ok(added.every(m => m.tournament_group === 'Group B' && m.tournament_stage === 'group' && m.status === 'upcoming'));
assert.ok(added.every(m => m.home_team_name === 'Late FC' || m.away_team_name === 'Late FC'));
assert.equal(new Set(added.map(m => `${m.home_team_name}|${m.away_team_name}`)).size, 4);
// After the last group game, one slot each (Late FC can't play two at once), numbers after every other game
const lastGroup = matches.filter(m => m.tournament_stage === 'group').map(m => m.match_time!).sort().pop()!;
assert.ok(added.every(m => m.match_time! > lastGroup));
assert.equal(new Set(added.map(m => m.match_time)).size, 4);
const maxNo = Math.max(...matches.map(m => m.tournament_match_number ?? 0));
assert.deepEqual(added.map(m => m.tournament_match_number), [maxNo + 1, maxNo + 2, maxNo + 3, maxNo + 4]);
// The knockouts that day move back by four slots
const ko = matches.filter(m => m.tournament_stage !== 'group');
assert.equal(moved.length, ko.length);
const semi = ko[0];
const shifted = moved.find(x => x.id === semi.id)!.match_time;
const mins = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
assert.equal(mins(shifted) - mins(semi.match_time!), 80);
// League: everyone, no group label
const league = { ...t, format: 'league' as const };
const lm = buildTiesheet(league, teams.slice(0, 4)).matches;
assert.deepEqual(openGroups(league, lm, teams.slice(0, 4)), [{ group: '', teams: 4, played: 0 }]);
assert.equal(lateTeamGames(league, lm, teams.slice(0, 4), late, '').added.length, 4);
assert.deepEqual(openGroups({ ...t, format: 'knockout' }, matches, grouped), []);

// --- Who can score
const pool = scorerPool({
  participants: [
    { id: 'a', name: 'Fewa FC', team_type: 'external' },
    { id: 'h', name: 'Host', team_type: 'internal', internal_team_id: 'it1' },
    { id: 'n', name: 'No roster', team_type: 'internal', internal_team_id: 'it2' },
  ],
  squads: [
    { participant_id: 'a', name: 'Ruby Smith', shirt_number: 9, is_junior: true, sort_order: 0 },
    { participant_id: 'a', name: 'Anil Rai', shirt_number: 4, sort_order: 1 },
    { participant_id: 'a', name: 'Zed', shirt_number: null, sort_order: 2 },
  ],
  rosters: [{ id: 'it1', player_ids: ['m1', 'm2'] }, { id: 'it2', player_ids: [] }],
  members: [{ id: 'm1', full_name: 'Sam Lee', jersey_number: 7 }, { id: 'm2', full_name: 'Pending P', membership_status: 'pending' }, { id: 'm3', full_name: 'Not In', jersey_number: 1 }],
  junior: false,
});
assert.deepEqual(pool['Fewa FC'], [{ name: 'Anil Rai', number: 4 }, { name: 'Ruby S.', number: 9 }, { name: 'Zed', number: null }]);
assert.deepEqual(pool.Host, [{ name: 'Sam Lee', number: 7 }]);
assert.deepEqual(pool['No roster'], []);

// --- Run it again
assert.equal(nextYearName('Fewa Cup 2026'), 'Fewa Cup 2027');
assert.equal(nextYearName('2025 to 2026 Cup 2026'), '2025 to 2026 Cup 2027');
assert.equal(nextYearName('Fewa Cup'), 'Fewa Cup');
assert.equal(nextYearStart(new Date(2026, 11, 5, 9, 0).toISOString()), '2027-12-04T09:00');
const again = runAgainFields(
  { ...t, end_date: new Date(2026, 11, 6, 17, 0).toISOString(), banner_url: 'x.jpg', player_of_tournament_name: 'Ruby', prizes: [{ label: 'Winners', prize: '$500' }], entry_fee_cents: 15000, knockout_started_at: 'x' },
  { name: 'Fewa Cup 2027', start: '2027-12-04T09:00', prizes: false },
);
assert.equal(again.status, 'draft');
assert.equal(again.season, '2027');
assert.equal(again.start_date, new Date(2027, 11, 4, 9, 0).toISOString());
assert.equal(again.end_date, new Date(2027, 11, 5, 17, 0).toISOString());
assert.equal(again.match_minutes, 20);
for (const k of ['banner_url', 'player_of_tournament_name', 'prizes', 'entry_fee_cents', 'knockout_started_at', 'id', 'parent_id']) assert.ok(!(k in again), k);
assert.deepEqual(runAgainFields(t, { name: 'X', start: '2027-12-04T09:00', prizes: true }).prizes, t.prizes);
console.log('tournament-draw ok');
