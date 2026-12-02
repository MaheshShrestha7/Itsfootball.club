'use client';

// Matchday graphics (fixture / result / starting XI / Player of the Match) drawn on a canvas in the
// browser: a 9:16 story (Instagram and Facebook stories, WhatsApp status), a 4:5 post (Instagram feed,
// Facebook groups, WhatsApp chats) and a 1:1 square (the free result graphic maker only, for Facebook
// posts and websites). Nothing runs on the server and nothing new is installed.
import { DEFAULT_CREST } from '@/lib/crest';
import { corsCopy } from '@/lib/image-color';
import { SITE_URL } from '@/lib/slugs';
import { readableClubInk } from '@/lib/theme-utils';
import { juniorPublicName } from '@/lib/teams';
import type { Club, Match, MatchEvent } from '@/lib/supabase/types';
import { DATE_LOCALE, formatClock } from '@/lib/dates';
import {
  computeGraphicLayout,
  createGraphicTheme,
  defaultGraphicConfig,
  drawBrandWordmark,
  drawFooter,
  drawHeader,
  legacySponsorsToGraphic,
  loadGraphicFonts,
  loadGraphicSponsors,
  mergeGraphicConfig,
  resolveGraphicColors,
  wordmarkWidth,
  type DeepPartial,
  type GraphicSectionConfig,
  type GraphicSponsor,
  type QrData,
} from '@/lib/graphics';

/** score: fixture or result; lineup: the XI on the pitch; lineup-list: the XI as a numbered list;
 *  motm: Player of the Match (the free result graphic maker) */
export type CardKind = 'score' | 'lineup' | 'lineup-list' | 'motm';
/** square is laid out for the score and motm cards only (the lineup cards offer story and post) */
export type CardFormat = 'story' | 'post' | 'square';

export const CARD_SIZES: Record<CardFormat, { w: number; h: number }> = {
  story: { w: 1080, h: 1920 },
  post: { w: 1080, h: 1350 },
  square: { w: 1080, h: 1080 },
};

export interface CardOptions {
  format?: CardFormat;
  /** The team hides its scores publicly (junior grassroots rules): no score and no scorers */
  hideScore?: boolean;
  /** The match's events, already shortened for junior players; goals become the scorer lines */
  events?: Pick<MatchEvent, 'event_type' | 'team_side' | 'player_name' | 'minute' | 'added_minute'>[];
  /** Player photos by member id, as the public lineup shows them (none for juniors without consent) */
  photos?: Record<string, string | undefined>;
  /** The two-tone headline in place of the default (the free lineup builder's "STARTING FIVE") */
  headline?: [string, string];
  /** Keep the lineup in the order given (the free lineup builder's own list order) instead of back to front */
  keepOrder?: boolean;
  /** The player marker's shape on the pitch (circle unless chosen in the free lineup builder) */
  marker?: MarkerShape;
  /** The substitutes, listed under the lineup (the free lineup builder) */
  subs?: { number: number; name: string }[];
  /** The card's look (the free lineup builder): background shade, a pattern over it and a light shine */
  look?: CardLook;
  /** Sponsor logos in a strip at the bottom: data or blob URLs from the person's own device (the free
   *  lineup builder, lineup cards), or the club's on-site sponsors with their names (the club's own
   *  match graphics, every card but the square one; a sponsor without a logo gets a tile with their name) */
  sponsors?: CardSponsor[];
  /** The heading over the sponsor strip ("OUR SPONSORS" unless given) */
  sponsorsLabel?: string;
  /** The Player of the Match card's one sponsor ("Supported by"), in place of the quiet date line */
  motmSponsor?: { src?: string; name: string };
  /** A photo behind the card (the free result graphic maker): darkened by `dim` (0–1), with
   *  `focusY` (0 top – 1 bottom) choosing which part of a tall photo shows. Panels turn to frosted glass over it */
  background?: { src: string; focusY?: number; dim?: number };
  /** Player of the Match: a row on the result card, and the subject of the motm card */
  motm?: { name: string; photo?: string; line?: string; focusY?: number; /** The photo is a cut-out (background removed) */ cutout?: boolean; /** Font family for the name (a brush script on the free tool), so it stands apart from the headline */ nameFont?: string;
    /** Zoom on the photo (1 = fit) and its sideways position (0 to 1, 0.5 = centred; on a cut-out also focusY moves it, 0.3 = resting) */ zoom?: number; focusX?: number };
  /** Scorer lines with a ball beside each, as left-aligned blocks (the free result graphic maker) */
  scorerBalls?: boolean;
  /** Icons beside the date, the ground and the Player of the Match's stats (the free result graphic maker) */
  icons?: boolean;
  /** Detailed 3-section configuration (Top Header, Content, Bottom Footer) */
  sectionConfig?: DeepPartial<GraphicSectionConfig>;
  /** Full 5-tier GraphicSponsor[] list (preferred over legacy CardSponsor[]) */
  graphicSponsors?: GraphicSponsor[];
  /** Optional QR code rendered in the Bottom Section */
  qr?: QrData | null;
}

/** top: a top-tier (Platinum or Gold) sponsor, given a bigger tile */
export type CardSponsor = string | { src?: string; name: string; top?: boolean; tier?: string; id?: string };

export interface CardLook {
  /** dark: near-black (the default); midnight: deep navy; club: the team colour, deepened; duo: the team colour into `second` */
  shade?: 'dark' | 'midnight' | 'club' | 'duo';
  /** The duo shade's second colour */
  second?: string;
  /** dots: the default faint grid */
  pattern?: 'dots' | 'stripes' | 'hoops' | 'chevron' | 'halftone' | 'none';
  /** Rays of light from the top corner and a glossy sweep across */
  shine?: boolean;
}

export type MarkerShape = 'circle' | 'jersey' | 'square' | 'triangle' | 'hexagon';

/** Outline points of the non-circle markers in a 100 × 100 box, shared by the builder's pitch (SVG) and the image */
export const MARKER_POINTS: Record<'jersey' | 'triangle' | 'hexagon', [number, number][]> = {
  jersey: [[35, 6], [43, 6], [50, 15], [57, 6], [65, 6], [96, 22], [87, 44], [76, 39], [76, 96], [24, 96], [24, 39], [13, 44], [4, 22]],
  triangle: [[50, 4], [97, 92], [3, 92]],
  hexagon: [[50, 2], [93, 26], [93, 74], [50, 98], [7, 74], [7, 26]],
};

/** How far a marker's initials sit below its centre (a triangle's and a shirt's middle is lower), as a share of its radius */
export const MARKER_TEXT_DROP: Record<MarkerShape, number> = { circle: 0, square: 0, hexagon: 0, jersey: 0.14, triangle: 0.32 };
/** How big a marker's initials are next to a circle's (a shirt's body and a triangle's middle are narrower) */
export const MARKER_TEXT_SCALE: Record<MarkerShape, number> = { circle: 1, square: 1, hexagon: 1, jersey: 0.9, triangle: 0.72 };

/** Starts a new path in the marker's shape, centred on (cx, cy) with "radius" r */
function markerPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, shape: MarkerShape = 'circle') {
  ctx.beginPath();
  if (shape === 'circle') {
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    return;
  }
  const R = r * 1.1; // the corners of a shape need a little more room than a circle to look the same size
  if (shape === 'square') {
    if (typeof ctx.roundRect === 'function') ctx.roundRect(cx - R * 0.9, cy - R * 0.9, R * 1.8, R * 1.8, R * 0.38);
    else ctx.rect(cx - R * 0.9, cy - R * 0.9, R * 1.8, R * 1.8);
    return;
  }
  MARKER_POINTS[shape].forEach(([x, y], i) => {
    const px = cx - R + (x / 100) * 2 * R;
    const py = cy - R + (y / 100) * 2 * R;
    if (i) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  });
  ctx.closePath();
}

export const BASE = '#070B12';
export const INK = '#F8FAFC';
export const MUTED = 'rgba(248, 250, 252, 0.68)';
export const FAINT = 'rgba(248, 250, 252, 0.42)';

/** A colour taken `k` of the way to white */
export const mixWhite = (c: string, k: number) => {
  const m = /^#([0-9a-f]{6})$/i.exec(c);
  if (!m) return c;
  const n = parseInt(m[1], 16);
  const ch = (v: number) => Math.round(v + (255 - v) * k);
  return `#${[ch((n >> 16) & 255), ch((n >> 8) & 255), ch(n & 255)].map(v => v.toString(16).padStart(2, '0')).join('')}`;
};
export const hex = (c: string | undefined, fallback: string) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : fallback);
export const rgba = (c: string, a: number) => {
  const n = parseInt(c.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};

export function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous'; // without CORS the canvas would be tainted and couldn't be exported
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = /^(data|blob):/i.test(src) ? src : corsCopy(src);
  });
}

/** The sponsors that can be drawn: a logo that loaded, or else a name */
export async function loadSponsors(list: CardSponsor[] | undefined, max: number) {
  const items = await Promise.all((list || []).slice(0, max).map(async s => {
    const src = typeof s === 'string' ? s : s.src;
    const name = typeof s === 'string' ? '' : s.name.trim();
    const top = typeof s !== 'string' && !!s.top;
    const loaded = src ? await loadImage(src) : null;
    const img = loaded && trimmed(loaded);
    return img || name ? { img, name, top } : null;
  }));
  return items.filter((i): i is SponsorItem => !!i);
}

export type SponsorItem = { img: HTMLImageElement | HTMLCanvasElement | null; name: string; top: boolean };

/** The logo without its blank (white or see-through) margins, so it fills its tile: a small badge
 *  saved on a big white square otherwise shrinks to a dot. Scaled to 512px at most, plenty for a tile */
