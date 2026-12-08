'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { DEFAULT_CREST } from '@/lib/crest';
import { FormLine, type ScoreGame } from '@/components/HomeScores';

export interface StripClub {
  id: string;
  name: string;
  short_name?: string | null;
  slug: string;
  logo_url?: string | null;
}

const SPEED_PX_PER_SEC = 26;
const RESUME_AFTER_MANUAL_MS = 2200;

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();

/**
 * Horizontally scrollable strip of circular club crests (Option 1: circles + short name)
 * with a gentle auto slow scroll that pauses on hover/focus/touch/wheel and loops seamlessly
 * whenever the row overflows its container.
 */
export default function HomeClubsStrip({ clubs, liveClubIds, form }: { clubs: StripClub[]; liveClubIds: Set<string>; form?: Map<string, ScoreGame> }) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const [overflows, setOverflows] = useState(false);

  // Measure whether a single pass of clubs overflows the viewport; only duplicate for looping if it does
  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const measure = () => {
      const contentWidth = overflows ? row.scrollWidth / 2 : row.scrollWidth;
      setOverflows(contentWidth > row.clientWidth + 4);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(row);
    return () => ro.disconnect();
  }, [clubs.length, overflows]);

  useEffect(() => {
    const row = rowRef.current;
    if (!row || !overflows) return;
    if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let rafId = 0;
    let paused = false;
    let lastTs = 0;
    let pos = row.scrollLeft;
    let resumeTimer: ReturnType<typeof setTimeout> | null = null;

    const clearResume = () => {
      if (resumeTimer) {
        clearTimeout(resumeTimer);
        resumeTimer = null;
      }
    };

    const pauseAndScheduleResume = () => {
      paused = true;
      clearResume();
      resumeTimer = setTimeout(() => {
        pos = row.scrollLeft;
        paused = false;
      }, RESUME_AFTER_MANUAL_MS);
    };

    const onEnter = () => { paused = true; clearResume(); };
    const onLeave = () => { pos = row.scrollLeft; paused = false; };
    const onTouchStart = () => { paused = true; clearResume(); };

    const step = (ts: number) => {
      if (!paused) {
        if (lastTs) {
          const dt = Math.min(50, ts - lastTs);
          const half = row.scrollWidth / 2;
          if (half > row.clientWidth) {
            pos += (SPEED_PX_PER_SEC * dt) / 1000;
            if (pos >= half) pos -= half;
            row.scrollLeft = pos;
          }
        }
        lastTs = ts;
      } else {
        lastTs = 0;
      }
      rafId = requestAnimationFrame(step);
    };

    row.addEventListener('mouseenter', onEnter);
    row.addEventListener('mouseleave', onLeave);
    row.addEventListener('focusin', onEnter);
    row.addEventListener('focusout', onLeave);
    row.addEventListener('touchstart', onTouchStart, { passive: true });
    row.addEventListener('touchend', pauseAndScheduleResume, { passive: true });
    row.addEventListener('wheel', pauseAndScheduleResume, { passive: true });

    rafId = requestAnimationFrame(step);

    return () => {
      cancelAnimationFrame(rafId);
      clearResume();
      row.removeEventListener('mouseenter', onEnter);
      row.removeEventListener('mouseleave', onLeave);
      row.removeEventListener('focusin', onEnter);
      row.removeEventListener('focusout', onLeave);
      row.removeEventListener('touchstart', onTouchStart);
      row.removeEventListener('touchend', pauseAndScheduleResume);
      row.removeEventListener('wheel', pauseAndScheduleResume);
    };
  }, [overflows, clubs.length]);

  if (!clubs.length) return null;

  const renderPass = (dup: boolean) => (
    <>
      {clubs.map(c => {
        const isClubLive = liveClubIds.has(c.id);
        const label = c.short_name || c.name;
        return (
          <Link
            key={dup ? `dup-${c.id}` : c.id}
            href={`/${c.slug}`}
            className={`lp-club-orb${isClubLive ? ' is-live' : ''}`}
            title={c.name}
            tabIndex={dup ? -1 : undefined}
            aria-hidden={dup || undefined}
          >
            <span className="lp-club-orb-ring">
              {c.logo_url ? (
                <img
                  src={c.logo_url}
                  alt={dup ? '' : c.name}
                  width={44}
                  height={44}
                  loading="lazy"
                  decoding="async"
                  onError={e => {
                    const img = e.currentTarget;
                    if (img.src !== DEFAULT_CREST) img.src = DEFAULT_CREST;
                  }}
                />
              ) : (
                <span className="lp-club-orb-init" aria-hidden="true">{initials(c.name)}</span>
              )}
              {isClubLive && <span className="lp-club-orb-live" aria-label={dup ? undefined : 'Live match'} />}
            </span>
            <span className="lp-club-orb-name">{label}</span>
            {/* HP-3: its live score, last result or next kick-off, so two "FFC"s can be told apart */}
            {form?.get(c.id) && <FormLine g={form.get(c.id)!} />}
          </Link>
        );
      })}
      <Link
        key={dup ? 'dup-all' : 'all'}
        href="/clubs"
        className="lp-club-orb lp-club-orb-all"
        aria-label={dup ? undefined : 'See all clubs'}
        tabIndex={dup ? -1 : undefined}
        aria-hidden={dup || undefined}
      >
        <span className="lp-club-orb-ring">
          <ArrowRight size={20} aria-hidden="true" />
        </span>
        <span className="lp-club-orb-name">All clubs</span>
      </Link>
    </>
  );

  return (
    <section className="lp-clubs-strip" aria-label="Clubs on itsfootball.club">
      <div className="container">
        <div ref={rowRef} className="lp-clubs-strip-row">
          {renderPass(false)}
          {overflows && renderPass(true)}
        </div>
      </div>
    </section>
  );
}
