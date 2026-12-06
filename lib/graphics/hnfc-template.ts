'use client';

// HNFC Template for tournament graphics: a light stadium backdrop with red and navy swooshes, the
// presenting sponsor and "PRESENTS" at the top, a drawn cup wordmark, a partner box and a red and
// cream date bar. All drawn in code, so the text stays editable.
import { drawContain, spaced } from '@/lib/share-card';

export type HnfcFormat = 'post' | 'story' | 'square';

export const HNFC_NAVY = '#16204B';
export const HNFC_RED = '#D81F26';
export const HNFC_CREST_URL = '/images/templates/hnfc-crest.png';

const SAIRA_FALLBACK = '"Saira", "Arial Black", Impact, sans-serif';
const MONT_FALLBACK = '"Montserrat", "Outfit", Arial, sans-serif';
const COND_FALLBACK = '"Open Sans", "Arial Narrow", Arial, sans-serif';

export interface HnfcFonts { display: string; sans: string; cond: string }

/** Saira (wordmark), Montserrat (sponsor name, ribbon) and condensed Open Sans (date bar), as next/font CSS variables */
export async function loadHnfcFonts(): Promise<HnfcFonts> {
  if (typeof document === 'undefined') return { display: SAIRA_FALLBACK, sans: MONT_FALLBACK, cond: COND_FALLBACK };
  const css = getComputedStyle(document.documentElement);
  const stack = (v: string, fb: string) => {
    const val = css.getPropertyValue(v).trim();
    return val ? `${val}, ${fb}` : fb;
  };
  const fonts = {
    display: stack('--font-saira', SAIRA_FALLBACK),
    sans: stack('--font-montserrat', MONT_FALLBACK),
    cond: stack('--font-open-sans', COND_FALLBACK),
  };
  await Promise.all(
    [`italic 900 80px ${fonts.display}`, `700 30px ${fonts.sans}`, `800 30px ${fonts.sans}`, `700 30px ${fonts.cond}`].map(f =>
      document.fonts?.load(f).catch(() => null),
    ),
  );
  return fonts;
}

const scaleFor = (format: HnfcFormat) => (format === 'story' ? 1.12 : format === 'square' ? 0.7 : 1);

