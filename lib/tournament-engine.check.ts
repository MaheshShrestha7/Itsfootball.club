// Self-check for the tournament engine: plays every format end to end.
// Run: npx esbuild lib/tournament-engine.check.ts --bundle --platform=node --log-level=warning | node
import assert from 'node:assert/strict';
import { buildTiesheet, shuffleUnseeded, resolveTournament, effectiveGroupRules, upgradeLegacyMatches, parseTournamentDate, compareTournamentMatches, clubLineupSide, fixtureWhenLabel, clubSidePlayers, sideShortName, sideColor, OPPONENT_COLOR, tournamentMatchLabel, runSheetMove, computeStandings, computeQualificationStatus, tieBreakerLine, knockoutLockReason, PICKED_SOURCE, knockoutStarted, tournamentHalfMinutes, slotTime, addToTime, pitchDelays, pushBackPitch, teamBreaks, isGameDay, groupGamesLeft, isWinnerOnly, isSettled, scoreLine, sideMark } from './tournament-engine';
import type { ClubMember, InternalTeam, Match, Tournament, TournamentFormat, TournamentParticipant } from './supabase/types';

function play(format: TournamentFormat, teams: number, groupCount = 2, advancing = 2, thirdPlace = true) {
  const t: Tournament = {
    id: `t-${format}-${teams}-${groupCount}-${advancing}`, club_id: 'c', name: 'Cup', slug: 'cup', season: '2026',
    format, status: 'draft', points_win: 3, points_draw: 1, points_loss: 0,
    group_count: groupCount, teams_advancing_per_group: advancing, has_third_place_match: thirdPlace,
    start_date: new Date(2026, 9, 3, 14, 30).toISOString(), end_date: new Date(2026, 9, 31, 14, 30).toISOString(),
  };
  const parts: TournamentParticipant[] = Array.from({ length: teams }, (_, i) => ({
    id: `p${i}`, tournament_id: t.id, team_type: 'internal', name: `Team ${i + 1}`, short_name: `T${i + 1}`, logo_url: '',
  }));
  const res = buildTiesheet({ ...t }, parts);
  const tourney = { ...t, ...res.tournamentUpdates };
  let matches: Match[] = res.matches;
  const label = `${format} ${teams} teams (${groupCount}g/${advancing}adv)`;

  assert.equal(new Set(matches.map(m => m.id)).size, matches.length, `${label}: duplicate ids`);
  assert.equal(matches[0]?.match_date, '2026-10-03', `${label}: first fixture on start date`);
  assert.equal(matches[0]?.match_time, '14:30', `${label}: kick-off from start time`);
  assert.ok(matches.every(m => m.match_date <= '2026-10-31'), `${label}: fixture after end date`);

  const real = new Set(parts.map(p => p.name));
  for (let guard = 0; guard < 500; guard++) {
    // Only games the knockout lock lets through: every format must still play to the end
    const next = matches.find(m => m.status === 'upcoming' && real.has(m.home_team_name) && real.has(m.away_team_name)
      && !knockoutLockReason(m, tourney, matches, false));
    if (!next) break;
    const ko = next.tournament_stage !== 'group';
    const h = (next.tournament_match_number! * 7) % 4;
    const a = ko ? h : (next.tournament_match_number! * 3) % 3; // knockout: always level, decided on pens
    matches = matches.map(m => m.id === next.id
      ? { ...m, status: 'completed', home_score: h, away_score: a, ...(ko ? { home_penalty_score: 5, away_penalty_score: 4 } : {}) }
      : m);
    matches = resolveTournament(matches, tourney, res.participants);
  }

  const stuck = matches.filter(m => m.status !== 'completed');
  assert.equal(stuck.length, 0, `${label}: unplayable ${stuck.map(m => `${m.title} ${m.home_team_name} v ${m.away_team_name}`).join(', ')}`);

  if (format === 'league') {
    assert.equal(matches.length, (teams * (teams - 1)) / 2, `${label}: league fixture count`);
    const pairs = new Set(matches.map(m => [m.home_team_name, m.away_team_name].sort().join('|')));
    assert.equal(pairs.size, matches.length, `${label}: pair played twice`);
  } else {
    const final = matches.find(m => m.tournament_stage === 'final');
    assert.ok(final?.winner_side, `${label}: final has a winner`);
    const koTeams = format === 'knockout' ? teams : effectiveGroupRules(tourney, teams).groupCount * effectiveGroupRules(tourney, teams).advancing;
    const third = matches.find(m => m.tournament_stage === 'third_place');
    if (thirdPlace && koTeams >= 4) assert.ok(third?.winner_side, `${label}: 3rd place played`);
    if (format === 'knockout') {
      const koMatches = matches.filter(m => m.tournament_stage !== 'third_place');
      assert.equal(koMatches.length, teams - 1, `${label}: n-1 knockout matches`);
    }
  }
}

