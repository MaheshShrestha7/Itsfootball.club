'use client';

import React, { useState, useMemo, useEffect, Fragment } from 'react';
import { isListedClub } from '@/lib/public-tournaments';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import PlatformNavbar from '@/components/PlatformNavbar';
import Footer from '@/components/Footer';
import { useClub, validateClubSlug } from '@/lib/club-context';
import { FOOTBALL_COLOR_PALETTES, evaluateColorContrast } from '@/lib/theme-utils';
import { DEFAULT_CREST } from '@/lib/crest';
import './home.css';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { trackPlatformVisit } from '@/lib/platform-tracking';
import { HOMEPAGE_FAQS } from '@/lib/schema';
import type { HomeResultRow, HomeUpcomingRow, LatestNewsRow, LatestPhotoRow } from '@/lib/supabase/club-lookup';
import FootballBand from '@/components/FootballBand';
import HomeClubsStrip from '@/components/HomeClubsStrip';
import HomeLatestShelves from '@/components/HomeLatestShelves';
import HomeNewsRail from '@/components/HomeNewsRail';
import type { HomePulseItem } from '@/lib/home-pulse';
import RoleCards from '@/components/RoleCards';
import { ClubTable, CupCard, GameOfWeek, HomeCounters, HeroBoard, clubForm, scoreGames, uniqueGames } from '@/components/HomeScores';
import type { ClubTableRow, HomeCounts, HomeCup, HomeGameOfWeek } from '@/lib/home-scores';
import { TOOL_GROUPS, TOOLS_HUB } from '@/lib/tool-pages';
import { TOOL_GROUP_ICONS } from '@/components/tool-group-icons';
import { GUIDES, GUIDES_HUB } from '@/lib/guides';
import { GROUNDS_PATH } from '@/lib/grounds';
import type { NearYouArea } from '@/lib/local-clubs';

// HS-3: the guides club volunteers ask about most (rules, fees, wet grounds, starting out)
const HOME_GUIDES = ['/guides/miniroos-rules-by-age', '/guides/2027-football-australia-registration-fees', '/guides/is-the-ground-closed-after-rain-sydney-councils', '/guides/how-to-start-a-football-club-in-australia']
  .map(path => GUIDES.find(g => g.path === path)).filter(g => g !== undefined);

/** Club blocks shown before "See all clubs" takes the last slot */
const HOME_CLUB_BLOCKS = 12;

