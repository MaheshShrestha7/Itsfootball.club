// The coach's tactics board: one board per situation (open play, our corner, ...), each with its own
// drawings and its own player positions. Everything is a percentage of the upright pitch,
// [left, top], so a board drawn on a phone looks the same on a desk and in the downloaded image.

export type Pt = [number, number];
export type LineKind = 'run' | 'pass' | 'dribble' | 'pen';
/** `mate` is one of our own players on a drill diagram, where there is no line-up to draw from */
export type PieceKind = 'ball' | 'cone' | 'opp' | 'mate';

export type BoardItem =
  | { t: LineKind; c: string; p: Pt[] }
  | { t: 'zone'; c: string; x: number; y: number; w: number; h: number }
  | { t: PieceKind; x: number; y: number; n?: number };

export interface TacticsBoard {
  id: string;
  name: string;
  /** Players may see this board in the club app once the line-up is published */
  show: boolean;
  note: string;
  /** Where a player stands on this board, by line-up slot id; the rest stand where the line-up has them */
  players: Record<string, Pt>;
  items: BoardItem[];
  /** Steps 2, 3, ... of a move: where players and pieces stand after each one. A step only lists what it moves;
   *  everything else stays where the step before left it. Pieces are keyed by their index in `items`. */
  frames?: Frame[];
  /** A play made on the Playbook page, away from any game: the format and formation its players stand in */
  shape?: { format: string; key: string };
  /** On such a play, the squad member the coach put on each spot, by the spot's number in the formation */
  cast?: Record<string, string>;
  /** On such a play, the spots the coach took off the pitch, by number */
  off?: number[];
}

export interface Frame { players: Record<string, Pt>; pieces: Record<string, Pt>; note?: string }
export const MAX_STEP_NOTE = 120;

export const BOARD_COLORS = ['#FFFFFF', '#FACC15', '#38BDF8', '#FB7185'];
export const MAX_BOARDS = 10;
export const MAX_ITEMS = 60;
export const MAX_NOTE = 280;
/** Steps after the first, so a move plays in up to 8 steps */
export const MAX_FRAMES = 7;
/** A club keeps this many boards in its playbook */
export const MAX_PLAYS = 30;
/** Drawings on one training drill diagram: a session plan holds up to 20 of them */
export const MAX_DRILL_ITEMS = 30;
const MAX_POINTS = 60;
const LINES = ['run', 'pass', 'dribble', 'pen'];
const PIECES = ['ball', 'cone', 'opp', 'mate'];

const STARTERS: [string, string][] = [
  ['open', 'Open play'], ['corner', 'Our corner'], ['their-corner', 'Their corner'], ['free-kick', 'Free kick'], ['goal-kick', 'Goal kick'],
];
export const defaultBoards = (): TacticsBoard[] =>
  STARTERS.map(([id, name]) => ({ id, name, show: false, note: '', players: {}, items: [] }));

const num = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v * 100) / 100)) : null;
// Drawings may run a little past the touchline (a corner taker, a ball on the corner arc)
const pt = (v: unknown): Pt | null => {
  if (!Array.isArray(v)) return null;
  const x = num(v[0], -5, 105), y = num(v[1], -5, 105);
  return x === null || y === null ? null : [x, y];
};
const color = (v: unknown) => (typeof v === 'string' && BOARD_COLORS.includes(v) ? v : BOARD_COLORS[0]);

function cleanItem(raw: unknown): BoardItem | null {
  const i = raw as Record<string, unknown>;
  if (!i || typeof i !== 'object') return null;
  if (LINES.includes(i.t as string)) {
    const p = (Array.isArray(i.p) ? i.p : []).map(pt).filter((q): q is Pt => !!q).slice(0, MAX_POINTS);
    return p.length < 2 ? null : { t: i.t as LineKind, c: color(i.c), p };
  }
  const x = num(i.x, -5, 105), y = num(i.y, -5, 105);
  if (x === null || y === null) return null;
  if (i.t === 'zone') {
    const w = num(i.w, 0, 110), h = num(i.h, 0, 110);
    return w === null || h === null ? null : { t: 'zone', c: color(i.c), x, y, w, h };
  }
  if (!PIECES.includes(i.t as string)) return null;
  const n = num(i.n, 1, 99);
  return i.t === 'opp' || i.t === 'mate' ? { t: i.t, x, y, n: n === null ? 1 : Math.round(n) } : { t: i.t as PieceKind, x, y };
}

/**
 * Boards as the app will draw them, whatever came back from the database or the browser's storage:
 * a fixture with nothing saved starts with the five starter boards (a coach can rename or delete any
 * of them afterwards), and anything malformed is dropped rather than drawn. Colours come from the palette only, so nothing typed into the data reaches the page as markup.
 */
