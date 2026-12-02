'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Share2, Download, X, Copy } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { CARD_SIZES, drawMatchCard, lineupHasPositions, shareLink, type CardFormat, type CardKind, type CardOptions } from '@/lib/share-card';
import type { Club, Match, MatchEvent } from '@/lib/supabase/types';
import { matchPath } from '@/lib/slugs';
import { tagLink } from '@/lib/visit-source';
import { useClub } from '@/lib/club-context';
import { clubSponsorsToGraphic } from '@/lib/graphics';
import { GraphicSectionControls, useGraphicSectionConfig } from '@/components/graphics';
import { useOneSponsor } from './GroundSponsors';
import SocialPostButton, { type SocialPostProps } from './admin/SocialPostButton';
import { Kaushan_Script } from 'next/font/google';

// The Player of the Match name in the same brush script as the free Player of the Match maker
const motmFont = Kaushan_Script({ subsets: ['latin'], weight: '400', display: 'swap' });

// "Share" on a match page (and on each fixture in Admin > Matches): previews the matchday graphic as a
// story or a post, then hands it to the phone's share sheet (Instagram, Facebook, WhatsApp...) or
// downloads it where the browser can't share files.
// hideScore: the team hides its scores publicly (junior grassroots rules), so the card never shows one
// events: the match's events with public names (junior players shortened); goals list the scorers
// photos: player photos by member id for the lineup pitch, as the public site shows them
// motm: the Player of the Match, as the public site names them: adds a Player of the Match card
// subs: the substitutes under the starters on the Team list card, as the match page lists them
// caption (Admin > Social media): the post's words, editable here, copied and handed to the share sheet
export default function MatchShareButton({ match, club, hideScore = false, events, photos, subs, motm, trigger, autoOpen, caption, onCaption, initialKind, headline, onShared, post }: {
  match: Match;
  club: Club;
  hideScore?: boolean;
  events?: CardOptions['events'];
  photos?: CardOptions['photos'];
  subs?: CardOptions['subs'];
  motm?: { name: string; photo?: string | null };
  /** Draws the button that opens the dialog, for places with their own button style */
  trigger?: (open: () => void) => React.ReactNode;
  /** Opens the dialog once on arrival (the link Match Centre gives after the stats are saved) */
  autoOpen?: boolean;
  /** The post's caption (Admin > Social media), shown to edit and copied when sharing */
  caption?: string;
  onCaption?: (caption: string) => void;
  /** The graphic the dialog opens on */
  initialKind?: CardKind;
  /** The fixture card's headline in place of the usual one ("KICK OFF") */
  headline?: [string, string];
  /** The share sheet finished (the person picked an app) */
  onShared?: () => void;
  /** Posting straight to the club's connected Facebook Page and Instagram (Admin > Social media) */
  post?: SocialPostProps;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [kind, setKind] = useState<CardKind>(initialKind || 'score');
  const [copied, setCopied] = useState(false);
  const captionId = useId();
  const [format, setFormat] = useState<CardFormat>('story');
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const { sponsors } = useClub();
  const qrWrapRef = useRef<HTMLDivElement>(null);
  const { config: sectionConfig, setConfig: setSectionConfig, resetConfig: resetSectionConfig } = useGraphicSectionConfig(
    `${club.id}:match`,
    {
      header: { showTitle: false, surface: 'transparent', showDivider: false, mainSponsorStyle: 'logo-and-name' },
      footer: {
        sponsorsHeading: 'CLUB SPONSORS',
        sponsorStyle: 'logo-tile',
        showQr: false,
        qrCtaLine1: 'Match centre',
        qrCtaLine2: '& live stats',
        surface: 'glass-bar',
      },
    },
  );
  // One sponsor on the Player of the Match card (a package with the "Player of the Match graphic" tick)
  const potmSponsor = useOneSponsor(open ? club : undefined, 'potm_graphic');
  const graphicSponsors = useMemo(() => {
    const base = clubSponsorsToGraphic(sponsors, { clubId: club.id, max: 12 });
    if (kind === 'motm' && potmSponsor) {
      return [
        { id: potmSponsor.id, name: potmSponsor.name, logoUrl: potmSponsor.logo_url, tier: 'platinum' as const, placement: 'main' as const },
        ...base.filter(s => s.id !== potmSponsor.id),
      ];
    }
    return base;
  }, [sponsors, club.id, kind, potmSponsor]);
  const motmName = motm?.name || '';
  const motmPhoto = motm?.photo || undefined;
  const hasMotm = !!motmName && match.status === 'completed';
  const hasLineup = ((match.is_club_home ?? true) ? match.home_lineup_coords : match.away_lineup_coords)?.length;
  const onPitch = lineupHasPositions(match);
  const fileName = `${club.slug}-${kind === 'motm' ? 'player-of-the-match' : kind !== 'score' ? 'lineup' : match.status === 'completed' && !hideScore ? 'result' : 'fixture'}-${format}.png`;
  const matchQrUrl = typeof window !== 'undefined' ? `${window.location.origin}${matchPath(club.slug, match)}` : '';

  // Only the goals matter here, and the caller may pass a new array on every render (a live match
  // ticks), so the graphic redraws when a goal changes, not on every render
  const goalsKey = JSON.stringify((events || []).filter(e => e.event_type === 'goal' || e.event_type === 'penalty' || e.event_type === 'own_goal')
    .map(e => [e.team_side, e.player_name, e.minute, e.added_minute || 0, e.event_type]));
  const goals = useMemo(() => JSON.parse(goalsKey).map(([team_side, player_name, minute, added_minute, event_type]: [MatchEvent['team_side'], string, number, number, MatchEvent['event_type']]) =>
    ({ team_side, player_name, minute, added_minute, event_type })) as NonNullable<CardOptions['events']>, [goalsKey]);
  // The caller builds the bench afresh on every render too: redrawn only when it changes
  const subsKey = JSON.stringify((subs || []).map(s => [s.number, s.name]));
  const bench = useMemo(() => (JSON.parse(subsKey) as [number, string][]).map(([number, name]) => ({ number, name })), [subsKey]);
  // "2 goals" under the Player of the Match's name, from the goals they scored
  const motmGoals = motmName && !hideScore ? goals.filter(g => g.event_type !== 'own_goal' && g.player_name === motmName).length : 0;
  const motmLine = motmGoals ? `${motmGoals} goal${motmGoals === 1 ? '' : 's'}` : undefined;

  // Redrawn when opened, when the card type or size changes and when the score moves
  useEffect(() => {
    if (!open) return;
    let url = '';
    let stale = false;
    setError(null);
    setImage(null);
    const card: CardKind = kind === 'motm' && !hasMotm ? 'score' : kind;
    const qrCanvas = sectionConfig.footer.showQr ? qrWrapRef.current?.querySelector('canvas') ?? null : null;
    drawMatchCard(match, club, card, shareLink(club), card === 'motm' ? {
      hideScore, format, icons: true,
      motm: { name: motmName, photo: motmPhoto, line: motmLine, nameFont: motmFont.style.fontFamily },
      ...(potmSponsor ? { motmSponsor: { src: potmSponsor.logo_url || undefined, name: potmSponsor.name } } : {}),
      graphicSponsors,
      sectionConfig,
      qr: qrCanvas ? { canvas: qrCanvas, url: matchQrUrl, ctaLine1: 'Match centre', ctaLine2: '& live stats' } : null,
    } : {
      hideScore, format, events: hideScore ? undefined : goals, photos,
      ...(card === 'score' && headline ? { headline } : {}),
      ...(card === 'lineup-list' ? { headline: ['MATCHDAY', 'SQUAD'] as [string, string], subs: bench } : {}),
      graphicSponsors,
      sectionConfig,
      qr: qrCanvas ? { canvas: qrCanvas, url: matchQrUrl, ctaLine1: 'Match centre', ctaLine2: '& live stats' } : null,
    })
      .then(blob => {
        if (stale) return;
        url = URL.createObjectURL(blob);
        setImage({ blob, url });
      })
      .catch(e => !stale && setError((e as Error).message));
    return () => { stale = true; if (url) URL.revokeObjectURL(url); };
  }, [open, kind, format, match, club, hideScore, goals, photos, bench, sectionConfig, graphicSponsors, hasMotm, motmName, motmPhoto, motmLine, potmSponsor, headline, matchQrUrl]);

  const show = () => { setOpen(true); ref.current?.showModal(); };
  const hide = () => { ref.current?.close(); };

  const opened = useRef(false);
  useEffect(() => {
    if (!autoOpen || opened.current || !ref.current) return;
    opened.current = true;
    setOpen(true);
    ref.current.showModal();
  }, [autoOpen]);

  const share = async () => {
    if (!image) return;
    const file = new File([image.blob], fileName, { type: 'image/png' });
    const path = matchPath(club.slug, match);
    // Tagged so visits from the shared graphic's link show up in Analytics
    const link = tagLink(`${window.location.origin}${path}`, 'share', 'share', path.split('/').filter(Boolean).slice(1).join('/'));
    // Instagram and TikTok drop text handed to them, so the caption is on the clipboard to paste
    if (caption !== undefined) await copyCaption();
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: `${match.home_team_name} vs ${match.away_team_name}`, text: caption ?? link });
        onShared?.();
      } catch { /* the user closed the share sheet */ }
      return;
    }
    download();
  };

  const copyCaption = async () => {
    try {
      await navigator.clipboard.writeText(caption || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch { /* no clipboard here: the caption box can still be copied by hand */ }
  };

  const download = () => {
    if (!image) return;
    const a = document.createElement('a');
    a.href = image.url;
    a.download = fileName;
    a.click();
  };

  const tab = (value: CardKind, label: string) => (
    <button type="button" className={`btn btn-sm ${kind === value ? 'btn-primary' : 'btn-secondary'}`} aria-pressed={kind === value} onClick={() => setKind(value)}>
      {label}
    </button>
  );
  const sizeTab = (value: CardFormat, label: string, hint: string) => (
    <button type="button" className={`btn btn-sm ${format === value ? 'btn-primary' : 'btn-secondary'}`} aria-pressed={format === value} onClick={() => setFormat(value)} title={hint}>
      {label}
    </button>
  );
  const size = CARD_SIZES[format];

  return (
    <>
      {trigger ? trigger(show) : (
        <button type="button" onClick={show} className="btn btn-secondary btn-sm scroll-pill-item touch-target"
          style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', minHeight: '44px' }}>
          <Share2 size={14} aria-hidden="true" />
          <span>Share</span>
        </button>
      )}

      <dialog
        ref={ref}
        className="confirm-dialog glass-panel"
        style={{
          width: 'min(480px, calc(100vw - 24px))',
          maxWidth: 'calc(100vw - 24px)',
          maxHeight: 'calc(100dvh - 24px)',
          overflowY: 'auto',
          overscrollBehavior: 'contain',
        }}
        aria-labelledby="share-card-title"
        onClose={() => setOpen(false)}
        onClick={e => { if (e.target === e.currentTarget) hide(); }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', marginBottom: '0.85rem' }}>
          <h2 id="share-card-title" className="confirm-dialog-title" style={{ margin: 0 }}>Share this match</h2>
          <button type="button" onClick={hide} className="btn btn-secondary btn-sm" aria-label="Close" style={{ minWidth: '44px', minHeight: '44px', flexShrink: 0 }}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.85rem' }}>
          {hasLineup || hasMotm ? <div role="group" aria-label="Graphic" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>{tab('score', match.status === 'completed' && !hideScore ? 'Result' : 'Fixture')}{hasMotm && tab('motm', 'Player of the Match')}{hasLineup && onPitch && tab('lineup', 'Starting XI')}{hasLineup && tab('lineup-list', 'Team list')}</div> : <span />}
          <div role="group" aria-label="Size" style={{ display: 'flex', gap: '0.5rem' }}>
            {sizeTab('story', 'Story', 'Instagram or Facebook story, WhatsApp status')}
            {sizeTab('post', 'Post', 'Instagram feed, Facebook group, WhatsApp chat')}
          </div>
        </div>

        <div style={{
          aspectRatio: `${size.w} / ${size.h}`,
          maxHeight: 'min(48dvh, 460px)',
          width: 'auto',
          maxWidth: '100%',
          margin: '0 auto',
          borderRadius: 'var(--radius-md)',
          overflow: 'hidden',
          background: 'rgba(var(--shade-rgb), 0.4)',
          display: 'grid',
          placeItems: 'center',
        }}>
          {error ? <p role="alert" style={{ padding: '1rem', textAlign: 'center' }}>{error}</p>
            : image ? <img src={image.url} alt={`Matchday graphic: ${match.home_team_name} vs ${match.away_team_name}`} style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
            : <p className="text-note" role="status">Drawing your graphic…</p>}
        </div>

        <div ref={qrWrapRef} style={{ display: 'none' }} aria-hidden="true">
          {matchQrUrl && <QRCodeCanvas value={matchQrUrl} size={256} level="M" includeMargin={false} />}
        </div>

        <div style={{ marginTop: '0.75rem' }}>
          <GraphicSectionControls
            config={sectionConfig}
            onChange={setSectionConfig}
            onReset={resetSectionConfig}
            sponsors={graphicSponsors}
            supportsQr
            clubColors={{ primary: club.primary_color, secondary: club.secondary_color, accent: club.accent_color }}
            collapsible
            defaultOpen={false}
            defaultTab="bottom"
          />
        </div>

        {caption !== undefined && (
          <div style={{ marginTop: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
              <label htmlFor={captionId} style={{ fontSize: '0.85rem', fontWeight: 700 }}>Caption</label>
              <button type="button" className="btn btn-secondary btn-sm" onClick={copyCaption}>
                <Copy size={14} aria-hidden="true" /> {copied ? 'Copied' : 'Copy caption'}
              </button>
            </div>
            <textarea id={captionId} className="form-input" rows={5} maxLength={2200} value={caption}
              onChange={e => onCaption?.(e.target.value)} style={{ width: '100%', resize: 'vertical', fontSize: '0.88rem' }} />
            <p className="text-note" style={{ margin: '0.3rem 0 0', fontSize: '0.78rem' }}>Share copies the caption too. Paste it in when the app opens.</p>
          </div>
        )}

        {post && <SocialPostButton image={image?.blob ?? null} {...post} />}

        <div className="confirm-dialog-actions">
          <button type="button" className="btn btn-secondary" onClick={download} disabled={!image}>
            <Download size={16} aria-hidden="true" /> Download
          </button>
          <button type="button" className="btn btn-primary" onClick={share} disabled={!image}>
            <Share2 size={16} aria-hidden="true" /> Share
          </button>
        </div>
      </dialog>
    </>
  );
}
