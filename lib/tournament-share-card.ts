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
import { titleSponsor, sponsorSize, inOrder, type TournamentSponsor } from '@/lib/tournament-sponsors';
import { DATE_LOCALE } from '@/lib/dates';
import type { Club, Match, Tournament, TournamentParticipant, TournamentStanding } from '@/lib/supabase/types';

export type TournamentGraphicTemplate =
  | 'promo'
  | 'groups'
  | 'schedule'
  | 'standings'
  | 'bracket'
  | 'scorers'
  | 'champions'
  | 'sponsors';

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
  // Pro Broadcast (9)
  { id: 'fifa26', group: 'pro', label: 'FIFA 26', desc: 'We Are 26 · Prism & Jet', swatch: 'linear-gradient(135deg,#0a0a0c 30%,#e11d48 55%,#10b981 80%,#facc15)' },
  { id: 'fifacwc', group: 'pro', label: 'FIFA Club WC', desc: 'Obsidian · Champagne Gold Orbit', swatch: 'linear-gradient(135deg,#060608,#e5c158)' },
  { id: 'ucl', group: 'pro', label: 'UCL Night', desc: 'Royal Indigo · Cyan Starball', swatch: 'linear-gradient(135deg,#0a1d6e,#00e5ff)' },
  { id: 'pl', group: 'pro', label: 'Premier League', desc: 'Plum · Electric Mint & Magenta', swatch: 'linear-gradient(135deg,#37003c,#00ff85)' },
  { id: 'laliga', group: 'pro', label: 'LaLiga Coral', desc: 'Pantone 032C Coral · Jet Black', swatch: 'linear-gradient(135deg,#ff4b44,#0e0e12)' },
  { id: 'seriea', group: 'pro', label: 'Serie A Azzurri', desc: 'Faceted Sapphire · Tricolor', swatch: 'linear-gradient(135deg,#0057b8,#38bdf8)' },
  { id: 'bundesliga', group: 'pro', label: 'Bundesliga Steel', desc: 'Crimson · Meisterschale Steel', swatch: 'linear-gradient(135deg,#d20515,#272a32)' },
  { id: 'europa', group: 'pro', label: 'Europa Kinetic', desc: 'Obsidian · Laser Orange', swatch: 'linear-gradient(135deg,#09090b,#ff6900)' },
  { id: 'worldcup', group: 'pro', label: 'Championship Gold', desc: 'Velvet Emerald · Metallic Gold', swatch: 'linear-gradient(135deg,#064e3b,#eab308)' },
  // Club & Matchday Classics (existing app POSTER_STYLES + Editorial + Photo)
  { id: 'classic', group: 'club', label: 'Classic', desc: 'Dark pitch · Dot matrix', swatch: 'linear-gradient(135deg,#162038,#0b1120)' },
  { id: 'club', group: 'club', label: 'Club colour', desc: 'Club primary · Dot matrix', swatch: 'linear-gradient(135deg,#2563eb,#1e3a8a)' },
  { id: 'twotone', group: 'club', label: 'Two-tone', desc: 'Club gradient · Gloss shine', swatch: 'linear-gradient(135deg,#2563eb,#0f172a)' },
  { id: 'stripes', group: 'club', label: 'Kit stripes', desc: 'Vertical club kit stripes', swatch: 'repeating-linear-gradient(90deg,#2563eb 0 6px,#172554 6px 12px)' },
  { id: 'hoops', group: 'club', label: 'Hoops', desc: 'Horizontal midnight hoops', swatch: 'repeating-linear-gradient(0deg,#1e293b 0 6px,#0b132b 6px 12px)' },
  { id: 'chevron', group: 'club', label: 'Chevron', desc: 'Geometric V-chevron · Shine', swatch: 'linear-gradient(135deg,#1e293b,#f59e0b)' },
  { id: 'floodlights', group: 'club', label: 'Floodlights', desc: 'Stadium beams · Halftone', swatch: 'linear-gradient(135deg,#0c1427,#fde047)' },
  { id: 'heritage', group: 'club', label: 'Club Heritage', desc: 'Club primary · Gold crest', swatch: 'linear-gradient(135deg,#1e3a8a,#f59e0b)' },
  { id: 'editorial', group: 'club', label: 'Programme Print', desc: 'Crisp white editorial print', swatch: 'linear-gradient(135deg,#ffffff,#cbd5e1)' },
  { id: 'photo', group: 'club', label: 'Cover Photo', desc: 'Full-bleed cover / upload', swatch: 'linear-gradient(135deg,#14532d,#052e16)' },
];

