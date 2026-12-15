'use client';

// The public tournament page's Overview tab: one snapshot that follows the tournament. Before the first
// kick-off it says when, how it works and who's playing; while games run, what's on, where we are and
// the latest results; once the final is played, who won and how. Only what the host already stores.
import React, { useState } from 'react';
import Link from 'next/link';
import { Award, BadgeDollarSign, CalendarPlus, Building2, Flag, History, Info, Mail, Medal, Phone, Shield, Shirt, TrendingUp, Trophy, Users } from 'lucide-react';
import LocalTime from '@/components/LocalTime';
import EventCountdown from '@/components/EventCountdown';
import PlayerOfTournament from '@/components/tournament/PlayerOfTournament';
import TournamentRulesCard from '@/components/tournament/TournamentRulesCard';
import { TeamCrest } from '@/components/tournament/TournamentTeamsTab';
import { ChampionBanner, OnNowStrip } from '@/components/tournament/HostedPublic';
import { formatLines, STAGES, tournamentPhase } from '@/lib/tournament-overview';
import { DEFAULT_CREST } from '@/lib/crest';
import { kickoffIso, latestFirst, soonestFirst } from '@/lib/fixtures';
import { matchPath } from '@/lib/slugs';
import { plainText } from '@/lib/match-report';
import { tournamentStats } from '@/lib/tournament-stats';
import { GROUP_LETTERS, fixtureWhenLabel, isWinnerOnly, winnerOnlyName } from '@/lib/tournament-engine';
import { useMyTeam } from '@/lib/use-my-team';
import { downloadMatchesIcs } from '@/lib/match-ics';
import { formatMoney } from '@/lib/finance';
import { WRITEUP_LABELS, type tournamentWriteups } from '@/lib/tournament-writeups';
import type { ClubMember, Match, MatchEvent, Tournament, TournamentParticipant, TournamentStanding } from '@/lib/supabase/types';
import '@/components/tournament/hosted.css';

type Writeups = ReturnType<typeof tournamentWriteups>;

