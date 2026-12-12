// "Type in the draw": the organiser's own games and times, pasted or typed one game per line, read
// into the tournament's games. Pure, so the reading can be checked (tournament-paste.check.ts).
import type { Match, Tournament, TournamentParticipant } from '@/lib/supabase/types';
import { DEFAULT_CREST } from '@/lib/crest';
import { stableId } from '@/lib/ids';
import { GROUP_LETTERS, baseMatch, buildTiesheet, getStandardSeedingOrder, parseTournamentDate } from '@/lib/tournament-engine';

/** One line of the pasted text that is a game (day lines and blank lines aren't listed) */
export interface ReadLine {
  /** 1-based line in the text */
  line: number;
  date: string;
  /** 24 hour HH:MM, '' when the line has none */
  time: string;
  /** No am/pm written, so the afternoon was worked out ("1:30" after "12:00" is 1:30 pm) */
  pmGuess?: boolean;
  pitch?: string;
  /** Group letter, written on the line or worked out from who plays who */
  group?: string;
  /** Matched team names (a group, league or first-round knockout game) */
  home?: string;
  away?: string;
  homeRaw?: string;
  awayRaw?: string;
  /** A knockout slot ("Semi 1: Winner A v Runner-up B", "Final"): its time and pitch go to the app's knockout game */
  ko?: string;
  /** What's wrong with this line. Any problem stops the games being made. */
  problem?: string;
  /** The team name the host probably meant, for a one-tap fix */
  fix?: { raw: string; name: string };
}

export interface ReadDraw {
  lines: ReadLine[];
  /** Problems that aren't about one line (a team with no games) */
  problems: string[];
  /** The games that would be made, when nothing is wrong */
  built: { matches: Match[]; participants: TournamentParticipant[]; tournamentUpdates: Partial<Tournament> } | null;
  groups: { letter: string; teams: string[] }[];
  /** Knockout games that keep the times the app worked out (fewer knockout lines than games) */
  koLeft: number;
}

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const WEEKDAY = /^(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)[a-z]*\.?,?\s*/i;
const KO_WORDS = /\b(semi|semis|quarter|quarters|final|finals|third|3rd|play-?off|winners?|runners?-?up|losers?|round of)\b/i;
const STOP = new Set(['the', 'fc', 'sc', 'afc', 'club', 'football', 'soccer', 'and']);

const words = (s: string) => s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
const core = (s: string) => words(s).filter(w => !STOP.has(w));

function lev(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return d[b.length];
}

/** Does a typed word stand for one of the team's words: the word, its start ("Macch"), or initials ("RC") */
function wordHits(token: string, all: string[]): boolean {
  if (all.includes(token)) return true;
  if (token.length >= 3 && all.some(w => w.startsWith(token))) return true;
  if (token.length >= 2 && !/\d/.test(token)) {
    for (let i = 0; i + token.length <= all.length; i++) {
      if (all.slice(i, i + token.length).map(w => w[0]).join('') === token) return true;
    }
  }
  return false;
}

/** The team a typed name means: exact, or every typed word found in one team's name; else a near miss */
export function matchTeam(raw: string, names: string[], shortNames: Record<string, string | undefined> = {}): { name?: string; suggest?: string; several?: string[] } {
  const typed = words(raw).join(' ');
  const exact = names.find(n => words(n).join(' ') === typed);
  if (exact) return { name: exact };
  // The team's short name on the Teams tab ("SFC", "FCD")
  const short = names.filter(n => shortNames[n] && words(shortNames[n]!).join(' ') === typed);
  if (short.length === 1) return { name: short[0] };
  const tokens = core(raw);
  if (!tokens.length) return {};
  const hits = names.filter(n => tokens.every(t => wordHits(t, words(n))));
  if (hits.length === 1) return { name: hits[0] };
  if (hits.length > 1) {
    // "Nepal" in "Club Nepal" and "Nepal Stars": the team whose own words are all typed wins
    const whole = hits.filter(n => core(n).every(w => tokens.some(t => wordHits(t, [w]))));
    return whole.length === 1 ? { name: whole[0] } : { several: hits };
  }
  const joined = tokens.join('');
  const near = names
    .map(n => ({ n, d: lev(joined, core(n).join('')) }))
    .sort((a, b) => a.d - b.d)[0];
  return near && near.d <= Math.max(2, Math.floor(joined.length / 4)) ? { suggest: near.n } : {};
}

