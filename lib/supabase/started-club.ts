import { redirect } from 'next/navigation';
import { cupClubStartedFrom, isEventClub } from '@/lib/public-tournaments';
import { findClubBySlug, type ClubMetadataRow } from '@/lib/supabase/club-lookup';

/** The lookup can be 5 minutes behind (lib/edge-cache.ts), so a free tournament that has just become a club still
 *  looks like one. Asks the database itself; the lookup's own answer if it can't. */
export async function freshClub<T extends Pick<ClubMetadataRow, 'id' | 'slug' | 'config'>>(club: T): Promise<T> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return club;
  try {
    const res = await fetch(`${url}/rest/v1/clubs?select=slug,config&id=eq.${club.id}`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store' });
    const row = res.ok ? ((await res.json()) as Pick<ClubMetadataRow, 'slug' | 'config'>[])[0] : null;
    return row ? { ...club, ...row } : club;
  } catch {
    return club;
  }
}

/** /tournaments/{slug} of a real club: on to the cup it was started from (clubFromCup), or to the club's tournaments */
export async function sendToClubCup(slug: string, under: '' | '/admin' = '') {
  let club = await findClubBySlug(slug);
  if (club && under && isEventClub(club)) club = await freshClub(club);
  if (!club || isEventClub(club)) return;
  const cup = cupClubStartedFrom(club, slug);
  redirect(`/${club.slug}${under}/tournaments${cup ? `/${cup}` : ''}`);
}
