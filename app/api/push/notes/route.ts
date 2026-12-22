import { NextRequest, NextResponse } from 'next/server';
import { getServiceClient } from '@/lib/supabase/service';
import { requireUser } from '@/lib/supabase/server-auth';
import { durableRateLimit } from '@/lib/rate-limit';
import { isUuid } from '@/lib/ids';
import { noteAlert, pushConfigured, pushTo } from '@/lib/push';

// After Notes home sends: tell each parent's phones there's a note about their child.
//   POST { eventId | matchId, memberIds }   (Authorization: Bearer, the coach who sent them)
// take_note_pushes (migration 20261223) only takes the caller's own notes from the last 15 minutes,
// each once, so this can't be used to ping parents again or about someone else's notes.

export async function POST(req: NextRequest) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const db = getServiceClient();
  if (!db || !pushConfigured()) return NextResponse.json({ pushed: 0 });

  const body = await req.json().catch(() => null);
  const eventId = isUuid(body?.eventId) ? body.eventId : null;
  const matchId = isUuid(body?.matchId) ? body.matchId : null;
  const memberIds: string[] = Array.isArray(body?.memberIds) ? body.memberIds.filter(isUuid).slice(0, 100) : [];
  if ((!eventId && !matchId) || !memberIds.length) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  if (!(await durableRateLimit(`note-push:${auth.userId}`, 20, 60 * 60 * 1000))) return NextResponse.json({ pushed: 0 });

  const { data, error } = await db.rpc('take_note_pushes', { p_author: auth.userId, p_event_id: eventId, p_match_id: matchId, p_member_ids: memberIds });
  if (error) {
    console.error('[push] note pushes:', error.message);
    return NextResponse.json({ pushed: 0 });
  }
  const rows = (data || []) as { endpoint: string; p256dh: string; auth: string; member_id: string; club_slug: string; club_name: string; child: string; author_name: string }[];
  const pushed = await pushTo(db, rows.map(r => ({ sub: r, message: noteAlert(r) })));
  return NextResponse.json({ pushed });
}