/** A day line ("Saturday 13 Dec", "13/12", "Sun") as YYYY-MM-DD, or null */
function readDay(text: string, start: Date, end: Date | null): string | null {
  const s = text.trim().replace(/,/g, ' ');
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const rest = s.replace(WEEKDAY, '').trim();
  const at = (d: number, m: number, y?: number) => {
    const year = y ? (y < 100 ? 2000 + y : y) : start.getFullYear() + (m < start.getMonth() - 5 ? 1 : 0);
    const date = new Date(year, m, d);
    return date.getMonth() === m ? ymd(date) : null;
  };
  let m = rest.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,})\.?(?:\s+(\d{2,4}))?$/i);
  if (m && MONTHS.includes(m[2].slice(0, 3).toLowerCase())) return at(+m[1], MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()), m[3] ? +m[3] : undefined);
  m = rest.match(/^([a-z]{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s+(\d{2,4}))?$/i);
  if (m && MONTHS.includes(m[1].slice(0, 3).toLowerCase())) return at(+m[2], MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()), m[3] ? +m[3] : undefined);
  m = rest.match(/^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?$/);
  if (m) return at(+m[1], +m[2] - 1, m[3] ? +m[3] : undefined);
  // A weekday alone: that day in the tournament's days
  const wd = s.match(/^(sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?$/i);
  if (wd) {
    const want = DAYS.indexOf(wd[1].toLowerCase());
    for (let i = 0; i < 14; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      if (end && d > end && i > 0) break;
      if (d.getDay() === want) return ymd(d);
    }
  }
  return null;
}

/**
 * Reads the pasted draw. Each game line needs a kick-off time and two teams with "v"; a pitch
 * ("Pitch 2", "Field 3") and "Group A" are optional. A line with only a day starts that day's games.
 * Knockout lines (Semi, Final, Winner ...) give their time and pitch to the app's knockout games, in order.
 */
