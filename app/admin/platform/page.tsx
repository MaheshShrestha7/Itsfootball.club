'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { getSupabaseClient } from '@/lib/supabase/client';
import ThemeToggle from '@/components/ThemeToggle';
import { RailLogo } from '@/components/admin/platform/McArt';
import { readMissionUrl, missionUrl, firstName, initials, type MissionTab } from '@/lib/mission-control';
import './mission-control.css';
import {
  PlatformMetrics,
  PlatformClubItem,
  PlatformAdmin,
} from '@/lib/supabase/types';

import OverviewTab from '@/components/admin/platform/OverviewTab';
import ClubsTab from '@/components/admin/platform/ClubsTab';
import UsersTab from '@/components/admin/platform/UsersTab';
import HealthTab from '@/components/admin/platform/HealthTab';
import BroadcastsTab from '@/components/admin/platform/BroadcastsTab';
import GroundsTab from '@/components/admin/platform/GroundsTab';
import MatchdayTab from '@/components/admin/platform/MatchdayTab';
import HomePageTab from '@/components/admin/platform/HomePageTab';
import ClubDetailDrawer from '@/components/admin/platform/ClubDetailDrawer';
import PlatformAdminsModal from '@/components/admin/platform/PlatformAdminsModal';
import TodayTab from '@/components/admin/platform/TodayTab';
import LogTab from '@/components/admin/platform/LogTab';
import EmailLogTab from '@/components/admin/platform/EmailLogTab';
import ChatAiTab from '@/components/admin/platform/ChatAiTab';
import SupportTab from '@/components/admin/platform/SupportTab';
import ManageTab from '@/components/admin/platform/ManageTab';
import CommandPalette from '@/components/admin/platform/CommandPalette';
import EmailComposer, { type EmailDraft } from '@/components/admin/platform/EmailComposer';
import { PlatformRole, platformApi } from '@/components/admin/platform/api';

import {
  ListChecks,
  Inbox,
  Building,
  Users,
  Globe,
  BarChart3,
  Server,
  RefreshCw,
  ShieldCheck,
  Lock,
  LogOut,
  MoreHorizontal,
  Wrench,
} from 'lucide-react';
import { confirmAction, notify } from '@/components/ConfirmDialog';
import NewClubForm from '@/components/admin/platform/NewClubForm';
import TwoStepSignIn from '@/components/TwoStepSignIn';

const PERIOD_OPTIONS = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
];

type TabType = MissionTab;
const ROLE_LABEL: Record<string, string> = { super_admin: 'Super admin', operator: 'Operator', analyst: 'Analyst' };

