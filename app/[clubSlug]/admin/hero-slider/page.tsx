'use client';

import React, { useState, useEffect, use, useMemo } from 'react';
import Link from 'next/link';
import { useClub } from '@/lib/club-context';
import { tournamentPath } from '@/lib/slugs';
import { HeroSliderPinnedItem, HeroPinType, ClubEvent, Match, NewsArticle, Tournament } from '@/lib/supabase/types';
import { getDefaultHeroPinnedItems } from '@/lib/hero-slider-utils';
import {
  Calendar,
  Radio,
  FileText,
  Image as ImageIcon,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Eye,
  CheckCircle2,
  Save,
  RotateCcw,
  Sliders,
  ExternalLink,
  Info,
  Clock,
  MapPin,
  Trophy,
  Tag,
  Link2,
  Check,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { getLiveMinuteLabel } from '@/lib/match-clock';
import { DATE_LOCALE } from '@/lib/dates';
import { groupRepeats, isPastEvent } from '@/lib/club-lists';

export default function AdminHeroSliderPage({
  params,
}: {
  params: Promise<{ clubSlug: string }>;
}) {
  const resolvedParams = use(params);
  const {
    clubs,
    selectClubBySlug,
    updateClubBranding,
    events,
    matches,
    news,
    tournaments,
    isHydrated
  } = useClub();

  const club = selectClubBySlug(resolvedParams.clubSlug) || clubs[0];

  const clubEvents = useMemo(() => events.filter(e => e.club_id === club?.id), [events, club?.id]);
  // Weekly sessions made with Repeat show once, as their next session (or the last one once all have passed)
  const eventRuns = useMemo(() => groupRepeats(clubEvents).map(({ sessions }) => {
    const sorted = [...sessions].sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));
    return { evt: sorted.find(e => !isPastEvent(e)) || sorted[sorted.length - 1], sessions: sorted };
  }), [clubEvents]);
  const clubMatches = useMemo(() => matches.filter(m => m.club_id === club?.id), [matches, club?.id]);
  const clubNews = useMemo(() => news.filter(n => n.club_id === club?.id), [news, club?.id]);
  const clubTournaments = useMemo(() => tournaments.filter(t => t.club_id === club?.id), [tournaments, club?.id]);

  // Local state for pinned items
  const [pinnedItems, setPinnedItems] = useState<HeroSliderPinnedItem[]>([]);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [pickerTab, setPickerTab] = useState<HeroPinType>('event');

  // Preview active index
  const [previewIndex, setPreviewIndex] = useState(0);

  // Custom Image Banner Form
  const [customImageForm, setCustomImageForm] = useState({
    image_url: '',
    // Empty, with examples as placeholders: whatever goes live is what the club wrote
    title: '',
    subtitle: '',
    badge: '',
    cta_label: '',
    cta_link: '',
  });

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Central persistence handler that updates state AND publishes to club context immediately
  const persistPinnedItems = (next: HeroSliderPinnedItem[], msg?: string) => {
    setPinnedItems(next);
    setHasUnsavedChanges(false);
    updateClubBranding(club.id, { hero_pinned_items: next });
    setSavedSuccess(true);
    if (msg) {
      setToastMessage(msg);
      setTimeout(() => setToastMessage(null), 3500);
    }
    setTimeout(() => setSavedSuccess(false), 4000);
  };

  // Sync pinnedItems from club once hydrated or loaded
  useEffect(() => {
    if (club && isHydrated && !hasUnsavedChanges) {
      if (club.hero_pinned_items && club.hero_pinned_items.length > 0) {
        setPinnedItems(club.hero_pinned_items);
      } else {
        const defaults = getDefaultHeroPinnedItems(club, matches, news, events);
        setPinnedItems(defaults);
      }
    }
  }, [club?.id, club?.hero_pinned_items, isHydrated, matches, news, events]);

  if (!club) return null;

  // Move up
  const handleMoveUp = (index: number) => {
    if (index === 0) return;
    const next = [...pinnedItems];
    const temp = next[index - 1];
    next[index - 1] = next[index];
    next[index] = temp;
    next.forEach((item, idx) => (item.order = idx + 1));
    persistPinnedItems(next, `Moved "${next[index - 1].title || 'Slide'}" up`);
  };

  // Move down
  const handleMoveDown = (index: number) => {
    if (index === pinnedItems.length - 1) return;
    const next = [...pinnedItems];
    const temp = next[index + 1];
    next[index + 1] = next[index];
    next[index] = temp;
    next.forEach((item, idx) => (item.order = idx + 1));
    persistPinnedItems(next, `Moved "${next[index + 1].title || 'Slide'}" down`);
  };

  // Toggle active
  const handleToggleActive = (index: number) => {
    const next = [...pinnedItems];
    next[index].is_active = !next[index].is_active;
    const status = next[index].is_active ? 'Activated' : 'Disabled';
    persistPinnedItems(next, `${status} slide "${next[index].title || 'Slide'}"`);
  };

  // Remove pin
  const handleRemove = (id: string) => {
    const target = pinnedItems.find(p => p.id === id);
    const next = pinnedItems.filter(p => p.id !== id);
    next.forEach((item, idx) => (item.order = idx + 1));
    if (previewIndex >= next.length) {
      setPreviewIndex(Math.max(0, next.length - 1));
    }
    persistPinnedItems(next, `Unpinned "${target?.title || 'Slide'}" from Hero Slider`);
  };

  // Pin an event
  const handlePinEvent = (evt: ClubEvent) => {
    if (pinnedItems.some(p => p.type === 'event' && p.target_id === evt.id)) {
      handleRemove(pinnedItems.find(p => p.type === 'event' && p.target_id === evt.id)!.id);
      return;
    }
    const newPin: HeroSliderPinnedItem = {
      id: `pin-event-${evt.id}-${Date.now()}`,
      type: 'event',
      target_id: evt.id,
      title: evt.title,
      subtitle: evt.description,
      badge: `PINNED EVENT • ${evt.category.toUpperCase()}`,
      image_url: '',
      cta_label: 'Event Details',
      cta_link: `/${club.slug}/events/${evt.id}`,
      is_active: true,
      order: pinnedItems.length + 1,
    };
    persistPinnedItems([...pinnedItems, newPin], `Pinned "${evt.title}" to the home page`);
  };

  // Pin a fixture/match
  const handlePinFixture = (m: Match) => {
    if (pinnedItems.some(p => p.type === 'fixture' && p.target_id === m.id)) {
      handleRemove(pinnedItems.find(p => p.type === 'fixture' && p.target_id === m.id)!.id);
      return;
    }
    const isLive = m.status === 'live';
    const newPin: HeroSliderPinnedItem = {
      id: `pin-fixture-${m.id}-${Date.now()}`,
      type: 'fixture',
      target_id: m.id,
      title: `${m.home_team_name} vs ${m.away_team_name}`,
      subtitle: `${m.competition} • ${m.venue}`,
      badge: isLive ? `MATCHDAY LIVE • ${getLiveMinuteLabel(m)}'` : `FIXTURE • ${m.competition.toUpperCase()}`,
      image_url: '',
      cta_label: isLive ? 'Enter Match Centre Live' : 'Match Preview & Lineups',
      cta_link: `/${club.slug}/match/${m.id}`,
      is_active: true,
      order: pinnedItems.length + 1,
    };
    persistPinnedItems([...pinnedItems, newPin], `Pinned ${m.home_team_name} vs ${m.away_team_name} to the home page`);
  };

  // Pin a news article
  const handlePinNews = (article: NewsArticle) => {
    if (pinnedItems.some(p => p.type === 'news' && p.target_id === article.id)) {
      handleRemove(pinnedItems.find(p => p.type === 'news' && p.target_id === article.id)!.id);
      return;
    }
    const newPin: HeroSliderPinnedItem = {
      id: `pin-news-${article.id}-${Date.now()}`,
      type: 'news',
      target_id: article.id,
      title: article.title,
      subtitle: article.summary,
      badge: article.tags[0] ? `LATEST NEWS • ${article.tags[0]}` : 'LATEST NEWS',
      image_url: article.cover_image_url || '',
      cta_label: 'Read Full Story',
      cta_link: `/${club.slug}#news`,
      is_active: true,
      order: pinnedItems.length + 1,
    };
    persistPinnedItems([...pinnedItems, newPin], `Pinned "${article.title}" to the home page`);
  };

  // Pin a tournament
  const handlePinTournament = (t: Tournament) => {
    const existing = pinnedItems.find(p => p.type === 'tournament' && p.target_id === t.id);
    if (existing) {
      handleRemove(existing.id);
      return;
    }
    const newPin: HeroSliderPinnedItem = {
      id: `pin-tournament-${t.id}-${Date.now()}`,
      type: 'tournament',
      target_id: t.id,
      title: t.name,
      subtitle: [t.venue || club.stadium_name, t.season ? `Season ${t.season}` : ''].filter(Boolean).join(' · '),
      badge: `TOURNAMENT${t.season ? ` • ${t.season}` : ''}`,
      image_url: t.banner_url || '',
      cta_label: 'Open tournament hub',
      cta_link: tournamentPath(club.slug, t),
      is_active: true,
      order: 1,
    };
    const next = [newPin, ...pinnedItems];
    next.forEach((item, idx) => (item.order = idx + 1));
    persistPinnedItems(next, `Pinned "${t.name}" to the club home slider`);
  };

  // Add custom image banner
  const handleAddCustomImage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customImageForm.image_url || !customImageForm.title) return;
    const newPin: HeroSliderPinnedItem = {
      id: `pin-image-${Date.now()}`,
      type: 'image',
      image_url: customImageForm.image_url,
      title: customImageForm.title,
      subtitle: customImageForm.subtitle,
      badge: customImageForm.badge || '',
      cta_label: customImageForm.cta_label || 'Find out more',
      cta_link: customImageForm.cta_link || `/${club.slug}`,
      is_active: true,
      order: pinnedItems.length + 1,
    };
    persistPinnedItems([...pinnedItems, newPin], `Added the banner "${newPin.title}"`);
  };

  // Save changes to ClubContext explicitly
  const handleSave = () => {
    persistPinnedItems(pinnedItems, 'Saved. The home page shows these slides now.');
  };

  // Active items for live preview
  const activePinned = pinnedItems.filter(p => p.is_active);
  const currentPreview = activePinned[previewIndex] || activePinned[0];

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto', paddingBottom: '4rem' }}>
      <div className="admin-head">
        <div>
          <h1>Hero slider</h1>
          <p>The events, fixtures, news and banners that rotate at the top of your home page. {activePinned.length} of {pinnedItems.length} pinned slides are showing.</p>
        </div>

        <div className="admin-head-actions">
          <Link
            href={`/${club.slug}`}
            target="_blank"
            className="btn btn-secondary"
          >
            <Eye size={16} aria-hidden="true" />
            <span>View the home page</span>
            <ExternalLink size={14} aria-hidden="true" />
          </Link>

          <button
            type="button"
            onClick={handleSave}
            className={`btn ${hasUnsavedChanges ? 'btn-primary' : 'btn-secondary'}`}
          >
            {savedSuccess ? <CheckCircle2 size={16} aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}
            <span>{savedSuccess ? 'Saved' : hasUnsavedChanges ? 'Save slides' : 'All saved'}</span>
          </button>
        </div>
      </div>

      {/* Floating Live Toast Notification */}
      {toastMessage && (
        <div role="status" className="admin-save-toast">
          <CheckCircle2 size={18} aria-hidden="true" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Live Interactive Hero Slider Preview */}
      <div style={{
        background: 'var(--bg-surface-elevated)',
        border: '1px solid var(--border-medium)',
        borderRadius: 'var(--radius-xl)',
        padding: '1.5rem',
        marginBottom: '2.5rem',
        boxShadow: 'var(--shadow-pop)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
          <div className="row">
            <Sliders size={18} aria-hidden="true" />
            <h2 style={{ fontSize: 'var(--text-md)', fontWeight: 600, color: 'var(--text-primary)' }}>
              Preview
            </h2>
            <span className="admin-pill">
              Slide {activePinned.length > 0 ? previewIndex + 1 : 0} of {activePinned.length}
            </span>
          </div>

          <div className="row">
            <button data-view-ok
              onClick={() => setPreviewIndex(prev => (prev > 0 ? prev - 1 : Math.max(0, activePinned.length - 1)))}
              className="btn btn-secondary btn-sm"
              disabled={activePinned.length <= 1}
              aria-label="Previous slide"
              style={{ width: '32px', height: '32px', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <ChevronLeft size={16} />
            </button>
            <button data-view-ok
              onClick={() => setPreviewIndex(prev => (prev + 1) % Math.max(1, activePinned.length))}
              className="btn btn-secondary btn-sm"
              disabled={activePinned.length <= 1}
              aria-label="Next slide"
              style={{ width: '32px', height: '32px', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        {/* Simulator Screen */}
        <div style={{
          position: 'relative',
          borderRadius: 'var(--radius-lg)',
          overflow: 'hidden',
          minHeight: '260px',
          background: 'rgb(var(--dk-10-14-23))',
          border: '1px solid color-mix(in oklab, var(--color-ink) 10%, transparent)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-end',
          padding: '2rem'
        }}>
          {currentPreview ? (
            <>
              {/* Background Image with Dark Gradient Overlay */}
              <div style={{
                position: 'absolute',
                inset: 0,
                backgroundImage: `url(${currentPreview.image_url || club.banner_url})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                opacity: 0.35,
                filter: 'brightness(0.75)'
              }} />
              <div style={{
                position: 'absolute',
                inset: 0,
                background: 'linear-gradient(to top, rgb(var(--dk-10-14-23)) 15%, color-mix(in oklab, var(--color-sidebar) 70%, transparent) 60%, transparent 100%)'
              }} />

              {/* Slide Content */}
              <div style={{ position: 'relative', zIndex: 2, maxWidth: '720px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.5rem' }}>
                  <span className="badge" style={{
                    background: currentPreview.type === 'fixture' ? 'var(--color-danger-wash)' :
                                currentPreview.type === 'event' ? 'var(--color-accent-wash)' :
                                currentPreview.type === 'news' ? 'var(--color-paper-3)' : 'var(--color-warn-wash)',
                    color: currentPreview.type === 'fixture' ? 'var(--c-red)' :
                           currentPreview.type === 'event' ? 'var(--c-green)' :
                           currentPreview.type === 'news' ? 'var(--c-sky)' : 'var(--c-amber)',
                    border: '1px solid currentColor',
                    fontSize: '0.75rem',
                    fontWeight: 800
                  }}>
                    {currentPreview.badge || currentPreview.type.toUpperCase()}
                  </span>
                  <span style={{ fontSize: '0.75rem', color: 'color-mix(in oklab, var(--color-ink) 50%, transparent)', fontWeight: 600 }}>
                    Pinned {currentPreview.type}
                  </span>
                </div>

                <h3 style={{ fontSize: '1.8rem', fontWeight: 900, color: 'var(--text-primary)', marginBottom: '0.4rem', textShadow: '0 2px 8px var(--color-shadow)' }}>
                  {currentPreview.title}
                </h3>
                <p style={{ fontSize: '0.95rem', color: 'color-mix(in oklab, var(--color-ink) 85%, transparent)', marginBottom: '1.25rem', lineHeight: 1.5, textShadow: '0 1px 4px var(--color-shadow)' }}>
                  {currentPreview.subtitle}
                </p>

                <div className="row row-loose row-wrap">
                  <div className="btn btn-primary btn-sm" style={{ pointerEvents: 'none', fontWeight: 700 }}>
                    {currentPreview.cta_label || 'Find out more'}
                  </div>
                  <span className="text-note" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                    Links to: {currentPreview.cta_link || `/${club.slug}`}
                  </span>
                </div>
              </div>
            </>
          ) : (
            <div style={{ textAlign: 'center', padding: '3rem', position: 'relative', zIndex: 2 }}>
              <Info size={32} color="var(--text-muted)" style={{ margin: '0 auto 0.75rem' }} />
              <p style={{ color: 'var(--text-secondary)', fontWeight: 700 }}>No active pinned slides.</p>
              <p className="text-note">Select items from the library below to pin them to the carousel.</p>
            </div>
          )}
        </div>

        {/* Simulator Tabs Indicator */}
        {activePinned.length > 0 && (
          <div style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.5rem',
            marginTop: '1rem',
            paddingTop: '1rem',
            borderTop: '1px solid var(--border-subtle)'
          }}>
            {activePinned.map((item, idx) => (
              <button data-view-ok
                key={item.id}
                onClick={() => setPreviewIndex(idx)}
                style={{
                  padding: '0.4rem 0.85rem',
                  borderRadius: '9999px',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  background: previewIndex === idx ? 'var(--club-primary)' : 'color-mix(in oklab, var(--color-ink) 6%, transparent)',
                  color: previewIndex === idx ? 'var(--color-on-accent)' : 'var(--text-secondary)',
                  border: previewIndex === idx ? '1px solid color-mix(in oklab, var(--color-ink) 20%, transparent)' : '1px solid transparent',
                  cursor: 'pointer',
                  transition: 'background-color 0.15s, color 0.15s'
                }}
              >
                {idx + 1}. {(item.title || 'Slide').length > 25 ? `${(item.title || 'Slide').substring(0, 25)}…` : (item.title || 'Slide')}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Grid: Left Column = Pinned Items Manager, Right Column = Pin Library & Custom Banner Builder */}
      <div className="split-2">
        {/* Left Column: Currently Pinned Items (Order & Settings) */}
        <div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', marginBottom: '1rem' }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem', whiteSpace: 'nowrap' }}>
              <span>Pinned Slides Order</span>
              <span className="badge badge-primary" style={{ fontSize: '0.7rem' }}>
                {pinnedItems.length} Total
              </span>
            </h2>

            <button
              onClick={() => {
                const defaults = getDefaultHeroPinnedItems(club, matches, news, events);
                persistPinnedItems(defaults, 'Back to the starter slides');
              }}
              className="btn btn-secondary btn-sm"
              style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.75rem' }}
            >
              <RotateCcw size={12} />
              <span>Reset Recommendations</span>
            </button>
          </div>

          <div className="stack stack-sm">
            {pinnedItems.length === 0 ? (
              <div style={{
                background: 'var(--bg-surface)',
                border: '1px dashed var(--border-medium)',
                borderRadius: 'var(--radius-lg)',
                padding: '2.5rem 1.5rem',
                textAlign: 'center',
                color: 'var(--text-muted)'
              }}>
                <div style={{ fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
                  Nothing pinned yet
                </div>
                <div style={{ fontSize: '0.85rem' }}>
                  Pin events, fixtures, news stories or your own banner images from the library.
                </div>
              </div>
            ) : (
              pinnedItems.map((item, index) => {
                const isFirst = index === 0;
                const isLast = index === pinnedItems.length - 1;

                return (
                  <div
                    key={item.id}
                    style={{
                      background: item.is_active ? 'var(--bg-surface)' : 'color-mix(in oklab, var(--color-ink) 2%, transparent)',
                      border: '1px solid',
                      borderColor: item.is_active ? 'var(--border-subtle)' : 'color-mix(in oklab, var(--color-ink) 5%, transparent)',
                      borderRadius: 'var(--radius-md)',
                      padding: '1rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.75rem',
                      opacity: item.is_active ? 1 : 0.6,
                      transition: 'opacity 0.15s'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.75rem' }}>
                      <div className="row">
                        <span style={{
                          width: '24px',
                          height: '24px',
                          borderRadius: '6px',
                          background: 'color-mix(in oklab, var(--color-ink) 10%, transparent)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '0.75rem',
                          fontWeight: 800,
                          color: 'var(--text-primary)'
                        }}>
                          {index + 1}
                        </span>

                        <span className="admin-pill" style={{ textTransform: 'capitalize' }}>
                          {item.type}
                        </span>

                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                          {item.badge}
                        </span>
                      </div>

                      {/* Reorder and Delete Controls */}
                      <div className="row row-tight">
                        <button
                          onClick={() => handleToggleActive(index)}
                          title={item.is_active ? 'Click to deactivate slide' : 'Click to activate slide'}
                          style={{
                            padding: '0.25rem 0.5rem',
                            borderRadius: '4px',
                            border: '1px solid',
                            borderColor: item.is_active ? 'var(--color-accent-line)' : 'color-mix(in oklab, var(--color-ink) 10%, transparent)',
                            background: item.is_active ? 'var(--color-accent-wash)' : 'transparent',
                            color: item.is_active ? 'var(--c-green)' : 'var(--text-muted)',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          {item.is_active ? 'Active' : 'Disabled'}
                        </button>

                        <button
                          onClick={() => handleMoveUp(index)}
                          disabled={isFirst}
                          aria-label="Move slide up"
                          className="btn btn-secondary btn-sm"
                          style={{ width: '28px', height: '28px', padding: 0, opacity: isFirst ? 0.3 : 1 }}
                        >
                          <ArrowUp size={14} />
                        </button>

                        <button
                          onClick={() => handleMoveDown(index)}
                          disabled={isLast}
                          aria-label="Move slide down"
                          className="btn btn-secondary btn-sm"
                          style={{ width: '28px', height: '28px', padding: 0, opacity: isLast ? 0.3 : 1 }}
                        >
                          <ArrowDown size={14} />
                        </button>

                        <button
                          onClick={() => handleRemove(item.id)}
                          className="btn btn-danger btn-sm"
                          style={{ width: '28px', height: '28px', padding: 0 }}
                          title="Unpin this slide"
                          aria-label="Unpin this slide"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <div>
                      <div style={{ fontWeight: 800, fontSize: '0.95rem', color: 'var(--text-primary)', marginBottom: '0.2rem' }}>
                        {item.title}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                        {item.subtitle}
                      </div>
                    </div>

                    {/* Quick Inline Customization: Badge Tag & CTA */}
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: '0.5rem',
                      paddingTop: '0.5rem',
                      borderTop: '1px solid color-mix(in oklab, var(--color-ink) 5%, transparent)',
                      fontSize: '0.75rem'
                    }}>
                      <div>
                        <label style={{ display: 'block', color: 'var(--text-muted)', fontSize: '0.7rem', marginBottom: '0.2rem' }}>
                          Tag Badge
                        </label>
                        <input aria-label="Tag badge"
                          type="text"
                          className="form-input"
                          style={{ padding: '0.3rem 0.5rem', fontSize: '0.75rem', height: 'auto' }}
                          value={item.badge || ''}
                          onChange={e => {
                            const next = [...pinnedItems];
                            next[index].badge = e.target.value;
                            setPinnedItems(next);
                            setHasUnsavedChanges(true);
                          }}
                          onBlur={() => {
                            if (hasUnsavedChanges) {
                              persistPinnedItems(pinnedItems, 'Slide tag saved');
                            }
                          }}
                          placeholder="e.g. SPECIAL EVENT"
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', color: 'var(--text-muted)', fontSize: '0.7rem', marginBottom: '0.2rem' }}>
                          Button CTA Text
                        </label>
                        <input aria-label="Button text"
                          type="text"
                          className="form-input"
                          style={{ padding: '0.3rem 0.5rem', fontSize: '0.75rem', height: 'auto' }}
                          value={item.cta_label || ''}
                          onChange={e => {
                            const next = [...pinnedItems];
                            next[index].cta_label = e.target.value;
                            setPinnedItems(next);
                            setHasUnsavedChanges(true);
                          }}
                          onBlur={() => {
                            if (hasUnsavedChanges) {
                              persistPinnedItems(pinnedItems, 'Slide button saved');
                            }
                          }}
                          placeholder="e.g. RSVP Now"
                        />
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Library of Events, Fixtures, News & Custom Image Builder */}
        <div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '1rem' }}>
            Pin Content Library
          </h2>

          {/* Category Tabs */}
          <div style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.35rem',
            background: 'var(--bg-surface)',
            padding: '0.35rem',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--border-subtle)',
            marginBottom: '1.25rem'
          }}>
            {[
              { type: 'tournament' as const, label: 'Tournaments', icon: Trophy, count: clubTournaments.length },
              { type: 'event' as const, label: 'Events', icon: Calendar, count: eventRuns.length },
              { type: 'fixture' as const, label: 'Fixtures', icon: Radio, count: clubMatches.length },
              { type: 'news' as const, label: 'News', icon: FileText, count: clubNews.length },
              { type: 'image' as const, label: 'Custom Banner', icon: ImageIcon, count: null },
            ].map(tab => {
              const Icon = tab.icon;
              const isActive = pickerTab === tab.type;
              return (
                <button
                  key={tab.type}
                  onClick={() => setPickerTab(tab.type)}
                  style={{
                    flex: '1 1 auto',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.4rem',
                    padding: '0.55rem 0.75rem',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    background: isActive ? 'var(--club-primary)' : 'transparent',
                    color: isActive ? 'var(--color-on-accent)' : 'var(--text-secondary)',
                    border: 'none',
                    cursor: 'pointer',
                    transition: 'background-color 0.15s, color 0.15s'
                  }}
                >
                  <Icon size={14} aria-hidden="true" />
                  <span>{tab.label}</span>
                  {tab.count !== null && (
                    <span style={{
                      fontSize: '0.7rem',
                      padding: '0.1rem 0.35rem',
                      borderRadius: '9999px',
                      background: isActive ? 'color-mix(in oklab, var(--color-sidebar) 25%, transparent)' : 'color-mix(in oklab, var(--color-ink) 8%, transparent)'
                    }}>
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Tab 0: Tournaments Library */}
          {pickerTab === 'tournament' && (
            <div className="stack stack-sm">
              {clubTournaments.length === 0 ? (
                <p className="text-note">No tournaments found for this club.</p>
              ) : (
                clubTournaments.map(t => {
                  const isPinned = pinnedItems.some(p => p.type === 'tournament' && p.target_id === t.id);
                  return (
                    <div
                      key={t.id}
                      style={{
                        background: 'var(--bg-surface)',
                        border: '1px solid',
                        borderColor: isPinned ? 'var(--color-accent-line)' : 'var(--border-subtle)',
                        borderRadius: 'var(--radius-md)',
                        padding: '1rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '1rem'
                      }}
                    >
                      <div style={{ overflow: 'hidden' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.2rem' }}>
                          <span className="admin-pill" style={{ textTransform: 'capitalize' }}>
                            {t.status}
                          </span>
                          {t.season && (
                            <span className="text-meta">
                              Season {t.season}
                            </span>
                          )}
                        </div>
                        <h4 style={{ fontWeight: 800, fontSize: '0.9rem', color: 'var(--text-primary)', marginBottom: '0.2rem', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                          {t.name}
                        </h4>
                        <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                          {t.venue || club.stadium_name || 'Club hosted tournament'}
                        </p>
                      </div>

                      <button
                        onClick={() => handlePinTournament(t)}
                        className={`btn btn-sm ${isPinned ? 'btn-secondary' : 'btn-primary'}`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          flexShrink: 0,
                          fontSize: '0.75rem',
                          borderColor: isPinned ? 'var(--color-accent)' : undefined,
                          color: isPinned ? 'var(--c-green)' : undefined
                        }}
                      >
                        {isPinned ? <Check size={14} /> : <Plus size={14} />}
                        <span>{isPinned ? 'Pinned' : 'Pin to Hero'}</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Tab 1: Events Library */}
          {pickerTab === 'event' && (
            <div className="stack stack-sm">
              {clubEvents.length === 0 ? (
                <p className="text-note">No events found for this club.</p>
              ) : (
                eventRuns.map(({ evt, sessions }) => {
                  // A weekly run is one row: pinning it pins the next session, and the home page moves on with the run
                  const pinnedSession = sessions.find(e => pinnedItems.some(p => p.type === 'event' && p.target_id === e.id));
                  const isPinned = !!pinnedSession;
                  return (
                    <div
                      key={evt.id}
                      style={{
                        background: 'var(--bg-surface)',
                        border: '1px solid',
                        borderColor: isPinned ? 'var(--color-accent-line)' : 'var(--border-subtle)',
                        borderRadius: 'var(--radius-md)',
                        padding: '1rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '1rem'
                      }}
                    >
                      <div style={{ overflow: 'hidden' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.2rem' }}>
                          <span className="admin-pill" style={{ textTransform: 'capitalize' }}>
                            {evt.category}
                          </span>
                          <span className="text-meta">
                            {sessions.length > 1 && `Every ${new Date(evt.start_time).toLocaleDateString(DATE_LOCALE, { weekday: 'long' })}, ${sessions.length} sessions · next `}
                            {new Date(evt.start_time).toLocaleDateString(DATE_LOCALE, { month: 'short', day: 'numeric' })}
                          </span>
                        </div>
                        <h4 style={{ fontWeight: 800, fontSize: '0.9rem', color: 'var(--text-primary)', marginBottom: '0.2rem', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                          {evt.title}
                        </h4>
                        <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                          {evt.location}, {evt.rsvp_count}{evt.max_capacity > 0 ? `/${evt.max_capacity}` : ''} checked in
                        </p>
                      </div>

                      <button
                        onClick={() => handlePinEvent(pinnedSession || evt)}
                        className={`btn btn-sm ${isPinned ? 'btn-secondary' : 'btn-primary'}`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          flexShrink: 0,
                          fontSize: '0.75rem',
                          borderColor: isPinned ? 'var(--color-accent)' : undefined,
                          color: isPinned ? 'var(--c-green)' : undefined
                        }}
                      >
                        {isPinned ? <Check size={14} /> : <Plus size={14} />}
                        <span>{isPinned ? 'Pinned' : 'Pin to Hero'}</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Tab 2: Fixtures Library */}
          {pickerTab === 'fixture' && (
            <div className="stack stack-sm">
              {clubMatches.length === 0 ? (
                <p className="text-note">No fixtures found for this club.</p>
              ) : (
                clubMatches.map(m => {
                  const isPinned = pinnedItems.some(p => p.type === 'fixture' && p.target_id === m.id);
                  const isLive = m.status === 'live';
                  return (
                    <div
                      key={m.id}
                      style={{
                        background: 'var(--bg-surface)',
                        border: '1px solid',
                        borderColor: isPinned ? 'var(--color-danger-line)' : 'var(--border-subtle)',
                        borderRadius: 'var(--radius-md)',
                        padding: '1rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '1rem'
                      }}
                    >
                      <div style={{ overflow: 'hidden' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.2rem' }}>
                          <span className={isLive ? 'admin-pill is-danger' : 'admin-pill'} style={{ textTransform: 'capitalize' }}>
                            {isLive ? `Live, ${getLiveMinuteLabel(m)}′` : m.status}
                          </span>
                          <span className="text-meta">
                            {m.competition}
                          </span>
                        </div>
                        <h4 style={{ fontWeight: 800, fontSize: '0.9rem', color: 'var(--text-primary)', marginBottom: '0.2rem', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                          {m.home_team_name} vs {m.away_team_name}
                        </h4>
                        <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                          {m.venue}, {new Date(m.match_date).toLocaleDateString(DATE_LOCALE, { month: 'short', day: 'numeric' })}
                        </p>
                      </div>

                      <button
                        onClick={() => handlePinFixture(m)}
                        className={`btn btn-sm ${isPinned ? 'btn-secondary' : 'btn-primary'}`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          flexShrink: 0,
                          fontSize: '0.75rem',
                          borderColor: isPinned ? 'var(--color-danger)' : undefined,
                          color: isPinned ? 'var(--c-red)' : undefined
                        }}
                      >
                        {isPinned ? <Check size={14} /> : <Plus size={14} />}
                        <span>{isPinned ? 'Pinned' : 'Pin to Hero'}</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Tab 3: News Library */}
          {pickerTab === 'news' && (
            <div className="stack stack-sm">
              {clubNews.length === 0 ? (
                <p className="text-note">No news articles found for this club.</p>
              ) : (
                clubNews.map(n => {
                  const isPinned = pinnedItems.some(p => p.type === 'news' && p.target_id === n.id);
                  return (
                    <div
                      key={n.id}
                      style={{
                        background: 'var(--bg-surface)',
                        border: '1px solid',
                        borderColor: isPinned ? 'var(--color-rule-strong)' : 'var(--border-subtle)',
                        borderRadius: 'var(--radius-md)',
                        padding: '1rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '1rem'
                      }}
                    >
                      <div style={{ overflow: 'hidden' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.2rem' }}>
                          <span className="badge" style={{ background: 'var(--color-paper-3)', color: 'var(--c-sky)', fontSize: '0.7rem' }}>
                            {n.tags[0] || 'NEWS'}
                          </span>
                          <span className="text-meta">
                            By {n.author_name}
                          </span>
                        </div>
                        <h4 style={{ fontWeight: 800, fontSize: '0.9rem', color: 'var(--text-primary)', marginBottom: '0.2rem', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                          {n.title}
                        </h4>
                        <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                          {n.summary}
                        </p>
                      </div>

                      <button
                        onClick={() => handlePinNews(n)}
                        className={`btn btn-sm ${isPinned ? 'btn-secondary' : 'btn-primary'}`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          flexShrink: 0,
                          fontSize: '0.75rem',
                          borderColor: isPinned ? 'var(--color-rule-strong)' : undefined,
                          color: isPinned ? 'var(--c-sky)' : undefined
                        }}
                      >
                        {isPinned ? <Check size={14} /> : <Plus size={14} />}
                        <span>{isPinned ? 'Pinned' : 'Pin to Hero'}</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Tab 4: Custom Image / Promotional Banner Builder */}
          {pickerTab === 'image' && (
            <form onSubmit={handleAddCustomImage} style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-md)',
              padding: '1.25rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.9rem'
            }}>
              <div>
                <label htmlFor="hero-slider-background-image-url" className="form-label" style={{ fontSize: '0.8rem' }}>Background Image URL *</label>
                <input id="hero-slider-background-image-url"
                  type="url"
                  required
                  className="form-input"
                  placeholder="https://images.unsplash.com/..."
                  value={customImageForm.image_url}
                  onChange={e => setCustomImageForm({ ...customImageForm, image_url: e.target.value })}
                />
              </div>

              <div>
                <label htmlFor="hero-slider-banner-heading-title" className="form-label" style={{ fontSize: '0.8rem' }}>Banner Heading / Title *</label>
                <input id="hero-slider-banner-heading-title"
                  type="text"
                  required
                  className="form-input"
                  placeholder="e.g. Registrations for next season are open"
                  value={customImageForm.title}
                  onChange={e => setCustomImageForm({ ...customImageForm, title: e.target.value })}
                />
              </div>

              <div>
                <label htmlFor="hero-slider-subtitle-caption" className="form-label" style={{ fontSize: '0.8rem' }}>Subtitle / Caption</label>
                <textarea id="hero-slider-subtitle-caption"
                  className="form-input"
                  rows={2}
                  placeholder="e.g. Sign up by 31 January to be placed in a team"
                  value={customImageForm.subtitle}
                  onChange={e => setCustomImageForm({ ...customImageForm, subtitle: e.target.value })}
                />
              </div>

              <div className="form-row-2" style={{ gap: '0.75rem' }}>
                <div>
                  <label htmlFor="hero-slider-tag-badge" className="form-label" style={{ fontSize: '0.8rem' }}>Tag Badge</label>
                  <input id="hero-slider-tag-badge"
                    type="text"
                    className="form-input"
                    placeholder="e.g. REGISTRATIONS"
                    value={customImageForm.badge}
                    onChange={e => setCustomImageForm({ ...customImageForm, badge: e.target.value })}
                  />
                </div>
                <div>
                  <label htmlFor="hero-slider-cta-button-label" className="form-label" style={{ fontSize: '0.8rem' }}>CTA Button Label</label>
                  <input id="hero-slider-cta-button-label"
                    type="text"
                    className="form-input"
                    placeholder="e.g. Join now"
                    value={customImageForm.cta_label}
                    onChange={e => setCustomImageForm({ ...customImageForm, cta_label: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="hero-slider-cta-link-destination" className="form-label" style={{ fontSize: '0.8rem' }}>CTA Link Destination</label>
                <input id="hero-slider-cta-link-destination"
                  type="text"
                  className="form-input"
                  placeholder={`/${club.slug}/member?join=1`}
                  value={customImageForm.cta_link}
                  onChange={e => setCustomImageForm({ ...customImageForm, cta_link: e.target.value })}
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', marginTop: '0.5rem' }}
              >
                <Plus size={16} />
                <span>Add Pinned Image Slide</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
