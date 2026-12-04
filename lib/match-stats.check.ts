// Self-check for per-match player stats (saving and fixing them).
// Run: npx esbuild lib/match-stats.check.ts --bundle --platform=node --log-level=warning | node
import assert from 'node:assert/strict';
import type { ClubScoreRuleConfig, MatchAuditPayload } from './supabase/types';
import { cleanLine, describeChange, emptyLine, fullMatchMinutes, isEmptyLine, lineDelta, lineupAdditions, linesFromAudit, linesFromLog, pointChanges } from './match-stats';

const payload: MatchAuditPayload = {
  match_id: 'm1',
  clean_sheet_member_ids: ['gk'],
  motm_member_id: 'st',
  appearance_member_ids: ['gk', 'st', 'sub'],
  minutes_by_member: { gk: 90, st: 60, sub: 30 },
  audited_events: [
    { id: 'e1', minute: 10, event_type: 'goal', team_side: 'home', player_name: 'St', player_id: 'st', assist_player_id: 'sub' },
    { id: 'e2', minute: 20, event_type: 'penalty', team_side: 'home', player_name: 'St', player_id: 'st' },
    { id: 'e3', minute: 30, event_type: 'yellow_card', team_side: 'home', player_name: 'Gk', player_id: 'gk' },
    { id: 'e4', minute: 40, event_type: 'goal', team_side: 'home', player_name: 'Unknown' },
  ],
  notes: '',
};
const lines = linesFromAudit(payload);
const by = (id: string) => lines.find(l => l.member_id === id)!;
assert.equal(lines.length, 3);
assert.deepEqual(by('st'), { member_id: 'st', played: true, minutes: 60, goals: 2, assists: 0, yellow_cards: 0, red_cards: 0, clean_sheet: false, motm: true });
assert.deepEqual(by('gk'), { member_id: 'gk', played: true, minutes: 90, goals: 0, assists: 0, yellow_cards: 1, red_cards: 0, clean_sheet: true, motm: false });
assert.equal(by('sub').assists, 1);

// Deltas move season totals by the difference only
const fixed = { ...by('sub'), minutes: 35, assists: 0, goals: 1 };
assert.deepEqual(lineDelta(by('sub'), fixed), { minutes_played: 5, goals: 1, assists: -1 });
assert.deepEqual(lineDelta(by('st'), by('st')), {});
assert.deepEqual(lineDelta(by('gk'), emptyLine('gk')), { appearances: -1, minutes_played: -90, yellow_cards: -1, clean_sheets: -1 });

// Points: one award per unit, negative when taken away; minutes alone give none
const rules = { points_match_appearance: 5, points_goal_forward: 10, points_goal_defender: 15, points_assist: 7, points_yellow_card_penalty: -3, points_red_card_penalty: -10, points_clean_sheet_gk_def: 10, points_motm: 15 } as ClubScoreRuleConfig;
assert.deepEqual(pointChanges(by('sub'), fixed, rules).map(c => [c.event_type, c.points]), [['match_goal', 10], ['match_assist', -7]]);
assert.deepEqual(pointChanges(by('gk'), emptyLine('gk'), rules, 'GK').map(c => c.points), [-5, 3, -10]);
assert.deepEqual(pointChanges(by('st'), { ...by('st'), goals: 0 }, rules).map(c => c.points), [-10, -10]);
assert.deepEqual(pointChanges(by('st'), { ...by('st'), minutes: 90 }, rules), []);

// Words and limits
assert.deepEqual(describeChange(by('sub'), fixed), ['minutes 30 → 35', 'goals 0 → 1', 'assists 1 → 0']);
assert.deepEqual(describeChange(by('gk'), { ...by('gk'), clean_sheet: false }), ['clean sheet taken off']);
assert.deepEqual(cleanLine({ ...emptyLine('x'), minutes: -4, yellow_cards: 7, goals: 2.6 }), { ...emptyLine('x'), minutes: 0, yellow_cards: 2, goals: 3 });
assert.equal(isEmptyLine(emptyLine('x')), true);
assert.equal(isEmptyLine(by('sub')), false);

// Line-up put in after the stats were saved: only the players with no appearance are added, once each
assert.equal(fullMatchMinutes('9v9'), 60);
assert.equal(fullMatchMinutes(undefined), 90);
const scorerOnly = [{ ...emptyLine('st'), played: true, minutes: 60, goals: 2, motm: true }];
const added = lineupAdditions(scorerOnly, ['st', 'gk', 'gk', null, 'cb'], '9v9');
assert.deepEqual(added.map(l => [l.member_id, l.played, l.minutes]), [['gk', true, 60], ['cb', true, 60]]);
// A saved line for someone marked not playing keeps what it had (a card) and gets the appearance
const benched = [{ ...emptyLine('cb'), yellow_cards: 1 }];
assert.deepEqual(lineupAdditions(benched, ['cb']), [{ ...emptyLine('cb'), played: true, minutes: 90, yellow_cards: 1 }]);
assert.deepEqual(lineupAdditions(scorerOnly, ['st']), []);
// Only appearances are added: points move by exactly one appearance each
assert.deepEqual(pointChanges(emptyLine('gk'), added[0], rules).map(c => [c.event_type, c.points]), [['match_appearance', 5]]);

console.log('match-stats checks passed');

// Matches saved before per-match rows: lines rebuilt from the points log
{

  const log = (member_id: string, event_type: string, pts: number, description = '', reference_id = 'm9') =>
    ({ member_id, event_type, points_awarded: pts, final_points: pts, description, reference_id }) as Parameters<typeof linesFromLog>[0][number];
  const lines = linesFromLog([
    log('a', 'match_appearance', 5), log('a', 'match_goal', 10), log('a', 'match_goal', 10), log('a', 'match_goal', -10, 'Stats fix: removed goal'),
    log('a', 'disciplinary_card', -3, 'Yellow card (12\') vs X'), log('b', 'disciplinary_card', -10, 'Red card (80\') vs X'),
    log('b', 'match_appearance', 5, 'Matchday Turnstile Check-in: X'), // b is in the line-up: counts
    log('fan', 'match_appearance', 5, 'Matchday Turnstile Check-in: X'), // supporter at the gate: doesn't
    log('c', 'match_motm', 15), log('c', 'match_clean_sheet', 10), log('c', 'match_goal', 10, '', 'other-match'),
  ], 'm9', ['b']);
  const by = Object.fromEntries(lines.map(l => [l.member_id, l]));
  assert.deepEqual(Object.keys(by).sort(), ['a', 'b', 'c']);
  assert.equal(by.a.played, true); assert.equal(by.a.goals, 1); assert.equal(by.a.yellow_cards, 1); assert.equal(by.a.minutes, 0);
  assert.equal(by.b.played, true); assert.equal(by.b.red_cards, 1);
  assert.equal(by.c.played, false); assert.equal(by.c.motm, true); assert.equal(by.c.clean_sheet, true); assert.equal(by.c.goals, 0);
}
