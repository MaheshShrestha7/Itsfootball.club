// Self-check for training by team. Run: npx esbuild lib/training.check.ts --bundle --platform=node --log-level=warning | node
import assert from 'node:assert/strict';
import { attendanceRows, nameMatches, otherPlayers, sessionSquad } from './training';

const m = (id: string, full_name: string, o = {}) => ({ id, club_id: 'c', full_name, role: 'Player', roles: ['Player'], status: 'active', membership_status: 'approved', ...o }) as any;
const members = [m('a', 'Zoe Khan'), m('b', 'Ava Lee'), m('c', 'Finn Lee'), m('d', 'Old Boy', { status: 'alumni' }), m('e', 'Coach', { role: 'Coach', roles: ['Coach'] }), m('x', 'Other Club', { club_id: 'z' })];
const rows = [['u10', 'a', 'player'], ['u10', 'b', 'player'], ['u10', 'd', 'player'], ['u10', 'e', 'coach'], ['u8', 'c', 'player']].map(([team_id, member_id, team_role]) => ({ team_id, member_id, team_role, is_active: true })) as any[];
const ids = (l: any[]) => l.map(x => x.id).join('');

assert.equal(ids(sessionSquad({ club_id: 'c', team_id: 'u10' }, members, rows)), 'ba', 'the team, by name, without past players or its coach');
assert.equal(ids(sessionSquad({ club_id: 'c', team_id: null }, members, rows)), 'bca', 'whole club: every player');
assert.equal(ids(sessionSquad({ club_id: 'c', team_id: 'new' }, members, rows)), 'bca', 'a team with no squad yet');
assert.equal(ids(otherPlayers(sessionSquad({ club_id: 'c', team_id: 'u10' }, members, rows), 'c', members)), 'c');

assert.ok(nameMatches('Leo Brown', 'le') && nameMatches('Ava Lee', 'le') && nameMatches('Ava Lee', ' ava l'));
assert.ok(!nameMatches('Ella Dunn', 'le') && nameMatches('Zoë Khan', 'zoe') && nameMatches('Mia Smith-Jones', 'jon'));

const ev = (id: string, team_id: string | null) => ({ id, club_id: 'c', team_id }) as any;
const scan = (event_id: string, member_id: string, valid = true) => ({ event_id, member_id, valid, scan_type: 'event_checkin' }) as any;
const table = attendanceRows([ev('1', 'u10'), ev('2', 'u10'), ev('3', 'u8')], members, rows,
  [scan('1', 'a'), scan('2', 'a'), scan('1', 'b'), scan('2', 'b', false), scan('1', 'c'), scan('9', 'c')]);
assert.deepEqual(table.map(r => [r.member.id, r.came.size, r.expected.size]), [['a', 2, 2], ['b', 1, 2], ['c', 1, 2]], 'only counted against their own sessions and ones they came to');
