'use client';

import {
  BASE, INK, MUTED, crest, drawContain, ellipsize, fit, hex, kickoff,
  mixWhite, paintPattern, paintShade, rgba, roundRect, spaced, type CardLook, type CardSponsor,
} from '@/lib/share-card';
import {
  composeGraphic,
  createGraphicTheme,
  defaultGraphicConfig,
  legacySponsorsToGraphic,
  mergeGraphicConfig,
  type DeepPartial,
  type GraphicSectionConfig,
  type GraphicSponsor,
  type QrData,
} from '@/lib/graphics';
import { soonestFirst } from '@/lib/fixtures';
import { readableClubInk } from '@/lib/theme-utils';
import type { Club, ClubEvent, Match } from '@/lib/supabase/types';

// The event fixtures poster (Admin > Events > Fixtures > Make poster): every club game linked to an
// event (an outside cup) on one story or post graphic, in the match graphics' look: crests and VS per
// game (the score once played), the day, time and pitch under each, the shared ground once with a pin,
// and the event's sponsors along the bottom.

export type PosterFormat = 'story' | 'post';

/** The poster's seven looks, built from the match graphics' backgrounds (the free lineup builder's
 *  shade, pattern and shine). Two-tone runs the club's first colour into its second */
export const POSTER_STYLES = {
  classic: { label: 'Classic', look: { shade: 'dark', pattern: 'dots' } },
  club: { label: 'Club colour', look: { shade: 'club', pattern: 'dots' } },
  twotone: { label: 'Two-tone', look: { shade: 'duo', pattern: 'none', shine: true } },
  stripes: { label: 'Kit stripes', look: { shade: 'club', pattern: 'stripes' } },
  hoops: { label: 'Hoops', look: { shade: 'midnight', pattern: 'hoops' } },
  chevron: { label: 'Chevron', look: { shade: 'dark', pattern: 'chevron', shine: true } },
  floodlights: { label: 'Floodlights', look: { shade: 'midnight', pattern: 'halftone', shine: true } },
} satisfies Record<string, { label: string; look: CardLook }>;
export type PosterStyle = keyof typeof POSTER_STYLES;

/** The poster's background colours (main and second) and its accent (the headline's second word, the
 *  pill, the pin and the VS ring). The admin can change each; these are the club's own */
export interface PosterColors { primary: string; secondary: string; accent: string }

export function posterColors(club: Pick<Club, 'primary_color' | 'secondary_color'>, style: PosterStyle = 'classic'): PosterColors {
  const primary = hex(club.primary_color, '#10B981');
  const second = hex(club.secondary_color, primary);
  const shade = POSTER_STYLES[style].look.shade;
  // On a background in the club colour the accent is lifted most of the way to white, as on the match graphics
  const lifted = readableClubInk(primary, 'dark');
  return {
    primary,
    // Two-tone with one club colour runs into navy rather than into itself
    secondary: second === primary ? '#0F172A' : second,
    accent: shade === 'club' || shade === 'duo' ? mixWhite(lifted, 0.6) : lifted,
  };
}

export interface PosterGame {
  match: Match;
  /** The team hides its scores publicly (junior grassroots rules) */
  hideScore?: boolean;
}

/** "Field 2" at the end of a venue typed as "Norford Park, Field 2" */
// Needs a number or one letter after the word, so a ground named "... Playing Fields" is left whole
const PITCH_IN_VENUE = /,?\s*\b((?:field|pitch|court|oval)\s+(?:\d+[a-z]?|[a-z]))\s*$/i;

/** The ground every game shares (shown once, with a pin) and what each row shows: just the pitch
 *  when the ground is shared, else its own ground and pitch */
export function posterPlaces(games: Pick<Match, 'venue' | 'pitch_label'>[]) {
  const split = games.map(g => {
    const venue = (g.venue || '').trim();
    const typed = g.pitch_label?.trim() ? null : PITCH_IN_VENUE.exec(venue);
    return { ground: typed ? venue.slice(0, typed.index).trim() : venue, pitch: g.pitch_label?.trim() || typed?.[1] || '' };
  });
  const shared = split.length > 0 && split.every(s => s.ground && s.ground === split[0].ground) ? split[0].ground : '';
  return { shared, rows: split.map(s => (shared ? s.pitch : [s.ground, s.pitch].filter(Boolean).join(', '))) };
}

/** Earliest kick-off first: by date and time, then by the kick-off time typed on a date-only fixture */
export const posterOrder = (a: Pick<Match, 'match_date' | 'match_time'>, b: Pick<Match, 'match_date' | 'match_time'>) =>
  soonestFirst(a, b) || (a.match_time || '99').localeCompare(b.match_time || '99');

/** The most games a poster lists (rows shrink to fit up to this) */
export const POSTER_MAX_GAMES = 8;

