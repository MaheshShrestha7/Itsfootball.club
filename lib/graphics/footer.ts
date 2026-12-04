import { brandIconWidth, drawBrandIcon, drawBrandWordmark, wordmarkWidth } from './brand-mark';
import type { FooterSectionConfig } from './config';
import { drawQrBlock, measureQrBlock, type QrBlockMetrics } from './qr';
import { drawTieredSponsors, layoutTieredSponsors, type SponsorLayoutPlan } from './sponsors';
import { ellipsizeCanvasText } from './theme';
import type {
  FooterData,
  GraphicFonts,
  GraphicSponsor,
  GraphicTheme,
  LoadedGraphicSponsor,
} from './types';

export interface FooterMetrics {
  enabled: boolean;
  topPad: number;
  sponsorsH: number;
  bottomStripH: number;
  bottomPad: number;
  totalH: number;
  sponsorPlan: SponsorLayoutPlan;
  qrMetrics: QrBlockMetrics;
}

/**
 * Pure height & sub-block measurement for Section 3 (Bottom Section):
 * - Sponsors Area gets 100% of full content width (QR never steals sponsor width).
 * - QR Code docks cleanly in the bottom-right (or bottom-left) corner alongside the
 *   club link & itsfootball.club vector branding strip.
 */
export function measureFooter(
  footerSponsors: GraphicSponsor[],
  hasQr: boolean,
  config: FooterSectionConfig,
  W: number,
  H: number,
  pad: number,
  scale: number,
  maxTotalH?: number,
  /** Room the content doesn't need: sponsors may grow into it past the cover % */
  growH = 0,
): FooterMetrics {
  if (!config.enabled) {
    return {
      enabled: false,
      topPad: 0,
      sponsorsH: 0,
      bottomStripH: 0,
      bottomPad: 0,
      totalH: 0,
      sponsorPlan: { rows: [], headingH: 0, gapX: 0, gapY: 0, totalH: 0, compression: 1 },
      qrMetrics: { enabled: false, totalW: 0, totalH: 0, qrBox: 0, pad: 0, ctaW: 0 },
    };
  }

  const contentW = W - pad * 2;
  const qrMetrics = measureQrBlock(config, scale, hasQr);

  const isStory = H / W >= 1.65;
  const brandMinH = Math.round((config.brandStyle === 'compact' ? 28 : 34) * scale);
  const bottomStripH = qrMetrics.enabled ? Math.max(qrMetrics.totalH, brandMinH) : brandMinH;
  const bottomPad = Math.round((isStory ? 18 : 12) * scale);
  const hasCandidateSponsors = config.showSponsors && footerSponsors.length > 0;
  const estTopPad = hasCandidateSponsors ? Math.round(14 * scale) : Math.round(10 * scale);
  const estStripGap = hasCandidateSponsors ? Math.round(12 * scale) : 0;
  const chromeH = estTopPad + estStripGap + bottomStripH + bottomPad;

  // Sponsors use 100% of full width, with configurable vertical cover % (10%–55%, default 24%),
  // strictly capped so footer totalH never exceeds maxTotalH negotiated by computeGraphicLayout.
  const coverPct = Math.max(10, Math.min(55, config.sponsorsCoverPct ?? 24));
  const requestedSponsorH = Math.max(40 * scale, Math.round(H * (coverPct / 100)) - estTopPad - estStripGap) + growH;
  const maxSponsorH =
    maxTotalH !== undefined
      ? Math.max(0, Math.min(requestedSponsorH, Math.floor(maxTotalH - chromeH)))
      : requestedSponsorH;

  const sponsorPlan =
    hasCandidateSponsors && maxSponsorH > 40 * scale
      ? layoutTieredSponsors(footerSponsors, {
          availWidth: contentW,
          maxHeight: maxSponsorH,
          scale,
          config,
        })
      : { rows: [], headingH: 0, gapX: 0, gapY: 0, totalH: 0, compression: 1 };

  const sponsorsH = sponsorPlan.rows.length > 0 ? sponsorPlan.totalH : 0;
  const topPad = sponsorsH > 0 ? Math.round(14 * scale) : Math.round(10 * scale);
  const stripGap = sponsorsH > 0 ? Math.round(12 * scale) : 0;

  const totalH = topPad + sponsorsH + stripGap + bottomStripH + bottomPad;

  return {
    enabled: true,
    topPad,
    sponsorsH,
    bottomStripH,
    bottomPad,
    totalH,
    sponsorPlan,
    qrMetrics,
  };
}

