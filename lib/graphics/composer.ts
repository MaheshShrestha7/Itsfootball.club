import { corsCopy } from '@/lib/image-color';
import { defaultGraphicConfig, mergeGraphicConfig, resolveGraphicColors, type DeepPartial, type GraphicSectionConfig } from './config';
import { drawFooter, measureFooter, type FooterMetrics } from './footer';
import { drawHeader, measureHeader, type HeaderMetrics } from './header';
import { loadGraphicSponsors, resolveMainAndFooterSponsors } from './sponsors';
import { createGraphicTheme, loadGraphicFonts } from './theme';
import {
  GRAPHIC_SIZES,
  type ContentRect,
  type FooterData,
  type GraphicFonts,
  type GraphicFormat,
  type GraphicSponsor,
  type GraphicTheme,
  type HeaderData,
} from './types';

export interface ComputedGraphicLayout {
  W: number;
  H: number;
  scale: number;
  pad: number;
  headerMetrics: HeaderMetrics;
  footerMetrics: FooterMetrics;
  contentRect: ContentRect;
  mainSponsors: GraphicSponsor[];
  footerSponsors: GraphicSponsor[];
}

const CONTENT_PAD_MULT = { compact: 0.65, balanced: 1.0, spacious: 1.35 } as const;

/**
 * Pure layout solver (Node-testable): measures Top Section and Bottom Section first,
 * then hands the Content Section a guaranteed non-overlapping ContentRect.
 */
export function computeGraphicLayout(opts: {
  format: GraphicFormat | { w: number; h: number };
  config: GraphicSectionConfig;
  header: HeaderData;
  footer: FooterData;
  /** Height the content really needs; spare room below it goes to the sponsors */
  contentH?: number;
}): ComputedGraphicLayout {
  const dims = typeof opts.format === 'string' ? GRAPHIC_SIZES[opts.format] : opts.format;
  const W = dims.w;
  const H = dims.h;
  const scale = W / 1080;
  const pad = Math.round(56 * scale);

  // Merge candidate sponsors from header/footer (deduplicated by id)
  const seen = new Set<string>();
  const allSponsors: GraphicSponsor[] = [];
  for (const s of [...(opts.header.sponsors || []), ...(opts.footer.sponsors || [])]) {
    if (!seen.has(s.id)) {
      seen.add(s.id);
      allSponsors.push(s);
    }
  }

  const { main: mainSponsors, footer: footerSponsors } = resolveMainAndFooterSponsors(allSponsors, opts.config);
  const hasQr = Boolean(opts.footer.qr?.canvas || opts.footer.qr?.dataUrl);

  const isSquare = Math.abs(W - H) < 40;
  const isStory = H / W >= 1.65;
  const densityPad = Math.round(24 * scale * CONTENT_PAD_MULT[opts.config.content.density]);
  const minContentH = Math.round((isSquare ? 300 : isStory ? 480 : 360) * scale);

  let headerMetrics = measureHeader(opts.header, mainSponsors, opts.config.header, W, H, scale);
  let footerMetrics = measureFooter(footerSponsors, hasQr, opts.config.footer, W, H, pad, scale);

  const topGap = headerMetrics.enabled ? densityPad : pad;
  const bottomGap = footerMetrics.enabled ? densityPad : pad;
  const maxCombinedHF = Math.max(0, H - topGap - bottomGap - minContentH);

  // Negotiate vertical budget whenever header + footer + minContent exceeds canvas height
  if (headerMetrics.totalH + footerMetrics.totalH > maxCombinedHF) {
    if (headerMetrics.enabled && footerMetrics.enabled) {
      // Allow header up to 42% of available H-F budget (or its natural height if smaller) so footer stays generous
      const maxHeaderBudget = Math.max(
        Math.round(140 * scale),
        Math.min(headerMetrics.totalH, Math.round(maxCombinedHF * (isSquare ? 0.50 : 0.46))),
      );
      if (headerMetrics.totalH > maxHeaderBudget) {
        headerMetrics = measureHeader(opts.header, mainSponsors, opts.config.header, W, H, scale, maxHeaderBudget);
      }
      const remainingForFooter = Math.max(0, maxCombinedHF - headerMetrics.totalH);
      if (footerMetrics.totalH > remainingForFooter) {
        footerMetrics = measureFooter(footerSponsors, hasQr, opts.config.footer, W, H, pad, scale, remainingForFooter);
      }
    } else if (footerMetrics.enabled) {
      footerMetrics = measureFooter(footerSponsors, hasQr, opts.config.footer, W, H, pad, scale, maxCombinedHF);
    } else if (headerMetrics.enabled) {
      headerMetrics = measureHeader(opts.header, mainSponsors, opts.config.header, W, H, scale, maxCombinedHF);
    }
  }

  if (opts.contentH !== undefined && footerMetrics.enabled && footerMetrics.sponsorsH > 0) {
    const spare = H - topGap - bottomGap - headerMetrics.totalH - footerMetrics.totalH - opts.contentH;
    if (spare > 24 * scale) {
      const grown = measureFooter(footerSponsors, hasQr, opts.config.footer, W, H, pad, scale, footerMetrics.totalH + spare, spare);
      if (grown.totalH > footerMetrics.totalH) footerMetrics = grown;
    }
  }

  const topY = headerMetrics.totalH + topGap;
  const bottomY = H - footerMetrics.totalH - bottomGap;

  const contentRect: ContentRect = {
    x: pad,
    y: topY,
    w: W - pad * 2,
    h: Math.max(0, bottomY - topY),
  };

  return {
    W,
    H,
    scale,
    pad,
    headerMetrics,
    footerMetrics,
    contentRect,
    mainSponsors,
    footerSponsors,
  };
}

