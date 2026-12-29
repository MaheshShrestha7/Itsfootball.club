'use client';

import { use, useMemo, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ArrowLeft, Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useClub } from '@/lib/club-context';
import { useAuth } from '@/lib/auth-context';
import { usePlaybook } from '@/lib/use-playbook';
import { FORMAT_PRESETS, formatPitchName } from '@/components/TacticalPitch';
import { MAX_PLAYS, fromPlay, toPlay, type TacticsBoard as Board } from '@/lib/tactics-board';
import { isPlayerMember, type ClubMember, type MatchFormat, type PitchPosition } from '@/lib/supabase/types';

const TacticsBoard = dynamic(() => import('@/components/TacticsBoard'), { ssr: false });
const TacticsBoardView = dynamic(() => import('@/components/TacticsBoard').then(m => m.TacticsBoardView), { ssr: false });

const FORMATS = Object.keys(FORMAT_PRESETS) as MatchFormat[];
const firstKey = (f: MatchFormat) => Object.keys(FORMAT_PRESETS[f])[0];
/** The format and formation a play stands in, falling back to the first one when it was saved from a game */
function shapeOf(play?: Board): { format: MatchFormat; key: string } {
  const f = play?.shape?.format as MatchFormat | undefined;
  const format = f && FORMAT_PRESETS[f] ? f : '11v11';
  const key = play?.shape && FORMAT_PRESETS[format][play.shape.key] ? play.shape.key : firstKey(format);
  return { format, key };
}

// The shirt numbers a formation's spots usually wear, so an empty play still reads like a team
const USUAL: Record<string, number[]> = {
  GK: [1], RB: [2], RWB: [2], LB: [3], LWB: [3], CB: [4, 5, 6], CDM: [6, 4], DM: [6], CM: [8, 6, 4], CAM: [10],
  RM: [7], RW: [7], LM: [11], LW: [11], ST: [9, 10], CF: [9],
};
/** A formation's spots as line-up slots, with the picked squad member's name and number on each */
function spots(format: MatchFormat, key: string, cast: Record<string, string>, squad: ClubMember[]): PitchPosition[] {
  const used = new Set<number>();
  const coords = FORMAT_PRESETS[format][key].coords;
  const nums = coords.map((c, i) => {
    const m = squad.find(x => x.id === cast[i]);
    const n = m?.jersey_number || (USUAL[c.position] || []).find(v => !used.has(v)) || 0;
    used.add(n);
    return n;
  });
  let next = 12;
  return coords.map((c, i) => {
    const m = squad.find(x => x.id === cast[i]);
    let number = nums[i];
    if (!number) { while (used.has(next)) next++; number = next; used.add(next); }
    return { ...c, id: `s${i}`, member_id: m?.id || 'spot', name: m ? m.full_name : c.position, number };
  });
}

interface Draft { id: string; isNew: boolean; board: Board; format: MatchFormat; key: string; cast: Record<string, string>; off: number[] }

/**
 * Admin > Coach area > Playbook: the plays the club keeps for every game. A play is drawn here on its own,
 * in a formation the coach picks with players from the squad on its spots, or saved from a game's board.
 */
