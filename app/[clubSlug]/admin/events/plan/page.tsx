'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ArrowLeft, Check, ChevronDown, ChevronUp, X } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useClub } from '@/lib/club-context';
import { DATE_LOCALE, formatShortDay } from '@/lib/dates';
import {
  PHASES, activityTimes, cleanMinutes, cleanPlan, earlierSessions, EMPTY_PLAN, MAX_ACTIVITIES, phaseMinutes, plannedText, pointsOf, untick,
  type Activity, type SessionPlan,
} from '@/lib/session-plan';
import { getSupabaseClient } from '@/lib/supabase/client';
import { AGES, DRILLS, SESSIONS, TOPICS, asActivity, fitsAge, sessionActivities, sessionMinutes, type AgeKey } from '@/lib/drill-library';

// The drawing tools only load when a plan has a diagram, or a coach opens one
const DrillBoard = dynamic(() => import('@/components/TacticsBoard').then(m => m.DrillBoard), { ssr: false });
const DrillView = dynamic(() => import('@/components/TacticsBoard').then(m => m.DrillView), { ssr: false });

const time = (ms: number) => new Date(ms).toLocaleTimeString(DATE_LOCALE, { hour: 'numeric', minute: '2-digit' });
/** "5:30", without am or pm: the times down the side of a plan */
const clock = (ms: number) => time(ms).replace(/\s?[ap]\.?m\.?/i, '');
const phaseOf = (a: Activity) => PHASES.find(p => p.key === a.phase);

/** The session as a bar split into its parts, each as long as its minutes, with what's left free at the end */
function PhaseBar({ plan, length }: { plan: SessionPlan; length: number }) {
  const parts = phaseMinutes(plan);
  const used = parts.reduce((n, p) => n + p.minutes, 0);
  const total = Math.max(used, length);
  if (!used) return null;
  return (
    <div className="sess-phases" role="img" aria-label={parts.map(p => `${p.label} ${p.minutes} minutes`).join(', ') + (total > used ? `, ${total - used} minutes free` : '')}>
      {parts.map(p => <span key={p.key} style={{ flexGrow: p.minutes, background: p.colour }}>{p.minutes / total > 0.14 ? p.label : ''}</span>)}
      {total > used && <span className="is-free" style={{ flexGrow: total - used }}>{(total - used) / total > 0.12 ? `${total - used} free` : ''}</span>}
    </div>
  );
}

