// Shared by the browser (club-context), the server (root layout) and middleware, so kept free of
// 'use client' and of imports.

// Deliberately not NEXT_PUBLIC_APP_URL: that one is localhost in local .env files, and NEXT_PUBLIC_
// values are inlined at build time, so a local build would ship localhost canonical URLs.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://itsfootball.club').replace(/\/+$/, '');
const SITE_HOST = new URL(SITE_URL).host;

/** A club news article's own page */
export const newsPath = (clubSlug: string, articleSlug: string) => `/${clubSlug}/news/${encodeURIComponent(articleSlug)}`;

/** A match's own page: its readable slug ('riverside-fc-vs-parramatta-city-2026-10-16') once migration
 *  20261117_match_slugs.sql has given it one, else its id. An id link still works: it redirects to the slug. */
export const matchPath = (clubSlug: string, m: { id: string; slug?: string | null }) => `/${clubSlug}/match/${m.slug || m.id}`;

/** An event's own page: its readable slug ('hnfc-cup-2026', migration 20261203_event_tournament_slugs.sql), else its id */
export const eventPath = (clubSlug: string, e: { id: string; slug?: string | null }) => `/${clubSlug}/events/${e.slug || e.id}`;

/** A club cup's own page. Before that migration tournaments.slug is the app's own unique-ish value, never a
 *  URL, so it's only used once previous_slugs is there too (the trigger owns slug from then on). */
export const tournamentPath = (clubSlug: string, t: { id: string; slug?: string | null; previous_slugs?: string[] | null }) =>
  `/${clubSlug}/tournaments/${t.previous_slugs && t.slug ? t.slug : t.id}`;

/** The match, event or cup a /{section}/{param} URL names: by id, current slug, or a slug it had before a rename */
export function findByParam<T extends { id: string; slug?: string | null; previous_slugs?: string[] | null }>(
  matches: T[],
  param: string
): T | undefined {
  const p = decodeSlugParam(param).toLowerCase();
  return matches.find(m => m.id === param) || matches.find(m => m.slug === p) || matches.find(m => m.previous_slugs?.includes(p));
}

/** A route param back to the slug it was built from; a malformed "%" sequence is left as typed instead of throwing */
export function decodeSlugParam(param: string): string {
  try {
    return decodeURIComponent(param);
  } catch {
    return param;
  }
}

/** itsfootball.club itself (any subdomain), local dev or a workers.dev preview, i.e. not a club's own domain */
export function isPlatformHost(host: string): boolean {
  const h = host.toLowerCase().split(':')[0];
  return h === SITE_HOST || h.endsWith(`.${SITE_HOST}`) || h === 'localhost' || h === '127.0.0.1' || h.endsWith('.workers.dev');
}

// Supabase only sends sign-in links back to allowlisted URLs, and a club's own domain isn't one. So a
// page there asks for SITE_URL/auth/confirm?to=<page>; the email hook (app/api/auth/email-hook) brands the
// email as that club and links to the same path on SITE_URL (never the club's domain, SEC17-1).
const CONFIRM_PATH = '/auth/confirm';

/** The emailRedirectTo for a sign-in link that should land on `path` of the site at `origin` */
export function authReturnUrl(origin: string, path: string): string {
  const url = `${origin}${path}`;
  return isPlatformHost(new URL(origin).host) ? url : `${SITE_URL}${CONFIRM_PATH}?to=${encodeURIComponent(url)}`;
}

/**
 * Where Google/Facebook send someone back to. Supabase only returns to allowlisted URLs and tokens must
 * never land on a club's own domain (SEC17-1), so from a club domain the same page on SITE_URL is used,
 * with the club's slug put back in front (club domains serve /{slug}/x as /x).
 */
export function oauthReturnUrl(origin: string, path: string, clubSlug?: string): string {
  if (isPlatformHost(new URL(origin).host)) return `${origin}${path}`;
  const own = !clubSlug || path === `/${clubSlug}` || path.startsWith(`/${clubSlug}/`) || path.startsWith(`/${clubSlug}?`);
  return `${SITE_URL}${own ? path : `/${clubSlug}${path === '/' ? '' : path}`}`;
}

