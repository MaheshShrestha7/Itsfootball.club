import { corsCopy } from '@/lib/image-color';
import { isSponsorOnSite, sortSponsorsByTier } from '@/lib/sponsors';
import { inOrder as orderTournamentSponsors, sponsorSize as tournamentSponsorSize, type TournamentSponsor } from '@/lib/tournament-sponsors';
import type { Sponsor, SponsorSizeScale } from '@/lib/supabase/types';
import type { FooterSectionConfig, GraphicSectionConfig, SponsorDensityOption, TierCurveOption } from './config';
import { drawImageCrisp, drawRoundRect, ellipsizeCanvasText, fitCanvasText, setTracking, wrapCanvasText } from './theme';
import {
  SPONSOR_TIER_ORDER,
  type GraphicFonts,
  type GraphicSponsor,
  type GraphicTheme,
  type LoadedGraphicSponsor,
  type SponsorTierLevel,
} from './types';

export interface TierSpec {
  key: SponsorTierLevel;
  label: string;
  /** Subtle full tier text shown above each sponsor logo (e.g. "Platinum Sponsor") */
  titleLabel: string;
  rail: string;
  /** Base scale factors per curve (applied to both logo box & text) */
  scale: Record<TierCurveOption, number>;
  fontWeight: number;
}

export const TIER_SPECS: Record<SponsorTierLevel, TierSpec> = {
  presenting: {
    key: 'presenting',
    label: 'PRESENTING',
    titleLabel: 'Presenting Sponsor',
    rail: '#22D3EE',
    scale: { 'tiered-auto': 1.2, 'tiered-strong': 1.28, uniform: 0.88 },
    fontWeight: 900,
  },
  platinum: {
    key: 'platinum',
    label: 'PLATINUM',
    titleLabel: 'Platinum Sponsor',
    rail: '#E5C158',
    scale: { 'tiered-auto': 1.0, 'tiered-strong': 1.0, uniform: 0.8 },
    fontWeight: 800,
  },
  gold: {
    key: 'gold',
    label: 'GOLD',
    titleLabel: 'Gold Sponsor',
    rail: '#F59E0B',
    scale: { 'tiered-auto': 0.84, 'tiered-strong': 0.78, uniform: 0.8 },
    fontWeight: 700,
  },
  silver: {
    key: 'silver',
    label: 'SILVER',
    titleLabel: 'Silver Sponsor',
    rail: '#CBD5E1',
    scale: { 'tiered-auto': 0.72, 'tiered-strong': 0.62, uniform: 0.8 },
    fontWeight: 700,
  },
  bronze: {
    key: 'bronze',
    label: 'BRONZE',
    titleLabel: 'Bronze Sponsor',
    rail: '#D97706',
    scale: { 'tiered-auto': 0.62, 'tiered-strong': 0.52, uniform: 0.8 },
    fontWeight: 600,
  },
  partner: {
    key: 'partner',
    label: 'PARTNER',
    titleLabel: 'Partner',
    rail: '#94A3B8',
    scale: { 'tiered-auto': 0.54, 'tiered-strong': 0.44, uniform: 0.8 },
    fontWeight: 600,
  },
};

export const DENSITY_MULTIPLIER: Record<SponsorDensityOption, number> = {
  compact: 0.84,
  standard: 1.0,
  prominent: 1.16,
};

export function normalizeTier(raw: string | null | undefined): SponsorTierLevel {
  const v = (raw || '').toLowerCase().trim();
  if (v === 'presenting' || v === 'title' || v === 'main') return 'presenting';
  if (v === 'platinum') return 'platinum';
  if (v === 'gold') return 'gold';
  if (v === 'silver') return 'silver';
  if (v === 'bronze') return 'bronze';
  return 'partner';
}

function sizeScaleToTier(scale: SponsorSizeScale | null | undefined): SponsorTierLevel | undefined {
  if (!scale || scale === 'auto') return undefined;
  if (scale === 'xl') return 'platinum';
  if (scale === 'lg') return 'gold';
  if (scale === 'md') return 'silver';
  if (scale === 'sm') return 'partner';
  return undefined;
}

export function effectiveTierOf(s: Pick<GraphicSponsor, 'tier' | 'sizeOverride'>): SponsorTierLevel {
  return s.sizeOverride ?? s.tier;
}