export function cleanBoards(raw: unknown, starters = true): TacticsBoard[] {
  const seen = new Set<string>();
  const list = (Array.isArray(raw) ? raw : []).map((r): TacticsBoard | null => {
    const b = r as Record<string, unknown>;
    if (!b || typeof b !== 'object' || typeof b.id !== 'string' || !/^[\w-]{1,40}$/.test(b.id) || seen.has(b.id)) return null;
    seen.add(b.id);
    const items = (Array.isArray(b.items) ? b.items : []).map(cleanItem).filter((i): i is BoardItem => !!i).slice(0, MAX_ITEMS);
    const frames = (Array.isArray(b.frames) ? b.frames : []).slice(0, MAX_FRAMES).map((f): Frame => ({
      players: cleanPlayers((f as Frame)?.players),
      pieces: cleanPieces((f as Frame)?.pieces, items),
      ...(typeof (f as Frame)?.note === 'string' && (f as Frame).note!.trim() ? { note: (f as Frame).note!.slice(0, MAX_STEP_NOTE) } : {}),
    }));
    return {
      id: b.id,
      name: (typeof b.name === 'string' ? b.name.trim().slice(0, 30) : '') || 'Board',
      show: b.show === true,
      note: typeof b.note === 'string' ? b.note.slice(0, MAX_NOTE) : '',
      players: cleanPlayers(b.players),
      items,
      ...(frames.length ? { frames } : {}),
      ...(shapeOf(b.shape) ? { shape: shapeOf(b.shape)! } : {}),
      ...(castOf(b.cast) ? { cast: castOf(b.cast)! } : {}),
      ...(Array.isArray(b.off) && b.off.some(n => Number.isInteger(n) && n >= 0 && n < 30)
        ? { off: [...new Set((b.off as unknown[]).filter((n): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < 30))].sort((x, y) => x - y) } : {}),
    };
  }).filter((b): b is TacticsBoard => !!b);
  return list.length || !starters ? list.slice(0, starters ? MAX_BOARDS : MAX_PLAYS) : defaultBoards();
}

function shapeOf(raw: unknown): { format: string; key: string } | null {
  const s = raw as { format?: unknown; key?: unknown } | null;
  return s && typeof s.format === 'string' && typeof s.key === 'string' && s.format.length <= 10 && s.key.length <= 20
    ? { format: s.format, key: s.key } : null;
}

function castOf(raw: unknown): Record<string, string> | null {
  if (!raw || typeof raw !== 'object') return null;
  const out = Object.fromEntries(Object.entries(raw as object).filter(([k, v]) => /^\d{1,2}$/.test(k) && typeof v === 'string' && /^[\w-]{1,40}$/.test(v)).slice(0, 30));
  return Object.keys(out).length ? out : null;
}

const onPitch = (p: Pt): Pt => [Math.min(98, Math.max(2, p[0])), Math.min(98, Math.max(2, p[1]))];
function cleanPlayers(raw: unknown): Record<string, Pt> {
  const players: Record<string, Pt> = {};
  if (raw && typeof raw === 'object') {
    for (const [id, v] of Object.entries(raw as object).slice(0, 30)) {
      const p = pt(v);
      if (p && id.length <= 40) players[id] = onPitch(p);
    }
  }
  return players;
}
/** A step's piece positions: only keys that point at a ball, cone or player disc in `items` */
function cleanPieces(raw: unknown, items: BoardItem[]): Record<string, Pt> {
  const out: Record<string, Pt> = {};
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as object).slice(0, MAX_ITEMS)) {
      const it = /^\d{1,2}$/.test(k) ? items[Number(k)] : undefined;
      const p = pt(v);
      if (it && !('p' in it) && it.t !== 'zone' && p) out[k] = p;
    }
  }
  return out;
}

/** A drill diagram on a session plan: drawings only, no line-up behind them. Null when there's nothing on it. */
export function cleanDrill(raw: unknown): { items: BoardItem[] } | null {
  const items = (Array.isArray((raw as { items?: unknown })?.items) ? (raw as { items: unknown[] }).items : [])
    .map(cleanItem).filter((i): i is BoardItem => !!i).slice(0, MAX_DRILL_ITEMS);
  return items.length ? { items } : null;
}

// ---- Editing helpers that keep a board's steps in line with its drawings ----

