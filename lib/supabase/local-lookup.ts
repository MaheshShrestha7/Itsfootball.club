// Server reads for local search pages (public key, so row level security applies). Every read degrades to
// "nothing" on failure: an area page then lists fewer details, never errors.
import { isUnclaimedClub } from '@/lib/public-tournaments';
import { listActiveClubs, publicQuery } from './club-lookup';
import { clubsWithHomeGrounds, findClubHomeGround, listGrounds } from './grounds-lookup';
import { COUNCILS, councilByKey, councilPath, councilPlace, type Council } from '../councils';
import { groundPath, type GroundClub, type GroundRow } from '../grounds';
import { areaPath, isIndexableArea, planPrice, teamChips, type AreaClub, type LocalPlan, type LocalTeam, type NearYouArea } from '../local-clubs';

type TeamRow = LocalTeam & { club_id: string };
type PlanRow = LocalPlan & { club_id: string };

const inList = (ids: string[]) => `in.(${ids.map(encodeURIComponent).join(',')})`;
const todayIso = () => new Date().toISOString().slice(0, 10);

async function teamsAndPlans(clubIds: string[]) {
  if (!clubIds.length) return { teams: [] as TeamRow[], plans: [] as PlanRow[], currency: new Map<string, string>() };
  const [teams, plans, settings] = await Promise.all([
    publicQuery<TeamRow>(`club_teams?select=club_id,name,age_group,is_junior&club_id=${inList(clubIds)}&is_active=eq.true&order=sort_order`, 300),
    publicQuery<PlanRow>(`membership_plans?select=club_id,price_cents,duration_months&club_id=${inList(clubIds)}&is_active=eq.true&price_cents=gt.0&order=price_cents`, 300),
    publicQuery<{ club_id: string; currency: string | null }>(`club_payment_settings?select=club_id,currency&club_id=${inList(clubIds)}`, 300),
  ]);
  return {
    teams: teams || [],
    plans: plans || [],
    currency: new Map((settings || []).filter(s => s.currency).map(s => [s.club_id, s.currency!.toUpperCase()])),
  };
}

const priceFor = (clubId: string, plans: PlanRow[], currency: Map<string, string>) =>
  planPrice(plans.find(p => p.club_id === clubId), currency.get(clubId) || 'AUD');

export interface AreaClubRow extends AreaClub, GroundClub {
  groundPath: string;
  nextGameIso: string | null;
  /** The club's cover photo (Admin -> Branding), shown on its card; null keeps the plain card */
  banner_url: string | null;
  /** An unclaimed club profile (Mission Control): tagged, and no Join button */
  unclaimed: boolean;
}

