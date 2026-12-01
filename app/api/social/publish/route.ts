import { NextRequest, NextResponse } from 'next/server';
import { getServiceClient } from '@/lib/supabase/service';
import { requireClubPerm } from '@/lib/supabase/server-auth';
import { durableRateLimit } from '@/lib/rate-limit';
import { matchesFileSignature } from '@/lib/file-signature';
import { metaConfig } from '@/lib/meta-graph';
import { AUTO_TRIGGERS, SOCIAL_POST_KEY_RE, readSocialSettings } from '@/lib/social-posts';
import { claimAndPublishSocial } from '@/lib/social-publish-server';

// Posts one Admin > Social media post to the club's Facebook Page and Instagram (migration 20261188).
// The browser draws the graphic (the server can't) and sends it as a JPEG; it's stored in the club's
// photo storage so Facebook and Instagram can fetch it. multipart { clubId, key, caption, by, image,
// story?: "1" (Instagram Story, no caption), auto?: "1" (an auto-post made by the admin/scorer's
// screen when the club turned that post on) }.
// The mark is claimed first ("posting"), so two admins' screens never post the same thing twice.
const KEY_RE = SOCIAL_POST_KEY_RE;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX = 8 * 1024 * 1024;
const AUTO_PERM_AREAS = ['content', 'match-center', 'matches', 'lineup', 'events', 'squad'];

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: NextRequest) {
  if (Number(req.headers.get('content-length') || 0) > MAX + 64 * 1024) return fail('That picture is too big.', 413);
  const form = await req.formData().catch(() => null);
  const str = (k: string) => { const v = form?.get(k); return typeof v === 'string' ? v : ''; };
  const clubId = str('clubId');
  const key = str('key');
  const caption = str('caption').slice(0, 2200);
  const auto = str('auto') === '1';
  const story = str('story') === '1';
  const image = form?.get('image');
  if (!UUID_RE.test(clubId) || !KEY_RE.test(key) || !(image instanceof File)) return fail('Invalid request.', 400);
  const trigger = key.split(':')[0];
  if (auto && !(AUTO_TRIGGERS as readonly string[]).includes(trigger)) return fail('Invalid request.', 400);

  const auth = await requireClubPerm(req, clubId, auto ? AUTO_PERM_AREAS : ['content'], 'edit');
  if (!auth.ok) return fail(auth.error, auth.status);
  const cfg = metaConfig();
  const db = getServiceClient();
  if (!cfg || !db) return fail('Facebook posting is not set up on this site yet.', 503);
  if (!(await durableRateLimit(`social-post:${clubId}`, 40, 3600000))) return fail('Too many posts in the last hour. Please wait a while.', 429);

  const bytes = new Uint8Array(await image.arrayBuffer());
  if (bytes.length > MAX || !matchesFileSignature(bytes, 'image/jpeg')) return fail('The picture must be a JPEG under 8 MB.', 400);

  const [{ data: account }, { data: settingsRow }] = await Promise.all([
    db.from('social_accounts').select('page_id, page_token_enc, ig_user_id').eq('club_id', clubId).maybeSingle(),
    auto ? db.from('social_settings').select('rules, hashtags').eq('club_id', clubId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (auto) {
    const rule = readSocialSettings(settingsRow).rules[trigger as (typeof AUTO_TRIGGERS)[number]];
    if (!rule?.on || !rule.auto) return fail('This post is set to check first.', 409);
  }

  const outcome = await claimAndPublishSocial({
    db,
    cfg,
    clubId,
    key,
    caption,
    byName: str('by').slice(0, 120) || null,
    story,
    auto,
    account,
    imageBytes: bytes,
  });
  if (!outcome.ok) return fail(outcome.error, outcome.statusCode);
  return NextResponse.json({
    status: outcome.status,
    facebook: outcome.facebook,
    instagram: outcome.instagram,
    story: outcome.story,
    errors: outcome.errors,
  });
}
