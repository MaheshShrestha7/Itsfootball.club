import type { HeaderSectionConfig, LogoSizeOption } from './config';
import {
  drawImageContain,
  drawRoundRect,
  ellipsizeCanvasText,
  fitCanvasText,
  setTracking,
  wrapCanvasText,
} from './theme';
import type { GraphicFonts, GraphicSponsor, GraphicTheme, HeaderData, LoadedGraphicSponsor } from './types';

export interface HeaderMetrics {
  enabled: boolean;
  topPad: number;
  mastheadH: number;
  mainSponsorH: number;
  titleBlockH: number;
  metaH: number;
  bottomPad: number;
  totalH: number;
}

const LOGO_PX: Record<LogoSizeOption, number> = { sm: 54, md: 72, lg: 92 };
const MAIN_SPONSOR_H: Record<LogoSizeOption, number> = { sm: 42, md: 54, lg: 68 };

/** Pure height measurement for Section 1 (Top Section: Header). */
export function measureHeader(
  data: HeaderData,
  mainSponsors: GraphicSponsor[],
  config: HeaderSectionConfig,
  W: number,
  H: number,
  scale: number,
): HeaderMetrics {
  if (!config.enabled) {
    return { enabled: false, topPad: 0, mastheadH: 0, mainSponsorH: 0, titleBlockH: 0, metaH: 0, bottomPad: 0, totalH: 0 };
  }

  const isStory = H / W >= 1.65;
  const topPad = Math.round((isStory ? 64 : 44) * scale);
  const logoSz = Math.round(LOGO_PX[config.logoSize] * scale);
  const hasMasthead = config.showLogo || config.showClubName || (config.showTag && Boolean(config.tagOverride || data.tag));
  const mastheadH = hasMasthead ? Math.max(logoSz, Math.round(56 * scale)) : 0;

  const hasMainSponsor = config.showMainSponsor && mainSponsors.length > 0;
  const mainLogoH = Math.round(MAIN_SPONSOR_H[config.mainSponsorScale] * scale);
  const mainSponsorH = hasMainSponsor
    ? mainLogoH + (config.mainSponsorStyle === 'presents' ? Math.round(36 * scale) : Math.round(16 * scale))
    : 0;

  const titleText = (config.titleOverride || data.title || '').trim();
  const subtitleText = (data.subtitle || '').trim();
  const hasTitle = config.showTitle && Boolean(titleText);
  const hasSubtitle = config.showSubtitle && Boolean(subtitleText);

  let titleBlockH = 0;
  if (hasTitle) {
    const approxLines = titleText.length > 18 ? 2 : 1;
    titleBlockH += Math.round((approxLines === 2 ? 142 : 78) * scale);
  }
  if (hasSubtitle) {
    titleBlockH += Math.round(38 * scale);
  }

  const metaH = config.showSubtitle && data.meta?.length ? Math.round(36 * scale) : 0;
  const dividerGap = config.showDivider ? Math.round(24 * scale) : Math.round(14 * scale);

  const sectionGaps =
    (mastheadH && (mainSponsorH || titleBlockH || metaH) ? Math.round(22 * scale) : 0) +
    (mainSponsorH && (titleBlockH || metaH) ? Math.round(14 * scale) : 0);

  const totalH = topPad + mastheadH + mainSponsorH + titleBlockH + metaH + sectionGaps + dividerGap;

  return {
    enabled: true,
    topPad,
    mastheadH,
    mainSponsorH,
    titleBlockH,
    metaH,
    bottomPad: dividerGap,
    totalH,
  };
}

