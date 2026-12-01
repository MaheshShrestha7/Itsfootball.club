'use client';

import React, { use, useEffect, useMemo, useState } from 'react';
import { Cake, CalendarDays, CheckCircle2, Clock, Link2, Megaphone, Radio, Settings2, Share2, Shield, Star, Trophy, UserPlus, Users } from 'lucide-react';
import { useClub } from '@/lib/club-context';
import { useAuth } from '@/lib/auth-context';
import { useUrlTab } from '@/lib/use-url-tab';
import { useMatchShare } from '@/lib/use-match-share';
import { useSocialMarks, useSocialReady, useSocialSettings } from '@/lib/use-social-posts';
import {
  cancelScheduledSocial,
  fetchScheduledSocial,
  publishSocial,
  publishSummary,
  updateScheduledCaption,
  useSocialAccount,
  type ScheduledSocialItem,
} from '@/lib/social-publish';
import {
  AUTO_TRIGGERS,
  BIRTHDAY_HOURS,
  DEFAULT_BIRTHDAY_HOUR,
  SOCIAL_TRIGGERS,
  TIMING_LABEL,
  buildBirthdayPostData,
  buildWelcomePostData,
  formatHourLabel,
  isAutoEligible,
  socialCaption,
  socialQueue,
  splitQueue,
  type BirthdayMember,
  type SocialPost,
  type SocialTiming,
  type SocialTrigger,
} from '@/lib/social-posts';
import { clubTimeZone, DATE_LOCALE } from '@/lib/dates';
import { juniorMemberIds, publicScoreHidden } from '@/lib/teams';
import MatchShareButton from '@/components/MatchShareButton';
import EventShareButton from '@/components/admin/EventShareButton';
import BirthdayShareButton from '@/components/admin/BirthdayShareButton';
import WelcomeShareButton from '@/components/admin/WelcomeShareButton';
import ReviewSaveNote from '@/components/admin/ReviewSaveNote';
import SocialAccounts from '@/components/admin/SocialAccounts';
import type { CardKind } from '@/lib/share-card';

const ICON: Record<SocialTrigger, typeof Clock> = {
  fixture: CalendarDays, team: Users, kickoff: Radio, halftime: Clock, fulltime: Trophy, motm: Star, event: Megaphone, birthday: Cake, welcome: UserPlus,
};
const KIND: Partial<Record<SocialTrigger, CardKind>> = { team: 'lineup-list', motm: 'motm' };
const KICK_OFF: [string, string] = ['KICK', 'OFF'];

