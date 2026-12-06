'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, Download, FileText, Image as ImageIcon, Loader2, RotateCcw, Send, Share2, Upload, X } from 'lucide-react';
import {
  drawTournamentGraphic,
  filterScheduleMatches,
  schedulePageSize,
  TOURNAMENT_BROADCAST_STYLES,
  TOURNAMENT_TEMPLATES,
  type TournamentBroadcastStyle,
  type TournamentGraphicFormat,
  type TournamentGraphicTemplate,
  type TournamentScorerRow,
} from '@/lib/tournament-share-card';
import { CARD_SIZES, shareLink } from '@/lib/share-card';
import { titleSponsor, type TournamentSponsor } from '@/lib/tournament-sponsors';
import { tournamentSponsorsToGraphic } from '@/lib/graphics';
import { GraphicSectionControls, useGraphicSectionConfig } from '@/components/graphics';
import { SocialPostFeedbackCard, socialButtonVisualStyle } from '@/components/admin/SocialPostButton';
import { useAuth } from '@/lib/auth-context';
import { makeSocialPostKey, publishSocial, publishSummary, useSocialAccount, type PublishResult } from '@/lib/social-publish';
import type { Club, Match, Tournament, TournamentParticipant, TournamentStanding } from '@/lib/supabase/types';

interface Props {
  open: boolean;
  onClose: () => void;
  club: Club;
  tournament: Tournament;
  participants: TournamentParticipant[];
  matches: Match[];
  standings: TournamentStanding[];
  scorers: TournamentScorerRow[];
  sponsors: TournamentSponsor[];
  publicUrl: string;
}

const FORMAT_LABELS: { id: TournamentGraphicFormat; label: string; hint: string }[] = [
  { id: 'post', label: '4:5 Post', hint: 'Instagram / WhatsApp' },
  { id: 'story', label: '9:16 Story', hint: 'Stories / Status' },
  { id: 'square', label: '1:1 Square', hint: 'Facebook / Feed' },
];