function trimmed(img: HTMLImageElement): HTMLImageElement | HTMLCanvasElement {
  try {
    const k = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k));
    const h = Math.max(1, Math.round(img.naturalHeight * k));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d');
    if (!x) return img;
    x.drawImage(img, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data;
    let left = w, top = h, right = -1, bottom = -1;
    for (let y = 0; y < h; y++) {
      for (let i = 0; i < w; i++) {
        const p = (y * w + i) * 4;
        if (d[p + 3] < 16 || (d[p] > 240 && d[p + 1] > 240 && d[p + 2] > 240)) continue;
        if (i < left) left = i;
        if (i > right) right = i;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
    if (right < 0) return img; // nothing but white (a white logo for dark pages): left as it is
    const pad = Math.round(Math.max(right - left, bottom - top) * 0.04);
    left = Math.max(0, left - pad);
    top = Math.max(0, top - pad);
    const cw = Math.min(w, right + pad + 1) - left;
    const ch = Math.min(h, bottom + pad + 1) - top;
    const out = document.createElement('canvas');
    out.width = cw;
    out.height = ch;
    out.getContext('2d')?.drawImage(c, left, top, cw, ch, 0, 0, cw, ch);
    return out;
  } catch {
    return img; // a logo the browser won't let us read (no CORS): drawn untrimmed
  }
}

/** The most sponsors a graphic shows */
export const MAX_SPONSORS = 9;
const SPONSOR_ROW_GAP = 14;
/** How tall a lower-tier tile is next to a top-tier one */
const SMALL_TILE = 0.72;

type SponsorBlock = { rows: { items: SponsorItem[]; per: number; big: boolean }[]; tileH: number; height: number };

/** The sponsors laid out in rows under the heading. With top-tier (Platinum, Gold) and other sponsors
 *  together, the top tier gets the first rows, up to three to a row on bigger tiles, and the rest
 *  follow smaller, up to five to a row. Otherwise every tile is the same, up to three to a row. A top-tier
 *  tile is `tileH` tall, shrunk until the whole block fits `maxH` */
export function sponsorBlock(items: SponsorItem[], labelH: number, baseTileH: number, maxH: number): SponsorBlock {
  const split = (list: SponsorItem[], max: number, big: boolean) => {
    if (!list.length) return [];
    const per = Math.ceil(list.length / Math.ceil(list.length / max)); // 4 is two and two, 5 is three and two
    return Array.from({ length: Math.ceil(list.length / per) }, (_, i) => ({ items: list.slice(i * per, (i + 1) * per), per, big }));
  };
  const top = items.filter(i => i.top);
  const rest = items.filter(i => !i.top);
  const rows = top.length && rest.length ? [...split(top, 3, true), ...split(rest, 5, false)] : split(items, 3, true);
  const gaps = (rows.length - 1) * SPONSOR_ROW_GAP;
  const units = rows.reduce((n, row) => n + (row.big ? 1 : SMALL_TILE), 0);
  const tileH = Math.min(baseTileH, (maxH - labelH - gaps) / Math.max(1, units));
  return { rows, tileH, height: labelH + gaps + tileH * units };
}

/** White sponsor tiles under a small spaced heading, row by row as `sponsorBlock` laid them out, each
 *  row centred, the list's order kept (the highest tier first). White tiles, so a logo made for a
 *  light page reads on the dark card */
export function sponsorRow(ctx: CanvasRenderingContext2D, block: SponsorBlock, top: number, labelH: number,
  label: string, W: number, M: number, maxTileW: number, body: string, heading: string) {
  ctx.textAlign = 'center';
  ctx.fillStyle = FAINT;
  spaced(ctx, 4);
  ctx.font = `700 20px ${body}`;
  ctx.fillText(label, W / 2, top + 14);
  spaced(ctx, 0);
  const gap = 18;
  // The top tier's tiles may run wider too
  const mixed = block.rows.some(row => !row.big);
  let y = top + labelH;
  for (const row of block.rows) {
    const tileH = row.big ? block.tileH : block.tileH * SMALL_TILE;
    const maxW = row.big && mixed ? maxTileW * 1.4 : maxTileW;
    // Every tile in a group the same size, a short last row centred
    const tileW = Math.min(maxW, (W - M * 2 - gap * (row.per - 1)) / row.per);
    let x = W / 2 - (tileW * row.items.length + gap * (row.items.length - 1)) / 2;
    for (const item of row.items) {
      sponsorTile(ctx, item, x, y, tileW, tileH, heading);
      x += tileW + gap;
    }
    y += tileH + SPONSOR_ROW_GAP;
  }
}

/** One sponsor on a white tile: the logo fitted inside, or the name when there is no logo */
function sponsorTile(ctx: CanvasRenderingContext2D, { img, name }: SponsorItem, x: number, y: number,
  tileW: number, tileH: number, heading: string) {
  roundRect(ctx, x, y, tileW, tileH, Math.min(18, tileH / 3));
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  const pad = Math.round(tileH * 0.1);
  if (img) {
    const iw = 'naturalWidth' in img ? img.naturalWidth : img.width;
    const ih = 'naturalHeight' in img ? img.naturalHeight : img.height;
    const scale = Math.min((tileW - pad * 2) / iw, (tileH - pad * 2) / ih);
    const w = iw * scale;
    const h = ih * scale;
    ctx.drawImage(img, x + (tileW - w) / 2, y + (tileH - h) / 2, w, h);
  } else {
    ctx.fillStyle = BASE;
    ctx.textAlign = 'center';
    fit(ctx, name.toUpperCase(), 800, Math.round(tileH * 0.3), tileW - pad * 2, heading, 14);
    ctx.fillText(ellipsize(ctx, name.toUpperCase(), tileW - pad * 2), x + tileW / 2, y + tileH / 2 + 1);
  }
}

/** A crest, or the neutral shield when it's missing or its host doesn't allow CORS */
export async function crest(src: string | undefined) {
  return (src && (await loadImage(src))) || loadImage(DEFAULT_CREST);
}

/** Largest font size (down to `min`) at which `text` fits `maxWidth` */
export function fit(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, maxWidth: number, family: string, min = 24) {
  for (; size > min; size -= 2) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) return size;
  }
  ctx.font = `${weight} ${min}px ${family}`;
  return min;
}

/** `text` cut with "…" to fit `maxWidth` at the current font */
export function ellipsize(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/** Up to two centred lines (a long team name wraps instead of shrinking to nothing) */
function wrapTwo(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, maxWidth: number, family: string, x: number, y: number) {
  ctx.font = `${weight} ${size}px ${family}`;
  if (ctx.measureText(text).width <= maxWidth || !text.includes(' ')) {
    fit(ctx, text, weight, size, maxWidth, family);
    ctx.fillText(ellipsize(ctx, text, maxWidth), x, y);
    return;
  }
  const words = text.split(' ');
  let best = 1;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const bestA = words.slice(0, best).join(' ');
    const bestB = words.slice(best).join(' ');
    if (Math.max(ctx.measureText(a).width, ctx.measureText(b).width) < Math.max(ctx.measureText(bestA).width, ctx.measureText(bestB).width)) best = i;
  }
  const lines = [words.slice(0, best).join(' '), words.slice(best).join(' ')];
  const s = Math.min(...lines.map(l => fit(ctx, l, weight, Math.round(size * 0.86), maxWidth, family)));
  ctx.font = `${weight} ${s}px ${family}`;
  ctx.fillText(ellipsize(ctx, lines[0], maxWidth), x, y - s * 0.55);
  ctx.fillText(ellipsize(ctx, lines[1], maxWidth), x, y + s * 0.55);
}

export function drawContain(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, cx: number, cy: number, box: number) {
  if (!img) return;
  const scale = Math.min(box / (img.naturalWidth || box), box / (img.naturalHeight || box));
  const w = (img.naturalWidth || box) * scale;
  const h = (img.naturalHeight || box) * scale;
  ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
}

/** Fills the box with the image, cropped to fit; `focusY` picks which part of a tall image shows */
export function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number, focusY = 0.5, zoom = 1, focusX = 0.5) {
  const scale = Math.max(w / (img.naturalWidth || w), h / (img.naturalHeight || h)) * Math.max(1, zoom);
  const iw = (img.naturalWidth || w) * scale;
  const ih = (img.naturalHeight || h) * scale;
  ctx.drawImage(img, x + (w - iw) * Math.min(1, Math.max(0, focusX)), y + (h - ih) * Math.min(1, Math.max(0, focusY)), iw, ih);
}

/** A football: white with a dark pentagon, for the scorer lines */
function ball(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    const px = cx + Math.cos(a) * r * 0.36;
    const py = cy + Math.sin(a) * r * 0.36;
    if (i) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#0B1220';
  ctx.fill();
}

/** A five-point star */
function star(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, fill: string) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 ? r * 0.45 : r;
    ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

// Line icons on a 24 × 24 grid (calendar, map pin and shield are Lucide's, ISC licence; the boot is ours)
type IconName = 'calendar' | 'pin' | 'ball' | 'boot' | 'shield' | 'glove' | 'star';
const ICON_PATHS: Partial<Record<IconName, string[]>> = {
  calendar: ['M8 2v4', 'M16 2v4', 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M3 10h18'],
  pin: ['M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0', 'M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0'],
  shield: ['M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z'],
  boot: ['M4 5h6v5l7.5 2.6c2 .7 3.5 2.3 3.5 4.4V18H4z', 'M4 14h17', 'M7 18v2', 'M12 18v2', 'M17 18v2'],
  glove: ['M7 21h9a3 3 0 0 0 3-3v-7a1.5 1.5 0 0 0-3 0V7a1.5 1.5 0 0 0-3 0V5a1.5 1.5 0 0 0-3 0v1a1.5 1.5 0 0 0-3 0v8l-1.6-1.6a1.5 1.5 0 0 0-2.1 2.1L7 18z'],
};

/** One icon, centred on (cx, cy) and `size` across, in `colour` */
function icon(ctx: CanvasRenderingContext2D, name: IconName, cx: number, cy: number, size: number, colour: string) {
  if (name === 'ball') return ball(ctx, cx, cy, size * 0.42);
  if (name === 'star') return star(ctx, cx, cy, size * 0.5, colour);
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const d of ICON_PATHS[name] || []) ctx.stroke(new Path2D(d));
  ctx.restore();
}

