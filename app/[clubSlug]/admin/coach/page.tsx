'use client';

import { use, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useClub } from '@/lib/club-context';
import { useAuth } from '@/lib/auth-context';
import { getSupabaseClient } from '@/lib/supabase/client';
import { DATE_LOCALE } from '@/lib/dates';
import { kickoff } from '@/lib/fixtures';
import { fixtureLabel } from '@/lib/fixture-label';
import { clubTeamsOf, squadForMatch } from '@/lib/teams';
import { isPlayerMember } from '@/lib/supabase/types';
import { answers, nextGame, nextTraining, recentGames, recentTraining } from '@/lib/coach-home';
import { cleanPlan, plannedText } from '@/lib/session-plan';
import { usePlaybook } from '@/lib/use-playbook';

const TEAM_KEY = 'itsfootball_coach_team';
const when = (ms: number) => new Date(ms).toLocaleString(DATE_LOCALE, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

interface Todo { key: string; text: string; href: string; act: string }

/**
 * Admin > Coach area > Coach home: one team's next game and next training, with the buttons a coach needs for
 * each, and what is still to do after the last ones. Each part shows only to those whose roles cover it.
 */
export default function CoachHomePage({ params }: { params: Promise<{ clubSlug: string }> }) {
  const { clubSlug } = use(params);
  const { clubs, selectClubBySlug, matches, events, members, availabilities, clubTeams, clubTeamMembers, tournamentParticipants, syncStatus } = useClub();
  const { can, user } = useAuth();
  const club = selectClubBySlug(clubSlug) || clubs[0];
  const base = `/${club.slug}/admin`;
  const canLineup = can(club.id, 'lineup');
  const canAvail = can(club.id, 'availability');
  const canEvents = can(club.id, 'events');
  const canReview = canLineup || can(club.id, 'match-center');

  // "Now" and the times are the viewer's own, so nothing dated is drawn until the browser has the page
  const [now, setNow] = useState(0);
  useEffect(() => setNow(Date.now()), []);

  // The teams this person coaches (a staff role on the team), or every team when they coach none
  const allTeams = clubTeamsOf(clubTeams, club.id);
  const mine = useMemo(() => {
    const me = new Set(members.filter(m => m.club_id === club.id && user?.id && m.user_id === user.id).map(m => m.id));
    const ids = new Set(clubTeamMembers.filter(r => me.has(r.member_id) && r.team_role !== 'player' && r.is_active !== false).map(r => r.team_id));
    return allTeams.filter(t => ids.has(t.id));
  }, [members, clubTeamMembers, allTeams, club.id, user?.id]);
  const teams = mine.length ? mine : allTeams;
  const [teamPick, setTeamPick] = useState('');
  useEffect(() => { try { setTeamPick(localStorage.getItem(TEAM_KEY) || ''); } catch { /* storage off */ } }, []);
  const team = teams.find(t => t.id === teamPick) || teams[0];
  const pickTeam = (id: string) => { setTeamPick(id); try { localStorage.setItem(TEAM_KEY, id); } catch { /* storage off */ } };

  // Cup games count only where the club itself plays, never the other teams' games in a cup it hosts
  const cup = useMemo(() => ({ participants: tournamentParticipants, clubName: club.name }), [tournamentParticipants, club.name]);
  const game = now ? nextGame(matches, club.id, team, allTeams, now, cup) : undefined;
  const training = now ? nextTraining(events, club.id, team, now) : undefined;
  const pastGames = useMemo(() => (now ? recentGames(matches, club.id, team, allTeams, now, cup) : []), [matches, club.id, team, allTeams, now, cup]);
  const pastTraining = useMemo(() => (now ? recentTraining(events, club.id, team, now) : []), [events, club.id, team, now]);
  const squadIds = useMemo(() => {
    if (!game) return [];
    const players = members.filter(m => m.club_id === club.id && isPlayerMember(m) && m.status === 'active');
    return squadForMatch(players, game, clubTeams, clubTeamMembers).map(p => p.id);
  }, [game, members, club.id, clubTeams, clubTeamMembers]);
  const said = game ? answers(squadIds, availabilities, game.id) : null;

  // What the club's own tables say: the session plan, the reviews written, the notes sent. Each one that
  // can't be read (no table yet, no access) just leaves its to-dos out.
  const [plan, setPlan] = useState<string | null | undefined>(undefined);
  const [reviewed, setReviewed] = useState<Set<string> | null>(null);
  const [noted, setNoted] = useState<Set<string> | null>(null);
  const [partial, setPartial] = useState(false);
  const pastKey = [...pastGames.map(m => m.id), ...pastTraining.map(e => e.id)].join();
  useEffect(() => {
    const db = getSupabaseClient();
    if (!db || !now) return;
    let live = true;
    setPartial(false);
    if (training && canEvents) {
      setPlan(undefined);
      void db.from('session_plans').select('plan').eq('event_id', training.id).maybeSingle().then(({ data, error }) => {
        if (!live) return;
        if (error) { setPlan(null); setPartial(true); return; }
        const p = cleanPlan(data?.plan);
        setPlan(p ? plannedText(p, training) : '');
      });
    }
    const gameIds = pastGames.map(m => m.id), sessionIds = pastTraining.map(e => e.id);
    if (canReview && gameIds.length) {
      void db.from('match_reviews').select('match_id').in('match_id', gameIds).then(({ data, error }) => {
        if (!live) return;
        if (error) setPartial(true);
        setReviewed(error ? null : new Set((data || []).map(r => r.match_id)));
      });
    }
    if (gameIds.length || sessionIds.length) {
      const ors = [gameIds.length && `match_id.in.(${gameIds.join(',')})`, sessionIds.length && `event_id.in.(${sessionIds.join(',')})`].filter(Boolean).join(',');
      void db.from('player_notes').select('event_id, match_id').or(ors).then(({ data, error }) => {
        if (!live) return;
        if (error) setPartial(true);
        setNoted(error ? null : new Set((data || []).flatMap(r => [r.event_id, r.match_id]).filter(Boolean)));
      });
    }
    return () => { live = false; };
    // pastKey stands for the two lists
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [training?.id, pastKey, now, canEvents, canReview]);

  const label = (m: NonNullable<typeof game>) => fixtureLabel(m, club.name).split(' · ')[0];
  const todo: Todo[] = [];
  if (game && said && said.none > 0 && canAvail) {
    todo.push({ key: 'avail', text: `${said.none} ${said.none === 1 ? 'player hasn’t' : 'players haven’t'} said if they’re coming ${label(game)}`, href: `${base}/availability`, act: 'Ask' });
  }
  if (training && plan === '' && canEvents) todo.push({ key: 'plan', text: `Session plan for ${when(Date.parse(training.start_time))}`, href: `${base}/events/plan?event=${training.id}`, act: 'Plan' });
  if (reviewed) pastGames.filter(m => !reviewed.has(m.id)).slice(0, 3).forEach(m => todo.push({ key: `r${m.id}`, text: `Match review ${label(m)}`, href: `${base}/match-center/review?match=${m.id}`, act: 'Write' }));
  if (noted && canEvents) pastTraining.filter(e => !noted.has(e.id)).slice(0, 2).forEach(e => todo.push({ key: `n${e.id}`, text: `Notes home after ${e.title}, ${when(Date.parse(e.start_time))}`, href: `${base}/notes?event=${e.id}`, act: 'Send' }));
  if (noted && canReview) pastGames.filter(m => !noted.has(m.id)).slice(0, 2).forEach(m => todo.push({ key: `g${m.id}`, text: `Notes home after the game ${label(m)}`, href: `${base}/notes?match=${m.id}`, act: 'Send' }));

  const playbook = usePlaybook(canLineup ? club.id : undefined);
  const loading = !now || (syncStatus.phase === 'loading' && !matches.length && !events.length);

  return (
    <div className="coach-page">
      <div className="admin-head">
        <div>
          <h1>Coach home</h1>
          <p>{team ? `${team.name}: the next game, the next training and what’s left to do.` : 'The next game, the next training and what’s left to do.'}</p>
        </div>
        {teams.length > 1 && (
          <div className="coach-teams" role="group" aria-label="Team">
            {teams.map(t => (
              <button key={t.id} type="button" data-view-ok className="coach-team" aria-pressed={t.id === team?.id} onClick={() => pickTeam(t.id)}>{t.short_name || t.name}</button>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <div className="admin-panel admin-empty"><p role="status">Loading your team…</p></div>
      ) : (
        <div className="coach-grid">
          {(canLineup || canAvail) && (
            <section className="admin-panel coach-card" aria-labelledby="coach-game">
              <h2 id="coach-game">Next game</h2>
              {game ? (
                <>
                  <p className="coach-big">{label(game)}</p>
                  <p className="coach-when">{when(kickoff(game))}{game.venue ? `, ${game.venue}` : ''}</p>
                  {said && (
                    <dl className="coach-said">
                      <div><dt>In</dt><dd>{said.in}</dd></div>
                      <div><dt>Maybe</dt><dd>{said.maybe}</dd></div>
                      <div><dt>Out</dt><dd>{said.out}</dd></div>
                      <div><dt>No answer</dt><dd>{said.none}</dd></div>
                    </dl>
                  )}
                  <div className="coach-acts">
                    {canLineup && <Link href={`${base}/lineup/draft?match=${game.id}`} className="btn btn-primary">Line-up</Link>}
                    {canLineup && <Link href={`${base}/lineup/draft?match=${game.id}&mode=board`} className="btn btn-secondary">Tactics board</Link>}
                    {canLineup && <Link href={`${base}/lineup/plan?match=${game.id}`} className="btn btn-secondary">Sub plan</Link>}
                    {(canLineup || canEvents) && <Link href={`${base}/coach/warm-up?match=${game.id}`} className="btn btn-secondary">Warm-up</Link>}
                    {canAvail && !canLineup && <Link href={`${base}/availability`} className="btn btn-secondary">Availability</Link>}
                  </div>
                </>
              ) : (
                <div className="coach-empty">
                  <p>No game coming up{team ? ` for ${team.name}` : ''}.</p>
                  {can(club.id, 'matches', 'edit') && <Link href={`${base}/matches`} className="btn btn-secondary btn-sm">Add a fixture</Link>}
                </div>
              )}
            </section>
          )}

          {canEvents && (
            <section className="admin-panel coach-card" aria-labelledby="coach-training">
              <h2 id="coach-training">Next training</h2>
              {training ? (
                <>
                  <p className="coach-big">{training.title}</p>
                  <p className="coach-when">{when(Date.parse(training.start_time))}{training.location ? `, ${training.location}` : ''}</p>
                  <p className="coach-meta">{plan === undefined ? 'Checking the session plan…' : plan === null ? 'The session plan couldn’t be checked.' : plan || 'No session plan yet.'}</p>
                  <div className="coach-acts">
                    <Link href={`${base}/events/plan?event=${training.id}`} className="btn btn-primary">Session plan</Link>
                    {!training.ticket_price_cents && <Link href={`${base}/events/roll?event=${training.id}`} className="btn btn-secondary">Take the roll</Link>}
                  </div>
                </>
              ) : (
                <div className="coach-empty">
                  <p>No training on the calendar{team ? ` for ${team.name}` : ''}.</p>
                  {can(club.id, 'events', 'edit') && <Link href={`${base}/events`} className="btn btn-secondary btn-sm">Add training</Link>}
                </div>
              )}
            </section>
          )}

          <section className="admin-panel coach-card coach-todo" aria-labelledby="coach-todo">
            <h2 id="coach-todo">Left to do</h2>
            {todo.length ? (
              <ul>
                {todo.map(t => (
                  <li key={t.key}><span>{t.text}</span><Link href={t.href} className="btn btn-secondary btn-sm">{t.act}</Link></li>
                ))}
              </ul>
            ) : (
              <p className="coach-meta">Nothing waiting from the last two weeks.</p>
            )}
            {partial && <p className="coach-meta" role="status">Some of the list couldn’t be checked just now.</p>}
          </section>

          {canLineup && (
            <section className="admin-panel coach-card" aria-labelledby="coach-book">
              <h2 id="coach-book">Playbook</h2>
              <p className="coach-meta">{!playbook.ready ? 'The playbook isn’t switched on yet.'
                : playbook.plays.length ? `${playbook.plays.length} ${playbook.plays.length === 1 ? 'play' : 'plays'}: ${playbook.plays.slice(0, 3).map(p => p.name).join(', ')}${playbook.plays.length > 3 ? ' and more' : ''}`
                : 'No plays yet. Save one from a game’s tactics board.'}</p>
              <div className="coach-acts">
                <Link href={`${base}/lineup/playbook`} className="btn btn-secondary">Open the playbook</Link>
                <Link href={`${base}/lineup/game-time${team ? `?team=${team.id}` : ''}`} className="btn btn-secondary">Game time</Link>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