for (let n = 2; n <= 17; n++) {
  play('knockout', n);
  play('knockout', n, 2, 2, false);
  play('league', n);
  for (const [g, adv] of [[1, 2], [1, 3], [1, 4], [2, 1], [2, 2], [3, 1], [3, 2], [4, 2], [8, 1]]) play('group_knockout', n, g, adv);
}
// League + top-3 playoff: 1st waits in the Grand Final, 2nd v 3rd in the only semi
{
  const t = { id: 'top3', club_id: 'c', name: 'Top 3', slug: 't3', season: '2026', format: 'group_knockout', status: 'draft',
    points_win: 3, points_draw: 1, points_loss: 0, group_count: 1, teams_advancing_per_group: 3, has_third_place_match: true, start_date: '2026-10-03' } as Tournament;
  const parts = Array.from({ length: 6 }, (_, i) => ({ id: `q${i}`, tournament_id: 'top3', team_type: 'internal', name: `Q${i}`, short_name: `Q${i}`, logo_url: '' })) as TournamentParticipant[];
  const ko = buildTiesheet(t, parts).matches.filter(m => m.tournament_stage !== 'group');
  assert.deepEqual(ko.map(m => [m.tournament_stage, m.title, m.home_team_source, m.away_team_source]), [
    ['semi_final', 'Semi-finals, match 1', '2nd Group A', '3rd Group A'],
    ['final', 'Final', '1st Group A', `Winner M#${ko[0].tournament_match_number}`],
  ], 'top-3 playoff shape');
}
// Legacy bracket: old 3rd place sources get upgraded, and repair is idempotent
{
  const t = {
    id: 'legacy', club_id: 'c', name: 'Old Cup', slug: 'old', season: '2025', format: 'knockout', status: 'ongoing',
    points_win: 3, points_draw: 1, points_loss: 0, has_third_place_match: true, start_date: '2025-05-01',
  } as Tournament;
  const parts = ['A', 'B', 'C', 'D'].map((n, i) => ({ id: `l${i}`, tournament_id: 'legacy', team_type: 'internal', name: n, short_name: n, logo_url: '' })) as TournamentParticipant[];
  let matches = buildTiesheet(t, parts).matches.map(m =>
    m.tournament_stage === 'third_place' ? { ...m, home_team_source: 'Loser Semi #1', away_team_source: 'Loser Semi #2' } : m
  );
  matches = matches.map(m => (m.tournament_stage === 'semi_final' ? { ...m, status: 'completed' as const, home_score: 2, away_score: 1 } : m));
  const repaired = resolveTournament(upgradeLegacyMatches(matches), t, parts);
  const third = repaired.find(m => m.tournament_stage === 'third_place')!;
  assert.ok(parts.some(p => p.name === third.home_team_name) && parts.some(p => p.name === third.away_team_name), 'legacy 3rd place filled');
  assert.equal(parseTournamentDate('2025-05-01')!.getHours(), 15, 'date-only start defaults to 15:00');
  const again = resolveTournament(upgradeLegacyMatches(repaired), t, parts);
  assert.equal(JSON.stringify(again), JSON.stringify(repaired), 'repair is idempotent');
}

// Fixture lists run Round 1, Round 2, ... even when later rounds kick off earlier or groups interleave
{
  const fx = (id: string, stage: Match['tournament_stage'], round: number, date: string, n: number) =>
    ({ id, tournament_stage: stage, tournament_round: round, match_date: date, match_time: '10:00', tournament_match_number: n }) as Match;
  const order = [
    fx('final', 'final', 3, '2026-10-01', 9),
    fx('gB-r2', 'group', 2, '2026-10-02', 8),
    fx('gA-r2', 'group', 2, '2026-10-02', 3),
    fx('gB-r1', 'group', 1, '2026-10-05', 6),
    fx('gA-r1', 'group', 1, '2026-10-05', 1),
    fx('third', 'third_place', 3, '2026-10-01', 10),
    fx('semi', 'semi_final', 2, '2026-09-30', 7),
  ].sort(compareTournamentMatches).map(m => m.id);
  assert.deepEqual(order, ['gA-r1', 'gB-r1', 'gA-r2', 'gB-r2', 'semi', 'third', 'final'], 'fixture order by stage then round');
}

