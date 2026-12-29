'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ArrowLeft, ChevronDown, ChevronUp, X } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useClub } from '@/lib/club-context';
import { DATE_LOCALE, formatShortDay } from '@/lib/dates';
import { ACTIVITIES, activityTimes, cleanMinutes, cleanPlan, earlierSessions, EMPTY_PLAN, MAX_ACTIVITIES, plannedText, type Activity, type SessionPlan } from '@/lib/session-plan';
import { getSupabaseClient } from '@/lib/supabase/client';

// The drawing tools only load when a plan has a diagram, or a coach opens one
const DrillBoard = dynamic(() => import('@/components/TacticsBoard').then(m => m.DrillBoard), { ssr: false });
const DrillView = dynamic(() => import('@/components/TacticsBoard').then(m => m.DrillView), { ssr: false });

const time = (ms: number) => new Date(ms).toLocaleTimeString(DATE_LOCALE, { hour: 'numeric', minute: '2-digit' });
/** "5:30", without am or pm: the times down the side of a plan */
const clock = (ms: number) => time(ms).replace(/\s?[ap]\.?m\.?/i, '');

// Changes not saved yet wait on this phone, so a lost signal or a closed page doesn't lose them
const draftKey = (eventId: string) => `session-plan:${eventId}`;
const readDraft = (eventId: string): SessionPlan | null => {
  try { return cleanPlan(JSON.parse(localStorage.getItem(draftKey(eventId)) || 'null')); } catch { return null; }
};
const keepDraft = (eventId: string, plan: SessionPlan | null) => {
  try {
    if (plan) localStorage.setItem(draftKey(eventId), JSON.stringify(plan));
    else localStorage.removeItem(draftKey(eventId));
  } catch { /* storage is off: the plan still saves to the club */ }
};

/**
 * Admin > Events and training > Session plan: what to run at one training session, and what's on now while it's running.
 * shortcut: two people changing one plan at once, the last save wins; compare updated_at when clubs hit that.
 */
