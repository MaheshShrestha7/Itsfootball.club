import assert from 'node:assert/strict';
import { isSaturday, localDay, recentSaturdays, roundupOut, weekendDates, weekendRoundup, type WeekendGame } from './weekend-roundup';

assert.equal(isSaturday('2026-12-05'), true);
assert.equal(isSaturday('2026-12-06'), false);
assert.equal(isSaturday('nope'), false);
assert.equal(weekendDates('2026-12-05'), '5 and 6 December 2026');
assert.equal(weekendDates('2027-01-30'), '30 and 31 January 2027');
assert.equal(weekendDates('2026-10-31'), '31 October and 1 November 2026');
// Out at Monday 9 am Sydney (summer time, UTC+11): 7 Dec 2026 22:00 UTC is 8 Dec 9 am
assert.equal(roundupOut('2026-12-05', new Date('2026-12-07T21:59:00Z')), true);
assert.equal(roundupOut('2026-12-12', new Date('2026-12-13T21:59:00Z')), false);
assert.equal(roundupOut('2026-12-12', new Date('2026-12-14T22:00:00Z')), true);
assert.deepEqual(recentSaturdays(2, new Date('2026-12-09T01:00:00Z')), ['2026-12-05', '2026-11-28']);

const club = (slug: string) => ({ name: slug === 'nr' ? 'Northside Rovers FC' : 'Gorkha United', slug });
const g = (at: string, home: string, away: string, hs: number, as: number, by = 'nr', ourSide: 'home' | 'away' | null = 'home'): WeekendGame =>
  ({ href: `/${by}/match/${home}-${away}`, club: club(by), at, home, away, homeScore: hs, awayScore: as, ourSide, team: null });
const games = [
  g('2026-12-05', 'Hills Spurs', 'Bayside United', 6, 0, 'gu', null),
  g('2026-12-05T03:00:00Z', 'Northside Rovers FC', 'Cherrybrook Lions', 3, 1),
  g('2026-12-05T05:00:00Z', 'Epping Eagles', 'Northside Rovers FC', 4, 4, 'nr', 'away'),
  g('2026-12-06', 'Northside Rovers FC', 'Ryde City', 2, 0),
  // The same game logged by the other club: counted once
  g('2026-12-06', 'Northside Rovers', 'Ryde City', 2, 0, 'gu', null),
  // Friday night in Sydney: not this weekend
  g('2026-12-04T09:00:00Z', 'Westlake FC', 'Ryde City', 1, 0),
];
const r = weekendRoundup('2026-12-05', games)!;
assert.equal(r.games, 4);
assert.equal(r.lead, 'Clubs on itsfootball.club logged 4 results on the weekend of 5 and 6 December 2026, 3 on Saturday and 1 on Sunday. 20 goals went in.');
assert.equal(r.paragraphs[0], 'The biggest win was [Hills Spurs 6-0 Bayside United](/gu/match/Hills Spurs-Bayside United). The most goals came in [Epping Eagles 4-4 Northside Rovers FC](/nr/match/Epping Eagles-Northside Rovers FC), with 8.');
assert.equal(r.paragraphs[1], '[Northside Rovers FC](/nr) played the most games, three, and won two of them.');
assert.equal(weekendRoundup('2026-12-05', games.slice(0, 2)), null);
// A game's day is read in its club's time zone: 14:00 UTC Saturday is Sunday in Sydney, still Saturday in Perth
assert.equal(localDay('2026-12-05T14:00:00.000Z'), '2026-12-06');
assert.equal(localDay('2026-12-05T14:00:00.000Z', 'Australia/Perth'), '2026-12-05');
console.log('weekend-roundup checks passed');
