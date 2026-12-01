import type { FooterSectionConfig } from './config';
import { drawRoundRect, ellipsizeCanvasText } from './theme';
import type { GraphicFonts, GraphicTheme, QrData } from './types';

export interface QrBlockMetrics {
  enabled: boolean;
  /** Total outer width reserved for QR + CTA label */
  totalW: number;
  /** Total outer height of QR card */
  totalH: number;
  /** Inner QR image size */
  qrBox: number;
  /** Quiet zone padding */
  pad: number;
  /** Width reserved for CTA text beside the QR */
  ctaW: number;
}

const QR_BASE_BOX = { sm: 48, md: 58, lg: 70 } as const;

/** Computes deterministic space required by the ultra-compact QR dock inside the Bottom Section (<2% area). */
export function measureQrBlock(
  config: FooterSectionConfig,
  scale: number,
  hasQr: boolean,
): QrBlockMetrics {
  if (!hasQr || !config.showQr) {
    return { enabled: false, totalW: 0, totalH: 0, qrBox: 0, pad: 0, ctaW: 0 };
  }
  const qrBox = Math.round(QR_BASE_BOX[config.qrSize] * scale);
  const pad = Math.round(5 * scale);
  const hasCta = Boolean(config.qrCtaLine1.trim() || config.qrCtaLine2.trim());
  const ctaW = hasCta ? Math.round(98 * scale) : 0;
  const totalH = qrBox + pad * 2;
  const totalW = totalH + (ctaW ? ctaW + Math.round(10 * scale) : 0);
  return { enabled: true, totalW, totalH, qrBox, pad, ctaW };
}

/** Draws the high-contrast quiet-zone QR card and optional 2-line CTA. */
export function drawQrBlock(
  ctx: CanvasRenderingContext2D,
  qrSource: HTMLCanvasElement | HTMLImageElement | null,
  x: number,
  y: number,
  metrics: QrBlockMetrics,
  scale: number,
  theme: GraphicTheme,
  fonts: GraphicFonts,
  config: FooterSectionConfig,
  qrData?: QrData | null,
): void {
  if (!metrics.enabled || !qrSource) return;

  const isRight = config.qrPosition === 'right';
  const cardSize = metrics.qrBox + metrics.pad * 2;
  const cardX = isRight ? x + metrics.totalW - cardSize : x;
  const cardY = y;

  ctx.save();
  // White quiet zone card for fast phone scanning
  drawRoundRect(ctx, cardX, cardY, cardSize, cardSize, Math.round(10 * scale));
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  if (theme.mode === 'light') {
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = Math.max(2, Math.round(2.5 * scale));
    ctx.stroke();
  }

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrSource, cardX + metrics.pad, cardY + metrics.pad, metrics.qrBox, metrics.qrBox);
  ctx.imageSmoothingEnabled = true;

  // CTA text beside the QR card
  const line1 = (config.qrCtaLine1 || qrData?.ctaLine1 || '').trim();
  const line2 = (config.qrCtaLine2 || qrData?.ctaLine2 || '').trim();
  if (metrics.ctaW > 0 && (line1 || line2)) {
    const gap = Math.round(12 * scale);
    const textX = isRight ? cardX - gap : cardX + cardSize + gap;
    ctx.fillStyle = theme.footerMuted;
    ctx.font = `700 ${Math.round(15 * scale)}px ${fonts.body}`;
    ctx.textAlign = isRight ? 'right' : 'left';
    ctx.textBaseline = 'middle';
    if (line1 && line2) {
      ctx.fillText(ellipsizeCanvasText(ctx, line1, metrics.ctaW), textX, cardY + cardSize * 0.37);
      ctx.fillText(ellipsizeCanvasText(ctx, line2, metrics.ctaW), textX, cardY + cardSize * 0.65);
    } else {
      ctx.fillText(ellipsizeCanvasText(ctx, line1 || line2, metrics.ctaW), textX, cardY + cardSize / 2);
    }
  }
  ctx.restore();
}