/** Converts club DB sponsors into GraphicSponsor[], highest tier first. */
export function clubSponsorsToGraphic(
  sponsors: Sponsor[],
  opts: { clubId?: string; eventId?: string | null; max?: number; includeInactive?: boolean } = {},
): GraphicSponsor[] {
  const filtered = sponsors.filter(s => {
    if (opts.clubId && s.club_id !== opts.clubId) return false;
    if (!opts.includeInactive && !isSponsorOnSite(s)) return false;
    if (opts.eventId) return !s.event_id || s.event_id === opts.eventId;
    return !s.event_id;
  });
  const ordered = sortSponsorsByTier(filtered).slice(0, opts.max ?? 16);
  return ordered.map(s => {
    const tier = normalizeTier(s.tier);
    return {
      id: s.id,
      name: s.name,
      logoUrl: s.logo_url,
      tier,
      sizeOverride: sizeScaleToTier(s.size_scale),
      placement: tier === 'platinum' || tier === 'presenting' ? 'main' : 'footer',
      label: s.label || undefined,
    };
  });
}

/** Converts tournament sponsors into GraphicSponsor[], preserving title/header/list placement and tiered sizes. */
export function tournamentSponsorsToGraphic(sponsors: TournamentSponsor[]): GraphicSponsor[] {
  const active = orderTournamentSponsors(sponsors).filter(s => s.is_active !== false);
  return active.map(s => {
    const isTitle = s.placement === 'title';
    const size = tournamentSponsorSize(s);
    const tier: SponsorTierLevel = isTitle ? 'presenting' : normalizeTier(s.category);
    const mappedSize = isTitle ? 'presenting' : size === 'small' ? 'partner' : normalizeTier(size);
    return {
      id: s.id,
      name: s.name,
      logoUrl: s.logo_url,
      tier,
      sizeOverride: mappedSize !== tier ? mappedSize : undefined,
      placement: isTitle ? 'main' : 'footer',
      label: s.category,
    };
  });
}

/** Converts legacy CardSponsor[] (from share-card.ts callers) into GraphicSponsor[]. */
export function legacySponsorsToGraphic(
  list: (string | { src?: string; name: string; top?: boolean; tier?: string; id?: string })[] | undefined,
): GraphicSponsor[] {
  if (!list?.length) return [];
  return list.map((item, idx) => {
    if (typeof item === 'string') {
      return { id: `legacy-${idx}`, name: '', logoUrl: item, tier: 'gold', placement: 'footer' };
    }
    const tier = item.tier ? normalizeTier(item.tier) : item.top ? 'platinum' : 'silver';
    return {
      id: item.id || `legacy-${idx}-${item.name}`,
      name: item.name,
      logoUrl: item.src,
      tier,
      placement: item.top ? 'main' : 'footer',
    };
  });
}

/** Partitions candidate sponsors into Top Section (main) and Bottom Section (footer) per GraphicSectionConfig. */
export function resolveMainAndFooterSponsors(
  candidates: GraphicSponsor[] | undefined,
  config: GraphicSectionConfig,
): { main: GraphicSponsor[]; footer: GraphicSponsor[] } {
  const list = candidates || [];
  if (!list.length) return { main: [], footer: [] };

  let main: GraphicSponsor[] = [];
  if (config.header.enabled && config.header.showMainSponsor && config.header.mainSponsorMode !== 'none') {
    if (config.header.mainSponsorMode === 'custom') {
      const picked = new Set(config.header.mainSponsorIds);
      main = list.filter(s => picked.has(s.id)).slice(0, 3);
    } else if (config.header.mainSponsorMode === 'title-only') {
      const explicit = list.find(s => s.placement === 'main');
      main = explicit ? [explicit] : [];
    } else {
      const explicit = list.filter(s => s.placement === 'main');
      if (explicit.length) {
        main = explicit.slice(0, 2);
      } else {
        const plats = list.filter(s => effectiveTierOf(s) === 'platinum');
        main = plats.slice(0, 2);
      }
    }
  }

  const mainIds = new Set(main.map(s => s.id));
  const excluded = new Set(config.footer.excludedSponsorIds);

  const footer = config.footer.enabled && config.footer.showSponsors
    ? list.filter(s => {
        if (config.footer.excludeMainSponsors && mainIds.has(s.id)) return false;
        if (excluded.has(s.id)) return false;
        const t = effectiveTierOf(s);
        return config.footer.visibleTiers[t] !== false;
      })
    : [];

  return { main, footer };
}

