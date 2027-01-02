// Server-side helper shared by /api/social/publish and /api/cron/social:
// stores JPEG graphics in R2/Supabase Storage, atomically claims social_post_marks so two
// screens or a cron + browser never double-post, and publishes to Facebook Page & Instagram.
import type { SupabaseClient } from '@supabase/supabase-js';
import { isR2Configured, uploadBufferToR2 } from '@/lib/storage/r2';
import { MetaError, postInstagram, postPagePhoto, unseal, type MetaConfig } from '@/lib/meta-graph';

const STALE_MS = 5 * 60000;

export interface SocialAccountRow {
  page_id: string | null;
  page_token_enc: string | null;
  ig_user_id: string | null;
}

export async function storeSocialJpeg(
  db: SupabaseClient,
  clubId: string,
  key: string,
  bytes: Uint8Array,
): Promise<string | null> {
  const path = `clubs/${clubId}/social/${key.replace(/:/g, '-')}-${Date.now()}.jpg`;
  let url = isR2Configured
    ? await uploadBufferToR2(path, Buffer.from(bytes), 'image/jpeg').catch(e => {
        console.error('Social post picture not stored in R2:', (e as Error).message);
        return null;
      })
    : null;
  if (!url) {
    const { error } = await db.storage.from('club-assets').upload(path, bytes, { contentType: 'image/jpeg', upsert: false });
    if (error) console.error('Social post picture not stored:', error.message);
    else url = db.storage.from('club-assets').getPublicUrl(path).data.publicUrl;
  }
  return url;
}

export type ServerPublishOutcome =
  | { ok: false; statusCode: number; error: string }
  | { ok: true; status: 'shared' | 'failed'; facebook: boolean; instagram: boolean; story: boolean; errors: string[] };

export async function claimAndPublishSocial(opts: {
  db: SupabaseClient;
  cfg: MetaConfig;
  clubId: string;
  key: string;
  caption: string;
  byName: string | null;
  story: boolean;
  auto: boolean;
  account: SocialAccountRow | null;
  /** Either an already-uploaded public JPEG URL (scheduled cron) or raw JPEG bytes to upload now */
  imageUrl?: string;
  imageBytes?: Uint8Array;
}): Promise<ServerPublishOutcome> {
  const { db, cfg, clubId, key, caption, byName, story, auto, account } = opts;
  const token = account?.page_id && account.page_token_enc ? await unseal(cfg.secret, account.page_token_enc) : null;
  if (!account?.page_id || !token) {
    return { ok: false, statusCode: 409, error: 'Connect the club’s Facebook Page first (Social media, Accounts).' };
  }

  // Claim it: a new mark, or one that failed (or was skipped, for a person pressing Post), or a stuck "posting"
  const at = new Date().toISOString();
  const claim = { status: 'posting', caption, by_name: byName, at };
  const { error: insertError } = await db.from('social_post_marks').insert({ club_id: clubId, post_key: key, ...claim });
  if (insertError) {
    if (insertError.code !== '23505') return { ok: false, statusCode: 500, error: "That didn't save. Please try again." };
    const stale = new Date(Date.now() - STALE_MS).toISOString();
    const { data: claimed } = await db.from('social_post_marks').update(claim).eq('club_id', clubId).eq('post_key', key)
      .or(`status.in.(${auto ? 'failed' : 'failed,skipped'}),and(status.eq.posting,at.lt."${stale}")`).select('post_key');
    if (!claimed?.length) return { ok: false, statusCode: 409, error: 'This one has already been posted.' };
  }

  const url = opts.imageUrl || (opts.imageBytes ? await storeSocialJpeg(db, clubId, key, opts.imageBytes) : null);
  const results: { facebook?: string; instagram?: string; errors?: string[] } = {};
  const errors: string[] = [];
  let dead = false;
  if (!url) {
    errors.push('The picture could not be stored.');
  } else {
    const why = (where: string, e: unknown) => {
      if (e instanceof MetaError && e.tokenDead) dead = true;
      errors.push(`${where}: ${e instanceof MetaError ? e.message : 'no answer'}`);
    };
    await Promise.all([
      postPagePhoto(cfg, account.page_id, token, url, caption).then(id => { results.facebook = id; }, e => why('Facebook', e)),
      account.ig_user_id
        ? postInstagram(cfg, account.ig_user_id, token, url, caption, story).then(id => { results.instagram = id; }, e => why('Instagram', e))
        : null,
    ]);
  }
  if (dead) {
    // Forget the cancelled key (only if nobody reconnected meanwhile), so Accounts asks for Reconnect
    await db.from('social_accounts').update({ page_token_enc: null }).eq('club_id', clubId).eq('page_token_enc', account.page_token_enc);
    errors.push('Facebook has cancelled the club’s connection. Reconnect the Page in Social media, Accounts.');
  }
  if (errors.length) {
    results.errors = errors.map(e => e.slice(0, 300));
    console.error('Social post problems:', clubId, key, errors);
  }
  const status: 'shared' | 'failed' = results.facebook || results.instagram ? 'shared' : 'failed';
  await db.from('social_post_marks').update({ status, results, at: new Date().toISOString() }).eq('club_id', clubId).eq('post_key', key);
  if (status === 'shared') {
    // Clean up any pre-scheduled row for this key (ignore if migration hasn't run yet)
    await db.from('social_scheduled_posts').delete().eq('club_id', clubId).eq('post_key', key).then(() => undefined, () => undefined);
  }
  return { ok: true, status, facebook: !!results.facebook, instagram: !!results.instagram, story, errors };
}
