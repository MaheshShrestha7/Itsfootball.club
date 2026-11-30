// Pure metadata, role resolution, colour palettes, and helpers for the 7 pro
// "Welcome to the Club" card variations. Kept browser-free so unit tests
// (lib/welcome-card.check.ts) run in Node.
import {
  BIRTHDAY_PALETTES,
  hexToRgb,
  normalizeHex,
  resolveBirthdayPalette,
  splitDisplayName,
  type BirthdayPaletteMode,
  type ResolvedBirthdayPalette,
} from '@/lib/birthday-card-meta';
import { isPlayerMember } from '@/lib/supabase/types';

export type WelcomeStyle = 'ucl' | 'heritage' | 'swiss' | 'kinetic' | 'monograph' | 'magazine' | 'seal';
export type WelcomePaletteMode = BirthdayPaletteMode;
export type ResolvedWelcomePalette = ResolvedBirthdayPalette;
export type WelcomeHeadlineId = 'welcome' | 'signing' | 'member';
export type WelcomeMemberCategory = 'player' | 'staff' | 'committee' | 'member';

export interface WelcomeStyleMeta {
  id: WelcomeStyle;
  num: string;
  label: string;
  hint: string;
  /** Works cleanly without a member photo */
  worksWithoutPhoto?: boolean;
}

export interface WelcomeHeadlineMeta {
  id: WelcomeHeadlineId;
  top: string;
  bottom: string;
  short: string;
  serif: string;
  masthead: string;
}

export const WELCOME_STYLES: WelcomeStyleMeta[] = [
  { id: 'ucl',       num: '01', label: 'Signing Night',     hint: 'Dark broadcast & volumetric glow' },
  { id: 'heritage',  num: '02', label: 'Heritage Crest',    hint: 'Double gold frame & editorial serif' },
  { id: 'swiss',     num: '03', label: 'Swiss Signing',     hint: 'Full club colour asymmetric grid' },
  { id: 'kinetic',   num: '04', label: 'Kinetic Arrival',   hint: 'Repeating outline type & name slash' },
  { id: 'monograph', num: '05', label: 'Duotone Monograph', hint: 'Monochrome portrait & accent rail' },
  { id: 'magazine',  num: '06', label: 'Club Magazine',     hint: 'Full-bleed cover & masthead' },
  { id: 'seal',      num: '07', label: 'Club Seal & Kit',   hint: 'No-photo / junior-safe kit or crest seal', worksWithoutPhoto: true },
];

export const WELCOME_HEADLINES: WelcomeHeadlineMeta[] = [
  { id: 'welcome', top: 'WELCOME',  bottom: 'TO THE CLUB', short: 'WELCOME TO THE CLUB', serif: 'Welcome to the Club',      masthead: 'WELCOME' },
  { id: 'signing', top: 'NEW',      bottom: 'SIGNING',     short: 'NEW SIGNING',         serif: 'New Signing',              masthead: 'SIGNED' },
  { id: 'member',  top: 'OFFICIAL', bottom: 'MEMBER',      short: 'OFFICIAL MEMBER',     serif: 'Welcome, Official Member', masthead: 'WELCOME' },
];

export const WELCOME_PALETTES = BIRTHDAY_PALETTES;

export { hexToRgb, normalizeHex, splitDisplayName };
export const resolveWelcomePalette = resolveBirthdayPalette;

/** Falls back to Club Seal & Kit when a photo-based template has no photo available */
export function effectiveWelcomeStyle(style: WelcomeStyle, hasPhoto: boolean): WelcomeStyle {
  if (hasPhoto || style === 'seal') return style;
  return 'seal';
}

export function getWelcomeHeadline(id: WelcomeHeadlineId | undefined): WelcomeHeadlineMeta {
  return WELCOME_HEADLINES.find(h => h.id === id) || WELCOME_HEADLINES[0];
}

export interface WelcomeRoleInput {
  role?: string | null;
  roles?: string[] | null;
  is_executive?: boolean | null;
  executive_title?: string | null;
  player_position?: string | null;
  jersey_number?: number | null;
  team_name?: string | null;
  membership_tier?: string | null;
}

export interface ResolvedWelcomeRole {
  category: WelcomeMemberCategory;
  /** Concise human-readable role title (e.g. "ST", "Head Coach", "Club Treasurer", "Gold Member") */
  roleLabel: string;
  /** Secondary unit/group label (e.g. team name, "Executive Committee", or membership tier) */
  unitLabel: string;
}

const POSITION_NAMES: Record<string, string> = {
  GK: 'Goalkeeper',
  CB: 'Defender',
  LB: 'Left Back',
  RB: 'Right Back',
  CDM: 'Midfielder',
  CM: 'Midfielder',
  CAM: 'Midfielder',
  LW: 'Winger',
  RW: 'Winger',
  ST: 'Striker',
  SUB: 'Squad Player',
};

/**
 * Derive a clean category, role label, and unit label for ANY club member
 * (players, coaches/managers, executive committee, supporters, general members).
 * Hallmark § 8: only surface real fields — never empty boxes or placeholder numbers.
 */
export function resolveWelcomeRole(m: WelcomeRoleInput): ResolvedWelcomeRole {
  const rawRoles = [
    ...(Array.isArray(m.roles) ? m.roles : []),
    ...((m.role || '').split(',')),
  ]
    .map(r => r.trim())
    .filter(Boolean);
  const lower = rawRoles.map(r => r.toLowerCase());

  const execTitle = (m.executive_title || '').trim();
  const team = (m.team_name || '').trim();
  const tier = (m.membership_tier || '').trim();
  const pos = (m.player_position || '').trim();
  const hasJersey = typeof m.jersey_number === 'number' && Number.isFinite(m.jersey_number);

  const isPlayer = isPlayerMember({ role: (m.role || '') as never, roles: m.roles || undefined }) || hasJersey || !!pos;
  const isCommittee = !!m.is_executive || !!execTitle || lower.some(l => l.includes('executive') || l.includes('committee'));
  const staffLabel = rawRoles.find(r => /coach|manager|staff|physio|trainer|admin/i.test(r));

  if (isPlayer) {
    const posLabel = POSITION_NAMES[pos.toUpperCase()] || pos || 'Player';
    return {
      category: 'player',
      roleLabel: posLabel,
      unitLabel: team || tier || 'Club Squad',
    };
  }

  if (isCommittee) {
    return {
      category: 'committee',
      roleLabel: execTitle || 'Committee Member',
      unitLabel: 'Executive Committee',
    };
  }

  if (staffLabel) {
    return {
      category: 'staff',
      roleLabel: staffLabel,
      unitLabel: team || 'Club Staff',
    };
  }

  const supporter = lower.includes('supporter');
  return {
    category: 'member',
    roleLabel: supporter ? 'Official Supporter' : tier || 'Club Member',
    unitLabel: team || (supporter && tier ? tier : 'Club Family'),
  };
}

/** Pick the most fitting default headline for a member category */
export function defaultWelcomeHeadline(category: WelcomeMemberCategory): WelcomeHeadlineId {
  if (category === 'player') return 'welcome';
  if (category === 'member') return 'member';
  return 'welcome';
}

export function welcomeFileName(clubSlug: string, displayName: string, style: WelcomeStyle, format: string): string {
  const slug = displayName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'member';
  return `${clubSlug || 'club'}-welcome-${slug}-${style}-${format}.png`;
}
