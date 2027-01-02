'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { getSupabaseClient } from '@/lib/supabase/client';
import { timeAgo } from '@/lib/mission-control';
import { KEEP_DAYS, WARN_DAYS, comesDownLabel, tournamentPagePath } from '@/lib/public-tournaments';
import type { FreeTournamentRow } from '@/lib/supabase/types';

/** Cups from the free maker (Clubs tab, under the clubs): not clubs, and deleted once nobody uses them */
export default function FreeTournamentsCard() {
  const [rows, setRows] = useState<FreeTournamentRow[] | null>(null);
  useEffect(() => {
    // Before migration 20261225 this fails and the card stays hidden
    getSupabaseClient()?.rpc('free_tournaments').then(({ data }) => { if (Array.isArray(data)) setRows(data as FreeTournamentRow[]); }, () => {});
  }, []);
  if (!rows) return null;

  return (
    <section className="mc-card" style={{ marginTop: 14 }}>
      <div className="mc-card-h"><h3>Free tournaments <span className="num">{rows.length}</span></h3></div>
      <p style={{ margin: '-6px 0 12px', fontSize: 13, color: 'var(--mc-ink-2)' }}>
        Made with the free maker, not counted as clubs. Deleted {KEEP_DAYS} days after they were last played or changed, and we email the organiser {WARN_DAYS} days before.
      </p>
      {rows.length === 0 ? (
        <div className="mc-empty">No free tournaments right now.</div>
      ) : (
        <div className="mc-table-wrap">
          <table className="mc-table">
            <thead>
              <tr>
                <th>Tournament</th>
                <th className="hide-phone">Organiser</th>
                <th className="r hide-phone">Teams</th>
                <th className="r hide-phone">Games played</th>
                <th className="hide-phone">Last changed or played</th>
                <th>Comes down</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(t => (
                <tr key={t.club_id} className={t.is_active ? '' : 'dim'}>
                  <td>{t.is_active ? <Link href={tournamentPagePath(t.slug)} target="_blank" style={{ fontWeight: 600 }}>{t.name}</Link> : <>{t.name}, taken down</>}</td>
                  <td className="hide-phone">{t.owner_email || 'No email'}</td>
                  <td className="r num hide-phone">{t.teams}</td>
                  <td className="r num hide-phone">{t.played} of {t.games}</td>
                  <td className="hide-phone">{Date.parse(t.last_active_at) > Date.now() ? 'Still to play' : timeAgo(t.last_active_at)}</td>
                  <td>{comesDownLabel(t.comes_down_at)} {t.warned_at && <span className="mc-flag warn">Organiser told</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
