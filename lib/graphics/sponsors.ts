import { corsCopy } from '@/lib/image-color';
import { isSponsorOnSite, sortSponsorsByTier } from '@/lib/sponsors';
import { inOrder as orderTournamentSponsors, sponsorSize as tournamentSponsorSize, type TournamentSponsor } from '@/lib/tournament-sponsors';
import type { Sponsor, SponsorSizeScale } from '@/lib/supabase/types';
import type { FooterSectionConfig, GraphicSectionConfig, SponsorDensityOption, TierCurveOption } from './config';
import { drawLogoInBox, drawRoundRect, ellipsizeCanvasText, fitCanvasText, setTracking, wrapCanvasText } from './theme';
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
    ? list
        .filter(s => {
          if (config.footer.excludeMainSponsors && mainIds.has(s.id)) return false;
          if (excluded.has(s.id)) return false;
          const t = mainIds.has(s.id) ? 'presenting' : effectiveTierOf(s);
          return config.footer.visibleTiers[t] !== false;
        })
        .map(s => (mainIds.has(s.id) ? { ...s, tier: 'presenting' as const, sizeOverride: undefined } : s))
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

  // Each tier gets its own rows. A tier starts at its public-page slot count (Platinum 2, Gold 3, Silver 4,
  // Bronze 5, Partner 6 a row) and all tiers widen together until the block fits; we keep whichever option
  // gives the logos the most room. Rows are filled evenly (4-4-3, never 4-4-2-1), so there's no lone tile.
  // 'Strong' spreads the lower tiers thinner; 'Equal' puts everyone in one even grid
  const BASE_COLS: Record<SponsorTierLevel, number> =
    config.tierCurve === 'tiered-strong'
      ? { presenting: 2, platinum: 2, gold: 3, silver: 5, bronze: 6, partner: 7 }
      : { presenting: 2, platinum: 2, gold: 3, silver: 4, bronze: 5, partner: 6 };
  const groups =
    config.tierCurve === 'uniform'
      ? [measuredItems]
      : SPONSOR_TIER_ORDER.map(t => measuredItems.filter(i => i.tier === t)).filter(g => g.length > 0);
  const availBodyH = Math.max(24 * scale, maxHeight - headingH);
  const tileAspect = 1.7 / density; // tiles stop getting taller at this width:height
  const logoRatio = 2.2; // typical wide logo; only used to compare options
  const logoShare = showNameCaption ? 0.72 : 0.84;
  const slotW = (cols: number) => Math.floor((availWidth - gapX * (cols - 1)) / cols);

  type Tile = { it: SponsorLayoutItem; w: number; h: number };
  type Option = { score: number; shrink: number; gapY: number; rows: Tile[][] };
  const consider = (rowsOf: Tile[][]) => {
    const rowsH = rowsOf.reduce((n, r) => n + Math.max(...r.map(t => t.h)), 0);
    const optGapY = Math.max(Math.round(4 * scale), Math.min(gapY, Math.floor((availBodyH * 0.08) / Math.max(1, rowsOf.length - 1))));
    const shrink = Math.min(1, (availBodyH - optGapY * (rowsOf.length - 1)) / rowsH);
    const score = rowsOf.flat().reduce((sum, t) => {
      const lw = Math.min(t.w * 0.9, t.h * shrink * logoShare * logoRatio);
      return sum + lw * (lw / logoRatio);
    }, 0);
    if (!best || score > best.score * 1.02) best = { score, shrink, gapY: optGapY, rows: rowsOf };
  };
  let best = null as Option | null;
  for (let bump = 0; bump <= 6; bump++) {
    let prevW = Infinity;
    const gs = groups.map(items => {
      const base = config.tierCurve === 'uniform' ? 3 : BASE_COLS[items[0].tier];
      const cols = Math.min(items.length, base + bump);
      const rows = Math.ceil(items.length / cols);
      const w = Math.min(prevW, slotW(Math.max(Math.ceil(items.length / rows), base + bump)));
      prevW = w;
      return { rows, tiles: items.map(it => ({ it, w, h: w / tileAspect })) };
    });

    // a) each tier on its own rows, filled evenly (4-4-3, never 4-4-2-1)
    const grouped: Tile[][] = [];
    for (const g of gs) {
      const per = Math.floor(g.tiles.length / g.rows);
      const extra = g.tiles.length % g.rows;
      let at = 0;
      for (let r = 0; r < g.rows; r++) {
        const n = per + (r < extra ? 1 : 0);
        grouped.push(g.tiles.slice(at, at + n));
        at += n;
      }
    }
    consider(grouped);

    // b) tiers share rows (helps when several tiers each have only a sponsor or two)
    if (gs.length > 1) {
      const flow: Tile[][] = [];
      let usedW = 0;
      for (const t of gs.flatMap(g => g.tiles)) {
        const last = flow[flow.length - 1];
        if (last && usedW + gapX + t.w <= availWidth) {
          last.push(t);
          usedW += gapX + t.w;
        } else {
          flow.push([t]);
          usedW = t.w;
        }
      }
      const lastRow = flow[flow.length - 1];
      const prevRow = flow[flow.length - 2];
      if (prevRow && lastRow.length === 1 && prevRow.length >= 3) lastRow.unshift(prevRow.pop()!);
      consider(flow);
    }
  }

  const rows: SponsorLayoutRow[] = best!.rows.map(r => {
    const items = r.map(({ it, w, h: rawH }) => {
      const h = Math.max(Math.round(18 * scale), Math.floor(rawH * best!.shrink));
      const ratio = it.tileH > 0 ? h / it.tileH : 1;
      return {
        ...it,
        tileW: w,
        tileH: h,
        logoH: Math.max(Math.round(14 * scale), Math.round(it.logoH * ratio)),
        fontSize: Math.max(Math.round(7.5 * scale), Math.round(it.fontSize * Math.min(1.25, ratio))),
      };
    });
    return { rowH: Math.max(...items.map(i => i.tileH)), items };
  });

  const finalGapY = best!.gapY;
  const compression = best!.shrink;
  const totalH = headingH + rows.reduce((sum, r) => sum + r.rowH, 0) + Math.max(0, rows.length - 1) * finalGapY;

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
 * First and last index holding the logo, skipping stray specks: small blobs (under 1.5% of the ink)
 * cut off from the rest by a clear gap (over 4% of the size), like a dust mark in a scanned logo.
 */
