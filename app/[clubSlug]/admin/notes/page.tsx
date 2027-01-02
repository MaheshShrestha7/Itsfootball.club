'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check } from 'lucide-react';
import CoachNote from '@/components/CoachNote';
import CoachRecent from '@/components/admin/CoachRecent';
import { useAuth } from '@/lib/auth-context';
import { useClub } from '@/lib/club-context';
import { formatShortDay } from '@/lib/dates';
import { subPlayers } from '@/lib/match-subs';
import { getSupabaseClient, getAccessToken } from '@/lib/supabase/client';
import { earlierNotes, type PlayerNote } from '@/lib/use-player-notes';

interface Row { member_id: string; full_name: string; has_parent: boolean; came: boolean; note_id: string | null; note: string | null; note_by: string | null; last_note_at: string | null }
type Drafts = Record<string, string>;

const STARTS = ['Great effort', 'Good passing', 'Brave in goal', 'Helped a teammate', 'Listened well', 'Something to practise'];
const MAX = 500;

const weeksAgo = (iso: string) => {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86400000);
  return days < 1 ? 'today' : days < 7 ? `${days} day${days === 1 ? '' : 's'} ago` : `${Math.floor(days / 7)} week${days < 14 ? '' : 's'} ago`;
};
const initials = (name: string) => name.split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();

