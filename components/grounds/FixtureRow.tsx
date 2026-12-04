// One fixture at a ground: date, time or result, teams, and where (ground pages and council pages)
import Link from 'next/link';
import type { GroundFixture } from '@/lib/grounds';

export default function FixtureRow({ f, timeZone }: { f: GroundFixture; timeZone: string }) {
  const d = new Date(f.date);
  const done = f.status === 'completed';
  const off = f.status === 'cancelled' || f.status === 'postponed';
  return (
    <Link href={`/${f.clubSlug}/match/${f.id}`} className="glass-panel" style={{ padding: '0.85rem 1.1rem', display: 'flex', alignItems: 'center', gap: '1rem', color: 'var(--text-primary)', textDecoration: 'none' }}>
      <div style={{ width: 96, flexShrink: 0 }}>
        <time dateTime={f.date} style={{ display: 'block', fontWeight: 800, fontSize: '0.88rem' }}>
          {d.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', timeZone })}
        </time>
        <div style={{ fontSize: '0.8rem', fontWeight: 700, color: done ? 'var(--club-ink)' : 'var(--text-muted)' }}>
          {off ? f.status[0].toUpperCase() + f.status.slice(1) : done ? 'Full time' : d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone })}
        </div>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700 }}>{done && f.homeScore != null && f.awayScore != null ? `${f.home} ${f.homeScore}–${f.awayScore} ${f.away}` : `${f.home} v ${f.away}`}</div>
        {(f.competition || f.pitch || f.ground) && <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{[f.ground && (f.pitch ? `${f.ground}, ${f.pitch}` : f.ground), f.competition, !f.ground && f.pitch].filter(Boolean).join(', ')}</div>}
      </div>
    </Link>
  );
}