export default function PlatformOwnerDashboard() {
  const { user, isAuthenticated, isLoading: authLoading, isPlatformAdmin } = useAuth();

  const [activeTab, setActiveTabState] = useState<TabType>('today');
  const [moreOpen, setMoreOpen] = useState(false);
  // The club panel
  const [selectedClub, setSelectedClub] = useState<PlatformClubItem | null>(null);
  // The club to open once the list has loaded (from the web address)
  const [pendingClubId, setPendingClubId] = useState<string | null>(null);
  const [emailDraft, setEmailDraft] = useState<EmailDraft | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [peopleQuery, setPeopleQuery] = useState('');
  const [supportOpen, setSupportOpen] = useState(0);
  const [supportId, setSupportId] = useState<string | null>(null);
  const [newClubOpen, setNewClubOpen] = useState(false);
  // Today's "Review the suggestions" opens Grounds on its Suggestions view (MCF-4)
  const [groundsView, setGroundsView] = useState<'all' | 'suggestions'>('all');

  // The page, open club and support request live in the web address, so refresh, back and shared links work
  const setActiveTab = useCallback((tab: TabType) => {
    setActiveTabState(tab);
    setMoreOpen(false);
    setNewClubOpen(false);
    if (tab !== 'support') setSupportId(null);
    const next = missionUrl(window.location.search, { tab, request: tab === 'support' ? undefined : null });
    if (next !== window.location.search) window.history.pushState(null, '', `${window.location.pathname}${next}`);
  }, []);
  useEffect(() => {
    const apply = () => {
      const u = readMissionUrl(window.location.search);
      setActiveTabState(u.tab);
      setSupportId(u.request);
      setPendingClubId(u.club);
      if (!u.club) setSelectedClub(null);
    };
    apply();
    window.addEventListener('popstate', apply);
    return () => window.removeEventListener('popstate', apply);
  }, []);
  const searchPeople = useCallback((q: string) => { setPeopleQuery(q); setActiveTab('users'); }, [setActiveTab]);

  // Ctrl+K / Cmd+K opens the palette anywhere in Mission Control
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen(o => !o); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const [periodDays, setPeriodDays] = useState<number>(30);
  const [metrics, setMetrics] = useState<PlatformMetrics | null>(null);
  const [clubs, setClubs] = useState<PlatformClubItem[]>([]);
  const [loadingMetrics, setLoadingMetrics] = useState(true);
  const [loadingClubs, setLoadingClubs] = useState(true);

  // Club Detail Drawer
  const [statusUpdatingId, setStatusUpdatingId] = useState<string | null>(null);

  // Admins modal
  const [adminsModalOpen, setAdminsModalOpen] = useState(false);
  const [adminsList, setAdminsList] = useState<PlatformAdmin[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);
  // Listed as a platform admin, but this session hasn't passed two-step sign-in (required here)
  const [listedRole, setListedRole] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated || isPlatformAdmin) { setListedRole(null); return; }
    const client = getSupabaseClient();
    if (!client) return;
    // Before migration 20261129 this function doesn't exist, and the old gate applies
    client.rpc('platform_admin_listed').then(({ data }) => setListedRole(typeof data === 'string' ? data : null), () => setListedRole(null));
  }, [isAuthenticated, isPlatformAdmin]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Load metrics from get_platform_metrics RPC
  const fetchMetrics = useCallback(async (days: number) => {
    const client = getSupabaseClient();
    if (!client) return;
    setLoadingMetrics(true);
    try {
      const { data, error } = await client.rpc('get_platform_metrics', { p_days: days });
      if (!error && data) {
        setMetrics(data as PlatformMetrics);
      } else if (error) {
        console.warn('Could not load platform metrics:', error.message);
      }
    } finally {
      setLoadingMetrics(false);
    }
  }, []);

  // Load clubs from get_platform_clubs RPC
  const fetchClubs = useCallback(async (query: string = '') => {
    const client = getSupabaseClient();
    if (!client) return;
    setLoadingClubs(true);
    try {
      // Every club, 300 at a time, so Today and the counts never miss one
      const PAGE = 300;
      const all: PlatformClubItem[] = [];
      for (let offset = 0; offset < 20000; offset += PAGE) {
        const { data, error } = await client.rpc('get_platform_clubs', { p_search: query, p_limit: PAGE, p_offset: offset });
        if (error) { console.warn('Could not load platform clubs:', error.message); break; }
        const page = (data || []) as PlatformClubItem[];
        all.push(...page);
        if (page.length < PAGE) break;
      }
      setClubs(all);
    } finally {
      setLoadingClubs(false);
    }
  }, []);

  // Load admins list for the modal
  const fetchAdmins = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) return;
    const { data } = await client.from('platform_admins').select('*').order('created_at', { ascending: true });
    setAdminsList((data || []) as PlatformAdmin[]);
  }, []);

  // Changing the period only reloads the numbers, never the club list
  useEffect(() => {
    if (isAuthenticated && isPlatformAdmin) fetchMetrics(periodDays);
  }, [isAuthenticated, isPlatformAdmin, periodDays, fetchMetrics]);
  useEffect(() => {
    if (isAuthenticated && isPlatformAdmin) fetchClubs('');
  }, [isAuthenticated, isPlatformAdmin, fetchClubs]);

  // Open the club named in the web address once the list is in
  useEffect(() => {
    if (!pendingClubId || !clubs.length) return;
    const c = clubs.find(x => x.id === pendingClubId || x.slug === pendingClubId);
    if (c) setSelectedClub(c);
    setPendingClubId(null);
  }, [pendingClubId, clubs]);

  // Does Mission Control have an owner yet? Only then is the first-run claim offered
  const [hasAdmins, setHasAdmins] = useState<boolean | null>(null);
  useEffect(() => {
    if (!isAuthenticated || isPlatformAdmin) return;
    const client = getSupabaseClient();
    if (!client) return;
    // Before migration 20261163 this function doesn't exist: keep the claim hidden
    client.rpc('platform_has_admins').then(({ data, error }) => setHasAdmins(error ? true : data !== false), () => setHasAdmins(true));
  }, [isAuthenticated, isPlatformAdmin]);

  // The platform team card on the Cockpit shows who has access
  useEffect(() => {
    if (isAuthenticated && isPlatformAdmin) fetchAdmins();
  }, [isAuthenticated, isPlatformAdmin, fetchAdmins]);

  // Your platform role, so the screens only offer what you can do (MCX-4). Before migration 20261116 it errors: null allows all
  const [platformRole, setPlatformRole] = useState<string | null>(null);
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client || !isAuthenticated || !isPlatformAdmin) return;
    client.rpc('platform_admin_role').then(({ data }) => setPlatformRole(typeof data === 'string' ? data : null), () => setPlatformRole(null));
  }, [isAuthenticated, isPlatformAdmin]);

  // Coming back to Mission Control after a minute or more reloads Today, the club list and the badges (MCX-8)
  const [refreshKey, setRefreshKey] = useState(0);
  const [todayCount, setTodayCount] = useState(0);
  useEffect(() => {
    let hiddenAt = 0;
    const onVis = () => {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
      if (hiddenAt && Date.now() - hiddenAt > 60000) setRefreshKey(k => k + 1);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
  useEffect(() => {
    if (refreshKey && isAuthenticated && isPlatformAdmin) fetchClubs('');
  }, [refreshKey, isAuthenticated, isPlatformAdmin, fetchClubs]);

  // Open support requests, for the rail badge (the Support tab keeps it current)
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client || !isAuthenticated || !isPlatformAdmin) return;
    client.from('support_requests').select('id', { count: 'exact', head: true }).eq('status', 'open')
      .then(({ count }) => setSupportOpen(count || 0));
  }, [isAuthenticated, isPlatformAdmin, refreshKey]);

  // Initial setup claim handler if no platform admins exist yet
  const handleClaimInitialAdmin = async () => {
    const client = getSupabaseClient();
    if (!client) return;
    setClaiming(true);
    try {
      const { error } = await client.rpc('claim_first_platform_admin');
      if (error) {
        notify(error.message);
      } else {
        showToast('✓ Platform super-admin claimed! Reloading permissions...');
        window.location.reload();
      }
    } finally {
      setClaiming(false);
    }
  };

  // Add a platform admin (invite emails them) or change someone's role, through the server so the invite email goes out (MCX-5)
  const handleAddAdmin = async (email: string, role: 'super_admin' | 'operator' | 'analyst', invite: boolean) => {
    const res = await platformApi<{ ok?: boolean; emailed?: boolean }>('admins', { email, role, invite });
    if (res.ok) {
      const label = role === 'super_admin' ? 'Super admin' : role === 'operator' ? 'Operator' : 'Analyst';
      showToast(res.error ? res.error : invite ? `✓ Added ${email} as ${label} and emailed them` : `✓ ${email} is now ${label}`);
      fetchAdmins();
    } else {
      notify(res.error || 'That didn\'t work');
    }
  };

  // Remove platform admin
  const handleRemoveAdmin = async (email: string) => {
    if (!(await confirmAction({ title: 'Remove platform admin?', message: `${email} will lose access to Mission Control.`, confirmLabel: 'Remove', danger: true }))) return;
    const client = getSupabaseClient();
    if (!client) return;
    try {
      const { error } = await client.rpc('remove_platform_admin', { p_email: email });
      if (error) {
        notify(error.message);
      } else {
        showToast(`✓ Revoked platform access for ${email}`);
        fetchAdmins();
      }
    } catch (err: unknown) {
      notify((err as Error).message);
    }
  };

  // Toggle club status (Active <-> Suspended)
  const handleToggleClubStatus = async (clubId: string, currentStatus: boolean) => {
    const newStatus = !currentStatus;
    const confirmMsg = newStatus
      ? 'Reactivate this club? Public page access and fixtures will be restored.'
      : 'Suspend this club? Public page will display maintenance mode and portal access will be paused.';
    if (!(await confirmAction({ title: newStatus ? 'Reactivate this club?' : 'Suspend this club?', message: confirmMsg, confirmLabel: newStatus ? 'Reactivate' : 'Suspend', danger: !newStatus }))) return;

    setStatusUpdatingId(clubId);
    const client = getSupabaseClient();
    if (!client) {
      setStatusUpdatingId(null);
      return;
    }

    try {
      // No fallback to a direct table update: RLS lets only club admins write clubs, so it changed nothing yet looked like success (MCX-1)
      const { error } = await client.rpc('toggle_platform_club_status', {
        p_club_id: clubId,
        p_is_active: newStatus,
      });
      if (error) throw error;

      showToast(newStatus ? '✓ Club successfully reactivated' : '✓ Club suspended');

      // Update local state
      setClubs(prev =>
        prev.map(c => (c.id === clubId ? { ...c, is_active: newStatus } : c))
      );
      if (selectedClub && selectedClub.id === clubId) {
        setSelectedClub(prev => (prev ? { ...prev, is_active: newStatus } : null));
      }

      // Tell the club why (the email is kept in the club's notes)
      const club = clubs.find(c => c.id === clubId);
      if (!newStatus && club && await confirmAction({ title: 'Email the owner why?', message: `Let ${club.owner_name || 'the owner'} know ${club.name} is paused and why.`, confirmLabel: 'Write email' })) {
        setEmailDraft({ club, to: 'owner', template: 'suspended' });
      }
    } catch (err: any) {
      notify(`Could not update club status: ${err.message}`);
    } finally {
      setStatusUpdatingId(null);
    }
  };

  // 1. Loading state, in the same card as the locked screen (MCX-14)
  if (authLoading) {
    return (
      <div className="mc mc-locked">
        <section className="mc-card mc-locked-card" role="status">
          <span className="mc-sq" style={{ background: 'var(--mc-lilac)', color: 'var(--mc-indigo)', width: 44, height: 44 }}><RefreshCw size={20} className="spin" /></span>
          <h1>Checking it&apos;s you</h1>
          <p>One moment while Mission Control checks your sign-in.</p>
        </section>
      </div>
    );
  }

  // 2. A platform admin who still needs the second sign-in step
  if (isAuthenticated && !isPlatformAdmin && listedRole) {
    return (
      <div className="mc mc-locked">
        <section className="mc-card mc-locked-card">
          <span className="mc-sq" style={{ background: 'var(--mc-mint)', color: 'var(--mc-green-ink)', width: 44, height: 44 }}><ShieldCheck size={20} /></span>
          <h1>Two-step sign-in needed</h1>
          <p>
            Mission Control needs a code from an authenticator app as well as your password, so a stolen password alone can&apos;t open it.
          </p>
          <div className="mc-locked-me"><small>Signed in as</small>{user?.email}</div>
          <div className="mc-locked-2fa">
            <TwoStepSignIn reloadWhenOn intro="Set it up once with an app such as Google Authenticator or 1Password. If it's already on, enter today's code." />
          </div>
        </section>
      </div>
    );
  }

  // 3. Unauthorized or not signed in
  if (!isAuthenticated || !isPlatformAdmin) {
    return (
      <div className="mc mc-locked">
        <section className="mc-card mc-locked-card">
          <span className="mc-sq" style={{ background: 'var(--mc-amber-bg)', color: 'var(--mc-amber)', width: 44, height: 44 }}><Lock size={20} /></span>
          <h1>Mission Control is for the itsfootball.club team</h1>
          {isAuthenticated ? (
            <>
              <p>This account doesn&apos;t have access. If you think it should, ask the platform owner to add you.</p>
              <div className="mc-locked-me"><small>Signed in as</small>{user?.email}</div>
            </>
          ) : (
            <p>Sign in with the account the platform owner added.</p>
          )}
          <div className="mc-locked-acts">
            {isAuthenticated
              ? <Link href="/" className="mc-pill-btn">Back to the site</Link>
              : <Link href="/login?next=/admin/platform" className="mc-pill-btn">Sign in</Link>}
            {isAuthenticated && <Link href="/login?next=/admin/platform" className="mc-pill-btn ghost">Sign in with another account</Link>}
          </div>
          {isAuthenticated && hasAdmins === false && (
            <div className="mc-locked-first">
              <h2>No one runs Mission Control yet</h2>
              <p>Whoever claims it first becomes the platform owner and can add others.</p>
              <div>
                <button type="button" className="mc-pill-btn" onClick={handleClaimInitialAdmin} disabled={claiming}>
                  <ShieldCheck size={14} /> {claiming ? 'Checking…' : 'Make me the platform owner'}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    );
  }

  const clubsNeedingAttention = clubs.filter(c => c.pending_count >= 5 || (c.membership_payment_policy === 'require_payment' && !c.stripe_ready)).length;

  // The open club, refreshed whenever the list reloads (e.g. after an owner change)
  const drawerClub = selectedClub ? clubs.find(c => c.id === selectedClub.id) || selectedClub : null;

  type NavItem = { id: TabType; label: string; icon: React.ElementType; count?: number; warn?: boolean };
  // One menu item per job. Site, Numbers and System hold several screens behind one tab row (SUBTABS);
  // every screen keeps its own ?tab= id, so old links and the Ctrl K palette still open it.
  const NAV: NavItem[] = [
    { id: 'today', label: 'Today', icon: ListChecks, count: todayCount || undefined, warn: todayCount > 0 },
    { id: 'support', label: 'Support', icon: Inbox, count: supportOpen || undefined, warn: supportOpen > 0 },
    // Only the clubs that need a look: the total read like that many jobs
    { id: 'clubs', label: 'Clubs', icon: Building, count: clubsNeedingAttention || undefined, warn: clubsNeedingAttention > 0 },
    { id: 'users', label: 'People', icon: Users },
    { id: 'manage', label: 'Manage', icon: Wrench },
    { id: 'home', label: 'Site', icon: Globe },
    { id: 'overview', label: 'Numbers', icon: BarChart3 },
    { id: 'health', label: 'System', icon: Server },
  ];
  const NAV_HOME: Partial<Record<TabType, TabType>> = { flags: 'manage', matchday: 'home', grounds: 'home', broadcasts: 'home', ai: 'health', log: 'health', emails: 'health' };
  const navActive = NAV_HOME[activeTab] || activeTab;
  const SUBTABS: Partial<Record<TabType, { id: TabType; label: string }[]>> = {
    manage: [{ id: 'manage', label: 'Find and edit' }, { id: 'flags', label: 'Red flags' }],
    home: [{ id: 'home', label: 'Home page' }, { id: 'matchday', label: 'Matchday' }, { id: 'grounds', label: 'Grounds' }, { id: 'broadcasts', label: 'Broadcasts' }],
    health: [{ id: 'health', label: 'Health' }, { id: 'ai', label: 'AI and chat' }, { id: 'log', label: 'Action log' }, { id: 'emails', label: 'Email log' }],
  };
  const subTabs = drawerClub ? undefined : SUBTABS[navActive];
  // The phone bar: the four daily pages, everything else under More
  const BAR: TabType[] = ['today', 'support', 'clubs', 'users'];
  const inMore = !BAR.includes(navActive);

  const go = (t: TabType) => { if (selectedClub) closeClub(); setActiveTab(t); setGroundsView('all'); window.scrollTo({ top: 0 }); };
  const openClub = (c: PlatformClubItem) => {
    setSelectedClub(c);
    window.scrollTo({ top: 0 });
    window.history.replaceState(null, '', `${window.location.pathname}${missionUrl(window.location.search, { club: c.id })}`);
  };
  const closeClub = () => {
    setSelectedClub(null);
    window.history.replaceState(null, '', `${window.location.pathname}${missionUrl(window.location.search, { club: null })}`);
  };
  const openSupport = (id: string | null) => {
    setActiveTab('support');
    setSupportId(id);
    window.history.replaceState(null, '', `${window.location.pathname}${missionUrl(window.location.search, { tab: 'support', request: id })}`);
  };

  const navButton = (item: NavItem, className: string) => {
    const Icon = item.icon;
    return (
      <button
        key={item.id}
        type="button"
        className={className}
        aria-current={navActive === item.id ? 'page' : undefined}
        onClick={() => go(item.id)}
      >
        <Icon size={18} aria-hidden="true" />
        <span>{item.label}</span>
        {item.count !== undefined && <em className={`mc-count num${item.warn ? ' warn' : ''}`}>{item.count}</em>}
      </button>
    );
  };

  return (
    <PlatformRole.Provider value={platformRole}>
    <div className={`mc${moreOpen ? ' mc-more-open' : ''}`}>
      {/* Floating Save Toast */}
      {toastMessage && (
        <div role="status" className="admin-save-toast mc-toast">{toastMessage}</div>
      )}

      {/* SIDEBAR (desktop) */}
      <nav className="mc-side" aria-label="Mission Control">
        <Link href="/" className="mc-brand" aria-label="itsfootball.club home">
          <RailLogo />
          <span><b>Mission Control</b><small>itsfootball.club</small></span>
        </Link>
        <div className="mc-side-group">
          {NAV.map(item => navButton(item, 'mc-nav'))}
        </div>
        <span className="mc-side-spacer" />
        <div className="mc-side-foot">
          {/* One "you" row: admins, light or dark and the way out, opened on tap */}
          <details className="mc-me">
            <summary className="mc-nav">
              <span className="mc-me-av" aria-hidden="true">{initials(user?.full_name || user?.email || '')}</span>
              <span><b>{firstName(user?.full_name, user?.email) || 'You'}</b><small>{ROLE_LABEL[platformRole || ''] || 'Platform admin'}</small></span>
              <MoreHorizontal size={16} aria-hidden="true" />
            </summary>
            <div className="mc-me-menu">
              <button type="button" className="mc-nav" onClick={() => { fetchAdmins(); setAdminsModalOpen(true); }}>
                <ShieldCheck size={18} aria-hidden="true" /><span>Manage admins</span>
              </button>
              <span className="mc-nav mc-theme-row"><span className="theme-toggle-slot"><ThemeToggle /></span><span>Light or dark</span></span>
              <Link href="/" className="mc-nav"><LogOut size={18} aria-hidden="true" /><span>Back to the site</span></Link>
            </div>
          </details>
        </div>
      </nav>

      {/* BOTTOM BAR + MORE (phones) */}
      <nav className="mc-tabbar" aria-label="Mission Control">
        {BAR.map(id => {
          const item = NAV.find(i => i.id === id)!;
          const Icon = item.icon;
          const badge = id === 'today' ? (todayCount || undefined) : id === 'support' ? (supportOpen || undefined) : id === 'clubs' ? (clubsNeedingAttention || undefined) : undefined;
          return (
            <button key={id} type="button" className="mc-tab" aria-current={activeTab === id && !moreOpen ? 'page' : undefined} onClick={() => go(id)}>
              <Icon size={19} aria-hidden="true" />
              {item.label}
              {badge !== undefined && <span className="mc-badge num">{badge}</span>}
            </button>
          );
        })}
        <button type="button" className="mc-tab" aria-expanded={moreOpen} aria-current={inMore || moreOpen ? 'page' : undefined} onClick={() => setMoreOpen(o => !o)}>
          <MoreHorizontal size={19} aria-hidden="true" />
          More
        </button>
      </nav>
      {moreOpen && (
        <div className="mc-sheet-scrim" onClick={() => setMoreOpen(false)}>
          <div className="mc-sheet" role="dialog" aria-label="More" onClick={e => e.stopPropagation()}>
            {NAV.filter(i => !BAR.includes(i.id)).map(item => navButton(item, 'mc-nav'))}
            <div className="mc-group-label">You</div>
            <button type="button" className="mc-nav" onClick={() => { setMoreOpen(false); fetchAdmins(); setAdminsModalOpen(true); }}>
              <ShieldCheck size={18} aria-hidden="true" /><span>Manage admins</span>
            </button>
            <span className="mc-nav mc-theme-row"><span className="theme-toggle-slot"><ThemeToggle /></span><span>Light or dark</span></span>
            <Link href="/" className="mc-nav"><LogOut size={18} aria-hidden="true" /><span>Back to the site</span></Link>
          </div>
        </div>
      )}

      <main className="mc-main">
        {platformRole === 'analyst' && (
          <p className="mc-card mc-role-note" role="note">You&apos;re an Analyst, so you can look at everything here but not change it. Ask a Super admin if you need more.</p>
        )}
        {subTabs && (
          <span className="mc-seg mc-subtabs" role="group" aria-label="Show">
            {subTabs.map(t => <button key={t.id} type="button" aria-pressed={activeTab === t.id} onClick={() => go(t.id)}>{t.label}</button>)}
          </span>
        )}
        {/* An open club takes the whole page; the tab behind it comes back with Back */}
        {drawerClub && (
          <ClubDetailDrawer
            key={drawerClub.id}
            club={drawerClub}
            onClose={closeClub}
            onToggleStatus={handleToggleClubStatus}
            statusUpdating={statusUpdatingId === drawerClub.id}
            onEmail={setEmailDraft}
            showToast={showToast}
            onChanged={() => fetchClubs('')}
          />
        )}
        {!drawerClub && <>
        {/* ACTIVE TAB CONTENT */}
        {activeTab === 'today' && (
          <TodayTab
            clubs={clubs}
            loading={loadingClubs}
            userName={user?.full_name}
            userEmail={user?.email}
            onSelectClub={openClub}
            onEmail={setEmailDraft}
            onOpenLog={() => go('log')}
            onOpenPalette={() => setPaletteOpen(true)}
            onOpenSupport={id => openSupport(id)}
            onOpenTab={go}
            onOpenGroundSuggestions={() => { go('grounds'); setGroundsView('suggestions'); }}
            showToast={showToast}
            refreshKey={refreshKey}
            onCount={setTodayCount}
          />
        )}

        {activeTab === 'home' && (
          <HomePageTab clubs={clubs} onSelectClub={openClub} onOpenMatchday={() => go('matchday')} />
        )}

        {activeTab === 'matchday' && (
          <MatchdayTab clubs={clubs} onSelectClub={openClub} onEmail={setEmailDraft} />
        )}

        {activeTab === 'support' && (
          <SupportTab
            key={supportId || 'inbox'}
            clubs={clubs}
            initialId={supportId}
            onSelectClub={openClub}
            onSearchPeople={searchPeople}
            showToast={showToast}
            onOpenCount={setSupportOpen}
            onSelectRequest={(id: string | null) => window.history.replaceState(null, '', `${window.location.pathname}${missionUrl(window.location.search, { request: id })}`)}
          />
        )}

        {(activeTab === 'manage' || activeTab === 'flags') && (
          <ManageTab view={activeTab} clubs={clubs} onSelectClub={openClub} onClubsChanged={() => fetchClubs('')} />
        )}

        {activeTab === 'log' && <LogTab clubs={clubs} admins={adminsList} />}
        {activeTab === 'emails' && <EmailLogTab clubs={clubs} />}
        {activeTab === 'ai' && <ChatAiTab clubs={clubs} />}

        {activeTab === 'overview' && (
          <OverviewTab
            clubs={clubs}
            metrics={metrics}
            periodDays={periodDays}
            periodOptions={PERIOD_OPTIONS}
            onPeriodChange={setPeriodDays}
            onSelectTab={go}
            onSelectClub={openClub}
            onRefreshClubs={() => { fetchClubs(''); fetchMetrics(periodDays); }}
          />
        )}

        {activeTab === 'clubs' && (newClubOpen ? (
          <NewClubForm
            onCancel={() => setNewClubOpen(false)}
            onMade={async (id, note) => {
              setNewClubOpen(false);
              window.scrollTo({ top: 0 });
              await fetchClubs('');
              setPendingClubId(id);
              notify('The club is live', note);
            }}
          />
        ) : (
          <ClubsTab
            clubs={clubs}
            loading={loadingClubs}
            onSelectClub={openClub}
            onNewClub={platformRole === 'analyst' ? undefined : () => { closeClub(); setNewClubOpen(true); window.scrollTo({ top: 0 }); }}
          />
        ))}

        {activeTab === 'users' && (
          <UsersTab key={peopleQuery} initialQuery={peopleQuery} showToast={showToast} />
        )}

        {activeTab === 'grounds' && (
          <GroundsTab key={groundsView} startView={groundsView} showToast={showToast} />
        )}

        {activeTab === 'health' && (
          <HealthTab showToast={showToast} />
        )}

        {activeTab === 'broadcasts' && (
          <BroadcastsTab showToast={showToast} clubs={clubs} />
        )}
        </>}
      </main>

      <EmailComposer draft={emailDraft} onClose={() => setEmailDraft(null)} onSent={showToast} />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        clubs={clubs}
        tabs={[...NAV.filter(r => !SUBTABS[r.id]).map(r => ({ id: r.id, label: r.label })), ...Object.values(SUBTABS).flat().map(t => ({ id: t!.id, label: t!.label }))]}
        onSelectClub={openClub}
        onSelectTab={go}
        onSearchPeople={searchPeople}
      />

      {/* PLATFORM ADMINS MANAGEMENT MODAL */}
      <PlatformAdminsModal
        isOpen={adminsModalOpen}
        onClose={() => setAdminsModalOpen(false)}
        adminsList={adminsList}
        currentAdminEmail={user?.email}
        onAddAdmin={handleAddAdmin}
        onRemoveAdmin={handleRemoveAdmin}
      />
    </div>
    </PlatformRole.Provider>
  );
}
