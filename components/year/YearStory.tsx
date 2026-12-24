'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Pause, Play, X } from 'lucide-react';
import { cardText, type YearReview } from '@/lib/year-review';
import { cardSeconds, drawFading, drawStoryCard, isLightCard, loadStoryArt, quizRects, STORY_W, storyPicture, type StoryArt } from '@/lib/year-story';
import YearVideoDialog, { shareFile, storyFileName } from './YearVideoDialog';
import './year.css';

/** Extra reading time on the page: a viewer can't rewind a card as easily as a video */
const LINGER = 1.6;

/**
 * The Year in review, played full screen like a phone story: it moves on by itself, tap the right side to
 * skip and the left to go back, hold to stop it. The cards are drawn on a canvas (lib/year-story.ts, the
 * same frames the video uses); the buttons over them are real, and each card is read out in words.
 */
export default function YearStory({ review, onClose, closeHref, video = true }: {
  review: YearReview;
  /** Admin preview: closes the story (inside a PopupPanel, which handles Escape) */
  onClose?: () => void;
  /** Public page: where the X goes */
  closeHref?: string;
  video?: boolean;
}) {
  const [loaded, setLoaded] = useState<{ review: YearReview; art: StoryArt } | null>(null);
  const art = loaded?.review === review ? loaded.art : null;
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const [calm, setCalm] = useState(false);
  const [guess, setGuess] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const acts = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null);
  const clock = useRef({ t: 0, from: -1, reveal: undefined as number | undefined });
  const heldAt = useRef(0);
  const [box, setBox] = useState({ w: 0, h: 0 });

  const cards = review.cards;
  const card = cards[Math.min(at, cards.length - 1)];
  const last = at >= cards.length - 1;

  useEffect(() => {
    let live = true;
    void loadStoryArt(review).then(a => { if (live) setLoaded({ review, art: a }); });
    return () => { live = false; };
  }, [review]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const set = () => setCalm(mq.matches);
    set();
    mq.addEventListener('change', set);
    return () => mq.removeEventListener('change', set);
  }, []);

  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const seen = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  const go = useCallback((n: number) => {
    if (n < 0 || n >= cards.length) return;
    clock.current = { t: 0, from: at, reveal: undefined };
    setGuess(null);
    setAt(n);
  }, [at, cards.length]);

  // Draws the card, moves the clock and turns the page
  const h = box.w ? (STORY_W * box.h) / box.w : 0;
  useEffect(() => {
    const c = canvas.current;
    if (!art || !c || !h) return;
    const px = Math.min(STORY_W, Math.round(box.w * Math.min(window.devicePixelRatio || 1, 2)));
    c.width = px;
    c.height = Math.round((px * h) / STORY_W);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const secs = cardSeconds(card, art);
    const waits = card.id === 'quiz';
    const paint = () => {
      const { t, from, reveal } = clock.current;
      const foot = acts.current ? (acts.current.offsetHeight * STORY_W) / box.w + 90 : undefined;
      ctx.setTransform(px / STORY_W, 0, 0, px / STORY_W, 0, 0);
      const f = { h, foot, revealAt: reveal };
      if (calm) drawStoryCard(ctx, art, card, reveal === undefined ? secs : reveal + 2, f);
      else drawFading(ctx, art, at, t, f, from);
      if (bar.current) bar.current.style.transform = `scaleX(${last || calm || (waits && reveal === undefined) ? 1 : Math.min(1, waits ? (t - reveal!) / 4.5 : t / (secs + LINGER))})`;
    };
    paint();
    if (paused || held || saving || calm) return;
    let raf = 0, before = performance.now();
    const tick = (now: number) => {
      // A tab that was in the background carries on where it stopped
      const step = Math.min(0.1, (now - before) / 1000);
      before = now;
      const k = clock.current;
      k.t += step;
      const waiting = waits && k.reveal === undefined;
      if (!last && !waiting && k.t > (waits ? k.reveal! + 4.5 : secs + LINGER)) { go(at + 1); return; }
      paint();
      // Nothing moves any more on the last card, or while the question waits
      if ((last || waiting) && k.t > 6) return;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [art, at, box.w, h, card, last, paused, held, saving, calm, guess, go]);

  const pick = (n: number) => {
    if (guess !== null) return;
    clock.current.reveal = clock.current.t;
    setGuess(n);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (saving) return;
      if (e.key === 'ArrowRight') go(at + 1);
      else if (e.key === 'ArrowLeft') go(at - 1);
      else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement)) { e.preventDefault(); setPaused(p => !p); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [at, go, saving]);

  // The page behind doesn't scroll while the story is open
  useEffect(() => {
    const was = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = was; };
  }, []);

  // Ready before the tap: iPhones only open the share sheet straight after one
  const [picture, setPicture] = useState<File | null>(null);
  useEffect(() => {
    if (!art || !last) return;
    let live = true;
    void storyPicture(art).then(b => { if (live && b) setPicture(new File([b], storyFileName(art.review, 'png'), { type: 'image/png' })); }).catch(() => null);
    return () => { live = false; };
  }, [art, last]);

  const hold = () => { heldAt.current = Date.now(); setHeld(true); };
  const release = () => setHeld(false);
  // A long press only stops the story; letting go carries on from there
  const tap = (e: React.MouseEvent, step: number) => { if (!e.detail || Date.now() - heldAt.current < 350) go(at + step); };
  const zone = { onPointerDown: hold, onPointerUp: release, onPointerLeave: release, onPointerCancel: release, onContextMenu: (e: React.MouseEvent) => e.preventDefault() };
  const best = card.id === 'quiz' ? Math.max(...card.options.map(o => o.goals)) : 0;

  return (
    <div className="ys-page" role="region" aria-label={`${review.club.name}, ${review.year} in review`}>
      <div className={`ys-frame${isLightCard(card) ? ' is-light' : ''}`} ref={frame}>
        <canvas ref={canvas} aria-hidden="true" />
        {!art && <p className="ys-wait" role="status">Getting {review.year} ready…</p>}
        <p className="sr-only" aria-live="polite">{cardText(card, review)}</p>

        <button type="button" data-view-ok className="ys-tap is-back" aria-label="Previous card" disabled={at === 0} onClick={e => tap(e, -1)} {...zone} />
        <button type="button" data-view-ok className="ys-tap is-next" aria-label="Next card" disabled={last} onClick={e => tap(e, 1)} {...zone} />

        <div className="ys-bars" aria-hidden="true">
          {cards.map((c, k) => <span key={c.id}><i ref={k === at ? bar : undefined} style={k === at ? undefined : { transform: `scaleX(${k < at ? 1 : 0})` }} /></span>)}
        </div>
        <div className="ys-top">
          {!calm && !last && <button type="button" data-view-ok aria-label={paused ? 'Play' : 'Pause'} onClick={() => setPaused(p => !p)}>{paused ? <Play size={20} aria-hidden="true" /> : <Pause size={20} aria-hidden="true" />}</button>}
          {onClose ? <button type="button" data-view-ok aria-label="Close" onClick={onClose}><X size={22} aria-hidden="true" /></button>
            : closeHref && <a href={closeHref} aria-label={`Close, go to ${review.club.name}`}><X size={22} aria-hidden="true" /></a>}
        </div>

        {card.id === 'quiz' && h > 0 && art && (
          <>
            {quizRects(h, card.options.length).map((r, k) => (
              <button key={card.options[k].name} type="button" data-view-ok className="ys-pick" disabled={guess !== null} aria-label={card.options[k].name} onClick={() => pick(k)}
                style={{ left: `${(r.x / STORY_W) * 100}%`, top: `${(r.y / h) * 100}%`, width: `${(r.w / STORY_W) * 100}%`, height: `${(r.h / h) * 100}%` }} />
            ))}
            {guess !== null && <p className="sr-only" role="status">{card.options[guess].goals === best ? 'You got it. ' : 'Good guess, but no. '}{card.answer}</p>}
          </>
        )}

        {last && art && (
          <div className="ys-acts" ref={acts}>
            <button type="button" data-view-ok disabled={!picture} onClick={() => picture && void shareFile(picture, `${review.club.name}, ${review.year}`)}>Share this picture</button>
            {video && <button type="button" data-view-ok className="is-quiet" onClick={() => setSaving(true)}>Save as a video</button>}
            <button type="button" data-view-ok className="is-quiet" onClick={() => go(0)}>Watch it again</button>
          </div>
        )}
      </div>
      {saving && <YearVideoDialog review={review} onClose={() => setSaving(false)} />}
    </div>
  );
}
