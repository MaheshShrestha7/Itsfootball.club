// A game's sub plan: who starts, who swaps when, and what's left once a player is hurt, arrives late or
// the coach changes a swap. The kick-off plan comes from planRotation (the free calculator's maths);
// the rest of a game that has already started is shared out by shareRest.
import type { MatchStatLine } from './match-stats';
import type { Match } from './supabase/types';
import { minutesAcross } from './match-review';
import { planRotation, type KeeperMode } from './playing-time';

/** One swap. `off` is null when the team was a player short and simply gains one */
export interface SubSwap { off: string | null; on: string }
export interface SubChange { minute: number; swaps: SubSwap[] }

export interface SubPlan {
  onField: number;
  /** Minutes in each half */
  half: number;
  keeper: KeeperMode;
  /** Who is in goal each half (null when everyone takes a turn) */
  keepers: [string | null, string | null];
  players: string[];
  /** Taken out during the game (hurt, gone home) */
  out: string[];
  /** On the pitch at kick-off */
  starters: string[];
  /** On the pitch when `changes` was last worked out: the starters, or whoever was on at the last re-share */
  base: string[];
  changes: SubChange[];
  /** How many of `changes` have been made */
  done: number;
  /** Minutes a late arrival is counted as already having, so the players who were on time keep their share */
  credit: Record<string, number>;
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every(x => b.includes(x));
const endOf = (p: SubPlan) => p.half * 2;
const alwaysInGoal = (p: SubPlan, id: string) => p.keepers[0] === id && p.keepers[1] === id;

/** A saved plan as read back from the database, or null when it isn't one */
export function cleanPlan(raw: unknown): SubPlan | null {
  const p = raw as SubPlan | null;
  const ids = (v: unknown) => Array.isArray(v) && v.every(x => typeof x === 'string');
  const ok = !!p && typeof p === 'object' && p.onField > 0 && p.half > 0 && typeof p.done === 'number'
    && ids(p.players) && ids(p.out) && ids(p.starters) && ids(p.base) && Array.isArray(p.keepers)
    && Array.isArray(p.changes) && p.changes.every(c => typeof c?.minute === 'number' && Array.isArray(c.swaps));
  return ok ? { ...p, credit: p.credit || {} } : null;
}

export function applySwaps(on: string[], swaps: SubSwap[]): string[] {
  const offs = new Set(swaps.map(s => s.off));
  return [...on.filter(id => !offs.has(id)), ...swaps.map(s => s.on).filter(id => !on.includes(id))];
}

/** Who is on once the first `n` changes are made */
export const onAfter = (p: SubPlan, n: number): string[] => p.changes.slice(0, n).reduce((on, c) => applySwaps(on, c.swaps), p.base);

/** Each player's spells on the pitch when the whole plan is followed from kick-off, as [from, to] minutes */
export function planSpells(p: SubPlan): Record<string, [number, number][]> {
  const spells: Record<string, [number, number][]> = Object.fromEntries(p.players.map(id => [id, []]));
  let on = p.base;
  const stops = [...p.changes, { minute: endOf(p), swaps: [] }];
  let from = 0;
  for (const c of stops) {
    for (const id of on) {
      const last = spells[id]?.[spells[id].length - 1];
      if (last && last[1] === from) last[1] = c.minute;
      else (spells[id] ||= []).push([from, c.minute]);
    }
    on = applySwaps(on, c.swaps);
    from = c.minute;
  }
  return spells;
}

export const spellMinutes = (spells: [number, number][] | undefined): number => (spells || []).reduce((n, [a, b]) => n + b - a, 0);

/** Whole minutes splitting a..b into `n` even parts, without the ends */
const between = (a: number, b: number, n: number) => Array.from({ length: n - 1 }, (_, i) => Math.round(a + ((i + 1) * (b - a)) / n));

/**
 * Shares out a game from minute `from`, given who is on and the minutes everyone already has. Whoever is
 * on stays on until the next stop (only a gap is filled straight away); at each stop the players with the
 * fewest minutes play. Tries up to four spells a half and keeps the plan with the evenest minutes for the
 * fewest stops.
 */
export function shareRest(p: SubPlan, from: number, on: string[], played: Record<string, number>): SubPlan {
  const end = endOf(p);
  const active = p.players.filter(id => !p.out.includes(id));
  const mins: Record<string, number> = {};
  for (const id of active) mins[id] = (played[id] || 0) + (p.credit[id] || 0);
  const fewest = (ids: string[]) => [...ids].sort((a, b) => mins[a] - mins[b] || active.indexOf(a) - active.indexOf(b));

  const base = on;
  const start = on.filter(id => active.includes(id));
  start.push(...fewest(active.filter(id => !start.includes(id))).slice(0, Math.max(0, p.onField - start.length)));
  const coming = start.filter(id => !on.includes(id));
  const going = on.filter(id => !start.includes(id));
  // A keeper who goes off hands the gloves to the player replacing them
  const keepers = p.keepers.map(k => (k && !active.includes(k) ? coming[Math.max(0, going.indexOf(k))] ?? null : k)) as SubPlan['keepers'];
  const plan: SubPlan = { ...p, keepers, base, done: 0, changes: [] };
  const first: SubChange[] = coming.length ? [{ minute: from, swaps: coming.map((id, i) => ({ off: going[i] ?? null, on: id })) }] : [];
  if (from >= end) return { ...plan, changes: first };

  const parts = (a: number, b: number) => [1, 2, 3, 4].filter(n => n === 1 || (b - a) / n >= 3).map(n => between(a, b, n));
  const firstHalf = from < p.half ? parts(from, p.half) : [[]];
  let best: { score: number; changes: SubChange[] } = { score: Infinity, changes: [] };
  for (const a of firstHalf) for (const b of parts(Math.max(from, p.half), end)) {
    const stops = [...a, ...(from < p.half ? [p.half] : []), ...b];
    const total = { ...mins };
    let now = start, at = from, swapCount = 0, stopCount = 0;
    const changes: SubChange[] = [];
    for (const t of [...stops, end]) {
      for (const id of now) total[id] += t - at;
      at = t;
      if (t === end) break;
      const goalie = keepers[t >= p.half ? 1 : 0];
      const next = [...active].sort((x, y) => Number(y === goalie) - Number(x === goalie) || total[x] - total[y] || Number(now.includes(y)) - Number(now.includes(x)));
      const chosen = next.slice(0, p.onField);
      const ons = chosen.filter(id => !now.includes(id));
      if (!ons.length) continue;
      const offs = now.filter(id => !chosen.includes(id));
      changes.push({ minute: t, swaps: ons.map((id, i) => ({ off: offs[i] ?? null, on: id })) });
      now = chosen;
      swapCount += ons.length;
      if (t !== p.half) stopCount += 1;
    }
    const shared = active.filter(id => !(keepers[0] === id && keepers[1] === id)).map(id => total[id]);
    const score = Math.max(0, ...shared) - Math.min(...shared, Infinity) + stopCount * 1.5 + swapCount * 0.2;
    if (score < best.score) best = { score, changes };
  }
  return { ...plan, changes: [...first, ...best.changes] };
}

/** The plan at kick-off. `lineup` is the line-up already picked for the game: those players start */
export function makePlan(o: { players: string[]; lineup: string[]; onField: number; half: number; keeper: KeeperMode; keepers: [string | null, string | null] }): { plan: SubPlan | null; error?: string } {
  const lineup = o.lineup.filter(id => o.players.includes(id));
  const keepers: SubPlan['keepers'] = o.keeper === 'rolling' ? [null, null] : o.keeper === 'fixed' ? [o.keepers[0], o.keepers[0]] : o.keepers;
  const order = [...new Set([...keepers.filter((k): k is string => !!k && o.players.includes(k)), ...lineup, ...o.players])];
  const r = planRotation({ onField: o.onField, periods: 2, periodMinutes: o.half, squad: order.length, keeper: o.keeper, keepers: [0, keepers[1] ? order.indexOf(keepers[1]) : 1] });
  if (!r.ok) return { plan: null, error: r.error };
  const base = r.starters.map(i => order[i]);
  const plan: SubPlan = {
    onField: o.onField, half: o.half, keeper: o.keeper, keepers, players: order, out: [], starters: base, base, done: 0, credit: {},
    changes: r.changes.map(c => ({ minute: Math.round(c.time / 60), swaps: c.swaps.map(s => ({ off: order[s.off], on: order[s.on] })) })),
  };
  // The calculator chose other starters than the picked line-up (it moves a second-half keeper about): start from the line-up
  if (lineup.length === o.onField && !same(lineup, base)) return { plan: { ...shareRest(plan, 0, lineup, {}), starters: lineup } };
  return { plan };
}

/** How many changes are made, going by who is really on: null when that fits no point near where the plan is up to
 *  (a sub logged another way, or one of several undone). `on` is who's on the pitch in the match log */
export function planStep(p: SubPlan, on: string[]): number | null {
  const left = (ids: string[]) => ids.filter(id => !p.out.includes(id));
  return [p.done, p.done - 1, p.done + 1].find(n => n >= 0 && n <= p.changes.length && same(left(onAfter(p, n)), left(on))) ?? null;
}

/** Minutes a player joining (or coming back) is counted as having: the others' average so far */
export function lateCredit(p: SubPlan, id: string, played: Record<string, number>): number {
  const others = p.players.filter(x => x !== id && !p.out.includes(x) && !alwaysInGoal(p, x));
  if (!others.length) return 0;
  const average = others.reduce((n, x) => n + (played[x] || 0) + (p.credit[x] || 0), 0) / others.length;
  return Math.max(0, Math.round(average - (played[id] || 0)));
}

/** Pushes the next change back to `minute`, keeping the ones after it in order */
export function delayNext(p: SubPlan, minute: number): SubPlan {
  let floor = minute;
  return { ...p, changes: p.changes.map((c, i) => {
    if (i < p.done) return c;
    const at = i === p.done ? minute : Math.max(c.minute, floor + 1);
    floor = at;
    return { ...c, minute: Math.min(at, endOf(p) - 1) };
  }) };
}

export interface GameTimeRow { member_id: string; games: number; minutes: number; average: number; low: boolean }

/** Season minutes a game for a team, lowest first. `low`: under four fifths of what the others average
 *  (keepers left out of that average, as they usually play the whole game) */
export function gameTimeRows(games: Pick<Match, 'id' | 'match_format' | 'half_minutes'>[], lines: Record<string, MatchStatLine[] | undefined>, isKeeper: (id: string) => boolean): GameTimeRow[] {
  // Stats saved without a line-up have an appearance but no minutes: those would drag an average down
  const timed = Object.fromEntries(games.map(g => [g.id, (lines[g.id] || []).filter(l => l.minutes > 0)]));
  const rows = minutesAcross(games, timed).rows.map(r => ({ ...r, average: r.minutes / r.games }));
  const field = rows.filter(r => !isKeeper(r.member_id));
  const usual = field.reduce((n, r) => n + r.average, 0) / (field.length || 1);
  return rows
    .map(r => ({ member_id: r.member_id, games: r.games, minutes: r.minutes, average: r.average, low: r.average < usual * 0.8 }))
    .sort((a, b) => a.average - b.average);
}
