'use client';

// Broadcast-grade shareable tournament graphics drawn on an HTML5 canvas in the browser
// (1080×1350 4:5 Post, 1080×1920 9:16 Story, 1080×1080 1:1 Square). Zero server cost.
import {
  CARD_SIZES,
  crest,
  drawContain,
  drawCover,
  ellipsize,
  fit,
  hex,
  kickoff,
  loadImage,
  paintPattern,
  paintShade,
  roundRect,
  type CardFormat,
} from '@/lib/share-card';
import { POSTER_STYLES, type PosterStyle } from '@/lib/event-fixtures-poster';
import { titleSponsor, sponsorSize, inOrder, categoryLabel, isPresetCategory, type TournamentSponsor } from '@/lib/tournament-sponsors';
import {
  HNFC_CREST_URL,
  drawHnfcBackdrop,
  drawHnfcDateBar,
  drawHnfcGrass,
  drawHnfcPartnerBox,
  drawHnfcTopSection,
  loadHnfcFonts,
} from '@/lib/graphics/hnfc-template';
import { DATE_LOCALE } from '@/lib/dates';
import {
  computeGraphicLayout,
  createGraphicTheme,
  defaultGraphicConfig,
  drawFooter,
  drawHeader,
  drawImageCrisp,
  loadGraphicFonts,
  loadGraphicSponsors,
  mergeGraphicConfig,
  resolveGraphicColors,
  tournamentSponsorsToGraphic,
  type DeepPartial,
  type GraphicSectionConfig,
  type HeaderMetaItem,
} from '@/lib/graphics';
import type { Club, Match, Tournament, TournamentParticipant, TournamentStanding } from '@/lib/supabase/types';

export type TournamentGraphicTemplate =
  | 'promo'
  | 'team'
  | 'groups'
  | 'schedule'
  | 'standings'
  | 'bracket'
  | 'scorers'
  | 'champions'
  | 'sponsors'
  | 'spotlight';

export type TournamentGraphicFormat = CardFormat;

export type TournamentBroadcastStyle =
  | 'fifa26'
  | 'fifacwc'
  | 'ucl'
  | 'pl'
  | 'laliga'
  | 'seriea'
  | 'bundesliga'
  | 'europa'
  | 'worldcup'
  | PosterStyle
  | 'fewafc'
  | 'hnfc'
  | 'heritage'
  | 'editorial'
  | 'photo';

export interface StyleMeta {
  id: TournamentBroadcastStyle;
  group: 'pro' | 'club';
  label: string;
  desc: string;
  swatch: string;
}

export const TOURNAMENT_BROADCAST_STYLES: StyleMeta[] = [
  // Broadcast styles (9): ids kept for saved picks, names are our own
  { id: 'fifa26', group: 'pro', label: 'Prism', desc: 'Jet black with red, green and yellow', swatch: 'linear-gradient(135deg,#0a0a0c 30%,#e11d48 55%,#10b981 80%,#facc15)' },
  { id: 'fifacwc', group: 'pro', label: 'Gold orbit', desc: 'Black with a champagne gold ring', swatch: 'linear-gradient(135deg,#060608,#e5c158)' },
  { id: 'ucl', group: 'pro', label: 'Midnight', desc: 'Royal indigo with cyan', swatch: 'linear-gradient(135deg,#0a1d6e,#00e5ff)' },
  { id: 'pl', group: 'pro', label: 'Plum and mint', desc: 'Purple with mint and magenta', swatch: 'linear-gradient(135deg,#37003c,#00ff85)' },
  { id: 'laliga', group: 'pro', label: 'Coral', desc: 'Coral with jet black', swatch: 'linear-gradient(135deg,#ff4b44,#0e0e12)' },
  { id: 'seriea', group: 'pro', label: 'Sapphire', desc: 'Faceted blue with a tricolour edge', swatch: 'linear-gradient(135deg,#0057b8,#38bdf8)' },
  { id: 'bundesliga', group: 'pro', label: 'Crimson steel', desc: 'Crimson with steel grey', swatch: 'linear-gradient(135deg,#d20515,#272a32)' },
  { id: 'europa', group: 'pro', label: 'Laser orange', desc: 'Black with bright orange', swatch: 'linear-gradient(135deg,#09090b,#ff6900)' },
  { id: 'worldcup', group: 'pro', label: 'Championship gold', desc: 'Emerald with metallic gold', swatch: 'linear-gradient(135deg,#064e3b,#eab308)' },
  // Club & Matchday Classics (FEWA FC + existing app POSTER_STYLES + Editorial + Photo)
  { id: 'fewafc', group: 'club', label: 'FEWA FC Template', desc: 'Navy and gold with a title ribbon', swatch: 'linear-gradient(135deg,#07142B 20%,#D4A537 62%,#14532D)' },
  { id: 'hnfc', group: 'club', label: 'HNFC Template', desc: 'Light stadium with red and navy swooshes', swatch: 'linear-gradient(135deg,#F3F4F7 35%,#D81F26 62%,#16204B)' },
  { id: 'classic', group: 'club', label: 'Classic', desc: 'Dark pitch with a dot matrix', swatch: 'linear-gradient(135deg,#162038,#0b1120)' },
  { id: 'club', group: 'club', label: 'Club colour', desc: 'Club colour with a dot matrix', swatch: 'linear-gradient(135deg,#2563eb,#1e3a8a)' },
  { id: 'twotone', group: 'club', label: 'Two-tone', desc: 'Club colour gradient with a shine', swatch: 'linear-gradient(135deg,#2563eb,#0f172a)' },
  { id: 'stripes', group: 'club', label: 'Kit stripes', desc: 'Vertical club kit stripes', swatch: 'repeating-linear-gradient(90deg,#2563eb 0 6px,#172554 6px 12px)' },
  { id: 'hoops', group: 'club', label: 'Hoops', desc: 'Horizontal midnight hoops', swatch: 'repeating-linear-gradient(0deg,#1e293b 0 6px,#0b132b 6px 12px)' },
  { id: 'chevron', group: 'club', label: 'Chevron', desc: 'A V-shaped chevron', swatch: 'linear-gradient(135deg,#1e293b,#f59e0b)' },
  { id: 'floodlights', group: 'club', label: 'Floodlights', desc: 'Stadium light beams', swatch: 'linear-gradient(135deg,#0c1427,#fde047)' },
  { id: 'heritage', group: 'club', label: 'Club heritage', desc: 'Club colour with a gold crest', swatch: 'linear-gradient(135deg,#1e3a8a,#f59e0b)' },
  { id: 'editorial', group: 'club', label: 'Programme print', desc: 'Crisp white editorial print', swatch: 'linear-gradient(135deg,#ffffff,#cbd5e1)' },
  { id: 'photo', group: 'club', label: 'Cover photo', desc: 'Your cover or an uploaded photo', swatch: 'linear-gradient(135deg,#14532d,#052e16)' },
];

export const TOURNAMENT_TEMPLATES: { id: TournamentGraphicTemplate; label: string; desc: string; tag: string }[] = [
  { id: 'promo', label: 'Announcement', desc: 'Every team\'s crest', tag: 'SAVE THE DATE' },
  { id: 'team', label: 'Team spotlight', desc: 'One team with its photo', tag: 'PARTICIPATING TEAM' },
  { id: 'groups', label: 'The draw', desc: 'Teams in each group', tag: 'OFFICIAL DRAW' },
  { id: 'schedule', label: 'Matchday', desc: 'The games and kick-off times', tag: 'MATCHDAY SCHEDULE' },
  { id: 'standings', label: 'Table', desc: 'Points and who goes through', tag: 'GROUP TABLE' },
  { id: 'bracket', label: 'Knockout', desc: 'Semi-finals to the final', tag: 'ROAD TO FINAL' },
  { id: 'scorers', label: 'Golden boot', desc: 'Top scorers', tag: 'GOLDEN BOOT' },
  { id: 'champions', label: 'Champions', desc: 'Winner and awards', tag: 'CHAMPIONS' },
  { id: 'sponsors', label: 'Thank the sponsors', desc: 'Logos sized by tier', tag: 'THANK YOU SPONSORS' },
  { id: 'spotlight', label: 'Sponsor spotlight', desc: 'One featured sponsor', tag: 'SPONSOR SPOTLIGHT' },
];

export interface TournamentScorerRow {
  name: string;
  team?: string;
  goals: number;
}

export interface TournamentGraphicOptions {
  club: Club;
  tournament: Tournament;
  participants: TournamentParticipant[];
  matches: Match[];
  standings: TournamentStanding[];
  scorers: TournamentScorerRow[];
  sponsors: TournamentSponsor[];
  template: TournamentGraphicTemplate;
  format: TournamentGraphicFormat;
  style: TournamentBroadcastStyle;
  showPresents?: boolean;
  showSponsors?: boolean;
  showQr?: boolean;
  qrDataUrl?: string;
  photoSrc?: string;
  photoDim?: number; // 0.35 - 0.88
  selectedGroup?: string;
  /** Filter for Matchday Schedule: 'all' | 'group' | 'knockout' | 'pitch:<label>' */
  scheduleFilter?: string;
  /** 0-indexed page for Matchday Schedule when matches exceed one card */
  schedulePage?: number;
  /** Featured sponsor ID for the Sponsor Spotlight graphic type */
  spotlightSponsorId?: string;
  /** Optional custom shout-out message for the Sponsor Spotlight graphic type */
  spotlightMessage?: string;
  /** Featured participant ID for the Participating Team graphic type */
  featuredTeamId?: string;
  /** Optional custom team name override for the Participating Team graphic type */
  featuredTeamName?: string;
  /** Optional eyebrow heading for the Participating Team graphic type (defaults to 'PARTICIPATING TEAM') */
  featuredTeamEyebrow?: string;
  /** Optional team photo URL/blob for the Participating Team framed photo */
  featuredTeamPhotoSrc?: string;
  /** Editable overrides for the FEWA FC Template top emblem & date/venue pill */
  fewaHostClub?: string;
  fewaPresents?: string;
  fewaEdition?: string;
  fewaPrefix?: string;
  fewaTitle?: string;
  fewaRibbon?: string;
  fewaDateLine1?: string;
  fewaDateLine2?: string;
  fewaVenue?: string;
  fewaAddress?: string;
  /** Toggle & optional custom image for top-left badge in FEWA FC Template (defaults to true / club crest) */
  fewaShowLeftBadge?: boolean;
  fewaLeftBadgeSrc?: string;
  /** Toggle & optional custom image for top-right ANFA/partner badge in FEWA FC Template (defaults to true) */
  fewaShowAnfaBadge?: boolean;
  fewaRightBadgeSrc?: string;
  /** HNFC Template text; undefined = the default from the cup and its sponsors */
  hnfcTitle?: string;
  hnfcYear?: string;
  hnfcPresenterName?: string;
  hnfcPresents?: string;
  /** Sponsor in the partner box: undefined = the first sponsor after the title sponsor, '' = no box */
  hnfcPartnerId?: string;
  hnfcPartnerLabel?: string;
  hnfcDate?: string;
  hnfcVenue?: string;
  hnfcShowCrest?: boolean;
  hnfcCrestSrc?: string;
  /** Detailed per-section configuration for Top (Header), Content, and Bottom (Footer) */
  sectionConfig?: DeepPartial<GraphicSectionConfig>;
  /** Club domain/link shown in Bottom Section signature bar */
  clubLink?: string;
}

export const schedulePageSize = (format: TournamentGraphicFormat) => (format === 'story' ? 8 : 5);

export function filterScheduleMatches(matches: Match[], filter = 'all'): Match[] {
  const sorted = [...matches].sort((a, b) =>
    `${a.match_date || ''} ${a.match_time || ''}`.localeCompare(`${b.match_date || ''} ${b.match_time || ''}`),
  );
  if (!filter || filter === 'all') return sorted;
  if (filter === 'group') return sorted.filter(m => !m.tournament_stage || m.tournament_stage === 'group');
  if (filter === 'knockout') return sorted.filter(m => !!m.tournament_stage && m.tournament_stage !== 'group');
  if (filter.startsWith('pitch:')) {
    const label = filter.slice(6).toLowerCase();
    return sorted.filter(m => (m.pitch_label || '').toLowerCase() === label);
  }
  return sorted;
}

interface ThemeTokens {
  ink: string;
  muted: string;
  accent: string;
  accent2: string;
  stripBg: string;
  stripBorder: string;
  stripInk: string;
  stripMuted: string;
  scoreBg: string;
  scoreInk: string;
  footBg: string;
  footInk: string;
  tagBg: string;
  tagInk: string;
  divider: string;
}

const DISPLAY_FONT = '"Barlow Condensed", "Impact", "Arial Narrow", system-ui, sans-serif';
const BODY_FONT = '"Inter", system-ui, -apple-system, sans-serif';

