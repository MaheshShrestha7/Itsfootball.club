'use client';

import { useEffect, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabase/client';

/** True once the database has `table.column`. Until then the controls that write it stay hidden. */
function useColumnReady(table: string, column: string): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    getSupabaseClient()?.from(table).select(column).limit(1)
      .then(({ error }) => { if (live) setReady(!error); });
    return () => { live = false; };
  }, [table, column]);
  return ready;
}

/** True once fixtures can be linked to an event (matches.event_id, migration 20261169). Until then the
 *  linking controls stay hidden and the column is never sent, so saving a fixture keeps working. */
export const useEventFixturesReady = () => useColumnReady('matches', 'event_id');

/** True once gallery photos can be linked to an event (media_gallery.event_id, migration 20261171) */
export const useEventGalleryReady = () => useColumnReady('media_gallery', 'event_id');

/** True once hosted tournaments are switched on (migration 20261180): age groups, timing, guest team
 *  details, entry links and squads. Until then those controls stay hidden and the new columns are never sent. */
export const useHostedTournamentsReady = () => useColumnReady('tournaments', 'match_minutes');

/** True once tournaments can keep their own tie-breakers (tournaments.tie_breakers, migration 20261181) */
export const useTieBreakersReady = () => useColumnReady('tournaments', 'tie_breakers');

/** True once the host's "Start the knockout stage" tap can be saved (tournaments.knockout_started_at, migration 20261185).
 *  Until then knockout games open by themselves once every group game is played. */
export const useKnockoutStartReady = () => useColumnReady('tournaments', 'knockout_started_at');

/** True once an outside cup's format can be saved (events.cup_format, migration 20261192) */
export const useCupFormatReady = () => useColumnReady('events', 'cup_format');

/** True once a tournament can keep its game lengths and knockout timing (tournaments.half_minutes, migration 20261194) */
export const useTournamentLengthReady = () => useColumnReady('tournaments', 'half_minutes');

/** True once a tournament can keep its prizes and organiser contact (tournaments.prizes, migration 20261198) */
export const useTournamentPrizesReady = () => useColumnReady('tournaments', 'prizes');

/** True once a tournament can link to a ground guide (tournaments.ground_id, migration 20261206) */
export const useTournamentGroundReady = () => useColumnReady('tournaments', 'ground_id');

/** True once an event can link to a ground guide (events.ground_id, migration 20261207) */
export const useEventGroundReady = () => useColumnReady('events', 'ground_id');

/** True once a fixture's opponent can be linked to their club on itsfootball.club (matches.opponent_club_id, migration 20261204) */
export const useOpponentClubReady = () => useColumnReady('matches', 'opponent_club_id');

/** True once session plans can be saved (session_plans, migration 20261216). Until then Session plan stays hidden. */
export const useSessionPlansReady = () => useColumnReady('session_plans', 'event_id');

/** True once coaches can send notes home (player_notes, migration 20261217). Until then Notes home stays hidden. */
export const usePlayerNotesReady = () => useColumnReady('player_notes', 'id');