// Match center: which sides field the club's own players
{
  const squad = ['a', 'b', 'c', 'd'].map(id => ({ id }) as ClubMember);
  const ids = (list: ClubMember[] | null) => list && list.map(p => p.id);
  const teams = [
    { id: 'it1', player_ids: ['a', 'b'] },
    { id: 'it2', player_ids: ['c'] },
    { id: 'it3', player_ids: [] },
  ] as unknown as InternalTeam[];
  const parts = [
    { tournament_id: 't', team_type: 'internal', internal_team_id: 'it1', name: 'Reds' },
    { tournament_id: 't', team_type: 'internal', internal_team_id: 'it2', name: 'Blues' },
    { tournament_id: 't', team_type: 'internal', internal_team_id: 'it3', name: 'Greens' },
    { tournament_id: 't', team_type: 'external', name: 'Visitors' },
    { tournament_id: 'other', team_type: 'internal', internal_team_id: 'it2', name: 'Reds' },
  ] as TournamentParticipant[];
  const tm = (home: string, away: string) =>
    ({ tournament_id: 't', is_club_home: true, home_team_name: home, away_team_name: away }) as Match;
  const side = (m: Match, s: 'home' | 'away') => ids(clubSidePlayers(m, s, squad, parts, teams));

  assert.deepEqual(side(tm('Reds', 'Blues'), 'home'), ['a', 'b'], 'internal home team fields its roster');
  assert.deepEqual(side(tm('Reds', 'Blues'), 'away'), ['c'], 'internal away team is not "opponent"');
  assert.deepEqual(side(tm('Greens', 'Reds'), 'home'), ['a', 'b', 'c', 'd'], 'team with no roster falls back to squad');
  assert.equal(side(tm('Reds', 'Visitors'), 'away'), null, 'external participant is an opponent');
  assert.equal(side(tm('TBD', 'Reds'), 'home'), null, 'unfilled knockout slot is nobody yet');
  const league = (isHome: boolean) => ({ is_club_home: isHome, home_team_name: 'Club', away_team_name: 'Rivals' }) as Match;
  assert.deepEqual([side(league(true), 'home'), side(league(true), 'away')], [['a', 'b', 'c', 'd'], null], 'club at home');
  assert.deepEqual([side(league(false), 'home'), side(league(false), 'away')], [null, ['a', 'b', 'c', 'd']], 'club away');
  const intra = { match_type: 'internal', is_club_home: true } as Match;
  assert.ok(side(intra, 'home') && side(intra, 'away'), 'internal friendly: both sides are the club');

  // Mobile scoreboard short names: tournament sides are never the club's own short name
  const shortParts = [
    { tournament_id: 't', name: 'Red Lions', short_name: 'RDL' },
    { tournament_id: 't', name: 'Blue Hawks', short_name: '' },
  ] as TournamentParticipant[];
  const short = (m: Match) => [sideShortName(m, 'home', 'ITS', shortParts), sideShortName(m, 'away', 'ITS', shortParts)];
  assert.deepEqual(short(tm('Red Lions', 'Blue Hawks')), ['RDL', 'BH'], 'tournament: participant short name, else initials');
  assert.deepEqual(short(tm('Blue Hawks', 'Red Lions')), ['BH', 'RDL'], 'tournament: home side is not the club');
  const fixture = (isHome: boolean) => ({ is_club_home: isHome, home_team_name: isHome ? 'Its FC' : 'Rival Town', away_team_name: isHome ? 'Rival Town' : 'Its FC', opponent_short_name: 'RVT' }) as Match;
  assert.deepEqual(short(fixture(true)), ['ITS', 'RVT'], 'league: club at home');
  assert.deepEqual(short(fixture(false)), ['RVT', 'ITS'], 'league: club away');

  // Side colors: the club's color follows the club's side; tournament teams use their own
  const colorParts = [
    { tournament_id: 't', name: 'Red Lions', color: '#DC2626' },
    { tournament_id: 't', name: 'Blue Hawks', internal_team_id: 'it9' },
    { tournament_id: 't', name: 'Odd Ones', color: 'red' },
  ] as TournamentParticipant[];
  const colorTeams = [{ id: 'it9', color: '#1D4ED8' }] as InternalTeam[];
  const color = (m: Match) => [sideColor(m, 'home', '#E11D48', colorParts, colorTeams), sideColor(m, 'away', '#E11D48', colorParts, colorTeams)];
  assert.deepEqual(color(fixture(true)), ['#E11D48', OPPONENT_COLOR], 'league: club at home wears club color');
  assert.deepEqual(color(fixture(false)), [OPPONENT_COLOR, '#E11D48'], 'league: club away, opponent at home is not club-colored');
  assert.deepEqual(color(tm('Blue Hawks', 'Red Lions')), ['#1D4ED8', '#DC2626'], 'tournament: participant color, else internal team color');
  assert.deepEqual(color(tm('Odd Ones', 'Nobody')), ['#E11D48', OPPONENT_COLOR], 'tournament: non-hex or missing color falls back');
}

// The club lineup is saved on, and read from, the club's own side
{
  const m = (o: Partial<Match>) => ({ id: 'm', club_id: 'c', ...o }) as Match;
  assert.equal(clubLineupSide(m({ match_type: 'friendly', is_club_home: false })), 'away', 'away fixture: away columns');
  assert.equal(clubLineupSide(m({ match_type: 'friendly', is_club_home: true })), 'home');
  assert.equal(clubLineupSide(m({ match_type: 'friendly' })), 'home', 'unset is_club_home means home');
  assert.equal(clubLineupSide(m({ match_type: 'tournament', is_club_home: false, tournament_id: 't' })), 'home', 'tournament: home');
  assert.equal(clubLineupSide(m({ match_type: 'internal', is_club_home: false })), 'home', 'internal: home');
}

// Title labels: the two Dashain Cup meetings of the same teams on the same day must differ
assert.equal(tournamentMatchLabel({ tournament_id: 't', tournament_stage: 'semi_final', tournament_round: 1 }), 'Semi-final');
assert.equal(tournamentMatchLabel({ tournament_id: 't', tournament_stage: 'group', tournament_round: 1 }), 'Round 1');
assert.equal(tournamentMatchLabel({ tournament_id: 't', tournament_stage: 'final', tournament_round: 2 }), 'Final');
assert.equal(tournamentMatchLabel({ tournament_id: 't', tournament_stage: 'quarter_final' }), 'Quarter-final');
assert.equal(tournamentMatchLabel({ tournament_id: 't', tournament_stage: null, tournament_round: null }), null);
assert.equal(tournamentMatchLabel({ tournament_id: null, tournament_stage: 'final' }), null);