export interface SponsorLayoutItem {
  sponsor: GraphicSponsor;
  tier: SponsorTierLevel;
  tileW: number;
  tileH: number;
  logoH: number;
  fontSize: number;
  fontWeight: number;
}

export interface SponsorLayoutRow {
  rowH: number;
  items: SponsorLayoutItem[];
}

export interface SponsorLayoutPlan {
  rows: SponsorLayoutRow[];
  headingH: number;
  gapX: number;
  gapY: number;
  totalH: number;
  compression: number;
}

/**
 * Pure, space-efficient flow-packed 5-tier sponsor layout engine (Node-testable).
 * - Strict tier order: Platinum → Gold → Silver → Bronze → Partner.
 * - Each sponsor's width, logo box height, and text size scale strictly by its tier.
 * - Sponsors flow-pack across rows to utilize full horizontal width with zero wasted voids,
 *   wrapping only when the next sponsor exceeds `availWidth`.
 * - Logo takes top priority (upper ~72% of card), with sponsor text running cleanly underneath.
 */
export function layoutTieredSponsors(
  sponsors: GraphicSponsor[],
  opts: {
    availWidth: number;
    maxHeight: number;
    scale: number;
    config: FooterSectionConfig;
  },
): SponsorLayoutPlan {
  const { availWidth, maxHeight, scale, config } = opts;
  if (!sponsors.length || availWidth <= 80 || maxHeight <= 40) {
    return { rows: [], headingH: 0, gapX: 0, gapY: 0, totalH: 0, compression: 1 };
  }

  const density = DENSITY_MULTIPLIER[config.sponsorDensity];
  const coverPct = Math.max(10, Math.min(55, config.sponsorsCoverPct ?? 24));
  const coverScale = Math.pow(coverPct / 24, 0.55);
  const showNameCaption =
    config.showSponsorName !== false &&
    (config.sponsorStyle === 'logo-and-name' || config.sponsorStyle === 'minimal');
  const basePlatinumH = (showNameCaption ? 98 : 88) * scale * density * coverScale;
  const basePlatinumW = 228 * scale * density * coverScale;
  const basePlatinumFont = 17 * scale * density * Math.min(1.3, Math.max(0.8, coverScale));
  const headingH = config.sponsorsHeading.trim() ? Math.round(28 * scale) : 0;
  const gapX = Math.round(12 * scale);
  const gapY = Math.round(12 * scale);

  // Sort strictly by effective tier rank while preserving admin order within each tier
  const tierIndex = (t: SponsorTierLevel) => SPONSOR_TIER_ORDER.indexOf(t);
  const sorted = [...sponsors].sort((a, b) => tierIndex(effectiveTierOf(a)) - tierIndex(effectiveTierOf(b)));

  // Compute each sponsor's natural tier-scaled dimensions
  const measuredItems: SponsorLayoutItem[] = sorted.map(sponsor => {
    const tier = effectiveTierOf(sponsor);
    const spec = TIER_SPECS[tier];
    const mult = spec.scale[config.tierCurve];
    const tileH = Math.round(basePlatinumH * mult);
    const tileW = Math.min(availWidth, Math.max(Math.round(92 * scale), Math.round(basePlatinumW * mult)));
    const logoH = showNameCaption ? Math.round(tileH * 0.86) : Math.round(tileH * 0.96);
    const fontSize = Math.max(Math.round(10 * scale), Math.round(basePlatinumFont * mult));
    return {
      sponsor,
      tier,
      tileW,
      tileH,
      logoH,
      fontSize,
      fontWeight: spec.fontWeight,
    };
  });

  // Flow-pack into rows so horizontal space is utilized efficiently with no awkward single-item voids
  const rawRows: SponsorLayoutRow[] = [];
  let current: SponsorLayoutItem[] = [];
  let currentW = 0;

  for (const item of measuredItems) {
    const needed = current.length ? gapX + item.tileW : item.tileW;
    if (current.length > 0 && currentW + needed > availWidth) {
      rawRows.push({
        rowH: Math.max(...current.map(i => i.tileH)),
        items: current,
      });
      current = [item];
      currentW = item.tileW;
    } else {
      current.push(item);
      currentW += needed;
    }
  }
  if (current.length) {
    rawRows.push({
      rowH: Math.max(...current.map(i => i.tileH)),
      items: current,
    });
  }

  // Avoid an orphan 1-item last row when we have 2+ rows and >= 4 items: rebalance for symmetrical centering
  if (rawRows.length >= 2) {
    const prev = rawRows[rawRows.length - 2];
    const last = rawRows[rawRows.length - 1];
    if (last.items.length === 1 && prev.items.length >= 3) {
      const moved = prev.items[prev.items.length - 1];
      const newLastW = moved.tileW + gapX + last.items[0].tileW;
      if (newLastW <= availWidth) {
        prev.items.pop();
        last.items.unshift(moved);
        prev.rowH = Math.max(...prev.items.map(i => i.tileH));
        last.rowH = Math.max(...last.items.map(i => i.tileH));
      }
    }
  }

  // Gently expand items on a row if there's modest slack (up to +14%) while strictly preserving tier ratios
  const balancedRows: SponsorLayoutRow[] = rawRows.map(row => {
    const usedW = row.items.reduce((s, i) => s + i.tileW, 0) + Math.max(0, row.items.length - 1) * gapX;
    const slackRatio = usedW > 0 ? Math.min(1.14, availWidth / usedW) : 1;
    if (slackRatio <= 1.02 || row.items.length === 1) return row;
    return {
      rowH: row.rowH,
      items: row.items.map(it => ({ ...it, tileW: Math.round(it.tileW * slackRatio) })),
    };
  });

  // Scale rows smoothly to respect the allocated maxHeight budget (compress down to 0.35 for compact 10%,
  // or expand gently up to 1.55x when user allocates >24% cover area while keeping clean tile proportions).
  const rawBodyH =
    balancedRows.reduce((sum, r) => sum + r.rowH, 0) + Math.max(0, balancedRows.length - 1) * gapY;
  const availBodyH = Math.max(44 * scale, maxHeight - headingH);
  const compression =
    rawBodyH > availBodyH
      ? Math.max(0.35, availBodyH / rawBodyH)
      : coverPct > 24 && rawBodyH > 0
        ? Math.min(1.55, availBodyH / rawBodyH)
        : 1;

  const rows: SponsorLayoutRow[] = balancedRows.map(r => {
    const items = r.items.map(it => {
      const maxProportionalH = Math.round(it.tileW * 0.92);
      const nextTileH = Math.min(
        compression > 1 ? maxProportionalH : Number.POSITIVE_INFINITY,
        Math.max(Math.round(28 * scale), Math.round(it.tileH * compression)),
      );
      const ratio = it.tileH > 0 ? nextTileH / it.tileH : compression;
      return {
        ...it,
        tileH: nextTileH,
        logoH: Math.max(Math.round(18 * scale), Math.round(it.logoH * ratio)),
        fontSize: Math.max(Math.round(8.5 * scale), Math.round(it.fontSize * Math.min(1.25, ratio))),
      };
    });
    return {
      rowH: Math.max(...items.map(i => i.tileH)),
      items,
    };
  });

  const finalGapY = Math.max(Math.round(6 * scale), Math.round(gapY * Math.min(1.25, compression)));
  const totalH =
    headingH +
    rows.reduce((sum, r) => sum + r.rowH, 0) +
    Math.max(0, rows.length - 1) * finalGapY;

  return { rows, headingH, gapX, gapY: finalGapY, totalH, compression };
}