export default function TournamentGraphicModal({
  open,
  onClose,
  club,
  tournament,
  participants,
  matches,
  standings,
  scorers,
  sponsors,
  publicUrl,
}: Props) {
  const defaultTemplate: TournamentGraphicTemplate = useMemo(() => {
    if (tournament.status === 'completed') return 'champions';
    if (matches.some(m => m.status === 'live' || m.status === 'completed')) return 'schedule';
    if (participants.some(p => p.group)) return 'groups';
    return 'promo';
  }, [tournament.status, matches, participants]);

  const [template, setTemplate] = useState<TournamentGraphicTemplate>(defaultTemplate);
  const [style, setStyle] = useState<TournamentBroadcastStyle>('fifa26');
  const [format, setFormat] = useState<TournamentGraphicFormat>('post');
  const { config: sectionConfig, setConfig: setSectionConfig, resetConfig: resetSectionConfig } = useGraphicSectionConfig(
    `${club.id}:tournament`,
    {
      header: { mainSponsorMode: 'title-only', mainSponsorStyle: 'presents' },
      footer: {
        sponsorsHeading: 'OFFICIAL TOURNAMENT PARTNERS',
        sponsorStyle: 'logo-and-name',
        showQr: true,
        qrCtaLine1: 'Live scores',
        qrCtaLine2: '& tables',
      },
    },
  );
  const activeTournamentSponsors = useMemo(
    () => sponsors.filter(s => s.is_active !== false),
    [sponsors],
  );
  const graphicSponsors = useMemo(() => tournamentSponsorsToGraphic(sponsors), [sponsors]);
  const [photoSrc, setPhotoSrc] = useState<string | undefined>(tournament.banner_url);
  const [photoDim, setPhotoDim] = useState(64);
  const [selectedGroup, setSelectedGroup] = useState<string | undefined>(undefined);
  const [scheduleFilter, setScheduleFilter] = useState<string>('all');
  const [schedulePage, setSchedulePage] = useState<number>(0);
  const [spotlightSponsorId, setSpotlightSponsorId] = useState<string>(() => activeTournamentSponsors[0]?.id || '');
  const [spotlightMessage, setSpotlightMessage] = useState<string>('');

  // Participating Team graphic type state
  const [featuredTeamId, setFeaturedTeamId] = useState<string>(() => participants[0]?.id || '');
  const [featuredTeamName, setFeaturedTeamName] = useState<string>('');
  const [featuredTeamEyebrow, setFeaturedTeamEyebrow] = useState<string>('PARTICIPATING TEAM');
  const [featuredTeamPhotoSrc, setFeaturedTeamPhotoSrc] = useState<string | undefined>(undefined);

  // FEWA FC Template editable text defaults (derived from club, tournament & title sponsor)
  const fewaDefaults = useMemo(() => {
    const titleSp = titleSponsor(sponsors);
    const editionMatch = (tournament.name || '').trim().match(/^(\d+(?:st|nd|rd|th))\s+(.+)$/i);
    const parsedDate = tournament.start_date ? new Date(tournament.start_date) : null;
    const validDate = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null;
    const rawVenue = (tournament.venue || club.stadium_name || '').trim();
    const hasComma = rawVenue.includes(',');
    return {
      hostClub: club.name || 'FEWA FOOTBALL CLUB',
      presents: 'PRESENTS',
      edition: editionMatch ? editionMatch[1].toUpperCase() : '',
      prefix: titleSp?.name || '',
      title: editionMatch ? editionMatch[2] : tournament.name || '',
      ribbon:
        tournament.format === 'knockout'
          ? 'KNOCKOUT FOOTBALL TOURNAMENT'
          : 'FOOTBALL TOURNAMENT',
      day: validDate ? validDate.toLocaleDateString('en-GB', { weekday: 'long' }).toUpperCase() : '',
      date: validDate
        ? validDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase()
        : '',
      venue: hasComma ? rawVenue.split(',')[0].trim() : rawVenue,
      address: hasComma ? `(${rawVenue.split(',').slice(1).join(',').trim()})` : '',
    };
  }, [club.name, club.stadium_name, sponsors, tournament.format, tournament.name, tournament.start_date, tournament.venue]);

  const [fewaHostClub, setFewaHostClub] = useState<string>(fewaDefaults.hostClub);
  const [fewaPresents, setFewaPresents] = useState<string>(fewaDefaults.presents);
  const [fewaEdition, setFewaEdition] = useState<string>(fewaDefaults.edition);
  const [fewaPrefix, setFewaPrefix] = useState<string>(fewaDefaults.prefix);
  const [fewaTitle, setFewaTitle] = useState<string>(fewaDefaults.title);
  const [fewaRibbon, setFewaRibbon] = useState<string>(fewaDefaults.ribbon);
  const [fewaDateLine1, setFewaDateLine1] = useState<string>(fewaDefaults.day);
  const [fewaDateLine2, setFewaDateLine2] = useState<string>(fewaDefaults.date);
  const [fewaVenue, setFewaVenue] = useState<string>(fewaDefaults.venue);
  const [fewaAddress, setFewaAddress] = useState<string>(fewaDefaults.address);
  const [fewaShowLeftBadge, setFewaShowLeftBadge] = useState<boolean>(true);
  const [fewaLeftBadgeSrc, setFewaLeftBadgeSrc] = useState<string | undefined>(undefined);
  const [fewaShowAnfaBadge, setFewaShowAnfaBadge] = useState<boolean>(true);
  const [fewaRightBadgeSrc, setFewaRightBadgeSrc] = useState<string | undefined>(undefined);

  // HNFC Template editable text, starting from the cup name ("HNFC Cup 2026"), its title sponsor, date and venue
  const [hnfc, setHnfc] = useState(() => {
    const titleSp = titleSponsor(sponsors);
    const nameYear = (tournament.name || '').trim().match(/^(.*?)\s*(\d{4})$/);
    const d = tournament.start_date ? new Date(tournament.start_date) : null;
    return {
      title: nameYear ? nameYear[1] : tournament.name || '',
      year: nameYear ? nameYear[2] : (tournament.season || '').match(/\d{4}/)?.[0] || '',
      presenterName: titleSp?.name || '',
      presents: titleSp ? 'PRESENTS' : '',
      date: d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '',
      venue: (tournament.venue || club.stadium_name || '').trim(),
      showCrest: true,
      logoSize: 75,
      crestSrc: undefined as string | undefined,
    };
  });
  const setHnfcField = <K extends keyof typeof hnfc>(key: K, value: (typeof hnfc)[K]) => setHnfc(prev => ({ ...prev, [key]: value }));

  const featuredSponsor = useMemo(
    () => activeTournamentSponsors.find(s => s.id === spotlightSponsorId) ?? activeTournamentSponsors[0] ?? null,
    [activeTournamentSponsors, spotlightSponsorId],
  );

  const featuredParticipant = useMemo(
    () => participants.find(p => p.id === featuredTeamId) ?? participants[0] ?? null,
    [participants, featuredTeamId],
  );

  const qrValue = useMemo(() => {
    if (template === 'spotlight' && featuredSponsor?.website_url?.trim()) {
      const raw = featuredSponsor.website_url.trim();
      return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    }
    return publicUrl;
  }, [template, featuredSponsor, publicUrl]);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [rendering, setRendering] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const { user } = useAuth();
  const { account: socialAccount } = useSocialAccount(club.id, open);
  const socialsConnected = !!socialAccount?.connected && !!socialAccount.page;
  const socialTarget = socialAccount?.page?.instagram ? 'Facebook & Instagram' : 'Facebook';
  const [postingSocial, setPostingSocial] = useState(false);
  const [socialResult, setSocialResult] = useState<PublishResult | null>(null);

  useEffect(() => {
    setSocialResult(null);
  }, [template, format, style, spotlightSponsorId, featuredTeamId]);

  const qrHostRef = useRef<HTMLDivElement>(null);

  const groups = useMemo(
    () => [...new Set(standings.map(s => s.group || 'League'))],
    [standings],
  );

  const schedulePitches = useMemo(
    () => [...new Set(matches.map(m => m.pitch_label?.trim()).filter((p): p is string => Boolean(p)))],
    [matches],
  );
  const hasGroupMatches = useMemo(
    () => matches.some(m => !m.tournament_stage || m.tournament_stage === 'group'),
    [matches],
  );
  const hasKnockoutMatches = useMemo(
    () => matches.some(m => Boolean(m.tournament_stage) && m.tournament_stage !== 'group'),
    [matches],
  );
  const filteredScheduleCount = useMemo(
    () => filterScheduleMatches(matches, scheduleFilter).length,
    [matches, scheduleFilter],
  );
  const totalSchedulePages = Math.max(1, Math.ceil(filteredScheduleCount / schedulePageSize(format)));
  const safeSchedulePage = Math.min(schedulePage, totalSchedulePages - 1);

  // Serialize hidden QRCodeSVG to a data URL for the canvas renderer
  const getQrDataUrl = () => {
    const svg = qrHostRef.current?.querySelector('svg');
    if (!svg) return undefined;
    const xml = new XMLSerializer().serializeToString(svg);
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  };

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setRendering(true);
      try {
        const nextBlob = await drawTournamentGraphic({
          club,
          tournament,
          participants,
          matches,
          standings,
          scorers,
          sponsors,
          template,
          format,
          style,
          showPresents: sectionConfig.header.showMainSponsor,
          showSponsors: sectionConfig.footer.showSponsors,
          showQr: sectionConfig.footer.showQr,
          qrDataUrl: sectionConfig.footer.showQr ? getQrDataUrl() : undefined,
          photoSrc,
          photoDim: photoDim / 100,
          selectedGroup,
          scheduleFilter,
          schedulePage: safeSchedulePage,
          spotlightSponsorId: featuredSponsor?.id,
          spotlightMessage,
          featuredTeamId: featuredParticipant?.id,
          featuredTeamName,
          featuredTeamEyebrow,
          featuredTeamPhotoSrc,
          fewaHostClub,
          fewaPresents,
          fewaEdition,
          fewaPrefix,
          fewaTitle,
          fewaRibbon,
          fewaDateLine1,
          fewaDateLine2,
          fewaVenue,
          fewaAddress,
          fewaShowLeftBadge,
          fewaLeftBadgeSrc,
          fewaShowAnfaBadge,
          fewaRightBadgeSrc,
          hnfcTitle: hnfc.title,
          hnfcYear: hnfc.year,
          hnfcPresenterName: hnfc.presenterName,
          hnfcPresents: hnfc.presents,
          hnfcDate: hnfc.date,
          hnfcVenue: hnfc.venue,
          hnfcShowCrest: hnfc.showCrest,
          hnfcCrestSrc: hnfc.crestSrc,
          hnfcLogoSize: hnfc.logoSize,
          sectionConfig,
          clubLink: shareLink(club),
        });
        if (cancelled) return;
        const url = URL.createObjectURL(nextBlob);
        setBlob(nextBlob);
        setPreviewUrl(prev => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
      } finally {
        if (!cancelled) setRendering(false);
      }
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    open,
    club,
    tournament,
    participants,
    matches,
    standings,
    scorers,
    sponsors,
    template,
    format,
    style,
    sectionConfig,
    photoSrc,
    photoDim,
    selectedGroup,
    scheduleFilter,
    safeSchedulePage,
    featuredSponsor?.id,
    spotlightMessage,
    featuredParticipant?.id,
    featuredTeamName,
    featuredTeamEyebrow,
    featuredTeamPhotoSrc,
    fewaHostClub,
    fewaPresents,
    fewaEdition,
    fewaPrefix,
    fewaTitle,
    fewaRibbon,
    fewaDateLine1,
    fewaDateLine2,
    fewaVenue,
    fewaAddress,
    fewaShowLeftBadge,
    fewaLeftBadgeSrc,
    fewaShowAnfaBadge,
    fewaRightBadgeSrc,
    hnfc,
    qrValue,
  ]);

  if (!open) return null;

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  const fileName = `${(tournament.slug || tournament.name).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${template}-${format}.png`;

  const handleDownload = () => {
    if (!previewUrl) return;
    const a = document.createElement('a');
    a.href = previewUrl;
    a.download = fileName;
    a.click();
    flash(`Downloaded ${fileName}`);
  };

  const handleCopy = async () => {
    if (!blob) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      flash('Image copied to clipboard');
    } catch {
      handleDownload();
    }
  };

  const buildCaption = () => {
    if (template === 'team') {
      const teamLabel = featuredTeamName.trim() || featuredParticipant?.name || club.name;
      const eyebrow = featuredTeamEyebrow.trim() || 'Participating Team';
      return [
        `⚽ ${eyebrow}: ${teamLabel}`,
        `${tournament.name} — hosted by ${club.name}`,
        '',
        `Follow live scores, tables & fixtures:`,
        publicUrl,
      ].join('\n');
    }
    if (template === 'spotlight' && featuredSponsor) {
      const shout = spotlightMessage.trim() || `Thank you to ${featuredSponsor.name} for supporting ${tournament.name}!`;
      const webLine = featuredSponsor.website_url?.trim()
        ? `🌐 ${featuredSponsor.website_url.trim().replace(/^https?:\/\//i, '')}`
        : '';
      return [
        `🌟 Sponsor Spotlight: ${featuredSponsor.name}`,
        shout,
        webLine,
        '',
        `⚽ ${tournament.name} — hosted by ${club.name}`,
        publicUrl,
      ].filter((line, i, arr) => line !== '' || (i > 0 && arr[i - 1] !== '')).join('\n');
    }
    const presents = titleSponsor(sponsors);
    const tplLabel = TOURNAMENT_TEMPLATES.find(t => t.id === template)?.label || 'Tournament Update';
    const headline = presents ? `${presents.name} presents ${tournament.name}` : tournament.name;
    const datePart = tournament.start_date
      ? new Date(tournament.start_date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
      : '';
    const metaLines = [
      datePart ? `📅 ${datePart}` : '',
      tournament.venue ? `📍 ${tournament.venue}` : '',
    ].filter(Boolean);
    return [
      `⚽ ${headline}`,
      `${tplLabel} — hosted by ${club.name}`,
      ...metaLines,
      '',
      `Follow live scores, tables & fixtures:`,
      publicUrl,
    ].join('\n');
  };

  const handleCopyCaption = async () => {
    try {
      await navigator.clipboard.writeText(buildCaption());
      flash('Caption copied, ready for WhatsApp and Instagram');
    } catch {
      flash('Could not copy caption');
    }
  };

  const handlePostToSocials = async () => {
    if (!blob || !socialsConnected || postingSocial) return;
    setPostingSocial(true);
    setSocialResult(null);
    try {
      const res = await publishSocial({
        clubId: club.id,
        key: makeSocialPostKey('tournament', `${tournament.id}-${template}-${format}`),
        caption: buildCaption(),
        by: user?.full_name || '',
        image: blob,
      });
      setSocialResult(res);
      if (res.status === 'shared') flash(publishSummary(res));
    } finally {
      setPostingSocial(false);
    }
  };

  const handleShare = async () => {
    if (!blob) return;
    const file = new File([blob], fileName, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          title: tournament.name,
          text: `${tournament.name} · ${publicUrl}`,
          files: [file],
        });
        return;
      } catch {
        // User cancelled or unsupported
      }
    }
    handleDownload();
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    setPhotoSrc(url);
    setStyle('photo');
    flash('Applied custom background photo');
  };

  const handleTeamPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    setFeaturedTeamPhotoSrc(prev => {
      if (prev?.startsWith('blob:')) URL.revokeObjectURL(prev);
      return url;
    });
    flash('Applied team photo');
  };

  const handleFewaLeftBadgeUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    setFewaLeftBadgeSrc(prev => {
      if (prev?.startsWith('blob:')) URL.revokeObjectURL(prev);
      return url;
    });
    setFewaShowLeftBadge(true);
    flash('Applied top-left badge');
  };

  const handleHnfcCrestUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    setHnfc(prev => {
      if (prev.crestSrc?.startsWith('blob:')) URL.revokeObjectURL(prev.crestSrc);
      return { ...prev, crestSrc: url, showCrest: true };
    });
    flash('Applied top-left crest');
  };

  const handleFewaRightBadgeUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    setFewaRightBadgeSrc(prev => {
      if (prev?.startsWith('blob:')) URL.revokeObjectURL(prev);
      return url;
    });
    setFewaShowAnfaBadge(true);
    flash('Applied top-right badge');
  };

  const proStyles = TOURNAMENT_BROADCAST_STYLES.filter(s => s.group === 'pro');
  const clubStyles = TOURNAMENT_BROADCAST_STYLES.filter(s => s.group === 'club');
  const activeStyleMeta = TOURNAMENT_BROADCAST_STYLES.find(s => s.id === style);
  const dim = CARD_SIZES[format];

  const compactInputStyle: React.CSSProperties = {
    width: '100%',
    minWidth: 0,
    maxWidth: '100%',
    boxSizing: 'border-box',
    fontSize: '0.82rem',
    padding: '0.42rem 0.6rem',
  };

  return (
    <div className="tp-qr-backdrop" role="dialog" aria-modal="true" aria-label="Shareable tournament graphic studio" onClick={onClose}>
      <div className="tg-modal" onClick={e => e.stopPropagation()}>
        <div className="tg-head">
          <div>
            <h3>Share graphic</h3>
            <p>Download a 1080px picture for Instagram, WhatsApp and Facebook.</p>
          </div>
          <button type="button" className="btn btn-sm btn-secondary" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {/* Hidden real QR SVG used to feed the canvas renderer */}
        <div ref={qrHostRef} style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', pointerEvents: 'none' }} aria-hidden="true">
          <QRCodeSVG value={qrValue} size={180} level="M" includeMargin={false} />
        </div>

        <div className="tg-body">
          {/* Left: Controls */}
          <div className="tg-controls">
            <div>
              <label className="tg-sec-lbl" htmlFor="tg-style-select">
                1. Broadcast and club style ({TOURNAMENT_BROADCAST_STYLES.length})
              </label>
              <div className="tg-select-wrap">
                {activeStyleMeta && (
                  <span className="tg-swatch" style={{ background: activeStyleMeta.swatch }} aria-hidden="true" />
                )}
                <select
                  id="tg-style-select"
                  className="tg-select"
                  value={style}
                  onChange={e => setStyle(e.target.value as TournamentBroadcastStyle)}
                >
                  <optgroup label="Broadcast">
                    {proStyles.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.label}: {s.desc}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Club and matchday">
                    {clubStyles.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.label}: {s.desc}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
            </div>

            {style === 'fewafc' && (
              <details open style={{ border: '1px solid var(--border-color)', borderRadius: '0.6rem', padding: '0.6rem 0.7rem', background: 'var(--hc-gold-16)' }}>
                <summary className="tg-sec-lbl" style={{ cursor: 'pointer', marginBottom: 0 }}>
                  FEWA FC template text and badges
                </summary>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.6rem' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
                    <div>
                      <label className="tg-sec-lbl" htmlFor="tg-fewa-host">Host club</label>
                      <input id="tg-fewa-host" type="text" className="form-input" value={fewaHostClub} onChange={e => setFewaHostClub(e.target.value)} style={compactInputStyle} />
                    </div>
                    <div>
                      <label className="tg-sec-lbl" htmlFor="tg-fewa-presents">Sub-header</label>
                      <input id="tg-fewa-presents" type="text" className="form-input" value={fewaPresents} onChange={e => setFewaPresents(e.target.value)} placeholder="PRESENTS" style={compactInputStyle} />
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '0.7fr 1.3fr', gap: '0.45rem' }}>
                    <div>
                      <label className="tg-sec-lbl" htmlFor="tg-fewa-edition">Trophy edition</label>
                      <input id="tg-fewa-edition" type="text" className="form-input" value={fewaEdition} onChange={e => setFewaEdition(e.target.value)} placeholder="e.g. 7TH" style={compactInputStyle} />
                    </div>
                    <div>
                      <label className="tg-sec-lbl" htmlFor="tg-fewa-prefix">Title sponsor or prefix</label>
                      <input id="tg-fewa-prefix" type="text" className="form-input" value={fewaPrefix} onChange={e => setFewaPrefix(e.target.value)} placeholder="e.g. GRACE" style={compactInputStyle} />
                    </div>
                  </div>
                  <div>
                    <label className="tg-sec-lbl" htmlFor="tg-fewa-title">Shield title</label>
                    <input id="tg-fewa-title" type="text" className="form-input" value={fewaTitle} onChange={e => setFewaTitle(e.target.value)} placeholder="TAAL BARAHI CUP" style={compactInputStyle} />
                  </div>
                  <div>
                    <label className="tg-sec-lbl" htmlFor="tg-fewa-ribbon">Gold ribbon subtitle</label>
                    <input id="tg-fewa-ribbon" type="text" className="form-input" value={fewaRibbon} onChange={e => setFewaRibbon(e.target.value)} placeholder="9A SIDE FOOTBALL TOURNAMENT" style={compactInputStyle} />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '0.85fr 1.15fr', gap: '0.45rem' }}>
                    <div>
                      <label className="tg-sec-lbl" htmlFor="tg-fewa-day">Day</label>
                      <input id="tg-fewa-day" type="text" className="form-input" value={fewaDateLine1} onChange={e => setFewaDateLine1(e.target.value)} placeholder="SUNDAY" style={compactInputStyle} />
                    </div>
                    <div>
                      <label className="tg-sec-lbl" htmlFor="tg-fewa-date">Date</label>
                      <input id="tg-fewa-date" type="text" className="form-input" value={fewaDateLine2} onChange={e => setFewaDateLine2(e.target.value)} placeholder="13 DECEMBER 2026" style={compactInputStyle} />
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
                    <div>
                      <label className="tg-sec-lbl" htmlFor="tg-fewa-venue">Venue</label>
                      <input id="tg-fewa-venue" type="text" className="form-input" value={fewaVenue} onChange={e => setFewaVenue(e.target.value)} placeholder="Rydalmere Park" style={compactInputStyle} />
                    </div>
                    <div>
                      <label className="tg-sec-lbl" htmlFor="tg-fewa-addr">Address</label>
                      <input id="tg-fewa-addr" type="text" className="form-input" value={fewaAddress} onChange={e => setFewaAddress(e.target.value)} placeholder="(35 South St, Rydalmere)" style={compactInputStyle} />
                    </div>
                  </div>

                  {/* Top-Left Badge (FEWA FC / Club) — toggleable & uploadable */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', paddingTop: '0.35rem', borderTop: '1px solid var(--border-color)' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={fewaShowLeftBadge}
                        onChange={e => setFewaShowLeftBadge(e.target.checked)}
                      />
                      <span>Show top-left badge (FEWA FC / Club)</span>
                    </label>
                    {fewaShowLeftBadge && (
                      <div className="tg-pill-row">
                        <label className="tg-pill" style={{ cursor: 'pointer' }}>
                          <Upload size={12} aria-hidden="true" /> {fewaLeftBadgeSrc ? 'Change left badge' : 'Upload left badge'}
                          <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleFewaLeftBadgeUpload} />
                        </label>
                        {fewaLeftBadgeSrc && (
                          <button type="button" className="tg-pill" onClick={() => setFewaLeftBadgeSrc(undefined)}>
                            Reset default
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Top-Right Badge (ANFA / Partner) — toggleable & uploadable */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', paddingTop: '0.35rem', borderTop: '1px solid var(--border-color)' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={fewaShowAnfaBadge}
                        onChange={e => setFewaShowAnfaBadge(e.target.checked)}
                      />
                      <span>Show top-right badge (ANFA / Partner)</span>
                    </label>
                    {fewaShowAnfaBadge && (
                      <div className="tg-pill-row">
                        <label className="tg-pill" style={{ cursor: 'pointer' }}>
                          <Upload size={12} aria-hidden="true" /> {fewaRightBadgeSrc ? 'Change right badge' : 'Upload right badge'}
                          <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleFewaRightBadgeUpload} />
                        </label>
                        {fewaRightBadgeSrc && (
                          <button type="button" className="tg-pill" onClick={() => setFewaRightBadgeSrc(undefined)}>
                            Reset default
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </details>
            )}

            {style === 'hnfc' && (
              <details open style={{ border: '1px solid var(--border-color)', borderRadius: '0.6rem', padding: '0.6rem 0.7rem', background: 'var(--hc-gold-16)' }}>
                <summary className="tg-sec-lbl" style={{ cursor: 'pointer', marginBottom: 0 }}>
                  HNFC template text and crest
                </summary>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.6rem' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 0.6fr', gap: '0.45rem' }}>
                    <div>
                    <label className="tg-sec-lbl" htmlFor="tg-hnfc-title">Cup title</label>
                    <input id="tg-hnfc-title" type="text" className="form-input" value={hnfc.title} onChange={e => setHnfcField('title', e.target.value)} placeholder="HNFC CUP" style={compactInputStyle} />
                  </div>
                    <div>
                    <label className="tg-sec-lbl" htmlFor="tg-hnfc-year">Year</label>
                    <input id="tg-hnfc-year" type="text" className="form-input" value={hnfc.year} onChange={e => setHnfcField('year', e.target.value)} placeholder="2026" style={compactInputStyle} />
                  </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 0.6fr', gap: '0.45rem' }}>
                    <div>
                    <label className="tg-sec-lbl" htmlFor="tg-hnfc-presenterName">Presented by</label>
                    <input id="tg-hnfc-presenterName" type="text" className="form-input" value={hnfc.presenterName} onChange={e => setHnfcField('presenterName', e.target.value)} placeholder="Title sponsor name" style={compactInputStyle} />
                  </div>
                    <div>
                    <label className="tg-sec-lbl" htmlFor="tg-hnfc-presents">Sub-header</label>
                    <input id="tg-hnfc-presents" type="text" className="form-input" value={hnfc.presents} onChange={e => setHnfcField('presents', e.target.value)} placeholder="PRESENTS" style={compactInputStyle} />
                  </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '0.8fr 1.2fr', gap: '0.45rem' }}>
                    <div>
                    <label className="tg-sec-lbl" htmlFor="tg-hnfc-date">Date</label>
                    <input id="tg-hnfc-date" type="text" className="form-input" value={hnfc.date} onChange={e => setHnfcField('date', e.target.value)} placeholder="DECEMBER 19, 2026" style={compactInputStyle} />
                  </div>
                    <div>
                    <label className="tg-sec-lbl" htmlFor="tg-hnfc-venue">Venue</label>
                    <input id="tg-hnfc-venue" type="text" className="form-input" value={hnfc.venue} onChange={e => setHnfcField('venue', e.target.value)} placeholder="North Turramurra Recreation Area (NTRA)" style={compactInputStyle} />
                  </div>
                  </div>
                  <label className="tg-slider-row">
                    <span>Cup logo size</span>
                    <input type="range" min={50} max={120} step={5} value={hnfc.logoSize} onChange={e => setHnfcField('logoSize', Number(e.target.value))} />
                    <span>{hnfc.logoSize}%</span>
                  </label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', paddingTop: '0.35rem', borderTop: '1px solid var(--border-color)' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', cursor: 'pointer' }}>
                      <input type="checkbox" checked={hnfc.showCrest} onChange={e => setHnfcField('showCrest', e.target.checked)} />
                      <span>Show top-left crest (HNFC)</span>
                    </label>
                    {hnfc.showCrest && (
                      <div className="tg-pill-row">
                        <label className="tg-pill" style={{ cursor: 'pointer' }}>
                          <Upload size={12} aria-hidden="true" /> {hnfc.crestSrc ? 'Change crest' : 'Upload crest'}
                          <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleHnfcCrestUpload} />
                        </label>
                        {hnfc.crestSrc && (
                          <button type="button" className="tg-pill" onClick={() => setHnfcField('crestSrc', undefined)}>
                            Reset default
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </details>
            )}

            <div>
              <label className="tg-sec-lbl" htmlFor="tg-template-select">
                2. Graphic type ({TOURNAMENT_TEMPLATES.length})
              </label>
              <select
                id="tg-template-select"
                className="tg-select"
                value={template}
                onChange={e => setTemplate(e.target.value as TournamentGraphicTemplate)}
              >
                {TOURNAMENT_TEMPLATES.map(t => (
                  <option key={t.id} value={t.id}>
                    {t.label}: {t.desc}
                  </option>
                ))}
              </select>
            </div>

            {template === 'team' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {participants.length > 0 && (
                  <div>
                    <label className="tg-sec-lbl" htmlFor="tg-team-select">
                      Participating team ({participants.length})
                    </label>
                    <select
                      id="tg-team-select"
                      className="tg-select"
                      value={featuredParticipant?.id || ''}
                      onChange={e => {
                        setFeaturedTeamId(e.target.value);
                        setFeaturedTeamName('');
                      }}
                    >
                      {participants.map(p => (
                        <option key={p.id} value={p.id}>
                          {p.name}{p.group ? ` (Group ${p.group})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
                  <div>
                    <label className="tg-sec-lbl" htmlFor="tg-team-eyebrow">Small line above the name</label>
                    <input
                      id="tg-team-eyebrow"
                      type="text"
                      className="form-input"
                      value={featuredTeamEyebrow}
                      onChange={e => setFeaturedTeamEyebrow(e.target.value)}
                      placeholder="PARTICIPATING TEAM"
                      style={compactInputStyle}
                    />
                  </div>
                  <div>
                    <label className="tg-sec-lbl" htmlFor="tg-team-name">Team name override</label>
                    <input
                      id="tg-team-name"
                      type="text"
                      className="form-input"
                      value={featuredTeamName}
                      onChange={e => setFeaturedTeamName(e.target.value)}
                      placeholder={featuredParticipant?.name || club.name}
                      style={compactInputStyle}
                    />
                  </div>
                </div>
                <div className="tg-pill-row">
                  <label className="tg-pill" style={{ cursor: 'pointer' }}>
                    <Upload size={12} aria-hidden="true" /> {featuredTeamPhotoSrc ? 'Change team photo' : 'Upload team photo'}
                    <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleTeamPhotoUpload} />
                  </label>
                  {featuredTeamPhotoSrc && (
                    <button
                      type="button"
                      className="tg-pill"
                      onClick={() => setFeaturedTeamPhotoSrc(undefined)}
                    >
                      Clear photo
                    </button>
                  )}
                </div>
              </div>
            )}

            {template === 'spotlight' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                <div>
                  <label className="tg-sec-lbl" htmlFor="tg-spotlight-sponsor">
                    Featured sponsor ({activeTournamentSponsors.length})
                  </label>
                  {activeTournamentSponsors.length > 0 ? (
                    <select
                      id="tg-spotlight-sponsor"
                      className="tg-select"
                      value={featuredSponsor?.id || ''}
                      onChange={e => setSpotlightSponsorId(e.target.value)}
                    >
                      {activeTournamentSponsors.map(sp => (
                        <option key={sp.id} value={sp.id}>
                          {sp.name} ({sp.placement === 'title' ? 'Presenting' : sp.category})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      Add an active sponsor in the Sponsors tab to feature them here.
                    </p>
                  )}
                </div>
                {activeTournamentSponsors.length > 0 && (
                  <div>
                    <label className="tg-sec-lbl" htmlFor="tg-spotlight-msg">
                      Shout-out message (optional)
                    </label>
                    <input
                      id="tg-spotlight-msg"
                      type="text"
                      className="form-input"
                      value={spotlightMessage}
                      onChange={e => setSpotlightMessage(e.target.value)}
                      placeholder={`Proudly supporting ${tournament.name}`}
                      style={{ width: '100%', minWidth: 0, maxWidth: '100%', boxSizing: 'border-box', fontSize: '0.85rem', padding: '0.48rem 0.65rem' }}
                    />
                  </div>
                )}
              </div>
            )}

            {template === 'standings' && groups.length > 1 && (
              <div>
                <label className="tg-sec-lbl" htmlFor="tg-group-select">Group table</label>
                <select
                  id="tg-group-select"
                  className="tg-select"
                  value={selectedGroup || groups[0]}
                  onChange={e => setSelectedGroup(e.target.value)}
                >
                  {groups.map(g => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>
            )}

            {template === 'schedule' && (hasKnockoutMatches || schedulePitches.length > 0 || totalSchedulePages > 1) && (
              <div className="tg-select-row">
                {(hasKnockoutMatches || schedulePitches.length > 0) && (
                  <div>
                    <label className="tg-sec-lbl" htmlFor="tg-schedule-filter">Schedule filter</label>
                    <select
                      id="tg-schedule-filter"
                      className="tg-select"
                      value={scheduleFilter}
                      onChange={e => {
                        setScheduleFilter(e.target.value);
                        setSchedulePage(0);
                      }}
                    >
                      <option value="all">All matches ({matches.length})</option>
                      {hasGroupMatches && hasKnockoutMatches && (
                        <option value="group">Group stage</option>
                      )}
                      {hasKnockoutMatches && (
                        <option value="knockout">Knockout stage</option>
                      )}
                      {schedulePitches.map(pitch => (
                        <option key={pitch} value={`pitch:${pitch}`}>{pitch}</option>
                      ))}
                    </select>
                  </div>
                )}
                {totalSchedulePages > 1 && (
                  <div>
                    <label className="tg-sec-lbl" htmlFor="tg-schedule-page">
                      Page ({filteredScheduleCount} matches)
                    </label>
                    <select
                      id="tg-schedule-page"
                      className="tg-select"
                      value={safeSchedulePage}
                      onChange={e => setSchedulePage(Number(e.target.value))}
                    >
                      {Array.from({ length: totalSchedulePages }, (_, i) => (
                        <option key={i} value={i}>
                          Page {i + 1} of {totalSchedulePages}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            <div>
              <div className="tg-sec-lbl">3. Format</div>
              <div className="tg-pill-row">
                {FORMAT_LABELS.map(f => (
                  <button
                    key={f.id}
                    type="button"
                    className={`tg-pill${format === f.id ? ' active' : ''}`}
                    onClick={() => {
                      setFormat(f.id);
                      setSchedulePage(0);
                    }}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="tg-photo-box">
              <div className="tg-sec-lbl" style={{ marginBottom: 0 }}>Background photo (optional)</div>
              <div className="tg-pill-row">
                {tournament.banner_url && (
                  <button
                    type="button"
                    className="tg-pill"
                    onClick={() => {
                      setPhotoSrc(tournament.banner_url);
                      setStyle('photo');
                    }}
                  >
                    <ImageIcon size={12} aria-hidden="true" /> Use tournament cover
                  </button>
                )}
                <label className="tg-pill" style={{ cursor: 'pointer' }}>
                  <Upload size={12} aria-hidden="true" /> Upload photo
                  <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handlePhotoUpload} />
                </label>
              </div>
              {style === 'photo' && (
                <label className="tg-slider-row">
                  <span>Photo dimness</span>
                  <input
                    type="range"
                    min={35}
                    max={88}
                    value={photoDim}
                    onChange={e => setPhotoDim(Number(e.target.value))}
                  />
                  <span>{photoDim}%</span>
                </label>
              )}
            </div>

            <div>
              <div className="tg-sec-lbl">4. Customise sections</div>
              <GraphicSectionControls
                config={sectionConfig}
                onChange={setSectionConfig}
                onReset={resetSectionConfig}
                sponsors={graphicSponsors}
                supportsQr
                clubColors={{ primary: club.primary_color, secondary: club.secondary_color, accent: club.accent_color }}
                defaultTab="top"
              />
            </div>

            {(() => {
              const socialStatus: 'idle' | 'success' | 'partial' | 'error' = !socialResult
                ? 'idle'
                : socialResult.status === 'shared'
                  ? socialResult.errors?.length
                    ? 'partial'
                    : 'success'
                  : 'error';
              return (
                <>
                  <div className="tg-actions">
                    <button type="button" className="btn btn-primary" onClick={handleDownload} disabled={!previewUrl}>
                      <Download size={15} aria-hidden="true" /> Download PNG
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary tg-action-full"
                      style={socialButtonVisualStyle(socialStatus)}
                      onClick={handlePostToSocials}
                      disabled={!socialsConnected || !blob || postingSocial}
                      title={
                        socialsConnected
                          ? `Post the graphic and caption to ${socialTarget}`
                          : 'Connect Facebook or Instagram in Admin → Social Media to post directly'
                      }
                    >
                      {postingSocial ? (
                        <Loader2 size={15} className="spin" aria-hidden="true" />
                      ) : socialStatus === 'success' ? (
                        <Check size={15} aria-hidden="true" />
                      ) : socialStatus === 'error' || socialStatus === 'partial' ? (
                        <RotateCcw size={15} aria-hidden="true" />
                      ) : (
                        <Send size={15} aria-hidden="true" />
                      )}
                      {postingSocial
                        ? `Posting to ${socialTarget}…`
                        : !socialsConnected
                          ? 'Post to Socials'
                          : socialStatus === 'success'
                            ? `Posted to ${socialTarget}`
                            : socialStatus === 'error'
                              ? 'Try again'
                              : `Post to ${socialTarget}`}
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={handleCopy} disabled={!blob}>
                      <Copy size={15} aria-hidden="true" /> Copy
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={handleCopyCaption}>
                      <FileText size={15} aria-hidden="true" /> Caption
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={handleShare} disabled={!blob}>
                      <Share2 size={15} aria-hidden="true" /> Share
                    </button>
                  </div>
                  {socialResult && (
                    <SocialPostFeedbackCard
                      result={socialResult}
                      fallbackText={publishSummary(socialResult)}
                      fallbackOk={socialResult.status === 'shared'}
                      page={socialAccount?.page}
                      onDismiss={() => setSocialResult(null)}
                    />
                  )}
                </>
              );
            })()}
          </div>

          {/* Right: Live PNG Stage */}
          <div className="tg-stage">
            <div className="tg-stage-meta">
              <span>{dim.w} × {dim.h} px · {FORMAT_LABELS.find(f => f.id === format)?.hint}</span>
              {toast && <span className="tg-toast">{toast}</span>}
            </div>
            <div className="tg-preview-frame">
              {previewUrl ? (
                <img src={previewUrl} alt={`${tournament.name} shareable graphic preview`} className={`tg-preview-img fmt-${format}`} />
              ) : (
                <div className="tg-loading">
                  <Loader2 size={24} className="spin" />
                  <span>Rendering graphic…</span>
                </div>
              )}
              {rendering && previewUrl && (
                <div className="tg-rendering-badge">
                  <Loader2 size={13} className="spin" /> Updating…
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