// One-day tournament: kick-offs spread over pitches, round by round (PUB-B7 / N3)
{
  const day = new Date(2026, 9, 24, 9, 0).toISOString();
  const t: Tournament = { id: 't-day', club_id: 'c', name: 'Gala', slug: 'gala', season: '2026', format: 'knockout', status: 'draft',
    points_win: 3, points_draw: 1, points_loss: 0, has_third_place_match: false, start_date: day, end_date: day };
  const parts: TournamentParticipant[] = Array.from({ length: 8 }, (_, i) => ({ id: `d${i}`, tournament_id: 't-day', team_type: 'external', name: `Side ${i + 1}`, short_name: `S${i + 1}`, logo_url: '' }));
  const same = buildTiesheet(t, parts).matches;
  assert.ok(same.every(m => m.match_time === '09:00'), 'no match length: everyone at the start (as before)');
  const ms = buildTiesheet(t, parts, { matchMinutes: 20, pitches: 2 }).matches.sort(compareTournamentMatches);
  const qf = ms.filter(m => m.tournament_stage === 'quarter_final');
  assert.deepEqual(qf.map(m => `${m.match_time} ${m.pitch_label}`), ['09:00 Pitch 1', '09:00 Pitch 2', '09:20 Pitch 1', '09:20 Pitch 2']);
  assert.deepEqual(ms.filter(m => m.tournament_stage === 'semi_final').map(m => m.match_time), ['09:40', '09:40'], 'semis after the quarters');
  assert.equal(ms.find(m => m.tournament_stage === 'final')!.match_time, '10:00');
  const one = buildTiesheet(t, parts, { matchMinutes: 15 }).matches.sort(compareTournamentMatches);
  assert.deepEqual(one.map(m => m.match_time), ['09:00', '09:15', '09:30', '09:45', '10:00', '10:15', '10:30'], 'one pitch: one after another');
  assert.ok(one.every(m => !m.pitch_label), 'no pitch labels with one pitch');
}
assert.equal(fixtureWhenLabel({ match_date: '2026-10-24', match_time: '09:00' }), 'Sat, 24 Oct, 9:00 am');
assert.equal(fixtureWhenLabel({ match_date: '2026-10-24', match_time: '' }), 'Sat, 24 Oct');
assert.equal(fixtureWhenLabel({ match_date: '', match_time: '' }), 'TBD');

console.log('tournament engine: all formats OK');

{
  // Groups set by hand survive a redraw with keepGroups; uneven groups cap who goes through
  const t = { id: 'kg', club_id: 'c', name: 'Cup', slug: 'cup', season: '2026', format: 'group_knockout', status: 'draft', points_win: 3, points_draw: 1, points_loss: 0, group_count: 2, teams_advancing_per_group: 3 } as Tournament;
  const parts = Array.from({ length: 6 }, (_, i) => ({ id: `k${i}`, tournament_id: 'kg', team_type: 'external', name: `K${i}`, group: i < 4 ? 'A' : 'B' })) as TournamentParticipant[];
  const kept = buildTiesheet(t, parts, { keepGroups: true });
  assert.deepEqual(kept.participants.map(p => p.group), ['A', 'A', 'A', 'A', 'B', 'B']);
  assert.ok(kept.matches.filter(m => m.tournament_group === 'B').every(m => ['K4', 'K5'].includes(m.home_team_name)));
  assert.equal(kept.tournamentUpdates.teams_advancing_per_group, 2);
  assert.notDeepEqual(buildTiesheet(t, parts).participants.map(p => p.group), ['A', 'A', 'A', 'A', 'B', 'B']);
  // A group with one team can't be kept: deal again
  const lone = parts.map((p, i) => ({ ...p, group: i < 5 ? 'A' : 'B' }));
  assert.deepEqual(buildTiesheet(t, lone, { keepGroups: true }).participants.map(p => p.group), ['A', 'B', 'A', 'B', 'A', 'B']);
}

