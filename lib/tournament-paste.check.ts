// Self-check: reading a pasted draw into games. Run: npx tsx lib/tournament-paste.check.ts
import assert from 'node:assert/strict';
import { matchTeam, readDraw } from './tournament-paste';
import { progressKnockoutMatch, resolveTournament } from './tournament-engine';
import type { Tournament, TournamentParticipant } from './supabase/types';

const team = (name: string, short_name = ''): TournamentParticipant => ({ id: name, tournament_id: 't', team_type: 'external', name, short_name, logo_url: '' });
const teams = [
  team('Sagarmatha Football Club', 'SFC'), team('FC Danphe', 'FCD'), team('The Rising Gurkha FC'), team('Club Nepal'),
  team('Tamang Recreational Club'), team('Macchapuchare FC'), team('The Real Myagdi'), team('The Homebush Rhinos FC'),
];
const names = teams.map(t => t.name);
const cup = { id: 't', club_id: 'c', name: 'Fewa Cup', season: '2026', format: 'group_knockout', group_count: 2, teams_advancing_per_group: 2, start_date: '2026-12-13T08:00', end_date: '2026-12-13T18:00', match_minutes: 25, pitches: 2 } as unknown as Tournament;

// --- Names: short names, parts of names, initials, near misses
assert.equal(matchTeam('Tamang RC', names).name, 'Tamang Recreational Club');
assert.equal(matchTeam('Rising Gurkha', names).name, 'The Rising Gurkha FC');
assert.equal(matchTeam('Macchapuchare', names).name, 'Macchapuchare FC');
assert.equal(matchTeam('Sagarmatha FC', names).name, 'Sagarmatha Football Club');
assert.equal(matchTeam('FCD', names, { 'FC Danphe': 'FCD' }).name, 'FC Danphe');
assert.equal(matchTeam('FC Danfe', names).suggest, 'FC Danphe');
assert.equal(matchTeam('Lakeside', names).name, undefined);

const draw = `Sunday 13 Dec
8:00  Pitch 1  SFC v FCD
8:00  Pitch 2  Tamang RC v Macchapuchare FC
8:30  Pitch 1  Rising Gurkha v Club Nepal
8:30  Pitch 2  Real Myagdi v Homebush Rhinos
9:00\tPitch 1\tSagarmatha FC\tv\tRising Gurkha
9:00  Pitch 2  Tamang RC v Real Myagdi
9:30  Pitch 1  FC Danphe v Club Nepal
9:30  Pitch 2  Macchapuchare v Homebush Rhinos
10:00 Pitch 1  Sagarmatha FC v Club Nepal
10:00 Pitch 2  Tamang RC v Homebush Rhinos
10:30 Pitch 1  FC Danphe v Rising Gurkha
10:30 Pitch 2  Macchapuchare v Real Myagdi
12:00 Pitch 1  Semi 1: Winner A v Runner-up B
12:00 Pitch 2  Semi 2: Winner B v Runner-up A
1:30  Pitch 1  Final`;
let r = readDraw(draw, cup, teams);
assert.deepEqual(r.problems, []);
assert.ok(r.lines.every(l => !l.problem), JSON.stringify(r.lines.find(l => l.problem)));
assert.equal(r.lines.length, 15);
assert.deepEqual(r.groups.map(g => [g.letter, g.teams.length]), [['A', 4], ['B', 4]]);
const final = r.lines[14];
assert.equal(final.time, '13:30');
assert.ok(final.pmGuess);
assert.ok(r.built);
const m = r.built!.matches;
assert.equal(m.length, 15);
const group = m.filter(x => x.tournament_stage === 'group');
assert.equal(group.length, 12);
assert.equal(group[0].home_team_name, 'Sagarmatha Football Club');
assert.equal(group[0].match_date, '2026-12-13');
assert.equal(group[0].match_time, '08:00');
assert.equal(group[0].pitch_label, 'Pitch 1');
assert.equal(group[0].tournament_group, 'Group A');
const ko = m.filter(x => x.tournament_stage !== 'group').sort((a, b) => a.tournament_match_number! - b.tournament_match_number!);
assert.deepEqual(ko.map(x => [x.tournament_match_number, x.match_time, x.pitch_label]), [[13, '12:00', 'Pitch 1'], [14, '12:00', 'Pitch 2'], [15, '13:30', 'Pitch 1']]);
assert.equal(ko[0].home_team_source, '1st Group A');
assert.equal(ko[2].home_team_source, 'Winner M#13');
// Game numbers are unique
assert.equal(new Set(m.map(x => x.tournament_match_number)).size, 15);
assert.equal(r.built!.tournamentUpdates.group_count, 2);
assert.deepEqual(r.built!.participants.map(p => p.group), ['A', 'A', 'A', 'A', 'B', 'B', 'B', 'B']);

