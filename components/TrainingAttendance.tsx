'use client';

import React, { useState } from 'react';
import { Check, ClipboardCheck } from 'lucide-react';
import { useClub } from '@/lib/club-context';
import LocalTime from '@/components/LocalTime';
import type { Club, ClubEvent } from '@/lib/supabase/types';
import { clubTeamsOf } from '@/lib/teams';
import { attendanceRows } from '@/lib/training';

const SESSIONS_SHOWN = 8;

// Who came to the last few training sessions, from the roll and the door / scanner check-ins (gate_scans).
// Rows: each session's squad plus anyone else who came, best attendance first. Newest session first.
export default function TrainingAttendance({ club, events }: { club: Club; events: ClubEvent[] }) {
  const { members, gateScans, clubTeams, clubTeamMembers } = useClub();
  const [teamId, setTeamId] = useState('');
  const now = Date.now();
  const held = events
    .filter(e => e.category === 'training' && new Date(e.start_time).getTime() <= now)
    .sort((a, b) => b.start_time.localeCompare(a.start_time));
  if (!held.length) return null;
  // Only teams with training of their own can be picked
  const teams = clubTeamsOf(clubTeams, club.id).filter(t => held.some(e => e.team_id === t.id));
  const picked = teams.find(t => t.id === teamId);
  const sessions = held.filter(e => !picked || e.team_id === picked.id).slice(0, SESSIONS_SHOWN);
  const rows = attendanceRows(sessions, members.filter(m => m.club_id === club.id), clubTeamMembers, gateScans);

  const cell: React.CSSProperties = { padding: '0.5rem 0.6rem', borderBottom: '1px solid var(--border-subtle)', textAlign: 'center', whiteSpace: 'nowrap' };

  return (
    <section className="glass-panel" style={{ padding: '1.5rem', marginTop: '2rem' }} aria-labelledby="training-attendance-heading">
      <div className="row row-wrap" style={{ justifyContent: 'space-between', gap: '0.75rem', marginBottom: '1rem' }}>
        <div>
          <h2 id="training-attendance-heading" style={{ fontSize: '1.15rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
            <ClipboardCheck size={18} color="var(--c-green)" aria-hidden="true" /> Training attendance
          </h2>
          <p className="text-note">
            The last {sessions.length} session{sessions.length === 1 ? '' : 's'}, from the roll and QR check-ins.
          </p>
        </div>
        {teams.length > 0 && (
          <select data-view-ok aria-label="Team" className="form-input" style={{ width: 'auto' }} value={picked?.id || ''} onChange={e => setTeamId(e.target.value)}>
            <option value="">All teams</option>
            {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        )}
      </div>
      {/* Scrolls sideways on phones; the name column stays put */}
      <div style={{ overflowX: 'auto', overscrollBehaviorX: 'contain' }}>
        <table aria-labelledby="training-attendance-heading" style={{ borderCollapse: 'collapse', width: '100%', fontSize: '0.82rem' }}>
          <thead>
            <tr>
              <th scope="col" style={{ ...cell, textAlign: 'left', position: 'sticky', left: 0, background: 'var(--bg-surface-elevated)' }}>Player</th>
              <th scope="col" style={cell}>Came</th>
              {sessions.map(s => (
                <th key={s.id} scope="col" style={{ ...cell, fontWeight: 700, color: 'var(--text-muted)' }} title={s.title}>
                  <LocalTime value={s.start_time} options={{ day: 'numeric', month: 'short' }} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ member, came, expected }) => (
              <tr key={member.id}>
                <th scope="row" style={{ ...cell, textAlign: 'left', fontWeight: 600, whiteSpace: 'normal', minWidth: '7.5rem', maxWidth: '10rem', position: 'sticky', left: 0, background: 'var(--bg-surface-elevated)' }}>{member.full_name}</th>
                <td style={{ ...cell, fontWeight: 800 }}>{came.size} of {expected.size}</td>
                {sessions.map(s => (
                  <td key={s.id} style={cell}>
                    {came.has(s.id)
                      ? <span role="img" aria-label="Came"><Check size={15} color="#22A45D" aria-hidden="true" /></span>
                      : expected.has(s.id) && <span role="img" aria-label="Didn’t come" style={{ color: 'var(--text-muted)' }}>–</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
