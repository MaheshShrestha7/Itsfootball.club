'use client';

import React from 'react';
import Link from 'next/link';
import { PlatformClubItem } from '@/lib/supabase/types';
import { formatMoney } from '@/lib/finance';
import { formatDate } from '@/lib/dates';
import ClubConsole from '@/components/admin/platform/ClubConsole';
import type { EmailDraft } from '@/components/admin/platform/EmailComposer';
import PopupPanel from '@/components/PopupPanel';
import { Crest } from '@/components/admin/platform/McArt';
import { getSupabaseClient } from '@/lib/supabase/client';
import { platformApi, useCanChange } from '@/components/admin/platform/api';
import { isPrivateClub, isTestClub, isUnclaimedClub } from '@/lib/public-tournaments';
import { CLUB_FEATURES, CLUBSCORE_FEATURE, SCORE_BY_CHAT_FEATURE, featuresOff, type ClubFeatureKey } from '@/lib/club-features';
import { notify } from '@/components/ConfirmDialog';
import { X, Mail, Users, ExternalLink, Shield, Link2, Check } from 'lucide-react';

interface ClubDetailDrawerProps {
  club: PlatformClubItem | null;
  onClose: () => void;
  onToggleStatus: (clubId: string, currentStatus: boolean) => Promise<void>;
  statusUpdating: boolean;
  onEmail: (d: EmailDraft) => void;
  showToast: (msg: string) => void;
  onChanged: () => void;
}

const POLICY: Record<string, string> = {
  require_payment: 'Must pay to join',
  allow_waiver: 'Pay to join, fee can be waived',
  auto_approve: 'Free, joins straight away',
  auto_approve_with_waiver: 'Joins straight away, fee can be waived',
};