export function inkBounds(ink: number[]): [number, number] {
  const n = ink.length;
  const total = ink.reduce((a, b) => a + b, 0);
  if (!total) return [n, -1];
  const minGap = Math.max(3, Math.round(n * 0.04));
  const runs: { from: number; to: number; sum: number }[] = [];
  for (let i = 0; i < n; i++) {
    if (!ink[i]) continue;
    const last = runs[runs.length - 1];
    if (last && i - last.to <= minGap) {
      last.to = i;
      last.sum += ink[i];
    } else runs.push({ from: i, to: i, sum: ink[i] });
  }
  const kept = runs.filter(r => r.sum >= total * 0.015);
  const use = kept.length ? kept : runs;
  return [use[0].from, use[use.length - 1].to];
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
    // Near-white (JPEG noise, off-white paper) counts as background
    const colInk = new Array<number>(w).fill(0);
    const rowInk = new Array<number>(h).fill(0);
    for (let y = 0; y < h; y++) {
      for (let i = 0; i < w; i++) {
        const p = (y * w + i) * 4;
        if (d[p + 3] < 16 || (d[p] > 232 && d[p + 1] > 232 && d[p + 2] > 232)) continue;
        colInk[i]++;
        rowInk[y]++;
      }
    }
    const [left, right] = inkBounds(colInk);
    const [top, bottom] = inkBounds(rowInk);
    if (right < 0 || bottom < 0) return img;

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

export interface SponsorLogoProcessOptions {
  removeLogoBg?: boolean;
  logoBgTolerance?: number;
  logoBgRemoveInterior?: boolean;
}

/**
 * Removes solid rectangular backgrounds (white, off-white, or colored) from a sponsor logo
 * by sampling its corners and knocking out matching background pixels with soft anti-aliased
 * edge feathering, then trimming excess transparent margins at full resolution.
 */
export function removeSponsorLogoBackground(
  img: HTMLImageElement | HTMLCanvasElement,
  tolerance = 34,
  removeInterior = true,
): HTMLImageElement | HTMLCanvasElement {
  try {
    const natW = 'naturalWidth' in img ? img.naturalWidth : img.width;
    const natH = 'naturalHeight' in img ? img.naturalHeight : img.height;
    if (!natW || !natH) return img;

    const maxSide = 1600;
    const sc = Math.min(1, maxSide / Math.max(natW, natH));
    const w = Math.max(1, Math.round(natW * sc));
    const h = Math.max(1, Math.round(natH * sc));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return img;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);

    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;

    // Sample the 4 corners to detect a solid opaque background
    const corners = [0, (w - 1) * 4, ((h - 1) * w) * 4, ((h - 1) * w + (w - 1)) * 4];
    let br = 0, bg = 0, bb = 0, count = 0;
    for (const idx of corners) {
      if (d[idx + 3] > 200) {
        br += d[idx];
        bg += d[idx + 1];
        bb += d[idx + 2];
        count++;
      }
    }
    if (!count) return img; // Already transparent corners
    br /= count;
    bg /= count;
    bb /= count;

    const tol = Math.max(8, Math.min(85, tolerance));
    const tolSq = tol * tol * 3;
    const featherSq = (tol + 22) * (tol + 22) * 3;
    const distSq = (idx: number) => {
      const dr = d[idx] - br;
      const dg = d[idx + 1] - bg;
      const db = d[idx + 2] - bb;
      return dr * dr + dg * dg + db * db;
    };

    if (removeInterior) {
      for (let i = 0; i < w * h; i++) {
        const idx = i * 4;
        if (d[idx + 3] === 0) continue;
        const ds = distSq(idx);
        if (ds <= tolSq) {
          d[idx + 3] = 0;
        } else if (ds < featherSq) {
          const t = (Math.sqrt(ds) - Math.sqrt(tolSq)) / (Math.sqrt(featherSq) - Math.sqrt(tolSq));
          d[idx + 3] = Math.round(d[idx + 3] * Math.min(1, Math.max(0, t)));
        }
      }
    } else {
      const visited = new Uint8Array(w * h);
      const queue = new Int32Array(w * h);
      let qh = 0, qt = 0;
      const push = (x: number, y: number) => {
        const pos = y * w + x;
        if (visited[pos]) return;
        if (distSq(pos * 4) <= tolSq) {
          visited[pos] = 1;
          queue[qt++] = pos;
        }
      };
      for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
      for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
      while (qh < qt) {
        const pos = queue[qh++];
        const x = pos % w;
        const y = (pos / w) | 0;
        d[pos * 4 + 3] = 0;
        if (x > 0) push(x - 1, y);
        if (x < w - 1) push(x + 1, y);
        if (y > 0) push(x, y - 1);
        if (y < h - 1) push(x, y + 1);
      }
      // Soft 1px anti-alias feather on boundary pixels
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const pos = y * w + x;
          if (visited[pos]) continue;
          if (visited[pos - 1] || visited[pos + 1] || visited[pos - w] || visited[pos + w]) {
            const ds = distSq(pos * 4);
            if (ds < featherSq) {
              const t = (Math.sqrt(ds) - Math.sqrt(tolSq)) / (Math.sqrt(featherSq) - Math.sqrt(tolSq));
              d[pos * 4 + 3] = Math.round(d[pos * 4 + 3] * Math.min(1, Math.max(0, t)));
            }
          }
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);

    // Trim transparent margins cleanly after cutout
    let left = w, top = h, right = -1, bottom = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (d[(y * w + x) * 4 + 3] > 16) {
          if (x < left) left = x;
          if (x > right) right = x;
          if (y < top) top = y;
          if (y > bottom) bottom = y;
        }
      }
    }
    if (right < 0) return img;
    const pad = Math.round(Math.max(right - left, bottom - top) * 0.04);
    const sx = Math.max(0, left - pad);
    const sy = Math.max(0, top - pad);
    const sw = Math.min(w, right + pad + 1) - sx;
    const sh = Math.min(h, bottom + pad + 1) - sy;
    if (sw >= w * 0.96 && sh >= h * 0.96) return c;
    const out = document.createElement('canvas');
    out.width = sw;
    out.height = sh;
    out.getContext('2d')?.drawImage(c, sx, sy, sw, sh, 0, 0, sw, sh);
    return out;
  } catch {
    return img;
  }
}

