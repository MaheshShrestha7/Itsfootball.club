import type { SponsorTierLevel } from './types';

export type LogoSizeOption = 'sm' | 'md' | 'lg';
export type LogoFrameOption = 'orb' | 'tile' | 'clean';
export type HeaderAlignOption = 'left' | 'center';
export type MainSponsorMode = 'auto' | 'title-only' | 'custom' | 'none';
export type MainSponsorStyle = 'presents' | 'logo-and-name' | 'logo-only';
export type HeaderSurfaceOption = 'transparent' | 'tinted-band' | 'glass';

export type ContentDensityOption = 'compact' | 'balanced' | 'spacious';
export type ContentAlignOption = 'top' | 'center' | 'stretch';

export type FooterSponsorStyle = 'logo-tile' | 'logo-and-name' | 'minimal';
export type SponsorLogoBlendStyle = 'soft-glass' | 'seamless' | 'monochrome';
export type TierCurveOption = 'tiered-auto' | 'tiered-strong' | 'uniform';
/** How a sponsor logo sits in its box: whole logo visible, or filling the box (edges may be cropped) */
export type LogoFitOption = 'fit' | 'fill';
export type SponsorDensityOption = 'compact' | 'standard' | 'prominent';
export type QrPositionOption = 'right' | 'left';
export type BrandStyleOption = 'wordmark' | 'icon-and-link' | 'compact';
export type FooterSurfaceOption = 'solid-bar' | 'glass-bar' | 'transparent';

export interface HeaderSectionConfig {
  enabled: boolean;
  showLogo: boolean;
  logoSize: LogoSizeOption;
  logoFrame: LogoFrameOption;
  showClubName: boolean;
  clubNameOverride: string;
  showTitle: boolean;
  titleOverride: string;
  showSubtitle: boolean;
  showTag: boolean;
  tagOverride: string;
  align: HeaderAlignOption;
  showMainSponsor: boolean;
  mainSponsorMode: MainSponsorMode;
  mainSponsorIds: string[];
  mainSponsorStyle: MainSponsorStyle;
  mainSponsorScale: LogoSizeOption;
  /** Target % of total graphic area covered by main (presenting) sponsor logo (2–10%, default 5%) */
  mainSponsorCoverPct: number;
  mainLogoFit: LogoFitOption;
  /** 1 = normal, up to 1.6 zooms the logo inside its box */
  mainLogoZoom: number;
  surface: HeaderSurfaceOption;
  showDivider: boolean;
}

export interface ContentSectionConfig {
  density: ContentDensityOption;
  verticalAlign: ContentAlignOption;
}

export interface FooterSectionConfig {
  enabled: boolean;
  showSponsors: boolean;
  sponsorsHeading: string;
  sponsorStyle: FooterSponsorStyle;
  showSponsorName: boolean;
  /** Remove solid rectangular backgrounds from sponsor logos via edge cutout */
  removeLogoBg: boolean;
  /** Color sensitivity for logo background removal (10–75, default 34) */
  logoBgTolerance: number;
  /** Also remove enclosed background pixels inside letters (O, A, P, etc.) */
  logoBgRemoveInterior: boolean;
  /** Toggle smooth visual blending for sponsor logos instead of solid white boxes */
  blendSponsorLogos: boolean;
  /** Blend style used when blendSponsorLogos is enabled */
  sponsorLogoBlendStyle: SponsorLogoBlendStyle;
  tierCurve: TierCurveOption;
  sponsorDensity: SponsorDensityOption;
  /** Target % of graphic height allocated to Bottom Sponsors section (10–55%, default 24%) */
  sponsorsCoverPct: number;
  logoFit: LogoFitOption;
  /** 1 = normal, up to 1.6 zooms each logo inside its tile */
  logoZoom: number;
  visibleTiers: Record<SponsorTierLevel, boolean>;
  excludedSponsorIds: string[];
  showTierLabels: boolean;
  showTierRails: boolean;
  excludeMainSponsors: boolean;
  showQr: boolean;
  qrSize: LogoSizeOption;
  qrPosition: QrPositionOption;
  qrCtaLine1: string;
  qrCtaLine2: string;
  qrUrlOverride: string;
  brandStyle: BrandStyleOption;
  showClubLink: boolean;
  surface: FooterSurfaceOption;
  showTopAccent: boolean;
}

export interface GraphicColorOverrides {
  /** Hex override for Primary graphic color (empty string = club default) */
  primary: string;
  /** Hex override for Secondary graphic color (empty string = club default) */
  secondary: string;
  /** Hex override for Accent graphic color (empty string = club default) */
  accent: string;
}

export interface GraphicSectionConfig {
  colors: GraphicColorOverrides;
  header: HeaderSectionConfig;
  content: ContentSectionConfig;
  footer: FooterSectionConfig;
}

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends readonly unknown[]
    ? T[K]
    : T[K] extends object
      ? DeepPartial<T[K]>
      : T[K];
};

export const DEFAULT_VISIBLE_TIERS: Record<SponsorTierLevel, boolean> = {
  presenting: true,
  platinum: true,
  gold: true,
  silver: true,
  bronze: true,
  partner: true,
};

