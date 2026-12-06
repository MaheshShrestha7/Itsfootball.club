'use client';

// HNFC Template for tournament graphics: a light stadium backdrop with red and navy swooshes, the
// presenting sponsor and "PRESENTS" at the top, a drawn cup wordmark, a partner box and a red and
// cream date bar. All drawn in code, so the text stays editable.
import { drawContain, spaced } from '@/lib/share-card';

export type HnfcFormat = 'post' | 'story' | 'square';

export const HNFC_NAVY = '#16204B';
export const HNFC_RED = '#D81F26';
export const HNFC_CREST_URL = '/images/templates/hnfc-crest.png';

const KANIT_FALLBACK = '"Kanit", "Arial Black", Impact, sans-serif';
const MONT_FALLBACK = '"Montserrat", "Outfit", Arial, sans-serif';
const COND_FALLBACK = '"Open Sans", "Arial Narrow", Arial, sans-serif';

export interface HnfcFonts { display: string; sans: string; cond: string }

/** Kanit (cup logo), Montserrat (sponsor name) and condensed Open Sans (date bar), as next/font CSS variables */
export async function loadHnfcFonts(): Promise<HnfcFonts> {
  if (typeof document === 'undefined') return { display: KANIT_FALLBACK, sans: MONT_FALLBACK, cond: COND_FALLBACK };
  const css = getComputedStyle(document.documentElement);
  const stack = (v: string, fb: string) => {
    const val = css.getPropertyValue(v).trim();
    return val ? `${val}, ${fb}` : fb;
  };
  const fonts = {
    display: stack('--font-kanit', KANIT_FALLBACK),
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

export const HNFC_ART_URLS = {
  topLeft: '/images/templates/hnfc-tl.png',
  net: '/images/templates/hnfc-net.png',
  bottomLeft: '/images/templates/hnfc-bl.png',
  bottomRight: '/images/templates/hnfc-br.png',
  grass: '/images/templates/hnfc-grass.png',
  swoosh: '/images/templates/hnfc-swoosh.png',
  linesLeft: '/images/templates/hnfc-lines-l.png',
  linesRight: '/images/templates/hnfc-lines-r.png',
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

// Where the poster's logo puts things, in poster pixels: title cap height 83 with its top 103 under the
// top of the speed lines, year cap height 57 with its baseline 61 under the title's
const P = { swooshH: 103, titleCap: 83, yearCap: 57, yearDrop: 61, swooshRightIn: 39, lineTop: 13, lineGap: 5 };
const SLANT = Math.tan((6 * Math.PI) / 180);
// Kanit tuned to the poster: the title narrower, tighter and more slanted, the year a little wider
const TITLE_LOOK = { stretch: 0.9, spacing: -0.03, slant: SLANT };
const YEAR_LOOK = { stretch: 1.06, spacing: 0, slant: 0 };
type Look = typeof TITLE_LOOK;

/** Text drawn squeezed, extra-slanted and tight like the poster's lettering; returns its drawn width */
function logoText(ctx: CanvasRenderingContext2D, text: string, cx: number, baseline: number, px: number, font: string, color: string, look: Look, draw = true) {
  ctx.save();
  ctx.font = `italic 900 ${px}px ${font}`;
  spaced(ctx, look.spacing * px);
  const w = ctx.measureText(text).width * look.stretch;
  if (draw) {
    ctx.translate(cx, baseline);
    ctx.transform(look.stretch, 0, -look.slant, 1, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
  }
  ctx.restore();
  return w;
}

/** Cup logo: the poster's speed lines + ball and side lines, around editable title and year text. Returns its height. */
function drawWordmark(
  ctx: CanvasRenderingContext2D, cx: number, top: number, maxW: number, u: number,
  fonts: HnfcFonts, art: HnfcArt, title: string, year: string,
): number {
  const text = (title || '').trim().toUpperCase();
  const yr = (year || '').trim().toUpperCase();
  ctx.font = `italic 900 100px ${fonts.display}`;
  const capPerPx = (ctx.measureText('H').actualBoundingBoxAscent || 72) / 100;
  let tu = u; // text scale; drops below u only when a long title has to fit
  let px = (P.titleCap * tu) / capPerPx;
  let tw = logoText(ctx, text, 0, 0, px, fonts.display, '', TITLE_LOOK, false);
  if (tw > maxW) {
    tu *= maxW / tw;
    px *= maxW / tw;
    tw = maxW;
  }
  const titleTop = top + P.swooshH * u;
  const baseline = titleTop + P.titleCap * tu;
  if (art.swoosh) {
    const w = art.swoosh.naturalWidth / 2 * u, h = art.swoosh.naturalHeight / 2 * u;
    const right = Math.max(cx + tw / 2 - P.swooshRightIn * u, cx + w / 2);
    ctx.drawImage(art.swoosh, right - w, titleTop - h, w, h);
  }
  if (text) logoText(ctx, text, cx, baseline, px, fonts.display, HNFC_NAVY, TITLE_LOOK);
  let bottom = baseline + 10 * u;
  if (yr) {
    const ypx = (P.yearCap * tu) / capPerPx;
    const yBase = baseline + P.yearDrop * tu;
    const yw = logoText(ctx, yr, cx, yBase, ypx, fonts.display, HNFC_RED, YEAR_LOOK);
    const lineY = baseline + P.lineTop * tu;
    if (art.linesLeft) {
      const w = art.linesLeft.naturalWidth / 2 * tu, h = art.linesLeft.naturalHeight / 2 * tu;
      ctx.drawImage(art.linesLeft, cx - yw / 2 - P.lineGap * tu - w, lineY, w, h);
    }
    if (art.linesRight) {
      const w = art.linesRight.naturalWidth / 2 * tu, h = art.linesRight.naturalHeight / 2 * tu;
      ctx.drawImage(art.linesRight, cx + yw / 2 + P.lineGap * tu, lineY, w, h);
    }
    bottom = yBase + 8 * tu;
  }
  return bottom - top;
}

export interface HnfcTopOpts {
  art: HnfcArt;
  crestImg: HTMLImageElement | null;
  presenterImg: HTMLImageElement | null;
  presenterName: string;
  presents: string;
  title: string;
  year: string;
  /** Cup logo size, 1 = the poster's share of the width */
  logoScale: number;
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

  // same share of the width as the poster's logo (590 of 1122px)
  const u = (W / 1122) * (format === 'story' ? 1.12 : format === 'square' ? 0.72 : 1) * o.logoScale;
  y += drawWordmark(ctx, W / 2, y + 4 * u, W - pad * 2 - 40 * s, u, fonts, o.art, o.title, o.year) + 14 * u;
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
