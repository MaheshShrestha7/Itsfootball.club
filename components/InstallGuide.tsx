'use client';

// Getting a club's app onto the home screen. Android's Chrome has its own Install prompt (the My Club page
// shows its button); iPhones have none, so they get the three Safari steps instead: inline on My Club
// (IphoneSteps) and as a small card on the club's other pages (InstallBanner) until it is closed.
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Share, SquarePlus, Check, X } from 'lucide-react';

/** iPhone or iPad (an iPad's Safari says it is a Mac, but has a touch screen) */
export function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/** Opened from the home screen rather than in the browser */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
}

export function IphoneSteps({ name }: { name: string }) {
  const steps = [
    { icon: Share, text: 'Tap Share. If you can’t see it, tap ••• first.' },
    { icon: SquarePlus, text: 'Scroll down and tap Add to Home Screen.' },
    { icon: Check, text: `Tap Add. ${name} is now on your Home Screen.` },
  ];
  return (
    <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '0.6rem' }}>
      {steps.map(({ icon: Icon, text }, i) => (
        <li key={i} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.9rem' }}>
          <span aria-hidden="true" style={{ flex: '0 0 auto', width: 32, height: 32, borderRadius: 10, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(var(--club-primary-rgb), 0.14)', color: 'var(--club-ink)' }}>
            <Icon size={17} />
          </span>
          <span><strong>{i + 1}.</strong> {text}</span>
        </li>
      ))}
    </ol>
  );
}

const DISMISS_DAYS = 30;

/** The iPhone card on a club's pages; not on My Club (which shows the steps itself) or the admin area */
export function InstallBanner({ clubId, name, crest }: { clubId: string; name: string; crest: string }) {
  const pathname = usePathname() || '';
  const key = `install-guide-closed:${clubId}`;
  const [show, setShow] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let closedAt = 0;
    try {
      closedAt = Number(localStorage.getItem(key)) || 0;
    } catch {
      // storage blocked (private browsing): show it, it just won't stay closed
    }
    // Read after mount: the server can't know the phone, and a guess would flash the card for everyone
    setShow(isIos() && !isStandalone() && Date.now() - closedAt > DISMISS_DAYS * 86_400_000);
  }, [key]);

  const hidden = /\/(app|admin)(\/|$)/.test(pathname);
  if (!show || hidden) return null;

  const close = () => {
    setShow(false);
    try {
      localStorage.setItem(key, String(Date.now()));
    } catch {
      // nothing to keep it closed with
    }
  };

  return (
    <aside className="glass-panel" aria-label={`Get the ${name} app`}
      style={{
        position: 'fixed', zIndex: 40, left: '50%', transform: 'translateX(-50%)', width: 'min(480px, calc(100% - 24px))',
        bottom: 'calc(12px + var(--tabbar-clear, env(safe-area-inset-bottom, 0px)))', padding: '0.85rem 1rem',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)', display: 'grid', gap: '0.75rem',
      }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        <img src={crest} alt="" width={36} height={36} style={{ objectFit: 'contain', flex: '0 0 auto' }} />
        <span style={{ flex: 1, fontSize: '0.9rem', fontWeight: 600 }}>Get the {name} app on your Home Screen</span>
        {!open && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen(true)}>Show me</button>
        )}
        <button type="button" onClick={close} aria-label="Close"
          style={{ minWidth: 44, minHeight: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 0, color: 'var(--text-muted)', cursor: 'pointer' }}>
          <X size={18} />
        </button>
      </div>
      {open && <IphoneSteps name={name} />}
    </aside>
  );
}