/** "Fri 6:00 pm", or "Today 6:00 pm" */
function shortWhen(ms: number, tz: string) {
  const d = new Date(ms);
  const day = d.toLocaleDateString(DATE_LOCALE, { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  const today = new Date().toLocaleDateString(DATE_LOCALE, { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  const time = d.toLocaleTimeString(DATE_LOCALE, { timeZone: tz, hour: 'numeric', minute: '2-digit' });
  return `${day === today ? 'Today' : day}, ${time}`;
}

export default function AdminSocialPage({ params }: { params: Promise<{ clubSlug: string }> }) {
  const { clubSlug } = use(params);
  const { clubs, selectClubBySlug, matches, events, members, clubTeams, clubTeamMembers } = useClub();
  const { user, can } = useAuth();
  const club = selectClubBySlug(clubSlug) || clubs[0];
  const canEdit = can(club.id, 'content', 'edit');
  const [tab, setTab] = useUrlTab(['posts', 'rules', 'accounts'] as const);
  const db = useSocialReady();
  const name = user?.full_name || '';
  const { settings, change, saveState, retry, ready: settingsReady, failed } = useSocialSettings(club.id, db, name);
  const { marks, error: marksError, mark } = useSocialMarks(club.id, db, name);
  const shareProps = useMatchShare(club);
  const tz = clubTimeZone(club);
  const { account, reload } = useSocialAccount(club.id);
  const connected = !!account?.connected && !!account.page;
  const postTo = account?.page?.instagram ? 'Facebook and Instagram' : 'Facebook';

  // Re-worked out each minute, so a post becomes ready without a reload
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t); }, []);

  // Active club members with team name, role fields, and junior privacy flag resolved
  const birthdayMembers: BirthdayMember[] = useMemo(() => {
    const clubMems = members.filter(m => m.club_id === club.id);
    const teams = clubTeams.filter(t => t.club_id === club.id);
    const teamById = new Map(teams.map(t => [t.id, t]));
    const juniorIds = juniorMemberIds(clubMems, teams, clubTeamMembers);
    const teamNameFor = new Map<string, string>();
    for (const row of clubTeamMembers) {
      if (row.is_active === false || teamNameFor.has(row.member_id)) continue;
      const t = teamById.get(row.team_id);
      if (t) teamNameFor.set(row.member_id, t.name);
    }
    return clubMems.map(m => ({
      id: m.id,
      full_name: m.full_name,
      date_of_birth: m.date_of_birth,
      role: m.role,
      roles: m.roles,
      is_executive: m.is_executive,
      executive_title: m.executive_title,
      membership_tier: m.membership_tier,
      jersey_number: m.jersey_number,
      player_position: m.player_position,
      photo_url: m.photo_url,
      photo_consent: m.photo_consent,
      status: m.status,
      membership_status: m.membership_status,
      reviewed_at: m.reviewed_at,
      created_at: m.created_at,
      is_junior: juniorIds.has(m.id),
      team_name: teamNameFor.get(m.id) || null,
    }));
  }, [members, club.id, clubTeams, clubTeamMembers]);

  const currentSeasonLabel = useMemo(() => {
    const current = club.seasons?.find(s => s.is_current);
    return current?.name || String(new Date(now).getFullYear());
  }, [club.seasons, now]);

  // On-demand member card picker so admins can generate a Welcome or Birthday card for any active member anytime
  const activeMembers = useMemo(
    () => birthdayMembers
      .filter(m => m.status !== 'alumni' && (!m.membership_status || m.membership_status === 'approved'))
      .sort((a, b) => a.full_name.localeCompare(b.full_name)),
    [birthdayMembers],
  );
  const [pickedMemberId, setPickedMemberId] = useState('');
  const pickedMember = useMemo(
    () => activeMembers.find(m => m.id === pickedMemberId) || activeMembers[0] || null,
    [activeMembers, pickedMemberId],
  );
  const pickedBirthday = useMemo(
    () => (pickedMember ? buildBirthdayPostData(pickedMember, new Date(now).getFullYear()) : null),
    [pickedMember, now],
  );
  const pickedWelcome = useMemo(
    () => (pickedMember ? buildWelcomePostData(pickedMember, currentSeasonLabel) : null),
    [pickedMember, currentSeasonLabel],
  );
  const [pickedCaption, setPickedCaption] = useState<string | null>(null);
  const [pickedWelcomeCaption, setPickedWelcomeCaption] = useState<string | null>(null);
  const defaultPickedCaption = useMemo(
    () => (pickedBirthday ? socialCaption('birthday', { club, settings, timeZone: tz }, { birthday: pickedBirthday }) : ''),
    [pickedBirthday, club, settings, tz],
  );
  const defaultPickedWelcomeCaption = useMemo(
    () => (pickedWelcome ? socialCaption('welcome', { club, settings, timeZone: tz }, { welcome: pickedWelcome }) : ''),
    [pickedWelcome, club, settings, tz],
  );

  const posts = useMemo(() => socialQueue({
    matches: matches.filter(m => m.club_id === club.id),
    events: events.filter(e => e.club_id === club.id),
    members: birthdayMembers,
    seasonLabel: currentSeasonLabel,
    settings, club, timeZone: tz, now,
    hideScore: m => publicScoreHidden(m, clubTeams),
    motm: m => shareProps(m).motm?.name,
    hasLineup: m => !!((m.is_club_home ?? true) ? m.home_lineup_coords : m.away_lineup_coords)?.length,
  }), [matches, events, birthdayMembers, currentSeasonLabel, club, settings, tz, now, clubTeams, shareProps]);
  const { todo, later, done } = splitQueue(posts, marks || {});

  // Scheduled auto-posts queued for the hourly cron (so Coming up shows "Auto-posts ...")
  const [scheduledMap, setScheduledMap] = useState<Record<string, ScheduledSocialItem>>({});
  useEffect(() => {
    if (!connected || !club.id) return;
    let live = true;
    void fetchScheduledSocial(club.id).then(res => {
      if (live) setScheduledMap(Object.fromEntries((res.items || []).map(item => [item.post_key, item])));
    });
    return () => { live = false; };
  }, [connected, club.id, settings]);
  const scheduled = connected ? scheduledMap : {};

  // Captions as edited here, before the post is marked (then the mark keeps them)
  const [edits, setEdits] = useState<Record<string, string>>({});
  const captionOf = (p: SocialPost) => edits[p.key] ?? marks?.[p.key]?.caption ?? p.caption;
  const [saveError, setSaveError] = useState(false);
  const setMark = async (p: SocialPost, status: 'shared' | 'skipped' | null) => {
    setSaveError(!(await mark(p.key, status, status ? captionOf(p) : undefined)));
    if (connected && (status === 'skipped' || status === 'shared')) {
      void cancelScheduledSocial(club.id, p.key);
      setScheduledMap(prev => {
        if (!prev[p.key]) return prev;
        const next = { ...prev };
        delete next[p.key];
        return next;
      });
    }
  };

  // Straight to the club's Page and Instagram; the server marks it, this screen catches up
  const postNow = async (key: string, caption: string, image: Blob) => {
    const r = await publishSocial({ clubId: club.id, key, caption, by: name, image });
    return { note: publishSummary(r), ok: r.status === 'shared', result: r };
  };

  const shareButton = (p: SocialPost) => {
    const trigger = (open: () => void) => (
      <button type="button" className="btn btn-primary btn-sm" onClick={open}><Share2 size={14} aria-hidden="true" /> Share</button>
    );
    const onCaption = (c: string) => {
      setEdits(e => ({ ...e, [p.key]: c }));
      if (connected && (scheduled[p.key] || (!p.ready && isAutoEligible(p, settings.rules[p.trigger])))) {
        void updateScheduledCaption(club.id, p.key, c);
      }
    };
    const common = {
      caption: captionOf(p), onCaption, onShared: () => void setMark(p, 'shared'), trigger,
      post: connected ? { to: postTo, page: account?.page, onPost: (image: Blob) => postNow(p.key, captionOf(p), image), onDone: () => void setMark(p, 'shared') } : undefined,
    };
    if (p.welcome) return <WelcomeShareButton member={p.welcome} club={club} {...common} />;
    if (p.birthday) return <BirthdayShareButton player={p.birthday} club={club} {...common} />;
    if (p.event) return <EventShareButton event={p.event} club={club} {...common} />;
    if (!p.match) return null;
    return <MatchShareButton {...shareProps(p.match)} {...common} initialKind={KIND[p.trigger]} headline={p.trigger === 'kickoff' && p.match.home_score + p.match.away_score === 0 ? KICK_OFF : undefined} />;
  };

  const row = (p: SocialPost, state: 'todo' | 'later' | 'done') => {
    const Icon = ICON[p.trigger];
    const m = marks?.[p.key];
    const willAuto = state === 'later' && connected && isAutoEligible(p, settings.rules[p.trigger]);
    return (
      <li key={p.key} className="glass-panel social-post">
        <span className="social-post-icon" aria-hidden="true"><Icon size={18} /></span>
        <div className="social-post-body">
          <h3>{p.title}</h3>
          <p className="social-post-when">
            {state === 'later'
              ? (willAuto ? `Auto-posts ${shortWhen(p.readyAt, tz)}` : `Ready ${shortWhen(p.readyAt, tz)}`)
              : state === 'done' && m ? `${m.status === 'shared' ? 'Shared' : 'Skipped'}${m.by_name ? ` by ${m.by_name}` : ''}, ${shortWhen(Date.parse(m.at), tz)}`
              : m?.status === 'posting' ? 'Posting now…'
              : m?.status === 'failed' ? 'It didn’t post last time. Try again, or share it from your phone.'
              : p.trigger === 'kickoff' || p.trigger === 'halftime' ? 'Happening now' : 'Ready to share'}
          </p>
          {state !== 'done' && <p className="social-post-caption">{captionOf(p)}</p>}
        </div>
        {canEdit && (
          <div className="social-post-actions">
            {state === 'done' ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void setMark(p, null)}>Undo</button>
            ) : (
              <>
                {shareButton(p)}
                {state === 'todo' && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => void setMark(p, 'shared')}>
                    <CheckCircle2 size={14} aria-hidden="true" /> Mark as posted
                  </button>
                )}
                {(state === 'todo' || willAuto) && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => void setMark(p, 'skipped')}>Skip</button>
                )}
              </>
            )}
          </div>
        )}
      </li>
    );
  };

  const setRule = (key: SocialTrigger, next: { on?: boolean; when?: SocialTiming; auto?: boolean; hour?: number }) => {
    const cur = settings.rules[key];
    const autoPatch = next.auto === undefined ? {}
      : next.auto ? { auto: true, autoSince: cur.auto && cur.autoSince ? cur.autoSince : new Date().toISOString() }
      : { auto: undefined, autoSince: undefined };
    change({ ...settings, rules: { ...settings.rules, [key]: { ...cur, ...next, ...autoPatch } } });
  };

  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>Social media</h1>
          <p>Posts for your club&apos;s Facebook, Instagram, TikTok and WhatsApp, made from your fixtures, results, events, new members and player birthdays. Share each one from your phone with the graphic and caption ready, or connect your Facebook Page under Accounts to post straight there.</p>
        </div>
        {canEdit && (pickedBirthday || pickedWelcome) && (
          <div className="bday-quick-bar">
            <select
              aria-label="Pick a club member for a welcome or birthday card"
              className="form-input"
              value={pickedMember?.id || ''}
              onChange={e => { setPickedMemberId(e.target.value); setPickedCaption(null); setPickedWelcomeCaption(null); }}
            >
              {activeMembers.map(m => (
                <option key={m.id} value={m.id}>
                  {m.full_name}{m.jersey_number != null ? ` (#${m.jersey_number})` : ''}
                </option>
              ))}
            </select>
            {pickedWelcome && (
              <WelcomeShareButton
                key={`welcome:${pickedWelcome.memberId}`}
                member={pickedWelcome}
                club={club}
                caption={pickedWelcomeCaption ?? defaultPickedWelcomeCaption}
                onCaption={setPickedWelcomeCaption}
                post={connected ? {
                  to: postTo,
                  page: account?.page,
                  onPost: image => postNow(`welcome:${pickedWelcome.memberId}`, pickedWelcomeCaption ?? defaultPickedWelcomeCaption, image),
                  onDone: () => void mark(`welcome:${pickedWelcome.memberId}`, 'shared', pickedWelcomeCaption ?? defaultPickedWelcomeCaption),
                } : undefined}
                trigger={open => (
                  <button type="button" className="btn btn-primary btn-sm" onClick={open}>
                    <UserPlus size={14} aria-hidden="true" /> Make welcome card
                  </button>
                )}
              />
            )}
            {pickedBirthday && (
              <BirthdayShareButton
                key={`bday:${pickedBirthday.memberId}`}
                player={pickedBirthday}
                club={club}
                caption={pickedCaption ?? defaultPickedCaption}
                onCaption={setPickedCaption}
                post={connected ? {
                  to: postTo,
                  page: account?.page,
                  onPost: image => postNow(`birthday:${pickedBirthday.memberId}:${pickedBirthday.year}`, pickedCaption ?? defaultPickedCaption, image),
                  onDone: () => void mark(`birthday:${pickedBirthday.memberId}:${pickedBirthday.year}`, 'shared', pickedCaption ?? defaultPickedCaption),
                } : undefined}
                trigger={open => (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={open}>
                    <Cake size={14} aria-hidden="true" /> Make birthday card
                  </button>
                )}
              />
            )}
          </div>
        )}
      </div>

      <div className="admin-tabs" role="tablist" aria-label="Social media">
        <button type="button" role="tab" aria-selected={tab === 'posts'} data-view-ok onClick={() => setTab('posts')} className="admin-tab">
          <Megaphone size={14} aria-hidden="true" /> Posts {todo.length > 0 && <span className="num">{todo.length} ready</span>}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'rules'} data-view-ok onClick={() => setTab('rules')} className="admin-tab">
          <Settings2 size={14} aria-hidden="true" /> When to post
        </button>
        <button type="button" role="tab" aria-selected={tab === 'accounts'} data-view-ok onClick={() => setTab('accounts')} className="admin-tab">
          <Link2 size={14} aria-hidden="true" /> Accounts {connected && <span className="num">Connected</span>}
        </button>
      </div>

      {db === false && (
        <p className="admin-notice" role="status">Saved in this browser only for now. Once the database update runs, every admin sees the same list.</p>
      )}
      {(saveError || marksError) && <p className="admin-notice is-danger" role="alert">That didn&apos;t save. Check your connection and try again.</p>}

      {tab === 'accounts' ? (
        <SocialAccounts clubId={club.id} account={account} reload={reload} canConnect={can(club.id, 'content', 'full')} name={name} />
      ) : tab === 'posts' ? (
        marks === null ? <p className="text-note" role="status">Loading posts…</p> : (
          <>
            <section aria-labelledby="social-todo">
              <h2 id="social-todo" className="social-h2">Ready to share <span className="num">{todo.length}</span></h2>
              {todo.length ? <ul className="social-list">{todo.map(p => row(p, 'todo'))}</ul>
                : <p className="admin-empty glass-panel">Nothing to share right now. New posts show up here when a game is near, a team is picked, a game kicks off or finishes, or you add an event.</p>}
            </section>
            {later.length > 0 && (
              <section aria-labelledby="social-later">
                <h2 id="social-later" className="social-h2">Coming up <span className="num">{later.length}</span></h2>
                <ul className="social-list">{later.slice(0, 10).map(p => row(p, 'later'))}</ul>
              </section>
            )}
            {done.length > 0 && (
              <section aria-labelledby="social-done">
                <h2 id="social-done" className="social-h2">Done <span className="num">{done.length}</span></h2>
                <ul className="social-list">{done.map(p => row(p, 'done'))}</ul>
              </section>
            )}
            <p className="social-foot"><Shield size={14} aria-hidden="true" /> Junior games follow your junior rules: short names, no photos without consent, no scores where a team hides them.</p>
          </>
        )
      ) : (
        <section className="glass-panel social-rules" aria-label="When to post">
          {!settingsReady ? <p className="text-note" role="status">{failed ? 'Couldn’t load your settings. Reload to try again.' : 'Loading…'}</p> : (
            <>
              <ul>
                {SOCIAL_TRIGGERS.map(t => {
                  const rule = settings.rules[t.key];
                  return (
                    <li key={t.key} className={rule.on ? undefined : 'is-off'}>
                      <div>
                        <h3 id={`rule-${t.key}`}>{t.label}</h3>
                        <p>{t.what}</p>
                      </div>
                      {(t.timings || t.hasHour || (connected && (AUTO_TRIGGERS as readonly string[]).includes(t.key))) && (
                        <div className="social-rule-controls">
                          {t.timings && (
                            <select className="form-input" aria-label={`When the ${t.label} post is ready`} value={rule.when} disabled={!rule.on || !canEdit}
                              onChange={e => setRule(t.key, { when: e.target.value as SocialTiming })}>
                              {t.timings.map(v => <option key={v} value={v}>{TIMING_LABEL[v]}</option>)}
                            </select>
                          )}
                          {t.hasHour && (
                            <select className="form-input" aria-label={`Time of day for ${t.label}`} value={rule.hour ?? DEFAULT_BIRTHDAY_HOUR} disabled={!rule.on || !canEdit}
                              onChange={e => setRule(t.key, { hour: Number(e.target.value) })}>
                              {BIRTHDAY_HOURS.map(h => <option key={h} value={h}>{formatHourLabel(h)}</option>)}
                            </select>
                          )}
                          {connected && (AUTO_TRIGGERS as readonly string[]).includes(t.key) && (
                            <select className="form-input" aria-label={`How the ${t.label} post goes out`} value={rule.auto ? 'auto' : 'check'} disabled={!rule.on || !canEdit}
                              onChange={e => setRule(t.key, { auto: e.target.value === 'auto' })}>
                              <option value="check">Check first</option>
                              <option value="auto">Post to {postTo} by itself</option>
                            </select>
                          )}
                        </div>
                      )}
                      <input type="checkbox" role="switch" className="mc-switch" aria-labelledby={`rule-${t.key}`} checked={rule.on} disabled={!canEdit}
                        onChange={e => setRule(t.key, { on: e.target.checked })} />
                    </li>
                  );
                })}
              </ul>
              {connected && (
                <p className="social-rules-note">
                  Switching a post to go out by itself applies to new and upcoming posts from now on — anything already in Ready to share stays for you to check first.
                </p>
              )}
              <div className="social-tags">
                <label htmlFor="social-hashtags">Added to every caption</label>
                <input id="social-hashtags" className="form-input" maxLength={300} placeholder="#YourClub #YourLeague" value={settings.hashtags} disabled={!canEdit}
                  onChange={e => change({ ...settings, hashtags: e.target.value })} />
                <p>There&apos;s no post for each goal on purpose: one post per goal floods your followers.</p>
              </div>
              <ReviewSaveNote state={saveState} retry={retry} idle="Saves as you change it" />
            </>
          )}
        </section>
      )}
    </div>
  );
}
