// Local search: football clubs by council area (/clubs/{council}) and the "Play football in {suburb}" block
// on a club's home page. Pure helpers; the reads are in lib/supabase/local-lookup.ts.
import { councilPlace, type Council } from './councils';

export const areaPath = (c: Pick<Council, 'key'>) => `/clubs/${c.key}`;

/** A council area linked from the home page: its closures page, and its clubs page once that is indexable */
export interface NearYouArea { key: string; place: string; state: string; closuresPath: string; clubsPath?: string }

/** What a club fields, in its own team names. Junior teams fold into one "Juniors U6 to U12" chip:
 *  the age range helps "junior football {suburb}" searches without naming each kids' team. */
export interface LocalTeam { name: string; age_group?: string | null; is_junior: boolean }

const ageNum = (a?: string | null) => {
  const m = a?.match(/^U(\d+)$/i);
  return m ? Number(m[1]) : null;
};

export function teamChips(teams: LocalTeam[]): string[] {
  const seniors = teams.filter(t => !t.is_junior).map(t => t.name.trim()).filter(Boolean);
  const juniors = teams.filter(t => t.is_junior);
  const ages = juniors.map(t => ageNum(t.age_group)).filter((n): n is number => n !== null).sort((a, b) => a - b);
  const junior = !juniors.length ? [] : ages.length === 0 ? ['Juniors'] : ages[0] === ages[ages.length - 1] ? [`Juniors U${ages[0]}`] : [`Juniors U${ages[0]} to U${ages[ages.length - 1]}`];
  return [...new Set([...junior, ...seniors])];
}

/** '$120 a year' from the club's cheapest active membership plan */
export interface LocalPlan { price_cents: number; duration_months: number }

export function planPrice(plan: LocalPlan | null | undefined, currency = 'AUD'): string | null {
  if (!plan || !(plan.price_cents > 0)) return null;
  const amount = plan.price_cents / 100;
  const money = new Intl.NumberFormat('en-AU', { style: 'currency', currency, minimumFractionDigits: Number.isInteger(amount) ? 0 : 2 }).format(amount);
  const d = plan.duration_months;
  const per = d === 12 ? ' a year' : d === 1 ? ' a month' : d > 1 ? ` for ${d} months` : '';
  return `${money}${per}`;
}

const list = (items: string[]) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

/** One self-contained sentence or three about a club that search engines and AI answers can quote */
export function playSentence(o: { name: string; place?: string | null; chips: string[]; ground?: string | null; price?: string | null }): string {
  const parts = [`${o.name} is a football (soccer) club${o.place ? ` in ${o.place}` : ''}.`];
  if (o.chips.length) parts.push(`It fields ${list(o.chips.map(c => (/^Juniors/.test(c) ? c.replace(/^Juniors/, 'junior teams') : c)))}${o.ground ? `, with home games at ${o.ground}` : ''}.`);
  else if (o.ground) parts.push(`Home games are at ${o.ground}.`);
  if (o.price) parts.push(`Membership starts at ${o.price}.`);
  return parts.join(' ');
}

export interface AreaClub {
  name: string;
  suburb: string;
  ground: string;
  chips: string[];
  price: string | null;
  nextGame: string | null;
}

/** The area page's first answer: which clubs, where, and from what price */
export function areaAnswer(council: Pick<Council, 'key'>, clubs: AreaClub[]): string {
  const place = councilPlace(council);
  if (!clubs.length) return `No football clubs in the ${place} council area run their site on itsfootball.club yet.`;
  if (clubs.length === 1) {
    const c = clubs[0];
    return `One football (soccer) club in the ${place} council area runs on itsfootball.club: ${c.name}, at ${c.ground} in ${c.suburb}.${c.chips.length ? ` It fields ${list(c.chips.map(x => x.replace(/^Juniors/, 'junior teams')))}.` : ''}${c.price ? ` Membership starts at ${c.price}.` : ''}`;
  }
  const suburbs = [...new Set(clubs.map(c => c.suburb))];
  return `${clubs.length} football (soccer) clubs in the ${place} council area run on itsfootball.club: ${list(clubs.map(c => c.name))}. They play in ${list(suburbs)}.`;
}

/** Google is told about an area page only when it is more than one club's details copied out:
 *  two or more clubs, or one club with a game coming up. */
export const isIndexableArea = (clubCount: number, hasUpcoming: boolean) => clubCount >= 2 || (clubCount === 1 && hasUpcoming);
