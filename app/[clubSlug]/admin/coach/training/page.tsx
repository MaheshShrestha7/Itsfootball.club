'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useClub } from '@/lib/club-context';
import { useAuth } from '@/lib/auth-context';
import { DATE_LOCALE } from '@/lib/dates';
import { clubTeamsOf } from '@/lib/teams';

const DAY = 86400000;
const when = (iso: string) => new Date(iso).toLocaleString(DATE_LOCALE, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Admin > Coach area > Training plans: the next three weeks of training and last week's, each with its plan, roll and notes */
export default function TrainingPlansPage({ params }: { params: Promise<{ clubSlug: string }> }) {
  const { clubSlug } = use(params);
  const { clubs, selectClubBySlug, events, clubTeams, syncStatus } = useClub();
  const { can } = useAuth();
  const club = selectClubBySlug(clubSlug) || clubs[0];
  const base = `/${club.slug}/admin`;
  const [now, setNow] = useState(0);
  useEffect(() => setNow(Date.now()), []);
  const [teamId, setTeamId] = useState('');
  const teams = clubTeamsOf(clubTeams, club.id);

  if (!can(club.id, 'events')) {
    return <div className="coach-page"><div className="admin-panel admin-empty"><p>Training plans are for people who can open Events and training.</p></div></div>;
  }
  const sessions = !now ? [] : events
    .filter(e => e.club_id === club.id && e.category === 'training' && Date.parse(e.start_time) >= now - 7 * DAY && Date.parse(e.start_time) <= now + 21 * DAY
      && (!teamId || !e.team_id || e.team_id === teamId))
    .sort((a, b) => a.start_time.localeCompare(b.start_time));
  const upcoming = sessions.filter(e => Date.parse(e.end_time || e.start_time) >= now);
  const past = sessions.filter(e => Date.parse(e.end_time || e.start_time) < now).reverse();

  const row = (e: (typeof sessions)[number], done: boolean) => (
    <li key={e.id}>
      <span><b>{e.title}</b><small>{when(e.start_time)}{e.location ? `, ${e.location}` : ''}</small></span>
      <span className="coach-acts">
        {!done && <Link href={`${base}/events/plan?event=${e.id}`} className="btn btn-secondary btn-sm">Session plan</Link>}
        {!e.ticket_price_cents && Date.parse(e.start_time) < now + DAY && <Link href={`${base}/events/roll?event=${e.id}`} className="btn btn-secondary btn-sm">Roll</Link>}
        {done && <Link href={`${base}/notes?event=${e.id}`} className="btn btn-secondary btn-sm">Notes home</Link>}
      </span>
    </li>
  );

  return (
    <div className="coach-page">
      <div className="admin-head">
        <div>
          <h1>Training plans</h1>
          <p>Plan each session, take the roll on the night and send notes home after.</p>
        </div>
        {teams.length > 1 && (
          <div className="coach-teams" role="group" aria-label="Team">
            <button type="button" data-view-ok className="coach-team" aria-pressed={!teamId} onClick={() => setTeamId('')}>All teams</button>
            {teams.map(t => <button key={t.id} type="button" data-view-ok className="coach-team" aria-pressed={teamId === t.id} onClick={() => setTeamId(t.id)}>{t.short_name || t.name}</button>)}
          </div>
        )}
      </div>
      {!now || (syncStatus.phase === 'loading' && !events.length) ? (
        <div className="admin-panel admin-empty"><p role="status">Loading training…</p></div>
      ) : !sessions.length ? (
        <div className="admin-panel admin-empty">
          <p>No training in the next three weeks.</p>
          {can(club.id, 'events', 'edit') && <Link href={`${base}/events`} className="btn btn-primary btn-sm">Add training</Link>}
        </div>
      ) : (
        <div className="coach-grid">
          <section className="admin-panel coach-card" aria-labelledby="tp-next">
            <h2 id="tp-next">Coming up</h2>
            {upcoming.length ? <ul className="tb-plays">{upcoming.map(e => row(e, false))}</ul> : <p className="coach-meta">Nothing booked yet.</p>}
          </section>
          <section className="admin-panel coach-card" aria-labelledby="tp-past">
            <h2 id="tp-past">Last week</h2>
            {past.length ? <ul className="tb-plays">{past.map(e => row(e, true))}</ul> : <p className="coach-meta">No training last week.</p>}
          </section>
        </div>
      )}
    </div>
  );
}
