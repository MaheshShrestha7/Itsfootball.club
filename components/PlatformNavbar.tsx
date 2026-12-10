'use client';

import React, { useEffect, useRef, useState } from 'react';
import { isListedClub } from '@/lib/public-tournaments';
import { useEscapeToClose } from '@/lib/use-escape-to-close';
import Link from 'next/link';
import { useClub } from '@/lib/club-context';
import { useAuth } from '@/lib/auth-context';
import AuthModal from '@/components/AuthModal';
import { createPortal } from 'react-dom';
import ThemeToggle from '@/components/ThemeToggle';
import { BrandWordmark } from '@/components/BrandLogo';
import { Shield, Trophy, PlusCircle, ChevronDown, User, UserCog, LogOut, Menu, X, HelpCircle, Gauge, BookOpen, MapPin, Scale, Tag, Goal } from 'lucide-react';
import { ToolsMenuDesktop, ToolsMenuMobile } from '@/components/ToolsMenu';

const navLink = { color: 'var(--text-secondary)', fontSize: '0.9rem', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '0.35rem' } as const;

const MORE_LINKS = [
  { href: '/guides', label: 'Guides', note: 'How-tos for club volunteers', Icon: BookOpen },
  { href: '/grounds', label: 'Grounds', note: 'Football grounds and how to get there', Icon: MapPin },
  { href: '/compare', label: 'Compare', note: 'itsfootball.club next to other apps', Icon: Scale },
  { href: '/pricing', label: 'Pricing', note: 'What clubs pay', Icon: Tag },
  { href: '/faq', label: 'FAQ', note: 'Common questions', Icon: HelpCircle },
];

/** More: the links that used to sit in the bar. Opens on hover or click; always in the page (hidden) so crawlers see the links */
function MoreMenu({ showPricing }: { showPricing: boolean }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEscapeToClose(open, setOpen);
  return (
    <div
      ref={wrap}
      className="tools-menu"
      style={{ position: 'relative', display: 'flex', alignItems: 'center' }}
      onMouseEnter={() => { if (window.matchMedia('(hover: hover)').matches) setOpen(true); }}
      onMouseLeave={() => setOpen(false)}
      onBlur={e => { if (!wrap.current?.contains(e.relatedTarget as Node | null)) setOpen(false); }}
    >
      <button type="button" className="more-menu-btn" aria-expanded={open} aria-controls="more-menu-panel"
        // With a mouse, hover already opened it, so a click keeps it open instead of closing it again
        onClick={() => setOpen(o => (window.matchMedia('(hover: hover)').matches ? true : !o))}>
        More
        <ChevronDown size={14} style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
      </button>
      <div id="more-menu-panel" className="tools-menu-panel more-menu-panel" hidden={!open}>
        {MORE_LINKS.filter(l => showPricing || l.href !== '/pricing').map(({ href, label, note, Icon }) => (
          <Link key={href} href={href} className="more-menu-link" onClick={() => setOpen(false)}>
            <Icon size={17} aria-hidden="true" />
            <span><b>{label}</b><small>{note}</small></span>
          </Link>
        ))}
      </div>
    </div>
  );
}