/** The icon for one part of a Player of the Match line, like "2 goals" or "1 assist" */
function statIcon(part: string): IconName {
  const p = part.toLowerCase();
  if (/goal|hat.?trick|brace|scor/.test(p)) return 'ball';
  if (/assist/.test(p)) return 'boot';
  if (/clean sheet|tackle|block|intercept|defen/.test(p)) return 'shield';
  if (/save|keeper|stop/.test(p)) return 'glove';
  return 'star';
}

/** A centred row of icon + text pairs at `y`, shrunk to fit `maxWidth` */
function iconRow(ctx: CanvasRenderingContext2D, items: { icon: IconName; text: string }[], y: number, size: number, weight: number,
  family: string, maxWidth: number, textColour: string, iconColour: string) {
  items = items.filter(i => i.text.trim());
  if (!items.length) return;
  const widthAt = (s: number) => {
    ctx.font = `${weight} ${s}px ${family}`;
    return items.reduce((w, i) => w + s * 1.05 + s * 0.4 + ctx.measureText(i.text).width, 0) + (items.length - 1) * s * 1.1;
  };
  let s = size;
  while (s > 16 && widthAt(s) > maxWidth) s -= 1;
  const total = widthAt(s);
  let cursor = ctx.canvas.width / 2 - total / 2;
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (const it of items) {
    icon(ctx, it.icon, cursor + s * 0.52, y, s * 1.05, iconColour);
    cursor += s * 1.05 + s * 0.4;
    ctx.fillStyle = textColour;
    ctx.fillText(it.text, cursor, y);
    cursor += ctx.measureText(it.text).width + s * 1.1;
  }
  ctx.restore();
}

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '';
  return (parts[0].charAt(0) + (parts.length > 1 ? parts[parts.length - 1].charAt(0) : '')).toUpperCase();
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

/** The site's glass panel: a faint white fill with a hairline border. Over a photo (`backdrop`) the
 *  photo shows through blurred, like frosted glass */
function glass(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = 44, backdrop?: HTMLCanvasElement) {
  if (backdrop) {
    // Blur by drawing the backdrop tiny and scaling it back up (no canvas filter needed, so it works in every browser)
    const small = document.createElement('canvas');
    small.width = Math.max(1, Math.round(w / 24));
    small.height = Math.max(1, Math.round(h / 24));
    small.getContext('2d')?.drawImage(backdrop, x, y, w, h, 0, 0, small.width, small.height);
    ctx.save();
    roundRect(ctx, x, y, w, h, r);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(small, x, y, w, h);
    ctx.fillStyle = 'rgba(8, 12, 18, 0.38)';
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  }
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.055)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** Letter-spaced text where the browser supports it (small caps labels) */
export function spaced(ctx: CanvasRenderingContext2D, px: number) {
  if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${px}px`;
}

/** "Sat 4 Oct" and "14:30". Date-only fixtures (tournaments) keep their own date and local kick-off time */
export function kickoff(m: Pick<Match, 'match_date' | 'match_time'>, locale: string = DATE_LOCALE): { day: string; time: string } {
  const d = new Date(m.match_date);
  if (isNaN(d.getTime())) return { day: '', time: m.match_time || '' };
  const dateOnly = !!m.match_time && d.getUTCHours() === 0 && d.getUTCMinutes() === 0;
  const day = d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', ...(dateOnly ? { timeZone: 'UTC' } : {}) });
  const time = m.match_time ? formatClock(m.match_time) : d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  return { day, time };
}

/** The big two-tone headline: first word white, second in the club colour */
function headline(m: Pick<Match, 'status'>, scored: boolean): [string, string] {
  if (m.status === 'completed') return ['FULL', 'TIME'];
  if (m.status === 'live') return scored ? ['LIVE', 'SCORE'] : ['MATCH', 'DAY'];
  if (m.status === 'halftime') return ['HALF', 'TIME'];
  if (m.status === 'postponed') return ['POST', 'PONED'];
  if (m.status === 'cancelled') return ['CANCEL', 'LED'];
  return ['MATCH', 'DAY'];
}

/** "Leo Park 23', 67' (P)", one line per scorer, in the order they first scored */
function scorerLines(events: NonNullable<CardOptions['events']>, side: 'home' | 'away'): string[] {
  const byName = new Map<string, string[]>();
  events
    // An own goal is listed under the side it counted for
    .filter(e => e.player_name && (e.event_type === 'own_goal' ? e.team_side !== side : e.team_side === side && (e.event_type === 'goal' || e.event_type === 'penalty')))
    .sort((a, b) => a.minute - b.minute || (a.added_minute || 0) - (b.added_minute || 0))
    .forEach(e => {
      // A negative minute is a goal with no time given (the free result graphic maker): just "(P)" if a penalty
      const minute = e.minute < 0
        ? (e.event_type === 'penalty' ? '(P)' : '')
        : `${e.minute}${e.added_minute ? `+${e.added_minute}` : ''}'${e.event_type === 'penalty' ? ' (P)' : e.event_type === 'own_goal' ? ' (OG)' : ''}`;
      byName.set(e.player_name, [...(byName.get(e.player_name) || []), minute]);
    });
  return [...byName].map(([name, minutes]) => {
    const times = minutes.filter(Boolean);
    // Two untimed goals: "Leo Park ×2"
    const untimed = minutes.length - times.length;
    return [name, times.join(', '), untimed > 1 && !times.length ? `×${untimed}` : ''].filter(Boolean).join(' ');
  });
}

/** The card's background shade (CardLook): midnight, the club colour deepened, or the club colour into a second one. Dark is the plain base */
export function paintShade(ctx: CanvasRenderingContext2D, W: number, H: number, primary: string, look: CardLook) {
  if (!look.shade || look.shade === 'dark') return;
  const deep = (c: string, k: number) => {
    const n = parseInt(c.slice(1), 16);
    return `rgb(${Math.round(((n >> 16) & 255) * k)}, ${Math.round(((n >> 8) & 255) * k)}, ${Math.round((n & 255) * k)})`;
  };
  const g = ctx.createLinearGradient(0, 0, W * 0.4, H);
  if (look.shade === 'midnight') {
    g.addColorStop(0, '#13234A');
    g.addColorStop(1, '#060B1A');
  } else if (look.shade === 'club') {
    g.addColorStop(0, deep(primary, 0.62));
    g.addColorStop(0.55, deep(primary, 0.32));
    g.addColorStop(1, deep(primary, 0.14));
  } else {
    const two = hex(look.second, '#0F172A');
    g.addColorStop(0, deep(primary, 0.6));
    g.addColorStop(1, deep(two, 0.55));
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

/** The soft streak across, the pattern (CardLook, dots by default) and the light shine, over the background */
export function paintPattern(ctx: CanvasRenderingContext2D, W: number, H: number, primary: string, look: CardLook) {
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-0.42);
  const streak = ctx.createLinearGradient(-90, 0, 90, 0);
  streak.addColorStop(0, 'rgba(255, 255, 255, 0)');
  streak.addColorStop(0.5, rgba(primary, 0.16));
  streak.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = streak;
  ctx.fillRect(-90, -H, 180, H * 2);
  ctx.restore();
  const pattern = look.pattern || 'dots';
  ctx.save();
  if (pattern === 'dots') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
    for (let y = 24; y < H; y += 36) for (let x = 24; x < W; x += 36) ctx.fillRect(x, y, 3, 3);
  } else if (pattern === 'stripes') {
    // Broad diagonal kit stripes
    ctx.translate(W / 2, H / 2);
    ctx.rotate(-0.5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    for (let x = -H * 1.5; x < H * 1.5; x += 140) ctx.fillRect(x, -H * 1.5, 70, H * 3);
  } else if (pattern === 'hoops') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
    for (let y = 0; y < H; y += 120) ctx.fillRect(0, y, W, 60);
  } else if (pattern === 'chevron') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.075)';
    ctx.lineWidth = 28;
    for (let y = -200; y < H + 200; y += 150) {
      ctx.beginPath();
      ctx.moveTo(-40, y + 220);
      ctx.lineTo(W / 2, y);
      ctx.lineTo(W + 40, y + 220);
      ctx.stroke();
    }
  } else if (pattern === 'halftone') {
    // Dots that grow towards the bottom corner
    ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
    for (let y = 18; y < H; y += 28) for (let x = 18; x < W; x += 28) {
      const t = Math.max(0, (x / W + y / H) / 2 - 0.35) / 0.65;
      if (t > 0) { ctx.beginPath(); ctx.arc(x, y, 1 + t * 8, 0, Math.PI * 2); ctx.fill(); }
    }
  }
  ctx.restore();
  if (look.shine) {
    // Rays of light fanning down from the top left, then a soft glossy sweep across the card
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const ox = W * 0.12;
    const oy = -H * 0.08;
    for (let i = 0; i < 7; i++) {
      const a = 0.35 + i * 0.16;
      const spread = 0.035 + (i % 3) * 0.015;
      const len = H * 1.4;
      const ray = ctx.createRadialGradient(ox, oy, 0, ox, oy, len);
      ray.addColorStop(0, `rgba(255, 255, 255, ${0.13 - i * 0.008})`);
      ray.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = ray;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox + Math.cos(a - spread) * len, oy + Math.sin(a - spread) * len);
      ctx.lineTo(ox + Math.cos(a + spread) * len, oy + Math.sin(a + spread) * len);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    const sheen = ctx.createLinearGradient(0, H * 0.15, W, H * 0.55);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0)');
    sheen.addColorStop(0.48, 'rgba(255, 255, 255, 0)');
    sheen.addColorStop(0.5, 'rgba(255, 255, 255, 0.07)');
    sheen.addColorStop(0.56, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, W, H);
  }
}