export function readDraw(text: string, tournament: Tournament, participants: TournamentParticipant[]): ReadDraw {
  const names = participants.map(p => p.name);
  const shortNames = Object.fromEntries(participants.map(p => [p.name, p.short_name]));
  const start = parseTournamentDate(tournament.start_date) || new Date();
  const end = parseTournamentDate(tournament.end_date);
  const format = tournament.format;
  let date = ymd(start);
  const lastOnDay = new Map<string, number>();
  const lines: ReadLine[] = [];
  const dayClash: string[] = [];

  text.split(/\r?\n/).forEach((rawLine, i) => {
    let s = rawLine.replace(/\t+/g, '  ').trim();
    if (!s) return;
    const twoSides = /\s(?:v|vs|v\.|vs\.|versus)\s/i.test(` ${s} `);
    if (!twoSides && !KO_WORDS.test(s)) {
      const day = readDay(s, start, end);
      if (day) {
        date = day;
        // "Saturday 13 Dec" when 13 Dec is a Sunday: the day or the date is wrong (or the year)
        const wd = s.match(WEEKDAY);
        const [y, mo, d] = day.split('-').map(Number);
        const real = new Date(y, mo - 1, d);
        if (wd && /\d/.test(s) && DAYS.indexOf(wd[1].slice(0, 3).toLowerCase()) !== real.getDay()) {
          dayClash.push(`Line ${i + 1} says ${wd[0].trim().replace(/[.,]+$/, '')}, but ${real.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })} is a ${real.toLocaleDateString('en-AU', { weekday: 'long' })}. Fix the day or the date.`);
        }
        return;
      }
    }
    const row: ReadLine = { line: i + 1, date, time: '' };
    // A day at the start of the game line: "Sat 9am ...", "13/12 9:00 ..."
    const lead = s.match(/^((?:sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)[a-z]*\.?|\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?)\s+(?=\d)/i);
    if (lead) {
      const day = readDay(lead[1], start, end);
      if (day) { row.date = day; date = day; }
      s = s.slice(lead[0].length);
    }
    const t = s.match(/^(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?(?=\s|$)/i);
    if (t && (t[2] || t[3])) {
      let h = +t[1];
      const min = +(t[2] || 0);
      const ap = t[3]?.toLowerCase().replace(/\./g, '');
      if (ap === 'pm' && h < 12) h += 12;
      if (ap === 'am' && h === 12) h = 0;
      if (!ap && h < 12) {
        // No am/pm: earlier than the game before on the same day means the afternoon
        const before = lastOnDay.get(row.date);
        if (h <= 6 || (before !== undefined && h * 60 + min < before)) { h += 12; row.pmGuess = true; }
      }
      if (h < 24 && min < 60) {
        row.time = `${pad(h)}:${pad(min)}`;
        lastOnDay.set(row.date, h * 60 + min);
      }
      s = s.slice(t[0].length).trim();
    }
    const pitch = s.match(/\b(pitch|field|court|ground|pt)\s*#?\s*(\d+|[a-z])\b/i);
    if (pitch) {
      const word = pitch[1].toLowerCase() === 'pt' ? 'Pitch' : pitch[1][0].toUpperCase() + pitch[1].slice(1).toLowerCase();
      row.pitch = `${word} ${pitch[2].toUpperCase()}`;
      s = (s.slice(0, pitch.index) + ' ' + s.slice(pitch.index! + pitch[0].length)).trim();
    }
    const grp = s.match(/[([]?\bgroup\s+([a-h])\b[)\]]?/i);
    if (grp) {
      row.group = grp[1].toUpperCase();
      s = (s.slice(0, grp.index) + ' ' + s.slice(grp.index! + grp[0].length)).trim();
    }
    s = s.replace(/^[\s\-|,:;]+|[\s\-|,:;]+$/g, '').replace(/\s{2,}/g, ' ');

    let sides = s.split(/\s+(?:v|vs|v\.|vs\.|versus)\s+/i);
    if (sides.length !== 2 && s.split(/\s+[-–]\s+/).length === 2) sides = s.split(/\s+[-–]\s+/);
    // Two real teams make a game, even when a name has "Final" or "Winners" in it
    const bothTeams = sides.length === 2 && sides.every(x => matchTeam(x, names, shortNames).name);
    if (!bothTeams && KO_WORDS.test(s)) {
      row.ko = s;
      if (!row.time) row.problem = `Line ${row.line} has no kick-off time.`;
      lines.push(row);
      return;
    }
    if (sides.length !== 2) {
      row.problem = `Line ${row.line} doesn't show two teams with "v" between them.`;
      lines.push(row);
      return;
    }
    [row.homeRaw, row.awayRaw] = sides.map(x => x.trim());
    for (const side of ['home', 'away'] as const) {
      const raw = side === 'home' ? row.homeRaw! : row.awayRaw!;
      const hit = matchTeam(raw, names, shortNames);
      if (hit.name) { row[side] = hit.name; continue; }
      if (row.problem) continue;
      if (hit.suggest) { row.problem = `"${raw}" isn't on the Teams tab. Did you mean ${hit.suggest}?`; row.fix = { raw, name: hit.suggest }; }
      else if (hit.several) row.problem = `"${raw}" could be ${hit.several.slice(0, 3).join(' or ')}. Type more of the name.`;
      else row.problem = `"${raw}" isn't on the Teams tab. Add them there first, or check the spelling.`;
    }
    if (!row.problem && row.home === row.away) row.problem = `Line ${row.line} has ${row.home} playing themselves.`;
    if (!row.problem && !row.time) row.problem = `Line ${row.line} has no kick-off time, like 9:30 or 2pm.`;
    lines.push(row);
  });

  const games = lines.filter(l => !l.ko);
  const koLines = lines.filter(l => l.ko);
  const problems: string[] = [...dayClash];

  // Nobody in two games at once, and one game per pitch at a time
  const busy = new Map<string, ReadLine>();
  for (const g of games) {
    if (g.problem || !g.home || !g.away) continue;
    for (const team of [g.home, g.away]) {
      const key = `${team}@${g.date} ${g.time}`;
      const other = busy.get(key);
      if (other) { g.problem = `${team} is also playing at this time (line ${other.line}).`; break; }
      busy.set(key, g);
    }
    if (!g.problem && g.pitch) {
      const key = `#${g.pitch}@${g.date} ${g.time}`;
      const other = busy.get(key);
      if (other) g.problem = `${g.pitch} already has a game at this time (line ${other.line}).`;
      else busy.set(key, g);
    }
  }

  if (!games.length) problems.push('No games yet. Paste one game per line, like "10:00 Pitch 1 Fewa FC v Lakeside".');
  const playing = new Set(games.flatMap(g => [g.home, g.away]).filter((n): n is string => !!n));
  const idle = names.filter(n => !playing.has(n));

  // Groups: written on the line, else teams that play each other are in the same group
  const groupOf = new Map<string, string>();
  const groups: { letter: string; teams: string[] }[] = [];
  if (format === 'group_knockout' && games.length) {
    const parent = new Map(names.map(n => [n, n]));
    const root = (n: string): string => (parent.get(n) === n ? n : root(parent.get(n)!));
    for (const g of games) if (g.home && g.away) parent.set(root(g.home), root(g.away));
    const written = new Map<string, string>();
    for (const g of games) {
      if (!g.group || !g.home || !g.away) continue;
      const r = root(g.home);
      if (written.has(r) && written.get(r) !== g.group && !g.problem) g.problem = `Line ${g.line} says Group ${g.group}, but these teams play Group ${written.get(r)} teams.`;
      else written.set(r, g.group);
    }
    // No letter on the lines: keep the group already set on the Teams tab, if that letter is free
    const setGroup = new Map(participants.map(p => [p.name, p.group]));
    for (const g of games) {
      if (!g.home) continue;
      const r = root(g.home);
      const had = setGroup.get(g.home);
      if (!written.has(r) && had && ![...written.values()].includes(had)) written.set(r, had);
    }
    const used = new Set(written.values());
    const spare = GROUP_LETTERS.filter(l => !used.has(l));
    const letterOf = new Map<string, string>();
    for (const g of games) {
      if (!g.home) continue;
      const r = root(g.home);
      if (!letterOf.has(r)) letterOf.set(r, written.get(r) || spare.shift() || '?');
    }
    // The app reads groups as A, B, C... in order, so typed letters with gaps (say B and D) become A and B
    const order = [...new Set(letterOf.values())].sort();
    const tidy = new Map(order.map((l, i) => [l, l === '?' ? '?' : GROUP_LETTERS[i] || '?']));
    for (const n of playing) groupOf.set(n, tidy.get(letterOf.get(root(n))!)!);
    for (const g of games) if (g.home) g.group = groupOf.get(g.home);
    for (const letter of [...new Set(groupOf.values())].sort()) groups.push({ letter, teams: names.filter(n => groupOf.get(n) === letter) });
    if (groups.length > GROUP_LETTERS.length || groups.some(g => g.letter === '?')) problems.push(`That's more than ${GROUP_LETTERS.length} groups. Check that teams in the same group play each other.`);
    if (idle.length) problems.push(`${idle.join(', ')} ${idle.length === 1 ? 'has' : 'have'} no games, so we can't tell which group ${idle.length === 1 ? 'they are' : 'they are'} in. Add their games, or take them off the Teams tab.`);
  } else if (format === 'knockout') {
    const size = names.length;
    const twice = names.filter(n => games.filter(g => g.home === n || g.away === n).length > 1);
    if (size & (size - 1)) problems.push(`A knockout cup with ${size} teams has byes, which can't be typed in yet. Use Make the draw, or have 2, 4, 8 or 16 teams.`);
    else if (idle.length || twice.length) problems.push('For a knockout cup, type the first-round games with every team in exactly one game. Later rounds go on lines like "2:00 Pitch 1 Final".');
  } else if (idle.length) {
    problems.push(`${idle.join(', ')} ${idle.length === 1 ? 'has' : 'have'} no games yet.`);
  }
  if (format === 'league' && koLines.length) problems.push(`A league has no knockout games. Take out line ${koLines.map(l => l.line).join(', ')}, or change the format with Edit.`);

  const ok = !problems.length && lines.every(l => !l.problem);
  const built = ok ? pastedTiesheet(tournament, participants, games, koLines, groupOf) : null;
  let koLeft = 0;
  if (built) {
    const koGames = built.matches.filter(m => m.tournament_stage !== 'group' && !(format === 'knockout' && m.tournament_round === 1));
    if (koLines.length > koGames.length) {
      problems.push(`There are ${koLines.length} knockout lines but the cup has ${koGames.length} knockout ${koGames.length === 1 ? 'game' : 'games'}. Take out the extra lines.`);
      return { lines, problems, built: null, groups, koLeft: 0 };
    }
    koLeft = koGames.length - koLines.length;
  }
  return { lines, problems, built, groups, koLeft };
}

/** The tournament's games from the read lines: the pasted games as they are, the knockout from the app */
function pastedTiesheet(
  tournament: Tournament,
  participants: TournamentParticipant[],
  games: ReadLine[],
  koLines: ReadLine[],
  groupOf: Map<string, string>,
): NonNullable<ReadDraw['built']> {
  const byName = new Map(participants.map(p => [p.name, p]));
  const sorted = [...games].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`) || (a.pitch || '').localeCompare(b.pitch || '', undefined, { numeric: true }));
  const slot = (l: ReadLine) => ({ match_date: l.date, match_time: l.time, ...(l.pitch ? { pitch_label: l.pitch } : {}) });
  const seedsBack = (ps: TournamentParticipant[]) => ps.map(p => ({ ...p, seed: byName.get(p.name)?.seed }));

  if (tournament.format === 'knockout') {
    // Seeds that make the standard bracket pair the teams as typed (seeds aren't saved)
    const order = getStandardSeedingOrder(participants.length);
    const seed = new Map<string, number>();
    sorted.forEach((g, i) => { seed.set(g.home!, order[2 * i]); seed.set(g.away!, order[2 * i + 1]); });
    const res = buildTiesheet(tournament, participants.map(p => ({ ...p, seed: seed.get(p.name) })));
    const later = res.matches.filter(m => m.tournament_round !== 1).sort((a, b) => (a.tournament_match_number ?? 0) - (b.tournament_match_number ?? 0));
    const matches = res.matches.map(m => {
      if (m.tournament_round === 1) {
        const g = sorted.find(x => (x.home === m.home_team_name && x.away === m.away_team_name) || (x.home === m.away_team_name && x.away === m.home_team_name));
        if (!g) return m;
        const swap = g.home !== m.home_team_name;
        return { ...m, ...slot(g), ...(swap ? { home_team_name: m.away_team_name, away_team_name: m.home_team_name, home_team_logo: m.away_team_logo, away_team_logo: m.home_team_logo } : {}) };
      }
      const k = koLines[later.indexOf(m)];
      return k ? { ...m, ...slot(k) } : m;
    });
    return { matches, participants: seedsBack(res.participants), tournamentUpdates: res.tournamentUpdates };
  }

  // Group games (or league games) exactly as typed; the round is each team's game count so far
  const played = new Map<string, number>();
  const groupGames = sorted.map((g, i) => {
    const round = Math.max(played.get(g.home!) || 0, played.get(g.away!) || 0) + 1;
    played.set(g.home!, (played.get(g.home!) || 0) + 1);
    played.set(g.away!, (played.get(g.away!) || 0) + 1);
    const letter = tournament.format === 'group_knockout' ? groupOf.get(g.home!) : undefined;
    const home = byName.get(g.home!)!;
    const away = byName.get(g.away!)!;
    return baseMatch(tournament, {
      id: stableId(`match-tourn-${tournament.id}-typed-${i + 1}`),
      title: `${letter ? `Group ${letter}` : 'League'} • Round ${round}`,
      tournament_stage: 'group',
      tournament_group: letter ? `Group ${letter}` : undefined,
      tournament_round: round,
      tournament_match_number: i + 1,
      home_team_name: home.name,
      away_team_name: away.name,
      home_team_logo: home.logo_url || DEFAULT_CREST,
      away_team_logo: away.logo_url || DEFAULT_CREST,
      ...slot(g),
    });
  });

  if (tournament.format !== 'group_knockout') {
    return { matches: groupGames, participants: participants.map(p => ({ ...p })), tournamentUpdates: {} };
  }

  // The knockout from the app (winners and runners-up crossed over), numbered after the typed games
  const letters = [...new Set(groupOf.values())].sort();
  const withGroups = participants.map(p => ({ ...p, group: groupOf.get(p.name) }));
  // The app's groups are A, B, C... in order, so typed letters (say A and C) are mapped onto them and back
  const toApp = new Map(letters.map((l, i) => [l, GROUP_LETTERS[i]]));
  const res = buildTiesheet(
    { ...tournament, group_count: letters.length },
    withGroups.map(p => ({ ...p, group: toApp.get(p.group!) })),
    { keepGroups: true },
  );
  const back = new Map([...toApp].map(([typed, app]) => [app, typed]));
  const appGroups = res.matches.filter(m => m.tournament_stage === 'group').length;
  const shift = groupGames.length - appGroups;
  const renumber = (src?: string) => src?.replace(/M#(\d+)/, (_, n) => `M#${+n + shift}`).replace(/Group ([A-H])\b/, (_, l) => `Group ${back.get(l) || l}`);
  const ko = res.matches
    .filter(m => m.tournament_stage !== 'group')
    .sort((a, b) => (a.tournament_match_number ?? 0) - (b.tournament_match_number ?? 0))
    .map((m, i) => {
      const k = koLines[i];
      const next = {
        ...m,
        tournament_match_number: (m.tournament_match_number ?? 0) + shift,
        home_team_source: renumber(m.home_team_source),
        away_team_source: renumber(m.away_team_source),
        ...(k ? slot(k) : {}),
      };
      if (next.home_team_name === m.home_team_source) next.home_team_name = next.home_team_source!;
      if (next.away_team_name === m.away_team_source) next.away_team_name = next.away_team_source!;
      return next;
    });
  return {
    matches: [...groupGames, ...ko],
    participants: seedsBack(withGroups),
    tournamentUpdates: { ...res.tournamentUpdates, group_count: letters.length },
  };
}

/** A knockout slot in plain words: "Winner M#13" reads "Winner of game 13" */
export const slotName = (src?: string | null) => (src || 'TBD').replace(/^(Winner|Loser) M#(\d+)$/, (_, w, n) => `${w} of game ${n}`);
