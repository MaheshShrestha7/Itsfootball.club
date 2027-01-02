'use client';

// A tactics board's move as an MP4, made in the coach's own browser: every frame is drawn on a canvas and
// encoded with WebCodecs (lib/year-video). Nothing is uploaded or stored on the server; the file goes
// straight to the phone's share sheet or downloads.
//
// It plays like match analysis on TV: a title card in the club's colour, then the pitch from a TV camera
// (or from above), the arrows of each step drawing themselves before the players run them, a caption bar
// for the step, and an end card with the club.
import {
  ARROW_COLOR, arrowPoints, placedAt, placedAtTime, sampleCurve, stepArrows, withPieces,
  type BoardItem, type Pt, type StepArrow, type TacticsBoard,
} from './tactics-board';

export type VideoShape = 'wide' | 'feed' | 'story';
export type VideoCamera = 'tv' | 'top';
/** Landscape for YouTube and a laptop, 4:5 for a feed post, 9:16 for a story or WhatsApp status */
export const VIDEO_SIZES: Record<VideoShape, [number, number]> = { wide: [1920, 1080], feed: [1080, 1350], story: [1080, 1920] };
const BITRATE: Record<VideoShape, number> = { wide: 8_000_000, feed: 6_000_000, story: 7_000_000 };

export interface VideoDisc { id: string; n: number; gk: boolean; name: string; at: Pt }
export interface BoardVideoArt {
  board: TacticsBoard;
  /** The players where step 1 has them */
  discs: VideoDisc[];
  names: boolean;
  /** e.g. "Riverside FC vs Harbour United", or the club's name for a play */
  title: string;
  clubName: string;
  primaryColor: string;
  shape: VideoShape;
  camera: VideoCamera;
  /** The page's own fonts, so the video reads like the site */
  font: string;
  heading: string;
}

export const canSaveBoardVideo = async (shape: VideoShape) => {
  const { canSaveVideo } = await import('./year-video');
  const [width, height] = VIDEO_SIZES[shape];
  return canSaveVideo({ width, height, bitrate: BITRATE[shape] });
};

// ---- Timing: a title card, then for each step a pause while its arrows draw and the run itself ----

const INTRO = 1.6, HOLD = 1.1, MOVE = 1.4, LAST = 1.8, OUTRO = 1.8;
const stepsOf = (b: TacticsBoard) => (b.frames?.length || 0) + 1;
export const boardVideoLength = (board: TacticsBoard) => INTRO + (stepsOf(board) - 1) * (HOLD + MOVE) + LAST + OUTRO;

type Phase = { kind: 'intro' | 'outro'; k: number } | { kind: 'hold' | 'move' | 'last'; step: number; k: number };
export function videoPhase(board: TacticsBoard, t: number): Phase {
  if (t < INTRO) return { kind: 'intro', k: t / INTRO };
  let s = t - INTRO;
  for (let i = 0; i < stepsOf(board) - 1; i++) {
    if (s < HOLD) return { kind: 'hold', step: i, k: s / HOLD };
    s -= HOLD;
    if (s < MOVE) return { kind: 'move', step: i, k: s / MOVE };
    s -= MOVE;
  }
  if (s < LAST) return { kind: 'last', step: stepsOf(board) - 1, k: s / LAST };
  return { kind: 'outro', k: Math.min(1, (s - LAST) / OUTRO) };
}

const ease = (v: number) => (v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2);
const clamp = (v: number) => Math.min(1, Math.max(0, v));

// ---- Cameras: pitch metres (X across, 0 to 68; Y along, 0 at the goal we attack) to the screen ----

interface Cam { p: (X: number, Y: number) => [number, number, number]; k: number }
interface Box { x: number; y: number; w: number; h: number }
/** Percent of the upright board to metres */
const M = (q: Pt): [number, number] => [q[0] * 0.68, q[1] * 1.05];

