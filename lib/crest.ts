// Neutral shield for an empty knockout slot, a dead image URL, or a team we know nothing about.
// A known team without a crest gets its short name instead: crestOf below.
export const DEFAULT_CREST =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M50 6 12 20v28c0 24 16 40 38 46 22-6 38-22 38-46V20L50 6Z" fill="#1E293B" stroke="#64748B" stroke-width="4"/></svg>'
  );

/** A short code from a club name: "Bayside United FC" -> "BUF", "Rovers" -> "ROV" */
export function shortCode(name: string): string {
  const words = name.trim().split(/\s+/).filter(w => /[a-z0-9]/i.test(w));
  const code = words.length > 1 ? words.map(w => w[0]).join('') : (words[0] || '');
  return code.replace(/[^a-z0-9]/gi, '').slice(0, 4).toUpperCase() || 'TBC';
}

const HEX = /^#[0-9a-f]{6}$/i;
const SHIELD = 'M50 4 10 18v30c0 25 17 42 40 48 23-6 40-23 40-48V18L50 4Z';
const FONT_SIZE = [0, 40, 34, 29, 24, 20];
// Marks a crest drawn here, so a copy saved with a team or fixture still counts as "no crest uploaded"
const DRAWN = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg data-crest="short-name"');

/** A real crest: not empty, not the plain shield, not one drawn by shortNameCrest */
export const hasCrest = (url?: string | null): url is string => !!url && url !== DEFAULT_CREST && !url.startsWith(DRAWN);

/** The crest of a team that hasn't uploaded one: a shield in its colours (slate without any) with its short name */
export function shortNameCrest(short: string, color?: string | null, secondary?: string | null): string {
  const text = short.normalize('NFC').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 5).toUpperCase();
  if (!text) return DEFAULT_CREST;
  // Colours and names are typed in by clubs: only a plain hex and letters or digits reach the SVG
  const main = color && HEX.test(color) ? color : '#334155';
  const band = secondary && HEX.test(secondary) ? secondary : main === color ? main : '#64748B';
  const n = parseInt(main.slice(1), 16);
  const light = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 160;
  return DRAWN + encodeURIComponent(
    ` xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="400" height="400"><clipPath id="s"><path d="${SHIELD}"/></clipPath>` +
    `<g clip-path="url(#s)"><path fill="${main}" d="M0 0h100v100H0z"/><path fill="${band}" d="M0 64h100v11H0z"/></g>` +
    `<path d="${SHIELD}" fill="none" stroke="#94A3B8" stroke-width="3"/>` +
    `<text x="50" y="51" text-anchor="middle" font-family="system-ui,Roboto,Arial,sans-serif" font-weight="800" font-size="${FONT_SIZE[[...text].length] || 20}" fill="${light ? '#0F172A' : '#FFFFFF'}">${text}</text></svg>`
  );
}

/** A club, tournament team or in-house side: clubs keep their colour in primary_color, teams in color */
export interface CrestOwner {
  name: string;
  short_name?: string | null;
  logo_url?: string | null;
  color?: string | null;
  primary_color?: string | null;
  secondary_color?: string | null;
}

/** The uploaded crest, or without one the short-name shield */
export const crestOf = (t: CrestOwner): string =>
  hasCrest(t.logo_url) ? t.logo_url : shortNameCrest(t.short_name || shortCode(t.name), t.color || t.primary_color, t.secondary_color);

const filled = new WeakMap<object, CrestOwner>();
/** The same row with crestOf as its logo_url. The same row in gives the same object out, so effects keyed on it don't re-run. */
export function withCrest<T extends CrestOwner>(row: T): T {
  if (hasCrest(row.logo_url)) return row;
  const done = filled.get(row) ?? { ...row, logo_url: crestOf(row) };
  filled.set(row, done);
  return done as T;
}

/** Knockout slots not filled yet ("TBD", "1st Group A", "Winner M#3") */
export const SLOT_NAME = /^(tbd|tbc|winner|loser|runner|\d+(st|nd|rd|th)\b)/i;