// Same strokes every render, so the backdrop doesn't change between downloads
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** A tapered band: thin at (x0,y0), `width` thick near the end, bending through the control point */
function swoosh(
  ctx: CanvasRenderingContext2D,
  x0: number, y0: number, cx: number, cy: number, x1: number, y1: number,
  width: number, fill: string | CanvasGradient,
) {
  const nx = -(y1 - y0), ny = x1 - x0;
  const len = Math.hypot(nx, ny) || 1;
  const ox = (nx / len) * width, oy = (ny / len) * width;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(cx, cy, x1, y1);
  ctx.lineTo(x1 + ox, y1 + oy);
  ctx.quadraticCurveTo(cx + ox * 0.55, cy + oy * 0.55, x0, y0);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** A classic black-and-white ball */
export function drawHnfcBall(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, rot = -0.25) {
  ctx.save();
  const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
  g.addColorStop(0, '#FFFFFF');
  g.addColorStop(0.75, '#F1F3F7');
  g.addColorStop(1, '#C9CED8');
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.clip();
  const pent = (px: number, py: number, pr: number, a0: number) => {
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = a0 + (i * Math.PI * 2) / 5;
      const x = px + Math.cos(a) * pr, y = py + Math.sin(a) * pr;
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.closePath();
  };
  ctx.fillStyle = '#121624';
  ctx.strokeStyle = '#121624';
  ctx.lineWidth = Math.max(1.2, r * 0.045);
  const inner = r * 0.34;
  pent(cx, cy, inner, rot - Math.PI / 2);
  ctx.fill();
  for (let i = 0; i < 5; i++) {
    const a = rot - Math.PI / 2 + (i * Math.PI * 2) / 5;
    const vx = cx + Math.cos(a) * inner, vy = cy + Math.sin(a) * inner;
    const ox = cx + Math.cos(a) * r * 0.62, oy = cy + Math.sin(a) * r * 0.62;
    ctx.beginPath();
    ctx.moveTo(vx, vy);
    ctx.lineTo(ox, oy);
    ctx.stroke();
    pent(cx + Math.cos(a) * r * 0.98, cy + Math.sin(a) * r * 0.98, r * 0.36, a + Math.PI / 5);
    ctx.fill();
    // seams between neighbouring outer patches
    const b = a + Math.PI / 5;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(cx + Math.cos(b) * r * 0.7, cy + Math.sin(b) * r * 0.7);
    ctx.lineTo(cx + Math.cos(a + (Math.PI * 2) / 5) * r * 0.62, cy + Math.sin(a + (Math.PI * 2) / 5) * r * 0.62);
    ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(18,22,36,0.85)';
  ctx.lineWidth = Math.max(1.5, r * 0.05);
  ctx.stroke();
}

export const HNFC_ART_URLS = {
  topLeft: '/images/templates/hnfc-tl.png',
  net: '/images/templates/hnfc-net.png',
  bottomLeft: '/images/templates/hnfc-bl.png',
  bottomRight: '/images/templates/hnfc-br.png',
  grass: '/images/templates/hnfc-grass.png',
  wordmark: '/images/templates/hnfc-wordmark.png',
};
export type HnfcArt = Record<keyof typeof HNFC_ART_URLS, HTMLImageElement | null>;

// Corner art is cut from the HNFC Cup 2026 poster (1122px wide), so it keeps the poster's own swooshes and shine
const POSTER_W = 1122;
const BG = '#F9FAFE';

function drawArt(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, x: number, y: number, k: number, alignRight = false, alignBottom = false) {
  if (!img) return;
  const w = img.naturalWidth * k, h = img.naturalHeight * k;
  ctx.drawImage(img, alignRight ? x - w : x, alignBottom ? y - h : y, w, h);
}

/** Light backdrop with the poster's top-left swooshes, floodlight and stand, and its goal net on the right */
export function drawHnfcBackdrop(ctx: CanvasRenderingContext2D, W: number, H: number, art: HnfcArt) {
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);
  // faint brush strokes, the same every render
  const r = rng(2026);
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 50; i++) {
    const x = r() * W * 1.2 - W * 0.1, y = r() * H;
    const len = 120 + r() * 380;
    ctx.strokeStyle = r() > 0.5 ? `rgba(170,178,196,${0.03 + r() * 0.05})` : `rgba(255,255,255,${0.5 + r() * 0.4})`;
    ctx.lineWidth = 2 + r() * 12;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y - len * 0.42);
    ctx.stroke();
  }
  ctx.restore();
  const k = W / POSTER_W;
  drawArt(ctx, art.net, W, H * (520 / 1402), k, true);
  drawArt(ctx, art.topLeft, 0, 0, k);
}

/** The poster's grass strip, bottom-left swoosh and bottom-right swooshes + ball, standing on baseY */
export function drawHnfcBottomArt(ctx: CanvasRenderingContext2D, W: number, baseY: number, art: HnfcArt) {
  const k = W / POSTER_W;
  drawArt(ctx, art.grass, 0, baseY, k, false, true);
  drawArt(ctx, art.bottomLeft, 0, baseY, k, false, true);
  drawArt(ctx, art.bottomRight, W, baseY, k, true, true);
}

/** Gap the poster leaves between the date bar and the bottom of the grass */
export const hnfcDateBarGap = (W: number) => Math.round((1402 - 1336) * (W / POSTER_W));