/** Tints a cutout sponsor logo into a single clean broadcast color (e.g. pure white or dark ink). */
export function tintLogoMonochrome(
  img: HTMLImageElement | HTMLCanvasElement,
  color: string,
): HTMLCanvasElement {
  const iw = 'naturalWidth' in img ? img.naturalWidth : img.width;
  const ih = 'naturalHeight' in img ? img.naturalHeight : img.height;
  const out = document.createElement('canvas');
  out.width = Math.max(1, iw);
  out.height = Math.max(1, ih);
  const g = out.getContext('2d');
  if (!g) return out;
  g.drawImage(img, 0, 0, out.width, out.height);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color;
  g.fillRect(0, 0, out.width, out.height);
  g.globalCompositeOperation = 'source-over';
  return out;
}

export async function loadGraphicSponsors(
  sponsors: GraphicSponsor[],
  max = 16,
  opts?: SponsorLogoProcessOptions,
): Promise<Map<string, LoadedGraphicSponsor>> {
  const map = new Map<string, LoadedGraphicSponsor>();
  await Promise.all(
    sponsors.slice(0, max).map(async s => {
      const raw = s.logoUrl ? await loadCorsImage(s.logoUrl) : null;
      let img: HTMLImageElement | HTMLCanvasElement | null = raw ? trimLogoMargins(raw) : null;
      if (img && opts?.removeLogoBg) {
        img = removeSponsorLogoBackground(
          img,
          opts.logoBgTolerance ?? 34,
          opts.logoBgRemoveInterior !== false,
        );
      }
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
      const stageR = Math.min(6 * scale, stageH / 4);
      const blendOn = Boolean(config.blendSponsorLogos);
      const blendStyle = config.sponsorLogoBlendStyle ?? 'soft-glass';
      const isLight = theme.mode === 'light';

      let drawImg: HTMLImageElement | HTMLCanvasElement = img;
      if (blendOn && blendStyle === 'monochrome') {
        const cutout = config.removeLogoBg
          ? img
          : removeSponsorLogoBackground(img, config.logoBgTolerance ?? 34, config.logoBgRemoveInterior !== false);
        drawImg = tintLogoMonochrome(cutout, isLight ? '#0F172A' : '#FFFFFF');
      }

      ctx.save();
      if (!blendOn) {
        // Default crisp white logo backing
        drawRoundRect(ctx, stageX, stageY, stageW, stageH, stageR);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
      } else if (blendStyle === 'soft-glass') {
        drawRoundRect(ctx, stageX, stageY, stageW, stageH, stageR);
        ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.05)' : 'rgba(255, 255, 255, 0.11)';
        ctx.fill();
        ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.18)';
        ctx.lineWidth = Math.max(1, 1.2 * scale);
        ctx.stroke();
      } else if (blendStyle === 'seamless') {
        if (!isLight) {
          const halo = ctx.createRadialGradient(
            stageX + stageW / 2,
            stageY + stageH / 2,
            4,
            stageX + stageW / 2,
            stageY + stageH / 2,
            Math.max(stageW, stageH) * 0.56,
          );
          halo.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
          halo.addColorStop(0.65, 'rgba(255, 255, 255, 0.06)');
          halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = halo;
          ctx.fillRect(stageX, stageY, stageW, stageH);
        }
      } else if (blendStyle === 'monochrome') {
        drawRoundRect(ctx, stageX, stageY, stageW, stageH, stageR);
        ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.04)' : 'rgba(255, 255, 255, 0.05)';
        ctx.fill();
      }

      const innerPad = config.logoFit === 'fill' ? 0 : Math.max(2, Math.round(stageH * 0.04));
      if (blendOn && !isLight && (blendStyle === 'soft-glass' || blendStyle === 'seamless')) {
        ctx.shadowColor = 'rgba(255, 255, 255, 0.40)';
        ctx.shadowBlur = Math.round(12 * scale);
      }
      drawLogoInBox(
        ctx,
        drawImg,
        { x: stageX + innerPad, y: stageY + innerPad, w: stageW - innerPad * 2, h: stageH - innerPad * 2 },
        config.logoFit,
        config.logoZoom,
        { x: stageX, y: stageY, w: stageW, h: stageH, r: stageR },
      );
      ctx.restore();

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
    const blendOn = Boolean(config.blendSponsorLogos);
    const blendStyle = config.sponsorLogoBlendStyle ?? 'soft-glass';
    const isLight = theme.mode === 'light';

    // Tile surface: crisp white by default, or blended glass / seamless / monochrome when enabled
    if (!blendOn) {
      drawRoundRect(ctx, x, y, w, h, radius);
      ctx.fillStyle = theme.tileBg;
      ctx.fill();
      if (isLight) {
        ctx.strokeStyle = theme.tileBorder;
        ctx.lineWidth = Math.max(1, 2 * scale);
        ctx.stroke();
      }
    } else if (blendStyle === 'soft-glass') {
      drawRoundRect(ctx, x, y, w, h, radius);
      ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.05)' : 'rgba(255, 255, 255, 0.11)';
      ctx.fill();
      ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = Math.max(1, 1.5 * scale);
      ctx.stroke();
    } else if (blendStyle === 'monochrome') {
      drawRoundRect(ctx, x, y, w, h, radius);
      ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.04)' : 'rgba(255, 255, 255, 0.06)';
      ctx.fill();
    }
    const railH = config.showTierRails && !(blendOn && blendStyle === 'seamless') ? Math.max(2.5, 3 * scale) : 0;
    if (railH > 0) {
      ctx.fillStyle = railColor;
      ctx.fillRect(x + radius * 0.5, y + h - railH, w - radius, railH);
    }

    let contentTop = y + pad * 0.4;
    if (showTierTop) {
      const tileTierColor = blendOn
        ? tierTextColor
        : tier === 'platinum'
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
      let drawImg: HTMLImageElement | HTMLCanvasElement = img;
      if (blendOn && blendStyle === 'monochrome') {
        const cutout = config.removeLogoBg
          ? img
          : removeSponsorLogoBackground(img, config.logoBgTolerance ?? 34, config.logoBgRemoveInterior !== false);
        drawImg = tintLogoMonochrome(cutout, isLight ? '#0F172A' : '#FFFFFF');
      }
      ctx.save();
      if (blendOn && blendStyle === 'seamless' && !isLight) {
        const halo = ctx.createRadialGradient(
          x + w / 2,
          contentTop + bodyH / 2,
          4,
          x + w / 2,
          contentTop + bodyH / 2,
          Math.max(w, bodyH) * 0.56,
        );
        halo.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
        halo.addColorStop(0.65, 'rgba(255, 255, 255, 0.06)');
        halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = halo;
        ctx.fillRect(x, contentTop, w, bodyH);
      }
      if (blendOn && !isLight && (blendStyle === 'soft-glass' || blendStyle === 'seamless')) {
        ctx.shadowColor = 'rgba(255, 255, 255, 0.40)';
        ctx.shadowBlur = Math.round(12 * scale);
      }
      const fillTile = config.logoFit === 'fill';
      drawLogoInBox(
        ctx,
        drawImg,
        fillTile ? { x, y: contentTop, w, h: y + h - railH - contentTop } : { x: x + pad, y: contentTop, w: w - pad * 2, h: bodyH },
        config.logoFit,
        config.logoZoom,
        { x, y: contentTop, w, h: y + h - railH - contentTop, r: fillTile ? 0 : radius },
      );
      ctx.restore();
    } else if (name) {
      const wrapped = wrapCanvasText(ctx, name.toUpperCase(), w - pad * 2, fontWeight, Math.round(fontSize * 1.08), Math.max(8, Math.round(9 * scale)), fonts.heading, 3);
      const blockH = wrapped.lines.length * wrapped.lineHeight;
      const firstY = contentTop + bodyH / 2 - blockH / 2 + wrapped.lineHeight / 2;
      ctx.fillStyle = blendOn ? theme.footerInk : theme.tileInk;
      ctx.font = `${fontWeight} ${wrapped.fontSize}px ${fonts.heading}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      wrapped.lines.forEach((line, li) => {
        ctx.fillText(line, x + w / 2, firstY + li * wrapped.lineHeight);
      });
    }
  } else {
    // 'minimal': 90% logo / 10% name when showSponsorName is enabled; 100% logo when disabled
    const blendOn = Boolean(config.blendSponsorLogos);
    const blendStyle = config.sponsorLogoBlendStyle ?? 'soft-glass';
    const isLight = theme.mode === 'light';
    let contentTop = y + pad * 0.3;
    if (showTierTop) {
      drawTierMicroLabel(contentTop, tierTextColor);
      contentTop += tierBandH + Math.round(1.5 * scale);
    }
    const remH = Math.max(18 * scale, y + h - contentTop);
    if (img) {
      let drawImg: HTMLImageElement | HTMLCanvasElement = img;
      if (blendOn && blendStyle === 'monochrome') {
        const cutout = config.removeLogoBg
          ? img
          : removeSponsorLogoBackground(img, config.logoBgTolerance ?? 34, config.logoBgRemoveInterior !== false);
        drawImg = tintLogoMonochrome(cutout, isLight ? '#0F172A' : '#FFFFFF');
      }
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
      ctx.save();
      if (blendOn && !isLight && (blendStyle === 'soft-glass' || blendStyle === 'seamless')) {
        ctx.shadowColor = 'rgba(255, 255, 255, 0.40)';
        ctx.shadowBlur = Math.round(12 * scale);
      }
      const boxY = contentTop + (remH - textAreaH - imgBoxH) / 2;
      drawLogoInBox(ctx, drawImg, { x: x + pad / 2, y: boxY, w: w - pad, h: imgBoxH }, config.logoFit, config.logoZoom);
      ctx.restore();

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
