'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import PlayerAvatar from '@/components/PlayerAvatar';
import PopupPanel from '@/components/PopupPanel';
import { getLiveMinute, useNowTick } from '@/lib/match-clock';
import { halfMinutes } from '@/lib/match-length';
import { pitchTime } from '@/lib/match-subs';
import { applySwaps, delayNext, lateCredit, planStep, shareRest, type SubPlan, type SubSwap } from '@/lib/sub-plan';
import type { ClubMember, Match, MatchEvent } from '@/lib/supabase/types';
import { SwapList, firstNames, listNames, stopLabel } from './SubPlanBits';

/**
 * The sub plan while the game is on: who swaps next and when, "Subs made" to log it, and re-sharing the
 * rest when a player is hurt, arrives late, or the coach swaps someone else. Who is really on the pitch
 * always comes from the match log, so a sub logged with the ordinary button is noticed.
 */
export default function SubPlanCard({ match, plan, squad, starters, events, unsent, folded = false, onSave, onSubs }: {
  match: Match;
  plan: SubPlan;
  /** The club's players for this game */
  squad: ClubMember[];
  /** Who kicked off */
  starters: string[];
  /** The club side's own events */
  events: MatchEvent[];
  unsent: boolean;
  /** Touchline mode: one line until it's tapped, so the goal buttons stay in reach */
  folded?: boolean;
  onSave: (plan: SubPlan) => void;
  /** Logs the swaps in the match log */
  onSubs: (swaps: SubSwap[]) => void;
}) {
  useNowTick();
  const [sheet, setSheet] = useState<'out' | 'add' | 'edit' | null>(null);
  const [edits, setEdits] = useState<{ off: string; on: string }[]>([]);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(!folded);

  const half = halfMinutes(match);
  const live = getLiveMinute(match);
  // First-half stoppage time isn't half time yet, so the half-time change waits for the whistle
  const now = match.period === 'first_half' ? Math.min(live, half - 1) : match.period === 'halftime' ? half : Math.max(live, half);

  const byId = new Map(squad.map(p => [p.id, p]));
  const idByName = new Map(squad.map(p => [p.full_name.trim().toLowerCase(), p.id]));
  const name = firstNames(squad.filter(p => plan.players.includes(p.id)));
  const time = pitchTime(starters.map(id => byId.get(id)?.full_name || ''), events, now);
  const on = [...time.on].map(n => idByName.get(n)).filter((id): id is string => !!id);
  const played: Record<string, number> = {};
  for (const [n, m] of Object.entries(time.minutes)) { const id = idByName.get(n); if (id) played[id] = m; }

  const step = planStep(plan, on);
  const current = { ...plan, done: step ?? plan.done };
  const next = step === null ? undefined : plan.changes[step];
  const later = step === null ? [] : plan.changes.slice(step + 1);
  const playing = plan.players.filter(id => !plan.out.includes(id) && byId.has(id));
  const bench = playing.filter(id => !on.includes(id));

  const save = (p: SubPlan) => { onSave(p); setSheet(null); setError(''); };
  // Before the first minute the line-up may still change: whoever is on then is who started
  const reshare = (p: SubPlan) => save({ ...shareRest(p, now, on, played), ...(now <= 1 && !events.some(e => e.event_type === 'sub') ? { starters: on } : {}) });
  const takeOut = (id: string) => reshare({ ...current, out: [...plan.out, id] });
  const add = (id: string) => reshare({
    ...current,
    players: plan.players.includes(id) ? plan.players : [...plan.players, id],
    out: plan.out.filter(x => x !== id),
    credit: { ...plan.credit, [id]: lateCredit(plan, id, played) },
  });
  const made = () => {
    if (!next || step === null) return;
    onSubs(next.swaps);
    save({ ...plan, done: step + 1 });
    setOpen(!folded);
  };
  const openEdit = () => {
    if (!next) return;
    const rows = next.swaps.map(s => ({ off: s.off || '', on: s.on }));
    setEdits(rows.length < Math.min(on.length, bench.length) ? [...rows, { off: '', on: '' }] : rows);
    setError('');
    setSheet('edit');
  };
  const saveEdit = () => {
    if (!next) return;
    const short = on.length < plan.onField;
    const rows = edits.filter(r => r.on || r.off);
    if (rows.some(r => !r.on || (!r.off && !short))) return setError('Pick who goes off and who comes on in each swap, or clear both.');
    const used = rows.flatMap(r => [r.off, r.on]).filter(Boolean);
    if (new Set(used).size !== used.length) return setError('The same player is picked twice.');
    const swaps = rows.map(r => ({ off: r.off || null, on: r.on }));
    const minute = Math.max(next.minute, now);
    // Minutes everyone will have by then, so the changes after this one even things up again
    const by = { ...played };
    for (const id of on) by[id] = (by[id] || 0) + minute - now;
    const rest = shareRest(current, minute, applySwaps(on, swaps), by);
    save({ ...rest, base: on, changes: [...(swaps.length ? [{ minute, swaps }] : []), ...rest.changes] });
  };

  const wait = next ? next.minute - now : 0;
  const atHalf = next?.minute === half;
  const due = !!next && (atHalf ? match.period !== 'first_half' : wait <= 2);
  const title = !next ? (step === null ? 'The plan needs another look' : 'No more changes')
    : atHalf ? (due ? 'Half time change' : 'Change at half time')
    : wait <= 0 ? 'Change now' : `Change in ${wait} minute${wait === 1 ? '' : 's'}`;
  const inGoal = next && atHalf && plan.keepers[1] && plan.keepers[1] !== plan.keepers[0] ? plan.keepers[1] : null;

  const pick = (ids: string[], onPick: (id: string) => void) => (
    <div className="mc-pick-rows">
      {ids.map(id => {
        const p = byId.get(id)!;
        return (
          <button key={id} type="button" className="mc-pick-row" onClick={() => onPick(id)}>
            <span className="mc-pick-av"><PlayerAvatar photoUrl={p.photo_url} name={p.full_name} size={36} /></span>
            <span className="mc-pick-name">{p.full_name}</span>
          </button>
        );
      })}
    </div>
  );
  if (!open) return (
    <button type="button" data-view-ok className={`glass-panel sp-fold${due || step === null ? ' is-due' : ''}`} aria-expanded={false} onClick={() => setOpen(true)}>
      <span><b>{title}</b>{next && <small>{listNames(next.swaps.map(s => name(s.on)))} on</small>}</span>
      <ChevronDown size={18} aria-hidden="true" />
    </button>
  );
  const canAdd = squad.filter(p => !playing.includes(p.id)).map(p => p.id);

  return (
    <section className={`glass-panel sp-card${due || step === null ? ' is-due' : ''}`} aria-labelledby="sp-title">
      <h2 id="sp-title">{title}</h2>
      {due && <span className="sr-only" role="status">{title}</span>}
      {step === null && (
        <>
          <p className="sp-note">Who&apos;s on the pitch doesn&apos;t match the plan any more. Share out the rest of the game from who&apos;s on now.</p>
          <button type="button" className="btn btn-primary sp-go" onClick={() => reshare(current)}>Share out the rest</button>
        </>
      )}
      {step !== null && !next && <p className="sp-note">That was the last change in the plan.</p>}
      {next && (
        <>
          <p className="sp-note">Get {listNames(next.swaps.map(s => name(s.on)))} ready.{inGoal ? ` ${name(inGoal)} goes in goal.` : ''}</p>
          <SwapList swaps={next.swaps} name={name} />
          <button type="button" className={`btn ${due ? 'btn-primary' : 'btn-secondary'} sp-go`} onClick={made}>Subs made</button>
          <div className="sp-two">
            <button type="button" className="btn btn-secondary" onClick={() => {
              const to = now + 2;
              save(delayNext(current, now < half && to > half ? half : Math.max(to, next.minute)));
            }}>In 2 minutes</button>
            <button type="button" className="btn btn-secondary" onClick={openEdit}>Change it</button>
          </div>
        </>
      )}
      {later.length > 0 && (
        <p className="sp-later"><b>After that</b> {later.map(c => `${stopLabel(c.minute, half)}: ${listNames(c.swaps.map(s => name(s.on)))} on.`).join(' ')}</p>
      )}
      <div className="sp-two sp-people">
        <button type="button" className="btn btn-secondary" disabled={!playing.length} onClick={() => setSheet('out')}>Take a player out</button>
        <button type="button" className="btn btn-secondary" disabled={!canAdd.length} onClick={() => setSheet('add')}>Add a player</button>
      </div>
      {folded && <button type="button" data-view-ok className="mc-link-btn" onClick={() => setOpen(false)}>Hide the sub plan</button>}
      {unsent && <p className="sp-note" role="status">Saved on this phone. It goes to the club when the signal is back.</p>}

      {sheet && (
        <div className="mc-sheet-wrap" onClick={() => setSheet(null)}>
          <PopupPanel onClose={() => setSheet(null)} label={sheet === 'edit' ? 'Change these subs' : sheet === 'out' ? 'Take a player out' : 'Add a player'} className="mc-sheet" onClick={e => e.stopPropagation()}>
            <div className="mc-sheet-grab" aria-hidden="true" />
            <div className="mc-sheet-head"><h2>{sheet === 'edit' ? 'Change these subs' : sheet === 'out' ? 'Take a player out' : 'Add a player'}</h2></div>
            {sheet !== 'edit' && (
              <p className="mc-sheet-lead">{sheet === 'out' ? 'For a player who is hurt or going home.' : 'For a player who arrived late or is right to play again.'} The rest of the game is shared out again.</p>
            )}
            {sheet === 'out' && pick([...playing.filter(id => on.includes(id)), ...bench], takeOut)}
            {sheet === 'add' && pick(canAdd, add)}
            {sheet === 'edit' && (
              <>
                {edits.map((r, i) => {
                  const hurt = plan.out.includes(r.off);
                  const set = (v: Partial<typeof r>) => setEdits(edits.map((x, k) => (k === i ? { ...x, ...v } : x)));
                  return (
                    <div key={i} className="sp-edit">
                      <label className="form-group"><span className="form-label">Off</span>
                        <select className="form-select" value={r.off} disabled={hurt} onChange={e => set({ off: e.target.value })}>
                          <option value="">Nobody</option>
                          {on.map(id => <option key={id} value={id}>{byId.get(id)?.full_name}</option>)}
                        </select>
                      </label>
                      <label className="form-group"><span className="form-label">On</span>
                        <select className="form-select" value={r.on} onChange={e => set({ on: e.target.value })}>
                          <option value="">Nobody</option>
                          {bench.map(id => <option key={id} value={id}>{byId.get(id)?.full_name}</option>)}
                        </select>
                      </label>
                    </div>
                  );
                })}
                {error && <p className="mc-sheet-error" role="alert">{error}</p>}
                <p className="mc-sheet-lead">The changes after this one are worked out again to keep it fair.</p>
              </>
            )}
            <div className={sheet === 'edit' ? 'mc-sheet-actions' : 'sp-cancel'}>
              <button type="button" className="btn btn-secondary" onClick={() => setSheet(null)}>Cancel</button>
              {sheet === 'edit' && <button type="button" className="btn btn-primary" onClick={saveEdit}>Save</button>}
            </div>
          </PopupPanel>
        </div>
      )}
    </section>
  );
}