function tokensFor(style: TournamentBroadcastStyle, clubPrimary: string): ThemeTokens {
  switch (style) {
    case 'fifa26':
      return {
        ink: '#FFFFFF', muted: 'rgba(255,255,255,0.78)', accent: '#FACC15', accent2: '#E11D48',
        stripBg: 'rgba(12,16,28,0.68)', stripBorder: 'rgba(255,255,255,0.14)', stripInk: '#F8FAFC', stripMuted: 'rgba(226,232,240,0.72)',
        scoreBg: '#FACC15', scoreInk: '#0A0A0C', footBg: 'rgba(5,6,11,0.86)', footInk: '#FFFFFF',
        tagBg: '#FACC15', tagInk: '#0A0A0C', divider: 'rgba(255,255,255,0.12)',
      };
    case 'fifacwc':
      return {
        ink: '#FFFFFF', muted: 'rgba(248,226,150,0.82)', accent: '#E5C158', accent2: '#F8E296',
        stripBg: 'rgba(18,18,26,0.72)', stripBorder: 'rgba(229,193,88,0.22)', stripInk: '#FFFFFF', stripMuted: 'rgba(229,220,196,0.72)',
        scoreBg: '#E5C158', scoreInk: '#060608', footBg: 'rgba(4,4,8,0.88)', footInk: '#FFFFFF',
        tagBg: '#E5C158', tagInk: '#060608', divider: 'rgba(229,193,88,0.2)',
      };
    case 'ucl':
      return {
        ink: '#FFFFFF', muted: 'rgba(224,242,254,0.8)', accent: '#00E5FF', accent2: '#E11D8F',
        stripBg: 'rgba(7,18,60,0.66)', stripBorder: 'rgba(0,229,255,0.22)', stripInk: '#F8FAFC', stripMuted: 'rgba(191,219,254,0.76)',
        scoreBg: '#00E5FF', scoreInk: '#040B2D', footBg: 'rgba(3,8,34,0.88)', footInk: '#FFFFFF',
        tagBg: '#00E5FF', tagInk: '#040B2D', divider: 'rgba(0,229,255,0.16)',
      };
    case 'pl':
      return {
        ink: '#FFFFFF', muted: 'rgba(255,255,255,0.8)', accent: '#00FF85', accent2: '#FF2882',
        stripBg: 'rgba(38,0,44,0.66)', stripBorder: 'rgba(255,255,255,0.16)', stripInk: '#FFFFFF', stripMuted: 'rgba(243,232,255,0.76)',
        scoreBg: '#00FF85', scoreInk: '#26002A', footBg: 'rgba(26,0,30,0.88)', footInk: '#FFFFFF',
        tagBg: '#00FF85', tagInk: '#37003C', divider: 'rgba(255,255,255,0.14)',
      };
    case 'laliga':
      return {
        ink: '#FFFFFF', muted: 'rgba(255,255,255,0.84)', accent: '#FF4B44', accent2: '#0E0E12',
        stripBg: 'rgba(14,14,20,0.74)', stripBorder: 'rgba(255,255,255,0.16)', stripInk: '#FFFFFF', stripMuted: 'rgba(228,228,231,0.74)',
        scoreBg: '#FF4B44', scoreInk: '#FFFFFF', footBg: 'rgba(10,10,14,0.9)', footInk: '#FFFFFF',
        tagBg: '#0E0E12', tagInk: '#FFFFFF', divider: 'rgba(255,255,255,0.14)',
      };
    case 'seriea':
      return {
        ink: '#FFFFFF', muted: 'rgba(224,242,254,0.82)', accent: '#38BDF8', accent2: '#22C55E',
        stripBg: 'rgba(0,28,66,0.68)', stripBorder: 'rgba(56,189,248,0.22)', stripInk: '#F8FAFC', stripMuted: 'rgba(186,230,253,0.78)',
        scoreBg: '#38BDF8', scoreInk: '#001C42', footBg: 'rgba(0,20,50,0.88)', footInk: '#FFFFFF',
        tagBg: '#38BDF8', tagInk: '#001C42', divider: 'rgba(56,189,248,0.18)',
      };
    case 'bundesliga':
      return {
        ink: '#FFFFFF', muted: '#CBD5E1', accent: '#D20515', accent2: '#E2E8F0',
        stripBg: 'rgba(17,19,26,0.74)', stripBorder: 'rgba(255,255,255,0.14)', stripInk: '#F8FAFC', stripMuted: 'rgba(203,213,225,0.74)',
        scoreBg: '#D20515', scoreInk: '#FFFFFF', footBg: 'rgba(10,11,15,0.9)', footInk: '#FFFFFF',
        tagBg: '#D20515', tagInk: '#FFFFFF', divider: 'rgba(255,255,255,0.12)',
      };
    case 'europa':
      return {
        ink: '#FFFFFF', muted: 'rgba(255,255,255,0.78)', accent: '#FF6900', accent2: '#FBBF24',
        stripBg: 'rgba(20,20,27,0.74)', stripBorder: 'rgba(255,105,0,0.22)', stripInk: '#FFFFFF', stripMuted: 'rgba(212,212,216,0.74)',
        scoreBg: '#FF6900', scoreInk: '#09090B', footBg: 'rgba(5,5,8,0.9)', footInk: '#FFFFFF',
        tagBg: '#FF6900', tagInk: '#09090B', divider: 'rgba(255,255,255,0.12)',
      };
    case 'worldcup':
      return {
        ink: '#FFFFFF', muted: 'rgba(254,249,195,0.82)', accent: '#EAB308', accent2: '#FDE047',
        stripBg: 'rgba(4,47,46,0.68)', stripBorder: 'rgba(234,179,8,0.24)', stripInk: '#FEFCE8', stripMuted: 'rgba(254,240,138,0.74)',
        scoreBg: '#EAB308', scoreInk: '#042F2E', footBg: 'rgba(2,22,21,0.9)', footInk: '#FFFFFF',
        tagBg: '#EAB308', tagInk: '#042F2E', divider: 'rgba(234,179,8,0.18)',
      };
    case 'editorial':
      return {
        ink: '#0A1020', muted: '#475569', accent: clubPrimary, accent2: '#DC2626',
        stripBg: 'rgba(255,255,255,0.92)', stripBorder: 'rgba(10,16,32,0.12)', stripInk: '#0A1020', stripMuted: '#64748B',
        scoreBg: '#0A1020', scoreInk: '#FFFFFF', footBg: '#0A1020', footInk: '#FFFFFF',
        tagBg: '#0A1020', tagInk: '#FFFFFF', divider: 'rgba(10,16,32,0.12)',
      };
    case 'photo':
      return {
        ink: '#FFFFFF', muted: 'rgba(255,255,255,0.84)', accent: '#10B981', accent2: '#F59E0B',
        stripBg: 'rgba(9,13,24,0.68)', stripBorder: 'rgba(255,255,255,0.16)', stripInk: '#F8FAFC', stripMuted: 'rgba(226,232,240,0.76)',
        scoreBg: '#10B981', scoreInk: '#042F2E', footBg: 'rgba(5,8,14,0.86)', footInk: '#FFFFFF',
        tagBg: '#10B981', tagInk: '#042F2E', divider: 'rgba(255,255,255,0.14)',
      };
    case 'fewafc':
      return {
        ink: '#FFFFFF', muted: 'rgba(254,243,199,0.85)', accent: '#F3C95D', accent2: '#D4A537',
        stripBg: 'rgba(6,12,20,0.82)', stripBorder: 'rgba(212,165,55,0.55)', stripInk: '#FFFFFF', stripMuted: 'rgba(243,201,93,0.82)',
        scoreBg: '#E5B94E', scoreInk: '#090D12', footBg: 'rgba(5,9,15,0.90)', footInk: '#FFFFFF',
        tagBg: '#E5B94E', tagInk: '#090D12', divider: 'rgba(212,165,55,0.35)',
      };
    case 'hnfc':
      return {
        ink: '#16204B', muted: '#4B5675', accent: '#D81F26', accent2: '#16204B',
        stripBg: 'rgba(255,255,255,0.92)', stripBorder: 'rgba(22,32,75,0.14)', stripInk: '#16204B', stripMuted: '#5B6582',
        scoreBg: '#D81F26', scoreInk: '#FFFFFF', footBg: 'rgba(16,24,64,0.94)', footInk: '#FFFFFF',
        tagBg: '#16204B', tagInk: '#FFFFFF', divider: 'rgba(22,32,75,0.14)',
      };
    case 'heritage':
      return {
        ink: '#FFFFFF', muted: 'rgba(226,232,240,0.82)', accent: '#F59E0B', accent2: '#60A5FA',
        stripBg: 'rgba(10,18,40,0.68)', stripBorder: 'rgba(255,255,255,0.15)', stripInk: '#F8FAFC', stripMuted: 'rgba(203,213,225,0.76)',
        scoreBg: '#F59E0B', scoreInk: '#0F172A', footBg: 'rgba(8,14,32,0.88)', footInk: '#FFFFFF',
        tagBg: '#F59E0B', tagInk: '#0F172A', divider: 'rgba(255,255,255,0.14)',
      };
    default:
      // Existing project POSTER_STYLES (classic, club, twotone, stripes, hoops, chevron, floodlights)
      return {
        ink: '#FFFFFF', muted: 'rgba(226,232,240,0.82)', accent: '#F59E0B', accent2: '#38BDF8',
        stripBg: 'rgba(10,15,28,0.66)', stripBorder: 'rgba(255,255,255,0.15)', stripInk: '#F8FAFC', stripMuted: 'rgba(203,213,225,0.76)',
        scoreBg: '#F59E0B', scoreInk: '#0F172A', footBg: 'rgba(7,11,20,0.88)', footInk: '#FFFFFF',
        tagBg: '#F59E0B', tagInk: '#0F172A', divider: 'rgba(255,255,255,0.14)',
      };
  }
}

const FEWA_BG_URL = '/images/templates/fewa-fc-bg.jpg';
const FEWA_EMBLEM_URL = '/images/templates/fewa-fc-emblem.png';
const FEWA_CREST_URL = '/images/templates/fewa-fc-crest.png';
const FEWA_ANFA_URL = '/images/templates/fewa-fc-anfa.png';
const FEWA_SLAB_FALLBACK = '"Alfa Slab One", "Rockwell Extra Bold", "Rockwell", "Clarendon", Georgia, serif';

async function loadFewaSlabFont(): Promise<string> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return FEWA_SLAB_FALLBACK;
  const varVal = getComputedStyle(document.documentElement).getPropertyValue('--font-alfa-slab').trim();
  const stack = varVal ? `${varVal}, ${FEWA_SLAB_FALLBACK}` : FEWA_SLAB_FALLBACK;
  await Promise.all(
    [`400 64px ${stack}`, `400 40px ${stack}`, `400 24px ${stack}`].map(f =>
      document.fonts?.load(f).catch(() => null),
    ),
  );
  return stack;
}

function goldLinearGrad(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, '#FFF2B2');
  g.addColorStop(0.28, '#F4C95D');
  g.addColorStop(0.55, '#D49A2A');
  g.addColorStop(0.82, '#F7D97E');
  g.addColorStop(1, '#9E6B13');
  return g;
}

function drawFewaCalendarIcon(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.save();
  ctx.strokeStyle = '#F3C95D';
  ctx.fillStyle = '#F3C95D';
  ctx.lineWidth = 2.6;
  roundRect(ctx, x, y + s * 0.14, s, s * 0.84, s * 0.14);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.38);
  ctx.lineTo(x + s, y + s * 0.38);
  ctx.stroke();
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(x + s * 0.28, y);
  ctx.lineTo(x + s * 0.28, y + s * 0.22);
  ctx.moveTo(x + s * 0.72, y);
  ctx.lineTo(x + s * 0.72, y + s * 0.22);
  ctx.stroke();
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 3; c++) {
      ctx.fillRect(x + s * (0.18 + c * 0.24), y + s * (0.50 + r * 0.20), s * 0.14, s * 0.12);
    }
  }
  ctx.restore();
}

