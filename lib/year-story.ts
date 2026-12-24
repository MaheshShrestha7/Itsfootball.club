'use client';

// Draws the Year in review (lib/year-review.ts) on a canvas, one moment at a time: drawStoryCard(..., t)
// is the whole card t seconds in. The page plays it live and lib/year-video.ts records the same frames,
// so the video always matches the story. Slow, soft motion throughout.
import { loadImage } from '@/lib/share-card';
import { storyColours } from '@/lib/year-colours';
import { lampRows } from '@/lib/lamp-digits';
import type { YearCard, YearReview } from '@/lib/year-review';

export const STORY_W = 1080;
export const STORY_H = 1920;
/** How long the next card takes to fade in over the last one */
export const STORY_FADE = 0.55;
const PHOTO_SECS = 1.5;
/** When the video answers the top scorer question by itself */
const VIDEO_REVEAL = 3.4;

type Ctx = CanvasRenderingContext2D;
type Img = HTMLImageElement | HTMLCanvasElement;
type Rect = { x: number; y: number; w: number; h: number };

export interface StoryArt {
  review: YearReview;
  img: Map<string, Img>;
  head: string;
  body: string;
  club: string; deep: string; second: string;
  /** Photo screens: a tall photo fills one, two wide photos share one */
  screens: Img[][];
  halo: HTMLCanvasElement;
}
export interface StoryFrame {
  /** Canvas height for a 1080 wide story (phones are taller than 9:16) */
  h: number;
  /** Space kept free at the bottom of the last card for the page's buttons */
  foot?: number;
  /** When the top scorer was guessed (seconds into the card); undefined = not yet */
  revealAt?: number;
}

const INK = '#0F172A';
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => 1 - Math.pow(1 - clamp(x), 4);

/** Loads the pictures and fonts. A picture that can't be read is left out, never a broken frame. */
export async function loadStoryArt(review: YearReview): Promise<StoryArt> {
  const root = getComputedStyle(document.documentElement);
  const body = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';
  const outfit = root.getPropertyValue('--font-outfit').trim();
  const head = outfit ? `${outfit}, ${body}` : body;
  const urls = new Set<string>([review.club.logo]);
  for (const c of review.cards) {
    if ('photo' in c) urls.add(c.photo);
    if (c.id === 'photos') c.photos.forEach(p => urls.add(p));
    if (c.id === 'thanks') c.sponsors.forEach(s => urls.add(s.logo));
    if (c.id === 'best') { urls.add(c.homeLogo); urls.add(c.awayLogo); }
  }
  urls.delete('');
  const img = new Map<string, Img>();
  await Promise.all([
    ...[...urls].map(async u => { const i = await loadImage(u); if (i && i.naturalWidth) img.set(u, smaller(i)); }),
    ...[`900 80px ${head}`, `800 40px ${head}`, `600 24px ${body}`, `700 24px ${body}`, `500 24px ${body}`].map(f => document.fonts?.load(f).catch(() => null)),
  ]);
  const photos = review.cards.find(c => c.id === 'photos');
  return { review, img, head, body, ...storyColours(review.club.primary, review.club.secondary), screens: pairUp((photos?.id === 'photos' ? photos.photos : []).map(p => img.get(p)).filter((p): p is Img => !!p)), halo: haloDot() };
}

/** A phone photo is 4000px wide: scaled once here so every frame draws quickly */
function smaller(i: HTMLImageElement): Img {
  const k = Math.min(1, 2200 / Math.max(i.naturalWidth, i.naturalHeight));
  if (k === 1) return i;
  const c = document.createElement('canvas');
  c.width = Math.round(i.naturalWidth * k);
  c.height = Math.round(i.naturalHeight * k);
  c.getContext('2d')?.drawImage(i, 0, 0, c.width, c.height);
  return c;
}
const size = (i: Img) => ('naturalWidth' in i ? { w: i.naturalWidth, h: i.naturalHeight } : { w: i.width, h: i.height });
function pairUp(list: Img[]): Img[][] {
  const out: Img[][] = [];
  let wide: Img | null = null;
  for (const i of list) {
    const { w, h } = size(i);
    if (w / h < 1) out.push([i]);
    else if (wide) { out.push([wide, i]); wide = null; }
    else wide = i;
  }
  if (wide) out.push([wide]);
  return out;
}
function haloDot(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  if (x) {
    const g = x.createRadialGradient(32, 32, 8, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,184,28,.45)');
    g.addColorStop(1, 'rgba(255,184,28,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
  }
  return c;
}

/** Seconds each card stays on */
export function cardSeconds(c: YearCard, art: StoryArt): number {
  switch (c.id) {
    case 'cover': return 3.6;
    case 'quiz': return 6;
    case 'photos': return Math.max(4, art.screens.length * PHOTO_SECS + 0.9);
    case 'games': case 'goals': case 'cup': return 5.4;
    case 'best': case 'events': return 5;
    case 'share': return 4;
    default: return 4.6;
  }
}
/** Cards with a white ground: the page's controls turn dark on them */
export const isLightCard = (c: YearCard) => c.id === 'quiz' || c.id === 'thanks';

/** Where the quiz answers and the photos of the last card sit, so the page can put real buttons there */
export const quizRects = (h: number, n: number): Rect[] => {
  const e = unit(h), rh = 5.6 * e, gap = 0.7 * e;
  return Array.from({ length: n }, (_, k) => ({ x: 1.5 * e, y: h - 2.6 * e - (n - k) * rh - (n - 1 - k) * gap, w: STORY_W - 3 * e, h: rh }));
};
/** The story's type unit: everything is measured in it, so a short screen shrinks evenly */
const unit = (h: number) => Math.min(48, h * 0.026);

// ---------------------------------------------------------------- drawing helpers

function soft(ctx: Ctx, t: number, delay: number, dur: number, up: number, draw: () => void) {
  const a = ease((t - delay) / dur);
  if (a <= 0) return;
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.translate(0, (1 - a) * up);
  draw();
  ctx.restore();
}
function wrapLines(ctx: Ctx, text: string, w: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > w) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line);
  return out;
}
/** Lines of about the same length, so a title never leaves one short word behind */
function balanced(ctx: Ctx, text: string, w: number): string[] {
  const n = wrapLines(ctx, text, w).length;
  let best = wrapLines(ctx, text, w);
  for (let k = 0.95; k > 0.4 && n > 1; k -= 0.05) {
    const l = wrapLines(ctx, text, w * k);
    if (l.length > n || l.some(x => ctx.measureText(x).width > w)) break;
    best = l;
  }
  return best;
}
function fit(ctx: Ctx, text: string, w: number): string {
  if (ctx.measureText(text).width <= w) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > w) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}
