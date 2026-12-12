import { listActiveClubs } from '@/lib/supabase/club-lookup';
import { listNearYouAreas } from '@/lib/supabase/local-lookup';
import type { Club } from '@/lib/supabase/types';
import ClubsDirectory from './ClubsDirectory';

// The list comes from the server so the HTML search engines read has every club (SG-2); the browser then
// swaps in its own live list (live-now badges, search).
export default async function ClubsDirectoryPage() {
  const [clubs, areas] = await Promise.all([listActiveClubs(), listNearYouAreas()]);
  // ClubMetadataRow carries every field the tiles read (name, slug, logo, colour, ground, config)
  return <ClubsDirectory initialClubs={clubs as unknown as Club[]} areas={areas.filter(a => a.clubsPath)} />;
}
