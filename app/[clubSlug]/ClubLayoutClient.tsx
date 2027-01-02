'use client';

import { Skeleton } from '@/components/Skeleton';
import React, { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useClub } from '@/lib/club-context';
import ClubNavbar from '@/components/ClubNavbar';
import Footer from '@/components/Footer';
import ClubTabBar from '@/components/ClubTabBar';
import { InstallBanner } from '@/components/InstallGuide';
import { hexToRgb, evaluateColorContrast, clubInkVars } from '@/lib/theme-utils';
import { isSponsorOnSite, sortSponsorsByTier } from '@/lib/sponsors';
import { featureClosingPath } from '@/lib/club-features';
import { isPrivateClub, isUnclaimedClub } from '@/lib/public-tournaments';
import UnclaimedStrip from '@/components/UnclaimedStrip';
import { useAuth } from '@/lib/auth-context';
import { getSupabaseClient } from '@/lib/supabase/client';
import { DEFAULT_CREST } from '@/lib/crest';

// Pages of a private club that visitors can still open: signing in and joining, the club's own admin
// (which checks access itself), and links handed to one person (payments, tickets, passes, scorers,
// tournament entries, friendly invites, a sponsor's invoice). Everything else shows the private page.
const OPEN_WHEN_PRIVATE = ['member', 'account', 'admin', 'pay', 'tickets', 'verify', 'score', 'tournament-entry', 'friendly'];
const openWhenPrivate = (rest: string) => {
  const parts = rest.split('/').filter(Boolean);
  return OPEN_WHEN_PRIVATE.includes(parts[0]) || (parts[0] === 'sponsor' && parts.length > 1);
};

