'use client';

// The tournament admin's draw dialogs: Make the draw (with what isn't ready yet) and putting a late
// team into a group that has no results. On the site's form dialog (native <dialog>: focus trap, Esc).
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardPaste, Shuffle, Layers, Plus } from 'lucide-react';
import type { Match, Tournament, TournamentParticipant } from '@/lib/supabase/types';
import { formatLines } from '@/lib/tournament-overview';
import { fixtureWhenLabel, lateTeamGames, openGroups } from '@/lib/tournament-engine';
import type { DrawCheck } from '@/lib/tournament-draw';
import '@/components/tournament/hosted.css';

export function SheetDialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog ref={ref} className={`form-dialog glass-panel ht-dlg${wide ? ' ht-dlg-wide' : ''}`} aria-labelledby="ht-dlg-title" onClose={onClose}
      onClick={e => { if (e.target === e.currentTarget) ref.current?.close(); }}>
      <h2 id="ht-dlg-title" className="confirm-dialog-title">{title}</h2>
      {children}
    </dialog>
  );
}

const close = (e: React.MouseEvent) => (e.currentTarget.closest('dialog') as HTMLDialogElement | null)?.close();

/**
 * Make the draw, or redo it: the format in plain words, what isn't ready yet (never blocking), and for
 * groups whether to shuffle or keep the host's own groups.
 */
