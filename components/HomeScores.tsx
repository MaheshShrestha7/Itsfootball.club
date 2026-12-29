'use client';

// Score sections of the platform home page (HP-1..HP-7, 2026-12-08): the scores in the top strip, the
// crest row's last result, "This weekend's scores." board + Game of the week, the counters, the club
// table and the pinned cup. All real data from app/page.tsx; each part hides when it has nothing.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import LocalTime from '@/components/LocalTime';
import { Lamps, PartnerTicker, useGoalSequence, useKickoffParts, type TickerPartner } from '@/components/StadiumBoard';
import { getSupabaseClient } from '@/lib/supabase/client';
import { sortSponsorsByTier, sponsorLabel } from '@/lib/sponsors';
import { categoryLabel, sponsorSize } from '@/lib/tournament-sponsors';
import { useTournamentSponsors } from '@/lib/use-tournament-sponsors';
import { DEFAULT_CREST, sized } from '@/lib/crest';
import { SITE_TIME_ZONE } from '@/lib/dates';
import { matchPath } from '@/lib/slugs';
import type { HomeResultRow, HomeUpcomingRow } from '@/lib/supabase/club-lookup';
import type { Sponsor } from '@/lib/supabase/types';
import type { ClubTableRow, HomeCounts, HomeCup, HomeGameOfWeek } from '@/lib/home-scores';
export { uniqueGames } from '@/lib/home-scores';
import './home-scores.css';

export interface ScoreClub { id: string; name: string; short_name?: string | null; slug: string; logo_url?: string | null }

/** One game for the strip, the crest row and the board */
export interface ScoreGame {
  id: string;
  href: string;
  club_id: string;
  state: 'live' | 'ht' | 'ft' | 'up';
  minute: number | null;
  at: string;
  home: string;
  away: string;
  homeLogo: string | null;
  awayLogo: string | null;
  homeScore: number;
  awayScore: number;
  /** Junior team that keeps scores off the public site */
  hidden: boolean;
  team: string | null;
  venue: string | null;
  /** The cup an upcoming tournament game is in */
  competition?: string | null;
  /** This club's own side, for W/D/L (club games only) */
  ourSide: 'home' | 'away' | null;
  tournamentId: string | null;
}

/** Live first, then finished newest first, then coming up soonest first; listed clubs only */
export function scoreGames(clubs: ScoreClub[], results: HomeResultRow[], upcoming: HomeUpcomingRow[]): ScoreGame[] {
  const byId = new Map(clubs.map(c => [c.id, c]));
  const played = results.flatMap(r => {
    const club = byId.get(r.club_id);
    if (!club) return [];
    const state: ScoreGame['state'] = r.status === 'halftime' ? 'ht' : r.status === 'live' ? 'live' : 'ft';
    return [{
      id: r.id, href: matchPath(club.slug, r), club_id: r.club_id, state, minute: r.current_minute, at: r.match_date,
      home: r.home_team_name, away: r.away_team_name, homeLogo: r.home_team_logo, awayLogo: r.away_team_logo,
      homeScore: r.home_score ?? 0, awayScore: r.away_score ?? 0, hidden: r.scores_hidden, team: r.team_name, venue: null,
      ourSide: r.tournament_id ? null : r.is_club_home === false ? 'away' as const : 'home' as const,
      tournamentId: r.tournament_id ?? null,
    }];
  });
  const next = upcoming.flatMap(u => {
    const club = byId.get(u.club_id);
    if (!club || u.kind !== 'match') return [];
    return [{
      id: u.id, href: matchPath(club.slug, u), club_id: u.club_id, state: 'up' as const, minute: null, at: u.at,
      home: u.home_team_name, away: u.away_team_name, homeLogo: u.home_team_logo ?? null, awayLogo: u.away_team_logo ?? null,
      homeScore: 0, awayScore: 0, hidden: false, team: null, venue: u.venue, competition: u.competition ?? null, ourSide: null, tournamentId: u.tournament_id ?? null,
    }];
  });
  const live = played.filter(g => g.state === 'live' || g.state === 'ht');
  return [...live, ...played.filter(g => g.state === 'ft'), ...next];
}

const isLive = (g: ScoreGame) => g.state === 'live' || g.state === 'ht';
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();

function Crest({ src, name, size = 22 }: { src: string | null | undefined; name: string; size?: number }) {
  return (
    <span className="sc-crest" style={{ width: size, height: size }}>
      {src ? <img src={sized(src, size * 3)} alt="" width={size} height={size} loading="lazy" decoding="async" /> : <i>{initials(name)}</i>}
    </span>
  );
}

