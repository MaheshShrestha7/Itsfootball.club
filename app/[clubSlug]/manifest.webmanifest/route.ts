import { NextResponse } from 'next/server';
import { findClubAppIcons, findClubBySlug } from '@/lib/supabase/club-lookup';
import { APP_COLORS, SHOTS, SHOT_H, SHOT_W, appArtUrl, appTheme } from '@/lib/app-art';

// A club's own installable app: its name on the home screen, opening on its "My Club" page.
// The platform-wide manifest is app/manifest.webmanifest/route.ts. ?t=light (the club layout adds it for a
// visitor on the light theme) gives the light opening screen; phones fetch a manifest without cookies.
export async function GET(req: Request, { params }: { params: Promise<{ clubSlug: string }> }) {
  const { clubSlug } = await params;
  const club = await findClubBySlug(clubSlug);
  if (!club) return NextResponse.json({ error: 'Club not found' }, { status: 404 });
  // The crest icons once the admin area has drawn them (lib/app-icons.ts), else the platform's
  const own = await findClubAppIcons(club.slug);
  const theme = appTheme(new URL(req.url).searchParams.get('t'));
  return NextResponse.json(
    {
      id: `/${club.slug}/app`,
      name: club.name,
      short_name: club.short_name || club.name,
      description: `${club.name}: fixtures, live scores, your member pass and your club tools.`,
      start_url: `/${club.slug}/app`,
      scope: '/',
      display: 'standalone',
      background_color: APP_COLORS[theme],
      theme_color: APP_COLORS[theme],
      icons: [
        { src: own?.icon192 || '/icon.png?v=2', sizes: '192x192', type: 'image/png' },
        { src: own?.icon512 || '/logo.png?v=2', sizes: '512x512', type: 'image/png' },
        { src: own?.maskable512 || '/maskable-512.png?v=2', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
      // With a description and phone-shaped screenshots, Android's Chrome shows its larger install sheet
      screenshots: SHOTS.map(s => ({ src: appArtUrl(club.slug, s.kind, theme), sizes: `${SHOT_W}x${SHOT_H}`, type: 'image/png', form_factor: 'narrow', label: s.label })),
    },
    { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'public, max-age=300' } }
  );
}
