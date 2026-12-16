import assert from 'node:assert/strict';
import { computeStandings } from './tournament-engine';
import { tournamentWriteup, writeupKinds, writeupPath } from './tournament-writeups';
import { tournamentStats } from './tournament-stats';
import { cupNameWithAge } from './hosted-tournaments';
import type { Match, MatchEvent, TournamentParticipant } from './supabase/types';

// Four teams, two groups of two (one goes through), then the final
const teams = ['Sherpa FC', 'Everest Rovers', 'Kathmandu Lions', 'Pokhara City'].map((name, i) => ({ id: `p${i}`, tournament_id: 't', team_type: 'external', name, short_name: '', logo_url: '', group: i < 2 ? 'A' : 'B' })) as TournamentParticipant[];
let n = 0;
const game = (h: number, a: number, hs: number, as: number, stage: Match['tournament_stage'] = 'group', status: Match['status'] = 'completed', extra: Partial<Match> = {}) => ({
  id: `m${++n}`, tournament_id: 't', tournament_stage: stage, tournament_group: stage === 'group' ? `Group ${teams[h].group}` : undefined,
  home_team_name: teams[h].name, away_team_name: teams[a].name, home_score: hs, away_score: as, status, match_date: '2026-11-29', match_time: `1${n}:00`, ...extra,
}) as Match;
const ev = (match: string, side: 'home' | 'away', player: string, minute: number, type: MatchEvent['event_type'] = 'goal') =>
  ({ id: `${match}${minute}`, match_id: match, club_id: 'c', minute, team_side: side, player_name: player, event_type: type }) as MatchEvent;

const groups = [game(0, 1, 3, 0), game(2, 3, 1, 1)];
const finalUpcoming = game(0, 2, 0, 0, 'final', 'upcoming', { pitch_label: 'Pitch 1' });
const events = [
  ev('m1', 'home', 'Dawa Sherpa', 4), ev('m1', 'home', 'Dawa Sherpa', 20), ev('m1', 'home', 'Sherpa FC Player', 30),
  ev('m2', 'home', 'Rajan Shrestha', 10), ev('m2', 'away', 'Hari Pun', 12, 'penalty'),
];
const src = (matches: Match[], extra = {}) => ({
  tournament: { name: 'Harbour Cup', format: 'group_knockout' as const, venue: 'Bankstown Oval', teams_advancing_per_group: 1, player_of_tournament_name: null },
  matches, events, participants: teams,
  standings: (g?: string) => computeStandings(matches, teams, { group: g, lotSeed: 't' }),
  sponsors: [], matchHref: (m: Match) => `/c/match/${m.id}`, teamHref: (t: string) => `/c/t?team=${t}`, ...extra,
});

// Before the groups are done: nothing written
assert.deepEqual(writeupKinds([{ ...groups[0], status: 'live' }, groups[1], finalUpcoming]), []);
assert.deepEqual(writeupKinds([...groups, finalUpcoming]), ['group-stage']);
assert.equal(tournamentWriteup('final', src([...groups, finalUpcoming])), null);

const g = tournamentWriteup('group-stage', src([...groups, finalUpcoming]))!;
assert.equal(g.headline, 'Sherpa FC and Kathmandu Lions top the groups at the Harbour Cup');
assert.equal(g.lead, 'The group stage of the Harbour Cup is over: two games and five goals at Bankstown Oval on Sunday 29 November. Sherpa FC won Group A and Kathmandu Lions won Group B, level on points with Pokhara City.');
assert.equal(g.paragraphs[0], '[Sherpa FC](/c/t?team=Sherpa FC) won Group A with three points from one win. Everest Rovers is out. The biggest win in the group was Sherpa FC\'s [3-0](/c/match/m1) against Everest Rovers.');
// The one-tap "Sherpa FC Player" goal has no scorer
assert.equal(g.paragraphs[2], 'Dawa Sherpa of Sherpa FC leads the scoring with two goals, ahead of Hari Pun of Pokhara City on one.');
assert.equal(g.paragraphs[3], 'The final is Sherpa FC v Kathmandu Lions at 1:00 pm on Pitch 1.');

// The final: decided on penalties, told goal by goal
const fin = { ...finalUpcoming, status: 'completed', home_score: 1, away_score: 1, home_penalty_score: 4, away_penalty_score: 3, winner_side: 'home' } as Match;
const finEvents = [...events, ev(fin.id, 'away', 'Rajan Shrestha', 5), ev(fin.id, 'home', 'Dawa Sherpa', 18)];
const done = [...groups, fin];
assert.deepEqual(writeupKinds(done), ['group-stage', 'final', 'round-up']);
const f = tournamentWriteup('final', { ...src(done), events: finEvents })!;
assert.equal(f.headline, 'Sherpa FC win the Harbour Cup on penalties');
assert.equal(f.lead, '[Sherpa FC](/c/t?team=Sherpa FC) won the Harbour Cup at Bankstown Oval on Sunday 29 November. They beat Kathmandu Lions 4-3 on penalties after the final ended [1-1](/c/match/m3).');
assert.equal(f.paragraphs[0], 'Rajan Shrestha opened the scoring for Kathmandu Lions after 5 minutes. Dawa Sherpa levelled for Sherpa FC on 18 minutes. The game went to penalties.');
assert.equal(f.paragraphs[1], 'They took three points in Group A: a 3-0 win over Everest Rovers.');
assert.equal(f.paragraphs[2], 'Kathmandu Lions took one point in Group B: a 1-1 draw with Pokhara City.');

