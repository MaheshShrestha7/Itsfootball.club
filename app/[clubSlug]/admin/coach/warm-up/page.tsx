'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ArrowLeft } from 'lucide-react';
import { useClub } from '@/lib/club-context';
import { useAuth } from '@/lib/auth-context';
import { DATE_LOCALE } from '@/lib/dates';
import { kickoff } from '@/lib/fixtures';
import { fixtureLabel } from '@/lib/fixture-label';
import { SESSIONS, WARMUP_GAP, sessionActivities, sessionMinutes } from '@/lib/drill-library';
import { pointsOf } from '@/lib/session-plan';

const DrillView = dynamic(() => import('@/components/TacticsBoard').then(m => m.DrillView), { ssr: false });
const time = (ms: number) => new Date(ms).toLocaleTimeString(DATE_LOCALE, { hour: 'numeric', minute: '2-digit' });
const MIN = 60000;

/** Admin > Coach area > Pre-match warm-up: the library's warm-up for one game, timed to end before kick-off */
export default function WarmUpPage({ params, searchParams }: { params: Promise<{ clubSlug: string }>; searchParams: Promise<{ match?: string }> }) {
  const { clubSlug } = use(params);
  const { match: matchId } = use(searchParams);
  const { clubs, selectClubBySlug, matches } = useClub();
  const { can } = useAuth();
  const club = selectClubBySlug(clubSlug) || clubs[0];
  const game = matches.find(m => m.id === matchId);
  const [young, setYoung] = useState(false);
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);

  const back = <Link href={`/${club.slug}/admin/coach`} className="rv-crumb"><ArrowLeft size={14} aria-hidden="true" /> Coach home</Link>;
  if (!can(club.id, 'lineup') && !can(club.id, 'events')) {
    return <div className="roll-page">{back}<div className="admin-panel admin-empty"><p>The warm-up is for coaches.</p></div></div>;
  }
  const minutesOf = (id: string) => sessionMinutes(SESSIONS.find(s => s.id === id)!);
  const session = SESSIONS.find(s => s.id === (young ? 'pre-match-young' : 'pre-match'))!;
  const acts = sessionActivities(session);
  const ko = game ? kickoff(game) : 0;
  // Counted back from kick-off, so it ends with time for a drink and the team talk
  let at = ko ? ko - (WARMUP_GAP + sessionMinutes(session)) * MIN : 0;
  const times = acts.map(a => ({ start: at, end: (at += a.minutes * MIN) }));

  return (
    <div className="roll-page">
      {back}
      <h1>Pre-match warm-up</h1>
      <p className="roll-when">
        {game ? `${fixtureLabel(game, club.name).split(' · ')[0]}. ` : ''}
        {ko ? `Start at ${time(times[0].start)} to finish ${WARMUP_GAP} minutes before kick-off at ${time(ko)}.` : `${sessionMinutes(session)} minutes, finishing ${WARMUP_GAP} minutes before kick-off.`}
      </p>
      <div className="sess-chips sess-page-chips" role="group" aria-label="Age">
        <button type="button" className="sess-chip" aria-pressed={!young} onClick={() => setYoung(false)}>9 and up, {minutesOf('pre-match')} min</button>
        <button type="button" className="sess-chip" aria-pressed={young} onClick={() => setYoung(true)}>Under 9s, {minutesOf('pre-match-young')} min</button>
      </div>
      <ol className="sess-list">
        {acts.map((a, i) => {
          const on = !!ko && now >= times[i].start && now < times[i].end;
          const points = pointsOf(a);
          return (
            <li key={i} className={`glass-panel sess-run${on ? ' is-on' : ko && now >= times[i].end ? ' is-done' : ''}`} aria-current={on ? 'step' : undefined}>
              <span className="sess-time">{ko ? time(times[i].start).replace(/\s?[ap]\.?m\.?/i, '') : `${a.minutes}′`}</span>
              <div>
                <b>{a.name}</b>
                {a.board && <div className="sess-drill"><DrillView items={a.board.items} primaryColor={club.primary_color} /></div>}
                {a.how && <p>{a.how}</p>}
                {points.length > 0 && <ul className="sess-points">{points.map((x, k) => <li key={k}>{x}</li>)}</ul>}
              </div>
              <span className="sess-left">{on ? <strong>{Math.ceil((times[i].end - now) / MIN)} min left</strong> : `${a.minutes} min`}</span>
            </li>
          );
        })}
      </ol>
      <p className="roll-when">Keepers warm up with a coach or parent the whole time and join the finishing at the end.</p>
    </div>
  );
}
