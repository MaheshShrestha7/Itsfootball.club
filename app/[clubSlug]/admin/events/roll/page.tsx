'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, Search } from 'lucide-react';
import { useClub } from '@/lib/club-context';
import { DATE_LOCALE, formatShortDay } from '@/lib/dates';
import type { ClubMember } from '@/lib/supabase/types';
import SafetyCardLink from '@/components/admin/SafetyCardLink';
import { teamsOfMember } from '@/lib/teams';
import { nameMatches, otherPlayers, sessionSquad } from '@/lib/training';
import { usePlayerNotesReady } from '@/lib/use-event-fixtures-ready';
import { useTrainingRoll, type RollEntry } from '@/lib/use-training';

const ANSWER = { available: 'in', maybe: 'maybe', unavailable: 'out' } as const;

/** "Parent said out: away with family" */
function answerText(e?: RollEntry) {
  if (!e?.status) return 'No answer';
  return `${e.by_parent ? 'Parent said' : 'Said'} ${ANSWER[e.status]}${e.note?.trim() ? `: ${e.note.trim()}` : ''}`;
}

/** Admin > Events and training > Take the roll: tick who came to a training session, one tap each */
export default function TrainingRollPage({ params, searchParams }: {
  params: Promise<{ clubSlug: string }>;
  searchParams: Promise<{ event?: string }>;
}) {
  const { clubSlug } = use(params);
  const { event: eventId } = use(searchParams);
  const { clubs, selectClubBySlug, events, members, clubTeams, clubTeamMembers, refreshEventScans } = useClub();
  const club = selectClubBySlug(clubSlug) || clubs[0];
  const event = events.find(e => e.id === eventId && e.club_id === club.id && e.category === 'training');
  const { roll, failed, load, mark, saving, notSaved } = useTrainingRoll(event?.id);
  const [typed, setTyped] = useState('');
  const notesReady = usePlayerNotesReady();
  const [openedAt] = useState(() => Date.now());

  // The attendance table and summary read the check-ins, so bring them up to date on the way out
  const loadedId = event?.id;
  useEffect(() => () => { if (loadedId) void refreshEventScans(loadedId); }, [loadedId, refreshEventScans]);

  const back = `/${club.slug}/admin/events`;
  if (!event || failed) {
    return (
      <div className="roll-page">
        <div className="admin-head"><div><h1>Training roll</h1></div></div>
        <div className="admin-panel admin-empty">
          <p>{failed ? 'We couldn’t open the roll. Check your connection and that your role can edit events.' : 'Open the roll from a training session in Events and training.'}</p>
          {failed && <button data-view-ok type="button" className="btn btn-primary btn-sm" onClick={load}>Try again</button>}{' '}
          <Link href={back} className="btn btn-secondary btn-sm">Back</Link>
        </div>
      </div>
    );
  }

  const team = clubTeams.find(t => t.id === event.team_id);
  const squad = sessionSquad(event, members, clubTeamMembers);
  const others = otherPlayers(squad, club.id, members);
  const here = (m: ClubMember) => !!roll?.get(m.id)?.here;
  const squadHere = squad.filter(here).length;
  const visitors = others.filter(here).length;
  const saidIn = squad.filter(m => roll?.get(m.id)?.status === 'available' && !here(m)).map(m => m.id);
  const searching = typed.trim() !== '';
  const shownSquad = squad.filter(m => !searching || nameMatches(m.full_name, typed));
  // Players from other teams: found by name, or already ticked
  const shownOthers = others.filter(m => (searching ? nameMatches(m.full_name, typed) : here(m)));

  // New players also land in the club's main team, so that one is only worth naming when it's their only team
  const teamNames = (m: ClubMember) => {
    const all = teamsOfMember(clubTeamMembers, clubTeams, m.id);
    const own = all.filter(t => !t.is_default);
    return (own.length ? own : all).map(t => t.name).join(', ') || 'No team yet';
  };
  const time = (iso: string) => new Date(iso).toLocaleTimeString(DATE_LOCALE, { hour: 'numeric', minute: '2-digit' });
  const player = (m: ClubMember, note: string, status?: RollEntry['status']) => (
    <li key={m.id}>
      <button type="button" className="roll-row" role="switch" aria-checked={here(m)} aria-label={`${m.full_name} is here`} aria-describedby={`roll-${m.id}`} onClick={() => mark([m.id], !here(m))}>
        <span className="roll-initials" aria-hidden="true">{m.full_name.split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()}</span>
        <span className="roll-who">
          <b>{m.full_name}</b>
          <small id={`roll-${m.id}`} className={status === 'unavailable' ? 'is-out' : status === 'maybe' ? 'is-maybe' : undefined}>{note}</small>
        </span>
        <span className="roll-mark" aria-hidden="true">{here(m) && <Check size={22} strokeWidth={3} />}</span>
      </button>
    </li>
  );

  return (
    <div className="roll-page">
      <Link href={back} className="rv-crumb"><ArrowLeft size={14} aria-hidden="true" /> Events and training</Link>
      <h1>{event.title}</h1>
      <p className="roll-when">
        {formatShortDay(event.start_time)}, {time(event.start_time)}{event.end_time ? ` to ${time(event.end_time)}` : ''}{event.location ? `. ${event.location}` : ''}
      </p>

      {!roll ? <p role="status">Loading the roll…</p> : (
        <>
          <div className="glass-panel roll-count">
            <div aria-live="polite">
              <b>{squadHere} of {squad.length}</b>
              <span>here{visitors ? `, plus ${visitors} from another team` : ''}</span>
            </div>
            {saidIn.length > 0 && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => mark(saidIn, true)}>Tick everyone who said in</button>
            )}
          </div>

          <div className="roll-safety"><SafetyCardLink clubSlug={club.slug} teamId={event.team_id} /></div>

          <label className="roll-find">
            <Search size={18} aria-hidden="true" />
            <input data-view-ok type="search" className="form-input" placeholder="Find a player" aria-label="Find a player" autoComplete="off" value={typed} onChange={e => setTyped(e.target.value)} />
          </label>

          <ul className="roll-list" aria-label={team ? team.name : 'Players'}>
            {shownSquad.map(m => player(m, answerText(roll.get(m.id)), roll.get(m.id)?.status))}
          </ul>
          {shownOthers.length > 0 && (
            <>
              <h2 className="roll-others">Not in {team ? team.name : 'the squad'}</h2>
              <ul className="roll-list">
                {shownOthers.map(m => player(m, teamNames(m)))}
              </ul>
            </>
          )}
          {searching && !shownSquad.length && !shownOthers.length && <p className="roll-when">No player found with that name.</p>}
          {!searching && !squad.length && <p className="roll-when">No players yet. Add them in Squad, then come back to tick them off.</p>}

          <div className="roll-foot">
            <Link href={back} className="btn btn-primary">Done</Link>
            {notesReady && squadHere > 0 && Date.parse(event.start_time) <= openedAt && <Link href={`/${club.slug}/admin/notes?event=${event.id}`} className="btn btn-secondary">Write notes home</Link>}
            <span role="status">{saving ? 'Saving…' : 'Each tap saves straight away. Tap again to undo.'}</span>
          </div>
          {notSaved && <p role="alert" className="roll-error">That tick wasn&apos;t saved, so we took it back. Check your connection and tap again.</p>}
        </>
      )}
    </div>
  );
}