// ── Browser-side image loading & blank-margin trimming ───────────────────────

function loadCorsImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = /^(data|blob):/i.test(src) || src.startsWith('/') ? src : corsCopy(src);
  });
}

/**
 * Trims blank white/transparent margins around a sponsor logo so it fills its tile cleanly.
 * Uses a fast <=512px scan canvas only to detect the bounding box, then crops directly from
 * the full-resolution source image (up to 2048px) so crisp logos never lose detail.
 */
function trimLogoMargins(img: HTMLImageElement): HTMLImageElement | HTMLCanvasElement {
  try {
    const natW = img.naturalWidth;
    const natH = img.naturalHeight;
    if (!natW || !natH) return img;

    const k = Math.min(1, 512 / Math.max(natW, natH));
    const w = Math.max(1, Math.round(natW * k));
    const h = Math.max(1, Math.round(natH * k));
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
    if (right < 0) return img;

    // Map detected scan bounds back to full-resolution source pixel coordinates
    const srcLeftRaw = Math.floor(left / k);
    const srcTopRaw = Math.floor(top / k);
    const srcRightRaw = Math.min(natW, Math.ceil((right + 1) / k));
    const srcBottomRaw = Math.min(natH, Math.ceil((bottom + 1) / k));

    const pad = Math.round(Math.max(srcRightRaw - srcLeftRaw, srcBottomRaw - srcTopRaw) * 0.04);
    const srcX = Math.max(0, srcLeftRaw - pad);
    const srcY = Math.max(0, srcTopRaw - pad);
    const srcW = Math.min(natW, srcRightRaw + pad) - srcX;
    const srcH = Math.min(natH, srcBottomRaw + pad) - srcY;
    if (srcW <= 0 || srcH <= 0) return img;

    // If the logo already fills >=98% of its frame and isn't oversized, return the original image directly
    const maxOut = 2048;
    if (srcW >= natW * 0.98 && srcH >= natH * 0.98 && Math.max(natW, natH) <= maxOut) {
      return img;
    }

    const outScale = Math.min(1, maxOut / Math.max(srcW, srcH));
    const outW = Math.max(1, Math.round(srcW * outScale));
    const outH = Math.max(1, Math.round(srcH * outScale));
    const out = document.createElement('canvas');
    out.width = outW;
    out.height = outH;
    const octx = out.getContext('2d');
    if (!octx) return img;
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, outW, outH);
    return out;
  } catch {
    return img;
  }
}