/** "HNFC CUP" with speed lines and a flying ball, the year in red underneath. Returns its height. */
function drawWordmark(
  ctx: CanvasRenderingContext2D, cx: number, top: number, maxW: number, s: number,
  fonts: HnfcFonts, title: string, year: string,
): number {
  const text = (title || 'CUP').trim().toUpperCase();
  let px = Math.round(108 * s);
  ctx.font = `italic 900 ${px}px ${fonts.display}`;
  while (ctx.measureText(text).width > maxW && px > 30) {
    px -= 2;
    ctx.font = `italic 900 ${px}px ${fonts.display}`;
  }
  const k = px / 108; // everything follows the title size
  const tw = ctx.measureText(text).width;
  const ballR = 54 * k;
  const ballX = cx + tw * 0.5 - ballR * 0.9;
  const ballY = top + ballR + 6 * k;
  const baseY = top + 196 * k; // title baseline

  // speed lines towards the ball
  const lx = cx - tw * 0.36;
  swoosh(ctx, lx, top + 118 * k, cx - tw * 0.02, top + 46 * k, ballX - ballR * 0.7, top + 14 * k, 13 * k, HNFC_NAVY);
  swoosh(ctx, lx + 40 * k, top + 132 * k, cx + tw * 0.02, top + 70 * k, ballX - ballR * 0.95, top + 46 * k, 11 * k, HNFC_RED);
  swoosh(ctx, lx + 92 * k, top + 142 * k, cx + tw * 0.06, top + 96 * k, ballX - ballR * 0.98, top + 76 * k, 9 * k, HNFC_NAVY);
  swoosh(ctx, cx + tw * 0.02, top + 132 * k, cx + tw * 0.14, top + 112 * k, ballX - ballR * 0.85, top + 100 * k, 7 * k, HNFC_RED);
  drawHnfcBall(ctx, ballX, ballY, ballR);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = HNFC_NAVY;
  ctx.shadowColor = 'rgba(22,32,75,0.18)';
  ctx.shadowBlur = 8 * k;
  ctx.shadowOffsetY = 3 * k;
  ctx.fillText(text, cx, baseY);

  const yr = (year || '').trim();
  let h = baseY - top + 14 * k;
  if (yr) {
    const ypx = Math.round(84 * k);
    ctx.font = `italic 900 ${ypx}px ${fonts.display}`;
    const yw = ctx.measureText(yr).width;
    const yBase = baseY + 82 * k;
    ctx.fillStyle = HNFC_RED;
    ctx.fillText(yr, cx, yBase);
    ctx.shadowColor = 'transparent';
    // two lines each side of the year, thick at the year, thin outwards
    const mid = yBase - ypx * 0.36;
    const gap = 22 * k;
    const len1 = Math.min(tw * 0.34, 260 * k), len2 = len1 * 0.7;
    const line = (x0: number, x1: number, y: number, t: number) => {
      ctx.beginPath();
      ctx.moveTo(x0, y - t / 2);
      ctx.lineTo(x1, y - 1);
      ctx.lineTo(x1, y + 1);
      ctx.lineTo(x0, y + t / 2);
      ctx.closePath();
      ctx.fillStyle = HNFC_NAVY;
      ctx.fill();
    };
    line(cx - yw / 2 - gap, cx - yw / 2 - gap - len1, mid - 7 * k, 6 * k);
    line(cx - yw / 2 - gap - 10 * k, cx - yw / 2 - gap - len2, mid + 7 * k, 5 * k);
    line(cx + yw / 2 + gap, cx + yw / 2 + gap + len1, mid - 7 * k, 6 * k);
    line(cx + yw / 2 + gap + 10 * k, cx + yw / 2 + gap + len2, mid + 7 * k, 5 * k);
    h = yBase - top + 16 * k;
  }
  ctx.restore();
  return h;
}

export interface HnfcTopOpts {
  /** The poster's own HNFC CUP 2026 logo, used while the title and year are unchanged */
  wordmarkImg: HTMLImageElement | null;
  crestImg: HTMLImageElement | null;
  presenterImg: HTMLImageElement | null;
  presenterName: string;
  presents: string;
  title: string;
  year: string;
}