export async function drawFixturesPoster(
  games: PosterGame[],
  event: Pick<ClubEvent, 'title'>,
  club: Pick<Club, 'name' | 'logo_url' | 'primary_color' | 'secondary_color'>,
  link: string,
  opts: {
    format?: PosterFormat;
    sponsors?: CardSponsor[];
    graphicSponsors?: GraphicSponsor[];
    style?: PosterStyle;
    colors?: Partial<PosterColors>;
    qr?: QrData | null;
    sectionConfig?: DeepPartial<GraphicSectionConfig>;
  } = {},
): Promise<Blob> {
  const format = opts.format || 'story';
  const story = format === 'story';
  const by = <T,>(st: T, po: T): T => (story ? st : po);

  const list = [...games].sort((a, b) => posterOrder(a.match, b.match)).slice(0, POSTER_MAX_GAMES);
  const look: CardLook = { ...POSTER_STYLES[opts.style || 'classic'].look };
  const club_ = posterColors(club, opts.style);
  const primary = hex(opts.sectionConfig?.colors?.primary || opts.colors?.primary, club_.primary);
  const secondary = hex(opts.sectionConfig?.colors?.secondary || opts.colors?.secondary, club_.secondary);
  const ink = hex(
    opts.sectionConfig?.colors?.accent || opts.colors?.accent,
    (opts.sectionConfig?.colors?.primary || opts.colors?.primary)
      ? posterColors({ ...club, primary_color: primary }, opts.style).accent
      : club_.accent,
  );
  if (look.shade === 'duo') look.second = secondary;

  const [clubCrest, crests] = await Promise.all([
    crest(club.logo_url),
    Promise.all(list.map(async ({ match: m }) => {
      const home = m.is_club_home ?? true;
      return Promise.all([
        crest((home ? m.home_team_logo : m.away_team_logo) || club.logo_url),
        crest((home ? m.away_team_logo : m.home_team_logo) || undefined),
      ]);
    })),
  ]);

  const played = list.filter(g => g.match.status === 'completed');
  const allPlayed = list.length > 0 && played.length === list.length;
  const scoresShown = allPlayed && list.every(g => !g.hideScore);
  const graphicSponsors = opts.graphicSponsors ?? legacySponsorsToGraphic(opts.sponsors);

  const config = mergeGraphicConfig(
    defaultGraphicConfig({
      header: {
        mainSponsorStyle: 'logo-and-name',
      },
      footer: {
        sponsorsHeading: 'SUPPORTED BY',
        sponsorStyle: 'logo-tile',
        showSponsors: graphicSponsors.length > 0,
        showQr: Boolean(opts.qr?.canvas || opts.qr?.dataUrl),
        qrCtaLine1: 'Fixtures',
        qrCtaLine2: '& results',
        surface: 'glass-bar',
      },
    }),
    opts.sectionConfig,
  );

  const theme = createGraphicTheme({ mode: 'dark', primary, secondary, accent: ink });

  return composeGraphic({
    format,
    theme,
    config,
    header: {
      clubName: club.name,
      clubLogoUrl: club.logo_url,
      title: event.title.trim(),
      tag: scoresShown ? 'OUR RESULTS' : allPlayed ? 'OUR GAMES' : 'OUR FIXTURES',
      sponsors: graphicSponsors,
    },
    footer: {
      sponsors: graphicSponsors,
      qr: opts.qr ?? null,
      clubLink: link,
      clubName: club.name,
    },
    backdrop: (ctx, W, H) => {
      ctx.fillStyle = BASE;
      ctx.fillRect(0, 0, W, H);
      paintShade(ctx, W, H, primary, look);
      const glow = ctx.createRadialGradient(W * 0.3, -H * 0.05, 0, W * 0.3, -H * 0.05, H * 0.75);
      glow.addColorStop(0, rgba(primary, 0.75));
      glow.addColorStop(0.45, rgba(primary, 0.22));
      glow.addColorStop(1, rgba(primary, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
      const low = ctx.createRadialGradient(W, H, 0, W, H, H * 0.55);
      low.addColorStop(0, rgba(secondary, 0.22));
      low.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = low;
      ctx.fillRect(0, 0, W, H);
      paintPattern(ctx, W, H, primary, look);
      if (clubCrest) {
        ctx.save();
        ctx.globalAlpha = 0.07;
        ctx.filter = 'grayscale(1) brightness(1.8)';
        drawContain(ctx, clubCrest, W / 2, H * 0.56, story ? 1100 : 900);
        ctx.restore();
      }
    },
    renderContent: (ctx, rect, { W, fonts }) => {
      const M = rect.x;
      const heading = fonts.heading;
      const body = fonts.body;
      ctx.textBaseline = 'middle';

      const places = posterPlaces(list.map(g => g.match));
      const venueH = places.shared ? by(66, 54) : 0;
      const listTop = rect.y;
      const listBottom = rect.y + rect.h - venueH;
      const n = Math.max(1, list.length);
      const rowGap = by(18, 12);
      const fullH = by(210, 162);
      const rowH = Math.min(fullH, (listBottom - listTop - rowGap * (n - 1)) / n);
      const k = Math.max(0.75, rowH / fullH);
      let y = listTop + Math.max(0, (listBottom - listTop - (rowH * n + rowGap * (n - 1))) / 2);
  list.forEach(({ match: m, hideScore }, i) => {
    roundRect(ctx, M, y, W - M * 2, rowH, 28 * k);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 2;
    ctx.stroke();
    const midY = y + rowH * 0.38;
    const crestS = Math.min(110, rowH * 0.46);
    drawContain(ctx, crests[i][0], M + 28 + crestS / 2, midY, crestS);
    drawContain(ctx, crests[i][1], W - M - 28 - crestS / 2, midY, crestS);
    const vsR = Math.min(44, rowH * 0.2);
    const nameMax = (W - M * 2) / 2 - crestS - 28 - vsR - 40;
    // The club's own side always on the left, home or away (as the club's posters read), the score in the same order
    const home = m.is_club_home ?? true;
    const sides: [string, number, CanvasTextAlign, boolean][] = [
      [(home ? m.home_team_name : m.away_team_name) || '', M + 28 + crestS + 20, 'left', true],
      [(home ? m.away_team_name : m.home_team_name) || '', W - M - 28 - crestS - 20, 'right', false],
    ];
    for (const [name, x, align, us] of sides) {
      ctx.textAlign = align;
      ctx.fillStyle = us ? INK : 'rgba(248, 250, 252, 0.86)';
      // The whole name, never cut: one line, else two, at the largest size that fits (three lines at the smallest)
      const weight = us ? 800 : 700;
      const words = name.split(/\s+/).filter(Boolean);
      const wrap = () => words.reduce<string[]>((lines, w) => {
        const last = lines[lines.length - 1];
        if (last && ctx.measureText(`${last} ${w}`).width <= nameMax) lines[lines.length - 1] = `${last} ${w}`;
        else lines.push(w);
        return lines;
      }, []);
      let size = Math.round(38 * k);
      let lines: string[] = [];
      for (; size >= 18; size -= 2) {
        ctx.font = `${weight} ${size}px ${heading}`;
        lines = wrap();
        if (lines.length <= 2 && lines.every(l => ctx.measureText(l).width <= nameMax)) break;
      }
      if (size < 18) {
        size = 18;
        ctx.font = `${weight} ${size}px ${heading}`;
        lines = wrap().slice(0, 3);
      }
      // A single word too long even at the smallest size is the only thing still shortened
      lines.forEach((line, n) => ctx.fillText(ellipsize(ctx, line, nameMax), x, midY + (n - (lines.length - 1) / 2) * size * 1.1));
    }
    ctx.textAlign = 'center';
    const done = m.status === 'completed';
    if (done && !hideScore) {
      const sw = 150 * k;
      const sh = 72 * k;
      roundRect(ctx, W / 2 - sw / 2, midY - sh / 2, sw, sh, sh / 2);
      ctx.fillStyle = INK;
      ctx.fill();
      ctx.fillStyle = BASE;
      ctx.font = `900 ${Math.round(44 * k)}px ${heading}`;
      const [ourGoals, theirGoals] = home ? [m.home_score, m.away_score] : [m.away_score, m.home_score];
      ctx.fillText(`${ourGoals ?? 0} – ${theirGoals ?? 0}`, W / 2, midY + 2);
    } else {
      ctx.beginPath();
      ctx.arc(W / 2, midY, vsR, 0, Math.PI * 2);
      ctx.fillStyle = rgba(primary, 0.35);
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.font = `900 ${Math.round(vsR * 0.8)}px ${heading}`;
      ctx.fillText(done ? 'FT' : 'VS', W / 2, midY + 1);
    }
    const { day, time } = kickoff(m);
    const state = done ? 'FULL TIME' : m.status === 'postponed' ? 'POSTPONED' : m.status === 'cancelled' ? 'CANCELLED' : time;
    const meta = [day, state, places.rows[i]].filter(Boolean).join('  ·  ').toUpperCase();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(M + 28, y + rowH * 0.7);
    ctx.lineTo(W - M - 28, y + rowH * 0.7);
    ctx.stroke();
    ctx.fillStyle = MUTED;
    spaced(ctx, 2);
    fit(ctx, meta, 700, Math.round(25 * k), W - M * 2 - 60, body, 18);
    ctx.fillText(ellipsize(ctx, meta, W - M * 2 - 60), W / 2, y + rowH * 0.85);
    spaced(ctx, 0);
    y += rowH + rowGap;
  });

      // The ground they all share, once, with a pin
      if (places.shared) {
        const vy = listBottom + venueH / 2;
        ctx.font = `700 ${by(32, 28)}px ${body}`;
        const text = ellipsize(ctx, places.shared, W - M * 2 - 60);
        const px = W / 2 - ctx.measureText(text).width / 2 - 26;
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.arc(px, vy - 6, 13, Math.PI, 0);
        ctx.lineTo(px, vy + 18);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = BASE;
        ctx.beginPath();
        ctx.arc(px, vy - 6, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = INK;
        ctx.textAlign = 'left';
        ctx.fillText(text, px + 26, vy);
      }
    },
  });
}
