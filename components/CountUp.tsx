'use client';

import { useEffect, useRef } from 'react';

/** A number that counts up from 0 when it first scrolls into view. The HTML holds the final number (no script, reduced motion) */
const fmt = (n: number) => n.toLocaleString('en-AU');

export default function CountUp({ value, delay = 0, duration = 700 }: { value: number; delay?: number; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !value || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    el.textContent = '0';
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now() + delay;
      const step = (t: number) => {
        const p = Math.min(1, Math.max(0, (t - t0) / duration));
        el.textContent = fmt(Math.round(value * (1 - Math.pow(1 - p, 3))));
        if (p < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); el.textContent = fmt(value); };
  }, [value, delay, duration]);
  return <span ref={ref}>{fmt(value)}</span>;
}
