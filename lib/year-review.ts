// The Year in review: a club's calendar year as a story people tap through (/{club}/2026), and can save
// as a video. Worked out from records the app already keeps; the admin only turns cards off and picks
// photos (migration 20261226). Pure, so the numbers can be checked without a browser
// (lib/year-review.check.ts). lib/year-story.ts draws it.
//
// The public site's rules carry over (as in lib/season-review.ts): teams that hide their scores never
// show goals, scorers or results, and juniors are named "Sam T.". A card with nothing on it is left out,
// and the story never counts up losses.
import type {
  Club, ClubEvent, ClubMember, ClubTeam, Match, MatchEvent, MediaGalleryItem, Sponsor, Tournament, TournamentParticipant,
} from '@/lib/supabase/types';
import { countsTowardClubRecord } from '@/lib/supabase/types';
import type { MatchStatLine } from '@/lib/match-stats';
import { clubResult, kickoff } from '@/lib/fixtures';
import { clubTimeZone, siteDay } from '@/lib/dates';
import { isJuniorFixture, juniorPublicName, teamOfMatch } from '@/lib/teams';
import { matchCardSponsors } from '@/lib/sponsors';

export type YearCardId = 'cover' | 'games' | 'goals' | 'quiz' | 'best' | 'ever' | 'cup' | 'events' | 'training' | 'photos' | 'thanks' | 'share';

/** Every card in order, with what the admin page says about it */
export const YEAR_CARDS: { id: YearCardId; name: string; from: string; missing: string; always?: boolean }[] = [
  { id: 'cover', name: 'Cover', from: 'Your club name, colours and a photo, or your crest when there is no photo.', missing: '', always: true },
  { id: 'games', name: 'Our games', from: 'Every finished club game this year, and how many players had a game.', missing: 'No finished games this year' },
  { id: 'goals', name: 'Our goals', from: 'Goals scored in club games. In-house games and your own cups are kept out.', missing: 'Needs five goals or more' },
  { id: 'quiz', name: 'Guess the top scorer', from: 'Your top three scorers from Match Centre, in a mixed-up order.', missing: 'Needs three scorers with one clear leader' },
  { id: 'best', name: 'The one to remember', from: 'The win with the most goals in it, with its scorers.', missing: 'No wins saved this year' },
  { id: 'ever', name: 'Never missed a game', from: 'Players who played every game. Shirts carry first names.', missing: 'Needs five games or more, and someone who played them all' },
  { id: 'cup', name: 'Our own cup', from: 'A tournament you hosted, with its final and Player of the Tournament.', missing: 'No finished tournament this year' },
  { id: 'events', name: 'Our events', from: 'Every public event you have held, except training.', missing: 'Needs two events or more' },
  { id: 'training', name: 'Training', from: 'Training sessions in Events and training.', missing: 'No training held this year' },
  { id: 'photos', name: 'Photos of the year', from: 'Your photo gallery. Choose which photos stay in below.', missing: 'Needs three photos in the gallery' },
  { id: 'thanks', name: 'Thank you', from: 'Your sponsors, biggest first.', missing: 'No sponsors on your site' },
  { id: 'share', name: 'Picture to share', from: 'The year on one picture, sized for Instagram and WhatsApp stories.', missing: '', always: true },
];

export type YearCard =
  | { id: 'cover'; photo: string }
  | { id: 'games'; title: string; n: number; sub: string; rows: { badge: string; text: string; n: number | null }[] }
  | { id: 'goals'; title: string; n: number; sub: string }
  | { id: 'quiz'; options: { name: string; goals: number }[]; answer: string }
  | { id: 'best'; sub: string; home: string; away: string; score: string; homeLogo: string; awayLogo: string; scorers: { name: string; min: string }[] }
  | { id: 'ever'; title: string; sub: string; players: { name: string; number: string }[] }
  | { id: 'cup'; title: string; sub: string; photo: string; result: { winner: string; loser: string; ws: string; ls: string } | null; note: string }
  | { id: 'events'; title: string; photo: string; rows: { badge: string; name: string; place: string }[] }
  | { id: 'training'; title: string; sub: string; month: string; first: number; days: number; held: number[]; due: number[] }
  | { id: 'photos'; photos: string[]; albums: string[] }
  | { id: 'thanks'; sponsors: { name: string; logo: string; top: boolean }[] }
  | { id: 'share'; photo: string; title: string; nums: [string, string][]; next: { text: string; at: string } | null };

