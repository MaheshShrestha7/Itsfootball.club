import type { NextConfig } from "next";

// Derive the Supabase host from the configured project URL so CSP connect-src/frame
// stays scoped to this project's own Supabase instance rather than a bare wildcard.
function supabaseHost(): string | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return null;
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

const SUPABASE_HOST = supabaseHost();

// R2_PUBLIC_DOMAIN is the custom domain club photos/logos are actually served from
// (see lib/storage/r2.ts) - separate from the *.r2.cloudflarestorage.com API host.
function r2PublicOrigin(): string | null {
  const domain = process.env.R2_PUBLIC_DOMAIN;
  if (!domain) return null;
  try {
    return new URL(domain).origin;
  } catch {
    // Tolerate a bare hostname (no scheme) in the env var
    return `https://${domain}`;
  }
}

const R2_PUBLIC_ORIGIN = r2PublicOrigin();

// `next dev` evaluates its hot-reload bundles with eval(); without this the dev app never hydrates.
// Production builds don't use eval, so it stays blocked there.
const IS_DEV = process.env.NODE_ENV === 'development';

// Scripts need this request's nonce (added by middleware.ts, which fills in __NONCE__), so no inline
// script runs unless Next itself rendered it. 'strict-dynamic' lets those scripts load their chunks.
const CSP_DIRECTIVES = [
  "default-src 'self'",
  // challenges.cloudflare.com: the Turnstile bot check on sign-in forms (components/Captcha.tsx). With
  // 'strict-dynamic' modern browsers allow it because our own script adds it; the host is for older ones.
  // www.googletagmanager.com: the Google Analytics tag (components/GoogleAnalytics.tsx), host kept for older browsers
  "script-src 'self' 'nonce-__NONCE__' 'strict-dynamic' https://challenges.cloudflare.com https://www.googletagmanager.com" + (IS_DEV ? " 'unsafe-eval'" : ''),
  "style-src 'self' 'unsafe-inline'",
  // *.r2.dev: public R2 bucket URLs (club crests, photos), allowed even if R2_PUBLIC_DOMAIN is missing at build time
  // *.googleusercontent.com: profile photos of people who signed in with Google (user_metadata.avatar_url)
  "img-src 'self' data: blob: https://images.unsplash.com https://api.dicebear.com https://*.googleusercontent.com https://*.r2.cloudflarestorage.com https://*.r2.dev https://*.cloudflare.com https://*.google-analytics.com https://*.googletagmanager.com" +
    (SUPABASE_HOST ? ` https://${SUPABASE_HOST}` : '') +
    (R2_PUBLIC_ORIGIN ? ` ${R2_PUBLIC_ORIGIN}` : ''),
  // News article videos (.mp4) served from the club's own storage
  "media-src 'self' blob: https://*.r2.cloudflarestorage.com https://*.r2.dev" +
    (SUPABASE_HOST ? ` https://${SUPABASE_HOST}` : '') +
    (R2_PUBLIC_ORIGIN ? ` ${R2_PUBLIC_ORIGIN}` : ''),
  // Fonts are self-hosted by next/font, so no Google Fonts hosts are needed
  "font-src 'self' data:",
  // geo.abs.gov.au, overpass-api.de: Mission Control -> Grounds -> Import from map looks up councils,
  // suburbs and pitches from the admin's browser (lib/ground-import-fetch.ts)
  "connect-src 'self'" +
    (SUPABASE_HOST ? ` https://${SUPABASE_HOST} wss://${SUPABASE_HOST}` : ' https://*.supabase.co wss://*.supabase.co') +
    " https://*.r2.cloudflarestorage.com https://geo.abs.gov.au https://overpass-api.de" +
    // Google Analytics hits (www/region1.google-analytics.com, analytics.google.com)
    " https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com",
  // www.google.com: the stadium map embed on club home pages (www.google.com/maps -> /maps/embed)
  "frame-src https://www.openstreetmap.org https://www.youtube.com https://www.youtube-nocookie.com https://www.google.com https://challenges.cloudflare.com",
  // The service worker (public/sw.js). Without this, workers fall back to script-src, where
  // 'strict-dynamic' ignores 'self' and registration is refused.
  "worker-src 'self'",
  "manifest-src 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "upgrade-insecure-requests",
].join('; ');

// The CSP itself is sent by middleware.ts (it needs a fresh nonce per request)
const SECURITY_HEADERS = [
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()' },
  // HTTPS only for a year. Per host, so club custom domains and their other subdomains aren't
  // affected; browsers ignore it on plain http (local development).
  { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Inlined into middleware.ts at build time, like the host lookups above
  env: { CSP_TEMPLATE: CSP_DIRECTIVES, MEDIA_ORIGIN: R2_PUBLIC_ORIGIN ?? '' },
  // Render generateMetadata output inside <head> for every client. By default Next streams it into
  // the body for anything it doesn't recognise as a bot (including Googlebot), so crawlers and SEO
  // tools that don't run JavaScript saw club pages with no title, description or canonical. The club
  // layout already waits on the same cached club lookup, so this costs next to nothing.
  htmlLimitedBots: /.*/,
  // /vs pages duplicated /compare; send old links and search results to the matching compare page
  async redirects() {
    return [
      { source: '/vs', destination: '/compare', permanent: true },
      { source: '/vs/:slug', destination: '/compare/:slug-alternative', permanent: true },
    ];
  },
  async headers() {
    return [
      {
        // Every page except a public tournament's embed, which other sites may frame
        source: '/:path((?!tournaments/[^/]+/embed/?$).*)',
        headers: SECURITY_HEADERS,
      },
      {
        source: '/tournaments/:slug/embed',
        headers: SECURITY_HEADERS.filter(h => h.key !== 'X-Frame-Options'),
      },
      {
        // itsfootball.club itself also covers its subdomains (SEC11-10); listed last so it replaces the
        // per-host header above. Never on a club's own domain: there includeSubDomains would force
        // HTTPS onto the club's other subdomains (webmail, an old site), which we don't run.
        source: '/:path*',
        has: [{ type: 'host', value: 'itsfootball\\.club' }],
        headers: [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }],
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "api.dicebear.com",
      },
      {
        protocol: "https",
        hostname: "*.r2.cloudflarestorage.com",
      },
      {
        protocol: "https",
        hostname: "*.cloudflare.com",
      }
    ],
  },
};

export default nextConfig;
