'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { getSupabaseClient } from '@/lib/supabase/client';
import { PlatformUserItem } from '@/lib/supabase/types';
import { formatDate } from '@/lib/dates';
import { Avatar, Crest, LogoArt } from '@/components/admin/platform/McArt';
import { initials } from '@/lib/mission-control';
import AccountActions from '@/components/admin/platform/AccountActions';
import EmailVerificationCard from '@/components/admin/platform/EmailVerificationCard';
import { useEscapeToClose } from '@/lib/use-escape-to-close';
import {
  Search,
  RefreshCw,
  ShieldCheck,
  Building,
  CheckCircle2,
  Clock,
  Copy,
  Check,
  UserCheck,
  ExternalLink,
  ArrowLeft,
} from 'lucide-react';

export default function UsersTab({ initialQuery = '', showToast }: { initialQuery?: string; showToast: (msg: string) => void }) {
  const [users, setUsers] = useState<PlatformUserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Phones: the person opens as a full-screen panel over the list (desktop shows it beside the list)
  const [open, setOpen] = useState(false);
  const backBtn = useRef<HTMLButtonElement>(null);
  useEscapeToClose(open, setOpen);
  // Focus the way back when the panel opens (a no-op on desktop, where it's hidden), and return it after
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    backBtn.current?.focus({ preventScroll: true });
    return () => { if (before && document.contains(before)) before.focus({ preventScroll: true }); };
  }, [open]);

  const [query, setQuery] = useState(initialQuery.trim());
  const [total, setTotal] = useState<number | null>(null);
  const reqId = React.useRef(0);
  const PAGE = 100;

  // Search once typing stops, not on every key
  useEffect(() => {
    const t = setTimeout(() => setQuery(searchQuery.trim()), 350);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const fetchUsers = useCallback(async (q: string, offset = 0) => {
    const client = getSupabaseClient();
    if (!client) return;
    const id = ++reqId.current;
    setLoading(true);
    try {
      const [{ data, error }, count] = await Promise.all([
        client.rpc('get_platform_users', { p_search: q, p_limit: PAGE, p_offset: offset }),
        // Before migration 20261163 there's no count: the "of N" is left off
        offset === 0 ? client.rpc('get_platform_people_count', { p_search: q }) : Promise.resolve(null),
      ]);
      if (id !== reqId.current) return;
      if (!error && data) {
        setUsers(prev => (offset ? [...prev, ...(data as PlatformUserItem[])] : (data as PlatformUserItem[])));
      } else if (error) {
        console.warn('Could not load platform users via RPC:', error.message);
      }
      if (count) setTotal(count.error ? null : Number(count.data));
    } catch (err) {
      console.error('Error fetching platform users:', err);
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers(query);
  }, [fetchUsers, query]);

  const copyText = (text: string, id: string) => {
    navigator.clipboard?.writeText(text).catch(() => null);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const selected = users.find(u => u.id === selectedId) || users[0] || null;

  const roleFlag = (u: PlatformUserItem) =>
    u.is_super_admin
      ? <span className="mc-flag info"><ShieldCheck size={11} />Platform admin</span>
      : u.clubs_owned_count > 0
        ? <span className="mc-flag warn">Club owner</span>
        : <span className="mc-flag">Member or supporter</span>;

  return (
    <div>
      <div className="mc-page-h">
        <div>
          <h1>People</h1>
          <p>Look up anyone with an account, across every club{total != null && !query ? `. ${total.toLocaleString('en-AU')} people.` : '.'}</p>
        </div>
        <div className="right">
          <button type="button" className="mc-pill-btn ghost" onClick={() => fetchUsers(query)} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      <EmailVerificationCard onPick={email => { setSearchQuery(email); setSelectedId(null); }} showToast={showToast} onChanged={() => fetchUsers(query)} />

      <div className={`mc-users mc-users-sheet${open ? ' is-open' : ''}`}>
        <div className="mc-card">
          <label className="mc-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="text"
              placeholder="Search email or full name"
              aria-label="Search people"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            />
          </label>
          <p className="mc-muted mc-list-note" role="status">
            {loading ? 'Searching…' : query
              ? `${(total ?? users.length).toLocaleString('en-AU')} ${(total ?? users.length) === 1 ? 'person matches' : 'people match'} "${query}"`
              : total != null ? `Showing ${users.length.toLocaleString('en-AU')} of ${total.toLocaleString('en-AU')}` : `Showing ${users.length}`}
          </p>
          <div className="mc-ulist">
            {loading && users.length === 0 && <p className="mc-muted" style={{ padding: 8 }}>Loading people…</p>}
            {!loading && users.length === 0 && <p className="mc-muted" style={{ padding: 8 }}>No one matches that search.</p>}
            {users.map(u => (
              <button key={u.id} type="button" className="mc-urow" aria-pressed={selected?.id === u.id} onClick={() => { setSelectedId(u.id); setOpen(true); }}>
                <Avatar name={u.full_name || u.email} url={u.avatar_url} />
                <div>
                  <b>{u.full_name || u.email}</b>
                  <small>{u.email}</small>
                </div>
              </button>
            ))}
          </div>
          {users.length > 0 && users.length % PAGE === 0 && (total == null || users.length < total) && (
            <div className="mc-more">
              <button type="button" className="mc-pill-btn ghost" disabled={loading} onClick={() => fetchUsers(query, users.length)}>
                {loading ? 'Loading…' : `Show ${total != null ? Math.min(PAGE, total - users.length) : PAGE} more`}
              </button>
            </div>
          )}
        </div>

        {selected ? (
          <div className="mc-col">
            <div className="mc-sheet-bar">
              <button ref={backBtn} type="button" className="mc-pill-btn ghost" onClick={() => setOpen(false)}><ArrowLeft size={16} aria-hidden="true" /> People</button>
            </div>
            <div className="mc-card mc-profile">
              <div className="ban"><LogoArt id="user" /></div>
              <div className="who">
                <div style={{ display: 'flex', gap: 14, alignItems: 'flex-end', minWidth: 0 }}>
                  <Avatar name={selected.full_name || selected.email} url={selected.avatar_url} />
                  <div style={{ minWidth: 0 }}>
                    <h2>{selected.full_name || selected.email}</h2>
                    <small>
                      <span>{selected.email}</span>
                      <button
                        type="button"
                        onClick={() => copyText(selected.email, `email-${selected.id}`)}
                        className="mc-icon-btn"
                        style={{ width: 22, height: 22 }}
                        aria-label="Copy email"
                        title="Copy email"
                      >
                        {copiedId === `email-${selected.id}` ? <Check size={11} color="var(--mc-green)" /> : <Copy size={11} />}
                      </button>
                    </small>
                  </div>
                </div>
                <div className="acts">
                  {roleFlag(selected)}
                  <button type="button" className="mc-pill-btn" onClick={() => copyText(selected.id, `id-${selected.id}`)} title="Copy the account ID">
                    {copiedId === `id-${selected.id}` ? <Check size={13} /> : <Copy size={13} />}
                    {copiedId === `id-${selected.id}` ? 'Copied ID' : 'Copy ID'}
                  </button>
                </div>
              </div>
            </div>

            <AccountActions
              key={selected.id}
              userId={selected.id}
              name={selected.full_name || selected.email}
              showToast={showToast}
              onChanged={() => { setSelectedId(null); setOpen(false); fetchUsers(searchQuery); }}
            />

            <div className="mc-kpis">
              <div className="mc-card mc-kpi">
                <span className="mc-eyebrow"><span style={{ background: 'var(--mc-lilac)', color: 'var(--mc-indigo)' }}><UserCheck size={11} /></span>Memberships</span>
                <b className="num">{selected.memberships_count ?? selected.memberships.length}</b>
                <small>Clubs joined</small>
              </div>
              <div className="mc-card mc-kpi">
                <span className="mc-eyebrow"><span style={{ background: 'var(--mc-amber-bg)', color: 'var(--mc-amber)' }}><Building size={11} /></span>Clubs owned</span>
                <b className="num">{selected.clubs_owned_count}</b>
                <small>As the club owner</small>
              </div>
              <div className="mc-card mc-kpi">
                <span className="mc-eyebrow"><span style={{ background: 'var(--mc-mint)', color: 'var(--mc-green-ink)' }}><CheckCircle2 size={11} /></span>Joined</span>
                <b style={{ fontSize: 18 }}>{formatDate(selected.created_at)}</b>
                <small>Account created</small>
              </div>
              <div className="mc-card mc-kpi">
                <span className="mc-eyebrow"><span style={{ background: 'var(--mc-sky)', color: 'var(--mc-sky-ink)' }}><Clock size={11} /></span>Last sign-in</span>
                <b style={{ fontSize: 18 }}>{selected.last_sign_in_at ? formatDate(selected.last_sign_in_at) : 'Never'}</b>
                <small>{selected.last_sign_in_at ? 'Most recent' : 'Has not signed in'}</small>
              </div>
            </div>

            <div className="mc-card">
              <div className="mc-card-h"><h3>Club memberships</h3></div>
              {selected.memberships && selected.memberships.length > 0 ? (
                <div className="mc-mships">
                  {selected.memberships.map((m, idx) => (
                    <Link key={idx} href={`/${m.club_slug}`} target="_blank" className="mc-mship">
                      <Crest label={initials(m.club_name)} />
                      <div style={{ minWidth: 0 }}>
                        <b>{m.club_name} <ExternalLink size={10} style={{ verticalAlign: '-1px' }} /></b>
                        <small>{m.role || 'Member'}</small>
                      </div>
                      <span className={`mc-flag ${m.membership_status === 'approved' ? 'ok' : m.membership_status === 'rejected' ? 'bad' : 'warn'}`}>
                        {m.membership_status === 'approved' ? 'Approved' : m.membership_status === 'rejected' ? 'Rejected' : m.membership_status === 'pending' ? 'Waiting' : m.membership_status}
                      </span>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="mc-muted">No club memberships.</p>
              )}
            </div>
          </div>
        ) : (
          <div className="mc-card mc-empty">{loading ? 'Loading users…' : 'Pick someone on the left to see their account.'}</div>
        )}
      </div>
    </div>
  );
}
