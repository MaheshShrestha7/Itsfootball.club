'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabase/client';
import { cleanPlan, type SubPlan } from '@/lib/sub-plan';

/**
 * One game's sub plan (match_sub_plans, migration 20261215). `ready` stays false until the table answers,
 * so Sub plan is hidden on a database that doesn't have it yet. A change shows straight away; one that
 * couldn't be sent waits on this phone and goes when the signal is back.
 * shortcut: two phones changing one plan at once, the last save wins; make the changes in the database if clubs hit that.
 */
export function useSubPlan(clubId: string | undefined, matchId: string | undefined) {
  const [got, setGot] = useState<{ matchId: string; plan: SubPlan | null } | null>(null);
  const [unsent, setUnsent] = useState(false);
  const waiting = useRef<{ club_id: string; match_id: string; plan: SubPlan } | null>(null);
  const sending = useRef(false);

  const load = useCallback(async () => {
    const db = getSupabaseClient();
    if (!db || !matchId || waiting.current) return;
    const { data, error } = await db.from('match_sub_plans').select('plan').eq('match_id', matchId).maybeSingle();
    if (!error && !waiting.current) setGot({ matchId, plan: cleanPlan(data?.plan) });
  }, [matchId]);

  const send = useCallback(async (): Promise<boolean> => {
    const db = getSupabaseClient();
    if (!db || sending.current) return false;
    sending.current = true;
    let sent = true;
    while (waiting.current && sent) {
      const row = waiting.current;
      const { error } = await db.from('match_sub_plans').upsert({ ...row, updated_at: new Date().toISOString() });
      sent = !error;
      if (sent && waiting.current === row) waiting.current = null;
    }
    sending.current = false;
    setUnsent(!sent);
    return sent;
  }, []);

  useEffect(() => {
    void load();
    // Back on this screen, or back in signal: send what's waiting, then pick up another phone's changes
    const refresh = () => { if (document.visibilityState === 'visible') void send().then(load); };
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.removeEventListener('online', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [load, send]);

  const save = useCallback((plan: SubPlan): Promise<boolean> => {
    if (!clubId || !matchId) return Promise.resolve(false);
    setGot({ matchId, plan });
    waiting.current = { club_id: clubId, match_id: matchId, plan };
    return send();
  }, [clubId, matchId, send]);

  const mine = got && got.matchId === matchId ? got : null;
  return { ready: !!mine, plan: mine?.plan ?? null, save, unsent };
}
