// Club home page. The page itself is a client component (ClubHome.tsx); this server wrapper adds the
// "Play football in {suburb}" block and the home ground links from the club's own data, so they are in
// the HTML that search engines and AI crawlers read.
import PlayFootball from '@/components/PlayFootball';
import { clubTimeZone } from '@/lib/dates';
import { groundPath } from '@/lib/grounds';
import { findClubBySlug } from '@/lib/supabase/club-lookup';
import { findClubLocal } from '@/lib/supabase/local-lookup';
import { isPrivateClub } from '@/lib/public-tournaments';
import ClubHome from './ClubHome';

export default async function ClubPage({ params }: { params: Promise<{ clubSlug: string }> }) {
  const club = await findClubBySlug((await params).clubSlug);
  // A private club shows its members' page instead; nothing local to add for it
  const local = club && !isPrivateClub(club) ? await findClubLocal(club) : null;
  return (
    <ClubHome
      params={params}
      play={club && local ? <PlayFootball club={club} local={local} timeZone={clubTimeZone(club)} /> : null}
      homeGround={local?.ground ? { path: groundPath(local.ground), area: local.area } : null}
    />
  );
}