// --- A day that doesn't match its date
r = readDraw(draw.replace('Sunday 13 Dec', 'Saturday 13 Dec'), cup, teams);
assert.match(r.problems[0], /Saturday, but 13 December 2026 is a Sunday/);
assert.equal(r.built, null);

// --- A typo is shown with its fix, and nothing is made
r = readDraw(draw.replace('9:30  Pitch 1  FC Danphe', '9:30  Pitch 1  FC Danfe'), cup, teams);
const bad = r.lines.find(l => l.problem)!;
assert.equal(bad.line, 8);
assert.deepEqual(bad.fix, { raw: 'FC Danfe', name: 'FC Danphe' });
assert.equal(r.built, null);

// --- A team in two games at once
r = readDraw('9:00 Pitch 1 SFC v FCD\n9:00 Pitch 2 SFC v Club Nepal', cup, teams);
assert.match(r.lines[1].problem!, /also playing/);

// --- Fewer knockout lines than games: the rest keep the app's times
r = readDraw(draw.split('\n').slice(0, 15).join('\n'), cup, teams);
assert.equal(r.koLeft, 1);
assert.ok(r.built);

// --- League: every game as typed, no groups
const league = { ...cup, format: 'league' } as Tournament;
const four = teams.slice(0, 4);
r = readDraw('Sat 9am Field 2 SFC v FCD\n9:30am Field 1 Rising Gurkha v Club Nepal', league, four);
assert.deepEqual(r.problems, []);
assert.equal(r.built!.matches.length, 2);
assert.equal(r.built!.matches[0].pitch_label, 'Field 2');
assert.equal(r.built!.matches[0].match_time, '09:00');
assert.equal(r.built!.matches[0].tournament_group, undefined);

// --- Knockout: first round as typed
const koCup = { ...cup, format: 'knockout' } as Tournament;
r = readDraw('10:00 Pitch 1 SFC v Club Nepal\n10:00 Pitch 2 FCD v Rising Gurkha\n2pm Final', koCup, four);
assert.deepEqual(r.problems, []);
const r1 = r.built!.matches.filter(x => x.tournament_round === 1);
assert.deepEqual(r1.map(x => `${x.home_team_name} v ${x.away_team_name} ${x.pitch_label}`).sort(), [
  'FC Danphe v The Rising Gurkha FC Pitch 2', 'Sagarmatha Football Club v Club Nepal Pitch 1',
]);
assert.equal(r.built!.matches.find(x => x.tournament_stage === 'final')!.match_time, '14:00');
assert.ok(r.built!.participants.every(p => p.seed === undefined), 'seeds are not saved');

console.log('tournament-paste: ok');

