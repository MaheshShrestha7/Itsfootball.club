'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { Check, Pencil, Trash2, X } from 'lucide-react';
import { useClub } from '@/lib/club-context';
import { useAuth } from '@/lib/auth-context';
import { usePlaybook } from '@/lib/use-playbook';

const TacticsBoardView = dynamic(() => import('@/components/TacticsBoard').then(m => m.TacticsBoardView), { ssr: false });

/**
 * Admin > Coach area > Playbook: the plays the club keeps for every game. A play is made and saved from a
 * game's tactics board; here coaches look through them, rename them and remove the ones they no longer use.
 */
export default function PlaybookPage({ params }: { params: Promise<{ clubSlug: string }> }) {
  const { clubSlug } = use(params);
  const { clubs, selectClubBySlug } = useClub();
  const { can } = useAuth();
  const club = selectClubBySlug(clubSlug) || clubs[0];
  const canEdit = can(club.id, 'lineup', 'edit');
  const book = usePlaybook(club.id);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async (next: typeof book.plays, done: string) => {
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

  const board = `/${club.slug}/admin/lineup/draft?mode=board`;
  return (
    <div className="coach-page">
      <div className="admin-head">
        <div>
          <h1>Playbook</h1>
          <p>Set pieces and moves the club keeps for every game. Only coaches and staff see them.</p>
        </div>
        <div className="admin-head-actions"><Link href={board} className="btn btn-secondary">Open the tactics board</Link></div>
      </div>

      {!book.ready ? (
        <div className="admin-panel admin-empty"><p role="status">Loading the playbook… If this stays, the playbook isn’t switched on for the club yet.</p></div>
      ) : !book.plays.length ? (
        <div className="admin-panel admin-empty">
          <p>No plays yet. Draw a corner or a move on a game’s tactics board, then choose Save to the playbook.</p>
          <Link href={board} className="btn btn-primary btn-sm">Draw your first play</Link>
        </div>
      ) : (
        <div className="coach-book">
          <div className="admin-panel tb-panel">
            <TacticsBoardView boards={book.plays} positions={[]} primaryColor={club.primary_color} />
            <p className="coach-meta">Your own players appear on a play once it’s added to a game, on the spots the line-up gives them.</p>
          </div>
          <section className="admin-panel coach-card" aria-labelledby="book-list">
            <h2 id="book-list">{book.plays.length} {book.plays.length === 1 ? 'play' : 'plays'}</h2>
            <ul className="tb-plays">
              {book.plays.map(p => (
                <li key={p.id}>
                  {renaming?.id === p.id ? (
                    <form className="tb-new" onSubmit={e => { e.preventDefault(); void rename(); }}>
                      <input autoFocus className="form-input" maxLength={30} aria-label={`New name for ${p.name}`} value={renaming.name}
                        onChange={e => setRenaming({ id: p.id, name: e.target.value })} onKeyDown={e => { if (e.key === 'Escape') setRenaming(null); }} />
                      <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !renaming.name.trim()}>Save</button>
                      <button type="button" className="admin-icon-btn" onClick={() => setRenaming(null)} aria-label="Cancel"><X size={16} aria-hidden="true" /></button>
                    </form>
                  ) : (
                    <>
                      <span><b>{p.name}</b><small>{p.items.length} drawing{p.items.length === 1 ? '' : 's'}{p.frames?.length ? `, ${p.frames.length + 1} steps` : ''}</small></span>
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
          </section>
        </div>
      )}
    </div>
  );
}
