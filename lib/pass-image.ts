import { Club, ClubMember } from '@/lib/supabase/types';
import { evaluateColorContrast } from '@/lib/theme-utils';
import { DATE_LOCALE } from '@/lib/dates';
import {
  composeGraphic,
  createGraphicTheme,
  defaultGraphicConfig,
  drawRoundRect,
  ellipsizeCanvasText,
  fitCanvasText,
  mergeGraphicConfig,
  type DeepPartial,
  type GraphicSectionConfig,
  type GraphicSponsor,
} from '@/lib/graphics';

/**
 * Draws the member pass as a phone-sized PNG composed via the 3-section engine:
 * 1. Top Section: Club logo (CORS-safe) + Club name + OFFICIAL MEMBER PASS
 * 2. Content Section: Member name, role/jersey, high-contrast gate QR, status & validity
 * 3. Bottom Section: Pass sponsor (when set) + itsfootball.club vector branding
 */
export async function renderPassImage(
  club: Club,
  member: ClubMember,
  qrCanvas: HTMLCanvasElement,
  statusLabel: string,
  /** The pass's one sponsor (Admin, Sponsors): shown in the Bottom Section */
  sponsor?: { name: string; logoUrl?: string | null } | null,
  sectionConfig?: DeepPartial<GraphicSectionConfig>,
): Promise<Blob> {
  const primary = /^#[0-9a-f]{6}$/i.test(club.primary_color || '') ? club.primary_color : '#10B981';
  const bandInk = evaluateColorContrast(primary).bestTextColor;

  const graphicSponsors: GraphicSponsor[] = sponsor
    ? [{ id: 'pass-sponsor', name: sponsor.name, logoUrl: sponsor.logoUrl, tier: 'platinum', placement: 'footer' }]
    : [];

  const config = mergeGraphicConfig(
    defaultGraphicConfig({
      header: {
        logoFrame: 'orb',
        surface: 'tinted-band',
        showDivider: false,
        showMainSponsor: false,
        showTitle: true,
        showTag: false,
        align: 'center',
      },
      footer: {
        sponsorsHeading: 'SUPPORTED BY',
        sponsorStyle: 'logo-and-name',
        showSponsors: graphicSponsors.length > 0,
        excludeMainSponsors: false,
        showTierLabels: false,
        showTierRails: false,
        showQr: false, // QR is the Content Section on a Member Pass
        surface: 'solid-bar',
        showTopAccent: true,
      },
    }),
    sectionConfig,
  );

  const baseTheme = createGraphicTheme({ mode: 'dark', primary, accent: primary });
  const theme = {
    ...baseTheme,
    headerBg: primary,
    ink: config.header.surface === 'tinted-band' ? bandInk : baseTheme.ink,
    muted: config.header.surface === 'tinted-band' ? bandInk : baseTheme.muted,
  };

  return composeGraphic({
    format: { w: 1080, h: sponsor ? 1520 : 1380 },
    theme,
    config,
    header: {
      clubName: club.name,
      clubLogoUrl: club.logo_url,
      title: 'OFFICIAL MEMBER PASS',
    },
    footer: {
      sponsors: graphicSponsors,
      clubLink: club.custom_domain || `itsfootball.club/${club.slug}`,
      clubName: club.name,
    },
    backdrop: (ctx, W, H) => {
      ctx.fillStyle = '#0E1420';
      ctx.fillRect(0, 0, W, H);
    },
    renderContent: (ctx, rect, { W, fonts }) => {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      let y = rect.y + 38;
      ctx.fillStyle = '#FFFFFF';
      const nameSz = fitCanvasText(ctx, member.full_name, 900, 68, rect.w, fonts.heading, 30);
      ctx.fillText(ellipsizeCanvasText(ctx, member.full_name, rect.w), W / 2, y);
      y += nameSz * 0.75 + 24;

      const role = member.is_executive && member.executive_title ? member.executive_title : member.membership_tier;
      const jersey = member.jersey_number ? ` • Jersey No. ${member.jersey_number}` : '';
      ctx.fillStyle = '#CBD5E1';
      fitCanvasText(ctx, `${role || 'Member'}${jersey}`, 600, 34, rect.w, fonts.body, 20);
      ctx.fillText(ellipsizeCanvasText(ctx, `${role || 'Member'}${jersey}`, rect.w), W / 2, y);
      y += 56;

      // White quiet zone around the gate QR so scanners lock on immediately
      const statusReserve = 128;
      const maxQrCard = Math.min(rect.w - 80, rect.y + rect.h - y - statusReserve);
      const cardSize = Math.max(320, Math.min(680, maxQrCard));
      const pad = Math.round(cardSize * 0.06);
      const qrSize = cardSize - pad * 2;
      const cardX = (W - cardSize) / 2;

      drawRoundRect(ctx, cardX, y, cardSize, cardSize, 30);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(qrCanvas, cardX + pad, y + pad, qrSize, qrSize);
      ctx.imageSmoothingEnabled = true;
      y += cardSize + 44;

      const expires = member.membership_expires_at
        ? new Date(`${member.membership_expires_at.slice(0, 10)}T00:00:00`).toLocaleDateString(DATE_LOCALE, { day: 'numeric', month: 'long', year: 'numeric' })
        : '';
      ctx.fillStyle = statusLabel === 'ACTIVE' ? '#34D399' : '#FBBF24';
      fitCanvasText(ctx, `${statusLabel}${expires ? ` • Valid until ${expires}` : ''}`, 700, 32, rect.w, fonts.body, 20);
      ctx.fillText(ellipsizeCanvasText(ctx, `${statusLabel}${expires ? ` • Valid until ${expires}` : ''}`, rect.w), W / 2, y);

      ctx.fillStyle = '#94A3B8';
      fitCanvasText(ctx, 'Show this QR code at the gate', 500, 26, rect.w, fonts.body, 18);
      ctx.fillText('Show this QR code at the gate', W / 2, y + 48);
    },
  });
}

/**
 * Hands the image to the phone's share sheet (where "Save Image" puts it in Photos) when the
 * browser can share files, otherwise downloads it. Returns false if the person cancelled.
 */
export async function savePassImage(blob: Blob, fileName: string): Promise<boolean> {
  const file = new File([blob], fileName, { type: 'image/png' });
  const isTouch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  if (isTouch && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: fileName });
      return true;
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}
