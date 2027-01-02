'use client';

// Mission Control -> Site -> Home page: what the itsfootball.club home page shows, in one place.
// Game of the week is picked from the Matchday list (it needs the week's games); the demo club is set
// on the club's Settings tab; cups are switched right here (HomeCupsCard).
import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase/client';
import HomeCupsCard from '@/components/admin/platform/HomeCupsCard';
import { Crest } from '@/components/admin/platform/McArt';
import type { PlatformClubItem } from '@/lib/supabase/types';

interface Gotw { home_team_name: string; away_team_name: string; match_date: string; club_id: string }

export default function HomePageTab({ clubs, onSelectClub, onOpenMatchday }: {
  clubs: PlatformClubItem[];
  onSelectClub: (c: PlatformClubItem) => void;
  onOpenMatchday: () => void;
}) {
  // undefined = loading or the migration hasn't run; null = nothing chosen
  const [demoId, setDemoId] = useState<string | null | undefined>(undefined);
  const [gotw, setGotw] = useState<Gotw | null | undefined>(undefined);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    client.from('platform_home_demo').select('club_id, gotw_match_id').maybeSingle().then(async ({ data, error }) => {
      if (error) {
        // Before migration 20261209 there is no gotw_match_id; the demo club may still be there
        const { data: d } = await client.from('platform_home_demo').select('club_id').maybeSingle();
        setDemoId((d?.club_id as string | null) ?? null);
        return;
      }
      setDemoId((data?.club_id as string | null) ?? null);
      if (!data?.gotw_match_id) { setGotw(null); return; }
      const { data: m } = await client.from('matches').select('home_team_name, away_team_name, match_date, club_id').eq('id', data.gotw_match_id).maybeSingle();
      setGotw((m as Gotw | null) ?? null);
    });
  }, []);

  const demo = demoId ? clubs.find(c => c.id === demoId) : undefined;
  const gotwClub = gotw ? clubs.find(c => c.id === gotw.club_id) : undefined;
  const gotwDate = gotw ? new Date(gotw.match_date).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }) : '';

  return (
    <div>
      <div className="mc-page-h">
        <div>
          <h1>Home page</h1>
          <p>What visitors see first on itsfootball.club.</p>
        </div>
      </div>

      <div className="mc-blocks two">
        <div className="mc-card mc-block">
          <span className="t">Game of the week</span>
          <b className="v">{gotw === undefined ? '…' : gotw ? `${gotw.home_team_name} vs ${gotw.away_team_name}` : 'None picked'}</b>
          <span className="s">{gotw ? `${gotwDate}${gotwClub ? `, ${gotwClub.name}` : ''}` : 'The home page picks a game itself until you choose one.'}</span>
          <button type="button" className="mc-pill-btn ghost" onClick={onOpenMatchday}><Star size={13} aria-hidden="true" /> {gotw ? 'Change' : 'Pick a game'}</button>
        </div>
        <div className="mc-card mc-block">
          <span className="t">Demo club</span>
          <b className="v">{demoId === undefined ? '…' : demo ? demo.name : 'None chosen'}</b>
          <span className="s">{demo ? 'Linked as "See a live club site".' : 'The home page links to the first club in the list. Set it on a club\'s Settings tab.'}</span>
          {demo && (
            <button type="button" className="mc-pill-btn ghost" onClick={() => onSelectClub(demo)}>
              <Crest logoUrl={demo.logo_url ?? null} label={demo.short_name} color={demo.primary_color ?? null} size={18} /> Open club
            </button>
          )}
        </div>
      </div>

      <HomeCupsCard clubs={clubs} />
    </div>
  );
}
