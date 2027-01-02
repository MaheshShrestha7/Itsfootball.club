import { cachedPublicJson } from '../edge-cache';
import { isYearReview, type YearReview } from '../year-review';

/** A club's published Year in review (migration 20261226): that year's, or its latest without a year.
 *  null when nothing is published, undefined when Supabase couldn't be asked. */
export async function publishedYearReview(clubId: string, year?: number, ttlSeconds = 0): Promise<YearReview | null | undefined> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return undefined;
  const call = `${url}/rest/v1/rpc/published_year_review?p_club=${clubId}${year ? `&p_year=${year}` : ''}`;
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  if (ttlSeconds) {
    const hit = await cachedPublicJson<{ report?: unknown }>(call, headers, ttlSeconds);
    return isYearReview(hit?.report) ? hit.report : null;
  }
  try {
    const res = await fetch(call, { headers, cache: 'no-store' });
    if (!res.ok) return res.status === 404 ? null : undefined; // 404: the migration hasn't run
    const hit = (await res.json()) as { report?: unknown } | null;
    return isYearReview(hit?.report) ? hit.report : null;
  } catch {
    return undefined;
  }
}