function camera(view: VideoCamera, wide: boolean, box: Box, win: [number, number], nearLeft: boolean): Cam {
  const [w0, w1] = win, span = w1 - w0;
  if (view === 'top') {
    if (wide) {
      const k = Math.min(box.w / span, box.h / 68), ox = box.x + (box.w - span * k) / 2, oy = box.y + (box.h - 68 * k) / 2;
      return { k, p: (X, Y) => [ox + (w1 - Y) * k, oy + X * k, k] };
    }
    const k = Math.min(box.w / 68, box.h / span), ox = box.x + (box.w - 68 * k) / 2, oy = box.y + (box.h - span * k) / 2;
    return { k, p: (X, Y) => [ox + X * k, oy + (Y - w0) * k, k] };
  }
  // A pinhole camera on the near touchline (landscape) or behind our goal (upright): far things get smaller
  const r = wide ? 1.75 : 2.3, top = box.y, bot = box.y + box.h, cx = box.x + box.w / 2;
  const half = box.w * (wide ? 0.6 : 0.64), k = (2 * half) / (wide ? 105 : 68);
  return {
    k,
    p: (X, Y) => {
      const u = wide ? (nearLeft ? Y / 105 : (105 - Y) / 105) : X / 68;
      const v = wide ? (nearLeft ? 1 - X / 68 : X / 68) : (Y - w0) / span;
      const inv = 1 / (r + (1 - r) * v);
      return [cx + (u - 0.5) * 2 * half * inv, top + (bot - top) * ((inv - 1 / r) / (1 - 1 / r)), k * inv];
    },
  };
}

type Ctx = CanvasRenderingContext2D;
function path(ctx: Ctx, cam: Cam, pts: [number, number][]) {
  ctx.beginPath();
  pts.forEach((q, i) => { const s = cam.p(q[0], q[1]); if (i) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]); });
}
const arc = (cx: number, cy: number, r: number, a0: number, a1: number, n = 28): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });

function pitch(ctx: Ctx, cam: Cam) {
  for (let i = 0; i < 14; i++) {
    path(ctx, cam, [[0, i * 7.5], [68, i * 7.5], [68, i * 7.5 + 7.6], [0, i * 7.5 + 7.6]]);
    ctx.fillStyle = i % 2 ? '#2f7d3f' : '#2a7239';
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.88)';
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1.5, cam.k * 0.28);
  const L = (pts: [number, number][]) => { path(ctx, cam, pts); ctx.stroke(); };
  L([[0, 0], [68, 0], [68, 105], [0, 105], [0, 0]]);
  L([[0, 52.5], [68, 52.5]]);
  L(arc(34, 52.5, 9.15, 0, Math.PI * 2, 48));
  const bow = Math.acos(5.5 / 9.15);
  for (const end of [0, 1]) {
    const y = (v: number) => (end ? 105 - v : v);
    L([[13.85, y(0)], [13.85, y(16.5)], [54.15, y(16.5)], [54.15, y(0)]]);
    L([[24.85, y(0)], [24.85, y(5.5)], [43.15, y(5.5)], [43.15, y(0)]]);
    L(end ? arc(34, 94, 9.15, -Math.PI / 2 - bow, -Math.PI / 2 + bow) : arc(34, 11, 9.15, Math.PI / 2 - bow, Math.PI / 2 + bow));
    L([[30.34, y(0)], [30.34, y(-1.8)], [37.66, y(-1.8)], [37.66, y(0)]]);
  }
  ctx.fillStyle = '#fff';
  for (const q of [[34, 52.5], [34, 11], [34, 94]]) { const s = cam.p(q[0], q[1]); ctx.beginPath(); ctx.arc(s[0], s[1], Math.max(2, s[2] * 0.35), 0, Math.PI * 2); ctx.fill(); }
}

