// Mission Control -> Manage -> Red flags: things that look duplicate, fake or off, for a platform admin to check by hand.
// Pure: app/api/platform/manage/route.ts reads the rows and calls redFlags(). Checked by red-flags.check.ts.
// A flag never changes anything by itself; "Looks fine" stores its key (admin_audit_log action flag_dismissed).

export interface FlagClub { id: string; name: string; slug: string; owner_id: string | null; created_at: string; members: number; hidden?: boolean; closing?: boolean }
export interface FlagCup { id: string; club_id: string; name: string; status: string; start_date: string | null; created_at: string; updated_at: string; teams: number; games: number; played: number }
export interface FlagGame { id: string; club_id: string; tournament_id: string | null; home_team_name: string; away_team_name: string; home_score: number | null; away_score: number | null; status: string; match_date: string }
export interface FlagPost { id: string; club_id: string; title: string; content: string; created_at: string }

export type FlagKind = 'duplicate_club' | 'duplicate_cup' | 'fake_cup' | 'test_club' | 'copycat' | 'odd_score' | 'spam';
export interface FlagSign { name: string; seen: string; rule: string }
export interface RedFlag {
  key: string;
  kind: FlagKind;
  title: string;
  strong: boolean;
  signs: FlagSign[];
  /** The records involved, oldest first */
  clubs?: string[];
  cups?: string[];
  games?: string[];
  posts?: string[];
}

const DAY = 86400000;
const FILLER = new Set(['fc', 'f.c', 'football', 'club', 'soccer', 'sc', 'season', 'main', 'official', 'the', 'inc', 'incorporated', 'and', 'of', 'cup', 'tournament', 'turnament', 'sootball']);
/** Name words without filler, numbers or punctuation: "Royal Coast FC Official" -> ["royal", "coast"] */
export function nameWords(name: string): string[] {
  return [...new Set((name || '').toLowerCase().replace(/[^a-z0-9\u0900-\u097f]+/g, ' ').split(' ').filter(w => w && !FILLER.has(w) && !/^\d+$/.test(w)))];
}
/** 0..1: shared words over all words. A name inside the other ("shantidhara" in "shantidhara spoting ...") counts as 1. */
export function nameMatch(a: string, b: string): number {
  const x = nameWords(a), y = nameWords(b);
  if (!x.length || !y.length) return 0;
  const shared = x.filter(w => y.includes(w)).length;
  // A shorter name that starts the longer one: "shantidhara" and "shantidhara spoting ..."
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  if (short.every((w, i) => long[i] === w)) return 1;
  return shared / new Set([...x, ...y]).size;
}

const FAMOUS = /\b(world cup|copa do mundo|copa del mundo|club world cup|mundial de clubes|champions league|europa league|premier league|la liga|serie a|bundesliga|copa america|euro 20\d\d|fifa)\b/i;
const TESTY = /\b(test|testing|asdf|qwerty|demo|sample|dummy|xxx+|lorem)\b/i;
const PLACEHOLDER = /winner|loser|runner|tbd|tba|group|^\d|1st|2nd|3rd|place|bye/i;
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'Australia/Sydney' });
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const hours = (ms: number) => ms < DAY ? `${Math.round(ms / 3600000 * 10) / 10} hours` : plural(Math.round(ms / DAY), 'day');

/** Groups ids that pair up, each group sorted by the given order */
function clusters(ids: string[], pairs: [string, string][]): string[][] {
  const up = new Map(ids.map(i => [i, i]));
  const root = (i: string): string => { const p = up.get(i)!; return p === i ? i : root(p); };
  for (const [a, b] of pairs) up.set(root(a), root(b));
  const out = new Map<string, string[]>();
  for (const i of ids) { const r = root(i); out.set(r, [...(out.get(r) || []), i]); }
  return [...out.values()].filter(g => g.length > 1);
}

