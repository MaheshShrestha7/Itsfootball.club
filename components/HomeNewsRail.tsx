'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { DEFAULT_CREST } from '@/lib/crest';
import type { HomePulseItem } from '@/lib/home-pulse';
import { ScoreChip, type ScoreGame } from '@/components/HomeScores';

const INITIAL_DELAY_MS = 2000;
const HOLD_PER_CARD_MS = 3000;
const END_HOLD_MS = 5000;

/**
 * Premier League–style horizontal news & activity rail directly under the homepage navbar.
 * Discrete rounded pill cards with each item's hosting/source club crest, freely swipeable,
 * pausing on hover/focus/touch: waits 2s, holds 3s per card before gliding smoothly to the next,
 * and after reaching the end holds 5s then returns smoothly to card #1 and rests.
 */
export default function HomeNewsRail({ items, scores = [] }: { items: HomePulseItem[]; scores?: ScoreGame[] }) {
  // Scores lead the strip (HP-1): live games, then results, then kick-offs; then the club news as before
  const total = scores.length + items.length;
  const railRef = useRef<HTMLDivElement | null>(null);
  const [failedLogos, setFailedLogos] = useState<Record<string, boolean>>({});
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail || total < 2) return;
    if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    let paused = false;
    let firstPass = true;
    let idx = 0;

    const clear = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const glideTo = (nextIdx: number) => {
      const cards = rail.querySelectorAll<HTMLElement>('.lp-rail-item');
      const card = cards[nextIdx];
      if (!card) return;
      setActiveIndex(nextIdx);
      const padLeft = parseFloat(getComputedStyle(rail).paddingLeft) || 16;
      rail.scrollTo({ left: Math.max(0, card.offsetLeft - padLeft), behavior: 'smooth' });
    };

    const schedule = (delayMs: number) => {
      clear();
      if (paused || !firstPass) return;
      timer = setTimeout(() => {
        if (paused || !firstPass) return;
        const maxScroll = rail.scrollWidth - rail.clientWidth;
        if (maxScroll <= 4) return;
        const atEnd = rail.scrollLeft >= maxScroll - 8 || idx >= total - 1;
        if (atEnd) {
          firstPass = false;
          timer = setTimeout(() => {
            idx = 0;
            setActiveIndex(0);
            rail.scrollTo({ left: 0, behavior: 'smooth' });
          }, END_HOLD_MS);
          return;
        }
        idx++;
        glideTo(idx);
        schedule(HOLD_PER_CARD_MS);
      }, delayMs);
    };

    const onEnter = () => { paused = true; clear(); };
    const onLeave = () => { paused = false; if (firstPass) schedule(HOLD_PER_CARD_MS); };
    const onTouchOrWheel = () => { paused = true; firstPass = false; clear(); };

    rail.addEventListener('mouseenter', onEnter);
    rail.addEventListener('mouseleave', onLeave);
    rail.addEventListener('focusin', onEnter);
    rail.addEventListener('focusout', onLeave);
    rail.addEventListener('touchstart', onTouchOrWheel, { passive: true });
    rail.addEventListener('wheel', onTouchOrWheel, { passive: true });

    schedule(INITIAL_DELAY_MS);

    return () => {
      clear();
      rail.removeEventListener('mouseenter', onEnter);
      rail.removeEventListener('mouseleave', onLeave);
      rail.removeEventListener('focusin', onEnter);
      rail.removeEventListener('focusout', onLeave);
      rail.removeEventListener('touchstart', onTouchOrWheel);
      rail.removeEventListener('wheel', onTouchOrWheel);
    };
  }, [total]);

  if (!total) return null;

  return (
    <div className="lp-rail-wrap">
      <nav
        ref={railRef}
        className="lp-rail"
        aria-label="Scores and the latest club, tournament and event updates"
      >
        {scores.map((g, i) => <ScoreChip key={`score-${g.id}`} g={g} active={i === activeIndex} />)}
        {items.map((item, i) => {
          const src = item.clubLogo && !failedLogos[item.id] ? item.clubLogo : DEFAULT_CREST;
          return (
            <Link
              key={item.id}
              href={item.href}
              className={`lp-rail-item${i + scores.length === activeIndex ? ' is-active' : ''}`}
            >
              <span className="lp-rail-crest" title={item.clubName}>
                <img
                  src={src}
                  alt={item.clubName}
                  width={22}
                  height={22}
                  loading={i < 5 ? 'eager' : 'lazy'}
                  decoding="async"
                  onError={() => setFailedLogos(prev => (prev[item.id] ? prev : { ...prev, [item.id]: true }))}
                />
              </span>
              <span className={`lp-rail-tag is-${item.kind}`}>{item.tag}</span>
              <span className="lp-rail-text">{item.text}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