export default function PlatformNavbar() {
  const clubs = useClub().clubs.filter(isListedClub);
  const { user, isAuthenticated, isLoading, logout, isPlatformAdmin } = useAuth();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  useEscapeToClose(mobileDrawerOpen, setMobileDrawerOpen);
  const [isMounted, setIsMounted] = useState(false);

  React.useEffect(() => {
    setIsMounted(true);
  }, []);

  // The account menu under your name; a click outside it or Escape closes it
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  useEscapeToClose(accountOpen, setAccountOpen);
  useEffect(() => {
    if (!accountOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!accountRef.current?.contains(e.target as Node)) setAccountOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [accountOpen]);

  const avatar = (size: number) => user && (user.avatar_url ? (
    <img loading="eager" decoding="async" width={size} height={size} src={user.avatar_url} alt=""
      style={{ width: `${size}px`, height: `${size}px`, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
  ) : (
    <span aria-hidden="true" style={{ width: `${size}px`, height: `${size}px`, borderRadius: '50%', background: 'var(--club-primary)', color: 'var(--club-primary-contrast, #090D16)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: `${Math.round(size * 0.3)}px`, fontWeight: 800, flexShrink: 0 }}>
      {user.full_name.substring(0, 1).toUpperCase()}
    </span>
  ));


  return (
    <header style={{
      position: 'sticky',
      top: 0,
      zIndex: 50,
      background: 'rgba(var(--dk-7-10-15), 0.9)',
      backdropFilter: 'blur(16px)',
      WebkitBackdropFilter: 'blur(16px)',
      borderBottom: '1px solid var(--border-subtle)',
    }}>
      <div className="container" style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        height: '70px',
      }}>
        {/* Brand Logo */}
        <Link href="/" aria-label="itsfootball.club home" style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
          <BrandWordmark height={40} decorative />
        </Link>

        {/* Desktop: four links, the rest under More (owner 2026-12-10: the bar was too long and overlapped the logo) */}
        {/* nowrap: items briefly wrapped to two lines under the (slightly wider) fallback font, then
            snapped back when the webfont loaded - a visible layout shift on every platform page */}
        <nav className="desktop-platform-nav" style={{ alignItems: 'center', gap: '1.5rem', whiteSpace: 'nowrap', marginLeft: 'auto' }}>
          <Link href="/clubs" style={navLink}>
            <Trophy size={16} />
            Clubs
          </Link>
          <Link href="/scores" style={navLink}>
            <Goal size={16} />
            Scores
          </Link>
          <ToolsMenuDesktop />
          <MoreMenu showPricing={!isAuthenticated} />

          {/* Create Club CTA */}
          <Link href="/create-club" className="btn btn-primary btn-sm">
            <PlusCircle size={16} />
            <span>Launch Your Club</span>
          </Link>

          {/* Sign-in state is only known after the page loads: keep the slot one size so the bar doesn't jump */}
          {isLoading ? (
            <span className="platform-auth-slot" aria-hidden="true" />
          ) : isAuthenticated && user ? (
            /* Your name opens one menu: My Clubs, Control Room, Account settings, Sign out */
            <div ref={accountRef} style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => setAccountOpen(o => !o)}
                aria-expanded={accountOpen}
                aria-controls="platform-account-menu"
                aria-label={`${user.full_name}: account menu`}
                className="platform-auth-slot"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.35rem 0.65rem',
                  borderRadius: 'var(--radius-full)',
                  background: 'rgba(var(--tint-rgb), 0.05)',
                  border: `1px solid ${accountOpen ? 'rgba(16, 185, 129, 0.45)' : 'var(--border-subtle)'}`,
                  color: 'var(--text-primary)',
                  cursor: 'pointer',
                  font: 'inherit',
                }}
              >
                {avatar(24)}
                <span style={{ fontSize: '0.8rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.full_name.split(' ')[0]}</span>
                <ChevronDown size={14} aria-hidden="true" style={{ transform: accountOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s', flexShrink: 0 }} />
              </button>
              {accountOpen && (
                <div id="platform-account-menu" className="platform-account-panel"
                  onClick={e => { if ((e.target as HTMLElement).closest('a')) setAccountOpen(false); }}>
                  <div className="platform-account-who">
                    {avatar(32)}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.875rem', fontWeight: 700, color: 'var(--text-primary)', overflowWrap: 'anywhere' }}>{user.full_name}</div>
                      <div className="text-meta" style={{ overflowWrap: 'anywhere' }}>{user.email}</div>
                    </div>
                  </div>
                  <Link href="/my-clubs" className="platform-account-link"><Shield size={16} aria-hidden="true" /><span>My Clubs</span></Link>
                  {isPlatformAdmin && (
                    <Link href="/admin/platform" className="platform-account-link"><Gauge size={16} aria-hidden="true" /><span>Control Room</span></Link>
                  )}
                  <Link href="/account" className="platform-account-link"><UserCog size={16} aria-hidden="true" /><span>Account settings</span></Link>
                  <button type="button" className="platform-account-link is-signout" onClick={() => { setAccountOpen(false); logout(); }}>
                    <LogOut size={16} aria-hidden="true" /><span>Sign out</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="btn btn-secondary btn-sm row platform-auth-slot"
            >
              <User size={14} />
              <span>Sign In</span>
            </button>
          )}
        </nav>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginLeft: '0.75rem' }}>
        <ThemeToggle />
        {/* Mobile Menu Trigger Button */}
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          className="mobile-platform-trigger touch-target"
          style={{
            background: 'transparent',
            border: 'none',
            color: 'var(--text-primary)',
            cursor: 'pointer',
            padding: '0.5rem',
            borderRadius: '8px',
          }}
          aria-label="Open Navigation Menu"
        >
          <Menu size={24} />
        </button>
        </div>
      </div>

      {/* Mobile Slide-Over Drawer */}
      {isMounted && mobileDrawerOpen && createPortal(
        <div className="mobile-drawer-overlay" onClick={() => setMobileDrawerOpen(false)}>
          <div
            className="mobile-drawer-content"
            onClick={e => e.stopPropagation()}
            style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%' }}
          >
            <div>
              {/* Drawer Header */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '1.25rem', borderBottom: '1px solid var(--border-subtle)', marginBottom: '1.25rem' }}>
                <BrandWordmark height={34} />
                <button
                  onClick={() => setMobileDrawerOpen(false)}
                  style={{ background: 'rgba(var(--tint-rgb), 0.06)', border: 'none', color: 'var(--text-primary)', padding: '0.45rem', borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  aria-label="Close Menu"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Drawer Action CTA */}
              <Link
                href="/create-club"
                onClick={() => setMobileDrawerOpen(false)}
                className="btn btn-primary"
                style={{ width: '100%', justifyContent: 'center', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.75rem 1rem' }}
              >
                <PlusCircle size={18} />
                <span>Launch Your Club</span>
              </Link>

              {/* Navigation Links */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginBottom: '1.75rem' }}>
                {isAuthenticated && user && isPlatformAdmin && (
                  <Link
                    href="/admin/platform"
                    onClick={() => setMobileDrawerOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.75rem',
                      padding: '0.75rem 0.85rem',
                      borderRadius: '8px',
                      color: '#818CF8',
                      fontWeight: 700,
                      fontSize: '0.95rem',
                      background: 'rgba(99, 102, 241, 0.15)',
                      border: '1px solid rgba(99, 102, 241, 0.35)',
                    }}
                  >
                    <Gauge size={18} color="#818CF8" />
                    <span>Control Room (Owner)</span>
                  </Link>
                )}
                {isAuthenticated && user && (
                  <Link
                    href="/my-clubs"
                    onClick={() => setMobileDrawerOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.75rem',
                      padding: '0.75rem 0.85rem',
                      borderRadius: '8px',
                      color: 'var(--text-primary)',
                      fontWeight: 700,
                      fontSize: '0.95rem',
                      background: 'rgba(16, 185, 129, 0.15)',
                      border: '1px solid rgba(16, 185, 129, 0.3)',
                    }}
                  >
                    <Shield size={18} color="var(--c-green)" />
                    <span>My Clubs</span>
                  </Link>
                )}
                {isAuthenticated && user && (
                  <Link
                    href="/account"
                    onClick={() => setMobileDrawerOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.75rem',
                      padding: '0.75rem 0.85rem',
                      borderRadius: '8px',
                      color: 'var(--text-primary)',
                      fontWeight: 600,
                      fontSize: '0.95rem',
                      background: 'rgba(var(--tint-rgb), 0.03)',
                    }}
                  >
                    <UserCog size={18} color="var(--c-green)" />
                    <span>Account settings</span>
                  </Link>
                )}

                <Link
                  href="/clubs"
                  onClick={() => setMobileDrawerOpen(false)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    padding: '0.75rem 0.85rem',
                    borderRadius: '8px',
                    color: 'var(--text-primary)',
                    fontWeight: 600,
                    fontSize: '0.95rem',
                    background: 'rgba(var(--tint-rgb), 0.03)',
                  }}
                >
                  <Trophy size={18} color="var(--c-amber)" />
                  <span>Clubs Directory</span>
                </Link>
                <Link
                  href="/scores"
                  onClick={() => setMobileDrawerOpen(false)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    padding: '0.75rem 0.85rem',
                    borderRadius: '8px',
                    color: 'var(--text-primary)',
                    fontWeight: 600,
                    fontSize: '0.95rem',
                    background: 'rgba(var(--tint-rgb), 0.03)',
                  }}
                >
                  <Goal size={18} color="var(--c-green)" />
                  <span>Scores</span>
                </Link>
                <ToolsMenuMobile
                  onNavigate={() => setMobileDrawerOpen(false)}
                  rowStyle={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    padding: '0.75rem 0.85rem',
                    borderRadius: '8px',
                    color: 'var(--text-primary)',
                    fontWeight: 600,
                    fontSize: '0.95rem',
                    background: 'rgba(var(--tint-rgb), 0.03)',
                  }}
                />
                <Link
                  href="/guides"
                  onClick={() => setMobileDrawerOpen(false)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.75rem 0.85rem',
                    borderRadius: '8px',
                    color: 'var(--text-primary)',
                    fontWeight: 600,
                    fontSize: '0.95rem',
                    background: 'rgba(var(--tint-rgb), 0.03)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <BookOpen size={18} color="var(--c-purple)" />
                    <span>Guides Library</span>
                  </div>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '0.15rem 0.5rem', borderRadius: '9999px', background: 'rgba(168, 85, 247, 0.15)', color: 'var(--c-purple)' }}>
                    11 Guides
                  </span>
                </Link>
                <Link
                  href="/grounds"
                  onClick={() => setMobileDrawerOpen(false)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.75rem 0.85rem',
                    borderRadius: '8px',
                    color: 'var(--text-primary)',
                    fontWeight: 600,
                    fontSize: '0.95rem',
                    background: 'rgba(var(--tint-rgb), 0.03)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <MapPin size={18} color="var(--c-green)" />
                    <span>Grounds &amp; Rain Status</span>
                  </div>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '0.15rem 0.5rem', borderRadius: '9999px', background: 'rgba(16, 185, 129, 0.15)', color: 'var(--c-green)' }}>
                    Sydney
                  </span>
                </Link>
                <Link
                  href="/compare"
                  onClick={() => setMobileDrawerOpen(false)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.75rem 0.85rem',
                    borderRadius: '8px',
                    color: 'var(--text-primary)',
                    fontWeight: 600,
                    fontSize: '0.95rem',
                    background: 'rgba(var(--tint-rgb), 0.03)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <Scale size={18} color="var(--c-blue)" />
                    <span>Compare Alternatives</span>
                  </div>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '0.15rem 0.5rem', borderRadius: '9999px', background: 'rgba(59, 130, 246, 0.15)', color: 'var(--c-blue)' }}>
                    Australia
                  </span>
                </Link>
                {!isAuthenticated && (
                  <Link
                    href="/pricing"
                    onClick={() => setMobileDrawerOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.75rem',
                      padding: '0.75rem 0.85rem',
                      borderRadius: '8px',
                      color: 'var(--text-primary)',
                      fontWeight: 600,
                      fontSize: '0.95rem',
                      background: 'rgba(var(--tint-rgb), 0.03)',
                    }}
                  >
                    <Tag size={18} color="var(--c-blue)" />
                    <span>Pricing</span>
                  </Link>
                )}
                <Link
                  href="/faq"
                  onClick={() => setMobileDrawerOpen(false)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    padding: '0.75rem 0.85rem',
                    borderRadius: '8px',
                    color: 'var(--text-primary)',
                    fontWeight: 600,
                    fontSize: '0.95rem',
                    background: 'rgba(var(--tint-rgb), 0.03)',
                  }}
                >
                  <HelpCircle size={18} color="var(--c-blue)" />
                  <span>FAQ</span>
                </Link>
              </div>

              {/* League Featured Clubs */}
              <div style={{ marginBottom: '1.5rem' }}>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 800, letterSpacing: '0.06em', marginBottom: '0.6rem' }}>
                  Explore League Clubs
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  {clubs.map(c => (
                    <Link
                      key={c.id}
                      href={`/${c.slug}`}
                      onClick={() => setMobileDrawerOpen(false)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '0.6rem 0.75rem',
                        borderRadius: '8px',
                        background: 'rgba(var(--tint-rgb), 0.03)',
                        color: 'var(--text-primary)',
                        fontSize: '0.85rem',
                        fontWeight: 600,
                      }}
                    >
                      <div className="row">
                        <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: c.primary_color, flexShrink: 0 }} />
                        <span>{c.name}</span>
                      </div>
                      <span className="text-meta">{c.short_name}</span>
                    </Link>
                  ))}
                </div>
              </div>
            </div>

            {/* Bottom Auth Section */}
            <div style={{ paddingTop: '1rem', borderTop: '1px solid var(--border-subtle)' }}>
              {isAuthenticated && user ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div className="row">
                    {user.avatar_url ? (
                      <img loading="lazy" decoding="async" width={32} height={32} src={user.avatar_url} alt="" style={{ width: '32px', height: '32px', borderRadius: '50%', objectFit: 'cover' }} />
                    ) : (
                      <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'var(--club-primary)', color: 'var(--club-primary-contrast, #090D16)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>
                        {user.full_name.substring(0, 1)}
                      </div>
                    )}
                    <div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)' }}>{user.full_name}</div>
                      <div className="text-meta">{user.email}</div>
                    </div>
                  </div>
                  <button
                    onClick={() => { logout(); setMobileDrawerOpen(false); }}
                    style={{ background: 'transparent', border: '1px solid var(--border-subtle)', color: 'var(--c-red)', padding: '0.45rem 0.75rem', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Sign Out
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => { setMobileDrawerOpen(false); setAuthModalOpen(true); }}
                  className="btn btn-secondary"
                  style={{ width: '100%', justifyContent: 'center', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
                >
                  <User size={16} />
                  <span>Sign In</span>
                </button>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      <AuthModal isOpen={authModalOpen} onClose={() => setAuthModalOpen(false)} />

      <style jsx>{`
        .platform-account-panel {
          position: absolute;
          top: calc(100% + 0.6rem);
          right: 0;
          width: 260px;
          padding: 0.5rem;
          border-radius: 12px;
          border: 1px solid var(--border-medium);
          background: var(--bg-surface-elevated);
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
          display: flex;
          flex-direction: column;
          z-index: 100;
        }
        .platform-account-who {
          display: flex;
          align-items: center;
          gap: 0.65rem;
          padding: 0.5rem 0.6rem 0.65rem;
          border-bottom: 1px solid var(--border-subtle);
          margin-bottom: 0.35rem;
          min-width: 0;
        }
        .platform-account-panel :global(.platform-account-link) {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          width: 100%;
          min-height: 44px;
          padding: 0.6rem 0.85rem;
          border: 0;
          border-radius: 8px;
          background: none;
          color: var(--text-secondary);
          font: inherit;
          font-size: 0.9rem;
          font-weight: 600;
          text-align: left;
          cursor: pointer;
        }
        .platform-account-panel :global(.platform-account-link:hover) {
          color: var(--text-primary);
          background: rgba(var(--tint-rgb), 0.04);
        }
        .platform-account-panel :global(.platform-account-link.is-signout:hover) {
          color: var(--c-red);
        }
        .desktop-platform-nav {
          display: none;
        }
        .mobile-platform-trigger {
          display: flex;
        }
        /* With four links the bar fits from 1024px; below that the menu button takes over */
        @media (min-width: 1024px) {
          .desktop-platform-nav {
            display: flex !important;
          }
          .mobile-platform-trigger {
            display: none !important;
          }
        }
        /* Sign In and the name button share one width, so the bar doesn't move when sign-in finishes */
        .desktop-platform-nav :global(.platform-auth-slot) {
          width: 112px;
          justify-content: center;
          display: inline-flex;
          flex-shrink: 0;
        }
        @media (min-width: 1024px) and (max-width: 1239px) {
          .desktop-platform-nav {
            gap: 1.1rem !important;
          }
        }
      `}</style>
    </header>
  );
}