// The round-up ends with the thank-yous: main sponsor first, officials unnamed, every team
const r = tournamentWriteup('round-up', { ...src(done), events: finEvents, sponsors: [{ name: 'Momo House', placement: 'list' }, { name: 'Yeti Travel', placement: 'title' }] })!;
assert.equal(r.headline, 'The Harbour Cup round-up');
assert.equal(r.lead, '[Sherpa FC](/c/t?team=Sherpa FC) won the Harbour Cup at Bankstown Oval on Sunday 29 November. Four teams took part, and the final against Kathmandu Lions finished 1-1 before Sherpa FC won the shoot-out 4-3.');
assert.equal(r.paragraphs.at(-1), 'Thank you to Yeti Travel, who presented the Harbour Cup, and to Momo House for their support. Thank you also to the referees and match officials, and to the four teams who came to play: Sherpa FC, Everest Rovers, Kathmandu Lions and Pokhara City.');
assert.ok(r.paragraphs.includes('Four teams finished without a card.'));
assert.ok(r.paragraphs.some(p => p.includes('Dawa Sherpa of Sherpa FC finished top scorer with three goals.')));

// A comeback in the final is in the headline
const comeback = { ...finalUpcoming, status: 'completed', home_score: 2, away_score: 1 } as Match;
const cbEvents = [ev(comeback.id, 'away', 'Rajan Shrestha', 5), ev(comeback.id, 'home', 'Dawa Sherpa', 18), ev(comeback.id, 'home', 'Dawa Sherpa', 40)];
assert.equal(tournamentWriteup('final', { ...src([...groups, comeback]), events: cbEvents })!.headline, 'Sherpa FC win the Harbour Cup from behind');

// A cup like Fewa FC's: knockout games saved with only who went through, a 0-0 final on penalties,
// prizes from the cup's Prizes list and awards typed on the Awards card
{
  n = 100;
  const t4 = ['Real Myagdi', 'Beni FC', 'Club Nepal', 'Hamro FC'].map((name, i) => ({ id: `q${i}`, tournament_id: 't', team_type: 'external', name, short_name: '', logo_url: '', group: null })) as unknown as TournamentParticipant[];
  const ko = (h: number, a: number, stage: Match['tournament_stage'], extra: Partial<Match>) => ({
    id: `k${++n}`, tournament_id: 't', tournament_stage: stage, home_team_name: t4[h].name, away_team_name: t4[a].name, home_score: 0, away_score: 0,
    status: 'completed', match_date: '2026-12-13', match_time: '14:30', pitch_label: 'Pitch 1', ...extra,
  }) as Match;
  const ms = [ko(0, 3, 'semi_final', { home_penalty_score: 5, away_penalty_score: 4 }), ko(2, 1, 'semi_final', { winner_side: 'away' }),
    ko(1, 0, 'final', { match_time: '15:35', home_penalty_score: 1, away_penalty_score: 3 })];
  const prizes = [{ label: 'Winner', prize: '$6,000' }, { label: 'Runner-up', prize: '$2,500' }, { label: 'Best Player of the Tournament', prize: '$150 & Trophy' },
    { label: 'Man of the Final', prize: 'Trophy', winner: 'Ram Gurung', team: 'Real Myagdi' }, { label: 'Best Goalkeeper', prize: 'Trophy', winner: 'Hari Thapa', team: 'Beni FC' },
    { label: 'Fair Play Team', prize: 'Trophy', team: 'Club Nepal' }, { label: 'Highest Scorer', prize: 'Trophy' }];
  const fs = { tournament: { name: 'Barahi Cup All Age', format: 'knockout' as const, venue: 'Rydalmere Park', teams_advancing_per_group: 1, player_of_tournament_name: 'Sita Rai', prizes },
    matches: ms, events: [], participants: t4, standings: () => [], sponsors: [], matchHref: (m: Match) => `/m/${m.id}`, teamHref: () => '#' };
  const sf = tournamentWriteup('semi-finals', fs)!;
  assert.equal(sf.lead, 'Real Myagdi and Beni FC won their semi-finals at Rydalmere Park on Sunday 13 December.');
  assert.deepEqual(sf.paragraphs, ['Real Myagdi beat Hamro FC 5-4 on penalties after a [0-0](/m/k101) draw on Pitch 1.', 'Beni FC beat Club Nepal on Pitch 1 to go through.',
    'The winners take home $6,000 and the runners-up $2,500.']);
  const fin = tournamentWriteup('final', fs)!;
  assert.equal(fin.headline, 'Real Myagdi win the Barahi Cup All Age on penalties');
  assert.equal(fin.lead, '[Real Myagdi](#) won the Barahi Cup All Age at Rydalmere Park on Sunday 13 December. They beat Beni FC 3-1 on penalties after the final ended [0-0](/m/k103).');
  assert.deepEqual(fin.paragraphs, [
    'The final kicked off at 3:35 pm on Pitch 1 and stayed goalless, so it went to penalties.',
    'On the way, they beat Hamro FC 5-4 on penalties after a 0-0 draw in the semi-finals.',
    'Beni FC reached the final by beating Club Nepal in the semi-finals.',
    'Ram Gurung of Real Myagdi was named Man of the Final.',
    'Sita Rai was named Best Player of the Tournament and takes $150 & Trophy.',
    'The win is worth $6,000 to Real Myagdi. Beni FC take $2,500 as runners-up.']);
  const ru = tournamentWriteup('round-up', fs)!;
  assert.equal(ru.factsTitle, 'Awards');
  // No goal totals: two games have no score saved. Highest Scorer has no name yet, so it stays out
  assert.ok(!ru.paragraphs.some(p => p.includes('goal')));
  assert.ok(ru.paragraphs.includes('The other awards went to Hari Thapa of Beni FC as Best Goalkeeper and Club Nepal as Fair Play Team.'));
  assert.deepEqual(ru.facts.map(x => `${x.label}: ${x.value}`).slice(0, 6), ['Champions: Real Myagdi ($6,000)', 'Runners-up: Beni FC ($2,500)',
    'Best Player of the Tournament: Sita Rai', 'Man of the Final: Ram Gurung of Real Myagdi', 'Best Goalkeeper: Hari Thapa of Beni FC', 'Fair Play Team: Club Nepal']);
}

