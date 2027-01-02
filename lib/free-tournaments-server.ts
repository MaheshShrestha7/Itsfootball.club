import type { SupabaseClient } from '@supabase/supabase-js';
import { freeTournamentEnding } from '@/lib/email/templates';
import { sendEmail } from '@/lib/email/send';
import { WARN_DAYS, comesDownLabel, tournamentManagePath } from '@/lib/public-tournaments';
import { SITE_URL } from '@/lib/slugs';
import type { FreeTournamentRow } from '@/lib/supabase/types';

const DAY = 86400000;

/**
 * Hourly (app/api/cron/health): emails the organiser of each free tournament that comes down within 5 days, then
 * deletes the ones whose time is up (purge_free_tournaments, migration 20261225). One whose email failed isn't
 * deleted; it's tried again next hour. Any change by the organiser moves the date and starts this over.
 */
export async function tidyFreeTournaments(db: SupabaseClient, now = Date.now()) {
  const { data, error } = await db.rpc('free_tournaments');
  if (error) return { warned: 0, failed: 0, deleted: [], error: error.message };
  let warned = 0, failed = 0;
  for (const t of (data || []) as FreeTournamentRow[]) {
    if (t.warned_at || Date.parse(t.comes_down_at) - now > WARN_DAYS * DAY) continue;
    // Taken down by its organiser, or no email to reach them: nobody to tell
    if (t.is_active && t.owner_email) {
      // Always 5 days' notice, even if the job was late
      const goes = new Date(Math.max(Date.parse(t.comes_down_at), now + WARN_DAYS * DAY)).toISOString();
      const played = t.last_match_day && Date.parse(t.last_match_day) <= now ? comesDownLabel(t.last_match_day) : null;
      const sent = await sendEmail({
        to: t.owner_email,
        ...freeTournamentEnding({ name: t.name, comesDown: comesDownLabel(goes), lastMatchDay: played, link: `${SITE_URL}${tournamentManagePath(t.slug)}?keep=1` }),
        idempotencyKey: `free-cup:${t.club_id}:${t.comes_down_at}`,
        log: { kind: 'free_tournament_ending' },
      });
      if (!sent.ok) { failed++; continue; }
    }
    // comes_down_at goes back exactly as it came: the delete checks it's still the same date
    const { error: saveError } = await db.from('free_tournament_warnings')
      .upsert({ club_id: t.club_id, comes_down_at: t.comes_down_at, warned_at: new Date(now).toISOString() });
    if (saveError) { failed++; console.error('[free-tournaments] warning not saved:', saveError.message); } else warned++;
  }
  const { data: gone, error: purgeError } = await db.rpc('purge_free_tournaments');
  return { warned, failed, deleted: gone || [], ...(purgeError ? { error: purgeError.message } : {}) };
}
