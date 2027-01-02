'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Search, Pencil, Trash2, ExternalLink, Trophy, CircleDot, X } from 'lucide-react';
import type { PlatformClubItem } from '@/lib/supabase/types';
import type { RedFlag } from '@/lib/red-flags';
import { Crest } from '@/components/admin/platform/McArt';
import { platformApi, useCanChange } from '@/components/admin/platform/api';
import { confirmAction, notify } from '@/components/ConfirmDialog';
import { matchPath } from '@/lib/slugs';

// Mission Control -> Manage: one search over every club, cup and game; tap to edit; one tap on the bin deletes after
// 8 seconds of Undo (nothing is sent until then). Red flags lists what looks duplicate, fake or off (lib/red-flags.ts).
// Server: app/api/platform/manage/route.ts.

interface Cup { id: string; club_id: string; name: string; slug: string | null; status: string; start_date: string | null; pin_to_home_slider: boolean; club_name: string; club_slug: string; teams: number; games: number; played: number; live: number }
interface Game { id: string; club_id: string; tournament_id: string | null; home_team_name: string; away_team_name: string; home_score: number | null; away_score: number | null; status: string; match_date: string; venue?: string | null; slug?: string | null; next_match_id?: string | null; club_name?: string; club_slug?: string; cup_name?: string; events?: number }
type Item = { kind: 'club'; id: string; club: PlatformClubItem } | { kind: 'cup'; id: string; cup: Cup } | { kind: 'game'; id: string; game: Game };
type FlagData = { flags: RedFlag[]; clubs: { id: string; name: string; slug: string; members: number; created_at: string; cups: number; games: number }[]; cups: Cup[]; games: Game[]; posts: { id: string; club_id: string; title: string }[] };

const UNDO_MS = 8000;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const when = (iso: string | null) => iso ? new Date(iso).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'No date';
const day = (iso: string | null) => iso ? new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : 'No date';
/** A Date as the value of a datetime-local or date input, in local time */
const local = (iso: string | null, withTime = true) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  return withTime ? `${date}T${p(d.getHours())}:${p(d.getMinutes())}` : date;
};
const isLive = (g: Game) => g.status === 'live' || g.status === 'halftime';
const CUP_STATUS: [string, string][] = [['draft', 'Draft'], ['ongoing', 'In progress'], ['completed', 'Completed']];
const GAME_STATUS: [string, string][] = [['upcoming', 'Not started'], ['live', 'Live'], ['completed', 'Full time'], ['cancelled', 'Cancelled']];
const label = (it: Item) => it.kind === 'club' ? it.club.name : it.kind === 'cup' ? it.cup.name : `${it.game.home_team_name} v ${it.game.away_team_name}`;
const goesWith = (it: Item) => it.kind === 'club' ? `${plural(it.club.team_count, 'team')} and ${plural(it.club.match_count, 'game')}`
  : it.kind === 'cup' ? `${plural(it.cup.teams, 'team')} and ${plural(it.cup.games, 'game')}` : (it.game.events ? plural(it.game.events, 'event') : 'its lineups');

