'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabase/client';
import {
  DONE_UNTIL, QUEUE_GROUP, QUEUE_WHEN, buildQueue, firstName, greeting, isDoneSnooze, queueItems, staleDoneKeys, timeAgo,
  type HealthSignal, type MissionTab, type QueueKind, type TodayExtras, type TodayWhen,
} from '@/lib/mission-control';
import type { HealthReport } from '@/lib/platform-health';
import { platformApi } from '@/components/admin/platform/api';
import type { PlatformAuditRow, PlatformClubItem, SupportRequest } from '@/lib/supabase/types';
import type { EmailDraft } from '@/components/admin/platform/EmailComposer';
import { Crest } from '@/components/admin/platform/McArt';
import SinceCard from '@/components/admin/platform/SinceCard';
import { Clock, CreditCard, Sparkles, UserPlus, Search, Inbox, AlertTriangle, Landmark, Mail, MapPin, ShieldAlert, Trophy, UserX, CalendarClock, ChevronDown, History } from 'lucide-react';

interface Props {
  clubs: PlatformClubItem[];
  loading: boolean;
  userName?: string | null;
  userEmail?: string | null;
  onSelectClub: (c: PlatformClubItem) => void;
  onEmail: (d: EmailDraft) => void;
  onOpenLog: () => void;
  onOpenPalette: () => void;
  onOpenSupport: (id: string) => void;
  onOpenTab: (tab: MissionTab) => void;
  /** Grounds, on its Suggestions view (MCF-4) */
  onOpenGroundSuggestions?: () => void;
  showToast: (msg: string) => void;
  /** Changes when you come back to Mission Control after a while, so Today reloads (MCX-8) */
  refreshKey?: number;
  /** How many things need you, for the Today badge (MCX-15) */
  onCount?: (n: number) => void;
}

const KIND: Record<QueueKind, { icon: React.ElementType; tone: string }> = {
  transfers: { icon: Landmark, tone: 'money' },
  payments: { icon: CreditCard, tone: 'money' },
  backlog: { icon: Clock, tone: 'wait' },
  enquiries: { icon: Mail, tone: 'support' },
  stalled: { icon: Sparkles, tone: 'setup' },
  welcome: { icon: UserPlus, tone: 'new' },
  dispute: { icon: ShieldAlert, tone: 'money' },
  unscored: { icon: Trophy, tone: 'wait' },
  invite: { icon: UserX, tone: 'wait' },
};

/** get_platform_today() (migration 20261163) */
interface TodayData extends TodayExtras {
  crashes?: { count: number; latest_at: string | null; latest_path: string | null };
  ground_drafts?: { count: number; newest_at: string | null };
  ground_suggestions?: { count: number; latest_id: string | null; latest_message: string | null; latest_ground: string | null };
  reminders?: { note_id: string; club_id: string; body: string; created_at: string; remind_on: string }[];
}

/** One job on Today */
interface Row {
  key: string; when: TodayWhen; tone: string; icon: React.ElementType; title: string;
  club?: PlatformClubItem; ago?: string; flag?: string;
  primary: React.ReactNode; detail: React.ReactNode; more?: React.ReactNode;
}

