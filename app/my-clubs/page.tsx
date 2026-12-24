'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { MAKER_DRAFT_KEY, MAKER_PATH, isEventClub, tournamentManagePath, tournamentPagePath } from '@/lib/public-tournaments';
import { clubInkVars } from '@/lib/theme-utils';
import Link from 'next/link';
import PlatformNavbar from '@/components/PlatformNavbar';
import Footer from '@/components/Footer';
import AuthModal from '@/components/AuthModal';
import { useClub } from '@/lib/club-context';
import { useAuth } from '@/lib/auth-context';
import { DEFAULT_BANNER, DEFAULT_CREST } from '@/lib/crest';
import {
  Shield,
  PlusCircle,
  Settings,
  ExternalLink,
  Radio,
  CreditCard,
  Users,
  MapPin,
  Trophy,
  ArrowRight,
  User,
  Lock,
  Search,
  UserCog,
  Activity,
  QrCode,
} from 'lucide-react';
import { matchPath } from '@/lib/slugs';

export default function MyClubsPage() {
  const { clubs, matches, syncStatus } = useClub();
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  // Club list still arriving from the database: don't show "no clubs" yet
  const isLoading = authLoading || (isAuthenticated && syncStatus.phase === 'loading');

  // A confirmation link that failed (expired / already used) lands here with the reason in the URL
  const [linkError, setLinkError] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1) || window.location.search.slice(1));
    const reason = params.get('error_description');
    if (!reason) return;
    setLinkError(
      params.get('error_code') === 'otp_expired'
        ? 'That confirmation link has expired or was already used. Sign in, or request a new confirmation email from the sign-in window.'
        : reason
    );
    window.history.replaceState(null, '', window.location.pathname);
  }, []);

  // Made an account to publish a tournament: the confirmation email's link opens here, not the maker
  const [unpublished, setUnpublished] = useState<string | null>(null);
  useEffect(() => {
    try {
      const draft = JSON.parse(localStorage.getItem(MAKER_DRAFT_KEY) || 'null');
      if (draft?.pendingPublish && draft.name) setUnpublished(String(draft.name));
    } catch {
      // no storage or a broken draft: nothing to carry on with
    }
  }, []);

  // Determine clubs owned by the active user
  const ownedClubs = useMemo(() => {
    if (!user) return [];
    return clubs.filter(c => {
      if (isEventClub(c)) return false; // listed under "Your tournaments" instead
      // 1. Direct owner_id assignment
      if (c.owner_id && c.owner_id === user.id) return true;
      // 2. Explicit role in user's club_roles
      if (user.club_roles?.[c.id] === 'owner') return true;
      return false;
    });
  }, [clubs, user]);

  // Clubs where the user has a membership (player, staff, admin, supporter, etc.)
  // but isn't the owner - owned clubs already have their own section above this.
  const memberClubs = useMemo(() => {
    if (!user) return [];
    return clubs.filter(c => {
      const role = user.club_roles?.[c.id];
      return !!role && role !== 'owner' && !isEventClub(c) && !ownedClubs.some(oc => oc.id === c.id);
    });
  }, [clubs, user, ownedClubs]);
  // Public tournament pages this user runs (each lives in a tournament-only club)
  const ownTournaments = useMemo(() => {
    if (!user) return [];
    return clubs.filter(c => isEventClub(c) && (c.owner_id === user.id || !!user.club_roles?.[c.id]));
  }, [clubs, user]);
  const hasClubs = ownedClubs.length > 0 || memberClubs.length > 0;

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <PlatformNavbar />

      <main className="container" style={{ padding: '3rem 1.5rem', flex: 1, maxWidth: '1200px' }}>
        {linkError && (
          <div role="alert" style={{ background: 'rgba(239, 68, 68, 0.12)', border: '1px solid #EF4444', color: 'var(--c-red)', borderRadius: '10px', padding: '0.85rem 1rem', marginBottom: '1.5rem', fontSize: '0.88rem' }}>
            {linkError}
          </div>
        )}
        {/* Loading state */}
        {isLoading ? (
          <div style={{ minHeight: '50vh', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '50%', border: '3px solid rgba(16, 185, 129, 0.2)', borderTopColor: '#10B981', animation: 'spin 0.8s linear infinite' }} />
            <div style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Loading club portfolio...</div>
          </div>
        ) : !isAuthenticated || !user ? (
          /* Unauthenticated State */
          <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem 1rem' }}>
            <div
              className="glass-panel"
              style={{
                maxWidth: '520px',
                width: '100%',
                padding: '2.5rem',
                textAlign: 'center',
                border: '1px solid var(--border-medium)',
                borderRadius: 'var(--radius-xl)',
                background: 'var(--bg-surface-elevated)',
              }}
            >
              <div style={{
                width: '64px',
                height: '64px',
                borderRadius: '20px',
                background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.2), rgba(37, 99, 235, 0.2))',
                border: '1px solid rgba(16, 185, 129, 0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 1.5rem auto',
                color: 'var(--c-green)',
              }}>
                <Lock size={28} />
              </div>

              <h1 style={{ fontSize: '1.75rem', fontWeight: 900, marginBottom: '0.5rem', color: 'var(--text-primary)' }}>
                Sign In to View Your Clubs
              </h1>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '2rem', lineHeight: 1.5 }}>
                Access the clubs you own, update matchday scoreboards, manage player registrations, and issue digital season passes.
              </p>

              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="btn btn-primary btn-lg"
                style={{ width: '100%', justifyContent: 'center', display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0' }}
              >
                <User size={18} />
                <span>Sign In to Your Account</span>
              </button>

            </div>
          </div>
        ) : (
          /* Authenticated My Clubs Dashboard */
          <>
            {/* Header */}
            <div style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: '1.5rem',
              marginBottom: '2.5rem',
              borderBottom: '1px solid var(--border-subtle)',
              paddingBottom: '2rem',
            }}>
              <div>
                <div className="badge badge-primary" style={{ marginBottom: '0.5rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Shield size={14} /> CLUB MANAGEMENT CONSOLE
                </div>
                <h1 style={{ fontSize: 'clamp(2rem, 4vw, 2.5rem)', fontWeight: 900, color: 'var(--text-primary)', letterSpacing: '-0.02em', marginBottom: '0.4rem' }}>
                  Your Registered Clubs
                </h1>
                <p style={{ color: 'var(--text-secondary)', maxWidth: '650px', fontSize: '0.925rem' }}>
                  Welcome back, <strong>{user.full_name}</strong>. Run match days, manage member passes and update your club website.
                </p>
              </div>

              {/* Users with no clubs get "Search for Club to Join" in the empty state instead */}
              {hasClubs && (
                <div className="row row-loose row-wrap">
                  <Link href="/clubs" className="btn btn-secondary touch-target" style={{ minHeight: '44px' }}>
                    <Trophy size={16} /> <span>Browse Directory</span>
                  </Link>
                </div>
              )}
            </div>

            {unpublished && (
              <section className="glass-panel" style={{ padding: '1.1rem 1.25rem', marginBottom: '2rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap', borderColor: 'rgba(16, 185, 129, 0.5)' }}>
                <div className="min-w-0">
                  <h2 style={{ fontSize: '1.1rem', fontWeight: 900 }}>{unpublished} isn&apos;t online yet</h2>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Your draw is saved in this browser. Publish it to get your link.</p>
                </div>
                <Link href={MAKER_PATH} className="btn btn-primary">Publish my cup</Link>
              </section>
            )}

            {ownTournaments.length > 0 && (
              <section style={{ marginBottom: '2.5rem' }} aria-labelledby="your-tournaments">
                <h2 id="your-tournaments" style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Trophy size={18} color="var(--c-amber)" /> Your Tournaments
                </h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {ownTournaments.map(t => (
                    <div key={t.id} className="glass-panel" style={{ padding: '1rem 1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
                      <div className="min-w-0">
                        <div style={{ fontWeight: 800 }}>{t.name}</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>itsfootball.club{tournamentPagePath(t.slug)}</div>
                      </div>
                      <div className="row row-wrap">
                        <Link href={tournamentPagePath(t.slug)} className="btn btn-secondary btn-sm">View page</Link>
                        <Link href={tournamentManagePath(t.slug)} className="btn btn-primary btn-sm">Enter scores</Link>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Tiled Grid of Owned Clubs */}
            {hasClubs ? (
              <>
              {ownedClubs.length > 0 && (
              <section style={{ marginBottom: memberClubs.length > 0 ? '3rem' : 0 }}>
                <h2 style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Shield size={18} color="var(--c-amber)" /> Clubs You Own
                </h2>
              <div className="grid-responsive-3" style={{ gap: '1.75rem' }}>
                {ownedClubs.map(club => {
                  const liveMatch = matches.find(m => m.club_id === club.id && m.status === 'live');

                  return (
                    <div
                      key={club.id}
                      className="glass-panel glass-panel-interactive"
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        overflow: 'hidden',
                        borderTop: `4px solid ${club.primary_color}`,
                        borderRadius: 'var(--radius-lg)',
                        background: 'var(--bg-surface-elevated)',
                        position: 'relative',
                      }}
                    >
                      {/* Banner Header */}
                      <div style={{ height: '140px', position: 'relative', overflow: 'hidden' }}>
                        <img loading="lazy" decoding="async"
                          src={club.banner_url || DEFAULT_BANNER}
                          alt={`${club.name} banner`}
                          onError={e => { if (e.currentTarget.src !== DEFAULT_BANNER) e.currentTarget.src = DEFAULT_BANNER; }}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                        <div style={{
                          position: 'absolute',
                          inset: 0,
                          background: 'linear-gradient(to top, rgba(var(--dk-14-20-30), 0.95), rgba(var(--dk-7-10-15), 0.2))',
                        }} />

                        {/* Owner Badge */}
                        <div style={{ position: 'absolute', top: '12px', left: '12px' }}>
                          <span className="badge badge-gold" style={{ fontSize: '0.7rem', padding: '0.2rem 0.6rem', fontWeight: 800 }}>
                            Owner
                          </span>
                        </div>

                        {/* Live Match Badge */}
                        {liveMatch && (
                          <div style={{ position: 'absolute', top: '12px', right: '12px' }}>
                            <span className="badge badge-live" style={{ fontSize: '0.7rem' }}>
                              <span className="pulse-dot" /> LIVE MATCH
                            </span>
                          </div>
                        )}

                        {/* Crest & Identity */}
                        <div style={{
                          position: 'absolute',
                          bottom: '12px',
                          left: '16px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.75rem',
                        }}>
                          <img loading="lazy" decoding="async" width={48} height={48}
                            src={club.logo_url || DEFAULT_CREST}
                            alt={`${club.name} crest`}
                            style={{
                              width: '48px',
                              height: '48px',
                              borderRadius: '12px',
                              border: `2px solid ${club.primary_color}`,
                              objectFit: 'cover',
                              background: 'rgb(var(--dk-7-10-15))',
                              boxShadow: '0 4px 12px rgba(0, 0, 0, 0.5)',
                            }}
                          />
                          <div>
                            <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1.2 }}>
                              {club.name}
                            </h3>
                            <span className="text-meta">
                              {club.short_name} • Founded {club.founded_year}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Card Body */}
                      <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'space-between' }}>
                        <div>
                          <div style={{ fontStyle: 'italic', fontSize: '0.825rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                            &ldquo;{club.motto}&rdquo;
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '1.5rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                              <MapPin size={14} color={club.primary_color} style={{ flexShrink: 0 }} />
                              <span className="text-primary">{club.stadium_name}</span>
                            </div>
                            <div>
                              Web Portal: <code className="club-theme-root" style={{ ...clubInkVars(club.primary_color), color: 'var(--club-ink)' }}>/{club.slug}</code>
                            </div>
                          </div>
                        </div>

                        {/* Primary Admin Control Room CTA */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                          <Link
                            href={`/${club.slug}/admin`}
                            className="btn btn-primary touch-target"
                            style={{
                              width: '100%',
                              justifyContent: 'center',
                              minHeight: '44px',
                              fontWeight: 800,
                              fontSize: '0.9rem',
                            }}
                          >
                            <Settings size={16} />
                            <span>Club Admin</span>
                          </Link>

                          {/* Secondary Fast Action Tiles */}
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem' }}>
                            <Link
                              href={`/${club.slug}`}
                              className="btn btn-secondary touch-target"
                              style={{ padding: '0.4rem 0.5rem', fontSize: '0.75rem', justifyContent: 'center', textAlign: 'center' }}
                              title="View the public club site"
                            >
                              <ExternalLink size={13} />
                              <span>Public</span>
                            </Link>
                            <Link
                              href={liveMatch ? matchPath(club.slug, liveMatch) : `/${club.slug}/admin/match-center`}
                              className="btn btn-secondary touch-target"
                              style={{ padding: '0.4rem 0.5rem', fontSize: '0.75rem', justifyContent: 'center', textAlign: 'center' }}
                              title="Live Match Centre"
                            >
                              <Radio size={13} color="var(--c-red)" />
                              <span>Match</span>
                            </Link>
                            <Link
                              href={`/${club.slug}/member`}
                              className="btn btn-secondary touch-target"
                              style={{ padding: '0.4rem 0.5rem', fontSize: '0.75rem', justifyContent: 'center', textAlign: 'center' }}
                              title="Member Passes"
                            >
                              <CreditCard size={13} color={club.primary_color} />
                              <span>Passes</span>
                            </Link>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}

              </div>
              </section>
              )}

              {/* Tiled Grid of Clubs You're a Member Of (not owned) */}
              {memberClubs.length > 0 && (
              <section>
                <h2 style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Users size={18} color="var(--club-primary, #10B981)" /> Clubs You&apos;re In
                </h2>
                <div className="grid-responsive-3" style={{ gap: '1.75rem' }}>
                  {memberClubs.map(club => {
                    const role = user.club_roles?.[club.id];
                    const isClubAdmin = role === 'admin';
                    const liveMatch = matches.find(m => m.club_id === club.id && m.status === 'live');

                    return (
                      <div
                        key={club.id}
                        className="glass-panel glass-panel-interactive"
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          overflow: 'hidden',
                          borderTop: `4px solid ${club.primary_color}`,
                          borderRadius: 'var(--radius-lg)',
                          background: 'var(--bg-surface-elevated)',
                          position: 'relative',
                        }}
                      >
                        {/* Banner Header */}
                        <div style={{ height: '140px', position: 'relative', overflow: 'hidden' }}>
                          <img loading="lazy" decoding="async"
                            src={club.banner_url || DEFAULT_BANNER}
                            alt={`${club.name} banner`}
                            onError={e => { if (e.currentTarget.src !== DEFAULT_BANNER) e.currentTarget.src = DEFAULT_BANNER; }}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                          <div style={{
                            position: 'absolute',
                            inset: 0,
                            background: 'linear-gradient(to top, rgba(var(--dk-14-20-30), 0.95), rgba(var(--dk-7-10-15), 0.2))',
                          }} />

                          {/* Role Badge */}
                          <div style={{ position: 'absolute', top: '12px', left: '12px' }}>
                            <span className="badge badge-primary" style={{ fontSize: '0.7rem', padding: '0.2rem 0.6rem', fontWeight: 800, textTransform: 'uppercase' }}>
                              {role || 'Member'}
                            </span>
                          </div>

                          {liveMatch && (
                            <div style={{ position: 'absolute', top: '12px', right: '12px' }}>
                              <span className="badge badge-live" style={{ fontSize: '0.7rem' }}>
                                <span className="pulse-dot" /> LIVE MATCH
                              </span>
                            </div>
                          )}

                          <div style={{
                            position: 'absolute',
                            bottom: '12px',
                            left: '16px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.75rem',
                          }}>
                            <img loading="lazy" decoding="async" width={48} height={48}
                              src={club.logo_url || DEFAULT_CREST}
                              alt={`${club.name} crest`}
                              style={{
                                width: '48px',
                                height: '48px',
                                borderRadius: '12px',
                                border: `2px solid ${club.primary_color}`,
                                objectFit: 'cover',
                                background: 'rgb(var(--dk-7-10-15))',
                                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.5)',
                              }}
                            />
                            <div>
                              <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1.2 }}>
                                {club.name}
                              </h3>
                              <span className="text-meta">
                                {club.short_name} • Founded {club.founded_year}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Card Body */}
                        <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'space-between' }}>
                          <div>
                            <div style={{ fontStyle: 'italic', fontSize: '0.825rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                              &ldquo;{club.motto}&rdquo;
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '1.5rem' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                                <MapPin size={14} color={club.primary_color} style={{ flexShrink: 0 }} />
                                <span className="text-primary">{club.stadium_name}</span>
                              </div>
                              <div>
                                Web Portal: <code className="club-theme-root" style={{ ...clubInkVars(club.primary_color), color: 'var(--club-ink)' }}>/{club.slug}</code>
                              </div>
                            </div>
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                            <Link
                              href={isClubAdmin ? `/${club.slug}/admin` : `/${club.slug}/member`}
                              className="btn btn-primary touch-target"
                              style={{
                                width: '100%',
                                justifyContent: 'center',
                                minHeight: '44px',
                                fontWeight: 800,
                                fontSize: '0.9rem',
                              }}
                            >
                              {isClubAdmin ? <Settings size={16} /> : <CreditCard size={16} />}
                              <span>{isClubAdmin ? 'Club Admin' : 'My Member Pass'}</span>
                            </Link>

                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.5rem' }}>
                              <Link
                                href={`/${club.slug}`}
                                className="btn btn-secondary touch-target"
                                style={{ padding: '0.4rem 0.5rem', fontSize: '0.75rem', justifyContent: 'center', textAlign: 'center' }}
                                title="View the public club site"
                              >
                                <ExternalLink size={13} />
                                <span>Public</span>
                              </Link>
                              <Link
                                href={liveMatch ? matchPath(club.slug, liveMatch) : `/${club.slug}#fixtures`}
                                className="btn btn-secondary touch-target"
                                style={{ padding: '0.4rem 0.5rem', fontSize: '0.75rem', justifyContent: 'center', textAlign: 'center' }}
                                title="Live Match Centre"
                              >
                                <Radio size={13} color="var(--c-red)" />
                                <span>Match</span>
                              </Link>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
              )}

              {/* The one place to launch a club, after both club lists */}
              <div
                className="glass-panel"
                style={{
                  marginTop: '3rem',
                  border: '2px dashed var(--border-medium)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '1.75rem clamp(1.25rem, 4vw, 2.25rem)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '1.25rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                  <div style={{
                    width: '52px',
                    height: '52px',
                    flexShrink: 0,
                    borderRadius: '50%',
                    background: 'rgba(16, 185, 129, 0.1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--c-green)',
                  }}>
                    <PlusCircle size={26} />
                  </div>
                  <div>
                    <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                      Launch a new club
                    </h3>
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', maxWidth: '460px' }}>
                      Set up a club website with its own crest, kit colours, squad roster and match centre.
                    </p>
                  </div>
                </div>
                <Link href="/create-club" className="btn btn-primary touch-target" style={{ minHeight: '44px' }}>
                  <PlusCircle size={16} /> <span>Launch New Club</span>
                </Link>
              </div>
              </>
            ) : (
              /* Empty State When No Clubs Owned or Joined */
              <div
                className="glass-panel"
                style={{
                  padding: 'clamp(2rem, 5vw, 3.5rem)',
                  borderRadius: 'var(--radius-xl)',
                  textAlign: 'center',
                  maxWidth: '720px',
                  margin: '0 auto',
                  border: '1px solid var(--border-medium)',
                  background: 'var(--bg-surface-elevated)',
                }}
              >
                <div style={{
                  width: '72px',
                  height: '72px',
                  borderRadius: '24px',
                  background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.2), rgba(37, 99, 235, 0.2))',
                  border: '1px solid rgba(16, 185, 129, 0.4)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 1.5rem auto',
                  color: 'var(--c-green)',
                  boxShadow: '0 0 24px rgba(16, 185, 129, 0.25)',
                }}>
                  <Shield size={32} />
                </div>

                <h2 style={{ fontSize: '1.85rem', fontWeight: 900, marginBottom: '0.75rem', color: 'var(--text-primary)' }}>
                  No Football Clubs Registered Yet
                </h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', lineHeight: 1.6, maxWidth: '540px', margin: '0 auto 2rem auto' }}>
                  You haven&apos;t launched a club and aren&apos;t a member of one yet on this account. Launch your official club website in minutes with our 4-step wizard.
                </p>

                <div style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '1rem',
                  justifyContent: 'center',
                  alignItems: 'center',
                  marginBottom: '2.5rem',
                }}>
                  <Link href="/create-club" className="btn btn-primary btn-lg touch-target" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <PlusCircle size={20} />
                    <span>Launch Your First Club</span>
                  </Link>

                  <Link href="/clubs" className="btn btn-secondary btn-lg touch-target" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <Search size={20} />
                    <span>Search for Club to Join</span>
                  </Link>

                </div>

                {/* Highlight Features */}
                <div style={{
                  borderTop: '1px solid var(--border-subtle)',
                  paddingTop: '2rem',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                  gap: '1.25rem',
                  textAlign: 'left',
                }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.9rem', marginBottom: '0.25rem' }}>
                      <Shield size={16} aria-hidden="true" style={{ color: 'var(--club-ink)', flexShrink: 0 }} />
                      Set up in three steps
                    </div>
                    <div className="text-note">
                      Name and web address, colours and crest, then your home ground.
                    </div>
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.9rem', marginBottom: '0.25rem' }}>
                      <Activity size={16} aria-hidden="true" style={{ color: 'var(--club-ink)', flexShrink: 0 }} />
                      Match Centre
                    </div>
                    <div className="text-note">
                      Goals, cards and subs go live on your site as you tap them.
                    </div>
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.9rem', marginBottom: '0.25rem' }}>
                      <QrCode size={16} aria-hidden="true" style={{ color: 'var(--club-ink)', flexShrink: 0 }} />
                      Member passes
                    </div>
                    <div className="text-note">
                      Every member gets a pass with a QR code to check in at the gate.
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Two-step sign-in, password, email and deleting the account moved to Account settings */}
            <section style={{ marginTop: '3rem', paddingTop: '1.5rem', borderTop: '1px solid var(--border-subtle)', display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <h2 style={{ fontSize: '1rem', marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <UserCog size={16} aria-hidden="true" /> Account settings
                </h2>
                <p className="text-note">Your name and photo, email, password, two-step sign-in, club emails, and deleting your account.</p>
              </div>
              <Link href="/account" className="btn btn-secondary btn-sm">Open account settings</Link>
            </section>
          </>
        )}
      </main>

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        redirectTo="/my-clubs"
      />

      <Footer />
    </div>
  );
}
