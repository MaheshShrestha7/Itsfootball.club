'use client';

// Pro-level "Welcome to the Club" member cards drawn on an HTML5 canvas in the browser
// (1080×1350 post, 1080×1920 story, 1080×1080 square). Aligned with lib/birthday-card.ts
// and reusing the exact tiered white-tile sponsor strip from lib/share-card.ts.
import { DEFAULT_CREST } from '@/lib/crest';
import { corsCopy } from '@/lib/image-color';
import {
  CARD_SIZES,
  MAX_SPONSORS,
  loadSponsors,
  sponsorBlock,
  sponsorRow,
  type CardFormat,
  type CardSponsor,
} from '@/lib/share-card';
import type { Club } from '@/lib/supabase/types';
import {
  effectiveWelcomeStyle,
  getWelcomeHeadline,
  hexToRgb,
  resolveWelcomePalette,
  splitDisplayName,
  type ResolvedWelcomePalette,
  type WelcomeHeadlineId,
  type WelcomeMemberCategory,
  type WelcomePaletteMode,
  type WelcomeStyle,
} from '@/lib/welcome-card-meta';

import {
  computeGraphicLayout,
  createGraphicTheme,
  defaultGraphicConfig,
  drawFooter,
  drawHeader,
  legacySponsorsToGraphic,
  loadGraphicFonts,
  loadGraphicSponsors,
  mergeGraphicConfig,
  resolveGraphicColors,
  type DeepPartial,
  type GraphicSectionConfig,
  type GraphicSponsor,
} from '@/lib/graphics';

export type { WelcomeHeadlineId, WelcomeMemberCategory, WelcomePaletteMode, WelcomeStyle };

export interface WelcomeCardInput {
  displayName: string;
  category: WelcomeMemberCategory;
  roleLabel: string;
  unitLabel?: string;
  jerseyNumber?: number;
  position?: string;
  teamName?: string;
  seasonLabel?: string;
  isJunior?: boolean;
  photoUrl?: string;
}

export interface WelcomeCardOptions {
  style?: WelcomeStyle;
  format?: CardFormat;
  paletteMode?: WelcomePaletteMode;
  customColor?: string;
  headlineId?: WelcomeHeadlineId;
  showSeason?: boolean;
  /** Photo framing controls (focusX/focusY: 0..1, zoom: 1..2) */
  zoom?: number;
  focusX?: number;
  focusY?: number;
  /** True when photoUrl is a background-removed transparent PNG cutout */
  cutout?: boolean;
  sponsors?: CardSponsor[];
  graphicSponsors?: GraphicSponsor[];
  clubLink?: string;
  sectionConfig?: DeepPartial<GraphicSectionConfig>;
}

const DISPLAY_FONT = 'Impact, "Arial Narrow", "Helvetica Neue", system-ui, sans-serif';
const SANS_FONT = '"Helvetica Neue", Arial, system-ui, sans-serif';
const SERIF_FONT = 'Georgia, "Times New Roman", serif';
const MONO_FONT = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

async function loadImage(src: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!src) return null;
  const safe = src.startsWith('data:') || src.startsWith('blob:') || src.startsWith('/') ? src : await corsCopy(src);
  if (!safe) return null;
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = safe;
  });
}

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  startPx: number,
  minPx: number,
  fontTpl: (px: number) => string,
): number {
  let px = startPx;
  while (px > minPx) {
    ctx.font = fontTpl(px);
    if (ctx.measureText(text).width <= maxW) break;
    px -= 2;
  }
  return px;
}