export const TOURNAMENT_TEMPLATES: { id: TournamentGraphicTemplate; label: string; desc: string; tag: string }[] = [
  { id: 'promo', label: 'Announcement', desc: 'Teams crest grid', tag: 'SAVE THE DATE' },
  { id: 'groups', label: 'Official Draw', desc: 'Group A / B pots', tag: 'OFFICIAL DRAW' },
  { id: 'schedule', label: 'Matchday', desc: 'Broadcast strips', tag: 'MATCHDAY SCHEDULE' },
  { id: 'standings', label: 'Table', desc: 'Points & qual. line', tag: 'GROUP TABLE' },
  { id: 'bracket', label: 'Knockout', desc: 'Semis → Final', tag: 'ROAD TO FINAL' },
  { id: 'scorers', label: 'Golden Boot', desc: 'Top scorers', tag: 'GOLDEN BOOT' },
  { id: 'champions', label: 'Champions', desc: 'Winner & awards', tag: 'CHAMPIONS' },
  { id: 'sponsors', label: 'Thanks Sponsors', desc: 'Tier-sized logos', tag: 'THANK YOU SPONSORS' },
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
  } = opts;

  const { w: W, h: H } = CARD_SIZES[format];
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const clubPrimary = hex(club.primary_color, '#1D4ED8');
  const clubSecondary = hex(club.secondary_color, '#0F172A');
  const T = tokensFor(style, clubPrimary);

  const activeSponsors = inOrder(sponsors).filter(s => s.is_active !== false);
  const presenter = titleSponsor(activeSponsors);
  const footerSponsors = activeSponsors.filter(s => !(showPresents && presenter && s.id === presenter.id));

  // Preload images in parallel
  const teamCrestMap = new Map<string, HTMLImageElement | null>();
  const sponsorImgMap = new Map<string, HTMLImageElement | null>();

  const [clubImg, photoImg, qrImg] = await Promise.all([
    crest(club.logo_url),
    style === 'photo' && (photoSrc || tournament.banner_url)
      ? loadImage(photoSrc || tournament.banner_url || '')
      : Promise.resolve(null),
    showQr && qrDataUrl ? loadImage(qrDataUrl) : Promise.resolve(null),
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

  // 1. Backdrop
  paintBroadcastBackdrop(ctx, W, H, style, clubPrimary, clubSecondary, photoImg, photoDim, yearText);

  const PAD = format === 'story' ? 54 : 60;
  let y = format === 'story' ? 76 : 56;

  // 2. Top Broadcast Masthead (Circular club crest + Title Case name on left, skewed stage ribbon on right)
  drawBadgeOrb(ctx, clubImg, PAD + 34, y + 34, 34, club.short_name || club.name, clubPrimary);
  ctx.fillStyle = T.ink;
  ctx.font = `700 30px ${BODY_FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(ellipsize(ctx, club.name, W - PAD * 2 - 370), PAD + 84, y + 34);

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
  ctx.save();
  ctx.font = `900 24px ${DISPLAY_FONT}`;
  const tagW = ctx.measureText(stageTagText).width + 44;
  const tagH = 42;
  const tagX = W - PAD - tagW;
  const tagY = y + 13;
  ctx.translate(tagX + tagW / 2, tagY + tagH / 2);
  ctx.transform(1, 0, -0.18, 1, 0, 0);
  ctx.fillStyle = T.tagBg;
  ctx.fillRect(-tagW / 2, -tagH / 2, tagW, tagH);
  ctx.transform(1, 0, 0.18, 1, 0, 0);
  ctx.fillStyle = T.tagInk;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(stageTagText, 0, 2);
  ctx.restore();

  // Editorial hairline & generous breathing room separating the organising club masthead from the title lockup
  y += 88;
  ctx.fillStyle = style === 'editorial' ? 'rgba(10, 16, 32, 0.12)' : 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(PAD, y, W - PAD * 2, 1.5);
  y += format === 'story' ? 40 : 32;

  // 3. Presents Sponsor Lockup + Display Tournament Name (Title Case) + Icon-Anchored Meta Row
  if (showPresents && presenter) {
    const pImg = sponsorImgMap.get(presenter.id) ?? null;
    const pLogoH = 48;
    const pLogoW = logoTileWidth(pImg, pLogoH, 1.85);
    const presWrap = wrapTextLines(ctx, presenter.name, W - PAD * 2 - pLogoW - 18, 700, 30, 20, BODY_FONT, 2);
    const blockH = Math.max(pLogoH, presWrap.lines.length * presWrap.lineHeight);
    drawLogoTile(ctx, pImg, PAD, y + Math.max(0, (blockH - pLogoH) / 2), pLogoW, pLogoH, presenter.name, clubPrimary);
    ctx.fillStyle = T.ink;
    ctx.font = `700 ${presWrap.fontSize}px ${BODY_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const textStartY = y + Math.max(0, (blockH - presWrap.lines.length * presWrap.lineHeight) / 2);
    presWrap.lines.forEach((line, li) => {
      ctx.fillText(line, PAD + pLogoW + 14, textStartY + li * presWrap.lineHeight);
    });
    y += blockH + 8;
    ctx.fillStyle = T.accent;
    ctx.font = `800 18px ${BODY_FONT}`;
    ctx.textBaseline = 'top';
    ctx.fillText('PRESENTS', PAD, y);
    y += 28;
  }

  const titleMax = format === 'square' ? 68 : 80;
  const titleWrap = wrapTextLines(ctx, tournament.name, W - PAD * 2, 800, titleMax, 42, BODY_FONT, 2);
  ctx.fillStyle = T.ink;
  ctx.font = `800 ${titleWrap.fontSize}px ${BODY_FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  titleWrap.lines.forEach((line, li) => {
    ctx.fillText(line, PAD, y + li * Math.round(titleWrap.fontSize * 1.08));
  });
  y += titleWrap.lines.length * Math.round(titleWrap.fontSize * 1.08) + 14;

  // Icon-anchored date/time and location metadata in natural Title Case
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

  if (dateTimeStr || venueStr) {
    const iconSz = 22;
    const metaFont = 22;
    ctx.font = `600 ${metaFont}px ${BODY_FONT}`;
    const maxMetaW = W - PAD * 2;
    const dtW = dateTimeStr ? iconSz + 10 + ctx.measureText(dateTimeStr).width : 0;
    const vnW = venueStr ? iconSz + 10 + ctx.measureText(venueStr).width : 0;
    const inlineGap = 32;

    if (dateTimeStr && venueStr && dtW + inlineGap + vnW <= maxMetaW) {
      drawCalendarIcon(ctx, PAD, y + 1, iconSz, T.accent);
      ctx.fillStyle = T.muted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(dateTimeStr, PAD + iconSz + 10, y + 1);

      const vx = PAD + dtW + inlineGap;
      drawPinIcon(ctx, vx, y + 1, iconSz, T.accent);
      ctx.fillText(venueStr, vx + iconSz + 10, y + 1);
      y += 40;
    } else {
      if (dateTimeStr) {
        drawCalendarIcon(ctx, PAD, y + 1, iconSz, T.accent);
        ctx.fillStyle = T.muted;
        ctx.font = `700 ${metaFont}px ${BODY_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(ellipsize(ctx, dateTimeStr, maxMetaW - iconSz - 12), PAD + iconSz + 10, y + 1);
        y += 34;
      }
      if (venueStr) {
        const venueWrap = wrapTextLines(ctx, venueStr, maxMetaW - iconSz - 12, 700, metaFont, 17, BODY_FONT, 2);
        drawPinIcon(ctx, PAD, y + 1, iconSz, T.accent);
        ctx.fillStyle = T.muted;
        ctx.font = `700 ${venueWrap.fontSize}px ${BODY_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        venueWrap.lines.forEach((line, li) => {
          ctx.fillText(line, PAD + iconSz + 10, y + 1 + li * venueWrap.lineHeight);
        });
        y += venueWrap.lines.length * venueWrap.lineHeight + 14;
      }
    }
  } else {
    y += 14;
  }

  // Pre-compute strictly tier-aligned footer sponsor grid (Platinum -> Gold -> Silver -> Bronze -> Partners)
  const includeFooterSponsors = showSponsors && template !== 'sponsors' && footerSponsors.length > 0;
  const includeFooter = includeFooterSponsors || (showQr && !!qrImg);
  const qrReserve = showQr && qrImg ? 156 : 0;
  const labelColW = 104;
  const spGridW = W - PAD * 2 - labelColW - qrReserve;

  interface FooterCard {
    sponsor: TournamentSponsor;
    tier: SponsorTierKey;
    logoW: number;
    logoH: number;
    boxH: number;
    cardW: number;
    lines: string[];
    fontSize: number;
    lineHeight: number;
    fontWeight: number;
  }
  interface FooterTierRow {
    tier: SponsorTierKey;
    showLabel: boolean;
    cards: FooterCard[];
    rowH: number;
  }
  const footerRows: FooterTierRow[] = [];

  if (includeFooterSponsors) {
    for (const tier of TIER_ORDER) {
      const items = footerSponsors.filter(s => classifySponsorTier(s) === tier);
      if (items.length === 0) continue;
      const spec = TIER_VISUAL[tier];
      const padLeft = 12;
      const padGap = 10;
      const padRight = 10;
      const cardGap = 10;

      for (let offset = 0; offset < items.length; offset += spec.maxPerRow) {
        const chunk = items.slice(offset, offset + spec.maxPerRow);
        const cols = chunk.length;
        const cardW = Math.floor((spGridW - cardGap * (cols - 1)) / cols);
        const fontWeight = tier === 'platinum' || tier === 'gold' ? 700 : 600;

        const cards: FooterCard[] = chunk.map(s => {
          const sImg = sponsorImgMap.get(s.id) ?? null;
          const logoW = logoTileWidth(sImg, spec.logoH, tier === 'platinum' ? 1.7 : 1.55);
          const maxTextW = Math.max(60, cardW - (padLeft + logoW + padGap + padRight));
          const wrapped = wrapTextLines(ctx, s.name, maxTextW, fontWeight, spec.maxFont, spec.minFont, BODY_FONT, 2);
          const boxH = Math.max(spec.minBoxH, wrapped.lines.length * wrapped.lineHeight + 14);
          return {
            sponsor: s,
            tier,
            logoW,
            logoH: spec.logoH,
            boxH,
            cardW,
            lines: wrapped.lines,
            fontSize: wrapped.fontSize,
            lineHeight: wrapped.lineHeight,
            fontWeight,
          };
        });

        const rowH = Math.max(...cards.map(c => c.boxH));
        footerRows.push({ tier, showLabel: offset === 0, cards, rowH });
      }
    }
  }

  const footerContentH = footerRows.reduce((acc, r) => acc + r.rowH, 0) + Math.max(0, footerRows.length - 1) * 10;
  const footH = includeFooter
    ? includeFooterSponsors
      ? Math.max(150, 50 + footerContentH + 22)
      : 132
    : 36;
  const bodyTop = y + 14;
  const bodyBottom = H - footH - 22;
  const bodyH = Math.max(240, bodyBottom - bodyTop);

  // 4. Template-specific Broadcast Data Zone
  const teamByName = (name: string) =>
    participants.find(p => p.name.toLowerCase() === name.toLowerCase());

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

      const orbR =
        shown.length <= 2 ? 92
        : shown.length <= 4 ? 76
        : shown.length <= 8 ? 62
        : shown.length <= 12 ? 52
        : 46;
      const labelSpace = shown.length <= 4 ? 68 : 56;
      const rowGap = shown.length <= 4 ? 38 : 26;
      const colGap = shown.length <= 2 ? 64 : shown.length <= 4 ? 44 : 26;
      const cellW = Math.min(260, (W - PAD * 2 - colGap * (cols - 1)) / cols);
      const rowBlockH = orbR * 2 + labelSpace;

      const headerH = shown.length >= 2 ? 42 : 0;
      const totalGridH = headerH + rowChunks.length * rowBlockH + Math.max(0, rowChunks.length - 1) * rowGap;
      let curY = bodyTop + Math.max(8, (bodyH - totalGridH) / 2);

      if (shown.length >= 2) {
        ctx.fillStyle = T.accent;
        ctx.font = `900 22px ${DISPLAY_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(`${shown.length} PARTICIPATING CLUBS`, W / 2, curY);
        curY += headerH;
      }

      const ringTone = style === 'editorial' ? 'rgba(10, 16, 32, 0.16)' : T.accent;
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
            shown.length <= 4 ? 26 : 21,
            16,
            BODY_FONT,
            2,
          );
          ctx.fillStyle = T.ink;
          ctx.font = `700 ${nameWrap.fontSize}px ${BODY_FONT}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          nameWrap.lines.forEach((line, li) => {
            ctx.fillText(line, cx, cy + orbR + 14 + li * nameWrap.lineHeight);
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
    const boxH = Math.min(360, (bodyH - gap * (rows - 1)) / rows);
    const startY = bodyTop + Math.max(0, (bodyH - (boxH * rows + gap * (rows - 1))) / 2);

    entries.forEach(([grp, list], idx) => {
      const c = idx % cols;
      const r = Math.floor(idx / cols);
      const bx = PAD + c * (colW + gap);
      const by = startY + r * (boxH + gap);
      drawGlassCard(ctx, bx, by, colW, boxH, T, 10);
      ctx.fillStyle = T.scoreBg;
      roundRect(ctx, bx, by, colW, 52, 10);
      ctx.fill();
      ctx.fillRect(bx, by + 40, colW, 12);
      ctx.fillStyle = T.scoreInk;
      ctx.font = `800 22px ${BODY_FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`Group ${grp}`, bx + 18, by + 27);
      ctx.font = `600 17px ${BODY_FONT}`;
      ctx.textAlign = 'right';
      ctx.fillText(`${list.length} teams`, bx + colW - 18, by + 27);

      const maxTeams = Math.min(list.length, 6);
      const rowH = (boxH - 52) / Math.max(4, maxTeams);
      list.slice(0, maxTeams).forEach((p, ri) => {
        const ry = by + 52 + ri * rowH;
        if (ri > 0) {
          ctx.fillStyle = T.divider;
          ctx.fillRect(bx + 14, ry, colW - 28, 1);
        }
        drawBadgeOrb(ctx, teamCrestMap.get(p.id) ?? null, bx + 40, ry + rowH / 2, 22, p.short_name || p.name, hex(p.color, clubPrimary));
        ctx.fillStyle = T.stripInk;
        ctx.font = `700 22px ${BODY_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(ellipsize(ctx, p.name, colW - 88), bx + 74, ry + rowH / 2 + 1);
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
      const gap = 14;
      const rowH = Math.min(118, (bodyH - gap * Math.max(0, ordered.length - 1)) / Math.max(1, ordered.length));
      const startY = bodyTop + Math.max(0, (bodyH - (rowH * ordered.length + gap * Math.max(0, ordered.length - 1))) / 2);

      ordered.forEach((m, i) => {
        const ry = startY + i * (rowH + gap);
        const rw = W - PAD * 2;
        drawGlassCard(ctx, PAD, ry, rw, rowH, T, 10);
        ctx.fillStyle = T.accent;
        ctx.fillRect(PAD, ry + 8, 6, rowH - 16);

        const ko = kickoff(m);
        ctx.fillStyle = T.stripInk;
        ctx.font = `800 26px ${BODY_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(ko.time || 'TBC', PAD + 22, ry + rowH * 0.38);
        ctx.fillStyle = T.stripMuted;
        ctx.font = `600 17px ${BODY_FONT}`;
        ctx.fillText(ellipsize(ctx, m.pitch_label || m.tournament_group || 'Match', 124), PAD + 22, ry + rowH * 0.72);

        // Centered broadcast matchup: [Home Name] [Home Crest] [ SCORE / VS ] [Away Crest] [Away Name]
        const matchLeft = PAD + 158;
        const matchRight = PAD + rw - 24;
        const midCenter = (matchLeft + matchRight) / 2;
        const bugW = 104;
        const bugH = 50;
        const bugX = midCenter - bugW / 2;
        const bugY = ry + (rowH - bugH) / 2;

        ctx.fillStyle = T.scoreBg;
        roundRect(ctx, bugX, bugY, bugW, bugH, 8);
        ctx.fill();
        const hasScore = m.status === 'live' || m.status === 'halftime' || m.status === 'completed';
        const bugText = hasScore ? `${m.home_score} – ${m.away_score}` : 'vs';
        ctx.fillStyle = T.scoreInk;
        ctx.font = `800 ${hasScore ? 28 : 22}px ${BODY_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(bugText, midCenter, bugY + bugH / 2 + 1);

        const orbR = 22;
        const homeOrbX = bugX - 14 - orbR;
        const awayOrbX = bugX + bugW + 14 + orbR;
        const sideW = Math.max(90, homeOrbX - orbR - 14 - matchLeft);
        const hp = teamByName(m.home_team_name);
        const ap = teamByName(m.away_team_name);

        drawBadgeOrb(ctx, hp ? (teamCrestMap.get(hp.id) ?? null) : null, homeOrbX, ry + rowH / 2, orbR, hp?.short_name || m.home_team_name, hex(hp?.color, clubPrimary));
        drawBadgeOrb(ctx, ap ? (teamCrestMap.get(ap.id) ?? null) : null, awayOrbX, ry + rowH / 2, orbR, ap?.short_name || m.away_team_name, hex(ap?.color, '#0F172A'));

        const homeFont = fit(ctx, m.home_team_name, 700, 24, sideW, BODY_FONT, 16);
        ctx.fillStyle = T.stripInk;
        ctx.font = `700 ${homeFont}px ${BODY_FONT}`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(ellipsize(ctx, m.home_team_name, sideW), homeOrbX - orbR - 14, ry + rowH / 2 + 1);

        const awayFont = fit(ctx, m.away_team_name, 700, 24, sideW, BODY_FONT, 16);
        ctx.fillStyle = T.stripInk;
        ctx.font = `700 ${awayFont}px ${BODY_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(ellipsize(ctx, m.away_team_name, sideW), awayOrbX + orbR + 14, ry + rowH / 2 + 1);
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
      const headH = 60;
      const subH = 44;
      const rowH = Math.min(76, (bodyH - headH - subH) / Math.max(4, rows.length));
      const totalH = headH + subH + rowH * Math.max(1, rows.length);
      const startY = bodyTop + Math.max(0, (bodyH - totalH) / 2);

      ctx.fillStyle = T.stripBg;
      ctx.fillRect(PAD, startY, tw, totalH);
      ctx.fillStyle = T.scoreBg;
      ctx.fillRect(PAD, startY, tw, headH);
      ctx.fillStyle = T.scoreInk;
      ctx.font = `900 32px ${DISPLAY_FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(activeGroup ? `${activeGroup.toUpperCase()} STANDINGS` : 'STANDINGS', PAD + 22, startY + headH / 2);
      if (adv > 0 && groups.length > 1) {
        ctx.textAlign = 'right';
        ctx.font = `800 22px ${DISPLAY_FONT}`;
        ctx.fillText(`TOP ${adv} QUALIFY`, PAD + tw - 22, startY + headH / 2);
      }

      // Column headers
      const colY = startY + headH + subH / 2;
      ctx.fillStyle = T.stripMuted;
      ctx.font = `800 20px ${BODY_FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText('POS · TEAM', PAD + 24, colY);
      ctx.textAlign = 'right';
      ctx.fillText('P', PAD + tw - 250, colY);
      ctx.fillText('W', PAD + tw - 180, colY);
      ctx.fillText('GD', PAD + tw - 102, colY);
      ctx.fillText('PTS', PAD + tw - 24, colY);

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
        ctx.font = `900 28px ${DISPLAY_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(i + 1), PAD + 24, ry + rowH / 2 + 1);

        const crestR = Math.min(18, Math.round(rowH * 0.28));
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
        ctx.font = `700 24px ${BODY_FONT}`;
        ctx.fillText(ellipsize(ctx, s.name, tw - 406), PAD + 98, ry + rowH / 2 + 1);
        ctx.textAlign = 'right';
        ctx.fillText(String(s.played), PAD + tw - 250, ry + rowH / 2 + 1);
        ctx.fillText(String(s.won), PAD + tw - 180, ry + rowH / 2 + 1);
        ctx.fillText(s.goal_difference > 0 ? `+${s.goal_difference}` : String(s.goal_difference), PAD + tw - 102, ry + rowH / 2 + 1);
        ctx.font = `800 28px ${BODY_FONT}`;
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
      const drawKoBox = (x: number, yPos: number, label: string, m: Match) => {
        ctx.fillStyle = T.accent;
        ctx.font = `800 18px ${BODY_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(label, x, yPos - 8);
        const bh = 144;
        drawGlassCard(ctx, x, yPos, colW, bh, T, 10);
        ctx.fillStyle = T.accent;
        ctx.fillRect(x, yPos + 8, 6, bh - 16);
        ctx.fillStyle = T.divider;
        ctx.fillRect(x + 8, yPos + bh / 2, colW - 8, 1);

        const rowsData = [
          { name: m.home_team_name, sc: m.status === 'upcoming' ? '–' : String(m.home_score) },
          { name: m.away_team_name, sc: m.status === 'upcoming' ? '–' : String(m.away_score) },
        ];
        rowsData.forEach((r, ri) => {
          const ry = yPos + ri * (bh / 2) + bh / 4;
          const tp = teamByName(r.name);
          drawBadgeOrb(
            ctx,
            tp ? (teamCrestMap.get(tp.id) ?? null) : null,
            x + 38,
            ry,
            17,
            tp?.short_name || r.name,
            hex(tp?.color, clubPrimary),
          );
          ctx.fillStyle = T.stripInk;
          ctx.font = `700 22px ${BODY_FONT}`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(ellipsize(ctx, r.name, colW - 134), x + 66, ry + 1);
          ctx.fillStyle = T.scoreBg;
          roundRect(ctx, x + colW - 64, yPos + ri * (bh / 2) + 14, 50, bh / 2 - 28, 6);
          ctx.fill();
          ctx.fillStyle = T.scoreInk;
          ctx.font = `800 24px ${BODY_FONT}`;
          ctx.textAlign = 'center';
          ctx.fillText(r.sc, x + colW - 39, ry + 1);
        });
      };

      const centerY = bodyTop + bodyH / 2;
      if (singleCol && leftList[0]) {
        drawKoBox((W - colW) / 2, centerY - 72, leftList[0].tournament_stage === 'final' ? 'GRAND FINAL' : 'KNOCKOUT MATCH', leftList[0]);
      } else {
        if (leftList[0]) drawKoBox(PAD, leftList[1] ? centerY - 178 : centerY - 72, 'SEMI-FINAL 1', leftList[0]);
        if (leftList[1]) drawKoBox(PAD, centerY + 34, 'SEMI-FINAL 2', leftList[1]);
        if (rightMatch) drawKoBox(PAD + colW + gap, centerY - 72, 'GRAND FINAL', rightMatch);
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
      const gap = 14;
      const rowH = Math.min(110, (bodyH - gap * Math.max(0, top.length - 1)) / Math.max(1, top.length));
      const startY = bodyTop + Math.max(0, (bodyH - (rowH * top.length + gap * Math.max(0, top.length - 1))) / 2);

      top.forEach((sc, i) => {
        const ry = startY + i * (rowH + gap);
        const rw = W - PAD * 2;
        drawGlassCard(ctx, PAD, ry, rw, rowH, T, 10);
        ctx.fillStyle = T.accent;
        ctx.fillRect(PAD, ry + 8, 6, rowH - 16);

        ctx.fillStyle = T.accent2;
        ctx.font = `800 32px ${BODY_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(i + 1).padStart(2, '0'), PAD + 26, ry + rowH / 2 + 1);

        const tp = sc.team ? teamByName(sc.team) : undefined;
        let textX = PAD + 100;
        if (sc.team) {
          drawBadgeOrb(
            ctx,
            tp ? (teamCrestMap.get(tp.id) ?? null) : null,
            PAD + 116,
            ry + rowH / 2,
            22,
            tp?.short_name || sc.team,
            hex(tp?.color, clubPrimary),
          );
          textX = PAD + 152;
        }

        ctx.fillStyle = T.stripInk;
        ctx.font = `700 28px ${BODY_FONT}`;
        ctx.fillText(ellipsize(ctx, sc.name, rw - (textX - PAD) - 130), textX, ry + rowH * (sc.team ? 0.38 : 0.52));
        if (sc.team) {
          ctx.fillStyle = T.stripMuted;
          ctx.font = `600 18px ${BODY_FONT}`;
          ctx.fillText(ellipsize(ctx, sc.team, rw - (textX - PAD) - 130), textX, ry + rowH * 0.72);
        }

        const bugW = 88;
        const bugH = 58;
        ctx.fillStyle = T.scoreBg;
        roundRect(ctx, PAD + rw - bugW - 20, ry + (rowH - bugH) / 2, bugW, bugH, 8);
        ctx.fill();
        ctx.fillStyle = T.scoreInk;
        ctx.font = `800 34px ${BODY_FONT}`;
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

    const cy = bodyTop + bodyH * (awards.length > 0 ? 0.35 : 0.48);

    drawBadgeOrb(ctx, wp ? (teamCrestMap.get(wp.id) ?? null) : clubImg, W / 2, cy - 43, 76, winnerName, clubPrimary, T.accent);
    ctx.fillStyle = T.accent;
    ctx.font = `800 22px ${BODY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(`${yearText} CHAMPIONS`, W / 2, cy + 50);

    const wSize = fit(ctx, winnerName, 800, 64, W - PAD * 2, BODY_FONT, 36);
    ctx.fillStyle = T.ink;
    ctx.font = `800 ${wSize}px ${BODY_FONT}`;
    ctx.fillText(ellipsize(ctx, winnerName, W - PAD * 2), W / 2, cy + 88);

    if (finalMatch) {
      const hasPens =
        finalMatch.home_score === finalMatch.away_score &&
        finalMatch.home_penalty_score != null &&
        finalMatch.away_penalty_score != null &&
        (finalMatch.home_penalty_score > 0 || finalMatch.away_penalty_score > 0);
      const pensPart = hasPens ? `  (${finalMatch.home_penalty_score}–${finalMatch.away_penalty_score} pens)` : '';
      const scoreStr = `Final  ·  ${finalMatch.home_team_name}  ${finalMatch.home_score} – ${finalMatch.away_score}  ${finalMatch.away_team_name}${pensPart}`;
      ctx.font = `700 22px ${BODY_FONT}`;
      const sw = Math.min(W - PAD * 2, ctx.measureText(scoreStr).width + 48);
      drawGlassCard(ctx, W / 2 - sw / 2, cy + 178, sw, 48, T, 10);
      ctx.fillStyle = T.stripInk;
      ctx.textBaseline = 'middle';
      ctx.fillText(ellipsize(ctx, scoreStr, sw - 24), W / 2, cy + 202);
    }

    if (awards.length > 0) {
      const awardY = bodyBottom - 122;
      const awW = awards.length === 1 ? Math.min(560, W - PAD * 2) : (W - PAD * 2 - 20) / 2;
      const startX = awards.length === 1 ? (W - awW) / 2 : PAD;
      awards.forEach((aw, i) => {
        const ax = startX + i * (awW + 20);
        drawGlassCard(ctx, ax, awardY, awW, 108, T, 10);
        ctx.fillStyle = T.accent;
        ctx.fillRect(ax + 12, awardY, awW - 24, 4);
        ctx.fillStyle = T.stripMuted;
        ctx.font = `800 15px ${BODY_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(aw.label, ax + 18, awardY + 20);
        ctx.fillStyle = T.stripInk;
        ctx.font = `700 26px ${BODY_FONT}`;
        ctx.fillText(ellipsize(ctx, aw.val, awW - 36), ax + 18, awardY + 48);
      });
    }
  } else if (template === 'sponsors') {
    // Dedicated 6-tier broadcast sponsor pyramid (Presenting -> Platinum -> Gold -> Silver -> Bronze -> Community)
    const pyramid: {
      title: string;
      rail: string;
      cardH: number;
      logoH: number;
      maxCols: number;
      maxFont: number;
      minFont: number;
      items: TournamentSponsor[];
    }[] = [
      {
        title: 'PRESENTING PARTNER',
        rail: T.accent,
        cardH: 132,
        logoH: 84,
        maxCols: 1,
        maxFont: 34,
        minFont: 22,
        items: activeSponsors.filter(s => s.placement === 'title').slice(0, 1),
      },
      {
        title: 'PLATINUM PARTNERS',
        rail: '#38BDF8',
        cardH: 112,
        logoH: 68,
        maxCols: 2,
        maxFont: 26,
        minFont: 18,
        items: activeSponsors.filter(s => s.placement !== 'title' && sponsorSize(s) === 'platinum').slice(0, 2),
      },
      {
        title: 'GOLD PARTNERS',
        rail: '#F59E0B',
        cardH: 96,
        logoH: 54,
        maxCols: 2,
        maxFont: 22,
        minFont: 16,
        items: activeSponsors.filter(s => s.placement !== 'title' && sponsorSize(s) === 'gold').slice(0, 4),
      },
      {
        title: 'SILVER PARTNERS',
        rail: '#CBD5E1',
        cardH: 84,
        logoH: 44,
        maxCols: 3,
        maxFont: 18,
        minFont: 14,
        items: activeSponsors.filter(s => s.placement !== 'title' && sponsorSize(s) === 'silver').slice(0, 6),
      },
      {
        title: 'BRONZE PARTNERS',
        rail: '#D97706',
        cardH: 74,
        logoH: 36,
        maxCols: 3,
        maxFont: 16,
        minFont: 13,
        items: activeSponsors.filter(s => s.placement !== 'title' && sponsorSize(s) === 'bronze').slice(0, 6),
      },
      {
        title: 'COMMUNITY PARTNERS',
        rail: 'rgba(255,255,255,0.34)',
        cardH: 68,
        logoH: 32,
        maxCols: 3,
        maxFont: 15,
        minFont: 12,
        items: activeSponsors.filter(s => s.placement !== 'title' && sponsorSize(s) === 'small').slice(0, 6),
      },
    ].filter(tier => tier.items.length > 0);

    const totalEstH = pyramid.reduce((acc, t) => {
      const cols = Math.min(t.maxCols, t.items.length);
      const rows = Math.ceil(t.items.length / cols);
      return acc + 26 + rows * (t.cardH + 12) + 14;
    }, 0);

    let sy = bodyTop + Math.max(8, (bodyH - totalEstH) / 2);
    for (const tier of pyramid) {
      if (sy > bodyBottom - 60) break;
      ctx.fillStyle = tier.rail;
      ctx.font = `800 16px ${BODY_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(tier.title, W / 2, sy);
      sy += 26;

      const cols = Math.min(tier.maxCols, tier.items.length);
      const rows = Math.ceil(tier.items.length / cols);
      const gap = 14;
      const bw = (W - PAD * 2 - gap * (cols - 1)) / cols;

      tier.items.forEach((s, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const bx = PAD + col * (bw + gap);
        const by = sy + row * (tier.cardH + 12);
        if (by + tier.cardH > bodyBottom + 10) return;

        drawGlassCard(ctx, bx, by, bw, tier.cardH, T, 10);
        ctx.fillStyle = tier.rail;
        ctx.fillRect(bx, by + 10, 5, tier.cardH - 20);

        const sImg = sponsorImgMap.get(s.id) ?? null;
        const logoW = logoTileWidth(sImg, tier.logoH, 1.7);
        drawLogoTile(ctx, sImg, bx + 18, by + (tier.cardH - tier.logoH) / 2, logoW, tier.logoH, s.name, clubPrimary);

        const textX = bx + 18 + logoW + 14;
        const maxTextW = Math.max(60, bw - (18 + logoW + 14 + 14));
        const nameWrap = wrapTextLines(ctx, s.name, maxTextW, 700, tier.maxFont, tier.minFont, BODY_FONT, 2);
        const textBlockH = nameWrap.lines.length * nameWrap.lineHeight;
        const startTy = by + (tier.cardH - textBlockH) / 2;
        ctx.fillStyle = T.stripInk;
        ctx.font = `700 ${nameWrap.fontSize}px ${BODY_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        nameWrap.lines.forEach((line, li) => {
          ctx.fillText(line, textX, startTy + li * nameWrap.lineHeight);
        });
      });

      sy += rows * (tier.cardH + 12) + 14;
    }
  }

  // 5. Broadcast Lower-Third Tier-Aligned Partner Grid & QR Code
  if (includeFooter) {
    const fy = H - footH;
    ctx.fillStyle = T.footBg;
    ctx.fillRect(0, fy, W, footH);
    ctx.fillStyle = T.accent;
    ctx.fillRect(0, fy, W, 4);

    if (includeFooterSponsors) {
      ctx.fillStyle = 'rgba(255,255,255,0.58)';
      ctx.font = `800 15px ${BODY_FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('OFFICIAL TOURNAMENT PARTNERS', PAD, fy + 16);

      let rowY = fy + 44;
      for (const row of footerRows) {
        const spec = TIER_VISUAL[row.tier];
        if (row.showLabel) {
          ctx.fillStyle = spec.rail;
          ctx.font = `800 13px ${BODY_FONT}`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(spec.label, PAD, rowY + row.rowH / 2);
        }

        let cx = PAD + labelColW;
        const cardGap = 10;
        for (const c of row.cards) {
          const py = rowY + (row.rowH - c.boxH) / 2;
          const cardAlpha =
            c.tier === 'platinum' ? 'rgba(255,255,255,0.11)'
            : c.tier === 'gold' ? 'rgba(255,255,255,0.08)'
            : 'rgba(255,255,255,0.05)';
          ctx.save();
          roundRect(ctx, cx, py, c.cardW, c.boxH, 8);
          ctx.fillStyle = cardAlpha;
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.12)';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();

          ctx.fillStyle = spec.rail;
          ctx.fillRect(cx, py + 6, 4, c.boxH - 12);

          drawLogoTile(
            ctx,
            sponsorImgMap.get(c.sponsor.id) ?? null,
            cx + 12,
            py + (c.boxH - c.logoH) / 2,
            c.logoW,
            c.logoH,
            c.sponsor.name,
            clubPrimary,
          );

          ctx.fillStyle = '#F8FAFC';
          ctx.font = `${c.fontWeight} ${c.fontSize}px ${BODY_FONT}`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          const textBlockH = c.lines.length * c.lineHeight;
          const textStartY = py + (c.boxH - textBlockH) / 2 + 1;
          c.lines.forEach((line, li) => {
            ctx.fillText(line, cx + 12 + c.logoW + 10, textStartY + li * c.lineHeight);
          });

          cx += c.cardW + cardGap;
        }
        rowY += row.rowH + 10;
      }
    } else if (showQr && qrImg) {
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.font = `700 22px ${BODY_FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${club.name}  ·  itsfootball.club`, PAD, fy + footH / 2);
    }

    if (showQr && qrImg) {
      const qrSize = 86;
      const qrX = W - PAD - qrSize;
      const qrY = fy + (footH - qrSize) / 2;
      ctx.fillStyle = '#FFFFFF';
      roundRect(ctx, qrX - 6, qrY - 6, qrSize + 12, qrSize + 12, 8);
      ctx.fill();
      ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.font = `700 14px ${BODY_FONT}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText('Live scores', qrX - 16, qrY + qrSize * 0.36);
      ctx.fillText('& tables', qrX - 16, qrY + qrSize * 0.64);
    }
  }

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Failed to export PNG'))), 'image/png');
  });
}
