import assert from 'node:assert/strict';
import { cameOn, minutesOnPitch, pitchTime, subDetail, subPlayers, wasSubbedOff } from './match-subs';

const sub = (on: string, off: string, minute: number) => ({ event_type: 'sub' as const, player_name: on, detail_text: subDetail(on, off), minute });

assert.deepEqual(subPlayers(sub('Sam Lee', 'Joe Kerr', 60)), { on: 'Sam Lee', off: 'Joe Kerr' });
assert.equal(subPlayers({ event_type: 'goal', player_name: 'Sam Lee', detail_text: 'Substitution: A ON, B OFF.' }), null);
assert.equal(subPlayers({ event_type: 'sub', player_name: 'Sam Lee', detail_text: 'came on late' }), null, 'typed by hand');

// The player coming ON is not the one marked as taken off
const events = [sub('Sam Lee', 'Joe Kerr', 60)];
assert.equal(wasSubbedOff(events, 'Joe Kerr'), true);
assert.equal(wasSubbedOff(events, 'Sam Lee'), false);
assert.equal(wasSubbedOff(events, 'Joe'), false, 'whole names only');
assert.equal(cameOn(events, 'sam lee'), true);
assert.equal(cameOn(events, 'Joe Kerr'), false);

// Minutes: starter taken off at 60, sub plays the last 30, a sending-off ends a player's game
const mins = minutesOnPitch(['Joe Kerr', 'Ali Khan', 'Ben Stone'], [
  ...events,
  { event_type: 'red_card' as const, player_name: 'Ben Stone', detail_text: '', minute: 70 },
  { event_type: 'yellow_card' as const, player_name: 'Ali Khan', detail_text: '', minute: 20 },
], 90);
assert.deepEqual(mins, { 'joe kerr': 60, 'ali khan': 90, 'ben stone': 70, 'sam lee': 30 });
// A sub who is later sent off
assert.equal(minutesOnPitch([], [sub('Sam Lee', 'Joe Kerr', 60), { event_type: 'red_card' as const, player_name: 'Sam Lee', detail_text: '', minute: 80 }], 90)['sam lee'], 20);
// Rolling subs: off at 10, back at 25, off again at 40 = 25 minutes, and on the pitch in between
const rolling = [sub('Zoe Khan', 'Ava Lee', 10), sub('Ava Lee', 'Zoe Khan', 25), sub('Zoe Khan', 'Ava Lee', 40)];
assert.deepEqual(minutesOnPitch(['Ava Lee'], [...rolling].reverse(), 50), { 'ava lee': 25, 'zoe khan': 25 }, 'newest-first events too');
assert.deepEqual([...pitchTime(['Ava Lee'], rolling.slice(0, 2), 30).on], ['ava lee']);
assert.equal(wasSubbedOff(rolling.slice(0, 2), 'Ava Lee'), false, 'came back on');
assert.equal(wasSubbedOff(rolling, 'Ava Lee'), true);
// Two subs in the same minute, handed over out of order: they count in the order they were logged
const sameMinute = [{ ...sub('Zoe Khan', 'Ava Lee', 12), created_at: '2026-12-22T00:00:01Z' }, { ...sub('Ava Lee', 'Zoe Khan', 12), created_at: '2026-12-22T00:00:09Z' }];
assert.equal(minutesOnPitch(['Ava Lee'], [...sameMinute].reverse(), 50)['ava lee'], 50);
// Coming on with nobody going off (the team was a player short)
assert.equal(minutesOnPitch([], [{ event_type: 'sub' as const, player_name: 'Max Rossi', detail_text: 'Max Rossi ON.', minute: 20 }], 50)['max rossi'], 30);
console.log('match-subs checks passed');