export function MakeDrawDialog({ tournament, participants, checks, games, played, onClose, onDraw, onTeams, onTypeIn }: {
  tournament: Tournament;
  participants: TournamentParticipant[];
  checks: DrawCheck[];
  /** Games already made (a redo) and how many have started or finished */
  games: number;
  played: number;
  onClose: () => void;
  onDraw: (keepGroups: boolean) => void;
  onTeams: () => void;
  /** The organiser has already drawn it: open Type in the draw */
  onTypeIn: () => void;
}) {
  const groups = tournament.format === 'group_knockout';
  const count = Math.max(1, tournament.group_count ?? 1);
  // Keeping groups needs every team in one of the groups, with at least 2 in each
  const letters = 'ABCDEFGH'.slice(0, count).split('');
  const canKeep = groups && participants.every(p => p.group && letters.includes(p.group)) && letters.every(l => participants.filter(p => p.group === l).length >= 2);
  const [pick, setPick] = useState<'app' | 'keep' | 'typed'>('app');
  const keep = pick === 'keep';
  const lines = formatLines(tournament, participants.length).slice(0, groups ? 2 : 1);
  const redo = games > 0;
  const title = played > 0 ? `Delete ${played} result${played === 1 ? '' : 's'} and redo the draw?` : redo ? 'Redo the draw?' : 'Make the draw?';
  return (
    <SheetDialog title={title} onClose={onClose}>
      <p className="ht-dlg-lead">
        {lines.join(' ')}
        {played > 0 ? ` All ${games} games are made again and the ${played} result${played === 1 ? '' : 's'} already in (scores, scorers and cards) are deleted. This can't be undone.`
          : redo ? ` The ${games} games are made again. No results are in yet.` : ''}
      </p>
      {checks.length > 0 && (
        <section className="ht-dlg-sec">
          <h3>{checks.some(c => c.tone === 'warn') ? 'Not ready yet' : 'Ready'}</h3>
          <ul className="ht-chk">
            {checks.map(c => (
              <li key={c.text} data-tone={c.tone}>
                {c.tone === 'ok' ? <CheckCircle2 size={16} aria-hidden="true" /> : <AlertTriangle size={16} aria-hidden="true" />}
                <span>
                  <b>{c.text}</b>{c.names ? `: ${c.names.join(', ')}.` : ''}
                  {c.fix === 'teams' && <> <button type="button" className="ht-chk-fix" onClick={e => { close(e); onTeams(); }}>Remind them</button></>}
                </span>
              </li>
            ))}
          </ul>
          {checks.some(c => c.tone === 'warn') && <p className="ht-dlg-fine">You can still make the draw now.</p>}
        </section>
      )}
      <fieldset className="ht-dlg-sec">
        <legend>Who plays who</legend>
        <div className="ht-opt">
          <label>
            <input type="radio" name="ht-draw-groups" checked={pick === 'app'} onChange={() => setPick('app')} />
            {groups
              ? <span>Shuffle the teams into groups<small>A fair, random draw. Seeded teams are kept apart.</small></span>
              : <span>Make the draw for me<small>The app pairs the teams and works out the times.</small></span>}
          </label>
          {groups && (
            <label>
              <input type="radio" name="ht-draw-groups" checked={keep} disabled={!canKeep} onChange={() => setPick('keep')} />
              <span>Keep the groups I&apos;ve set<small>{canKeep ? 'Uses the groups on the Teams tab.' : `Give every team a group on the Teams tab first, at least 2 in each of the ${count}.`}</small></span>
            </label>
          )}
          <label>
            <input type="radio" name="ht-draw-groups" checked={pick === 'typed'} onChange={() => setPick('typed')} />
            <span>The organiser has already drawn it<small>Type or paste their games and times. We make exactly those games.</small></span>
          </label>
        </div>
      </fieldset>
      <div className="confirm-dialog-actions">
        <button type="button" className="btn btn-secondary" onClick={close} autoFocus={played > 0}>{redo ? 'Cancel' : 'Not yet'}</button>
        <button type="button" className={`btn ${played > 0 && pick !== 'typed' ? 'btn-danger' : 'btn-primary'}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
          onClick={e => { close(e); if (pick === 'typed') onTypeIn(); else onDraw(keep); }}>
          {pick === 'typed' ? <ClipboardPaste size={15} aria-hidden="true" /> : groups ? <Shuffle size={15} aria-hidden="true" /> : <Layers size={15} aria-hidden="true" />}
          <span>{pick === 'typed' ? 'Type in the draw' : played > 0 ? 'Delete results and redo' : redo ? 'Redo the draw' : 'Make the draw'}</span>
        </button>
      </div>
    </SheetDialog>
  );
}

/**
 * A team added after the draw: put it in a group with no results, adding only its own games. A group
 * with results is shown but can't be picked (that needs the whole draw redone, in More).
 */
export function LateTeamDialog({ tournament, team, matches, participants, onClose, onAdd }: {
  tournament: Tournament;
  team: TournamentParticipant;
  matches: Match[];
  /** The tournament's teams, the late one included */
  participants: TournamentParticipant[];
  onClose: () => void;
  onAdd: (group: string, plan: ReturnType<typeof lateTeamGames>) => void;
}) {
  const others = participants.filter(p => p.id !== team.id);
  const groups = openGroups(tournament, matches, others);
  const open = groups.filter(g => !g.played);
  // The smallest open group first: it keeps the groups even
  const [pick, setPick] = useState(() => [...open].sort((a, b) => a.teams - b.teams)[0]?.group ?? null);
  const plan = pick !== null ? lateTeamGames(tournament, matches, others, team, pick) : null;
  const name = (g: string) => (g ? `Group ${g}` : 'the league');
  return (
    <SheetDialog title={`Put ${team.name} in the draw?`} onClose={onClose}>
      <p className="ht-dlg-lead">
        {open.length
          ? `Only ${team.name}'s own games are added. Every other game stays as it is.`
          : `Every group has results, so ${team.name} can only join by redoing the whole draw (More, then Redo the draw).`}
      </p>
      {groups.length > 1 && (
        <fieldset className="ht-dlg-sec">
          <legend>Group</legend>
          <div className="ht-opt">
            {groups.map(g => (
              <label key={g.group}>
                <input type="radio" name="ht-late-group" checked={pick === g.group} disabled={g.played > 0} onChange={() => setPick(g.group)} />
                <span>
                  Group {g.group}, {g.teams} teams
                  <small>{g.played > 0
                    ? `${g.played} game${g.played === 1 ? ' has' : 's have'} results, so a new team can't join without redoing the draw.`
                    : `Adds ${g.teams} game${g.teams === 1 ? '' : 's'} for ${team.name}, nothing else changes.`}</small>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {plan && plan.added.length > 0 && (
        <section className="ht-dlg-sec">
          <h3>New games</h3>
          <ul className="ht-games-new">
            {plan.added.map(m => (
              <li key={m.id}><span>{m.home_team_name} v {m.away_team_name}</span><span>{fixtureWhenLabel(m)}{m.pitch_label ? `, ${m.pitch_label}` : ''}</span></li>
            ))}
          </ul>
          <p className="ht-dlg-fine">
            {plan.moved.length ? `The ${plan.moved.length} knockout game${plan.moved.length === 1 ? '' : 's'} that day move back to make room. ` : ''}
            You can move any game on the run sheet.
          </p>
        </section>
      )}
      <div className="confirm-dialog-actions">
        <button type="button" className="btn btn-secondary" onClick={close}>Not now</button>
        {plan && plan.added.length > 0 && pick !== null && (
          <button type="button" className="btn btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
            onClick={e => { close(e); onAdd(pick, plan); }}>
            <Plus size={15} aria-hidden="true" />
            <span>Add to {name(pick)}</span>
          </button>
        )}
      </div>
    </SheetDialog>
  );
}
