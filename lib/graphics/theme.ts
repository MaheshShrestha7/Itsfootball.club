import { evaluateColorContrast, readableClubInk } from '@/lib/theme-utils';
import type { GraphicFonts, GraphicTheme } from './types';

export const GRAPHIC_DISPLAY_FONT = '"Barlow Condensed", "Impact", "Arial Narrow", system-ui, sans-serif';
export const GRAPHIC_MONO_FONT = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

export function safeHex(c: string | null | undefined, fallback: string): string {
  return c && /^#[0-9a-f]{6}$/i.test(c.trim()) ? c.trim() : fallback;
}

export function hexRgba(c: string, alpha: number): string {
  const h = safeHex(c, '#10B981');
  const n = parseInt(h.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** Creates an accessible, high-contrast theme token set for dark or light graphics. */
export function createGraphicTheme(opts: {
  mode: 'dark' | 'light';
  primary?: string | null;
  secondary?: string | null;
  accent?: string | null;
  footerBg?: string;
}): GraphicTheme {
  const primary = safeHex(opts.primary, '#10B981');
  const secondary = safeHex(opts.secondary, '#0F172A');

  if (opts.mode === 'light') {
    const accent = safeHex(opts.accent, readableClubInk(primary, 'light'));
    const tagContrast = evaluateColorContrast(primary);
    return {
      mode: 'light',
      primary,
      secondary,
      accent,
      ink: '#0F172A',
      muted: '#475569',
      faint: '#64748B',
      divider: 'rgba(15, 23, 42, 0.12)',
      headerBg: primary,
      footerBg: opts.footerBg ?? '#F8FAFC',
      footerInk: '#0F172A',
      footerMuted: '#475569',
      tagBg: primary,
      tagInk: tagContrast.bestTextColor,
      tileBg: '#FFFFFF',
      tileBorder: '#E2E8F0',
      tileInk: '#0F172A',
    };
  }

  const accent = safeHex(opts.accent, readableClubInk(primary, 'dark'));
  const tagContrast = evaluateColorContrast(accent);
  return {
    mode: 'dark',
    primary,
    secondary,
    accent,
    ink: '#F8FAFC',
    muted: 'rgba(248, 250, 252, 0.76)',
    faint: 'rgba(248, 250, 252, 0.50)',
    divider: 'rgba(248, 250, 252, 0.14)',
    headerBg: 'rgba(7, 11, 18, 0.72)',
    footerBg: opts.footerBg ?? 'rgba(5, 8, 15, 0.88)',
    footerInk: '#F8FAFC',
    footerMuted: 'rgba(248, 250, 252, 0.68)',
    tagBg: accent,
    tagInk: tagContrast.bestTextColor,
    tileBg: '#FFFFFF',
    tileBorder: 'rgba(255, 255, 255, 0.16)',
    tileInk: '#070B12',
  };
}

/** Loads the app's configured web fonts for crisp Canvas rendering. */
export async function loadGraphicFonts(): Promise<GraphicFonts> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      heading: 'system-ui, sans-serif',
      display: GRAPHIC_DISPLAY_FONT,
      body: 'system-ui, sans-serif',
      mono: GRAPHIC_MONO_FONT,
    };
  }
  const rootStyle = getComputedStyle(document.documentElement);
  const body = getComputedStyle(document.body).fontFamily || '"Inter", system-ui, sans-serif';
  const outfit = rootStyle.getPropertyValue('--font-outfit').trim();
  const jetbrains = rootStyle.getPropertyValue('--font-jetbrains').trim();
  const heading = outfit ? `${outfit}, ${body}` : body;
  const mono = jetbrains ? `${jetbrains}, ${GRAPHIC_MONO_FONT}` : GRAPHIC_MONO_FONT;

  await Promise.all(
    [
      `900 80px ${heading}`,
      `800 40px ${heading}`,
      `700 30px ${body}`,
      `600 24px ${body}`,
      `900 32px ${GRAPHIC_DISPLAY_FONT}`,
    ].map(f => document.fonts?.load(f).catch(() => null)),
  );

  return { heading, display: GRAPHIC_DISPLAY_FONT, body, mono };
}

export function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, rad);
  } else {
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }
}

export function setTracking(ctx: CanvasRenderingContext2D, px: number): void {
  if ('letterSpacing' in ctx) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${px}px`;
  }
}

export function fitCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: number,
  maxSize: number,
  maxWidth: number,
  family: string,
  minSize = 14,
): number {
  let size = maxSize;
  ctx.font = `${weight} ${size}px ${family}`;
  while (size > minSize && ctx.measureText(text).width > maxWidth) {
    size = Math.max(minSize, size - 2);
    ctx.font = `${weight} ${size}px ${family}`;
  }
  return size;
}

export function ellipsizeCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out.trimEnd()}…`;
}