function cleanHexColor(v: string | null | undefined, fallback: string): string {
  const s = (v || '').trim();
  return /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(s) ? s : fallback;
}

/** Resolves effective Primary, Secondary, and Accent colors, falling back to the club's default colors. */
export function resolveGraphicColors(
  overrides: Partial<GraphicColorOverrides> | undefined,
  clubDefaults: { primary?: string | null; secondary?: string | null; accent?: string | null },
): { primary: string; secondary: string; accent: string } {
  const defaultPrimary = cleanHexColor(clubDefaults.primary, '#10B981');
  const defaultSecondary = cleanHexColor(clubDefaults.secondary, '#0F172A');
  const defaultAccent = cleanHexColor(clubDefaults.accent, '#F59E0B');
  return {
    primary: cleanHexColor(overrides?.primary, defaultPrimary),
    secondary: cleanHexColor(overrides?.secondary, defaultSecondary),
    accent: cleanHexColor(overrides?.accent, defaultAccent),
  };
}

export function defaultGraphicConfig(overrides?: DeepPartial<GraphicSectionConfig>): GraphicSectionConfig {
  const base: GraphicSectionConfig = {
    colors: {
      primary: '',
      secondary: '',
      accent: '',
    },
    header: {
      enabled: true,
      showLogo: true,
      logoSize: 'md',
      logoFrame: 'orb',
      showClubName: true,
      clubNameOverride: '',
      showTitle: true,
      titleOverride: '',
      showSubtitle: true,
      showTag: true,
      tagOverride: '',
      align: 'left',
      showMainSponsor: true,
      mainSponsorMode: 'auto',
      mainSponsorIds: [],
      mainSponsorStyle: 'presents',
      mainSponsorScale: 'md',
      mainSponsorCoverPct: 5,
      mainLogoFit: 'fit',
      mainLogoZoom: 1,
      surface: 'transparent',
      showDivider: true,
    },
    content: {
      density: 'balanced',
      verticalAlign: 'center',
    },
    footer: {
      enabled: true,
      showSponsors: true,
      sponsorsHeading: 'OFFICIAL PARTNERS',
      sponsorStyle: 'logo-and-name',
      showSponsorName: true,
      removeLogoBg: false,
      logoBgTolerance: 34,
      logoBgRemoveInterior: true,
      blendSponsorLogos: false,
      sponsorLogoBlendStyle: 'soft-glass',
      tierCurve: 'tiered-auto',
      sponsorDensity: 'standard',
      sponsorsCoverPct: 24,
      logoFit: 'fit',
      logoZoom: 1,
      visibleTiers: { ...DEFAULT_VISIBLE_TIERS },
      excludedSponsorIds: [],
      showTierLabels: true,
      showTierRails: true,
      excludeMainSponsors: false,
      showQr: true,
      qrSize: 'md',
      qrPosition: 'right',
      qrCtaLine1: 'Scan for',
      qrCtaLine2: 'live details',
      qrUrlOverride: '',
      brandStyle: 'wordmark',
      showClubLink: true,
      surface: 'solid-bar',
      showTopAccent: true,
    },
  };
  return overrides ? mergeGraphicConfig(base, overrides) : base;
}

export function mergeGraphicConfig(
  base: GraphicSectionConfig,
  patch?: DeepPartial<GraphicSectionConfig> | null,
): GraphicSectionConfig {
  if (!patch) return base;
  return {
    colors: {
      ...base.colors,
      ...(patch.colors ?? {}),
    },
    header: {
      ...base.header,
      ...(patch.header ?? {}),
      mainSponsorIds: patch.header?.mainSponsorIds
        ? [...(patch.header.mainSponsorIds as string[])]
        : [...base.header.mainSponsorIds],
    },
    content: {
      ...base.content,
      ...(patch.content ?? {}),
    },
    footer: {
      ...base.footer,
      ...(patch.footer ?? {}),
      visibleTiers: {
        ...base.footer.visibleTiers,
        ...(patch.footer?.visibleTiers ?? {}),
      },
      excludedSponsorIds: patch.footer?.excludedSponsorIds
        ? [...(patch.footer.excludedSponsorIds as string[])]
        : [...base.footer.excludedSponsorIds],
    },
  };
}

const STORAGE_PREFIX = 'ifc_graphic_cfg_v1:';

export function loadSavedSectionConfig(
  storageKey: string | undefined,
  defaults: GraphicSectionConfig,
): GraphicSectionConfig {
  if (!storageKey || typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${storageKey}`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as DeepPartial<GraphicSectionConfig>;
    return mergeGraphicConfig(defaults, parsed);
  } catch {
    return defaults;
  }
}

export function saveSectionConfig(storageKey: string | undefined, config: GraphicSectionConfig): void {
  if (!storageKey || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${storageKey}`, JSON.stringify(config));
  } catch {
    // Ignore quota / privacy mode errors
  }
}

export function clearSavedSectionConfig(storageKey: string | undefined): void {
  if (!storageKey || typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${STORAGE_PREFIX}${storageKey}`);
  } catch {
    // Ignore storage errors
  }
}
