import type { Metadata } from 'next';
import { findClubBySlug, type ClubMetadataRow } from './supabase/club-lookup';
import { SITE_URL } from './slugs';
import { isHiddenClub } from './public-tournaments';

export { SITE_URL };
export const SITE_NAME = 'itsfootball.club';
export const DEFAULT_OG_IMAGE = '/og-image.jpg';
/** The platform's own social accounts: linked from the platform footer and emitted as schema.org sameAs, so AI and search engines tie them to this site */
export const SOCIAL_PROFILES = [
  { name: 'Facebook', url: 'https://www.facebook.com/ItsFootball.Club' },
  { name: 'TikTok', url: 'https://www.tiktok.com/@itsfootball.club' },
  { name: 'Instagram', url: 'https://www.instagram.com/itsfootball.club' },
  { name: 'YouTube', url: 'https://www.youtube.com/@itsfootball-club' },
  { name: 'LinkedIn', url: 'https://www.linkedin.com/company/itsfootball-club' },
  { name: 'Crunchbase', url: 'https://www.crunchbase.com/organization/itsfootball-club' },
];
/** Where the platform is aimed, for schema.org areaServed */
export const AREA_SERVED = ['Australia', 'New Zealand', 'Oceania', 'United Kingdom'];

const TITLE_MAX = 60;
const DESC_MIN = 140;
const DESC_MAX = 155;

function truncateWords(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  const trimmed = (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:|•–—-]+$/, '');
  const clean = trimmed.replace(/\s+(at|in|on|with|for|to|of|and|the|a|by|from|or)$/i, '');
  return `${clean}…`;
}

/** A title part, or [preferred, shorter] alternatives (e.g. a club's full name and short name). */
type TitlePart = string | [string, string] | null | undefined;

/** Joins parts with " | " within 60 chars: first swaps in the shorter alternatives, then drops parts from the end. */
export function fitTitle(...parts: TitlePart[]): string {
  const present = parts.filter((p): p is string | [string, string] => !!p && (Array.isArray(p) ? !!p[0] : !!p.trim()));
  const long = present.map(p => (Array.isArray(p) ? p[0] : p).trim());
  const short = present.map(p => (Array.isArray(p) ? p[1] || p[0] : p).trim());
  for (let n = present.length; n >= 1; n--) {
    for (const set of [long, short]) {
      const title = set.slice(0, n).join(' | ');
      if (title.length <= TITLE_MAX) return title;
    }
  }
  return truncateWords(short[0] || SITE_NAME, TITLE_MAX);
}

/** A finished game's title: "MFC Cup 2026: Fewa FC 4-0 Northside FC". People search a cup with its year, so
 *  the year is added when the name has none; a cup too long to fit beside the score is left out. */
export function resultTitle(score: string, competition: string | null, year: string | null | undefined, ...rest: TitlePart[]): string {
  const cup = competition && year && !/\b(19|20)\d{2}\b/.test(competition) ? `${competition} ${year}` : competition;
  const withCup = cup ? `${cup}: ${score}` : score;
  return fitTitle(withCup.length <= TITLE_MAX ? withCup : score, ...rest);
}

/** Builds a description of up to 155 chars from sentences in priority order: a sentence that would overflow is
 *  skipped in favour of a later (shorter) one, and it stops once 140 chars is reached. It is never padded
 *  with stock calls to action: a shorter real description beats one ending "Find out more today." */
export function fitDescription(...sentences: (string | null | undefined | false)[]): string {
  let out = '';
  for (const s of sentences) {
    if (!s || !s.trim()) continue;
    // A summary typed without a full stop would otherwise run straight into the next sentence
    const sentence = /[.!?…"”'’]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`;
    const next = out ? `${out} ${sentence}` : sentence;
    if (next.length > DESC_MAX) {
      if (!out) out = truncateWords(sentence, DESC_MAX);
      continue;
    }
    out = next;
    if (out.length >= DESC_MIN) break;
  }
  return out;
}

interface PageMetaInput {
  title: string;
  description: string;
  /** Site-relative canonical path, e.g. "/ancc/match/123" */
  path: string;
  /** Wide banner or square logo; falls back to the 1200x630 site card */
  image?: string | null;
  imageIsSquare?: boolean;
  type?: 'website' | 'article';
  noIndex?: boolean;
  /** When true with noIndex, sets robots follow: false (default is follow: true so links remain crawlable) */
  noFollow?: boolean;
}

export function pageMetadata({ title, description, path, image, imageIsSquare, type = 'website', noIndex, noFollow }: PageMetaInput): Metadata {
  const url = image || DEFAULT_OG_IMAGE;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    openGraph: {
      title,
      description,
      url: path,
      siteName: SITE_NAME,
      type,
      // No width/height: a card with a photo is drawn smaller to stay under WhatsApp's 600KB (app/api/og), and
      // Facebook showed a blank preview when the stated 1200x630 didn't match the 960x504 it fetched
      images: [url.startsWith('/api/og') ? { url, alt: title, type: 'image/png' } : { url, alt: title }],
    },
    twitter: {
      card: image && imageIsSquare ? 'summary' : 'summary_large_image',
      title,
      description,
      images: [url],
    },
    ...(noIndex ? { robots: { index: false, follow: !noFollow } } : {}),
  };
}

