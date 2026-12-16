'use client';

// Awards card in tournament admin, under Player of the Tournament: who won each prize on the cup's Prizes list.
// The names go into the final and round-up write-ups (lib/tournament-writeups.ts). Saved inside tournaments.prizes
// (each prize gains winner/team), so no new column. Winner and runner-up come from the final, so they aren't typed.
import React, { useState } from 'react';
import { Trophy } from 'lucide-react';
import type { Match, MatchEvent, Tournament, TournamentParticipant, TournamentPrize } from '@/lib/supabase/types';
import { getSupabaseClient } from '@/lib/supabase/client';
import { useClub } from '@/lib/club-context';
import { fairPlay } from '@/lib/hosted-tournaments';
import { topScorers, winnerSide } from '@/lib/tournament-stats';

const WINNER = /^(winners?|champions?)$/i;
const RUNNER_UP = /^runners?[- ]?ups?$/i;
const POT = /player of the (tournament|cup)/i;
const TEAM_ONLY = /fair ?play|team/i;

export default function AwardsCard({ tournament, matches, events, participants, onSaved }: {
  tournament: Tournament;
  /** This tournament's games */
  matches: Match[];
  events: MatchEvent[];
  participants: TournamentParticipant[];
  onSaved: (updates: Partial<Tournament>) => void;
}) {
  const { getTournamentStandings } = useClub();
  const prizes = (tournament.prizes ?? []).filter(p => p?.label?.trim() && p?.prize?.trim());
  const [rows, setRows] = useState<TournamentPrize[]>(() => prizes.map(p => ({ ...p })));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!prizes.length) return null;

  const final = matches.find(m => m.tournament_stage === 'final' && m.status === 'completed');
  const side = final ? winnerSide(final) : null;
  const table = final ? [] : getTournamentStandings(tournament.id);
  const champ = final ? (side === 'away' ? final.away_team_name : side === 'home' ? final.home_team_name : '') : table[0]?.name || '';
  const second = final ? (side === 'away' ? final.home_team_name : side === 'home' ? final.away_team_name : '') : table[1]?.name || '';
  const from = final ? 'from the final' : 'top of the table';

  const done = matches.filter(m => m.status === 'completed');
  const top = topScorers(done, events)[0];
  const cards = events.some(e => e.event_type === 'yellow_card' || e.event_type === 'red_card');
  const fair = cards ? fairPlay(done, events, participants).table[0] : undefined;
  const hintFor = (label: string) => /scorer/i.test(label)
    ? (top ? `Top scorer from the games: ${top.name} (${top.team}), ${top.goals} goal${top.goals === 1 ? '' : 's'}.` : "No goals with scorers were logged in this cup, so there's no top scorer to suggest.")
    : /fair ?play/i.test(label) ? (fair ? `Fewest card points: ${fair.team} (${fair.points}).` : 'No cards were logged, so every team is level on fair play.') : '';

  const set = (i: number, patch: Partial<TournamentPrize>) => setRows(list => list.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const save = async () => {
    const client = getSupabaseClient();
    if (!client) return setMsg({ ok: false, text: 'Saving is not available right now.' });
    // Rebuild from the saved list so prizes edited elsewhere since this card opened keep their wording
    const next: TournamentPrize[] = (tournament.prizes ?? []).map(p => {
      const r = rows.find(x => x.label === p.label && x.prize === p.prize);
      const winner = r?.winner?.trim().slice(0, 120) || undefined;
      const team = r?.team?.trim().slice(0, 120) || undefined;
      return { label: p.label, prize: p.prize, ...(winner ? { winner } : {}), ...(team ? { team } : {}) };
    });
    setSaving(true);
    setMsg(null);
    const { error } = await client.from('tournaments').update({ prizes: next }).eq('id', tournament.id);
    setSaving(false);
    if (error) return setMsg({ ok: false, text: `Could not save the awards: ${error.message}` });
    onSaved({ prizes: next });
    setMsg({ ok: true, text: 'Saved. The names are in the final and round-up write-ups.' });
  };

  const teamSelect = (i: number, r: TournamentPrize, label: string) => (
    <select className="form-select" aria-label={`${label}: team`} value={r.team || ''} onChange={e => set(i, { team: e.target.value })}>
      <option value="">Team</option>
      {participants.map(p => <option key={p.id} value={p.name}>{p.name}</option>)}
    </select>
  );

  return (
    <section className="ht-awards" aria-labelledby="ht-awards-h">
      <h2 id="ht-awards-h"><Trophy size={18} aria-hidden="true" /> Awards</h2>
      <p>Who won each prize. Names show in the final and round-up write-ups once you save. Leave a box empty to keep that award out.</p>
      {rows.map((r, i) => {
        const label = r.label.trim();
        const auto = WINNER.test(label) ? champ : RUNNER_UP.test(label) ? second : '';
        const hint = hintFor(label);
        return (
          <div key={i} className="ht-awards-row">
            <div><b>{label}</b><small>{r.prize}</small></div>
            {WINNER.test(label) || RUNNER_UP.test(label) ? (
              <div className="ht-awards-auto">{auto || 'Not decided yet'} {auto && <small>({from})</small>}</div>
            ) : POT.test(label) ? (
              <div className="ht-awards-auto">Set in the Player of the Tournament card above</div>
            ) : TEAM_ONLY.test(label) && !/scorer|player|keeper|defender|midfielder/i.test(label) ? (
              <>{teamSelect(i, r, label)}<span /></>
            ) : (
              <>
                <input className="form-input" aria-label={`${label}: won by`} placeholder="Player name" maxLength={120} value={r.winner || ''} onChange={e => set(i, { winner: e.target.value })} />
                {teamSelect(i, r, label)}
              </>
            )}
            {hint && <p className="ht-awards-hint">{hint}</p>}
          </div>
        );
      })}
      <div className="ht-awards-actions">
        {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'text-secondary' : undefined} style={msg.ok ? undefined : { color: 'var(--c-red)' }}>{msg.text}</p>}
        <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save awards'}</button>
      </div>
    </section>
  );
}
