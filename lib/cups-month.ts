// Cups this month (/tournaments and /tournaments/month/{yyyy-mm}): every cup and gala day clubs on
// itsfootball.club host that month, the public maker cups, and outside cups our clubs entered (club events
// with linked games). Plus the cups finished that month and their winners. Facts from the data only.
import { SITE_TIME_ZONE, clubTimeZone, siteDay } from './dates';
import { formatMoney } from './finance';
import { MAKER_PATH, isEventClub, isHiddenClub, tournamentPagePath } from './public-tournaments';
import { eventPath, tournamentPath } from './slugs';
import { writeupPath } from './tournament-writeups';
import { PREVIEW_MIN_TEAMS } from './tournament-preview';
import { fetchActiveClubs, publicRows, slugsReady, type ClubMetadataRow } from './supabase/club-lookup';
import type { Tournament } from './supabase/types';

export const CUPS_PATH = '/tournaments';
export const monthPath = (month: string) => `${CUPS_PATH}/month/${month}`;
export const isMonth = (m: string) => /^20\d{2}-(0[1-9]|1[0-2])$/.test(m);
export const thisMonth = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: SITE_TIME_ZONE, year: 'numeric', month: '2-digit' }).format(now).slice(0, 7);
export const addMonths = (m: string, n: number) => {
  const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
/** "January 2027" */
export const monthName = (m: string, year = true) => new Date(`${m}-01T12:00:00Z`).toLocaleDateString('en-AU', { month: 'long', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
const shortDay = (d: string, zone?: string) => new Date(`${siteDay(d, zone)}T12:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export interface MonthCup {
  key: string;
  name: string;
  href: string;
  /** The preview, once the cup has a date and 4 teams */
  previewHref: string | null;
  date: string;
  host: { name: string; href: string } | null;
  place: string | null;
  tags: string[];
  /** "Entries close 15 Jan", "12 teams" */
  note: string;
  outside: boolean;
  entriesOpen: boolean;
  entryFeeCents: number | null;
}
export interface MonthWinner { name: string; href: string; date: string; winner: string }
export interface CupsMonth { month: string; cups: MonthCup[]; winners: MonthWinner[]; lead: string; faqs: { q: string; a: string }[] }

type CupRow = Pick<Tournament, 'id' | 'club_id' | 'name' | 'start_date' | 'end_date' | 'venue' | 'entry_fee_cents' | 'entry_deadline' | 'age_group' | 'prizes' | 'status' | 'event_id'> & { slug?: string | null; parent_id?: string | null };
type FinalRow = { tournament_id: string; home_team_name: string; away_team_name: string; home_score: number; away_score: number; home_penalty_score: number | null; away_penalty_score: number | null; winner_side?: 'home' | 'away' | null };

const inList = (ids: string[]) => ids.filter(id => /^[0-9a-f-]{36}$/i.test(id)).join(',');

/** Everything on in one month, from the public REST API. Hidden and private clubs are left out. */
export async function loadCupsMonth(month: string, now = new Date()): Promise<CupsMonth> {
  // Dates are saved as UTC times: ask for a day either side, then keep what falls in the month in each club's own time zone
  const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const from = shift(`${month}-01`, -1);
  const to = shift(`${addMonths(month, 1)}-01`, 1);
  const clubs = ((await fetchActiveClubs()) || []).filter(c => !isHiddenClub(c));
  const byId = new Map<string, ClubMetadataRow>(clubs.map(c => [c.id, c]));
  const eventSlug = (await slugsReady('events')) ? 'slug,' : '';

  // * so age_group, prizes and entry details come along where their migrations ran
  const [cups, events] = await Promise.all([
    publicRows<CupRow>(`tournaments?select=*&start_date=gte.${from}&start_date=lt.${to}&order=start_date,id&limit=200`, 300),
    publicRows<{ id: string; slug?: string | null; club_id: string; title: string; start_time: string; location: string | null }>(
      `events?select=id,${eventSlug}club_id,title,start_time,location&is_public=eq.true&start_time=gte.${from}&start_time=lt.${to}&order=start_time&limit=200`, 300),
  ]);
  const inMonth = (at: string, clubId: string) => siteDay(at, clubTimeZone(byId.get(clubId))).slice(0, 7) === month;
  const rows = (cups || []).filter(t => byId.has(t.club_id) && inMonth(t.start_date, t.club_id));
  const roots = rows.filter(t => !t.parent_id);
  const ids = rows.map(t => t.id);
  const monthEvents = (events || []).filter(e => byId.has(e.club_id) && inMonth(e.start_time, e.club_id));
  const eventIds = monthEvents.map(e => e.id);
  const [teams, finals, eventGames] = await Promise.all([
    ids.length ? publicRows<{ tournament_id: string }>(`tournament_participants?select=tournament_id&tournament_id=in.(${inList(ids)})`, 300) : [],
    ids.length ? publicRows<FinalRow>(`matches?select=tournament_id,home_team_name,away_team_name,home_score,away_score,home_penalty_score,away_penalty_score,winner_side&tournament_stage=eq.final&status=eq.completed&tournament_id=in.(${inList(ids)})`, 300) : [],
    eventIds.length ? publicRows<{ event_id: string; club_id: string }>(`matches?select=event_id,club_id&event_id=in.(${inList(eventIds)})`, 300) : [],
  ]);
  const teamCount = new Map<string, number>();
  for (const p of teams || []) teamCount.set(p.tournament_id, (teamCount.get(p.tournament_id) || 0) + 1);

  const list: MonthCup[] = roots.map(t => {
    const club = byId.get(t.club_id)!;
    const kids = rows.filter(x => x.parent_id === t.id);
    const family = [t, ...kids];
    const count = family.reduce((s, x) => s + (teamCount.get(x.id) || 0), 0);
    const maker = isEventClub(club);
    const href = maker ? tournamentPagePath(club.slug) : tournamentPath(club.slug, t);
    const prize = (t.prizes || []).find(p => p?.label?.trim() && p?.prize?.trim());
    const fee = t.entry_fee_cents ? formatMoney(t.entry_fee_cents, 'AUD').replace(/\.00$/, '') : '';
    const zone = clubTimeZone(club);
    const open = !!t.entry_deadline && siteDay(t.entry_deadline, zone) >= siteDay(now.toISOString(), zone) && t.status !== 'completed';
    const ages = kids.length ? family.map(x => x.age_group).filter((a): a is string => !!a) : t.age_group ? [t.age_group] : [];
    return {
      key: t.id, name: t.name, href,
      previewHref: !maker && !kids.length && (teamCount.get(t.id) || 0) >= PREVIEW_MIN_TEAMS ? writeupPath(club.slug, t, 'preview') : null,
      date: siteDay(t.start_date, zone), host: maker ? null : { name: club.name, href: `/${club.slug}` }, place: t.venue?.trim() || null,
      tags: [...ages, ...(count ? [`${count} teams`] : []), ...(fee ? [`${fee} a team`] : []), ...(prize ? [`${prize.label.trim()}: ${prize.prize.trim()}`] : [])],
      note: open ? `Entries close ${shortDay(t.entry_deadline!, zone)}` : t.status === 'completed' ? 'Finished' : count ? `${count} teams in` : '',
      outside: false, entriesOpen: open, entryFeeCents: t.entry_fee_cents ?? null,
    };
  });

  // Outside cups: a club event with games linked to it, that isn't the event of a hosted cup
  const hostedEvents = new Set(rows.map(t => t.event_id).filter(Boolean));
  for (const e of monthEvents) {
    if (!byId.has(e.club_id) || hostedEvents.has(e.id)) continue;
    const playing = [...new Set((eventGames || []).filter(g => g.event_id === e.id).map(g => byId.get(g.club_id)?.name).filter((n): n is string => !!n))];
    if (!playing.length) continue;
    const club = byId.get(e.club_id)!;
    list.push({
      key: e.id, name: e.title, href: eventPath(club.slug, e), previewHref: null, date: siteDay(e.start_time, clubTimeZone(club)),
      host: null, place: e.location?.trim() || null, tags: [`Playing: ${playing.join(', ')}`], note: 'Our clubs’ games and results', outside: true, entriesOpen: false, entryFeeCents: null,
    });
  }
  list.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));

  // Finished this month: the final's winner
  const winners: MonthWinner[] = [];
  for (const f of finals || []) {
    const t = rows.find(x => x.id === f.tournament_id);
    if (!t) continue;
    const club = byId.get(t.club_id)!;
    const pens = f.home_score === f.away_score;
    const [h, a] = pens ? [f.home_penalty_score ?? 0, f.away_penalty_score ?? 0] : [f.home_score, f.away_score];
    // A final saved with only who won (no score) still names the winner
    if (h === a && !f.winner_side) continue;
    winners.push({ name: t.parent_id ? `${t.name}${t.age_group ? ` ${t.age_group}` : ''}` : t.name, href: isEventClub(club) ? tournamentPagePath(club.slug) : tournamentPath(club.slug, t), date: siteDay(t.end_date || t.start_date, clubTimeZone(club)), winner: (h === a ? f.winner_side === 'home' : h > a) ? f.home_team_name : f.away_team_name });
  }
  winners.sort((a, b) => a.date.localeCompare(b.date));

  const open = list.filter(c => c.entriesOpen).length;
  const name = monthName(month);
  const lead = list.length
    ? `Clubs on itsfootball.club have ${list.length === 1 ? 'one cup' : `${list.length} cups and gala days`} on in ${name}.${open ? ` Entries are still open for ${open === 1 ? 'one of them' : `${open} of them`}.` : ''}`
    : `No cups are listed for ${name} yet. Clubs add theirs as they set them up.`;
  const faqs = [
    {
      q: `Are there football tournaments on in ${name}?`,
      a: list.length
        ? `Yes. Clubs on itsfootball.club have ${list.length} on: ${list.slice(0, 8).map(c => `the ${c.name} (${shortDay(c.date)})`).join(', ')}${list.length > 8 ? ' and more' : ''}.`
        : `None are listed on itsfootball.club yet. Clubs add their cups as they set them up.`,
    },
    {
      q: 'How do I enter a team in a cup?',
      a: 'Contact the host club. Each cup’s page shows the entry fee, the closing date and who to contact, where the host has added them.',
    },
    ...(winners.length ? [{ q: `Who won the cups in ${name}?`, a: winners.map(w => `${w.winner} won the ${w.name}.`).join(' ') }] : []),
  ];
  return { month, cups: list, winners, lead, faqs };
}

export { MAKER_PATH };