/** The story as published: plain JSON, so visitors see exactly what the admin checked */
export interface YearReview {
  kind: 'year-review';
  v: 1;
  year: number;
  club: { name: string; short: string; logo: string; primary: string; secondary: string; site: string };
  cards: YearCard[];
}
export const isYearReview = (x: unknown): x is YearReview =>
  !!x && typeof x === 'object' && (x as YearReview).kind === 'year-review' && Array.isArray((x as YearReview).cards) && !!(x as YearReview).club;

/** What the admin chooses, saved with the story (year_reviews.settings) */
export interface YearSettings { off: YearCardId[]; photosOff: string[]; cover: string | null; cup: string | null; events: string | null }
export const emptySettings = (): YearSettings => ({ off: [], photosOff: [], cover: null, cup: null, events: null });
export function readSettings(x: unknown): YearSettings {
  const s = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string') : []);
  const id = (v: unknown) => (typeof v === 'string' && v ? v : null);
  return { off: list(s.off).filter((k): k is YearCardId => YEAR_CARDS.some(c => c.id === k && !c.always)), photosOff: list(s.photosOff), cover: id(s.cover), cup: id(s.cup), events: id(s.events) };
}

/** /ancc/2026. Plain <a> links only: middleware.ts serves it, and it skips prefetches */
export const yearReviewPath = (slug: string, year: number) => `/${slug}/${year}`;

/** The club page shows the card until 31 January; after that the About page does */
export const onClubHome = (year: number, today: string) => today < `${year + 1}-02-01`;

/** The year an admin starts on: this one from November, else the one that just finished */
export const defaultReviewYear = (today: string) => Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) >= 11 ? 0 : 1);

