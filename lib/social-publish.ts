'use client';

import { useCallback, useEffect, useState } from 'react';
import { getAccessToken } from '@/lib/supabase/client';
import { makeSocialPostKey, type SocialSettings, type SocialTrigger } from '@/lib/social-posts';

export { makeSocialPostKey };

// The browser's side of posting and scheduling to the club's Facebook Page and Instagram
// (/api/social/meta, /api/social/publish, /api/social/schedule)

export const SOCIAL_SETTINGS_CHANGED_EVENT = 'itsfootball:social-settings-changed';

export function notifySocialSettingsChanged(clubId: string) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SOCIAL_SETTINGS_CHANGED_EVENT, { detail: { clubId } }));
  }
}

export interface SocialAccount {
  configured: boolean;
  connected?: boolean;
  /** The table isn't there yet (migration 20261188) */
  missing?: boolean;
  /** reconnect: Facebook cancelled the key, so nothing posts until an admin connects the Page again */
  page?: { name: string; instagram: string | null; by: string | null; at: string; reconnect?: boolean } | null;
  /** The club's saved rules, for the admin/scorer's screen that makes posts that go out by themselves */
  settings?: SocialSettings;
}

export interface ScheduledSocialItem {
  post_key: string;
  trigger: SocialTrigger;
  publish_at: string;
  content_hash: string;
  caption_edited: boolean;
  status: string;
}

async function authed(input: string, init: RequestInit = {}) {
  const token = await getAccessToken();
  return fetch(input, { ...init, headers: { ...init.headers, ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
}

/** Calls /api/social/meta; the JSON answer, or { error } */
export async function metaAccount(method: 'POST' | 'DELETE', body: Record<string, unknown>): Promise<Record<string, unknown> & { error?: string }> {
  try {
    const res = await authed('/api/social/meta', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    return res.ok ? data : { error: data.error || 'Something went wrong. Please try again.' };
  } catch { return { error: 'Check your connection and try again.' }; }
}

/** What's connected for the club; null while loading. reload() after connecting, disconnecting, or changing rules. */
export function useSocialAccount(clubId: string | undefined, enabled = true) {
  const [account, setAccount] = useState<SocialAccount | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick(t => t + 1), []);

  useEffect(() => {
    if (!clubId || !enabled) return;
    const onChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ clubId?: string }>).detail;
      if (!detail?.clubId || detail.clubId === clubId) setTick(t => t + 1);
    };
    window.addEventListener(SOCIAL_SETTINGS_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(SOCIAL_SETTINGS_CHANGED_EVENT, onChanged);
  }, [clubId, enabled]);

  useEffect(() => {
    if (!clubId || !enabled) return;
    let live = true;
    void authed(`/api/social/meta?clubId=${encodeURIComponent(clubId)}`)
      .then(r => (r.ok ? r.json() : { configured: false }))
      .catch(() => ({ configured: false }))
      .then(a => { if (live) setAccount(a); });
    return () => { live = false; };
  }, [clubId, enabled, tick]);

  return { account, reload };
}

/** The graphic as a JPEG (Instagram takes only JPEG), and whether it's Story-shaped (taller than 4:5) */
export async function toJpeg(blob: Blob): Promise<{ jpeg: Blob; story: boolean }> {
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot make the picture.');
  ctx.fillStyle = '#fff'; // JPEG has no see-through parts
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0);
  const jpeg = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', 0.9));
  if (!jpeg) throw new Error('This browser cannot make the picture.');
  return { jpeg, story: bitmap.height / bitmap.width > 1.3 };
}

export interface PublishResult { status?: 'shared' | 'failed'; facebook?: boolean; instagram?: boolean; story?: boolean; errors?: string[]; error?: string }

export async function publishSocial(p: { clubId: string; key: string; caption: string; by: string; image: Blob; auto?: boolean }): Promise<PublishResult> {
  try {
    const { jpeg, story } = await toJpeg(p.image);
    const form = new FormData();
    form.set('clubId', p.clubId);
    form.set('key', p.key);
    form.set('caption', p.caption);
    form.set('by', p.by);
    form.set('image', jpeg, 'post.jpg');
    if (story) form.set('story', '1');
    if (p.auto) form.set('auto', '1');
    const res = await authed('/api/social/publish', { method: 'POST', body: form, signal: AbortSignal.timeout(100000) });
    const data = await res.json().catch(() => ({}));
    return res.ok ? data : { error: data.error || `Posting didn’t work (${res.status}). Please try again.` };
  } catch (e) {
    if ((e as Error).name === 'TimeoutError') return { error: 'No answer after 100 seconds. Check the Page before trying again: it may have posted.' };
    return { error: (e as Error).message || 'Check your connection and try again.' };
  }
}

export async function fetchScheduledSocial(clubId: string): Promise<{ items: ScheduledSocialItem[]; missing?: boolean }> {
  try {
    const res = await authed(`/api/social/schedule?clubId=${encodeURIComponent(clubId)}`);
    if (!res.ok) return { items: [] };
    return await res.json().catch(() => ({ items: [] }));
  } catch {
    return { items: [] };
  }
}

export async function scheduleSocialPost(p: {
  clubId: string;
  key: string;
  trigger: SocialTrigger;
  publishAt: string;
  caption: string;
  contentHash: string;
  by: string;
  image: Blob;
}): Promise<{ ok?: boolean; unchanged?: boolean; skipped?: boolean; error?: string }> {
  try {
    const { jpeg, story } = await toJpeg(p.image);
    const form = new FormData();
    form.set('clubId', p.clubId);
    form.set('key', p.key);
    form.set('trigger', p.trigger);
    form.set('publishAt', p.publishAt);
    form.set('caption', p.caption);
    form.set('contentHash', p.contentHash);
    form.set('by', p.by);
    form.set('image', jpeg, 'post.jpg');
    if (story) form.set('story', '1');
    const res = await authed('/api/social/schedule', { method: 'POST', body: form, signal: AbortSignal.timeout(45000) });
    const data = await res.json().catch(() => ({}));
    return res.ok ? data : { error: data.error || `Scheduling didn’t work (${res.status}).` };
  } catch (e) {
    return { error: (e as Error).message || 'Check your connection and try again.' };
  }
}

export async function updateScheduledCaption(clubId: string, key: string, caption: string): Promise<boolean> {
  try {
    const res = await authed('/api/social/schedule', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clubId, key, caption }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function cancelScheduledSocial(clubId: string, key: string): Promise<boolean> {
  try {
    const res = await authed('/api/social/schedule', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clubId, key }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** "Posted to Facebook and your Instagram Story" */
export function publishSummary(r: PublishResult): string {
  if (r.error) return r.error;
  const where = [r.facebook && 'Facebook', r.instagram && (r.story ? 'your Instagram Story' : 'Instagram')].filter(Boolean).join(' and ');
  const problems = r.errors?.length ? ` ${r.errors.join(' ')}` : '';
  return where ? `Posted to ${where}.${problems}` : `It didn’t post.${problems}`;
}
