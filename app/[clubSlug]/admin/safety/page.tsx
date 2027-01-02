'use client';

import { use, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, HeartPulse, Phone, Search } from 'lucide-react';
import { useClub } from '@/lib/club-context';
import { clubTimeZone } from '@/lib/dates';
import { safetyContacts, type SafetyRow } from '@/lib/safety-card';
import { nameMatches } from '@/lib/training';
import { useSafetyCard } from '@/lib/use-safety-card';

/** Pitch-side safety card: a team's medical notes first, then who to ring for each player */
export default function SafetyCardPage({ params, searchParams }: {
  params: Promise<{ clubSlug: string }>;
  searchParams: Promise<{ team?: string }>;
}) {
  const { clubSlug } = use(params);
  const { team: teamId } = use(searchParams);
  const router = useRouter();
  const { clubs, selectClubBySlug, clubTeams } = useClub();
  const club = selectClubBySlug(clubSlug) || clubs[0];
  const team = clubTeams.find(t => t.id === teamId && t.club_id === club.id);
  const { rows, failed, load } = useSafetyCard(team?.id);
  const [typed, setTyped] = useState('');
  const ambulance = clubTimeZone(club) === 'Pacific/Auckland' ? '111' : '000';

  const shown = (rows || []).filter(r => !typed.trim() || nameMatches(r.full_name, typed));
  const withNotes = shown.filter(r => r.medical_notes?.trim());
  const others = shown.filter(r => !r.medical_notes?.trim());

  const card = (r: SafetyRow) => {
    const { contacts, unreachable } = safetyContacts(r);
    return (
      <li key={r.member_id} className={`glass-panel safety-kid${r.medical_notes?.trim() ? ' has-note' : ''}`}>
        <h3>{r.full_name}</h3>
        {r.medical_notes?.trim() && <p className="safety-note"><HeartPulse size={18} aria-hidden="true" /><span>{r.medical_notes.trim()}</span></p>}
        {contacts.map(c => (
          <div key={c.role} className="safety-line">
            <span>{c.name}, {c.role}<small>{c.phone}</small></span>
            <a className="btn btn-secondary" href={`tel:${c.tel}`} aria-label={`Call ${c.name}, ${c.role === 'parent' ? 'parent of' : 'emergency contact for'} ${r.full_name}`}><Phone size={16} aria-hidden="true" /> Call</a>
          </div>
        ))}
        {unreachable && <p className="safety-miss">Emergency contact has no phone number: {unreachable}</p>}
        {!contacts.length && (
          <p className="safety-miss">No phone number saved.{team?.is_junior ? ' Ask at drop-off before the parent leaves.' : ''}</p>
        )}
      </li>
    );
  };

  return (
    <div className="roll-page">
      <button data-view-ok type="button" className="rv-crumb safety-back" onClick={() => (window.history.length > 1 ? router.back() : router.push(`/${club.slug}/admin`))}>
        <ArrowLeft size={14} aria-hidden="true" /> Back
      </button>
      <h1>{team ? `${team.name} safety card` : 'Safety card'}</h1>
      <p className="roll-when">Only this team&apos;s coaches and club admins can open this.</p>
      <div className="glass-panel safety-sos">
        <span>Serious injury? Ring an ambulance first.</span>
        <a className="btn btn-primary" href={`tel:${ambulance}`}>Call {ambulance}</a>
      </div>

      {failed ? (
        <div className="admin-panel admin-empty" role="alert">
          <p>We couldn&apos;t load the safety card. Check your connection.</p>
          <button data-view-ok type="button" className="btn btn-primary btn-sm" onClick={load}>Try again</button>
        </div>
      ) : team && !rows ? <p role="status">Loading the safety card…</p> : !rows?.length ? (
        <div className="admin-panel admin-empty">
          <p>Nothing to show. Either the team has no players yet, or you aren&apos;t one of its coaches. A club admin can add you to the team in Club teams.</p>
        </div>
      ) : (
        <>
          <label className="roll-find">
            <Search size={18} aria-hidden="true" />
            <input data-view-ok type="search" className="form-input" placeholder="Find a player" aria-label="Find a player" autoComplete="off" value={typed} onChange={e => setTyped(e.target.value)} />
          </label>
          {withNotes.length > 0 && (
            <>
              <h2 className="safety-head">Medical notes, {withNotes.length} player{withNotes.length === 1 ? '' : 's'}</h2>
              <ul className="safety-list">{withNotes.map(card)}</ul>
            </>
          )}
          {others.length > 0 && (
            <>
              <h2 className="safety-head">{withNotes.length ? 'Everyone else' : 'Players'}</h2>
              <p className="roll-when">No medical notes saved for {others.length === 1 ? 'this player' : 'these players'}.</p>
              <ul className="safety-list">{others.map(card)}</ul>
            </>
          )}
          {!shown.length && <p className="roll-when">No player found with that name.</p>}
        </>
      )}
    </div>
  );
}
