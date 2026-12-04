'use client';

import React, { use, useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Pause, Play, Radio, RefreshCw, Square, Undo2 } from 'lucide-react';
import '@/components/tournament/hosted.css';

interface ScorerMatch {
  id: string;
  home_team_name: string;
  away_team_name: string;
  home_score: number;
  away_score: number;
  status: string;
  period?: string | null;
  current_minute?: number | null;
  match_date?: string | null;
  match_time?: string | null;
  pitch_label?: string | null;
  tournament_stage?: string | null;
  tournament_group?: string | null;
}

interface ScorerPayload {
  link: { label: string; pitch_label: string | null; expires_at: string };
  tournament: { id: string; name: string; venue?: string | null };
  club: { id: string; name: string; slug: string; primary_color?: string | null };
  matches: ScorerMatch[];
  /** Players who can be named as a scorer, by team name (missing on an older server) */
  squads?: Record<string, { name: string; number: number | null }[]>;
}

/**
 * Delegated Pitch Scorer / Referee Phone UI (/[clubSlug]/score/[scorerKey]).
 * Zero-distraction touchline scoring screen scoped strictly to the assigned pitch/tournament.
 */
export default function PitchScorerPage({
  params,
}: {
  params: Promise<{ clubSlug: string; scorerKey: string }>;
}) {
  const { scorerKey } = use(params);
  const [data, setData] = useState<ScorerPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  // After a goal: who scored, for the goal just logged
  const [who, setWho] = useState<{ matchId: string; side: 'home' | 'away'; eventId: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/tournament-scorer?k=${encodeURIComponent(scorerKey)}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'This scorer link is not active.');
        return;
      }
      setData(json);
      setError(null);
      setActiveId(prev => {
        if (prev && json.matches.some((m: ScorerMatch) => m.id === prev)) return prev;
        const firstLive = json.matches.find((m: ScorerMatch) => m.status === 'live' || m.status === 'halftime');
        const firstUp = json.matches.find((m: ScorerMatch) => m.status === 'upcoming');
        return firstLive?.id || firstUp?.id || json.matches[0]?.id || null;
      });
    } catch {
      setError('Could not connect. Check your mobile signal and retry.');
    }
  }, [scorerKey]);

  useEffect(() => {
    load();
    const id = setInterval(load, 20000);
    return () => clearInterval(id);
  }, [load]);

  const act = async (matchId: string, action: string, side?: 'home' | 'away', extra?: Record<string, unknown>) => {
    setBusy(true);
    try {
      const res = await fetch('/api/tournament-scorer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ k: scorerKey, matchId, action, side, ...extra }),
      });
      const json = await res.json();
      if (!res.ok) {
        setToast(json.error || 'Update failed.');
        setTimeout(() => setToast(null), 3500);
        return;
      }
      if (json.match) {
        setData(prev => prev ? {
          ...prev,
          matches: prev.matches.map(m => (m.id === matchId ? json.match : m)),
        } : prev);
      }
      const team = json.match && side ? (side === 'home' ? json.match.home_team_name : json.match.away_team_name) : '';
      if (action === 'goal' && side && json.eventId && data?.squads?.[team]?.length) setWho({ matchId, side, eventId: json.eventId });
      else if (action !== 'name_goal') setWho(null);
      setToast(action === 'goal' && json.match ? `Goal saved, ${json.match.home_score}–${json.match.away_score}` : action === 'name_goal' ? 'Scorer saved' : 'Synced');
      setTimeout(() => setToast(null), 1600);
    } catch {
      setToast('Network error — try again.');
      setTimeout(() => setToast(null), 3000);
    } finally {
      setBusy(false);
    }
  };

  if (error) {
    return (
      <div className="ps-shell" data-theme="dark">
        <div className="ps-card ps-center">
          <h1>Pitch Scorer</h1>
          <p>{error}</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="ps-shell" data-theme="dark">
        <div className="ps-card ps-center">
          <p>Loading pitch games…</p>
        </div>
      </div>
    );
  }

  const current = data.matches.find(m => m.id === activeId) || data.matches[0];

  return (
    <div className="ps-shell" data-theme="dark">
      <div className="ps-wrap">
        <header className="ps-head">
          <div>
            <span className="ps-eyebrow">
              {data.link.label}{data.link.pitch_label ? ` · ${data.link.pitch_label}` : ''} · Matchday Scorer
            </span>
            <h1>{data.tournament.name}</h1>
          </div>
          <button type="button" className="ps-refresh" onClick={load} aria-label="Refresh">
            <RefreshCw size={15} aria-hidden="true" />
          </button>
        </header>

        {toast && (
          <div className="ps-toast" role="status">
            <CheckCircle2 size={14} aria-hidden="true" />
            <span>{toast}</span>
          </div>
        )}

        {current ? (
          <section className="ps-board" aria-label="Active match controls">
            <div className="ps-board-meta">
              <span>{current.pitch_label || 'Pitch'}{current.tournament_group ? ` · ${current.tournament_group}` : ''}</span>
              <span className={`ps-status is-${current.status}`}>
                {current.status === 'live' ? <><Radio size={12} aria-hidden="true" /> LIVE</> : current.status === 'halftime' ? 'HALF-TIME' : current.status === 'completed' ? 'FULL-TIME' : current.match_time || 'UPCOMING'}
              </span>
            </div>

            <div className="ps-score-grid">
              <div className="ps-side">
                <span className="ps-team">{current.home_team_name}</span>
                <strong className="ps-num">{current.home_score ?? 0}</strong>
              </div>
              <span className="ps-dash">–</span>
              <div className="ps-side">
                <span className="ps-team">{current.away_team_name}</span>
                <strong className="ps-num">{current.away_score ?? 0}</strong>
              </div>
            </div>

            {current.status === 'upcoming' ? (
              <button type="button" disabled={busy} className="ps-btn ps-btn-kick" onClick={() => act(current.id, 'kickoff')}>
                <Play size={18} aria-hidden="true" />
                <span>Kick Off Match</span>
              </button>
            ) : who && who.matchId === current.id ? (() => {
              const team = who.side === 'home' ? current.home_team_name : current.away_team_name;
              const other = who.side === 'home' ? current.away_team_name : current.home_team_name;
              const name = async (scorerName: string, ownGoal = false) => {
                await act(current.id, 'name_goal', who.side, { eventId: who.eventId, scorerName, ownGoal });
                setWho(null);
              };
              return (
                <div className="ps-who" role="group" aria-labelledby="ps-who-title">
                  <h2 id="ps-who-title">Who scored for {team}?<small>The goal is in. Tap the scorer, or Don&apos;t know.</small></h2>
                  <div className="ps-who-grid">
                    {(data.squads?.[team] || []).map(p => (
                      <button key={`${p.number}-${p.name}`} type="button" disabled={busy} onClick={() => name(p.name)}>
                        <b>{p.number ?? '–'}</b><span>{p.name}</span>
                      </button>
                    ))}
                    <button type="button" disabled={busy} className="is-og" onClick={() => name('', true)}>Own goal by {other}</button>
                  </div>
                  <div className="ps-who-foot">
                    <button type="button" disabled={busy} className="ps-btn-sm" onClick={() => act(current.id, 'undo_goal', who.side)}>
                      <Undo2 size={13} aria-hidden="true" /> Undo goal
                    </button>
                    <button type="button" disabled={busy} className="ps-btn-sm" onClick={() => setWho(null)}>Don&apos;t know</button>
                  </div>
                </div>
              );
            })() : current.status !== 'completed' ? (
              <>
                <div className="ps-goal-row">
                  <button type="button" disabled={busy} className="ps-btn ps-btn-home" onClick={() => act(current.id, 'goal', 'home')}>
                    +1 {current.home_team_name}
                  </button>
                  <button type="button" disabled={busy} className="ps-btn ps-btn-away" onClick={() => act(current.id, 'goal', 'away')}>
                    +1 {current.away_team_name}
                  </button>
                </div>
                <div className="ps-sub-row">
                  <button type="button" disabled={busy || (current.home_score ?? 0) === 0} className="ps-btn-sm" onClick={() => act(current.id, 'undo_goal', 'home')}>
                    <Undo2 size={13} aria-hidden="true" /> -1 Home
                  </button>
                  <button type="button" disabled={busy || (current.away_score ?? 0) === 0} className="ps-btn-sm" onClick={() => act(current.id, 'undo_goal', 'away')}>
                    <Undo2 size={13} aria-hidden="true" /> -1 Away
                  </button>
                </div>
                <div className="ps-state-row">
                  {current.status === 'halftime' ? (
                    <button type="button" disabled={busy} className="ps-btn-sm" onClick={() => act(current.id, 'resume')}>
                      <Play size={14} aria-hidden="true" /> Start 2nd Half
                    </button>
                  ) : (
                    <button type="button" disabled={busy} className="ps-btn-sm" onClick={() => act(current.id, 'halftime')}>
                      <Pause size={14} aria-hidden="true" /> Half-time
                    </button>
                  )}
                  <button type="button" disabled={busy} className="ps-btn-sm is-danger" onClick={() => act(current.id, 'fulltime')}>
                    <Square size={14} aria-hidden="true" /> Full-time
                  </button>
                </div>
              </>
            ) : (
              <div className="ps-done-note">Full-time score saved. Pick the next game below.</div>
            )}
          </section>
        ) : (
          <div className="ps-card ps-center">
            <p>No fixtures assigned to this pitch yet.</p>
          </div>
        )}

        {/* Pitch Game Switcher */}
        <section className="ps-list" aria-label="Assigned pitch games">
          <h2>Assigned Games ({data.matches.length})</h2>
          <ul>
            {data.matches.map(m => (
              <li key={m.id}>
                <button
                  type="button"
                  className={`ps-row${current?.id === m.id ? ' is-picked' : ''}`}
                  onClick={() => setActiveId(m.id)}
                >
                  <span className="ps-row-teams">
                    <b>{m.home_team_name}</b> v <b>{m.away_team_name}</b>
                  </span>
                  <span className="ps-row-right">
                    {m.status === 'upcoming' ? (m.match_time || 'Upcoming') : `${m.home_score ?? 0}–${m.away_score ?? 0} ${m.status === 'live' ? 'LIVE' : m.status === 'halftime' ? 'HT' : 'FT'}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
