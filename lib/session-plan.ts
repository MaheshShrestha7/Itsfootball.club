// Session plans: what a coach runs at one training session, in order, with minutes
import type { ClubEvent } from './supabase/types';
import { cleanDrill, type BoardItem } from './tactics-board';

/** `board` is the drill's diagram, drawn with the tactics board's tools; most activities have none */
export interface Activity { name: string; minutes: number; how: string; board?: { items: BoardItem[] } }
export interface SessionPlan { bring: string; activities: Activity[] }

export const EMPTY_PLAN: SessionPlan = { bring: '', activities: [] };
export const MAX_ACTIVITIES = 20;
const MAX_MINUTES = 180;

/** Simple games a new coach can start from; the words and minutes can be changed once added */
export const ACTIVITIES: (Activity & { skill: string })[] = [
  { name: 'Sharks and minnows', skill: 'Dribbling', minutes: 10, how: 'Everyone dribbles across the grid. Two sharks try to knock the balls out.' },
  { name: 'Red light, green light', skill: 'Dribbling', minutes: 10, how: 'Dribble on green, foot on the ball on red.' },
  { name: 'Passing in pairs', skill: 'Passing', minutes: 15, how: 'Two touches, then pass. Move back a step after five good ones.' },
  { name: 'Keep the ball, 4 v 1', skill: 'Passing', minutes: 10, how: 'Four pass around one. Swap the middle player every minute.' },
  { name: '1 v 1 to small goals', skill: 'Attacking and defending', minutes: 15, how: 'Go past your partner and score. Swap partners every two minutes.' },
  { name: 'Shoot and follow', skill: 'Shooting', minutes: 10, how: 'Shoot, get your ball, join the back of the other line.' },
  { name: '4 v 4 game', skill: 'Games', minutes: 15, how: 'Two small pitches so nobody sits out. No keepers.' },
  { name: 'Pack up and chat', skill: 'Finish', minutes: 5, how: 'Everyone picks up five cones. Say one thing that went well.' },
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
      return { name: text(a?.name, 80), minutes: cleanMinutes(a?.minutes), how: text(a?.how, 600), ...(board ? { board } : {}) };
    })
    .filter(a => a.name || a.how || a.board)
    .slice(0, MAX_ACTIVITIES);
  const bring = text(p.bring, 300);
  return bring || activities.length ? { bring, activities } : null;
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
