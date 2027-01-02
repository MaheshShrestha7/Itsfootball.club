// A substitution is one match event: `player_name` is the player coming on, and the player going off
// is in its sentence ("Substitution: Sam Lee ON, Joe Kerr OFF."). Every screen reads it here, so the
// Match Centre popup, minutes played, the pitch and the public timeline agree on who went off.
import { compareEventMinute } from './match-length';
import type { MatchEvent } from './supabase/types';

const SUB_RE = /^Substitution: (.+?) ON, (.+?) OFF\.?/;

/** The sentence saved with a substitution */
export function subDetail(onName: string, offName: string): string {
  return `Substitution: ${onName} ON, ${offName} OFF.`;
}

/** Who came on and who went off, or null when the event isn't a substitution saved by Match Centre */
export function subPlayers(e: Pick<MatchEvent, 'event_type' | 'player_name' | 'detail_text'>): { on: string; off: string } | null {
  if (e.event_type !== 'sub') return null;
  const m = SUB_RE.exec((e.detail_text || '').trim());
  if (!m) return null;
  return { on: m[1].trim(), off: m[2].trim() };
}

const same = (a: string | undefined, b: string | undefined) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/** Whether `name` was taken off and hasn't come back on (whole name, so "Sam" isn't "Samuel") */
export function wasSubbedOff(events: Pick<MatchEvent, 'event_type' | 'player_name' | 'detail_text' | 'minute' | 'added_minute'>[], name: string): boolean {
  const last = events.filter(e => same(subPlayers(e)?.off, name) || same(subPlayers(e)?.on, name)).sort(compareEventMinute).pop();
  return !!last && same(subPlayers(last)?.off, name);
}

/** Whether `name` came on as a substitute */
export function cameOn(events: Pick<MatchEvent, 'event_type' | 'player_name' | 'detail_text'>[], name: string): boolean {
  return events.some(e => e.event_type === 'sub' && same(subPlayers(e)?.on || e.player_name, name));
}

/**
 * Who is on the pitch and the minutes each player has had by `until`, by name (lower case). Starters play
 * from 0 and a sub from the minute they came on, until they go off. A player can come back on (rolling
 * subs), which adds another spell; a sent-off player can't.
 */
export function pitchTime(
  starters: string[],
  events: Pick<MatchEvent, 'event_type' | 'player_name' | 'detail_text' | 'minute' | 'added_minute'>[],
  until: number
): { minutes: Record<string, number>; on: Set<string> } {
  const key = (n: string) => n.trim().toLowerCase();
  const clamp = (m: number) => Math.min(Math.max(m, 0), until);
  const minutes: Record<string, number> = {};
  const since = new Map<string, number>();
  const sentOff = new Set<string>();
  const enter = (name: string, minute: number) => {
    const k = key(name);
    if (since.has(k) || sentOff.has(k)) return;
    since.set(k, minute);
    minutes[k] ??= 0;
  };
  const leave = (name: string, minute: number) => {
    const k = key(name);
    if (!since.has(k)) return;
    minutes[k] += Math.max(0, minute - since.get(k)!);
    since.delete(k);
  };
  starters.filter(Boolean).forEach(n => enter(n, 0));
  for (const e of [...events].sort(compareEventMinute)) {
    if (e.event_type === 'sub') {
      const names = subPlayers(e);
      if (names?.off) leave(names.off, clamp(e.minute));
      const inName = names?.on || e.player_name;
      if (inName) enter(inName, clamp(e.minute));
    } else if (e.event_type === 'red_card' && e.player_name) {
      leave(e.player_name, clamp(e.minute));
      sentOff.add(key(e.player_name));
    }
  }
  const on = new Set(since.keys());
  on.forEach(k => leave(k, until));
  return { minutes, on };
}

/** Minutes each player was on the pitch in a finished game, by name (lower case) */
export const minutesOnPitch = (...args: Parameters<typeof pitchTime>): Record<string, number> => pitchTime(...args).minutes;