export async function loadGraphicSponsors(
  sponsors: GraphicSponsor[],
  max = 16,
): Promise<Map<string, LoadedGraphicSponsor>> {
  const map = new Map<string, LoadedGraphicSponsor>();
  await Promise.all(
    sponsors.slice(0, max).map(async s => {
      const raw = s.logoUrl ? await loadCorsImage(s.logoUrl) : null;
      const img = raw ? trimLogoMargins(raw) : null;
      map.set(s.id, { ...s, img, effectiveTier: effectiveTierOf(s) });
    }),
  );
  return map;
}

/** Draws the flow-packed, logo-first tiered sponsor grid inside (x, y, width). */
export function drawTieredSponsors(
  ctx: CanvasRenderingContext2D,
  plan: SponsorLayoutPlan,
  x: number,
  y: number,
  width: number,
  scale: number,
  theme: GraphicTheme,
  fonts: GraphicFonts,
  config: FooterSectionConfig,
  loaded: Map<string, LoadedGraphicSponsor>,
  centered: boolean,
): void {
  if (!plan.rows.length) return;

  let curY = y;
  if (plan.headingH > 0 && config.sponsorsHeading.trim()) {
    ctx.save();
    ctx.fillStyle = theme.footerMuted;
    ctx.font = `800 ${Math.round(14 * scale)}px ${fonts.body}`;
    ctx.textAlign = centered ? 'center' : 'left';
    ctx.textBaseline = 'top';
    setTracking(ctx, 3 * scale);
    ctx.fillText(config.sponsorsHeading.trim().toUpperCase(), centered ? x + width / 2 : x, curY);
    setTracking(ctx, 0);
    ctx.restore();
    curY += plan.headingH;
  }

  for (const row of plan.rows) {
    const rowTotalW =
      row.items.reduce((sum, it) => sum + it.tileW, 0) + Math.max(0, row.items.length - 1) * plan.gapX;
    let cx = centered ? x + Math.max(0, (width - rowTotalW) / 2) : x;

    for (const item of row.items) {
      const loadedItem = loaded.get(item.sponsor.id);
      const img = loadedItem?.img ?? null;
      // Align tiles cleanly to the vertical center of their row
      const iy = curY + (row.rowH - item.tileH) / 2;

      drawSingleSponsorCard(ctx, {
        x: cx,
        y: iy,
        w: item.tileW,
        h: item.tileH,
        logoH: item.logoH,
        name: item.sponsor.name,
        img,
        tier: item.tier,
        fontSize: item.fontSize,
        fontWeight: item.fontWeight,
        scale,
        theme,
        fonts,
        config,
      });

      cx += item.tileW + plan.gapX;
    }

    curY += row.rowH + plan.gapY;
  }
}