/** Subtle procedural film grain overlay for authentic print/broadcast finish */
function drawFilmGrain(ctx: CanvasRenderingContext2D, w: number, h: number, alpha = 0.045) {
  const tile = document.createElement('canvas');
  tile.width = 128;
  tile.height = 128;
  const tctx = tile.getContext('2d');
  if (!tctx) return;
  const img = tctx.createImageData(128, 128);
  let seed = 1337;
  for (let i = 0; i < img.data.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const v = seed & 255;
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = Math.round(alpha * 255);
  }
  tctx.putImageData(img, 0, 0);
  const pat = ctx.createPattern(tile, 'repeat');
  if (!pat) return;
  ctx.save();
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function drawHalftone(ctx: CanvasRenderingContext2D, w: number, h: number, color = 'rgba(255,255,255,0.08)', step = 26, r = 2.2) {
  ctx.save();
  ctx.fillStyle = color;
  for (let y = step / 2; y < h; y += step) {
    for (let x = step / 2; x < w; x += step) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Cover-crop draw into box (x, y, bw, bh) with top-weighted default focus and optional monochrome */
function drawPhotoBox(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  bw: number,
  bh: number,
  opts: { zoom?: number; focusX?: number; focusY?: number; cutout?: boolean; grayscale?: boolean; fadeBottom?: boolean },
) {
  const zoom = Math.max(1, Math.min(2.2, opts.zoom ?? 1));
  const fx = Math.max(0, Math.min(1, opts.focusX ?? 0.5));
  const fy = Math.max(0, Math.min(1, opts.focusY ?? 0.22));
  const iw = img.naturalWidth || 1;
  const ih = img.naturalHeight || 1;

  const off = document.createElement('canvas');
  off.width = Math.max(1, Math.round(bw));
  off.height = Math.max(1, Math.round(bh));
  const octx = off.getContext('2d');
  if (!octx) return;
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';

  if (opts.cutout) {
    const scale = Math.min(bw / iw, bh / ih) * zoom * 0.96;
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (bw - dw) * fx;
    const dy = (bh - dh) * (0.2 + fy * 0.8);
    octx.drawImage(img, dx, dy, dw, dh);
  } else {
    const scale = Math.max(bw / iw, bh / ih) * zoom;
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (bw - dw) * fx;
    const dy = (bh - dh) * fy;
    octx.drawImage(img, dx, dy, dw, dh);
  }

  if (opts.grayscale) {
    const id = octx.getImageData(0, 0, off.width, off.height);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const c = Math.max(0, Math.min(255, (lum - 128) * 1.24 + 124));
      d[i] = c;
      d[i + 1] = c;
      d[i + 2] = c;
    }
    octx.putImageData(id, 0, 0);
  }

  if (opts.fadeBottom) {
    octx.globalCompositeOperation = 'destination-in';
    const g = octx.createLinearGradient(0, bh * 0.48, 0, bh);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(0.75, 'rgba(0,0,0,0.45)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    octx.fillStyle = g;
    octx.fillRect(0, 0, bw, bh);
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, bw, bh);
  ctx.clip();
  ctx.drawImage(off, x, y);
  ctx.restore();
}

/** Hallmark circular club crest medallion with subtle elevation shadow and crisp border ring */
function drawCrestMedallion(
  ctx: CanvasRenderingContext2D,
  crest: HTMLImageElement | null,
  cx: number,
  cy: number,
  r: number,
  palette: ResolvedWelcomePalette,
  lightSurface = false,
) {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.30)';
  ctx.shadowBlur = Math.round(r * 0.45);
  ctx.shadowOffsetY = Math.round(r * 0.12);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
  ctx.clip();
  if (crest) {
    const pad = r * 0.14;
    const maxDim = (r - pad) * 2;
    const scale = Math.min(maxDim / (crest.naturalWidth || 1), maxDim / (crest.naturalHeight || 1));
    const dw = (crest.naturalWidth || maxDim) * scale;
    const dh = (crest.naturalHeight || maxDim) * scale;
    ctx.drawImage(crest, cx - dw / 2, cy - dh / 2, dw, dh);
  } else {
    const s = r * 0.66;
    ctx.beginPath();
    ctx.moveTo(cx, cy - s);
    ctx.lineTo(cx + s * 0.86, cy - s * 0.62);
    ctx.lineTo(cx + s * 0.86, cy + s * 0.12);
    ctx.quadraticCurveTo(cx + s * 0.86, cy + s * 0.72, cx, cy + s);
    ctx.quadraticCurveTo(cx - s * 0.86, cy + s * 0.72, cx - s * 0.86, cy + s * 0.12);
    ctx.lineTo(cx - s * 0.86, cy - s * 0.62);
    ctx.closePath();
    ctx.fillStyle = palette.primary;
    ctx.fill();
    ctx.lineWidth = Math.max(2, r * 0.06);
    ctx.strokeStyle = palette.accent;
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = lightSurface ? 'rgba(15, 23, 42, 0.22)' : rgba(palette.accent, 0.55);
  ctx.lineWidth = Math.max(2.5, r * 0.06);
  ctx.stroke();
  ctx.restore();
}

/**
 * Tiered club sponsor footer matching lib/share-card.ts (Platinum/Gold on bigger top rows up to 3/row,
 * lower-tier on 0.72x tiles below up to 5/row, centred white rounded tiles under OUR SPONSORS).
 */
function drawTieredSponsorFooter(
  _ctx: CanvasRenderingContext2D,
  _areaW: number,
  _topY: number,
  _padX: number,
  _block: ReturnType<typeof sponsorBlock> | null,
  _labelH: number,
  _maxTileW: number,
  _clubName: string,
  _light = false,
) {
  // Handled by modular Bottom Section (drawFooter from lib/graphics)
}

function drawArchitecturalJersey(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  numberText: string,
  nameplate: string,
  palette: ResolvedWelcomePalette,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  const glow = ctx.createRadialGradient(0, 0, 20, 0, 0, 290);
  glow.addColorStop(0, rgba(palette.primary, 0.55));
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 290, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-72, -195);
  ctx.lineTo(-34, -195);
  ctx.lineTo(0, -158);
  ctx.lineTo(34, -195);
  ctx.lineTo(72, -195);
  ctx.lineTo(185, -135);
  ctx.lineTo(154, -44);
  ctx.lineTo(102, -68);
  ctx.lineTo(102, 195);
  ctx.lineTo(-102, 195);
  ctx.lineTo(-102, -68);
  ctx.lineTo(-154, -44);
  ctx.lineTo(-185, -135);
  ctx.closePath();

  const grad = ctx.createLinearGradient(-150, -195, 150, 195);
  grad.addColorStop(0, palette.primary);
  grad.addColorStop(1, palette.deep);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.fillRect(-52, -200, 26, 420);
  ctx.fillRect(26, -200, 26, 420);
  ctx.restore();

  ctx.lineWidth = 6;
  ctx.strokeStyle = palette.accent;
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-40, -195);
  ctx.lineTo(0, -152);
  ctx.lineTo(40, -195);
  ctx.lineWidth = 7;
  ctx.strokeStyle = palette.accent;
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const npSize = fitFontSize(ctx, nameplate, 178, 30, 16, px => `800 ${px}px ${SANS_FONT}`);
  ctx.font = `800 ${npSize}px ${SANS_FONT}`;
  ctx.fillText(nameplate, 0, -68);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 176px ${DISPLAY_FONT}`;
  ctx.fillText(numberText, 0, 74);

  ctx.restore();
}

/** Official Club Seal centerpiece for non-player members (coaches, committee, supporters) */
function drawOfficialClubSeal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  crest: HTMLImageElement | null,
  roleLabel: string,
  palette: ResolvedWelcomePalette,
) {
  ctx.save();
  const glow = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.65);
  glow.addColorStop(0, rgba(palette.primary, 0.55));
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.65, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = rgba(palette.accent, 0.45);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.12, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.24, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  drawCrestMedallion(ctx, crest, cx, cy, r * 0.92, palette, false);

  const tag = (roleLabel || 'OFFICIAL MEMBER').toUpperCase();
  ctx.font = `800 24px ${MONO_FONT}`;
  const tw = Math.min(540, ctx.measureText(tag).width + 64);
  const ty = cy + r * 1.12;
  ctx.fillStyle = palette.accent;
  ctx.fillRect(cx - tw / 2, ty - 24, tw, 48);
  ctx.fillStyle = '#0A0A0C';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(tag, cx, ty + 1, tw - 24);
  ctx.restore();
}

export async function drawWelcomeCard(
  member: WelcomeCardInput,
  club: Pick<Club, 'name' | 'short_name' | 'slug' | 'logo_url' | 'primary_color' | 'secondary_color' | 'founded_year'>,
  options: WelcomeCardOptions = {},
): Promise<Blob> {
  const format: CardFormat = options.format || 'post';
  const { w, h } = CARD_SIZES[format];
  const resolvedColors = resolveGraphicColors(options.sectionConfig?.colors, {
    primary: club.primary_color,
    secondary: club.secondary_color,
    accent: (club as { accent_color?: string | null }).accent_color,
  });
  const rawPalette = resolveWelcomePalette(resolvedColors.primary, resolvedColors.secondary, options.paletteMode || 'club', options.customColor);
  const palette = options.sectionConfig?.colors?.accent
    ? { ...rawPalette, accent: resolvedColors.accent }
    : rawPalette;
  const [photo, crest, loadedSponsors] = await Promise.all([
    loadImage(member.photoUrl),
    loadImage(club.logo_url || DEFAULT_CREST),
    loadSponsors(options.sponsors, MAX_SPONSORS),
  ]);

  const style = effectiveWelcomeStyle(options.style || 'ucl', !!photo);
  const headline = getWelcomeHeadline(options.headlineId);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');

  const isSq = format === 'square';
  const isSt = format === 'story';
  const pad = 64;

  const graphicSponsors = options.graphicSponsors ?? legacySponsorsToGraphic(options.sponsors);
  const resolvedConfig = mergeGraphicConfig(
    defaultGraphicConfig({
      header: {
        enabled: false, // Each of the 7 artistic welcome styles renders its own editorial top bar unless user enables modular Header override
        showTitle: false,
        showDivider: false,
        surface: 'glass',
      },
      footer: {
        sponsorsHeading: 'CLUB SPONSORS',
        sponsorStyle: 'logo-tile',
        showSponsors: graphicSponsors.length > 0,
        showQr: false,
        surface: 'glass-bar',
      },
    }),
    options.sectionConfig,
  );
  const headerData = {
    clubName: club.name,
    clubShortName: club.short_name || undefined,
    clubLogoUrl: club.logo_url,
    title: member.displayName,
    tag: getWelcomeHeadline(options.headlineId).short,
    sponsors: graphicSponsors,
  };
  const footerData = {
    sponsors: graphicSponsors,
    clubLink: options.clubLink || `itsfootball.club/${club.slug}`,
    clubName: club.name,
  };
  const modularLayout = computeGraphicLayout({ format, config: resolvedConfig, header: headerData, footer: footerData });
  const [modularFonts, modularLoadedSponsors] = await Promise.all([
    loadGraphicFonts(),
    loadGraphicSponsors([...modularLayout.mainSponsors, ...modularLayout.footerSponsors], 16, {
      removeLogoBg: resolvedConfig.footer.removeLogoBg,
      logoBgTolerance: resolvedConfig.footer.logoBgTolerance,
      logoBgRemoveInterior: resolvedConfig.footer.logoBgRemoveInterior,
    }),
  ]);

  const spLabelH = 44;
  const spMaxTileW = isSt ? 260 : 230;
  // Suppress legacy sponsor block since modular Bottom Section renders full 5-tier sponsors + vector branding
  const spBlock = null;
  const designFooterY = h - 48;
  const useModularBodyClip = resolvedConfig.header.enabled || modularLayout.footerMetrics.enabled;
  const footerHReserve = useModularBodyClip ? 48 : (modularLayout.footerMetrics.enabled ? modularLayout.footerMetrics.totalH + 10 : 48);
  const footerY = useModularBodyClip ? designFooterY : h - footerHReserve;

  const clubShort = (club.short_name || club.name.split(/\s+/).map(s => s[0]).join('') || 'FC').slice(0, 4).toUpperCase();
  const numStr = member.jerseyNumber != null ? String(member.jerseyNumber) : '';
  const { first, rest } = splitDisplayName(member.displayName);
  const fullUpper = member.displayName.toUpperCase();
  const showSeason = options.showSeason !== false && !!member.seasonLabel;
  const topMeta = showSeason ? `${member.seasonLabel!.toUpperCase()} SEASON` : 'NEW MEMBER';
  const shortMeta = showSeason ? member.seasonLabel!.toUpperCase() : 'OFFICIAL';

  const roleBits = [
    member.roleLabel ? member.roleLabel.toUpperCase() : '',
    (member.teamName || member.unitLabel || '').toUpperCase(),
  ].filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i);
  const roleLine = roleBits.join('  //  ') || club.name.toUpperCase();
  const badgeCorner = numStr ? `NO. ${numStr}` : (member.roleLabel || 'MEMBER').toUpperCase();
  const photoOpts = { zoom: options.zoom, focusX: options.focusX, focusY: options.focusY, cutout: options.cutout };

  // When modular Top Header OR Bottom Footer is enabled on editorial styles 01-07,
  // clip & uniformly scale the natural [srcTop..designFooterY] canvas into [dstTop..dstBot] so styles 01-07
  // NEVER collide with their own top bars, NEVER double headers, and NEVER bleed under the Bottom Sponsors section.
  if (useModularBodyClip) {
    ctx.fillStyle = style === 'heritage' ? '#FAF7F0' : style === 'swiss' ? '#0C0E14' : palette.deep;
    ctx.fillRect(0, 0, w, h);
    const dstTop = resolvedConfig.header.enabled ? modularLayout.contentRect.y : 0;
    const dstBot = modularLayout.footerMetrics.enabled
      ? modularLayout.contentRect.y + modularLayout.contentRect.h
      : h;
    const dstH = Math.max(180, dstBot - dstTop);
    const srcTop = resolvedConfig.header.enabled
      ? style === 'heritage' || style === 'seal'
        ? 172
        : style === 'swiss'
          ? 156
          : style === 'ucl'
            ? 148
            : style === 'monograph'
              ? 128
              : 0
      : 0;
    const srcH = Math.max(240, designFooterY - srcTop);
    const fitK = Math.min(1, dstH / srcH);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, dstTop, w, dstH);
    ctx.clip();
    ctx.translate(w / 2, dstTop + Math.max(0, (dstH - srcH * fitK) / 2));
    ctx.scale(fitK, fitK);
    ctx.translate(-w / 2, -srcTop);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 01 // SIGNING NIGHT
  // ───────────────────────────────────────────────────────────────────────────
  if (style === 'ucl') {
    ctx.fillStyle = '#05070B';
    ctx.fillRect(0, 0, w, h);

    const g1 = ctx.createRadialGradient(w * 0.88, h * 0.14, 20, w * 0.88, h * 0.14, w * 0.72);
    g1.addColorStop(0, rgba(palette.primary, 0.65));
    g1.addColorStop(1, 'rgba(5,7,11,0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);

    const g2 = ctx.createRadialGradient(w * 0.12, h * 0.82, 20, w * 0.12, h * 0.82, w * 0.55);
    g2.addColorStop(0, rgba(palette.accent, 0.24));
    g2.addColorStop(1, 'rgba(5,7,11,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);

    const ghostText = numStr || (club.founded_year ? String(club.founded_year) : clubShort);
    ctx.save();
    ctx.font = `900 ${isSt ? 500 : 420}px ${DISPLAY_FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(ghostText, -16, 130);
    ctx.restore();

    if (photo) {
      drawPhotoBox(ctx, photo, 0, isSt ? 150 : 60, w, Math.max(460, footerY - (isSt ? 150 : 60) + 40), {
        ...photoOpts,
        fadeBottom: !options.cutout,
      });
    }

    const scrim = ctx.createLinearGradient(0, footerY - 460, 0, h);
    scrim.addColorStop(0, 'rgba(5,7,11,0)');
    scrim.addColorStop(0.55, 'rgba(5,7,11,0.9)');
    scrim.addColorStop(1, '#05070B');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, footerY - 460, w, h - (footerY - 460));

    drawCrestMedallion(ctx, crest, pad + 36, 90, 36, palette, false);
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 30px ${SANS_FONT}`;
    ctx.fillText(club.name.toUpperCase(), pad + 90, 62, w - 400);
    ctx.fillStyle = 'rgba(255,255,255,0.58)';
    ctx.font = `700 20px ${MONO_FONT}`;
    ctx.fillText((member.teamName || member.unitLabel || 'CLUB FAMILY').toUpperCase(), pad + 90, 98, w - 400);

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.font = `700 22px ${MONO_FONT}`;
    ctx.fillText(topMeta, w - pad, 64);
    ctx.fillStyle = palette.accent;
    ctx.fillText(badgeCorner, w - pad, 96, 260);

    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pad, 146);
    ctx.lineTo(w - pad, 146);
    ctx.stroke();

    const baseY = footerY - 148;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const topPx = fitFontSize(ctx, headline.top, w - pad * 2, isSq ? 112 : 134, 70, p => `900 ${p}px ${DISPLAY_FONT}`);
    const botPx = fitFontSize(ctx, headline.bottom, w - pad * 2, isSq ? 120 : 148, 74, p => `900 ${p}px ${DISPLAY_FONT}`);

    ctx.font = `900 ${topPx}px ${DISPLAY_FONT}`;
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.strokeText(headline.top, pad, baseY - botPx * 0.84);

    ctx.font = `900 ${botPx}px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(headline.bottom, pad, baseY);

    const namePx = fitFontSize(ctx, fullUpper, w - pad * 2 - 140, 54, 30, p => `900 ${p}px ${SANS_FONT}`);
    ctx.font = `900 ${namePx}px ${SANS_FONT}`;
    ctx.fillStyle = palette.accent;
    ctx.fillText(fullUpper, pad, baseY + 62);

    ctx.font = `700 22px ${MONO_FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.64)';
    ctx.fillText(roleLine, pad, baseY + 100, w - pad * 2 - 140);

    ctx.fillStyle = palette.primary;
    ctx.fillRect(w - pad - 110, baseY + 68, 110, 12);

    drawTieredSponsorFooter(ctx, w, footerY, pad, spBlock, spLabelH, spMaxTileW, club.name, false);
    drawFilmGrain(ctx, w, h, 0.045);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 02 // HERITAGE CREST
  // ───────────────────────────────────────────────────────────────────────────
  else if (style === 'heritage') {
    const bg = ctx.createLinearGradient(0, 0, w * 0.4, h);
    bg.addColorStop(0, '#0D0D11');
    bg.addColorStop(1, palette.deep);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = rgba(palette.accent, 0.42);
    ctx.lineWidth = 3;
    ctx.strokeRect(36, 36, w - 72, h - 72);
    ctx.strokeStyle = rgba(palette.accent, 0.18);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(52, 52, w - 104, h - 104);

    drawCrestMedallion(ctx, crest, w / 2, 110, 40, palette, false);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `700 21px ${MONO_FONT}`;
    ctx.fillStyle = palette.accent;
    ctx.fillText(`${topMeta}  •  ${club.name.toUpperCase()}`, w / 2, 166, w - 160);

    const py = isSt ? 245 : isSq ? 210 : 218;
    const textBlockH = isSq ? 172 : 196;
    const availPhotoH = Math.max(280, footerY - py - textBlockH - 28);
    const ph = Math.min(isSq ? 420 : isSt ? 800 : 560, availPhotoH);
    const pw = Math.min(isSq ? 450 : isSt ? 640 : 560, Math.round(ph * 0.96));
    const px = (w - pw) / 2;

    ctx.strokeStyle = rgba(palette.accent, 0.35);
    ctx.lineWidth = 2;
    ctx.strokeRect(px - 14, py - 14, pw + 28, ph + 28);
    ctx.fillStyle = '#07090D';
    ctx.fillRect(px, py, pw, ph);
    if (photo) drawPhotoBox(ctx, photo, px, py, pw, ph, photoOpts);

    ctx.font = `800 22px ${MONO_FONT}`;
    const pillText = numStr ? `NO. ${numStr}${member.position ? `  •  ${member.position.toUpperCase()}` : ''}` : (member.roleLabel || 'MEMBER').toUpperCase();
    const tagW = Math.min(pw - 24, Math.max(190, ctx.measureText(pillText).width + 52));
    const tagH = 44;
    ctx.fillStyle = palette.accent;
    ctx.fillRect(w / 2 - tagW / 2, py + ph - tagH / 2, tagW, tagH);
    ctx.fillStyle = '#0A0A0C';
    ctx.textBaseline = 'middle';
    ctx.fillText(pillText, w / 2, py + ph + 1, tagW - 20);

    const textTop = py + ph + (isSq ? 34 : 42);
    ctx.textBaseline = 'top';
    ctx.font = `italic ${isSq ? 42 : 48}px ${SERIF_FONT}`;
    ctx.fillStyle = palette.accent;
    ctx.fillText(headline.serif, w / 2, textTop);

    const nameSize = fitFontSize(ctx, fullUpper, w - 180, isSq ? 52 : 58, 32, s => `300 ${s}px ${SANS_FONT}`);
    ctx.font = `300 ${nameSize}px ${SANS_FONT}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(fullUpper, w / 2, textTop + (isSq ? 52 : 60));

    ctx.font = `700 20px ${MONO_FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.54)';
    ctx.fillText(roleLine, w / 2, textTop + (isSq ? 114 : 128), w - 180);

    drawTieredSponsorFooter(ctx, w, footerY, 82, spBlock, spLabelH, spMaxTileW - 10, club.name, false);
    drawFilmGrain(ctx, w, h, 0.045);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 03 // SWISS SIGNING
  // ───────────────────────────────────────────────────────────────────────────
  else if (style === 'swiss') {
    const lightInk = palette.inkOnPrimary === '#0A0A0C';
    const ink = palette.inkOnPrimary;
    const rule = lightInk ? 'rgba(10,10,14,0.28)' : 'rgba(255,255,255,0.32)';

    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, w, h);

    const headerH = isSq ? 150 : 178;
    const swissTextH = isSq ? 158 : 178;
    const footerH = swissTextH + footerHReserve;
    const bodyY = headerH;
    const bodyH = Math.max(320, h - headerH - footerH);
    const railW = 148;

    ctx.strokeStyle = rule;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, headerH); ctx.lineTo(w, headerH);
    ctx.moveTo(310, 0); ctx.lineTo(310, headerH);
    ctx.moveTo(w - 230, 0); ctx.lineTo(w - 230, headerH);
    ctx.moveTo(w - railW, bodyY); ctx.lineTo(w - railW, bodyY + bodyH);
    ctx.moveTo(0, bodyY + bodyH); ctx.lineTo(w, bodyY + bodyH);
    ctx.stroke();

    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${numStr ? 112 : 82}px ${DISPLAY_FONT}`;
    ctx.fillText(numStr || clubShort, 155, headerH / 2 + 6);

    ctx.textAlign = 'left';
    ctx.font = `700 22px ${MONO_FONT}`;
    ctx.fillText(`TERM: ${shortMeta}`, 346, headerH * 0.30, w - 600);
    ctx.fillText(`ROLE: ${(member.roleLabel || 'MEMBER').toUpperCase()}`, 346, headerH * 0.53, w - 600);
    ctx.fillText(`UNIT: ${(member.teamName || member.unitLabel || 'CLUB').toUpperCase()}`, 346, headerH * 0.76, w - 600);

    drawCrestMedallion(ctx, crest, w - 115, headerH / 2, 44, palette, lightInk);

    ctx.fillStyle = '#07090D';
    ctx.fillRect(0, bodyY, w - railW, bodyH);
    if (photo) drawPhotoBox(ctx, photo, 0, bodyY, w - railW, bodyH, photoOpts);

    ctx.font = `700 20px ${MONO_FONT}`;
    const tagW = Math.min(w - railW - 64, ctx.measureText(headline.short).width + 44);
    ctx.fillStyle = 'rgba(7,9,13,0.88)';
    ctx.fillRect(32, bodyY + 32, tagW, 48);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(headline.short, 54, bodyY + 56);

    ctx.save();
    ctx.translate(w - railW / 2, bodyY + bodyH / 2);
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.82;
    ctx.font = `700 24px ${MONO_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${club.name.toUpperCase()}  //  ${shortMeta}`, 0, 0, bodyH - 60);
    ctx.restore();

    const fy = bodyY + bodyH;
    ctx.fillStyle = ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const hbSize = fitFontSize(ctx, headline.short, w - 96, isSq ? 92 : 104, 58, s => `900 ${s}px ${DISPLAY_FONT}`);
    ctx.font = `900 ${hbSize}px ${DISPLAY_FONT}`;
    ctx.fillText(headline.short, 48, fy + 18);

    const nmSize = fitFontSize(ctx, fullUpper, w - 280, 42, 26, s => `900 ${s}px ${SANS_FONT}`);
    ctx.font = `900 ${nmSize}px ${SANS_FONT}`;
    ctx.fillText(fullUpper, 48, fy + 18 + hbSize + 4);

    ctx.textAlign = 'right';
    ctx.font = `700 22px ${MONO_FONT}`;
    ctx.fillText(badgeCorner, w - 48, fy + 18 + hbSize + 14, 220);

    drawTieredSponsorFooter(ctx, w, footerY, 48, spBlock, spLabelH, spMaxTileW, club.name, lightInk);
    drawFilmGrain(ctx, w, h, 0.035);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 04 // KINETIC ARRIVAL
  // ───────────────────────────────────────────────────────────────────────────
  else if (style === 'kinetic') {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, palette.deep);
    bg.addColorStop(0.62, '#06080E');
    bg.addColorStop(1, rgba(palette.primary, 0.45));
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.font = `900 168px ${DISPLAY_FONT}`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    const rows = Math.ceil(h / 145) + 1;
    for (let i = 0; i < rows; i++) {
      const y = i * 145 - 20;
      const x = i % 2 === 0 ? -40 : 40;
      const line = 'WELCOME • WELCOME • WELCOME';
      if (i % 2 === 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.2)';
        ctx.lineWidth = 3;
        ctx.strokeText(line, x, y);
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillText(line, x, y);
      }
    }
    ctx.restore();
    drawHalftone(ctx, w, h, 'rgba(255,255,255,0.08)', 26, 2.2);

    ctx.fillStyle = palette.accent;
    ctx.fillRect(pad, 62, 310, 50);
    ctx.fillStyle = '#0A0A0C';
    ctx.font = `800 22px ${MONO_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(topMeta, pad + 155, 87, 290);
    drawCrestMedallion(ctx, crest, w - pad - 38, 88, 38, palette, false);

    const py = isSq ? 156 : isSt ? 240 : 184;
    const maxPh = Math.max(360, footerY - py - 135);
    const ph = Math.min(isSq ? 500 : isSt ? 880 : 660, maxPh);
    const pw = Math.min(isSq ? 520 : isSt ? 690 : 640, Math.round(ph * 0.96));
    const px = (w - pw) / 2;

    const gl = ctx.createRadialGradient(w / 2, py + ph / 2, 40, w / 2, py + ph / 2, pw * 0.72);
    gl.addColorStop(0, rgba(palette.primary, 0.58));
    gl.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gl;
    ctx.fillRect(0, py - 120, w, ph + 240);

    ctx.fillStyle = '#07090D';
    ctx.fillRect(px, py, pw, ph);
    if (photo) drawPhotoBox(ctx, photo, px, py, pw, ph, photoOpts);
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 6;
    ctx.strokeRect(px, py, pw, ph);

    ctx.save();
    ctx.translate(w / 2, py + ph - 62);
    ctx.rotate(-0.045);
    const slashW = pw + 70;
    ctx.fillStyle = palette.primary;
    ctx.fillRect(-slashW / 2, -46, slashW, 92);
    ctx.fillStyle = palette.inkOnPrimary;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const snPx = fitFontSize(ctx, fullUpper, slashW - 240, 54, 28, s => `900 ${s}px ${DISPLAY_FONT}`);
    ctx.font = `900 ${snPx}px ${DISPLAY_FONT}`;
    ctx.fillText(fullUpper, -slashW / 2 + 36, 2);
    ctx.textAlign = 'right';
    ctx.font = numStr ? `900 48px ${DISPLAY_FONT}` : `800 24px ${MONO_FONT}`;
    ctx.fillText(numStr ? `#${numStr}` : (member.roleLabel || '').toUpperCase(), slashW / 2 - 36, 2, 180);
    ctx.restore();

    const botScrim = ctx.createLinearGradient(0, footerY - 120, 0, h);
    botScrim.addColorStop(0, 'rgba(6,8,14,0)');
    botScrim.addColorStop(0.35, 'rgba(6,8,14,0.84)');
    botScrim.addColorStop(1, 'rgba(6,8,14,0.96)');
    ctx.fillStyle = botScrim;
    ctx.fillRect(0, footerY - 120, w, h - (footerY - 120));

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const khPx = fitFontSize(ctx, headline.short, w - pad * 2 - 280, 74, 46, s => `900 ${s}px ${DISPLAY_FONT}`);
    ctx.font = `900 ${khPx}px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(headline.short, pad, footerY - 28);

    ctx.textAlign = 'right';
    ctx.font = `700 20px ${MONO_FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.fillText((member.teamName || member.unitLabel || club.name).toUpperCase(), w - pad, footerY - 34, 250);

    drawTieredSponsorFooter(ctx, w, footerY, pad, spBlock, spLabelH, spMaxTileW, club.name, false);
    drawFilmGrain(ctx, w, h, 0.045);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 05 // DUOTONE MONOGRAPH
  // ───────────────────────────────────────────────────────────────────────────
  else if (style === 'monograph') {
    ctx.fillStyle = '#0A0A0C';
    ctx.fillRect(0, 0, w, h);

    const railW = 128;
    if (photo) {
      drawPhotoBox(ctx, photo, 0, 0, w - railW, h, { ...photoOpts, grayscale: true });
    }

    const vig = ctx.createLinearGradient(0, 0, 0, h);
    vig.addColorStop(0, 'rgba(8,8,10,0.52)');
    vig.addColorStop(0.4, 'rgba(8,8,10,0.18)');
    vig.addColorStop(0.75, 'rgba(8,8,10,0.94)');
    vig.addColorStop(1, '#08080A');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w - railW, h);

    ctx.fillStyle = palette.primary;
    ctx.fillRect(w - railW, 0, railW, h);
    ctx.fillStyle = palette.inkOnPrimary;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `900 ${numStr ? 68 : 44}px ${DISPLAY_FONT}`;
    ctx.fillText(numStr || clubShort, w - railW / 2, 56);

    ctx.save();
    ctx.translate(w - railW / 2, h / 2 + 20);
    ctx.rotate(Math.PI / 2);
    ctx.font = `800 26px ${MONO_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${headline.short}  //  ${shortMeta}`, 0, 0, h - 280);
    ctx.restore();

    drawCrestMedallion(ctx, crest, pad + 34, 88, 34, palette, false);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 24px ${MONO_FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.fillText(club.name.toUpperCase(), pad + 86, 89, w - railW - pad * 2 - 90);

    const maxNameW = w - railW - pad * 2;
    const nameY = footerY - 128;
    ctx.fillStyle = palette.primary;
    ctx.fillRect(pad, nameY - 210, 96, 8);

    ctx.textBaseline = 'alphabetic';
    ctx.font = `italic 48px ${SERIF_FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.fillText('Welcome,', pad, nameY - 144);

    if (first) {
      const fPx = fitFontSize(ctx, first, maxNameW, 112, 58, s => `900 ${s}px ${DISPLAY_FONT}`);
      ctx.font = `900 ${fPx}px ${DISPLAY_FONT}`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(first, pad, nameY - 36);
    }
    const rPx = fitFontSize(ctx, rest, maxNameW, 116, 58, s => `900 ${s}px ${DISPLAY_FONT}`);
    ctx.font = `900 ${rPx}px ${DISPLAY_FONT}`;
    ctx.fillStyle = palette.accent;
    ctx.fillText(rest, pad, nameY + 62);

    ctx.font = `700 22px ${MONO_FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.62)';
    ctx.fillText(roleLine, pad, footerY - 22, maxNameW);

    drawTieredSponsorFooter(ctx, w - railW, footerY, pad, spBlock, spLabelH, spMaxTileW - 24, club.name, false);
    drawFilmGrain(ctx, w, h, 0.05);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 06 // CLUB MAGAZINE
  // ───────────────────────────────────────────────────────────────────────────
  else if (style === 'magazine') {
    ctx.fillStyle = '#090B10';
    ctx.fillRect(0, 0, w, h);

    const magPhotoY = isSq ? 175 : 210;
    if (photo) drawPhotoBox(ctx, photo, 0, magPhotoY, w, h - magPhotoY, photoOpts);

    const topG = ctx.createLinearGradient(0, magPhotoY - 20, 0, magPhotoY + 120);
    topG.addColorStop(0, '#090B10');
    topG.addColorStop(1, 'rgba(9,11,16,0)');
    ctx.fillStyle = topG;
    ctx.fillRect(0, 0, w, magPhotoY + 120);

    const botG = ctx.createLinearGradient(0, footerY - 360, 0, h);
    botG.addColorStop(0, 'rgba(7,9,14,0)');
    botG.addColorStop(0.45, 'rgba(7,9,14,0.84)');
    botG.addColorStop(1, '#07090E');
    ctx.fillStyle = botG;
    ctx.fillRect(0, footerY - 360, w, h - (footerY - 360));

    ctx.textBaseline = 'top';
    ctx.font = `700 21px ${MONO_FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.textAlign = 'left';
    ctx.fillText(`${club.name.toUpperCase()} OFFICIAL`, pad, 52, w * 0.52);
    ctx.textAlign = 'right';
    ctx.fillText(`${shortMeta}  •  ${(member.roleLabel || 'MEMBER').toUpperCase()}`, w - pad, 52, w * 0.44);

    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pad, 88);
    ctx.lineTo(w - pad, 88);
    ctx.stroke();

    ctx.textAlign = 'center';
    const mastPx = fitFontSize(ctx, headline.masthead, w - pad * 2, isSq ? 165 : 185, 110, s => `900 ${s}px ${DISPLAY_FONT}`);
    ctx.font = `900 ${mastPx}px ${DISPLAY_FONT}`;
    ctx.fillStyle = palette.accent;
    ctx.fillText(headline.masthead, w / 2, 100);

    ctx.font = `800 22px ${MONO_FONT}`;
    const tagW = Math.min(w - pad * 2, ctx.measureText(headline.short).width + 48);
    const lockY = footerY - 196;
    ctx.fillStyle = palette.primary;
    ctx.fillRect(pad, lockY - 46, tagW, 44);
    ctx.fillStyle = palette.inkOnPrimary;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(headline.short, pad + 24, lockY - 24);

    ctx.textBaseline = 'alphabetic';
    const maxW = w - pad * 2 - 140;
    if (first) {
      const fPx = fitFontSize(ctx, first, maxW, 62, 34, s => `300 ${s}px ${SANS_FONT}`);
      ctx.font = `300 ${fPx}px ${SANS_FONT}`;
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillText(first, pad, lockY + 62);
    }
    const lPx = fitFontSize(ctx, rest, maxW, 128, 62, s => `900 ${s}px ${DISPLAY_FONT}`);
    ctx.font = `900 ${lPx}px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(rest, pad, lockY + 164);

    drawCrestMedallion(ctx, crest, w - pad - 44, lockY + 96, 44, palette, false);
    ctx.textAlign = 'right';
    ctx.font = `700 20px ${MONO_FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.74)';
    const rightMeta = numStr
      ? `#${numStr} ${(member.position || '').toUpperCase()}`.trim()
      : (member.teamName || member.unitLabel || '').toUpperCase();
    ctx.fillText(rightMeta, w - pad, lockY + 164, 240);

    drawTieredSponsorFooter(ctx, w, footerY, pad, spBlock, spLabelH, spMaxTileW, club.name, false);
    drawFilmGrain(ctx, w, h, 0.045);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 07 // CLUB SEAL & KIT (No-Photo / Junior-Safe / Any Member Role)
  // ───────────────────────────────────────────────────────────────────────────
  else {
    const bg = ctx.createRadialGradient(w / 2, h * 0.4, 40, w / 2, h * 0.4, h * 0.72);
    bg.addColorStop(0, rgba(palette.primary, 0.42));
    bg.addColorStop(1, '#070A12');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.strokeRect(48, 48, w - 96, h - 96);
    ctx.beginPath();
    ctx.moveTo(48, h / 2);
    ctx.lineTo(w - 48, h / 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 155, 0, Math.PI * 2);
    ctx.stroke();

    drawCrestMedallion(ctx, crest, 110, 110, 34, palette, false);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `800 30px ${SANS_FONT}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(club.name.toUpperCase(), 162, 110, w - 420);

    ctx.textAlign = 'right';
    ctx.font = `700 22px ${MONO_FONT}`;
    ctx.fillStyle = palette.accent;
    ctx.fillText(topMeta, w - 76, 110);

    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.moveTo(76, 166);
    ctx.lineTo(w - 76, 166);
    ctx.stroke();

    const availMidTop = 186;
    const availMidBot = footerY - 182;
    const centerY = (availMidTop + availMidBot) / 2;
    const availMidH = Math.max(260, availMidBot - availMidTop);

    if (member.category === 'player') {
      const jScale = Math.min(isSq ? 1.04 : isSt ? 1.52 : 1.32, availMidH / 410);
      drawArchitecturalJersey(ctx, w / 2, centerY, jScale, numStr || '★', rest || fullUpper, palette);
    } else {
      const sealR = Math.min(isSq ? 145 : isSt ? 205 : 180, availMidH * 0.36);
      drawOfficialClubSeal(ctx, w / 2, centerY - 10, sealR, crest, member.roleLabel, palette);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `700 23px ${MONO_FONT}`;
    ctx.fillStyle = palette.accent;
    ctx.fillText(headline.short, w / 2, footerY - 138);

    const kName = fitFontSize(ctx, fullUpper, w - 160, 102, 50, s => `900 ${s}px ${DISPLAY_FONT}`);
    ctx.font = `900 ${kName}px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(fullUpper, w / 2, footerY - 56);

    ctx.font = `700 21px ${MONO_FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText(roleLine, w / 2, footerY - 22, w - 160);

    drawTieredSponsorFooter(ctx, w, footerY, 76, spBlock, spLabelH, spMaxTileW - 10, club.name, false);
    drawFilmGrain(ctx, w, h, 0.045);
  }

  if (useModularBodyClip) {
    ctx.restore();
  }

  const modularTheme = createGraphicTheme({
    mode: style === 'swiss' && palette.inkOnPrimary === '#0A0A0C' ? 'light' : 'dark',
    primary: palette.primary,
    secondary: club.secondary_color || palette.primary,
    accent: palette.accent,
  });

  if (resolvedConfig.header.enabled) {
    drawHeader(
      ctx,
      headerData,
      modularLayout.mainSponsors,
      resolvedConfig.header,
      modularLayout.headerMetrics,
      modularLayout.W,
      modularLayout.pad,
      modularLayout.scale,
      modularTheme,
      modularFonts,
      crest,
      modularLoadedSponsors,
    );
  }

  drawFooter(
    ctx,
    footerData,
    resolvedConfig.footer,
    modularLayout.footerMetrics,
    modularLayout.W,
    modularLayout.H,
    modularLayout.pad,
    modularLayout.scale,
    modularTheme,
    modularFonts,
    modularLoadedSponsors,
    null,
  );

  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('Could not build welcome graphic.'))), 'image/png');
  });
}
