// Session plans: what a coach runs at one training session, in order, with minutes
import type { ClubEvent } from './supabase/types';
import { cleanDrill, type BoardItem } from './tactics-board';

/** The parts of a session, in the order they usually run */
export type Phase = 'warm' | 'skill' | 'game' | 'cool';
export const PHASES: { key: Phase; label: string; colour: string }[] = [
  { key: 'warm', label: 'Warm-up', colour: '#9EE6B5' },
  { key: 'skill', label: 'Technical', colour: '#FFD23F' },
  { key: 'game', label: 'Game', colour: '#7CC4FF' },
  { key: 'cool', label: 'Cool-down', colour: '#D6DDE2' },
];

/**
 * `board` is the drill's diagram, drawn with the tactics board's tools; most activities have none.
 * `area` is the grid's size, `points` the coaching points (one a line) and `kit` what it needs.
 */
export interface Activity {
  name: string; minutes: number; how: string; board?: { items: BoardItem[] };
  phase?: Phase; area?: string; points?: string; kit?: string;
}
/** `focus` is what the session works on, e.g. "Attacking down the wings" */
export interface SessionPlan { bring: string; activities: Activity[]; focus?: string }

export const EMPTY_PLAN: SessionPlan = { bring: '', activities: [] };
export const MAX_ACTIVITIES = 20;
const MAX_MINUTES = 180;

/** Simple games a new coach can start from; the words and minutes can be changed once added */
export const ACTIVITIES: (Activity & { skill: string })[] = [
  { name: 'Sharks and minnows', skill: 'Dribbling', minutes: 10, phase: 'warm', area: '20 by 20 m', how: 'Everyone dribbles across the grid. Two sharks try to knock the balls out.', points: 'Keep the ball close\nHead up to see the sharks' },
  { name: 'Red light, green light', skill: 'Dribbling', minutes: 10, phase: 'warm', area: '20 by 20 m', how: 'Dribble on green, foot on the ball on red.', points: 'Small touches\nStop the ball with the sole' },
  { name: 'Passing in pairs', skill: 'Passing', minutes: 15, phase: 'skill', area: '10 m apart', how: 'Two touches, then pass. Move back a step after five good ones.', points: 'Pass with the inside of the foot\nFirst touch out of your feet' },
  { name: 'Keep the ball, 4 v 1', skill: 'Passing', minutes: 10, phase: 'skill', area: '10 by 10 m', how: 'Four pass around one. Swap the middle player every minute.', points: 'Open your body to the next pass\nMove to make an angle' },
  { name: '1 v 1 to small goals', skill: 'Attacking and defending', minutes: 15, phase: 'skill', area: '15 by 10 m', how: 'Go past your partner and score. Swap partners every two minutes.', points: 'Attack at speed\nChange direction to go past' },
  { name: 'Shoot and follow', skill: 'Shooting', minutes: 10, phase: 'skill', area: 'Penalty box', how: 'Shoot, get your ball, join the back of the other line.', points: 'Head over the ball\nHit the corners' },
  { name: '4 v 4 game', skill: 'Games', minutes: 15, phase: 'game', area: '30 by 20 m', how: 'Two small pitches so nobody sits out. No keepers.', points: 'Spread out\nTalk to each other' },
  { name: 'Pack up and chat', skill: 'Finish', minutes: 5, phase: 'cool', how: 'Everyone picks up five cones. Say one thing that went well.' },
];

export const cleanMinutes = (n: unknown) => Math.min(MAX_MINUTES, Math.max(0, Math.round(Number(n)) || 0));

/** A stored or typed plan, tidied; null when there's nothing in it. Activities with no words are dropped. */
export function cleanPlan(raw: unknown): SessionPlan | null {
  const p = raw as Partial<SessionPlan> | null;
  if (!p || typeof p !== 'object') return null;
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const activities = (Array.isArray(p.activities) ? p.activities : [])
    .map(a => {
      const board = cleanDrill(a?.board);
      const phase = PHASES.some(x => x.key === a?.phase) ? a!.phase : undefined;
      const extra = { area: text(a?.area, 40), points: text(a?.points, 400), kit: text(a?.kit, 120) };
      return {
        name: text(a?.name, 80), minutes: cleanMinutes(a?.minutes), how: text(a?.how, 600), ...(board ? { board } : {}),
        ...(phase ? { phase } : {}),
        ...Object.fromEntries(Object.entries(extra).filter(([, v]) => v)),
      } as Activity;
    })
    .filter(a => a.name || a.how || a.board)
    .slice(0, MAX_ACTIVITIES);
  const bring = text(p.bring, 300);
  const focus = text(p.focus, 80);
  return bring || activities.length || focus ? { bring, activities, ...(focus ? { focus } : {}) } : null;
}

/** A plan's coaching points, one a line, without empty lines or bullets typed in front */
export const pointsOf = (a: Activity) => (a.points || '').split('\n').map(l => l.replace(/^[-*•\s]+/, '').trim()).filter(Boolean);

/** Minutes in each part of the session, in order, leaving out the parts it doesn't have */
export function phaseMinutes(p: SessionPlan): { key: Phase | 'other'; label: string; colour: string; minutes: number }[] {
  const out = PHASES.map(x => ({ ...x, minutes: 0 })) as { key: Phase | 'other'; label: string; colour: string; minutes: number }[];
  const other = { key: 'other' as const, label: 'Other', colour: '#B8C2CC', minutes: 0 };
  for (const a of p.activities) (out.find(x => x.key === a.phase) || other).minutes += cleanMinutes(a.minutes);
  return [...out, other].filter(x => x.minutes > 0);
}

export const plannedMinutes = (p: SessionPlan) => p.activities.reduce((n, a) => n + cleanMinutes(a.minutes), 0);

/** When each activity starts and ends, one after the other from the session's start (ms) */
export function activityTimes(p: SessionPlan, startIso: string): { start: number; end: number }[] {
  let at = Date.parse(startIso);
  return p.activities.map(a => ({ start: at, end: (at += cleanMinutes(a.minutes) * 60000) }));
}

/** "50 of 60 minutes planned", "70 minutes planned, 10 over", or just the total when the session has no end time */
export function plannedText(p: SessionPlan, event: Pick<ClubEvent, 'start_time' | 'end_time'>): string {
  const total = plannedMinutes(p);
  const length = event.end_time ? Math.round((Date.parse(event.end_time) - Date.parse(event.start_time)) / 60000) : 0;
  if (!(length > 0)) return `${total} minutes planned`;
  return total > length ? `${total} minutes planned, ${total - length} over` : `${total} of ${length} minutes planned`;
}

/** Earlier sessions a plan can be copied from, newest first: the same team's, or the same title when it has no team */
export function earlierSessions(event: ClubEvent, events: ClubEvent[]): ClubEvent[] {
  return events
    .filter(e => e.club_id === event.club_id && e.category === 'training' && e.id !== event.id && e.start_time < event.start_time
      && (event.team_id ? e.team_id === event.team_id : !e.team_id && e.title.trim() === event.title.trim()))
    .sort((a, b) => b.start_time.localeCompare(a.start_time))
    .slice(0, 30);
}