function para(ctx: Ctx, text: string, x: number, y: number, w: number, lh: number, max = 6): number {
  let lines = wrapLines(ctx, text, w);
  if (lines.length > max) lines = [...lines.slice(0, max - 1), fit(ctx, lines.slice(max - 1).join(' '), w)];
  lines.forEach((l, k) => ctx.fillText(l, x, y + (k + 0.8) * lh));
  return y + lines.length * lh;
}
const box = (ctx: Ctx, r: Rect, rad: number, fill?: string | CanvasGradient) => {
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, r.h, rad);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
};
/** Like CSS background-size: cover, with a slow zoom and a focus point */
function cover(ctx: Ctx, i: Img, r: Rect, zoom = 1, fx = 0.5, fy = 0.45, rad = 0) {
  const { w, h } = size(i);
  const k = Math.max(r.w / w, r.h / h) * zoom;
  ctx.save();
  box(ctx, r, rad);
  ctx.clip();
  ctx.drawImage(i, r.x + (r.w - w * k) * fx, r.y + (r.h - h * k) * fy, w * k, h * k);
  ctx.restore();
}
function contain(ctx: Ctx, i: Img, r: Rect) {
  const { w, h } = size(i);
  const k = Math.min(r.w / w, r.h / h);
  ctx.drawImage(i, r.x + (r.w - w * k) / 2, r.y + (r.h - h * k) / 2, w * k, h * k);
}
const initials = (name: string) => {
  const words = name.split(/\s+/).filter(w => /[a-z0-9]/i.test(w));
  return (words.length > 1 ? words.map(w => w[0]).join('') : name.slice(0, 3)).slice(0, 3).toUpperCase();
};
function crest(ctx: Ctx, art: StoryArt, url: string, name: string, cx: number, cy: number, r: number) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, 7);
  ctx.fillStyle = '#fff';
  ctx.fill();
  const i = art.img.get(url);
  if (i) {
    ctx.clip();
    contain(ctx, i, { x: cx - r * 0.86, y: cy - r * 0.86, w: r * 1.72, h: r * 1.72 });
  } else {
    ctx.fillStyle = art.deep;
    ctx.font = `800 ${r * 0.72}px ${art.head}`;
    ctx.textAlign = 'center';
    ctx.fillText(initials(name), cx, cy + r * 0.26);
  }
  ctx.restore();
}

const path = (d: string) => new Path2D(d);
const SHIRT = { body: 'M66 14 22 36 2 88l34 14 8-20v118q56 12 112 0V82l8 20 34-14-20-52-44-22q-34 20-68 0Z', fold: 'M44 82v118q12 2.600 24 4L58 60Z', neck: 'M66 14q34 20 68 0l-6-3q-28 14-56 0Z', cuffs: 'm2 88 34 14 3-8L5 80ZM198 88l-34 14-3-8 34-14Z' };
/** A shirt 200 x 210, drawn w wide from its hanger point (cx, y) */
function shirt(ctx: Ctx, art: StoryArt, cx: number, y: number, w: number, o: { body: string; ink: string; trim: string; name?: string; number?: string }) {
  ctx.save();
  ctx.translate(cx - w / 2, y);
  ctx.scale(w / 200, w / 200);
  ctx.fillStyle = o.body; ctx.fill(path(SHIRT.body));
  ctx.fillStyle = 'rgba(15,23,42,.08)'; ctx.fill(path(SHIRT.fold));
  ctx.fillStyle = o.trim; ctx.fill(path(SHIRT.neck)); ctx.fill(path(SHIRT.cuffs));
  ctx.fillStyle = o.ink;
  ctx.textAlign = 'center';
  if (o.name) {
    let px = 22;
    do { ctx.font = `800 ${px}px ${art.head}`; px -= 1; } while (px > 9 && ctx.measureText(o.name).width > 100);
    ctx.fillText(o.name, 100, 66);
  }
  if (o.number) { ctx.font = `900 92px ${art.head}`; ctx.fillText(o.number, 100, 156); }
  ctx.restore();
}
const BALL = { mid: 'M0-8 7.600-2.500 4.700 6.500h-9.400L-7.600-2.500Z', lines: 'M0-8V-19M7.600-2.500l10.500-3.500M4.700 6.500l6.500 9M-4.700 6.500l-6.500 9M-7.600-2.500l-10.500-3.500', edge: 'M-6-19q6-2 12 0l-6 5ZM18.500-7q1.500 6-.5 12l-4-6ZM-18.500-7q-1.500 6 .5 12l4-6ZM8 18q3-1.600 5.500-4l-6 .5ZM-8 18q-3-1.600-5.500-4l6 .5Z' };
function ball(ctx: Ctx, x: number, y: number, r: number, turn: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale(r / 20, r / 20);
  ctx.beginPath(); ctx.arc(0, 0, 20, 0, 7); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(15,23,42,.35)'; ctx.stroke();
  ctx.fillStyle = INK; ctx.fill(path(BALL.mid)); ctx.fill(path(BALL.edge));
  ctx.lineWidth = 2.2; ctx.strokeStyle = INK; ctx.stroke(path(BALL.lines));
  ctx.restore();
}

