'use client';

import React, { useMemo, useRef } from 'react';
import Link from 'next/link';
import { Calendar, ChevronLeft, ChevronRight, Image as ImageIcon } from 'lucide-react';
import LocalTime from '@/components/LocalTime';
import { DEFAULT_BANNER, DEFAULT_CREST } from '@/lib/crest';
import { eventPath, matchPath, newsPath, tournamentPath } from '@/lib/slugs';
import type { HomeResultRow, HomeUpcomingRow, LatestNewsRow, LatestPhotoRow } from '@/lib/supabase/club-lookup';

export interface ShelfClub {
  id: string;
  name: string;
  short_name?: string | null;
  slug: string;
  logo_url?: string | null;
  banner_url?: string | null;
}

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();

function ShelfArrows({ targetRef, label }: { targetRef: React.RefObject<HTMLDivElement | null>; label: string }) {
  const nudge = (dx: number) => targetRef.current?.scrollBy({ left: dx, behavior: 'smooth' });
  return (
    <div className="lp-shelf-arrows">
      <button type="button" className="lp-shelf-arrow" aria-label={`Scroll ${label} left`} onClick={() => nudge(-300)}>
        <ChevronLeft size={16} aria-hidden="true" />
      </button>
      <button type="button" className="lp-shelf-arrow" aria-label={`Scroll ${label} right`} onClick={() => nudge(300)}>
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * "Latest from our clubs." section: three horizontally scrollable shelves (Latest News & Match
 * Reports, Coming up club events, Matchday Gallery albums). Scores live on the scores board above it.
 */
export default function HomeLatestShelves({
  clubs,
  results,
  upcoming,
  latestNews,
  latestPhotos,
}: {
  clubs: ShelfClub[];
  results: HomeResultRow[];
  upcoming: HomeUpcomingRow[];
  latestNews: LatestNewsRow[];
  latestPhotos: LatestPhotoRow[];
}) {
  const fxRef = useRef<HTMLDivElement | null>(null);
  const newsRef = useRef<HTMLDivElement | null>(null);
  const galleryRef = useRef<HTMLDivElement | null>(null);

  const clubMap = useMemo(() => new Map(clubs.map(c => [c.id, c])), [clubs]);

  // Scores and fixtures moved to the scores board (components/HomeScores.tsx); events stay here
  // One card per club + title (soonest session), like the top ticker, so a weekly run shows once
  const eventCards = useMemo(() => {
    const seen = new Set<string>();
    return upcoming
      .flatMap(u => {
        const club = clubMap.get(u.club_id);
        if (!club || u.kind === 'match') return [];
        const key = `${u.club_id}|${u.title.trim().toLowerCase()}`;
        if (seen.has(key)) return [];
        seen.add(key);
        return [{ item: u, club }];
      })
      .slice(0, 10);
  }, [upcoming, clubMap]);

  const newsCards = useMemo(() => {
    const articles = latestNews.flatMap(n => {
      const club = clubMap.get(n.club_id);
      if (!club) return [];
      return [{
        id: n.id,
        at: n.published_at,
        href: newsPath(club.slug, n.slug),
        image: n.cover_image_url || club.banner_url || DEFAULT_BANNER,
        title: n.title,
        clubName: club.short_name || club.name,
        tag: 'Club News',
        game: null as HomeResultRow | null,
      }];
    });
    const reports = results
      .filter(g => g.status === 'completed' && !g.scores_hidden)
      .flatMap(g => {
        const club = clubMap.get(g.club_id);
        if (!club) return [];
        return [{
          id: `report-${g.id}`,
          at: g.match_date,
          href: matchPath(club.slug, g),
          // No club photo: the card draws a crests + score cover instead of the empty stock pitch
          image: club.banner_url || null,
          title: `${g.home_team_name} ${g.home_score}–${g.away_score} ${g.away_team_name} — Match Report`,
          clubName: club.short_name || club.name,
          tag: 'Match Report',
          game: g,
        }];
      })
      .slice(0, 3);
    return [...articles, ...reports]
      .sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0))
      .slice(0, 8);
  }, [latestNews, results, clubMap]);

  // Group recent photos into distinct albums across clubs so the gallery shelf scrolls through multiple albums
  const galleryAlbums = useMemo(() => {
    const groups = new Map<string, { key: string; club: ShelfClub; cover: string; title: string; at: string; count: number }>();
    for (const ph of latestPhotos) {
      const club = clubMap.get(ph.club_id);
      if (!club) continue;
      const key = `${ph.club_id}|${ph.album_name || ph.title || ph.id}`;
      const existing = groups.get(key);
      if (existing) {
        existing.count++;
      } else {
        groups.set(key, {
          key,
          club,
          cover: ph.thumbnail_url || ph.media_url,
          title: ph.album_name || ph.title || 'Matchday photos',
          at: ph.created_at,
          count: 1,
        });
      }
      if (groups.size >= 8) break;
    }
    return Array.from(groups.values());
  }, [latestPhotos, clubMap]);

  if (eventCards.length === 0 && newsCards.length === 0 && galleryAlbums.length === 0) return null;

  return (
    <div className="lp-shelves">
      {/* 1. LATEST NEWS & MATCH REPORTS SHELF (first: the words Google reads) */}
      {newsCards.length > 0 && (
        <div className="lp-shelf-block">
          <div className="lp-shelf-head">
            <h3 className="lp-shelf-kicker">Latest News &amp; Match Reports</h3>
            <ShelfArrows targetRef={newsRef} label="news" />
          </div>
          <div ref={newsRef} className="lp-shelf">
            {newsCards.map(n => (
              <Link key={n.id} href={n.href} className="lp-shelf-card lp-news-card">
                <div className="lp-news-cover">
                  {n.image ? (
                    <img src={n.image} alt="" loading="lazy" decoding="async" />
                  ) : n.game && (
                    <div className="lp-news-score" aria-hidden="true">
                      <span className="lp-fx-crest">
                        {n.game.home_team_logo ? <img src={n.game.home_team_logo} alt="" width={44} height={44} loading="lazy" decoding="async" /> : <i>{initials(n.game.home_team_name)}</i>}
                      </span>
                      <b>{n.game.home_score}<span>–</span>{n.game.away_score}</b>
                      <span className="lp-fx-crest">
                        {n.game.away_team_logo ? <img src={n.game.away_team_logo} alt="" width={44} height={44} loading="lazy" decoding="async" /> : <i>{initials(n.game.away_team_name)}</i>}
                      </span>
                    </div>
                  )}
                  <span className="lp-news-tag">{n.tag}</span>
                </div>
                <div className="lp-news-body">
                  <b className="lp-news-title">{n.title}</b>
                  <small className="lp-news-meta">
                    {n.clubName} · <LocalTime value={n.at} options={{ day: 'numeric', month: 'short' }} />
                  </small>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* 2. COMING UP: public club events and tournaments */}
      {eventCards.length > 0 && (
        <div className="lp-shelf-block">
          <div className="lp-shelf-head">
            <h3 className="lp-shelf-kicker">Coming up</h3>
            <ShelfArrows targetRef={fxRef} label="events" />
          </div>
          <div ref={fxRef} className="lp-shelf">
            {eventCards.map(({ item, club }) => {
              const cup = item.kind === 'cup';
              return (
                <Link key={`u-${item.id}`} href={cup ? tournamentPath(club.slug, item) : eventPath(club.slug, item)} className="lp-shelf-card lp-news-card is-upcoming">
                  {/* Owner 2026-12-09: every card has a picture: the flyer or cup banner, else the club's crest */}
                  <div className={`lp-news-cover${item.image ? '' : ' is-crest'}`}>
                    {item.image
                      ? <img src={item.image} alt="" loading="lazy" decoding="async" />
                      : <span className="lp-fx-crest"><img src={club.logo_url || DEFAULT_CREST} alt="" width={56} height={56} loading="lazy" decoding="async" /></span>}
                    <span className="lp-news-tag">{cup ? 'Tournament' : 'Event'}</span>
                  </div>
                  <div className="lp-news-body">
                    <b className="lp-news-title">{item.title}</b>
                    <small className="lp-news-meta lp-up-meta">
                      <Calendar size={12} aria-hidden="true" />
                      <span>
                        {club.short_name || club.name} · <LocalTime value={item.at} options={{ weekday: 'short', day: 'numeric', month: 'short' }} />
                        {!cup && <>, <LocalTime value={item.at} format="time" options={{ hour: 'numeric', minute: '2-digit' }} /></>}
                        {item.location ? ` · ${item.location}` : ''}
                      </span>
                    </small>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. MATCHDAY GALLERY SHELF */}
      {galleryAlbums.length > 0 && (
        <div className="lp-shelf-block">
          <div className="lp-shelf-head">
            <h3 className="lp-shelf-kicker">Matchday Gallery</h3>
            <ShelfArrows targetRef={galleryRef} label="gallery" />
          </div>
          <div ref={galleryRef} className="lp-shelf">
            {galleryAlbums.map(al => (
              <Link key={al.key} href={`/${al.club.slug}/gallery`} className="lp-shelf-card lp-gal-card">
                <img src={al.cover} alt="" className="lp-gal-bg" loading="lazy" decoding="async" />
                <div className="lp-gal-scrim" aria-hidden="true" />
                <span className="lp-gal-count">
                  <ImageIcon size={11} aria-hidden="true" />
                  {al.count} {al.count === 1 ? 'photo' : 'photos'}
                </span>
                <div className="lp-gal-cap">
                  <img src={al.club.logo_url || DEFAULT_CREST} alt="" width={24} height={24} className="lp-gal-crest" loading="lazy" decoding="async" />
                  <div className="lp-gal-info">
                    <b>{al.title}</b>
                    <small>{al.club.short_name || al.club.name} · <LocalTime value={al.at} options={{ day: 'numeric', month: 'short' }} /></small>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