export default function ClubLayoutClient({
  children,
  params,
  fallback,
}: {
  children: React.ReactNode;
  params: Promise<{ clubSlug: string }>;
  /** The club's name and motto from the server, shown while its data is still loading */
  fallback?: { name: string; motto: string };
}) {
  const resolvedParams = use(params);
  const pathname = usePathname();
  const { clubs, selectClubBySlug, sponsors, trackPageView, isHydrated, syncStatus } = useClub();
  // No fallback to "some other club": an unknown address must not show another club's site
  const club = selectClubBySlug(resolvedParams.clubSlug) ||
    clubs.find(c => c.slug.toLowerCase() === resolvedParams.clubSlug.toLowerCase());
  // Wait for the first load from Supabase before declaring a club missing
  const finishedLoading = isHydrated && syncStatus.phase !== 'loading';

  // A club hidden from public view (Mission Control): only its members, guardians, admins and platform admins see it
  const isPrivate = isPrivateClub(club);
  const { user, isLoading: authLoading, getUserRoleForClub, hasClubAdminAccess, isPlatformAdmin } = useAuth();
  const knownToClub = !!club && (!!getUserRoleForClub(club.id) || hasClubAdminAccess(club.id) || isPlatformAdmin);
  // Guardians of a junior member have no role of their own; undefined while the check runs
  const [guardianOf, setGuardianOf] = useState<{ key: string; ok: boolean } | null>(null);
  const guardianKey = isPrivate && user && club && !knownToClub ? `${user.id}:${club.id}` : '';
  useEffect(() => {
    const db = getSupabaseClient();
    if (!guardianKey || !db || !club) return;
    let cancelled = false;
    db.rpc('is_active_club_member', { p_club_id: club.id })
      .then(({ data }) => { if (!cancelled) setGuardianOf({ key: guardianKey, ok: data === true }); }, () => { if (!cancelled) setGuardianOf({ key: guardianKey, ok: false }); });
    return () => { cancelled = true; };
  }, [guardianKey, club]);
  const guardianOk = guardianKey ? (guardianOf?.key === guardianKey ? guardianOf.ok : undefined) : false;

  // Track real public page visits for live club analytics
  useEffect(() => {
    if (club?.id && pathname && !pathname.includes('/admin')) {
      // The order id in a tickets URL unlocks the tickets, so it never reaches analytics
      trackPageView(club.id, pathname.replace(/\/tickets\/[^/]+/, '/tickets'));
    }
  }, [club?.id, pathname, trackPageView]);

  if (!club) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '1rem', textAlign: 'center', padding: '2rem' }}>
        {finishedLoading ? (
          <>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 900 }}>Club not found</h1>
            <p className="text-muted">No club exists at this address yet.</p>
            <Link href="/create-club" className="btn btn-primary">Launch a Club</Link>
          </>
        ) : fallback ? (
          <>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 900 }}>{fallback.name}</h1>
            {fallback.motto && <p className="text-muted">{fallback.motto}</p>}
            <div role="status" style={{ width: 'min(320px, 80vw)' }}>
              <span className="sr-only">Loading</span>
              <Skeleton style={{ height: 12, marginBottom: 8 }} />
              <Skeleton style={{ height: 12, width: '70%', margin: '0 auto' }} />
            </div>
          </>
        ) : (
          <div role="status" style={{ width: 'min(320px, 80vw)' }}>
            <span className="sr-only">Loading</span>
            <Skeleton style={{ height: 12 }} />
          </div>
        )}
      </div>
    );
  }

  // Dynamic CSS variables injected for this club tenant
  const primaryRgb = hexToRgb(club?.primary_color || '#10B981');
  const secondaryRgb = hexToRgb(club?.secondary_color || '#0F172A');
  const accentRgb = hexToRgb(club?.accent_color || '#F59E0B');

  // WCAG 2.2 AA Contrast calculation
  const contrastEval = evaluateColorContrast(club?.primary_color || '#10B981');

  // Club-wide only - event-scoped sponsors show on their own event's page instead. Admins load
  // hidden and ended sponsors too, so filter here and show them what fans see.
  const clubSponsors = club ? sortSponsorsByTier(sponsors.filter(s => s.club_id === club.id && !s.event_id && isSponsorOnSite(s))) : [];
  // The home page has its own sponsor showcase and match pages their Club Sponsors strip,
  // so the footer's sponsor block would show every sponsor twice there (the Sponsors page too)
  const ownSponsorBlock = pathname === `/${club.slug}` || pathname === '/' || /^\/[^/]+\/match\//.test(pathname || '')
    || pathname === `/${club.slug}/sponsor` || pathname === '/sponsor';
  const isAdmin = /^\/[^/]+\/admin(\/|$)/.test(pathname || '');
  // A public page of a feature the club switched off (Admin -> Features); admin pages say so themselves
  const path = pathname || '';
  // On a club's own domain the path has no /{club} in front
  const rest = path === `/${club.slug}` || path.startsWith(`/${club.slug}/`) ? path.slice(club.slug.length + 1) : path;
  // The tournament TV board fills a screen at the ground: no site menu, footer or tab bar around it
  const bare = /^\/tournaments\/[^/]+\/board\/?$/.test(rest);
  const closedBy = isAdmin || /^\/admin(\/|$)/.test(rest) ? null : featureClosingPath(club, rest);

  if (isPrivate && !openWhenPrivate(rest) && !knownToClub) {
    const checking = authLoading || guardianOk === undefined;
    if (checking || !guardianOk) {
      return (
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem 1rem' }}>
          {checking ? (
            <div role="status" style={{ width: 'min(320px, 80vw)' }}>
              <span className="sr-only">Loading</span>
              <Skeleton style={{ height: 12 }} />
            </div>
          ) : (
            <div className="glass-panel" style={{ maxWidth: 440, width: '100%', padding: '2rem 1.5rem', textAlign: 'center' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={club.logo_url || DEFAULT_CREST} alt="" width={72} height={72} style={{ objectFit: 'contain', marginBottom: '1rem' }} />
              <h1 style={{ fontSize: '1.5rem', fontWeight: 900, marginBottom: '0.5rem' }}>{club.name}</h1>
              <p className="text-muted" style={{ marginBottom: '1.5rem' }}>
                {user ? 'This club\'s site is private. Your account isn\'t a member of this club yet.' : 'This club\'s site is private. Members can sign in to see it.'}
              </p>
              <Link href={`/${club.slug}/member`} className="btn btn-primary">{user ? 'Go to the members page' : 'Member sign in'}</Link>
            </div>
          )}
        </div>
      );
    }
  }

  return (
    <div
      className="club-theme-root"
      // Admin pages: on phones the admin's own bar replaces the club navbar (admin.css)
      data-admin={isAdmin ? '' : undefined}
      style={{
        ...clubInkVars(club.primary_color),
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        // Injected Dynamic Branding Variables & WCAG Compliant Contrast Text
        ['--club-primary' as any]: club.primary_color,
        ['--club-primary-rgb' as any]: primaryRgb.rgbString,
        ['--club-primary-contrast' as any]: contrastEval.bestTextColor,
        ['--club-secondary' as any]: club.secondary_color,
        ['--club-secondary-rgb' as any]: secondaryRgb.rgbString,
        ['--club-accent' as any]: club.accent_color,
        ['--club-accent-rgb' as any]: accentRgb.rgbString,
      }}
    >
      {!bare && <ClubNavbar club={club} />}
      {!bare && !isAdmin && isUnclaimedClub(club) && <UnclaimedStrip club={club} />}
      <div style={{ flex: 1 }}>
        {closedBy ? (
          <div className="container" style={{ maxWidth: 560, padding: '5rem 1rem', textAlign: 'center' }}>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 900, marginBottom: '0.5rem' }}>Not available</h1>
            <p className="text-muted" style={{ marginBottom: '1.5rem' }}>{club.name} doesn&apos;t use this part of the site.</p>
            <Link href={`/${club.slug}`} className="btn btn-primary">Back to the club</Link>
          </div>
        ) : children}
      </div>
      {/* Admin pages get a slim footer: the public sponsors block and site links only made them longer */}
      {!bare && <Footer club={club} sponsors={ownSponsorBlock ? undefined : clubSponsors} compact={isAdmin} />}
      {/* Admin pages draw their own tab bar (AdminLayoutClient); the spacer still keeps the footer clear of it */}
      {!bare && (isAdmin ? <div className="club-tabbar-spacer" aria-hidden="true" /> : <ClubTabBar club={club} />)}
      {!bare && <InstallBanner clubId={club.id} name={club.short_name || club.name} crest={club.logo_url || DEFAULT_CREST} />}
    </div>
  );
}