// Games saved as UTC times are dated in the club's time zone: 13:30 UTC on 28 Nov is Sunday 29 Nov in Sydney
const utcDone = done.map(m => ({ ...m, match_date: '2026-11-28T13:30:00.000Z' }));
assert.ok(tournamentWriteup('round-up', { ...src(utcDone), events: finEvents, zone: 'Australia/Sydney' })!.lead.includes("on Sunday 29 November."));
assert.ok(tournamentWriteup('round-up', { ...src(utcDone), events: finEvents, zone: 'Australia/Perth' })!.lead.includes("on Saturday 28 November."));

// Junior names shortened everywhere a player is named
const j = tournamentWriteup('final', { ...src(done), events: finEvents, showName: (x: string) => x.split(' ')[0] + ' ' + x.split(' ')[1][0] + '.' })!;
assert.ok(j.paragraphs[0].startsWith('Rajan S. opened the scoring'));

// Stats
const st = tournamentStats(done, finEvents, teams);
assert.equal(st.played, 3);
assert.equal(st.goals, 7);
assert.equal(st.shootouts, 1);
assert.equal(st.unnamed, 1);
assert.deepEqual(st.scorers.map(x => [x.name, x.goals, x.pens]), [['Dawa Sherpa', 3, 0], ['Rajan Shrestha', 2, 0], ['Hari Pun', 1, 1]]);
assert.equal(st.biggestWin?.id, 'm1');
assert.equal(st.mostGoals, null); // the 3-0 is also the most goals in a game
assert.deepEqual(st.unbeaten.sort(), ['Pokhara City', 'Sherpa FC']);
assert.equal(st.fastest?.minute, 4);
assert.equal(st.cleanSheets?.teams.join(), 'Sherpa FC');

// Write-ups sit under the cup's readable address once it has one (id before the slug migration)
assert.equal(writeupPath('ancc', { id: 't1', slug: 'dashain-cup-2026', previous_slugs: [] }, 'final'), '/ancc/tournaments/dashain-cup-2026/news/final');
assert.equal(writeupPath('ancc', { id: 't1' }, 'final'), '/ancc/tournaments/t1/news/final');

// The age group goes with the cup's name, so two age groups' winners aren't mixed up
assert.equal(cupNameWithAge({ name: '7th Barahi Cup', age_group: 'Veterans 35+' }), '7th Barahi Cup Veterans 35+');
assert.equal(cupNameWithAge({ name: 'Barahi Cup U11', age_group: 'u11' }), 'Barahi Cup U11');
assert.equal(cupNameWithAge({ name: 'Barahi Cup', age_group: null }), 'Barahi Cup');

console.log('tournament-writeups ok');