/** The board without the drawings `drop` picks; later pieces move down an index, so their steps follow them */
export function dropItems(board: TacticsBoard, drop: (it: BoardItem, i: number) => boolean): TacticsBoard {
  const map = new Map<number, number>();
  const items = board.items.filter((it, i) => {
    if (drop(it, i)) return false;
    map.set(i, map.size);
    return true;
  });
  if (!board.frames) return { ...board, items };
  const frames = board.frames.map(f => ({
    ...f,
    pieces: Object.fromEntries(Object.entries(f.pieces).flatMap(([k, v]): [string, Pt][] => (map.has(Number(k)) ? [[String(map.get(Number(k))), v]] : []))),
  }));
  return { ...board, items, frames };
}

/**
 * The opponents set out in a shape: the formation's slots turned to face our goal (they attack down the
 * board, we attack up), numbered from the keeper. Opponents already on the board make way.
 */
export function opponentsInShape(board: TacticsBoard, coords: { x: number; y: number }[]): TacticsBoard {
  const kept = dropItems(board, it => it.t === 'opp');
  const room = Math.max(0, MAX_ITEMS - kept.items.length);
  const opps: BoardItem[] = coords.slice(0, room).map((c, i) => ({ t: 'opp', x: 100 - c.y, y: c.x, n: i + 1 }));
  return { ...kept, items: [...kept.items, ...opps] };
}

// ---- Steps: a move played out one step at a time ----

export interface Placed { players: Record<string, Pt>; pieces: Record<string, Pt> }

/** Where everyone stands at `step` (0 is the board as drawn). `base` is each player's spot on the board. */
export function placedAt(board: TacticsBoard, base: Record<string, Pt>, step: number): Placed {
  const pieces: Record<string, Pt> = {};
  board.items.forEach((it, i) => { if (!('p' in it) && it.t !== 'zone') pieces[i] = [it.x, it.y]; });
  const out = { players: { ...base }, pieces };
  for (const f of (board.frames || []).slice(0, step)) {
    Object.assign(out.players, f.players);
    Object.assign(out.pieces, f.pieces);
  }
  return out;
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
/** Part way (t from 0 to 1) from one step's positions to the next, eased so a run starts and stops gently */
export function between(a: Placed, b: Placed, t: number): Placed {
  const k = ease(Math.min(1, Math.max(0, t)));
  const mix = (from: Record<string, Pt>, to: Record<string, Pt>) =>
    Object.fromEntries(Object.entries(to).map(([id, q]) => {
      const p = from[id] || q;
      return [id, [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k] as Pt];
    }));
  return { players: mix(a.players, b.players), pieces: mix(a.pieces, b.pieces) };
}

/** The board with its pieces standing where `at` has them, for drawing one step or a frame of the playback */
export function withPieces(board: TacticsBoard, at: Placed): TacticsBoard {
  return {
    ...board,
    players: at.players,
    items: board.items.map((it, i) => (at.pieces[i] && !('p' in it) && it.t !== 'zone' ? { ...it, x: at.pieces[i][0], y: at.pieces[i][1] } : it)),
  };
}

// ---- The club playbook: boards kept for any game ----
// A board's player spots are keyed by the game's line-up slot ids, which change from game to game. In the
// playbook they are keyed by the slot's place in the line-up ("0" is the first slot, usually the keeper),
// so a corner routine saved from one 4-3-3 lands on the same spots in the next.

const remap = (players: Record<string, Pt>, to: (id: string) => string | undefined) =>
  Object.fromEntries(Object.entries(players).flatMap(([id, p]): [string, Pt][] => { const k = to(id); return k === undefined ? [] : [[k, p]]; }));

export function toPlay(board: TacticsBoard, slotIds: string[], id: string): TacticsBoard {
  const at = (sid: string) => { const i = slotIds.indexOf(sid); return i < 0 ? undefined : String(i); };
  return {
    ...board, id, show: false,
    players: remap(board.players, at),
    ...(board.frames ? { frames: board.frames.map(f => ({ ...f, players: remap(f.players, at) })) } : {}),
  };
}

export function fromPlay(play: TacticsBoard, slotIds: string[], id: string): TacticsBoard {
  const at = (k: string) => slotIds[Number(k)];
  return {
    ...play, id, show: false,
    players: remap(play.players, at),
    ...(play.frames ? { frames: play.frames.map(f => ({ ...f, players: remap(f.players, at) })) } : {}),
  };
}

// ---- Geometry ----

/** Ramer-Douglas-Peucker: a shaky finger trail becomes the few points that carry its shape */
export function simplify(pts: Pt[], eps: number): Pt[] {
  if (pts.length < 3) return pts;
  const a = pts[0], b = pts[pts.length - 1];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let max = 0, idx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((b[0] - a[0]) * (a[1] - pts[i][1]) - (a[0] - pts[i][0]) * (b[1] - a[1])) / len;
    if (d > max) { max = d; idx = i; }
  }
  return max > eps ? [...simplify(pts.slice(0, idx + 1), eps).slice(0, -1), ...simplify(pts.slice(idx), eps)] : [a, b];
}

