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
      const figs = i.card.figures.slice(0, 4);
      const figRows = Math.max(1, Math.ceil(figs.length / 2));
      const hasCup = Boolean(i.card.cup);
      const hasAward = Boolean(i.card.award);

      // Compute balanced heights so everything fits inside rect cleanly even at high bottom sponsor %
      const baseGap = 22;
      const baseCupH = hasCup ? (story ? 136 : 112) : 0;
      const baseAwardH = hasAward ? (i.card.awardSub ? 104 : 62) : 0;
      const baseAfterGridGap = hasCup || hasAward ? 20 : 0;
      const baseCupGap = hasCup && hasAward ? 20 : 0;
      const baseExtraH = baseAfterGridGap + baseCupH + baseCupGap + baseAwardH;
      const minGridH = figRows * 88 + (figRows - 1) * baseGap;
      const fitScale = minGridH + baseExtraH > rect.h ? Math.max(0.5, rect.h / (minGridH + baseExtraH)) : 1;

      const gap = Math.max(10, Math.round(baseGap * fitScale));
      const afterGridGap = hasCup || hasAward ? Math.max(10, Math.round(baseAfterGridGap * fitScale)) : 0;
      const cupGap = hasCup && hasAward ? Math.max(10, Math.round(baseCupGap * fitScale)) : 0;
      const cupH = Math.round(baseCupH * fitScale);
      const awardH = Math.round(baseAwardH * fitScale);
      const extraH = afterGridGap + cupH + cupGap + awardH;
      const availForGrid = Math.max(72, rect.h - extraH);
      const th = Math.max(52, Math.min(story ? 220 : 176, Math.floor((availForGrid - gap * (figRows - 1)) / figRows)));
      const tw = (rect.w - gap) / 2;

      const totalBlockH = figRows * th + (figRows - 1) * gap + extraH;
      let y = rect.y + Math.max(0, (rect.h - totalBlockH) / 2);

      // 2x2 glass stat tiles
      const tileRadius = Math.max(14, Math.round(28 * fitScale));
      figs.forEach(([value, label], k) => {
        const x = rect.x + (k % 2) * (tw + gap);
        const ty = y + Math.floor(k / 2) * (th + gap);
        drawRoundRect(ctx, x, ty, tw, th, tileRadius);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        const valMax = Math.min(110, Math.round(th * 0.52));
        const valMin = Math.min(36, Math.max(18, Math.round(th * 0.42)));
        fitCanvasText(ctx, value, 800, valMax, tw - 56, fonts.heading, valMin);
        ctx.fillText(value, x + 28, ty + th * 0.58);

        ctx.font = `600 ${Math.max(12, Math.min(32, Math.round(th * 0.18)))}px ${fonts.body}`;
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillText(ellipsizeCanvasText(ctx, label, tw - 56), x + 28, ty + th * 0.85);
      });
      y += figRows * th + (figRows - 1) * gap + afterGridGap;

      // Cup achievement pill
      if (i.card.cup) {
        drawRoundRect(ctx, rect.x, y, rect.w, cupH, tileRadius);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        const r = Math.min(story ? 36 : 30, Math.round(cupH * 0.34));
        const badgeX = rect.x + 24 + r;
        ctx.beginPath();
        ctx.arc(badgeX, y + cupH / 2, r, 0, Math.PI * 2);
        ctx.fillStyle = '#D4A017';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(badgeX, y + cupH / 2, r * 0.62, 0, Math.PI * 2);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = Math.max(2, Math.round(4 * fitScale));
        ctx.stroke();

        const cupTextX = badgeX + r + 22;
        const cupTextW = rect.x + rect.w - cupTextX - 20;
        ctx.fillStyle = '#0F172A';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        const cupMaxPx = Math.max(18, Math.round((story ? 42 : 36) * fitScale));
        const cupMinPx = Math.max(14, Math.round(22 * fitScale));
        fitCanvasText(ctx, i.card.cup, 800, cupMaxPx, cupTextW, fonts.heading, cupMinPx);
        ctx.fillText(ellipsizeCanvasText(ctx, i.card.cup, cupTextW), cupTextX, y + (i.card.cupSub ? cupH * 0.48 : cupH * 0.62));
        if (i.card.cupSub) {
          ctx.fillStyle = '#64748B';
          ctx.font = `600 ${Math.max(13, Math.round((story ? 28 : 24) * fitScale))}px ${fonts.body}`;
          ctx.fillText(ellipsizeCanvasText(ctx, i.card.cupSub, cupTextW), cupTextX, y + cupH * 0.8);
        }
        y += cupH + cupGap;
      }

      // Award highlight
      if (i.card.award) {
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        const awMaxPx = Math.max(20, Math.round((story ? 50 : 42) * fitScale));
        const awMinPx = Math.max(15, Math.round(26 * fitScale));
        fitCanvasText(ctx, i.card.award, 800, awMaxPx, rect.w, fonts.heading, awMinPx);
        ctx.fillText(ellipsizeCanvasText(ctx, i.card.award, rect.w), rect.x, y + Math.round(awardH * (i.card.awardSub ? 0.44 : 0.72)));
        if (i.card.awardSub) {
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.font = `600 ${Math.max(13, Math.round((story ? 30 : 26) * fitScale))}px ${fonts.body}`;
          ctx.fillText(ellipsizeCanvasText(ctx, i.card.awardSub, rect.w), rect.x, y + Math.round(awardH * 0.86));
        }
      }
    },
  });
}
