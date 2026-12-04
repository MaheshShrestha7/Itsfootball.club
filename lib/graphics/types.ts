// Core types for the modular 3-section graphics composition engine:
// 1. Top Section (Header: club logo, title, main sponsors)
// 2. Content Section (Body: guaranteed safe ContentRect)
// 3. Bottom Section (Footer: tiered sponsors, QR where applicable, itsfootball.club branding)

export type GraphicFormat = 'story' | 'post' | 'square' | 'paper';

export const GRAPHIC_SIZES: Record<GraphicFormat, { w: number; h: number }> = {
  story: { w: 1080, h: 1920 },
  post: { w: 1080, h: 1350 },
  square: { w: 1080, h: 1080 },
  paper: { w: 1754, h: 2480 },
};

export type SponsorTierLevel = 'presenting' | 'platinum' | 'gold' | 'silver' | 'bronze' | 'partner';

export const SPONSOR_TIER_ORDER: readonly SponsorTierLevel[] = [
  'presenting',
  'platinum',
  'gold',
  'silver',
  'bronze',
  'partner',
];

export interface GraphicSponsor {
  id: string;
  name: string;
  logoUrl?: string | null;
  tier: SponsorTierLevel;
  /** Explicit size override from club size_scale or tournament logo_size */
  sizeOverride?: SponsorTierLevel;
  /** 'main' promotes to Top Section by default; 'footer' stays in Bottom Section */
  placement?: 'main' | 'footer';
  /** Optional raw label (e.g. "Title Partner", "Media Partner") */
  label?: string;
  /** Width / height of the trimmed logo, when known before layout (lets the presenting box fit the logo) */
  logoAspect?: number;
}

export interface LoadedGraphicSponsor extends GraphicSponsor {
  img: HTMLImageElement | HTMLCanvasElement | null;
  /** Effective visual tier after applying sizeOverride */
  effectiveTier: SponsorTierLevel;
}

export interface ContentRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GraphicTheme {
  mode: 'dark' | 'light';
  primary: string;
  secondary: string;
  accent: string;
  ink: string;
  muted: string;
  faint: string;
  divider: string;
  headerBg: string;
  footerBg: string;
  footerInk: string;
  footerMuted: string;
  tagBg: string;
  tagInk: string;
  tileBg: string;
  tileBorder: string;
  tileInk: string;
}

export interface GraphicFonts {
  heading: string;
  display: string;
  body: string;
  mono: string;
}

export interface HeaderMetaItem {
  icon?: 'calendar' | 'pin' | 'clock' | 'trophy';
  text: string;
}

export interface HeaderData {
  clubName: string;
  clubShortName?: string;
  clubLogoUrl?: string | null;
  title?: string;
  subtitle?: string;
  tag?: string;
  meta?: HeaderMetaItem[];
  /** Candidate sponsors (the header filters main sponsors using config) */
  sponsors?: GraphicSponsor[];
}

export interface QrData {
  /** Pre-rendered QR canvas or image data URL */
  canvas?: HTMLCanvasElement | null;
  dataUrl?: string | null;
  /** Link represented by the QR (also displayed if needed) */
  url?: string;
  ctaLine1?: string;
  ctaLine2?: string;
}

export interface FooterData {
  sponsors?: GraphicSponsor[];
  qr?: QrData | null;
  clubLink?: string;
  clubName?: string;
}
