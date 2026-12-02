'use client';

// The Season review's "season in numbers" card (X6), composed via the modular 3-section engine:
// 1. Top Section: Club logo, name, Season title, subtitle, main sponsor
// 2. Content Section: 2x2 stats grid, cup highlight, award line
// 3. Bottom Section: Tiered sponsors, optional QR, itsfootball.club vector branding
import {
  composeGraphic,
  createGraphicTheme,
  defaultGraphicConfig,
  drawRoundRect,
  ellipsizeCanvasText,
  fitCanvasText,
  legacySponsorsToGraphic,
  mergeGraphicConfig,
  type DeepPartial,
  type GraphicSectionConfig,
  type GraphicSponsor,
  type QrData,
} from '@/lib/graphics';
import { hex, mixWhite, type CardSponsor } from '@/lib/share-card';
import type { PitchView } from '@/lib/season-review';

export type SeasonCardFormat = 'story' | 'post';

export interface SeasonCardInput {
  club: { name: string; logo_url?: string | null; primary_color?: string | null; secondary_color?: string | null };
  season: string;
  /** "The whole club, in numbers" or the team's name */
  subtitle: string;
  card: PitchView['card'];
  /** The season's sponsors, highest tier first */
  sponsors: CardSponsor[];
  graphicSponsors?: GraphicSponsor[];
  site: string;
  qr?: QrData | null;
  sectionConfig?: DeepPartial<GraphicSectionConfig>;
}

const deep = (c: string, k: number) => {
  const n = parseInt(c.slice(1), 16);
  return `rgb(${Math.round(((n >> 16) & 255) * k)}, ${Math.round(((n >> 8) & 255) * k)}, ${Math.round((n & 255) * k)})`;
};