/** Points every `step` pixels along the smooth curve (Catmull-Rom) through `pts`; the last one is the tip */
export function sampleCurve(pts: Pt[], step = 2): Pt[] {
  if (pts.length < 2) return pts;
  const fine: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    for (let k = 0; k < 24; k++) {
      const t = k / 24, t2 = t * t, t3 = t2 * t;
      fine.push([0, 1].map(d => 0.5 * (2 * p1[d] + (p2[d] - p0[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (3 * p1[d] - p0[d] - 3 * p2[d] + p3[d]) * t3)) as Pt);
    }
  }
  fine.push(pts[pts.length - 1]);
  // Walk the fine points and drop one every `step` pixels, so dashes and waves keep an even rhythm
  const out: Pt[] = [fine[0]];
  let carry = 0;
  for (let i = 1; i < fine.length; i++) {
    const a = fine[i - 1], b = fine[i], seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let at = step - carry;
    while (at <= seg) { out.push([a[0] + (b[0] - a[0]) * at / seg, a[1] + (b[1] - a[1]) * at / seg]); at += step; }
    carry = (carry + seg) % step;
  }
  const tip = fine[fine.length - 1], last = out[out.length - 1];
  if (last[0] !== tip[0] || last[1] !== tip[1]) out.push(tip);
  return out;
}

const HEAD = 13;
const f = (n: number) => n.toFixed(1);
const poly = (pts: Pt[]) => 'M' + pts.map(q => `${f(q[0])} ${f(q[1])}`).join('L');

/**
 * A drawn line in pixels: the stroke's path and, for an arrow, the three corners of its head.
 * A run is a plain curve, a pass is the same curve dashed by the caller, a dribble waves along the
 * curve and straightens into the head, and the pen has no head at all.
 */
export function lineShape(kind: LineKind, pts: Pt[]): { d: string; head: string } {
  const curve = sampleCurve(pts, 2);
  if (kind === 'pen' || curve.length * 2 < HEAD * 1.5) return { d: poly(curve), head: '' };
  const tip = curve[curve.length - 1];
  const back = curve[Math.max(0, curve.length - 1 - Math.round(HEAD / 2))];
  const ang = Math.atan2(tip[1] - back[1], tip[0] - back[0]);
  const wing = (a: number): Pt => [tip[0] - HEAD * Math.cos(ang + a), tip[1] - HEAD * Math.sin(ang + a)];
  const head = [tip, wing(0.42), wing(-0.42)].map(q => `${f(q[0])},${f(q[1])}`).join(' ');
  // The stroke stops inside the head, so a thick line never pokes out past the point
  const body = curve.slice(0, Math.max(2, curve.length - Math.round(HEAD * 0.8 / 2)));
  if (kind !== 'dribble') return { d: poly(body), head };
  const WAVE = 16, AMP = 4, end = (body.length - 1) * 2;
  const wavy = body.map((q, i): Pt => {
    const next = body[Math.min(body.length - 1, i + 1)], prev = body[Math.max(0, i - 1)];
    const n = Math.atan2(next[1] - prev[1], next[0] - prev[0]) + Math.PI / 2;
    const l = i * 2, fade = Math.max(0, Math.min(1, l / 8, (end - l) / 10));
    const off = Math.sin(l / WAVE * Math.PI * 2) * AMP * fade;
    return [q[0] + Math.cos(n) * off, q[1] + Math.sin(n) * off];
  });
  return { d: poly(wavy), head };
}

/** The drawing under a tap, for Erase: its index in `items`, or -1. `w` and `h` are the pitch in pixels. */
export function hitItem(items: BoardItem[], at: Pt, w: number, h: number): number {
  const P: Pt = [at[0] * w / 100, at[1] * h / 100];
  let best = -1, bestD = 18;
  // Later drawings sit on top, so they win a tie
  items.forEach((it, i) => {
    let d = 99;
    if ('p' in it) {
      for (const q of sampleCurve(it.p.map((p): Pt => [p[0] * w / 100, p[1] * h / 100]), 4)) d = Math.min(d, Math.hypot(q[0] - P[0], q[1] - P[1]));
    } else if (it.t === 'zone') {
      d = at[0] >= it.x && at[0] <= it.x + it.w && at[1] >= it.y && at[1] <= it.y + it.h ? 12 : 99;
    } else {
      d = Math.hypot(it.x * w / 100 - P[0], it.y * h / 100 - P[1]) - 6;
    }
    if (d <= bestD) { bestD = d; best = i; }
  });
  return best;
}

// ---- Playing a move: the same timing on the screen and in the saved video ----

const FIRST_HOLD = 0.8, STEP_MOVE = 1.2, STEP_HOLD = 0.6, LAST_HOLD = 1.6;

/** Seconds a move with `steps` steps takes to play, pauses included */
export const moveLength = (steps: number) =>
  steps < 2 ? 0 : FIRST_HOLD + (steps - 1) * STEP_MOVE + (steps - 2) * STEP_HOLD + LAST_HOLD;

/** Where the move is `t` seconds in, as a step number: 1.5 is half way from step 2 to step 3 (counting from 0) */
export function stepAtTime(steps: number, t: number): number {
  if (steps < 2 || t < FIRST_HOLD) return 0;
  let left = t - FIRST_HOLD;
  for (let k = 0; k < steps - 1; k++) {
    if (left < STEP_MOVE) return k + left / STEP_MOVE;
    left -= STEP_MOVE;
    if (k < steps - 2) {
      if (left < STEP_HOLD) return k + 1;
      left -= STEP_HOLD;
    }
  }
  return steps - 1;
}

/** Where everyone stands at a step that may fall between two (`at` 1.5 is half way from the 2nd step to the 3rd) */
export function placedAtTime(board: TacticsBoard, base: Record<string, Pt>, at: number): Placed {
  const k = Math.max(0, Math.floor(at)), f = at - k;
  const from = placedAt(board, base, k);
  return f > 0 && k < (board.frames?.length || 0) ? between(from, placedAt(board, base, k + 1), f) : from;
}

// ---- Arrows a step draws by itself ----

export interface StepArrow { kind: 'run' | 'pass' | 'dribble'; from: Pt; to: Pt; bend: number; opp?: boolean }
const gap = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/**
 * What happens in step `step` (1 and up), worked out from where things stood before it: a player who moved
 * made a run, the ball that moved was passed, and a player who moved with the ball at his feet dribbled.
 */
export function stepArrows(board: TacticsBoard, base: Record<string, Pt>, step: number): StepArrow[] {
  if (step < 1 || step > (board.frames?.length || 0)) return [];
  const a = placedAt(board, base, step - 1), b = placedAt(board, base, step);
  const bi = board.items.findIndex(it => it.t === 'ball');
  const ball = bi >= 0 && a.pieces[bi] && b.pieces[bi] ? [a.pieces[bi], b.pieces[bi]] : null;
  const out: StepArrow[] = [];
  let dribbled = false;
  const moved = (from: Pt | undefined, to: Pt | undefined, opp?: boolean) => {
    if (!from || !to || gap(from, to) < 3) return;
    const drib = !!ball && !dribbled && !opp && gap(from, ball[0]) < 7 && gap(to, ball[1]) < 7 && gap(ball[0], ball[1]) >= 3;
    if (drib) dribbled = true;
    out.push({ kind: drib ? 'dribble' : 'run', from, to, bend: out.length % 2 ? -1 : 1, ...(opp ? { opp: true } : {}) });
  };
  for (const id of Object.keys(b.players)) moved(a.players[id], b.players[id]);
  board.items.forEach((it, i) => { if (it.t === 'opp' || it.t === 'mate') moved(a.pieces[i], b.pieces[i], it.t === 'opp'); });
  if (ball && !dribbled && gap(ball[0], ball[1]) >= 3) out.push({ kind: 'pass', from: ball[0], to: ball[1], bend: 0 });
  return out;
}

/** An arrow's line as points for lineShape: a gentle curve for a run, straight for a pass */
export function arrowPoints(a: StepArrow, steps = 12): Pt[] {
  const dx = a.to[0] - a.from[0], dy = a.to[1] - a.from[1];
  const c: Pt = [(a.from[0] + a.to[0]) / 2 - dy * 0.16 * a.bend, (a.from[1] + a.to[1]) / 2 + dx * 0.16 * a.bend];
  return Array.from({ length: steps + 1 }, (_, i) => {
    const k = i / steps;
    return [(1 - k) ** 2 * a.from[0] + 2 * (1 - k) * k * c[0] + k * k * a.to[0], (1 - k) ** 2 * a.from[1] + 2 * (1 - k) * k * c[1] + k * k * a.to[1]];
  });
}

/** The colour of each kind of arrow, the same on the screen and in the video */
export const ARROW_COLOR = { run: '#FFD23F', pass: '#FFFFFF', dribble: '#7CF0FF', opp: '#CBD5E1' } as const;
