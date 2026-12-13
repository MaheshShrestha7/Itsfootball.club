'use client';

import { useEffect, useRef } from 'react';

const DARK = ['#FBBF24', '#F59E0B', '#FDE68A', '#FFFFFF', '#34D399'];
// Pale sparks vanish on the light theme, so it gets deeper golds
const LIGHT = ['#D97706', '#F59E0B', '#B45309', '#059669', '#EA580C'];
const SHOW_MS = 3200;

type Spark = { x: number; y: number; vx: number; vy: number; life: number; colour: string };

/**
 * Short fireworks show over the top rail, fired from the Champion card whenever it glides into view.
 * The canvas spills below the rail onto the hero and never takes clicks. Skipped for reduced motion.
 */
export default function ChampionFireworks({ rail }: { rail: React.RefObject<HTMLElement | null> }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const railEl = rail.current;
    if (!canvas || !railEl) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cards = railEl.querySelectorAll<HTMLElement>('.lp-rail-item.is-champion');
    if (!cards.length) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let sparks: Spark[] = [];
    let raf = 0;
    let showUntil = 0;
    let nextBurst = 0;
    let target: HTMLElement | null = null;

    const burst = () => {
      if (!target) return;
      const c = canvas.getBoundingClientRect();
      const r = target.getBoundingClientRect();
      const box = railEl.getBoundingClientRect();
      if (r.right < box.left + 20 || r.left > box.right - 20) return; // card glided away: no bursts off-screen
      // Bursts open around and just below the card, so most of the sparks fall over the hero
      const x = r.left - c.left + (Math.random() * 1.2 - 0.1) * r.width;
      const y = r.top - c.top + r.height * (0.3 + Math.random() * 1.8);
      const light = document.documentElement.dataset.theme === 'light';
      const pal = light ? LIGHT : DARK;
      const colour = pal[Math.floor(Math.random() * pal.length)];
      const n = 34 + Math.floor(Math.random() * 16);
      const power = 2.2 + Math.random() * 1.8;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.random() * 0.2;
        const speed = power * (0.7 + Math.random() * 0.3);
        sparks.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: 1, colour: !light && Math.random() < 0.2 ? '#FFFFFF' : colour });
      }
    };

    const frame = (t: number) => {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (t < showUntil && t >= nextBurst) { burst(); nextBurst = t + 380 + Math.random() * 320; }
      sparks = sparks.filter(s => s.life > 0);
      ctx.lineCap = 'round';
      for (const s of sparks) {
        s.x += s.vx; s.y += s.vy;
        s.vx *= 0.965; s.vy = s.vy * 0.965 + 0.045; // drag + a little gravity
        s.life -= 0.0125;
        ctx.globalAlpha = Math.max(0, s.life);
        ctx.strokeStyle = s.colour;
        ctx.lineWidth = 2 * s.life + 0.5;
        ctx.beginPath();
        ctx.moveTo(s.x - s.vx * 3, s.y - s.vy * 3); // short streak behind each spark
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      raf = t < showUntil || sparks.length ? requestAnimationFrame(frame) : 0;
    };

    const start = (card: HTMLElement) => {
      target = card;
      const now = performance.now();
      if (now < showUntil) return;
      showUntil = now + SHOW_MS;
      nextBurst = now;
      if (!raf) raf = requestAnimationFrame(frame);
    };

    // Fire when a Champion card is mostly in view in the rail (on load, or when the auto-glide reaches it)
    const io = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) start(e.target as HTMLElement);
    }, { root: railEl, threshold: 0.8 });
    cards.forEach(c => io.observe(c));
    const onEnter = (e: Event) => start(e.currentTarget as HTMLElement);
    cards.forEach(c => c.addEventListener('mouseenter', onEnter));

    return () => {
      io.disconnect();
      cards.forEach(c => c.removeEventListener('mouseenter', onEnter));
      cancelAnimationFrame(raf);
    };
  }, [rail]);

  return <canvas ref={canvasRef} className="lp-rail-fireworks" aria-hidden="true" />;
}
