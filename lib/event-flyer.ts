'use client';

import { DATE_LOCALE } from '@/lib/dates';
import {
  composeGraphic,
  createGraphicTheme,
  defaultGraphicConfig,
  drawRoundRect,
  ellipsizeCanvasText,
  fitCanvasText,
  legacySponsorsToGraphic,
  mergeGraphicConfig,
  resolveGraphicColors,
  setTracking,
  type DeepPartial,
  type GraphicSectionConfig,
  type GraphicSponsor,
} from '@/lib/graphics';
import { drawCover, hex, loadImage } from '@/lib/share-card';
import type { Club, ClubEvent, EventCategory } from '@/lib/supabase/types';

// The flyer maker in Admin > Events: modular 3-section event flyer (Top Header, Content Body,
// Bottom Tiered Sponsors + QR + itsfootball.club Branding). Paper sizes share one A-series shape
// (printed to fit A5, A4 or A3); Story and Post are for socials.

export type FlyerSize = 'paper' | 'story' | 'post';
export const FLYER_SIZES: Record<FlyerSize, { w: number; h: number }> = {
  paper: { w: 1754, h: 2480 }, // A-series, 300dpi at A5 and 150dpi at A3
  story: { w: 1080, h: 1920 },
  post: { w: 1080, h: 1350 },
};

const CATEGORY_LABEL: Record<EventCategory, string> = {
  match: 'Match day',
  training: 'Training',
  social: 'Social event',
  agm: 'AGM',
  trial: 'Trials',
  tournament: 'Tournament',
};

const INK = '#0F172A';
const MUTED = '#64748B';

export interface FlyerOptions {
  size: FlyerSize;
  /** "$25" when ticket prices are on the flyer */
  price?: string;
  /** The QR (a drawn QR canvas) and the address printed beside it */
  qr?: { canvas: HTMLCanvasElement; link: string; ticketed: boolean };
  sponsors?: { src?: string; name: string; tier?: string; id?: string }[];
  graphicSponsors?: GraphicSponsor[];
  /** A photo behind the title band, from the admin's device */
  photo?: string;
  /** Detailed per-section configuration (Top / Content / Bottom) */
  sectionConfig?: DeepPartial<GraphicSectionConfig>;
}

const deepen = (c: string, k: number) => {
  const n = parseInt(c.slice(1), 16);
  const to = [11, 21, 48];
  const ch = (v: number, i: number) => Math.round(v + (to[i] - v) * k);
  return `rgb(${ch((n >> 16) & 255, 0)}, ${ch((n >> 8) & 255, 1)}, ${ch(n & 255, 2)})`;
};