export default function PlaybookPage({ params }: { params: Promise<{ clubSlug: string }> }) {
  const { clubSlug } = use(params);
  const { clubs, selectClubBySlug, members } = useClub();
  const { can } = useAuth();
  const club = selectClubBySlug(clubSlug) || clubs[0];
  const canEdit = can(club.id, 'lineup', 'edit');
  const book = usePlaybook(club.id);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [viewId, setViewId] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [picking, setPicking] = useState<number | null>(null);
  const [query, setQuery] = useState('');

  const squad = useMemo(() => members.filter(m => m.club_id === club.id && isPlayerMember(m)).sort((a, b) => a.full_name.localeCompare(b.full_name)), [members, club.id]);

  const save = async (next: Board[], done: string) => {
    setBusy(true);
    const ok = await book.save(next);
    setBusy(false);
    setNote(ok ? done : 'The playbook wasn’t saved. Check your connection and try again.');
    return ok;
  };
  const rename = async () => {
    const name = renaming?.name.trim().slice(0, 30);
    if (!renaming || !name) return;
    if (await save(book.plays.map(p => (p.id === renaming.id ? { ...p, name } : p)), `Renamed to ${name}.`)) setRenaming(null);
  };
  const remove = async (id: string) => {
    if (confirm !== id) return setConfirm(id);
    setConfirm(null);
    const play = book.plays.find(p => p.id === id);
    await save(book.plays.filter(p => p.id !== id), `${play?.name || 'The play'} removed from the playbook.`);
  };

  // ---- Making and changing a play ----
  const startNew = () => {
    if (book.plays.length >= MAX_PLAYS) return setNote(`The playbook holds ${MAX_PLAYS} plays. Remove one to make another.`);
    setNote('');
    setDraft({ id: `p-${Date.now().toString(36)}`, isNew: true, format: '11v11', key: firstKey('11v11'), cast: {}, off: [],
      board: { id: 'play', name: 'New play', show: false, note: '', players: {}, items: [] } });
  };
  const startEdit = (play: Board) => {
    const { format, key } = shapeOf(play);
    const ids = FORMAT_PRESETS[format][key].coords.map((_, i) => `s${i}`);
    setNote('');
    setDraft({ id: play.id, isNew: false, format, key, cast: play.cast || {}, off: play.off || [], board: fromPlay(play, ids, 'play') });
  };
  const allSpots = useMemo(() => (draft ? spots(draft.format, draft.key, draft.cast, squad) : []), [draft, squad]);
  // Spots taken off the pitch keep their number, so the rest keep theirs too
  const positions = useMemo(() => allSpots.filter((_, i) => !draft?.off.includes(i)), [allSpots, draft]);
  // A new formation puts everyone back on its spots; the steps keep their moves
  const reshape = (format: MatchFormat, key: string) => draft && setDraft({ ...draft, format, key, off: [], board: { ...draft.board, players: {} } });
  const takeOff = (spot: number, off: boolean) => {
    if (!draft) return;
    setDraft({ ...draft, off: off ? [...draft.off, spot].sort((a, b) => a - b) : draft.off.filter(n => n !== spot) });
    setPicking(null);
  };
  const putOn = (spot: number, memberId: string | null) => {
    if (!draft) return;
    const cast = Object.fromEntries(Object.entries(draft.cast).filter(([k, v]) => k !== String(spot) && v !== memberId));
    if (memberId) cast[spot] = memberId;
    setDraft({ ...draft, cast });
    setPicking(null);
    setQuery('');
  };
  const savePlay = async () => {
    if (!draft) return;
    const name = draft.board.name.trim().slice(0, 30) || 'Play';
    const { cast: _old, off: _gone, ...play } = toPlay({ ...draft.board, name }, allSpots.map(p => p.id), draft.id);
    const keep = Object.fromEntries(Object.entries(draft.cast).filter(([k]) => Number(k) < allSpots.length && !draft.off.includes(Number(k))));
    const out: Board = { ...play, shape: { format: draft.format, key: draft.key }, ...(Object.keys(keep).length ? { cast: keep } : {}), ...(draft.off.length ? { off: draft.off } : {}) };
    const next = draft.isNew ? [...book.plays, out] : book.plays.map(p => (p.id === draft.id ? out : p));
    if (await save(next, `${name} saved to the playbook.`)) { setViewId(draft.id); setDraft(null); }
  };

  const board = `/${club.slug}/admin/lineup/draft?mode=board`;

  if (draft) {
    const formation = FORMAT_PRESETS[draft.format];
    const found = query.trim()
      ? squad.filter(m => m.full_name.toLowerCase().includes(query.trim().toLowerCase()) || String(m.jersey_number || '') === query.trim())
      : squad;
    const side = (
      <div className="pb-side">
        <label>
          <span className="form-label">Name of the play</span>
          <input className="form-input" maxLength={30} value={draft.board.name} onChange={e => setDraft({ ...draft, board: { ...draft.board, name: e.target.value } })} />
        </label>
        <div className="tb-shape">
          <div className="tb-shape-head"><b>Formation</b><small>{draft.format.replace('v', ' v ')}</small></div>
          <div className="tb-chips" role="group" aria-label="Format">
            {FORMATS.map(f => <button key={f} type="button" className="tb-chip" aria-pressed={draft.format === f} onClick={() => reshape(f, firstKey(f))}>{f.replace('v', ' v ')}</button>)}
          </div>
          <div className="tb-chips" role="group" aria-label="Formation">
            {Object.keys(formation).map(k => <button key={k} type="button" className="tb-chip" aria-pressed={draft.key === k} onClick={() => reshape(draft.format, k)}>{k}</button>)}
          </div>
        </div>
        <div className="tb-shape">
          <div className="tb-shape-head"><b>Players</b><small>{positions.length} on the pitch</small></div>
          <ul className="pb-spots">
            {allSpots.map((p, i) => {
              const m = squad.find(x => x.id === draft.cast[i]);
              if (draft.off.includes(i)) return (
                <li key={p.id} className="is-off">
                  <span className="pb-spot"><span className="pb-pos">{p.position}</span><span className="pb-who">Off the pitch</span></span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => takeOff(i, false)}>Put back</button>
                </li>
              );
              return (
                <li key={p.id}>
                  <button type="button" className="pb-spot" aria-pressed={picking === i} aria-expanded={picking === i} onClick={() => { setPicking(picking === i ? null : i); setQuery(''); }}>
                    <span className="pb-pos">{p.position}</span>
                    <span className="pb-who">{m ? formatPitchName(m.full_name, 'firstLastInitial') : 'Pick a player'}</span>
                    <span className="pb-num">{p.number}</span>
                  </button>
                  <button type="button" className="admin-icon-btn is-danger" onClick={() => takeOff(i, true)} aria-label={`Take the ${p.position} off the pitch`} title="Take off the pitch"><X size={16} aria-hidden="true" /></button>
                  {picking === i && (
                    <div className="pb-pick">
                      <input autoFocus type="search" className="form-input" placeholder="Search the squad by name or number" aria-label={`Search for the ${p.position}`}
                        value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setPicking(null); }} />
                      <ul>
                        {found.slice(0, 8).map(x => (
                          <li key={x.id}>
                            <button type="button" onClick={() => putOn(i, x.id)}>
                              <span>{x.full_name}</span>
                              <small>{[x.jersey_number ? `#${x.jersey_number}` : '', x.player_position || ''].filter(Boolean).join(', ')}</small>
                            </button>
                          </li>
                        ))}
                        {!found.length && <li className="coach-meta">{squad.length ? 'No one in the squad matches that.' : 'The squad has no players yet.'}</li>}
                      </ul>
                      {m && <button type="button" className="btn btn-secondary btn-sm" onClick={() => putOn(i, null)}>Leave the spot empty</button>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    );
    return (
      <div className="coach-page pb-edit">
        <div className="admin-head">
          <div>
            <button type="button" className="rv-crumb" onClick={() => setDraft(null)}><ArrowLeft size={14} aria-hidden="true" /> Playbook</button>
            <h1>{draft.board.name.trim() || 'New play'}</h1>
            <p>Pick a formation and players, then draw the move. Steps move the players, and the arrows draw themselves.</p>
          </div>
          <div className="admin-head-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setDraft(null)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void savePlay()}>{busy ? 'Saving…' : draft.isNew ? 'Save the play' : 'Save changes'}</button>
          </div>
        </div>
        {note && <p className="coach-meta" role="status">{note}</p>}
        <TacticsBoard single boards={[draft.board]} onChange={bs => setDraft(d => (d ? { ...d, board: bs[0] } : d))} positions={positions}
          primaryColor={club.primary_color} title={club.name} clubName={club.name} saveState="idle" onRetrySave={() => undefined} onNotify={t => setNote(t)}
          format={draft.format} side={side} onRemovePlayer={id => takeOff(Number(id.slice(1)), true)} />
      </div>
    );
  }

  const shown = book.plays.find(p => p.id === viewId) || book.plays[0];
  const shownSpots = shown ? (() => { const { format, key } = shapeOf(shown); return spots(format, key, shown.cast || {}, squad); })() : [];
  const shownOn = shownSpots.filter((_, i) => !shown?.off?.includes(i));
  return (
    <div className="coach-page">
      <div className="admin-head">
        <div>
          <h1>Playbook</h1>
          <p>Set pieces and moves the club keeps for every game. Only coaches and staff see them.</p>
        </div>
        <div className="admin-head-actions">
          {canEdit && book.ready && <button type="button" className="btn btn-primary" onClick={startNew}><Plus size={16} aria-hidden="true" /> New play</button>}
          <Link href={board} className="btn btn-secondary">A game&rsquo;s tactics board</Link>
        </div>
      </div>

      {!book.ready ? (
        <div className="admin-panel admin-empty"><p role="status">Loading the playbook… If this stays, the playbook isn’t switched on for the club yet.</p></div>
      ) : !book.plays.length ? (
        <div className="admin-panel admin-empty">
          <p>No plays yet. Make one here with your own formation and players, no game needed.</p>
          {canEdit && <button type="button" className="btn btn-primary btn-sm" onClick={startNew}><Plus size={15} aria-hidden="true" /> Make your first play</button>}
          {note && <p className="coach-meta" role="status">{note}</p>}
        </div>
      ) : (
        <div className="coach-book">
          <div className="admin-panel tb-panel">
            {shown && <TacticsBoardView key={shown.id} boards={[fromPlay(shown, shownSpots.map(p => p.id), shown.id)]} positions={shownOn} primaryColor={club.primary_color} />}
          </div>
          <section className="admin-panel coach-card" aria-labelledby="book-list">
            <h2 id="book-list">{book.plays.length} {book.plays.length === 1 ? 'play' : 'plays'}</h2>
            <ul className="tb-plays">
              {book.plays.map(p => (
                <li key={p.id} className={p.id === shown?.id ? 'is-on' : undefined}>
                  {renaming?.id === p.id ? (
                    <form className="tb-new" onSubmit={e => { e.preventDefault(); void rename(); }}>
                      <input autoFocus className="form-input" maxLength={30} aria-label={`New name for ${p.name}`} value={renaming.name}
                        onChange={e => setRenaming({ id: p.id, name: e.target.value })} onKeyDown={e => { if (e.key === 'Escape') setRenaming(null); }} />
                      <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !renaming.name.trim()}>Save</button>
                      <button type="button" className="admin-icon-btn" onClick={() => setRenaming(null)} aria-label="Cancel"><X size={16} aria-hidden="true" /></button>
                    </form>
                  ) : (
                    <>
                      <button type="button" className="pb-name" aria-pressed={p.id === shown?.id} onClick={() => setViewId(p.id)}>
                        <b>{p.name}</b>
                        <small>{shapeOf(p).key}{p.frames?.length ? `, ${p.frames.length + 1} steps` : ''}{p.cast ? `, ${Object.keys(p.cast).length} players picked` : ''}{p.off ? `, ${p.off.length} off` : ''}</small>
                      </button>
                      {canEdit && <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => startEdit(p)}>Edit</button>}
                      {canEdit && <button type="button" className="admin-icon-btn" disabled={busy} onClick={() => setRenaming({ id: p.id, name: p.name })} aria-label={`Rename ${p.name}`}><Pencil size={15} aria-hidden="true" /></button>}
                      {canEdit && (
                        <button type="button" className="admin-icon-btn is-danger" disabled={busy} onClick={() => void remove(p.id)}
                          aria-label={confirm === p.id ? `Tap again to remove ${p.name}` : `Remove ${p.name}`}>
                          {confirm === p.id ? <Check size={15} aria-hidden="true" /> : <Trash2 size={15} aria-hidden="true" />}
                        </button>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
            {confirm && <p className="coach-meta" role="status">Tap the tick to remove it. Games that already use the play keep their copy.</p>}
            {note && <p className="coach-meta" role="status">{note}</p>}
            <p className="coach-meta">In a game, a play puts your line-up&rsquo;s players on the same spots.</p>
          </section>
        </div>
      )}
    </div>
  );
}