/** A score or number in the match page's lamps, centred on cx. l = one lamp's width */
function lamps(ctx: Ctx, art: StoryArt, text: string, cx: number, y: number, l: number, t: number) {
  const step = l * 1.28;
  const glyphs = [...text].map(lampRows).filter(r => r.length);
  const wide = glyphs.reduce((a, r) => a + r[0].length * step, 0) - l * 0.28 * glyphs.length + (glyphs.length - 1) * l * 1.6;
  let x = cx - wide / 2;
  for (const rows of glyphs) {
    rows.forEach((row, r) => [...row].forEach((bit, k) => {
      const px = x + k * step + l / 2, py = y + r * step + l / 2;
      const on = bit === '1' ? clamp((t - 0.6 - (((r * row.length + k) * 37) % 600) / 420) / 1.2) : 0;
      if (on > 0.3) ctx.drawImage(art.halo, px - l * 1.3, py - l * 1.3, l * 2.6, l * 2.6);
      ctx.beginPath();
      ctx.arc(px, py, l / 2, 0, 7);
      ctx.fillStyle = on <= 0 ? 'rgba(255,184,28,.1)' : on < 0.5 ? `rgba(255,246,214,${0.1 + on * 1.8})` : '#FFB81C';
      ctx.fill();
    }));
    x += rows[0].length * step - l * 0.28 + l * 1.6;
  }
}
const LAMP_H = 7 * 1.28 - 0.28;
function boardBox(ctx: Ctx, r: Rect, e: number) {
  box(ctx, r, 0.9 * e, '#1B222C');
  const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
  g.addColorStop(0, '#0C1118'); g.addColorStop(1, '#07090C');
  box(ctx, { x: r.x + 0.35 * e, y: r.y + 0.35 * e, w: r.w - 0.7 * e, h: r.h - 0.7 * e }, 0.6 * e, g);
}
function pitchStripes(ctx: Ctx, r: Rect, n: number, across: boolean) {
  for (let k = 0; k < n; k++) {
    ctx.fillStyle = k % 2 ? '#1b7343' : '#17653a';
    if (across) ctx.fillRect(r.x + (r.w * k) / n, r.y, r.w / n + 1, r.h);
    else ctx.fillRect(r.x, r.y + (r.h * k) / n, r.w, r.h / n + 1);
  }
}

// ---------------------------------------------------------------- the cards

