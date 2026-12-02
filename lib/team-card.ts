'use client';

// "How we did" graphic for one team at a hosted tournament (TX-10): composed via the modular
// 3-section graphics engine (Top Header, Content Summary, Bottom Tiered Sponsors + Branding).
import {
  composeGraphic,
  createGraphicTheme,
  defaultGraphicConfig,
  drawImageContain,
  drawRoundRect,
  ellipsizeCanvasText,
  fitCanvasText,
  mergeGraphicConfig,
  type DeepPartial,
  type GraphicSectionConfig,
  type GraphicSponsor,
  type QrData,
} from '@/lib/graphics';
import { crest, hex } from '@/lib/share-card';
import { SITE_URL } from '@/lib/slugs';
import type { TeamSummary } from '@/lib/hosted-tournaments';

export interface TeamCardInput {
  team: { name: string; logo_url?: string | null; color?: string | null };
  tournament: string;
  host: { name: string; logo_url?: string | null };
  summary: TeamSummary;
  /** Names as the public page shows them (junior names already shortened) */
  showName?: (n: string) => string;
  sponsors?: GraphicSponsor[];
  qr?: QrData | null;
  sectionConfig?: DeepPartial<GraphicSectionConfig>;
}

export async function drawTeamCard(
  canvas: HTMLCanvasElement,
  { team, tournament, host, summary: s, showName = n => n, sponsors = [], qr, sectionConfig }: TeamCardInput,
) {
  const c = hex(team.color || undefined, '#22c55e');
  const teamImg = await crest(team.logo_url || undefined);

  const config = mergeGraphicConfig(
    defaultGraphicConfig({
      header: {
        mainSponsorStyle: 'logo-and-name',
        showDivider: true,
      },
      footer: {
        sponsorsHeading: 'TOURNAMENT PARTNERS',
        sponsorStyle: 'logo-tile',
        showSponsors: sponsors.length > 0,
        showQr: Boolean(qr?.canvas || qr?.dataUrl),
        surface: 'glass-bar',
      },
    }),
    sectionConfig,
  );

  const primaryCol = config.colors.primary || c;
  const secondaryCol = config.colors.secondary || '#070B12';
  const accentCol = config.colors.accent || primaryCol;
  const theme = createGraphicTheme({ mode: 'dark', primary: primaryCol, secondary: secondaryCol, accent: accentCol });

  await composeGraphic({
    canvas,
    format: 'post',
    theme,
    config,
    header: {
      clubName: `Hosted by ${host.name}`,
      clubLogoUrl: host.logo_url,
      title: tournament,
      tag: 'TEAM SUMMARY',
      sponsors,
    },
    footer: {
      sponsors,
      qr: qr ?? null,
      clubLink: new URL(SITE_URL).host,
      clubName: host.name,
    },
    backdrop: (ctx, W, H) => {
      ctx.fillStyle = secondaryCol;
      ctx.fillRect(0, 0, W, H);
      const g = ctx.createRadialGradient(W / 2, 280, 40, W / 2, 280, 760);
      g.addColorStop(0, `${primaryCol}55`);
      g.addColorStop(1, `${secondaryCol}00`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = accentCol;
      ctx.fillRect(0, 0, W, 12);
    },
    renderContent: (ctx, rect, { W, fonts }) => {
      const topScorers = s.scorers.slice(0, 3);
      const hasFinish = Boolean(s.finish);
      const naturalH =
        200 + // crest
        32 + // gap
        72 + // name
        16 + // gap
        (hasFinish ? 56 : 0) +
        144 + // stat boxes
        (topScorers.length ? 28 + 26 + topScorers.length * 42 : 12);
      const k = Math.min(1, Math.max(0.42, (rect.h - 12) / naturalH));

      const crestSize = Math.round(200 * k);
      const gap1 = Math.max(8, Math.round(32 * k));
      const nameMaxPx = Math.max(26, Math.round(72 * k));
      const nameMinPx = Math.max(18, Math.round(34 * k));
      const gap2 = Math.max(6, Math.round(16 * k));
      const finishPx = Math.max(18, Math.round(42 * k));
      const finishStep = hasFinish ? Math.round(56 * k) : 0;
      const boxH = Math.max(54, Math.min(154, Math.round(144 * k)));
      const scorersGap = Math.max(10, Math.round(28 * k));
      const scorersHeadPx = Math.max(13, Math.round(24 * k));
      const scorerRowPx = Math.max(16, Math.round(32 * k));
      const scorerRowStep = Math.max(20, Math.round(42 * k));

      const actualH =
        crestSize +
        gap1 +
        nameMaxPx +
        gap2 +
        finishStep +
        boxH +
        (topScorers.length ? scorersGap + Math.round(26 * k) + topScorers.length * scorerRowStep : 0);
      let y = rect.y + Math.max(4, Math.round((rect.h - actualH) / 2));

      drawImageContain(ctx, teamImg, W / 2, y + crestSize / 2, crestSize);
      y += crestSize + gap1;

      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#F8FAFC';
      const nameSz = fitCanvasText(ctx, team.name.toUpperCase(), 900, nameMaxPx, rect.w - 40, fonts.heading, nameMinPx);
      ctx.fillText(ellipsizeCanvasText(ctx, team.name.toUpperCase(), rect.w - 40), W / 2, y + nameSz * 0.82);
      y += nameSz + gap2;

      if (hasFinish && s.finish) {
        ctx.fillStyle = c;
        const finSz = fitCanvasText(ctx, s.finish, 800, finishPx, rect.w - 40, fonts.heading, Math.max(15, Math.round(finishPx * 0.65)));
        ctx.fillText(ellipsizeCanvasText(ctx, s.finish, rect.w - 40), W / 2, y + finSz * 0.85);
        y += finishStep;
      }

      // Played / Won / Drawn / Lost / GF / GA
      const stats: [string, string][] = [
        ['P', `${s.played}`],
        ['W', `${s.won}`],
        ['D', `${s.drawn}`],
        ['L', `${s.lost}`],
        ['GF', `${s.goalsFor}`],
        ['GA', `${s.goalsAgainst}`],
      ];
      const cell = rect.w / stats.length;
      const boxRadius = Math.max(10, Math.round(20 * k));
      stats.forEach(([label, v], i) => {
        const cx = rect.x + cell * i + cell / 2;
        drawRoundRect(ctx, rect.x + cell * i + 6, y, cell - 12, boxH, boxRadius);
        ctx.fillStyle = 'rgba(248,250,252,0.06)';
        ctx.fill();
        ctx.fillStyle = '#F8FAFC';
        ctx.font = `900 ${Math.max(18, Math.min(64, Math.round(boxH * 0.44)))}px ${fonts.heading}`;
        ctx.fillText(v, cx, y + boxH * 0.56);
        ctx.fillStyle = 'rgba(248,250,252,0.48)';
        ctx.font = `700 ${Math.max(11, Math.min(26, Math.round(boxH * 0.2)))}px ${fonts.body}`;
        ctx.fillText(label, cx, y + boxH * 0.84);
      });
      y += boxH + scorersGap;

      if (topScorers.length && y + scorersHeadPx + scorerRowStep <= rect.y + rect.h) {
        ctx.fillStyle = 'rgba(248,250,252,0.45)';
        ctx.font = `800 ${scorersHeadPx}px ${fonts.body}`;
        ctx.fillText('GOALS', W / 2, y + scorersHeadPx * 0.8);
        ctx.fillStyle = '#F8FAFC';
        ctx.font = `700 ${scorerRowPx}px ${fonts.body}`;
        const listStart = y + Math.round(scorersHeadPx * 1.15) + scorerRowPx * 0.9;
        topScorers.forEach((p, idx) => {
          const sy = listStart + idx * scorerRowStep;
          if (sy <= rect.y + rect.h - 4) {
            ctx.fillText(ellipsizeCanvasText(ctx, `${showName(p.name)}  ${p.goals}`, rect.w - 40), W / 2, sy);
          }
        });
      }
    },
  });
}