/** "Friday 21 November · 7:00 pm", with the finish time when it ends the same day */
export function flyerWhen(event: Pick<ClubEvent, 'start_time' | 'end_time'>): string {
  const start = new Date(event.start_time);
  const time = (d: Date) => d.toLocaleTimeString(DATE_LOCALE, { hour: 'numeric', minute: '2-digit' });
  const day = start.toLocaleDateString(DATE_LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
  const end = event.end_time ? new Date(event.end_time) : null;
  const sameDay = end && !isNaN(end.getTime()) && end > start && end.toDateString() === start.toDateString();
  return `${day} · ${time(start)}${sameDay ? ` to ${time(end)}` : ''}`;
}

export async function drawEventFlyer(
  event: ClubEvent,
  club: Pick<Club, 'name' | 'logo_url' | 'primary_color'>,
  opts: FlyerOptions,
): Promise<Blob> {
  const resolvedColors = resolveGraphicColors(opts.sectionConfig?.colors, {
    primary: club.primary_color || '#2563EB',
    secondary: (club as { secondary_color?: string | null }).secondary_color || '#0F172A',
    accent: (club as { accent_color?: string | null }).accent_color || '#F59E0B',
  });
  const primary = hex(resolvedColors.primary, '#2563EB');
  const photoImg = opts.photo ? await loadImage(opts.photo) : null;
  const sponsors: GraphicSponsor[] = opts.graphicSponsors ?? legacySponsorsToGraphic(opts.sponsors);

  const config = mergeGraphicConfig(
    defaultGraphicConfig({
      header: {
        logoFrame: 'tile',
        surface: 'tinted-band',
        showDivider: false,
        mainSponsorStyle: 'logo-and-name',
      },
      footer: {
        sponsorsHeading: 'THIS EVENT IS SUPPORTED BY',
        sponsorStyle: 'logo-tile',
        showSponsors: sponsors.length > 0,
        showQr: Boolean(opts.qr?.canvas),
        qrCtaLine1: opts.qr?.ticketed ? 'Scan for' : 'Scan for',
        qrCtaLine2: opts.qr?.ticketed ? 'tickets' : 'event info',
        surface: 'solid-bar',
        showTopAccent: true,
      },
    }),
    opts.sectionConfig,
  );

  // Light print/editorial theme for the body & footer, with deep tinted band for the header
  const baseLight = createGraphicTheme({
    mode: 'light',
    primary,
    secondary: resolvedColors.secondary,
    accent: opts.sectionConfig?.colors?.accent ? resolvedColors.accent : primary,
  });
  const headerTheme = {
    ...baseLight,
    // Header sits on a deep club-colour/photo band so ink is crisp white
    ink: config.header.surface === 'tinted-band' ? '#FFFFFF' : baseLight.ink,
    muted: config.header.surface === 'tinted-band' ? 'rgba(255, 255, 255, 0.85)' : baseLight.muted,
    tagBg: config.header.surface === 'tinted-band' ? 'rgba(255, 255, 255, 0.2)' : baseLight.tagBg,
    tagInk: config.header.surface === 'tinted-band' ? '#FFFFFF' : baseLight.tagInk,
  };

  return composeGraphic({
    format: opts.size,
    theme: headerTheme,
    config,
    header: {
      clubName: club.name,
      clubLogoUrl: club.logo_url,
      title: event.title,
      tag: CATEGORY_LABEL[event.category]?.toUpperCase() || 'EVENT',
      sponsors,
    },
    footer: {
      sponsors,
      qr: opts.qr
        ? {
            canvas: opts.qr.canvas,
            url: opts.qr.link,
            ctaLine1: opts.qr.ticketed ? 'Scan for' : 'Scan for',
            ctaLine2: opts.qr.ticketed ? 'tickets' : 'event info',
          }
        : null,
      clubLink: opts.qr?.link,
      clubName: club.name,
    },
    backdrop: (ctx, W, H, layout) => {
      // Crisp white page
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, W, H);

      // Paint tinted/photo band behind Top Section when surface is tinted-band
      if (config.header.enabled && config.header.surface === 'tinted-band') {
        const bandH = layout.headerMetrics.totalH;
        if (photoImg) {
          drawCover(ctx, photoImg, 0, 0, W, bandH, 0.4);
          const tint = ctx.createLinearGradient(0, 0, 0, bandH);
          tint.addColorStop(0, deepen(primary, 0.25).replace('rgb', 'rgba').replace(')', ', 0.62)'));
          tint.addColorStop(1, deepen(primary, 0.8).replace('rgb', 'rgba').replace(')', ', 0.94)'));
          ctx.fillStyle = tint;
        } else {
          const band = ctx.createLinearGradient(0, 0, W * 0.4, bandH);
          band.addColorStop(0, primary);
          band.addColorStop(1, deepen(primary, 0.72));
          ctx.fillStyle = band;
        }
        ctx.fillRect(0, 0, W, bandH);
      }
    },
    renderContent: (ctx, rect, { scale: u, fonts }) => {
      const post = opts.size === 'post';
      const k = post ? 0.88 : 1;

      const rows: { label: string; value: string; note?: string }[] = [
        { label: 'When', value: flyerWhen(event) },
        ...(event.location ? [{ label: 'Where', value: event.location }] : []),
      ];
      if (opts.price) {
        rows.push({
          label: 'Tickets',
          value: opts.price,
          note: opts.qr ? `Scan below to buy, or visit ${opts.qr.link}` : undefined,
        });
      }

      const baseRowGap = (post ? 24 : 42) * u;
      const baseRowsH = rows.reduce(
        (acc, r, idx) =>
          acc +
          34 * k * u +
          48 * k * u +
          10 * u +
          (r.note ? 26 * k * u + 10 * u : 0) +
          (idx < rows.length - 1 ? baseRowGap : 0),
        12 * u,
      );
      const s = baseRowsH > rect.h - 12 * u ? Math.max(0.55, (rect.h - 12 * u) / baseRowsH) : 1;
      const ks = k * s;

      let top = rect.y + Math.round(12 * u * s);
      const rowGap = Math.round(baseRowGap * s);

      for (const row of rows) {
        const estRowH = Math.round(34 * ks * u) + Math.round(48 * ks * u) + Math.round(10 * u * s) + (row.note ? Math.round(26 * ks * u) + Math.round(10 * u * s) : 0);
        if (top + estRowH > rect.y + rect.h + 4) break;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = MUTED;
        ctx.font = `800 ${Math.max(12, Math.round(24 * ks * u))}px ${fonts.body}`;
        setTracking(ctx, 5 * u * s);
        ctx.fillText(row.label.toUpperCase(), rect.x, top);
        setTracking(ctx, 0);

        ctx.fillStyle = INK;
        const valSize = fitCanvasText(
          ctx,
          row.value,
          800,
          Math.max(18, Math.round(48 * ks * u)),
          rect.w,
          fonts.heading,
          Math.max(14, Math.round(26 * u * s)),
        );
        ctx.fillText(ellipsizeCanvasText(ctx, row.value, rect.w), rect.x, top + Math.round(34 * ks * u));
        top += Math.round(34 * ks * u) + valSize + Math.round(10 * u * s);

        if (row.note && top + Math.round(20 * ks * u) <= rect.y + rect.h) {
          ctx.fillStyle = MUTED;
          const noteSize = fitCanvasText(
            ctx,
            row.note,
            500,
            Math.max(12, Math.round(26 * ks * u)),
            rect.w,
            fonts.body,
            Math.max(11, Math.round(16 * u * s)),
          );
          ctx.fillText(ellipsizeCanvasText(ctx, row.note, rect.w), rect.x, top);
          top += noteSize + Math.round(10 * u * s);
        }
        top += rowGap;
      }

      // Event description inside remaining ContentRect space
      const about = (event.description || '').replace(/\s+/g, ' ').trim();
      const remainingH = rect.y + rect.h - top;
      const descPad = Math.round(24 * u * s);
      const descFontSize = Math.max(15, Math.round(32 * ks * u));
      const descLineH = Math.round(descFontSize * 1.45);
      if (about && remainingH >= descPad * 2 + descLineH) {
        // Subtle editorial card for description
        ctx.font = `500 ${descFontSize}px ${fonts.body}`;
        const lines: string[] = [];
        for (const word of about.split(' ')) {
          const last = lines[lines.length - 1];
          if (last !== undefined && ctx.measureText(`${last} ${word}`).width <= rect.w - descPad * 2) {
            lines[lines.length - 1] = `${last} ${word}`;
          } else {
            lines.push(word);
          }
        }
        const maxLines = Math.max(1, Math.floor((remainingH - descPad * 2) / descLineH));
        const shown = lines.slice(0, maxLines);
        if (lines.length > maxLines && shown.length) {
          shown[shown.length - 1] = ellipsizeCanvasText(ctx, `${shown[shown.length - 1]}…`, rect.w - descPad * 2);
        }
        const boxH = Math.min(remainingH, shown.length * descLineH + descPad * 2);
        drawRoundRect(ctx, rect.x, top, rect.w, boxH, Math.round(20 * u * s));
        ctx.fillStyle = '#F8FAFC';
        ctx.fill();
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = Math.max(1, Math.round(2 * u));
        ctx.stroke();

        ctx.fillStyle = '#334155';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        shown.forEach((line, idx) => {
          ctx.fillText(line, rect.x + descPad, top + descPad + idx * descLineH);
        });
      }
    },
  });
}
