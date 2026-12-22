'use client';

import { useCallback, useEffect, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth-context';

export interface FamilyTeam { member_id: string; team_id: string }

/** The teams the signed-in person and their children are on. undefined = loading, null = not available
 *  (signed out, or migration 20261213 hasn't run): training by team stays hidden and everyone is asked, as before. */
export function useFamilyTeams(clubId: string): FamilyTeam[] | null | undefined {
  const { user, isLoading } = useAuth();
  const userId = user?.id;
  const [teams, setTeams] = useState<FamilyTeam[] | null | undefined>(undefined);
  useEffect(() => {
    if (isLoading) return;
    const db = getSupabaseClient();
    if (!db || !userId) return setTeams(null);
    let live = true;
    db.rpc('my_family_teams', { p_club_id: clubId })
      .then(({ data, error }) => { if (live) setTeams(error || !Array.isArray(data) ? null : data as FamilyTeam[]); });
    return () => { live = false; };
  }, [clubId, userId, isLoading]);
  return teams;
}

export interface RollEntry { member_id: string; status: 'available' | 'maybe' | 'unavailable' | null; note: string | null; by_parent: boolean; here: boolean }

/** A session's answers and ticks. `roll` is null while loading; ticks show straight away and go back if they don't save. */
export function useTrainingRoll(eventId: string | undefined) {
  const [roll, setRoll] = useState<Map<string, RollEntry> | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(0);
  const [notSaved, setNotSaved] = useState(false);

  const load = useCallback(async () => {
    const db = getSupabaseClient();
    if (!db || !eventId) return;
    const { data, error } = await db.rpc('training_roll', { p_event_id: eventId });
    setFailed(!!error);
    if (!error) setRoll(new Map((data as RollEntry[]).map(r => [r.member_id, r])));
  }, [eventId]);
  useEffect(() => { load(); }, [load]);

  const mark = async (memberIds: string[], here: boolean) => {
    const db = getSupabaseClient();
    if (!db || !eventId || !memberIds.length) return;
    const show = (value: boolean) => setRoll(prev => {
      const next = new Map(prev);
      memberIds.forEach(id => next.set(id, { ...(next.get(id) || { member_id: id, status: null, note: null, by_parent: false }), here: value } as RollEntry));
      return next;
    });
    show(here);
    setNotSaved(false);
    setSaving(n => n + 1);
    const { error } = await db.rpc('mark_training_roll', { p_event_id: eventId, p_member_ids: memberIds, p_here: here });
    setSaving(n => n - 1);
    if (error) {
      show(!here);
      setNotSaved(true);
    }
  };

  return { roll, failed, load, mark, saving: saving > 0, notSaved };
}