/** staff: platform admins' user ids. They make clubs for prospects, so two of their clubs pair up only on the very same name. */
export function redFlags(input: { clubs: FlagClub[]; cups: FlagCup[]; games: FlagGame[]; posts: FlagPost[]; dismissed?: string[]; staff?: string[]; now?: Date }): RedFlag[] {
  const now = (input.now || new Date()).getTime();
  const dismissed = new Set(input.dismissed || []);
  const staff = new Set(input.staff || []);
  const isStaff = (c: FlagClub) => !!c.owner_id && staff.has(c.owner_id);
  const clubs = input.clubs.filter(c => !c.hidden && !c.closing).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const byClub = new Map(input.clubs.map(c => [c.id, c]));
  const out: RedFlag[] = [];

  // Duplicate clubs (made within 7 days, or by one account) and copycats (a later club, another account)
  const dupPairs: [string, string][] = [];
  for (let i = 0; i < clubs.length; i++) for (let j = i + 1; j < clubs.length; j++) {
    const a = clubs[i], b = clubs[j];
    const m = nameMatch(a.name, b.name);
    if (m < 0.6) continue;
    if (isStaff(a) && isStaff(b) && nameWords(a.name).join(' ') !== nameWords(b.name).join(' ')) continue;
    const gap = Math.abs(Date.parse(b.created_at) - Date.parse(a.created_at));
    const sameOwner = !!a.owner_id && a.owner_id === b.owner_id && !isStaff(a);
    if (gap <= 7 * DAY || sameOwner) dupPairs.push([a.id, b.id]);
    else if (m >= 0.75) {
      const key = `copycat:${a.id}:${b.id}`;
      out.push({
        key, kind: 'copycat', strong: true, clubs: [a.id, b.id],
        title: `"${b.name}" looks like ${a.name}`,
        signs: [
          { name: 'Name close to an older club', seen: `"${b.name}" against "${a.name}"`, rule: 'Most name words match once FC, Football Club and Official are left out' },
          { name: 'Another account', seen: `Made ${hours(gap)} later by an account that doesn't own ${a.name}`, rule: 'The maker isn\'t the older club\'s owner' },
        ],
      });
    }
  }
  for (const group of clusters(clubs.map(c => c.id), dupPairs)) {
    const g = group.map(id => byClub.get(id)!);
    const owners = new Set(g.map(c => (isStaff(c) ? `staff:${c.id}` : c.owner_id) || c.id));
    const span = Date.parse(g[g.length - 1].created_at) - Date.parse(g[0].created_at);
    const signs: FlagSign[] = [
      { name: 'Names nearly match', seen: g.map(c => `"${c.name}"`).join(', '), rule: 'Names share most of their words once filler like "club" and "season" is left out' },
    ];
    if (owners.size < g.length) signs.push({ name: 'Same organiser', seen: owners.size === 1 ? 'All on one account' : `${plural(owners.size, 'account')} between ${g.length} pages`, rule: 'Two or more pages on one account' });
    if (span <= 7 * DAY) signs.push({ name: 'Made close together', seen: `${hours(span)} from first to last, from ${fmtDay(g[0].created_at)}`, rule: 'Within 7 days of each other' });
    if (g.every(c => !c.members)) signs.push({ name: 'No members', seen: `0 members on all ${g.length}`, rule: 'A real second club usually has its own members' });
    out.push({ key: `dup_club:${[...group].sort().join(':')}`, kind: 'duplicate_club', strong: signs.length >= 3, clubs: group, title: `${g.length} club pages look like one club: ${g[0].name}`, signs });
  }

  // Cups: duplicates (same name, start within a day) and fake or test-looking ones
  const cups = input.cups.filter(t => { const c = byClub.get(t.club_id); return c && !c.hidden && !c.closing; }).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const cupPairs: [string, string][] = [];
  for (let i = 0; i < cups.length; i++) for (let j = i + 1; j < cups.length; j++) {
    const a = cups[i], b = cups[j];
    if (!a.start_date || !b.start_date || Math.abs(Date.parse(a.start_date) - Date.parse(b.start_date)) > DAY) continue;
    if (nameMatch(a.name, b.name) >= 0.6) cupPairs.push([a.id, b.id]);
  }
  for (const group of clusters(cups.map(t => t.id), cupPairs)) {
    const g = group.map(id => cups.find(t => t.id === id)!);
    const signs: FlagSign[] = [
      { name: 'Names nearly match', seen: g.map(t => `"${t.name}"`).join(', '), rule: 'Names share most of their words' },
      { name: 'Same start', seen: `All ${g.length} start within a day of each other`, rule: 'Start within a day' },
    ];
    const most = Math.max(...g.map(t => t.teams));
    if (g.some(t => t.teams < most / 2)) signs.push({ name: 'Half-built copies', seen: g.map(t => plural(t.teams, 'team')).join(', '), rule: 'A copy with under half the teams of the biggest' });
    out.push({ key: `dup_cup:${[...group].sort().join(':')}`, kind: 'duplicate_cup', strong: signs.length >= 3, cups: group, title: `${g.length} copies of ${g[0].name}`, signs });
  }
  for (const t of cups) {
    const signs: FlagSign[] = [];
    if (FAMOUS.test(t.name)) signs.push({ name: 'Famous competition name', seen: `"${t.name}"`, rule: 'Name matches a pro competition, like World Cup or Champions League' });
    const year = Number(/\b(20\d\d)\b/.exec(t.name)?.[1]);
    const startYear = t.start_date ? new Date(t.start_date).getUTCFullYear() : 0;
    if (year && startYear && year - startYear >= 2) signs.push({ name: 'Year far ahead', seen: `Says ${year}, but starts in ${startYear}`, rule: 'A year in the name 2 or more years after the start date' });
    if (t.games > 100) signs.push({ name: 'Far bigger than usual', seen: `${plural(t.teams, 'team')} and ${plural(t.games, 'game')}`, rule: 'Over 100 games' });
    if (Date.parse(t.updated_at) - Date.parse(t.created_at) < 60000 && now - Date.parse(t.created_at) > 7 * DAY) signs.push({ name: 'Never touched since it was made', seen: `Made ${fmtDay(t.created_at)}, no change since`, rule: 'No change for 7 days after it was made' });
    if (t.status === 'draft' && t.start_date && now - Date.parse(t.start_date) > 7 * DAY && !t.played) signs.push({ name: 'Past its start, still a draft', seen: `Start date was ${fmtDay(t.start_date)}, no game played`, rule: 'Still a draft 7 days after its start date' });
    if (TESTY.test(t.name)) signs.push({ name: 'Test name', seen: `"${t.name}"`, rule: 'Names like test, demo or asdf' });
    if (signs.length >= 2) out.push({ key: `fake_cup:${t.id}`, kind: 'fake_cup', strong: signs.length >= 3, cups: [t.id], title: t.name, signs });
  }

  // Test-looking clubs nobody marked as test
  for (const c of clubs) if (TESTY.test(c.name)) {
    out.push({ key: `test_club:${c.id}`, kind: 'test_club', strong: false, clubs: [c.id], title: c.name,
      signs: [{ name: 'Test name', seen: `"${c.name}"`, rule: 'Names like test, demo or asdf on a club not marked as a test club' }] });
  }

  // Odd scores: very high, or a team playing itself
  for (const m of input.games) {
    const c = byClub.get(m.club_id);
    if (!c || c.hidden || c.closing) continue;
    const signs: FlagSign[] = [];
    const goals = (m.home_score ?? 0) + (m.away_score ?? 0);
    const played = m.status === 'completed' || m.status === 'live' || m.status === 'halftime';
    if (played && goals > 12) signs.push({ name: 'Very high score', seen: `${m.home_score}-${m.away_score}`, rule: 'More than 12 goals in a game' });
    const h = (m.home_team_name || '').trim().toLowerCase(), a = (m.away_team_name || '').trim().toLowerCase();
    if (h && h === a && !PLACEHOLDER.test(h)) signs.push({ name: 'Team plays itself', seen: `${m.home_team_name} v ${m.away_team_name}`, rule: 'The same team on both sides' });
    if (signs.length) out.push({ key: `odd_score:${m.id}`, kind: 'odd_score', strong: goals > 20, games: [m.id], title: `${m.home_team_name} ${m.home_score ?? ''}-${m.away_score ?? ''} ${m.away_team_name}`, signs });
  }

  // Spam: news posts with 3 or more links to sites outside football
  for (const p of input.posts) {
    const links = (p.content || '').match(/https?:\/\/[^\s"'<>)]+/gi) || [];
    const outside = links.filter(l => !/itsfootball\.club|youtube\.com|youtu\.be|facebook\.com|instagram\.com|football|soccer|fifa\.com/i.test(l));
    if (outside.length >= 3) out.push({ key: `spam:${p.id}`, kind: 'spam', strong: outside.length >= 5, posts: [p.id], clubs: [p.club_id], title: `Links in "${p.title}"`,
      signs: [{ name: 'Outside links', seen: `${plural(outside.length, 'link')} to sites outside football in one news post`, rule: '3 or more links to sites outside football' }] });
  }

  const ORDER: FlagKind[] = ['copycat', 'odd_score', 'fake_cup', 'duplicate_club', 'duplicate_cup', 'spam', 'test_club'];
  return out.filter(f => !dismissed.has(f.key)).sort((a, b) => Number(b.strong) - Number(a.strong) || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}
