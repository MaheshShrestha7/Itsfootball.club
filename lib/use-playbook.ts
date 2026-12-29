'use client';

import { useCallback, useEffect, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabase/client';
import { cleanBoards, type TacticsBoard } from '@/lib/tactics-board';

// Without a database (local preview) the playbook stays in this browser
const LOCAL_KEY = 'itsfootball_playbook_v1';

/**
 * A club's playbook (table club_playbooks, migration 20261230): tactics boards kept for every game.
 * `ready` stays false until the table answers, so the playbook is hidden on a database that doesn't have it yet.
 * shortcut: two coaches saving at once, the last save wins; compare updated_at if clubs hit that.
 */
export function usePlaybook(clubId?: string) {
  const [plays, setPlays] = useState<TacticsBoard[] | null>(null);

  useEffect(() => {
    if (!clubId) return;
    let live = true;
    setPlays(null);
    void (async () => {
      const sb = getSupabaseClient();
      let raw: unknown = null;
      if (sb) {
        const { data, error } = await sb.from('club_playbooks').select('boards').eq('club_id', clubId).maybeSingle();
        if (error) return; // no table yet, or offline: the playbook stays hidden
        raw = data?.boards;
      } else {
        try { raw = JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}')[clubId]; } catch { /* nothing saved */ }
      }
      if (live) setPlays(cleanBoards(raw, false));
    })();
    return () => { live = false; };
  }, [clubId]);

  const save = useCallback(async (next: TacticsBoard[]): Promise<boolean> => {
    if (!clubId) return false;
    const sb = getSupabaseClient();
    if (sb) {
      const { error } = await sb.from('club_playbooks').upsert({ club_id: clubId, boards: next, updated_at: new Date().toISOString() });
      if (error) return false;
    } else {
      try {
        const all = JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}');
        localStorage.setItem(LOCAL_KEY, JSON.stringify({ ...all, [clubId]: next }));
      } catch { return false; }
    }
    setPlays(next);
    return true;
  }, [clubId]);

  return { ready: plays !== null, plays: plays || [], save };
}
