import assert from 'node:assert/strict';
import { previewReady, tournamentPreview, type PreviewSource } from './tournament-preview';
import { writeupKinds } from './tournament-writeups';
import type { Match, Tournament, TournamentParticipant } from './supabase/types';

const names = ['Northside Rovers FC', 'Hills Spurs', 'Bayside United', 'Cherrybrook Lions', 'Hornsby Valley FC', 'Westlake FC'];
const team = (name: string, i: number, group?: string) => ({ id: `p${i}`, tournament_id: 't', team_type: 'external', name, group }) as TournamentParticipant;
const cup = { id: 't', club_id: 'c', name: 'Northside Summer Cup', season: '2026/27', format: 'group_knockout', status: 'draft', start_date: '2027-01-23', teams_advancing_per_group: 2 } as Tournament;
const src = (extra: Partial<PreviewSource> = {}, t: Partial<Tournament> = {}): PreviewSource => ({
  tournament: { ...cup, ...t }, hostName: 'Northside Rovers FC', hostHref: '/northside', participants: names.slice(0, 4).map((n, i) => team(n, i)),
  matches: [], sponsors: [], teamHref: n => `/t?team=${n}`, ...extra,
});

// Needs a date and 4 teams
assert.equal(previewReady(cup, 3), false);
assert.equal(previewReady({ start_date: '' }, 8), false);
assert.equal(previewReady(cup, 4), true);
assert.equal(tournamentPreview(src({ participants: names.slice(0, 3).map((n, i) => team(n, i)) })), null);
assert.deepEqual(writeupKinds([], true), ['preview']);

// Early version: no draw, no ground, no fee. Missing parts drop out, nothing says TBC
const early = tournamentPreview(src())!;
assert.equal(early.headline, 'Northside Summer Cup 2027 preview: Saturday 23 January');
assert.equal(early.lead, 'The Northside Summer Cup 2027 is a one-day football tournament hosted by [Northside Rovers FC](/northside). It\'s on Saturday 23 January 2027. Four teams have entered so far.');
assert.deepEqual(early.sections.map(s => s.q), ['Who\'s playing in the Northside Summer Cup 2027?']);
assert.ok(early.coming.some(c => !c.done));
assert.ok(!JSON.stringify(early).includes('TBC'));

// Only the host's side has a group: the draw hasn't happened, so never "one group of one"
const halfDrawn = tournamentPreview(src({ participants: names.map((n, i) => team(n, i, i === 0 ? 'A' : undefined)) }))!;
assert.ok(halfDrawn.lead.endsWith('Six teams have entered so far.'), halfDrawn.lead);
assert.ok(halfDrawn.sections[0].paragraphs[0].includes('Westlake FC'), 'every team is listed');
assert.ok(halfDrawn.coming.some(c => c.label === 'Groups' && !c.done));

// Full version: groups, kick-offs, final, ground, fee, sponsors
const six = names.map((n, i) => team(n, i, i < 3 ? 'A' : 'B'));
const g = (h: number, a: number, time: string, extra: Partial<Match> = {}) =>
  ({ id: `m${h}${a}`, tournament_id: 't', tournament_stage: 'group', tournament_group: six[h].group, home_team_name: names[h], away_team_name: names[a], home_score: 0, away_score: 0, status: 'upcoming', match_date: '2027-01-23', match_time: time, ...extra }) as Match;
const full = tournamentPreview(src({
  participants: six,
  matches: [g(0, 1, '08:30', { pitch_label: 'Pitch 1' }), g(3, 4, '08:30', { pitch_label: 'Pitch 2' }), g(1, 2, '09:00'),
    { ...g(0, 3, '16:10'), id: 'f', tournament_stage: 'final', home_team_name: 'Winner SF1', away_team_name: 'Winner SF2', pitch_label: 'Pitch 1' } as Match,
    { ...g(0, 3, '14:00'), id: 's', tournament_stage: 'semi_final', home_team_name: 'Winner A', away_team_name: 'Runner-up B' } as Match],
  sponsors: [{ name: 'Pennant Hills Plumbing', placement: 'title' }, { name: 'Kicks Sports Store', placement: 'list' }],
  ground: { id: 'g', name: 'Rofe Park', suburb: 'Hornsby Heights', state: 'NSW', postcode: '2077', address: 'Galston Rd', parking: 'Car park off the main gate', council_key: null } as unknown as PreviewSource['ground'],
  groundHref: '/grounds/hornsby-heights/rofe-park',
}, { entry_fee_cents: 18000, entry_deadline: '2027-01-15', half_minutes: 12, pitches: 2, venue: 'Rofe Park' }))!;
assert.equal(full.headline, 'Northside Summer Cup 2027 preview: 6 teams at Rofe Park, Hornsby Heights on 23 January');
assert.ok(full.lead.includes('at [Rofe Park](/grounds/hornsby-heights/rofe-park), Hornsby Heights NSW.'));
assert.ok(full.lead.endsWith('Six teams play in two groups of three, with the first games at 8:30 am and the final at 4:10 pm.'), full.lead);
assert.equal(full.firstGames.length, 2);
const qs = full.sections.map(s => s.q);
assert.deepEqual(qs, [
  'Who\'s playing in the Northside Summer Cup 2027?', 'How does the Northside Summer Cup 2027 work?', 'What time does the Northside Summer Cup 2027 start?',
  'How do you get to Rofe Park?', 'How much does it cost to enter the Northside Summer Cup 2027?', 'Who sponsors the Northside Summer Cup?',
]);
// Each answer names the cup in full, so it reads on its own when quoted
assert.ok(full.sections.find(s => s.q.startsWith('What time'))!.paragraphs[0].startsWith('The first games of the Northside Summer Cup 2027 kick off at 8:30 am'));
assert.equal(full.sections.at(-1)!.paragraphs[0], 'Pennant Hills Plumbing presents the Northside Summer Cup 2027. Kicks Sports Store also sponsors it.');
assert.deepEqual(full.coming, []);
// House rules: no dashes, no opinion words
for (const w of ['—', '–', 'exciting', 'thrilling', 'huge', 'must-see']) assert.ok(!JSON.stringify(full).includes(w), w);

// "an all-age", never "a All Age"
assert.ok(tournamentPreview(src({}, { age_group: 'All Age', end_date: '2027-01-24' }))!.lead.includes('is an all-age football tournament'));
// Saved as UTC times: Sydney midnight 13 Dec is 12 Dec 13:00 UTC. Days are read in Sydney, never sliced.
const utc = tournamentPreview(src({}, { start_date: '2026-12-12T13:00:00.000Z', end_date: '2026-12-13T12:59:00.000Z' }))!;
assert.equal(utc.headline, 'Northside Summer Cup 2026 preview: Sunday 13 December');
assert.ok(utc.lead.includes("It's on Sunday 13 December 2026."), utc.lead);
assert.ok(utc.facts.some(f => f.label === 'Date' && f.value === 'Sun, 13 Dec 2026'), JSON.stringify(utc.facts));
// The club's own time zone decides the day: the same times in Perth are Saturday 12 December
const perth = tournamentPreview({ ...src({}, { start_date: '2026-12-12T13:00:00.000Z', end_date: '2026-12-12T15:00:00.000Z' }), zone: 'Australia/Perth' })!;
assert.ok(perth.lead.includes("It's on Saturday 12 December 2026."), perth.lead);
console.log('tournament-preview checks passed');
