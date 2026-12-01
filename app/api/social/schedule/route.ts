import { NextRequest, NextResponse } from 'next/server';
import { getServiceClient } from '@/lib/supabase/service';
import { requireClubPerm } from '@/lib/supabase/server-auth';
import { durableRateLimit } from '@/lib/rate-limit';
import { matchesFileSignature } from '@/lib/file-signature';
import { AUTO_TRIGGERS, SOCIAL_POST_KEY_RE, readSocialSettings, type SocialTrigger } from '@/lib/social-posts';
import { storeSocialJpeg } from '@/lib/social-publish-server';

// Pre-rendered scheduled social posts (migration 20261189).
// The browser renders upcoming Matchday, Event, and Birthday graphics using the club's existing
// <canvas> renderers and queues them here so /api/cron/social can publish them on time without a
// browser open.
//   GET    ?clubId=...            -> list active scheduled rows (key, publish_at, content_hash, caption_edited)
//   POST   multipart              -> store JPEG + upsert scheduled row (preserves manually edited captions)
//   PATCH  { clubId, key, caption } -> save a manual caption edit on a scheduled post
//   DELETE { clubId, key }        -> cancel/remove a scheduled post (e.g. when skipped)

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_IMAGE = 8 * 1024 * 1024;
const PERM_AREAS = ['content', 'match-center', 'matches', 'lineup', 'events', 'squad'];

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function GET(req: NextRequest) {
  const clubId = req.nextUrl.searchParams.get('clubId') || '';
  if (!UUID_RE.test(clubId)) return fail('Invalid request.', 400);
  const auth = await requireClubPerm(req, clubId, PERM_AREAS, 'view');
  if (!auth.ok) return fail(auth.error, auth.status);
  const db = getServiceClient();
  if (!db) return NextResponse.json({ items: [], missing: true });

  const { data, error } = await db
    .from('social_scheduled_posts')
    .select('post_key, trigger, publish_at, content_hash, caption_edited, status')
    .eq('club_id', clubId)
    .eq('status', 'scheduled')
    .order('publish_at', { ascending: true })
    .limit(200);
  if (error) return NextResponse.json({ items: [], missing: true });
  return NextResponse.json({ items: data || [] });
}

export async function POST(req: NextRequest) {
  if (Number(req.headers.get('content-length') || 0) > MAX_IMAGE + 64 * 1024) return fail('That picture is too big.', 413);
  const form = await req.formData().catch(() => null);
  const str = (k: string) => { const v = form?.get(k); return typeof v === 'string' ? v : ''; };
  const clubId = str('clubId');
  const key = str('key');
  const trigger = str('trigger') as SocialTrigger;
  const publishAtRaw = str('publishAt');
  const caption = str('caption').slice(0, 2200);
  const contentHash = str('contentHash').slice(0, 128);
  const story = str('story') === '1';
  const byName = str('by').slice(0, 120) || null;
  const image = form?.get('image');

  const publishAtMs = Date.parse(publishAtRaw);
  if (
    !UUID_RE.test(clubId) ||
    !SOCIAL_POST_KEY_RE.test(key) ||
    !(AUTO_TRIGGERS as readonly string[]).includes(trigger) ||
    !contentHash ||
    Number.isNaN(publishAtMs) ||
    !(image instanceof File)
  ) {
    return fail('Invalid request.', 400);
  }

  const auth = await requireClubPerm(req, clubId, PERM_AREAS, 'edit');
  if (!auth.ok) return fail(auth.error, auth.status);
  const db = getServiceClient();
  if (!db) return fail('Database is not configured.', 503);
  if (!(await durableRateLimit(`social-schedule:${clubId}`, 120, 3600000))) {
    return fail('Too many scheduled updates in the last hour.', 429);
  }

  const bytes = new Uint8Array(await image.arrayBuffer());
  if (bytes.length > MAX_IMAGE || !matchesFileSignature(bytes, 'image/jpeg')) {
    return fail('The picture must be a JPEG under 8 MB.', 400);
  }

  const [{ data: account }, { data: settingsRow }, { data: markRow }, { data: existing }] = await Promise.all([
    db.from('social_accounts').select('page_id').eq('club_id', clubId).maybeSingle(),
    db.from('social_settings').select('rules, hashtags').eq('club_id', clubId).maybeSingle(),
    db.from('social_post_marks').select('status').eq('club_id', clubId).eq('post_key', key).maybeSingle(),
    db.from('social_scheduled_posts').select('content_hash, caption, caption_edited, status').eq('club_id', clubId).eq('post_key', key).maybeSingle(),
  ]);
  if (!account?.page_id) return fail('Connect the club’s Facebook Page first.', 409);
  const rule = readSocialSettings(settingsRow).rules[trigger];
  if (!rule?.on || !rule.auto) return fail('This post is set to check first.', 409);
  if (markRow && (markRow.status === 'shared' || markRow.status === 'skipped' || markRow.status === 'posting')) {
    return NextResponse.json({ skipped: true, reason: markRow.status });
  }
  if (existing?.status === 'scheduled' && existing.content_hash === contentHash) {
    return NextResponse.json({ ok: true, unchanged: true });
  }

  const imageUrl = await storeSocialJpeg(db, clubId, `sched-${key}`, bytes);
  if (!imageUrl) return fail('The picture could not be stored.', 500);

  const nextCaption = existing?.caption_edited ? existing.caption : caption;
  const { error } = await db.from('social_scheduled_posts').upsert(
    {
      club_id: clubId,
      post_key: key,
      trigger,
      publish_at: new Date(publishAtMs).toISOString(),
      caption: nextCaption,
      image_url: imageUrl,
      story,
      content_hash: contentHash,
      caption_edited: !!existing?.caption_edited,
      status: 'scheduled',
      created_by_name: byName,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'club_id,post_key' },
  );
  if (error) return fail("That didn't save.", 500);
  return NextResponse.json({ ok: true, publish_at: new Date(publishAtMs).toISOString() });
}

export async function PATCH(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const clubId = typeof body?.clubId === 'string' ? body.clubId : '';
  const key = typeof body?.key === 'string' ? body.key : '';
  const caption = typeof body?.caption === 'string' ? body.caption.slice(0, 2200) : '';
  if (!UUID_RE.test(clubId) || !SOCIAL_POST_KEY_RE.test(key) || !caption) return fail('Invalid request.', 400);
  const auth = await requireClubPerm(req, clubId, ['content'], 'edit');
  if (!auth.ok) return fail(auth.error, auth.status);
  const db = getServiceClient();
  if (!db) return fail('Database is not configured.', 503);

  const { error } = await db
    .from('social_scheduled_posts')
    .update({ caption, caption_edited: true, updated_at: new Date().toISOString() })
    .eq('club_id', clubId)
    .eq('post_key', key);
  if (error) return fail("That didn't save.", 500);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const clubId = typeof body?.clubId === 'string' ? body.clubId : '';
  const key = typeof body?.key === 'string' ? body.key : '';
  if (!UUID_RE.test(clubId) || !SOCIAL_POST_KEY_RE.test(key)) return fail('Invalid request.', 400);
  const auth = await requireClubPerm(req, clubId, PERM_AREAS, 'edit');
  if (!auth.ok) return fail(auth.error, auth.status);
  const db = getServiceClient();
  if (!db) return fail('Database is not configured.', 503);

  await db.from('social_scheduled_posts').delete().eq('club_id', clubId).eq('post_key', key);
  return NextResponse.json({ ok: true });
}
