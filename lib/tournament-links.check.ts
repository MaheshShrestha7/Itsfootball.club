import assert from 'node:assert/strict';
import { asLinkedGame, gameSlug, groupInvites, type LinkInvite } from './tournament-links';
import type { Match } from './supabase/types';

const m = (home: string, away: string) => ({ id: 'm1', club_id: 'host', home_team_name: home, away_team_name: away, opponent_name: 'x', is_club_home: true } as unknown as Match);

const home = asLinkedGame(m('ANCC FC U12', 'Gorkhali XI FC'), 'ANCC FC U12', 'u12', 'gorkhali');
assert.equal(home?.is_club_home, true);
assert.equal(home?.opponent_name, 'Gorkhali XI FC', 'opponent is the other side');
assert.equal(home?.team_id, 'u12');
assert.equal(home?.hostSlug, 'gorkhali');
assert.equal(gameSlug(home!, 'ancc'), 'gorkhali', 'a game in another club\'s cup opens on the host\'s site');
assert.equal(gameSlug(m('ANCC FC', 'Sherpa FC'), 'ancc'), 'ancc');

const away = asLinkedGame(m('Sherpa FC', ' ancc fc u12 '), 'ANCC FC U12', null, 'gorkhali');
assert.equal(away?.is_club_home, false, 'away side, name match ignores case and spaces');
assert.equal(away?.opponent_name, 'Sherpa FC');

assert.equal(asLinkedGame(m('Sherpa FC', 'Himalayan United'), 'ANCC FC U12', null, 'g'), null, 'not our game');
assert.equal(asLinkedGame(m('Winner SF1', 'Winner SF2'), 'ANCC FC U12', null, 'g'), null, 'knockout slot not filled yet');
// One invitation per tournament, however many age groups the club is in
const inv = (participant_id: string, id: string, parent_id: string | null, age_group: string | null, host = 'gorkhali'): LinkInvite =>
  ({ participant_id, tournament: { id, name: 'Cup', slug: 'cup', start_date: null, venue: null, parent_id, age_group }, host: { name: host, short_name: null, slug: host, logo_url: null, primary_color: null, secondary_color: null }, team: null, club_team: null });
const grouped = groupInvites([inv('p13', 'u13', 'u9', 'Under 13s'), inv('p9', 'u9', null, 'Under 9s'), inv('px', 'other', null, null), inv('p11', 'u11', 'u9', 'Under 11s')]);
assert.equal(grouped.length, 2);
assert.deepEqual(grouped[0].map(i => i.participant_id), ['p9', 'p11', 'p13'], 'age groups of one tournament together, youngest first');
assert.deepEqual(grouped[1].map(i => i.participant_id), ['px']);
assert.equal(groupInvites([inv('a', 'u9', null, null, 'x'), inv('b', 'u9', null, null, 'y')]).length, 2, 'different hosts stay apart');
console.log('tournament-links ok');
