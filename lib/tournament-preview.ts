// Tournament preview: the article a hosted tournament writes about itself before a ball is kicked.
// It appears once the cup has a date and 4 teams, and fills in as the host adds more: the draw, kick-off
// times, the final's slot, the ground, entry details and sponsors. Same house rules as the write-ups
// (lib/tournament-writeups.ts): facts from the data only, plain verbs, no opinion words, no closing line.
// Written to be quoted by search engines and AI answers: the lead answers what, who, when and where on
// its own, and each question heading is answered in its first sentence with the cup's full name.
import { formatClock, siteDay } from './dates';
import { formatMoney } from './finance';
import { councilName, groundCouncil, type GroundRow } from './grounds';
import { cupBaseName, cupNameWithYear, type CupResult } from './cup-history';
import type { Match, Tournament, TournamentParticipant } from './supabase/types';

export const PREVIEW_MIN_TEAMS = 4;

/** Whether a tournament has earned its preview: a date and at least 4 teams */
export const previewReady = (t: { start_date?: string | null }, teams: number) => !!t.start_date && teams >= PREVIEW_MIN_TEAMS;

export interface PreviewSource {
  tournament: Tournament;
  hostName: string;
  hostHref?: string;
  participants: TournamentParticipant[];
  /** This tournament's games */
  matches: Match[];
  /** Active sponsors in display order */
  sponsors: { name: string; placement: string }[];
  ground?: GroundRow | null;
  groundHref?: string;
  /** The last finished year of the same cup, from its history */
  last?: { year: string; result: CupResult } | null;
  historyHref?: string | null;
  teamHref: (name: string) => string;
  /** The club's time zone (clubTimeZone): cup dates are saved as UTC times, so the day is read there */
  zone?: string;
}

export interface PreviewSection { q: string; paragraphs: string[] }
export interface PreviewGame { time: string; pitch: string; home: string; away: string; group: string }
export interface Preview {
  headline: string;
  lead: string;
  sections: PreviewSection[];
  facts: { label: string; value: string }[];
  firstGames: PreviewGame[];
  /** What the page is still waiting for (empty once it has everything) */
  coming: { label: string; done: boolean; note: string }[];
  /** The meta description: the facts a search result can show */
  description: string;
}

// ---- wording helpers (same as the write-ups) ------------------------------------------------------
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const num = (n: number) => WORDS[n] ?? String(n);
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
const link = (t: string, h?: string | null) => (h ? `[${t}](${h})` : t);
const stop = (t: string) => (/[.!?]$/.test(t.trim()) ? t.trim() : `${t.trim()}.`);
/** The day a saved date falls on in the club's time zone, written out ("Sunday 13 December 2026") */
const dayIn = (d: string, o: Intl.DateTimeFormatOptions, zone?: string) => new Date(`${siteDay(d, zone)}T12:00:00Z`).toLocaleDateString('en-AU', { ...o, timeZone: 'UTC' });
/** "Saturday 23 January 2027", in the club's time zone (clubTimeZone) */
export const longDay = (d: string, zone?: string) => dayIn(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }, zone);

const ROUND: Record<string, string> = { round_of_32: 'round of 32', round_of_16: 'round of 16', quarter_final: 'quarter-finals', semi_final: 'semi-finals', final: 'final' };
const KO = ['round_of_32', 'round_of_16', 'quarter_final', 'semi_final', 'final'];
const SLOT = /^(tbd|tbc|winner|loser|runner|\d+(st|nd|rd|th)\b)/i;
const realGame = (m: Match) => !SLOT.test(m.home_team_name.trim()) && !SLOT.test(m.away_team_name.trim());
const groupOf = (m: Match) => (m.tournament_group || '').replace(/^group\s+/i, '');