function drawFewaPinIcon(ctx: CanvasRenderingContext2D, cx: number, topY: number, s: number) {
  ctx.save();
  ctx.fillStyle = '#F3C95D';
  const r = s * 0.38;
  ctx.beginPath();
  ctx.arc(cx, topY + r, r, Math.PI, 0, false);
  ctx.quadraticCurveTo(cx + r, topY + s * 0.68, cx, topY + s);
  ctx.quadraticCurveTo(cx - r, topY + s * 0.68, cx - r, topY + r);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#090D12';
  ctx.beginPath();
  ctx.arc(cx, topY + r, r * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draws the FEWA FC Template Top Section:
 * Host club crest (left), editable gold host club title + PRESENTS (center),
 * optional right partner/ANFA badge, and the exact blank tournament emblem with
 * live-editable edition, prefix, stacked title, and gold ribbon text.
 */
function drawFewaTopSection(
  ctx: CanvasRenderingContext2D,
  W: number,
  format: TournamentGraphicFormat,
  slabFont: string,
  opts: {
    hostClub: string;
    presents: string;
    edition: string;
    prefix: string;
    title: string;
    ribbon: string;
    showCrest: boolean;
    showRightBadge: boolean;
    crestImg: HTMLImageElement | null;
    emblemImg: HTMLImageElement | null;
    anfaImg: HTMLImageElement | null;
  },
): number {
  const isSquare = format === 'square';
  const isStory = format === 'story';
  const padX = 52;
  const topY = isStory ? 52 : isSquare ? 20 : 26;

  // Left: Host club crest
  const crestSz = isSquare ? 116 : isStory ? 164 : 140;
  if (opts.showCrest && opts.crestImg) {
    drawContain(ctx, opts.crestImg, padX + crestSz / 2, topY + crestSz / 2, crestSz);
  }

  // Right: Optional ANFA / Partner badge
  if (opts.showRightBadge && opts.anfaImg) {
    const badgeSz = isSquare ? 110 : isStory ? 152 : 130;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 16;
    drawContain(ctx, opts.anfaImg, W - padX - badgeSz / 2, topY + 6 + badgeSz / 2, badgeSz);
    ctx.restore();
  }

  // Center: Metallic gold slab-serif Host Club Name + PRESENTS
  const hostY = topY + (isSquare ? 30 : isStory ? 44 : 36);
  const hostText = (opts.hostClub || 'FEWA FOOTBALL CLUB').trim().toUpperCase();
  ctx.save();
  let hostPx = isSquare ? 34 : isStory ? 48 : 42;
  ctx.font = `400 ${hostPx}px ${slabFont}`;
  const maxHostW = W - (padX + crestSz + 26) * 2;
  while (ctx.measureText(hostText).width > maxHostW && hostPx > 20) {
    hostPx -= 2;
    ctx.font = `400 ${hostPx}px ${slabFont}`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = 10;
  ctx.fillStyle = goldLinearGrad(ctx, W / 2, hostY - 20, W / 2, hostY + 20);
  ctx.fillText(hostText, W / 2, hostY);

  const presY = hostY + (isSquare ? 30 : 38);
  const rawPresents = (opts.presents || 'PRESENTS').trim().toUpperCase();
  if (rawPresents) {
    const spaced = rawPresents.split('').join(' ');
    ctx.font = `700 ${isSquare ? 17 : 21}px ${BODY_FONT}`;
    ctx.fillStyle = '#F8FAFC';
    const presW = ctx.measureText(spaced).width;
    ctx.fillText(spaced, W / 2, presY);
    const lineSpan = Math.min(130, (maxHostW - presW - 28) / 2);
    if (lineSpan > 16) {
      ctx.strokeStyle = '#E5B94E';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(W / 2 - presW / 2 - 14 - lineSpan, presY);
      ctx.lineTo(W / 2 - presW / 2 - 14, presY);
      ctx.moveTo(W / 2 + presW / 2 + 14, presY);
      ctx.lineTo(W / 2 + presW / 2 + 14 + lineSpan, presY);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Centerpiece blank emblem artwork + live-editable slab-serif text
  const embTop = presY + (isSquare ? 10 : isStory ? 22 : 14);
  const embH = isSquare ? 286 : isStory ? 490 : 388;
  const embW = embH;
  const embX = (W - embW) / 2;

  if (opts.emblemImg) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    ctx.drawImage(opts.emblemImg, embX, embTop, embW, embH);
    ctx.restore();
  }

  // 1. Editable Edition on Trophy Cup (e.g., "7TH" with superscript ordinal)
  const ed = (opts.edition || '').trim().toUpperCase();
  if (ed) {
    const cupCy = embTop + embH * 0.135;
    const m = ed.match(/^(\d+)(ST|ND|RD|TH)$/);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = 8;
    ctx.textBaseline = 'middle';
    if (m) {
      const numPx = Math.round(embH * 0.115);
      const supPx = Math.round(embH * 0.058);
      ctx.font = `400 ${numPx}px ${slabFont}`;
      const numW = ctx.measureText(m[1]).width;
      ctx.font = `400 ${supPx}px ${slabFont}`;
      const supW = ctx.measureText(m[2]).width;
      const totalW = numW + supW + 2;
      const sx = W / 2 - totalW / 2;

      ctx.textAlign = 'left';
      ctx.font = `400 ${numPx}px ${slabFont}`;
      ctx.lineWidth = Math.max(4, Math.round(embH * 0.015));
      ctx.strokeStyle = '#991B1B';
      ctx.strokeText(m[1], sx, cupCy + embH * 0.008);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(m[1], sx, cupCy + embH * 0.008);

      ctx.font = `400 ${supPx}px ${slabFont}`;
      ctx.lineWidth = Math.max(3, Math.round(embH * 0.011));
      ctx.strokeText(m[2], sx + numW + 2, cupCy - embH * 0.022);
      ctx.fillText(m[2], sx + numW + 2, cupCy - embH * 0.022);
    } else {
      const px = Math.round(embH * 0.088);
      ctx.font = `400 ${px}px ${slabFont}`;
      ctx.textAlign = 'center';
      ctx.lineWidth = Math.max(4, Math.round(embH * 0.014));
      ctx.strokeStyle = '#991B1B';
      ctx.strokeText(ed, W / 2, cupCy, embW * 0.28);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(ed, W / 2, cupCy, embW * 0.28);
    }
    ctx.restore();
  }

  // 2. Editable Title Sponsor / Prefix inside top of blue shield (e.g., "GRACE")
  const shieldInnerW = embW * 0.66;
  let curY = embTop + embH * 0.295;
  const prefix = (opts.prefix || '').trim().toUpperCase();
  if (prefix) {
    let prefPx = Math.round(embH * 0.098);
    ctx.save();
    ctx.font = `400 ${prefPx}px ${slabFont}`;
    while (ctx.measureText(prefix).width > shieldInnerW && prefPx > 16) {
      prefPx -= 2;
      ctx.font = `400 ${prefPx}px ${slabFont}`;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 8;
    ctx.lineWidth = Math.max(3, Math.round(embH * 0.012));
    ctx.strokeStyle = '#07142B';
    ctx.strokeText(prefix, W / 2, curY);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(prefix, W / 2, curY);
    ctx.restore();
    curY += prefPx * 1.05;
  } else {
    curY += embH * 0.04;
  }

  // 3. Editable Stacked Metallic Gold Tournament Title (e.g., "TAAL / BARAHI / CUP")
  const titleWords = (opts.title || 'TOURNAMENT CUP').trim().toUpperCase().split(/\s+/).filter(Boolean);
  const titleLines =
    titleWords.length <= 3
      ? titleWords
      : [
          titleWords.slice(0, Math.ceil(titleWords.length / 3)).join(' '),
          titleWords.slice(Math.ceil(titleWords.length / 3), Math.ceil((titleWords.length * 2) / 3)).join(' '),
          titleWords.slice(Math.ceil((titleWords.length * 2) / 3)).join(' '),
        ].filter(Boolean);
  const titleBottomY = embTop + embH * 0.67;
  const titleAvailH = Math.max(40, titleBottomY - curY);
  const lineStep = titleAvailH / Math.max(1, titleLines.length);
  const baseTitlePx = Math.min(Math.round(lineStep * 0.92), Math.round(embH * 0.125));

  titleLines.forEach((line, idx) => {
    let px = baseTitlePx;
    ctx.save();
    ctx.font = `400 ${px}px ${slabFont}`;
    while (ctx.measureText(line).width > shieldInnerW && px > 16) {
      px -= 2;
      ctx.font = `400 ${px}px ${slabFont}`;
    }
    const ly = curY + idx * lineStep + lineStep * 0.5;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Extruded dark shadow matching reference poster
    ctx.fillStyle = '#1A0E02';
    ctx.fillText(line, W / 2 + 2, ly + 4);
    ctx.lineWidth = Math.max(3.5, Math.round(embH * 0.013));
    ctx.strokeStyle = '#3B2104';
    ctx.strokeText(line, W / 2, ly);
    ctx.fillStyle = goldLinearGrad(ctx, W / 2, ly - px * 0.5, W / 2, ly + px * 0.5);
    ctx.fillText(line, W / 2, ly);
    ctx.restore();
  });

  // 4. Editable Gold Ribbon Subtitle (e.g., "9A SIDE FOOTBALL / TOURNAMENT")
  const ribbonText = (opts.ribbon || '').trim().toUpperCase();
  if (ribbonText) {
    const rWords = ribbonText.split(/\s+/);
    let r1 = ribbonText;
    let r2 = '';
    if (rWords.length >= 3) {
      const splitIdx = Math.ceil(rWords.length * 0.65);
      r1 = rWords.slice(0, splitIdx).join(' ');
      r2 = rWords.slice(splitIdx).join(' ');
    }
    const ribCy = embTop + embH * 0.90;
    const ribMaxW = embW * 0.60;
    ctx.save();
    ctx.fillStyle = '#0A111F';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (r2) {
      const px = Math.max(12, Math.round(embH * 0.044));
      ctx.font = `400 ${px}px ${slabFont}`;
      ctx.fillText(r1, W / 2, ribCy - px * 0.56, ribMaxW);
      ctx.fillText(r2, W / 2, ribCy + px * 0.56, ribMaxW);
    } else {
      const px = Math.max(13, Math.round(embH * 0.052));
      ctx.font = `400 ${px}px ${slabFont}`;
      ctx.fillText(r1, W / 2, ribCy, ribMaxW);
    }
    ctx.restore();
  }

  return embTop + embH + 8;
}

/**
 * Draws the gold-bordered dark-glass Date/Time & Location pill anchored at the
 * bottom of the Content Section for the FEWA FC Template.
 */
function drawFewaDateVenuePill(
  ctx: CanvasRenderingContext2D,
  W: number,
  contentBottom: number,
  padX: number,
  format: TournamentGraphicFormat,
  info: { day: string; date: string; venue: string; address: string },
): number {
  if (!info.day && !info.date && !info.venue && !info.address) return 0;
  const isSquare = format === 'square';
  const isStory = format === 'story';
  const pillW = Math.min(W - padX * 2, W - 136);
  const pillH = isSquare ? 68 : isStory ? 100 : 82;
  const pillX = (W - pillW) / 2;
  const pillY = contentBottom - pillH;

  ctx.save();
  roundRect(ctx, pillX, pillY, pillW, pillH, pillH * 0.25);
  ctx.fillStyle = 'rgba(6, 10, 14, 0.82)';
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#D4A537';
  ctx.stroke();

  const hasDate = Boolean(info.day || info.date);
  const hasVenue = Boolean(info.venue || info.address);
  const iconS = isSquare ? 32 : isStory ? 46 : 40;

  if (hasDate && hasVenue) {
    const midX = pillX + pillW * 0.46;
    ctx.strokeStyle = 'rgba(212, 165, 55, 0.7)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(midX, pillY + 13);
    ctx.lineTo(midX, pillY + pillH - 13);
    ctx.stroke();

    drawFewaCalendarIcon(ctx, pillX + 26, pillY + (pillH - iconS) / 2, iconS);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const dx = pillX + 26 + iconS + 16;
    const dMaxW = midX - dx - 12;
    if (info.day && info.date) {
      ctx.font = `700 ${isSquare ? 17 : isStory ? 25 : 21}px ${BODY_FONT}`;
      ctx.fillText(info.day.toUpperCase(), dx, pillY + pillH * 0.34, dMaxW);
      ctx.font = `800 ${isSquare ? 18 : isStory ? 26 : 23}px ${BODY_FONT}`;
      ctx.fillText(info.date.toUpperCase(), dx, pillY + pillH * 0.68, dMaxW);
    } else {
      ctx.font = `800 ${isSquare ? 19 : isStory ? 27 : 23}px ${BODY_FONT}`;
      ctx.fillText((info.date || info.day).toUpperCase(), dx, pillY + pillH * 0.50, dMaxW);
    }

    drawFewaPinIcon(ctx, midX + 36, pillY + (pillH - iconS) / 2, iconS);
    const vx = midX + 66;
    const vMaxW = (pillX + pillW - 20) - vx;
    if (info.venue && info.address) {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${isSquare ? 21 : isStory ? 29 : 26}px ${BODY_FONT}`;
      ctx.fillText(info.venue, vx, pillY + pillH * 0.35, vMaxW);
      ctx.fillStyle = '#F3C95D';
      ctx.font = `600 ${isSquare ? 14 : isStory ? 18 : 16}px ${BODY_FONT}`;
      ctx.fillText(info.address, vx, pillY + pillH * 0.70, vMaxW);
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${isSquare ? 21 : isStory ? 29 : 26}px ${BODY_FONT}`;
      ctx.fillText(info.venue || info.address, vx, pillY + pillH * 0.50, vMaxW);
    }
  } else if (hasDate) {
    drawFewaCalendarIcon(ctx, pillX + 32, pillY + (pillH - iconS) / 2, iconS);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${isSquare ? 20 : isStory ? 28 : 24}px ${BODY_FONT}`;
    ctx.fillText([info.day, info.date].filter(Boolean).join(' · ').toUpperCase(), pillX + 32 + iconS + 18, pillY + pillH / 2, pillW - iconS - 72);
  } else {
    drawFewaPinIcon(ctx, pillX + 44, pillY + (pillH - iconS) / 2, iconS);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${isSquare ? 21 : isStory ? 29 : 26}px ${BODY_FONT}`;
    ctx.fillText([info.venue, info.address].filter(Boolean).join(' · '), pillX + 74, pillY + pillH / 2, pillW - 96);
  }

  ctx.restore();
  return pillH;
}

function drawGoldFramedTeamPhoto(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  img: HTMLImageElement | null,
  fallbackTeamName: string,
  fallbackCrest: HTMLImageElement | null,
  accentColor: string,
) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = goldLinearGrad(ctx, x, y, x + w, y + h);
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  const frameThick = Math.max(7, Math.round(Math.min(w, h) * 0.024));
  ctx.fillStyle = '#2B1B05';
  ctx.fillRect(x + frameThick, y + frameThick, w - frameThick * 2, h - frameThick * 2);

  const matOffset = frameThick + 3;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(x + matOffset, y + matOffset, w - matOffset * 2, h - matOffset * 2);

  const photoInset = matOffset + 6;
  const px = x + photoInset;
  const py = y + photoInset;
  const pw = w - photoInset * 2;
  const ph = h - photoInset * 2;

  ctx.save();
  ctx.beginPath();
  ctx.rect(px, py, pw, ph);
  ctx.clip();
  if (img) {
    drawCover(ctx, img, px, py, pw, ph, 0.5, 1, 0.5);
  } else {
    const bg = ctx.createLinearGradient(px, py, px, py + ph);
    bg.addColorStop(0, '#0D2247');
    bg.addColorStop(1, '#071124');
    ctx.fillStyle = bg;
    ctx.fillRect(px, py, pw, ph);
    if (fallbackCrest) {
      const orbR = Math.min(pw, ph) * 0.28;
      drawBadgeOrb(ctx, fallbackCrest, px + pw / 2, py + ph * 0.44, orbR, fallbackTeamName, accentColor, '#F3C95D');
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.font = `700 ${Math.max(16, Math.round(ph * 0.08))}px ${BODY_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('UPLOAD TEAM PHOTO TO FEATURE HERE', px + pw / 2, py + ph * 0.84, pw - 40);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.font = `700 ${Math.max(18, Math.round(ph * 0.10))}px ${BODY_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('UPLOAD TEAM PHOTO', px + pw / 2, py + ph / 2);
    }
  }
  ctx.restore();
}

function paintBroadcastBackdrop(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  style: TournamentBroadcastStyle,
  clubPrimary: string,
  clubSecondary: string,
  photoImg: HTMLImageElement | null,
  photoDim: number,
  yearText: string,
) {
  if (style === 'photo' && photoImg) {
    drawCover(ctx, photoImg, 0, 0, W, H, 0.5, 1, 0.5);
    const scrim = ctx.createLinearGradient(0, 0, 0, H);
    scrim.addColorStop(0, `rgba(5, 8, 14, ${Math.max(0.35, Math.min(0.9, photoDim))})`);
    scrim.addColorStop(1, `rgba(5, 8, 14, ${Math.min(0.96, photoDim + 0.22)})`);
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, W, H);
    return;
  }

  // Existing app POSTER_STYLES delegate straight to share-card's battle-tested painters
  if (style in POSTER_STYLES) {
    const look = { ...POSTER_STYLES[style as PosterStyle].look, secondary: clubSecondary };
    paintShade(ctx, W, H, clubPrimary, look);
    paintPattern(ctx, W, H, clubPrimary, look);
    return;
  }

  const grad = ctx.createLinearGradient(0, 0, W * 0.4, H);
  if (style === 'ucl') {
    grad.addColorStop(0, '#0A1D6E');
    grad.addColorStop(0.58, '#040B2D');
    grad.addColorStop(1, '#02061C');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    // Cyan & magenta stadium light shafts
    const r1 = ctx.createRadialGradient(W * 0.88, H * 0.12, 0, W * 0.88, H * 0.12, W * 0.55);
    r1.addColorStop(0, 'rgba(0, 229, 255, 0.34)');
    r1.addColorStop(1, 'rgba(0, 229, 255, 0)');
    ctx.fillStyle = r1;
    ctx.fillRect(0, 0, W, H);
    const r2 = ctx.createRadialGradient(W * 0.12, H * 0.84, 0, W * 0.12, H * 0.84, W * 0.55);
    r2.addColorStop(0, 'rgba(225, 29, 143, 0.28)');
    r2.addColorStop(1, 'rgba(225, 29, 143, 0)');
    ctx.fillStyle = r2;
    ctx.fillRect(0, 0, W, H);
    // Geometric starball constellation
    ctx.save();
    ctx.translate(W * 0.72, H * 0.14);
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.16)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const rad = i % 2 === 0 ? 220 : 86;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([10, 14]);
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.beginPath();
    ctx.arc(0, 0, 260, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (style === 'pl') {
    grad.addColorStop(0, '#4B0052');
    grad.addColorStop(0.55, '#37003C');
    grad.addColorStop(1, '#230027');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    // Field of Play diagonal color blocks
    ctx.fillStyle = 'rgba(255, 40, 130, 0.22)';
    ctx.beginPath();
    ctx.moveTo(W * 0.72, 0); ctx.lineTo(W, 0); ctx.lineTo(W, H * 0.3); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(0, 255, 133, 0.16)';
    ctx.beginPath();
    ctx.moveTo(0, H * 0.78); ctx.lineTo(W * 0.32, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(0, 255, 133, 0.14)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-40, H * 0.22); ctx.lineTo(W + 40, H * 0.06); ctx.stroke();
    return;
  }

  if (style === 'fifa26') {
    grad.addColorStop(0, '#14141A');
    grad.addColorStop(0.55, '#0A0A0C');
    grad.addColorStop(1, '#050507');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    // Top 4-colour prism ribbon + side speed blocks + giant year watermark
    const prism = ['#1E40AF', '#E11D48', '#10B981', '#FACC15'];
    prism.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect((W / 4) * i, 0, W / 4 + 1, 14);
    });
    ctx.fillStyle = 'rgba(30,64,175,0.34)'; ctx.fillRect(W - 140, 0, 44, 420);
    ctx.fillStyle = 'rgba(225,29,72,0.34)'; ctx.fillRect(W - 96, 0, 44, 340);
    ctx.fillStyle = 'rgba(16,185,129,0.34)'; ctx.fillRect(W - 52, 0, 52, 260);
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.font = `900 360px ${DISPLAY_FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(yearText.slice(-2) || '26', W - 40, 340);
    ctx.restore();
    return;
  }

  if (style === 'fifacwc') {
    grad.addColorStop(0, '#141210');
    grad.addColorStop(0.6, '#060608');
    grad.addColorStop(1, '#000000');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    const rg = ctx.createRadialGradient(W * 0.8, H * 0.14, 0, W * 0.8, H * 0.14, W * 0.55);
    rg.addColorStop(0, 'rgba(229, 193, 88, 0.28)');
    rg.addColorStop(1, 'rgba(229, 193, 88, 0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#E5C158';
    ctx.fillRect(0, 0, W, 8);
    ctx.save();
    ctx.translate(W * 0.78, H * 0.16);
    ctx.strokeStyle = 'rgba(229,193,88,0.24)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 230, 0, Math.PI * 2); ctx.stroke();
    ctx.rotate(-0.42);
    ctx.beginPath(); ctx.ellipse(0, 0, 290, 100, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.rotate(0.84);
    ctx.strokeStyle = 'rgba(229,193,88,0.14)';
    ctx.beginPath(); ctx.ellipse(0, 0, 290, 100, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    return;
  }

  if (style === 'laliga') {
    grad.addColorStop(0, '#FF5B54');
    grad.addColorStop(0.55, '#FF4B44');
    grad.addColorStop(1, '#D92D27');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(14,14,18,0.16)';
    ctx.beginPath();
    ctx.moveTo(W * 0.68, 0); ctx.lineTo(W, 0); ctx.lineTo(W, H * 0.34); ctx.lineTo(W * 0.82, H * 0.34); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(0, H * 0.8); ctx.lineTo(W, H * 0.65); ctx.stroke();
    return;
  }

  if (style === 'seriea') {
    grad.addColorStop(0, '#0057B8');
    grad.addColorStop(0.58, '#002F6C');
    grad.addColorStop(1, '#001838');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#16A34A'; ctx.fillRect(0, 0, W / 3, 10);
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(W / 3, 0, W / 3, 10);
    ctx.fillStyle = '#DC2626'; ctx.fillRect((W / 3) * 2, 0, W / 3 + 1, 10);
    ctx.fillStyle = 'rgba(56,189,248,0.15)';
    ctx.beginPath(); ctx.moveTo(W * 0.6, 0); ctx.lineTo(W, 0); ctx.lineTo(W, H * 0.36); ctx.lineTo(W * 0.78, H * 0.28); ctx.closePath(); ctx.fill();
    return;
  }

  if (style === 'bundesliga') {
    grad.addColorStop(0, '#272A32');
    grad.addColorStop(0.55, '#16181D');
    grad.addColorStop(1, '#0D0E11');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#D20515';
    ctx.fillRect(0, 0, 18, H);
    ctx.fillStyle = 'rgba(210,5,21,0.26)';
    ctx.beginPath(); ctx.moveTo(W * 0.7, 0); ctx.lineTo(W, 0); ctx.lineTo(W, H * 0.28); ctx.closePath(); ctx.fill();
    return;
  }

  if (style === 'europa') {
    grad.addColorStop(0, '#16161B');
    grad.addColorStop(0.65, '#09090B');
    grad.addColorStop(1, '#000000');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,105,0,0.28)';
    ctx.lineWidth = 34;
    ctx.beginPath(); ctx.moveTo(W * 0.45, -40); ctx.lineTo(W + 40, H * 0.34); ctx.stroke();
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(255,105,0,0.45)';
    ctx.beginPath(); ctx.moveTo(W * 0.56, -40); ctx.lineTo(W + 40, H * 0.26); ctx.stroke();
    return;
  }

  if (style === 'worldcup') {
    grad.addColorStop(0, '#064E3B');
    grad.addColorStop(0.6, '#032221');
    grad.addColorStop(1, '#011414');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#EAB308';
    ctx.fillRect(0, 0, W, 10);
    ctx.save();
    ctx.translate(W * 0.8, H * 0.16);
    ctx.strokeStyle = 'rgba(234,179,8,0.22)';
    ctx.lineWidth = 3;
    ctx.rotate(Math.PI / 4);
    ctx.strokeRect(-120, -120, 240, 240);
    ctx.strokeRect(-80, -80, 160, 160);
    ctx.restore();
    return;
  }

  if (style === 'editorial') {
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(1, '#EEF2F8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = clubPrimary;
    ctx.fillRect(0, 0, W, 14);
    ctx.save();
    ctx.fillStyle = 'rgba(10,16,32,0.045)';
    ctx.font = `900 320px ${DISPLAY_FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(yearText, W - 36, 310);
    ctx.restore();
    return;
  }

  // heritage (default)
  grad.addColorStop(0, clubPrimary);
  grad.addColorStop(0.6, '#0F1D45');
  grad.addColorStop(1, '#070D1F');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  for (let x = 0; x < W; x += 140) ctx.fillRect(x, 0, 70, H);
}

function drawBadgeOrb(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  cx: number,
  cy: number,
  r: number,
  initials: string,
  fill: string,
  ringColor?: string,
) {
  ctx.save();
  // Soft elevation shadow behind the circular medallion
  ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
  ctx.shadowBlur = Math.round(r * 0.45);
  ctx.shadowOffsetY = Math.round(r * 0.14);
  ctx.fillStyle = img ? '#FFFFFF' : fill;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  if (img) {
    drawContain(ctx, img, cx, cy, r * 1.68);
  } else {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${Math.round(r * 0.85)}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials.slice(0, 3).toUpperCase(), cx, cy + 2);
  }
  ctx.restore();

  // Crisp circular border ring so the circle boundary stays unmistakable on both dark and light surfaces
  ctx.save();
  ctx.strokeStyle = ringColor || 'rgba(15, 23, 42, 0.16)';
  ctx.lineWidth = Math.max(2, Math.round(r * 0.06));
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** Returns a wider tile width for horizontal sponsor wordmarks so wide logos stay crisp and legible. */
function logoTileWidth(img: HTMLImageElement | null, h: number, maxRatio = 1.75): number {
  if (!img || !img.naturalWidth || !img.naturalHeight) return h;
  const ratio = img.naturalWidth / img.naturalHeight;
  if (ratio <= 1.35) return h;
  return Math.round(h * Math.min(maxRatio, Math.max(1.38, ratio * 0.85)));
}

function drawLogoTile(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  w: number,
  h: number,
  name: string,
  accent: string,
) {
  ctx.save();
  roundRect(ctx, x, y, w, h, Math.max(4, Math.round(h * 0.18)));
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  if (img) {
    const padX = Math.max(4, Math.round(w * 0.1));
    const padY = Math.max(4, Math.round(h * 0.1));
    const availW = Math.max(8, w - padX * 2);
    const availH = Math.max(8, h - padY * 2);
    const ratio = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1;
    let dw = availW;
    let dh = dw / ratio;
    if (dh > availH) {
      dh = availH;
      dw = dh * ratio;
    }
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  } else {
    const abbr = name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(word => word[0])
      .join('')
      .toUpperCase() || 'SP';
    ctx.fillStyle = accent;
    ctx.font = `900 ${Math.round(h * 0.46)}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(abbr, x + w / 2, y + h / 2 + 1);
  }
  ctx.restore();
}

function drawCalendarIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, size * 0.1);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const top = y + size * 0.18;
  const h = size * 0.76;
  roundRect(ctx, x, top, size, h, size * 0.16);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x, top + h * 0.34);
  ctx.lineTo(x + size, top + h * 0.34);
  ctx.moveTo(x + size * 0.28, y + size * 0.04);
  ctx.lineTo(x + size * 0.28, top + size * 0.08);
  ctx.moveTo(x + size * 0.72, y + size * 0.04);
  ctx.lineTo(x + size * 0.72, top + size * 0.08);
  ctx.stroke();
  ctx.restore();
}

function drawPinIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, size * 0.1);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const cx = x + size * 0.5;
  const r = size * 0.34;
  const cy = y + size * 0.38;
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI * 0.85, Math.PI * 0.15, false);
  ctx.lineTo(cx, y + size * 0.96);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.36, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

type SponsorTierKey = 'platinum' | 'gold' | 'silver' | 'bronze' | 'small';

const TIER_ORDER: SponsorTierKey[] = ['platinum', 'gold', 'silver', 'bronze', 'small'];

const TIER_VISUAL: Record<
  SponsorTierKey,
  { label: string; rail: string; logoH: number; minBoxH: number; maxFont: number; minFont: number; maxPerRow: number }
> = {
  platinum: { label: 'PLATINUM', rail: '#38BDF8', logoH: 46, minBoxH: 58, maxFont: 22, minFont: 16, maxPerRow: 2 },
  gold:     { label: 'GOLD',     rail: '#F59E0B', logoH: 38, minBoxH: 48, maxFont: 19, minFont: 14, maxPerRow: 2 },
  silver:   { label: 'SILVER',   rail: '#CBD5E1', logoH: 30, minBoxH: 40, maxFont: 16, minFont: 13, maxPerRow: 3 },
  bronze:   { label: 'BRONZE',   rail: '#D97706', logoH: 24, minBoxH: 34, maxFont: 14, minFont: 12, maxPerRow: 3 },
  small:    { label: 'PARTNERS', rail: 'rgba(255,255,255,0.34)', logoH: 20, minBoxH: 30, maxFont: 13, minFont: 11, maxPerRow: 4 },
};

function classifySponsorTier(s: TournamentSponsor): SponsorTierKey {
  if (s.placement === 'title') return 'platinum';
  const sz = sponsorSize(s);
  if (sz === 'platinum' || sz === 'gold' || sz === 'silver' || sz === 'bronze') return sz;
  return 'small';
}

/** Draws a blended broadcast card (frosted dark-glass on dark themes, crisp paper on editorial) with a subtle 1px hairline border. */
function drawGlassCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  T: ThemeTokens,
  radius = 10,
) {
  ctx.save();
  roundRect(ctx, x, y, w, h, radius);
  ctx.fillStyle = T.stripBg;
  ctx.fill();
  ctx.strokeStyle = T.stripBorder;
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.restore();
}

/** Wraps text into at most `maxLines` lines, shrinking font size smoothly before ever ellipsizing. */
function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  weight: number,
  maxFont: number,
  minFont: number,
  family: string,
  maxLines = 2,
): { lines: string[]; fontSize: number; lineHeight: number } {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return { lines: [''], fontSize: maxFont, lineHeight: Math.round(maxFont * 1.15) };

  const layout = (size: number) => {
    ctx.font = `${weight} ${size}px ${family}`;
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (!current || ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    return lines;
  };

  for (let size = maxFont; size >= minFont; size -= 2) {
    const lines = layout(size);
    if (lines.length <= maxLines && lines.every(l => ctx.measureText(l).width <= maxWidth)) {
      return { lines, fontSize: size, lineHeight: Math.round(size * 1.14) };
    }
  }

  ctx.font = `${weight} ${minFont}px ${family}`;
  const raw = layout(minFont);
  const clipped = raw.slice(0, maxLines);
  if (raw.length > maxLines) {
    clipped[maxLines - 1] = ellipsize(ctx, raw.slice(maxLines - 1).join(' '), maxWidth);
  } else {
    clipped[clipped.length - 1] = ellipsize(ctx, clipped[clipped.length - 1], maxWidth);
  }
  return { lines: clipped, fontSize: minFont, lineHeight: Math.round(minFont * 1.14) };
}

export async function drawTournamentGraphic(opts: TournamentGraphicOptions): Promise<Blob> {
  const {
    club,
    tournament,
    participants,
    matches,
    standings,
    scorers,
    sponsors,
    template,
    format,
    style,
    showPresents = true,
    showSponsors = true,
    showQr = true,
    qrDataUrl,
    photoSrc,
    photoDim = 0.64,
    selectedGroup,
    scheduleFilter = 'all',
    schedulePage = 0,
    spotlightSponsorId,
    spotlightMessage,
    featuredTeamId,
    featuredTeamName,
    featuredTeamEyebrow,
    featuredTeamPhotoSrc,
    fewaHostClub,
    fewaPresents,
    fewaEdition,
    fewaPrefix,
    fewaTitle,
    fewaRibbon,
    fewaDateLine1,
    fewaDateLine2,
    fewaVenue,
    fewaAddress,
    fewaShowLeftBadge = true,
    fewaLeftBadgeSrc,
    fewaShowAnfaBadge = true,
    fewaRightBadgeSrc,
    hnfcTitle,
    hnfcYear,
    hnfcPresenterName,
    hnfcPresents,
    hnfcPartnerId,
    hnfcPartnerLabel,
    hnfcDate,
    hnfcVenue,
    hnfcShowCrest = true,
    hnfcCrestSrc,
    sectionConfig,
    clubLink,
  } = opts;

  const { w: W, h: H } = CARD_SIZES[format];
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const resolvedColors = resolveGraphicColors(sectionConfig?.colors, {
    primary: club.primary_color || '#1D4ED8',
    secondary: club.secondary_color || '#0F172A',
    accent: club.accent_color || '#F59E0B',
  });
  const clubPrimary = hex(resolvedColors.primary, '#1D4ED8');
  const clubSecondary = hex(resolvedColors.secondary, '#0F172A');
  const T = tokensFor(style, clubPrimary);
  if (sectionConfig?.colors?.accent) {
    T.accent = resolvedColors.accent;
    T.tagBg = resolvedColors.accent;
    T.scoreBg = resolvedColors.accent;
  }
  if (sectionConfig?.colors?.secondary) {
    T.accent2 = clubSecondary;
  }

  const activeSponsors = inOrder(sponsors).filter(s => s.is_active !== false);
  const graphicSponsors = tournamentSponsorsToGraphic(activeSponsors);

  // Build stage tag text
  const tplMeta = TOURNAMENT_TEMPLATES.find(t => t.id === template) || TOURNAMENT_TEMPLATES[0];
  let stageTagText = tplMeta.tag;
  if (template === 'schedule') {
    const filteredAll = filterScheduleMatches(matches, scheduleFilter);
    const pageSz = schedulePageSize(format);
    const totalPages = Math.max(1, Math.ceil(filteredAll.length / pageSz));
    const safePage = Math.min(Math.max(0, schedulePage), totalPages - 1);
    const filterSuffix = scheduleFilter === 'group'
      ? 'GROUPS'
      : scheduleFilter === 'knockout'
      ? 'KNOCKOUT'
      : scheduleFilter.startsWith('pitch:')
      ? scheduleFilter.slice(6).toUpperCase()
      : '';
    if (filterSuffix && totalPages > 1) stageTagText = `${filterSuffix} · ${safePage + 1}/${totalPages}`;
    else if (filterSuffix) stageTagText = `SCHEDULE · ${filterSuffix}`;
    else if (totalPages > 1) stageTagText = `MATCHDAY · ${safePage + 1}/${totalPages}`;
  }

  // Date/time and location metadata
  const parsedDate = tournament.start_date ? new Date(tournament.start_date) : null;
  const validDate = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null;
  const datePart = validDate
    ? validDate.toLocaleDateString(DATE_LOCALE, { weekday: 'short', day: 'numeric', month: 'short' })
    : '';
  const hasExplicitTime = Boolean(tournament.start_date && /T\d{2}:\d{2}/.test(tournament.start_date));
  const timePart = validDate && hasExplicitTime
    ? validDate.toLocaleTimeString(DATE_LOCALE, { hour: 'numeric', minute: '2-digit' })
    : '';
  const dateTimeStr = [datePart, timePart].filter(Boolean).join(' · ');
  const venueStr = (tournament.venue || club.stadium_name || '').trim();
  const metaItems: HeaderMetaItem[] = [
    ...(dateTimeStr ? [{ icon: 'calendar' as const, text: dateTimeStr }] : []),
    ...(venueStr ? [{ icon: 'pin' as const, text: venueStr }] : []),
  ];

  // Merge section config with legacy boolean flags for backwards compatibility
  const resolvedConfig = mergeGraphicConfig(
    defaultGraphicConfig({
      header: {
        showMainSponsor: showPresents,
        mainSponsorMode: 'title-only',
        mainSponsorStyle: 'presents',
      },
      footer: {
        showSponsors: showSponsors && template !== 'sponsors' && template !== 'spotlight',
        sponsorsHeading: 'OFFICIAL TOURNAMENT PARTNERS',
        sponsorStyle: 'logo-and-name',
        showQr,
        qrCtaLine1: template === 'spotlight' ? 'Visit sponsor' : 'Live scores',
        qrCtaLine2: template === 'spotlight' ? 'website' : '& tables',
      },
    }),
    sectionConfig,
  );
  // On dedicated Sponsor templates, avoid duplicating sponsor bars so the centerpiece owns full focus
  if (template === 'sponsors' || template === 'spotlight') {
    resolvedConfig.footer.showSponsors = false;
  }
  if (template === 'spotlight') {
    resolvedConfig.header.showMainSponsor = false;
  }

  // HNFC Template shows the title sponsor and the partner box sponsor up top, so the footer leaves them out
  const hnfcPartner = style !== 'hnfc' || hnfcPartnerId === ''
    ? undefined
    : hnfcPartnerId
      ? activeSponsors.find(s => s.id === hnfcPartnerId)
      : activeSponsors.find(s => s.placement !== 'title');
  const hnfcFooterSponsors = style === 'hnfc'
    ? graphicSponsors.filter(g => g.placement !== 'main' && g.id !== hnfcPartner?.id)
    : graphicSponsors;
  const headerData = {
    clubName: club.name,
    clubShortName: club.short_name || undefined,
    clubLogoUrl: club.logo_url,
    title: tournament.name,
    tag: stageTagText,
    meta: metaItems,
    sponsors: hnfcFooterSponsors,
  };
  const footerData = {
    sponsors: hnfcFooterSponsors,
    qr: qrDataUrl
      ? {
          dataUrl: qrDataUrl,
          ctaLine1: template === 'spotlight' ? 'Visit sponsor' : 'Live scores',
          ctaLine2: template === 'spotlight' ? 'website' : '& tables',
        }
      : null,
    clubLink: clubLink || (club.custom_domain ? club.custom_domain : `itsfootball.club/${club.slug}`),
    clubName: club.name,
  };

  // Measure the presenting sponsor's logo shape first so its header box can fit it
  const titleGraphic = graphicSponsors.find(s => s.placement === 'main' && s.logoUrl);
  if (titleGraphic) {
    const img = (await loadGraphicSponsors([titleGraphic], 1)).get(titleGraphic.id)?.img;
    const iw = img ? ('naturalWidth' in img ? img.naturalWidth : img.width) : 0;
    const ih = img ? ('naturalHeight' in img ? img.naturalHeight : img.height) : 0;
    if (iw && ih) titleGraphic.logoAspect = iw / ih;
  }

  // The draw only needs room for its group cards; the rest can go to the sponsors
  let contentH: number | undefined;
  if (template === 'groups' && style !== 'fewafc' && style !== 'hnfc') {
    const counts = new Map<string, number>();
    participants.forEach(p => {
      const g = (p.group || 'A').replace(/^Group\s+/i, '');
      counts.set(g, (counts.get(g) || 0) + 1);
    });
    const nGroups = Math.min(4, Math.max(1, counts.size));
    const gridRows = Math.ceil(nGroups / (nGroups <= 1 ? 1 : 2));
    const mostTeams = Math.max(2, ...[...counts.values()].map(n => Math.min(n, 6)));
    contentH = gridRows * Math.min(360, 52 + mostTeams * 64) + 22 * (gridRows - 1) + 48;
  } else if (template === 'schedule' && style !== 'fewafc' && style !== 'hnfc') {
    // Fixture strips stop growing at 118px, so a short page leaves room for the sponsors
    const pageSz = schedulePageSize(format);
    const all = filterScheduleMatches(matches, scheduleFilter);
    const n = Math.max(1, Math.min(pageSz, all.length - Math.min(Math.max(0, schedulePage), Math.max(0, Math.ceil(all.length / pageSz) - 1)) * pageSz));
    contentH = n * 118 + 14 * (n - 1) + 48;
  } else if (template === 'scorers' && style !== 'fewafc' && style !== 'hnfc') {
    const n = Math.max(1, Math.min(5, scorers.length));
    contentH = n * 110 + 14 * (n - 1) + 48;
  }

  const layout = computeGraphicLayout({
    format,
    config: resolvedConfig,
    header: headerData,
    footer: footerData,
    contentH,
  });

  const graphicTheme = {
    ...createGraphicTheme({
      mode: style === 'editorial' ? 'light' : 'dark',
      primary: clubPrimary,
      secondary: clubSecondary,
      accent: T.accent,
      footerBg: T.footBg,
    }),
    ink: T.ink,
    muted: T.muted,
    tagBg: T.tagBg,
    tagInk: T.tagInk,
    divider: T.divider,
    footerInk: T.footInk,
  };

  // Preload images in parallel
  const teamCrestMap = new Map<string, HTMLImageElement | null>();
  const sponsorImgMap = new Map<string, HTMLImageElement | null>();

  const isFewa = style === 'fewafc';
  const isHnfc = style === 'hnfc';
  const hnfcTitleSp = isHnfc ? titleSponsor(activeSponsors) : undefined;
  const [
    fonts,
    slabFont,
    clubImg,
    photoImg,
    teamPhotoImg,
    fewaBgImg,
    fewaEmblemImg,
    fewaCrestImg,
    fewaAnfaImg,
    fewaCustomLeftImg,
    fewaCustomRightImg,
    qrImg,
    hnfcAssets,
    loadedGraphicSponsors,
  ] = await Promise.all([
    loadGraphicFonts(),
    isFewa || template === 'team' ? loadFewaSlabFont() : Promise.resolve(FEWA_SLAB_FALLBACK),
    crest(club.logo_url),
    style === 'photo' && (photoSrc || tournament.banner_url)
      ? loadImage(photoSrc || tournament.banner_url || '')
      : Promise.resolve(null),
    template === 'team' && featuredTeamPhotoSrc
      ? loadImage(featuredTeamPhotoSrc)
      : Promise.resolve(null),
    isFewa ? loadImage(FEWA_BG_URL) : Promise.resolve(null),
    isFewa ? loadImage(FEWA_EMBLEM_URL) : Promise.resolve(null),
    isFewa && fewaShowLeftBadge && !fewaLeftBadgeSrc ? loadImage(FEWA_CREST_URL) : Promise.resolve(null),
    isFewa && fewaShowAnfaBadge && !fewaRightBadgeSrc ? loadImage(FEWA_ANFA_URL) : Promise.resolve(null),
    isFewa && fewaShowLeftBadge && fewaLeftBadgeSrc ? loadImage(fewaLeftBadgeSrc) : Promise.resolve(null),
    isFewa && fewaShowAnfaBadge && fewaRightBadgeSrc ? loadImage(fewaRightBadgeSrc) : Promise.resolve(null),
    resolvedConfig.footer.showQr && qrDataUrl ? loadImage(qrDataUrl) : Promise.resolve(null),
    isHnfc
      ? Promise.all([
          loadHnfcFonts(),
          hnfcShowCrest ? loadImage(hnfcCrestSrc || HNFC_CREST_URL) : Promise.resolve(null),
          hnfcTitleSp?.logo_url ? loadImage(hnfcTitleSp.logo_url) : Promise.resolve(null),
          hnfcPartner?.logo_url ? loadImage(hnfcPartner.logo_url) : Promise.resolve(null),
        ])
      : Promise.resolve(null),
    loadGraphicSponsors(
      template === 'sponsors' || template === 'spotlight'
        ? graphicSponsors
        : [...layout.mainSponsors, ...layout.footerSponsors],
      24,
      {
        removeLogoBg: resolvedConfig.footer.removeLogoBg,
        logoBgTolerance: resolvedConfig.footer.logoBgTolerance,
        logoBgRemoveInterior: resolvedConfig.footer.logoBgRemoveInterior,
      },
    ),
    Promise.all(
      participants.slice(0, 16).map(async p => {
        teamCrestMap.set(p.id, p.logo_url ? await crest(p.logo_url) : null);
      }),
    ),
    Promise.all(
      activeSponsors.slice(0, 16).map(async s => {
        sponsorImgMap.set(s.id, s.logo_url ? await loadImage(s.logo_url) : null);
      }),
    ),
  ]);

  const yearMatch = (tournament.season || tournament.name || '').match(/\d{4}/);
  const yearText = yearMatch ? yearMatch[0] : String(new Date().getFullYear());

  // 0. Full-Bleed Backdrop
  if (isFewa) {
    ctx.fillStyle = '#05070B';
    ctx.fillRect(0, 0, W, H);
    if (fewaBgImg) {
      drawCover(ctx, fewaBgImg, 0, 0, W, H, 0.5, 1, 0.5);
    }
    const topFade = ctx.createLinearGradient(0, 0, 0, H * 0.22);
    topFade.addColorStop(0, 'rgba(0,0,0,0.45)');
    topFade.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topFade;
    ctx.fillRect(0, 0, W, H * 0.22);
  } else if (isHnfc) {
    drawHnfcBackdrop(ctx, W, H);
  } else {
    paintBroadcastBackdrop(ctx, W, H, style, clubPrimary, clubSecondary, photoImg, photoDim, yearText);
  }

  // 1. Top Section (Modular Header or FEWA FC Template Emblem Header)
  const PAD = layout.pad;
  let bodyTop = layout.contentRect.y;
  let bodyBottom = layout.contentRect.y + layout.contentRect.h;

  if (isFewa) {
    const titleSp = titleSponsor(sponsors);
    const editionMatch = (tournament.name || '').trim().match(/^(\d+(?:st|nd|rd|th))\s+(.+)$/i);
    const defaultEdition = editionMatch ? editionMatch[1].toUpperCase() : '';
    const defaultTitle = editionMatch ? editionMatch[2] : tournament.name;
    const defaultPrefix = titleSp?.name || '';
    const defaultRibbon =
      tournament.format === 'knockout'
        ? 'KNOCKOUT FOOTBALL TOURNAMENT'
        : tournament.format === 'league'
          ? 'LEAGUE FOOTBALL TOURNAMENT'
          : 'FOOTBALL TOURNAMENT';

    const fewaHeaderH =
      resolvedConfig.header.enabled !== false
        ? drawFewaTopSection(ctx, W, format, slabFont, {
            hostClub: fewaHostClub !== undefined ? fewaHostClub : club.name,
            presents: fewaPresents !== undefined ? fewaPresents : 'PRESENTS',
            edition: fewaEdition !== undefined ? fewaEdition : defaultEdition,
            prefix: fewaPrefix !== undefined ? fewaPrefix : defaultPrefix,
            title: fewaTitle !== undefined ? fewaTitle : defaultTitle,
            ribbon: fewaRibbon !== undefined ? fewaRibbon : defaultRibbon,
            showCrest: fewaShowLeftBadge && resolvedConfig.header.showLogo !== false,
            showRightBadge: fewaShowAnfaBadge,
            // Fewa FC uses the bundled transparent crest; its uploaded club logo has a white background.
            crestImg: fewaCustomLeftImg || (club.slug === 'fewa-fc' ? fewaCrestImg : null) || clubImg || fewaCrestImg,
            emblemImg: fewaEmblemImg,
            anfaImg: fewaCustomRightImg || fewaAnfaImg,
          })
        : 0;

    const topGap = fewaHeaderH > 0 ? 12 : 44;
    const bottomGap = layout.footerMetrics.enabled ? 16 : 32;
    bodyTop = fewaHeaderH + topGap;
    bodyBottom = H - layout.footerMetrics.totalH - bottomGap;

    // Anchor Date/Time & Location pill at the bottom of the Content Section
    if (resolvedConfig.header.showSubtitle !== false) {
      const defaultDay = validDate
        ? validDate.toLocaleDateString(DATE_LOCALE, { weekday: 'long' }).toUpperCase()
        : '';
      const defaultFullDate = validDate
        ? validDate.toLocaleDateString(DATE_LOCALE, { day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase()
        : '';
      const rawVenue = (tournament.venue || club.stadium_name || '').trim();
      const venueParts = rawVenue.includes(',')
        ? [rawVenue.split(',')[0].trim(), `(${rawVenue.split(',').slice(1).join(',').trim()})`]
        : [rawVenue, ''];

      const pillH = drawFewaDateVenuePill(ctx, W, bodyBottom, PAD, format, {
        day: fewaDateLine1 !== undefined ? fewaDateLine1 : defaultDay,
        date: fewaDateLine2 !== undefined ? fewaDateLine2 : defaultFullDate,
        venue: fewaVenue !== undefined ? fewaVenue : venueParts[0],
        address: fewaAddress !== undefined ? fewaAddress : venueParts[1],
      });
      if (pillH > 0) {
        bodyBottom -= pillH + (format === 'square' ? 12 : format === 'story' ? 22 : 14);
      }
    }
  } else if (isHnfc && hnfcAssets) {
    const [hFonts, hCrest, hPresenter, hPartnerLogo] = hnfcAssets;
    const nameYear = (tournament.name || '').trim().match(/^(.*?)\s*(\d{4})$/);
    let top = 24;
    if (resolvedConfig.header.enabled !== false) {
      top = drawHnfcTopSection(ctx, W, format, hFonts, {
        crestImg: hCrest,
        presenterImg: resolvedConfig.header.showMainSponsor !== false ? hPresenter : null,
        presenterName: hnfcPresenterName !== undefined ? hnfcPresenterName : (hnfcTitleSp?.name || ''),
        presents: hnfcPresents !== undefined ? hnfcPresents : hnfcTitleSp ? 'PRESENTS' : '',
        title: hnfcTitle !== undefined ? hnfcTitle : nameYear ? nameYear[1] : tournament.name,
        year: hnfcYear !== undefined ? hnfcYear : nameYear ? nameYear[2] : yearText,
      });
    }
    if (hnfcPartner && template !== 'sponsors' && template !== 'spotlight') {
      const label = hnfcPartnerLabel !== undefined
        ? hnfcPartnerLabel
        : isPresetCategory(hnfcPartner.category) && hnfcPartner.category !== 'partner' && hnfcPartner.category !== 'media'
          ? `${categoryLabel(hnfcPartner.category)} Partner`
          : categoryLabel(hnfcPartner.category);
      const boxH = drawHnfcPartnerBox(ctx, W, top + 6, format, hFonts, label, hPartnerLogo, hnfcPartner.name);
      if (boxH) top += 6 + boxH;
    }
    bodyTop = top + (format === 'square' ? 10 : 18);
    bodyBottom = H - layout.footerMetrics.totalH - (format === 'square' ? 22 : 34);
    if (resolvedConfig.header.showSubtitle !== false) {
      const defaultDate = validDate
        ? validDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
        : '';
      const barH = drawHnfcDateBar(
        ctx, W, bodyBottom, format, hFonts,
        hnfcDate !== undefined ? hnfcDate : defaultDate,
        hnfcVenue !== undefined ? hnfcVenue : (tournament.venue || club.stadium_name || ''),
      );
      if (barH) bodyBottom -= barH + (format === 'square' ? 10 : 18);
    }
  } else {
    drawHeader(
      ctx,
      headerData,
      layout.mainSponsors,
      resolvedConfig.header,
      layout.headerMetrics,
      layout.W,
      layout.pad,
      layout.scale,
      graphicTheme,
      fonts,
      clubImg,
      loadedGraphicSponsors,
    );
  }

  // 2. Content Section Bounds (Guaranteed non-overlapping ContentRect)
  const bodyH = Math.max(120, bodyBottom - bodyTop);

  // 4. Template-specific Broadcast Data Zone (strictly clipped to ContentRect)
  const teamByName = (name: string) =>
    participants.find(p => p.name.toLowerCase() === name.toLowerCase());

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, bodyTop, W, bodyH);
  ctx.clip();

  if (template === 'promo') {
    const shown = participants.slice(0, format === 'story' ? 16 : 12);
    if (shown.length === 0) {
      ctx.fillStyle = T.muted;
      ctx.font = `700 32px ${DISPLAY_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ADD PARTICIPATING TEAMS TO POPULATE THE CREST GRID', W / 2, bodyTop + bodyH / 2);
    } else {
      // Hallmark balanced row splits (e.g. 1->1, 2->2, 3->3, 4->2+2, 5->3+2, 6->3+3, 7->4+3, 8->4+4)
      const cols = shown.length <= 3 ? shown.length : shown.length === 4 ? 2 : shown.length <= 6 ? 3 : 4;
      const rowChunks: TournamentParticipant[][] = [];
      for (let i = 0; i < shown.length; i += cols) {
        rowChunks.push(shown.slice(i, i + cols));
      }

      const rawOrbR =
        shown.length <= 2 ? 92
        : shown.length <= 4 ? 76
        : shown.length <= 8 ? 62
        : shown.length <= 12 ? 52
        : 46;
      const rawLabelSpace = shown.length <= 4 ? 68 : 56;
      const rawRowGap = shown.length <= 4 ? 38 : 26;
      const rawHeaderH = shown.length >= 2 ? 42 : 0;
      const rawGridH = rawHeaderH + rowChunks.length * (rawOrbR * 2 + rawLabelSpace) + Math.max(0, rowChunks.length - 1) * rawRowGap;
      const fitK = rawGridH > bodyH - 12 && rawGridH > 0 ? Math.max(0.45, (bodyH - 12) / rawGridH) : 1;

      const orbR = Math.round(rawOrbR * fitK);
      const labelSpace = Math.round(rawLabelSpace * fitK);
      const rowGap = Math.round(rawRowGap * fitK);
      const headerH = Math.round(rawHeaderH * fitK);
      const colGap = shown.length <= 2 ? 64 : shown.length <= 4 ? 44 : 26;
      const cellW = Math.min(260, (W - PAD * 2 - colGap * (cols - 1)) / cols);
      const rowBlockH = orbR * 2 + labelSpace;

      const totalGridH = headerH + rowChunks.length * rowBlockH + Math.max(0, rowChunks.length - 1) * rowGap;
      let curY = bodyTop + Math.max(4, (bodyH - totalGridH) / 2);

      if (shown.length >= 2) {
        ctx.fillStyle = T.accent;
        ctx.font = `900 ${Math.max(15, Math.round(22 * fitK))}px ${DISPLAY_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(`${shown.length} PARTICIPATING CLUBS`, W / 2, curY);
        curY += headerH;
      }

      const ringTone = style === 'editorial' || style === 'hnfc' ? 'rgba(10, 16, 32, 0.16)' : T.accent;
      rowChunks.forEach(chunk => {
        const rowW = chunk.length * cellW + Math.max(0, chunk.length - 1) * colGap;
        const rowStartX = (W - rowW) / 2;
        chunk.forEach((p, ci) => {
          const cx = rowStartX + ci * (cellW + colGap) + cellW / 2;
          const cy = curY + orbR;
          drawBadgeOrb(
            ctx,
            teamCrestMap.get(p.id) ?? null,
            cx,
            cy,
            orbR,
            p.short_name || p.name,
            hex(p.color, clubPrimary),
            ringTone,
          );
          const nameWrap = wrapTextLines(
            ctx,
            p.name,
            cellW + colGap * 0.5,
            700,
            Math.max(14, Math.round((shown.length <= 4 ? 26 : 21) * fitK)),
            12,
            BODY_FONT,
            2,
          );
          ctx.fillStyle = T.ink;
          ctx.font = `700 ${nameWrap.fontSize}px ${BODY_FONT}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          nameWrap.lines.forEach((line, li) => {
            ctx.fillText(line, cx, cy + orbR + Math.round(12 * fitK) + li * nameWrap.lineHeight);
          });
        });
        curY += rowBlockH + rowGap;
      });
    }
  } else if (template === 'groups') {
    const grouped = new Map<string, TournamentParticipant[]>();
    participants.forEach(p => {
      const g = (p.group || 'A').replace(/^Group\s+/i, '');
      const list = grouped.get(g) || [];
      list.push(p);
      grouped.set(g, list);
    });
    const entries = [...grouped.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(0, 4);
    const cols = entries.length <= 1 ? 1 : 2;
    const rows = Math.max(1, Math.ceil(entries.length / cols));
    const gap = 22;
    const colW = (W - PAD * 2 - gap * (cols - 1)) / cols;
    // Size the card to the biggest group so a small draw doesn't leave an empty box
    const mostTeams = Math.max(2, ...entries.map(([, list]) => Math.min(list.length, 6)));
    const boxH = Math.min(360, (bodyH - gap * (rows - 1)) / rows, 52 + mostTeams * 64);
    const startY = bodyTop + Math.max(0, (bodyH - (boxH * rows + gap * (rows - 1))) / 2);

    entries.forEach(([grp, list], idx) => {
      const c = idx % cols;
      const r = Math.floor(idx / cols);
      const bx = PAD + c * (colW + gap);
      const by = startY + r * (boxH + gap);
      drawGlassCard(ctx, bx, by, colW, boxH, T, 10);
      const grpHeadH = Math.min(52, Math.max(30, Math.round(boxH * 0.22)));
      ctx.fillStyle = T.scoreBg;
      roundRect(ctx, bx, by, colW, grpHeadH, 10);
      ctx.fill();
      ctx.fillRect(bx, by + grpHeadH - 12, colW, 12);
      ctx.fillStyle = T.scoreInk;
      ctx.font = `800 ${Math.min(22, Math.max(14, Math.round(grpHeadH * 0.46)))}px ${BODY_FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`Group ${grp}`, bx + 18, by + grpHeadH / 2 + 1);
      ctx.font = `600 ${Math.min(17, Math.max(12, Math.round(grpHeadH * 0.35)))}px ${BODY_FONT}`;
      ctx.textAlign = 'right';
      ctx.fillText(`${list.length} teams`, bx + colW - 18, by + grpHeadH / 2 + 1);

      const maxTeams = Math.min(list.length, 6);
      const rowH = Math.max(18, (boxH - grpHeadH) / mostTeams);
      const orbR = Math.min(20, Math.max(7, Math.floor(rowH * 0.34)));
      const teamPx = Math.min(22, Math.max(11, Math.floor(rowH * 0.54)));
      list.slice(0, maxTeams).forEach((p, ri) => {
        const ry = by + grpHeadH + ri * rowH;
        if (ri > 0) {
          ctx.fillStyle = T.divider;
          ctx.fillRect(bx + 14, ry, colW - 28, 1);
        }
        drawBadgeOrb(ctx, teamCrestMap.get(p.id) ?? null, bx + 18 + orbR, ry + rowH / 2, orbR, p.short_name || p.name, hex(p.color, clubPrimary));
        ctx.fillStyle = T.stripInk;
        ctx.font = `700 ${teamPx}px ${BODY_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(ellipsize(ctx, p.name, colW - (34 + orbR * 2)), bx + 28 + orbR * 2, ry + rowH / 2 + 1);
      });
    });
  } else if (template === 'schedule') {
    const filtered = filterScheduleMatches(matches, scheduleFilter);
    const pageSz = schedulePageSize(format);
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSz));
    const safePage = Math.min(Math.max(0, schedulePage), totalPages - 1);
    const ordered = filtered.slice(safePage * pageSz, (safePage + 1) * pageSz);

    if (ordered.length === 0) {
      ctx.fillStyle = T.muted;
      ctx.font = `600 26px ${BODY_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('No fixtures match this filter yet', W / 2, bodyTop + bodyH / 2);
    } else {
      const gap = Math.min(14, Math.max(6, Math.round(bodyH * 0.02)));
      const rowH = Math.max(36, Math.min(118, (bodyH - gap * Math.max(0, ordered.length - 1)) / Math.max(1, ordered.length)));
      const startY = bodyTop + Math.max(0, (bodyH - (rowH * ordered.length + gap * Math.max(0, ordered.length - 1))) / 2);
      const timePx = Math.min(26, Math.max(13, Math.round(rowH * 0.28)));
      const pitchPx = Math.min(17, Math.max(10, Math.round(rowH * 0.19)));
      const bugH = Math.min(50, Math.max(24, Math.round(rowH * 0.58)));
      const bugW = Math.min(104, Math.max(68, Math.round(bugH * 2.08)));
      const orbR = Math.min(22, Math.max(10, Math.round(rowH * 0.26)));
      const teamMaxPx = Math.min(24, Math.max(13, Math.round(rowH * 0.28)));

      ordered.forEach((m, i) => {
        const ry = startY + i * (rowH + gap);
        const rw = W - PAD * 2;
        drawGlassCard(ctx, PAD, ry, rw, rowH, T, 10);
        ctx.fillStyle = T.accent;
        ctx.fillRect(PAD, ry + Math.round(rowH * 0.1), 6, Math.max(12, Math.round(rowH * 0.8)));

        const ko = kickoff(m);
        ctx.fillStyle = T.stripInk;
        ctx.font = `800 ${timePx}px ${BODY_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(ko.time || 'TBC', PAD + 20, ry + rowH * 0.36);
        ctx.fillStyle = T.stripMuted;
        ctx.font = `600 ${pitchPx}px ${BODY_FONT}`;
        ctx.fillText(ellipsize(ctx, m.pitch_label || m.tournament_group || 'Match', 124), PAD + 20, ry + rowH * 0.72);

        // Centered broadcast matchup: [Home Name] [Home Crest] [ SCORE / VS ] [Away Crest] [Away Name]
        const matchLeft = PAD + 152;
        const matchRight = PAD + rw - 20;
        const midCenter = (matchLeft + matchRight) / 2;
        const bugX = midCenter - bugW / 2;
        const bugY = ry + (rowH - bugH) / 2;

        ctx.fillStyle = T.scoreBg;
        roundRect(ctx, bugX, bugY, bugW, bugH, 8);
        ctx.fill();
        const hasScore = m.status === 'live' || m.status === 'halftime' || m.status === 'completed';
        const bugText = hasScore ? `${m.home_score} – ${m.away_score}` : 'vs';
        ctx.fillStyle = T.scoreInk;
        ctx.font = `800 ${Math.min(hasScore ? 28 : 22, Math.max(13, Math.round(bugH * 0.54)))}px ${BODY_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(bugText, midCenter, bugY + bugH / 2 + 1);

        const homeOrbX = bugX - 12 - orbR;
        const awayOrbX = bugX + bugW + 12 + orbR;
        const sideW = Math.max(80, homeOrbX - orbR - 12 - matchLeft);
        const hp = teamByName(m.home_team_name);
        const ap = teamByName(m.away_team_name);

        drawBadgeOrb(ctx, hp ? (teamCrestMap.get(hp.id) ?? null) : null, homeOrbX, ry + rowH / 2, orbR, hp?.short_name || m.home_team_name, hex(hp?.color, clubPrimary));
        drawBadgeOrb(ctx, ap ? (teamCrestMap.get(ap.id) ?? null) : null, awayOrbX, ry + rowH / 2, orbR, ap?.short_name || m.away_team_name, hex(ap?.color, '#0F172A'));

        const homeFont = fit(ctx, m.home_team_name, 700, teamMaxPx, sideW, BODY_FONT, 12);
        ctx.fillStyle = T.stripInk;
        ctx.font = `700 ${homeFont}px ${BODY_FONT}`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(ellipsize(ctx, m.home_team_name, sideW), homeOrbX - orbR - 12, ry + rowH / 2 + 1);

        const awayFont = fit(ctx, m.away_team_name, 700, teamMaxPx, sideW, BODY_FONT, 12);
        ctx.fillStyle = T.stripInk;
        ctx.font = `700 ${awayFont}px ${BODY_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(ellipsize(ctx, m.away_team_name, sideW), awayOrbX + orbR + 12, ry + rowH / 2 + 1);
      });
    }
  } else if (template === 'standings') {
    const groups = [...new Set(standings.map(s => s.group || 'League'))];
    const activeGroup = selectedGroup && groups.includes(selectedGroup) ? selectedGroup : groups[0];
    const rows = standings.filter(s => (s.group || 'League') === activeGroup).slice(0, 8);
    if (rows.length === 0) {
      ctx.fillStyle = T.muted;
      ctx.font = `700 32px ${DISPLAY_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('STANDINGS WILL APPEAR ONCE TEAMS ARE ADDED', W / 2, bodyTop + bodyH / 2);
    } else {
      const adv = tournament.teams_advancing_per_group ?? 2;
      const tw = W - PAD * 2;
      const headH = Math.min(60, Math.max(34, Math.round(bodyH * 0.14)));
      const subH = Math.min(44, Math.max(24, Math.round(bodyH * 0.10)));
      const rowH = Math.max(20, Math.min(76, (bodyH - headH - subH) / Math.max(4, rows.length)));
      const totalH = headH + subH + rowH * Math.max(1, rows.length);
      const startY = bodyTop + Math.max(0, (bodyH - totalH) / 2);

      ctx.fillStyle = T.stripBg;
      ctx.fillRect(PAD, startY, tw, totalH);
      ctx.fillStyle = T.scoreBg;
      ctx.fillRect(PAD, startY, tw, headH);
      ctx.fillStyle = T.scoreInk;
      ctx.font = `900 ${Math.min(32, Math.max(18, Math.round(headH * 0.54)))}px ${DISPLAY_FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(activeGroup ? `${activeGroup.toUpperCase()} STANDINGS` : 'STANDINGS', PAD + 22, startY + headH / 2);
      if (adv > 0 && groups.length > 1) {
        ctx.textAlign = 'right';
        ctx.font = `800 ${Math.min(22, Math.max(14, Math.round(headH * 0.38)))}px ${DISPLAY_FONT}`;
        ctx.fillText(`TOP ${adv} QUALIFY`, PAD + tw - 22, startY + headH / 2);
      }

      // Column headers
      const colY = startY + headH + subH / 2;
      ctx.fillStyle = T.stripMuted;
      ctx.font = `800 ${Math.min(20, Math.max(12, Math.round(subH * 0.48)))}px ${BODY_FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText('POS · TEAM', PAD + 24, colY);
      ctx.textAlign = 'right';
      ctx.fillText('P', PAD + tw - 250, colY);
      ctx.fillText('W', PAD + tw - 180, colY);
      ctx.fillText('GD', PAD + tw - 102, colY);
      ctx.fillText('PTS', PAD + tw - 24, colY);

      const rankPx = Math.min(28, Math.max(13, Math.round(rowH * 0.56)));
      const namePx = Math.min(24, Math.max(12, Math.round(rowH * 0.50)));
      const ptsPx = Math.min(28, Math.max(13, Math.round(rowH * 0.56)));

      rows.forEach((s, i) => {
        const ry = startY + headH + subH + i * rowH;
        ctx.fillStyle = T.divider;
        ctx.fillRect(PAD, ry, tw, 1.5);
        if (i < adv) {
          ctx.fillStyle = '#10B981';
          ctx.fillRect(PAD, ry, 10, rowH);
        }
        const p = participants.find(x => x.id === s.team_id) || teamByName(s.name);
        ctx.fillStyle = T.stripMuted;
        ctx.font = `900 ${rankPx}px ${DISPLAY_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(i + 1), PAD + 24, ry + rowH / 2 + 1);

        const crestR = Math.min(18, Math.max(7, Math.round(rowH * 0.30)));
        drawBadgeOrb(
          ctx,
          p ? (teamCrestMap.get(p.id) ?? null) : null,
          PAD + 68,
          ry + rowH / 2,
          crestR,
          p?.short_name || s.short_name || s.name,
          hex(p?.color, clubPrimary),
        );

        ctx.fillStyle = T.stripInk;
        ctx.font = `700 ${namePx}px ${BODY_FONT}`;
        ctx.fillText(ellipsize(ctx, s.name, tw - 406), PAD + 98, ry + rowH / 2 + 1);
        ctx.textAlign = 'right';
        ctx.fillText(String(s.played), PAD + tw - 250, ry + rowH / 2 + 1);
        ctx.fillText(String(s.won), PAD + tw - 180, ry + rowH / 2 + 1);
        ctx.fillText(s.goal_difference > 0 ? `+${s.goal_difference}` : String(s.goal_difference), PAD + tw - 102, ry + rowH / 2 + 1);
        ctx.font = `800 ${ptsPx}px ${BODY_FONT}`;
        ctx.fillText(String(s.points), PAD + tw - 24, ry + rowH / 2 + 1);
      });
    }
  } else if (template === 'bracket') {
    const ko = matches.filter(m => m.tournament_stage && m.tournament_stage !== 'group');
    if (ko.length === 0) {
      ctx.fillStyle = T.muted;
      ctx.font = `600 26px ${BODY_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Knockout fixtures will appear once the draw is set', W / 2, bodyTop + bodyH / 2);
    } else {
      const semis = ko.filter(m => m.tournament_stage === 'semi_final').slice(0, 2);
      const finals = ko.filter(m => m.tournament_stage === 'final').slice(0, 1);
      const leftList = semis.length > 0 ? semis : ko.slice(0, 2);
      const rightMatch = finals[0] || (semis.length === 0 ? ko[2] : undefined);

      const gap = 36;
      const singleCol = !rightMatch && leftList.length === 1;
      const colW = singleCol ? Math.min(640, W - PAD * 2) : (W - PAD * 2 - gap) / 2;
      const hasTwoLeft = !singleCol && Boolean(leftList[1]);
      const labelH = 26;
      const vGap = 24;
      const bh = hasTwoLeft
        ? Math.min(144, Math.max(82, Math.floor((bodyH - labelH * 2 - vGap - 16) / 2)))
        : Math.min(144, Math.max(88, Math.floor(bodyH - labelH - 24)));
      const drawKoBox = (x: number, yPos: number, label: string, m: Match) => {
        ctx.fillStyle = T.accent;
        ctx.font = `800 ${Math.max(14, Math.round(18 * (bh / 144)))}px ${BODY_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(label, x, yPos - 6);
        drawGlassCard(ctx, x, yPos, colW, bh, T, 10);
        ctx.fillStyle = T.accent;
        ctx.fillRect(x, yPos + 8, 6, bh - 16);
        ctx.fillStyle = T.divider;
        ctx.fillRect(x + 8, yPos + bh / 2, colW - 8, 1);

        const rowsData = [
          { name: m.home_team_name, sc: m.status === 'upcoming' ? '–' : String(m.home_score) },
          { name: m.away_team_name, sc: m.status === 'upcoming' ? '–' : String(m.away_score) },
        ];
        const orbR = Math.max(12, Math.round(17 * (bh / 144)));
        const nameFont = Math.max(16, Math.round(22 * (bh / 144)));
        const scoreFont = Math.max(18, Math.round(24 * (bh / 144)));
        rowsData.forEach((r, ri) => {
          const ry = yPos + ri * (bh / 2) + bh / 4;
          const tp = teamByName(r.name);
          drawBadgeOrb(
            ctx,
            tp ? (teamCrestMap.get(tp.id) ?? null) : null,
            x + 34,
            ry,
            orbR,
            tp?.short_name || r.name,
            hex(tp?.color, clubPrimary),
          );
          ctx.fillStyle = T.stripInk;
          ctx.font = `700 ${nameFont}px ${BODY_FONT}`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(ellipsize(ctx, r.name, colW - 130), x + 62, ry + 1);
          ctx.fillStyle = T.scoreBg;
          const scBoxH = Math.max(24, bh / 2 - 20);
          roundRect(ctx, x + colW - 64, ry - scBoxH / 2, 50, scBoxH, 6);
          ctx.fill();
          ctx.fillStyle = T.scoreInk;
          ctx.font = `800 ${scoreFont}px ${BODY_FONT}`;
          ctx.textAlign = 'center';
          ctx.fillText(r.sc, x + colW - 39, ry + 1);
        });
      };

      const centerY = bodyTop + bodyH / 2;
      if (singleCol && leftList[0]) {
        drawKoBox((W - colW) / 2, centerY - bh / 2 + labelH / 2, leftList[0].tournament_stage === 'final' ? 'GRAND FINAL' : 'KNOCKOUT MATCH', leftList[0]);
      } else {
        const totalStackH = hasTwoLeft ? bh * 2 + labelH * 2 + vGap : bh + labelH;
        const stackTop = bodyTop + Math.max(4, (bodyH - totalStackH) / 2);
        if (leftList[0]) drawKoBox(PAD, stackTop + labelH, 'SEMI-FINAL 1', leftList[0]);
        if (leftList[1]) drawKoBox(PAD, stackTop + labelH + bh + vGap + labelH, 'SEMI-FINAL 2', leftList[1]);
        if (rightMatch) drawKoBox(PAD + colW + gap, centerY - bh / 2 + labelH / 2, 'GRAND FINAL', rightMatch);
      }
    }
  } else if (template === 'scorers') {
    const top = scorers.slice(0, 5);
    if (top.length === 0) {
      ctx.fillStyle = T.muted;
      ctx.font = `600 26px ${BODY_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Goalscorers will appear once goals are logged', W / 2, bodyTop + bodyH / 2);
    } else {
      const gap = Math.min(14, Math.max(6, Math.round(bodyH * 0.02)));
      const rowH = Math.max(36, Math.min(110, (bodyH - gap * Math.max(0, top.length - 1)) / Math.max(1, top.length)));
      const startY = bodyTop + Math.max(0, (bodyH - (rowH * top.length + gap * Math.max(0, top.length - 1))) / 2);
      const rankPx = Math.min(32, Math.max(15, Math.round(rowH * 0.34)));
      const orbR = Math.min(22, Math.max(10, Math.round(rowH * 0.26)));
      const namePx = Math.min(28, Math.max(14, Math.round(rowH * 0.30)));
      const teamPx = Math.min(18, Math.max(10, Math.round(rowH * 0.20)));
      const bugH = Math.min(58, Math.max(24, Math.round(rowH * 0.62)));
      const bugW = Math.min(88, Math.max(54, Math.round(bugH * 1.52)));
      const goalPx = Math.min(34, Math.max(15, Math.round(bugH * 0.58)));

      top.forEach((sc, i) => {
        const ry = startY + i * (rowH + gap);
        const rw = W - PAD * 2;
        drawGlassCard(ctx, PAD, ry, rw, rowH, T, 10);
        ctx.fillStyle = T.accent;
        ctx.fillRect(PAD, ry + Math.round(rowH * 0.1), 6, Math.max(12, Math.round(rowH * 0.8)));

        ctx.fillStyle = T.accent2;
        ctx.font = `800 ${rankPx}px ${BODY_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(i + 1).padStart(2, '0'), PAD + 26, ry + rowH / 2 + 1);

        const tp = sc.team ? teamByName(sc.team) : undefined;
        let textX = PAD + 96;
        if (sc.team) {
          drawBadgeOrb(
            ctx,
            tp ? (teamCrestMap.get(tp.id) ?? null) : null,
            PAD + 96 + orbR,
            ry + rowH / 2,
            orbR,
            tp?.short_name || sc.team,
            hex(tp?.color, clubPrimary),
          );
          textX = PAD + 110 + orbR * 2;
        }

        ctx.fillStyle = T.stripInk;
        ctx.font = `700 ${namePx}px ${BODY_FONT}`;
        ctx.fillText(ellipsize(ctx, sc.name, rw - (textX - PAD) - bugW - 36), textX, ry + rowH * (sc.team ? 0.36 : 0.52));
        if (sc.team) {
          ctx.fillStyle = T.stripMuted;
          ctx.font = `600 ${teamPx}px ${BODY_FONT}`;
          ctx.fillText(ellipsize(ctx, sc.team, rw - (textX - PAD) - bugW - 36), textX, ry + rowH * 0.72);
        }

        ctx.fillStyle = T.scoreBg;
        roundRect(ctx, PAD + rw - bugW - 20, ry + (rowH - bugH) / 2, bugW, bugH, 8);
        ctx.fill();
        ctx.fillStyle = T.scoreInk;
        ctx.font = `800 ${goalPx}px ${BODY_FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(String(sc.goals), PAD + rw - bugW / 2 - 20, ry + rowH / 2 + 1);
      });
    }
  } else if (template === 'champions') {
    const finalMatch = matches.find(m => m.tournament_stage === 'final' && m.status === 'completed');
    const resolveFinalHomeWon = (m: Match): boolean => {
      if (m.home_score !== m.away_score) return m.home_score > m.away_score;
      const hp = m.home_penalty_score;
      const ap = m.away_penalty_score;
      if (hp != null && ap != null && hp !== ap) return hp > ap;
      if (m.winner_side === 'home' || m.winner_side === 'away') return m.winner_side === 'home';
      return true;
    };
    const winnerName = finalMatch
      ? (resolveFinalHomeWon(finalMatch) ? finalMatch.home_team_name : finalMatch.away_team_name)
      : standings[0]?.name || club.name;
    const wp = teamByName(winnerName);

    // Hallmark § 8: Only show awards that actually exist — never print empty "TBC" boxes
    const awards: { label: string; val: string }[] = [];
    if (scorers[0]) {
      awards.push({ label: 'GOLDEN BOOT', val: `${scorers[0].name} · ${scorers[0].goals} ${scorers[0].goals === 1 ? 'goal' : 'goals'}` });
    }
    if (tournament.player_of_tournament_name) {
      awards.push({ label: 'PLAYER OF TOURNAMENT', val: tournament.player_of_tournament_name });
    }

    // Sequential proportional vertical stack so Crest Orb, Year, Winner Name, Final Score Pill,
    // and Awards Cards NEVER overlap at any bodyH (including 1:1 Square or high Bottom Sponsors %).
    const hasFinal = Boolean(finalMatch);
    const hasAwards = awards.length > 0;
    const baseOrbR = 74;
    const baseYearH = 26;
    const baseNameH = 66;
    const baseScoreH = hasFinal ? 46 : 0;
    const baseAwardH = hasAwards ? 104 : 0;
    const baseGaps = 14 + 10 + (hasFinal ? 18 : 0) + (hasAwards ? 22 : 0);
    const naturalH = baseOrbR * 2 + baseYearH + baseNameH + baseScoreH + baseAwardH + baseGaps;
    const k = naturalH > bodyH - 12 ? Math.max(0.55, (bodyH - 12) / naturalH) : 1;

    const orbR = Math.round(baseOrbR * k);
    const yearPx = Math.max(15, Math.round(22 * k));
    const yearH = Math.round(baseYearH * k);
    const nameMaxPx = Math.max(30, Math.round(62 * k));
    const scoreH = hasFinal ? Math.max(34, Math.round(baseScoreH * k)) : 0;
    const awardH = hasAwards ? Math.max(68, Math.round(baseAwardH * k)) : 0;
    const g1 = Math.max(8, Math.round(14 * k));
    const g2 = Math.max(6, Math.round(10 * k));
    const g3 = hasFinal ? Math.max(10, Math.round(18 * k)) : 0;
    const g4 = hasAwards ? Math.max(12, Math.round(22 * k)) : 0;

    const wSize = fit(ctx, winnerName, 800, nameMaxPx, W - PAD * 2, BODY_FONT, 24);
    const actualNameH = Math.round(wSize * 1.08);
    const totalStackH = orbR * 2 + g1 + yearH + g2 + actualNameH + g3 + scoreH + g4 + awardH;
    let curY = bodyTop + Math.max(6, (bodyH - totalStackH) / 2);

    // 1. Champion Crest Orb
    drawBadgeOrb(ctx, wp ? (teamCrestMap.get(wp.id) ?? null) : clubImg, W / 2, curY + orbR, orbR, winnerName, clubPrimary, T.accent);
    curY += orbR * 2 + g1;

    // 2. Year Champions Eyebrow
    ctx.fillStyle = T.accent;
    ctx.font = `800 ${yearPx}px ${BODY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(`${yearText} CHAMPIONS`, W / 2, curY);
    curY += yearH + g2;

    // 3. Winner Team Name
    ctx.fillStyle = T.ink;
    ctx.font = `800 ${wSize}px ${BODY_FONT}`;
    ctx.fillText(ellipsize(ctx, winnerName, W - PAD * 2), W / 2, curY);
    curY += actualNameH;

    // 4. Final Match Score Pill
    if (finalMatch) {
      curY += g3;
      const hasPens =
        finalMatch.home_score === finalMatch.away_score &&
        finalMatch.home_penalty_score != null &&
        finalMatch.away_penalty_score != null &&
        (finalMatch.home_penalty_score > 0 || finalMatch.away_penalty_score > 0);
      const pensPart = hasPens ? `  (${finalMatch.home_penalty_score}–${finalMatch.away_penalty_score} pens)` : '';
      const scoreStr = `Final  ·  ${finalMatch.home_team_name}  ${finalMatch.home_score} – ${finalMatch.away_score}  ${finalMatch.away_team_name}${pensPart}`;
      const scorePx = Math.max(16, Math.round(22 * k));
      ctx.font = `700 ${scorePx}px ${BODY_FONT}`;
      const sw = Math.min(W - PAD * 2, ctx.measureText(scoreStr).width + 48);
      drawGlassCard(ctx, W / 2 - sw / 2, curY, sw, scoreH, T, 10);
      ctx.fillStyle = T.stripInk;
      ctx.textBaseline = 'middle';
      ctx.fillText(ellipsize(ctx, scoreStr, sw - 24), W / 2, curY + scoreH / 2 + 1);
      curY += scoreH;
    }

    // 5. Tournament Awards Cards (guaranteed below Final Score Pill with clean spacing)
    if (hasAwards) {
      const awardY = Math.min(bodyBottom - awardH - 4, curY + g4);
      const awW = awards.length === 1 ? Math.min(560, W - PAD * 2) : (W - PAD * 2 - 20) / 2;
      const startX = awards.length === 1 ? (W - awW) / 2 : PAD;
      const lblPx = Math.max(12, Math.round(15 * k));
      const valPx = Math.max(18, Math.round(25 * k));
      awards.forEach((aw, i) => {
        const ax = startX + i * (awW + 20);
        drawGlassCard(ctx, ax, awardY, awW, awardH, T, 10);
        ctx.fillStyle = T.accent;
        ctx.fillRect(ax + 12, awardY, awW - 24, 4);
        ctx.fillStyle = T.stripMuted;
        ctx.font = `800 ${lblPx}px ${BODY_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(aw.label, ax + 18, awardY + Math.round(16 * k));
        ctx.fillStyle = T.stripInk;
        ctx.font = `700 ${valPx}px ${BODY_FONT}`;
        ctx.fillText(ellipsize(ctx, aw.val, awW - 36), ax + 18, awardY + Math.round(42 * k));
      });
    }
  } else if (template === 'sponsors') {
    // Dedicated 6-tier logo-first broadcast sponsor pyramid (90% logo stage / 10% sponsor name underneath)
    const isLight = style === 'editorial' || style === 'hnfc';
    const pyramid: {
      title: string;
      rail: string;
      cardH: number;
      cardW: number;
      maxCols: number;
      maxFont: number;
      items: TournamentSponsor[];
    }[] = [
      {
        title: 'PRESENTING PARTNER',
        rail: T.accent,
        cardH: format === 'story' ? 236 : 198,
        cardW: 580,
        maxCols: 1,
        maxFont: 21,
        items: activeSponsors.filter(s => s.placement === 'title').slice(0, 1),
      },
      {
        title: 'PLATINUM PARTNERS',
        rail: '#38BDF8',
        cardH: format === 'story' ? 194 : 168,
        cardW: 430,
        maxCols: 2,
        maxFont: 18,
        items: activeSponsors.filter(s => s.placement !== 'title' && sponsorSize(s) === 'platinum'),
      },
      {
        title: 'GOLD PARTNERS',
        rail: '#F59E0B',
        cardH: format === 'story' ? 168 : 146,
        cardW: 380,
        maxCols: 2,
        maxFont: 16,
        items: activeSponsors.filter(s => s.placement !== 'title' && sponsorSize(s) === 'gold'),
      },
      {
        title: 'SILVER PARTNERS',
        rail: isLight ? '#64748B' : '#CBD5E1',
        cardH: format === 'story' ? 142 : 124,
        cardW: 295,
        maxCols: 3,
        maxFont: 14,
        items: activeSponsors.filter(s => s.placement !== 'title' && sponsorSize(s) === 'silver'),
      },
      {
        title: 'BRONZE PARTNERS',
        rail: '#D97706',
        cardH: format === 'story' ? 124 : 110,
        cardW: 255,
        maxCols: 3,
        maxFont: 13,
        items: activeSponsors.filter(s => s.placement !== 'title' && sponsorSize(s) === 'bronze'),
      },
      {
        title: 'COMMUNITY PARTNERS',
        rail: isLight ? '#64748B' : 'rgba(255,255,255,0.48)',
        cardH: format === 'story' ? 112 : 100,
        cardW: 235,
        maxCols: 4,
        maxFont: 12,
        items: activeSponsors.filter(s => s.placement !== 'title' && sponsorSize(s) === 'small'),
      },
    ].filter(tier => tier.items.length > 0);

    const tierHeadingH = 26;
    const rowGapBase = 14;
    const tierGapBase = 24;

    // Every sponsor is shown: when the tiers don't fit, each tier takes more a row (up to 4 extra)
    const estH = (bump: number) =>
      pyramid.reduce((acc, t, idx) => {
        const cols = Math.min(t.items.length, t.maxCols + (t.maxCols > 1 ? bump : 0));
        const rows = Math.ceil(t.items.length / cols);
        return acc + tierHeadingH + rows * t.cardH * (t.maxCols / Math.max(t.maxCols, cols)) + Math.max(0, rows - 1) * rowGapBase + (idx < pyramid.length - 1 ? tierGapBase : 0);
      }, 0);
    let colBump = 0;
    while (colBump < 4 && estH(colBump) > bodyH) colBump++;
    const rawEstH = estH(colBump);

    const k = rawEstH > bodyH && rawEstH > 0 ? Math.max(0.42, (bodyH - 8) / rawEstH) : 1;
    const scaledTotalH = rawEstH * k;
    const showNameWithLogo = resolvedConfig.footer.showSponsorName !== false;

    let sy = bodyTop + Math.max(4, (bodyH - scaledTotalH) / 2);
    for (const tier of pyramid) {
      if (sy > bodyBottom - 40) break;
      const headingPx = Math.max(11, Math.round(15 * k));
      const headingStep = Math.round(tierHeadingH * k);
      const cols = Math.min(tier.maxCols + (tier.maxCols > 1 ? colBump : 0), tier.items.length);
      const rows = Math.ceil(tier.items.length / cols);
      // Narrower columns get proportionally shorter cards
      const cardH = Math.max(48, Math.round(tier.cardH * k * (tier.maxCols / Math.max(tier.maxCols, cols))));
      const rowGap = Math.max(6, Math.round(rowGapBase * k));
      const colGap = Math.max(10, Math.round(16 * k));
      const maxCardW = Math.round(tier.cardW * Math.min(1, k + 0.12));

      ctx.save();
      ctx.fillStyle = tier.rail;
      ctx.font = `800 ${headingPx}px ${BODY_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(tier.title, W / 2, sy);
      ctx.restore();
      sy += headingStep;

      // Fill rows evenly (4-4-3, not 4-4-2-1)
      const perRow = Math.floor(tier.items.length / rows);
      const extraRows = tier.items.length % rows;
      for (let r = 0; r < rows; r++) {
        const start = r * perRow + Math.min(r, extraRows);
        const rowItems = tier.items.slice(start, start + perRow + (r < extraRows ? 1 : 0));
        const maxAvailW = (W - PAD * 2 - colGap * (rowItems.length - 1)) / rowItems.length;
        const bw = Math.min(maxCardW, maxAvailW);
        const rowTotalW = rowItems.length * bw + Math.max(0, rowItems.length - 1) * colGap;
        const rowStartX = (W - rowTotalW) / 2;
        const by = sy + r * (cardH + rowGap);
        if (by + cardH > bodyBottom) break;

        rowItems.forEach((s, ci) => {
          const bx = rowStartX + ci * (bw + colGap);
          const radius = Math.min(14, Math.round(cardH * 0.12));

          drawGlassCard(ctx, bx, by, bw, cardH, T, radius);

          // Crisp top tier accent bar
          const railH = Math.max(3, Math.round(4 * k));
          ctx.fillStyle = tier.rail;
          roundRect(ctx, bx + radius * 0.5, by, bw - radius, railH, railH / 2);
          ctx.fill();

          const trimmedImg = loadedGraphicSponsors.get(s.id)?.img ?? sponsorImgMap.get(s.id) ?? null;
          const pad = Math.max(6, Math.round(cardH * 0.06));
          const contentTop = by + railH + Math.round(pad * 0.65);
          const availH = Math.max(32, by + cardH - contentTop - Math.round(pad * 0.7));

          if (trimmedImg) {
            const showCaption = showNameWithLogo && Boolean(s.name);
            const captionGap = showCaption ? Math.max(3, Math.round(cardH * 0.025)) : 0;
            const maxLabelW = bw - pad * 2;
            const baseCaptionPx = Math.max(10, Math.round(tier.maxFont * k));
            const wrappedCaption = showCaption
              ? wrapTextLines(ctx, s.name, maxLabelW, 700, baseCaptionPx, Math.max(9, Math.round(baseCaptionPx * 0.65)), BODY_FONT, 2)
              : null;
            // ~90% space to logo stage, ~10% to subtle sponsor name underneath (expands slightly only when 2 lines needed to avoid truncation)
            const naturalTextH = wrappedCaption
              ? wrappedCaption.lines.length * wrappedCaption.lineHeight + 2
              : 0;
            const textAreaH = showCaption
              ? Math.min(Math.round(availH * 0.24), Math.max(Math.round(availH * 0.13), naturalTextH))
              : 0;
            const stageH = Math.max(24, availH - textAreaH - captionGap);
            const stageW = bw - pad * 2;
            const stageX = bx + pad;
            const stageY = contentTop;

            // High-contrast white logo stage
            ctx.fillStyle = '#FFFFFF';
            roundRect(ctx, stageX, stageY, stageW, stageH, Math.min(9, Math.round(stageH * 0.14)));
            ctx.fill();

            const iw = 'naturalWidth' in trimmedImg ? trimmedImg.naturalWidth : trimmedImg.width;
            const ih = 'naturalHeight' in trimmedImg ? trimmedImg.naturalHeight : trimmedImg.height;
            const innerPad = Math.max(3, Math.round(stageH * 0.045));
            const scaleFit = Math.min((stageW - innerPad * 2) / iw, (stageH - innerPad * 2) / ih);
            const dw = iw * scaleFit;
            const dh = ih * scaleFit;
            ctx.drawImage(trimmedImg, stageX + (stageW - dw) / 2, stageY + (stageH - dh) / 2, dw, dh);

            if (showCaption && wrappedCaption) {
              const blockH = wrappedCaption.lines.length * wrappedCaption.lineHeight;
              const textCenterY = stageY + stageH + captionGap + textAreaH / 2;
              const firstLineY = textCenterY - blockH / 2 + wrappedCaption.lineHeight / 2;
              ctx.save();
              ctx.fillStyle = T.stripInk;
              ctx.globalAlpha = 0.92;
              ctx.font = `700 ${wrappedCaption.fontSize}px ${BODY_FONT}`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              wrappedCaption.lines.forEach((line, li) => {
                ctx.fillText(line, bx + bw / 2, firstLineY + li * wrappedCaption.lineHeight);
              });
              ctx.restore();
            }
          } else {
            // Text-only sponsor: bold centered typography (up to 3 lines so long names never truncate)
            const nameWrap = wrapTextLines(
              ctx,
              s.name,
              bw - pad * 2.4,
              800,
              Math.max(14, Math.round(tier.maxFont * 1.25 * k)),
              10,
              BODY_FONT,
              3,
            );
            const blockH = nameWrap.lines.length * nameWrap.lineHeight;
            const startTy = contentTop + (availH - blockH) / 2;
            ctx.fillStyle = T.stripInk;
            ctx.font = `800 ${nameWrap.fontSize}px ${BODY_FONT}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            nameWrap.lines.forEach((line, li) => {
              ctx.fillText(line, bx + bw / 2, startTy + li * nameWrap.lineHeight);
            });
          }
        });
      }

      sy += rows * cardH + Math.max(0, rows - 1) * rowGap + Math.round(tierGapBase * k);
    }
  } else if (template === 'spotlight') {
    // Dedicated Single-Sponsor Hero Spotlight centered inside ContentRect
    const featured = activeSponsors.find(s => s.id === spotlightSponsorId) ?? activeSponsors[0];
    if (!featured) {
      ctx.fillStyle = T.muted;
      ctx.font = `700 30px ${DISPLAY_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ADD A TOURNAMENT SPONSOR TO FEATURE IN THE SPOTLIGHT', W / 2, bodyTop + bodyH / 2);
    } else {
      const isLight = style === 'editorial' || style === 'hnfc';
      const sz = sponsorSize(featured);
      const tierInfo =
        featured.placement === 'title'
          ? { label: 'PRESENTING PARTNER', rail: T.accent }
          : sz === 'platinum'
            ? { label: 'PLATINUM PARTNER', rail: '#38BDF8' }
            : sz === 'gold'
              ? { label: 'GOLD PARTNER', rail: '#F59E0B' }
              : sz === 'silver'
                ? { label: 'SILVER PARTNER', rail: isLight ? '#64748B' : '#CBD5E1' }
                : sz === 'bronze'
                  ? { label: 'BRONZE PARTNER', rail: '#D97706' }
                  : { label: (featured.category || 'OFFICIAL PARTNER').toUpperCase(), rail: T.accent };

      const centerY = bodyTop + bodyH / 2;

      // Subtle volumetric tier glow behind the hero spotlight card
      if (!isLight) {
        ctx.save();
        const glow = ctx.createRadialGradient(W / 2, centerY, 40, W / 2, centerY, W * 0.56);
        glow.addColorStop(0, `${tierInfo.rail}38`);
        glow.addColorStop(0.55, `${tierInfo.rail}12`);
        glow.addColorStop(1, 'transparent');
        ctx.fillStyle = glow;
        ctx.fillRect(0, bodyTop, W, bodyH);
        ctx.restore();
      }

      const cardW = Math.min(W - PAD * 2, 860);
      const cardH = Math.max(200, Math.min(bodyH - 20, format === 'story' ? 880 : format === 'square' ? 540 : 680));
      const sk = Math.min(1, cardH / 540);
      const cx = (W - cardW) / 2;
      const cy = centerY - cardH / 2;
      const cardBottom = cy + cardH - Math.max(10, Math.round(cardH * 0.04));
      const cardRadius = Math.max(16, Math.round(28 * sk));

      ctx.save();
      ctx.shadowColor = isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = 44;
      drawGlassCard(ctx, cx, cy, cardW, cardH, T, cardRadius);
      ctx.restore();

      // Metallic top tier rail
      ctx.fillStyle = tierInfo.rail;
      roundRect(ctx, cx + 44, cy, cardW - 88, Math.max(4, Math.round(7 * sk)), 3.5);
      ctx.fill();

      // Tier eyebrow pill
      const pillY = cy + Math.round(cardH * 0.055);
      const pillH = Math.max(22, Math.round(Math.min(44, cardH * 0.08)));
      const pillFontPx = Math.max(12, Math.round(pillH * 0.46));
      const pillTxt = `★  ${tierInfo.label}`;
      ctx.save();
      ctx.font = `800 ${pillFontPx}px ${BODY_FONT}`;
      const pillW = Math.min(cardW - 80, ctx.measureText(pillTxt).width + Math.round(44 * Math.max(0.65, sk)));
      ctx.fillStyle = isLight ? `${tierInfo.rail}18` : `${tierInfo.rail}24`;
      roundRect(ctx, W / 2 - pillW / 2, pillY, pillW, pillH, pillH / 2);
      ctx.fill();
      ctx.strokeStyle = `${tierInfo.rail}66`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = isLight ? '#0F172A' : tierInfo.rail;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pillTxt, W / 2, pillY + pillH / 2 + 1);
      ctx.restore();

      // Hero Logo Stage (centered, high-contrast white stage with trimmed logo)
      const trimmedImg = loadedGraphicSponsors.get(featured.id)?.img ?? sponsorImgMap.get(featured.id) ?? null;
      const stageTop = pillY + pillH + Math.round(cardH * 0.045);
      const stageW = cardW - Math.round(96 * Math.max(0.6, sk));
      const stageH = Math.round(cardH * (trimmedImg ? 0.44 : 0.38));
      const stageX = W / 2 - stageW / 2;

      if (trimmedImg) {
        ctx.save();
        ctx.shadowColor = isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(0, 0, 0, 0.30)';
        ctx.shadowBlur = 24;
        ctx.fillStyle = '#FFFFFF';
        roundRect(ctx, stageX, stageTop, stageW, stageH, Math.max(12, Math.round(20 * sk)));
        ctx.fill();
        if (isLight) {
          ctx.strokeStyle = '#E2E8F0';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.restore();

        const iw = 'naturalWidth' in trimmedImg ? trimmedImg.naturalWidth : trimmedImg.width;
        const ih = 'naturalHeight' in trimmedImg ? trimmedImg.naturalHeight : trimmedImg.height;
        const innerPad = Math.max(8, Math.round(stageH * 0.09));
        const scaleFit = Math.min((stageW - innerPad * 2) / iw, (stageH - innerPad * 2) / ih);
        const dw = iw * scaleFit;
        const dh = ih * scaleFit;
        drawImageCrisp(ctx, trimmedImg, stageX + (stageW - dw) / 2, stageTop + (stageH - dh) / 2, dw, dh);
      } else {
        // Text-only featured sponsor fills the hero stage with bold typography
        const heroWrap = wrapTextLines(
          ctx,
          featured.name.toUpperCase(),
          stageW - 40,
          900,
          Math.max(24, Math.round(62 * sk)),
          Math.max(16, Math.round(28 * sk)),
          DISPLAY_FONT,
          cardH < 340 ? 2 : 3,
        );
        const blockH = heroWrap.lines.length * heroWrap.lineHeight;
        const startTy = stageTop + Math.max(0, (stageH - blockH) / 2);
        ctx.fillStyle = T.stripInk;
        ctx.font = `900 ${heroWrap.fontSize}px ${DISPLAY_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        heroWrap.lines.forEach((line, li) => {
          ctx.fillText(line, W / 2, startTy + li * heroWrap.lineHeight);
        });
      }

      // Sponsor Name + Custom Shout-out + Website cleanly stacked below logo stage
      let ty = stageTop + stageH + Math.max(8, Math.round(cardH * 0.045));
      const textMaxW = cardW - 88;
      if (trimmedImg && featured.name) {
        const nameMaxPx = Math.max(16, Math.round((format === 'square' ? 34 : 40) * sk));
        const nameMinPx = Math.max(13, Math.round(20 * sk));
        const nameWrap = wrapTextLines(
          ctx,
          featured.name,
          textMaxW,
          800,
          nameMaxPx,
          nameMinPx,
          BODY_FONT,
          cardH < 360 ? 1 : 2,
        );
        if (ty + nameWrap.lines.length * nameWrap.lineHeight <= cardBottom) {
          ctx.fillStyle = T.stripInk;
          ctx.font = `800 ${nameWrap.fontSize}px ${BODY_FONT}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          nameWrap.lines.forEach((line, li) => {
            ctx.fillText(line, W / 2, ty + li * nameWrap.lineHeight);
          });
          ty += nameWrap.lines.length * nameWrap.lineHeight + Math.max(4, Math.round(cardH * 0.022));
        }
      }

      const shoutout = (spotlightMessage || '').trim() || `Proudly supporting ${tournament.name}`;
      const shoutMaxPx = Math.max(13, Math.round(24 * sk));
      const shoutMinPx = Math.max(11, Math.round(16 * sk));
      const shoutWrap = wrapTextLines(
        ctx,
        shoutout,
        textMaxW,
        600,
        shoutMaxPx,
        shoutMinPx,
        BODY_FONT,
        cardH < 340 ? 1 : 2,
      );
      if (ty + shoutWrap.lines.length * shoutWrap.lineHeight <= cardBottom) {
        ctx.fillStyle = T.muted;
        ctx.font = `600 ${shoutWrap.fontSize}px ${BODY_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        shoutWrap.lines.forEach((line, li) => {
          ctx.fillText(line, W / 2, ty + li * shoutWrap.lineHeight);
        });
        ty += shoutWrap.lines.length * shoutWrap.lineHeight + Math.max(4, Math.round(cardH * 0.018));
      }

      const cleanWeb = (featured.website_url || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
      const webPx = Math.max(12, Math.round(22 * sk));
      if (cleanWeb && ty + webPx <= cardBottom) {
        ctx.fillStyle = isLight ? clubPrimary : tierInfo.rail;
        ctx.font = `700 ${webPx}px ${BODY_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(ellipsize(ctx, cleanWeb, textMaxW), W / 2, ty);
      }
    }
  } else if (template === 'team') {
    // Participating Team Spotlight + Gold-Framed Team Photo inside ContentRect
    const selectedParticipant =
      participants.find(p => p.id === featuredTeamId) ?? participants[0] ?? null;
    const teamDisplayName =
      (featuredTeamName || '').trim() || selectedParticipant?.name || club.name || 'PARTICIPATING TEAM';
    const eyebrowText = (featuredTeamEyebrow || 'PARTICIPATING TEAM').trim().toUpperCase();
    const compact = bodyH < 390;
    const isLight = style === 'editorial' || style === 'hnfc';
    const contentW = W - PAD * 2;

    // Gold slab-serif eyebrow
    const eyePx = compact ? 30 : format === 'story' ? 50 : 42;
    const eyeY = bodyTop + eyePx * 0.55;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (!isLight) {
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 12;
    }
    ctx.font = `400 ${eyePx}px ${slabFont}`;
    ctx.fillStyle = isLight ? clubPrimary : goldLinearGrad(ctx, W / 2, eyeY - eyePx * 0.5, W / 2, eyeY + eyePx * 0.5);
    ctx.fillText(eyebrowText, W / 2, eyeY, contentW);

    // Bold slab-serif Team Name
    let teamPx = compact ? 40 : format === 'story' ? 66 : 54;
    ctx.font = `400 ${teamPx}px ${slabFont}`;
    const upperTeam = teamDisplayName.toUpperCase();
    while (ctx.measureText(upperTeam).width > contentW && teamPx > 24) {
      teamPx -= 2;
      ctx.font = `400 ${teamPx}px ${slabFont}`;
    }
    const teamY = eyeY + eyePx * 0.55 + teamPx * 0.58;
    if (!isLight) {
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(0,0,0,0.72)';
      ctx.strokeText(upperTeam, W / 2, teamY);
    }
    ctx.fillStyle = T.ink;
    ctx.fillText(upperTeam, W / 2, teamY);
    ctx.restore();

    // Gold-framed team photo cleanly fitting remaining ContentRect
    const frameTop = teamY + teamPx * 0.55 + (compact ? 10 : 16);
    const availPhotoH = Math.max(100, bodyBottom - frameTop);
    const maxPhotoW = contentW - 24;
    const idealH = Math.min(availPhotoH, Math.round(maxPhotoW * 0.66));
    const photoW = Math.min(maxPhotoW, Math.round(idealH * 1.65));
    const photoX = (W - photoW) / 2;
    const photoY = frameTop + Math.max(0, (availPhotoH - idealH) / 2);

    const fallbackCrest = selectedParticipant ? (teamCrestMap.get(selectedParticipant.id) ?? null) : clubImg;
    drawGoldFramedTeamPhoto(
      ctx,
      photoX,
      photoY,
      photoW,
      idealH,
      teamPhotoImg,
      teamDisplayName,
      fallbackCrest,
      hex(selectedParticipant?.color, clubPrimary),
    );
  }

  ctx.restore();

  // 3. Bottom Section (Modular Footer: Tiered Sponsors + QR + itsfootball.club vector branding)
  drawFooter(
    ctx,
    footerData,
    resolvedConfig.footer,
    layout.footerMetrics,
    layout.W,
    layout.H,
    layout.pad,
    layout.scale,
    graphicTheme,
    fonts,
    loadedGraphicSponsors,
    qrImg,
  );
  if (isHnfc) drawHnfcGrass(ctx, W, H - layout.footerMetrics.totalH, format);

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Failed to export PNG'))), 'image/png');
  });
}
