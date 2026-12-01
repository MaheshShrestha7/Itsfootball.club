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
  const graphicSponsors = useMemo(() => tournamentSponsorsToGraphic(sponsors), [sponsors]);
  const [photoSrc, setPhotoSrc] = useState<string | undefined>(tournament.banner_url);
  const [photoDim, setPhotoDim] = useState(64);
  const [selectedGroup, setSelectedGroup] = useState<string | undefined>(undefined);
  const [scheduleFilter, setScheduleFilter] = useState<string>('all');
  const [schedulePage, setSchedulePage] = useState<number>(0);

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
  }, [template, format, style]);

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
      flash('Caption copied — ready for WhatsApp & Instagram');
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

  const proStyles = TOURNAMENT_BROADCAST_STYLES.filter(s => s.group === 'pro');
  const clubStyles = TOURNAMENT_BROADCAST_STYLES.filter(s => s.group === 'club');
  const activeStyleMeta = TOURNAMENT_BROADCAST_STYLES.find(s => s.id === style);
  const dim = CARD_SIZES[format];

  return (
    <div className="tp-qr-backdrop" role="dialog" aria-modal="true" aria-label="Shareable tournament graphic studio" onClick={onClose}>
      <div className="tg-modal" onClick={e => e.stopPropagation()}>
        <div className="tg-head">
          <div>
            <h3>Shareable Tournament Graphic</h3>
            <p>Export broadcast-ready 1080px PNGs for Instagram, WhatsApp, and Facebook.</p>
          </div>
          <button type="button" className="btn btn-sm btn-secondary" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {/* Hidden real QR SVG used to feed the canvas renderer */}
        <div ref={qrHostRef} style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', pointerEvents: 'none' }} aria-hidden="true">
          <QRCodeSVG value={publicUrl} size={180} level="M" includeMargin={false} />
        </div>

        <div className="tg-body">
          {/* Left: Controls */}
          <div className="tg-controls">
            <div>
              <label className="tg-sec-lbl" htmlFor="tg-style-select">
                1. Broadcast &amp; Club Style ({TOURNAMENT_BROADCAST_STYLES.length})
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
                  <optgroup label="Pro Broadcast">
                    {proStyles.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.label} — {s.desc}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Club & Matchday Classics">
                    {clubStyles.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.label} — {s.desc}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
            </div>

            <div>
              <label className="tg-sec-lbl" htmlFor="tg-template-select">
                2. Graphic Type ({TOURNAMENT_TEMPLATES.length})
              </label>
              <select
                id="tg-template-select"
                className="tg-select"
                value={template}
                onChange={e => setTemplate(e.target.value as TournamentGraphicTemplate)}
              >
                {TOURNAMENT_TEMPLATES.map(t => (
                  <option key={t.id} value={t.id}>
                    {t.label} — {t.desc}
                  </option>
                ))}
              </select>
            </div>

            {template === 'standings' && groups.length > 1 && (
              <div>
                <label className="tg-sec-lbl" htmlFor="tg-group-select">Group Table</label>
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
                    <label className="tg-sec-lbl" htmlFor="tg-schedule-filter">Schedule Filter</label>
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
              <div className="tg-sec-lbl" style={{ marginBottom: 0 }}>Optional Background Photo</div>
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
              <div className="tg-sec-lbl">4. Customise Sections</div>
              <GraphicSectionControls
                config={sectionConfig}
                onChange={setSectionConfig}
                onReset={resetSectionConfig}
                sponsors={graphicSponsors}
                supportsQr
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
                          ? `Post graphic & caption directly to ${socialTarget}`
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