/** Crest top left, presenting sponsor logo + name + PRESENTS top centre, then the wordmark. Returns the bottom y. */
export function drawHnfcTopSection(
  ctx: CanvasRenderingContext2D, W: number, format: HnfcFormat, fonts: HnfcFonts, o: HnfcTopOpts,
): number {
  const s = scaleFor(format);
  const pad = 44 * s;
  let y = format === 'story' ? 64 : format === 'square' ? 22 : 30;

  const crestSz = (format === 'post' ? 136 : 150) * s;
  if (o.crestImg) drawContain(ctx, o.crestImg, pad + crestSz / 2, y + crestSz / 2, crestSz);

  const logoSz = (format === 'post' ? 124 : 150) * s;
  if (o.presenterImg) {
    ctx.save();
    ctx.shadowColor = 'rgba(22,32,75,0.18)';
    ctx.shadowBlur = 14 * s;
    drawContain(ctx, o.presenterImg, W / 2, y + logoSz / 2, logoSz);
    ctx.restore();
    y += logoSz + 14 * s;
  } else {
    y += 40 * s;
  }

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = HNFC_NAVY;
  const name = (o.presenterName || '').trim().toUpperCase();
  if (name) {
    let px = Math.round(30 * s);
    const maxW = W - (pad + crestSz + 16) * 2;
    ctx.font = `700 ${px}px ${fonts.sans}`;
    while (ctx.measureText(name).width > maxW && px > 14) {
      px -= 1;
      ctx.font = `700 ${px}px ${fonts.sans}`;
    }
    ctx.fillText(name, W / 2, y + px / 2);
    y += px + 14 * s;
  }
  const presents = (o.presents || '').trim().toUpperCase();
  if (presents) {
    const px = Math.round(17 * s);
    ctx.font = `800 ${px}px ${fonts.sans}`;
    spaced(ctx, px * 0.75);
    // letter spacing adds a gap after the last letter too; nudge it back to centre
    ctx.fillText(presents, W / 2 + px * 0.37, y + px / 2);
    spaced(ctx, 0);
    y += px + 8 * s;
  }
  ctx.restore();

  const k = s * (format === 'story' ? 1 : 0.84);
  const img = o.wordmarkImg;
  if (img && o.title.trim().toUpperCase() === 'HNFC CUP' && o.year.trim() === '2026') {
    // shortcut: exact poster logo for 2026 only; another title or year falls back to the drawn version
    const w = 590 * (W / 1122) * (format === 'story' ? 1.12 : format === 'square' ? 0.72 : 1), h = (w * img.naturalHeight) / img.naturalWidth;
    ctx.drawImage(img, (W - w) / 2, y + 4 * k, w, h);
    y += h + 18 * k;
  } else {
    y += drawWordmark(ctx, W / 2, y, W - pad * 2 - 120 * s, k, fonts, o.title, o.year);
  }
  return y;
}

/** Red date block + cream venue block, drawn with its bottom at `bottom`. Returns its height. */
export function drawHnfcDateBar(
  ctx: CanvasRenderingContext2D, W: number, bottom: number, format: HnfcFormat, fonts: HnfcFonts,
  date: string, venue: string,
): number {
  const d = (date || '').trim().toUpperCase(), v = (venue || '').trim().toUpperCase();
  if (!d && !v) return 0;
  const s = scaleFor(format);
  const k = W / POSTER_W;
  const h = 56 * s, x0 = 125 * k, x1 = 1000 * k, top = bottom - h, slant = 22 * s;
  ctx.save();
  // shrink the type until the date and the venue both fit their blocks
  // Open Sans squeezed sideways: canvas doesn't reliably apply a variable font's width axis
  const NARROW = 0.76;
  const tw = (t: string) => ctx.measureText(t).width * NARROW;
  let px = Math.round(34 * s);
  let dw = 0;
  for (; px > 14; px--) {
    ctx.font = `700 ${px}px ${fonts.cond}`;
    dw = d ? tw(d) + 56 * s : 0;
    if (dw <= (x1 - x0) * 0.45 && tw(v) <= x1 - x0 - dw - slant - 30 * s) break;
  }
  const say = (t: string, cx: number) => {
    ctx.save();
    ctx.translate(cx, top + h / 2 + 1);
    ctx.scale(NARROW, 1);
    ctx.fillText(t, 0, 0);
    ctx.restore();
  };
  ctx.shadowColor = 'rgba(22,32,75,0.18)';
  ctx.shadowBlur = 12 * s;
  ctx.shadowOffsetY = 4 * s;
  if (v) {
    ctx.beginPath();
    ctx.moveTo(x0 + dw - slant, top);
    ctx.lineTo(x1, top);
    ctx.lineTo(x1 - slant, bottom);
    ctx.lineTo(x0 + dw - slant * 2, bottom);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, '#FBE7C0');
    g.addColorStop(1, '#F2D49E');
    ctx.fillStyle = g;
    ctx.fill();
  }
  if (d) {
    ctx.beginPath();
    ctx.moveTo(x0, top);
    ctx.lineTo(x0 + dw, top);
    ctx.lineTo(x0 + dw - slant, bottom);
    ctx.lineTo(x0 + slant * 0.6, bottom);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, '#E52A2F');
    g.addColorStop(1, '#BC141B');
    ctx.fillStyle = g;
    ctx.fill();
  }
  ctx.shadowColor = 'transparent';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  if (d) {
    ctx.fillStyle = '#FFFFFF';
    say(d, x0 + dw / 2);
  }
  if (v) {
    ctx.fillStyle = HNFC_NAVY;
    const vx0 = x0 + dw, vx1 = x1 - slant;
    say(v, (vx0 + vx1) / 2);
  }
  ctx.restore();
  return h;
}