// Run sheet: a dragged game takes the target's place and the ones between shift by one
assert.deepEqual(runSheetMove(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd']);
assert.deepEqual(runSheetMove(['a', 'b', 'c', 'd'], 3, 1), ['a', 'd', 'b', 'c']);
assert.deepEqual(runSheetMove(['a', 'b'], 0, 5), ['a', 'b'], 'out of range: unchanged');

{
  // Tie-breakers: A, M and S beat each other in a circle and all beat X, so all three have 6 points
  const T = ['A', 'M', 'S', 'X'];
  const parts = T.map((name, i) => ({ id: `t${i}`, tournament_id: 'tb', team_type: 'external', name, short_name: name })) as TournamentParticipant[];
  const ms = ([[0, 1, 1, 0], [1, 2, 2, 1], [2, 0, 1, 0], [0, 3, 4, 0], [1, 3, 5, 1], [2, 3, 3, 2]] as const).map(([h, a, hs, as], i) => ({
    id: `m${i}`, tournament_id: 'tb', tournament_stage: 'group', status: 'completed', match_date: '2026-12-05',
    home_team_name: T[h], away_team_name: T[a], home_score: hs, away_score: as,
  })) as Match[];
  const order = (tb?: Parameters<typeof computeStandings>[2]) => computeStandings(ms, parts, tb).map(s => s.name).join('');
  // A and M: +4 each; M scored 7, A 5; S +1
  assert.equal(order(), 'MASX', 'standard: goal difference, then goals scored');
  assert.equal(order({ tieBreakers: ['gd', 'h2h'] }), 'AMSX', 'head-to-head only between the teams still level (A beat M)');
  assert.equal(order({ tieBreakers: ['h2h', 'gd', 'gf'] }), 'MASX', 'a circle of results leaves head-to-head level');
  assert.equal(order({ tieBreakers: [] }), 'AMSX', 'points only: level teams A to Z');
  const cards = new Map([['A', 1], ['M', 4], ['S', 0]]);
  assert.equal(order({ tieBreakers: ['fair_play'], cardPoints: cards }), 'SAMX', 'fewest card points first');
  assert.equal(order({ tieBreakers: ['lots'], lotSeed: 'cup' }), order({ tieBreakers: ['lots'], lotSeed: 'cup' }), 'lots stay the same');
  assert.equal(tieBreakerLine(null), 'Level on points? Decided by goal difference, then goals scored, then head-to-head.');
  assert.equal(tieBreakerLine([]), 'Teams level on points share the place.');
}

// Knockout lock: group games first, then the host's start, then each round after the games that feed it
{
  const t = { id: 'lock', club_id: 'c', name: 'Lock Cup', slug: 'lock', season: '2026', format: 'group_knockout', status: 'draft',
    points_win: 3, points_draw: 1, points_loss: 0, group_count: 2, teams_advancing_per_group: 2, has_third_place_match: true, start_date: '2026-10-03' } as Tournament;
  const parts = Array.from({ length: 8 }, (_, i) => ({ id: `l${i}`, tournament_id: 'lock', team_type: 'internal', name: `L${i}`, short_name: `L${i}`, logo_url: '' })) as TournamentParticipant[];
  const res = buildTiesheet(t, parts);
  const tour = { ...t, ...res.tournamentUpdates };
  let ms = res.matches;
  const semi = () => ms.find(m => m.tournament_stage === 'semi_final')!;
  const final = () => ms.find(m => m.tournament_stage === 'final')!;
  const finish = (id: string) => {
    ms = resolveTournament(ms.map(m => m.id === id ? { ...m, status: 'completed', home_score: 2, away_score: 1 } : m), tour, res.participants);
  };
  const groups = ms.filter(m => m.tournament_stage === 'group');
  groups.slice(0, -1).forEach(g => finish(g.id));
  assert.match(knockoutLockReason(semi(), tour, ms)!, /1 group game still to finish/);
  finish(groups[groups.length - 1].id);
  assert.match(knockoutLockReason(semi(), tour, ms)!, /Start the knockout stage/, 'groups done: waits for the host');
  assert.equal(knockoutLockReason(semi(), tour, ms, false), null, 'before the migration: opens by itself');
  assert.equal(knockoutStarted(tour, ms), false);
  // With the column: the group tables only fill the knockout games once the host confirms them
  const waiting = { ...tour, knockout_started_at: null } as unknown as Tournament;
  const held = resolveTournament(ms, waiting, res.participants);
  const heldSemi = held.find(m => m.id === semi().id)!;
  assert.equal(heldSemi.home_team_name, heldSemi.home_team_source, 'not confirmed: still "1st Group A"');
  assert.match(knockoutLockReason(heldSemi, { ...waiting, knockout_started_at: '2026-10-04T00:00:00Z' }, held)!, /teams for this game are not set/, 'never scored with a placeholder side');
  const named = resolveTournament(held, { ...waiting, knockout_started_at: '2026-10-04T00:00:00Z' }, res.participants).find(m => m.id === semi().id)!;
  assert.notEqual(named.home_team_name, named.home_team_source, 'confirmed: the team name goes in');
  const started = { ...tour, knockout_started_at: '2026-10-04T00:00:00Z' };
  assert.equal(knockoutLockReason(semi(), started, ms), null, 'started: semi open');
  assert.match(knockoutLockReason(final(), started, ms)!, /Waiting for M#/, 'final waits for both semis');
  const semis = ms.filter(m => m.tournament_stage === 'semi_final');
  finish(semis[0].id);
  assert.match(knockoutLockReason(final(), started, ms)!, /Waiting for M#/, 'final waits for the second semi');
  finish(semis[1].id);
  assert.equal(knockoutLockReason(final(), started, ms), null, 'both semis done: final open');
  assert.equal(knockoutStarted(tour, ms), true, 'a played knockout game counts as started (older tournaments)');
  // A game already under way is never locked
  assert.equal(knockoutLockReason({ ...final(), status: 'live' }, tour, ms.map(m => m.tournament_stage === 'semi_final' ? { ...m, status: 'upcoming' } : m)), null);
}

// Game length per stage: group games 2 x 10, knockout 2 x 15; knockout empty = the group length
{
  const tour = {
    id: 't-len', club_id: 'c', name: 'Cup', slug: 'cup', season: '2026', format: 'group_knockout', status: 'draft',
    points_win: 3, points_draw: 1, points_loss: 0, group_count: 2, teams_advancing_per_group: 2, has_third_place_match: false,
    start_date: '2026-11-28T08:00:00', half_minutes: 10, ko_half_minutes: 15,
  } as Tournament;
  const teams: TournamentParticipant[] = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, tournament_id: 't-len', team_type: 'external' as const, name: `T${i}`, short_name: `T${i}`, logo_url: '' }));
  const ms = buildTiesheet(tour, teams).matches;
  assert.ok(ms.filter(m => m.tournament_stage === 'group').every(m => m.half_minutes === 10), 'group games 2 x 10');
  assert.ok(ms.filter(m => m.tournament_stage !== 'group').every(m => m.half_minutes === 15), 'knockout games 2 x 15');
  assert.ok(buildTiesheet({ ...tour, ko_half_minutes: null }, teams).matches.every(m => m.half_minutes === 10), 'knockout empty = group length');
  assert.ok(buildTiesheet({ ...tour, half_minutes: null, ko_half_minutes: null }, teams).matches.every(m => m.half_minutes === undefined), 'nothing set: the usual 2 x 45');
  assert.equal(tournamentHalfMinutes({ half_minutes: null, ko_half_minutes: 20 }, 'final'), 20, 'knockout-only cup');
  const withFinal = buildTiesheet({ ...tour, final_half_minutes: 20 }, teams).matches;
  assert.ok(withFinal.find(m => m.tournament_stage === 'final')!.half_minutes === 20, 'final 2 x 20');
  assert.ok(withFinal.filter(m => m.tournament_stage === 'semi_final').every(m => m.half_minutes === 15), 'semis stay 2 x 15');

  // Form column in play order: same date, the kick-off time decides (round 2 played first here)
  const g = (id: string, home: string, away: string, time: string, round: number, hs: number, as: number) =>
    ({ id, tournament_id: 't-len', tournament_stage: 'group', tournament_group: 'Group A', tournament_round: round, match_date: '2026-11-28', match_time: time, home_team_name: home, away_team_name: away, status: 'completed', home_score: hs, away_score: as } as Match);
  const parts = ['A', 'B', 'C'].map(n => ({ id: n, tournament_id: 't-len', team_type: 'external' as const, name: n, group: 'A' }));
  const table = computeStandings([g('1', 'A', 'B', '10:30', 1, 0, 1), g('2', 'A', 'C', '08:00', 2, 2, 0)], parts as TournamentParticipant[], { group: 'A' });
  assert.deepEqual(table.find(r => r.name === 'A')!.form, ['W', 'L'], 'form follows kick-off time');
}
console.log('tournament engine: game length + form order OK');

// Seeds are optional: hand-set seeds lead the draw, nobody gets a made-up seed, no "Seed #N" on the bracket
{
  const cup = { id: 't-seed', club_id: 'c', name: 'Cup', season: '2026', format: 'knockout', status: 'draft', points_win: 3, points_draw: 1, points_loss: 0, start_date: '2026-12-01T09:00:00Z', end_date: '2026-12-01T17:00:00Z' } as Tournament;
  const teams = ['A', 'B', 'C', 'D'].map((n, i) => ({ id: n, tournament_id: 't-seed', team_type: 'external' as const, name: n, short_name: n, logo_url: '', seed: n === 'C' ? 1 : undefined, _i: i }));
  const sheet = buildTiesheet(cup, teams);
  assert.equal(sheet.participants[0].name, 'C', 'seed 1 goes first');
  assert.deepEqual(sheet.participants.map(p => p.seed ?? null), [1, null, null, null], 'no invented seeds');
  assert.ok(sheet.matches.every(m => !m.home_team_source?.startsWith('Seed') && !m.away_team_source?.startsWith('Seed')), 'no seed labels');
  const mixed = shuffleUnseeded(teams);
  assert.deepEqual(mixed.map(t => t.name).sort(), ['A', 'B', 'C', 'D'], 'shuffle keeps every team');
}
console.log('tournament engine: optional seeds OK');

{
  // Run sheet on the day: late pitches, pushing a pitch back, rest between games
  const g = (id: string, time: string, pitch: string, home: string, away: string, extra: Partial<Match> = {}) =>
    ({ id, match_date: '2026-11-30', match_time: time, pitch_label: pitch, home_team_name: home, away_team_name: away, status: 'upcoming', half_minutes: 10, current_minute: 0, ...extra }) as Match;
  const at = (hhmm: string) => slotTime({ match_date: '2026-11-30', match_time: hhmm });
  assert.equal(addToTime('10:55:00', 8), '11:03');
  assert.equal(addToTime('23:58', 5), '00:03');
  const games = [
    g('a', '10:30', 'Pitch 1', 'A', 'B', { status: 'live', period: 'first_half', current_minute: 13, period_started_at: new Date(at('10:30') + 12 * 60000).toISOString() }),
    g('b', '10:30', 'Pitch 2', 'C', 'D', { status: 'live', period: 'first_half', current_minute: 1, period_started_at: new Date(at('10:38')).toISOString() }),
    g('c', '10:30', 'Pitch 3', 'E', 'F'),
    g('d', '10:55', 'Pitch 2', 'A', 'C'),
    g('e', '11:20', 'Pitch 2', 'B', 'D'),
    g('f', '10:55', 'Pitch 1', 'E', 'B'),
  ];
  const late = pitchDelays(games, at('10:42'));
  assert.deepEqual(late.map(l => [l.pitch, l.minutes, l.started]), [['Pitch 2', 8, true], ['Pitch 3', 12, false]], 'on-time pitch 1 left out');
  assert.deepEqual(pushBackPitch(games, games[1], 8), [{ id: 'd', match_time: '11:03' }, { id: 'e', match_time: '11:28' }], 'only later games on that pitch');
  assert.deepEqual(pushBackPitch(games, games[2], 12).map(c => c.id), ['c'], 'a game not yet kicked off moves itself');
  // A plays 10:30 (20 min) then 10:55: 5 minutes; B plays 10:30, 10:55, 11:20
  assert.deepEqual(teamBreaks(games).slice(0, 2), [{ team: 'A', minutes: 5 }, { team: 'B', minutes: 5 }]);
}
console.log('tournament engine: run sheet on the day OK');

// Game day: the draw is made and the first game's date has come, even while the cup still says Draft
{
  const noon = new Date(2026, 11, 6, 12).getTime();
  assert.equal(isGameDay([{ match_date: '2026-12-06', status: 'upcoming' }], noon), true);
  assert.equal(isGameDay([{ match_date: '2026-12-07', status: 'upcoming' }], noon), false);
  assert.equal(isGameDay([{ match_date: '2026-12-05', status: 'cancelled' }], noon), false);
  assert.equal(isGameDay([], noon), false);
}

// Live vs official standings + mathematical Q/E qualification status
{
  const parts = ['A', 'B', 'C', 'D'].map((name, i) => ({
    id: `q${i}`, tournament_id: 'tq', team_type: 'external', name, short_name: name, group: 'A',
  })) as TournamentParticipant[];
  const ms = [
    // Round 1 & 2 completed: A has 6 pts, B has 4 pts, C has 1 pt, D has 0 pts
    { id: '1', tournament_id: 'tq', tournament_stage: 'group', tournament_group: 'Group A', status: 'completed', home_team_name: 'A', away_team_name: 'C', home_score: 2, away_score: 0 },
    { id: '2', tournament_id: 'tq', tournament_stage: 'group', tournament_group: 'Group A', status: 'completed', home_team_name: 'B', away_team_name: 'D', home_score: 2, away_score: 0 },
    { id: '3', tournament_id: 'tq', tournament_stage: 'group', tournament_group: 'Group A', status: 'completed', home_team_name: 'A', away_team_name: 'D', home_score: 1, away_score: 0 },
    { id: '4', tournament_id: 'tq', tournament_stage: 'group', tournament_group: 'Group A', status: 'completed', home_team_name: 'B', away_team_name: 'C', home_score: 1, away_score: 1 },
    // Round 3: A vs B live (0-0), C vs D upcoming
    { id: '5', tournament_id: 'tq', tournament_stage: 'group', tournament_group: 'Group A', status: 'live', home_team_name: 'A', away_team_name: 'B', home_score: 0, away_score: 0 },
    { id: '6', tournament_id: 'tq', tournament_stage: 'group', tournament_group: 'Group A', status: 'upcoming', home_team_name: 'C', away_team_name: 'D', home_score: 0, away_score: 0 },
  ] as Match[];

  const official = computeStandings(ms, parts, { group: 'A', includeLive: false });
  assert.equal(official.find(s => s.name === 'A')!.points, 6, 'official ignores live draw');
  assert.equal(official.find(s => s.name === 'B')!.points, 4);

  const officialQual = computeQualificationStatus(official, ms, 2, { group: 'A', includeLive: false });
  // Official: A has 6 (C max 4, D max 3) => A is strictly Q; D max 3 < B(4) and A(6) => D is strictly E; B(4) could tie C(max 4) => not yet Q
  assert.equal(officialQual.get('A'), 'Q');
  assert.equal(officialQual.get('D'), 'E');
  assert.equal(officialQual.get('B'), undefined);
  assert.equal(officialQual.get('C'), undefined);

  const live = computeStandings(ms, parts, { group: 'A', includeLive: true });
  assert.equal(live.find(s => s.name === 'A')!.points, 7, 'live includes 0-0 draw');
  assert.equal(live.find(s => s.name === 'B')!.points, 5);
  const liveQual = computeQualificationStatus(live, ms, 2, { group: 'A', includeLive: true });
  // With live draw, B has 5 pts and C max is 4 => both A and B are Q, both C and D are E
  assert.equal(liveQual.get('A'), 'Q');
  assert.equal(liveQual.get('B'), 'Q');
  assert.equal(liveQual.get('C'), 'E');
  assert.equal(liveQual.get('D'), 'E');
}
console.log('tournament engine: live standings & qualification status OK');

// Hand-picked knockout sides: open before the groups finish, and results never replace them
{
  const t = { id: 'pick', club_id: 'c', name: 'Pick Cup', slug: 'pick', season: '2026', format: 'group_knockout', status: 'draft',
    points_win: 3, points_draw: 1, points_loss: 0, group_count: 2, teams_advancing_per_group: 2, has_third_place_match: false, start_date: '2026-10-03' } as Tournament;
  const parts = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, tournament_id: 'pick', team_type: 'internal', name: `P${i}`, short_name: `P${i}`, logo_url: '' })) as TournamentParticipant[];
  const res = buildTiesheet(t, parts);
  const tour = { ...t, ...res.tournamentUpdates, knockout_started_at: null } as unknown as Tournament;
  const [s1, s2] = res.matches.filter(m => m.tournament_stage === 'semi_final');
  let ms = res.matches.map(m => m.id === s1.id ? { ...m, home_team_source: PICKED_SOURCE, home_team_name: 'P7', away_team_source: PICKED_SOURCE, away_team_name: 'P6' } : m);
  const fin = () => ms.find(m => m.tournament_stage === 'final')!;
  assert.equal(knockoutLockReason(ms.find(m => m.id === s1.id)!, tour, ms), null, 'both sides picked: open while group games are left');
  assert.match(knockoutLockReason(ms.find(m => m.id === s2.id)!, tour, ms)!, /group game/, 'table-place semi still waits');
  // The final's away side picked by hand; the picked semi is played
  ms = ms.map(m => m.id === fin().id ? { ...m, away_team_source: PICKED_SOURCE, away_team_name: 'P0' } : m);
  ms = resolveTournament(ms.map(m => m.id === s1.id ? { ...m, status: 'completed', home_score: 1, away_score: 0 } : m), tour, res.participants);
  assert.equal(ms.find(m => m.id === s1.id)!.home_team_name, 'P7', 'resolving keeps the picked team');
  assert.equal(s1.next_match_slot || 'home', 'home');
  assert.equal(fin().home_team_name, 'P7', 'the picked team\'s win carries on');
  // Every group game played later: picks stay put
  ms = resolveTournament(ms.map(m => m.tournament_stage === 'group' ? { ...m, status: 'completed', home_score: 2, away_score: 0 } : m), { ...tour, knockout_started_at: '2026-10-04T00:00:00Z' } as Tournament, res.participants);
  assert.equal(ms.find(m => m.id === s1.id)!.away_team_name, 'P6');
  assert.equal(fin().away_team_name, 'P0', 'a picked final side stays when results come in');
}