/** An activity's part, area, coaching points and kit, as the coach reads them pitch-side */
function ActivityFacts({ a }: { a: Activity }) {
  const ph = phaseOf(a), points = pointsOf(a);
  return (
    <>
      {(ph || a.area) && <span className="sess-tag" style={ph ? { background: ph.colour } : undefined}>{[ph?.label, a.area].filter(Boolean).join(', ')}</span>}
      {a.how && <p>{a.how}</p>}
      {points.length > 0 && <ul className="sess-points">{points.map((x, k) => <li key={k}>{x}</li>)}</ul>}
      {a.kit && <small className="sess-kit">Kit: {a.kit}</small>}
    </>
  );
}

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
  const [mode, setMode] = useState<'loading' | 'failed' | 'view' | 'edit' | 'pick' | 'ready'>('loading');
  // The pick screen's filters: part of the session, topic and age band; '' shows all
  const [pickPhase, setPickPhase] = useState('');
  const [pickTopic, setPickTopic] = useState('');
  const [pickAge, setPickAge] = useState<AgeKey | ''>('');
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
    if (last) change({ ...untick(last), bring: shown.bring.trim() || last.bring });
    else setNote('No plan was saved for the sessions before this one.');
  };

  // Ticking a drill off while the session runs saves straight away, so the club keeps a record of what was done
  const tick = async (i: number) => {
    const db = getSupabaseClient();
    if (!db || !plan) return;
    const before = plan;
    const next = { ...plan, activities: plan.activities.map((a, j) => (j === i ? { ...a, done: !a.done } : a)) };
    setPlan(next);
    const { error } = await db.from('session_plans').upsert({ event_id: event.id, club_id: club.id, plan: cleanPlan(next) || EMPTY_PLAN, updated_at: new Date().toISOString() });
    if (error) { setPlan(before); setNote('The tick wasn’t saved. Check your connection and try again.'); }
    else setNote('');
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

  if (mode === 'pick' || mode === 'ready') {
    const done = () => { setMode('edit'); window.scrollTo(0, 0); };
    const chips = (label: string, value: string, set: (v: string) => void, options: { key: string; label: string }[]) => (
      <div className="sess-chips sess-page-chips" role="group" aria-label={label}>
        {options.map(o => <button key={o.key} type="button" className="sess-chip" aria-pressed={value === o.key} onClick={() => set(value === o.key ? '' : o.key)}>{o.label}</button>)}
      </div>
    );
    const ageChips = chips('Age', pickAge, v => setPickAge(v as AgeKey | ''), AGES.map(a => ({ key: a.key, label: a.label })));
    const foot = (
      <div className="roll-foot sess-done">
        <button data-view-ok type="button" className="btn btn-primary" onClick={done}>Done</button>
        <span role="status">{plannedText(shown, event)}</span>
      </div>
    );
    if (mode === 'ready') {
      const list = SESSIONS.filter(x => fitsAge(x, pickAge));
      return (
        <div className="roll-page">
          <button data-view-ok type="button" className="rv-crumb sess-back" onClick={done}><ArrowLeft size={14} aria-hidden="true" /> {event.title}</button>
          <h1>Ready-made sessions</h1>
          <p className="roll-when">Whole sessions built the way Football Australia’s curriculum sets them out. Using one {activities.length ? 'replaces the activities in this plan' : 'fills the plan'}; you can change anything after.</p>
          {ageChips}
          <ul className="sess-list">
            {list.map(x => (
              <li key={x.id} className="glass-panel sess-pick">
                <div>
                  <b>{x.name}</b>
                  <small>{AGES.filter(a => fitsAge(x, a.key)).map(a => a.label).join(', ')}, {sessionMinutes(x)} min</small>
                  <p>{x.focus}. {sessionActivities(x).map(a => a.name).join(', ')}.</p>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => { change({ bring: shown.bring.trim() || x.bring, focus: x.focus, activities: sessionActivities(x) }); done(); }} aria-label={`Use ${x.name}`}>Use</button>
              </li>
            ))}
          </ul>
          {foot}
        </div>
      );
    }
    const list = DRILLS.filter(d => (!pickPhase || d.phase === pickPhase) && (!pickTopic || d.topic === pickTopic) && fitsAge(d, pickAge));
    return (
      <div className="roll-page">
        <button data-view-ok type="button" className="rv-crumb sess-back" onClick={done}><ArrowLeft size={14} aria-hidden="true" /> {event.title}</button>
        <h1>Pick an activity</h1>
        <p className="roll-when">Drills with their diagrams drawn. You can change the words, minutes and drawing after you add one.</p>
        {chips('Part of the session', pickPhase, setPickPhase, PHASES)}
        {chips('Topic', pickTopic, setPickTopic, TOPICS.map(t => ({ key: t, label: t })))}
        {ageChips}
        <ul className="sess-list">
          {list.map(d => {
            const inPlan = activities.some(x => x.name === d.name);
            return (
              <li key={d.id} className="glass-panel sess-pick">
                <div>
                  <b>{d.name}</b><small>{d.topic}, {d.minutes} min{d.area ? `, ${d.area}` : ''}</small><p>{d.how}</p>
                  {d.board && <div className="sess-drill"><DrillView items={d.board.items} primaryColor={club.primary_color} /></div>}
                </div>
                <button type="button" className="btn btn-secondary btn-sm" disabled={full} onClick={() => add(asActivity(d))} aria-label={`Add ${d.name}${inPlan ? ' again' : ''}`}>{inPlan ? 'Add again' : 'Add'}</button>
              </li>
            );
          })}
          {!list.length && <li className="glass-panel sess-pick"><p>No drills match. Take a filter off.</p></li>}
        </ul>
        {foot}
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

  const length = event.end_time ? Math.round((Date.parse(event.end_time) - Date.parse(event.start_time)) / 60000) : 0;
  if (mode === 'view') {
    const onAt = activities.findIndex((_, i) => now >= times[i].start && now < times[i].end);
    const onNow = onAt >= 0 ? activities[onAt] : null;
    const left = onAt >= 0 ? Math.max(0, times[onAt].end - now) : 0;
    return (
      <div className="roll-page">
        {heading}
        {onNow && (
          <section className="sess-now" aria-label="On now">
            <small>On now, {onAt + 1} of {activities.length}{phaseOf(onNow) ? `, ${phaseOf(onNow)!.label}` : ''}</small>
            <b>{onNow.name || `Activity ${onAt + 1}`}</b>
            <span className="sess-clock">{Math.ceil(left / 60000)} min</span>
            <small>left of {onNow.minutes} min{activities[onAt + 1] ? `. Next: ${activities[onAt + 1].name || 'the next activity'}` : '. Last one'}</small>
          </section>
        )}
        <div className="glass-panel sess-bar">
          <div>
            {shown.focus && <><small>Focus</small><b>{shown.focus}</b></>}
            {shown.bring ? <><small>Bring</small><b>{shown.bring}</b></> : !shown.focus && <b>{plan ? plannedText(shown, event) : 'No plan yet'}</b>}
            {activities.length > 0 && <small role="status">{activities.filter(a => a.done).length} of {activities.length} done{note ? `. ${note}` : ''}</small>}
          </div>
          <div className="row">
            {canEdit && <button type="button" className="btn btn-secondary" onClick={() => setMode('edit')}>Change plan</button>}
            {canEdit && !event.ticket_price_cents && <Link href={`/${club.slug}/admin/events/roll?event=${event.id}`} className="btn btn-primary">Take the roll</Link>}
          </div>
        </div>
        <PhaseBar plan={shown} length={length} />
        <ol className="sess-list">
          {activities.map((a, i) => {
            const { start, end } = times[i];
            const on = now >= start && now < end;
            return (
              <li key={i} className={`glass-panel sess-run${on ? ' is-on' : now >= end ? ' is-done' : ''}${a.done ? ' is-ticked' : ''}`} aria-current={on ? 'step' : undefined}>
                <span className="sess-time">{clock(start)}</span>
                <div>
                  <b>{a.name}</b>
                  {a.board && <div className="sess-drill"><DrillView items={a.board.items} primaryColor={club.primary_color} /></div>}
                  <ActivityFacts a={a} />
                  {canEdit && (
                    <button type="button" className="sess-tick" aria-pressed={!!a.done} onClick={() => void tick(i)} aria-label={`${a.done ? 'Done' : 'Mark done'}: ${a.name || `activity ${i + 1}`}`}>
                      <Check size={16} aria-hidden="true" />{a.done ? 'Done' : 'Mark done'}
                    </button>
                  )}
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
          {!activities.length && <small>{earlier.length ? 'Start with your last plan, a ready-made session, or add your own.' : 'Start with a ready-made session, or add your first activity below.'}</small>}
        </div>
        <div className="row">
          {!activities.length && earlier.length > 0 && <button type="button" className="btn btn-secondary" disabled={busy} onClick={copyLast}>Copy last session</button>}
          <button type="button" className="btn btn-secondary" onClick={() => { setMode('ready'); window.scrollTo(0, 0); }}>Ready-made sessions</button>
        </div>
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="sess-bring">What to bring</label>
        <input id="sess-bring" className="form-input" maxLength={300} placeholder="Balls, cones, bibs" value={shown.bring} onChange={e => change({ ...shown, bring: e.target.value })} />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="sess-focus">What this session works on</label>
        <input id="sess-focus" className="form-input" maxLength={80} placeholder="e.g. Attacking down the wings" value={shown.focus || ''} onChange={e => change({ ...shown, focus: e.target.value })} />
      </div>
      <PhaseBar plan={shown} length={length} />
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
            <div className="sess-chips" role="group" aria-label={`Part of the session for activity ${i + 1}`}>
              {PHASES.map(p => (
                <button key={p.key} type="button" className="sess-chip" aria-pressed={a.phase === p.key} onClick={() => setActivity(i, { phase: a.phase === p.key ? undefined : p.key })}>
                  <i style={{ background: p.colour }} aria-hidden="true" />{p.label}
                </button>
              ))}
            </div>
            <textarea className="form-input" rows={2} maxLength={600} placeholder="How it works" aria-label={`How activity ${i + 1} works`} value={a.how} onChange={e => setActivity(i, { how: e.target.value })} />
            <textarea className="form-input" rows={2} maxLength={400} placeholder="Coaching points, one a line" aria-label={`Coaching points for activity ${i + 1}`} value={a.points || ''} onChange={e => setActivity(i, { points: e.target.value })} />
            <div className="sess-pair">
              <input className="form-input" maxLength={40} placeholder="Area, e.g. 20 by 20 m" aria-label={`Area for activity ${i + 1}`} value={a.area || ''} onChange={e => setActivity(i, { area: e.target.value })} />
              <input className="form-input" maxLength={120} placeholder="Kit, e.g. 6 cones, 4 bibs" aria-label={`Kit for activity ${i + 1}`} value={a.kit || ''} onChange={e => setActivity(i, { kit: e.target.value })} />
            </div>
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