/** The page an authReturnUrl was asked for, or null when `redirectTo` isn't one */
export function authReturnTarget(redirectTo: string): URL | null {
  try {
    const url = new URL(redirectTo);
    if (url.origin !== new URL(SITE_URL).origin || url.pathname !== CONFIRM_PATH) return null;
    return new URL(url.searchParams.get('to') || '');
  } catch {
    return null;
  }
}

/** A same-site path to go to after signing in: anything else (another site, '//evil.com') becomes '/' */
export const safeNextPath = (next: string | null) => (next && /^\/(?![/\\])/.test(next) ? next : '/');

/** 'https://WWW.YourClub.com/news' -> 'www.yourclub.com'; '' when it isn't a usable club domain */
export function normalizeDomain(input: string | null | undefined): string {
  const host = (input || '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').split(/[/?#:]/)[0].replace(/\.$/, '');
  const valid = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host);
  return valid && !isPlatformHost(host) ? host : '';
}

export const RESERVED_SLUGS = [
  'football-club-app', 'api', 'admin', 'about', 'clubs', 'create-club', 'my-clubs', 'faq', 'unsubscribe', 'privacy', 'terms', 'vs', 'live-scores', 'tools', 'guides', 'verify', 'match', 'member',
  'squad', 'events', 'news', 'sponsors', 'branding', 'analytics', 'scanner',
  'login', 'register', 'auth', 'account', 'settings', 'dashboard', 'static', 'assets', 'tournaments', 'cups', 'grounds', 'invite', 'report', 'year-review'
];

/** Cleans a typed club web address and says what's wrong with it, if anything (taken slugs are checked separately) */
export function checkClubSlug(rawSlug: string): { cleanSlug: string; error?: string } {
  const cleanSlug = rawSlug
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/--+/g, '-');

  if (!cleanSlug || cleanSlug.length < 3) return { cleanSlug, error: 'Club slug must be at least 3 characters.' };
  if (cleanSlug.length > 48) return { cleanSlug, error: 'Club slug cannot exceed 48 characters.' };
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSlug)) {
    return { cleanSlug, error: 'Slug must start and end with an alphanumeric character and contain only single hyphens.' };
  }
  if (RESERVED_SLUGS.includes(cleanSlug)) return { cleanSlug, error: `"${cleanSlug}" is a reserved system path and cannot be used.` };
  return { cleanSlug };
}

/**
 * The club a path belongs to ('/ancc/match/123' -> 'ancc'), or '' for platform pages. A public
 * tournament page belongs to its tournament-only club ('/tournaments/dashain-cup' -> 'dashain-cup',
 * see lib/public-tournaments.ts), so its data loads the same way a club page's does.
 */
export function clubSlugFromPath(pathname: string | null | undefined): string {
  let first = '';
  let second = '';
  try {
    const parts = pathname?.split('/') || [];
    first = decodeURIComponent(parts[1] || '').toLowerCase();
    second = decodeURIComponent(parts[2] || '').toLowerCase();
  } catch {
    return ''; // malformed escape in the URL
  }
  if (first === 'tournaments') return second && !RESERVED_SLUGS.includes(second) ? second : '';
  return first && !RESERVED_SLUGS.includes(first) ? first : '';
}

/**
 * Where an old club address (one of the club's previous_slugs) should move to: the same page and
 * query at the current slug. Null when `requested` already is the current slug (any case).
 */
export function oldAddressRedirect(requested: string, current: string | null | undefined, pathname: string, search: string): string | null {
  if (!current || requested.toLowerCase() === current.toLowerCase()) return null;
  const parts = pathname.split('/');
  const rest = parts[1]?.toLowerCase() === requested.toLowerCase() ? parts.slice(2).join('/') : '';
  return `/${current}${rest ? `/${rest}` : ''}${search}`;
}
