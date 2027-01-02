'use client';

import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { AlertTriangle, Check, Copy, ExternalLink, Play, Video } from 'lucide-react';
import { useClub } from '@/lib/club-context';
import ReviewSaveNote from '@/components/admin/ReviewSaveNote';
import Switch from '@/components/admin/Switch';
import PopupPanel from '@/components/PopupPanel';
import YearStory from '@/components/year/YearStory';
import YearVideoDialog from '@/components/year/YearVideoDialog';
import { clubTimeZone, formatDate, siteDay } from '@/lib/dates';
import { SITE_URL } from '@/lib/slugs';
import { clubTeamsOf, juniorMemberIds } from '@/lib/teams';
import type { MatchStatLine } from '@/lib/match-stats';
import { loadSeasonRecords } from '@/lib/use-season-review';
import { useYearPublished, useYearSettings } from '@/lib/use-year-review';
import { buildYearReview, defaultReviewYear, YEAR_CARDS, yearPhotos, yearReviewPath, type YearCardId, type YearReview } from '@/lib/year-review';
import { cardSeconds, drawStoryCard, loadStoryArt, STORY_H, STORY_W } from '@/lib/year-story';
import './year-review.css';

const PLACES = [['cover', 'the cover'], ['cup', 'our own cup'], ['events', 'our events']] as const;