export async function drawSeasonCard(i: SeasonCardInput, format: SeasonCardFormat): Promise<Blob> {
  const story = format === 'story';
  const sponsors = i.graphicSponsors ?? legacySponsorsToGraphic(i.sponsors);

  const config = mergeGraphicConfig(
    defaultGraphicConfig({
      header: {
        mainSponsorStyle: 'logo-and-name',
        showDivider: true,
      },
      footer: {
        sponsorsHeading: 'THANK YOU TO OUR SPONSORS',
        sponsorStyle: 'logo-tile',
        showSponsors: sponsors.length > 0,
        showQr: Boolean(i.qr?.canvas || i.qr?.dataUrl),
        surface: 'glass-bar',
      },
    }),
    i.sectionConfig,
  );

  const primary = hex(config.colors.primary || i.club.primary_color || undefined, '#10B981');
  const secondary = hex(config.colors.secondary || i.club.secondary_color || undefined, '#0F172A');
  const accent = hex(config.colors.accent || undefined, mixWhite(primary, 0.72));

  const theme = createGraphicTheme({
    mode: 'dark',
    primary,
    secondary,
    accent,
  });

  return composeGraphic({
    format,
    theme,
    config,
    header: {
      clubName: i.club.name,
      clubLogoUrl: i.club.logo_url,
      title: `SEASON ${i.season}`,
      subtitle: i.subtitle,
      tag: 'SEASON REVIEW',
      sponsors,
    },
    footer: {
      sponsors,
      qr: i.qr ?? null,
      clubLink: i.site,
      clubName: i.club.name,
    },
    backdrop: (ctx, W, H) => {
      const g = ctx.createLinearGradient(0, 0, W * 0.5, H);
      g.addColorStop(0, deep(primary, 0.9));
      g.addColorStop(0.55, deep(primary, 0.5));
      g.addColorStop(1, deep(secondary === primary ? '#0F172A' : secondary, 0.55));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      // Thin diagonal kit stripes
      ctx.save();
      ctx.globalAlpha = 0.05;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 6;
      for (let x = -H; x < W + H; x += 70) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + H * 0.45, H);
        ctx.stroke();
      }
      ctx.restore();
    },
    renderContent: (ctx, rect, { fonts }) => {
      const gap = 22;
      const figs = i.card.figures.slice(0, 4);
      const figRows = Math.max(1, Math.ceil(figs.length / 2));
      const hasCup = Boolean(i.card.cup);
      const hasAward = Boolean(i.card.award);

      // Compute balanced heights so everything fits inside rect cleanly even at high bottom sponsor %
      const baseCupH = hasCup ? (story ? 136 : 112) : 0;
      const baseAwardH = hasAward ? (i.card.awardSub ? 110 : 68) : 0;
      const baseExtraH = (hasCup ? baseCupH + 24 : 0) + (hasAward ? baseAwardH + 16 : 0);
      const minGridH = figRows * 92 + (figRows - 1) * gap;
      const fitScale = minGridH + baseExtraH > rect.h ? Math.max(0.55, rect.h / (minGridH + baseExtraH)) : 1;
      const cupH = Math.round(baseCupH * fitScale);
      const awardH = Math.round(baseAwardH * fitScale);
      const extraH = (hasCup ? cupH + Math.round(24 * fitScale) : 0) + (hasAward ? awardH + Math.round(16 * fitScale) : 0);
      const availForGrid = Math.max(80, rect.h - extraH);
      const th = Math.max(56, Math.min(story ? 220 : 176, Math.floor((availForGrid - gap * (figRows - 1)) / figRows)));
      const tw = (rect.w - gap) / 2;

      const totalBlockH = figRows * th + (figRows - 1) * gap + extraH;
      let y = rect.y + Math.max(0, (rect.h - totalBlockH) / 2);

      // 2x2 glass stat tiles
      figs.forEach(([value, label], k) => {
        const x = rect.x + (k % 2) * (tw + gap);
        const ty = y + Math.floor(k / 2) * (th + gap);
        drawRoundRect(ctx, x, ty, tw, th, 28);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        fitCanvasText(ctx, value, 800, Math.min(110, Math.round(th * 0.52)), tw - 56, fonts.heading, 36);
        ctx.fillText(value, x + 28, ty + th * 0.58);

        ctx.font = `600 ${Math.min(32, Math.round(th * 0.17))}px ${fonts.body}`;
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillText(ellipsizeCanvasText(ctx, label, tw - 56), x + 28, ty + th * 0.84);
      });
      y += figRows * (th + gap);

      // Cup achievement pill
      if (i.card.cup) {
        drawRoundRect(ctx, rect.x, y, rect.w, cupH, 28);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        const r = story ? 36 : 30;
        ctx.beginPath();
        ctx.arc(rect.x + 28 + r, y + cupH / 2, r, 0, Math.PI * 2);
        ctx.fillStyle = '#D4A017';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(rect.x + 28 + r, y + cupH / 2, r * 0.62, 0, Math.PI * 2);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 4;
        ctx.stroke();

        ctx.fillStyle = '#0F172A';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        fitCanvasText(ctx, i.card.cup, 800, story ? 42 : 36, rect.w - 150, fonts.heading, 22);
        ctx.fillText(ellipsizeCanvasText(ctx, i.card.cup, rect.w - 150), rect.x + 122, y + (i.card.cupSub ? cupH * 0.48 : cupH * 0.6));
        if (i.card.cupSub) {
          ctx.fillStyle = '#64748B';
          ctx.font = `600 ${story ? 28 : 24}px ${fonts.body}`;
          ctx.fillText(ellipsizeCanvasText(ctx, i.card.cupSub, rect.w - 150), rect.x + 122, y + cupH * 0.78);
        }
        y += cupH + 24;
      }

      // Award highlight
      if (i.card.award) {
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        fitCanvasText(ctx, i.card.award, 800, story ? 50 : 42, rect.w, fonts.heading, 26);
        ctx.fillText(ellipsizeCanvasText(ctx, i.card.award, rect.w), rect.x, y + 46);
        if (i.card.awardSub) {
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.font = `600 ${story ? 30 : 26}px ${fonts.body}`;
          ctx.fillText(ellipsizeCanvasText(ctx, i.card.awardSub, rect.w), rect.x, y + 90);
        }
      }
    },
  });
}