/** Builds a club page title that prioritises the club's full name first for branded search authority */
export function clubPageTitle(club: ClubMetadataRow, place?: string | null): string {
  const hasShort = club.short_name && club.short_name.toLowerCase() !== club.name.toLowerCase();
  const withShort = hasShort ? `${club.name} (${club.short_name})` : club.name;
  // The short name stays in whenever it fits: people search clubs by it ("ANCC", "HNFC")
  // With a home ground, the suburb goes in the title: local searches ("football club Hornsby") match on it
  const candidates = place
    ? [`${withShort}: Football Club in ${place}`, `${withShort} Football, ${place}`, `${withShort}, ${place}`,
       `${club.name}: Football Club in ${place}`, `${club.name}: Football in ${place}`]
    : [];
  candidates.push(`${withShort}: Fixtures, Results & Live Scores`, `${withShort}: Fixtures & Results`,
    `${club.name}: Fixtures, Results & Live Scores`, `${club.name}: Fixtures & Live Scores`);
  const fit = candidates.find(t => t.length <= TITLE_MAX);
  if (fit) return fit;
  return fitTitle([withShort, club.name], 'Fixtures, Results & Live Scores', SITE_NAME);
}

/** 'Hornsby NSW': where a club plays, from its home ground */
export const groundPlaceName = (ground: { suburb: string; state: string } | null | undefined) =>
  ground ? `${ground.suburb} ${ground.state}` : null;

/** Club name plus its short name as the fallback when the title runs long */
export const clubName = (club: ClubMetadataRow): [string, string] => [club.name, club.short_name || club.name];

export type OgCardKind = 'club' | 'match' | 'player' | 'event' | 'news' | 'tournament' | 'private';

/** A link preview card drawn from the database by app/api/og (1200x630). `id` is the page's URL param;
 *  `v` only changes the URL so chat apps fetch a new card when it changes (a live score). */
export function ogCard(clubSlug: string, kind: OgCardKind, id?: string | null, v?: string | null): { image: string; imageIsSquare: false } {
  const q = new URLSearchParams({ c: clubSlug, k: kind });
  if (id) q.set('id', id);
  if (v) q.set('v', v);
  return { image: `/api/og?${q}`, imageIsSquare: false };
}

/** The club's preview image: its link preview card (crest, name and banner photo in the club colour) */
export function clubImage(club: ClubMetadataRow): { image: string; imageIsSquare: boolean } {
  return ogCard(club.slug, 'club');
}

/** generateMetadata body for a page under /[clubSlug]: looks the club up and hands it to `build`. */
export async function clubPageMetadata(
  clubSlug: string,
  build: (club: ClubMetadataRow) => Metadata | Promise<Metadata>
): Promise<Metadata> {
  const club = await findClubBySlug(clubSlug);
  if (!club) return { title: { absolute: fitTitle('Club not found', SITE_NAME) }, robots: { index: false, follow: false } };
  const meta = await build(club);
  // A hidden test club opens by direct link, but search engines are asked to leave it out
  return isHiddenClub(club) ? { ...meta, robots: { index: false, follow: false } } : meta;
}

/** Admin screens: unique tab titles, never indexed. `task` completes "... for <club>", e.g. "Manage the squad". */
// label and task named each screen in shared links; links now show only the club, so they are kept for the callers only
export function adminMetadata(_label: string, section: string, _task?: string) {
  return async ({ params }: { params: Promise<{ clubSlug: string; [key: string]: string }> }): Promise<Metadata> => {
    const resolved = await params;
    const path = section.replace(/\[(\w+)\]/g, (_, key) => resolved[key] || key);
    return clubPageMetadata(resolved.clubSlug, club =>
      pageMetadata({
        // Shared admin links say nothing about the screen: just the club, on its members' area card
        title: fitTitle(clubName(club)),
        description: fitDescription(`Members' area of ${club.name} on ${SITE_NAME}. Sign in to see this page.`),
        path: `/${club.slug}/admin${path ? `/${path}` : ''}`,
        ...ogCard(club.slug, 'private'),
        noIndex: true,
      })
    );
  };
}
