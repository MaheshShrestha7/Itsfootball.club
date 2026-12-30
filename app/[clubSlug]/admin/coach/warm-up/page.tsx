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
import { SESSIONS, WARMUP_GAP, WARMUP_LENGTHS, WARMUP_PLAYERS, WARMUP_SETUPS, sessionActivities } from '@/lib/drill-library';
import { pointsOf } from '@/lib/session-plan';

const DrillView = dynamic(() => import('@/components/TacticsBoard').then(m => m.DrillView), { ssr: false });
const time = (ms: number) => new Date(ms).toLocaleTimeString(DATE_LOCALE, { hour: 'numeric', minute: '2-digit' });
const MIN = 60000;
const COLOURS = ['#7CC4FF', '#9EE6B5', '#FFD23F', '#FFA45B', '#FF7A85', '#C4A3FF'];
const TIPS = [
  'Keepers warm up with a coach or parent from the start and join the finishing.',
  'Each block a little faster than the last. No flat-out sprints in the first 10 minutes.',
  'No stretches held still before the game. Save them for after.',
  'Cold day: add a minute to the first block and keep layers on until the rondo.',
  `Last ${WARMUP_GAP} minutes: water, shirts on, one message from the coach.`,
];

/** Admin > Coach area > Pre-match warm-up: six timed blocks that end just before kick-off, sized to how long and who turned up */
export default function WarmUpPage({ params, searchParams }: { params: Promise<{ clubSlug: string }>; searchParams: Promise<{ match?: string }> }) {
  const { clubSlug } = use(params);
  const { match: matchId } = use(searchParams);
  const { clubs, selectClubBySlug, matches } = useClub();
  const { can } = useAuth();
  const club = selectClubBySlug(clubSlug) || clubs[0];
  const game = matches.find(m => m.id === matchId);
  const [len, setLen] = useState('25');
  const [players, setPlayers] = useState<string>('12');
  const [young, setYoung] = useState(false);
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);

  const back = <Link href={`/${club.slug}/admin/coach`} className="rv-crumb wu-noprint"><ArrowLeft size={14} aria-hidden="true" /> Coach home</Link>;
  if (!can(club.id, 'lineup') && !can(club.id, 'events')) {
    return <div className="roll-page">{back}<div className="admin-panel admin-empty"><p>The warm-up is for coaches.</p></div></div>;
  }
  const session = SESSIONS.find(s => s.id === (young ? 'pre-match-young' : 'pre-match'))!;
  const acts = sessionActivities(session).map((a, i) => (young ? a : { ...a, minutes: WARMUP_LENGTHS[len][i] }));
  const total = acts.reduce((n, a) => n + a.minutes, 0);
  const ko = game ? kickoff(game) : 0;
  // Counted back from kick-off, so it ends with time for water and the team talk
  let at = ko ? ko - (WARMUP_GAP + total) * MIN : 0;
  const times = acts.map(a => ({ start: at, end: (at += a.minutes * MIN) }));
  const clock = (ms: number) => time(ms).replace(/\s?[ap]\.?m\.?/i, '');
  const chip = (on: boolean, label: string, pick: () => void) => (
    <button key={label} type="button" className="sess-chip" aria-pressed={on} onClick={pick}>{label}</button>
  );

  return (
    <div className="roll-page wu-page">
      {back}
      <h1>Pre-match warm-up</h1>
      <p className="roll-when">{game ? `${fixtureLabel(game, club.name).split(' · ')[0]}${ko ? `, kick-off ${time(ko)}` : ''}` : 'Open it from a game on Coach home to see the times.'}</p>
      <section className="wu-start">
        <div><small>Start at</small><b>{ko ? time(times[0].start) : `${total} min`}</b></div>
        <div><b>{total} min</b><small>{ko ? `Done at ${clock(times[times.length - 1].end)}, ` : 'Ends '}{WARMUP_GAP} min before kick-off</small></div>
      </section>
      <section className="glass-panel wu-pick wu-noprint">
        <div><small>Age</small><div className="sess-chips">{chip(!young, '9 and up', () => setYoung(false))}{chip(young, 'Under 9s', () => setYoung(true))}</div></div>
        {!young && <div><small>How long</small><div className="sess-chips">{Object.keys(WARMUP_LENGTHS).map(l => chip(len === l, `${l} min`, () => setLen(l)))}</div></div>}
        {!young && <div><small>Who turned up</small><div className="sess-chips">{WARMUP_PLAYERS.map(p => chip(players === p, p === '20' ? '20 or more' : p, () => setPlayers(p)))}</div></div>}
      </section>
      <div className="wu-bar" role="img" aria-label={acts.map(a => `${a.name} ${a.minutes} minutes`).join(', ')}>
        {acts.map((a, i) => <span key={i} style={{ flexGrow: a.minutes, background: COLOURS[i] }}>{a.minutes}′</span>)}
      </div>
      {ko > 0 && <div className="wu-ends"><span>{clock(times[0].start)}</span><span>{clock(times[times.length - 1].end)}</span><b>Kick-off {clock(ko)}</b></div>}
      <ol className="wu-list">
        {acts.map((a, i) => {
          const on = !!ko && now >= times[i].start && now < times[i].end;
          const points = pointsOf(a), setup = young ? '' : WARMUP_SETUPS[i]?.[players];
          return (
            <li key={i} className={`glass-panel wu-block${on ? ' is-on' : ''}`} aria-current={on ? 'step' : undefined}>
              <div className="wu-head">
                <span className="wu-num" style={{ background: COLOURS[i] }}>{i + 1}</span>
                <div><b>{a.name}</b><small>{ko ? `${clock(times[i].start)} to ${clock(times[i].end)}` : `${a.minutes} minutes`}{on ? `, ${Math.ceil((times[i].end - now) / MIN)} min left` : ''}</small></div>
                <span className="wu-min" style={{ color: COLOURS[i] }}>{a.minutes}′</span>
              </div>
              {a.board && <div className="sess-drill"><DrillView items={a.board.items} primaryColor={club.primary_color} /></div>}
              {setup && <p className="wu-setup">{players === '20' ? '20 or more' : `${players} players`}: {setup}</p>}
              {a.how && <p>{a.how}</p>}
              {points.length > 0 && <ul className="sess-points">{points.map((x, k) => <li key={k}>{x}</li>)}</ul>}
            </li>
          );
        })}
      </ol>
      <section className="glass-panel wu-tips">
        <h2>Keep in mind</h2>
        <ul>{TIPS.map(t => <li key={t}>{t}</li>)}</ul>
      </section>
      <div className="roll-foot wu-noprint">
        <button type="button" className="btn btn-primary" onClick={() => window.print()}>Save as PDF</button>
      </div>
    </div>
  );
}
