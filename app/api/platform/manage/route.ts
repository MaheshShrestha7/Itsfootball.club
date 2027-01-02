import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requirePlatformAdmin, type AuthCheck } from '@/lib/supabase/server-auth';
import { getServiceClient } from '@/lib/supabase/service';
import { logPlatformAction } from '@/lib/platform-audit';
import { isUuid } from '@/lib/ids';
import { redFlags, type FlagClub, type FlagCup, type FlagGame, type FlagPost } from '@/lib/red-flags';

// Mission Control -> Manage (components/admin/platform/ManageTab.tsx): find any cup or game across the platform,
// edit it, delete it, and the Red flags list (lib/red-flags.ts). Clubs come from the Clubs list the page already has.
//   GET ?view=cups                       every top-level cup, with its host club and counts
//   GET ?view=games&q=&status=           up to 80 games, newest first, by team name or status
//   GET ?view=flags                      red flags, with the records they name
//   POST { action: 'update', kind: 'club'|'cup'|'game', id, field, value }   one field, from a short allow list
//   POST { action: 'delete', kind: 'club'|'cup'|'game'|'post', id }          the screen holds it for 8 seconds of Undo first
//   POST { action: 'flag_ok', key, title }                                    "Looks fine": that flag stays away
// Deleting uses the database's own links: a cup takes its games, teams and squads; a game its events and lineups.
// A club with members or payments isn't deleted here: the club panel's Close club (30 days) does that.

type Ok = Extract<AuthCheck, { ok: true }>;
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET(req: NextRequest) {
  const auth = await requirePlatformAdmin(req);
  if (!auth.ok) return bad(auth.error, auth.status);
  const db = getServiceClient();
  if (!db) return bad('Not configured on the server.', 503);
  const view = req.nextUrl.searchParams.get('view');
  if (view === 'cups') return NextResponse.json({ cups: await readCups(db) });
  if (view === 'games') return readGames(db, req.nextUrl.searchParams.get('q') || '', req.nextUrl.searchParams.get('status') || '');
  if (view === 'flags') return readFlags(db);
  return bad('Unknown view.');
}

// shortcut: counts every game and team in memory; fine for a few thousand rows, move to an rpc past ~20k games
async function readCups(db: SupabaseClient) {
  const [{ data: cups }, { data: clubs }, { data: teams }, { data: games }] = await Promise.all([
    db.from('tournaments').select('id, club_id, name, slug, status, start_date, created_at, updated_at, pin_to_home_slider').is('parent_id', null).order('start_date', { ascending: false }),
    db.from('clubs').select('id, name, slug, config'),
    db.from('tournament_participants').select('tournament_id'),
    db.from('matches').select('tournament_id, status').not('tournament_id', 'is', null),
  ]);
  const club = new Map((clubs || []).map(c => [c.id, c]));
  const count = <T extends { tournament_id: string }>(rows: T[] | null, f: (r: T) => boolean = () => true) => {
    const m = new Map<string, number>();
    for (const r of rows || []) if (f(r)) m.set(r.tournament_id, (m.get(r.tournament_id) || 0) + 1);
    return m;
  };
  const teamN = count(teams), gameN = count(games), playedN = count(games, g => g.status === 'completed'), liveN = count(games, g => g.status === 'live' || g.status === 'halftime');
  return (cups || []).map(t => ({
    ...t,
    club_name: club.get(t.club_id)?.name || '',
    club_slug: club.get(t.club_id)?.slug || '',
    club_hidden: !!club.get(t.club_id)?.config?.hidden,
    teams: teamN.get(t.id) || 0,
    games: gameN.get(t.id) || 0,
    played: playedN.get(t.id) || 0,
    live: liveN.get(t.id) || 0,
  }));
}