export default function ManageTab({ view, clubs, onSelectClub, onClubsChanged }: {
  view: 'manage' | 'flags';
  clubs: PlatformClubItem[];
  onSelectClub: (c: PlatformClubItem) => void;
  onClubsChanged: () => void;
}) {
  const canChange = useCanChange();
  const [type, setType] = useState<'all' | 'club' | 'cup' | 'game'>('all');
  const [filter, setFilter] = useState('');
  const [q, setQ] = useState('');
  const [cups, setCups] = useState<Cup[] | null>(null);
  const [games, setGames] = useState<Game[] | null>(null);
  const [flags, setFlags] = useState<FlagData | null>(null);
  const [editing, setEditing] = useState<Item | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<{ msg: string; undo?: () => void; n: number } | null>(null);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const loadCups = useCallback(() => platformApi<{ cups: Cup[] }>('manage?view=cups').then(r => setCups(r.cups || [])), []);
  const loadFlags = useCallback(() => platformApi<FlagData>('manage?view=flags').then(r => r.error ? notify('Red flags didn\'t load', r.error) : setFlags(r)), []);
  useEffect(() => { if (view === 'manage') loadCups(); else loadFlags(); }, [view, loadCups, loadFlags]);
  // Games are many, so the server searches them as you type
  useEffect(() => {
    if (view !== 'manage' || (type !== 'all' && type !== 'game')) return;
    const t = setTimeout(() => {
      const status = type === 'game' && filter ? filter : '';
      platformApi<{ games: Game[] }>(`manage?view=games&q=${encodeURIComponent(q)}&status=${status}`).then(r => setGames(r.games || []));
    }, 250);
    return () => clearTimeout(t);
  }, [view, q, type, filter]);

  const say = (msg: string, undo?: () => void) => setToast({ msg, undo, n: Date.now() });
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.undo ? UNDO_MS : 3000);
    return () => clearTimeout(t);
  }, [toast]);

  /** Hides the row at once and sends the delete only when Undo runs out */
  const deleteLater = (kind: 'club' | 'cup' | 'game' | 'post', id: string, name: string, extra: string, after?: () => void) => {
    setHidden(h => new Set(h).add(id));
    const restore = () => { clearTimeout(timers.current.get(id)); timers.current.delete(id); setHidden(h => { const n = new Set(h); n.delete(id); return n; }); };
    timers.current.set(id, setTimeout(async () => {
      timers.current.delete(id);
      const r = await platformApi('manage', { action: 'delete', kind, id });
      if (r.error) { restore(); notify(`${name} wasn't deleted`, r.error); return; }
      if (kind === 'club') onClubsChanged();
      if (kind === 'cup') setCups(c => c && c.filter(x => x.id !== id));
      if (kind === 'game') setGames(g => g && g.filter(x => x.id !== id));
      after?.();
    }, UNDO_MS));
    say(`Deleting ${name}${extra ? ` and ${extra}` : ''}`, restore);
  };

  const askDelete = async (it: Item) => {
    if (it.kind === 'club' && (it.club.member_count > 0 || it.club.gmv_cents > 0)) {
      if (await confirmAction({ title: `${it.club.name} has members or payments`, message: 'Close it from its club panel instead. Its pages go offline now and it is deleted after 30 days, so you can reopen it until then.', confirmLabel: 'Open club panel' })) onSelectClub(it.club);
      return;
    }
    const live = it.kind === 'game' ? isLive(it.game) : it.kind === 'cup' ? it.cup.live > 0 : false;
    if (live && !(await confirmAction({ title: `${label(it)} is live right now`, message: `Fans and scorers have it open. Deleting it takes it off their screens, with ${goesWith(it)}.`, confirmLabel: 'Delete anyway', danger: true }))) return;
    setEditing(null);
    deleteLater(it.kind, it.id, label(it), goesWith(it));
  };

  const save = async (it: Item, field: string, value: unknown, old: unknown, apply: (v: unknown) => void) => {
    apply(value);
    const r = await platformApi('manage', { action: 'update', kind: it.kind, id: it.id, field, value });
    if (r.error) { apply(old); notify('Not saved', r.error); return; }
    if (it.kind === 'club') onClubsChanged();
    say('Saved', async () => {
      const back = await platformApi('manage', { action: 'update', kind: it.kind, id: it.id, field, value: old });
      if (back.error) notify('Couldn\'t undo', back.error); else { apply(old); if (it.kind === 'club') onClubsChanged(); }
    });
  };

  const items = useMemo<Item[]>(() => {
    const s = q.trim().toLowerCase();
    const has = (...v: (string | null | undefined)[]) => !s || v.some(x => (x || '').toLowerCase().includes(s));
    const out: Item[] = [];
    if (type === 'all' || type === 'club') for (const c of clubs) {
      if (!has(c.name, c.slug, c.owner_email, c.owner_name, c.custom_domain)) continue;
      if (filter === 'empty' && c.member_count) continue;
      if (filter === 'closing' && !c.closed_at) continue;
      out.push({ kind: 'club', id: c.id, club: c });
    }
    if (type === 'all' || type === 'cup') for (const t of cups || []) {
      if (!has(t.name, t.slug, t.club_name, t.club_slug)) continue;
      if (filter === 'live' && !t.live) continue;
      if (['draft', 'ongoing', 'completed'].includes(filter) && t.status !== filter) continue;
      if (filter === 'home' && !t.pin_to_home_slider) continue;
      out.push({ kind: 'cup', id: t.id, cup: t });
    }
    if (type === 'all' || type === 'game') for (const g of games || []) {
      if (type === 'all' && filter === 'live' && !isLive(g)) continue;
      out.push({ kind: 'game', id: g.id, game: g });
    }
    return out.filter(i => !hidden.has(i.id)).slice(0, type === 'all' && !s ? 60 : 200);
  }, [q, type, filter, clubs, cups, games, hidden]);

  const FILTERS: Record<string, [string, string][]> = {
    all: [['live', 'Live now']],
    club: [['empty', 'No members'], ['closing', 'Closing']],
    cup: [['live', 'Live now'], ['draft', 'Draft'], ['ongoing', 'In progress'], ['completed', 'Completed'], ['home', 'On the home page']],
    game: [['live', 'Live now'], ['upcoming', 'Not started'], ['completed', 'Full time'], ['cancelled', 'Cancelled']],
  };

  return (
    <div className="mc-manage">
      {view === 'manage' ? <>
        <label className="mc-mg-search">
          <Search size={17} aria-hidden="true" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Club, cup, team, owner email or web address" aria-label="Search clubs, cups and games" type="search" autoComplete="off" />
        </label>
        <div className="mc-mg-chips" role="group" aria-label="Show">
          {([['all', 'All'], ['club', 'Clubs'], ['cup', 'Cups'], ['game', 'Games']] as const).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={type === k} onClick={() => { setType(k); setFilter(''); }}>{l}</button>
          ))}
          <span className="sep" aria-hidden="true" />
          {FILTERS[type].map(([k, l]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(f => f === k ? '' : k)}>{l}</button>)}
        </div>
        {cups === null && <p className="mc-muted" style={{ padding: 12 }}>Loading…</p>}
        <ul className="mc-mg-list">
          {items.map(it => (
            <li key={`${it.kind}:${it.id}`} className="mc-mg-row">
              <button type="button" className="main" onClick={() => setEditing(it)}>
                {it.kind === 'club' ? <Crest logoUrl={it.club.logo_url} label={it.club.short_name || it.club.name} color={it.club.primary_color} />
                  : <span className={`mc-mg-ic ${it.kind}`}>{it.kind === 'cup' ? <Trophy size={17} /> : <CircleDot size={17} />}</span>}
                <span style={{ minWidth: 0 }}>
                  <b>{label(it)} <RowTag it={it} /></b>
                  <small>{it.kind === 'club' ? `${it.club.slug} · ${plural(it.club.member_count, 'member')} · ${plural(it.club.match_count, 'game')}`
                    : it.kind === 'cup' ? `${it.cup.club_name} · ${day(it.cup.start_date)} · ${it.cup.teams} teams · ${it.cup.games} games`
                    : `${it.game.cup_name || it.game.club_name} · ${when(it.game.match_date)}${it.game.venue ? ` · ${it.game.venue}` : ''}`}</small>
                </span>
              </button>
              <button type="button" className="ib" aria-label={`Edit ${label(it)}`} onClick={() => setEditing(it)}><Pencil size={17} /></button>
              {canChange && <button type="button" className="ib del" aria-label={`Delete ${label(it)}`} onClick={() => askDelete(it)}><Trash2 size={17} /></button>}
            </li>
          ))}
        </ul>
        {cups !== null && items.length === 0 && <p className="mc-muted" style={{ padding: 18, textAlign: 'center' }}>Nothing matches. Try a team name, an owner&apos;s email or part of a web address.</p>}
        {(type === 'all' || type === 'game') && <p className="mc-muted" style={{ padding: '4px 6px' }}>Games show the newest 80 that match. Type a team name to find older ones.</p>}
      </> : (
        <Flags data={flags} hidden={hidden} canChange={canChange} clubs={clubs}
          onSelectClub={onSelectClub}
          onEdit={g => setEditing({ kind: 'game', id: g.id, game: g })}
          onDelete={deleteLater}
          onFine={async f => {
            setHidden(h => new Set(h).add(f.key));
            const r = await platformApi('manage', { action: 'flag_ok', key: f.key, title: f.title });
            if (r.error) { setHidden(h => { const n = new Set(h); n.delete(f.key); return n; }); notify('Not saved', r.error); }
            else say('Marked as fine. It won\'t be flagged again for the same reason.');
          }}
          onHideClub={async (clubId, mode) => {
            const r = await platformApi('clubs', mode === 'hidden' ? { action: 'hidden', clubId, hidden: true } : { action: 'private', clubId, private: true });
            if (r.error) notify('Not changed', r.error); else { say(mode === 'hidden' ? 'Made a test club: it\'s out of lists and search' : 'Hidden from the public'); onClubsChanged(); loadFlags(); }
          }}
        />
      )}

      {editing && <EditSheet key={`${editing.kind}:${editing.id}`} it={editing} canChange={canChange} onClose={() => setEditing(null)} onSave={save} onDelete={() => askDelete(editing)}
        onOpenClub={c => { setEditing(null); onSelectClub(c); }} clubs={clubs}
        onCupChanged={c => setCups(cs => cs && cs.map(x => x.id === c.id ? c : x))}
        onGameChanged={g => setGames(gs => gs && gs.map(x => x.id === g.id ? g : x))} />}

      {toast && (
        <div className="mc-mg-toast" role="status" key={toast.n}>
          <span>{toast.msg}</span>
          {toast.undo && <button type="button" onClick={() => { toast.undo!(); setToast(null); }}>Undo</button>}
          {toast.undo && <i className="bar" aria-hidden="true" />}
        </div>
      )}
    </div>
  );
}

