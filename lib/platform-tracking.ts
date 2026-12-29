import { getSupabaseClient } from '@/lib/supabase/client';
import { secureToken } from '@/lib/ids';
import { isPlatformHost } from '@/lib/slugs';
import { signupRow, visitTags } from '@/lib/visit-source';

/**
 * Record a platform-level visit (to itsfootball.club home, pricing, about, directory, etc.)
 * Rate-limited per browser session to 1 entry per path per 30 minutes.
 */
export function trackPlatformVisit(path: string) {
  record('page_view', path);
}

/** Public pages that count as platform visits (the homepage counts itself in HomeClient). */
const PUBLIC_PREFIXES = [
  '/tools', '/guides', '/grounds', '/compare', '/tournaments', '/pricing', '/running-costs', '/about', '/faq', '/create-club',
  '/best-free-football-club-website-builders-australia', '/best-team-management-apps-australia', '/live-scores', '/clubs', '/privacy', '/terms',
];

/** True for the public itsfootball.club pages the Overview's traffic card counts (never a club's pages). */
export function isTrackedPublicPath(path: string): boolean {
  return PUBLIC_PREFIXES.some(p => path === p || path.startsWith(`${p}/`));
}

/**
 * A free tool was used (a graphic downloaded or shared, a tournament created): one row per use,
 * on the tool's page. Counted on Mission Control's Overview. Rate-limited to one per action per minute.
 */
export function trackToolUse(action: string) {
  if (typeof window === 'undefined') return;
  if (!isPlatformHost(window.location.hostname) || !isTrackedPublicPath(window.location.pathname)) return;
  record('tool_use', window.location.pathname, { action: action.slice(0, 40) }, 60 * 1000, action);
}

/** Tells Google Analytics about a sign-up, when its tag is on the page (production only).
 *  Event names are GA4's recommended ones, so sign_up can be marked as a key event. */
function gaEvent(name: 'sign_up' | 'generate_lead', method: string) {
  const gtag = (window as { gtag?: (...args: unknown[]) => void }).gtag;
  if (typeof gtag === 'function') gtag('event', name, { method });
}

/** A club was created: one row with the source that first brought this browser here (no name, no account) */
export function trackClubCreated() {
  if (typeof window === 'undefined') return;
  gaEvent('sign_up', 'club');
  const client = getSupabaseClient();
  if (!client) return;
  const { referrer, metadata } = signupRow('club');
  client.from('platform_analytics')
    .insert({ event_type: 'club_created', page_path: '/create-club', visitor_hash: visitorId(), referrer, metadata })
    .then(({ error }) => { if (error) console.debug('Platform tracking notice:', error.message); });
}

/** Someone applied to join a club or bought tickets: one row in the club's visit stats with the source
 *  that first brought this browser to the club's site. Only the club's admins can read it. */
export function trackClubSignup(clubId: string, kind: 'member' | 'ticket') {
  if (typeof window === 'undefined') return;
  gaEvent('generate_lead', kind);
  const client = getSupabaseClient();
  if (!client) return;
  const { referrer, metadata } = signupRow(kind);
  client.from('club_analytics')
    .insert({ club_id: clubId, event_type: 'signup', page_path: kind === 'ticket' ? '/tickets' : '/member', visitor_hash: visitorId(), referrer, metadata })
    .then(({ error }) => { if (error) console.debug('Club tracking notice:', error.message); });
}

function visitorId(): string {
  try {
    let visitor = localStorage.getItem('itsfootball_vid') || '';
    if (!visitor) {
      visitor = secureToken('v').slice(0, 24);
      localStorage.setItem('itsfootball_vid', visitor);
    }
    return visitor;
  } catch {
    return 'anon';
  }
}

function record(eventType: 'page_view' | 'tool_use', path: string, extra: Record<string, string> = {}, gapMs = 30 * 60 * 1000, keySuffix = '') {
  if (typeof window === 'undefined') return;
  const client = getSupabaseClient();
  if (!client) return;

  try {
    const key = `itsfootball_plat_${eventType === 'page_view' ? 'pv' : 'tu'}_${path}${keySuffix}`;
    const last = Number(sessionStorage.getItem(key) || 0);
    if (Date.now() - last < gapMs) return;
    sessionStorage.setItem(key, String(Date.now()));
  } catch {
    // storage blocked or unavailable
  }

  let device = 'Desktop';
  const ua = navigator.userAgent || '';
  if (/tablet|ipad/i.test(ua) || (window.innerWidth >= 768 && window.innerWidth <= 1024)) {
    device = 'Tablet';
  } else if (/mobile|iphone|android|phone/i.test(ua) || window.innerWidth < 768) {
    device = 'Mobile';
  }

  const visitor = visitorId();
  // Link tags (utm_*, fbclid) on the page a visitor lands on
  const tags = eventType === 'page_view' ? visitTags() : {};

  client
    .from('platform_analytics')
    .insert({
      event_type: eventType,
      page_path: path.slice(0, 255),
      visitor_hash: visitor,
      referrer: document.referrer.slice(0, 500) || null, // the database caps it at 500
      metadata: { device, screenWidth: window.innerWidth, ...tags, ...extra },
    })
    .then(({ error }) => {
      if (error) {
        // Table may not yet exist if migration hasn't been executed
        console.debug('Platform tracking notice:', error.message);
      }
    });
}
