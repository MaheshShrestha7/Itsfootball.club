'use client';

// The coach's tactics board: draw runs, passes and dribbles over the line-up, drop a ball, cones and
// opposition players, one board per situation. TacticsBoard is the editor on the lineup workbench;
// TacticsBoardView is the read-only board players get in the club app. A board can play a move in steps,
// and DrillBoard / DrillView draw the diagram on a training session plan with the same tools.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { AlertTriangle, BookMarked, Check, Download, Eraser, Eye, Film, Move, Pause, Pencil, Play, Plus, Redo2, Trash2, Type, Undo2, X } from 'lucide-react';
import type { MatchFormat, PitchPosition } from '@/lib/supabase/types';
import { FORMAT_PRESETS, formatPitchName } from './TacticalPitch';
import {
  ARROW_COLOR, BOARD_COLORS, MAX_BOARDS, MAX_DRILL_ITEMS, MAX_FRAMES, MAX_ITEMS, MAX_NOTE, MAX_PLAYS, MAX_STEP_NOTE,
  arrowPoints, dropItems, fromPlay, hitItem, lineShape, moveLength, opponentsInShape, placedAt, placedAtTime, simplify, stepArrows, stepAtTime, toPlay, withPieces,
  type BoardItem, type Frame, type LineKind, type Pt, type StepArrow, type TacticsBoard as Board,
} from '@/lib/tactics-board';
import type { TacticsSaveState } from '@/lib/use-match-tactics';

const BoardVideoDialog = dynamic(() => import('./BoardVideoDialog'), { ssr: false });

type Tool = 'move' | LineKind | 'zone' | 'ball' | 'cone' | 'opp' | 'mate' | 'erase';
interface Disc { id: string; n: number; gk: boolean; cap: boolean; name: string; at: Pt }

const HINT: Record<Tool, string> = {
  move: 'Drag a player or a piece', run: 'Drag to draw a run', pass: 'Drag to draw a pass', dribble: 'Drag to draw a dribble',
  pen: 'Draw anything', zone: 'Drag out an area', ball: 'Tap to place the ball', cone: 'Tap to place a cone',
  opp: 'Tap to place an opponent', mate: 'Tap to place one of your players', erase: 'Tap anything you drew to remove it',
};
const isPiece = (it: BoardItem) => it.t === 'ball' || it.t === 'cone' || it.t === 'opp' || it.t === 'mate';

/** The line-up's players as board discs: where this board has moved them, else where the line-up has them */
function discsFor(positions: PitchPosition[], board: Board | undefined): Disc[] {
  return positions.filter(p => p.member_id).map(p => ({
    id: p.id,
    n: p.number,
    gk: p.position === 'GK',
    cap: !!p.is_captain,
    name: formatPitchName(p.name, 'firstLastInitial'),
    // The line-up is stored lying down (x runs up the pitch); the board stands it up
    at: board?.players[p.id] || [p.y, 100 - p.x],
  }));
}

// ---- Drawing (plain SVG, so the screen, the players' view and the downloaded image share it) ----

