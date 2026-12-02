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
      const crestSize = Math.min(220, Math.round(rect.h * 0.28));
      let y = rect.y + Math.round(rect.h * 0.04);

      drawImageContain(ctx, teamImg, W / 2, y + crestSize / 2, crestSize);
      y += crestSize + 36;

      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#F8FAFC';
      const nameSz = fitCanvasText(ctx, team.name.toUpperCase(), 900, 72, rect.w - 40, fonts.heading, 34);
      ctx.fillText(ellipsizeCanvasText(ctx, team.name.toUpperCase(), rect.w - 40), W / 2, y + nameSz * 0.8);
      y += nameSz + 18;

      if (s.finish) {
        ctx.font = `800 44px ${fonts.heading}`;
        ctx.fillStyle = c;
        ctx.fillText(s.finish, W / 2, y + 36);
        y += 62;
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
      const boxH = Math.min(154, Math.round((rect.y + rect.h - y - (topScorers.length ? 160 : 20)) * 0.85));
      const cell = rect.w / stats.length;
      stats.forEach(([k, v], i) => {
        const cx = rect.x + cell * i + cell / 2;
        drawRoundRect(ctx, rect.x + cell * i + 6, y, cell - 12, boxH, 20);
        ctx.fillStyle = 'rgba(248,250,252,0.06)';
        ctx.fill();
        ctx.fillStyle = '#F8FAFC';
        ctx.font = `900 ${Math.min(64, Math.round(boxH * 0.44))}px ${fonts.heading}`;
        ctx.fillText(v, cx, y + boxH * 0.56);
        ctx.fillStyle = 'rgba(248,250,252,0.48)';
        ctx.font = `700 ${Math.min(26, Math.round(boxH * 0.19))}px ${fonts.body}`;
        ctx.fillText(k, cx, y + boxH * 0.84);
      });
      y += boxH + 34;

      if (topScorers.length && y + 80 <= rect.y + rect.h) {
        ctx.fillStyle = 'rgba(248,250,252,0.45)';
        ctx.font = `800 24px ${fonts.body}`;
        ctx.fillText('GOALS', W / 2, y + 18);
        ctx.fillStyle = '#F8FAFC';
        ctx.font = `700 34px ${fonts.body}`;
        topScorers.forEach((p, idx) => {
          const sy = y + 62 + idx * 44;
          if (sy <= rect.y + rect.h) {
            ctx.fillText(ellipsizeCanvasText(ctx, `${showName(p.name)}  ${p.goals}`, rect.w - 40), W / 2, sy);
          }
        });
      }
    },
  });
}
