'use client';

// Games tab, "Edit all": every game as one row, with its day, time, pitch and teams changed in place
// and saved together. Played games are locked. A knockout side comes from a table place or a result,
// or the host picks the team by hand (results then leave it alone). A team or pitch booked twice at the same time is flagged before saving.
import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, Undo2 } from 'lucide-react';
import type { Match, Tournament, TournamentParticipant } from '@/lib/supabase/types';
import { DEFAULT_CREST } from '@/lib/crest';
import { slotName } from '@/lib/tournament-paste';
import { PICKED_SOURCE, compareTournamentMatches, parseGroupSource, parseTournamentDate, tournamentMatchLabel } from '@/lib/tournament-engine';

type Slot = Pick<Match, 'match_date' | 'match_time' | 'pitch_label' | 'home_team_name' | 'away_team_name' | 'home_team_source' | 'away_team_source'>;
const FIELDS: (keyof Slot)[] = ['match_date', 'match_time', 'pitch_label', 'home_team_name', 'away_team_name', 'home_team_source', 'away_team_source'];
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayName = (d: string, long = false) => {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day).toLocaleDateString('en-AU', long ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'short', day: 'numeric', month: 'short' });
};
const clock = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${pad(m || 0)} ${h >= 12 ? 'pm' : 'am'}`;
};
const slotOf = (m: Match): Slot => ({ match_date: m.match_date?.slice(0, 10) || '', match_time: m.match_time?.slice(0, 5) || '', pitch_label: m.pitch_label || '', home_team_name: m.home_team_name, away_team_name: m.away_team_name, home_team_source: m.home_team_source || '', away_team_source: m.away_team_source || '' });

export function EditAllGames({ tournament, matches, participants, onSave }: {
  tournament: Tournament;
  matches: Match[];
  participants: TournamentParticipant[];
  onSave: (changes: ({ id: string } & Partial<Match>)[]) => void;
}) {
  const rows = useMemo(() => [...matches].sort(compareTournamentMatches), [matches]);
  const [draft, setDraft] = useState<Record<string, Slot>>({});
  const cur = (m: Match) => draft[m.id] || slotOf(m);
  const changedFields = (m: Match) => FIELDS.filter(f => (cur(m)[f] || '') !== (slotOf(m)[f] || ''));
  const changed = rows.filter(m => changedFields(m).length > 0);
  const set = (m: Match, f: keyof Slot, v: string) => setDraft(prev => ({ ...prev, [m.id]: { ...cur(m), [f]: v } }));
  // Knockout sides that come from a group table ("1st Group A") can be swapped for another table place
  const places = useMemo(() => {
    const letters = [...new Set(participants.map(p => p.group).filter(Boolean))].sort() as string[];
    const ranks = ['1st', '2nd', '3rd', '4th'].slice(0, Math.max(1, tournament.teams_advancing_per_group ?? 2));
    return ranks.flatMap(r => letters.map(l => `${r} Group ${l}`));
  }, [participants, tournament.teams_advancing_per_group]);
  // A select value is a source ("1st Group A", "Winner M#3") or "team:<name>" for a hand pick
  const setPlace = (m: Match, side: 'home' | 'away', v: string) => setDraft(prev => ({
    ...prev,
    [m.id]: v.startsWith('team:')
      ? { ...cur(m), [`${side}_team_source`]: PICKED_SOURCE, [`${side}_team_name`]: v.slice(5) }
      : { ...cur(m), [`${side}_team_source`]: v, [`${side}_team_name`]: parseGroupSource(v) ? v : 'TBD' },
  }));
  // Where a side's team comes from when it isn't picked: its saved source, else the game that feeds it
  const feedOf = (m: Match, side: 'home' | 'away') => {
    const saved = m[`${side}_team_source`] || '';
    if (saved && saved !== PICKED_SOURCE) return saved;
    const from = rows.find(r => r.next_match_id === m.id && (r.next_match_slot || 'home') === side);
    return from?.tournament_match_number ? `Winner M#${from.tournament_match_number}` : '';
  };
  // Each table place plays once in the knockout, and a picked team once per round
  const sideKey = (m: Match, side: 'home' | 'away') => {
    const src = cur(m)[`${side}_team_source`] || '';
    return src === PICKED_SOURCE ? `${m.tournament_stage}|${cur(m)[`${side}_team_name`]}` : parseGroupSource(src) ? src : '';
  };
  const placeUse = new Map<string, number>();
  for (const m of rows) if ((m.tournament_stage || 'group') !== 'group') for (const side of ['home', 'away'] as const) { const k = sideKey(m, side); if (k) placeUse.set(k, (placeUse.get(k) || 0) + 1); }
  const twice = [...placeUse].filter(([, n]) => n > 1).map(([p]) => p);

  // The cup's days (start to end, two weeks at most) and any day a game is already on
  const days = useMemo(() => {
    const out = new Set<string>();
    const start = parseTournamentDate(tournament.start_date);
    const end = parseTournamentDate(tournament.end_date);
    if (start) {
      for (let i = 0; i < 14; i++) {
        const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
        if (i > 0 && (!end || d > end)) break;
        out.add(ymd(d));
      }
    }
    for (const m of matches) if (m.match_date) out.add(m.match_date.slice(0, 10));
    return [...out].sort();
  }, [tournament.start_date, tournament.end_date, matches]);
  // Pitches in use or set on the cup, and one more so a game can go on a new pitch
  const pitches = useMemo(() => {
    const out = new Set<string>();
    for (let i = 1; i <= Math.max(1, tournament.pitches || 1); i++) out.add(`Pitch ${i}`);
    for (const m of matches) if (m.pitch_label) out.add(m.pitch_label);
    for (const d of Object.values(draft)) if (d.pitch_label) out.add(d.pitch_label);
    const list = [...out].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const numbered = list.map(p => /^Pitch (\d+)$/.exec(p)).filter(Boolean).map(x => +x![1]);
    return { list, extra: `Pitch ${Math.max(0, ...numbered) + 1}` };
  }, [tournament.pitches, matches, draft]);

  // Clashes: a team in two games, or a pitch with two games, at the same day and time
  const clash = useMemo(() => {
    const seen = new Map<string, Match>();
    const out = new Map<string, string>();
    for (const m of rows) {
      if (m.status === 'cancelled') continue;
      const s = cur(m);
      if (!s.match_date || !s.match_time) continue;
      const at = `${s.match_date} ${s.match_time}`;
      const real = m.tournament_stage === 'group' || participants.some(p => p.name === s.home_team_name);
      const keys = [...(real ? [s.home_team_name, s.away_team_name].map(t => `t:${t}`) : []), ...(s.pitch_label ? [`p:${s.pitch_label}`] : [])];
      for (const k of keys) {
        const other = seen.get(`${k}@${at}`);
        if (other && !out.has(m.id)) {
          const o = cur(other);
          const who = k.slice(2);
          const msg = k.startsWith('t:')
            ? `${who} is also playing ${o.home_team_name === who ? o.away_team_name : o.home_team_name} at ${clock(s.match_time)}${o.pitch_label ? ` on ${o.pitch_label}` : ''}. Move one of these games.`
            : `${who} already has ${o.home_team_name} v ${o.away_team_name} at ${clock(s.match_time)}.`;
          out.set(m.id, msg);
          if (!out.has(other.id)) out.set(other.id, '');
        }
        seen.set(`${k}@${at}`, m);
      }
      if (m.tournament_stage === 'group' && s.home_team_name === s.away_team_name) out.set(m.id, `${s.home_team_name} can't play themselves.`);
    }
    return out;
    // cur reads draft
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, draft, participants]);
  const selfPlay = twice.length > 0 || changed.some(m => m.tournament_stage === 'group' && cur(m).home_team_name === cur(m).away_team_name);
  const dupMsg = (p: string) => p.includes('|') ? `${p.split('|')[1]} is picked for more than one game in this round. Pick a different team.` : `${p} is in more than one knockout game. Pick a different table place.`;
  const firstClash = twice.length ? dupMsg(twice[0]) : [...clash.values()].find(Boolean);

  const save = () => {
    const logo = (name: string) => participants.find(p => p.name === name)?.logo_url || DEFAULT_CREST;
    onSave(changed.map(m => {
      const s = cur(m);
      return {
        id: m.id,
        match_date: s.match_date, match_time: s.match_time, pitch_label: s.pitch_label || undefined,
        ...(s.home_team_name !== m.home_team_name ? { home_team_name: s.home_team_name, home_team_logo: logo(s.home_team_name) } : {}),
        ...(s.away_team_name !== m.away_team_name ? { away_team_name: s.away_team_name, away_team_logo: logo(s.away_team_name) } : {}),
        ...(s.home_team_source !== (m.home_team_source || '') ? { home_team_source: s.home_team_source, home_team_logo: s.home_team_source === PICKED_SOURCE ? logo(s.home_team_name) : DEFAULT_CREST } : {}),
        ...(s.away_team_source !== (m.away_team_source || '') ? { away_team_source: s.away_team_source, away_team_logo: s.away_team_source === PICKED_SOURCE ? logo(s.away_team_name) : DEFAULT_CREST } : {}),
      };
    }));
    setDraft({});
  };

  return (
    <div className="ht-ea">
      <div className="ht-ea-table" role="table" aria-label="Every game">
        <div className="ht-ea-row is-head" role="row">
          <span role="columnheader">Day</span><span role="columnheader">Time</span><span role="columnheader">Pitch</span><span role="columnheader">Stage</span>
          <span role="columnheader">Home team</span><span aria-hidden="true" /><span role="columnheader">Away team</span><span aria-hidden="true" />
        </div>
        {rows.map((m, i) => {
          const s = cur(m);
          const ch = changedFields(m);
          const locked = m.status !== 'upcoming';
          const group = (m.tournament_stage || 'group') === 'group';
          const teams = group ? participants.filter(p => !m.tournament_group || `Group ${p.group}` === m.tournament_group) : [];
          const dup = (m.tournament_stage || 'group') !== 'group' ? [sideKey(m, 'home'), sideKey(m, 'away')].find(x => x && twice.includes(x)) : undefined;
          const msg = clash.get(m.id);
          const cls = (f: keyof Slot) => `${ch.includes(f) ? ' is-chg' : ''}${msg !== undefined && (f === 'match_time') ? ' is-clash' : ''}`;
          const stage = [m.tournament_group, tournamentMatchLabel(m)].filter(Boolean).join(', ');
          const header = s.match_date && (i === 0 || cur(rows[i - 1]).match_date !== s.match_date) ? <div className="ht-ea-day" role="row">{dayName(s.match_date, true)}</div> : null;
          const src = (side: 'home_team_name' | 'away_team_name') => side === 'home_team_name' ? 'home' as const : 'away' as const;
          const placeOf = (side: 'home_team_name' | 'away_team_name') => s[`${src(side)}_team_source`] || '';
          // A real team gets its crest beside the box (a select's own list can't show pictures); placeholders a faded default
          const teamSel = (side: 'home_team_name' | 'away_team_name', label: string) => {
            const box = selectFor(side, label);
            if (locked) return box;
            const named = group || placeOf(side) === PICKED_SOURCE;
            const crest = (named && participants.find(p => p.name === s[side])?.logo_url) || DEFAULT_CREST;
            return <span className="ht-ea-team ht-ea-tm"><img src={crest} alt="" width={22} height={22} className={named ? undefined : 'is-slot'} />{box}</span>;
          };
          const selectFor = (side: 'home_team_name' | 'away_team_name', label: string) => (
            !group && !locked ? (() => {
              const feed = feedOf(m, src(side));
              const picked = placeOf(side) === PICKED_SOURCE;
              const value = picked ? `team:${s[side]}` : placeOf(side);
              const tablePlaces = parseGroupSource(feed) || parseGroupSource(placeOf(side));
              return (
                <select className={`ht-group-select ht-ea-team${ch.includes(`${src(side)}_team_source`) || ch.includes(side) ? ' is-chg' : ''}${dup && dup === sideKey(m, src(side)) ? ' is-clash' : ''}`} aria-label={`${label} side, ${stage}`} value={value} onChange={e => setPlace(m, src(side), e.target.value)}>
                  {tablePlaces ? (
                    <optgroup label="Table place">
                      {!picked && !places.includes(placeOf(side)) && <option value={placeOf(side)}>{placeOf(side)}</option>}
                      {places.map(p => <option key={p} value={p}>{p}</option>)}
                    </optgroup>
                  ) : feed ? (
                    <optgroup label="From results"><option value={feed}>{slotName(feed)}</option></optgroup>
                  ) : null}
                  <optgroup label="Pick a team">
                    {picked && !participants.some(t => t.name === s[side]) && <option value={value}>{s[side]}</option>}
                    {participants.map(t => <option key={t.id} value={`team:${t.name}`}>{t.name}</option>)}
                  </optgroup>
                </select>
              );
            })()
            : group && !locked ? (
              <select className={`ht-group-select ht-ea-team${cls(side)}`} aria-label={`${label} team, ${stage}`} value={s[side]} onChange={e => set(m, side, e.target.value)}>
                {!teams.some(t => t.name === s[side]) && <option value={s[side]}>{s[side]}</option>}
                {teams.map(t => <option key={t.id} value={t.name}>{t.name}</option>)}
              </select>
            ) : <span className={`ht-ea-ro${group ? '' : ' is-slot'}`}>{group || placeOf(side) === PICKED_SOURCE ? s[side] : slotName((side === 'home_team_name' ? m.home_team_source : m.away_team_source) || s[side])}</span>
          );
          return (
            <div key={m.id} role="rowgroup">
              {header}
              <div className={`ht-ea-row${locked ? ' is-locked' : ''}`} role="row">
                {locked ? (
                  <>
                    <span className="ht-ea-ro">{s.match_date ? dayName(s.match_date) : ''}</span>
                    <span className="ht-ea-ro">{s.match_time ? clock(s.match_time) : ''}</span>
                    <span className="ht-ea-ro">{s.pitch_label}</span>
                  </>
                ) : (
                  <>
                    <select className={`ht-group-select${cls('match_date')}`} aria-label={`Day, ${stage}`} value={s.match_date} onChange={e => set(m, 'match_date', e.target.value)}>
                      {!s.match_date && <option value="">No day</option>}
                      {days.map(d => <option key={d} value={d}>{dayName(d)}</option>)}
                    </select>
                    <input type="time" className={`form-input ht-ea-time${cls('match_time')}`} aria-label={`Kick-off, ${stage}`} value={s.match_time} step={300} onChange={e => set(m, 'match_time', e.target.value)} />
                    <select className={`ht-group-select${cls('pitch_label')}`} aria-label={`Pitch, ${stage}`} value={s.pitch_label || ''} onChange={e => set(m, 'pitch_label', e.target.value)}>
                      <option value="">No pitch</option>
                      {pitches.list.map(p => <option key={p} value={p}>{p}</option>)}
                      <option value={pitches.extra}>{pitches.extra} (new)</option>
                    </select>
                  </>
                )}
                <span className="ht-ea-stage">{stage}</span>
                {teamSel('home_team_name', 'Home')}
                <span className="ht-ea-v">v</span>
                {teamSel('away_team_name', 'Away')}
                <span className="ht-ea-st">
                  {locked ? <span className="ht-state"><Lock size={12} aria-hidden="true" />{m.status === 'completed' ? `Played ${m.home_score}–${m.away_score}` : 'Under way'}</span>
                    : dup ? <span className="ht-state" data-tone="warn">Picked twice</span>
                    : msg !== undefined ? <span className="ht-state" data-tone="warn">Same time</span>
                    : ch.length ? <span className="ht-state ht-ea-chg">Changed</span>
                    : !group && [placeOf('home_team_name'), placeOf('away_team_name')].includes(PICKED_SOURCE) ? <span className="ht-state" title="Picked by hand: results won't change this team">Picked</span> : null}
                </span>
                {(dup || msg) && <p className="ht-ea-msg"><AlertTriangle size={14} aria-hidden="true" />{dup ? dupMsg(dup) : msg}</p>}
              </div>
            </div>
          );
        })}
      </div>
      {changed.length > 0 && (
        <div className="ht-ea-save" role="status">
          <p><b>{changed.length} {changed.length === 1 ? 'change' : 'changes'}</b> not saved yet
            {firstClash && <small>{clash.size > 2 ? `${Math.floor(clash.size / 2)} need a look. ` : '1 needs a look: '}{firstClash}</small>}</p>
          <div className="ht-ea-acts">
            <button type="button" className="btn btn-secondary" onClick={() => setDraft({})}><Undo2 size={15} aria-hidden="true" />Undo all</button>
            <button type="button" className="btn btn-primary" onClick={save} disabled={selfPlay}>
              <CheckCircle2 size={15} aria-hidden="true" />Save {changed.length} {changed.length === 1 ? 'change' : 'changes'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
