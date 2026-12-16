import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import { Outfit, Plus_Jakarta_Sans, JetBrains_Mono, Alfa_Slab_One, Kanit, Montserrat, Open_Sans } from 'next/font/google';
import './globals.css';
import { ClubProvider } from '@/lib/club-context';
import { AuthProvider } from '@/lib/auth-context';
import SyncStatusBanner from '@/components/SyncStatusBanner';
import PlatformAnnouncementBanner from '@/components/PlatformAnnouncementBanner';
import { ConfirmRoot } from '@/components/ConfirmDialog';
import TranslateGuard from '@/components/TranslateGuard';
import ServiceWorker from '@/components/ServiceWorker';
import PlatformVisitTracker from '@/components/PlatformVisitTracker';
import GoogleAnalytics from '@/components/GoogleAnalytics';
import MfaChallenge from '@/components/MfaChallenge';
import { SITE_NAME, SITE_URL, DEFAULT_OG_IMAGE } from '@/lib/seo';
import { loadInitialData } from '@/lib/supabase/server-data';

// Site-wide defaults only. Every route sets its own title, description, canonical URL and social
// tags (see lib/seo.ts), so nothing here should be page-specific - a canonical here would leak
// into every route that forgot to set one.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: SITE_NAME,
  title: SITE_NAME,
  keywords: ['football club management software', 'soccer club management software', 'sports club management software', 'live match centre', 'digital member pass', 'club website builder', 'football club merch shop'],
  authors: [{ name: 'itsfootball.club team' }],
  openGraph: { siteName: SITE_NAME, type: 'website', images: [DEFAULT_OG_IMAGE] },
  twitter: { card: 'summary_large_image', images: [DEFAULT_OG_IMAGE] },
  // Installable app (app/manifest.webmanifest; club pages swap in their own in [clubSlug]/layout.tsx)
  manifest: '/manifest.webmanifest',
  // Home-screen app on iPhone. 'default' keeps the status bar above the page, so nothing slides under the notch.
  appleWebApp: { capable: true, title: 'itsfootball', statusBarStyle: 'default' },
};

// Self-hosted at build time by next/font: no render-blocking request to fonts.googleapis.com, and each
// family gets a size-adjusted local fallback so text doesn't reflow (CLS) when the webfont arrives.
const headingFont = Outfit({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800', '900'], display: 'swap', variable: '--font-outfit' });
const bodyFont = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['300', '400', '500', '600', '700'], display: 'swap', variable: '--font-jakarta' });
// Only used for small numeric labels, so it isn't preloaded
const monoFont = JetBrains_Mono({ subsets: ['latin'], weight: ['500', '700'], display: 'swap', variable: '--font-jetbrains', preload: false });
// Only loaded on demand by the FEWA FC Tournament Graphic Template canvas renderer
const slabFont = Alfa_Slab_One({ subsets: ['latin'], weight: ['400'], display: 'swap', variable: '--font-alfa-slab', preload: false });
// Only loaded on demand by the HNFC Tournament Graphic Template (cup logo, sponsor name, date bar)
const kanitFont = Kanit({ subsets: ['latin'], weight: ['900'], style: ['italic'], display: 'swap', variable: '--font-kanit', preload: false });
const montserratFont = Montserrat({ subsets: ['latin'], weight: ['700', '800'], display: 'swap', variable: '--font-montserrat', preload: false });
const openSansFont = Open_Sans({ subsets: ['latin'], weight: ['700'], display: 'swap', variable: '--font-open-sans', preload: false });

// Every page carries a per-request CSP nonce (middleware.ts), so none can be served prerendered
export const dynamic = 'force-dynamic';

/** 'light' or 'dark' (default), from the cookie ThemeToggle writes. Read on the server so the first paint is right. */
async function getTheme() {
  return (await cookies()).get('theme')?.value === 'light' ? 'light' : 'dark';
}

export async function generateViewport(): Promise<Viewport> {
  return {
    themeColor: (await getTheme()) === 'light' ? '#F3F5F9' : '#070A0F',
    width: 'device-width',
    initialScale: 1,
    maximumScale: 5,
    viewportFit: 'cover',
  };
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Server-rendered pages start from real data (see ClubProvider's initialData)
  const requestHeaders = await headers();
  const initialData = await loadInitialData(requestHeaders.get('x-pathname') || '/');
  const theme = await getTheme();

  return (
    <html lang="en-AU" data-theme={theme} className={`${headingFont.variable} ${bodyFont.variable} ${monoFont.variable} ${slabFont.variable} ${kanitFont.variable} ${montserratFont.variable} ${openSansFont.variable}`}>
      <body>
        <AuthProvider>
          <PlatformAnnouncementBanner />
          <ClubProvider initialData={initialData} hostSlug={requestHeaders.get('x-club-host-slug') || undefined}>
            <SyncStatusBanner />
            {children}
          </ClubProvider>
        </AuthProvider>
        <ConfirmRoot />
        <MfaChallenge />
        <ServiceWorker />
        <TranslateGuard />
        <PlatformVisitTracker />
        <GoogleAnalytics />
      </body>
    </html>
  );
}
