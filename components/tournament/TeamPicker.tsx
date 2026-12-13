'use client';

// A team box whose open list shows each club's crest beside its name (a native <select> can't show pictures).
// The list is portalled to <body> with fixed position, so the Edit all table's overflow and transformed
// ancestors can't clip or trap it.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { DEFAULT_CREST } from '@/lib/crest';

export type TeamOption = { value: string; label: string; logo?: string | null; section?: string };

export function TeamPicker({ value, options, onChange, label, className = '' }: {
  value: string;
  options: TeamOption[];
  onChange: (value: string) => void;
  label: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; maxHeight: number; up: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const current = options.find(o => o.value === value);

  const place = () => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const below = window.innerHeight - r.bottom - 8;
    const up = below < 260 && r.top > below;
    setPos({ left: r.left, top: up ? r.top - 4 : r.bottom + 4, width: Math.max(r.width, 240), maxHeight: Math.min(360, (up ? r.top : below) - 8), up });
  };

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e.type === 'keydown' && (e as KeyboardEvent).key !== 'Escape') return;
      if (e.type === 'pointerdown' && (list.current?.contains(e.target as Node) || btn.current?.contains(e.target as Node))) return;
      setOpen(false);
      if (e.type === 'keydown') btn.current?.focus();
    };
    const shut = (e: Event) => { if (!list.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    window.addEventListener('scroll', shut, true);
    window.addEventListener('resize', shut);
    list.current?.querySelector<HTMLElement>('[aria-selected="true"], [role="option"]')?.focus();
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
      window.removeEventListener('scroll', shut, true);
      window.removeEventListener('resize', shut);
    };
  }, [open]);

  // Up/down arrows move between options, like a native list
  const onListKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const opts = [...(list.current?.querySelectorAll<HTMLElement>('[role="option"]') || [])];
    const i = opts.indexOf(document.activeElement as HTMLElement);
    opts[Math.max(0, Math.min(opts.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
  };

  const crest = (o?: TeamOption) => <img src={o?.logo || DEFAULT_CREST} alt="" width={22} height={22} className={o?.logo ? undefined : 'is-slot'} />;

  return (
    <>
      <button ref={btn} type="button" className={`ht-group-select ht-tp ${className}`} aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${current?.label || value}`}
        onClick={() => { if (!open) place(); setOpen(o => !o); }}>
        {crest(current)}
        <span className="ht-tp-name">{current?.label || value}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {open && pos && createPortal(
        <div ref={list} role="listbox" aria-label={label} className="ht-tp-list" onKeyDown={onListKey}
          style={{ left: pos.left, width: pos.width, maxHeight: pos.maxHeight, ...(pos.up ? { bottom: window.innerHeight - pos.top } : { top: pos.top }) }}>
          {options.map((o, i) => {
            const head = o.section && o.section !== options[i - 1]?.section ? <p className="ht-tp-sec">{o.section}</p> : null;
            const on = o.value === value;
            return (
              <div key={o.value}>
                {head}
                <button type="button" role="option" aria-selected={on} className={`ht-tp-opt${on ? ' is-on' : ''}`} onClick={() => { onChange(o.value); setOpen(false); btn.current?.focus(); }}>
                  {crest(o)}
                  <span className="ht-tp-name">{o.label}</span>
                  {on && <Check size={15} aria-hidden="true" />}
                </button>
              </div>
            );
          })}
        </div>,
        document.body,
      )}
    </>
  );
}