const GAME_COLS = 'id, club_id, tournament_id, home_team_name, away_team_name, home_score, away_score, status, match_date, venue, pitch_label, slug, next_match_id';
async function readGames(db: SupabaseClient, q: string, status: string) {
  let query = db.from('matches').select(GAME_COLS).order('match_date', { ascending: false }).limit(80);
  const term = q.trim().replace(/[%,()*]/g, ' ').slice(0, 60);
  if (term) query = query.or(`home_team_name.ilike.%${term}%,away_team_name.ilike.%${term}%,venue.ilike.%${term}%`);
  if (status === 'live') query = query.in('status', ['live', 'halftime']);
  else if (['upcoming', 'completed', 'cancelled', 'postponed'].includes(status)) query = query.eq('status', status);
  const { data, error } = await query;
  if (error) return bad(error.message, 500);
  const clubIds = [...new Set((data || []).map(m => m.club_id))];
  const cupIds = [...new Set((data || []).map(m => m.tournament_id).filter(Boolean))];
  const [{ data: clubs }, { data: cups }, { data: ev }] = await Promise.all([
    clubIds.length ? db.from('clubs').select('id, name, slug').in('id', clubIds) : Promise.resolve({ data: [] as { id: string; name: string; slug: string }[] }),
    cupIds.length ? db.from('tournaments').select('id, name, slug').in('id', cupIds) : Promise.resolve({ data: [] as { id: string; name: string; slug: string }[] }),
    data?.length ? db.from('match_events').select('match_id').in('match_id', data.map(m => m.id)) : Promise.resolve({ data: [] as { match_id: string }[] }),
  ]);
  const clubBy = new Map((clubs || []).map(c => [c.id, c]));
  const cupBy = new Map((cups || []).map(c => [c.id, c]));
  const events = new Map<string, number>();
  for (const e of ev || []) events.set(e.match_id, (events.get(e.match_id) || 0) + 1);
  return NextResponse.json({
    games: (data || []).map(m => ({
      ...m,
      club_name: clubBy.get(m.club_id)?.name || '',
      club_slug: clubBy.get(m.club_id)?.slug || '',
      cup_name: m.tournament_id ? cupBy.get(m.tournament_id)?.name || '' : '',
      events: events.get(m.id) || 0,
    })),
  });
}