/** Admin > Notes home: after training or a game, a short note to the parents of the players who were there */
export default function NotesHomePage({ params, searchParams }: {
  params: Promise<{ clubSlug: string }>;
  searchParams: Promise<{ event?: string; match?: string }>;
}) {
  const { clubSlug } = use(params);
  const { event: eventId, match: matchId } = use(searchParams);
  const { clubs, selectClubBySlug, events, matches, matchEvents, syncStatus } = useClub();
  const { user } = useAuth();
  const club = selectClubBySlug(clubSlug) || clubs[0];
  const event = matchId ? undefined : events.find(e => e.id === eventId && e.club_id === club.id && e.category === 'training');
  const match = matches.find(m => m.id === matchId && m.club_id === club.id);
  const about = event || match;
  const args = about && { p_event_id: event?.id ?? null, p_match_id: match?.id ?? null };
  // Notes not sent yet wait on this device, for this sign-in only
  const draftKey = about && user ? `player-notes:${user.id}:${about.id}` : '';

  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [drafts, setDrafts] = useState<Drafts>({});
  const [writing, setWriting] = useState<string | null>(null);
  const [before, setBefore] = useState<{ id: string; notes: PlayerNote[] } | null>(null);
  const [everyone, setEveryone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);

  const e = args?.p_event_id, m = args?.p_match_id;
  const load = useCallback(async () => {
    const db = getSupabaseClient();
    if (!db || !draftKey) return;
    const { data, error } = await db.rpc('player_note_list', { p_event_id: e, p_match_id: m });
    setFailed(!!error);
    if (!error) setRows(data as Row[]);
  }, [draftKey, e, m]);
  useEffect(() => {
    void load();
    try { setDrafts(JSON.parse(localStorage.getItem(draftKey) || '{}') || {}); } catch { /* storage is off: notes last until the page closes */ }
  }, [load, draftKey]);
  useEffect(() => {
    if (!writing) return;
    let live = true;
    void earlierNotes(writing).then(notes => { if (live) setBefore({ id: writing, notes }); });
    return () => { live = false; };
  }, [writing]);

  const keep = (next: Drafts) => {
    setDrafts(next);
    try {
      if (Object.values(next).some(t => t.trim())) localStorage.setItem(draftKey, JSON.stringify(next));
      else localStorage.removeItem(draftKey);
    } catch { /* storage is off */ }
  };

  const back = match ? `/${club.slug}/admin/match-center?match=${match.id}` : `/${club.slug}/admin/events`;
  const wrap = (children: React.ReactNode) => (
    <div className="roll-page">
      <Link href={back} className="rv-crumb"><ArrowLeft size={14} aria-hidden="true" /> {match ? 'Match Centre' : 'Events and training'}</Link>
      <h1>Notes home</h1>
      {children}
    </div>
  );
  if (!about || failed || !rows) {
    return wrap(
      <div className="admin-panel admin-empty">
        <p role="status">{failed ? 'We couldn’t open the notes. Check your connection and try again.'
          : about || (syncStatus.phase === 'loading' && (eventId || matchId)) ? 'Loading the players…' : 'Pick a training session or a finished game to write notes home about.'}</p>
        {!about && !failed && <CoachRecent club={club} kind="notes" />}
        {failed && <button data-view-ok type="button" className="btn btn-primary btn-sm" onClick={load}>Try again</button>}
      </div>,
    );
  }

  // Who was there: ticked on the roll, or in the line-up or on as a sub. Everyone when that wasn't recorded.
  const played = new Set(match ? [...(match.home_lineup_coords || []), ...(match.away_lineup_coords || [])].map(p => p.member_id) : []);
  const cameOn = new Set(match ? matchEvents.filter(x => x.match_id === match.id).map(x => subPlayers(x)?.on.toLowerCase()) : []);
  const there = rows.filter(r => (match ? played.has(r.member_id) || cameOn.has(r.full_name.toLowerCase()) : r.came));
  const some = there.length > 0 && there.length < rows.length;
  // A note already written or sent always shows
  const shown = !there.length || everyone ? rows : rows.filter(r => there.includes(r) || r.note_id || drafts[r.member_id]?.trim());
  const canWrite = shown.filter(r => r.has_parent && !r.note_id);
  const ready = canWrite.filter(r => drafts[r.member_id]?.trim());
  const when = `${event ? event.title : `Game vs ${match!.opponent_name || (match!.is_club_home === false ? match!.home_team_name : match!.away_team_name)}`}, ${formatShortDay(event ? event.start_time : match!.match_date)}`;
  const count = (n: number) => `${n} note${n === 1 ? '' : 's'}`;

  const send = async () => {
    const db = getSupabaseClient();
    if (!db) return;
    setBusy(true);
    setMessage(null);
    const { data, error } = await db.rpc('send_player_notes', { ...args, p_notes: ready.map(r => ({ member_id: r.member_id, body: drafts[r.member_id].trim() })) });
    if (error) {
      setBusy(false);
      return setMessage({ bad: true, text: 'The notes weren’t sent. They’re still here, so check your connection and send them again.' });
    }
    const sent = new Set(data as string[]);
    // Each parent's phone gets a notification (if they turned them on); the notes are sent either way
    if (sent.size) void getAccessToken().then(token => token ? fetch('/api/push/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ eventId: args!.p_event_id, matchId: args!.p_match_id, memberIds: [...sent] }),
    }) : null).catch(() => undefined);
    const beaten = ready.filter(r => !sent.has(r.member_id));
    keep(Object.fromEntries(Object.entries(drafts).filter(([id]) => !ready.some(r => r.member_id === id))));
    await load();
    setBusy(false);
    setMessage({ bad: !!beaten.length, text: `${sent.size ? `Sent ${count(sent.size)}.` : ''}${beaten.length ? ` ${beaten.map(r => r.full_name).join(', ')} already had a note for this one, so yours wasn’t sent.` : ''}`.trim() });
  };
  const takeBack = async (r: Row) => {
    const db = getSupabaseClient();
    if (!db) return;
    setBusy(true);
    const { data, error } = await db.rpc('take_back_player_note', { p_note_id: r.note_id });
    if (!error && data) keep({ ...drafts, [r.member_id]: r.note || '' });
    await load();
    setBusy(false);
    setMessage(error || !data ? { bad: true, text: 'That note wasn’t taken back. Only the coach who sent it or a club admin can.' }
      : { text: `${r.full_name}’s parent can’t see that note any more. Change it and send it again, or leave it.` });
  };
  const open = (id: string | null) => { setWriting(id); setMessage(null); window.scrollTo(0, 0); };

  const kid = rows.find(r => r.member_id === writing);
  if (kid) {
    const text = drafts[kid.member_id] || '';
    const next = canWrite[canWrite.findIndex(r => r.member_id === kid.member_id) + 1];
    const set = (t: string) => keep({ ...drafts, [kid.member_id]: t.slice(0, MAX) });
    const past = before?.id === kid.member_id ? before.notes : [];
    return (
      <div className="roll-page">
        <button data-view-ok type="button" className="rv-crumb sess-back" onClick={() => open(null)}><ArrowLeft size={14} aria-hidden="true" /> Notes home</button>
        <h1>Note for {kid.full_name}&apos;s parent</h1>
        <p className="roll-when">Tap a start, or write your own.</p>
        <div className="note-starts">
          {STARTS.map(s => (
            <button key={s} data-view-ok type="button" onClick={() => { set(`${text.trim() ? `${text.trim()} ` : ''}${s}${s.startsWith('Something') ? ': ' : '. '}`); document.getElementById('note-body')?.focus(); }}>{s}</button>
          ))}
        </div>
        <label className="sr-only" htmlFor="note-body">Note for {kid.full_name}&apos;s parent</label>
        <textarea data-view-ok id="note-body" className="form-input note-body" rows={4} maxLength={MAX} value={text} onChange={x => set(x.target.value)} />
        <div className="roll-foot">
          <button data-view-ok type="button" className="btn btn-primary" onClick={() => open(null)}>Done</button>
          {next && <button data-view-ok type="button" className="btn btn-secondary" onClick={() => open(next.member_id)}>Next player</button>}
          <span>Nothing goes until you tap Send.</span>
        </div>
        {past.length > 0 && (
          <>
            <h2 className="roll-others">Notes before this</h2>
            <ul className="sess-list">{past.map(n => <CoachNote key={n.id} note={n} />)}</ul>
          </>
        )}
      </div>
    );
  }

  return wrap(
    <>
      <p className="roll-when">{when}{some && !everyone ? `. The ${there.length} player${there.length === 1 ? '' : 's'} who ${match ? 'played' : 'came'}` : ''}</p>
      {!rows.length ? (
        <div className="admin-panel admin-empty">
          <p>Nobody to write to. Either the team has no players yet, or you aren&apos;t one of its coaches. A club admin can add you to the team in Club teams.</p>
        </div>
      ) : (
        <>
          <div className="glass-panel sess-bar">
            <div><b>{ready.length ? `${count(ready.length)} ready to send` : 'No notes to send yet'}</b><small>You don&apos;t have to write one for everyone.</small></div>
            <button data-view-ok type="button" className="btn btn-primary" disabled={busy || !ready.length} onClick={send}>{busy ? 'One moment…' : ready.length ? `Send ${count(ready.length)}` : 'Send notes'}</button>
          </div>
          <p role="status" className={message ? `roll-when${message.bad ? ' roll-error' : ''}` : 'sr-only'}>{message?.text}</p>
          <ul className="sess-list">
            {shown.map(r => (
              <li key={r.member_id} className="glass-panel note-kid">
                <span className="roll-initials" aria-hidden="true">{initials(r.full_name)}</span>
                <div className="roll-who">
                  <b>{r.full_name}</b>
                  {r.note_id ? <small className="note-sent"><Check size={13} aria-hidden="true" /> Sent by {r.note_by}</small>
                    : <small>{!r.has_parent ? 'No parent email saved, so a note can’t reach anyone' : r.last_note_at ? `Last note ${weeksAgo(r.last_note_at)}` : 'No note yet'}</small>}
                  {(r.note || (r.has_parent && drafts[r.member_id]?.trim())) && <p>{r.note || drafts[r.member_id]}</p>}
                </div>
                {r.note_id ? <button data-view-ok type="button" className="btn btn-secondary btn-sm" disabled={busy} aria-label={`Take back the note about ${r.full_name}`} onClick={() => takeBack(r)}>Take back</button>
                  : r.has_parent && <button data-view-ok type="button" className="btn btn-secondary btn-sm" disabled={busy} aria-label={`${drafts[r.member_id]?.trim() ? 'Change' : 'Write'} the note about ${r.full_name}`} onClick={() => open(r.member_id)}>{drafts[r.member_id]?.trim() ? 'Change' : 'Write'}</button>}
              </li>
            ))}
          </ul>
          <div className="roll-foot">
            {some && <button data-view-ok type="button" className="btn btn-secondary btn-sm" onClick={() => setEveryone(v => !v)}>{everyone ? `Only who ${match ? 'played' : 'came'}` : 'Show the whole team'}</button>}
            <span>Each note goes only to that player&apos;s parent or guardian. The team&apos;s coaches and club admins can see it too.</span>
          </div>
        </>
      )}
    </>,
  );
}