function StateTag({ g }: { g: ScoreGame }) {
  if (g.state === 'live') return <span className="sc-state is-live">{g.minute ? `${g.minute}'` : 'Live'}</span>;
  if (g.state === 'ht') return <span className="sc-state is-live">HT</span>;
  if (g.state === 'ft') return <span className="sc-state">FT</span>;
  return <span className="sc-state is-up"><LocalTime value={g.at} options={{ weekday: 'short' }} /> <LocalTime value={g.at} format="time" options={{ hour: 'numeric', minute: '2-digit' }} /></span>;
}

/** HP-3: what the crest row says under each club: its live score, last result, or next kick-off */
export function clubForm(games: ScoreGame[]): Map<string, ScoreGame> {
  const out = new Map<string, ScoreGame>();
  for (const g of games) if (g.ourSide || g.state === 'up') if (!out.has(g.club_id)) out.set(g.club_id, g);
  return out;
}

export function FormLine({ g }: { g: ScoreGame }) {
  if (g.state === 'up') return <span className="sc-form"><LocalTime value={g.at} options={{ weekday: 'short' }} /> <LocalTime value={g.at} format="time" options={{ hour: 'numeric', minute: '2-digit' }} /></span>;
  if (g.hidden) return <span className="sc-form">{isLive(g) ? 'Live' : 'Played'}</span>;
  const us = g.ourSide === 'away' ? g.awayScore : g.homeScore;
  const them = g.ourSide === 'away' ? g.homeScore : g.awayScore;
  if (isLive(g)) return <span className="sc-form is-live">{g.state === 'ht' ? 'HT' : 'Live'} {us}-{them}</span>;
  const r = us > them ? 'W' : us < them ? 'L' : 'D';
  return <span className={`sc-form is-${r.toLowerCase()}`}>{r} {us}-{them}</span>;
}

// The day a game is on, in the site's zone on the server and the client alike (no hydration mismatch)
const dayKey = (at: string) => new Date(at).toLocaleDateString('en-CA', { timeZone: SITE_TIME_ZONE });

function BoardRow({ g }: { g: ScoreGame }) {
  const winner = g.state === 'ft' && !g.hidden ? Math.sign(g.homeScore - g.awayScore) : 0;
  const side = (name: string, logo: string | null, score: number, dim: boolean, win: boolean) => (
    <span className={`sc-team${dim ? ' is-dim' : ''}`}>
      <Crest src={logo} name={name} />
      <span className="sc-name">{name}</span>
      {g.state !== 'up' && !g.hidden && <b className={`sc-score${win ? ' is-win' : ''}`}>{score}</b>}
    </span>
  );
  return (
    <Link href={g.href} className="sc-row">
      <StateTag g={g} />
      <span className="sc-teams">
        {side(g.home, g.homeLogo, g.homeScore, winner < 0, winner > 0)}
        {side(g.away, g.awayLogo, g.awayScore, winner > 0, winner < 0)}
      </span>
      <span className="sc-meta">
        {g.team && <small>{g.team}</small>}
        {g.hidden && <small>Scores hidden</small>}
        {g.state === 'up' && g.venue && <small>{g.venue}</small>}
      </span>
    </Link>
  );
}

const TABS = [['live', 'Live'], ['results', 'Results'], ['up', 'Coming up']] as const;
type Tab = typeof TABS[number][0];

/**
 * Hero (2026-12-09 markup): the match page's stadium board (.stb, amber lamp digits). One game leads in lamps;
 * the rest of the tab sit under it as board rows, and tapping a row puts that game on the lamps.
 */
