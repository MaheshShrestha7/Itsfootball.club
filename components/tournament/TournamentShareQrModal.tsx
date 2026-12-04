'use client';

import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, Printer, Share2, X } from 'lucide-react';
import SponsorLogo from '@/components/SponsorLogo';
import { useDialog } from '@/lib/use-escape-to-close';
import type { TournamentSponsor } from '@/lib/tournament-sponsors';

interface TournamentShareQrModalProps {
  tournamentName: string;
  clubName: string;
  venue?: string | null;
  url: string;
  mainSponsor?: TournamentSponsor;
  onClose: () => void;
}

/**
 * Share & Pitch-Side QR Poster modal for a public tournament page:
 * copy link, share to WhatsApp, or print a clean A4 pitch-side QR poster with the Main Sponsor lockup.
 */
export default function TournamentShareQrModal({
  tournamentName,
  clubName,
  venue,
  url,
  mainSponsor,
  onClose,
}: TournamentShareQrModalProps) {
  const [copied, setCopied] = useState(false);
  const [printing, setPrinting] = useState(false);
  const dialogRef = useDialog(true, onClose);

  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done, { once: true });
    const raf = requestAnimationFrame(() => window.print());
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('afterprint', done);
    };
  }, [printing]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch {
      // Clipboard blocked
    }
  };

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(
    `${tournamentName} — live scores, fixtures & tables: ${url}`
  )}`;

  const cleanDisplayUrl = url.replace(/^https?:\/\//i, '');

  return (
    <>
      <div
        className="tp-qr-backdrop"
        onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="tp-qr-title"
          className="tp-qr-dialog"
        >
          <div className="tp-qr-head">
            <div>
              <h2 id="tp-qr-title">{tournamentName}</h2>
              <span className="tp-qr-eyebrow">Share and pitch-side QR codes</span>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="ht-icon-btn">
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <div className="tp-qr-poster-preview">
            {mainSponsor && (
              <div className="tp-qr-sponsor">
                {mainSponsor.logo_url ? (
                  <span className="tp-qr-sponsor-pill">
                    <SponsorLogo src={mainSponsor.logo_url} name={mainSponsor.name} height={24} loading="eager" style={{ maxWidth: 110 }} />
                    <span>{mainSponsor.name}</span>
                  </span>
                ) : (
                  <span className="tp-qr-sponsor-pill">{mainSponsor.name}</span>
                )}
                <span className="tp-qr-presents">presents</span>
              </div>
            )}
            <div className="tp-qr-poster-name">{tournamentName}</div>
            <div className="tp-qr-poster-sub">
              Live scores, tables and pitch times{venue ? `. ${venue}` : ''}
            </div>
            <div className="tp-qr-code-box">
              <QRCodeSVG value={url} size={164} level="M" includeMargin={false} bgColor="#FFFFFF" fgColor="#070A0F" />
            </div>
            <div className="tp-qr-url">{cleanDisplayUrl}</div>
          </div>

          <div className="tp-qr-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={copyLink}>
              {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              <span>{copied ? 'Link copied' : 'Copy link'}</span>
            </button>
            <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm">
              <Share2 size={14} aria-hidden="true" />
              <span>WhatsApp</span>
            </a>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setPrinting(true)}>
              <Printer size={14} aria-hidden="true" />
              <span>Print A4 poster</span>
            </button>
          </div>
        </div>
      </div>

      {/* Dedicated printable A4 pitch-side poster (visible only during window.print()) */}
      {printing && (
        <div className="tp-qr-print-sheet" aria-hidden="true">
          <div className="tp-qr-print-inner">
            {mainSponsor && (
              <div className="tp-qr-print-sponsor">
                {mainSponsor.logo_url && <img src={mainSponsor.logo_url} alt="" style={{ maxHeight: 54, maxWidth: 180, objectFit: 'contain' }} />}
                <strong>{mainSponsor.name}</strong>
                <span>presents</span>
              </div>
            )}
            <h1>{tournamentName}</h1>
            <p className="tp-qr-print-lead">Scan for live scores, group tables &amp; pitch times</p>
            {venue && <p className="tp-qr-print-venue">{venue}</p>}
            <div className="tp-qr-print-code">
              <QRCodeSVG value={url} size={280} level="M" bgColor="#FFFFFF" fgColor="#070A0F" />
            </div>
            <p className="tp-qr-print-url">{cleanDisplayUrl}</p>
            <p className="tp-qr-print-foot">Hosted by {clubName} · Powered by itsfootball.club</p>
          </div>
        </div>
      )}
    </>
  );
}
