import JsonLd from '@/components/JsonLd';
import { findClubHomeGround } from '@/lib/supabase/grounds-lookup';
import { clubAboutSchema } from '@/lib/schema';
import { findClubBySlug } from '@/lib/supabase/club-lookup';

export default async function ClubAboutSchema({ params }: { params: Promise<{ clubSlug: string }> }) {
  const club = await findClubBySlug((await params).clubSlug);
  return club ? <JsonLd data={clubAboutSchema(club, await findClubHomeGround(club.id))} /> : null;
}