/**
 * Renders Section 3 (Bottom Section):
 * 1. Full-width flow-packed tiered sponsors (logo on top, text underneath)
 * 2. Bottom corner strip: itsfootball.club vector branding + club link on one side,
 *    QR code + CTA docked cleanly in the bottom-right (or bottom-left) corner.
 */
export function drawFooter(
  ctx: CanvasRenderingContext2D,
  data: FooterData,
  config: FooterSectionConfig,
  metrics: FooterMetrics,
  W: number,
  H: number,
  pad: number,
  scale: number,
  theme: GraphicTheme,
  fonts: GraphicFonts,
  loadedSponsors: Map<string, LoadedGraphicSponsor>,
  qrSource: HTMLCanvasElement | HTMLImageElement | null,
): void {
  if (!config.enabled || !metrics.enabled) return;

  const fy = H - metrics.totalH;
  const contentW = W - pad * 2;

  ctx.save();

  // Footer surface treatment
  if (config.surface === 'solid-bar') {
    ctx.fillStyle = theme.footerBg;
    ctx.fillRect(0, fy, W, metrics.totalH);
  } else if (config.surface === 'glass-bar') {
    ctx.fillStyle = theme.mode === 'dark' ? 'rgba(7, 11, 18, 0.68)' : 'rgba(248, 250, 252, 0.9)';
    ctx.fillRect(0, fy, W, metrics.totalH);
  }

  // Top accent rule
  if (config.showTopAccent) {
    ctx.fillStyle = theme.accent;
    ctx.fillRect(0, fy, W, Math.max(2, Math.round(3.5 * scale)));
  }

  let curY = fy + metrics.topPad;

  // 1. Full-width Tiered Sponsors Area (never shares horizontal width with QR)
  if (metrics.sponsorsH > 0 && metrics.sponsorPlan.rows.length > 0) {
    drawTieredSponsors(
      ctx,
      metrics.sponsorPlan,
      pad,
      curY,
      contentW,
      scale,
      theme,
      fonts,
      config,
      loadedSponsors,
      true,
    );
    curY += metrics.sponsorsH + Math.round(12 * scale);

    // Subtle hairline separating sponsors area from bottom corner strip
    ctx.fillStyle = theme.divider;
    ctx.fillRect(pad, curY - Math.round(6 * scale), contentW, Math.max(1, Math.round(1 * scale)));
  }

  // 2. Bottom Corner Strip: QR docked in bottom-right (or bottom-left) + itsfootball.club branding
  const stripY = curY;
  const stripMidY = stripY + metrics.bottomStripH / 2;
  const linkText = (config.showClubLink && data.clubLink ? data.clubLink : '').trim();
  const markMode = theme.mode;

  if (metrics.qrMetrics.enabled && qrSource) {
    const qrRight = config.qrPosition === 'right';
    const qrX = qrRight ? W - pad - metrics.qrMetrics.totalW : pad;
    const qrY = stripY + (metrics.bottomStripH - metrics.qrMetrics.totalH) / 2;
    drawQrBlock(ctx, qrSource, qrX, qrY, metrics.qrMetrics, scale, theme, fonts, config, data.qr);

    // Draw itsfootball.club vector mark + club link cleanly on the opposite side of the bottom strip
    const brandAreaX = qrRight ? pad : pad + metrics.qrMetrics.totalW + Math.round(20 * scale);
    const brandAreaW = Math.max(120, contentW - metrics.qrMetrics.totalW - Math.round(24 * scale));
    const alignRight = !qrRight;

    const wmH = Math.min(Math.round(metrics.bottomStripH * 0.56), Math.round((config.brandStyle === 'compact' ? 18 : 22) * scale));
    const wmW = wordmarkWidth(wmH);
    const canStack = metrics.bottomStripH >= Math.round(52 * scale);

    if (linkText && canStack) {
      // Generous strip height: stack vector wordmark cleanly above the club link
      const wmX = alignRight ? brandAreaX + brandAreaW - wmW : brandAreaX;
      drawBrandWordmark(ctx, wmX, stripMidY - wmH - Math.round(2 * scale), wmH, markMode, { alpha: 0.94 });
      ctx.fillStyle = theme.footerMuted;
      ctx.font = `600 ${Math.round(16 * scale)}px ${fonts.body}`;
      ctx.textAlign = alignRight ? 'right' : 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(
        ellipsizeCanvasText(ctx, linkText, brandAreaW),
        alignRight ? brandAreaX + brandAreaW : brandAreaX,
        stripMidY + Math.round(4 * scale),
      );
    } else if (linkText) {
      // Compact <2% strip: render wordmark + club link inline on 1 row so nothing ever clips vertically
      const sepGap = Math.round(10 * scale);
      const linkPx = Math.min(Math.round(metrics.bottomStripH * 0.44), Math.round(16 * scale));
      ctx.fillStyle = theme.footerMuted;
      ctx.font = `600 ${linkPx}px ${fonts.body}`;
      const availLinkW = Math.max(60, brandAreaW - wmW - sepGap);
      const cleanLink = ellipsizeCanvasText(ctx, `·  ${linkText}`, availLinkW);
      if (alignRight) {
        const linkW = ctx.measureText(cleanLink).width;
        const wmX = Math.max(brandAreaX, brandAreaX + brandAreaW - linkW - sepGap - wmW);
        drawBrandWordmark(ctx, wmX, stripMidY - wmH / 2, wmH, markMode, { alpha: 0.94 });
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(cleanLink, brandAreaX + brandAreaW, stripMidY);
      } else {
        drawBrandWordmark(ctx, brandAreaX, stripMidY - wmH / 2, wmH, markMode, { alpha: 0.94 });
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(cleanLink, brandAreaX + wmW + sepGap, stripMidY);
      }
    } else {
      const wmX = alignRight ? brandAreaX + brandAreaW - wmW : brandAreaX;
      drawBrandWordmark(ctx, wmX, stripMidY - wmH / 2, wmH, markMode, { alpha: 0.92 });
    }
  } else {
    // No QR: slim horizontal signature bar
    if (config.brandStyle === 'wordmark') {
      const wmH = Math.round(24 * scale);
      const wmW = wordmarkWidth(wmH);
      if (linkText) {
        ctx.fillStyle = theme.footerMuted;
        ctx.font = `600 ${Math.round(18 * scale)}px ${fonts.body}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(ellipsizeCanvasText(ctx, linkText, Math.max(100, contentW - wmW - 24 * scale)), pad, stripMidY);
        drawBrandWordmark(ctx, W - pad - wmW, stripMidY - wmH / 2, wmH, markMode, { alpha: 0.92 });
      } else {
        drawBrandWordmark(ctx, (W - wmW) / 2, stripMidY - wmH / 2, wmH, markMode, { alpha: 0.92 });
      }
    } else if (config.brandStyle === 'icon-and-link') {
      const icH = Math.round(18 * scale);
      const icW = brandIconWidth(icH);
      const label = linkText || 'itsfootball.club';
      ctx.font = `600 ${Math.round(18 * scale)}px ${fonts.body}`;
      const textW = Math.min(contentW - icW - 14 * scale, ctx.measureText(label).width);
      const startX = (W - (icW + 12 * scale + textW)) / 2;
      drawBrandIcon(ctx, startX, stripMidY - icH / 2, icH, markMode, 0.9);
      ctx.fillStyle = theme.footerMuted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(ellipsizeCanvasText(ctx, label, textW), startX + icW + 12 * scale, stripMidY);
    } else {
      const wmH = Math.round(19 * scale);
      const wmW = wordmarkWidth(wmH);
      drawBrandWordmark(ctx, (W - wmW) / 2, stripMidY - wmH / 2, wmH, markMode, { alpha: 0.8, includeSpeedLines: false });
    }
  }

  ctx.restore();
}