export function tournamentPreview(s: PreviewSource): Preview | null {
  const t = s.tournament;
  if (!previewReady(t, s.participants.length)) return null;
  const zone = s.zone;
  const localDay = (d: string) => siteDay(d, zone);
  const day = (d: string, o: Intl.DateTimeFormatOptions) => dayIn(d, o, zone);
  const longDate = (d: string) => longDay(d, zone);
  const shortDay = (d: string) => day(d, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const dayMonth = (d: string) => day(d, { day: 'numeric', month: 'long' });
  const start = t.start_date!;
  const name = `${cupNameWithYear(t)}${t.age_group && !t.name.includes(t.age_group) ? ` ${t.age_group}` : ''}`;
  const base = cupBaseName(t.name);
  const teams = s.participants.length;
  const oneDay = !t.end_date || localDay(t.end_date) === localDay(start);
  const games = s.matches.filter(m => m.status !== 'cancelled');
  const timed = games.filter(m => m.match_time && realGame(m))
    .sort((a, b) => (a.match_date || '').localeCompare(b.match_date || '') || (a.match_time || '').localeCompare(b.match_time || ''));
  const firstSlot = timed[0];
  const final = games.find(m => m.tournament_stage === 'final');
  const finalTime = final?.match_time ? formatClock(final.match_time) : '';
  const groups = [...new Set(s.participants.map(p => p.group).filter((g): g is string => !!g))].sort();
  const usesGroups = t.format === 'group_knockout';
  // The host's own side can be given a group before the draw, so every team needs one (or games exist)
  const drawn = usesGroups ? groups.length > 0 && (s.participants.every(p => p.group) || games.some(realGame)) : games.some(realGame);
  const g = s.ground;
  const place = g ? g.name : t.venue?.trim() || '';
  const placeLinked = g ? `${link(g.name, s.groundHref)}, ${g.suburb} ${g.state}` : place;
  const placeShort = g ? `${g.name}, ${g.suburb}` : place;
  const age = t.age_group ? (/open|all/i.test(t.age_group) ? `${/all/i.test(t.age_group) ? 'all' : 'open'}-age ` : `${t.age_group} `) : '';
  const teamLink = (n: string) => link(n, s.teamHref(n));

  // Lead: what, who hosts, when and where, then how far the draw has got
  const when = oneDay ? `It's on ${longDate(start)}` : `It runs from ${longDate(start)} to ${longDate(t.end_date!)}`;
  const sizes = groups.map(x => s.participants.filter(p => p.group === x).length);
  const firstTime = firstSlot ? formatClock(firstSlot.match_time) : '';
  const shape = drawn && usesGroups
    ? `${cap(num(teams))} teams play in ${num(groups.length)} ${groups.length === 1 ? 'group' : 'groups'}${sizes.every(n => n === sizes[0]) ? ` of ${num(sizes[0])}` : ''}`
    : drawn && t.format === 'league' ? `${cap(num(teams))} teams play each other in a league`
    : drawn ? `${cap(num(teams))} teams play a knockout`
    : `${cap(num(teams))} teams have entered so far`;
  const lead = [
    `The ${name} is ${oneDay ? 'a one-day ' : /^[aeiou]/i.test(age) ? 'an ' : 'a '}${age}football tournament hosted by ${link(s.hostName, s.hostHref)}.`,
    `${when}${place ? ` at ${placeLinked}` : ''}.`,
    `${shape}${drawn && firstTime ? `, with the first games at ${firstTime}` : ''}${drawn && finalTime ? ` and the final at ${finalTime}` : ''}.`,
  ].join(' ');

  const sections: PreviewSection[] = [];

  // Who's playing: the groups once drawn, else the teams in so far; then last year's winner
  const playing: string[] = drawn && usesGroups
    ? groups.map(x => `Group ${x}: ${list(s.participants.filter(p => p.group === x).map(p => teamLink(p.name)))}.`)
    : [`${list(s.participants.map(p => teamLink(p.name)))} ${drawn ? 'are playing' : 'have entered so far'}.`];
  if (s.last) {
    const r = s.last.result;
    const back = s.participants.some(p => p.name === r.winner);
    const opener = back ? timed.find(m => m.home_team_name === r.winner || m.away_team_name === r.winner) : undefined;
    const opp = opener && (opener.home_team_name === r.winner ? opener.away_team_name : opener.home_team_name);
    playing.push([
      `${r.winner} won the ${s.last.year} ${base}${r.runnerUp && r.score ? `, beating ${r.runnerUp} ${r.score}${r.pens ? ` (${r.pens} on penalties)` : ''} in the final` : ''}${back && !opener ? ', and they have entered again' : ''}.`,
      opener ? `They start against ${opp} at ${formatClock(opener.match_time)}${opener.pitch_label ? ` on ${opener.pitch_label}` : ''}.` : '',
      s.historyHref ? link(`See every ${base} winner`, s.historyHref) + '.' : '',
    ].filter(Boolean).join(' '));
  }
  sections.push({ q: `Who's playing in the ${name}?`, paragraphs: playing });

  // The format, once the draw says how it works
  const firstKo = KO.find(k => games.some(m => m.tournament_stage === k));
  const half = t.half_minutes;
  const format = [
    usesGroups && drawn ? `The top ${num(Math.max(1, t.teams_advancing_per_group ?? 2))} in each group go through to the ${firstKo ? ROUND[firstKo] : 'knockout games'}.` : '',
    t.format === 'knockout' && drawn ? `Every game in the ${name} is a knockout game, through to the final.` : '',
    t.format === 'league' && drawn ? `The team on top of the table after every game is played wins the ${name}.` : '',
    half ? `Games are 2 x ${half} minutes${t.pitches && t.pitches > 1 ? `, played across ${num(t.pitches)} pitches` : ''}.` : '',
  ].filter(Boolean);
  if (format.length) sections.push({ q: `How does the ${name} work?`, paragraphs: [format.join(' ')] });

  // Kick-off times
  if (firstSlot) {
    const firstDay = (firstSlot.match_date && localDay(firstSlot.match_date)) || localDay(start);
    sections.push({
      q: `What time does the ${name} start?`,
      paragraphs: [[
        `The first games of the ${name} kick off at ${firstTime} on ${longDate(firstDay)}.`,
        finalTime ? `The final is at ${finalTime}${final?.pitch_label ? ` on ${final.pitch_label}` : ''}${final?.match_date && localDay(final.match_date) !== firstDay ? ` on ${longDate(final.match_date)}` : ''}.` : '',
      ].filter(Boolean).join(' ')],
    });
  }

  // Getting there: the ground guide's facts, with the host's own parking and canteen notes first
  const parking = t.rules_info?.parking?.trim() || g?.parking?.trim();
  const canteen = t.rules_info?.canteen?.trim() || g?.canteen?.trim();
  const council = g ? groundCouncil(g) : undefined;
  const there = [
    g ? `${g.name} is at ${[g.address, `${g.suburb} ${g.state}${g.postcode ? ` ${g.postcode}` : ''}`].filter(Boolean).join(', ')}.` : '',
    parking ? `Parking: ${stop(parking)}` : '',
    g?.toilets?.trim() ? `Toilets: ${stop(g.toilets)}` : '',
    canteen ? `Canteen: ${stop(canteen)}` : '',
    council && g ? `If it has rained, check ${councilName(g)}'s ground status before you leave.` : '',
  ].filter(Boolean);
  if (there.length) sections.push({ q: `How do you get to ${place || `the ${name}`}?`, paragraphs: [there.join(' ')] });

  // Entry, prizes and who to ask
  const fee = t.entry_fee_cents ? formatMoney(t.entry_fee_cents, 'AUD').replace(/\.00$/, '') : '';
  const prizes = (t.prizes ?? []).filter(p => p?.label?.trim() && p?.prize?.trim());
  const started = games.some(m => m.status !== 'upcoming');
  const open = !started && (!t.entry_deadline || localDay(t.entry_deadline) >= localDay(new Date().toISOString()));
  const who = t.organiser_name?.trim() || s.hostName;
  const contact = [t.organiser_phone?.trim() && `on ${t.organiser_phone.trim()}`, t.organiser_email?.trim() && `at ${t.organiser_email.trim()}`].filter(Boolean).join(' or ');
  const entry = [
    fee ? `Entry to the ${name} is ${fee} a team${t.entry_deadline ? `, and entries close on ${longDate(t.entry_deadline)}` : ''}.` : '',
    prizes.length ? `Prizes: ${prizes.map(p => `${p.label.trim()} ${p.prize.trim()}`).join(', ')}.` : '',
    open && contact ? `To enter a team, contact ${who} ${contact}.` : '',
  ].filter(Boolean);
  if (entry.length) sections.push({ q: fee ? `How much does it cost to enter the ${name}?` : `How do you enter the ${name}?`, paragraphs: [entry.join(' ')] });

  // Sponsors
  const title = s.sponsors.find(x => x.placement === 'title');
  const others = s.sponsors.filter(x => x !== title).map(x => x.name);
  if (title || others.length) {
    sections.push({
      q: `Who sponsors the ${base}?`,
      paragraphs: [[
        title ? `${title.name} presents the ${name}.` : '',
        others.length ? `${list(others)} ${title ? `also ${others.length === 1 ? 'sponsors' : 'sponsor'} it` : `${others.length === 1 ? 'sponsors' : 'sponsor'} the ${name}`}.` : '',
      ].filter(Boolean).join(' ')],
    });
  }

  const facts = [
    { label: 'Date', value: oneDay ? shortDay(start) : `${shortDay(start)} to ${shortDay(t.end_date!)}` },
    ...(firstTime ? [{ label: 'First game', value: firstTime }] : []),
    ...(finalTime ? [{ label: 'Final', value: [finalTime, final?.pitch_label].filter(Boolean).join(', ') }] : []),
    ...(place ? [{ label: 'Ground', value: place }] : []),
    { label: 'Teams', value: drawn && usesGroups ? `${teams} in ${groups.length} ${groups.length === 1 ? 'group' : 'groups'}` : String(teams) },
    ...(half ? [{ label: 'Games', value: `2 x ${half} min` }] : []),
    ...(t.age_group ? [{ label: 'Age group', value: t.age_group }] : []),
    ...(fee ? [{ label: 'Entry', value: `${fee} a team` }] : []),
    ...(t.entry_deadline && open ? [{ label: 'Entries close', value: shortDay(t.entry_deadline) }] : []),
    ...(prizes[0] ? [{ label: prizes[0].label.trim(), value: prizes[0].prize.trim() }] : []),
  ];

  // The first kick-off slot's games (every pitch)
  const firstGames = firstSlot
    ? timed.filter(m => m.match_date === firstSlot.match_date && m.match_time === firstSlot.match_time).map(m => ({
      time: formatClock(m.match_time), pitch: m.pitch_label || '', home: m.home_team_name, away: m.away_team_name, group: groupOf(m),
    }))
    : [];

  const coming = [
    { label: 'Teams', done: true, note: `${teams} in` },
    ...(usesGroups ? [{ label: 'Groups', done: drawn, note: drawn ? 'drawn' : 'after the draw' }] : []),
    { label: 'First games and kick-off times', done: !!firstSlot, note: firstSlot ? 'set' : 'when fixtures are set' },
    ...(t.format !== 'league' ? [{ label: 'Time of the final', done: !!finalTime, note: finalTime ? 'set' : 'when fixtures are set' }] : []),
  ];

  const headline = drawn
    ? `${name} preview: ${teams} teams${placeShort ? ` at ${placeShort}` : ''} on ${dayMonth(start)}`
    : `${name} preview: ${day(start, { weekday: 'long', day: 'numeric', month: 'long' })}${placeShort ? ` at ${placeShort}` : ''}`;
  const description = [
    `${shortDay(start)}${placeShort ? ` at ${placeShort}` : ''}.`,
    `${teams} teams${firstTime ? `, first games ${firstTime}` : ''}${finalTime ? `, final ${finalTime}` : ''}.`,
    fee ? `Entry ${fee} a team${t.entry_deadline && open ? `, closes ${dayMonth(t.entry_deadline)}` : ''}.` : '',
    prizes[0] ? `${prizes[0].label.trim()}: ${prizes[0].prize.trim()}.` : '',
  ].filter(Boolean).join(' ');

  return { headline, lead, sections, facts, firstGames, coming: coming.every(c => c.done) ? [] : coming, description };
}