type Filter = 'all' | 'support' | 'money' | 'clubs' | 'site';
const dayOf = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : 'none');
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Today: everything across the platform that needs the founder, each with its fix. */
export default function TodayTab({ clubs, loading, userName, userEmail, onSelectClub, onEmail, onOpenLog, onOpenPalette, onOpenSupport, onOpenTab, onOpenGroundSuggestions, showToast, refreshKey = 0, onCount }: Props) {
  const [snoozes, setSnoozes] = useState<{ key: string; until: string }[]>([]);
  const [recent, setRecent] = useState<PlatformAuditRow[]>([]);
  const [support, setSupport] = useState<SupportRequest[]>([]);
  // Every open request is counted, even though only the oldest 10 are listed (MCX-2)
  const [supportTotal, setSupportTotal] = useState(0);
  // Requests waiting on the person for more than 5 days: their answer lands in the mailbox, not here (MCX-6)
  const [stale, setStale] = useState<{ count: number; oldest: SupportRequest | null }>({ count: 0, oldest: null });
  const [broken, setBroken] = useState<HealthSignal[]>([]);
  const [today, setToday] = useState<TodayData | null>(null);
  const [todayLoaded, setTodayLoaded] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [lastDone, setLastDone] = useState<{ key: string; title: string } | null>(null);
  const [openRows, setOpenRows] = useState<Set<string>>(new Set());
  const [laterOpen, setLaterOpen] = useState(false);

  const load = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) return;
    const [s, a, q, h, t, w] = await Promise.all([
      client.from('platform_snoozes').select('key, until').gt('until', new Date().toISOString()),
      client.rpc('get_platform_audit', { p_club_id: null, p_limit: 1 }),
      client.from('support_requests').select('*', { count: 'exact' }).eq('status', 'open').order('created_at').limit(10),
      platformApi<HealthReport>('health?quick=1'),
      client.rpc('get_platform_today'),
      client.from('support_requests').select('*', { count: 'exact' }).eq('status', 'waiting')
        .lt('updated_at', new Date(Date.now() - 5 * 86400000).toISOString()).order('updated_at').limit(1),
    ]);
    setSupportTotal(q.count ?? (q.data || []).length);
    setStale({ count: w.count ?? (w.data || []).length, oldest: ((w.data || []) as SupportRequest[])[0] || null });
    setSupport((q.data || []) as SupportRequest[]);
    setBroken((h.signals || []).filter(x => x.light === 'red'));
    setSnoozes((s.data || []) as { key: string; until: string }[]);
    setRecent((a.data || []) as PlatformAuditRow[]);
    // Before migration 20261163 there's no get_platform_today: the club items still show
    setToday(t.error ? null : (t.data as TodayData));
    setTodayLoaded(!t.error);
  }, []);

  useEffect(() => { load(); }, [load, refreshKey]);

  const snoozed = useMemo(() => new Set(snoozes.map(r => r.key)), [snoozes]);
  const extras: TodayExtras = useMemo(() => ({
    transfers: today?.transfers || [], enquiries: today?.enquiries || [],
    disputes: today?.disputes || [], unscored: today?.unscored || [], expired_invites: today?.expired_invites || [],
  }), [today]);
  const all = useMemo(() => buildQueue(clubs, snoozed, Date.now(), extras), [clubs, snoozed, extras]);
  const queue = all.filter(i => i.kind !== 'welcome');
  const welcomes = all.filter(i => i.kind === 'welcome');

  // Site-wide items, each keyed by when it started so Done only covers this one
  const crashes = today?.crashes && Number(today.crashes.count) > 0 ? today.crashes : null;
  const drafts = today?.ground_drafts && Number(today.ground_drafts.count) > 0 ? today.ground_drafts : null;
  const crashKey = crashes ? `crashes:${dayOf(crashes.latest_at)}` : '';
  const draftKey = drafts ? `grounds:${dayOf(drafts.newest_at)}` : '';
  const showCrashes = crashes && !snoozed.has(crashKey);
  const showDrafts = drafts && !snoozed.has(draftKey);
  // MCF-4: suggestions for grounds no club looks after, keyed by the newest so a new one shows again
  const suggestions = today?.ground_suggestions && Number(today.ground_suggestions.count) > 0 ? today.ground_suggestions : null;
  const suggestKey = suggestions ? `suggestions:${suggestions.latest_id}` : '';
  const showSuggestions = suggestions && !snoozed.has(suggestKey);
  // MCF-6: notes whose "remind me on" date has come
  const [remindersDone, setRemindersDone] = useState<Set<string>>(new Set());
  const reminders = (today?.reminders || []).filter(r => !remindersDone.has(r.note_id) && clubs.some(c => c.id === r.club_id));

  // A "done" whose problem has gone is cleared, so the problem shows again if it comes back (MC1).
  // Only once clubs and get_platform_today have both loaded, so nothing is cleared by mistake.
  useEffect(() => {
    if (loading || !todayLoaded || !clubs.length) return;
    const live = new Set(queueItems(clubs, Date.now(), extras).map(i => i.key));
    if (crashKey) live.add(crashKey);
    if (draftKey) live.add(draftKey);
    if (suggestKey) live.add(suggestKey);
    const stale = staleDoneKeys(snoozes.filter(r => isDoneSnooze(r.until)).map(r => r.key), live);
    if (!stale.length) return;
    const client = getSupabaseClient();
    client?.from('platform_snoozes').delete().in('key', stale).then(({ error }) => {
      if (!error) setSnoozes(prev => prev.filter(r => !stale.includes(r.key)));
    });
  }, [loading, todayLoaded, clubs, extras, snoozes, crashKey, draftKey, suggestKey]);

  // Done clears the reminder; "Next week" moves it on 7 days
  const moveReminder = async (noteId: string, remindOn: string | null) => {
    const client = getSupabaseClient();
    if (!client) return;
    setRemindersDone(prev => new Set(prev).add(noteId));
    const { error } = await client.from('platform_club_notes').update({ remind_on: remindOn }).eq('id', noteId);
    if (error) {
      setRemindersDone(prev => { const n = new Set(prev); n.delete(noteId); return n; });
      showToast(`Could not save: ${error.message}`);
    } else {
      showToast(remindOn ? 'Moved to next week' : 'Reminder cleared');
    }
  };

  const [resending, setResending] = useState<string | null>(null);
  const resendInvite = async (inviteId: string) => {
    setResending(inviteId);
    const res = await platformApi<{ ok?: boolean }>('club-invites', { action: 'resend', inviteId });
    setResending(null);
    if (res.error) return showToast(res.error);
    showToast('Invite sent again. It lasts another 7 days.');
    load();
  };

  const snooze = async (key: string, until: string, title: string) => {
    const client = getSupabaseClient();
    if (!client) return;
    const done = until === DONE_UNTIL;
    setSnoozes(prev => [...prev.filter(r => r.key !== key), { key, until }]);
    const { error } = await client.from('platform_snoozes').upsert({ key, until });
    if (error) {
      setSnoozes(prev => prev.filter(r => r.key !== key));
      showToast(`Could not save: ${error.message}`);
    } else if (done) {
      setLastDone({ key, title });
    } else {
      showToast('Snoozed for 7 days');
    }
  };

  const undo = async () => {
    if (!lastDone) return;
    const client = getSupabaseClient();
    const key = lastDone.key;
    setLastDone(null);
    setSnoozes(prev => prev.filter(r => r.key !== key));
    const { error } = await client!.from('platform_snoozes').delete().eq('key', key);
    if (error) showToast(`Could not undo: ${error.message}`);
  };

  const week = () => new Date(Date.now() + 7 * 86400000).toISOString();
  const name = firstName(userName, userEmail);
  const siteCount = broken.length + (showCrashes ? 1 : 0) + (showDrafts ? 1 : 0) + (showSuggestions ? 1 : 0);
  const counts: Record<Exclude<Filter, 'all'>, number> = {
    support: supportTotal + (stale.count ? 1 : 0),
    money: queue.filter(i => QUEUE_GROUP[i.kind] === 'money').length,
    clubs: queue.filter(i => QUEUE_GROUP[i.kind] === 'clubs').length + reminders.length,
    site: siteCount,
  };
  const urgent = counts.support + counts.money + counts.clubs + counts.site;
  const show = (f: Exclude<Filter, 'all'>) => filter === 'all' || filter === f;
  const shownQueue = queue.filter(i => filter === 'all' || QUEUE_GROUP[i.kind] === filter);
  const FILTERS: { id: Filter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: urgent },
    { id: 'support', label: 'Support', count: counts.support },
    { id: 'money', label: 'Money', count: counts.money },
    { id: 'clubs', label: 'Clubs', count: counts.clubs },
    { id: 'site', label: 'Site', count: counts.site },
  ];
  useEffect(() => { if (!loading) onCount?.(urgent); }, [urgent, loading, onCount]);
  const nothing = !loading && (filter === 'all' ? urgent === 0 : counts[filter as Exclude<Filter, 'all'>] === 0);

  const doneButtons = (key: string, title: string, withDone = true) => (
    <>
      <button type="button" className="mc-pill-btn ghost" onClick={() => snooze(key, week(), title)}>Snooze 7 days</button>
      {withDone && <button type="button" className="mc-pill-btn ghost" onClick={() => snooze(key, DONE_UNTIL, title)}>Done</button>}
    </>
  );

  // Every job as one row: what, how long, one button; the message and the other buttons open under it
  const rows: Row[] = [];
  if (show('support')) {
    support.forEach(r => rows.push({
      key: `support:${r.id}`, when: 'now', tone: 'support', icon: Inbox,
      title: `${clubs.find(c => c.id === r.club_id)?.name || r.from_email}: ${r.topic}`, ago: timeAgo(r.created_at),
      primary: <button type="button" className="mc-pill-btn" onClick={() => onOpenSupport(r.id)}>Reply</button>,
      detail: <>{r.from_name || r.from_email}: &ldquo;{r.message.length > 240 ? `${r.message.slice(0, 240)}…` : r.message}&rdquo;</>,
    }));
    if (supportTotal > support.length) rows.push({
      key: 'support:more', when: 'now', tone: 'support', icon: Inbox,
      title: `${plural(supportTotal - support.length, 'more open request')} in Support`,
      primary: <button type="button" className="mc-pill-btn" onClick={() => onOpenTab('support')}>Open Support</button>,
      detail: <>Today lists the oldest {support.length}. The rest are in the Support inbox.</>,
    });
    if (stale.oldest) rows.push({
      key: 'support:stale', when: 'week', tone: 'wait', icon: Clock,
      title: `${plural(stale.count, 'request')} waiting on them for more than 5 days`, ago: timeAgo(stale.oldest.updated_at),
      primary: <button type="button" className="mc-pill-btn" onClick={() => onOpenSupport(stale.oldest!.id)}>Open the oldest</button>,
      detail: <>Their answers go to the support mailbox, not here. Check it, then reopen or mark each one done. Oldest: &ldquo;{stale.oldest.topic}&rdquo;.</>,
    });
  }
  if (show('site')) {
    broken.forEach(sig => rows.push({
      key: `broken:${sig.key}`, when: 'now', tone: 'money', icon: AlertTriangle, title: sig.label, flag: 'Broken',
      primary: <button type="button" className="mc-pill-btn" onClick={() => onOpenTab('health')}>Open Health</button>,
      detail: sig.summary,
    }));
    if (showCrashes && crashes) rows.push({
      key: crashKey, when: 'now', tone: 'site', icon: AlertTriangle,
      title: `${plural(Number(crashes.count), 'page')} crashed for a visitor today`, ago: timeAgo(crashes.latest_at),
      primary: <button type="button" className="mc-pill-btn" onClick={() => onOpenTab('overview')}>See the crashes</button>,
      detail: crashes.latest_path ? `The most recent was on ${crashes.latest_path}.` : 'The page was not recorded.',
      more: doneButtons(crashKey, 'Page crashes'),
    });
  }
  shownQueue.forEach(item => {
    const k = KIND[item.kind];
    rows.push({
      key: item.key, when: QUEUE_WHEN[item.kind], tone: k.tone, icon: k.icon, club: item.club, title: item.title,
      primary: item.inviteId ? (
        <button type="button" className="mc-pill-btn" disabled={resending === item.inviteId} onClick={() => resendInvite(item.inviteId!)}>
          {resending === item.inviteId ? 'Sending…' : 'Send the invite again'}
        </button>
      ) : (
        <button type="button" className="mc-pill-btn" onClick={() => onEmail({ club: item.club, to: item.action.to, template: item.action.template })}>{item.action.label}</button>
      ),
      detail: item.detail,
      more: <>
        {item.kind === 'unscored' && <button type="button" className="mc-pill-btn ghost" onClick={() => onOpenTab('matchday')}>See the games</button>}
        <button type="button" className="mc-pill-btn ghost" onClick={() => onSelectClub(item.club)}>Open club</button>
        {doneButtons(item.key, item.title)}
      </>,
    });
  });
  if (show('clubs')) reminders.forEach(r => {
    const c = clubs.find(x => x.id === r.club_id)!;
    const first = r.body.split('\n')[0];
    const next = new Date(Date.now() + 7 * 86400000).toLocaleDateString('en-CA', { timeZone: 'Australia/Sydney' });
    rows.push({
      key: `note:${r.note_id}`, when: 'week', tone: 'setup', icon: CalendarClock, club: c, title: `Follow up with ${c.name}`,
      primary: <button type="button" className="mc-pill-btn" onClick={() => onEmail({ club: c, to: 'owner', template: 'blank' })}>Email the owner</button>,
      detail: <>Your note from {new Date(r.created_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}: &ldquo;{first.length > 200 ? `${first.slice(0, 200)}…` : first}&rdquo;</>,
      more: <>
        <button type="button" className="mc-pill-btn ghost" onClick={() => onSelectClub(c)}>Open the note</button>
        <button type="button" className="mc-pill-btn ghost" onClick={() => moveReminder(r.note_id, next)}>Next week</button>
        <button type="button" className="mc-pill-btn ghost" onClick={() => moveReminder(r.note_id, null)}>Done</button>
      </>,
    });
  });
  if (show('site') && showSuggestions && suggestions) rows.push({
    key: suggestKey, when: 'later', tone: 'site', icon: MapPin, title: `${plural(Number(suggestions.count), 'suggestion')} for grounds no club looks after`,
    primary: <button type="button" className="mc-pill-btn" onClick={() => (onOpenGroundSuggestions ? onOpenGroundSuggestions() : onOpenTab('grounds'))}>Review</button>,
    detail: <>Latest, for {suggestions.latest_ground}: &ldquo;{(suggestions.latest_message || '').slice(0, 200)}&rdquo;</>,
    more: doneButtons(suggestKey, 'Ground suggestions', false),
  });
  if (show('site') && showDrafts && drafts) rows.push({
    key: draftKey, when: 'later', tone: 'site', icon: MapPin, title: `${plural(Number(drafts.count), 'ground is a draft', 'grounds are drafts')} waiting to go live`,
    primary: <button type="button" className="mc-pill-btn" onClick={() => onOpenTab('grounds')}>Review</button>,
    detail: <>Visitors can&apos;t find them in the grounds directory until you publish them.</>,
    more: doneButtons(draftKey, 'Ground drafts', false),
  });
  if (filter === 'all') welcomes.forEach(item => rows.push({
    key: item.key, when: 'later', tone: 'new', icon: UserPlus, club: item.club, title: item.title,
    primary: <button type="button" className="mc-pill-btn" onClick={() => onEmail({ club: item.club, to: item.action.to, template: item.action.template })}>{item.action.label}</button>,
    detail: item.detail,
    more: <button type="button" className="mc-pill-btn ghost" onClick={() => snooze(item.key, DONE_UNTIL, item.title)}>Done</button>,
  }));

  const toggle = (key: string) => setOpenRows(prev => { const n = new Set(prev); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const renderRow = (r: Row) => {
    const Icon = r.icon;
    const isOpen = openRows.has(r.key);
    const id = `mc-row-${r.key.replace(/[^a-z0-9]/gi, '-')}`;
    return (
      <li key={r.key} className={`mc-row${isOpen ? ' is-open' : ''}`}>
        <div className="mc-row-h">
          <span className={`mc-sq tone-${r.tone}`}><Icon size={15} aria-hidden="true" /></span>
          {r.club && (
            <button type="button" className="mc-q-club mc-row-crest" onClick={() => onSelectClub(r.club!)} aria-label={`Open ${r.club.name}`}>
              <Crest logoUrl={r.club.logo_url} label={r.club.short_name} color={r.club.primary_color} />
            </button>
          )}
          <button type="button" className="mc-row-title" aria-expanded={isOpen} aria-controls={id} onClick={() => toggle(r.key)}>
            <b>{r.title}</b>
            {r.flag && <span className="mc-flag bad">{r.flag}</span>}
            {r.ago && <span className="when">{r.ago}</span>}
          </button>
          <span className="mc-row-go">{r.primary}</span>
          <button type="button" className="mc-icon-btn mc-row-x" aria-expanded={isOpen} aria-controls={id} aria-label={isOpen ? 'Show less' : 'Show more'} onClick={() => toggle(r.key)}>
            <ChevronDown size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="mc-row-more" id={id} hidden={!isOpen}>
          <p>{r.detail}</p>
          {r.more && <div className="acts">{r.more}</div>}
        </div>
      </li>
    );
  };
  const now = rows.filter(r => r.when === 'now');
  const thisWeek = rows.filter(r => r.when === 'week');
  const later = rows.filter(r => r.when === 'later');
  const laterSummary = [
    showDrafts && drafts && show('site') ? 'ground drafts' : '',
    showSuggestions && suggestions && show('site') ? 'ground suggestions' : '',
    filter === 'all' && welcomes.length ? plural(welcomes.length, 'welcome') + ' to send' : '',
  ].filter(Boolean).join(', ');
  const last = recent[0];

  return (
    <div className="mc-calm">
      <div className="mc-page-h">
        <div>
          <h1>{greeting(new Date().getHours())}{name ? `, ${name}` : ''}</h1>
          <p>{loading ? 'Loading clubs…' : urgent === 0 ? 'Nothing needs you right now.' : `${plural(urgent, 'thing')} today.${now.length ? ` ${now.length} ${now.length === 1 ? 'is' : 'are'} worth doing first.` : ''}`}</p>
        </div>
        <div className="right">
          <button type="button" className="mc-search-btn" onClick={onOpenPalette}>
            <Search size={14} aria-hidden="true" /> Find a club, person or page <kbd>Ctrl K</kbd>
          </button>
        </div>
      </div>

      {urgent > 0 && (
        <div className="mc-calm-filter">
          <span className="mc-seg" role="group" aria-label="Show only">
            {FILTERS.filter(f => f.id === 'all' || f.count > 0 || filter === f.id).map(f => (
              <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label} {f.count}</button>
            ))}
          </span>
        </div>
      )}

      {lastDone && (
        <div className="mc-undo mc-calm-undo" role="status">
          <span><b>Marked done.</b> If this happens again, it comes back here.</span>
          <button type="button" className="mc-pill-btn ghost" onClick={undo}>Undo</button>
        </div>
      )}

      {now.length > 0 && (
        <section className="mc-card mc-calm-card mc-calm-now" aria-labelledby="mc-now-h">
          <div className="mc-calm-h"><h2 id="mc-now-h">Do first</h2><span className="mc-muted">Replies, money and anything broken</span></div>
          <ul className="mc-rows">{now.map(renderRow)}</ul>
        </section>
      )}
      {nothing && (
        <section className="mc-card mc-calm-card mc-calm-now mc-calm-clear" aria-labelledby="mc-now-h">
          <h2 id="mc-now-h">All clear</h2>
          <p>New support requests, money problems and broken pages land here first.</p>
        </section>
      )}
      {loading && urgent === 0 && <section className="mc-card mc-calm-card mc-calm-now"><div className="mc-empty">Loading…</div></section>}

      <SinceCard clubs={clubs} onSelectClub={onSelectClub} showToast={showToast} refreshKey={refreshKey} />

      {thisWeek.length > 0 && (
        <section className="mc-card mc-calm-card mc-calm-week" aria-labelledby="mc-week-h">
          <div className="mc-calm-h"><h2 id="mc-week-h">This week</h2><span className="mc-muted">No rush, but don&rsquo;t forget</span></div>
          <ul className="mc-rows">{thisWeek.map(renderRow)}</ul>
        </section>
      )}

      {later.length > 0 && (
        <section className="mc-card mc-calm-card mc-calm-later" aria-labelledby="mc-later-h">
          <button type="button" className="mc-calm-later-h" aria-expanded={laterOpen} aria-controls="mc-later-list" onClick={() => setLaterOpen(o => !o)}>
            <h2 id="mc-later-h">When you have time</h2>
            <span className="mc-muted">{plural(later.length, 'thing')}{laterSummary ? `: ${laterSummary}` : ''}</span>
            <ChevronDown size={16} aria-hidden="true" />
          </button>
          <ul className="mc-rows" id="mc-later-list" hidden={!laterOpen}>{later.map(renderRow)}</ul>
        </section>
      )}

      {last && (
        <p className="mc-calm-foot">
          <History size={14} aria-hidden="true" />
          <span>Last change: <b>{last.summary}{last.club_name ? `, ${last.club_name}` : ''}</b>, {last.actor_email || 'system'}, {timeAgo(last.created_at)}.</span>
          <button type="button" className="mc-calm-link" onClick={onOpenLog}>Action log</button>
        </p>
      )}
    </div>
  );
}
