'use client';

// A tactics board's move as an MP4, made in the coach's own browser: every frame is drawn on a canvas and
// encoded with WebCodecs (lib/year-video). Nothing is uploaded or stored on the server; the file goes
// straight to the phone's share sheet or downloads.
import { lineShape, moveLength, placedAtTime, stepAtTime, withPieces, type BoardItem, type Pt, type TacticsBoard } from './tactics-board';
import { canSaveVideo, encodeCanvas } from './year-video';

/** 4:5, the tallest shape a Facebook or Instagram feed shows whole; WhatsApp takes it as it is */
export const BOARD_VIDEO_W = 1080;
export const BOARD_VIDEO_H = 1350;
const BITRATE = 4_000_000;

export interface VideoDisc { id: string; n: number; gk: boolean; name: string; at: Pt }
export interface BoardVideoArt {
  board: TacticsBoard;
  /** The line-up's players where step 1 has them */
  discs: VideoDisc[];
  names: boolean;
  /** e.g. "Riverside FC vs Harbour United" */
  title: string;
  primaryColor: string;
  /** The page's own font, so the video reads like the site */
  font: string;
}

export const canSaveBoardVideo = () => canSaveVideo({ width: BOARD_VIDEO_W, height: BOARD_VIDEO_H, bitrate: BITRATE });

/** Seconds the video runs: the move, with a pause on the first and last step */
export const boardVideoLength = (board: TacticsBoard) => moveLength((board.frames?.length || 0) + 1);

// The pitch sits under the header; drawings use the same pixel sizes as the screen board, scaled up
const HEAD_H = 170, FOOT_H = 190, SCALE = 1.75;
const PH = BOARD_VIDEO_H - HEAD_H - FOOT_H, PW = Math.round(PH * 9 / 13);
const PX = (BOARD_VIDEO_W - PW) / 2;

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, lines: number): string[] {
  const out: string[] = [];
  for (const word of text.replace(/\s+/g, ' ').trim().split(' ')) {
    const last = out[out.length - 1];
    if (last !== undefined && ctx.measureText(`${last} ${word}`).width <= width) out[out.length - 1] = `${last} ${word}`;
    else if (word) out.push(word);
  }
  return out.slice(0, lines);
}