export function drawStoryCard(ctx: Ctx, art: StoryArt, c: YearCard, t: number, f: StoryFrame) {
  const H = f.h, W = STORY_W, e = unit(H), pad = 1.5 * e, wide = W - 2 * pad;
  const light = isLightCard(c);
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  const flat = (colour: string) => { ctx.fillStyle = colour; ctx.fillRect(0, 0, W, H); };
  const kit = () => {
    const g = ctx.createLinearGradient(0, 0, W * 0.18, H);
    g.addColorStop(0, art.club); g.addColorStop(1, art.deep);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  };
  /** Title and the line under it; gives back where the next thing can start */
  const heading = (title: string, sub = '', y = 5.2 * e): number => {
    let px = 2.45 * e;
    ctx.font = `900 ${px}px ${art.head}`;
    let lines = balanced(ctx, title, wide);
    while ((lines.length > 3 || lines.some(l => ctx.measureText(l).width > wide)) && px > 1.4 * e) {
      px *= 0.93;
      ctx.font = `900 ${px}px ${art.head}`;
      lines = balanced(ctx, title, wide);
    }
    const font = ctx.font, ink = light ? INK : '#fff';
    soft(ctx, t, 0.15, 1.5, 0.8 * e, () => {
      ctx.font = font; ctx.fillStyle = ink;
      lines.forEach((l, k) => ctx.fillText(l, pad, y + (k + 0.86) * px * 1.08));
    });
    let end = y + lines.length * px * 1.08;
    if (sub) {
      const top = end + 0.6 * e;
      ctx.font = `500 ${1.05 * e}px ${art.body}`;
      end = top + Math.min(4, wrapLines(ctx, sub, wide).length) * 1.45 * e;
      soft(ctx, t, 0.45, 1.5, 0.8 * e, () => { ctx.font = `500 ${1.05 * e}px ${art.body}`; ctx.fillStyle = ink; para(ctx, sub, pad, top, wide, 1.45 * e, 4); });
    }
    return end;
  };
  /** Rows with a white badge, stacked up from the bottom */
  const rows = (list: { badge: string; text: string; small?: string; end?: string }[]): number => {
    const rh = 3.1 * e, gap = 0.4 * e, top = H - 2 * e - list.length * rh - (list.length - 1) * gap;
    list.forEach((r, k) => soft(ctx, t, 1.1 + k * 0.28, 1.4, 0.8 * e, () => {
      const y = top + k * (rh + gap);
      box(ctx, { x: pad, y, w: wide, h: rh }, 0.7 * e, 'rgba(255,255,255,.14)');
      box(ctx, { x: pad + 0.45 * e, y: y + 0.45 * e, w: 4.1 * e, h: rh - 0.9 * e }, 0.45 * e, '#fff');
      ctx.fillStyle = art.deep; ctx.textAlign = 'center'; ctx.font = `800 ${1.05 * e}px ${art.head}`;
      ctx.fillText(fit(ctx, r.badge, 3.8 * e), pad + 2.5 * e, y + rh / 2 + 0.36 * e);
      ctx.fillStyle = '#fff';
      if (r.end) { ctx.textAlign = 'right'; ctx.font = `800 ${1.2 * e}px ${art.head}`; ctx.fillText(r.end, pad + wide - 0.9 * e, y + rh / 2 + 0.42 * e); }
      ctx.textAlign = 'left';
      const tw = wide - 5.4 * e - (r.end ? 2.4 * e : 0.8 * e), tx = pad + 5.4 * e;
      ctx.font = `600 ${0.96 * e}px ${art.body}`;
      if (r.small) {
        ctx.fillText(fit(ctx, r.text, tw), tx, y + 1.42 * e);
        ctx.font = `500 ${0.84 * e}px ${art.body}`; ctx.fillText(fit(ctx, r.small, tw), tx, y + 2.5 * e);
      } else {
        const l = wrapLines(ctx, r.text, tw);
        if (l.length > 1) { ctx.fillText(l[0], tx, y + 1.38 * e); ctx.fillText(fit(ctx, l.slice(1).join(' '), tw), tx, y + 2.5 * e); }
        else ctx.fillText(fit(ctx, r.text, tw), tx, y + rh / 2 + 0.34 * e);
      }
    }));
    return top;
  };

  switch (c.id) {
    case 'cover': {
      kit();
      const photo = art.img.get(c.photo);
      soft(ctx, t, 0.15, 1.5, 0.8 * e, () => { ctx.fillStyle = '#fff'; ctx.font = `900 ${1.75 * e}px ${art.head}`; ctx.fillText('That was our', pad, 6.8 * e); });
      soft(ctx, t, 0.3, 2.2, 0.8 * e, () => {
        ctx.fillStyle = '#fff';
        let px = 9.4 * e;
        do { ctx.font = `900 ${px}px ${art.head}`; px *= 0.97; } while (ctx.measureText(String(art.review.year)).width > wide + 0.4 * e);
        ctx.fillText(String(art.review.year), pad - 0.35 * e, 7.8 * e + px * 0.74);
      });
      const top = H * 0.53;
      if (photo) {
        cover(ctx, photo, { x: 0, y: top, w: W, h: H - top }, 1.12 + t * 0.02, 0.5 + 0.12 - t * 0.05, 0.55);
        ctx.fillStyle = art.second; ctx.fillRect(0, top - 0.7 * e, W, 0.7 * e);
      } else {
        const r = Math.min(W * 0.3, (H - top) * 0.36);
        soft(ctx, t, 0.6, 2, e, () => crest(ctx, art, art.review.club.logo, art.review.club.short, W / 2, top + (H - top) * 0.44, r));
      }
      break;
    }
    case 'games': {
      kit();
      const y = heading(c.title);
      const list = rows(c.rows.map(r => ({ badge: r.badge, text: r.text, end: r.n === null ? undefined : String(r.n) })));
      const subH = c.sub ? 2.4 * e : 0;
      const text = String(c.n), l = Math.min(0.8 * e, (wide - 3 * e) / (text.length * 8.6));
      const bh = Math.min(l * LAMP_H + 3.2 * e, list - y - subH - 2 * e);
      const by = y + (list - y - subH - bh) / 2;
      const s = 0.95 + clamp(t / 5.4) * 0.07;
      ctx.save();
      ctx.translate(W / 2, by + bh / 2); ctx.scale(s, s); ctx.translate(-W / 2, -(by + bh / 2));
      boardBox(ctx, { x: pad, y: by, w: wide, h: bh }, e);
      const ll = Math.min(l, (bh - 1.6 * e) / LAMP_H);
      lamps(ctx, art, text, W / 2, by + (bh - ll * LAMP_H) / 2, ll, t);
      ctx.restore();
      if (c.sub) soft(ctx, t, 0.8, 1.5, 0.8 * e, () => { ctx.fillStyle = '#fff'; ctx.font = `500 ${1.05 * e}px ${art.body}`; ctx.fillText(c.sub, pad, list - 1.1 * e); });
      break;
    }
    case 'goals': {
      flat(art.second);
      const after = heading(c.title, c.sub);
      // The goal in the mockup's 360 x 330 drawing, standing on the grass at the bottom
      const k = Math.min(W / 360, (H - after - 2 * e) / 290), ox = (W - 360 * k) / 2, oy = H - 334 * k;
      ctx.fillStyle = '#1b7343'; ctx.fillRect(0, oy + 244 * k, W, H);
      ctx.fillStyle = '#17653a'; ctx.fillRect(0, oy + 292 * k, W, H);
      ctx.save();
      ctx.translate(ox, oy); ctx.scale(k, k);
      ctx.beginPath();
      for (let x = 20; x <= 340; x += 16) { ctx.moveTo(x, 70); ctx.lineTo(40 + (x - 20) * 0.875, 250); }
      for (let y = 70; y <= 250; y += 15) { ctx.moveTo(20 + (y - 70) * 0.11, y); ctx.lineTo(340 - (y - 70) * 0.11, y); }
      ctx.lineWidth = 1.3; ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(16, 286); ctx.lineTo(16, 66); ctx.lineTo(344, 66); ctx.lineTo(344, 286);
      ctx.lineWidth = 9; ctx.lineJoin = 'round'; ctx.strokeStyle = '#fff'; ctx.stroke();
      const spots = [[62, 262], [106, 266], [150, 262], [196, 266], [240, 262], [286, 266], [88, 226], [172, 226], [260, 226], [214, 190]].slice(0, c.n);
      spots.forEach(([x, y], n) => {
        const p = (t - 0.4 - n * 0.24) / 1.5;
        if (p <= 0) return;
        const drop = p < 0.72 ? Math.pow(p / 0.72, 2) - 1 : p < 1 ? -0.045 * Math.sin(((p - 0.72) / 0.28) * Math.PI) : 0;
        if (p >= 0.72) { ctx.beginPath(); ctx.ellipse(x, y + 20, 16, 3.6, 0, 0, 7); ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fill(); }
        ball(ctx, x, y + drop * 640, 20, n * 0.82 + Math.min(0, drop) * 2);
      });
      ctx.restore();
      break;
    }
    case 'quiz': {
      flat('#fff');
      const open = f.revealAt !== undefined && t >= f.revealAt;
      const y = heading('Who scored the most?');
      soft(ctx, open ? t - f.revealAt! : t, open ? 0 : 0.45, open ? 0.8 : 1.5, open ? 0 : 0.8 * e, () => {
        ctx.fillStyle = INK; ctx.font = `600 ${1.05 * e}px ${art.body}`;
        para(ctx, open ? c.answer : 'Take a guess.', pad, y + 0.7 * e, wide, 1.45 * e, 3);
      });
      const most = Math.max(...c.options.map(o => o.goals));
      quizRects(H, c.options.length).forEach((r, k) => soft(ctx, t, 0.5 + k * 0.22, 1.4, 0.8 * e, () => {
        const o = c.options[k], win = open && o.goals === most;
        box(ctx, r, e, win ? art.club : '#EEF2F8');
        const sw = 3.9 * e;
        shirt(ctx, art, r.x + 0.8 * e + sw / 2, r.y + (r.h - sw * 1.05) / 2, sw, { body: win ? '#fff' : art.club, ink: '#fff', trim: art.second });
        ctx.fillStyle = win ? '#fff' : open ? '#64748B' : INK;
        ctx.font = `800 ${1.35 * e}px ${art.head}`;
        ctx.fillText(fit(ctx, o.name, r.w - 9 * e), r.x + 5.6 * e, r.y + r.h / 2 + 0.46 * e);
        if (open) { ctx.textAlign = 'right'; ctx.font = `900 ${2 * e}px ${art.head}`; ctx.fillText(String(o.goals), r.x + r.w - 1.2 * e, r.y + r.h / 2 + 0.7 * e); }
      }));
      break;
    }
    case 'best': {
      flat('#0a1424');
      for (const x of [0, W]) {
        const g = ctx.createRadialGradient(x, H * 0.2, 0, x, H * 0.2, W * 0.62);
        g.addColorStop(0, 'rgba(255,255,255,.2)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      }
      const gy = H * 0.64;
      pitchStripes(ctx, { x: 0, y: gy, w: W, h: H - gy }, 8, true);
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.moveTo(W * 0.89, gy); ctx.arc(W / 2, gy, W * 0.39, 0, Math.PI); ctx.stroke();
      const y = heading('The one we’ll talk about', c.sub);
      const list = c.scorers.length ? c.scorers.length * 1.75 * e + 1.3 * e : 0;
      const bh = 9.6 * e + list, by = Math.max(y + 1.2 * e, y + (H - y - bh) * 0.42);
      const s = 0.95 + clamp(t / 5) * 0.07;
      ctx.translate(W / 2, by + bh / 2); ctx.scale(s, s); ctx.translate(-W / 2, -(by + bh / 2));
      boardBox(ctx, { x: pad, y: by, w: wide, h: bh }, e);
      const side = (name: string, logo: string, cx: number) => {
        crest(ctx, art, logo, name, cx, by + 3.4 * e, 1.9 * e);
        ctx.fillStyle = '#F5F7FA'; ctx.textAlign = 'center'; ctx.font = `700 ${0.84 * e}px ${art.body}`;
        const l = wrapLines(ctx, name, 6 * e);
        fitLines(ctx, l, 6 * e).forEach((x, k) => ctx.fillText(x, cx, by + 6.7 * e + k * 1.05 * e));
      };
      side(c.home, c.homeLogo, pad + 3.9 * e);
      side(c.away, c.awayLogo, W - pad - 3.9 * e);
      const l = Math.min(0.36 * e, (wide - 15.5 * e) / (c.score.length * 8.2 * 1.05));
      lamps(ctx, art, c.score, W / 2, by + 3.4 * e - (l * LAMP_H) / 2, l, t);
      if (list) {
        ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(pad + 0.35 * e, by + 9.1 * e, wide - 0.7 * e, 2);
        c.scorers.forEach((g, k) => soft(ctx, t, 1.4 + k * 0.25, 1.2, 0.5 * e, () => {
          const ly = by + 10.8 * e + k * 1.75 * e;
          ctx.font = `600 ${0.98 * e}px ${art.body}`; ctx.fillStyle = '#F5F7FA'; ctx.textAlign = 'left'; ctx.fillText(fit(ctx, g.name, wide - 7 * e), pad + 1.4 * e, ly);
          ctx.font = `700 ${0.98 * e}px ${art.body}`; ctx.fillStyle = '#FFB81C'; ctx.textAlign = 'right'; ctx.fillText(g.min, W - pad - 1.4 * e, ly);
        }));
      }
      break;
    }
    case 'ever': {
      kit();
      const y = heading(c.title, c.sub);
      const n = c.players.length;
      const w = W * (n === 1 ? 0.78 : 0.56), rail = Math.min(H * 0.42, H - w * (n === 3 ? 1.55 : 1.15)) ;
      const ry = Math.max(rail, y + 1.6 * e);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, ry, W, 0.55 * e);
      const at = n === 1 ? [[0.5, 0]] : n === 2 ? [[0.27, 0], [0.73, 0]] : [[0.22, 0], [0.78, 0], [0.5, 0.4]];
      c.players.forEach((p, k) => {
        const [fx, down] = at[k];
        const a = clamp((t - k * 0.16) / 4.4);
        ctx.save();
        ctx.translate(W * fx, ry + 0.2 * e);
        ctx.rotate(0.19 * Math.exp(-3.4 * a) * Math.cos(a * 13) * (1 - a));
        shirt(ctx, art, 0, down * w * 1.05 - 0.04 * w, w, { body: '#fff', ink: art.deep, trim: k === 2 ? art.second : art.club, name: p.name.toUpperCase(), number: p.number });
        ctx.restore();
      });
      break;
    }
    case 'cup': {
      flat(art.second);
      const y = heading(c.title, c.sub);
      const photo = art.img.get(c.photo);
      ctx.font = `500 ${0.94 * e}px ${art.body}`;
      const noteLines = c.note ? Math.min(4, wrapLines(ctx, c.note, wide - 2.4 * e).length) : 0;
      const rh = (c.result ? 4.9 * e : 0.8 * e) + (noteLines ? noteLines * 1.35 * e + 1 * e : 0);
      const has = !!c.result || noteLines > 0;
      const ry = photo ? H - 2 * e - rh : y + (H - y - rh) / 2;
      const r = { x: 0, y: y + 1.1 * e, w: W, h: (has ? ry + 1.2 * e : H) - y - 1.1 * e };
      if (photo) cover(ctx, photo, r, 1 + t * 0.035, 0.5, 0.42);
      if (has) soft(ctx, t, 1.3, 1.6, 0.8 * e, () => {
        box(ctx, { x: pad, y: ry, w: wide, h: rh }, e, '#fff');
        const line = (name: string, score: string, ly: number, win: boolean) => {
          ctx.fillStyle = win ? INK : '#64748B'; ctx.font = `${win ? 800 : 700} ${1.25 * e}px ${art.head}`;
          ctx.textAlign = 'right'; ctx.fillText(score, W - pad - 1.2 * e, ly);
          ctx.textAlign = 'left'; ctx.fillText(fit(ctx, name, wide - 3.4 * e - ctx.measureText(score).width), pad + 1.2 * e, ly);
        };
        let ny = ry + 0.9 * e;
        if (c.result) {
          line(c.result.winner, c.result.ws, ry + 1.95 * e, true);
          line(c.result.loser, c.result.ls, ry + 4 * e, false);
          ctx.fillStyle = '#dbe2ec'; if (noteLines) ctx.fillRect(pad + 1.2 * e, ry + 4.75 * e, wide - 2.4 * e, 2);
          ny = ry + 5.15 * e;
        }
        ctx.fillStyle = INK; ctx.font = `500 ${0.94 * e}px ${art.body}`;
        if (noteLines) para(ctx, c.note, pad + 1.2 * e, ny, wide - 2.4 * e, 1.35 * e, 4);
      });
      break;
    }
    case 'events': {
      kit();
      const y = heading(c.title);
      const photo = art.img.get(c.photo);
      const n = c.rows.length, top = H - 2 * e - n * 3.1 * e - (n - 1) * 0.4 * e;
      if (photo) cover(ctx, photo, { x: 0, y: y + 1.1 * e, w: W, h: top - y - 2.2 * e }, 1 + t * 0.035, 0.5, 0.45);
      else crest(ctx, art, art.review.club.logo, art.review.club.short, W / 2, (y + top) / 2, Math.min(W * 0.2, (top - y) * 0.34));
      rows(c.rows.map(r => ({ badge: r.badge, text: r.name, small: r.place || undefined })));
      break;
    }
    case 'training': {
      pitchStripes(ctx, { x: 0, y: 0, w: W, h: H }, 8, false);
      const y = heading(c.title, c.sub);
      const cell = (wide - 2 * e) / 7, weeks = Math.ceil((c.first + c.days) / 7);
      const full = 5.8 * e + weeks * cell, k = Math.min(1, (H - y - 2.6 * e) / full), bh = full;
      soft(ctx, t, 0.5, 1.8, 0.8 * e, () => {
        ctx.translate(W / 2, y + (H - y) / 2); ctx.scale(k, k); ctx.translate(-W / 2, -bh / 2);
        box(ctx, { x: pad, y: 0, w: wide, h: bh }, 1.1 * e, '#fff');
        ctx.fillStyle = INK; ctx.font = `900 ${1.6 * e}px ${art.head}`; ctx.fillText(c.month, pad + 1.3 * e, 2.5 * e);
        ctx.textAlign = 'center';
        ctx.font = `600 ${0.88 * e}px ${art.body}`; ctx.fillStyle = '#475569';
        [...'MTWTFSS'].forEach((d, n) => ctx.fillText(d, pad + e + cell * (n + 0.5), 4.5 * e));
        for (let d = 1; d <= c.days; d++) {
          const at = c.first + d - 1, cx = pad + e + cell * ((at % 7) + 0.5), cy = 5 * e + cell * (Math.floor(at / 7) + 0.5);
          const held = c.held.indexOf(d);
          const a = held < 0 ? 0 : ease((t - 1.5 - Math.min(held, 8) * 0.3) / 1.4);
          if (a < 0.5) {
            const due = c.due.includes(d);
            ctx.fillStyle = due ? '#17653a' : INK; ctx.font = `${due ? 800 : 600} ${1.02 * e}px ${art.body}`;
            ctx.fillText(String(d), cx, cy + 0.36 * e);
            if (due) { ctx.save(); ctx.setLineDash([0.32 * e, 0.24 * e]); ctx.lineWidth = 0.15 * e; ctx.strokeStyle = '#17653a'; ctx.beginPath(); ctx.arc(cx, cy, cell * 0.42, 0, 7); ctx.stroke(); ctx.restore(); }
          }
          if (a > 0) ball(ctx, cx, cy, cell * 0.44 * a, (a - 1) * 3.4);
        }
      });
      break;
    }
    case 'photos': {
      flat('#07090C');
      art.screens.forEach((screen, k) => {
        const at = t - k * PHOTO_SECS;
        if (at <= 0 && k > 0) return;
        if (k < art.screens.length - 1 && at > PHOTO_SECS + 0.7) return;
        ctx.save();
        ctx.globalAlpha *= k ? clamp(at / 0.6) : 1;
        const part = H / screen.length;
        screen.forEach((p, n) => cover(ctx, p, { x: 0, y: n * part, w: W, h: part }, 1.01 + Math.max(0, at) * 0.035, 0.5, 0.4));
        if (screen.length > 1) { ctx.fillStyle = '#fff'; ctx.fillRect(0, part - 0.12 * e, W, 0.24 * e); }
        ctx.restore();
      });
      const g = ctx.createLinearGradient(0, H - 16 * e, 0, H);
      g.addColorStop(0, 'rgba(4,8,16,0)'); g.addColorStop(0.6, 'rgba(4,8,16,.88)'); g.addColorStop(1, 'rgba(4,8,16,.92)');
      ctx.fillStyle = g; ctx.fillRect(0, H - 16 * e, W, 16 * e);
      const s = ctx.createLinearGradient(0, 0, 0, 7 * e);
      s.addColorStop(0, 'rgba(4,8,16,.7)'); s.addColorStop(1, 'rgba(4,8,16,0)');
      ctx.fillStyle = s; ctx.fillRect(0, 0, W, 7 * e);
      // Album names wrap on to a second row
      ctx.font = `600 ${0.88 * e}px ${art.body}`;
      const chips: { x: number; y: number; w: number; text: string }[] = [];
      let x = pad, row = 0;
      for (const a of c.albums) {
        const text = fit(ctx, a, wide - 1.2 * e), w = ctx.measureText(text).width + 1.2 * e;
        if (x > pad && x + w > pad + wide) { x = pad; row += 1; }
        chips.push({ x, y: row, w, text });
        x += w + 0.4 * e;
      }
      const chipTop = H - 2 * e - (c.albums.length ? (row + 1) * 2.1 * e : 0);
      heading('The year in photos', '', chipTop - 6 * e);
      soft(ctx, t, 0.6, 1.5, 0.8 * e, () => {
        ctx.font = `600 ${0.88 * e}px ${art.body}`;
        for (const q of chips) {
          box(ctx, { x: q.x, y: chipTop + q.y * 2.1 * e, w: q.w, h: 1.7 * e }, 0.5 * e, 'rgba(255,255,255,.2)');
          ctx.fillStyle = '#fff'; ctx.fillText(q.text, q.x + 0.6 * e, chipTop + q.y * 2.1 * e + 1.16 * e);
        }
      });
      break;
    }
    case 'thanks': {
      flat('#fff');
      const y = heading('Thank you to our sponsors') + 1.4 * e;
      const top = c.sponsors.some(s => s.top) && c.sponsors.some(s => !s.top) ? c.sponsors.filter(s => s.top) : [];
      const rest = c.sponsors.filter(s => !top.includes(s));
      // The biggest sponsors get a row each (two to a row past three), the others three to a row
      const line = (list: typeof rest, per: number) => Array.from({ length: Math.ceil(list.length / per) }, (_, k) => list.slice(k * per, (k + 1) * per));
      const grid = [...line(top, top.length > 3 ? 2 : 1), ...line(rest, rest.length <= 3 && !top.length ? 1 : rest.length <= 4 && !top.length ? 2 : 3)];
      const gap = 0.7 * e, rh = Math.min(8.6 * e, (H - 2 * e - y - (grid.length - 1) * gap) / grid.length);
      let k = 0;
      grid.forEach((r, n) => {
        const w = (wide - (r.length - 1) * gap) / r.length;
        r.forEach((s, m) => soft(ctx, t, 0.4 + k++ * 0.2, 1.4, 0.8 * e, () => {
          const q = { x: pad + m * (w + gap), y: y + n * (rh + gap), w, h: rh };
          box(ctx, q, 0.7 * e, '#fff'); ctx.lineWidth = 2; ctx.strokeStyle = '#d6deea'; ctx.stroke();
          const logo = art.img.get(s.logo), inset = 0.6 * e;
          if (logo) contain(ctx, logo, { x: q.x + inset, y: q.y + inset, w: w - 2 * inset, h: rh - 2 * inset });
          else {
            ctx.fillStyle = INK; ctx.textAlign = 'center'; const px = (r.length > 1 ? 0.95 : 1.4) * e; ctx.font = `800 ${px}px ${art.head}`;
            const l = fitLines(ctx, wrapLines(ctx, s.name, w - 2 * inset), w - 2 * inset, 3);
            l.forEach((x, j) => ctx.fillText(x, q.x + w / 2, q.y + rh / 2 + (j - (l.length - 1) / 2) * px * 1.15 + px * 0.35));
          }
        }));
      });
      break;
    }
    case 'share': {
      flat('#07090C');
      const nextOn = !!c.next && new Date(c.next.at).getTime() > Date.now();
      ctx.font = `500 ${0.98 * e}px ${art.body}`;
      const nl = nextOn ? wrapLines(ctx, c.next!.text, wide).slice(0, 2) : [];
      const bottom = H - (f.foot || 2 * e) - (nl.length ? nl.length * 1.4 * e + 0.9 * e : 0);
      soft(ctx, t, 0, 2, 0.8 * e, () => {
        const r = { x: pad, y: 4.6 * e, w: wide, h: bottom - 4.6 * e };
        const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
        g.addColorStop(0, art.club); g.addColorStop(1, art.deep);
        box(ctx, r, 1.1 * e, g);
        ctx.save(); ctx.clip();
        let px = 1.8 * e;
        ctx.font = `900 ${px}px ${art.head}`;
        let lines = balanced(ctx, c.title, wide - 2.2 * e);
        while (lines.length > 2 && px > e) { px *= 0.93; ctx.font = `900 ${px}px ${art.head}`; lines = balanced(ctx, c.title, wide - 2.2 * e); }
        const font = ctx.font, ih = 1 * e + lines.length * px * 1.1 + (c.nums.length ? 4.4 * e : 0.6 * e) + 2.2 * e;
        const ph = r.h - ih, photo = art.img.get(c.photo);
        if (photo) cover(ctx, photo, { x: r.x, y: r.y, w: r.w, h: ph }, 1 + t * 0.012, 0.5, 0.55);
        else crest(ctx, art, art.review.club.logo, art.review.club.short, W / 2, r.y + ph / 2, Math.min(ph * 0.36, wide * 0.3));
        ctx.fillStyle = art.second; ctx.fillRect(r.x, r.y + ph - 0.45 * e, r.w, 0.45 * e);
        const ix = r.x + 1.1 * e, iw = r.w - 2.2 * e;
        let y = r.y + ph + 0.8 * e;
        ctx.fillStyle = '#fff'; ctx.font = font;
        lines.forEach((l, k) => ctx.fillText(l, ix, y + (k + 0.86) * px * 1.1));
        y += lines.length * px * 1.1 + 0.6 * e;
        c.nums.forEach(([n, w], k) => {
          const nx = ix + (iw / c.nums.length) * k;
          ctx.font = `900 ${2 * e}px ${art.head}`; ctx.fillText(n, nx, y + 1.7 * e);
          ctx.font = `600 ${0.86 * e}px ${art.body}`; ctx.fillText(w, nx, y + 2.9 * e);
        });
        const ly = r.y + r.h - 2.2 * e;
        ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.fillRect(ix, ly, iw, 2);
        ctx.fillStyle = '#fff'; ctx.font = `600 ${0.9 * e}px ${art.body}`; ctx.fillText(fit(ctx, art.review.club.site, iw - 3.4 * e), ix, ly + 1.35 * e);
        ctx.textAlign = 'right'; ctx.fillText(String(art.review.year), ix + iw, ly + 1.35 * e);
        ctx.restore();
      });
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = `500 ${0.98 * e}px ${art.body}`;
      nl.forEach((l, k) => ctx.fillText(l, W / 2, bottom + 0.9 * e + (k + 0.8) * 1.4 * e));
      break;
    }
  }
  ctx.restore();

  // Whose story it is, on every card
  ctx.save();
  ctx.textAlign = 'left';
  crest(ctx, art, art.review.club.logo, art.review.club.short, 2.05 * e, 2.6 * e, 1.05 * e);
  ctx.fillStyle = light ? INK : '#fff';
  ctx.font = `700 ${0.96 * e}px ${art.body}`;
  ctx.fillText(fit(ctx, art.review.club.short, W * 0.6), 3.6 * e, 2.95 * e);
  ctx.restore();
}
function fitLines(ctx: Ctx, l: string[], w: number, max = 2): string[] {
  const list = l.length > max ? [...l.slice(0, max - 1), l.slice(max - 1).join(' ')] : l;
  return list.map(x => fit(ctx, x, w));
}

/** The whole story at one moment, for the video: cards in turn, each fading in over the last */
export function storyLength(art: StoryArt): number {
  return art.review.cards.reduce((a, c) => a + cardSeconds(c, art), 0);
}
export function drawStoryAt(ctx: Ctx, art: StoryArt, at: number) {
  let start = 0;
  const cards = art.review.cards;
  for (let k = 0; k < cards.length; k++) {
    const secs = cardSeconds(cards[k], art);
    if (at < start + secs || k === cards.length - 1) {
      drawFading(ctx, art, k, at - start, { h: STORY_H, revealAt: VIDEO_REVEAL });
      return;
    }
    start += secs;
  }
}
/** Card k, t seconds in, fading in over the end of the card before it */
export function drawFading(ctx: Ctx, art: StoryArt, k: number, t: number, f: StoryFrame, from = k - 1) {
  const cards = art.review.cards;
  if (from >= 0 && from !== k && t < STORY_FADE) {
    drawStoryCard(ctx, art, cards[from], cardSeconds(cards[from], art) + t, { ...f, revealAt: cards[from].id === 'quiz' ? 0 : f.revealAt });
    ctx.save();
    ctx.globalAlpha = clamp(t / STORY_FADE);
    drawStoryCard(ctx, art, cards[k], t, f);
    ctx.restore();
  } else drawStoryCard(ctx, art, cards[k], t, f);
}

/** The last card as a picture for a phone's story */
export async function storyPicture(art: StoryArt): Promise<Blob | null> {
  const card = art.review.cards.find(c => c.id === 'share');
  const canvas = document.createElement('canvas');
  canvas.width = STORY_W;
  canvas.height = STORY_H;
  const ctx = canvas.getContext('2d');
  if (!card || !ctx) return null;
  drawStoryCard(ctx, art, card, 4, { h: STORY_H });
  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}