export function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  weight: number,
  maxFont: number,
  minFont: number,
  family: string,
  maxLines = 2,
): { lines: string[]; fontSize: number; lineHeight: number } {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { lines: [''], fontSize: minFont, lineHeight: Math.round(minFont * 1.15) };

  const step = maxFont <= 18 ? 1 : 2;
  for (let size = maxFont; size >= minFont; size -= step) {
    ctx.font = `${weight} ${size}px ${family}`;
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (!current || ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    if (lines.length <= maxLines && lines.every(l => ctx.measureText(l).width <= maxWidth)) {
      return { lines, fontSize: size, lineHeight: Math.round(size * 1.14) };
    }
  }

  ctx.font = `${weight} ${minFont}px ${family}`;
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (!current || ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else if (lines.length < maxLines - 1) {
      lines.push(current);
      current = word;
    } else {
      current = `${current} ${word}`;
    }
  }
  if (current) lines.push(ellipsizeCanvasText(ctx, current, maxWidth));
  return {
    lines: lines.slice(0, maxLines),
    fontSize: minFont,
    lineHeight: Math.round(minFont * 1.14),
  };
}

/**
 * Draws an image/canvas cleanly onto `ctx` with high-quality smoothing and
 * progressive 0.5x half-step downscaling when shrinking by >2x (prevents
 * jagged aliasing/shimmering on detailed logos in compact sponsor tiles).
 */
/**
 * Draws a logo in a box: 'fit' shows the whole logo, 'fill' covers the box. Zoom scales it further;
 * anything past `clip` (default: the box) is cropped.
 */
export function drawLogoInBox(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | HTMLCanvasElement,
  box: { x: number; y: number; w: number; h: number },
  fit: 'fit' | 'fill' = 'fit',
  zoom = 1,
  clip: { x: number; y: number; w: number; h: number; r?: number } = box,
): void {
  const iw = 'naturalWidth' in img ? img.naturalWidth : img.width;
  const ih = 'naturalHeight' in img ? img.naturalHeight : img.height;
  if (!iw || !ih || box.w <= 0 || box.h <= 0) return;
  const s = (fit === 'fill' ? Math.max(box.w / iw, box.h / ih) : Math.min(box.w / iw, box.h / ih)) * Math.max(1, Math.min(1.6, zoom || 1));
  const dw = iw * s;
  const dh = ih * s;
  ctx.save();
  if (fit === 'fill' || s * iw > clip.w || s * ih > clip.h || zoom > 1) {
    drawRoundRect(ctx, clip.x, clip.y, clip.w, clip.h, clip.r ?? 0);
    ctx.clip();
  }
  drawImageCrisp(ctx, img, box.x + (box.w - dw) / 2, box.y + (box.h - dh) / 2, dw, dh);
  ctx.restore();
}

export function drawImageCrisp(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | HTMLCanvasElement | null,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
): void {
  if (!img || dw <= 0 || dh <= 0) return;
  const iw = 'naturalWidth' in img ? img.naturalWidth : img.width;
  const ih = 'naturalHeight' in img ? img.naturalHeight : img.height;
  if (!iw || !ih) return;

  const prevEnabled = ctx.imageSmoothingEnabled;
  const prevQuality = ctx.imageSmoothingQuality;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  let src: HTMLImageElement | HTMLCanvasElement = img;
  let sw = iw;
  let sh = ih;

  // Step down in 0.5x increments while source is >2x larger than destination
  if (typeof document !== 'undefined' && (sw > dw * 2 || sh > dh * 2)) {
    let steps = 0;
    while ((sw > dw * 2 || sh > dh * 2) && steps < 4) {
      const nw = Math.max(Math.round(dw), Math.round(sw * 0.5));
      const nh = Math.max(Math.round(dh), Math.round(sh * 0.5));
      if (nw === sw && nh === sh) break;
      const stepCanvas = document.createElement('canvas');
      stepCanvas.width = nw;
      stepCanvas.height = nh;
      const sctx = stepCanvas.getContext('2d');
      if (!sctx) break;
      sctx.imageSmoothingEnabled = true;
      sctx.imageSmoothingQuality = 'high';
      sctx.drawImage(src, 0, 0, sw, sh, 0, 0, nw, nh);
      src = stepCanvas;
      sw = nw;
      sh = nh;
      steps++;
    }
  }

  ctx.drawImage(src, 0, 0, sw, sh, dx, dy, dw, dh);
  ctx.imageSmoothingEnabled = prevEnabled;
  ctx.imageSmoothingQuality = prevQuality;
}

export function drawImageContain(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | HTMLCanvasElement | null,
  cx: number,
  cy: number,
  maxW: number,
  maxH = maxW,
): void {
  if (!img) return;
  const iw = 'naturalWidth' in img ? img.naturalWidth : img.width;
  const ih = 'naturalHeight' in img ? img.naturalHeight : img.height;
  if (!iw || !ih) return;
  const scale = Math.min(maxW / iw, maxH / ih);
  const w = iw * scale;
  const h = ih * scale;
  drawImageCrisp(ctx, img, cx - w / 2, cy - h / 2, w, h);
}
