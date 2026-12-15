'use client';

import React, { use, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { QRCodeSVG } from 'qrcode.react';
import { ArrowLeft, Maximize2, Pause, Play, Radio, Trophy } from 'lucide-react';
import { useClub } from '@/lib/club-context';
import { useTournamentSponsors } from '@/lib/use-tournament-sponsors';
import { headerSponsors, titleSponsor } from '@/lib/tournament-sponsors';
import SponsorLogo from '@/components/SponsorLogo';
import LiveMinute from '@/components/LiveMinute';
import { DEFAULT_CREST } from '@/lib/crest';
import { SITE_URL } from '@/lib/seo';
import { GROUP_LETTERS, STAGE_TITLES, compareTournamentMatches, fixtureWhenLabel, isWinnerOnly, winnerOnlyName } from '@/lib/tournament-engine';
import { topScorers } from '@/lib/tournament-stats';
import { juniorPublicName } from '@/lib/teams';
import TournamentMatchdayNotice from '@/components/tournament/TournamentMatchdayNotice';
import '@/components/tournament/hosted.css';

const SLIDE_MS = 10000;
const SLIDE_LABELS = ['On pitch and up next', 'Tables and bracket', 'Top scorers and partners'] as const;

/**
 * Clubhouse / Registration Tent TV Display Mode (/[clubSlug]/tournaments/[tournamentId]/board).
 * Full-bleed dark 16:9 board that auto-rotates every 10s across Live/Next games, Group Tables/Bracket,
 * and Golden Boot + Main Sponsor spotlight, with a permanent partner bar and QR code.
 */
export default function TournamentTvBoardPage({
  params,
}: {
  params: Promise<{ clubSlug: string; tournamentId: string }>;
}) {
  const { clubSlug, tournamentId } = use(params);
  const { clubs, selectClubBySlug, tournaments, tournamentParticipants, matches, matchEvents, getTournamentStandings } = useClub();
  const club = selectClubBySlug(clubSlug) || clubs[0];
  const tournament = tournaments.find(t => t.id === tournamentId);
  const { sponsors } = useTournamentSponsors(tournament?.id);

  const [slide, setSlide] = useState(0);
  const [paused, setPaused] = useState(false);
  const [clock, setClock] = useState('');

  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
    tick();
    const id = setInterval(tick, 15000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => setSlide(s => (s + 1) % 3), SLIDE_MS);
    return () => clearInterval(id);
  }, [paused]);

  const tourneyMatches = useMemo(
    () => (tournament ? matches.filter(m => m.tournament_id === tournament.id).sort(compareTournamentMatches) : []),
    [matches, tournament]
  );
  const participants = useMemo(
    () => (tournament ? tournamentParticipants.filter(p => p.tournament_id === tournament.id) : []),
    [tournamentParticipants, tournament]
  );

  if (!tournament || !club) {
    return (
      <div className="tvb-shell" data-theme="dark">
        <div className="tvb-empty">
          <h1>Tournament Board</h1>
          <p>Loading tournament data…</p>
          <Link href={`/${clubSlug}/tournaments`} className="btn btn-secondary btn-sm">Back to tournaments</Link>
        </div>
      </div>
    );
  }

  const liveMatches = tourneyMatches.filter(m => m.status === 'live' || m.status === 'halftime');
  const nextMatches = tourneyMatches.filter(m => m.status === 'upcoming' && m.home_team_name !== 'TBD').slice(0, 4);
  const recentDone = tourneyMatches.filter(m => m.status === 'completed').slice(-4).reverse();
  const mainSponsor = titleSponsor(sponsors);
  const stripPartners = headerSponsors(sponsors);
  const scorers = topScorers(tourneyMatches, matchEvents).slice(0, 6);
  const showName = (n: string) => (tournament.is_junior ? juniorPublicName(n) : n);
  const publicUrl = `${typeof window !== 'undefined' ? window.location.origin : SITE_URL}/${club.slug}/tournaments/${tournament.id}`;

  const toggleFullscreen = () => {
    if (typeof document === 'undefined') return;
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  };

  return (
    <div className="tvb-shell" data-theme="dark">
      {/* Top Bar */}
      <header className="tvb-top">
        <div className="tvb-brand">
          <Link href={`/${club.slug}/tournaments/${tournament.id}`} className="tvb-back" title="Back to tournament page">
            <ArrowLeft size={16} aria-hidden="true" />
          </Link>
          {mainSponsor && (
            <div className="tvb-presenter">
              {mainSponsor.logo_url ? (
                <span className="tvb-presenter-pill">
                  <SponsorLogo src={mainSponsor.logo_url} name={mainSponsor.name} height={26} loading="eager" style={{ maxWidth: 110 }} />
                </span>
              ) : (
                <span className="tvb-presenter-pill">{mainSponsor.name}</span>
              )}
              <span className="tvb-presents-word">presents</span>
            </div>
          )}
          <div>
            <h1 className="tvb-title">{tournament.name}</h1>
            <div className="tvb-sub">
              {tournament.venue || club.name}{clock ? `, ${clock}` : ''}
            </div>
          </div>
        </div>

        <div className="tvb-controls">
          {liveMatches.length > 0 && (
            <span className="tvb-live-pill">
              <Radio size={14} aria-hidden="true" />
              {liveMatches.length} {liveMatches.length === 1 ? 'pitch' : 'pitches'} live
            </span>
          )}
          <div className="tvb-dots" role="tablist" aria-label="Display slides">
            {SLIDE_LABELS.map((lbl, i) => (
              <button
                key={lbl}
                type="button"
                role="tab"
                aria-selected={slide === i}
                className={`tvb-dot${slide === i ? ' is-on' : ''}`}
                onClick={() => setSlide(i)}
              >
                {i + 1}. {lbl}
              </button>
            ))}
          </div>
          <button type="button" className="tvb-icon-btn" onClick={() => setPaused(p => !p)} aria-label={paused ? 'Resume rotation' : 'Pause rotation'}>
            {paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
          </button>
          <button type="button" className="tvb-icon-btn" onClick={toggleFullscreen} aria-label="Toggle fullscreen">
            <Maximize2 size={15} aria-hidden="true" />
          </button>
        </div>
      </header>

      <TournamentMatchdayNotice tournament={tournament} compact />

      {/* Main Rotating Canvas */}
      <main className="tvb-body">
        {slide === 0 && (
          <div className="tvb-slide">
            <h2 className="tvb-slide-h">{liveMatches.length > 0 ? 'On pitch now' : 'Latest results'}</h2>
            <div className="tvb-match-grid">
              {(liveMatches.length > 0 ? liveMatches : recentDone).slice(0, 4).map(m => (
                <div key={m.id} className={`tvb-match-card${m.status === 'live' || m.status === 'halftime' ? ' is-live' : ''}`}>
                  <div className="tvb-match-meta">
                    <span>{m.pitch_label || 'Pitch TBC'}{m.tournament_group ? `, ${m.tournament_group}` : ''}</span>
                    {m.status === 'live' ? (
                      <span className="tvb-live-text">Live <LiveMinute match={m} />&apos;</span>
                    ) : m.status === 'halftime' ? (
                      <span className="tvb-live-text">Half time</span>
                    ) : (
                      <span>FT</span>
                    )}
                  </div>
                  <div className="tvb-match-score">
                    <span className="tvb-team">
                      <img src={m.home_team_logo || DEFAULT_CREST} alt="" width={34} height={34} />
                      <b>{showName(m.home_team_name)}</b>
                    </span>
                    <span className="tvb-digits">{m.home_score ?? 0}–{m.away_score ?? 0}</span>
                    <span className="tvb-team is-right">
                      <b>{showName(m.away_team_name)}</b>
                      <img src={m.away_team_logo || DEFAULT_CREST} alt="" width={34} height={34} />
                    </span>
                  </div>
                </div>
              ))}
              {liveMatches.length === 0 && recentDone.length === 0 && (
                <div className="tvb-card-muted">Matches will appear here as soon as kick-off starts.</div>
              )}
            </div>

            {nextMatches.length > 0 && (
              <div className="tvb-upnext">
                <span className="tvb-upnext-kicker">Up next</span>
                <div className="tvb-upnext-list">
                  {nextMatches.map(m => (
                    <div key={m.id} className="tvb-upnext-item">
                      <b>{fixtureWhenLabel(m) || 'TBC'}</b>
                      {m.pitch_label && <span className="tvb-pitch-tag">{m.pitch_label}</span>}
                      <span>{showName(m.home_team_name)} v {showName(m.away_team_name)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {slide === 1 && (
          <div className="tvb-slide">
            <h2 className="tvb-slide-h">{tournament.format === 'knockout' ? 'Knockout stage' : 'Standings'}</h2>
            {tournament.format === 'knockout' ? (
              <div className="tvb-match-grid">
                {tourneyMatches.slice(0, 6).map(m => (
                  <div key={m.id} className="tvb-match-card">
                    <div className="tvb-match-meta">
                      <span>{STAGE_TITLES[m.tournament_stage || ''] || 'Match'}</span>
                      <span>{m.status === 'completed' ? (isWinnerOnly(m) ? `${showName(winnerOnlyName(m))} through` : 'Full time') : m.status === 'cancelled' ? 'No result' : fixtureWhenLabel(m) || 'TBC'}</span>
                    </div>
                    <div className="tvb-match-score">
                      <span className="tvb-team"><b>{showName(m.home_team_name)}</b></span>
                      <span className="tvb-digits">{m.status === 'upcoming' || m.status === 'cancelled' || isWinnerOnly(m) ? 'v' : `${m.home_score ?? 0}–${m.away_score ?? 0}`}</span>
                      <span className="tvb-team is-right"><b>{showName(m.away_team_name)}</b></span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="tvb-tables-grid">
                {(tournament.format === 'group_knockout'
                  ? GROUP_LETTERS.slice(0, tournament.group_count ?? 1).map(g => ({ title: `Group ${g}`, rows: getTournamentStandings(tournament.id, g) }))
                  : [{ title: tournament.name, rows: getTournamentStandings(tournament.id) }]
                ).map(grp => (
                  <div key={grp.title} className="tvb-table-card">
                    <h3>{grp.title}</h3>
                    <table>
                      <thead>
                        <tr><th>#</th><th>Team</th><th>P</th><th>GD</th><th>Pts</th></tr>
                      </thead>
                      <tbody>
                        {grp.rows.slice(0, 6).map((r, i) => (
                          <tr key={r.team_id}>
                            <td>{i + 1}</td>
                            <td className="tvb-td-team">
                              <img src={r.logo_url || DEFAULT_CREST} alt="" width={20} height={20} />
                              <span>{r.name}</span>
                            </td>
                            <td>{r.played}</td>
                            <td>{r.goal_difference > 0 ? `+${r.goal_difference}` : r.goal_difference}</td>
                            <td className="tvb-td-pts">{r.points}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {slide === 2 && (
          <div className="tvb-slide tvb-split">
            <div className="tvb-table-card">
              <h3><Trophy size={16} aria-hidden="true" /> Golden Boot Race</h3>
              {scorers.length > 0 ? (
                <ol className="tvb-scorers">
                  {scorers.map((s, i) => (
                    <li key={`${s.name}-${s.team}`}>
                      <span className="tvb-rank">{i + 1}</span>
                      <span className="tvb-scorer-name">
                        <b>{showName(s.name)}</b>
                        <small>{s.team}</small>
                      </span>
                      <span className="tvb-scorer-goals">{s.goals}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="tvb-card-muted">Goal scorers will appear here once goals are logged ({participants.length} teams competing).</p>
              )}
            </div>

            <div className="tvb-sponsor-hero">
              <span className="tvb-sponsor-kicker">
                {mainSponsor ? 'Proudly presented by' : `Hosted by ${club.name}`}
              </span>
              {mainSponsor ? (
                <>
                  <div className="tvb-sponsor-pill-lg">
                    {mainSponsor.logo_url && (
                      <SponsorLogo src={mainSponsor.logo_url} name={mainSponsor.name} height={54} loading="eager" style={{ maxWidth: 220 }} />
                    )}
                    <span>{mainSponsor.name}</span>
                  </div>
                  {mainSponsor.website_url && (
                    <span className="tvb-sponsor-site">
                      {mainSponsor.website_url.replace(/^https?:\/\//i, '').replace(/\/$/, '')}
                    </span>
                  )}
                </>
              ) : (
                <div className="tvb-sponsor-pill-lg">{club.name}</div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Permanent Footer: Sponsors + Live QR */}
      <footer className="tvb-foot">
        <div className="tvb-partners">
          {(mainSponsor || stripPartners.length > 0) && (
            <>
              <span className="tvb-partners-label">Partners</span>
              {mainSponsor && <span className="tvb-partner-chip">{mainSponsor.name}</span>}
              {stripPartners.slice(0, 5).map(p => (
                <span key={p.id} className="tvb-partner-chip">{p.name}</span>
              ))}
            </>
          )}
        </div>
        <div className="tvb-qr">
          <div className="tvb-qr-box">
            <QRCodeSVG value={publicUrl} size={44} level="L" bgColor="#FFFFFF" fgColor="#070A0F" />
          </div>
          <div>
            <strong>Scan for live tables on your phone</strong>
            <span>{publicUrl.replace(/^https?:\/\//i, '')}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