export interface YearReviewInput {
  club: Pick<Club, 'id' | 'name' | 'slug'> & Partial<Club>;
  year: number;
  teams: ClubTeam[];
  members: ClubMember[];
  juniorIds: Set<string>;
  matches: Match[];
  matchEvents: MatchEvent[];
  /** Player stats per game; {} when they can't be read */
  statLines: Record<string, MatchStatLine[]>;
  events: ClubEvent[];
  tournaments: Tournament[];
  participants: TournamentParticipant[];
  gallery: MediaGalleryItem[];
  sponsors: Sponsor[];
  settings: YearSettings;
  now: number;
}

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen', 'Twenty'];
const Num = (n: number) => WORDS[n] ?? n.toLocaleString('en-AU');
const num = (n: number) => Num(n).toLowerCase();
const plural = (n: number, one: string) => (n === 1 ? one : `${one}s`);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const names = (list: string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
const firstName = (full: string) => full.trim().split(/\s+/)[0] || '';
// Days are 'YYYY-MM-DD' in the club's time zone
const shortDay = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1].slice(0, 3)}`;
const longDay = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const weekday = (d: string) => (new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 = Monday

/** "ANCC joins MNFC Cup 2026" -> "MNFC Cup": the club and the year are already on every card */
export function shortTitle(title: string, club: { name: string; short_name?: string }): string {
  let t = title.trim();
  for (const own of [club.name, club.short_name]) {
    if (own && t.toLowerCase().startsWith(`${own.toLowerCase()} `)) t = t.slice(own.length).trim();
  }
  t = t.replace(/^(joins|at|in)\s+/i, '').replace(/[\s,(-]*\b20\d\d\b\)?$/, '').trim();
  return t || title.trim();
}

interface Photo { id: string; url: string; album: string; cover: boolean; eventId: string | null; tournamentId: string | null }
/** The year's gallery photos: by the event they're from, else by when they were added */
export function yearPhotos(i: Pick<YearReviewInput, 'club' | 'year' | 'gallery' | 'events'>): Photo[] {
  const zone = clubTimeZone(i.club);
  return i.gallery
    .filter(g => g.club_id === i.club.id && g.media_type === 'image' && g.media_url)
    .map(g => ({ g, at: i.events.find(e => e.id === g.event_id)?.start_time || g.created_at || '' }))
    .filter(({ at }) => at && siteDay(at, zone).startsWith(`${i.year}-`))
    .sort((a, b) => a.at.localeCompare(b.at))
    .map(({ g }) => ({ id: g.id, url: g.media_url, album: g.album_name || '', cover: !!g.is_album_cover, eventId: g.event_id || null, tournamentId: g.tournament_id || null }));
}

export interface BuiltYearReview {
  review: YearReview;
  /** Cards the club's records can fill, whether or not they're switched off */
  available: YearCardId[];
  /** Results worth checking before publishing: our players have more goals saved than the score gives us */
  checks: { matchId: string; text: string }[];
}

export function buildYearReview(i: YearReviewInput): BuiltYearReview {
  const zone = clubTimeZone(i.club);
  const day = (iso: string) => siteDay(iso, zone);
  const inYear = (iso: string | null | undefined) => !!iso && day(iso).startsWith(`${i.year}-`);
  const short = i.club.short_name || i.club.name;
  const teams = i.teams.filter(t => t.club_id === i.club.id);
  const member = new Map(i.members.map(m => [m.id, m]));
  const nameOf = (id: string) => { const full = member.get(id)?.full_name || ''; return i.juniorIds.has(id) ? juniorPublicName(full) : full; };
  const hidden = (m: Match) => !!teamOfMatch(m, teams)?.hide_public_scores;
  const cards = new Map<YearCardId, YearCard>();

  // --------------------------------------------------------------- Games
  const games = i.matches
    .filter(m => m.club_id === i.club.id && m.status === 'completed' && countsTowardClubRecord(m) && inYear(m.match_date))
    .sort((a, b) => a.match_date.localeCompare(b.match_date));
  const scored = games.filter(m => !hidden(m));
  const linesOf = (m: Match) => (i.statLines[m.id] || []).filter(l => member.has(l.member_id));
  const played = new Set(games.flatMap(m => linesOf(m).filter(l => l.played).map(l => l.member_id)));
  if (games.length) {
    const tally = (key: (m: Match) => string) => {
      const out = new Map<string, Match[]>();
      for (const m of games) out.set(key(m), [...(out.get(key(m)) || []), m]);
      return [...out.values()];
    };
    const place = (m: Match) => (m.venue || '').split(/,\s*(?=pitch\b)/i)[0].trim();
    const days = tally(m => day(m.match_date));
    const grounds = tally(m => place(m).toLowerCase()).filter(ms => place(ms[0])).sort((a, b) => b.length - a.length);
    cards.set('games', {
      id: 'games', n: games.length,
      title: days.length === 1 && games.length > 1 ? `We played ${num(games.length)} games in a day` : `We played ${num(games.length)} ${plural(games.length, 'game')}`,
      sub: played.size > 1 ? `${played.size} of us pulled on the shirt.` : '',
      // A few match days are listed by date; a full season by the grounds played at most
      rows: days.length <= 4
        ? days.map(ms => ({ badge: shortDay(day(ms[0].match_date)), text: place(ms[0]) || `vs ${ms[0].is_club_home !== false ? ms[0].away_team_name : ms[0].home_team_name}`, n: ms.length }))
        : grounds.slice(0, 4).map(ms => ({ badge: `${ms.length}`, text: place(ms[0]), n: null })),
    });
  }

  // --------------------------------------------------------------- Goals and scorers
  const goals = scored.reduce((a, m) => a + clubResult(m).us, 0);
  const tally = new Map<string, number>();
  for (const m of scored) for (const l of linesOf(m)) if (l.goals > 0) tally.set(l.member_id, (tally.get(l.member_id) || 0) + l.goals);
  const scorers = [...tally].sort((a, b) => b[1] - a[1] || nameOf(a[0]).localeCompare(nameOf(b[0])));
  const lead = scorers.length > 1 && scorers[0][1] > scorers[1][1];
  if (goals >= 5) {
    // Only said when every goal has a scorer, so the numbers always add up
    const all = scorers.length > 1 && scorers.reduce((a, [, n]) => a + n, 0) === goals;
    cards.set('goals', {
      id: 'goals', n: goals, title: `${Num(goals)} goals went in`,
      sub: all ? `${Num(scorers.length)} different players scored them.${lead && scorers[0][1] > 2 ? ` One got ${num(scorers[0][1])}.` : ''}` : '',
    });
  }
  if (scorers.length >= 3 && lead) {
    const top = scorers.slice(0, 3).map(([id, n]) => ({ name: nameOf(id), goals: n }));
    // Mixed up the same way every time, so the page, the video and a republished copy agree
    const turn = (i.year + top[0].name.length) % 3;
    const options = [top[1], top[2]];
    options.splice(turn, 0, top[0]);
    cards.set('quiz', { id: 'quiz', options, answer: `${top[0].name} scored ${num(top[0].goals)}${goals >= top[0].goals && goals >= 5 ? ` of our ${num(goals)}` : ` ${plural(top[0].goals, 'goal')}`}.` });
  }

  // --------------------------------------------------------------- The best win
  const best = scored.filter(m => clubResult(m).outcome === 'W').sort((a, b) => {
    const x = clubResult(a), y = clubResult(b);
    return (y.us + y.them) - (x.us + x.them) || (y.us - y.them) - (x.us - x.them);
  })[0];
  if (best) {
    const home = best.is_club_home !== false;
    const side = home ? 'home' : 'away';
    const junior = isJuniorFixture(best, teams);
    const r = clubResult(best);
    const ground = (best.venue || '').trim();
    const list = i.matchEvents.filter(e => e.match_id === best.id && e.team_side === side && (e.event_type === 'goal' || e.event_type === 'penalty') && e.player_name)
      .sort((a, b) => a.minute - b.minute);
    cards.set('best', {
      id: 'best',
      sub: `${Num(r.us + r.them)} ${plural(r.us + r.them, 'goal')}${ground ? ` at ${ground}` : ''} on ${longDay(day(best.match_date))}, and we got the win${r.onPens ? ' on penalties' : ''}.`,
      home: home ? short : best.home_team_name, away: home ? best.away_team_name : short,
      score: `${best.home_score}-${best.away_score}`,
      homeLogo: home ? i.club.logo_url || '' : best.home_team_logo || '', awayLogo: home ? best.away_team_logo || '' : i.club.logo_url || '',
      // A part list would look like someone's goal was forgotten
      scorers: list.length === r.us && list.length <= 6 ? list.map(e => ({ name: junior ? juniorPublicName(e.player_name) : e.player_name, min: e.minute > 0 ? `${e.minute} min` : '' })) : [],
    });
  }

  // --------------------------------------------------------------- Never missed a game
  const everOf = (ms: Match[]) => {
    if (ms.length < 5) return [];
    const count = new Map<string, number>();
    for (const m of ms) for (const l of linesOf(m)) if (l.played) count.set(l.member_id, (count.get(l.member_id) || 0) + 1);
    return [...count].filter(([, n]) => n === ms.length).map(([id]) => id);
  };
  const all = everOf(games);
  const perTeam = all.length ? [] : [...new Set(teams.flatMap(t => everOf(games.filter(m => teamOfMatch(m, teams)?.id === t.id))))];
  const ever = (all.length ? all : perTeam).sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  if (ever.length) {
    // A first name two of them share gets its surname letter
    const label = (id: string) => { const f = firstName(nameOf(id)); return ever.filter(x => firstName(nameOf(x)) === f).length > 1 ? juniorPublicName(nameOf(id)) : f; };
    const shown = ever.slice(0, 3);
    const more = ever.length - shown.length;
    cards.set('ever', {
      id: 'ever', title: all.length ? `${Num(games.length)} out of ${num(games.length)}` : 'Never missed a game',
      sub: `${names([...shown.map(label), ...(more ? [`${num(more)} more`] : [])])} played every single game${all.length ? '' : ' their team had'}.`,
      players: shown.map(id => ({ name: label(id), number: String(member.get(id)?.jersey_number || '') })),
    });
  }

  // --------------------------------------------------------------- Photos (chosen by the admin)
  const photos = yearPhotos(i);
  const kept = photos.filter(p => !i.settings.photosOff.includes(p.id));
  const pick = (id: string | null, from: Photo[]) => (kept.find(p => p.id === id) || from.find(p => p.cover) || from[0])?.url || '';
  if (kept.length >= 3) {
    const max = 8;
    const some = kept.length <= max ? kept : Array.from({ length: max }, (_, k) => kept[Math.floor((k * kept.length) / max)]);
    cards.set('photos', { id: 'photos', photos: some.map(p => p.url), albums: [...new Set(some.map(p => shortTitle(p.album, i.club)).filter(Boolean))].slice(0, 4) });
  }
  const coverPhoto = pick(i.settings.cover, [...kept].reverse());

  // --------------------------------------------------------------- Our own cup
  const cups = i.tournaments
    .filter(t => t.club_id === i.club.id && t.status === 'completed' && !t.parent_id && inYear(t.start_date))
    .map(t => ({ t, ms: i.matches.filter(m => m.tournament_id === t.id && m.status === 'completed') }))
    .filter(c => c.ms.length).sort((a, b) => b.ms.length - a.ms.length);
  if (cups.length) {
    const { t, ms } = cups[0];
    const title = shortTitle(t.name, i.club);
    const sides = i.participants.filter(p => p.tournament_id === t.id).length;
    const final = ms.find(m => m.tournament_stage === 'final');
    const quiet = !!t.is_junior;
    let result: Extract<YearCard, { id: 'cup' }>['result'] = null;
    let note = '';
    if (final && !quiet) {
      const hp = final.home_penalty_score, ap = final.away_penalty_score;
      const pens = final.home_score === final.away_score && hp != null && ap != null && hp !== ap;
      const h = final.home_score - final.away_score || (pens ? hp! - ap! : 0);
      if (h) {
        const s = (home: boolean) => `${home ? final.home_score : final.away_score}${pens ? ` (${home ? hp : ap})` : ''}`;
        result = { winner: h > 0 ? final.home_team_name : final.away_team_name, loser: h > 0 ? final.away_team_name : final.home_team_name, ws: s(h > 0), ls: s(h < 0) };
      }
      const g = i.matchEvents.filter(e => e.match_id === final.id && (e.event_type === 'goal' || e.event_type === 'penalty') && e.player_name);
      if (g.length === 1 && final.home_score + final.away_score === 1) note = `${g[0].player_name} scored the only goal of the final.`;
    }
    const pot = t.player_of_tournament_member_id ? member.get(t.player_of_tournament_member_id)?.full_name || t.player_of_tournament_name : t.player_of_tournament_name;
    if (pot) note = `${note} ${quiet || (t.player_of_tournament_member_id && i.juniorIds.has(t.player_of_tournament_member_id)) ? juniorPublicName(pot) : pot} was Player of the Tournament.`.trim();
    const album = (p: Photo) => shortTitle(p.album, i.club).toLowerCase() === title.toLowerCase();
    cards.set('cup', {
      id: 'cup', title: sides > 1 ? `${Num(sides)} sides, one ${title}` : `We ran the ${title}`,
      sub: `${Num(ms.length)} ${plural(ms.length, 'game')}${t.venue ? ` at ${t.venue}` : ''} on ${longDay(day(t.start_date))}.`,
      photo: pick(i.settings.cup, kept.filter(p => p.tournamentId === t.id || (t.event_id && p.eventId === t.event_id) || album(p))),
      result, note,
    });
  }

  // --------------------------------------------------------------- Events and training
  const clubEvents = i.events.filter(e => e.club_id === i.club.id && e.is_public !== false).sort((a, b) => a.start_time.localeCompare(b.start_time));
  const yearEvents = clubEvents.filter(e => inYear(e.start_time));
  const past = (e: ClubEvent) => new Date(e.start_time).getTime() <= i.now;
  const held = yearEvents.filter(e => e.category !== 'training' && past(e));
  if (held.length >= 2) {
    // More than four: spread over the year, always with the first and the last
    const list = held.length <= 4 ? held : [0, 1, 2, 3].map(k => held[Math.round((k * (held.length - 1)) / 3)]);
    cards.set('events', {
      id: 'events', title: `${Num(held.length)} big days out`,
      photo: pick(i.settings.events, kept.filter(p => held.some(e => e.category !== 'tournament' && (p.eventId === e.id || (p.album && shortTitle(p.album, i.club) === shortTitle(e.title, i.club)))))),
      rows: list.map(e => ({ badge: shortDay(day(e.start_time)), name: shortTitle(e.title, i.club), place: e.location || '' })),
    });
  }
  const training = yearEvents.filter(e => e.category === 'training');
  const done = training.filter(past), due = training.filter(e => !past(e));
  if (done.length) {
    const days = [...new Set(training.map(e => day(e.start_time)))];
    const doneDays = new Set(done.map(e => day(e.start_time)));
    // The busiest month, the latest one when level
    const months = new Map<string, number>();
    for (const d of doneDays) months.set(d.slice(0, 7), (months.get(d.slice(0, 7)) || 0) + 1);
    const month = [...months].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0][0];
    const [y, m] = month.split('-').map(Number);
    const nights = new Set(days.map(weekday));
    const spots = new Set(training.map(e => e.location || ''));
    const spot = spots.size === 1 ? [...spots][0] : '';
    const kids = training.every(e => /\b(kids?|juniors?|miniroos)\b/i.test(e.title));
    cards.set('training', {
      id: 'training',
      title: nights.size === 1 ? `${WEEKDAYS[[...nights][0]]}s are for ${kids ? 'the kids' : 'training'}` : `We trained ${num(done.length)} ${plural(done.length, 'time')}`,
      sub: `${Num(done.length)} training ${plural(done.length, 'session')} done${spot ? ` at ${spot}` : ''}${due.length ? `, and ${num(due.length)} more before New Year` : ''}.`,
      month: MONTHS[m - 1], first: weekday(`${month}-01`), days: new Date(Date.UTC(y, m, 0)).getUTCDate(),
      held: [...doneDays].filter(d => d.startsWith(month)).map(d => Number(d.slice(8))),
      due: days.filter(d => d.startsWith(month) && !doneDays.has(d)).map(d => Number(d.slice(8))),
    });
  }

  // --------------------------------------------------------------- Sponsors
  const sponsors = matchCardSponsors(i.sponsors, i.club.id).map(s => ({ name: s.name, logo: s.src || '', top: s.top }));
  if (sponsors.length) cards.set('thanks', { id: 'thanks', sponsors });

  // --------------------------------------------------------------- Cover and the picture to share
  cards.set('cover', { id: 'cover', photo: coverPhoto });
  const wins = scored.filter(m => clubResult(m).outcome === 'W').length;
  const nums = ([[games.length, 'game'], [goals, 'goal'], [played.size, 'player'], [held.length, 'event'], [wins, 'win'], [sponsors.length, 'sponsor']] as [number, string][])
    .filter(([n]) => n > 0).slice(0, 4).map(([n, w]): [string, string] => [n.toLocaleString('en-AU'), plural(n, w)]);
  const nextEvent = clubEvents.find(e => new Date(e.start_time).getTime() > i.now);
  const nextGame = i.matches.filter(m => m.club_id === i.club.id && m.status === 'upcoming' && countsTowardClubRecord(m) && kickoff(m) > i.now).sort((a, b) => kickoff(a) - kickoff(b))[0];
  const useGame = nextGame && (!nextEvent || kickoff(nextGame) < new Date(nextEvent.start_time).getTime());
  const nextAt = useGame ? nextGame.match_date : nextEvent?.start_time;
  const nextWhat = useGame ? `vs ${nextGame.is_club_home !== false ? nextGame.away_team_name : nextGame.home_team_name}` : nextEvent ? shortTitle(nextEvent.title, i.club) : '';
  cards.set('share', {
    id: 'share', photo: coverPhoto, title: `${short}, that was our year`, nums,
    next: nextAt ? { text: `Next up: ${nextWhat}, ${WEEKDAYS[weekday(day(nextAt))]} ${longDay(day(nextAt))}.`, at: nextAt } : null,
  });

  const checks = scored.flatMap(m => {
    const mine = linesOf(m).reduce((a, l) => a + l.goals, 0);
    const us = clubResult(m).us;
    return mine > us ? [{ matchId: m.id, text: `${m.home_team_name} vs ${m.away_team_name}, ${longDay(day(m.match_date))}, is saved as ${m.home_score}-${m.away_score}, which gives us ${num(us)} ${plural(us, 'goal')}. Our players have ${num(mine)} saved for that game, so the score may be the wrong way round.` }] : [];
  });

  const available = YEAR_CARDS.map(c => c.id).filter(id => cards.has(id));
  return {
    available, checks,
    review: {
      kind: 'year-review', v: 1, year: i.year,
      club: {
        name: i.club.name, short, logo: i.club.logo_url || '', primary: i.club.primary_color || '', secondary: i.club.secondary_color || '',
        site: (i.club.custom_domain || `itsfootball.club/${i.club.slug}`).replace(/^https?:\/\//, '').replace(/\/$/, ''),
      },
      cards: available.filter(id => !i.settings.off.includes(id)).map(id => cards.get(id)!),
    },
  };
}

/** One card in words, for screen readers (the story itself is drawn on a canvas) */
export function cardText(c: YearCard, r: YearReview): string {
  const t = (() => {
    switch (c.id) {
      case 'cover': return `${r.club.name}. That was our ${r.year}.`;
      case 'games': return `${c.title}. ${c.sub} ${c.rows.map(x => (x.n === null ? `${x.text}: ${x.badge}` : `${x.badge}, ${x.text}: ${x.n}`)).join('. ')}`;
      case 'goals': return `${c.title}. ${c.sub}`;
      case 'quiz': return `Who scored the most? ${c.options.map(o => o.name).join(', ')}.`;
      case 'best': return `The one we’ll talk about. ${c.sub} ${c.home} ${c.score} ${c.away}. ${c.scorers.map(s => `${s.name} ${s.min}`).join(', ')}`;
      case 'ever': return `${c.title}. ${c.sub}`;
      case 'cup': return `${c.title}. ${c.sub} ${c.result ? `${c.result.winner} ${c.result.ws}, ${c.result.loser} ${c.result.ls}.` : ''} ${c.note}`;
      case 'events': return `${c.title}. ${c.rows.map(x => `${x.badge}, ${x.name}${x.place ? `, ${x.place}` : ''}`).join('. ')}`;
      case 'training': return `${c.title}. ${c.sub}`;
      case 'photos': return `The year in photos. ${c.albums.join(', ')}`;
      case 'thanks': return `Thank you to our sponsors: ${names(c.sponsors.map(s => s.name))}.`;
      case 'share': return `${c.title}. ${c.nums.map(n => n.join(' ')).join(', ')}.`;
    }
  })();
  return t.replace(/\s+/g, ' ').trim();
}

/** What the club page's card needs from a published story */
export interface YearTeaser { year: number; photo: string; nums: [string, string][]; photo2: string }
export function yearTeaser(r: YearReview): YearTeaser {
  const share = r.cards.find(c => c.id === 'share');
  const photos = r.cards.find(c => c.id === 'photos');
  const cover = share?.id === 'share' ? share.photo : '';
  return { year: r.year, photo: cover, photo2: (photos?.id === 'photos' && photos.photos.find(p => p !== cover)) || '', nums: share?.id === 'share' ? share.nums : [] };
}