/** Clubs that chose to be listed in the grounds directory (Admin -> Branding) with a home ground in the council */
export async function listAreaClubs(key: string): Promise<{ council: Council; grounds: GroundRow[]; clubs: AreaClubRow[] } | null> {
  const council = councilByKey(key.toLowerCase());
  if (!council) return null;
  const [all, homeClubs] = await Promise.all([listGrounds(), clubsWithHomeGrounds()]);
  const grounds = all.filter(g => g.council_key === council.key).sort((a, b) => a.name.localeCompare(b.name));
  const byId = new Map(grounds.map(g => [g.id, g]));
  const listed = homeClubs.filter(c => c.grounds_directory_listed && byId.has(c.home_ground_id));
  const ids = listed.map(c => c.id);
  const [{ teams, plans, currency }, games, active] = await Promise.all([
    teamsAndPlans(ids),
    ids.length
      ? publicQuery<{ club_id: string; match_date: string }>(`matches?select=club_id,match_date&club_id=${inList(ids)}&status=eq.upcoming&match_date=gte.${todayIso()}&order=match_date&limit=200`, 300)
      : Promise.resolve([]),
    listActiveClubs(),
  ]);
  const banners = new Map(active.map(c => [c.id, c.banner_url]));
  const unclaimed = new Set(active.filter(isUnclaimedClub).map(c => c.id));
  const clubs = listed.map(c => {
    const g = byId.get(c.home_ground_id)!;
    const next = (games || []).find(m => m.club_id === c.id)?.match_date || null;
    return {
      id: c.id, slug: c.slug, name: c.name, short_name: c.short_name, logo_url: c.logo_url, primary_color: c.primary_color,
      banner_url: banners.get(c.id) || null,
      unclaimed: unclaimed.has(c.id),
      suburb: g.suburb, ground: g.name, groundPath: groundPath(g),
      chips: teamChips(teams.filter(t => t.club_id === c.id)),
      price: priceFor(c.id, plans, currency),
      nextGame: next ? new Date(next).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Australia/Sydney' }) : null,
      nextGameIso: next,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
  return { council, grounds, clubs };
}

export interface ClubLocal {
  ground: GroundRow | null;
  /** 'Austral NSW' */
  place: string | null;
  chips: string[];
  price: string | null;
  /** The area page, only when the club is listed there */
  area: { path: string; name: string } | null;
  training: { title: string; start_time: string; location: string | null; category: string } | null;
}

/** Everything the club home page's "Play football in {suburb}" block shows, from the club's own data */
export async function findClubLocal(club: { id: string }): Promise<ClubLocal> {
  const ground = await findClubHomeGround(club.id);
  const [{ teams, plans, currency }, listed, training] = await Promise.all([
    teamsAndPlans([club.id]),
    ground ? publicQuery<{ grounds_directory_listed: boolean }>(`clubs?select=grounds_directory_listed&id=eq.${encodeURIComponent(club.id)}`, 300) : Promise.resolve([]),
    // Public training or trial days only: the club already shows these on its own events page
    publicQuery<ClubLocal['training'] & object>(`events?select=title,start_time,location,category&club_id=eq.${encodeURIComponent(club.id)}&is_public=eq.true&category=in.(training,trial)&start_time=gte.${new Date().toISOString()}&order=start_time&limit=1`, 300),
  ]);
  const council = ground ? councilByKey(ground.council_key) : undefined;
  return {
    ground,
    place: ground ? `${ground.suburb} ${ground.state}` : null,
    chips: teamChips(teams),
    price: priceFor(club.id, plans, currency),
    area: council && listed?.[0]?.grounds_directory_listed ? { path: areaPath(council), name: councilPlace(council) } : null,
    training: training?.[0] || null,
  };
}

/**
 * Council areas to link from the home page, /grounds and /clubs: every council with a ground in the directory
 * (its closures page is indexed), plus its clubs page once that passes the same rule as the page and sitemap.
 */
export async function listNearYouAreas(): Promise<NearYouArea[]> {
  const [grounds, homeClubs] = await Promise.all([listGrounds(), clubsWithHomeGrounds()]);
  const councilOf = new Map(grounds.map(g => [g.id, g.council_key]));
  const listed = homeClubs.filter(c => c.grounds_directory_listed && councilOf.get(c.home_ground_id));
  const games = listed.length
    ? (await publicQuery<{ club_id: string }>(`matches?select=club_id&club_id=${inList(listed.map(c => c.id))}&status=eq.upcoming&match_date=gte.${todayIso()}&limit=1000`, 600)) || []
    : [];
  const playing = new Set(games.map(m => m.club_id));
  return COUNCILS.filter(c => grounds.some(g => g.council_key === c.key)).map(c => {
    const clubs = listed.filter(l => councilOf.get(l.home_ground_id) === c.key);
    const place = councilPlace(c);
    return {
      key: c.key, place, state: c.state, closuresPath: councilPath(c),
      clubsPath: isIndexableArea(clubs.length, clubs.some(l => playing.has(l.id))) ? areaPath(c) : undefined,
    };
  }).sort((a, b) => a.place.localeCompare(b.place));
}
