'use client';

import { useEffect, useState } from 'react';
import { useClub } from '@/lib/club-context';
import { getSupabaseClient } from '@/lib/supabase/client';
import { getDefaultClubScoreRules, liveStreak } from '@/lib/clubscore-defaults';
import { childSeasons, trainingText, type AttendanceRow } from '@/lib/child-season';
import { defaultSeasonLabel } from '@/lib/season';
import { DATE_LOCALE } from '@/lib/dates';
import type { Club, ClubMember } from '@/lib/supabase/types';

// "How <child>'s season is going", in the parent's family view. Games, goals and ClubScore are already loaded
// with the club; training comes from child_attendance (migration 20261224), asked for only when this opens.

const shortDate = (d: string) => new Date(d).toLocaleDateString(DATE_LOCALE, { day: 'numeric', month: 'short' });

export default function ChildSeason({ club, child, noteDates }: { club: Club; child: ClubMember; noteDates: string[] }) {
  const { seasons, playerStats, clubScoreProfiles, clubScoreRules, getActiveSeason } = useClub();
  // undefined while loading, null before the migration has run
  const [attendance, setAttendance] = useState<AttendanceRow[] | null | undefined>(() => (getSupabaseClient() ? undefined : null));
  useEffect(() => {
    const db = getSupabaseClient();
    if (!db) return;
    let live = true;
    db.rpc('child_attendance', { p_club_id: club.id, p_member_id: child.id })
      .then(({ data, error }) => { if (live) setAttendance(error ? null : (data as AttendanceRow[]) || []); });
    return () => { live = false; };
  }, [club.id, child.id]);

  const activeName = getActiveSeason(club.id)?.name || defaultSeasonLabel();
  const scores = clubScoreProfiles.filter(p => p.member_id === child.id);
  const scoreOn = (clubScoreRules[club.id] || getDefaultClubScoreRules(club.id)).is_active || scores.length > 0;
  const rows = childSeasons({
    clubSeasons: seasons.filter(s => s.club_id === club.id),
    activeName,
    stats: playerStats.filter(p => p.member_id === child.id),
    scores,
    attendance: attendance || [],
    noteDates,
  });
  const [now, ...earlier] = rows;
  const first = child.full_name.split(' ')[0];
  const training = attendance === undefined ? 'Loading…' : attendance === null ? 'Not available yet' : trainingText(now.training);

  return (
    <div className="stack" style={{ marginTop: '1rem' }}>
      <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)' }}>How {first}&apos;s season is going</h4>
      <dl className="family-summary" style={{ marginTop: 0 }}>
        <div>
          <dt>Training, {now.season}</dt>
          <dd>{training}{now.training?.last_attended ? <><br /><span className="text-meta">Last came {shortDate(now.training.last_attended)}</span></> : null}</dd>
        </div>
        <div>
          <dt>Games</dt>
          <dd>{now.stats ? `${now.stats.appearances} game${now.stats.appearances === 1 ? '' : 's'}, ${now.stats.goals} goal${now.stats.goals === 1 ? '' : 's'}${now.stats.assists ? `, ${now.stats.assists} assist${now.stats.assists === 1 ? '' : 's'}` : ''}` : 'No games yet'}</dd>
        </div>
        {scoreOn && (
          <div>
            <dt>ClubScore</dt>
            <dd>{now.score ? <>{now.score.total_points} points, {now.score.tier}{liveStreak(now.score) ? <><br /><span className="text-meta">{liveStreak(now.score)}-week streak</span></> : null}</> : 'No points yet'}</dd>
          </div>
        )}
        <div>
          <dt>Notes from the coach</dt>
          <dd>{now.notes ? `${now.notes} this season` : 'None yet'}</dd>
        </div>
      </dl>
      {earlier.length > 0 && (
        <div className="pt-table-wrap">
          <table className="pt-table">
            <caption>Earlier seasons</caption>
            <thead><tr><th scope="col">Season</th><th scope="col">Training</th><th scope="col">Games</th><th scope="col">Goals</th>{scoreOn && <th scope="col">ClubScore</th>}</tr></thead>
            <tbody>
              {earlier.map(r => (
                <tr key={r.season}>
                  <th scope="row">{r.season}</th>
                  <td>{r.training?.sessions ? `${r.training.attended}/${r.training.sessions}` : '–'}</td>
                  <td>{r.stats?.appearances ?? 0}</td>
                  <td>{r.stats?.goals ?? 0}</td>
                  {scoreOn && <td>{r.score?.total_points ?? 0}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