/**
 * Logo-first sponsor tile renderer:
 * - Logo occupies top priority (upper ~68-74% of tile) inside a clean high-contrast stage.
 * - Sponsor name runs cleanly centered underneath the logo, scaled strictly by tier.
 * - Text-only sponsors fill the tile with bold tier-scaled typography.
 */
function drawSingleSponsorCard(
  ctx: CanvasRenderingContext2D,
  p: {
    x: number;
    y: number;
    w: number;
    h: number;
    logoH: number;
    name: string;
    img: HTMLImageElement | HTMLCanvasElement | null;
    tier: SponsorTierLevel;
    fontSize: number;
    fontWeight: number;
    scale: number;
    theme: GraphicTheme;
    fonts: GraphicFonts;
    config: FooterSectionConfig;
  },
): void {
  const { x, y, w, h, logoH, name, img, tier, fontSize, fontWeight, scale, theme, fonts, config } = p;
  const spec = TIER_SPECS[tier];
  const railColor = theme.mode === 'light' && tier === 'silver' ? '#64748B' : spec.rail;
  const tierTextColor =
    theme.mode === 'light'
      ? tier === 'platinum'
        ? '#92400E'
        : tier === 'gold'
          ? '#B45309'
          : tier === 'bronze'
            ? '#9A3412'
            : '#64748B'
      : railColor;
  const radius = Math.min(12 * scale, h / 4);
  const pad = Math.max(3 * scale, Math.round(h * 0.04));
  const showTierTop = config.showTierLabels && h >= 42 * scale;
  const tierFontPx = Math.max(Math.round(8 * scale), Math.min(Math.round(10.5 * scale), Math.round(fontSize * 0.58)));
  const tierBandH = showTierTop ? Math.round(tierFontPx * 1.25) : 0;

  const drawTierMicroLabel = (topY: number, color: string) => {
    if (!showTierTop) return;
    ctx.save();
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.85;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    fitCanvasText(ctx, spec.titleLabel, 700, tierFontPx, w - pad * 2, fonts.body, Math.max(6, Math.round(6.5 * scale)));
    setTracking(ctx, 0.35 * scale);
    ctx.fillText(ellipsizeCanvasText(ctx, spec.titleLabel, w - pad * 2), x + w / 2, topY + tierBandH / 2);
    setTracking(ctx, 0);
    ctx.restore();
  };

  ctx.save();

  if (config.sponsorStyle === 'logo-and-name') {
    // Card container
    drawRoundRect(ctx, x, y, w, h, radius);
    ctx.fillStyle =
      theme.mode === 'dark'
        ? tier === 'platinum'
          ? 'rgba(255,255,255,0.11)'
          : tier === 'gold'
            ? 'rgba(255,255,255,0.08)'
            : 'rgba(255,255,255,0.05)'
        : '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = theme.mode === 'dark' ? 'rgba(255,255,255,0.14)' : theme.tileBorder;
    ctx.lineWidth = Math.max(1, 1.5 * scale);
    ctx.stroke();

    // Subtle top tier accent bar
    const railH = config.showTierRails ? Math.max(2.5, Math.round(3 * scale)) : 0;
    if (railH > 0) {
      ctx.fillStyle = railColor;
      drawRoundRect(ctx, x + radius * 0.4, y, w - radius * 0.8, railH, railH / 2);
      ctx.fill();
    }

    let contentTop = y + railH + pad * 0.5;
    if (showTierTop) {
      drawTierMicroLabel(contentTop, tierTextColor);
      contentTop += tierBandH + Math.round(1.5 * scale);
    }

    if (img) {
      const showCaption = config.showSponsorName !== false && Boolean(name);
      // 90% logo / 10% name when showSponsorName is enabled; 100% logo when disabled
      const availH = Math.max(22 * scale, y + h - contentTop - pad * 0.6);
      const captionGap = showCaption ? Math.round(2 * scale) : 0;
      const captionMaxPx = Math.max(Math.round(8.5 * scale), Math.min(Math.round(12 * scale), Math.round(fontSize * 0.68)));
      const wrappedCaption = showCaption
        ? wrapCanvasText(ctx, name, w - pad * 2, Math.min(700, fontWeight), captionMaxPx, Math.max(7, Math.round(7.5 * scale)), fonts.body, 2)
        : null;
      const naturalCaptionH = wrappedCaption ? wrappedCaption.lines.length * wrappedCaption.lineHeight + 2 : 0;
      const textAreaH = showCaption
        ? Math.min(Math.round(availH * 0.28), Math.max(Math.round(11 * scale), Math.round(availH * 0.14), naturalCaptionH))
        : 0;
      const stageH = Math.max(18 * scale, availH - textAreaH - captionGap);
      const stageW = w - pad * 2;
      const stageX = x + pad;
      const stageY = contentTop;

      // Crisp white logo backing so any logo fills cleanly
      drawRoundRect(ctx, stageX, stageY, stageW, stageH, Math.min(6 * scale, stageH / 4));
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();

      const iw = 'naturalWidth' in img ? img.naturalWidth : img.width;
      const ih = 'naturalHeight' in img ? img.naturalHeight : img.height;
      const innerPad = Math.max(2, Math.round(stageH * 0.04));
      const s = Math.min((stageW - innerPad * 2) / iw, (stageH - innerPad * 2) / ih);
      const dw = iw * s;
      const dh = ih * s;
      drawImageCrisp(ctx, img, stageX + (stageW - dw) / 2, stageY + (stageH - dh) / 2, dw, dh);

      // Compact sponsor name caption centered underneath the logo (wraps up to 2 lines if long to prevent truncation)
      if (showCaption && wrappedCaption) {
        const blockH = wrappedCaption.lines.length * wrappedCaption.lineHeight;
        const centerY = stageY + stageH + captionGap + textAreaH / 2;
        const firstY = centerY - blockH / 2 + wrappedCaption.lineHeight / 2;
        ctx.fillStyle = theme.footerInk;
        ctx.globalAlpha = 0.88;
        ctx.font = `${Math.min(700, fontWeight)} ${wrappedCaption.fontSize}px ${fonts.body}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        wrappedCaption.lines.forEach((line, li) => {
          ctx.fillText(line, x + w / 2, firstY + li * wrappedCaption.lineHeight);
        });
        ctx.globalAlpha = 1;
      }
    } else if (name) {
      // Text-only sponsor: subtle tier label above + bold tier-scaled wrapped name (up to 3 lines, no truncation)
      const remTop = contentTop;
      const remH = Math.max(16 * scale, y + h - remTop - pad * 0.5);
      const wrapped = wrapCanvasText(ctx, name, w - pad * 2, fontWeight, Math.round(fontSize * 1.12), Math.max(8, Math.round(9 * scale)), fonts.heading, 3);
      const blockH = wrapped.lines.length * wrapped.lineHeight;
      const firstY = remTop + remH / 2 - blockH / 2 + wrapped.lineHeight / 2;
      ctx.fillStyle = theme.footerInk;
      ctx.font = `${fontWeight} ${wrapped.fontSize}px ${fonts.heading}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      wrapped.lines.forEach((line, li) => {
        ctx.fillText(line, x + w / 2, firstY + li * wrapped.lineHeight);
      });
    }
  } else if (config.sponsorStyle === 'logo-tile') {
    // Crisp white tile: subtle tier label above, logo taking 100% of remaining space
    drawRoundRect(ctx, x, y, w, h, radius);
    ctx.fillStyle = theme.tileBg;
    ctx.fill();
    if (theme.mode === 'light') {
      ctx.strokeStyle = theme.tileBorder;
      ctx.lineWidth = Math.max(1, 2 * scale);
      ctx.stroke();
    }
    const railH = config.showTierRails ? Math.max(2.5, 3 * scale) : 0;
    if (railH > 0) {
      ctx.fillStyle = railColor;
      ctx.fillRect(x + radius * 0.5, y + h - railH, w - radius, railH);
    }

    let contentTop = y + pad * 0.4;
    if (showTierTop) {
      const tileTierColor =
        tier === 'platinum'
          ? '#92400E'
          : tier === 'gold'
            ? '#B45309'
            : tier === 'bronze'
              ? '#9A3412'
              : '#64748B';
      drawTierMicroLabel(contentTop, tileTierColor);
      contentTop += tierBandH;
    }

    const bodyH = Math.max(18 * scale, y + h - railH - contentTop - pad * 0.4);
    if (img) {
      const iw = 'naturalWidth' in img ? img.naturalWidth : img.width;
      const ih = 'naturalHeight' in img ? img.naturalHeight : img.height;
      const s = Math.min((w - pad * 2) / iw, bodyH / ih);
      const dw = iw * s;
      const dh = ih * s;
      drawImageCrisp(ctx, img, x + (w - dw) / 2, contentTop + (bodyH - dh) / 2, dw, dh);
    } else if (name) {
      const wrapped = wrapCanvasText(ctx, name.toUpperCase(), w - pad * 2, fontWeight, Math.round(fontSize * 1.08), Math.max(8, Math.round(9 * scale)), fonts.heading, 3);
      const blockH = wrapped.lines.length * wrapped.lineHeight;
      const firstY = contentTop + bodyH / 2 - blockH / 2 + wrapped.lineHeight / 2;
      ctx.fillStyle = theme.tileInk;
      ctx.font = `${fontWeight} ${wrapped.fontSize}px ${fonts.heading}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      wrapped.lines.forEach((line, li) => {
        ctx.fillText(line, x + w / 2, firstY + li * wrapped.lineHeight);
      });
    }
  } else {
    // 'minimal': 90% logo / 10% name when showSponsorName is enabled; 100% logo when disabled
    let contentTop = y + pad * 0.3;
    if (showTierTop) {
      drawTierMicroLabel(contentTop, tierTextColor);
      contentTop += tierBandH + Math.round(1.5 * scale);
    }
    const remH = Math.max(18 * scale, y + h - contentTop);
    if (img) {
      const showCaption = config.showSponsorName !== false && Boolean(name);
      const captionMaxPx = Math.max(Math.round(8.5 * scale), Math.min(Math.round(12 * scale), Math.round(fontSize * 0.68)));
      const wrappedCaption = showCaption
        ? wrapCanvasText(ctx, name, w - pad, Math.min(700, fontWeight), captionMaxPx, Math.max(7, Math.round(7.5 * scale)), fonts.body, 2)
        : null;
      const naturalCaptionH = wrappedCaption ? wrappedCaption.lines.length * wrappedCaption.lineHeight + 2 : 0;
      const textAreaH = showCaption
        ? Math.min(Math.round(remH * 0.28), Math.max(Math.round(10 * scale), Math.round(remH * 0.14), naturalCaptionH))
        : 0;
      const imgBoxH = Math.max(16 * scale, showCaption ? Math.min(logoH, remH - textAreaH) : remH);
      const iw = 'naturalWidth' in img ? img.naturalWidth : img.width;
      const ih = 'naturalHeight' in img ? img.naturalHeight : img.height;
      const s = Math.min((w - pad) / iw, imgBoxH / ih);
      const dw = iw * s;
      const dh = ih * s;
      drawImageCrisp(ctx, img, x + (w - dw) / 2, contentTop + (remH - textAreaH - dh) / 2, dw, dh);

      if (showCaption && wrappedCaption) {
        const blockH = wrappedCaption.lines.length * wrappedCaption.lineHeight;
        const centerY = y + h - textAreaH / 2;
        const firstY = centerY - blockH / 2 + wrappedCaption.lineHeight / 2;
        ctx.fillStyle = theme.footerInk;
        ctx.globalAlpha = 0.88;
        ctx.font = `${Math.min(700, fontWeight)} ${wrappedCaption.fontSize}px ${fonts.body}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        wrappedCaption.lines.forEach((line, li) => {
          ctx.fillText(line, x + w / 2, firstY + li * wrappedCaption.lineHeight);
        });
        ctx.globalAlpha = 1;
      }
    } else if (name) {
      const wrapped = wrapCanvasText(ctx, name.toUpperCase(), w - pad, fontWeight, Math.round(fontSize * 1.1), Math.max(8, Math.round(9 * scale)), fonts.heading, 3);
      const blockH = wrapped.lines.length * wrapped.lineHeight;
      const firstY = contentTop + remH / 2 - blockH / 2 + wrapped.lineHeight / 2;
      ctx.fillStyle = theme.footerInk;
      ctx.font = `${fontWeight} ${wrapped.fontSize}px ${fonts.heading}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      wrapped.lines.forEach((line, li) => {
        ctx.fillText(line, x + w / 2, firstY + li * wrapped.lineHeight);
      });
    }
  }

  ctx.restore();
}
