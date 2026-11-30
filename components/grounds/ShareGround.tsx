'use client';

// "Posting a fixture here?" on a ground page: copy the guide's link, save a raw QR code,
// or download a branded 3-section ground poster (for a clubhouse noticeboard or fixture flyer).
import { useRef, useState } from 'react';
import { Copy, Check, QrCode, Download } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { composeGraphic, createGraphicTheme, drawRoundRect } from '@/lib/graphics';

export default function ShareGround({ url, fileName, title }: { url: string; fileName: string; title?: string }) {
  const [copied, setCopied] = useState(false);
  const [makingPoster, setMakingPoster] = useState(false);
  const qrRef = useRef<HTMLDivElement>(null);
  const linkRef = useRef<HTMLInputElement>(null);
  const shown = url.replace(/^https?:\/\//, '');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      linkRef.current?.focus();
      linkRef.current?.select();
    }
  };

  const saveQr = () => {
    const canvas = qrRef.current?.querySelector('canvas');
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${fileName}-qr.png`;
    a.click();
  };

  const savePoster = async () => {
    const qrCanvas = qrRef.current?.querySelector('canvas');
    if (!qrCanvas || makingPoster) return;
    setMakingPoster(true);
    try {
      const displayTitle = title || fileName.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
      const blob = await composeGraphic({
        format: 'post',
        theme: createGraphicTheme({ mode: 'light', primary: '#047857' }),
        config: {
          header: { showLogo: false, showMainSponsor: false, align: 'center', surface: 'transparent', showDivider: true },
          footer: { showSponsors: false, showQr: false, surface: 'solid-bar', showTopAccent: true },
        },
        header: {
          clubName: 'Ground Guide',
          title: displayTitle,
          subtitle: 'Scan for field map, parking & directions',
          tag: 'GROUND GUIDE',
        },
        footer: {
          clubLink: shown,
        },
        backdrop: (ctx, W, H) => {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, W, H);
        },
        renderContent: (ctx, rect, { W, fonts }) => {
          const cardSize = Math.min(rect.w - 120, rect.h - 110, 620);
          const pad = 32;
          const x = (W - cardSize) / 2;
          const y = rect.y + (rect.h - cardSize - 64) / 2;
          drawRoundRect(ctx, x, y, cardSize, cardSize, 28);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.strokeStyle = '#0F172A';
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(qrCanvas, x + pad, y + pad, cardSize - pad * 2, cardSize - pad * 2);
          ctx.imageSmoothingEnabled = true;

          ctx.fillStyle = '#0F172A';
          ctx.font = `800 30px ${fonts.heading}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText('SCAN WITH PHONE CAMERA', W / 2, y + cardSize + 24);
        },
      });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `${fileName}-poster.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
    } finally {
      setMakingPoster(false);
    }
  };

  return (
    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.8rem', flexWrap: 'wrap' }}>
      <input ref={linkRef} className="form-input" readOnly value={shown} aria-label="Link to this ground guide" onFocus={e => e.currentTarget.select()} style={{ flex: '1 1 240px', fontSize: '0.85rem' }} />
      <button type="button" className="btn btn-primary" onClick={copy} style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center' }}>
        {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />} {copied ? 'Copied' : 'Copy link'}
      </button>
      <button type="button" className="btn btn-outline" onClick={saveQr} style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center' }}>
        <QrCode size={15} aria-hidden="true" /> Save QR code
      </button>
      <button type="button" className="btn btn-outline" onClick={() => void savePoster()} disabled={makingPoster} style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center' }}>
        <Download size={15} aria-hidden="true" /> {makingPoster ? 'Making poster…' : 'Save poster'}
      </button>
      <div ref={qrRef} style={{ display: 'none' }} aria-hidden="true">
        <QRCodeCanvas value={url} size={1024} marginSize={4} level="M" />
      </div>
    </div>
  );
}