function RowTag({ it }: { it: Item }) {
  if (it.kind === 'club') return it.club.closed_at ? <span className="mc-flag bad">Closing</span> : it.club.is_active ? null : <span className="mc-flag bad">Suspended</span>;
  if (it.kind === 'cup') return it.cup.live ? <span className="mc-flag bad">Live</span> : <span className={`mc-flag${it.cup.status === 'completed' ? ' ok' : ''}`}>{CUP_STATUS.find(s => s[0] === it.cup.status)?.[1] || it.cup.status}</span>;
  if (isLive(it.game)) return <span className="mc-flag bad">Live</span>;
  return it.game.status === 'completed' && it.game.home_score !== null ? <span className="mc-flag ok">{it.game.home_score}-{it.game.away_score}</span> : null;
}

function EditSheet({ it, canChange, clubs, onClose, onSave, onDelete, onOpenClub, onCupChanged, onGameChanged }: {
  it: Item; canChange: boolean; clubs: PlatformClubItem[];
  onClose: () => void; onDelete: () => void; onOpenClub: (c: PlatformClubItem) => void;
  onSave: (it: Item, field: string, value: unknown, old: unknown, apply: (v: unknown) => void) => void;
  onCupChanged: (c: Cup) => void; onGameChanged: (g: Game) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const [cup, setCup] = useState(it.kind === 'cup' ? it.cup : null);
  const [game, setGame] = useState(it.kind === 'game' ? it.game : null);
  const club = it.kind === 'club' ? it.club : clubs.find(c => c.id === (cup?.club_id || game?.club_id));
  const setC = (k: keyof Cup) => (v: unknown) => setCup(c => { const n = { ...c!, [k]: v }; onCupChanged(n); return n; });
  const setG = (k: keyof Game) => (v: unknown) => setGame(g => { const n = { ...g!, [k]: v }; onGameChanged(n); return n; });
  const knockout = !!game?.next_match_id;
  const text = (field: string, value: string, apply: (v: unknown) => void, lbl: string, max = 120) => (
    <label className="mc-mg-f">{lbl}
      <input defaultValue={value} maxLength={max} disabled={!canChange} onBlur={e => { const v = e.target.value.trim(); if (v && v !== value) onSave(it, field, v, value, apply); }} />
    </label>
  );
  const seg = (opts: [string, string][], cur: string, onPick: (v: string) => void, disabled = false) => (
    <span className="mc-seg" role="group">{opts.map(([v, l]) => <button key={v} type="button" disabled={disabled || !canChange} aria-pressed={cur === v} onClick={() => cur !== v && onPick(v)}>{l}</button>)}</span>
  );

  return (
    <dialog ref={ref} className="mc-dialog mc-mg-sheet" onClose={onClose} aria-label={`Edit ${label(it)}`} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="glass-panel">
        <div className="mc-mg-sh-h">
          <h3>{label(it)}</h3>
          <button type="button" className="ib" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </div>
        <p className="mc-muted">Each change saves on its own, with Undo.</p>

        {it.kind === 'club' && <>
          {text('name', it.club.name, () => {}, 'Club name', 100)}
          {text('short_name', it.club.short_name, () => {}, 'Short name', 12)}
          <p className="mc-mg-linked"><span><b>{it.club.member_count}</b> members</span><span><b>{it.club.team_count}</b> teams</span><span><b>{it.club.match_count}</b> games</span></p>
          <p className="mc-muted">Web address, test club, hide from public, suspend and close are in the club panel.</p>
          <div className="mc-mg-acts">
            <button type="button" className="mc-pill-btn soft" onClick={() => onOpenClub(it.club)}>Open club panel</button>
            <a className="mc-pill-btn ghost" href={`/${it.club.slug}/admin`} target="_blank" rel="noopener">Club admin <ExternalLink size={12} /></a>
          </div>
        </>}

        {cup && <>
          {text('name', cup.name, setC('name'), 'Cup name')}
          <label className="mc-mg-f">Starts
            <input type="date" defaultValue={local(cup.start_date, false)} disabled={!canChange}
              onChange={e => { if (!e.target.value) return; const keepTime = cup.start_date ? local(cup.start_date).slice(10) : 'T09:00'; const v = new Date(e.target.value + keepTime).toISOString(); onSave(it, 'start_date', v, cup.start_date, setC('start_date')); }} />
          </label>
          <span className="mc-mg-f">Status</span>
          {seg(CUP_STATUS, cup.status, v => onSave(it, 'status', v, cup.status, setC('status')))}
          <p className="mc-mg-linked"><span><b>{cup.teams}</b> teams</span><span><b>{cup.games}</b> games</span><span><b>{cup.played}</b> played</span><span>Host: {cup.club_name}</span></p>
          <div className="mc-mg-acts">
            <a className="mc-pill-btn soft" href={`/${cup.club_slug}/admin/tournaments/${cup.id}`} target="_blank" rel="noopener">Cup admin <ExternalLink size={12} /></a>
            <a className="mc-pill-btn ghost" href={`/${cup.club_slug}/tournaments/${cup.slug || cup.id}`} target="_blank" rel="noopener">Public page <ExternalLink size={12} /></a>
            {club && <button type="button" className="mc-pill-btn ghost" onClick={() => onOpenClub(club)}>Host club panel</button>}
          </div>
        </>}

        {game && <>
          <div className="mc-mg-score">
            <span>{game.home_team_name}</span>
            <input inputMode="numeric" aria-label={`${game.home_team_name} goals`} defaultValue={game.home_score ?? ''} disabled={!canChange || knockout}
              onBlur={e => { const v = e.target.value === '' ? null : Number(e.target.value); if (v !== game.home_score) onSave(it, 'home_score', v, game.home_score, setG('home_score')); }} />
            <b>-</b>
            <input inputMode="numeric" aria-label={`${game.away_team_name} goals`} defaultValue={game.away_score ?? ''} disabled={!canChange || knockout}
              onBlur={e => { const v = e.target.value === '' ? null : Number(e.target.value); if (v !== game.away_score) onSave(it, 'away_score', v, game.away_score, setG('away_score')); }} />
            <span>{game.away_team_name}</span>
          </div>
          {knockout && <p className="mc-muted" style={{ textAlign: 'center' }}>This knockout game feeds the next round, so its score and status change in the cup&apos;s scorer.</p>}
          {!!game.events && <p className="mc-muted" style={{ textAlign: 'center' }}>{plural(game.events, 'event')} logged. The Match feed counts those, so change them in Match Centre too.</p>}
          <span className="mc-mg-f">Status</span>
          {seg(GAME_STATUS, game.status === 'halftime' ? 'live' : game.status, v => onSave(it, 'status', v, game.status, setG('status')), knockout)}
          <label className="mc-mg-f">Kick-off
            <input type="datetime-local" defaultValue={local(game.match_date)} disabled={!canChange}
              onChange={e => { if (!e.target.value) return; const v = new Date(e.target.value).toISOString(); onSave(it, 'match_date', v, game.match_date, setG('match_date')); }} />
          </label>
          {text('venue', game.venue || '', setG('venue'), 'Ground')}
          <div className="mc-mg-acts">
            {game.club_slug && <a className="mc-pill-btn soft" href={`/${game.club_slug}/admin/match-center?match=${game.id}`} target="_blank" rel="noopener">Match Centre <ExternalLink size={12} /></a>}
            {game.club_slug && <a className="mc-pill-btn ghost" href={matchPath(game.club_slug, game)} target="_blank" rel="noopener">Public page <ExternalLink size={12} /></a>}
          </div>
        </>}

        {canChange && (
          <div className="mc-mg-acts" style={{ borderTop: '1px solid var(--mc-line)', paddingTop: 14 }}>
            <button type="button" className="mc-pill-btn danger" onClick={onDelete}><Trash2 size={14} /> Delete</button>
            <button type="button" className="mc-pill-btn ghost" onClick={onClose}>Done</button>
          </div>
        )}
      </div>
    </dialog>
  );
}

const KIND_LABEL: Record<RedFlag['kind'], string> = {
  duplicate_club: 'Duplicate clubs', duplicate_cup: 'Duplicate cups', fake_cup: 'Looks fake or test', test_club: 'Test club',
  copycat: 'Copycat club', odd_score: 'Odd score', spam: 'Spam or links',
};

function Flags({ data, hidden, canChange, clubs, onSelectClub, onEdit, onDelete, onFine, onHideClub }: {
  data: FlagData | null; hidden: Set<string>; canChange: boolean; clubs: PlatformClubItem[];
  onSelectClub: (c: PlatformClubItem) => void; onEdit: (g: Game) => void;
  onDelete: (kind: 'club' | 'cup' | 'game' | 'post', id: string, name: string, extra: string, after?: () => void) => void;
  onFine: (f: RedFlag) => void; onHideClub: (clubId: string, mode: 'hidden' | 'private') => void;
}) {
  const [kind, setKind] = useState<string>('all');
  const [keep, setKeep] = useState<Record<string, string>>({});
  if (!data) return <p className="mc-muted" style={{ padding: 12 }}>Checking every club, cup and game…</p>;
  const open = data.flags.filter(f => !hidden.has(f.key));
  const kinds = [...new Set(open.map(f => f.kind))];
  const shown = open.filter(f => kind === 'all' || f.kind === kind);
  const panel = (id?: string) => clubs.find(c => c.id === id);
  const clubRow = (id: string) => data.clubs.find(c => c.id === id);
  const cupRow = (id: string) => data.cups.find(c => c.id === id);

  return <>
    <div className="mc-mg-chips" role="group" aria-label="Kind of flag">
      <button type="button" aria-pressed={kind === 'all'} onClick={() => setKind('all')}>All {open.length}</button>
      {kinds.map(k => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{KIND_LABEL[k]} {open.filter(f => f.kind === k).length}</button>)}
    </div>
    {shown.length === 0 && <p className="mc-muted" style={{ padding: 18, textAlign: 'center' }}>No red flags right now.</p>}
    {shown.map(f => {
      const records = f.kind === 'duplicate_club' ? (f.clubs || []).filter(id => !hidden.has(id)).map(id => clubRow(id)!).filter(Boolean)
        : f.kind === 'duplicate_cup' ? (f.cups || []).filter(id => !hidden.has(id)).map(id => cupRow(id)!).filter(Boolean) : [];
      // Keep the one with the most games unless the admin picks another
      if (f.kind.startsWith('duplicate') && records.length < 2) return null;
      const best = records.length ? [...records].sort((a, b) => b.games - a.games)[0].id : '';
      const kept = keep[f.key] || best;
      const cup = f.cups?.[0] ? cupRow(f.cups[0]) : undefined;
      const game = f.games?.[0] ? data.games.find(g => g.id === f.games![0]) : undefined;
      const post = f.posts?.[0] ? data.posts.find(p => p.id === f.posts![0]) : undefined;
      const newer = f.kind === 'copycat' ? f.clubs?.[1] : undefined;
      const openId = newer || cup?.club_id || game?.club_id || (f.kind === 'spam' || f.kind === 'test_club' ? f.clubs?.[0] : undefined);
      return (
        <section key={f.key} className="mc-card mc-mg-flag">
          <span className={`mc-flag ${f.strong ? 'bad' : 'warn'}`}>{KIND_LABEL[f.kind]}{f.strong ? ' · check soon' : ''}</span>
          <h3>{f.title}</h3>
          <ul className="mc-mg-signs">
            {f.signs.map(s => <li key={s.name}><b>{s.name}</b><span>{s.seen}</span><small>Rule: {s.rule}</small></li>)}
          </ul>
          {records.length > 1 && (
            <div className="mc-mg-cmp" role="radiogroup" aria-label="Which one to keep">
              {records.map(r => (
                <label key={r.id}>
                  <input type="radio" name={`keep-${f.key}`} checked={kept === r.id} onChange={() => setKeep(k => ({ ...k, [f.key]: r.id }))} />
                  <span style={{ minWidth: 0 }}><b>{'slug' in r && f.kind === 'duplicate_club' ? (r as { slug: string }).slug : r.name}</b>
                    <small>{f.kind === 'duplicate_club' ? `${plural((r as { cups: number }).cups, 'cup')} · ${plural(r.games, 'game')} · ${plural((r as { members: number }).members, 'member')}` : `${(r as Cup).club_name} · ${plural((r as Cup).teams, 'team')} · ${plural(r.games, 'game')}`}</small></span>
                  {kept === r.id && <em>Keep</em>}
                </label>
              ))}
            </div>
          )}
          {canChange && <div className="mc-mg-acts">
            {records.length > 1 && (
              <button type="button" className="mc-pill-btn ok" onClick={() => {
                for (const r of records) if (r.id !== kept) onDelete(f.kind === 'duplicate_club' ? 'club' : 'cup', r.id, r.name, `${plural(r.games, 'game')}`);
              }}>Keep one, delete the others</button>
            )}
            {f.kind === 'fake_cup' && cup && <>
              <button type="button" className="mc-pill-btn soft" onClick={() => onHideClub(cup.club_id, 'hidden')}>Make its club a test club</button>
              <button type="button" className="mc-pill-btn danger" onClick={() => onDelete('cup', cup.id, cup.name, `${plural(cup.games, 'game')}`)}>Delete the cup</button>
            </>}
            {f.kind === 'test_club' && f.clubs?.[0] && <button type="button" className="mc-pill-btn soft" onClick={() => onHideClub(f.clubs![0], 'hidden')}>Mark as test club</button>}
            {f.kind === 'copycat' && newer && <button type="button" className="mc-pill-btn danger" onClick={() => onHideClub(newer, 'private')}>Hide the newer one</button>}
            {f.kind === 'odd_score' && game && <button type="button" className="mc-pill-btn soft" onClick={() => onEdit(game)}>Fix the score</button>}
            {f.kind === 'spam' && post && <button type="button" className="mc-pill-btn danger" onClick={() => onDelete('post', post.id, `"${post.title}"`, '')}>Delete the post</button>}
            {openId && panel(openId) && <button type="button" className="mc-pill-btn ghost" onClick={() => onSelectClub(panel(openId)!)}>Open club panel</button>}
            <button type="button" className="mc-pill-btn ghost" onClick={() => onFine(f)}>{f.kind.startsWith('duplicate') ? 'Not duplicates' : 'Looks fine'}</button>
          </div>}
        </section>
      );
    })}
    <p className="mc-muted" style={{ padding: '4px 6px' }}>Flags only point things out: nothing changes until you act. Deletes from a flag get the same 8-second Undo, and every action goes in the Action log.</p>
  </>;
}