/** The club panel: everything about one club in one column, in the order it gets used. */
export default function ClubDetailDrawer({
  club,
  onClose,
  onToggleStatus,
  statusUpdating,
  onEmail,
  showToast,
  onChanged,
}: ClubDetailDrawerProps) {
  const canChange = useCanChange();
  const [copiedLink, setCopiedLink] = React.useState(false);
  // The home page's "See a live club site" (F10-9): undefined while loading, 'missing' before migration 20261162
  const [demoId, setDemoId] = React.useState<string | null | 'missing' | undefined>(undefined);
  const [demoSaving, setDemoSaving] = React.useState(false);
  React.useEffect(() => {
    const client = getSupabaseClient();
    if (!client || !club) return;
    client.from('platform_home_demo').select('club_id').maybeSingle()
      .then(({ data, error }) => setDemoId(error ? 'missing' : (data?.club_id as string | null) ?? null));
  }, [club]);
  // The "Test club" switch (clubs.config.hidden) and the "Hide from public" switch (clubs.config.private)
  const [hiddenFor, setHiddenFor] = React.useState<{ id: string; hidden: boolean; private: boolean; unclaimed: boolean } | null>(null);
  const [hiddenSaving, setHiddenSaving] = React.useState(false);
  // The club's Features switches: clubs.config.features_off, the same list as its Admin -> Features page
  const [offFor, setOffFor] = React.useState<{ id: string; off: ClubFeatureKey[] } | null>(null);
  const [featureSaving, setFeatureSaving] = React.useState<ClubFeatureKey | 'clubscore' | 'chat' | null>(null);
  // ClubScore's own switch (clubscore_rules.is_active; no row = the default rules, which are on)
  const [scoreFor, setScoreFor] = React.useState<{ id: string; on: boolean } | null>(null);
  // Score by chat's own switch (club_chat_settings.scoring_enabled, off until turned on); left out until its migration runs
  const [chatFor, setChatFor] = React.useState<{ id: string; on: boolean } | null>(null);
  React.useEffect(() => {
    const client = getSupabaseClient();
    if (!client || !club) return;
    client.from('clubs').select('config').eq('id', club.id).maybeSingle()
      .then(({ data }) => {
        setHiddenFor({ id: club.id, hidden: isTestClub(data), private: isPrivateClub(data), unclaimed: isUnclaimedClub(data) });
        setOffFor({ id: club.id, off: featuresOff(data) });
      });
    client.from('clubscore_rules').select('is_active').eq('club_id', club.id).limit(1).maybeSingle()
      .then(({ data }) => setScoreFor({ id: club.id, on: data?.is_active !== false }));
    platformApi<{ clubs?: { club_id: string; scoring_enabled: boolean }[] }>('chat')
      .then(res => { if (!res.error) setChatFor({ id: club.id, on: !!res.clubs?.find(c => c.club_id === club.id)?.scoring_enabled }); });
  }, [club]);
  const hidden = club && hiddenFor?.id === club.id ? hiddenFor.hidden : undefined;
  const isPrivate = club && hiddenFor?.id === club.id ? hiddenFor.private : undefined;
  const unclaimed = club && hiddenFor?.id === club.id ? hiddenFor.unclaimed : undefined;
  const off = club && offFor?.id === club.id ? offFor.off : undefined;
  const scoreOn = club && scoreFor?.id === club.id ? scoreFor.on : undefined;
  const chatOn = club && chatFor?.id === club.id ? chatFor.on : undefined;

  if (!club) return null;

  const goToAccess = () => {
    const sec = document.getElementById('mc-cp-access-sec');
    if (sec) { sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); sec.querySelector<HTMLElement>('a, button:not([disabled]), input')?.focus({ preventScroll: true }); }
    else notify('Support access is not on yet', 'Run migration 20261177_mission_control_features.sql, then ask the club\'s Owner for access here.');
  };

  const isDemo = demoId === club.id;
  const setDemo = async (on: boolean) => {
    const client = getSupabaseClient();
    if (!client) return;
    setDemoSaving(true);
    const { error } = await client.rpc('platform_set_home_demo', { p_club_id: on ? club.id : null });
    setDemoSaving(false);
    if (error) return showToast(error.message.includes('Operators') ? 'Only Super admins and Operators can change this.' : 'Could not change the home page demo.');
    setDemoId(on ? club.id : null);
    showToast(on ? `${club.name} is now the home page demo. The home page shows it within 5 minutes.` : 'The home page demo is cleared.');
  };

  const toggleHidden = async () => {
    setHiddenSaving(true);
    const res = await platformApi<{ hidden?: boolean }>('clubs', { action: 'hidden', clubId: club.id, hidden: !hidden });
    setHiddenSaving(false);
    if (res.error) return showToast(res.error);
    setHiddenFor({ id: club.id, hidden: !!res.hidden, private: !!isPrivate, unclaimed: !!unclaimed });
    showToast(res.hidden
      ? `${club.name} is now a hidden test club. Lists and search drop it within a few minutes; direct links still work.`
      : `${club.name} is public again. It shows in club lists and search within a few minutes.`);
  };

  const togglePrivate = async () => {
    setHiddenSaving(true);
    const res = await platformApi<{ private?: boolean }>('clubs', { action: 'private', clubId: club.id, private: !isPrivate });
    setHiddenSaving(false);
    if (res.error) return showToast(res.error);
    setHiddenFor({ id: club.id, hidden: !!hidden, private: !!res.private, unclaimed: !!unclaimed });
    showToast(res.private
      ? `${club.name} is hidden from the public. Visitors see a private club page; members and admins still sign in as normal.`
      : `${club.name} is public again. It shows in club lists and search within a few minutes.`);
  };

  const toggleUnclaimed = async () => {
    setHiddenSaving(true);
    const res = await platformApi<{ unclaimed?: boolean }>('clubs', { action: 'unclaimed', clubId: club.id, unclaimed: !unclaimed });
    setHiddenSaving(false);
    if (res.error) return showToast(res.error);
    setHiddenFor({ id: club.id, hidden: !!hidden, private: !!isPrivate, unclaimed: !!res.unclaimed });
    showToast(res.unclaimed
      ? `${club.name} now shows as an unclaimed profile, with the claim or removal link on every page.`
      : `${club.name} no longer shows as unclaimed.`);
  };

  const toggleFeature = async (key: ClubFeatureKey, on: boolean) => {
    setFeatureSaving(key);
    const res = await platformApi<{ featuresOff?: ClubFeatureKey[] }>('clubs', { action: 'feature', clubId: club.id, feature: key, on });
    setFeatureSaving(null);
    if (res.error) return showToast(res.error);
    setOffFor({ id: club.id, off: res.featuresOff || [] });
    showToast(`${CLUB_FEATURES.find(f => f.key === key)?.label} is ${on ? 'on' : 'off'} for ${club.name}.`);
  };

  const toggleClubScore = async (on: boolean) => {
    setFeatureSaving('clubscore');
    const res = await platformApi<{ on?: boolean }>('clubs', { action: 'clubscore', clubId: club.id, on });
    setFeatureSaving(null);
    if (res.error) return showToast(res.error);
    setScoreFor({ id: club.id, on });
    showToast(`ClubScore is ${on ? 'on' : 'off'} for ${club.name}.`);
  };

  const toggleChat = async (on: boolean) => {
    setFeatureSaving('chat');
    const res = await platformApi<{ on?: boolean }>('clubs', { action: 'chat', clubId: club.id, on });
    setFeatureSaving(null);
    if (res.error) return showToast(res.error);
    setChatFor({ id: club.id, on });
    showToast(`Score by chat is ${on ? 'on' : 'off'} for ${club.name}.`);
  };

  const featureRow = (key: string, label: string, on: boolean, flip: () => void) => (
    <li key={key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <span>{label}{!on && <span className="mc-muted"> (off)</span>}</span>
      <button type="button" className="mc-switch" role="switch" aria-checked={on} aria-label={`${label} for ${club.name}`}
        disabled={featureSaving !== null} onClick={flip} />
    </li>
  );

  // The web address already names this club (?tab=…&club=<id>), so the link opens it again
  const copyLink = () => {
    navigator.clipboard?.writeText(window.location.href).catch(() => null);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const status = club.closed_at ? { label: 'Closing', tone: 'bad' } : club.is_active ? { label: 'Active', tone: 'ok' } : { label: 'Suspended', tone: 'bad' };

  return (
    <div className="mc-cp-scrim" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <PopupPanel onClose={onClose} label={`${club.name} details`} className="mc-cp">
        <header className="mc-cp-h">
          <div className="mc-cp-top">
            <Crest logoUrl={club.logo_url} label={club.short_name} color={club.primary_color} />
            <div className="who">
              <h2>{club.name} <span className={`mc-flag ${status.tone}`}>{status.label}</span>{isPrivate && <span className="mc-flag">Hidden from public</span>}{hidden && <span className="mc-flag">Test club</span>}{unclaimed && <span className="mc-flag warn">Unclaimed</span>}</h2>
              <small title={`itsfootball.club/${club.slug}`}>itsfootball.club/{club.slug}</small>
            </div>
            <button type="button" className="mc-icon-btn" onClick={copyLink} aria-label="Copy a link to this panel" title="Copy a link to this panel">
              {copiedLink ? <Check size={14} /> : <Link2 size={14} />}
            </button>
            <button type="button" className="mc-icon-btn" onClick={onClose} aria-label="Close">
              <X size={15} />
            </button>
          </div>
          <div className="mc-cp-acts">
            {/* A platform admin only gets into a club's admin once its Owner approves support access (MCX-3) */}
            <button type="button" className="mc-pill-btn" onClick={goToAccess}><Shield size={14} /> Club admin access</button>
            <Link href={`/${club.slug}`} target="_blank" className="mc-pill-btn ghost"><ExternalLink size={14} /> Open public site</Link>
            <button type="button" className="mc-pill-btn ghost" disabled={!canChange} onClick={() => onEmail({ club, to: 'owner', template: 'blank' })}><Mail size={14} /> Email owner</button>
            <button type="button" className="mc-pill-btn ghost" disabled={!canChange} onClick={() => onEmail({ club, to: 'admins', template: 'blank' })}><Users size={14} /> Email all admins</button>
          </div>
        </header>

        <fieldset className="mc-fs" disabled={!canChange}>
        <ClubConsole
          key={club.id}
          club={club}
          onEmail={onEmail}
          showToast={showToast}
          onChanged={onChanged}
          middle={
            <>
              <section className="mc-cp-sec" aria-labelledby="mc-cp-money">
                <h3 id="mc-cp-money">Money</h3>
                <dl className="mc-kv">
                  <dt>Joining</dt><dd>{POLICY[club.membership_payment_policy] || club.membership_payment_policy.replace(/_/g, ' ')}</dd>
                  <dt>Card payments</dt>
                  <dd>
                    {club.stripe_ready
                      ? <span className="mc-flag ok">Stripe connected</span>
                      : <span className={`mc-flag${club.membership_payment_policy === 'require_payment' ? ' bad' : ''}`}>Bank transfer only</span>}
                  </dd>
                  <dt>Paid through the site, all time</dt><dd className="num">{formatMoney(club.gmv_cents, 'AUD')}</dd>
                </dl>
              </section>
              <section className="mc-cp-sec" aria-labelledby="mc-cp-members">
                <h3 id="mc-cp-members">Members and games</h3>
                <dl className="mc-kv">
                  <dt>Members</dt><dd className="num">{club.member_count.toLocaleString('en-AU')}{club.pending_count > 0 ? `, ${club.pending_count} waiting` : ''}</dd>
                  <dt>Teams</dt><dd className="num">{club.team_count}</dd>
                  <dt>Fixtures</dt><dd className="num">{club.match_count}</dd>
                  <dt>Visitors, last 30 days</dt><dd className="num">{club.visits_30d.toLocaleString('en-AU')}</dd>
                  <dt>Joined itsfootball.club</dt><dd>{formatDate(club.created_at)}</dd>
                </dl>
              </section>
            </>
          }
          beforeClosing={<>
            {off !== undefined && (
              <section className="mc-cp-sec" aria-labelledby="mc-cp-features">
                <h3 id="mc-cp-features">Features</h3>
                <p className="mc-muted" style={{ marginBottom: 10 }}>
                  On by default. Off hides it from the club&apos;s site and admin menu; nothing is deleted. The club&apos;s admins see the same switches under Admin, Features.
                </p>
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
                  {CLUB_FEATURES.filter(f => !f.home).map(f => featureRow(f.key, f.label, !off.includes(f.key), () => toggleFeature(f.key, off.includes(f.key))))}
                  {scoreOn !== undefined && featureRow('clubscore', CLUBSCORE_FEATURE.label, scoreOn, () => toggleClubScore(!scoreOn))}
                  {chatOn !== undefined && featureRow('chat', SCORE_BY_CHAT_FEATURE.label, chatOn, () => toggleChat(!chatOn))}
                </ul>
                <h4 style={{ margin: '14px 0 8px', fontSize: 13 }}>Home page sections</h4>
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
                  {CLUB_FEATURES.filter(f => f.home).map(f => featureRow(f.key, f.label, !off.includes(f.key), () => toggleFeature(f.key, off.includes(f.key))))}
                </ul>
              </section>
            )}
            {unclaimed !== undefined && (
              <section className="mc-cp-sec" aria-labelledby="mc-cp-unclaimed">
                <h3 id="mc-cp-unclaimed">Unclaimed profile</h3>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 8 }}>
                  <span>Show as unclaimed</span>
                  <button type="button" className="mc-switch" role="switch" aria-checked={unclaimed} aria-label={`Show ${club.name} as unclaimed`}
                    disabled={hiddenSaving} onClick={toggleUnclaimed} />
                </div>
                <p className="mc-muted">
                  {unclaimed
                    ? 'On: visitors see "Unclaimed club profile, Basic info only" and the Claim or request removal link on every page. Join the club is hidden. It switches off by itself when someone accepts an Owner or Club Admin invite.'
                    : 'Off: the site shows as run by the club. Turn it on for a profile we set up that nobody from the club runs yet.'}
                </p>
              </section>
            )}
            {isPrivate !== undefined && (
              <section className="mc-cp-sec" aria-labelledby="mc-cp-private">
                <h3 id="mc-cp-private">Public view</h3>
                <p className="mc-muted" style={{ marginBottom: 10 }}>
                  {isPrivate
                    ? 'Hidden from the public. Visitors and search engines see a "private club" page instead of the site. Members, guardians and club admins sign in and use it as normal.'
                    : 'Anyone can see this club\'s site. Hide it to show the site only to signed-in members and club admins. Payment, ticket, sponsor and scorer links keep working.'}
                </p>
                <button type="button" className="mc-pill-btn ghost" disabled={hiddenSaving} onClick={togglePrivate}>
                  {hiddenSaving ? 'Saving…' : isPrivate ? 'Show to the public' : 'Hide from public view'}
                </button>
              </section>
            )}
            {hidden !== undefined && !isPrivate && (
              <section className="mc-cp-sec" aria-labelledby="mc-cp-test">
                <h3 id="mc-cp-test">Test club</h3>
                <p className="mc-muted" style={{ marginBottom: 10 }}>
                  {hidden
                    ? 'Hidden. Its pages open by direct link, but it is left out of the home page, the club list and menu, the sitemap, Google and the grounds pages.'
                    : 'Make this a hidden test club to try new features on it. Its pages still open by direct link, but nobody finds it on the site or in Google.'}
                </p>
                <button type="button" className="mc-pill-btn ghost" disabled={hiddenSaving} onClick={toggleHidden}>
                  {hiddenSaving ? 'Saving…' : hidden ? 'Make it public' : 'Hide as a test club'}
                </button>
              </section>
            )}
            {demoId !== undefined && (
            <section className="mc-cp-sec" aria-labelledby="mc-cp-demo">
              <h3 id="mc-cp-demo">Home page demo</h3>
              {demoId === 'missing' ? (
                <p className="mc-muted">Run the 20261162_home_demo_club.sql migration to choose which club the home page shows.</p>
              ) : (
                <>
                  <p className="mc-muted" style={{ marginBottom: 10 }}>
                    {isDemo
                      ? 'The home page links to this club as "See a live club site".'
                      : demoId
                        ? 'Another club is the home page demo. Using this one replaces it.'
                        : 'No club is chosen yet, so the home page links to the first club in the list.'}
                  </p>
                  <button type="button" className="mc-pill-btn ghost" disabled={demoSaving || !club.is_active} onClick={() => setDemo(!isDemo)}>
                    {demoSaving ? 'Saving…' : isDemo ? 'Stop using as the demo' : 'Use as the home page demo'}
                  </button>
                </>
              )}
            </section>
            )}
          </>}
          statusControl={
            <div className="mc-cp-status">
              <p className="mc-muted">
                {club.is_active
                  ? 'Suspend the club while it\'s being fixed. Its pages show a short notice and member check-ins stop until you turn it back on.'
                  : 'This club is suspended. Turn it back on to open its pages and tournaments again.'}
              </p>
              <button
                type="button"
                disabled={statusUpdating}
                onClick={() => onToggleStatus(club.id, club.is_active)}
                className={`mc-pill-btn ${club.is_active ? 'danger' : 'ok'}`}
              >
                {statusUpdating ? 'Saving…' : club.is_active ? 'Suspend club' : 'Turn club back on'}
              </button>
            </div>
          }
        />
        </fieldset>
      </PopupPanel>
    </div>
  );
}
