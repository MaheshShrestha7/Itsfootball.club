'use client';

// On a free tournament's Manage screen: its link to share, when the page comes down, and "Start your free club",
// which turns the hidden record behind the cup into a real club (clubFromCup) so the cup stays for good.

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, Copy, Loader2 } from 'lucide-react';
import ShareLinkButton from '@/components/ShareLinkButton';
import { useAuth } from '@/lib/auth-context';
import { isClubSlugAvailable, useClub, validateClubSlug } from '@/lib/club-context';
import { trackClubCreated } from '@/lib/platform-tracking';
import { KEEP_DAYS, clubFromCup, comesDownLabel, isCleanName, tournamentPagePath } from '@/lib/public-tournaments';
import { SITE_URL } from '@/lib/slugs';
import { getSupabaseClient } from '@/lib/supabase/client';
import type { Club, Tournament } from '@/lib/supabase/types';
import { FOOTBALL_COLOR_PALETTES } from '@/lib/theme-utils';
import { sendWelcomePack } from '@/lib/use-welcome-pack';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function StartClubDialog({ club, cup, onClose }: { club: Club; cup: Tournament; onClose: () => void }) {
  const { clubs, matches, tournamentParticipants, updateClubBranding, waitForClubSaved } = useClub();
  const { user } = useAuth();
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(club.config?.organiser || '');
  const [slug, setSlug] = useState(() => validateClubSlug(club.config?.organiser || '', []).cleanSlug.slice(0, 48));
  const [slugTouched, setSlugTouched] = useState(false);
  const [palette, setPalette] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const teams = tournamentParticipants.filter(p => p.tournament_id === cup.id).length;
  const games = matches.filter(m => m.tournament_id === cup.id).length;
  const sponsors = club.config?.sponsors?.length || 0;

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const clubName = name.trim();
    if (clubName.length < 3) return setError('Give your club a name (at least 3 characters).');
    if (!isCleanName(clubName)) return setError('Please remove offensive words from the name.');
    const check = validateClubSlug(slug, clubs, club.id);
    if (!check.valid) return setError(check.error?.replace('Club slug', 'Your link').replace('Slug', 'Your link') || 'Choose another link.');
    setError(null);
    setBusy(true);
    if (!(await isClubSlugAvailable(check.cleanSlug, club.id))) {
      setBusy(false);
      return setError(`itsfootball.club/${check.cleanSlug} is taken. Please choose another link.`);
    }
    const p = FOOTBALL_COLOR_PALETTES[palette];
    updateClubBranding(club.id, clubFromCup(club, cup.id, { name: clubName, slug: check.cleanSlug, primary: p.primary, secondary: p.secondary, accent: p.accent, email: user?.email }) as Partial<Club>);
    const saved = await waitForClubSaved(club.id, { startedAs: check.cleanSlug });
    if (saved) {
      void sendWelcomePack({ clubId: club.id });
      trackClubCreated();
    }
    // Not saved yet (offline): it's kept in this browser and sent when it's back, as with a new club
    router.push(saved ? `/${check.cleanSlug}/admin` : '/my-clubs');
  };

  return (
    <dialog ref={ref} className="form-dialog cup-start glass-panel" aria-labelledby="cup-start-title" onClose={onClose}
      onCancel={e => { if (busy) e.preventDefault(); }}>
      <form onSubmit={start}>
        <h2 id="cup-start-title">Start your free club</h2>
        <p>{cup.name} moves in with you.</p>
        <div className="form-group">
          <label className="form-label" htmlFor="cs-name">Club name</label>
          <input id="cs-name" className="form-input" value={name} maxLength={60} autoFocus placeholder="e.g. Riverside Rovers"
            onChange={e => { setName(e.target.value); setError(null); if (!slugTouched) setSlug(validateClubSlug(e.target.value, []).cleanSlug.slice(0, 48)); }} />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="cs-slug">Your link</label>
          <div className="cup-link-field">
            <span>itsfootball.club/</span>
            <input id="cs-slug" className="form-input" value={slug} maxLength={48} placeholder="riverside-rovers"
              onChange={e => { setSlug(e.target.value.toLowerCase().replace(/[\s_]+/g, '-')); setSlugTouched(true); setError(null); }} />
          </div>
        </div>
        <fieldset className="cup-colours">
          <legend className="form-label">Club colours</legend>
          {FOOTBALL_COLOR_PALETTES.map((p, i) => (
            <label key={p.name} title={p.name}>
              <input type="radio" name="cs-colours" className="sr-only" checked={palette === i} onChange={() => setPalette(i)} />
              <i style={{ background: `linear-gradient(135deg, ${p.primary} 50%, ${p.secondary} 50%)` }} />
              <span className="sr-only">{p.name}</span>
            </label>
          ))}
        </fieldset>
        <ul className="cup-ticks">
          <li>{plural(teams, 'team')}, {plural(games, 'game')} and every score come across</li>
          <li>The link you already shared keeps working</li>
          <li>$0 a month</li>
        </ul>
        {sponsors > 0 && <p>Your sponsors&apos; names don&apos;t come across. Add them again with their logos in your club admin.</p>}
        {error && <div role="alert" className="cup-error">{error}</div>}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy && <Loader2 size={16} className="spin" />} {busy ? 'Starting your club...' : 'Start my club'}
        </button>
        <button type="button" className="cup-quiet" disabled={busy} onClick={() => ref.current?.close()}>Not now</button>
      </form>
    </dialog>
  );
}