interface CrestMatch {
  tournament_id?: string | null;
  match_type?: string | null;
  is_club_home?: boolean | null;
  home_team_name: string;
  away_team_name: string;
  home_team_logo?: string | null;
  away_team_logo?: string | null;
}

const filledMatches = new WeakMap<object, CrestMatch>();
/** A game with a crest on both sides. `teams`: the tournament's teams (or the in-house sides), `club`: whose game it is. */
export function withMatchCrests<T extends CrestMatch>(m: T, teams: CrestOwner[], club?: CrestOwner | null): T {
  const side = (home: boolean) => {
    const logo = home ? m.home_team_logo : m.away_team_logo;
    const name = (home ? m.home_team_name : m.away_team_name)?.trim();
    if (hasCrest(logo)) return logo;
    const team = teams.find(t => t.name === name);
    if (team) return crestOf(team);
    // An empty knockout slot keeps the plain shield
    if (!name || SLOT_NAME.test(name)) return DEFAULT_CREST;
    if (!m.tournament_id && club && (m.match_type === 'internal' || (m.is_club_home !== false) === home)) return crestOf(club);
    return shortNameCrest(shortCode(name));
  };
  const home = side(true);
  const away = side(false);
  if (home === m.home_team_logo && away === m.away_team_logo) return m;
  const last = filledMatches.get(m);
  if (last && last.home_team_logo === home && last.away_team_logo === away) return last as T;
  const next = { ...m, home_team_logo: home, away_team_logo: away };
  filledMatches.set(m, next);
  return next;
}

// Neutral pitch-toned banner placeholder used when a club has no uploaded banner
// (or its banner_url is empty/broken) - an inline SVG so it never itself fails to load.
export const DEFAULT_BANNER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 300" preserveAspectRatio="xMidYMid slice">' +
    '<defs>' +
    '<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0%" stop-color="#132018"/>' +
    '<stop offset="100%" stop-color="#0B1119"/>' +
    '</linearGradient>' +
    '</defs>' +
    '<rect width="800" height="300" fill="url(#bg)"/>' +
    '<g stroke="#1F2E24" stroke-width="2" fill="none">' +
    '<rect x="40" y="40" width="720" height="220"/>' +
    '<line x1="400" y1="40" x2="400" y2="260"/>' +
    '<circle cx="400" cy="150" r="45"/>' +
    '</g>' +
    '<path d="M400 108 372 128l11 34h34l11-34Z" fill="#1E293B" stroke="#64748B" stroke-width="4"/>' +
    '</svg>'
  );

function showDefaultCrest(img: HTMLImageElement) {
  if (img.src !== DEFAULT_CREST) img.src = DEFAULT_CREST;
}

/** onError for a crest <img>: swap a dead URL for the neutral shield */
export const crestOnError = (e: { currentTarget: HTMLImageElement }) => showDefaultCrest(e.currentTarget);

/** ref for a server-rendered crest <img>: a URL that failed before hydration never reaches onError,
 *  so check on mount whether it already finished loading with nothing to show */
export const crestFallbackRef = (img: HTMLImageElement | null) => {
  if (img?.complete && img.naturalWidth === 0) showDefaultCrest(img);
};

// Uploaded images (R2_PUBLIC_DOMAIN, passed in by next.config.ts) are served full size, often
// 100 KB+ for a 22px crest. Cloudflare Image Transformations (turned on for the zone) hand out a
// smaller copy instead; onerror=redirect falls back to the original if resizing fails.
const MEDIA_ORIGIN = process.env.MEDIA_ORIGIN;

/** A copy of an uploaded image at most `width` px wide (pass about twice the shown size for sharp
 *  phone screens). Other URLs (data:, Supabase, outside sites), SVGs and GIFs come back unchanged. */
export function sized<T extends string | null | undefined>(url: T, width: number): T {
  if (!MEDIA_ORIGIN || !url || !url.startsWith(`${MEDIA_ORIGIN}/`) || /\.(svg|gif)(\?|#|$)/i.test(url)) return url;
  return `${MEDIA_ORIGIN}/cdn-cgi/image/width=${width},fit=scale-down,format=auto,onerror=redirect${url.slice(MEDIA_ORIGIN.length)}` as T;
}