function drawPitch(ctx: CanvasRenderingContext2D, w: number, h: number) {
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 ? '#133823' : '#0f2e1c';
    ctx.fillRect(0, h * i / 10, w, h / 10 + 1);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2);
  ctx.moveTo(w / 2 + w * 0.13, h / 2); ctx.arc(w / 2, h / 2, w * 0.13, 0, Math.PI * 2);
  for (const end of [0, 1]) {
    const y = (v: number) => (end ? h - v : v);
    ctx.rect(w * 0.18, Math.min(y(0), y(h * 0.16)), w * 0.64, h * 0.16);
    ctx.rect(w * 0.32, Math.min(y(0), y(h * 0.06)), w * 0.36, h * 0.06);
  }
  ctx.stroke();
}

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, ring: string, label: string, ink: string, font: string) {
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.arc(x, y + 2, r + 0.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = fill; ctx.strokeStyle = ring; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  if (!label) return;
  ctx.fillStyle = ink;
  ctx.font = `800 ${Math.round(r * 0.95)}px ${font}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y + 1);
}

function drawItem(ctx: CanvasRenderingContext2D, it: BoardItem, w: number, h: number, art: BoardVideoArt) {
  const X = (v: number) => v * w / 100, Y = (v: number) => v * h / 100;
  if (it.t === 'zone') {
    ctx.save();
    ctx.globalAlpha = 0.2; ctx.fillStyle = it.c;
    ctx.beginPath(); ctx.roundRect(X(it.x), Y(it.y), X(it.w), Y(it.h), 10); ctx.fill();
    ctx.globalAlpha = 0.9; ctx.strokeStyle = it.c; ctx.lineWidth = 2; ctx.setLineDash([7, 6]); ctx.stroke();
    ctx.restore();
    return;
  }
  if ('p' in it) {
    const { d, head } = lineShape(it.t, it.p.map((q): Pt => [X(q[0]), Y(q[1])]));
    const path = new Path2D(d);
    const tip = head ? head.split(' ').map(q => q.split(',').map(Number)) : [];
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.setLineDash(it.t === 'pass' ? [9, 7] : []);
    for (const [colour, width] of [['rgba(4,17,10,0.55)', 6.5], [it.c, 3.2]] as const) {
      ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.stroke(path);
      if (tip.length === 3) {
        ctx.setLineDash([]);
        ctx.fillStyle = colour;
        ctx.beginPath(); ctx.moveTo(tip[0][0], tip[0][1]); ctx.lineTo(tip[1][0], tip[1][1]); ctx.lineTo(tip[2][0], tip[2][1]); ctx.closePath(); ctx.fill();
        ctx.setLineDash(it.t === 'pass' ? [9, 7] : []);
      }
    }
    ctx.restore();
    return;
  }
  const x = X(it.x), y = Y(it.y);
  if (it.t === 'ball') return disc(ctx, x, y, 8.5, '#fff', '#0b0f14', '', '', art.font);
  if (it.t === 'cone') {
    ctx.fillStyle = '#F97316'; ctx.strokeStyle = '#7C2D12'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x, y - 11); ctx.lineTo(x + 8, y + 7.5); ctx.lineTo(x - 8, y + 7.5); ctx.closePath(); ctx.fill(); ctx.stroke();
    return;
  }
  if (it.t === 'mate') return disc(ctx, x, y, 13.5, art.primaryColor, 'rgba(255,255,255,0.92)', String(it.n || ''), '#fff', art.font);
  disc(ctx, x, y, 13.5, '#1E293B', '#E2E8F0', String(it.n || ''), '#fff', art.font);
}

/** One frame of the video, `t` seconds in */
export function drawBoardFrame(ctx: CanvasRenderingContext2D, art: BoardVideoArt, t: number) {
  const steps = (art.board.frames?.length || 0) + 1;
  const at = stepAtTime(steps, t);
  const base = Object.fromEntries(art.discs.map(d => [d.id, d.at]));
  const placed = placedAtTime(art.board, base, at);
  const view = withPieces(art.board, placed);
  const step = Math.round(at);
  const font = art.font;

  ctx.fillStyle = '#070B12';
  ctx.fillRect(0, 0, BOARD_VIDEO_W, BOARD_VIDEO_H);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fff';
  ctx.font = `800 54px ${font}`;
  ctx.fillText(art.board.name, 64, 88);
  ctx.fillStyle = '#9aa4b2';
  ctx.font = `600 30px ${font}`;
  ctx.fillText(art.title, 64, 134);
  ctx.textAlign = 'right';
  ctx.fillStyle = art.primaryColor;
  ctx.font = `800 32px ${font}`;
  ctx.fillText(`Step ${step + 1} of ${steps}`, BOARD_VIDEO_W - 64, 88);

  ctx.save();
  ctx.translate(PX, HEAD_H);
  ctx.beginPath(); ctx.roundRect(0, 0, PW, PH, 18); ctx.clip();
  ctx.scale(SCALE, SCALE);
  const w = PW / SCALE, h = PH / SCALE;
  drawPitch(ctx, w, h);
  // Lines and zones under the players, the ball and the other pieces on top, as on the screen
  for (const it of view.items) if (it.t === 'zone') drawItem(ctx, it, w, h, art);
  for (const it of view.items) if ('p' in it) drawItem(ctx, it, w, h, art);
  for (const d of art.discs) {
    const p = placed.players[d.id] || d.at;
    const x = p[0] * w / 100, y = p[1] * h / 100;
    disc(ctx, x, y, 15, d.gk ? '#F59E0B' : art.primaryColor, 'rgba(255,255,255,0.92)', d.n > 0 ? String(d.n) : '', d.gk ? '#1a1205' : '#fff', font);
    if (art.names) {
      ctx.font = `700 10px ${font}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.lineWidth = 3; ctx.strokeStyle = '#080c12'; ctx.strokeText(d.name, x, y + 29);
      ctx.fillStyle = '#fff'; ctx.fillText(d.name, x, y + 29);
    }
  }
  for (const it of view.items) if (!('p' in it) && it.t !== 'zone') drawItem(ctx, it, w, h, art);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.roundRect(PX, HEAD_H, PW, PH, 18); ctx.stroke();

  const note = (step > 0 ? art.board.frames?.[step - 1]?.note : '') || (step === 0 ? art.board.note : '') || '';
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#e5e9ef';
  ctx.font = `500 32px ${font}`;
  wrap(ctx, note, BOARD_VIDEO_W - 160, 2).forEach((line, i) => ctx.fillText(line, BOARD_VIDEO_W / 2, HEAD_H + PH + 58 + i * 42));
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = `800 26px ${font}`;
  ctx.fillText('itsfootball.club', BOARD_VIDEO_W / 2, BOARD_VIDEO_H - 36);
}

export async function makeBoardVideo(art: BoardVideoArt, onProgress: (done: number) => void, signal: AbortSignal): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = BOARD_VIDEO_W;
  canvas.height = BOARD_VIDEO_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  return encodeCanvas(canvas, boardVideoLength(art.board), t => drawBoardFrame(ctx, art, t), BITRATE, onProgress, signal);
}