const ICON = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const ToolIcon = ({ tool }: { tool: Tool }) => {
  if (tool === 'move') return <Move size={22} aria-hidden="true" />;
  if (tool === 'pen') return <Pencil size={22} aria-hidden="true" />;
  if (tool === 'erase') return <Eraser size={22} aria-hidden="true" />;
  return (
    <svg viewBox="0 0 24 24" width={22} height={22} aria-hidden="true" {...ICON}>
      {tool === 'run' && <><path d="M4 20 19 5" /><path d="M10 5h9v9" /></>}
      {tool === 'pass' && <><path d="M4 20 19 5" strokeDasharray="3.5 3.5" /><path d="M10 5h9v9" /></>}
      {tool === 'dribble' && <><path d="M3 20c2-4 4 1 6-3s4 1 6-3 2-3 4-7" /><path d="M12 5h8v8" /></>}
      {tool === 'zone' && <rect x="3" y="5" width="18" height="14" rx="3" strokeDasharray="4 3" />}
      {tool === 'ball' && <><circle cx="12" cy="12" r="9" /><path d="m12 7.5 4 3-1.5 4.5h-5L8 10.5ZM12 3v4.5M3.5 9.5 8 10.5M20.5 9.5 16 10.5M6.5 19l3-4M17.5 19l-3-4" /></>}
      {tool === 'cone' && <path d="M12 3 5.5 19h13ZM3 21h18M8.5 12h7" />}
      {tool === 'opp' && <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" /></>}
      {tool === 'mate' && <><circle cx="12" cy="12" r="8.5" fill="currentColor" fillOpacity={0.35} /><path d="M10 9h3v7" /></>}
    </svg>
  );
};

function ItemShape({ item, i, w, h, mc = '#2563EB' }: { item: BoardItem; i: number; w: number; h: number; mc?: string }) {
  const X = (v: number) => v * w / 100, Y = (v: number) => v * h / 100;
  if (item.t === 'zone') {
    return <rect data-i={i} x={X(item.x)} y={Y(item.y)} width={X(item.w)} height={Y(item.h)} rx={10}
      fill={item.c} fillOpacity={0.2} stroke={item.c} strokeOpacity={0.9} strokeWidth={2} strokeDasharray="7 6" />;
  }
  if ('p' in item) {
    const { d, head } = lineShape(item.t, item.p.map((q): Pt => [X(q[0]), Y(q[1])]));
    const dash = item.t === 'pass' ? '9 7' : undefined;
    const stroke = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round', strokeDasharray: dash } as const;
    return (
      <g data-i={i}>
        {/* A wide invisible stroke, so a finger can pick the line up */}
        <path d={d} fill="none" stroke="transparent" strokeWidth={22} />
        {/* A dark edge keeps a white line readable on the light stripes */}
        <path d={d} {...stroke} stroke="#04110a" strokeOpacity={0.55} strokeWidth={6.5} />
        {head && <polygon points={head} fill="#04110a" fillOpacity={0.55} stroke="#04110a" strokeOpacity={0.55} strokeWidth={4} strokeLinejoin="round" />}
        <path d={d} {...stroke} stroke={item.c} strokeWidth={3.2} />
        {head && <polygon points={head} fill={item.c} stroke={item.c} strokeWidth={1.5} strokeLinejoin="round" />}
      </g>
    );
  }
  const at = `translate(${X(item.x).toFixed(1)} ${Y(item.y).toFixed(1)})`;
  if (item.t === 'ball') {
    return (
      <g data-i={i} transform={at}>
        <circle r={9} cy={2} fill="#000" opacity={0.35} />
        <circle r={8.5} fill="#fff" stroke="#0b0f14" strokeWidth={1.5} />
        <path d="M0-3.8 3.6-1.2 2.2 3.1h-4.4L-3.6-1.2Z" fill="#0b0f14" />
        <path d="M0-8.5V-3.8M8-2.6 3.6-1.2M5 6.9 2.2 3.1M-5 6.9-2.2 3.1M-8-2.6-3.6-1.2" stroke="#0b0f14" strokeWidth={1.2} fill="none" />
      </g>
    );
  }
  if (item.t === 'cone') {
    return (
      <g data-i={i} transform={at}>
        <ellipse cy={8} rx={11} ry={3.5} fill="#000" opacity={0.35} />
        <path d="M0-11 8 7.5H-8Z" fill="#F97316" stroke="#7C2D12" strokeWidth={1.2} strokeLinejoin="round" />
        <path d="M-3.3-3.5h6.6l1.8 4.2H-5.1Z" fill="#fff" opacity={0.92} />
        <rect x={-10.5} y={6.5} width={21} height={3.2} rx={1.6} fill="#EA580C" stroke="#7C2D12" strokeWidth={1} />
      </g>
    );
  }
  const mate = item.t === 'mate';
  return (
    <g data-i={i} transform={at}>
      <ellipse cy={13} rx={13} ry={4.5} fill="#000" opacity={0.3} />
      <circle r={14} fill={mate ? mc : '#F4F6F8'} stroke={mate ? '#FFFFFF' : '#14202A'} strokeWidth={2.4} />
      <path d="M-11.5-5.5A12 12 0 0 1 11.5-5.5" fill="none" stroke="#fff" strokeOpacity={mate ? 0.28 : 0.7} strokeWidth={3} strokeLinecap="round" />
      <text y={5} textAnchor="middle" fill={mate ? '#fff' : '#14202A'} fontFamily="var(--font-heading), sans-serif" fontWeight={800} fontSize={14}>{item.n}</text>
    </g>
  );
}

/** One layer of a board's drawings: lines and zones (under the players) or the pieces (on top of them) */
function Items({ items, pieces, w, h, mc }: { items: BoardItem[]; pieces: boolean; w: number; h: number; mc?: string }) {
  return (
    <>
      {/* Zones first, so a line drawn through one stays on top of its shading */}
      {items.map((it, i) => (!pieces && it.t === 'zone' ? <ItemShape key={i} item={it} i={i} w={w} h={h} mc={mc} /> : null))}
      {items.map((it, i) => (isPiece(it) === pieces && it.t !== 'zone' ? <ItemShape key={i} item={it} i={i} w={w} h={h} mc={mc} /> : null))}
    </>
  );
}

const TURF = { fill: 'none', stroke: '#fff', strokeOpacity: 0.86, strokeWidth: 1.6, vectorEffect: 'non-scaling-stroke' } as const;
/** A real pitch, 68 by 105 metres, with mown stripes; `plain` is a training grid with a coned-off area */
export function Turf({ plain }: { plain?: boolean }) {
  return (
    <svg className="tb-turf" viewBox="0 0 68 105" preserveAspectRatio="none" aria-hidden="true">
      {Array.from({ length: 14 }, (_, i) => <rect key={i} y={i * 7.5} width={68} height={7.6} fill={i % 2 ? '#2f7d3f' : '#2a7239'} />)}
      {plain ? (
        <rect x={3} y={4} width={62} height={97} {...TURF} strokeOpacity={0.7} strokeDasharray="8 7" />
      ) : (
        <g {...TURF}>
          <rect x={0.7} y={0.7} width={66.6} height={103.6} />
          <path d="M0 52.5H68" />
          <ellipse cx={34} cy={52.5} rx={9.15} ry={9.15} />
          {[0, 1].map(end => (
            <g key={end} transform={end ? 'translate(0 105) scale(1 -1)' : undefined}>
              <path d="M13.85 0.7V16.5H54.15V0.7M24.85 0.7V5.5H43.15V0.7M26.69 16.5A9.15 9.15 0 0 0 41.31 16.5M0.7 2A1.3 1.3 0 0 0 2 0.7M66 0.7A1.3 1.3 0 0 0 67.3 2" />
              <path d="M29.6 0.7V-1.3H38.4V0.7" strokeOpacity={1} />
            </g>
          ))}
        </g>
      )}
      {!plain && [11, 52.5, 94].map(y => <ellipse key={y} cx={34} cy={y} rx={0.45} ry={0.45} fill="#fff" fillOpacity={0.9} />)}
    </svg>
  );
}

function StepArrows({ arrows, fade, w, h }: { arrows: StepArrow[]; fade: number; w: number; h: number }) {
  return (
    <g opacity={fade}>
      {arrows.map((a, i) => {
        const { d, head } = lineShape(a.kind, arrowPoints(a).map((q): Pt => [q[0] * w / 100, q[1] * h / 100]));
        const c = a.opp ? ARROW_COLOR.opp : ARROW_COLOR[a.kind];
        const line = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round', strokeDasharray: a.kind === 'pass' ? '9 7' : undefined } as const;
        return (
          <g key={i}>
            <path d={d} {...line} stroke="#04110a" strokeOpacity={0.45} strokeWidth={6.5} />
            <path d={d} {...line} stroke={c} strokeWidth={3.2} />
            {head && <polygon points={head} fill={c} stroke={c} strokeWidth={1.5} strokeLinejoin="round" />}
          </g>
        );
      })}
    </g>
  );
}

/** What a step shows beside the players: the arrows into it, and faint discs where the movers came from.
 *  While the move plays, the arrows of the step coming up show, fading as the players run them. */
function stepLook(board: Board, positions: PitchPosition[], step: number, at: number | null): { arrows: StepArrow[]; fade: number; ghosts: Disc[] } {
  if (!board.frames?.length) return { arrows: [], fade: 1, ghosts: [] };
  const discs = discsFor(positions, board);
  const base = Object.fromEntries(discs.map(d => [d.id, d.at]));
  if (at !== null) {
    const k = Math.floor(at), f = at - k;
    return { arrows: stepArrows(board, base, k + 1), fade: f > 0 ? 1 - 0.75 * f : 1, ghosts: [] };
  }
  if (step < 1) return { arrows: [], fade: 1, ghosts: [] };
  const was = placedAt(board, base, step - 1).players, now = placedAt(board, base, step).players;
  const ghosts = discs.filter(d => was[d.id] && now[d.id] && Math.hypot(was[d.id][0] - now[d.id][0], was[d.id][1] - now[d.id][1]) >= 3).map(d => ({ ...d, at: was[d.id] }));
  return { arrows: stepArrows(board, base, step), fade: 1, ghosts };
}

function usePitchSize(ref: React.RefObject<HTMLDivElement | null>): [number, number] {
  const [size, setSize] = useState<[number, number]>([0, 0]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize([el.clientWidth, el.clientHeight]);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

/** The pitch with a board on it. `children` sit above everything (the editor's drawing surface and hint). */
function BoardPitch({ pitchRef, board, discs, names, draft, primaryColor, plain, look, children, ...handlers }: {
  pitchRef: React.RefObject<HTMLDivElement | null>;
  board: Board;
  discs: Disc[];
  names: boolean;
  draft?: BoardItem | null;
  primaryColor: string;
  /** A training grid: plain grass, no pitch lines (drill diagrams) */
  plain?: boolean;
  /** The step's own arrows and where its movers came from */
  look?: { arrows: StepArrow[]; fade: number; ghosts: Disc[] };
  children?: React.ReactNode;
} & Pick<React.HTMLAttributes<HTMLDivElement>, 'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel'>) {
  const [w, h] = usePitchSize(pitchRef);
  return (
    <div ref={pitchRef} className={plain ? 'tactical-pitch tb-pitch tb-plain' : 'tactical-pitch tactical-pitch-vertical tb-pitch'} {...handlers}>
      <div className="tactical-pitch-surface">
        <Turf plain={plain} />
        {!plain && <div className="tb-attack">Attack ↑</div>}
      </div>
      {w > 0 && (
        <svg className="tb-svg" aria-hidden="true">
          <Items items={board.items} pieces={false} w={w} h={h} mc={primaryColor} />
          {look && <StepArrows arrows={look.arrows} fade={look.fade} w={w} h={h} />}
          {draft && <ItemShape item={draft} i={-1} w={w} h={h} mc={primaryColor} />}
        </svg>
      )}
      {look?.ghosts.map(d => (
        <div key={`g-${d.id}`} className="pitch-player-node tb-node tb-ghost" style={{ left: `${d.at[0]}%`, top: `${d.at[1]}%` }} aria-hidden="true">
          <div className="tb-disc" style={{ background: primaryColor }}>{d.n > 0 ? d.n : ''}</div>
        </div>
      ))}
      {discs.map(d => (
        <div key={d.id} data-pid={d.id} className="pitch-player-node tb-node" style={{ left: `${d.at[0]}%`, top: `${d.at[1]}%` }} title={d.name}>
          <div className={d.gk ? 'tb-disc is-gk' : 'tb-disc'} style={d.gk ? undefined : { background: primaryColor }}>
            {d.n > 0 ? d.n : ''}
            {d.cap && <span className="tb-cap">C</span>}
          </div>
          {names && <div className="tb-disc-name">{d.name}</div>}
        </div>
      ))}
      {w > 0 && (
        <svg className="tb-svg tb-svg-top" aria-hidden="true">
          <Items items={board.items} pieces w={w} h={h} mc={primaryColor} />
        </svg>
      )}
      {children}
    </div>
  );
}

const LINE_KEY = (
  <dl className="tb-key" aria-label="What the lines mean">
    <dt><svg viewBox="0 0 44 14" aria-hidden="true"><path d="M2 7h34" stroke="currentColor" strokeWidth={2.5} fill="none" strokeLinecap="round" /><path d="M42 7 33 2.5v9Z" fill="currentColor" /></svg></dt><dd>Player run</dd>
    <dt><svg viewBox="0 0 44 14" aria-hidden="true"><path d="M2 7h32" stroke="currentColor" strokeWidth={2.5} fill="none" strokeDasharray="5 4" strokeLinecap="round" /><path d="M42 7 33 2.5v9Z" fill="currentColor" /></svg></dt><dd>Pass or cross</dd>
    <dt><svg viewBox="0 0 44 14" aria-hidden="true"><path d="M2 7c2-5 4-5 6 0s4 5 6 0 4-5 6 0 4 5 6 0 4-5 6 0" stroke="currentColor" strokeWidth={2.5} fill="none" strokeLinecap="round" /><path d="M42 7 33 2.5v9Z" fill="currentColor" /></svg></dt><dd>Dribble with the ball</dd>
  </dl>
);

/** The boards as tabs. With `onRename` / `onDelete` (the editor) the open tab carries its own rename and delete buttons. */
function BoardTabs({ boards, activeId, onPick, onRename, onDelete, children }: {
  boards: Board[];
  activeId: string;
  onPick: (id: string) => void;
  onRename?: (name: string) => void;
  onDelete?: () => void;
  children?: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  useEffect(() => {
    // Sideways only: scrollIntoView would also drag the page down to the tabs
    const strip = ref.current, tab = strip?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (strip && tab) strip.scrollLeft = tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2;
  }, [activeId]);
  const saveName = () => {
    const name = (renaming || '').trim();
    if (name) onRename?.(name);
    setRenaming(null);
  };
  return (
    <div ref={ref} className="tb-tabs" role="tablist" aria-label="Boards">
      {boards.map(b => {
        const open = b.id === activeId;
        if (open && renaming !== null) {
          return (
            <form key={b.id} className="tb-new" onSubmit={e => { e.preventDefault(); saveName(); }}>
              <input autoFocus className="form-input" aria-label={`New name for the ${b.name} board`} maxLength={30} value={renaming}
                onFocus={e => e.target.select()} onChange={e => setRenaming(e.target.value)}
                onKeyDown={e => { if (e.key === 'Escape') setRenaming(null); }} />
              <button type="submit" className="btn btn-primary btn-sm" disabled={!renaming.trim()}>Save</button>
              <button type="button" className="admin-icon-btn" onClick={() => setRenaming(null)} aria-label="Cancel"><X size={16} aria-hidden="true" /></button>
            </form>
          );
        }
        return (
          <React.Fragment key={b.id}>
            <button type="button" role="tab" className="tb-tab" aria-selected={open} onClick={() => { setRenaming(null); onPick(b.id); }}>
              {b.name}
              {b.items.length > 0 && <span className="tb-count">{b.items.length}</span>}
            </button>
            {open && onRename && (
              <span className="tb-tab-acts">
                <button type="button" className="admin-icon-btn" onClick={() => setRenaming(b.name)} aria-label={`Rename the ${b.name} board`} title="Rename this board"><Pencil size={15} aria-hidden="true" /></button>
                {/* The last board stays: there is always one to draw on */}
                {onDelete && boards.length > 1 && (
                  <button type="button" className="admin-icon-btn is-danger" onClick={onDelete} aria-label={`Delete the ${b.name} board`} title="Delete this board"><Trash2 size={15} aria-hidden="true" /></button>
                )}
              </span>
            )}
          </React.Fragment>
        );
      })}
      {children}
    </div>
  );
}

// ---- Steps: a move played out one step at a time ----

/** The board as it stands at `at` (a step, or a moment between two while it plays), with its players' discs */
function boardAt(board: Board, positions: PitchPosition[], at: number): { view: Board; discs: Disc[] } {
  if (!board.frames?.length || at <= 0) return { view: board, discs: discsFor(positions, board) };
  const base = Object.fromEntries(discsFor(positions, board).map(d => [d.id, d.at]));
  const view = withPieces(board, placedAtTime(board, base, at));
  return { view, discs: discsFor(positions, view) };
}

/** Plays the move once from step 1: `at` runs through the steps while it plays, null when it isn't */
function useStepPlay(steps: number, onEnd: (step: number) => void) {
  const [at, setAt] = useState<number | null>(null);
  const raf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const stop = () => { cancelAnimationFrame(raf.current); setAt(null); };
  const play = () => {
    cancelAnimationFrame(raf.current);
    if (steps < 2) return;
    // Reduce motion: straight to the last step, no gliding
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return onEnd(steps - 1);
    const start = performance.now(), length = moveLength(steps);
    const tick = (now: number) => {
      const t = (now - start) / 1000;
      if (t >= length) { setAt(null); onEnd(steps - 1); return; }
      setAt(stepAtTime(steps, t));
      raf.current = requestAnimationFrame(tick);
    };
    setAt(0);
    raf.current = requestAnimationFrame(tick);
  };
  return { at, play, stop };
}

const stepNote = (board: Board, step: number) => (step > 0 ? board.frames?.[step - 1]?.note || '' : '');

function StepBar({ steps, step, playing, onPick, onPlay, onStop, onAdd, onDelete }: {
  steps: number;
  step: number;
  playing: boolean;
  onPick: (step: number) => void;
  onPlay: () => void;
  onStop: () => void;
  onAdd?: () => void;
  onDelete?: () => void;
}) {
  return (
    <div className="tb-steps" role="group" aria-label="Steps of the move">
      {Array.from({ length: steps }, (_, i) => (
        <button key={i} type="button" data-view-ok className="tb-step" aria-pressed={step === i} disabled={playing} onClick={() => onPick(i)}>Step {i + 1}</button>
      ))}
      {onAdd && steps <= MAX_FRAMES && (
        <button type="button" className="tb-step tb-step-add" disabled={playing} onClick={onAdd} aria-label="Add a step" title="Add a step"><Plus size={16} aria-hidden="true" /></button>
      )}
      {onDelete && step > 0 && !playing && (
        <button type="button" className="admin-icon-btn is-danger" onClick={onDelete} aria-label={`Delete step ${step + 1}`} title="Delete this step"><Trash2 size={16} aria-hidden="true" /></button>
      )}
      {steps > 1 && (
        <button type="button" data-view-ok className="btn btn-primary btn-sm tb-play" onClick={playing ? onStop : onPlay}>
          {playing ? <><Pause size={15} aria-hidden="true" /> Stop</> : <><Play size={15} aria-hidden="true" /> Play</>}
        </button>
      )}
    </div>
  );
}

/** Read-only boards, as a player sees them: the tabs, the pitch, the steps of the move and the coach's note */
export function TacticsBoardView({ boards, positions, primaryColor }: { boards: Board[]; positions: PitchPosition[]; primaryColor: string }) {
  const [pick, setPick] = useState('');
  const [step, setStep] = useState(0);
  const pitchRef = useRef<HTMLDivElement>(null);
  const [names, setNames] = useState(true);
  const board = boards.find(b => b.id === pick) || boards[0];
  const steps = (board?.frames?.length || 0) + 1;
  const player = useStepPlay(steps, setStep);
  const placed = useMemo(() => (board ? boardAt(board, positions, player.at ?? step) : null), [positions, board, player.at, step]);
  if (!board || !placed) return <p className="tb-empty">The coach hasn&rsquo;t shared a board for this game yet.</p>;
  const { view, discs } = placed;
  const note = stepNote(board, step);
  return (
    <div className="tb-root">
      <BoardTabs boards={boards} activeId={board.id} onPick={id => { player.stop(); setStep(0); setPick(id); }}>
        <button type="button" className="tb-tab tb-tab-end" aria-pressed={names} onClick={() => setNames(v => !v)}>
          <Type size={15} aria-hidden="true" /> Names
        </button>
      </BoardTabs>
      <BoardPitch pitchRef={pitchRef} board={view} discs={discs} names={names} primaryColor={primaryColor} look={stepLook(board, positions, step, player.at)} />
      {steps > 1 && <StepBar steps={steps} step={step} playing={player.at !== null} onPick={setStep} onPlay={player.play} onStop={player.stop} />}
      {note && player.at === null && <p className="tb-step-note">{note}</p>}
      <p className="tb-player-note"><small>From the coach · {board.name}</small>{board.note || 'No note for this board.'}</p>
      {LINE_KEY}
    </div>
  );
}

// ---- The downloaded image: the same drawing on a pitch drawn in SVG ----

const IMG = { w: 450, pad: 15, top: 62 };
const PW = IMG.w - IMG.pad * 2, PH = Math.round(PW * 105 / 68);
function wrapNote(note: string): string[] {
  const lines: string[] = [];
  for (const word of note.replace(/\s+/g, ' ').trim().split(' ')) {
    const last = lines[lines.length - 1];
    if (last !== undefined && (last + ' ' + word).length <= 62) lines[lines.length - 1] = last + ' ' + word;
    else if (word) lines.push(word);
  }
  return lines.slice(0, 6);
}
function BoardImage({ board, discs, names, title, primaryColor }: { board: Board; discs: Disc[]; names: boolean; title: string; primaryColor: string }) {
  const note = wrapNote(board.note);
  const noteH = note.length ? note.length * 18 + 14 : 0;
  const markY = IMG.top + PH + IMG.pad + noteH + 26;
  const height = markY + 24;
  const line = { fill: 'none', stroke: '#fff', strokeOpacity: 0.35, strokeWidth: 2 } as const;
  const font = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={IMG.w} height={height} viewBox={`0 0 ${IMG.w} ${height}`}>
      <rect width={IMG.w} height={height} fill="#0b0f14" />
      <text x={IMG.pad} y={28} fill="#fff" fontFamily={font} fontWeight={800} fontSize={20}>{board.name}</text>
      <text x={IMG.pad} y={47} fill="#9aa4b2" fontFamily={font} fontWeight={600} fontSize={12}>{title}</text>
      <g transform={`translate(${IMG.pad} ${IMG.top})`}>
        <clipPath id="tb-clip"><rect width={PW} height={PH} rx={12} /></clipPath>
        <g clipPath="url(#tb-clip)">
          <svg width={PW} height={PH} viewBox="0 0 68 105" preserveAspectRatio="none">
            {Array.from({ length: 14 }, (_, i) => <rect key={i} y={i * 7.5} width={68} height={7.6} fill={i % 2 ? '#2f7d3f' : '#2a7239'} />)}
            <g {...line} strokeOpacity={0.86} strokeWidth={0.3}>
              <path d="M0 52.5H68" />
              <circle cx={34} cy={52.5} r={9.15} />
              {[0, 1].map(end => (
                <path key={end} transform={end ? 'translate(0 105) scale(1 -1)' : undefined}
                  d="M13.85 0V16.5H54.15V0M24.85 0V5.5H43.15V0M26.69 16.5A9.15 9.15 0 0 0 41.31 16.5" />
              ))}
            </g>
            {[11, 52.5, 94].map(y => <circle key={y} cx={34} cy={y} r={0.45} fill="#fff" />)}
          </svg>
        </g>
        <rect width={PW} height={PH} rx={12} fill="none" stroke="#fff" strokeOpacity={0.86} strokeWidth={2.5} />
        <Items items={board.items} pieces={false} w={PW} h={PH} mc={primaryColor} />
        {discs.map(d => (
          <g key={d.id} transform={`translate(${d.at[0] * PW / 100} ${d.at[1] * PH / 100})`}>
            <circle r={16} cy={2} fill="#000" opacity={0.35} />
            <circle r={15} fill={d.gk ? '#F59E0B' : primaryColor} stroke="#fff" strokeWidth={2.5} />
            <text y={5} textAnchor="middle" fill={d.gk ? '#1a1205' : '#fff'} fontFamily={font} fontWeight={800} fontSize={14}>{d.n > 0 ? d.n : ''}</text>
            {names && (
              <text y={29} textAnchor="middle" fill="#fff" stroke="#080c12" strokeWidth={3} paintOrder="stroke" fontFamily={font} fontWeight={700} fontSize={10}>{d.name}</text>
            )}
          </g>
        ))}
        <Items items={board.items} pieces w={PW} h={PH} mc={primaryColor} />
      </g>
      {note.map((l, i) => (
        <text key={i} x={IMG.pad} y={IMG.top + PH + IMG.pad + 16 + i * 18} fill="#e5e9ef" fontFamily={font} fontSize={13}>{l}</text>
      ))}
      {/* The itsfootball.club mark (the goal and ball from the logo) and name, under a thin rule */}
      <path d={`M${IMG.pad} ${markY - 20}H${IMG.w - IMG.pad}`} stroke="#fff" strokeOpacity={0.12} />
      <g transform={`translate(${IMG.w / 2 - 82} ${markY - 21}) scale(0.085)`}>
        <path d="M64 330V198H448V330" fill="none" stroke="#F8FAFC" strokeWidth={24} />
        <circle cx={99} cy={234} r={21} fill="#10B981" />
        <path d="M128 238 176 260M120 256 152 270" stroke="#10B981" strokeWidth={7} strokeLinecap="round" />
      </g>
      <text x={IMG.w / 2 - 34} y={markY + 6} fill="#fff" fontFamily={font} fontWeight={800} fontSize={14}>itsfootball.club</text>
    </svg>
  );
}

async function downloadBoardImage(props: React.ComponentProps<typeof BoardImage>): Promise<void> {
  // Only loaded when a coach downloads an image
  const [{ renderToStaticMarkup }, { composeGraphic, createGraphicTheme, drawImageContain }] = await Promise.all([
    import('react-dom/server'),
    import('@/lib/graphics'),
  ]);
  const svg = renderToStaticMarkup(<BoardImage {...props} />).replace(/var\(--font-heading\), /g, '');
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();

  const theme = createGraphicTheme({ mode: 'dark', primary: props.primaryColor || '#10B981' });
  const blob = await composeGraphic({
    format: { w: 1200, h: 1500 },
    theme,
    config: {
      header: { showLogo: false, showMainSponsor: false, showDivider: true, surface: 'transparent' },
      footer: { showSponsors: false, showQr: false, surface: 'solid-bar', showTopAccent: true },
    },
    header: {
      clubName: props.title || 'Tactics Board',
      title: props.board.name,
      tag: 'TACTICS BOARD',
    },
    footer: {},
    backdrop: (ctx, W, H) => {
      ctx.fillStyle = '#070B12';
      ctx.fillRect(0, 0, W, H);
    },
    renderContent: (ctx, rect) => {
      drawImageContain(ctx, img, rect.x + rect.w / 2, rect.y + rect.h / 2, rect.w, rect.h);
    },
  });

  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${props.board.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-board.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---- Drawing and moving: shared by the match board and the drill diagram ----

/** A copy of the board with step `k` (0 is the second step) changed by `fn` */
function withStep(board: Board, k: number, fn: (f: Frame) => Frame): Board {
  const frames = [...(board.frames || [])];
  frames[k] = fn(frames[k] || { players: {}, pieces: {} });
  return { ...board, frames };
}

/**
 * The finger on the pitch: drawing with every tool but Move, and dragging players and pieces with Move.
 * On a later step (step > 0) only players and pieces move, and the step keeps where they went.
 * A drag shows as it happens and becomes one change (one Undo) when the finger lifts.
 */
function useBoardDraw({ board, positions, step, tool, color, pitchRef, maxItems, onCommit, onFull, onErasePlayer }: {
  board: Board;
  positions: PitchPosition[];
  step: number;
  tool: Tool;
  color: string;
  pitchRef: React.RefObject<HTMLDivElement | null>;
  maxItems: number;
  onCommit: (b: Board) => void;
  onFull: () => void;
  /** Erase may take a player off too, where the board allows it (a play on the Playbook page) */
  onErasePlayer?: (id: string) => void;
}) {
  const [live, setLive] = useState<Board | null>(null);
  const [draft, setDraft] = useState<BoardItem | null>(null);
  const stroke = useRef<{ raw: Pt[]; origin: Pt } | null>(null);
  const drag = useRef<{ start: Pt; pid?: string; i?: number; from: Pt | Pt[] } | null>(null);
  const { view, discs } = boardAt(live || board, positions, step);

  const pct = (e: React.PointerEvent): Pt => {
    const r = pitchRef.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width * 100, (e.clientY - r.top) / r.height * 100];
  };
  const addItem = (item: BoardItem) => {
    if (board.items.length >= maxItems) return onFull();
    onCommit({ ...board, items: [...board.items, item] });
  };

  const onDrawDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const at = pct(e);
    if (tool === 'erase') {
      const r = pitchRef.current!.getBoundingClientRect();
      const i = hitItem(board.items, at, r.width, r.height);
      if (i >= 0) return onCommit(dropItems(board, (_, k) => k === i));
      const hit = onErasePlayer && discs.find(d => Math.hypot((d.at[0] - at[0]) * r.width / 100, (d.at[1] - at[1]) * r.height / 100) < 20);
      if (hit) onErasePlayer!(hit.id);
      return;
    }
    if (tool === 'ball' || tool === 'cone') return addItem({ t: tool, x: at[0], y: at[1] });
    if (tool === 'opp' || tool === 'mate') return addItem({ t: tool, x: at[0], y: at[1], n: board.items.filter(i => i.t === tool).length + 1 });
    if (tool === 'move') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    stroke.current = { raw: [at], origin: at };
    setDraft(tool === 'zone' ? { t: 'zone', c: color, x: at[0], y: at[1], w: 0, h: 0 } : { t: tool, c: color, p: [at] });
  };
  const onDrawMove = (e: React.PointerEvent) => {
    const s = stroke.current;
    if (!s || !draft) return;
    const at = pct(e);
    if (draft.t === 'zone') {
      setDraft({ ...draft, x: Math.min(at[0], s.origin[0]), y: Math.min(at[1], s.origin[1]), w: Math.abs(at[0] - s.origin[0]), h: Math.abs(at[1] - s.origin[1]) });
    } else if ('p' in draft) {
      s.raw.push(at);
      // A run reads best as a clean curve; the pen keeps more of the hand
      setDraft({ ...draft, p: s.raw.length > 2 ? simplify(s.raw, draft.t === 'pen' ? 0.5 : 1.6) : [...s.raw] });
    }
  };
  const onDrawEnd = () => {
    const d = draft;
    stroke.current = null;
    setDraft(null);
    if (!d || !pitchRef.current) return;
    const { clientWidth: w, clientHeight: h } = pitchRef.current;
    // A tap or a tiny flick isn't a drawing
    const big = d.t === 'zone'
      ? d.w * w / 100 > 16 && d.h * h / 100 > 16
      : 'p' in d && d.p.length > 1 && Math.hypot((d.p[d.p.length - 1][0] - d.p[0][0]) * w / 100, (d.p[d.p.length - 1][1] - d.p[0][1]) * h / 100) > 18;
    if (big) addItem(d);
  };

  const onMoveDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (tool !== 'move') return;
    const el = e.target as Element;
    const node = el.closest<HTMLElement>('[data-pid]');
    const piece = el.closest<SVGElement>('[data-i]');
    if (node) {
      const d = discs.find(x => x.id === node.dataset.pid);
      if (d) drag.current = { start: pct(e), pid: d.id, from: d.at };
    } else if (piece) {
      const i = Number(piece.dataset.i), it = view.items[i];
      // On a later step only players and pieces move: the lines and zones belong to step 1
      if (it && (step === 0 || isPiece(it))) drag.current = { start: pct(e), i, from: 'p' in it ? it.p : [it.x, it.y] };
    }
    if (drag.current) e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMoveMove = (e: React.PointerEvent) => {
    const g = drag.current;
    if (!g) return;
    const at = pct(e), dx = at[0] - g.start[0], dy = at[1] - g.start[1];
    const clamp = (v: number) => Math.max(2, Math.min(98, v));
    if (step > 0) {
      const p = g.from as Pt;
      const to: Pt = g.pid ? [clamp(p[0] + dx), clamp(p[1] + dy)] : [p[0] + dx, p[1] + dy];
      setLive(withStep(board, step - 1, f => (g.pid
        ? { ...f, players: { ...f.players, [g.pid]: to } }
        : { ...f, pieces: { ...f.pieces, [String(g.i)]: to } })));
      return;
    }
    if (g.pid) return setLive({ ...board, players: { ...board.players, [g.pid]: [clamp((g.from as Pt)[0] + dx), clamp((g.from as Pt)[1] + dy)] } });
    setLive({
      ...board,
      items: board.items.map((it, k) => {
        if (k !== g.i) return it;
        if ('p' in it) return { ...it, p: (g.from as Pt[]).map((q): Pt => [q[0] + dx, q[1] + dy]) };
        return { ...it, x: (g.from as Pt)[0] + dx, y: (g.from as Pt)[1] + dy };
      }),
    });
  };
  const onMoveEnd = () => {
    if (drag.current && live) onCommit(live);
    drag.current = null;
    setLive(null);
  };

  return {
    view, discs, draft,
    draw: { onPointerDown: onDrawDown, onPointerMove: onDrawMove, onPointerUp: onDrawEnd, onPointerCancel: onDrawEnd },
    move: { onPointerDown: onMoveDown, onPointerMove: onMoveMove, onPointerUp: onMoveEnd, onPointerCancel: onMoveEnd },
  };
}

function ToolBar({ groups, tool, setTool, color, setColor, locked, children }: {
  groups: { tool: Tool; label: string }[][];
  tool: Tool;
  setTool: (t: Tool) => void;
  color: string;
  setColor: (c: string) => void;
  /** A later step of a move: only Move works there */
  locked?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className="tb-tools" role="toolbar" aria-label="Drawing tools">
      {groups.map((group, g) => (
        <React.Fragment key={g}>
          {g > 0 && <span className="tb-sep" />}
          <div className="tb-group">
            {group.map(t => (
              <button key={t.tool} type="button" className="tb-tool" aria-pressed={tool === t.tool} disabled={locked && t.tool !== 'move'} onClick={() => setTool(t.tool)}>
                <ToolIcon tool={t.tool} />{t.label}
              </button>
            ))}
          </div>
        </React.Fragment>
      ))}
      <span className="tb-sep" />
      <div className="tb-swatches" role="group" aria-label="Line colour">
        {BOARD_COLORS.map((c, i) => (
          <button key={c} type="button" className="tb-swatch" style={{ background: c }} aria-pressed={color === c} disabled={locked}
            aria-label={['White', 'Yellow', 'Blue', 'Pink'][i]}
            onClick={() => { setColor(c); if (!['run', 'pass', 'dribble', 'pen', 'zone'].includes(tool)) setTool('run'); }} />
        ))}
      </div>
      <span className="tb-sep" />
      <div className="tb-group">
        <button type="button" className="tb-tool" aria-pressed={tool === 'erase'} disabled={locked} onClick={() => setTool('erase')}><ToolIcon tool="erase" />Erase</button>
        {children}
      </div>
    </div>
  );
}

// ---- The editor ----

/** The club's playbook (table club_playbooks): boards kept for any game */
export interface Playbook { plays: Board[]; save: (plays: Board[]) => Promise<boolean> }

interface TacticsBoardProps {
  boards: Board[];
  onChange: (boards: Board[]) => void;
  /** The line-up on the workbench right now, saved or not */
  positions: PitchPosition[];
  primaryColor: string;
  /** For the downloaded image, e.g. "Riverside FC vs Harbour United" */
  title: string;
  saveState: TacticsSaveState;
  onRetrySave: () => void;
  onNotify?: (text: string, type?: 'success' | 'info' | 'error') => void;
  /** The game's format, for the opponent shapes */
  format: MatchFormat;
  /** Hidden until the database has the playbook table */
  playbook?: Playbook | null;
  /** One board on its own, as a play on the Playbook page: no tabs, no saving here, nothing shown to players */
  single?: boolean;
  /** Sits at the top of the side panel, e.g. the play's formation and players */
  side?: React.ReactNode;
  /** Erase takes a player off the pitch too (a play on the Playbook page) */
  onRemovePlayer?: (id: string) => void;
  /** For the video's crest and end card */
  clubName?: string;
}

const TOOL_GROUPS: { tool: Tool; label: string }[][] = [
  [{ tool: 'move', label: 'Move' }],
  [{ tool: 'run', label: 'Run' }, { tool: 'pass', label: 'Pass' }, { tool: 'dribble', label: 'Dribble' }, { tool: 'pen', label: 'Pen' }, { tool: 'zone', label: 'Zone' }],
  [{ tool: 'ball', label: 'Ball' }, { tool: 'cone', label: 'Cone' }, { tool: 'opp', label: 'Opponent' }],
];

export default function TacticsBoard({ boards, onChange, positions, primaryColor, title, saveState, onRetrySave, onNotify, format, playbook, single, side, onRemovePlayer, clubName }: TacticsBoardProps) {
  const [pick, setPick] = useState('');
  const [toolPick, setTool] = useState<Tool>('run');
  const [color, setColor] = useState(BOARD_COLORS[0]);
  // Names crowd a set piece on a phone, so they start off there
  const [names, setNames] = useState(() => typeof window === 'undefined' || window.innerWidth >= 700);
  const [preview, setPreview] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [history, setHistory] = useState<{ undo: Board[][]; redo: Board[][] }>({ undo: [], redo: [] });
  const [stepPick, setStep] = useState(0);
  // Opponents placed in a shape stand in their own half, or across the whole pitch as in a game
  const [half, setHalf] = useState(true);
  const [video, setVideo] = useState<React.ComponentProps<typeof BoardVideoDialog>['art'] | null>(null);
  const [bookBusy, setBookBusy] = useState(false);
  const [confirmDrop, setConfirmDrop] = useState<string | null>(null);
  const pitchRef = useRef<HTMLDivElement>(null);

  const board = boards.find(b => b.id === pick) || boards[0];
  const steps = (board.frames?.length || 0) + 1;
  const step = Math.min(stepPick, steps - 1);
  const tool: Tool = step > 0 ? 'move' : toolPick;
  const player = useStepPlay(steps, setStep);
  const playing = player.at !== null;

  const commit = (next: Board[]) => {
    setHistory(h => ({ undo: [...h.undo.slice(-49), boards], redo: [] }));
    onChange(next);
  };
  const commitBoard = (b: Board) => commit(boards.map(x => (x.id === b.id ? b : x)));
  const changeBoard = (fn: (b: Board) => Board) => boards.map(b => (b.id === board.id ? fn(b) : b));
  const undoRedo = (dir: 'undo' | 'redo') => {
    const other = dir === 'undo' ? 'redo' : 'undo';
    const target = history[dir][history[dir].length - 1];
    if (!target) return;
    setHistory(h => ({ ...h, [dir]: h[dir].slice(0, -1), [other]: [...h[other], boards] }));
    onChange(target);
  };
  const pickBoard = (id: string) => { player.stop(); setStep(0); setPick(id); };

  const ed = useBoardDraw({
    board, positions, step, tool, color, pitchRef, maxItems: MAX_ITEMS, onCommit: commitBoard,
    onFull: () => onNotify?.(`A board holds ${MAX_ITEMS} drawings. Erase one to add another.`, 'info'),
    onErasePlayer: onRemovePlayer,
  });
  const shown = playing ? boardAt(board, positions, player.at!) : ed;

  const addBoard = () => {
    const name = (adding || '').trim().slice(0, 30);
    if (!name) return;
    const id = `b-${Date.now().toString(36)}`;
    commit([...boards, { id, name, show: false, note: '', players: {}, items: [] }]);
    pickBoard(id);
    setAdding(null);
  };

  // ---- Steps ----
  const addStep = () => {
    if (steps > MAX_FRAMES) return;
    commitBoard({ ...board, frames: [...(board.frames || []), { players: {}, pieces: {} }] });
    setStep(steps);
  };
  const deleteStep = () => {
    commitBoard({ ...board, frames: (board.frames || []).filter((_, i) => i !== step - 1) });
    setStep(step - 1);
  };

  // ---- Opponent shape ----
  const presets = FORMAT_PRESETS[format] || FORMAT_PRESETS['11v11'];
  const placeOpponents = (key: string | null) => commitBoard(key
    ? opponentsInShape(board, presets[key].coords.map(c => ({ x: half ? 4 + c.x * 0.44 : c.x, y: c.y })))
    : dropItems(board, it => it.t === 'opp'));

  // ---- Playbook ----
  const slotIds = positions.map(p => p.id);
  const saveToPlaybook = async () => {
    if (!playbook) return;
    const same = playbook.plays.find(p => p.name.toLowerCase() === board.name.toLowerCase());
    if (!same && playbook.plays.length >= MAX_PLAYS) return onNotify?.(`The playbook holds ${MAX_PLAYS} plays. Delete one to save another.`, 'info');
    const play = toPlay(board, slotIds, same?.id || `p-${Date.now().toString(36)}`);
    setBookBusy(true);
    const ok = await playbook.save(same ? playbook.plays.map(p => (p.id === same.id ? play : p)) : [...playbook.plays, play]);
    setBookBusy(false);
    onNotify?.(ok ? `${board.name} ${same ? 'updated in' : 'saved to'} the playbook.` : 'The playbook wasn’t saved. Check your connection and try again.', ok ? 'success' : 'error');
  };
  const addFromPlaybook = (play: Board) => {
    if (boards.length >= MAX_BOARDS) return onNotify?.(`A game holds ${MAX_BOARDS} boards. Delete one to add ${play.name}.`, 'info');
    const id = `b-${Date.now().toString(36)}`;
    commit([...boards, fromPlay(play, slotIds, id)]);
    pickBoard(id);
  };
  const dropFromPlaybook = async (play: Board) => {
    if (!playbook) return;
    if (confirmDrop !== play.id) return setConfirmDrop(play.id);
    setConfirmDrop(null);
    setBookBusy(true);
    const ok = await playbook.save(playbook.plays.filter(p => p.id !== play.id));
    setBookBusy(false);
    onNotify?.(ok ? `${play.name} removed from the playbook.` : 'The playbook wasn’t saved. Check your connection and try again.', ok ? 'info' : 'error');
  };

  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      await downloadBoardImage({ board, discs: discsFor(positions, board), names, title, primaryColor });
    } catch {
      onNotify?.('The image could not be made on this device. Take a screenshot of the board instead.', 'error');
    }
    setBusy(false);
  };

  if (preview) {
    const visible = boards.filter(b => b.show);
    return (
      <div className="tb-root tb-preview">
        <div className="tb-preview-bar" role="status">
          <span>This is what your players see in the club app once the line-up is published.</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreview(false)}>Back to editing</button>
        </div>
        <div className="admin-panel tb-panel">
          <TacticsBoardView boards={visible} positions={positions} primaryColor={primaryColor} />
        </div>
      </div>
    );
  }

  const lines = board.items.filter(i => 'p' in i).length;
  const pieces = board.items.length - lines;
  const opps = board.items.filter(i => i.t === 'opp').length;
  const frame = step > 0 ? board.frames?.[step - 1] : undefined;
  const drawing = tool !== 'move' && !playing;
  const hint = step > 0
    ? (frame && (Object.keys(frame.players).length || Object.keys(frame.pieces).length) ? '' : `Step ${step + 1}: drag players and the ball to where they go`)
    : tool === 'erase' && onRemovePlayer ? 'Tap a drawing or a player to remove it'
    : !board.items.length ? HINT[tool] : '';
  return (
    <div className="tb-root lineup-workbench-layout">
      <div className="lineup-workbench-pitch">
        <div className="admin-panel tb-panel">
          <div className="tb-top">
            {!single && <span className={saveState === 'error' ? 'admin-pill is-danger' : 'admin-pill'} role="status">
              {saveState === 'error' ? <><AlertTriangle size={12} aria-hidden="true" /> Not saved</>
                : saveState === 'saving' ? 'Saving…'
                : saveState === 'saved' ? <><Check size={12} aria-hidden="true" /> Saved</>
                : 'Saves as you draw'}
            </span>}
            {saveState === 'error' && <button type="button" className="btn btn-secondary btn-sm" onClick={onRetrySave}>Try again</button>}
            <div className="tb-history">
              <button type="button" className="admin-icon-btn" onClick={() => undoRedo('undo')} disabled={!history.undo.length} aria-label="Undo"><Undo2 size={18} aria-hidden="true" /></button>
              <button type="button" className="admin-icon-btn" onClick={() => undoRedo('redo')} disabled={!history.redo.length} aria-label="Redo"><Redo2 size={18} aria-hidden="true" /></button>
              <button type="button" className="admin-icon-btn is-danger" onClick={() => commitBoard({ ...board, items: [], frames: undefined })} disabled={!board.items.length && steps === 1} aria-label="Clear this board's drawings and steps" title="Clear this board's drawings and steps"><Trash2 size={18} aria-hidden="true" /></button>
            </div>
          </div>

          {!single && <BoardTabs boards={boards} activeId={board.id} onPick={pickBoard}
            onRename={name => commit(changeBoard(b => ({ ...b, name })))}
            onDelete={() => { commit(boards.filter(b => b.id !== board.id)); pickBoard(''); onNotify?.(`${board.name} deleted. Undo brings it back.`, 'info'); }}>
            {adding === null ? (
              boards.length < MAX_BOARDS && (
                <button type="button" className="tb-tab" onClick={() => setAdding('')}><Plus size={16} aria-hidden="true" /> New</button>
              )
            ) : (
              <form className="tb-new" onSubmit={e => { e.preventDefault(); addBoard(); }}>
                <input autoFocus className="form-input" aria-label="Name of the new board" placeholder="e.g. High press" maxLength={30} value={adding}
                  onChange={e => setAdding(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setAdding(null); }} />
                <button type="submit" className="btn btn-primary btn-sm" disabled={!adding.trim()}>Add</button>
                <button type="button" className="admin-icon-btn" onClick={() => setAdding(null)} aria-label="Cancel"><X size={16} aria-hidden="true" /></button>
              </form>
            )}
          </BoardTabs>}

          <ToolBar groups={TOOL_GROUPS} tool={tool} setTool={setTool} color={color} setColor={setColor} locked={step > 0 || playing}>
            <button type="button" className="tb-tool" aria-pressed={names} onClick={() => setNames(v => !v)}><Type size={22} aria-hidden="true" />Names</button>
          </ToolBar>

          <BoardPitch pitchRef={pitchRef} board={shown.view} discs={shown.discs} names={names} draft={ed.draft} primaryColor={primaryColor}
            look={stepLook(board, positions, step, player.at)} {...(playing ? {} : ed.move)}>
            {drawing && <div className={tool === 'erase' ? 'tb-capture is-erase' : 'tb-capture'} {...ed.draw} />}
            {hint && !ed.draft && !playing && <div className="tb-hint">{hint}</div>}
          </BoardPitch>

          <StepBar steps={steps} step={step} playing={playing} onPick={setStep} onPlay={player.play} onStop={player.stop} onAdd={addStep} onDelete={deleteStep} />
          {step > 0 && !playing && (
            <input className="form-input tb-step-input" maxLength={MAX_STEP_NOTE} placeholder={`What happens in step ${step + 1}`} aria-label={`Note for step ${step + 1}`}
              value={frame?.note || ''} onChange={e => onChange(changeBoard(b => withStep(b, step - 1, f => ({ ...f, note: e.target.value }))))} />
          )}
        </div>
      </div>

      <div className="lineup-workbench-bench admin-panel tb-side">
        {side}
        <div>
          <h2>{board.name}</h2>
          <p className="tb-meta">
            {board.items.length
              ? `${lines} line${lines === 1 ? '' : 's'}, ${pieces} piece${pieces === 1 ? '' : 's'}${steps > 1 ? `, ${steps} steps` : ''}`
              : 'Nothing drawn yet. Pick a tool and draw on the pitch.'}
          </p>
          {shown.discs.length === 0 && <p className="tb-meta">No players on the pitch yet. Pick the line-up first and they appear here.</p>}
        </div>
        <label>
          <span className="form-label" style={{ display: 'block' }}>Note for this board</span>
          <textarea className="form-textarea" rows={3} maxLength={MAX_NOTE} placeholder="One or two lines the players will read"
            value={board.note} onChange={e => onChange(changeBoard(b => ({ ...b, note: e.target.value })))} style={{ width: '100%', resize: 'vertical' }} />
        </label>

        {step === 0 && (
          <div className="tb-shape">
            <div className="tb-shape-head"><b>Opponent shape</b><small>{opps ? `${opps} on the board` : 'One tap places them all'}</small></div>
            <div className="tb-chips" role="group" aria-label="Place the opponents in a shape">
              {Object.keys(presets).map(key => (
                <button key={key} type="button" className="tb-chip" disabled={playing} onClick={() => placeOpponents(key)}>{key}</button>
              ))}
              {opps > 0 && <button type="button" className="tb-chip" disabled={playing} onClick={() => placeOpponents(null)}>Remove</button>}
            </div>
            <div className="tb-chips" role="group" aria-label="Where the shape stands">
              <button type="button" className="tb-chip" aria-pressed={half} onClick={() => setHalf(true)}>In their half</button>
              <button type="button" className="tb-chip" aria-pressed={!half} onClick={() => setHalf(false)}>Whole pitch</button>
            </div>
          </div>
        )}

        {LINE_KEY}
        <div>
          {!single && <div className="tb-row">
            <span><b>Show to players</b><small>With the line-up in the club app, once you publish. Only signed-in club members can open it.</small></span>
            <button type="button" className="tb-switch" role="switch" aria-checked={board.show} aria-label={`Show the ${board.name} board to players`}
              onClick={() => commit(changeBoard(b => ({ ...b, show: !b.show })))} />
          </div>}
          <div className="tb-row">
            <span><b>Players move on this board</b><small>{single ? 'Drag them off the formation for step 1. Reset puts them back.' : 'Each board keeps its own positions. The line-up is not changed.'}</small></span>
            {Object.keys(board.players).length > 0 && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => commit(changeBoard(b => ({ ...b, players: {} })))}>Reset</button>
            )}
          </div>
        </div>

        {playbook && (
          <div className="tb-book">
            <div className="tb-shape-head"><b><BookMarked size={15} aria-hidden="true" /> Club playbook</b><small>{playbook.plays.length} of {MAX_PLAYS}</small></div>
            <p className="tb-meta">Plays the club keeps for every game. Only coaches and staff see them.</p>
            <button type="button" className="btn btn-secondary row" disabled={bookBusy || (!board.items.length && steps === 1)} onClick={saveToPlaybook}>
              {playbook.plays.some(p => p.name.toLowerCase() === board.name.toLowerCase()) ? `Update ${board.name} in the playbook` : `Save ${board.name} to the playbook`}
            </button>
            {playbook.plays.length > 0 && (
              <ul className="tb-plays">
                {playbook.plays.map(p => (
                  <li key={p.id}>
                    <span><b>{p.name}</b><small>{p.items.length} drawing{p.items.length === 1 ? '' : 's'}{p.frames?.length ? `, ${p.frames.length + 1} steps` : ''}</small></span>
                    <button type="button" className="btn btn-secondary btn-sm" disabled={bookBusy} onClick={() => addFromPlaybook(p)}>Use in this game</button>
                    <button type="button" className="admin-icon-btn is-danger" disabled={bookBusy} onClick={() => void dropFromPlaybook(p)}
                      aria-label={confirmDrop === p.id ? `Tap again to remove ${p.name} from the playbook` : `Remove ${p.name} from the playbook`}
                      title={confirmDrop === p.id ? 'Tap again to remove' : 'Remove from the playbook'}>
                      {confirmDrop === p.id ? <Check size={15} aria-hidden="true" /> : <Trash2 size={15} aria-hidden="true" />}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="tb-actions">
          {!single && <button type="button" className="btn btn-secondary row" onClick={() => setPreview(true)}><Eye size={16} aria-hidden="true" /> Preview as player</button>}
          <button type="button" className="btn btn-secondary row" onClick={download} disabled={busy}><Download size={16} aria-hidden="true" /> {busy ? 'Making image…' : 'Download image'}</button>
          {steps > 1 && (
            <button type="button" className="btn btn-secondary row" onClick={() => setVideo({ board, discs: discsFor(positions, board), names, title, clubName: clubName || title, primaryColor })}>
              <Film size={16} aria-hidden="true" /> Save as video
            </button>
          )}
        </div>
      </div>
      {video && <BoardVideoDialog art={video} onClose={() => setVideo(null)} />}
    </div>
  );
}

// ---- Drill diagrams on a training session plan ----

const NO_PLAYERS: PitchPosition[] = [];
const DRILL_TOOLS: { tool: Tool; label: string }[][] = [
  [{ tool: 'move', label: 'Move' }],
  [{ tool: 'mate', label: 'Player' }, { tool: 'opp', label: 'Opponent' }, { tool: 'cone', label: 'Cone' }, { tool: 'ball', label: 'Ball' }],
  [{ tool: 'pass', label: 'Pass' }, { tool: 'run', label: 'Run' }, { tool: 'dribble', label: 'Dribble' }, { tool: 'zone', label: 'Grid' }],
];
const drillBoard = (items: BoardItem[]): Board => ({ id: 'drill', name: 'Drill', show: false, note: '', players: {}, items });

/** The drawing tools on a plain training grid: players, opponents, cones, the ball, passes and runs */
export function DrillBoard({ items, onChange, primaryColor }: { items: BoardItem[]; onChange: (items: BoardItem[]) => void; primaryColor: string }) {
  const [tool, setTool] = useState<Tool>('mate');
  const [color, setColor] = useState(BOARD_COLORS[0]);
  const [undo, setUndo] = useState<BoardItem[][]>([]);
  const [full, setFull] = useState(false);
  const pitchRef = useRef<HTMLDivElement>(null);
  const board = useMemo(() => drillBoard(items), [items]);
  const commit = (b: Board) => { setUndo(u => [...u.slice(-49), items]); setFull(false); onChange(b.items); };
  const ed = useBoardDraw({ board, positions: NO_PLAYERS, step: 0, tool, color, pitchRef, maxItems: MAX_DRILL_ITEMS, onCommit: commit, onFull: () => setFull(true) });
  return (
    <div className="tb-root tb-drill">
      <ToolBar groups={DRILL_TOOLS} tool={tool} setTool={setTool} color={color} setColor={setColor}>
        <button type="button" className="tb-tool" disabled={!undo.length} onClick={() => { onChange(undo[undo.length - 1]); setUndo(u => u.slice(0, -1)); }}><Undo2 size={22} aria-hidden="true" />Undo</button>
      </ToolBar>
      <BoardPitch pitchRef={pitchRef} board={ed.view} discs={[]} names={false} draft={ed.draft} primaryColor={primaryColor} plain {...ed.move}>
        {tool !== 'move' && <div className={tool === 'erase' ? 'tb-capture is-erase' : 'tb-capture'} {...ed.draw} />}
        {!items.length && !ed.draft && <div className="tb-hint">{HINT[tool]}</div>}
      </BoardPitch>
      {full && <p className="tb-meta" role="status">A diagram holds {MAX_DRILL_ITEMS} drawings. Erase one to add another.</p>}
    </div>
  );
}

/** A drill diagram to look at, on the session plan */
export function DrillView({ items, primaryColor }: { items: BoardItem[]; primaryColor: string }) {
  const pitchRef = useRef<HTMLDivElement>(null);
  const board = useMemo(() => drillBoard(items), [items]);
  return (
    <div className="tb-root tb-drill">
      <BoardPitch pitchRef={pitchRef} board={board} discs={[]} names={false} primaryColor={primaryColor} plain />
    </div>
  );
}