/** Renders Section 1 (Top Section): Club logo & name, stage tag, main sponsor(s), title & subtitle. */
export function drawHeader(
  ctx: CanvasRenderingContext2D,
  data: HeaderData,
  mainSponsors: GraphicSponsor[],
  config: HeaderSectionConfig,
  metrics: HeaderMetrics,
  W: number,
  pad: number,
  scale: number,
  theme: GraphicTheme,
  fonts: GraphicFonts,
  clubImg: HTMLImageElement | null,
  loadedSponsors: Map<string, LoadedGraphicSponsor>,
): void {
  if (!config.enabled || !metrics.enabled) return;

  const contentW = W - pad * 2;
  const centered = config.align === 'center';

  ctx.save();

  // Optional header surface band
  if (config.surface === 'tinted-band') {
    ctx.fillStyle = theme.headerBg;
    ctx.fillRect(0, 0, W, metrics.totalH);
  } else if (config.surface === 'glass') {
    ctx.fillStyle = theme.mode === 'dark' ? 'rgba(7, 11, 18, 0.56)' : 'rgba(255, 255, 255, 0.78)';
    ctx.fillRect(0, 0, W, metrics.totalH);
  }

  let y = metrics.topPad;

  // 1. Club Masthead (Logo + Club Name + Stage Tag Pill)
  if (metrics.mastheadH > 0) {
    const logoSz = Math.round(LOGO_PX[config.logoSize] * scale);
    const clubName = (config.clubNameOverride || data.clubName || '').trim();
    const rawTag = (config.tagOverride || data.tag || '').trim().toUpperCase();
    const showTag = config.showTag && Boolean(rawTag);

    // Cap stage ribbon width at 42% of content width so club name never gets crushed
    let tagW = 0;
    let tagText = rawTag;
    let tagFontPx = Math.round(21 * scale);
    const tagH = Math.round(38 * scale);
    if (showTag) {
      const maxTagInnerW = Math.round(contentW * 0.42 - 36 * scale);
      tagFontPx = fitCanvasText(ctx, rawTag, 900, Math.round(21 * scale), maxTagInnerW, fonts.display, Math.round(13 * scale));
      tagText = ellipsizeCanvasText(ctx, rawTag, maxTagInnerW);
      tagW = Math.round(ctx.measureText(tagText).width + 36 * scale);
    }

    const cy = y + metrics.mastheadH / 2;

    if (centered && !showTag) {
      const gap = config.showLogo && config.showClubName && clubName ? Math.round(18 * scale) : 0;
      ctx.font = `800 ${Math.round(30 * scale)}px ${fonts.heading}`;
      const nameW = config.showClubName && clubName ? Math.min(contentW - logoSz - gap, ctx.measureText(clubName).width) : 0;
      const totalRowW = (config.showLogo ? logoSz : 0) + gap + nameW;
      let rx = (W - totalRowW) / 2;

      if (config.showLogo) {
        drawClubLogo(ctx, clubImg, rx + logoSz / 2, cy, logoSz, config.logoFrame, theme);
        rx += logoSz + gap;
      }
      if (config.showClubName && clubName) {
        ctx.fillStyle = theme.ink;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        fitCanvasText(ctx, clubName, 800, Math.round(30 * scale), nameW + 10, fonts.heading, Math.round(13 * scale));
        ctx.fillText(ellipsizeCanvasText(ctx, clubName, nameW + 10), rx, cy);
      }
    } else {
      let lx = pad;
      if (config.showLogo) {
        drawClubLogo(ctx, clubImg, lx + logoSz / 2, cy, logoSz, config.logoFrame, theme);
        lx += logoSz + Math.round(18 * scale);
      }
      if (config.showClubName && clubName) {
        const maxNameW = Math.max(80, W - pad - lx - (showTag ? tagW + 20 * scale : 0));
        ctx.fillStyle = theme.ink;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        fitCanvasText(ctx, clubName, 800, Math.round(30 * scale), maxNameW, fonts.heading, Math.round(13 * scale));
        ctx.fillText(ellipsizeCanvasText(ctx, clubName, maxNameW), lx, cy);
      }
      if (showTag) {
        drawStageRibbon(ctx, W - pad - tagW, cy - tagH / 2, tagW, tagH, tagText, scale, theme, fonts, tagFontPx);
      }
    }

    y += metrics.mastheadH + (metrics.mainSponsorH || metrics.titleBlockH || metrics.metaH ? Math.round(22 * scale) : 0);
  }

  // 2. Main Sponsor(s) Lockup
  if (metrics.mainSponsorH > 0 && mainSponsors.length > 0) {
    const logoH = Math.round(MAIN_SPONSOR_H[config.mainSponsorScale] * scale);
    drawMainSponsorLockup(ctx, mainSponsors, loadedSponsors, pad, y, contentW, logoH, scale, centered, config, theme, fonts);
    y += metrics.mainSponsorH + (metrics.titleBlockH || metrics.metaH ? Math.round(14 * scale) : 0);
  }

  // 3. Graphic Title & Subtitle
  const titleText = (config.titleOverride || data.title || '').trim();
  if (config.showTitle && titleText) {
    const wrapped = wrapCanvasText(
      ctx,
      titleText,
      contentW,
      900,
      Math.round(64 * scale),
      Math.round(34 * scale),
      fonts.heading,
      2,
    );
    ctx.fillStyle = theme.ink;
    ctx.font = `900 ${wrapped.fontSize}px ${fonts.heading}`;
    ctx.textAlign = centered ? 'center' : 'left';
    ctx.textBaseline = 'top';
    const tx = centered ? W / 2 : pad;
    wrapped.lines.forEach((line, idx) => {
      ctx.fillText(line, tx, y + idx * wrapped.lineHeight);
    });
    y += wrapped.lines.length * wrapped.lineHeight + Math.round(8 * scale);
  }

  const subtitleText = (data.subtitle || '').trim();
  if (config.showSubtitle && subtitleText) {
    ctx.fillStyle = theme.muted;
    ctx.textAlign = centered ? 'center' : 'left';
    ctx.textBaseline = 'top';
    fitCanvasText(ctx, subtitleText, 600, Math.round(26 * scale), contentW, fonts.body, Math.round(12 * scale));
    ctx.fillText(ellipsizeCanvasText(ctx, subtitleText, contentW), centered ? W / 2 : pad, y);
    y += Math.round(34 * scale);
  }

  // 4. Meta Row (Date · Time · Venue)
  if (config.showSubtitle && data.meta?.length) {
    const metaStr = data.meta.map(m => m.text).filter(Boolean).join('   ·   ');
    if (metaStr) {
      ctx.fillStyle = theme.muted;
      ctx.textAlign = centered ? 'center' : 'left';
      ctx.textBaseline = 'top';
      fitCanvasText(ctx, metaStr, 600, Math.round(22 * scale), contentW, fonts.body, Math.round(12 * scale));
      ctx.fillText(ellipsizeCanvasText(ctx, metaStr, contentW), centered ? W / 2 : pad, y);
    }
  }

  // 5. Editorial Hairline Divider
  if (config.showDivider) {
    ctx.fillStyle = theme.divider;
    ctx.fillRect(pad, metrics.totalH - Math.round(2 * scale), contentW, Math.max(1, Math.round(1.5 * scale)));
  }

  ctx.restore();
}