export default function PlatformHomePage({
  latestNews = [], latestPhotos = [], results = [], upcoming = [], pulse = [],
  gameOfWeek = null, counts = { games: null, goals: null, news: null }, clubTable = [], cup = null, nearYou = [],
}: {
  latestNews?: LatestNewsRow[]; latestPhotos?: LatestPhotoRow[]; results?: HomeResultRow[]; upcoming?: HomeUpcomingRow[]; pulse?: HomePulseItem[];
  gameOfWeek?: HomeGameOfWeek | null; counts?: HomeCounts; clubTable?: ClubTableRow[]; cup?: HomeCup | null;
  /** Council areas with a closures page (and, where indexable, a clubs page): HS-7 */
  nearYou?: NearYouArea[];
}) {
  const router = useRouter();
  const { clubs: allClubs, matches } = useClub();
  // Tournament-only clubs (public tournament pages) aren't clubs to show off
  const clubs = useMemo(() => allClubs.filter(isListedClub), [allClubs]);
  const liveClubIds = useMemo(() => new Set(matches.filter(m => m.status === 'live' || m.status === 'halftime').map(m => m.club_id)), [matches]);
  // A full grid of blocks; past that, the last block links to the directory
  const clubBlocks = clubs.length > HOME_CLUB_BLOCKS ? clubs.slice(0, HOME_CLUB_BLOCKS - 1) : clubs;
  const hasLatestContent = useMemo(() => {
    const ids = new Set(clubs.map(c => c.id));
    return (
      upcoming.some(u => ids.has(u.club_id) && u.kind !== 'match') ||
      latestNews.some(n => ids.has(n.club_id)) ||
      latestPhotos.some(p => ids.has(p.club_id))
    );
  }, [clubs, upcoming, latestNews, latestPhotos]);

  useEffect(() => {
    trackPlatformVisit('/');
  }, []);

  // Hero playground: the visitor's club name + colours drive the player's kit and the live demo below
  const [clubName, setClubName] = useState('');
  const [paletteIdx, setPaletteIdx] = useState(0);
  const palette = FOOTBALL_COLOR_PALETTES[paletteIdx];
  const onPrimary = evaluateColorContrast(palette.primary).bestTextColor;
  const slugCheck = useMemo(() => validateClubSlug(clubName, allClubs), [clubName, allClubs]);

  // Scores across every listed club (HP-1..HP-3): live, then results, then kick-offs
  const games = useMemo(() => scoreGames(clubs, results, upcoming), [clubs, results, upcoming]);
  const form = useMemo(() => clubForm(games), [games]);
  const shown = useMemo(() => uniqueGames(games), [games]);
  const gotwClub = gameOfWeek ? clubs.find(c => c.id === gameOfWeek.club_id) : undefined;
  // The Game of the week sits beside the board, so the board doesn't list it again
  const boardGames = gameOfWeek && gotwClub ? shown.filter(g => g.id !== gameOfWeek.id) : shown;

  const claim = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams({ palette: String(paletteIdx) });
    if (clubName.trim()) params.set('name', clubName.trim());
    router.push(`/create-club?${params}`);
  };

  // The closing block's address box goes to the same place as the hero's
  const [closeName, setCloseName] = useState('');
  const claimClose = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (closeName.trim()) params.set('name', closeName.trim());
    router.push(`/create-club${params.size ? `?${params}` : ''}`);
  };


  return (
    <div className="lp" style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <PlatformNavbar />
      <HomeNewsRail items={pulse} />

      {/* ================= HERO ================= */}
      <section
        className="lp-hero"
        style={{
          '--lp-p': palette.primary,
          '--lp-s': palette.secondary,
          '--lp-a': palette.accent,
          '--lp-on-p': onPrimary,
        } as React.CSSProperties}
      >
        <div className="container lp-hero-stage">
          <div className="lp-hero-upper">
            <div className="lp-hero-left">
              <div className="lp-hero-text">
              {/* No hidden keyword text in the H1 (Google treats it as hidden text); the definition below carries the keywords */}
              <h1 className="lp-h1 lp-h1-stack">
                <span>Football.</span> <span>Community.</span> <span>Passion.</span>
              </h1>

              {/* Words rise in one by one, then "operating system" gets a club-colour underline (CSS only, see .lp-tw) */}
              <p className="lp-hero-tag">
                {['The', 'complete', 'football', 'club'].map((w, i) => (
                  <Fragment key={w}><span className="lp-tw" style={{ '--i': i } as React.CSSProperties}>{w}</span>{' '}</Fragment>
                ))}
                <span className="lp-tw lp-tag-os" style={{ '--i': 4 } as React.CSSProperties}>operating system.</span>
              </p>
              <p className="lp-hero-sub">
                Free football club management software — website, live match centre and member passes for grassroots clubs.
              </p>
              </div>

              {/* 2026-12-09 markup: the player moves under the sentence, turned to face the live scores */}
              <div className="lp-hero-play">
              <FootballBand kit={palette.primary} />
              {/* Claim URL */}
              <form className="lp-claim" onSubmit={claim}>
                <div className="lp-claim-field">
                  <label htmlFor="lp-club-name" className="lp-claim-prefix">itsfootball.club/</label>
                  <input
                    id="lp-club-name"
                    value={clubName}
                    onChange={e => setClubName(e.target.value)}
                    placeholder="yourclub"
                    autoComplete="off"
                    maxLength={60}
                    aria-describedby="lp-claim-status"
                  />
                </div>
                <button type="submit" className="lp-claim-btn">
                  Claim URL
                </button>
              </form>
              </div>

              {/* Owner 2026-12-10: status + colours sit under the player column, so the scores line up with the address box */}
              <div className="lp-hero-under">
              <div
                id="lp-claim-status"
                aria-live="polite"
                className={`lp-claim-status ${clubName.trim() ? (slugCheck.valid ? 'ok' : 'bad') : ''}`}
              >
                {!clubName.trim() ? null : slugCheck.valid ? (
                  <><CheckCircle2 size={15} /> itsfootball.club/{slugCheck.cleanSlug} looks free. Claim it before someone else does.</>
                ) : (
                  <><AlertCircle size={15} /> {slugCheck.error}</>
                )}
              </div>

              {/* Club colours: repaint his kit */}
              <div className="lp-color-kit-section">
                <div className="lp-swatches-col">
                  <span className="lp-swatches-label" id="lp-colours-label">Club colours</span>
                  <div className="lp-swatch-boxes" role="group" aria-labelledby="lp-colours-label">
                    {FOOTBALL_COLOR_PALETTES.map((p, i) => (
                      <button
                        key={p.name}
                        type="button"
                        className={`lp-swatch-box ${paletteIdx === i ? 'is-active' : ''}`}
                        style={{ background: `linear-gradient(135deg, ${p.primary} 0 50%, ${p.accent} 50% 100%)` }}
                        onClick={() => setPaletteIdx(i)}
                        aria-label={p.name}
                        aria-pressed={paletteIdx === i}
                        title={p.name}
                      />
                    ))}
                  </div>
                  <span className="lp-swatch-name">{palette.name}</span>
                </div>

              </div>
              </div>

            </div>

            {/* Right: live scores in a tab panel (moved up from "This weekend's scores.") */}
            <div className="lp-hero-right lp-hero-scores">
              {boardGames.length > 0
                ? <HeroBoard games={boardGames} moreHref="/scores" />
                : <div className="sc-board lp-scores-empty"><p>No games this weekend yet.</p><Link href="/scores" className="hm-link">All scores</Link></div>}
            </div>
          </div>

        </div>
      </section>

      {/* ================= CLUBS ORB STRIP: auto-scrolling circular club crests ================= */}
      <HomeClubsStrip clubs={clubs} liveClubIds={liveClubIds} form={form} />

      {/* ================= SCORES (HP-2): this weekend's games + the Game of the week picked in Mission Control ================= */}
      {gameOfWeek && gotwClub && (
        <section className="hm-sec" aria-labelledby="sc-h">
          <div className="container">
            <div className="hv-head">
              <h2 id="sc-h" className="hv-h2">Grassroots football game of the week.</h2>
            </div>
            <div className="sc-grid is-one">
              <GameOfWeek game={gameOfWeek} club={gotwClub} />
            </div>
          </div>
        </section>
      )}

      {/* ================= LATEST: newest album, results board, news headlines (real club data only) ================= */}
      {clubs.length > 0 && (
        <section className="hm-sec" aria-labelledby="hm-clubs-h">
          <div className="container">
            <div className="hv-head">
              <h2 id="hm-clubs-h" className="hv-h2">Latest from grassroots football clubs.</h2>
              <Link href="/clubs" className="hm-link">All {clubs.length} {clubs.length === 1 ? 'club' : 'clubs'}</Link>
            </div>
            {hasLatestContent ? (
              <HomeLatestShelves
                clubs={clubs}
                upcoming={upcoming}
                latestNews={latestNews}
                latestPhotos={latestPhotos}
              />
            ) : (
              <div className="hm-crests">
                {clubBlocks.map(club => (
                  <Link key={club.id} href={`/${club.slug}`} className="hm-crest">
                    <img src={club.logo_url || DEFAULT_CREST} alt="" width={30} height={30} loading="lazy" decoding="async" />
                    {club.name}
                    {liveClubIds.has(club.id) && <span className="hm-game-live">Live</span>}
                  </Link>
                ))}
                {clubBlocks.length < clubs.length && (
                  <Link href="/clubs" className="hm-crest hm-crest-more">+{clubs.length - clubBlocks.length} more</Link>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ================= NUMBERS (HP-5): real totals, and the role cards that used to sit beside the demo ================= */}
      <section className="hm-sec" aria-labelledby="sc-count-h">
        <div className="container">
          <div className="hv-head">
            <h2 id="sc-count-h" className="hv-h2">Games, goals and clubs so far.</h2>
          </div>
          <HomeCounters counts={counts} />
        </div>
      </section>

      {/* ================= LEADERS (HP-6, HP-7): club table + the pinned cup ================= */}
      {(clubTable.some(r => clubs.some(c => c.id === r.club_id)) || cup) && (
        <section className="hm-sec" aria-labelledby="sc-lead-h">
          <div className="container">
            <div className="hv-head">
              <h2 id="sc-lead-h" className="hv-h2">Top grassroots clubs this season.</h2>
            </div>
            <div className="sc-grid is-even">
              <ClubTable rows={clubTable} clubs={clubs} />
              {cup && <CupCard cup={cup} />}
            </div>
          </div>
        </section>
      )}

      {/* "Find your part" + What is: after the club table (owner 2026-12-10, was under the crests) */}
      <div className="container lp-roles-row"><RoleCards /></div>

      {/* ================= HS-1: what the platform is, in plain words search engines and AI answers can quote ================= */}
      <section className="hm-sec" aria-labelledby="hm-what-h">
        <div className="container hm-what">
          <h2 id="hm-what-h" className="hv-h2">What is itsfootball.club?</h2>
          <div>
            <p className="hm-what-lead">itsfootball.club is free club management software for grassroots and junior football clubs in Australia. Each club gets its own website, a live match centre, player availability and lineups, digital member passes and online fees, all run by volunteers from one dashboard.</p>
            <p>It costs clubs nothing. Parents and supporters follow games in any browser, with nothing to install, and members can add the club&apos;s <Link href="/football-club-app">football club app</Link> to their home screen. It&apos;s <Link href="/about">built in Sydney</Link>.</p>
            <dl className="hm-what-facts">
              <div><dt>Made for</dt><dd>Grassroots, junior and 35+ clubs</dd></div>
              <div><dt>Costs a club</dt><dd>Nothing, no card needed</dd></div>
              <div><dt>Where</dt><dd>Australia, built in Sydney</dd></div>
              <div><dt>Works on</dt><dd>Any phone or computer</dd></div>
            </dl>
          </div>
        </div>
      </section>

      {/* ================= HS-2: the free tools, linked from the page with the most links pointing at it ================= */}
      <section className="hm-sec" aria-labelledby="hm-tools-h">
        <div className="container">
          <div className="hv-head">
            <h2 id="hm-tools-h" className="hv-h2">Free football tools for coaches.</h2>
            <Link href={TOOLS_HUB.path} className="hm-link">All free tools</Link>
          </div>
          <div className="hm-tools">
            {TOOL_GROUPS.flatMap(g => g.main.map(t => {
              const { Icon, color } = TOOL_GROUP_ICONS[g.id];
              return (
                <Link key={t.path} href={t.path} className="hm-tool">
                  <span className="hm-tool-ic" style={{ color }} aria-hidden="true"><Icon size={22} /></span>
                  <span><b>{t.label}</b><small>{t.blurb}</small></span>
                </Link>
              );
            }))}
          </div>
        </div>
      </section>

      {/* ================= HS-3: guides for volunteers ================= */}
      <section className="hm-sec" aria-labelledby="hm-guides-h">
        <div className="container">
          <div className="hv-head">
            <h2 id="hm-guides-h" className="hv-h2">Guides for club volunteers.</h2>
            <Link href={GUIDES_HUB.path} className="hm-link">All guides</Link>
          </div>
          <div className="hm-guides">
            {HOME_GUIDES.map(g => (
              <Link key={g.path} href={g.path} className="hm-guide">
                <b>{g.label}</b>
                <span>{g.blurb}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ================= HS-7: area pages (clubs by council + ground closures), so Google finds them from the home page ================= */}
      {nearYou.length > 0 && (
        <section className="hm-sec" aria-labelledby="hm-near-h">
          <div className="container">
            <div className="hv-head">
              <h2 id="hm-near-h" className="hv-h2">Football clubs and grounds near you.</h2>
              <Link href={GROUNDS_PATH} className="hm-link">All grounds</Link>
            </div>
            <ul className="hm-areas">
              {nearYou.map(a => (
                <li key={a.key} className="hm-area">
                  <b>{a.place} <small>{a.state}</small></b>
                  <span>
                    {a.clubsPath && <Link href={a.clubsPath}>Football clubs in {a.place}</Link>}
                    <Link href={a.closuresPath}>{a.place} ground closures</Link>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* ================= FAQ: questions only until opened (FAQPage schema) ================= */}
      <section className="hm-sec" aria-labelledby="hm-faq-h">
        <div className="container">
          <div className="hv-head">
            <h2 id="hm-faq-h" className="hv-h2">Soccer club management software FAQ.</h2>
            <Link href="/faq" className="hm-link">All answers</Link>
          </div>
          <div className="hm-faq-list hv-faq">
            {HOMEPAGE_FAQS.map(f => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ================= CLOSE: the hero's action again ================= */}
      <section className="hm-sec hm-sec-last">
        <div className="container">
          <div className="hm-block hv-close">
            <h2 className="hm-h2 hv-h2">Your club&apos;s address is waiting.</h2>
            <div>
              <form className="hv-claim" onSubmit={claimClose}>
                <label htmlFor="hv-club-name">itsfootball.club/</label>
                <input id="hv-club-name" value={closeName} onChange={e => setCloseName(e.target.value)} placeholder="yourclub" autoComplete="off" maxLength={60} />
                <button type="submit">Claim it</button>
              </form>
              {/* The $0 band folded in here: one place for the price */}
              <p className="hv-price"><b>$0</b> a month. No bank card.</p>
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