export default function SessionPlanPage({ params, searchParams }: {
  params: Promise<{ clubSlug: string }>;
  searchParams: Promise<{ event?: string }>;
}) {
  const { clubSlug } = use(params);
  const { event: eventId } = use(searchParams);
  const { clubs, selectClubBySlug, events, syncStatus } = useClub();
  const { can } = useAuth();
  const club = selectClubBySlug(clubSlug) || clubs[0];
  const event = events.find(e => e.id === eventId && e.club_id === club.id && e.category === 'training');
  const canEdit = can(club.id, 'events', 'edit');
  const id = event?.id;

  const [plan, setPlan] = useState<SessionPlan | null>(null);
  const [mode, setMode] = useState<'loading' | 'failed' | 'view' | 'edit' | 'pick'>('loading');
  const [unsaved, setUnsaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [now, setNow] = useState(() => Date.now());
  // The activity whose diagram is open for drawing, by its place in the plan
  const [drawing, setDrawing] = useState<number | null>(null);

  const load = useCallback(async () => {
    const db = getSupabaseClient();
    if (!db || !id) return;
    setMode('loading');
    const { data, error } = await db.from('session_plans').select('plan').eq('event_id', id).maybeSingle();
    if (error) return setMode('failed');
    const draft = canEdit ? readDraft(id) : null;
    const got = draft || cleanPlan(data?.plan);
    setPlan(got);
    setUnsaved(!!draft);
    setMode(draft || (!got && canEdit) ? 'edit' : 'view');
  }, [id, canEdit]);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (mode !== 'view') return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(timer);
  }, [mode]);

  const back = `/${club.slug}/admin/events`;
  if (!event || mode === 'loading' || mode === 'failed') {
    return (
      <div className="roll-page">
        <div className="admin-head"><div><h1>Session plan</h1></div></div>
        <div className="admin-panel admin-empty">
          <p role="status">{mode === 'failed' ? 'We couldn’t open the plan. Check your connection and try again.'
            : event || syncStatus.phase === 'loading' ? 'Loading the plan…' : 'Open a session plan from a training session in Events and training.'}</p>
          {mode === 'failed' && <button data-view-ok type="button" className="btn btn-primary btn-sm" onClick={load}>Try again</button>}{' '}
          <Link href={back} className="btn btn-secondary btn-sm">Back</Link>
        </div>
      </div>
    );
  }

  const shown = plan || EMPTY_PLAN;
  const { activities } = shown;
  const times = activityTimes(shown, event.start_time);
  const earlier = earlierSessions(event, events);
  const full = activities.length >= MAX_ACTIVITIES;

  const change = (next: SessionPlan) => {
    setPlan(next);
    setUnsaved(true);
    setNote('');
    keepDraft(event.id, next);
  };
  const setActivity = (i: number, patch: Partial<Activity>) => change({ ...shown, activities: activities.map((a, j) => (j === i ? { ...a, ...patch } : a)) });
  const add = (a: Activity) => change({ ...shown, activities: [...activities, a] });
  const move = (i: number, to: number) => {
    const next = [...activities];
    next.splice(to, 0, ...next.splice(i, 1));
    change({ ...shown, activities: next });
    setDrawing(null);
  };

  const copyLast = async () => {
    const db = getSupabaseClient();
    if (!db) return;
    setBusy(true);
    const { data, error } = await db.from('session_plans').select('event_id, plan').in('event_id', earlier.map(e => e.id));
    setBusy(false);
    if (error) return setNote('We couldn’t get the last plan. Check your connection and try again.');
    const last = earlier.map(e => cleanPlan(data.find(d => d.event_id === e.id)?.plan)).find(p => p?.activities.length);
    if (last) change({ ...last, bring: shown.bring.trim() || last.bring });
    else setNote('No plan was saved for the sessions before this one.');
  };

  const save = async () => {
    const db = getSupabaseClient();
    if (!db) return;
    setBusy(true);
    const next = cleanPlan(shown);
    const { error } = await db.from('session_plans').upsert({ event_id: event.id, club_id: club.id, plan: next || EMPTY_PLAN, updated_at: new Date().toISOString() });
    setBusy(false);
    if (error) return setNote('The plan wasn’t saved. It’s still on this phone or computer, so check your connection and save again.');
    keepDraft(event.id, null);
    setPlan(next);
    setUnsaved(false);
    setNote(next ? '' : 'Saved. This session has no plan now.');
    if (next) { setMode('view'); window.scrollTo(0, 0); }
  };

  if (mode === 'pick') {
    const done = () => { setMode('edit'); window.scrollTo(0, 0); };
    return (
      <div className="roll-page">
        <button data-view-ok type="button" className="rv-crumb sess-back" onClick={done}><ArrowLeft size={14} aria-hidden="true" /> {event.title}</button>
        <h1>Pick an activity</h1>
        <p className="roll-when">Simple games that work with kids. You can change the words and minutes after you add one.</p>
        <ul className="sess-list">
          {ACTIVITIES.map(({ skill, ...a }) => {
            const inPlan = activities.some(x => x.name === a.name);
            return (
              <li key={a.name} className="glass-panel sess-pick">
                <div><b>{a.name}</b><small>{skill}, {a.minutes} min</small><p>{a.how}</p></div>
                <button type="button" className="btn btn-secondary btn-sm" disabled={full} onClick={() => add(a)} aria-label={`Add ${a.name}${inPlan ? ' again' : ''}`}>{inPlan ? 'Add again' : 'Add'}</button>
              </li>
            );
          })}
        </ul>
        <div className="roll-foot sess-done">
          <button data-view-ok type="button" className="btn btn-primary" onClick={done}>Done</button>
          <span role="status">{plannedText(shown, event)}</span>
        </div>
      </div>
    );
  }

  const heading = (
    <>
      <Link href={back} className="rv-crumb"><ArrowLeft size={14} aria-hidden="true" /> Events and training</Link>
      <h1>{event.title}</h1>
      <p className="roll-when">
        {formatShortDay(event.start_time)}, {time(Date.parse(event.start_time))}{event.end_time ? ` to ${time(Date.parse(event.end_time))}` : ''}{event.location ? `. ${event.location}` : ''}
      </p>
    </>
  );

  if (mode === 'view') {
    return (
      <div className="roll-page">
        {heading}
        <div className="glass-panel sess-bar">
          <div>{shown.bring ? <><small>Bring</small><b>{shown.bring}</b></> : <b>{plan ? plannedText(shown, event) : 'No plan yet'}</b>}</div>
          <div className="row">
            {canEdit && <button type="button" className="btn btn-secondary" onClick={() => setMode('edit')}>Change plan</button>}
            {canEdit && !event.ticket_price_cents && <Link href={`/${club.slug}/admin/events/roll?event=${event.id}`} className="btn btn-primary">Take the roll</Link>}
          </div>
        </div>
        <ol className="sess-list">
          {activities.map((a, i) => {
            const { start, end } = times[i];
            const on = now >= start && now < end;
            return (
              <li key={i} className={`glass-panel sess-run${on ? ' is-on' : now >= end ? ' is-done' : ''}`} aria-current={on ? 'step' : undefined}>
                <span className="sess-time">{clock(start)}</span>
                <div>
                  <b>{a.name}</b>{a.how && <p>{a.how}</p>}
                  {a.board && <div className="sess-drill"><DrillView items={a.board.items} primaryColor={club.primary_color} /></div>}
                </div>
                <span className="sess-left">{on ? <strong>{Math.ceil((end - now) / 60000)} min left</strong> : a.minutes > 0 && `${a.minutes} min`}</span>
              </li>
            );
          })}
        </ol>
      </div>
    );
  }

  return (
    <div className="roll-page">
      {heading}
      <div className="glass-panel sess-bar">
        <div>
          <b aria-live="polite">{plannedText(shown, event)}</b>
          {!activities.length && <small>{earlier.length ? 'Start with your last plan, or add your own.' : 'Add your first activity below.'}</small>}
        </div>
        {!activities.length && earlier.length > 0 && <button type="button" className="btn btn-secondary" disabled={busy} onClick={copyLast}>Copy last session</button>}
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="sess-bring">What to bring</label>
        <input id="sess-bring" className="form-input" maxLength={300} placeholder="Balls, cones, bibs" value={shown.bring} onChange={e => change({ ...shown, bring: e.target.value })} />
      </div>
      <ol className="sess-list">
        {activities.map((a, i) => (
          <li key={i} className="glass-panel sess-edit">
            <div className="sess-row">
              <span className="sess-time">{clock(times[i].start)}</span>
              <label className="sess-min">
                <input className="form-input" type="text" inputMode="numeric" aria-label={`Minutes for activity ${i + 1}`} value={a.minutes || ''} onChange={e => setActivity(i, { minutes: cleanMinutes(e.target.value.replace(/\D/g, '')) })} /> min
              </label>
              <span className="sess-tools">
                <button type="button" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={`Move ${a.name || `activity ${i + 1}`} up`}><ChevronUp size={20} aria-hidden="true" /></button>
                <button type="button" disabled={i === activities.length - 1} onClick={() => move(i, i + 1)} aria-label={`Move ${a.name || `activity ${i + 1}`} down`}><ChevronDown size={20} aria-hidden="true" /></button>
                <button type="button" onClick={() => { change({ ...shown, activities: activities.filter((_, j) => j !== i) }); setDrawing(null); }} aria-label={`Remove ${a.name || `activity ${i + 1}`}`}><X size={20} aria-hidden="true" /></button>
              </span>
            </div>
            <input className="form-input sess-name" maxLength={80} placeholder="Activity" aria-label={`Name of activity ${i + 1}`} value={a.name} onChange={e => setActivity(i, { name: e.target.value })} />
            <textarea className="form-input" rows={2} maxLength={600} placeholder="How it works" aria-label={`How activity ${i + 1} works`} value={a.how} onChange={e => setActivity(i, { how: e.target.value })} />
            {drawing === i ? (
              <div className="sess-drill">
                <DrillBoard items={a.board?.items || []} primaryColor={club.primary_color} onChange={items => setActivity(i, { board: items.length ? { items } : undefined })} />
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDrawing(null)}>Done drawing</button>
              </div>
            ) : (
              <>
                {a.board && <div className="sess-drill"><DrillView items={a.board.items} primaryColor={club.primary_color} /></div>}
                <button type="button" className="btn btn-secondary btn-sm sess-draw" onClick={() => setDrawing(i)}>{a.board ? 'Change the diagram' : 'Add a diagram'}</button>
              </>
            )}
          </li>
        ))}
      </ol>
      <div className="roll-foot">
        <button type="button" className="btn btn-secondary" disabled={full} onClick={() => { setMode('pick'); window.scrollTo(0, 0); }}>Pick an activity</button>
        <button type="button" className="btn btn-secondary" disabled={full} onClick={() => add({ name: '', minutes: 10, how: '' })}>Write my own</button>
        <button type="button" className="btn btn-primary" disabled={busy || !unsaved} onClick={save}>{busy ? 'One moment…' : 'Save plan'}</button>
        {unsaved && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { keepDraft(event.id, null); void load(); }}>Undo changes</button>}
      </div>
      <p className="roll-when" role="status">{note || (unsaved ? 'Not saved yet.' : '')}{note || unsaved ? ' ' : ''}Players and parents can&apos;t see the plan.</p>
    </div>
  );
}