async function readFlags(db: SupabaseClient) {
  const since = new Date(Date.now() - 60 * 86400000).toISOString();
  const [{ data: clubs }, { data: members }, cups, { data: games }, { data: posts }, { data: oks }] = await Promise.all([
    db.from('clubs').select('id, name, slug, owner_id, created_at, config, closed_at'),
    db.from('club_members').select('club_id'),
    readCups(db),
    db.from('matches').select(GAME_COLS).gte('match_date', since),
    db.from('news_articles').select('id, club_id, title, content, created_at').gte('created_at', since),
    db.from('admin_audit_log').select('details').eq('action', 'flag_dismissed'),
  ]);
  const { data: admins } = await db.from('platform_admins').select('user_id').eq('is_active', true);
  const memberN = new Map<string, number>();
  for (const m of members || []) memberN.set(m.club_id, (memberN.get(m.club_id) || 0) + 1);
  const flagClubs: FlagClub[] = (clubs || []).map(c => ({
    id: c.id, name: c.name, slug: c.slug, owner_id: c.owner_id, created_at: c.created_at,
    members: memberN.get(c.id) || 0, hidden: !!c.config?.hidden, closing: !!c.closed_at,
  }));
  const flags = redFlags({
    clubs: flagClubs,
    cups: cups as FlagCup[],
    games: (games || []) as FlagGame[],
    posts: (posts || []) as FlagPost[],
    staff: (admins || []).map(a => a.user_id).filter(Boolean),
    dismissed: (oks || []).map(r => (r.details as { key?: string })?.key).filter((k): k is string => !!k),
  });
  // The records the flags name, so the screen can show them side by side
  const clubIds = new Set(flags.flatMap(f => f.clubs || []));
  const cupIds = new Set(flags.flatMap(f => f.cups || []));
  const gameIds = new Set(flags.flatMap(f => f.games || []));
  const postIds = new Set(flags.flatMap(f => f.posts || []));
  return NextResponse.json({
    flags,
    clubs: flagClubs.filter(c => clubIds.has(c.id)).map(c => ({ ...c, owner_id: undefined, cups: cups.filter(t => t.club_id === c.id).length, games: (games || []).filter(g => g.club_id === c.id).length })),
    cups: cups.filter(t => cupIds.has(t.id)),
    games: (games || []).filter(g => gameIds.has(g.id)).map(g => ({ ...g, club_slug: clubs?.find(c => c.id === g.club_id)?.slug || '', club_name: clubs?.find(c => c.id === g.club_id)?.name || '' })),
    posts: (posts || []).filter(p => postIds.has(p.id)).map(p => ({ id: p.id, club_id: p.club_id, title: p.title, created_at: p.created_at })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requirePlatformAdmin(req, true);
  if (!auth.ok) return bad(auth.error, auth.status);
  const db = getServiceClient();
  if (!db) return bad('Not configured on the server.', 503);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return bad('Nothing was sent.');
  if (body.action === 'update') return update(db, auth, body);
  if (body.action === 'delete') return remove(db, auth, body);
  if (body.action === 'flag_ok') {
    if (typeof body.key !== 'string' || !/^[a-z_]+:[0-9a-f:-]{36,400}$/.test(body.key)) return bad('Unknown flag.');
    await logPlatformAction(db, auth, { action: 'flag_dismissed', table: 'red_flags', summary: `Marked a red flag as fine: ${String(body.title || body.key).slice(0, 200)}`, details: { key: body.key } });
    return NextResponse.json({ ok: true });
  }
  return bad('Unknown action.');
}

const MATCH_STATUS = ['upcoming', 'live', 'halftime', 'completed', 'postponed', 'cancelled'];
const CUP_STATUS = ['draft', 'ongoing', 'completed'];
/** One field's new value, or an error. Only these fields can change here; the rest stay in each club's admin. */
function cleanField(kind: string, field: string, value: unknown): { col: string; val: unknown } | { error: string } {
  const text = (max: number) => (typeof value === 'string' && value.trim() && value.trim().length <= max ? value.trim() : null);
  const when = typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : null;
  if (kind === 'club') {
    if (field === 'name') return text(100) ? { col: 'name', val: text(100) } : { error: 'A club name needs 1 to 100 characters.' };
    if (field === 'short_name') return text(12) ? { col: 'short_name', val: text(12) } : { error: 'A short name needs 1 to 12 characters.' };
  }
  if (kind === 'cup') {
    if (field === 'name') return text(120) ? { col: 'name', val: text(120) } : { error: 'A cup name needs 1 to 120 characters.' };
    if (field === 'status') return CUP_STATUS.includes(value as string) ? { col: 'status', val: value } : { error: 'Unknown status.' };
    if (field === 'start_date') return when ? { col: 'start_date', val: when } : { error: 'That date isn\'t valid.' };
  }
  if (kind === 'game') {
    if (field === 'home_score' || field === 'away_score') {
      if (value === null || value === '') return { col: field, val: null };
      const n = Number(value);
      return Number.isInteger(n) && n >= 0 && n <= 99 ? { col: field, val: n } : { error: 'A score is a whole number from 0 to 99.' };
    }
    if (field === 'status') return MATCH_STATUS.includes(value as string) ? { col: 'status', val: value } : { error: 'Unknown status.' };
    if (field === 'match_date') return when ? { col: 'match_date', val: when } : { error: 'That kick-off time isn\'t valid.' };
    if (field === 'venue') return typeof value === 'string' && value.length <= 120 ? { col: 'venue', val: value.trim() } : { error: 'Keep the ground under 120 characters.' };
  }
  return { error: 'That field can\'t be changed here.' };
}

const TABLE = { club: 'clubs', cup: 'tournaments', game: 'matches', post: 'news_articles' } as const;
type Kind = keyof typeof TABLE;
const isKind = (k: unknown): k is Kind => typeof k === 'string' && k in TABLE;

async function describe(db: SupabaseClient, kind: Kind, id: string) {
  const cols = kind === 'game' ? 'club_id, home_team_name, away_team_name, tournament_id, next_match_id, status' : kind === 'club' ? 'id, name, slug' : kind === 'post' ? 'club_id, title' : 'club_id, name';
  const { data } = await db.from(TABLE[kind]).select(cols).eq('id', id).maybeSingle();
  if (!data) return null;
  const row = data as unknown as Record<string, string | null>;
  const label = kind === 'game' ? `${row.home_team_name} v ${row.away_team_name}` : kind === 'post' ? `the news post "${row.title}"` : String(row.name);
  return { row, label, clubId: kind === 'club' ? id : row.club_id };
}

async function update(db: SupabaseClient, auth: Ok, body: { kind?: unknown; id?: unknown; field?: unknown; value?: unknown }) {
  if (!isKind(body.kind) || body.kind === 'post' || !isUuid(body.id) || typeof body.field !== 'string') return bad('Send a club, cup or game and a field.');
  const clean = cleanField(body.kind, body.field, body.value);
  if ('error' in clean) return bad(clean.error);
  const item = await describe(db, body.kind, body.id);
  if (!item) return bad('Not found. It may have been deleted.', 404);
  // A knockout game's winner moves on in the cup's own scorer; a score typed here wouldn't move them
  if (body.kind === 'game' && item.row.next_match_id && ['home_score', 'away_score', 'status'].includes(clean.col)) {
    return bad('This knockout game feeds the next round. Change its score in the cup\'s scorer so the next round updates.');
  }
  const { error } = await db.from(TABLE[body.kind]).update({ [clean.col]: clean.val, updated_at: new Date().toISOString() }).eq('id', body.id);
  if (error) return bad(error.code === '23505' ? 'Another one already uses that.' : error.message, 500);
  await logPlatformAction(db, auth, {
    clubId: item.clubId, action: `${body.kind}_edited`, table: TABLE[body.kind], targetId: body.id,
    summary: `Changed ${clean.col.replace('_', ' ')} of ${item.label} from Mission Control`, details: { field: clean.col, value: clean.val },
  });
  return NextResponse.json({ ok: true, value: clean.val });
}

async function remove(db: SupabaseClient, auth: Ok, body: { kind?: unknown; id?: unknown }) {
  if (!isKind(body.kind) || !isUuid(body.id)) return bad('Send what to delete.');
  const item = await describe(db, body.kind, body.id);
  if (!item) return bad('Not found. It may already be deleted.', 404);
  if (body.kind === 'club') {
    const { data: superAdmin } = await auth.supabase.rpc('is_platform_super_admin');
    if (superAdmin !== true) return bad('Only Super admins can delete a club.', 403);
    const [{ count: members }, { count: payments }] = await Promise.all([
      db.from('club_members').select('id', { count: 'exact', head: true }).eq('club_id', body.id),
      db.from('payments').select('id', { count: 'exact', head: true }).eq('club_id', body.id),
    ]);
    if ((members || 0) > 0 || (payments || 0) > 0) return bad('This club has members or payments. Use Close club in its panel, which keeps it for 30 days.', 409);
  }
  const { error } = await db.from(TABLE[body.kind]).delete().eq('id', body.id);
  if (error) return bad(error.message, 500);
  await logPlatformAction(db, auth, {
    // A deleted club takes its own log rows with it, so its delete is logged without a club
    clubId: body.kind === 'club' ? null : item.clubId, action: `${body.kind}_deleted`, table: TABLE[body.kind], targetId: body.id,
    summary: `Deleted ${item.label} from Mission Control`,
  });
  return NextResponse.json({ ok: true });
}
