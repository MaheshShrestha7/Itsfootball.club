'use client';

import { useCallback, useEffect, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth-context';
import type { SafetyRow } from '@/lib/safety-card';

/** One team's safety card. Never cached in the browser: medical notes and phone numbers are read when shown.
 *  `rows` is null while loading and [] for anyone who isn't the team's staff or a club admin. */
export function useSafetyCard(teamId: string | undefined) {
  const { user } = useAuth();
  const userId = user?.id;
  const [got, setGot] = useState<{ teamId: string; rows: SafetyRow[]; failed: boolean } | null>(null);
  const load = useCallback(() => {
    const db = getSupabaseClient();
    if (!db || !teamId || !userId) return;
    db.rpc('team_safety_card', { p_team_id: teamId })
      .then(({ data, error }) => setGot({ teamId, rows: (data as SafetyRow[]) || [], failed: !!error }));
  }, [teamId, userId]);
  useEffect(load, [load]);
  // Another team's card is never shown while this one loads
  const mine = got && got.teamId === teamId && userId ? got : null;
  return { rows: mine && !mine.failed ? mine.rows : null, failed: !!mine?.failed, load };
}
