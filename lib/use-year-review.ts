'use client';

import { useCallback, useEffect, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabase/client';
import { emptySettings, isYearReview, readSettings, yearTeaser, type YearReview, type YearSettings, type YearTeaser } from '@/lib/year-review';
import { useAutosaved } from '@/lib/use-match-reviews';

// The Year in review's saved parts (migration 20261226): what the admin turned off or picked, and the
// published copy. Without a database (local preview) they stay in this browser.

const LOCAL_KEY = 'itsfootball_year_review_v1';
interface Row { settings: YearSettings; report: YearReview | null; publishedAt: string | null }
const readLocal = (): Record<string, Partial<Row>> => { try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}') || {}; } catch { return {}; } };
const keyOf = (clubId: string, year: number) => `${clubId}:${year}`;

async function readRow(clubId: string, year: number): Promise<Row | null> {
  const sb = getSupabaseClient();
  if (!sb) {
    const x = readLocal()[keyOf(clubId, year)];
    return { settings: readSettings(x?.settings), report: x?.report || null, publishedAt: x?.publishedAt || null };
  }
  const { data, error } = await sb.from('year_reviews').select('settings, report, published_at').eq('club_id', clubId).eq('year', year).maybeSingle();
  if (error) return null;
  return { settings: readSettings(data?.settings), report: isYearReview(data?.report) ? data.report : null, publishedAt: data?.published_at || null };
}
async function writeRow(clubId: string, year: number, change: Partial<Row>): Promise<boolean> {
  const sb = getSupabaseClient();
  if (!sb) {
    const local = readLocal(), k = keyOf(clubId, year);
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify({ ...local, [k]: { ...local[k], ...change } })); return true; } catch { return false; }
  }
  // Only the columns sent change on a row that's already there
  const { error } = await sb.from('year_reviews').upsert({
    club_id: clubId, year, updated_at: new Date().toISOString(),
    ...(change.settings ? { settings: change.settings } : {}),
    ...('report' in change ? { report: change.report, published_at: change.publishedAt } : {}),
  }, { onConflict: 'club_id,year' });
  return !error;
}

/** The admin's choices for one year, saved as they change */
export function useYearSettings(clubId: string, year: number) {
  const { value, ...rest } = useAutosaved<YearSettings>(keyOf(clubId, year), emptySettings(),
    useCallback(async () => (await readRow(clubId, year))?.settings ?? null, [clubId, year]),
    useCallback((settings: YearSettings) => writeRow(clubId, year, { settings }), [clubId, year]));
  return { settings: value, ...rest };
}

/** The published copy: `publish(report)` puts it up or replaces it, `publish(null)` takes it down */
export function useYearPublished(clubId: string, year: number) {
  const key = keyOf(clubId, year);
  const [state, setState] = useState<{ key: string; report: YearReview | null; at: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    void readRow(clubId, year).catch(() => null).then(r => { if (live && r) setState({ key, report: r.report, at: r.publishedAt }); });
    return () => { live = false; };
  }, [clubId, year, key]);
  const publish = useCallback(async (report: YearReview | null) => {
    setBusy(true);
    setFailed(false);
    const at = report ? new Date().toISOString() : null;
    const ok = await writeRow(clubId, year, { report, publishedAt: at }).catch(() => false);
    setBusy(false);
    setFailed(!ok);
    if (ok) setState({ key, report, at });
    return ok;
  }, [clubId, year, key]);
  const current = state?.key === key ? state : null;
  return { ready: !!current, report: current?.report ?? null, at: current?.at ?? null, busy, failed, publish };
}

/** The club's latest published year, for its About page */
export function useYearTeaser(clubId: string): YearTeaser | null {
  const [teaser, setTeaser] = useState<YearTeaser | null>(null);
  useEffect(() => {
    let live = true;
    const sb = getSupabaseClient();
    if (!sb || !clubId) return;
    void sb.rpc('published_year_review', { p_club: clubId }).then(({ data, error }) => {
      if (live) setTeaser(!error && isYearReview(data?.report) ? yearTeaser(data.report) : null);
    });
    return () => { live = false; };
  }, [clubId]);
  return teaser;
}
