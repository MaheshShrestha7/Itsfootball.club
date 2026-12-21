'use client';

// Mission Control -> Site -> Home page -> "Cups on the home page": the Featured switch for each cup
// (tournaments.pin_to_home_slider). A featured cup goes first in the itsfootball.club home page's top
// scroll, and while it's being played its table shows on the home page (lib/home-scores.ts findHomeCup).
import React, { useEffect, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabase/client';
import { Crest } from '@/components/admin/platform/McArt';
import { platformApi } from '@/components/admin/platform/api';
import type { PlatformClubItem } from '@/lib/supabase/types';

interface Cup {
  id: string; club_id: string; name: string; age_group: string | null;
  status: string; start_date: string | null; pin_to_home_slider: boolean | null;
}
const STATUS: Record<string, string> = { draft: 'Being set up', ongoing: 'Being played', completed: 'Finished' };
const date = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) : '');

export default function HomeCupsCard({ clubs }: { clubs: PlatformClubItem[] }) {
  const [cups, setCups] = useState<Cup[] | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    // Cups still to come or played in the last 60 days; older ones can't be featured usefully
    const since = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10);
    client.from('tournaments')
      .select('id, club_id, name, age_group, status, start_date, pin_to_home_slider')
      .or(`start_date.gte.${since},pin_to_home_slider.eq.true,status.eq.ongoing`)
      .order('pin_to_home_slider', { ascending: false })
      .order('start_date', { ascending: false })
      .limit(40)
      .then(({ data, error: e }) => {
        if (e) setError(e.message);
        setCups((data || []) as Cup[]);
      });
  }, []);

  const flip = async (cup: Cup) => {
    const on = !cup.pin_to_home_slider;
    setSaving(cup.id);
    const res = await platformApi<{ on?: boolean }>('clubs', { action: 'home_cup', tournamentId: cup.id, on });
    setSaving(null);
    setError(res.error || '');
    if (!res.error) setCups(list => list && list.map(c => (c.id === cup.id ? { ...c, pin_to_home_slider: on } : c)));
  };

  const club = (id: string) => clubs.find(c => c.id === id);
  const featured = cups?.filter(c => c.pin_to_home_slider).length ?? 0;

  return (
    <section className="mc-card" aria-labelledby="mc-md-cups">
      <div className="mc-card-h">
        <h2 id="mc-md-cups">Cups on the home page</h2>
        {featured > 0 && <span className="mc-flag ok">{featured} featured</span>}
      </div>
      <p className="mc-muted" style={{ margin: '0 0 8px' }}>
        A featured cup goes first in the top scroll on itsfootball.club. While it&apos;s being played, its table shows on the home page too.
      </p>
      {error && <div className="mc-empty" role="alert">{error}</div>}
      {!cups && <div className="mc-empty">Loading…</div>}
      {cups && cups.length === 0 && <div className="mc-empty">No cups in the last 60 days or coming up.</div>}
      <ul className="mc-md-cups">
        {cups?.map(cup => {
          const c = club(cup.club_id);
          const on = !!cup.pin_to_home_slider;
          const label = cup.age_group ? `${cup.name} (${cup.age_group})` : cup.name;
          return (
            <li key={cup.id} className={on ? 'is-on' : ''}>
              <Crest logoUrl={c?.logo_url ?? null} label={c?.short_name || c?.name || '?'} color={c?.primary_color ?? null} size={28} />
              <span>
                <b>{label}</b>
                <small>{[c?.short_name || c?.name, STATUS[cup.status] || cup.status, date(cup.start_date)].filter(Boolean).join(' · ')}</small>
              </span>
              <button type="button" className="mc-switch" role="switch" aria-checked={on} aria-label={`Feature ${label} on the home page`}
                disabled={saving !== null} onClick={() => flip(cup)} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
