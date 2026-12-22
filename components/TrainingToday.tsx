'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useClub } from '@/lib/club-context';
import LocalTime from '@/components/LocalTime';
import type { Club, ClubEvent } from '@/lib/supabase/types';
import { sessionSquad } from '@/lib/training';
import { useSessionPlansReady } from '@/lib/use-event-fixtures-ready';
import { useTrainingRoll } from '@/lib/use-training';

/** Training on today that has a roll to take (ticketed sessions check people in by ticket) */
export function trainingToday(events: ClubEvent[], clubId: string): ClubEvent[] {
  const today = new Date().toDateString();
  return events
    .filter(e => e.club_id === clubId && e.category === 'training' && !e.ticket_price_cents && new Date(e.start_time).toDateString() === today)
    .sort((a, b) => a.start_time.localeCompare(b.start_time));
}

function Session({ club, event, plans }: { club: Club; event: ClubEvent; plans: boolean }) {
  const { members, clubTeamMembers } = useClub();
  const { roll } = useTrainingRoll(event.id);
  const squad = sessionSquad(event, members, clubTeamMembers);
  const said = (status: string | null) => squad.filter(m => (roll?.get(m.id)?.status ?? null) === status).length;
  const here = [...(roll?.values() || [])].filter(r => r.here).length;
  const counts = here > 0 ? `${here} ticked so far`
    : [[said('available'), 'in'], [said('unavailable'), 'out'], [said('maybe'), 'maybe'], [said(null), 'no answer']].filter(([n]) => n).map(([n, l]) => `${n} ${l}`).join(', ');
  return (
    <div className="glass-panel" style={{ padding: '1rem 1.1rem', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem 1rem' }}>
      <div style={{ minWidth: 0 }}>
        <span className="text-meta">Today, <LocalTime value={event.start_time} format="time" options={{ hour: 'numeric', minute: '2-digit' }} /></span>
        <div style={{ fontWeight: 700, color: 'var(--text-primary)', overflowWrap: 'anywhere' }}>{event.title}</div>
        <span className="text-meta">{[event.location, roll && counts].filter(Boolean).join('. ')}</span>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
        {plans && <Link href={`/${club.slug}/admin/events/plan?event=${event.id}`} className="btn btn-secondary" style={{ minHeight: 44 }}>Session plan</Link>}
        <Link href={`/${club.slug}/admin/events/roll?event=${event.id}`} className="btn btn-primary" style={{ minHeight: 44 }}>Take the roll</Link>
      </div>
    </div>
  );
}

/** Today's training for a coach: who said they're coming, and Take the roll */
export default function TrainingToday({ club, sessions }: { club: Club; sessions: ClubEvent[] }) {
  // "Today" is the viewer's own day, so nothing is drawn until the browser has the page
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const plans = useSessionPlansReady();
  if (!mounted || !sessions.length) return null;
  return (
    <section style={{ marginBottom: '1.5rem', display: 'grid', gap: '0.6rem' }} aria-label="Training today">
      {sessions.map(e => <Session key={e.id} club={club} event={e} plans={plans} />)}
    </section>
  );
}
