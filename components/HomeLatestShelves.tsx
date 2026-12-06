'use client';

import React, { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Calendar, ChevronLeft, ChevronRight, Image as ImageIcon } from 'lucide-react';
import LocalTime from '@/components/LocalTime';
import { DEFAULT_BANNER, DEFAULT_CREST } from '@/lib/crest';
import { eventPath, matchPath, newsPath } from '@/lib/slugs';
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
 * Redesigned "Latest from our clubs." section: three horizontally scrollable editorial shelves
 * (Fixtures & Results with filter pill, Latest News & Match Reports, and Matchday Gallery albums).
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
  const [fxFilter, setFxFilter] = useState<'all' | 'results' | 'upcoming'>('all');
  const fxRef = useRef<HTMLDivElement | null>(null);
  const newsRef = useRef<HTMLDivElement | null>(null);
  const galleryRef = useRef<HTMLDivElement | null>(null);

  const clubMap = useMemo(() => new Map(clubs.map(c => [c.id, c])), [clubs]);

  const resultCards = useMemo(() => {
    return results
      .flatMap(game => {
        const club = clubMap.get(game.club_id);
        return club ? [{ kind: 'result' as const, game, club }] : [];
      })
      .slice(0, 10);
  }, [results, clubMap]);

  const upcomingCards = useMemo(() => {
    return upcoming
      .flatMap(u => {
        const club = clubMap.get(u.club_id);
        return club ? [{ kind: 'upcoming' as const, item: u, club }] : [];
      })
      .slice(0, 10);
  }, [upcoming, clubMap]);

  const fixtureCards = useMemo(() => {
    if (fxFilter === 'results') return resultCards;
    if (fxFilter === 'upcoming') return upcomingCards;
    // "All": live games first, then upcoming soonest, then recent completed results
    const live = resultCards.filter(r => r.game.status === 'live' || r.game.status === 'halftime');
    const done = resultCards.filter(r => r.game.status === 'completed');
    return [...live, ...done.slice(0, 6), ...upcomingCards.slice(0, 6)];
  }, [fxFilter, resultCards, upcomingCards]);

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

  const hasFixtures = resultCards.length > 0 || upcomingCards.length > 0;
  if (!hasFixtures && newsCards.length === 0 && galleryAlbums.length === 0) return null;

  return (
    <div className="lp-shelves">
      {/* 1. FIXTURES & RESULTS SHELF */}
      {hasFixtures && (
        <div className="lp-shelf-block">
          <div className="lp-shelf-head">
            <div className="lp-shelf-title-row">
              <h3 className="lp-shelf-kicker">Fixtures &amp; Results</h3>
              {resultCards.length > 0 && upcomingCards.length > 0 && (
                <div className="lp-fx-pills" role="tablist" aria-label="Filter fixtures and results">
                  {(['all', 'results', 'upcoming'] as const).map(mode => (
                    <button
                      key={mode}
                      type="button"
                      role="tab"
                      aria-selected={fxFilter === mode}
                      className={`lp-fx-pill${fxFilter === mode ? ' is-active' : ''}`}
                      onClick={() => setFxFilter(mode)}
                    >
                      {mode === 'all' ? 'All' : mode === 'results' ? 'Results' : 'Upcoming'}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <ShelfArrows targetRef={fxRef} label="fixtures and results" />
          </div>

          <div ref={fxRef} className="lp-shelf">
            {fixtureCards.map(entry => {
              if (entry.kind === 'result') {
                const { game, club } = entry;
                const live = game.status === 'live' || game.status === 'halftime';
                const hidden = game.scores_hidden;
                const homeWon = game.home_score > game.away_score;
                const awayWon = game.away_score > game.home_score;
                const renderSide = (name: string, logo: string | null, score: number, dim: boolean) => (
                  <div className={`lp-fx-team${dim ? ' is-dim' : ''}`}>
                    <span className="lp-fx-crest">
                      {logo ? <img src={logo} alt="" width={22} height={22} loading="lazy" decoding="async" /> : <i>{initials(name)}</i>}
                    </span>
                    <span className="lp-fx-name">{name}</span>
                    {!hidden && <b className="lp-fx-score">{score}</b>}
                  </div>
                );
                return (
                  <Link key={`r-${game.id}`} href={matchPath(club.slug, game)} className="lp-shelf-card lp-fx-card">
                    <div className="lp-fx-top">
                      <span className="lp-fx-club">{game.team_name || club.short_name || club.name}</span>
                      {live ? (
                        <span className="lp-fx-live">
                          <span className="lp-fx-live-dot" aria-hidden="true" />
                          {game.status === 'halftime' ? 'HT' : `Live ${game.current_minute ?? ''}'`}
                        </span>
                      ) : (
                        <span className="lp-fx-when"><LocalTime value={game.match_date} options={{ day: 'numeric', month: 'short' }} /></span>
                      )}
                    </div>
                    <div className="lp-fx-teams">
                      {renderSide(game.home_team_name, game.home_team_logo, game.home_score, !hidden && !live && awayWon)}
                      {renderSide(game.away_team_name, game.away_team_logo, game.away_score, !hidden && !live && homeWon)}
                    </div>
                    {hidden && <span className="lp-fx-hidden">Scores hidden</span>}
                  </Link>
                );
              }

              const { item, club } = entry;
              const href = item.kind === 'match' ? matchPath(club.slug, item) : eventPath(club.slug, item);
              const where = item.kind === 'match' ? item.venue : item.location;
              return (
                <Link key={`u-${item.kind}-${item.id}`} href={href} className="lp-shelf-card lp-fx-card is-upcoming">
                  <div className="lp-fx-top">
                    <span className="lp-fx-club">{club.short_name || club.name}</span>
                    <span className="lp-fx-when is-up">
                      <LocalTime value={item.at} options={{ weekday: 'short', day: 'numeric', month: 'short' }} />
                    </span>
                  </div>
                  <div className="lp-up-title">
                    {item.kind === 'match' ? `${item.home_team_name} v ${item.away_team_name}` : item.title}
                  </div>
                  <div className="lp-up-meta">
                    <Calendar size={12} aria-hidden="true" />
                    <span>
                      <LocalTime value={item.at} format="time" options={{ hour: 'numeric', minute: '2-digit' }} />
                      {where ? ` · ${where}` : ''}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. LATEST NEWS & MATCH REPORTS SHELF */}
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
