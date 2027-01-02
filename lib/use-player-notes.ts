'use client';

import { useCallback, useEffect, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth-context';

// Notes home (player_notes, migration 20261217). Never cached in the browser: they're about children.

export interface PlayerNote { id: string; member_id: string; body: string; about: string; about_at: string; author_name: string; created_at: string; read_at: string | null }
const COLUMNS = 'id, member_id, body, about, about_at, author_name, created_at, read_at';

/** The notes coaches sent about these children, newest first; [] before the migration or for anyone else.
 *  `markRead` tells the club they've been seen, but what was new stays marked new on this screen. */
export function useFamilyNotes(clubId: string, childIds: string[]) {
  const { user } = useAuth();
  const userId = user?.id;
  const [got, setGot] = useState<{ key: string; notes: PlayerNote[] } | null>(null);
  const ids = childIds.join(',');
  const key = userId && ids ? `${clubId}:${userId}:${ids}` : '';
  useEffect(() => {
    const db = getSupabaseClient();
    if (!db || !key) return;
    let live = true;
    db.from('player_notes').select(COLUMNS).eq('club_id', clubId).in('member_id', ids.split(',')).is('removed_at', null)
      .order('created_at', { ascending: false }).limit(100)
      .then(({ data }) => { if (live) setGot({ key, notes: (data as PlayerNote[] | null) || [] }); });
    return () => { live = false; };
  }, [clubId, ids, key]);
  const markRead = useCallback(() => {
    void getSupabaseClient()?.rpc('mark_player_notes_read', { p_club_id: clubId }).then(() => undefined);
  }, [clubId]);
  return { notes: key && got?.key === key ? got.notes : [], markRead };
}

/** A player's earlier notes, for the coach writing the next one */
export async function earlierNotes(memberId: string): Promise<PlayerNote[]> {
  const { data } = await getSupabaseClient()!.from('player_notes').select(COLUMNS).eq('member_id', memberId).is('removed_at', null)
    .order('created_at', { ascending: false }).limit(3);
  return (data as PlayerNote[] | null) || [];
}