/** The first card, as visitors will see it */
function CoverPreview({ review }: { review: YearReview }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const first = JSON.stringify([review.cards[0], review.club]);
  useEffect(() => {
    let live = true;
    void loadStoryArt({ ...review, cards: review.cards.slice(0, 1) }).then(art => {
      const ctx = ref.current?.getContext('2d');
      if (!live || !ctx) return;
      ctx.setTransform(0.5, 0, 0, 0.5, 0, 0);
      drawStoryCard(ctx, art, review.cards[0], cardSeconds(review.cards[0], art), { h: STORY_H });
    });
    return () => { live = false; };
    // Redrawn when the cover itself changes, not on every switch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first]);
  return <canvas ref={ref} width={STORY_W / 2} height={STORY_H / 2} className="yr-cover" role="img" aria-label={`Cover of ${review.club.name}’s ${review.year}`} />;
}

/**
 * Admin > Year in review: the club's year as a story, built from what's already saved. The admin turns
 * cards off, picks photos, watches it, then publishes a copy at /{club}/{year}.
 */
export default function YearReviewAdminPage({ params }: { params: Promise<{ clubSlug: string }> }) {
  const { clubSlug } = use(params);
  const { clubs, selectClubBySlug, members, matches, matchEvents, events, sponsors, gallery, clubTeams, clubTeamMembers, tournaments, tournamentParticipants } = useClub();
  const club = selectClubBySlug(clubSlug) || clubs[0];
  const zone = clubTimeZone(club);
  const [now] = useState(() => Date.now());
  const today = siteDay(new Date(now).toISOString(), zone);
  const [year, setYear] = useState(() => defaultReviewYear(today));
  const years = useMemo(() => {
    const seen = [...matches.filter(m => m.club_id === club.id).map(m => m.match_date), ...events.filter(e => e.club_id === club.id).map(e => e.start_time)]
      .filter(Boolean).map(d => Number(siteDay(d, zone).slice(0, 4))).filter(y => y <= Number(today.slice(0, 4)));
    return [...new Set([defaultReviewYear(today), ...seen])].sort((a, b) => b - a).slice(0, 5);
  }, [matches, events, club.id, zone, today]);

  const { settings, change, ready, failed, saveState, retry } = useYearSettings(club.id, year);
  const live = useYearPublished(club.id, year);

  // Who played and scored in each game, read once per year
  const matchIds = useMemo(() => matches.filter(m => m.club_id === club.id && m.status === 'completed' && siteDay(m.match_date, zone).startsWith(`${year}-`)).map(m => m.id), [matches, club.id, zone, year]);
  const linesKey = `${club.id}:${year}:${matchIds.length}`;
  const [lines, setLines] = useState<{ key: string; data: Record<string, MatchStatLine[]> } | null>(null);
  useEffect(() => {
    let on = true;
    void loadSeasonRecords({ clubId: club.id, matchIds, eventIds: [], sponsorIds: [], from: null, to: null, committee: false })
      .then(r => { if (on) setLines({ key: linesKey, data: r.statLines }); });
    return () => { on = false; };
    // linesKey sums up the ids
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linesKey]);

  const photos = useMemo(() => yearPhotos({ club, year, gallery, events }), [club, year, gallery, events]);
  const built = useMemo(() => {
    if (lines?.key !== linesKey || (!ready && !failed)) return null;
    const clubMembers = members.filter(m => m.club_id === club.id);
    const teams = clubTeamsOf(clubTeams, club.id);
    return buildYearReview({
      club, year, teams, members: clubMembers, juniorIds: juniorMemberIds(clubMembers, teams, clubTeamMembers),
      matches, matchEvents, statLines: lines.data, events, tournaments, participants: tournamentParticipants, gallery, sponsors, settings, now,
    });
  }, [lines, linesKey, ready, failed, club, year, members, clubTeams, clubTeamMembers, matches, matchEvents, events, tournaments, tournamentParticipants, gallery, sponsors, settings, now]);

  const [open, setOpen] = useState<'story' | 'video' | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const [copied, setCopied] = useState(false);
  const review = built?.review;
  // Postgres hands the saved copy back with its keys in another order
  const changed = !!review && !!live.report && sorted(review) !== sorted(live.report);
  const link = club.custom_domain ? `https://${club.custom_domain}/${year}` : `${SITE_URL}${yearReviewPath(club.slug, year)}`;
  const toggle = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter(y => y !== x) : [...list, x]);
  const kept = photos.filter(p => !settings.photosOff.includes(p.id));
  const has = (id: YearCardId) => !!built?.available.includes(id) && !settings.off.includes(id);

  return (
    <div className="rv-page yr-page">
      <div className="admin-head">
        <div>
          <h1>Year in review</h1>
          <p>Your club&apos;s year as a story people can tap through and share. We build it from what is already saved. You check it, then publish.</p>
        </div>
        <div className="admin-head-actions">
          <ReviewSaveNote state={saveState} retry={() => void retry()} idle={ready ? 'Changes save by themselves' : ''} />
          {years.length > 1 && (
            <select data-view-ok className="form-select" style={{ width: 'auto' }} aria-label="Year" value={year} onChange={e => setYear(Number(e.target.value))}>
              {years.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          )}
        </div>
      </div>

      {!built || !review ? <p className="text-meta" role="status">Putting your {year} together…</p> : (
        <>
        {built.checks.length > 0 && (
          <section className="admin-panel yr-check" aria-labelledby="yr-check">
            <div className="admin-panel-head"><h2 id="yr-check">{built.checks.length === 1 ? 'Check one result first' : `Check ${built.checks.length} results first`}</h2></div>
            <div className="rv-pad">
              {built.checks.map(c => (
                <div key={c.matchId} className="rv-flag">
                  <AlertTriangle size={16} aria-hidden="true" />
                  <span>{c.text} <Link href={`/${club.slug}/admin/matches?open=${c.matchId}`}>Open the game</Link></span>
                </div>
              ))}
            </div>
          </section>
        )}
        <div className="yr-grid">
          <div className="rv-stack">
            <section className="admin-panel" aria-labelledby="yr-cards">
              <div className="admin-panel-head"><h2 id="yr-cards">Cards in the story</h2><span className="admin-meta">Turn off anything you don&apos;t want people to see</span></div>
              <ul className="yr-rows">
                {YEAR_CARDS.filter(c => built.available.includes(c.id)).map(c => (
                  <li key={c.id} className={settings.off.includes(c.id) ? 'is-off' : ''}>
                    <div><b>{c.name}</b><small>{c.from}</small></div>
                    {c.always ? <span className="text-meta">Always on</span>
                      : <Switch checked={!settings.off.includes(c.id)} label={c.name} disabled={!ready} onChange={() => change({ ...settings, off: toggle(settings.off, c.id) })} />}
                  </li>
                ))}
              </ul>
            </section>

            {built.available.length < YEAR_CARDS.length && (
              <section className="admin-panel" aria-labelledby="yr-missing">
                <div className="admin-panel-head"><h2 id="yr-missing">Not in this year&apos;s story</h2><span className="admin-meta">These appear by themselves once there is enough to show</span></div>
                <ul className="yr-rows">
                  {YEAR_CARDS.filter(c => !built.available.includes(c.id)).map(c => <li key={c.id} className="is-off"><div><b>{c.name}</b><small>{c.missing}</small></div></li>)}
                </ul>
              </section>
            )}

            {photos.length > 0 && (
              <section className="admin-panel" aria-labelledby="yr-photos">
                <div className="admin-panel-head"><h2 id="yr-photos">Photos</h2><span className="admin-meta">{kept.length} of {photos.length} in</span></div>
                <div className="rv-pad">
                  <p className="text-meta" style={{ margin: 0 }}>Tap a photo to leave it out, such as a table, a team sheet or a photo of a child whose parents have not said yes. Up to eight are shown on the photos card.</p>
                  <div className="yr-places">
                    {PLACES.filter(([k]) => has(k)).map(([k, name]) => (
                      <label key={k} className="form-label">Photo for {name}
                        <select className="form-select" disabled={!ready} value={kept.some(p => p.id === settings[k]) ? settings[k]! : ''} onChange={e => change({ ...settings, [k]: e.target.value || null })}>
                          <option value="">Pick one for me</option>
                          {photos.map((p, i) => (kept.includes(p) ? <option key={p.id} value={p.id}>Photo {i + 1}{p.album ? `, ${p.album}` : ''}</option> : null))}
                        </select>
                      </label>
                    ))}
                  </div>
                  <div className="yr-photos">
                    {photos.map((p, i) => (
                      <button key={p.id} type="button" aria-pressed={kept.includes(p)} aria-label={`Photo ${i + 1}${p.album ? `, ${p.album}` : ''}`} disabled={!ready}
                        onClick={() => change({ ...settings, photosOff: toggle(settings.photosOff, p.id) })}>
                        <img src={p.url} alt="" loading="lazy" />
                        <span>{i + 1}</span>
                        {!kept.includes(p) && <em>Left out</em>}
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            )}
          </div>

          <aside className="yr-side">
            <CoverPreview review={review} />
            <dl className="yr-facts">
              <div><dt>Covers</dt><dd>1 Jan to 31 Dec {year}</dd></div>
              <div><dt>Cards</dt><dd>{review.cards.length}</dd></div>
              <div><dt>Status</dt><dd>{live.report && live.at ? `Published ${formatDate(live.at)}` : 'Not published'}</dd></div>
            </dl>
            {failed ? (
              <p className="rv-flag"><AlertTriangle size={16} aria-hidden="true" /><span>You can watch it and save the video now. Switches, photo picks and publishing aren&apos;t available yet. If this stays here after a refresh, the site&apos;s database still needs its update for this page.</span></p>
            ) : (
              <>
                {live.report && !changed ? <p className="text-meta" role="status"><Check size={14} aria-hidden="true" /> People see exactly this version.</p>
                  : <button type="button" className="btn btn-primary" disabled={!live.ready || live.busy || review.cards.length < 3} onClick={() => void live.publish(review)}>{live.busy ? 'Publishing…' : live.report ? 'Publish these changes' : 'Publish'}</button>}
                {review.cards.length < 3 && <p className="text-meta">Publishing needs at least one card between the cover and the picture.</p>}
                {live.failed && <p className="rv-flag" role="alert"><AlertTriangle size={16} aria-hidden="true" /><span>That didn&apos;t save. Check your connection and try again.</span></p>}
              </>
            )}
            <button type="button" data-view-ok className="btn btn-secondary" onClick={() => setOpen('story')}><Play size={16} aria-hidden="true" /> {live.report ? 'Watch it here' : 'Watch it first'}</button>
            <button type="button" data-view-ok className="btn btn-secondary" onClick={() => setOpen('video')}><Video size={16} aria-hidden="true" /> Save as a video</button>
            {live.report && (
              <>
                <button type="button" data-view-ok className="btn btn-secondary" onClick={() => void navigator.clipboard.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => null)}>
                  {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />} {copied ? 'Link copied' : 'Copy the link'}
                </button>
                <a data-view-ok className="btn btn-secondary" href={yearReviewPath(club.slug, year)} target="_blank" rel="noopener"><ExternalLink size={16} aria-hidden="true" /> Open the page</a>
                <p className="text-meta">It sits on your club page until 31 January, then on the About page. It can take a few minutes to show there.</p>
                <button type="button" className="btn btn-secondary" disabled={live.busy} onClick={() => void live.publish(null)}>Take it down</button>
              </>
            )}
          </aside>
        </div>
        </>
      )}

      {review && open && createPortal(
        open === 'story'
          ? <PopupPanel onClose={close} label={`${club.name}, ${year} in review`}><YearStory review={review} onClose={close} /></PopupPanel>
          : <YearVideoDialog review={review} onClose={close} />,
        document.body,
      )}
    </div>
  );
}

function sorted(x: unknown): string {
  return JSON.stringify(x, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
}