export function HeroBoard({ games: initial, moreHref }: { games: ScoreGame[]; moreHref: string }) {
  const [games, setGames] = useState(initial);
  const lists: Record<Tab, ScoreGame[]> = useMemo(() => ({
    live: games.filter(isLive),
    results: games.filter(g => g.state === 'ft'),
    up: games.filter(g => g.state === 'up'),
  }), [games]);
  const [tab, setTab] = useState<Tab>(() => (lists.live.length ? 'live' : lists.results.length ? 'results' : 'up'));
  const [pick, setPick] = useState(0);
  const list = lists[tab].slice(0, 5);
  const lead = list[Math.min(pick, list.length - 1)];
  const kickoff = useKickoffParts(lead?.state === 'up' ? lead.at : undefined);

  // Live games: ask for their scores every 20 s while the tab is open; a new goal plays the match page's lamp sequence
  const board = useRef<HTMLDivElement>(null);
  const gamesNow = useRef(games);
  useEffect(() => { gamesNow.current = games; }, [games]);
  const [goal, setGoal] = useState<{ key: number; teamName: string } | null>(null);
  const [scoredId, setScoredId] = useState<string | null>(null);
  const liveIds = games.filter(g => isLive(g) && !g.hidden).map(g => g.id).join(',');
  useEffect(() => {
    const db = getSupabaseClient();
    if (!db || !liveIds) return;
    const poll = async () => {
      if (document.hidden) return;
      const { data } = await db.from('matches').select('id,status,home_score,away_score,current_minute').in('id', liveIds.split(','));
      if (!data?.length) return;
      let scored: { g: ScoreGame; side: 'home' | 'away' } | null = null;
      const next = gamesNow.current.map(g => {
        const row = data.find(r => r.id === g.id);
        if (!row) return g;
        const homeScore = row.home_score ?? g.homeScore, awayScore = row.away_score ?? g.awayScore;
        if (homeScore > g.homeScore) scored = { g, side: 'home' };
        else if (awayScore > g.awayScore) scored = { g, side: 'away' };
        const state: ScoreGame['state'] = row.status === 'halftime' ? 'ht' : row.status === 'live' ? 'live' : row.status === 'completed' ? 'ft' : g.state;
        return { ...g, homeScore, awayScore, state, minute: row.current_minute ?? g.minute };
      });
      setGames(next);
      if (scored) {
        const { g, side } = scored as { g: ScoreGame; side: 'home' | 'away' };
        setTab('live'); setPick(Math.max(0, next.filter(isLive).findIndex(x => x.id === g.id)));
        setGoal({ key: Date.now(), teamName: side === 'home' ? g.home : g.away });
        setScoredId(g.id);
      }
    };
    const t = setInterval(poll, 20_000);
    return () => clearInterval(t);
  }, [liveIds]);
  useGoalSequence(board, goal);

  // Owner 2026-12-09: the arrow folds the board to one game (live first, else the newest result) and its latest update
  const [open, setOpen] = useState(true);
  useEffect(() => { try { if (localStorage.getItem('sc-hb-closed') === '1') setOpen(false); } catch { /* private mode */ } }, []);
  const toggle = () => { const next = !open; setOpen(next); try { localStorage.setItem('sc-hb-closed', next ? '0' : '1'); } catch { /* private mode */ } };
  const mini = lists.live.find(g => g.id === scoredId) || lists.live[0] || lists.results[0] || lists.up[0];
  const miniKey = !open && mini && !mini.hidden && mini.state !== 'up' ? `${mini.id}|${mini.homeScore}-${mini.awayScore}|${mini.state}` : '';
  const [update, setUpdate] = useState<{ key: string; text: string } | null>(null);
  const [mId, mHome, mAway] = [mini?.id, mini?.home, mini?.away];
  useEffect(() => {
    const db = getSupabaseClient();
    if (!db || !miniKey || !mId) return;
    let on = true;
    db.from('match_events').select('minute,added_minute,event_type,team_side').eq('match_id', mId)
      .in('event_type', Object.keys(EVENT_LABEL)).order('minute', { ascending: false }).order('created_at', { ascending: false }).limit(1)
      .then(({ data }) => {
        const e = data?.[0] as { minute: number; added_minute?: number | null; event_type: keyof typeof EVENT_LABEL; team_side: 'home' | 'away' } | undefined;
        if (on && e) setUpdate({ key: miniKey, text: `${EVENT_LABEL[e.event_type]}, ${e.team_side === 'home' ? mHome : mAway} ${e.minute}${e.added_minute ? `+${e.added_minute}` : ''}'` });
      }, () => undefined);
    return () => { on = false; };
  }, [miniKey, mId, mHome, mAway]);

  // Under the board, like the match page: the cup's sponsors when it's a tournament game, else the club's
  const { sponsors: cupSponsors } = useTournamentSponsors(lead?.tournamentId ?? undefined);
  const [clubSponsors, setClubSponsors] = useState<{ club: string; items: TickerPartner[] }>({ club: '', items: [] });
  const leadClub = lead?.club_id;
  const leadCup = lead?.tournamentId;
  useEffect(() => {
    const db = getSupabaseClient();
    if (!db || !leadClub) return;
    let live = true;
    db.from('sponsors_public').select('*').eq('club_id', leadClub).then(({ data }) => {
      if (!live) return;
      const rows = sortSponsorsByTier(((data || []) as { id: string; name: string; logo_url: string | null; website_url: string | null; tier: Sponsor['tier']; label?: string | null; display_order: number; event_id?: string | null }[]).filter(r => !r.event_id));
      setClubSponsors({ club: leadClub, items: rows.map(r => ({ id: r.id, name: r.name, logoUrl: r.logo_url || undefined, websiteUrl: r.website_url || undefined, tier: sponsorLabel(r) })) });
    }, () => undefined);
    return () => { live = false; };
  }, [leadClub]);
  const partners = useMemo(() => {
    const cup = cupSponsors.filter(s => s.is_active).sort((a, b) => {
      const rank = (x: typeof a) => (x.placement === 'title' ? 0 : ({ platinum: 1, gold: 2, silver: 3 } as Record<string, number>)[sponsorSize(x)] ?? 4);
      return rank(a) - rank(b) || a.display_order - b.display_order;
    });
    if (leadCup && cup.length) return { label: 'Tournament sponsors', items: cup.map(s => ({ id: s.id, name: s.name, logoUrl: s.logo_url || undefined, websiteUrl: s.website_url || undefined, tier: categoryLabel(s.category) })) };
    return clubSponsors.club === leadClub ? { label: 'Club sponsors', items: clubSponsors.items } : { label: '', items: [] };
  }, [cupSponsors, clubSponsors, leadCup, leadClub]);

  if (!lead) return null;
  const live = isLive(lead);
  const side = (name: string, logo: string | null) => (
    <div className="stb-team">
      <span className="stb-crest">{logo ? <img src={sized(logo, 192)} alt="" /> : <span>{initials(name)}</span>}</span>
      <span className="stb-name" style={{ '--longest': Math.max(...name.split(/\s+/).map(w => w.length)) } as React.CSSProperties}>{name}</span>
    </div>
  );
  const arrow = (
    <button type="button" className="sc-hb-toggle" aria-expanded={open} aria-controls="sc-hb-all" onClick={toggle}
      aria-label={open ? 'Show one game' : 'Show all scores'} title={open ? 'Show one game' : 'Show all scores'}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
  );
  if (!open && mini) {
    const mLive = isLive(mini);
    const crest = (name: string, logo: string | null) => <span className="stb-crest">{logo ? <img src={sized(logo, 192)} alt="" /> : <span>{initials(name)}</span>}</span>;
    return (
      <div ref={board} className={`stb sc-gotw sc-hb is-mini${mLive ? ' is-live' : ''}`}>
        <div className="sc-hb-bar">
          <span className={`sc-hb-kicker${mLive ? ' is-live' : ''}`}>
            {mini.state === 'ht' ? 'Half time' : mLive ? (mini.minute ? `Live ${mini.minute}'` : 'Live') : mini.state === 'ft' ? 'Latest result' : 'Next game'}
          </span>
          {arrow}
        </div>
        <Link href={mini.href} id="sc-hb-all" className="sc-hb-mini" aria-label={`${mini.home} ${mini.hidden || mini.state === 'up' ? 'vs' : `${mini.homeScore} ${mini.awayScore}`} ${mini.away}`}>
          {crest(mini.home, mini.homeLogo)}
          <span className="sc-hb-mname">{mini.home}</span>
          {mini.state === 'up' || mini.hidden ? <span className="sc-vs">vs</span> : <span className="stb-lamps"><Lamps text={`${mini.homeScore}-${mini.awayScore}`} /></span>}
          <span className="sc-hb-mname">{mini.away}</span>
          {crest(mini.away, mini.awayLogo)}
          <span className="sc-hb-update">
            {mini.state === 'up' ? <LocalTime value={mini.at} format="both" options={{ weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }} />
              : update?.key === miniKey ? update.text
              : mini.state === 'ft' ? <LocalTime value={mini.at} options={{ weekday: 'long', day: 'numeric', month: 'short' }} />
              : mini.homeScore + mini.awayScore === 0 ? 'No goals yet' : null}
          </span>
        </Link>
      </div>
    );
  }
  return (
    <div ref={board} className={`stb sc-gotw sc-hb${live ? ' is-live' : ''}`}>
      <div className="sc-hb-tabs" role="tablist" aria-label="Scores">
        {TABS.map(([k, label]) => lists[k].length > 0 && (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'is-active' : undefined} onClick={() => { setTab(k); setPick(0); }}>
            {label} <span>{lists[k].length}</span>
          </button>
        ))}
        {arrow}
      </div>
      <div id="sc-hb-all" className="sc-hb-body">
      <Link href={lead.href} className="stb-main sc-hb-lead" aria-label={`${lead.home} ${lead.hidden || lead.state === 'up' ? 'vs' : `${lead.homeScore} ${lead.awayScore}`} ${lead.away}`}>
        {side(lead.home, lead.homeLogo)}
        <div className="stb-centre">
          {lead.state === 'up'
            ? (kickoff ? <span className="stb-lamps sc-hb-ko"><Lamps text={kickoff.clock} /><span className="stb-suffix">{kickoff.suffix}</span></span> : <span className="sc-vs">vs</span>)
            : lead.hidden ? <span className="sc-vs">{live ? 'Live' : 'Played'}</span>
              : <span className="stb-lamps"><Lamps text={`${lead.homeScore}-${lead.awayScore}`} /></span>}
          <span className={`sc-hb-state${live ? ' is-live' : ''}`}>
            {lead.state === 'ht' ? 'Half time' : lead.state === 'live' ? (lead.minute ? `${lead.minute}'` : 'Live')
              : lead.state === 'ft' ? 'Full time' : <LocalTime value={lead.at} options={{ weekday: 'short', day: 'numeric', month: 'short' }} />}
          </span>
        </div>
        {side(lead.away, lead.awayLogo)}
      </Link>
      {lead.state === 'up' && (lead.competition || lead.venue) && (
        <p className="sc-hb-where">{[lead.competition, lead.venue].filter(Boolean).join(', ')}</p>
      )}
      {list.length > 1 && (
        <ul className="sc-hb-list">
          {list.map((g, i) => (
            <li key={g.id}>
              <button type="button" className={g === lead ? 'is-on' : undefined} aria-pressed={g === lead} onClick={() => setPick(i)}>
                <span className="sc-hb-when">{g.state === 'up' ? <LocalTime value={g.at} options={{ weekday: 'short' }} /> : g.state === 'ht' ? 'HT' : g.state === 'live' ? (g.minute ? `${g.minute}'` : 'Live') : 'FT'}</span>
                <span className={`sc-hb-name${g.state === 'ft' && !g.hidden && g.homeScore > g.awayScore ? ' is-win' : ''}`}>{g.home}</span>
                <b>{g.state === 'up' || g.hidden ? 'v' : `${g.homeScore}-${g.awayScore}`}</b>
                <span className={`sc-hb-name${g.state === 'ft' && !g.hidden && g.awayScore > g.homeScore ? ' is-win' : ''}`}>{g.away}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <PartnerTicker label={partners.label} items={partners.items} />
      <div className="sc-gotw-foot">
        <Link href={lead.href} className="sc-btn">{live ? 'Follow the match' : lead.state === 'ft' ? 'Match page' : 'Match preview'}</Link>
        <Link href={moreHref} className="sc-hb-more">All scores</Link>
      </div>
      </div>
    </div>
  );
}

/** HP-2: Live / Results / Coming up, by day. `limit` rows per tab (the /scores page passes none). */
export function ScoresBoard({ games, limit, moreHref }: { games: ScoreGame[]; limit?: number; moreHref?: string }) {
  const lists: Record<Tab, ScoreGame[]> = useMemo(() => ({
    live: games.filter(isLive),
    results: games.filter(g => g.state === 'ft'),
    up: games.filter(g => g.state === 'up'),
  }), [games]);
  const [tab, setTab] = useState<Tab>(() => (lists.live.length ? 'live' : lists.results.length ? 'results' : 'up'));
  const rows = limit ? lists[tab].slice(0, limit) : lists[tab];
  const days = useMemo(() => {
    const out: { key: string; at: string; games: ScoreGame[] }[] = [];
    for (const g of rows) {
      const key = dayKey(g.at);
      const last = out[out.length - 1];
      if (last?.key === key) last.games.push(g);
      else out.push({ key, at: g.at, games: [g] });
    }
    return out;
  }, [rows]);

  return (
    <div className="sc-board">
      <div className="sc-tabs" role="tablist" aria-label="Scores">
        {TABS.map(([k, label]) => lists[k].length > 0 && (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'is-active' : undefined} onClick={() => setTab(k)}>
            {label}<span>{lists[k].length}</span>
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {days.map(d => (
          <div key={d.key}>
            <div className="sc-day">{tab === 'live' ? 'Live now' : <LocalTime value={d.at} options={{ weekday: 'short', day: 'numeric', month: 'short' }} />}</div>
            {d.games.map(g => <BoardRow key={g.id} g={g} />)}
          </div>
        ))}
      </div>
      {moreHref && (
        <div className="sc-foot">
          <Link href={moreHref} className="hm-link">All scores</Link>
        </div>
      )}
    </div>
  );
}

const EVENT_LABEL = { goal: 'Goal', penalty: 'Penalty', own_goal: 'Own goal', yellow_card: 'Yellow card', red_card: 'Red card' } as const;

/** HP-2: the game picked in Mission Control, on the match page's stadium board */
export function GameOfWeek({ game, club }: { game: HomeGameOfWeek; club: ScoreClub }) {
  const live = game.status === 'live' || game.status === 'halftime';
  const played = live || game.status === 'completed';
  const side = (name: string, logo: string | null) => (
    <div className="stb-team">
      <span className="stb-crest">{logo ? <img src={sized(logo, 192)} alt="" /> : <span>{initials(name)}</span>}</span>
      <span className="stb-name" style={{ '--longest': Math.max(...name.split(/\s+/).map(w => w.length)) } as React.CSSProperties}>{name}</span>
    </div>
  );
  return (
    <div className={`stb sc-gotw${live ? ' is-live' : ''}`}>
      <div className="stb-top">
        <span className="stb-top-comp">Game of the week</span>
        <span className={`sc-state${live ? ' is-live' : ''}`}>
          {game.status === 'halftime' ? 'HT' : live ? (game.current_minute ? `Live ${game.current_minute}'` : 'Live')
            : game.status === 'completed' ? 'Full time' : <LocalTime value={game.match_date} format="both" options={{ weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }} />}
        </span>
      </div>
      <div className="stb-main">
        {side(game.home_team_name, game.home_team_logo)}
        <div className="stb-centre">
          {played
            ? <span className="stb-lamps" role="img" aria-label={`${game.home_score} to ${game.away_score}`}><Lamps text={`${game.home_score}-${game.away_score}`} /></span>
            : <span className="sc-vs">vs</span>}
        </div>
        {side(game.away_team_name, game.away_team_logo)}
      </div>
      {game.events.length > 0 && (
        <ul className="sc-timeline">
          {game.events.slice(0, 5).map((e, i) => (
            <li key={i}>
              <b>{e.minute}{e.added_minute ? `+${e.added_minute}` : ''}&apos;</b>
              <span className={`sc-ev is-${e.event_type}`} aria-hidden="true" />
              {EVENT_LABEL[e.event_type]}{e.team_side ? `, ${e.team_side === 'home' ? game.home_team_name : game.away_team_name}` : ''}
            </li>
          ))}
        </ul>
      )}
      <div className="sc-gotw-foot">
        <Link href={matchPath(club.slug, game)} className="sc-btn">{live ? 'Follow the match' : played ? 'Match report' : 'Match page'}</Link>
        {game.venue && !played && <small>{game.venue}</small>}
      </div>
    </div>
  );
}

/** HP-5: real totals. A count Supabase didn't give is left out, and so is the section under two counts. */
export function HomeCounters({ counts }: { counts: HomeCounts }) {
  // No Clubs count: "All N clubs" sits just above it
  const items = ([
    [counts.games, 'Games played'],
    [counts.goals, 'Goals logged'],
    [counts.news, 'News stories'],
  ] as const).filter(([n]) => n != null && n > 0) as [number, string][];
  if (items.length < 2) return null;
  return (
    <div className="sc-counts" style={{ '--digits': Math.max(...items.map(([n]) => String(n).length)) } as React.CSSProperties}>
      {items.map(([n, label], i) => (
        <div key={label} className="stb sc-count">
          <LampCount value={n} delay={i * 120} />
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}

/** A counter in the match page's amber lamps: counts up from 0 when it scrolls in, then the lamps flash white-hot one by one and settle */
function LampCount({ value, delay }: { value: number; delay: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(value);
  const [hot, setHot] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || !value || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0, cool: ReturnType<typeof setTimeout> | undefined;
    setShown(0); // zeros until it is well in view, so the count is seen (the HTML keeps the real number for no script)
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now() + delay;
      const step = (t: number) => {
        const p = Math.min(1, Math.max(0, (t - t0) / 1800));
        setShown(Math.round(value * (1 - Math.pow(1 - p, 2))));
        if (p < 1) raf = requestAnimationFrame(step);
        else { setHot(true); cool = setTimeout(() => setHot(false), 700); }
      };
      raf = requestAnimationFrame(step);
    }, { threshold: 0.9 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); clearTimeout(cool); };
  }, [value, delay]);
  const text = String(value);
  return (
    <span ref={ref} className="stb-lamps" role="img" aria-label={value.toLocaleString('en-AU')}>
      <Lamps text={String(shown).padStart(text.length, '0')} hot={hot} />
    </span>
  );
}

const CLUB_TABLE_SEEN = 'ifc-club-table'; // this browser's last look at the table: [{ id, pts }] in order

/** Points that count up when the table comes into view; the server's number until then */
function TablePoints({ to, from, run, delay, ms }: { to: number; from: number; run: boolean; delay: number; ms: number }) {
  const [n, setN] = useState(to);
  useEffect(() => {
    if (!run || from === to) return;
    let raf = requestAnimationFrame(() => setN(from));
    const wait = setTimeout(() => {
      const t0 = performance.now();
      const step = (t: number) => {
        const k = Math.min(1, (t - t0) / ms);
        setN(Math.round(from + (to - from) * (1 - (1 - k) ** 3)));
        if (k < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }, delay);
    return () => { clearTimeout(wait); cancelAnimationFrame(raf); };
  }, [run, from, to, delay, ms]);
  return <b>{n}</b>;
}

/**
 * HP-6: clubs ranked on all their teams' results (owner 2026-12-29 animations, mocked up first): on a first
 * visit the rows rise in one after another and the points count up; on a later visit a club that moved shows
 * ▲ or ▼, glides from its old place and its points tick over. The leader gets a green edge. Reduced motion: none of it moves.
 */
export function ClubTable({ rows, clubs }: { rows: ClubTableRow[]; clubs: ScoreClub[] }) {
  const byId = useMemo(() => new Map(clubs.map(c => [c.id, c])), [clubs]);
  const listed = useMemo(() => rows.filter(r => byId.has(r.club_id)).slice(0, 8), [rows, byId]);
  const body = useRef<HTMLTableSectionElement>(null);
  const [seen, setSeen] = useState<null | { returning: boolean; still: boolean; pos: Record<string, number>; pts: Record<string, number> }>(null);
  const [arrows, setArrows] = useState(true);
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    let prev: { id: string; pts: number }[] = [];
    try { prev = JSON.parse(localStorage.getItem(CLUB_TABLE_SEEN) || '[]'); } catch { /* private mode or bad value: a first visit */ }
    if (!Array.isArray(prev)) prev = [];
    try { localStorage.setItem(CLUB_TABLE_SEEN, JSON.stringify(listed.map(r => ({ id: r.club_id, pts: r.points })))); } catch { /* not kept: next visit is a first one */ }
    const pos = Object.fromEntries(prev.map((p, i) => [p.id, i]));
    const pts = Object.fromEntries(prev.map(p => [p.id, p.pts]));
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let fade: ReturnType<typeof setTimeout>;
    const io = new IntersectionObserver(es => {
      if (!es.some(e => e.isIntersecting)) return;
      io.disconnect();
      setSeen({ returning: prev.length > 0, still, pos, pts });
      fade = setTimeout(() => setArrows(false), 6000);
      if (still || !prev.length) return;
      // Glide each club that moved from the row now in its old place
      const trs = [...el.rows];
      trs.forEach((tr, i) => {
        const old = pos[tr.dataset.club || ''];
        if (old == null || old === i || !trs[old]) return;
        tr.animate([{ transform: `translateY(${trs[old].offsetTop - tr.offsetTop}px)` }, { transform: 'none' }], { duration: 800, delay: 200, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' });
      });
    }, { threshold: 0.3 });
    io.observe(el);
    return () => { io.disconnect(); clearTimeout(fade); };
  }, [listed]);
  if (listed.length < 2) return null;
  const entering = !!seen && !seen.returning && !seen.still;
  return (
    <section className="sc-panel" aria-labelledby="sc-table-h">
      <h3 id="sc-table-h">Club table<small>All teams, last 12 months</small></h3>
      <table className="sc-table sc-club-table">
        <thead><tr><th scope="col">#</th><th scope="col">Club</th><th scope="col">P</th><th scope="col">W</th><th scope="col">D</th><th scope="col">L</th><th scope="col">GD</th><th scope="col">Pts</th><th scope="col" className="sc-form-col">Form</th></tr></thead>
        <tbody ref={body} className={entering ? 'is-entering' : undefined}>
          {listed.map((r, i) => {
            const c = byId.get(r.club_id)!;
            const gd = r.goals_for - r.goals_against;
            const old = seen?.returning ? seen.pos[r.club_id] : undefined;
            const moved = seen?.returning ? (old == null ? 1 : old - i) : 0;
            const before = seen?.returning ? seen.pts[r.club_id] : undefined;
            const changed = before != null && before !== r.points;
            const cls = [i === 0 && 'is-lead', changed && !seen?.still && 'is-new'].filter(Boolean).join(' ');
            return (
              <tr key={r.club_id} data-club={r.club_id} className={cls || undefined} style={{ '--i': i } as React.CSSProperties}>
                <td>
                  <span className="sc-pos">{i + 1}
                    {moved !== 0 && (
                      <span className={`sc-mv ${moved > 0 ? 'is-up' : 'is-down'}${arrows ? '' : ' is-gone'}`} role="img"
                        aria-label={old == null ? 'New in the top 8' : `${moved > 0 ? 'Up' : 'Down'} ${Math.abs(moved)} since your last visit`}>{moved > 0 ? '▲' : '▼'}</span>
                    )}
                  </span>
                </td>
                <td><Link href={`/${c.slug}`}><Crest src={c.logo_url || DEFAULT_CREST} name={c.name} size={20} /><span>{c.name}</span></Link></td>
                <td>{r.played}</td>
                <td>{r.won}</td>
                <td>{r.drawn}</td>
                <td>{r.lost}</td>
                <td>{gd > 0 ? `+${gd}` : gd}</td>
                <td>
                  <TablePoints to={r.points} run={!!seen && !seen.still && (entering || changed)}
                    from={entering ? 0 : before ?? r.points} delay={entering ? i * 70 + 250 : 300} ms={entering ? 700 : 900} />
                </td>
                <td className="sc-form-col">
                  {/* Oldest to newest, left to right, like a league table's form guide */}
                  <span className="sc-dots" aria-label={`Last ${r.form.length}: ${r.form.split('').reverse().join(' ')}`}>
                    {r.form.split('').reverse().map((x, j) => <i key={j} className={`is-${x.toLowerCase()}`} style={{ '--j': j } as React.CSSProperties} aria-hidden="true">{x}</i>)}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/** HP-7: the pinned cup's group table and next game */
export function CupCard({ cup }: { cup: HomeCup }) {
  if (!cup.standings.length) return null;
  return (
    <section className="sc-panel" aria-labelledby="sc-cup-h">
      <h3 id="sc-cup-h">
        <span className="sc-cup-name"><Crest src={cup.club.logo_url || DEFAULT_CREST} name={cup.club.name} size={20} />{cup.name}{cup.group ? `, Group ${cup.group}` : ''}</span>
        <Link href={cup.href} className="hm-link">Open cup</Link>
      </h3>
      <table className="sc-table">
        <thead><tr><th scope="col">#</th><th scope="col">Team</th><th scope="col">P</th><th scope="col">GD</th><th scope="col">Pts</th></tr></thead>
        <tbody>
          {cup.standings.map((s, i) => (
            <tr key={s.team_id} className={i < cup.advancing ? 'is-through' : undefined}>
              <td>{i + 1}</td>
              <td><span className="sc-cell"><Crest src={s.logo_url || null} name={s.name} size={20} /><span>{s.name}</span></span></td>
              <td>{s.played}</td>
              <td>{s.goal_difference > 0 ? `+${s.goal_difference}` : s.goal_difference}</td>
              <td><b>{s.points}</b></td>
            </tr>
          ))}
        </tbody>
      </table>
      {cup.next && (
        <div className="sc-next">
          <span>{cup.next.label ? `${cup.next.label}, ` : 'Next, '}<LocalTime value={cup.next.at} options={{ weekday: 'short', day: 'numeric', month: 'short' }} /></span>
          <b>{cup.next.home} vs {cup.next.away}</b>
        </div>
      )}
    </section>
  );
}