function loadImageSafe(src: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = /^(data|blob):/i.test(src) || src.startsWith('/') ? src : corsCopy(src);
  });
}

export interface ComposeGraphicOptions {
  format: GraphicFormat | { w: number; h: number };
  theme: GraphicTheme;
  config?: DeepPartial<GraphicSectionConfig>;
  header: HeaderData;
  footer: FooterData;
  /** Full-bleed backdrop painted across the entire canvas before the 3 sections */
  backdrop: (ctx: CanvasRenderingContext2D, W: number, H: number, layout: ComputedGraphicLayout) => void | Promise<void>;
  /** Domain-specific content painted strictly inside layout.contentRect */
  renderContent: (
    ctx: CanvasRenderingContext2D,
    rect: ContentRect,
    env: { W: number; H: number; scale: number; theme: GraphicTheme; fonts: GraphicFonts; config: GraphicSectionConfig },
  ) => void | Promise<void>;
  /** Optional target canvas (if omitted, creates an offscreen canvas) */
  canvas?: HTMLCanvasElement;
}

/**
 * Orchestrates the 3-section modular graphics pipeline into 1 single unified PNG Blob:
 *   Backdrop → Section 1 (Header) → Section 2 (ContentRect) → Section 3 (Footer) → PNG Blob.
 */
export async function composeGraphic(opts: ComposeGraphicOptions): Promise<Blob> {
  const config = mergeGraphicConfig(defaultGraphicConfig(), opts.config);
  const layout = computeGraphicLayout({
    format: opts.format,
    config,
    header: opts.header,
    footer: opts.footer,
  });

  const canvas = opts.canvas ?? document.createElement('canvas');
  canvas.width = layout.W;
  canvas.height = layout.H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const allNeededSponsors = [...layout.mainSponsors, ...layout.footerSponsors];
  const [fonts, clubImg, loadedSponsors, qrImg] = await Promise.all([
    loadGraphicFonts(),
    opts.header.clubLogoUrl ? loadImageSafe(opts.header.clubLogoUrl) : Promise.resolve(null),
    loadGraphicSponsors(allNeededSponsors, 20, {
      removeLogoBg: config.footer.removeLogoBg,
      logoBgTolerance: config.footer.logoBgTolerance,
      logoBgRemoveInterior: config.footer.logoBgRemoveInterior,
    }),
    opts.footer.qr?.canvas
      ? Promise.resolve(null)
      : opts.footer.qr?.dataUrl
        ? loadImageSafe(opts.footer.qr.dataUrl)
        : Promise.resolve(null),
  ]);

  const hasColorOverride = Boolean(config.colors.primary || config.colors.secondary || config.colors.accent);
  const effectiveTheme = hasColorOverride
    ? {
        ...opts.theme,
        ...createGraphicTheme({
          mode: opts.theme.mode,
          ...resolveGraphicColors(config.colors, {
            primary: opts.theme.primary,
            secondary: opts.theme.secondary,
            accent: opts.theme.accent,
          }),
        }),
      }
    : opts.theme;

  // 0. Full-bleed backdrop
  await opts.backdrop(ctx, layout.W, layout.H, layout);

  // 1. Top Section (Header)
  drawHeader(
    ctx,
    opts.header,
    layout.mainSponsors,
    config.header,
    layout.headerMetrics,
    layout.W,
    layout.pad,
    layout.scale,
    effectiveTheme,
    fonts,
    clubImg,
    loadedSponsors,
  );

  // 2. Content Section (Body) — strictly clipped to contentRect so it can never bleed into Header or Footer
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, layout.contentRect.y, layout.W, layout.contentRect.h);
  ctx.clip();
  await opts.renderContent(ctx, layout.contentRect, {
    W: layout.W,
    H: layout.H,
    scale: layout.scale,
    theme: effectiveTheme,
    fonts,
    config,
  });
  ctx.restore();

  // 3. Bottom Section (Footer: Tiered Sponsors + QR + itsfootball.club branding)
  drawFooter(
    ctx,
    opts.footer,
    config.footer,
    layout.footerMetrics,
    layout.W,
    layout.H,
    layout.pad,
    layout.scale,
    effectiveTheme,
    fonts,
    loadedSponsors,
    opts.footer.qr?.canvas ?? qrImg,
  );

  return new Promise((resolve, reject) => {
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not export graphic image.'))), 'image/png');
  });
}