export default function TournamentOverview({ tournament, matches, events, participants, members, clubSlug, host, writeups, standings, showName, onTeam, onTab, ageGroups = [] }: {
  tournament: Tournament;
  matches: Match[];
  events: MatchEvent[];
  participants: TournamentParticipant[];
  members: ClubMember[];
  clubSlug: string;
  /** The host club: the organiser and contact when the tournament names none */
  host: { name: string; contact_email?: string | null; contact_phone?: string | null };
  writeups: Writeups;
  standings: (group?: string) => TournamentStanding[];
  showName: (n: string) => string;
  onTeam: (teamId: string) => void;
  onTab: (tab: 'standings' | 'fixtures' | 'stats' | 'news' | 'teams') => void;
  /** The cup's other age groups and their pages, for "Other age groups" under the prizes */
  ageGroups?: { tournament: Tournament; href: string }[];
}) {
  const phase = tournamentPhase(tournament, matches);
  const [myTeam, pickTeam] = useMyTeam(tournament.id, participants.map(p => p.name));
  const mine = { tournament, matches, participants, standings, showName, clubSlug, hostName: host.name, myTeam, pickTeam };
  const ids = new Set(matches.map(m => m.id));
  const ev = events.filter(e => ids.has(e.match_id));

  if (phase === 'before') {
    const named = matches.filter(m => m.match_date && m.home_team_name !== 'TBD').sort(soonestFirst);
    const first = named[0];
    const firstAt = first ? kickoffIso(first) : null;
    const groups = tournament.format === 'group_knockout'
      ? GROUP_LETTERS.slice(0, tournament.group_count ?? 1).map(g => ({ g, list: participants.filter(p => p.group === g) })).filter(x => x.list.length)
      : [];
    const lines = formatLines(tournament, participants.length);
    return (
      <div className="tp-ov">
        {firstAt && <EventCountdown startTime={firstAt} plainDate />}
        <YourTeam {...mine} ask />
        <div className="tp-ov-pair">
          <section className="glass-panel tp-card tp-ov-how" aria-labelledby="tp-ov-how">
            <h3 id="tp-ov-how"><Info size={17} aria-hidden="true" />How it works</h3>
            {lines.map(l => <p key={l}>{l}</p>)}
            {tournament.description && <p className="tp-ov-desc">{tournament.description}</p>}
            {/* The facts sit in this card: as a card of their own they were often one line beside a tall one */}
            <Details tournament={tournament} host={host} />
          </section>
        </div>
        <Prizes tournament={tournament} others={ageGroups} />
        {participants.length > 0 && (
          <section className="glass-panel tp-card" aria-labelledby="tp-ov-teams">
            <div className="tp-ov-head">
              <h3 id="tp-ov-teams"><Shield size={17} aria-hidden="true" />Who&apos;s playing</h3>
              <button type="button" className="tp-ov-more" onClick={() => onTab('teams')}>All {participants.length} teams</button>
            </div>
            {groups.length > 1 ? (
              <div className="tp-ov-groups">
                {groups.map(({ g, list }) => (
                  <div key={g}>
                    <h4>Group {g} <span>{list.length} teams</span></h4>
                    <CrestList teams={list} onTeam={onTeam} max={groups.length > 2 ? 2 : 3} />
                  </div>
                ))}
              </div>
            ) : <CrestList teams={participants} onTeam={onTeam} />}
          </section>
        )}
        {matches.length
          ? <OnNowStrip matches={matches} clubSlug={clubSlug} showName={showName} title="First games" />
          : <p className="ht-empty">The draw hasn&apos;t been made yet. The games show here once it is.</p>}
        <TournamentRulesCard tournament={tournament} />
        <Contact tournament={tournament} host={host} />
      </div>
    );
  }

  const s = tournamentStats(matches, ev, participants);
  const top = s.scorers[0];
  const topNames = top ? s.scorers.filter(r => r.goals === top.goals) : [];

  if (phase === 'during') {
    const latest = matches.filter(m => m.status === 'completed').sort(latestFirst).slice(0, 3);
    // The stage of the first game still to finish, in play order
    const left = matches.filter(m => m.status !== 'completed' && m.status !== 'cancelled');
    const order = STAGES.map(([k]) => k);
    const now = left.map(m => m.tournament_stage || 'group').sort((a, b) => order.indexOf(a) - order.indexOf(b))[0];
    const stages = STAGES.filter(([k]) => matches.some(m => (m.tournament_stage || 'group') === k));
    const inGroups = (now ?? 'group') === 'group' && tournament.format !== 'knockout';
    const adv = tournament.format === 'league' ? 3 : (tournament.teams_advancing_per_group ?? 2);
    const tables = tournament.format === 'group_knockout'
      ? GROUP_LETTERS.slice(0, tournament.group_count ?? 1).map(g => ({ title: (tournament.group_count ?? 1) > 1 ? `Group ${g}` : '', rows: standings(g).slice(0, adv) }))
      : [{ title: '', rows: standings().slice(0, adv) }];
    const latestWriteup = writeups[0];
    return (
      <div className="tp-ov">
        <YourTeam {...mine} ask />
        <OnNowStrip matches={matches} clubSlug={clubSlug} showName={showName} />
        <section className="glass-panel tp-card tp-ov-stage" aria-labelledby="tp-ov-stage">
          <h3 id="tp-ov-stage"><Flag size={17} aria-hidden="true" />Where we are</h3>
          {stages.length > 1 && (
            <ol className="tp-ov-steps">
              {stages.map(([k, label]) => (
                <li key={k} aria-current={k === now ? 'step' : undefined} className={order.indexOf(k) < order.indexOf(now ?? 'final') ? 'is-done' : undefined}>{label}</li>
              ))}
            </ol>
          )}
          <p><b>{s.played}</b> of {s.total} games played, <b>{s.goals}</b> {s.goals === 1 ? 'goal' : 'goals'} so far
            {topNames.length > 0 && <>. {topNames.slice(0, 2).map(r => `${showName(r.name)} (${showName(r.team)})`).join(' and ')}{topNames.length > 2 ? ` and ${topNames.length - 2} more` : ''} {topNames.length > 1 ? 'lead' : 'leads'} the scorers with {top.goals}</>}.</p>
        </section>
        <div className="tp-grid">
          <section className="glass-panel tp-card" aria-labelledby="tp-ov-latest">
            <div className="tp-ov-head">
              <h3 id="tp-ov-latest"><History size={17} aria-hidden="true" />Latest results</h3>
              <button type="button" className="tp-ov-more" onClick={() => onTab('fixtures')}>All games</button>
            </div>
            <ul className="tp-ov-results">
              {latest.map(m => (
                <li key={m.id}>
                  <Link href={matchPath(clubSlug, m)}>
                    <span className="tp-ov-t"><img src={m.home_team_logo || DEFAULT_CREST} alt="" width={24} height={24} loading="lazy" /><span>{showName(m.home_team_name)}</span></span>
                    <b>{isWinnerOnly(m) ? 'v' : `${m.home_score}–${m.away_score}`}</b>
                    <span className="tp-ov-t"><img src={m.away_team_logo || DEFAULT_CREST} alt="" width={24} height={24} loading="lazy" /><span>{showName(m.away_team_name)}</span></span>
                    {isWinnerOnly(m) && <small>{showName(winnerOnlyName(m))} went through</small>}
                    {m.home_score === m.away_score && m.home_penalty_score != null && <small>{m.home_penalty_score}–{m.away_penalty_score} on penalties</small>}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          {inGroups && (
            <section className="glass-panel tp-card" aria-labelledby="tp-ov-leaders">
              <div className="tp-ov-head">
                <h3 id="tp-ov-leaders"><TrendingUp size={17} aria-hidden="true" />{tournament.format === 'league' ? 'Top of the table' : 'Going through now'}</h3>
                <button type="button" className="tp-ov-more" onClick={() => onTab('standings')}>Full table</button>
              </div>
              {tables.map(t => (
                <div key={t.title || 'all'} className="tp-ov-table">
                  {t.title && <h4>{t.title}</h4>}
                  <ol>
                    {t.rows.map(r => (
                      <li key={r.team_id} className={r.name === myTeam ? 'is-mine' : undefined}>
                        <button type="button" onClick={() => onTeam(r.team_id)}>
                          <img src={r.logo_url || DEFAULT_CREST} alt="" width={22} height={22} loading="lazy" />
                          <span className="tp-ov-t">{r.name}</span>
                          <span className="tp-ov-pts">{r.points} pts</span>
                        </button>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </section>
          )}
        </div>
        {latestWriteup && <WriteupRow w={latestWriteup} />}
        <Prizes tournament={tournament} others={ageGroups} />
        <TournamentRulesCard tournament={tournament} />
        <Contact tournament={tournament} host={host} />
      </div>
    );
  }

  // After the end
  const third = matches.find(m => m.tournament_stage === 'third_place' && m.status === 'completed');
  const thirdWon = third && (third.home_score !== third.away_score ? third.home_score > third.away_score
    : third.winner_side ? third.winner_side === 'home' : (third.home_penalty_score ?? 0) > (third.away_penalty_score ?? 0));
  const roundUp = writeups.find(w => w.kind === 'round-up') ?? writeups[0];
  return (
    <div className="tp-ov">
      <ChampionBanner tournament={tournament} matches={matches} events={ev} showName={showName}
        thirdLine={third ? `Third place: ${showName(thirdWon ? third.home_team_name : third.away_team_name)} beat ${showName(thirdWon ? third.away_team_name : third.home_team_name)}${isWinnerOnly(third) ? '' : ` ${Math.max(third.home_score, third.away_score)}–${Math.min(third.home_score, third.away_score)}${third.home_score === third.away_score ? ' on penalties' : ''}`}.` : null}
        standingsLeader={tournament.format === 'league' ? standings()[0]?.name : undefined} />
      <YourTeam {...mine} ask={false} />
      <PlayerOfTournament tournament={tournament} members={members} />
      {roundUp && <WriteupRow w={roundUp} lead />}
      <section className="tp-sofar glass-panel" aria-label="The tournament in numbers">
        <div><b>{s.played}</b><span>games played</span></div>
        <div><b>{s.goals}</b><span>{s.goals === 1 ? 'goal' : 'goals'}</span></div>
        <div><b>{s.played ? (s.goals / s.played).toFixed(1) : '0'}</b><span>goals a game</span></div>
        <div><b>{s.shootouts}</b><span>penalty shoot-out{s.shootouts === 1 ? '' : 's'}</span></div>
      </section>
      {(s.fewestConceded || s.biggestWin) && (
        <section className="glass-panel tp-card" aria-labelledby="tp-ov-best">
          <div className="tp-ov-head">
            <h3 id="tp-ov-best"><Medal size={17} aria-hidden="true" />Best of the tournament</h3>
            <button type="button" className="tp-ov-more" onClick={() => onTab('stats')}>All stats</button>
          </div>
          <dl className="tp-records">
            {s.fewestConceded && <div><dt>Best defence</dt><dd><span className="tp-teams">{s.fewestConceded.teams.slice(0, 2).map((n, i) => <span key={n} className="tp-team">{i > 0 && 'and '}{showName(n)}</span>)}</span><b>{s.fewestConceded.value} conceded</b></dd></div>}
            {s.mostScored && s.mostScored.value > 0 && <div><dt>Most goals scored</dt><dd><span className="tp-teams">{s.mostScored.teams.slice(0, 2).map((n, i) => <span key={n} className="tp-team">{i > 0 && 'and '}{showName(n)}</span>)}</span><b>{s.mostScored.value}</b></dd></div>}
            {s.biggestWin && <div><dt>Biggest win</dt><dd><Link className="tp-game" href={matchPath(clubSlug, s.biggestWin)}>{showName(s.biggestWin.home_team_name)} {s.biggestWin.home_score}–{s.biggestWin.away_score} {showName(s.biggestWin.away_team_name)}</Link></dd></div>}
          </dl>
        </section>
      )}
      <Contact tournament={tournament} host={host} />
    </div>
  );
}

const ordinal = (n: number) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`; };

/**
 * The visitor's own team at the top of the Overview: its next game, where it sits and its last result,
 * with its games for their calendar. With no team picked, one line asks (saved on this phone only).
 */
function YourTeam({ tournament, matches, participants, standings, showName, clubSlug, hostName, myTeam, pickTeam, ask }: {
  tournament: Tournament;
  matches: Match[];
  participants: TournamentParticipant[];
  standings: (group?: string) => TournamentStanding[];
  showName: (n: string) => string;
  clubSlug: string;
  hostName: string;
  myTeam: string | null;
  pickTeam: (name: string | null) => void;
  ask: boolean;
}) {
  const [changing, setChanging] = useState(false);
  const team = participants.find(p => p.name === myTeam);
  if (participants.length < 2) return null;
  if (!team || changing) {
    if (!ask && !changing) return null;
    const sorted = [...participants].sort((a, b) => a.name.localeCompare(b.name));
    return (
      <div className="glass-panel tp-card tp-yt-ask">
        <p><label htmlFor="tp-yt-pick">Here for one team? Pick yours to see its next game first.</label><small>Saved on this phone only.</small></p>
        <select id="tp-yt-pick" className="form-select" value={team?.name ?? ''} onChange={e => { pickTeam(e.target.value || null); setChanging(false); }}>
          <option value="">Choose a team</option>
          {sorted.map(p => <option key={p.id} value={p.name}>{showName(p.name)}</option>)}
        </select>
      </div>
    );
  }
  const games = matches.filter(m => m.home_team_name === team.name || m.away_team_name === team.name);
  const next = games.find(m => m.status === 'live' || m.status === 'halftime') || games.filter(m => m.status === 'upcoming').sort(soonestFirst)[0];
  const last = games.filter(m => m.status === 'completed').sort(latestFirst)[0];
  const against = (m: Match) => (m.home_team_name === team.name ? m.away_team_name : m.home_team_name);
  const table = tournament.format === 'knockout' ? [] : standings(tournament.format === 'group_knockout' && team.group ? team.group : undefined);
  const pos = table.findIndex(r => r.name === team.name);
  const row = table[pos];
  const where = row && row.played > 0
    ? `${ordinal(pos + 1)} in ${tournament.format === 'group_knockout' && team.group && (tournament.group_count ?? 1) > 1 ? `Group ${team.group}` : 'the table'}, ${row.points} pt${row.points === 1 ? '' : 's'}`
    : null;
  const lastLine = last && (() => {
    const ours = last.home_team_name === team.name ? last.home_score : last.away_score;
    const theirs = last.home_team_name === team.name ? last.away_score : last.home_score;
    if (isWinnerOnly(last)) return `Last: ${winnerOnlyName(last) === team.name ? 'went through' : 'out'} v ${showName(against(last))}`;
    return `Last: ${ours}–${theirs} v ${showName(against(last))}`;
  })();
  const toCome = games.filter(m => m.status === 'upcoming' && m.match_date);
  return (
    <section className="glass-panel tp-card tp-yt" aria-labelledby="tp-yt-name">
      <span className="tp-yt-crest"><img src={team.logo_url || DEFAULT_CREST} alt="" width={42} height={42} loading="lazy" /></span>
      <div className="tp-yt-main">
        <h3 id="tp-yt-name">{showName(team.name)}<small>Your team</small></h3>
        {next ? (
          <p className="tp-yt-next">
            {next.status === 'upcoming'
              ? <>Next: <b>{fixtureWhenLabel(next)}</b> v {against(next) === 'TBD' ? 'opponent to be decided' : showName(against(next))}{next.pitch_label ? `, ${next.pitch_label}` : ''}</>
              : <>On now v {showName(against(next))}: <b>{next.home_team_name === team.name ? next.home_score : next.away_score}–{next.home_team_name === team.name ? next.away_score : next.home_score}</b>{next.pitch_label ? `, ${next.pitch_label}` : ''}</>}
          </p>
        ) : <p className="tp-yt-next">{games.length ? 'No more games to play.' : 'Their games show here once the draw is made.'}</p>}
        {(where || lastLine) && (
          <p className="tp-yt-sub">
            {where && <span>{where}{row.form.length > 0 && <span className="tp-yt-form" aria-label={`Form: ${row.form.join(' ')}`}>{row.form.slice(-5).map((f, i) => <i key={i} className={`is-${f.toLowerCase()}`} aria-hidden="true">{f}</i>)}</span>}</span>}
            {lastLine && <span>{lastLine}</span>}
          </p>
        )}
      </div>
      <div className="tp-yt-acts">
        {toCome.length > 0 && (
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => downloadMatchesIcs(hostName, clubSlug, toCome, `${team.name}-${tournament.name}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}>
            <CalendarPlus size={14} aria-hidden="true" /><span>Add {toCome.length === 1 ? 'the game' : 'games'} to my calendar</span>
          </button>
        )}
        <button type="button" className="tp-yt-change" onClick={() => setChanging(true)}>Change team</button>
      </div>
    </section>
  );
}

type Host = { name: string; contact_email?: string | null; contact_phone?: string | null };

/** Age group, squad size, entry fee and organiser: only the ones the host filled in */
function Details({ tournament: t, host }: { tournament: Tournament; host: Host }) {
  const facts: [string, React.ReactNode, React.ElementType][] = [];
  if (t.age_group) facts.push(['Age group', t.age_group, Users]);
  if (t.max_squad) facts.push(['Squad size', <>Up to {t.max_squad} players<small>a team</small></>, Shirt]);
  if (t.entry_fee_cents) facts.push(['Entry fee', <>
    {/* shortcut: AUD until the public page reads the club's payment currency */}
    {formatMoney(t.entry_fee_cents, 'AUD')}<small>a team{t.entry_deadline && <>, entries close <LocalTime value={t.entry_deadline} /></>}</small>
  </>, BadgeDollarSign]);
  facts.push(['Organiser', t.organiser_name || host.name, Building2]);
  return (
    <dl className="tp-ov-facts tp-ov-facts-in">
      {facts.map(([k, v, Icon]) => <div key={k}><dt><Icon size={15} aria-hidden="true" />{k}</dt><dd>{v}</dd></div>)}
    </dl>
  );
}

const prizeList = (t: Tournament) => (t.prizes ?? []).filter(p => p?.label && p?.prize);

/** This age group's prizes; with several age groups, named "for <age group>" and the others' top prize under them */
function Prizes({ tournament, others }: { tournament: Tournament; others: { tournament: Tournament; href: string }[] }) {
  const list = prizeList(tournament);
  const rest = others.filter(o => o.tournament.id !== tournament.id && prizeList(o.tournament).length);
  if (!list.length && !rest.length) return null;
  const label = (t: Tournament) => t.age_group?.trim() || t.name;
  return (
    <section className="glass-panel tp-card" aria-labelledby="tp-ov-prizes">
      <div className="tp-ov-prizes-head">
        <h3 id="tp-ov-prizes"><Trophy size={17} aria-hidden="true" />Prizes</h3>
        {others.length > 0 && <span>for <b>{label(tournament)}</b></span>}
      </div>
      {list.length ? (
        <ul className="tp-ov-prizes">
          {list.map((p, i) => <li key={`${p.label}-${i}`}><span>{i === 0 && <Award size={16} aria-hidden="true" />}{p.label}</span><b>{p.prize}</b></li>)}
        </ul>
      ) : <p className="tp-ov-prizes-none">No prizes listed for this age group yet.</p>}
      {rest.length > 0 && (
        <div className="tp-ov-prizes-other">
          <span className="tp-ov-prizes-other-label">Other age groups</span>
          {rest.map(({ tournament: t, href }) => {
            const own = prizeList(t);
            return (
              <Link key={t.id} href={href} className="tp-ov-prizes-row">
                <span>{label(t)}<small>{own.length} prize{own.length === 1 ? '' : 's'}</small></span>
                <b>{own[0].label}: {own[0].prize}</b>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** Who to ask: the tournament's own contact, else the host club's public one */
function Contact({ tournament: t, host }: { tournament: Tournament; host: Host }) {
  const own = !!(t.organiser_phone || t.organiser_email);
  const phone = own ? t.organiser_phone : host.contact_phone;
  const email = own ? t.organiser_email : host.contact_email;
  if (!phone && !email) return null;
  return (
    <section className="glass-panel tp-card tp-ov-contact" aria-label="Contact the organiser">
      <p>Questions? <b>{t.organiser_name || host.name}</b> runs this tournament.</p>
      {phone && <a href={`tel:${phone.replace(/[^\d+]/g, '')}`}><Phone size={16} aria-hidden="true" />{phone}</a>}
      {email && <a href={`mailto:${email}`}><Mail size={16} aria-hidden="true" />{email}</a>}
    </section>
  );
}

// A–Z, ignoring a leading "The" so The Real Myagdi sits with the Rs
const sortName = (n: string) => n.replace(/^the\s+/i, '');
const byName = (a: TournamentParticipant, b: TournamentParticipant) => sortName(a.name).localeCompare(sortName(b.name));

// Columns that split the teams into even rows (9 teams: 5 + 4, never 7 + 2); the short row sits centred
const evenCols = (n: number, max: number) => Math.ceil(n / Math.ceil(n / max));

function CrestList({ teams, onTeam, max = 6 }: { teams: TournamentParticipant[]; onTeam: (id: string) => void; max?: number }) {
  const n = teams.length;
  return (
    <ul className="tp-ov-crests" style={{ '--cd': evenCols(n, max), '--cp': evenCols(n, 3) } as React.CSSProperties}>
      {[...teams].sort(byName).map(t => (
        <li key={t.id}>
          <button type="button" onClick={() => onTeam(t.id)}>
            <span className="tp-ov-plate"><TeamCrest team={t} size={48} /></span>
            <span className="tp-ov-name">{t.name}{t.team_type === 'internal' && <small>Host club</small>}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function WriteupRow({ w, lead }: { w: Writeups[number]; lead?: boolean }) {
  return (
    <Link href={w.href} className={`glass-panel tn-row${lead ? ' tp-ov-read' : ''}`}>
      <span className="tn-tag">{WRITEUP_LABELS[w.kind]}{w.at && <>, <LocalTime value={w.at} /></>}</span>
      <span className="tn-head">{w.writeup.headline}</span>
      <span className="tn-lead">{plainText(w.writeup.lead)}</span>
    </Link>
  );
}