export default function KeepCupPanel({ club, cup }: { club: Club; cup: Tournament }) {
  const [comesDown, setComesDown] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = `${SITE_URL}${tournamentPagePath(club.slug)}`;

  useEffect(() => {
    // No date (before migration 20261225, or it's already due): the panel says "15 days after" instead
    getSupabaseClient()?.rpc('free_tournament_comes_down', { p_club_id: club.id })
      .then(({ data }) => { if (typeof data === 'string' && Date.parse(data) > Date.now()) setComesDown(data); }, () => {});
  }, [club.id]);
  // "Keep my cup" in the email opens the form straight away
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('keep')) setOpen(true);
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard blocked: the link is on screen to copy by hand
    }
  };

  return (
    <>
      <section className="glass-panel cup-live" aria-labelledby="cup-live-title">
        <h2 id="cup-live-title">{cup.name} is live.</h2>
        <p>Send this link to your teams. It updates as you enter scores.</p>
        <div className="cup-link">
          <code>{link.replace(/^https?:\/\//, '')}</code>
          <button type="button" className="btn btn-secondary" onClick={copy}>{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy link'}</button>
          <ShareLinkButton className="btn btn-secondary" url={link} title={cup.name} text={`${cup.name}: live fixtures, tables and bracket`} />
        </div>
      </section>
      <section className="glass-panel cup-ask" aria-labelledby="cup-ask-title">
        <div>
          <h2 id="cup-ask-title">Keep this cup for good, with a free club page</h2>
          <p>
            This page comes down {comesDown ? <>on <b>{comesDownLabel(comesDown)}</b>, </> : null}{KEEP_DAYS} days after it was last played or changed.
            Turn it into a club and it stays, with every team, score and table.
          </p>
          <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>Start my free club <ArrowRight size={14} /></button>
        </div>
        <ul className="cup-ticks">
          <li><b>Team entry links</b> so teams send in their own squads</li>
          <li><b>Pitch scorers</b> so referees can enter scores</li>
          <li><b>Sponsor logos and photos</b> on the cup page</li>
          <li><b>A club website</b> with fixtures, news and members</li>
        </ul>
      </section>
      {open && <StartClubDialog club={club} cup={cup} onClose={() => setOpen(false)} />}
    </>
  );
}
