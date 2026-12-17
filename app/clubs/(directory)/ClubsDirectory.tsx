'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Info, MapPin, PlusCircle, Search } from 'lucide-react';
import PlatformNavbar from '@/components/PlatformNavbar';
import Footer from '@/components/Footer';
import { useClub } from '@/lib/club-context';
import { DEFAULT_CREST } from '@/lib/crest';
import { isListedClub, isUnclaimedClub } from '@/lib/public-tournaments';
import type { Club } from '@/lib/supabase/types';
import type { NearYouArea } from '@/lib/local-clubs';
import './clubs.css';

type FilterMode = 'all' | 'live' | 'az';

/** initialClubs: the server's list, so the HTML (what search engines read) has every club before the browser loads its own */
export default function ClubsDirectory({ initialClubs, areas }: { initialClubs: Club[]; areas: NearYouArea[] }) {
  const { clubs: liveClubs, matches } = useClub();
  const allClubs = liveClubs.length ? liveClubs : initialClubs;
  const clubs = useMemo(() => allClubs.filter(isListedClub), [allClubs]);
  const [searchTerm, setSearchTerm] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');

  // /clubs?q=... is the search URL advertised to search engines (WebSite SearchAction on the homepage)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('q');
    if (q) setSearchTerm(q);
  }, []);

  const liveClubIds = useMemo(
    () => new Set(matches.filter(m => m.status === 'live' || m.status === 'halftime').map(m => m.club_id)),
    [matches]
  );

  const liveCount = useMemo(
    () => clubs.filter(c => liveClubIds.has(c.id)).length,
    [clubs, liveClubIds]
  );

  const filteredClubs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    let list = clubs.filter(c =>
      !q ||
      c.name.toLowerCase().includes(q) ||
      (c.short_name || '').toLowerCase().includes(q) ||
      (c.stadium_name || '').toLowerCase().includes(q)
    );
    if (filter === 'live') {
      list = list.filter(c => liveClubIds.has(c.id));
    } else if (filter === 'az') {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    } else {
      // Default: clubs currently playing a live match surface first
      list = [...list].sort((a, b) => Number(liveClubIds.has(b.id)) - Number(liveClubIds.has(a.id)));
    }
    return list;
  }, [clubs, searchTerm, filter, liveClubIds]);

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <PlatformNavbar />

      {/* minHeight keeps the footer below the fold while the club list loads in the browser */}
      <main className="container cd-main">
        {/* Header */}
        <header className="cd-head">
          <div>
            <div className="cd-eyebrow">Club Directory</div>
            <h1 className="cd-title">Football Clubs</h1>
            <p className="cd-sub">
              Explore club websites, live match centres, and digital member passes across itsfootball.club.
            </p>
          </div>

          <div className="cd-controls">
            <div className="cd-search-wrap">
              <Search size={16} aria-hidden="true" className="cd-search-icon" />
              <input
                aria-label="Search clubs"
                type="search"
                placeholder="Search by club or home ground..."
                className="form-input touch-target cd-search"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
              />
            </div>

            <Link href="/create-club" className="btn btn-primary touch-target" style={{ minHeight: '44px' }}>
              <PlusCircle size={16} aria-hidden="true" />
              <span>Create Club</span>
            </Link>
          </div>
        </header>

        {/* SG-2: area pages, linked where people look for a club */}
        {areas.length > 0 && (
          <nav className="cd-areas" aria-label="Football clubs by area">
            <span>By area</span>
            {areas.filter(a => a.clubsPath).map(a => (
              <Link key={a.key} href={a.clubsPath!} className="cd-pill">{a.place}</Link>
            ))}
          </nav>
        )}

        {/* Filter Bar */}
        <div className="cd-bar">
          <div className="cd-pills" role="tablist" aria-label="Filter clubs">
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'all'}
              className={`cd-pill${filter === 'all' ? ' is-active' : ''}`}
              onClick={() => setFilter('all')}
            >
              All clubs ({clubs.length})
            </button>
            {liveCount > 0 && (
              <button
                type="button"
                role="tab"
                aria-selected={filter === 'live'}
                className={`cd-pill${filter === 'live' ? ' is-active' : ''}`}
                onClick={() => setFilter('live')}
              >
                <span className="pulse-dot" style={{ width: 6, height: 6, background: filter === 'live' ? 'currentColor' : 'var(--c-red)' }} />
                Live now ({liveCount})
              </button>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'az'}
              className={`cd-pill${filter === 'az' ? ' is-active' : ''}`}
              onClick={() => setFilter('az')}
            >
              A–Z
            </button>
          </div>
          <span className="cd-count">
            Showing {filteredClubs.length} {filteredClubs.length === 1 ? 'club' : 'clubs'}
          </span>
        </div>

        {/* UEFA Crest Grid */}
        {filteredClubs.length > 0 ? (
          <div className="cd-grid">
            {filteredClubs.map(club => {
              const isLive = liveClubIds.has(club.id);
              const subtitle = club.stadium_name || club.short_name;
              return (
                <Link
                  key={club.id}
                  href={`/${club.slug}`}
                  className="cd-tile"
                  style={{ '--c-brand': club.primary_color || '#10B981' } as React.CSSProperties}
                >
                  {isLive && (
                    <span className="cd-live">
                      <span className="cd-live-dot" aria-hidden="true" />
                      LIVE
                    </span>
                  )}

                  <span className="cd-crest">
                    <img
                      loading="lazy"
                      decoding="async"
                      width={60}
                      height={60}
                      src={club.logo_url || DEFAULT_CREST}
                      alt={`${club.name} crest`}
                      onError={e => {
                        const img = e.currentTarget;
                        if (img.src !== DEFAULT_CREST) img.src = DEFAULT_CREST;
                      }}
                    />
                  </span>

                  <div className="cd-info">
                    <h2 className="cd-name">{club.name}</h2>
                    {subtitle && (
                      <span className="cd-ground">
                        {club.stadium_name && <MapPin size={12} aria-hidden="true" style={{ flexShrink: 0 }} />}
                        <span>{subtitle}</span>
                      </span>
                    )}
                    {isUnclaimedClub(club) && (
                      <span className="uc-chip"><Info size={12} aria-hidden="true" />Unclaimed</span>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="cd-empty">
            <p style={{ margin: 0, fontSize: '0.92rem' }}>
              {searchTerm.trim()
                ? `No clubs found matching "${searchTerm.trim()}".`
                : filter === 'live'
                  ? 'No clubs have a live match right now.'
                  : 'No clubs listed yet.'}
            </p>
            {(searchTerm.trim() || filter !== 'all') && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => { setSearchTerm(''); setFilter('all'); }}
              >
                Show all clubs
              </button>
            )}
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