export async function drawMatchCard(match: Match, club: Club, kind: CardKind, link: string, opts: CardOptions = {}): Promise<Blob> {
  const format = opts.format || 'post';
  const { w: W, h: H } = CARD_SIZES[format];
  const story = format === 'story';
  const square = format === 'square';
  /** The value for this size: story, post or square */
  const by = <T,>(st: T, po: T, sq: T): T => (story ? st : square ? sq : po);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');

  // The site's own fonts: Outfit for headings, Plus Jakarta Sans for text
  const rootStyle = getComputedStyle(document.documentElement);
  const body = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';
  const outfit = rootStyle.getPropertyValue('--font-outfit').trim();
  const heading = outfit ? `${outfit}, ${body}` : body;
  const jetbrains = rootStyle.getPropertyValue('--font-jetbrains').trim();
  const mono = jetbrains ? `${jetbrains}, monospace` : 'monospace';
  await Promise.all([`900 100px ${heading}`, `800 40px ${heading}`, `700 30px ${body}`, `600 30px ${body}`]
    .map(f => document.fonts?.load(f).catch(() => null)));

  const resolvedColors = resolveGraphicColors(opts.sectionConfig?.colors, {
    primary: club.primary_color,
    secondary: club.secondary_color || club.primary_color,
    accent: (club as { accent_color?: string | null }).accent_color,
  });
  const primary = hex(resolvedColors.primary, '#10B981');
  const secondary = hex(resolvedColors.secondary, primary);
  // The club colour, lifted until it reads on the dark card. On a background in the club colour itself
  // it is lifted most of the way to white, so the accent words still stand out
  const lifted = readableClubInk(primary, 'dark');
  const ink = opts.sectionConfig?.colors?.accent
    ? resolvedColors.accent
    : opts.look?.shade === 'club' || opts.look?.shade === 'duo'
      ? mixWhite(lifted, 0.6)
      : lifted;
  const clubCrest = await crest(club.logo_url);
  const [backgroundPhoto, motmPhoto] = await Promise.all([
    opts.background?.src ? loadImage(opts.background.src) : Promise.resolve(null),
    kind === 'motm' && opts.motm?.photo ? loadImage(opts.motm.photo) : Promise.resolve(null),
  ]);
  // On the Player of the Match card the player's own photo takes the place of the background photo,
  // unless it's a cut-out: then the player stands in front of it (or of the club colours)
  const cutout = !!motmPhoto && !!opts.motm?.cutout;
  const photo = motmPhoto && !cutout ? null : backgroundPhoto;
  // The Player of the Match photo fills the top of its card and fades into the background below
  const motmPhotoH = by(1300, 960, 760);
  const overPhoto = !!photo || (!!motmPhoto && !cutout);

  // Background: near-black with the club colour glowing in from the top, a soft streak across,
  // the pass card's dot grid and the crest large and faded behind everything (over a photo: the
  // photo, darkened so the text reads, and a softer glow)
  ctx.fillStyle = BASE;
  ctx.fillRect(0, 0, W, H);
  const look = opts.look || {};
  if (!photo) paintShade(ctx, W, H, primary, look);
  if (photo) {
    drawCover(ctx, photo, 0, 0, W, H, opts.background?.focusY ?? 0.5);
    const dim = Math.min(0.9, Math.max(0.15, opts.background?.dim ?? 0.55));
    const shade = ctx.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, `rgba(7, 11, 18, ${Math.min(0.95, dim + 0.15)})`);
    shade.addColorStop(0.35, `rgba(7, 11, 18, ${dim - 0.1})`);
    shade.addColorStop(0.7, `rgba(7, 11, 18, ${Math.min(0.95, dim + 0.1)})`);
    shade.addColorStop(1, 'rgba(7, 11, 18, 0.94)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, W, H);
  }
  // Modular 3-section setup flag (computed early so MOTM photo/cutout scales & clips inside ContentRect)
  const useModular = Boolean(opts.sectionConfig || opts.graphicSponsors || opts.qr);
  const drawMotmCover = () => {
    if (!motmPhoto || cutout) return;
    drawCover(ctx, motmPhoto, 0, 0, W, motmPhotoH, opts.motm?.focusY ?? 0.3, opts.motm?.zoom, opts.motm?.focusX);
    const fade = ctx.createLinearGradient(0, 0, 0, motmPhotoH);
    fade.addColorStop(0, 'rgba(7, 11, 18, 0.75)');
    fade.addColorStop(0.3, 'rgba(7, 11, 18, 0.1)');
    fade.addColorStop(0.62, 'rgba(7, 11, 18, 0.25)');
    fade.addColorStop(1, BASE);
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, W, motmPhotoH);
    ctx.fillStyle = BASE;
    ctx.fillRect(0, motmPhotoH - 1, W, H - motmPhotoH + 1);
  };
  const drawMotmCutout = () => {
    if (!motmPhoto || !cutout) return;
    // The cut-out player, standing on the headline with a glow of the club colour behind them,
    // fading out at the bottom so the headline reads over their kit
    const top = by(330, 170, 130);
    const bottom = by(1180, 880, 680);
    const boxW = W - 144;
    const zoom = Math.max(1, opts.motm?.zoom ?? 1);
    const scale = Math.min(boxW / motmPhoto.naturalWidth, (bottom - top) / motmPhoto.naturalHeight) * zoom;
    // Moved by the person: sideways by focusX, and up or down by focusY from its resting 0.3
    const dx = ((opts.motm?.focusX ?? 0.5) - 0.5) * W;
    const dy = ((opts.motm?.focusY ?? 0.3) - 0.3) * H;
    const pw = Math.round(motmPhoto.naturalWidth * scale);
    const ph = Math.round(motmPhoto.naturalHeight * scale);
    const player = document.createElement('canvas');
    player.width = pw;
    player.height = ph;
    const pctx = player.getContext('2d');
    if (pctx) {
      pctx.drawImage(motmPhoto, 0, 0, pw, ph);
      pctx.globalCompositeOperation = 'destination-out';
      const fadeOut = pctx.createLinearGradient(0, ph * 0.72, 0, ph);
      fadeOut.addColorStop(0, 'rgba(0, 0, 0, 0)');
      fadeOut.addColorStop(1, 'rgba(0, 0, 0, 1)');
      pctx.fillStyle = fadeOut;
      pctx.fillRect(0, 0, pw, ph);
      const halo = ctx.createRadialGradient(W / 2 + dx, bottom + dy - ph * 0.55, 0, W / 2 + dx, bottom + dy - ph * 0.55, Math.max(pw, ph) * 0.7);
      halo.addColorStop(0, rgba(primary, 0.45));
      halo.addColorStop(1, rgba(primary, 0));
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 40;
      ctx.drawImage(player, (W - pw) / 2 + dx, bottom + dy - ph);
      ctx.restore();
    }
  };
  if (!useModular) drawMotmCover();
  const glow = ctx.createRadialGradient(W * 0.3, -H * 0.05, 0, W * 0.3, -H * 0.05, H * 0.75);
  glow.addColorStop(0, rgba(primary, overPhoto ? 0.55 : 0.75));
  glow.addColorStop(0.45, rgba(primary, overPhoto ? 0.14 : 0.22));
  glow.addColorStop(1, rgba(primary, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  const low = ctx.createRadialGradient(W, H, 0, W, H, H * 0.55);
  low.addColorStop(0, rgba(secondary === primary ? primary : secondary, 0.22));
  low.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = low;
  ctx.fillRect(0, 0, W, H);
  if (!overPhoto) {
    paintPattern(ctx, W, H, primary, look);
    if (clubCrest) {
      ctx.save();
      ctx.globalAlpha = 0.07;
      ctx.filter = 'grayscale(1) brightness(1.8)';
      drawContain(ctx, clubCrest, W / 2, H * 0.56, story ? 1100 : 900);
      ctx.restore();
    }
  }
  if (!useModular) drawMotmCutout();
  // What the frosted panels blur, when there's a photo
  let backdrop: HTMLCanvasElement | undefined;
  if (overPhoto) {
    backdrop = document.createElement('canvas');
    backdrop.width = W;
    backdrop.height = H;
    backdrop.getContext('2d')?.drawImage(canvas, 0, 0);
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const M = 72; // side margin

  const allGraphicSponsors: GraphicSponsor[] = opts.graphicSponsors
    ?? [
      ...(opts.motmSponsor ? [{ id: 'motm-sponsor', name: opts.motmSponsor.name, logoUrl: opts.motmSponsor.src, tier: 'platinum' as const, placement: 'main' as const }] : []),
      ...legacySponsorsToGraphic(opts.sponsors),
    ];
  const eyebrow = kind === 'motm' ? 'AWARD' : kind !== 'score' ? 'TEAM NEWS' : match.status === 'completed' ? 'RESULT' : match.status === 'live' || match.status === 'halftime' ? 'LIVE' : 'FIXTURE';
  const competition = (match.competition || '').trim().toUpperCase();

  const modularConfig = useModular
    ? mergeGraphicConfig(
        defaultGraphicConfig({
          header: {
            showTitle: false, // Match card draws its own dramatic two-tone hero headline in Content
            showMainSponsor: kind === 'motm' ? Boolean(opts.motmSponsor) : allGraphicSponsors.some(s => s.placement === 'main'),
            mainSponsorMode: kind === 'motm' ? 'title-only' : 'auto',
            mainSponsorStyle: 'logo-and-name',
            surface: 'transparent',
            showDivider: false,
          },
          footer: {
            sponsorsHeading: opts.sponsorsLabel || 'CLUB SPONSORS',
            sponsorStyle: 'logo-tile',
            showSponsors: allGraphicSponsors.length > 0 && (kind !== 'motm' || !opts.motmSponsor),
            showQr: Boolean(opts.qr?.canvas || opts.qr?.dataUrl),
            qrCtaLine1: opts.qr?.ctaLine1 || 'Match centre',
            qrCtaLine2: opts.qr?.ctaLine2 || '& live stats',
            surface: 'glass-bar',
          },
        }),
        opts.sectionConfig,
      )
    : null;

  const modularHeaderData = {
    clubName: club.name,
    clubShortName: club.short_name || undefined,
    clubLogoUrl: club.logo_url,
    title: competition || undefined,
    tag: competition || eyebrow,
    sponsors: allGraphicSponsors,
  };
  const modularFooterData = {
    sponsors: allGraphicSponsors,
    qr: opts.qr ?? null,
    clubLink: link && link !== 'Made at itsfootball.club' ? link : undefined,
    clubName: club.name,
  };
  const modularLayout = modularConfig
    ? computeGraphicLayout({ format, config: modularConfig, header: modularHeaderData, footer: modularFooterData })
    : null;
  const modularTheme = createGraphicTheme({
    mode: 'dark',
    primary,
    secondary,
    accent: ink,
  });

  const [modularFonts, modularLoadedSponsors, modularQrImg] = modularLayout
    ? await Promise.all([
        loadGraphicFonts(),
        loadGraphicSponsors([...modularLayout.mainSponsors, ...modularLayout.footerSponsors], 16, {
          removeLogoBg: modularConfig?.footer.removeLogoBg,
          logoBgTolerance: modularConfig?.footer.logoBgTolerance,
          logoBgRemoveInterior: modularConfig?.footer.logoBgRemoveInterior,
        }),
        opts.qr?.canvas ? Promise.resolve(null) : opts.qr?.dataUrl ? loadImage(opts.qr.dataUrl) : Promise.resolve(null),
      ])
    : [null, null, null];

  if (modularLayout && modularConfig && modularFonts && modularLoadedSponsors) {
    drawHeader(
      ctx,
      modularHeaderData,
      modularLayout.mainSponsors,
      modularConfig.header,
      modularLayout.headerMetrics,
      modularLayout.W,
      modularLayout.pad,
      modularLayout.scale,
      modularTheme,
      modularFonts,
      clubCrest,
      modularLoadedSponsors,
    );
  } else {
    // Legacy header fallback when sectionConfig is not supplied
    const headY = by(270, 100, 84);
    const textX = M + 124;
    drawContain(ctx, clubCrest, M + 50, headY, 100);
    ctx.textAlign = 'left';
    ctx.fillStyle = INK;
    fit(ctx, club.name, 800, 40, W - M - textX, heading, 26);
    const clubName = ellipsize(ctx, club.name, W - M - textX);
    ctx.fillText(clubName, textX, headY - 20);
    const nameW = ctx.measureText(clubName).width;
    ctx.fillStyle = FAINT;
    spaced(ctx, 4);
    ctx.font = `700 24px ${body}`;
    ctx.fillText(eyebrow, textX, headY + 26);
    spaced(ctx, 0);
    if (competition) {
      spaced(ctx, 2);
      ctx.font = `700 22px ${body}`;
      const room = W - M - (textX + Math.max(nameW, ctx.measureText(eyebrow).width + 60)) - 32;
      const sameRow = ctx.measureText(competition).width + 44 <= room;
      const label = sameRow ? competition : ellipsize(ctx, competition, W - M * 2 - 44);
      const pillW = ctx.measureText(label).width + 44;
      const pillX = sameRow ? W - M - pillW : M;
      const pillY = sameRow ? headY : headY + by(96, 72, 72);
      roundRect(ctx, pillX, pillY - 25, pillW, 50, 25);
      ctx.fillStyle = rgba(primary, overPhoto ? 0.32 : 0.18);
      ctx.fill();
      ctx.strokeStyle = rgba(ink, 0.55);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.fillText(label, pillX + 22, pillY + 1);
      spaced(ctx, 0);
    }
  }
  ctx.textAlign = 'center';

  // When modular 3-section layout is active, map the matchday Content span strictly into contentRect
  // so headline, scoreboard, lineup pitch, or MOTM card NEVER overlap the Top Header or Bottom Footer.
  if (modularLayout && modularConfig) {
    const srcTop = by(370, 175, 135);
    const srcBot = H - by(275, 105, 72);
    const srcH = Math.max(200, srcBot - srcTop);
    const dst = modularLayout.contentRect;
    const fitK = Math.min(1, dst.h / srcH);
    const scaledH = srcH * fitK;
    const offsetY =
      modularConfig.content.verticalAlign === 'top'
        ? dst.y
        : modularConfig.content.verticalAlign === 'stretch'
          ? dst.y
          : dst.y + (dst.h - scaledH) / 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, dst.y - 6, W, dst.h + 12);
    ctx.clip();
    ctx.translate(W / 2, offsetY);
    ctx.scale(fitK, fitK);
    ctx.translate(-W / 2, -srcTop);
    drawMotmCover();
    drawMotmCutout();
  }

  const scored = kind === 'score' && !opts.hideScore && ['completed', 'live', 'halftime'].includes(match.status);
  const [first, second] = opts.headline
    || (kind === 'motm' ? ['PLAYER OF', 'THE MATCH'] : kind !== 'score' ? ['STARTING', 'XI'] : headline(match, scored));

  // Headline (on the Player of the Match card it sits under the photo, and under the player's name when
  // the name is in its own script font, which then takes the headline's place)
  const nameFirst = kind === 'motm' && !!opts.motm?.name && !!opts.motm.nameFont;
  const nameTopY = by(1150, 840, 640);
  const hlY = nameFirst ? nameTopY + by(104, 88, 76) : kind === 'motm' ? nameTopY : by(500, 290, 230);
  const hlSize = nameFirst ? by(84, 72, 60) : kind === 'motm' ? by(128, 108, 92) : by(170, 132, 116);
  ctx.font = `900 ${hlSize}px ${heading}`;
  const gap = hlSize * 0.12;
  const wA = ctx.measureText(first).width;
  const wB = ctx.measureText(second).width;
  const scale = Math.min(1, (W - M * 2) / (wA + gap + wB));
  ctx.font = `900 ${Math.floor(hlSize * scale)}px ${heading}`;
  const startX = W / 2 - (wA + gap + wB) * scale / 2;
  ctx.textAlign = 'left';
  ctx.save();
  if (overPhoto) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 30;
  }
  ctx.fillStyle = INK;
  ctx.fillText(first, startX, hlY);
  ctx.fillStyle = ink;
  ctx.fillText(second, startX + (wA + gap) * scale, hlY);
  ctx.restore();
  ctx.textAlign = 'center';

  if (kind === 'lineup' || kind === 'lineup-list') {
    const home = match.is_club_home ?? true;
    // One armband: older saved line-ups can mark several players captain, so the first one keeps it (as on the pitch)
    let captainSeen = false;
    const xi = ((home ? match.home_lineup_coords : match.away_lineup_coords) || [])
      .map(p => {
        if (!p.is_captain) return p;
        if (!captainSeen) { captainSeen = true; return p; }
        return { ...p, is_captain: false };
      })
      .sort((a, b) => (opts.keepOrder ? 0 : a.x - b.x || a.y - b.y)) // the pitch runs left to right: goalkeeper first, then back to front
      .slice(0, 11);
    const opponent = home ? match.away_team_name : match.home_team_name;
    const formation = home ? match.home_formation : match.away_formation;
    const { day, time } = kickoff(match);

    ctx.fillStyle = MUTED;
    const sub = [opponent?.trim() && `vs ${opponent.trim()}`, formation && formation.toLowerCase() !== 'custom' && formation]
      .filter(Boolean).join(' · ');
    if (sub) {
      fit(ctx, sub, 600, 38, W - M * 2, body);
      ctx.fillText(sub, W / 2, hlY + 100);
    }

    // The subs and the sponsors' logos (the free lineup builder) sit at the bottom, above the watermark,
    // and the pitch or list shrinks to make room for them
    // On the list the subs simply carry on down it, after the starters; on the pitch they get a panel of their own
    const subs = kind === 'lineup-list' ? [] : (opts.subs || []).filter(s => s.name.trim());
    const listSubs = kind === 'lineup-list' ? (opts.subs || []).filter(s => s.name.trim()) : [];
    const sponsorImgs = modularLayout ? [] : await loadSponsors(opts.sponsors, MAX_SPONSORS);
    // Smaller tiles as the rows add up, so the pitch or list keeps its room
    const sponsorLabelH = by(40, 34, 34);
    const sponsorsLaid = sponsorBlock(sponsorImgs, sponsorLabelH, by(144, 102, 102), by(368, 266, 266));
    const sponsorH = sponsorImgs.length ? sponsorsLaid.height : 0;
    let subLines: string[] = [];
    let subSize = by(32, 28, 28);
    if (subs.length) {
      const items = subs.map(s => `${s.number > 0 ? `${s.number} ` : ''}${juniorPublicName(s.name)}`);
      const room = W - M * 2 - 80;
      const wrap = (size: number) => {
        ctx.font = `600 ${size}px ${body}`;
        const lines: string[] = [];
        for (const item of items) {
          const last = lines[lines.length - 1];
          if (last && ctx.measureText(`${last}  ·  ${item}`).width <= room) lines[lines.length - 1] = `${last}  ·  ${item}`;
          else lines.push(item);
        }
        return lines;
      };
      // Two lines at a readable size, else smaller, and at most three lines in the end
      for (; subSize > 20 && wrap(subSize).length > 2; subSize -= 2);
      subLines = wrap(subSize).slice(0, 3);
      ctx.font = `600 ${subSize}px ${body}`;
      if (subLines.length === 3) subLines[2] = ellipsize(ctx, subLines[2], room);
    }
    const subLineH = Math.round(subSize * 1.45);
    const subHead = by(66, 56, 56);
    const subsH = subLines.length ? subHead + subLineH * subLines.length + by(20, 14, 14) : 0;
    const extrasGap = by(28, 20, 20);
    // The lowest the lineup may reach: clear of the watermark (and, on a story, of the app's reply box)
    const floor = H - by(240, 64, 46) - by(44, 30, 30) - sponsorH - (sponsorH && subsH ? 16 : 0) - subsH - (subsH || sponsorH ? extrasGap : 0);
    const hasExtras = subsH > 0 || sponsorH > 0;

    // Players placed on the lineup pitch: drawn where the coach put them, else (or when asked) as a numbered list
    const placed = xi.filter(p => p.name?.trim() && Number.isFinite(p.x) && Number.isFinite(p.y));
    let after: number;
    if (kind === 'lineup' && lineupHasPositions(match)) {
      // The match page's vertical TacticalPitch, redrawn: striped grass, its markings, and each
      // player as a photo (or initials in club colours) with a shirt-number tag, armband and name tag
      const top = story ? 625 : 430;
      const pitchH = hasExtras ? Math.min(story ? 920 : 800, floor - top) : story ? 920 : 800;
      const pitchW = Math.round(Math.min(W - M * 2, pitchH * (9 / 13) * 1.05));
      const left = (W - pitchW) / 2;
      const k = pitchW / 400; // the app's pitch is ~400px wide on a phone, where a marker is 44px
      ctx.save();
      roundRect(ctx, left, top, pitchW, pitchH, 16 * k);
      ctx.clip();
      for (let i = 0; i < 10; i++) {
        ctx.fillStyle = i % 2 ? '#133823' : '#0f2e1c';
        ctx.fillRect(left, top + (pitchH / 10) * i, pitchW, pitchH / 10 + 1);
      }
      const inner = ctx.createRadialGradient(W / 2, top + pitchH / 2, Math.min(pitchW, pitchH) * 0.35, W / 2, top + pitchH / 2, pitchH * 0.75);
      inner.addColorStop(0, 'rgba(0, 0, 0, 0)');
      inner.addColorStop(1, 'rgba(0, 0, 0, 0.55)');
      ctx.fillStyle = inner;
      ctx.fillRect(left, top, pitchW, pitchH);
      const line = (a: number) => { ctx.strokeStyle = `rgba(255, 255, 255, ${a})`; ctx.lineWidth = 2 * k * 0.8; };
      const X = (pct: number) => left + (pitchW * pct) / 100;
      const Y = (pct: number) => top + (pitchH * pct) / 100;
      line(0.35);
      ctx.beginPath();
      ctx.moveTo(left, Y(50));
      ctx.lineTo(left + pitchW, Y(50));
      ctx.moveTo(W / 2 + pitchW * 0.13, Y(50));
      ctx.arc(W / 2, Y(50), pitchW * 0.13, 0, Math.PI * 2);
      ctx.strokeRect(X(18), Y(0) - 2, pitchW * 0.64, pitchH * 0.16 + 2);
      ctx.strokeRect(X(18), Y(84), pitchW * 0.64, pitchH * 0.16 + 2);
      ctx.stroke();
      line(0.3);
      ctx.strokeRect(X(32), Y(0) - 2, pitchW * 0.36, pitchH * 0.06 + 2);
      ctx.strokeRect(X(32), Y(94), pitchW * 0.36, pitchH * 0.06 + 2);
      line(0.32);
      const arcR = pitchW * 0.05;
      ctx.beginPath();
      ctx.arc(W / 2, Y(16), arcR, 0, Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(W / 2, Y(84), arcR, Math.PI, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
      for (const y of [Y(11), Y(50), Y(89)]) {
        ctx.beginPath();
        ctx.arc(W / 2, y, (y === Y(50) ? 4 : 3) * k, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      roundRect(ctx, left, top, pitchW, pitchH, 16 * k);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 3 * k * 0.8;
      ctx.stroke();

      const photos = await Promise.all(placed.map(p => {
        const url = p.member_id ? opts.photos?.[p.member_id] : undefined;
        return url ? loadImage(url) : Promise.resolve(null);
      }));
      const r = 22 * k;
      placed.forEach((p, i) => {
        // TacticalPitch centres the whole marker (circle + name tag) on the spot
        const cx = X(Math.min(100, Math.max(0, p.y)));
        const cy = Y(100 - Math.min(100, Math.max(0, p.x))) - 12 * k;
        const gk = p.position === 'GK';
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
        ctx.shadowBlur = 12 * k;
        ctx.shadowOffsetY = 4 * k;
        markerPath(ctx, cx, cy, r, opts.marker);
        const photo = photos[i];
        if (photo) {
          ctx.fillStyle = '#0B0F14';
          ctx.fill();
          ctx.shadowColor = 'transparent';
          ctx.clip();
          const scale = Math.max((r * 2) / photo.naturalWidth, (r * 2) / photo.naturalHeight);
          ctx.drawImage(photo, cx - (photo.naturalWidth * scale) / 2, cy - (photo.naturalHeight * scale) / 2, photo.naturalWidth * scale, photo.naturalHeight * scale);
        } else {
          // Same fill as the marker: amber for the keeper, else the club colour shading to dark
          const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
          if (gk) {
            g.addColorStop(0, '#F59E0B');
            g.addColorStop(1, '#D97706');
          } else {
            g.addColorStop(0, 'rgba(0, 0, 0, 0)');
            g.addColorStop(1, 'rgba(0, 0, 0, 0.3)');
            ctx.fillStyle = primary;
            ctx.fill();
            ctx.shadowColor = 'transparent';
          }
          ctx.fillStyle = g;
          ctx.fill();
        }
        ctx.restore();
        markerPath(ctx, cx, cy, r, opts.marker);
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 2 * k;
        ctx.stroke();
        const shape = opts.marker || 'circle';
        // A shirt carries its number, like a real one; other markers show initials
        const shirtNumber = shape === 'jersey' && p.number > 0;
        if (!photo && (shirtNumber || p.name !== p.position)) { // an unnamed slot (the free lineup builder names it by its position) stays blank
          const parts = p.name.trim().split(/\s+/);
          const initials = (parts[0].charAt(0) + (parts.length > 1 ? parts[parts.length - 1].charAt(0) : '')).toUpperCase();
          ctx.fillStyle = '#FFFFFF';
          ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
          ctx.shadowBlur = 3 * k;
          ctx.font = `900 ${15 * k * MARKER_TEXT_SCALE[shape]}px ${heading}`;
          ctx.fillText(shirtNumber ? String(p.number) : initials, cx, cy + 1 + r * MARKER_TEXT_DROP[shape]);
          ctx.shadowBlur = 0;
        }

        // Shirt number tag (bottom-left), unless the shirt already carries it
        if (p.number > 0 && !(shirtNumber && !photo)) {
          ctx.font = `800 ${11 * k}px ${mono}`;
          const tw = Math.max(18 * k, ctx.measureText(String(p.number)).width + 8 * k);
          const tx = cx - r - 6 * k;
          const ty = cy + r + 4 * k - 16 * k;
          roundRect(ctx, tx, ty, tw, 16 * k, 5 * k);
          ctx.fillStyle = 'rgba(8, 12, 18, 0.92)';
          ctx.fill();
          ctx.strokeStyle = gk ? '#F59E0B' : primary;
          ctx.lineWidth = 1 * k;
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(String(p.number), tx + tw / 2, ty + 8.5 * k);
        }
        // Captain's armband (top-left)
        if (p.is_captain) {
          const bx = cx - r * 0.78;
          const by = cy - r * 0.78;
          ctx.beginPath();
          ctx.arc(bx, by, 8 * k, 0, Math.PI * 2);
          ctx.fillStyle = '#F59E0B';
          ctx.fill();
          ctx.strokeStyle = '#000';
          ctx.lineWidth = 1.5 * k;
          ctx.stroke();
          ctx.fillStyle = '#000';
          ctx.font = `900 ${10 * k}px ${body}`;
          ctx.fillText('C', bx, by + 0.5 * k);
        }
        // Name tag: "Mahesh S.", the pitch's default name style
        const label = juniorPublicName(p.name);
        const size = fit(ctx, label, 700, 11.5 * k, 100 * k, body, 8 * k);
        const lw = ctx.measureText(label).width + 14 * k;
        const lh = size + 8 * k;
        const ly = cy + r + 6 * k;
        roundRect(ctx, cx - lw / 2, ly, lw, lh, 5 * k);
        ctx.fillStyle = 'rgba(8, 12, 18, 0.88)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
        ctx.lineWidth = 1 * k;
        ctx.stroke();
        ctx.fillStyle = INK;
        ctx.font = `700 ${size}px ${body}`;
        ctx.fillText(label, cx, ly + lh / 2 + 1);
      });
      after = top + pitchH;
    } else {
      const top = story ? 670 : 470;
      const rows = [...xi.map(p => ({ number: p.number, name: `${p.name}${p.is_captain ? ' (C)' : ''}` })), ...listSubs.map(p => ({ number: p.number, name: p.name }))];
      const bottom = hasExtras || listSubs.length ? floor : H;
      const fitRows = (n: number) => Math.min(story ? 74 : 64, Math.floor((bottom - top - 48) / Math.max(1, n)));
      // A long squad goes into two columns rather than shrinking each row past reading
      const cols = rows.length > 8 && fitRows(rows.length) < (story ? 58 : 50) ? 2 : 1;
      const perCol = Math.ceil(rows.length / cols);
      const rowH = hasExtras || listSubs.length ? fitRows(perCol) : story ? 74 : 64;
      const colW = (W - M * 2) / cols;
      glass(ctx, M, top, W - M * 2, rowH * perCol + 48);
      if (cols === 2) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
        ctx.fillRect(W / 2 - 1, top + 32, 2, rowH * perCol - 16);
      }
      ctx.textAlign = 'left';
      rows.forEach((p, n) => {
        const col = Math.floor(n / perCol);
        const i = n % perCol;
        const x0 = M + colW * col;
        const y = top + 24 + rowH * i + rowH / 2;
        if (i > 0) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
          ctx.fillRect(x0 + (cols === 2 ? 28 : 40), y - rowH / 2, colW - (cols === 2 ? 56 : 80), 2);
        }
        ctx.fillStyle = ink;
        ctx.font = `900 ${Math.min(story ? 44 : 38, Math.round(rowH * 0.7))}px ${heading}`;
        ctx.textAlign = 'center';
        const numX = cols === 2 ? x0 + 70 : M + 90;
        if (p.number > 0) ctx.fillText(String(p.number), numX, y); // no shirt number: no "0"
        ctx.textAlign = 'left';
        ctx.fillStyle = INK;
        const nameX = cols === 2 ? x0 + 128 : M + 160;
        fit(ctx, p.name, 700, Math.min(story ? 42 : 36, Math.round(rowH * 0.66)), cols === 2 ? colW - 128 - 32 : W - M * 2 - 220, body);
        ctx.fillText(ellipsize(ctx, p.name, cols === 2 ? colW - 128 - 32 : W - M * 2 - 220), nameX, y);
      });
      ctx.textAlign = 'center';
      after = top + rowH * perCol + 48;
    }
    if (hasExtras) {
      let y = floor + extrasGap;
      if (subsH) {
        // "SUBS" over the bench names, in a glass panel like the list's
        glass(ctx, M, y, W - M * 2, subsH, 36);
        ctx.fillStyle = ink;
        spaced(ctx, 4);
        ctx.font = `800 22px ${body}`;
        ctx.fillText('SUBS', W / 2, y + subHead * 0.6);
        spaced(ctx, 0);
        ctx.fillStyle = INK;
        ctx.font = `600 ${subSize}px ${body}`;
        subLines.forEach((l, i) => ctx.fillText(l, W / 2, y + subHead + subLineH * i + subLineH / 2));
        y += subsH + 16;
      }
      if (sponsorH) {
        sponsorRow(ctx, sponsorsLaid, y, sponsorLabelH, opts.sponsorsLabel || 'OUR SPONSORS', W, M, by(260, 240, 240), body, heading);
      }
    }
    if (story && (day || time) && !hasExtras) {
      ctx.fillStyle = MUTED;
      const when = [day, time, match.venue].filter(Boolean).join(' · ');
      fit(ctx, when, 600, 34, W - M * 2, body);
      ctx.fillText(when, W / 2, after + 64);
    }
  } else if (kind === 'motm') {
    // Player of the Match: the photo fills the top (drawn with the background); without one, a big
    // star in a ring of the club colour stands in. Then the name, a short line and the result
    const m = opts.motm;
    if (!motmPhoto) {
      const cy = by(720, 520, 400);
      const r = by(200, 170, 130);
      ctx.beginPath();
      ctx.arc(W / 2, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = rgba(primary, 0.2);
      ctx.fill();
      ctx.strokeStyle = rgba(ink, 0.7);
      ctx.lineWidth = 4;
      ctx.stroke();
      if (m?.name) {
        ctx.fillStyle = INK;
        ctx.font = `900 ${Math.round(r * 0.8)}px ${heading}`;
        ctx.fillText(initialsOf(m.name), W / 2, cy + r * 0.05);
      } else star(ctx, W / 2, cy, r * 0.6, ink);
    }
    const nameSize = by(64, 54, 46);
    const nameY = hlY + hlSize * by(1.05, 1, 1);
    if (m?.name && m.nameFont) {
      // The name in its own (script) font, large and above the headline
      const size = by(116, 100, 86);
      await document.fonts?.load(`400 ${size}px ${m.nameFont}`).catch(() => null);
      ctx.save();
      if (overPhoto) {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
        ctx.shadowBlur = 30;
      }
      ctx.fillStyle = INK;
      fit(ctx, m.name, 400, size, W - M * 2, m.nameFont);
      ctx.fillText(m.name, W / 2, nameTopY);
      ctx.restore();
    } else if (m?.name) {
      const name = m.name.toUpperCase();
      ctx.fillStyle = INK;
      spaced(ctx, 2);
      fit(ctx, name, 800, nameSize, W - M * 2, heading);
      ctx.fillText(name, W / 2, nameY);
      spaced(ctx, 0);
    }
    if (m?.line && opts.icons) {
      const parts = m.line.split(/\s*[·•,|]\s*/).filter(Boolean);
      iconRow(ctx, parts.map(t => ({ icon: statIcon(t), text: t })), nameFirst ? hlY + by(66, 54, 48) : nameY + by(62, 50, 50),
        by(32, 28, 28), 600, body, W - M * 2, MUTED, ink);
    } else if (m?.line) {
      ctx.fillStyle = MUTED;
      fit(ctx, m.line, 600, by(32, 28, 28), W - M * 2, body);
      ctx.fillText(m.line, W / 2, nameFirst ? hlY + by(66, 54, 48) : nameY + by(62, 50, 50));
    }
    // The result: both crests, names and the score in one glass strip
    const [homeCrest, awayCrest] = await Promise.all([crest(match.home_team_logo), crest(match.away_team_logo)]);
    const stripH = by(150, 124, 104);
    const stripY = by(1390, 1060, 830);
    glass(ctx, M, stripY, W - M * 2, stripH, 36, backdrop);
    const mid = stripY + stripH / 2;
    const cb = stripH - 44;
    drawContain(ctx, homeCrest, M + 30 + cb / 2, mid, cb);
    drawContain(ctx, awayCrest, W - M - 30 - cb / 2, mid, cb);
    const score = opts.hideScore ? 'v' : `${match.home_score ?? 0}–${match.away_score ?? 0}`;
    ctx.font = `900 ${by(64, 56, 48)}px ${heading}`;
    const scoreW = ctx.measureText(score).width;
    const room = (W - M * 2 - 2 * (50 + cb) - scoreW - 60) / 2;
    // Both names at the same size: the size the longer one fits at
    const stripNameSize = Math.min(...[match.home_team_name, match.away_team_name].map(n => fit(ctx, n, 700, by(32, 28, 28), room, heading, 18)));
    ctx.font = `700 ${stripNameSize}px ${heading}`;
    ctx.fillStyle = INK;
    ctx.textAlign = 'left';
    ctx.fillText(ellipsize(ctx, match.home_team_name, room), M + 50 + cb, mid);
    ctx.textAlign = 'right';
    ctx.fillText(ellipsize(ctx, match.away_team_name, room), W - M - 50 - cb, mid);
    ctx.textAlign = 'center';
    ctx.font = `900 ${by(64, 56, 48)}px ${heading}`;
    ctx.fillText(score, W / 2, mid + 2);
    const { day } = kickoff(match);
    const when = [day, match.venue].filter(Boolean).join(' · ');
    const [motmSponsor] = opts.motmSponsor ? await loadSponsors([opts.motmSponsor], 1) : [];
    if (motmSponsor) {
      // "SUPPORTED BY" and the sponsor's logo on a white tile, in one glass pill under the result
      const pillH = by(84, 66, 64);
      const maxPillY = H - by(275, 105, 72) - pillH - 8;
      const pillY = Math.min(by(1600, 1236, 984) - pillH / 2, maxPillY);
      const tileH = pillH - 20;
      const tileW = by(250, 210, 200);
      ctx.font = `700 ${by(22, 19, 19)}px ${body}`;
      spaced(ctx, 4);
      const labelW = ctx.measureText('SUPPORTED BY').width;
      const pillW = 28 + labelW + 22 + tileW + 10;
      const pillX = (W - pillW) / 2;
      glass(ctx, pillX, pillY, pillW, pillH, pillH / 2, backdrop);
      ctx.fillStyle = MUTED;
      ctx.textAlign = 'left';
      ctx.fillText('SUPPORTED BY', pillX + 28, pillY + pillH / 2 + 1);
      spaced(ctx, 0);
      sponsorTile(ctx, motmSponsor, pillX + 28 + labelW + 22, pillY + 10, tileW, tileH, heading);
      ctx.textAlign = 'center';
    } else if (when && !square && opts.icons) {
      iconRow(ctx, [{ icon: 'calendar', text: day }, { icon: 'pin', text: match.venue || '' }], stripY + stripH + by(60, 48, 48),
        by(30, 26, 26), 600, body, W - M * 2, MUTED, ink);
    } else if (when && !square) {
      ctx.fillStyle = FAINT;
      fit(ctx, when, 600, by(30, 26, 26), W - M * 2, body);
      ctx.fillText(when, W / 2, stripY + stripH + by(60, 48, 48));
    }
  } else {
    const [homeCrest, awayCrest] = await Promise.all([crest(match.home_team_logo), crest(match.away_team_logo)]);
    // The club's sponsors (its own match graphics): a glass strip above the watermark. Not on the
    // square card, nor with a Player of the Match row, nor when the modular footer already renders sponsors
    const clubSponsors = modularLayout || square || (scored && opts.motm?.name) ? [] : await loadSponsors(opts.sponsors, MAX_SPONSORS);
    const stripLabelH = by(36, 32, 0);
    const stripLaid = sponsorBlock(clubSponsors, stripLabelH, by(114, 92, 0), by(328, 252, 0));
    const stripH = clubSponsors.length ? by(22, 18, 0) + stripLaid.height + by(18, 14, 0) : 0;
    // On a story everything moves up a little to make room
    const panelTop = by(640, 400, 320) - (stripH && story ? 60 : 0);
    // A second or third row of sponsors takes its room from the teams panel, which shrinks to fit (k)
    const fullPanelH = by(540, 420, 330);
    const panelH = fullPanelH - Math.max(0, stripH - by(190, 156, 0));
    const k = panelH / fullPanelH;
    glass(ctx, M, panelTop, W - M * 2, panelH, 44, backdrop);
    const crestBox = by(210, 170, 140) * k;
    const colX = [M + 200, W - M - 200];
    const crestY = panelTop + by(200, 150, 125) * k;
    drawContain(ctx, homeCrest, colX[0], crestY, crestBox);
    drawContain(ctx, awayCrest, colX[1], crestY, crestBox);
    ctx.fillStyle = INK;
    const nameY = panelTop + panelH - by(110, 82, 70) * k;
    wrapTwo(ctx, match.home_team_name, 800, by(44, 38, 34), 340, heading, colX[0], nameY);
    wrapTwo(ctx, match.away_team_name, 800, by(44, 38, 34), 340, heading, colX[1], nameY);

    if (scored) {
      ctx.fillStyle = INK;
      const score = `${match.home_score ?? 0}–${match.away_score ?? 0}`;
      fit(ctx, score, 900, Math.round(by(160, 132, 120) * k), 270, heading, 60);
      ctx.fillText(score, W / 2, crestY);
      if (match.home_penalty_score != null && match.away_penalty_score != null) {
        ctx.fillStyle = MUTED;
        ctx.font = `700 28px ${body}`;
        ctx.fillText(`${match.home_penalty_score}–${match.away_penalty_score} on pens`, W / 2, crestY + by(120, 96, 88) * k);
      }
    } else {
      // "VS" in a ring of the club colour
      ctx.beginPath();
      ctx.arc(W / 2, crestY, by(74, 60, 56) * k, 0, Math.PI * 2);
      ctx.fillStyle = rgba(primary, 0.2);
      ctx.fill();
      ctx.strokeStyle = rgba(ink, 0.7);
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.font = `900 ${Math.round(by(60, 50, 46) * k)}px ${heading}`;
      ctx.fillText('VS', W / 2, crestY + 3);
    }

    const below = panelTop + panelH + by(70, 50, 44);
    // With a Player of the Match row under them, the scorers get fewer lines
    const chip = scored && !!opts.motm?.name;
    if (scored && opts.events?.length) {
      // Goalscorers under each team
      ctx.font = `600 ${by(32, 28, 26)}px ${body}`;
      const lineH = by(48, 40, 38);
      const max = chip ? by(4, 3, 2) : stripH ? 3 : by(6, 3, 3);
      (['home', 'away'] as const).forEach((side, i) => {
        const lines = scorerLines(opts.events!, side);
        const shown = lines.length > max ? [...lines.slice(0, max - 1), `+${lines.length - max + 1} more`] : lines;
        if (opts.scorerBalls) {
          // One left-aligned block per team, a ball beside each line
          const size = Math.min(...shown.map(line => fit(ctx, line, 600, by(32, 28, 26), 360, body, 20)));
          ctx.font = `600 ${size}px ${body}`;
          const blockW = Math.max(0, ...shown.map(line => ctx.measureText(line).width)) + size * 1.1;
          const x0 = colX[i] - blockW / 2;
          ctx.textAlign = 'left';
          shown.forEach((line, j) => {
            ball(ctx, x0 + size * 0.4, below + j * lineH, size * 0.4);
            ctx.fillStyle = MUTED;
            ctx.fillText(line, x0 + size * 1.1, below + j * lineH);
          });
          ctx.textAlign = 'center';
          return;
        }
        shown.forEach((line, j) => {
          ctx.fillStyle = MUTED;
          fit(ctx, line, 600, by(32, 28, 26), 400, body, 20);
          ctx.fillText(line, colX[i], below + j * lineH);
        });
      });
    }

    // Player of the Match: a glass row with their photo (or initials), the label, the name and a star
    if (chip) {
      const chipH = by(150, 112, 96);
      const chipY = by(1480, 1045, 860);
      const cw = W - M * 2;
      glass(ctx, M, chipY - chipH / 2, cw, chipH, chipH / 2, backdrop);
      const pr = chipH / 2 - 14;
      const px = M + 14 + pr;
      const chipPhoto = opts.motm!.photo ? await loadImage(opts.motm!.photo) : null;
      ctx.save();
      ctx.beginPath();
      ctx.arc(px, chipY, pr, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = rgba(primary, 0.35);
      ctx.fillRect(px - pr, chipY - pr, pr * 2, pr * 2);
      if (chipPhoto) drawCover(ctx, chipPhoto, px - pr, chipY - pr, pr * 2, pr * 2, opts.motm!.cutout ? 0 : opts.motm!.focusY ?? 0.3);
      else {
        ctx.fillStyle = INK;
        ctx.font = `900 ${Math.round(pr * 0.8)}px ${heading}`;
        ctx.fillText(initialsOf(opts.motm!.name), px, chipY + 2);
      }
      ctx.restore();
      ctx.beginPath();
      ctx.arc(px, chipY, pr, 0, Math.PI * 2);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.stroke();
      const tx = px + pr + 26;
      ctx.textAlign = 'left';
      ctx.fillStyle = ink;
      spaced(ctx, 3);
      ctx.font = `800 ${by(22, 20, 19)}px ${body}`;
      ctx.fillText('PLAYER OF THE MATCH', tx, chipY - by(24, 21, 19));
      spaced(ctx, 0);
      ctx.fillStyle = INK;
      const room = W - M - by(66, 60, 56) - 50 - tx;
      fit(ctx, opts.motm!.name, 800, by(48, 40, 36), room, heading);
      ctx.fillText(ellipsize(ctx, opts.motm!.name, room), tx, chipY + by(20, 18, 16));
      ctx.textAlign = 'center';
      star(ctx, W - M - by(66, 60, 56), chipY, by(32, 28, 26), ink);
    }

    // Kick-off, date and ground: on a fixture always, on a result as one quiet line
    const { day, time } = kickoff(match);
    // The date card (a fixture's), closer under the teams on a story with sponsors to leave them room
    const dateTop = below - by(10, 15, 15) - (stripH && story ? 25 : 0);
    if (!scored) {
      const top = dateTop;
      const cardH = by(270, 210, 200);
      glass(ctx, M, top, W - M * 2, cardH, 36, backdrop);
      const cells: [string, string][] = [['DATE', day], ['KICK-OFF', time]];
      cells.forEach(([label, value], i) => {
        const cx = M + (W - M * 2) * (i === 0 ? 0.27 : 0.73);
        ctx.fillStyle = FAINT;
        spaced(ctx, 3);
        ctx.font = `700 22px ${body}`;
        ctx.fillText(label, cx, top + by(56, 46, 46));
        spaced(ctx, 0);
        ctx.fillStyle = INK;
        fit(ctx, value || 'TBC', 800, by(54, 46, 44), (W - M * 2) / 2 - 60, heading);
        ctx.fillText(value || 'TBC', cx, top + by(110, 96, 92));
      });
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.fillRect(W / 2 - 1, top + 30, 2, by(115, 100, 95));
      if (match.venue) {
        ctx.fillRect(M + 40, top + by(170, 140, 134), W - M * 2 - 80, 2);
        ctx.fillStyle = MUTED;
        fit(ctx, match.venue, 600, by(34, 30, 28), W - M * 2 - 80, body);
        ctx.fillText(match.venue, W / 2, top + by(222, 176, 168));
      }
    } else if (opts.icons) {
      iconRow(ctx, [{ icon: 'calendar', text: day }, { icon: 'pin', text: match.venue || '' }], H - by(310, 150, 100),
        28, 600, body, W - M * 2, MUTED, ink);
    } else {
      ctx.fillStyle = FAINT;
      const line = [day, match.venue].filter(Boolean).join(' · ');
      fit(ctx, line, 600, 28, W - M * 2, body);
      ctx.fillText(line, W / 2, H - by(310, 150, 100));
    }

    if (stripH && !modularLayout) {
      // Under the date card on a fixture; on a result, just above the quiet date line
      const stripY = scored ? H - by(310, 150, 100) - by(46, 36, 0) - stripH : dateTop + by(270, 210, 200) + by(24, 24, 0);
      glass(ctx, M, stripY, W - M * 2, stripH, 32, backdrop);
      sponsorRow(ctx, stripLaid, stripY + by(22, 18, 0), stripLabelH, opts.sponsorsLabel || 'CLUB SPONSORS',
        W, M + 24, by(300, 300, 0), body, heading);
    }
  }

  // 3. Bottom Section: Modular Footer (Tiered Sponsors + QR + vector itsfootball.club branding)
  if (modularLayout && modularConfig && modularFonts && modularLoadedSponsors) {
    ctx.restore();
    drawFooter(
      ctx,
      modularFooterData,
      modularConfig.footer,
      modularLayout.footerMetrics,
      modularLayout.W,
      modularLayout.H,
      modularLayout.pad,
      modularLayout.scale,
      modularTheme,
      modularFonts,
      modularLoadedSponsors,
      opts.qr?.canvas ?? modularQrImg,
    );
  } else {
    // Crisp vector itsfootball.club branding bar for legacy calls
    const markY = H - by(240, 64, 46);
    const wmH = 22;
    const wmW = wordmarkWidth(wmH);
    if (link && link !== 'Made at itsfootball.club') {
      ctx.globalAlpha = 0.72;
      ctx.font = `600 22px ${body}`;
      ctx.fillStyle = INK;
      ctx.textAlign = 'left';
      ctx.fillText(ellipsize(ctx, link, W - M * 2 - wmW - 24), M, markY + 1);
      ctx.globalAlpha = 1;
      drawBrandWordmark(ctx, W - M - wmW, markY - wmH / 2, wmH, 'dark', { alpha: 0.85 });
    } else {
      drawBrandWordmark(ctx, (W - wmW) / 2, markY - wmH / 2, wmH, 'dark', { alpha: 0.85 });
    }
  }

  return new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not create the image.'))), 'image/png'));
}

/** The club's address for the watermark: its own domain when it has one, else itsfootball.club/<slug> */
export function shareLink(club: Pick<Club, 'slug' | 'custom_domain'>): string {
  return club.custom_domain || `${new URL(SITE_URL).host}/${club.slug}`;
}

/** The club's side of the saved lineup */
function clubLineup(match: Match) {
  return ((match.is_club_home ?? true) ? match.home_lineup_coords : match.away_lineup_coords) || [];
}

/** Whether the saved lineup has players placed on the pitch (not all on one spot), so it can be drawn there */
export function lineupHasPositions(match: Match): boolean {
  const placed = clubLineup(match).filter(p => p.name?.trim() && Number.isFinite(p.x) && Number.isFinite(p.y));
  return placed.length > 1 && new Set(placed.map(p => `${Math.round(p.x)}:${Math.round(p.y)}`)).size > 1;
}
