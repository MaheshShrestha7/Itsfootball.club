import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getServiceClient } from '@/lib/supabase/service';
import { metaConfig } from '@/lib/meta-graph';
import { readSocialSettings, type SocialSettings, type SocialTrigger } from '@/lib/social-posts';
import { claimAndPublishSocial, type SocialAccountRow } from '@/lib/social-publish-server';

// Hourly scheduled social auto-posting, triggered by the Cloudflare cron in worker.ts (or by hand:
// POST with "Authorization: Bearer $CRON_SECRET"; add ?dry=1 to list due posts without publishing).
// Publishes pre-rendered Matchday, Event, and Birthday graphics from social_scheduled_posts once
// publish_at arrives, re-checking club settings, Meta connection, marks, and live entity state.

const MAX_PER_RUN = 25;
const STALE_SCHEDULE_MS = 48 * 3600000;

function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

interface ScheduledRow {
  club_id: string;
  post_key: string;
  trigger: SocialTrigger;
  publish_at: string;
  caption: string;
  image_url: string;
  story: boolean;
  created_by_name: string | null;
}

/** Re-check that the underlying match, event, or member is still valid before publishing */
async function entityStillValid(db: SupabaseClient, row: ScheduledRow, nowMs: number): Promise<boolean> {
  const parts = row.post_key.split(':');
  const entityId = parts[1];
  if (!entityId) return false;

  if (row.trigger === 'fixture' || row.trigger === 'team' || row.trigger === 'motm') {
    const { data: m } = await db
      .from('matches')
      .select('status, tournament_id, match_type')
      .eq('id', entityId)
      .eq('club_id', row.club_id)
      .maybeSingle();
    if (!m || m.tournament_id || (m.match_type || 'friendly') === 'internal') return false;
    if (row.trigger === 'fixture' || row.trigger === 'team') return m.status === 'upcoming';
    return m.status === 'completed';
  }

  if (row.trigger === 'event') {
    const { data: e } = await db
      .from('events')
      .select('is_public, completed_at, start_time')
      .eq('id', entityId)
      .eq('club_id', row.club_id)
      .maybeSingle();
    if (!e || !e.is_public || e.completed_at) return false;
    const start = Date.parse(e.start_time || '');
    return !Number.isNaN(start) && start > nowMs;
  }

  if (row.trigger === 'birthday' || row.trigger === 'welcome') {
    const { data: mem } = await db
      .from('club_members')
      .select('status, membership_status')
      .eq('id', entityId)
      .eq('club_id', row.club_id)
      .maybeSingle();
    if (!mem || mem.status === 'alumni') return false;
    if (mem.membership_status && mem.membership_status !== 'approved') return false;
    return true;
  }

  return true;
}

export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: 'Not configured' }, { status: 503 });
  if (!sameSecret(req.headers.get('authorization') || '', `Bearer ${secret}`)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getServiceClient();
  const cfg = metaConfig();
  if (!db || !cfg) return NextResponse.json({ skipped: 'not_configured', due: 0, posted: 0 });

  const dry = req.nextUrl.searchParams.get('dry') === '1';
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const { data: rows, error } = await db
    .from('social_scheduled_posts')
    .select('club_id, post_key, trigger, publish_at, caption, image_url, story, created_by_name')
    .eq('status', 'scheduled')
    .lte('publish_at', nowIso)
    .order('publish_at', { ascending: true })
    .limit(MAX_PER_RUN);

  if (error) {
    // Migration 20261189 not applied yet
    return NextResponse.json({ due: 0, posted: 0, missing: true });
  }
  const due = (rows || []) as ScheduledRow[];
  if (!due.length) return NextResponse.json({ due: 0, posted: 0, skipped: 0, failed: 0, dry });

  // Cache per-club account & settings across rows in this batch
  const clubIds = [...new Set(due.map(r => r.club_id))];
  const [{ data: accounts }, { data: settingsRows }] = await Promise.all([
    db.from('social_accounts').select('club_id, page_id, page_token_enc, ig_user_id').in('club_id', clubIds),
    db.from('social_settings').select('club_id, rules, hashtags').in('club_id', clubIds),
  ]);
  const accountByClub = new Map<string, SocialAccountRow>(
    (accounts || []).map(a => [a.club_id, { page_id: a.page_id, page_token_enc: a.page_token_enc, ig_user_id: a.ig_user_id }]),
  );
  const settingsByClub = new Map<string, SocialSettings>(
    (settingsRows || []).map(s => [s.club_id, readSocialSettings(s)]),
  );

  let posted = 0;
  let skipped = 0;
  let failed = 0;
  const preview: { clubId: string; key: string; publishAt: string; action: string }[] = [];

  for (const row of due) {
    const drop = async (reason: string) => {
      skipped++;
      preview.push({ clubId: row.club_id, key: row.post_key, publishAt: row.publish_at, action: `skip:${reason}` });
      if (!dry) {
        await db.from('social_scheduled_posts').delete().eq('club_id', row.club_id).eq('post_key', row.post_key);
      }
    };

    // Drop stale scheduled rows that are >48h past their publish time
    const pubMs = Date.parse(row.publish_at);
    if (!Number.isNaN(pubMs) && nowMs - pubMs > STALE_SCHEDULE_MS) {
      await drop('expired');
      continue;
    }

    const account = accountByClub.get(row.club_id) || null;
    if (!account?.page_id || !account.page_token_enc) {
      await drop('disconnected');
      continue;
    }

    const settings = settingsByClub.get(row.club_id) || readSocialSettings(null);
    const rule = settings.rules[row.trigger];
    if (!rule?.on || !rule.auto) {
      await drop('rule_off');
      continue;
    }

    const { data: mark } = await db
      .from('social_post_marks')
      .select('status')
      .eq('club_id', row.club_id)
      .eq('post_key', row.post_key)
      .maybeSingle();
    if (mark && (mark.status === 'shared' || mark.status === 'skipped' || mark.status === 'posting')) {
      await drop(`mark_${mark.status}`);
      continue;
    }

    if (!(await entityStillValid(db, row, nowMs))) {
      await drop('entity_invalid');
      continue;
    }

    if (dry) {
      preview.push({ clubId: row.club_id, key: row.post_key, publishAt: row.publish_at, action: 'would_post' });
      posted++;
      continue;
    }

    const outcome = await claimAndPublishSocial({
      db,
      cfg,
      clubId: row.club_id,
      key: row.post_key,
      caption: row.caption,
      byName: row.created_by_name,
      story: row.story,
      auto: true,
      account,
      imageUrl: row.image_url,
    });

    if (outcome.ok && outcome.status === 'shared') {
      posted++;
      preview.push({ clubId: row.club_id, key: row.post_key, publishAt: row.publish_at, action: 'posted' });
    } else if (!outcome.ok && outcome.statusCode === 409) {
      await drop('already_claimed');
    } else {
      failed++;
      preview.push({ clubId: row.club_id, key: row.post_key, publishAt: row.publish_at, action: 'failed' });
      // Remove from scheduled queue so a broken token/image doesn't retry every hour forever;
      // the failed mark stays in Admin > Social media > Ready to share for manual retry.
      await db.from('social_scheduled_posts').delete().eq('club_id', row.club_id).eq('post_key', row.post_key);
    }
  }

  return NextResponse.json({ due: due.length, posted, skipped, failed, dry, ...(dry ? { preview } : {}) });
}
