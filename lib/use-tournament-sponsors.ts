'use client';

// A tournament's own sponsors (migration 20261196), read straight from the database: they're not part
// of the background sync. Visitors read the active ones; the club's Tournaments editors read and
// change them all (row-level security). `ready` stays false until the table exists.
// With several age groups (migration 20261205) there is one list for the whole tournament, saved on its
// first age group: `sponsors` holds the ones shown in this age group, `all` the whole list.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabase/client';
import { showsInAgeGroup, type TournamentSponsor } from '@/lib/tournament-sponsors';

export function useTournamentSponsors(tournamentId: string | undefined) {
  const [all, setAll] = useState<TournamentSponsor[]>([]);
  const [ready, setReady] = useState(false);
  // logo_size arrives with migration 20261199; until then the admin's Logo size choice stays hidden
  const [hasLogoSize, setHasLogoSize] = useState(false);
  // age_group_ids arrives with migration 20261205; until then each age group keeps its own list
  const [hasAgeGroups, setHasAgeGroups] = useState(false);
  const probed = useRef<Promise<{ logoSize: boolean; ageGroups: boolean }> | null>(null);
  // The tournament's first age group: where shared sponsors are saved
  const [rootId, setRootId] = useState(tournamentId);

  const reload = useCallback(async () => {
    const db = getSupabaseClient();
    if (!db || !tournamentId) return;
    probed.current ??= Promise.all([
      db.from('tournament_sponsors').select('logo_size').limit(1),
      db.from('tournament_sponsors').select('age_group_ids').limit(1),
    ]).then(([a, b]) => ({ logoSize: !a.error, ageGroups: !b.error }));
    const has = await probed.current;
    setHasLogoSize(has.logoSize);
    setHasAgeGroups(has.ageGroups);
    // Every age group of the tournament: the first one and the ones pointing at it
    let root = tournamentId;
    let family = [tournamentId];
    if (has.ageGroups) {
      const { data: t } = await db.from('tournaments').select('parent_id').eq('id', tournamentId).maybeSingle();
      root = (t as { parent_id: string | null } | null)?.parent_id || tournamentId;
      const { data: kids } = await db.from('tournaments').select('id').eq('parent_id', root);
      family = [...new Set([root, tournamentId, ...((kids || []) as { id: string }[]).map(k => k.id)])];
    }
    const { data, error } = await db.from('tournament_sponsors').select('*').in('tournament_id', family).order('display_order');
    setReady(!error);
    setRootId(root);
    if (!error) setAll((data || []) as TournamentSponsor[]);
  }, [tournamentId]);

  useEffect(() => { reload(); }, [reload]);

  const sponsors = useMemo(() => (tournamentId ? all.filter(s => showsInAgeGroup(s, tournamentId, rootId || tournamentId)) : []), [all, tournamentId, rootId]);

  /** Adds or changes one sponsor; returns an error message, or null when saved */
  const save = useCallback(async (fields: Partial<TournamentSponsor>, id?: string) => {
    const db = getSupabaseClient();
    if (!db || !tournamentId) return 'Not connected.';
    // With age groups every saved sponsor lives on the first age group (an older one moves there)
    const home = hasAgeGroups && 'age_group_ids' in fields ? { tournament_id: rootId } : {};
    const { error } = id
      ? await db.from('tournament_sponsors').update({ ...fields, ...home }).eq('id', id)
      // club_id is filled in by the database from the tournament
      : await db.from('tournament_sponsors').insert({ ...fields, tournament_id: tournamentId, club_id: '00000000-0000-0000-0000-000000000000', ...home });
    await reload();
    return error ? error.message : null;
  }, [tournamentId, rootId, hasAgeGroups, reload]);

  const remove = useCallback(async (id: string) => {
    const { error } = await getSupabaseClient()!.from('tournament_sponsors').delete().eq('id', id);
    await reload();
    return error ? error.message : null;
  }, [reload]);

  /** Saves new positions (from moveSponsor), showing them straight away */
  const reorder = useCallback(async (changes: { id: string; display_order: number }[]) => {
    if (!changes.length) return;
    setAll(prev => prev.map(s => ({ ...s, display_order: changes.find(c => c.id === s.id)?.display_order ?? s.display_order })));
    const db = getSupabaseClient()!;
    await Promise.all(changes.map(c => db.from('tournament_sponsors').update({ display_order: c.display_order }).eq('id', c.id)));
    await reload();
  }, [reload]);

  return { sponsors, all, rootId: rootId || tournamentId || '', ready, hasLogoSize, hasAgeGroups, save, remove, reorder };
}
