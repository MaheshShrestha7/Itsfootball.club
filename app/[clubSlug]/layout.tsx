import React from 'react';
import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { notFound, permanentRedirect, redirect } from 'next/navigation';
import { clubExists } from '@/lib/supabase/server-data';
import { SITE_NAME, clubImage, clubName, clubPageMetadata, clubPageTitle, fitDescription, fitTitle, groundPlaceName, pageMetadata } from '@/lib/seo';
import { findClubHomeGround } from '@/lib/supabase/grounds-lookup';
import { fetchActiveClubs, findClubBySlug, newsMissing, resolveEventParam, resolveMatchParam, resolveTournamentParam } from '@/lib/supabase/club-lookup';
import { freshClub } from '@/lib/supabase/started-club';
import { decodeSlugParam, oldAddressRedirect } from '@/lib/slugs';
import { isEventClub, isListedClub, isPrivateClub, tournamentPagePath } from '@/lib/public-tournaments';
import { ClubLinksProvider } from '@/components/ClubLinksProvider';
import { appTheme, startupImages } from '@/lib/app-art';
import ClubLayoutClient from './ClubLayoutClient';

// The club home page. Every child route sets its own metadata, so this only ever applies to /[clubSlug].
export async function generateMetadata({ params }: { params: Promise<{ clubSlug: string }> }): Promise<Metadata> {
  const { clubSlug } = await params;
  // The installed app opens in the theme the visitor uses (same cookie as the root layout's getTheme)
  const theme = appTheme((await cookies()).get('theme')?.value);
  return clubPageMetadata(clubSlug, async club => {
    const place = groundPlaceName(await findClubHomeGround(club.id));
    const named = club.short_name && club.short_name.toLowerCase() !== club.name.toLowerCase() ? `${club.name} (${club.short_name})` : club.name;
    return {
      // Installing from a club's pages gives that club's app (child pages inherit these two)
      manifest: `/${club.slug}/manifest.webmanifest${theme === 'light' ? '?t=light' : ''}`,
      appleWebApp: { capable: true, title: club.short_name || club.name, statusBarStyle: 'default', startupImage: startupImages(club.slug, theme) },
      ...pageMetadata({
        title: clubPageTitle(club, place),
        description: fitDescription(
          place
            ? `${named} is a football club in ${place}. Live match centre, fixtures, results, squad, club news and sponsors.`
            : `${named}: live match centre, fixtures, results, squad, club news and sponsors.`,
          club.motto && `${club.motto.replace(/[.!\s]+$/, '')}.`,
          'Follow the club and join as a member today.',
          'Join the club today.',
          'Join today.'
        ),
        // Canonical always uses the club's current slug, consolidating old slug aliases
        path: `/${club.slug}`,
        ...clubImage(club),
      }),
    };
  });
}

/**
 * /{club}/match/{param} or /{club}/news/{slug}: 'missing' when Supabase says the match or article doesn't
 * exist, or the current slug when a match was asked for by its id or a slug it had before a reschedule.
 */
async function checkSubPage(clubSlug: string, pathname: string): Promise<'missing' | { moveTo: string } | null> {
  const [, , section, id, ...rest] = pathname.split('/');
  // A cup's write-ups (/tournaments/{cup}/news/{kind}) move with their cup
  const writeup = section === 'tournaments' && rest.length === 2 && rest[0] === 'news';
  if (!id || (rest.length && !writeup)) return null;
  if (section === 'match') {
    const found = await resolveMatchParam(clubSlug, id);
    if (found === 'missing') return 'missing';
    return found?.slug && found.slug !== id ? { moveTo: `match/${found.slug}` } : null;
  }
  // Events and cups only move to their slug, never 404 here: a private event is hidden from this lookup
  if (section === 'events' || section === 'tournaments') {
    const found = await (section === 'events' ? resolveEventParam : resolveTournamentParam)(clubSlug, id);
    return found && found !== 'missing' && found.slug && found.slug !== id ? { moveTo: `${section}/${found.slug}${writeup ? `/${rest.join('/')}` : ''}` } : null;
  }
  if (section === 'news') return (await newsMissing(clubSlug, decodeSlugParam(id))) ? 'missing' : null;
  return null;
}

export default async function ClubLayout({
  children,
  schema,
  params,
}: {
  children: React.ReactNode;
  /** @schema slot: the page's JSON-LD */
  schema: React.ReactNode;
  params: Promise<{ clubSlug: string }>;
}) {
  const { clubSlug } = await params;

  // Server-side existence check so unknown club slugs return a real HTTP 404
  // instead of a client-rendered 200 "not found" page. This intentionally fails
  // open on a transient Supabase error (see clubExists), unlike a plain
  // "club not found" lookup - a network blip shouldn't 404 every club page.
  if (!(await clubExists(clubSlug))) {
    notFound();
  }
  // Same for a deleted match or news article. Checked here rather than in their own layouts: those render
  // inside ClubLayoutClient, which shows a loading shell on the server, so a notFound() there never
  // reaches the status code and the page went out as a 200 "not found".
  const head = await headers();
  const pathname = head.get('x-pathname') || '';
  const subPage = await checkSubPage(clubSlug, pathname);
  if (subPage === 'missing') notFound();

  // JSON-LD sits outside ClubLayoutClient: that shows a loading shell during server rendering (club data
  // loads in the browser), which would otherwise keep the structured data out of the HTML crawlers read.
  // Shown in place of the page if the club's data didn't load on the server in time, so the HTML
  // still names the club (same lookup as generateMetadata, so no extra request)
  const lookup = await findClubBySlug(clubSlug);
  // A tournament-only club has no club site: everything under it goes to its tournament page
  if (isEventClub(lookup) && isEventClub(await freshClub(lookup!))) redirect(tournamentPagePath(lookup!.slug));
  // An old address (previous_slugs): move permanently to the same page at the current one
  const moved = oldAddressRedirect(clubSlug, lookup?.slug, pathname, head.get('x-search') || '');
  if (moved) permanentRedirect(moved);
  // One URL per match, event and cup for search engines and shared links: the id and old slugs move to the
  // readable slug. The path keeps the club slug, which a club's own domain passes straight through (middleware.ts).
  if (subPage?.moveTo) permanentRedirect(`/${lookup?.slug || clubSlug}/${subPage.moveTo}${head.get('x-search') || ''}`);
  const fallback = lookup ? { name: lookup.name, motto: lookup.motto || '' } : undefined;
  // Opponents on fixtures and match pages link to their club page. Same cached lookup as findClubBySlug.
  // shortcut: every public club goes to every club page, fine for a few hundred clubs; past that, send only opponents
  const clubLinks = ((await fetchActiveClubs()) || []).filter(isListedClub)
    .map(({ id, slug, name, short_name, logo_url }) => ({ id, slug, name, short_name, logo_url }));

  return (
    <>
      {/* A club hidden from public view keeps its details out of the HTML crawlers read */}
      {isPrivateClub(lookup) ? null : schema}
      <ClubLinksProvider clubs={clubLinks}>
        <ClubLayoutClient params={params} fallback={fallback}>{children}</ClubLayoutClient>
      </ClubLinksProvider>
    </>
  );
}
