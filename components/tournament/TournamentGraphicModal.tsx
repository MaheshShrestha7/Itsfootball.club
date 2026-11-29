'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, Download, Image as ImageIcon, Loader2, Share2, Upload, X } from 'lucide-react';
import {
  drawTournamentGraphic,
  TOURNAMENT_BROADCAST_STYLES,
  TOURNAMENT_TEMPLATES,
  type TournamentBroadcastStyle,
  type TournamentGraphicFormat,
  type TournamentGraphicTemplate,
  type TournamentScorerRow,
} from '@/lib/tournament-share-card';
import { CARD_SIZES } from '@/lib/share-card';
import type { TournamentSponsor } from '@/lib/tournament-sponsors';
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
  { id: 'post', label: '4:5 Post', hint: '1080 × 1350 · Instagram / WhatsApp' },
  { id: 'story', label: '9:16 Story', hint: '1080 × 1920 · Stories / Status' },
  { id: 'square', label: '1:1 Square', hint: '1080 × 1080 · Facebook / Feed' },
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
  const [showPresents, setShowPresents] = useState(true);
  const [showSponsors, setShowSponsors] = useState(true);
  const [showQr, setShowQr] = useState(true);
  const [photoSrc, setPhotoSrc] = useState<string | undefined>(tournament.banner_url);
  const [photoDim, setPhotoDim] = useState(64);
  const [selectedGroup, setSelectedGroup] = useState<string | undefined>(undefined);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [rendering, setRendering] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const qrHostRef = useRef<HTMLDivElement>(null);

  const groups = useMemo(
    () => [...new Set(standings.map(s => s.group || 'League'))],
    [standings],
  );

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
          showPresents,
          showSponsors,
          showQr,
          qrDataUrl: showQr ? getQrDataUrl() : undefined,
          photoSrc,
          photoDim: photoDim / 100,
          selectedGroup,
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
    showPresents,
    showSponsors,
    showQr,
    photoSrc,
    photoDim,
    selectedGroup,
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
              <div className="tg-sec-lbl">1. Broadcast &amp; Club Style ({TOURNAMENT_BROADCAST_STYLES.length})</div>
              <div className="tg-style-list">
                <div className="tg-group-lbl">Pro Broadcast</div>
                {proStyles.map(s => (
                  <button
                    key={s.id}
                    type="button"
                    className={`tg-style-row${style === s.id ? ' active' : ''}`}
                    onClick={() => setStyle(s.id)}
                  >
                    <span className="tg-style-left">
                      <span className="tg-swatch" style={{ background: s.swatch }} />
                      <span>
                        <strong>{s.label}</strong>
                        <small>{s.desc}</small>
                      </span>
                    </span>
                    {style === s.id && <Check size={14} aria-hidden="true" />}
                  </button>
                ))}
                <div className="tg-group-lbl">Club &amp; Matchday Classics</div>
                {clubStyles.map(s => (
                  <button
                    key={s.id}
                    type="button"
                    className={`tg-style-row${style === s.id ? ' active' : ''}`}
                    onClick={() => setStyle(s.id)}
                  >
                    <span className="tg-style-left">
                      <span className="tg-swatch" style={{ background: s.swatch }} />
                      <span>
                        <strong>{s.label}</strong>
                        <small>{s.desc}</small>
                      </span>
                    </span>
                    {style === s.id && <Check size={14} aria-hidden="true" />}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="tg-sec-lbl">2. Graphic Type ({TOURNAMENT_TEMPLATES.length})</div>
              <div className="tg-tpl-grid">
                {TOURNAMENT_TEMPLATES.map(t => (
                  <button
                    key={t.id}
                    type="button"
                    className={`tg-tpl-btn${template === t.id ? ' active' : ''}`}
                    onClick={() => setTemplate(t.id)}
                  >
                    <strong>{t.label}</strong>
                    <span>{t.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            {template === 'standings' && groups.length > 1 && (
              <div>
                <div className="tg-sec-lbl">Group Table</div>
                <div className="tg-pill-row">
                  {groups.map(g => (
                    <button
                      key={g}
                      type="button"
                      className={`tg-pill${(selectedGroup || groups[0]) === g ? ' active' : ''}`}
                      onClick={() => setSelectedGroup(g)}
                    >
                      {g}
                    </button>
                  ))}
                </div>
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
                    onClick={() => setFormat(f.id)}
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
              <div className="tg-sec-lbl">4. Broadcast Elements</div>
              <div className="tg-toggles">
                <label className="tg-toggle">
                  <span>&ldquo;Presents&rdquo; sponsor (logo + name)</span>
                  <input type="checkbox" checked={showPresents} onChange={e => setShowPresents(e.target.checked)} />
                </label>
                <label className="tg-toggle">
                  <span>Tiered sponsors bar</span>
                  <input type="checkbox" checked={showSponsors} onChange={e => setShowSponsors(e.target.checked)} />
                </label>
                <label className="tg-toggle">
                  <span>Scan-to-follow QR code</span>
                  <input type="checkbox" checked={showQr} onChange={e => setShowQr(e.target.checked)} />
                </label>
              </div>
            </div>

            <div className="tg-actions">
              <button type="button" className="btn btn-primary" onClick={handleDownload} disabled={!previewUrl}>
                <Download size={15} aria-hidden="true" /> Download PNG
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleCopy} disabled={!blob}>
                <Copy size={15} aria-hidden="true" /> Copy
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleShare} disabled={!blob}>
                <Share2 size={15} aria-hidden="true" /> Share
              </button>
            </div>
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
