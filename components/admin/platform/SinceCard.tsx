'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { platformApi } from '@/components/admin/platform/api';
import { Crest } from '@/components/admin/platform/McArt';
import type { SinceData } from '@/lib/mission-control';
import type { PlatformClubItem } from '@/lib/supabase/types';
import { Building, CalendarClock, Check, Mail, Tag, Trophy, Users } from 'lucide-react';

interface Props {
  clubs: PlatformClubItem[];
  onSelectClub: (c: PlatformClubItem) => void;
  showToast: (msg: string) => void;
  refreshKey?: number;
}

const SHOWN = 3;
const TZ = 'Australia/Sydney';
const dayDate = (v: string | null | undefined) => (v ? new Date(v).toLocaleDateString('en-AU', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' }) : '');
const seenLabel = (v: string) => new Date(v).toLocaleString('en-AU', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const TIER: Record<string, string> = { platinum: 'Platinum', gold: 'Gold', silver: 'Silver', bronze: 'Bronze', grassroots: 'Grassroots' };

type Item = { key: string; clubId: string | null; title: string; detail: string };
type Cat = { id: string; label: string; icon: React.ElementType; tone: string; count: number; items: Item[] };

/** Since you last checked: what's new across the platform, one block per category. News, not jobs: never counted on Today. */
export default function SinceCard({ clubs, onSelectClub, showToast, refreshKey = 0 }: Props) {
  const [data, setData] = useState<SinceData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await platformApi<SinceData>('since');
    if (res.error) { setError(res.error); return; }
    setError(null);
    setData(res);
  }, []);
  useEffect(() => { load(); }, [load, refreshKey]);

  const club = (id: string | null) => (id ? clubs.find(c => c.id === id) : undefined);
  const clubName = (id: string | null) => club(id)?.name || 'A club';

  const markSeen = async () => {
    setSaving(true);
    const res = await platformApi<{ seenAt: string }>('since', { action: 'seen' });
    setSaving(false);
    if (res.error) return showToast(res.error);
    setOpen(new Set());
    load();
  };

  const cats: Cat[] = data ? [
    { id: 'clubs', label: 'New clubs', icon: Building, tone: 'new', count: data.clubs.count,
      items: data.clubs.items.map(c => { const k = club(c.id); return { key: c.id, clubId: c.id, title: c.name, detail: `Joined ${dayDate(c.created_at)}${k ? `, ${k.member_count} ${k.member_count === 1 ? 'member' : 'members'}` : ''}` }; }) },
    { id: 'tournaments', label: 'New tournaments', icon: Trophy, tone: 'wait', count: data.tournaments.count,
      items: data.tournaments.items.map(t => ({ key: t.id, clubId: t.club_id, title: t.name, detail: `${t.free ? 'Free tournament' : clubName(t.club_id)}${t.start_date ? `, starts ${dayDate(t.start_date)}` : ''}` })) },
    { id: 'fixtures', label: 'New fixtures', icon: CalendarClock, tone: 'wait', count: data.fixtures.count,
      items: data.fixtures.items.map(f => ({ key: f.club_id, clubId: f.club_id, title: clubName(f.club_id), detail: `${f.count} ${f.count === 1 ? 'fixture' : 'fixtures'}${f.first ? `, first ${dayDate(f.first)}` : ''}` })) },
    { id: 'results', label: 'Results in', icon: Check, tone: 'new', count: data.results.count,
      items: data.results.items.map(r => ({ key: r.id, clubId: r.club_id, title: `${r.home_team_name} ${r.home_score ?? 0}, ${r.away_team_name} ${r.away_score ?? 0}`, detail: `${clubName(r.club_id)}, ${dayDate(r.match_date)}` })) },
    { id: 'members', label: 'New members', icon: Users, tone: 'support', count: data.members.count,
      items: data.members.items.map(m => ({ key: m.club_id, clubId: m.club_id, title: clubName(m.club_id), detail: `${m.count} new` })) },
    { id: 'sponsors', label: 'New sponsors', icon: Tag, tone: 'site', count: data.sponsors.count,
      items: data.sponsors.items.map(s => ({ key: s.id, clubId: s.club_id, title: `${s.name}, ${TIER[s.tier] || s.tier}`, detail: clubName(s.club_id) })) },
    { id: 'news', label: 'News posts', icon: Mail, tone: 'support', count: data.news.count,
      items: data.news.items.map(n => ({ key: n.id, clubId: n.club_id, title: n.title, detail: `${clubName(n.club_id)}, ${dayDate(n.published_at)}` })) },
  ].filter(c => c.count > 0) : [];

  return (
    <aside className="mc-card mc-since" aria-labelledby="mc-since-h">
      <div className="mc-since-h">
        <div>
          <h2 id="mc-since-h">Since you last checked</h2>
          {data && <span className="mc-muted">{seenLabel(data.since)}</span>}
        </div>
        {cats.length > 0 && (
          <button type="button" className="mc-pill-btn ghost" disabled={saving} onClick={markSeen}>{saving ? 'Saving…' : 'Mark as seen'}</button>
        )}
      </div>

      {error && <p className="mc-since-empty">Could not load what&apos;s new: {error}</p>}
      {!data && !error && <p className="mc-since-empty">Loading…</p>}
      {data && cats.length === 0 && (
        <p className="mc-since-empty">Nothing new since then. New clubs, tournaments, fixtures, results, members, sponsors and news show here.</p>
      )}

      {cats.map(cat => {
        const Icon = cat.icon;
        const all = open.has(cat.id);
        const shown = all ? cat.items : cat.items.slice(0, SHOWN);
        const extra = cat.count - shown.length;
        return (
          <section key={cat.id} className="mc-cat" aria-label={cat.label}>
            <h3><span className={`mc-sq tone-${cat.tone}`}><Icon size={14} aria-hidden="true" /></span>{cat.label}<em className="mc-count num">{cat.count}</em></h3>
            <ul>
              {shown.map(it => {
                const c = club(it.clubId);
                return (
                  <li key={it.key}>
                    <button type="button" className="mc-cat-it" disabled={!c} onClick={() => c && onSelectClub(c)}>
                      {c ? <Crest logoUrl={c.logo_url} label={c.short_name} color={c.primary_color} /> : <span className="mc-crest" aria-hidden="true" />}
                      <span><b>{it.title}</b><small>{it.detail}</small></span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {!all && cat.items.length > SHOWN && (
              <button type="button" className="mc-cat-more" onClick={() => setOpen(prev => new Set(prev).add(cat.id))}>See all {cat.count}</button>
            )}
            {all && extra > 0 && <p className="mc-cat-rest">And {extra} more.</p>}
          </section>
        );
      })}
    </aside>
  );
}
