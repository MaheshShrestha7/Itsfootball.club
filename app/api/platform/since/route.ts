import { NextRequest, NextResponse } from 'next/server';
import { requirePlatformAdmin } from '@/lib/supabase/server-auth';
import { getServiceClient } from '@/lib/supabase/service';
import { SINCE_LIST, sinceStart, topClubs, type SinceData } from '@/lib/mission-control';

// Mission Control -> Today -> "Since you last checked": what's new across the platform since this admin last
// tapped "Mark as seen". The time is kept per admin in their auth app_metadata (mc_seen_at), so no migration.
//   GET  -> SinceData
//   POST { action: 'seen' } -> { seenAt }
// Read with the service role: club_members, matches and sponsors are club-scoped under RLS.

const ROWS = 2000; // shortcut: per-club counts for fixtures/members come from the newest 2000 rows; move to an RPC if a week ever passes that

export async function GET(req: NextRequest) {
  const auth = await requirePlatformAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const db = getServiceClient();
  if (!db) return NextResponse.json({ error: 'The database is not configured on the server.' }, { status: 503 });

  const { data: u } = await db.auth.admin.getUserById(auth.userId);
  const since = sinceStart(u?.user?.app_metadata?.mc_seen_at, Date.now());
  const now = new Date().toISOString();

  // Free tournaments (lib/public-tournaments.ts) aren't clubs: only the tournament itself is news
  // shortcut: the newest 200 are left out; page this if there are ever more at once
  const { data: freeRows } = await db.from('clubs').select('id').eq('config->>kind', 'event').order('created_at', { ascending: false }).limit(200);
  const free = (freeRows || []).map(r => r.id as string);
  const notFree = `(${free.length ? free.join(',') : '00000000-0000-0000-0000-000000000000'})`;

  const [clubs, tournaments, fixtures, results, members, sponsors, news] = await Promise.all([
    db.from('clubs').select('id, name, created_at', { count: 'exact' }).not('id', 'in', notFree).gt('created_at', since).order('created_at', { ascending: false }).limit(SINCE_LIST),
    db.from('tournaments').select('id, name, club_id, start_date, created_at', { count: 'exact' }).gt('created_at', since).order('created_at', { ascending: false }).limit(SINCE_LIST),
    db.from('matches').select('club_id, match_date', { count: 'exact' }).not('club_id', 'in', notFree).gt('created_at', since).order('created_at', { ascending: false }).limit(ROWS),
    db.from('matches').select('id, club_id, home_team_name, away_team_name, home_score, away_score, match_date', { count: 'exact' })
      .not('club_id', 'in', notFree).eq('status', 'completed').gt('updated_at', since).order('updated_at', { ascending: false }).limit(SINCE_LIST),
    db.from('club_members').select('club_id', { count: 'exact' }).gt('created_at', since).order('created_at', { ascending: false }).limit(ROWS),
    db.from('sponsors').select('id, name, tier, club_id', { count: 'exact' }).gt('created_at', since).order('created_at', { ascending: false }).limit(SINCE_LIST),
    db.from('news_articles').select('id, title, club_id, published_at', { count: 'exact' }).gt('published_at', since).lte('published_at', now)
      .order('published_at', { ascending: false }).limit(SINCE_LIST),
  ]);
  const failed = [clubs, tournaments, fixtures, results, members, sponsors, news].find(r => r.error);
  if (failed?.error) return NextResponse.json({ error: failed.error.message }, { status: 500 });

  const body: SinceData = {
    since,
    clubs: { count: clubs.count ?? 0, items: clubs.data || [] },
    tournaments: { count: tournaments.count ?? 0, items: (tournaments.data || []).map(t => ({ ...t, free: free.includes(t.club_id) })) },
    fixtures: { count: fixtures.count ?? 0, items: topClubs(fixtures.data || [], 'match_date') },
    results: { count: results.count ?? 0, items: results.data || [] },
    members: { count: members.count ?? 0, items: topClubs(members.data || []) },
    sponsors: { count: sponsors.count ?? 0, items: sponsors.data || [] },
    news: { count: news.count ?? 0, items: news.data || [] },
  };
  return NextResponse.json(body);
}

export async function POST(req: NextRequest) {
  const auth = await requirePlatformAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const db = getServiceClient();
  if (!db) return NextResponse.json({ error: 'The database is not configured on the server.' }, { status: 503 });
  const { action } = await req.json().catch(() => ({}));
  if (action !== 'seen') return NextResponse.json({ error: 'Unknown action' }, { status: 400 });

  const { data: u, error: readError } = await db.auth.admin.getUserById(auth.userId);
  if (readError || !u?.user) return NextResponse.json({ error: readError?.message || 'Could not find your account.' }, { status: 500 });
  const seenAt = new Date().toISOString();
  // Keep the rest of app_metadata (provider, roles) as it is
  const { error } = await db.auth.admin.updateUserById(auth.userId, { app_metadata: { ...u.user.app_metadata, mc_seen_at: seenAt } });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ seenAt });
}