function drawClubLogo(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  cx: number,
  cy: number,
  size: number,
  frame: HeaderSectionConfig['logoFrame'],
  theme: GraphicTheme,
): void {
  const r = size / 2;
  ctx.save();
  if (frame === 'orb') {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = theme.mode === 'dark' ? 'rgba(255,255,255,0.94)' : '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = theme.mode === 'dark' ? 'rgba(255,255,255,0.35)' : theme.tileBorder;
    ctx.lineWidth = Math.max(2, size * 0.04);
    ctx.stroke();
    drawImageContain(ctx, img, cx, cy, size * 0.72);
  } else if (frame === 'tile') {
    drawRoundRect(ctx, cx - r, cy - r, size, size, size * 0.22);
    ctx.fillStyle = theme.mode === 'dark' ? 'rgba(11, 21, 48, 0.85)' : '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = theme.mode === 'dark' ? 'rgba(255,255,255,0.75)' : theme.tileBorder;
    ctx.lineWidth = Math.max(2, size * 0.04);
    ctx.stroke();
    drawImageContain(ctx, img, cx, cy, size * 0.74);
  } else {
    drawImageContain(ctx, img, cx, cy, size * 0.94);
  }
  ctx.restore();
}

function drawStageRibbon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  scale: number,
  theme: GraphicTheme,
  fonts: GraphicFonts,
  fontPx?: number,
): void {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.transform(1, 0, -0.16, 1, 0, 0);
  ctx.fillStyle = theme.tagBg;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.transform(1, 0, 0.16, 1, 0, 0);
  ctx.fillStyle = theme.tagInk;
  ctx.font = `900 ${fontPx ?? Math.round(21 * scale)}px ${fonts.display}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 1);
  ctx.restore();
}

function drawMainSponsorLockup(
  ctx: CanvasRenderingContext2D,
  sponsors: GraphicSponsor[],
  loaded: Map<string, LoadedGraphicSponsor>,
  x: number,
  y: number,
  availW: number,
  logoH: number,
  scale: number,
  centered: boolean,
  config: HeaderSectionConfig,
  theme: GraphicTheme,
  fonts: GraphicFonts,
): void {
  const isPresents = config.mainSponsorStyle === 'presents';
  const showName = config.mainSponsorStyle !== 'logo-only';
  const gap = Math.round(14 * scale);

  // Build item widths using full available width per sponsor so long sponsor names never truncate
  const perSponsorMaxW = Math.max(160, (availW - Math.max(0, sponsors.length - 1) * gap) / Math.max(1, sponsors.length));
  const items = sponsors.map(s => {
    const img = loaded.get(s.id)?.img ?? null;
    const iw = img ? ('naturalWidth' in img ? img.naturalWidth : img.width) : 0;
    const ih = img ? ('naturalHeight' in img ? img.naturalHeight : img.height) : 0;
    const tileW = img && ih > 0
      ? Math.round(Math.max(logoH * 1.1, Math.min(logoH * 2.1, (iw / ih) * logoH + 14 * scale)))
      : Math.round(logoH * 2.4);
    ctx.font = `700 ${Math.round(24 * scale)}px ${fonts.body}`;
    const maxNameCap = Math.max(100, Math.round(perSponsorMaxW - tileW - 14 * scale));
    const nameW = showName && img ? Math.min(maxNameCap, Math.ceil(ctx.measureText(s.name).width + 12 * scale)) : 0;
    return { sponsor: s, img, tileW, nameW, totalW: tileW + (nameW ? 12 * scale + nameW : 0) };
  });

  const groupW = items.reduce((sum, it) => sum + it.totalW, 0) + Math.max(0, items.length - 1) * gap;
  let cx = centered ? x + Math.max(0, (availW - groupW) / 2) : x;

  for (const it of items) {
    // Logo tile
    drawRoundRect(ctx, cx, y, it.tileW, logoH, Math.round(8 * scale));
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    if (theme.mode === 'light') {
      ctx.strokeStyle = theme.tileBorder;
      ctx.lineWidth = Math.max(1, 1.5 * scale);
      ctx.stroke();
    }

    const pad = Math.round(logoH * 0.14);
    if (it.img) {
      drawImageContain(ctx, it.img, cx + it.tileW / 2, y + logoH / 2, it.tileW - pad * 2, logoH - pad * 2);
    } else {
      const wrapped = wrapCanvasText(
        ctx,
        it.sponsor.name.toUpperCase(),
        it.tileW - pad * 2,
        800,
        Math.round(logoH * 0.34),
        Math.max(10, Math.round(10 * scale)),
        fonts.heading,
        2,
      );
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 ${wrapped.fontSize}px ${fonts.heading}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const totalH = wrapped.lines.length * wrapped.lineHeight;
      const startY = y + logoH / 2 - totalH / 2 + wrapped.lineHeight / 2;
      wrapped.lines.forEach((line, li) => {
        ctx.fillText(line, cx + it.tileW / 2, startY + li * wrapped.lineHeight);
      });
    }

    if (showName && it.img && it.nameW > 0) {
      const wrapped = wrapCanvasText(
        ctx,
        it.sponsor.name,
        it.nameW,
        700,
        Math.round(24 * scale),
        Math.round(13 * scale),
        fonts.body,
        2,
      );
      ctx.fillStyle = theme.ink;
      ctx.font = `700 ${wrapped.fontSize}px ${fonts.body}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const totalH = wrapped.lines.length * wrapped.lineHeight;
      const startY = y + logoH / 2 - totalH / 2 + wrapped.lineHeight / 2;
      wrapped.lines.forEach((line, li) => {
        ctx.fillText(line, cx + it.tileW + 12 * scale, startY + li * wrapped.lineHeight);
      });
    }

    cx += it.totalW + gap;
  }

  if (isPresents) {
    ctx.fillStyle = theme.accent;
    ctx.font = `800 ${Math.round(16 * scale)}px ${fonts.body}`;
    ctx.textAlign = centered ? 'center' : 'left';
    ctx.textBaseline = 'top';
    setTracking(ctx, 4 * scale);
    ctx.fillText(sponsors.length > 1 ? 'PRESENT' : 'PRESENTS', centered ? x + availW / 2 : x, y + logoH + Math.round(8 * scale));
    setTracking(ctx, 0);
  }
}