// --- A typed-in cup played through: group tables fill the semis, the semis fill the final
{
  const t = { ...cup, knockout_started_at: '2026-12-13T02:00:00Z' } as Tournament;
  const read = readDraw(draw, t, teams);
  const parts = read.built!.participants;
  // Every group game: the home team wins 1-0, except Sagarmatha and Tamang win every game
  let all = read.built!.matches.map(m => m.tournament_stage !== 'group' ? m : {
    ...m, status: 'completed' as const,
    home_score: m.away_team_name.startsWith('Sagarmatha') || m.away_team_name.startsWith('Tamang') ? 0 : 1,
    away_score: m.away_team_name.startsWith('Sagarmatha') || m.away_team_name.startsWith('Tamang') ? 2 : 0,
  });
  all = resolveTournament(all, t, parts);
  const semis = all.filter(m => m.tournament_stage === 'semi_final').sort((a, b) => a.tournament_match_number! - b.tournament_match_number!);
  assert.equal(semis[0].home_team_name, 'Sagarmatha Football Club', 'winner of Group A in semi 1');
  assert.equal(semis[1].home_team_name, 'Tamang Recreational Club', 'winner of Group B in semi 2');
  assert.ok(!semis.some(m => m.away_team_name === 'TBD' || /Group/.test(m.away_team_name)), 'runners-up placed');
  assert.equal(semis[0].match_time, '12:00');
  for (const sf of semis) all = progressKnockoutMatch(all, { ...sf, status: 'completed', home_score: 3, away_score: 1 });
  all = resolveTournament(all, t, parts);
  const fin = all.find(m => m.tournament_stage === 'final')!;
  assert.deepEqual([fin.home_team_name, fin.away_team_name], ['Sagarmatha Football Club', 'Tamang Recreational Club']);
  assert.equal(fin.match_time, '13:30');
}

// --- Typed groups with gaps (B and D) become A and B, which the tables read
{
  const four = teams.slice(0, 4);
  const r2 = readDraw('9:00 SFC v FCD Group B\n9:00 Rising Gurkha v Club Nepal Group D\n10:00 Semi\n10:00 Semi\n11:00 Final', { ...cup, group_count: 2 } as Tournament, four);
  assert.deepEqual(r2.problems, []);
  assert.deepEqual(r2.groups.map(g => g.letter), ['A', 'B']);
  assert.deepEqual(r2.built!.matches.filter(m => m.tournament_stage === 'group').map(m => m.tournament_group), ['Group A', 'Group B']);
}
// --- Knockout places picked by hand (semi 1 = top two of Group A) are filled from the tables
{
  const t = { ...cup, knockout_started_at: '2026-12-13T02:00:00Z' } as Tournament;
  const read = readDraw(draw, t, teams);
  const parts = read.built!.participants;
  let all = read.built!.matches.map(m => m.tournament_stage === 'group'
    ? { ...m, status: 'completed' as const, home_score: 1, away_score: 0 }
    : m.tournament_stage !== 'semi_final' ? m
    : m.home_team_source === '1st Group A' ? { ...m, away_team_source: '2nd Group A', away_team_name: '2nd Group A' }
    : { ...m, away_team_source: '2nd Group B', away_team_name: '2nd Group B' });
  all = resolveTournament(all, t, parts);
  const groupA = parts.filter(p => p.group === 'A').map(p => p.name);
  const semi1 = all.find(m => m.home_team_source === '1st Group A')!;
  assert.ok(groupA.includes(semi1.home_team_name) && groupA.includes(semi1.away_team_name) && semi1.home_team_name !== semi1.away_team_name, 'semi 1 is Group A v Group A');
}

// --- Groups already set on the Teams tab stay as they are when lines don't say a group
{
  const set = teams.map((t, i) => ({ ...t, group: i < 4 ? 'B' : 'A' }));
  const r3 = readDraw(draw, cup, set);
  assert.deepEqual(r3.problems, []);
  assert.deepEqual(r3.built!.participants.map(p => p.group), ['B', 'B', 'B', 'B', 'A', 'A', 'A', 'A']);
  assert.equal(r3.built!.matches.find(m => m.home_team_name === 'Sagarmatha Football Club')!.tournament_group, 'Group B');
}
console.log('tournament-paste: played through ok');
