'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import LocalTime from '@/components/LocalTime';
import { SwapList, firstNames, listNames, stopLabel } from '@/components/admin/SubPlanBits';
import { useClub } from '@/lib/club-context';
import { clubTimeZone } from '@/lib/dates';
import { kickoffIso } from '@/lib/fixtures';
import { halfMinutes } from '@/lib/match-length';
import type { KeeperMode } from '@/lib/playing-time';
import { makePlan, planSpells, spellMinutes, type SubPlan } from '@/lib/sub-plan';
import { isPlayerMember } from '@/lib/supabase/types';
import { squadForMatch, teamOfMatch } from '@/lib/teams';
import { clubSidePlayers } from '@/lib/tournament-engine';
import { useSubPlan } from '@/lib/use-sub-plan';

const ANSWER = { available: 'Said in', maybe: 'Maybe', unavailable: 'Said out', pending: 'No answer' } as const;
/** The parts of a plan the coach sees, to tell whether the one on screen is the one saved */
const gist = (p: SubPlan | null) => p && JSON.stringify([p.onField, p.half, p.keepers, [...p.starters].sort(), p.changes.map(c => [c.minute, c.swaps.map(s => [s.off, s.on])])]);

/** Lineup workbench > Sub plan: who starts and who swaps when, so every player gets a fair share of the game */
export default function SubPlanPage({ params, searchParams }: {
  params: Promise<{ clubSlug: string }>;
  searchParams: Promise<{ match?: string }>;
}) {
  const { clubSlug } = use(params);
  const { match: matchId } = use(searchParams);
  const { clubs, selectClubBySlug, matches, members, clubTeams, clubTeamMembers, tournamentParticipants, internalTeams, draftLineups, getMatchAvailabilities, syncStatus } = useClub();
  const club = selectClubBySlug(clubSlug) || clubs[0];
  const match = matches.find(m => m.id === matchId && m.club_id === club.id);
  const { ready, plan: saved, save, unsent } = useSubPlan(club.id, match?.id);
  // What the coach has changed on this screen; until then it follows the saved plan, the answers and the line-up
  const [picked, setPicked] = useState<{ players?: string[]; mode?: KeeperMode; first?: string; second?: string }>({});
  const [openSquad, setOpenSquad] = useState(false);
  const [failed, setFailed] = useState(false);

  const back = `/${club.slug}/admin/lineup/draft${match ? `?match=${match.id}` : ''}`;
  const squadAll = match ? squadForMatch(members.filter(m => m.club_id === club.id && isPlayerMember(m)), match, clubTeams, clubTeamMembers) : [];
  const sides = match ? (['home', 'away'] as const).map(side => ({ side, players: clubSidePlayers(match, side, squadAll, tournamentParticipants, internalTeams) })).filter(s => s.players) : [];
  const problem = !match ? (syncStatus.phase === 'loading' ? 'Loading the game…' : 'Open Sub plan from a game in the Lineup workbench or Match Centre.')
    : sides.length !== 1 ? 'A sub plan is for a game with one of your teams in it. This one has both sides, or neither.'
    : match.status !== 'upcoming' ? 'This game has kicked off. Follow and change the plan in Match Centre.'
    : !ready ? 'Loading the sub plan…' : null;
  if (!match || problem) {
    return (
      <div className="roll-page">
        <div className="admin-head"><div><h1>Sub plan</h1></div></div>
        <div className="admin-panel admin-empty">
          <p role="status">{problem}</p>
          <Link href={match && match.status !== 'upcoming' ? `/${club.slug}/admin/match-center?match=${match.id}` : back} className="btn btn-secondary btn-sm">{match && match.status !== 'upcoming' ? 'Match Centre' : 'Lineup workbench'}</Link>
        </div>
      </div>
    );
  }

  const { side, players } = sides[0];
  const squad = [...players!].sort((a, b) => a.full_name.localeCompare(b.full_name));
  const inSquad = (ids: (string | null | undefined)[]) => ids.filter((id): id is string => !!id && squad.some(p => p.id === id));
  const answers = new Map(getMatchAvailabilities(match.id).map(a => [a.member_id, a.status]));
  const saidIn = squad.filter(p => answers.get(p.id) === 'available').map(p => p.id);
  const format = match.match_format || '11v11';
  const onField = parseInt(format, 10);
  const half = halfMinutes(match);

  // The published line-up starts; a draft one does until it's published
  const publishedLineup = match[`${side}_lineup_coords`] || [];
  const coords = publishedLineup.length ? publishedLineup : draftLineups.find(d => d.match_id === match.id)?.lineup_coords || [];
  const lineup = inSquad(coords.map(c => c.member_id));

  const today = inSquad(picked.players ?? (saved ? saved.players : saidIn.length ? [...new Set([...saidIn, ...lineup])] : squad.map(p => p.id)));
  const missing = lineup.filter(id => !today.includes(id));
  const usualKeeper = [coords.find(c => c.position === 'GK')?.member_id, squad.find(p => p.player_position === 'GK' && today.includes(p.id))?.id, today[0]].find(id => !!id && today.includes(id)) || null;
  // 4v4 games have no goalkeeper
  const mode = picked.mode ?? saved?.keeper ?? (onField === 4 ? 'rolling' : 'fixed');
  const keep = (id: string | null | undefined, other: string | null) => (id && today.includes(id) ? id : other);
  const first = keep(picked.first ?? saved?.keepers[0], usualKeeper);
  const second = keep(picked.second ?? (saved?.keeper === 'per-period' ? saved.keepers[1] : null), today.find(id => id !== first) || null);

  const { plan, error } = makePlan({ players: today, lineup, onField, half, keeper: mode, keepers: [first, second] });
  const name = firstNames(squad);
  const spells = plan ? planSpells(plan) : {};
  const shared = plan ? plan.players.filter(id => !(plan.keepers[0] === id && plan.keepers[1] === id)).map(id => spellMinutes(spells[id])) : [];
  const about = Math.round(shared.reduce((a, b) => a + b, 0) / (shared.length || 1));
  const swapCount = plan ? plan.changes.reduce((n, c) => n + c.swaps.length, 0) : 0;
  const inUse = !!plan && gist(plan) === gist(saved);
  const keeperText = !plan || mode === 'rolling' ? '' : mode === 'fixed' ? ` ${name(first)} stays in goal.` : ` ${name(first)} is in goal first, then ${name(second)}.`;
  const team = teamOfMatch(match, clubTeams);

  const toggle = (id: string) => setPicked(p => ({ ...p, players: today.includes(id) ? today.filter(x => x !== id) : [...today, id] }));
  const use_ = async () => { if (plan) setFailed(!(await save(plan))); };

  const keeperPicker = (label: string, value: string | null, set: (id: string) => void) => (
    <label className="form-group"><span className="form-label">{label}</span>
      <select className="form-select" value={value || ''} onChange={e => set(e.target.value)}>
        {today.map(id => <option key={id} value={id}>{squad.find(p => p.id === id)?.full_name}</option>)}
      </select>
    </label>
  );

  return (
    <div className="roll-page">
      <Link href={back} className="rv-crumb safety-back"><ArrowLeft size={14} aria-hidden="true" /> Lineup workbench</Link>
      <h1>Sub plan</h1>
      <p className="roll-when">
        {match.home_team_name} v {match.away_team_name}. <LocalTime value={kickoffIso(match, clubTimeZone(club))} format="both" options={{ weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }} />. {format}, two {half} minute halves
      </p>

      <div className="glass-panel sp-panel" role="status">
        {plan ? (
          <>
            <p className="sp-big">{swapCount ? `About ${about} minutes each` : 'Everyone plays the whole game'}</p>
            <p className="sp-note">
              {today.length} players.{keeperText} {swapCount ? `${swapCount} change${swapCount === 1 ? '' : 's'} at ${plan.changes.length} stop${plan.changes.length === 1 ? '' : 's'}.` : 'There is nobody on the bench to swap.'}
            </p>
          </>
        ) : <p className="sp-note">{error}</p>}
      </div>

      <div className="sp-pair">
        <label className="form-group"><span className="form-label">Goalkeeper</span>
          <select className="form-select" value={mode} onChange={e => setPicked(p => ({ ...p, mode: e.target.value as KeeperMode }))}>
            <option value="fixed">{first ? `${name(first)} all game` : 'One player all game'}</option>
            <option value="per-period">Swap at half time</option>
            <option value="rolling">{onField === 4 ? 'No goalkeeper' : 'Everyone takes a turn'}</option>
          </select>
        </label>
        <div className="form-group"><span className="form-label" id="sp-today">Playing today</span>
          <button type="button" data-view-ok className="form-select sp-today" aria-labelledby="sp-today sp-today-n" aria-expanded={openSquad} onClick={() => setOpenSquad(v => !v)}><span id="sp-today-n">{today.length} players</span></button>
        </div>
        {mode !== 'rolling' && keeperPicker(mode === 'fixed' ? 'In goal' : 'In goal first half', first, id => setPicked(p => ({ ...p, first: id })))}
        {mode === 'per-period' && keeperPicker('In goal second half', second, id => setPicked(p => ({ ...p, second: id })))}
      </div>
      {openSquad && (
        <ul className="glass-panel sp-panel sp-squad">
          {squad.map(p => (
            <li key={p.id}><label>
              <input type="checkbox" checked={today.includes(p.id)} onChange={() => toggle(p.id)} />
              <span>{p.full_name}<small>{ANSWER[answers.get(p.id) || 'pending']}</small></span>
            </label></li>
          ))}
        </ul>
      )}
      {missing.length > 0 && (
        <p className="sp-warn">{listNames(missing.map(name))} {missing.length === 1 ? 'is' : 'are'} in the line-up but not playing today. <Link href={back}>Change the line-up</Link></p>
      )}

      {plan && (
        <>
          {swapCount > 0 && (
            <div className="glass-panel sp-panel">
              <div className="sp-when"><h2>Starting</h2><small>{plan.starters.length} players</small></div>
              <p className="sp-start">{listNames(plan.starters.map(name))}</p>
            </div>
          )}
          {plan.changes.map(c => (
            <div key={c.minute} className="glass-panel sp-panel">
              <div className="sp-when"><h2>{stopLabel(c.minute, half)}</h2><small>{c.swaps.length} change{c.swaps.length === 1 ? '' : 's'}</small></div>
              <SwapList swaps={c.swaps} name={name} />
              {c.minute === half && mode === 'per-period' && first !== second && <p className="sp-note">{name(second)} goes in goal.</p>}
            </div>
          ))}
          <div className="glass-panel sp-panel">
            <h2>Minutes in this plan</h2>
            <ul className="sp-bars">
              {squad.filter(p => today.includes(p.id)).map(p => (
                <li key={p.id}>
                  <span>{p.full_name}</span>
                  <span className="sp-track" aria-hidden="true">
                    {(spells[p.id] || []).map(([a, b]) => <i key={a} style={{ left: `${(a / half) * 50}%`, width: `${((b - a) / half) * 50}%` }} />)}
                    <u />
                  </span>
                  <b>{spellMinutes(spells[p.id])} min</b>
                </li>
              ))}
            </ul>
          </div>
          {inUse && !unsent ? (
            <div className="glass-panel sp-panel sp-used" role="status">
              <p><CheckCircle2 size={18} aria-hidden="true" /> This plan is ready for the game. Match Centre tells you when each change is due.</p>
              <Link href={`/${club.slug}/admin/match-center?match=${match.id}`} className="btn btn-secondary">Match Centre</Link>
            </div>
          ) : (
            <button type="button" className="btn btn-primary sp-go" onClick={() => void use_()}>Use this plan</button>
          )}
          {failed && <p className="sp-warn" role="alert">That didn&apos;t save. Check your connection and that your role can edit line-ups, then try again.</p>}
        </>
      )}
      {team && <p className="roll-foot"><Link href={`/${club.slug}/admin/lineup/game-time?team=${team.id}`}>{team.name} game time this season</Link></p>}
    </div>
  );
}