// "We don't have the score": group games saved as no result, knockout games as winner only
{
  const t = { id: 'nr', club_id: 'c', name: 'NR Cup', format: 'group_knockout', match_format: '7v7', status: 'ongoing',
    points_win: 3, points_draw: 1, points_loss: 0, group_count: 2, teams_advancing_per_group: 2, has_third_place_match: true, start_date: '2026-10-03' } as unknown as Tournament;
  const parts = Array.from({ length: 8 }, (_, i) => ({ id: `n${i}`, tournament_id: 'nr', team_type: 'internal', name: `N${i}`, short_name: `N${i}`, logo_url: '', seed: i + 1 })) as TournamentParticipant[];
  const res = buildTiesheet(t, parts);
  const tour = { ...t, ...res.tournamentUpdates, knockout_started_at: '2026-10-03T05:00:00Z' } as unknown as Tournament;
  const groupA = res.matches.filter(m => m.tournament_group === 'Group A');
  // One real result in each group, the rest skipped
  let ms = res.matches.map(m => (m.tournament_stage || 'group') !== 'group' ? m
    : m.id === groupA[0].id || m.id === res.matches.find(x => x.tournament_group === 'Group B')!.id
      ? { ...m, status: 'completed' as const, home_score: 2, away_score: 1 }
      : { ...m, status: 'cancelled' as const, home_score: 0, away_score: 0 });
  assert.equal(groupGamesLeft('nr', ms), 0, 'skipped group games count as finished');
  assert.ok(isSettled(ms.find(m => m.status === 'cancelled')!));
  const tableA = computeStandings(ms.filter(m => m.tournament_group === 'Group A'), res.participants, { group: 'A' });
  assert.equal(tableA.reduce((n, r) => n + r.played, 0), 2, 'a skipped game is not a 0-0: only the one real game is counted');
  assert.equal(tableA.find(r => r.name === groupA[0].home_team_name)!.points, 3);
  assert.equal(sideMark(ms.find(m => m.status === 'cancelled')!, 'home'), '', 'no score shown for a skipped game');
  ms = resolveTournament(ms, tour, res.participants);
  const semis = ms.filter(m => m.tournament_stage === 'semi_final');
  assert.ok(semis.every(m => m.home_team_name !== 'TBD' && !m.home_team_name.startsWith('1st')), 'groups finished by skipping still fill the semis');
  // Semi 1 decided with only the winner (away side)
  const s1 = semis[0];
  ms = resolveTournament(ms.map(m => m.id === s1.id ? { ...m, status: 'completed' as const, home_score: 0, away_score: 0, winner_side: 'away' as const } : m), tour, res.participants);
  const done = ms.find(m => m.id === s1.id)!;
  assert.ok(isWinnerOnly(done), 'level, no pens, a winner: winner only');
  assert.equal(done.winner_side, 'away', 'resolving keeps the picked winner');
  const fin = ms.find(m => m.tournament_stage === 'final')!;
  assert.ok([fin.home_team_name, fin.away_team_name].includes(s1.away_team_name), 'the winner goes into the final');
  const third = ms.find(m => m.tournament_stage === 'third_place')!;
  assert.ok([third.home_team_name, third.away_team_name].includes(s1.home_team_name), 'the loser goes to the third-place game');
  assert.equal(scoreLine(done), `${s1.away_team_name} through`);
  assert.equal(sideMark(done, 'away'), '✓');
  // A real 0-0 group draw is never winner only, and a knockout game with penalties isn't either
  assert.equal(isWinnerOnly({ ...done, tournament_stage: 'group' }), false);
  assert.equal(isWinnerOnly({ ...done, home_penalty_score: 4, away_penalty_score: 5 }), false);
  // Without a winner a level knockout game sends nobody through
  ms = resolveTournament(ms.map(m => m.id === s1.id ? { ...m, winner_side: undefined } : m), tour, res.participants);
  const fin2 = ms.find(m => m.tournament_stage === 'final')!;
  assert.ok(![fin2.home_team_name, fin2.away_team_name].includes(s1.away_team_name), 'no winner, nobody moves on');
}