/** A line in percent of the board, drawn to `draw` (0 to 1) of its length, with its arrowhead once whole */
function line(ctx: Ctx, cam: Cam, pct: Pt[], kind: 'run' | 'pass' | 'dribble' | 'pen', colour: string, draw = 1, alpha = 1) {
  const world = pct.map(M);
  const pts: [number, number][] = [];
  const n = Math.max(2, Math.round((world.length - 1) * draw) + 1);
  for (let i = 0; i < n; i++) {
    let q = world[i];
    if (kind === 'dribble' && i > 0 && i < world.length - 1) {
      const a = world[i - 1], b = world[i + 1], nx = -(b[1] - a[1]), ny = b[0] - a[0], l = Math.hypot(nx, ny) || 1;
      const w = Math.sin(i / 5 * Math.PI) * 0.8 * Math.min(1, (world.length - 1 - i) / 6, i / 4);
      q = [q[0] + nx / l * w, q[1] + ny / l * w];
    }
    pts.push(q);
  }
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.setLineDash(kind === 'pass' ? [cam.k * 1.6, cam.k * 1.1] : []);
  for (const [c, wd] of [['rgba(0,0,0,0.35)', 0.95], [colour, 0.55]] as const) {
    ctx.strokeStyle = c; ctx.lineWidth = Math.max(2.5, cam.k * wd);
    path(ctx, cam, pts); ctx.stroke();
  }
  ctx.setLineDash([]);
  if (kind !== 'pen' && draw >= 0.98 && pts.length > 3) {
    const e = cam.p(...pts[pts.length - 1]), b = cam.p(...pts[pts.length - 4]);
    const ang = Math.atan2(e[1] - b[1], e[0] - b[0]), s = Math.max(8, e[2] * 2.1);
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(e[0] + Math.cos(ang) * s * 0.4, e[1] + Math.sin(ang) * s * 0.4);
    ctx.lineTo(e[0] - Math.cos(ang - 0.45) * s, e[1] - Math.sin(ang - 0.45) * s);
    ctx.lineTo(e[0] - Math.cos(ang + 0.45) * s, e[1] - Math.sin(ang + 0.45) * s);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function token(ctx: Ctx, cam: Cam, q: Pt, fill: string, ink: string, label: string, art: BoardVideoArt, o: { ring?: string; name?: string; glow?: number; tv: boolean }) {
  const [x, y, k] = cam.p(...M(q)), r = Math.max(9, k * 1.75);
  ctx.fillStyle = 'rgba(0,0,0,0.33)';
  ctx.beginPath(); ctx.ellipse(x, y + r * 0.85, r * 0.95, r * 0.35, 0, 0, Math.PI * 2); ctx.fill();
  if (o.glow) {
    ctx.strokeStyle = `rgba(255,210,63,${0.5 + 0.4 * o.glow})`; ctx.lineWidth = r * 0.22;
    ctx.beginPath(); ctx.ellipse(x, y + r * 0.85, r * 1.5, r * 0.6, 0, 0, Math.PI * 2); ctx.stroke();
  }
  const ty = y - (o.tv ? r * 0.55 : 0);
  ctx.fillStyle = fill; ctx.strokeStyle = o.ring || '#fff'; ctx.lineWidth = r * 0.16;
  ctx.beginPath(); ctx.arc(x, ty, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath(); ctx.arc(x, ty, r * 0.86, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
  if (label) {
    ctx.fillStyle = ink; ctx.font = `800 ${Math.round(r * 1.15)}px ${art.heading}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, x, ty + r * 0.06);
  }
  if (o.name) {
    ctx.font = `700 ${Math.round(Math.max(11, r * 0.78))}px ${art.font}`;
    const w = ctx.measureText(o.name).width + r * 0.8, ny = ty + r * 1.55;
    ctx.fillStyle = 'rgba(8,14,11,0.82)';
    ctx.beginPath(); ctx.roundRect(x - w / 2, ny - r * 0.5, w, r, r * 0.3); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(o.name, x, ny + r * 0.03);
  }
}

function piece(ctx: Ctx, cam: Cam, it: BoardItem, art: BoardVideoArt, tv: boolean) {
  if ('p' in it || it.t === 'zone') return;
  const q: Pt = [it.x, it.y];
  if (it.t === 'opp' || it.t === 'mate') {
    const mate = it.t === 'mate';
    return token(ctx, cam, q, mate ? art.primaryColor : '#F4F6F8', mate ? '#fff' : '#14202A', String(it.n || ''), art, { tv, ring: mate ? '#fff' : '#14202A' });
  }
  const [x, y, k] = cam.p(...M(q));
  if (it.t === 'cone') {
    const s = Math.max(7, k * 0.9);
    ctx.fillStyle = '#ff7a1a'; ctx.strokeStyle = '#7a2a05'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, y - s * 1.6); ctx.lineTo(x + s * 0.8, y); ctx.lineTo(x - s * 0.8, y); ctx.closePath(); ctx.fill(); ctx.stroke();
    return;
  }
  const r = Math.max(5, k * 0.85), by = y - (tv ? r * 1.3 : 0);
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.ellipse(x, y + r * 0.6, r, r * 0.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#111'; ctx.lineWidth = r * 0.22;
  ctx.beginPath(); ctx.arc(x, by, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(x, by, r * 0.38, 0, Math.PI * 2); ctx.fill();
}

function badge(ctx: Ctx, art: BoardVideoArt, x: number, y: number, s: number) {
  const short = art.clubName.split(/\s+/).filter(w => /^[A-Za-z0-9]/.test(w)).map(w => w[0]).join('').slice(0, 3).toUpperCase() || 'FC';
  ctx.fillStyle = art.primaryColor;
  ctx.beginPath();
  ctx.moveTo(x, y); ctx.lineTo(x + s, y); ctx.lineTo(x + s, y + s * 0.62);
  ctx.quadraticCurveTo(x + s, y + s * 1.05, x + s / 2, y + s * 1.2);
  ctx.quadraticCurveTo(x, y + s * 1.05, x, y + s * 0.62);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = s * 0.06; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = `800 ${s * (short.length > 2 ? 0.34 : 0.42)}px ${art.heading}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(short, x + s / 2, y + s * 0.5);
}

function fit(ctx: Ctx, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text;
  let t = text;
  while (t.length > 4 && ctx.measureText(`${t}…`).width > width) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

// ---- What the move needs, worked out once per video ----

interface Plan {
  base: Record<string, Pt>;
  /** The arrows of each step, by step number */
  arrows: StepArrow[][];
  /** The part of the pitch, in metres along, from the goal we attack to just past the deepest mover */
  win: [number, number];
  nearLeft: boolean;
}
const plans = new WeakMap<BoardVideoArt, Plan>();
function plan(art: BoardVideoArt): Plan {
  const had = plans.get(art);
  if (had) return had;
  const base = Object.fromEntries(art.discs.map(d => [d.id, d.at]));
  const steps = stepsOf(art.board);
  const arrows = Array.from({ length: steps }, (_, i) => stepArrows(art.board, base, i));
  const moved = arrows.flat().flatMap(a => [a.from, a.to]);
  const deep = Math.max(0, ...moved.map(q => q[1]), ...art.board.items.filter(it => !('p' in it) && it.t !== 'zone').map(it => (it as { y: number }).y));
  const win: [number, number] = [0, Math.min(105, Math.max(60, (deep + 9) * 1.05))];
  const nearLeft = moved.length > 0 && moved.reduce((n, q) => n + q[0], 0) / moved.length < 50;
  const out = { base, arrows, win, nearLeft };
  plans.set(art, out);
  return out;
}

/** One frame of the video, `t` seconds in, on a canvas of the shape's own size */
export function drawBoardFrame(ctx: Ctx, art: BoardVideoArt, t: number) {
  const [W, H] = VIDEO_SIZES[art.shape];
  const wide = W > H, tv = art.camera === 'tv', u = Math.min(W, H) / 1080, pad = 48 * u;
  const board = art.board, steps = stepsOf(board), pl = plan(art), ph = videoPhase(board, t);

  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#05090c'); g.addColorStop(1, '#0d1a12');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  if (ph.kind === 'intro' || ph.kind === 'outro') {
    // Title card and end card: the club's colour, wiped in from the left
    const k = ease(Math.min(1, ph.k * (ph.kind === 'intro' ? 2.2 : 2)));
    ctx.fillStyle = art.primaryColor; ctx.fillRect(0, 0, W * k, H);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let s = 0; s < 6; s++) ctx.fillRect(W * (0.62 + s * 0.07) * k, 0, W * 0.025, H);
    ctx.globalAlpha = clamp(ph.k * 3 - 0.6);
    const x = W * 0.08;
    badge(ctx, art, x, H / 2 - 230 * u, 120 * u);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.font = `800 ${(wide ? 120 : 100) * u}px ${art.heading}`;
    ctx.fillText(fit(ctx, ph.kind === 'intro' ? board.name : art.clubName, W * 0.86), x, H / 2 + 30 * u);
    ctx.font = `600 ${38 * u}px ${art.font}`;
    ctx.fillText(fit(ctx, ph.kind === 'intro' ? `${art.title}, ${steps} steps` : 'Made with itsfootball.club', W * 0.86), x, H / 2 + 96 * u);
    ctx.globalAlpha = 1;
    return;
  }

  const run = ph as Extract<Phase, { step: number }>, i = run.step, moving = run.kind === 'move';
  const shown = moving ? i + 1 : i;
  const capH = 92 * u, capY = H - capH - pad;
  const box = tv
    ? (wide ? { x: 0, y: H * 0.19, w: W, h: H * 0.6 } : { x: 0, y: H * 0.17, w: W, h: H * 0.62 })
    : (wide ? { x: W * 0.04, y: H * 0.17, w: W * 0.92, h: H * 0.62 } : { x: W * 0.05, y: H * 0.14, w: W * 0.9, h: H * 0.66 });
  // Landscape on TV keeps the whole pitch, like a broadcast; the rest frame on the move
  const cam = camera(art.camera, wide, box, tv && wide ? [0, 105] : pl.win, pl.nearLeft);

  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, capY - 14 * u); ctx.clip();
  pitch(ctx, cam);
  // The coach's own drawings stay throughout: zones under everything, then lines
  for (const it of board.items) {
    if (it.t !== 'zone') continue;
    path(ctx, cam, [[it.x, it.y], [it.x + it.w, it.y], [it.x + it.w, it.y + it.h], [it.x, it.y + it.h]].map(q => M(q as Pt)));
    ctx.globalAlpha = 0.22; ctx.fillStyle = it.c; ctx.fill();
    ctx.globalAlpha = 0.9; ctx.strokeStyle = it.c; ctx.lineWidth = 2 * u; ctx.setLineDash([12 * u, 9 * u]); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  for (const it of board.items) if ('p' in it) line(ctx, cam, sampleCurve(it.p, 3), it.t, it.c);
  // The next step's arrows draw while everyone waits, then fade as the players run them
  const next = pl.arrows[i + 1] || [];
  const draw = ph.kind === 'hold' ? ease(clamp((ph.k - 0.15) / 0.6)) : moving ? 1 : 0;
  const alpha = moving ? 1 - ease(ph.k) * 0.75 : 1;
  if (draw > 0) for (const a of next) line(ctx, cam, arrowPoints(a, 24), a.kind, a.opp ? ARROW_COLOR.opp : ARROW_COLOR[a.kind], draw, alpha);

  const at = moving ? i + ease(ph.k) : i;
  const placed = placedAtTime(board, pl.base, at);
  const view = withPieces(board, placed);
  const carrier = (() => {
    const bi = board.items.findIndex(it => it.t === 'ball');
    const b = bi >= 0 ? placedAt(board, pl.base, shown).pieces[bi] : null;
    return b ? art.discs.find(d => { const q = placed.players[d.id] || d.at; return Math.hypot(q[0] - b[0], q[1] - b[1]) < 7; })?.id : undefined;
  })();
  // Far things first, so nearer players stand in front of them
  const depth = (q: Pt) => cam.p(...M(q))[1];
  const things: { y: number; draw: () => void }[] = [];
  for (const d of art.discs) {
    const q = placed.players[d.id] || d.at;
    things.push({ y: depth(q), draw: () => token(ctx, cam, q, d.gk ? '#F59E0B' : art.primaryColor, d.gk ? '#1a1205' : '#fff', d.n > 0 ? String(d.n) : '', art,
      { tv, name: art.names ? d.name : undefined, glow: !moving && d.id === carrier ? 0.5 + 0.5 * Math.sin(t * 6) : 0 }) });
  }
  for (const it of view.items) {
    if ('p' in it || it.t === 'zone') continue;
    things.push({ y: depth([it.x, it.y]) + (it.t === 'ball' ? 0.5 : 0), draw: () => piece(ctx, cam, it, art, tv) });
  }
  things.sort((a, b) => a.y - b.y).forEach(x => x.draw());
  ctx.restore();
  if (tv) {
    const v = ctx.createLinearGradient(0, H * 0.7, 0, capY);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.5)');
    ctx.fillStyle = v; ctx.fillRect(0, H * 0.7, W, capY - H * 0.7);
  }

  // Top: the crest, the move and the game; the step and its progress on the right
  badge(ctx, art, pad, pad * 0.9, 64 * u);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#fff';
  ctx.font = `800 ${50 * u}px ${art.heading}`;
  ctx.fillText(fit(ctx, board.name, W - pad * 2 - 88 * u - 200 * u), pad + 88 * u, pad * 0.9 + 40 * u);
  ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.font = `600 ${27 * u}px ${art.font}`;
  ctx.fillText(fit(ctx, art.title, W - pad * 2 - 88 * u - 200 * u), pad + 88 * u, pad * 0.9 + 76 * u);
  ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.font = `700 ${28 * u}px ${art.heading}`;
  ctx.fillText(`Step ${shown + 1} of ${steps}`, W - pad, pad * 0.9 + 40 * u);
  for (let s = 0; s < steps; s++) {
    ctx.fillStyle = s <= shown ? art.primaryColor : 'rgba(255,255,255,0.25)';
    ctx.beginPath(); ctx.roundRect(W - pad - (steps - s) * 34 * u + 6 * u, pad * 0.9 + 58 * u, 26 * u, 7 * u, 4 * u); ctx.fill();
  }

  // Bottom: a caption bar with the step's number and its note
  const caption = (shown > 0 ? board.frames?.[shown - 1]?.note : board.note) || '';
  const bw = Math.min(W - pad * 2, 1500 * u);
  ctx.fillStyle = 'rgba(8,13,10,0.9)'; ctx.beginPath(); ctx.roundRect(pad, capY, bw, capH, 14 * u); ctx.fill();
  ctx.fillStyle = art.primaryColor; ctx.beginPath(); ctx.roundRect(pad, capY, capH, capH, [14 * u, 0, 0, 14 * u]); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 ${46 * u}px ${art.heading}`;
  ctx.fillText(String(shown + 1), pad + capH / 2, capY + capH / 2 + 2 * u);
  ctx.textAlign = 'left'; ctx.font = `600 ${(wide ? 34 : 30) * u}px ${art.font}`;
  ctx.fillText(fit(ctx, caption || `Step ${shown + 1}`, bw - capH - 50 * u), pad + capH + 26 * u, capY + capH / 2 + 2 * u);
  ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.font = `700 ${22 * u}px ${art.font}`; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
  ctx.fillText('itsfootball.club', W - pad, capY - 16 * u);
}

export async function makeBoardVideo(art: BoardVideoArt, onProgress: (done: number) => void, signal: AbortSignal): Promise<Blob> {
  const { encodeCanvas } = await import('./year-video');
  const [W, H] = VIDEO_SIZES[art.shape];
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  return encodeCanvas(canvas, boardVideoLength(art.board), t => drawBoardFrame(ctx, art, t), BITRATE[art.shape], onProgress, signal);
}
